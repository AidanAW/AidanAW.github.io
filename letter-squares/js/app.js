// 25 Letter Squares on phones: rooms, syncing and screens. Rules live in rules.js.
//
// Firebase Realtime Database, under squares/:
//   rooms/CODE/meta          { made, by }
//   rooms/CODE/game          { rev, json }  the shared game G. Whoever's turn it is writes it; the rules only accept the next rev.
//   rooms/CODE/players/UID   { name, joinedAt, online, left, gid, put, own, done }  each player's own grid (see rules.js for put and own)
//   notes/ID                 playtest notes
//
// Nobody's phone is in charge during play. Whose turn it is and who is still placing are worked out from the data,
// so a player who drops out and comes back simply places the letters they missed.
(function () {
const Q = window.Squares, DICT = new Set(window.SQUARE_WORDS.split(' ')), ROOT = 'squares/';
firebase.initializeApp(window.FIREBASE_CONFIG);
const db = firebase.database(), $ = id => document.getElementById(id), app = $('app'), dlg = $('dlg');
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('squares.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('squares.' + k, JSON.stringify(v)); } catch {} },
};
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const k in props || {}) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k === 'class' ? 'class' : k, v === true ? '' : v);
  }
  for (const c of kids.flat(3)) if (c != null && c !== false) e.append(c);
  return e;
}

/* ---------- State ---------- */
const S = { uid: null, ready: false, online: true, room: '', G: null, rev: 0, P: {}, nick: store.get('name', ''), codeIn: '', busy: false, sel: null, letter: '', own: {}, show: {}, notice: '' };
let listeners = [], stage = '';
const roomRef = p => db.ref(ROOT + 'rooms/' + S.room + (p ? '/' + p : ''));
const cleanName = v => String(v || '').trim().slice(0, 16);
const nameOf = id => (S.P[id] && S.P[id].name) || 'Someone';
// The host can remove people from the lobby. G.removed holds the joinedAt of the visit that was ended, so joining again undoes it.
const removed = id => !!S.P[id] && !!S.G && (S.G.removed || {})[id] === (S.P[id].joinedAt || 0);
const people = () => Object.keys(S.P).filter(id => !S.P[id].left && !removed(id)).sort((a, b) => (S.P[a].joinedAt || 0) - (S.P[b].joinedAt || 0));
const joined = () => !!S.P[S.uid] && !S.P[S.uid].left && !removed(S.uid);
const isHost = () => !!S.G && S.G.hostId === S.uid;
const here = id => !!S.P[id] && !S.P[id].left && !(S.G.out || {})[id];
const active = () => S.G.order.filter(here);
const rec = id => { const p = S.P[id]; return p && p.gid === S.G.gid ? p : {}; };
const putOf = id => rec(id).put || '';
const caughtUp = id => putOf(id).length >= S.G.letters.length;
const finished = id => putOf(id).length >= S.G.called && (!S.G.own || !!rec(id).done);
const list = ids => { const n = ids.map(id => id === S.uid ? 'you' : nameOf(id)); return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; };
const count = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');

