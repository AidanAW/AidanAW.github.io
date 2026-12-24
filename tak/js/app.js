// Tak on two phones: rooms, syncing and screens. The rules live in engine.js, the tips in tips.js.
//
// Firebase Realtime Database, under tak/rooms/CODE/:
//   made            when the room was opened
//   players/0, 1    { uid, name, online, tips }   0 opened the room
//   game            { rev, json }                 the shared game G. Every change goes through act(), one at a time.
// G holds the list of moves, not the board. Each phone replays it, so both check every move against the rules.
(function () {
const T = window.Tak, $ = id => document.getElementById(id), ROOT = 'tak/rooms/';
const online = !!(window.firebase && window.FIREBASE_CONFIG);
let db = null;
if (online) { firebase.initializeApp(window.FIREBASE_CONFIG); db = firebase.database(); }
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('tak.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('tak.' + k, JSON.stringify(v)); } catch {} },
};
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const k in props || {}) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'style') e.style.cssText = v;
    else if (k === 'svg') e.innerHTML = v;                 // only ever our own drawings
    else if (k === 'value' || k === 'checked') e[k] = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}

/* ---------- State ---------- */
const S = { uid: null, room: '', local: false, seat: -1, G: null, rev: 0, players: {}, online: true, busy: false, err: '', codeIn: '',
  nick: store.get('name', ''), tips: store.get('tips', true), confirm: store.get('confirm', true), sound: store.get('sound', true),
  cfg: Object.assign({ size: 5, clock: '', side: 'r', komi: 0 }, store.get('cfg', {})),
  view: null, kind: 'F', ghost: null, sel: null, look: null, show: [], ask: '', setup: false };
const CLOCKS = [['', 'None'], ['5+5', '5+5'], ['10+10', '10+10'], ['20+15', '20+15']];
let gap = 0, off = [];
const now = () => Date.now() + gap;      // the server's clock, so both phones agree on the time
const ref = p => db.ref(ROOT + S.room + (p ? '/' + p : ''));
const clean = v => String(v || '').trim().slice(0, 14);
const link = () => location.origin + location.pathname + '#' + S.room;
const cache = { key: null, P: null };
function pos(G, upTo) {
  const list = upTo == null ? G.moves : G.moves.slice(0, upTo), key = G.size + ':' + list.join(' ');
  if (cache[key]) return cache[key];
  const names = Object.keys(cache); if (names.length > 400) names.forEach(k => delete cache[k]);
  const prev = G.size + ':' + list.slice(0, -1).join(' ');
  return (cache[key] = list.length && cache[prev] ? T.play(cache[prev], list[list.length - 1]) : T.replay(G.size, list));
}
const ended = G => G.end || T.withKomi(pos(G).over, G.komi);
const colourOf = (G, seat) => (G.white === seat ? 'w' : 'b');
const seatOf = (G, c) => (G.white === 0) === (c === 'w') ? 0 : 1;
const mine = () => (S.local ? pos(S.G).turn : S.seat < 0 ? null : colourOf(S.G, S.seat));
const nameOf = c => S.local ? (c === 'w' ? 'White' : 'Black') : (S.players[seatOf(S.G, c)] || {}).name || (c === 'w' ? 'White' : 'Black');
const myTurn = () => S.G && !ended(S.G) && (S.local || (S.online && S.seat >= 0 && S.players[1])) && pos(S.G).turn === mine();
const rest = () => { S.ghost = S.sel = S.look = null; S.show = []; S.ask = ''; };

/* ---------- Changing the game ---------- */
function newGame(cfg, old) {
  const [m, inc] = cfg.clock ? cfg.clock.split('+').map(Number) : [];
  const white = old ? 1 - old.white : cfg.side === 'w' ? 0 : cfg.side === 'b' ? 1 : Math.random() * 2 | 0;
  return { v: 1, gid: Date.now().toString(36) + (Math.random() * 1e4 | 0), size: cfg.size, komi: cfg.komi, clock: cfg.clock ? { base: m * 60000, inc: inc * 1000 } : null,
    t: cfg.clock ? { w: m * 60000, b: m * 60000, last: 0 } : null, white, moves: [], end: null, offer: null, score: old ? old.score : [0, 0] };
}
// fn gets a copy of the latest game and returns the changed game, or nothing to leave it alone.
function act(fn) {
  const gid = S.G && S.G.gid, run = G => (G.gid === gid ? fn(G) : null);
  if (S.local) { const G = run(JSON.parse(JSON.stringify(S.G))); if (G) { got(G, S.rev + 1); store.set('local', G); } return; }
  ref('game').transaction(cur => { if (!cur) return cur; const G = run(JSON.parse(cur.json)); return G ? { rev: cur.rev + 1, json: JSON.stringify(G) } : undefined; })
    .catch(e => { console.error(e); toast('That didn\'t save. Check your connection and try again.'); });
}
function finish(G, end) {
  if (end) G.end = end;
  const o = ended(G), add = c => { G.score[seatOf(G, c)] += 1; };
  if (o.win) add(o.win); else G.score = G.score.map(x => x + .5);
  G.offer = null; return G;
}
const timeLeft = (G, c, at) => G.t[c] - (G.moves.length >= 2 && !ended(G) && pos(G).turn === c ? at - G.t.last : 0);
function send(mv) {
  const ply = S.G.moves.length, str = T.write(mv, pos(S.G)); rest(); S.kind = 'F'; S.view = null;
  act(G => {
    if (G.moves.length !== ply || ended(G)) return null;
    const c = pos(G).turn, t = now();
    if (G.clock) {
      const left = timeLeft(G, c, t);
      if (left <= 0) return finish(G, { win: T.other(c), how: 'time' });
      if (ply >= 2) G.t[c] = left + G.clock.inc;
      G.t.last = t;
    }
    if (G.offer && !(G.offer.type === 'draw' && G.offer.by === seatOf(G, c))) G.offer = null;
    G.moves.push(str);
    return pos(G).over ? finish(G) : G;
  });
  paint();
}
const resign = () => { const c = mine(); S.ask = ''; act(G => (ended(G) ? null : finish(G, { win: T.other(c), how: 'resign' }))); };
function undo(G, by) {      // back to just before that player's last move
  const c = colourOf(G, by), k = pos(G).turn === c ? 2 : 1;
  if (G.moves.length < k || ended(G)) return null;
  G.moves.splice(-k); G.offer = null; if (G.clock) G.t.last = now(); return G;
}
function offer(type, cfg) {
  S.ask = ''; S.setup = false;
  if (S.local) return act(G => type === 'draw' ? finish(G, { win: null, how: 'agreed' }) : type === 'again' ? newGame(cfg, G) : (G.moves.length && !ended(G) ? (G.moves.pop(), G.clock && (G.t.last = now()), G) : null));
  act(G => { if ((type === 'again') !== !!ended(G)) return null; G.offer = { type, by: S.seat, cfg: cfg || null }; return G; }); paint();
}
function answer(yes) {
  act(G => {
    const o = G.offer; if (!o || o.by === S.seat) return null;
    if (!yes) { G.offer = null; return G; }
    if (o.type === 'draw') return ended(G) ? null : finish(G, { win: null, how: 'agreed' });
    if (o.type === 'back') return undo(G, o.by);
    return ended(G) ? newGame(o.cfg, G) : null;
  });
}
const cancelOffer = () => act(G => (G.offer && G.offer.by === S.seat ? (G.offer = null, G) : null));
const cfgOf = G => ({ size: G.size, clock: G.clock ? G.clock.base / 60000 + '+' + G.clock.inc / 1000 : '', side: 'r', komi: G.komi });

