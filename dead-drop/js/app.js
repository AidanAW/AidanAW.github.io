// Dead Drop on phones: rooms, syncing and screens. The rules live in rules.js.
//
// Firebase Realtime Database, under deaddrop/. Values marked JSON are strings.
//   rooms/CODE/meta          { made, by }   'by' is the host, whose phone runs the game
//   rooms/CODE/players/UID   { name, joinedAt, online, left, at }   'at' says how far they've got, so others can see who's thinking
//   rooms/CODE/game          { rev, json }  what everyone may see. Only the host writes it.
//   secret/CODE/UID          JSON  a player's team, cards and radio phrases. Only they and the host can read it.
//   secret/CODE/_deal        JSON  the whole deal, for the host's phone
//   inbox/CODE/UID           JSON  a player's phrase, question, answers and orders. Only they and the host can read it.
//   notes/ID, logs/ID        playtest notes, and a record of each finished game without names
//
// The host's phone could in principle look at the secrets, but it never shows them.
(function () {
const R = window.DeadDrop, ROOT = 'deaddrop/', SEATS = 4;
firebase.initializeApp(window.FIREBASE_CONFIG);
const db = firebase.database(), $ = id => document.getElementById(id), app = $('app'), tabs = $('tabs'), dlg = $('dlg');
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('deaddrop.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('deaddrop.' + k, JSON.stringify(v)); } catch {} },
};
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const k in props || {}) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(4)) if (c != null && c !== false && c !== '') e.append(c);
  return e;
}
const parse = v => { try { return JSON.parse(v) || {}; } catch { return {}; } };

/* ---------- State ---------- */
const S = { uid: null, ready: false, online: true, room: '', hostId: '', G: null, rev: 0, P: {}, secret: {}, box: {}, secrets: {}, boxes: {}, dict: null,
  nick: store.get('name', ''), codeIn: '', busy: false, notice: '', tab: 'table', phrase: '', pick: null, say: null, burn: null, home: null, sel: null };
let listeners = [], stage = '';
const ref = p => db.ref(ROOT + p), roomRef = p => ref('rooms/' + S.room + (p ? '/' + p : ''));
const cleanName = v => String(v || '').trim().slice(0, 14);
const nameOf = id => (S.G && S.G.names && S.G.names[id]) || (S.P[id] && S.P[id].name) || 'Someone';
// The host can remove people from the lobby. G.removed holds the joinedAt of the visit that was ended, so joining again undoes it.
const removed = id => !!S.P[id] && !!S.G && (S.G.removed || {})[id] === (S.P[id].joinedAt || 0);
const people = () => Object.keys(S.P).filter(id => !S.P[id].left && !removed(id)).sort((a, b) => (S.P[a].joinedAt || 0) - (S.P[b].joinedAt || 0));
const joined = () => !!S.P[S.uid] && !S.P[S.uid].left && !removed(S.uid), isHost = () => !!S.uid && S.hostId === S.uid;
const gid = () => S.G && S.G.gid;
const me = () => (S.secret.gid === gid() ? S.secret : {}), box = () => (S.box.gid === gid() ? S.box : { gid: gid() });
const inGame = () => !!S.G && (S.G.order || []).includes(S.uid), others = () => S.G.order.filter(u => u !== S.uid);
const list = ids => { const n = ids.map(id => (id === S.uid ? 'you' : nameOf(id))); return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; };
const did = (id, step) => ((S.P[id] || {}).at || '').split(' ').includes(gid() + ':' + step);
const waitingOn = step => S.G.order.filter(id => !did(id, step));
const pic = (id, alt) => h('img', { src: 'img/' + id + '.svg', alt: alt ?? '', draggable: 'false' });

let toastTimer;
function toast(t) { let e = $('toast'); if (!e) document.body.append(e = h('div', { id: 'toast', role: 'status' })); e.textContent = t; clearTimeout(toastTimer); toastTimer = setTimeout(() => e.remove(), 5000); }
function fail(e) {
  console.error(e);
  toast(/permission/i.test(e && (e.code || '') + e.message) ? 'The database refused that. If this is the first game, the Firebase rules may need updating.' : 'That didn\'t save. Check your connection and try again.');
  paint();
}
// Send something to the host's phone, and note publicly that this step is done (never what was sent)
function send(patch, step, undo) {
  S.box = Object.assign({}, box(), patch);
  const at = ((S.P[S.uid] || {}).at || '').split(' ').filter(x => x.startsWith(gid() + ':') && x !== gid() + ':' + step);
  if (!undo) at.push(gid() + ':' + step);
  paint();
  return ref('inbox/' + S.room + '/' + S.uid).set(JSON.stringify(S.box)).then(() => roomRef('players/' + S.uid).update({ at: at.join(' ') })).catch(fail);
}