let toastTimer;
function toast(t) { let e = $('toast'); if (!e) document.body.append(e = h('div', { id: 'toast', role: 'status' })); e.textContent = t; clearTimeout(toastTimer); toastTimer = setTimeout(() => e.remove(), 5000); }
function fail(e) {
  console.error(e);
  toast(/permission/i.test(e && (e.code || '') + e.message) ? 'The database refused that. If this is the first game, the Firebase rules may need updating.' : 'That didn\'t save. Check your connection and try again.');
  paint();
}
// Two phones can try to move the game on at once. The rules accept one, and the other can be ignored (quiet).
function writeGame(patch, quiet) {
  const G = Object.assign({}, S.G, patch);
  return roomRef('game').set({ rev: S.rev + 1, json: JSON.stringify(G) }).catch(quiet ? () => {} : fail);
}
const savePlayer = patch => roomRef('players/' + S.uid).set(Object.assign({ name: cleanName(S.nick), joinedAt: Date.now(), online: true }, S.P[S.uid] || {}, patch)).catch(fail);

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
  if (joined()) roomRef('players/' + S.uid).update({ left: true, online: false });
  listeners.forEach(f => f()); listeners = [];
  Object.assign(S, { room: '', G: null, P: {}, rev: 0, codeIn: '' });
  store.set('room', ''); history.replaceState(null, '', location.pathname); dlg.close(); paint();
}
function noName() { S.nick = cleanName(S.nick); if (S.nick) { store.set('name', S.nick); return false; } toast('Add your name first.'); return true; }
const lobby = () => ({ v: 1, hostId: S.uid, phase: 'lobby', ownOn: store.get('ownOn', true), peek: store.get('peek', false), past: [], games: 0 });
async function hostRoom() {
  if (S.busy || noName()) return;
  S.busy = true; paint();
  try {
    let code; do code = Array.from({ length: 4 }, () => 'BCDFGHJKLMNPQRSTVWXZ'[Math.random() * 20 | 0]).join(''); while ((await db.ref(ROOT + 'rooms/' + code + '/meta').get()).exists());
    await db.ref(ROOT + 'rooms/' + code + '/meta').set({ made: Date.now(), by: S.uid });
    S.room = code; S.P = {}; S.rev = 0; S.G = lobby();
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
      const ref = db.ref(ROOT + 'rooms/' + code + '/players/' + S.uid), mine = (await ref.get()).val(), g = (await db.ref(ROOT + 'rooms/' + code + '/game').get()).val();
      if (mine && g && (JSON.parse(g.json).removed || {})[S.uid] === (mine.joinedAt || 0)) mine.joinedAt = Date.now();      // removed by the host, and now back
      await ref.set(Object.assign({ joinedAt: Date.now() }, mine || {}, { name: S.nick, left: null, online: true }));
      watch(code);
    }
  } catch (e) { fail(e); }
  S.busy = false; paint();
}

/* ---------- Play ---------- */
function remove(id) {
  if (S.P[id].online !== false && !confirm('Remove ' + nameOf(id) + '? They can join again with the code.')) return;
  writeGame({ removed: Object.assign({}, S.G.removed, { [id]: S.P[id].joinedAt || 0 }) });
}
function start() {
  const ids = people().slice(0, Q.MAX), games = (S.G.games || 0) + 1;
  if (ids.length < Q.MIN) return toast('You need at least 2 players.');
  const k = S.G.first == null ? Math.random() * ids.length | 0 : (S.G.first + 1) % ids.length, sp = Q.split(ids.length, S.G.ownOn);
  writeGame({ phase: 'play', gid: 'g' + Date.now().toString(36), games, first: k, order: ids.slice(k).concat(ids.slice(0, k)), called: sp.called, own: sp.own, letters: '', out: null, final: null, past: pastNow() });
}
const pastNow = () => { const G = S.G; if (!G.final) return G.past || []; const o = {}; for (const id in G.final) o[id] = total(G.final[id]); return (G.past || []).concat(o); };
const total = grid => Q.scoreGrid([...grid], DICT).total;
const callerNow = () => S.G.letters.length < S.G.called ? Q.callerOf(S.G.order, S.G.letters.length, here) : null;
function call() {
  if (!S.letter || callerNow() !== S.uid || !active().every(caughtUp)) return;
  const L = S.letter; S.letter = ''; writeGame({ letters: S.G.letters + L, by: S.uid });
}
function place() {
  const put = putOf(S.uid);
  if (S.sel == null || put.length >= S.G.letters.length || put.includes(Q.code(S.sel))) return;
  const c = S.sel; S.sel = null; savePlayer({ gid: S.G.gid, put: put + Q.code(c), own: null, done: null });
}
function finish() {
  const own = Object.keys(S.own).map(c => Q.code(+c) + S.own[c]).join('');
  if (own.length !== S.G.own * 2) return;
  savePlayer({ own, done: true });
}
// When every grid is full, the first phone to notice writes them down, so later comings and goings can't change the result.
let ending;
function maybeEnd() {
  const G = S.G; if (!G || G.phase !== 'play' || !joined()) return;
  const ids = active(); if (!ids.length || !ids.every(finished)) return;
  clearTimeout(ending);
  ending = setTimeout(() => {
    if (!S.G || S.G.phase !== 'play' || !active().every(finished)) return;
    const final = {}; active().forEach(id => { final[id] = Q.gridOf(S.G.letters, putOf(id), rec(id).own).join(''); });
    const names = {}; active().forEach(id => { names[id] = nameOf(id); });
    writeGame({ phase: 'end', final, names }, true);
  }, ids[0] === S.uid ? 300 : 1500);
}

