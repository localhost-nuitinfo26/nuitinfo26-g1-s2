/**
 * Extraction des faits utiles d'un payload GitHub.
 * On ne garde jamais les emails : seulement les logins, les dépôts et des messages tronqués.
 */

export type CommitKind = 'feat' | 'fix' | 'revert' | 'other';

export interface CommitFact {
  message: string;
  kind: CommitKind;
  login: string | null;
  at: string | null;
}

export type GithubFact =
  | { kind: 'push'; repo: string; login: string | null; branch: string; commits: CommitFact[]; externalId: string }
  | { kind: 'pr_merged' | 'pr_opened'; repo: string; login: string | null; number: number; title: string; externalId: string }
  | { kind: 'branch_created'; repo: string; login: string | null; ref: string; externalId: string }
  | {
      kind: 'issue';
      action: 'opened' | 'closed' | 'reopened' | 'labeled' | 'unlabeled' | 'edited';
      repo: string;
      login: string | null;
      number: number;
      title: string;
      labels: string[];
      state: 'open' | 'closed';
      closedAt: string | null;
      externalId: string;
    }
  | { kind: 'deploy' | 'deploy_failed'; repo: string; login: string | null; label: string; externalId: string }
  | { kind: 'ci_failed' | 'ci_success'; repo: string; login: string | null; workflow: string; branch: string; externalId: string }
  | { kind: 'repo_created'; repo: string; login: string | null; externalId: string }
  | { kind: 'review_approved'; repo: string; login: string | null; author: string | null; number: number; title: string; externalId: string };

export const MAX_MESSAGE_LENGTH = 140;
export const OBJECTIVE_LABEL = 'objectif';

/** Première ligne, sans adresse email, tronquée à 140 caractères. */
export function cleanMessage(message: unknown): string {
  const first = String(message ?? '')
    .split('\n')[0]
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email masqué]')
    .trim();
  return first.length > MAX_MESSAGE_LENGTH ? `${first.slice(0, MAX_MESSAGE_LENGTH - 1)}…` : first;
}

export function commitKind(message: string): CommitKind {
  const m = message.trim().toLowerCase();
  if (/^revert\b/.test(m)) return 'revert';
  if (/^feat(\(.+?\))?!?:/.test(m)) return 'feat';
  if (/^fix(\(.+?\))?!?:/.test(m)) return 'fix';
  return 'other';
}

type Obj = Record<string, any>;
const str = (v: unknown): string | null => (typeof v === 'string' && v.length > 0 ? v : null);