/* ---------- Rooms ---------- */
function on(r, fn, quiet) { const cb = s => fn(s.val()); r.on('value', cb, () => { if (!quiet) { S.notice = 'Lost touch with the room. Reload the page to try again.'; paint(); } }); listeners.push(() => r.off('value', cb)); }
function stop() { listeners.forEach(f => f()); listeners = []; Object.assign(S, { G: null, rev: 0, P: {}, secret: {}, box: {}, secrets: {}, boxes: {} }); }
async function watch(code) {
  const meta = (await ref('rooms/' + code + '/meta').get()).val();
  if (!meta) return false;
  stop(); S.room = code; S.hostId = meta.by; store.set('room', code); history.replaceState(null, '', '#' + code);
  on(roomRef('players'), v => { S.P = v || {}; paint(); });
  on(roomRef('game'), v => { if (v && v.rev < S.rev) { if (isHost() && !saving) resend(); return; } S.G = v ? parse(v.json) : null; S.rev = v ? v.rev : 0; paint(); tick(); });
  on(ref('secret/' + code + '/' + S.uid), v => { S.secret = parse(v); paint(); });
  on(ref('inbox/' + code + '/' + S.uid), v => { S.box = parse(v); paint(); });
  if (isHost()) {
    on(ref('secret/' + code), v => { S.secrets = v || {}; tick(); });
    on(ref('inbox/' + code), v => { S.boxes = v || {}; tick(); });
  }
  on(db.ref('.info/connected'), v => {
    S.online = !!v;
    if (v) { const r = roomRef('players/' + S.uid + '/online'); r.onDisconnect().set(false); if (joined()) r.set(true); }
    paint();
  });
  return true;
}
function leave() {
  if (joined()) roomRef('players/' + S.uid).update({ left: true, online: false });
  stop(); S.room = ''; S.codeIn = ''; store.set('room', ''); history.replaceState(null, '', location.pathname); dlg.close(); paint();
}
function noName() { S.nick = cleanName(S.nick); if (S.nick) { store.set('name', S.nick); return false; } toast('Add your name first.'); return true; }
async function hostRoom() {
  if (S.busy || noName()) return;
  S.busy = true; paint();
  try {
    let code; do code = Array.from({ length: 4 }, () => 'BCDFGHJKLMNPQRSTVWXZ'[Math.random() * 20 | 0]).join(''); while ((await ref('rooms/' + code + '/meta').get()).exists());
    await ref('rooms/' + code + '/meta').set({ made: Date.now(), by: S.uid });
    await ref('rooms/' + code + '/players/' + S.uid).set({ name: S.nick, joinedAt: Date.now(), online: true });
    await ref('rooms/' + code + '/game').set({ rev: 1, json: JSON.stringify({ phase: 'lobby', games: 0 }) });
    await watch(code);
  } catch (e) { fail(e); }
  S.busy = false; paint();
}
async function joinRoom(code) {
  code = String(code || '').toUpperCase().replace(/[^A-Z]/g, '');
  if (S.busy || noName()) return;
  if (code.length !== 4) return toast('Room codes have 4 letters.');
  S.busy = true; paint();
  try {
    if (!(await ref('rooms/' + code + '/meta').get()).exists()) toast('There\'s no room called ' + code + '.');
    else {
      const r = ref('rooms/' + code + '/players/' + S.uid), mine = (await r.get()).val(), g = (await ref('rooms/' + code + '/game').get()).val();
      if (mine && g && (JSON.parse(g.json).removed || {})[S.uid] === (mine.joinedAt || 0)) mine.joinedAt = Date.now();      // removed by the host, and now back
      await r.set(Object.assign({ joinedAt: Date.now() }, mine || {}, { name: S.nick, left: null, online: true }));
      await watch(code);
    }
  } catch (e) { fail(e); }
  S.busy = false; paint();
}

/* ---------- The host's phone runs the game ---------- */
let saving = false;
async function publish(patch) {
  const G = Object.assign({}, S.G, patch); S.G = G; S.rev++;
  await roomRef('game').set({ rev: S.rev, json: JSON.stringify(G) });
}
// If the saved game is behind this phone (a save was lost), save it again.
let again = 0;
function resend() { const room = S.room; clearTimeout(again); again = setTimeout(async () => { if (S.room !== room || !S.G) return; const v = await roomRef('game').get().then(x => x.val()).catch(() => null); if (v && v.rev < S.rev && !saving && S.room === room) roomRef('game').set({ rev: S.rev, json: JSON.stringify(S.G) }).catch(fail); }, 1500); }
const boxOf = u => { const b = parse(S.boxes[u]); return b.gid === gid() ? b : {}; };
function remove(id) {
  if (S.P[id].online !== false && !confirm('Remove ' + nameOf(id) + '? They can join again with the code.')) return;
  publish({ removed: Object.assign({}, S.G.removed, { [id]: S.P[id].joinedAt || 0 }) }).catch(fail);
}
async function start() {
  const order = people().slice(0, SEATS);
  if (order.length < SEATS || saving || !isHost()) return;
  saving = true;
  try {
    const id = 'g' + Date.now().toString(36), D = R.deal(order), code = S.room, put = (u, v) => ref('secret/' + code + '/' + u).set(JSON.stringify(v));
    await put('_deal', { gid: id, D });
    for (const u of order) await put(u, { gid: id, team: D.who[u].team, hand: D.who[u].hand });
    await publish({ phase: 'write', gid: id, games: (S.G.games || 0) + 1, order: R.shuffle(order), names: Object.fromEntries(order.map(u => [u, S.P[u].name])), qs: [], final: null });
  } catch (e) { fail(e); }
  saving = false; paint(); tick();
}
// Looks at what everyone has sent, and moves the game on when it can
async function tick() {
  const G = S.G; if (!G || !isHost() || saving || !G.order || !['write', 'play', 'orders'].includes(G.phase)) return;
  const secret = parse(S.secrets._deal); if (secret.gid !== G.gid) return;
  const D = secret.D, all = f => G.order.every(u => f(boxOf(u), u)), qs = G.qs || [], i = qs.length - 1, cur = qs[i];
  const before = S.rev; saving = true;
  try {
    if (G.phase === 'write' && all(b => b.phrase)) {
      const radio = R.radio(D, Object.fromEntries(G.order.map(u => [u, boxOf(u).phrase]))), put = (u, v) => ref('secret/' + S.room + '/' + u).set(JSON.stringify(v));
      await put('_deal', { gid: G.gid, D, radio });
      for (const u of G.order) { const w = D.who[u]; await put(u, { gid: G.gid, team: w.team, hand: w.hand, phrase: radio[w.team].phrase, heard: radio[1 - w.team].spy === u ? radio[1 - w.team].phrase : null }); }
      await publish({ phase: 'play' });
    } else if (G.phase === 'play' && cur && !cur.a) {
      if (all(b => b.a && R.validA(cur.q, b.a['q' + i]))) {
        const a = {};
        for (const u of G.order) {   // one lie each: a second one is quietly put right
          const t = R.truth(cur.q, D.who[u].hand), used = qs.slice(0, i).some(x => x.a[u] !== R.truth(x.q, D.who[u].hand));
          a[u] = used ? t : boxOf(u).a['q' + i];
        }
        await publish({ qs: [...qs.slice(0, i), { ...cur, a }], phase: qs.length === SEATS ? 'orders' : 'play' });
      }
    } else if (G.phase === 'play' && qs.length < SEATS) {
      const u = G.order[qs.length], b = boxOf(u);
      if (R.validQ(b.q)) await publish({ qs: [...qs, { by: u, q: { k: b.q.k, x: b.q.x } }] });
    } else if (G.phase === 'orders' && secret.radio && all((b, u) => R.validOrders(D.who[u].hand, b.orders))) {
      const orders = Object.fromEntries(G.order.map(u => [u, boxOf(u).orders])), lies = {};
      for (const u of G.order) { const k = qs.findIndex(x => x.a[u] !== R.truth(x.q, D.who[u].hand)); lies[u] = k < 0 ? null : k; }
      const result = R.score(D, orders); await publish({ phase: 'end', final: { D, radio: secret.radio, orders, lies, pts: result.pts, lines: result.lines } });
      const seat = u => 'p' + (G.order.indexOf(u) + 1), key = o => Object.fromEntries(Object.keys(o).map(u => [seat(u), o[u]]));
      ref('logs/' + G.gid + S.room).set(JSON.stringify({ at: Date.now(), who: key(Object.fromEntries(G.order.map(u => [u, { ...D.who[u], ally: seat(D.who[u].ally) }]))), german: D.german, spies: D.spies, radio: secret.radio.map(r => ({ phrase: r.phrase, from: seat(r.from), spy: seat(r.spy) })), qs: qs.map(x => ({ by: seat(x.by), q: x.q, a: key(x.a) })), orders: key(orders), lies: key(lies), pts: result.pts })).catch(() => {});
    } else { saving = false; return; }
  } catch (e) { saving = false; return fail(e); }
  saving = false; if (S.rev !== before) { paint(); tick(); }   // only look again if something moved on
}