// A game has arrived, from the other phone or our own.
function got(G, rev) {
  const old = S.G; let P;
  try { P = pos(G); } catch (e) { S.err = 'This game has a move that breaks the rules, so it can\'t be shown.'; return paint(); }
  const fresh = !old || old.gid !== G.gid, moved = !fresh && G.moves.length > old.moves.length;
  S.G = G; S.rev = rev;
  if (fresh || G.moves.length !== old.moves.length) { rest(); S.view = null; S.kind = 'F'; S.setup = false; }
  if (moved) { anim = G.gid + G.moves.length; knock(); $('live').textContent = words(G, G.moves.length); if (navigator.vibrate && !S.local && P.turn === mine()) try { navigator.vibrate(30); } catch {} }
  const o = G.offer; if (o && !S.local && o.by !== S.seat && (!old || !old.offer)) knock();
  paint();
}

/* ---------- Rooms ---------- */
function on(r, fn) { const cb = s => fn(s.val()); r.on('value', cb, e => { console.error(e); S.err = 'Lost touch with the room. Reload to try again.'; paint(); }); off.push(() => r.off('value', cb)); }
function unwatch() { off.forEach(f => f()); off = []; }
function reset() { unwatch(); Object.assign(S, { room: '', local: false, seat: -1, G: null, rev: 0, players: {}, view: null, setup: false, err: '' }); rest(); }
function watch(code) {
  reset(); S.room = code; store.set('room', code); history.replaceState(null, '', '#' + code);
  on(ref('players'), v => {
    const had = S.seat, two = !!S.players[1];
    S.players = Object.assign({}, v); S.seat = [0, 1].find(i => S.players[i] && S.players[i].uid === S.uid) ?? -1;
    if (S.seat >= 0 && had !== S.seat) here();
    if (had >= 0 && S.seat < 0) toast('Your seat was taken over on another phone.');
    if (had >= 0 && !two && S.players[1]) knock();
    paint();
  });
  on(ref('game'), v => { if (v) got(JSON.parse(v.json), v.rev); });
}
function here() { const r = ref('players/' + S.seat + '/online'); r.onDisconnect().set(false); r.set(true).catch(() => {}); }
const seatDoc = () => ({ uid: S.uid, name: clean(S.nick), online: true, tips: S.tips });
function named() { S.nick = clean(S.nick); if (S.nick) { store.set('name', S.nick); return true; } S.err = 'Add your name first.'; paint(); const i = $('nick'); if (i) i.focus(); return false; }
async function busy(fn) { if (S.busy) return; S.busy = true; S.err = ''; paint(); try { await fn(); } catch (e) { console.error(e); S.err = /permission/i.test(e.message) ? 'The game server said no. The Firebase rules for Tak may not be pasted in yet.' : 'That didn\'t work. Check your connection and try again.'; } S.busy = false; paint(); }
function open() {
  if (!named()) return; store.set('cfg', S.cfg);
  busy(async () => {
    let code; do code = Array.from({ length: 4 }, () => 'BCDFGHJKLMNPQRSTVWXZ'[Math.random() * 20 | 0]).join(''); while ((await db.ref(ROOT + code + '/made').get()).exists());
    await db.ref(ROOT + code).set({ made: Date.now(), players: { 0: seatDoc() }, game: { rev: 1, json: JSON.stringify(newGame(S.cfg)) } });
    watch(code);
  });
}
function find() {
  const code = S.codeIn.toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 4) { S.err = 'Room codes have 4 letters.'; return paint(); }
  busy(async () => { if ((await db.ref(ROOT + code + '/made').get()).exists()) watch(code); else S.err = 'There\'s no game called ' + code + '.'; });
}
const sit = i => named() && busy(async () => { await ref('players/' + i).set(seatDoc()); });
function leave() { if (S.seat >= 0 && !S.local) { const r = ref('players/' + S.seat + '/online'); r.onDisconnect().cancel(); r.set(false).catch(() => {}); } reset(); store.set('room', ''); store.set('local', null); history.replaceState(null, '', location.pathname); $('dlg').close(); paint(); }
function solo() { store.set('cfg', S.cfg); reset(); S.local = true; S.G = newGame(S.cfg); store.set('local', S.G); paint(); }