export function parseGithub(eventName: string, payload: Obj): GithubFact | null {
  const repo: string | null = str(payload?.repository?.name);
  const sender: string | null = str(payload?.sender?.login);
  if (!repo) return null;

  switch (eventName) {
    case 'push': {
      if (payload.deleted) return null;
      const ref = String(payload.ref ?? '');
      if (!ref.startsWith('refs/heads/')) return null; // tags : ignorés
      const rawCommits: Obj[] = Array.isArray(payload.commits) ? payload.commits : [];
      const commits: CommitFact[] = rawCommits.map((c) => {
        const message = cleanMessage(c.message);
        return { message, kind: commitKind(message), login: str(c.author?.username), at: str(c.timestamp) };
      });
      // L'API Events (lecture régulière) peut ne pas fournir la liste des commits : on garde au moins le nombre.
      if (commits.length === 0 && Number(payload.size) > 0) {
        for (let i = 0; i < Math.min(Number(payload.size), 20); i++) commits.push({ message: '', kind: 'other', login: null, at: null });
      }
      if (commits.length === 0) return null;
      const login = sender ?? str(payload.pusher?.name);
      return { kind: 'push', repo, login, branch: ref.slice('refs/heads/'.length), commits, externalId: `push:${repo}:${payload.after ?? payload.head ?? ''}` };
    }
    case 'pull_request': {
      const pr = payload.pull_request ?? {};
      const number = Number(payload.number ?? pr.number);
      const title = cleanMessage(pr.title);
      if (payload.action === 'closed' && pr.merged) {
        return { kind: 'pr_merged', repo, login: str(pr.merged_by?.login) ?? str(pr.user?.login) ?? sender, number, title, externalId: `pr:${repo}:${number}:merged` };
      }
      if (payload.action === 'opened') {
        return { kind: 'pr_opened', repo, login: str(pr.user?.login) ?? sender, number, title, externalId: `pr:${repo}:${number}:opened` };
      }
      return null;
    }
    case 'issues': {
      const issue = payload.issue ?? {};
      const action = payload.action;
      if (!['opened', 'closed', 'reopened', 'labeled', 'unlabeled', 'edited'].includes(action)) return null;
      const labels: string[] = (issue.labels ?? []).map((l: Obj) => String(l?.name ?? '').toLowerCase());
      const number = Number(issue.number);
      return {
        kind: 'issue',
        action,
        repo,
        login: sender,
        number,
        title: cleanMessage(issue.title),
        labels,
        state: issue.state === 'closed' ? 'closed' : 'open',
        closedAt: str(issue.closed_at),
        externalId: `issue:${repo}:${number}:${action}:${issue.closed_at ?? issue.updated_at ?? ''}`,
      };
    }
    case 'create': {
      // L'API Events signale aussi la création d'un dépôt par un CreateEvent.
      if (payload.ref_type === 'repository') return { kind: 'repo_created', repo, login: sender, externalId: `repo:${repo}:created` };
      if (payload.ref_type !== 'branch') return null;
      return { kind: 'branch_created', repo, login: sender, ref: cleanMessage(payload.ref), externalId: `branch:${repo}:${payload.ref}` };
    }
    case 'release': {
      if (payload.action !== 'published') return null;
      const r = payload.release ?? {};
      return { kind: 'deploy', repo, login: str(r.author?.login) ?? sender, label: cleanMessage(r.name || r.tag_name || 'release'), externalId: `release:${repo}:${r.id}` };
    }
    case 'deployment_status': {
      const ds = payload.deployment_status ?? {};
      const env = cleanMessage(ds.environment ?? payload.deployment?.environment ?? 'production');
      const login = str(payload.deployment?.creator?.login) ?? sender;
      if (ds.state === 'success') return { kind: 'deploy', repo, login, label: env, externalId: `deploy:${repo}:${ds.id}` };
      if (ds.state === 'failure' || ds.state === 'error') return { kind: 'deploy_failed', repo, login, label: env, externalId: `deploy:${repo}:${ds.id}` };
      return null;
    }
    case 'workflow_run': {
      const run = payload.workflow_run ?? {};
      if (payload.action !== 'completed' || (run.conclusion !== 'failure' && run.conclusion !== 'success')) return null;
      return {
        kind: run.conclusion === 'failure' ? 'ci_failed' : 'ci_success',
        repo,
        login: str(run.actor?.login) ?? sender,
        workflow: cleanMessage(run.name ?? 'CI'),
        branch: cleanMessage(run.head_branch ?? ''),
        externalId: `wf:${repo}:${run.id}:${run.run_attempt ?? 1}`,
      };
    }
    case 'repository': {
      if (payload.action !== 'created') return null;
      return { kind: 'repo_created', repo, login: sender, externalId: `repo:${repo}:created` };
    }
    case 'pull_request_review': {
      const review = payload.review ?? {};
      if (!['submitted', 'created'].includes(payload.action) || String(review.state ?? '').toLowerCase() !== 'approved') return null;
      const pr = payload.pull_request ?? {};
      return {
        kind: 'review_approved',
        repo,
        login: str(review.user?.login) ?? sender,
        author: str(pr.user?.login),
        number: Number(pr.number),
        title: cleanMessage(pr.title),
        externalId: `review:${repo}:${review.id}`,
      };
    }
    default:
      return null;
  }
}