// Pencil marks: small letters in the margin of a square, like sudoku notes. They stay on this phone and never count.
const MARKS = 6;
const marks = () => { const m = store.get('pencil', null); return m && S.G && m.gid === S.G.gid ? m.at : {}; };
function pencilIn(c) {
  if (S.sel == null || putOf(S.uid).includes(Q.code(S.sel))) return;
  const at = marks(), was = at[S.sel] || '', now = was.includes(c) ? was.replace(c, '') : was + c;
  if (now.length > MARKS) return toast('A square holds ' + MARKS + ' pencil marks. Tap one of its letters again to rub it out.');
  if (now) at[S.sel] = now; else delete at[S.sel];
  store.set('pencil', { gid: S.G.gid, at }); paint();
}

/* ---------- Pieces ---------- */
const KEYS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'];
const keyboard = (picked, fn, off) => h('div', { class: 'keys', role: 'group', 'aria-label': 'Letters' }, KEYS.map(r => h('div', null, [...r].map(c => h('button', { type: 'button', 'data-k': c, 'aria-pressed': String(picked.includes(c)), disabled: off, onclick: () => fn(c), text: c })))));
const pressKey = c => { S.letter = c; paint(); };
const where = c => 'Row ' + (Math.floor(c / 5) + 1) + ', column ' + (c % 5 + 1);
const nameField = () => [h('label', { for: 'nick', text: 'Your name' }), h('input', { id: 'nick', maxlength: 16, autocomplete: 'nickname', value: S.nick, oninput: e => { S.nick = e.target.value; } })];
const points = () => h('div', { class: 'sq' }, [[3, 9, 'nine'], [4, 16, 'sixteen'], [5, 25, 'twentyfive']].map(([n, p, c]) => h('div', null, h('i', { style: '--n:' + n + ';--c:var(--' + c + ')' }), p + ' points', h('small', { text: n + ' letters' }))));
const rules = () => [h('ol', null,
    h('li', { text: 'Take turns to call out any letter. Repeats are fine.' }),
    h('li', { text: 'Everyone puts each letter somewhere in their own grid. Once it\'s in, it stays.' }),
    h('li', { text: 'To plan ahead, tap an empty square and then any letters. They go in small, like sudoku notes, and only you see them. Tap a letter again to rub it out.' }),
    h('li', { text: 'When the grid is full, words read across and down score:' })),
  points(),
  h('p', { text: 'A word inside a longer one doesn\'t count: STONE scores 25, with nothing extra for TON or ONE. Two 3-letter words can share one letter: SPANY gives SPA and ANY, for 18.' }),
  h('p', { class: 'soft', text: 'Words are checked against a Scrabble-style list with some obscure entries. You don\'t have to spot a word for it to score.' })];
function shareText(n, own) {
  const s = Q.split(n, own), who = count(n, 'player');
  if (s.own) return 'With ' + who + ', you each call ' + count(s.each, 'letter') + ', then fill your last ' + (s.own === 1 ? 'square with a letter' : s.own + ' squares with letters') + ' of your own choice.';
  return 'With ' + who + ', ' + (s.extra ? 'all 25 letters are called. ' + (s.extra === 1 ? 'One of you calls ' + (s.each + 1) : s.extra + ' of you call ' + (s.each + 1)) + ', and the rest ' + s.each + '.' : 'you each call ' + s.each + ' letters, so there are none left over.');
}

