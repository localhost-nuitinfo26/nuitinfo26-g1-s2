import type { Config } from './env.js';
import type { Persistence } from './db/persistence.js';
import { State } from './state.js';
import { Teams } from './domain/teams.js';
import { SseHub } from './realtime/sse.js';
import { Narrator } from './ai/narrator.js';
import { JobQueue } from './queue/queue.js';
import { Discord } from './integrations/discord.js';
import { TelegramApi } from './integrations/telegramApi.js';
import { logger } from './lib/logger.js';
import { formatHourMinute } from './lib/time.js';
import { ACTIVITY_TYPES, ADVERSARY_STRIKE_TYPES, HIGHLIGHT_TYPES, type LiveEvent, type NewEvent } from './domain/types.js';
import { computeContributions, computeScore } from './domain/scoring.js';
import { computeStats, statLines } from './domain/stats.js';
import { missionProgress } from './domain/mission.js';
import { applyEnergy, ENERGY, isEnergyAlert, type EnergyReason } from './domain/energy.js';
import { fallbackText, type FallbackKind, type FallbackVars } from './ai/fallback.js';
import { commentaryPrompt, idlePrompt, LIMITS, storyUpdatePrompt, type IdleKind, type NarrativeContext } from './ai/prompts.js';
import { fallbackStorySummary, recentCommentaries, recentEvents } from './story/storyState.js';
import { isScoring, nightState, type NightWindow } from './jobs/nightWindow.js';
import { makeVisitorHasher } from './lib/cooldown.js';
import { Community } from './community/encouragements.js';

export interface LiveDeps {
  config: Config;
  persistence: Persistence;
  teams?: Teams;
  narrator?: Narrator;
  discord?: Discord;
  telegram?: TelegramApi;
  /** Horloge injectable (tests, simulateur). */
  clock?: () => Date;
  random?: () => number;
}

/** Types commentés par l'IA (les autres reçoivent directement un texte de secours ou n'en ont pas besoin). */
const AI_COMMENTED = new Set<LiveEvent['type']>([
  'push',
  'pr_opened',
  'pr_merged',
  'branch_created',
  'objective_done',
  'deploy',
  'ci_failed',
  'deploy_failed',
  'repo_created',
  'review_approved',
  'ci_fixed',
  'player_entry',
  'idle_comment',
  'stat_moment',
  'fatigue_alert',
  'flashback',
  'kickoff',
]);
const LOW_PRIORITY = new Set<LiveEvent['type']>(['push', 'pr_opened', 'branch_created', 'repo_created', 'player_entry', 'idle_comment']);
/** Au-delà de cette longueur de file, les événements mineurs reçoivent directement un texte de secours. */
const QUEUE_BACKLOG_LIMIT = 5;
const ENERGY_MAX_COOLDOWN_MS = 10 * 60_000;

type EventHook = (e: LiveEvent) => void;

/** Le cœur du direct : l'état, les événements, l'énergie et la narration. */
export class Live {
  readonly config: Config;
  readonly state = new State();
  readonly persistence: Persistence;
  readonly teams: Teams;
  readonly sse = new SseHub();
  readonly narrator: Narrator;
  readonly queue = new JobQueue();
  readonly discord: Discord;
  private _community: Community | null = null;
  readonly telegram: TelegramApi;
  readonly hashVisitor: (ip: string | undefined) => string;
  readonly window: NightWindow;
  private clock: () => Date;
  readonly random: () => number;
  private hooks: EventHook[] = [];
  private lastEnergyMaxAt = 0;
  startedAt = new Date();

  constructor(deps: LiveDeps) {
    this.config = deps.config;
    this.persistence = deps.persistence;
    this.teams = deps.teams ?? Teams.load();
    this.narrator = deps.narrator ?? Narrator.fromConfig(deps.config);
    this.discord = deps.discord ?? new Discord(deps.config.DISCORD_WEBHOOK_URL, deps.config.PUBLIC_BASE_URL);
    this.telegram = deps.telegram ?? new TelegramApi(deps.config.TELEGRAM_BOT_TOKEN);
    this.clock = deps.clock ?? (() => new Date());
    this.random = deps.random ?? Math.random;
    this.hashVisitor = makeVisitorHasher(deps.config.IP_HASH_SALT);
    this.window = { start: deps.config.nightStart, end: deps.config.nightEnd };
  }

  now(): Date {
    return this.clock();
  }

  setClock(clock: () => Date) {
    this.clock = clock;
  }

  get tz() {
    return this.config.DISPLAY_TZ;
  }

  async init() {
    await this.persistence.load(this.state);
    if (!this.state.getSetting('energy_initialized')) {
      this.state.energy = ENERGY.initial;
      this.setSetting('energy_initialized', 'true');
    }
    this.narrator.paused = this.state.flag('ai_paused');
    this.resumePendingJobs();
  }

