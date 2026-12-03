import type { Live } from '../live.js';
import { bulletinPrompt, LIMITS, summaryPrompt } from '../ai/prompts.js';
import { formatHourMinute, hourKey, localHour, MINUTE } from '../lib/time.js';
import { ACTIVITY_TYPES, type Bulletin } from '../domain/types.js';
import { finalVoteWinners } from '../community/votes.js';
import { statLines } from '../domain/stats.js';

/** Journal de la nuit : « Le point de 3h », chaque heure pile s'il y a eu de l'activité. */
export function enqueueBulletin(live: Live, force = false) {
  const now = live.now();
  const bucket = force ? `${hourKey(now, live.tz)}:${now.getTime()}` : hourKey(now, live.tz);
  if (!force && live.state.bulletins.some((b) => b.hourBucket === bucket)) return false;
  const since = new Date(now.getTime() - 60 * MINUTE).toISOString();
  const hourEvents = live.state.events.filter((e) => e.createdAt >= since && !e.hidden && e.type !== 'bulletin');
  if (!force && !hourEvents.some((e) => ACTIVITY_TYPES.includes(e.type))) return false;
  live.queue.push({ key: `bulletin:${bucket}`, priority: 'high', run: () => generateBulletin(live, bucket, hourEvents) });
  return true;
}

async function generateBulletin(live: Live, bucket: string, hourEvents: ReturnType<Live['state']['visibleEvents']>) {
  const now = live.now();
  const hourLabel = `${localHour(now, live.tz)}h`;
  const score = live.score();
  const mission = live.mission();
  const facts = [
    ...hourEvents.slice(-30).map((e) => `- ${formatHourMinute(new Date(e.createdAt), live.tz)} [${e.type}] ${e.title}${e.team ? ` (${e.team})` : ''}`),
    `Chiffres : ${statLines(live.stats(), live.energyClicks()).join(' ; ') || 'aucun'}`,
  ].join('\n');
  const out = await live.narrator.text(bulletinPrompt(live.narrativeContext(), hourLabel, facts), LIMITS.bulletin);
  const highlights = hourEvents.filter((e) => e.isHighlight);
  const content =
    out.status === 'done'
      ? out.text
      : [
          `Il est ${hourLabel} à Nouakchott. Score : LOCALHOST ${score.team}, la Fatigue et les Bugs ${score.adversary}.`,
          `Mission : ${mission.done} objectif(s) atteint(s) sur ${mission.total}.`,
          highlights.length ? `Temps forts de l'heure : ${highlights.map((h) => h.title).join(' ; ')}.` : `Une heure de travail de fond, sans moment fort.`,
          `Énergie collective : ${live.state.energy}/100.`,
          'La suite du match, c’est maintenant !',
        ].join(' ');
  const b: Bulletin = { id: live.state.nextId('bulletin'), hourBucket: bucket, content, createdAt: now.toISOString() };
  live.state.bulletins.push(b);
  live.persistence.saveBulletin(b);
  live.createEvent({
    source: 'system',
    type: 'bulletin',
    title: `Le point de ${hourLabel}`,
    commentary: content,
    commentaryStatus: out.status === 'done' ? 'done' : 'fallback',
    meta: { hourLabel },
  });
  live.sse.broadcast('bulletin', { ...b, hourLabel });
  live.discord.post(`📰 **Le point de ${hourLabel}**\n${content}`);
  await live.updateStory();
}

export interface NightSummary {
  text: string;
  generatedAt: string;
  score: { team: number; adversary: number };
  winners: ReturnType<typeof finalVoteWinners>;
  stats: string[];
}

export function getSummary(live: Live): NightSummary | null {
  const raw = live.state.getSetting('night_summary');
  if (!raw) return null;
  try {
    return JSON.parse(raw) as NightSummary;
  } catch {
    return null;
  }
}

/** Résumé de la nuit (page /resume), généré au coup de sifflet final. */
export function enqueueSummary(live: Live) {
  live.queue.push({ key: 'summary', priority: 'high', run: () => generateSummary(live) });
}

export async function generateSummary(live: Live) {
  const score = live.score();
  const winners = finalVoteWinners(live);
  const stats = statLines(live.stats(), live.energyClicks());
  const highlights = live.state.events.filter((e) => e.isHighlight && !e.hidden);
  const hard = live.state.events.filter((e) => e.pointsAdversary > 0 && !e.hidden);
  const facts = [
    `Score final : LOCALHOST ${score.team} – ${score.adversary} la Fatigue et les Bugs.`,
    `Moments forts (${highlights.length}) :`,
    ...highlights.slice(-20).map((e) => `- ${formatHourMinute(new Date(e.createdAt), live.tz)} ${e.title}${e.team ? ` (${e.team})` : ''}`),
    `Points de l'adversaire (${hard.length} fois) : ${hard.slice(-8).map((e) => e.title).join(' ; ') || 'aucun'}`,
    `Chiffres clés : ${stats.join(' ; ') || 'aucun'}`,
    winners.mvp ? `MVP voté par le public : ${winners.mvp.label} (${winners.mvp.votes} votes)` : 'MVP : pas de vote',
    winners.moment ? `Moment marquant voté par le public : ${winners.moment.label} (${winners.moment.votes} votes)` : 'Moment marquant : pas de vote',
  ].join('\n');
  const out = await live.narrator.text(summaryPrompt(live.narrativeContext(), facts), LIMITS.summary);
  const text =
    out.status === 'done'
      ? out.text
      : [
          `La Nuit de l'Info 2026 est terminée pour LOCALHOST.`,
          `Score final : LOCALHOST ${score.team}, la Fatigue et les Bugs ${score.adversary}.`,
          highlights.length ? `La nuit a compté ${highlights.length} moments forts, dont : ${highlights.slice(-5).map((e) => e.title).join(' ; ')}.` : '',
          stats.length ? `En chiffres : ${stats.join(', ')}.` : '',
          winners.mvp ? `Le public a élu ${winners.mvp.label} MVP de LOCALHOST.` : '',
          winners.moment ? `Moment marquant de la nuit : ${winners.moment.label}.` : '',
          'One Team. One Mission. One Story.',
        ]
          .filter(Boolean)
          .join(' ');
  const summary: NightSummary = { text, generatedAt: live.now().toISOString(), score, winners, stats };
  live.setSetting('night_summary', JSON.stringify(summary));
  live.sse.broadcast('night.state', { ...live.nightInfo(), summaryReady: true });
  live.discord.post(`🏁 **Résumé de la nuit**\n${text.slice(0, 1500)}${live.config.PUBLIC_BASE_URL ? `\n👉 ${live.config.PUBLIC_BASE_URL}/resume` : ''}`, false);
}
