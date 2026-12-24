// Body and Soul on one phone or two: rooms, syncing and screens. Rules are in engine.js, the board in board.js.
//
// Firebase Realtime Database, under bodysoul/rooms/CODE/:
//   made            when the room was opened
//   players/0, 1    { uid, name, online }   0 opened the room and plays G.host ('body' or 'soul')
//   game            { rev, json }           json is { g: the game after the last command, c: that command }
//   plan/0, 1       the move that player is thinking about, so the other phone can show it
// Every change goes through send(), one at a time. Each phone runs the same command on the game it already had, to act it out.
(function () {
const R = window.Rules, B = window.Board, $ = id => document.getElementById(id), ROOT = 'bodysoul/rooms/', { k, same, plural } = R;
const online = !!(window.firebase && window.FIREBASE_CONFIG); let db = null; if (online) { firebase.initializeApp(window.FIREBASE_CONFIG); db = firebase.database(); }
const store = { get(q, d) { try { return JSON.parse(localStorage.getItem('bodysoul.' + q)) ?? d; } catch { return d; } }, set(q, v) { try { localStorage.setItem('bodysoul.' + q, JSON.stringify(v)); } catch {} } };
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const q in props || {}) { const v = props[q]; if (v == null || v === false) continue; if (q === 'class') e.className = v; else if (q === 'svg') e.innerHTML = v; else if (q === 'value') e.value = v; else if (q.startsWith('on')) e.addEventListener(q.slice(2), v); else e.setAttribute(q, v === true ? '' : v); }
  for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c)); return e;
}
const btn = (label, fn, cls, o) => h('button', Object.assign({ type: 'button', class: cls || 'no', onclick: fn }, o), label);

/* ---------- State ---------- */
// base is the newest game we know of. G is what's on screen, which lags while things are being acted out.
const S = { uid: null, room: '', local: false, seat: -1, view: 'body', base: null, G: null, rev: 0, json: '', players: {}, plans: {}, online: true, busy: false, wait: false, err: '', codeIn: '',
  nick: store.get('name', ''), role: store.get('role', 'body'), level: store.get('level', 'normal'), plan: null, mode: null, where: '', bump: [] };
Sound.on = store.get('sound', true);
let off = [], chain = Promise.resolve(), run = 0;
const ref = p => db.ref(ROOT + S.room + (p ? '/' + p : '')), other = w => (w === 'body' ? 'soul' : 'body'), clean = v => String(v || '').trim().slice(0, 14), link = () => location.origin + location.pathname + '#' + S.room;
const roleOf = (g, seat) => (seat === 0 ? g.host : other(g.host)), seatOf = (g, w) => (g.host === w ? 0 : 1), nameOf = w => (S.players[seatOf(S.G, w)] || {}).name || 'the ' + w;
const newGame = (level, host) => Object.assign(R.start({ level, gid: Date.now().toString(36) + (Math.random() * 1e4 | 0) }), { host });

