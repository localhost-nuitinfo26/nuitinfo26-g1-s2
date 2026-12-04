import { useCallback, useState } from 'react';
import type { LiveEvent, Photo } from '../lib/types';
import type { LiveStream } from '../hooks/useLiveStream';
import { useNow } from '../hooks/useReducedMotion';
import { useCommentaryVoice, useVoiceSetting, voiceSupported } from '../hooks/useVoice';
import { isSoundEnabled, setSoundEnabled } from '../lib/sound';
import { ScoreBoard } from '../components/ScoreBoard';
import { MissionPanel } from '../components/MissionPanel';
import { EnergyGauge } from '../components/EnergyGauge';
import { Feed } from '../components/Feed';
import { CelebrationOverlay } from '../components/Celebration';
import { ScoreChart } from '../components/ScoreChart';
import { PredictionCard } from '../components/PredictionCard';
import { Lightbox, PhotoWall } from '../components/PhotoWall';
import { BulletinCard, Countdown, Encouragements, FinalVotes, RulesModal, Ticker } from '../components/Widgets';

export function LivePage({ stream }: { stream: LiveStream }) {
  const { data, connected, celebration, nextCelebration, cheers, skew, newIds, loadOlder } = stream;
  const now = new Date(useNow().getTime() + skew);
  const [rules, setRules] = useState(false);
  const [sound, setSound] = useState(isSoundEnabled());
  const [voice, setVoice] = useVoiceSetting(true);
  useCommentaryVoice(data?.events, voice);
  const [photo, setPhoto] = useState<{ url: string; caption: string; videoUrl?: string | null } | null>(null);
  const openPhoto = useCallback((p: Photo | LiveEvent) => {
    if ('url' in p) setPhoto({ url: p.url, caption: p.caption, videoUrl: p.videoUrl });
    else if (p.photoUrl) setPhoto({ url: p.photoUrl, caption: p.commentary ?? '', videoUrl: p.videoUrl });
  }, []);
  const closePhoto = useCallback(() => setPhoto(null), []);

  if (!data) return <Loading error={stream.error} />;
  const tz = data.night.tz;
  const showPrediction = data.prediction && (data.prediction.status === 'open' || (data.prediction.resolvedAt && now.getTime() - Date.parse(data.prediction.resolvedAt) < 10 * 60_000));

  return (
    <div className="stars relative min-h-dvh pb-16">
      <a href="#fil" className="focus-ring sr-only rounded bg-gold-400 px-3 py-2 text-night-950 focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50">
        Aller au fil du direct
      </a>
      <div className="relative z-10 mx-auto max-w-7xl space-y-4 px-3 pt-3 sm:px-6 sm:pt-6">
        <ScoreBoard
          score={data.score}
          contributions={data.contributions}
          teams={data.teams}
          night={data.night}
          connected={connected}
          now={now}
          sound={{
            on: sound,
            toggle: () => {
              setSoundEnabled(!sound);
              setSound(!sound);
            },
          }}
          voice={voiceSupported ? { on: voice, toggle: () => setVoice(!voice) } : undefined}
          viewers={data.viewers?.count}
          onRules={() => setRules(true)}
        />

        {data.night.state === 'before' && <Countdown night={data.night} now={now} />}
        {data.night.state === 'ended' && (
          <a href="/resume" className="focus-ring panel block border-gold-400/50 p-4 text-center font-display text-3xl text-gold-300 hover:bg-gold-400/10">
            🏁 Le match est terminé : lire le résumé de la nuit →
          </a>
        )}

        <div className="grid gap-4 lg:grid-cols-[320px_minmax(0,1fr)_320px]">
          <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
            <MissionPanel mission={data.mission} teams={data.teams} night={data.night} now={now} />
            <ScoreChart points={data.scoreTimeline ?? []} night={data.night} now={now} />
            <EnergyGauge value={data.energy.value} alert={data.energy.alert} interactive={data.night.state !== 'ended'} />
            <div className="hidden lg:block">
              <Encouragements presets={data.encouragements} />
            </div>
          </aside>

          <main id="fil" className="min-w-0 space-y-4">
            {data.night.votesOpen && <FinalVotes mvp={data.finalVotes.mvpCandidates} moments={data.finalVotes.momentCandidates} />}
            {showPrediction && data.prediction && <PredictionCard prediction={data.prediction} now={now} />}
            <Feed events={data.events} teams={data.teams} tz={tz} emojis={data.reactionEmojis} newIds={newIds} onPhoto={openPhoto} onLoadMore={loadOlder} />
          </main>

          <aside className="space-y-4 lg:sticky lg:top-4 lg:self-start">
            <div className="lg:hidden">
              <Encouragements presets={data.encouragements} />
            </div>
            {data.bulletin && <BulletinCard bulletin={data.bulletin} tz={tz} />}
            <PhotoWall photos={data.photos} onOpen={openPhoto} />
            <p className="px-1 text-center text-xs text-white/40">
              One Team. One Mission. One Story. · <a className="underline hover:text-white/70" href="/tv">Mode TV</a>
            </p>
          </aside>
        </div>
      </div>

      <Ticker lines={data.ticker} cheers={cheers} />
      <RulesModal rules={data.rules} open={rules} onClose={() => setRules(false)} />
      <Lightbox photo={photo} onClose={closePhoto} />
      <CelebrationOverlay celebration={celebration} onDone={nextCelebration} />
    </div>
  );
}

export function Loading({ error }: { error: string | null }) {
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <p className="font-display text-5xl text-gold-300">La Nuit en Direct</p>
        <p className="mt-2 text-white/60" role="status">
          {error ? `Connexion au direct impossible (${error}). Nouvel essai en cours…` : 'Connexion au direct…'}
        </p>
      </div>
    </div>
  );
}
