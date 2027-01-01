// Two simple opponents for practice. Each has a hazy idea of the date and some idea of how hazy it is.
(function () {
const R = window.Patent;
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
const erf = x => { const t = 1 / (1 + 0.3275911 * x); return 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); };
const chance = (w, sd) => erf(R.WINDOWS[w] / 2 / (sd * Math.SQRT2));        // of a window that wide holding the date, for someone this sure
const trust = w => Math.min(0.9, 0.2 + 0.75 * chance(w, 22));               // how far to believe somebody else's claim

const mind = year => { const sd = [9, 16, 26, 40][Math.random() * 4 | 0]; return { sd, guess: year + gauss() * sd }; };
// Returns a claim { w, s }, or null to say "Prove it"
function turn(m, cur) {
  let best = null;
  R.WINDOWS.forEach((_, w) => { const low = R.minStake(cur, w); for (let s = low || 99; s <= Math.min(R.STAKES, low + 1); s++) {
    const v = s * (2 * chance(w, m.sd) - 1) * 0.6 + gauss() * 0.4; if (!best || v > best.v) best = { v, w, s }; } });
  if (cur && (!best || cur.s * (1 - 2 * trust(cur.w)) + gauss() * 0.4 >= best.v)) return null;
  return { w: best.w, s: best.s };
}
const doubt = (m, cur) => trust(cur.w) + gauss() * 0.15 < 0.5;
const place = (m, w) => Math.max(R.FIRST, Math.min(R.LAST - R.WINDOWS[w] + 1, Math.round(m.guess - (R.WINDOWS[w] - 1) / 2)));
window.Bots = { mind, turn, doubt, place };
})();
