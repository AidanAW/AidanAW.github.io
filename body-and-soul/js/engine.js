// Body and Soul: the rules, with no screen code. Runs in the browser (window.Rules) and in node.
//
// A game is one plain object, G. run(G, cmd) returns { G, frames } or { no: 'why not' }.
// Every random choice comes from G.rs, so the other phone can replay a command and see the same thing happen.
(function (root) {
const SIGHT = 6, INWALL = 3, TETHER = 6, ACTIONS = 10, THROW = 4, LURE = 2;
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
function sight(G, who) {
  const p = G[who], out = new Set();
  if (who === 'soul' && inWall(G)) { for (let y = -INWALL; y <= INWALL; y++) for (let x = -INWALL; x <= INWALL; x++) { const q = [p[0] + x, p[1] + y]; if (Math.abs(x) + Math.abs(y) <= INWALL && tileAt(G, q)) out.add(k(q)); } return out; }
  const w = walk(G, p, SIGHT); for (const s in w.dist) { out.add(s); if (w.dist[s] < SIGHT) { const a = unk(s); for (const v of DIR) { const q = [a[0] + v[0], a[1] + v[1]]; if (isFurn(G, q) && joined(G, a, q)) out.add(k(q)); } } }
  return out;
}
const spotted = G => sight(G, 'soul').has(k(G.ghost));
const doors = G => { const o = []; for (const i of G.known) { const t = G.T[i]; for (const e of t.ex) { const d = EX[e], u = (t.c + d[2]) + ',' + (t.r + d[3]); if (!G.known.includes(u)) o.push({ at: [t.c * 3 + d[0], t.r * 3 + d[1]], x: t.c * 300 + 150 + d[2] * 150, y: t.r * 300 + 150 + d[3] * 150, to: u }); } } return o; };
// furniture and corridor ornaments touching a square, corners included, in the same tile
const touching = (G, p) => { const t = tileAt(G, p); if (!t) return []; return (t.n ? fill(t) : DECO[t.ex]).map(n => sq(t, n)).filter(q => Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) <= 1); };
const beside = (G, who, room, thing) => { const p = G[who], t = roomOf(G, p); return !!t && t.n === room && ROOMS[room].things[thing].some(n => { const q = sq(t, n); return Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) <= 1; }); };
const roomAtDoor = (G, p) => { for (const v of DIR) { const n = [p[0] + v[0], p[1] + v[1]], t = roomOf(G, n); if (t && t !== tileAt(G, p) && joined(G, p, n)) return t; }
  const t = roomOf(G, p); return t && t.ex.split('').some(e => EX[e][0] === l3(p[0]) && EX[e][1] === l3(p[1])) ? t : null; };

