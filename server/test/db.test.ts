import { afterAll, describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { createPool } from '../src/db/pool.js';
import { migrate } from '../src/db/migrate.js';
import { PgPersistence } from '../src/db/persistence.js';
import { Live } from '../src/live.js';
import { Narrator } from '../src/ai/narrator.js';
import { Discord } from '../src/integrations/discord.js';
import { loadConfig } from '../src/env.js';
import { ingestGithub } from '../src/domain/githubIngest.js';
import { receivePhoto } from '../src/community/photos.js';
import { openPrediction, votePrediction } from '../src/community/predictions.js';
import { wireLive } from '../src/wire.js';
import { TEAMS, pushPayload } from './helpers.js';

/**
 * Test de persistance réelle : lancé seulement si TEST_DATABASE_URL est défini
 * (ex. docker run -e POSTGRES_PASSWORD=test -p 55432:5432 postgres:16-alpine).
 * La base de test est vidée au début.
 */
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('PostgreSQL : écriture puis rechargement après redémarrage', () => {
  const pool = createPool(url ?? 'postgres://localhost/none');
  afterAll(() => pool.end());

  const makeLive = () =>
    wireLive(
      new Live({
        config: loadConfig({ NODE_ENV: 'test', AI_PROVIDER: 'none', AI_FALLBACK_PROVIDER: 'none', IP_HASH_SALT: 's' }),
        persistence: new PgPersistence(pool),
        teams: TEAMS,
        narrator: new Narrator(100, []),
        discord: new Discord(undefined, undefined),
        clock: () => new Date('2026-12-03T20:00:00Z'),
      }),
    );

  it('retrouve tout l’état au redémarrage', async () => {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    expect(await migrate(pool)).toEqual(['001_init.sql']);
    expect(await migrate(pool)).toEqual([]);

    const a = makeLive();
    await a.init();
    ingestGithub(a, 'push', pushPayload('maaloum', 'nuitinfo26-g1-s1', ['feat: a']));
    ingestGithub(a, 'issues', { action: 'opened', issue: { number: 1, title: 'API en ligne', state: 'open', labels: [{ name: 'objectif' }] }, repository: { name: 'nuitinfo26-g2-s3' } });
    const p = openPrediction(a, { templateId: 'objectives_2h' });
    if ('error' in p) throw new Error(p.error);
    votePrediction(a, p.id, '1 ou 2', 'votant');
    const png = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#123456' } }).png().toBuffer();
    await receivePhoto(a, { buffer: png, senderCaption: 'test', autoPublish: true });
    await a.queue.idle();
    a.addEnergy(7, 'public');
    await a.persistence.flush();
    expect(a.persistence.status().ok).toBe(true);

    const b = makeLive();
    await b.init();
    expect(b.state.events.map((e) => e.type)).toEqual(a.state.events.map((e) => e.type));
    expect(b.score()).toEqual(a.score());
    expect(b.mission()).toMatchObject({ done: 0, total: 1 });
    expect(b.state.energy).toBe(a.state.energy);
    expect(b.state.predictions.get(p.id)?.votes).toEqual({ '1 ou 2': 1 });
    const photo = [...b.state.photos.values()][0];
    expect(photo.status).toBe('published');
    expect(photo.data?.length).toBeGreaterThan(10);
    // Les identifiants repartent après le maximum chargé.
    expect(b.state.nextId('event')).toBe(a.state.events.length + 1);
  });
});
