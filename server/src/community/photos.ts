import sharp from 'sharp';
import type { Live } from '../live.js';
import { fallbackText } from '../ai/fallback.js';
import { captionPrompt, LIMITS } from '../ai/prompts.js';
import { ENERGY } from '../domain/energy.js';
import type { Photo } from '../domain/types.js';
import { logger } from '../lib/logger.js';

export const PHOTO_MAX_SIDE = 1280;
/** Limite de la Bot API Telegram pour qu'un bot récupère un fichier. */
export const VIDEO_MAX_BYTES = 20 * 1024 * 1024;

/**
 * Une vidéo reste hébergée chez Telegram : on ne garde que son aperçu (petite image WebP) et son file_id.
 * Le champ `mime` garde le type d'origine (video/mp4…), ce qui distingue une vidéo d'une photo.
 */
export const isVideo = (p: { mime: string }) => p.mime.startsWith('video/');

/** Aperçu de secours quand Telegram ne fournit pas de vignette. */
export function placeholderPoster() {
  return sharp({ create: { width: 720, height: 1280, channels: 3, background: '#0c1435' } }).png().toBuffer();
}
export const CONSENT_REMINDER = 'Toutes les personnes visibles sont d’accord ?';

export function previewButtons(photoId: number) {
  return [
    [{ text: '✅ Publier', callback_data: `pub:${photoId}` }],
    [
      { text: '✏️ Ma légende', callback_data: `cap:${photoId}` },
      { text: '❌ Annuler', callback_data: `rej:${photoId}` },
    ],
  ];
}

export interface IncomingPhoto {
  buffer: Buffer;
  senderCaption: string | null;
  telegram?: { chatId: number; fileId: string };
  /** Simulateur : publie sans validation humaine. */
  autoPublish?: boolean;
  /** Vidéo : `buffer` est alors sa vignette, la vidéo elle-même reste chez Telegram. */
  video?: { fileId: string; mime: string };
}

/** Recompresse en WebP (1280 px max), enregistre en « pending » et lance la légende IA. */
export async function receivePhoto(live: Live, input: IncomingPhoto): Promise<Photo> {
  const { data, info } = await sharp(input.buffer)
    .rotate()
    .resize({ width: PHOTO_MAX_SIDE, height: PHOTO_MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 72 })
    .toBuffer({ resolveWithObject: true });

  const photo: Photo = {
    id: live.state.nextId('photo'),
    eventId: null,
    status: 'pending',
    mime: input.video ? input.video.mime : 'image/webp',
    data,
    width: info.width,
    height: info.height,
    proposedCaption: null,
    finalCaption: null,
    telegramMessageId: null,
    telegramChatId: input.telegram?.chatId ?? null,
    telegramFileId: input.video?.fileId ?? input.telegram?.fileId ?? null,
    createdAt: live.now().toISOString(),
  };
  live.state.photos.set(photo.id, photo);
  live.persistence.savePhoto(photo);
  enqueueCaption(live, photo.id, input.senderCaption, input.autoPublish ?? false);
  return photo;
}

export function enqueueCaption(live: Live, photoId: number, senderCaption: string | null, autoPublish: boolean) {
  live.queue.push({
    key: `caption:${photoId}`,
    priority: 'high',
    run: async () => {
      const photo = live.state.photos.get(photoId);
      if (!photo || photo.status !== 'pending' || !photo.data) return;
      const forAi = await sharp(photo.data).resize({ width: 768, height: 768, fit: 'inside' }).jpeg({ quality: 70 }).toBuffer();
      const out = await live.narrator.image(forAi, 'image/jpeg', captionPrompt(senderCaption), LIMITS.caption);
      photo.proposedCaption = out.status === 'done' ? out.text : (senderCaption?.slice(0, LIMITS.caption) ?? fallbackText('photo_caption', {}, live.random));
      live.persistence.savePhoto(photo);
      if (autoPublish) {
        publishPhoto(live, photo.id);
        return;
      }
      await sendPreview(live, photo);
    },
  });
}

/** Renvoie l'aperçu à la photographe, avec la légende proposée et les boutons de validation. */
export async function sendPreview(live: Live, photo: Photo) {
  if (!photo.telegramChatId || !photo.telegramFileId || !live.telegram.configured) return;
  try {
    const caption = photo.finalCaption ?? photo.proposedCaption ?? '';
    const send = isVideo(photo) ? live.telegram.sendVideo.bind(live.telegram) : live.telegram.sendPhoto.bind(live.telegram);
    const msg = await send(
      photo.telegramChatId,
      photo.telegramFileId,
      `Légende proposée :\n« ${caption} »\n\n⚠️ ${CONSENT_REMINDER}`,
      previewButtons(photo.id),
    );
    photo.telegramMessageId = msg.message_id;
    live.persistence.savePhoto(photo);
  } catch (err) {
    logger.error({ err: (err as Error).message }, 'Telegram : aperçu non envoyé');
  }
}

/** Publie une photo validée : événement « photo » diffusé en direct. */
export function publishPhoto(live: Live, photoId: number): Photo | null {
  const photo = live.state.photos.get(photoId);
  if (!photo || photo.status !== 'pending') return null;
  const caption = photo.finalCaption ?? photo.proposedCaption ?? fallbackText('photo_caption', {}, live.random);
  photo.status = 'published';
  photo.finalCaption = caption;
  const e = live.createEvent({
    source: 'telegram',
    type: 'photo',
    title: caption,
    commentary: caption,
    commentaryStatus: 'done',
    photoId: photo.id,
    externalId: `photo:${photo.id}`,
  });
  photo.eventId = e?.id ?? null;
  live.persistence.savePhoto(photo);
  live.addEnergy(ENERGY.photo, 'activity');
  live.sse.broadcast('photos.updated', live.publicPhotos());
  live.discord.post(`📸 ${caption}${live.config.PUBLIC_BASE_URL ? `\n${live.config.PUBLIC_BASE_URL}/api/photos/${photo.id}` : ''}`);
  return photo;
}

export function rejectPhoto(live: Live, photoId: number): Photo | null {
  const photo = live.state.photos.get(photoId);
  if (!photo || photo.status !== 'pending') return null;
  photo.status = 'rejected';
  photo.data = null; // on ne garde pas une photo refusée
  live.persistence.savePhoto(photo);
  return photo;
}

/** Au redémarrage : relance les légendes des photos en attente qui n'en ont pas encore. */
export function registerPhotoResume(live: Live) {
  live.resumeHooks.push(() => {
    for (const p of live.state.photos.values()) {
      if (p.status === 'pending' && !p.proposedCaption && p.data) enqueueCaption(live, p.id, null, false);
    }
  });
}
