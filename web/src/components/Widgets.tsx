import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Megaphone, Newspaper, X } from 'lucide-react';
import type { Bulletin, Candidate, Encouragement, NightInfo, Rules } from '../lib/types';
import { api } from '../lib/api';
import { duration, hourMinute } from '../lib/format';
import { Moon } from './MissionPanel';

/** Carte « édition spéciale » du dernier journal de la nuit. */
export function BulletinCard({ bulletin, tz, large }: { bulletin: Bulletin; tz: string; large?: boolean }) {
  return (
    <section className="panel relative overflow-hidden p-5" aria-labelledby="bulletin-title">
      <div className="absolute inset-x-0 top-0 flex items-center justify-between bg-gold-400 px-4 py-1 font-display tracking-widest text-night-950">
        <span>Édition spéciale</span>
        <span>{hourMinute(bulletin.createdAt, tz)}</span>
      </div>
      <h2 id="bulletin-title" className={`mt-7 flex items-center gap-2 font-display text-gold-300 ${large ? 'text-5xl' : 'text-2xl'}`}>
        <Newspaper size={large ? 36 : 20} aria-hidden /> Le point de {bulletin.hourLabel ?? hourMinute(bulletin.createdAt, tz).split('h')[0] + 'h'}
      </h2>
      <p className={`mt-2 leading-relaxed text-white/90 ${large ? 'text-2xl' : 'text-sm'}`}>{bulletin.content}</p>
    </section>
  );
}

