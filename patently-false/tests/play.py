"""Plays whole games on 2, 3 and 4 phones against a fake Firebase, then practice. Needs playwright and Chrome. Run: python3 tests/play.py"""
import functools, http.server, json, pathlib, random, re, threading
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
threading.Thread(target=http.server.ThreadingHTTPServer(('127.0.0.1', 8773), functools.partial(H, directory=str(root))).serve_forever, daemon=True).start()
FAKE = (root / 'tests/fakefirebase.js').read_text(); U = 'http://127.0.0.1:8773/'; res = []; errs = []
Y = {c['n']: c['y'] for c in json.loads((root / 'tools/deck-SPOILERS.json').read_text())['deck']}
W = [100, 50, 30, 20, 10, 5, 3, 2, 1]; NAMES = ['Aidan', 'Bea', 'Cal', 'Dee']
def ok(n, c): res.append(bool(c)); print('ok  ' if c else 'FAIL', n)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'])
    def page(ctx, uid, w=''):
        p = ctx.new_page(); p.add_init_script(f"window.__uid='{uid}'"); p.on('pageerror', lambda e: errs.append((uid, str(e)))); p.on('dialog', lambda d: d.accept()); return p
    def context(w=390, h=664):
        c = b.new_context(viewport=dict(width=w, height=h)); c.route('**/firebasejs/**', lambda r: r.fulfill(body=FAKE if 'app-compat' in r.request.url else '', content_type='text/javascript')); return c
    def table(n, w=390, h=664):
        ctx = context(w, h); P = []; code = ''
        for name in NAMES[:n]:
            p = page(ctx, 'u' + name); p.goto(U + ('#' + code if code else '')); p.wait_for_selector('#nick'); p.fill('#nick', name)
            if not P: p.click('text=Start a new room'); p.wait_for_selector('.roomcode'); code = p.inner_text('.roomcode')
            else: p.click('button:text-is("Join")'); p.wait_for_selector('.names')
            P.append(p)
        P[0].wait_for_timeout(200); return P, code
    db = lambda p: json.loads(p.evaluate('localStorage.fakedb'))['patently']
    game = lambda p, c: json.loads(db(p)['rooms'][c]['game']['json'])
    shot = lambda p, n: p.screenshot(path=f'/tmp/pf_{n}.png', full_page=True)
    who = lambda P, uid: next(p for p in P if p.evaluate('__uid') == uid)
    def claim(P, code, w, s=None):
        p = who(P, game(P[0], code)['turn']); p.click(f'[data-w="{w}"]')
        if s: p.click(f'[data-s="{s}"]')
        p.click('text=File claim'); p.wait_for_timeout(70); return p
    def prove(P, code): p = who(P, game(P[0], code)['turn']); p.click('text=Prove it!'); p.wait_for_timeout(70); return p
    def place(p, v): p.evaluate("v=>{const e=document.querySelector('#slide');e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}))}", v); p.click('text=That’s my answer'); p.wait_for_timeout(90)
    yr = lambda G: Y[G['cards'][G['ci']]]
    # four players
    P, code = table(4); A = P[0]; shot(A, 'lobby'); ok('12 rounds', '12 rounds with 4' in A.inner_text('[data-role=rounds]'))
    A.click('text=Start the game'); A.wait_for_timeout(200); G = game(A, code); ok('first claim', G['turn'] == G['order'][0] and who(P, G['turn']).locator('text=Prove it!').count() == 0)
    c0 = claim(P, code, 100); ok('preselects the lowest stake', game(A, code)['claims'][0]['s'] == 1)
    p = who(P, game(A, code)['turn']); ok('same window needs a raise', p.click('[data-w="100"]') is None and p.get_attribute('[data-s="1"]', 'disabled') is not None); claim(P, code, 50, 5)
    p = who(P, game(A, code)['turn']); p.click('[data-w="1"]'); ok('a jump drops the stake by 1 at most', p.locator('[data-s]:not([disabled])').count() == 2); shot(p, 'claim'); bidder = claim(P, code, 20, 4)
    ok('wider windows closed', who(P, game(A, code)['turn']).get_attribute('[data-w="50"]', 'disabled') is not None); w = next(q for q in P if q != bidder and q.evaluate('__uid') != game(A, code)['turn']); shot(w, 'watch')
    ch = prove(P, code); rest = [q for q in P if q not in (ch, bidder)]; ok('two can join, one at a time has the right', all(q.locator('text=I doubt it').count() == 1 for q in rest) and bidder.locator('text=I doubt it').count() == 0); shot(rest[0], 'join')
    rest[0].click('text=I doubt it'); rest[0].wait_for_timeout(80); ok('choice stays secret', 'doubt it' not in rest[1].inner_text('.shout') and 'You doubt it' in rest[0].inner_text('.wait') and game(A, code)['phase'] == 'join'); rest[1].click('text=Stay out')
    bidder.wait_for_selector('#slide'); G = game(A, code); ok('two doubters', len(G['doubters']) == 2); bidder.click('[data-d="10"]'); bidder.click('[data-d="-1"]'); ok('nudging', bidder.inner_text('#span') == '1907 to 1926'); shot(bidder, 'place')
    place(bidder, yr(G) + 1 if yr(G) < 2000 else yr(G) - 25); G = game(A, code); b_ = bidder.evaluate('__uid'); ok('wrong: pays both', G['delta'][b_] == -8 and sum(G['scores'].values()) == 0 and G['scores'][ch.evaluate('__uid')] == 4); ok('stamp', A.inner_text('.stamp b') == 'Patently false'); shot(ch, 'false')
    A.click('text=Next patent'); A.wait_for_timeout(90); G = game(A, code); ok('next starter', G['turn'] == G['order'][1] and A.locator('.known li').count() == 1)
    bidder = claim(P, code, 1, 5); q = who(P, game(A, code)['turn']); ok('must challenge the top claim', q.locator('text=File claim').count() == 0 and 'Nobody can beat' in q.inner_text('#app')); prove(P, code)
    for q in P:
        if q.locator('text=I doubt it').count(): q.click('text=Stay out'); q.wait_for_timeout(40)
    bidder.wait_for_selector('#slide'); place(bidder, yr(game(A, code))); G = game(A, code); ok('exact year right', G['delta'][bidder.evaluate('__uid')] == 5 and 'upheld' in A.inner_text('.stamp b')); shot(A, 'upheld')
    # the claimant drops out while a challenge is on
    A.click('text=Next patent'); A.wait_for_timeout(90); cl = claim(P, code, 30, 2); prove(P, code); cu = cl.evaluate('__uid'); ci = game(A, code)['ci']
    cl.evaluate(f"firebase.database().ref('patently/rooms/{code}/players/{cu}/online').set(false)"); o = next(q for q in P if q != cl); o.wait_for_timeout(80); [q.click('text=Stay out') for q in P if q != cl and q.locator('text=Stay out').count()]; o.wait_for_selector('text=Carry on without', timeout=4000); o.click('text=Carry on without'); o.wait_for_timeout(100); G = game(A, code)
    ok('round scrapped, same round number, fresh patent', G['ci'] == ci + 1 and G['round'] == 3 and G['turn'] != cu and not G['claims']); cl.click('text=Rejoin'); cl.wait_for_timeout(100); ok('back in', cl.locator('text=Rejoin').count() == 0)
    # someone joins mid-game and comes in next round
    L = page(A.context, 'uEve'); L.goto(U + '#' + code); L.wait_for_selector('#nick'); L.fill('#nick', 'Eve'); L.click('button:text-is("Join")'); L.wait_for_timeout(300); P.append(L); ok('told to wait', 'next round' in L.inner_text('#app'))
    bidder = claim(P, code, 100, 1); prove(P, code); [(q.click('text=I doubt it'), q.wait_for_timeout(40)) for q in P if q.locator('text=I doubt it').count()]; bidder.wait_for_selector('#slide'); place(bidder, min(1927, yr(game(A, code)) - 20)); A.click('text=Next patent'); A.wait_for_timeout(120); ok('late player in at 0', game(A, code)['scores'].get('uEve') == 0)
    A.click('#menuBtn'); shot(A, 'menu'); A.fill('#note', 'Fun'); A.click('text=Save note'); A.wait_for_timeout(80); ok('note saved', any(n['text'] == 'Fun' for n in db(A)['notes'].values())); A.click('text=Make this the last round'); A.wait_for_timeout(100)
    bidder = claim(P, code, 50, 2); prove(P, code); [(q.click('text=Stay out'), q.wait_for_timeout(40)) for q in P if q.locator('text=Stay out').count()]; bidder.wait_for_selector('#slide'); place(bidder, 1850); A.click('text=See the final scores'); A.wait_for_timeout(120); G = game(A, code); ok('ends early, still sums to 0', G['phase'] == 'end' and sum(G['scores'].values()) == 0); shot(A, 'end')
    ok('played and logged', len(db(A)['played']) == 4 + 0 and len(db(A)['log']) == 4); used = set(db(A)['played']); A.click('text=Play again'); A.wait_for_timeout(200); ok('new game, fresh patents, no old doubts', not used & set(game(A, code)['cards']) and sum(map(abs, game(A, code)['scores'].values())) == 0)
    A.click('#menuBtn'); A.click('text=Go to the final scores now'); A.wait_for_timeout(100); ok('host ends at once', game(A, code)['phase'] == 'end')
    # two players, small phone, whole game at random, with a reload in the middle
    P, code = table(2, 320, 568); A = P[0]; A.click('text=Start the game'); A.wait_for_timeout(200); n = 0
    while game(A, code)['phase'] != 'end' and n < 400:
        n += 1; G = game(A, code); cur = G['claims'][-1] if G['claims'] else None
        if n == 9: P[1].reload(); P[1].wait_for_selector('.card')
        if G['phase'] == 'claim':
            p = who(P, G['turn']); o = p.locator('[data-w]:not([disabled])')
            if cur and (not o.count() or random.random() < .35): prove(P, code)
            else: o.nth(random.randrange(o.count())).click(); p.click('text=File claim'); p.wait_for_timeout(60)
        elif G['phase'] == 'place': place(who(P, cur['by']), random.randint(1840, 1900))
        else: A.click('.acts .btn'); A.wait_for_timeout(70)
        if n == 3: shot(P[0], 'small')
        if A.evaluate('document.documentElement.scrollWidth>innerWidth'): ok('no sideways scrolling', False); break
    G = game(A, code); ok('2-player game finishes: 6 rounds, sums to 0', G['round'] == 6 and sum(G['scores'].values()) == 0 and len(G['done']) == 6)
    # practice with no Firebase at all
    c = b.new_context(viewport=dict(width=390, height=844)); c.route('**/firebasejs/**', lambda r: r.abort()); p = page(c, 'x'); p.add_init_script('window.FAST=1'); p.goto(U); p.wait_for_selector('text=Practise on your own'); shot(p, 'home'); p.click('button:text-is("Practise")')
    for i in range(300):
        p.wait_for_timeout(40)
        if p.locator('text=Done').count(): break
        for s in ['text=Next patent', 'text=See the final scores', 'text=That’s my answer', 'text=I doubt it']:
            if p.locator(s).count(): p.locator(s).first.click(); break
        else:
            o = p.locator('[data-w]:not([disabled])')
            if p.locator('text=Prove it!').count() and p.locator('button:text-is("Prove it!")').count() and (not o.count() or random.random() < .5): p.click('button:text-is("Prove it!")')
            elif o.count(): o.first.click(); p.click('text=File claim')
    ok('practice finishes', p.locator('text=Done').count() == 1 and p.locator('.known li').count() == 4); p.click('text=Done'); ok('back home', p.locator('text=How to play').count() > 0)
    ok('no errors', not errs); print(errs[:3])
print(sum(res), 'of', len(res), 'passed'); raise SystemExit(0 if all(res) else 1)
