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
