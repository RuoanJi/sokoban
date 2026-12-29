import { Game } from './engine.js';
import { Renderer } from './render.js';
import { WORLDS, ALL, indexOfLevel, leavesFor } from './worlds.js';
import { store, save, recordWin } from './storage.js';
import { t, lang, levelName } from './i18n.js';
import { sfx } from './audio.js';

const $ = (id) => document.getElementById(id);
const REPO = 'https://github.com/RuoanJi/sokoban'; // source link on the home page
const STEP_MS = 95;
const AUTO_MS = 60; // when following a tapped route

const renderer = new Renderer($('board'));
const scene = new Renderer($('scene')); // still life beside the title
const SCENE = ['  #####', '###   #', '# $ * #', '#  @  #', '# * . #', '#######'];
let level = null;
let game = null;
let queue = [];
let held = null; // { dir, from } while a key, swipe or pad button is down
let ended = false;

const LEAF = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1 11C1 4 5 1 11 1 11 7 8 11 1 11Z"/></svg>';
const leaves = (n) => [1, 2, 3].map((i) => `<i class="${i <= n ? 'on' : ''}">${LEAF}</i>`).join('');

// ------------------------------------------------------------------ home

function showHome() {
  leaveLevel();
  document.title = t('title');
  document.body.dataset.world = 'white';
  setThemeColour();
  $('game').hidden = true;
  $('home').hidden = false;

  scene.load(new Game(SCENE), WORLDS[4].paint);

  const solved = ALL.filter((l) => store.done[l.id]).length;
  const at = Math.max(0, indexOfLevel(store.last));
  const target = store.done[ALL[at].id] ? ALL.slice(at).find((l) => !store.done[l.id]) ?? ALL.find((l) => !store.done[l.id]) ?? ALL[at] : ALL[at];
  $('intro').textContent = t('intro');
  $('continue').textContent = store.last ? t('resume', { name: levelName(target) }) : t('start');
  $('continue').href = `#${target.id}`;
  $('progress').textContent = t('solvedCount', { n: solved, total: ALL.length });
  $('worlds').innerHTML = WORLDS.map((world) => {
    const list = ALL.filter((l) => l.world === world);
    const n = list.filter((l) => store.done[l.id]).length;
    return `<section class="world" data-world="${world.id}" aria-labelledby="w-${world.id}">
      <header><h2 id="w-${world.id}">${world[lang()]}</h2><p>${n} / ${list.length}</p></header>
      <ol>${list.map((l) => {
        const best = store.done[l.id];
        const got = best ? leavesFor(best.p, l.par) : 0;
        return `<li><a href="#${l.id}" class="${best ? 'done' : ''}" aria-label="${levelName(l)}${best ? `, ${got}/3` : ''}"><b>${l.number}</b><span class="leaves">${leaves(got)}</span></a></li>`;
      }).join('')}</ol></section>`;
  }).join('');
}

// ------------------------------------------------------------------ game

function openLevel(next) {
  leaveLevel();
  level = next;
  game = new Game(level.rows);
  ended = false;
  store.last = level.id;
  if (store.play?.id === level.id) {
    for (const c of store.play.log) if (!game.move(c.toLowerCase())) break;
    if (game.solved) game.reset();
  }
  save();
  document.title = `${levelName(level)} | ${t('title')}`;
  document.body.dataset.world = level.world.id;
  setThemeColour();
  $('home').hidden = true;
  $('game').hidden = false;
  $('result').hidden = true;
  scrollTo(0, 0);
  const i = indexOfLevel(level.id);
  link($('prev'), ALL[i - 1]);
  link($('next'), ALL[i + 1]);
  $('name').textContent = levelName(level);
  $('par').textContent = level.par;
  $('help').textContent = t(matchMedia('(pointer: coarse)').matches ? 'helpTouch' : 'helpKeys');
  $('help').hidden = i > 4;
  $('pad').hidden = !store.pad;
  $('padToggle').setAttribute('aria-pressed', store.pad);
  toast('');
  renderer.load(game, level.world.paint);
  refresh();
}

