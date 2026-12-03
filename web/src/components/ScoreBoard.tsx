import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useSpring, useTransform } from 'motion/react';
import { BookOpen, Eye, Mic, MicOff, Volume2, VolumeX, WifiOff } from 'lucide-react';
import type { Contribution, NightInfo, Score, TeamInfo } from '../lib/types';
import { clock, teamColor } from '../lib/format';
import { useReducedMotion } from '../hooks/useReducedMotion';

/** Nombre qui s'anime quand il change, avec un petit flash. */
export function AnimatedNumber({ value, className = '' }: { value: number; className?: string }) {
  const reduced = useReducedMotion();
  const spring = useSpring(value, { stiffness: 90, damping: 18 });
  const display = useTransform(spring, (v) => Math.round(v).toString());
  const [flash, setFlash] = useState(false);
  const prev = useRef(value);
  useEffect(() => {
    if (reduced) spring.jump(value);
    else spring.set(value);
    if (value !== prev.current) {
      setFlash(true);
      const t = setTimeout(() => setFlash(false), 900);
      prev.current = value;
      return () => clearTimeout(t);
    }
  }, [value, spring, reduced]);
  return (
    <motion.span className={`${className} inline-block tabular-nums transition-colors duration-700 ${flash ? 'text-white drop-shadow-[0_0_18px_rgba(245,197,66,0.9)]' : ''}`}>
      {display}
    </motion.span>
  );
}

export function LiveBadge({ state }: { state: NightInfo['state'] }) {
  if (state === 'before')
    return <span className="rounded-md bg-white/10 px-2 py-1 text-xs font-bold tracking-widest text-white/80 uppercase">Avant-match</span>;
  if (state === 'ended')
    return <span className="rounded-md bg-gold-400/20 px-2 py-1 text-xs font-bold tracking-widest text-gold-300 uppercase">Terminé</span>;
  return (
    <span className="flex items-center gap-2 rounded-md bg-live/15 px-2 py-1 text-xs font-extrabold tracking-widest text-live uppercase">
      <span className="live-dot inline-block h-2.5 w-2.5 rounded-full bg-live" aria-hidden />
      En direct
    </span>
  );
}

interface Props {
  score: Score;
  contributions: Contribution[];
  teams: TeamInfo[];
  night: NightInfo;
  connected: boolean;
  now: Date;
  sound?: { on: boolean; toggle: () => void };
  voice?: { on: boolean; toggle: () => void };
  viewers?: number;
  onRules?: () => void;
  big?: boolean;
}

/** « 37 en direct » : le nombre de pages ouvertes en ce moment. */
export function ViewerCount({ count, big }: { count: number; big?: boolean }) {
  return (
    <span className={`flex items-center gap-1.5 rounded-md bg-white/5 px-2 py-1 text-white/80 ${big ? 'text-xl' : 'text-xs sm:text-sm'}`} title="Spectateurs connectés en ce moment">
      <Eye size={big ? 20 : 14} aria-hidden />
      <AnimatedNumber value={count} className="font-bold" />
      <span className={`text-white/60 ${big ? '' : 'hidden min-[380px]:inline'}`}>en direct</span>
    </span>
  );
}

