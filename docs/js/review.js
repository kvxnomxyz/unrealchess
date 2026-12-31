// Post-game engine review: runs in the browser, saves through the API.
import { api } from './api.js';
import { h, svg, fill, cap, showError, toast } from './ui.js';
import { reviewGame } from '../unrealchess-review/engine.mjs';
import { normalizeReview } from '../unrealchess-review/classify.mjs';
import { KINDS, moveIcon, notation } from './moves.js';
import { kindsOf } from './openings.js';

const score = (cp, mate) => mate ? (mate > 0 ? 'mate in ' : 'mated in ') + Math.abs(mate) : Math.abs(cp) >= 29000 ? (cp > 0 ? 'winning mate' : 'getting mated') : (cp > 0 ? '+' : '') + (cp / 100).toFixed(1);

export function reviewPanel(box, tail, game, { go, onData, close, openings }) {
  const native = !(game.engine === 'stockfish' && game.boardSize === 8);
  const state = { data: null, kinds: null, stop: () => run?.abort(), select };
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
  async function show(data) {
    const known = await openings(); if (gone) return;
    const rows = data.moves, by = data.summary.byColor, sides = Object.keys(by), two = game.boardSize === 8, kinds = kindsOf(game, rows, known);
    state.data = data; state.kinds = kinds; detail = h('div', { class: 'detail', 'aria-live': 'polite' });
    const count = (k, c) => rows.filter((r, i) => kinds[i] === k && r.color === c).length, avg = s => s.averageLossCp >= 1000 ? 'over 10' : (s.averageLossCp / 100).toFixed(2);
    const line = (name, cells, icon, k) => h('tr', k ? { class: 'ck-' + k, title: KINDS[k].why } : {}, h('th', { scope: 'row' }, h('span', {}, icon, name)), cells.map(v => h('td', {}, v)));
    const table = h('table', { class: 'tally' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, h('span', { class: 'sr' }, 'Rating')), sides.map(c => h('th', { scope: 'col' }, cap(c))))), h('tbody', {},
      line('Quality', sides.map(c => h('b', { class: 'quality' }, by[c].qualityScore.toFixed(1)))), line('Average loss', sides.map(c => avg(by[c]))),
      Object.keys(KINDS).filter(k => k !== 'event' && kinds.includes(k)).map(k => line(KINDS[k].label, sides.map(c => String(count(k, c))), moveIcon(k), k))));
    fill(box, head(), two && chart(rows, kinds), detail); fill(tail, table,
      h('p', { class: 'quiet' }, 'Quality is an UnrealChess estimate from 0 to 100, not a rating. ' + (native ? 'Variant engine, one move deep.' : 'Stockfish 17.1 Lite, depth ' + data.depth + '.')), h('button', { class: 'btn', type: 'button', onclick: () => offer() }, 'Run review again'));
    onData(); go(1);
  }
  // Evaluation after each move, from White's side.
  function chart(rows, kinds) {
    const n = rows.length, val = r => { const v = r.color === 'white' ? r.playedCp : -r.playedCp; return 50 - 46 * Math.tanh(v / 500); }, x = i => n === 1 ? 50 : i / (n - 1) * 100;
    const line = rows.map((r, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)} ${val(r).toFixed(2)}`).join('') + (n === 1 ? `L100 ${val(rows[0]).toFixed(2)}` : '');
    cursor = svg('line', { y1: 0, y2: 100, class: 'cursor' }); cursor.at = x;
    const g = svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none', 'aria-hidden': 'true' }, svg('path', { d: line + 'L100 100L0 100Z', class: 'area' }), svg('line', { x1: 0, x2: 100, y1: 50, y2: 50, class: 'zero' }), svg('path', { d: line, class: 'line' }), cursor,
      ...rows.flatMap((r, i) => ['brilliant', 'great', 'mistake', 'miss', 'blunder'].includes(kinds[i]) ? [svg('path', { d: `M${x(i).toFixed(2)} ${val(r).toFixed(2)}h.001`, class: 'spot ck-' + kinds[i] })] : []));
    const el = h('figure', { class: 'chart' }, g, h('figcaption', {}, h('span', {}, 'Up: White is better'), h('span', {}, 'Down: Black is better')));
    g.addEventListener('pointerdown', e => { const r = g.getBoundingClientRect(); go(Math.round((e.clientX - r.left) / r.width * (n - 1)) + 1); }); return el;
  }
  function select(ply) {
    if (!state.data || !detail) return; const r = state.data.moves[ply - 1];
    if (cursor) { const v = cursor.at(Math.max(0, ply - 1)); cursor.setAttribute('x1', v); cursor.setAttribute('x2', v); }
    if (!r) { fill(detail, h('p', {}, 'Starting position. Step forward to see each move.')); return; }
    const k = state.kinds[ply - 1], known = KINDS[k];
    fill(detail, h('h3', { class: 'ck-' + k }, moveIcon(k), h('span', {}, notation(r), ' ' + known.is)), h('p', {}, known.why),
      r.classification !== 'event' && h('p', {}, 'Score for ' + cap(r.color) + ': ' + score(r.playedCp, r.playedMate) + '.' + (k !== 'book' && r.bestMove !== r.uci ? ' The arrow shows ' + r.bestMove + ', scored ' + score(r.bestCp, r.bestMate) + '.' : '')));
  }
  fill(box, head(), h('p', { role: 'status' }, 'Looking for a saved review'));
  api('/v1/games/' + game.id + '/review').then(d => { if (!gone) d.review ? show(d.review) : offer(); }).catch(e => { if (!gone) { showError(e); offer(); } });
  return state;
}
