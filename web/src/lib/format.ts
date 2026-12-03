import type { EventType, TeamId, TeamInfo } from './types';

export const DEFAULT_TZ = 'Africa/Nouakchott';

const cache = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string, opts: Intl.DateTimeFormatOptions) {
  const key = `${tz}|${JSON.stringify(opts)}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat('fr-FR', { timeZone: tz, ...opts });
    cache.set(key, f);
  }
  return f;
}

/** « 4h12 » à l'heure de Nouakchott. */
export function hourMinute(iso: string | Date, tz = DEFAULT_TZ): string {
  const parts = fmt(tz, { hour: 'numeric', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
  const h = parts.find((p) => p.type === 'hour')?.value ?? '0';
  const m = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${Number(h)}h${m}`;
}

/** « 04:12:09 » */
export function clock(date: Date, tz = DEFAULT_TZ): string {
  return fmt(tz, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(date);
}

export function duration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

export function timeAgo(iso: string, now = Date.now()): string {
  const min = Math.floor((now - Date.parse(iso)) / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  return `il y a ${h} h ${min % 60 ? `${min % 60} min` : ''}`.trim();
}

export function teamColor(teams: TeamInfo[], team: TeamId | 'LOCALHOST' | null | undefined): string {
  if (!team || team === 'LOCALHOST') return '#8aa0ff';
  return teams.find((t) => t.id === team)?.color ?? '#8aa0ff';
}

export const TYPE_META: Record<EventType, { icon: string; label: string; tone: 'gold' | 'blue' | 'red' | 'green' | 'violet' | 'slate' }> = {
  push: { icon: '⚽', label: 'Push', tone: 'blue' },
  pr_opened: { icon: '📨', label: 'Pull request', tone: 'slate' },
  pr_merged: { icon: '🎯', label: 'BUT !', tone: 'gold' },
  branch_created: { icon: '🌿', label: 'Nouvelle branche', tone: 'slate' },
  objective_done: { icon: '✅', label: 'Objectif atteint', tone: 'green' },
  deploy: { icon: '🚀', label: 'But en lucarne', tone: 'gold' },
  ci_failed: { icon: '🐛', label: 'Les Bugs marquent', tone: 'red' },
  deploy_failed: { icon: '🐛', label: 'Déploiement raté', tone: 'red' },
  repo_created: { icon: '🏟️', label: 'Nouveau terrain', tone: 'slate' },
  review_approved: { icon: '🤝', label: 'Passe décisive', tone: 'blue' },
  ci_fixed: { icon: '💪', label: 'LOCALHOST égalise', tone: 'green' },
  player_entry: { icon: '👟', label: 'Entrée en jeu', tone: 'slate' },
  photo: { icon: '📸', label: 'Photo', tone: 'violet' },
  bulletin: { icon: '📰', label: 'Journal de la nuit', tone: 'gold' },
  idle_comment: { icon: '🌙', label: 'Ambiance', tone: 'slate' },
  stat_moment: { icon: '📊', label: 'Moment Stat', tone: 'blue' },
  fatigue_alert: { icon: '😴', label: 'Alerte Fatigue', tone: 'red' },
  flashback: { icon: '⏪', label: 'Flashback', tone: 'violet' },
  night_wear: { icon: '🌙', label: 'La nuit use', tone: 'red' },
  kickoff: { icon: '📣', label: "Coup d'envoi", tone: 'gold' },
  final_whistle: { icon: '🏁', label: 'Coup de sifflet final', tone: 'gold' },
  energy_max: { icon: '⚡', label: 'Énergie maximale', tone: 'green' },
  prediction_result: { icon: '🔮', label: 'Pronostic', tone: 'violet' },
  announcement: { icon: '📣', label: 'Annonce', tone: 'gold' },
};

export const TONE_CLASSES: Record<string, string> = {
  gold: 'border-gold-400/50 bg-gradient-to-br from-gold-400/15 to-night-800/60',
  blue: 'border-sky-400/20 bg-night-800/60',
  red: 'border-bug-400/40 bg-gradient-to-br from-bug-500/12 to-night-800/60',
  green: 'border-emerald-400/40 bg-gradient-to-br from-emerald-400/12 to-night-800/60',
  violet: 'border-violet-400/30 bg-gradient-to-br from-violet-400/10 to-night-800/60',
  slate: 'border-white/10 bg-night-800/50',
};
