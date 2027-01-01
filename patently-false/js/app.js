// Patently False on phones: rooms, syncing and screens. Rules live in rules.js, practice opponents in bots.js.
//
// Firebase Realtime Database, under patently/:
//   rooms/CODE/meta          { made, by }
//   rooms/CODE/game          { rev, json }  the shared game G. Whoever acts writes it; the rules only accept the next rev.
//   rooms/CODE/players/UID   { name, joinedAt, online, left, key, doubt }  doubt: joining a challenge. key says which round it's for.
//   played/CARD              when a card was last revealed, so new games pick fresh ones
//   log/ID                   { json }  each round's claims and result, without names, for tuning
//   notes/ID                 playtest notes
//
// G: { phase: lobby|claim|join|place|reveal|end, hostId, each, rounds, round, cards, ci, order, turn, claims: [{w,s,by}], challenger, doubters, start, delta, scores, done: [[card, year]], tally, out, names }
(function () {
const R = window.Patent, D = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(window.PATENTS), c => c.charCodeAt(0)))), CARD = {};
[...D.deck, ...D.practice].forEach(c => { CARD[c.n] = c; });
const ROOT = 'patently/', $ = id => document.getElementById(id), app = $('app'), dlg = $('dlg');
const net = typeof firebase !== 'undefined' && !!window.FIREBASE_CONFIG;
let db = null; if (net) { firebase.initializeApp(window.FIREBASE_CONFIG); db = firebase.database(); }
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('patently.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('patently.' + k, JSON.stringify(v)); } catch {} },
};
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const k in props || {}) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c);
  return e;
}

/* ---------- State ---------- */
const S = { uid: null, ready: !net, online: true, room: '', local: false, G: null, rev: 0, P: {}, played: {}, nick: store.get('name', ''), codeIn: '', busy: false, w: null, s: null, start: null, notice: '' };
let listeners = [], stage = '';
const roomRef = p => db.ref(ROOT + 'rooms/' + S.room + (p ? '/' + p : ''));
const cleanName = v => String(v || '').trim().slice(0, 14);
const nameOf = id => (S.P[id] && S.P[id].name) || (S.G && S.G.names && S.G.names[id]) || 'Someone';
const people = () => Object.keys(S.P).filter(id => !S.P[id].left).sort((a, b) => (S.P[a].joinedAt || 0) - (S.P[b].joinedAt || 0));
const joined = () => !!S.P[S.uid] && !S.P[S.uid].left;
const isHost = () => !!S.G && S.G.hostId === S.uid;
const here = id => !!S.P[id] && !S.P[id].left && !(S.G.out || {})[id];
const active = () => S.G.order.filter(here);
const claim = () => S.G.claims[S.G.claims.length - 1] || null;
const key = () => S.G.gid + '.' + S.G.ci;
const decided = id => !!S.P[id] && S.P[id].key === key();
const undecided = () => active().filter(id => id !== claim().by && id !== S.G.challenger && !decided(id));
const list = ids => { const n = ids.map(id => id === S.uid ? 'you' : nameOf(id)); return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; };
const count = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const signed = n => n > 0 ? '+' + n : n < 0 ? '−' + -n : '0';
const years = w => R.WINDOWS[w] === 1 ? 'the exact year' : R.WINDOWS[w] + ' years';
const span = (start, w) => R.WINDOWS[w] === 1 ? String(start) : start + ' to ' + (start + R.WINDOWS[w] - 1);

let toastTimer;
function toast(t) { let e = $('toast'); if (!e) document.body.append(e = h('div', { id: 'toast', role: 'status' })); e.textContent = t; clearTimeout(toastTimer); toastTimer = setTimeout(() => e.remove(), 5000); }
function fail(e) {
  console.error(e);
  toast(/permission/i.test(e && (e.code || '') + e.message) ? 'The database refused that. If this is the first game, the Firebase rules may need updating.' : 'That didn\'t save. Check your connection and try again.');
  paint();
}
// Two phones can try to move the game on at once. The rules accept one, and the other can be ignored (quiet).
function writeGame(patch, quiet) {
  const G = JSON.parse(JSON.stringify(Object.assign({}, S.G, patch)));
  if (S.local) { S.G = G; S.rev++; setTimeout(paint, 0); return Promise.resolve(); }
  return roomRef('game').set({ rev: S.rev + 1, json: JSON.stringify(G) }).catch(quiet ? () => {} : fail);
}
function savePlayer(id, patch) {
  const p = Object.assign({ name: cleanName(S.nick), joinedAt: Date.now(), online: true }, S.P[id] || {}, patch);
  if (S.local) { S.P[id] = p; setTimeout(paint, 0); return; }
  return roomRef('players/' + id).set(p).catch(fail);
}

