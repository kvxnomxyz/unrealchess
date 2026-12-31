// Placement games and online matchmaking. The server owns every rating; this only plays, analyses and asks.
import { api, getSession, updateAccount, loadModes, modeById, modeName, lastSearch, POOL_NAME } from './api.js';
import { h, fill, piece, toast, showError, plural, sound, cap } from './ui.js';
import { Board } from './board.js';
import { previewOf } from './chess.js';
import { reviewGame } from '../unrealchess-review/engine.mjs';
import { authDialog } from './pages.js';

const CLOCKS = [['3+2', '3 + 2', 'Blitz'], ['10+0', '10 min', 'Rapid'], ['15+10', '15 + 10', 'Rapid']];
const PIECES = ['pawn', 'knight', 'rook'];
const syncRating = r => { if (r && getSession() && (getSession().account.rating !== r.rating || getSession().account.modRating !== r.mod.rating)) updateAccount({ rating: r.rating, modRating: r.mod.rating }); };
const needsAccount = (root, title, text, again) => {
  const guest = getSession()?.account.guest;
  fill(root, h('section', { class: 'empty page' }, h('h1', {}, title), h('p', {}, text + (guest ? ' Guests can play everything else.' : '')), h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: async () => { await authDialog(null, 'register'); again(); } }, 'Create account'), !guest && h('button', { class: 'btn', type: 'button', onclick: async () => { await authDialog(); again(); } }, 'Sign in'))));
};

export function placementPage(root, _, { navigate }) {
  let dead = false; const life = new AbortController();
  if (!getSession() || getSession().account.guest) { needsAccount(root, 'Get your rating', 'You need an account to have a rating.', () => { if (!dead) navigate('#/placement', true); }); return () => { dead = true; }; }
  const steps = h('ol', { class: 'steps' }), foot = h('div', { class: 'steps-foot' }), head = h('div');
  fill(root, h('section', { class: 'page placement' }, head, steps, foot)); fill(foot, h('p', { class: 'quiet', role: 'status' }, 'Loading your placement games'));

  const RESULT = { win: 'You won', draw: 'Draw', loss: 'You lost' };
  function paint(s) {
    fill(head, h('h1', {}, s.rating ? 'Your rating is ' + s.rating.start : 'Find your rating'), h('p', { class: 'lead' }, s.rating ? 'It comes from the quality of your moves and your three results. Regular ELO and Mod ELO both start here. Classic games move the first, every other mode moves the second.' : 'Play three games against Stockfish, each stronger than the last. There is no clock. Then we analyse your moves and give you an UnrealChess rating.'));
    fill(steps, s.games.map((g, i) => h('li', { class: g.status === 'finished' ? 'done' : '' }, piece('white', PIECES[i]), h('div', {}, h('b', {}, 'Stockfish ' + g.elo), h('span', {}, g.status === 'active' ? 'In progress' : g.result ? RESULT[g.result] + (g.averageLoss !== null && g.averageLoss !== undefined ? ', average loss ' + (g.averageLoss / 100).toFixed(2) + ' pawns a move' : '') : 'Not played yet')), g.gameId && g.status === 'finished' && h('a', { class: 'btn', href: '#/game/' + g.gameId }, 'Look back'))));
  }
  async function load() {
    try {
      let s = await api('/v1/placement', 'GET', undefined, { signal: life.signal }); if (dead) return; paint(s);
      for (const g of s.rating ? [] : s.games.filter(g => g.status === 'finished' && !g.analysed)) {
        const text = h('p', { role: 'status' }, 'Analysing your game against Stockfish ' + g.elo), bar = h('progress', { max: 1, value: 0, 'aria-label': 'Analysis' }); fill(foot, text, bar);
        const game = await api('/v1/games/' + g.gameId, 'GET', undefined, { signal: life.signal });
        const result = await reviewGame(game, { depth: 10, signal: life.signal, onProgress: p => { bar.max = p.total; bar.value = p.completed; } });
        await api('/v1/games/' + g.gameId + '/review', 'POST', result, { signal: life.signal });
        s = await api('/v1/placement', 'GET', undefined, { signal: life.signal }); if (dead) return; paint(s);
      }
      syncRating(s.rating);
      if (s.rating) { fill(foot, h('div', { class: 'row' }, h('a', { class: 'btn primary big', href: '#/online' }, 'Find an opponent'), h('a', { class: 'btn big', href: '#/modes' }, 'Browse modes'))); return; }
      const next = s.games.find(g => g.status !== 'finished'), go = h('button', { class: 'btn primary big', type: 'button', onclick: async () => {
        go.disabled = true; try { navigate('#/game/' + (await api('/v1/placement', 'POST', {})).id); } catch (e) { showError(e); go.disabled = false; }
      } }, (next.status === 'active' ? 'Carry on with game ' : 'Start game ') + (next.slot + 1) + ' of 3');
      fill(foot, h('div', { class: 'row' }, go, h('a', { class: 'btn big', href: '#/modes' }, 'Do this later')), h('p', { class: 'quiet' }, 'You only need this for rated games. Everything else is open now.'));
    } catch (e) { if (dead || e.name === 'AbortError') return; fill(foot, h('p', { class: 'form-error', role: 'alert' }, 'That did not work: ' + e.message), h('button', { class: 'btn primary', type: 'button', onclick: load }, 'Try again')); }
  }
  load(); return () => { dead = true; life.abort(); };
}

