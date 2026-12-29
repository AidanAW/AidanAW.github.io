// Body and Soul: the rules, with no screen code. Runs in the browser (window.Rules) and in node.
//
// A game is one plain object, G. run(G, cmd) returns { G, frames } or { no: 'why not' }.
// Every random choice comes from G.rs, so the other phone can replay a command and see the same thing happen.
(function (root) {
const SIGHT = 6, INWALL = 3, TETHER = 6, ACTIONS = 10, THROW = 4, LURE = 2, FIRE = 1, HOLD = 5, TANK = 6, RATTLE = 3, PULL = 4, BACK = 3, SKIM = 2, SCORCH = 5, BONES = 4, BIND = 2, ROT = 14, TRUDGE = 2, CREEP = 2;      // LURE, FIRE, BIND: how many ghost turns a noise, a fire and the pentagram last. ROT: the most wall squares that can be rotten. CREEP: how many squares it gains each turn. TRUDGE: how far the golem goes. HOLD, TANK: the most matches and ectoplasm you can have. BONES: the tether while you carry them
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
  'Ritual room': { f: [0, 2], no: 'NEW', things: { post: [0, 2] } },
  // the basement is two tiles as well: a narrow way in between barrels, then the den. Named for the way it runs from the door. Chains are fixed to the three sides of the den that aren't the way in.
  Basement: { f: [], no: '', things: {} }, StairsNS: { f: [0, 2, 3, 5, 6, 8], things: { barrel: [0, 5, 6], crate: [2, 3, 8] } }, StairsEW: { f: [0, 1, 2, 6, 7, 8], things: { barrel: [0, 2, 7], crate: [1, 6, 8] } },
  DenN: { f: [4], things: { beast: [4] }, rings: [3, 1, 5] }, DenE: { f: [4], things: { beast: [4] }, rings: [1, 5, 7] }, DenS: { f: [4], things: { beast: [4] }, rings: [5, 7, 3] }, DenW: { f: [4], things: { beast: [4] }, rings: [7, 3, 1] },
  // the crypt is two tiles long: a statue facing you as you come in, then the coffin, with an urn in one far corner. Tomb + the way it runs from the door.
  Crypt: { f: [4], no: '', things: { statue: [4] } }, TombN: { f: [4, 0], things: { coffin: [4], urn: [0] } }, TombE: { f: [4, 2], things: { coffin: [4], urn: [2] } }, TombS: { f: [4, 8], things: { coffin: [4], urn: [8] } }, TombW: { f: [4, 6], things: { coffin: [4], urn: [6] } },
};
const NAMES = ['Nursery', 'Library', 'Kitchen', 'Chapel', 'Parlour', 'Dining room', 'Observatory'];      // in every house
// Half way round the loop is as far from the ghost as running can get you. If its top roll can't cover that, you could run round for ever, so those houses have a golem.
const bigLoop = (G, tiles) => tiles * 3 / 2 > Math.max(...LEVELS[G.level].die);
const kind = t => ROOMS[t.k || t.n];
const CORNERS = [1, 5, 8, 6, 3];      // the five points of the pentagram, going round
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
function house(G, extra = [], beside2 = false, big = false) {
  for (let tries = 0; tries < 4000; tries++) {
    const T = {}, id = (c, r) => c + ',' + r, put = (c, r, n) => (T[id(c, r)] = { c, r, n: n || '', ex: '' });
    const join = (a, d) => { const b = T[id(a.c + EX[d][2], a.r + EX[d][3])]; if (!a.ex.includes(d)) a.ex += d; if (!b.ex.includes(EX[d][4])) b.ex += EX[d][4]; };
    const hall = put(0, 0), d = pick(G, ['N', 'E', 'S', 'W']), [, , dx, dy, back] = EX[d];
    const c1 = put(dx, dy), c2 = put(2 * dx, 2 * dy), turn = pick(G, [d, d, ...'NESW'.split('').filter(q => q !== d && q !== back)]);
    const cr = put(2 * dx + EX[turn][2], 2 * dy + EX[turn][3], 'Crypt'), tomb = put(2 * dx + 2 * EX[turn][2], 2 * dy + 2 * EX[turn][3], 'Crypt'); tomb.k = 'Tomb' + turn; join(hall, d); join(c1, d); join(c2, turn); [c1, c2].forEach(t => { t.arm = 1; });
    // a ring on the far side of the hall
    const side = pick(G, 'NESW'.split('').filter(q => q !== d && q !== back)), long = rnd(G) < .55 ? 2 : 1, ring = [hall]; let cur = hall, ok = true;
    const walkRing = [...Array(long).fill(back), side, ...Array(long).fill(d)];
    for (const w of walkRing) { const c = cur.c + EX[w][2], r = cur.r + EX[w][3]; if (T[id(c, r)]) { ok = false; break; } const n = put(c, r); join(cur, w); ring.push(n); cur = n; }
    if (!ok || big && !bigLoop(G, ring.length)) continue; join(cur, EX[side][4]);
    // stretch the corridors a little, then hang the rooms
    const spots = () => { const o = []; for (const t of Object.values(T)) if (!t.n && !t.arm) for (const w of 'NESW') if (!T[id(t.c + EX[w][2], t.r + EX[w][3])]) o.push([t, w]); return o; };
    const spurs = []; for (let i = 0, n = 1 + Math.floor(rnd(G) * 2); i < n; i++) { const [t, w] = pick(G, spots()); const s = put(t.c + EX[w][2], t.r + EX[w][3]); join(t, w); spurs.push(s); }
    for (const n of shuffle(G, [...NAMES, ...extra])) {
      const all = shuffle(G, spots().filter(([t, w]) => !ROOMS[n].no.includes(EX[w][4]) && (n !== 'Basement' || !T[id(t.c + 2 * EX[w][2], t.r + 2 * EX[w][3])]))); if (!all.length) { ok = false; break; }
      const need = all.find(([t]) => t.ex.length < 2) || all[0], [t, w] = need, m = put(t.c + EX[w][2], t.r + EX[w][3], n); join(t, w);
        if (n === 'Basement') { m.k = 'Stairs' + ('NS'.includes(w) ? 'NS' : 'EW'); put(t.c + 2 * EX[w][2], t.r + 2 * EX[w][3], n).k = 'Den' + w; continue; }
      if (rnd(G) < .4) for (const q of shuffle(G, 'NESW'.split(''))) { const o = T[id(m.c + EX[q][2], m.r + EX[q][3])]; if (o && !o.n && !o.arm && !m.ex.includes(q) && !ROOMS[n].no.includes(q)) { join(m, q); break; } }
    }
    if (!ok || Object.values(T).some(t => !t.n && t.ex.length < 2)) continue;
    if (beside2 && !pairs(T).length) continue;
    const cs = Object.values(T).map(t => t.c), rs = Object.values(T).map(t => t.r), mc = Math.min(...cs), mr = Math.min(...rs), w = Math.max(...cs) - mc + 1, hh = Math.max(...rs) - mr + 1;
    if (w > 6 || hh > 6) continue;
    const out = {}; for (const t of Object.values(T)) { t.c -= mc; t.r -= mr; t.ex = shape(t.ex); out[id(t.c, t.r)] = t; }
    G.T = out; G.size = [w, hh]; G.hall = id(hall.c, hall.r); G.known = [G.hall, id(c1.c, c1.r), id(c2.c, c2.r), id(cr.c, cr.r), id(tomb.c, tomb.r)]; G.ring = ring.map(t => id(t.c, t.r)); return;
  }
  throw new Error('No house');
}
const pairs = T => { const o = []; for (const a of Object.values(T)) if (NAMES.includes(a.n)) for (const [x, y] of [[1, 0], [0, 1]]) { const b = T[(a.c + x) + ',' + (a.r + y)]; if (b && NAMES.includes(b.n)) o.push([a.n, b.n]); } return o; };      // rooms side by side
const tomb = G => Object.values(G.T).find(t => t.k && t.k.startsWith('Tomb')), den2 = G => Object.values(G.T).find(t => t.k && t.k.startsWith('Den')), rings = G => { const t = den2(G); return kind(t).rings.map(n => sq(t, n)); };
const find = (G, n) => Object.keys(G.T).find(i => G.T[i].n === n);
const sq = (t, n) => [t.c * 3 + n % 3, t.r * 3 + Math.floor(n / 3)];
const fill = t => (t.n ? kind(t).f : []);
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
const slowJoined = (G, p, q) => { if (!slowOpen(G, p) || !slowOpen(G, q)) return false; const t = tileAt(G, p), u = tileAt(G, q); if (t === u || t.n && t.n === u.n) return true;
  return t.ex.split('').some(e => { const d = EX[e]; return d[2] === q[0] - p[0] && d[3] === q[1] - p[1] && l3(p[0]) === d[0] && l3(p[1]) === d[1]; }); };
const joined = (G, p, q) => (board(G).touch[k(p)] || []).some(x => same(x, q));
const roomOf = (G, p) => { const t = tileAt(G, p); return t && t.n ? t : null; };
const inRoom = (G, p, n) => { const t = roomOf(G, p); return !!t && t.n === n; };
const free = (G, n) => Object.values(G.T).filter(t => t.n === n).flatMap(t => [0, 1, 2, 3, 4, 5, 6, 7, 8].filter(i => !fill(t).includes(i)).map(i => sq(t, i)));

/* ---------- Distances and sight ---------- */
function spread(from, near, ok, max = 999) { const dist = { [k(from)]: 0 }, prev = {}, q = [from]; for (let i = 0; i < q.length; i++) { const p = q[i], d = dist[k(p)]; if (d >= max) continue; for (const n of near[k(p)] || []) { const s = k(n); if (s in dist || (ok && !ok(n))) continue; dist[s] = d + 1; prev[s] = p; q.push(n); } } return { dist, prev }; }
const walk = (G, from, max, ok) => spread(from, board(G).walk, ok, max);     // on foot
const drift = (G, from, ok) => spread(from, board(G).any, ok);               // through walls
const rotten = (G, p) => !!G.rot && G.rot.at.some(q => same(p, q));      // a wall the soul can't enter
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
const seesLive = (G, id) => sight(G, 'soul').has(k(sq(G.T[id], 4)));      // whether something's forming in there
const hazy = (G, id) => G.hazed.includes(id) && !G.woken.includes(id);      // the body has seen the haze in that room. Only the body can.
const fireAt = (G, p) => !!G.fire && same(G.fire.at, p);
// The golem trudges round the loop, two squares a turn. Nothing on foot gets past it, not even the ghost, and it turns round if something's in its way.
// loop: its squares in order, three to a tile (in, middle, out). d: which way round it's going.
const golemAt = (G, p) => !!G.golem && same(G.golem.at, p);
const blocked = (G, p) => fireAt(G, p) || golemAt(G, p);
const turnRound = (g, n) => ((n % g.loop.length) + g.loop.length) % g.loop.length;
const golemNext = G => (!G.golem || G.golem.stone ? [] : [1, 2].map(n => G.golem.loop[turnRound(G.golem, G.golem.i + n * G.golem.d)]));
function wakeGolem(G) { const T = G.ring.map(i => G.T[i]), n = T.length, side = (t, u) => EX['NESW'.split('').find(e => t.c + EX[e][2] === u.c && t.r + EX[e][3] === u.r)], loop = T.flatMap((t, i) => { const a = side(t, T[(i + n - 1) % n]), b = side(t, T[(i + 1) % n]); return [[t.c * 3 + a[0], t.r * 3 + a[1]], sq(t, 4), [t.c * 3 + b[0], t.r * 3 + b[1]]]; }), i = Math.floor(loop.length / 2) + 1; G.golem = { loop, i, d: rnd(G) < .5 ? 1 : -1, at: loop[i], stone: false }; }
// Where it can turn to stone: never in the middle of a tile, where it could shut off a room.
const settles = G => { const g = G.golem, on = i => g.loop[turnRound(g, i)], busy = p => same(p, G.body) || same(p, G.ghost) || same(p, G.soul); return g.i % 3 !== 1 ? g.at : [on(g.i + g.d), on(g.i - g.d)].find(p => !busy(p)) || null; };
const doors = G => { const o = []; for (const i of G.known) { const t = G.T[i]; for (const e of t.ex) { const d = EX[e], u = (t.c + d[2]) + ',' + (t.r + d[3]); if (!G.known.includes(u)) o.push({ side: { N: 'north', E: 'east', S: 'south', W: 'west' }[e], at: [t.c * 3 + d[0], t.r * 3 + d[1]], x: t.c * 300 + 150 + d[2] * 150, y: t.r * 300 + 150 + d[3] * 150, to: u }); } } return o; };
// furniture and corridor ornaments touching a square, corners included, in the same tile
const touching = (G, p) => { const t = tileAt(G, p); if (!t) return []; return (t.n ? fill(t) : DECO[t.ex]).map(n => sq(t, n)).filter(q => Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) <= 1); };
const beside = (G, who, room, thing) => { const p = G[who], t = roomOf(G, p); return !!t && t.n === room && (kind(t).things[thing] || []).some(n => { const q = sq(t, n); return Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])) <= 1; }); };
const roomAtDoor = (G, p) => { for (const v of DIR) { const n = [p[0] + v[0], p[1] + v[1]], t = roomOf(G, n); if (t && t !== tileAt(G, p) && joined(G, p, n)) return t; }
  const t = roomOf(G, p); return t && t.ex.split('').some(e => EX[e][0] === l3(p[0]) && EX[e][1] === l3(p[1])) ? t : null; };

