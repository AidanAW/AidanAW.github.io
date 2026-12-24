# Tak

The board game Tak for two people, each on their own phone. Designed by James Ernest and Patrick Rothfuss; this is a private fan version, so it isn't listed on the games menu and asks search engines not to index it.

- Boards from 3×3 to 8×8, all the standard rules, and an optional +2 flat bonus for the second player.
- Beginner tips (the light bulb), on by default. Each player chooses, and the other can see whether they're on.
- Optional clocks, take-backs, draw offers, resigning, looking back through moves, and a running score.
- "Practise both sides on this phone" works without Firebase.

## Files

- `js/engine.js`: the rules, with no screen code. Moves use PTN, the usual Tak notation.
- `js/tips.js`: the beginner tips.
- `js/app.js`: rooms, syncing and screens.

## Data

Everything is under `tak/rooms/` in Firebase. A room holds the list of moves, and each phone replays it and checks every move. The permissions are the `"tak"` block in `../firebase-rules.json`.

## Tests

`node tests/rules.js` and `python3 tests/play.py` (needs playwright and Chrome).
