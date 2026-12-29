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
  log: store.get('log', null), nick: store.get('name', ''), role: store.get('role', 'body'), level: store.get('level', 'normal'), pick: store.get('pick', null), plan: null, mode: null, where: '', bump: [] };
Sound.on = store.get('sound', true);
let off = [], chain = Promise.resolve(), run = 0;
const ref = p => db.ref(ROOT + S.room + (p ? '/' + p : '')), other = w => (w === 'body' ? 'soul' : 'body'), clean = v => String(v || '').trim().slice(0, 14), link = () => location.origin + location.pathname + '#' + S.room;
const roleOf = (g, seat) => (seat === 0 ? g.host : other(g.host)), seatOf = (g, w) => (g.host === w ? 0 : 1), nameOf = w => (S.players[seatOf(S.G, w)] || {}).name || 'the ' + w;
const newGame = (level, host, pick) => Object.assign(R.start({ level, pick, gid: Date.now().toString(36) + (Math.random() * 1e4 | 0) }), { host });

/* ---------- Changing the game ---------- */
function send(cmd) {
  if (S.busy || S.wait) return; S.plan = null; S.mode = null; B.home(); const gid = S.base.gid;
  if (S.local) { const x = R.run(S.base, cmd); if (x.no) { toast(x.no); return paint(); } store.set('local', x.G); record(x.G, cmd); return act(x.G, x.frames); }
  S.wait = true; share(); paint(); let no = '';
  ref('game').transaction(cur => { if (!cur) return cur; const was = JSON.parse(cur.json).g; no = ''; if (was.gid !== gid) return undefined; const x = R.run(was, cmd); if (x.no) { no = x.no; return undefined; } return { rev: cur.rev + 1, json: JSON.stringify({ g: x.G, c: cmd }) }; }, undefined, false)
    .then(() => { if (no) toast(no); }).catch(e => { console.error(e); toast('That didn’t reach the other phone. Check your connection and try again.'); }).finally(() => { S.wait = false; paint(); });
}
function restart(swap) {
  const g = newGame(S.G.level, swap ? other(S.G.host) : S.G.host, S.local ? S.pick : null), gid = S.G.gid; $('dlg').close();
  if (S.local) { store.set('local', g); return fresh(g); }
  ref('game').transaction(cur => (!cur || JSON.parse(cur.json).g.gid !== gid ? undefined : { rev: cur.rev + 1, json: JSON.stringify({ g }) }), undefined, false).catch(e => { console.error(e); toast('That didn’t work. Check your connection.'); });
}
/* ---------- The log, and playtest notes ---------- */
// Every command is kept, so a game can be replayed exactly from its seed (tests/replay.js). Notes say which command they came after.
const VERSION = R.VERSION, up = (p, v) => (db && S.uid ? db.ref('bodysoul/' + p).set(v) : Promise.reject(new Error('offline')));
function record(g, c) {
  if (!S.log || S.log.gid !== g.gid) S.log = { gid: g.gid, v: VERSION, seed: g.seed, pick: g.pick || null, level: g.level, host: g.host, solo: S.local, at: Date.now(), whole: g.turn === 1 && g.actions === R.ACTIONS && !c, cmds: [] };
  if (c) S.log.cmds.push(c); S.log.over = g.over; S.log.turn = g.turn; S.log.caught = g.caught; store.set('log', S.log); if (c && (c.c === 'end' || g.over)) sendLog();
}
function sendLog() { if (S.log && S.log.gid && S.log.cmds.length) up(`logs/${S.log.gid}-${S.local ? 's' : S.seat}`, JSON.stringify(S.log).slice(0, 99000)).catch(() => {}); }
function jot(text) { const G = S.G, n = { text: text.trim().slice(0, 1000), at: Date.now(), by: S.nick || '', gid: G.gid, turn: G.turn, view: S.view, step: S.log ? S.log.cmds.length : 0, level: G.level, v: VERSION }; if (!n.text) return; store.set('notes', [...store.get('notes', []), n]); sendNotes(); sendLog(); }
let sending = false; async function sendNotes() { if (sending) return; sending = true; const l = store.get('notes', []); for (const n of l) if (!n.sent) try { await up('notes/' + n.at + '-' + Math.random().toString(36).slice(2, 7), n); const now = store.get('notes', []); now.filter(q => q.at === n.at).forEach(q => { q.sent = true; }); store.set('notes', now); } catch { break; } sending = false; }

