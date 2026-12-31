# UnrealChess API v0.5.0

Base URL for development: `http://127.0.0.1:8787` (or port set by Wrangler).
Planned production base: `https://api.unrealchess.space` **not live yet**.

All JSON requests send `Content-Type: application/json`. Authentication uses `Authorization: Bearer <token>`. Tokens are returned only on successful register/login/guest. Keep them private (prefer in-memory, or sessionStorage if necessary); never include in URLs, console logs, images or published files. Do not put BinDB keys in the frontend.

Responses are direct JSON objects, not a data envelope. Errors: `{"error":{"code":"illegal_move","message":"Move is illegal in this mode."}}`. Handle 400 invalid request, 401 expired/missing login, 403 forbidden/not your turn, 404 hidden/absent game, 409 stale revision or conflict, 422 illegal move, 429 rate limit, and 5xx service failures. After 409 fetch current game and render it before any retry.

## Endpoints

| Method | Path | Auth | JSON body / result |
|---|---|---|---|
| GET | /v1/health | no | {status,version,storage} |
| GET | /v1/modes | no | {modes,planned} |
| GET | /v1/modes/:id/settings?kind=solo | no | {mode,kind,fields,defaults,customFen} |
| POST | /v1/auth/guest | no | {} → {token,expiresAt,account} |
| POST | /v1/auth/register | no | {username,password} → same (201) |
| POST | /v1/auth/login | no | {username,password} → same |
| GET | /v1/me | yes | {account} |
| GET | /v1/me/ratings | yes | {imports:[public rating snapshots]} |
| POST | /v1/me/ratings | yes, non-guest | {provider,username} → {import} |
| DELETE | /v1/me/ratings/:provider | yes | {ok:true} |
| POST | /v1/auth/logout | yes | {} → {ok:true} |
| PUT | /v1/me/avatar | yes, non-guest | RAW image bytes (PNG/JPEG/WebP, 1MiB max), exact Content-Type → {avatarUrl} |
| GET | /v1/avatars/:accountId | yes | image bytes |
| POST | /v1/games | yes | {mode,kind,fen?,settings?} → Game (201) |
| POST | /v1/games/join | yes | {code} → Game |
| GET | /v1/games | yes | {games:[summaries]} |
| GET | /v1/games/:id | yes, participant | Game |
| POST | /v1/games/:id/move | yes, participant | {uci,revision} → Game |
| GET | /v1/games/:id/review | yes, finished game participant | {review:null or saved complete engine review} |
| POST | /v1/games/:id/review | yes, finished game participant | {revision,engine,depth,moves} → {review} |
| POST | /v1/games/:id/bot | yes, game creator on a bot turn | {revision,uci?,decision?} → Game (personality-aware engine move, legal validation) |
| POST | /v1/games/:id/premove | yes, Premovefish creator on human turn | {revision,uci} → {ok,revision} |
| POST | /v1/games/:id/resign | yes, participant | {revision} → Game |

Username is 3–24 ASCII alphanumerics or underscores, case-insensitive unique. Password 12–128 characters. Guest sessions expire in 24h; account sessions in 7 days. `expiresAt` is epoch milliseconds. Account: `{id,username,guest,avatarUrl}`. Avatar URLs are API-relative and authenticated: fetch bytes with Bearer token then use a temporary blob URL in img; revoke it afterwards. Avatar storage is unavailable until BinDB is configured.

## Modes and opponent types

GET /v1/modes is authoritative. Each mode exposes `id,name,rules,description,human,solo,bots,engine,boardSize,colors` and optional rules metadata. There are 37 playable modes; see [MODES.md](MODES.md) for all IDs and their exact rules.

- `kind: "human"`: two humans via an invite (where human=true).
- `kind: "solo"`: user vs bot(s), where solo=true. User is White in two-sided modes and Red in four-player mode. In Dunsany Pawn Army Black goes first.
- `kind: "bots"`: watch bots play each other, where bots=true. No human seat. Only the authenticated creator controls the bot game and sees its private state.

All modes are unrated. Standard, Chess960 and four-player support both solo and bots. Materialfish/Reversefish support solo, using browser Stockfish for accurate target-strength behavior. Other variants offer the lightweight server bot; do not pretend its strength is calibrated. `fen` is optional for 8×8 modes only; for four-player the server always creates the cross-board start. Planned (not playable): Duck, Fog of War.

## Game response example

