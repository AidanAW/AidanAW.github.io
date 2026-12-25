// Run: node tests/rules.js
const assert = require('assert'); require('../js/verses.js'); const R = require('../js/rules.js'), P = globalThis.WORSE_VERSES;
const seed = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
assert.equal(R.tidyLine("  'tis the “worst” line--ever, "), '’Tis the ‘worst’ line – ever');
assert.equal(R.tidyLine("he said, 'fish fiddle de-dee!'"), 'He said, ‘fish fiddle de-dee!’');
for (const p of P) {
  assert(R.isTruth([p.t], p), p.id);
  p.f.forEach(f => assert(!R.isTruth([f], p), p.id));
  const all = [p.t, ...p.f].map(x => R.tidy([x])); assert.equal(new Set(all.map(String)).size, 4);
}
assert(R.isTruth(['and there came two she-bears out of the wood and tare forty two children'], P[0]));
assert(R.isTruth(['tomorrow'], P.find(p => p.id === 'tomorrow')));
assert.equal(R.tidyLine('and the lord smote him.'), 'And the LORD smote him');
for (const [n, want] of [[1, 5], [2, 5], [3, 5], [4, 5], [5, 6], [8, 9]]) {
  const v = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, lines: ['line one number ' + i] }));
  assert.equal(R.buildOptions(P[0], v, n, seed(n + 5)).options.length, want);
}
for (const k of [0, 1, 2, 3]) {   // three players, only k of them forging
  const v = Array.from({ length: k }, (_, i) => ({ id: 'p' + i, lines: ['line one number ' + i] }));
  assert.equal(R.buildOptions(P[0], v, 3, seed(9)).options.filter(o => o.kind === 'house').length, 1);
}
for (let s = 1; s < 500; s++) assert.equal(new Set(R.pickVerses(P, {}, 8, seed(s * 7919))).size, 8);
const played = {}; P.forEach((p, i) => { if (i > 1) played[p.id] = 1000 - i; });
const g = R.pickVerses(P, played, 3, seed(7)); assert(g.includes(P[0].id) && g.includes(P[1].id) && g.includes(P[P.length - 1].id));
const o = [{ oid: 'o0', kind: 'truth', authors: [] }, { oid: 'o1', kind: 'forged', authors: ['a'] }, { oid: 'o2', kind: 'forged', authors: ['b'] }, { oid: 'o3', kind: 'house', authors: [] }];
let r = R.scoreRound(o, { a: 'o0', b: 'o1', c: 'o1', k: 'o1' }, { a: 'o1', b: 'o1', c: 'o1', k: 'o0' }, ['k']);
assert.deepEqual(r.deltas, { k: 3, a: 3 + 2 + 2 + 2 + 2 });
r = R.scoreRound(o, {}, { a: 'o0', b: 'o1' }, []); assert.deepEqual(r.deltas, { a: 2 });
r = R.scoreRound(o, {}, { a: 'o2', b: 'o1', c: 'o1' }, []); const g1 = { poemId: 'x', options: o.map(x => Object.assign({ lines: [x.oid] }, x)) };
const b1 = R.bestLoved(g1, r.rows); assert.deepEqual([b1.n, b1.authors], [2, ['a']]);
assert.equal(R.bestLoved(Object.assign({ best: { n: 2, authors: ['z'] } }, g1), r.rows).authors[0], 'z');
assert.deepEqual(R.ranking(r.stats, 'fans'), [{ id: 'a', n: 2, place: 1 }, { id: 'b', n: 1, place: 2 }]);
assert.deepEqual(R.ranking({ a: { fans: 3 }, b: { fans: 3 }, c: { fans: 1 }, d: { fans: 0 }, e: {} }, 'fans').map(x => x.id + x.place), ['a1', 'b1', 'c3']);
console.log('rules ok,', P.length, 'verses');
