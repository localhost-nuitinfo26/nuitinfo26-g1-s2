import type { Live } from '../live.js';
import { logger } from '../lib/logger.js';
import { ingestGithub } from '../domain/githubIngest.js';
import { OBJECTIVE_LABEL } from '../domain/githubParse.js';

/** Accès en lecture seule à l'API GitHub (GITHUB_TOKEN) : synchronisation des objectifs et plan B. */

async function gh<T>(live: Live, path: string): Promise<T> {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      Authorization: `Bearer ${live.config.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'la-nuit-en-direct',
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`GitHub ${path} : HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** Au démarrage : importe les issues « objectif » existantes de tous les dépôts de l'organisation. */
export async function syncObjectives(live: Live) {
  if (!live.config.GITHUB_TOKEN) return;
  try {
    const repos = await gh<{ name: string; archived: boolean }[]>(live, `/orgs/${live.config.GITHUB_ORG}/repos?per_page=100`);
    let count = 0;
    for (const repo of repos.filter((r) => !r.archived)) {
      const issues = await gh<Record<string, any>[]>(
        live,
        `/repos/${live.config.GITHUB_ORG}/${repo.name}/issues?labels=${encodeURIComponent(OBJECTIVE_LABEL)}&state=all&per_page=100`,
      );
      for (const issue of issues) {
        if (issue.pull_request) continue;
        const key = live.state.objectiveKey(repo.name, issue.number);
        const existing = live.state.objectives.get(key);
        const o = {
          id: existing?.id ?? live.state.nextId('objective'),
          repo: repo.name,
          issueNumber: Number(issue.number),
          title: String(issue.title ?? '').slice(0, 140),
          state: issue.state === 'closed' ? ('closed' as const) : ('open' as const),
          team: existing?.team ?? (live.teams.teamOfRepo(repo.name) === 'REGIE' ? null : live.teams.teamOfRepo(repo.name)),
          closedAt: issue.closed_at ?? null,
        };
        live.state.objectives.set(key, o);
        live.persistence.saveObjective(o);
        count++;
      }
    }
    live.broadcastMission();
    logger.info({ count }, 'Objectifs synchronisés depuis GitHub');
  } catch (err) {
    logger.warn({ err: (err as Error).message }, 'Synchronisation des objectifs impossible');
  }
}

/** Convertit un événement de l'API Events au format webhook. */
const EVENT_NAMES: Record<string, string> = {
  PushEvent: 'push',
  PullRequestEvent: 'pull_request',
  IssuesEvent: 'issues',
  CreateEvent: 'create',
  ReleaseEvent: 'release',
  PullRequestReviewEvent: 'pull_request_review',
};

/**
 * Plan B si le webhook ne fonctionne pas : lit les derniers événements de l'organisation toutes les 2 minutes.
 * Le dédoublonnage par identifiant de contenu évite tout doublon avec le webhook.
 */
export function startGithubPolling(live: Live) {
  if (!live.config.GITHUB_POLLING || !live.config.GITHUB_TOKEN) return { stop: () => undefined };
  let seen = new Set<string>();
  const poll = async () => {
    try {
      const events = await gh<Record<string, any>[]>(live, `/orgs/${live.config.GITHUB_ORG}/events?per_page=50`);
      const startMs = live.startedAt.getTime() - 10 * 60_000;
      for (const ev of events.reverse()) {
        if (seen.has(ev.id)) continue;
        seen.add(ev.id);
        const name = EVENT_NAMES[ev.type];
        if (!name || Date.parse(ev.created_at) < startMs) continue;
        const repoName = String(ev.repo?.name ?? '').split('/')[1];
        const payload = { ...ev.payload, repository: { name: repoName }, sender: { login: ev.actor?.login } };
        if (name === 'pull_request') payload.number ??= ev.payload?.number;
        ingestGithub(live, name, payload);
      }
      if (seen.size > 2000) seen = new Set([...seen].slice(-500));
      live.setSetting('github_last_poll_at', live.now().toISOString());
    } catch (err) {
      logger.warn({ err: (err as Error).message }, 'Lecture régulière GitHub en échec');
    }
  };
  void poll();
  const timer = setInterval(poll, 2 * 60_000);
  timer.unref();
  logger.info('Plan B : lecture régulière des événements GitHub activée');
  return { stop: () => clearInterval(timer) };
}