/** Ticker en bas d'écran : chiffres réels et encouragements du public. */
export function Ticker({ lines, cheers }: { lines: string[]; cheers: { id: string; text: string }[] }) {
  const items = [...lines, ...cheers.map((c) => c.text)];
  if (items.length === 0) items.push('🌙 La Nuit en Direct · LOCALHOST contre la Fatigue et les Bugs', 'One Team. One Mission. One Story.');
  const doubled = [...items, ...items];
  return (
    <div className="ticker fixed inset-x-0 bottom-0 z-30 overflow-hidden border-t border-gold-400/30 bg-night-950/95 backdrop-blur" role="marquee" aria-label="Chiffres de la nuit">
      <div className="flex items-center">
        <span className="z-10 shrink-0 bg-gold-400 px-3 py-2 font-display tracking-widest text-night-950">EN CHIFFRES</span>
        <div className="overflow-hidden">
          <div className="ticker-track flex w-max gap-10 py-2 pl-6 whitespace-nowrap text-sm text-white/85" style={{ ['--ticker-duration' as string]: `${Math.max(30, items.length * 7)}s` }}>
            {doubled.map((t, i) => (
              <span key={i} aria-hidden={i >= items.length}>
                {t}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Encouragements({ presets }: { presets: Encouragement[] }) {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const send = async (id: string) => {
    setBusy(true);
    try {
      await api.post('/api/encouragements', { presetId: id });
      setStatus('Encouragement envoyé ! 🙌');
    } catch (e) {
      setStatus((e as Error).message);
    }
    setTimeout(() => setStatus(null), 2500);
    setTimeout(() => setBusy(false), 1500);
  };
  return (
    <section className="panel p-4" aria-labelledby="cheer-title">
      <h2 id="cheer-title" className="flex items-center gap-2 font-display text-2xl">
        <Megaphone size={20} className="text-gold-400" aria-hidden /> Encouragez l’équipe
      </h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {presets.map((p) => (
          <motion.button
            key={p.id}
            whileTap={{ scale: 0.95 }}
            disabled={busy}
            onClick={() => send(p.id)}
            className="focus-ring rounded-full bg-white/5 px-3 py-1.5 text-sm ring-1 ring-white/10 transition hover:bg-gold-400/15 hover:ring-gold-400/40 disabled:opacity-50"
          >
            {p.text} <span className="ml-1 text-xs text-white/50 tabular-nums">{p.count}</span>
          </motion.button>
        ))}
      </div>
      <p className="mt-2 h-5 text-sm text-gold-300" aria-live="polite">
        {status}
      </p>
    </section>
  );
}

export function RulesModal({ rules, open, onClose }: { rules: Rules; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} className="m-auto w-[min(640px,92vw)] rounded-2xl border border-gold-400/30 bg-night-900 p-0 text-white backdrop:bg-night-950/80" aria-labelledby="rules-title">
      <div className="p-6">
        <div className="flex items-start justify-between">
          <h2 id="rules-title" className="font-display text-4xl text-gold-300">
            Règles du match
          </h2>
          <button onClick={onClose} className="focus-ring rounded-lg p-2 hover:bg-white/10" aria-label="Fermer">
            <X size={20} />
          </button>
        </div>
        <p className="mt-1 text-white/70">LOCALHOST (G1 + G2 + G3, une seule équipe) affronte la Fatigue et les Bugs.</p>
        <h3 className="mt-4 font-display text-2xl text-white">Points pour LOCALHOST</h3>
        <ul className="mt-1 space-y-1 text-sm">
          {rules.team.map((r) => (
            <li key={r.label} className="flex justify-between gap-4 border-b border-white/5 py-1">
              <span>{r.label}</span>
              <span className="shrink-0 font-semibold text-gold-300">{r.points}</span>
            </li>
          ))}
        </ul>
        <h3 className="mt-4 font-display text-2xl text-bug-400">Points pour la Fatigue et les Bugs</h3>
        <ul className="mt-1 space-y-1 text-sm">
          {rules.adversary.map((r) => (
            <li key={r.label} className="flex justify-between gap-4 border-b border-white/5 py-1">
              <span>{r.label}</span>
              <span className="shrink-0 font-semibold text-bug-400">{r.points}</span>
            </li>
          ))}
        </ul>
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-white/70">
          {rules.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-white/50">Tous les événements racontés sont réels et vérifiables : commits, pull requests, objectifs, déploiements, photos validées par l’équipe.</p>
      </div>
    </dialog>
  );
}

/** Mode « avant-match » : compte à rebours géant jusqu'au coup d'envoi. */
export function Countdown({ night, now }: { night: NightInfo; now: Date }) {
  const remaining = Date.parse(night.start) - now.getTime();
  return (
    <section className="panel relative overflow-hidden p-8 text-center" aria-live="polite">
      <div className="mx-auto mb-2 w-fit">
        <Moon progress={0} size={56} />
      </div>
      <p className="font-display text-2xl tracking-widest text-white/70">Coup d’envoi dans</p>
      <p className="font-display text-7xl text-gold-300 tabular-nums drop-shadow-[0_0_30px_rgba(245,197,66,0.4)] sm:text-9xl">{duration(remaining)}</p>
      <p className="mt-2 text-white/70">
        {hourMinute(night.start, night.tz)} à Nouakchott · LOCALHOST contre la Fatigue et les Bugs
      </p>
    </section>
  );
}

/** Votes de fin de nuit : MVP de LOCALHOST et moment marquant. */
export function FinalVotes({ mvp, moments }: { mvp: Candidate[]; moments: Candidate[] }) {
  const [done, setDone] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem('nuit-final-votes') ?? '{}');
    } catch {
      return {};
    }
  });
  const [error, setError] = useState<string | null>(null);
  const vote = async (kind: 'mvp' | 'moment', choice: string) => {
    setError(null);
    try {
      await api.post('/api/final-votes', { kind, choice });
      const next = { ...done, [kind]: choice };
      setDone(next);
      localStorage.setItem('nuit-final-votes', JSON.stringify(next));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const block = (kind: 'mvp' | 'moment', title: string, list: Candidate[]) => (
    <div>
      <h3 className="font-display text-xl text-white">{title}</h3>
      {done[kind] ? (
        <p className="mt-1 text-sm text-emerald-300">Merci, votre vote est enregistré ✅ Résultat au coup de sifflet final.</p>
      ) : (
        <div className="thin-scroll mt-2 flex max-h-56 flex-col gap-1.5 overflow-y-auto pr-1">
          {list.length === 0 && <p className="text-sm text-white/50">Aucun candidat pour l’instant.</p>}
          {list.map((c) => (
            <button key={c.id} onClick={() => vote(kind, c.id)} className="focus-ring rounded-lg bg-white/5 px-3 py-2 text-left text-sm ring-1 ring-white/10 hover:bg-gold-400/15">
              {c.label} {c.team && kind === 'mvp' && <span className="text-xs text-white/50">({c.team})</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
  return (
    <section className="panel border-gold-400/40 p-4" aria-labelledby="votes-title">
      <h2 id="votes-title" className="font-display text-2xl text-gold-300">
        🗳️ Votes de fin de nuit
      </h2>
      <p className="text-sm text-white/60">Un vote par catégorie. Les résultats seront annoncés dans le résumé de la nuit.</p>
      <div className="mt-3 grid gap-4">
        {block('mvp', 'MVP de LOCALHOST', mvp)}
        {block('moment', 'Moment marquant de la nuit', moments)}
      </div>
      {error && (
        <p className="mt-2 text-sm text-bug-400" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
