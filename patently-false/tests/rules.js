// Run: node tests/rules.js
const R = require('../js/rules.js'); let n = 0, bad = 0;
const is = (what, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('FAIL', what, got, want); } };
const c = (w, s) => ({ w: R.WINDOWS.indexOf(w), s }), low = (cur, w) => R.minStake(cur, R.WINDOWS.indexOf(w));
is('first claim', low(null, 100), 1); is('same window: raise', low(c(30, 3), 30), 4); is('same window at 5', low(c(30, 5), 30), 0); is('no wider', low(c(30, 3), 50), 0);
is('narrow by one step: drop 1', low(c(30, 4), 20), 3); is('narrow right down: still only 1', low(c(100, 5), 1), 4); is('never below 1', low(c(100, 1), 50), 1);
is('can beat', R.canOutbid(c(1, 4)), true); is('can\'t beat 1 year at 5', R.canOutbid(c(1, 5)), false); is('legal', [R.legal(c(30, 4), 3, 3), R.legal(c(30, 4), 3, 2), R.legal(c(30, 4), 3, 6)], [true, false, false]);
is('both ends count', [1881, 1900, 1880, 1901].map(y => R.inside(1881, 3, y)), [true, true, false, false]); is('exact year', [1899, 1900, 1901].map(y => R.inside(1900, 8, y)), [false, true, false]);
is('wrong', R.settle({ s: 4, by: 'h' }, ['m', 'y'], false), { h: -8, m: 4, y: 4 }); is('right', R.settle({ s: 4, by: 'h' }, ['m', 'y'], true), { h: 8, m: -4, y: -4 });
is('round the table', ['a', 'c'].map(x => R.after(['a', 'b', 'c'], x, y => y !== 'b')), ['c', 'a']);
const longest = (cur, memo = {}) => { const k = cur ? cur.w + '/' + cur.s : ''; if (k in memo) return memo[k]; let b = 0; R.WINDOWS.forEach((_, w) => { for (let s = R.minStake(cur, w) || 9; s <= 5; s++) b = Math.max(b, 1 + longest({ w, s }, memo)); }); return memo[k] = b; };
is('longest auction', longest(null), 21);
global.window = {}; require('../js/deck.js'); const D = JSON.parse(Buffer.from(window.PATENTS, 'base64').toString()), k = id => D.deck.find(x => x.n === id).k;
for (let i = 0; i < 300; i++) { const d = R.deal(D.deck, 12, {}); if (new Set(d).size !== 12 || d.filter(x => k(x) === 'f').length !== 6) is('even mix', d, 6); } is('no repeats in a full deal', new Set(R.deal(D.deck, 99, {})).size, D.deck.length);
const seen = {}; R.deal(D.deck, 12, {}).forEach((x, i) => { seen[x] = 1000 + i; }); is('fresh cards first', R.deal(D.deck, 30, seen).some(x => seen[x]), false);
is('every card says what it does', D.deck.filter(x => !x.d || x.d.length < 50 || x.d.length > 160).map(x => x.n), []);
is('lines never give a year, number or stock phrase', D.deck.filter(x => /\d|be it known|letters patent/i.test(x.q + x.d)).length, 0);
console.log(n - bad, 'of', n, 'passed'); process.exit(bad ? 1 : 0);
