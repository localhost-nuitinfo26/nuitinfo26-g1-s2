import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { signGithub } from '../src/webhooks/signature.js';
import { tick } from '../src/jobs/scheduler.js';
import { openPrediction, tickPredictions } from '../src/community/predictions.js';
import { ADMIN, FakeProvider, SECRET, makeLive, pushPayload } from './helpers.js';
import type { Live } from '../src/live.js';

function sendGithub(app: ReturnType<typeof createApp>, event: string, payload: unknown, opts: { delivery?: string; secret?: string } = {}) {
  const body = JSON.stringify(payload);
  return request(app)
    .post('/webhooks/github')
    .set('Content-Type', 'application/json')
    .set('X-GitHub-Event', event)
    .set('X-GitHub-Delivery', opts.delivery ?? Math.random().toString(36))
    .set('X-Hub-Signature-256', signGithub(opts.secret ?? SECRET, body))
    .send(body);
}

const merged = (n: number, login = 'khadija', repo = 'nuitinfo26-g2-s3') => ({
  action: 'closed',
  number: n,
  pull_request: { number: n, title: 'Page d’accueil', merged: true, user: { login }, merged_by: { login } },
  repository: { name: repo },
  sender: { login },
});

function setup(opts: Parameters<typeof makeLive>[0] = {}) {
  const t = makeLive(opts);
  return { ...t, app: createApp(t.live, { webDir: '/nowhere' }) };
}

const idle = (live: Live) => live.queue.idle();
/** Événements du fil sans les « entrées en jeu » (premier push de chaque membre). */
const played = (live: Live) => live.state.events.filter((e) => e.type !== 'player_entry');

