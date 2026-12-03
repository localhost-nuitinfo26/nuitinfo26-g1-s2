import { OBJECTIVE_LABEL, type GithubFact } from './githubParse.js';
import type { Objective, TeamId } from './types.js';

export interface MissionProgress {
  done: number;
  total: number;
  ratio: number;
}

export function missionProgress(objectives: Iterable<Objective>): MissionProgress {
  let done = 0;
  let total = 0;
  for (const o of objectives) {
    total++;
    if (o.state === 'closed') done++;
  }
  return { done, total, ratio: total === 0 ? 0 : done / total };
}

export type IssueFact = Extract<GithubFact, { kind: 'issue' }>;

export interface ObjectiveChange {
  /** Nouvel état de l'objectif, ou null s'il faut le retirer de la mission. */
  next: Objective | null;
  /** Vrai si l'objectif vient d'être atteint (fermé alors qu'il était ouvert ou inconnu). */
  justCompleted: boolean;
  changed: boolean;
}

/**
 * Applique un événement « issues » à la liste des objectifs.
 * Seules les issues portant le label « objectif » font partie de la mission.
 */
export function applyIssue(existing: Objective | undefined, fact: IssueFact, team: TeamId | null, newId: () => number): ObjectiveChange {
  const isObjective = fact.labels.includes(OBJECTIVE_LABEL);
  if (!isObjective) {
    if (existing) return { next: null, justCompleted: false, changed: true }; // label retiré
    return { next: null, justCompleted: false, changed: false };
  }
  const state: Objective['state'] = fact.action === 'closed' ? 'closed' : fact.action === 'reopened' ? 'open' : fact.state;
  const next: Objective = {
    id: existing?.id ?? newId(),
    repo: fact.repo,
    issueNumber: fact.number,
    title: fact.title,
    state,
    team: existing?.team ?? team,
    closedAt: state === 'closed' ? (fact.closedAt ?? new Date().toISOString()) : null,
  };
  const justCompleted = fact.action === 'closed' && existing?.state !== 'closed';
  const changed = !existing || existing.state !== next.state || existing.title !== next.title;
  return { next, justCompleted, changed };
}
