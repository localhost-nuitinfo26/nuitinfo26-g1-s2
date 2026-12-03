import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { TrendingUp } from 'lucide-react';
import type { NightInfo, ScorePoint } from '../lib/types';
import { hourMinute } from '../lib/format';

/**
 * « Le film du match » : l'évolution du score de LOCALHOST et de la Fatigue et les Bugs pendant la nuit.
 * Deux courbes en escalier (le score change par à-coups), une seule échelle, survol avec réticule.
 * Couleurs validées sur le fond sombre (lisibles aussi en daltonisme) : or pour LOCALHOST, framboise pour l'adversaire.
 */

export const SERIES = [
  { key: 'team', name: 'LOCALHOST', color: '#c99412' },
  { key: 'adversary', name: 'Fatigue & Bugs', color: '#f0457a' },
] as const;

const SURFACE = '#0c1435';
const GRID = 'rgba(255,255,255,0.09)';
const PAD = { top: 12, right: 112, bottom: 26, left: 34 };
/** Colonne étroite : on réserve moins de place aux étiquettes de fin. */
const padRight = (width: number) => (width < 360 ? 96 : PAD.right);

function niceMax(v: number): number {
  if (v <= 10) return 10;
  const pow = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * pow >= v) return m * pow;
  return 10 * pow;
}

function hourLabel(ms: number, tz: string) {
  const hour = new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', hourCycle: 'h23', timeZone: tz }).formatToParts(new Date(ms)).find((p) => p.type === 'hour')?.value ?? '';
  return `${Number(hour)}h`;
}

