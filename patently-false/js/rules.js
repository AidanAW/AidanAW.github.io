// Patently False: the rules, with no screens or network. Used by app.js, bots.js and the tests.
(function () {
const WINDOWS = [100, 50, 30, 20, 10, 5, 3, 2, 1], STAKES = 5, MIN = 2, MAX = 8, FIRST = 1790, LAST = 2026;

// A claim is { w, s, by }: w is an index into WINDOWS, s the stake. The lowest stake you can offer at window w, or 0 if none.
// Same window: raise the stake. Narrower window: the stake can drop by 1 at most, however far you narrow.
function minStake(cur, w) {
  if (!cur) return 1;
  if (w < cur.w) return 0;
  const s = w === cur.w ? cur.s + 1 : Math.max(1, cur.s - 1);
  return s <= STAKES ? s : 0;
}
const legal = (cur, w, s) => w >= 0 && w < WINDOWS.length && s >= 1 && s <= STAKES && minStake(cur, w) > 0 && s >= minStake(cur, w);
const canOutbid = cur => WINDOWS.some((_, w) => minStake(cur, w) > 0);

// The next person round the table after `id` who is still here
function after(order, id, here) {
  const i = order.indexOf(id);
  for (let k = 1; k <= order.length; k++) { const x = order[(i + k) % order.length]; if (here(x)) return x; }
  return null;
}

const inside = (start, w, year) => year >= start && year <= start + WINDOWS[w] - 1;       // both end years count
// What everyone gains or loses. Each doubter plays for the full stake against the claimant.
function settle(claim, doubters, upheld) {
  const d = { [claim.by]: 0 };
  for (const id of doubters) { d[id] = upheld ? -claim.s : claim.s; d[claim.by] -= d[id]; }
  return d;
}

// Pick n cards: half famous and half absurd, never-played first, then the longest ago.
function deal(cards, n, played, rnd) {
  rnd = rnd || Math.random;
  const pile = k => cards.filter(c => c.k === k).map(c => [played[c.n] || 0, rnd(), c.n]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
  const f = pile('f'), a = pile('a'), out = [];
  while (out.length < n && (f.length || a.length)) { const two = rnd() < 0.5 ? [f, a] : [a, f]; for (const p of two) if (p.length) out.push(p.shift()); }
  return out.slice(0, n);
}

const Rules = { WINDOWS, STAKES, MIN, MAX, FIRST, LAST, minStake, legal, canOutbid, after, inside, settle, deal };
if (typeof module !== 'undefined') module.exports = Rules; else window.Patent = Rules;
})();
