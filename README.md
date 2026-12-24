# Games

One link for all the games: https://aidanaw.github.io/

`index.html` is the menu. New games live here, one folder each. Older games (Sketchy, Hoodwink, Down to the Letter, Stanza and Deliver) stay in their own repos, and the menu links to them.

## Adding a game

1. Make a folder with its own `index.html`. Don't use the name of an existing repo, because that repo's site would take over the address.
2. Give it its own label for saved data: a root in Firebase (e.g. `duperonomy/`) and a prefix in browser storage (e.g. `duperonomy.`). All the games share both.
3. Paste its `firebase-rules.txt` into the Firebase rules.
4. Add it to the list in `index.html`.

Each game keeps its own copy of shared code, so changing one can't break another.

## Undoing all this

Deleting this repo removes the menu and the games in it. The older games and their links aren't affected. Then remove the `"duperonomy"` block from the Firebase rules.
