/** Sons de célébration synthétisés (aucun fichier audio). Désactivés par défaut. */

let ctx: AudioContext | null = null;
let enabled = false;

export function setSoundEnabled(on: boolean) {
  enabled = on;
  if (on && !ctx) ctx = new AudioContext();
  if (on) void ctx?.resume();
}

export function isSoundEnabled() {
  return enabled;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'triangle', gain = 0.15) {
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, ctx.currentTime + start);
  g.gain.exponentialRampToValueAtTime(gain, ctx.currentTime + start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(ctx.currentTime + start);
  osc.stop(ctx.currentTime + start + dur + 0.05);
}

export function playCelebration(kind: 'goal' | 'adversary' | 'whistle' | 'soft') {
  if (!enabled || !ctx) return;
  if (kind === 'goal') {
    [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.12, 0.35));
    tone(1046, 0.5, 0.8, 'sine', 0.12);
  } else if (kind === 'adversary') {
    tone(220, 0, 0.3, 'sawtooth', 0.08);
    tone(165, 0.25, 0.5, 'sawtooth', 0.08);
  } else if (kind === 'whistle') {
    tone(2200, 0, 0.25, 'sine', 0.1);
    tone(2200, 0.35, 0.25, 'sine', 0.1);
    tone(2200, 0.7, 0.7, 'sine', 0.1);
  } else {
    tone(880, 0, 0.2, 'sine', 0.08);
  }
}
