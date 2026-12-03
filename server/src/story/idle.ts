import { MINUTE } from '../lib/time.js';

/**
 * Animation des temps morts : la nuit a des creux, ils deviennent du récit.
 * Aucune activité n'est inventée : on ne produit que des commentaires, des stats réelles ou des flashbacks.
 */

export type IdleAction = 'idle_comment' | 'stat_moment' | 'fatigue_alert' | 'flashback';

export const IDLE = {
  commentMinFrom: 8,
  commentMinTo: 12,
  statAt: 15,
  fatigueEvery: 20,
  flashbackFrom: 30,
  flashbackEvery: 15,
  minSpacing: 6,
} as const;

export interface IdleMemory {
  /** Date de la dernière activité réelle qui ouvre ce silence. */
  silenceStart: string | null;
  /** Seuil tiré au hasard entre 8 et 12 min pour le commentaire d'ambiance. */
  commentAt: number;
  fired: string[];
  lastAnimationAt: string | null;
  lastFlashbackAt: string | null;
}

export const emptyIdleMemory = (): IdleMemory => ({ silenceStart: null, commentAt: 10, fired: [], lastAnimationAt: null, lastFlashbackAt: null });

export interface IdleDecision {
  action: IdleAction | null;
  memory: IdleMemory;
  silenceMinutes: number;
}

/**
 * @param lastActivity dernière activité réelle de toute l'équipe (ou le coup d'envoi)
 * @param scale accélération pour les démos (1 en production)
 */
export function decideIdle(now: Date, lastActivity: Date, memory: IdleMemory, random = Math.random, scale = 1): IdleDecision {
  let mem: IdleMemory = { ...memory, fired: [...memory.fired] };
  const startKey = lastActivity.toISOString();
  if (mem.silenceStart !== startKey) {
    // Un vrai événement est arrivé : nouveau silence, on repart de zéro.
    mem = { ...mem, silenceStart: startKey, fired: [], commentAt: IDLE.commentMinFrom + random() * (IDLE.commentMinTo - IDLE.commentMinFrom) };
  }
  const minutesSince = (d: Date) => ((now.getTime() - d.getTime()) / MINUTE) * scale;
  const silence = minutesSince(lastActivity);
  const fire = (action: IdleAction, key: string): IdleDecision => {
    mem.fired.push(key);
    mem.lastAnimationAt = now.toISOString();
    if (action === 'flashback') mem.lastFlashbackAt = now.toISOString();
    return { action, memory: mem, silenceMinutes: silence };
  };

  // L'Alerte Fatigue fait marquer l'adversaire : elle tombe à chaque palier de 20 minutes, quoi qu'il arrive.
  const fatigueStep = Math.floor(silence / IDLE.fatigueEvery);
  if (fatigueStep >= 1 && !mem.fired.includes(`fatigue:${fatigueStep}`)) return fire('fatigue_alert', `fatigue:${fatigueStep}`);

  // Au maximum une animation toutes les 6 minutes.
  if (mem.lastAnimationAt && minutesSince(new Date(mem.lastAnimationAt)) < IDLE.minSpacing) return { action: null, memory: mem, silenceMinutes: silence };

  if (silence >= IDLE.flashbackFrom && (!mem.lastFlashbackAt || minutesSince(new Date(mem.lastFlashbackAt)) >= IDLE.flashbackEvery)) {
    return fire('flashback', `flashback:${now.toISOString()}`);
  }
  if (silence >= IDLE.statAt && !mem.fired.includes('stat')) return fire('stat_moment', 'stat');
  if (silence >= mem.commentAt && !mem.fired.includes('comment')) return fire('idle_comment', 'comment');
  return { action: null, memory: mem, silenceMinutes: silence };
}
