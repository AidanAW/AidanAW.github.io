// The rules of Tak, checked one by one, then thousands of random games. Run: node tests/rules.js
const T = require('../js/engine.js'); let n = 0, bad = 0;
const ok = (what, c) => { n++; if (!c) { bad++; console.log('FAIL', what); } };
const no = (what, size, list, mv) => { let e = ''; const P = T.replay(size, list); try { T.play(P, mv); } catch (x) { e = x.message; } ok(what, e); };
const at = (P, s) => { const m = T.parse(s, P.size); return P.cells[m.at]; };
let P = T.replay(5, ['a1']);
ok('first stone is the opponent\'s', at(P, 'a1').s === 'b' && P.left.b.f === 20 && P.left.w.f === 21 && P.turn === 'b');
no('no wall on turn one', 5, [], 'Sa1'); no('no capstone on turn one', 5, ['a1'], 'Cb1'); no('no placing on a stone', 5, ['a1'], 'a1');
no('no moving on turn one', 5, ['a1'], 'a1+'); no('off the board', 5, ['a1', 'e5'], 'e5>');
no('can\'t move their stone', 5, ['a1', 'e5'], 'a1+'); no('no capstone on 4x4', 4, ['a1', 'd4'], 'Cb2'); no('no second capstone on 5x5', 5, ['a1', 'e5', 'Cc3', 'd1'], 'Cc4'); no('square off a small board', 3, [], 'd1');
P = T.replay(5, ['a1', 'e5', 'b1', 'c5', 'b1<']); ok('capture makes a stack', at(P, 'a1').s === 'bw' && !at(P, 'b1').s);
// carry 2 and leave one on each square
P = T.replay(5, ['a1', 'e5', 'b1', 'c5', 'b1<', 'd5', '2a1+11']); ok('bottom stone is left first', at(P, 'a2').s === 'b' && at(P, 'a3').s === 'w' && !at(P, 'a1').s);
no('can\'t cover a wall with a flat', 5, ['a1', 'e5', 'Sb2', 'Sc2', 'b1', 'd1'], 'b1+');
no('can\'t cover a wall with a wall', 5, ['a1', 'e5', 'Sb2', 'Sc2'], 'b2>');
P = T.replay(5, ['a1', 'e5', 'Cb2', 'Sc2', 'b2>*']); ok('capstone flattens a wall', at(P, 'c2').s === 'bw' && at(P, 'c2').t === 'C');
P = T.play(T.replay(5, ['a1', 'e5', 'Cb2', 'Sc2', 'b2>*', 'a5']), 'c2>'); ok('the flattened wall stays flat', at(P, 'c2').s === 'b' && at(P, 'c2').t === 'F');
const cap2 = ['a1', 'e5', 'Ca2', 'Sc1', 'a2-', 'd5'];  // stack b,w(cap) on a1; wall c1
P = T.replay(5, cap2); no('2 onto a wall', 5, ['a1', 'e5', 'Ca2', 'Sb1', 'a2-', 'd5'], '2a1>');
P = T.play(P, '2a1>11*'); ok('a capstone can be carried to a wall, then flatten it alone', at(P, 'c1').s === 'bw' && at(P, 'c1').t === 'C' && at(P, 'b1').s === 'b');
no('nothing covers a capstone', 5, ['a1', 'e5', 'Cb2', 'c2'], 'c2<');
// roads
P = T.replay(3, ['c3', 'a1', 'b1', 'a3', 'c1']); ok('road across', P.over && P.over.win === 'w' && P.over.how === 'road' && P.over.road.length === 3);
P = T.replay(3, ['c3', 'a1', 'Sb1', 'a3', 'c1']); ok('a wall is not a road', !P.over);
P = T.replay(5, ['e5', 'a1', 'b1', 'e4', 'Cc1', 'e3', 'd1', 'a5', 'e1']); ok('a capstone is', P.over && P.over.win === 'w');
P = T.replay(4, ['d4', 'a1', 'b2', 'c4', 'c3', 'a4', 'd3']); ok('diagonals don\'t join', !P.over);
no('no moves after the end', 3, ['c3', 'a1', 'b1', 'a3', 'c1'], 'b2');
// one move that finishes both roads: the player who moved wins (set up by hand)
{ const Q = T.start(3); const set = (s, v, t) => { Q.cells[T.parse(s, 3).at] = { s: v, t: t || 'F' }; };
  set('a1', 'w'); set('b1', 'bw'); set('c1', 'w'); set('a2', 'b'); set('c2', 'b');   Q.ply = 10;
  set('a1', 'w'); set('b1', ''); set('c1', 'w'); set('b2', ''); set('a2', 'b'); set('c2', 'b'); set('b3', 'wbw'); Q.turn = 'w';
  const R = T.play(Q, '2b3-11'); ok('both roads: the mover wins', R.over && R.over.win === 'w' && T.road(R, 'b')); }
