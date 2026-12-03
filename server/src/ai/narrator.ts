import type { Config } from '../env.js';
import { logger } from '../lib/logger.js';
import { GeminiProvider } from './gemini.js';
import { GroqProvider } from './groq.js';
import { moderate } from './moderation.js';
import type { AiProvider, TextPrompt } from './provider.js';

export const AI_TIMEOUT_MS = 15_000;
export const AI_ATTEMPTS = 2;

interface ProviderHealth {
  name: string;
  configured: boolean;
  lastOkAt: string | null;
  lastError: string | null;
  failures: number;
  successes: number;
}

export type AiOutcome = { status: 'done'; text: string; provider: string } | { status: 'unavailable'; reason: string };

/**
 * Accès à l'IA avec : limite de débit, délai de 15 s, 2 essais, bascule vers le fournisseur de secours,
 * puis modération. Ne lève jamais d'exception : l'appelant utilise un texte de secours si besoin.
 */
export class Narrator {
  private providers: AiProvider[];
  private health = new Map<string, ProviderHealth>();
  private calls: number[] = [];
  paused = false;
  rejected = 0;

  constructor(
    private maxPerMinute: number,
    providers: AiProvider[],
    private sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {
    this.providers = providers;
    for (const p of providers) this.health.set(p.name, { name: p.name, configured: p.configured, lastOkAt: null, lastError: null, failures: 0, successes: 0 });
  }

  static fromConfig(config: Config): Narrator {
    const make = (name: string): AiProvider | null => {
      if (name === 'gemini') return new GeminiProvider(config.GEMINI_API_KEY, config.AI_MODEL_TEXT, config.AI_MODEL_VISION);
      if (name === 'groq') return new GroqProvider(config.GROQ_API_KEY, config.GROQ_MODEL_TEXT, config.GROQ_MODEL_VISION);
      return null;
    };
    const list = [make(config.AI_PROVIDER), config.AI_FALLBACK_PROVIDER !== config.AI_PROVIDER ? make(config.AI_FALLBACK_PROVIDER) : null].filter(
      (p): p is AiProvider => p !== null,
    );
    return new Narrator(config.AI_MAX_REQUESTS_PER_MINUTE, list);
  }

  get available(): boolean {
    return !this.paused && this.providers.some((p) => p.configured);
  }

  /** Requêtes encore possibles dans la minute en cours (estimation affichée dans la Régie). */
  quotaRemaining(now = Date.now()): number {
    this.calls = this.calls.filter((t) => now - t < 60_000);
    return Math.max(0, this.maxPerMinute - this.calls.length);
  }

  /** Attend un créneau libre dans la limite de débit (au plus ~60 s). */
  private async acquireSlot() {
    for (let i = 0; i < 70; i++) {
      if (this.quotaRemaining() > 0) {
        this.calls.push(Date.now());
        return;
      }
      await this.sleep(1000);
    }
    throw new Error('limite de débit IA');
  }

  private async callWithTimeout(fn: (signal: AbortSignal) => Promise<string>): Promise<string> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new Error('délai IA dépassé (15 s)')), AI_TIMEOUT_MS);
    try {
      return await Promise.race([
        fn(ctrl.signal),
        new Promise<never>((_, reject) => ctrl.signal.addEventListener('abort', () => reject(ctrl.signal.reason ?? new Error('délai IA dépassé')))),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  private async run(maxLength: number, call: (p: AiProvider, signal: AbortSignal) => Promise<string>): Promise<AiOutcome> {
    if (this.paused) return { status: 'unavailable', reason: 'IA coupée par la Régie' };
    let lastReason = 'aucun fournisseur configuré';
    for (const provider of this.providers) {
      if (!provider.configured) continue;
      const h = this.health.get(provider.name)!;
      for (let attempt = 1; attempt <= AI_ATTEMPTS; attempt++) {
        try {
          await this.acquireSlot();
          const raw = await this.callWithTimeout((signal) => call(provider, signal));
          const m = moderate(raw, maxLength);
          h.lastOkAt = new Date().toISOString();
          h.successes++;
          if (m.ok) return { status: 'done', text: m.text, provider: provider.name };
          this.rejected++;
          lastReason = `réponse rejetée (${m.reason})`;
          logger.warn({ provider: provider.name, reason: m.reason }, 'Réponse IA rejetée par la modération');
        } catch (err) {
          h.failures++;
          h.lastError = (err as Error).message.slice(0, 200);
          lastReason = h.lastError;
          logger.warn({ provider: provider.name, attempt, err: h.lastError }, 'Appel IA en échec');
        }
      }
    }
    return { status: 'unavailable', reason: lastReason };
  }

  text(prompt: TextPrompt, maxLength: number): Promise<AiOutcome> {
    return this.run(maxLength, (p, signal) => p.generateText(prompt, signal));
  }

  image(image: Buffer, mime: string, prompt: TextPrompt, maxLength: number): Promise<AiOutcome> {
    return this.run(maxLength, (p, signal) => p.describeImage(image, mime, prompt, signal));
  }

  status() {
    return {
      paused: this.paused,
      quotaRemaining: this.quotaRemaining(),
      maxPerMinute: this.maxPerMinute,
      rejected: this.rejected,
      providers: [...this.health.values()],
    };
  }
}