function link(a, target) {
  if (target) a.href = `#${target.id}`;
  else a.removeAttribute('href');
}

function leaveLevel() {
  queue = [];
  held = null;
  cancelHint();
}

function refresh() {
  $('pushes').textContent = game.pushes;
  $('moves').textContent = game.moves;
  $('undo').disabled = $('restart').disabled = !game.moves || ended;
  $('redo').disabled = !game.future.length || ended;
  $('hint').disabled = ended;
  const left = game.boxes.filter((b) => !game.level.goal[b]).length;
  $('board').setAttribute('aria-label', t('board', { name: levelName(level), left }));
}

function deselect() {
  renderer.selected = -1;
  renderer.routes = null;
}

function changed() {
  deselect();
  refresh();
  if (!ended) store.play = game.moves ? { id: level.id, log: game.log } : null;
  save();
}

function step(dir, ms) {
  const before = game.boxes.filter((b) => game.level.goal[b]).length;
  const done = game.move(dir);
  if (!done) {
    renderer.facing = dir;
    renderer.draw();
    return false;
  }
  if (done.box >= 0) {
    renderer.hint = null;
    toast('');
    const after = game.boxes.filter((b) => game.level.goal[b]).length;
    if (after > before) sfx.place();
    else sfx.push();
  } else sfx.step();
  if (game.solved) win();
  changed();
  renderer.animate(done, ms);
  return true;
}

function win() {
  ended = true;
  queue = [];
  held = null;
  cancelHint();
  const { pushes, moves } = game;
  const id = level.id;
  recordWin(id, pushes, moves);
  renderer.celebrate = performance.now() + 900;
  sfx.win();
  const got = leavesFor(pushes, level.par);
  const last = indexOfLevel(id) === ALL.length - 1;
  $('verdict').textContent = t(got === 3 ? 'perfect' : 'solved');
  $('score').textContent = t('result', { p: pushes, m: moves, par: level.par }) + (last ? ` ${t('allDone')}` : '');
  $('resultLeaves').innerHTML = leaves(got);
  $('onward').textContent = t(last ? 'levels' : 'next');
  $('onward').href = last ? '#' : `#${ALL[indexOfLevel(id) + 1].id}`;
  setTimeout(() => {
    if (!ended || level.id !== id) return;
    $('result').hidden = false;
    $('onward').focus({ preventScroll: true });
  }, 750);
}

function undo() {
  if (ended) return;
  queue = [];
  const s = game.undo();
  if (!s) return;
  renderer.hint = null;
  toast('');
  sfx.undo();
  changed();
  renderer.animate(s, 60, true);
}

function redo() {
  if (ended) return;
  queue = [];
  const s = game.redo();
  if (!s) return;
  renderer.hint = null;
  sfx.step();
  if (game.solved) win();
  changed();
  renderer.animate(s, 60);
}

function restart() {
  queue = [];
  cancelHint();
  ended = false;
  $('result').hidden = true;
  game.reset();
  toast('');
  renderer.celebrate = 0;
  changed();
  renderer.snap();
}

// Runs every frame: feeds queued and held input into the game one step at a time.
function tick() {
  requestAnimationFrame(tick);
  if (!game || ended || $('game').hidden || renderer.busy) return;
  if (queue.length) {
    const { dir, auto } = queue.shift();
    if (!step(dir, auto || queue.length ? AUTO_MS : STEP_MS)) {
      queue = [];
      sfx.bump();
    }
  } else if (held && performance.now() > held.from) {
    if (!step(held.dir, STEP_MS)) held.from = Infinity; // against a wall: wait for new input
  }
}

function press(dir) {
  if (queue.some((q) => q.auto)) queue = [];
  if (queue.length < 16) queue.push({ dir });
  held = { dir, from: performance.now() + 190 };
}

function release(dir) {
  if (!dir || held?.dir === dir) held = null;
}

const follow = (path) => { queue = [...path].map((c) => ({ dir: c.toLowerCase(), auto: true })); };