/* ---------- Your theory: private notes, kept on this phone ---------- */
const theory = () => { const t = store.get('theory', null); return t && t.gid === gid() ? t : { gid: gid(), claims: {}, ally: null, foes: [], lies: {} }; };
function think(fn) { const t = theory(); fn(t); store.set('theory', t); paint(); }
const believe = (u, id) => think(t => { (t.claims[u] = t.claims[u] || {})[id] = true; });
const answered = () => (S.G.qs || []).filter(x => x.a);
function dragFrom(e, id) {
  if (e.button) return;
  S.dragged = false;
  const x0 = e.clientX, y0 = e.clientY; let ghost = null;
  const row = ev => { const el = document.elementFromPoint(ev.clientX, ev.clientY); return el && el.closest('[data-row]'); };
  const move = ev => {
    if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 8) return;
    if (!ghost) document.body.append(ghost = h('img', { class: 'dragged', src: 'img/' + id + '.svg', alt: '' }));
    ghost.style.left = ev.clientX - 30 + 'px'; ghost.style.top = ev.clientY - 62 + 'px';
    const r = row(ev); app.querySelectorAll('.row').forEach(x => x.classList.toggle('over', x === r));
  };
  const end = ev => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
    if (!ghost) return;
    ghost.remove(); const r = ev.type === 'pointerup' && row(ev); S.sel = null; S.dragged = true;
    if (r) believe(r.dataset.row, id); else paint();
  };
  addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
}

/* ---------- Pieces ---------- */
const nameField = () => [h('label', { for: 'nick', text: 'Your name' }), h('input', { id: 'nick', maxlength: 14, autocomplete: 'nickname', value: S.nick, oninput: e => { S.nick = e.target.value; } })];
const btn = (t, fn, c, off) => h('button', { type: 'button', class: 'btn' + (c ? ' ' + c : ''), onclick: fn, disabled: off, text: t });
const short = q => (q.k === 'f' ? R.feature(q.x).chip.toLowerCase() : R.by(q.x).name);
const lineup = q => h('div', { class: 'sus' }, R.IDS.map(id => h('div', { class: R.matching(q, [id]).length ? 'on' : 'dim' }, pic(id), h('span', { text: R.by(id).name }))));
const answers = a => h('div', { class: 'ans' }, S.G.order.map(u => h('div', { class: a[u] === false ? 'no' : 'yes' }, u === S.uid ? 'You' : nameOf(u), h('b', { text: R.say(a[u]) }))));
const rules = () => [
  h('p', { text: 'Four players, two secret pairs: British and Soviet. You know your side, but not who your ally is.' }),
  h('h3', { text: 'Your three cards' }),
  h('ul', null, h('li', null, h('b', { text: 'The German: ' }), 'all four of you have them. Burn them.'), h('li', null, h('b', { text: 'Your spy: ' }), 'only your ally has them too. Bring them home.'), h('li', null, h('b', { text: 'A double agent: ' }), 'only one enemy has them too. Leave them alone.')),
  h('p', { text: 'Nobody tells you which is which. Who you share a card with tells you what it is.' }),
  h('h3', { text: 'How it goes' }),
  h('ol', null,
    h('li', { text: 'Everyone writes a phrase. One from each side is used. You and your ally both see yours, and so does one enemy.' }),
    h('li', { text: 'Saying your phrase means “my last answer was my lie”. It also shows your ally who you are, unless it was the enemy who said it.' }),
    h('li', { text: 'You each ask one question: how many of your cards have a feature, or whether you have a named suspect. Everyone answers at once in the app. You may lie in the app once per game.' }),
    h('li', { text: 'Between questions, talk. Out loud you can lie as much as you like.' }),
    h('li', { text: 'Then everyone secretly burns one of their cards and brings one home.' })),
  h('h3', { text: 'Scoring' }),
  h('ul', null, h('li', { text: 'Burn the German: 1 point.' }), h('li', { text: 'Bring your spy home: 1 point.' }), h('li', { text: 'Burn your own spy, or bring home a double agent: 1 point to the enemy.' })),
  h('p', { text: 'Partners’ points are added together. Most points wins.' })];

