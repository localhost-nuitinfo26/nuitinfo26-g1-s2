import type { Live } from '../live.js';
import { fallbackText } from '../ai/fallback.js';
import { localParts, MINUTE } from '../lib/time.js';
import { nightState } from '../jobs/nightWindow.js';
import { SCORED_TEAMS, type LiveEvent, type Prediction } from '../domain/types.js';

/**
 * Pronostics, présentés comme des « Interruptions de match ».
 * Questions collectives, résolues automatiquement par les vrais événements.
 */

export const VOTE_WINDOW_MIN = 5;
export const AUTO_OPEN_EVERY_MIN = 45;
export const FATIGUE_OPEN_GAP_MIN = 20;

interface Template {
  id: string;
  question: string;
  options: string[];
  /** Échéance, ou null si le modèle n'est pas disponible maintenant. */
  closesAt(live: Live, now: Date): Date | null;
  /** Réponse déclenchée par un événement réel (sinon null). */
  onEvent(p: Prediction, e: LiveEvent, live: Live): string | null;
  /** Réponse à l'échéance (null = pronostic expiré sans réponse). */
  onExpire(p: Prediction, live: Live): string | null;
}

const countObjectivesSince = (live: Live, since: string) =>
  live.state.events.filter((e) => e.type === 'objective_done' && e.createdAt >= since).length;

const objectiveBucket = (n: number) => (n === 0 ? '0' : n <= 2 ? '1 ou 2' : '3 ou plus');

export const TEMPLATES: Template[] = [
  {
    id: 'next_highlight_15',
    question: 'Prochain moment fort (but, objectif ou déploiement) avant 15 minutes ?',
    options: ['Oui', 'Non'],
    closesAt: (_live, now) => new Date(now.getTime() + 15 * MINUTE),
    onEvent: (_p, e) => (e.isHighlight ? 'Oui' : null),
    onExpire: () => 'Non',
  },
  {
    id: 'deploy_before_3h',
    question: 'Prochain déploiement réussi avant 3h du matin ?',
    options: ['Oui', 'Non'],
    closesAt: (live, now) => {
      const p = localParts(now, live.tz);
      if (p.hour >= 3 && p.hour < 12) return null; // 3h est déjà passée
      const minutesNow = p.hour * 60 + p.minute;
      const until = (3 * 60 - minutesNow + 24 * 60) % (24 * 60);
      if (until < 20) return null;
      return new Date(now.getTime() + until * MINUTE);
    },
    onEvent: (_p, e) => (e.type === 'deploy' ? 'Oui' : null),
    onExpire: () => 'Non',
  },
  {
    id: 'objectives_2h',
    question: "Combien d'objectifs atteints d'ici 2 heures ?",
    options: ['0', '1 ou 2', '3 ou plus'],
    closesAt: (_live, now) => new Date(now.getTime() + 120 * MINUTE),
    onEvent: (p, e, live) => (e.type === 'objective_done' && countObjectivesSince(live, p.opensAt) >= 3 ? '3 ou plus' : null),
    onExpire: (p, live) => objectiveBucket(countObjectivesSince(live, p.opensAt)),
  },
  {
    id: 'next_merge_group',
    question: 'Quel groupe apportera le prochain BUT (merge) à LOCALHOST ?',
    options: SCORED_TEAMS,
    closesAt: (_live, now) => new Date(now.getTime() + 60 * MINUTE),
    onEvent: (_p, e) => (e.type === 'pr_merged' && e.team && SCORED_TEAMS.includes(e.team) ? e.team : null),
    onExpire: () => null,
  },
];

export function currentPrediction(live: Live): Prediction | null {
  let latest: Prediction | null = null;
  for (const p of live.state.predictions.values()) {
    if (p.status === 'open') return p;
    if (!latest || p.id > latest.id) latest = p;
  }
  return latest;
}

export function publicPrediction(p: Prediction | null, now: Date) {
  if (!p) return null;
  const total = Object.values(p.votes).reduce((a, b) => a + b, 0);
  const right = p.answer ? (p.votes[p.answer] ?? 0) : 0;
  return {
    id: p.id,
    question: p.question,
    options: p.options,
    status: p.status,
    answer: p.answer,
    votes: Object.fromEntries(p.options.map((o) => [o, p.votes[o] ?? 0])),
    total,
    percentRight: p.answer && total > 0 ? Math.round((right / total) * 100) : null,
    votingOpen: p.status === 'open' && now < new Date(p.votesCloseAt),
    opensAt: p.opensAt,
    votesCloseAt: p.votesCloseAt,
    closesAt: p.closesAt,
    resolvedAt: p.resolvedAt,
  };
}

export type OpenInput = { templateId: string } | { question: string; options: string[]; durationMin?: number };