/* ---------- Things to carry ---------- */
// realm: who can see and lift it. Each one gets in the way differently: how says so. self: it walks by itself.
const ITEMS = {
  mirror: { name: 'the mirror', realm: 'body', how: 'Your hands are full: no matches. But you can see the ghost in it, within 3 steps.' },
  letters: { name: 'the letters', realm: 'body', how: 'They’re hard to look away from: you only see 3 steps.' },
  bones: { name: 'the bones', realm: 'body', how: `The tether shrinks to ${BONES}.` },
  flame: { name: 'the eternal flame', realm: 'body', how: 'Your hands are full: no matches.' },
  clay: { name: 'the clay heart', realm: 'body', how: 'Your hands are full: no matches.' },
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
const whole = G => Object.assign({}, G, { known: Object.keys(G.T) });
// n corridor squares (the middle of a tile), 6 steps or more apart if there's room, and not where another ritual has put something
function spots(G, n) { const w = whole(G), used = G.rituals.flatMap(r => (r.d && Array.isArray(r.d.at) ? r.d.at : [])), all = shuffle(G, Object.values(G.T).filter(t => !t.n && !t.arm)).map(t => sq(t, 4)), left = all.filter(p => !used.some(q => same(p, q))), c = left.length < n ? all : left, D = c.map(p => walk(w, p).dist); let best = null, gap = -1; const go = (i, a, m) => { if (a.length === n) { if (m > gap) { gap = m; best = a; } return; } for (let j = i; j < c.length && gap < 6; j++) go(j + 1, [...a, j], Math.min(m, ...a.map(q => D[q][k(c[j])]))); }; go(0, [], 99); return best.map(i => c[i]); }
const starry = G => G.rituals.find(r => r.id === 'penta' && !r.done && r.d.lit.length === 5);      // all five candles lit, waiting for the ghost
const middle = G => sq(G.T[find(G, 'Ritual room')], 4);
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
  halls: { name: 'Light the halls', icons: ['torch'], end: 1, set(G, r) { r.d = { at: spots(G, 3), lit: [false, false, false] }; },
    lines: r => [[B, `Light the 3 torches in the corridors, for 1 match each. All 3 must burn at once: ${r.d.lit.filter(Boolean).length} so far.`, false], ['ghost', 'It puts out any torch it passes.', false]], count: r => `${r.d.lit.filter(Boolean).length}/3 lit`,
    uses: (G, r, who) => { const i = r.d.at.findIndex(p => same(p, G.body)); return who === B && i >= 0 && !r.d.lit[i] ? [{ k: 'torch', label: 'Light the torch', matches: 1 }] : []; },
    use(G, r) { r.d.lit[r.d.at.findIndex(p => same(p, G.body))] = true; if (r.d.lit.every(Boolean)) r.s = 1; },
    check(G, r, when) { const i = r.d.at.findIndex(p => same(p, G.ghost)); if (when === 'gstep' && i >= 0 && r.d.lit[i]) { r.d.lit[i] = false; G.news += ' A torch went out.'; } } },
  bells: { name: 'Two bells', icons: ['bell'], set(G, r) { const [a, b] = shuffle(G, pick(G, pairs(G.T))), spot = n => { const t = G.T[find(G, n)], out = t.ex.split('').map(e => k(sq(t, EX[e][0] + 3 * EX[e][1]))); return free(G, n).filter(p => !out.includes(k(p)) && !same(p, sq(t, 4))); }, [p, q] = pick(G, spot(a).flatMap(p => spot(b).map(q => [p, q])).filter(([p, q]) => tether(p, q) <= TETHER)); r.d = { a, b, at: { [a]: p, [b]: q }, rung: null }; },
    lines: r => [['both', `On the same turn, ring both bells: body in the ${low(r.d.a)}, soul in the ${low(r.d.b)}. The sound calls the ghost to the body’s bell.`], ['both', `Then swap and do it again: body in the ${low(r.d.b)}, soul in the ${low(r.d.a)}.`]],
    uses: (G, r, who) => { const n = (r.s === 0) === (who === B) ? r.d.a : r.d.b; return r.s < 2 && same(G[who], r.d.at[n]) ? [{ k: 'ring', label: 'Ring the bell', why: r.d.rung === who ? 'Now the other one' : '' }] : []; },
    use(G, r, who) { if (!r.d.rung) { r.d.rung = who; G.say = { [who]: `You ring your bell. The ${other(who)} must ring the other one this turn.`, [other(who)]: `The ${who} rang a bell. Ring yours before the turn ends.` }; return; }
      const at = r.d.at[r.s === 0 ? r.d.a : r.d.b]; r.d.rung = null; r.s++; if (r.s < 2) G.lure = { kind: 'bell', on: at, at, turns: LURE }; const m = r.s < 2 ? 'Both bells ring, and the ghost heard. Now swap rooms and ring them again.' : ''; if (m) G.say = { body: m, soul: m }; G.pealed = at; },
    check(G, r, when) { if (when === 'ghost') r.d.rung = null; } },
  // portrait 1, portrait 2, then the room before any other. s: 0 not started, 1 past the first, 2 past both, 3 done
  procession: { name: 'The procession', icons: ['portrait'], set(G, r) { const w = whole(G), pair = spots(G, 2), ok = [];
      // the ghost's own way from portrait 2 to the room mustn't go back past portrait 1, or through another room
      for (const at of [pair, [pair[1], pair[0]]]) { const W = walk(w, at[1]); for (const n of NAMES) { const to = sq(G.T[find(G, n)], 4), way = route(W, to); if (way.length >= 4 && !way.some(p => same(p, at[0]) || (roomOf(w, p) || { n }).n !== n)) ok.push([at, n]); } }
      const [at, room] = ok.length ? pick(G, ok) : [pair, pick(G, NAMES)]; r.d = { at, room }; },
    lines: r => [['ghost', 'Lead it past portrait 1, in the corridors.'], ['ghost', 'Then past portrait 2.'], ['ghost', `Then straight into the ${low(r.d.room)}. If it passes a portrait again or goes into any other room first, even the crypt, you start again.`]], uses: () => [],
    check(G, r, when) { const i = when === 'gstep' ? r.d.at.findIndex(p => same(p, G.ghost)) : -1, t = r.s === 2 && roomOf(G, G.ghost);
      if (i === 0) { G.news += r.s ? ' It passed portrait 1 again, so the procession starts from there.' : ' It passed portrait 1.'; r.s = 1; }
      else if (i === 1 && r.s === 1) { G.news += ` It passed portrait 2. Now the ${low(r.d.room)}.`; r.s = 2; }
      else if (i === 1 && r.s === 2) { G.news += ' It passed portrait 2 again, so the procession has to start over.'; r.s = 0; }
      else if (t && t.n === r.d.room) r.s = 3;
      else if (t) { G.news += ` It went into the ${low(t.n)}, so the procession has to start over.`; r.s = 0; } } },
  // the special ones: each brings something that isn't in other houses
  penta: { name: 'The pentagram', icons: ['penta'], room: 'Ritual room', set(G, r) { r.d = { lit: [] }; }, count: r => (r.s < 1 ? `${r.d.lit.length}/5 lit` : ''),
    lines: r => [[B, `Find the ritual room, and light a candle on each point of the pentagram: ${r.d.lit.length} of 5. 1 match each, standing on the point.`], ['ghost', `Lure it onto the middle. It’ll be stuck there for ${BIND} of its turns.`]],
    uses: (G, r, who) => { const t = roomOf(G, G.body), n = l3(G.body[0]) + 3 * l3(G.body[1]); return who === B && t && t.n === 'Ritual room' && CORNERS.includes(n) && !r.d.lit.includes(n) ? [{ k: 'point', label: 'Light a candle here', matches: 1 }] : []; },
    use(G, r) { r.d.lit.push(l3(G.body[0]) + 3 * l3(G.body[1])); if (r.d.lit.length === 5) r.s = 1; },
    check(G, r) { if (r.s === 1 && same(G.ghost, middle(G))) { r.s = 2; G.bound = BIND; } } },
  beast: { name: 'The beast', icons: ['chain'], room: 'Basement', end: 1, set(G, r) { r.d = { burnt: [] }; }, count: r => `${r.d.burnt.length}/3 broken`, after: () => ' The beast chased the ghost back to the crypt.',
    lines: r => [[B, `Find the basement, and burn the beast’s 3 chains, standing where each is fixed to the floor: ${r.d.burnt.length} so far. 1 match each. Each one clangs, and the ghost hears.`, false], ['ghost', 'When the last chain goes, the beast hunts it through the house, back to the crypt. It won’t hurt you.', false]],
    uses: (G, r, who) => (who === B && inRoom(G, G.body, 'Basement') && rings(G).some((p, i) => same(p, G.body) && !r.d.burnt.includes(i)) ? [{ k: 'chain', label: 'Burn this chain', matches: 1 }] : []),
    use(G, r) { r.d.burnt.push(rings(G).findIndex(p => same(p, G.body))); if (r.d.burnt.length < 3) { G.lure = { kind: 'chain', on: [...G.body], at: [...G.body], turns: LURE }; G.say = { body: 'The chain snaps with a clang. The ghost will have heard that.', soul: 'A chain clanged in the basement. That’s the noise the ghost hears now.' }; } else { r.s = 1; G.loose = 1; } } },
  golem: { name: 'The golem’s heart', icons: ['clay'], big: 1, set(G, r) { r.d = { from: notIn(G) }; place(G, 'clay', r.d.from); },
    lines: r => [[B, `Take the clay heart from the ${low(r.d.from)}. You can’t use matches while you hold it.`], [B, 'Put it back in the golem, from the square beside it. It turns to stone there for good, and still blocks the way.']],
    uses: (G, r, who) => (who === B && G.hold.body === 'clay' && joined(G, G.body, G.golem.at) ? [{ k: 'clay', label: 'Give the golem its heart', why: settles(G) ? '' : 'It has no room to settle' }] : []),
    use(G, r) { const p = settles(G); G.golem.at = p; G.golem.i = G.golem.loop.findIndex(q => same(p, q)); G.golem.stone = true; G.hold.body = null; r.s = 2; }, check(G, r) { if (r.s < 2) r.s = G.hold.body === 'clay' ? 1 : 0; } },
  rot: { name: 'The rot', icons: ['rot'], set(G, r) { r.d = { met: false }; plant(G); },
    lines: r => [[B, 'The soul can’t enter rotten walls, and the rot creeps towards it. Find its heart in a corridor wall and burn it, for 2 matches. Only you can see the heart, and where the rot goes next.'], [B, 'The heart moves. Find it and burn it again.']],
    uses: (G, r, who) => (who === B && G.rot && r.d.met && tileAt(G, G.rot.heart) === tileAt(G, G.body) && near(G.body, G.rot.heart) ? [{ k: 'heart', label: 'Burn the heart', matches: 2 }] : []),
    use(G, r) { const old = G.rot.heart; r.s++; G.rot = null; r.d.met = false; if (r.s < 2) { plant(G, old); G.say = { body: 'The heart shrivels, and the rot dies back. But it’s beating somewhere else now. Find it.', soul: 'The rot died back here, but it’s growing somewhere else.' }; } } },
};
const LAST = {
  trap: { name: 'Trap it in the crypt', icons: ['coffin'],
    lines: () => [['ghost', 'Lure it into the crypt. The soul can rattle what’s in there, and the further in the better.'], ['both', 'Be on the same square at the crypt’s door, with the ghost still inside. Then the body exorcises it, for 3 matches.']],
    uses: (G, r, who) => { const t = who === B && roomAtDoor(G, G.body); return t && t.n === 'Crypt' ? [{ k: 'end', label: 'Exorcise it for good', matches: 3, why: same(G.body, G.soul) ? '' : 'Be on the same square first' }] : []; },
    use(G, r) { if (inRoom(G, G.ghost, 'Crypt')) r.s = 2; else G.say = { body: 'Nothing happens. The ghost wasn’t in there.', soul: 'Wasted. The ghost wasn’t in the crypt.' }; },
    check(G, r) { if (r.s < 2) r.s = inRoom(G, G.ghost, 'Crypt') ? 1 : 0; } },
  trips: { name: 'Two trips to the crypt', icons: ['bones', 'flame'], set(G, r) { const w = walk(whole(G), sq(G.T[find(G, 'Crypt')], doorOf(G.T[find(G, 'Crypt')]))).dist, by = NAMES.slice().sort((a, b) => w[k(sq(G.T[find(G, a)], 4))] - w[k(sq(G.T[find(G, b)], 4))]), flame = pick(G, by.slice(0, 3)); r.d = { flame, bones: pick(G, NAMES.filter(n => n !== flame)), laid: [] }; place(G, 'flame', r.d.flame); place(G, 'bones', r.d.bones); },
    count: r => `${r.d.laid.length}/2 brought`,
    lines: r => [[B, `Bring the bones from the ${low(r.d.bones)} and lay them on the coffin, deep in the crypt. The tether is only ${BONES} while you hold them.`, r.d.laid.includes('bones')], [B, `Bring the eternal flame from the ${low(r.d.flame)} and set it on the coffin. You can’t use matches while you hold it.`, r.d.laid.includes('flame')], ['both', 'Then be on the same square in the crypt.', false]],
    uses: (G, r, who) => (who === B && (G.hold.body === 'bones' || G.hold.body === 'flame') && beside(G, B, 'Crypt', 'coffin') ? [{ k: 'lay', label: `Lay ${ITEMS[G.hold.body].name} on the coffin` }] : []),
    use(G, r) { const id = G.hold.body; r.d.laid.push(id); G.hold.body = null; const m = r.d.laid.length < 2 ? `${id === 'bones' ? 'The bones are' : 'The flame is'} in place. Now get back out, and fetch the ${id === 'bones' ? 'flame' : 'bones'}.` : 'The bones are burning. Be on the same square in the crypt!'; G.say = { body: m, soul: m }; },
    check(G, r) { r.s = r.d.laid.length; if (r.s === 2 && same(G.body, G.soul) && inRoom(G, G.body, 'Crypt')) r.s = 3; } },
};
const BOOKS = [['The Quiet House', 'The Quiet Hour', 'The Quiet Horse'], ['Dust to Dust', 'Dust to Dusk', 'Dusk to Dust'], ['The Second Key', 'A Second Key', 'The Second Kiss'], ['Under the Stairs', 'Under the Stars', 'Under the Stares'], ['What the Bell Said', 'What the Bell Saw', 'When the Bell Said'], ['Mrs Vane’s Hands', 'Mr Vane’s Hands', 'Mrs Vane’s Hounds']];
const WHISPERS = [['I only wanted', 'someone to sit', 'at my table'], ['they shut the door', 'and forgot', 'I was still inside'], ['count the stairs', 'there is one more', 'at night'], ['I hear you breathing', 'both of you', 'only one is warm'], ['tell my mother', 'I found the key', 'too late']];
// Which rituals are alike. A game has one special ritual, one each from two of the other kinds, and a last one.
const KINDS = { special: ['penta', 'rot', 'beast', 'golem'], gather: ['lights', 'whispers', 'halls'], errand: ['mirror', 'song', 'letters', 'shadow', 'stars', 'book'], both: ['seance', 'dinner', 'bells', 'procession'] }, KIND = { special: 'Special', gather: 'Find three', errand: 'Find and use', both: 'Together' };
const kindOf = id => Object.keys(KINDS).find(q => KINDS[q].includes(id));
const deal = G => [pick(G, KINDS.special), ...shuffle(G, ['gather', 'errand', 'both']).slice(0, 2).map(q => pick(G, KINDS[q]))];
// what the players chose for a practice game, with the gaps filled by chance
function choose(G, p) { const two = [p.a || '', p.b && p.b !== p.a ? p.b : ''], ks = shuffle(G, ['gather', 'errand', 'both']); for (const i of [0, 1]) if (!two[i]) { const q = ks.find(q => q !== kindOf(two[1 - i])); two[i] = pick(G, KINDS[q].filter(x => x !== two[1 - i])); } return [p.special || pick(G, KINDS.special), ...two]; }
const near = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])) <= 1;
const glow = (G, room, thing) => { G.glow.push(sq(G.T[find(G, room)], ROOMS[room].things[thing][0])); };
const defOf = r => RITUALS[r.id] || LAST[r.id];
const goal = r => defOf(r).end || defOf(r).lines(r).length;
const live = G => (G.last ? [G.last] : G.rituals.filter(r => !r.done));
function curse(G, n) { const here = [G.body, G.soul].map(p => (roomOf(G, p) || {}).n), a = shuffle(G, NAMES.filter(x => !here.includes(x) && !G.cursed.includes(find(G, x)))).slice(0, n).map(x => find(G, x)); G.cursed.push(...a); for (const i of a) if (rnd(G) < .5) G.live.push(i); G.hazed = G.hazed.filter(q => !a.includes(q)); }
// The rot: a patch of wall squares the soul can't enter. It creeps towards the soul by a few squares a turn, and dies back behind once it's big enough.
const closed = (G, p) => { const t = raw(G, p); return !!t && !t.n && !slowOpen(whole(G), p); };
const doorOf = t => EX[t.ex[0]][0] + 3 * EX[t.ex[0]][1];
function ooze(G, n, still) { const R = G.rot, all = Object.values(G.T).filter(t => !t.n).flatMap(t => [0, 1, 2, 3, 4, 5, 6, 7, 8].map(m => sq(t, m))).filter(p => closed(G, p)); for (let i = 0; i < n; i++) { const had = [...R.at, ...R.next], o = all.filter(p => !had.some(q => same(p, q)) && had.some(q => tether(p, q) <= 2)); if (!o.length) return; const d = p => tether(p, still || G.soul), m = Math.min(...o.map(d)); R.next.push(pick(G, o.filter(p => d(p) === m))); } }
function plant(G, old) { const w = whole(G), c = Object.values(G.T).filter(t => !t.n && !t.arm && t !== raw(G, sq(G.T[G.hall], 4))), d = old && walk(w, sq(raw(G, old), 4)).dist, far = old ? c.slice().sort((a, b) => d[k(sq(b, 4))] - d[k(sq(a, 4))]).slice(0, 2) : c, t = pick(G, far);
  G.rot = { heart: pick(G, DECO[t.ex].map(n => sq(t, n))), at: [], next: [] }; G.rot.at = [G.rot.heart]; ooze(G, 6, G.rot.heart); G.rot.at.push(...G.rot.next); G.rot.next = []; if (rotten(G, G.soul)) G.rot.at = G.rot.at.filter(p => !same(p, G.soul)); ooze(G, CREEP); }
