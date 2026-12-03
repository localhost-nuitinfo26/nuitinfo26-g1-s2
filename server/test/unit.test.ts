import { describe, expect, it } from 'vitest';
import { signGithub, verifyGithubSignature, safeEqual } from '../src/webhooks/signature.js';
import { cleanMessage, commitKind, parseGithub } from '../src/domain/githubParse.js';
import { computeContributions, scorePush, scoreTimeline, POINTS } from '../src/domain/scoring.js';
import { applyEnergy, decayFor, energyForPush } from '../src/domain/energy.js';
import { applyIssue, missionProgress } from '../src/domain/mission.js';
import { decideIdle, emptyIdleMemory } from '../src/story/idle.js';
import { finalVotesOpen, nightState } from '../src/jobs/nightWindow.js';
import { FALLBACKS, fallbackText, fillTemplate } from '../src/ai/fallback.js';
import { hasGroupRivalry, moderate } from '../src/ai/moderation.js';
import { hourKey, formatHourMinute, nightOrder } from '../src/lib/time.js';
import { TEAMS, pushPayload } from './helpers.js';
import type { LiveEvent, Objective } from '../src/domain/types.js';

const at = (iso: string) => new Date(iso);

describe('signature GitHub', () => {
  const body = Buffer.from('{"hello":"world"}');
  it('accepte une signature valide', () => {
    expect(verifyGithubSignature('s', body, signGithub('s', body))).toBe(true);
  });
  it('refuse une signature invalide', () => {
    expect(verifyGithubSignature('s', body, signGithub('autre', body))).toBe(false);
    expect(verifyGithubSignature('s', body, 'sha256=abc')).toBe(false);
  });
  it('refuse une signature absente ou un secret manquant', () => {
    expect(verifyGithubSignature('s', body, undefined)).toBe(false);
    expect(verifyGithubSignature(undefined, body, signGithub('s', body))).toBe(false);
  });
  it('compare les jetons à temps constant', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', undefined)).toBe(false);
  });
});

describe('résolution d’équipe', () => {
  it('trouve d’abord par login (insensible à la casse)', () => {
    expect(TEAMS.resolve('ABDERAHMAN2002', 'nuitinfo26-g1-s1')).toBe('G3');
  });
  it('sinon par dépôt, sinon null (LOCALHOST)', () => {
    expect(TEAMS.resolve('inconnu', 'nuitinfo26-g2-s3')).toBe('G2');
    expect(TEAMS.resolve('inconnu', 'nuitinfo26-principal')).toBeNull();
  });
  it('ignore les logins TODO', () => {
    expect(TEAMS.resolve('TODO', null)).toBeNull();
  });
  it('rattache le making-of à la Régie, qui ne compte pas', () => {
    expect(TEAMS.resolve(null, 'nuitinfo26-making-of')).toBe('REGIE');
    expect(TEAMS.isScored('REGIE')).toBe(false);
    expect(TEAMS.isScored('G1')).toBe(true);
  });
  it('donne le nom affiché du membre', () => {
    expect(TEAMS.displayName('khadija')).toBe('Khadija');
    expect(TEAMS.members.find((m) => m.display === 'Mariem')?.id).toBe('G1:mariem');
  });
});

