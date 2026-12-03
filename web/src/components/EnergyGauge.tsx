import { useState } from 'react';
import { motion } from 'motion/react';
import { Zap } from 'lucide-react';
import { api } from '../lib/api';

export function EnergyGauge({ value, alert, interactive = true, compact }: { value: number; alert: boolean; interactive?: boolean; compact?: boolean }) {
  const [cooldown, setCooldown] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const give = async () => {
    if (cooldown) return;
    setCooldown(true);
    try {
      await api.post('/api/energy');
      setMessage('+1 ⚡ Merci !');
    } catch (e) {
      setMessage((e as Error).message);
    }
    setTimeout(() => setMessage(null), 2500);
    setTimeout(() => setCooldown(false), 10_000);
  };
  const color = value < 30 ? 'from-bug-500 to-orange-400' : value < 60 ? 'from-amber-500 to-gold-300' : 'from-emerald-500 to-lime-300';
  return (
    <section className={`panel p-4 ${alert ? 'energy-alert border-bug-500/70' : ''}`} aria-labelledby="energy-title">
      <div className="flex items-baseline justify-between">
        <h2 id="energy-title" className="flex items-center gap-2 font-display text-2xl">
          <Zap size={20} className={alert ? 'text-bug-400' : 'text-gold-400'} aria-hidden /> Énergie collective
        </h2>
        <span className={`font-display text-3xl tabular-nums ${alert ? 'text-bug-400' : 'text-white'}`}>{value}</span>
      </div>
      <div className="mt-2 h-4 overflow-hidden rounded-full bg-white/5 ring-1 ring-white/10" role="meter" aria-label="Énergie collective" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <motion.div className={`h-full rounded-full bg-gradient-to-r ${color}`} initial={false} animate={{ width: `${value}%` }} transition={{ type: 'spring', stiffness: 70, damping: 16 }} />
      </div>
      {alert && (
        <p className="mt-2 text-sm font-semibold text-bug-400" role="alert">
          😴 Alerte Fatigue ! L’équipe a besoin de vous.
        </p>
      )}
      {interactive && !compact && (
        <div className="mt-3 flex items-center gap-3">
          <motion.button
            whileTap={{ scale: 0.94 }}
            onClick={give}
            disabled={cooldown}
            className="focus-ring flex-1 rounded-xl bg-gradient-to-r from-gold-500 to-gold-300 px-4 py-3 font-bold text-night-950 shadow-[0_8px_24px_-8px_rgba(245,197,66,0.7)] transition disabled:cursor-not-allowed disabled:opacity-50"
          >
            Donner de l’énergie ⚡
          </motion.button>
          <span className="min-w-20 text-sm text-gold-300" aria-live="polite">
            {message}
          </span>
        </div>
      )}
    </section>
  );
}
