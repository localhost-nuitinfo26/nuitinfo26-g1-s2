import 'dotenv/config';
import { loadConfig } from './env.js';
import { logger } from './lib/logger.js';
import { createPool } from './db/pool.js';
import { migrate } from './db/migrate.js';
import { MemoryPersistence, PgPersistence, type Persistence } from './db/persistence.js';
import { Live } from './live.js';
import { createApp } from './app.js';
import { wireLive } from './wire.js';
import { startScheduler } from './jobs/scheduler.js';
import { startKeepAlive } from './jobs/keepAlive.js';
import { startGithubPolling, syncObjectives } from './integrations/githubApi.js';

async function main() {
  const config = loadConfig();
  let persistence: Persistence;
  if (config.DATABASE_URL) {
    // Migrations par la connexion directe (recommandé par Neon), puis le pooler pour l'application.
    const migrationPool = createPool(config.DATABASE_URL_UNPOOLED ?? config.DATABASE_URL, 1);
    const applied = await migrate(migrationPool).finally(() => migrationPool.end());
    logger.info({ applied: applied.length }, 'Base PostgreSQL prête');
    persistence = new PgPersistence(createPool(config.DATABASE_URL));
  } else {
    if (config.NODE_ENV === 'production') logger.warn('DATABASE_URL absent : tout est gardé en mémoire et sera perdu au redémarrage !');
    persistence = new MemoryPersistence();
  }

  const live = wireLive(new Live({ config, persistence }));
  await live.init();
  live.sse.start();

  const warnings: string[] = [];
  if (!config.ADMIN_TOKEN) warnings.push('ADMIN_TOKEN absent : la Régie est désactivée');
  if (!config.GITHUB_WEBHOOK_SECRET) warnings.push('GITHUB_WEBHOOK_SECRET absent : le webhook GitHub refusera tout');
  if (!config.IP_HASH_SALT) warnings.push('IP_HASH_SALT absent : un sel aléatoire est utilisé (les limites par visiteur repartent à zéro au redémarrage)');
  if (!live.narrator.available) warnings.push('IA non configurée (clés ou noms de modèles manquants) : textes de secours uniquement');
  for (const w of warnings) logger.warn(w);

  const app = createApp(live);
  const server = app.listen(config.PORT, () => {
    logger.info({ port: config.PORT, db: persistence.kind, night: live.nightInfo() }, 'La Nuit en Direct est en ligne');
  });

  const scheduler = startScheduler(live);
  void syncObjectives(live);
  const polling = startGithubPolling(live);
  const keepAlive = startKeepAlive(live);

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Arrêt en cours…');
    scheduler.stop();
    polling.stop();
    keepAlive.stop();
    live.sse.stop();
    server.close();
    await persistence.flush();
    process.exit(0);
  };
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}

main().catch((err) => {
  logger.fatal({ err: (err as Error).message }, 'Démarrage impossible');
  process.exit(1);
});