/* ---------- Tapping the board ---------- */
// S.sel = { from, carry, dir, drops }: a stack picked up, then the path so far.
const near = (list, want) => {      // the legal way of dropping stones closest to the one asked for
  let best = null, low = 1e9;
  for (const d of list) { let k = 0; d.forEach((x, i) => { k += Math.abs(x - want[i]) * (1000 - i); }); if (k < low) { low = k; best = d; } }
  return best;
};
const ways = (dir, len, carry) => T.movesFrom(pos(S.G), S.sel.from).filter(m => m.dir === dir && m.drops.length === len && (!carry || sum(m.drops) === carry)).map(m => m.drops);
const sum = a => a.reduce((x, y) => x + y, 0);
const pathOf = s => { const out = []; let at = s.from; (s.drops || []).forEach(() => { at = T.step(at, s.dir, S.G.size); out.push(at); }); return out; };
const lastOf = s => { const p = pathOf(s); return p[p.length - 1]; };
function preview() {
  if (S.ghost != null) return { kind: 'place', t: pos(S.G).ply < 2 ? 'F' : S.kind, at: S.ghost };
  if (S.sel && S.sel.dir) return { kind: 'move', from: S.sel.from, dir: S.sel.dir, drops: S.sel.drops };
  return null;
}
function further() {      // squares the stack in hand can go to next: { square: drops }
  const s = S.sel, out = {};
  if (!s) return out;
  if (!s.dir) { for (const dir of '<>+-') { const d = near(ways(dir, 1), [s.carry]); if (d) out[T.step(s.from, dir, S.G.size)] = { dir, drops: d }; } return out; }
  const n = s.drops.length, d = near(ways(s.dir, n + 1, sum(s.drops)), [...s.drops.slice(0, -1), 1, s.drops[n - 1] - 1]);
  if (d) out[T.step(lastOf(s), s.dir, S.G.size)] = { dir: s.dir, drops: d };
  return out;
}
function setCarry(k) {
  const s = S.sel; S.show = [];
  if (!s.dir) s.carry = k;
  else { const n = s.drops.length, d = near(ways(s.dir, n, k), [...s.drops.slice(0, -1), s.drops[n - 1] + k - sum(s.drops)]); if (d) { s.drops = d; s.carry = k; } }
  paint();
}
const canCarry = k => k >= 1 && k <= Math.min(pos(S.G).cells[S.sel.from].s.length, S.G.size) && (!S.sel.dir || ways(S.sel.dir, S.sel.drops.length, k).length > 0);
function confirm() { const mv = preview(); if (mv && myTurn()) send(mv); }
function tap(i) {
  if (S.view != null) { S.view = null; rest(); return paint(); }
  const P = pos(S.G), cell = P.cells[i], s = S.sel; S.show = []; S.ask = '';
  if (!myTurn()) { S.look = cell.s && S.look !== i ? i : null; return paint(); }
  if (s) {
    const go = further()[i], path = pathOf(s), k = path.indexOf(i);
    if (go) { Object.assign(s, go, { carry: sum(go.drops) }); if (!S.confirm && s.carry === 1) return confirm(); return paint(); }
    if (i === s.from) { if (s.dir) S.sel = { from: s.from, carry: s.carry }; else S.sel = null; return paint(); }
    if (k >= 0 && k === path.length - 1) return confirm();
    if (k >= 0) {
      const all = ways(s.dir, path.length, s.carry), max = Math.max(...all.map(d => d[k])), want = s.drops[k] >= max ? 1 : s.drops[k] + 1;
      const ask = s.drops.slice(); ask[ask.length - 1] += ask[k] - want; ask[k] = want;
      s.drops = near(all.filter(d => d[k] === want), ask); return paint();
    }
    S.sel = null;
  }
  S.look = null;
  if (!cell.s) { if (S.ghost === i) return confirm(); S.ghost = i; if (!S.confirm) return confirm(); return paint(); }
  S.ghost = null;
  if (P.ply >= 2 && T.topOf(cell) === P.turn) { S.sel = { from: i, carry: Math.min(cell.s.length, P.size) }; return paint(); }
  S.look = i; paint();
}
function pickKind(k) { S.kind = k; S.sel = null; S.show = []; paint(); }

