// A chessboard on a Moebius strip. The strip has an odd number of ranks: that is the
// only way the colours still alternate after the half twist joins it to itself.
import { spriteDoc } from './ui.js';

const RANKS = 35, FILES = 4, R = 2.05, W = .92;
const point = (u, v) => { const c = Math.cos(u / 2), r = R + v * W * c; return [r * Math.cos(u), v * W * Math.sin(u / 2), r * Math.sin(u)]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
const normal = (u, v) => unit(cross(sub(point(u + .01, v), point(u - .01, v)), sub(point(u, v + .01), point(u, v - .01))));
const MEN = [['king', 'w', 1, 1], ['pawn', 'w', 4, 2], ['knight', 'w', 7, 0], ['queen', 'b', 11, 2], ['pawn', 'b', 13, 1], ['rook', 'b', 16, 3], ['bishop', 'w', 19, 1], ['pawn', 'w', 22, 2], ['knight', 'b', 25, 1], ['king', 'b', 28, 2], ['pawn', 'b', 30, 0], ['rook', 'w', 33, 2]];

export function mountHero(canvas) {
  const ctx = canvas.getContext('2d'), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const shapes = {}; for (const r of ['pawn', 'knight', 'bishop', 'rook', 'queen', 'king']) {
    const s = spriteDoc.querySelector('#p-' + r); shapes[r] = [new Path2D(s.querySelector('.b').getAttribute('d')), new Path2D(s.querySelector('.d').getAttribute('d'))];
  }
  const fold = new Path2D('M32 0H64V64H26L38 40L28 26Z');
  let yaw = .55, pitch = .5, walk = 0, grab = null, raf = 0, seen = true, last = 0, w = 0, hgt = 0;

  function draw() {
    const dpr = Math.min(2, devicePixelRatio || 1); w = canvas.clientWidth; hgt = canvas.clientHeight; if (!w) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hgt * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(hgt * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, hgt);
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), zoom = Math.min(w / 7.1, hgt / 5.1);
    const turn = ([x, y, z]) => { const a = x * cy - z * sy, b = x * sy + z * cy; return [a, y * cp - b * sp, y * sp + b * cp]; };
    const proj = p => { const [x, y, z] = turn(p), k = 9 / (9 - z); return [w / 2 + x * zoom * k, hgt / 2 - y * zoom * k, z, k]; };
    const items = [], du = Math.PI * 2 / RANKS;
    for (let i = 0; i < RANKS; i++) for (let j = 0; j < FILES; j++) {
      const u = i * du, a = -1 + 2 * j / FILES, b = a + 2 / FILES, q = [[u, a], [u + du, a], [u + du, b], [u, b]].map(([x, y]) => proj(point(x, y)));
      const n = turn(normal(u + du / 2, (a + b) / 2)), facing = Math.abs(n[2]), light = Math.abs(n[0] * -.35 + n[1] * .75 + n[2] * .55);
      items.push({ z: (q[0][2] + q[1][2] + q[2][2] + q[3][2]) / 4, q, odd: (i + j) % 2, t: .3 + .55 * light + .15 * facing });
    }
    for (const [role, color, i, j] of MEN) {
      const u = (i + .5) * du + walk, v = -1 + (2 * j + 1) / FILES, p = point(u, v), n = normal(u, v), size = .74;
      const foot = proj(p), head = proj(p.map((x, k) => x + n[k] * size));
      items.push({ z: (foot[2] * .4 + head[2] * .6) + (head[2] > foot[2] ? .14 : -.3), man: role, color, foot, head, size: size * zoom * foot[3] });
    }
    items.sort((a, b) => a.z - b.z);
    for (const it of items) {
      if (it.q) {
        const [a, b] = it.odd ? [[214, 222, 200], [214, 222, 200]] : [[80, 104, 78], [80, 104, 78]], k = it.t, c = a.map((x, m) => Math.round(x * k + b[m] * 0 + 14 * (1 - k)));
        ctx.beginPath(); it.q.forEach((p, m) => m ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath();
        ctx.fillStyle = ctx.strokeStyle = `rgb(${c})`; ctx.lineWidth = .8; ctx.fill(); ctx.stroke();
      } else {
        let ux = it.head[0] - it.foot[0], uy = it.head[1] - it.foot[1]; const len = Math.hypot(ux, uy) || 1; ux /= len; uy /= len;
        // Seen from above a piece is foreshortened, but never flatter than half its height.
        const tall = Math.max(len, it.size * .55) / 54, wide = it.size / 54;
        ctx.save(); ctx.transform(-uy * wide, ux * wide, -ux * tall, -uy * tall, it.foot[0], it.foot[1]); ctx.translate(-32, -57);
        const [body, detail] = shapes[it.man], white = it.color === 'w';
        ctx.lineJoin = 'round'; ctx.lineWidth = 4.5; ctx.strokeStyle = '#0d100e'; ctx.stroke(body);
        ctx.fillStyle = white ? '#f4f3e8' : '#a6e66a'; ctx.fill(body);
        ctx.save(); ctx.clip(fold); ctx.fillStyle = white ? '#c5cab8' : '#6fae3c'; ctx.fill(body); ctx.restore();
        ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.stroke(detail); ctx.restore();
      }
    }
  }
  function frame(t) { raf = 0; const dt = Math.min(50, t - last); last = t; if (!grab) { walk = (walk + dt * .00007) % (Math.PI * 4); yaw += dt * .00005; } draw(); kick(); }
  function kick() { if (!raf && seen && !calm.matches && !document.hidden) raf = requestAnimationFrame(frame); }
  const down = e => { grab = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); };
  const move = e => { if (!grab) return; yaw += (e.clientX - grab[0]) * .007; if (e.pointerType === 'mouse') pitch = Math.max(-1.2, Math.min(1.2, pitch + (e.clientY - grab[1]) * .006)); grab = [e.clientX, e.clientY]; draw(); };
  const up = () => { grab = null; };
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; kick(); }), ro = new ResizeObserver(draw); io.observe(canvas); ro.observe(canvas);
  document.addEventListener('visibilitychange', kick); draw(); kick();
  return () => { seen = false; cancelAnimationFrame(raf); io.disconnect(); ro.disconnect(); document.removeEventListener('visibilitychange', kick); };
}