// a game has arrived from Firebase, ours or theirs
function got(v) {
  if (!v || v.json === S.json) return; const { g, c } = JSON.parse(v.json), next = S.base && S.base.gid === g.gid && v.rev === S.rev + 1 && c; S.rev = v.rev; S.json = v.json;
  if (!next) return fresh(g); const x = R.run(S.base, c); if (x.no) return fresh(g); record(g, c); act(g, x.frames);
}
function fresh(g) { const me = ++run, was = S.G && S.G.gid; S.base = g; S.plan = S.mode = null; if (!S.log || S.log.gid !== g.gid) record(g); if (!g.over && $('fin').open) $('fin').close(); B.settle(); chain = Promise.resolve().then(() => { if (me !== run) return; S.G = g; S.busy = false; paint(); if (g.gid !== was && inGame() && g.turn === 1 && !g.over) sheet('rites'); }); }
function act(g, frames) {
  const me = run; S.base = g; S.busy = true;
  chain = chain.then(async () => {
    S.plan = null; S.mode = null; let i = 0; paint();
    for (const f of frames) { if (me !== run) return; try { if (inGame()) await B.play(f, i++, moment); else S.G = f.G; } catch (e) { console.error(e); S.G = f.G; } S.G = f.G; const sc = inGame() && closeup(f); if (sc) await Scene.play(...sc); if (me !== run) return; if (f.t === 'ritual' || f.t === 'progress') { S.bump.push(f.id); } if (f.t === 'last') setTimeout(() => { if (me === run && S.G && !S.G.over && inGame()) sheet('rites'); }, 500); if (f.t === 'caught' && navigator.vibrate && navigator.userActivation?.hasBeenActive) try { navigator.vibrate([60, 40, 120]); } catch {} }
    if (me !== run) return; S.G = g; if (S.base === g) S.busy = false; if (g.over && inGame()) { ending(g); B.settle(); } paint();
  });
}
// the close-up that goes with something that just happened: for whoever did it, or for both if you'd both see it
function closeup(f) {
  const r = f.G.rituals.find(r => r.id === f.id); if (!r) return null; if (f.t === 'ritual') return { seance: ['orb'], dinner: ['dinner'], shadow: ['child'] }[f.id] || null;
  if (f.t !== 'use') return null; if (f.id === 'mirror') return ['mirror']; return f.who === S.view ? { stars: ['stars', { word: r.d && r.d.to, gid: f.G.gid }], book: f.k === 'read' ? ['altar', { title: r.d.books && r.d.books[r.d.want] }] : null, letters: ['letters', { gid: f.G.gid }], song: ['box'] }[f.id] || null : null;
}
const again = r => { $('dlg').close(); Scene.play(...(r.id === 'stars' ? ['stars', { word: r.d.to, gid: S.G.gid }] : ['altar', { title: r.d.books[r.d.want] }])); };
const moment = (g, x) => { S.G = g; B.show(S.view, g, Object.assign({ busy: true }, x)); hud(); };
let shared = ''; function share() { if (S.local || S.seat < 0 || !S.room) return; const p = S.plan && !S.plan.info ? S.plan : null, s = p ? JSON.stringify({ rev: S.rev, who: p.who, path: p.path, bad: p.bad, title: p.title, spot: p.spot, fire: p.fire }) : ''; if (s === shared) return; shared = s; ref('plan/' + S.seat).set(s || null).catch(() => {}); }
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
function leave() { if (S.seat >= 0 && !S.local) { const r = ref('players/' + S.seat + '/online'); r.onDisconnect().cancel(); r.set(false).catch(() => {}); } reset(); store.set('room', ''); history.replaceState(null, '', location.pathname); $('dlg').close(); if ($('fin').open) $('fin').close(); paint(); }
// Phones keep pages open for days, so look for a newer version whenever you come back or start a house, and load it if you're not mid-game.
const BUILD = +((document.querySelector('script[src*="app.js"]') || {}).src || '').split('v=')[1] || 0;
async function renew() { try { const t = await (await fetch('index.html?t=' + Date.now(), { cache: 'no-store' })).text(), n = +(t.match(/app\.js\?v=(\d+)/) || [])[1] || 0; if (n > BUILD && !new URLSearchParams(location.search).has('u' + n) && !(inGame() && !S.G.over)) { location.replace(location.pathname + '?u' + n + location.hash); return true; } } catch {} return false; }
const begin = async () => { if (!await renew()) solo(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) renew(); });
function solo(old) { reset(); S.local = true; S.view = old ? S.view : 'body'; const g = old || newGame(S.level, 'body', S.pick); store.set('local', g); fresh(g); }
const inGame = () => !!S.G && S.G.v === R.VERSION && (S.local || S.seat >= 0 && !!S.players[1]);

/* ---------- Planning ---------- */
const mine = () => S.G && !S.busy && !S.wait && !S.G.over;
function setPlan(p) { S.plan = p; S.mode = null; paint(); }
function tap(p, door) {
  if (!mine()) return; const G = S.G, me = S.view;
  if (S.mode === 'throw') { if (p && R.throwable(G).includes(k(p))) setPlan({ who: 'body', cmd: { c: 'do', who: 'body', a: 'throw', at: p }, fire: true, spot: p, title: 'Light a fire here?', note: `2 matches, 1 action. The ghost can’t cross it on its next turn, and nor can you. The soul can.${seesIt(G) && R.target(G).why === 'lure' ? ' It’s already going for the noise, though.' : ''}`, go: 'Light it' }); return; }
  if (door && !same(G[me], door.at)) return walkTo(door.at, 'Walk to this door?', 'Then you can open it, for 1 more action.');
  if (door) return setPlan(null); if (!p) return;
  if (!R.tileAt(G, p)) return say('You haven’t found what’s there yet.');
  const what = thing(p); if (what) return setPlan(inspect(p, what));
  walkTo(p);
}
function walkTo(p, title, more) {
  const G = S.G, P = R.plan(G, S.view, p); if (P.none) return setPlan(null);
  if (P.no) return setPlan({ info: true, who: S.view, spot: p, at: p, title: 'You can’t go there', note: [spotNote(p), P.no].filter(Boolean).join(' ') });
  setPlan(Object.assign(P, { at: p, cmd: { c: 'move', who: S.view, to: P.to }, title: title || P.title, note: [title ? `${P.title}.` : '', spotNote(p), P.note, P.bad ? '' : more, P.bad || !G.lure || !(S.local || S.view === 'soul') ? '' : (l => l && (S.view === 'body' ? 'The soul says: ' + l[0].toLowerCase() + l.slice(1) : l))(heedLine(heed(P), true))].filter(Boolean).join(' '), go: title ? 'Walk there' : 'Go' }));
}
const nameAt = p => { const w = thing(p); return w ? w.n : 'furniture'; };
function rattlePlan() { const G = S.G, p = G.inside, at = R.floorBy(G, p); return { who: 'soul', cmd: { c: 'do', who: 'soul', a: 'rattle' }, spot: p, lureAt: at, title: `Rattle the ${nameAt(p)}?`, note: [heedLine(heed({ lureAt: at }), true) || 'You can’t see the ghost, so you can’t tell if it’ll come.', `${R.RATTLE} ectoplasm, 1 action. The noise lasts until the ghost reaches it, or ${R.LURE} of its turns.`].join(' '), go: 'Rattle' }; }
// Noise or body? What the ghost would do, now or if a plan went ahead. Only when the soul can see it, or can see it forming.
const knows = G => !!G.summon && R.seesLive(G, R.find(G, G.summon.room));
function heed(P) {
  const G = S.G; if (G.over || G.bound || !(P && P.lureAt || G.lure) || !(seesIt(G) || knows(G)) || G.hold.soul === 'tune') return null; const g = Object.assign({}, G, knows(G) ? {} : { summon: null });
  if (P && P.path && P.path.length && !P.bad) { g[P.who] = P.path[P.path.length - 1]; if (P.who === 'soul') g.inside = null; } if (P && P.fire) g.fire = { at: P.spot, turns: 1 }; return R.choice(g, P && P.lureAt);
}
function heedLine(c, would) {
  if (!c) return ''; const prey = 'body', n = v => (v > 98 ? 'out of reach' : v);
  if (c.why === 'fire' || c.why === 'golem') return `The ${c.why} shuts the ghost out.`; if (!c.d) return `The ghost is right on the noise, so it ${would ? 'would stay' : 'will stay'} there for its next turn.`;
  return (c.d === c.pd ? `Noise and ${prey} are both ${plural(c.d, 'step')} from the ghost, so ` : `Noise ${n(c.d)} from the ghost, ${prey} ${n(c.pd)}: `) + `${would ? 'it would go' : 'it’s going'} for the ${c.why === 'lure' ? 'noise' : prey}.` + (c.reach ? ` A roll of ${c.reach} or more gets the soul.` : '');
}
// What everything is, and what it's for. ritual: extra words while that ritual is on the go.
const THINGS = { cot: { n: 'cot' }, box: { n: 'music box', ritual: { song: 'Once the lost tune is in the nursery, the body lights a candle here.' } }, horse: { n: 'rocking horse' }, shelf: { n: 'bookshelf', ritual: { book: 'The right book is here. The soul has to read its name on the chapel altar first.' } }, desk: { n: 'writing desk' }, pans: { n: 'hanging pans' }, table: { n: 'table' }, bell: { n: 'bell' }, altar: { n: 'altar', ritual: { book: 'There’s a name on it that only the soul can read, from right beside it.' } }, pew: { n: 'pew' }, orb: { n: 'crystal ball', ritual: { seance: 'Once the piano candle is lit, the soul steps in here and rattles it.' } }, piano: { n: 'piano', ritual: { seance: 'The body lights a candle here to start the séance.' } }, vase: { n: 'vase' }, telescope: { n: 'telescope', ritual: { stars: 'The body looks through it, from right beside it.' } }, charts: { n: 'star charts' },
  stove: { n: 'stove', does: `Gives 1 match for 1 action, up to ${R.HOLD}. Only the body can use it, from right beside it.`, ritual: { letters: 'The body burns the letters here.' } }, coffin: { n: 'coffin', ritual: { trap: 'Rattling it draws the ghost deep into the crypt.', trips: 'The bones and the flame go in here.' } }, statue: { n: 'stone angel' }, urn: { n: 'urn', ritual: { trap: 'It’s the furthest thing from the door.' } }, barrel: { n: 'barrel' }, crate: { n: 'crate' }, beast: { n: 'beast', ritual: { beast: 'It can’t reach you. The body burns its three chains, from where each is fixed to the floor.' } }, post: { n: 'candle stand', ritual: { penta: 'Rattling it draws the ghost onto the middle of the pentagram.' } } };
