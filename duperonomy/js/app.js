// Duperonomy on phones: rooms, syncing and screens. Rules live in rules.js.
//
// Firebase Realtime Database, under duperonomy/:
//   rooms/CODE/meta            { made, by }
//   rooms/CODE/game            { rev, json }   the shared game G, written by the host
//   rooms/CODE/players/UID     each player's own name, forged ending (lie), guess (vote) and favourite (fav)
//   played/POEMID              when a poem was last played (so new games pick fresh ones)
//   answers/ID, notes/ID       round log (no names) and playtest notes
(function () {
const H = window.Worse, POEMS = window.WORSE_VERSES, PBY = {};
POEMS.forEach(p => { PBY[p.id] = p; });
const ROOT = 'duperonomy/';
firebase.initializeApp(window.FIREBASE_CONFIG);
const db = firebase.database();

const $ = id => document.getElementById(id);
const app = $('app'), foot = $('foot'), statusEl = $('status');
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('duperonomy.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('duperonomy.' + k, JSON.stringify(v)); } catch {} },
};
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const k in props) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) { if (c == null || c === false) continue; e.append(c instanceof Node ? c : document.createTextNode(String(c))); }
  return e;
}

/* ---------- State ---------- */
const S = { uid: null, room: '', G: null, rev: 0, P: {}, played: {}, dict: null, ready: false, online: true,
  nick: store.get('name', ''), codeIn: '', draft: '', editing: false, lieMsg: '', oddOk: '', rounds: 5, rude: store.get('rude', true), confirm: null, toast: '', notice: '', busy: false };
let listeners = [], clockGap = 0;
const now = () => Date.now() + clockGap;      // the server's clock, so every phone shows the same countdown

const me = () => S.P[S.uid];
const joined = () => !!me() && !me().left;
const isHost = () => !!(S.G && S.G.hostId === S.uid);
const nameOf = id => (S.P[id] && S.P[id].name) || 'Someone';
const players = () => Object.keys(S.P).filter(id => !S.P[id].left).sort((a, b) => (S.P[a].joinedAt || 0) - (S.P[b].joinedAt || 0));
const poem = () => S.G && PBY[S.G.poemId];
const cleanName = v => String(v || '').trim().slice(0, 16);
const newCode = () => Array.from({ length: 4 }, () => 'BCDFGHJKLMNPQRSTVWXZ'[Math.random() * 20 | 0]).join('');
const link = () => location.origin + location.pathname + '#' + S.room;
const roomRef = p => db.ref(ROOT + 'rooms/' + S.room + (p ? '/' + p : ''));

function fail(e) { console.error(e); S.toast = 'Couldn\'t save that: ' + (e && e.message || e) + '. Check your connection and try again.'; paint(); }
function writeGame(patch) {
  const G = Object.assign({}, S.G, patch);
  S.G = G; S.rev++; paint();
  roomRef('game').set({ rev: S.rev, json: JSON.stringify(G) }).catch(fail);
}
function savePlayer(patch) {
  const doc = Object.assign({ name: cleanName(S.nick), joinedAt: Date.now(), online: true }, me() || {}, patch);
  S.P = Object.assign({}, S.P, { [S.uid]: doc }); paint();
  return roomRef('players/' + S.uid).set(doc).catch(fail);
}

