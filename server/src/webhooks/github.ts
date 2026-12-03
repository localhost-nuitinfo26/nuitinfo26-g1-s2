import { Router, raw } from 'express';
import type { Live } from '../live.js';
import { logger } from '../lib/logger.js';
import { ingestGithub } from '../domain/githubIngest.js';
import { verifyGithubSignature } from './signature.js';

/** Livraisons déjà vues (X-GitHub-Delivery), bornées en taille. */
class RecentSet {
  private set = new Set<string>();
  constructor(private max = 5000) {}
  has(k: string) {
    return this.set.has(k);
  }
  add(k: string) {
    this.set.add(k);
    if (this.set.size > this.max) this.set.delete(this.set.values().next().value!);
  }
}

export function githubWebhookRouter(live: Live) {
  const router = Router();
  const deliveries = new RecentSet();

  // Corps brut obligatoire : la signature est calculée sur les octets exacts reçus.
  router.post('/', raw({ type: '*/*', limit: '5mb' }), (req, res) => {
    const body = Buffer.isBuffer(req.body) ? req.body : undefined;
    if (!verifyGithubSignature(live.config.GITHUB_WEBHOOK_SECRET, body, req.get('x-hub-signature-256'))) {
      res.status(401).json({ error: 'Signature invalide' });
      return;
    }
    const eventName = req.get('x-github-event') ?? '';
    const delivery = req.get('x-github-delivery') ?? '';
    if (eventName === 'ping') {
      res.status(200).json({ ok: true, pong: true });
      return;
    }
    if (delivery && deliveries.has(delivery)) {
      res.status(202).json({ ok: true, duplicate: true });
      return;
    }
    if (delivery) deliveries.add(delivery);

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(body!.toString('utf8'));
    } catch {
      res.status(400).json({ error: 'JSON invalide' });
      return;
    }
    // Réponse immédiate : l'IA et Discord travaillent en tâche de fond (file).
    try {
      const result = ingestGithub(live, eventName, payload);
      res.status(202).json({ ok: true, status: result.status, events: result.events.map((e) => e.id) });
    } catch (err) {
      logger.error({ err: (err as Error).message, eventName }, 'Webhook GitHub : traitement en échec');
      res.status(202).json({ ok: false });
    }
  });

  return router;
}
