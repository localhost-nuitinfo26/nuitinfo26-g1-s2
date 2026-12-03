import { logger } from '../lib/logger.js';

export const DISCORD_SPACING_MS = 3000;

/**
 * Publication sur Discord via webhook : file d'envoi, au plus 1 message toutes les 3 secondes, gestion du 429.
 * Sans DISCORD_WEBHOOK_URL, tout est ignoré silencieusement.
 */
export class Discord {
  private queue: string[] = [];
  private sending = false;
  lastOkAt: string | null = null;
  lastError: string | null = null;
  sentCount = 0;

  constructor(
    private webhookUrl: string | undefined,
    private publicUrl: string | undefined,
    private fetchImpl: typeof fetch = fetch,
    private sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  get configured() {
    return Boolean(this.webhookUrl);
  }

  get pending() {
    return this.queue.length;
  }

  post(text: string, withLink = true) {
    if (!this.webhookUrl) return;
    const link = withLink && this.publicUrl ? `\n👉 En direct : ${this.publicUrl}` : '';
    this.queue.push(`${text}${link}`.slice(0, 1990));
    void this.drain();
  }

  private async drain() {
    if (this.sending || !this.webhookUrl) return;
    this.sending = true;
    try {
      while (this.queue.length) {
        const content = this.queue[0];
        try {
          const res = await this.fetchImpl(this.webhookUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ content, username: 'La Nuit en Direct', allowed_mentions: { parse: [] } }),
          });
          if (res.status === 429) {
            const body = (await res.json().catch(() => ({}))) as { retry_after?: number };
            const waitMs = Math.ceil((body.retry_after ?? 5) * 1000);
            logger.warn({ waitMs }, 'Discord : limite atteinte, nouvel essai plus tard');
            await this.sleep(waitMs);
            continue;
          }
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          this.lastOkAt = new Date().toISOString();
          this.lastError = null;
          this.sentCount++;
        } catch (err) {
          this.lastError = (err as Error).message;
          logger.warn({ err: this.lastError }, 'Discord : envoi échoué, message abandonné');
        }
        this.queue.shift();
        await this.sleep(DISCORD_SPACING_MS);
      }
    } finally {
      this.sending = false;
    }
  }
}