/* ---------- Changing the game ---------- */
function send(cmd) {
  if (S.busy || S.wait) return; S.plan = null; S.mode = null; B.home(); const gid = S.base.gid;
  if (S.local) { const x = R.run(S.base, cmd); if (x.no) { toast(x.no); return paint(); } store.set('local', x.G); return act(x.G, x.frames); }
  S.wait = true; share(); paint(); let no = '';
  ref('game').transaction(cur => { if (!cur) return cur; const was = JSON.parse(cur.json).g; no = ''; if (was.gid !== gid) return undefined; const x = R.run(was, cmd); if (x.no) { no = x.no; return undefined; } return { rev: cur.rev + 1, json: JSON.stringify({ g: x.G, c: cmd }) }; }, undefined, false)
    .then(() => { if (no) toast(no); }).catch(e => { console.error(e); toast('That didn’t reach the other phone. Check your connection and try again.'); }).finally(() => { S.wait = false; paint(); });
}
function restart(swap) {
  const g = newGame(S.G.level, swap ? other(S.G.host) : S.G.host), gid = S.G.gid; $('dlg').close();
  if (S.local) { store.set('local', g); return fresh(g); }
  ref('game').transaction(cur => (!cur || JSON.parse(cur.json).g.gid !== gid ? undefined : { rev: cur.rev + 1, json: JSON.stringify({ g }) }), undefined, false).catch(e => { console.error(e); toast('That didn’t work. Check your connection.'); });
}
// a game has arrived from Firebase, ours or theirs
function got(v) {
  if (!v || v.json === S.json) return; const { g, c } = JSON.parse(v.json), next = S.base && S.base.gid === g.gid && v.rev === S.rev + 1 && c; S.rev = v.rev; S.json = v.json;
  if (!next) return fresh(g); const x = R.run(S.base, c); if (x.no) return fresh(g); act(g, x.frames);
}
function fresh(g) { const me = ++run, was = S.G && S.G.gid; S.base = g; S.plan = S.mode = null; chain = Promise.resolve().then(() => { if (me !== run) return; S.G = g; S.busy = false; paint(); if (g.gid !== was && inGame() && g.turn === 1 && !g.over) sheet('rites'); }); }
function act(g, frames) {
  const me = run; S.base = g; S.busy = true;
  chain = chain.then(async () => {
    S.plan = null; S.mode = null; let i = 0; paint();
    for (const f of frames) { if (me !== run) return; try { if (inGame()) await B.play(f, i++, moment); else S.G = f.G; } catch (e) { console.error(e); S.G = f.G; } S.G = f.G; if (f.t === 'ritual' || f.t === 'progress') { S.bump.push(f.id); } if (f.t === 'last') setTimeout(() => sheet('rites'), 700); if (f.t === 'caught' && navigator.vibrate && navigator.userActivation?.hasBeenActive) try { navigator.vibrate([60, 40, 120]); } catch {} }
    if (me !== run) return; S.G = g; if (S.base === g) S.busy = false; paint(); if (g.over === 'lost') Sound.play('lost');
  });
}
const moment = (g, x) => { S.G = g; B.show(S.view, g, Object.assign({ busy: true }, x)); hud(); };
let shared = ''; function share() { if (S.local || S.seat < 0 || !S.room) return; const p = S.plan, s = p ? JSON.stringify({ rev: S.rev, who: p.who, path: p.path, bad: p.bad, title: p.title, spot: p.spot, lure: p.lure }) : ''; if (s === shared) return; shared = s; ref('plan/' + S.seat).set(s || null).catch(() => {}); }
function theirPlan() { if (S.local || S.seat < 0) return null; try { const p = JSON.parse(S.plans[1 - S.seat]); return p.rev === S.rev && p.who === other(S.view) ? p : null; } catch { return null; } }

/* ---------- Rooms ---------- */
function on(r, fn) { const cb = s => fn(s.val()); r.on('value', cb, e => { console.error(e); S.err = 'Lost touch with the room. Reload to try again.'; paint(); }); off.push(() => r.off('value', cb)); }
function reset() { off.forEach(f => f()); off = []; run++; chain = Promise.resolve(); shared = ''; Object.assign(S, { room: '', local: false, seat: -1, base: null, G: null, rev: 0, json: '', players: {}, plans: {}, plan: null, mode: null, busy: false, wait: false, err: '' }); }
function here() { const r = ref('players/' + S.seat + '/online'); r.onDisconnect().set(false); r.set(true).catch(() => {}); }
function watch(code) {
  reset(); S.room = code; store.set('room', code); history.replaceState(null, '', '#' + code);
  on(ref('players'), v => { const had = S.seat, was = inGame(); S.players = Object.assign({}, v); S.seat = [0, 1].find(i => S.players[i] && S.players[i].uid === S.uid) ?? -1; if (S.seat >= 0 && had !== S.seat) here(); if (had >= 0 && S.seat < 0) toast('Your place was taken over on another phone.'); paint(); if (!was && inGame() && S.G.turn === 1 && !S.G.over) { Sound.play('stir'); sheet('rites'); } });
  on(ref('game'), got); on(ref('plan'), v => { S.plans = Object.assign({}, v); if (inGame() && !S.busy) paint(); });
}
function named() { S.nick = clean(S.nick); if (S.nick) { store.set('name', S.nick); return true; } S.err = 'Add your name first.'; paint(); $('nick')?.focus(); return false; }
let working = false; async function work(fn) { if (working) return; working = true; S.err = ''; paint(); try { await fn(); } catch (e) { console.error(e); S.err = /permission/i.test(e.message) ? 'The game server said no. The Firebase rules for Body and Soul may not be pasted in yet.' : 'That didn’t work. Check your connection and try again.'; } working = false; paint(); }
const seatDoc = () => ({ uid: S.uid, name: clean(S.nick), online: true });
function open() { if (named()) work(async () => { let code; do code = Array.from({ length: 4 }, () => 'BCDFGHJKLMNPQRSTVWXZ'[Math.random() * 20 | 0]).join(''); while ((await db.ref(ROOT + code + '/made').get()).exists());
  await db.ref(ROOT + code).set({ made: Date.now(), players: { 0: seatDoc() }, game: { rev: 1, json: JSON.stringify({ g: newGame(S.level, S.role) }) } }); watch(code); }); }
