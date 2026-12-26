// Exorcising a room while the ghost is forming in it sends the ghost to the crypt.
const R = require('../js/engine.js'); let n = 0;
for (let seed = 1; seed <= 60; seed++) { const G = R.start({ seed, rituals: ['mirror', 'lights', 'book'] }); G.known = Object.keys(G.T); const id = R.find(G, 'Library'), t = G.T[id], e = R.EX[t.ex[0]]; G.turn = 5; G.body = [t.c * 3 + e[0], t.r * 3 + e[1]]; G.soul = [...G.body];
  G.ghost = R.sq(G.T[R.find(G, 'Kitchen')], 4); G.cursed = [id]; G.live = [id]; G.woken = [id]; G.summon = { at: R.sq(t, 4), why: 'curse', room: 'Library' }; const x = R.run(G, { c: 'do', who: 'body', a: 'exorcise' }); if (!x.G) throw Error(x.no);
  if (x.G.summon || (R.roomOf(x.G, x.G.ghost) || {}).n !== 'Crypt' || x.G.cursed.length) throw Error('seed ' + seed); n++; }
console.log(`forming: ${n} of ${n} passed`);
