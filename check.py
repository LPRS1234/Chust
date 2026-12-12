from pathlib import Path
from playwright.sync_api import sync_playwright
from urllib.parse import urlparse
from check_youtube_account import check_youtube_account
from check_video_menu import check_video_menu
import os,shutil,tempfile
os.environ['PLAYWRIGHT_BROWSERS_PATH']=str(Path.home()/'AppData/Local/ms-playwright')
with tempfile.TemporaryDirectory() as workspace,sync_playwright() as p:
 root=Path(shutil.copytree('extension',Path(workspace)/'extension')).resolve()
 # Exercise Chrome command callbacks in headless Chromium using only the temporary test copy.
 with (root/'worker.js').open('a',encoding='utf-8') as script:
  script.write('\nObject.assign(globalThis,{handleCommand,toggle});\n')
 c=p.chromium.launch_persistent_context('',channel='chromium',headless=True,args=[f'--load-extension={root}',f'--disable-extensions-except={root}'])
 try:
  sw=c.service_workers[0] if c.service_workers else c.wait_for_event('serviceworker',timeout=6000)
  t=c.new_page()
  t.emulate_media(reduced_motion='no-preference')
  t.set_default_timeout(3500)
  errors=[]
  t.on('pageerror',lambda e:errors.append(str(e)))
  t.goto('chrome://extensions/')
  tabs_before=sw.evaluate("chrome.tabs.query({}).then(tabs=>tabs.map(t=>t.id))")
  sw.evaluate("async()=>handleCommand('menu',(await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0])")
  t.wait_for_timeout(400)
  assert sw.evaluate("chrome.tabs.query({}).then(tabs=>tabs.map(t=>t.id))")==tabs_before
  assert sw.evaluate("chrome.runtime.getContexts({contextTypes:['POPUP']}).then(list=>list.length)")==1
  sw.evaluate("async()=>handleCommand('menu',(await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0])")
  t.wait_for_timeout(250)
  assert sw.evaluate("chrome.runtime.getContexts({contextTypes:['POPUP']}).then(list=>list.length)")==0
  t.goto('chrome://newtab/')
  t.wait_for_selector('#sites .item',state='attached')
  click=lambda s:t.locator('#'+s).click()
  def check_empty_search(frame, field, submit):
   frame.evaluate("""() => {
    window.invalidCount = 0
    document.addEventListener('invalid', () => window.invalidCount++, true)
   }""")
   for text in ('', '   '):
    frame.fill(field,text)
    frame.click(submit)
    frame.press(field,'Enter')
    assert frame.evaluate("window.invalidCount") == 0
  check_empty_search(t,'#term','#search button')
  click('term')
  assert t.locator('#term').evaluate('el=>getComputedStyle(el).outlineStyle')=='none'
  commands=sw.evaluate("chrome.commands.getAll()")
  assert any(cmd['name']=='settings' and cmd['shortcut']=='Alt+C' for cmd in commands)
  def toggle_settings():
   sw.evaluate("async()=>handleCommand('settings',(await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0])")
  toggle_settings()
  assert t.locator('aside').evaluate("""el=>{
   el.getBoundingClientRect()
   return el.getAnimations().some(a=>a.transitionProperty==='transform')
  }""")
  assert t.locator('#exit').evaluate('el=>el===document.activeElement')
  t.locator('aside').evaluate("el=>Promise.all(el.getAnimations().map(a=>a.finished))")
  toggle_settings()
  assert t.locator('aside').evaluate("""el=>el.hidden && el.inert &&
   el.getAnimations().some(a=>a.transitionProperty==='transform')""")
  t.locator('aside').wait_for(state='hidden')
  toggle_settings()
  t.locator('#theme input[value=dark]').check()
  assert t.locator('#demo,#keys,#account,#mailInterval,#mailNotify').count()==0
  sw.evaluate("chrome.storage.local.set({demo:true})")
  t.keyboard.press('Escape')
  logo=t.locator('#quick')
  assert logo.evaluate('el=>Math.abs(el.getBoundingClientRect().left+el.offsetWidth/2-innerWidth/2)<1')
  click('quick')
  t.locator('#quick[aria-expanded=true]').wait_for()
  with t.expect_event('framedetached',predicate=lambda f:'menu.html' in f.url):
   click('term')
  assert t.locator('#term').evaluate('el=>el===document.activeElement')
  other=c.new_page()
  other.set_default_timeout(4000)
  other.route('https://example.org/**',lambda r:r.fulfill(content_type='text/html',headers={'Content-Security-Policy':"img-src 'none'; require-trusted-types-for 'script'"},body='<button style="position:fixed;bottom:10px" onclick="this.textContent=1">outside</button><iframe style="position:fixed;bottom:60px" srcdoc="<button>nested</button>"></iframe>'))
  other.goto('https://example.org/chust')
  launcher=other.locator('chust-launcher')
  launcher.wait_for(state='attached')
  other.evaluate("document.querySelector('chust-launcher').remove()")
  launcher.wait_for(state='attached')
  other.evaluate("""()=>{const cover=document.createElement('div')
   cover.style.cssText='position:fixed;inset:0;z-index:2147483647;background:white'
   document.body.append(cover)}""")
  t.bring_to_front()
  other.bring_to_front()
  other.wait_for_function("document.elementFromPoint(innerWidth/2,20)?.localName==='chust-launcher'")
  assert launcher.count()==1
  assert sw.evaluate("""async()=>{const [tab]=await chrome.tabs.query({url:'https://example.org/*'})
   const [check]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:async()=>{
    const img=globalThis.chustLauncher.querySelector('img')
    await img.decode()
    return img.naturalWidth>0
   }})
   return check.result
  }""")
  other.mouse.click(other.viewport_size['width']/2,20)
  other.wait_for_timeout(350)
  web_menu=next(f for f in other.frames if 'menu.html' in f.url)
  web_menu.locator('#pinned-sites button[title="YouTube"]').click()
  check_empty_search(web_menu,'#q','#find')
  with other.expect_event('framedetached',predicate=lambda f:f==web_menu):
   other.mouse.click(other.viewport_size['width']/2,20)
  other.evaluate('document.body.lastElementChild.remove()')
  other.keyboard.press('Alt+m')
  other.wait_for_timeout(350)
  web_menu=next(f for f in other.frames if 'menu.html' in f.url)
  with other.expect_event('framedetached',predicate=lambda f:f==web_menu):
   other.get_by_text('outside',exact=True).click()
  assert other.locator('body > button').inner_text()=='1'
  other.mouse.click(other.viewport_size['width']/2,20)
  other.wait_for_timeout(350)
  web_menu=next(f for f in other.frames if 'menu.html' in f.url)
  with other.expect_event('framedetached',predicate=lambda f:f==web_menu,timeout=3000):
   other.frame_locator('body > iframe').get_by_text('nested').click()
  other.close()
  t.bring_to_front()
  t.keyboard.press('Alt+m')
  t.wait_for_timeout(350)
  m=next(f for f in t.frames if 'menu.html' in f.url)
  btn=lambda s:m.locator('#'+s).click()
  with t.expect_event('framedetached',predicate=lambda f:f==m):
   m.press('#edit','Alt+m')
  t.keyboard.press('Alt+m')
  t.wait_for_timeout(350)
  m=next(f for f in t.frames if 'menu.html' in f.url)
  assert m.locator('#all-sites button').count()==4
  assert m.locator('#all-sites').evaluate('el=>el.scrollHeight===el.clientHeight')
  assert m.locator('#pinned-sites button').count()==4
  dock=m.locator('#pinned-sites button')
  delays=dock.evaluate_all("buttons=>buttons.map(b=>parseFloat(getComputedStyle(b).animationDelay))")
  assert delays==sorted(set(delays)) and delays[-1]>0
  dock.first.focus()
  t.wait_for_timeout(200)
  assert dock.first.locator('i').evaluate("el=>getComputedStyle(el).translate")=='0px -2px'
  assert m.locator('#chust-mark img').evaluate("img=>img.complete && img.naturalWidth>0")
  shortcut=m.locator('#all-sites button').first
  shortcut.hover()
  t.wait_for_timeout(250)
  assert float(shortcut.locator('i').evaluate("el=>getComputedStyle(el).scale"))>1
  btn('edit')
  m.locator('#name').fill('Example')
  m.locator('#url').fill('example.org')
  btn('add')
  btn('done')
  m.locator('#pinned-sites button[title="Gmail"]').click()
  m.locator('.letter').first.wait_for()
  assert m.locator('.letter').count()==3
  m.locator('#filter').fill('회의')
  assert m.locator('.letter:visible').count()==1
  btn('write')
  m.locator('#subject').fill('테스트')
  btn('home')
  m.locator('#pinned-sites button[title="YouTube"]').click()
  m.locator('#q').fill('산')
  btn('find')
  m.locator('.result').first.click()
  btn('back')
  assert m.locator('#q').input_value()=='산'
  btn('close')
  t.reload()
  t.wait_for_selector('html[data-theme=dark]')
  assert t.locator('#sites input:checked').count()==5
  click('settings')
  import cv2,numpy as np,tempfile
  with tempfile.TemporaryDirectory() as d:
   filename=str(Path(d)/'sample.webm')
   out=cv2.VideoWriter(filename,cv2.VideoWriter_fourcc(*'VP80'),15,(320,180))
   for i in range(45):out.write(np.full((180,320,3),(100+i,60,30),dtype=np.uint8))
   out.release()
   t.set_input_files('#file',dict(name='sample.webm',mimeType='video/webm',buffer=Path(filename).read_bytes()))
  t.wait_for_timeout(500)
  assert t.locator('video').evaluate('v=>!v.paused')
  click('play')
  assert t.locator('video').evaluate('v=>v.paused')
  click('mute')
  assert not t.locator('video').evaluate('v=>v.muted')
  t.reload()
  t.wait_for_selector('video[src]')
  t.wait_for_timeout(300)
  assert t.locator('video').evaluate('v=>v.readyState>=2')
  click('quick')
  t.wait_for_timeout(350)
  m=next(f for f in t.frames if 'menu.html' in f.url)
  m.locator('#pinned-sites button[title="Gmail"]').click()
  btn('write')
  assert m.locator('#subject').input_value()=='테스트'
  t.wait_for_timeout(250)
  assert m.evaluate('innerWidth===520 && innerHeight===365')
  btn('close')
  t.route('https://gmail.googleapis.com/**',lambda r:r.abort())
  t.route('https://www.youtube.com/**',lambda r:r.abort())
  click('settings')
  t.fill('#link','https://youtu.be/abcdefghijk')
  t.press('#link','Enter')
  t.wait_for_timeout(400)
  m=next(f for f in t.frames if 'menu.html' in f.url)
  assert urlparse(m.locator('#screen iframe').get_attribute('src')).path=='/embed/abcdefghijk'
  btn('close')
  t.route('https://www.googleapis.com/chust-check',lambda r:r.fulfill(content_type='text/html',body='<input autofocus>'))
  t.goto('https://www.googleapis.com/chust-check')
  sw.evaluate("async()=>toggle((await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0])")
  t.wait_for_timeout(500)
  m=next(f for f in t.frames if 'menu.html' in f.url)
  m.wait_for_selector('#edit')
  assert m.evaluate('innerWidth===520 && innerHeight===184')
  with t.expect_event('framedetached',predicate=lambda frame:frame==m):
   btn('close')
  t.wait_for_function("document.activeElement.tagName==='INPUT'")
  assert not errors,errors
  t.goto('chrome://newtab/')
  t.wait_for_selector('#quick')
  click('quick')
  t.wait_for_timeout(400)
  m=next(f for f in t.frames if 'menu.html' in f.url)
  m.wait_for_selector('#edit')
  btn('close')
  click('settings')
  sw.evaluate("chrome.storage.local.set({demo:false})")
  t.locator('#sites input').first.uncheck()
  assert t.locator('#sites input:checked').count()==4
  t.locator('#sites input').first.check()
  assert t.locator('#sites input:checked').count()==5
  t.locator('#sites button').nth(1).click()
  t.wait_for_timeout(150)
  assert t.locator('#sites input').first.get_attribute('aria-label')=='Gmail'
  click('exit')
  click('quick')
  t.wait_for_timeout(350)
  m=next(f for f in t.frames if 'menu.html' in f.url)
  sw.evaluate("""()=>{
   const original=globalThis.fetch
   globalThis.fetch=(url,options)=>{
    if(!String(url).startsWith('https://mail.google.com/'))return original(url,options)
    if(!url.endsWith('/u/0/feed/atom/') || options.credentials!=='include')return Promise.resolve(new Response('',{status:401}))
    return Promise.resolve(new Response('<feed xmlns="http://purl.org/atom/ns#"><entry><author><name>Example</name></author><title>Test &amp; review</title><issued>2026-10-10T10:10:00Z</issued><link href="https://mail.google.com/mail/?message_id=aaa111"/></entry></feed>'))
   }
  }""")
  m.locator('#pinned-sites button[title="Gmail"]').click()
  m.locator('.letter').get_by_text('Test & review').wait_for()
  assert m.locator('.letter b').inner_text()=='Example'
  t.route('https://www.youtube.com/results**',lambda r:r.fulfill(content_type='text/html',body="""<script>var ytInitialData = {"contents":[{"videoRenderer":{"videoId":"abcdefghijk","title":{"runs":[{"text":"Example & test"}]}}},{"lockupViewModel":{"contentId":"12345678901","contentType":"LOCKUP_CONTENT_TYPE_VIDEO","metadata":{"lockupMetadataViewModel":{"title":{"content":"Second"}}}}}]};</script>"""))
  t.route('https://i.ytimg.com/**',lambda r:r.abort())
  btn('home')
  m.locator('#pinned-sites button[title="YouTube"]').click()
  m.fill('#q','sample')
  btn('find')
  m.get_by_text('Example & test').wait_for()
  assert m.locator('.result').count()==2
  m.locator('.result').first.click()
  assert urlparse(m.locator('#screen iframe').get_attribute('src')).path=='/embed/abcdefghijk'
  btn('back')
  assert m.locator('#q').input_value()=='sample'
  btn('close')
  t.emulate_media(reduced_motion='reduce')
  click('settings')
  assert not t.locator('aside').evaluate('el=>el.getAnimations().length')
  click('exit')
  logo.hover()
  assert logo.locator('img').evaluate('el=>getComputedStyle(el).scale')=='none'
  click('quick')
  t.wait_for_timeout(250)
  m=next(f for f in t.frames if 'menu.html' in f.url)
  assert not m.frame_element().evaluate('el=>el.getAnimations().length')
  pin=m.locator('#pinned-sites button').first
  pin.hover()
  assert pin.evaluate("el=>getComputedStyle(el).animationName")=='none'
  assert pin.locator('i').evaluate("el=>getComputedStyle(el).translate")=='none'
  btn('close')
  t.locator('#quick').wait_for()
  assert not errors,errors
  check_youtube_account(c,sw.url.rsplit('/',1)[0])
  check_video_menu(c,sw,sw.url.rsplit('/',1)[0])
  print('Chromium extension checks passed')
 finally:c.close()