/* ---------- Screens ---------- */
function vHome() {
  const invited = (location.hash.slice(1).match(/^[A-Za-z]{4}$/) || [''])[0].toUpperCase();
  if (invited && !S.codeIn) S.codeIn = invited;
  return [h('h1', { class: 'logo', text: 'Dead Drop' }), h('div', { class: 'lineup' }, R.IDS.map(id => pic(id))),
    h('p', { text: 'Two pairs of spymasters, and you don’t know who’s on your side. Burn the German, and bring your own spy home.' }),
    h('div', { class: 'box' }, invited && h('h2', { text: 'Join room ' + invited }), nameField(),
      h('form', { class: 'duo', onsubmit: e => { e.preventDefault(); joinRoom(S.codeIn); } }, h('div', null, h('label', { for: 'code', text: 'Room code' }), h('input', { id: 'code', maxlength: 4, autocomplete: 'off', autocapitalize: 'characters', value: S.codeIn, oninput: e => { S.codeIn = e.target.value; } })), h('button', { class: 'btn', disabled: S.busy, text: 'Join' })),
      !invited && btn('Start a new room', hostRoom, 'ghost', S.busy)),
    h('div', { class: 'box paper' }, h('h2', { text: 'How to play' }), rules())];
}
async function share(e) {
  const url = location.origin + location.pathname + '#' + S.room, b = e.currentTarget;
  try { if (navigator.share) await navigator.share({ title: 'Dead Drop', text: 'Play Dead Drop with me. Room ' + S.room, url }); else { await navigator.clipboard.writeText(url); b.textContent = 'Link copied'; } } catch (x) { if (x.name !== 'AbortError') b.textContent = url; }
}
const joinBox = t => h('div', { class: 'box' }, h('p', { text: t }), nameField(), h('div', { style: 'height:12px' }), btn('Join', () => joinRoom(S.room)));
function vLobby() {
  const n = people().length;
  return [h('div', { class: 'box' }, h('h2', { text: 'Room code' }), h('p', { class: 'roomcode', text: S.room }), btn('Share the link', share, 'ghost'), h('h3', { text: 'Players' }),
      h('ul', { class: 'names' }, people().map(id => h('li', { class: S.P[id].online === false && 'away' }, nameOf(id), S.P[id].online === false && ' (away)', isHost() && id !== S.uid && h('button', { type: 'button', class: 'rm', 'aria-label': 'Remove ' + nameOf(id), onclick: () => remove(id), text: '×' }))))),
    !joined() ? joinBox(removed(S.uid) ? 'The host removed you from the lobby. You can join again.' : 'Add your name to play.') : h('div', { class: 'box' },
      h('p', { 'data-role': 'need', text: n < SEATS ? 'You need exactly 4 players. ' + (SEATS - n) + ' more to go.' : n > SEATS ? 'Only the first 4 people to join will play.' : 'All four of you are here.' }),
      isHost() ? btn('Begin the operation', start, '', n < SEATS) : h('p', { text: 'Waiting for ' + nameOf(S.hostId) + ' to start.' })),
    h('div', { class: 'box paper' }, h('h2', { text: 'How to play' }), rules())];
}
function vWrite() {
  if (did(S.uid, 'phrase')) return [h('h1', { text: 'Your drop is made' }), h('p', { text: 'Waiting for ' + list(waitingOn('phrase')) + '.' }), h('p', { class: 'soft', text: 'Look at your cards while you wait. They’re in My file.' })];
  const c = R.checkPhrase(S.phrase, S.dict, Object.values(S.G.names)), shown = S.phrase.trim() || '…';
  return [h('h1', { text: 'Make the drop' }), h('p', { text: 'Write a phrase you could slip into conversation. One from each side will be used, and it might be yours.' }),
    h('div', { class: 'letter' }, h('p', { text: 'Dear Aunt Edith, thank you for the socks.' }), h('div', { class: 'ink', id: 'ink1', text: 'When I say “' + shown + '”,' }), h('p', { text: 'The marrows are coming on splendidly.' }), h('div', { class: 'ink', text: 'my last answer was my lie.' }), h('p', { text: 'Rain again on Tuesday.' })),
    h('form', { onsubmit: e => { e.preventDefault(); const k = R.checkPhrase(S.phrase, S.dict, Object.values(S.G.names)); if (k.ok) send({ phrase: k.ok }, 'phrase'); } },
      h('label', { for: 'phrase', text: 'Your phrase' }), h('input', { id: 'phrase', maxlength: 20, autocomplete: 'off', value: S.phrase, 'aria-describedby': 'why', oninput: e => { S.phrase = e.target.value; paint(); } }),
      h('p', { id: 'why', style: 'margin:8px 0 12px', text: c.ok ? 'Good. If yours is used, your ally and one enemy will see it.' : c.error + (S.phrase ? '' : ' Up to three real words, 20 characters.') }), h('button', { class: 'btn', disabled: !c.ok, text: 'Send by pigeon' }))];
}
const lieUsed = () => { const m = me(), b = box(); return (S.G.qs || []).findIndex((x, i) => b.a && R.validA(x.q, b.a['q' + i]) && b.a['q' + i] !== R.truth(x.q, m.hand)); };
const pastBox = skip => { const qs = answered().filter((x, i, a) => !(skip && i === a.length - 1)); return qs.length > 0 && h('div', { class: 'box' }, h('h2', { text: skip ? 'Earlier answers' : 'Answers so far' }), qs.map(x => h('div', { class: 'past' }, h('b', { text: nameOf(x.by) + ': ' }), R.ask(x.q), answers(x.a)))); };
function vTable() {
  const G = S.G, m = me(), qs = G.qs || [], i = qs.length - 1, cur = qs[i];
  if (cur && !cur.a) {
    const t = R.truth(cur.q, m.hand), hits = R.matching(cur.q, m.hand), sent = did(S.uid, 'a' + i), used = lieUsed(), spent = used >= 0 && used < i;
    const top = [h('p', { class: 'soft', text: 'Question ' + (i + 1) + ' of 4. ' + (cur.by === S.uid ? 'You ask' : nameOf(cur.by) + ' asks') }), h('h1', { text: R.ask(cur.q) })];
    if (sent) return [top, h('p', { text: 'Your answer is locked in. Waiting for ' + list(waitingOn('a' + i)) + '.' }), pastBox()];
    if (S.say == null || (spent && S.say !== t)) S.say = t;
    const opt = v => h('button', { type: 'button', 'data-say': String(v), 'aria-pressed': String(S.say === v), disabled: spent && v !== t, onclick: () => { S.say = v; paint(); } }, h('b', { text: R.say(v) }), v === t ? 'The truth' : spent ? 'Lie spent' : cur.q.k === 'f' ? 'A lie' : 'Your one lie');
    return [top, lineup(cur.q), h('div', { class: 'box paper' }, h('p', null, h('b', { text: hits.length ? 'You have ' + list0(hits) + '. ' : 'You have none of these. ' }), 'The true answer is ' + R.say(t).toLowerCase() + '.'), h('div', { class: 'yn' + (cur.q.k === 'f' ? ' four' : '') }, R.options(cur.q).map(opt)), h('p', { style: 'margin:10px 0', text: S.say === t ? (spent ? 'You’ve already used your lie.' : 'Your lie is still unused.') : 'This uses up your one lie.' }), btn('Lock in my answer', () => { const v = S.say; S.say = null; send({ a: Object.assign({}, box().a, { ['q' + i]: v }) }, 'a' + i); }))];
  }
  const last = cur && [h('p', { class: 'soft', text: nameOf(cur.by) + ' asked' }), h('div', { class: 'box paper' }, h('h2', { text: R.ask(cur.q) }), answers(cur.a))];
  if (qs.length >= SEATS) return vOrders(last);
  const asker = G.order[qs.length], n = 'Question ' + (qs.length + 1) + ' of 4';
  if (asker !== S.uid) return [h('h1', { text: cur ? 'Talk it over' : nameOf(asker) + ' asks first' }), last, h('p', { text: cur ? nameOf(asker) + ' asks next, when you’ve all finished talking.' : 'Talk while they choose a question. Your radio phrase is in My file.' }), pastBox(true)];
  const q = S.pick;
  return [h('h1', { text: cur ? 'Talk, then ask' : 'You ask first' }), last, h('p', { text: n + ' is yours. Pick a feature or a suspect.' }),
    h('div', { class: 'chips' }, R.FEATURES.map(f => h('button', { type: 'button', 'data-f': f.id, 'aria-pressed': String(!!q && q.k === 'f' && q.x === f.id), onclick: () => { S.pick = { k: 'f', x: f.id }; paint(); }, text: f.chip }))),
    h('div', { class: 'sus' }, R.IDS.map(id => { const on = q && R.matching(q, [id]).length; return h('button', { type: 'button', 'data-s': id, class: q ? (on ? 'on' : 'dim') : null, 'aria-pressed': String(!!q && q.k === 's' && q.x === id), onclick: () => { S.pick = { k: 's', x: id }; paint(); } }, pic(id), h('span', { text: R.by(id).name })); })),
    h('div', { class: 'box paper' }, h('h2', { 'data-role': 'q', text: q ? R.ask(q) : 'What will you ask?' }), btn('Ask everyone', () => { send({ q: S.pick }, 'ask'); }, '', !q || did(S.uid, 'ask'))), pastBox(true)];
}
const list0 = ids => { const n = ids.map(id => R.by(id).name); return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; };
function vOrders(last) {
  const m = me();
  if (did(S.uid, 'orders')) return [h('h1', { text: 'Orders sealed' }), h('p', { text: 'Waiting for ' + list(waitingOn('orders')) + '.' }), btn('Change my orders', () => send({ orders: null }, 'orders', true), 'ghost'), pastBox()];
  const row = (key, other, c) => h('div', { class: 'pick', 'data-pick': key }, m.hand.map(id => h('button', { type: 'button', 'data-id': id, class: S[key] === id ? c : null, 'aria-pressed': String(S[key] === id), onclick: () => { S[key] = id; if (S[other] === id) S[other] = null; paint(); } }, pic(id), h('span', { text: R.by(id).name }))));
  return [h('h1', { text: 'Seal your orders' }), h('p', { text: 'Have a last talk first. Check My theory if you’re unsure.' }), h('h2', { text: 'Burn the German' }), row('burn', 'home', 'g'), h('h2', { style: 'margin-top:18px', text: 'Bring your spy home' }), row('home', 'burn', 's'),
    h('div', { style: 'height:16px' }), btn(S.burn && S.home ? 'Burn ' + R.by(S.burn).name + ', bring ' + R.by(S.home).name + ' home' : 'Pick one of each', () => send({ orders: { burn: S.burn, home: S.home } }, 'orders'), '', !S.burn || !S.home), last, pastBox(true)];
}
function vFile() {
  const m = me(); if (!m.hand) return [h('p', { class: 'wait', text: 'Fetching your file…' })];
  const G = S.G, used = lieUsed();
  return [h('h1', { text: 'You’re ' + (m.team ? 'Soviet' : 'British') }),
    h('div', { class: 'cards' }, m.hand.map(id => h('figure', null, pic(id, R.by(id).name), h('figcaption', { text: R.by(id).name }), h('small', { text: R.FEATURES.filter(f => R.has(id, f.id)).map(f => ({ women: 'woman', hat: 'hat', smoke: 'smokes', glasses: 'glasses', grey: 'grey hair', flower: 'flower' })[f.id]).join(', ') })))),
    h('div', { class: 'box' }, h('p', null, 'One is the German, who all four of you have. One is your spy, who your ally has too. One is a double agent, who one enemy has too.'), h('p', { style: 'margin:0' }, h('b', { text: 'Burn the German and bring your spy home.' }))),
    G.phase === 'write' ? h('p', { text: 'Your radio phrase will appear here once everyone has written one.' }) : [
      h('div', { class: 'box paper' }, h('b', { text: 'Your side’s phrase' }), h('p', { class: 'phrase', 'data-role': 'phrase', text: '“' + (m.phrase || '…') + '”' }), h('p', { style: 'margin:0', text: 'Say it to mean “my last answer was my lie”, or just to show your ally who you are. One enemy knows it too, so be careful who you trust.' })),
      m.heard ? h('div', { class: 'box dark' }, h('b', { text: 'You overheard the enemy’s phrase' }), h('p', { class: 'phrase', style: 'color:#f0b48a', 'data-role': 'heard', text: '“' + m.heard + '”' }), h('p', { style: 'margin:0', text: 'Listen for who says it. Or say it yourself, and pose as one of them.' })) : h('p', { text: 'You didn’t overhear the enemy’s phrase, but your ally did.' }),
      h('p', { text: used >= 0 ? 'You used your one lie on question ' + (used + 1) + '.' : 'Your one lie is still unused.' }), G.phase === 'play' && !(G.qs || []).length && btn('Go to the table', () => { S.tab = 'table'; paint(); })]];
}
const LAB = { g: 'Burn', s: 'Bring home', d: 'Leave alone', gs: 'German or your spy', gd: 'German or double agent', sd: 'Not the German', gsd: 'Unsure', '': '?' };
function vTheory() {
  const m = me(); if (!m.hand) return [h('p', { class: 'wait', text: 'Fetching your file…' })];
  const t = theory(), qs = answered(), T = { hand: m.hand, others: others(), ally: t.ally, foes: t.foes, claims: t.claims, lies: t.lies, answers: qs }, v = R.verdict(T), nm = id => R.by(id).name;
  const say = !v.possible ? 'That can’t all be true. Undo something you’ve marked.' : v.burn && v.home ? 'If you’re right, burn ' + nm(v.burn) + ' and bring ' + nm(v.home) + ' home.' : v.burn ? 'If you’re right, ' + nm(v.burn) + ' is the German. You still need your own spy.' : v.home ? 'If you’re right, ' + nm(v.home) + ' is your spy. You still need the German.' : 'Not enough yet to be certain.';
  const team = u => (t.ally === u ? 'ally' : t.ally || t.foes.includes(u) ? 'foe' : '');
  const cycle = u => think(x => { if (x.ally === u) { x.ally = null; x.foes = [u]; } else if (x.foes.includes(u)) x.foes = x.foes.filter(z => z !== u); else { x.ally = u; x.foes = []; } });
  return [h('h1', { style: 'margin-bottom:6px', text: 'My theory' }),
    h('div', { class: 'tray' }, R.IDS.map(id => h('button', { type: 'button', 'data-id': id, 'aria-label': nm(id), 'aria-pressed': String(S.sel === id), onpointerdown: e => dragFrom(e, id), onclick: () => { if (S.dragged) { S.dragged = false; return; } S.sel = S.sel === id ? null : id; paint(); } }, pic(id)))),
    h('p', { style: 'margin:0 0 8px', text: S.sel ? nm(S.sel) + ': now tap the player who has them.' : 'Drag suspects to whoever you think has them.' }),
    others().map(u => h('div', { class: 'row', 'data-row': u }, h('div', { class: 'topline' },
      h('div', { class: 'who' }, h('button', { type: 'button', class: 'nm', onclick: () => { if (S.sel) { const id = S.sel; S.sel = null; believe(u, id); } }, text: nameOf(u) }), h('button', { type: 'button', class: 'tm ' + team(u), 'data-team': u, onclick: () => cycle(u), text: { ally: 'Ally', foe: 'Enemy', '': 'Unsure' }[team(u)] })),
      h('div', { class: 'has' }, Object.keys(t.claims[u] || {}).map(id => h('button', { type: 'button', class: t.claims[u][id] ? null : 'not', 'aria-label': nameOf(u) + (t.claims[u][id] ? ' has ' : ' doesn’t have ') + nm(id), onclick: () => think(x => { if (x.claims[u][id]) x.claims[u][id] = false; else delete x.claims[u][id]; }) }, pic(id), nm(id))))),
      qs.length > 0 && h('div', { class: 'pills' }, qs.map((x, i) => h('button', { type: 'button', class: t.lies[u] === i ? 'lie' : null, 'aria-pressed': String(t.lies[u] === i), 'aria-label': short(x.q) + ': ' + R.say(x.a[u]).toLowerCase() + (t.lies[u] === i ? ', marked as a lie' : ''), onclick: () => think(z => { if (z.lies[u] === i) delete z.lies[u]; else z.lies[u] = i; }), text: short(x.q) + ': ' + R.say(x.a[u]).toLowerCase() }))))),
    h('div', { class: 'think' }, h('b', { 'data-role': 'verdict', text: say }), h('div', { class: 'mine' }, m.hand.map(id => { const k = v.cards[id].join(''); return h('div', null, pic(id, nm(id)), h('span', { class: k.length === 1 ? k : null, text: LAB[k] })); }))),
    h('div', { style: 'height:10px' }), h('p', { class: 'soft', text: 'Tap a suspect once to cross them out, and again to remove them. Tap an answer to mark it as that player’s lie. The app counts everyone’s answers, and assumes each person lied at most once.' })];
}
function vEnd() {
  const F = S.G.final, D = F.D, [b, s] = F.pts, nm = id => R.by(id).name, win = b === s ? 'It’s a draw' : b > s ? 'British win' : 'Soviets win';
  const burners = id => S.G.order.filter(u => F.orders[u].burn === id), savers = id => S.G.order.filter(u => F.orders[u].home === id), names = us => us.map(nameOf).join(' and ');
  const fate = (id, title) => { const x = burners(id), y = savers(id); return h('div', { class: 'fate' }, pic(id, nm(id)), h('div', null, h('h2', { text: title }), nm(id) + '. ' + [x.length && 'Burned by ' + names(x), y.length && 'Brought home by ' + names(y)].filter(Boolean).join('. ') + (x.length || y.length ? '.' : 'Left alone.')), (x.length || y.length) ? h('span', { class: 'stamp' + (x.length ? '' : ' good'), text: x.length ? 'Burned' : 'Home' }) : ''); };
  const WHY = { german: 'Burned the German', spy: 'Brought their spy home', ownspy: 'Burned their own spy', double: 'Brought home a double agent' };
  return [h('div', { class: 'scoreline' }, h('h1', { text: win }), h('b', { 'data-role': 'score', text: b + '–' + s })), h('p', { text: 'British ' + b + ', Soviets ' + s + '.' }),
    fate(D.german, 'The German'), fate(D.spies[0], 'British spy'), fate(D.spies[1], 'Soviet spy'), [...new Set(S.G.order.map(u => D.who[u].double))].map(id => fate(id, 'Double agent')),
    [0, 1].map(t => h('div', { class: 'box' + (t ? '' : ' paper') }, h('h2', { text: R.TEAMS[t] + (t ? 's' : '') + ': ' + names(S.G.order.filter(u => D.who[u].team === t)) }),
      S.G.order.filter(u => D.who[u].team === t).map(u => [F.lines[u].map(l => h('div', { class: 'pt' }, h('span', { text: nameOf(u) + ': ' + WHY[l.why].replace('B', 'b') }), h('b', { text: l.t === t ? '+1' : 'Enemy +1' }))), !F.lines[u].length && h('div', { class: 'pt' }, nameOf(u) + ': no points')]),
      h('h3', { text: 'Their phrase' }), h('p', { class: 'phrase', text: '“' + F.radio[t].phrase + '”' }), h('p', { text: 'Written by ' + nameOf(F.radio[t].from) + '. Overheard by ' + nameOf(F.radio[t].spy) + '.' }))),
    h('div', { class: 'box paper' }, h('h2', { text: 'Who lied?' }), S.G.order.map(u => h('div', { class: 'pt' }, h('b', { text: nameOf(u) }), h('span', { text: F.lies[u] == null ? 'Never lied in the app' : 'Question ' + (F.lies[u] + 1) + ': ' + short(S.G.qs[F.lies[u]].q) })))),
    pastBox(), isHost() ? btn('Play again', start, '', people().length < SEATS) : h('p', { text: 'Waiting for ' + nameOf(S.hostId) + ' to start another.' }), isHost() && btn('Back to the lobby', () => publish({ phase: 'lobby', order: null, final: null }).catch(fail), 'ghost')];
}
function vPlay() {
  if (!inGame()) return [h('div', { class: 'box' }, h('h2', { text: 'A game is under way' }), h('p', { text: 'Dead Drop is for exactly four players. You can join the next game from the lobby.' }))];
  if (!me().hand) return [h('p', { class: 'wait', text: 'Fetching your file…' })];
  const away = S.G.order.filter(u => u !== S.uid && S.P[u] && (S.P[u].online === false || S.P[u].left));
  return [away.length > 0 && h('p', { class: 'soft', text: list(away) + (away.length > 1 ? ' have' : ' has') + ' lost connection. ' + (away.includes(S.hostId) ? 'The game carries on when ' + nameOf(S.hostId) + ' is back.' : 'You can wait for them.') }),
    S.tab === 'file' ? vFile() : S.tab === 'theory' ? vTheory() : S.G.phase === 'write' ? vWrite() : vTable()];
}

