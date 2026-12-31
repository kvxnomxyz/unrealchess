// Opening names, and the two ratings that need more than one move to decide. No DOM here, so tests can import it.
// Openings are looked up by position, so a different move order finds the same name.
export function positionKey(fen) {
  let n = 0x811c9dc5; for (const c of fen.split(' ', 2).join(' ')) n = Math.imul(n ^ c.charCodeAt(0), 0x01000193) >>> 0; return n.toString(36);
}
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w ';
let list = null;
// For each move: the opening name known so far, or null once the game has left the book.
export async function openingsOf(game) {
  if (game.engine !== 'stockfish' || !game.startFen.startsWith(START)) return [];
  list ??= fetch(new URL('../assets/openings.json', import.meta.url)).then(r => { if (!r.ok) throw Error('Openings unavailable'); return r.json(); }).catch(e => { list = null; throw e; });
  const { names, book } = await list, out = []; let name = '';
  for (const m of game.history) { const i = book[positionKey(m.fen)]; if (i === undefined) break; if (i >= 0) name = names[i]; out.push(name); }
  return out;
}

// The saved review rates each move alone. Book moves and missed chances need the moves around it.
export function kindsOf(game, rows, openings) {
  return rows.map((r, i) => {
    const k = r.classification, prev = rows[i - 1], bad = k === 'mistake' || k === 'blunder';
    if (i < openings.length && !bad && k !== 'checkmate') return 'book';
    if (bad && game.boardSize === 8 && (prev?.classification === 'mistake' || prev?.classification === 'blunder') && r.bestCp >= 150 && r.playedCp >= -100) return 'miss';
    return k;
  });
}
