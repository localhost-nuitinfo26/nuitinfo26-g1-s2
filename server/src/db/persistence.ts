import type pg from 'pg';
import { logger } from '../lib/logger.js';
import type { State } from '../state.js';
import type { Bulletin, FinalVoteKind, LiveEvent, Objective, Photo, Prediction } from '../domain/types.js';

/**
 * Écritures en base. Toutes les écritures passent par une file séquentielle :
 * si la base tombe, le direct continue en mémoire et l'erreur est remontée dans la Régie.
 */
export interface Persistence {
  readonly kind: 'postgres' | 'memory';
  load(state: State): Promise<void>;
  saveEvent(e: LiveEvent): void;
  savePhoto(p: Photo): void;
  saveObjective(o: Objective): void;
  deleteObjective(repo: string, issueNumber: number): void;
  logEnergy(delta: number, reason: string, value: number): void;
  savePrediction(p: Prediction): void;
  savePredictionVote(predictionId: number, option: string, voterHash: string): void;
  saveEncouragement(presetId: string, count: number, lastAt: string): void;
  saveFinalVote(kind: FinalVoteKind, choice: string, voterHash: string): void;
  saveReaction(eventId: number, emoji: string, count: number): void;
  saveBulletin(b: Bulletin): void;
  saveStory(summary: string, updatedAt: string): void;
  saveSetting(key: string, value: string): void;
  /** Attend la fin des écritures en cours (tests, arrêt propre). */
  flush(): Promise<void>;
  status(): { ok: boolean; lastError: string | null; lastOkAt: string | null; pending: number };
}

/** Mode sans base (tests, démo locale) : tout reste en mémoire. */
export class MemoryPersistence implements Persistence {
  readonly kind = 'memory' as const;
  async load() {}
  saveEvent() {}
  savePhoto() {}
  saveObjective() {}
  deleteObjective() {}
  logEnergy() {}
  savePrediction() {}
  savePredictionVote() {}
  saveEncouragement() {}
  saveFinalVote() {}
  saveReaction() {}
  saveBulletin() {}
  saveStory() {}
  saveSetting() {}
  async flush() {}
  status() {
    return { ok: true, lastError: null, lastOkAt: null, pending: 0 };
  }
}

const iso = (v: unknown): string => (v instanceof Date ? v.toISOString() : String(v));
const isoOrNull = (v: unknown): string | null => (v == null ? null : iso(v));

export class PgPersistence implements Persistence {
  readonly kind = 'postgres' as const;
  private chain: Promise<void> = Promise.resolve();
  private pending = 0;
  private lastError: string | null = null;
  private lastOkAt: string | null = null;

  constructor(private pool: pg.Pool) {}

  private write(sql: string, params: unknown[]) {
    this.pending += 1;
    this.chain = this.chain
      .then(async () => {
        // Deux essais : une coupure réseau brève avec Neon ne doit pas perdre d'écriture.
        for (let attempt = 1; ; attempt++) {
          try {
            await this.pool.query(sql, params);
            this.lastOkAt = new Date().toISOString();
            this.lastError = null;
            return;
          } catch (err) {
            if (attempt >= 2) throw err;
            await new Promise((r) => setTimeout(r, 500));
          }
        }
      })
      .catch((err: Error) => {
        this.lastError = err.message;
        logger.error({ err: err.message }, 'Écriture en base échouée');
      })
      .finally(() => {
        this.pending -= 1;
      });
  }

  async flush() {
    await this.chain;
  }

  status() {
    return { ok: this.lastError === null, lastError: this.lastError, lastOkAt: this.lastOkAt, pending: this.pending };
  }

