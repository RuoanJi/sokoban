import { store } from './storage.js';

let ctx;

function tone(freq, length, { type = 'sine', gain = 0.12, slide = 1, delay = 0 } = {}) {
  if (!store.sound) return;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    const at = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const vol = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    osc.frequency.exponentialRampToValueAtTime(freq * slide, at + length);
    vol.gain.setValueAtTime(gain, at);
    vol.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(vol).connect(ctx.destination);
    osc.start(at);
    osc.stop(at + length);
  } catch { /* no audio available */ }
}

export const sfx = {
  step: () => tone(190, 0.045, { type: 'triangle', gain: 0.045, slide: 0.7 }),
  push: () => tone(105, 0.11, { type: 'triangle', gain: 0.2, slide: 0.6 }),
  place: () => { tone(523, 0.16); tone(784, 0.24, { delay: 0.06 }); },
  bump: () => tone(75, 0.07, { type: 'triangle', gain: 0.14 }),
  undo: () => tone(300, 0.06, { type: 'triangle', gain: 0.06, slide: 1.3 }),
  win: () => [523, 587, 784, 880, 1047].forEach((f, i) => tone(f, 0.4, { delay: 0.12 + i * 0.09, gain: 0.1 })),
};
