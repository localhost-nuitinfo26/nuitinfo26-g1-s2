/**
 * Vide toutes les données de la nuit (événements, photos, votes, réglages…) en gardant les tables :
 * npm run db:reset -- --oui
 * À lancer avant le coup d'envoi pour effacer les tests, puis redémarrer le service (Render : Manual Deploy > Restart).
 */
import pg from 'pg';

const TABLES = [
  'prediction_votes',
  'predictions',
  'reactions',
  'final_votes',
  'encouragements',
  'bulletins',
  'energy_log',
  'objectives',
  'events',
  'photos',
  'story_state',
  'settings',
];

const url = process.env.DATABASE_URL_UNPOOLED ?? process.env.DATABASE_URL;
if (!url) {
  console.error('DATABASE_URL est vide : rien à vider.');
  process.exit(1);
}
if (!process.argv.includes('--oui')) {
  console.error('Ceci efface TOUTES les données de la nuit. Relancez avec : npm run db:reset -- --oui');
  process.exit(1);
}

const client = new pg.Client({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? undefined : { rejectUnauthorized: /\.neon\.tech/.test(url) } });
await client.connect();
const before = await client.query<{ n: number }>('SELECT count(*)::int AS n FROM events');
await client.query(`TRUNCATE ${TABLES.join(', ')} RESTART IDENTITY CASCADE`);
console.log(`✅ Base vidée (${before.rows[0].n} événements effacés). Les tables sont conservées.`);
console.log('➡️  Redémarrez le service (Render : Manual Deploy > Restart service) pour repartir de zéro.');
await client.end();
