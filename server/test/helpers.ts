import { loadConfig } from '../src/env.js';
import { MemoryPersistence } from '../src/db/persistence.js';
import { Live } from '../src/live.js';
import { Teams } from '../src/domain/teams.js';
import { Narrator } from '../src/ai/narrator.js';
import type { AiProvider } from '../src/ai/provider.js';
import { Discord } from '../src/integrations/discord.js';
import { wireLive } from '../src/wire.js';

export const SECRET = 'test-secret';
export const ADMIN = 'admin-token';
export const NIGHT_START = '2026-12-03T15:39:00+00:00';
export const NIGHT_END = '2026-12-04T07:01:00+00:00';

export const TEAMS = Teams.fromObject({
  teams: [
    { id: 'G1', name: 'G1', color: '#F5C542', repos: ['nuitinfo26-g1-s1'], members: [{ display: 'Maaloum', github: 'maaloum' }, { display: 'Mariem', github: 'TODO' }] },
    { id: 'G2', name: 'G2', color: '#4FD1C5', repos: ['nuitinfo26-g2-s3'], members: [{ display: 'Khadija', github: 'khadija' }] },
    { id: 'G3', name: 'G3', color: '#F56565', repos: ['nuitinfo26-g3-s5'], members: [{ display: 'Abderrahmane', github: 'Abderahman2002' }] },
    { id: 'REGIE', name: 'Régie', color: '#A0AEC0', scored: false, repos: ['nuitinfo26-making-of'], members: [{ display: 'Teyeb', github: 'Teyeb911' }] },
  ],
});

export class FakeProvider implements AiProvider {
  readonly name = 'gemini' as const;
  configured = true;
  calls = 0;
  constructor(public reply: string | (() => string | Promise<string>) = 'LOCALHOST avance avec panache ! 🚀') {}
  async generateText() {
    this.calls++;
    return typeof this.reply === 'function' ? this.reply() : this.reply;
  }
  async describeImage() {
    this.calls++;
    return typeof this.reply === 'function' ? this.reply() : this.reply;
  }
}

export interface TestClock {
  now: Date;
  set(iso: string): void;
  advance(min: number): void;
}

export function makeLive(opts: { now?: string; provider?: AiProvider | null; env?: Record<string, string> } = {}) {
  const config = loadConfig({
    NODE_ENV: 'test',
    GITHUB_WEBHOOK_SECRET: SECRET,
    ADMIN_TOKEN: ADMIN,
    IP_HASH_SALT: 'salt',
    NIGHT_START,
    NIGHT_END,
    AI_PROVIDER: 'none',
    AI_FALLBACK_PROVIDER: 'none',
    ...opts.env,
  });
  const clock: TestClock = {
    now: new Date(opts.now ?? '2026-12-03T20:00:00Z'),
    set(iso: string) {
      this.now = new Date(iso);
    },
    advance(min: number) {
      this.now = new Date(this.now.getTime() + min * 60_000);
    },
  };
  const narrator = new Narrator(1000, opts.provider ? [opts.provider] : [], async () => undefined);
  const live = wireLive(
    new Live({
      config,
      persistence: new MemoryPersistence(),
      teams: TEAMS,
      narrator,
      discord: new Discord(undefined, undefined),
      clock: () => clock.now,
      random: () => 0.5,
    }),
  );
  return { live, clock };
}

export function pushPayload(login: string, repo: string, messages: string[], sha = Math.random().toString(36).slice(2)) {
  return {
    ref: 'refs/heads/main',
    after: sha,
    commits: messages.map((m, i) => ({ id: `${sha}${i}`, message: m, author: { name: login, email: `${login}@mail.test`, username: login } })),
    pusher: { name: login, email: `${login}@mail.test` },
    repository: { name: repo },
    sender: { login },
  };
}
