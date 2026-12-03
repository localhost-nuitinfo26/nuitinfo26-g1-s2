import { existsSync } from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import type { Live } from './live.js';
import { logger } from './lib/logger.js';
import { WEB_DIST_DIR } from './paths.js';
import { githubWebhookRouter } from './webhooks/github.js';
import { telegramWebhookRouter } from './webhooks/telegram.js';
import { discordWebhookRouter } from './webhooks/discord.js';
import { publicRouter } from './routes/public.js';
import { adminRouter } from './routes/admin.js';

const SPA_ROUTES = ['/', '/tv', '/resume', '/regie'];

export function createApp(live: Live, opts: { webDir?: string } = {}) {
  const app = express();
  app.disable('x-powered-by');
  // Render (et la plupart des hébergeurs) placent un proxy devant l'application.
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'"],
          workerSrc: ["'self'", 'blob:'],
          mediaSrc: ["'self'", 'data:'],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.get('/healthz', (_req, res) => {
    res.type('text/plain').send('ok');
  });

  app.use('/webhooks/github', githubWebhookRouter(live));
  app.use('/webhooks/telegram', telegramWebhookRouter(live));
  app.use('/webhooks/discord', discordWebhookRouter(live));
  app.use('/api/admin', adminRouter(live));
  app.use('/api', publicRouter(live));
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Route inconnue' });
  });

  const webDir = opts.webDir ?? WEB_DIST_DIR;
  if (existsSync(path.join(webDir, 'index.html'))) {
    app.use(express.static(webDir, { index: false, maxAge: '1h', setHeaders: (res, file) => file.includes(`${path.sep}assets${path.sep}`) && res.setHeader('Cache-Control', 'public, max-age=31536000, immutable') }));
    app.get(SPA_ROUTES, (_req, res) => {
      res.set('Cache-Control', 'no-cache').sendFile(path.join(webDir, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.type('text/plain').send('La Nuit en Direct : le front n’est pas compilé (npm run build) ou utilisez npm run dev:web.');
    });
  }

  // Gestion d'erreur finale : jamais de pile ni de payload renvoyé au client.
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    const status = err.status ?? 500;
    if (status >= 500) logger.error({ err: err.message }, 'Erreur serveur');
    res.status(status).json({ error: status >= 500 ? 'Erreur interne' : 'Requête invalide' });
  });

  return app;
}