/* ---------- Drawing ---------- */
const FILL = { w: '#f7f4ec', b: '#3c3a38' }, EDGE = { w: '#6d6558', b: '#141312' }, SIDE = { w: '#d3cab8', b: '#23211f' };
// A stack seen from slightly in front: thin slabs for the stones underneath, then the top stone.
function stackSvg(cell) {
  const s = cell.s, n = s.length - 1, top = s[n], flat = cell.t === 'F', face = 44, th = 8;
  const st = c => 'fill="' + FILL[c] + '" stroke="' + EDGE[c] + '" stroke-width="1.8"';
  const slabs = flat || n ? (flat ? n : n - 1) : 0, lh = slabs ? Math.min(9, 34 / slabs) : 0;
  let out = '', y = 50 + (slabs * lh + face + th) / 2, mid = 50;
  if (flat || n) {
    for (let i = 0; i < slabs; i++) { y -= lh; out += '<rect x="19" y="' + y + '" width="62" height="' + lh + '" rx="1.5" fill="' + FILL[s[i]] + '" stroke="' + EDGE[s[i]] + '" stroke-width="1.2"/>'; }
    const c = flat ? top : s[n - 1]; y -= face + th; mid = y + face / 2;
    out += '<rect x="19" y="' + y + '" width="62" height="' + (face + th) + '" rx="6" fill="' + SIDE[c] + '" stroke="' + EDGE[c] + '" stroke-width="1.8"/><rect x="19" y="' + y + '" width="62" height="' + face + '" rx="6" ' + st(c) + '/>';
  }
  const k = n ? .82 : 1.05;
  if (cell.t === 'S') out += '<g transform="translate(50 ' + mid + ') rotate(-45) scale(' + k + ')"><rect x="-37" y="-10" width="74" height="22" rx="4" fill="' + SIDE[top] + '" stroke="' + EDGE[top] + '" stroke-width="1.8"/><rect x="-37" y="-10" width="74" height="15" rx="4" ' + st(top) + '/></g>';
  if (cell.t === 'C') out += '<g transform="translate(50 ' + mid + ') scale(' + k + ')"><circle r="29" cy="3" fill="' + SIDE[top] + '" stroke="' + EDGE[top] + '" stroke-width="1.8"/><circle r="27" cy="-1" ' + st(top) + '/><circle r="14" cy="-1" fill="none" stroke="' + (top === 'w' ? '#a3977f' : '#8d8984') + '" stroke-width="3"/><circle r="4.500" cy="-1" fill="' + (top === 'w' ? '#a3977f' : '#8d8984') + '"/></g>';
  return '<svg viewBox="0 0 100 100" aria-hidden="true">' + out + '</svg>';
}
const piece = (c, t) => stackSvg({ s: c, t });
const ICON = {
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>', bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900c.6.5 1 1.200 1 2.100h5c0-.9.4-1.600 1-2.100A6 6 0 0 0 12 3z"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
  first: '<path d="M18 6l-7 6 7 6M7 6v12"/>', prev: '<path d="M15 6l-7 6 7 6"/>', next: '<path d="M9 6l7 6-7 6"/>', end: '<path d="M6 6l7 6-7 6M17 6v12"/>', back: '<path d="M4 9h10a5 5 0 0 1 0 10H9M4 9l4-4M4 9l4 4"/>', flag: '<path d="M6 21V4M6 4c5-2 7 2 12 0v9c-5 2-7-2-12 0"/>', warn: '<path d="M12 4L2.500 20h19zM12 10v4M12 17v.1"/>', ok: '<path d="M4 13l5 5L20 7"/>',
};
const svg = k => '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[k] + '</svg>';
const icon = (k, label, fn, o) => h('button', Object.assign({ type: 'button', class: 'icon', 'aria-label': label, title: label, onclick: fn, svg: svg(k) }, o));
const btn = (label, fn, cls, o) => h('button', Object.assign({ type: 'button', class: 'btn ' + (cls || ''), onclick: fn }, o), label);
const seg = (label, list, val, fn) => h('div', null, h('span', { class: 'lab' }, label), h('div', { class: 'seg', role: 'group', 'aria-label': label }, list.map(([v, t]) => h('button', { type: 'button', 'aria-pressed': String(v === val), onclick: () => { fn(v); paint(); } }, t))));
let toastTimer; function toast(t) { document.querySelectorAll('.toast').forEach(e => e.remove()); const e = h('div', { class: 'toast', role: 'status' }, t); document.body.append(e); clearTimeout(toastTimer); toastTimer = setTimeout(() => e.remove(), 4000); }

let ac; function knock() {
  if (!S.sound) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
    const t = ac.currentTime, len = ac.sampleRate * .06, b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / len * 9);
    const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); n.buffer = b; f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 2.5; g.gain.value = 1.1; n.connect(f).connect(g).connect(ac.destination); n.start(t);
  } catch {}
}
const plural = (k, w) => k + ' ' + w + (k === 1 ? '' : 's');
function words(G, ply) {      // a move in plain English
  const P = pos(G, ply - 1), mv = T.parse(G.moves[ply - 1], G.size), who = nameOf(P.turn);
  if (mv.kind === 'place') return who + ' placed ' + (ply <= 2 ? 'a stone for ' + nameOf(T.other(P.turn)) : { F: 'a flat', S: 'a wall', C: 'a capstone' }[mv.t]) + ' on ' + T.name(mv.at, G.size) + '.';
  let at = mv.from; const stops = mv.drops.map(() => T.name(at = T.step(at, mv.dir, G.size), G.size)), what = mv.carry > 1 ? plural(mv.carry, 'stone') : { F: 'a flat', S: 'a wall', C: 'a capstone' }[P.cells[mv.from].t];
  return who + ' moved ' + what + ' from ' + T.name(mv.from, G.size) + ' to ' + stops.join(', then ') + (G.moves[ply - 1].endsWith('*') ? ', flattening a wall' : '') + '.';
}
function endWords(G) {
  const o = ended(G), w = o.win && nameOf(o.win), l = o.win && nameOf(T.other(o.win));
  if (o.how === 'road') return [w + ' wins', 'A road from edge to edge.'];
  if (o.how === 'flats') return [w ? w + ' wins on flats' : 'A draw on flats', nameOf('w') + ' ' + o.w + ', ' + nameOf('b') + ' ' + o.b + (o.komi ? ' (with ' + o.komi + ' bonus)' : '') + '.'];
  if (o.how === 'resign') return [w + ' wins', l + ' resigned.'];
  if (o.how === 'time') return [w + ' wins', l + ' ran out of time.'];
  return ['Draw', 'You both agreed.'];
}

