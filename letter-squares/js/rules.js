// 25 Letter Squares rules. Pure functions: no Firebase, no screen. Runs in the browser and in Node for tests.
(function (root) {
  const SIZE = 5, CELLS = 25, POINTS = { 3: 9, 4: 16, 5: 25 }, MIN = 2, MAX = 8;

  // How the 25 letters are shared out. With own letters on, everyone calls the same number and the
  // remainder is chosen privately: 24 + 1 for most groups, 21 + 4 for seven, 25 + 0 for five.
  function split(n, own) {
    const each = Math.floor(CELLS / n), called = own ? each * n : CELLS;
    return { each, called, own: CELLS - called, extra: called - each * n };
  }

  // Best score for one line. Either its best single word, or two 3-letter words sharing the middle letter.
  // A word inside a longer one never adds anything.
  function scoreLine(s, dict) {
    s = s.toLowerCase();
    const at = (i, n) => dict.has(s.slice(i, i + n)) ? { at: i, len: n, word: s.slice(i, i + n).toUpperCase() } : null;
    const five = at(0, 5);
    if (five) return { points: 25, words: [five] };
    const a = at(0, 3), c = at(2, 3);
    if (a && c) return { points: 18, words: [a, c] };
    const four = at(0, 4) || at(1, 4);
    if (four) return { points: 16, words: [four] };
    const three = a || at(1, 3) || c;
    return three ? { points: 9, words: [three] } : { points: 0, words: [] };
  }
  const lineCells = i => Array.from({ length: SIZE }, (_, k) => i < SIZE ? i * SIZE + k : k * SIZE + i - SIZE);   // 0-4 rows, 5-9 columns
  function scoreGrid(grid, dict) {
    const lines = Array.from({ length: 10 }, (_, i) => scoreLine(lineCells(i).map(c => grid[c] || ' ').join(''), dict));
    return { lines, total: lines.reduce((t, l) => t + l.points, 0) };
  }

  // Saved as short strings, one letter a-y per square. put: where each called letter went, in order. own: square then letter ("cE").
  const code = c => String.fromCharCode(97 + c), cell = ch => ch.charCodeAt(0) - 97;
  function gridOf(letters, put, own) {
    const g = Array(CELLS).fill('');
    [...(put || '')].forEach((ch, i) => { g[cell(ch)] = letters[i] || ''; });
    for (let i = 0; i + 1 < (own || '').length; i += 2) g[cell(own[i])] = own[i + 1];
    return g;
  }

  // Whose turn it is to call: strict rotation, skipping anyone who has gone.
  function callerOf(order, turn, here) {
    for (let k = 0; k < order.length; k++) { const id = order[(turn + k) % order.length]; if (here(id)) return id; }
    return null;
  }

  const api = { SIZE, CELLS, POINTS, MIN, MAX, split, scoreLine, scoreGrid, lineCells, code, cell, gridOf, callerOf };
  root.Squares = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
