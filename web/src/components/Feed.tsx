import { memo, useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { LiveEvent, TeamInfo } from '../lib/types';
import { hourMinute, TONE_CLASSES, TYPE_META, teamColor } from '../lib/format';
import { api } from '../lib/api';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { PlayBadge } from './PhotoWall';

/** Effet machine à écrire, uniquement pour un commentaire qui arrive en direct. */
export function Typewriter({ text, animate }: { text: string; animate: boolean }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(animate && !reduced ? 0 : text.length);
  useEffect(() => {
    if (!animate || reduced) {
      setShown(text.length);
      return;
    }
    setShown(0);
    const step = Math.max(1, Math.round(text.length / 90));
    const t = setInterval(() => {
      setShown((n) => {
        if (n >= text.length) {
          clearInterval(t);
          return n;
        }
        return n + step;
      });
    }, 22);
    return () => clearInterval(t);
  }, [text, animate, reduced]);
  const done = shown >= text.length;
  return (
    <>
      <span aria-hidden={!done}>{text.slice(0, shown)}</span>
      {!done && <span className="caret ml-0.5 inline-block h-4 w-1.5 translate-y-0.5 bg-gold-300" aria-hidden />}
      {!done && <span className="sr-only">{text}</span>}
    </>
  );
}

function Reactions({ event, emojis, interactive }: { event: LiveEvent; emojis: string[]; interactive: boolean }) {
  const [mine, setMine] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const react = async (emoji: string) => {
    if (mine.has(emoji)) return;
    setMine((s) => new Set(s).add(emoji));
    try {
      await api.post(`/api/events/${event.id}/reactions`, { emoji });
    } catch (e) {
      setError((e as Error).message);
      setTimeout(() => setError(null), 2000);
    }
  };
  const any = emojis.some((e) => event.reactions[e]);
  if (!interactive && !any) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5">
      {emojis.map((emoji) => {
        const count = event.reactions[emoji] ?? 0;
        if (!interactive && !count) return null;
        return (
          <button
            key={emoji}
            onClick={() => react(emoji)}
            disabled={!interactive}
            aria-label={`Réagir ${emoji} (${count})`}
            aria-pressed={mine.has(emoji)}
            className={`focus-ring flex items-center gap-1 rounded-full px-2 py-0.5 text-sm transition ${
              mine.has(emoji) ? 'bg-gold-400/25 ring-1 ring-gold-400/60' : 'bg-white/5 hover:bg-white/10'
            } ${count ? '' : 'opacity-60 hover:opacity-100'}`}
          >
            <span aria-hidden>{emoji}</span>
            <AnimatePresence mode="popLayout" initial={false}>
              {count > 0 && (
                <motion.span key={count} initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 8, opacity: 0 }} className="text-xs tabular-nums text-white/80">
                  {count}
                </motion.span>
              )}
            </AnimatePresence>
          </button>
        );
      })}
      {error && <span className="text-xs text-bug-400">{error}</span>}
    </div>
  );
}

interface CardProps {
  event: LiveEvent;
  teams: TeamInfo[];
  tz: string;
  emojis: string[];
  isNew: boolean;
  interactive: boolean;
  large?: boolean;
  onPhoto?: (event: LiveEvent) => void;
}