/* ---------- Rooms ---------- */
function off() { listeners.forEach(f => f()); listeners = []; }
function on(ref, fn) { const cb = s => fn(s.val()); ref.on('value', cb, e => { S.notice = 'Lost touch with the room: ' + e.message; paint(); }); listeners.push(() => ref.off('value', cb)); }
function watch(code) {
  off();
  S.room = code; store.set('room', code); history.replaceState(null, '', '#' + code);
  on(roomRef('game'), v => {
    if (!v) { S.G = null; paint(); return; }
    if (v.rev < S.rev && S.G) return;
    S.rev = v.rev; const was = S.G && S.G.phase + S.G.round + S.G.gid;
    S.G = JSON.parse(v.json);
    if (was !== S.G.phase + S.G.round + S.G.gid) { S.editing = false; S.lieMsg = ''; S.oddOk = ''; if (S.G.phase !== 'write') S.draft = ''; }
    paint();
  });
  on(roomRef('players'), v => { S.P = v || {}; paint(); });
  on(db.ref('.info/connected'), v => {
    S.online = !!v;
    if (v && S.P[S.uid]) { const r = roomRef('players/' + S.uid + '/online'); r.onDisconnect().set(false); r.set(true); }
    paint();
  });
}
function leave() {
  if (S.room && me()) roomRef('players/' + S.uid).update({ left: true, online: false });
  off(); S.room = ''; S.G = null; S.P = {}; S.rev = 0; S.confirm = null;
  store.set('room', ''); history.replaceState(null, '', location.pathname); paint(true);
}
function needNick() { if (cleanName(S.nick)) { store.set('name', cleanName(S.nick)); return false; } S.toast = 'Add your name first.'; paint(); return true; }
async function hostRoom() {
  if (needNick() || S.busy) return;
  S.busy = true; paint();
  try {
    let code; do code = newCode(); while ((await db.ref(ROOT + 'rooms/' + code + '/meta').get()).exists());
    await db.ref(ROOT + 'rooms/' + code + '/meta').set({ made: Date.now(), by: S.uid });
    S.room = code; S.rev = 0; S.P = {};
    await savePlayer({ name: cleanName(S.nick), joinedAt: Date.now(), left: null });
    S.G = null; writeGame(freshGame());
    watch(code);
  } catch (e) { fail(e); }
  S.busy = false; paint(true);
}
async function joinRoom(code) {
  if (needNick() || S.busy) return;
  code = String(code || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (code.length !== 4) { S.toast = 'Room codes have 4 letters.'; return paint(); }
  S.busy = true; paint();
  try {
    if (!(await db.ref(ROOT + 'rooms/' + code + '/meta').get()).exists()) { S.toast = 'There\'s no room called ' + code + '.'; }
    else {
      S.room = code;
      const mine = (await roomRef('players/' + S.uid).get()).val();
      S.P = mine ? { [S.uid]: mine } : {};
      await savePlayer({ name: cleanName(S.nick), left: null, joinedAt: mine && !mine.left ? mine.joinedAt : Date.now() });
      watch(code);
    }
  } catch (e) { fail(e); }
  S.busy = false; paint(true);
}
const freshGame = () => ({ v: 1, gid: 'g' + Date.now().toString(36), hostId: S.uid, phase: 'lobby', times: store.get('times', null) || { write: H.RULES.writeSecs, vote: H.RULES.voteSecs }, round: 0, totalRounds: S.rounds, order: [], poemId: null, options: [], truthers: [], results: null, scores: {}, stats: {} });

/* ---------- Host actions ---------- */
const R = H.RULES, until = secs => secs ? now() + secs * 1000 : null;      // no time limit: no deadline
const mins = n => !n ? 'No limit' : n === 90 ? '1½ min' : n / 60 + ' min';
const timesOf = () => Object.assign({ write: R.writeSecs, vote: R.voteSecs }, S.G && S.G.times);
function setTime(k, v) { const t = Object.assign(timesOf(), { [k]: v }); store.set('times', t); writeGame({ times: t }); }
const timeSetting = (k, label, list) => [h('h3', { text: label }), h('div', { class: 'seg', 'data-time': k }, list.map(n => { const on = timesOf()[k] === n; return h('button', { class: on ? 'on' : '', 'aria-pressed': String(on), onclick: () => setTime(k, n), text: mins(n) }); }))];
const timeSettings = () => timeSetting('write', 'Time to write', [60, 120, 180, 0]).concat(timeSetting('vote', 'Time to vote', [60, 90, 120, 0]));
const timeNote = () => { const t = timesOf(), say = (n, w) => n ? mins(n) + ' to ' + w : 'no time limit to ' + w; return 'You\'ll have ' + say(t.write, 'write') + ' and ' + say(t.vote, 'vote') + '.'; };

function markPlayed(id) { S.played[id] = Date.now(); db.ref(ROOT + 'played/' + id).set(S.played[id]).catch(() => {}); }
const bank = () => POEMS.filter(p => S.rude || !p.x);
function start() {
  if (!isHost()) return;
  const order = H.pickVerses(bank(), S.played, S.rounds);
  markPlayed(order[0]);
  writeGame({ phase: 'write', began: Date.now(), deadline: until(timesOf().write), best: null, round: 1, totalRounds: order.length, order, poemId: order[0], options: [], truthers: [], results: null, scores: {}, stats: {} });
}
// Each player's record says which game and round it belongs to, so nothing carries over by accident.
const key = () => S.G.gid + ':' + S.G.round;
const wrote = id => { const p = S.P[id]; return !!p && p.lieR === key() && !!p.lie; };
const guessOf = id => { const p = S.P[id]; return p && p.voteR === key() && p.vote || null; };
const favOf = id => { const p = S.P[id]; return p && p.favR === key() && p.fav || null; };
const isTruther = id => (S.G.truthers || []).includes(id);
const locked = id => { const p = S.P[id]; return !!p && p.lockR === key(); };
const voted = id => !!favOf(id) && (isTruther(id) || !!guessOf(id));
function collect() {
  if (!isHost() || S.G.phase !== 'write') return;
  const verses = players().filter(wrote).map(id => ({ id, lines: [S.P[id].lie] }));
  writeGame(Object.assign({ phase: 'vote', deadline: until(timesOf().vote) }, H.buildOptions(poem(), verses, players().length)));
}
function reveal() {
  if (!isHost() || S.G.phase !== 'vote') return;
  const G = S.G, guesses = {}, favs = {};
  players().forEach(id => { if (guessOf(id)) guesses[id] = guessOf(id); if (favOf(id)) favs[id] = favOf(id); });
  const r = H.scoreRound(G.options, guesses, favs, G.truthers || [],
    players().filter(id => !wrote(id) && (S.P[id].joinedAt || 0) < (G.began || 0)));
  writeGame({ phase: 'reveal', best: H.bestLoved(G, r.rows), results: { rows: r.rows, deltas: r.deltas }, scores: H.addUp(G.scores, r.deltas), stats: H.addStats(G.stats, r.stats) });
}
const addTime = () => writeGame({ deadline: Math.max(S.G.deadline || 0, now()) + 30000 });
// Runs twice a second. The host's phone moves the game on when everyone is in, or when time runs out.
function tick() {
  const G = S.G, el = $('timer');
  const running = !!(G && S.room && G.deadline && (G.phase === 'write' || G.phase === 'vote'));
  el.hidden = !running; document.body.classList.toggle('timing', running);
  if (running) { const n = Math.max(0, Math.ceil((G.deadline - now()) / 1000)); el.textContent = Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0'); el.classList.toggle('low', n <= 10); }
  if (!G || !S.room || !joined() || (G.phase !== 'write' && G.phase !== 'vote')) return;
  const left = G.deadline ? G.deadline - now() : Infinity;
  if (G.phase === 'write' && left <= 0 && S.timedOut !== G.deadline) { S.timedOut = G.deadline; if (!wrote(S.uid)) handInDraft(); }
  if (!isHost()) return;
  const ids = players();
  if (!ids.length) return;
  // the pause lets half-finished lines arrive from other phones first
  if (G.phase === 'write' && (ids.every(wrote) || (left < -2500 && ids.some(wrote)))) collect();
  else if (G.phase === 'vote' && (ids.every(locked) || left < -1500)) reveal();
}
setInterval(tick, 500);
function logRound() {
  const G = S.G;
  db.ref(ROOT + 'answers/' + S.room + '-' + G.gid + '-r' + G.round).set(H.roundRecord(G.gid, G.round, poem(), G, players().length)).catch(() => {});
}
function next() {
  if (!isHost() || S.G.phase !== 'reveal') return;
  const G = S.G; logRound();
  if (G.round >= G.totalRounds) return writeGame({ phase: 'final' });
  markPlayed(G.order[G.round]);
  writeGame({ phase: 'write', began: Date.now(), deadline: until(timesOf().write), round: G.round + 1, poemId: G.order[G.round], options: [], truthers: [], results: null });
}
function endNow() { logRound(); writeGame({ phase: 'final' }); }
function playAgain() { S.confirm = null; writeGame(freshGame()); }
function takeOver() { S.confirm = null; writeGame({ hostId: S.uid }); }

/* ---------- Player actions ---------- */
function submitLie() {
  const text = S.draft.replace(/\s+/g, ' ').trim().slice(0, H.RULES.maxLine);
  if (!H.norm(text)) { S.lieMsg = 'Write an ending first.'; return dyn(); }
  if (!S.G || S.G.phase !== 'write') return;
  const odd = H.oddWords(text, S.dict);
  if (odd.length && S.oddOk !== text) {
    S.oddOk = text;
    S.lieMsg = 'Check the spelling of ' + odd.join(', ') + '. A typo can give you away. If it\'s deliberate, tap again to hand it in.';
    return dyn();
  }
  S.editing = false; S.lieMsg = ''; S.draft = ''; S.oddOk = '';
  savePlayer({ lieR: key(), lie: text });
}
function handInDraft() {          // time's up: whatever is written goes in, with no spelling check
  const text = S.draft.replace(/\s+/g, ' ').trim().slice(0, R.maxLine);
  if (H.norm(text)) { S.editing = false; S.lieMsg = ''; savePlayer({ lieR: key(), lie: text }); }
}
const guess = oid => savePlayer({ voteR: key(), vote: oid, lockR: null });
const favour = oid => savePlayer({ favR: key(), fav: oid, lockR: null });
const lockIn = () => savePlayer({ lockR: key() });

/* ---------- Pieces ---------- */
function svg(markup, vb) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', vb); s.setAttribute('aria-hidden', 'true'); s.innerHTML = markup; return s; }
const seal = () => svg('<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="M4 13l5.500 5.500L20 6"/>', '0 0 24 24');
// Marginalia. Medieval scribes really did draw rabbits fighting snails.
const INK = 'stroke="#241a12" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"';
const FROG = '<path d="M-20 14c-14 2-16-10-6-16l8-4M20 14c14 2 16-10 6-16l-8-4"/><path d="M-18 12c-4-18 6-28 18-28s22 10 18 28c-10 6-26 6-36 0z"/><circle cx="-10" cy="-16" r="6"/><circle cx="10" cy="-16" r="6"/><circle cx="-10" cy="-16" r="2" fill="#241a12"/><circle cx="10" cy="-16" r="2" fill="#241a12"/><path d="M-9-4c6 5 12 5 18 0" fill="none"/>';
const frog = (x, y, k, c) => '<g transform="translate(' + x + ' ' + y + ') scale(' + k + ')" fill="' + c + '" ' + INK + '>' + FROG + '</g>';
const RABBIT = '<path d="M96 806c-10-20-4-52 16-58 20-4 34 14 32 34 0 12-4 20-8 24z" fill="#b9a68a"/><path d="M100 806c-14 2-18-6-14-14 6-8 18-4 22 6z" fill="#d6c6ab"/><circle cx="82" cy="780" r="9" fill="#fff8e6"/><path d="M112 740c-4-20 10-32 26-28 14 4 18 18 10 28-8 10-30 12-36 0z" fill="#b9a68a"/><path d="M118 716c-14-20-16-44-8-50 10 4 16 26 16 46zM130 711c-4-24 4-46 13-48 6 10 2 34-5 50z" fill="#b9a68a"/><path d="M116 704c-6-12-8-24-5-32M134 702c0-14 3-24 8-32" stroke="#c9736a" fill="none"/><circle cx="140" cy="728" r="2.600" fill="#241a12"/><path d="M148 738c4 0 5-3 3-5" fill="none"/><path d="M112 762l116-14" stroke="#7a5230" stroke-width="5"/><path d="M226 741l22 4-21 10z" fill="#c9ccd2"/><path d="M126 752c10 0 18 4 18 12s-12 10-20 6" fill="#b9a68a"/><path d="M100 748l28-2 4 34c-8 10-22 12-30 6z" fill="#1f3f8a"/><path d="M114 747l3 40M100 766l31-4" stroke="#d9ab3a" stroke-width="3"/>';
const SNAIL = '<path d="M256 808c-6-30 8-34 14-46 4-8 12-10 16-2 2 8-2 14-4 22h62c14 6 26 18 34 26z" fill="#d8b98c"/><path d="M264 764c-6-12-10-20-16-24M274 758c0-12 2-20 2-28" fill="none"/><circle cx="247" cy="739" r="3.500" fill="#d8b98c"/><circle cx="276" cy="729" r="3.500" fill="#d8b98c"/><circle cx="318" cy="760" r="38" fill="#c4552f"/><path d="M318 760c0-6 10-6 11 2 1 11-16 14-21 3-6-15 11-25 23-18 17 10 12 35-7 39-22 4-37-18-28-38" fill="none" stroke="#f0d38a" stroke-width="4"/><path d="M262 776c3 4 8 4 11 1" fill="none"/>';
const joust = () => h('div', { class: 'joust' }, svg('<g ' + INK + '><path d="M10 812C90 800 300 806 384 812" fill="none"/><path d="M40 812c4-16 10-18 12-6M210 808c3-18 10-16 11-1" fill="none" stroke="#2f6b3c"/>' + RABBIT + SNAIL + '</g>', '10 658 376 160'));
const CREATURES = [['250 664 134 146', '<g ' + INK + '>' + SNAIL + '</g>'], ['-34 -30 104 66', frog(0, 4, 1.05, '#5f9a4a') + frog(46, 16, .7, '#86b35e')], ['66 658 190 156', '<g ' + INK + '>' + RABBIT + '</g>']];
const creature = () => { const c = CREATURES[(S.G.round - 1) % 3]; return h('div', { class: 'creature' }, svg(c[1], c[0])); };
// An illuminated capital: a gold letter over vine scrollwork. The plain letter stays for screen readers.
const VINE = '<path d="M4 34C6 14 14 6 34 4M4 34c10 2 18-4 17-12-1-7-11-7-11 0 0 4 5 5 7 2M34 4c2 10-4 18-12 17M34 4c6 8 14 8 16 2" />';
const cap = c => h('b', { class: 'cap' }, svg('<g class="vine">' + ['', 'translate(100 0) scale(-1 1)', 'translate(0 100) scale(1 -1)', 'translate(100 100) scale(-1 -1)'].map(t => '<g transform="' + t + '">' + VINE + '</g>').join('') + '</g><path class="edge" d="' + window.CAPS[c] + '"/><path d="' + window.CAPS[c] + '"/>', '0 0 100 100'), h('span', { class: 'sr', text: c }));
const capped = t => [cap(t[0]), t.slice(1)];
const verse = (two, cls) => h('p', { class: 'verse' + (cls ? ' ' + cls : '') }, two.map(l => h('span', null, /drop/.test(cls) ? capped(l) : l)));
const opening = () => [poem().s ? h('p', { class: 'setting', text: poem().s }) : null, verse([poem().p + '\u00a0…'], 'lead drop')];
const haloSmall = () => svg('<ellipse cx="14" cy="15" rx="11" ry="4.500" fill="none" stroke="currentColor" stroke-width="3.200"/><path d="M14 6V2M7 7.500L5 4M21 7.500L23 4" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>', '0 0 28 21');
const list = ids => { const n = ids.map(nameOf); return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; };
const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
const roundLine = () => h('div', { class: 'rnd', text: 'Round ' + S.G.round + ' of ' + S.G.totalRounds });
const timeBar = () => h('div', { class: 'bar' }, roundLine(), creature(), isHost() && S.G.deadline ? h('button', { class: 'more', onclick: addTime, text: '+30s' }) : null);
function nameField() {
  return [h('label', { for: 'nick', text: 'Your name' }),
    h('input', { type: 'text', id: 'nick', maxlength: '16', autocomplete: 'nickname', value: S.nick, oninput: e => { S.nick = e.target.value; } })];
}
const rosterBox = role => h('div', { class: 'roster', 'data-role': role });
const hostBar = (label, fn) => h('div', { class: 'hostbar' }, h('button', { class: 'btn wide', 'data-role': 'hostbtn', onclick: fn, text: label }));
function standings() {
  const G = S.G, sc = G.scores || {}, d = (G.phase === 'reveal' && G.results && G.results.deltas) || {};
  const ids = players().slice().sort((a, b) => (sc[b] || 0) - (sc[a] || 0));
  return h('table', null, h('tbody', null, ids.map(id => h('tr', null, h('td', { text: nameOf(id) + (id === S.uid ? ' (you)' : '') }), h('td', { class: 'd', text: d[id] ? '+' + d[id] : '' }), h('td', { class: 'n', text: String(sc[id] || 0) })))));
}
const howTo = () => h('div', { class: 'sheet' }, h('h3', { text: 'How to play' }), h('ol', { class: 'steps' },
  h('li', null, 'You all see the start of a real verse from the King James Bible, sometimes with a word on what\'s going on.'),
  h('li', null, 'Forge the ending. Sound holy, sound odd, or both.'),
  h('li', null, 'Read everyone\'s endings, with the real one hidden among them. Mark the one you think is real, and the one you like best.'),
  h('li', null, 'Spot the real ending for ' + R.truthPoints + ' points. Earn ' + R.foolPoints + ' for each player you fool, and ' + R.favPoints + ' for each player who likes yours best.'),
  h('li', null, 'The host sets the time limits, and can add time during a round. The game moves on as soon as everyone is in.'),
  h('li', null, 'At the end there are three high honours: False Prophet for fooling people, Mouth of God for spotting real verses, and New Prophet for favourite votes. There are ignoble prizes too.'),
  h('li', null, 'If you know the verse and write the real ending, you get ' + R.truthPoints + ' points and only vote for a favourite.')));

/* ---------- Views ---------- */
function vHome() {
  const invited = (location.hash.slice(1).match(/^[A-Za-z]{4}$/) || [''])[0].toUpperCase();
  if (invited && !S.codeIn) S.codeIn = invited;
  const code = h('input', { type: 'text', id: 'code', maxlength: '4', autocomplete: 'off', autocapitalize: 'characters', value: S.codeIn, placeholder: 'ABCD',
    oninput: e => { S.codeIn = e.target.value; }, onkeydown: e => { if (e.key === 'Enter') joinRoom(S.codeIn); } });
  return [h('div', { class: 'scene' }, h('section', { class: 'sheet title' }, h('h1', { 'aria-label': 'Duperonomy' }, cap('D'), 'uperonomy'),
      h('p', { text: 'You get the start of a real Bible verse. Make up the rest and fool your friends.' }))),
    h('div', { class: 'sheet' }, invited ? h('h2', { text: 'You\'re invited to room ' + invited }) : null, nameField(), h('div', { class: 'gap' }),
      h('div', { class: 'duo' }, h('div', null, h('label', { for: 'code', text: 'Room code' }), code), h('button', { class: 'btn', onclick: () => joinRoom(S.codeIn), disabled: S.busy || null, text: 'Join' })),
      h('div', { class: 'gap' }), invited ? null : h('button', { class: 'btn wide ghost', onclick: hostRoom, disabled: S.busy || null, text: 'Start a new room' }),
      S.notice ? h('p', { class: 'msg', role: 'alert', text: S.notice }) : null),
    joust(), howTo()];
}
function shareButton() {
  const b = h('button', { class: 'btn ghost', text: 'Share the link' });
  b.onclick = async () => {
    try { if (navigator.share) await navigator.share({ title: 'Duperonomy', text: 'Play Duperonomy with me. Room ' + S.room, url: link() }); else { await navigator.clipboard.writeText(link()); b.textContent = 'Link copied'; } }
    catch (e) { if (e.name !== 'AbortError') b.textContent = link(); }
  };
  return b;
}
const joinSheet = why => h('div', { class: 'sheet' }, why ? h('p', { text: why }) : null, nameField(), h('div', { class: 'gap' }), h('button', { class: 'btn wide', onclick: () => joinRoom(S.room), text: 'Join the game' }));
function vLobby() {
  const fresh = bank().filter(p => !S.played[p.id]).length;
  const out = [h('div', { class: 'scene' }, h('div', { class: 'sheet' }, h('h2', { text: 'Room code' }), h('div', { class: 'code', text: S.room }),
    h('p', { class: 'muted', text: 'Friends join with this code or the link.' }), shareButton(),
    h('h3', { style: 'margin-top:20px', text: 'Players' }), rosterBox('lobby')))];
  if (!joined()) return out.concat(joinSheet(), howTo());
  if (!isHost()) return out.concat(h('div', { class: 'sheet' }, h('p', { style: 'margin:0', text: 'You\'re in. Waiting for ' + nameOf(S.G.hostId) + ' to start. ' + timeNote() })), howTo());
  return out.concat(h('div', { class: 'sheet' }, h('h3', { text: 'Rounds' }),
    h('div', { class: 'seg' }, [3, 5, 8].map(n => h('button', { class: S.rounds === n ? 'on' : '', 'aria-pressed': String(S.rounds === n), onclick: () => { S.rounds = n; paint(true); }, text: String(n) }))),
    timeSettings(),
    h('h3', { text: 'Rude verses' }),
    h('div', { class: 'seg' }, [[true, 'In'], [false, 'Out']].map(([v, t]) => h('button', { class: S.rude === v ? 'on' : '', 'aria-pressed': String(S.rude === v), onclick: () => { S.rude = v; store.set('rude', v); paint(true); }, text: t }))),
    h('p', { class: 'muted small', style: 'margin:0', text: fresh + ' of ' + bank().length + ' verses never played. Those come first. With fewer than four players, the serpent adds fakes of its own.' })),
    howTo(), hostBar('Start the game', start));
}
function vWrite() {
  const p = me(), done = joined() && wrote(S.uid), out = [];
  if (!joined()) out.push(h('div', { class: 'sheet' }, timeBar(), opening()), joinSheet('A game is under way. Join in.'));
  else if (!done || S.editing) {
    const ta = h('textarea', { id: 'line0', class: 'quillin', rows: '4', maxlength: String(R.maxLine), autocapitalize: 'sentences', spellcheck: 'true', enterkeyhint: 'done', 'aria-label': 'Your ending', placeholder: 'And it came to pass…',
      oninput: e => { S.draft = e.target.value.replace(/\n/g, ' '); }, onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); submitLie(); } } });
    ta.value = S.draft;
    out.push(h('div', { class: 'scene writing' }, h('div', { class: 'sheet' }, timeBar(), opening(), h('div', { class: 'gap' }),
      ta, h('p', { class: 'msg', 'data-role': 'liemsg', 'aria-live': 'polite' }),
      h('button', { class: 'btn wide', onclick: submitLie, text: 'Hand in my ending' }),
      h('p', { class: 'muted small', style: 'margin:10px 0 0', text: 'The first capital and any final full stop are tidied for everyone, so they won\'t give you away.' }))));
  } else {
    out.push(h('div', { class: 'scene writing' }, h('div', { class: 'sheet' }, timeBar(), opening(), verse(H.tidy([p.lie]), 'lead mine'), h('div', { class: 'gap' }),
      h('button', { class: 'btn ghost', onclick: () => { S.editing = true; S.draft = p.lie; savePlayer({ lieR: null, lie: null }); }, text: 'Change my ending' }))));
  }
  out.push(h('div', { class: 'sheet' }, h('h3', { text: 'Handed in' }), rosterBox('lies')));
  return out;
}
function vVote() {
  const G = S.G, mine = guessOf(S.uid), fav = favOf(S.uid), knew = joined() && isTruther(S.uid);
  const pick = (o, kind, on, fn, label, icon) => h('button', { class: 'pick ' + kind + (on ? ' on' : ''), 'aria-pressed': String(on), 'aria-label': label + ': ' + o.lines.join(' / '), onclick: () => fn(o.oid) }, icon(), label);
  const opt = o => {
    const own = o.authors.includes(S.uid);
    return h('div', { class: 'opt', 'data-oid': o.oid }, verse(o.lines), own ? h('p', { class: 'own', text: 'Yours' }) : !joined() ? null
      : h('div', { class: 'picks', style: knew ? 'grid-template-columns:1fr' : null }, knew ? null : pick(o, 'real', mine === o.oid, guess, 'The real one', seal), pick(o, 'fav', fav === o.oid, favour, 'My favourite', haloSmall)));
  };
  const out = [h('div', { class: 'sheet' }, timeBar(), opening(),
    knew ? h('div', { class: 'note', text: 'You wrote the real ending. That\'s ' + R.truthPoints + ' points, and you only need to pick a favourite.' }) : null)];
  out.push(h('div', { class: 'sheet' }, h('h3', { text: !joined() ? 'The endings' : knew ? 'Pick your favourite' : 'Pick the real one and your favourite' }), knew || !joined() ? null : h('p', { class: 'muted small', text: 'They can be the same one.' }), G.options.map(opt)));
  if (!joined()) out.push(joinSheet('Join now and you can vote this round.'));
  out.push(h('div', { class: 'sheet' }, h('h3', { text: 'Locked in' }), rosterBox('votes')));
  if (joined()) out.push(h('div', { class: 'hostbar' }, h('button', { class: 'btn wide', disabled: !voted(S.uid) || locked(S.uid) || null, onclick: lockIn,
    text: locked(S.uid) ? 'Locked in. Tap a choice to change it' : voted(S.uid) ? 'Lock in my votes' : knew ? 'Pick your favourite' : 'Pick the real one and a favourite' })));
  return out;
}
function vReveal() {
  const G = S.G, p = poem(), res = G.results, rowOf = {}; res.rows.forEach(r => { rowOf[r.oid] = r; });
  const truth = G.options.find(o => o.kind === 'truth');
  const by = o => o.kind === 'truth' ? p.ref : o.kind === 'house' ? 'the serpent' : list(o.authors);
  const out = [h('div', { class: 'sheet' }, h('div', { class: 'bar' }, roundLine(), creature()), verse([p.p], 'lead drop'), verse(truth.lines, 'lead real'),
    h('p', { class: 'attrib', text: p.ref + ', King James Version' }), p.n ? h('p', { class: 'note', text: p.n }) : null)];
  const card = o => {
    const r = rowOf[o.oid], bits = [];
    if (r.writers.length) bits.push('Written from memory by ' + list(r.writers) + '.');
    bits.push(r.voters.length ? (o.kind === 'truth' ? 'Spotted by ' : 'Fooled ') + list(r.voters) + '.' : o.kind === 'truth' ? 'Nobody else spotted it.'.replace(r.writers.length ? '' : ' else', '') : 'Fooled nobody.');
    if (r.fans.length) bits.push('Favourite of ' + list(r.fans) + '.');
    const pts = Object.keys(r.points).map(id => nameOf(id) + ' +' + r.points[id]).join(', ');
    return h('div', { class: 'opt res' + (o.kind === 'truth' ? ' truth' : ''), 'data-oid': o.oid }, verse(o.lines),
      h('p', { class: 'by' }, h('b', { text: o.kind === 'truth' ? 'The real verse, ' + p.ref : 'Forged by ' + by(o) })),
      h('p', { class: 'who', text: bits.join(' ') }), pts ? h('p', { class: 'pts', text: pts }) : null);
  };
  const heat = o => rowOf[o.oid].voters.length + rowOf[o.oid].fans.length;
  out.push(h('div', { class: 'sheet' }, h('h3', { text: 'Who wrote what' }), card(truth), G.options.filter(o => o !== truth).sort((a, b) => heat(b) - heat(a)).map(card)));
  out.push(h('div', { class: 'sheet' }, h('h3', { text: 'Scores' }), standings()));
  if (isHost()) {
    const last = G.round >= G.totalRounds;
    if (!last) out.push(h('div', { style: 'text-align:center' }, h('button', { class: 'link', onclick: endNow, text: 'End the game now' })));
    out.push(hostBar(last ? 'See the final scores' : 'Next verse', next));
  }
  return out;
}
// The prizes. k is the statistic, art the picture (js/art.js).
const HONOURS = [
  { k: 'fooled', art: 'wolf', name: 'False Prophet', why: 'Fooled the most people', unit: n => 'fooled ' + plural(n, 'believer') },
  { k: 'found', art: 'cloud', name: 'Mouth of God', why: 'Spotted the most real verses', unit: n => 'spotted ' + plural(n, 'real verse') },
  { k: 'fans', art: 'prophet', name: 'New Prophet', why: 'Won the most favourite votes', unit: n => plural(n, 'favourite vote') }];
