// Body and Soul: the rules, with no screen code. Runs in the browser (window.Rules) and in node.
//
// A game is one plain object, G. run(G, cmd) returns { G, frames } or { no: 'why not' }.
// Every random choice comes from G.rs, so the other phone can replay a command and see the same thing happen.
(function (root) {
const SIGHT = 6, INWALL = 3, TETHER = 6, ACTIONS = 10, THROW = 4, LURE = 2, FIRE = 1, HOLD = 5, TANK = 6, ENTER = 1, RATTLE = 2, PULL = 4, BACK = 3, SKIM = 2, SCORCH = 5, BURN = 5, BONES = 4;      // LURE, FIRE, BURN: how many ghost turns a noise, a fire and the bones last. HOLD, TANK: the most matches and ectoplasm you can have. BONES: the tether while you carry them
const LEVELS = {
  gentle: { name: 'Gentle', die: [2, 2, 3, 3, 4, 5], nerve: 4 },
  normal: { name: 'Normal', die: [2, 3, 4, 5, 6, 6], nerve: 3 },
  wicked: { name: 'Wicked', die: [3, 4, 5, 6, 6, 7], nerve: 3 },
};
// f: squares (x + 3y) filled by furniture. no: sides a door can't go. use: what each player can use there.
const ROOMS = {
  Nursery: { f: [0, 1, 6, 8], no: 'N', things: { cot: [0, 1], box: [6], horse: [8] } },
  Library: { f: [0, 1, 2, 8], no: 'N', things: { shelf: [0, 1, 2], desk: [8] } },
  Kitchen: { f: [0, 1, 6, 7], no: 'NS', things: { stove: [0], pans: [1], table: [6, 7] } },
  Chapel: { f: [2, 3, 6], no: 'W', things: { bell: [2], altar: [3], pew: [6] } },
  Parlour: { f: [0, 2], no: '', things: { orb: [0], piano: [2] } },
  'Dining room': { f: [0, 3, 6, 8], no: 'W', things: { table: [0, 3, 6], vase: [8] } },
  Observatory: { f: [2, 8], no: '', things: { telescope: [2], charts: [8] } },
  Crypt: { f: [4], no: '', things: { coffin: [4] } },
};
const NAMES = Object.keys(ROOMS).filter(n => n !== 'Crypt');
// Pictures, vases and candles in the corners of each shape of corridor (see tools/art.js).
const DECO = { NS: [0, 2, 6], EW: [0, 2, 8], NE: [0, 6, 8], ES: [0, 2, 6], SW: [0, 2, 8], NW: [2, 6, 8], NES: [0, 6, 2], ESW: [0, 2, 6], NSW: [2, 8, 0], NEW: [0, 6, 8], NESW: [0, 2, 8] };
const EX = { N: [1, 0, 0, -1, 'S'], S: [1, 2, 0, 1, 'N'], W: [0, 1, -1, 0, 'E'], E: [2, 1, 1, 0, 'W'] }, DIR = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const shape = ex => 'NESW'.split('').filter(d => ex.includes(d)).join('');
const k = p => p[0] + ',' + p[1], unk = s => s.split(',').map(Number), same = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
const copy = o => JSON.parse(JSON.stringify(o)), low = s => s.toLowerCase(), plural = (n, w) => n + ' ' + w + (n === 1 ? '' : /ch$/.test(w) ? 'es' : 's');
const other = w => (w === 'body' ? 'soul' : 'body'), l3 = v => ((v % 3) + 3) % 3;

/* ---------- Chance ---------- */
function rnd(G) { G.rs = (G.rs + 0x6D2B79F5) | 0; let t = Math.imul(G.rs ^ (G.rs >>> 15), 1 | G.rs); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const pick = (G, a) => a[Math.floor(rnd(G) * a.length)];
const shuffle = (G, a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd(G) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- The house ---------- */
// Hall in the middle, the crypt at the end of a two-tile corridor, one ring to run round, and rooms hung off the corridors.
function house(G) {
  for (let tries = 0; tries < 4000; tries++) {
    const T = {}, id = (c, r) => c + ',' + r, put = (c, r, n) => (T[id(c, r)] = { c, r, n: n || '', ex: '' });
    const join = (a, d) => { const b = T[id(a.c + EX[d][2], a.r + EX[d][3])]; if (!a.ex.includes(d)) a.ex += d; if (!b.ex.includes(EX[d][4])) b.ex += EX[d][4]; };
    const hall = put(0, 0), d = pick(G, ['N', 'E', 'S', 'W']), [, , dx, dy, back] = EX[d];
    const c1 = put(dx, dy), c2 = put(2 * dx, 2 * dy), turn = pick(G, [d, d, ...'NESW'.split('').filter(q => q !== d && q !== back)]);
    const cr = put(2 * dx + EX[turn][2], 2 * dy + EX[turn][3], 'Crypt'); join(hall, d); join(c1, d); join(c2, turn); [c1, c2].forEach(t => { t.arm = 1; });
    // a ring on the far side of the hall
    const side = pick(G, 'NESW'.split('').filter(q => q !== d && q !== back)), long = rnd(G) < .55 ? 2 : 1, ring = [hall]; let cur = hall, ok = true;
    const walkRing = [...Array(long).fill(back), side, ...Array(long).fill(d)];
    for (const w of walkRing) { const c = cur.c + EX[w][2], r = cur.r + EX[w][3]; if (T[id(c, r)]) { ok = false; break; } const n = put(c, r); join(cur, w); ring.push(n); cur = n; }
    if (!ok) continue; join(cur, EX[side][4]);
    // stretch the corridors a little, then hang the rooms
    const spots = () => { const o = []; for (const t of Object.values(T)) if (!t.n && !t.arm) for (const w of 'NESW') if (!T[id(t.c + EX[w][2], t.r + EX[w][3])]) o.push([t, w]); return o; };
    const spurs = []; for (let i = 0, n = 1 + Math.floor(rnd(G) * 2); i < n; i++) { const [t, w] = pick(G, spots()); const s = put(t.c + EX[w][2], t.r + EX[w][3]); join(t, w); spurs.push(s); }
    for (const n of shuffle(G, NAMES)) {
      const all = shuffle(G, spots().filter(([, w]) => !ROOMS[n].no.includes(EX[w][4]))); if (!all.length) { ok = false; break; }
      const need = all.find(([t]) => t.ex.length < 2) || all[0], [t, w] = need, m = put(t.c + EX[w][2], t.r + EX[w][3], n); join(t, w);
      if (rnd(G) < .4) for (const q of shuffle(G, 'NESW'.split(''))) { const o = T[id(m.c + EX[q][2], m.r + EX[q][3])]; if (o && !o.n && !o.arm && !m.ex.includes(q) && !ROOMS[n].no.includes(q)) { join(m, q); break; } }
    }
    if (!ok || Object.values(T).some(t => !t.n && t.ex.length < 2)) continue;
    const cs = Object.values(T).map(t => t.c), rs = Object.values(T).map(t => t.r), mc = Math.min(...cs), mr = Math.min(...rs), w = Math.max(...cs) - mc + 1, hh = Math.max(...rs) - mr + 1;
    if (w > 6 || hh > 6) continue;
    const out = {}; for (const t of Object.values(T)) { t.c -= mc; t.r -= mr; t.ex = shape(t.ex); out[id(t.c, t.r)] = t; }
    G.T = out; G.size = [w, hh]; G.hall = id(hall.c, hall.r); G.known = [G.hall, id(c1.c, c1.r), id(c2.c, c2.r), id(cr.c, cr.r)]; return;
  }
  throw new Error('No house');
}
const find = (G, n) => Object.keys(G.T).find(i => G.T[i].n === n);
const sq = (t, n) => [t.c * 3 + n % 3, t.r * 3 + Math.floor(n / 3)];
const fill = t => (t.n ? ROOMS[t.n].f : []);
const raw = (G, p) => G.T[Math.floor(p[0] / 3) + ',' + Math.floor(p[1] / 3)];
const tid = p => Math.floor(p[0] / 3) + ',' + Math.floor(p[1] / 3);
// Which squares join which, worked out once for each set of open doors.
const boards = new Map();
function board(G) {
  const key = G.h + '|' + G.known.join(' '); let b = boards.get(key); if (b) return b; if (boards.size > 40) boards.clear();
  b = { all: new Set(), open: new Set(), furn: new Set(), walk: {}, any: {}, touch: {} }; boards.set(key, b); const cells = [];
  for (const i of G.known) { const t = G.T[i]; for (let n = 0; n < 9; n++) { const p = sq(t, n); cells.push(p); b.all.add(k(p)); if (slowOpen(G, p)) b.open.add(k(p)); if (fill(t).includes(n)) b.furn.add(k(p)); } }
  for (const p of cells) { const s = k(p), ns = DIR.map(v => [p[0] + v[0], p[1] + v[1]]); b.any[s] = ns.filter(q => b.all.has(k(q))); b.touch[s] = ns.filter(q => slowJoined(G, p, q)); b.walk[s] = b.touch[s].filter(q => !b.furn.has(k(q))); }
  return b;
}
const tileAt = (G, p) => (G.known.includes(tid(p)) ? raw(G, p) : null);
const slowOpen = (G, p) => { const t = tileAt(G, p); if (!t) return false; if (t.n) return true; const a = l3(p[0]), b = l3(p[1]); return (a === 1 && b === 1) || t.ex.split('').some(e => EX[e][0] === a && EX[e][1] === b); };
const isOpen = (G, p) => board(G).open.has(k(p));
const isFurn = (G, p) => board(G).furn.has(k(p));
const slowJoined = (G, p, q) => { if (!slowOpen(G, p) || !slowOpen(G, q)) return false; const t = tileAt(G, p); if (t === tileAt(G, q)) return true;
  return t.ex.split('').some(e => { const d = EX[e]; return d[2] === q[0] - p[0] && d[3] === q[1] - p[1] && l3(p[0]) === d[0] && l3(p[1]) === d[1]; }); };
const joined = (G, p, q) => (board(G).touch[k(p)] || []).some(x => same(x, q));
const roomOf = (G, p) => { const t = tileAt(G, p); return t && t.n ? t : null; };
const inRoom = (G, p, n) => { const t = roomOf(G, p); return !!t && t.n === n; };
const free = (G, n) => { const t = G.T[find(G, n)]; return [0, 1, 2, 3, 4, 5, 6, 7, 8].filter(i => !fill(t).includes(i)).map(i => sq(t, i)); };

/* ---------- Distances and sight ---------- */
function spread(from, near, ok, max = 999) { const dist = { [k(from)]: 0 }, prev = {}, q = [from]; for (let i = 0; i < q.length; i++) { const p = q[i], d = dist[k(p)]; if (d >= max) continue; for (const n of near[k(p)] || []) { const s = k(n); if (s in dist || (ok && !ok(n))) continue; dist[s] = d + 1; prev[s] = p; q.push(n); } } return { dist, prev }; }
const walk = (G, from, max, ok) => spread(from, board(G).walk, ok, max);     // on foot
const drift = (G, from, ok) => spread(from, board(G).any, ok);               // through walls
const route = (r, to) => { const o = []; let p = to; while (r.prev[k(p)]) { o.unshift(p); p = r.prev[k(p)]; } return o; };
const tether = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
const inWall = G => !isOpen(G, G.soul);
const limit = G => (G.hold.body === 'bones' ? BONES : TETHER);
function sight(G, who) {
  const p = G[who], out = new Set();
  if (who === 'soul' && inWall(G)) { for (let y = -INWALL; y <= INWALL; y++) for (let x = -INWALL; x <= INWALL; x++) { const q = [p[0] + x, p[1] + y]; if (Math.abs(x) + Math.abs(y) <= INWALL && tileAt(G, q)) out.add(k(q)); } return out; }
  const far = who === 'body' && G.hold.body === 'letters' ? 3 : SIGHT, w = walk(G, p, far); for (const s in w.dist) { out.add(s); if (w.dist[s] < far) { const a = unk(s); for (const v of DIR) { const q = [a[0] + v[0], a[1] + v[1]]; if (isFurn(G, q) && joined(G, a, q)) out.add(k(q)); } } }
  return out;
}
const spotted = G => G.hold.soul !== 'tune' && sight(G, 'soul').has(k(G.ghost));
const mirrored = G => G.hold.body === 'mirror' && (walk(G, G.body, 3).dist[k(G.ghost)] ?? 9) <= 3;      // the body, in the mirror
const bonesOr = G => (burning(G) ? 'the bones' : 'the body');
const seesLive = (G, id) => sight(G, 'soul').has(k(sq(G.T[id], 4)));      // whether something's forming in there
const hazy = (G, id) => G.hazed.includes(id) && !G.woken.includes(id);      // the body has seen the haze in that room. Only the body can.
const burning = G => (G.last && G.last.id === 'burn' && G.last.s === 2 ? G.items.bones : null);
const fireAt = (G, p) => !!G.fire && same(G.fire.at, p);
const doors = G => { const o = []; for (const i of G.known) { const t = G.T[i]; for (const e of t.ex) { const d = EX[e], u = (t.c + d[2]) + ',' + (t.r + d[3]); if (!G.known.includes(u)) o.push({ side: { N: 'north', E: 'east', S: 'south', W: 'west' }[e], at: [t.c * 3 + d[0], t.r * 3 + d[1]], x: t.c * 300 + 150 + d[2] * 150, y: t.r * 300 + 150 + d[3] * 150, to: u }); } } return o; };
// furniture and corridor ornaments touching a square, corners included, in the same tile
const touching = (G, p) => { const t = tileAt(G, p); if (!t) return []; return (t.n ? fill(t) : DECO[t.ex]).map(n => sq(t, n)).filter(q => Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) <= 1); };
const beside = (G, who, room, thing) => { const p = G[who], t = roomOf(G, p); return !!t && t.n === room && ROOMS[room].things[thing].some(n => { const q = sq(t, n); return Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) <= 1; }); };
const roomAtDoor = (G, p) => { for (const v of DIR) { const n = [p[0] + v[0], p[1] + v[1]], t = roomOf(G, n); if (t && t !== tileAt(G, p) && joined(G, p, n)) return t; }
  const t = roomOf(G, p); return t && t.ex.split('').some(e => EX[e][0] === l3(p[0]) && EX[e][1] === l3(p[1])) ? t : null; };

/* ---------- Things to carry ---------- */
// realm: who can see and lift it. Each one gets in the way differently: how says so. self: it walks by itself.
const ITEMS = {
  mirror: { name: 'the mirror', realm: 'body', how: 'Your hands are full: no matches. But you can see the ghost in it, within 3 steps.' },
  letters: { name: 'the letters', realm: 'body', how: 'They’re hard to look away from: you only see 3 steps.' },
  bones: { name: 'the bones', realm: 'body', how: `The tether shrinks to ${BONES}. Put them down and the ghost starts its next turn on them.` },
  tune: { name: 'the lost tune', realm: 'soul', how: 'It fills your head: you can’t see the ghost.' },
  shadow: { name: 'the child’s shadow', realm: 'soul', self: 1 },
};
const held = (G, who) => { const i = G.hold[who]; return i ? Object.assign({ id: i }, ITEMS[i]) : null; };
const lay = (G, id, at) => { G.items[id] = at; };
const lies = (G, id, room) => !!G.items[id] && inRoom(G, G.items[id], room);
const place = (G, id, room) => lay(G, id, pick(G, free(G, room)));
const notIn = (G, ...r) => pick(G, NAMES.filter(n => !r.includes(n)));

/* ---------- Rituals ---------- */
// s: which step it's on. lines: what the card says. uses: buttons it adds. at each check() it can move on by itself.
const B = 'body', O = 'soul';
const RITUALS = {
  mirror: { name: 'The mirror', icons: ['mirror', 'reflect'], set(G, r) { r.d = { from: notIn(G, 'Chapel') }; place(G, 'mirror', r.d.from); },
    lines: r => [[B, `Carry the mirror from the ${low(r.d.from)} to the chapel. You can’t use matches while you hold it.`], [O, 'Step into the mirror, for 1 ectoplasm.']],
    uses: (G, r, who) => (r.s === 1 && who === O && lies(G, 'mirror', 'Chapel') && near(G.soul, G.items.mirror) ? [{ k: 'in', label: 'Step into the mirror', blobs: 1 }] : []),
    use(G, r) { delete G.items.mirror; r.s = 2; }, check(G, r) { if (r.s < 2) r.s = lies(G, 'mirror', 'Chapel') ? 1 : 0; } },
  song: { name: 'The lost song', icons: ['musicbox', 'tune'], set(G, r) { r.d = { from: notIn(G, 'Nursery') }; place(G, 'tune', r.d.from); },
    lines: r => [[O, `Bring the lost tune from the ${low(r.d.from)} to the nursery. You can’t see the ghost while you hold it.`], [B, 'Light a candle on the music box.']],
    uses: (G, r, who) => (r.s === 1 && who === B && beside(G, B, 'Nursery', 'box') ? [{ k: 'light', label: 'Light the music box', matches: 1 }] : []),
    use(G, r) { delete G.items.tune; glow(G, 'Nursery', 'box'); r.s = 2; }, check(G, r) { if (r.s < 2) r.s = lies(G, 'tune', 'Nursery') ? 1 : 0; } },
  seance: { name: 'The séance', icons: ['orb'], lines: () => [[B, 'Light a candle on the parlour piano.'], [O, 'Step into the crystal ball in the parlour, and rattle it.'], ['ghost', 'It must come into the parlour. Better if the body’s not in there.']],
    uses: (G, r, who) => (r.s === 0 && who === B && beside(G, B, 'Parlour', 'piano') ? [{ k: 'light', label: 'Light the piano candle', matches: 1 }] : []),
    use(G, r) { glow(G, 'Parlour', 'piano'); r.s = 1; },
    check(G, r) { if (r.s === 1 && G.lure && same(G.lure.on, sq(G.T[find(G, 'Parlour')], ROOMS.Parlour.things.orb[0]))) r.s = 2; if (r.s === 2 && inRoom(G, G.ghost, 'Parlour')) r.s = 3; } },
  letters: { name: 'The burnt letters', icons: ['letters'], set(G) { lay(G, 'letters', pick(G, free(G, 'Library'))); }, lines: () => [[B, 'Take the letters from the library.'], [B, 'Burn them in the kitchen stove.']],
    uses: (G, r, who) => (who === B && G.hold.body === 'letters' && beside(G, B, 'Kitchen', 'stove') ? [{ k: 'burn', label: 'Burn the letters', matches: 1 }] : []),
    use(G, r) { G.hold.body = null; delete G.items.letters; r.s = 2; }, check(G, r) { if (r.s < 2) r.s = G.hold.body === 'letters' || (G.items.letters && raw(G, G.items.letters).n !== 'Library') ? 1 : 0; } },
  shadow: { name: 'The child’s shadow', icons: ['shadow'], set(G, r) { r.d = { from: notIn(G, 'Nursery'), follow: false }; place(G, 'shadow', r.d.from); r.d.home = [...G.items.shadow]; },
    lines: r => [[O, `Touch the child in the ${low(r.d.from)}, and it follows you. Lead it to the nursery. It can’t follow you through walls or furniture, and if it loses you it wanders back.`]], uses: () => [], count: r => (r.d.follow ? 'following' : ''),
    check(G, r) { if (lies(G, 'shadow', 'Nursery')) { delete G.items.shadow; r.d.follow = false; r.s = 1; } } },
  stars: { name: 'Stargazing', icons: ['telescope'], set(G, r) { r.d = { to: notIn(G, 'Observatory') }; }, again: (r, who) => who === B && r.s === 1,
    lines: (r, eye) => [[B, 'Look through the telescope in the observatory. The stars spell out a room.'], [O, !r.s ? 'Step into any furniture in that room.' : eye === O ? 'Ask the body which room the stars spelled. Step into any furniture there.' : 'Tell the soul which room, so it can step into any furniture there.']],
    uses: (G, r, who) => (r.s === 0 && who === B && beside(G, B, 'Observatory', 'telescope') ? [{ k: 'look', label: 'Look through the telescope' }] : []),
    use(G, r) { r.s = 1; G.say = { body: 'You read the stars. Tell the soul which room. You can look again from the ritual card.', soul: 'The body has read the stars. Ask which room they spelled.' }; },
    check(G, r) { if (r.s === 1 && G.inside && inRoom(G, G.inside, r.d.to)) r.s = 2; } },
  book: { name: 'The right book', icons: ['book'], set(G, r) { const [a, b] = shuffle(G, BOOKS), t = shuffle(G, [...a, ...b]); r.d = { books: t, want: Math.floor(rnd(G) * t.length) }; }, again: (r, who) => who === O && r.s === 1,
    lines: (r, eye) => [[O, 'Read the name carved on the chapel altar. Only you can.'], [B, r.s && eye === B ? 'Ask the soul for the exact name, then find that book in the library.' : 'Find that exact book on the library shelves.']],
    uses: (G, r, who) => (r.s === 0 && who === O && beside(G, O, 'Chapel', 'altar') ? [{ k: 'read', label: 'Read the altar' }] : r.s === 1 && who === B && beside(G, B, 'Library', 'shelf') ? [{ k: 'book', label: 'Take a book', choose: r.d.books }] : []),
    use(G, r, who, a) { if (r.s === 0) { r.s = 1; G.say = { soul: 'You read the altar. Tell the body the exact name. You can look again from the ritual card.', body: 'The soul has read a name on the altar. Ask for it, word for word.' }; return; }
      if (a.arg === r.d.want) r.s = 2; else { G.scream = 1; G.say.body = 'Wrong book! It screams, and the ghost hears.'; G.say.soul = 'Wrong book! Check the name again on your ritual card.'; } } },
  dinner: { name: 'Dinner for three', icons: ['plate'], lines: () => [['both', 'Both be in the dining room.'], ['ghost', 'It must end its move in there too, without catching anyone. The soul can rattle the table to hold it.']], uses: () => [],
    check(G, r, when) { const in2 = inRoom(G, G.body, 'Dining room') && inRoom(G, G.soul, 'Dining room'); r.s = in2 ? 1 : 0; if (when === 'ghost' && in2 && inRoom(G, G.ghost, 'Dining room')) r.s = 2; } },
  lights: { name: 'Three lights', icons: ['candle'], set(G, r) { r.d = { rooms: shuffle(G, NAMES).slice(0, 3), lit: [] }; }, lines: r => r.d.rooms.map(n => [B, `Light a candle in the ${low(n)}.`, r.d.lit.includes(n)]),
    uses: (G, r, who) => { const t = who === B && roomOf(G, G.body); return t && r.d.rooms.includes(t.n) && !r.d.lit.includes(t.n) ? [{ k: 'light', label: 'Light a candle here', matches: 1 }] : []; },
    use(G, r) { const n = roomOf(G, G.body).n; r.d.lit.push(n); G.glow.push([...G.body]); if (r.d.lit.length === 3) r.s = 3; }, end: 3 },
  whispers: { name: 'Whispers in the walls', icons: ['whisper'], end: 1, set(G, r) { const t = shuffle(G, Object.values(G.T).filter(t => !t.n && !t.arm)).slice(0, 3); r.d = { at: t.map(t => sq(t, pick(G, [0, 2, 6, 8]))), n: 0, seen: [], line: Math.floor(rnd(G) * WHISPERS.length) }; r.d.of = r.d.at.length; },
    lines: r => [[B, 'Look for whispers in the corridor walls. Only you can see them, so point them out.', false], [O, `Drift into the wall at each one. ${r.d.n} of ${r.d.of} so far.`, false]], uses: () => [], count: r => `${r.d.n}/${r.d.of}`, after: r => ` “${WHISPERS[r.d.line].join(' ')}”`,
    check(G, r) { const n = r.d.at.length; r.d.at = r.d.at.filter(p => !same(p, G.soul)); if (r.d.at.length < n) { G.say.soul = `You catch a whisper: “…${WHISPERS[r.d.line][r.d.n]}…”`; r.d.n++; } if (!r.d.at.length) r.s = 1; } },
};
const LAST = {
  trap: { name: 'Trap it in the crypt', icons: ['coffin'],
    lines: () => [['ghost', 'Lure it into the crypt. The soul can step into the coffin and rattle it.'], ['both', 'Be on the same square in the crypt, with the ghost in there too. Then the body exorcises it, for 3 matches.']],
    uses: (G, r, who) => (who === B && inRoom(G, G.body, 'Crypt') ? [{ k: 'end', label: 'Exorcise it for good', matches: 3, why: same(G.body, G.soul) ? '' : 'Be on the same square first' }] : []),
    use(G, r) { if (inRoom(G, G.ghost, 'Crypt')) r.s = 2; else G.say = { body: 'Nothing happens. The ghost wasn’t in here.', soul: 'Wasted. The ghost wasn’t in the crypt.' }; },
    check(G, r) { if (r.s < 2) r.s = inRoom(G, G.ghost, 'Crypt') ? 1 : 0; } },
  // the ghost makes for the bones while they burn, and if it gets into the crypt they go out
  burn: { name: 'Burn the bones', icons: ['bones'], set(G, r) { r.d = { from: notIn(G, ''), left: 0 }; place(G, 'bones', r.d.from); }, count: r => (r.s === 2 ? `burning, ${r.d.left} to go` : ''),
    lines: r => [[B, `Carry the bones from the ${low(r.d.from)} to the crypt. The tether is only ${BONES} while you hold them.`], [B, 'Set light to them in there, for 2 matches. The flash throws the ghost to the far end of the house.'], ['ghost', `Keep it out of the crypt while they burn, for ${BURN} of its turns. It goes for the bones, not you. If it gets in, the flames go out and you must light them again.` + (r.s === 2 ? ` ${r.d.left} to go.` : '')], ['both', 'When they’ve burned, be on the same square in the crypt.']],
    uses: (G, r, who) => (r.s < 2 && who === B && inRoom(G, G.body, 'Crypt') && (G.hold.body === 'bones' || G.items.bones && near(G.body, G.items.bones)) ? [{ k: 'light', label: G.hold.body ? 'Lay down the bones and light them' : 'Light the bones', matches: 2 }] : []),
    use(G, r) { if (G.hold.body === 'bones') { G.hold.body = null; G.items.bones = [...G.body]; } if (G.summon && G.summon.why === 'bones') G.summon = null; r.s = 2; r.d.left = BURN; G.flung = 1; },
    check(G, r, when) { if (r.s < 2) r.s = lies(G, 'bones', 'Crypt') ? 1 : 0;
      if (r.s === 2 && inRoom(G, G.ghost, 'Crypt')) { r.s = 1; r.d.left = 0; G.snuffed = 1; } else if (r.s === 2 && when === 'ghost' && --r.d.left <= 0) { r.s = 3; delete G.items.bones; G.say = { body: 'The bones are ash. Meet in the crypt, on one square!', soul: 'The bones are ash. Meet in the crypt, on one square!' }; }
      if (r.s === 3 && inRoom(G, G.body, 'Crypt') && same(G.body, G.soul)) r.s = 4; } },
};
const BOOKS = [['The Quiet House', 'The Quiet Hour', 'The Quiet Horse'], ['Dust to Dust', 'Dust to Dusk', 'Dusk to Dust'], ['The Second Key', 'A Second Key', 'The Second Kiss'], ['Under the Stairs', 'Under the Stars', 'Under the Stares'], ['What the Bell Said', 'What the Bell Saw', 'When the Bell Said'], ['Mrs Vane’s Hands', 'Mr Vane’s Hands', 'Mrs Vane’s Hounds']];
const WHISPERS = [['I only wanted', 'someone to sit', 'at my table'], ['they shut the door', 'and forgot', 'I was still inside'], ['count the stairs', 'there is one more', 'at night'], ['I hear you breathing', 'both of you', 'only one is warm'], ['tell my mother', 'I found the key', 'too late']];
const near = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) <= 1;
const glow = (G, room, thing) => { G.glow.push(sq(G.T[find(G, room)], ROOMS[room].things[thing][0])); };
const defOf = r => RITUALS[r.id] || LAST[r.id];
const goal = r => defOf(r).end || defOf(r).lines(r).length;
const live = G => (G.last ? [G.last] : G.rituals.filter(r => !r.done));
function curse(G, n) { const here = [G.body, G.soul].map(p => (roomOf(G, p) || {}).n), a = shuffle(G, NAMES.filter(x => !here.includes(x) && !G.cursed.includes(find(G, x)))).slice(0, n).map(x => find(G, x)); G.cursed.push(...a); for (const i of a) if (rnd(G) < .5) G.live.push(i); G.hazed = G.hazed.filter(q => !a.includes(q)); }
const child = G => G.rituals.find(r => r.id === 'shadow' && !r.done);

/* ---------- Starting ---------- */
function start(o = {}) {
  const G = { v: 6, gid: o.gid || '', level: LEVELS[o.level] ? o.level : 'normal', rs: 0, h: '', turn: 1, actions: ACTIONS, matches: HOLD, blobs: 3, hold: { body: null, soul: null }, items: {}, glow: [], cursed: [], live: [], woken: [], summon: null, lure: null, fire: null, scorch: {}, marks: { body: null, soul: null }, skimmed: false, inside: null, hazed: [], seen: null, met: [], hit: null, over: null, last: null, caught: 0, say: {} };
  G.rs = (o.seed ?? Math.floor(Math.random() * 2 ** 31)) | 0; G.h = String(G.rs);
  G.nerve = G.max = LEVELS[G.level].nerve; house(G); const h = G.T[G.hall]; G.body = sq(h, 4); G.soul = sq(h, 4); G.ghost = pick(G, free(G, 'Crypt'));
  const ids = o.rituals || shuffle(G, Object.keys(RITUALS)).slice(0, 3); G.rituals = ids.map(id => ({ id, s: 0, d: null, done: false })); G.lastId = o.last || pick(G, Object.keys(LAST));
  G.rituals.forEach(r => RITUALS[r.id].set && RITUALS[r.id].set(G, r)); curse(G, 3);
  G.say = { body: 'You’re in the hall. Tap where you want to walk, or tap a thing to see what it does. Only you can see which rooms are haunted.', soul: 'You’re in the hall. You can drift through walls, and only you can see the ghost.' }; look(G); return G;
}

/* ---------- Planning a move ---------- */
// Nobody gets dragged: a move that would overstretch the tether can't be made. The other one has to come closer first.
function plan(G, who, to) {
  const end = to, me = G[who], see = spotted(G) || mirrored(G), pal = other(who), max = limit(G), c = who === O && child(G), lead = c && c.d.follow;
  const near6 = p => tether(p, G[pal]) <= max, clear = p => !(see && same(p, G.ghost)) && !(who === B && fireAt(G, p));
  const has = r => k(end) in r.dist;
  if (same(end, me)) return { none: true };
  if (who === O && isFurn(G, end)) return { no: 'You can drift through furniture, but not stop on it.' };
  const tryAll = go => { let r = go(p => near6(p) && clear(p)); if (has(r)) return { r }; r = go(clear); if (has(r)) return { r, taut: true }; r = go(() => true); return has(r) ? { r, risky: true } : null; };
  const foot = ok => walk(G, me, 999, ok), air = ok => drift(G, me, ok);
  let x = who === B ? tryAll(foot) : lead && !inWall(G) ? tryAll(foot) : null; if (who === O && (!x || x.taut || x.risky)) x = tryAll(air);      // with the child behind you, go by the floor if you can
  if (!x) return { no: 'You can’t get there from here.' };
  const path = route(x.r, end), n = path.length, cost = n, t = tether(end, G[pal]), bits = []; let bad = false;
  if (x.risky) { bad = true; bits.push(who === B && G.fire && path.some(p => fireAt(G, p)) ? 'Your fire is in the way.' : who === B && !mirrored(G) ? 'The soul can see the ghost in the way.' : 'The ghost is in the way.'); }
  if (cost > G.actions) { bad = true; bits.push(`You only have ${plural(G.actions, 'action')} left.`); } else bits.push(`Leaves ${plural(G.actions - cost, 'action')}.`);
  if (x.taut) { bad = true; bits.push(t > max ? `The tether would be ${t}, and it stops at ${max}. The ${pal} needs to come ${plural(t - max, 'square')} closer first.` : `The way there stretches the tether past ${max}. The ${pal} needs to come closer first.`); }
  else bits.push(`Tether goes from ${tether(G.body, G.soul)} to ${t}.`);
  const u = path.map(p => roomOf(G, p)).find(u => u && u !== roomOf(G, me) && G.cursed.includes(u.c + ',' + u.r) && !G.woken.includes(u.c + ',' + u.r));
  if (u && who === B && G.hazed.includes(u.c + ',' + u.r)) bits.push(`The ${low(u.n)} is haunted: the ghost may start its next turn there.`);
  if (lead && path.some((p, i) => !joined(G, i ? path[i - 1] : me, p) || isFurn(G, p))) bits.push('The child can’t follow you that way.');
  if (who === O && G.inside) bits.push('You step out first.');
  if (who === O && !isOpen(G, end)) bits.push(`Inside a wall you only see ${INWALL} squares.`);
  return { who, path, cost, bad, title: `${plural(n, 'step')} = ${plural(cost, 'action')}`, note: bits.join(' '), to: end };
}
// the furthest square along a path you can afford (for "go as far as you can")
function reach(G, who, path) { let best = null; for (const p of path) { const q = plan(G, who, p); if (!q.no && !q.none && !q.bad) best = p; } return best; }

/* ---------- What you can do now ---------- */
function options(G, who) {
  const o = [], me = G[who], add = (a, label, more = {}) => { const m = more.matches || 0, b = more.blobs || 0; let why = more.why || ''; if (!why && !more.free && !G.actions) why = 'No actions left'; if (!why && G.matches < m) why = `Needs ${plural(m, 'match')}`; if (!why && G.blobs < b) why = `Needs ${b} ectoplasm`; o.push(Object.assign({ a, label }, more, { why })); };
  const h = held(G, who);
  for (const [i, r] of (G.last ? [[-1, G.last]] : G.rituals.map((r, i) => [i, r]).filter(([, r]) => !r.done))) for (const u of defOf(r).uses(G, r, who)) add('use', u.label, Object.assign({ hot: 1, r: i }, u));
  for (const d of doors(G).filter((d, i, a) => same(d.at, me))) add('open', doors(G).filter(q => same(q.at, me)).length > 1 ? `Open the ${d.side} door` : 'Open the door', { hot: 1, id: d.to });
  const full = who === B && h && h.id === 'mirror' ? 'Your hands are full' : ''; if (full) for (const u of o) if (u.matches && !u.why) u.why = full;
  if (h) add('drop', `Put down ${h.name}`, { hot: 1, why: who === O && inWall(G) ? 'Not inside a wall' : '' });
  else for (const id in G.items) if (!ITEMS[id].self && !(id === 'bones' && burning(G)) && ITEMS[id].realm === who && same(G.items[id], me)) add('pick', `Pick up ${ITEMS[id].name}`, { hot: 1, id, drag: id === 'bones' ? haul(G) : null, how: ITEMS[id].how });
  if (who === B) {
    if (beside(G, B, 'Kitchen', 'stove')) add('stove', 'Take a match', { hot: 1, why: G.matches >= HOLD ? `You have all ${HOLD}` : '' });
    add('throw', 'Light a fire', { matches: 2, why: full || (G.fire ? 'One fire at a time' : '') }); const t = roomAtDoor(G, me); add('exorcise', 'Exorcise', { matches: 3, why: full || (!t ? 'Stand at a room’s door' : t.n === 'Crypt' ? 'The crypt is its home' : ''), room: t && t.n });
  } else {
    add('skim', 'Skim the ghost', { why: G.skimmed ? 'Once a turn' : G.blobs >= TANK ? `You have all ${TANK}` : G.inside ? 'Not from inside things' : spotted(G) && tether(G.soul, G.ghost) <= SKIM ? '' : `Get within ${SKIM} squares` });
    if (G.inside) add('rattle', 'Rattle it', { blobs: RATTLE }); else add('enter', 'Step into a thing', { blobs: ENTER, why: hosts(G).length ? '' : 'Get beside something' });
    if (!same(G.body, G.soul)) { add('pull', 'Pull body', { blobs: PULL }); add('back', 'Return', { blobs: BACK }); }
  }
  return o;
}
const landing = (G, p) => { const w = drift(G, p).dist; return Object.keys(w).filter(s => w[s] > 0).sort((a, b) => w[a] - w[b]).map(unk).find(q => isOpen(G, q) && !isFurn(G, q) && !same(q, G.ghost)); };
// where something put down ends up: never in a wall or on furniture, where nobody could pick it up again
const settle = (G, p) => (isOpen(G, p) && !isFurn(G, p) ? [...p] : landing(G, p));
// Things the soul can step into: furniture or ornaments one square away, walls or no walls. From inside it can rattle them, and the ghost goes to the floor beside.
const hosts = G => { const o = []; for (const i of G.known) { const t = G.T[i]; for (const n of (t.n ? fill(t) : DECO[t.ex])) { const q = sq(t, n); if (Math.max(Math.abs(q[0] - G.soul[0]), Math.abs(q[1] - G.soul[1])) <= 1 && tether(q, G.body) <= limit(G) && !same(q, G.inside)) o.push(k(q)); } } return o; };
const floorBy = (G, q) => { const w = walk(G, G.ghost).dist, t = tileAt(G, q), a = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(n => sq(t, n)).filter(p => isOpen(G, p) && !isFurn(G, p)), d = p => Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])); return a.sort((x, y) => d(x) - d(y) || (w[k(x)] ?? 99) - (w[k(y)] ?? 99))[0]; };
// Where the soul ends up when the body lifts the bones and the tether shortens.
const haul = G => { if (tether(G.body, G.soul) <= BONES) return null; const p = route(drift(G, G.soul), G.body), i = p.findIndex(q => tether(q, G.body) <= BONES && !isFurn(G, q) && !same(q, G.ghost)); return i < 0 ? [[...G.body]] : p.slice(0, i + 1); };
// Who the ghost goes for on a roll: the body, or the soul if only the soul is in reach. A noise wins if it's closer than that.
// Fire is in its way. If there's no way round, it waits as close as it can get.
function target(G, roll) { const from = G.summon ? G.summon.at : G.ghost, w = walk(G, from, 999, p => !fireAt(G, p)), D = p => w.dist[k(p)] ?? 99, bones = burning(G), soul = !bones && roll != null && D(G.soul) <= roll && D(G.body) > roll, to = bones || (soul ? G.soul : G.body), one = (why, to) => ({ why, to, d: D(to), w, path: route(w, to) });
  if (G.lure && D(G.lure.at) < D(to)) return one('lure', G.lure.at); if (D(to) < 99) return one(bones ? 'bones' : soul ? O : B, to);
  const a = route(walk(G, from), to), i = a.findIndex(p => fireAt(G, p)); return { why: 'fire', to, d: 99, w, path: a.slice(0, Math.max(0, i)) }; }