const child = G => G.rituals.find(r => r.id === 'shadow' && !r.done);

/* ---------- Starting ---------- */
function start(o = {}) {
  const G = { v: 11, gid: o.gid || '', level: LEVELS[o.level] ? o.level : 'normal', rs: 0, h: '', turn: 1, actions: ACTIONS, matches: HOLD, blobs: 3, hold: { body: null, soul: null }, items: {}, glow: [], cursed: [], live: [], woken: [], summon: null, bound: 0, rot: null, golem: null, news: '', lure: null, fire: null, scorch: {}, marks: { body: null, soul: null }, skimmed: false, inside: null, hazed: [], seen: null, met: [], hit: null, over: null, last: null, caught: 0, say: {} };
  G.rs = (o.seed ?? Math.floor(Math.random() * 2 ** 31)) | 0; G.h = String(G.rs); G.seed = G.rs; G.pick = o.pick && Object.values(o.pick).some(Boolean) ? o.pick : null;
  G.nerve = G.max = LEVELS[G.level].nerve; const ids = o.rituals || (G.pick ? choose(G, G.pick) : deal(G)); if (o.rituals || G.pick) G.h += '.' + ids; house(G, ids.map(i => RITUALS[i].room).filter(Boolean), ids.includes('bells'), ids.includes('golem')); if (bigLoop(G, G.ring.length)) wakeGolem(G); const h = G.T[G.hall]; G.body = sq(h, 4); G.soul = sq(h, 4); G.ghost = pick(G, free(G, 'Crypt'));
  G.rituals = ids.map(id => ({ id, s: 0, d: null, done: false })); G.lastId = o.last || G.pick && G.pick.last || pick(G, Object.keys(LAST));
  G.rituals.forEach(r => RITUALS[r.id].set && RITUALS[r.id].set(G, r)); curse(G, 3);
  G.say = { body: 'You’re in the hall. Tap where you want to walk, or tap a thing to see what it does. Only you can see which rooms are haunted.', soul: 'You’re in the hall. You can drift through walls, and only you can see the ghost.' }; look(G); return G;
}

