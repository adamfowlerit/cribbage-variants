# Cribbage Variants

Multiplayer Cribbage for 2 to 4 players with bots and switchable variants.
Runs on Cloudflare's free plan: one Worker serves the page, and one Durable Object holds each table.

## Legacy

Legacy is a saved campaign of five games at one table, where what happens in one game changes the next. Choose **Legacy Game** in the lobby, then competitive or co-op. It is made for a desktop screen.

Competitive:

- **It starts as plain cribbage.** New parts arrive in sealed chapters: coins, a suit of your own, talents, a redraw auction, missions, suit powers, a signature card, sealed boxes, rule changes and twists.
- **Players shape it.** Whoever is last chooses each round's twist and each rule change. A twist lasts a whole round, so everyone deals under it.
- **Between games** there is a shop, a boon for those who finished behind and a burden for the winner.
- **Scoring:** every game pays by finishing place (3, 2, 1 with three players), and the highest total takes the campaign.

Co-op:

- Everyone plays against a rising goal, with everything in play from the first hand.
- The team needs four wins, and games 4 and 5 count as two each.

Both:

- **The Collapse** comes before game 4. A disaster is chosen (by last place in a competitive campaign), part of what you built comes back as salvage, and the players rebuild the deck pack by pack. Games 4 and 5 count double. With two competitive players the leader's lead is halved.
- The History and Deck buttons at the table show what has changed and who owns which cards. The campaign page shows standings, chapters and trophies.

## Put it online

You need Node.js 18 or newer on your computer.

1. Open a terminal in this folder.
2. Run `npm install`
3. Run `npx wrangler deploy`
   The first time, a browser window opens so you can sign in to Cloudflare.
4. Wrangler prints the address, for example `https://cribbage-variants.<your-subdomain>.workers.dev`

To change the name in the address, edit `name` in `wrangler.toml` before deploying.

## Try it on your own computer first

`npx wrangler dev`, then open http://127.0.0.1:8787

## Tests

- `npm test` checks scoring and plays 600 bot games across random variant mixes.
- `node test/legacy.test.mjs` checks Legacy: chapters, twists, the Collapse, placing scores and whole campaigns (about a minute).
- `node test/ws.test.mjs` plays full games against a running `wrangler dev` (about 12 minutes; add `ws://127.0.0.1:8787 1-8` to play only games 1 to 8).

## Files

- `public/index.html` the game page: connection, variants list, prompts, pop-ups
- `public/table.js`, `public/table.css` the front page, lobby and ordinary table
- `public/legacy.js`, `public/legacy.css` the Legacy screen, and the look both share
- `public/side.css` the look of the five side games (each is one page of its own)
- `public/talents.js` the Legacy talents, used by the page and the server
- `src/engine.js` rules, scoring, variants, bots
- `src/room.js` lobby, seats, options
- `src/worker.js` Cloudflare Worker and the table Durable Object