// what a ritual has put on a square you can walk on
function spotNote(p) {
  const G = S.G, me = S.view; if (R.golemAt(G, p)) return G.golem.stone ? '' : `The golem goes round the loop, ${R.TRUDGE} squares a turn, the way the arrows point. Nobody gets past it on foot, not even the ghost. If something’s in its way, it turns round.`; for (const r of R.live(G)) {
    if (r.id === 'beast' && R.roomOf(G, p)?.n === 'Basement') { const i = R.rings(G).findIndex(q => same(p, q)); if (i >= 0) return r.d.burnt.includes(i) ? 'This chain is broken.' : 'A chain is fixed to the floor here. The body can burn it, for 1 match.'; }
    if (r.id === 'rot' && me === 'body' && G.rot && r.d.met && same(p, G.rot.heart)) return 'The heart of the rot. Stand beside it and burn it, for 2 matches.';
    if (r.id === 'halls') { const i = r.d.at.findIndex(q => same(p, q)); if (i >= 0) return r.d.lit[i] ? 'A lit torch. The ghost puts it out if it comes past.' : 'An unlit torch. The body can light it from here, for 1 match.'; }
    if (r.id === 'bells') for (const n of [r.d.a, r.d.b]) if (same(p, r.d.at[n])) return `The ${(r.s === 0) === (n === r.d.a) ? 'body' : 'soul'} rings this bell next.`;
    if (r.id === 'procession') { const i = r.d.at.findIndex(q => same(p, q)); if (i >= 0) return `Portrait ${i + 1}. ${r.s > i ? 'The ghost has passed it. If it passes again, you start over.' : i ? 'The ghost has to pass portrait 1, then this one.' : 'The ghost has to pass this one first.'}`; }
    if (r.id === 'penta' && R.roomOf(G, p)?.n === 'Ritual room') { const n = (p[0] % 3) + 3 * (p[1] % 3); if (n === 4) return 'The middle of the pentagram.'; if (R.CORNERS.includes(n)) return r.d.lit.includes(n) ? 'A lit point.' : 'A point of the pentagram. The body can light a candle here, for 1 match.'; }
  } return ''; }