/* ---------- Screens ---------- */
function vHome() {
  const invited = (location.hash.slice(1).match(/^[A-Za-z]{4}$/) || [''])[0].toUpperCase();
  if (invited && !S.codeIn) S.codeIn = invited;
  return [h('h1', { text: '25 Letter Squares' }), h('p', null, h('span', { class: 'lead', text: 'Everyone gets the same letters. Fit them into your own grid and make the most words.' })),
    h('div', { class: 'box' }, invited && h('h2', { text: 'Join room ' + invited }), nameField(),
      h('form', { class: 'duo', onsubmit: e => { e.preventDefault(); joinRoom(S.codeIn); } }, h('div', null, h('label', { for: 'code', text: 'Room code' }), h('input', { id: 'code', maxlength: 4, autocomplete: 'off', autocapitalize: 'characters', value: S.codeIn, oninput: e => { S.codeIn = e.target.value; } })), h('button', { class: 'btn', disabled: S.busy, text: 'Join' })),
      !invited && h('button', { class: 'btn ghost', onclick: hostRoom, disabled: S.busy, text: 'Start a new room' })),
    h('div', { class: 'box' }, h('h2', { text: 'How to play' }), rules())];
}
async function share(e) {
  const url = location.origin + location.pathname + '#' + S.room, b = e.currentTarget;
  try { if (navigator.share) await navigator.share({ title: '25 Letter Squares', text: 'Play 25 Letter Squares with me. Room ' + S.room, url }); else { await navigator.clipboard.writeText(url); b.textContent = 'Link copied'; } } catch (x) { if (x.name !== 'AbortError') b.textContent = url; }
}
const nameList = () => h('ul', { class: 'names' }, people().map(id => h('li', { class: S.P[id].online === false && 'away' }, nameOf(id), id === S.G.hostId && ' (host)', S.P[id].online === false && ' (away)', isHost() && id !== S.uid && h('button', { type: 'button', class: 'rm', 'aria-label': 'Remove ' + nameOf(id), onclick: () => remove(id), text: '×' }))));
const joinBox = t => h('div', { class: 'box' }, h('p', { text: t }), nameField(), h('button', { class: 'btn', style: 'margin-top:12px', onclick: () => joinRoom(S.room), text: 'Join' }));
function vLobby() {
  const G = S.G, n = people().length, opt = (v, t) => h('button', { 'aria-pressed': String(G.ownOn === v), 'data-own': String(v), onclick: () => { store.set('ownOn', v); writeGame({ ownOn: v }); }, text: t }),
    see = (v, t) => h('button', { 'aria-pressed': String(!!G.peek === v), 'data-peek': String(v), onclick: () => { store.set('peek', v); writeGame({ peek: v }); }, text: t });
  return [h('div', { class: 'box' }, h('h2', { text: 'Room code' }), h('p', { class: 'roomcode', text: S.room }), h('button', { class: 'btn ghost', onclick: share, text: 'Share the link' }),
      h('h3', { text: 'Players' }), nameList()),
    !joined() ? joinBox(removed(S.uid) ? 'The host removed you from the lobby. You can join again.' : 'Add your name to play.') : h('div', { class: 'box' },
      isHost() ? [h('h2', { text: 'Leftover letters' }), h('p', { class: 'soft', text: 'When 25 doesn\'t divide evenly between you, who picks the rest?' }), h('div', { class: 'seg' }, opt(true, 'Everyone picks their own'), opt(false, 'Keep calling them')),
        h('h2', { style: 'margin-top:20px', text: 'Other players\' grids' }), h('div', { class: 'seg' }, see(false, 'Hidden until the end'), see(true, 'Visible during play'))] : h('p', { text: 'Waiting for ' + nameOf(G.hostId) + ' to start.' }),
      h('p', { style: 'margin:12px 0', 'data-role': 'split', text: n < 2 ? 'You need at least 2 players.' : shareText(Math.min(n, Q.MAX), G.ownOn) + (G.peek ? ' You can see each other\'s grids as you play.' : ' Grids stay hidden until the end.') }),
      n > Q.MAX && h('p', { text: 'Only the first ' + Q.MAX + ' people to join will play.' }),
      isHost() && h('button', { class: 'btn', onclick: start, disabled: n < 2, text: 'Start the game' })),
    h('div', { class: 'box' }, h('h2', { text: 'How to play' }), rules())];
}
function vPlay() {
  const G = S.G, me = S.uid, playing = G.order.includes(me) && here(me);
  if (!joined()) return [joinBox(G.order.includes(me) ? 'Come back in and you\'ll place the letters you missed.' : 'A game is under way. Join now to play the next one.')];
  if (!playing) {
    const wasOut = G.order.includes(me);
    return [h('div', { class: 'box' }, h('h2', { text: wasOut ? 'They carried on without you' : 'A game is under way' }), h('p', { text: wasOut ? 'Come back in and you\'ll place the letters you missed.' : 'You\'ll be in the next one. ' + G.letters.length + ' of ' + G.called + ' letters have been called.' }),
      wasOut && h('button', { class: 'btn', onclick: () => writeGame({ out: Object.assign({}, G.out, { [me]: null }) }), text: 'Rejoin' }))];
  }
  const put = putOf(me), ownStage = put.length >= G.called && G.own > 0, done = finished(me), behind = put.length < G.letters.length, letter = behind ? G.letters[put.length] : '';
  const grid = Q.gridOf(G.letters, put, rec(me).own);
  if (ownStage && !done) for (const c in S.own) grid[c] = S.own[c];
  const slow = active().filter(id => !caughtUp(id)), caller = callerNow(), empties = grid.map((x, c) => x ? -1 : c).filter(c => c >= 0);
  if (ownStage && !done && S.sel == null && empties.length) S.sel = empties[0];
  const plan = marks(), marked = !done && !ownStage;
  const canTap = c => done ? false : ownStage ? !put.includes(Q.code(c)) : !grid[c];
  let big, small, dock, button;
  if (done) {
    big = 'Your grid is full'; small = 'Waiting for ' + list(active().filter(id => !finished(id)));
  } else if (ownStage) {
    const left = G.own - Object.keys(S.own).length;
    big = G.own === 1 ? 'Choose your own last letter' : 'Choose your own last ' + G.own + ' letters'; small = left ? 'Tap a square, then a letter.' : 'Change any of them until you finish.';
    dock = [keyboard(S.own[S.sel] || '', c => { if (S.sel == null) return; S.own[S.sel] = c; const next = Array.from({ length: 25 }, (_, i) => i).find(i => !put.includes(Q.code(i)) && !S.own[i]); if (next != null) S.sel = next; paint(); }),
      h('button', { class: 'btn', onclick: finish, disabled: left > 0, text: 'Finish my grid' })];
  } else if (behind) {
    const missed = G.letters.length - put.length;
    big = 'Place the ' + letter; small = missed > 1 ? 'You have ' + missed + ' letters to catch up on.' : 'Letter ' + G.letters.length + ' of ' + G.called + ', called by ' + (G.by === me ? 'you' : nameOf(G.by));
    button = h('button', { class: 'btn', onclick: place, disabled: S.sel == null, text: S.sel == null ? 'Tap a square' : 'Put ' + letter + ' here' });
  } else if (slow.length) {
    big = 'Waiting for ' + list(slow); small = caller === me ? 'You call the next letter.' : caller ? nameOf(caller) + ' calls the next letter.' : 'That was the last called letter.';
  } else if (caller === me) {
    big = 'Your turn to call a letter'; small = 'Letter ' + (G.letters.length + 1) + ' of ' + G.called;
    button = S.sel != null ? h('button', { class: 'btn', onclick: () => { S.sel = null; paint(); }, text: S.letter ? 'Back to calling ' + S.letter : 'Choose a letter to call' })
      : h('button', { class: 'btn', onclick: call, disabled: !S.letter, text: S.letter ? 'Call ' + S.letter : 'Pick a letter' });
  } else { big = nameOf(caller) + ' is choosing a letter'; small = 'Letter ' + (G.letters.length + 1) + ' of ' + G.called; }
  // One keyboard, always there. With a square picked it pencils into that square; otherwise the next caller chooses with it.
  if (marked) {
    const picked = S.sel != null, calling = caller === me && !behind;
    dock = [picked ? keyboard(plan[S.sel] || '', pencilIn) : keyboard(calling ? S.letter : '', pressKey, !calling), button];
    if (picked && !behind) small = 'Letters go in the yellow square as pencil marks.';
    else if (!picked && !behind && !calling && !Object.keys(plan).length) small = 'Tap a square to pencil in ideas while you wait.';
  }
  const lastCell = put.length ? Q.cell(put[put.length - 1]) : -1;
  const holdUps = (done ? active().filter(id => !finished(id)) : slow.length ? slow : [caller]).filter(id => id && id !== me && S.P[id].online === false);
  return [h('div', { class: 'say' }, h('span', { class: 'big', text: big }), h('span', { class: 'soft', text: small })),
    h('div', { class: 'grid', role: 'group', 'aria-label': 'Your grid' }, grid.map((x, c) => {
      const sel = S.sel === c && canTap(c), show = x || (sel && behind ? letter : ''), m = x ? '' : plan[c] || '', hint = behind && m.includes(letter);
      return h('button', { type: 'button', 'data-c': c, class: [sel && 'sel', !sel && c === lastCell && 'last', ownStage && !put.includes(Q.code(c)) && 'mine', hint && !sel && 'match'].filter(Boolean).join(' ') || null, disabled: !canTap(c), 'aria-pressed': canTap(c) ? String(sel) : null,
        'aria-label': where(c) + ', ' + (show || 'empty') + (m ? ', pencilled ' + [...m].join(' ') : ''), onclick: () => { S.sel = sel && !ownStage ? null : c; paint(); } },
      h('span', { class: m ? 'ink small' : 'ink', text: show }), m && h('span', { class: 'marks', 'aria-hidden': 'true' }, [...m].map(k => h('i', { class: hint && k === letter && 'now', text: k }))));
    })),
    h('div', { class: 'dock' }, dock, holdUps.map(id => h('button', { class: 'link', onclick: () => writeGame({ out: Object.assign({}, G.out, { [id]: true }) }), text: nameOf(id) + ' has dropped out. Carry on without them' }))), G.peek && peekGrids(put.length, done)];
}
// Other players' grids, when the host has turned them on. A letter you haven't placed yet stays hidden, so nobody can wait and copy.
const peekGrids = (n, done) => h('div', { class: 'peeks' }, active().filter(id => id !== S.uid).map(id => {
  const g = Q.gridOf(S.G.letters, putOf(id).slice(0, n), done && finished(id) ? rec(id).own : '');
  return h('div', { 'data-peek-id': id }, h('b', { text: nameOf(id) }), h('div', { class: 'grid', role: 'img', 'aria-label': nameOf(id) + '\'s grid: ' + [0, 1, 2, 3, 4].map(r => g.slice(r * 5, r * 5 + 5).map(x => x || 'blank').join(' ')).join(', ') }, g.map(x => h('div', { text: x }))));
}));
function vEnd() {
  const G = S.G, nm = id => (G.names && G.names[id]) || nameOf(id);
  const rows = Object.keys(G.final).map(id => Object.assign({ id, grid: [...G.final[id]] }, Q.scoreGrid([...G.final[id]], DICT))).sort((a, b) => b.total - a.total || (a.id === S.uid ? -1 : 0));
  const top = rows[0].total, winners = rows.filter(r => r.total === top), wins = {};
  pastNow().forEach(g => { const m = Math.max(...Object.values(g)); for (const id in g) if (g[id] === m) wins[id] = (wins[id] || 0) + 1; });
  const w = winners.map(r => r.id === S.uid ? 'You' : nm(r.id));
  const title = w.length === 1 ? (w[0] === 'You' ? 'You win!' : w[0] + ' wins!') : w.sort((a, b) => (b === 'You') - (a === 'You')).join(' and ') + ' tie!';
  const card = r => {
    const pick = S.show[r.id], hit = new Set(pick == null ? [] : r.lines[pick].words.flatMap(x => Q.lineCells(pick).slice(x.at, x.at + x.len)));
    const pt = i => { const l = r.lines[i]; return l.points ? h('button', { type: 'button', class: 'pt p' + l.points, 'aria-pressed': String(pick === i), 'aria-label': l.words.map(x => x.word).join(' and ') + ', ' + l.points + ' points', onclick: () => { S.show[r.id] = pick === i ? null : i; paint(); } }, h('span', { text: l.points })) : h('div', { class: 'pt nil', text: '0' }); };
    const words = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(i => r.lines[i]).filter(l => l.points).sort((a, b) => b.points - a.points);
    return h('div', { class: 'box', 'data-id': r.id }, h('div', { class: 'pname' }, h('h2', { text: r.id === S.uid ? 'Your grid' : nm(r.id) }), h('b', { text: count(r.total, 'point') })),
      h('div', { class: 'res' }, h('div', { class: 'grid' }, r.grid.map((x, c) => h('div', { class: hit.has(c) && 'hit', text: x }))), h('div', { class: 'side' }, [0, 1, 2, 3, 4].map(pt)), h('div', { class: 'foot' }, [5, 6, 7, 8, 9].map(pt))),
      h('p', { class: 'found' }, words.length ? words.map((l, i) => [i ? ', ' : '', h('b', { class: 'p' + l.points, text: l.words.map(x => x.word).join(' + ') + ' ' + l.points })]) : 'No words this time.'));
  };
  return [h('h1', { text: title }),
    h('div', { class: 'box' }, h('ol', { class: 'rank' }, rows.map(r => h('li', null, h('b', { text: r.id === S.uid ? 'You' : nm(r.id) }), G.games > 1 && h('span', { class: 'soft', text: count(wins[r.id] || 0, 'win') }), h('b', { text: r.total })))),
      !joined() ? null : isHost() ? h('div', { style: 'margin-top:14px' }, h('button', { class: 'btn', onclick: start, disabled: people().length < 2, text: 'Play again' }), h('button', { class: 'btn ghost', onclick: () => writeGame({ phase: 'lobby', past: pastNow(), final: null }), text: 'Back to the lobby' })) : h('p', { class: 'soft', style: 'margin:12px 0 0', text: 'Waiting for ' + nameOf(G.hostId) + ' to start another.' })),
    !joined() && joinBox('Add your name to play the next one.'),
    h('p', { class: 'soft' }, h('span', { class: 'lead', text: 'Tap a score to see its words in the grid.' })), rows.map(card)];
}

