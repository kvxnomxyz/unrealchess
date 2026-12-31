// Board renderer for 8x8 and the 14x14 cross. Reports a chosen server-legal move; decides nothing itself.
import { h, svg, piece, fill } from './ui.js';
import { FILES, parseMove } from './chess.js';
import { KINDS, moveIcon } from './moves.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Board {
  constructor({ onMove = () => {}, onSelect = () => {}, onPremove = () => {} } = {}) {
    this.onMove = onMove; this.onSelect = onSelect; this.onPremove = onPremove; this.drawn = new Map();
    this.size = 0; this.turns = 0; this.pieces = new Map(); this.sq = new Map();
    this.legal = []; this.selected = null; this.drop = null; this.state = {};
    this.squares = h('div', { class: 'squares', role: 'grid', 'aria-label': 'Chess board' });
    this.layer = h('div', { class: 'layer' });
    this.arrows = svg('svg', { class: 'arrows', 'aria-hidden': 'true' });
    this.overlay = h('div', { class: 'overlay' });
    this.el = h('div', { class: 'board' }, this.squares, this.layer, this.arrows, this.overlay);
    this.el.addEventListener('pointerdown', e => e.button === 2 ? this.draw(e) : this.down(e));
    this.el.addEventListener('contextmenu', e => e.preventDefault());
    this.squares.addEventListener('keydown', e => this.key(e));
    // detail 0 means keyboard or assistive tech; pointers are handled above.
    this.squares.addEventListener('click', e => { const s = e.target.closest('.sq')?.dataset.sq; if (s && e.detail === 0) this.tap(s); });
  }

  // state: {size, valid, board, legal, last, check, best, mark, interactive}
  set(state, { animate = true } = {}) {
    this.state = state; this.legal = state.interactive ? state.legal.map(parseMove).filter(Boolean) : [];
    if (state.size !== this.size || !this.sq.size) { this.size = state.size; this.build(); }
    if (state.last !== this.lastSeen) { this.drawn.clear(); this.lastSeen = state.last; }
    if (this.selected && !this.legal.some(m => m.from === this.selected) && !(state.premoveColor && state.board[this.selected]?.color === state.premoveColor)) this.selected = null;
    if (this.drop && !this.legal.some(m => m.drop === this.drop)) this.drop = null;
    this.overlay.replaceChildren(); this.promoting = false;
    this.sync(state.board, state.last, animate && !calm.matches);
    this.paint();
  }
  rotate(turns) { this.turns = turns % 4; if (this.size) { this.build(); this.paint(); } }

  xy(s) { return [FILES.indexOf(s[0]), Number(s.slice(1)) - 1]; }
  // Column and row on screen, from the top left, after rotation.
  view(s) {
    let [x, y] = this.xy(s); const n = this.size - 1;
    for (let i = 0; i < this.turns; i++) [x, y] = [n - y, x];
    return [x, n - y];
  }
  at(col, row) {
    const n = this.size - 1; let x = col, y = n - row;
    for (let i = 0; i < this.turns; i++) [x, y] = [y, n - x];
    const s = FILES[x] + (y + 1); return this.sq.has(s) ? s : null;
  }
  place(el, s) { const [c, r] = this.view(s); el.style.transform = `translate(${c * 100}%,${r * 100}%)`; }

  build() {
    const n = this.size, cells = [];
    this.el.style.setProperty('--n', n); this.el.classList.toggle('cross', n === 14); this.sq.clear();
    this.arrows.setAttribute('viewBox', `0 0 ${n} ${n}`);
    const valid = this.state.valid ? new Set(this.state.valid) : null;
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) {
      const s = FILES[x] + (y + 1); if (valid && !valid.has(s)) continue;
      const b = h('button', { type: 'button', class: 'sq ' + ((x + y) % 2 ? 'light' : 'dark'), 'data-sq': s, tabIndex: -1 });
      this.sq.set(s, b);
    }
    for (const [s, b] of this.sq) {
      const [c, r] = this.view(s); b.style.gridColumn = c + 1; b.style.gridRow = r + 1;
      const file = r === n - 1 || !this.at(c, r + 1), rank = c === 0 || !this.at(c - 1, r), odd = this.turns % 2;
      if (file) b.append(h('span', { class: 'co f' }, odd ? s.slice(1) : s[0]));
      if (rank) b.append(h('span', { class: 'co r' }, odd ? s[0] : s.slice(1)));
      cells.push([r * n + c, b]);
    }
    fill(this.squares, cells.sort((a, b) => a[0] - b[0]).map(x => x[1]));
    this.focusSq = null; for (const [s, p] of this.pieces) this.place(p.el, s);
  }

  // Reuse piece elements so any change (castling, 960, explosions, drops) animates from its diff.
  sync(next, last, animate) {
    this.layer.classList.toggle('still', !animate);
    const old = this.pieces, out = new Map(), hint = parseMove(last), need = [];
    const take = (from, to, spec) => {
      const p = old.get(from); old.delete(from);
      if (from !== to) { if (animate) this.trail(p.el, from, to); this.place(p.el, to); }
      this.look(p, spec); out.set(to, p);
    };
    if (hint?.from && old.has(hint.from) && next[hint.to]?.color === old.get(hint.from).color && !(next[hint.from]?.color === old.get(hint.from).color && next[hint.from]?.role === old.get(hint.from).role)
      && (hint.promotion || next[hint.to].role === old.get(hint.from).role)) {
      const captured = old.get(hint.to); if (captured) { old.delete(hint.to); this.vanish(captured, animate); }
      take(hint.from, hint.to, next[hint.to]);
    }
    for (const [s, spec] of Object.entries(next)) {
      if (out.has(s)) continue;
      const p = old.get(s); if (p && p.color === spec.color && p.role === spec.role) take(s, s, spec); else need.push([s, spec]);
    }
    for (const [s, spec] of need) {
      const from = [...old].find(([, p]) => p.color === spec.color && p.role === spec.role)?.[0];
      if (from) { take(from, s, spec); continue; }
      const el = h('div', { class: 'man' }); this.place(el, s); this.layer.append(el);
      const p = { el }; this.look(p, spec); out.set(s, p);
    }
    for (const p of old.values()) this.vanish(p, animate);
    this.pieces = out;
  }
  look(p, spec) {
    if (p.color !== spec.color || p.role !== spec.role) { p.color = spec.color; p.role = spec.role; fill(p.el, piece(spec.color, spec.role)); }
    p.el.classList.toggle('immortal', !!spec.immortal); p.immortal = !!spec.immortal;
  }
  vanish(p, animate) { if (!animate) { p.el.remove(); return; } p.el.classList.add('gone'); setTimeout(() => p.el.remove(), 260); }
  // The split image: two tinted copies that lag behind the real piece.
  trail(el, from, to) {
    for (const side of ['a', 'b']) {
      const g = el.cloneNode(true); g.className = 'man ghost ' + side; this.place(g, from); this.layer.prepend(g);
      g.getBoundingClientRect(); this.place(g, to); setTimeout(() => g.remove(), 520);
    }
  }

  paint() {
    const { last, check, mark, best, interactive } = this.state, lm = parseMove(last);
    const targets = this.legal.filter(m => this.selected ? m.from === this.selected : this.drop && m.drop === this.drop);
    const to = new Set(targets.map(m => m.to)), movable = new Set(this.legal.map(m => m.from));
    this.el.classList.toggle('live', !!interactive || !!this.state.premoveColor);
    for (const [s, b] of this.sq) {
      const p = this.pieces.get(s), c = b.classList;
      c.toggle('last', !!lm && (lm.from === s || lm.to === s)); c.toggle('sel', this.selected === s);
      c.toggle('to', to.has(s)); c.toggle('take', to.has(s) && !!p); c.toggle('check', check === s); c.toggle('pre', this.state.pre?.from === s || this.state.pre?.to === s); c.toggle('can', movable.has(s));
      b.setAttribute('aria-label', s + (p ? ', ' + p.color + ' ' + p.role + (p.immortal ? ', immortal' : '') : '') + (to.has(s) ? ', can move here' : ''));
      b.tabIndex = -1;
    }
    const focus = this.sq.get(this.focusSq) || this.sq.get([...movable][0]) || this.sq.values().next().value; if (focus) focus.tabIndex = 0;
    this.arrows.replaceChildren(); const bm = parseMove(best);
    if (bm) this.arrow(bm);
    for (const m of this.drawn.values()) this.arrow(m, 'mine');
    this.squares.className = 'squares' + (mark ? ' rated ck-' + mark.kind : ''); this.overlay.querySelector('.mark')?.remove();
    if (mark) { const [c, r] = this.view(mark.sq); this.overlay.append(h('span', { class: 'mark', title: KINDS[mark.kind].label, style: { left: (c + 1) / this.size * 100 + '%', top: r / this.size * 100 + '%' } }, moveIcon(mark.kind))); }
  }
  // Right-click a square to circle it, or drag to draw an arrow. Any left click clears them.
  draw(e) {
    const from = this.hit(e); if (!from) return;
    const stop = ev => { removeEventListener('pointerup', stop); const to = this.hit(ev); if (!to) return; const k = from + to; if (this.drawn.has(k)) this.drawn.delete(k); else this.drawn.set(k, { from: from === to ? null : from, to }); this.paint(); };
    addEventListener('pointerup', stop);
  }
  arrow(m, cls = '') {
    const [x2, y2] = this.view(m.to).map(v => v + .5);
    if (!m.from) { this.arrows.append(svg('circle', { cx: x2, cy: y2, r: .44, class: 'ring ' + cls })); return; }
    const [x1, y1] = this.view(m.from).map(v => v + .5), a = Math.atan2(y2 - y1, x2 - x1), px = (x, y) => (x1 + x * Math.cos(a) - y * Math.sin(a)).toFixed(3) + ' ' + (y1 + x * Math.sin(a) + y * Math.cos(a)).toFixed(3), L = Math.hypot(x2 - x1, y2 - y1);
    this.arrows.append(svg('path', { d: `M${px(.3, -.08)}L${px(L - .42, -.08)}L${px(L - .42, -.24)}L${px(L - .06, 0)}L${px(L - .42, .24)}L${px(L - .42, .08)}L${px(.3, .08)}Z`, class: cls }));
  }

  pickDrop(role) { this.selected = null; this.drop = this.drop === role ? null : role; this.paint(); this.onSelect(); }
  tap(s) {
    if (this.promoting) return;
    this.focusSq = s; const sel = this.selected, options = this.legal.filter(m => m.to === s && (sel ? m.from === sel : this.drop && m.drop === this.drop));
    if (options.length) { this.choose(options); return; }
    this.drop = null; this.selected = sel !== s && this.legal.some(m => m.from === s) ? s : null; this.paint(); this.onSelect();
  }
  choose(options) {
    if (options.length === 1) { this.commit(options[0]); return; }
    // Several legal moves with the same squares only differ by promotion.
    const color = this.pieces.get(options[0].from).color, [c, r] = this.view(options[0].to); this.promoting = true;
    const close = () => { this.promoting = false; this.selected = null; this.overlay.replaceChildren(); this.paint(); };
    const box = h('div', { class: 'promo', role: 'dialog', 'aria-label': 'Choose a promotion', style: { [c < this.size / 2 ? 'left' : 'right']: (c < this.size / 2 ? c : this.size - 1 - c) / this.size * 100 + '%', [r < this.size / 2 ? 'top' : 'bottom']: (r < this.size / 2 ? r : this.size - 1 - r) / this.size * 100 + '%' } },
      options.map(m => h('button', { type: 'button', 'aria-label': 'Promote to ' + m.promotion, onclick: () => { this.promoting = false; this.commit(m); } }, piece(color, m.promotion))));
    fill(this.overlay, h('div', { class: 'veil', onclick: close }), box);
    box.addEventListener('keydown', e => { if (e.key === 'Escape') { close(); this.sq.get(options[0].from)?.focus(); } });
    box.firstChild.focus({ preventScroll: true });
  }
  commit(m) { this.selected = this.drop = null; this.legal = []; this.overlay.replaceChildren(); this.onMove(m); }

  key(e) {
    const d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key], s = e.target.closest('.sq')?.dataset.sq;
    if (e.key === 'Escape') { this.selected = this.drop = null; this.paint(); return; }
    if (!d || !s) return; e.preventDefault(); e.stopPropagation();
    const [c, r] = this.view(s), n = this.at(c + d[0], r + d[1]); if (!n) return;
    this.sq.get(s).tabIndex = -1; this.focusSq = n; const b = this.sq.get(n); b.tabIndex = 0; b.focus();
  }
  hit(e) { const r = this.el.getBoundingClientRect(), c = Math.floor((e.clientX - r.left) / r.width * this.size), w = Math.floor((e.clientY - r.top) / r.height * this.size); return c < 0 || w < 0 || c >= this.size || w >= this.size ? null : this.at(c, w); }
  down(e) {
    if (e.button || e.target.closest('.promo,.veil')) return;
    if (this.drawn.size) { this.drawn.clear(); this.paint(); }
    const pre = !this.state.interactive && this.state.premoveColor, s = this.hit(e); if (!s || this.promoting || !(this.state.interactive || pre)) return;
    if (pre && this.pieces.get(s)?.color !== pre) { const from = this.selected; this.selected = null; this.onPremove(from ? { from, to: s } : null); this.paint(); return; }
    const mine = pre || this.legal.some(m => m.from === s), isTarget = this.legal.some(m => m.to === s && (this.selected ? m.from === this.selected : this.drop && m.drop === this.drop));
    if (!mine || isTarget) { this.tap(s); return; }
    const was = this.selected === s; this.selected = s; this.drop = null; this.focusSq = s; this.paint(); this.onSelect();
    const p = this.pieces.get(s), box = this.el.getBoundingClientRect(), cell = box.width / this.size; let dragging = false;
    const move = ev => {
      if (ev.pointerId !== e.pointerId) return;
      if (!dragging && Math.hypot(ev.clientX - e.clientX, ev.clientY - e.clientY) < 5) return;
      dragging = true; p.el.classList.add('drag');
      p.el.style.transform = `translate(${ev.clientX - box.left - cell / 2}px,${ev.clientY - box.top - cell / 2}px)`;
    };
    const stop = ev => {
      if (ev.pointerId !== e.pointerId) return;
      for (const [t, f] of [['pointermove', move], ['pointerup', stop], ['pointercancel', stop]]) removeEventListener(t, f);
      if (!dragging) { if (was) { this.selected = null; this.paint(); } return; }
      p.el.classList.remove('drag');
      const t = ev.type === 'pointerup' ? this.hit(ev) : null, options = this.legal.filter(m => m.from === s && m.to === t);
      // Snap without gliding: the player already carried the piece there.
      this.layer.classList.add('still'); this.place(p.el, this.pieces.get(s) === p ? s : t || s); p.el.getBoundingClientRect(); this.layer.classList.remove('still');
      if (pre && !this.state.interactive) { if (t && t !== s) { this.selected = null; this.onPremove({ from: s, to: t }); } return; }
      if (options.length && this.pieces.get(s) === p) this.choose(options.map(m => ({ ...m, dragged: true })));
    };
    addEventListener('pointermove', move); addEventListener('pointerup', stop); addEventListener('pointercancel', stop);
  }
}
