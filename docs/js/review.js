// Post-game engine review: runs in the browser, saves through the API.
import { api } from './api.js';
import { h, svg, fill, cap, showError, toast } from './ui.js';
import { reviewGame } from '../unrealchess-review/engine.mjs';
import { normalizeReview } from '../unrealchess-review/classify.mjs';

export const GLYPH = { checkmate: '#', forced: '=', brilliant: '!!', tricky: '!?', great: '!', best: '*', excellent: '+', good: '·', inaccuracy: '?!', mistake: '?', blunder: '??', event: '-' };
const MEANING = {
  checkmate: 'The move that ended the game.', forced: 'The only legal move.', brilliant: 'A sacrifice that works.', tricky: 'Sound, with only one good answer.', great: 'Clearly better than every other move.',
  best: 'The engine agrees.', excellent: 'Almost as good as the best move.', good: 'A little weaker than the best move.', inaccuracy: 'Gave away a small edge.', mistake: 'Gave away a clear edge.', blunder: 'Gave away a lot.', event: 'Not a move: a player ran out of time.'
};
const score = (cp, mate) => mate ? (mate > 0 ? 'mate in ' : 'mated in ') + Math.abs(mate) : Math.abs(cp) >= 29000 ? (cp > 0 ? 'winning mate' : 'getting mated') : (cp > 0 ? '+' : '') + (cp / 100).toFixed(1);

export function reviewPanel(box, tail, game, { go, onData, close }) {
  const native = !(game.engine === 'stockfish' && game.boardSize === 8);
  const state = { data: null, stop: () => run?.abort(), select };
  let run = null, detail = null, cursor = null, gone = false; state.stop = () => { gone = true; run?.abort(); };
  const head = () => h('div', { class: 'review-head' }, h('h2', {}, 'Review'), h('button', { class: 'btn', type: 'button', onclick: close }, 'Close review'));

  function offer(note) {
    fill(tail);
    const depth = h('select', { id: 'depth' }, [[8, 'Quick (8)'], [11, 'Normal (11)'], [14, 'Deep (14)'], [18, 'Deepest, slow (18)']].map(([v, t]) => h('option', { value: String(v), selected: v === 11 }, t)));
    fill(box, head(), note && h('p', { class: 'form-error', role: 'alert' }, note),
      h('p', {}, native ? 'These rules need our own variant engine. It looks one move ahead, so treat its scores as a rough guide.' : 'Stockfish 17.1 checks every move in your browser. Deeper takes longer.'),
      !native && h('label', { class: 'inline', for: 'depth' }, 'Search depth', depth), h('button', { class: 'btn primary', type: 'button', onclick: () => start(native ? 1 : Number(depth.value)) }, 'Check every move'));
  }
  async function start(depth) {
    run = new AbortController(); const bar = h('progress', { max: game.history.length, value: 0 }), text = h('p', { role: 'status' }, 'Starting the engine');
    fill(box, head(), text, bar, h('button', { class: 'btn', type: 'button', onclick: () => run.abort() }, 'Stop review'));
    try {
      const result = await reviewGame(game, { ...(native ? {} : { depth }), signal: run.signal, onProgress: p => { bar.value = p.completed; text.textContent = 'Checked ' + p.completed + ' of ' + p.total + ' moves'; } });
      let data;
      try { data = (await api('/v1/games/' + game.id + '/review', 'POST', result)).review; }
      catch (e) { data = normalizeReview(game, result); toast('Review finished, but it was not saved. ' + e.message, 'error'); }
      if (!gone) show(data);
    } catch (e) { if (!gone) offer(e.name === 'AbortError' ? null : 'The review failed: ' + e.message); }
  }
  function show(data) {
    state.data = data; const rows = data.moves, by = data.summary.byColor, two = game.boardSize === 8;
    detail = h('div', { class: 'detail', 'aria-live': 'polite' });
    const table = h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Side'), h('th', {}, 'Quality'), h('th', {}, 'Average loss'), h('th', {}, 'Tricky'))), h('tbody', {}, Object.entries(by).map(([c, s]) => h('tr', {}, h('th', { scope: 'row' }, cap(c)), h('td', {}, s.qualityScore.toFixed(1)), h('td', {}, s.averageLossCp >= 1000 ? 'over 10' : (s.averageLossCp / 100).toFixed(2)), h('td', {}, String(s.tricky))))));
    fill(box, head(), two && chart(rows), detail); fill(tail, h('div', { class: 'kinds' }, Object.keys(GLYPH).filter(k => data.summary.counts[k]).map(k => h('span', { class: 'k-' + k, title: MEANING[k] }, h('em', {}, GLYPH[k]), cap(k) + ' ' + data.summary.counts[k]))), table,
      h('p', { class: 'quiet' }, 'Quality is an UnrealChess estimate from 0 to 100, not a rating. ' + (native ? 'Variant engine, one move deep.' : 'Stockfish 17.1 Lite, depth ' + data.depth + '.')), h('button', { class: 'btn', type: 'button', onclick: () => offer() }, 'Run review again'));
    onData(); go(1);
  }
  // Evaluation after each move, from White's side.
  function chart(rows) {
    const n = rows.length, val = r => { const v = r.color === 'white' ? r.playedCp : -r.playedCp; return 50 - 46 * Math.tanh(v / 500); }, x = i => n === 1 ? 50 : i / (n - 1) * 100;
    const line = rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)} ${val(r).toFixed(2)}`).join('') + (n === 1 ? `L100 ${val(rows[0]).toFixed(2)}` : '');
    cursor = svg('line', { y1: 0, y2: 100, class: 'cursor' }); cursor.at = x;
    const g = svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg('path', { d: line + 'L100 100L0 100Z', class: 'area' }), svg('line', { x1: 0, x2: 100, y1: 50, y2: 50, class: 'zero' }), svg('path', { d: line, class: 'line' }), cursor);
    const el = h('figure', { class: 'chart' }, g, h('figcaption', {}, h('span', {}, 'Up: White is better'), h('span', {}, 'Down: Black is better')));
    g.addEventListener('pointerdown', e => { const r = g.getBoundingClientRect(); go(Math.round((e.clientX - r.left) / r.width * (n - 1)) + 1); }); return el;
  }
  function select(ply) {
    if (!state.data || !detail) return; const r = state.data.moves[ply - 1];
    if (cursor) { const v = cursor.at(Math.max(0, ply - 1)); cursor.setAttribute('x1', v); cursor.setAttribute('x2', v); }
    if (!r) { fill(detail, h('p', {}, 'Starting position. Step forward to see each move.')); return; }
    fill(detail, h('h3', { class: 'k-' + r.classification }, r.san + ' ', h('span', {}, cap(r.classification))), h('p', {}, MEANING[r.classification]),
      r.classification !== 'event' && h('p', {}, 'Score for ' + cap(r.color) + ': ' + score(r.playedCp, r.playedMate) + '.' + (r.bestMove !== r.uci ? ' The arrow shows ' + r.bestMove + ', scored ' + score(r.bestCp, r.bestMate) + '.' : '')));
  }
  fill(box, head(), h('p', { role: 'status' }, 'Looking for a saved review'));
  api('/v1/games/' + game.id + '/review').then(d => { if (!gone) d.review ? show(d.review) : offer(); }).catch(e => { if (!gone) { showError(e); offer(); } });
  return state;
}