/* ---------- Things to carry ---------- */
// realm: who can see and lift it. heavy: 2 actions a step. solid: no walls while you hold it.
const ITEMS = {
  mirror: { name: 'the mirror', realm: 'body', heavy: 1 }, letters: { name: 'the letters', realm: 'body' }, bones: { name: 'the bones', realm: 'body', heavy: 1 },
  tune: { name: 'the lost tune', realm: 'soul' }, shadow: { name: 'the child’s shadow', realm: 'soul', solid: 1 }, name: { name: 'the ghost’s true name', realm: 'soul', solid: 1 },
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
    lines: r => [[B, `Drag the mirror from the ${low(r.d.from)} to the chapel. It’s heavy: 2 actions a step.`], [O, 'Step into the mirror, for 1 ectoplasm.']],
    uses: (G, r, who) => (r.s === 1 && who === O && lies(G, 'mirror', 'Chapel') && near(G.soul, G.items.mirror) ? [{ k: 'in', label: 'Step into the mirror', blobs: 1 }] : []),
    use(G, r) { delete G.items.mirror; r.s = 2; }, check(G, r) { if (r.s < 2) r.s = lies(G, 'mirror', 'Chapel') ? 1 : 0; } },
  song: { name: 'The lost song', icons: ['musicbox', 'tune'], set(G, r) { r.d = { from: notIn(G, 'Nursery') }; place(G, 'tune', r.d.from); },
    lines: r => [[O, `Bring the lost tune from the ${low(r.d.from)} to the nursery.`], [B, 'Light a candle on the music box.']],
    uses: (G, r, who) => (r.s === 1 && who === B && beside(G, B, 'Nursery', 'box') ? [{ k: 'light', label: 'Light the music box', matches: 1 }] : []),
    use(G, r) { delete G.items.tune; glow(G, 'Nursery', 'box'); r.s = 2; }, check(G, r) { if (r.s < 2) r.s = lies(G, 'tune', 'Nursery') ? 1 : 0; } },
  seance: { name: 'The séance', icons: ['orb'], lines: () => [[B, 'Light a candle on the parlour piano.'], [O, 'Rattle something in the parlour, to call it.'], ['ghost', 'It must come into the parlour. Better if you’re not in there.']],
    uses: (G, r, who) => (r.s === 0 && who === B && beside(G, B, 'Parlour', 'piano') ? [{ k: 'light', label: 'Light the piano candle', matches: 1 }] : []),
    use(G, r) { glow(G, 'Parlour', 'piano'); r.s = 1; },
    check(G, r) { if (r.s === 1 && G.lure && G.lure.kind === 'rattle' && inRoom(G, G.lure.at, 'Parlour')) r.s = 2; if (r.s === 2 && inRoom(G, G.ghost, 'Parlour')) r.s = 3; } },
  letters: { name: 'The burnt letters', icons: ['letters'], set(G) { lay(G, 'letters', pick(G, free(G, 'Library'))); }, lines: () => [[B, 'Take the letters from the library.'], [B, 'Burn them in the kitchen stove.']],
    uses: (G, r, who) => (who === B && G.hold.body === 'letters' && beside(G, B, 'Kitchen', 'stove') ? [{ k: 'burn', label: 'Burn the letters', matches: 1 }] : []),
    use(G, r) { G.hold.body = null; delete G.items.letters; r.s = 2; }, check(G, r) { if (r.s < 2) r.s = G.hold.body === 'letters' || (G.items.letters && !inRoom(G, G.items.letters, 'Library')) ? 1 : 0; } },
  shadow: { name: 'The child’s shadow', icons: ['shadow'], set(G, r) { r.d = { from: notIn(G, 'Nursery') }; place(G, 'shadow', r.d.from); },
    lines: r => [[O, `Walk the child’s shadow from the ${low(r.d.from)} back to the nursery. It can’t go through walls.`]], uses: () => [],
    check(G, r) { if (lies(G, 'shadow', 'Nursery')) { delete G.items.shadow; r.s = 1; } } },
  stars: { name: 'Stargazing', icons: ['telescope'], set(G, r) { r.d = { to: notIn(G, 'Observatory') }; }, lines: r => [[B, 'Look through the telescope in the observatory.'], [O, r.s ? `The stars point to the ${low(r.d.to)}. Step into the furniture there, for 1 ectoplasm.` : 'Go to the room the stars point to.']],
    uses: (G, r, who) => (r.s === 0 && who === B && beside(G, B, 'Observatory', 'telescope') ? [{ k: 'look', label: 'Look at the stars' }] : r.s === 1 && who === O && inRoom(G, G.soul, r.d.to) && touching(G, G.soul).length ? [{ k: 'in', label: 'Step into the furniture', blobs: 1 }] : []),
    use(G, r) { r.s++; } },
  book: { name: 'The right book', icons: ['book'], set(G, r) { const t = shuffle(G, ['Dust to Dust', 'The Quiet House', 'A Second Key', 'Mrs Vane’s Hands', 'What the Bell Said', 'Under the Stairs']).slice(0, 4); r.d = { books: t, want: Math.floor(rnd(G) * 4) }; },
    lines: (r, eye) => [[O, !r.s ? 'Read the name on the chapel altar. Only you can.' : eye === B ? 'Read the name on the altar. Ask them what it said.' : `The altar says “${r.d.books[r.d.want]}”.`], [B, 'Find that book on the library shelves.']],
    uses: (G, r, who) => (r.s === 0 && who === O && beside(G, O, 'Chapel', 'altar') ? [{ k: 'read', label: 'Read the altar' }] : r.s === 1 && who === B && beside(G, B, 'Library', 'shelf') ? [{ k: 'book', label: 'Take a book', choose: r.d.books }] : []),
    use(G, r, who, a) { if (r.s === 0) { r.s = 1; G.say.soul = `The altar says “${r.d.books[r.d.want]}”. Tell the body. It’s on the ritual card if you forget.`; G.say.body = 'The soul has read something on the altar. Ask.'; return; }
      if (a.arg === r.d.want) r.s = 2; else { G.scream = 1; G.say.body = 'Wrong book! It screams, and the ghost hears.'; G.say.soul = `Wrong book! The altar said “${r.d.books[r.d.want]}”.`; } } },
  dinner: { name: 'Dinner for three', icons: ['plate'], lines: () => [['both', 'Both be in the dining room.'], ['ghost', 'It must end its move in there too, without catching anyone. A distraction in there will hold it.']], uses: () => [],
    check(G, r, when) { const in2 = inRoom(G, G.body, 'Dining room') && inRoom(G, G.soul, 'Dining room'); r.s = in2 ? 1 : 0; if (when === 'ghost' && in2 && inRoom(G, G.ghost, 'Dining room')) r.s = 2; } },
  lights: { name: 'Three lights', icons: ['candle'], set(G, r) { r.d = { rooms: shuffle(G, NAMES).slice(0, 3), lit: [] }; }, lines: r => r.d.rooms.map(n => [B, `Light a candle in the ${low(n)}.`, r.d.lit.includes(n)]),
    uses: (G, r, who) => { const t = who === B && roomOf(G, G.body); return t && r.d.rooms.includes(t.n) && !r.d.lit.includes(t.n) ? [{ k: 'light', label: 'Light a candle here', matches: 1 }] : []; },
    use(G, r) { const n = roomOf(G, G.body).n; r.d.lit.push(n); G.glow.push([...G.body]); if (r.d.lit.length === 3) r.s = 3; }, end: 3 },
  whispers: { name: 'Whispers in the walls', icons: ['whisper'], set(G, r) { const t = shuffle(G, Object.values(G.T).filter(t => !t.n && !t.arm)).slice(0, 3); r.d = { at: t.map(t => { const f = [0, 2, 6, 8]; return sq(t, pick(G, f)); }), n: 0 }; r.d.of = r.d.at.length; },
    lines: r => [[O, `Drift into the walls and gather ${r.d.of} whispers.` + (r.d.n ? ` ${r.d.n} so far.` : '')]], uses: () => [], count: r => `${r.d.n}/${r.d.of}`,
    check(G, r) { const n = r.d.at.length; r.d.at = r.d.at.filter(p => !same(p, G.soul)); if (r.d.at.length < n) { r.d.n++; G.say.soul = 'You caught a whisper.'; } if (!r.d.at.length) r.s = 1; } },
};
const LAST = {
  rest: { name: 'Lay it to rest', icons: ['bones'], set(G, r) { r.d = { from: notIn(G, '') }; place(G, 'bones', r.d.from); },
    lines: r => [[B, `Carry the bones from the ${low(r.d.from)} to the crypt. They’re heavy: 2 actions a step.`], ['ghost', 'Lure it into the crypt. Nothing can pass through the coffin.'], ['both', 'Meet on the same square in the crypt, with the ghost in there. Then the body exorcises it, for 3 matches.']],
    uses: (G, r, who) => (r.s >= 1 && who === B && inRoom(G, G.body, 'Crypt') && same(G.body, G.soul) ? [{ k: 'end', label: 'Exorcise it for good', matches: 3 }] : []),
    use(G, r) { if (inRoom(G, G.ghost, 'Crypt')) r.s = 3; else G.say = { body: 'Nothing happens. The ghost wasn’t here.', soul: 'Wasted. The ghost wasn’t in the crypt.' }; },
    check(G, r) { if (r.s < 3) r.s = lies(G, 'bones', 'Crypt') ? (inRoom(G, G.ghost, 'Crypt') ? 2 : 1) : 0; } },
  home: { name: 'Back in your body', icons: ['candle', 'reflect'], count: r => (r.s ? '' : `${r.d.lit}/3 candles`), set(G, r) { r.d = { lit: 0 }; },
    lines: r => [[B, `Light 3 candles beside the coffin.` + (r.d.lit && r.s === 0 ? ` ${r.d.lit} lit.` : '')], ['both', 'End your turn on the same square in the crypt.'], ['ghost', 'If it doesn’t catch you before its move is over, you’re whole again.']],
    uses: (G, r, who) => (r.s === 0 && who === B && inRoom(G, G.body, 'Crypt') && !G.glow.some(p => same(p, G.body)) ? [{ k: 'light', label: 'Light a coffin candle', matches: 1 }] : []),
    use(G, r) { r.d.lit++; G.glow.push([...G.body]); if (r.d.lit === 3) r.s = 1; },
    check(G, r, when) { if (r.s < 1 || r.s > 2) return; const ok = inRoom(G, G.body, 'Crypt') && same(G.body, G.soul); r.s = ok ? 2 : 1; if (when === 'ghost' && ok && !G.hit) r.s = 3; } },
};
const near = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) <= 1;
const glow = (G, room, thing) => { G.glow.push(sq(G.T[find(G, room)], ROOMS[room].things[thing][0])); };
const defOf = r => RITUALS[r.id] || LAST[r.id];
const goal = r => defOf(r).end || defOf(r).lines(r).length;
const live = G => (G.last ? [G.last] : G.rituals.filter(r => !r.done));
function curse(G, n) { const here = [G.body, G.soul].map(p => (roomOf(G, p) || {}).n), a = shuffle(G, NAMES.filter(x => !here.includes(x) && !G.cursed.includes(find(G, x)))).slice(0, n); G.cursed.push(...a.map(x => find(G, x))); }
function drop3(G) { const n = pick(G, NAMES), s = free(G, n).filter(p => !G.boxes.some(b => same(b, p))); G.boxes.push(pick(G, s)); G.boxIn = n; }

