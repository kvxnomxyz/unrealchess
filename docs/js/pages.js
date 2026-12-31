import { api, loadModes, modeById, modeName, getSession, setSession, updateAccount, request, avatarBlob, rememberFen } from './api.js';
import { h, fill, piece, avatar, toast, showError, confirmDialog, cap, ago, plural } from './ui.js';
import { mountHero } from './hero.js';
import { scene } from './scenes.js';
import { Board } from './board.js';
import { parseFen, previewOf } from './chess.js';

const KIND = { solo: 'Play a bot', human: 'Play a friend', bots: 'Watch bots' };
const FAMILIES = [['all', 'All'], ['bots', 'Odd bots'], ['rules', 'New rules'], ['armies', 'Different armies'], ['friend', 'Play a friend']];
const family = m => m.personality || (!m.human && !m.bots) ? 'bots' : m.start || ['chess960', 'horde'].includes(m.id) ? 'armies' : 'rules';
const offline = retry => h('div', { class: 'offline', role: 'alert' }, h('p', {}, h('b', {}, 'The game server is not answering. '), 'You can look around, but games and sign-in need it.'), h('button', { class: 'btn', type: 'button', onclick: retry }, 'Check again'));
export const guest = () => api('/v1/auth/guest', 'POST', {});

// ---------- sign in ----------
let authOpen = null;
export function authDialog(reason, tab = 'login') {
  return authOpen ??= new Promise(resolve => {
    let mode = tab, made = false;
    const error = h('p', { class: 'form-error', role: 'alert' }), user = h('input', { id: 'au', name: 'username', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', required: true, minlength: '3', maxlength: '24', pattern: '[a-zA-Z0-9_]+', title: 'Letters, numbers and underscores' }), pass = h('input', { id: 'ap', name: 'password', type: 'password', required: true, minlength: '12', maxlength: '128' }), keep = h('input', { type: 'checkbox' }), hint = h('p', { class: 'hint' }), submit = h('button', { class: 'btn primary', type: 'submit' }), setup = h('input', { id: 'as', type: 'password', autocomplete: 'off', maxlength: '128' }), setupBox = h('div', { class: 'field', hidden: true }, h('label', { for: 'as' }, 'Setup code'), setup);
    const tabs = h('div', { class: 'seg', role: 'group', 'aria-label': 'Account' }, [['login', 'Sign in'], ['register', 'Create account']].map(([v, t]) => h('button', { type: 'button', 'data-v': v, onclick: () => { mode = v; paint(); } }, t)));
    const guestButton = h('button', { class: 'btn', type: 'button', onclick: () => go(guest) }, 'Continue as guest');
    const form = h('form', { onsubmit: e => { e.preventDefault(); go(() => api('/v1/auth/' + mode, 'POST', { username: user.value.trim(), password: pass.value, ...(mode === 'register' && !setupBox.hidden ? { setupCode: setup.value.trim() } : {}) })); } }, h('label', { for: 'au' }, 'Username'), user, h('label', { for: 'ap' }, 'Password'), pass, setupBox, hint, h('label', { class: 'check' }, keep, 'Stay signed in on this device'), error, submit);
    const d = h('dialog', { class: 'dialog', 'aria-label': 'Sign in' }, h('div', { class: 'row between' }, h('h2', {}, 'Your account'), h('button', { class: 'btn plain', type: 'button', onclick: () => d.close() }, 'Close')), reason && h('p', {}, reason), tabs, form, !getSession() && h('div', { class: 'or' }, h('p', {}, 'No account? Guests can play everything. A guest session lasts 24 hours.'), guestButton));
    function paint() {
      for (const b of tabs.children) b.setAttribute('aria-pressed', String(b.dataset.v === mode));
      submit.textContent = mode === 'login' ? 'Sign in' : 'Create account'; if (mode === 'login') setupBox.hidden = true; pass.autocomplete = mode === 'login' ? 'current-password' : 'new-password'; error.textContent = '';
      hint.textContent = mode === 'login' ? '' : 'Username: 3 to 24 letters, numbers or underscores. Password: at least 12 characters. There is no password reset, so keep it safe.';
    }
    async function go(call) {
      error.textContent = ''; submit.disabled = guestButton.disabled = true;
      const joining = mode === 'register' && call !== guest;
      try { const s = await call(); made = joining; setSession(s, keep.checked); d.close(); toast('Signed in as ' + s.account.username + '.'); }
      catch (e) { error.textContent = e.message; if (e.code === 'setup_code_required') { setupBox.hidden = false; setup.focus(); } } finally { submit.disabled = guestButton.disabled = false; }
    }
    d.addEventListener('close', () => { pass.value = setup.value = ''; d.remove(); authOpen = null;
      // A new account goes to its placement games first, unless a friend is waiting for it to join.
      if (made && !location.hash.startsWith('#/join/')) { history.pushState(null, '', '#/placement'); dispatchEvent(new HashChangeEvent('hashchange')); }
      resolve(!!getSession()); });
    paint(); document.body.append(d); d.showModal(); user.focus();
  });
}
const ensure = reason => getSession() ? Promise.resolve(true) : authDialog(reason);

// ---------- home ----------
export function homePage(root, _, { navigate }) {
  const canvas = h('canvas', { class: 'strip', role: 'img', 'aria-label': 'Chess pieces walking around a chessboard twisted into a Möbius strip. Drag to turn it.' });
  const code = h('input', { id: 'code', name: 'code', placeholder: 'A1B2C3D4E5F6', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', maxlength: '80', required: true });
  const resume = h('section', { class: 'resume', hidden: true }), bots = h('section', { class: 'cast' }), four = h('section', { class: 'fourway' }), list = h('section', { class: 'catalogue', id: 'modes' }), notice = h('div');
  fill(root,
    h('section', { class: 'hero' }, canvas, h('div', { class: 'hero-copy' }, h('h1', {}, 'Chess, but not as you ', h('span', {}, 'know it')), h('p', {}, 'Play a friend, a very strange bot, or watch two bots fight. Pick from 37 sets of rules.'), h('div', { class: 'row' }, h('button', { class: 'btn primary big', type: 'button', onclick: () => { list.scrollIntoView(); list.querySelector('button')?.focus({ preventScroll: true }); } }, 'Pick a mode'), h('a', { class: 'btn big', href: '#/play/standard' }, 'Classic chess')))),
    notice,
    h('section', { class: 'join' }, h('h2', {}, 'Got an invite?'), h('form', { onsubmit: e => { e.preventDefault(); const c = /[A-Fa-f0-9]{12}(?=\s*$)/.exec(code.value); if (c) navigate('#/join/' + c[0].toUpperCase()); else toast('An invite code has 12 characters: the letters A to F and numbers.', 'error'); } }, h('label', { for: 'code' }, 'Invite code or link'), code, h('button', { class: 'btn primary', type: 'submit' }, 'Join game'))),
    resume, bots, four, list,
    h('section', { class: 'after' }, h('div', {}, h('h2', {}, 'See where it went wrong'), h('p', {}, 'After a game, an engine in your browser checks every move. It marks the sacrifices, the tricky moves and the blunders, and draws what you could have played.')), h('div', { class: 'sample', 'aria-hidden': 'true' }, [['brilliant', '!!'], ['tricky', '!?'], ['great', '!'], ['mistake', '?'], ['blunder', '??']].map(([k, g]) => h('span', { class: 'k-' + k }, h('em', {}, g), cap(k))))));
  const stop = mountHero(canvas); let dead = false;
  async function paint(retry) {
    const m = await loadModes(retry); if (dead) return;
    root.querySelector('.hero-copy p').textContent = 'Play a friend, a very strange bot, or watch two bots fight. Pick from ' + m.modes.length + ' sets of rules.';
    fill(notice, !m.live && offline(() => paint(true)));
    const odd = m.modes.filter(x => family(x) === 'bots');
    fill(bots, h('div', { class: 'cast-head' }, h('h2', {}, 'Bots with bad habits'), h('p', {}, 'Each one plays standard chess with one strange rule of its own.')), h('div', { class: 'cast-row' }, odd.map(x => h('a', { href: '#/play/' + x.id }, scene(x.id), h('h3', {}, x.name), h('p', {}, x.description)))));
    const f = m.modes.find(x => x.id === 'four-player');
    fill(four, f && [scene('four-player'), h('div', {}, h('h2', {}, f.name), h('p', {}, 'Four armies on one cross-shaped board. You play red against three bots. If you are checkmated, your army is gone. The last one standing wins.'), h('a', { class: 'btn primary', href: '#/play/four-player' }, 'Set up a four-way game'))]);
    catalogue(list, m);
  }
  paint();
  if (getSession()) api('/v1/games').then(d => {
    const open = d.games.filter(g => g.status !== 'finished').slice(0, 4); if (dead || !open.length) return;
    resume.hidden = false; fill(resume, h('h2', {}, 'Carry on playing'), gameList(open));
  }).catch(() => {});
  return () => { dead = true; stop(); };
}
export function modesPage(root, _, { navigate }) {
  let dead = false; const list = h('section', { class: 'catalogue' });
  loadModes().then(m => { if (!dead) { fill(root, h('div', { class: 'page wide' }, !m.live && offline(() => navigate('#/modes', true)), list)); catalogue(list, m); } });
  return () => { dead = true; };
}
function catalogue(box, m) {
  let filter = 'all', q = ''; const grid = h('div', { class: 'grid' }), count = h('p', { class: 'quiet', role: 'status' });
  const chips = h('div', { class: 'seg', role: 'group', 'aria-label': 'Filter modes' }, FAMILIES.map(([v, t]) => h('button', { type: 'button', 'data-v': v, onclick: () => { filter = v; paint(); } }, t)));
  const search = h('input', { type: 'search', placeholder: 'Search modes', 'aria-label': 'Search modes', oninput: e => { q = e.target.value.trim().toLowerCase(); paint(); } });
  function paint() {
    for (const b of chips.children) b.setAttribute('aria-pressed', String(b.dataset.v === filter));
    const show = m.modes.filter(x => (filter === 'all' || (filter === 'friend' ? x.human : family(x) === filter)) && (x.name + ' ' + x.description).toLowerCase().includes(q));
    count.textContent = show.length ? plural(show.length, 'mode') : 'No mode matches that. Try another word.';
    fill(grid, show.map(x => h('a', { class: 'mode', href: '#/play/' + x.id }, scene(x.id), h('div', {}, h('h3', {}, x.name), h('p', {}, x.description), h('span', { class: 'kinds-of' }, ['human', 'solo', 'bots'].filter(k => x[k]).map(k => ({ human: 'Friend', solo: 'Bot', bots: 'Watch' })[k]).join(', '))))));
  }
  fill(box, h('div', { class: 'cat-head' }, h('h2', {}, 'Pick your rules'), search), chips, count, grid, m.planned?.length > 0 && h('p', { class: 'quiet' }, 'Coming later: ' + m.planned.map(x => cap(x.replaceAll('-', ' '))).join(' and ') + '.')); paint();
}

// ---------- game setup ----------
const CLOCKS = [['Bullet', [60, 0, '1 min'], [60, 1, '1 + 1'], [120, 1, '2 + 1']], ['Blitz', [180, 0, '3 min'], [180, 2, '3 + 2'], [300, 0, '5 min']], ['Rapid', [600, 0, '10 min'], [900, 10, '15 + 10'], [1800, 0, '30 min']], ['Other', [0, 0, 'No clock'], [null, null, 'Set your own']]];
const MAIN = ['botElo', 'guessNumber', 'blunderChance', 'checksToWin', 'chess960Index', 'materialMultiplier', 'maximumElo', 'winCondition'];
const LABEL = { botElo: 'Bot strength target', guessNumber: 'Your secret number, 1 to 10000', chess960Index: 'Start position, 0 to 959 (empty for random)', checksToWin: 'Checks needed to win', moveLimit: 'Move limit (each side’s move counts as one)', minimumElo: 'Lowest strength target', maximumElo: 'Highest strength target', materialMultiplier: 'Strength per point of material', startingMaterial: 'Full army, in points of material', winCondition: 'How to win', pawnDoubleStep: 'Pawns can start with two squares', mandatoryCapture: 'You must capture if you can', stalemateEndsGame: 'A stalemate ends the whole game', promotionRank: 'Rank where pawns promote', blunderChance: 'Chance to blunder on purpose (%)' };
const OPTION = { checkmate: 'Checkmate', checks: 'Give enough checks', 'first-capture': 'Take the first piece', 'queen-capture': 'Take the queen', 'first-promotion': 'Promote first', 'king-center': 'King reaches the centre', any: 'Any piece' };

export function setupPage(root, id, { navigate, setTitle }) {
  let dead = false, kind = null, run = 0, preview = () => {}, seats = () => {}; const body = h('div', { class: 'setup-form' });
  (async () => {
    const m = await loadModes(), mode = modeById(id); if (dead) return;
    if (!mode) { fill(root, h('section', { class: 'empty page' }, h('h1', {}, 'No such mode'), h('p', {}, 'It may have been renamed.'), h('a', { class: 'btn primary', href: '#/modes' }, 'See all modes'))); return; }
    setTitle(mode.name); const kinds = ['solo', 'human', 'bots'].filter(k => mode[k]);
    const seg = h('div', { class: 'seg tabs', role: 'group', 'aria-label': 'Opponent' }, kinds.map(k => h('button', { type: 'button', 'data-v': k, onclick: () => choose(k) }, id === 'four-player' ? { solo: 'You against 3 bots', bots: 'Watch 4 bots' }[k] : KIND[k])));
    const start = previewOf(mode), board = new Board(), show = fen => { let p = start; if (fen) { try { p = { size: 8, valid: null, ...parseFen(fen) }; } catch { /* keep the usual start until the FEN is readable */ } } board.set({ ...p, legal: [], interactive: false }, { animate: false }); }; preview = show;
    const seat = (name, color) => h('div', { class: 'plate' }, h('span', { class: 'avatar' }, piece(color, 'pawn')), h('div', { class: 'who' }, h('div', { class: 'name' }, h('b', {}, name)))), top = h('div', { class: 'plate-slot' }), low = h('div', { class: 'plate-slot' });
    seats = k => { if (id === 'four-player') return; fill(top, seat(k === 'human' ? 'Your friend' : mode.human || mode.bots ? 'Bot' : mode.name, 'black')); fill(low, seat(k === 'bots' ? 'Bot' : getSession()?.account.username || 'You', 'white')); };
    fill(root, h('section', { class: 'game setup' }, h('div', { class: 'table' }, top, h('div', { class: 'board-row' }, h('div', { class: 'board-wrap' }, board.el)), low), h('aside', { class: 'side' }, h('div', { class: 'side-top' }, scene(id), h('div', {}, h('h1', {}, mode.name), h('p', {}, mode.description)), h('a', { class: 'btn', href: '#/modes' }, 'Change mode'), mode.human && h('a', { class: 'btn', href: id === 'standard' ? '#/online' : '#/online/' + id }, 'Play it online for ' + (id === 'standard' ? 'Regular' : 'Mod') + ' ELO')), !m.live && offline(() => navigate('#/play/' + id, true)), kinds.length > 1 ? seg : null, body)));
    show();
    async function choose(k) {
      kind = k; seats(k); const n = ++run; for (const b of seg.children) b.setAttribute('aria-pressed', String(b.dataset.v === k));
      fill(body, h('p', { class: 'quiet', role: 'status' }, 'Loading the options'));
      try { const s = await api('/v1/modes/' + id + '/settings?kind=' + k); if (!dead && n === run) form(s, mode); }
      catch (e) { if (!dead && n === run) fill(body, h('p', { class: 'form-error', role: 'alert' }, e.message), h('button', { class: 'btn', type: 'button', onclick: () => choose(k) }, 'Load options again')); }
    }
    choose(kinds[0]);
  })();

  function form(schema, mode) {
    const controls = new Map(), by = Object.fromEntries(schema.fields.map(f => [f.key, f])), error = h('p', { class: 'form-error', role: 'alert' });
    const make = f => {
      const fid = 'f-' + f.key, label = LABEL[f.key] || f.label; let node, read;
      if (f.type === 'boolean') { const i = h('input', { type: 'checkbox', id: fid, checked: f.default }); node = h('label', { class: 'check', for: fid }, i, label); read = () => i.checked; }
      else if (f.type === 'select') { const s = h('select', { id: fid }, f.options.map(o => h('option', { value: o, selected: o === f.default }, OPTION[o] || cap(o.replaceAll('-', ' '))))); node = h('div', { class: 'field' }, h('label', { for: fid }, label), s); read = () => s.value; }
      else if (f.type === 'color-integer-map') { const ins = f.colors.map(c => [c, h('input', { type: 'number', id: fid + c, min: String(f.min), max: String(f.max), step: '1', placeholder: 'Same as above' })]); node = h('fieldset', {}, h('legend', {}, 'Strength for each bot'), h('div', { class: 'cols' }, ins.map(([c, i]) => h('div', { class: 'field' }, h('label', { for: fid + c }, cap(c)), i)))); read = () => Object.fromEntries(ins.filter(([, i]) => i.value !== '').map(([c, i]) => [c, Number(i.value)])); }
      else {
        const i = h('input', { type: 'number', id: fid, min: String(f.min), max: String(f.max), step: '1', required: f.type === 'integer' || f.required, placeholder: f.default === null ? f.placeholder || 'Random' : null }); if (f.default !== null) i.value = f.default;
        const slide = ['botElo', 'blunderChance'].includes(f.key) && h('input', { type: 'range', min: String(f.min), max: String(f.max), step: '1', 'aria-label': label, oninput: () => { i.value = slide.value; } });
        if (slide) { slide.value = f.default; i.addEventListener('input', () => { slide.value = i.value; }); }
        const dice = f.key === 'guessNumber' && h('button', { class: 'btn', type: 'button', onclick: () => { i.value = 1 + Math.floor(Math.random() * f.max); } }, 'Pick for me');
        node = h('div', { class: 'field' }, h('label', { for: fid }, label), h('div', { class: 'pair' }, slide, i, dice)); read = () => i.value === '' ? null : Number(i.value);
      }
      controls.set(f.key, { f, node, read }); return node;
    };
    // Clock presets fill the two real fields, which stay editable under "Set your own".
    const time = make(by.timeSeconds), inc = make(by.incrementSeconds), t = time.querySelector('input'), c = inc.querySelector('input');
    time.querySelector('label').textContent = 'Seconds for each player (0 for no clock)'; inc.querySelector('label').textContent = 'Seconds added after each move';
    const custom = h('div', { class: 'cols', hidden: true }, time, inc), presets = h('div', { class: 'clocks', role: 'group', 'aria-label': 'Clock' }, CLOCKS.map(([name, ...set]) => h('div', {}, h('span', {}, name), set.map(([a, b, l]) => h('button', { type: 'button', 'aria-pressed': String(a === 0), onclick: e => { for (const x of presets.querySelectorAll('button')) x.setAttribute('aria-pressed', String(x === e.currentTarget)); custom.hidden = a !== null; if (a !== null) { t.value = a; c.value = b; } else t.focus(); } }, l)))));
    const rest = schema.fields.filter(f => !['timeSeconds', 'incrementSeconds'].includes(f.key)), main = rest.filter(f => MAIN.includes(f.key)), more = rest.filter(f => !MAIN.includes(f.key));
    const fen = schema.customFen && h('input', { id: 'fen', type: 'text', maxlength: '300', placeholder: 'Usual starting position', spellcheck: 'false', autocomplete: 'off', oninput: () => preview(fen.value.trim()) });
    const go = h('button', { class: 'btn primary big', type: 'submit' }, { solo: 'Start game', human: 'Create invite', bots: 'Start watching' }[schema.kind]);
    preview(); const advanced = h('details', {}, h('summary', {}, 'More rules'), more.map(make), fen && h('div', { class: 'field' }, h('label', { for: 'fen' }, 'Your own start position (FEN)'), fen));
    const mainNodes = main.map(make);
    const notes = [mode.engine === 'stockfish' && schema.kind !== 'human' && 'Stockfish runs in your browser for this bot. Strength targets are approximate.', mode.engine !== 'stockfish' && schema.kind !== 'human' && 'This bot is simple and its strength target is only a rough guide.'].filter(Boolean);
    const values = () => Object.fromEntries([...controls].map(([k, x]) => [k, x.read()]));
    const refresh = () => { const v = values(); for (const { f, node } of controls.values()) if (f.showWhen) { const on = Object.entries(f.showWhen).every(([k, x]) => v[k] === x); node.hidden = !on; for (const i of node.querySelectorAll('input')) i.disabled = !on; } };
    const el = h('form', { novalidate: true, onchange: refresh, onsubmit: async e => {
      e.preventDefault(); error.textContent = '';
      const bad = el.querySelector('input:invalid'); if (bad) { bad.closest('details')?.setAttribute('open', ''); if (custom.contains(bad)) custom.hidden = false; bad.focus(); error.textContent = (el.querySelector(`label[for="${bad.id}"]`)?.textContent || 'A setting') + ': ' + bad.validationMessage; return; }
      const settings = values(), start = fen && fen.value.trim();
      if (settings.timeSeconds > 0 && settings.timeSeconds < 10) { error.textContent = 'A clock needs at least 10 seconds.'; return; }
      if (!settings.timeSeconds && settings.incrementSeconds) { error.textContent = 'Added seconds need a clock. Set the seconds for each player too.'; return; }
      if (!await ensure('Sign in or continue as a guest to start.') || dead) return;
      go.disabled = true;
      try { const g = await api('/v1/games', 'POST', { mode: schema.mode, kind: schema.kind, settings, ...(start ? { fen: start } : {}) }); if (start) rememberFen(g.id, start); navigate('#/game/' + g.id); }
      catch (x) { error.textContent = x.message; go.disabled = false; }
    } }, h('div', { class: 'field' }, h('span', { class: 'label' }, 'Clock'), presets), custom, mainNodes, advanced, notes.map(n => h('p', { class: 'quiet' }, n)), error, go);
    fill(body, el); refresh();
  }
  return () => { dead = true; };
}

export function joinPage(root, code, { navigate }) {
  let dead = false; const text = h('p', { role: 'status' }, 'Joining the game'), row = h('div', { class: 'row' });
  fill(root, h('section', { class: 'empty page' }, h('h1', {}, 'You have been invited'), text, h('output', { class: 'code' }, code), row));
  async function go() {
    fill(row); text.textContent = 'Joining the game';
    if (!await ensure('Sign in or continue as a guest to join this game.')) { text.textContent = 'You need an account or a guest session to join.'; fill(row, h('button', { class: 'btn primary', type: 'button', onclick: go }, 'Join game')); return; }
    try { const g = await api('/v1/games/join', 'POST', { code }); if (!dead) navigate('#/game/' + g.id, true); }
    catch (e) { if (dead) return; text.textContent = { game_not_found: 'No game uses this code. Check it with your friend.', game_full: 'Someone else already joined this game, or it was cancelled.' }[e.code] || e.message; fill(row, h('button', { class: 'btn primary', type: 'button', onclick: go }, 'Try again'), h('a', { class: 'btn', href: '#/' }, 'Go home')); }
  }
  go(); return () => { dead = true; };
}

// ---------- my games ----------
const STATUS = { waiting: 'Waiting for a player', active: 'In progress', finished: 'Finished' };
const gameList = games => h('ul', { class: 'games' }, games.map(g => h('li', {}, h('a', { href: '#/game/' + g.id }, scene(g.mode), h('div', {}, h('b', {}, modeName(g.mode)), h('span', {}, g.rated ? 'Rated game' : g.placement !== null && g.placement !== undefined ? 'Placement game ' + (g.placement + 1) : { solo: 'Against a bot', human: 'Against a friend', bots: 'Bots only' }[g.kind])), h('div', { class: 'when' }, h('b', { class: g.status }, g.status === 'finished' && g.winner ? cap(g.winner) + ' won' : STATUS[g.status]), h('span', {}, ago(g.updated_at)))))));
export function gamesPage(root) {
  let dead = false; const box = h('div');
  fill(root, h('section', { class: 'page' }, h('div', { class: 'row between' }, h('h1', {}, 'My games'), h('a', { class: 'btn primary', href: '#/play/standard' }, 'New game')), box));
  async function load() {
    if (!getSession()) { fill(box, h('p', {}, 'Sign in to see your games.'), h('button', { class: 'btn primary', type: 'button', onclick: async () => { if (await authDialog()) load(); } }, 'Sign in')); return; }
    fill(box, h('p', { class: 'quiet', role: 'status' }, 'Loading your games'));
    try {
      const [d] = await Promise.all([api('/v1/games'), loadModes()]); if (dead) return;
      const open = d.games.filter(g => g.status !== 'finished'), done = d.games.filter(g => g.status === 'finished');
      fill(box, !d.games.length && [h('p', {}, 'You have not played yet.'), h('a', { class: 'btn primary', href: '#/modes' }, 'Pick a mode')], open.length > 0 && [h('h2', {}, 'Still going'), gameList(open)], done.length > 0 && [h('h2', {}, 'Finished'), gameList(done)], d.games.length === 50 && h('p', { class: 'quiet' }, 'Showing your 50 latest games.'));
    } catch (e) { if (!dead) fill(box, h('p', { class: 'form-error', role: 'alert' }, e.message), h('button', { class: 'btn', type: 'button', onclick: load }, 'Load games again')); }
  }
  load(); return () => { dead = true; };
}

// ---------- profile ----------
const POOL = { chess960_daily: 'Chess960 daily', kingOfTheHill: 'King of the Hill', racingKings: 'Racing Kings', threeCheck: 'Three Check', ultraBullet: 'UltraBullet' };
export function profilePage(root, _, { navigate, signOut }) {
  let dead = false; const s = getSession();
  if (!s) { fill(root, h('section', { class: 'empty page' }, h('h1', {}, 'Your profile'), h('p', {}, 'Sign in to add a picture and your ratings.'), h('button', { class: 'btn primary', type: 'button', onclick: async () => { if (await authDialog() && !dead) navigate('#/profile', true); } }, 'Sign in'))); return; }
  const a = s.account, face = h('div', { class: 'face' }, avatar(a, 'large')), note = h('p', { class: 'hint', role: 'status' }), file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', id: 'pic', class: 'sr', disabled: a.guest, onchange: upload }), label = h('label', { class: 'btn', for: 'pic' }, 'Change picture'), ratings = h('section', { class: 'ratings' });
  fill(root, h('section', { class: 'page profile' }, h('div', { class: 'me' }, face, h('div', {}, h('h1', {}, a.username), h('p', {}, a.guest ? 'Guest session. It ends ' + new Date(s.expiresAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) + ', and its games go with it.' : !a.rating && 'No UnrealChess rating yet.'), a.rating && h('dl', { class: 'elos' }, [['Regular ELO', a.rating, 'Classic Chess'], ['Mod ELO', a.modRating ?? a.rating, 'Every other mode']].map(([t, r, n]) => h('div', {}, h('dt', {}, t), h('dd', {}, String(r)), h('span', {}, n)))), h('div', { class: 'row' }, !a.guest && h('a', { class: 'btn primary', href: a.rating ? '#/online' : '#/placement' }, a.rating ? 'Play online' : 'Get your rating'), a.guest ? h('button', { class: 'btn primary', type: 'button', onclick: async () => { const old = getSession()?.token; await authDialog('A new account starts empty. Your guest games stay with the guest session.', 'register'); if (!dead && getSession()?.token !== old) navigate('#/profile', true); } }, 'Create account') : [file, label], h('button', { class: 'btn', type: 'button', onclick: signOut }, 'Sign out')), note)), ratings));
  // The saved session can hold older ratings, for example after playing on another device.
  if (!a.guest) api('/v1/me').then(({ account: x }) => { if (!dead && (x.rating !== (a.rating ?? null) || x.modRating !== (a.modRating ?? null))) { updateAccount({ rating: x.rating, modRating: x.modRating }); navigate('#/profile', true); } }).catch(() => {});
  if (!a.guest) api('/v1/health').then(x => { if (!dead && x.storage !== 'configured') { file.disabled = true; label.hidden = true; note.textContent = 'Picture uploads are not set up on this server yet.'; } }).catch(() => {});

  async function upload() {
    const f = file.files[0]; if (!f) return; note.textContent = 'Uploading your picture'; label.classList.add('busy'); file.disabled = true;
    try {
      // Crop to a small square so any photo fits the 1 MiB limit and loses its metadata.
      const bmp = await createImageBitmap(f).catch(() => { throw Error('That file is not a picture this browser can read. Use a PNG, JPEG or WebP.'); }), side = Math.min(bmp.width, bmp.height), c = h('canvas', { width: 384, height: 384 });
      c.getContext('2d').drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 384, 384);
      const blob = await new Promise(r => c.toBlob(r, 'image/png')), res = await (await request('/v1/me/avatar', 'PUT', undefined, { raw: blob })).json();
      const next = { ...a, avatarUrl: res.avatarUrl }; await avatarBlob(next, true); updateAccount({ avatarUrl: res.avatarUrl }); if (!dead) { fill(face, avatar(next, 'large')); note.textContent = 'Picture saved.'; }
    } catch (e) { note.textContent = e.message; } finally { label.classList.remove('busy'); file.disabled = false; file.value = ''; }
  }

  async function loadRatings() {
    if (a.guest) { fill(ratings, h('h2', {}, 'Ratings from other sites'), h('p', {}, 'Create an account to show your Chess.com or Lichess ratings here.')); return; }
    try { const d = await api('/v1/me/ratings'); if (!dead) paint(d.imports); }
    catch (e) { if (!dead) fill(ratings, h('h2', {}, 'Ratings from other sites'), h('p', { class: 'form-error', role: 'alert' }, e.message), h('button', { class: 'btn', type: 'button', onclick: loadRatings }, 'Load ratings again')); }
  }
  async function bring(provider, username, button, error) {
    button.disabled = true; error.textContent = '';
    try { await api('/v1/me/ratings', 'POST', { provider, username }); await loadRatings(); toast('Ratings updated.'); }
    catch (e) { error.textContent = e.code === 'provider_not_found' ? 'No public profile with that name on ' + cap(provider) + '.' : e.message; button.disabled = false; }
  }
  function paint(imports) {
    const site = h('select', { id: 'site' }, h('option', { value: 'chess.com' }, 'Chess.com'), h('option', { value: 'lichess' }, 'Lichess')), name = h('input', { id: 'site-name', required: true, minlength: '2', maxlength: '30', pattern: '[A-Za-z0-9_\\-]+', autocapitalize: 'none', autocomplete: 'off', spellcheck: 'false' }), error = h('p', { class: 'form-error', role: 'alert' }), go = h('button', { class: 'btn primary', type: 'submit' }, 'Import ratings');
    fill(ratings, h('h2', {}, 'Ratings from other sites'), h('p', {}, 'These come from public profiles. We do not check who owns them, and they never affect your games here.'),
      h('form', { class: 'import', onsubmit: e => { e.preventDefault(); bring(site.value, name.value.trim(), go, error); } }, h('div', { class: 'field' }, h('label', { for: 'site' }, 'Site'), site), h('div', { class: 'field' }, h('label', { for: 'site-name' }, 'Public username'), name), go), error,
      imports.map(i => h('article', { class: 'import-card' }, h('header', {}, h('div', {}, h('h3', {}, h('a', { href: /^https:\/\//.test(i.profileUrl) ? i.profileUrl : null, target: '_blank', rel: 'noopener noreferrer' }, i.username), ' on ' + cap(i.provider)), h('p', { class: 'quiet' }, 'Unverified. Imported ' + ago(i.importedAt) + '.')),
        h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: e => bring(i.provider, i.username, e.currentTarget, error) }, 'Refresh'), h('button', { class: 'btn', type: 'button', onclick: async () => { if (!await confirmDialog('Remove these ratings?', 'Your ' + cap(i.provider) + ' account is not touched.', 'Remove ratings')) return; try { await api('/v1/me/ratings/' + i.provider, 'DELETE'); loadRatings(); } catch (e) { showError(e); } } }, 'Remove'))),
        Object.keys(i.ratings).length ? h('dl', {}, Object.entries(i.ratings).map(([k, r]) => h('div', {}, h('dt', {}, POOL[k] || cap(k)), h('dd', {}, String(r.rating)), h('span', {}, [r.games !== null && plural(r.games, 'game'), r.provisional && 'provisional'].filter(Boolean).join(', '))))) : h('p', {}, 'This profile has no ratings yet.'))));
  }
  loadRatings(); return () => { dead = true; };
}

export function aboutPage(root) {
  const link = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
  fill(root, h('section', { class: 'page prose' }, h('h1', {}, 'About UnrealChess'), h('p', {}, 'Every move is checked by our server, so both players always see the same game. Games you find through Play online are rated: Classic Chess moves your Regular ELO, every other mode moves your Mod ELO. Everything else is unrated.'),
    h('h2', {}, 'What we store'), h('p', {}, 'Your username, a hashed password, your games, your UnrealChess ratings, reviews and any ratings you import. Your sign-in is kept in this browser and cleared when you sign out.'),
    h('h2', {}, 'Fair play'), h('p', {}, 'In games between two players, we record how long each move takes and look for patterns that suggest engine help. A person checks every flag before anyone is banned. You can report an opponent after a game.'),
    h('h2', {}, 'Open source'), h('p', {}, 'The engine is Stockfish 17.1 Lite, under the GPL version 3. Read the ', link('unrealchess-review/stockfish/Copying.txt', 'licence'), ' and ', link('unrealchess-review/stockfish/SOURCE.txt', 'source details'), '. Variant rules use chessops, under the GPL version 3 or later. The site’s ', link('https://github.com/kvxnomxyz/unrealchess', 'source code'), ' is on GitHub.'),
    h('p', {}, 'Type: Anybody and Instrument Sans, under the Open Font License. The chess pieces were drawn for UnrealChess.')));
}
