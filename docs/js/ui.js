// Small DOM helpers. Text always goes through text nodes, never innerHTML.
import { avatarBlob } from './api.js';

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k in el && !['list', 'form', 'type', 'href', 'role'].includes(k) && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, children);
  return el;
}
export function add(el, children) {
  for (const c of [children].flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}
export const fill = (el, ...children) => { el.replaceChildren(); return add(el, children); };

const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v);
  el.append(...children);
  return el;
}
export const piece = (color, role, cls = '') => svg('svg', { class: ('pc ' + color + ' ' + cls).trim(), viewBox: '0 0 64 64', 'aria-hidden': 'true' }, svg('use', { href: '#p-' + role }));

// One sprite sheet feeds the board, the UI and the hero canvas.
export let spriteDoc = null;
export async function loadSprites() {
  const text = await (await fetch(new URL('../assets/pieces.svg', import.meta.url))).text();
  const root = document.importNode(new DOMParser().parseFromString(text, 'image/svg+xml').documentElement, true);
  for (const s of root.querySelectorAll('symbol')) {
    const base = s.querySelector('.b'), shade = base.cloneNode();
    shade.setAttribute('class', 's'); shade.setAttribute('clip-path', 'url(#fold)');
    const line = base.cloneNode(); line.setAttribute('class', 'l');
    base.after(shade, line);
  }
  root.setAttribute('class', 'sprites'); root.setAttribute('aria-hidden', 'true');
  document.body.prepend(root); spriteDoc = root;
}

const ICONS = {
  play: 'M7 4.5v15l12-7.500z', globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18', grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', list: 'M4 6h16M4 12h16M4 18h10', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.500 20c1-4 4-5.500 7.500-5.500s6.500 1.500 7.500 5.500', shield: 'M12 3l7.500 3v5.500c0 4.500-3 7.700-7.500 9.500-4.500-1.800-7.500-5-7.500-9.500V6z',
  first: 'M6 5v14M18 5l-8 7 8 7', prev: 'M15 5l-8 7 8 7', next: 'M9 5l8 7-8 7', last: 'M18 5v14M6 5l8 7-8 7', flip: 'M7 4v14M3.500 14.500L7 18l3.500-3.500M17 20V6M13.500 9.500L17 6l3.500 3.500', flag: 'M6 21V4h11l-2.500 4L17 12H6',
  sound: 'M4 9.500v5h3.500L12 19V5L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11', mute: 'M4 9.500v5h3.500L12 19V5L7.500 9.500zM16 9.500l5 5M21 9.500l-5 5', board: 'M4 4h16v16H4zM12 4v16M4 12h16', close: 'M6 6l12 12M18 6L6 18'
};
export const icon = name => svg('svg', { class: 'icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: ICONS[name] }));

// Board colours are a device preference.
const BOARDS = [['', 'Unreal'], ['wood', 'Wood'], ['blue', 'Blue'], ['grey', 'Grey']];
const boardNow = () => { try { return localStorage.getItem('unrealchess.board') || ''; } catch { return ''; } };
const paintBoard = v => { if (v) document.documentElement.dataset.board = v; else delete document.documentElement.dataset.board; };
paintBoard(boardNow());
export function boardDialog() {
  const row = h('div', { class: 'swatches' }, BOARDS.map(([v, t]) => h('button', { type: 'button', 'data-board': v || 'unreal', 'aria-pressed': String(v === boardNow()), onclick: e => { paintBoard(v); try { localStorage.setItem('unrealchess.board', v); } catch { /* this visit only */ } for (const b of row.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); } }, h('i', { class: 'board' }, h('u'), h('u'), h('u'), h('u')), t)));
  const d = h('dialog', { class: 'dialog', 'aria-label': 'Board colours' }, h('div', { class: 'row between' }, h('h2', {}, 'Board colours'), h('button', { class: 'btn plain', type: 'button', onclick: () => d.close() }, 'Close')), row);
  d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
}

export function toast(message, kind = 'info') {
  const box = document.getElementById('toasts'), t = h('div', { class: 'toast ' + kind }, message);
  box.append(t); while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => t.remove(), kind === 'error' ? 7000 : 4000);
}
export const showError = e => { if (e?.name !== 'AbortError') { toast(e?.message || 'Something went wrong.', 'error'); } };

const ROLES = ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king'], TINTS = ['red', 'blue', 'yellow', 'green', 'white'];
export function avatar(player, size = '') {
  const el = h('span', { class: 'avatar ' + size + (player?.bot ? ' bot' : ''), 'aria-hidden': 'true' });
  let n = 0; for (const c of player?.id || player?.username || '?') n = (n * 31 + c.charCodeAt(0)) >>> 0;
  el.append(player?.bot ? piece('black', 'knight') : piece(TINTS[n % 5], ROLES[(n >>> 4) % 6]));
  if (player?.avatarUrl) avatarBlob(player).then(u => { if (u) fill(el, h('img', { src: u, alt: '' })); });
  return el;
}

export async function copyText(text, label) {
  try { await navigator.clipboard.writeText(text); toast(label + ' copied.'); }
  catch { toast('Copying is blocked by the browser. Select the text and copy it yourself.', 'error'); }
}

// Resolves true or false. Focus returns to the opener because <dialog> handles it.
export function confirmDialog(title, text, action) {
  return new Promise(resolve => {
    const d = h('dialog', { class: 'dialog small', 'aria-label': title },
      h('h2', {}, title), h('p', {}, text),
      h('div', { class: 'row end' },
        h('button', { class: 'btn', type: 'button', onclick: () => d.close('no') }, 'Go back'),
        h('button', { class: 'btn danger', type: 'button', onclick: () => d.close('yes') }, action)));
    d.addEventListener('close', () => { resolve(d.returnValue === 'yes'); d.remove(); });
    document.body.append(d); d.showModal();
  });
}

export const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
export const plural = (n, one, many = one + 's') => n + ' ' + (n === 1 ? one : many);
export function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'just now'; if (m < 60) return m + ' min ago';
  if (m < 1440) return Math.round(m / 60) + ' h ago';
  return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

// Quiet synthesised move sounds; no audio files.
let ctx = null, muted = false;
try { muted = localStorage.getItem('unrealchess.muted') === '1'; } catch { /* default on */ }
export const isMuted = () => muted;
export function setMuted(v) { muted = v; try { localStorage.setItem('unrealchess.muted', v ? '1' : '0'); } catch { /* ignore */ } }
export function sound(kind) {
  if (muted || !navigator.userActivation?.hasBeenActive) return;
  try {
    ctx ??= new AudioContext();
    const notes = { move: [[210, 0, .05]], capture: [[150, 0, .07], [95, .04, .09]], check: [[440, 0, .07], [330, .08, .1]], end: [[330, 0, .12], [262, .12, .12], [196, .24, .25]] }[kind];
    for (const [f, at, len] of notes) {
      const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(f * 1.5, t); o.frequency.exponentialRampToValueAtTime(f, t + .03);
      g.gain.setValueAtTime(.18, t); g.gain.exponentialRampToValueAtTime(.001, t + len);
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len);
    }
  } catch { /* audio unavailable */ }
}
