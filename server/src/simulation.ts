import { randomUUID } from 'node:crypto';
import type { Teams } from './domain/teams.js';
import type { TeamId } from './domain/types.js';

/** Générateur de faux événements GitHub réalistes, pour les tests, la démo et le simulateur. */

const COMMITS = [
  'feat: ajoute le compte à rebours de la nuit',
  'feat(ui): animation des cartes du fil',
  'fix: corrige le crash au chargement',
  'fix(api): gère les réponses vides',
  'chore: met à jour les dépendances',
  'docs: complète le README',
  'refactor: simplifie le calcul du score',
  'style: ajuste les couleurs du bandeau',
  'feat: mode sombre',
  'fix: le bouton ne répondait plus sur mobile',
  'test: ajoute les tests du score',
  'feat: page de résumé',
  'fix: fuseau horaire de Nouakchott',
  'wip: on y est presque',
  'Revert "feat: mode sombre"',
];
const PR_TITLES = ['Page d’accueil responsive', 'Accessibilité du formulaire', 'Intégration de l’API', 'Tableau de bord', 'Correction des tests', 'Écran de connexion', 'Optimisation des images'];
const OBJECTIVES = ['Maquette validée', 'API en ligne', 'Tests au vert', 'Déploiement de la démo', 'Accessibilité AA', 'Documentation finale'];
const BRANCHES = ['feature/ui', 'fix/mobile', 'feature/api', 'hotfix/deploy', 'feature/a11y'];

export interface FakeDelivery {
  event: string;
  delivery: string;
  payload: Record<string, unknown>;
}

const pick = <T>(xs: readonly T[], r: () => number): T => xs[Math.floor(r() * xs.length)];

function actorFor(teams: Teams, r: () => number): { login: string; repo: string; team: TeamId } {
  const groups = teams.list.filter((t) => t.id !== 'REGIE');
  const team = groups.length ? pick(groups, r) : { id: 'G1' as TeamId, repos: ['nuitinfo26-g1-s1'], members: [] };
  const withLogin = team.members.filter((m) => m.github && m.github !== 'TODO');
  const login = withLogin.length ? pick(withLogin, r).github : `${team.id.toLowerCase()}-dev${1 + Math.floor(r() * 3)}`;
  const repo = team.repos.length ? pick(team.repos, r) : `nuitinfo26-${team.id.toLowerCase()}`;
  return { login, repo, team: team.id };
}

let counter = 1000;

export function fakeGithubDelivery(teams: Teams, r: () => number = Math.random, forced?: string): FakeDelivery {
  const { login, repo } = actorFor(teams, r);
  const repository = { name: repo, full_name: `localhost-nuitinfo26/${repo}` };
  const sender = { login };
  const roll = r();
  const kind =
    forced ??
    (roll < 0.5 ? 'push' : roll < 0.58 ? 'pr_opened' : roll < 0.68 ? 'pr_merged' : roll < 0.73 ? 'review' : roll < 0.79 ? 'objective' : roll < 0.84 ? 'deploy' : roll < 0.9 ? 'ci_failed' : roll < 0.95 ? 'ci_success' : 'branch');
  counter += 1;
  const id = counter;
  const delivery = randomUUID();

  switch (kind) {
    case 'pr_opened':
    case 'pr_merged': {
      const merged = kind === 'pr_merged';
      return {
        event: 'pull_request',
        delivery,
        payload: {
          action: merged ? 'closed' : 'opened',
          number: id,
          pull_request: { number: id, title: pick(PR_TITLES, r), merged, user: { login }, merged_by: merged ? { login } : null },
          repository,
          sender,
        },
      };
    }
    case 'objective':
      return {
        event: 'issues',
        delivery,
        payload: {
          action: 'closed',
          issue: { number: id, title: pick(OBJECTIVES, r), state: 'closed', closed_at: new Date().toISOString(), labels: [{ name: 'objectif' }] },
          repository,
          sender,
        },
      };
    case 'deploy':
      return {
        event: 'deployment_status',
        delivery,
        payload: { deployment_status: { id, state: 'success', environment: 'production' }, deployment: { environment: 'production', creator: { login } }, repository, sender },
      };
    case 'ci_failed':
    case 'ci_success':
      return {
        event: 'workflow_run',
        delivery,
        payload: {
          action: 'completed',
          workflow_run: { id, name: 'CI', conclusion: kind === 'ci_failed' ? 'failure' : 'success', head_branch: 'main', run_attempt: 1, actor: { login } },
          repository,
          sender,
        },
      };
    case 'review':
      return {
        event: 'pull_request_review',
        delivery,
        payload: {
          action: 'submitted',
          review: { id, state: 'approved', user: { login } },
          pull_request: { number: id - 1, title: pick(PR_TITLES, r), user: { login: `${login}-coequipier` } },
          repository,
          sender,
        },
      };
    case 'repo':
      return { event: 'repository', delivery, payload: { action: 'created', repository: { name: `nuitinfo26-bonus-${id}` }, sender } };
    case 'branch':
      return { event: 'create', delivery, payload: { ref: `${pick(BRANCHES, r)}-${id}`, ref_type: 'branch', repository, sender } };
    default: {
      const n = 1 + Math.floor(r() * 3);
      const commits = Array.from({ length: n }, (_, i) => ({
        id: `${id}${i}`,
        message: pick(COMMITS, r),
        timestamp: new Date().toISOString(),
        author: { name: login, email: `${login}@example.invalid`, username: login },
      }));
      return {
        event: 'push',
        delivery,
        payload: { ref: 'refs/heads/main', after: `sha${id}`, deleted: false, commits, pusher: { name: login, email: `${login}@example.invalid` }, repository, sender },
      };
    }
  }
}

/** Issues « objectif » ouvertes au lancement de la simulation (pour remplir la barre de mission). */
export function fakeObjectiveOpened(teams: Teams, r: () => number, title: string): FakeDelivery {
  const { login, repo } = actorFor(teams, r);
  counter += 1;
  return {
    event: 'issues',
    delivery: randomUUID(),
    payload: {
      action: 'opened',
      issue: { number: counter, title, state: 'open', closed_at: null, updated_at: new Date().toISOString(), labels: [{ name: 'objectif' }] },
      repository: { name: repo },
      sender: { login },
    },
  };
}

export const SIM_OBJECTIVES = OBJECTIVES;
