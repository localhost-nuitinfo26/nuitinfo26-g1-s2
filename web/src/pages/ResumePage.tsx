import { useState } from 'react';
import { motion } from 'motion/react';
import type { LiveStream } from '../hooks/useLiveStream';
import { hourMinute, TYPE_META } from '../lib/format';
import { Lightbox, PlayBadge } from '../components/PhotoWall';
import { ScoreChart } from '../components/ScoreChart';
import { Loading } from './LivePage';

/** Page « Résumé de la nuit », générée au coup de sifflet final. */
export function ResumePage({ stream }: { stream: LiveStream }) {
  const { data } = stream;
  const [photo, setPhoto] = useState<{ url: string; caption: string; videoUrl?: string | null } | null>(null);
  if (!data) return <Loading error={stream.error} />;
  const summary = data.summary;
  const score = summary?.score ?? data.score;
  const winners = summary?.winners ?? data.finalVotes.winners;
  const highlights = data.events.filter((e) => e.isHighlight).slice(0, 12);

  return (
    <div className="stars relative min-h-dvh">
      <main className="relative z-10 mx-auto max-w-4xl space-y-6 px-4 py-8">
        <header className="text-center">
          <p className="font-display text-xl tracking-widest text-white/60">Nuit de l’Info 2026 · Nouakchott</p>
          <h1 className="font-display text-6xl text-gold-300 sm:text-8xl">Résumé de la nuit</h1>
          <p className="text-white/70">LOCALHOST contre la Fatigue et les Bugs</p>
        </header>

        <motion.section initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="panel p-6 text-center">
          <p className="font-display text-2xl text-white/60">{data.night.state === 'ended' ? 'Score final' : 'Score actuel'}</p>
          <p className="font-display text-7xl sm:text-9xl">
            <span className="text-gold-400">{score.team}</span> <span className="text-white/30">–</span> <span className="text-bug-400">{score.adversary}</span>
          </p>
          <p className="text-white/60">LOCALHOST · Fatigue &amp; Bugs</p>
        </motion.section>

        {data.night.state !== 'before' && <ScoreChart points={data.scoreTimeline ?? []} night={data.night} now={new Date(data.night.state === 'ended' ? data.night.end : Date.now())} />}

        {data.night.state !== 'ended' && (
          <p className="panel p-4 text-center text-white/70">
            Le résumé complet sera publié au coup de sifflet final ({hourMinute(data.night.end, data.night.tz)}). <a href="/" className="text-gold-300 underline">Retour au direct</a>
          </p>
        )}

        {summary && (
          <section className="panel p-6" aria-labelledby="recit">
            <h2 id="recit" className="font-display text-3xl text-gold-300">
              Le récit
            </h2>
            <div className="mt-3 space-y-3 text-lg leading-relaxed text-white/90">
              {summary.text.split(/(?<=[.!?])\s+(?=[A-ZÀ-Ü«“0-9])/).reduce<string[][]>((acc, s, i) => {
                if (i % 4 === 0) acc.push([]);
                acc[acc.length - 1].push(s);
                return acc;
              }, []).map((para, i) => (
                <p key={i}>{para.join(' ')}</p>
              ))}
            </div>
          </section>
        )}

        {winners && (winners.mvp || winners.moment) && (
          <section className="grid gap-4 sm:grid-cols-2">
            {winners.mvp && (
              <div className="panel border-gold-400/40 p-5 text-center">
                <p className="font-display text-xl text-white/60">MVP de LOCALHOST</p>
                <p className="font-display text-5xl text-gold-300">🏆 {winners.mvp.label}</p>
                <p className="text-sm text-white/50">{winners.mvp.votes} votes du public</p>
              </div>
            )}
            {winners.moment && (
              <div className="panel border-violet-400/40 p-5 text-center">
                <p className="font-display text-xl text-white/60">Moment marquant</p>
                <p className="text-xl font-semibold text-white">✨ {winners.moment.label}</p>
                <p className="text-sm text-white/50">{winners.moment.votes} votes du public</p>
              </div>
            )}
          </section>
        )}

        {(summary?.stats ?? data.ticker).length > 0 && (
          <section className="panel p-6" aria-labelledby="chiffres">
            <h2 id="chiffres" className="font-display text-3xl text-gold-300">
              Chiffres clés
            </h2>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {(summary?.stats ?? data.ticker).map((s) => (
                <li key={s} className="rounded-lg bg-white/5 px-3 py-2">
                  {s}
                </li>
              ))}
            </ul>
          </section>
        )}

        {highlights.length > 0 && (
          <section className="panel p-6" aria-labelledby="moments">
            <h2 id="moments" className="font-display text-3xl text-gold-300">
              Les grands moments
            </h2>
            <ol className="mt-3 space-y-2">
              {highlights.map((e) => (
                <li key={e.id} className="flex gap-3">
                  <span className="w-12 shrink-0 text-white/50 tabular-nums">{hourMinute(e.createdAt, data.night.tz)}</span>
                  <span aria-hidden>{TYPE_META[e.type]?.icon}</span>
                  <span>{e.title}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {data.photos.length > 0 && (
          <section aria-labelledby="galerie">
            <h2 id="galerie" className="font-display text-3xl text-gold-300">
              Galerie
            </h2>
            <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {data.photos.map((p) => (
                <li key={p.id}>
                  <button className="focus-ring relative block aspect-square w-full overflow-hidden rounded-lg" onClick={() => setPhoto({ url: p.url, caption: p.caption, videoUrl: p.videoUrl })} aria-label={`${p.videoUrl ? 'Lire la vidéo' : 'Agrandir'} : ${p.caption}`}>
                    <img src={p.url} alt={p.caption} loading="lazy" className="h-full w-full object-cover" />
                    {p.videoUrl && <PlayBadge />}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="pb-6 text-center font-display text-2xl text-white/50">One Team. One Mission. One Story.</p>
      </main>
      <Lightbox photo={photo} onClose={() => setPhoto(null)} />
    </div>
  );
}
