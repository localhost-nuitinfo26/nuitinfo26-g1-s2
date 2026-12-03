import { formatHourMinute, localHour, nightOrder } from '../lib/time.js';
import type { LiveEvent, TeamId } from './types.js';
import { ACTIVITY_TYPES } from './types.js';

export interface NightStats {
  commits: number;
  bugsSquashed: number;
  features: number;
  prsMerged: number;
  objectivesDone: number;
  deploys: number;
  ciFailures: number;
  reviewsApproved: number;
  ciFixes: number;
  photos: number;
  pushes: number;
  /** Commit le plus tardif de la nuit, ex. « 4h12 ». */
  latestCommit: string | null;
  /** Heure la plus active, ex. « 2h ». */
  busiestHour: string | null;
  busiestHourCount: number;
  lastActivityAt: string | null;
  perTeam: Record<string, { commits: number; lastActivityAt: string | null; highlights: number }>;
}

export function computeStats(events: LiveEvent[], tz: string): NightStats {
  const s: NightStats = {
    commits: 0,
    bugsSquashed: 0,
    features: 0,
    prsMerged: 0,
    objectivesDone: 0,
    deploys: 0,
    ciFailures: 0,
    reviewsApproved: 0,
    ciFixes: 0,
    photos: 0,
    pushes: 0,
    latestCommit: null,
    busiestHour: null,
    busiestHourCount: 0,
    lastActivityAt: null,
    perTeam: {},
  };
  const byHour = new Map<number, number>();
  let latestOrder = -1;
  const team = (t: TeamId | null) => {
    const key = t ?? 'LOCALHOST';
    s.perTeam[key] ??= { commits: 0, lastActivityAt: null, highlights: 0 };
    return s.perTeam[key];
  };

  for (const e of events) {
    if (!ACTIVITY_TYPES.includes(e.type)) continue;
    const at = new Date(e.createdAt);
    const t = team(e.team);
    if (!t.lastActivityAt || e.createdAt > t.lastActivityAt) t.lastActivityAt = e.createdAt;
    if (!s.lastActivityAt || e.createdAt > s.lastActivityAt) s.lastActivityAt = e.createdAt;
    if (e.isHighlight) t.highlights++;
    const h = localHour(at, tz);
    byHour.set(h, (byHour.get(h) ?? 0) + 1);

    switch (e.type) {
      case 'push': {
        const commits = Number(e.meta.commits ?? 0);
        s.pushes++;
        s.commits += commits;
        t.commits += commits;
        s.bugsSquashed += Number(e.meta.fix ?? 0);
        s.features += Number(e.meta.feat ?? 0);
        const order = nightOrder(at, tz);
        if (order > latestOrder) {
          latestOrder = order;
          s.latestCommit = formatHourMinute(at, tz);
        }
        break;
      }
      case 'pr_merged':
        s.prsMerged++;
        break;
      case 'objective_done':
        s.objectivesDone++;
        break;
      case 'deploy':
        s.deploys++;
        break;
      case 'ci_failed':
      case 'deploy_failed':
        s.ciFailures++;
        break;
      case 'review_approved':
        s.reviewsApproved++;
        break;
      case 'ci_fixed':
        s.ciFixes++;
        break;
      case 'photo':
        s.photos++;
        break;
    }
  }
  for (const [h, n] of byHour) {
    if (n > s.busiestHourCount) {
      s.busiestHourCount = n;
      s.busiestHour = `${h}h`;
    }
  }
  return s;
}

/** Phrases de chiffres réels pour le ticker et les « Moments Stat ». */
export function statLines(s: NightStats, energyClicks: number): string[] {
  const lines: string[] = [];
  if (s.bugsSquashed > 0) lines.push(`🐛 ${s.bugsSquashed} bug${s.bugsSquashed > 1 ? 's' : ''} éliminé${s.bugsSquashed > 1 ? 's' : ''}`);
  if (s.commits > 0) lines.push(`⚽ ${s.commits} commit${s.commits > 1 ? 's' : ''} cette nuit`);
  if (s.prsMerged > 0) lines.push(`🎯 ${s.prsMerged} pull request${s.prsMerged > 1 ? 's' : ''} fusionnée${s.prsMerged > 1 ? 's' : ''}`);
  if (s.deploys > 0) lines.push(`🚀 ${s.deploys} déploiement${s.deploys > 1 ? 's' : ''} réussi${s.deploys > 1 ? 's' : ''}`);
  if (s.reviewsApproved > 0) lines.push(`🤝 ${s.reviewsApproved} passe${s.reviewsApproved > 1 ? 's' : ''} décisive${s.reviewsApproved > 1 ? 's' : ''} (revues approuvées)`);
  if (s.ciFixes > 0) lines.push(`💪 ${s.ciFixes} CI réparée${s.ciFixes > 1 ? 's' : ''} après un échec`);
  if (s.latestCommit) lines.push(`🦉 Commit le plus tardif : ${s.latestCommit}`);
  if (s.busiestHour) lines.push(`⏱️ Heure la plus active : ${s.busiestHour}`);
  if (s.features > 0) lines.push(`✨ ${s.features} nouvelle${s.features > 1 ? 's' : ''} fonctionnalité${s.features > 1 ? 's' : ''}`);
  if (s.photos > 0) lines.push(`📸 ${s.photos} photo${s.photos > 1 ? 's' : ''} du direct`);
  if (energyClicks > 0) lines.push(`⚡ ${energyClicks} coup${energyClicks > 1 ? 's' : ''} d'énergie du public`);
  return lines;
}