```json
{
  "id":"<uuid>",
  "code":"A1B2C3D4E5F6",
  "mode":"materialfish",
  "kind":"solo",
  "status":"active",
  "revision":0,
  "fen":"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  "startFen":"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  "board":{"a1":{"color":"white","role":"rook","promoted":false},"e8":{"color":"black","role":"king","promoted":false}},
  "turn":"white",
  "check":false,
  "history":[],
  "winner":null,
  "reason":null,
  "material":{"white":39,"black":39},
  "targetElo":3900,
  "pockets":null,
  "legalMoves":["e2e4","g1f3"],
  "you":"white",
  "canMove":true,
  "humanCanMove":true,
  "isBotTurn":false,
  "botColors":["black"],
  "boardSize":8,
  "validSquares":null,
  "engine":"stockfish",
  "serverBot":"unreal-bot",
  "uciChess960":false,
  "botColor":"black",
  "unrated":true,
  "players":{"white":{"id":"<uuid>","username":"Player","guest":false,"avatarUrl":null},"black":{"id":null,"username":"Materialfish","bot":true}},
  "createdAt":1798588800000,
  "updatedAt":1798588800000
}
```
Board/legalMoves above are abbreviated. In two-sided modes squares are a1–h8, color white/black, role pawn/knight/bishop/rook/queen/king. Crazyhouse includes pockets.white / pockets.black; Three Check's FEN includes remaining checks. First/Five Check expose checkCounts and checksToWin. History entries include uci, san, color, fen, and check/capture when applicable. Standard castling uses e1g1/e1c1; promotions use e7e8q/r/b/n; Crazyhouse drops N@f3.

**Chess960:** the server randomly chooses one valid start from all 960 positions; the returned FEN is authoritative. Castling uses UCI_Chess960 king-to-rook notation (e.g. b1h1), including a rook adjacent to the king. To animate, render the returned board after the move; the rook and king land on their usual final squares. Stockfish must receive setoption name UCI_Chess960 value true for this mode, false for all other orthodox engines. Never translate a 960 castle into normal king-destination UCI.

**Four-player:** boardSize=14 and validSquares lists the 160 playable squares of the cross (files a–n, ranks 1–14, four 3×3 corners absent). Four armies red, blue, yellow, green move in that order. `board` uses the same piece shape, but with those four colors. `fen` is an opaque 4pc: state string, NOT a conventional FEN; never pass it to Stockfish. Bot engine is unreal-bot. Moves have a hyphen to support multi-digit ranks: d2-d4, g7-h7q. Only render legalMoves. A pawn promotes on its own eighth rank. Castling/en passant are disabled. Checkmate or stalemate, assessed at the affected player's next turn, removes that army. `alive` lists active colors; `eliminated` is an array of {color,reason,ply}. The last surviving color wins. This is the UnrealChess last-survivor variant, not another platform's scoring rules. A four-player game is capped at 240 moves for storage safety; two-player at 600. Stopping four-player/spectator play cancels it rather than awarding an arbitrary winner.

**UI turn handling:** canMove is legacy API permission (authorized solo/bots owner may submit moves for all sides). Use humanCanMove to enable board input and isBotTurn to schedule a bot. botColors lists all bot seats; botColor is set only when exactly one. you is null for spectator. Players may have four keys. All bot turns can be submitted by the browser or advanced by POST /v1/games/:id/bot with {revision}, which uses a lightweight, legal-move-scoring engine. For adaptive strength or stronger classic/960 bots, use actual Stockfish in the browser and submit its legal UCI through /move. Never call /bot on a human turn. The server fallback is not Stockfish and is not Elo-rated.

Status: waiting, active, finished. winner is a color or null. Reasons include checkmate, stalemate, insufficient_material, variant_win, fifty_move, threefold_repetition, move_limit, resigned, cancelled, first_capture, queen_captured, first_promotion, check_limit, last_survivor. Poll human games only while waiting or when the other human moves. Stop bot timers on completion, navigation, cancellation, or session expiry. For bot-only games, one successful request advances exactly one turn. Use a single in-flight bot request and a delay between turns. Refresh after 409; no blind retries. No WebSocket and no rating leaderboard.

## Solo engine integration

Load a verified Stockfish 17.1 Lite single-threaded Web Worker (or equivalent mainstream upstream) in the frontend. On Black's turn fetch game state and send FEN to engine, select move, submit the returned UCI with current revision. For Materialfish and Reversefish use exact targetElo. UCI_Elo range on Stockfish 17.1 is 1320–3190; above range use max skill and scaled search time, below range approximate with skill 0 plus random legal moves; target 5 uses random legal moves. Display target rating, not a calibrated or earned rating.

Game view is returned after every successful update. If user starts a new game or leaves while engine is thinking, cancel the engine task and discard late results using game ID and revision. Do not submit a move against the wrong game.

Production Cloudflare API and quota have not been verified. BinDB private upload/download and access denial were verified separately. Local Worker API passed 95 HTTP checks.

## Customizable settings (v0.3.0)