  /** Après un redémarrage : reprend les commentaires et légendes qui n'ont pas été générés. */
  resumePendingJobs() {
    for (const e of this.state.events) if (e.commentaryStatus === 'pending') this.enqueueCommentary(e);
    for (const hook of this.resumeHooks) hook();
  }

  readonly resumeHooks: (() => void)[] = [];

  onEvent(hook: EventHook) {
    this.hooks.push(hook);
  }

  setSetting(key: string, value: string) {
    this.state.settings.set(key, value);
    this.persistence.saveSetting(key, value);
  }

  // ───────────────────────── Événements ─────────────────────────

  /** Crée un événement (dédoublonné par externalId), le diffuse et déclenche ses effets. Renvoie null si doublon. */
  createEvent(input: NewEvent): LiveEvent | null {
    if (input.externalId && this.state.externalIds.has(input.externalId)) return null;
    const now = this.now();
    const scoring = isScoring(this.window, now);
    const wantsAi = input.commentary == null && AI_COMMENTED.has(input.type);
    const e: LiveEvent = {
      id: this.state.nextId('event'),
      source: input.source,
      type: input.type,
      team: input.team ?? null,
      actorLogin: input.actorLogin ?? null,
      actorDisplay: input.actorDisplay ?? null,
      repo: input.repo ?? null,
      title: input.title,
      rawSummary: input.rawSummary ?? '',
      commentary: input.commentary ?? null,
      commentaryStatus: input.commentaryStatus ?? (input.commentary != null ? 'done' : wantsAi ? 'pending' : 'fallback'),
      // Avant le coup d'envoi et après le sifflet final, les événements sont racontés mais ne comptent pas.
      pointsTeam: scoring ? (input.pointsTeam ?? 0) : 0,
      pointsAdversary: scoring ? (input.pointsAdversary ?? 0) : 0,
      isHighlight: input.isHighlight ?? HIGHLIGHT_TYPES.includes(input.type),
      hidden: input.hidden ?? false,
      externalId: input.externalId ?? null,
      photoId: input.photoId ?? null,
      meta: input.meta ?? {},
      createdAt: input.createdAt ?? now.toISOString(),
    };
    if (e.commentary == null && !wantsAi) {
      e.commentary = this.fallbackFor(e);
      e.commentaryStatus = 'fallback';
    }
    this.state.addEvent(e);
    this.persistence.saveEvent(e);
    this.sse.broadcast('event.created', this.publicEvent(e));

    if (e.pointsTeam || e.pointsAdversary) this.broadcastScore();
    if (e.isHighlight) {
      this.sse.broadcast('celebration', { kind: e.type, eventId: e.id, title: e.title, team: e.team });
      this.addEnergy(ENERGY.highlight, 'activity');
      this.enqueueStoryUpdate();
    } else if (ADVERSARY_STRIKE_TYPES.includes(e.type) || (e.type === 'push' && Number(e.meta.revert ?? 0) > 0)) {
      this.sse.broadcast('celebration', { kind: 'adversary', eventId: e.id, title: e.title });
    }
    if (ACTIVITY_TYPES.includes(e.type)) this.broadcastStats();
    if (e.commentaryStatus === 'pending') this.enqueueCommentary(e);
    else this.afterCommentary(e);

    for (const hook of this.hooks) {
      try {
        hook(e);
      } catch (err) {
        logger.error({ err: (err as Error).message }, 'Erreur dans un gestionnaire d’événement');
      }
    }
    return e;
  }

  updateEvent(e: LiveEvent) {
    this.persistence.saveEvent(e);
    if (e.hidden) this.sse.broadcast('event.hidden', { id: e.id });
    else this.sse.broadcast('event.updated', this.publicEvent(e));
  }

  setHidden(id: number, hidden: boolean): LiveEvent | null {
    const e = this.state.eventsById.get(id);
    if (!e) return null;
    e.hidden = hidden;
    this.updateEvent(e);
    if (e.type === 'photo') this.sse.broadcast('photos.updated', this.publicPhotos());
    return e;
  }

  /** Forme publique d'un événement (sans identifiant externe ni login brut). */
  publicEvent(e: LiveEvent) {
    return {
      id: e.id,
      source: e.source,
      type: e.type,
      team: e.team,
      actor: e.actorDisplay,
      repo: e.repo,
      title: e.title,
      facts: e.rawSummary,
      commentary: e.commentary,
      commentaryStatus: e.commentaryStatus,
      pointsTeam: e.pointsTeam,
      pointsAdversary: e.pointsAdversary,
      isHighlight: e.isHighlight,
      photoUrl: e.photoId ? `/api/photos/${e.photoId}` : null,
      videoUrl: e.photoId && this.state.photos.get(e.photoId)?.mime.startsWith('video/') ? `/api/photos/${e.photoId}/video` : null,
      reactions: this.state.reactions.get(e.id) ?? {},
      meta: publicMeta(e.meta),
      createdAt: e.createdAt,
    };
  }

