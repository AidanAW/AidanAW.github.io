// Dead Drop's rules, with no screens or network, so they can be tested on their own. Works in the browser and in Node.
(function () {
// Six features, each true of exactly four suspects, and any two shared by exactly two.
const FEATURES = [
  { id: 'women', chip: 'Women', many: 'women' },
  { id: 'hat', chip: 'Hats', many: 'people in hats' },
  { id: 'smoke', chip: 'Smokers', many: 'smokers' },
  { id: 'glasses', chip: 'Glasses', many: 'people with glasses' },
  { id: 'grey', chip: 'Grey hair', many: 'people with grey hair' },
  { id: 'flower', chip: 'Red flower', many: 'people with a red flower' },
];
const SUSPECTS = [
  { id: 'jemmy', name: 'Jemmy', line: 'Perfectly polite to everyone he robs.', f: ['hat', 'smoke', 'glasses', 'flower'] },
  { id: 'hussar', name: 'Hussar', line: 'Takes offence before it’s given.', f: ['hat', 'grey'] },
  { id: 'quixote', name: 'Quixote', line: 'Can’t tell a short story, or a true one.', f: ['smoke', 'glasses', 'grey'] },
  { id: 'volt', name: 'Volt', line: 'Suspects the kettle is listening.', f: ['flower'] },
  { id: 'dowager', name: 'Dowager', line: 'Remembers every insult since 1911.', f: ['women', 'hat', 'smoke', 'grey', 'flower'] },
  { id: 'terrier', name: 'Terrier', line: 'Loyal to her dog. Open to offers otherwise.', f: ['women', 'hat', 'glasses'] },
  { id: 'roulette', name: 'Roulette', line: 'Losing? She doubles the bet.', f: ['women', 'smoke'] },
  { id: 'sparrow', name: 'Sparrow', line: 'Apologises before she lies to you.', f: ['women', 'glasses', 'grey', 'flower'] },
];
const IDS = SUSPECTS.map(s => s.id), by = id => SUSPECTS.find(s => s.id === id), feature = id => FEATURES.find(f => f.id === id);
const has = (id, f) => by(id).f.includes(f), group = f => IDS.filter(id => has(id, f));
const TEAMS = ['British', 'Soviet'];
function shuffle(a, rnd) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = (rnd || Math.random)() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }

// The square: seats 0-1 are British, 2-3 Soviet. Neighbours share a card, and all four hold the German.
function deal(uids, rnd) {
  const r = rnd || Math.random, s = shuffle(uids, r), [german, spyB, dbl1, spyS, dbl2] = shuffle(IDS, r);
  const D = { german, spies: [spyB, spyS], who: {} };
  [[0, spyB, dbl2], [0, spyB, dbl1], [1, spyS, dbl1], [1, spyS, dbl2]].forEach(([team, spy, dbl], i) => {
    const ally = [1, 0, 3, 2][i];
    D.who[s[i]] = { team, ally: s[ally], double: dbl, hand: shuffle([german, spy, dbl], r) };
  });
  return D;
}
// One phrase per team, taken from either partner, and one enemy who overhears it.
function radio(D, phrases, rnd) {
  const r = rnd || Math.random, out = [];
  for (const t of [0, 1]) {
    const mine = Object.keys(D.who).filter(u => D.who[u].team === t), foes = Object.keys(D.who).filter(u => D.who[u].team !== t), from = mine[r() * 2 | 0];
    out.push({ phrase: phrases[from], from, spy: foes[r() * 2 | 0] });
  }
  return out;
}

// A question is { k: 'f', x: feature } ("how many?", answered 0 to 3) or { k: 's', x: suspect } ("do you have them?", answered true or false).
const validQ = q => !!q && (q.k === 'f' ? !!feature(q.x) : q.k === 's' && IDS.includes(q.x));
const matching = (q, hand) => hand.filter(id => (q.k === 'f' ? has(id, q.x) : id === q.x));
const truth = (q, hand) => { const n = matching(q, hand).length; return q.k === 'f' ? n : n > 0; };
const options = q => (q.k === 'f' ? [0, 1, 2, 3] : [true, false]), validA = (q, a) => options(q).includes(a);
const say = a => (a === true ? 'Yes' : a === false ? 'No' : String(a));
const ask = q => (q.k === 'f' ? 'How many ' + feature(q.x).many + ' do you have?' : 'Do you have ' + by(q.x).name + '?');

/* The theory board. Lists every deal that fits what you know and what you've decided to believe.
   me: { hand }, others: [uid x3], ally: uid or null, foes: [uid], claims: { uid: { suspect: true | false } },
   answers: [{ q, a: { uid: answer } }], lies: { uid: index of the answer you think was their lie }
   Everyone is taken to have lied at most once. */
function worlds(T) {
  const rest = IDS.filter(i => !T.hand.includes(i)), out = [], memo = {};
  const fits = (u, hand) => {
    const key = u + hand.slice().sort().join();
    if (key in memo) return memo[key];
    const c = (T.claims || {})[u] || {};
    let ok = Object.keys(c).every(id => hand.includes(id) === c[id]), wrong = [];
    if (ok) (T.answers || []).forEach((x, i) => { if (u in x.a && truth(x.q, hand) !== x.a[u]) wrong.push(i); });
    const lie = (T.lies || {})[u];
    ok = ok && (lie == null ? wrong.length < 2 : wrong.length === 1 && wrong[0] === lie);
    return (memo[key] = ok);
  };
  const [p, q, r] = T.hand;
  for (const [g, s, d] of [[p, q, r], [p, r, q], [q, p, r], [q, r, p], [r, p, q], [r, q, p]])
    for (const ally of T.others) {
      if ((T.ally && T.ally !== ally) || (T.foes || []).includes(ally)) continue;
      for (const near of T.others) {
        if (near === ally) continue;
        const far = T.others.find(u => u !== ally && u !== near);
        for (const a of rest) {
          if (!fits(ally, [g, s, a])) continue;
          for (const b of rest) if (a !== b && fits(near, [g, d, b]) && fits(far, [g, a, b])) out.push({ g, s, d, ally });
        }
      }
    }
  return out;
}
// What the possible deals say about each of your cards: a list drawn from 'g' (German), 's' (your spy), 'd' (double agent)
function verdict(T) {
  const w = worlds(T), cards = {};
  T.hand.forEach(id => { cards[id] = ['g', 's', 'd'].filter(k => w.some(x => x[k] === id)); });
  const one = k => T.hand.find(id => cards[id].length === 1 && cards[id][0] === k) || null;
  return { possible: w.length, cards, burn: one('g'), home: one('s'), ally: T.others.filter(u => w.some(x => x.ally === u)) };
}

// Orders: { uid: { burn, home } }. Burning the German and rescuing your spy score. Two mistakes score for the enemy.
function score(D, orders) {
  const pts = [0, 0], lines = {};
  for (const u in D.who) {
    const w = D.who[u], o = orders[u], l = [], add = (t, why) => { pts[t]++; l.push({ t, why }); };
    if (o.burn === D.german) add(w.team, 'german'); else if (o.burn === D.spies[w.team]) add(1 - w.team, 'ownspy');
    if (o.home === D.spies[w.team]) add(w.team, 'spy'); else if (o.home === w.double) add(1 - w.team, 'double');
    lines[u] = l;
  }
  return { pts, lines };
}
const validOrders = (hand, o) => !!o && hand.includes(o.burn) && hand.includes(o.home) && o.burn !== o.home;

// Radio phrases: up to 3 real words and 20 characters, with nothing that names a suspect or player.
const TELLS = ['german', 'germans', 'british', 'soviet', 'soviets', 'spy', 'ally', 'enemy', 'burn', 'dog', 'headphones', 'moustache', 'beard', 'pipe', 'cigar', 'beret', 'feather', 'pearls', 'teacup', 'glasses', 'hat', 'flower', 'smoker'];
function checkPhrase(text, dict, names) {
  const t = String(text || '').trim().toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' '), words = t.split(' ');
  if (!t) return { error: 'Write a word or a short phrase.' };
  if (t.length > 20) return { error: 'Keep it to 20 characters.' };
  if (words.length > 3) return { error: 'Three words at most.' };
  if (/[^a-z' -]/.test(t)) return { error: 'Letters only, please.' };
  const banned = [...IDS, ...TELLS, ...(names || []).flatMap(n => String(n).toLowerCase().split(/\s+/))].filter(Boolean), hit = words.find(w => banned.includes(w) || banned.includes(w.replace(/'?s$/, '')));
  if (hit) return { error: '“' + hit + '” gives too much away.' };
  const odd = dict && dict.size ? words.find(w => !dict.has(w)) : null;
  return odd ? { error: '“' + odd + '” isn’t in the dictionary.' } : { ok: t };
}
const api = { FEATURES, SUSPECTS, IDS, TEAMS, by, feature, has, group, shuffle, deal, radio, validQ, matching, truth, options, validA, say, ask, worlds, verdict, score, validOrders, checkPhrase };
if (typeof module !== 'undefined') module.exports = api; else window.DeadDrop = api;
})();