// flats
{ const Q = T.start(3); 'wbwbwbwb'.split('').forEach((c, i) => { Q.cells[i] = { s: c, t: i === 2 ? 'S' : 'F' }; }); Q.ply = 9; Q.turn = 'w';
  const R = T.play(Q, 'Sc3'); ok('full board counts flats, not walls', R.over.how === 'flats' && R.over.w === 3 && R.over.b === 4 && R.over.win === 'b');
  ok('komi', T.withKomi({ how: 'flats', w: 5, b: 4, win: 'w' }, 2).win === 'b' && T.withKomi({ how: 'flats', w: 6, b: 4, win: 'w' }, 2).win === null && T.withKomi({ how: 'road', win: 'w' }, 2).win === 'w');
  const U = T.start(5); U.ply = 30; U.left.w = { f: 1, c: 0 }; ok('last stone ends it', T.play(U, 'c3').over.how === 'flats');
  const V = T.start(5); V.ply = 30; V.left.w = { f: 1, c: 1 }; ok('a capstone in hand keeps it going', !T.play(V, 'c3').over); }
P = T.replay(3, ['c3', 'a1', 'b1', 'a3']); ok('spots a road in one', T.roadsIn1(P, 'w').some(m => T.write(m, P) === 'c1') && !T.roadsIn1(P, 'b').some(m => m.at === 2));
// a slow, separate move finder, to check the fast one
function slow(P) { const s = new Set(); for (let i = 0; i < P.size ** 2; i++) { for (const t of 'FSC') { const m = { kind: 'place', t, at: i }; if (!T.whyNot(P, m)) s.add(T.write(m, P)); }
  for (const dir of '<>+-') for (let k = 1; k <= P.size; k++) for (let l = 1; l <= k; l++) for (const drops of T.share(k, l)) { const m = { kind: 'move', from: i, dir, drops }; if (!T.whyNot(P, m)) s.add(T.write(m, P)); } } return s; }
let games = 0, how = {}, seed = 7; const rnd = k => (seed = (seed * 48271) % 2147483647) % k;
for (const size of [3, 4, 5, 6, 7, 8]) for (let g = 0; g < 250; g++) {
  let Q = T.start(size); const list = [], total = T.PIECES[size][0] + T.PIECES[size][1];
  while (!Q.over && list.length < 300) {
    const all = T.moves(Q); let pool = all; if (rnd(2)) { const mv = all.filter(m => m.kind === 'move'); if (mv.length) pool = mv; }
    if (g < 6 && list.length % 9 === 0) { const a = slow(Q), b = new Set(all.map(m => T.write(m, Q))); ok('move lists agree', a.size === b.size && all.length === b.size && [...a].every(x => b.has(x))); }
    const mv = pool[rnd(pool.length)], str = T.write(mv, Q); list.push(str); Q = T.play(Q, str);
    for (const c of 'wb') { const on = Q.cells.reduce((k, x) => k + [...x.s].filter(y => y === c).length, 0); if (on + Q.left[c].f + Q.left[c].c !== total) ok('stones are never lost', false); }
    if (Q.cells.some(x => !x.s && x.t !== 'F')) ok('no ghost walls', false);
  }
  ok('replays the same', JSON.stringify(T.replay(size, list)) === JSON.stringify(Q)); games++; const k = Q.over ? Q.over.how : 'long'; how[k] = (how[k] || 0) + 1;
}
console.log(n - bad, 'of', n, 'passed;', games, 'random games', how); process.exit(bad ? 1 : 0);