const SHAMES = [
  { k: 'duped', art: 'sheep', name: 'Lost Sheep', why: 'Fell for the most fakes', unit: n => 'fell for ' + plural(n, 'fake') },
  { k: 'bitten', art: 'apple', name: 'Forbidden Fruit', why: 'Believed the serpent most', unit: n => 'believed the serpent ' + often(n) },
  { k: 'ignored', art: 'frog', name: 'Crying in the Wilderness', why: 'Endings nobody believed or liked', unit: n => plural(n, 'ending') + ' ignored' },
  { k: 'idle', art: 'snail', name: 'The Sluggard', why: 'Handed nothing in', unit: n => 'handed nothing in ' + often(n) }];
const often = n => n === 1 ? 'once' : n === 2 ? 'twice' : n + ' times';
const PLACES = ['', '1st', '2nd', '3rd'];
function prize(p, big) {
  const all = H.ranking(S.G.stats, p.k), first = all.filter(x => x.place === 1), open = S.openPrize === p.k;
  if (!first.length) return big ? h('div', { class: 'prize big none' }, art(p.art), h('div', { class: 'who' }, h('div', { class: 'pname', text: p.name }), h('div', { class: 'muted', text: 'Nobody earned it this time.' }))) : null;
  return h('div', { class: 'prize' + (big ? ' big' : ''), 'data-prize': p.k },
    h('button', { class: 'phead', 'aria-expanded': String(open), onclick: () => { S.openPrize = open ? '' : p.k; paint(); } }, art(p.art),
      h('span', { class: 'who' }, h('span', { class: 'pname', text: p.name }), h('span', { class: 'winner', text: list(first.map(x => x.id)) }), h('span', { class: 'muted', text: p.unit(first[0].n) + (first.length > 1 ? ' each' : '') })),
      svg('<path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>', '0 0 24 24')),
    open ? h('div', { class: 'places' }, h('p', { class: 'muted', text: p.why }), h('ol', null, all.map(x => h('li', null, h('b', { text: PLACES[x.place] }), h('span', { text: nameOf(x.id) + (x.id === S.uid ? ' (you)' : '') }), h('span', { class: 'muted', text: p.unit(x.n) })))),
      all.length === first.length ? h('p', { class: 'muted', text: 'Nobody else got any.' }) : null) : null);
}
function art(k) { const s = svg('<g ' + INK + '>' + (k === 'snail' ? SNAIL : window.ART[k]) + '</g>', k === 'snail' ? '232 684 142 142' : '0 0 120 120'); return h('span', { class: 'art ' + k }, s); }
function vFinal() {
  const G = S.G, sc = G.scores || {}, ids = players(), top = Math.max(0, ...ids.map(id => sc[id] || 0)), winners = ids.filter(id => (sc[id] || 0) === top);
  const shames = SHAMES.map(p => prize(p)).filter(Boolean);
  return [h('div', { class: 'scene' }, h('div', { class: 'sheet title' }, h('h1', { class: 'winner', text: list(winners) + (winners.length > 1 ? ' tie' : ' wins') }), h('p', { text: 'With ' + plural(top, 'point') + (winners.length > 1 ? ' each.' : '.') }))),
    h('div', { class: 'sheet' }, h('h3', { text: 'High honours' }), h('p', { class: 'muted small', text: 'Tap one to see who came second and third.' }), HONOURS.map(p => prize(p, true))),
    shames.length ? h('div', { class: 'sheet' }, h('h3', { text: 'Ignoble prizes' }), shames) : null,
    G.best ? h('div', { class: 'sheet' }, h('h3', { text: 'Best-loved ending' }), verse([PBY[G.best.id].p], 'before'), verse(G.best.lines, 'mine'), h('p', { class: 'muted', style: 'margin:8px 0 0', text: 'By ' + list(G.best.authors) + ', with ' + plural(G.best.n, 'favourite vote') })) : null,
    h('div', { class: 'sheet' }, h('h3', { text: 'Final scores' }), standings()),
    isHost() ? hostBar('Play again', playAgain) : h('div', { class: 'sheet' }, h('p', { style: 'margin:0', text: 'Waiting for ' + nameOf(G.hostId) + ' to start another game.' }))];
}
const vMessage = (title, body) => [h('div', { class: 'sheet' }, h('h2', { text: title }), h('p', { class: 'muted', text: body }))];