/* ---------- Starting ---------- */
function start(o = {}) {
  const G = { v: 1, gid: o.gid || '', level: LEVELS[o.level] ? o.level : 'normal', rs: 0, h: '', turn: 1, actions: ACTIONS, matches: 6, blobs: 3, hold: { body: null, soul: null }, items: {}, glow: [], trail: [], boxes: [], cursed: [], lure: null, seen: null, met: [], hit: null, over: null, last: null, caught: 0, say: {} };
  G.rs = (o.seed ?? Math.floor(Math.random() * 2 ** 31)) | 0; G.h = String(G.rs);
  G.nerve = G.max = LEVELS[G.level].nerve; house(G); const h = G.T[G.hall]; G.body = sq(h, 4); G.soul = sq(h, 4); G.ghost = pick(G, free(G, 'Crypt'));
  const ids = o.rituals || shuffle(G, Object.keys(RITUALS)).slice(0, 3); G.rituals = ids.map(id => ({ id, s: 0, d: null, done: false })); G.lastId = o.last || pick(G, Object.keys(LAST));
  G.rituals.forEach(r => RITUALS[r.id].set && RITUALS[r.id].set(G, r)); curse(G, 3); drop3(G); delete G.boxIn;
  G.say = { body: 'You’re in the hall. Tap a square to plan a move, or a door to open it.', soul: 'You’re in the hall. You can drift through walls, and only you can see the ghost.' }; look(G); return G;
}