/* ---------- Rooms ---------- */
function on(ref, fn) { const cb = s => fn(s.val()); ref.on('value', cb, () => { S.notice = 'Lost touch with the room. Reload the page to try again.'; paint(); }); listeners.push(() => ref.off('value', cb)); }
function watch(code) {
  listeners.forEach(f => f()); listeners = [];
  S.room = code; store.set('room', code); history.replaceState(null, '', '#' + code);
  on(roomRef('game'), v => { S.G = v ? JSON.parse(v.json) : null; S.rev = v ? v.rev : 0; paint(); });
  on(roomRef('players'), v => { S.P = v || {}; paint(); });
  on(db.ref('.info/connected'), v => {
    S.online = !!v;
    if (v) { const r = roomRef('players/' + S.uid + '/online'); r.onDisconnect().set(false); if (joined()) r.set(true); }
    paint();
  });
}
function leave() {
  if (!S.local && joined()) roomRef('players/' + S.uid).update({ left: true, online: false });
  listeners.forEach(f => f()); listeners = []; clearTimeout(botTimer);
  if (S.local) { S.uid = S.realUid; S.local = false; } else store.set('room', '');
  Object.assign(S, { room: '', G: null, P: {}, rev: 0, codeIn: '' });
  try { history.replaceState(null, '', location.pathname); } catch {}
  if (dlg.open) dlg.close(); paint();
}
function noName() { S.nick = cleanName(S.nick); if (S.nick) { store.set('name', S.nick); return false; } toast('Add your name first.'); return true; }
async function hostRoom() {
  if (S.busy || noName()) return;
  S.busy = true; paint();
  try {
    let code; do code = Array.from({ length: 4 }, () => 'BCDFGHJKLMNPQRSTVWXZ'[Math.random() * 20 | 0]).join(''); while ((await db.ref(ROOT + 'rooms/' + code + '/meta').get()).exists());
    await db.ref(ROOT + 'rooms/' + code + '/meta').set({ made: Date.now(), by: S.uid });
    S.room = code; S.P = {}; S.rev = 0; S.G = { v: 1, hostId: S.uid, phase: 'lobby', each: store.get('each', 3), games: 0 };
    await roomRef('players/' + S.uid).set({ name: S.nick, joinedAt: Date.now(), online: true });
    await roomRef('game').set({ rev: 1, json: JSON.stringify(S.G) });
    watch(code);
  } catch (e) { S.room = ''; S.G = null; fail(e); }
  S.busy = false; paint();
}
async function joinRoom(code) {
  code = String(code || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (S.busy || noName()) return;
  if (code.length !== 4) return toast('Room codes have 4 letters.');
  S.busy = true; paint();
  try {
    if (!(await db.ref(ROOT + 'rooms/' + code + '/meta').get()).exists()) toast('There\'s no room called ' + code + '.');
    else {
      const ref = db.ref(ROOT + 'rooms/' + code + '/players/' + S.uid), mine = (await ref.get()).val();
      await ref.set(Object.assign({ joinedAt: Date.now() }, mine || {}, { name: S.nick, left: null, online: true }));
      watch(code);
    }
  } catch (e) { fail(e); }
  S.busy = false; paint();
}

/* ---------- Play. Every action takes the player it's for, because practice opponents use them too. ---------- */
const SPARE = 6;           // extra cards, in case a round has to be scrapped
async function start() {
  const order = people().slice(0, R.MAX); if (order.length < R.MIN) return toast('You need at least 2 players.');
  const pool = S.local ? D.practice : D.deck, rounds = S.local ? pool.length : Math.min(pool.length, order.length * S.G.each);
  let played = {}; if (!S.local) try { played = (await db.ref(ROOT + 'played').get()).val() || {}; } catch {}
  const cards = S.local ? pool.map(c => c.n) : R.deal(pool, rounds + SPARE, played);
  const first = (S.G.games || 0) % order.length, turn = order.slice(first).concat(order.slice(0, first));
  const zero = () => Object.fromEntries(turn.map(id => [id, 0])), names = Object.fromEntries(turn.map(id => [id, nameOf(id)]));
  writeGame({ phase: 'claim', gid: 'g' + Date.now().toString(36), games: (S.G.games || 0) + 1, order: turn, rounds, round: 1, cards, ci: 0, turn: turn[0], claims: [], scores: zero(), tally: {}, done: [], out: null, names, challenger: null, doubters: null, delta: null, start: null });
}
// Round r starts with the next player along. Anyone who joined late comes in at 0.
function deal(round, ci) {
  const G = S.G, late = people().filter(id => !G.order.includes(id)).slice(0, R.MAX - G.order.length), order = G.order.concat(late);
  const scores = Object.assign({}, G.scores), names = Object.assign({}, G.names); late.forEach(id => { scores[id] = 0; }); order.forEach(id => { if (S.P[id]) names[id] = S.P[id].name; });
  if (order.filter(here).length < R.MIN) return writeGame({ phase: 'end' });
  const want = order[ci % order.length], turn = here(want) ? want : R.after(order, want, here);
  writeGame({ phase: 'claim', round, ci, order, scores, names, turn, claims: [], challenger: null, doubters: null, delta: null, start: null });
}
function next() { const G = S.G; if (G.phase !== 'reveal') return; if (G.round >= G.rounds || G.ci + 1 >= G.cards.length) writeGame({ phase: 'end' }); else deal(G.round + 1, G.ci + 1); }
function makeClaim(id, w, s) {
  const G = S.G; if (G.phase !== 'claim' || G.turn !== id || !R.legal(claim(), w, s)) return;
  writeGame({ claims: G.claims.concat({ w, s, by: id }), turn: R.after(G.order, id, here) });
}
function challenge(id) {
  const G = S.G; if (G.phase !== 'claim' || G.turn !== id || !claim()) return;
  const others = active().some(x => x !== id && x !== claim().by);
  writeGame(others ? { phase: 'join', challenger: id } : { phase: 'place', challenger: id, doubters: [id] });
}
const join = (id, doubt) => { if (S.G.phase === 'join' && !decided(id)) savePlayer(id, { key: key(), doubt }); };
// Once everyone has chosen, the first phone to notice records it. The challenger's goes first.
let closing;
function maybeClose() {
  const G = S.G; if (!G || G.phase !== 'join' || !(S.local || joined()) || undecided().length) return;
  clearTimeout(closing);
  closing = setTimeout(() => {
    if (!S.G || S.G.phase !== 'join' || undecided().length) return;
    writeGame({ phase: 'place', doubters: [S.G.challenger].concat(active().filter(id => id !== S.G.challenger && id !== claim().by && S.P[id].doubt)) }, true);
  }, S.local || G.challenger === S.uid ? 250 : 1500);
}
function place(id, start) {
  const G = S.G, c = claim(); if (G.phase !== 'place' || c.by !== id) return;
  const card = CARD[G.cards[G.ci]], upheld = R.inside(start, c.w, card.y), delta = R.settle(c, G.doubters, upheld), scores = Object.assign({}, G.scores), tally = JSON.parse(JSON.stringify(G.tally || {}));
  for (const x in delta) scores[x] = (scores[x] || 0) + delta[x];
  const mark = (x, a, b, win) => { const t = tally[x] = tally[x] || { c: 0, cw: 0, d: 0, dw: 0 }; t[a]++; if (win) t[b]++; };
  mark(id, 'c', 'cw', upheld); G.doubters.forEach(x => mark(x, 'd', 'dw', !upheld));
  writeGame({ phase: 'reveal', start, delta, scores, tally, done: G.done.concat([[card.n, card.y]]) }).then(() => {
    if (S.local) return;
    db.ref(ROOT + 'played/' + card.n).set(Date.now()).catch(() => {});
    db.ref(ROOT + 'log/r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)).set({ at: Date.now(), json: JSON.stringify({ card: card.n, players: active().length, claims: G.claims.map(x => [R.WINDOWS[x.w], x.s, G.order.indexOf(x.by)]), doubters: G.doubters.length, start, upheld, gid: G.gid }) }).catch(() => {});
  });
}
// Carry on without someone whose phone has gone. If it's their claim, scrap the round and use a fresh patent.
function without(id) {
  const G = S.G, out = Object.assign({}, G.out, { [id]: true }), still = x => here(x) && x !== id, left = G.order.filter(still);
  if (left.length < R.MIN) return writeGame({ out, phase: 'end' });
  const c = claim();
  if (c && c.by === id && G.phase !== 'reveal') {
    const ci = G.ci + 1; if (ci >= G.cards.length) return writeGame({ out, phase: 'end' });
    const want = G.order[ci % G.order.length];
    return writeGame({ out, phase: 'claim', ci, turn: still(want) ? want : R.after(G.order, want, still), claims: [], challenger: null, doubters: null });
  }
  writeGame(Object.assign({ out }, G.phase === 'claim' && G.turn === id ? { turn: R.after(G.order, id, still) } : {}));
}

/* ---------- Practice: you against two simple opponents, on this phone only ---------- */
let botTimer, botKey = '', minds = {};
function practice() {
  S.realUid = S.uid; S.local = true; S.uid = 'me'; S.rev = 0; minds = {}; botKey = '';
  S.P = { me: { name: cleanName(S.nick) || 'You', joinedAt: 1 }, hugo: { name: 'Hugo', joinedAt: 2 }, mabel: { name: 'Mabel', joinedAt: 3 } };
  S.G = { v: 1, hostId: 'me', phase: 'lobby', each: 1, games: 0 }; start();
}
function botsAct() {
  const G = S.G; if (!S.local || !G) return;
  const k = [S.rev, G.phase, Object.keys(S.P).filter(decided2).join()].join(); if (k === botKey) return; botKey = k; clearTimeout(botTimer);
  const mind = id => minds[id + G.ci] = minds[id + G.ci] || Bots.mind(CARD[G.cards[G.ci]].y), c = claim0(), bot = id => id === 'hugo' || id === 'mabel';
  const go = (ms, f) => { botTimer = setTimeout(() => { if (S.local && S.G) f(); }, window.FAST ? 5 : ms); };
  if (G.phase === 'claim' && bot(G.turn)) go(1700, () => { const b = Bots.turn(mind(G.turn), c); b ? makeClaim(G.turn, b.w, b.s) : challenge(G.turn); });
  else if (G.phase === 'join') { const id = undecided().find(bot); if (id) go(900, () => join(id, Bots.doubt(mind(id), c))); }
  else if (G.phase === 'place' && bot(c.by)) go(1800, () => place(c.by, Bots.place(mind(c.by), c.w)));
}
const decided2 = id => S.G.phase === 'join' && decided(id), claim0 = () => S.G.claims ? claim() : null;

/* ---------- Pieces ---------- */
const nameField = () => [h('label', { for: 'nick', text: 'Your name' }), h('input', { id: 'nick', maxlength: 14, autocomplete: 'nickname', value: S.nick, oninput: e => { S.nick = e.target.value; } })];
const btn = (t, fn, c, off) => h('button', { type: 'button', class: 'btn ' + (c || ''), onclick: fn, disabled: off, text: t });
const rules = () => h('ol', null,
  h('li', { text: 'Everyone sees a real US patent and one line from it. When was it granted?' }),
  h('li', { text: 'In turn, claim how closely you can date it, and for what stake: “within 50 years, for 2”.' }),
  h('li', { text: 'The next player must beat that claim or say “Prove it!”. To beat it, raise the stake, or narrow the window. When you narrow, the stake can drop by 1 at most.' }),
  h('li', { text: 'Once a claim is challenged, everyone else secretly chooses whether to doubt it too.' }),
  h('li', { text: 'The claimant then places their window of years. Right, and every doubter pays them the stake. Wrong, and they pay every doubter.' }),
  h('li', { text: 'Everyone starts at 0, and you can go below it. Most points after the last round wins.' }));
const sheet = (card, q) => h('section', { class: 'card' }, h('h1', { text: card.t }), h('blockquote', { text: '“' + card.q + '”' }), q && h('p', { class: 'ask', text: 'When was this US patent granted?' }));
const trail = () => S.G.claims.length > 1 && h('ol', { class: 'trail', 'aria-label': 'Claims so far' }, S.G.claims.slice(0, -1).map(c => h('li', { text: nameOf(c.by) + ': ' + (R.WINDOWS[c.w] === 1 ? '1 year' : R.WINDOWS[c.w] + ' years') + ' for ' + c.s })));
const said = c => h('p', { class: 'claim' }, h('span', { text: c.by === S.uid ? 'You claim ' : nameOf(c.by) + ' claims ' }), h('b', { text: years(c.w) }), ' for a stake of ', h('b', { text: c.s }));
const known = () => S.G.done.length > 0 && h('section', { class: 'known' }, h('h2', { text: 'Granted so far' }), h('ol', null, S.G.done.slice().sort((a, b) => a[1] - b[1]).map(([n, y]) => h('li', null, h('b', { text: y }), h('span', { text: CARD[n].t })))));
const table = deltas => h('table', { class: 'scores' }, h('tbody', null, S.G.order.slice().sort((a, b) => S.G.scores[b] - S.G.scores[a]).map(id => h('tr', { class: !here(id) && 'gone' }, h('th', { scope: 'row', text: id === S.uid ? 'You' : nameOf(id) }), deltas && h('td', { text: id in S.G.delta ? signed(S.G.delta[id]) : '–' }), h('td', null, h('b', { text: signed(S.G.scores[id]) }))))));
const gone = ids => !S.local && ids.filter(id => id && id !== S.uid && S.P[id] && S.P[id].online === false).map(id => h('button', { type: 'button', class: 'link', onclick: () => without(id), text: nameOf(id) + ' has dropped out. Carry on without them' }));
const wait = t => h('p', { class: 'wait', text: t });

// A strip of years with the claimed window on it, zoomed to fit the window and the true date
function strip(start, w, year, who) {
  const len = R.WINDOWS[w], lo0 = Math.min(start, year), hi0 = Math.max(start + len - 1, year), pad = Math.max(6, (hi0 - lo0) * 0.18), lo = lo0 - pad, hi = hi0 + pad, W = 340, x = y => 14 + (y - lo) / (hi - lo) * (W - 28);
  const step = [1, 2, 5, 10, 20, 50].find(s => (hi - lo) / s <= 6.5) || 100, NS = 'http://www.w3.org/2000/svg', el = (t, a, txt) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; return e; };
  const ok = R.inside(start, w, year), svg = el('svg', { viewBox: '0 0 340 112', class: 'strip', role: 'img', 'aria-label': who + ' chose ' + span(start, w) + '. The patent was granted in ' + year + '.' });
  const a = x(start - 0.5), b = x(start + len - 0.5), bw = Math.max(5, b - a), lx = Math.max(40, Math.min(W - 40, a + bw / 2)), yx = Math.max(26, Math.min(W - 26, x(year)));
  svg.append(el('rect', { x: a, y: 50, width: bw, height: 24, class: 'win' }), el('path', { d: 'M8 74H332', class: 'axis' }));
  for (let y = Math.ceil(lo / step) * step; y <= hi; y += step) { const px = x(y); if (px < 16 || px > W - 16) continue; svg.append(el('path', { d: 'M' + px + ' 74v7', class: 'axis' }), el('text', { x: px, y: 97, 'text-anchor': 'middle' }, y)); }
  svg.append(el('path', { d: 'M' + x(year) + ' 32V74', class: 'true' }), el('text', { x: yx, y: 25, 'text-anchor': 'middle', class: 'yr' }, year));
  return svg;
}

/* ---------- Screens ---------- */
function vHome() {
  const invited = (location.hash.slice(1).match(/^[A-Za-z]{4}$/) || [''])[0].toUpperCase();
  if (invited && !S.codeIn) S.codeIn = invited;
  return [h('section', { class: 'title' }, h('h1', { text: 'Patently False' }), h('p', { text: 'Real patents, some world-changing, some absurd. How closely can you date them, and who’s bluffing?' })),
    net && h('section', { class: 'box' }, invited && h('h2', { text: 'Join room ' + invited }), nameField(),
      h('form', { class: 'duo', onsubmit: e => { e.preventDefault(); joinRoom(S.codeIn); } }, h('div', null, h('label', { for: 'code', text: 'Room code' }), h('input', { id: 'code', maxlength: 4, autocomplete: 'off', autocapitalize: 'characters', value: S.codeIn, oninput: e => { S.codeIn = e.target.value; } })), h('button', { class: 'btn', disabled: S.busy, text: 'Join' })),
      !invited && btn('Start a new room', hostRoom, 'ghost', S.busy)),
    h('section', { class: 'box' }, h('h2', { text: 'Practise on your own' }), h('p', { text: 'Four rounds against two simple opponents. The practice patents are never used in real games.' }), btn('Practise', practice, net ? 'ghost' : '')),
    h('section', { class: 'box' }, h('h2', { text: 'How to play' }), rules())];
}
async function share(e) {
  const url = location.origin + location.pathname + '#' + S.room, b = e.currentTarget;
  try { if (navigator.share) await navigator.share({ title: 'Patently False', text: 'Play Patently False with me. Room ' + S.room, url }); else { await navigator.clipboard.writeText(url); b.textContent = 'Link copied'; } } catch (x) { if (x.name !== 'AbortError') b.textContent = url; }
}
const joinBox = t => h('section', { class: 'box' }, h('p', { text: t }), nameField(), btn('Join', () => joinRoom(S.room), 'gap'));
function vLobby() {
  const G = S.G, n = people().length, rounds = Math.min(D.deck.length, Math.min(n, R.MAX) * G.each);
  return [h('section', { class: 'box' }, h('h2', { text: 'Room code' }), h('p', { class: 'roomcode', text: S.room }), btn('Share the link', share, 'ghost'),
      h('h2', { class: 'gap', text: 'Players' }), h('ul', { class: 'names' }, people().map(id => h('li', { class: S.P[id].online === false && 'away' }, nameOf(id), id === G.hostId && ' (host)', S.P[id].online === false && ' (away)')))),
    !joined() ? joinBox('Add your name to play.') : h('section', { class: 'box' },
      isHost() ? [h('h2', { id: 'eachL', text: 'Turns to start, each' }), h('div', { class: 'pick five', role: 'group', 'aria-labelledby': 'eachL' }, [1, 2, 3, 4, 5].map(v => h('button', { type: 'button', 'aria-pressed': String(G.each === v), 'data-each': v, onclick: () => { store.set('each', v); writeGame({ each: v }); }, text: v })))] : h('p', { text: 'Waiting for ' + nameOf(G.hostId) + ' to start.' }),
      h('p', { 'data-role': 'rounds', text: n < 2 ? 'You need at least 2 players.' : count(rounds, 'round') + ' with ' + count(Math.min(n, R.MAX), 'player') + '. The host can end it sooner.' }),
      n > R.MAX && h('p', { text: 'Only the first ' + R.MAX + ' people to join will play.' }),
      isHost() && btn('Start the game', start, '', n < 2)),
    h('section', { class: 'box' }, h('h2', { text: 'How to play' }), rules())];
}
function vRound() {
  const G = S.G, me = S.uid, c = claim(), card = CARD[G.cards[G.ci]], playing = G.order.includes(me) && here(me);
  let extra = null;
  if (!joined()) extra = joinBox('A game is under way. Add your name to come in next round.');
  else if (!playing) extra = h('section', { class: 'box' }, h('p', { text: G.order.includes(me) ? 'They carried on without you.' : 'You’ll come in next round.' }), G.order.includes(me) && btn('Rejoin', () => writeGame({ out: Object.assign({}, G.out, { [me]: null }) })));
  const mid = playing ? { claim: vClaim, join: vJoin, place: vPlace, reveal: vReveal }[G.phase]() : G.phase === 'reveal' ? vReveal() : [c && said(c), wait(G.phase === 'claim' ? nameOf(G.turn) + '’s turn' : G.phase === 'join' ? nameOf(G.challenger) + ' says “Prove it!”' : nameOf(c.by) + ' is placing their window')];
  return [sheet(card, G.phase !== 'reveal'), mid, extra, known()];
}
function vClaim() {
  const G = S.G, c = claim(), mine = G.turn === S.uid;
  if (!mine) return [c ? said(c) : null, trail(), wait(c ? nameOf(G.turn) + ' must beat that or challenge it' : nameOf(G.turn) + ' makes the first claim'), gone([G.turn, c && c.by])];
  const low = S.w == null ? 0 : R.minStake(c, S.w), must = c && !R.canOutbid(c);
  const pickW = w => { S.w = w; S.s = R.minStake(c, w); paint(); };
  return [c ? said(c) : h('p', { class: 'claim', text: 'You make the first claim' }), trail(),
    must ? h('p', { class: 'note', text: 'Nobody can beat that, so you have to challenge it.' }) : [
      h('h2', { class: 'lab', id: 'wl', text: 'I can date it to within… (years)' }),
      h('div', { class: 'pick', role: 'group', 'aria-labelledby': 'wl' }, R.WINDOWS.map((n, w) => h('button', { type: 'button', 'data-w': n, disabled: !R.minStake(c, w), 'aria-pressed': String(S.w === w), onclick: () => pickW(w), text: n }))),
      h('h2', { class: 'lab', id: 'sl', text: S.w == null ? 'Stake' : low > 1 ? 'Stake (' + low + (low < R.STAKES ? ' or more' : '') + ' at this window)' : 'Stake' }),
      h('div', { class: 'pick', role: 'group', 'aria-labelledby': 'sl' }, [1, 2, 3, 4, 5].map(s => h('button', { type: 'button', 'data-s': s, disabled: !low || s < low, 'aria-pressed': String(S.s === s), onclick: () => { S.s = s; paint(); }, text: s })))],
    h('div', { class: c && !must ? 'acts two' : 'acts' }, c && btn('Prove it!', () => challenge(S.uid), 'red'), !must && btn('File claim', () => makeClaim(S.uid, S.w, S.s), '', S.w == null))];
}
function vJoin() {
  const G = S.G, c = claim(), me = S.uid, free = me !== c.by && me !== G.challenger && !decided(me), left = undecided();
  const shout = h('p', { class: 'shout', text: (G.challenger === me ? 'You say' : nameOf(G.challenger) + ' says') + ' “Prove it!”' });
  if (!free) return [said(c), shout, wait((me === c.by || me === G.challenger ? '' : S.P[me].doubt ? 'You doubt it. ' : 'You’re staying out. ') + 'Waiting for ' + list(left) + ' to choose'), gone([c.by].concat(left))];
  return [said(c), shout, h('h2', { class: 'big', text: 'Do you doubt ' + nameOf(c.by) + ' too?' }), h('p', { class: 'note', text: 'Gain ' + c.s + ' if the claim is wrong. Lose ' + c.s + ' if it’s right.' }),
    h('div', { class: 'acts two' }, btn('Stay out', () => join(me, false), 'ghost'), btn('I doubt it', () => join(me, true), 'redfill')), h('p', { class: 'small', text: 'Choices stay secret until everyone has decided.' })];
}
function vPlace() {
  const G = S.G, c = claim(), n = R.WINDOWS[c.w], ds = h('p', { class: 'note', text: list(G.doubters).replace(/^you/, 'You') + (G.doubters.length > 1 || G.doubters[0] === S.uid ? ' doubt' : ' doubts') + ' it.' });
  if (c.by !== S.uid) return [said(c), ds, wait(nameOf(c.by) + ' is choosing ' + (n === 1 ? 'a year' : 'which ' + n + ' years')), gone([c.by])];
  const max = R.LAST - n + 1, set = v => { S.start = Math.max(R.FIRST, Math.min(max, v)); paint(); };
  if (S.start == null) S.start = Math.round(1908 - n / 2);
  const nudge = (d, t) => h('button', { type: 'button', 'data-d': d, 'aria-label': (d < 0 ? 'Earlier' : 'Later') + ' by ' + count(Math.abs(d), 'year'), onclick: () => set(S.start + d), text: t });
  return [said(c), ds, h('h2', { class: 'big', text: n === 1 ? 'Which year was it?' : 'Which ' + n + ' years?' }), h('p', { class: 'span', id: 'span', 'aria-live': 'polite', text: span(S.start, c.w) }),
    h('input', { type: 'range', id: 'slide', 'aria-label': n === 1 ? 'Year' : 'First year of your window', min: R.FIRST, max, value: S.start, style: '--n:' + n / (R.LAST - R.FIRST + 1), oninput: e => { S.start = +e.target.value; $('span').textContent = span(S.start, c.w); } }),
    h('div', { class: 'ends' }, h('span', { text: R.FIRST }), h('span', { text: R.LAST })),
    h('div', { class: 'pick four' }, nudge(-10, '−10'), nudge(-1, '−1'), nudge(1, '+1'), nudge(10, '+10')), h('div', { class: 'acts' }, btn('That’s my answer', () => place(S.uid, S.start)))];
}
function vReveal() {
  const G = S.G, c = claim(), card = CARD[G.cards[G.ci]], ok = R.inside(G.start, c.w, card.y), last = G.round >= G.rounds, who = c.by === S.uid ? 'You' : nameOf(c.by);
  return [h('div', { class: 'stampbox' }, h('div', { class: 'stamp ' + (ok ? 'ok' : 'no') }, h('b', { text: ok ? 'Claim upheld' : 'Patently false' }), h('span', { text: 'Granted ' + card.y }))),
    h('p', { class: 'note', text: who + ' said ' + span(G.start, c.w) + '. ' + (G.doubters.length === 1 ? (G.doubters[0] === S.uid ? 'You' : nameOf(G.doubters[0])) + ' doubted it.' : list(G.doubters).replace(/^you/, 'You') + ' doubted it.') }),
    strip(G.start, c.w, card.y, who), table(true),
    h('p', { class: 'small' }, h('a', { href: 'https://patents.google.com/patent/US' + card.n + '/en', target: '_blank', rel: 'noopener', text: 'Read US patent ' + Number(card.n.replace(/[A-Z]\d?$/, '')).toLocaleString('en-AU') })),
    joined() && h('div', { class: 'acts' }, btn(last ? 'See the final scores' : 'Next patent', next))];
}
function vEnd() {
  const G = S.G, top = Math.max(...Object.values(G.scores)), w = G.order.filter(id => G.scores[id] === top), you = w.includes(S.uid);
  const title = w.length === G.order.length ? 'It’s a draw' : w.length === 1 ? (you ? 'You win!' : nameOf(w[0]) + ' wins!') : list(you ? [S.uid].concat(w.filter(x => x !== S.uid)) : w).replace(/^you/, 'You') + ' tie';
  const t = id => (G.tally || {})[id] || { c: 0, cw: 0, d: 0, dw: 0 }, of = (a, b) => b ? a + ' of ' + b : '–';
  return [h('section', { class: 'title' }, h('h1', { text: title })), table(false),
    h('section', { class: 'box' }, h('h2', { text: 'Who knew what they were talking about' }), h('table', { class: 'scores stats' }, h('thead', null, h('tr', null, h('td'), h('th', { scope: 'col', text: 'Claims upheld' }), h('th', { scope: 'col', text: 'Doubts right' }))), h('tbody', null, G.order.map(id => h('tr', null, h('th', { scope: 'row', text: id === S.uid ? 'You' : nameOf(id) }), h('td', { text: of(t(id).cw, t(id).c) }), h('td', { text: of(t(id).dw, t(id).d) })))))),
    S.local ? h('div', { class: 'acts' }, btn('Done', leave)) : !joined() ? joinBox('Add your name to play the next one.') : isHost() ? h('div', { class: 'acts' }, btn('Play again', start, '', people().length < 2), btn('Back to the lobby', () => writeGame({ phase: 'lobby' }), 'ghost')) : h('p', { class: 'wait', text: 'Waiting for ' + nameOf(G.hostId) + ' to start another.' }),
    known()];
}

/* ---------- Painting ---------- */
let spoken = '';
function paint() {
  const G = S.G, live = G && G.phase !== 'lobby' && G.phase !== 'end';
  const now = [S.room, S.local, G && G.gid, G && G.phase, G && G.ci, live && G.claims.length].join();      // anything half-chosen belongs to one moment
  if (now !== stage) { const old = stage.split(','), nu = now.split(','); stage = now; S.w = S.s = S.start = null; if (old[3] !== nu[3] || old[4] !== nu[4]) scrollTo(0, 0); }
  $('status').textContent = S.room && !S.online ? 'Reconnecting…' : live ? 'Round ' + G.round + ' of ' + G.rounds + (S.uid in G.scores ? ' · You: ' + signed(G.scores[S.uid]) : '') : '';
  document.body.className = live ? 'live' : '';
  const view = !S.ready || (S.room && !G) ? [wait(S.notice || 'Connecting…')] : !G ? vHome() : G.phase === 'lobby' ? (S.local ? [] : vLobby()) : G.phase === 'end' ? vEnd() : vRound();
  const f = document.activeElement, k = f && app.contains(f) ? (f.id ? '#' + f.id : ['w', 's', 'd', 'each'].filter(a => f.dataset[a]).map(a => '[data-' + a + '="' + f.dataset[a] + '"]')[0]) : '', at = f && f.type !== 'range' ? f.selectionStart : null;
  app.replaceChildren(...view.flat(4).filter(Boolean));
  if (k && !dlg.open) { const e = app.querySelector(k); if (e) { e.focus({ preventScroll: true }); if (at != null && e.setSelectionRange) e.setSelectionRange(at, at); } }
  const line = live && [...app.querySelectorAll('.claim,.shout,.stamp,.wait')].map(e => e.textContent).join('. '); if (line && line !== spoken) $('live').textContent = spoken = line;
  maybeClose(); botsAct(); awake(!!live);
}
// Keep the screen on during a game, so waiting for someone doesn't lock your phone
let lock = null;
async function awake(want) {
  if (!navigator.wakeLock || document.visibilityState !== 'visible') return;
  if (want && !lock) { lock = 'asking'; try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { lock = null; } }
  else if (!want && lock && lock.release) { lock.release(); lock = null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.G) awake(!/lobby|end/.test(S.G.phase)); });

