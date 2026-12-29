// Pure Sokoban rules. No DOM, so it runs in the browser, in workers and in Node.

export const DIRS = { u: [0, -1], d: [0, 1], l: [-1, 0], r: [1, 0] };

/** Parse XSB rows into a board. Cells are indexed y * w + x. */
export function parseLevel(rows) {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const wall = new Uint8Array(w * h);
  const goal = new Uint8Array(w * h);
  const floor = new Uint8Array(w * h);
  const boxes = [];
  let player = -1;
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = row[x];
      const i = y * w + x;
      if (c === '#') wall[i] = 1;
      if (c === '.' || c === '*' || c === '+') goal[i] = 1;
      if (c === '$' || c === '*') boxes.push(i);
      if (c === '@' || c === '+') player = i;
    }
  });
  // Floor is whatever the keeper could reach if there were no crates.
  const stack = [player];
  floor[player] = 1;
  while (stack.length) {
    const c = stack.pop();
    for (const d of [1, -1, w, -w]) {
      const n = c + d;
      if (n >= 0 && n < w * h && !wall[n] && !floor[n]) {
        floor[n] = 1;
        stack.push(n);
      }
    }
  }
  return { w, h, wall, goal, floor, boxes, player };
}

export class Game {
  constructor(rows) {
    this.rows = rows;
    this.level = parseLevel(rows);
    this.reset();
  }

  reset() {
    this.player = this.level.player;
    this.boxes = [...this.level.boxes];
    this.history = []; // { dir, box } where box is the index pushed, or -1
    this.future = [];
    this.pushes = 0;
  }

  get moves() {
    return this.history.length;
  }

  get solved() {
    return this.boxes.every((b) => this.level.goal[b]);
  }

  /** Move log in LURD notation: capitals are pushes. */
  get log() {
    return this.history.map((s) => (s.box >= 0 ? s.dir.toUpperCase() : s.dir)).join('');
  }

  delta(dir) {
    const [dx, dy] = DIRS[dir];
    return dy * this.level.w + dx;
  }

  boxAt(cell) {
    return this.boxes.indexOf(cell);
  }

  isFree(cell) {
    return this.level.floor[cell] === 1 && this.boxAt(cell) < 0;
  }

  /** Try to step. Returns null if blocked, otherwise { dir, box }. */
  move(dir, keepFuture = false) {
    const d = this.delta(dir);
    const to = this.player + d;
    if (!this.level.floor[to]) return null;
    const box = this.boxAt(to);
    if (box >= 0) {
      if (!this.isFree(to + d)) return null;
      this.boxes[box] = to + d;
      this.pushes++;
    }
    this.player = to;
    const step = { dir, box };
    this.history.push(step);
    if (!keepFuture) this.future = [];
    return step;
  }

  undo() {
    const step = this.history.pop();
    if (!step) return null;
    const d = this.delta(step.dir);
    if (step.box >= 0) {
      this.boxes[step.box] -= d;
      this.pushes--;
    }
    this.player -= d;
    this.future.push(step.dir);
    return step;
  }

  redo() {
    const dir = this.future.pop();
    return dir ? this.move(dir, true) : null;
  }

  /** Shortest walk to a cell without pushing, as a direction string, or null. */
  pathTo(target, from = this.player, boxes = this.boxes) {
    if (from === target) return '';
    const blocked = new Set(boxes);
    if (!this.level.floor[target] || blocked.has(target)) return null;
    const prev = new Map([[from, null]]);
    const queue = [from];
    for (let i = 0; i < queue.length; i++) {
      const c = queue[i];
      for (const dir in DIRS) {
        const n = c + this.delta(dir);
        if (!this.level.floor[n] || blocked.has(n) || prev.has(n)) continue;
        prev.set(n, [c, dir]);
        if (n === target) {
          let path = '';
          for (let at = n; prev.get(at); at = prev.get(at)[0]) path = prev.get(at)[1] + path;
          return path;
        }
        queue.push(n);
      }
    }
    return null;
  }

  /**
   * Every cell one crate can be pushed to with the other crates left alone.
   * Returns Map(cell -> direction string that gets it there in fewest pushes).
   */
  boxRoutes(boxIndex) {
    const others = this.boxes.filter((_, i) => i !== boxIndex);
    const start = { box: this.boxes[boxIndex], player: this.player, path: '' };
    const seen = new Set();
    const routes = new Map();
    const queue = [start];
    for (let i = 0; i < queue.length; i++) {
      const s = queue[i];
      for (const dir in DIRS) {
        const d = this.delta(dir);
        const to = s.box + d;
        if (!this.level.floor[to] || others.includes(to)) continue;
        const key = to * 4 + 'udlr'.indexOf(dir);
        if (seen.has(key)) continue;
        const walk = this.pathTo(s.box - d, s.player, [...others, s.box]);
        if (walk === null) continue;
        seen.add(key);
        const next = { box: to, player: s.box, path: s.path + walk + dir };
        if (!routes.has(to) && to !== start.box) routes.set(to, next.path);
        queue.push(next);
      }
    }
    return routes;
  }
}
