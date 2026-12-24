// Beginner tips. Works out one short tip for the moment you're in. No screen code.
// tip(P, me, ui) -> { tone: 'good'|'warn'|'', text, show: [squares] }
//   ui: { them, kind, move, stack, waiting, komi }   move = the move being previewed, stack = the square picked up
(function (root) {
const T = root.Tak || require('./engine.js');
const memo = new Map();
function threats(P, c) {
  const k = P.ply + P.turn + c + P.cells.map(x => x.s + x.t).join() + P.left[c].f + ',' + P.left[c].c;
  if (!memo.has(k)) { if (memo.size > 60) memo.clear(); memo.set(k, T.roadsIn1(P, c, 1)); }
  return memo.get(k);
}
function squares(P, mv) {
  if (mv.kind === 'place') return [mv.at];
  const out = [mv.from]; let at = mv.from; mv.drops.forEach(() => { at = T.step(at, mv.dir, P.size); out.push(at); }); return out;
}
const WAITING = [
  'A road can run left to right or bottom to top, and it can bend. Diagonals don\'t connect.',
  'Look for squares where one stone would help your road and block theirs.',
  'Stones trapped under yours are useful: you can drop them as you move, or take them out of their road.',
  'Being one move from a road is called "Tak". Two such threats at once usually wins, because only one can be blocked.',
  'Your flats on top of stacks are your score if nobody finishes a road.',
  'A stack with your stone on top and several of your own underneath can lay a road quickly.',
  'The centre is worth having: stones there can help roads in both directions.',
];
function tip(P, me, ui) {
  const them = ui.them, foe = T.other(me), say = (text, tone, show) => ({ text, tone: tone || '', show: show || [] });
  if (ui.waiting) return say(WAITING[Math.floor(P.ply / 2) % WAITING.length]);
  if (ui.move) {
    let Q; try { Q = T.play(P, ui.move); } catch (e) { return say(e.message, 'warn'); }
    const mv = ui.move, over = T.withKomi(Q.over, ui.komi);
    if (over && over.how === 'road') return over.win === me ? say('This finishes your road and wins the game.', 'good', over.road) : say('Careful: this finishes ' + them + '\'s road, so they\'d win.', 'warn', over.road);
    if (over) return say('This ends the game on flats: White ' + over.w + ', Black ' + over.b + (over.komi ? ' with the bonus' : '') + '. ' + (over.win === me ? 'You\'d win.' : over.win ? them + ' would win.' : 'It would be a draw.'), over.win === me ? 'good' : 'warn');
    const danger = threats(Q, foe), had = threats(P, foe).length;
    if (danger.length) return say(had ? 'This doesn\'t stop ' + them + ', who could still finish a road next turn.' : 'Careful: after this, ' + them + ' could finish a road next turn.', 'warn', squares(Q, danger[0]));
    const next = threats(Q, me);
    if (had) return say('This stops ' + them + '\'s road' + (next.length ? ', and puts you one move from your own.' : '.'), 'good');
    if (next.length) return say('This is Tak: if ' + them + ' doesn\'t stop you, you can finish a road next turn.', 'good', squares(Q, next[0]));
    if (mv.kind === 'place') return say(P.ply < 2 ? 'This stone belongs to ' + them + '. Corners and edges far from your plans help them least.' : mv.t === 'S' ? 'A wall can\'t be covered, except by a capstone. It won\'t count towards your road or your score.' : mv.t === 'C' ? 'Nothing can cover your capstone, and it counts as road. You can\'t take it back into your hand, so pick a busy spot.' : 'A flat counts for roads and for score, but ' + them + ' can move on top of it.');
    if (mv.drops.length > 1) return say('The bottom stones are left first. Tap a square you\'ve passed to leave more there.');
    const land = P.cells[T.step(mv.from, mv.dir, P.size)];
    if (land.s && land.t === 'S') return say('Your capstone flattens this wall into an ordinary flat, then sits on top.');
    if (land.s && T.topOf(land) === foe) return say('This captures ' + them + '\'s stone. It stays underneath and stops counting for them.');
    return say(mv.drops[0] > 1 ? 'You can tap the next square in the same direction to keep going, leaving stones behind.' : 'Moving uses your whole turn, so check it beats placing a new stone.');
  }
  if (ui.stack != null) {
    const c = P.cells[ui.stack], k = c.s.length;
    if (k === 1) return say(c.t === 'S' ? 'Walls can move one square, but only onto empty squares or flats.' : c.t === 'C' ? 'Your capstone can move one square. If that square has a wall, it flattens it.' : 'This can move one square in a straight line, onto an empty square or any flat.');
    return say('Your stone is on top, so you control this stack. Choose how many to carry, then tap a marked square.');
  }
  if (P.ply < 2) return say('For your first turn you place one of ' + them + '\'s stones, not your own. Tap a square, somewhere unhelpful to them.');
  const win = threats(P, me);
  if (win.length) return say('You can finish a road this turn. Can you see it?', 'good', squares(P, win[0]));
  const lose = threats(P, foe);
  if (lose.length) return say('Tak! ' + them + ' is one move from a road. Block it with a wall, or capture part of the road.', 'warn', squares(P, lose[0]));
  if (ui.kind === 'S') return say('Walls block roads and can\'t be covered, but they don\'t count for your road or score. Use them when you need to.');
  if (ui.kind === 'C') return say('A capstone counts as road, can\'t be covered, and can flatten walls. It\'s your strongest piece.');
  if (P.left[me].f < P.size) return say('Stones are running low. The game ends when either player runs out, and then the most flats showing wins.');
  if (P.ply < 6) return say('Tap an empty square to place a stone, or tap one of your stones to move it. Join two opposite edges to win.');
  return say(WAITING[(P.ply + 3) % WAITING.length]);
}
root.TakTips = { tip, squares };
if (typeof module !== 'undefined') module.exports = root.TakTips;
})(typeof window !== 'undefined' ? window : globalThis);
