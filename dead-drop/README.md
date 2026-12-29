# Dead Drop

A wartime bluffing game for exactly four phones. Two secret pairs, British and Soviet. Burn the German, and bring your own spy home.

## Rules
- Everyone holds three cards: the German (all four have them), your own spy (your ally has them too) and a double agent (one enemy has them too). Nobody is told which is which, or who their ally is.
- Everyone writes a phrase. The app uses one per side. Both partners see it, and so does one enemy. Saying it means "my last answer was my lie", or just shows who you are.
- Each player asks one question, in a random order: "How many smokers do you have?" (0 to 3) or "Do you have Quixote?" (yes or no). The same question can be asked again. All four answers appear together.
- Each player can lie once in the app per game. Talk is free.
- Orders: secretly burn one card and bring one home. +1 for burning the German, +1 for your own spy coming home. Burning your own spy or bringing a double agent home gives the enemy +1. Partners' points are added together.

## Files
- `js/rules.js` the deal, questions, scoring and the theory board's reasoning; `js/app.js` rooms and screens
- `dictionary.txt` words allowed in phrases; `img/` the eight suspects

## Data
Under `deaddrop/` in Firebase; rules in `../firebase-rules.json`. The phone that started the room runs the game, so it has to stay open.
- `rooms` is readable by anyone signed in, and never holds a secret until the end.
- `secret/CODE/UID` and `inbox/CODE/UID` are readable only by that player and the host. The host's phone could see everyone's cards through developer tools, but never shows them.
- `logs` keeps finished games without names; `notes` keeps notes from the menu.

## Tests
`node tests/rules.js`, `node tests/permissions.js`, and `python3 tests/play.py` (needs playwright and Chrome; about 4 minutes).