function tap(cell) {
  if (cell < 0 || ended) return;
  queue = [];
  if (renderer.routes?.has(cell)) {
    const path = renderer.routes.get(cell);
    deselect();
    follow(path);
    return;
  }
  const box = game.boxAt(cell);
  if (box >= 0) {
    const again = renderer.selected === box;
    deselect();
    if (!again) {
      const routes = game.boxRoutes(box);
      if (routes.size) {
        renderer.selected = box;
        renderer.routes = routes;
        renderer.wake();
      } else {
        toast(t('cantPush'), 1800);
        sfx.bump();
      }
    }
  } else {
    deselect();
    const path = game.pathTo(cell);
    if (path) follow(path);
    else if (path === null && game.level.floor[cell]) {
      toast(t('cantReach'), 1800);
      sfx.bump();
    }
  }
  renderer.draw();
}

// ----------------------------------------------------------------- hints

let worker = null;
let hintId = 0;
let plan = new Map(); // position -> next push, for every position on a known solution

function positionKey(g) {
  const seen = new Set([g.player]);
  for (const c of seen) for (const d of [1, -1, g.level.w, -g.level.w]) if (g.isFree(c + d)) seen.add(c + d);
  return `${[...g.boxes].sort((a, b) => a - b)}|${Math.min(...seen)}`;
}

function cancelHint() {
  hintId++;
  renderer.hint = null;
  if (worker?.running) {
    worker.terminate();
    worker = null;
  }
}

function hint() {
  if (ended || worker?.running) return;
  const known = plan.get(`${level.id}|${positionKey(game)}`);
  if (known) return showHint(known);
  toast(t('thinking'));
  worker ??= new Worker(new URL('./solver-worker.js', import.meta.url), { type: 'module' });
  worker.running = true;
  const id = ++hintId;
  const boxes = [...game.boxes];
  const player = game.player;
  worker.onerror = () => {
    worker = null;
    toast(t('noHint'), 3000);
  };
  worker.onmessage = ({ data }) => {
    worker.running = false;
    if (data.id !== hintId) return;
    if (data.status !== 'solved') return toast(t(data.status === 'unsolvable' ? 'stuck' : 'noHint'), 5000);
    toast('');
    const sim = new Game(level.rows);
    sim.boxes = boxes;
    sim.player = player;
    plan = new Map();
    for (const c of data.moves) {
      const dir = c.toLowerCase();
      if (c !== dir) {
        // Walking never leaves the region, so this key also covers the walk up to the crate.
        plan.set(`${level.id}|${positionKey(sim)}`, { box: sim.player + sim.delta(dir), dir });
      }
      sim.move(dir);
    }
    const next = plan.get(`${level.id}|${positionKey(game)}`);
    if (next) showHint(next);
  };
  worker.postMessage({ id, rows: level.rows, boxes, player });
}

function showHint(next) {
  toast('');
  deselect();
  renderer.hint = next;
  renderer.draw();
  renderer.wake();
}

let toastTimer;
function toast(text, ms) {
  clearTimeout(toastTimer);
  $('toast').textContent = text;
  if (ms) toastTimer = setTimeout(() => { $('toast').textContent = ''; }, ms);
}

// ----------------------------------------------------------------- input

const KEYS = {
  ArrowUp: 'u', ArrowDown: 'd', ArrowLeft: 'l', ArrowRight: 'r',
  KeyW: 'u', KeyS: 'd', KeyA: 'l', KeyD: 'r',
};

addEventListener('keydown', (e) => {
  if ($('game').hidden || e.altKey) return;
  if (e.ctrlKey || e.metaKey) {
    if (e.code === 'KeyZ') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    }
    return;
  }
  const dir = KEYS[e.code];
  if (dir) {
    e.preventDefault();
    if (!e.repeat) press(dir);
  } else if (e.code === 'KeyZ' || e.code === 'Backspace') {
    e.preventDefault();
    undo();
  } else if (e.repeat) {
    return;
  } else if (e.code === 'KeyY') redo();
  else if (e.code === 'KeyR') restart();
  else if (e.code === 'KeyH') hint();
  else if (e.code === 'Escape') {
    if (renderer.selected >= 0) {
      deselect();
      renderer.draw();
    } else location.hash = '';
  }
});
addEventListener('keyup', (e) => { if (KEYS[e.code]) release(KEYS[e.code]); });
addEventListener('blur', () => release());

