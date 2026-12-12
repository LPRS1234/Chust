from playwright.sync_api import expect


def check_video_menu(context, worker, extension_origin):
    """Exercise library order, search states and tab reuse with deterministic responses."""
    page = context.new_page()
    page.set_default_timeout(4500)
    tracks = ['abcdefghijk', '12345678901', 'ZYXWVUTSRQP']
    def api_reply(route):
        if 'q=zero' in route.request.url:
            return route.fulfill(json={'items': []})
        if 'q=fail' in route.request.url:
            return route.fulfill(status=503, body='')
        route.fulfill(json={'items': [
            {'id': {'videoId': video}, 'snippet': {'title': 'Track '+str(i), 'channelTitle':'Channel'}}
            for i, video in enumerate(tracks)]})
    page.route('https://www.googleapis.com/youtube/v3/search*', api_reply)
    def feed_reply(route):
        import json
        items = [{'videoRenderer': {'videoId': video, 'title': {'simpleText': 'Video '+str(i)},
                                     'lengthText': {'simpleText': '3:20'}}} for i, video in enumerate(tracks)]
        route.fulfill(content_type='text/html',body='<script>var ytInitialData = '+json.dumps({'contents':items})+';</script>')
    page.route('https://www.youtube.com/results*', feed_reply)
    page.route('https://i.ytimg.com/**', lambda r:r.abort())
    page.route('https://www.youtube.com/embed/**', lambda r:r.fulfill(content_type='text/html',body='<title>Fixture</title>'))
    existing = context.new_page()
    existing.route('https://www.youtube.com/watch*',lambda r:r.fulfill(content_type='text/html',body='<title>Watch</title>'))
    try:
        existing.goto('https://www.youtube.com/watch?v='+tracks[2])
        page.goto(extension_origin+'/menu.html')
        page.evaluate("chrome.storage.session.set({apiKey:'fixture'})")
        page.bring_to_front()
        page.click('#chust-mark')
        # Both menu entry points must render home without opening a window.
        pages = list(context.pages)
        home_requests = []
        def home_reply(route):
            home_requests.append(route.request.method)
            route.fulfill(content_type='text/html',body="""<script>var ytInitialData = {"contents":{
              "richGridRenderer":{"contents":[{"richItemRenderer":{"content":{"lockupViewModel":{
                "contentId":"abcdefghijk","contentType":"LOCKUP_CONTENT_TYPE_VIDEO",
                "metadata":{"lockupMetadataViewModel":{"title":{"content":"Home recommendation"}}}
              }}}}]}}};</script>""")
        page.route('https://www.youtube.com/',home_reply)
        page.click('#tool-tube')
        expect(page.locator('.result')).to_have_text('Home recommendation')
        page.click('#home')
        page.click('#pinned-sites button[title="YouTube"]')
        expect(page.locator('.result')).to_have_text('Home recommendation')
        assert home_requests == ['GET','GET']
        assert context.pages == pages
        page.click('#home')
        page.click('#chust-mark')
        page.click('#tool-library')
        page.click('[data-video-nav=home]')
        expect(page.locator('#discover')).to_be_visible()
        page.locator('.topics button').nth(1).click()
        expect(page.locator('.result')).to_have_count(3)
        expect(page.locator('.video-cover small').first).to_have_text('3:20')
        expect(page.locator('.topics button').nth(1)).to_have_attribute('aria-pressed','true')
        page.locator('.result').first.click()
        page.click('#back')
        expect(page.locator('.topics button').nth(1)).to_have_attribute('aria-pressed','true')
        page.click('[data-video-nav=search]')
        expect(page.locator('#discover')).to_be_hidden()
        for term, label in [('zero','검색 결과가 없습니다'),('fail','불러올 수 없습니다')]:
            page.fill('#q',term)
            page.press('#q','Enter')
            expect(page.locator('#status')).to_contain_text(label)
        page.fill('#q','music')
        page.locator('#q').dispatch_event('compositionstart')
        page.press('#q','Enter')
        expect(page.locator('.result')).to_have_count(0)
        page.locator('#q').dispatch_event('compositionend')
        page.click('#find')
        expect(page.locator('.result')).to_have_count(3)
        for video in tracks:
            selector='[data-heart="'+video+'"]'
            page.click(selector)
            expect(page.locator(selector)).to_have_attribute('aria-pressed','true')
        page.click('[data-video-nav=favorites]')
        for video in tracks[:2]:
            page.click('[data-move="'+video+'"]')
            if video == tracks[0]:
                page.select_option('#move-folder','new')
                page.fill('#folder-name','음악')
            else:
                page.select_option('#move-folder',label='음악')
            page.click('#save-folder')
            expect(page.locator('#save-folder')).to_have_count(0)
        page.select_option('#video-folder',label='음악')
        expect(page.locator('.result')).to_have_count(2)
        page.locator('.result').nth(1).click()
        expect(page.locator('#video-title')).to_have_text('Track 1')
        page.click('#next-video')
        expect(page.locator('#video-title')).to_have_text('Track 0')
        expect(page.locator('#next-video')).to_be_disabled()
        page.click('#back')
        page.click('#play-all')
        expect(page.locator('#video-title')).to_have_text('Track 0')
        page.click('#back')
        worker.evaluate("chrome.storage.local.set({videoTarget:'tab',videoFocus:false})")
        page.click('#play-all')
        existing.wait_for_url('**/watch?v='+tracks[0])
        assert page.evaluate('document.hasFocus()')
        page.click('#next-video')
        existing.wait_for_url('**/watch?v='+tracks[1])
        page.click('#back')
        page.click('[data-video-nav=history]')
        expect(page.locator('.result')).to_have_count(0)
        worker.evaluate("""ids=>chrome.storage.local.set({videoHistory:ids.map((id,i)=>({
          id,title:'Track '+i,playedAt:Date.now()-i*20*86400000}))})""",tracks)
        page.click('[data-video-nav=history]')
        expect(page.locator('.result')).to_have_count(2)
        page.click('#history-clear')
        page.click('dialog button[value=cancel]')
        expect(page.locator('.result')).to_have_count(2)
        page.click('[data-remove="'+tracks[0]+'"]')
        expect(page.locator('.result')).to_have_count(1)
        page.click('#history-clear')
        page.click('dialog button[value=accept]')
        expect(page.locator('.result')).to_have_count(0)
    finally:
        page.close()
        existing.close()
