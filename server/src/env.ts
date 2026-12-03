import { z } from 'zod';

/** Une chaîne vide dans .env compte comme « non renseignée ». */
const optionalString = z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), z.string().optional());
const bool = (def: boolean) =>
  z.preprocess((v) => {
    if (v === undefined || v === '') return def;
    if (typeof v === 'boolean') return v;
    return ['1', 'true', 'yes', 'oui', 'on'].includes(String(v).toLowerCase());
  }, z.boolean());
const isoDate = (def: string) =>
  z.preprocess((v) => (v === undefined || v === '' ? def : v), z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'Date ISO 8601 invalide'));

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  PUBLIC_BASE_URL: optionalString,
  ADMIN_TOKEN: optionalString,
  IP_HASH_SALT: optionalString,
  ALLOW_SIMULATE: bool(false),
  /** Accélère l'horloge des temps morts pour les démos (ex. 10 = 10x plus vite). Ignoré en production sauf ALLOW_SIMULATE. */
  TIME_SCALE: z.coerce.number().positive().default(1),

  NIGHT_START: isoDate('2026-12-03T15:39:00+00:00'),
  NIGHT_END: isoDate('2026-12-04T07:01:00+00:00'),
  DISPLAY_TZ: z.string().default('Africa/Nouakchott'),

  DATABASE_URL: optionalString,
  /** Connexion directe (sans le pooler de Neon), utilisée pour les migrations. */
  DATABASE_URL_UNPOOLED: optionalString,

  GITHUB_WEBHOOK_SECRET: optionalString,
  GITHUB_TOKEN: optionalString,
  GITHUB_POLLING: bool(false),
  GITHUB_ORG: z.string().default('localhost-nuitinfo26'),

  TELEGRAM_BOT_TOKEN: optionalString,
  TELEGRAM_WEBHOOK_SECRET: optionalString,
  TELEGRAM_ALLOWED_USER_IDS: z.string().default(''),

  AI_PROVIDER: z.enum(['gemini', 'groq', 'none']).default('gemini'),
  AI_FALLBACK_PROVIDER: z.enum(['gemini', 'groq', 'none']).default('groq'),
  AI_MODEL_TEXT: optionalString,
  AI_MODEL_VISION: optionalString,
  GROQ_MODEL_TEXT: optionalString,
  GROQ_MODEL_VISION: optionalString,
  AI_MAX_REQUESTS_PER_MINUTE: z.coerce.number().int().positive().default(10),
  GEMINI_API_KEY: optionalString,
  GROQ_API_KEY: optionalString,

  DISCORD_WEBHOOK_URL: optionalString,
  /** Commandes Discord (/score, /energie, /encourager, /direct) : application du portail développeur Discord. */
  DISCORD_APP_ID: optionalString,
  DISCORD_PUBLIC_KEY: optionalString,
  /** Seulement pour enregistrer les commandes (npm run discord:register). */
  DISCORD_BOT_TOKEN: optionalString,
});

export type RawEnv = z.infer<typeof schema>;

export interface Config extends RawEnv {
  nightStart: Date;
  nightEnd: Date;
  telegramAllowedIds: Set<number>;
  simulateAllowed: boolean;
  timeScale: number;
}

export function loadConfig(source: Record<string, string | undefined> = process.env): Config {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Variables d'environnement invalides :\n${details}`);
  }
  const env = parsed.data;
  const nightStart = new Date(env.NIGHT_START);
  const nightEnd = new Date(env.NIGHT_END);
  if (nightEnd <= nightStart) throw new Error('NIGHT_END doit être après NIGHT_START');
  const simulateAllowed = env.NODE_ENV !== 'production' || env.ALLOW_SIMULATE;
  return {
    ...env,
    nightStart,
    nightEnd,
    telegramAllowedIds: new Set(
      env.TELEGRAM_ALLOWED_USER_IDS.split(',')
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0),
    ),
    simulateAllowed,
    timeScale: simulateAllowed ? env.TIME_SCALE : 1,
  };
}