describe('extraction des faits GitHub', () => {
  it('extrait un push sans aucun email', () => {
    const fact = parseGithub('push', pushPayload('maaloum', 'nuitinfo26-g1-s1', ['feat: truc\n\ncorps', 'fix: écrire à moi@exemple.com']));
    expect(fact?.kind).toBe('push');
    expect(JSON.stringify(fact)).not.toMatch(/@mail\.test|moi@exemple\.com/);
    if (fact?.kind !== 'push') throw new Error('push attendu');
    expect(fact.commits.map((c) => c.kind)).toEqual(['feat', 'fix']);
    expect(fact.commits[0].message).toBe('feat: truc');
  });
  it('tronque les messages à 140 caractères', () => {
    expect(cleanMessage('x'.repeat(300)).length).toBe(140);
  });
  it('reconnaît les types de commit', () => {
    expect(commitKind('feat(ui): a')).toBe('feat');
    expect(commitKind('fix!: a')).toBe('fix');
    expect(commitKind('Revert "feat: a"')).toBe('revert');
    expect(commitKind('chore: a')).toBe('other');
  });
  it('ignore les tags et les suppressions de branche', () => {
    expect(parseGithub('push', { ...pushPayload('a', 'r', ['x']), ref: 'refs/tags/v1' })).toBeNull();
    expect(parseGithub('push', { ...pushPayload('a', 'r', ['x']), deleted: true })).toBeNull();
  });
  it('reconnaît PR fusionnée, déploiement et CI en échec', () => {
    const repository = { name: 'r' };
    expect(parseGithub('pull_request', { action: 'closed', number: 3, pull_request: { merged: true, title: 't' }, repository })?.kind).toBe('pr_merged');
    expect(parseGithub('pull_request', { action: 'closed', number: 3, pull_request: { merged: false, title: 't' }, repository })).toBeNull();
    expect(parseGithub('deployment_status', { deployment_status: { id: 1, state: 'success' }, repository })?.kind).toBe('deploy');
    expect(parseGithub('deployment_status', { deployment_status: { id: 1, state: 'error' }, repository })?.kind).toBe('deploy_failed');
    expect(parseGithub('workflow_run', { action: 'completed', workflow_run: { id: 1, conclusion: 'failure' }, repository })?.kind).toBe('ci_failed');
    expect(parseGithub('workflow_run', { action: 'completed', workflow_run: { id: 1, conclusion: 'success' }, repository })?.kind).toBe('ci_success');
    expect(parseGithub('workflow_run', { action: 'completed', workflow_run: { id: 1, conclusion: 'cancelled' }, repository })).toBeNull();
    expect(parseGithub('create', { ref_type: 'repository', repository })?.kind).toBe('repo_created');
    expect(parseGithub('repository', { action: 'deleted', repository })).toBeNull();
  });
});

describe('score', () => {
  const c = (kind: 'feat' | 'fix' | 'revert' | 'other') => ({ message: kind, kind, login: null, at: null });
  it('compte 1 point par commit, +2 pour feat et fix', () => {
    expect(scorePush([c('other')], 0).pointsTeam).toBe(1);
    expect(scorePush([c('feat')], 0).pointsTeam).toBe(3);
    expect(scorePush([c('fix')], 0)).toMatchObject({ pointsTeam: 3, fix: 1 });
  });
  it('plafonne à 5 points par groupe et par heure', () => {
    expect(scorePush([c('feat'), c('feat'), c('feat')], 0).pointsTeam).toBe(POINTS.pushHourlyCap);
    expect(scorePush([c('feat')], 4).pointsTeam).toBe(1);
    expect(scorePush([c('feat')], 5).pointsTeam).toBe(0);
  });
  it('un revert donne 3 points à l’adversaire et rien à LOCALHOST', () => {
    expect(scorePush([c('revert')], 0)).toMatchObject({ pointsTeam: 0, pointsAdversary: 3 });
  });
  it('les contributions gardent l’ordre G1, G2, G3 (jamais de classement)', () => {
    const ev = (team: LiveEvent['team'], pts: number) => ({ team, pointsTeam: pts }) as LiveEvent;
    const out = computeContributions([ev('G3', 30), ev('G1', 2), ev(null, 4), ev('REGIE', 9)]);
    expect(out.map((x) => x.team)).toEqual(['G1', 'G2', 'G3', 'LOCALHOST']);
    expect(out.map((x) => x.points)).toEqual([2, 0, 30, 13]);
  });
});

describe('jauge d’énergie', () => {
  it('reste entre 0 et 100 et signale le maximum', () => {
    expect(applyEnergy(98, 5)).toMatchObject({ value: 100, reachedMax: true });
    expect(applyEnergy(100, 5)).toMatchObject({ value: 100, reachedMax: false });
    expect(applyEnergy(2, -10).value).toBe(0);
  });
  it('signale l’entrée en alerte sous 30', () => {
    expect(applyEnergy(31, -2).enteredAlert).toBe(true);
    expect(applyEnergy(29, -2).enteredAlert).toBe(false);
  });
  it('baisse plus vite après 2h du matin', () => {
    expect(decayFor(at('2026-12-03T23:00:00Z'), 'Africa/Nouakchott')).toBe(1);
    expect(decayFor(at('2026-12-04T02:30:00Z'), 'Africa/Nouakchott')).toBe(2);
  });
  it('donne +3 par commit, plafonné par push', () => {
    expect(energyForPush(2)).toBe(6);
    expect(energyForPush(50)).toBe(15);
  });
});

