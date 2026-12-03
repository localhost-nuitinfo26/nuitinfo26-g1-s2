import { createPublicKey, verify, type KeyObject } from 'node:crypto';
import { Router, raw } from 'express';
import type { Live } from '../live.js';
import { logger } from '../lib/logger.js';
import { ENCOURAGEMENT_PRESETS } from '../community/encouragements.js';

/**
 * Commandes Discord (« Interactions » HTTP, sans bot connecté en permanence) :
 * /score, /energie, /encourager, /direct. Discord signe chaque requête en Ed25519.
 */

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
const EPHEMERAL = 64;
/** Une requête signée plus vieille que ça est refusée (rejeu). */
const MAX_AGE_S = 5 * 60;

export function discordPublicKey(hex: string | undefined): KeyObject | null {
  if (!hex || !/^[0-9a-f]{64}$/i.test(hex)) return null;
  return createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(hex, 'hex')]), format: 'der', type: 'spki' });
}

export function verifyDiscordSignature(
  key: KeyObject | null,
  body: Buffer | undefined,
  signature: string | undefined,
  timestamp: string | undefined,
  nowMs = Date.now(),
): boolean {
  if (!key || !body || !signature || !timestamp || !/^[0-9a-f]{128}$/i.test(signature) || !/^\d+$/.test(timestamp)) return false;
  if (Math.abs(nowMs / 1000 - Number(timestamp)) > MAX_AGE_S) return false;
  try {
    return verify(null, Buffer.concat([Buffer.from(timestamp), body]), key, Buffer.from(signature, 'hex'));
  } catch {
    return false;
  }
}

/** Définition des commandes, enregistrées par `npm run discord:register`. */
export const DISCORD_COMMANDS = [
  { name: 'score', description: 'Le score en direct : LOCALHOST contre la Fatigue et les Bugs', type: 1 },
  { name: 'energie', description: "Envoyer de l'énergie à l'équipe LOCALHOST", type: 1 },
  {
    name: 'encourager',
    description: "Envoyer un encouragement qui s'affiche dans le direct",
    type: 1,
    options: [
      {
        type: 3,
        name: 'message',
        description: 'Votre encouragement',
        required: true,
        choices: ENCOURAGEMENT_PRESETS.map((p) => ({ name: p.text, value: p.id })),
      },
    ],
  },
  { name: 'direct', description: 'Le lien du direct de la nuit', type: 1 },
];

export interface DiscordReply {
  type: 4;
  data: { content: string; flags?: number; allowed_mentions: { parse: [] } };
}

const reply = (content: string, ephemeral = false): DiscordReply => ({
  type: 4,
  data: { content, ...(ephemeral ? { flags: EPHEMERAL } : {}), allowed_mentions: { parse: [] } },
});

/** Répond à une commande. Exportée pour les tests. */
export function handleDiscordCommand(live: Live, interaction: Record<string, any>): DiscordReply {
  const userId: string | null = interaction.member?.user?.id ?? interaction.user?.id ?? null;
  // Même limite que sur le site, mais par compte Discord.
  const voter = `discord:${userId ?? 'inconnu'}`;
  const link = live.config.PUBLIC_BASE_URL ? `\n👉 ${live.config.PUBLIC_BASE_URL}` : '';
  const name = String(interaction.data?.name ?? '');

  switch (name) {
    case 'score': {
      const s = live.score();
      const m = live.mission();
      const state = live.nightInfo().state;
      const head = state === 'before' ? '⏳ Avant-match' : state === 'ended' ? '🏁 Score final' : '🔴 En direct';
      return reply(
        `${head} : **LOCALHOST ${s.team} – ${s.adversary} la Fatigue et les Bugs**\n🎯 Mission : ${m.done}/${m.total} objectif${m.total > 1 ? 's' : ''} · ⚡ Énergie : ${live.state.energy} %${link}`,
      );
    }
    case 'energie': {
      if (live.nightInfo().state === 'ended') return reply('🏁 Le match est terminé, merci pour votre énergie !', true);
      const r = live.community.giveEnergy(voter);
      if (!r.ok) return reply(`⏳ Doucement ! Vous pourrez renvoyer de l'énergie dans ${Math.ceil(r.retryAfterMs / 1000)} s.`, true);
      live.sse.broadcast('encouragement', { id: 'energie', text: "⚡ De l'énergie arrive de Discord !", count: live.energyClicks(), at: live.now().toISOString(), via: 'discord' });
      return reply(`⚡ Énergie envoyée à LOCALHOST ! La jauge est à **${r.value} %**.`);
    }
    case 'encourager': {
      const option = (interaction.data?.options ?? []).find((o: { name: string }) => o.name === 'message');
      const presetId = String(option?.value ?? '');
      const preset = ENCOURAGEMENT_PRESETS.find((p) => p.id === presetId);
      const r = live.community.encourage(voter, presetId, 'discord');
      if (!r.ok) return reply(r.status === 429 ? '⏳ Un encouragement toutes les 15 secondes, merci !' : 'Encouragement inconnu.', true);
      return reply(`📣 « ${preset?.text} » s'affiche maintenant dans le direct !`);
    }
    case 'direct':
      return reply(`🌙 Suivez la nuit de LOCALHOST en direct : score, commentaires, photos, pronostics.${link || '\n(lien bientôt disponible)'}`);
    default:
      return reply('Commande inconnue.', true);
  }
}

export function discordWebhookRouter(live: Live) {
  const router = Router();
  const key = discordPublicKey(live.config.DISCORD_PUBLIC_KEY);
  if (live.config.DISCORD_PUBLIC_KEY && !key) logger.warn('DISCORD_PUBLIC_KEY invalide (64 caractères hexadécimaux attendus)');

  router.post('/', raw({ type: '*/*', limit: '100kb' }), (req, res) => {
    const body = Buffer.isBuffer(req.body) ? req.body : undefined;
    if (!verifyDiscordSignature(key, body, req.get('x-signature-ed25519'), req.get('x-signature-timestamp'))) {
      res.status(401).json({ error: 'Signature invalide' });
      return;
    }
    let interaction: Record<string, any>;
    try {
      interaction = JSON.parse(body!.toString('utf8'));
    } catch {
      res.status(400).json({ error: 'JSON invalide' });
      return;
    }
    if (interaction.type === 1) {
      res.json({ type: 1 }); // PING de vérification envoyé par Discord
      return;
    }
    if (interaction.type !== 2) {
      res.json(reply('Action non prise en charge.', true));
      return;
    }
    try {
      res.json(handleDiscordCommand(live, interaction));
    } catch (err) {
      logger.error({ err: (err as Error).message }, 'Commande Discord en échec');
      res.json(reply('Oups, le direct est momentanément indisponible.', true));
    }
  });
  return router;
}
