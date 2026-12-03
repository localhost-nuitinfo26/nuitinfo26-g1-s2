import { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import confetti from 'canvas-confetti';
import type { Celebration as C } from '../lib/types';
import { playCelebration } from '../lib/sound';
import { useReducedMotion } from '../hooks/useReducedMotion';

const CONTENT: Record<C['kind'], { title: string; sub: string; style: 'goal' | 'adversary' | 'soft' }> = {
  pr_merged: { title: 'BUT !', sub: 'Pull request fusionnée', style: 'goal' },
  objective_done: { title: 'OBJECTIF ATTEINT !', sub: 'La mission avance', style: 'goal' },
  deploy: { title: 'BUT EN LUCARNE !', sub: 'Déploiement réussi', style: 'goal' },
  ci_fixed: { title: 'LOCALHOST ÉGALISE !', sub: 'La CI repasse au vert', style: 'goal' },
  adversary: { title: 'Les Bugs marquent…', sub: 'LOCALHOST va réagir', style: 'adversary' },
  fatigue: { title: 'Alerte Fatigue', sub: 'Envoyez de l’énergie à l’équipe ⚡', style: 'adversary' },
  energy_max: { title: 'ÉNERGIE MAXIMALE !', sub: 'Merci au public ⚡', style: 'goal' },
  kickoff: { title: "COUP D'ENVOI !", sub: 'LOCALHOST contre la Fatigue et les Bugs', style: 'goal' },
  final_whistle: { title: 'COUP DE SIFFLET FINAL', sub: 'One Team. One Mission. One Story.', style: 'goal' },
  announcement: { title: 'ANNONCE', sub: '', style: 'soft' },
};

const DURATION_MS = 3000;

/** Célébration plein écran pendant 3 secondes (sobre si l'adversaire marque, simple si mouvement réduit). */
export function CelebrationOverlay({ celebration, onDone }: { celebration: C | null; onDone: () => void }) {
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!celebration) return;
    const c = CONTENT[celebration.kind];
    if (c.style === 'goal') {
      playCelebration(celebration.kind === 'final_whistle' || celebration.kind === 'kickoff' ? 'whistle' : 'goal');
      if (!reduced) {
        const colors = ['#f5c542', '#ffe08a', '#3b5bff', '#8aa0ff', '#ffffff'];
        confetti({ particleCount: 140, spread: 90, origin: { y: 0.6 }, colors, disableForReducedMotion: true });
        setTimeout(() => confetti({ particleCount: 80, angle: 60, spread: 70, origin: { x: 0 }, colors, disableForReducedMotion: true }), 250);
        setTimeout(() => confetti({ particleCount: 80, angle: 120, spread: 70, origin: { x: 1 }, colors, disableForReducedMotion: true }), 400);
      }
    } else if (c.style === 'adversary') {
      playCelebration('adversary');
    } else {
      playCelebration('soft');
    }
    const t = setTimeout(onDone, celebration.kind === 'announcement' ? 2500 : DURATION_MS);
    return () => clearTimeout(t);
  }, [celebration, onDone, reduced]);

  const c = celebration ? CONTENT[celebration.kind] : null;
  return (
    <AnimatePresence>
      {celebration && c && (
        <motion.div
          key={celebration.key}
          className="fixed inset-0 z-50 grid cursor-pointer place-items-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onDone}
          role="alert"
          aria-live="assertive"
        >
          <div className={`absolute inset-0 ${c.style === 'adversary' ? 'scanlines bg-red-950/75' : 'bg-night-950/80'} backdrop-blur-sm`} />
          <motion.div
            className={`relative text-center ${!reduced && c.style === 'goal' ? 'shake' : ''} ${!reduced && c.style === 'adversary' ? 'glitch' : ''}`}
            initial={reduced ? { opacity: 0 } : { scale: 0.4, opacity: 0, rotate: -4 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            exit={{ scale: 1.1, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 220, damping: 14 }}
          >
            <div
              className={`font-display leading-none ${
                c.style === 'adversary' ? 'text-6xl text-bug-400 sm:text-8xl' : 'bg-gradient-to-b from-gold-300 to-gold-500 bg-clip-text text-7xl text-transparent drop-shadow-[0_0_40px_rgba(245,197,66,0.5)] sm:text-[10rem]'
              }`}
            >
              {c.title}
            </div>
            <div className="mt-4 text-lg text-white/85 sm:text-2xl">{celebration.title && celebration.kind !== 'adversary' ? celebration.title : c.sub}</div>
            {celebration.team && celebration.team !== 'REGIE' && <div className="mt-2 text-sm text-white/60">Grâce au travail de {celebration.team}, toute l’équipe avance</div>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
