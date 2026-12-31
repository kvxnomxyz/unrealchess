import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess } from 'chessops/chess';
import { makeFen } from 'chessops/fen';
import { parseSan } from 'chessops/san';
import { openingsOf, kindsOf } from '../../docs/js/openings.js';

globalThis.fetch = async url => ({ ok: true, json: async () => JSON.parse(readFileSync(url, 'utf8')) });
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
function game(moves, extra = {}) {
  const pos = Chess.default(), history = moves.split(' ').map(san => { pos.play(parseSan(pos, san)); return { san, fen: makeFen(pos.toSetup()) }; });
  return { engine: 'stockfish', boardSize: 8, startFen: START, history, ...extra };
}
test('names the opening and stops where the game leaves the book', async () => {
  const names = await openingsOf(game('e4 e5 Nf3 Nc6 Bc4 Bc5 Ke2'));
  assert.equal(names.length, 6); assert.equal(names.at(-1), 'Italian Game: Giuoco Piano'); assert.equal(names[0], "King's Pawn Game");
});
test('a different move order finds the same opening', async () => {
  assert.equal((await openingsOf(game('d4 Nf6 c4 e6 Nc3 Bb4'))).at(-1), (await openingsOf(game('c4 e6 d4 Nf6 Nc3 Bb4'))).at(-1));
});
test('modes and start positions without a book get no names', async () => {
  assert.deepEqual(await openingsOf(game('e4 e5', { engine: 'unreal-bot' })), []);
  assert.deepEqual(await openingsOf(game('e4 e5', { startFen: START.replace('RNBQKBNR', 'BNRQKNRB') })), []);
});
test('book replaces ordinary ratings but never hides a bad move', () => {
  const rows = ['best', 'good', 'blunder', 'best'].map(classification => ({ classification, bestCp: 0, playedCp: 0 }));
  assert.deepEqual(kindsOf({ boardSize: 8 }, rows, ['a', 'a', 'a']), ['book', 'book', 'blunder', 'best']);
});
test('a miss follows an opponent error, throws the chance away and is not itself losing', () => {
  const pair = (first, bestCp, playedCp, boardSize = 8) => kindsOf({ boardSize }, [{ classification: first }, { classification: 'blunder', bestCp, playedCp }], [])[1];
  assert.equal(pair('blunder', 500, 0), 'miss'); assert.equal(pair('best', 500, 0), 'blunder');
  assert.equal(pair('mistake', 500, -400), 'blunder'); assert.equal(pair('mistake', 100, -90), 'blunder'); assert.equal(pair('blunder', 500, 0, 14), 'blunder');
});
