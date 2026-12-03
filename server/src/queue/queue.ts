import { logger } from '../lib/logger.js';

export interface Job {
  /** Clé de dédoublonnage : un même travail n'est jamais en file deux fois. */
  key: string;
  priority: 'high' | 'low';
  run: () => Promise<void>;
}

/**
 * File de traitement en mémoire, concurrence 1.
 * Les tâches non terminées sont reconstruites au démarrage depuis la base (commentaires « pending », photos sans légende).
 */
export class JobQueue {
  private jobs: Job[] = [];
  private keys = new Set<string>();
  private running = false;
  private idleResolvers: (() => void)[] = [];
  processed = 0;
  failed = 0;

  get length() {
    return this.jobs.length + (this.running ? 1 : 0);
  }

  push(job: Job): boolean {
    if (this.keys.has(job.key)) return false;
    this.keys.add(job.key);
    if (job.priority === 'high') {
      const firstLow = this.jobs.findIndex((j) => j.priority === 'low');
      if (firstLow === -1) this.jobs.push(job);
      else this.jobs.splice(firstLow, 0, job);
    } else {
      this.jobs.push(job);
    }
    void this.drain();
    return true;
  }

  private async drain() {
    if (this.running) return;
    this.running = true;
    while (this.jobs.length) {
      const job = this.jobs.shift()!;
      try {
        await job.run();
        this.processed++;
      } catch (err) {
        this.failed++;
        logger.error({ key: job.key, err: (err as Error).message }, 'Tâche en échec');
      } finally {
        this.keys.delete(job.key);
      }
    }
    this.running = false;
    for (const r of this.idleResolvers.splice(0)) r();
  }

  /** Résout quand la file est vide (tests, arrêt propre). */
  idle(): Promise<void> {
    if (!this.running && this.jobs.length === 0) return Promise.resolve();
    return new Promise((r) => this.idleResolvers.push(r));
  }
}
