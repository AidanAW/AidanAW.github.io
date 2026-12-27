// Checks this game's Firebase permissions, borrowing the checker from Body and Soul's test. Run: node tests/permissions.js
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../../body-and-soul/tests/permissions.js'), 'utf8').split('\n'), head = src.slice(0, src.findIndex(l => l.startsWith('for (const g of'))).join('\n');
new Function('require', '__dirname', 'process', head + `
const A = { name: 'Al' }, room = { meta: { made: 1 }, players: { a: A }, game: { rev: 3, json: '{}' } }, db = { squares: { rooms: { BCDF: room } } }, none = { squares: {} };
const W = (d, w, u, v) => can('.write', d, 'squares/' + w, u, v), R = 'rooms/BCDF/';
is('make a room', W(none, R + 'meta', 'a', { made: 1 }), true); is('bad code', W(none, 'rooms/bc/meta', 'a', { made: 1 }), false); is('not over a room', W(db, R + 'meta', 'b', { made: 2 }), false);
is('join', W(db, R + 'players/b', 'b', { name: 'Bea' }), true); is('not as someone else', W(db, R + 'players/a', 'b', { name: 'Bea' }), false); is('go offline', W(db, R + 'players/a/online', 'a', false), true);
is('place', W(db, R + 'players/a', 'a', { name: 'Al', gid: 'g', put: 'abc' }), true); is('finish', W(db, R + 'players/a', 'a', { name: 'Al', gid: 'g', put: 'abc', own: 'dE', done: true }), true); is('too many', W(db, R + 'players/a', 'a', { name: 'Al', put: 'a'.repeat(26) }), false);
is('call', W(db, R + 'game', 'a', { rev: 4, json: '{}' }), true); is('stale call', W(db, R + 'game', 'a', { rev: 3, json: '{}' }), false); is('stranger', W(db, R + 'game', 'z', { rev: 4, json: '{}' }), false);
is('first game', W({ squares: { rooms: { BCDF: { players: { a: A } } } } }, R + 'game', 'a', { rev: 1, json: '{}' }), true); is('read', can('.read', db, 'squares/rooms/BCDF', 'b'), true); is('not all rooms', can('.read', db, 'squares/rooms', 'b'), false);
is('note', W(none, 'notes/n1', 'a', { text: 'hi' }), true); is('long note', W(none, 'notes/n1', 'a', { text: 'x'.repeat(1001) }), false);
console.log(n - bad, 'of', n, 'passed'); process.exit(bad ? 1 : 0);`)(require, path.join(__dirname, '../../body-and-soul/tests'), process);
