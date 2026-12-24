"""Plays Body and Soul on one phone, then on two against a fake Firebase. Needs playwright and Chrome. Run: python3 tests/play.py"""
import functools, http.server, json, pathlib, subprocess, sys, threading
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
sv = http.server.ThreadingHTTPServer(('127.0.0.1', 8771), functools.partial(Q, directory=str(root))); threading.Thread(target=sv.serve_forever, daemon=True).start()
FAKE = (root / 'tests/fakefirebase.js').read_text(); U = 'http://127.0.0.1:8771/'; results = []
def ok(name, cond): results.append(bool(cond)); print('ok  ' if cond else 'FAIL', name)
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport=dict(width=390, height=664), device_scale_factor=2, has_touch=True, is_mobile=True)
    ctx.route('**/firebasejs/**', lambda r: r.fulfill(body=FAKE if 'app-compat' in r.request.url else '', content_type='text/javascript')); errs = []
    def page(who):
        p = ctx.new_page(); p.add_init_script(f"window.__uid='u{who}';"); p.on('pageerror', lambda e: errs.append((who, str(e)))); p.on('console', lambda m: errs.append((who, m.text)) if m.type == 'error' and 'vibrate' not in m.text else None); p.set_default_timeout(6000); return p
    A, B = page('A'), page('B'); W = lambda ms=250: A.wait_for_timeout(ms); shot = lambda p, n: (p.bring_to_front(), p.wait_for_timeout(120), p.screenshot(path=f'/tmp/bs_{n}.png'))
    btn = lambda p, t: p.click(f'button:text-is("{t}")'); idle = lambda p: p.wait_for_function('!game.S.busy&&!game.S.wait', timeout=20000); g = lambda p, e: p.evaluate('(()=>{const S=game.S,G=S.G;return ' + e + '})()')
    def tap(p, x, y): r = p.evaluate('q=>Board.at(q)', [x, y]); p.touchscreen.tap(*r); p.wait_for_timeout(120)
    A.goto(U); W(400); shot(A, 'home'); btn(A, 'Practise on this phone, playing both'); A.wait_for_selector('dialog[open]'); W(500); shot(A, 'rites'); ok('three rituals shown', A.locator('dialog .rite').count() == 3); btn(A, 'Go in'); A.wait_for_selector('#board[data-ready]'); W(300); shot(A, 'solo'); ok('the house is drawn just once', A.evaluate('Board.drawn') == 1)
    # walk a few steps
    to = g(A, "(()=>{const w=Rules.walk(G,G.body).dist;return Object.keys(w).filter(s=>w[s]===3)[0].split(',').map(Number)})()"); tap(A, *to); ok('taps land', A.locator('.ask').count() == 1); ok('says what it costs', '3 steps = 3 actions' in A.inner_text('.ask')); shot(A, 'plan'); ok('the Go button is on screen', A.evaluate("(b=>b.top>0&&b.bottom<=innerHeight)(document.querySelector('[data-a=yes]').getBoundingClientRect())")); A.click('[data-a=yes]'); W(300); shot(A, 'walk'); idle(A); ok('walks and pays', g(A, 'G.actions') == 7 and g(A, 'G.body') == to)
    d = g(A, "(()=>{const w=Rules.walk(G,G.body).dist;return Rules.doors(G).filter(d=>Rules.k(d.at) in w).sort((a,b)=>w[Rules.k(a.at)]-w[Rules.k(b.at)])[0]})()"); A.evaluate('d=>game.tap(null,d)', d); W(100); ok('door plan', 'open' in A.inner_text('.ask').lower())
    n = g(A, 'G.known.length'); A.click('[data-a=yes]') if A.locator('[data-a=yes]:not(:disabled)').count() else btn(A, 'Not yet'); W(400); shot(A, 'door'); idle(A); ok('door opened', g(A, 'G.known.length') == n + 1)
    btn(A, 'The soul'); W(200); shot(A, 'soul'); ok('so is End our turn', A.evaluate("document.getElementById('end').getBoundingClientRect().bottom<=innerHeight")); A.click('#map'); W(200); shot(A, 'map'); A.click('#map'); btn(A, 'End our turn'); W(1200); idle(A); ok('turn 2', g(A, 'G.turn') == 2)
    A.reload(); W(400); btn(A, 'Carry on practising (turn 2)'); W(500); ok('practice is kept', g(A, 'G.turn') == 2 and g(A, 'G.known.length') == n + 1); A.click('[aria-label=Menu]'); W(100); shot(A, 'menu'); btn(A, 'How to play'); W(100); shot(A, 'rules'); btn(A, 'Got it')
    # random play through the real buttons, fast
    bad = A.evaluate("""async()=>{Board.fast=true;const S=game.S,R=Rules,any=a=>a[Math.random()*a.length|0],log=[];let games=0,acts={};const nap=()=>new Promise(r=>setTimeout(r,0));
      for(let i=0;i<2500;i++){let c=0;while(S.busy&&c++<400)await nap();if(S.busy){log.push('stuck busy');break}const G=S.G;for(const q of ['dlg','fin']){const d=document.getElementById(q);if(d.open)d.close()}
        if(R.tether(G.body,G.soul)>R.TETHER||G.actions<0||G.matches<0||G.blobs<0||!R.isOpen(G,G.body))log.push('bad state '+JSON.stringify([G.body,G.soul,G.actions]));
        if(G.over){games++;[...document.querySelectorAll('#panel button')].find(b=>b.textContent==='New house').click();await nap();continue}
        const q=Math.random();if(q<.3)any([...document.querySelectorAll('#who [data-w]')]).click();else if(q<.7){const t=G.T[any(G.known)];game.tap(R.sq(t,Math.random()*9|0))}else if(q<.8){const o=R.doors(G);if(o.length)game.tap(null,any(o))}
        const bs=[...document.querySelectorAll('#panel button:not(:disabled)')];if(bs.length){const x=any(bs);acts[x.dataset.a||x.textContent]=(acts[x.dataset.a||x.textContent]||0)+1;x.click()}if(Math.random()<.12)document.getElementById('end').click();await nap()}
      Board.fast=false;return {games,acts,log:log.slice(0,5)}}"""); print(bad); ok('random play', not bad['log'] and bad['games'] > 2)
    # a whole game, won, through the real screen (the moves come from the bot in tests/bot.js)
    tape = json.loads(subprocess.run(['node', str(root / 'tests/bot.js'), 'tape'], capture_output=True, text=True).stdout)
    end = A.evaluate("""async t=>{Board.fast=true;const S=game.S;game.solo(t.start);const nap=()=>new Promise(r=>setTimeout(r,0));await nap();await nap();for(const c of t.cmds){game.send(c);let n=0;while(S.busy&&n++<500)await nap()}Board.fast=false;await nap();return [S.G.over,S.G.turn]}""", tape); print(end)
    W(1500); shot(A, 'win1'); W(1200); shot(A, 'win2'); W(3500); shot(A, 'win3'); ok('a whole game can be won, with an ending', end[0] == 'won' and 'Whole again' in A.inner_text('#fin') and A.locator('#fin li.did').count() == 4); btn(A, 'See the house'); W(300); shot(A, 'won'); ok('and you can look back at the house', 'together again' in A.inner_text('#panel'))
    # a note, kept with the moves so far, and a log that replays to the same place
    A.evaluate('game.solo()'); W(500); btn(A, 'Go in'); W(200); A.click('#jot'); A.fill('#jotting', 'The door sound is good'); shot(A, 'note'); btn(A, 'Save'); W(300); db0 = A.evaluate('JSON.parse(localStorage.fakedb||"{}").bodysoul||{}'); nn = list(db0.get('notes', {}).values()); ok('note saved to Firebase', len(nn) == 1 and nn[0]['text'] == 'The door sound is good' and nn[0]['turn'] == 1)
    ok('the log replays exactly', A.evaluate('''()=>{const L=Object.values(JSON.parse(localStorage.fakedb).bodysoul.logs).map(q=>JSON.parse(q)).filter(q=>q.whole&&q.cmds.length>8).sort((a,b)=>b.cmds.length-a.cmds.length)[0];if(!L)return false;let G=Rules.start({seed:L.seed,level:L.level});for(const c of L.cmds){const x=Rules.run(G,c);if(x.no)return false;G=x.G}return G.turn===L.turn&&G.caught===L.caught&&G.over===L.over}'''))
    # turn banner, and no ending a turn twice by accident
    A.evaluate("()=>{const S=game.S;game.send({c:'end',turn:S.G.turn})}"); W(500); shot(A, 'stirs'); ok('says something stirs', 'stirs' in A.inner_text('#call')); W(1300); shot(A, 'turn2'); ok('says it’s a new turn', 'Turn 2' in A.inner_text('#call')); idle(A); A.click('#end'); W(150); shot(A, 'twice'); ok('asks before ending an unused turn', 'without doing anything' in A.inner_text('.ask'))
    ok('a late second press can’t end the next turn', A.evaluate("()=>!!Rules.run(game.S.G,{c:'end',turn:1}).no"))
    # nobody gets dragged
    ok('no dragging', A.evaluate("()=>{const G=JSON.parse(JSON.stringify(game.S.G));G.known=Object.keys(G.T);const w=Rules.walk(G,G.body).dist,t=Object.keys(w).filter(s=>w[s]<=10&&Rules.tether(Rules.unk(s),G.soul)>6)[0].split(',').map(Number),p=Rules.plan(G,'body',t);return p.bad&&/soul needs to come/.test(p.note)&&!!Rules.run(G,{c:'move',who:'body',to:t}).no}"))
    # the ghost's approach, on the body's phone
    A.evaluate("""()=>{const G=JSON.parse(JSON.stringify(game.S.G)),R=Rules;G.known=Object.keys(G.T);G.turn=6;G.lure=null;const h=R.sq(G.T[G.hall],4);G.body=[...h];G.soul=[...h];const w=R.walk(G,h).dist;G.ghost=R.unk(Object.keys(w).filter(s=>w[s]===4)[0]);for(let i=0;i<99;i++){G.rs=i;const x=R.run(G,{c:'end'});if(x.frames[0].doom&&x.frames[0].n>4)break}G.nerve=2;game.solo(G);window.__g=G}"""); W(400); ok('body can’t see it', g(A, "document.querySelector('[data-t=ghost]').getAttribute('opacity')") == '0'); A.click('#end'); W(100); btn(A, 'End turn')
    for i in range(7): W(620); shot(A, f'doom{i}')
    idle(A); W(500); shot(A, 'after'); ok('caught, then back to normal', g(A, 'G.nerve') == 1 and g(A, 'G.over') is None and A.evaluate("document.getElementById('gloom').style.opacity") == '0')
    A.evaluate("()=>{const G=window.__g;G.nerve=1;game.solo(G)}"); W(300); A.click('#end'); W(100); btn(A, 'End turn'); A.wait_for_selector('#fin[open]', timeout=15000); W(1300); shot(A, 'lose1'); W(3600); shot(A, 'lose2'); ok('a proper ending when you lose', 'The house keeps you' in A.inner_text('#fin') and 'It caught the body' in A.inner_text('#fin')); btn(A, 'Play again'); W(500); ok('and straight into a new house', g(A, 'G.turn') == 1 and not A.evaluate("document.getElementById('fin').open"))
    A.reload(); W(300)
    # two phones
    btn(A, 'Open a house'); ok('asks for a name', 'name first' in A.inner_text('.err')); A.fill('#nick', 'Aidan'); btn(A, 'The soul'); btn(A, 'Open a house'); A.wait_for_selector('.code'); code = A.inner_text('.code'); shot(A, 'lobby')
    B.goto(U + '#' + code); B.wait_for_selector('#nick'); shot(B, 'join'); ok('told who they’ll be', 'You’ll be the body' in B.inner_text('.home')); B.fill('#nick', 'Ben'); btn(B, 'Join the game'); W(600)
    for p in (A, B): p.bring_to_front(); p.wait_for_selector('dialog[open]'); btn(p, 'Go in'); p.wait_for_selector('#board[data-ready]')
    ok('each has their role', 'You’re the soul' in A.inner_text('#who') and 'You’re the body' in B.inner_text('#who')); ok('same house', g(A, 'JSON.stringify(G)') == g(B, 'JSON.stringify(G)'))
    to = g(B, "(()=>{const w=Rules.walk(G,G.body).dist;return Object.keys(w).filter(s=>w[s]===4)[0].split(',').map(Number)})()"); B.evaluate('p=>game.tap(p)', to); W(300); ok('partner sees the plan', 'Ben is planning: 4 steps = 4 actions' in A.inner_text('#note') and A.locator('#plan circle').count() == 4); shot(A, 'their_plan')
    B.click('[data-a=yes]'); W(200); idle(B); A.bring_to_front(); idle(A); ok('both phones moved', g(A, 'G.body') == to and g(B, 'G.body') == to and g(A, 'G.actions') == 6); ok('plan cleared', A.locator('#plan circle').count() == 0)
    A.click('#end'); W(100); ok('checks before ending early', 'End with 6 actions left?' in A.inner_text('.ask')); B.bring_to_front(); W(100); ok('and tells the other', 'Aidan wants to end the turn' in B.inner_text('#note')); A.bring_to_front(); btn(A, 'End turn'); W(1200); idle(A); B.bring_to_front(); W(1200); idle(B); ok('turn ends on both', g(A, 'G.turn') == 2 and g(B, 'G.turn') == 2)
    # the ghost, seen by one
    db = "d=>{const D=JSON.parse(localStorage.fakedb),q=D.bodysoul.rooms['%s'].game,j=JSON.parse(q.json);d.known&&(j.g.known=Object.keys(j.g.T));Object.assign(j.g,d);delete d.known;j.g.known=j.g.known===true?Object.keys(j.g.T):j.g.known;delete j.c;q.json=JSON.stringify(j);q.rev+=5;localStorage.fakedb=JSON.stringify(D)}" % code
    h0 = g(A, 'Rules.sq(G.T[G.hall],4)'); near = g(A, "(()=>{const w=Rules.walk(G,Rules.sq(G.T[G.hall],4)).dist;return Object.keys(w).filter(s=>w[s]===5)[0].split(',').map(Number)})()")
    A.evaluate(db, dict(body=h0, soul=h0, ghost=near, actions=10, turn=5)); A.reload(); B.reload(); W(700); ok('rejoins by itself', 'You’re the soul' in A.inner_text('#who') and 'You’re the body' in B.inner_text('#who')); A.bring_to_front(); shot(A, 'ghost_soul'); shot(B, 'ghost_body')
    ok('only the soul sees the ghost', g(A, "document.querySelector('[data-t=ghost]').getAttribute('opacity')") == '1' and g(B, "document.querySelector('[data-t=ghost]').getAttribute('opacity')") == '0' and 'The ghost is 5 steps' in A.inner_text('#note'))
    ok('soul can rattle and the body can throw', A.locator('[data-a=rattle]').count() == 1 and B.locator('[data-a=throw]').count() == 1)
    B.bring_to_front(); B.click('[data-a=throw]'); W(100); shot(B, 'throw'); B.evaluate('()=>game.tap(Rules.unk(Rules.throwable(game.S.G)[0]))'); B.click('[data-a=yes]'); W(200); idle(B); A.bring_to_front(); idle(A); ok('fire burns on both', g(A, 'G.lure&&G.lure.kind') == 'fire' and g(A, 'G.matches') == 4)
    A.evaluate(db, dict(body=h0, soul=h0, ghost=near, actions=0, turn=6, lure=None, nerve=1, rs=5)); A.reload(); B.reload(); W(700); A.bring_to_front(); btn(A, 'End our turn'); W(900); shot(A, 'roll'); W(600); shot(A, 'chase'); idle(A); W(400)
    for i in range(6):
        if g(A, 'G.over'): break
        A.click('#end'); W(100); (btn(A, 'End turn') if A.locator('button:text-is("End turn")').count() else None); W(300); idle(A)
    B.bring_to_front(); idle(B); W(300); shot(B, 'lost'); ok('caught, and it’s over on both', g(A, 'G.over') == 'lost' and g(B, 'G.over') == 'lost' and 'The house keeps you' in B.inner_text('#fin')); B.click('#fin button:text-is("Swap roles")'); W(500); ok('roles swap', 'You’re the soul' in B.inner_text('#who')); btn(B, 'Go in'); A.bring_to_front(); W(300); ok('on both', 'You’re the body' in A.inner_text('#who')); btn(A, 'Go in')
    A.evaluate(db, dict(last=dict(id='home', s=2, d=dict(lit=3), done=False), known=True, rituals=[], actions=10)); A.reload(); W(600); shot(A, 'last'); C = page('C'); C.goto(U + '#' + code); W(400); ok('no third player', 'are playing in here' in C.inner_text('.home')); C.close()
    for w, hh in ((320, 568), (360, 640), (430, 932), (844, 390), (1280, 800)): A.set_viewport_size(dict(width=w, height=hh)); W(200); ok(f'fits {w}x{hh}', A.evaluate('document.documentElement.scrollWidth<=innerWidth')); shot(A, f'w{w}')
    snd = A.evaluate("async()=>{const o={};for(const n of Sound.names){const d=await Sound.render(n);let m=0,e=0;for(const v of d){m=Math.max(m,Math.abs(v));e+=v*v}o[n]=[+m.toFixed(2),!isFinite(e)]}return o}"); print(snd); ok('every sound plays and none clip', all(.03 < v[0] <= 1.05 and not v[1] for v in snd.values()))
    ok('no page errors', not errs); print(errs[:6]); b.close()
print(sum(results), 'of', len(results), 'passed'); sys.exit(0 if all(results) else 1)
