# UnrealChess v0.5.0 — five personality bots

There are now 37 playable mode entries. Each of these five is a single-player game against a distinct bot, not an online/rated matchmaking mode. The listed ELOs are target strength settings, not measured player ratings. Stockfish uses supported UCI_Elo settings (1320–3190); below that range use an explicitly approximate weaker/random blend. Native fallback has no calibrated rating.

| Mode ID | Default target | Behavior |
|---|---:|---|
| brilliantfish | 2000 | Search every legal engine candidate at chosen depth; prioritize a detected sound material sacrifice over the normal target-strength selection. |
| premovefish | 2000 | Commit a black-piece move while White is thinking; if still legal after White moves, execute it before any fresh analysis. If canceled by the opponent's move, use legal fallback. |
| trickyfish | 2000 | Search every legal candidate; prioritize a detected sound move leaving a uniquely strong defensive reply. |
| gamblefish | 1650 | Roll each black turn, once; on trigger choose the lowest-evaluated legal candidate using actual Stockfish. With no available blunder, choose the worst legal move. |
| guessyfish | 800 → 1200 | Guess one uniformly random integer 1–10000 each bot turn until matching the user's secret number. Upgrade permanently on exact match, enchant one existing Black pawn (most advanced, tie by file), if any exists. |

Brilliant and Tricky are the engine heuristics used by our game review, not proprietary Chess.com classifications. A sound move has at most 45 CP loss. A brilliant sacrifice trades away a non-pawn piece worth at least 200 points more than the piece taken, and the strongest reply recaptures it; the move must remain sound. A tricky move is sound and creates a gap of at least 125 points between the best and second-best opponent replies. Browser Stockfish examines all legal root candidates at depth 8 by default, then the opponent's replies. "If it can" means if a qualifying move is found at this engine search depth, not a proof over all future chess permutations. If none, choose a normal target-strength engine move.

## Guessyfish actual rules (not visual only)

POST /v1/games:

    {"mode":"guessyfish","kind":"solo","settings":{"guessNumber":42}}

The number is required and must be 1–10000 inclusive. Each new Black turn receives one uniform guess; refreshing or repeating a failed request cannot cause extra guesses. The match happens once, and the target switches permanently from 800 to 1200. If Black still has a pawn, the server enchants the most advanced existing pawn. It can move, capture, and check normally. Neither ordinary capture nor en passant may remove it; the opponent's legal move list omits attacks capturing that pawn. If its immunity prevents every legal defense, normal checkmate/stalemate logic applies. The pawn can promote only to knight, bishop, or rook; after promotion it loses immortality permanently. No replacement immortal pawn is created. If no pawn exists at the moment of matching, the upgrade still applies.

The server returns board[square].immortal=true only on the enchanted pawn. Render an unmistakable glow and allow exactly the server-listed promotion moves. The game state exposes botState.lastGuess, guesses, matched, immortalSquare, targetElo and historical botStateAfter snapshots. Guessyfish uses native variant rules while enchanted, because orthodox Stockfish does not understand immortality. Review uses the native variant engine for Guessyfish so historical immunity remains accurate.

## Gamblefish actual settings

    {"mode":"gamblefish","kind":"solo","settings":{"blunderChance":10}}

Integer 0–100; default 10. botState.pendingBlunder is set once as the bot turn begins, with a cryptographically uniform roll. At 0% there are no deliberate gambles, and at 100% every turn uses the worst legal candidate. Genuine engine loss ≥300 CP is marked gamble-blunder by the browser engine. If a legal blunder is impossible, use the worst available move; don't invent a blunder on a forced-move turn. Server fallback does a legal native worst-move evaluation if no browser move is supplied.

## Browser integration for Claude

The review assets directory includes personality-bots.mjs:

    import {pickPersonalityMove,planPersonalityPremove} from './unrealchess-review/personality-bots.mjs';

    // When game.isBotTurn && game.personality:
    const choice = await pickPersonalityMove(game, {signal});
    const next = await api('/v1/games/'+game.id+'/bot','POST',
      {revision:game.revision,...choice});

Do not submit personality bot moves via /move; that is rejected during a bot's turn. When native-only rules apply the helper returns {} and the server chooses the legal personality move. Browser-supplied analysis is still legal-move validated, and is not an attested evaluation or rating. Other regular bots continue to use existing engine or /bot logic.

Premovefish: during a human turn, asynchronously predict the human move and Stockfish's Black reply, then submit it before the human moves:

    const uci = await planPersonalityPremove(game, {signal});
    if (uci && currentGame.id===game.id && currentGame.revision===game.revision)
      await api('/v1/games/'+game.id+'/premove','POST',{revision:game.revision,uci});

The server already precommits a native plan, so instant human moves and reloads still have one. A stronger browser plan can replace it before the turn changes. The committed move is hidden until White has played. A valid committed move overrides even a different browser decision; an invalid move is canceled and a new legal move selected. A legal premove can be animated immediately; docs/bot-loop.mjs uses delay 0 for the already committed legal move. Display botState.premoveQueued during the human turn, not the hidden move itself.

## Deploying

Apply migration 0004_bot_personalities.sql before deploying v0.5.0. It adds a nullable state column (existing game records remain unchanged). The update contains updated backend and docs/unrealchess-review assets only; leave site HTML, Cloudflare configuration and credentials untouched. All 37 modes pass rules/engine tests, 52 unit and 143 local Worker HTTP checks, including successful live public imports.
