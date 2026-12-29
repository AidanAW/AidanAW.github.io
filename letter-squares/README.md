# 25 Letter Squares

A pen-and-paper word game for 2 to 8 phones. Take turns calling letters; everyone places each one in their own 5x5 grid; words across and down score the square of their length.

## Rules
- 3 letters 9, 4 letters 16, 5 letters 25. A word inside a longer one doesn't count. Two words in a line can share at most one letter, which only fits two 3-letter words (SPANY: SPA + ANY, 18).
- Leftover letters (host's choice in the lobby): everyone calls the same number and picks the remainder privately (24 + 1 for most groups, 21 + 4 for seven, none for five), or all 25 are called.
- The first caller moves on one player each game.
- Pencil marks: tap an empty square, then up to six letters, on the normal board (no separate mode). They're private: kept on that phone and never sent. A called letter is highlighted wherever it's pencilled. If a leftover square has exactly one mark, it's filled in as a first guess.
- Words aren't marked until the end.
- Other players' grids are hidden until the end, unless the host turns them on in the lobby. Even then, a letter you haven't placed yet stays hidden, so nobody can copy.

## Files
- `js/rules.js` scoring and sharing out letters, `js/app.js` rooms and screens
- `js/words.js` 19,406 words of 3 to 5 letters, from the npm package `word-list` plus some it leaves out (including swear words). To change it, edit `tools/build_words.js` and rerun it.

## Data
Under `squares/` in Firebase: `rooms` and `notes` (publicly readable). Rules are in `../firebase-rules.json`. No phone is in charge during play: turns are worked out from the data, and the rules reject out-of-date moves.

## Tests
`node tests/rules.js`, `node tests/permissions.js`, and `python3 tests/play.py` (needs playwright and Chrome; about 5 minutes).
