import { createHmac, timingSafeEqual } from 'node:crypto';

/** Calcule l'en-tête X-Hub-Signature-256 attendu pour un corps brut. */
export function signGithub(secret: string, body: Buffer | string): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
}

/** Vérifie X-Hub-Signature-256 (HMAC SHA-256 sur le corps brut, comparaison à temps constant). */
export function verifyGithubSignature(secret: string | undefined, body: Buffer | undefined, header: string | undefined): boolean {
  if (!secret || !body || !header || !header.startsWith('sha256=')) return false;
  const expected = Buffer.from(signGithub(secret, body));
  const received = Buffer.from(header);
  if (expected.length !== received.length) return false;
  return timingSafeEqual(expected, received);
}

/** Comparaison à temps constant de deux chaînes (jetons Telegram, jeton de la Régie). */
export function safeEqual(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}
