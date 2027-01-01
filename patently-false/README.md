# Patently False

A bidding game for 2 to 8 phones: how closely can you date a real patent, and who's bluffing? Hitster crossed with liar's dice.

**Spoilers:** Aidan plays this, so don't show or discuss the cards with him. The deck is in `tools/deck-SPOILERS.json`; `js/deck.js` is a scrambled copy.

## Rules
- A claim is a window (100, 50, 30, 20, 10, 5, 3, 2 or 1 years) and a stake (1 to 5). The next player must beat it or say "Prove it!".
- To beat it: same window and a higher stake, or a narrower window with a stake at most 1 lower, however far you narrow. Nobody can beat 1 year at 5.
- After a challenge, everyone else secretly doubts it or stays out. Then the claimant places their window; both end years count.
- Right: each doubter pays the claimant the stake. Wrong: the claimant pays each doubter. Everyone starts at 0, can go negative, and the total is always 0.
- Rounds: 1 to 5 starts each (default 3). The host can make any round the last, or end at once. Late arrivals come in next round at 0. If a claimant drops out, the round is replayed with a new patent.

## Files
- `js/rules.js` the rules, `js/app.js` rooms and screens
- `tools/deck-SPOILERS.json` the patents; rebuild with `node tools/build_deck.js`

## Cards
- `n` patent number, `y` year granted, `t` our plain title, `d` what it does in our words, `q` a line from the patent (shown only at the reveal, so its style can't date it), `k` f(amous) or a(bsurd). Games deal half and half, never-played first.
- Years and lines are from Google Patents' text, read 1 Jan 2027. Obvious scanning errors are corrected (e.g. "passover" to "pass over"); lines have not been compared with the page images.
- Lines must not include years, numbers, stock legal phrases or anything that pins down the era. Descriptions must say plainly what the thing is and does, even if the technology hints at the era, but never give a date.

## Data
Under `patently/` in Firebase: `rooms`, `played`, `log` (claims and results, no names) and `notes` (from the "Note for Claude" button on every screen, tagged with the patent showing); the last three are publicly readable. Rules are in `../firebase-rules.json`. No phone is in charge: whoever acts writes the game, and out-of-date moves are rejected.

## Tests
`node tests/rules.js`, `node tests/permissions.js`, and `python3 tests/play.py` (needs playwright and Chrome; about 1 minute).

Bump the `?v=` numbers in `index.html` with each release, so phones never mix old and new files.
