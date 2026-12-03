import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Timer } from 'lucide-react';
import type { Prediction } from '../lib/types';
import { api } from '../lib/api';
import { duration } from '../lib/format';

const VOTED_KEY = 'nuit-predictions-votes';

function loadVotes(): Record<number, string> {
  try {
    return JSON.parse(localStorage.getItem(VOTED_KEY) ?? '{}');
  } catch {
    return {};
  }
}

/** « Interruption de match » : un pronostic collectif avec compte à rebours et résultats en barres. */
export function PredictionCard({ prediction, now, interactive = true }: { prediction: Prediction; now: Date; interactive?: boolean }) {
  const [voted, setVoted] = useState<string | null>(() => loadVotes()[prediction.id] ?? null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setVoted(loadVotes()[prediction.id] ?? null), [prediction.id]);

  const votingOpen = prediction.status === 'open' && now < new Date(prediction.votesCloseAt);
  const deadline = new Date(prediction.status === 'open' && votingOpen ? prediction.votesCloseAt : prediction.closesAt);
  const remaining = deadline.getTime() - now.getTime();
  const showResults = !votingOpen || voted || !interactive;

  const vote = async (option: string) => {
    setError(null);
    try {
      await api.post(`/api/predictions/${prediction.id}/vote`, { option });
      setVoted(option);
      localStorage.setItem(VOTED_KEY, JSON.stringify({ ...loadVotes(), [prediction.id]: option }));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: -16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      className="panel relative overflow-hidden border-violet-400/40 p-4"
      aria-labelledby={`pred-${prediction.id}`}
    >
      <div className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-violet-400 to-gold-400" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-display text-lg tracking-wider text-violet-300">🔮 Interruption de match</span>
        {prediction.status === 'open' ? (
          <span className="flex items-center gap-1 text-sm text-white/70 tabular-nums">
            <Timer size={14} aria-hidden /> {votingOpen ? `Votes : ${duration(remaining)}` : `Verdict dans ${duration(remaining)}`}
          </span>
        ) : (
          <span className="text-sm text-white/60">{prediction.status === 'resolved' ? 'Terminé' : 'Expiré'}</span>
        )}
      </div>
      <h2 id={`pred-${prediction.id}`} className="mt-2 text-lg font-semibold text-white">
        {prediction.question}
      </h2>
      <div className="mt-3 space-y-2">
        {prediction.options.map((o) => {
          const count = prediction.votes[o] ?? 0;
          const pct = prediction.total ? Math.round((count / prediction.total) * 100) : 0;
          const correct = prediction.answer === o;
          if (!showResults)
            return (
              <button key={o} onClick={() => vote(o)} className="focus-ring w-full rounded-xl bg-white/5 px-4 py-2.5 text-left font-semibold ring-1 ring-white/10 transition hover:bg-violet-400/20 hover:ring-violet-300/50">
                {o}
              </button>
            );
          return (
            <div key={o} className={`relative overflow-hidden rounded-xl px-4 py-2 ring-1 ${correct ? 'ring-emerald-400/70' : 'ring-white/10'}`}>
              <motion.div className={`absolute inset-y-0 left-0 ${correct ? 'bg-emerald-400/25' : 'bg-violet-400/20'}`} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.8 }} />
              <div className="relative flex justify-between gap-2">
                <span className="font-semibold">
                  {o} {correct && '✅'} {voted === o && <span className="text-xs text-white/60">(votre choix)</span>}
                </span>
                <span className="tabular-nums text-white/80">{pct} %</span>
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-white/50" aria-live="polite">
        {error ??
          (prediction.status === 'resolved' && prediction.percentRight !== null
            ? `${prediction.percentRight} % du public avait vu juste (${prediction.total} votes).`
            : `${prediction.total} vote${prediction.total > 1 ? 's' : ''}`)}
      </p>
    </motion.section>
  );
}
