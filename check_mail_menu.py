"""Gmail menu regression checks in an isolated Chromium extension profile."""
import os
from pathlib import Path
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import expect, sync_playwright

root = Path(__file__).resolve().parent / 'extension'
installed = Path.home() / 'AppData/Local/ms-playwright'
if installed.is_dir():
    os.environ.setdefault('PLAYWRIGHT_BROWSERS_PATH', str(installed))

with sync_playwright() as playwright:
    browser = playwright.chromium.launch_persistent_context(
        '', channel='chromium', headless=True,
        args=[f'--load-extension={root}', f'--disable-extensions-except={root}'])
    try:
        worker = browser.service_workers[0] if browser.service_workers else browser.wait_for_event('serviceworker')
        worker.evaluate("chrome.storage.local.set({demo:true,mailAccount:2})")
        page = browser.new_page()
        page.set_default_timeout(5000)
        page.goto(worker.url.rsplit('/', 1)[0] + '/menu.html')
        page.evaluate("""() => {
          window.opened = []
          chrome.tabs.create = async ({url}) => {
            if (window.failOpen) throw Error('unavailable')
            window.opened.push(url)
            return {id:123}
          }
        }""")
        page.click('#chust-mark')
        page.click('#tool-mail')
        letters = page.locator('.letter:visible')
        expect(letters).to_have_count(3)
        page.get_by_role('button', name='오늘', exact=True).click()
        expect(letters).to_have_count(2)
        page.get_by_role('button', name='중요', exact=True).click()
        expect(letters).to_have_count(1)
        page.get_by_role('button', name='전체', exact=True).click()
        page.fill('#filter', 'from:travel subject:산책')
        expect(letters).to_have_count(1)
        page.press('#filter', 'Enter')
        assert '/u/2/#search/' in page.evaluate('opened.at(-1)')
        page.press('#filter', 'Escape')
        expect(letters).to_have_count(3)
        page.fill('#filter', '자료를 공유')
        letters.click()
        expect(page.locator('.mail-preview')).to_contain_text('내일 회의에서')
        page.keyboard.press('Escape')
        expect(letters).to_have_count(1)
        page.press('#filter', 'Escape')
        page.get_by_text('이번 주 산책 코스', exact=True).click()
        page.click('#vip')
        expect(letters.first).to_contain_text('이번 주 산책')
        page.get_by_role('button', name='VIP', exact=True).click()
        expect(letters).to_have_count(1)
        letters.click()
        page.click('#ignore-mail')
        page.click('dialog button[value=cancel]')
        expect(page.locator('#vip')).to_have_text('VIP 해제')
        page.click('#ignore-mail')
        page.click('dialog button[value=accept]')
        expect(letters).to_have_count(0)
        page.get_by_role('button', name='전체', exact=True).click()
        expect(letters).to_have_count(2)
        letters.first.click()
        page.click('#hide-mail')
        expect(letters).to_have_count(1)
        page.click('#write')
        subject, body = '회의 & 검토 #1', '첫 줄?\n두 번째 + 줄'
        page.fill('#subject', subject)
        page.fill('#body', body)
        page.fill('#to', 'user@example.org, invalid')
        page.click('#continue')
        assert page.locator('#to').evaluate('el=>!el.checkValidity()')
        page.fill('#to', 'user@example.org, next@example.org')
        upload = dict(name='note.txt', mimeType='text/plain', buffer=b'test')
        page.set_input_files('#mail-files', upload)
        page.set_input_files('#mail-files', upload)
        expect(page.locator('.mail-file')).to_have_count(1)
        expect(page.locator('#file-notice')).to_contain_text('건너뛰었습니다')
        page.evaluate("""() => {
          const transfer = new DataTransfer()
          transfer.items.add(new File([new Uint8Array(25*1024*1024)],'big.bin'))
          document.querySelector('#mail-compose').dispatchEvent(new DragEvent('drop',{dataTransfer:transfer}))
        }""")
        expect(page.locator('#continue')).to_be_disabled()
        page.get_by_role('button', name='big.bin 제거').click()
        expect(page.locator('#file-notice')).to_contain_text('직접 선택')
        page.click('#clear')
        page.click('dialog button[value=cancel]')
        page.click('#list')
        page.click('#write')
        expect(page.locator('#subject')).to_have_value(subject)
        expect(page.locator('.mail-file')).to_have_count(1)
        page.evaluate('window.failOpen = true')
        page.click('#continue')
        expect(page.locator('#state')).to_contain_text('초안은 유지')
        expect(page.locator('#body')).to_have_value(body)
        page.evaluate('window.failOpen = false')
        page.click('#continue')
        url = urlparse(page.evaluate('opened.at(-1)'))
        fields = parse_qs(url.query)
        assert url.path == '/mail/u/2/' and fields['body'] == [body] and fields['su'] == [subject]
        assert fields['to'] == ['user@example.org, next@example.org']
        assert 'note.txt' not in page.evaluate("chrome.storage.session.get(null).then(JSON.stringify)")
        worker.evaluate("chrome.storage.local.set({mailAccount:1})")
        expect(letters).to_have_count(3)
        page.click('#write')
        expect(page.locator('#subject')).to_have_value('')
        expect(page.locator('.mail-file')).to_have_count(0)
        worker.evaluate("chrome.storage.local.set({mailAccount:2})")
        expect(letters).to_have_count(1)
        page.click('#write')
        expect(page.locator('#subject')).to_have_value(subject)
        page.click('#clear')
        page.click('dialog button[value=accept]')
        expect(page.locator('#body')).to_have_value('')
        expect(page.locator('.mail-file')).to_have_count(0)
        worker.evaluate("""() => {
          globalThis.mailStatus = 401
          globalThis.fetch = async () => {
            if (globalThis.mailStatus === 0) throw new TypeError('offline')
            if (globalThis.mailStatus === 200) return new Response('<feed><fullcount>0</fullcount></feed>')
            return new Response('',{status:globalThis.mailStatus})
          }
          return chrome.storage.local.set({demo:false})
        }""")
        expect(page.locator('#state')).to_contain_text('로그인')
        worker.evaluate('globalThis.mailStatus=503')
        page.click('#refresh')
        expect(page.locator('#state')).to_contain_text('HTTP 503')
        worker.evaluate('globalThis.mailStatus=0')
        page.click('#refresh')
        expect(page.locator('#state')).to_contain_text('네트워크')
        worker.evaluate('globalThis.mailStatus=200')
        page.click('#refresh')
        expect(page.locator('#none')).to_contain_text('안 읽은 메일이 없습니다')
        assert page.locator('#external').is_enabled()
        # A delayed Atom reply from the old account must not restore its mailbox.
        worker.evaluate("""() => {
          const feed = (address,id,subject) => new Response(
            '<feed><title>Gmail - Inbox for '+address+'</title><fullcount>9</fullcount>'+
            '<entry><id>'+id+'</id><title>'+subject+'</title><author><name>Team</name>'+
            '<email>test@example.org</email></author><summary>&lt;img src=x&gt;</summary>'+
            '<link href="https://mail.google.com/mail/?message_id='+id+'"/></entry></feed>')
          globalThis.fetch = url => {
            if (url.includes('/u/2/')) return new Promise(resolve => {
              globalThis.releaseOld = () => resolve(feed('old@example.invalid','aa','Old account'))
            })
            return Promise.resolve(feed('other+test@example.invalid','bb','Current account'))
          }
        }""")
        page.click('#refresh')
        expect(page.locator('#refresh')).to_be_disabled()
        worker.evaluate("chrome.storage.local.set({mailAccount:1})")
        expect(letters).to_have_text(['TeamCurrent account'])
        worker.evaluate("globalThis.releaseOld()")
        expect(page.locator('#mail-count')).to_contain_text('안 읽음 9개')
        page.click('#more-mail')
        parsed = urlparse(page.evaluate('opened.at(-1)'))
        assert parse_qs(parsed.query)['authuser'] == ['other+test@example.invalid']
        assert parsed.fragment == 'search/in%3Ainbox%20is%3Aunread'
        letters.click()
        expect(page.locator('.mail-preview')).to_contain_text('<img src=x>')
        expect(page.locator('.mail-preview img')).to_have_count(0)
        page.click('#original')
        original = urlparse(page.evaluate('opened.at(-1)'))
        assert original.fragment == 'inbox/bb'
        assert parse_qs(original.query)['authuser'] == ['other+test@example.invalid']
        page.click('#back-mail')
        page.click('#write')
        page.fill('#subject', subject)
        page.click('#continue')
        fields = parse_qs(urlparse(page.evaluate('opened.at(-1)')).query)
        assert fields['authuser'] == ['other+test@example.invalid']
        assert fields['su'] == [subject]
        print('Gmail menu, draft and attachment checks passed')
    finally:
        browser.close()
