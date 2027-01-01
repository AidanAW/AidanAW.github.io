// Turns tools/deck-SPOILERS.json into js/deck.js, scrambled so nobody reads an answer by accident. Run: node tools/build_deck.js
const fs = require('fs'), path = require('path'), d = JSON.parse(fs.readFileSync(path.join(__dirname, 'deck-SPOILERS.json'), 'utf8'));
const ids = new Set(); for (const c of [...d.deck, ...d.practice]) { if (ids.has(c.n) || !c.t || !c.q || !(c.y >= 1790 && c.y <= 2026) || !/^[fa]$/.test(c.k)) throw Error('Bad card ' + JSON.stringify(c)); ids.add(c.n); }
fs.writeFileSync(path.join(__dirname, '../js/deck.js'), '// The patents, scrambled to avoid spoilers. Edit tools/deck-SPOILERS.json and rebuild.\nwindow.PATENTS = ' + JSON.stringify(Buffer.from(JSON.stringify(d)).toString('base64')) + ';\n');
console.log(d.deck.length, 'cards:', d.deck.filter(c => c.k === 'f').length, 'famous,', d.deck.filter(c => c.k === 'a').length, 'absurd;', d.practice.length, 'practice');
