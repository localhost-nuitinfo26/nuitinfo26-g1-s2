import type { Bulletin, FinalVoteKind, LiveEvent, Objective, Photo, Prediction } from './domain/types.js';

/**
 * État complet de la nuit, tenu en mémoire (un seul serveur) et écrit en base au fil de l'eau.
 * Au démarrage, il est rechargé depuis PostgreSQL : un redémarrage de Render ne perd rien.
 */
export class State {
  events: LiveEvent[] = [];
  eventsById = new Map<number, LiveEvent>();
  externalIds = new Set<string>();
  photos = new Map<number, Photo>();
  objectives = new Map<string, Objective>();
  energy = 50;
  predictions = new Map<number, Prediction>();
  predictionVoters = new Map<number, Set<string>>();
  encouragements = new Map<string, { count: number; lastAt: string | null }>();
  finalVotes: Record<FinalVoteKind, Map<string, number>> = { mvp: new Map(), moment: new Map() };
  finalVoters = new Set<string>();
  reactions = new Map<number, Record<string, number>>();
  bulletins: Bulletin[] = [];
  story = { summary: '', updatedAt: new Date(0).toISOString() };
  settings = new Map<string, string>();
  private seq = { event: 0, photo: 0, objective: 0, prediction: 0, bulletin: 0 };

  nextId(kind: keyof State['seq']): number {
    this.seq[kind] += 1;
    return this.seq[kind];
  }

  /** Après un chargement, repart des identifiants maximaux. */
  syncSequences() {
    const max = (xs: Iterable<{ id: number }>) => {
      let m = 0;
      for (const x of xs) m = Math.max(m, x.id);
      return m;
    };
    this.seq.event = max(this.events);
    this.seq.photo = max(this.photos.values());
    this.seq.objective = max(this.objectives.values());
    this.seq.prediction = max(this.predictions.values());
    this.seq.bulletin = max(this.bulletins);
  }

  addEvent(e: LiveEvent) {
    this.events.push(e);
    this.eventsById.set(e.id, e);
    if (e.externalId) this.externalIds.add(e.externalId);
  }

  visibleEvents(): LiveEvent[] {
    return this.events.filter((e) => !e.hidden);
  }

  objectiveKey(repo: string, issueNumber: number) {
    return `${repo.toLowerCase()}#${issueNumber}`;
  }

  getSetting(key: string): string | undefined {
    return this.settings.get(key);
  }

  flag(key: string): boolean {
    return this.settings.get(key) === 'true';
  }
}
