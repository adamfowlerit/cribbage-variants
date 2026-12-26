# Cribbage Variants

Multiplayer Cribbage for 2 to 4 players with bots and switchable variants.
Runs on Cloudflare's free plan: one Worker serves the page, and one Durable Object holds each table.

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