const SWIPE = 22;
let touch = null;
const stage = $('stage');
stage.addEventListener('pointerdown', (e) => {
  if (e.button || touch) return;
  touch = { id: e.pointerId, x: e.clientX, y: e.clientY, dir: null };
  stage.setPointerCapture(e.pointerId);
});
stage.addEventListener('pointermove', (e) => {
  if (e.pointerId !== touch?.id) return;
  const dx = e.clientX - touch.x;
  const dy = e.clientY - touch.y;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
  const dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'r' : 'l') : dy > 0 ? 'd' : 'u';
  // Track the finger so a turn registers from wherever it is now.
  touch.x = e.clientX;
  touch.y = e.clientY;
  if (dir !== touch.dir) {
    touch.dir = dir;
    deselect();
    press(dir);
    held.from += 60;
  }
});
const lift = (e) => {
  if (e.pointerId !== touch?.id) return;
  if (touch.dir) release();
  else if (e.type === 'pointerup') tap(renderer.cellAt(e.clientX, e.clientY));
  touch = null;
};
stage.addEventListener('pointerup', lift);
stage.addEventListener('pointercancel', lift);

for (const b of document.querySelectorAll('[data-dir]')) {
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    press(b.dataset.dir);
  });
  for (const type of ['pointerup', 'pointercancel']) b.addEventListener(type, () => release(b.dataset.dir));
  b.addEventListener('click', (e) => { // keyboard or screen reader activation
    if (e.detail === 0) queue.push({ dir: b.dataset.dir });
  });
}

// Holding undo keeps rewinding.
let rewind;
$('undo').addEventListener('pointerdown', () => {
  clearInterval(rewind);
  const from = performance.now() + 350;
  rewind = setInterval(() => { if (performance.now() > from) undo(); }, 90);
});
for (const type of ['pointerup', 'pointercancel', 'blur']) addEventListener(type, () => clearInterval(rewind));

$('undo').addEventListener('click', undo);
$('redo').addEventListener('click', redo);
$('restart').addEventListener('click', restart);
$('hint').addEventListener('click', hint);
$('again').addEventListener('click', restart);
$('padToggle').addEventListener('click', () => {
  store.pad = !store.pad;
  save();
  $('pad').hidden = !store.pad;
  $('padToggle').setAttribute('aria-pressed', store.pad);
});
for (const b of document.querySelectorAll('.soundToggle')) {
  b.addEventListener('click', () => {
    store.sound = !store.sound;
    save();
    labels();
    sfx.place();
  });
}
$('lang').addEventListener('click', () => {
  store.lang = lang() === 'zh' ? 'en' : 'zh';
  save();
  labels();
  showHome();
});

// ----------------------------------------------------------------- shell

function labels() {
  document.documentElement.lang = lang() === 'zh' ? 'zh-Hans' : 'en';
  for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
  for (const el of document.querySelectorAll('[data-label]')) el.setAttribute('aria-label', t(el.dataset.label));
  for (const b of document.querySelectorAll('.soundToggle')) {
    b.setAttribute('aria-pressed', store.sound);
    if (!b.classList.contains('icon')) b.textContent = t(store.sound ? 'soundOn' : 'soundOff');
  }
}

function setThemeColour() {
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(document.body).backgroundColor;
}

function route() {
  const target = ALL[indexOfLevel(location.hash.slice(1))];
  if (target) openLevel(target);
  else showHome();
}

if (REPO) {
  $('source').href = REPO;
  $('source').hidden = false;
}
new ResizeObserver(() => { if (!$('home').hidden) scene.resize(); }).observe($('scene').parentElement);
new ResizeObserver(() => { if (!$('game').hidden) renderer.resize(); }).observe(stage);
addEventListener('hashchange', route);
labels();
route();
tick();

if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js');
