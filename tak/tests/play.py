"""Plays games on two phones against a fake Firebase. Needs playwright and Chrome. Run: python3 tests/play.py"""
import functools, http.server, json, pathlib, sys, threading
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
sv = http.server.ThreadingHTTPServer(('127.0.0.1', 8768), functools.partial(Q, directory=str(root)))
threading.Thread(target=sv.serve_forever, daemon=True).start()
FAKE = (root / 'tests/fakefirebase.js').read_text(); U = 'http://127.0.0.1:8768/'; results = []
def ok(name, cond): results.append(bool(cond)); print('ok  ' if cond else 'FAIL', name)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport=dict(width=390, height=690), device_scale_factor=2, has_touch=True, is_mobile=True, color_scheme='dark')
    ctx.route('**/firebasejs/**', lambda r: r.fulfill(body=FAKE if 'app-compat' in r.request.url else '', content_type='text/javascript'))
    errs = []
    def page(who):
        p = ctx.new_page(); p.add_init_script(f"window.__uid='u{who}';"); p.on('pageerror', lambda e: errs.append((who, str(e)))); p.set_default_timeout(4000); return p
    A, B = page('A'), page('B'); W = lambda ms=250: A.wait_for_timeout(ms)
    shot = lambda p, n: p.screenshot(path=f'/tmp/t_{n}.png')
    sq = lambda p, *s: [p.click(f'[data-sq={x}]') for x in s]
    btn = lambda p, t: p.click(f'#app button:text-is("{t}")')
    DB = lambda: json.loads(A.evaluate('localStorage.fakedb'))['tak']['rooms']
    A.goto(U); A.evaluate('localStorage.clear()'); A.reload(); W(400); shot(A, 'home')
    btn(A, 'Start a game'); ok('asks for a name', 'name first' in A.inner_text('.err'))
    A.fill('#nick', 'Aidan'); btn(A, 'White'); btn(A, 'Start a game'); A.wait_for_selector('.code'); code = A.inner_text('.code'); shot(A, 'lobby')
    G = lambda: json.loads(DB()[code]['game']['json'])
    B.goto(U + '#' + code); B.wait_for_selector('#nick'); shot(B, 'door'); ok('invite names the friend', 'Play Aidan' in B.inner_text('h1'))
    B.fill('#nick', 'Ben'); btn(B, 'Join the game'); W(400); ok('game starts on both', A.locator('.board').count() == 1 and B.locator('.board').count() == 1)
    turn = {'w': A, 'b': B}
    def place(p, s, kind=None):
        if kind: p.click(f'.pick button:has-text("{kind}")')
        sq(p, s); btn(p, 'Place'); W(120)
    sq(B, 'c3'); ok('can\'t move out of turn', B.locator('.ghost').count() == 0)
    shot(A, 'first'); sq(A, 'a5'); shot(A, 'ghost'); ok('nothing sent before confirming', G()['moves'] == []); btn(A, 'Place'); W()
    ok('first stone is the other colour', 'black flat' in B.get_attribute('[data-sq=a5]', 'aria-label'))
    place(B, 'e1'); place(A, 'c3'); place(B, 'c4'); place(A, 'b3'); place(B, 'd4', 'Wall'); place(A, 'd3'); shot(B, 'warn')
    ok('no false alarm two moves out', 'Tak!' not in B.inner_text('.tip'))
    place(B, 'b4'); place(A, 'a3'); W(); shot(B, 'tak'); ok('Tak warning', 'Tak!' in B.inner_text('.tip')); btn(B, 'Show'); ok('shows the square', B.get_attribute('.sq.show', 'data-sq') == 'e3'); shot(B, 'show')
    sq(B, 'e5'); ok('warned about a move that doesn\'t help', 'doesn\'t stop' in B.inner_text('.tip')); btn(B, 'Cancel')
    B.click('.pick button:has-text("Wall")'); sq(B, 'e3'); ok('told when a block works', 'stops Aidan' in B.inner_text('.tip')); shot(B, 'block'); btn(B, 'Place'); W()
    # captures, then a tall stack carried along a row
    sq(A, 'c3', 'c4'); ok('captures', 'captures' in A.inner_text('.tip')); btn(A, 'Move'); W(); place(B, 'c5'); place(A, 'e4', 'Cap'); W()
    sq(B, 'c5', 'c4'); btn(B, 'Move'); W(); ok('3-high stack', G()['moves'][-1] == 'c5-' and A.locator('[data-sq=c4] .num').inner_text() == '3')
    sq(A, 'c4'); W(100); ok('can look inside their stack', A.locator('.pile i').count() == 3); sq(A, 'c4'); place(A, 'a1')
    sq(B, 'c4'); W(100); shot(B, 'stack'); ok('carries all by default', B.inner_text('.carry b') == '3')
    ok('can\'t walk onto a wall', 'can' not in B.get_attribute('[data-sq=d4]', 'class').split()); sq(B, 'b4', 'a4'); shot(B, 'path')
    ok('path preview', 'b4 (1), a4 (2)' in B.inner_text('.ask')); sq(B, 'b4'); ok('tap a passed square to leave more', 'b4 (2), a4 (1)' in B.inner_text('.ask'))
    B.click('[aria-label="Carry one fewer"]'); ok('carry fewer mid-path', 'b4 (1), a4 (1)' in B.inner_text('.ask')); B.click('[aria-label="Carry one more"]'); btn(B, 'Move'); W(400)
    ok('spread sent', G()['moves'][-1] in ('3c4<12', '3c4<21')); last = G()['moves'][-1]
    # capstone flattens a wall
    sq(A, 'e4', 'e3'); ok('capstone can flatten a wall', 'white capstone on a stack of 2' in A.get_attribute('[data-sq=e3]', 'aria-label')); shot(A, 'smash'); btn(A, 'Cancel')
    A.click('[aria-label="Take back"]'); btn(A, 'Ask'); W(); ok('take-back is asked', 'take back' in B.inner_text('.act')); n = len(G()['moves']); btn(B, 'Decline'); W(); ok('and can be refused', len(G()['moves']) == n and not G()['offer'])
    A.click('[aria-label="Take back"]'); btn(A, 'Ask'); W(); btn(B, 'Accept'); W(); ok('and accepted', len(G()['moves']) == n - 2)
    A.click('[aria-label="Back one"]'); W(100); shot(A, 'review'); ok('looks back through moves', 'Back to now' in A.inner_text('.act')); btn(A, 'Back to now')
    A.click('[aria-label="Offer a draw"]'); btn(A, 'Offer'); W(); btn(B, 'Decline'); W()
    B.reload(); W(500); ok('rejoins after a reload', B.locator('.board').count() == 1 and B.locator('.you .who').inner_text() == 'Ben')
    C = page('C'); C.goto(U + '#' + code); W(400); btn(C, 'Just watch'); W(); ok('a third person can only watch', 'watching' in C.inner_text('.act')); sq(C, 'e5'); ok('watcher can\'t move', C.locator('.ghost').count() == 0); C.close(); A.evaluate(f"localStorage.setItem('tak.room', '\"{code}\"')")
    A.click('[aria-label="Resign"]'); btn(A, 'Resign'); W(); ok('resign', 'Ben wins' in B.inner_text('.done') and G()['score'] == [0, 1]); shot(B, 'over')
    btn(B, 'Change settings'); btn(B, '4×4'); btn(B, '5+5'); W(100); shot(B, 'settings'); btn(B, 'Ask to play this'); W(); ok('new game is offered with its settings', '4×4, 5+5 clock' in A.inner_text('.act')); btn(A, 'Accept'); W()
    g = G(); ok('colours swap, size changes, score stays', g['size'] == 4 and g['white'] == 1 and g['score'] == [0, 1] and g['moves'] == []); ok('no capstones on 4x4', B.locator('.you .stock span').count() == 2)
    place(B, 'd4'); place(A, 'd1'); t0 = B.inner_text('.you .clock'); W(1300); ok('clock starts after both first stones', t0 == '5:00' and B.inner_text('.you .clock') == '4:59')
    place(B, 'a1'); ok('adds seconds per move', G()['t']['w'] > 302000); place(A, 'a3'); place(B, 'b1'); place(A, 'b3'); shot(B, 'clock'); sq(B, 'c1'); ok('says a move wins', 'wins the game' in B.inner_text('.tip')); btn(B, 'Place'); W(400)
    ok('road wins', 'Ben wins' in A.inner_text('.done') and A.locator('.sq.road').count() == 4 and G()['score'] == [0, 2]); shot(A, 'road')
    btn(A, 'Play again'); W(); btn(B, 'Accept'); W(); place(A, 'd4'); place(B, 'd1')
    A.evaluate(f"""()=>{{const d=JSON.parse(localStorage.fakedb),g=d.tak.rooms['{code}'].game,G=JSON.parse(g.json);G.t.w=900;G.t.last=Date.now();g.json=JSON.stringify(G);g.rev++;localStorage.fakedb=JSON.stringify(d)}}"""); A.reload(); B.reload(); W(2600)
    ok('running out of time loses', G()['end'] == {'win': 'b', 'how': 'time'} and 'ran out of time' in B.inner_text('.done') and G()['score'] == [0, 3])
    A.click('[aria-label="Menu"]'); W(100); shot(A, 'menu'); A.click('dialog >> text=How to play'); W(100); shot(A, 'rules'); A.keyboard.press('Escape')
    A.click('[aria-label="Tips are on"]'); W(); ok('tips off, and friend can see', B.locator('.foe .tag').count() == 0 and B.locator('.you .tag').count() == 1)
    A.click('[aria-label="Menu"]'); A.click('dialog >> text=Leave this game'); W(); ok('leaves', A.locator('#nick').count() == 1)
    # one phone, every size, random taps through the real buttons
    for n in (3, 4, 6, 8):
        btn(A, f'{n}×{n}'); btn(A, 'Practise both sides on this phone'); W(100)
        A.evaluate("""n=>{const q=s=>[...document.querySelectorAll('#app '+s)],any=a=>a[Math.random()*a.length|0];for(let i=0;i<n*n*9&&!q('.done').length;i++){any(q('.sq')).click();const c=q('.sq.can');if(c.length)any(c).click();if(Math.random()<.2){const k=q('.pick button:not(:disabled)');if(k.length)any(k).click()}const g=q('.ask .btn.go')[0];if(g)g.click()}}""", n); W(250); shot(A, f'size{n}')
        ok(f'{n}x{n} random taps', A.locator('.board').count() == 1 and A.locator('.moves button').count() > 5 and A.evaluate("[...document.querySelectorAll('.moves button')].every(b=>b.scrollWidth<=b.clientWidth+1)")); ok(f'{n}x{n} no sideways scroll', A.evaluate('document.documentElement.scrollWidth<=innerWidth'))
        A.click('[aria-label="Menu"]'); A.click('dialog >> text=Leave this game'); W(100)
    for w, hh in ((320, 568), (390, 844), (844, 390), (1280, 800)):
        B.set_viewport_size(dict(width=w, height=hh)); W(150); ok(f'fits {w}x{hh}', B.evaluate('document.documentElement.scrollWidth<=innerWidth')); shot(B, f'w{w}')
    B.emulate_media(color_scheme='light'); B.set_viewport_size(dict(width=390, height=690)); W(150); shot(B, 'light')
    ok('no page errors', not errs); print(errs[:4]); b.close()
print(sum(results), 'of', len(results), 'passed'); sys.exit(0 if all(results) else 1)
