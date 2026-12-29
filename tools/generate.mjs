// Level generator. Draws a random room, places goals, then searches BACKWARDS
// (pulling crates) breadth-first from every solved position. The deepest
// positions are the hardest starts that room has, and because the search is
// breadth-first their depth is exactly the minimum number of pushes.
//
//   node tools/generate.mjs [seconds] [seed]
//
// Writes js/levels.js and tests/solutions.json.

import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { solve } from '../js/solver.js';

const PER_WORLD = 25;
const WORLDS = ['white', 'green', 'yellow', 'oolong', 'red', 'dark'];

// Hand-drawn openers that teach one idea each.
const OPENERS = [
  ['#######', '#@ $ .#', '#######'],
  ['#######', '#    .#', '# $   #', '#@    #', '#######'],
  ['#####  ', '#@  ###', '# $$  #', '# . . #', '#######'],
];


function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- rooms

function makeRoom(rand, iw, ih) {
  const int = (n) => Math.floor(rand() * n);
  const w = iw + 2;
  const h = ih + 2;
  const f = new Uint8Array(w * h);
  for (let y = 1; y <= ih; y++) for (let x = 1; x <= iw; x++) f[y * w + x] = 1;
  const mirror = rand() < 0.3 ? 1 + int(2) : 0;
  const block = (x, y) => {
    if (x < 1 || y < 1 || x > iw || y > ih) return;
    f[y * w + x] = 0;
    if (mirror === 1) f[y * w + (w - 1 - x)] = 0;
    if (mirror === 2) f[(h - 1 - y) * w + (w - 1 - x)] = 0;
  };
  for (let n = int(4); n > 0; n--) { // bites out of the corners
    const cw = 1 + int(Math.max(1, iw >> 1));
    const ch = 1 + int(Math.max(1, ih >> 1));
    const right = rand() < 0.5;
    const low = rand() < 0.5;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) block(right ? iw - x : 1 + x, low ? ih - y : 1 + y);
  }
  const target = iw * ih * (0.06 + rand() * 0.2);
  for (let n = 0; n < target; ) { // pillars and stub walls
    const x = 1 + int(iw);
    const y = 1 + int(ih);
    const horizontal = rand() < 0.5;
    const len = 1 + int(3);
    for (let i = 0; i < len; i++) block(x + (horizontal ? i : 0), y + (horizontal ? 0 : i));
    n += len * (mirror ? 2 : 1);
  }
  const N = [1, -1, w, -w];
  if (rand() < 0.8) { // dead ends rarely add anything
    for (let changed = true; changed; ) {
      changed = false;
      for (let i = 0; i < f.length; i++) {
        if (f[i] && N.filter((d) => !f[i + d]).length >= 3) { f[i] = 0; changed = true; }
      }
    }
  }
  // Keep the largest connected area.
  const seen = new Uint8Array(w * h);
  let area = [];
  for (let i = 0; i < f.length; i++) {
    if (!f[i] || seen[i]) continue;
    const comp = [i];
    seen[i] = 1;
    for (let j = 0; j < comp.length; j++) for (const d of N) {
      const n = comp[j] + d;
      if (f[n] && !seen[n]) { seen[n] = 1; comp.push(n); }
    }
    if (comp.length > area.length) area = comp;
  }
  f.fill(0);
  for (const c of area) f[c] = 1;
  // Wide open halls make dull, shapeless puzzles.
  let open = 0;
  for (let y = 1; y < h - 2; y++) for (let x = 1; x < w - 2; x++) {
    let all = true;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (!f[(y + b) * w + x + a]) all = false;
    if (all) open++;
  }
  return { w, h, f, area: area.sort((a, b) => a - b), open };
}

function pickGoals(rand, room, k) {
  const { area, w } = room;
  const pick = () => area[Math.floor(rand() * area.length)];
  const goals = new Set([pick()]);
  const clustered = rand() < 0.65;
  for (let tries = 0; goals.size < k && tries < 200; tries++) {
    const c = pick();
    if (clustered && ![1, -1, w, -w].some((d) => goals.has(c + d))) continue;
    goals.add(c);
  }
  return goals.size === k ? [...goals] : null;
}