/* ---------- Menu, with playtest notes for Claude ---------- */
$('menuBtn').onclick = () => {
  const G = S.G, live = G && G.phase !== 'lobby' && G.phase !== 'end', note = h('textarea', { id: 'note', maxlength: 1000, rows: 3 }), shut = f => () => { f(); dlg.close(); };
  const save = () => { const text = note.value.trim(); if (!text) return; if (!net || !(S.realUid || S.uid)) return toast('Notes need a connection first.');
    db.ref(ROOT + 'notes/n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)).set({ text, name: cleanName(S.nick), at: Date.now(), room: S.room || null, gid: G && G.gid || null }).then(() => { note.value = ''; toast('Note saved.'); }, fail); };
  dlg.replaceChildren(...[h('h2', { text: 'How to play' }), rules(), S.room && h('p', { text: 'Room ' + S.room }),
    live && isHost() && G.round < G.rounds && btn('Make this the last round', shut(() => writeGame({ rounds: G.round })), 'ghost'),
    live && isHost() && btn('Go to the final scores now', () => { if (S.local || G.phase === 'reveal' || confirm('End now? This round won’t count.')) { writeGame({ phase: 'end' }); dlg.close(); } }, 'ghost'),
    S.room && G && joined() && !isHost() && btn('Take over as host', shut(() => writeGame({ hostId: S.uid })), 'ghost'),
    S.local ? btn('Stop practising', leave, 'ghost') : S.room && btn('Leave the room', () => { if (confirm('Leave this room? You can come back with the code ' + S.room + '.')) leave(); }, 'ghost'),
    net && [h('h2', { class: 'gap' }, h('label', { for: 'note', text: 'Note for Claude' })), h('p', { class: 'small left', text: 'Anything broken, unfair or fun. Notes are public, so leave personal details out.' }), note, btn('Save note', save, 'ghost gap'), h('p', { class: 'gap' }, h('a', { href: '/', text: 'Games cupboard' }))],
    btn('Close', () => dlg.close(), 'gap')].flat().filter(Boolean));
  dlg.showModal();
};

/* ---------- Boot ---------- */
paint();
if (net) firebase.auth().onAuthStateChanged(async u => {
  if (!u) return firebase.auth().signInAnonymously().catch(() => { S.notice = 'Couldn\'t connect. Check your internet and reload.'; paint(); });
  if (S.uid) return;
  S.uid = u.uid;
  const back = (location.hash.slice(1).match(/^[A-Za-z]{4}$/) || [''])[0].toUpperCase() || store.get('room', '');
  if (back) try { const mine = (await db.ref(ROOT + 'rooms/' + back + '/players/' + S.uid).get()).val(); if (mine && !mine.left) { S.P = { [S.uid]: mine }; watch(back); } } catch {}
  S.ready = true; paint();
});
window.addEventListener('hashchange', () => { if (!S.room && !S.local) paint(); });
})();
