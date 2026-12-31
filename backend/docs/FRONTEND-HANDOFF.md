# Claude frontend handoff

Build the **UnrealChess.space** static GitHub Pages frontend only. Use this backend's [API contract](API.md); don't create a parallel API or expose BinDB credentials. Destination domain is unrealchess.space and the Worker API is planned for api.unrealchess.space. Use an environment-configurable public API base URL, with localhost for development.

Design: polished, chess-arcade-style mode browser, mobile-first, dark charcoal with saturated accent color, big accessible board and proper filled SVG pieces. Avoid fake functionality. Modes are returned by GET /v1/modes; show solo/human availability from its fields. Planned variants may be labelled "coming soon" but not clickable.

Core flows:
1. Guest, register and log in; preserve token session deliberately, clear on logout/401. Anonymous can read mode catalogue.
2. Create public-facing UI for private invite games: display/copy invite code; join; poll revision until both players are present.
3. Render server-provided board, legal UCI moves, side, captures, material target, status, SAN move history, promotion modal, Crazyhouse pockets. Respect legalMoves.
4. Choose opponent from Online human (mode.human), You vs bot(s) (mode.solo), Watch bots (mode.bots). On isBotTurn, either call POST /v1/games/:id/bot with the revision or use browser Stockfish for stockfish-compatible modes, then POST /move. Use humanCanMove (not canMove) to enable user moves. Stockfish supports standard/Chess960; send UCI_Chess960 true and use returned king-to-rook castling moves for Chess960. Materialfish/Reversefish use Stockfish and their adaptive target. Target 5 uses random legal moves. No pretend real 3900 UCI Elo. All games are unrated.
5. Four-player: draw a responsive 14×14 grid, omitting validSquares-excluded corners. Use four clearly distinguishable sets red/blue/yellow/green, render actual server board, display eliminated armies, and use hyphenated move syntax like d2-d4. Never load a conventional Stockfish engine for 4pc state. The /bot endpoint supports Red vs three bots and four bots vs each other. In bot spectator mode disable clicks entirely and provide pause/resume/speed controls (schedule one request at a time, never overlap).
6. On mode switch, don't silently discard ongoing games; allow resuming by game ID (list own latest games).
7. Avatar button can upload PNG/JPEG/WebP raw bytes with a Bearer token, or use default avatar until storage is provisioned. Do not try to call BinDB directly.
8. Display API errors gracefully, especially stale_revision reload, expired session, server unavailable, and storage_unconfigured. Use HTML textContent or safe framework escaping, never raw innerHTML for names or API strings.

Suggested project setup: Vite + static build (or buildless HTML/JS), deployed to GitHub Pages, custom domain/CNAME after owner config. No browser secrets. Exact API routes and JSON live in API.md. Unit/integration tests are in backend/test. Wait for a production API URL before claiming live multiplayer.

Use official Stockfish license/source instructions if distributing the WebAssembly engine, and check third-party assets' licenses before bundling.

## Version 0.2.0 update

37 playable modes. Keep catalogue data-driven rather than hardcoding the old ten IDs. See MODES.md, API.md and the bot-loop.mjs example. The combined repository serves docs/ through GitHub Pages; retain Claude's frontend, CNAME, .nojekyll, public config and any existing assets. This backend update does not overwrite frontend files.

## v0.3.0 configuration menus

After selecting a mode and opponent kind, fetch its settingsUrl with ?kind=human|solo|bots. Render only fields returned by the API using SETTINGS.md and settings-form.mjs as the reference. Include Advanced rules and optional FEN, individual bot target controls, time and increment controls, and mode-specific defaults. Pass settings on POST /v1/games. On the board, use normalized game.settings, game.engine, game.botTargets, game.clocks and serverNow. For 4-player timeout events, update the board and active colors from the authoritative response. Do not pretend every non-orthodox rule can be independently changed: those presets retain their core rules. Keep the look and structure of the existing frontend.

## v0.5.0 review and ratings

Show a Review button after a match ends, use the bundled review client at docs/unrealchess-review/engine.mjs for progressive actual Stockfish/variant evaluation of every recorded move, and store the result with POST /v1/games/:id/review. Use the existing design system for move-by-move board replay and classifications including Tricky. Add profile External ratings using POST/GET/DELETE /v1/me/ratings, provider dropdown (Chess.com/Lichess), public usernames, refresh/remove, rating buckets, provisional badge, and unverified-ownership label. Reference REVIEW-AND-RATINGS.md for contract, UI behavior and licenses. Do not expose private game review while active, do not claim imported ratings as a native UnrealChess rating, and do not overwrite existing HTML assets.

## v0.5.0 five personality bots

Use the data-driven mode catalogue. For games whose personality is non-null, call pickPersonalityMove from docs/unrealchess-review/personality-bots.mjs and submit its decision to POST /bot (not /move); the server handles special state and validates legality. Premovefish: start planPersonalityPremove during the human turn and POST /premove with its revision and intent, if the turn is still current. The server already queues a fallback plan. Guessyfish: require guessNumber 1–10000, show guesses and 800→1200 upgrade, render board piece immortal=true and honor backend legalMoves/promotion choices. For Gamblefish show blunderChance and roll trigger. See PERSONALITY-BOTS.md. Preserve prior UI and config.
