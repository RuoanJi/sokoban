import { store } from './storage.js';

const TEXT = {
  en: {
    title: 'Sokoban', intro: 'Push every tea crate onto a marked spot. You can push, never pull.',
    start: 'Start', resume: 'Continue: {name}', solvedCount: '{n} of {total} solved',
    sound: 'Sound', soundOn: 'Sound on', soundOff: 'Sound off', other: '中文',
    levels: 'Levels', prev: 'Previous level', next: 'Next level',
    pushes: 'Pushes', moves: 'Moves', target: 'Fewest possible',
    undo: 'Undo', redo: 'Redo', restart: 'Restart', hint: 'Hint', pad: 'D-pad',
    up: 'Up', down: 'Down', left: 'Left', right: 'Right',
    thinking: 'Working out a hint…', stuck: 'This position can’t be solved any more. Undo a few pushes.',
    noHint: 'No hint found for this position. Undo a little and try again.',
    cantReach: 'The cat can’t get there.', cantPush: 'That crate can’t be pushed from here.',
    solved: 'Solved', perfect: 'Solved in the fewest pushes possible',
    result: '{p} pushes, {m} moves. Fewest possible: {par} pushes.',
    again: 'Play again', allDone: 'That was the last level.',
    helpTouch: 'Swipe to walk, keep holding to keep going. Or tap a floor tile to walk there. Tap a crate, then a dot, to push it there.',
    helpKeys: 'Arrow keys or WASD to walk. Z undo, Y redo, R restart, H hint. Or click a crate, then a dot.',
    board: 'Level {name}. {left} crates still to place.', level: '{world}, level {n}',
    source: 'Source on GitHub',
  },
  zh: {
    title: '推箱子', intro: '把每一箱茶推到标记处。只能推，不能拉。',
    start: '开始', resume: '继续：{name}', solvedCount: '已完成 {n} / {total} 关',
    sound: '声音', soundOn: '声音：开', soundOff: '声音：关', other: 'English',
    levels: '选关', prev: '上一关', next: '下一关',
    pushes: '推动', moves: '步数', target: '最少推动',
    undo: '撤销', redo: '重做', restart: '重来', hint: '提示', pad: '方向键',
    up: '上', down: '下', left: '左', right: '右',
    thinking: '正在计算提示…', stuck: '这个局面已经无解，请撤销几步。',
    noHint: '没有找到提示，撤销几步再试试。',
    cantReach: '猫走不到那里。', cantPush: '现在推不动这个箱子。',
    solved: '过关', perfect: '过关，推动次数最少！',
    result: '推动 {p} 次，共 {m} 步。最少推动：{par} 次。',
    again: '再玩一次', allDone: '这是最后一关。',
    helpTouch: '滑动行走，按住不放可连续走。点地面自动走过去。点箱子再点圆点，可直接推到该处。',
    helpKeys: '方向键或 WASD 行走。Z 撤销，Y 重做，R 重来，H 提示。也可点箱子再点圆点。',
    board: '{name}，还有 {left} 个箱子未到位。', level: '{world} 第 {n} 关',
    source: 'GitHub 源代码',
  },
};

export const lang = () => store.lang ?? (navigator.language?.startsWith('zh') ? 'zh' : 'en');

export const t = (key, vars = {}) => TEXT[lang()][key].replace(/\{(\w+)\}/g, (_, k) => vars[k]);

export const levelName = (level) => t('level', { world: level.world[lang()], n: level.number });