// Noise or prey? Which one the ghost would go for from here, over every face of its die. at: where a noise would be, if there isn't one yet.
// d and pd: steps to the noise and to the body (or the burning bones). reach: the lowest roll that would make it go for the soul instead, or 0.
function choice(G, at) {
  const g = Object.assign({}, G, at ? { lure: { at, turns: LURE } } : {}); if (!g.lure) return null; const t = target(g), q = target(Object.assign({}, g, { lure: null })), die = LEVELS[G.level].die, got = die.filter(n => target(g, n).why === O);
  return { at: g.lure.at, why: t.why, d: t.w.dist[k(g.lure.at)] ?? 99, pd: q.why === 'fire' ? 99 : q.d, prey: q.to, path: t.path, from: G.summon ? G.summon.at : G.ghost, reach: got.length ? Math.min(...got) : 0 };
}
const throwable = G => Object.keys(walk(G, G.body, THROW, p => !fireAt(G, p)).dist).filter(s => s !== k(G.body) && !((G.scorch[s] || 0) > G.turn));

/* ---------- Doing things ---------- */
const NO = m => { const e = new Error(m); e.rule = true; throw e; };
function look(G) { const s = sight(G, O), b = sight(G, B); if (spotted(G)) G.seen = [...G.ghost]; else if (G.seen && G.hold.soul !== 'tune' && s.has(k(G.seen))) G.seen = null;
  for (const id in G.items) if ((ITEMS[id].realm === O ? s : b).has(k(G.items[id])) && !G.met.includes(id)) G.met.push(id);
  for (const id of G.cursed) if (!G.hazed.includes(id) && [0, 1, 2, 3, 4, 5, 6, 7, 8].some(n => b.has(k(sq(G.T[id], n))))) G.hazed.push(id);
  for (const r of G.rituals) if (r.id === 'whispers' && !r.done) for (const p of r.d.at) if (!r.d.seen.some(q => same(p, q)) && tileAt(G, p) && [-1, 0, 1].some(x => [-1, 0, 1].some(y => b.has(k([p[0] + x, p[1] + y]))))) r.d.seen.push(p); }
