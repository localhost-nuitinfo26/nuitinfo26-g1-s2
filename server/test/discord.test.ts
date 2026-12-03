import { generateKeyPairSync, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { makeLive } from './helpers.js';

const { publicKey, privateKey } = generateKeyPairSync('ed25519');
// Clé publique brute (32 octets) en hexadécimal, comme dans le portail Discord.
const PUBLIC_HEX = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');

function setup() {
  const t = makeLive({ env: { DISCORD_PUBLIC_KEY: PUBLIC_HEX, PUBLIC_BASE_URL: 'https://direct.example' } });
  return { ...t, app: createApp(t.live, { webDir: '/nowhere' }) };
}

function sendDiscord(app: ReturnType<typeof createApp>, payload: unknown, opts: { badSignature?: boolean; timestamp?: number } = {}) {
  const body = JSON.stringify(payload);
  const ts = String(opts.timestamp ?? Math.floor(Date.now() / 1000));
  let signature = sign(null, Buffer.from(ts + body), privateKey).toString('hex');
  if (opts.badSignature) signature = signature.replace(/^./, (c) => (c === 'a' ? 'b' : 'a'));
  return request(app)
    .post('/webhooks/discord')
    .set('Content-Type', 'application/json')
    .set('X-Signature-Ed25519', signature)
    .set('X-Signature-Timestamp', ts)
    .send(body);
}

const command = (name: string, userId = 'u1', options?: unknown[]) => ({ type: 2, member: { user: { id: userId } }, data: { name, ...(options ? { options } : {}) } });

describe('commandes Discord', () => {
  it('répond au PING de vérification et refuse une signature invalide ou trop ancienne', async () => {
    const { app } = setup();
    expect((await sendDiscord(app, { type: 1 })).body).toEqual({ type: 1 });
    expect((await sendDiscord(app, { type: 1 }, { badSignature: true })).status).toBe(401);
    expect((await sendDiscord(app, { type: 1 }, { timestamp: Math.floor(Date.now() / 1000) - 3600 })).status).toBe(401);
    expect((await request(app).post('/webhooks/discord').send({ type: 1 })).status).toBe(401);
  });

  it('est désactivé sans DISCORD_PUBLIC_KEY', async () => {
    const t = makeLive();
    const app = createApp(t.live, { webDir: '/nowhere' });
    expect((await sendDiscord(app, { type: 1 })).status).toBe(401);
  });

  it('/score donne le score, la mission et le lien', async () => {
    const { app } = setup();
    const res = await sendDiscord(app, command('score'));
    expect(res.body.type).toBe(4);
    expect(res.body.data.content).toContain('LOCALHOST 0 – 0');
    expect(res.body.data.content).toContain('https://direct.example');
  });

  it('/energie remplit la jauge, une fois par compte Discord et par période', async () => {
    const { app, live } = setup();
    const before = live.state.energy;
    const first = await sendDiscord(app, command('energie', 'u1'));
    expect(first.body.data.content).toContain('Énergie envoyée');
    expect(live.state.energy).toBeGreaterThan(before);
    const again = await sendDiscord(app, command('energie', 'u1'));
    expect(again.body.data.flags).toBe(64); // réponse visible seulement par l'auteur
    expect(again.body.data.content).toContain('Doucement');
    expect((await sendDiscord(app, command('energie', 'u2'))).body.data.content).toContain('Énergie envoyée');
  });

  it('/encourager n’accepte que les messages prédéfinis et les affiche dans le direct', async () => {
    const { app, live } = setup();
    const ok = await sendDiscord(app, command('encourager', 'u1', [{ name: 'message', type: 3, value: 'cafe' }]));
    expect(ok.body.data.content).toContain('Pause café méritée');
    expect(live.state.encouragements.get('cafe')?.count).toBe(1);
    const bad = await sendDiscord(app, command('encourager', 'u2', [{ name: 'message', type: 3, value: 'texte libre' }]));
    expect(bad.body.data.flags).toBe(64);
    expect(live.state.encouragements.size).toBe(1);
  });
});

describe('spectateurs', () => {
  it('l’aperçu indique le nombre de spectateurs connectés', async () => {
    const { app } = setup();
    const res = await request(app).get('/api/overview');
    expect(res.body.viewers).toEqual({ count: 0, peak: 0 });
  });
});
