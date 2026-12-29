const KEY = 'sokoban.v1';
const data = { done: {}, last: null, play: null, sound: true, lang: null, pad: false };

try {
  Object.assign(data, JSON.parse(localStorage.getItem(KEY)) ?? {});
} catch { /* private mode or corrupt save: start fresh */ }

export const store = data;

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch { /* storage unavailable: progress lasts for this visit only */ }
}

/** Keep the best result, by pushes and then by moves. */
export function recordWin(id, pushes, moves) {
  const old = data.done[id];
  if (!old || pushes < old.p || (pushes === old.p && moves < old.m)) data.done[id] = { p: pushes, m: moves };
  if (data.play?.id === id) data.play = null;
  save();
}