// ------------------------------------------------------- reverse search

const CAP = 1_200_000;
const HASH = 1 << 22;
let keys, parents, table;

function hardest(rand, room, goals) {
  const { area, w } = room;
  const n = area.length;
  const k = goals.length;
  const id = new Map(area.map((c, i) => [c, i]));
  const nb = new Int8Array(n * 4).fill(-1);
  area.forEach((c, i) => [-w, w, -1, 1].forEach((d, j) => { if (id.has(c + d)) nb[i * 4 + j] = id.get(c + d); }));
  keys ??= new Float64Array(CAP);
  parents ??= new Int32Array(CAP);
  table ??= new Int32Array(HASH);
  table.fill(-1);
  let count = 0;

  const occ = new Uint8Array(n);
  const stamp = new Int32Array(n);
  const queue = new Int32Array(n);
  let tick = 0;
  const flood = (from) => {
    tick++;
    let m = 0;
    let min = from;
    queue[m++] = from;
    stamp[from] = tick;
    for (let i = 0; i < m; i++) {
      const c = queue[i];
      if (c < min) min = c;
      for (let j = 0; j < 4; j++) {
        const t = nb[c * 4 + j];
        if (t >= 0 && !occ[t] && stamp[t] !== tick) { stamp[t] = tick; queue[m++] = t; }
      }
    }
    return min;
  };
  const add = (key, parent) => {
    let slot = (Math.imul(key % 4294967296 | 0, 0x9e3779b1) ^ Math.imul((key / 4294967296) | 0, 0x85ebca6b)) >>> 10;
    while (table[slot] >= 0) {
      if (keys[table[slot]] === key) return;
      slot = (slot + 1) & (HASH - 1);
    }
    if (count >= CAP) return;
    table[slot] = count;
    keys[count] = key;
    parents[count++] = parent;
  };
  const boxes = new Int32Array(k);
  const tmp = new Int32Array(k);
  const encode = (arr, region) => {
    let key = 0;
    for (let i = 0; i < k; i++) key = key * 64 + arr[i];
    return key * 64 + region;
  };
  const decode = (key, out) => {
    const region = key % 64;
    key = Math.floor(key / 64);
    for (let i = k - 1; i >= 0; i--) { out[i] = key % 64; key = Math.floor(key / 64); }
    return region;
  };

  const g = goals.map((c) => id.get(c)).sort((a, b) => a - b);
  const isGoal = new Uint8Array(n);
  for (const b of g) { occ[b] = 1; isGoal[b] = 1; }
  for (let i = 0; i < n; i++) if (!occ[i] && flood(i) === i) add(encode(g, i), -1);
  for (const b of g) occ[b] = 0;

  const layers = [0];
  let head = 0;
  while (head < count) {
    const end = count;
    layers.push(end);
    for (; head < end; head++) {
      const region = decode(keys[head], boxes);
      for (let i = 0; i < k; i++) occ[boxes[i]] = 1;
      flood(region);
      const options = [];
      for (let i = 0; i < k; i++) for (let j = 0; j < 4; j++) {
        const p1 = nb[boxes[i] * 4 + j];
        if (p1 < 0 || stamp[p1] !== tick) continue;
        const p2 = nb[p1 * 4 + j];
        if (p2 >= 0 && !occ[p2]) options.push(i, p1, p2);
      }
      for (let o = 0; o < options.length; o += 3) {
        const [i, p1, p2] = [options[o], options[o + 1], options[o + 2]];
        occ[boxes[i]] = 0;
        occ[p1] = 1;
        tmp.set(boxes);
        tmp[i] = p1;
        for (let a = i; a > 0 && tmp[a - 1] > tmp[a]; a--) [tmp[a - 1], tmp[a]] = [tmp[a], tmp[a - 1]];
        for (let a = i; a < k - 1 && tmp[a + 1] < tmp[a]; a++) [tmp[a + 1], tmp[a]] = [tmp[a], tmp[a + 1]];
        add(encode(tmp, flood(p2)), head);
        occ[p1] = 0;
        occ[boxes[i]] = 1;
      }
      for (let i = 0; i < k; i++) occ[boxes[i]] = 0;
    }
    if (count >= CAP) break; // finished layers are still exact
  }
  if (layers[layers.length - 1] === count) layers.pop();
  const depth = layers.length - 1;
  if (depth < 3) return null;

  // Among the deepest starts, prefer the one that juggles crates the most.
  let best = null;
  const from = layers[Math.max(0, depth - 2)];
  for (let t = 0; t < 300; t++) {
    let s = from + Math.floor(rand() * (Math.min(count, layers[depth] + 50000) - from));
    const start = s;
    const a = new Int32Array(k);
    const b = new Int32Array(k);
    const region = decode(keys[s], a);
    const startBoxes = [...a];
    let onGoal = 0;
    for (const c of a) onGoal += isGoal[c];
    if (onGoal > (k > 3 ? 1 : 0)) continue;
    let pushes = 0, changes = 0, lines = 0, lastTo = -1, lastDelta = 0;
    const moved = new Set();
    const label = new Map(startBoxes.map((c, i) => [c, i]));
    while (parents[s] >= 0) {
      s = parents[s];
      decode(keys[s], b);
      const src = [...a].find((c) => !b.includes(c));
      const dst = [...b].find((c) => !a.includes(c));
      const delta = area[dst] - area[src];
      if (src !== lastTo) { changes++; lines++; } else if (delta !== lastDelta) lines++;
      const who = label.get(src);
      label.delete(src);
      label.set(dst, who);
      moved.add(who);
      lastTo = dst;
      lastDelta = delta;
      pushes++;
      a.set(b);
    }
    if (moved.size < k) continue;
    const score = changes * 2 + lines + pushes * 0.7;
    if (!best || score > best.score) best = { score, start, startBoxes, region, pushes, changes, lines };
  }
  if (!best) return null;
  for (const c of best.startBoxes) occ[c] = 1;
  flood(best.region);
  const cells = [...area.keys()].filter((i) => stamp[i] === tick);
  const plain = cells.filter((i) => !isGoal[i]);
  const spot = (plain.length ? plain : cells)[Math.floor(rand() * (plain.length || cells.length))];
  return { ...best, k, floors: n, states: count, rows: draw(room, goals, best.startBoxes.map((i) => area[i]), area[spot]) };
}

