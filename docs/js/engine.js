// Browser Stockfish for regular bot turns. Personality bots use the bundled personality-bots.mjs.
import { createUciEngine, workerTransport } from '../unrealchess-review/engine.mjs';
export { pickPersonalityMove, planPersonalityPremove } from '../unrealchess-review/personality-bots.mjs';

const random = list => list[Math.floor(Math.random() * list.length)];

export class BotEngine {
  constructor() { this.engine = null; this.ready = null; this.abort = null; }
  close() { this.abort?.abort(); this.engine?.close(); this.engine = this.ready = this.abort = null; }
  async start(chess960) {
    if (!this.engine) {
      this.abort = new AbortController();
      this.engine = createUciEngine(workerTransport(), this.abort.signal);
      this.ready = this.engine.init(chess960);
    }
    await this.ready; return this.engine;
  }
  // Targets are approximate. Stockfish's own limiter only covers 1320 to 3190.
  async pick(game) {
    const legal = game.legalMoves, target = game.botTargets?.[game.turn] ?? game.targetElo ?? 1500;
    if (legal.length === 1) return legal[0];
    if (target <= 5 || (target < 1320 && Math.random() > (target - 5) / 1315)) return random(legal);
    const engine = await this.start(!!game.uciChess960);
    // Above the limiter's range: full skill, searching deeper as the target rises.
    await engine.strength(target > 3190 ? null : target);
    const depth = target > 3190 ? Math.min(15, 12 + Math.floor((target - 3190) / 350)) : target < 1320 ? 6 : 10;
    const lines = await engine.search(game.startFen, game.history.map(m => m.uci), { depth, multiPV: 1, only: legal });
    if (!legal.includes(lines[0]?.uci)) throw Error('Stockfish did not return a legal move.');
    return lines[0].uci;
  }
}
