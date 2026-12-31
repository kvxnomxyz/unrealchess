# UnrealChess 0.2.0 — 37 playable modes

The authoritative mode IDs and supported opponent types are GET /v1/modes. **Human** refers to two online humans; **Solo** is you vs bot(s); **Bots** is a watch-only bot-vs-bot session. All games are unrated. Every mode has a legal native fallback bot; use browser Stockfish where the API advertises stockfish, in particular the adaptive Materialfish modes. This fallback does not claim a Stockfish rating.

## Core modes (17)

| ID | Name | Human | Solo | Bots | Rules |
|---|---|---|---|---|---|
| standard | Classic Chess | ✓ | ✓ | ✓ | Standard moves/checkmate |
| materialfish | Materialfish | — | ✓ | — | Bot material ×100, lone king target 5 |
| reversefish | Reversefish | — | ✓ | — | Starts target 5, strengthens as pieces disappear |
| brilliantfish | Brilliantfish | — | ✓ | — | 2000 target; prioritize engine-found sound sacrifices |
| premovefish | Premovefish | — | ✓ | — | 2000 target; precommitted moves |
| trickyfish | Trickyfish | — | ✓ | — | 2000 target; prioritize difficult replies |
| gamblefish | Gamblefish | — | ✓ | — | 1650 target; configurable forced blunder chance |
| guessyfish | Guessyfish | — | ✓ | — | 800→1200 target; exact guess enchants a pawn |
| atomic | Atomic | ✓ | ✓ | ✓ | Captures explode surrounding pieces |
| antichess | Antichess | ✓ | ✓ | ✓ | Mandatory capture; lose pieces to win |
| crazyhouse | Crazyhouse | ✓ | ✓ | ✓ | Captured pieces return as drops |
| king-of-the-hill | King of the Hill | ✓ | ✓ | ✓ | Reach center with king |
| three-check | Three Check | ✓ | ✓ | ✓ | Three checks to win |
| horde | Horde | ✓ | ✓ | ✓ | Pawn army vs regular army |
| racing-kings | Racing Kings | ✓ | ✓ | ✓ | Race kings to eighth rank; no check |
| chess960 | Chess960 | ✓ | ✓ | ✓ | Randomized valid Fischer positions |
| four-player | 4 Player Chess | — | ✓ (1v3) | ✓ (4 bots) | 14×14 free-for-all, royal kings, elimination and last-survivor win |

Four-player is UnrealChess's own last-survivor ruleset. Turns red → blue → yellow → green, rotated pawns, promotion on each player's eighth rank, no castling/en passant. Checkmate or stalemate eliminates that army when its turn arrives, pieces removed; last surviving army wins. Four-player moves use d2-d4, not conventional UCI. See API.md for board and bot scheduling format.

## 20 extra games

Every mode below offers Human, Solo, and Bots. These include established rule variants/odds and UnrealChess-original arcade variations. Original variant rules are self-contained here rather than copied from other sites.

| # | ID | Name | Rules |
|---|---|---|---|
| 1 | no-castling | No Castling | Standard except both castling rights removed |
| 2 | no-en-passant | No En Passant | No en passant |
| 3 | single-step | Single-Step Pawns | Pawns cannot use a double-step |
| 4 | must-capture | Mandatory Capture | If any legal capture exists, it must be selected; checks still matter |
| 5 | one-check | First Check | First check wins |
| 6 | five-check | Five Check | Five checks or checkmate wins, with objective counts tracked |
| 7 | first-blood | First Blood | First capture wins |
| 8 | queen-hunt | Queen Hunt | Capture enemy queen or checkmate |
| 9 | promotion-race | Promotion Race | First promotion or checkmate wins |
| 10 | knight-promotion | Knight Promotion | Promote to knights only |
| 11 | queen-promotion | Queen Promotion | Promote to queens only |
| 12 | knight-army | Knight Army | Seven knights and a king on each back rank |
| 13 | bishop-army | Bishop Army | Seven bishops and a king on each back rank |
| 14 | rook-army | Rook Army | Seven rooks and a king on each back rank |
| 15 | queenless | Queenless Chess | Both sides start without queens |
| 16 | pawn-endgame | Pawns & Kings | Eight pawns and one king per side |
| 17 | knight-odds | Knight Odds | White starts without b1 knight |
| 18 | rook-odds | Rook Odds | White starts without a1 rook |
| 19 | queen-odds | Queen Odds | White starts without queen |
| 20 | dunsany | Dunsany Pawn Army | 32 white pawns vs regular army; Black moves first, Horde victory rules |

### Research references

- [Chess.com No Castling](https://www.chess.com/terms/no-castling-chess)
- [Chess.com variant descriptions and Fischer Random](https://support.chess.com/en/articles/8583983-how-do-i-play-chess-variants)
- [Chess.com four-player board and variants](https://support.chess.com/en/articles/8614233-4-player-chess-4pc) — reference for board concept, not exact UnrealChess scoring.
- [Chessops](https://github.com/niklasf/chessops) — authoritative orthodox and seven supported variant rules.