function draw({ w, h, f }, goals, boxes, player) {
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : f[y * w + x]);
  const grid = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!f[i]) {
      let near = false;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (at(x + a, y + b)) near = true;
      grid.push(near ? '#' : ' ');
    } else {
      const g = goals.includes(i);
      grid.push(boxes.includes(i) ? (g ? '*' : '$') : player === i ? (g ? '+' : '@') : g ? '.' : ' ');
    }
  }
  const rows = [];
  for (let y = 0; y < h; y++) rows.push(grid.slice(y * w, y * w + w).join('').trimEnd());
  while (!rows[0]) rows.shift();
  while (!rows.at(-1)) rows.pop();
  const indent = Math.min(...rows.map((r) => r.length - r.trimStart().length));
  return rows.map((r) => r.slice(indent));
}

function work({ seed, seconds }) {
  const rand = rng(seed);
  const int = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const until = Date.now() + seconds * 1000;
  while (Date.now() < until) {
    const k = [1, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 6][int(0, 11)];
    const size = k <= 2 ? [3, 5] : k === 3 ? [4, 6] : [5, 7];
    let iw = int(...size);
    let ih = int(...size) + (k > 3 ? int(0, 1) : 0);
    if (iw > ih) [iw, ih] = [ih, iw]; // tall rooms suit phones
    const room = makeRoom(rand, iw, ih);
    if (room.open > 1 || room.area.length < 6 + k * 3 || room.area.length > 46) continue;
    let top = null;
    for (let t = 0; t < (k > 4 ? 1 : 4); t++) {
      const goals = pickGoals(rand, room, k);
      const found = goals && hardest(rand, room, goals);
      if (found && (!top || found.score > top.score)) top = found;
    }
    if (top) parentPort.postMessage(top);
  }
  parentPort.close();
}

// ------------------------------------------------------------- selection

