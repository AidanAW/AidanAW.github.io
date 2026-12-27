// Run: node tests/rules.js
global.window = {}; require('../js/words.js'); const Q = require('../js/rules.js');
const dict = new Set(window.SQUARE_WORDS.split(' ')); let n = 0, bad = 0;
const is = (what, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('FAIL', what, got, want); } };
const L = s => { const r = Q.scoreLine(s, dict); return [r.points, r.words.map(w => w.word).join('+')]; };
is('five', L('STONE'), [25, 'STONE']); is('two threes beat a four', L('SPANY'), [18, 'SPA+ANY']);
is('four at the start', L('YOWLX'), [16, 'YOWL']); is('four at the end', L('XYOWL'), [16, 'YOWL']);
is('three in the middle', L('XCATX'), [9, 'CAT']); is('three first', L('CATXX'), [9, 'CAT']); is('three last', L('XXCAT'), [9, 'CAT']);
is('nothing', L('XQXZX'), [0, '']); is('a gap breaks a word', L('CA TX'), [0, '']);
// against a plain search: any set of words overlapping by at most one letter
const slow = s => { s = s.toLowerCase(); const ws = []; for (let i = 0; i < 5; i++) for (let l = 3; i + l <= 5; l++) if (dict.has(s.slice(i, i + l))) ws.push([i, l]);
  let best = 0; for (let m = 0; m < 1 << ws.length; m++) { const p = ws.filter((_, i) => m >> i & 1); if (p.every((a, i) => p.slice(i + 1).every(b => Math.min(a[0] + a[1], b[0] + b[1]) - Math.max(a[0], b[0]) <= 1))) best = Math.max(best, p.reduce((t, w) => t + w[1] ** 2, 0)); } return best; };
let diff = 0; const ABC = 'eeeaaaiioousstttrrnnlldpmbcghykw'; for (let i = 0; i < 60000; i++) { const s = Array.from({ length: 5 }, () => ABC[Math.random() * ABC.length | 0]).join(''); if (Q.scoreLine(s, dict).points !== slow(s)) diff++; }
is('60,000 random lines match a plain search', diff, 0);
const sp = (k, own) => { const s = Q.split(k, own); return [s.each, s.called, s.own, s.extra]; };
is('2', sp(2, true), [12, 24, 1, 0]); is('3', sp(3, true), [8, 24, 1, 0]); is('4', sp(4, true), [6, 24, 1, 0]); is('5', sp(5, true), [5, 25, 0, 0]); is('6', sp(6, true), [4, 24, 1, 0]);
is('7 choose four each', sp(7, true), [3, 21, 4, 0]); is('8', sp(8, true), [3, 24, 1, 0]); is('7 all called', sp(7, false), [3, 25, 0, 4]);
is('grid', Q.gridOf('AB', 'ca', 'bZ').slice(0, 4), ['B', 'Z', 'A', '']);
const sq = Q.scoreGrid([...'HEARTEMBERABUSERESINTREND'], dict); is('perfect square', sq.total, 250);
is('cells', [Q.lineCells(1), Q.lineCells(6)], [[5, 6, 7, 8, 9], [1, 6, 11, 16, 21]]);
is('caller', [0, 1, 2, 3].map(t => Q.callerOf(['a', 'b', 'c'], t, () => true)).join(''), 'abca'); is('caller skips', Q.callerOf(['a', 'b', 'c'], 1, x => x !== 'b'), 'c'); is('nobody', Q.callerOf(['a'], 0, () => false), null);
console.log(n - bad, 'of', n, 'passed'); process.exit(bad ? 1 : 0);