export function onlinePage(root, start, { navigate, setTitle }) {
  let dead = false, searching = null, timer = 0, clock = 0; const again = () => { if (!dead) navigate('#/online', true); };
  const parts = (start || '').split('/'), auto = CLOCKS.find(c => parts.includes(c[0]))?.[0]; let mode = parts.find(x => x && !x.includes('+')) || 'standard';
  if (start) history.replaceState(null, '', '#/online');
  if (!getSession() || getSession().account.guest) { needsAccount(root, 'Play online', 'You need an account to play rated games.', again); return () => { dead = true; }; }
  const board = new Board(), panel = h('div', { class: 'online' }), a = getSession().account;
  const seat = (name, color, note) => h('div', { class: 'plate' }, h('span', { class: 'avatar' }, piece(color, 'pawn')), h('div', { class: 'who' }, h('div', { class: 'name' }, h('b', {}, name), h('span', {}, note || '')))), top = h('div', { class: 'plate-slot' }), low = h('div', { class: 'plate-slot' });
  fill(top, seat('Your opponent', 'black')); fill(low, seat(a.username, 'white', ''));
  fill(root, h('section', { class: 'game setup' }, h('div', { class: 'table' }, top, h('div', { class: 'board-row' }, h('div', { class: 'board-wrap' }, board.el)), low), h('aside', { class: 'side' }, h('div', { class: 'online-head' }, h('h1', {}, 'Play online'), h('p', {}, 'Someone near your rating, on any set of rules.')), panel)));
  const show = () => board.set({ ...previewOf(modeById(mode) || { boardSize: 8, rules: 'chess' }), legal: [], interactive: false }, { animate: false }); show();
  fill(panel, h('p', { class: 'quiet', role: 'status' }, 'Loading your rating'));

  let rating = null, mods = [];
  const isMod = () => mode !== 'standard', own = () => isMod() ? rating.mod : rating;
  const score = () => { const o = own(); return h('div', { class: 'my-rating' }, h('b', {}, String(o.rating)), h('div', {}, h('span', {}, isMod() ? POOL_NAME.mod : POOL_NAME.regular), h('span', {}, o.games ? plural(o.wins, 'win', 'wins') + ', ' + plural(o.losses, 'loss', 'losses') + ', ' + plural(o.draws, 'draw', 'draws') : 'No rated games yet'))); };
  function choose(error) {
    const pick = next => { mode = next; show(); choose(); };
    const tabs = h('div', { class: 'seg tabs pools', role: 'group', 'aria-label': 'Rating' }, [['standard', POOL_NAME.regular, rating.rating], ['mod', POOL_NAME.mod, rating.mod.rating]].map(([m, t, r]) => h('button', { type: 'button', 'aria-pressed': String((m === 'mod') === isMod()), onclick: () => { if ((m === 'mod') !== isMod()) { pick(m); panel.querySelector('.pools [aria-pressed=true]').focus(); } } }, h('b', {}, t), h('span', {}, String(r)))));
    const rules = isMod() && h('div', { class: 'field' }, h('label', { for: 'mod' }, 'Mod'), h('select', { id: 'mod', onchange: e => { pick(e.target.value); panel.querySelector('#mod').focus(); } }, h('option', { value: 'mod', selected: mode === 'mod' }, 'Any mod (fastest)'), mods.map(m => h('option', { value: m.id, selected: m.id === mode }, m.name))), h('p', { class: 'hint' }, mode === 'mod' ? 'You get what your opponent picked, or a random mod.' : modeById(mode)?.description));
    fill(low, seat(a.username, 'white', String(own().rating)));
    fill(panel, tabs, score(), rules, h('div', { class: 'field' }, h('span', { class: 'label' }, 'Pick a clock to start searching'), h('div', { class: 'clock-pick' }, CLOCKS.map(([v, t, kind]) => h('button', { type: 'button', onclick: () => search(v) }, h('b', {}, t), h('span', {}, kind))))), error && h('p', { class: 'form-error', role: 'alert' }, error), h('p', { class: 'quiet' }, isMod() ? 'Mod ELO counts every mode except Classic Chess. It has its own rating, apart from Regular ELO.' : 'Regular ELO counts Classic Chess only. The search starts close to your rating and widens while you wait.'));
  }
  function search(v) {
    lastSearch.mode = mode;
    const me = searching = { v }, began = performance.now(), time = h('time', {}, '0:00'), range = h('p', { role: 'status' }, 'Looking for an opponent'), wait = h('p', { class: 'quiet', hidden: true }, mode !== 'mod' && isMod() ? 'Nobody is searching for this mod right now. Cancel and choose "Any mod" for a faster game.' : 'Nobody near your rating is searching right now. You can keep waiting, or cancel and play a bot.');
    const label = CLOCKS.find(c => c[0] === v)[1], what = mode === 'mod' ? 'Any mod' : modeName(mode);
    fill(panel, score(), h('div', { class: 'searching' }, h('div', { class: 'hop', 'aria-hidden': 'true' }, piece('white', 'knight')), h('h2', {}, 'Searching'), h('b', {}, what + ', ' + label), time, range), wait, h('button', { class: 'btn big', type: 'button', onclick: cancel }, 'Cancel search'));
    clock = setInterval(() => { const s = Math.floor((performance.now() - began) / 1000); time.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, 500);
    (async function ask() {
      if (dead || searching !== me) return;
      try {
        const r = await api('/v1/matchmaking', 'POST', { clock: v, mode }); if (dead || searching !== me) return;
        if (r.status === 'matched') { found(r.gameId); return; }
        const text = r.range === null ? 'Any rating' : 'Ratings from ' + Math.max(100, r.rating - r.range) + ' to ' + (r.rating + r.range); if (range.textContent !== text) range.textContent = text;
        wait.hidden = r.waitedMs < 30000;
      } catch (e) { if (dead || searching !== me) return; if (e.code !== 'offline') { stop(); choose(e.message); return; } range.textContent = 'The connection dropped. Trying again'; }
      timer = setTimeout(ask, 2000);
    })();
  }
  function stop() { searching = null; clearTimeout(timer); clearInterval(clock); }
  function found(id) { stop(); sound('check'); toast('Opponent found. Good luck!'); navigate('#/game/' + id); }
  async function cancel() { stop(); choose(); try { const r = await api('/v1/matchmaking', 'DELETE'); if (r.gameId && !dead) found(r.gameId); } catch (e) { if (!dead) showError(e); } }
  (async () => {
    try {
      const [s, all] = await Promise.all([api('/v1/placement'), loadModes()]); if (dead) return; syncRating(s.rating); rating = s.rating;
      if (!rating) { const done = s.games.filter(g => g.status === 'finished').length; fill(panel, h('h2', {}, 'First, get your rating'), h('p', {}, done ? 'You have finished ' + done + ' of 3 placement games.' : 'Play three short games against Stockfish so we can match you with the right people.'), h('a', { class: 'btn primary big', href: '#/placement' }, done ? 'Carry on' : 'Play placement games')); return; }
      mods = all.modes.filter(m => m.human && m.id !== 'standard'); if (isMod() && mode !== 'mod' && !mods.some(m => m.id === mode)) mode = 'standard';
      show(); choose(); if (auto) search(auto);
    } catch (e) { if (!dead) fill(panel, h('p', { class: 'form-error', role: 'alert' }, e.message), h('button', { class: 'btn', type: 'button', onclick: again }, 'Try again')); }
  })();
  // Leaving the page stops the search. A match made in that instant is cancelled by the first-move limit.
  return () => { const was = searching; dead = true; stop(); if (was && getSession()) api('/v1/matchmaking', 'DELETE').catch(() => {}); };
}
