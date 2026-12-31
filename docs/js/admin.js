// Admin tools. Hiding this page is only tidiness: the server checks every request.
import { api, getSession, loadModes, modeName } from './api.js';
import { h, fill, toast, showError, confirmDialog, cap, ago, plural } from './ui.js';
import { reviewGame } from '../unrealchess-review/engine.mjs';

// Skip opening theory, forced moves and positions that are already decided: honest players match the engine there too.
export function engineAgreement(rows, color) {
  const use = rows.filter((r, i) => r.color === color && i >= 10 && r.uci !== 'timeout' && !r.forced && Math.abs(r.bestCp) < 500);
  if (!use.length) return { moves: 0, matchPercent: 0, averageLoss: 0 };
  const loss = r => Math.min(1000, Math.max(0, r.bestCp - r.playedCp));
  return { moves: use.length, matchPercent: use.filter(r => r.uci === r.bestMove || loss(r) <= 5).length / use.length * 100, averageLoss: use.reduce((n, r) => n + loss(r), 0) / use.length };
}
const verdict = e => e.moves < 15 ? 'Too few moves to judge.' : e.matchPercent >= 85 && e.averageLoss <= 15 ? 'Very close to the engine. Strong sign of engine help.' : e.matchPercent >= 70 && e.averageLoss <= 30 ? 'Close to the engine. A strong player can do this too.' : 'Nothing unusual here.';