/* ---------- Planning a move ---------- */
// Nobody gets dragged: a move that would overstretch the tether can't be made. The other one has to come closer first.
function plan(G, who, to) {
  const end = to, me = G[who], see = spotted(G) || mirrored(G), pal = other(who), max = limit(G), c = who === O && child(G), lead = c && c.d.follow;
  const near6 = p => tether(p, G[pal]) <= max, clear = p => !(see && same(p, G.ghost)) && !(who === B && fireAt(G, p)) && !golemAt(G, p);
  const has = r => k(end) in r.dist;
  if (same(end, me)) return { none: true };
  if (golemAt(G, end)) return { no: `The golem is ${G.golem.stone ? 'there, turned to stone' : 'standing there'}.` };
  if (who === O && rotten(G, end)) return { no: 'That wall is rotten. The soul can’t go in.' };
  const tryAll = go => { let r = go(p => near6(p) && clear(p)); if (has(r)) return { r }; r = go(clear); if (has(r)) return { r, taut: true }; r = go(() => true); return has(r) ? { r, risky: true } : null; };
  const foot = ok => walk(G, me, 999, ok), air = ok => drift(G, me, p => ok(p) && !rotten(G, p));
  let x = who === B ? tryAll(foot) : lead && !inWall(G) ? tryAll(foot) : null; if (who === O && (!x || x.taut || x.risky)) x = tryAll(air);      // with the child behind you, go by the floor if you can
  if (!x) return { no: 'You can’t get there from here.' };
  const path = route(x.r, end), n = path.length, cost = n, t = tether(end, G[pal]), bits = []; let bad = false;
  if (x.risky) { bad = true; bits.push(path.some(p => golemAt(G, p)) ? 'The golem is in the way.' : who === B && G.fire && path.some(p => fireAt(G, p)) ? 'Your fire is in the way.' : who === B && !mirrored(G) ? 'The soul can see the ghost in the way.' : 'The ghost is in the way.'); }
  if (cost > G.actions) { bad = true; bits.push(`You only have ${plural(G.actions, 'action')} left.`); } else bits.push(`Leaves ${plural(G.actions - cost, 'action')}.`);
  if (x.taut) { bad = true; bits.push(t > max ? `The tether would be ${t}, and it stops at ${max}. The ${pal} needs to come ${plural(t - max, 'square')} closer first.` : `The way there stretches the tether past ${max}. The ${pal} needs to come closer first.`); }
  else bits.push(`Tether goes from ${tether(G.body, G.soul)} to ${t}.`);
  const u = path.map(p => roomOf(G, p)).find(u => u && u !== roomOf(G, me) && G.cursed.includes(u.c + ',' + u.r) && !G.woken.includes(u.c + ',' + u.r));
  if (u && who === B && G.hazed.includes(u.c + ',' + u.r)) bits.push(`The ${low(u.n)} is haunted: the ghost may start its next turn there.`);
  if (lead && path.some((p, i) => !joined(G, i ? path[i - 1] : me, p) || isFurn(G, p))) bits.push('The child can’t follow you that way.');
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
  const full = who === B && h && ['mirror', 'flame', 'clay'].includes(h.id) ? 'Your hands are full' : ''; if (full) for (const u of o) if (u.matches && !u.why) u.why = full;
  if (h) add('drop', `Put down ${h.name}`, { hot: 1, why: who === O && inWall(G) ? 'Not inside a wall' : '' });
  else for (const id in G.items) if (!ITEMS[id].self && ITEMS[id].realm === who && same(G.items[id], me)) add('pick', `Pick up ${ITEMS[id].name}`, { hot: 1, id, drag: id === 'bones' ? haul(G) : null, how: ITEMS[id].how });
  if (who === B) {
    if (beside(G, B, 'Kitchen', 'stove')) add('stove', 'Take a match', { hot: 1, why: G.matches >= HOLD ? `You have all ${HOLD}` : '' });
    add('throw', 'Light a fire', { matches: 2, why: full || (G.fire ? 'One fire at a time' : '') }); const t = roomAtDoor(G, me); add('exorcise', 'Exorcise', { matches: 3, why: full || (!t ? 'Stand at a room’s door' : t.n === 'Crypt' ? 'The crypt is its home' : ''), room: t && t.n });
  } else {
    add('skim', 'Skim the ghost', { why: G.skimmed ? 'Once a turn' : G.blobs >= TANK ? `You have all ${TANK}` : spotted(G) && tether(G.soul, G.ghost) <= SKIM ? '' : `Get within ${SKIM} squares` });
    add('rattle', G.inside ? 'Rattle this' : 'Rattle', { blobs: RATTLE, why: G.inside ? '' : 'Go inside something' });
    if (!same(G.body, G.soul)) { add('pull', 'Pull body', { blobs: PULL }); add('back', 'Return', { blobs: BACK }); }
  }
  return o;
}
const landing = (G, p) => { const w = drift(G, p).dist; return Object.keys(w).filter(s => w[s] > 0).sort((a, b) => w[a] - w[b]).map(unk).find(q => isOpen(G, q) && !isFurn(G, q) && !same(q, G.ghost) && !golemAt(G, q)); };
// where something put down ends up: never in a wall or on furniture, where nobody could pick it up again
const settle = (G, p) => (isOpen(G, p) && !isFurn(G, p) ? [...p] : landing(G, p));
// Things the soul can rattle from inside: furniture, and the pictures, vases and candles in the corners of corridors. The ghost goes to the floor beside.
const host = (G, p) => { const t = tileAt(G, p); return !!t && (t.n ? fill(t) : DECO[t.ex]).includes(l3(p[0]) + 3 * l3(p[1])); };
const floorBy = (G, q) => { const w = walk(G, G.ghost).dist, t = tileAt(G, q), a = [0, 1, 2, 3, 4, 5, 6, 7, 8].map(n => sq(t, n)).filter(p => isOpen(G, p) && !isFurn(G, p)), d = p => Math.max(Math.abs(p[0] - q[0]), Math.abs(p[1] - q[1])); return a.sort((x, y) => d(x) - d(y) || (w[k(x)] ?? 99) - (w[k(y)] ?? 99))[0]; };
// Where the soul ends up when the body lifts the bones and the tether shortens.
const haul = G => { if (tether(G.body, G.soul) <= BONES) return null; const p = route(drift(G, G.soul), G.body), i = p.findIndex(q => tether(q, G.body) <= BONES && !isFurn(G, q) && !same(q, G.ghost) && !golemAt(G, q)); return i < 0 ? [[...G.body]] : p.slice(0, i + 1); };
// Who the ghost goes for on a roll: the body, or the soul if only the soul is in reach. A noise wins if it's closer than that.
// Fire and the golem are in its way. If there's no way round, it waits as close as it can get.
function target(G, roll) { const from = G.summon ? G.summon.at : G.ghost, w = walk(G, from, 999, p => !blocked(G, p)), D = p => w.dist[k(p)] ?? 99, soul = roll != null && D(G.soul) <= roll && D(G.body) > roll, to = soul ? G.soul : G.body, one = (why, to) => ({ why, to, d: D(to), w, path: route(w, to) });
  if (G.lure && D(G.lure.at) < D(to)) return one('lure', G.lure.at); if (D(to) < 99) return one(soul ? O : B, to);
  const a = route(walk(G, from), to), i = a.findIndex(p => blocked(G, p)); return { why: a[i] && golemAt(G, a[i]) ? 'golem' : 'fire', to, d: 99, w, path: a.slice(0, Math.max(0, i)) }; }
