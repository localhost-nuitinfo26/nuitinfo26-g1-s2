import type { Live } from '../live.js';
import { hourKey } from '../lib/time.js';
import { isScoring } from '../jobs/nightWindow.js';
import { energyForPush } from './energy.js';
import { parseGithub, type GithubFact } from './githubParse.js';
import { applyIssue } from './mission.js';
import { fixedPoints, pushPointsUsed, scorePush } from './scoring.js';
import { MAKING_OF_REPO } from './teams.js';
import type { LiveEvent } from './types.js';

export type IngestResult = { status: 'created'; events: LiveEvent[] } | { status: 'ignored' | 'duplicate'; events: [] };

/** Transforme un événement GitHub (webhook ou lecture régulière) en événements du direct. */
export function ingestGithub(live: Live, eventName: string, payload: Record<string, any>): IngestResult {
  const fact = parseGithub(eventName, payload);
  if (!fact) return { status: 'ignored', events: [] };
  if (live.state.externalIds.has(fact.externalId)) return { status: 'duplicate', events: [] };

  if (fact.kind === 'issue') return ingestIssue(live, fact);

  const team = live.teams.resolve(fact.login, fact.repo);
  const scored = live.teams.isScored(team) && fact.repo.toLowerCase() !== MAKING_OF_REPO;
  const actorDisplay = live.teams.displayName(fact.login);
  const base = {
    source: 'github' as const,
    team,
    actorLogin: fact.login,
    actorDisplay,
    repo: fact.repo,
    externalId: fact.externalId,
  };
  const created = (e: LiveEvent | null): IngestResult => (e ? { status: 'created', events: [e] } : { status: 'duplicate', events: [] });

  switch (fact.kind) {
    case 'push': {
      const now = live.now();
      const hour = hourKey(now, live.tz);
      const used = pushPointsUsed(live.state.events, team, hour);
      const s = scorePush(fact.commits, used);
      const n = fact.commits.length;
      const messages = fact.commits.map((c) => c.message).filter(Boolean);
      const entry = playerEntry(live, fact.login, team, actorDisplay, fact.repo, now);
      const e = live.createEvent({
        ...base,
        type: 'push',
        title: messages[0] ? `${n} commit${n > 1 ? 's' : ''} : ${messages[0]}` : `${n} commit${n > 1 ? 's' : ''} sur ${fact.branch}`,
        rawSummary: `${n} commit(s) sur ${fact.repo}/${fact.branch}${messages.length ? ` : ${messages.slice(0, 5).map((m) => `« ${m} »`).join(' ; ')}` : ''}`,
        pointsTeam: scored ? s.pointsTeam : 0,
        pointsAdversary: s.pointsAdversary,
        meta: { subject: messages[0] ?? '', commits: n, feat: s.feat, fix: s.fix, revert: s.revert, hour, branch: fact.branch, raw: s.raw, capped: scored && s.pointsTeam < s.raw },
      });
      if (e && isScoring(live.window, now)) live.addEnergy(energyForPush(n - s.revert), 'activity');
      if (!e) return created(null);
      return { status: 'created', events: entry ? [entry, e] : [e] };
    }
    case 'pr_merged':
    case 'pr_opened': {
      const pts = fact.kind === 'pr_merged' ? fixedPoints('pr_merged') : { team: 0, adversary: 0 };
      return created(
        live.createEvent({
          ...base,
          type: fact.kind,
          title: fact.kind === 'pr_merged' ? `PR #${fact.number} fusionnée : ${fact.title}` : `PR #${fact.number} ouverte : ${fact.title}`,
          rawSummary: `Pull request #${fact.number} « ${fact.title} » sur ${fact.repo}`,
          pointsTeam: scored ? pts.team : 0,
          isHighlight: fact.kind === 'pr_merged' && scored,
          meta: { number: fact.number, subject: fact.title },
        }),
      );
    }
    case 'branch_created':
      return created(
        live.createEvent({ ...base, type: 'branch_created', title: `Nouvelle branche : ${fact.ref}`, rawSummary: `Branche « ${fact.ref} » créée sur ${fact.repo}`, meta: { branch: fact.ref } }),
      );
    case 'deploy':
      return created(
        live.createEvent({
          ...base,
          type: 'deploy',
          title: `Déploiement réussi : ${fact.repo} (${fact.label})`,
          rawSummary: `Déploiement ou release « ${fact.label} » réussi sur ${fact.repo}`,
          pointsTeam: scored ? fixedPoints('deploy').team : 0,
          isHighlight: scored,
        }),
      );
    case 'deploy_failed':
      return created(
        live.createEvent({
          ...base,
          type: 'deploy_failed',
          title: `Déploiement en échec : ${fact.repo} (${fact.label})`,
          rawSummary: `Le déploiement « ${fact.label} » a échoué sur ${fact.repo}`,
          pointsAdversary: scored ? fixedPoints('deploy_failed').adversary : 0,
        }),
      );
    case 'ci_failed':
      return created(
        live.createEvent({
          ...base,
          type: 'ci_failed',
          title: `CI en échec : ${fact.workflow} (${fact.repo})`,
          rawSummary: `Le workflow « ${fact.workflow} » a échoué sur ${fact.repo}${fact.branch ? `/${fact.branch}` : ''}`,
          pointsAdversary: scored ? fixedPoints('ci_failed').adversary : 0,
          meta: { workflow: fact.workflow, branch: fact.branch },
        }),
      );
    case 'ci_success': {
      // Une CI verte n'est racontée que si elle répare un échec : « LOCALHOST égalise ! ».
      if (!lastCiWasFailure(live.state.events, fact.repo, fact.workflow, fact.branch)) return { status: 'ignored', events: [] };
      return created(
        live.createEvent({
          ...base,
          type: 'ci_fixed',
          title: `CI de nouveau verte : ${fact.workflow} (${fact.repo})`,
          rawSummary: `Le workflow « ${fact.workflow} » repasse au vert sur ${fact.repo}${fact.branch ? `/${fact.branch}` : ''} après un échec`,
          pointsTeam: scored ? fixedPoints('ci_fixed').team : 0,
          isHighlight: scored,
          meta: { workflow: fact.workflow, branch: fact.branch },
        }),
      );
    }
    case 'repo_created':
      return created(
        live.createEvent({ ...base, type: 'repo_created', title: `Nouveau terrain ouvert : ${fact.repo}`, rawSummary: `Le dépôt « ${fact.repo} » vient d'être créé dans l'organisation` }),
      );
    case 'review_approved': {
      const author = fact.author ? live.teams.displayName(fact.author) : null;
      return created(
        live.createEvent({
          ...base,
          type: 'review_approved',
          title: `Passe décisive : revue approuvée sur la PR #${fact.number}${fact.title ? ` (${fact.title})` : ''}`,
          rawSummary: `${actorDisplay ?? 'Un membre'} approuve la pull request #${fact.number} « ${fact.title} »${author ? ` de ${author}` : ''} sur ${fact.repo}`,
          pointsTeam: scored ? fixedPoints('review_approved').team : 0,
          meta: { number: fact.number, subject: fact.title },
        }),
      );
    }
  }
}

