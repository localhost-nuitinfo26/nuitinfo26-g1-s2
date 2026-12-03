import type { CommitFact } from './githubParse.js';
import type { EventType, LiveEvent, TeamId } from './types.js';

/** Règles du match, affichées publiquement. */
export const POINTS = {
  commit: 1,
  featBonus: 2,
  fixBonus: 2,
  pushHourlyCap: 5,
  prMerged: 8,
  objectiveDone: 12,
  deploy: 15,
  reviewApproved: 2,
  ciFixed: 3,
  adversary: {
    ciFailed: 5,
    deployFailed: 5,
    revert: 3,
    silence20: 2,
    nightHour: 1,
  },
} as const;

export const RULES = {
  team: [
    { label: 'Commit', points: `${POINTS.commit} pt (max ${POINTS.pushHourlyCap} par groupe et par heure)` },
    { label: 'Commit « feat: » (nouvelle fonctionnalité)', points: `+${POINTS.featBonus} pts (dans le même plafond)` },
    { label: 'Commit « fix: » (bug éliminé)', points: `+${POINTS.fixBonus} pts (dans le même plafond)` },
    { label: 'Pull request fusionnée : BUT !', points: `${POINTS.prMerged} pts` },
    { label: 'Objectif atteint (issue « objectif » fermée)', points: `${POINTS.objectiveDone} pts` },
    { label: 'Déploiement réussi ou release : BUT EN LUCARNE !', points: `${POINTS.deploy} pts` },
    { label: 'Revue de PR approuvée : passe décisive', points: `${POINTS.reviewApproved} pts` },
    { label: 'CI de nouveau verte après un échec : LOCALHOST égalise', points: `${POINTS.ciFixed} pts` },
  ],
  adversary: [
    { label: 'CI ou déploiement en échec', points: `+${POINTS.adversary.ciFailed} pts` },
    { label: 'Commit « revert »', points: `+${POINTS.adversary.revert} pts` },
    { label: '20 minutes sans aucune activité', points: `+${POINTS.adversary.silence20} pts` },
    { label: 'Chaque heure pleine après minuit (la nuit use)', points: `+${POINTS.adversary.nightHour} pt` },
  ],
  notes: [
    "G1, G2 et G3 jouent dans la même équipe : leurs points s'additionnent au score de LOCALHOST.",
    'La qualité compte plus que la quantité : les commits sont plafonnés, les merges, objectifs et déploiements rapportent gros.',
    'Les points ne comptent que pendant la nuit (15h39 → 7h01, heure de Nouakchott).',
  ],
};

export interface PushScore {
  pointsTeam: number;
  pointsAdversary: number;
  feat: number;
  fix: number;
  revert: number;
  /** Points bruts avant plafond (pour l'affichage). */
  raw: number;
}

/**
 * Points d'un push. `alreadyUsed` = points de push déjà marqués par ce groupe dans l'heure.
 * Un commit « revert » ne rapporte rien à LOCALHOST et donne 3 points à l'adversaire.
 */
export function scorePush(commits: CommitFact[], alreadyUsed: number): PushScore {
  let raw = 0;
  let feat = 0;
  let fix = 0;
  let revert = 0;
  for (const c of commits) {
    if (c.kind === 'revert') {
      revert++;
      continue;
    }
    raw += POINTS.commit;
    if (c.kind === 'feat') {
      feat++;
      raw += POINTS.featBonus;
    }
    if (c.kind === 'fix') {
      fix++;
      raw += POINTS.fixBonus;
    }
  }
  const room = Math.max(0, POINTS.pushHourlyCap - alreadyUsed);
  return { pointsTeam: Math.min(raw, room), pointsAdversary: revert * POINTS.adversary.revert, feat, fix, revert, raw };
}

/** Points de push déjà marqués par un groupe pendant une heure donnée (le plafond se reconstruit depuis l'historique). */
export function pushPointsUsed(events: LiveEvent[], team: TeamId | null, hour: string): number {
  let used = 0;
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.type !== 'push' || e.team !== team) continue;
    if (e.meta.hour === hour) used += e.pointsTeam;
  }
  return used;
}

export function fixedPoints(type: EventType): { team: number; adversary: number } {
  switch (type) {
    case 'pr_merged':
      return { team: POINTS.prMerged, adversary: 0 };
    case 'objective_done':
      return { team: POINTS.objectiveDone, adversary: 0 };
    case 'deploy':
      return { team: POINTS.deploy, adversary: 0 };
    case 'review_approved':
      return { team: POINTS.reviewApproved, adversary: 0 };
    case 'ci_fixed':
      return { team: POINTS.ciFixed, adversary: 0 };
    case 'ci_failed':
      return { team: 0, adversary: POINTS.adversary.ciFailed };
    case 'deploy_failed':
      return { team: 0, adversary: POINTS.adversary.deployFailed };
    case 'fatigue_alert':
      return { team: 0, adversary: POINTS.adversary.silence20 };
    case 'night_wear':
      return { team: 0, adversary: POINTS.adversary.nightHour };
    default:
      return { team: 0, adversary: 0 };
  }
}

export interface Score {
  team: number;
  adversary: number;
}

export function computeScore(events: LiveEvent[]): Score {
  let team = 0;
  let adversary = 0;
  for (const e of events) {
    team += e.pointsTeam;
    adversary += e.pointsAdversary;
  }
  return { team, adversary };
}

export interface ScorePoint {
  /** Instant (ISO) où le score a changé. */
  t: string;
  team: number;
  adversary: number;
}

/** Évolution du score : un point à chaque changement, au plus `max` points (les plus anciens sont regroupés). */
export function scoreTimeline(events: LiveEvent[], start: Date, max = 300): ScorePoint[] {
  const points: ScorePoint[] = [{ t: start.toISOString(), team: 0, adversary: 0 }];
  let team = 0;
  let adversary = 0;
  for (const e of events) {
    if (!e.pointsTeam && !e.pointsAdversary) continue;
    team += e.pointsTeam;
    adversary += e.pointsAdversary;
    const last = points[points.length - 1];
    if (last.t === e.createdAt) Object.assign(last, { team, adversary });
    else points.push({ t: e.createdAt, team, adversary });
  }
  if (points.length <= max) return points;
  // Trop de points : on en garde un sur n, en conservant toujours le premier et le dernier.
  const step = Math.ceil(points.length / max);
  return points.filter((_, i) => i === 0 || i === points.length - 1 || i % step === 0);
}

export interface Contribution {
  team: TeamId | 'LOCALHOST';
  points: number;
}

/** Part du score collectif apportée par chaque groupe : jamais un classement, l'ordre reste G1, G2, G3. */
export function computeContributions(events: LiveEvent[]): Contribution[] {
  const out: Record<string, number> = { G1: 0, G2: 0, G3: 0, LOCALHOST: 0 };
  for (const e of events) {
    if (e.pointsTeam <= 0) continue;
    const key = e.team && e.team !== 'REGIE' ? e.team : 'LOCALHOST';
    out[key] += e.pointsTeam;
  }
  return (['G1', 'G2', 'G3', 'LOCALHOST'] as const).map((team) => ({ team, points: out[team] }));
}