function thing(p) { const t = R.tileAt(S.G, p); if (!t) return null; const n = (p[0] % 3) + 3 * (p[1] % 3); if (!t.n) return R.DECO[t.ex].includes(n) ? { n: 'wall ornament', deco: 1 } : null; const id = Object.keys(R.kind(t).things).find(q => R.kind(t).things[q].includes(n)); if (id === 'beast' && !R.live(S.G).some(r => r.id === 'beast')) return { id, room: t.n, n: 'heap of broken chains' }; return id ? Object.assign({ id, room: t.n }, THINGS[id]) : null; }
function inspect(p, w) {
  const G = S.G, me = S.view, beside = [-1, 0, 1].flatMap(a => [-1, 0, 1].map(b => [p[0] + a, p[1] + b])).filter(q => R.isOpen(G, q) && !R.isFurn(G, q) && R.tileAt(G, q) === R.tileAt(G, p)), here = beside.some(q => same(q, G[me]));
  const best = here ? null : beside.map(q => R.plan(G, me, q)).filter(q => q.path).sort((a, b) => a.bad - b.bad || a.cost - b.cost)[0], extra = R.live(G).map(q => (w.ritual || {})[q.id]).filter(Boolean), fill = w.id === 'stove' && me === 'body' && here && R.options(G, me).find(o => o.a === 'stove');
  if (me === 'soul') {
    if (same(G.soul, p)) return G.blobs >= R.RATTLE && G.actions ? rattlePlan() : { info: true, who: me, spot: p, at: p, title: `The ${w.n}`, note: `You’re inside it. Rattling it takes ${R.RATTLE} ectoplasm and 1 action.` };
    const go = R.plan(G, me, p), at = R.floorBy(G, p), l = heedLine(heed(Object.assign({ lureAt: at }, go)), true);
    return Object.assign({ who: me, at: p, spot: p, title: `The ${w.n}` }, go.path ? { cmd: { c: 'move', who: me, to: p }, path: go.path, bad: go.bad, lureAt: at, go: 'Go inside' } : { info: true }, { note: [w.does, ...extra, go.no || (go.bad ? `${go.title}. ${go.note}` : `${go.title}, and the tether would be ${R.tether(p, G.body)}.`), go.path && !go.bad ? `Safe from the ghost in there, and ${R.RATTLE} ectoplasm rattles it.${l ? ' If you did: ' + l[0].toLowerCase() + l.slice(1) : ''}` : ''].filter(Boolean).join(' ') });
  }
  const act = fill && !fill.why ? { cmd: { c: 'do', who: 'body', a: 'stove' }, go: 'Take a match' } : best && !w.deco ? { cmd: { c: 'move', who: me, to: best.to }, path: best.path, bad: best.bad, go: 'Walk there' } : {};
  return Object.assign({ who: me, at: p, spot: p, info: !act.cmd, title: `The ${w.n}`, note: [w.does, ...extra, w.does && me === 'body' ? '' : 'The soul can go inside it and rattle it.', act.path ? `Walking there: ${best.title}.${best.bad ? ' ' + best.note : ''}` : ''].filter(Boolean).join(' '), noise: null }, act);
}
function say(t) { S.plan = null; S.G = Object.assign({}, S.G, { say: Object.assign({}, S.G.say, { [S.view]: t }) }); paint(); }
function choose(o) {
  const G = S.G, who = S.view, cmd = { c: 'do', who, a: o.a, k: o.k, r: o.r, id: o.id };
  if (o.a === 'throw') { S.mode = o.a; S.plan = null; return paint(); } if (o.a === 'rattle') return setPlan(rattlePlan());
  if (o.a === 'exorcise') { const t = R.roomAtDoor(G, G.body); return setPlan({ who, cmd, spot: R.sq(t, 4), title: `Exorcise the ${t.n.toLowerCase()}?`, note: `3 matches, 1 action. If the ghost is in this room, or forming in it, it goes back to the crypt. It also clears a haunted room. Ask the soul first.`, go: 'Exorcise' }); }
  if (o.a === 'pull' || o.a === 'back') return setPlan({ who, cmd, spot: o.a === 'pull' ? (R.isOpen(G, G.soul) && !R.isFurn(G, G.soul) ? G.soul : R.landing(G, G.soul)) : G.body, title: o.a === 'pull' ? 'Pull the body here?' : 'Return to the body?', note: `${o.a === 'pull' ? R.PULL : R.BACK} ectoplasm, 1 action, through any walls. You’ll be on the same square.`, go: o.a === 'pull' ? 'Pull' : 'Return' });
  if (o.a === 'pick') return setPlan({ who, cmd, ghostly: o.drag, title: `${o.label}?`, note: `1 action. ${o.how}` + (o.drag ? ` The soul comes ${plural(o.drag.length, 'square')} closer, for free.` : ''), go: 'Pick up' });
  if (o.choose) { const gid = G.gid, rev = S.rev; return Scene.play('shelf', { books: o.choose }).then(i => { if (i != null && S.G && S.G.gid === gid && S.rev === rev) send(Object.assign(cmd, { arg: i })); }); }
  send(cmd);
}
function endTurn() { if (!mine()) return; const cmd = { c: 'end', turn: S.G.turn }; if ((S.G.actions === R.ACTIONS || S.G.actions > 0 && !S.local) && !(S.plan && S.plan.end)) return setPlan({ who: S.view, end: true, cmd, title: S.G.actions === R.ACTIONS ? 'End without doing anything?' : `End with ${plural(S.G.actions, 'action')} left?`, note: S.G.actions === R.ACTIONS ? `The ghost has already moved. This is turn ${S.G.turn}, and you have all ${R.ACTIONS} actions.` : 'You share the turn, so check with your other half first.', go: 'End turn' }); send(cmd); }

