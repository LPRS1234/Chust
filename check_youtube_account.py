from urllib.parse import urlparse


def check_youtube_account(context, extension_origin):
    """Exercise account permissions and mutations using a disposable extension page."""
    page = context.new_page()
    page.set_default_timeout(3500)
    requests = []
    native_list = [{'id': 'PLexample', 'snippet': {'title': '테스트 목록'}}]

    def respond(route):
        request = route.request
        endpoint = urlparse(request.url).path.rsplit('/', 1)[-1]
        requests.append((request.method, endpoint, request.post_data_json if request.post_data else None))
        if request.method == 'GET':
            route.fulfill(json={'items': native_list if endpoint == 'playlists' else []})
        elif request.method == 'POST' and endpoint != 'rate':
            route.fulfill(json={'id': 'created'})
        else:
            route.fulfill(status=204, body='')

    page.route('https://www.googleapis.com/youtube/v3/**', respond)
    try:
        page.goto(extension_origin + '/menu.html')
        page.locator('#edit').wait_for()
        page.evaluate("""async()=>{
          const {createYoutubeAccount}=await import('./youtube-account.mjs')
          const manifest=chrome.runtime.getManifest()
          let scopes=[], current=0
          window.grantScopes=values=>scopes=values.map(value=>'https://www.googleapis.com/auth/youtube.'+value)
          chrome.runtime.getManifest=()=>({...manifest,oauth2:{scopes}})
          chrome.identity.getAuthToken=async({interactive})=>{
            if(!window.consented&&!interactive)throw Error('no consent')
            window.consented=true
            return {token:'fixture'}
          }
          window.openLibrary=()=>createYoutubeAccount({
            show:(tab,height,html)=>{const view=document.querySelector('#view'); view.className=''; view.innerHTML=html; return ++current},
            isCurrent:id=>id===current,getScreenSignal:()=>new AbortController().signal,
            openTab:()=>{},watch:()=>{},tube:()=>{}
          })({id:'abcdefghijk',title:'선택 영상'})
        }""")
        page.evaluate("openLibrary()")
        assert not requests
        assert page.get_by_text('나중에 볼 동영상 ↗').is_visible()
        page.evaluate("grantScopes(['readonly']);openLibrary()")
        page.get_by_role('button', name='계정 연결 · 다시 확인').click()
        page.get_by_text('테스트 목록', exact=True).wait_for()
        assert not page.get_by_role('button', name='목록 삭제').count()
        page.evaluate("grantScopes(['readonly','force-ssl']);openLibrary()")
        page.get_by_role('button', name='영상 추가').click()
        page.get_by_text('재생목록에 추가했습니다.').wait_for()
        assert requests[-1][2]['snippet']['resourceId']['videoId'] == 'abcdefghijk'
        page.get_by_role('button', name='선택한 영상 좋아요').click()
        page.get_by_text('좋아요에 추가했습니다.').wait_for()
        assert requests[-1][:2] == ('POST', 'rate')
        page.get_by_role('button', name='목록 삭제').click()
        page.get_by_role('button', name='취소', exact=True).click()
        assert all(method != 'DELETE' for method, _, _ in requests)
        page.get_by_role('button', name='목록 삭제').click()
        page.get_by_role('button', name='확인', exact=True).click()
        page.get_by_text('테스트 목록', exact=True).wait_for(state='detached')
        assert requests[-1][:2] == ('DELETE', 'playlists')
        page.get_by_label('새 비공개 재생목록 이름').fill('저장한 음악')
        page.get_by_role('button', name='비공개 목록 만들기').click()
        page.get_by_text('테스트 목록', exact=True).wait_for()
        assert any(body and body.get('status') == {'privacyStatus':'private'} for _, _, body in requests)
    finally:
        page.close()
