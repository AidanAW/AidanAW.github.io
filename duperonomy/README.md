# Duperonomy

A variant of Stanza and Deliver, for 2 to 8 players. Everyone sees the start of a real King James Bible verse, forges the ending, then tries to spot the real one and votes for a favourite.

Same rules and points as Stanza and Deliver (3 for the truth, 2 per player fooled, 2 per favourite vote), with these differences:

- One ending of up to 160 characters, not two lines.
- Some verses have a line setting the scene, only where the start makes no sense without it.
- The house is "the serpent".
- At the end: the Blessed (False Prophet, Mouth of God, New Prophet) and the Damned, each with a picture. Tap one for second and third place.
- No quota of terrible ones.
- 19 rude verses, which the host can leave out in the lobby.

## Setting up

Firebase console, project `sketchy-8f47c`: Realtime Database > Rules. Paste `firebase-rules.txt` straight after `"rules": {` and publish.

## Editing verses

Edit `tools/verses.txt`, then from this folder:

    git clone --depth 1 https://github.com/aruljohn/Bible-kjv /tmp/kjv
    python3 tools/build_verses.py /tmp/kjv

The build stops if any real verse doesn't match the King James text word for word.

## Tests

`node tests/rules.js` and `python3 tests/play.py` (needs playwright and Chrome).

## Data

Everything lives under `duperonomy/` in Firebase: `rooms`, `played`, `answers` (round log, no names) and `notes`. The last three are publicly readable.

## Time limits

The host sets them in the lobby (default 2 minutes to write, 1½ to vote, or no limit), and they stay on that phone for next time. The countdown is pinned to the top right on every phone. The game moves on when everyone has locked in or time runs out.

## Scores and prizes

`js/summary.js` draws the scoreboard (each point coloured by where it came from) and the prizes. Duperonomy, Stanza and Deliver and Hoodwinked each keep a copy of the same file, so copy any change across. The prizes and their names are in `js/app.js` (HONOURS and SHAMES), and the pictures in `js/art.js`.