export const EventCard = memo(function EventCard({ event, teams, tz, emojis, isNew, interactive, large, onPhoto }: CardProps) {
  const meta = TYPE_META[event.type] ?? { icon: '•', label: event.type, tone: 'slate' };
  const tone = TONE_CLASSES[meta.tone];
  const bulletin = event.type === 'bulletin';
  return (
    <article className={`relative overflow-hidden rounded-2xl border p-4 ${tone} ${bulletin ? 'ring-1 ring-gold-400/30' : ''}`} aria-label={`${meta.label} : ${event.title}`}>
      {bulletin && <div className="absolute top-0 right-0 rounded-bl-xl bg-gold-400 px-3 py-1 font-display text-sm tracking-wider text-night-950">Édition spéciale</div>}
      <div className="flex items-start gap-3">
        <div className={`grid shrink-0 place-items-center rounded-xl bg-night-950/60 ${large ? 'h-14 w-14 text-3xl' : 'h-11 w-11 text-2xl'}`} aria-hidden>
          {meta.icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-white/55">
            <span className={`font-bold tracking-wide uppercase ${meta.tone === 'gold' ? 'text-gold-300' : meta.tone === 'red' ? 'text-bug-400' : meta.tone === 'green' ? 'text-emerald-300' : 'text-white/70'}`}>{meta.label}</span>
            <time dateTime={event.createdAt}>{hourMinute(event.createdAt, tz)}</time>
            {event.team && event.team !== 'REGIE' && (
              <span className="flex items-center gap-1">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: teamColor(teams, event.team) }} aria-hidden />
                {event.team}
              </span>
            )}
            {event.actor && <span>· {event.actor}</span>}
            {event.pointsTeam > 0 && <span className="rounded bg-gold-400/20 px-1.5 font-bold text-gold-300">+{event.pointsTeam} LOCALHOST</span>}
            {event.pointsAdversary > 0 && <span className="rounded bg-bug-500/20 px-1.5 font-bold text-bug-400">+{event.pointsAdversary} adversaire</span>}
          </div>
          <h3 className={`mt-1 font-semibold break-words text-white ${large ? 'text-2xl' : 'text-base'}`}>{bulletin ? event.title : event.type === 'photo' ? '' : event.title}</h3>
          {event.photoUrl && (
            <button onClick={() => onPhoto?.(event)} className="focus-ring relative mt-2 block w-full overflow-hidden rounded-xl" aria-label={event.videoUrl ? 'Lire la vidéo' : 'Agrandir la photo'}>
              <img src={event.photoUrl} alt={event.commentary ?? 'Photo de la nuit'} loading="lazy" className="max-h-96 w-full object-cover transition hover:scale-[1.02]" />
              {event.videoUrl && <PlayBadge size={28} />}
            </button>
          )}
          <p className={`mt-1.5 leading-relaxed ${bulletin ? 'text-white/90' : 'text-white/80'} ${large ? 'text-xl' : 'text-[0.95rem]'}`}>
            {event.commentary ? (
              <Typewriter text={event.commentary} animate={isNew} />
            ) : (
              <span className="text-white/40 italic">Le commentateur prépare son analyse…</span>
            )}
          </p>
          <Reactions event={event} emojis={emojis} interactive={interactive} />
        </div>
      </div>
    </article>
  );
});

interface FeedProps {
  events: LiveEvent[];
  teams: TeamInfo[];
  tz: string;
  emojis: string[];
  newIds: Set<number>;
  interactive?: boolean;
  large?: boolean;
  limit?: number;
  onPhoto?: (event: LiveEvent) => void;
  onLoadMore?: () => Promise<boolean>;
}

export function Feed({ events, teams, tz, emojis, newIds, interactive = true, large, limit, onPhoto, onLoadMore }: FeedProps) {
  const reduced = useReducedMotion();
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const list = limit ? events.slice(0, limit) : events;
  return (
    <section aria-label="Fil du direct">
      <ol className="space-y-3" aria-live="polite" aria-relevant="additions">
        <AnimatePresence initial={false}>
          {list.map((e) => (
            <motion.li
              key={e.id}
              layout={!reduced}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: -24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            >
              <EventCard event={e} teams={teams} tz={tz} emojis={emojis} isNew={newIds.has(e.id)} interactive={interactive} large={large} onPhoto={onPhoto} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ol>
      {list.length === 0 && <p className="panel p-6 text-center text-white/60">Le direct démarre bientôt. Restez avec nous 🌙</p>}
      {onLoadMore && hasMore && list.length >= 20 && (
        <button
          className="focus-ring mx-auto mt-4 block rounded-xl bg-white/5 px-4 py-2 text-sm text-white/70 hover:bg-white/10"
          disabled={loading}
          onClick={async () => {
            setLoading(true);
            setHasMore(await onLoadMore());
            setLoading(false);
          }}
        >
          {loading ? 'Chargement…' : 'Voir les moments précédents'}
        </button>
      )}
    </section>
  );
}