/* ---------- Planning a move ---------- */
const step1 = (G, who) => ((held(G, who) || {}).heavy ? 2 : 1);
// Nobody gets dragged: a move that would overstretch the tether can't be made. The other one has to come closer first.
function plan(G, who, to, door) {
  const end = door ? door.at : to, me = G[who], h = held(G, who), solid = h && h.solid, see = spotted(G), each = step1(G, who);
  const near6 = p => tether(p, G[other(who)]) <= TETHER, clear = p => !(see && same(p, G.ghost));
  const go = ok => (who === B || (solid && !inWall(G)) ? walk(G, me, 999, ok) : drift(G, me, ok)), has = r => k(end) in r.dist;
  if (!door && same(end, me)) return { none: true };
  if (who === O && !door && isFurn(G, end)) return { no: 'You can drift through furniture, but not stop on it.' };
  let r = go(p => near6(p) && clear(p)), taut = false, risky = false; if (!has(r)) { r = go(clear); taut = has(r); if (!taut) { r = go(() => true); risky = has(r); } }
  if (!has(r)) return { no: solid && has(drift(G, me)) ? `You can’t take ${h.name} through walls.` : 'You can’t get there from here.' };
  const path = route(r, end), n = path.length, pal = other(who);
  const cost = n * each + (door ? 1 : 0), t = tether(end, G[pal]), bits = []; let bad = false;
  if (risky) { bad = true; bits.push(who === B ? 'The soul can see the ghost in the way.' : 'The ghost is in the way.'); }
  if (cost > G.actions) { bad = true; bits.push(`You only have ${plural(G.actions, 'action')} left.`); } else bits.push(`Leaves ${plural(G.actions - cost, 'action')}.`);
  if (taut) { bad = true; bits.push(t > TETHER ? `The tether would be ${t}, and it stops at ${TETHER}. The ${pal} needs to come ${plural(t - TETHER, 'square')} closer first.` : `The way there stretches the tether past ${TETHER}. The ${pal} needs to come closer first.`); }
  else bits.push(`Tether goes from ${tether(G.body, G.soul)} to ${t}.`);
  if (each > 1) bits.push(`Carrying ${h.name} costs 2 a step.`);
  if (who === B) { const eye = sight(G, B), c = path.map(p => roomOf(G, p)).find(u => u && u !== roomOf(G, me) && G.cursed.includes(u.c + ',' + u.r) && eye.has(k(sq(u, 4)))); if (c) bits.push(`The ${low(c.n)} is cursed: 1 in 2 it wakes the ghost.`); }
  if (who === O && !isOpen(G, end)) bits.push(`Inside a wall you only see ${INWALL} squares.`);
  const title = door ? (n ? `${plural(n, 'step')} and open the door` : 'Open this door') : plural(n, 'step');
  return { who, path, cost, bad, title: `${title} = ${plural(cost, 'action')}`, note: bits.join(' '), door, to: end };
}
// the furthest square along a path you can afford (for "go as far as you can")
function reach(G, who, path) { let best = null; for (const p of path) { const q = plan(G, who, p); if (!q.no && !q.none && !q.bad) best = p; } return best; }

