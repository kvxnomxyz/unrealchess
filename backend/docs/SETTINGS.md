# UnrealChess v0.3.0 — per-game configuration

All 37 modes now publish a real, validated settings schema for each supported opponent type. Settings are chosen before the game and stored on the game record; both human players see the same rules. They cannot be edited mid-match. The existing game defaults are preserved except that adaptive strength targets now have a configurable default ceiling of 3900.

## Discover the controls

GET /v1/modes returns each mode's settingsUrl, e.g.:

    GET /v1/modes/standard/settings?kind=solo
    GET /v1/modes/chess960/settings?kind=bots
    GET /v1/modes/four-player/settings?kind=solo

No session required for this schema. The result is:

    {mode, kind, fields: [...], defaults: {...}, customFen: true|false}

Field descriptors include key, label, type, default and where applicable min/max, options, colors and showWhen. Supported types are integer, nullable-integer, boolean, select, and color-integer-map. Render showWhen controls conditionally; do not make unsupported settings. The accompanying settings-form.mjs is a plain-DOM reference implementation, or adapt the same schema to Claude's existing UI. Render an optional custom FEN field if customFen=true (pass fen as a separate top-level request field).

## Settings by mode

| Option | Applies to | Values |
|---|---|---|
| timeSeconds | All | 0 = untimed; 10–7200 seconds per seat |
| incrementSeconds | All timed | 0–60 seconds added after a successful move |
| moveLimit | All | 10–600 total plies; 4-player capped at 240 |
| botElo | Non-adaptive solo/bots | 5–3900 target |
| botEloByColor | Non-adaptive solo/bots | Optional individual target per bot seat |
| materialMultiplier | Materialfish, Reversefish | 1–500 per point |
| minimumElo | Materialfish, Reversefish | 5–3900 (default 5) |
| maximumElo | Materialfish, Reversefish | 5–10000 (default 3900), ≥ minimum |
| startingMaterial | Reversefish | 1–100 (default 39) |
| chess960Index | Chess960 | null=random, or 0–959 deterministic start; mutually exclusive with custom FEN |
| allowCastling | Orthodox 8×8 modes (including adaptive & Chess960) | true/false |
| allowEnPassant | Orthodox 8×8 modes | true/false |
| pawnDoubleStep | Orthodox 8×8 modes | true/false |
| mandatoryCapture | Orthodox 8×8 modes | true/false; only among legal moves |
| promotion | Orthodox 8×8 & 4-player | any, queen, rook, bishop, knight |
| winCondition | Orthodox 8×8 modes | checkmate, checks, first-capture, queen-capture, first-promotion, king-center |
| checksToWin | Orthodox when winCondition=checks; Three Check | 1–10 |
| promotionRank | 4-player | 6–14 relative to each player's army; default 8 |
| stalemateEndsGame | 4-player | false=remove stalemated army; true=draw whole match |
| fen (top-level) | 8×8 modes | valid FEN for that mode; incompatible with explicit Chess960 index |

Non-orthodox modes (Atomic, Antichess, Crazyhouse, King of the Hill, Horde, Racing Kings) retain their distinctive core rules; they all have clocks, move limits, custom positions and bot targets, and Three Check has an adjustable check count. Do not present incompatible options for them.

Materialfish target = max(minimumElo, min(maximumElo, botMaterial × materialMultiplier)), with zero material exactly minimumElo. Reversefish target uses (startingMaterial − botMaterial) × materialMultiplier, clamped to min/max. If you want more than 3900, increase maximumElo as well as the multiplier. Targets are not calibrated ratings. Native fallback uses legal one-ply scoring and randomization; the browser Stockfish option approximates normal target strength, subject to Stockfish's actual UCI_Elo range. For custom move/win rules incompatible with Stockfish, the returned game.engine is unreal-bot. Use it as the source of truth rather than assuming mode.engine.

| blunderChance | Gamblefish | integer 0–100; default 10% |
| guessNumber | Guessyfish | required integer 1–10000 (no default) |

Guessyfish has fixed 800/1200 targets; other personalities start with their specified target and support ordinary custom bot targets.

## Create example

POST /v1/games, authenticated Bearer token:

    {
      "mode":"chess960",
      "kind":"bots",
      "settings":{
        "chess960Index":518,
        "timeSeconds":300,
        "incrementSeconds":2,
        "botElo":1500,
        "botEloByColor":{"white":1200,"black":1800}
      }
    }

For Materialfish:

    {
      "mode":"materialfish",
      "kind":"solo",
      "settings":{"materialMultiplier":200,"maximumElo":8000,"minimumElo":5}
    }

The returned game includes normalized settings, botTargets (map for every bot color), engine, clocks (map of remaining milliseconds, null for untimed), serverNow (epoch ms), turnStartedAt, and checkCounts if applicable. Existing targetElo is set when there is exactly one bot. Invalid or unsupported settings return 400 invalid_settings. Unknown keys are rejected instead of silently ignored. Never modify normalized settings client-side to simulate a rule change; create a new game instead.

## Clock behavior

Clocks are persisted and enforced by the Worker using server time. Timed games start immediately in solo/bots and when the second human joins a human invite. On each successful legal turn, the mover's elapsed time is deducted and increment added atomically with the move's revision. Invalid moves do not reset the clock. On a read of an active game or any attempted game action, expired clocks are adjudicated. Two-player timeout finishes the game; four-player timeout removes that army and advances to the next surviving player. A conventional chess flag with insufficient mating material is a draw. Timeout elimination may increment revision, so refresh on 409.

The returned clock snapshot is already calculated as of serverNow. Client rendering should subtract time elapsed since receipt from only the active color, not subtract turnStartedAt again. On zero, re-fetch the game to obtain the authoritative outcome. Polling should stop when the match finishes. Pausing a bot loop pauses automated moves, not a timed match's chess clock; use untimed games for pauseable spectator sessions. A timeout is settled when accessed, not via a continuously running server timer; four-player's next clock starts when the elimination is adjudicated.

New reasons: timeout, timeout_draw, king_center. In 4-player, timeout can appear as a history event with uci="timeout", a readable san, and eliminated array. Treat that event as a state change, not a board move. Last survivor can win after an elimination.

## Deploying a backend update

Apply migration 0002_game_settings.sql before deploying v0.3.0. It adds columns with backward-compatible defaults; it does not delete or recreate accounts or games.

    cd backend
    npm ci
    npx wrangler d1 migrations apply unrealchess --local
    npm test
    npm run dev

For production, from the already configured backend, npx wrangler d1 migrations apply unrealchess --remote then npx wrangler deploy. Preserve actual D1 ID, custom route and Worker secrets; don't replace configured wrangler.jsonc with a placeholder.

Validation: 33 unit checks and 95 HTTP integration checks using disposable D1, including real clock expiry and four-player flag fall. Cloudflare dry run completed; production has not been deployed.
