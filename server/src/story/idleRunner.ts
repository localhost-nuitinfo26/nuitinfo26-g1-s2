import type { Live } from '../live.js';
import { decideIdle, emptyIdleMemory, type IdleAction, type IdleMemory } from './idle.js';
import { fixedPoints } from '../domain/scoring.js';
import { formatHourMinute, MINUTE } from '../lib/time.js';
import { maybeAutoOpen } from '../community/predictions.js';
import type { LiveEvent } from '../domain/types.js';

function loadMemory(live: Live): IdleMemory {
  try {
    return { ...emptyIdleMemory(), ...JSON.parse(live.state.getSetting('idle_mem') ?? '{}') };
  } catch {
    return emptyIdleMemory();
  }
}

/** Tâche de chaque minute : anime les temps morts si l'équipe est silencieuse. */
export function runIdle(live: Live, now: Date): LiveEvent | null {
  if (live.state.flag('idle_paused')) return null;
  const before = loadMemory(live);
  const d = decideIdle(now, live.lastActivityAt(), before, live.random, live.config.timeScale);
  if (d.action || d.memory.silenceStart !== before.silenceStart) live.setSetting('idle_mem', JSON.stringify(d.memory));
  return d.action ? createIdleEvent(live, d.action, now) : null;
}

/** Une statistique réelle de la nuit, pour un « Moment Stat ». */
function pickStat(live: Live, now: Date): string {
  const lines = live.tickerLines();
  if (lines.length) return lines[Math.floor(live.random() * lines.length)];
  const minutes = Math.max(0, Math.round((now.getTime() - live.window.start.getTime()) / MINUTE));
  return `⏱️ ${minutes} minutes de match déjà jouées`;
}

function pickFlashback(live: Live, now: Date): LiveEvent | null {
  const recentlyUsed = new Set(
    live.state.events
      .filter((e) => e.type === 'flashback')
      .slice(-3)
      .map((e) => Number(e.meta.flashbackEventId)),
  );
  const candidates = live.state.events.filter(
    (e) => e.isHighlight && !e.hidden && now.getTime() - Date.parse(e.createdAt) > 10 * MINUTE && !recentlyUsed.has(e.id),
  );
  if (!candidates.length) return null;
  return candidates[Math.floor(live.random() * candidates.length)];
}

/** Crée l'animation demandée (aussi utilisée par les relances manuelles de la Régie). */
export function createIdleEvent(live: Live, action: IdleAction, now = live.now()): LiveEvent | null {
  switch (action) {
    case 'idle_comment':
      return live.createEvent({ source: 'system', type: 'idle_comment', title: 'Temps calme sur le terrain', meta: { facts: `Dernière action de l'équipe à ${formatHourMinute(live.lastActivityAt(), live.tz)}` } });
    case 'stat_moment': {
      const stat = pickStat(live, now);
      return live.createEvent({ source: 'system', type: 'stat_moment', title: stat, meta: { facts: stat } });
    }
    case 'fatigue_alert': {
      const e = live.createEvent({
        source: 'system',
        type: 'fatigue_alert',
        title: 'Alerte Fatigue ! La Fatigue gagne du terrain',
        pointsAdversary: fixedPoints('fatigue_alert').adversary,
        meta: { facts: `Aucune activité depuis ${formatHourMinute(live.lastActivityAt(), live.tz)}` },
      });
      live.sse.broadcast('celebration', { kind: 'fatigue', eventId: e?.id });
      maybeAutoOpen(live, now, 'fatigue');
      return e;
    }
    case 'flashback': {
      const target = pickFlashback(live, now);
      if (!target) return createIdleEvent(live, 'stat_moment', now);
      const when = formatHourMinute(new Date(target.createdAt), live.tz);
      return live.createEvent({
        source: 'system',
        type: 'flashback',
        title: `Flashback : ${target.title}`,
        team: target.team,
        meta: { flashbackEventId: target.id, flashbackTitle: target.title, facts: `${when} : ${target.title}${target.team ? ` (${target.team})` : ''}. Commentaire de l'époque : ${target.commentary ?? ''}` },
      });
    }
  }
}
