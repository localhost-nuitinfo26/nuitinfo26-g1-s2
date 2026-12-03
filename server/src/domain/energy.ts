import { localHour } from '../lib/time.js';

export const ENERGY = {
  min: 0,
  max: 100,
  initial: 50,
  perCommit: 3,
  maxPerPush: 15,
  highlight: 10,
  publicClick: 1,
  encouragement: 2,
  photo: 4,
  decayPerMinute: 1,
  decayPerMinuteLate: 2,
  alertThreshold: 30,
  /** Délai minimal entre deux clics « Donner de l'énergie » d'un même visiteur. */
  publicCooldownMs: 10_000,
} as const;

export type EnergyReason = 'activity' | 'public' | 'encouragement' | 'decay';

export const clampEnergy = (v: number) => Math.max(ENERGY.min, Math.min(ENERGY.max, Math.round(v)));

/** Décroissance par minute : plus rapide après 2h du matin (heure locale). */
export function decayFor(now: Date, tz: string): number {
  const h = localHour(now, tz);
  return h >= 2 && h < 8 ? ENERGY.decayPerMinuteLate : ENERGY.decayPerMinute;
}

export function energyForPush(commits: number): number {
  return Math.min(ENERGY.maxPerPush, commits * ENERGY.perCommit);
}

export interface EnergyTransition {
  value: number;
  /** Vrai si la jauge vient d'atteindre 100. */
  reachedMax: boolean;
  /** Vrai si la jauge vient de passer sous le seuil d'alerte. */
  enteredAlert: boolean;
}

export function applyEnergy(current: number, delta: number): EnergyTransition {
  const value = clampEnergy(current + delta);
  return {
    value,
    reachedMax: current < ENERGY.max && value >= ENERGY.max,
    enteredAlert: current >= ENERGY.alertThreshold && value < ENERGY.alertThreshold,
  };
}

export const isEnergyAlert = (v: number) => v < ENERGY.alertThreshold;