/* ---------- Painting ---------- */
let said = '';
function paint() {
  const G = S.G, inPlay = G && S.room && G.phase === 'play', put = inPlay ? putOf(S.uid) : '';
  // Anything half-chosen belongs to one moment of one game
  const now = [S.room, G && G.gid, G && G.phase, inPlay && put.length].join();
  if (now !== stage) { stage = now; S.sel = null; S.own = {}; S.show = {}; if (!inPlay) S.letter = '';
    // a single letter pencilled into one of the last squares is a good first guess at your own letter
    if (inPlay && G.own && put.length >= G.called) { const m = marks(); for (const c in m) if (m[c].length === 1 && !put.includes(Q.code(+c))) S.own[c] = m[c]; }
    if (inPlay || (G && G.phase === 'end')) scrollTo(0, 0); }
  $('status').textContent = S.room && !S.online ? 'Reconnecting…' : '';
  const view = !S.ready || (S.room && !G) ? [h('p', { class: 'wait', text: S.notice || 'Connecting…' })] : !S.room ? vHome() : { lobby: vLobby, play: vPlay, end: vEnd }[G.phase]();
  const f = document.activeElement, key = f && (f.id ? '#' + f.id : f.dataset.k ? '[data-k="' + f.dataset.k + '"]' : f.dataset.c ? '[data-c="' + f.dataset.c + '"]' : ''), at = f && f.selectionStart;
  app.replaceChildren(...view.flat(3).filter(Boolean));
  if (key && !dlg.open) { const e = app.querySelector(key); if (e) { e.focus({ preventScroll: true }); if (at != null && e.setSelectionRange) e.setSelectionRange(at, at); } }
  const line = app.querySelector('.say .big, h1'); if (inPlay && line && line.textContent !== said) $('live').textContent = said = line.textContent;
  maybeEnd(); awake(!!inPlay);
}
// Keep the screen on during a game, so waiting for someone doesn't lock your phone
let lock = null;
async function awake(want) {
  if (!navigator.wakeLock || document.visibilityState !== 'visible') return;
  if (want && !lock) { lock = 'asking'; try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { lock = null; } }
  else if (!want && lock && lock.release) { lock.release(); lock = null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.G) awake(S.G.phase === 'play'); });