// Noise or prey? Which one the ghost would go for from here, over every face of its die. at: where a noise would be, if there isn't one yet.
// d and pd: steps to the noise and to the body. reach: the lowest roll that would make it go for the soul instead, or 0.
function choice(G, at) {
  const g = Object.assign({}, G, at ? { lure: { at, turns: LURE } } : {}); if (!g.lure) return null; const t = target(g), q = target(Object.assign({}, g, { lure: null })), die = LEVELS[G.level].die, got = die.filter(n => target(g, n).why === O);
  return { at: g.lure.at, why: t.why, d: t.w.dist[k(g.lure.at)] ?? 99, pd: q.d, prey: q.to, path: t.path, from: G.summon ? G.summon.at : G.ghost, reach: got.length ? Math.min(...got) : 0 };
}
const throwable = G => Object.keys(walk(G, G.body, THROW, p => !fireAt(G, p)).dist).filter(s => s !== k(G.body) && !golemAt(G, unk(s)) && !((G.scorch[s] || 0) > G.turn));

/* ---------- Doing things ---------- */
const NO = m => { const e = new Error(m); e.rule = true; throw e; };
function look(G) { const s = sight(G, O), b = sight(G, B); if (spotted(G)) G.seen = [...G.ghost]; else if (G.seen && G.hold.soul !== 'tune' && s.has(k(G.seen))) G.seen = null;
  for (const id in G.items) if ((ITEMS[id].realm === O ? s : b).has(k(G.items[id])) && !G.met.includes(id)) G.met.push(id);
  for (const id of G.cursed) if (!G.hazed.includes(id) && [0, 1, 2, 3, 4, 5, 6, 7, 8].some(n => b.has(k(sq(G.T[id], n))))) G.hazed.push(id);
  for (const r of G.rituals) if (r.id === 'rot' && !r.done && G.rot && tileAt(G, G.rot.heart) && [-1, 0, 1].some(x => [-1, 0, 1].some(y => b.has(k([G.rot.heart[0] + x, G.rot.heart[1] + y]))))) r.d.met = true;
  for (const r of G.rituals) if (r.id === 'whispers' && !r.done) for (const p of r.d.at) if (!r.d.seen.some(q => same(p, q)) && tileAt(G, p) && [-1, 0, 1].some(x => [-1, 0, 1].some(y => b.has(k([p[0] + x, p[1] + y]))))) r.d.seen.push(p); }
