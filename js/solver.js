// Push-based A* solver with dead-square and freeze-deadlock pruning.
// weight = 1 gives push-optimal answers; higher weights answer much faster.
// Pruning only ever discards dead positions, so exhausting the search is a
// proof that the position cannot be solved.

import { parseLevel } from './engine.js';

export function solve(rows, options = {}) {
  const level = parseLevel(rows);
  return solveState(level, options.boxes ?? level.boxes, options.player ?? level.player, options);
}

export function solveState(level, startBoxes, startPlayer, { weight = 1, maxNodes = 1e6 } = {}) {
  const { w, h, floor, goal } = level;
  const size = w * h;
  const D = [-w, w, -1, 1];
  const NAMES = 'udlr';
  const k = startBoxes.length;

  // Fewest pushes from each cell to any goal, ignoring other crates.
  const dist = new Int16Array(size).fill(-1);
  const q = [];
  for (let i = 0; i < size; i++) if (goal[i]) { dist[i] = 0; q.push(i); }
  for (let i = 0; i < q.length; i++) {
    for (const d of D) {
      const from = q[i] - d;
      if (floor[from] && floor[from - d] && dist[from] < 0) {
        dist[from] = dist[q[i]] + 1;
        q.push(from);
      }
    }
  }
  if (startBoxes.some((b) => dist[b] < 0)) return { status: 'unsolvable', nodes: 0 };

  const occupied = new Uint8Array(size);
  const stamp = new Int32Array(size);
  const reach = new Int32Array(size);
  let tick = 0;

  // Marks the keeper's region in `stamp` and returns its lowest cell.
  const flood = (from) => {
    tick++;
    let n = 0;
    let min = from;
    reach[n++] = from;
    stamp[from] = tick;
    for (let i = 0; i < n; i++) {
      const c = reach[i];
      if (c < min) min = c;
      for (let j = 0; j < 4; j++) {
        const t = c + D[j];
        if (floor[t] && !occupied[t] && stamp[t] !== tick) {
          stamp[t] = tick;
          reach[n++] = t;
        }
      }
    }
    return min;
  };

  // A crate is frozen if it can move along neither axis, now or ever.
  const frozen = (b, checked) => {
    checked.add(b);
    const axis = (d) => {
      const p = b + d;
      const m = b - d;
      if (!floor[p] || !floor[m]) return true;
      if (dist[p] < 0 && dist[m] < 0) return true;
      if (occupied[p] && (checked.has(p) || frozen(p, checked))) return true;
      if (occupied[m] && (checked.has(m) || frozen(m, checked))) return true;
      return false;
    };
    const stuck = axis(1) && axis(w);
    if (!stuck) checked.delete(b);
    return stuck;
  };
  const freezeDeadlock = (b) => {
    const group = new Set();
    if (!frozen(b, group)) return false;
    for (const c of group) if (!goal[c]) return true;
    return false;
  };

  const estimate = (boxes) => {
    let s = 0;
    for (const b of boxes) s += dist[b];
    return s;
  };
  const keyOf = (boxes, region) => String.fromCharCode(...boxes, region);

  const sorted = [...startBoxes].sort((a, b) => a - b);
  for (const b of sorted) occupied[b] = 1;
  const root = { boxes: sorted, player: startPlayer, g: 0, parent: null, box: -1, dir: -1 };
  const best = new Map([[keyOf(sorted, flood(startPlayer)), 0]]);
  for (const b of sorted) occupied[b] = 0;

  const buckets = [];
  let low = 0;
  const push = (node) => {
    const f = Math.floor(node.g + weight * estimate(node.boxes));
    (buckets[f] ??= []).push(node);
    if (f < low) low = f;
  };
  push(root);

  let nodes = 0;
  while (true) {
    while (low < buckets.length && !buckets[low]?.length) low++;
    if (low >= buckets.length) return { status: 'unsolvable', nodes };
    const node = buckets[low].pop();
    const { boxes } = node;
    if (boxes.every((b) => goal[b])) {
      return { status: 'solved', nodes, pushes: node.g, moves: unwind(node) };
    }
    for (const b of boxes) occupied[b] = 1;
    const region = flood(node.player);
    if (best.get(keyOf(boxes, region)) < node.g) {
      for (const b of boxes) occupied[b] = 0;
      continue;
    }
    if (++nodes > maxNodes) return { status: 'unknown', nodes };

    const options = [];
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < 4; j++) {
        const to = boxes[i] + D[j];
        if (stamp[boxes[i] - D[j]] === tick && floor[to] && !occupied[to] && dist[to] >= 0) {
          options.push(i, j);
        }
      }
    }
    for (let o = 0; o < options.length; o += 2) {
      const from = boxes[options[o]];
      const to = from + D[options[o + 1]];
      occupied[from] = 0;
      occupied[to] = 1;
      if (!freezeDeadlock(to)) {
        const next = boxes.slice();
        next[options[o]] = to;
        next.sort((a, b) => a - b);
        const key = keyOf(next, flood(from));
        const g = node.g + 1;
        const seen = best.get(key);
        if (seen === undefined || g < seen) {
          best.set(key, g);
          push({ boxes: next, player: from, g, parent: node, box: from, dir: options[o + 1] });
        }
      }
      occupied[to] = 0;
      occupied[from] = 1;
    }
    for (const b of boxes) occupied[b] = 0;
  }

  function walk(from, to, boxes) {
    const blocked = new Set(boxes);
    const prev = new Map([[from, null]]);
    const queue = [from];
    for (let i = 0; i < queue.length && !prev.has(to); i++) {
      for (let j = 0; j < 4; j++) {
        const n = queue[i] + D[j];
        if (floor[n] && !blocked.has(n) && !prev.has(n)) {
          prev.set(n, [queue[i], NAMES[j]]);
          queue.push(n);
        }
      }
    }
    let path = '';
    for (let at = to; prev.get(at); at = prev.get(at)[0]) path = prev.get(at)[1] + path;
    return path;
  }

  function unwind(node) {
    let out = '';
    for (let n = node; n.parent; n = n.parent) {
      const stand = n.box - D[n.dir];
      out = walk(n.parent.player, stand, n.parent.boxes) + NAMES[n.dir].toUpperCase() + out;
    }
    return out;
  }
}
