"""End-to-end test: 13 separate browser 'devices' use the built /awards/ page against the mock server.
Run from the repo root after starting: python3 -m http.server 8791 (in /tmp/site) and node mock-server.js 8792."""
import asyncio, json, urllib.request
from playwright.async_api import async_playwright

PAGE = 'http://localhost:8791/awards/'
import os
API = 'http://127.0.0.1:8792'
LIVE = os.environ.get('E2E_LIVE') == '1'
ok = 0
def check(cond, msg):
    global ok
    if not cond: raise AssertionError(msg)
    ok += 1; print('ok ', msg)
def rows(): return json.loads(urllib.request.urlopen(API + '/__rows').read())

NEXT = [0]
async def open_dev(b, errs, same_as=None, private_ok=True):
    # each simulated phone gets its own screen size, so the phone check sees different phones
    if same_as is None: NEXT[0] += 1; n = NEXT[0]
    else: n = same_as
    ctx = await b.new_context(viewport={'width': 420, 'height': 900}, screen={'width': 360 + n, 'height': 800})
    ctx.n = n
    if private_ok: await ctx.add_init_script("try { localStorage.setItem('vaagai26:notPrivate', '1') } catch (e) {}")
    pg = await ctx.new_page()
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(PAGE)
    return ctx, pg

async def unlock(pg, pin='0000'):
    await pg.wait_for_function("!document.querySelector('#gate').classList.contains('on') || document.querySelector('#gForm').dataset.state === 'pin'", timeout=15000)
    if await pg.evaluate("!document.querySelector('#gate').classList.contains('on')"):
        return  # a device that has already voted gets straight in
    await pg.fill('#gPin', pin)
    if pin == '0000':
        await pg.wait_for_selector('#gate:not(.on)', state='attached', timeout=15000)
        await pg.wait_for_function("document.querySelector('#status').textContent === 'Live voting'", timeout=15000)

async def vote(pg, opt):
    await pg.click(f'button.opt[data-id="{opt}"]')
    await pg.click('#voteBtn')
    await pg.wait_for_selector('.lockmsg', timeout=20000)

async def total(pg): return int((await pg.text_content('#totN')).replace(',', ''))

