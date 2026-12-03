import { pino } from 'pino';

export const logger = pino({
  level: process.env.LOG_LEVEL ?? (process.env.NODE_ENV === 'test' ? 'silent' : 'info'),
  // Ne jamais journaliser de secrets ni de payloads bruts.
  redact: ['req.headers.authorization', '*.token', '*.apiKey', '*.secret'],
});