let anim = '';
function board(G) {
  const live = S.view == null, ply = live ? G.moves.length : S.view, P = pos(G, ply), n = G.size, mv = live ? preview() : null, Q = mv ? safe(P, mv) : P;
  const el = h('div', { class: 'board', style: '--n:' + n, role: 'group', 'aria-label': 'Board' }), over = live && ended(G), last = ply ? T.parse(G.moves[ply - 1], n) : null;
  const lastSq = last ? TakTips.squares(P, last) : [], can = live && myTurn() ? further() : {}, path = S.sel ? pathOf(S.sel) : [], fresh = live && !mv && anim === G.gid + ply; if (fresh) anim = '';
  for (let y = n - 1; y >= 0; y--) for (let x = 0; x < n; x++) {
    const i = x + y * n, c = Q.cells[i], cls = ['sq']; let style = '', k = path.indexOf(i);
    if ((x + y) % 2 === 0) cls.push('d');
    if (over && over.how === 'road' && over.road.includes(i)) cls.push('road');
    else if (S.show.includes(i)) cls.push('show');
    else if (S.sel && S.sel.from === i || S.look === i || S.ghost === i) cls.push('sel');
    else if (k >= 0) cls.push('path');
    else if (lastSq.includes(i) && !mv) cls.push('last');
    if (i in can) { cls.push('can'); if (c.s) cls.push('full'); }
    if (S.ghost === i) cls.push('ghost');
    if (fresh && last.kind === 'place' && last.at === i) cls.push('new');
    if (fresh && last.kind === 'move' && i !== last.from && lastSq.includes(i)) { cls.push('in'); style = '--dx:' + (last.from % n - x) * 100 + '%;--dy:' + (y - Math.floor(last.from / n)) * 100 + '%'; }
    const desc = !c.s ? 'empty' : (T.topOf(c) === 'w' ? 'white ' : 'black ') + { F: 'flat', S: 'wall', C: 'capstone' }[c.t] + (c.s.length > 1 ? ' on a stack of ' + c.s.length : '');
    el.append(h('button', { type: 'button', class: cls.join(' '), style, 'data-sq': T.name(i, n), 'aria-label': T.name(i, n) + ', ' + desc + (i in can ? ', can move here' : ''), onclick: () => tap(i),
      svg: (c.s ? stackSvg(c) : '') + (x === 0 ? '<span class="co r">' + (y + 1) + '</span>' : '') + (y === 0 ? '<span class="co f">' + 'abcdefgh'[x] + '</span>' : '') + (k >= 0 && S.sel.carry > 1 ? '<span class="num drop">+' + S.sel.drops[k] + '</span>' : c.s.length > 1 ? '<span class="num">' + c.s.length + '</span>' : '') }));
  }
  return el;
}
const safe = (P, mv) => { try { return T.play(P, mv); } catch { return P; } };
const fmt = ms => { ms = Math.max(0, ms); const s = Math.ceil(ms / 1000); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function bar(G, c, cls) {
  const P = pos(G, S.view), seat = seatOf(G, c), p = S.players[seat] || {}, turn = !ended(G) && pos(G).turn === c;
  return h('div', { class: 'bar ' + cls + (turn ? ' turn' : ''), 'data-c': c },
    S.local ? null : h('span', { class: 'dot' + (p.online ? ' on' : ''), title: p.online ? 'Online' : 'Offline' }), h('span', { class: 'who' }, nameOf(c)), !S.local && p.tips ? h('span', { class: 'tag' }, 'tips on') : null,
    h('span', { class: 'stock' }, h('span', { class: 'score', title: 'Flats on top: the score if nobody makes a road' }, 'Score ', h('b', null, T.flats(P, c))),
      h('span', { title: 'Stones left', 'aria-label': P.left[c].f + ' stones left' }, h('i', { svg: piece(c, 'F'), style: 'display:flex' }), P.left[c].f), T.PIECES[G.size][1] ? h('span', { title: 'Capstones left', 'aria-label': P.left[c].c + ' capstones left' }, h('i', { svg: piece(c, 'C'), style: 'display:flex' }), P.left[c].c) : null),
    G.clock ? h('span', { class: 'clock', 'data-clock': c }, fmt(timeLeft(G, c, now()))) : null);
}
const pile = (s, held) => h('span', { class: 'pile', role: 'img', 'aria-label': 'Bottom to top: ' + [...s].map(c => (c === 'w' ? 'white' : 'black')).join(', ') }, [...s].map((c, i) => h('i', { class: c + (i >= s.length - (held || 0) ? ' held' : '') })));
const ask = (text, yes, fn, no, fnNo) => h('div', { class: 'ask' }, h('p', null, text), btn(no || 'No', fnNo || (() => { S.ask = ''; paint(); })), btn(yes, fn, 'go'));
function cfgText(c) { return c.size + '×' + c.size + ', ' + (c.clock ? c.clock + ' clock' : 'no clock') + (c.komi ? ', +' + c.komi + ' bonus' : ''); }
function setupForm() {
  const c = S.cfg;
  return [seg('Board size', [3, 4, 5, 6, 7, 8].map(n => [n, n + '×' + n]), c.size, v => { c.size = v; }),
    h('p', { class: 'hint' }, { 3: 'Tiny: over in a minute. No capstones.', 4: 'A good first game: quick, and no capstones.', 5: 'The usual size to learn on, with one capstone each.', 6: 'The tournament size. Longer and deeper.', 7: 'Big, with two capstones each.', 8: 'Huge, with two capstones each. Small squares on a phone.' }[c.size]),
    seg('Clock (minutes each + seconds per move)', CLOCKS, c.clock, v => { c.clock = v; }),
    seg('Bonus for the second player, if it comes down to flats', [[0, 'None'], [2, '+2']], c.komi, v => { c.komi = v; })];
}
function actPanel(G) {
  const P = pos(G), over = ended(G), me = mine(), o = G.offer, out = [];
  if (S.view != null) return [h('div', { class: 'ask' }, h('p', null, S.view ? 'Move ' + S.view + ': ' + words(G, S.view) : 'The empty board.'), btn('Back to now', () => { S.view = null; paint(); }, 'go'))];
  if (o && !S.local && S.seat >= 0) {
    const their = o.by !== S.seat, who = (S.players[o.by] || {}).name, text = { draw: ['offers a draw.', 'Draw offered.'], back: ['wants to take back a move.', 'Asked to take back your move.'], again: ['wants another game: ' + (o.cfg ? cfgText(o.cfg) : '') + '.', 'Asked for another game.'] }[o.type];
    out.push(their ? ask(who + ' ' + text[0], 'Accept', () => answer(true), 'Decline', () => answer(false)) : h('div', { class: 'ask' }, h('p', null, text[1]), btn('Cancel', cancelOffer)));
  }
  if (over) {
    const e = endWords(G), sc = S.local ? null : (S.players[0] || {}).name + ' ' + G.score[0] + ', ' + (S.players[1] || {}).name + ' ' + G.score[1];
    out.push(h('div', { class: 'done' }, h('div', null, h('h2', null, e[0]), h('p', null, e[1]), sc ? h('p', { class: 'hint' }, 'Games won: ' + sc) : null), S.seat < 0 && !S.local || o && !S.local ? null
      : S.setup ? [h('div', { style: 'text-align:left;display:grid;gap:14px' }, setupForm()), btn(S.local ? 'Start' : 'Ask to play this', () => { store.set('cfg', S.cfg); offer('again', { ...S.cfg }); }, 'go')]
      : h('div', { class: 'row' }, btn('Change settings', () => { S.cfg = Object.assign(cfgOf(G), { side: S.cfg.side }); S.setup = true; paint(); }), btn('Play again', () => offer('again', cfgOf(G)), 'go'))));
    return out;
  }
  if (S.ask) { out.push(S.ask === 'resign' ? ask('Resign this game?', 'Resign', resign) : S.ask === 'draw' ? ask(S.local ? 'Call it a draw?' : 'Offer a draw?', S.local ? 'Draw' : 'Offer', () => offer('draw')) : ask('Ask to take back your last move?', 'Ask', () => offer('back'))); return out; }
  if (S.look != null) { const c = P.cells[S.look]; out.push(h('div', { class: 'carry' }, h('span', null, T.name(S.look, G.size) + ': ' + plural(c.s.length, 'stone') + ', bottom to top'), pile(c.s))); }
  if (!myTurn()) {
    if (S.look == null) out.push(h('div', { class: 'quiet' }, S.seat < 0 && !S.local ? 'You\'re watching. ' + nameOf(P.turn) + ' to move.' : !S.online ? 'Reconnecting…' : 'Waiting for ' + nameOf(P.turn) + '…'));
  } else if (S.sel) {
    const s = S.sel, c = P.cells[s.from], max = Math.min(c.s.length, G.size);
    if (max > 1) out.push(h('div', { class: 'carry' }, 'Carry', btn('−', () => setCarry(s.carry - 1), '', { 'aria-label': 'Carry one fewer', disabled: !canCarry(s.carry - 1) }), h('b', null, s.carry), btn('+', () => setCarry(s.carry + 1), '', { 'aria-label': 'Carry one more', disabled: !canCarry(s.carry + 1) }), pile(c.s, s.carry)));
    out.push(s.dir ? ask('To ' + pathOf(s).map((q, k) => T.name(q, G.size) + (s.carry > 1 ? ' (' + s.drops[k] + ')' : '')).join(', '), 'Move', confirm, 'Cancel', () => { S.sel = null; paint(); }) : S.tips && max > 1 && Object.keys(further()).length ? null : h('div', { class: 'ask' }, h('p', null, Object.keys(further()).length ? 'Tap a marked square to move.' : 'This is boxed in and can\'t move.'), btn('Cancel', () => { S.sel = null; paint(); })));
  } else {
    if (P.ply < 2) { if (S.ghost == null) out.push(h('div', { class: 'quiet' }, 'Your turn: place one of ' + nameOf(T.other(P.turn)) + '\'s flats')); }
    else if (S.look == null) {
      const L = P.left[P.turn], opt = (k, t, sub, dis) => h('button', { type: 'button', 'aria-pressed': String(S.kind === k), disabled: dis, onclick: () => pickKind(k) }, h('i', { svg: piece(P.turn, k), style: 'display:flex' }), h('span', null, t, S.tips ? h('small', null, sub) : null));
      if (!L.f && S.kind !== 'C') S.kind = 'C';
      out.push(h('div', { class: 'pick', role: 'group', 'aria-label': 'Piece to place', style: T.PIECES[G.size][1] ? '' : 'grid-template-columns:1fr 1fr' }, opt('F', 'Flat', 'builds', !L.f), opt('S', 'Wall', 'blocks', !L.f), T.PIECES[G.size][1] ? opt('C', 'Cap', 'does both', !L.c) : null));
    }
    if (S.ghost != null) out.push(ask('Place ' + (P.ply < 2 ? nameOf(T.other(P.turn)) + '\'s flat' : { F: 'a flat', S: 'a wall', C: 'your capstone' }[S.kind]) + ' on ' + T.name(S.ghost, G.size) + '?', 'Place', confirm, 'Cancel', () => { S.ghost = null; paint(); }));
  }
  return out;
}
function tipBox(G) {
  if (!S.tips || S.view != null || ended(G) || S.ask || (!S.local && S.seat < 0)) return null;
  const P = pos(G), turn = myTurn(), me = turn ? P.turn : mine();
  const t = TakTips.tip(P, me, { them: nameOf(T.other(me)), kind: S.kind, move: turn ? preview() : null, stack: turn && S.sel ? S.sel.from : null, waiting: !turn, komi: G.komi });
  return h('div', { class: 'tip ' + t.tone }, h('i', { svg: svg(t.tone === 'warn' ? 'warn' : t.tone === 'good' ? 'ok' : 'bulb'), style: 'display:contents' }), h('p', null, t.text), t.show.length && !S.show.length ? btn('Show', () => { S.show = t.show; paint(); }) : null);
}
function side(G) {
  const n = G.moves.length, at = S.view ?? n, go = k => { rest(); k = Math.max(0, Math.min(n, k)); S.view = k === n ? null : k; paint(); };
  const list = h('div', { class: 'moves', 'aria-label': 'Moves' }, n ? G.moves.map((m, i) => [i % 2 ? null : h('span', null, i / 2 + 1 + '.'), h('button', { type: 'button', 'aria-current': String(at === i + 1), title: words(G, i + 1), onclick: () => go(i + 1) }, m)]) : h('span', null, 'No moves yet'));
  const can = !ended(G) && (S.local || S.seat >= 0), mineBack = S.local ? n > 0 : can && n >= (pos(G).turn === mine() ? 2 : 1);
  return h('div', { class: 'side' }, list, h('div', { class: 'tools' }, h('div', null, icon('first', 'First move', () => go(0), { disabled: !at }), icon('prev', 'Back one', () => go(at - 1), { disabled: !at }), icon('next', 'Forward one', () => go(at + 1), { disabled: at === n }), icon('end', 'Latest move', () => go(n), { disabled: at === n })),
    h('div', null, icon('back', 'Take back', () => { if (S.local) return offer('back'); rest(); S.view = null; S.ask = 'back'; paint(); }, { disabled: !mineBack || !!G.offer }), h('button', { type: 'button', class: 'icon half', 'aria-label': 'Offer a draw', title: 'Offer a draw', disabled: !can || n < 2 || !!G.offer, onclick: () => { rest(); S.view = null; S.ask = 'draw'; paint(); } }, '½'), icon('flag', 'Resign', () => { rest(); S.view = null; S.ask = 'resign'; paint(); }, { disabled: !can || n < 2 }))));
}
function gameScreen(G) {
  const me = S.local || S.seat < 0 ? 'w' : mine();      // your own bar is always the one under the board
  return [S.online || S.local ? null : h('div', { class: 'strip' }, 'Reconnecting…'), h('div', { class: 'game' }, bar(G, T.other(me), 'foe'), board(G), bar(G, me, 'you'), h('div', { class: 'act' }, actPanel(G), tipBox(G)), side(G))];
}
const nick = () => h('div', null, h('label', { for: 'nick' }, 'Your name'), h('input', { type: 'text', id: 'nick', maxlength: 14, autocomplete: 'given-name', value: S.nick, oninput: e => { S.nick = e.target.value; } }));
const err = () => (S.err ? h('p', { class: 'err', role: 'alert' }, S.err) : null);
function home() {
  return h('div', { class: 'home' },
    h('section', { class: 'card' }, h('h1', null, 'Play a friend'), online ? nick() : h('p', { class: 'hint' }, 'This is a preview, so it only plays on one phone. The online version has rooms for two.'), setupForm(), online ? seg('You play', [['w', 'White'], ['r', 'Random'], ['b', 'Black']], S.cfg.side, v => { S.cfg.side = v; }) : null, err(), online ? btn(S.busy ? 'Setting up…' : 'Start a game', open, 'go wide', { disabled: S.busy || !S.uid }) : null, btn(online ? 'Practise both sides on this phone' : 'Start a game', solo, online ? 'wide' : 'go wide')),
    online ? h('section', { class: 'card' }, h('div', null, h('label', { for: 'code' }, 'Got a code?'), h('div', { class: 'row' }, h('input', { type: 'text', id: 'code', maxlength: 4, autocapitalize: 'characters', autocomplete: 'off', placeholder: '4 letters', value: S.codeIn, oninput: e => { S.codeIn = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') find(); } }), btn('Join', find, '', { disabled: S.busy || !S.uid, style: 'flex:none' })))) : null,
    h('section', { class: 'card' }, h('h2', null, 'New to Tak?'), h('p', null, 'Build a road of your stones joining two opposite edges of the board, and stop your friend doing the same.'), btn('How to play', () => menu('rules'))),
    h('p', { class: 'credit' }, 'Tak was designed by James Ernest and Patrick Rothfuss. This is a private fan version for friends, not an official one.'));
}
function lobby() {
  const share = async () => { const d = { title: 'Tak', text: 'Play Tak with me', url: link() }; try { if (navigator.share) return await navigator.share(d); await navigator.clipboard.writeText(link()); toast('Link copied.'); } catch (e) { if (e.name !== 'AbortError') toast('Send them this: ' + link()); } };
  return h('div', { class: 'home' }, h('section', { class: 'card', style: 'text-align:center' }, h('h1', null, 'Invite your friend'), h('div', { class: 'code' }, S.room), h('p', null, 'Send the link, or tell them this code. The game starts when they join.'), btn('Send the link', share, 'go wide'), h('p', { class: 'hint' }, cfgText(cfgOf(S.G)) + '. You\'re ' + (colourOf(S.G, S.seat) === 'w' ? 'White and go first.' : 'Black and go second.')), err()), btn('Cancel this game', leave));
}
function door() {      // someone who isn't in this room yet
  const p = S.players, free = !p[1], away = [0, 1].filter(i => p[i] && !p[i].online);
  return h('div', { class: 'home' }, h('section', { class: 'card' }, h('h1', null, free ? 'Play ' + p[0].name : p[0].name + ' and ' + p[1].name + ' are playing'), h('p', null, cfgText(cfgOf(S.G)) + '.' + (free ? ' You\'re ' + (colourOf(S.G, 1) === 'w' ? 'White and go first.' : 'Black and go second.') : '')), nick(), err(),
    free ? btn(S.busy ? 'Joining…' : 'Join the game', () => sit(1), 'go wide', { disabled: S.busy }) : null, away.map(i => btn('I\'m ' + p[i].name + ', on a new phone', () => { S.nick = p[i].name; sit(i); }, 'wide', { disabled: S.busy })), free ? null : btn('Just watch', () => { S.watching = S.room; paint(); }, 'wide')), h('button', { type: 'button', class: 'link', onclick: leave }, 'Go to the start page'));
}
function paint() {
  const G = S.G, app = $('app'), old = app.querySelector('.moves'), scrolled = old ? old.scrollLeft : 0, f = document.activeElement, keep = f && (f.id || f.dataset.sq);
  const inGame = G && (S.local || S.players[1] && (S.seat >= 0 || S.watching === S.room)), where = !S.room && !S.local ? 'home' : !G || !S.local && !S.players[0] ? 'wait' : inGame ? 'game' : S.seat >= 0 ? 'lobby' : 'door';
  $('top').replaceChildren(h('button', { type: 'button', class: 'logo', onclick: () => menu(where === 'home' ? 'rules' : 'menu') }, 'Tak', inGame ? h('small', null, G.size + '×' + G.size + (S.local ? ' practice' : ' · ' + S.room)) : null),
    h('div', null, icon('bulb', S.tips ? 'Tips are on' : 'Tips are off', () => setTips(!S.tips), { class: 'icon' + (S.tips ? ' on' : ''), 'aria-pressed': String(S.tips) }), icon('menu', 'Menu', () => menu('menu'))));
  app.replaceChildren(...[where === 'home' ? home() : where === 'wait' ? h('p', { class: 'wait' }, S.err || 'Finding the game…') : where === 'game' ? gameScreen(G) : where === 'lobby' ? lobby() : door()].flat().filter(Boolean));
  const m = app.querySelector('.moves'); if (m) { const cur = m.querySelector('[aria-current=true]'); m.scrollLeft = scrolled; if (cur) m.scrollLeft = cur.offsetLeft - m.offsetLeft - m.clientWidth / 2; }
  if (keep) { const e = $(keep) || app.querySelector('[data-sq="' + keep + '"]'); if (e && e !== document.activeElement) e.focus({ preventScroll: true }); }
  document.title = inGame && !S.local && myTurn() ? '● Your turn · Tak' : 'Tak'; tick();
}
function setTips(v) { S.tips = v; store.set('tips', v); toast(v ? 'Tips on. Only you see them.' : 'Tips off.'); if (S.seat >= 0 && !S.local) ref('players/' + S.seat + '/tips').set(v).catch(() => {}); paint(); }

/* ---------- Clocks ---------- */
let claimed = '';
function tick() {
  const G = S.G; if (!G || !G.clock) return;
  const run = G.moves.length >= 2 && !ended(G) ? pos(G).turn : null, t = now();
  for (const el of document.querySelectorAll('[data-clock]')) { const c = el.dataset.clock, left = timeLeft(G, c, t); el.textContent = fmt(left); el.className = 'clock' + (run === c ? left < 20000 ? ' low' : ' run' : ''); }
  if (!run || !S.local && S.seat < 0) return;
  const left = timeLeft(G, run, t), key = G.gid + G.moves.length;
  if (left <= (run === mine() ? 0 : -1000) && claimed !== key) {      // either phone can call time, in case the other is asleep
    claimed = key; setTimeout(() => { if (claimed === key) claimed = ''; }, 3000);
    act(g => { if (ended(g) || !g.clock || g.moves.length < 2) return null; const c = pos(g).turn; return timeLeft(g, c, now()) <= 0 ? finish(g, { win: T.other(c), how: 'time' }) : null; });
  }
}
setInterval(tick, 200);

/* ---------- Menu and rules ---------- */
function menu(which) {
  const d = $('dlg'), head = t => h('header', null, h('h2', null, t), icon('close', 'Close', () => d.close()));
  const opt = (k, t, sub) => h('label', { class: 'opt' }, h('span', null, t, h('small', null, sub)), h('input', { type: 'checkbox', checked: S[k], onchange: e => { if (k === 'tips') return setTips(e.target.checked); S[k] = e.target.checked; store.set(k, S[k]); paint(); } }));
  const rule = (cell, ...t) => h('div', { class: 'rule' }, h('div', { svg: stackSvg(cell) }), h('p', null, t)), b = t => h('b', null, t);
  d.replaceChildren(h('div', { class: 'dlg' }, which === 'rules' ? [head('How to play'),
    h('p', null, b('To win: '), 'join two opposite edges of the board with an unbroken road of your stones. Roads can bend, but diagonals don\'t connect.'),
    h('p', null, b('First turn: '), 'each of you places one of the other player\'s flats.'), h('p', null, b('Every turn after that: '), 'place one stone on an empty square, or move a stack you control.'),
    rule({ s: 'w', t: 'F' }, b('Flat. '), 'Counts for roads and for score. Anything can move on top of it.'), rule({ s: 'w', t: 'S' }, b('Wall. '), 'A stone on its edge. Blocks roads and can\'t be covered, but doesn\'t count for a road or for score.'), rule({ s: 'w', t: 'C' }, b('Capstone. '), 'Counts for roads and can\'t be covered. Moving by itself, it can flatten a wall. Boards of 5×5 and up have them.'), rule({ s: 'bbw', t: 'F' }, b('Stack. '), 'Made by moving onto flats. Whoever\'s stone is on top controls it.'),
    h('h3', null, 'Moving a stack'), h('ul', null, h('li', null, 'Pick up as many stones as you like from the top, up to the width of the board (5 on a 5×5).'), h('li', null, 'Go in a straight line, leaving at least one stone on every square you cross. The bottom one is left first.'), h('li', null, 'Here: tap the stack, choose how many to carry, then tap along the path. Tap a square you\'ve passed to leave more there.')),
    h('h3', null, 'If nobody makes a road'), h('p', null, 'The game ends when the board is full or someone runs out of stones. The most flats showing on top wins.'), h('p', null, 'If one move finishes roads for both of you, the player who moved wins.'), S.G ? btn('Back to the game', () => d.close(), 'go') : btn('Got it', () => d.close(), 'go')]
    : [head('Menu'), opt('tips', 'Beginner tips', 'Explains moves and warns about roads. Your friend sees that tips are on.'), opt('confirm', 'Confirm each move', 'Look before you commit, to avoid slips.'), opt('sound', 'Sound', 'A knock when a stone lands.'), btn('How to play', () => menu('rules')), S.room || S.local ? btn('Leave this game', leave) : null, S.room ? h('p', { class: 'hint' }, 'You can come back to this game with the code ' + S.room + '.') : null]));
  if (!d.open) d.showModal(); d.scrollTop = 0;
}
$('dlg').addEventListener('click', e => { if (e.target === $('dlg')) $('dlg').close(); });

/* ---------- Start ---------- */
const codeIn = () => (/^#([A-Za-z]{4})$/.exec(location.hash) || [])[1];
function begin() {
  const code = (codeIn() || store.get('room', '') || '').toUpperCase(), was = store.get('local', null);
  if (code && online) return busy(async () => { if ((await db.ref(ROOT + code + '/made').get()).exists()) watch(code); else { store.set('room', ''); S.err = 'There\'s no game called ' + code + '.'; } });
  if (was) try { pos(was); reset(); S.local = true; S.G = was; } catch { store.set('local', null); }
  paint();
}
window.addEventListener('hashchange', () => { const c = codeIn(); if (c && c.toUpperCase() !== S.room && S.uid) begin(); });
if (online) {
  db.ref('.info/serverTimeOffset').on('value', s => { gap = s.val() || 0; });
  db.ref('.info/connected').on('value', s => { const was = S.online; S.online = !!s.val() || !S.uid; if (s.val() && S.seat >= 0) here(); if (was !== S.online) paint(); });
  firebase.auth().onAuthStateChanged(u => { if (!u) return; const first = !S.uid; S.uid = u.uid; if (first) begin(); });
  firebase.auth().signInAnonymously().catch(e => { console.error(e); S.err = 'Can\'t reach the game server. You can still practise on this phone.'; paint(); });
  paint();
} else begin();
})();