  // ───────────────────────── Agrégats ─────────────────────────

  score() {
    return computeScore(this.state.events);
  }

  contributions() {
    return computeContributions(this.state.events);
  }

  mission() {
    const objectives = [...this.state.objectives.values()];
    return {
      ...missionProgress(objectives),
      objectives: objectives
        .sort((a, b) => a.id - b.id)
        .map((o) => ({ id: o.id, title: o.title, state: o.state, team: o.team, repo: o.repo, closedAt: o.closedAt })),
    };
  }

  stats() {
    return computeStats(this.state.events, this.tz);
  }

  energyClicks() {
    return Number(this.state.getSetting('energy_clicks') ?? 0);
  }

  /** Énergie, encouragements et réactions du public (site et Discord partagent les mêmes limites). */
  get community(): Community {
    return (this._community ??= new Community(this));
  }

  tickerLines(): string[] {
    return statLines(this.stats(), this.energyClicks());
  }

  /** Dernière activité réelle de l'équipe (ou le coup d'envoi). */
  lastActivityAt(): Date {
    for (let i = this.state.events.length - 1; i >= 0; i--) {
      const e = this.state.events[i];
      if (ACTIVITY_TYPES.includes(e.type)) {
        const d = new Date(e.createdAt);
        return d > this.window.start ? d : this.window.start;
      }
    }
    return this.window.start;
  }

  broadcastScore() {
    this.sse.broadcast('score.updated', { score: this.score(), contributions: this.contributions() });
  }

  broadcastMission() {
    this.sse.broadcast('mission.updated', this.mission());
  }

  broadcastStats() {
    this.sse.broadcast('stats.updated', { stats: this.stats(), ticker: this.tickerLines() });
  }

  publicPhotos(limit = 60) {
    const out = [];
    for (let i = this.state.events.length - 1; i >= 0 && out.length < limit; i--) {
      const e = this.state.events[i];
      if (e.type !== 'photo' || e.hidden || !e.photoId) continue;
      const p = this.state.photos.get(e.photoId);
      if (!p || p.status !== 'published') continue;
      const videoUrl = p.mime.startsWith('video/') ? `/api/photos/${p.id}/video` : undefined;
      out.push({ id: p.id, eventId: e.id, url: `/api/photos/${p.id}`, videoUrl, caption: e.commentary ?? e.title, width: p.width, height: p.height, createdAt: e.createdAt });
    }
    return out;
  }

  nightInfo() {
    const now = this.now();
    return {
      state: nightState(this.window, now),
      start: this.window.start.toISOString(),
      end: this.window.end.toISOString(),
      tz: this.tz,
      now: now.toISOString(),
    };
  }

  // ───────────────────────── Énergie ─────────────────────────

  addEnergy(delta: number, reason: EnergyReason) {
    const before = this.state.energy;
    const t = applyEnergy(before, delta);
    if (t.value === before) return;
    this.state.energy = t.value;
    this.persistence.logEnergy(t.value - before, reason, t.value);
    this.sse.broadcast('energy.updated', { value: t.value, alert: isEnergyAlert(t.value), reason });
    const nowMs = this.now().getTime();
    if (t.reachedMax && nowMs - this.lastEnergyMaxAt > ENERGY_MAX_COOLDOWN_MS && nightState(this.window, this.now()) === 'live') {
      this.lastEnergyMaxAt = nowMs;
      this.sse.broadcast('celebration', { kind: 'energy_max' });
      this.createEvent({ source: 'community', type: 'energy_max', title: 'Énergie maximale !' });
    }
  }

  // ───────────────────────── Narration ─────────────────────────

  narrativeContext(): NarrativeContext {
    const mission = missionProgress(this.state.objectives.values());
    return {
      storySummary: this.state.story.summary,
      score: this.score(),
      energy: this.state.energy,
      mission: { done: mission.done, total: mission.total },
      localTime: formatHourMinute(this.now(), this.tz),
      recentEvents: recentEvents(this.state.events),
      recentCommentaries: recentCommentaries(this.state.events),
    };
  }

  fallbackVars(e: LiveEvent): FallbackVars {
    const score = this.score();
    return {
      who: e.team && e.team !== 'REGIE' ? e.team : 'LOCALHOST',
      actor: e.actorDisplay ?? (e.team && e.team !== 'REGIE' ? e.team : 'LOCALHOST'),
      repo: e.repo ?? '',
      n: Number(e.meta.commits ?? 1),
      title: String(e.meta.flashbackTitle ?? (e.meta.subject || e.title)),
      stat: String(e.meta.facts ?? e.title),
      team: score.team,
      adv: score.adversary,
    };
  }

