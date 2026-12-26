/** Tiny WebAudio synth: no audio assets, all sounds are generated on the fly. */

let ctx: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(on: boolean) {
  enabled = on;
}

function ac(): AudioContext | null {
  if (!enabled) return null;
  try {
    if (!ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', gain = 0.07) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + start;
  const osc = a.createOscillator();
  const g = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export function sfxClick() {
  tone(660, 0, 0.05, 'triangle', 0.04);
}

export function sfxSelect() {
  tone(1180, 0, 0.035, 'triangle', 0.05);
}

export function sfxFound(combo: number) {
  const step = Math.min(combo, 6);
  const base = 523.25 * Math.pow(2, step / 12);
  tone(base, 0, 0.12, 'sine', 0.08);
  tone(base * 1.5, 0.07, 0.16, 'sine', 0.07);
  if (combo >= 3) tone(base * 2, 0.14, 0.18, 'triangle', 0.045);
}

export function sfxWrong() {
  tone(196, 0, 0.16, 'sawtooth', 0.05);
  tone(146.8, 0.08, 0.2, 'sawtooth', 0.05);
}

export function sfxWin() {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, i) => tone(f, i * 0.1, 0.26, 'triangle', 0.075));
  tone(1568, 0.42, 0.4, 'sine', 0.05);
}

export function sfxFail() {
  const notes = [392, 329.63, 261.63];
  notes.forEach((f, i) => tone(f, i * 0.13, 0.24, 'triangle', 0.06));
}

export function sfxTick() {
  tone(980, 0, 0.04, 'square', 0.025);
}

export function vibrate(pattern: number | number[]) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
  } catch {
    /* ignore */
  }
}
