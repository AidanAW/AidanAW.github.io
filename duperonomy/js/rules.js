// Duperonomy rules. Pure functions: no Firebase, no screen. Runs in the browser and in Node for tests.
(function (root) {
  const RULES = { truthPoints: 3, foolPoints: 2, favPoints: 2, maxLine: 160, maxPlayers: 8, writeSecs: 120, voteSecs: 90, minOptions: 5 };

  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f’‘'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

  // How every line is shown, whoever wrote it, so punctuation habits give nothing away: capital first letter,
  // curly quotes, spaced dashes, and nothing at the end of a line except ! or ?.
  const ELIDED = /^(tis|twas|twill|twere|twixt|til|em|ere|er|e|im|is|ad|ave|as|at|ow|ome|orse|ouse|ot|neath|gainst|mongst|cause|bout|gin)\b/i;
  function tidyLine(s) {
    s = String(s || '').replace(/\s+/g, ' ').trim().slice(0, RULES.maxLine);
    s = s.replace(/[“”"]/g, '"').replace(/[‘’`]/g, "'").replace(/\s*(--+|—)\s*|\s+[-–]\s+/g, ' – ').trim();
    s = s.replace(/[\s.,;:–-]+$/, '').replace(/^[\s.,;:–-]+/, '');
    s = s.replace(/(^|[\s(])["']/g, (m, a, i, all) => a + (m.endsWith("'") && ELIDED.test(all.slice(i + m.length)) ? '’' : '‘')).replace(/["']/g, '’');
    s = s.replace(/\bthe lord\b/gi, m => m[0] + 'he LORD');
    return s.replace(/^([^A-Za-zÀ-ÿ]*)([a-zà-ÿ])/, (m, a, b) => a + b.toUpperCase());
  }
  const tidy = two => two.map(tidyLine);

  function shuffle(arr, rand) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // Did this player know the verse? Compares letters, so small slips of memory or spelling still count as the real lines.
  function isTruth(two, poem) {
    const a = norm(two.join(' ')).replace(/ /g, ''), b = norm(poem.t).replace(/ /g, '');
    let row = new Array(b.length + 1).fill(0);
    for (const c of a) { const next = [0]; for (let j = 1; j <= b.length; j++) next[j] = c === b[j - 1] ? row[j - 1] + 1 : Math.max(row[j], next[j - 1]); row = next; }
    return row[b.length] / Math.max(a.length, b.length) >= 0.8;
  }

  // A game of three always gets exactly one serpent fake. Otherwise the serpent tops up to five verses, counting the real one.
  const houseCount = (nForged, nPlayers) => nPlayers === 3 ? 1 : Math.max(0, RULES.minOptions - 1 - nForged);

  // verses: [{id, lines: [text]}]. Returns the verses to vote on, and who wrote the real lines.
  function buildOptions(poem, verses, nPlayers, rand) {
    rand = rand || Math.random;
    const truthers = [], groups = [];
    for (const v of verses) {
      const lines = tidy(v.lines);
      if (!lines[0]) continue;
      if (isTruth(lines, poem)) { truthers.push(v.id); continue; }
      const g = groups.find(x => norm(x.lines.join(' ')) === norm(lines.join(' ')));
      if (g) g.authors.push(v.id); else groups.push({ lines, authors: [v.id] });
    }
    const options = [{ kind: 'truth', lines: tidy([poem.t]), authors: [] }];
    groups.forEach(g => options.push({ kind: 'forged', lines: g.lines, authors: g.authors }));
    shuffle(poem.f, rand).slice(0, houseCount(groups.length, nPlayers)).forEach(f => options.push({ kind: 'house', lines: tidy([f]), authors: [] }));
    return { options: shuffle(options, rand).map((o, i) => Object.assign(o, { oid: 'o' + i })), truthers };
  }

  // guesses and favs: {playerId: oid}. truthers wrote the real lines: they score at once and don't guess, but still pick a favourite.
  // idle: players who handed nothing in. Only used for the ignoble prizes.
  function scoreRound(options, guesses, favs, truthers, idle) {
    const by = {}, row = {}, deltas = {}, stats = {};
    const rows = options.map(o => { by[o.oid] = o; return row[o.oid] = { oid: o.oid, voters: [], fans: [], points: {}, writers: o.kind === 'truth' ? truthers.slice() : [] }; });
    const pay = (oid, id, n) => { deltas[id] = (deltas[id] || 0) + n; row[oid].points[id] = (row[oid].points[id] || 0) + n; };
    const st = (id, k) => { stats[id] = stats[id] || { fooled: 0, found: 0, fans: 0, duped: 0, bitten: 0, ignored: 0, idle: 0 }; stats[id][k]++; };
    const real = options.find(o => o.kind === 'truth').oid;
    truthers.forEach(id => pay(real, id, RULES.truthPoints));
    for (const id of Object.keys(guesses)) {
      const o = by[guesses[id]];
      if (!o || truthers.includes(id) || o.authors.includes(id)) continue;
      row[o.oid].voters.push(id);
      if (o.kind === 'truth') { pay(o.oid, id, RULES.truthPoints); st(id, 'found'); }
      else {
        st(id, 'duped'); if (o.kind === 'house') st(id, 'bitten');
        o.authors.forEach(a => { pay(o.oid, a, RULES.foolPoints); st(a, 'fooled'); });
      }
    }
    for (const id of Object.keys(favs)) {
      const o = by[favs[id]];
      if (!o || o.authors.includes(id)) continue;
      row[o.oid].fans.push(id);
      o.authors.forEach(a => { pay(o.oid, a, RULES.favPoints); st(a, 'fans'); });
    }
    options.forEach(o => { if (!row[o.oid].voters.length && !row[o.oid].fans.length) o.authors.forEach(a => st(a, 'ignored')); });
    (idle || []).forEach(id => st(id, 'idle'));
    return { deltas, rows, stats };
  }

  const addUp = (a, b) => { const o = Object.assign({}, a || {}); for (const k in b || {}) o[k] = (o[k] || 0) + b[k]; return o; };
  function addStats(a, b) { const o = Object.assign({}, a || {}); for (const id in b || {}) o[id] = addUp(o[id], b[id]); return o; }

  // Picks a game's verses: never-played ones first, then those played longest ago.
  function pickVerses(verses, played, n, rand) {
    const fresh = shuffle(verses.filter(p => !played[p.id]), rand || Math.random), old = verses.filter(p => played[p.id]).sort((a, b) => played[a.id] - played[b.id]);
    return shuffle(fresh.concat(old).slice(0, n).map(p => p.id), rand || Math.random);
  }

  // Words that aren't in the dictionary. Numbers and one-letter words are fine.
  function oddWords(text, dict) {
    if (!dict) return [];
    const out = [];
    for (let w of String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").split(/[^a-z0-9']+/)) {
      w = w.replace(/^'+|'+$/g, '').replace(/'s$/, '');
      if (w.length < 2 || /\d/.test(w) || dict.has(w) || dict.has(w.replace(/'/g, '')) || dict.has(w.replace(/'d$/, 'ed')) || dict.has(w.replace(/in$/, 'ing'))) continue;
      if (!out.includes(w)) out.push(w);
    }
    return out;
  }

  // The player-written verse with the most favourite votes so far this game. The earlier one keeps it on a tie.
  function bestLoved(G, rows) {
    let top = G.best || null;
    for (const o of G.options) { const n = rows.find(r => r.oid === o.oid).fans.length; if (o.authors.length && n > (top ? top.n : 0)) top = { id: G.poemId, lines: o.lines, authors: o.authors, n }; }
    return top;
  }

  // Who has most of one statistic: first, second and third place, with ties sharing a place. Zeros don't count.
  function ranking(stats, k) {
    const all = Object.keys(stats || {}).map(id => ({ id, n: stats[id][k] || 0 })).filter(x => x.n > 0).sort((a, b) => b.n - a.n);
    return all.map(x => Object.assign(x, { place: 1 + all.filter(y => y.n > x.n).length })).filter(x => x.place <= 3);
  }

  // One round's verses, for a bank of human-written fakes. No names.
  function roundRecord(gid, round, poem, G, nPlayers) {
    return { gid, round, poemId: poem.id, at: Date.now(), players: nPlayers, knewIt: (G.truthers || []).length,
      verses: G.options.map(o => { const r = G.results.rows.find(x => x.oid === o.oid); return { kind: o.kind, lines: o.lines.join(' / '), guessed: r.voters.length, favourite: r.fans.length }; }) };
  }

  const api = { RULES, norm, tidy, tidyLine, shuffle, isTruth, houseCount, buildOptions, scoreRound, bestLoved, addUp, addStats, pickVerses, oddWords, ranking, roundRecord };
  root.Worse = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
