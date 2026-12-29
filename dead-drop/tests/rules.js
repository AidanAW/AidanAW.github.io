// Run: node tests/rules.js
const R = require('../js/rules.js'), assert = require('assert'), U = ['a', 'b', 'c', 'd'];
let n = 0; const ok = (t, c) => { n++; assert(c, t); };
for (const f of R.FEATURES) { ok(f.id + ' has four', R.group(f.id).length === 4); for (const g of R.FEATURES) if (f !== g) ok('pairs share two', R.group(f.id).filter(x => R.group(g.id).includes(x)).length === 2); }
ok('all different', new Set(R.SUSPECTS.map(s => s.f.join())).size === 8);
for (let i = 0; i < 1500; i++) {
  const D = R.deal(U), H = u => D.who[u].hand;
  for (const u of U) {
    const w = D.who[u], foes = U.filter(x => D.who[x].team !== w.team), shared = x => H(u).filter(c => H(x).includes(c));
    ok('three cards', new Set(H(u)).size === 3); ok('ally is mutual', D.who[w.ally].ally === u && D.who[w.ally].team === w.team);
    ok('ally shares German and spy', shared(w.ally).sort().join() === [D.german, D.spies[w.team]].sort().join());
    ok('one enemy shares the double agent', foes.filter(x => shared(x).includes(w.double)).length === 1 && foes.filter(x => shared(x).length === 1).length === 1);
  }
  // four honest-but-for-one-lie answers: the true deal must always survive on the theory board
  const qs = Array.from({ length: 4 }, () => Math.random() < .5 ? { k: 'f', x: R.FEATURES[Math.random() * 6 | 0].id } : { k: 's', x: R.IDS[Math.random() * 8 | 0] }), lie = {};
  for (const u of U) lie[u] = Math.random() < .8 ? Math.random() * 4 | 0 : null;
  const answers = qs.map((q, k) => ({ q, a: Object.fromEntries(U.map(u => { const t = R.truth(q, H(u)); return [u, lie[u] === k ? R.shuffle(R.options(q).filter(x => x !== t))[0] : t]; })) }));
  const me = U[i % 4], others = U.filter(u => u !== me), T = { hand: H(me), others, answers, claims: {} }, real = x => x.g === D.german && x.s === D.spies[D.who[me].team] && x.ally === D.who[me].ally;
  ok('truth survives', R.worlds(T).some(real)); ok('truth survives with ally and lies marked', R.worlds({ ...T, ally: D.who[me].ally, lies: Object.fromEntries(others.filter(u => lie[u] != null).map(u => [u, lie[u]])) }).some(real));
  const all = Object.fromEntries(others.map(u => [u, Object.fromEntries(R.IDS.map(id => [id, H(u).includes(id)]))])), v = R.verdict({ ...T, answers: [], claims: all });
  ok('all hands give the German but not the spy', v.burn === D.german && !v.home); const v2 = R.verdict({ ...T, answers: [], claims: all, ally: D.who[me].ally });
  ok('and with the ally, everything', v2.burn === D.german && v2.home === D.spies[D.who[me].team]);
  ok('perfect is 4-4', R.score(D, Object.fromEntries(U.map(u => [u, { burn: D.german, home: D.spies[D.who[u].team] }]))).pts.join() === '4,4');
  const bad = R.score(D, Object.fromEntries(U.map(u => [u, D.who[u].team ? { burn: D.german, home: D.spies[1] } : { burn: D.spies[0], home: D.who[u].double }]))); ok('mistakes score for the enemy', bad.pts.join() === '0,8');
  const none = R.score(D, Object.fromEntries(U.map(u => [u, { burn: D.who[u].double, home: D.german }]))); ok('harmless mistakes', none.pts.join() === '0,0');
  const rad = R.radio(D, { a: 'x', b: 'y', c: 'z', d: 'w' }); rad.forEach((r, t) => ok('radio', D.who[r.from].team === t && D.who[r.spy].team !== t));
}
const dict = new Set('harbour lovely weather to be fair this is all quite dogs'.split(' ')), c = (t, names) => R.checkPhrase(t, dict, names);
ok('phrase', c(' Lovely  Weather ').ok === 'lovely weather'); for (const t of ['', 'zzgl', 'this is all quite', 'harbour 7', 'terrier', 'to be dog', 'dogs', 'lovely weather harbour']) ok('reject ' + t, c(t).error); ok('no player names', c('fair ben', ['Ben']).error);
ok('counts', R.truth({ k: 'f', x: 'smoke' }, ['jemmy', 'quixote', 'volt']) === 2 && R.truth({ k: 'f', x: 'hat' }, ['volt', 'quixote', 'sparrow']) === 0 && R.truth({ k: 's', x: 'volt' }, ['volt']) === true);
ok('answers', R.validA({ k: 'f', x: 'hat' }, 0) && !R.validA({ k: 'f', x: 'hat' }, true) && !R.validA({ k: 'f', x: 'hat' }, 4) && !R.validA({ k: 's', x: 'volt' }, 1) && !R.validA({ k: 's', x: 'volt' }, undefined));
ok('orders', R.validOrders(['a', 'b', 'c'], { burn: 'a', home: 'b' }) && !R.validOrders(['a', 'b', 'c'], { burn: 'a', home: 'a' }) && !R.validOrders(['a', 'b', 'c'], { burn: 'z', home: 'a' }));
console.log(n, 'checks passed');