/* ---------- What you can do now ---------- */
function options(G, who) {
  const o = [], me = G[who], add = (a, label, more = {}) => { const m = more.matches || 0, b = more.blobs || 0; let why = more.why || ''; if (!why && !more.free && !G.actions) why = 'No actions left'; if (!why && G.matches < m) why = `Needs ${plural(m, 'match')}`; if (!why && G.blobs < b) why = `Needs ${b} ectoplasm`; o.push(Object.assign({ a, label }, more, { why })); };
  const h = held(G, who);
  for (const [i, r] of (G.last ? [[-1, G.last]] : G.rituals.map((r, i) => [i, r]).filter(([, r]) => !r.done))) for (const u of defOf(r).uses(G, r, who)) add('use', u.label, Object.assign({ hot: 1, r: i }, u));
  if (h) add('drop', `Put down ${h.name}`, { free: 1, hot: 1, why: who === O && inWall(G) ? 'Not inside a wall' : '' });
  else for (const id in G.items) if (ITEMS[id].realm === who && same(G.items[id], me)) add('pick', `Pick up ${ITEMS[id].name}`, { hot: 1, id });
  if (who === B) {
    if (beside(G, B, 'Kitchen', 'stove') && G.matches < 3) add('stove', 'Take a match', { hot: 1 });
    add('throw', 'Throw matches', { matches: 2 }); const t = roomAtDoor(G, me); add('exorcise', 'Exorcise', { matches: 3, why: t ? '' : 'Stand at a room’s door', room: t && t.n });
  } else { add('rattle', 'Rattle', { blobs: 2, why: inWall(G) ? 'Not inside a wall' : touching(G, me).length ? '' : 'Stand by furniture' }); add('pull', 'Pull body', { blobs: 3 }); add('back', 'Return', { blobs: 3 }); }
  return o;
}
const landing = (G, p) => { const w = drift(G, p).dist; return Object.keys(w).filter(s => w[s] > 0).sort((a, b) => w[a] - w[b]).map(unk).find(q => isOpen(G, q) && !isFurn(G, q) && !same(q, G.ghost)); };
// where something put down ends up: never in a wall or on furniture, where nobody could pick it up again
const settle = (G, p) => (isOpen(G, p) && !isFurn(G, p) ? [...p] : landing(G, p));
// Who the ghost goes for on a roll: the body, or the soul if only the soul is in reach. A distraction wins if it's closer than that.
function target(G, roll) { const w = walk(G, G.ghost), D = p => w.dist[k(p)] ?? 99, soul = roll != null && D(G.soul) <= roll && D(G.body) > roll, to = soul ? G.soul : G.body;
  return G.lure && D(G.lure.at) < D(to) ? { why: 'lure', to: G.lure.at, d: D(G.lure.at), w } : { why: soul ? O : B, to, d: D(to), w }; }