async def main():
    errs = []
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        c1, d1 = await open_dev(b, errs)
        await d1.wait_for_selector('#gate.on')
        hidden = await d1.evaluate("getComputedStyle(document.querySelector('.hero')).visibility")
        check(hidden == 'hidden', 'poll is hidden behind the PIN screen')
        await d1.fill('#gPin', '1234')
        await d1.wait_for_function("document.querySelector('#gErr').textContent.includes('isn')", timeout=15000)
        check(await d1.is_visible('#gate.on'), 'wrong PIN is refused')
        await d1.fill('#gPin', '0000')
        await d1.wait_for_selector('#gate:not(.on)', state='attached', timeout=15000)
        check(True, 'PIN 0000 opens the poll')
        await vote(d1, 'aravind-gunasekar')
        await d1.wait_for_function("document.querySelector('#totN').textContent === '1'", timeout=5000)
        check(True, 'first vote: total shows 1')

        # 9 more devices vote at the same time
        devs = [await open_dev(b, errs) for _ in range(9)]
        await asyncio.gather(*[unlock(pg) for _, pg in devs])
        opts = ['aravind-gunasekar', 'shabbir-ahmed', 'kannan-jeevanantham', 'savukku-shankar']
        await asyncio.gather(*[vote(pg, opts[i % 4]) for i, (_, pg) in enumerate(devs)])
        r = [x for x in rows() if x[2] == 'journalist']
        check(len(r) == 10 and len({x[1] for x in r}) == 10, '10 devices voting at once -> exactly 10 stored votes, all different devices')
        await d1.wait_for_function("document.querySelector('#totN').textContent === '10'", timeout=9000)
        check(True, 'device 1 sees the total update to 10 without reloading')

        c11, d11 = await open_dev(b, errs); await unlock(d11)
        await d11.click('button.opt[data-id="savukku-shankar"]')
        import time; t0 = time.time()
        await d11.click('#voteBtn')
        await d1.wait_for_function("document.querySelector('#totN').textContent === '11'", timeout=9000)
        lag = time.time() - t0
        await d11.wait_for_selector('.lockmsg', timeout=20000)
        check(True, '11th vote shows up on device 1 (%.1f s after tapping Vote)' % lag)
        if LIVE: check(lag < 3.5, 'with live push, other screens update within seconds (polling alone would take up to 30 s)')

        # refresh: still locked, no vote button, PIN remembered
        _, d3 = devs[2]
        await d3.reload(); await d3.wait_for_selector('#gate:not(.on)', state='attached', timeout=15000)
        await d3.wait_for_selector('.lockmsg', timeout=15000)
        check(await d3.query_selector('#voteBtn') is None, 'after refresh the voted category shows results only (no vote button)')

        # a forced second vote straight to the server is refused
        res = await d3.evaluate("""async () => { const d = JSON.parse(localStorage.getItem('vaagai26:deviceId'));
            const r = await fetch('%s/exec', {method: 'POST', body: JSON.stringify({pin: '0000', device: d, cat: 'journalist', opt: 'shabbir-ahmed'})}); return r.json(); }""" % API)
        check(res['ok'] is False and res['error'] == 'already_voted', 'a forced second vote from the same device is refused by the server')
        check(len([x for x in rows() if x[2] == 'journalist']) == 11, 'count stays at 11')

        # cleared site storage: device is still recognised (cookie)
        _, d4 = devs[3]
        await d4.evaluate('localStorage.clear()'); await d4.reload(); await unlock(d4)
        await d4.wait_for_selector('.lockmsg', timeout=15000)
        check(True, 'after clearing local storage the device is still recognised as having voted')

        # cleared storage and cookies: device is still recognised (IndexedDB)
        c5, d5 = devs[4]
        await d5.evaluate('localStorage.clear()'); await c5.clear_cookies(); await d5.reload(); await unlock(d5)
        await d5.wait_for_selector('.lockmsg', timeout=15000)
        check(True, 'after clearing storage and cookies the device is still recognised')

        # double-tap on the vote button counts once
        c12, d12 = await open_dev(b, errs); await unlock(d12)
        await d12.click('button.opt[data-id="kannan-jeevanantham"]')
        await d12.evaluate("const b = document.querySelector('#voteBtn'); b.click(); b.click(); b.click();")
        await d12.wait_for_selector('.lockmsg', timeout=20000)
        await asyncio.sleep(1.5)
        dev12 = await d12.evaluate("JSON.parse(localStorage.getItem('vaagai26:deviceId'))")
        mine = [x for x in rows() if x[2] == 'journalist' and x[1] == dev12]
        check(len(mine) == 1, 'double-tapping Vote stores one vote')

        # voting in a second category counts separately
        mi = await d12.evaluate("[...document.querySelectorAll('.tile')].findIndex(t => t.textContent.includes('Movie of'))")
        await d12.click(f'.tile[data-i="{mi}"]')
        await vote(d12, 'dc')
        check(len([x for x in rows() if x[2] == 'movie']) == 1, 'a vote in another category is counted on its own')

        # totals match the stored rows exactly
        res = json.loads(urllib.request.urlopen(API + '/exec?pin=0000').read())
        s = sum(sum(m.values()) for m in res['counts'].values())
        check(s == len(rows()) == res['total'] == 13, f'server totals ({s}) equal the stored rows ({len(rows())})')
        await d1.wait_for_function("document.querySelector('#totN').textContent === '12'", timeout=9000)
        check(True, 'device 1 shows 12 journalist votes')

        # after the last category: optional city and age card
        cats = await d12.evaluate("[...document.querySelectorAll('.tile')].length")
        for i in range(cats):
            await d12.click(f'.tile[data-i="{i}"]')
            if await d12.query_selector('#voteBtn'):
                await d12.click('#poll button.opt')
                await d12.click('#voteBtn')
                await d12.wait_for_selector('.lockmsg', timeout=20000)
        await d12.wait_for_selector('#about', timeout=5000)
        check(True, 'after voting in every category the city/age card appears')
        await d12.fill('#abAge', '7'); await d12.click('[data-about=send]')
        check('between 10 and 100' in await d12.text_content('#abErr'), 'an impossible age is refused with a message')
        await d12.click('#abPick'); await d12.wait_for_selector('#distScrim.on')
        check(await d12.evaluate("document.querySelectorAll('#dpList .dopt').length") == 39, 'district picker lists all 38 districts plus Outside Tamil Nadu')
        await d12.fill('#dpSearch', 'madu')
        check(await d12.evaluate("[...document.querySelectorAll('#dpList .dopt')].map(b => b.dataset.v).join()") == 'Madurai,__other', 'searching narrows the list')
        await d12.click('#dpList .dopt[data-v="Madurai"]')
        await d12.wait_for_selector('#distScrim:not(.on)', state='attached')
        check((await d12.text_content('#abPickV')) == 'Madurai', 'picking a district fills the field and closes the panel')
        await d12.fill('#abAge', '27')
        await d12.wait_for_timeout(1200)
        await d12.screenshot(path='/tmp/e2e-about.png')
        await d12.click('[data-about=send]')
        await d12.wait_for_selector('.ab-done', timeout=15000)
        v = json.loads(urllib.request.urlopen(API + '/__voters').read())
        check(len(v) == 1 and v[0][2:4] == ['Madurai', '27'] and v[0][4] == str(cats), 'city and age are saved once, with how many categories that device voted')
        await d12.reload(); await d12.wait_for_selector('.lockmsg', timeout=15000)
        check(await d12.query_selector('#about') is None, 'the card does not come back after answering')

        # skipping works too
        c13, d13 = await open_dev(b, errs); await unlock(d13)
        await d13.click(f'.tile[data-i="{cats-1}"]'); await vote(d13, 'chennai')
        await d13.wait_for_selector('#about', timeout=5000)
        await d13.click('#abPick'); await d13.click('#dpList .dopt[data-v="__other"]')
        check(await d13.is_visible('#abCity'), '"Outside Tamil Nadu" opens a box to type the city')
        await d13.click('[data-about=skip]')
        await d13.wait_for_function("!document.querySelector('#about')", timeout=5000)
        check(len(json.loads(urllib.request.urlopen(API + '/__voters').read())) == 1, 'Skip saves nothing')

        # the incognito trick: same phone, new private window -> refused by the server
        cp, dp = await open_dev(b, errs, same_as=c1.n)
        await unlock(dp)
        # With a real network address the page already knows this phone's pick when it opens; otherwise the server refuses the vote.
        await dp.wait_for_timeout(1500)
        if not await dp.query_selector('.lockmsg'):
            await dp.click('button.opt[data-id="kannan-jeevanantham"]'); await dp.click('#voteBtn')
            await dp.wait_for_selector('.lockmsg', timeout=20000)
        check(len([x for x in rows() if x[2] == 'journalist']) == 12,
              'same phone in a new private window cannot vote again (count unchanged)')
        cq, dq = await open_dev(b, errs, private_ok=False)
        await unlock(dq)
        check(await dq.is_visible('.privnote') and await dq.query_selector('#voteBtn') is None, 'a private window sees "vote in your normal browser" instead of the Vote button')
        await dq.click('[data-notprivate]')
        check(await dq.is_visible('#voteBtn'), '"I\'m not in a private window" brings the Vote button back')

        # PIN change locks everyone out
        if LIVE: cx, dx = await open_dev(b, errs); await unlock(dx)
        urllib.request.urlopen(API + '/__setpin?pin=5555')
        if LIVE:
            # a page that has not voted yet is locked out; a device that already voted keeps its access
            await dx.wait_for_selector('#gate.on', timeout=9000)
            check('changed' in await dx.text_content('#gErr'), 'when the PIN changes, open pages go back to the PIN screen')
            await d1.reload(); await d1.wait_for_selector('.lockmsg', timeout=15000)
            check(await d1.evaluate("!document.querySelector('#gate').classList.contains('on')"), 'a device that already voted still sees the page after the PIN changes (no PIN asked)')
            cn, dn = await open_dev(b, errs)
            await dn.wait_for_function("document.querySelector('#gForm').dataset.state === 'pin'", timeout=15000)
            check(True, 'a new visitor is asked for the new PIN')
        else:
            await d1.wait_for_selector('#gate.on', timeout=9000)
            check('changed' in await d1.text_content('#gErr'), 'when the PIN changes, open pages go back to the PIN screen')

        # PIN switched off: new visitors go straight in, no PIN screen
        urllib.request.urlopen(API + '/__setpin?pin=off')
        c14, d14 = await open_dev(b, errs)
        await d14.wait_for_selector('#gate:not(.on)', state='attached', timeout=15000)
        await d14.wait_for_function("document.querySelector('#status').textContent === 'Live voting'", timeout=15000)
        check(await d14.evaluate("getComputedStyle(document.querySelector('.hero')).visibility") == 'visible', 'with the PIN switched off, the poll opens without a PIN')
        await vote(d14, 'savukku-shankar')
        check(True, 'and votes still work')

        check(not errs, 'no page errors ' + str(errs[:3]))
        await d12.screenshot(path='/tmp/e2e-d12.png')
        await b.close()
    print(f'\n{ok} end-to-end checks passed')

asyncio.run(main())