export function openPrediction(live: Live, input: OpenInput): Prediction | { error: string } {
  const now = live.now();
  if ([...live.state.predictions.values()].some((p) => p.status === 'open')) return { error: 'Un pronostic est déjà en cours.' };
  let question: string;
  let options: string[];
  let closesAt: Date | null;
  let templateId: string | null = null;
  if ('templateId' in input) {
    const t = TEMPLATES.find((x) => x.id === input.templateId);
    if (!t) return { error: 'Modèle inconnu.' };
    closesAt = t.closesAt(live, now);
    if (!closesAt) return { error: 'Ce pronostic n’est pas disponible à cette heure.' };
    ({ question, options } = t);
    templateId = t.id;
  } else {
    question = input.question;
    options = input.options;
    closesAt = new Date(now.getTime() + (input.durationMin ?? 15) * MINUTE);
  }
  // Démo accélérée (TIME_SCALE > 1) : les durées sont raccourcies d'autant.
  const scale = live.config.timeScale;
  if (scale !== 1) closesAt = new Date(now.getTime() + (closesAt.getTime() - now.getTime()) / scale);
  if (closesAt > live.window.end && nightState(live.window, now) !== 'ended') closesAt = live.window.end;
  if ((closesAt.getTime() - now.getTime()) * scale < 2 * MINUTE) return { error: 'Trop près de la fin de la nuit.' };
  const votesClose = new Date(Math.min(now.getTime() + (VOTE_WINDOW_MIN * MINUTE) / scale, closesAt.getTime()));
  const p: Prediction = {
    id: live.state.nextId('prediction'),
    templateId,
    question,
    options,
    status: 'open',
    answer: null,
    opensAt: now.toISOString(),
    votesCloseAt: votesClose.toISOString(),
    closesAt: closesAt.toISOString(),
    resolvedAt: null,
    votes: {},
    meta: {},
  };
  live.state.predictions.set(p.id, p);
  live.persistence.savePrediction(p);
  live.sse.broadcast('prediction.opened', publicPrediction(p, now));
  live.discord.post(`🔮 **Interruption de match !** ${question}\nVotez : ${options.join(' / ')}`);
  return p;
}

export type VoteResult = { ok: true; prediction: ReturnType<typeof publicPrediction> } | { ok: false; status: number; error: string };

export function votePrediction(live: Live, id: number, option: string, voter: string): VoteResult {
  const p = live.state.predictions.get(id);
  const now = live.now();
  if (!p) return { ok: false, status: 404, error: 'Pronostic introuvable.' };
  if (p.status !== 'open' || now >= new Date(p.votesCloseAt)) return { ok: false, status: 409, error: 'Les votes sont clos.' };
  if (!p.options.includes(option)) return { ok: false, status: 400, error: 'Option invalide.' };
  const voters = live.state.predictionVoters.get(id) ?? new Set<string>();
  if (voters.has(voter)) return { ok: false, status: 409, error: 'Vous avez déjà voté.' };
  voters.add(voter);
  live.state.predictionVoters.set(id, voters);
  p.votes[option] = (p.votes[option] ?? 0) + 1;
  live.persistence.savePredictionVote(id, option, voter);
  const pub = publicPrediction(p, now);
  live.sse.broadcast('prediction.updated', pub);
  return { ok: true, prediction: pub };
}

export function resolvePrediction(live: Live, p: Prediction, answer: string | null) {
  const now = live.now();
  p.status = answer ? 'resolved' : 'expired';
  p.answer = answer;
  p.resolvedAt = now.toISOString();
  live.persistence.savePrediction(p);
  const pub = publicPrediction(p, now)!;
  live.sse.broadcast('prediction.resolved', pub);
  const result = answer
    ? `Réponse : ${answer}. ${pub.total > 0 ? `${pub.percentRight} % du public avait vu juste (${pub.total} vote${pub.total > 1 ? 's' : ''}).` : 'Personne n’avait voté.'}`
    : 'Pas de réponse avant la fin du temps imparti.';
  live.createEvent({
    source: 'community',
    type: 'prediction_result',
    title: p.question,
    commentary: fallbackText('prediction_result', { title: p.question, stat: result }, live.random),
    commentaryStatus: 'fallback',
    meta: { predictionId: p.id, facts: result },
  });
}

/** Branche la résolution automatique sur les vrais événements. */
export function registerPredictionHooks(live: Live) {
  live.onEvent((e) => {
    if (e.type === 'prediction_result') return;
    for (const p of live.state.predictions.values()) {
      if (p.status !== 'open' || !p.templateId) continue;
      const t = TEMPLATES.find((x) => x.id === p.templateId);
      const answer = t?.onEvent(p, e, live);
      if (answer) resolvePrediction(live, p, answer);
    }
  });
}

/** Chaque minute : échéances, puis ouverture automatique si besoin. */
export function tickPredictions(live: Live, now: Date) {
  for (const p of live.state.predictions.values()) {
    if (p.status !== 'open' || now < new Date(p.closesAt)) continue;
    const t = p.templateId ? TEMPLATES.find((x) => x.id === p.templateId) : undefined;
    resolvePrediction(live, p, t ? t.onExpire(p, live) : null);
  }
  maybeAutoOpen(live, now, 'periodic');
}

export function maybeAutoOpen(live: Live, now: Date, reason: 'periodic' | 'fatigue'): Prediction | null {
  if (nightState(live.window, now) !== 'live') return null;
  if ([...live.state.predictions.values()].some((p) => p.status === 'open')) return null;
  const last = live.state.getSetting('prediction_last_auto');
  const gapMin = reason === 'fatigue' ? FATIGUE_OPEN_GAP_MIN : AUTO_OPEN_EVERY_MIN;
  if (last && ((now.getTime() - Date.parse(last)) / MINUTE) * live.config.timeScale < gapMin) return null;
  if (!last && reason === 'periodic' && ((now.getTime() - live.window.start.getTime()) / MINUTE) * live.config.timeScale < 20) return null;
  const candidates = TEMPLATES.filter((t) => t.closesAt(live, now) !== null);
  const recent = [...live.state.predictions.values()].slice(-2).map((p) => p.templateId);
  const fresh = candidates.filter((t) => !recent.includes(t.id));
  const pool = fresh.length ? fresh : candidates;
  if (!pool.length) return null;
  const t = pool[Math.floor(live.random() * pool.length)];
  const p = openPrediction(live, { templateId: t.id });
  if ('error' in p) return null;
  live.setSetting('prediction_last_auto', now.toISOString());
  return p;
}