function find() { const code = S.codeIn.toUpperCase().replace(/[^A-Z]/g, ''); if (code.length !== 4) { S.err = 'Room codes have 4 letters.'; return paint(); } work(async () => { if ((await db.ref(ROOT + code + '/made').get()).exists()) watch(code); else S.err = 'There’s no house called ' + code + '.'; }); }
const sit = i => named() && work(async () => { await ref('players/' + i).set(seatDoc()); });
function leave() { if (S.seat >= 0 && !S.local) { const r = ref('players/' + S.seat + '/online'); r.onDisconnect().cancel(); r.set(false).catch(() => {}); } reset(); store.set('room', ''); history.replaceState(null, '', location.pathname); $('dlg').close(); paint(); }
function solo(old) { reset(); S.local = true; S.view = old ? S.view : 'body'; const g = old || newGame(S.level, 'body'); store.set('local', g); fresh(g); }
const inGame = () => !!S.G && (S.local || S.seat >= 0 && !!S.players[1]);

/* ---------- Planning ---------- */
const mine = () => S.G && !S.busy && !S.wait && !S.G.over;
function setPlan(p) { S.plan = p; S.mode = null; paint(); }
function tap(p, door) {
  if (!mine()) return; const G = S.G, me = S.view;
  if (S.mode === 'throw') { if (p && R.throwable(G).includes(k(p))) setPlan({ who: 'body', cmd: { c: 'do', who: 'body', a: 'throw', at: p }, lure: true, spot: p, title: 'Throw matches here', note: `2 matches, 1 action. They burn for 2 turns. The ghost only goes there if it’s closer than you. Leaves ${plural(G.actions - 1, 'action')}.`, go: 'Throw' }); return; }
  if (!G.actions) return say('No actions left. End your turn.');
  if (!door && !R.tileAt(G, p)) return say('You can’t see past a closed door.');
  const P = R.plan(G, me, p, door); if (P.none) return setPlan(null); if (P.no) return say(P.no);
  setPlan(Object.assign(P, { door: null, cmd: { c: 'move', who: me, to: P.to, door: door && door.to }, go: door ? 'Open it' : 'Go' }));
}
function say(t) { S.plan = null; S.G = Object.assign({}, S.G, { say: Object.assign({}, S.G.say, { [S.view]: t }) }); paint(); }
function choose(o) {
  const G = S.G, who = S.view, left = `Leaves ${plural(G.actions - 1, 'action')}.`, cmd = { c: 'do', who, a: o.a, k: o.k, r: o.r, id: o.id };
  if (o.a === 'throw') { S.mode = 'throw'; S.plan = null; return paint(); }
  if (o.a === 'exorcise') { const t = R.roomAtDoor(G, G.body); return setPlan({ who, cmd, spot: R.sq(t, 4), title: `Exorcise the ${t.n.toLowerCase()}`, note: `3 matches, 1 action. Lifts a curse, or sends the ghost home if it’s in there. ${left}`, go: 'Exorcise' }); }
  if (o.a === 'rattle') return setPlan({ who, cmd, lure: true, spot: [...G.soul], title: 'Rattle the furniture', note: `2 ectoplasm, 1 action. For 2 turns the ghost comes here if it’s closer than the body. ${left}`, go: 'Rattle' });
  if (o.a === 'pull' || o.a === 'back') return setPlan({ who, cmd, spot: R.landing(G, o.a === 'pull' ? G.soul : G.body), title: o.a === 'pull' ? 'Pull the body here' : 'Return to the body', note: `3 ectoplasm, 1 action, through any walls. ${left}`, go: o.a === 'pull' ? 'Pull' : 'Return' });
  if (o.choose) { S.mode = o; S.plan = null; return paint(); }
  send(cmd);
}
function endTurn() { if (!mine()) return; if (S.G.actions > 0 && !S.local && !(S.plan && S.plan.end)) return setPlan({ who: S.view, end: true, cmd: { c: 'end' }, title: `End with ${plural(S.G.actions, 'action')} left?`, note: 'The ends of turns are shared, so check with your other half first.', go: 'End turn' }); send({ c: 'end' }); }