describe('webhook GitHub', () => {
  it('répond 202 à un événement signé et l’ajoute au fil', async () => {
    const { app, live } = setup();
    const res = await sendGithub(app, 'push', pushPayload('maaloum', 'nuitinfo26-g1-s1', ['feat: compte à rebours']));
    expect(res.status).toBe(202);
    expect(res.body.status).toBe('created');
    expect(live.state.events).toHaveLength(2);
    expect(live.state.events[0]).toMatchObject({ type: 'player_entry', team: 'G1', pointsTeam: 0 });
    expect(live.state.events[1]).toMatchObject({ type: 'push', team: 'G1', actorDisplay: 'Maaloum', pointsTeam: 3 });
  });

  it('refuse une signature invalide ou absente (401)', async () => {
    const { app, live } = setup();
    expect((await sendGithub(app, 'push', pushPayload('a', 'b', ['x']), { secret: 'mauvais' })).status).toBe(401);
    const res = await request(app).post('/webhooks/github').set('X-GitHub-Event', 'push').send({});
    expect(res.status).toBe(401);
    expect(live.state.events).toHaveLength(0);
  });

  it('dédoublonne par livraison et par contenu', async () => {
    const { app, live } = setup();
    const payload = pushPayload('maaloum', 'nuitinfo26-g1-s1', ['fix: bug'], 'abc123');
    await sendGithub(app, 'push', payload, { delivery: 'd-1' });
    const again = await sendGithub(app, 'push', payload, { delivery: 'd-1' });
    expect(again.body.duplicate).toBe(true);
    const sameContent = await sendGithub(app, 'push', payload, { delivery: 'd-2' });
    expect(sameContent.body.status).toBe('duplicate');
    expect(played(live)).toHaveLength(1);
  });

  it('répond 200 au ping', async () => {
    const { app } = setup();
    expect((await sendGithub(app, 'ping', { zen: 'ok', repository: { name: 'r' } })).status).toBe(200);
  });

  it('plafonne les commits à 5 points par groupe et par heure', async () => {
    const { app, live } = setup();
    await sendGithub(app, 'push', pushPayload('maaloum', 'nuitinfo26-g1-s1', ['feat: a', 'feat: b']));
    await sendGithub(app, 'push', pushPayload('maaloum', 'nuitinfo26-g1-s1', ['feat: c']));
    await sendGithub(app, 'push', pushPayload('khadija', 'nuitinfo26-g2-s3', ['fix: d']));
    expect(played(live).map((e) => e.pointsTeam)).toEqual([5, 0, 3]);
    expect(live.score().team).toBe(8);
  });

  it('ne compte pas les points avant le coup d’envoi ni pour la Régie', async () => {
    const { app, live, clock } = setup({ now: '2026-12-03T12:00:00Z' });
    await sendGithub(app, 'pull_request', merged(1));
    clock.set('2026-12-03T20:00:00Z');
    await sendGithub(app, 'pull_request', merged(2, 'Teyeb911', 'nuitinfo26-making-of'));
    expect(live.state.events.map((e) => e.pointsTeam)).toEqual([0, 0]);
  });

  it('un merge vaut 8 points et déclenche une célébration', async () => {
    const { app, live } = setup();
    await sendGithub(app, 'pull_request', merged(7));
    expect(live.state.events[0]).toMatchObject({ type: 'pr_merged', pointsTeam: 8, isHighlight: true, team: 'G2' });
  });

  it('les échecs de CI et les reverts font marquer l’adversaire', async () => {
    const { app, live } = setup();
    await sendGithub(app, 'workflow_run', { action: 'completed', workflow_run: { id: 5, name: 'CI', conclusion: 'failure', head_branch: 'main' }, repository: { name: 'nuitinfo26-g3-s5' } });
    await sendGithub(app, 'push', pushPayload('Abderahman2002', 'nuitinfo26-g3-s5', ['Revert "feat: x"']));
    expect(live.score()).toEqual({ team: 0, adversary: 8 });
  });

  it('entrée en jeu : une seule fois par membre, pas pour la Régie ni avant la nuit', async () => {
    const { app, live, clock } = setup({ now: '2026-12-03T12:00:00Z' });
    await sendGithub(app, 'push', pushPayload('khadija', 'nuitinfo26-g2-s3', ['feat: avant']));
    clock.set('2026-12-03T20:00:00Z');
    await sendGithub(app, 'push', pushPayload('khadija', 'nuitinfo26-g2-s3', ['feat: a']));
    await sendGithub(app, 'push', pushPayload('khadija', 'nuitinfo26-g2-s3', ['feat: b']));
    await sendGithub(app, 'push', pushPayload('Teyeb911', 'nuitinfo26-making-of', ['docs: x']));
    const entries = live.state.events.filter((e) => e.type === 'player_entry');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ team: 'G2', actorDisplay: 'Khadija', title: 'Entrée en jeu de Khadija !' });
  });

  it('CI de nouveau verte après un échec : LOCALHOST égalise (+3), une seule fois', async () => {
    const { app, live } = setup();
    const run = (id: number, conclusion: string, branch = 'main') => ({
      action: 'completed',
      workflow_run: { id, name: 'CI', conclusion, head_branch: branch },
      repository: { name: 'nuitinfo26-g3-s5' },
    });
    await sendGithub(app, 'workflow_run', run(1, 'success'));
    expect(live.state.events).toHaveLength(0); // CI verte sans échec avant : rien à raconter
    await sendGithub(app, 'workflow_run', run(2, 'failure'));
    await sendGithub(app, 'workflow_run', run(3, 'success', 'autre'));
    await sendGithub(app, 'workflow_run', run(4, 'success'));
    await sendGithub(app, 'workflow_run', run(5, 'success'));
    expect(live.state.events.map((e) => e.type)).toEqual(['ci_failed', 'ci_fixed']);
    expect(live.state.events[1]).toMatchObject({ pointsTeam: 3, isHighlight: true, team: 'G3' });
    expect(live.score()).toEqual({ team: 3, adversary: 5 });
  });

  it('revue approuvée = passe décisive (+2) ; nouveau dépôt annoncé (0 pt)', async () => {
    const { app, live } = setup();
    await sendGithub(app, 'pull_request_review', {
      action: 'submitted',
      review: { id: 77, state: 'approved', user: { login: 'khadija' } },
      pull_request: { number: 4, title: 'Page d’accueil', user: { login: 'maaloum' } },
      repository: { name: 'nuitinfo26-g2-s3' },
    });
    await sendGithub(app, 'pull_request_review', {
      action: 'submitted',
      review: { id: 78, state: 'commented', user: { login: 'khadija' } },
      pull_request: { number: 4, title: 'x', user: { login: 'maaloum' } },
      repository: { name: 'nuitinfo26-g2-s3' },
    });
    await sendGithub(app, 'repository', { action: 'created', repository: { name: 'nuitinfo26-bonus' }, sender: { login: 'khadija' } });
    expect(live.state.events.map((e) => [e.type, e.pointsTeam])).toEqual([
      ['review_approved', 2],
      ['repo_created', 0],
    ]);
    expect(live.state.events[0]).toMatchObject({ team: 'G2', isHighlight: false });
  });

  it('gère les objectifs : progression de la mission et 12 points', async () => {
    const { app, live } = setup();
    const issue = (action: string, n: number, state = 'open') => ({
      action,
      issue: { number: n, title: `Objectif ${n}`, state, labels: [{ name: 'objectif' }], closed_at: state === 'closed' ? '2026-12-03T20:00:00Z' : null },
      repository: { name: 'nuitinfo26-g1-s1' },
      sender: { login: 'Teyeb911' },
    });
    await sendGithub(app, 'issues', issue('opened', 1));
    await sendGithub(app, 'issues', issue('opened', 2));
    await sendGithub(app, 'issues', issue('closed', 1, 'closed'));
    expect(live.mission()).toMatchObject({ done: 1, total: 2 });
    const done = live.state.events.find((e) => e.type === 'objective_done')!;
    expect(done).toMatchObject({ pointsTeam: 12, team: 'G1', isHighlight: true });
  });

  it('n’expose jamais d’email dans l’API publique', async () => {
    const { app } = setup();
    await sendGithub(app, 'push', pushPayload('maaloum', 'nuitinfo26-g1-s1', ['feat: a']));
    const res = await request(app).get('/api/events');
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/@mail\.test/);
    const ov = await request(app).get('/api/overview');
    expect(JSON.stringify(ov.body)).not.toMatch(/@mail\.test/);
  });
});

