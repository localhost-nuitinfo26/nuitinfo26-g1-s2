import cron from 'node-cron';
import type { Live } from '../live.js';
import { decayFor } from '../domain/energy.js';
import { fixedPoints } from '../domain/scoring.js';
import { hourKey, localHour } from '../lib/time.js';
import { logger } from '../lib/logger.js';
import { runIdle } from '../story/idleRunner.js';
import { tickPredictions } from '../community/predictions.js';
import { createAnnouncement } from '../community/announcements.js';
import { enqueueBulletin, enqueueSummary } from './bulletin.js';
import { finalVotesOpen, nightState, type NightState } from './nightWindow.js';

let lastBroadcastState: NightState | null = null;

/**
 * Le battement de cœur de la nuit, chaque minute. Idempotent : les étapes uniques
 * (coup d'envoi, fin, ouverture des votes, bulletins) sont marquées dans `settings`.
 */
export function tick(live: Live, now = live.now()) {
  const state = nightState(live.window, now);
  if (state !== lastBroadcastState) {
    lastBroadcastState = state;
    live.sse.broadcast('night.state', { ...live.nightInfo(), votesOpen: finalVotesOpen(live.window, now) });
  }

  if (state === 'live' && !live.state.flag('kickoff_done')) {
    live.setSetting('kickoff_done', 'true');
    live.createEvent({ source: 'system', type: 'kickoff', title: "Coup d'envoi de la Nuit de l'Info 2026 !", isHighlight: false });
    live.sse.broadcast('celebration', { kind: 'kickoff' });
    live.discord.post("📣 **COUP D'ENVOI !** LOCALHOST entre sur le terrain face à la Fatigue et aux Bugs. One Team. One Mission. One Story.");
  }

  if (state === 'live') {
    live.addEnergy(-decayFor(now, live.tz), 'decay');
    runIdle(live, now);
    tickPredictions(live, now);

    const hk = hourKey(now, live.tz);
    const previous = live.state.getSetting('last_hour_tick');
    if (previous !== hk) {
      live.setSetting('last_hour_tick', hk);
      if (previous) {
        enqueueBulletin(live);
        const h = localHour(now, live.tz);
        if (h >= 1 && h <= 7) {
          live.createEvent({
            source: 'system',
            type: 'night_wear',
            title: `${h}h : la nuit use, la Fatigue prend 1 point`,
            pointsAdversary: fixedPoints('night_wear').adversary,
            externalId: `night_wear:${hk}`,
          });
        }
      }
    }

    if (finalVotesOpen(live.window, now) && !live.state.flag('votes_announced')) {
      live.setSetting('votes_announced', 'true');
      createAnnouncement(live, '🗳️ Les votes sont ouverts ! Élisez le MVP de LOCALHOST et le moment marquant de la nuit.', true, 'admin');
      live.sse.broadcast('night.state', { ...live.nightInfo(), votesOpen: true });
    }
  }

  if (state === 'ended' && !live.state.flag('final_done')) {
    live.setSetting('final_done', 'true');
    if (live.state.flag('kickoff_done')) {
      live.createEvent({ source: 'system', type: 'final_whistle', title: 'Coup de sifflet final !' });
      live.sse.broadcast('celebration', { kind: 'final_whistle' });
      const s = live.score();
      live.discord.post(`🏁 **COUP DE SIFFLET FINAL !** LOCALHOST ${s.team} – ${s.adversary} Fatigue & Bugs.`);
    }
    enqueueSummary(live);
  }
}

export function startScheduler(live: Live) {
  const safeTick = () => {
    try {
      tick(live);
    } catch (err) {
      logger.error({ err: (err as Error).message }, 'Tâche planifiée en échec');
    }
  };
  // Démo accélérée : on bat plus vite que la minute.
  if (live.config.timeScale > 1) {
    const timer = setInterval(safeTick, Math.max(1000, 60_000 / live.config.timeScale));
    timer.unref();
    return { stop: () => clearInterval(timer) };
  }
  const task = cron.schedule('* * * * *', safeTick);
  setTimeout(safeTick, 2000).unref();
  return { stop: () => void task.stop() };
}
