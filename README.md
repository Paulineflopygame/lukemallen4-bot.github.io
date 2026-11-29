# Dad's Arcade

Home screen for the family games: https://lukemallen4-bot.github.io

## Adding a game
1. Put the game in its own folder here (like `can-toss/`), or in its own public repo with GitHub Pages turned on.
2. Add an entry to `games.json` with its title, link (`/repo-name/`), blurb, colours and card art.
3. Drop the card art (an SVG or PNG) into `art/`.

The menu checks `games.json` every time it's opened, so new games show up with a "New!" badge.