function shapeKey(rows) {
  const w = Math.max(...rows.map((r) => r.length));
  let g = rows.map((r) => [...r.padEnd(w)].map((c) => (c === '#' ? '#' : ' ')));
  const all = [];
  for (let i = 0; i < 4; i++) {
    g = g[0].map((_, x) => g.map((r) => r[x]).reverse());
    all.push(g.map((r) => r.join('')).join('/'), g.map((r) => [...r].reverse().join('')).join('/'));
  }
  return all.sort()[0];
}

async function main() {
  const seconds = Number(process.argv[2] ?? 120);
  const seed = Number(process.argv[3] ?? 20260);
  const threads = Math.max(1, cpus().length - 2);
  const pool = [];
  await Promise.all(Array.from({ length: threads }, (_, i) => new Promise((done, fail) => {
    const worker = new Worker(fileURLToPath(import.meta.url), { workerData: { seed: seed + i * 7919, seconds } });
    worker.on('message', (m) => pool.push(m)).on('error', fail).on('exit', done);
  })));
  for (const p of pool) {
    p.difficulty = p.changes * 2 + p.lines + p.pushes * 0.7 + Math.log2(p.states) * 1.5 + p.k * 2;
    // Dense puzzles beat sprawling ones: reward decisions per floor tile.
    p.charm = (p.changes + p.lines + p.pushes * 0.5) / p.floors;
  }
  pool.sort((a, b) => a.difficulty - b.difficulty);
  console.log(`${pool.length} candidates, difficulty ${pool[0].difficulty.toFixed(0)} to ${pool.at(-1).difficulty.toFixed(0)}`);

  const total = WORLDS.length * PER_WORLD - OPENERS.length;
  const low = 24;
  const high = pool[Math.max(0, pool.length - 12)].difficulty;
  const used = new Set();
  const chosen = [];
  for (let i = 0; i < total; i++) {
    const aim = low + (high - low) * (i / (total - 1)) ** 1.15;
    let best = null;
    for (const p of pool) {
      if (p.taken) continue;
      const off = Math.abs(p.difficulty - aim) / (2 + aim * 0.05);
      const value = p.charm * 0.6 - off * off;
      if (best && value <= best.value) continue;
      if (used.has((p.shape ??= shapeKey(p.rows)))) continue;
      best = { p, value };
    }
    best.p.taken = true;
    used.add(best.p.shape);
    chosen.push(best.p);
  }
  chosen.sort((a, b) => a.difficulty - b.difficulty);

  const levels = [...OPENERS.map((rows) => ({ rows, pushes: solve(rows).pushes })), ...chosen];
  const solutions = {};
  let out = '// Generated by tools/generate.mjs. Each level is [minimum pushes, ...XSB rows].\n\nexport const LEVELS = {\n';
  WORLDS.forEach((world, wi) => {
    out += `  ${world}: [\n`;
    levels.slice(wi * PER_WORLD, (wi + 1) * PER_WORLD).forEach((l, i) => {
      let s = solve(l.rows, { maxNodes: 1.5e6 });
      if (s.status !== 'solved') s = solve(l.rows, { weight: 3, maxNodes: 1.5e6 });
      if (s.status !== 'solved') throw new Error(`${world} ${i + 1}: ${s.status}`);
      if (s.pushes < l.pushes) throw new Error(`${world} ${i + 1}: par ${l.pushes} beaten by ${s.pushes}`);
      solutions[`${world}-${i + 1}`] = s.moves;
      out += `    [${l.pushes}, ${l.rows.map((r) => `'${r}'`).join(', ')}],\n`;
    });
    out += '  ],\n';
    const part = levels.slice(wi * PER_WORLD, (wi + 1) * PER_WORLD);
    const span = (f) => `${Math.min(...part.map(f))}-${Math.max(...part.map(f))}`;
    console.log(world.padEnd(7), 'pushes', span((l) => l.pushes), 'crates', span((l) => l.rows.join('').match(/[$*]/g).length), 'crate changes', span((l) => l.changes ?? 1));
  });
  out += '};\n';
  writeFileSync(new URL('../js/levels.js', import.meta.url), out);
  writeFileSync(new URL('../tests/solutions.json', import.meta.url), JSON.stringify(solutions, null, 1) + '\n');
}

if (isMainThread) await main();
else work(workerData);
