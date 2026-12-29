import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../js/engine.js';
import { solve } from '../js/solver.js';

const ROOM = ['#######', '#@ $ .#', '#######'];

test('walks, pushes and solves', () => {
  const g = new Game(ROOM);
  for (const c of 'rrr') assert.ok(g.move(c));
  assert.equal(g.pushes, 2);
  assert.equal(g.log, 'rRR');
  assert.ok(g.solved);
});

test('walls and double crates block', () => {
  const g = new Game(['######', '#@$$.#', '#   .#', '######']);
  assert.equal(g.move('u'), null);
  assert.equal(g.move('r'), null);
  assert.equal(g.moves, 0);
});

test('undo and redo restore the exact state', () => {
  const g = new Game(ROOM);
  g.move('r'); g.move('r');
  const { player, boxes: [box] } = g;
  g.undo(); g.undo();
  assert.deepEqual([g.player, g.boxes, g.pushes, g.moves], [g.level.player, g.level.boxes, 0, 0]);
  g.redo(); g.redo();
  assert.deepEqual([g.player, g.boxes, g.pushes], [player, [box], 1]);
  g.undo(); g.move('l');
  assert.equal(g.redo(), null, 'a new move clears redo');
});

test('tap routes are legal and end where promised', () => {
  const g = new Game(['########', '#      #', '# $  # #', '#   $  #', '#@  .. #', '########']);
  for (const i of [0, 1]) {
    const routes = g.boxRoutes(i);
    assert.ok(routes.size > 4);
    for (const [cell, path] of routes) {
      const sim = new Game(g.rows);
      for (const c of path) assert.ok(sim.move(c));
      assert.equal(sim.boxes[i], cell);
      assert.equal(sim.boxes[1 - i], g.boxes[1 - i]);
    }
  }
});

test('solver recognises dead positions', () => {
  assert.equal(solve(['#####', '#$  #', '# @.#', '#####']).status, 'unsolvable');
  assert.equal(solve(['######', '# $$ #', '# @  #', '# .. #', '######']).status, 'unsolvable');
});
