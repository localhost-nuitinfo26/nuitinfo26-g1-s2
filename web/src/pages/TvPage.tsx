import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { LiveStream } from '../hooks/useLiveStream';
import { useNow } from '../hooks/useReducedMotion';
import { ScoreBoard } from '../components/ScoreBoard';
import { MissionPanel } from '../components/MissionPanel';
import { EnergyGauge } from '../components/EnergyGauge';
import { Feed } from '../components/Feed';
import { CelebrationOverlay } from '../components/Celebration';
import { PredictionCard } from '../components/PredictionCard';
import { BulletinCard, Countdown, Ticker } from '../components/Widgets';
import { Loading } from './LivePage';
import { JoinQr } from '../components/JoinQr';
import { ScoreChart } from '../components/ScoreChart';
import { useCommentaryVoice, useVoiceSetting, voiceSupported } from '../hooks/useVoice';

const SLIDES = ['direct', 'score', 'photos', 'journal'] as const;
type Slide = (typeof SLIDES)[number];
const ROTATE_MS = 20_000;
/** La TV est dessinée pour un écran 1920×1080, puis mise à l'échelle de l'écran réel (comme une diapo). */
const STAGE = { w: 1920, h: 1080 };

function useStageScale() {
  const fit = () => Math.min(window.innerWidth / STAGE.w, window.innerHeight / STAGE.h);
  const [scale, setScale] = useState(fit);
  useEffect(() => {
    const onResize = () => setScale(fit());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return scale;
}

/** Mode projection pour la salle : plein écran, sans boutons, rotation toutes les 20 s. */
export function TvPage({ stream }: { stream: LiveStream }) {
  const { data, connected, celebration, nextCelebration, cheers, skew, newIds } = stream;
  const now = new Date(useNow().getTime() + skew);
  const [index, setIndex] = useState(0);
  const scale = useStageScale();
  // Sur l'écran de la salle : un clic (ou la touche V) active la voix du commentateur.
  const [voice, setVoice] = useVoiceSetting(false);
  useCommentaryVoice(data?.events, voice);
  useEffect(() => {
    if (!voiceSupported) return;
    const onClick = () => setVoice(true);
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'v') setVoice(!voice);
    };
    if (!voice) window.addEventListener('pointerdown', onClick, { once: true });
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [voice, setVoice]);

  const available: Slide[] = SLIDES.filter((s) => (s === 'photos' ? (data?.photos.length ?? 0) > 0 : s === 'journal' ? Boolean(data?.bulletin) : true));
  useEffect(() => {
    const t = setInterval(() => setIndex((i) => i + 1), ROTATE_MS);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    document.documentElement.style.cursor = 'none';
    return () => {
      document.documentElement.style.cursor = '';
    };
  }, []);

  if (!data) return <Loading error={stream.error} />;
  const slide = available[index % available.length];
  const tz = data.night.tz;

  return (
    <div className="stars fixed inset-0 overflow-hidden">
      {/* La scène garde toujours ses proportions et reste centrée : rien ne passe sous le bandeau, quel que soit l'écran. */}
      <div
        className="absolute top-1/2 left-1/2 flex flex-col overflow-hidden p-6 pb-14"
        style={{ width: STAGE.w, height: STAGE.h, transform: `translate(-50%, -50%) scale(${scale})` }}
      >
      <ScoreBoard score={data.score} contributions={data.contributions} teams={data.teams} night={data.night} connected={connected} now={now} viewers={data.viewers?.count} big />
      <div className="relative mt-5 min-h-0 flex-1">
        <AnimatePresence mode="wait">
          <motion.div key={slide} className="absolute inset-0" initial={{ opacity: 0, x: 40 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -40 }} transition={{ duration: 0.6 }}>
            {slide === 'direct' && (
              <div className="grid h-full grid-cols-[minmax(0,1fr)_420px] gap-6">
                <div className="min-h-0 overflow-hidden">
                  {data.night.state === 'before' ? <Countdown night={data.night} now={now} /> : <Feed events={data.events} teams={data.teams} tz={tz} emojis={data.reactionEmojis} newIds={newIds} interactive={false} large limit={4} />}
                </div>
                <div className="space-y-5">
                  {data.prediction?.status === 'open' && <PredictionCard prediction={data.prediction} now={now} interactive={false} />}
                  <EnergyGauge value={data.energy.value} alert={data.energy.alert} interactive={false} />
                  <JoinQr size={128} />
                </div>
              </div>
            )}
            {slide === 'score' && (
              <div className="grid h-full grid-cols-2 gap-6">
                <div className="space-y-5">
                  <MissionPanel mission={data.mission} teams={data.teams} night={data.night} now={now} />
                  <JoinQr size={110} compact />
                </div>
                <div className="space-y-5">
                  <ScoreChart points={data.scoreTimeline ?? []} night={data.night} now={now} big />
                  <div className="panel p-6">
                    <h2 className="font-display text-4xl text-gold-300">La nuit en chiffres</h2>
                    <ul className="mt-3 space-y-2 text-2xl">
                      {data.ticker.slice(0, 4).map((l) => (
                        <li key={l}>{l}</li>
                      ))}
                      {data.ticker.length === 0 && <li className="text-white/60">Les premiers chiffres arrivent…</li>}
                    </ul>
                  </div>
                </div>
              </div>
            )}
            {slide === 'photos' && (
              <div className="grid h-full grid-cols-3 grid-rows-2 gap-4">
                {data.photos.slice(0, 6).map((p) => (
                  <figure key={p.id} className="relative overflow-hidden rounded-2xl">
                    {p.videoUrl ? (
                      <video src={p.videoUrl} poster={p.url} autoPlay muted loop playsInline className="h-full w-full object-cover" aria-label={p.caption} />
                    ) : (
                      <img src={p.url} alt={p.caption} className="h-full w-full object-cover" />
                    )}
                    <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-night-950/95 to-transparent p-4 text-lg">{p.caption}</figcaption>
                  </figure>
                ))}
              </div>
            )}
            {slide === 'journal' && data.bulletin && (
              <div className="mx-auto max-w-5xl">
                <BulletinCard bulletin={data.bulletin} tz={tz} large />
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
      {(slide === 'photos' || slide === 'journal') && (
        <div className="absolute right-6 bottom-16 z-20">
          <JoinQr size={96} compact />
        </div>
      )}
      {voiceSupported && !voice && (
        <div className="absolute bottom-16 left-6 z-20 rounded-lg bg-night-950 px-3 py-2 text-sm text-white/70 shadow-lg ring-1 ring-white/10">
          🎙️ Cliquez sur l’écran pour activer la voix du commentateur
        </div>
      )}
      <Ticker lines={data.ticker} cheers={cheers} />
      <CelebrationOverlay celebration={celebration} onDone={nextCelebration} />
      </div>
    </div>
  );
}