/* ---------- Menu, with playtest notes for Claude ---------- */
$('menuBtn').onclick = () => {
  const G = S.G, btn = (t, fn, c) => h('button', { class: 'btn ' + (c || 'ghost'), onclick: fn, text: t }), note = h('textarea', { id: 'note', maxlength: 1000, rows: 3 });
  const save = () => { const text = note.value.trim(); if (!text) return; if (!S.uid) return toast('Notes need a connection first.');
    db.ref(ROOT + 'notes/n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)).set({ text, name: cleanName(S.nick), at: Date.now(), room: S.room || null, gid: G && G.gid || null }).then(() => { note.value = ''; toast('Note saved.'); }, fail); };
  dlg.replaceChildren(h('h2', { text: 'How to play' }), rules(),
    S.room && G ? h('p', { text: 'Room ' + S.room + '. ' + (G.phase === 'play' ? shareText(G.order.length, G.ownOn) : '') }) : '',
    S.room && G && joined() && !isHost() ? btn('Take over as host', () => { writeGame({ hostId: S.uid }); dlg.close(); }) : '',
    S.room && G && isHost() && G.phase === 'play' ? btn('Abandon this game', () => { if (confirm('End this game for everyone, with no scores?')) { writeGame({ phase: 'lobby', final: null }); dlg.close(); } }) : '',
    S.room ? btn('Leave the room', () => { if (confirm('Leave this room? You can come back with the code ' + S.room + '.')) leave(); }) : '',
    h('h3', null, h('label', { for: 'note', text: 'Note for Claude' })), h('p', { class: 'soft', text: 'Anything broken, unfair or fun. Notes are public, so leave personal details out.' }), note, h('div', { style: 'height:8px' }), btn('Save note', save),
    h('p', { style: 'margin:14px 0' }, h('a', { href: '/', text: 'Games cupboard' })), btn('Close', () => dlg.close(), ' '));
  dlg.showModal();
};

/* ---------- Boot ---------- */
paint();
firebase.auth().onAuthStateChanged(async u => {
  if (!u) return firebase.auth().signInAnonymously().catch(() => { S.notice = 'Couldn\'t connect. Check your internet and reload.'; paint(); });
  if (S.uid) return;
  S.uid = u.uid;
  const back = (location.hash.slice(1).match(/^[A-Za-z]{4}$/) || [''])[0].toUpperCase() || store.get('room', '');
  if (back) try { const mine = (await db.ref(ROOT + 'rooms/' + back + '/players/' + S.uid).get()).val(); if (mine && !mine.left) { S.P = { [S.uid]: mine }; watch(back); } } catch {}
  S.ready = true; paint();
});
window.addEventListener('hashchange', () => { if (!S.room) paint(); });
})();
