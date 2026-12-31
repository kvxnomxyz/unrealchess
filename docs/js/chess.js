// Display-only parsing. The server decides every rule; nothing here judges legality.
const ROLE = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const roleOf = c => ROLE[c.toLowerCase()];
export const FILES = 'abcdefghijklmn';

export function parseMove(uci) {
  if (!uci || uci === 'timeout') return null;
  let m = /^([PNBRQ])@([a-h][1-8])$/.exec(uci);
  if (m) return { drop: roleOf(m[1]), to: m[2], uci };
  m = /^([a-n]\d{1,2})-([a-n]\d{1,2})([qrbnk]?)$/.exec(uci) || /^([a-h][1-8])([a-h][1-8])([qrbnk]?)$/.exec(uci);
  return m ? { from: m[1], to: m[2], promotion: m[3] ? roleOf(m[3]) : null, uci } : null;
}

export function parseFen(fen) {
  if (fen.startsWith('4pc:')) { const d = JSON.parse(fen.slice(4)); return { board: d.board, turn: d.turn, pockets: null }; }
  const [placement, turn] = fen.split(' '), board = {};
  const [rows, pocket] = placement.split('[');
  rows.split('/').slice(0, 8).forEach((row, r) => {
    let x = 0, last = null;
    for (const c of row) {
      if (c === '~') { if (last) board[last].promoted = true; }
      else if (/\d/.test(c)) x += Number(c);
      else { last = FILES[x++] + (8 - r); board[last] = { color: c === c.toLowerCase() ? 'black' : 'white', role: roleOf(c) }; }
    }
  });
  let pockets = null;
  if (pocket !== undefined) {
    const empty = () => ({ pawn: 0, knight: 0, bishop: 0, rook: 0, queen: 0 });
    pockets = { white: empty(), black: empty() };
    for (const c of pocket.replace(']', '')) if (/[pnbrq]/i.test(c)) pockets[c === c.toLowerCase() ? 'black' : 'white'][roleOf(c)]++;
  }
  return { board, turn: turn === 'b' ? 'black' : 'white', pockets };
}

// The full position after `ply` half-moves.
export function positionAt(game, ply) {
  const entry = ply > 0 ? game.history[ply - 1] : null, pos = parseFen(entry ? entry.fen : game.startFen);
  const immortal = entry?.botStateAfter?.immortalSquare;
  if (immortal && pos.board[immortal]?.role === 'pawn') pos.board[immortal].immortal = true;
  return { ...pos, move: entry, check: !!entry?.check };
}

const REASONS = {
  checkmate: 'by checkmate', stalemate: 'by stalemate', insufficient_material: 'not enough pieces left to win', variant_win: 'by the rules of this mode',
  fifty_move: '50 moves without progress', threefold_repetition: 'the position came up three times', move_limit: 'the move limit was reached',
  resigned: 'by resignation', first_capture: 'with the first capture', queen_captured: 'by taking the queen', first_promotion: 'with the first promotion',
  check_limit: 'by giving enough checks', king_center: 'by reaching the centre', last_survivor: 'as the last army standing', timeout: 'on time', banned: 'because the opponent was banned', timeout_draw: 'time ran out, but the other side could not win'
};
export function resultText(g) {
  if (g.reason === 'cancelled') return 'Game stopped';
  const why = REASONS[g.reason] || String(g.reason || '').replaceAll('_', ' ');
  if (!g.winner) return 'Draw: ' + why.replace(/^by /, '');
  return g.winner[0].toUpperCase() + g.winner.slice(1) + ' wins ' + why;
}

// Start positions for the preview board. The server still creates the real one.
const ROWS = { horde: 'rnbqkbnr/pppppppp/8/1PP2PP1/PPPPPPPP/PPPPPPPP/PPPPPPPP/PPPPPPPP', racingkings: '8/8/8/8/8/8/krbnNBRK/qrbnNBRQ' };
export function previewOf(mode) {
  if (mode.boardSize !== 14) return { size: 8, valid: null, ...parseFen(mode.start || (ROWS[mode.rules] || 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR') + ' w - - 0 1') };
  const board = {}, valid = [], at = (x, y) => FILES[x] + (y + 1);
  for (let x = 0; x < 14; x++) for (let y = 0; y < 14; y++) if (!((x < 3 || x > 10) && (y < 3 || y > 10))) valid.push(at(x, y));
  mode.colors.forEach((color, c) => ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'].forEach((role, i) => {
    for (const [y0, r] of [[0, role], [1, 'pawn']]) { let x = i + 3, y = y0; for (let n = 0; n < c; n++) [x, y] = [y, 13 - x]; board[at(x, y)] = { color, role: r }; }
  }));
  return { size: 14, valid, board };
}