  async load(state: State) {
    const q = <T = Record<string, unknown>>(sql: string) => this.pool.query(sql).then((r) => r.rows as T[]);

    for (const r of await q('SELECT * FROM events ORDER BY id')) {
      state.addEvent({
        id: Number(r.id),
        source: r.source as LiveEvent['source'],
        type: r.type as LiveEvent['type'],
        team: (r.team as LiveEvent['team']) ?? null,
        actorLogin: (r.actor_login as string) ?? null,
        actorDisplay: (r.actor_display as string) ?? null,
        repo: (r.repo as string) ?? null,
        title: r.title as string,
        rawSummary: r.raw_summary as string,
        commentary: (r.commentary as string) ?? null,
        commentaryStatus: r.commentary_status as LiveEvent['commentaryStatus'],
        pointsTeam: Number(r.points_team),
        pointsAdversary: Number(r.points_adversary),
        isHighlight: Boolean(r.is_highlight),
        hidden: Boolean(r.hidden),
        externalId: (r.external_id as string) ?? null,
        photoId: r.photo_id == null ? null : Number(r.photo_id),
        meta: (r.meta as Record<string, unknown>) ?? {},
        createdAt: iso(r.created_at),
      });
    }
    for (const r of await q('SELECT * FROM photos')) {
      state.photos.set(Number(r.id), {
        id: Number(r.id),
        eventId: r.event_id == null ? null : Number(r.event_id),
        status: r.status as Photo['status'],
        mime: r.mime as string,
        data: (r.data as Buffer) ?? null,
        width: Number(r.width),
        height: Number(r.height),
        proposedCaption: (r.proposed_caption as string) ?? null,
        finalCaption: (r.final_caption as string) ?? null,
        telegramMessageId: r.telegram_message_id == null ? null : Number(r.telegram_message_id),
        telegramChatId: r.telegram_chat_id == null ? null : Number(r.telegram_chat_id),
        telegramFileId: (r.telegram_file_id as string) ?? null,
        createdAt: iso(r.created_at),
      });
    }
    for (const r of await q('SELECT * FROM objectives')) {
      const o: Objective = {
        id: Number(r.id),
        repo: r.repo as string,
        issueNumber: Number(r.issue_number),
        title: r.title as string,
        state: r.state as Objective['state'],
        team: (r.team as Objective['team']) ?? null,
        closedAt: isoOrNull(r.closed_at),
      };
      state.objectives.set(state.objectiveKey(o.repo, o.issueNumber), o);
    }
    const energy = await q<{ value: number }>('SELECT value FROM energy_log ORDER BY id DESC LIMIT 1');
    if (energy[0]) state.energy = Number(energy[0].value);

    for (const r of await q('SELECT * FROM predictions')) {
      state.predictions.set(Number(r.id), {
        id: Number(r.id),
        templateId: (r.template_id as string) ?? null,
        question: r.question as string,
        options: r.options as string[],
        status: r.status as Prediction['status'],
        answer: (r.answer as string) ?? null,
        opensAt: iso(r.opens_at),
        votesCloseAt: iso(r.votes_close_at),
        closesAt: iso(r.closes_at),
        resolvedAt: isoOrNull(r.resolved_at),
        votes: {},
        meta: (r.meta as Record<string, unknown>) ?? {},
      });
    }
    for (const r of await q<{ prediction_id: string; option: string; voter_hash: string }>('SELECT prediction_id, option, voter_hash FROM prediction_votes')) {
      const p = state.predictions.get(Number(r.prediction_id));
      if (!p) continue;
      p.votes[r.option] = (p.votes[r.option] ?? 0) + 1;
      const voters = state.predictionVoters.get(p.id) ?? new Set<string>();
      voters.add(r.voter_hash);
      state.predictionVoters.set(p.id, voters);
    }
    for (const r of await q('SELECT * FROM encouragements')) {
      state.encouragements.set(r.preset_id as string, { count: Number(r.count), lastAt: isoOrNull(r.last_at) });
    }
    for (const r of await q<{ kind: FinalVoteKind; choice: string; voter_hash: string }>('SELECT kind, choice, voter_hash FROM final_votes')) {
      const m = state.finalVotes[r.kind];
      if (!m) continue;
      m.set(r.choice, (m.get(r.choice) ?? 0) + 1);
      state.finalVoters.add(`${r.kind}:${r.voter_hash}`);
    }
    for (const r of await q<{ event_id: string; emoji: string; count: number }>('SELECT * FROM reactions')) {
      const rec = state.reactions.get(Number(r.event_id)) ?? {};
      rec[r.emoji] = Number(r.count);
      state.reactions.set(Number(r.event_id), rec);
    }
    for (const r of await q('SELECT * FROM bulletins ORDER BY id')) {
      state.bulletins.push({ id: Number(r.id), hourBucket: r.hour_bucket as string, content: r.content as string, createdAt: iso(r.created_at) });
    }
    const story = await q<{ summary: string; updated_at: Date }>('SELECT summary, updated_at FROM story_state WHERE id = 1');
    if (story[0]) state.story = { summary: story[0].summary, updatedAt: iso(story[0].updated_at) };
    for (const r of await q<{ key: string; value: string }>('SELECT key, value FROM settings')) state.settings.set(r.key, r.value);

    state.syncSequences();
  }