export function ScoreBoard({ score, contributions, teams, night, connected, now, sound, voice, viewers, onRules, big }: Props) {
  return (
    <header className="panel relative overflow-hidden px-3 py-3 sm:px-6 sm:py-4">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-gold-400/70 to-transparent" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <LiveBadge state={night.state} />
          <span className="font-display text-lg text-white/70 sm:text-xl">La Nuit en Direct</span>
          {viewers !== undefined && viewers > 0 && <ViewerCount count={viewers} big={big} />}
        </div>
        <div className="flex items-center gap-2">
          <AnimatePresence>
            {!connected && (
              <motion.span
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex items-center gap-1 rounded-md bg-bug-500/15 px-2 py-1 text-xs text-bug-400"
                role="status"
              >
                <WifiOff size={14} aria-hidden /> Reconnexion…
              </motion.span>
            )}
          </AnimatePresence>
          <time className="font-display text-xl text-gold-300 tabular-nums sm:text-2xl" aria-label="Heure de Nouakchott">
            {clock(now, night.tz)}
          </time>
          {sound && (
            <button onClick={sound.toggle} className="focus-ring rounded-lg p-2 text-white/70 hover:bg-white/10 hover:text-white" aria-pressed={sound.on} aria-label={sound.on ? 'Couper le son' : 'Activer le son des célébrations'}>
              {sound.on ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>
          )}
          {voice && (
            <button
              onClick={voice.toggle}
              className={`focus-ring flex items-center gap-1 rounded-lg px-2 py-2 text-sm hover:bg-white/10 hover:text-white ${voice.on ? 'text-gold-300' : 'text-white/70'}`}
              aria-pressed={voice.on}
              aria-label={voice.on ? 'Couper la voix du commentateur' : 'Écouter le commentateur'}
              title={voice.on ? 'Couper la voix du commentateur' : 'Écouter le commentateur'}
            >
              {voice.on ? <Mic size={18} aria-hidden /> : <MicOff size={18} aria-hidden />}
              <span className="hidden md:inline">{voice.on ? 'Commentateur' : 'Écouter'}</span>
            </button>
          )}
          {onRules && (
            <button onClick={onRules} className="focus-ring flex items-center gap-1 rounded-lg px-2 py-2 text-sm text-white/70 hover:bg-white/10 hover:text-white">
              <BookOpen size={16} aria-hidden /> <span className="hidden sm:inline">Règles du match</span>
            </button>
          )}
        </div>
      </div>

      <div className="mt-2 grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-6" aria-live="polite">
        <div className="min-w-0 text-right">
          <div className={`font-display leading-none text-gold-400 ${big ? 'text-5xl sm:text-7xl' : 'text-[1.4rem] min-[380px]:text-3xl sm:text-5xl'}`}>LOCALHOST</div>
          <div className="hidden text-xs text-white/50 min-[380px]:block sm:text-sm">G1 · G2 · G3 · une seule équipe</div>
        </div>
        <div className={`flex items-center gap-2 rounded-xl bg-night-950/70 px-3 py-1 font-display leading-none ring-1 ring-white/10 sm:gap-4 sm:px-6 ${big ? 'text-7xl sm:text-9xl' : 'text-4xl min-[380px]:text-5xl sm:text-7xl'}`}>
          <AnimatedNumber value={score.team} className="text-white" />
          <span className="text-white/30">–</span>
          <AnimatedNumber value={score.adversary} className="text-bug-400" />
        </div>
        <div className="min-w-0">
          <div className={`font-display leading-none text-bug-400 ${big ? 'text-5xl sm:text-7xl' : 'text-[1.4rem] min-[380px]:text-3xl sm:text-5xl'}`}>FATIGUE &amp; BUGS</div>
          <div className="hidden text-xs text-white/50 min-[380px]:block sm:text-sm">l’adversaire de la nuit</div>
        </div>
      </div>
      <span className="sr-only">
        Score : LOCALHOST {score.team}, la Fatigue et les Bugs {score.adversary}.
      </span>
      <ContributionBar contributions={contributions} teams={teams} />
    </header>
  );
}

/** Une seule jauge collective : les groupes s'empilent, ils ne se classent pas. */
export function ContributionBar({ contributions, teams }: { contributions: Contribution[]; teams: TeamInfo[] }) {
  const total = contributions.reduce((a, c) => a + c.points, 0);
  return (
    <div className="mt-3">
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/5" role="img" aria-label={`Contributions au score de LOCALHOST : ${contributions.map((c) => `${c.team} ${c.points} points`).join(', ')}`}>
        {total > 0 &&
          contributions
            .filter((c) => c.points > 0)
            .map((c) => (
              <motion.div
                key={c.team}
                className="h-full"
                style={{ backgroundColor: teamColor(teams, c.team) }}
                initial={false}
                animate={{ width: `${(c.points / total) * 100}%` }}
                transition={{ type: 'spring', stiffness: 80, damping: 20 }}
              />
            ))}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-white/60">
        <span className="text-white/40">Contribution au score collectif :</span>
        {contributions
          .filter((c) => c.team !== 'LOCALHOST' || c.points > 0)
          .map((c) => (
            <span key={c.team} className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: teamColor(teams, c.team) }} aria-hidden />
              {c.team === 'LOCALHOST' ? 'Tous' : c.team} <span className="tabular-nums text-white/80">{c.points}</span>
            </span>
          ))}
      </div>
    </div>
  );
}