describe('IA narratrice', () => {
  it('utilise le commentaire IA quand il est valide', async () => {
    const provider = new FakeProvider('Grâce au travail de G2, LOCALHOST marque ! 🎯');
    const { app, live } = setup({ provider });
    await sendGithub(app, 'pull_request', merged(3));
    await idle(live);
    expect(live.state.events[0]).toMatchObject({ commentary: 'Grâce au travail de G2, LOCALHOST marque ! 🎯', commentaryStatus: 'done' });
  });

  it('remplace une réponse qui met les groupes en rivalité par un texte de secours', async () => {
    const provider = new FakeProvider('G2 écrase G1 ce soir !');
    const { app, live } = setup({ provider });
    await sendGithub(app, 'pull_request', merged(4));
    await idle(live);
    expect(live.state.events[0].commentaryStatus).toBe('fallback');
    expect(live.state.events[0].commentary).not.toMatch(/écrase/);
  });

  it('continue avec un texte de secours si l’IA plante', async () => {
    const provider = new FakeProvider(() => {
      throw new Error('quota');
    });
    const { app, live } = setup({ provider });
    await sendGithub(app, 'push', pushPayload('maaloum', 'nuitinfo26-g1-s1', ['feat: a']));
    await idle(live);
    expect(played(live)[0].commentaryStatus).toBe('fallback');
    expect(played(live)[0].commentary).toBeTruthy();
    expect(provider.calls).toBe(4); // 2 essais pour l'entrée en jeu, 2 pour le push
  });

  it('respecte la coupure de l’IA par la Régie', async () => {
    const provider = new FakeProvider();
    const { app, live } = setup({ provider });
    await request(app).post('/api/admin/settings').set('Authorization', `Bearer ${ADMIN}`).send({ aiPaused: true }).expect(200);
    await sendGithub(app, 'pull_request', merged(5));
    await idle(live);
    expect(provider.calls).toBe(0);
    expect(live.state.events[0].commentaryStatus).toBe('fallback');
  });
});

