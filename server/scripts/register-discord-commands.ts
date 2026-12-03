/**
 * Enregistre les commandes Discord /score, /energie, /encourager et /direct : npm run discord:register
 * Nécessite DISCORD_APP_ID et DISCORD_BOT_TOKEN dans .env.
 * Option : DISCORD_GUILD_ID pour les enregistrer sur un seul serveur (visibles immédiatement).
 */
import { DISCORD_COMMANDS } from '../src/webhooks/discord.js';

const appId = process.env.DISCORD_APP_ID;
const token = process.env.DISCORD_BOT_TOKEN;
const guild = process.env.DISCORD_GUILD_ID;
const base = process.env.PUBLIC_BASE_URL?.replace(/\/$/, '');

if (!appId || !token) {
  console.error('DISCORD_APP_ID et DISCORD_BOT_TOKEN sont obligatoires.');
  process.exit(1);
}

const url = guild
  ? `https://discord.com/api/v10/applications/${appId}/guilds/${guild}/commands`
  : `https://discord.com/api/v10/applications/${appId}/commands`;

const res = await fetch(url, {
  method: 'PUT',
  headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
  body: JSON.stringify(DISCORD_COMMANDS),
});

if (!res.ok) {
  console.error(`❌ Discord a répondu ${res.status} : ${await res.text()}`);
  process.exit(1);
}
const saved = (await res.json()) as { name: string }[];
console.log(`✅ ${saved.length} commandes enregistrées : ${saved.map((c) => `/${c.name}`).join(', ')}${guild ? ' (sur ce serveur)' : ' (globales, visibles en quelques minutes)'}`);
if (base) console.log(`➡️  Dans le portail Discord, « Interactions Endpoint URL » = ${base}/webhooks/discord`);
console.log(`➡️  Lien pour ajouter l'application à votre serveur : https://discord.com/oauth2/authorize?client_id=${appId}&scope=applications.commands`);
