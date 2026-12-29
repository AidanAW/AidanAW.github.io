# Body and Soul

A co-op haunted house game for two phones, or one person practising both parts. One player is the body and one is the soul, on a tether. Only the soul can see the ghost.

- A new house every game. Three rituals: one special (it brings a hazard or a room that other houses don't have) and two of different kinds (find three, find and use, together). Then one of two last rituals in the crypt. The kinds are in `KINDS` in `engine.js`. Houses whose loop is too long for the ghost's top roll have a golem going round it (`bigLoop`). Practice games can choose their rituals (`pick`).
- Practice on one phone works without Firebase.

## Files

- `js/engine.js`: all the rules, with no screen code. `Rules.run(game, command)` returns the new game and a list of frames, the things that happened. Chance comes from a number stored in the game, so both phones see the same thing.
- `js/board.js`: draws the board and acts out frames.
- `js/app.js`: rooms, syncing and screens.
- `js/sound.js`: every sound, made on the spot.
- `js/scenes.js`: the close-ups in rituals (telescope, altar, bookshelf and so on). They don't change the rules.
- `img/`: made by `node tools/art.js /tmp/art.json && python3 tools/shoot.py /tmp/art.json`. If you move furniture in `engine.js`, move it in `tools/art.js` too.

Numbers to tune (sight, tether, actions, limits, fire, noise, ghost die, nerve) are at the top of `js/engine.js`. If you change the rules, raise `VERSION` at the bottom of that file, so games already under way are retired, and the `?v=` numbers in `index.html`.

## Data

Open pages look for a newer `?v=` in `index.html` and reload themselves between games.

Rooms are under `bodysoul/rooms/` in Firebase. Playtest notes go to `bodysoul/notes/`, and every game's moves to `bodysoul/logs/` (after each turn). `node tests/replay.js log.json` replays a log exactly. The permissions are the `"bodysoul"` block in `../firebase-rules.json`.

## Tests

- `node tests/bot.js`: a simple bot finishes every ritual in many houses. Takes a few minutes. It's good at rituals and bad at ghosts.
- `python3 tests/play.py`: one phone, then two, with a fake Firebase. Needs playwright and Chrome.
- `node tests/forming.js`: exorcising a room the ghost is forming in.
- `node tests/permissions.js`: the Firebase permissions.