describe('public : énergie, réactions, encouragements', () => {
  it('limite l’énergie à un clic toutes les 10 secondes par visiteur', async () => {
    const { app, live, clock } = setup();
    const before = live.state.energy;
    expect((await request(app).post('/api/energy')).status).toBe(200);
    expect((await request(app).post('/api/energy')).status).toBe(429);
    clock.advance(0.2);
    expect((await request(app).post('/api/energy')).status).toBe(200);
    expect(live.state.energy).toBe(before + 2);
  });

  it('refuse un emoji non autorisé et compte une réaction par visiteur', async () => {
    const { app, live, clock } = setup();
    await sendGithub(app, 'pull_request', merged(8));
    const id = live.state.events[0].id;
    expect((await request(app).post(`/api/events/${id}/reactions`).send({ emoji: '💩' })).status).toBe(400);
    expect((await request(app).post(`/api/events/${id}/reactions`).send({ emoji: '🔥' })).status).toBe(200);
    clock.advance(1);
    expect((await request(app).post(`/api/events/${id}/reactions`).send({ emoji: '🔥' })).status).toBe(409);
    expect(live.state.reactions.get(id)).toEqual({ '🔥': 1 });
  });

  it('n’accepte que les encouragements prédéfinis', async () => {
    const { app, live } = setup();
    expect((await request(app).post('/api/encouragements').send({ presetId: 'texte libre' })).status).toBe(400);
    expect((await request(app).post('/api/encouragements').send({ presetId: 'cafe' })).status).toBe(200);
    expect((await request(app).post('/api/encouragements').send({ presetId: 'eau' })).status).toBe(429);
    expect(live.state.encouragements.get('cafe')?.count).toBe(1);
  });
});

describe('votes de fin de nuit', () => {
  it('refuse les votes hors des 90 dernières minutes', async () => {
    const { app } = setup({ now: '2026-12-04T01:00:00Z' });
    const res = await request(app).post('/api/final-votes').send({ kind: 'mvp', choice: 'G1:maaloum' });
    expect(res.status).toBe(403);
  });

  it('accepte un vote par visiteur et par catégorie pendant la fenêtre', async () => {
    const { app, live } = setup({ now: '2026-12-04T06:00:00Z' });
    expect((await request(app).post('/api/final-votes').send({ kind: 'mvp', choice: 'G1:maaloum' })).status).toBe(200);
    expect((await request(app).post('/api/final-votes').send({ kind: 'mvp', choice: 'G2:khadija' })).status).toBe(409);
    expect((await request(app).post('/api/final-votes').send({ kind: 'moment', choice: 'G9:personne' })).status).toBe(400);
    expect(live.state.finalVotes.mvp.get('G1:maaloum')).toBe(1);
  });
});

describe('pronostics', () => {
  it('se résolvent automatiquement avec un vrai moment fort', async () => {
    const { app, live } = setup();
    const p = openPrediction(live, { templateId: 'next_highlight_15' });
    if ('error' in p) throw new Error(p.error);
    expect((await request(app).post(`/api/predictions/${p.id}/vote`).send({ option: 'Oui' })).status).toBe(200);
    expect((await request(app).post(`/api/predictions/${p.id}/vote`).send({ option: 'Non' })).status).toBe(409);
    await sendGithub(app, 'pull_request', merged(9));
    expect(p).toMatchObject({ status: 'resolved', answer: 'Oui' });
    expect(live.state.events.some((e) => e.type === 'prediction_result')).toBe(true);
  });

  it('expirent avec la réponse « Non » à l’échéance', () => {
    const { live, clock } = setup();
    const p = openPrediction(live, { templateId: 'next_highlight_15' });
    if ('error' in p) throw new Error(p.error);
    clock.advance(16);
    tickPredictions(live, clock.now);
    expect(p).toMatchObject({ status: 'resolved', answer: 'Non' });
  });

  it('un seul pronostic à la fois', () => {
    const { live } = setup();
    openPrediction(live, { templateId: 'objectives_2h' });
    expect(openPrediction(live, { templateId: 'next_highlight_15' })).toHaveProperty('error');
  });
});

