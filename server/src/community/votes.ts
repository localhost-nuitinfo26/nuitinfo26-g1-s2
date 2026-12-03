import type { Live } from '../live.js';
import { finalVotesOpen } from '../jobs/nightWindow.js';
import type { FinalVoteKind } from '../domain/types.js';

/** Votes de fin de nuit : MVP de LOCALHOST et moment marquant, pendant les 90 dernières minutes. */

export function momentCandidates(live: Live) {
  return live.state.events
    .filter((e) => e.isHighlight && !e.hidden)
    .slice(-30)
    .map((e) => ({ id: String(e.id), label: e.title, type: e.type, team: e.team, createdAt: e.createdAt }));
}

export function mvpCandidates(live: Live) {
  return live.teams.members.map((m) => ({ id: m.id, label: m.display, team: m.team }));
}

export function finalVoteTallies(live: Live) {
  const tally = (kind: FinalVoteKind) =>
    [...live.state.finalVotes[kind].entries()].map(([choice, count]) => ({ choice, count })).sort((a, b) => b.count - a.count);
  return { mvp: tally('mvp'), moment: tally('moment') };
}

export function finalVoteWinners(live: Live) {
  const t = finalVoteTallies(live);
  const mvp = t.mvp[0] ? mvpCandidates(live).find((m) => m.id === t.mvp[0].choice) : undefined;
  const momentEvent = t.moment[0] ? live.state.eventsById.get(Number(t.moment[0].choice)) : undefined;
  return {
    mvp: mvp ? { ...mvp, votes: t.mvp[0].count } : null,
    moment: momentEvent ? { id: momentEvent.id, label: momentEvent.title, votes: t.moment[0].count } : null,
  };
}

export type FinalVoteResult = { ok: true } | { ok: false; status: number; error: string };

export function castFinalVote(live: Live, kind: FinalVoteKind, choice: string, voter: string): FinalVoteResult {
  if (!finalVotesOpen(live.window, live.now())) return { ok: false, status: 403, error: 'Les votes ouvrent pendant les 90 dernières minutes de la nuit.' };
  const valid = kind === 'mvp' ? mvpCandidates(live).some((m) => m.id === choice) : momentCandidates(live).some((m) => m.id === choice);
  if (!valid) return { ok: false, status: 400, error: 'Choix invalide.' };
  const key = `${kind}:${voter}`;
  if (live.state.finalVoters.has(key)) return { ok: false, status: 409, error: 'Vous avez déjà voté dans cette catégorie.' };
  live.state.finalVoters.add(key);
  const m = live.state.finalVotes[kind];
  m.set(choice, (m.get(choice) ?? 0) + 1);
  live.persistence.saveFinalVote(kind, choice, voter);
  live.sse.broadcast('votes.updated', { total: { mvp: sum(live.state.finalVotes.mvp), moment: sum(live.state.finalVotes.moment) } });
  return { ok: true };
}

const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);