Read [SETTINGS.md](SETTINGS.md). All modes expose opponent-specific settings schemas and normalized per-game settings. Fetch settings before game creation; use game.engine and botTargets for bot configuration. Server-authoritative clocks are persisted and checked by the Worker. Apply D1 migration 0002 before deployment. Tests: 33 unit, 95 HTTP local.

## Game review and public ratings (v0.5.0)

Read [REVIEW-AND-RATINGS.md](REVIEW-AND-RATINGS.md) for engine integration, classification thresholds, full move schema, rating import, and error handling. Migration 0003 adds the review and external-rating tables. Tests: 42 unit and 117 HTTP checks (both providers live); browser engine smoke passed.

## Personality bots (v0.5.0)

See [PERSONALITY-BOTS.md](PERSONALITY-BOTS.md). All five personality games use kind=solo. On personality bot turns use POST /bot, not /move. The game has personality, botState, botTargets and targetElo. Apply migration 0004 before deploying.

## Fair play and admin (v0.6.0)

Apply migration 0005 before deploying. The `ADMIN_USERNAME` variable names the one account that becomes admin on registration. Because this source is public, that name can only be registered with `setupCode`, matching the `ADMIN_SETUP_CODE` Worker secret; otherwise registration returns 403 `setup_code_required`. If the secret is not set, the name cannot be registered at all.

The server stores the time taken for each move in human games and never sends it to players. When a human game ends, `src/anticheat.mjs` scores each side's timing. A score of 40 or more opens a report. Nothing is banned automatically.

| Method | Path | Auth | Body / result |
|---|---|---|---|
| POST | /v1/games/:id/report | participant, finished human game | {} → {ok}; reports the opponent |
| GET | /v1/admin/reports?status=open | admin | open, confirmed or cleared → {reports} |
| POST | /v1/admin/reports/:gameId/:accountId | admin | {status?, engine?} → {ok} |
| GET | /v1/admin/games/:id | admin | finished human game → Game |
| GET | /v1/admin/accounts?q= | admin | {accounts} |
| POST | /v1/admin/accounts/:id/ban | admin | {banned} → {ok}; also ends the player's open human games |

Admin routes return 404 to everyone else. Banned accounts get 403 `banned`. `account.admin` is true only on the signed-in admin's own account.

## Placement, matchmaking and ratings (v0.7.0)

Accounts only; guests get 403 `guest_not_allowed`. `account.rating` is null until placement is complete.

- `GET /v1/placement`: the three games (`elo` 300, 550, 900) with `status`, `result`, `analysed`, plus `rating` once known. The rating is created here when all three games are finished and reviewed.
- `POST /v1/placement` `{}`: returns the open placement game or starts the next one. 409 `analysis_pending` when all are finished but not reviewed, 409 `already_placed` when rated.
- Review each finished game through `POST /v1/games/:id/review` as usual. A game without moves needs no review.
- `POST /v1/matchmaking` `{"clock":"3+2"|"10+0"|"15+10"}`: call every two seconds while searching. Returns `searching` with the current `range` (null means any rating) or `matched` with `gameId`. Searches unseen for 8 seconds are dropped. 409 `placement_required` without a rating.
- `DELETE /v1/matchmaking`: stop. Returns `gameId` if a game had already been made.

Game views add `rated`, `placement` (0 to 2 or null), `ratingChange` (`{white:{before,after,change},black:{...}}`) and `firstMoveBy`. In a rated game each side has 30 seconds for its first move; until both have moved, leaving cancels the game without a rating change.

The range starts at 100 points, grows by 10 a second up to 600 and opens to everyone after 90 seconds. It must suit both players. Ratings use Elo with K 64 for the first 10 games, 32 up to 30, then 20, and never drop below 100.

Placement turns the average loss per move into an estimate, then weighs it against the three results (`src/rated.mjs`). It is capped at 1600. Bot moves and reviews come from the browser, so a cheater can inflate a placement; rated results between players correct it.

### Move times (v0.8.1)

In games between two people, each `history` entry has `ms`: the milliseconds from the opponent's move being saved to this move being saved. Bot games and older games leave it out.

### Two ratings (v0.8.0)

`account.rating` is the Regular ELO (Classic Chess) and `account.modRating` the Mod ELO (every other two-player mode). Both start at the placement result and then move separately, each with its own game count. `GET /v1/placement` adds `rating.mod` with the same fields as the regular rating.

`POST /v1/matchmaking` takes an optional `mode`: `standard` (default), the ID of a mode with `human: true`, or `mod` for any mod. `mod` pairs with someone who chose a specific mod and plays their mode, or draws a random mod when both chose `mod`. Classic and mod searches never mix. Game views add `pool` (`regular` or `mod`); in those games `players.*.rating` and `ratingChange` belong to that pool.
