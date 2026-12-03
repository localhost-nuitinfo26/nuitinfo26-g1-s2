/**
 * Simulateur d'une nuit réaliste, via les VRAIS webhooks signés (et la route de démo pour les photos).
 *
 *   npm run simulate -- --count 40 --speed 4
 *
 * Options :
 *   --url <http://localhost:3000>  serveur cible (défaut : PUBLIC_BASE_URL ou http://localhost:PORT)
 *   --count <40>                  nombre d'événements GitHub
 *   --speed <1>                   accélération (intervalle de base 8 s / speed)
 *   --objectives <6>              objectifs ouverts au départ (issues « objectif »)
 *   --photos <3>                  photos de démo (server/scripts/fixtures), nécessite ADMIN_TOKEN
 *   --silence <0>                 secondes de silence insérées 2 fois pendant la simulation
 *                                 (avec TIME_SCALE=20 côté serveur, 65 s ≈ 22 min de nuit : temps morts + Alerte Fatigue)
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { Teams } from '../src/domain/teams.js';
import { signGithub } from '../src/webhooks/signature.js';
import { fakeGithubDelivery, fakeObjectiveOpened, SIM_OBJECTIVES, type FakeDelivery } from '../src/simulation.js';

const args = process.argv.slice(2);
const opt = (name: string, def: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const url = opt('url', process.env.PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '');
const count = Number(opt('count', '40'));
const speed = Math.max(0.1, Number(opt('speed', '1')));
const objectives = Number(opt('objectives', '6'));
const photos = Number(opt('photos', '3'));
const silence = Number(opt('silence', '0'));
const secret = process.env.GITHUB_WEBHOOK_SECRET;
const admin = process.env.ADMIN_TOKEN;
if (!secret) {
  console.error('GITHUB_WEBHOOK_SECRET manquant (dans .env) : impossible de signer les webhooks.');
  process.exit(1);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const teams = Teams.load();

async function send(d: FakeDelivery) {
  const body = JSON.stringify(d.payload);
  const res = await fetch(`${url}/webhooks/github`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-GitHub-Event': d.event,
      'X-GitHub-Delivery': d.delivery,
      'X-Hub-Signature-256': signGithub(secret!, body),
    },
    body,
  });
  const json = (await res.json().catch(() => ({}))) as { status?: string };
  console.log(`${res.status} ${d.event.padEnd(18)} ${json.status ?? ''}`);
}

async function sendPhoto(file: string, caption: string) {
  if (!admin) return console.log('ADMIN_TOKEN manquant : photos ignorées');
  const res = await fetch(`${url}/api/admin/simulate-photo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${admin}` },
    body: JSON.stringify({ imageBase64: readFileSync(file).toString('base64'), caption }),
  });
  console.log(`${res.status} photo              ${path.basename(file)}`);
}

async function main() {
  console.log(`Simulation vers ${url} : ${count} événements, vitesse x${speed}`);
  const health = await fetch(`${url}/healthz`).catch(() => null);
  if (!health?.ok) {
    console.error('Serveur injoignable. Lancez-le d’abord (npm run dev).');
    process.exit(1);
  }

  // 1. Les objectifs de la nuit
  const open: FakeDelivery[] = [];
  for (let i = 0; i < objectives; i++) {
    const d = fakeObjectiveOpened(teams, Math.random, SIM_OBJECTIVES[i % SIM_OBJECTIVES.length]);
    open.push(d);
    await send(d);
  }

  const fixturesDir = fileURLToPath(new URL('./fixtures/', import.meta.url));
  const fixtures = readdirSync(fixturesDir).filter((f) => /\.(svg|png|jpe?g|webp)$/i.test(f));
  const captions = ['Pause café stratégique ☕', 'Concentration maximale', 'Le tableau blanc a tout vu'];
  const photoAt = new Set(Array.from({ length: Math.min(photos, fixtures.length) }, (_, i) => Math.floor(((i + 1) * count) / (photos + 1))));
  const silenceAt = silence > 0 ? new Set([Math.floor(count / 3), Math.floor((2 * count) / 3)]) : new Set<number>();

  for (let i = 0; i < count; i++) {
    let d: FakeDelivery;
    // Fermer un objectif réellement ouvert, de temps en temps
    if (open.length && Math.random() < 0.1) {
      const o = open.shift()!;
      const issue = (o.payload as { issue: Record<string, unknown> }).issue;
      d = { ...o, delivery: crypto.randomUUID(), payload: { ...o.payload, action: 'closed', issue: { ...issue, state: 'closed', closed_at: new Date().toISOString() } } };
    } else {
      d = fakeGithubDelivery(teams, Math.random);
      if (d.event === 'issues') d = fakeGithubDelivery(teams, Math.random, 'push');
    }
    await send(d);
    if (photoAt.has(i)) {
      const k = [...photoAt].indexOf(i);
      await sendPhoto(path.join(fixturesDir, fixtures[k % fixtures.length]), captions[k % captions.length]);
    }
    if (silenceAt.has(i)) {
      console.log(`… silence de ${silence} s (temps morts)`);
      await sleep(silence * 1000);
    }
    await sleep((4000 + Math.random() * 8000) / speed);
  }
  console.log('Simulation terminée.');
}

void main();
