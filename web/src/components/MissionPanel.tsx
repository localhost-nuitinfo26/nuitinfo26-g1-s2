import { motion } from 'motion/react';
import { CheckCircle2, Circle, Target } from 'lucide-react';
import type { Mission, NightInfo, TeamInfo } from '../lib/types';
import { hourMinute, teamColor } from '../lib/format';

/** Lune dont la phase suit l'avancée de la nuit (croissant → pleine lune à mi-nuit → croissant). */
export function Moon({ progress, size = 28 }: { progress: number; size?: number }) {
  const phase = 0.08 + Math.min(1, Math.max(0, progress)) * 0.84;
  const r = 10;
  const k = Math.cos(2 * Math.PI * phase);
  const waxing = phase < 0.5;
  const limbSweep = waxing ? 1 : 0;
  const termSweep = waxing ? (k > 0 ? 0 : 1) : k > 0 ? 1 : 0;
  const d = `M 12 2 A ${r} ${r} 0 0 ${limbSweep} 12 22 A ${Math.abs(k) * r} ${r} 0 0 ${termSweep} 12 2 Z`;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <circle cx="12" cy="12" r={r} fill="#1b2550" />
      <path d={d} fill="#ffe08a" />
      <circle cx="12" cy="12" r={r} fill="none" stroke="rgba(255,224,138,0.35)" strokeWidth="0.6" />
    </svg>
  );
}

export function NightBar({ night, now }: { night: NightInfo; now: Date }) {
  const start = Date.parse(night.start);
  const end = Date.parse(night.end);
  const p = Math.min(1, Math.max(0, (now.getTime() - start) / (end - start)));
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs text-white/50">
        <span>{hourMinute(night.start, night.tz)}</span>
        <span>La nuit · heure de Nouakchott</span>
        <span>{hourMinute(night.end, night.tz)}</span>
      </div>
      <div className="relative h-8" role="progressbar" aria-label="Avancée de la nuit" aria-valuenow={Math.round(p * 100)} aria-valuemin={0} aria-valuemax={100}>
        <div className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-gradient-to-r from-indigo-500/40 via-night-600 to-orange-300/40" />
        <div className="absolute top-1/2 left-0 h-1.5 -translate-y-1/2 rounded-full bg-gold-400/60" style={{ width: `${p * 100}%` }} />
        <motion.div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 drop-shadow-[0_0_10px_rgba(255,224,138,0.7)]" initial={false} animate={{ left: `${p * 100}%` }} transition={{ duration: 1 }}>
          <Moon progress={p} />
        </motion.div>
      </div>
    </div>
  );
}

export function MissionPanel({ mission, teams, night, now, compact }: { mission: Mission; teams: TeamInfo[]; night: NightInfo; now: Date; compact?: boolean }) {
  const pct = mission.total ? Math.round(mission.ratio * 100) : 0;
  return (
    <section className="panel p-4" aria-labelledby="mission-title">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="mission-title" className="flex items-center gap-2 font-display text-2xl text-white">
          <Target size={20} className="text-gold-400" aria-hidden /> Mission
        </h2>
        <span className="font-display text-2xl text-gold-300 tabular-nums">
          {mission.done} / {mission.total} <span className="text-sm text-white/50">objectifs</span>
        </span>
      </div>
      <div className="mt-2 h-3 overflow-hidden rounded-full bg-white/5" role="progressbar" aria-label="Progression de la mission" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <motion.div className="h-full rounded-full bg-gradient-to-r from-gold-500 to-gold-300" initial={false} animate={{ width: `${pct}%` }} transition={{ type: 'spring', stiffness: 60, damping: 18 }} />
      </div>
      {mission.total === 0 && <p className="mt-2 text-sm text-white/50">Les objectifs de la nuit apparaîtront dès l’annonce du sujet.</p>}
      {!compact && mission.objectives.length > 0 && (
        <ul className="thin-scroll mt-3 max-h-40 space-y-1 overflow-y-auto pr-1 text-sm">
          {mission.objectives.map((o) => (
            <li key={o.id} className={`flex items-center gap-2 ${o.state === 'closed' ? 'text-white/50 line-through decoration-gold-400/50' : 'text-white/85'}`}>
              {o.state === 'closed' ? <CheckCircle2 size={16} className="shrink-0 text-emerald-400" aria-label="atteint" /> : <Circle size={16} className="shrink-0 text-white/30" aria-label="à faire" />}
              <span className="truncate">{o.title}</span>
              {o.team && <span className="ml-auto h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: teamColor(teams, o.team) }} aria-hidden />}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-4">
        <NightBar night={night} now={now} />
      </div>
    </section>
  );
}
