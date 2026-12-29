"""Plays whole games on four phones against a fake Firebase. Needs playwright and Chrome. Run: python3 tests/play.py"""
import functools, http.server, json, pathlib, random, threading
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1', 8772), functools.partial(H, directory=str(root))).serve_forever, daemon=True).start()
FAKE = (root / 'tests/fakefirebase.js').read_text(); U = 'http://127.0.0.1:8772/'; res = []; errs = []
def ok(n, c): res.append(bool(c)); print('ok  ' if c else 'FAIL', n)
NAMES = ['Aidan', 'Bea', 'Cal', 'Dee']; WORDS = ['lovely weather', 'to be fair', 'harbour', 'by the way']
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'])
    ctx = b.new_context(viewport=dict(width=390, height=740), has_touch=True)
    ctx.route('**/firebasejs/**', lambda r: r.fulfill(body=FAKE if 'app-compat' in r.request.url else '', content_type='text/javascript'))
    P = []; code = ''
    for w in NAMES:
        p = ctx.new_page(); p.add_init_script(f"window.__uid='u{w}';const g=Storage.prototype.getItem,s=Storage.prototype.setItem;Storage.prototype.getItem=function(k){{return g.call(this,k.startsWith('deaddrop.')?'{w}'+k:k)}};Storage.prototype.setItem=function(k,v){{return s.call(this,k.startsWith('deaddrop.')?'{w}'+k:k,v)}}")
        p.set_default_timeout(20000); p.on('pageerror', lambda e, w=w: errs.append((w, str(e)))); p.on('dialog', lambda d: d.accept()); p.goto(U if not P else U + '#' + code); p.wait_for_selector('#nick')
        if not P: p.wait_for_timeout(300); p.screenshot(path='/tmp/dd_home.png', full_page=True)
        p.fill('#nick', w)
        if not P: p.click('text=Start a new room'); p.wait_for_selector('.roomcode'); code = p.inner_text('.roomcode')
        else: p.click('button:text-is("Join")'); p.wait_for_selector('.names')
        P.append(p)
        if len(P) == 3: P[0].wait_for_timeout(100); ok('can\'t start with 3', P[0].locator('text=Begin the operation').is_disabled())
    A = P[0]; A.wait_for_timeout(150); A.screenshot(path='/tmp/dd_lobby.png', full_page=True)
    tree = lambda: A.evaluate('__db()')['deaddrop']
    game = lambda: json.loads(tree()['rooms'][code]['game']['json'])
    uid = lambda p: p.evaluate('__uid'); page = lambda u: next(p for p in P if uid(p) == u)
    def tab(p, t): p.click(f'[data-tab={t}]')
    def shot(p, n): p.wait_for_timeout(80); p.screenshot(path=f'/tmp/dd_{n}.png', full_page=True)
    def play(full, lies):
        ok('starts on the file', all(p.locator('.cards').count() == 1 for p in P)); D = json.loads(tree()['secret'][code]['_deal'])['D']
        ok('public game holds no secrets', D['german'] not in json.dumps(game()) and 'team' not in json.dumps(game()) and 'hand' not in json.dumps(game()))
        ok('each sees their own cards', all(set(x.lower() for x in p.locator('.cards figcaption').all_inner_texts()) == set(D['who'][uid(p)]['hand']) for p in P))
        if full: shot(A, 'file0')
        for i, p in enumerate(P):
            tab(p, 'table')
            if full and i == 0:
                p.fill('#phrase', 'zzgl'); ok('nonsense refused', 'dictionary' in p.inner_text('#why') and p.locator('text=Send by pigeon').is_disabled()); p.fill('#phrase', 'ask bea'); ok('names refused', 'gives too much' in p.inner_text('#why')); p.fill('#phrase', '')
                p.click('#phrase'); p.keyboard.type('lovely weather', delay=5); ok('typing keeps focus', p.input_value('#phrase') == 'lovely weather'); shot(p, 'write')
            else: p.fill('#phrase', WORDS[i])
            p.click('text=Send by pigeon'); p.wait_for_timeout(60)
        A.wait_for_timeout(200); ok('moves on to questions', game()['phase'] == 'play' and all(p.locator('[data-role=phrase]').count() == 1 for p in P))
        ph = {uid(p): p.inner_text('[data-role=phrase]') for p in P}; ok('allies share a phrase', all(ph[u] == ph[D['who'][u]['ally']] for u in ph) and len(set(ph.values())) == 2)
        heard = [p for p in P if p.locator('[data-role=heard]').count()]; ok('one on each side overhears the enemy', len(heard) == 2 and D['who'][uid(heard[0])]['team'] != D['who'][uid(heard[1])]['team'] and all(h.inner_text('[data-role=heard]') != ph[uid(h)] for h in heard))
        ok('phrases aren\'t public', not any(w in json.dumps(game()) for w in WORDS))
        if full: shot(heard[0], 'file')
        used = set(); G = game()
        for q in range(4):
            a = page(game()['order'][q]); tab(a, 'table')
            if q % 2 == 0: a.click(f"[data-f={['smoke', 'glasses'][q // 2]}]")
            else: a.click(f"[data-s={D['german'] if q == 1 else random.choice(D['who'][uid(a)]['hand'])}]")
            if full and q == 2: shot(a, 'ask')
            a.click('text=Ask everyone'); A.wait_for_timeout(150)
            for i, p in enumerate(P):
                tab(p, 'table'); truth = p.locator('[data-say]', has_text='The truth').get_attribute('data-say'); other = {'true': 'false', 'false': 'true', '0': '1', '1': '2', '2': '1', '3': '2'}[truth]
                if i in used: ok('second lie blocked', p.locator(f'[data-say="{other}"]').is_disabled())
                elif lies.get(i) == q: p.click(f'[data-say="{other}"]'); used.add(i)
                if full and q == 0 and i == 0: shot(p, 'answer')
                p.click('text=Lock in my answer'); p.wait_for_timeout(50)
                if i == 1: ok('nobody sees answers early', 'a' not in game()['qs'][q])
            A.wait_for_timeout(200); ok(f'answers {q + 1} shown to all', all(p.locator('.ans').count() >= 1 for p in P))
            if full and q == 1: shot(page(game()['order'][3]), 'talk')
        ok('orders after four questions', game()['phase'] == 'orders'); return D
    A.click('text=Begin the operation'); A.wait_for_timeout(250)
    D = play(True, {0: 1, 2: 0})
    # the theory board, by drag and by tap
    t = P[1]; me = D['who'][uid(t)]; ally = me['ally']; foes = [u for u in D['who'] if u not in (uid(t), ally)]; tab(t, 'theory'); t.wait_for_timeout(80)
    def drag(s, u):
        t.evaluate('scrollTo(0,0)'); f = t.locator(f'.tray [data-id={s}]').bounding_box(); to = t.locator(f'[data-row={u}]').bounding_box(); t.mouse.move(f['x'] + 15, f['y'] + 20); t.mouse.down(); t.mouse.move(f['x'] + 30, f['y'] + 60, steps=3); t.mouse.move(to['x'] + 200, to['y'] + 30, steps=5)
        if s == D['german'] and u == ally: t.screenshot(path='/tmp/dd_drag.png')
        t.mouse.up(); t.wait_for_timeout(40)
    drag(D['german'], ally); ok('drag works', t.locator(f'[data-row={ally}] .has button').count() == 1)
    t.click(f".tray [data-id={D['spies'][me['team']]}]"); t.click(f'[data-row={ally}] .nm'); ok('tap works', t.locator(f'[data-row={ally}] .has button').count() == 2)
    for u in foes: drag(D['german'], u)
    lied = {uid(P[0]): 1, uid(P[2]): 0}
    for u, q in lied.items():
        t.locator(f'[data-row={u}] .pills button').nth(q).click()
    t.click(f'[data-team={ally}]'); t.wait_for_timeout(50); v = t.inner_text('[data-role=verdict]').lower()
    ok('theory gives the right orders', f"burn {D['german']} and bring {D['spies'][me['team']]} home" in v); shot(t, 'theory')
    t.reload(); t.wait_for_selector('#tabs button'); t.wait_for_timeout(200); tab(t, 'theory'); ok('theory survives a reload', t.inner_text('[data-role=verdict]').lower() == v)
    # host's phone reloads mid-game
    A.reload(); A.wait_for_selector('#tabs button'); A.wait_for_timeout(250)
    for i, p in enumerate(P):
        tab(p, 'table'); w = D['who'][uid(p)]; own = D['spies'][w['team']]; burn, home = (D['german'], own) if w['team'] == 0 else (own, w['double'])
        p.click(f'[data-pick=burn] [data-id={burn}]'); p.click(f'[data-pick=home] [data-id={home}]')
        if i == 0: shot(p, 'orders')
        p.locator('.btn', has_text='Burn ').click(); p.wait_for_timeout(60)
        if i == 0: ok('orders are private', 'orders' not in json.dumps(game()).replace('"phase": "orders"', '')); p.click('text=Change my orders'); p.wait_for_timeout(60); p.locator('.btn', has_text='Burn ').click(); p.wait_for_timeout(60)
    A.wait_for_timeout(300); ok('score', all(p.inner_text('[data-role=score]') == '8–0' for p in P)); shot(P[3], 'end')
    F = game()['final']; ok('lies recorded', F['lies']['uAidan'] == 1 and F['lies']['uCal'] == 0 and F['lies']['uBea'] is None); ok('log has no names', len(tree()['logs']) == 1 and not any(n in json.dumps(tree()['logs']) for n in NAMES))
    A.click('text=Play again'); A.wait_for_timeout(300); play(False, {}); ok('fresh theory', P[1].evaluate("document.querySelectorAll('.has button').length") == 0)
    P[2].evaluate(f"firebase.database().ref('deaddrop/rooms/{code}/players/uCal/online').set(false)"); A.wait_for_timeout(100); ok('says who dropped out', 'Cal has lost connection' in A.inner_text('#app'))
    A.click('#menuBtn'); A.fill('#note', 'Fun'); A.click('text=Save note'); A.wait_for_timeout(80); ok('note saved', 'Fun' in json.dumps(tree()['notes'])); A.click('text=Abandon this game'); A.wait_for_timeout(200); ok('back to the lobby', all(p.locator('.roomcode').count() == 1 for p in P))
    ok('no sideways scrolling', all(p.evaluate('document.documentElement.scrollWidth') <= 390 for p in P)); ok('no errors', not errs); print(errs[:4])
print(sum(res), 'of', len(res), 'passed'); raise SystemExit(0 if all(res) else 1)