/* ---------- The game screen ---------- */
const ICON = {
  nerve: '<svg viewBox="-21 -19 42 39" width="28" height="26"><path d="M0 17C-22 2 -20 -16 -9 -16C-3 -16 0 -11 0 -8Z" fill="#ff9d3a"/><path d="M0 17C22 2 20 -16 9 -16C3 -16 0 -11 0 -8Z" fill="#5fdccb"/><path d="M0 17C-22 2 -20 -16 -9 -16C-3 -16 0 -11 0 -8C0 -11 3 -16 9 -16C20 -16 22 2 0 17Z" fill="none" stroke="#0c0811" stroke-width="3" stroke-linejoin="round"/><path class="crack" d="M0 -8L-4 -2L4 4L-1 10L0 17" fill="none" stroke="#0c0811" stroke-width="4" stroke-linejoin="round"/></svg>',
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
const seesIt = R.spotted;
function ghostLine(G) {
  if (G.hold.soul === 'tune') return 'The tune fills your head. You can’t see the ghost.';
  const soon = G.summon && !G.bound && R.seesLive(G, R.find(G, G.summon.room)) ? `It will start its next turn in the ${G.summon.room.toLowerCase()}.` : '';
  if (G.bound) return /pentagram/.test(G.say.soul || '') ? '' : `The pentagram holds the ghost for ${plural(G.bound, 'more turn')}.`;
  if (soon && /next turn/.test(G.say.soul || '')) return ''; if (!seesIt(G)) return (soon || '') + (soon && G.lure ? ' ' + heedLine(heed()) : ''); if (soon) return `The ghost is still where you see it. ${soon}` + (G.lure ? ' ' + heedLine(heed()) : '');
  const t = R.target(G), at = p => t.w.dist[k(p)], s = at(G.soul), b = at(G.body);
  if (G.lure) return heedLine(heed());
  if (t.why === 'fire' || t.why === 'golem') return `The ${t.why} has the ghost shut out.`;
  return (s === undefined ? `The ghost can’t reach you in ${G.inside ? 'here' : 'the wall'}. It’s ${plural(b, 'step')} from the body.` : s === b ? `The ghost is ${plural(s, 'step')} from you both.` : `The ghost is ${plural(s, 'step')} from you and ${b} from the body.`) + (G.fire ? ' That’s going round the fire.' : '');
}
function frame() {      // the parts that stay put while the game goes on
  if (S.where === 'game' + S.local) return; S.where = 'game' + S.local;
  $('app').replaceChildren(h('div', { id: 'who', class: S.local ? '' : 'pair', role: S.local ? 'group' : null, 'aria-label': S.local ? 'Who you’re playing' : null }), h('div', { id: 'board' }), h('div', { id: 'rites' }), h('div', { id: 'note', 'aria-live': 'polite' }),
    h('div', { id: 'bars', svg: '<div class="pairs"><div><span id="tl"></span><div class="beads" id="tb"></div></div><div><span id="al"></span><div class="beads act" id="ab"></div></div></div><div class="things"><div><div class="tally" id="matches" role="img"></div><span id="ml"></span></div><div><div class="tally" id="blobs" role="img"></div><span id="bl"></span></div><div><div class="tally" id="nerve" role="img"></div><span>Nerve</span></div></div>' }),
    h('div', { id: 'panel' }), btn('End our turn', endTurn, 'go', { id: 'end' }));
  B.mount($('board'), tap, () => sheet('note'));
}
const dice = l => R.LEVELS[l].die.map(n => `<i>${n}</i>`).join(''), rolls = l => `The ghost’s die: ${R.LEVELS[l].die.join(', ')}`;
function hud() {      // numbers, rituals and words
  const od = $('odds'); if (od.dataset.l !== S.G.level) { od.dataset.l = S.G.level; od.innerHTML = dice(S.G.level); od.setAttribute('aria-label', rolls(S.G.level)); }
  const G = S.G, me = S.view, d = R.tether(G.body, G.soul), lost = (+$('ab').dataset.n || 0) - G.actions, P = S.busy ? null : theirPlan();
  $('tl').textContent = `Tether ${d} of ${R.limit(G)}`; $('tb').innerHTML = beads(d, R.limit(G)); $('al').textContent = `${plural(G.actions, 'action')} left`;
  if (lost || !$('ab').children.length) $('ab').innerHTML = beads(G.actions, R.ACTIONS); $('ab').dataset.n = G.actions; if (lost > 0) [...$('ab').children].slice(G.actions, G.actions + lost).forEach(b => b.classList.add('pop'));
  tally('nerve', G.nerve, G.max, 'nerve left'); tally('matches', G.matches, R.HOLD, `of ${R.HOLD} matches`); tally('blobs', G.blobs, R.TANK, `of ${R.TANK} ectoplasm`); $('ml').textContent = `Matches ${G.matches}/${R.HOLD}`; $('bl').textContent = `Ectoplasm ${G.blobs}/${R.TANK}`;
  let n = G.say[me] || ''; if (S.local && me === 'body' && n.endsWith('Ask the soul where it is.') && G.say.soul) n = 'The soul says: ' + G.say.soul[0].toLowerCase() + G.say.soul.slice(1); if (me === 'soul' && !G.over) n = [n, ghostLine(G)].filter(Boolean).join(' ');
  if (P) { n = P.title.startsWith('End') ? `${nameOf(P.who)} wants to end the turn.` : `${nameOf(P.who)} is planning: ${P.title[0].toLowerCase() + P.title.slice(1).replace(/\?$/, '')}.`; if (me === 'soul' && P.fire && seesIt(G)) { const t = R.target(Object.assign({}, G, { fire: { at: P.spot, turns: 2 } })); n += t.why === 'fire' ? ' That would shut the ghost out completely.' : t.why === 'body' ? ` The ghost would be ${plural(t.d, 'step')} from the body.` : ''; }
    if (me === 'soul' && P.who === 'body' && P.path && G.lure) n += ' ' + heedLine(heed(P), true);
    if (me === 'body' && P.who === 'soul' && P.path) { const u = P.path.map(p => R.roomOf(G, p)).find(u => u && u !== R.roomOf(G, G.soul) && R.hazy(G, u.c + ',' + u.r)); if (u) n = `Stop them! The ${u.n.toLowerCase()} is haunted, and they can’t see that. ` + n; } }
  if (!S.local && !S.online) n = 'Reconnecting…'; $('note').textContent = n || (me === 'body' ? 'You can’t see the ghost. Ask the soul.' : 'You can’t see the ghost.');
  const list = G.last ? [G.last] : G.rituals; $('rites').replaceChildren(...list.map(r => { const c = R.card(G, r, me); return h('button', { type: 'button', class: [c.done ? 'done' : '', S.bump.includes(r.id) ? 'bump' : ''].join(' '), onclick: () => sheet('rites') }, h('img', { src: `img/i-${c.icons[0]}.webp`, alt: '' }), h('span', null, c.name, c.done ? null : [' ', h('small', null, c.count)])); })); S.bump = [];
}
function panel() {
  const G = S.G, me = S.view, P = S.plan, ask = (t, note, no, go) => h('div', { class: 'ask', role: 'group', 'aria-label': t }, h('div', null, h('div', { class: 'big' }, t), h('p', null, note)), h('div', { class: go ? 'two' : '' }, no, go)), nope = btn(P && P.info ? 'Close' : 'Not yet', () => { S.plan = null; S.mode = null; paint(); }, 'no', { 'data-a': 'no' });
  if (G.over && !S.busy) { const w = G.over === 'won'; return [h('div', { class: 'ask' }, h('div', null, h('div', { class: 'big' }, w ? 'Body and soul, together again' : 'Out of nerve'), h('p', null, w ? `You got out in ${plural(G.turn, 'turn')}, and the ghost caught you ${G.caught === 1 ? 'once' : G.caught ? plural(G.caught, 'time') : 'never'}.`.replace('caught you never', 'never caught you') : `The house keeps you both. You finished ${G.last ? 'all three rituals, but not the last one' : plural(G.rituals.filter(r => r.done).length, 'ritual')}.`)), h('div', { class: 'two' }, btn('New house', () => restart(false), 'go'), S.local ? null : btn('Swap roles', () => restart(true)), btn('Back to the menu', leave)))]; }
  if (P) { const a = ask(P.title, P.note, nope, P.cmd ? btn(P.go, () => send(P.cmd), 'go', { 'data-a': 'yes', disabled: P.bad || !mine() }) : null), more = [];
    if (P.at) { const off = same(G.marks[me], P.at); more.push(btn(off ? 'Remove my mark' : S.local ? 'Mark this square' : `Mark it for ${nameOf(other(me))}`, () => send({ c: 'mark', who: me, at: P.at }), 'mini', { 'data-a': 'mark' })); }
    if (more.length) a.append(h('div', { class: more.length > 1 ? 'two' : '' }, more)); return [a]; }
  if (S.mode === 'throw') return [ask('Light it where?', `Tap a glowing square, up to ${R.THROW} steps away.`, nope)];
  const o = R.options(G, me), cost = q => [q.matches ? plural(q.matches, 'match') : '', q.blobs ? q.blobs + ' ectoplasm' : ''].filter(Boolean).join(', ') || ('1 action');
  return [h('div', { class: 'acts' }, o.map(q => h('button', { type: 'button', class: 'card' + (q.hot ? ' hot' : ''), 'data-a': q.a, disabled: !mine() || !!q.why, onclick: () => choose(q) }, h('b', null, q.label), q.why || cost(q))))];
}
function game() {
  const G = S.G; frame(); if (!S.local) S.view = roleOf(G, S.seat); const me = S.view; document.body.className = me + (S.plan || S.mode || G.over ? ' asking' : '');
  $('who').replaceChildren(...(S.local ? ['body', 'soul'].map(w => h('button', { type: 'button', 'data-w': w, 'aria-pressed': String(w === me), onclick: () => { if (w === S.view) return; S.view = w; S.plan = S.mode = null; B.home(); paint(); } }, 'The ' + w)) : [h('div', { class: 'names' }, 'You’re the ' + me, h('small', null, `${nameOf(other(me))} is the ${other(me)}` + ((S.players[1 - S.seat] || {}).online ? '' : ', but their phone is asleep')))]), h('button', { type: 'button', class: 'dots', 'aria-label': 'Menu', svg: ICON.dots, onclick: () => sheet('menu') }));
  if (!S.busy) B.show(me, G, { plan: S.plan && !S.plan.end ? (S.plan.ghostly ? { who: 'soul', path: S.plan.ghostly } : S.plan) : theirPlan(), mode: S.mode, heed: heed(S.plan || theirPlan()) }); else B.show(me, G, { busy: true });
  hud(); $('panel').replaceChildren(...panel()); $('end').disabled = !mine();
  B.house(G).then(() => { $('board').dataset.ready = '1'; }).catch(e => { console.error(e); toast('Some pictures didn’t load. Reload to try again.'); });
}

/* ---------- Other screens ---------- */
const err = () => (S.err ? h('p', { class: 'err', role: 'alert' }, S.err) : null);
const nick = () => h('div', null, h('label', { for: 'nick' }, 'Your name'), h('input', { type: 'text', id: 'nick', maxlength: 14, autocomplete: 'given-name', value: S.nick, oninput: e => { S.nick = e.target.value; } }));
const seg = (label, list, val, fn) => h('div', null, h('span', { class: 'lab' }, label), h('div', { class: 'seg', role: 'group', 'aria-label': label }, list.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === val), onclick: () => { fn(v); paint(); } }, t))));
const title = () => h('div', { class: 'title', svg: '<img class="hall" src="img/way-EW.jpg" alt=""><img class="p g" src="img/ghost.webp" alt=""><img class="p b" src="img/body.webp" alt=""><img class="p s" src="img/soul.webp" alt=""><h1>Body and Soul</h1>' });
function home() {
  const old = store.get('local', null), go = old && !old.over && old.T && old.v === R.VERSION;
  return [title(), h('div', { class: 'home' }, h('p', { class: 'lead' }, 'You died, a bit. Your soul is tied to your body, and the house has a ghost that only the soul can see. Finish three rituals, then the last one, and get put back together.'), err(),
    seg('How fast is the ghost?', Object.entries(R.LEVELS).map(([v, l]) => [v, l.name]), S.level, v => { S.level = v; store.set('level', v); }), h('div', { class: 'odds' }, h('p', { class: 'small' }, 'Each turn it rolls this die and moves that many steps:'), h('div', { class: 'dice', role: 'img', 'aria-label': rolls(S.level), svg: dice(S.level) })),
    go ? h('div', { class: 'stack' }, btn(`Carry on practising (turn ${old.turn})`, () => solo(old), 'go'), btn('Practise in a new house', begin)) : btn('Practise on this phone, playing both', begin, online ? 'no' : 'go'), btn(S.pick ? 'Rituals: ' + PICKS.map(([q]) => S.pick[q]).filter(Boolean).map(nameOfRitual).join(', ') : 'Choose the rituals to practise', () => sheet('pick'), 'no slim'),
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
// on a short screen the board gives up some height, so no button ends up behind the end-turn one
function fit() { const b = $('board'), q = $('panel').lastElementChild, e = $('end'); if (!b || !q) return; const was = b.style.height; b.style.height = ''; const top = e.offsetParent ? e.getBoundingClientRect().top - 5 : innerHeight - 4, over = q.getBoundingClientRect().bottom - top; if (over > 0 && !scrollY) b.style.height = Math.max(150, b.offsetHeight - over) + 'px'; if (b.style.height !== was) B.redraw(); }
function paint() {
  if (S.G && S.G.v !== R.VERSION) { document.body.className = ''; S.where = ''; return $('app').replaceChildren(title(), h('div', { class: 'home' }, h('p', { class: 'lead' }, 'The rules have changed since this game was started, so it can’t carry on. You’ll need a new house.'), btn('New house', () => restart(false), 'go'), btn('Go to the start page', leave))); }
  if (inGame()) { game(); fit(); share(); return; }
  document.body.className = ''; const f = document.activeElement, keep = f && f.id; S.where = '';
  $('app').replaceChildren(...(!S.room && !S.local ? home() : !S.G || !S.local && !S.players[0] ? [h('p', { class: 'wait' }, S.err || 'Finding the house…')] : S.seat >= 0 ? lobby() : door())); if (keep && $(keep)) $(keep).focus({ preventScroll: true });
}
let toastTimer; function toast(t) { document.querySelectorAll('.toast').forEach(e => e.remove()); const e = h('div', { class: 'toast', role: 'status' }, t); document.body.append(e); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.remove(), 4200); }

/* ---------- Sheets ---------- */
const WHO = { body: ['B', 'Body: '], soul: ['O', 'Soul: '], ghost: ['G', 'Ghost: '], both: ['', 'Both: '] };
function rite(r) { const c = R.card(S.G, r, S.view); return h('div', { class: 'rite' + (c.done ? ' done' : '') }, h('img', { src: `img/i-${c.icons[0]}.webp`, alt: '' }), h('div', null, h('h3', null, c.name, c.kind ? h('small', null, c.kind) : null), h('ul', null, c.lines.map(l => h('li', { class: WHO[l.who][0] + (l.done ? ' done' : '') }, h('b', null, WHO[l.who][1]), l.text))), c.again ? btn('Look again', () => again(r), 'mini') : null)); }
let draft = ''; function noteSheet() {
  const old = store.get('notes', []), box = h('textarea', { id: 'jotting', rows: 4, maxlength: 1000, 'aria-label': 'Your note', placeholder: 'What just happened?', oninput: e => { draft = e.target.value; } }); box.value = draft;
  const copy = async () => { const t = old.map(n => `Turn ${n.turn}, ${n.view}, game ${n.gid}, move ${n.step}: ${n.text}`).join('\n'); try { await navigator.clipboard.writeText(t); toast('Notes copied.'); } catch { toast('Couldn’t copy them on this phone.'); } };
  return [h('h2', null, 'Playtest note'), h('p', null, `Saved with turn ${S.G.turn} and every move so far, so there’s no need to describe the board.`), box, h('div', { class: 'two' }, btn('Back', () => $('dlg').close()), btn('Save', () => { if (!draft.trim()) return box.focus(); jot(draft); draft = ''; $('dlg').close(); toast('Note saved.'); }, 'go')),
    old.length ? h('div', { class: 'olds' }, h('h3', null, plural(old.length, 'note')), old.slice(-8).reverse().map(n => h('p', null, h('b', null, `Turn ${n.turn}: `), n.text, n.sent ? '' : ' (not sent yet)')), btn('Copy all my notes', copy)) : null];
}
// practice games can have the rituals you want
const PICKS = [['special', 'Special ritual'], ['a', 'Second ritual'], ['b', 'Third ritual'], ['last', 'Last ritual']], nameOfRitual = i => (R.RITUALS[i] || R.LAST[i]).name;
function pickSheet() {
  const p = Object.assign({}, S.pick), opt = i => h('option', { value: i }, i ? nameOfRitual(i) : 'Surprise me'), rest = Object.keys(R.KINDS).filter(q => q !== 'special');
  const boxes = PICKS.map(([q, label]) => { const s = h('select', { id: 'pick-' + q, onchange: e => { p[q] = e.target.value; if (p.a && p.a === p.b) { const o = q === 'a' ? 'b' : 'a'; p[o] = ''; $('pick-' + o).value = ''; } } }, opt(''), q === 'special' ? R.KINDS.special.map(opt) : q === 'last' ? Object.keys(R.LAST).map(opt) : rest.map(g => h('optgroup', { label: R.KIND[g] }, R.KINDS[g].map(opt)))); s.value = p[q] || ''; return h('label', { class: 'pickrow' }, h('span', null, label), s); });
  const keep = v => { S.pick = v && Object.values(v).some(Boolean) ? v : null; store.set('pick', S.pick); $('dlg').close(); S.where = ''; paint(); };
  return [h('h2', null, 'Choose the rituals'), h('p', null, 'For practice games on this phone. Choosing the golem’s heart always gives you a house with a golem.'), boxes, btn('Use these', () => keep(p), 'go'), btn('Surprise me with everything', () => keep(null))];
}
function sheet(which) {
  const d = $('dlg'), b = t => h('b', null, t), p = (...t) => h('p', null, t), close = t => btn(t, () => d.close(), 'go'); if (which === 'rites' && !S.G) return;
  d.setAttribute('aria-label', which === 'note' ? 'Playtest note' : which === 'rites' ? 'Rituals' : which === 'rules' ? 'How to play' : which === 'pick' ? 'Choose the rituals' : 'Menu');
  d.replaceChildren(h('div', { class: 'sheet' }, which === 'rites' ? [h('h2', null, S.G.last ? 'The last ritual' : 'Tonight’s rituals'), S.G.last ? null : p('Do these three in any order. Then you’ll learn the last one, which happens in the crypt.'), (S.G.last ? [S.G.last] : S.G.rituals).map(rite), S.G.golem && !S.G.golem.stone ? h('div', { class: 'rite' }, h('img', { src: 'img/golem.webp', alt: '', style: 'object-fit:cover' }), h('div', null, h('h3', null, 'There’s a golem about'), p('It goes round the corridors that make a loop, and nobody gets past it on foot, not even the ghost. It won’t hurt you, but don’t get caught between them.'))) : null, close(S.G.turn === 1 ? 'Go in' : 'Back to the house')]
    : which === 'pick' ? pickSheet()
    : which === 'note' ? noteSheet()
    : which === 'rules' ? [h('h2', null, 'How to play'), h('div', { class: 'rules' },
      p(`You’re one person in two pieces, tied together by a tether ${R.TETHER} squares long. You share ${R.ACTIONS} actions a turn, in any order. Everything costs 1 action, plus any matches or ectoplasm it needs. Talk all you like.`), p(b('Tapping. '), 'Tap a square or a door to walk there. Tap a thing to see what it does. You can mark any square for the other player, for free. When you’re beside something you can use, like a door, its button appears.'),
      p(b('The body '), 'uses doors and lifts ordinary objects. It sees haunted rooms, and things in the walls that the soul can’t, but not the ghost until it’s too late.'), p(b('The soul '), `drifts through walls and sees the ghost. Inside a wall it’s safe, but only sees ${R.INWALL} squares.`),
      p(b('Seeing. '), `You see ${R.SIGHT} steps ahead, as you’d walk it. Your view is in full colour, your other half’s is paler, and grey is only remembered.`), p(b('The ghost '), 'wakes at the end of turn 2. After each of your turns it rolls a die (its six faces are in the corner of the board) and walks that far towards the body, or the soul if only the soul is within reach. If it catches either of you, you lose 1 nerve and it goes home to the crypt.'),
      p(b('Matches. '), `You can hold ${R.HOLD}, and the kitchen stove gives 1 per action. A fire costs 2 and blocks the way for the ghost’s next turn. You can only have one, and a scorched square won’t light again for ${R.SCORCH} turns. To exorcise a room, stand at its door with 3 matches while the ghost is inside. That sends it back to the crypt. It also clears a haunted room.`),
      p(b('Ectoplasm. '), `You can hold ${R.TANK}. The soul skims 1 off the ghost, once a turn, from within ${R.SKIM} squares of it. For ${R.PULL}, pull the body to you. For ${R.BACK}, fly back to it.`),
      p(b('Rattling. '), `The soul can go inside furniture, or a picture or vase in a corridor, where the ghost can’t touch it. From in there, ${R.RATTLE} ectoplasm rattles it. The ghost goes for the noise if it’s nearer than the body. If they’re level, it goes for the body. The noise ends when the ghost reaches it, or after ${R.LURE} of its turns.`),
      p(b('Carrying. '), 'Picking up and putting down cost 1 action each. Everything you carry gets in your way somehow, and you’re told how before you pick it up.'),
  p(b('The crypt '), 'is long, with a coffin and an urn at the far end. Rattle those and the ghost goes in deep enough for you to slip past.'),
      p(b('The golem '), `lives in houses with a long loop of corridors. It goes round it ${R.TRUDGE} squares a turn, after the ghost, and arrows show where it’s going. Neither the body nor the ghost can get past it, and it turns round if something’s in its way.`),
      p(b('Haunted rooms '), 'are full of haze that only the body can see, so warn the soul. When either of you walks into one, it wakes. Half the time the ghost starts its next turn in there, and only the soul can see it forming. Finishing a ritual haunts 2 more rooms.')), close('Got it')]
    : [h('h2', null, S.local ? 'Practice' : 'House ' + S.room), btn('How to play', () => sheet('rules')), btn('Playtest notes', () => sheet('note')), btn('Sound: ' + (Sound.on ? 'on' : 'off'), () => { Sound.on = !Sound.on; store.set('sound', Sound.on); Sound.play('die'); sheet('menu'); }), btn('Give up and start a new house', () => restart(false)), S.local ? null : btn('New house, swapping roles', () => restart(true)), btn(S.local ? 'Go to the start page' : 'Leave this game', leave), close('Back to the house')]));
  if (!d.open) d.showModal(); d.scrollTop = 0; const f = d.querySelector('.go'); if (f && which === 'rites') f.focus({ preventScroll: true });
}

/* ---------- The end ---------- */
function ending(g) {
  const won = g.over === 'won', d = $('fin'), e = g.end || {}, room = e.room ? ` in the ${e.room.toLowerCase()}` : '', all = [...g.rituals, ...(g.last ? [g.last] : [])], close = () => d.close(), pic = (n, c) => h('img', { src: `img/${n}.webp`, alt: '', class: c });
  d.className = won ? 'won' : 'lost'; d.setAttribute('aria-label', won ? 'You won' : 'You lost');
  d.replaceChildren(h('div', { class: 'scene' }, h('div', { class: 'sky' }), pic('ghost', 'eg'), h('div', { class: 'ray' }), pic('body', 'eb'), pic('soul', 'es'), pic('body', 'ew'), h('div', { class: 'flash' })),
    h('div', { class: 'last' }, h('h2', null, won ? 'Whole again' : 'The house keeps you'),
      h('p', null, won ? `Body and soul walk out together, on turn ${g.turn}. The ghost caught you ${g.caught === 1 ? 'once' : g.caught === 2 ? 'twice' : g.caught + ' times'}.`.replace('caught you 0 times', 'never caught you') : `It caught the ${e.who || g.hit || 'body'}${room} on turn ${g.turn}, and your nerve is gone.`),
      h('ul', null, all.map(r => { const c = R.card(g, r, S.view); return h('li', { class: r.done ? 'did' : '' }, h('img', { src: `img/i-${c.icons[0]}.webp`, alt: '' }), h('span', null, c.name), h('b', null, r.done ? 'Done' : c.count)); })),
      btn('Play again', () => { close(); restart(false); }, 'go'), h('div', { class: 'two' }, S.local ? null : btn('Swap roles', () => { close(); restart(true); }), btn('See the house', () => { close(); B.map(true); }), S.local ? btn('Add a note', () => { close(); sheet('note'); }) : null), btn('Back to the menu', leave)));
  if ($('dlg').open) $('dlg').close(); if (!d.open) d.showModal(); d.scrollTop = 0; Sound.play(won ? 'won' : 'snuff'); if (!won) setTimeout(() => { if (d.open) Sound.play('lost'); }, 1500);
}

/* ---------- Starting up ---------- */
function enter(code) { if (!/^[A-Z]{4}$/.test(code)) return paint(); work(async () => { if ((await db.ref(ROOT + code + '/made').get()).exists()) return watch(code); store.set('room', ''); history.replaceState(null, '', location.pathname); S.err = 'There’s no house called ' + code + '.'; }); }
$('dlg').addEventListener('click', e => { if (e.target === $('dlg')) $('dlg').close(); });
window.game = { S, ending, jot, send, tap, paint, solo };      // for the tests
if (online) {
  db.ref('.info/connected').on('value', s => { S.online = !!s.val(); if (S.online && S.room && S.seat >= 0) here(); if (S.room) paint(); });
  firebase.auth().onAuthStateChanged(u => { if (!u || S.uid === u.uid) return; S.uid = u.uid; const code = (location.hash.slice(1) || (S.local ? '' : store.get('room', ''))).toUpperCase(); enter(code); sendNotes(); });
  firebase.auth().signInAnonymously().catch(e => { console.error(e); S.err = 'Couldn’t reach the game server. You can still practise on this phone.'; paint(); });
}
addEventListener('hashchange', () => { const c = location.hash.slice(1).toUpperCase(); if (c && c !== S.room && S.uid) enter(c); });
if (!location.hash && !store.get('room', '')) paint(); else if (!online) paint(); setTimeout(() => { if (!S.uid && !S.local) paint(); }, 5000);
})();
