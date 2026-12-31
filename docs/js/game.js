// The live game screen: polling, clocks, bot turns, move list and review.
import { api, loadModes, modeById, modeName, onSession, getSession, updateAccount, customFen, rememberFen, lastSearch, POOL_NAME } from './api.js';
import { h, fill, piece, avatar, icon, boardDialog, toast, showError, confirmDialog, copyText, cap, plural, sound, isMuted, setMuted } from './ui.js';
import { positionAt, parseMove, resultText } from './chess.js';
import { Board } from './board.js';
import { scene } from './scenes.js';
import { BotEngine, pickPersonalityMove, planPersonalityPremove } from './engine.js';
import { reviewPanel } from './review.js';
import { KINDS, moveIcon, notation, spent, scoreText } from './moves.js';
import { openingsOf } from './openings.js';

const ORDER = ['pawn', 'knight', 'bishop', 'rook', 'queen'];
const clockText = ms => { const s = Math.max(0, ms) / 1000, m = Math.floor(s / 60); return s < 20 ? s.toFixed(1) : m >= 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') + ':' + String(Math.floor(s % 60)).padStart(2, '0') : m + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };

export function gamePage(root, id, { navigate, setTitle }) {
  let game = null, received = 0, ply = null, sending = false, dead = false, pollTimer = 0, botTimer = 0, botBusy = false, botRun = true, botError = null, speed = 900, retries = 0, expiring = false, planFor = -1, review = null, reported = false, premove = null, openings = [];
  const life = new AbortController(), engine = new BotEngine();
  const board = new Board({ onMove: play, onSelect: () => paintPockets(), onPremove: m => { premove = m; render(); } });

  const plates = { top: h('div', { class: 'plate-slot' }), bottom: h('div', { class: 'plate-slot' }) }, side = h('div', { class: 'side-top' }), status = h('p', { class: 'status', role: 'status' }), info = h('div', { class: 'info' }), moves = h('div', { class: 'moves', tabindex: 0, 'aria-label': 'Moves' }), nav = h('div', { class: 'nav-moves' }), actions = h('div', { class: 'actions' });
  const live = h('div', { class: 'live-panel' }, info, moves, nav, actions), reviewBox = h('div', { class: 'review', hidden: true }), reviewTail = h('div', { class: 'review tail', hidden: true });
  const bar = h('div', { class: 'eval', hidden: true, role: 'img' }, h('i'), h('b')), corners = h('div', { class: 'corners' }), over = h('div', { class: 'over', hidden: true });
  fill(root, h('div', { class: 'game' }, h('div', { class: 'table' }, plates.top, h('div', { class: 'board-row' }, bar, h('div', { class: 'board-wrap' }, corners, board.el, over)), plates.bottom), h('aside', { class: 'side', 'aria-label': 'Game details' }, side, status, reviewBox, live, reviewTail)));
  fill(status, 'Loading the game');

  const current = () => ply === null ? game.history.length : ply;
  const isLive = () => ply === null || ply === game.history.length;

  function accept(next, { animate = true } = {}) {
    if (dead || next.id !== id || (game && next.revision < game.revision)) return;
    // An unchanged poll must not disturb a drag, a selection or an open promotion choice.
    if (game && next.revision === game.revision && next.status === game.status) { if (!sending) { game = next; received = performance.now(); expiring = false; } schedule(); return; }
    const first = !game, grew = game && next.history.length > game.history.length, ended = game?.status === 'active' && next.status === 'finished', started = game?.status === 'waiting' && next.status === 'active';
    game = next; received = performance.now(); expiring = false;
    if (first) { if (next.you === 'black') board.turns = 2; setTitle(modeName(next.mode)); }
    if (started) { toast('Your opponent joined. The game has started.'); sound('check'); }
    if (grew && isLive()) ply = null;
    if (ended) sound('end'); else if (grew) { const m = next.history.at(-1); if (m.color !== next.you) sound(next.check ? 'check' : m.capture ? 'capture' : 'move'); }
    if (game.status !== 'active') premove = null;
    if (ended && game.ratingChange?.[game.you]) updateAccount({ [game.pool === 'mod' ? 'modRating' : 'rating']: game.ratingChange[game.you].after });
    render(animate && !first); if (ended) gameOver(); if (first || grew) nameOpening();
    if (premove && game.humanCanMove) {
      const want = premove, uci = game.legalMoves.map(parseMove).filter(m => m?.from === want.from && m.to === want.to); premove = null;
      const m = uci.find(x => x.promotion === 'queen') || uci[0]; if (m) { play({ ...m, dragged: true }); return; }
      render();
    }
    schedule();
  }
  // The name is a nicety: without the list the moves still show.
  async function nameOpening() { const g = game, found = await openingsOf(g).catch(() => []); if (!dead && g.history.length === game.history.length) { openings = found; paintMoves(); } return found; }
  const refresh = async () => { try { accept(await api('/v1/games/' + id, 'GET', undefined, { signal: life.signal })); return true; } catch (e) { if (e.name === 'AbortError') return false; if (!game) fail(e); else if (e.code !== 'offline') showError(e); return false; } };
  function fail(e) {
    if (dead || !getSession()) return;
    fill(root, h('section', { class: 'empty page' }, h('h1', {}, e.status === 404 ? 'Game not found' : 'The game could not load'), h('p', {}, e.status === 404 ? 'It may belong to another account. Only its players can open it.' : e.message), h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => navigate('#/game/' + id, true) }, 'Try again'), h('a', { class: 'btn', href: '#/games' }, 'My games'))));
  }

  async function play(m) {
    if (sending || !game?.humanCanMove || !isLive()) return;
    sending = true; const g = game, pos = positionAt(g, g.history.length), next = { ...pos.board };
    // Show the move at once; the server's answer replaces it either way.
    if (m.from) { next[m.to] = { ...next[m.from], ...(m.promotion ? { role: m.promotion } : {}) }; delete next[m.from]; } else next[m.to] = { color: g.turn, role: m.drop };
    const castle = m.from && pos.board[m.from].role === 'king' && pos.board[m.to]?.color === g.turn;
    if (!castle) board.set({ size: g.boardSize, valid: g.validSquares, board: next, legal: [], last: m.uci, interactive: false }, { animate: !m.dragged });
    sound(pos.board[m.to] && !castle ? 'capture' : 'move');
    try { const done = await api('/v1/games/' + id + '/move', 'POST', { uci: m.uci, revision: g.revision }, { signal: life.signal }); sending = false; accept(done); }
    catch (e) { sending = false; if (e.name === 'AbortError') return; if (game === g) render(true); if (e.code === 'stale_revision' || e.code === 'not_active') await refresh(); else showError(e); schedule(); }
  }

  function schedule() {
    clearTimeout(pollTimer); clearTimeout(botTimer); if (dead || !game || game.status === 'finished') return;
    if (game.kind === 'human') {
      const wait = document.hidden ? 15000 : game.status === 'waiting' ? 2500 : game.humanCanMove ? 9000 : 1800;
      pollTimer = setTimeout(async () => { await refresh(); schedule(); }, wait); return;
    }
    if (game.isBotTurn && botRun && !botBusy && !botError) {
      const queued = game.personality === 'premove' && game.legalMoves.includes(game.botState?.plannedMove);
      botTimer = setTimeout(botTurn, game.kind === 'bots' ? speed : queued ? 220 : 450); return;
    }
    if (game.personality === 'premove' && game.humanCanMove && planFor !== game.revision) plan(game);
  }
  async function botTurn() {
    const g = game; botBusy = true; paintStatus();
    try {
      let next;
      if (g.personality) {
        // If the browser engine fails, an empty choice lets the server pick the bot's move.
        const choice = await pickPersonalityMove(g, { signal: life.signal }).catch(e => { if (e.name === 'AbortError') throw e; return {}; });
        if (stale(g)) return; next = await api('/v1/games/' + id + '/bot', 'POST', { revision: g.revision, ...choice }, { signal: life.signal });
      } else {
        let uci = null;
        if (g.engine === 'stockfish') uci = await engine.pick(g).catch(e => { if (e.name === 'AbortError') throw e; engine.close(); return null; });
        if (stale(g)) return;
        next = uci ? await api('/v1/games/' + id + '/move', 'POST', { revision: g.revision, uci }, { signal: life.signal }) : await api('/v1/games/' + id + '/bot', 'POST', { revision: g.revision }, { signal: life.signal });
      }
      retries = 0; botBusy = false; accept(next);
    } catch (e) {
      if (dead || e.name === 'AbortError') return;
      botBusy = false;
      if ((e.code === 'stale_revision' || e.code === 'not_active') && retries++ < 3 && await refresh()) return;
      botError = e.message; render(false);
    } finally { if (botBusy) { botBusy = false; schedule(); } }
  }
  const stale = g => dead || game.id !== g.id || game.revision !== g.revision || (g.kind === 'bots' && !botRun);
  async function plan(g) {
    planFor = g.revision;
    try { const uci = await planPersonalityPremove(g, { signal: life.signal }); if (uci && !dead && game.revision === g.revision && !sending) await api('/v1/games/' + id + '/premove', 'POST', { revision: g.revision, uci }, { signal: life.signal }); }
    catch { /* the server already holds its own premove */ }
  }

  function go(n) { const end = game.history.length; n = Math.max(0, Math.min(end, n)); ply = n === end && !review ? null : n; render(true); review?.select(n); }

  function render(animate = false) {
    if (!game || dead) return;
    const n = current(), pos = positionAt(game, n), now = isLive(), shown = now ? game.board : pos.board, row = review?.data?.moves[n - 1], kind = review?.kinds?.[n - 1];
    const turn = now ? game.turn : pos.turn, checked = now ? game.check : pos.check, king = checked && Object.entries(shown).find(([, p]) => p.role === 'king' && p.color === turn)?.[0], lm = parseMove(pos.move?.uci);
    board.set({
      size: game.boardSize, valid: game.validSquares, board: shown, legal: game.legalMoves, last: pos.move?.uci, check: king || null,
      interactive: now && game.humanCanMove && !sending, pre: now ? premove : null, premoveColor: now && game.status === 'active' && game.you && !game.humanCanMove && !botError ? game.you : null, best: row && kind !== 'book' && row.bestMove && row.bestMove !== row.uci ? row.bestMove : null,
      // The better move is an alternative to the played one, so it is only drawn, never played.
      mark: row && lm ? { sq: lm.to, kind } : null
    }, { animate });
    paintEval(row); paintPlates(pos); paintStatus(); paintInfo(); paintMoves(); paintActions();
  }

  const colors = () => modeById(game.mode)?.colors || Object.keys(game.players);
  function nameOf(c) { const p = game.players[c]; if (!p) return 'Waiting for a player'; const m = modeById(game.mode); return p.bot && m && !m.human && !m.bots ? m.name : p.username; }
  const signed = n => (n > 0 ? '+' : '') + n;
  function ratingOf(c, p) { const r = game.ratingChange?.[c]; return r ? r.after + ' (' + signed(r.change) + ')' : p.rating ?? ''; }
  const placed = () => game.placement !== null && game.placement !== undefined;
  function plate(c) {
    const p = game.players[c], out = game.eliminated?.find(e => e.color === c), target = game.botTargets?.[c], taken = {}, material = game.material;
    if (game.boardSize === 8) for (const m of game.history.slice(0, current())) if (m.color === c && m.capture) taken[m.capture] = (taken[m.capture] || 0) + 1;
    const other = c === 'white' ? 'black' : 'white', lead = game.boardSize === 8 && isLive() && !game.pockets ? material[c] - material[other] : 0;
    return h('div', { class: 'plate ' + c + (game.status === 'active' && game.turn === c ? ' turn' : '') + (out ? ' out' : ''), 'data-color': c },
      p ? avatar(p) : h('span', { class: 'avatar' }),
      h('div', { class: 'who' }, h('div', { class: 'name' }, h('b', { title: nameOf(c) }, nameOf(c)), h('span', {}, out ? 'out: ' + out.reason : target !== undefined ? 'target ' + target : [game.kind === 'human' && p ? ratingOf(c, p) : '', game.you === c ? 'you' : ''].filter(Boolean).join(', '))),
        game.boardSize === 8 && h('div', { class: 'taken', 'aria-label': 'Captured pieces' }, ORDER.filter(r => taken[r]).map(r => h('span', { title: taken[r] + ' ' + r }, Array.from({ length: taken[r] }, () => piece(other, r)))), lead > 0 && h('em', { title: 'Material lead' }, '+' + lead))),
      game.clocks && h('time', { class: 'clock' }, clockText(game.clocks[c])));
  }
  // Each army's nameplate sits in the empty corner beside it and follows the board when it turns.
  const CORNERS = ['bl', 'tl', 'tr', 'br'];
  function paintEval(row) {
    const on = !!review?.data && game.boardSize === 8; bar.hidden = !on; if (!on) return;
    const cp = !row || row.playedCp === undefined ? 0 : row.color === 'white' ? row.playedCp : -row.playedCp, mate = Math.abs(cp) >= 29000;
    bar.classList.toggle('flip', board.turns === 2); bar.classList.toggle('black', cp < 0); bar.style.setProperty('--v', 50 + 50 * Math.tanh(cp / 500) + '%');
    bar.lastChild.textContent = mate ? 'M' : Math.abs(cp / 100).toFixed(1); bar.setAttribute('aria-label', mate ? (cp > 0 ? 'White' : 'Black') + ' is mating' : 'Evaluation ' + (cp / 100).toFixed(1) + ' for White');
  }
  function pocket(c, pos) {
    const pk = (isLive() ? game.pockets : pos.pockets)?.[c]; if (!pk) return null;
    const mine = game.humanCanMove && game.turn === c && isLive();
    return h('div', { class: 'pocket', 'data-pocket': c, 'aria-label': cap(c) + ' pieces to drop' }, ORDER.map(r => h('button', { type: 'button', class: board.drop === r && mine ? 'on' : '', 'data-role': r, disabled: !mine || !pk[r] || !game.legalMoves.some(u => u.startsWith({ pawn: 'P', knight: 'N', bishop: 'B', rook: 'R', queen: 'Q' }[r] + '@')), 'aria-label': 'Drop ' + r + ', ' + pk[r] + ' held', onclick: () => board.pickDrop(r) }, piece(c, r), h('span', {}, String(pk[r])))));
  }
  function paintPlates(pos) {
    if (game.boardSize === 14) { fill(plates.top); fill(plates.bottom); fill(corners, colors().map((c, i) => { const p = plate(c); p.classList.add(CORNERS[(i - board.turns + 4) % 4]); return p; })); return; }
    const low = board.turns === 2 ? 'black' : 'white', high = low === 'white' ? 'black' : 'white';
    fill(plates.top, plate(high), pocket(high, pos)); fill(plates.bottom, pocket(low, pos), plate(low));
  }
  function paintPockets() { for (const b of plates.top.parentNode.querySelectorAll('.pocket button')) b.classList.toggle('on', b.closest('.pocket').dataset.pocket === game.turn && b.dataset.role === board.drop); }

  function paintStatus() {
    const g = game; let text;
    if (g.status === 'finished') text = resultText(g);
    else if (g.status === 'waiting') text = 'Waiting for your opponent';
    else if (!isLive()) text = 'Looking at move ' + current() + ' of ' + g.history.length;
    else if (botError) text = 'The bot stopped: ' + botError;
    else if (g.kind === 'bots' && !botRun) text = 'Paused. ' + nameOf(g.turn) + ' (' + g.turn + ') moves next';
    else if (g.isBotTurn) text = nameOf(g.turn) + (g.kind === 'bots' || g.boardSize === 14 ? ' (' + g.turn + ')' : '') + ' is thinking';
    else if (g.firstMoveBy && g.humanCanMove) text = 'Your move. Play it within 30 seconds or the game is cancelled';
    else text = g.humanCanMove ? (g.check ? 'You are in check' : 'Your move') : nameOf(g.turn) + ' to move';
    if (status.textContent !== text) status.textContent = text;
    status.className = 'status' + (g.status === 'finished' ? ' done' : g.humanCanMove && isLive() ? ' yours' : '') + (botError ? ' bad' : '');
  }

  const meter = (label, value, max, note) => h('div', { class: 'meter' }, h('div', {}, h('span', {}, label), h('b', {}, String(value))), h('i', {}, h('u', { style: { width: Math.max(1, Math.min(100, value / max * 100)) + '%' } })), note && h('p', {}, note));
  function paintInfo() {
    const g = game, m = modeById(g.mode), s = g.botState, out = [], act = g.history.findLast?.(x => x.botAction)?.botAction;
    fill(side, scene(g.mode), h('div', {}, h('h1', {}, modeName(g.mode)), h('p', {}, m?.description), h('p', { class: 'facts' }, [g.settings.timeSeconds ? Math.round(g.settings.timeSeconds / 6) / 10 + ' min + ' + g.settings.incrementSeconds + ' s' : 'No clock', g.rated ? 'rated, ' + POOL_NAME[g.pool] : placed() ? 'placement game ' + (g.placement + 1) + ' of 3' : 'unrated'].join(', '))));
    if (g.status === 'waiting') {
      const link = location.href.split('#')[0] + '#/join/' + g.code;
      out.push(h('div', { class: 'invite' }, h('h2', {}, 'Invite your opponent'), h('p', {}, 'Send the link, or read them the code. The game starts when they join.'), h('output', { class: 'code' }, g.code), h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: () => copyText(link, 'Invite link') }, 'Copy link'), h('button', { class: 'btn', type: 'button', onclick: () => copyText(g.code, 'Code') }, 'Copy code'), navigator.share && h('button', { class: 'btn', type: 'button', onclick: () => navigator.share({ title: 'UnrealChess: ' + modeName(g.mode), url: link }).catch(() => {}) }, 'Share'))));
    }
    if (g.checkCounts) out.push(h('div', { class: 'counts' }, ['white', 'black'].map(c => h('div', {}, h('span', {}, cap(c) + ' checks'), h('b', {}, g.checkCounts[c] + ' of ' + g.checksToWin)))));
    if (g.mode === 'materialfish') out.push(meter('Bot strength target', g.targetElo, Math.min(g.settings.maximumElo, 39 * g.settings.materialMultiplier), 'It has ' + g.material.black + ' points of material. Take pieces to weaken it.'));
    if (g.mode === 'reversefish') out.push(meter('Bot strength target', g.targetElo, Math.min(g.settings.maximumElo, g.settings.startingMaterial * g.settings.materialMultiplier), 'It has ' + g.material.black + ' points of material. Every piece you take makes it stronger.'));
    if (s?.type === 'guess') out.push(h('div', { class: 'guess' + (s.matched ? ' hit' : '') }, h('div', {}, h('span', {}, 'Your number'), h('b', {}, String(g.settings.guessNumber))), h('div', {}, h('span', {}, s.matched ? 'Guessed after ' + plural(s.guesses, 'try', 'tries') : 'Last guess'), h('b', { class: 'roll' }, s.lastGuess ? String(s.lastGuess) : 'None yet')), h('p', {}, s.matched ? 'It plays at a target of 1200 now.' + (s.immortalSquare ? ' The marked pawn on ' + s.immortalSquare + ' cannot be captured.' : '') : plural(s.guesses || 0, 'guess', 'guesses') + ' so far. If it hits your number, it gets stronger and one pawn becomes immortal.')));
    if (s?.type === 'gamble') out.push(h('div', { class: 'note' + (s.pendingBlunder ? ' hot' : '') }, h('b', {}, s.pendingBlunder ? 'The roll says blunder' : g.settings.blunderChance + '% chance to blunder each turn'), h('p', {}, s.pendingBlunder ? 'It has to play its worst legal move this turn.' : act === 'gamble-blunder' || act === 'gamble-worst' ? 'Its last move was a forced worst move.' : 'Its last roll was safe.')));
    if (s?.type === 'premove') out.push(h('div', { class: 'note' }, h('b', {}, g.humanCanMove && s.premoveQueued ? 'Its next move is already locked in' : 'Premovefish commits before you move'), h('p', {}, act === 'premove-hit' ? 'Its last move was a premove.' : act === 'premove-miss' ? 'You broke its last premove, so it had to pick again.' : 'Make its planned move illegal and it has to pick again.')));
    if (s?.type === 'brilliant' || s?.type === 'tricky') out.push(h('div', { class: 'note' }, h('b', {}, s.type === 'brilliant' ? 'Looking for a sacrifice' : 'Looking for a move that is hard to answer'), h('p', {}, act === s.type ? 'It found one on its last move.' : 'Nothing found on its last move, so it played normally.')));
    if (g.kind === 'bots' && g.status === 'active') out.push(h('div', { class: 'watch' }, h('button', { class: 'btn primary', type: 'button', onclick: () => { botRun = !botRun; render(); schedule(); } }, botRun ? 'Pause' : 'Resume'), h('label', {}, 'Speed', h('select', { onchange: e => { speed = Number(e.target.value); schedule(); } }, [[2200, 'Slow'], [900, 'Normal'], [380, 'Fast']].map(([v, t]) => h('option', { value: String(v), selected: v === speed }, t))))));
    if (botError) out.push(h('button', { class: 'btn primary', type: 'button', onclick: () => { botError = null; retries = 0; render(); refresh(); } }, 'Let the bot try again'));
    // Do not rebuild a focused control on every bot move.
    const key = JSON.stringify([g.status, g.checkCounts, g.targetElo, g.material, s, act, botRun, botError, speed]);
    if (key !== info.dataset.key || g.kind !== 'bots') { const f = info.contains(document.activeElement) ? [...info.querySelectorAll('button,select')].indexOf(document.activeElement) : -1; info.dataset.key = key; fill(info, out); if (f >= 0) info.querySelectorAll('button,select')[f]?.focus({ preventScroll: true }); }
  }

  function paintMoves() {
    const cols = colors(), rows = []; let lastCol = 99;
    game.history.forEach((m, i) => { const c = cols.indexOf(m.color); if (c <= lastCol) rows.push([]); lastCol = c; rows.at(-1)[c] = i; });
    const had = moves.contains(document.activeElement), n = current(), two = cols.length === 2, timed = two && game.history.some(m => m.ms !== undefined), slowest = Math.max(...game.history.map(m => m.ms || 0), 1);
    const name = openings[Math.min(n, openings.length) - 1], score = scoreText(game);
    const move = i => {
      const m = game.history[i], k = review?.kinds?.[i], on = n === i + 1;
      return h('button', { type: 'button', class: on ? 'on' : '', 'aria-current': on ? 'true' : null, 'aria-label': cap(m.color) + ' ' + m.san + (k ? ', ' + KINDS[k].label : ''), title: k ? KINDS[k].label : null, onclick: () => go(i + 1) }, !two && h('i', { class: 'dot ' + m.color }), k && moveIcon(k), h('span', { class: 'san' }, notation(m)));
    };
    const time = i => { const ms = game.history[i]?.ms; return h('span', { class: 'spent' }, ms !== undefined && [spent(ms), h('i', { style: { width: Math.max(3, ms / slowest * 100) + '%' } })]); };
    fill(moves, name && h('p', { class: 'opening' }, moveIcon('book'), name), rows.length ? h('ol', { class: (two ? '' : 'quad') + (timed ? 'timed' : '') }, rows.map(r => h('li', {}, cols.map((_, c) => r[c] === undefined ? h('span', {}) : move(r[c])), timed && h('div', { class: 'times' }, r.map(time))))) : h('p', { class: 'quiet' }, 'Moves will appear here.'),
      game.status === 'finished' && rows.length > 0 && h('p', { class: 'result' }, score && h('b', {}, score), resultText(game)));
    const on = moves.querySelector('.on'); if (on) { moves.scrollTop += on.getBoundingClientRect().top - moves.getBoundingClientRect().top - moves.clientHeight / 2; if (had) on.focus({ preventScroll: true }); }
    const end = game.history.length, b = (label, name, to, off) => h('button', { type: 'button', class: 'btn', 'aria-label': label, title: label, disabled: off, onclick: () => go(to) }, icon(name));
    fill(nav, b('First position', 'first', 0, n === 0), b('Previous move', 'prev', n - 1, n === 0), b('Next move', 'next', n + 1, n === end), b('Latest position', 'last', end, n === end));
  }

  function paintActions() {
    const g = game, stop = g.kind === 'bots' || g.boardSize === 14 || g.status === 'waiting';
    fill(actions,
      g.status === 'finished' && g.history.length > 0 && h('button', { class: 'btn primary', type: 'button', onclick: openReview }, 'Review game'),
      g.status === 'finished' && (nextLink('btn') || h('button', { class: 'btn' + (g.history.length ? '' : ' primary'), type: 'button', onclick: again }, 'Play these rules again')),
      g.status === 'finished' && g.kind === 'human' && g.players.black && !reported && h('button', { class: 'btn', type: 'button', onclick: report }, 'Report opponent'),
      g.status !== 'finished' && h('button', { class: 'btn', type: 'button', onclick: resign }, icon('flag'), g.status === 'waiting' ? 'Cancel invite' : stop ? 'Stop game' : early() ? 'Cancel game' : 'Resign'),
      h('div', { class: 'tools' }, tool('flip', g.boardSize === 14 ? 'Turn board' : 'Flip board', () => { board.rotate(board.turns + (g.boardSize === 14 ? 1 : 2)); render(); }), tool(isMuted() ? 'mute' : 'sound', isMuted() ? 'Turn sound on' : 'Turn sound off', () => { setMuted(!isMuted()); paintActions(); }), tool('board', 'Board colours', boardDialog)));
  }
  const tool = (name, label, onclick) => h('button', { class: 'btn', type: 'button', 'aria-label': label, title: label, onclick }, icon(name));
  // Shown once, when the game ends in front of the player. The same actions stay in the side panel.
  function gameOver() {
    const g = game, text = resultText(g), cut = text.indexOf(' wins '), change = g.ratingChange?.[g.you], close = () => { over.hidden = true; };
    const title = g.reason === 'cancelled' ? 'Game stopped' : !g.winner ? 'Draw' : g.you ? (g.you === g.winner ? 'You won' : 'You lost') : cap(g.winner) + ' wins';
    over.hidden = false;
    fill(over, h('div', { class: 'over-card ' + (g.winner && g.you === g.winner ? 'won' : ''), role: 'dialog', 'aria-label': title }, h('button', { class: 'btn plain x', type: 'button', 'aria-label': 'Close result', onclick: close }, icon('close')), g.winner && piece(g.winner, 'king'), h('h2', {}, title), h('p', {}, g.reason === 'cancelled' ? 'No winner.' : cut > 0 ? cap(text.slice(cut + 6)) : cap(text.replace(/^Draw: /, ''))),
      change && h('p', { class: 'swing' }, h('span', {}, POOL_NAME[g.pool]), h('b', {}, String(change.after)), h('em', { class: change.change < 0 ? 'down' : '' }, signed(change.change))),
      placed() ? nextLink('btn primary big') : [g.history.length > 0 && h('button', { class: 'btn primary big', type: 'button', onclick: () => { close(); openReview(); } }, 'Review game'), h('div', { class: 'row' }, nextLink('btn') || h('button', { class: 'btn', type: 'button', onclick: again }, 'Play again'), !g.rated && h('a', { class: 'btn', href: '#/modes' }, 'New mode'))]));
  }
  const early = () => game.rated && game.history.length < 2;
  // Placement and rated games lead on to the next step, not to a rematch with the same settings.
  const nextLink = cls => placed() ? h('a', { class: cls, href: '#/placement' }, 'Continue placement') : game.rated ? h('a', { class: cls, href: '#/online/' + (game.pool === 'mod' ? (lastSearch.mode && lastSearch.mode !== 'standard' ? lastSearch.mode : game.mode) + '/' : '') + game.settings.timeSeconds / 60 + '+' + game.settings.incrementSeconds }, 'Find a new opponent') : null;
  async function resign() {
    const waiting = game.status === 'waiting', stop = game.kind === 'bots' || game.boardSize === 14;
    const ok = await confirmDialog(waiting ? 'Cancel this invite?' : stop ? 'Stop this game?' : early() ? 'Cancel this game?' : 'Resign this game?', waiting ? 'The code will stop working.' : stop ? 'It ends without a winner.' : early() ? 'Your rating will not change.' : placed() ? 'It counts as a loss in your placement.' : 'Your opponent wins.', waiting ? 'Cancel invite' : stop ? 'Stop game' : early() ? 'Cancel game' : 'Resign');
    if (!ok || dead) return; clearTimeout(botTimer);
    try { accept(await api('/v1/games/' + id + '/resign', 'POST', { revision: game.revision }, { signal: life.signal })); }
    catch (e) { if (e.code === 'stale_revision') { await refresh(); toast('The game moved on. Try again.', 'error'); } else { showError(e); schedule(); } }
  }
  async function report() {
    if (!await confirmDialog('Report your opponent?', 'We will check this game for unfair play. They will not be told.', 'Report opponent') || dead) return;
    try { await api('/v1/games/' + id + '/report', 'POST', {}); reported = true; paintActions(); toast('Thanks. We will check this game.'); } catch (e) { showError(e); }
  }
  async function again(e) {
    e.target.disabled = true;
    try {
      const fen = customFen(game.id), settings = { ...game.settings };
      if (fen && 'chess960Index' in settings) settings.chess960Index = null;
      const g = await api('/v1/games', 'POST', { mode: game.mode, kind: game.kind, settings, ...(fen ? { fen } : {}) });
      if (fen) rememberFen(g.id, fen);
      navigate('#/game/' + g.id);
    } catch (err) { showError(err); e.target.disabled = false; }
  }

  function openReview() {
    over.hidden = true;
    reviewBox.hidden = reviewTail.hidden = false; side.hidden = info.hidden = actions.hidden = true;
    review = reviewPanel(reviewBox, reviewTail, game, { go, openings: nameOpening, onData: () => render(), close: () => { review?.stop(); review = null; reviewBox.hidden = reviewTail.hidden = true; side.hidden = info.hidden = actions.hidden = false; ply = null; render(); } });
    render(); reviewBox.parentNode.scrollTop = 0;
  }

  const tick = setInterval(() => {
    if (!game?.clocks || game.status !== 'active') return;
    const left = game.clocks[game.turn] - (performance.now() - received), el = root.querySelector(`.plate[data-color="${game.turn}"] .clock`);
    if (el) { el.textContent = clockText(left); el.classList.toggle('low', left < 20000); }
    // The server decides when a clock has run out.
    if (left <= -150 && !expiring) { expiring = true; refresh().then(ok => { if (!ok) setTimeout(() => { expiring = false; }, 3000); }); }
  }, 100);
  const key = e => { if (!game || e.target.closest('input,select,textarea,dialog,.squares')) return; if (e.key === 'ArrowLeft') { go(current() - 1); e.preventDefault(); } else if (e.key === 'ArrowRight') { go(current() + 1); e.preventDefault(); } };
  const visible = () => { if (!document.hidden && game && game.kind === 'human' && game.status !== 'finished') refresh(); };
  document.addEventListener('keydown', key); document.addEventListener('visibilitychange', visible);
  const off = onSession((s, reason) => { if (s && reason === 'signed-in') navigate('#/game/' + id, true); });
  loadModes().then(refresh);

  return () => { dead = true; life.abort(); engine.close(); review?.stop(); off(); clearTimeout(pollTimer); clearTimeout(botTimer); clearInterval(tick); document.removeEventListener('keydown', key); document.removeEventListener('visibilitychange', visible); };
}