export function ScoreChart({ points, night, now, big = false }: { points: ScorePoint[]; night: NightInfo; now: Date; big?: boolean }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  // Sur un écran de salle peu haut (ex. 1366×768), la courbe se fait plus basse pour laisser la place aux chiffres.
  const height = big ? (window.innerHeight < 900 ? 200 : 300) : 190;

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(260, Math.round(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [night.state]);

  const start = Date.parse(night.start);
  const end = Date.parse(night.end);
  // Avant le coup d'envoi : le terrain vide sur toute la nuit (15h39 → 7h01), les deux équipes à 0.
  const before = night.state === 'before';
  const xMax = before ? end : Math.min(end, Math.max(now.getTime(), start + 30 * 60_000));

  // Points en ordre chronologique, bornés à la nuit, plus un point « maintenant » qui prolonge les marches.
  const series = useMemo(() => {
    if (before) return [{ t: start, team: 0, adversary: 0 }];
    const out: { t: number; team: number; adversary: number }[] = [];
    for (const p of points) {
      const t = Math.min(Math.max(Date.parse(p.t), start), xMax);
      const prev = out.at(-1);
      if (prev && t <= prev.t) Object.assign(prev, { team: p.team, adversary: p.adversary });
      else out.push({ t, team: p.team, adversary: p.adversary });
    }
    if (!out.length) out.push({ t: start, team: 0, adversary: 0 });
    const last = out.at(-1)!;
    if (last.t < xMax) out.push({ ...last, t: xMax });
    return out;
  }, [points, start, xMax, before]);

  const yMax = niceMax(Math.max(...series.map((p) => Math.max(p.team, p.adversary)), 1));
  const iw = width - PAD.left - padRight(width);
  const ih = height - PAD.top - PAD.bottom;
  const x = (t: number) => PAD.left + ((t - start) / (xMax - start)) * iw;
  const y = (v: number) => PAD.top + ih - (v / yMax) * ih;

  const path = (key: 'team' | 'adversary') =>
    series.map((p, i) => (i === 0 ? `M${x(p.t)},${y(p[key])}` : `H${x(p.t)}V${y(p[key])}`)).join('');

  const yTicks = [0, yMax / 2, yMax];
  const hourTicks: number[] = [];
  const firstHour = Math.ceil(start / 3_600_000) * 3_600_000;
  const everyH = iw / ((xMax - start) / 3_600_000) < 34 ? (iw < 400 ? 4 : 2) : 1;
  for (let t = firstHour; t <= xMax; t += 3_600_000 * everyH) hourTicks.push(t);

  // Étiquettes de fin de courbe, écartées si elles se chevauchent.
  const last = series.at(-1)!;
  let labelY = { team: y(last.team), adversary: y(last.adversary) };
  if (Math.abs(labelY.team - labelY.adversary) < 16) {
    const mid = (labelY.team + labelY.adversary) / 2;
    const teamAbove = last.team >= last.adversary;
    labelY = { team: mid + (teamAbove ? -8 : 8), adversary: mid + (teamAbove ? 8 : -8) };
  }

  // Valeur affichée au survol : le dernier changement de score avant l'instant visé.
  const hovered = hover === null ? null : series[hover];
  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const t = start + ((e.clientX - rect.left) / rect.width) * (xMax - start);
    let i = 0;
    while (i < series.length - 1 && series[i + 1].t <= t) i++;
    setHover(i);
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    if (e.key === 'ArrowRight') setHover((h) => Math.min(series.length - 1, (h ?? -1) + 1));
    else if (e.key === 'ArrowLeft') setHover((h) => Math.max(0, (h ?? series.length) - 1));
    else if (e.key === 'Escape') setHover(null);
    else return;
    e.preventDefault();
  };

  const fontSize = big ? 15 : 11;
  const summary = `Évolution du score depuis le coup d'envoi : LOCALHOST ${last.team}, la Fatigue et les Bugs ${last.adversary}.`;

  return (
    <section className="panel p-4" aria-labelledby="score-chart-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="score-chart-title" className={`flex items-center gap-2 font-display text-gold-300 ${big ? 'text-4xl' : 'text-2xl'}`}>
          <TrendingUp size={big ? 28 : 20} aria-hidden /> Le film du match
        </h2>
        <ul className={`flex gap-4 text-white/75 ${big ? 'text-lg' : 'text-xs'}`} aria-label="Légende">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 rounded-full" style={{ backgroundColor: s.color }} aria-hidden />
              {s.name}
            </li>
          ))}
        </ul>
      </div>

      {(
        <div ref={wrap} className="relative mt-2">
          <svg
            width={width}
            height={height}
            role="img"
            aria-label={summary}
            tabIndex={0}
            onKeyDown={onKey}
            onBlur={() => setHover(null)}
            className="focus-ring block overflow-visible rounded"
          >
            {yTicks.map((v) => (
              <g key={v}>
                <line x1={PAD.left} x2={PAD.left + iw} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth={1} />
                <text x={PAD.left - 6} y={y(v)} dy="0.32em" textAnchor="end" fontSize={fontSize} fill="rgba(255,255,255,0.5)" className="tabular-nums">
                  {Math.round(v)}
                </text>
              </g>
            ))}
            {hourTicks.map((t) => (
              <text key={t} x={x(t)} y={height - 6} textAnchor="middle" fontSize={fontSize} fill="rgba(255,255,255,0.5)">
                {hourLabel(t, night.tz)}
              </text>
            ))}

            {SERIES.map((s) => (
              <path key={s.key} d={path(s.key)} fill="none" stroke={s.color} strokeWidth={big ? 3 : 2} strokeLinejoin="round" strokeLinecap="round" />
            ))}

            {before && (
              <text x={PAD.left + iw / 2} y={PAD.top + ih / 2} textAnchor="middle" fontSize={fontSize + 2} fill="rgba(255,255,255,0.6)">
                {iw < 300 ? `Départ à ${hourMinute(night.start, night.tz)}` : `Les courbes démarrent au coup d’envoi (${hourMinute(night.start, night.tz)})`}
              </text>
            )}
            {/* Marqueurs de fin, cerclés de la couleur du fond pour rester lisibles au croisement. */}
            {SERIES.map((s) => (
              <circle key={s.key} cx={x(last.t)} cy={y(last[s.key])} r={big ? 6 : 4.5} fill={s.color} stroke={SURFACE} strokeWidth={2} />
            ))}
            {!before && SERIES.map((s) => (
              <text key={s.key} x={x(last.t) + 10} y={labelY[s.key]} dy="0.32em" fontSize={fontSize + 1} fill="rgba(255,255,255,0.88)" className="tabular-nums">
                <tspan fontWeight={700}>{last[s.key]}</tspan> {s.key === 'team' ? 'LOCALHOST' : 'Bugs'}
              </text>
            ))}

            {hovered && (
              <g pointerEvents="none">
                <line x1={x(hovered.t)} x2={x(hovered.t)} y1={PAD.top} y2={PAD.top + ih} stroke="rgba(255,255,255,0.35)" strokeWidth={1} />
                {SERIES.map((s) => (
                  <circle key={s.key} cx={x(hovered.t)} cy={y(hovered[s.key])} r={4.5} fill={s.color} stroke={SURFACE} strokeWidth={2} />
                ))}
              </g>
            )}
            <rect
              x={PAD.left}
              y={PAD.top}
              width={iw}
              height={ih}
              fill="transparent"
              onPointerMove={onMove}
              onPointerDown={onMove}
              onPointerLeave={() => setHover(null)}
            />
          </svg>

          {hovered && (
            <div
              className="pointer-events-none absolute top-1 z-10 min-w-36 rounded-lg bg-night-950/95 px-3 py-2 text-sm shadow-lg ring-1 ring-white/15"
              style={{ left: Math.min(Math.max(x(hovered.t) + 10, 0), width - 160) }}
              role="status"
            >
              <p className="text-xs text-white/60">{hourMinute(new Date(hovered.t), night.tz)}</p>
              {SERIES.map((s) => (
                <p key={s.key} className="flex items-center gap-2">
                  <span className="inline-block h-0.5 w-3 rounded-full" style={{ backgroundColor: s.color }} aria-hidden />
                  <span className="font-bold text-white tabular-nums">{hovered[s.key]}</span>
                  <span className="text-white/60">{s.name}</span>
                </p>
              ))}
            </div>
          )}

          <table className="sr-only">
            <caption>Évolution du score pendant la nuit</caption>
            <thead>
              <tr>
                <th scope="col">Heure</th>
                <th scope="col">LOCALHOST</th>
                <th scope="col">Fatigue et Bugs</th>
              </tr>
            </thead>
            <tbody>
              {series.map((p) => (
                <tr key={p.t}>
                  <td>{hourMinute(new Date(p.t), night.tz)}</td>
                  <td>{p.team}</td>
                  <td>{p.adversary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
