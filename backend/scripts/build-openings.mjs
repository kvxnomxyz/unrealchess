// Builds docs/assets/openings.json from the CC0 list at github.com/lichess-org/chess-openings.
// Usage: node scripts/build-openings.mjs <folder holding a.tsv to e.tsv>
import { readFileSync, writeFileSync } from 'node:fs';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { positionKey } from '../../docs/js/openings.js';

const MAX_PLIES = 20, names = [], ids = new Map(), book = {}, seen = new Map();
const mark = (pos, name) => {
  const fen = makeFen(pos.toSetup()), text = fen.split(' ').slice(0, 2).join(' '), key = positionKey(fen);
  if (seen.has(key) && seen.get(key) !== text) throw Error('Key collision: ' + text);
  seen.set(key, text); book[key] ??= -1;
  if (name) { if (!ids.has(name)) ids.set(name, names.push(name) - 1); book[key] = ids.get(name); }
};
for (const f of 'abcde') for (const row of readFileSync(`${process.argv[2]}/${f}.tsv`, 'utf8').trim().split('\n').slice(1)) {
  const [, name, pgn] = row.split('\t'), sans = pgn.split(' ').filter(t => !/^\d+\.+$/.test(t)), pos = Chess.default();
  if (sans.length > MAX_PLIES) continue;
  sans.forEach((san, i) => { const move = parseSan(pos, san); if (!move) throw Error('Bad move ' + san + ' in ' + name); pos.play(move); mark(pos, i === sans.length - 1 ? name : null); });
}
writeFileSync(new URL('../../docs/assets/openings.json', import.meta.url), JSON.stringify({ names, book }));
console.log(names.length + ' names, ' + seen.size + ' positions');
