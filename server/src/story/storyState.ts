import type { LiveEvent } from '../domain/types.js';

/** Mémoire narrative : ce que l'IA sait de la nuit avant chaque commentaire. */

export const RECENT_CONTEXT = 8;

export function recentEvents(events: LiveEvent[], n = RECENT_CONTEXT): LiveEvent[] {
  return events.filter((e) => !e.hidden).slice(-n);
}

export function recentCommentaries(events: LiveEvent[], n = RECENT_CONTEXT): string[] {
  const out: string[] = [];
  for (let i = events.length - 1; i >= 0 && out.length < n; i--) {
    const c = events[i].commentary;
    if (c && events[i].type !== 'photo' && events[i].type !== 'announcement') out.push(c);
  }
  return out.reverse();
}

/** Résumé de secours si l'IA est indisponible : quelques faits, sans invention. */
export function fallbackStorySummary(events: LiveEvent[], score: { team: number; adversary: number }): string {
  const highlights = events.filter((e) => e.isHighlight && !e.hidden).slice(-5);
  const parts = [`Score : LOCALHOST ${score.team}, la Fatigue et les Bugs ${score.adversary}.`];
  if (highlights.length) parts.push(`Derniers temps forts : ${highlights.map((h) => h.title).join(' ; ')}.`);
  return parts.join(' ');
}
