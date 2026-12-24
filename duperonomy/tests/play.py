"""Plays a 3-phone game against a fake Firebase. Needs playwright and Chrome. Run from the repo root: python3 tests/play.py"""
import functools, http.server, json, pathlib, threading
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
sv = http.server.ThreadingHTTPServer(('127.0.0.1', 8767), functools.partial(Q, directory=str(root)))
threading.Thread(target=sv.serve_forever, daemon=True).start()
FAKE = (root / 'tests/fakefirebase.js').read_text(); U = 'http://127.0.0.1:8767/'
results = []
def ok(name, cond): results.append(bool(cond)); print('ok  ' if cond else 'FAIL', name)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport=dict(width=390, height=844))
    ctx.route('**/firebasejs/**', lambda r: r.fulfill(body=FAKE if 'app-compat' in r.request.url else '', content_type='text/javascript'))
    errs, P = [], {}
    for who in ['Alex', 'Bea', 'Cal']:
        p = ctx.new_page(); p.add_init_script(f"window.__uid='u{who}';"); p.on('pageerror', lambda e, w=who: errs.append((w, str(e)))); P[who] = p
    A, B, C = P.values(); W = lambda ms=350: A.wait_for_timeout(ms)
    shot = lambda p, n: p.screenshot(path=f'/tmp/c_{n}.png', full_page=True)
    A.goto(U); A.evaluate('localStorage.clear()'); A.reload(); W(600); shot(A, 'home')
    A.fill('#nick', 'Alex'); A.click('text=Start a new room'); A.wait_for_selector('.code'); code = A.inner_text('.code')
    for p, n in ((B, 'Bea'), (C, 'Cal')): p.goto(U + '#' + code); p.wait_for_selector('#nick'); p.fill('#nick', n); p.click('button:has-text("Join")')
    W(700); ok('lobby shows 3 players', A.locator('[data-role=lobby] .chip').count() == 3); shot(A, 'lobby')
    A.click('.seg button:has-text("3")'); A.click('text=Start the game'); W(600)
    DB = lambda: json.loads(A.evaluate('localStorage.fakedb'))['duperonomy']
    G = lambda: json.loads(DB()['rooms'][code]['game']['json'])
    g = G(); poem = A.evaluate(f"WORSE_VERSES.find(p=>p.id==='{g['poemId']}')")
    ok('3 different poems', len(set(g['order'])) == 3); ok('poem marked played', g['poemId'] in DB()['played'])
    ok('poet not shown while writing', poem['ref'] not in A.inner_text('body'))
    def write(p, a): p.fill('#line0', a); p.click('text=Hand in my ending'); W(150)
    B.click('text=Hand in my ending'); ok('needs an ending', 'ending first' in B.inner_text('[data-role=liemsg]'))
    write(A, 'and the camel laughed, and the lord was vexed.')
    write(B, poem['t'].lower())
    if B.locator('#line0').count(): B.click('text=Hand in my ending')
    write(C, 'and all the crumpitts of Judah were burned')
    ok('spelling warning', 'crumpitts' in C.inner_text('[data-role=liemsg]')); shot(C, 'write'); C.click('text=Hand in my ending'); W(500)
    ok('host sees all in', A.inner_text('[data-role=hostbtn]') == 'Show the endings'); shot(A, 'done')
    A.click('[data-role=hostbtn]'); W(600); g = G()
    ok('Bea knew the poem', g['truthers'] == ['uBea']); ok('4 verses, 1 from the house', len(g['options']) == 4 and sum(o['kind'] == 'house' for o in g['options']) == 1)
    ok('verses tidied', any(o['lines'] == ['And the camel laughed, and the LORD was vexed'] for o in g['options']))
    ok('poet not shown while voting', poem['ref'] not in A.locator('#app').inner_html())
    oid = {('truth' if o['kind'] == 'truth' else o['authors'][0] if o['authors'] else 'house'): o['oid'] for o in g['options']}
    ok('no buttons on own verse', A.locator(f'[data-oid={oid["uAlex"]}] button').count() == 0)
    ok('Bea only picks a favourite', B.locator('.pick.real').count() == 0 and B.locator('.pick.fav').count() == 4)
    vote = lambda p, k, o: (p.click(f'[data-oid={oid[o]}] .pick.{k}'), W(150))
    vote(A, 'real', 'uCal'); vote(A, 'fav', 'uCal'); shot(A, 'vote'); vote(B, 'fav', 'uCal'); vote(C, 'real', 'truth')
    W(400); ok('Cal still needs a favourite', '2 of 3' in A.inner_text('[data-role=hostbtn]')); vote(C, 'fav', 'uAlex'); W(500)
    A.click('[data-role=hostbtn]'); W(600); g = G()
    ok('scores: Alex 2, Bea 3, Cal 2+4+3', g['scores'] == {'uAlex': 2, 'uBea': 3, 'uCal': 9})
    ok('Cal is canonised', g['results']['laureates'] == [oid['uCal']] and 'Cal' in B.inner_text('.laureate h2')); ok('poet revealed', poem['ref'] in B.inner_text('.attrib')); shot(A, 'reveal')
    A.click('text=Next verse'); W(600); rec = list(DB()['answers'].values())
    ok('round logged without names', len(rec) == 1 and len(rec[0]['verses']) == 4 and 'Alex' not in json.dumps(rec) and 'uAlex' not in json.dumps(rec))
    ok('round 2, new poem, blank lines', G()['round'] == 2 and G()['poemId'] != poem['id'] and C.input_value('#line0') == '')
    C.fill('#line0', 'half a thought'); write(B, 'and he fled from the goat'); W(300); ok('typing survives other players\' moves', C.input_value('#line0') == 'half a thought')
    C.reload(); W(800); ok('rejoins after reload', C.locator('#line0').count() == 1)
    A.click('[data-role=hostbtn]'); W(500); ok('still one house fake with one verse in', len(G()['options']) == 3)
    A.click('[data-role=hostbtn]'); W(500); ok('no votes, no laureate', B.locator('.laureate').count() == 0)
    C.click('text=Take over hosting'); C.click('.modal button:has-text("Take over")'); W(500); ok('take over hosting', G()['hostId'] == 'uCal')
    C.click('text=End the game now'); W(500); shot(B, 'final'); ok('final names the winner', 'Cal wins' in B.inner_text('#app'))
    C.click('text=Play again'); W(500); ok('back in the lobby, players kept', G()['phase'] == 'lobby' and C.locator('[data-role=lobby] .chip').count() == 3)
    B.click('#notesBtn'); B.fill('#notedraft', 'testing'); B.click('text=Save note'); W(300); ok('note saved', 'testing' in json.dumps(DB()['notes']))
    for w in (320, 1200):
        B.set_viewport_size(dict(width=w, height=800)); W(150); ok(f'no sideways scroll at {w}', B.evaluate('document.documentElement.scrollWidth<=innerWidth'))
    ok('no page errors', not errs); print(errs[:3]); b.close()
print(sum(results), 'of', len(results), 'passed')
