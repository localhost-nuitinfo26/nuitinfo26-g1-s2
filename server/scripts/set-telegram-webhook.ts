/**
 * Enregistre le webhook du bot Telegram : npm run telegram:set-webhook
 * Nécessite TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET et PUBLIC_BASE_URL dans .env.
 */
import { TelegramApi } from '../src/integrations/telegramApi.js';

const token = process.env.TELEGRAM_BOT_TOKEN;
const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, '');
const secret = process.env.TELEGRAM_WEBHOOK_SECRET;

if (!token || !base) {
  console.error('TELEGRAM_BOT_TOKEN et PUBLIC_BASE_URL sont obligatoires.');
  process.exit(1);
}
if (!secret) console.warn('⚠️  TELEGRAM_WEBHOOK_SECRET absent : le webhook ne sera pas protégé.');

const api = new TelegramApi(token);
const url = `${base}/webhooks/telegram`;
api
  .setWebhook(url, secret)
  .then(() => {
    console.log(`✅ Webhook Telegram enregistré : ${url}`);
    console.log('Demandez à Mariem et à la personne de secours d’envoyer /id au bot, puis remplissez TELEGRAM_ALLOWED_USER_IDS.');
  })
  .catch((err: Error) => {
    console.error(`❌ ${err.message}`);
    process.exit(1);
  });
