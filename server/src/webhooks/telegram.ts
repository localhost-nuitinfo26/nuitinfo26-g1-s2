import { Router, json } from 'express';
import type { Live } from '../live.js';
import { logger } from '../lib/logger.js';
import { placeholderPoster, publishPhoto, receivePhoto, rejectPhoto, sendPreview, VIDEO_MAX_BYTES } from '../community/photos.js';
import { createAnnouncement } from '../community/announcements.js';
import { LIMITS } from '../ai/prompts.js';
import { safeEqual } from './signature.js';

type Obj = Record<string, any>;

/**
 * Bot Telegram : photos de Mariem (+1 secours) avec validation d'un clic, commandes /id et /annonce.
 * Répond toujours 200 rapidement : le travail (téléchargement, IA) se fait en tâche de fond.
 */
export function telegramWebhookRouter(live: Live) {
  const router = Router();
  const seenUpdates = new Set<number>();
  /** Photographe qui doit répondre avec sa propre légende → photo concernée. */
  const awaitingCaption = new Map<number, number>();

  router.post('/', json({ limit: '1mb' }), (req, res) => {
    if (live.config.TELEGRAM_WEBHOOK_SECRET && !safeEqual(req.get('x-telegram-bot-api-secret-token'), live.config.TELEGRAM_WEBHOOK_SECRET)) {
      res.status(401).json({ error: 'Jeton invalide' });
      return;
    }
    const update = req.body as Obj;
    const updateId = Number(update?.update_id);
    res.status(200).json({ ok: true });
    if (!Number.isFinite(updateId) || seenUpdates.has(updateId)) return;
    seenUpdates.add(updateId);
    if (seenUpdates.size > 5000) seenUpdates.delete(seenUpdates.values().next().value!);
    live.setSetting('telegram_last_update_at', live.now().toISOString());

    void handleUpdate(update).catch((err) => logger.error({ err: (err as Error).message }, 'Telegram : mise à jour en échec'));
  });

  const allowed = (userId: number | undefined) => userId !== undefined && live.config.telegramAllowedIds.has(userId);

  async function handleUpdate(update: Obj) {
    if (update.callback_query) return handleCallback(update.callback_query);
    const msg = update.message;
    if (!msg) return;
    const chatId: number = msg.chat?.id;
    const userId: number | undefined = msg.from?.id;
    const text: string = (msg.text ?? '').trim();

    if (text.startsWith('/id')) {
      await live.telegram.sendMessage(chatId, `Votre identifiant Telegram : ${userId}`);
      return;
    }
    if (text.startsWith('/start') || text.startsWith('/aide')) {
      await live.telegram.sendMessage(
        chatId,
        allowed(userId)
          ? 'Bienvenue dans la régie photo de La Nuit en Direct 📸\nEnvoyez une photo ou une vidéo (20 Mo max) : je propose une légende, vous validez d’un clic.\n/annonce <texte> : publier une annonce.'
          : 'Bonjour ! Ce bot alimente « La Nuit en Direct » de LOCALHOST. Envoyez /id pour connaître votre identifiant.',
      );
      return;
    }
    if (!allowed(userId)) {
      if (msg.photo || text) await live.telegram.sendMessage(chatId, 'Merci ! Seule l’équipe photo de LOCALHOST peut publier ici. 🙏');
      return;
    }

    if (text.startsWith('/annonce')) {
      const body = text.replace(/^\/annonce(@\w+)?/, '').trim();
      if (!body) {
        await live.telegram.sendMessage(chatId, 'Usage : /annonce <texte>');
        return;
      }
      createAnnouncement(live, body.slice(0, 280), false, 'telegram');
      await live.telegram.sendMessage(chatId, '📣 Annonce publiée en direct.');
      return;
    }

    const video: Obj | null =
      msg.video ?? msg.video_note ?? msg.animation ?? (typeof msg.document?.mime_type === 'string' && msg.document.mime_type.startsWith('video/') ? msg.document : null);
    if (video?.file_id) {
      if (Number(video.file_size ?? 0) > VIDEO_MAX_BYTES) {
        await live.telegram.sendMessage(chatId, '🎬 Vidéo trop lourde : 20 Mo maximum. Coupez-la (30 s environ) ou envoyez une photo.');
        return;
      }
      await live.telegram.sendMessage(chatId, '🎬 Vidéo reçue, je prépare une légende…');
      const thumbId: string | undefined = video.thumbnail?.file_id ?? video.thumb?.file_id;
      const poster = thumbId ? await live.telegram.downloadFile(thumbId) : await placeholderPoster();
      await receivePhoto(live, {
        buffer: poster,
        senderCaption: msg.caption ?? null,
        telegram: { chatId, fileId: video.file_id },
        video: { fileId: video.file_id, mime: typeof video.mime_type === 'string' && video.mime_type.startsWith('video/') ? video.mime_type : 'video/mp4' },
      });
      return;
    }

    if (Array.isArray(msg.photo) && msg.photo.length) {
      // La plus grande taille est la dernière.
      const biggest = msg.photo[msg.photo.length - 1];
      await live.telegram.sendMessage(chatId, '📸 Photo reçue, je prépare une légende…');
      const buffer = await live.telegram.downloadFile(biggest.file_id);
      await receivePhoto(live, { buffer, senderCaption: msg.caption ?? null, telegram: { chatId, fileId: biggest.file_id } });
      return;
    }

    if (text && userId !== undefined && awaitingCaption.has(userId)) {
      const photoId = awaitingCaption.get(userId)!;
      awaitingCaption.delete(userId);
      const photo = live.state.photos.get(photoId);
      if (!photo || photo.status !== 'pending') return;
      photo.finalCaption = text.slice(0, LIMITS.caption);
      live.persistence.savePhoto(photo);
      await sendPreview(live, photo);
    }
  }

  async function handleCallback(cb: Obj) {
    const userId: number | undefined = cb.from?.id;
    const chatId: number | undefined = cb.message?.chat?.id;
    const messageId: number | undefined = cb.message?.message_id;
    if (!allowed(userId)) {
      await live.telegram.answerCallback(cb.id, 'Action réservée à l’équipe photo.');
      return;
    }
    const [action, rawId] = String(cb.data ?? '').split(':');
    const photoId = Number(rawId);
    const clearButtons = async () => {
      if (chatId && messageId) await live.telegram.removeButtons(chatId, messageId).catch(() => undefined);
    };
    if (action === 'pub') {
      const p = publishPhoto(live, photoId);
      await live.telegram.answerCallback(cb.id, p ? 'Publiée ✅' : 'Déjà traitée');
      await clearButtons();
      if (p && chatId) await live.telegram.sendMessage(chatId, '✅ Photo publiée dans le direct.');
    } else if (action === 'rej') {
      const p = rejectPhoto(live, photoId);
      await live.telegram.answerCallback(cb.id, p ? 'Annulée' : 'Déjà traitée');
      await clearButtons();
    } else if (action === 'cap') {
      awaitingCaption.set(userId!, photoId);
      await live.telegram.answerCallback(cb.id);
      await clearButtons();
      if (chatId) await live.telegram.sendMessage(chatId, '✏️ Répondez avec votre légende (160 caractères max).');
    } else {
      await live.telegram.answerCallback(cb.id);
    }
  }

  return router;
}