/** Vrai si le dernier résultat connu de ce workflow (même dépôt, même branche) est un échec non réparé. */
function lastCiWasFailure(events: LiveEvent[], repo: string, workflow: string, branch: string): boolean {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if ((e.type !== 'ci_failed' && e.type !== 'ci_fixed') || e.repo !== repo) continue;
    if (e.meta.workflow !== workflow || (e.meta.branch ?? '') !== branch) continue;
    return e.type === 'ci_failed';
  }
  return false;
}

/** Premier push de la nuit d'un membre : « Entrée en jeu ! » (une seule fois par personne). */
function playerEntry(live: Live, login: string | null, team: LiveEvent['team'], actorDisplay: string | null, repo: string, now: Date): LiveEvent | null {
  if (!login || team === 'REGIE' || !isScoring(live.window, now)) return null;
  const externalId = `entry:${login.toLowerCase()}`;
  if (live.state.externalIds.has(externalId)) return null;
  const name = actorDisplay ?? login;
  return live.createEvent({
    source: 'github',
    type: 'player_entry',
    team,
    actorLogin: login,
    actorDisplay,
    repo,
    title: `Entrée en jeu de ${name} !`,
    rawSummary: `${name} pousse son premier code de la nuit sur ${repo}`,
    externalId,
  });
}

function ingestIssue(live: Live, fact: Extract<GithubFact, { kind: 'issue' }>): IngestResult {
  const key = live.state.objectiveKey(fact.repo, fact.number);
  const existing = live.state.objectives.get(key);
  // Pour un objectif, c'est le dépôt qui indique le groupe (la Régie crée souvent les issues elle-même).
  const team = live.teams.teamOfRepo(fact.repo) ?? live.teams.resolve(fact.login, null);
  const change = applyIssue(existing, fact, team === 'REGIE' ? null : team, () => live.state.nextId('objective'));
  if (!change.changed && !change.justCompleted) return { status: 'ignored', events: [] };

  if (change.next) {
    live.state.objectives.set(key, change.next);
    live.persistence.saveObjective(change.next);
  } else if (existing) {
    live.state.objectives.delete(key);
    live.persistence.deleteObjective(existing.repo, existing.issueNumber);
  }
  live.broadcastMission();

  if (!change.justCompleted || !change.next) return { status: 'created', events: [] };
  const counted = fact.repo.toLowerCase() !== MAKING_OF_REPO;
  const mission = live.mission();
  const e = live.createEvent({
    source: 'github',
    type: 'objective_done',
    team: change.next.team,
    actorLogin: fact.login,
    actorDisplay: live.teams.displayName(fact.login),
    repo: fact.repo,
    title: `Objectif atteint : ${fact.title}`,
    rawSummary: `Issue #${fact.number} « ${fact.title} » (label objectif) fermée. Mission : ${mission.done}/${mission.total}`,
    pointsTeam: counted ? fixedPoints('objective_done').team : 0,
    isHighlight: true,
    externalId: fact.externalId,
    meta: { number: fact.number, subject: fact.title },
  });
  return e ? { status: 'created', events: [e] } : { status: 'duplicate', events: [] };
}
