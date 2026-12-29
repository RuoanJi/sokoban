import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Game } from '../js/engine.js';
import { WORLDS, ALL } from '../js/worlds.js';

const solutions = JSON.parse(readFileSync(new URL('./solutions.json', import.meta.url)));

test('there are 150 distinct levels, 25 per world', () => {
  assert.equal(ALL.length, 150);
  for (const w of WORLDS) assert.equal(ALL.filter((l) => l.world === w).length, 25);
  assert.equal(new Set(ALL.map((l) => l.rows.join('\n'))).size, 150);
});

for (const level of ALL) {
  test(`${level.id} is well formed and solvable`, () => {
    const text = level.rows.join('');
    const count = (re) => (text.match(re) ?? []).length;
    assert.match(text, /^[ #@+$*.]+$/);
    assert.equal(count(/[@+]/g), 1, 'one player');
    assert.equal(count(/[$*]/g), count(/[.*+]/g), 'crates match goals');

    const g = new Game(level.rows);
    const { w, h, floor } = g.level;
    assert.ok(w <= 10 && h <= 11, 'fits a phone screen');
    for (let i = 0; i < w * h; i++) {
      if (floor[i]) assert.ok(i % w > 0 && i % w < w - 1 && i >= w && i < w * (h - 1), 'enclosed by walls');
    }
    assert.ok(!g.solved);
    for (const c of solutions[level.id]) assert.ok(g.move(c.toLowerCase()), 'stored solution is legal');
    assert.ok(g.solved);
    assert.ok(g.pushes >= level.par);
  });
}
