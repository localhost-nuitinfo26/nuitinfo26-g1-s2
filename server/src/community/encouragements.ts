import type { Live } from '../live.js';
import { ENERGY } from '../domain/energy.js';
import { Cooldown } from '../lib/cooldown.js';

/** Messages prédéfinis : pas de texte libre, donc rien à modérer. */
export const ENCOURAGEMENT_PRESETS = [
  { id: 'allez', text: 'Allez LOCALHOST ! 💪' },
  { id: 'bug', text: 'Encore un bug et au lit ! 🐛' },
  { id: 'eau', text: "Pensez à boire de l'eau 💧" },
  { id: 'avec-vous', text: 'On est avec vous ! 🌙' },
  { id: 'cafe', text: 'Pause café méritée ☕' },
] as const;

export const REACTION_EMOJIS = ['🔥', '😂', '👏', '☕', '😴', '🚀'] as const;

export const ENCOURAGEMENT_COOLDOWN_MS = 15_000;
export const REACTION_COOLDOWN_MS = 1_500;

export function encouragementCounts(live: Live) {
  return ENCOURAGEMENT_PRESETS.map((p) => ({ ...p, count: live.state.encouragements.get(p.id)?.count ?? 0 }));
}

export class Community {
  readonly energyCooldown = new Cooldown(ENERGY.publicCooldownMs);
  readonly encouragementCooldown = new Cooldown(ENCOURAGEMENT_COOLDOWN_MS);
  readonly reactionCooldown = new Cooldown(REACTION_COOLDOWN_MS);
  /** Une même réaction (visiteur, événement, emoji) ne compte qu'une fois. */
  private reacted = new Set<string>();

  constructor(private live: Live) {}

  giveEnergy(voter: string): { ok: true; value: number } | { ok: false; retryAfterMs: number } {
    const now = this.live.now().getTime();
    if (!this.energyCooldown.take(voter, now)) return { ok: false, retryAfterMs: this.energyCooldown.retryAfterMs(voter, now) };
    this.live.setSetting('energy_clicks', String(this.live.energyClicks() + 1));
    this.live.addEnergy(ENERGY.publicClick, 'public');
    return { ok: true, value: this.live.state.energy };
  }

  encourage(voter: string, presetId: string, via: 'site' | 'discord' = 'site'): { ok: true } | { ok: false; status: number; error: string } {
    const preset = ENCOURAGEMENT_PRESETS.find((p) => p.id === presetId);
    if (!preset) return { ok: false, status: 400, error: 'Encouragement inconnu.' };
    const now = this.live.now();
    if (!this.encouragementCooldown.take(voter, now.getTime())) return { ok: false, status: 429, error: 'Doucement ! Un encouragement toutes les 15 secondes.' };
    const prev = this.live.state.encouragements.get(preset.id)?.count ?? 0;
    const entry = { count: prev + 1, lastAt: now.toISOString() };
    this.live.state.encouragements.set(preset.id, entry);
    this.live.persistence.saveEncouragement(preset.id, entry.count, entry.lastAt);
    this.live.sse.broadcast('encouragement', { id: preset.id, text: preset.text, count: entry.count, at: entry.lastAt, via });
    this.live.addEnergy(ENERGY.encouragement, 'encouragement');
    return { ok: true };
  }

  react(voter: string, eventId: number, emoji: string): { ok: true; reactions: Record<string, number> } | { ok: false; status: number; error: string } {
    if (!(REACTION_EMOJIS as readonly string[]).includes(emoji)) return { ok: false, status: 400, error: 'Emoji non autorisé.' };
    const e = this.live.state.eventsById.get(eventId);
    if (!e || e.hidden) return { ok: false, status: 404, error: 'Événement introuvable.' };
    const key = `${voter}:${eventId}:${emoji}`;
    if (this.reacted.has(key)) return { ok: false, status: 409, error: 'Déjà réagi.' };
    if (!this.reactionCooldown.take(voter, this.live.now().getTime())) return { ok: false, status: 429, error: 'Trop rapide !' };
    this.reacted.add(key);
    const rec = this.live.state.reactions.get(eventId) ?? {};
    rec[emoji] = (rec[emoji] ?? 0) + 1;
    this.live.state.reactions.set(eventId, rec);
    this.live.persistence.saveReaction(eventId, emoji, rec[emoji]);
    this.live.sse.broadcast('reactions.updated', { eventId, reactions: rec });
    return { ok: true, reactions: rec };
  }
}