describe('progression de la mission', () => {
  const issue = (action: 'opened' | 'closed' | 'reopened' | 'unlabeled', labels = ['objectif']) => ({
    kind: 'issue' as const,
    action,
    repo: 'r',
    login: 'x',
    number: 1,
    title: 'Objectif',
    labels,
    state: action === 'closed' ? ('closed' as const) : ('open' as const),
    closedAt: null,
    externalId: 'e',
  });
  it('ouvre, ferme et rouvre un objectif', () => {
    let id = 0;
    const opened = applyIssue(undefined, issue('opened'), 'G1', () => ++id);
    expect(opened.next?.state).toBe('open');
    const closed = applyIssue(opened.next!, issue('closed'), 'G1', () => ++id);
    expect(closed).toMatchObject({ justCompleted: true });
    expect(applyIssue(closed.next!, issue('closed'), 'G1', () => ++id).justCompleted).toBe(false);
    expect(applyIssue(closed.next!, issue('reopened'), 'G1', () => ++id).next?.state).toBe('open');
  });
  it('ignore les issues sans label objectif et retire un objectif dé-labellisé', () => {
    expect(applyIssue(undefined, issue('opened', ['bug']), 'G1', () => 1).changed).toBe(false);
    const existing = { id: 1, repo: 'r', issueNumber: 1, title: 'O', state: 'open', team: 'G1', closedAt: null } as Objective;
    expect(applyIssue(existing, issue('unlabeled', []), 'G1', () => 2)).toMatchObject({ next: null, changed: true });
  });
  it('calcule fermés / total', () => {
    const o = (state: 'open' | 'closed') => ({ state }) as Objective;
    expect(missionProgress([o('closed'), o('open'), o('open'), o('closed')])).toMatchObject({ done: 2, total: 4, ratio: 0.5 });
    expect(missionProgress([]).ratio).toBe(0);
  });
});

describe('temps morts', () => {
  const start = at('2026-12-03T20:00:00Z');
  const plus = (m: number) => new Date(start.getTime() + m * 60_000);
  const run = (minutes: number[]) => {
    let mem = emptyIdleMemory();
    const actions: (string | null)[] = [];
    for (const m of minutes) {
      const d = decideIdle(plus(m), start, mem, () => 0.5);
      mem = d.memory;
      actions.push(d.action);
    }
    return actions;
  };
  it('respecte les seuils : commentaire (8-12), stat (15), fatigue (20), flashback (30+)', () => {
    const actions = run([5, 10, 15, 20, 26, 30, 36]);
    expect(actions).toEqual([null, 'idle_comment', null, 'fatigue_alert', 'stat_moment', null, 'flashback']);
  });
  it('n’anime pas plus d’une fois toutes les 6 minutes (hors Alerte Fatigue)', () => {
    const actions = run([10, 11, 12, 13, 14, 15, 16]);
    expect(actions.filter(Boolean)).toEqual(['idle_comment', 'stat_moment']);
    expect(actions[6]).toBe('stat_moment');
  });
  it('un vrai événement remet le silence à zéro', () => {
    let mem = emptyIdleMemory();
    mem = decideIdle(plus(10), start, mem, () => 0.5).memory;
    const d = decideIdle(plus(17), plus(16), mem, () => 0.5);
    expect(d.action).toBeNull();
    expect(d.silenceMinutes).toBe(1);
  });
  it('fatigue à chaque palier de 20 minutes', () => {
    const actions = run([20, 21, 40]);
    expect(actions).toEqual(['fatigue_alert', null, 'fatigue_alert']);
  });
});

describe('fenêtre de la nuit', () => {
  const w = { start: at('2026-12-03T15:39:00Z'), end: at('2026-12-04T07:01:00Z') };
  it('avant, pendant, après', () => {
    expect(nightState(w, at('2026-12-03T15:00:00Z'))).toBe('before');
    expect(nightState(w, at('2026-12-03T15:39:00Z'))).toBe('live');
    expect(nightState(w, at('2026-12-04T07:01:00Z'))).toBe('ended');
  });
  it('ouvre les votes finaux 90 minutes avant la fin', () => {
    expect(finalVotesOpen(w, at('2026-12-04T05:30:00Z'))).toBe(false);
    expect(finalVotesOpen(w, at('2026-12-04T05:31:00Z'))).toBe(true);
    expect(finalVotesOpen(w, at('2026-12-04T07:02:00Z'))).toBe(false);
  });
  it('formate l’heure de Nouakchott', () => {
    expect(formatHourMinute(at('2026-12-04T04:12:00Z'), 'Africa/Nouakchott')).toBe('4h12');
    expect(hourKey(at('2026-12-04T04:12:00Z'), 'Africa/Nouakchott')).toBe('2026-12-04T04');
    expect(nightOrder(at('2026-12-04T04:12:00Z'), 'Africa/Nouakchott')).toBeGreaterThan(nightOrder(at('2026-12-03T23:59:00Z'), 'Africa/Nouakchott'));
  });
});