  saveEvent(e: LiveEvent) {
    this.write(
      `INSERT INTO events (id, source, type, team, actor_login, actor_display, repo, title, raw_summary, commentary, commentary_status,
         points_team, points_adversary, is_highlight, hidden, external_id, photo_id, meta, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       ON CONFLICT (id) DO UPDATE SET commentary = EXCLUDED.commentary, commentary_status = EXCLUDED.commentary_status,
         hidden = EXCLUDED.hidden, is_highlight = EXCLUDED.is_highlight, meta = EXCLUDED.meta, title = EXCLUDED.title`,
      [
        e.id, e.source, e.type, e.team, e.actorLogin, e.actorDisplay, e.repo, e.title, e.rawSummary, e.commentary, e.commentaryStatus,
        e.pointsTeam, e.pointsAdversary, e.isHighlight, e.hidden, e.externalId, e.photoId, JSON.stringify(e.meta), e.createdAt,
      ],
    );
  }

  savePhoto(p: Photo) {
    this.write(
      `INSERT INTO photos (id, event_id, status, mime, data, width, height, proposed_caption, final_caption, telegram_message_id, telegram_chat_id, telegram_file_id, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       ON CONFLICT (id) DO UPDATE SET event_id = EXCLUDED.event_id, status = EXCLUDED.status, data = EXCLUDED.data, proposed_caption = EXCLUDED.proposed_caption,
         final_caption = EXCLUDED.final_caption, telegram_message_id = EXCLUDED.telegram_message_id`,
      [p.id, p.eventId, p.status, p.mime, p.data, p.width, p.height, p.proposedCaption, p.finalCaption, p.telegramMessageId, p.telegramChatId, p.telegramFileId, p.createdAt],
    );
  }

  saveObjective(o: Objective) {
    this.write(
      `INSERT INTO objectives (id, repo, issue_number, title, state, team, closed_at) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (repo, issue_number) DO UPDATE SET title = EXCLUDED.title, state = EXCLUDED.state, team = EXCLUDED.team, closed_at = EXCLUDED.closed_at`,
      [o.id, o.repo, o.issueNumber, o.title, o.state, o.team, o.closedAt],
    );
  }

  deleteObjective(repo: string, issueNumber: number) {
    this.write('DELETE FROM objectives WHERE repo = $1 AND issue_number = $2', [repo, issueNumber]);
  }

  logEnergy(delta: number, reason: string, value: number) {
    this.write('INSERT INTO energy_log (delta, reason, value) VALUES ($1,$2,$3)', [delta, reason, value]);
  }

  savePrediction(p: Prediction) {
    this.write(
      `INSERT INTO predictions (id, template_id, question, options, status, answer, opens_at, votes_close_at, closes_at, resolved_at, meta)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, answer = EXCLUDED.answer, resolved_at = EXCLUDED.resolved_at, meta = EXCLUDED.meta`,
      [p.id, p.templateId, p.question, JSON.stringify(p.options), p.status, p.answer, p.opensAt, p.votesCloseAt, p.closesAt, p.resolvedAt, JSON.stringify(p.meta)],
    );
  }

  savePredictionVote(predictionId: number, option: string, voterHash: string) {
    this.write('INSERT INTO prediction_votes (prediction_id, option, voter_hash) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [predictionId, option, voterHash]);
  }

  saveEncouragement(presetId: string, count: number, lastAt: string) {
    this.write(
      `INSERT INTO encouragements (preset_id, count, last_at) VALUES ($1,$2,$3)
       ON CONFLICT (preset_id) DO UPDATE SET count = EXCLUDED.count, last_at = EXCLUDED.last_at`,
      [presetId, count, lastAt],
    );
  }

  saveFinalVote(kind: FinalVoteKind, choice: string, voterHash: string) {
    this.write('INSERT INTO final_votes (kind, choice, voter_hash) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [kind, choice, voterHash]);
  }

  saveReaction(eventId: number, emoji: string, count: number) {
    this.write(
      `INSERT INTO reactions (event_id, emoji, count) VALUES ($1,$2,$3)
       ON CONFLICT (event_id, emoji) DO UPDATE SET count = EXCLUDED.count`,
      [eventId, emoji, count],
    );
  }

  saveBulletin(b: Bulletin) {
    this.write('INSERT INTO bulletins (id, hour_bucket, content, created_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING', [b.id, b.hourBucket, b.content, b.createdAt]);
  }

  saveStory(summary: string, updatedAt: string) {
    this.write(
      `INSERT INTO story_state (id, summary, updated_at) VALUES (1,$1,$2)
       ON CONFLICT (id) DO UPDATE SET summary = EXCLUDED.summary, updated_at = EXCLUDED.updated_at`,
      [summary, updatedAt],
    );
  }

  saveSetting(key: string, value: string) {
    this.write('INSERT INTO settings (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [key, value]);
  }
}
