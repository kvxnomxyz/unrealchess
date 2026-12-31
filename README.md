# UnrealChess

**Chess, but not as you know it.** 37 sets of rules, odd bots, invite games and engine review.

- `docs/` is the website. It is plain HTML, CSS and JavaScript with no build step, served by GitHub Pages.
- `backend/` is the Cloudflare Worker API (v0.8.1). GitHub Pages cannot run it, so it is deployed separately.
- New accounts play three placement games, then get a Regular ELO (Classic) and a Mod ELO (all other two-player modes) and can search for opponents under Online (`docs/js/ranked.js`, `backend/src/rated.mjs`).

The website needs the API for sign-in and games. Without it, visitors only see the mode list and a notice.

## 1. Put the website on GitHub Pages

1. Push this folder to the `main` branch of `kvxnomxyz/unrealchess`.
2. In the repository, open **Settings > Pages**, choose **Deploy from a branch**, then `main` and `/docs`.
3. The site is served at `https://kvxnomxyz.github.io/unrealchess/`. To use `unrealchess.space`, point its DNS at GitHub Pages, enter it as the custom domain on the same page, then turn on **Enforce HTTPS**.

## 2. Deploy the API

The API is deployed at `https://unrealchess-api.kontomkacz.workers.dev`, and `docs/config.js` points to it. To update it, run `npx wrangler deploy` from `backend/`. The steps below are for setting it up from scratch.

You need Node.js 22.13 or later and a Cloudflare account. From `backend/`:

```sh
npm ci
npx wrangler login
npx wrangler d1 create unrealchess
```

Put the database ID it prints into `backend/wrangler.jsonc`, in place of the current one. Then:

```sh
npx wrangler d1 migrations apply unrealchess --remote
npx wrangler deploy
npx wrangler secret put BINDB_API_KEY
npx wrangler secret put BINDB_USERNAME
npx wrangler secret put BINDB_FOLDER_ID
```

The three BinDB secrets are only for profile pictures. Everything else works without them.

To set up the admin account, run `npx wrangler secret put ADMIN_SETUP_CODE` and enter a long random code. Then register the name in `ADMIN_USERNAME` (`backend/wrangler.jsonc`) on the site with that code. The admin page checks games flagged for unfair play.

Set `apiBase` in `docs/config.js` to the address Wrangler prints. A custom domain such as `api.unrealchess.space` is optional and needs the domain to be on Cloudflare. The Worker only answers websites listed in `ALLOWED_ORIGINS` in `backend/wrangler.jsonc`.

Check that `/v1/health` on the API answers before you announce the site.

## Run it on your computer

```sh
# Terminal 1
cd backend
npm ci
npx wrangler d1 migrations apply unrealchess --local
npm run dev

# Terminal 2, from the repository root
python3 -m http.server 5173 --bind 127.0.0.1 --directory docs
```

Open http://127.0.0.1:5173. Use port 5173, because the API only allows that local address.

## Where things are

| File | Purpose |
|---|---|
| `docs/config.js` | API address |
| `docs/assets/pieces.svg` | All piece sprites. Colours are set in `docs/css/app.css` |
| `docs/js/api.js` | Requests, session, avatars |
| `docs/js/board.js` | Board, dragging, keyboard, animation |
| `docs/js/game.js` | Live games, clocks, bots |
| `docs/js/review.js` | Post-game review |
| `docs/js/admin.js` | Fair play reports and bans |
| `docs/js/pages.js` | Home, setup, games, profile, sign-in |
| `docs/js/scenes.js` | Small picture for each mode |
| `docs/js/modes-fallback.json` | Mode list shown when the API is down |
| `docs/unrealchess-review/` | Stockfish and review engine, supplied with the backend |

## Licences

The backend uses chessops and is GPL-3.0-or-later (`backend/LICENSE`). Stockfish 17.1 Lite is GPL-3.0; keep its notices in `docs/unrealchess-review/stockfish/`. The fonts are under the Open Font License, with a copy beside each font. The piece sprites and move icons were drawn for this project. Opening names (`docs/assets/openings.json`) come from the public domain [lichess-org/chess-openings](https://github.com/lichess-org/chess-openings) list; rebuild them with `backend/scripts/build-openings.mjs`.
