import type { Live } from '../live.js';
import { logger } from '../lib/logger.js';

const EVERY_MS = 10 * 60_000;
/** On garde le service éveillé jusqu'à une heure après le coup de sifflet final, puis on le laisse dormir. */
const AFTER_END_MS = 60 * 60_000;

/**
 * Render (offre gratuite) endort le service après 15 minutes sans visite : le premier message Telegram
 * ou webhook GitHub attend alors le réveil (30 à 60 s). Toutes les 10 minutes, le serveur appelle sa
 * propre adresse publique (`RENDER_EXTERNAL_URL`, fournie par Render) pour rester éveillé pendant la nuit.
 * Hors Render, rien n'est lancé.
 */
export function startKeepAlive(live: Live) {
  const base = process.env.RENDER_EXTERNAL_URL ?? '';
  if (!base) return { stop() {} };
  const url = `${base.replace(/\/$/, '')}/healthz`;
  let failures = 0;

  const ping = async () => {
    if (Date.now() > live.window.end.getTime() + AFTER_END_MS) return;
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { 'user-agent': 'la-nuit-en-direct/keep-alive' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      failures = 0;
    } catch (err) {
      failures++;
      if (failures <= 3) logger.warn({ err: (err as Error).message }, 'Maintien en éveil : appel en échec');
    }
  };

  const timer = setInterval(() => void ping(), EVERY_MS);
  timer.unref();
  logger.info({ url, everyMin: EVERY_MS / 60_000 }, 'Maintien en éveil activé (Render)');
  return { stop: () => clearInterval(timer) };
}