describe('horloge : temps morts, coup d’envoi, bulletins, fin', () => {
  it('donne le coup d’envoi une seule fois', () => {
    const { live } = setup({ now: '2026-12-03T15:40:00Z' });
    tick(live);
    tick(live);
    expect(live.state.events.filter((e) => e.type === 'kickoff')).toHaveLength(1);
  });

  it('20 minutes de silence : Alerte Fatigue et +2 pour la Fatigue', async () => {
    const { app, live, clock } = setup();
    await sendGithub(app, 'push', pushPayload('maaloum', 'nuitinfo26-g1-s1', ['chore: a']));
    for (let m = 0; m < 21; m++) {
      clock.advance(1);
      tick(live);
    }
    const types = live.state.events.map((e) => e.type);
    expect(types).toContain('idle_comment');
    expect(types).toContain('stat_moment');
    expect(types).toContain('fatigue_alert');
    expect(live.state.events.find((e) => e.type === 'fatigue_alert')?.pointsAdversary).toBe(2);
  });

  it('aucune animation si un vrai événement arrive entre-temps', async () => {
    const { app, live, clock } = setup();
    for (let m = 0; m < 30; m++) {
      if (m % 5 === 0) await sendGithub(app, 'push', pushPayload('maaloum', 'nuitinfo26-g1-s1', ['chore: a']));
      clock.advance(1);
      tick(live);
    }
    expect(live.state.events.filter((e) => ['idle_comment', 'stat_moment', 'fatigue_alert', 'flashback'].includes(e.type))).toHaveLength(0);
  });

  it('publie le journal de l’heure et l’usure de la nuit après minuit', async () => {
    const { app, live, clock } = setup({ now: '2026-12-04T00:50:00Z' });
    tick(live);
    await sendGithub(app, 'push', pushPayload('maaloum', 'nuitinfo26-g1-s1', ['feat: a']));
    clock.set('2026-12-04T01:00:00Z');
    tick(live);
    await idle(live);
    expect(live.state.bulletins).toHaveLength(1);
    expect(live.state.events.find((e) => e.type === 'bulletin')?.title).toBe('Le point de 1h');
    expect(live.state.events.find((e) => e.type === 'night_wear')?.pointsAdversary).toBe(1);
  });

  it('siffle la fin et produit le résumé', async () => {
    const { app, live, clock } = setup({ now: '2026-12-04T06:59:00Z' });
    tick(live);
    clock.set('2026-12-04T07:02:00Z');
    tick(live);
    await idle(live);
    expect(live.state.events.some((e) => e.type === 'final_whistle')).toBe(true);
    const res = await request(app).get('/api/summary');
    expect(res.body.summary.text).toMatch(/LOCALHOST/);
  });
});

describe('Régie', () => {
  it('refuse sans jeton', async () => {
    const { app } = setup();
    expect((await request(app).get('/api/admin/command-center')).status).toBe(401);
    expect((await request(app).get('/api/admin/command-center').set('Authorization', 'Bearer faux')).status).toBe(401);
  });

  it('publie une annonce et masque un événement', async () => {
    const { app, live } = setup();
    const auth = { Authorization: `Bearer ${ADMIN}` };
    const res = await request(app).post('/api/admin/announcement').set(auth).send({ text: 'Pizza dans 10 minutes 🍕' });
    expect(res.status).toBe(200);
    expect((await request(app).get('/api/events')).body.events).toHaveLength(1);
    await request(app).post(`/api/admin/events/${res.body.id}/hide`).set(auth).expect(200);
    expect((await request(app).get('/api/events')).body.events).toHaveLength(0);
    await request(app).post(`/api/admin/events/${res.body.id}/unhide`).set(auth).expect(200);
    expect((await request(app).get('/api/events')).body.events).toHaveLength(1);
    expect(live.state.events[0].commentary).toBe('Pizza dans 10 minutes 🍕');
  });

  it('fournit le centre de commande', async () => {
    const { app } = setup();
    await sendGithub(app, 'pull_request', merged(11));
    const res = await request(app).get('/api/admin/command-center').set('Authorization', `Bearer ${ADMIN}`);
    expect(res.status).toBe(200);
    expect(res.body.groups.map((g: { id: string }) => g.id)).toEqual(['G1', 'G2', 'G3']);
    expect(res.body.groups[1].lastActivityAt).toBeTruthy();
    expect(res.body.services.database.kind).toBe('memory');
  });

  it('simule des événements hors production', async () => {
    const { app, live } = setup();
    const res = await request(app).post('/api/admin/simulate').set('Authorization', `Bearer ${ADMIN}`).send({ count: 20 });
    expect(res.status).toBe(200);
    expect(live.state.events.length).toBeGreaterThan(10);
  });

  it('refuse la simulation en production', async () => {
    const { app } = setup({ env: { NODE_ENV: 'production' } });
    const res = await request(app).post('/api/admin/simulate').set('Authorization', `Bearer ${ADMIN}`).send({ count: 2 });
    expect(res.status).toBe(403);
  });
});

describe('santé', () => {
  it('GET /healthz renvoie ok', async () => {
    const { app } = setup();
    const res = await request(app).get('/healthz');
    expect(res.status).toBe(200);
    expect(res.text).toBe('ok');
  });
});
