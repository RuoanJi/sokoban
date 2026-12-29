// Independent check of every level with the forward solver, spread over all cores:
//   1. the listed "fewest possible" push count is truly optimal
//   2. the in-game hint settings can solve it, and how long that takes
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { ALL } from '../js/worlds.js';
import { solve } from '../js/solver.js';

if (isMainThread) {
  const queue = [...ALL.keys()].reverse(); // hardest first
  const results = [];
  await Promise.all(Array.from({ length: Math.max(1, cpus().length - 2) }, () => new Promise((done, fail) => {
    const w = new Worker(fileURLToPath(import.meta.url));
    const next = () => (queue.length ? w.postMessage(queue.shift()) : w.terminate().then(done));
    w.on('message', (r) => { results.push(r); next(); }).on('error', fail);
    next();
  })));
  const wrong = results.filter((r) => r.status === 'solved' && r.pushes !== r.par);
  const unproven = results.filter((r) => r.status !== 'solved');
  const noHint = results.filter((r) => r.hint !== 'solved');
  const slow = results.toSorted((a, b) => b.ms - a.ms)[0];
  console.log(`${results.length} levels: ${results.length - wrong.length - unproven.length} proven optimal, ${unproven.length} not proven within the node limit, ${wrong.length} wrong`);
  console.log(`hints: ${results.length - noHint.length} solved, slowest ${slow.id} ${slow.ms} ms`);
  for (const r of [...wrong, ...unproven, ...noHint]) console.log(r);
  if (wrong.length || noHint.length) process.exitCode = 1;
} else {
  parentPort.on('message', (i) => {
    const { id, rows, par } = ALL[i];
    const exact = solve(rows, { maxNodes: 1.5e6 });
    const t = Date.now();
    const hint = solve(rows, { weight: 3, maxNodes: 600_000 });
    parentPort.postMessage({ id, par, status: exact.status, pushes: exact.pushes, hint: hint.status, ms: Date.now() - t });
  });
}