  fallbackFor(e: LiveEvent): string {
    let kind: FallbackKind;
    if (e.type === 'push' && Number(e.meta.revert ?? 0) > 0 && e.pointsTeam === 0) kind = 'revert';
    else if (e.type === 'announcement' || e.type === 'photo' || e.type === 'bulletin') return e.title;
    else kind = (e.type in FALLBACK_KINDS ? e.type : 'generic') as FallbackKind;
    return fallbackText(kind, this.fallbackVars(e), this.random);
  }

  enqueueCommentary(e: LiveEvent) {
    const lowPriority = LOW_PRIORITY.has(e.type);
    if (lowPriority && this.queue.length >= QUEUE_BACKLOG_LIMIT) {
      this.finishCommentary(e, this.fallbackFor(e), 'fallback');
      return;
    }
    this.queue.push({ key: `comment:${e.id}`, priority: lowPriority ? 'low' : 'high', run: () => this.generateCommentary(e.id) });
  }

  private async generateCommentary(id: number) {
    const e = this.state.eventsById.get(id);
    if (!e || e.commentaryStatus !== 'pending') return;
    const ctx = this.narrativeContext();
    ctx.recentEvents = ctx.recentEvents.filter((x) => x.id !== e.id);
    const isIdle = ['idle_comment', 'stat_moment', 'fatigue_alert', 'flashback'].includes(e.type);
    const prompt = isIdle ? idlePrompt(e.type as IdleKind, ctx, String(e.meta.facts ?? '')) : commentaryPrompt(e, ctx);
    const out = await this.narrator.text(prompt, isIdle ? LIMITS.idle : LIMITS.commentary);
    if (out.status === 'done') this.finishCommentary(e, out.text, 'done');
    else this.finishCommentary(e, this.fallbackFor(e), 'fallback');
  }

  finishCommentary(e: LiveEvent, text: string, status: LiveEvent['commentaryStatus']) {
    e.commentary = text;
    e.commentaryStatus = status;
    this.updateEvent(e);
    this.afterCommentary(e);
  }

  /** Une fois le commentaire prêt : publication des moments forts sur Discord. */
  private afterCommentary(e: LiveEvent) {
    if (e.hidden) return;
    const prefix: Partial<Record<LiveEvent['type'], string>> = {
      pr_merged: '🎯 **BUT !**',
      objective_done: '✅ **OBJECTIF ATTEINT !**',
      deploy: '🚀 **BUT EN LUCARNE !**',
    };
    const p = prefix[e.type];
    if (p) this.discord.post(`${p} ${e.title}\n${e.commentary ?? ''}`);
  }

  /** Réécrit la mémoire narrative (après un moment fort et à chaque bulletin). */
  enqueueStoryUpdate() {
    this.queue.push({ key: 'story-update', priority: 'low', run: () => this.updateStory() });
  }

  async updateStory() {
    const since = this.state.story.updatedAt;
    const fresh = this.state.events.filter((e) => e.createdAt > since && !e.hidden && e.type !== 'idle_comment');
    if (fresh.length === 0) return;
    const facts = fresh
      .slice(-25)
      .map((e) => `- ${formatHourMinute(new Date(e.createdAt), this.tz)} [${e.type}] ${e.title}${e.team ? ` (${e.team})` : ''}`)
      .join('\n');
    const out = await this.narrator.text(storyUpdatePrompt(this.narrativeContext(), facts), LIMITS.story);
    const summary = out.status === 'done' ? out.text : fallbackStorySummary(this.state.events, this.score());
    const updatedAt = this.now().toISOString();
    this.state.story = { summary, updatedAt };
    this.persistence.saveStory(summary, updatedAt);
  }
}

const FALLBACK_KINDS: Record<string, true> = {
  push: true,
  pr_merged: true,
  pr_opened: true,
  branch_created: true,
  objective_done: true,
  deploy: true,
  ci_failed: true,
  deploy_failed: true,
  repo_created: true,
  review_approved: true,
  ci_fixed: true,
  player_entry: true,
  idle_comment: true,
  stat_moment: true,
  fatigue_alert: true,
  flashback: true,
  night_wear: true,
  kickoff: true,
  final_whistle: true,
  energy_max: true,
  prediction_result: true,
};

/** Champs de meta utiles au front (pas de données internes). */
function publicMeta(meta: Record<string, unknown>) {
  const keys = ['commits', 'feat', 'fix', 'revert', 'flashbackEventId', 'flashbackTitle', 'facts', 'predictionId', 'hourLabel', 'branch', 'number', 'raw', 'capped'];
  const out: Record<string, unknown> = {};
  for (const k of keys) if (meta[k] !== undefined) out[k] = meta[k];
  return out;
}
