from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path('extension').resolve()
os.environ['PLAYWRIGHT_BROWSERS_PATH']=str(Path.home()/'AppData/Local/ms-playwright')
with sync_playwright() as p:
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
  t.select_option('#theme','dark')
  t.check('#demo')
  t.keyboard.press('Escape')
  click('edge')
  assert t.locator('#arc a').count()==4
  assert t.locator('#arc').evaluate('el=>getComputedStyle(el).backgroundImage')=='none'
  other=c.new_page()
  other.set_default_timeout(4000)
  other.route('https://example.org/**',lambda r:r.fulfill(content_type='text/html',body='<input autofocus>'))
  other.goto('https://example.org/chust')
  other.wait_for_selector('chust-edge',state='attached')
  session=c.new_cdp_session(other)
  def edge_state(target=session):
   tree=target.send('DOM.getDocument',{'depth':-1,'pierce':True})['root']
   html=next(node for node in tree['children'] if node['nodeName']=='HTML')
   host=next(node for node in html['children'] if node['nodeName']=='CHUST-EDGE')
   arc=host['shadowRoots'][0]['children'][1]
   return ['hidden' in arc['attributes'],arc['childNodeCount']]
  other.wait_for_timeout(350)
  assert edge_state()==[False,4]
  other.evaluate("document.querySelector('chust-edge').remove()")
  other.wait_for_selector('chust-edge',state='attached',timeout=1500)
  assert edge_state()==[False,4]
  other.evaluate("""()=>{
   const cover=document.createElement('div')
   cover.style.cssText='position:fixed;inset:0;z-index:2147483647;background:white'
   document.body.append(cover)
  }""")
  t.bring_to_front()
  other.bring_to_front()
  other.wait_for_function("""() => document.elementFromPoint(innerWidth-10,innerHeight/2)?.localName==='chust-edge'""")
  assert other.locator('chust-edge').count()==1
  def youtube_page(route):
   route.fulfill(content_type='text/html',body='<title>YouTube shortcut</title>')
  c.route('https://www.youtube.com/**',youtube_page)
  def verify_shortcut(activate):
   with c.expect_page(timeout=4000) as opened:
    activate()
   destination=opened.value
   destination.wait_for_url('https://www.youtube.com/',timeout=4000)
   destination.wait_for_selector('chust-edge',state='attached',timeout=4000)
   assert edge_state(c.new_cdp_session(destination))==[True,4], 'destination menu still open'
   assert edge_state()==[True,4], 'web tab menu still open'
   assert t.locator('#edge').get_attribute('aria-expanded')=='false', 'new tab menu still open'
   destination.close()
  t.bring_to_front()
  verify_shortcut(lambda:t.locator('#arc a').first.click())
  other.bring_to_front()
  def open_web_edge():
   other.mouse.click(other.viewport_size['width']-12,other.viewport_size['height']//2)
   t.locator('#edge[aria-expanded="true"]').wait_for(state='attached')
  open_web_edge()
  verify_shortcut(lambda:other.keyboard.press('Enter'))
  c.unroute('https://www.youtube.com/**',youtube_page)
  other.bring_to_front()
  open_web_edge()
  other.keyboard.press('Alt+m')
  other.wait_for_timeout(450)
  web_menu=next(f for f in other.frames if 'menu.html' in f.url)
  web_menu.click('#tube')
  check_empty_search(web_menu,'#q','#find')
  with other.expect_event('framedetached',predicate=lambda f:f==web_menu):
   web_menu.press('#q','Alt+m')
  other.keyboard.press('Escape')
  t.locator('#edge[aria-expanded="false"]').wait_for(state='attached')
  other.mouse.click(other.viewport_size['width']-12,other.viewport_size['height']//2)
  t.locator('#edge[aria-expanded="true"]').wait_for(state='attached')
  assert edge_state()==[False,4]
  other.close()
  t.bring_to_front()
  arc_icon=t.locator('#arc a i').first
  arc_icon.hover()
  t.wait_for_timeout(250)
  assert float(arc_icon.evaluate("el=>getComputedStyle(el).scale"))>1
  t.keyboard.press('Escape')
  assert t.locator('#edge').evaluate('el=>el===document.activeElement')
  t.keyboard.press('Alt+m')
  t.wait_for_timeout(350)
  m=next(f for f in t.frames if 'menu.html' in f.url)
  btn=lambda s:m.locator('#'+s).click()
  with t.expect_event('framedetached',predicate=lambda f:f==m):
   m.press('#home','Alt+m')
  t.keyboard.press('Alt+m')
  t.wait_for_timeout(350)
  m=next(f for f in t.frames if 'menu.html' in f.url)
  shortcut=m.locator('.grid button').first
  shortcut.hover()
  t.wait_for_timeout(250)
  assert float(shortcut.locator('i').evaluate("el=>getComputedStyle(el).scale"))>1
  btn('edit')
  m.locator('#name').fill('Example')
  m.locator('#url').fill('example.org')
  btn('add')
  btn('mail')
  assert m.locator('.letter').count()==3
  m.locator('#filter').fill('회의')
  assert m.locator('.letter:visible').count()==1
  btn('write')
  m.locator('#subject').fill('테스트')
  btn('tube')
  m.locator('#q').fill('산')
  btn('find')
  m.locator('.result').first.click()
  btn('back')
  assert m.locator('#q').input_value()=='산'
  btn('close')
  t.reload()
  t.wait_for_selector('html[data-theme=dark]')
  click('edge')
  assert t.locator('#arc a').count()==5
  t.keyboard.press('Escape')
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
  btn('mail')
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
  assert m.locator('#screen iframe').get_attribute('src').endswith('/embed/abcdefghijk')
  btn('close')
  t.route('https://www.googleapis.com/chust-check',lambda r:r.fulfill(content_type='text/html',body='<input autofocus>'))
  t.goto('https://www.googleapis.com/chust-check')
  sw.evaluate("async()=>toggle((await chrome.tabs.query({active:true,lastFocusedWindow:true}))[0])")
  t.wait_for_timeout(500)
  m=next(f for f in t.frames if 'menu.html' in f.url)
  m.wait_for_selector('#edit')
  assert m.evaluate('innerWidth===520 && innerHeight===210')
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
  t.uncheck('#demo')
  t.locator('#sites input').first.uncheck()
  t.locator('#arc a').nth(4).wait_for(state='detached')
  t.locator('#sites input').first.check()
  t.locator('#arc a').nth(4).wait_for(state='attached')
  t.locator('#sites button').nth(1).click()
  t.wait_for_timeout(150)
  assert t.locator('#arc a').first.get_attribute('title')=='Gmail'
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
  btn('mail')
  m.locator('.letter').get_by_text('Test & review').wait_for()
  assert m.locator('.letter b').inner_text()=='Example'
  t.route('https://www.youtube.com/results**',lambda r:r.fulfill(content_type='text/html',body="""<script>var ytInitialData = {"contents":[{"videoRenderer":{"videoId":"abcdefghijk","title":{"runs":[{"text":"Example & test"}]}}},{"lockupViewModel":{"contentId":"12345678901","contentType":"LOCKUP_CONTENT_TYPE_VIDEO","metadata":{"lockupMetadataViewModel":{"title":{"content":"Second"}}}}}]};</script>"""))
  t.route('https://i.ytimg.com/**',lambda r:r.abort())
  btn('tube')
  m.fill('#q','sample')
  btn('find')
  m.get_by_text('Example & test').wait_for()
  assert m.locator('.result').count()==2
  m.locator('.result').first.click()
  assert m.locator('#screen iframe').get_attribute('src').endswith('/embed/abcdefghijk')
  btn('back')
  assert m.locator('#q').input_value()=='sample'
  btn('close')
  t.emulate_media(reduced_motion='reduce')
  click('settings')
  assert not t.locator('aside').evaluate('el=>el.getAnimations().length')
  click('exit')
  click('edge')
  t.locator('#arc a').first.hover()
  assert t.locator('#arc a i').first.evaluate('el=>getComputedStyle(el).scale')=='none'
  t.keyboard.press('Escape')
  click('quick')
  t.wait_for_timeout(250)
  m=next(f for f in t.frames if 'menu.html' in f.url)
  assert not m.frame_element().evaluate('el=>el.getAnimations().length')
  btn('close')
  t.locator('#quick').wait_for()
  assert not errors,errors
  print('Chromium extension checks passed')
 finally:c.close()
