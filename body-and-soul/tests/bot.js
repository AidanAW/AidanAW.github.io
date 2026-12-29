// A simple player that knows everything. It proves each ritual can be finished, and gives a rough idea of difficulty.
const R = require('../js/engine.js');
function play(opts, how = {}) {
  let G = R.start(opts), log = [], idle = 0; const cmds = [], first = JSON.parse(JSON.stringify(G)); const n0 = how.max || 150;
  const go = cmd => { const x = R.run(G, cmd); if (x.no) { log.push('NO ' + JSON.stringify(cmd) + ' ' + x.no); return false; } if (how.tame) { const g = x.G; g.nerve = 99; if (g.over === 'lost') g.over = null; } check(x); G = x.G; cmds.push(cmd); return true; };
  const check = x => { for (const f of [...x.frames, x]) { const g = f.G; if (R.tether(g.body, g.soul) > R.limit(g)) throw Error('tether ' + JSON.stringify(cmdOf)); if (g.actions < 0 || g.matches < 0 || g.blobs < 0 || g.matches > R.HOLD || g.blobs > R.TANK) throw Error('count'); if (g.inside && !R.same(g.inside, g.soul)) throw Error('inside'); for (const q of (g.rot ? g.rot.at : [])) if (R.same(q, g.soul)) throw Error('soul in the rot'); if (g.golem && (R.same(g.golem.at, g.body) || R.same(g.golem.at, g.ghost) || R.same(g.golem.at, g.soul))) throw Error('on top of the golem after ' + f.t); if (g.fire && f.t === 'gstep' && R.fireAt(g, g.ghost)) throw Error('through the fire'); if (!R.isOpen(g, g.body) || R.isFurn(g, g.body)) throw Error('body in wall'); if (!R.isOpen(g, g.ghost) || R.isFurn(g, g.ghost)) throw Error('ghost in wall'); for (const i in g.items) if (g.items[i] && !R.ITEMS[i]) throw Error('item'); for (const i in g.items) { const p = g.items[i]; if (R.tileAt(g, p) && (!R.isOpen(g, p) || R.isFurn(g, p))) throw Error(i + ' is stuck in ' + p); } } };
  let cmdOf = null;
  const at = (w, ts) => ts.some(t => R.same(G[w], t));
  // move towards the nearest of some squares; true if it did something
  function toward(who, ts) {
    if (at(who, ts)) return false; let best = null;
    for (const t of ts) { const p = R.plan(G, who, t); if (p.no || p.none) continue; if (!best || p.cost < best.cost) best = p; } if (!best) return false;
    if (!best.bad) return go({ c: 'move', who, to: best.to });
    return step(who, best);
  }
  // part of the way: go as far as the tether and the actions allow, or bring the other one along first
  function step(who, best) {
    if (!G.actions) return false; const pal = who === 'body' ? 'soul' : 'body', end = best.path[best.path.length - 1] || G[who], to = (who === 'soul' ? R.drift(G, end) : R.walk(G, end)).dist, mine = to[R.k(G[who])] ?? 99, theirs = to[R.k(G[pal])] ?? (R.drift(G, end).dist[R.k(G[pal])] + .5);
    // whoever is behind catches up, then the one with the job goes on ahead
    if (R.tether(end, G[pal]) > R.limit(G) && theirs > mine) { const p = R.plan(G, pal, G[who]); if (!p.no && !p.none && p.path) { const q = p.bad ? R.reach(G, pal, p.path) : p.to; if (q && go({ c: 'move', who: pal, to: q })) return true; } }
    if (pal === 'body' && R.tether(end, G.body) > R.limit(G) && !R.isOpen(G, G.soul)) { const p = near(G.soul).map(t => R.plan(G, 'body', t)).filter(p => p.path && !p.no).sort((a, b) => a.cost - b.cost)[0], q = p && (p.bad ? R.reach(G, 'body', p.path) : p.to); if (q && R.tether(q, end) < R.tether(G.body, end) && go({ c: 'move', who: 'body', to: q })) return true; }
    const half = R.tether(end, G[pal]) > R.limit(G) ? best.path.slice(0, Math.max(1, Math.ceil(G.actions / 2))) : best.path, far = half.length ? R.reach(G, who, half) : null; if (far && go({ c: 'move', who, to: far })) return true;
    const p = R.plan(G, pal, G[who]); if (!p.no && !p.none && p.path && !R.same(G[pal], G[who])) { const q = p.bad ? R.reach(G, pal, p.path) : p.to; if (q) return go({ c: 'move', who: pal, to: q }); } return false;
  }
  const near = p => { const w = R.drift(G, p).dist; return Object.keys(w).filter(s => w[s] <= 3).map(R.unk).filter(q => R.isOpen(G, q) && !R.isFurn(G, q)); };
  const room = n => { const id = R.find(G, n); if (!G.known.includes(id)) return null; return [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => R.sq(G.T[id], i)).filter(q => !R.isFurn(G, q)); };
  function explore() { const w = R.walk(G, G.body).dist, d = R.doors(G).filter(d => R.k(d.at) in w).sort((a, b) => w[R.k(a.at)] - w[R.k(b.at)])[0]; if (!d) return false; if (R.same(G.body, d.at)) return G.actions ? go({ c: 'do', who: 'body', a: 'open', id: d.to }) : false; return toward('body', [d.at]); }
  const inn = (who, n) => { const s = room(n); return s ? toward(who, s) : explore(); };
  const next = (who, n, thing) => { const id = R.find(G, n); if (!G.known.includes(id)) return explore(); const f = R.ROOMS[n].things[thing].map(i => R.sq(G.T[id], i)); return toward(who, room(n).filter(q => f.some(t => Math.max(Math.abs(t[0] - q[0]), Math.abs(t[1] - q[1])) <= 1))); };
  const act = (who, a, m = {}) => { const o = R.options(G, who).find(o => o.a === a && (!m.k || o.k === m.k)); if (!o) return null; if (o.why) { if (/Needs.*match/.test(o.why)) return fetch(); if (/ecto/.test(o.why)) return slime(); return false; } return go(Object.assign({ c: 'do', who, a, k: o.k, r: o.r, id: o.id }, m)); };
  let shop = false; const fetch = () => { shop = true; return act('body', 'stove') ?? next('body', 'Kitchen', 'stove'); };
  const slime = () => { const o = R.options(G, 'soul').find(o => o.a === 'skim'); if (!o.why) return go({ c: 'do', who: 'soul', a: 'skim' }); if (G.skimmed) return false; const w = R.drift(G, G.ghost).dist; return toward('soul', Object.keys(w).map(R.unk).filter(p => R.tether(p, G.ghost) <= 2 && (R.isOpen(G, p) ? !R.isFurn(G, p) && w[R.k(p)] > 0 : true))); };
  const carry = (who, item, to) => { if (G.hold[who] !== item) { if (G.hold[who]) return act(who, 'drop'); const p = G.items[item]; if (!p) return false; if (!R.tileAt(G, p)) return explore(); if (R.same(G[who], p)) return act(who, 'pick', { id: item }); return toward(who, [p]); } const s = room(to); if (!s) return explore(); return at(who, s) ? act(who, 'drop') : toward(who, s); };
  const use = who => act(who, 'use');
  const crypt = () => Object.values(G.T).filter(t => t.n === 'Crypt').flatMap(t => [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => R.sq(t, i))).filter(q => !R.isFurn(G, q));
  // once a turn: stand somewhere, and maybe rattle something, so the ghost's next move takes it towards one of these squares
  let led = 0; const lead = (goals, home, shun = () => false) => { if (led === G.turn) return false; led = G.turn; if (G.blobs < R.RATTLE) for (let i = 0; i < 3 && G.actions > 4; i++) if (!slime()) break;
    const dG = {}; for (const g of goals) { const w = R.walk(G, g).dist; for (const s in w) dG[s] = Math.min(dG[s] ?? 99, w[s]); }
    const W = R.walk(G, G.body, G.actions, p => !R.same(p, G.ghost)).dist, D = R.drift(G, G.soul, p => !R.rotten(G, p)).dist, H = home && R.walk(G, home).dist, soul = Object.keys(D).filter(s => D[s] <= G.actions).map(R.unk), quiet = soul.filter(p => !R.isOpen(G, p) || R.same(p, G.soul)), loud = G.blobs >= R.RATTLE ? soul.filter(p => R.host(G, p)) : [], tries = [], die = R.LEVELS[G.level].die;
    const far = {}; for (const s in W) { const b = R.unk(s); far[s] = R.walk(G, b, 9).dist; for (const [list, x] of [[quiet, 0], [loud, 1]]) { let best = null; for (const p of list) { const cost = W[s] + D[R.k(p)] + x; if (cost > G.actions || R.tether(b, p) > R.limit(G)) continue; if (!x) { if (!best || cost < best[1]) best = [p, cost]; } else tries.push([b, p, 1, cost]); } if (best) tries.push([b, best[0], 0, best[1]]); } }
    let top = null; for (const [b, p, x, cost] of tries) { const g = Object.assign({}, G, { body: b, soul: p, inside: R.host(G, p) ? p : null }); if (x) g.lure = { on: p, at: R.floorBy(g, p), turns: 2, kind: 'rattle' }; let v = cost * .01 + (H ? H[R.k(b)] * .1 : 0); for (const n of die) { const q = R.target(g, n).path.slice(0, n), hit = q.some(z => R.same(z, b) || R.same(z, p)), end = q[q.length - 1] || G.ghost; const g0 = q.findIndex(z => goals.some(y => R.same(y, z))), u = q.findIndex(shun); if (u >= 0 && (g0 < 0 || u < g0)) v += 4; v += (hit ? 40 : Math.max(0, 9 - (far[R.k(b)][R.k(end)] ?? 9)) * .3 + Math.min(dG[R.k(G.ghost)] ?? 99, ...q.map(z => dG[R.k(z)] ?? 99))) / 6; } if (!top || v < top[0]) top = [v, b, p, x]; }
    if (!top) return false; const [, b, p, x] = top, n = log.length, leg = (who, to) => { if (R.same(G[who], to)) return false; const q = R.plan(G, who, to); if (q.no || q.none) return false; const t = q.bad ? R.reach(G, who, q.path) : to; return !!t && go({ c: 'move', who, to: t }); }; for (let i = 0; i < 6; i++) { const m = leg('body', b), l = leg('soul', p); if (!m && !l) break; } if (x && R.same(G.inside, p) && !G.lure) act('soul', 'rattle'); log.length = n; hush = G.turn; return false; };
  let hush = 0;
  // get into something and rattle it
  const noisy = p => (R.same(G.inside, p) ? act('soul', 'rattle') : toward('soul', [p]));
  const todo = {
    mirror: r => r.s === 0 ? carry('body', 'mirror', 'Chapel') : use('soul') ?? toward('soul', [G.items.mirror]),
    song: r => r.s === 0 ? !room('Nursery') ? explore() : carry('soul', 'tune', 'Nursery') : use('body') ?? next('body', 'Nursery', 'box'),
    seance: r => r.s === 0 ? use('body') ?? next('body', 'Parlour', 'piano') : r.s === 1 ? (!room('Parlour') ? explore() : noisy(R.sq(G.T[R.find(G, 'Parlour')], 0))) : inn('body', 'Parlour'),
    letters: r => use('body') ?? (G.hold.body === 'letters' ? next('body', 'Kitchen', 'stove') : carry('body', 'letters', 'Kitchen')),
    shadow: r => { if (!room('Nursery')) return explore(); const c = G.items.shadow; if (!R.tileAt(G, c)) return explore(); if (!r.d.follow) return R.same(G.soul, c) ? toward('soul', near(c)) : toward('soul', [c]); const n = R.sq(G.T[R.find(G, 'Nursery')], 4), w = R.walk(G, G.soul, 999, p => !R.same(p, G.ghost)), path = R.route(w, n); if (!path.length) return false;
      for (let i = Math.min(path.length, Math.max(1, Math.floor(G.actions / 2))); i > 0; i--) { const p = R.plan(G, 'soul', path[i - 1]); if (p.path && !p.bad && !/child can/.test(p.note)) return go({ c: 'move', who: 'soul', to: path[i - 1] }); } return toward('body', near(path[Math.min(4, path.length - 1)])); },
    stars: r => r.s === 0 ? use('body') ?? next('body', 'Observatory', 'telescope') : (room(r.d.to) ? toward('soul', R.ROOMS[r.d.to].f.map(i => R.sq(G.T[R.find(G, r.d.to)], i))) : explore()),
    book: r => r.s === 0 ? use('soul') ?? next('soul', 'Chapel', 'altar') : act('body', 'use', { arg: r.d.want }) ?? next('body', 'Library', 'shelf'),
    dinner: () => { const s = room('Dining room'); if (!s) return explore(); const w = R.walk(G, G.ghost).dist, far = s.slice().sort((a, b) => (w[R.k(b)] ?? 0) - (w[R.k(a)] ?? 0)); if (toward('body', [far[0]]) || toward('soul', [far[0], far[1]])) return true; if (!G.lure && (w[R.k(G.body)] ?? 99) < 9 && G.blobs >= 3) return noisy(R.sq(G.T[R.find(G, 'Dining room')], 3)); return false; },
    lights: r => use('body') ?? inn('body', r.d.rooms.find(n => !r.d.lit.includes(n))),
    whispers: r => { const s = r.d.at.filter(p => R.tileAt(G, p)); return s.length ? toward('soul', s) : explore(); },
    halls: r => use('body') ?? toward('body', r.d.at.filter((p, i) => !r.d.lit[i] && R.tileAt(G, p))) ?? 0 ? true : r.d.at.some((p, i) => !r.d.lit[i] && R.tileAt(G, p) && !R.same(p, G.ghost)) ? false : explore(),
    bells: r => { const [x, y] = r.s ? [r.d.b, r.d.a] : [r.d.a, r.d.b]; if (!room(x) || !room(y)) return explore(); const p = r.d.at[x], q = r.d.at[y]; if (R.same(G.body, p) && R.same(G.soul, q)) return G.actions >= (r.d.rung ? 1 : 2) ? act(r.d.rung === 'body' ? 'soul' : 'body', 'use') : false; return toward('body', [p]) || toward('soul', [q]); },
    procession: r => (r.s === 2 ? (room(r.d.room) ? lead(room(r.d.room), null, z => r.d.at.some(y => R.same(y, z)) || !!R.roomOf(G, z)) : explore()) : R.tileAt(G, r.d.at[r.s]) ? lead([r.d.at[r.s]]) : explore()),
    penta: r => { const s = room('Ritual room'); if (!s) return explore(); if (r.s) return lead([s.find(p => p[0] % 3 === 1 && p[1] % 3 === 1)]); return use('body') ?? toward('body', R.CORNERS.filter(n => !r.d.lit.includes(n)).map(n => R.sq(G.T[R.find(G, 'Ritual room')], n))); },
    beast: r => (!room('Basement') ? explore() : use('body') ?? toward('body', R.rings(G).filter((p, i) => !r.d.burnt.includes(i)))),
    golem: r => { const g = G.golem; if (G.hold.body === 'clay') return !R.tileAt(G, g.at) ? explore() : use('body') ?? toward('body', [1, -1].map(n => g.loop[(g.i + n + g.loop.length) % g.loop.length]).filter(p => R.tileAt(G, p))); const p = G.items.clay; return !R.tileAt(G, p) ? explore() : R.same(G.body, p) ? act('body', 'pick', { id: 'clay' }) : toward('body', [p]); },
    rot: r => { const h = G.rot.heart; if (!R.tileAt(G, h)) return explore(); return use('body') ?? toward('body', [0, 1, 2, 3, 4, 5, 6, 7, 8].map(n => R.sq(R.tileAt(G, h), n)).filter(p => R.isOpen(G, p) && Math.max(Math.abs(p[0] - h[0]), Math.abs(p[1] - h[1])) <= 1)); },
    trap: r => { const c = R.sq(G.T[R.find(G, 'Crypt')], 4), e = R.EX[G.T[R.find(G, 'Crypt')].ex[0]], door = [c[0] + e[2], c[1] + e[3]]; if (r.s === 1 && G.matches >= 3) { if (!R.same(G.body, door)) return toward('body', [door]); return toward('soul', [G.body]) || use('body'); } if (G.matches < 3) return fetch(); return lead(crypt(), door); },
    trips: r => { const h = G.hold.body, C = R.tomb(G), c = R.sq(C, 4); if (r.d.laid.length === 2) return toward('soul', [G.body]) || toward('body', [G.soul].filter(p => R.isOpen(G, p) && !R.isFurn(G, p))); if (h) return use('body') ?? toward('body', [0, 1, 2, 3, 4, 5, 6, 7, 8].map(n => R.sq(C, n)).filter(p => !R.isFurn(G, p))); const id = r.d.laid.includes('bones') ? 'flame' : 'bones', p = G.items[id]; if (!R.tileAt(G, p)) return explore(); return R.same(G.body, p) ? act('body', 'pick', { id }) : toward('body', [p]); },
  };
  // how likely the ghost is to catch someone if the turn ended now
  const risk = g => { if (g.turn === 1) return 0; let v = 0; const die = R.LEVELS[g.level].die; for (const n of die) { const t = R.target(g, n), from = g.summon ? g.summon.at : g.ghost; if (t.path.slice(0, n).concat([from]).some(p => R.same(p, g.body) || R.same(p, g.soul))) v += 1 / die.length; } const t = R.target(g); return v + (t.why === 'body' ? Math.max(0, 9 - t.d) / 100 : 0); };
  const flee = () => { if (!how.flee || risk(G) === 0) return; let best = [risk(G), null]; const tries = [];
    for (const s of Object.keys(R.walk(G, G.body, G.actions).dist)) tries.push([{ c: 'move', who: 'body', to: R.unk(s) }]);
    if (G.matches >= 2 && !G.fire) for (const s of R.throwable(G)) tries.push([{ c: 'do', who: 'body', a: 'throw', at: R.unk(s) }]);
    if (R.roomAtDoor(G, G.body)?.n !== 'Crypt' && R.roomAtDoor(G, G.body)) tries.push([{ c: 'do', who: 'body', a: 'exorcise' }]); if (G.blobs >= R.PULL) tries.push([{ c: 'do', who: 'soul', a: 'pull' }]);
    for (const t of tries) { let g = G; for (const c of t) { const x = R.run(g, c); g = x.no ? null : x.G; if (!g) break; } if (g && g.nerve === G.nerve) { const v = risk(g); if (v < best[0] - .001) best = [v, t]; } }
    if (best[1]) best[1].forEach(go); const w = R.walk(G, G.ghost).dist; if ((w[R.k(G.soul)] ?? 99) < 8 && G.actions) { const v = Object.entries(R.drift(G, G.soul).dist).filter(([s, d]) => d <= G.actions && !R.isOpen(G, R.unk(s))).sort((a, b) => a[1] - b[1])[0]; if (v) go({ c: 'move', who: 'soul', to: R.unk(v[0]) }); } };
  while (!G.over && G.turn < n0) {
    let moved = true, guard = 0; const keep = how.flee && G.turn > 1 && (R.walk(G, G.ghost).dist[R.k(G.body)] ?? 99) < 12 ? how.flee : 0;
    while (!G.over && moved && G.actions > keep && guard++ < 40) { moved = false; if (G.matches >= R.HOLD || G.hold.body) shop = false; if (shop) { moved = !!fetch(); if (moved) continue; } for (const r of (l => { const n = Math.floor(G.turn / 12) % l.length; return how.flee ? [l[n]] : l; })(R.live(G))) { const x = todo[r.id](r); if (x) { moved = true; break; } } }
    // stuck behind the ghost or out of things to do: wander off, and pick up matches if there are any
    if (!G.over && G.actions === R.ACTIONS && hush !== G.turn && !R.live(G).some(r => (r.id === 'dinner' || r.id === 'seance') && r.s)) { idle++; if (G.matches >= 3 || !toward('body', [R.sq(G.T[R.find(G, 'Kitchen')], 4)].filter(p => R.tileAt(G, p)))) { const w = R.walk(G, G.body, 7).dist, a = Object.keys(w); toward('body', [R.unk(a[(G.turn * 7919 + idle) % a.length])]); } }
    if (G.over) break; if (!(hush === G.turn || G.rituals.some(r => r.id === 'dinner' && r.s === 1 && !r.done) || (G.last && G.last.id === 'trap' && G.last.s >= 0))) flee(); if (!go({ c: 'end' })) break;
  }
  return { G, log, cmds, first };
}
module.exports = play;
// a game the bot wins without help, for tests/play.py
if (require.main === module && process.argv[2] === 'tape') { for (let s = 0; ; s++) { const x = play({ seed: s, level: 'gentle', rituals: ['letters', 'whispers', 'book'], last: 'trips' }, { flee: 3, max: 60 }); if (x.G.over === 'won') { x.first.host = 'body'; console.log(JSON.stringify({ start: x.first, cmds: x.cmds })); process.exit(0); } if (s > 400) process.exit(1); } }
if (require.main === module) {
  let bad = 0; const ids = Object.keys(R.RITUALS).filter(i => !process.argv[2] || i === process.argv[2]);
  for (const last of Object.keys(R.LAST)) for (const id of ids) { let won = 0, turns = 0, n = 20, sample = ''; for (let s = 0; s < n; s++) { const o = { seed: s * 7 + 1, rituals: [id], last }; let { G, log } = play(o, { tame: 1, max: 60 }); if (G.over !== 'won') ({ G, log } = play(o, { tame: 1, flee: 3, max: 120 })); if (G.over === 'won') { won++; turns += G.turn; } else sample = `seed ${s * 7 + 1} step ${(G.last || G.rituals[0]).s} ` + log.slice(-2).join(' | '); } if (won < n) bad++; console.log(won === n ? 'ok  ' : 'FAIL', id, '+', last, won + '/' + n, (turns / won).toFixed(1), 'turns', sample); }
  if (!process.argv[2]) for (const level of Object.keys(R.LEVELS)) { const t = [], c = []; for (let s = 0; s < 60; s++) { const { G } = play({ seed: s + 9000, level }, { tame: 1, max: 60 }); if (G.over === 'won') { t.push(G.turn); c.push(G.caught); } } const m = a => a.sort((x, y) => x - y)[a.length >> 1]; console.log(level, 'ignoring the ghost: finished', t.length + '/60', 'typically', m(t), 'turns, caught', m(c), 'times, nerve', R.LEVELS[level].nerve); }
  process.exit(bad ? 1 : 0);
}