/* ---------- Rendering ---------- */
let lastKey = '', toastFor = '';
function viewKey() {
  const G = S.G, p = me();
  return [S.ready, S.room, S.busy, G && [G.phase, G.round, G.gid, G.hostId], joined(), p && [p.lieR, p.lie, p.voteR, p.vote, p.favR, p.fav, p.lockR], S.editing, S.rounds, S.rude, S.confirm, S.notice,
    S.openPrize, G && G.phase === 'lobby' && [Object.keys(S.played).length, JSON.stringify(G.times)], G && G.phase === 'final' && players().join()].join('|');
}
function paint(force) {
  const k = viewKey();
  if (force || k !== lastKey) { lastKey = k; build(); }
  dyn();
}
function build() {
  let v;
  if (!S.ready) v = vMessage('Unrolling the scroll…', S.notice || 'Connecting to the game.');
  else if (!S.room) v = vHome();
  else if (!S.G) v = vMessage('Loading the room…', '');
  else v = { lobby: vLobby, write: vWrite, vote: vVote, reveal: vReveal, final: vFinal }[S.G.phase]?.() || vHome();
  const focusId = document.activeElement && document.activeElement.id;
  app.replaceChildren(...v.filter(Boolean)); tick();
  if (focusId && focusId !== 'notedraft') { const el = $(focusId); if (el) { el.focus(); if (el.setSelectionRange && el.value) el.setSelectionRange(el.value.length, el.value.length); } }

  const f = [];
  if (S.room && S.G) {
    if (joined() && !isHost() && S.G.phase !== 'final') f.push(h('button', { class: 'link', onclick: () => { S.confirm = 'host'; paint(); }, text: 'Host gone quiet? Take over hosting' }));
    if (isHost() && S.G.phase !== 'lobby' && S.G.phase !== 'final') f.push(h('button', { class: 'link', onclick: () => { S.confirm = 'new'; paint(); }, text: 'Start a fresh game' }));
    f.push(h('button', { class: 'link', onclick: () => { S.confirm = 'leave'; paint(); }, text: 'Leave room ' + S.room }));
  }
  foot.replaceChildren(...f);
  document.querySelectorAll('.modal').forEach(m => m.remove());
  if (S.confirm) {
    const c = { new: ['Start a fresh game?', 'This ends the current game for everyone. Players stay in the room.', 'Start fresh', playAgain],
      host: ['Take over as host?', 'Only do this if the host has left. You\'ll control when each round moves on.', 'Take over', takeOver],
      leave: ['Leave this room?', 'You can come back with the code ' + S.room + '.', 'Leave', leave] }[S.confirm];
    document.body.append(h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' }, h('div', { class: 'sheet' }, h('h3', { text: c[0] }), h('p', { class: 'muted', text: c[1] }),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: c[3], text: c[2] }), h('button', { class: 'btn ghost', onclick: () => { S.confirm = null; paint(); }, text: 'Cancel' })))));
  }
}
function dyn() {
  const G = S.G;
  if (G && S.room && G.phase !== 'lobby' && joined()) { statusEl.hidden = false; statusEl.textContent = (!S.online ? 'Reconnecting… ' : '') + ((G.scores && G.scores[S.uid]) || 0) + ' pts'; }
  else if (S.room && !S.online) { statusEl.hidden = false; statusEl.textContent = 'Reconnecting…'; }
  else statusEl.hidden = true;
  if (S.online && document.body.classList.contains('timing')) statusEl.hidden = true;      // the timer takes its place
  const ids = players();
  const fill = (role, doneFn) => {
    const box = document.querySelector('[data-role="' + role + '"]'); if (!box) return;
    box.replaceChildren(...ids.map(id => {
      const d = doneFn ? doneFn(S.P[id], id) : false;
      return h('span', { class: 'chip' + (d ? ' done' : '') + (S.P[id].online === false ? ' away' : '') }, d ? '✓ ' : '', nameOf(id), G && id === G.hostId ? ' (host)' : null);
    }));
  };
  fill('lobby', null);
  if (G) {
    fill('lies', (p, id) => wrote(id));
    fill('votes', (p, id) => locked(id));
  }
  const btn = document.querySelector('[data-role="hostbtn"]');
  if (btn && G) {
    if (G.phase === 'lobby') btn.disabled = ids.length < 2;
  }
  const msg = document.querySelector('[data-role="liemsg"]'); if (msg) msg.textContent = S.lieMsg;
  let toast = $('toast');
  if (S.toast && toastFor !== S.toast) { const t = toastFor = S.toast; setTimeout(() => { if (S.toast === t) { S.toast = ''; toastFor = ''; dyn(); } }, 4000); }
  if (S.toast) { if (!toast) { toast = h('div', { id: 'toast', role: 'status' }); document.body.append(toast); } toast.textContent = S.toast; }
  else if (toast) toast.remove();
}

/* ---------- Playtest notes: a shared list Claude reads later ---------- */
const notesEl = $('notes'), notesBtn = $('notesBtn');
const N = { open: false, draft: '', list: [], sub: false, msg: '' };
function watchNotes() {
  if (N.sub || !S.uid) return;
  N.sub = true;
  db.ref(ROOT + 'notes').orderByChild('at').limitToLast(10).on('value', s => { N.list = Object.values(s.val() || {}).sort((x, y) => (y.at || 0) - (x.at || 0)); listNotes(); }, () => {});
}
function saveNote() {
  const text = N.draft.trim().slice(0, 1000);
  if (!text) return;
  if (!S.uid) { N.msg = 'Notes need the game to be connected first.'; return listNotes(); }
  const G = S.G;
  const doc = { text, name: cleanName(S.nick), at: Date.now(), room: S.room || null, gid: G ? G.gid : null, round: G ? G.round : null, phase: G ? G.phase : null, poemId: G ? G.poemId || null : null };
  N.draft = ''; N.msg = 'Saved. Thanks!';
  const ta = $('notedraft'); if (ta) ta.value = '';
  listNotes();
  db.ref(ROOT + 'notes/n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)).set(doc).catch(fail);
}
function buildNotes() {
  notesEl.hidden = !N.open; notesBtn.setAttribute('aria-expanded', String(N.open));
  if (!N.open) return;
  watchNotes();
  const ta = h('textarea', { id: 'notedraft', maxlength: '1000', placeholder: 'Anything broken, unfair or fun? Saved with the current round.', oninput: e => { N.draft = e.target.value; } });
  ta.value = N.draft;
  notesEl.replaceChildren(h('div', { class: 'sheet' }, h('h3', { text: 'Notes for Claude' }),
    h('p', { class: 'muted small', text: 'Anyone can read these notes, and Claude reads them when asked to improve the game. Leave personal details out.' }),
    ta, h('div', { class: 'gap' }),
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: saveNote, text: 'Save note' }), h('button', { class: 'btn ghost', onclick: () => { N.open = false; buildNotes(); }, text: 'Close' })),
    h('p', { class: 'msg', 'data-role': 'notemsg', 'aria-live': 'polite' }),
    h('ul', { class: 'nl', 'data-role': 'notelist' })));
  listNotes();
}
function listNotes() {
  const m = notesEl.querySelector('[data-role="notemsg"]'); if (m) m.textContent = N.msg;
  const ul = notesEl.querySelector('[data-role="notelist"]'); if (!ul) return;
  ul.replaceChildren(...N.list.map(n => h('li', null, String(n.text || ''), h('small', { text: (n.name || 'Someone') + ', ' + new Date(n.at || 0).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) + (n.round ? ', round ' + n.round : '') }))));
}
notesBtn.addEventListener('click', () => { N.open = !N.open; N.msg = ''; buildNotes(); if (N.open) $('notedraft')?.focus(); });

/* ---------- Boot ---------- */
fetch('dictionary.txt').then(r => r.ok ? r.text() : '').then(t => { if (t) S.dict = new Set(t.split(' ')); }).catch(() => {});
paint();
firebase.auth().onAuthStateChanged(async u => {
  if (!u) return firebase.auth().signInAnonymously().catch(e => { S.notice = 'Could not sign in: ' + e.message; paint(true); });
  S.uid = u.uid;
  db.ref('.info/serverTimeOffset').on('value', s => { clockGap = s.val() || 0; }, () => {});
  db.ref(ROOT + 'played').on('value', s => { S.played = s.val() || {}; paint(); }, () => {});
  const invited = (location.hash.slice(1).match(/^[A-Za-z]{4}$/) || [''])[0].toUpperCase(), back = invited || store.get('room', '');
  if (back) try {                                 // come straight back after a reload or a locked phone
    const mine = (await db.ref(ROOT + 'rooms/' + back + '/players/' + S.uid).get()).val();
    if (mine && !mine.left) { S.P = { [S.uid]: mine }; watch(back); }
  } catch {}
  S.ready = true; paint(true);
});
window.addEventListener('hashchange', () => { if (!S.room) paint(true); });
})();