export function adminPage(root) {
  if (!getSession()?.account.admin) { fill(root, h('section', { class: 'empty page' }, h('h1', {}, 'Nothing on this square'), h('p', {}, 'The page does not exist.'), h('a', { class: 'btn primary', href: '#/' }, 'Go home'))); return; }
  const life = new AbortController(); let dead = false, status = 'open', checking = false, run = 0;
  const list = h('div', { class: 'reports' }), found = h('div', { class: 'reports' }), q = h('input', { id: 'who', required: true, minlength: '2', maxlength: '24', autocomplete: 'off', autocapitalize: 'none', spellcheck: 'false' });
  const tabs = h('div', { class: 'seg', role: 'group', 'aria-label': 'Reports' }, [['open', 'To check'], ['confirmed', 'Cheating'], ['cleared', 'Cleared']].map(([v, t]) => h('button', { type: 'button', 'data-v': v, onclick: () => { status = v; load(); } }, t)));
  fill(root, h('section', { class: 'page admin' }, h('h1', {}, 'Fair play'), h('p', {}, 'These games look unusual or were reported by a player. A flag is a reason to look, not proof.'), tabs, list,
    h('h2', {}, 'Find a player'), h('form', { class: 'import find', onsubmit: e => { e.preventDefault(); search(); } }, h('div', { class: 'field' }, h('label', { for: 'who' }, 'Username'), q), h('button', { class: 'btn', type: 'submit' }, 'Search')), found));

  async function load() {
    const n = ++run; for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.v === status));
    fill(list, h('p', { class: 'quiet', role: 'status' }, 'Loading reports'));
    try { const [d] = await Promise.all([api('/v1/admin/reports?status=' + status), loadModes()]); if (!dead && n === run) fill(list, d.reports.length ? d.reports.map(card) : h('p', {}, status === 'open' ? 'Nothing to check.' : 'No reports here.')); }
    catch (e) { if (!dead && n === run) fill(list, h('p', { class: 'form-error', role: 'alert' }, e.message), h('button', { class: 'btn', type: 'button', onclick: load }, 'Load reports again')); }
  }
  function card(r) {
    const engine = h('div', { role: 'status' }), show = e => fill(engine, e && h('p', {}, h('b', {}, 'Engine: ' + e.matchPercent + '% best moves, average loss ' + (e.averageLoss / 100).toFixed(2) + ', ' + plural(e.moves, 'move') + '. '), verdict(e))); show(r.engine);
    const set = async s => { try { await api('/v1/admin/reports/' + r.gameId + '/' + r.accountId, 'POST', { status: s }); load(); } catch (e) { showError(e); } };
    const check = h('button', { class: 'btn', type: 'button', onclick: async () => {
      if (checking) { toast('One check is already running.'); return; } checking = check.disabled = true;
      try {
        fill(engine, 'Loading the game'); const g = await api('/v1/admin/games/' + r.gameId);
        if (g.engine !== 'stockfish' || g.boardSize !== 8) { fill(engine, 'Stockfish cannot check these rules. Judge this one by its timing.'); return; }
        const review = await reviewGame(g, { depth: 12, signal: life.signal, onProgress: p => fill(engine, 'Checked ' + p.completed + ' of ' + p.total + ' moves') });
        const rows = review.moves.map((m, i) => ({ ...m, color: g.history[i].color })), a = engineAgreement(rows, r.color), e = { moves: a.moves, matchPercent: Math.round(a.matchPercent), averageLoss: Math.round(a.averageLoss), depth: 12 };
        await api('/v1/admin/reports/' + r.gameId + '/' + r.accountId, 'POST', { engine: e }); show(e);
      } catch (e) { if (e.name !== 'AbortError') fill(engine, 'The check failed: ' + e.message); } finally { checking = check.disabled = false; }
    } }, r.engine ? 'Check with Stockfish again' : 'Check with Stockfish');
    return h('article', { class: 'import-card' }, h('header', {}, h('div', {}, h('h3', {}, r.username, r.banned && h('span', { class: 'banned' }, ' banned')), h('p', { class: 'quiet' }, modeName(r.mode) + ' as ' + cap(r.color) + ' against ' + (r.opponent || 'a deleted player') + ', ' + ago(r.createdAt) + (r.winner ? '. ' + cap(r.winner) + ' won.' : '. No winner.'))), h('p', { class: 'score' }, 'Timing score ', h('b', {}, String(r.score)), ' of 100')),
      h('ul', {}, r.signals.map(s => h('li', {}, s.detail)), r.playerReported && h('li', {}, 'Reported by the opponent'), r.otherReports > 0 && h('li', {}, plural(r.otherReports, 'other report') + ' about this player'), r.guest && h('li', {}, 'Guest: a ban will not stop them from starting a new session')),
      r.timing.meanMs !== null && h('p', { class: 'quiet' }, 'About ' + (r.timing.meanMs / 1000).toFixed(1) + ' s per move over ' + plural(r.timing.moves, 'move') + '.'), engine,
      h('div', { class: 'row' }, check, r.status !== 'cleared' && h('button', { class: 'btn', type: 'button', onclick: () => set('cleared') }, 'Clear report'), r.status !== 'confirmed' && h('button', { class: 'btn', type: 'button', onclick: () => set('confirmed') }, 'Mark as cheating'), ban(r.accountId, r.username, r.banned, load)));
  }
  const ban = (id, name, banned, done) => h('button', { class: 'btn' + (banned ? '' : ' danger'), type: 'button', onclick: async () => {
    if (!await confirmDialog(banned ? 'Unban ' + name + '?' : 'Ban ' + name + '?', banned ? 'They can sign in and play again.' : 'They are locked out, and their unfinished games against other players end.', banned ? 'Unban player' : 'Ban player') || dead) return;
    try { await api('/v1/admin/accounts/' + id + '/ban', 'POST', { banned: !banned }); toast(name + (banned ? ' is unbanned.' : ' is banned.')); done(); } catch (e) { showError(e); }
  } }, banned ? 'Unban player' : 'Ban player');
  async function search() {
    try {
      const d = await api('/v1/admin/accounts?q=' + encodeURIComponent(q.value.trim())); if (dead) return;
      fill(found, d.accounts.length ? d.accounts.map(a => h('article', { class: 'import-card' }, h('header', {}, h('div', {}, h('h3', {}, a.username, a.banned && h('span', { class: 'banned' }, ' banned')), h('p', { class: 'quiet' }, (a.admin ? 'Admin' : a.guest ? 'Guest' : 'Player') + ', joined ' + ago(a.createdAt))), !a.admin && ban(a.id, a.username, a.banned, () => { search(); load(); })))) : h('p', {}, 'No player matches that.'));
    } catch (e) { showError(e); }
  }
  load(); return () => { dead = true; life.abort(); };
}