/* ---------- The game screen ---------- */
const ICON = {
  nerve: '<svg viewBox="-20 -27 40 46" width="24" height="28"><path d="M-17 -4Q-18 -24 0 -24Q18 -24 17 -4Q16 5 9 7L9 15L-9 15L-9 7Q-16 5 -17 -4Z" fill="#eadfc4" stroke="#0c0811" stroke-width="2.5"/><ellipse cx="-7" cy="-5" rx="5" ry="6" fill="#0c0811"/><ellipse cx="7" cy="-4" rx="4.5" ry="5.5" fill="#0c0811"/><path d="M-3 8V14M3 8V14" stroke="#0c0811" stroke-width="2"/></svg>',
  matches: '<svg viewBox="0 0 10 32" width="9" height="28"><rect x="3" y="8" width="4" height="23" rx="1" fill="#d9b070"/><ellipse cx="5" cy="6" rx="4.4" ry="6" fill="#e8452f"/></svg>',
  blobs: '<svg viewBox="-36 -26 72 56" width="28" height="22"><path d="M-32 6Q-40 -18 -14 -16Q-4 -36 12 -18Q36 -20 34 4Q38 24 14 20Q-2 32 -14 20Q-30 22 -32 6Z" fill="#a4f05a" stroke="#0c0811" stroke-width="4"/><circle cx="-8" cy="-2" r="6" fill="#efffd0"/></svg>',
  dots: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg>' };
// keeps the lost ones for a moment so you see them go
function tally(id, n, max, word) {
  const e = $(id), old = e.dataset.n === undefined ? n : +e.dataset.n; if (old === n && e.dataset.f) return; e.dataset.n = n; e.dataset.f = 1; const gone = Math.max(0, old - n), cap = id === 'matches' ? 12 : 8, at = c => `<i class="${c}">${ICON[id]}</i>`, m = (q, c) => Array.from({ length: Math.max(0, q) }, (_, i) => at(typeof c === 'function' ? c(i) : c)).join('');
  e.setAttribute('aria-label', `${n} ${word}`); e.innerHTML = m(Math.min(n, cap), i => (i >= old ? 'new' : '')) + (n > cap ? `<b>+${n - cap}</b>` : '') + m(gone, 'gone') + m((max || 0) - n - gone, 'none') + (!n && !max ? `<b class="zero">No ${word}</b>` : '');
  if (gone) setTimeout(() => e.querySelectorAll('.gone').forEach(q => (max ? (q.className = 'none') : q.remove())), 520);
}
const beads = (n, m) => Array.from({ length: m }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('');
function ghostLine(G) { if (!R.sight(G, 'soul').has(k(G.ghost))) return ''; const w = R.walk(G, G.ghost).dist, s = w[k(G.soul)], b = w[k(G.body)]; return s === undefined ? `The ghost can’t reach you in the wall. It’s ${plural(b, 'step')} from the body.` : `The ghost is ${plural(s, 'step')} from you and ${b} from the body.`; }
function frame() {      // the parts that stay put while the game goes on
  if (S.where === 'game' + S.local) return; S.where = 'game' + S.local;
  $('app').replaceChildren(h('div', { id: 'who', class: S.local ? '' : 'pair', role: S.local ? 'group' : null, 'aria-label': S.local ? 'Who you’re playing' : null }), h('div', { id: 'board' }), h('div', { id: 'rites' }), h('div', { id: 'note', 'aria-live': 'polite' }),
    h('div', { id: 'bars', svg: '<div class="pairs"><div><span id="tl"></span><div class="beads" id="tb"></div></div><div><span id="al"></span><div class="beads act" id="ab"></div></div></div><div class="things"><div class="tally" id="matches" role="img"></div><div class="tally" id="blobs" role="img"></div><div class="tally" id="nerve" role="img"></div></div>' }),
    h('div', { id: 'panel' }), btn('End our turn', endTurn, 'go', { id: 'end' }));
  B.mount($('board'), tap);
}
function hud() {      // numbers, rituals and words
  const G = S.G, me = S.view, d = R.tether(G.body, G.soul), lost = (+$('ab').dataset.n || 0) - G.actions, P = S.busy ? null : theirPlan();
  $('tl').textContent = `Tether ${d} of ${R.TETHER}`; $('tb').innerHTML = beads(d, R.TETHER); $('al').textContent = `${plural(G.actions, 'shared action')} left`;
  if (lost || !$('ab').children.length) $('ab').innerHTML = beads(G.actions, R.ACTIONS); $('ab').dataset.n = G.actions; if (lost > 0) [...$('ab').children].slice(G.actions, G.actions + lost).forEach(b => b.classList.add('pop'));
  tally('nerve', G.nerve, G.max, 'nerve left'); tally('matches', G.matches, 0, 'matches'); tally('blobs', G.blobs, 0, 'ectoplasm');
  let n = G.say[me] || ''; if (me === 'soul' && !G.over) n = [n, ghostLine(G)].filter(Boolean).join(' ');
  if (P) { n = P.title.startsWith('End') ? `${nameOf(P.who)} wants to end the turn.` : `${nameOf(P.who)} is planning: ${P.title[0].toLowerCase() + P.title.slice(1)}.`; if (me === 'soul' && P.lure && R.sight(G, 'soul').has(k(G.ghost))) { const w = R.walk(G, G.ghost).dist, a = w[k(P.spot)], b = w[k(G.body)]; n += ` The ghost is ${plural(a, 'step')} from there and ${b} from the body, so it would ${a < b ? 'go there first' : 'ignore it'}.`; } }
  if (!S.local && !S.online) n = 'Reconnecting…'; $('note').textContent = n || (me === 'body' ? 'You can’t see the ghost. Ask the soul.' : 'You can’t see the ghost.');
  const list = G.last ? [G.last] : G.rituals; $('rites').replaceChildren(...list.map(r => { const c = R.card(G, r), n2 = c.lines.filter(l => l.done).length; return h('button', { type: 'button', class: [c.done ? 'done' : '', S.bump.includes(r.id) ? 'bump' : ''].join(' '), onclick: () => sheet('rites') }, h('img', { src: `img/i-${c.icons[0]}.webp`, alt: '' }), h('span', null, c.name, c.done ? null : [' ', h('small', null, `${n2}/${c.lines.length}`)])); })); S.bump = [];
}
function panel() {
  const G = S.G, me = S.view, P = S.plan, ask = (t, note, no, go) => h('div', { class: 'ask', role: 'group', 'aria-label': t }, h('div', null, h('div', { class: 'big' }, t), h('p', null, note)), h('div', { class: go ? 'two' : '' }, no, go)), nope = btn('Not yet', () => { S.plan = null; S.mode = null; paint(); }, 'no', { 'data-a': 'no' });
  if (G.over && !S.busy) { const w = G.over === 'won'; return [h('div', { class: 'ask' }, h('div', null, h('div', { class: 'big' }, w ? 'Body and soul, together again' : 'Out of nerve'), h('p', null, w ? `You got out in ${plural(G.turn, 'turn')}, and the ghost caught you ${G.caught === 1 ? 'once' : G.caught ? plural(G.caught, 'time') : 'never'}.`.replace('caught you never', 'never caught you') : `The house keeps you both. You finished ${G.last ? 'all three rituals, but not the last one' : plural(G.rituals.filter(r => r.done).length, 'ritual')}.`)), h('div', { class: S.local ? '' : 'two' }, btn('New house', () => restart(false), 'go'), S.local ? null : btn('Swap roles', () => restart(true))))]; }
  if (P) return [ask(P.title, P.note, nope, btn(P.go, () => send(P.cmd), 'go', { 'data-a': 'yes', disabled: P.bad || !mine() }))];
  if (S.mode === 'throw') return [ask('Throw where?', `Tap a marked square, up to ${R.THROW} steps away.`, nope)];
  if (S.mode && S.mode.choose) return [h('div', { class: 'ask' }, h('div', { class: 'big' }, 'Which book?'), h('p', null, 'The soul has seen the name. A wrong one brings a curse.'), h('div', { class: 'list' }, S.mode.choose.map((t, i) => btn(t, () => send({ c: 'do', who: me, a: 'use', k: S.mode.k, r: S.mode.r, arg: i }), 'card')), nope))];
  const o = R.options(G, me), cost = q => [q.matches ? plural(q.matches, 'match') : '', q.blobs ? q.blobs + ' ectoplasm' : ''].filter(Boolean).join(', ') || (q.free ? 'Free' : '1 action');
  return [h('div', { class: 'acts' }, o.map(q => h('button', { type: 'button', class: 'card' + (q.hot ? ' hot' : ''), 'data-a': q.a, disabled: !mine() || !!q.why, onclick: () => choose(q) }, h('b', null, q.label), q.why || cost(q))))];
}
function game() {
  const G = S.G; frame(); if (!S.local) S.view = roleOf(G, S.seat); const me = S.view; document.body.className = me + (S.plan || S.mode || G.over ? ' asking' : '');
  $('who').replaceChildren(...(S.local ? ['body', 'soul'].map(w => h('button', { type: 'button', 'data-w': w, 'aria-pressed': String(w === me), onclick: () => { if (w === S.view) return; S.view = w; S.plan = S.mode = null; B.home(); paint(); } }, 'The ' + w)) : [h('div', { class: 'names' }, 'You’re the ' + me, h('small', null, `${nameOf(other(me))} is the ${other(me)}` + ((S.players[1 - S.seat] || {}).online ? '' : ', but their phone is asleep')))]), h('button', { type: 'button', class: 'dots', 'aria-label': 'Menu', svg: ICON.dots, onclick: () => sheet('menu') }));
  if (!S.busy) B.show(me, G, { plan: S.plan && !S.plan.end ? S.plan : theirPlan(), mode: S.mode }); else B.show(me, G, { busy: true });
  hud(); $('panel').replaceChildren(...panel()); $('end').disabled = !mine();
  B.house(G).then(() => { $('board').dataset.ready = '1'; }).catch(e => { console.error(e); toast('Some pictures didn’t load. Reload to try again.'); });
}

/* ---------- Other screens ---------- */
const err = () => (S.err ? h('p', { class: 'err', role: 'alert' }, S.err) : null);
const nick = () => h('div', null, h('label', { for: 'nick' }, 'Your name'), h('input', { type: 'text', id: 'nick', maxlength: 14, autocomplete: 'given-name', value: S.nick, oninput: e => { S.nick = e.target.value; } }));
const seg = (label, list, val, fn) => h('div', null, h('span', { class: 'lab' }, label), h('div', { class: 'seg', role: 'group', 'aria-label': label }, list.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === val), onclick: () => { fn(v); paint(); } }, t))));
const title = () => h('div', { class: 'title', svg: '<img class="hall" src="img/way-EW.jpg" alt=""><img class="p g" src="img/ghost.webp" alt=""><img class="p b" src="img/body.webp" alt=""><img class="p s" src="img/soul.webp" alt=""><h1>Body and Soul</h1>' });
function home() {
  const old = store.get('local', null), go = old && !old.over && old.T;
  return [title(), h('div', { class: 'home' }, h('p', { class: 'lead' }, 'You died, a bit. Your soul is tied to your body, and the house has a ghost that only the soul can see. Finish three rituals, then the last one, and get put back together.'), err(),
    seg('How fast is the ghost?', Object.entries(R.LEVELS).map(([v, l]) => [v, l.name]), S.level, v => { S.level = v; store.set('level', v); }),
    go ? h('div', { class: 'stack' }, btn(`Carry on practising (turn ${old.turn})`, () => solo(old), 'go'), btn('Practise in a new house', () => solo())) : btn('Practise on this phone, playing both', () => solo(), online ? 'no' : 'go'),
    online ? h('div', { class: 'stack' }, h('h2', null, 'Play on two phones'), nick(), seg('You play', [['body', 'The body'], ['soul', 'The soul']], S.role, v => { S.role = v; store.set('role', v); }), btn(working ? 'Unlocking…' : 'Open a house', open, 'go', { disabled: working || !S.uid }),
      h('div', null, h('label', { for: 'code' }, 'Got a code?'), h('div', { class: 'row' }, h('input', { type: 'text', id: 'code', maxlength: 4, autocapitalize: 'characters', autocomplete: 'off', placeholder: '4 letters', value: S.codeIn, oninput: e => { S.codeIn = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') find(); } }), btn('Join', find, 'no', { disabled: working || !S.uid })))) : null,
    btn('How to play', () => sheet('rules')))];
}
function lobby() {
  const send = async () => { const d = { title: 'Body and Soul', text: 'Come and haunt a house with me', url: link() }; try { if (navigator.share) return await navigator.share(d); await navigator.clipboard.writeText(link()); toast('Link copied.'); } catch (e) { if (e.name !== 'AbortError') toast('Send them this: ' + link()); } };
  return [title(), h('div', { class: 'home mid' }, h('p', { class: 'lead' }, `You’re the ${roleOf(S.G, 0)}. Now find your ${roleOf(S.G, 1)}.`), h('div', { class: 'code' }, S.room), h('p', null, 'Send the link, or tell them this code. The game starts when they join.'), err(), btn('Send the link', send, 'go'), btn('Cancel', leave))];
}
function door() {
  const p = S.players, away = [0, 1].filter(i => p[i] && !p[i].online);
  return [title(), h('div', { class: 'home' }, h('p', { class: 'lead' }, p[1] ? `${p[0].name} and ${p[1].name} are playing in here.` : `${p[0].name} is the ${roleOf(S.G, 0)}. You’ll be the ${roleOf(S.G, 1)}.`), err(), p[1] && !away.length ? null : nick(), p[1] ? null : btn(working ? 'Joining…' : 'Join the game', () => sit(1), 'go', { disabled: working }),
    away.map(i => btn(`I’m ${p[i].name}, on a new phone`, () => { S.nick = p[i].name; sit(i); }, 'no', { disabled: working })), btn('Go to the start page', leave))];
}
function paint() {
  if (inGame()) { game(); share(); return; }
  document.body.className = ''; const f = document.activeElement, keep = f && f.id; S.where = '';
  $('app').replaceChildren(...(!S.room && !S.local ? home() : !S.G || !S.local && !S.players[0] ? [h('p', { class: 'wait' }, S.err || 'Finding the house…')] : S.seat >= 0 ? lobby() : door())); if (keep && $(keep)) $(keep).focus({ preventScroll: true });
}
let toastTimer; function toast(t) { document.querySelectorAll('.toast').forEach(e => e.remove()); const e = h('div', { class: 'toast', role: 'status' }, t); document.body.append(e); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.remove(), 4200); }

/* ---------- Sheets ---------- */
const WHO = { body: ['B', 'Body: '], soul: ['O', 'Soul: '], ghost: ['G', 'Ghost: '], both: ['', 'Both: '] };
function rite(r) { const c = R.card(S.G, r); return h('div', { class: 'rite' + (c.done ? ' done' : '') }, h('img', { src: `img/i-${c.icons[0]}.webp`, alt: '' }), h('div', null, h('h3', null, c.name), h('ul', null, c.lines.map(l => h('li', { class: WHO[l.who][0] + (l.done ? ' done' : '') }, h('b', null, WHO[l.who][1]), l.text))))); }
function sheet(which) {
  const d = $('dlg'), b = t => h('b', null, t), p = (...t) => h('p', null, t), close = t => btn(t, () => d.close(), 'go'); if (which === 'rites' && !S.G) return;
  d.setAttribute('aria-label', which === 'rites' ? 'Rituals' : which === 'rules' ? 'How to play' : 'Menu');
  d.replaceChildren(h('div', { class: 'sheet' }, which === 'rites' ? [h('h2', null, S.G.last ? 'The last ritual' : 'Tonight’s rituals'), S.G.last ? null : p('Do these three in any order. Then you’ll learn the last one, which happens in the crypt.'), (S.G.last ? [S.G.last] : S.G.rituals).map(rite), close(S.G.turn === 1 ? 'Go in' : 'Back to the house')]
    : which === 'rules' ? [h('h2', null, 'How to play'), h('div', { class: 'rules' },
      p('You’re one person in two pieces, tied together by a tether 6 squares long. You share 10 actions a turn, in any order. Everything costs 1 action, plus any matches or ectoplasm it needs. Talk all you like.'), p(b('Moving. '), 'Tap a square to see the cost, then confirm. A step is 1 action. Opening a door is 1 more. If the body walks past the end of the tether it drags the soul along, for 1 action a square.'),
      p(b('The body '), 'uses doors and sees matches, curse marks and ordinary objects. It can’t see the ghost, and gets no warning.'), p(b('The soul '), 'drifts through walls and sees the ghost, ectoplasm and spirit things. Inside a wall it’s safe, but only sees 3 squares.'),
      p(b('Seeing. '), 'You see 6 steps ahead, as you’d walk it. Your view is in full colour, your other half’s is paler, and grey is only remembered.'), p(b('The ghost '), 'wakes on turn 2. After each of your turns it rolls a die and walks that far towards the body, or the soul if the soul is within that roll and the body isn’t. If it catches either of you, you lose 1 nerve and it goes back to the crypt.'),
      p(b('Matches. '), 'Throw 2 to draw the ghost for 2 turns. Spend 3 at a room’s door to exorcise it: that lifts a curse, or sends the ghost back to the crypt if it’s inside. If you have fewer than 3, the kitchen stove gives you more.'), p(b('Ectoplasm. '), 'The ghost drops it as it goes. Rattle furniture with 2 to draw the ghost. With 3, pull the body to you or fly back to it.'), p('A distraction only works if it’s closer to the ghost than the body is.'),
      p(b('Cursed rooms. '), 'The body sees the marks. When either of you walks in, there’s a 1 in 2 chance the ghost appears in the middle, and only the soul can tell. Finishing a ritual curses 2 more rooms, but leaves 3 matches somewhere.')), close('Got it')]
    : [h('h2', null, S.local ? 'Practice' : 'House ' + S.room), btn('How to play', () => sheet('rules')), btn('Sound: ' + (Sound.on ? 'on' : 'off'), () => { Sound.on = !Sound.on; store.set('sound', Sound.on); Sound.play('die'); sheet('menu'); }), btn('Give up and start a new house', () => restart(false)), S.local ? null : btn('New house, swapping roles', () => restart(true)), btn(S.local ? 'Go to the start page' : 'Leave this game', leave), close('Back to the house')]));
  if (!d.open) d.showModal(); d.scrollTop = 0; const f = d.querySelector('.go'); if (f && which === 'rites') f.focus({ preventScroll: true });
}

/* ---------- Starting up ---------- */
function enter(code) { if (!/^[A-Z]{4}$/.test(code)) return paint(); work(async () => { if ((await db.ref(ROOT + code + '/made').get()).exists()) return watch(code); store.set('room', ''); history.replaceState(null, '', location.pathname); S.err = 'There’s no house called ' + code + '.'; }); }
$('dlg').addEventListener('click', e => { if (e.target === $('dlg')) $('dlg').close(); });
window.game = { S, send, tap, paint, solo };      // for the tests
if (online) {
  db.ref('.info/connected').on('value', s => { S.online = !!s.val(); if (S.online && S.room && S.seat >= 0) here(); if (S.room) paint(); });
  firebase.auth().onAuthStateChanged(u => { if (!u || S.uid === u.uid) return; S.uid = u.uid; const code = (location.hash.slice(1) || (S.local ? '' : store.get('room', ''))).toUpperCase(); enter(code); });
  firebase.auth().signInAnonymously().catch(e => { console.error(e); S.err = 'Couldn’t reach the game server. You can still practise on this phone.'; paint(); });
}
addEventListener('hashchange', () => { const c = location.hash.slice(1).toUpperCase(); if (c && c !== S.room && S.uid) enter(c); });
if (!location.hash && !store.get('room', '')) paint(); else if (!online) paint(); setTimeout(() => { if (!S.uid && !S.local) paint(); }, 5000);
})();