let said = '';
function myMove() { const G = S.G, qs = G.qs || [], i = qs.length - 1; if (G.phase === 'write') return !did(S.uid, 'phrase'); if (G.phase === 'orders') return !did(S.uid, 'orders'); return qs[i] && !qs[i].a ? !did(S.uid, 'a' + i) : G.order[qs.length] === S.uid; }
function paint() {
  const G = S.G, live = !!(G && S.room && ['write', 'play', 'orders'].includes(G.phase)), n = live ? (G.qs || []).length : 0, now = [S.room, gid(), G && G.phase, n, live && n && !!G.qs[n - 1].a].join();
  if (now !== stage) {
    const was = stage.split(','); stage = now; S.pick = S.say = null; S.sel = null;
    if (was[1] !== String(gid() || '')) { S.phrase = ''; S.burn = S.home = null; S.tab = 'table'; }
    if (G && G.phase === 'write' && inGame() && was[2] !== 'write') S.tab = did(S.uid, 'phrase') ? 'table' : 'file';
    else if (G && G.phase === 'play' && was[2] === 'write') S.tab = 'file';
    else if (live) S.tab = 'table';
    scrollTo(0, 0);
  }
  $('status').textContent = S.room && !S.online ? 'Reconnecting…' : '';
  const view = !S.ready || (S.room && !G) ? [h('p', { class: 'wait', text: S.notice || 'Connecting…' })] : !S.room ? vHome() : G.phase === 'lobby' ? vLobby() : G.phase === 'end' ? vEnd() : vPlay();
  const f = document.activeElement, key = f && f.id && app.contains(f) ? '#' + f.id : '', at = key ? f.selectionStart : null;
  app.replaceChildren(...view.flat(5).filter(Boolean));
  if (key && !dlg.open) { const e = app.querySelector(key); if (e) { e.focus({ preventScroll: true }); if (at != null && e.setSelectionRange) e.setSelectionRange(at, at); } }
  const tabbed = live && inGame(); tabs.hidden = !tabbed; document.body.classList.toggle('playing', tabbed);
  if (tabbed) tabs.replaceChildren(...[['table', 'Table'], ['theory', 'My theory'], ['file', 'My file']].map(([k, t]) => h('button', { type: 'button', 'data-tab': k, 'aria-current': S.tab === k ? 'page' : null, class: k === 'table' && S.tab !== k && myMove() ? 'dot' : null, onclick: () => { S.tab = k; paint(); scrollTo(0, 0); }, text: t })));
  const line = app.querySelector('h1'); if (live && line && line.textContent !== said) $('live').textContent = said = line.textContent;
  awake(live);
}
// Keep the screen on during a game
let lock = null;
async function awake(want) {
  if (!navigator.wakeLock || document.visibilityState !== 'visible') return;
  if (want && !lock) { lock = 'asking'; try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { lock = null; } }
  else if (!want && lock && lock.release) { lock.release(); lock = null; }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && S.G) { awake(['write', 'play', 'orders'].includes(S.G.phase)); tick(); } });

