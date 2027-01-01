// Checks this game's Firebase permissions, borrowing the checker from Body and Soul's test. Run: node tests/permissions.js
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../../body-and-soul/tests/permissions.js'), 'utf8').split('\n'), head = src.slice(0, src.findIndex(l => l.startsWith('for (const g of'))).join('\n');
new Function('require', '__dirname', 'process', head + `
const A = { name: 'Al' }, room = { meta: { made: 1 }, players: { a: A }, game: { rev: 3, json: '{}' } }, db = { patently: { rooms: { BCDF: room } } }, none = { patently: {} };
const W = (d, w, u, v) => can('.write', d, 'patently/' + w, u, v), R = 'rooms/BCDF/';
is('make a room', W(none, R + 'meta', 'a', { made: 1 }), true); is('bad code', W(none, 'rooms/bc/meta', 'a', { made: 1 }), false); is('not over a room', W(db, R + 'meta', 'b', { made: 2 }), false);
is('join', W(db, R + 'players/b', 'b', { name: 'Bea' }), true); is('not as someone else', W(db, R + 'players/a', 'b', { name: 'Bea' }), false); is('go offline', W(db, R + 'players/a/online', 'a', false), true);
is('doubt', W(db, R + 'players/a', 'a', { name: 'Al', key: 'gabc.3', doubt: true }), true); is('claim', W(db, R + 'game', 'a', { rev: 4, json: '{}' }), true); is('stale claim', W(db, R + 'game', 'a', { rev: 3, json: '{}' }), false); is('stranger', W(db, R + 'game', 'z', { rev: 4, json: '{}' }), false);
is('read', can('.read', db, 'patently/rooms/BCDF', 'b'), true); is('not all rooms', can('.read', db, 'patently/rooms', 'b'), false); is('read played', can('.read', db, 'patently/played', 'b'), true);
is('mark played', W(none, 'played/123A', 'a', 5), true); is('log', W(none, 'log/r1', 'a', { at: 1, json: '{}' }), true); is('note', W(none, 'notes/n1', 'a', { text: 'hi' }), true); is('long note', W(none, 'notes/n1', 'a', { text: 'x'.repeat(1001) }), false);
console.log(n - bad, 'of', n, 'passed'); process.exit(bad ? 1 : 0);`)(require, path.join(__dirname, '../../body-and-soul/tests'), process);
