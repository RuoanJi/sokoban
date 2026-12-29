// Canvas renderer. Everything is drawn as chunky blocks seen from slightly
// above: a top face, plus a front face LIFT cells tall.

const LIFT = 0.22;
const RAISE = 0.12; // sprites sit back a little so walls in front don't crop them
const INK = '#2a1712';
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.facing = 'd';
    this.frame = 0;
  }

  load(game, paint) {
    this.game = game;
    this.paint = paint;
    this.facing = 'd';
    this.selected = -1;
    this.routes = null;
    this.hint = null;
    this.celebrate = 0;
    this.snap();
    this.resize();
  }

  /** Jump sprites straight to the game state. */
  snap() {
    this.anim = null;
    this.draw();
  }

  /** Slide the last step in over `ms`. */
  animate(step, ms, reverse = false) {
    this.facing = step.dir;
    if (reduced.matches) return this.snap();
    const d = this.game.delta(step.dir) * (reverse ? -1 : 1);
    this.anim = { at: performance.now(), ms, box: step.box, from: this.game.player - d, d };
    this.wake();
  }

  get busy() {
    return !!this.anim && performance.now() - this.anim.at < this.anim.ms;
  }

  resize() {
    if (!this.game) return;
    const { w, h } = this.game.level;
    const box = this.canvas.parentElement.getBoundingClientRect();
    this.size = Math.max(16, Math.floor(Math.min(box.width / w, box.height / (h + LIFT), 84)));
    const dpr = Math.min(3, devicePixelRatio || 1);
    const cw = this.size * w;
    const ch = Math.ceil(this.size * (h + LIFT));
    this.canvas.style.width = `${cw}px`;
    this.canvas.style.height = `${ch}px`;
    this.canvas.width = Math.round(cw * dpr);
    this.canvas.height = Math.round(ch * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  }

  /** Cell under a client point. Crates win ties because they stand taller. */
  cellAt(clientX, clientY) {
    const { w, h } = this.game.level;
    const r = this.canvas.getBoundingClientRect();
    const x = Math.floor((clientX - r.left) / this.size);
    const y = (clientY - r.top) / this.size - LIFT;
    if (x < 0 || x >= w) return -1;
    const raised = Math.floor(y + LIFT * 0.8 + RAISE);
    if (raised >= 0 && raised < h && this.game.boxAt(raised * w + x) >= 0) return raised * w + x;
    const row = Math.floor(y);
    return row < 0 || row >= h ? -1 : row * w + x;
  }

  wake() {
    if (this.frame) return;
    const loop = () => {
      this.frame = 0;
      this.draw();
      const live = this.busy || (!reduced.matches && (this.hint || this.selected >= 0 || performance.now() < this.celebrate));
      if (live) this.frame = requestAnimationFrame(loop);
      else if (this.anim) { this.anim = null; this.draw(); }
    };
    this.frame = requestAnimationFrame(loop);
  }

  draw() {
    const { game, ctx, size: s, paint } = this;
    if (!game || !s) return;
    const { w, h, wall, floor, goal } = game.level;
    const now = performance.now();
    ctx.clearRect(0, 0, w * s, (h + 1) * s);
    ctx.save();
    ctx.translate(0, LIFT * s);

    for (let i = 0; i < w * h; i++) {
      if (!floor[i]) continue;
      const x = i % w;
      const y = Math.floor(i / w);
      ctx.fillStyle = (x + y) % 2 ? paint.check : paint.floor;
      ctx.fillRect(x * s, y * s, s + 0.5, s + 0.5);
      if (goal[i]) this.goal(x, y);
    }
    if (this.routes) {
      ctx.fillStyle = paint.goal;
      for (const c of this.routes.keys()) {
        ctx.beginPath();
        ctx.arc(((c % w) + 0.5) * s, (Math.floor(c / w) + 0.5 - LIFT / 2) * s, s * 0.11, 0, 7);
        ctx.fill();
      }
    }

    const a = this.anim;
    const k = a ? Math.min(1, (now - a.at) / a.ms) : 1;
    const shift = (cell, moving) => {
      const p = [cell % w, Math.floor(cell / w)];
      if (!moving || !a) return p;
      const dx = Math.abs(a.d) === 1 ? a.d : 0;
      const dy = Math.abs(a.d) === 1 ? 0 : Math.sign(a.d);
      return [p[0] - dx * (1 - k), p[1] - dy * (1 - k)];
    };
    const sprites = game.boxes.map((b, i) => {
      const [x, y] = shift(b, a?.box === i);
      return { y, z: 0, draw: () => this.crate(x, y, !!goal[b], i === this.selected, now, i) };
    });
    const [px, py] = shift(game.player, true);
    sprites.push({ y: py, z: 1, draw: () => this.cat(px, py, k < 1 ? k : 0) });
    for (let i = 0; i < w * h; i++) {
      if (wall[i]) sprites.push({ y: Math.floor(i / w), z: 2, draw: () => this.wall(i % w, Math.floor(i / w), !!wall[i + w]) });
    }
    sprites.sort((p, q) => p.y - q.y || p.z - q.z).forEach((p) => p.draw());
    if (this.hint) this.arrow(now);
    ctx.restore();
  }

  wall(x, y, below) {
    const { ctx, size: s, paint } = this;
    ctx.fillStyle = paint.wall;
    ctx.fillRect(x * s, (y - LIFT) * s, s + 0.5, s + 0.5);
    if (below) return;
    ctx.fillStyle = paint.side;
    ctx.fillRect(x * s, (y + 1 - LIFT) * s, s + 0.5, LIFT * s);
  }

  goal(x, y) {
    const { ctx, size: s, paint } = this;
    ctx.strokeStyle = paint.goal;
    ctx.lineWidth = s * 0.07;
    ctx.beginPath();
    ctx.roundRect((x + 0.17) * s, (y + 0.17 - LIFT / 2) * s, s * 0.66, s * 0.66, s * 0.12);
    ctx.stroke();
    this.leaf(x + 0.5, y + 0.5 - LIFT / 2, 0.17, paint.goal);
  }

  /** Two leaves and a bud, the standard tea pluck. */
  leaf(cx, cy, r, colour) {
    const { ctx, size: s } = this;
    ctx.save();
    ctx.translate(cx * s, (cy + r * 0.7) * s);
    ctx.scale(r * s, r * s);
    ctx.fillStyle = colour;
    for (const [turn, len] of [[-0.95, 1.5], [0.95, 1.5], [0, 1.75]]) {
      ctx.save();
      ctx.rotate(turn);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(0.55, -len * 0.5, 0, -len);
      ctx.quadraticCurveTo(-0.55, -len * 0.5, 0, 0);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  crate(x, y, home, selected, now, i) {
    const { ctx, size: s } = this;
    y -= RAISE;
    let hop = 0;
    if (now < this.celebrate) hop = Math.max(0, Math.sin((this.celebrate - now) / 90 + i)) * 0.1;
    if (selected && !reduced.matches) hop = 0.04 + Math.sin(now / 160) * 0.03;
    const m = 0.07;
    const left = (x + m) * s;
    const top = (y + m - LIFT * 0.8 - hop) * s;
    const side = (1 - 2 * m) * s;
    const tall = LIFT * 0.95 * s;
    ctx.fillStyle = 'rgba(20,8,4,.25)';
    ctx.fillRect(left, (y + 0.85) * s, side, s * 0.12);
    // One outline round top and front together.
    ctx.lineWidth = Math.max(1.5, s * 0.05);
    ctx.strokeStyle = INK;
    ctx.fillStyle = home ? '#cdb489' : '#9c5a26';
    ctx.beginPath();
    ctx.roundRect(left, top, side, side + tall - m * s, s * 0.08);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = home ? '#fff4d8' : '#dd9550';
    ctx.beginPath();
    ctx.roundRect(left, top, side, side - m * s, s * 0.08);
    ctx.fill();
    ctx.stroke();
    const cx = x + 0.5;
    const cy = top / s + (side / s - m) / 2;
    if (home) {
      ctx.fillStyle = '#b62f1b';
      ctx.beginPath();
      ctx.roundRect((cx - 0.24) * s, (cy - 0.24) * s, 0.48 * s, 0.48 * s, s * 0.07);
      ctx.fill();
      this.leaf(cx, cy, 0.15, '#fff4d8');
    } else {
      // Twine tied both ways round the crate.
      ctx.strokeStyle = '#7a3f17';
      ctx.lineWidth = s * 0.06;
      ctx.beginPath();
      ctx.moveTo(cx * s, top + s * 0.03);
      ctx.lineTo(cx * s, top + side + tall - m * s - s * 0.03);
      ctx.moveTo(left + s * 0.03, cy * s);
      ctx.lineTo(left + side - s * 0.03, cy * s);
      ctx.stroke();
      ctx.fillStyle = '#7a3f17';
      ctx.beginPath();
      ctx.arc(cx * s, cy * s, s * 0.08, 0, 7);
      ctx.fill();
    }
  }

  cat(x, y, k) {
    const { ctx, size: s, facing } = this;
    const bob = k ? Math.sin(k * Math.PI) * 0.06 : 0;
    const side = facing === 'l' ? -1 : facing === 'r' ? 1 : 0;
    const back = facing === 'u';
    ctx.save();
    ctx.translate((x + 0.5) * s, (y + 0.44 - LIFT / 2) * s);
    ctx.scale(s, s);
    ctx.lineWidth = 0.05;
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = INK;
    ctx.fillStyle = 'rgba(20,8,4,.25)';
    ctx.beginPath();
    ctx.ellipse(0, 0.4, 0.3, 0.09, 0, 0, 7);
    ctx.fill();
    ctx.translate(0, -bob);
    const tail = () => {
      const dir = side ? -side : 1;
      for (const [c, lw] of [[INK, 0.15], ['#3b3a42', 0.07]]) {
        ctx.strokeStyle = c;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(dir * 0.16, 0.3);
        ctx.quadraticCurveTo(dir * 0.44, 0.3, dir * 0.38, 0.02);
        ctx.stroke();
      }
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.05;
    };
    if (!back) tail();
    ctx.fillStyle = '#fffdf8'; // body
    ctx.beginPath();
    ctx.roundRect(-0.23, 0.02, 0.46, 0.38, 0.16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#d23a22'; // scarf
    ctx.beginPath();
    ctx.roundRect(-0.23, 0.06, 0.46, 0.12, 0.05);
    ctx.fill();
    ctx.stroke();
    const hx = side * 0.05;
    const ear = (d, colour) => {
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.moveTo(hx + d * 0.3, -0.12);
      ctx.lineTo(hx + d * 0.29, -0.47);
      ctx.lineTo(hx + d * 0.06, -0.32);
      ctx.fill();
      ctx.stroke();
    };
    ear(-1, '#3b3a42');
    ear(1, '#fffdf8');
    ctx.fillStyle = '#fffdf8'; // head
    ctx.beginPath();
    ctx.ellipse(hx, -0.12, 0.33, 0.25, 0, 0, 7);
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#3b3a42'; // patch over one ear
    ctx.beginPath();
    ctx.ellipse(hx - 0.24, -0.3, 0.2, 0.2, 0, 0, 7);
    ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.ellipse(hx, -0.12, 0.33, 0.25, 0, 0, 7);
    ctx.stroke();
    if (back) {
      tail();
    } else {
      const f = hx + side * 0.1;
      ctx.fillStyle = INK;
      for (const d of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(f + d * 0.12, -0.09, 0.035, 0.05, 0, 0, 7);
        ctx.fill();
      }
      ctx.fillStyle = '#d9756a';
      ctx.beginPath();
      ctx.ellipse(f, -0.02, 0.035, 0.025, 0, 0, 7);
      ctx.fill();
    }
    ctx.restore();
  }

  arrow(now) {
    const { ctx, size: s, hint, game } = this;
    const d = game.delta(hint.dir);
    const { w } = game.level;
    const turn = { r: 0, d: Math.PI / 2, l: Math.PI, u: -Math.PI / 2 }[hint.dir];
    const slide = reduced.matches ? 0 : (Math.sin(now / 180) + 1) * 0.06;
    const mid = hint.box + d;
    ctx.save();
    ctx.translate((((hint.box % w) + (mid % w)) / 2 + 0.5) * s, ((Math.floor(hint.box / w) + Math.floor(mid / w)) / 2 + 0.5 - RAISE - LIFT * 0.7) * s);
    ctx.rotate(turn);
    ctx.translate(slide * s, 0);
    ctx.scale(s, s);
    ctx.beginPath();
    for (const [x, y] of [[-0.35, -0.11], [0.05, -0.11], [0.05, -0.28], [0.4, 0], [0.05, 0.28], [0.05, 0.11], [-0.35, 0.11]]) ctx.lineTo(x, y);
    ctx.closePath();
    ctx.lineWidth = 0.1;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.restore();
  }
}