/* ---------- Menu, with playtest notes for Claude ---------- */
$('menuBtn').onclick = () => {
  const G = S.G, note = h('textarea', { id: 'note', maxlength: 1000, rows: 3 }), live = G && ['write', 'play', 'orders'].includes(G.phase);
  const save = () => { const text = note.value.trim(); if (!text) return; if (!S.uid) return toast('Notes need a connection first.');
    ref('notes/n' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)).set({ text, name: cleanName(S.nick), at: Date.now(), room: S.room || null, gid: gid() || null }).then(() => { note.value = ''; toast('Note saved.'); }, fail); };
  dlg.replaceChildren(h('h2', { text: 'How to play' }), ...rules(), S.room ? h('p', { text: 'Room ' + S.room + '.' }) : '',
    live && isHost() ? btn('Abandon this game', () => { if (confirm('End this game for everyone, with no scores?')) { publish({ phase: 'lobby', order: null, final: null }).catch(fail); dlg.close(); } }, 'ghost') : '',
    S.room ? btn('Leave the room', () => { if (confirm('Leave this room? You can come back with the code ' + S.room + '.')) leave(); }, 'ghost') : '',
    h('h3', null, h('label', { for: 'note', text: 'Note for Claude' })), h('p', { text: 'Anything broken, unfair or fun. Notes are public, so leave personal details out.' }), note, h('div', { style: 'height:8px' }), btn('Save note', save, 'ghost'),
    h('p', { style: 'margin:14px 0' }, h('a', { href: '/', text: 'Games cupboard' })), btn('Close', () => dlg.close()));
  dlg.showModal(); dlg.scrollTop = 0;
};

/* ---------- Boot ---------- */
paint();
fetch('dictionary.txt').then(r => (r.ok ? r.text() : '')).then(t => { if (t) { S.dict = new Set(t.split(' ')); paint(); } }).catch(() => {});
firebase.auth().onAuthStateChanged(async u => {
  if (!u) return firebase.auth().signInAnonymously().catch(() => { S.notice = 'Couldn\'t connect. Check your internet and reload.'; paint(); });
  if (S.uid) return;
  S.uid = u.uid;
  const back = (location.hash.slice(1).match(/^[A-Za-z]{4}$/) || [''])[0].toUpperCase() || store.get('room', '');
  if (back) try { const mine = (await ref('rooms/' + back + '/players/' + S.uid).get()).val(); if (mine && !mine.left) await watch(back); } catch {}
  S.ready = true; paint();
});
window.addEventListener('hashchange', () => { if (!S.room) paint(); });
})();