function run(G0, cmd) {
  const G = copy(G0), frames = []; G.hit = null;
  const f = (t, more) => { look(G); frames.push(Object.assign({ t }, more, { G: copy(G) })); };
  const pay = n => { if (G.actions < n) NO('Not enough actions left.'); G.actions -= n; };
  const spend = o => { if (G.matches < (o.matches || 0)) NO('Not enough matches.'); if (G.blobs < (o.blobs || 0)) NO('Not enough ectoplasm.'); G.matches -= o.matches || 0; G.blobs -= o.blobs || 0; };
  // home to the crypt. After a catch in there, it goes to the furthest room instead, so it isn't on top of you again at once.
  const den = hit => { const a = walk(G, G.body).dist, b = walk(G, G.soul).dist, d = p => Math.min(a[k(p)] ?? 99, b[k(p)] ?? 99), away = hit && (inRoom(G, G.body, 'Crypt') || inRoom(G, G.soul, 'Crypt')); let c = free(G, 'Crypt'), name = 'crypt';
    if (away) { const t = G.known.map(i => G.T[i]).filter(t => t.n && t.n !== 'Crypt').sort((x, y) => d(sq(y, 4)) - d(sq(x, 4)))[0]; if (t) { c = free(G, t.n); name = low(t.n); } }
    G.ghost = c.sort((x, y) => d(y) - d(x))[0]; G.seen = null; G.bound = 0; if (G.summon) settleCurses(); G.summon = null; return name; };
  const settleCurses = () => { G.cursed = G.cursed.filter(i => !G.woken.includes(i)); G.live = G.live.filter(i => !G.woken.includes(i)); G.hazed = G.hazed.filter(i => !G.woken.includes(i)); G.woken = []; };
  const caught = who => { G.nerve--; G.caught++; G.hit = who; G.end = (roomOf(G, G[who]) || {}).n || ''; f('caught', { who }); const at = den(true); G.lure = null; const m = `The ghost caught the ${who}! You lose 1 nerve, and it goes back to the ${at}.`; G.say = { body: m, soul: m }; if (G.nerve <= 0) { G.over = 'lost'; G.end = { who, room: G.end }; } else delete G.end; f('den'); };
  const check = when => { if (G.over) return; for (const r of live(G)) { const d = defOf(r), was = r.s; if (d.check) d.check(G, r, when);
      if (r.s >= goal(r)) { r.done = true; if (r === G.last) { G.over = 'won'; f('won'); return; }
      curse(G, 2); G.news = ''; const m = `${d.name}: done!${d.after ? d.after(r) : ''} Two more rooms are haunted.`; G.say = { body: m, soul: m }; f('ritual', { id: r.id }); } else if (r.s > was) f('progress', { id: r.id }); }
    if (when !== 'gstep' && G.news) { for (const w of [B, O]) G.say[w] = (G.say[w] || '') + G.news; G.news = ''; }      // what the ghost set off on its way
    if (!G.last && G.rituals.every(r => r.done)) { G.last = { id: G.lastId, s: 0, d: null, done: false }; if (LAST[G.lastId].set) LAST[G.lastId].set(G, G.last); const m = `All three are done. The last ritual: ${low(LAST[G.lastId].name)}.`; G.say = { body: m, soul: m }; f('last'); check(when); } };
  // doom: this move ends in a catch, so both players get to watch it come. grand: the last roll of the last ritual.
  const ghostMove = extra => {
    let came = ''; G.news = '';
    if (G.bound > 0) { G.bound--; G.summon = null; settleCurses(); const m = `The pentagram holds the ghost.${G.bound ? ` ${plural(G.bound, 'more turn')}.` : ' It’s free next turn.'}`; G.say = { body: m, soul: m }; f('bound', { at: G.ghost, left: G.bound }); check('ghost'); return; }
    if (G.summon && !extra) { const s = G.summon, on = same(s.at, G.body) ? B : same(s.at, G.soul) ? O : null; G.ghost = [...s.at]; G.summon = null; settleCurses(); const where = `in the ${low(s.room)}`;
      G.say = { body: on ? 'It’s here!' : 'The ghost is on the move.', soul: spotted(G) ? `The ghost appears ${where}!` : `The ghost has gone to appear ${where}.` }; f('arrive', { at: s.at, doom: !!on, prey: on, saw: spotted(G) }); came = `It appeared in the ${low(s.room)}`; check('gstep'); if (G.over) return; if (on) { caught(on); check('ghost'); return; } }
    else if (!extra) settleCurses();
    const n = pick(G, LEVELS[G.level].die), roll = n; const t = target(Object.assign({}, G, { summon: null }), roll), saw = spotted(G), star = starry(G) && middle(G), full = t.path.slice(0, roll), stop = star ? full.findIndex(p => same(p, star)) : -1, path = stop < 0 ? full : full.slice(0, stop + 1), end = path.findIndex(p => same(p, G.body) || same(p, G.soul)), doom = end >= 0, steps = doom ? path.slice(0, end + 1) : path, prey = doom ? (same(path[end], G.body) ? B : O) : null;
    const name = { body: 'the body', soul: 'you', lure: 'the noise' }[t.why], stay = !path.length, shut = t.why === 'fire' || t.why === 'golem' ? t.why : '', held = shut ? `The ${shut} is holding it back.` : 'The noise is holding it.', said = `rolled a ${n}`;
    G.say = { body: doom ? 'It’s coming!' : 'The ghost is moving. You can’t see it.', soul: doom ? 'It’s coming!' : saw ? (stay ? held : shut ? `It ${said} but the ${shut} is in its way.` : `It ${said} and is going for ${name}.`) : 'The ghost is moving, out of your sight.' }; f('roll', { n: roll, saw, doom, prey, extra: !!extra });
    steps.forEach((p, i) => { G.ghost = p; f('gstep', { p, i, doom, prey, left: steps.length - 1 - i }); check('gstep'); });
    // say why it stopped where it did, so a ghost that doesn't move never looks like a mistake
    const start = came ? `${came} and ${said}` : `The ghost ${said}`, there = t.why === 'lure' && same(G.ghost, t.to);
    const why = shut ? `${start}, but the ${shut} is in its only way to the body, so it ${steps.length ? `stopped after ${steps.length === 1 ? '1 step' : steps.length + ' steps'}` : 'didn’t move'}.` : there ? `${start}, but the noise ${stay ? 'kept it where it is' : 'stopped it there'}. The noise has faded now.` : `${start} and went for ${name}.`;
    if (there) G.lure = null;      // it's found what made the noise
    if (doom) { caught(prey); if (prey === O && t.why === B) { const m = ' It was after the body, and the soul was in its way.'; G.say.body += m; G.say.soul += m; } } else G.say = { body: 'The ghost has moved. Ask the soul where it is.', soul: !spotted(G) ? 'The ghost has moved, but you can’t see it.' : why };
    if (G.bound && !G.over) { const m = `The ghost is caught in the pentagram! It’s stuck for ${G.bound} of its turns.`; G.say = { body: m, soul: m }; }
    check('ghost');
  };
  // walking into a haunted room. If the curse is live, the ghost starts its next turn in there. Only the soul can tell.
  const wake = (t, who) => { const id = t.c + ',' + t.r, up = G.live.includes(id), eye = seesLive(G, id), nm = low(t.n), haze = G.hazed.includes(id); G.woken.push(id); if (up) G.summon = { at: sq(t, 4), why: 'curse', room: t.n };
    G.say = { body: `${haze ? `The haze pours out of the ${nm}` : `The ${nm} was haunted`}. Something may be coming. Ask the soul.`, soul: !eye ? `Something stirs in the ${nm}, but you can’t see in from here.` : up ? `It’s forming in the ${nm}! The ghost will start its next turn there.` : `Something stirred in the ${nm}, but nothing’s forming. You’re safe.` }; f('wake', { at: sq(t, 4), who, id, haze, up: up && eye, eye }); };
  // the child keeps one step behind the soul, along the floor
  const lead = (from, to) => { const r = child(G); if (!r) return; const c = G.items.shadow; if (r.d.follow) { if (joined(G, from, to) && !isFurn(G, to)) G.items.shadow = [...from]; else { r.d.follow = false; G.say.soul = 'The child can’t follow you there. It’s lost you.'; } } if (!r.d.follow && isOpen(G, to) && same(c, to)) { r.d.follow = true; G.say.soul = 'The child takes your hand. Lead it along the floor to the nursery.'; } };
  const lose = () => { const r = child(G); if (r && r.d.follow) { r.d.follow = false; G.say.soul = (G.say.soul ? G.say.soul + ' ' : '') + 'The child has lost you.'; } };
  const trudge = () => { const g = G.golem; if (!g || g.stone || G.over) return; const path = [], busy = p => same(p, G.body) || same(p, G.ghost) || same(p, G.soul), ahead = () => turnRound(g, g.i + g.d); let turned = false;
    for (let n = 0; n < TRUDGE; n++) { if (busy(g.loop[ahead()])) { g.d = -g.d; turned = true; if (busy(g.loop[ahead()])) break; } g.i = ahead(); g.at = g.loop[g.i]; path.push(g.at); } f('golem', { path, turned }); };
  try {
    if (G.over) NO('The game is over.');
    const who = cmd.who;
    if (cmd.c === 'move') {
      const P = plan(G, who, cmd.to); if (P.no || P.none) NO(P.no || 'You’re already there.'); if (P.bad) NO(P.note);
      G.say = {}; let last = roomOf(G, G[who]), stop = false;
      for (let i = 0; i < P.path.length && !stop; i++) {
        const p = P.path[i], from = G[who];
        if ((spotted(G) || (who === B && mirrored(G))) && P.path.slice(i).some(q => same(q, G.ghost))) { G.say[who] = who === B && !mirrored(G) ? 'You stop short. The soul has spotted the ghost ahead.' : 'You stop short. The ghost is ahead.'; break; }
        G.actions--; G[who] = p; if (who === O) { G.inside = host(G, p) ? [...p] : null; lead(from, p); }
        const hit = isOpen(G, p) && same(p, G.ghost) ? who : null; f('step', { who, p, i, left: P.path.slice(i + 1), doom: !!hit }); check('step'); if (G.over) break;
        if (hit) { caught(hit); check('step'); break; }
        const rm = roomOf(G, p), id = rm && rm.c + ',' + rm.r; if (rm && rm !== last && G.cursed.includes(id) && !G.woken.includes(id)) { wake(rm, who); check('step'); break; } last = rm;
      }
    } else if (cmd.c === 'mark') {
      if (!cmd.at || !tileAt(G, cmd.at)) NO('You can only mark places you’ve found.'); const off = same(G.marks[who], cmd.at); G.marks[who] = off ? null : [...cmd.at]; G.say = Object.assign({}, G.say, off ? {} : { [other(who)]: `The ${who} marked a square for you.` }); f('mark', { who, at: cmd.at, off });
    } else if (cmd.c === 'do') {
      const o = options(G, who).find(o => o.a === cmd.a && (cmd.k == null || o.k === cmd.k) && (cmd.r == null || o.r === cmd.r) && (cmd.id == null || o.id === cmd.id)); if (!o) NO('You can’t do that here.'); if (o.why) NO(o.why + '.');
      if (o.a === 'throw' && !throwable(G).includes(k(cmd.at || []))) NO('You can’t light a fire there.');
      pay(1); spend(o); G.say = {}; const h = held(G, who);
      if (o.a === 'open') { G.known.push(o.id); const t = G.T[o.id]; if (t.n === 'Basement') { const d = den2(G); G.known.push(d.c + ',' + d.r); } const nm = t.n ? `the ${low(t.n)}` : 'another corridor', d = doors(G0).find(d => d.to === o.id && same(d.at, G[who])); look(G); G.say = { [who]: `You found ${nm}.`, [other(who)]: `The ${who} found ${nm}.` }; if (hazy(G, o.id)) G.say.body += ' It’s full of haze: haunted. Warn the soul, who can’t see it.'; f('door', { x: d.x, y: d.y, to: d.to }); }
      if (o.a === 'throw') { G.fire = { at: cmd.at, turns: FIRE }; G.say.body = 'The fire blocks the way for the ghost’s next turn.'; f('throw', { at: cmd.at }); }
      if (o.a === 'rattle') { const on = [...G.inside]; G.lure = { kind: 'rattle', on, at: floorBy(G, on), turns: LURE }; G.say.soul = ''; f('rattle', { at: on }); }
      if (o.a === 'skim') { G.blobs++; G.skimmed = true; G.say.soul = 'You skim a little off the ghost.'; f('skim', { at: G.ghost }); }
      if (o.a === 'exorcise') { const t = roomAtDoor(G, G.body), i = t.c + ',' + t.r, inside = tid(G.ghost) === i, saw = spotted(G), was = G.summon; for (const q of ['cursed', 'live', 'woken']) G[q] = G[q].filter(x => x !== i); const forming = !!was && was.room === t.n; if (forming) { G.summon = null; den(); } else if (inside) { const keep = G.summon; den(); G.summon = keep; }
        G.say = { body: `The ${low(t.n)} is clean. Was anything in there? Ask the soul.`, soul: forming ? `It was forming in there. Now the ghost is back in the crypt.` : inside && saw ? `It worked. The ghost is back in the crypt.` : inside ? 'The body exorcised a room, and something howled.' : `The body exorcised the ${low(t.n)}. The ghost wasn’t in there.` }; f('exorcise', { room: i }); }
      if (o.a === 'pull') { const to = settle(G, G.soul); G.body = to; if (!same(to, G.soul)) { G.soul = [...to]; G.inside = null; } G.say.body = 'The soul pulled you through.'; f('fling', { who: B, to }); }
      if (o.a === 'back') { lose(); G.soul = [...G.body]; G.inside = null; f('fling', { who: O, to: G.soul }); }
      if (o.a === 'pick') { delete G.items[o.id]; G.hold[who] = o.id; G.say[who] = `You’re carrying ${ITEMS[o.id].name}. ${ITEMS[o.id].how}`; if (o.id === 'bones') G.say.soul = `The body has the bones, so the tether is only ${BONES}.`; const path = o.drag; if (path) { lose(); G.soul = path[path.length - 1]; G.inside = null; } f('pick', { who, drag: path }); }
      if (o.a === 'drop') { G.items[h.id] = settle(G, G[who]); G.hold[who] = null; f('drop', { who }); }
      if (o.a === 'stove') { G.matches++; G.say.body = G.matches >= HOLD ? `You have all ${HOLD} matches.` : `You take a match. You have ${G.matches}.`; f('stove'); }
      if (o.a === 'use') { const r = o.r < 0 ? G.last : G.rituals[o.r]; defOf(r).use(G, r, who, cmd); f('use', { who, k: o.k, id: r.id }); if (G.scream) { delete G.scream; f('scream'); ghostMove(true); }
        // the last chain: it bounds to the ghost, then drives it home
        if (G.loose) { delete G.loose; const t = den2(G), c = tomb(G), a = route(walk(G, G.body), G.ghost), b = route(walk(G, G.ghost), sq(c, [1, 3, 5, 7].filter(n => !isFurn(G, sq(c, n)))[0])), from = sq(t, 4); G.lure = null; G.ran = 1; den(); f('beast', { from, a, b }); }
        if (G.pealed) { const at = G.pealed; delete G.pealed; f('peal', { at }); } }
      check('do');
    } else if (cmd.c === 'end') {
      if (cmd.turn && cmd.turn !== G.turn) NO('That turn has already ended. The ghost has moved.');
      G.say = {};
      if (G.turn === 1) { G.say = { body: 'Something stirs, far away.', soul: 'The ghost is waking up in the crypt. It moves next turn.' }; f('stir'); }
      else {
        ghostMove();
        if (G.lure && --G.lure.turns <= 0) G.lure = null; if (G.fire && --G.fire.turns <= 0) { G.scorch[k(G.fire.at)] = G.turn + 1 + SCORCH; G.fire = null; }
        const c = child(G); if (c && !c.d.follow && !G.over) { const p = route(walk(G, G.items.shadow), c.d.home)[0]; if (p) G.items.shadow = p; }
        // the rot spreads at the end of the ghost's turn. A soul caught in it is spat out.
        if (G.rot && !G.over) { const q = G.rot; q.at.push(...q.next); q.next = []; while (q.at.length > ROT) q.at.splice(q.at.findIndex(p => !same(p, q.heart)), 1); const shut = !isOpen(G, G.soul) && (rotten(G, G.soul) || (board(G).any[k(G.soul)] || []).every(p => rotten(G, p)));
          if (shut) { lose(); const w = drift(G, G.soul).dist, to = Object.keys(w).filter(s => isOpen(G, unk(s)) && !isFurn(G, unk(s)) && !same(unk(s), G.ghost) && !golemAt(G, unk(s)) && tether(unk(s), G.body) <= limit(G)).sort((a, b) => w[a] - w[b])[0], lost = Math.min(2, G.blobs), from = G.soul; G.soul = to ? unk(to) : [...G.body]; G.inside = null; G.blobs -= lost; G.say.soul = `The rot spread into your wall and spat you out${lost ? `. You lost ${lost} ectoplasm` : ''}. ` + (G.say.soul || ''); f('spat', { at: from, to: G.soul }); }
          ooze(G, CREEP); }
        check('fade');
      }
      trudge();
      if (!G.over) { G.turn++; G.actions = ACTIONS; G.skimmed = false; G.marks = { body: null, soul: null }; f('turn'); }
    } else NO('Unknown move.');
  } catch (e) { if (e.rule) return { no: e.message }; throw e; }
  look(G); return { G, frames };
}
const card = (G, r, eye) => { const d = defOf(r), n = goal(r), lines = d.lines(r, eye).map((l, i) => ({ who: l[0], text: l[1], done: r.done || (l.length > 2 ? l[2] : r.s > i) })); return { id: r.id, name: d.name, icons: d.icons, kind: KIND[kindOf(r.id)] || '', done: r.done, lines, count: (d.count && d.count(r)) || `${lines.filter(l => l.done).length}/${lines.length}`, again: !!(d.again && !r.done && eye && d.again(r, eye)) }; };
const api = { target, choice, limit, mirrored, seesLive, host, hazy, floorBy, fireAt, haul, HOLD, TANK, RATTLE, PULL, BACK, FIRE, SKIM, BIND, ROT, CORNERS, rotten, golemAt, golemNext, settles, bigLoop, tomb, den2, rings, KIND, kind, middle, starry, pairs, KINDS, deal, SCORCH, LURE, child, VERSION: 11, SIGHT, INWALL, TETHER, ACTIONS, THROW, LEVELS, ROOMS, NAMES, DECO, EX, ITEMS, RITUALS, LAST, start, run, plan, reach, options, sight, spotted, walk, drift, route, tether, doors, touching, throwable, inWall, isOpen, isFurn, tileAt, roomOf, roomAtDoor, held, card, live, find, sq, k, unk, same, plural, landing, shape };
if (typeof module !== 'undefined') module.exports = api; root.Rules = api;
})(typeof window !== 'undefined' ? window : globalThis);
