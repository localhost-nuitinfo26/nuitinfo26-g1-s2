import { MINUTE } from '../lib/time.js';

export type NightState = 'before' | 'live' | 'ended';

export interface NightWindow {
  start: Date;
  end: Date;
}

export function nightState(w: NightWindow, now: Date): NightState {
  if (now < w.start) return 'before';
  if (now >= w.end) return 'ended';
  return 'live';
}

/** Les points ne comptent que pendant la nuit. */
export function isScoring(w: NightWindow, now: Date): boolean {
  return nightState(w, now) === 'live';
}

export const FINAL_VOTES_WINDOW_MIN = 90;

/** Les votes MVP et moment marquant ouvrent 90 minutes avant la fin. */
export function finalVotesOpen(w: NightWindow, now: Date): boolean {
  return now.getTime() >= w.end.getTime() - FINAL_VOTES_WINDOW_MIN * MINUTE && now < w.end;
}

export function nightProgress(w: NightWindow, now: Date): number {
  const total = w.end.getTime() - w.start.getTime();
  return Math.min(1, Math.max(0, (now.getTime() - w.start.getTime()) / total));
}