describe('textes de secours', () => {
  it('au moins 10 modèles variés par type', () => {
    for (const [kind, list] of Object.entries(FALLBACKS)) {
      expect(list.length, kind).toBeGreaterThanOrEqual(10);
      expect(new Set(list).size, kind).toBe(list.length);
    }
  });
  it('remplit les variables et ne répète pas deux fois de suite', () => {
    expect(fillTemplate('{who} : {n} commit(s) {title}', { who: 'G2', n: 3 })).toBe('G2 : 3 commit(s) …');
    let r = 0;
    const a = fallbackText('push', { who: 'G1' }, () => r);
    const b = fallbackText('push', { who: 'G1' }, () => r);
    expect(a).not.toBe(b);
    r = 0.99;
  });
  it('aucun texte de secours ne met les groupes en rivalité', () => {
    for (const list of Object.values(FALLBACKS)) {
      for (const t of list) expect(moderate(fillTemplate(t, { who: 'G2', actor: 'G2', title: 'x', stat: 'y', team: 1, adv: 1 }), 400).ok, t).toBe(true);
    }
  });
});

describe('modération IA', () => {
  it('rejette les réponses vides, trop longues ou grossières', () => {
    expect(moderate('', 100).reason).toBe('empty');
    expect(moderate('a'.repeat(300), 220).reason).toBe('too_long');
    expect(moderate('Quel bug de merde', 220).reason).toBe('blacklist');
  });
  it('rejette toute rivalité entre groupes', () => {
    expect(hasGroupRivalry('G1 bat G2 ce soir !')).toBe(true);
    expect(hasGroupRivalry('Le groupe 3 devance tout le monde')).toBe(true);
    expect(hasGroupRivalry('G2 écrase la concurrence')).toBe(true);
    expect(hasGroupRivalry('Plus rapide que G3, G1 est leader')).toBe(true);
    expect(moderate('G3 domine G1 !', 220).reason).toBe('rivalry');
  });
  it('accepte un commentaire collectif', () => {
    expect(moderate('Grâce au travail de G2, LOCALHOST avance ! 🚀', 220)).toEqual({ ok: true, text: 'Grâce au travail de G2, LOCALHOST avance ! 🚀' });
    expect(moderate('LOCALHOST bat la Fatigue ce soir', 220).ok).toBe(true);
  });
  it('nettoie guillemets et préfixes', () => {
    expect(moderate('« Commentaire : Allez LOCALHOST »', 220).text).toBe('Allez LOCALHOST');
  });
});

describe('film du match', () => {
  const ev = (createdAt: string, pointsTeam: number, pointsAdversary = 0) => ({ createdAt, pointsTeam, pointsAdversary }) as unknown as LiveEventLike;
  type LiveEventLike = Parameters<typeof scoreTimeline>[0][number];
  const start = new Date('2026-12-03T15:39:00Z');

  it('cumule le score à chaque changement, en partant de 0 au coup d’envoi', () => {
    const t = scoreTimeline([ev('2026-12-03T16:00:00Z', 3), ev('2026-12-03T16:10:00Z', 0), ev('2026-12-03T16:20:00Z', 0, 5), ev('2026-12-03T16:20:00Z', 8)], start);
    expect(t).toEqual([
      { t: start.toISOString(), team: 0, adversary: 0 },
      { t: '2026-12-03T16:00:00Z', team: 3, adversary: 0 },
      { t: '2026-12-03T16:20:00Z', team: 11, adversary: 5 },
    ]);
  });

  it('limite le nombre de points en gardant le premier et le dernier', () => {
    const many = Array.from({ length: 1000 }, (_, i) => ev(new Date(start.getTime() + (i + 1) * 60_000).toISOString(), 1));
    const t = scoreTimeline(many, start, 300);
    expect(t.length).toBeLessThanOrEqual(301);
    expect(t[0].team).toBe(0);
    expect(t.at(-1)!.team).toBe(1000);
  });
});
