# Duperonomy

A variant of Stanza and Deliver, for 2 to 8 players. Everyone sees the start of a real King James Bible verse, forges the ending, then tries to spot the real one and votes for a favourite.

Same rules and points as Stanza and Deliver (3 for the truth, 2 per player fooled, 2 per favourite vote), with these differences:

- One ending of up to 160 characters, not two lines.
- Some verses have a line setting the scene, only where the start makes no sense without it.
- The house is "the serpent". At the end, whoever won the most favourite votes is canonised as a saint.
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
