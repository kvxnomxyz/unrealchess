# UnrealChess v0.4.0 — engine review and imported ratings

## Game Review

Review becomes available once the game has finished and has moves. No live opponent-game engine assistance is exposed through these endpoints. The whole recorded game is analyzed in order, not just its worst moves.

Use the bundled browser module at /unrealchess-review/engine.mjs (when assets are copied to the top-level GitHub Pages docs/unrealchess-review folder). It runs Stockfish 17.1 Lite single-threaded WASM for compatible standard/Chess960 games, and a separate native variant-worker for non-orthodox rules including four-player. No engine execution or long search is charged to Cloudflare Workers. Native variant scoring is a deterministic shallow one-ply heuristic, not Stockfish nor a calibrated rating. The browser Stockfish reviewer uses full engine strength and MultiPV, independent of the bot's match strength setting.

Load GET /v1/games/:id and only offer Review if status=finished and history has moves. GET /v1/games/:id/review (Bearer session) returns {review:null} if none for the current participant, or {review:...} for the saved result. If no review, let the user choose depth for Stockfish (6–18, default 11); for a variant display native depth 1. Show progress after every ply, permit cancellation via AbortController, and do not freeze the board.

Example:

    import {reviewGame} from './unrealchess-review/engine.mjs';

    const controller = new AbortController();
    const evaluation = await reviewGame(game, {
      depth: 11,
      signal: controller.signal,
      onProgress: ({completed,total,move}) => {
        // Update progress, append move row if provided.
      }
    });
    const saved = await api('/v1/games/'+game.id+'/review','POST',evaluation);
    renderReview(saved.review);

For a canceled review, abort controller and do not submit partial results. The engine is terminated when complete/aborted. Stockfish uses the actual initial FEN plus recorded moves; Chess960 sends UCI_Chess960=true. The reviewer evaluates the best and played moves separately, and compares the best and second-best answer after the played move. Native evaluation replays the authoritative variant rules, including configured settings. A four-player timeout event is retained as a timeline event, not an engine move.

The saved review is private to the participant who generated it; other participants may run their own review. The Worker verifies game revision, recorded move sequence, data bounds and supported engine type, and calculates classifications from submitted numeric evaluations. Client-produced evaluations are not cryptographically verified, and cannot alter match results or ratings.

### Move rows

Each row returns index (zero-based ply), uci, san, color, bestMove, bestCp, playedCp, optional bestMate/playedMate, bestGapCp, replyGapCp, forced, lossCp, classification. All scores are from the moving side's perspective, with positive values favorable. Engine mates are encoded near ±30000, and mate counts are available separately. In the native engine, CP-style numbers are heuristic only. Review summary contains classification counts and byColor: move count, average loss, estimated quality score 0–100, and tricky count.

Use the actual move history to render the played board position and arrows to suggest bestMove. Highlight every move (not just blunders); support previous/next, timeline selection, move number, suggested alternative, eval score and classification. Do not mark the opponent's alternate move as an actual played move.

UnrealChess classification rules (not Chess.com's proprietary game-review labels):
- **Checkmate**: actual final mating move.
- **Forced**: only one legal candidate.
- **Brilliant**: sound non-pawn material sacrifice (≤45 loss, not substantially losing, and the engine’s best reply recaptures at least 200 more material points than the played move took). This is an UnrealChess heuristic, not Chess.com’s proprietary Brilliant label.
- **Tricky**: sound move (≤45 evaluation points lost) that creates a large gap (≥125 points) between the opponent's best and second-best replies. This indicates difficult defense, not guaranteed human confusion.
- **Great**: ≤20 loss and best root move beats the next candidate by ≥150 points.
- **Best / Excellent / Good**: ≤10 / ≤35 / ≤80 points lost.
- **Inaccuracy / Mistake / Blunder**: ≤160 / ≤300 / >300 points lost.
- **Event**: non-move timeout elimination.

Quality score is an explicitly approximate UnrealChess indicator, not official engine accuracy from either chess platform.

## Imported ratings

Show a profile page section titled External ratings, with a provider dropdown "Chess.com" or "Lichess", a public username field, and Import/Refresh and Remove buttons.

    GET /v1/me/ratings
    POST /v1/me/ratings
    {"provider":"chess.com","username":"your-public-name"}
    {"provider":"lichess","username":"your-public-name"}
    DELETE /v1/me/ratings/chess.com
    DELETE /v1/me/ratings/lichess

Bearer auth required, and guests cannot save imports. Snapshots include provider, username, profileUrl, ratings (time control/variant → current rating, game count if known, provisional where available, lastRatedAt if known), ownershipVerified=false, importedAt. Importing again replaces only that provider's snapshot. Deleting removes it from the UnrealChess account, never the source account.

Both imports use official public endpoints, no account passwords, cookies or external API keys. Public username lookup does not prove that the profile belongs to the UnrealChess user, so present it as an unverified external rating, not a verified linked account. Chess.com and Lichess ratings are not interchangeable, and neither changes native UnrealChess Elo or game outcomes; UnrealChess matches remain unrated. Show each time control separately, don't average them. Handle provider-specific 404, 429 (pause at least a minute), and 502 gracefully without losing a saved snapshot.

Official API references:
- https://support.chess.com/en/articles/9650547-what-is-the-pubapi-and-how-do-i-use-it
- https://www.chess.com/news/view/published-data-api
- https://lichess.org/api
- https://lichess.org/page/api-tips

## Deploy

The archive supplies backend files and new docs/unrealchess-review assets; it does not overwrite existing HTML, config, or credentials. If copying from the standalone backend repo instead, copy review-client/ into the frontend's docs/unrealchess-review/ directory. Keep the WASM and JS next to each other, keep all license/source notices, and serve them as static HTTPS files. Use this module, not a CDN script with a floating version.

Apply D1 migrations before deploying v0.4.0; migration 0003 adds the review and imported-rating tables without altering existing game/user rows.

    cd backend
    npm ci
    npx wrangler d1 migrations apply unrealchess --local
    npm test
    npm run dev

For an already configured production backend, use the remote migrations command and then npx wrangler deploy.

Validation: 42 unit checks including actual Stockfish WASM and Chess960; 117 local Worker API checks, including successful live public imports from both providers; isolated browser test verified the actual 4-move Stockfish review and 2-move four-player worker. Production deployment remains pending.
