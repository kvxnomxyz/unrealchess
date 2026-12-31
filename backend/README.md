<div align="center">

# ♞ UnrealChess — Backend

**Chess, but not as you know it.**

![Version](https://img.shields.io/badge/API-v0.5.0-8FE25A?style=flat-square) ![Platform](https://img.shields.io/badge/Cloudflare-Workers-F38020?style=flat-square) ![Database](https://img.shields.io/badge/D1-SQLite-2D3748?style=flat-square) ![Tests](https://img.shields.io/badge/test-local%20Worker-426E33?style=flat-square)

</div>

Authoritative API for **unrealchess.space**. The frontend is a separate static GitHub Pages project (the combined repository serves its top-level docs/ folder). This repository contains no UI, no credentials and no live user data.

- Cloudflare Worker: authentication, legal moves, variant validation, game creation/joining and concurrent move updates.
- D1: transactional account/session indexes and active game state. BinDB's existing API is an object/paste store, not a transactional SQL database; replacing concurrent game state with whole-file rewrites would risk lost moves and duplicate accounts.
- BinDB: private profile-picture objects. Configure an independent, scoped storage key and folder. No BinDB credentials ever enter the client.
- Browser: Stockfish 17.1 or later for **unrated** standard, Chess960 and adaptive-material modes. The new server fallback chooses legal bot moves for all modes but is not Stockfish or calibrated Elo. Bot-only and four-player sessions are supported. See [the full 37-mode catalogue](docs/MODES.md).
- Asynchronous network games use revision-checked HTTP updates and client polling in this MVP. WebSocket/Durable Object rooms, rated matchmaking, clocks, leaderboards, and private BinDB game archives are planned separately.

## Frontend integration

Read [API.md](docs/API.md) and [FRONTEND-HANDOFF.md](docs/FRONTEND-HANDOFF.md). They are the source of truth for the separate frontend developer.

## Local development

Node.js 22.13+.

```bash
npm ci
npx wrangler d1 migrations apply unrealchess --local
npm run dev
npm test
# In another terminal, with the local worker running:
npm run test:integration
```

Local URL: `http://127.0.0.1:8787`. For integration tests use `TEST_API=http://127.0.0.1:8787 npm run test:integration`, with a disposable local D1 database. Never use a production URL.

## Cloudflare deployment (not performed yet)

1. Create a D1 database named `unrealchess` in the user's Cloudflare account. Replace the all-zero placeholder database ID in the config with its actual ID.
2. Use a scoped, dedicated BinDB storage integration with `files:upload`, `files:download`; create a private UnrealChess media folder. Do not supply an unrestricted key or use the user's personal account for this production service.
3. Set Worker secrets and settings through the approved Cloudflare CLI/dashboard. Never put secrets into Git or GitHub Pages.

```bash
npx wrangler secret put BINDB_API_KEY
npx wrangler secret put BINDB_USERNAME
npx wrangler secret put BINDB_FOLDER_ID
npx wrangler d1 migrations apply unrealchess --remote
npx wrangler deploy
```

4. Add the custom domain `api.unrealchess.space` and configure the allowed frontend origins after the exact GitHub Pages repository is chosen. Site-specific DNS changes and production deploy require the owner's setup/approval.
5. Verify the configured Worker on staging (including password hashing CPU use, D1 quotas, TLS/CORS, storage). No production data has been created.

The dedicated BinDB account and private media folder were verified via upload/download, including anonymous access denial; Cloudflare secrets and deployment are still pending. D1 contains the minimal transactional account/session/game records; object files stay in BinDB. A verified transactional BinDB database API could replace D1 through the service layer later. The current documented file API cannot offer these transaction guarantees.

## Security model

Passwords use WebCrypto PBKDF2-SHA256 with a random salt and 600,000 iterations (six chained rounds of 100,000, the most Workers allows per call). Sessions are random 256-bit bearer credentials stored server-side only as SHA-256 hashes, short-lived, and revocable. Browser frontends must not log them. API access is origin- and player-scoped; each move carries an optimistic revision. Production deployment requires load testing and a monitored rate limit at the Cloudflare edge; no promise of rated integrity for client-side bots.

## Dependencies and license

Chess move logic uses [chessops](https://github.com/niklasf/chessops) (GPL-3.0-or-later). This private prototype's server source is intended to be released under compatible terms if distributed. Frontend Stockfish is independently licensed GPLv3; ship its license and corresponding source instructions. No Stockfish binary is bundled in this backend.

## v0.5.0 tests

33 unit checks (all 960 starts, 37-mode bot simulations, custom settings and clock math); 95 HTTP integration checks using disposable local D1, including timeout adjudication. No production deployment.

[Mode-specific settings API](docs/SETTINGS.md) and [frontend form example](docs/settings-form.mjs). Apply D1 migration 0002 before deploying this version.

## Game Review & External Ratings

[Integration guide](docs/REVIEW-AND-RATINGS.md). Stockfish 17.1 Lite WASM and a native variant worker provide completed-game reviews with transparent Tricky/Great and error classifications. Public ratings from Chess.com and Lichess are individually scoped, unverified snapshots; they do not influence game results or native Elo. 42 unit and 117 HTTP checks passed, including live imports and isolated browser engine test. Apply migration 0003 before deploying v0.5.0.

## Personality bots

[Five new bots](docs/PERSONALITY-BOTS.md): Brilliantfish, Premovefish, Trickyfish, Gamblefish and Guessyfish, with actual server-side effects and browser Stockfish policies. 52 unit and 143 HTTP checks passed. Apply migration 0004.
