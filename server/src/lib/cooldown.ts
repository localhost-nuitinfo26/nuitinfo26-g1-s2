import { createHash, randomBytes } from 'node:crypto';

/** Limite « une action toutes les N ms » par clé (visiteur, visiteur+événement…). */
export class Cooldown {
  private last = new Map<string, number>();

  constructor(private ms: number) {}

  /** Renvoie vrai si l'action est autorisée (et la note), faux sinon. */
  take(key: string, now = Date.now()): boolean {
    const prev = this.last.get(key);
    if (prev !== undefined && now - prev < this.ms) return false;
    this.last.set(key, now);
    if (this.last.size > 50_000) this.prune(now);
    return true;
  }

  retryAfterMs(key: string, now = Date.now()): number {
    const prev = this.last.get(key);
    return prev === undefined ? 0 : Math.max(0, this.ms - (now - prev));
  }

  private prune(now: number) {
    for (const [k, t] of this.last) if (now - t > this.ms) this.last.delete(k);
  }
}

/** Identifiant de visiteur : hash salé de l'IP, jamais l'IP en clair. */
export function makeVisitorHasher(salt: string | undefined) {
  const effective = salt ?? randomBytes(16).toString('hex');
  return (ip: string | undefined) =>
    createHash('sha256')
      .update(`${effective}:${ip ?? 'inconnu'}`)
      .digest('hex')
      .slice(0, 32);
}