const throwable = G => Object.keys(walk(G, G.body, THROW).dist).filter(s => s !== k(G.body));

/* ---------- Doing things ---------- */
const NO = m => { const e = new Error(m); e.rule = true; throw e; };
function look(G) { const s = sight(G, O), b = sight(G, B); if (s.has(k(G.ghost))) G.seen = [...G.ghost]; else if (G.seen && s.has(k(G.seen))) G.seen = null;
  for (const id in G.items) if ((ITEMS[id].realm === O ? s : b).has(k(G.items[id])) && !G.met.includes(id)) G.met.push(id); }
function run(G0, cmd) {
  const G = copy(G0), frames = []; G.hit = null;
  const f = (t, more) => { look(G); frames.push(Object.assign({ t }, more, { G: copy(G) })); };
  const pay = n => { if (G.actions < n) NO('Not enough actions left.'); G.actions -= n; };
  const spend = o => { if (G.matches < (o.matches || 0)) NO('Not enough matches.'); if (G.blobs < (o.blobs || 0)) NO('Not enough ectoplasm.'); G.matches -= o.matches || 0; G.blobs -= o.blobs || 0; };
  const den = () => { const c = free(G, 'Crypt'), a = walk(G, G.body).dist, b = walk(G, G.soul).dist, d = p => Math.min(a[k(p)] ?? 99, b[k(p)] ?? 99); G.ghost = c.sort((x, y) => d(y) - d(x))[0]; G.seen = null; };
  const caught = who => { G.nerve--; G.caught++; G.hit = who; G.end = (roomOf(G, G[who]) || {}).n || ''; f('caught', { who }); den(); G.lure = null; const m = `The ghost caught the ${who}! You lose 1 nerve, and it goes back to the crypt.`; G.say = { body: m, soul: m }; if (G.nerve <= 0) { G.over = 'lost'; G.end = { who, room: G.end }; } else delete G.end; f('den'); };
  const check = when => { if (G.over) return; for (const r of live(G)) { const d = defOf(r), was = r.s; if (d.check) d.check(G, r, when); if (r.s >= goal(r)) { r.done = true; if (r === G.last) { G.over = 'won'; f('won'); return; }
      drop3(G); curse(G, 2); const m = `${d.name}: done! 3 matches fell somewhere in the ${low(G.boxIn)}, and 2 rooms are newly cursed.`; delete G.boxIn; G.say = { body: m, soul: m }; f('ritual', { id: r.id }); } else if (r.s > was) f('progress', { id: r.id }); }
    if (!G.last && G.rituals.every(r => r.done)) { G.last = { id: G.lastId, s: 0, d: null, done: false }; if (LAST[G.lastId].set) LAST[G.lastId].set(G, G.last); const m = `All three are done. The last ritual: ${low(LAST[G.lastId].name)}.`; G.say = { body: m, soul: m }; f('last'); check(when); } };
  // doom: this move ends in a catch, so both players get to watch it come. grand: the last roll of the last ritual.
  const ghostMove = extra => {
    const roll = pick(G, LEVELS[G.level].die), t = target(G, roll), from = [...G.ghost], saw = spotted(G), path = t.d < 99 ? route(t.w, t.to).slice(0, roll) : [], end = path.findIndex(p => same(p, G.body) || same(p, G.soul)), doom = end >= 0, steps = doom ? path.slice(0, end + 1) : path, prey = doom ? (same(path[end], G.body) ? B : O) : null;
    const name = { body: 'the body', soul: 'you', lure: 'the distraction' }[t.why], stay = t.why === 'lure' && !path.length;
    G.say = { body: doom ? 'It’s coming!' : 'The ghost is moving. You can’t see it.', soul: doom ? 'It’s coming!' : saw ? (stay ? 'The distraction is holding it.' : `It rolled a ${roll} and is going for ${name}.`) : 'The ghost is moving, out of your sight.' }; f('roll', { n: roll, saw, doom, prey, extra: !!extra, grand: !!G.last && G.last.id === 'home' && G.last.s === 2 });
    steps.forEach((p, i) => { G.ghost = p; f('gstep', { p, i, doom, prey, left: steps.length - 1 - i }); check('gstep'); });
    if (roll % 2 === 0 && !same(from, G.ghost)) { G.trail.push(from); if (G.trail.length > 3) G.trail.shift(); }
    if (doom) caught(prey); else G.say = { body: 'The ghost has moved. Ask the soul where it is.', soul: !spotted(G) ? 'The ghost has moved, but you can’t see it.' : stay ? 'The distraction held the ghost.' : `The ghost rolled a ${roll} and went for ${name}.` };
    check('ghost');
  };
  const wake = t => { G.cursed = G.cursed.filter(i => i !== t.c + ',' + t.r); const c = sq(t, 4), up = rnd(G) < .5; if (up) G.ghost = c; const eye = sight(G, O).has(k(c));
    G.say = { body: 'The marks burn away. Something may have woken. Ask the soul.', soul: eye ? (up ? `It woke up! The ghost is in the ${low(t.n)}.` : 'A curse broke, and nothing came.') : 'A curse just broke, but you can’t see that room.' }; f('wake', { at: c }); };
  try {
    if (G.over) NO('The game is over.');
    const who = cmd.who;
    if (cmd.c === 'move') {
      const door = cmd.door && doors(G).find(d => d.to === cmd.door && same(d.at, cmd.to)); if (cmd.door && !door) NO('That door is already open.');
      const P = plan(G, who, cmd.to, door); if (P.no || P.none) NO(P.no || 'You’re already there.'); if (P.bad) NO(P.note);
      G.say = {}; let last = roomOf(G, G[who]), stop = false; const h = held(G, who), each = step1(G, who);
      for (let i = 0; i < P.path.length; i++) {
        const p = P.path[i];
        if (spotted(G) && P.path.slice(i).some(q => same(q, G.ghost))) { G.say[who] = who === B ? 'You stop short. The soul has spotted the ghost ahead.' : 'You stop short. The ghost is ahead.'; stop = true; break; }
        if (G.actions < each) { stop = true; break; }
        G.actions -= each; G[who] = p;
        const hit = isOpen(G, p) && same(p, G.ghost) ? who : null, ev = { who, p, i, left: P.path.slice(i + 1), doom: !!hit };
        if (who === O) { const n = G.trail.length; G.trail = G.trail.filter(b => !same(b, p)); if (G.trail.length < n) { G.blobs++; ev.got = 'blob'; } }
        else { const n = G.boxes.length; G.boxes = G.boxes.filter(b => !same(b, p)); if (G.boxes.length < n) { G.matches += 3; ev.got = 'matches'; } }
        f('step', ev); check('step');
        if (hit) { caught(hit); stop = true; break; }
        const rm = roomOf(G, p); if (rm && rm !== last && G.cursed.includes(rm.c + ',' + rm.r)) { wake(rm); check('step'); stop = true; break; } last = rm;
      }
      if (door && !stop && !G.over) { pay(1); G.known.push(door.to); const t = G.T[door.to], nm = t.n ? `the ${low(t.n)}` : 'another corridor'; G.say = { [who]: `You found ${nm}.`, [other(who)]: `The ${who} found ${nm}.` };
        if (t.n && G.cursed.includes(door.to) && sight(G, B).has(k(sq(t, 4)))) G.say.body = `${who === B ? 'You' : 'The soul'} found ${nm}, and it’s cursed. Warn the soul.`; f('door', { x: door.x, y: door.y, to: door.to }); }
    } else if (cmd.c === 'do') {
      const o = options(G, who).find(o => o.a === cmd.a && (cmd.k == null || o.k === cmd.k) && (cmd.r == null || o.r === cmd.r) && (cmd.id == null || o.id === cmd.id)); if (!o) NO('You can’t do that here.'); if (o.why) NO(o.why + '.');
      if (o.a !== 'throw' || throwable(G).includes(k(cmd.at || []))) { /* fine */ } else NO('Too far to throw.');
      if (!o.free) pay(1); spend(o); G.say = {}; const h = held(G, who);
      if (o.a === 'throw') { G.lure = { kind: 'fire', at: cmd.at, turns: LURE }; G.say.body = `The matches will burn for ${LURE} turns.`; f('throw', { at: cmd.at }); }
      if (o.a === 'rattle') { G.lure = { kind: 'rattle', at: [...G.soul], turns: LURE }; G.say.soul = `The noise lasts ${LURE} turns. Best not to stay.`; f('rattle', { at: G.soul }); }
      if (o.a === 'exorcise') { const t = roomAtDoor(G, G.body), i = t.c + ',' + t.r, inside = tid(G.ghost) === i && t.n !== 'Crypt', saw = spotted(G); G.cursed = G.cursed.filter(x => x !== i); if (inside) den();
        G.say = { body: `The ${low(t.n)} is clean. Was anything in there? Ask the soul.`, soul: inside && saw ? 'It worked. The ghost is back in the crypt.' : `The body exorcised the ${low(t.n)}.` }; f('exorcise', { room: i }); }
      if (o.a === 'pull') { if (h && 0) return; const b = held(G, B); if (b && b.heavy) { G.items[b.id] = [...G.body]; G.hold.body = null; } const to = landing(G, G.soul); G.body = to; G.say.body = 'The soul pulled you through.' + (b && b.heavy ? ` You dropped ${b.name}.` : ''); f('fling', { who: B, to }); }
      if (o.a === 'back') { if (h && h.solid) { G.items[h.id] = settle(G, G.soul); G.hold.soul = null; G.say.soul = `You dropped ${h.name}.`; } const to = landing(G, G.body); G.soul = to; f('fling', { who: O, to }); }
      if (o.a === 'pick') { delete G.items[o.id]; G.hold[who] = o.id; const i = ITEMS[o.id]; G.say[who] = `You’re carrying ${i.name}.` + (i.heavy ? ' Each step costs 2.' : i.solid ? ' No walls until you put it down.' : ''); f('pick', { who }); }
      if (o.a === 'drop') { G.items[h.id] = settle(G, G[who]); G.hold[who] = null; f('drop', { who }); }
      if (o.a === 'stove') { G.matches++; f('stove'); }
      if (o.a === 'use') { const r = o.r < 0 ? G.last : G.rituals[o.r]; defOf(r).use(G, r, who, cmd); f('use', { who, k: o.k }); if (G.scream) { delete G.scream; f('scream'); ghostMove(true); } }
      check('do');
    } else if (cmd.c === 'end') {
      if (cmd.turn && cmd.turn !== G.turn) NO('That turn has already ended. The ghost has moved.');
      G.say = {};
      if (G.turn === 1) { G.say = { body: 'Something stirs, far away.', soul: 'The ghost is waking up in the crypt. It moves next turn.' }; f('stir'); }
      else {
        ghostMove();
        if (G.lure && --G.lure.turns <= 0) G.lure = null; check('fade');
      }
      if (!G.over) { G.turn++; G.actions = ACTIONS; f('turn'); }
    } else NO('Unknown move.');
  } catch (e) { if (e.rule) return { no: e.message }; throw e; }
  look(G); return { G, frames };
}
const card = (G, r, eye) => { const d = defOf(r), n = goal(r), lines = d.lines(r, eye).map((l, i) => ({ who: l[0], text: l[1], done: r.done || (l.length > 2 ? l[2] : r.s > i) })); return { id: r.id, name: d.name, icons: d.icons, done: r.done, lines, count: (d.count && d.count(r)) || `${lines.filter(l => l.done).length}/${lines.length}` }; };
const api = { target, SIGHT, INWALL, TETHER, ACTIONS, THROW, LEVELS, ROOMS, NAMES, DECO, EX, ITEMS, RITUALS, LAST, start, run, plan, reach, options, sight, spotted, walk, drift, route, tether, doors, touching, throwable, inWall, isOpen, isFurn, tileAt, roomOf, roomAtDoor, held, card, live, find, sq, k, unk, same, plural, landing, shape };
if (typeof module !== 'undefined') module.exports = api; root.Rules = api;
})(typeof window !== 'undefined' ? window : globalThis);
