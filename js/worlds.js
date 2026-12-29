import { LEVELS } from './levels.js';

// Six worlds, one per class of Chinese tea, ordered from lightest to darkest.
// Page colours for each world live in css/style.css; these drive the canvas.
export const WORLDS = [
  { id: 'white', en: 'White tea', zh: '白茶',
    paint: { floor: '#f3f6f1', check: '#e8eee7', wall: '#8ba498', side: '#647d71', goal: '#c33a24' } },
  { id: 'green', en: 'Green tea', zh: '绿茶',
    paint: { floor: '#e2ecbd', check: '#d5e3a8', wall: '#4d7838', side: '#335625', goal: '#bf3418' } },
  { id: 'yellow', en: 'Yellow tea', zh: '黄茶',
    paint: { floor: '#fdedb2', check: '#f9e298', wall: '#bd7419', side: '#8c500d', goal: '#c02f17' } },
  { id: 'oolong', en: 'Oolong', zh: '青茶',
    paint: { floor: '#b5dfd6', check: '#a3d4ca', wall: '#0f544f', side: '#083a37', goal: '#b92e1b' } },
  { id: 'red', en: 'Red tea', zh: '红茶',
    paint: { floor: '#f3c3a9', check: '#ecb497', wall: '#5e120e', side: '#3c0806', goal: '#9c1c10' } },
  { id: 'dark', en: 'Dark tea', zh: '黑茶',
    paint: { floor: '#5a4a54', check: '#514149', wall: '#a27e5d', side: '#6d4f38', goal: '#ff9a78' } },
];

export const ALL = WORLDS.flatMap((world) =>
  LEVELS[world.id].map(([par, ...rows], i) => ({ id: `${world.id}-${i + 1}`, number: i + 1, world, par, rows })));

export const indexOfLevel = (id) => ALL.findIndex((l) => l.id === id);

/** Three leaves for the fewest possible pushes, two for close, one for solving it. */
export const leavesFor = (pushes, par) => (pushes <= par ? 3 : pushes <= Math.ceil(par * 1.3) ? 2 : 1);
