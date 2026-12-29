"""Plays whole games on 2, 3 and 7 phones against a fake Firebase. Needs playwright and Chrome. Run: python3 tests/play.py"""
import functools, http.server, json, pathlib, random, threading
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1', 8771), functools.partial(H, directory=str(root))).serve_forever, daemon=True).start()
FAKE = (root / 'tests/fakefirebase.js').read_text(); U = 'http://127.0.0.1:8771/'; res = []; errs = []
def ok(n, c): res.append(bool(c)); print('ok  ' if c else 'FAIL', n)
NAMES = ['Aidan', 'Bea', 'Cal', 'Dee', 'Eli', 'Flo', 'Gus']
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'])
    def table(n, vh=664):
        ctx = b.new_context(viewport=dict(width=390, height=vh))
        ctx.route('**/firebasejs/**', lambda r: r.fulfill(body=FAKE if 'app-compat' in r.request.url else '', content_type='text/javascript'))
        P = []
        for w in NAMES[:n]:
            p = ctx.new_page(); p.add_init_script(f"window.__uid='u{w}'"); p.on('pageerror', lambda e, w=w: errs.append((w, str(e)))); p.goto(U if not P else U + '#' + code); p.wait_for_selector('#nick'); p.fill('#nick', w)
            if not P: p.click('text=Start a new room'); p.wait_for_selector('.roomcode'); code = p.inner_text('.roomcode')
            else: p.click('button:text-is("Join")'); p.wait_for_selector('.names')
            P.append(p)
        P[0].wait_for_timeout(200); return P, code
    db = lambda p, c: json.loads(p.evaluate('localStorage.fakedb'))['squares']['rooms'][c]
    game = lambda p, c: json.loads(db(p, c)['game']['json'])
    big = lambda p: p.inner_text('.say .big')
    shot = lambda p, n: p.screenshot(path=f'/tmp/sq_{n}.png')
    def turn(P, L, spot=None):
        c = next(p for p in P if big(p) == 'Your turn to call a letter'); c.click(f'[data-k={L}]'); c.click(f'button:text-is("Call {L}")'); c.wait_for_timeout(60)
        for p in P:
            p.wait_for_function("L=>document.querySelector('.say .big')?.textContent==='Place the '+L", arg=L, polling=20)      # clicking from inside the page is much faster than a real tap
            p.evaluate("([spot])=>{const f=[...document.querySelectorAll('.grid button:not([disabled])')];(spot!=null?document.querySelector(`[data-c=\"${spot}\"]`):f[Math.random()*f.length|0]).click();document.querySelector('.dock .btn').click()}", [spot])
        c.wait_for_timeout(60); return c
    # three players, own last letter, with pencilling
    P, code = table(3); A, B, C = P
    ok('lobby explains 3 players', 'each call 8 letters' in A.inner_text('[data-role=split]')); A.screenshot(path='/tmp/sq_lobby.png', full_page=True)
    A.click('[data-own=false]'); A.wait_for_timeout(80); ok('all called: one calls 9', 'One of you calls 9' in B.inner_text('[data-role=split]')); A.click('[data-own=true]'); A.wait_for_timeout(80)
    A.click('text=Start the game'); A.wait_for_timeout(120); ok('24 called, 1 own', (game(A, code)['called'], game(A, code)['own']) == (24, 1))
    w = next(p for p in P if 'is choosing' in big(p)); g = lambda p: p.evaluate("[...document.querySelectorAll('.grid button .ink')].map(b=>b.textContent||'.').join('')")
    pm = lambda p, c: p.evaluate("c=>[...document.querySelectorAll(`[data-c='${c}'] .marks i`)].map(b=>b.textContent).join('')", c)
    ok('keys wait for a square', w.locator('.keys button:not([disabled])').count() == 0)
    w.click('[data-c="20"]'); [w.click(f'[data-k={L}]') for L in 'STP']; w.click('[data-c="0"]'); [w.click(f'[data-k={L}]') for L in 'BASTER']
    ok('several marks in a square, on the normal board', pm(w, 20) == 'STP' and pm(w, 0) == 'BASTER' and 'is choosing' in big(w)); shot(w, 'pencil')
    w.click('[data-k=Q]'); ok('six at most', pm(w, 0) == 'BASTER'); w.click('[data-k=T]'); ok('tap again rubs out', pm(w, 0) == 'BASER')
    ok('marks stay on this phone', 'BASER' not in json.dumps(db(A, code)) and all(p.locator('.marks').count() == 0 for p in P if p != w))
    c = next(p for p in P if big(p).startswith('Your turn')); c.click('[data-c="12"]'); c.click('[data-k=E]'); ok('caller can pencil too', pm(c, 12) == 'E' and c.locator('text=Choose a letter to call').count() == 1); shot(c, 'callpencil'); c.click('text=Choose a letter to call'); c.click('[data-k=S]'); shot(c, 'call'); c.click('button:text-is("Call S")'); w.wait_for_timeout(100)
    ok('told to place even mid-pencil', big(w) == 'Place the S'); ok('squares marked S stand out', w.locator('.marks .now').count() == 2 and w.locator('.match').get_attribute('data-c') == '20'); shot(w, 'match')
    w.click('[data-c="1"]'); w.click('[data-k=O]'); ok('can pencil while placing', pm(w, 1) == 'O'); shot(w, 'place'); w.click('text=Put S here'); w.wait_for_timeout(60)
    ok('others can\'t be rushed', 'Waiting for' in big(w))
    w.reload(); w.wait_for_selector('.grid'); ok('reload keeps letters and marks', g(w) == '.S' + '.' * 23 and pm(w, 20) == 'STP')
    for p in P:
        if p != w: p.click('[data-c="1"]'); p.click('text=Put S here')
    w.wait_for_timeout(80); callers = [c]
    word = 'TAREDINGOLEMURSPANYHEARTS'
    for i in range(22): callers.append(turn(P, word[i]))
    order = game(A, code)['order']; ok('strict rotation', [p.evaluate('__uid') for p in callers] == [order[i % 3] for i in range(23)])
    ok('grids hidden by default', all(p.locator('.peeks').count() == 0 for p in P))
    # one player drops out before the last letter, the others carry on, then they return
    gone = next(p for p in P if not big(p).startswith('Your turn')); rest = [p for p in P if p != gone]; uid = gone.evaluate('__uid')
    gone.evaluate(f"firebase.database().ref('squares/rooms/{code}/players/{uid}/online').set(false)"); A.wait_for_timeout(80)
    c = next(p for p in rest if big(p).startswith('Your turn')); c.click('[data-k=E]'); c.click('button:text-is("Call E")')
    for p in rest: p.wait_for_selector('text=Place the E'); p.locator('.grid button:not([disabled])').first.click(); p.click('text=Put E here')
    rest[0].wait_for_timeout(100); ok('own letter stage', 'own last letter' in big(rest[0])); shot(rest[0], 'own')
    rest[0].click('[data-k=X]')
    rest[0].click('text=Finish my grid'); rest[0].wait_for_timeout(100); rest[0].click('text=Carry on without'); gone.wait_for_timeout(100)
    ok('dropped player sees a way back', gone.locator('text=Rejoin').count() == 1); gone.click('text=Rejoin'); gone.wait_for_timeout(150); ok('comes back to the missed letter', big(gone) == 'Place the E')
    gone.locator('.grid button:not([disabled])').first.click(); gone.click('text=Put E here'); gone.wait_for_timeout(80)
    for p in (gone, rest[1]): p.click('[data-k=T]'); p.click('text=Finish my grid')
    A.wait_for_selector('.rank'); A.wait_for_timeout(1800); fin = game(A, code)['final']; ok('all three finish with full grids', len(fin) == 3 and all(len(x) == 25 for x in fin.values()))
    ok('same ranking everywhere', len({p.evaluate("[...document.querySelectorAll('.rank li b:last-child')].map(b=>b.textContent).join()") for p in P}) == 1)
    # a known grid, to look at the results
    known = 'STONESPANYCATXQXYOWLHELLO'
    A.evaluate("([p,f])=>firebase.database().ref(p).get().then(s=>{const v=s.val(),G=JSON.parse(v.json);G.final[Object.keys(G.final).find(k=>k=='uAidan')]=f;return firebase.database().ref(p).set({rev:v.rev+1,json:JSON.stringify(G)})})", [f'squares/rooms/{code}/game', known]); A.wait_for_timeout(100)
    card = A.locator('[data-id=uAidan]'); ok('row scores', card.locator('.side').inner_text().split() == ['25', '18', '9', '16', '25']); card.locator('.side .pt').nth(1).click(); ok('tap shows the words', A.locator('.hit').count() == 5); A.screenshot(path='/tmp/sq_end.png', full_page=True)
    A.click('text=Play again'); A.wait_for_timeout(150); G = game(A, code); ok('next game: next player starts, clean grids', G['order'][0] == order[1] and g(B) == '.' * 25 and len(G['past']) == 1); ok('old marks gone', w.locator('.marks').count() == 0)
    # seven players: three each, then four of their own. Then two players with every letter called.
    P, code = table(7); P[0].click('text=Start the game'); P[0].wait_for_timeout(200); G = game(P[0], code); ok('7 players: 21 called, 4 own', (G['called'], G['own']) == (21, 4))
    for i in range(21): turn(P, random.choice('ETAOINSR'))
    for p in P:
        for L in 'TEAS': p.click(f'[data-k={L}]')
        p.click('text=Finish my grid')
    P[0].wait_for_selector('.rank'); ok('7 finish', P[6].locator('.rank li').count() == 7)
    P, code = table(2, 664); ok('hidden is the default', P[0].get_attribute('[data-peek=false]', 'aria-pressed') == 'true'); P[0].click('[data-peek=true]'); P[0].wait_for_timeout(80); ok('friend is told', 'see each other' in P[1].inner_text('[data-role=split]')); P[0].screenshot(path='/tmp/sq_lobby2.png', full_page=True); P[0].click('[data-own=false]'); P[0].wait_for_timeout(80); P[0].click('text=Start the game'); P[0].wait_for_timeout(150)
    for i in range(9): turn(P, 'STONERAIL'[i])
    pg = lambda p: p.evaluate("[...document.querySelectorAll('.peeks .grid div')].map(b=>b.textContent||'.').join('')")
    ok('each sees the other\'s grid', pg(P[0]) == g(P[1]) and pg(P[1]) == g(P[0]))
    c = next(p for p in P if big(p).startswith('Your turn')); o = next(p for p in P if p != c); c.click('[data-k=Q]'); c.click('button:text-is("Call Q")'); c.wait_for_selector('text=Place the Q'); c.locator('.grid button:not([disabled])').first.click(); c.click('text=Put Q here'); o.wait_for_timeout(100)
    ok('no copying a letter you haven\'t placed', 'Q' in g(c) and 'Q' not in pg(o)); shot(o, 'peek'); o.locator('.grid button:not([disabled])').first.click(); o.click('text=Put Q here'); o.wait_for_timeout(100); ok('then it shows', 'Q' in pg(o))
    for i in range(15): turn(P, random.choice('ETAOINSRLD'))
    P[0].wait_for_selector('.rank'); ok('2 players, all 25 called', len(game(P[0], code)['letters']) == 25)
    P[0].click('#menuBtn'); P[0].fill('#note', 'Fun'); P[0].click('text=Save note'); P[0].wait_for_timeout(80); ok('note saved', 'Fun' in P[0].evaluate('localStorage.fakedb')); 
    h = b.new_page(viewport=dict(width=390, height=844)); h.route('**/firebasejs/**', lambda r: r.fulfill(body=FAKE if 'app-compat' in r.request.url else '', content_type='text/javascript')); h.add_init_script("window.__uid='z'"); h.goto(U); h.wait_for_selector('#nick'); h.screenshot(path='/tmp/sq_home.png', full_page=True)
    ok('no errors', not errs); print(errs[:3])
print(sum(res), 'of', len(res), 'passed'); raise SystemExit(0 if all(res) else 1)