function run(G0, cmd) {
  const G = copy(G0), frames = []; G.hit = null;
  const f = (t, more) => { look(G); frames.push(Object.assign({ t }, more, { G: copy(G) })); };
  const pay = n => { if (G.actions < n) NO('Not enough actions left.'); G.actions -= n; };
  const spend = o => { if (G.matches < (o.matches || 0)) NO('Not enough matches.'); if (G.blobs < (o.blobs || 0)) NO('Not enough ectoplasm.'); G.matches -= o.matches || 0; G.blobs -= o.blobs || 0; };
  // home to the crypt. After a catch in there, it goes to the furthest room instead, so it isn't on top of you again at once.
  const den = hit => { const a = walk(G, G.body).dist, b = walk(G, G.soul).dist, d = p => Math.min(a[k(p)] ?? 99, b[k(p)] ?? 99), away = burning(G) || hit && (inRoom(G, G.body, 'Crypt') || inRoom(G, G.soul, 'Crypt')); let c = free(G, 'Crypt'), name = 'crypt';
    if (away) { const t = G.known.map(i => G.T[i]).filter(t => t.n && t.n !== 'Crypt').sort((x, y) => d(sq(y, 4)) - d(sq(x, 4)))[0]; if (t) { c = free(G, t.n); name = low(t.n); } }
    G.ghost = c.sort((x, y) => d(y) - d(x))[0]; G.seen = null; if (G.summon && G.summon.why === 'curse') settleCurses(); G.summon = null; return name; };
  const settleCurses = () => { G.cursed = G.cursed.filter(i => !G.woken.includes(i)); G.live = G.live.filter(i => !G.woken.includes(i)); G.hazed = G.hazed.filter(i => !G.woken.includes(i)); G.woken = []; };
  const caught = who => { G.nerve--; G.caught++; G.hit = who; G.end = (roomOf(G, G[who]) || {}).n || ''; f('caught', { who }); const at = den(true); G.lure = null; const m = `The ghost caught the ${who}! You lose 1 nerve, and it goes back to the ${at}.`; G.say = { body: m, soul: m }; if (G.nerve <= 0) { G.over = 'lost'; G.end = { who, room: G.end }; } else delete G.end; f('den'); };
  const check = when => { if (G.over) return; for (const r of live(G)) { const d = defOf(r), was = r.s; if (d.check) d.check(G, r, when); if (G.snuffed) { delete G.snuffed; G.say = { body: 'The flames went out! The ghost got into the crypt. Light the bones again.', soul: 'The ghost got into the crypt and put the flames out. The body has to light the bones again.' }; f('snuff', { at: G.items.bones }); }
      if (r.s >= goal(r)) { r.done = true; if (r === G.last) { G.over = 'won'; f('won'); return; }
      curse(G, 2); const m = `${d.name}: done!${d.after ? d.after(r) : ''} Two more rooms are haunted.`; G.say = { body: m, soul: m }; f('ritual', { id: r.id }); } else if (r.s > was) f('progress', { id: r.id }); }
    if (!G.last && G.rituals.every(r => r.done)) { G.last = { id: G.lastId, s: 0, d: null, done: false }; if (LAST[G.lastId].set) LAST[G.lastId].set(G, G.last); const m = `All three are done. The last ritual: ${low(LAST[G.lastId].name)}.`; G.say = { body: m, soul: m }; f('last'); check(when); } };
  // doom: this move ends in a catch, so both players get to watch it come. grand: the last roll of the last ritual.
  const ghostMove = extra => {
    let came = '';
    if (G.summon && !extra) { const s = G.summon, on = same(s.at, G.body) ? B : same(s.at, G.soul) ? O : null; G.ghost = [...s.at]; G.summon = null; settleCurses(); const where = s.why === 'bones' ? 'on the bones' : `in the ${low(s.room)}`;
      G.say = { body: on ? 'It’s here!' : 'The ghost is on the move.', soul: spotted(G) ? `The ghost appears ${where}!` : `The ghost has gone to appear ${where}.` }; f('arrive', { at: s.at, doom: !!on, prey: on, saw: spotted(G) }); came = s.why === 'bones' ? 'It appeared on the bones' : `It appeared in the ${low(s.room)}`; check('gstep'); if (G.over) return; if (on) { caught(on); check('ghost'); return; } }
    else if (!extra) settleCurses();
    const n = pick(G, LEVELS[G.level].die), roll = n; const t = target(Object.assign({}, G, { summon: null }), roll), saw = spotted(G), path = t.path.slice(0, roll), end = path.findIndex(p => same(p, G.body) || same(p, G.soul)), doom = end >= 0, steps = doom ? path.slice(0, end + 1) : path, prey = doom ? (same(path[end], G.body) ? B : O) : null;
    const name = { body: 'the body', soul: 'you', lure: 'the noise', bones: 'the burning bones' }[t.why], stay = !path.length, held = t.why === 'fire' ? 'The fire is holding it back.' : 'The noise is holding it.', said = `rolled a ${n}`;
    G.say = { body: doom ? 'It’s coming!' : 'The ghost is moving. You can’t see it.', soul: doom ? 'It’s coming!' : saw ? (stay ? held : t.why === 'fire' ? `It ${said} but the fire is in its way.` : `It ${said} and is going for ${name}.`) : 'The ghost is moving, out of your sight.' }; f('roll', { n: roll, saw, doom, prey, extra: !!extra, grand: !!G.last && G.last.id === 'burn' && G.last.s === 2 && G.last.d.left === 1 });
    steps.forEach((p, i) => { G.ghost = p; f('gstep', { p, i, doom, prey, left: steps.length - 1 - i }); check('gstep'); });
    // say why it stopped where it did, so a ghost that doesn't move never looks like a mistake
    const start = came ? `${came} and ${said}` : `The ghost ${said}`, there = t.why === 'lure' && same(G.ghost, t.to);
    const why = t.why === 'fire' ? `${start}, but the fire is the only way to ${bonesOr(G)}, so it ${steps.length ? `stopped after ${steps.length === 1 ? '1 step' : steps.length + ' steps'}` : 'didn’t move'}.` : there ? `${start}, but the noise ${stay ? 'kept it where it is' : 'stopped it there'}. The noise has faded now.` : `${start} and went for ${name}.`;
    if (there) G.lure = null;      // it's found what made the noise
    if (doom) { caught(prey); if (prey === O && t.why === B) { const m = ' It was after the body, and the soul was in its way.'; G.say.body += m; G.say.soul += m; } } else G.say = { body: 'The ghost has moved. Ask the soul where it is.', soul: !spotted(G) ? 'The ghost has moved, but you can’t see it.' : why };
    check('ghost');
  };
  // walking into a haunted room. If the curse is live, the ghost starts its next turn in there. Only the soul can tell.
  const wake = (t, who) => { const id = t.c + ',' + t.r, up = G.live.includes(id), eye = seesLive(G, id), nm = low(t.n), haze = G.hazed.includes(id); G.woken.push(id); if (up) G.summon = { at: sq(t, 4), why: 'curse', room: t.n };
    G.say = { body: `${haze ? `The haze pours out of the ${nm}` : `The ${nm} was haunted`}. Something may be coming. Ask the soul.`, soul: !eye ? `Something stirs in the ${nm}, but you can’t see in from here.` : up ? `It’s forming in the ${nm}! The ghost will start its next turn there.` : `Something stirred in the ${nm}, but nothing’s forming. You’re safe.` }; f('wake', { at: sq(t, 4), who, id, haze, up: up && eye, eye }); };
  // the child keeps one step behind the soul, along the floor
  const lead = (from, to) => { const r = child(G); if (!r) return; const c = G.items.shadow; if (r.d.follow) { if (joined(G, from, to) && !isFurn(G, to)) G.items.shadow = [...from]; else { r.d.follow = false; G.say.soul = 'The child can’t follow you there. It’s lost you.'; } } if (!r.d.follow && isOpen(G, to) && same(c, to)) { r.d.follow = true; G.say.soul = 'The child takes your hand. Lead it along the floor to the nursery.'; } };
  const lose = () => { const r = child(G); if (r && r.d.follow) { r.d.follow = false; G.say.soul = (G.say.soul ? G.say.soul + ' ' : '') + 'The child has lost you.'; } };
  try {
    if (G.over) NO('The game is over.');
    const who = cmd.who;
    if (cmd.c === 'move') {
      const P = plan(G, who, cmd.to); if (P.no || P.none) NO(P.no || 'You’re already there.'); if (P.bad) NO(P.note);
      G.say = {}; let last = roomOf(G, G[who]), stop = false;
      for (let i = 0; i < P.path.length && !stop; i++) {
        const p = P.path[i], from = G[who];
        if ((spotted(G) || (who === B && mirrored(G))) && P.path.slice(i).some(q => same(q, G.ghost))) { G.say[who] = who === B && !mirrored(G) ? 'You stop short. The soul has spotted the ghost ahead.' : 'You stop short. The ghost is ahead.'; break; }
        G.actions--; G[who] = p; if (who === O) { G.inside = null; lead(from, p); }
        const hit = isOpen(G, p) && same(p, G.ghost) ? who : null; f('step', { who, p, i, left: P.path.slice(i + 1), doom: !!hit }); check('step'); if (G.over) break;
        if (hit) { caught(hit); check('step'); break; }
        const rm = roomOf(G, p), id = rm && rm.c + ',' + rm.r; if (rm && rm !== last && G.cursed.includes(id) && !G.woken.includes(id)) { wake(rm, who); check('step'); break; } last = rm;
      }
    } else if (cmd.c === 'mark') {
      if (!cmd.at || !tileAt(G, cmd.at)) NO('You can only mark places you’ve found.'); const off = same(G.marks[who], cmd.at); G.marks[who] = off ? null : [...cmd.at]; G.say = Object.assign({}, G.say, off ? {} : { [other(who)]: `The ${who} marked a square for you.` }); f('mark', { who, at: cmd.at, off });
    } else if (cmd.c === 'do') {
      const o = options(G, who).find(o => o.a === cmd.a && (cmd.k == null || o.k === cmd.k) && (cmd.r == null || o.r === cmd.r) && (cmd.id == null || o.id === cmd.id)); if (!o) NO('You can’t do that here.'); if (o.why) NO(o.why + '.');
      if (o.a === 'throw' && !throwable(G).includes(k(cmd.at || []))) NO('You can’t light a fire there.'); if (o.a === 'enter' && !hosts(G).includes(k(cmd.at || []))) NO('You can’t step into that from here.');
      pay(1); spend(o); G.say = {}; const h = held(G, who);
      if (o.a === 'open') { G.known.push(o.id); const t = G.T[o.id], nm = t.n ? `the ${low(t.n)}` : 'another corridor', d = doors(G0).find(d => d.to === o.id && same(d.at, G[who])); look(G); G.say = { [who]: `You found ${nm}.`, [other(who)]: `The ${who} found ${nm}.` }; if (hazy(G, o.id)) G.say.body += ' It’s full of haze: haunted. Warn the soul, who can’t see it.'; f('door', { x: d.x, y: d.y, to: d.to }); }
      if (o.a === 'throw') { G.fire = { at: cmd.at, turns: FIRE }; G.say.body = 'The fire blocks the way for the ghost’s next turn.'; f('throw', { at: cmd.at }); }
      if (o.a === 'rattle') { const on = [...G.inside]; G.lure = { kind: 'rattle', on, at: floorBy(G, on), turns: LURE }; G.say.soul = ''; f('rattle', { at: on }); }
      if (o.a === 'enter') { lose(); const from = G.soul; G.inside = [...cmd.at]; G.soul = [...cmd.at]; G.say.soul = 'You’re inside it. The ghost can’t touch you in here, and you can rattle it.'; f('enter', { at: G.soul, from }); }
      if (o.a === 'skim') { G.blobs++; G.skimmed = true; G.say.soul = 'You skim a little off the ghost.'; f('skim', { at: G.ghost }); }
      if (o.a === 'exorcise') { const t = roomAtDoor(G, G.body), i = t.c + ',' + t.r, inside = tid(G.ghost) === i, saw = spotted(G), was = G.summon; for (const q of ['cursed', 'live', 'woken']) G[q] = G[q].filter(x => x !== i); const forming = !!was && was.room === t.n; if (forming) { G.summon = null; den(); } else if (inside) { const keep = G.summon; den(); G.summon = keep; }
        G.say = { body: `The ${low(t.n)} is clean. Was anything in there? Ask the soul.`, soul: forming ? `It was forming in there. Now the ghost is ${burning(G) ? 'at the far end of the house' : 'back in the crypt'}.` : inside && saw ? `It worked. The ghost is ${burning(G) ? 'at the far end of the house' : 'back in the crypt'}.` : inside ? 'The body exorcised a room, and something howled.' : `The body exorcised the ${low(t.n)}. The ghost wasn’t in there.` }; f('exorcise', { room: i }); }
      if (o.a === 'pull') { const to = settle(G, G.soul); G.body = to; if (!same(to, G.soul)) { G.soul = [...to]; G.inside = null; } G.say.body = 'The soul pulled you through.'; f('fling', { who: B, to }); }
      if (o.a === 'back') { lose(); G.soul = [...G.body]; G.inside = null; f('fling', { who: O, to: G.soul }); }
      if (o.a === 'pick') { delete G.items[o.id]; G.hold[who] = o.id; if (o.id === 'bones' && G.summon && G.summon.why === 'bones') G.summon = null; G.say[who] = `You’re carrying ${ITEMS[o.id].name}. ${ITEMS[o.id].how}`; if (o.id === 'bones') G.say.soul = `The body has the bones, so the tether is only ${BONES}.`; const path = o.drag; if (path) { lose(); G.soul = path[path.length - 1]; G.inside = null; } f('pick', { who, drag: path }); }
      if (o.a === 'drop') { G.items[h.id] = settle(G, G[who]); G.hold[who] = null; if (h.id === 'bones') { G.summon = { at: [...G.items.bones], why: 'bones' }; G.say = { body: 'The ghost will start its next turn on the bones. Get away from them.', soul: 'The body put the bones down. The ghost will start its next turn on them.' }; } f('drop', { who }); }
      if (o.a === 'stove') { G.matches++; G.say.body = G.matches >= HOLD ? `You have all ${HOLD} matches.` : `You take a match. You have ${G.matches}.`; f('stove'); }
      if (o.a === 'use') { const r = o.r < 0 ? G.last : G.rituals[o.r]; defOf(r).use(G, r, who, cmd); f('use', { who, k: o.k, id: r.id }); if (G.scream) { delete G.scream; f('scream'); ghostMove(true); }
        if (G.flung) { delete G.flung; const at = den(true); G.lure = null; G.say = { body: `The bones are burning! The flash threw the ghost to the ${at}. Keep it out of here for ${BURN} of its turns.`, soul: `The bones are burning! The flash threw the ghost to the ${at}, and it’s coming back for them. Keep it out for ${BURN} of its turns.` }; f('flare', { at: G.items.bones }); } }
      check('do');
    } else if (cmd.c === 'end') {
      if (cmd.turn && cmd.turn !== G.turn) NO('That turn has already ended. The ghost has moved.');
      G.say = {};
      if (G.turn === 1) { G.say = { body: 'Something stirs, far away.', soul: 'The ghost is waking up in the crypt. It moves next turn.' }; f('stir'); }
      else {
        ghostMove();
        if (G.lure && --G.lure.turns <= 0) G.lure = null; if (G.fire && --G.fire.turns <= 0) { G.scorch[k(G.fire.at)] = G.turn + 1 + SCORCH; G.fire = null; }
        const c = child(G); if (c && !c.d.follow && !G.over) { const p = route(walk(G, G.items.shadow), c.d.home)[0]; if (p) G.items.shadow = p; }
        check('fade');
      }
      if (!G.over) { G.turn++; G.actions = ACTIONS; G.skimmed = false; G.marks = { body: null, soul: null }; f('turn'); }
    } else NO('Unknown move.');
  } catch (e) { if (e.rule) return { no: e.message }; throw e; }
  look(G); return { G, frames };
}
const card = (G, r, eye) => { const d = defOf(r), n = goal(r), lines = d.lines(r, eye).map((l, i) => ({ who: l[0], text: l[1], done: r.done || (l.length > 2 ? l[2] : r.s > i) })); return { id: r.id, name: d.name, icons: d.icons, done: r.done, lines, count: (d.count && d.count(r)) || `${lines.filter(l => l.done).length}/${lines.length}`, again: !!(d.again && !r.done && eye && d.again(r, eye)) }; };
const api = { target, choice, limit, mirrored, seesLive, hosts, hazy, burning, floorBy, fireAt, haul, HOLD, TANK, ENTER, RATTLE, PULL, BACK, FIRE, BURN, SKIM, SCORCH, LURE, child, VERSION: 6, SIGHT, INWALL, TETHER, ACTIONS, THROW, LEVELS, ROOMS, NAMES, DECO, EX, ITEMS, RITUALS, LAST, start, run, plan, reach, options, sight, spotted, walk, drift, route, tether, doors, touching, throwable, inWall, isOpen, isFurn, tileAt, roomOf, roomAtDoor, held, card, live, find, sq, k, unk, same, plural, landing, shape };
if (typeof module !== 'undefined') module.exports = api; root.Rules = api;
})(typeof window !== 'undefined' ? window : globalThis);
