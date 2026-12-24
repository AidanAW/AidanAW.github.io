// The rules of Tak, with no screen or network code.
//
// A position: { size, cells, turn: 'w'|'b', ply, left: {w:{f,c}, b:{f,c}}, over }
//   cells[i] = { s: 'wbb', t: 'F'|'S'|'C' }   s is the stack, bottom to top; t is the TOP stone's kind
//   square i = column + row * size, with a1 at the bottom left
// Moves are written in PTN, the usual Tak notation:
//   a1 flat, Sa1 wall, Ca1 capstone; 3c3>12 picks up 3 at c3, moves right, leaves 1 then 2; * flattens a wall
(function (root) {
const PIECES = { 3: [10, 0], 4: [15, 0], 5: [21, 1], 6: [30, 1], 7: [40, 2], 8: [50, 2] };
const DIRS = { '>': [1, 0], '<': [-1, 0], '+': [0, 1], '-': [0, -1] };
const other = c => (c === 'w' ? 'b' : 'w');
const topOf = cell => cell.s[cell.s.length - 1];
const name = (i, n) => 'abcdefgh'[i % n] + (Math.floor(i / n) + 1);
const isRoad = (cell, c) => cell.s && topOf(cell) === c && cell.t !== 'S';

function start(size) {
  const [f, c] = PIECES[size];
  return { size, cells: Array.from({ length: size * size }, () => ({ s: '', t: 'F' })), turn: 'w', ply: 0, left: { w: { f, c }, b: { f, c } }, over: null };
}
function step(i, dir, n) {
  const x = i % n + DIRS[dir][0], y = Math.floor(i / n) + DIRS[dir][1];
  return x < 0 || y < 0 || x >= n || y >= n ? -1 : x + y * n;
}

function parse(str, n) {
  let m = /^([SCF]?)([a-h])([1-8])$/.exec(str);
  const sq = (f, r) => { const x = 'abcdefgh'.indexOf(f), y = r - 1; return x < n && y < n ? x + y * n : -1; };
  if (m) { const at = sq(m[2], +m[3]); return at < 0 ? null : { kind: 'place', t: m[1] || 'F', at }; }
  m = /^([1-8]?)([a-h])([1-8])([<>+-])([1-8]*)\*?$/.exec(str);
  if (!m) return null;
  const from = sq(m[2], +m[3]), carry = +(m[1] || 1);
  return from < 0 ? null : { kind: 'move', from, dir: m[4], drops: m[5] ? [...m[5]].map(Number) : [carry], carry };
}
function write(mv, P) {
  const n = P.size;
  if (mv.kind === 'place') return (mv.t === 'F' ? '' : mv.t) + name(mv.at, n);
  const carry = mv.drops.reduce((a, b) => a + b, 0);
  let end = mv.from; mv.drops.forEach(() => { end = step(end, mv.dir, n); });
  const smash = end >= 0 && P.cells[end].s && P.cells[end].t === 'S';
  return (carry > 1 ? carry : '') + name(mv.from, n) + mv.dir + (mv.drops.length > 1 ? mv.drops.join('') : '') + (smash ? '*' : '');
}

// Why a move isn't allowed, or '' if it is.
function whyNot(P, mv) {
  if (P.over) return 'The game is over.';
  if (!mv) return 'That isn\'t a move.';
  const me = P.turn, n = P.size;
  if (mv.kind === 'place') {
    if (!P.cells[mv.at] || P.cells[mv.at].s) return 'You can only place on an empty square.';
    if (P.ply < 2) return mv.t === 'F' ? '' : 'The first stone each player places is a flat.';
    if (mv.t === 'C') return P.left[me].c ? '' : 'You have no capstones left.';
    return P.left[me].f ? '' : 'You have no stones left, only a capstone.';
  }
  if (P.ply < 2) return 'Each player starts by placing a stone.';
  const src = P.cells[mv.from];
  if (!src || !src.s || topOf(src) !== me) return 'You can only move a stack with your stone on top.';
  const carry = mv.drops.reduce((a, b) => a + b, 0);
  if (!mv.drops.length || mv.drops.some(d => !(d >= 1)) || carry > src.s.length) return 'There aren\'t that many stones there.';
  if (mv.carry && mv.carry !== carry) return 'That isn\'t a move.';
  if (carry > n) return 'You can carry ' + n + ' stones at most.';
  let at = mv.from;
  for (let k = 0; k < mv.drops.length; k++) {
    at = step(at, mv.dir, n);
    if (at < 0) return 'That goes off the board.';
    const c = P.cells[at];
    if (!c.s || c.t === 'F') continue;
    if (c.t === 'C') return 'Nothing can go on top of a capstone.';
    if (!(src.t === 'C' && k === mv.drops.length - 1 && mv.drops[k] === 1)) return 'Only a capstone moving by itself can flatten a wall.';
  }
  return '';
}

function play(P, mv, trusted) {
  if (typeof mv === 'string') mv = parse(mv, P.size);
  if (!trusted) { const w = whyNot(P, mv); if (w) throw new Error(w); }
  const Q = { size: P.size, cells: P.cells.slice(), turn: other(P.turn), ply: P.ply + 1, left: { w: { ...P.left.w }, b: { ...P.left.b } }, over: null };
  if (mv.kind === 'place') {
    const c = P.ply < 2 ? other(P.turn) : P.turn;       // the first stone each player places is the opponent's
    Q.cells[mv.at] = { s: c, t: mv.t };
    Q.left[c][mv.t === 'C' ? 'c' : 'f']--;
  } else {
    const src = P.cells[mv.from], carry = mv.drops.reduce((a, b) => a + b, 0);
    let hand = src.s.slice(src.s.length - carry), at = mv.from;
    Q.cells[at] = { s: src.s.slice(0, src.s.length - carry), t: 'F' };
    mv.drops.forEach((d, k) => {
      at = step(at, mv.dir, P.size);
      Q.cells[at] = { s: Q.cells[at].s + hand.slice(0, d), t: k === mv.drops.length - 1 ? src.t : 'F' };
      hand = hand.slice(d);
    });
  }
  Q.over = result(Q, P.turn);
  return Q;
}

// The squares of a shortest road for colour c, or null.
function road(P, c) {
  const n = P.size;
  for (const across of [true, false]) {
    const prev = new Map(), q = [];
    for (let k = 0; k < n; k++) { const i = across ? k * n : k; if (isRoad(P.cells[i], c)) { prev.set(i, -1); q.push(i); } }
    for (let h = 0; h < q.length; h++) {
      const i = q[h];
      if ((across ? i % n : Math.floor(i / n)) === n - 1) { const path = []; for (let j = i; j >= 0; j = prev.get(j)) path.push(j); return path; }
      for (const d in DIRS) { const j = step(i, d, n); if (j >= 0 && !prev.has(j) && isRoad(P.cells[j], c)) { prev.set(j, i); q.push(j); } }
    }
  }
  return null;
}
const flats = (P, c) => P.cells.reduce((k, x) => k + (x.s && x.t === 'F' && topOf(x) === c ? 1 : 0), 0);
function result(P, mover) {
  for (const c of [mover, other(mover)]) { const r = road(P, c); if (r) return { win: c, how: 'road', road: r }; }
  const out = c => !P.left[c].f && !P.left[c].c;
  if (!out('w') && !out('b') && P.cells.some(x => !x.s)) return null;
  const w = flats(P, 'w'), b = flats(P, 'b');
  return { win: w > b ? 'w' : b > w ? 'b' : null, how: 'flats', w, b };
}

const splits = {};     // every way to share k stones over m squares, at least one on each
function share(k, m) {
  const id = k + ',' + m; if (splits[id]) return splits[id];
  if (m === 1) return (splits[id] = [[k]]);
  const all = []; for (let d = 1; d <= k - m + 1; d++) for (const rest of share(k - d, m - 1)) all.push([d, ...rest]);
  return (splits[id] = all);
}
function movesFrom(P, from) {
  const out = [], src = P.cells[from], n = P.size;
  if (P.over || P.ply < 2 || !src.s || topOf(src) !== P.turn) return out;
  const max = Math.min(src.s.length, n);
  for (const dir in DIRS) {
    let at = from;
    for (let len = 1; len <= max; len++) {
      at = step(at, dir, n);
      if (at < 0) break;
      const c = P.cells[at], wall = c.s && c.t === 'S';
      if (c.s && c.t === 'C' || wall && src.t !== 'C') break;
      for (let k = len; k <= max; k++) for (const drops of share(k, len)) if (!wall || drops[len - 1] === 1) out.push({ kind: 'move', from, dir, drops });
      if (wall) break;
    }
  }
  return out;
}
function moves(P) {
  const out = [];
  if (P.over) return out;
  const me = P.left[P.turn];
  P.cells.forEach((c, at) => {
    if (!c.s) {
      if (P.ply < 2) out.push({ kind: 'place', t: 'F', at });
      else { if (me.f) out.push({ kind: 'place', t: 'F', at }, { kind: 'place', t: 'S', at }); if (me.c) out.push({ kind: 'place', t: 'C', at }); }
    } else out.push(...movesFrom(P, at));
  });
  return out;
}
// Moves that finish a road at once for colour c, as if it were c's turn.
function roadsIn1(P, c, stopAt) {
  const found = [];
  if (P.ply < 2 || P.over) return found;
  const Q = P.turn === c ? P : { ...P, turn: c };
  for (const mv of moves(Q)) {
    if (mv.kind === 'place' && mv.t === 'S') continue;
    const o = play(Q, mv, true).over;
    if (o && o.how === 'road' && o.win === c) { found.push(mv); if (stopAt && found.length >= stopAt) break; }
  }
  return found;
}
function replay(size, list) { let P = start(size); for (const m of list) P = play(P, m); return P; }
// Second player's bonus, added to the flat count only.
function withKomi(over, komi) {
  if (!over || over.how !== 'flats' || !komi) return over;
  const b = over.b + komi;
  return { ...over, b, komi, win: over.w > b ? 'w' : b > over.w ? 'b' : null };
}

root.Tak = { PIECES, start, step, parse, write, whyNot, play, road, flats, moves, movesFrom, roadsIn1, replay, withKomi, share, other, topOf, name, isRoad };
if (typeof module !== 'undefined') module.exports = root.Tak;
})(typeof window !== 'undefined' ? window : globalThis);
