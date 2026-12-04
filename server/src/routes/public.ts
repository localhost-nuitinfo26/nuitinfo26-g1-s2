import { Readable } from 'node:stream';
import type { ReadableStream as NodeWebStream } from 'node:stream/web';
import { Router, json, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { Live } from '../live.js';
import { ENCOURAGEMENT_PRESETS, encouragementCounts, REACTION_EMOJIS } from '../community/encouragements.js';
import { currentPrediction, publicPrediction, votePrediction } from '../community/predictions.js';
import { castFinalVote, finalVoteWinners, momentCandidates, mvpCandidates } from '../community/votes.js';
import { finalVotesOpen } from '../jobs/nightWindow.js';
import { getSummary } from '../jobs/bulletin.js';
import { RULES, scoreTimeline } from '../domain/scoring.js';
import { isEnergyAlert } from '../domain/energy.js';
import { logger } from '../lib/logger.js';

export function overview(live: Live) {
  const now = live.now();
  const night = live.nightInfo();
  const votesOpen = finalVotesOpen(live.window, now);
  const lastBulletin = live.state.bulletins.at(-1) ?? null;
  return {
    night: { ...night, votesOpen },
    score: live.score(),
    scoreTimeline: scoreTimeline(live.state.events, live.window.start),
    contributions: live.contributions(),
    teams: live.teams.publicInfo(),
    mission: live.mission(),
    energy: { value: live.state.energy, alert: isEnergyAlert(live.state.energy) },
    stats: live.stats(),
    ticker: live.tickerLines(),
    prediction: publicPrediction(currentPrediction(live), now),
    bulletin: lastBulletin,
    photos: live.publicPhotos(),
    encouragements: encouragementCounts(live),
    reactionEmojis: REACTION_EMOJIS,
    rules: RULES,
    finalVotes: {
      open: votesOpen,
      mvpCandidates: mvpCandidates(live),
      momentCandidates: momentCandidates(live),
      // Les résultats ne sont dévoilés qu'après le coup de sifflet final.
      winners: night.state === 'ended' ? finalVoteWinners(live) : null,
    },
    summary: night.state === 'ended' ? getSummary(live) : null,
    viewers: { count: live.sse.size, peak: live.sse.peak },
    events: live.state.visibleEvents().slice(-30).reverse().map((e) => live.publicEvent(e)),
  };
}

export function publicRouter(live: Live) {
  const router = Router();
  const community = live.community;
  const visitor = (req: Request) => live.hashVisitor(req.ip);
  const body = json({ limit: '10kb' });

  // Limite globale par IP sur l'API publique (en plus des limites par action).
  router.use(
    rateLimit({
      windowMs: 60_000,
      limit: 240,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      skip: (req) => req.path === '/stream' || req.path.startsWith('/admin'),
      message: { error: 'Trop de requêtes, patientez un instant.' },
    }),
  );

  router.get('/stream', live.sse.handler);

  router.get('/overview', (_req, res) => {
    res.set('Cache-Control', 'no-store').json(overview(live));
  });

  const pageQuery = z.object({ before: z.coerce.number().int().positive().optional(), limit: z.coerce.number().int().min(1).max(100).default(30) });
  router.get('/events', (req, res) => {
    const q = pageQuery.safeParse(req.query);
    if (!q.success) return void res.status(400).json({ error: 'Paramètres invalides' });
    const all = live.state.visibleEvents();
    const filtered = q.data.before ? all.filter((e) => e.id < q.data.before!) : all;
    const page = filtered.slice(-q.data.limit).reverse();
    res.json({ events: page.map((e) => live.publicEvent(e)), hasMore: filtered.length > page.length });
  });

  router.get('/photos/:id', (req, res) => {
    const id = Number(req.params.id);
    const p = live.state.photos.get(id);
    const ev = p?.eventId ? live.state.eventsById.get(p.eventId) : undefined;
    // Seules les photos publiées (et non masquées par la Régie) sont servies.
    if (!p || p.status !== 'published' || !p.data || !ev || ev.hidden) return void res.status(404).json({ error: 'Photo introuvable' });
    // Pour une vidéo, `data` est sa vignette (WebP).
    res.set({ 'Content-Type': p.mime.startsWith('video/') ? 'image/webp' : p.mime, 'Cache-Control': 'public, max-age=300' }).send(p.data);
  });

  // Vidéo : relayée depuis Telegram (rien n'est stocké chez nous), avec la lecture par morceaux (Range) pour avancer dans la vidéo.
  const videoLinks = new Map<number, { url: string; at: number }>();
  router.get('/photos/:id/video', async (req, res) => {
    const id = Number(req.params.id);
    const p = live.state.photos.get(id);
    const ev = p?.eventId ? live.state.eventsById.get(p.eventId) : undefined;
    if (!p || p.status !== 'published' || !p.mime.startsWith('video/') || !p.telegramFileId || !ev || ev.hidden || !live.telegram.configured) {
      return void res.status(404).json({ error: 'Vidéo introuvable' });
    }
    const abort = new AbortController();
    res.on('close', () => abort.abort());
    try {
      let link = videoLinks.get(id);
      if (!link || Date.now() - link.at > 45 * 60_000) {
        link = { url: await live.telegram.fileUrl(p.telegramFileId), at: Date.now() };
        videoLinks.set(id, link);
      }
      const range = req.get('range');
      const upstream = await live.telegram.openFile(link.url, range, abort.signal);
      if (!upstream.ok || !upstream.body) {
        videoLinks.delete(id);
        return void res.status(502).json({ error: 'Vidéo indisponible pour le moment' });
      }
      res.status(upstream.status);
      for (const h of ['content-length', 'content-range', 'accept-ranges']) {
        const v = upstream.headers.get(h);
        if (v) res.set(h, v);
      }
      res.set({ 'Content-Type': p.mime, 'Cache-Control': 'public, max-age=300' });
      Readable.fromWeb(upstream.body as unknown as NodeWebStream).pipe(res);
    } catch (err) {
      if (!res.headersSent) res.status(502).json({ error: 'Vidéo indisponible pour le moment' });
      else res.end();
      if (!abort.signal.aborted) logger.warn({ err: (err as Error).message }, 'Vidéo Telegram : relais en échec');
    }
  });

  router.post('/energy', (req, res) => {
    const r = community.giveEnergy(visitor(req));
    if (!r.ok) return void res.status(429).json({ error: 'Doucement ! Une recharge toutes les 10 secondes.', retryAfterMs: r.retryAfterMs });
    res.json({ ok: true, value: r.value });
  });

  const encSchema = z.object({ presetId: z.enum(ENCOURAGEMENT_PRESETS.map((p) => p.id) as [string, ...string[]]) });
  router.post('/encouragements', body, (req, res) => {
    const parsed = encSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Encouragement inconnu.' });
    const r = community.encourage(visitor(req), parsed.data.presetId);
    if (!r.ok) return void res.status(r.status).json({ error: r.error });
    res.json({ ok: true });
  });

  const voteSchema = z.object({ option: z.string().min(1).max(60) });
  router.post('/predictions/:id/vote', body, (req, res) => {
    const parsed = voteSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Option invalide.' });
    const r = votePrediction(live, Number(req.params.id), parsed.data.option, visitor(req));
    if (!r.ok) return void res.status(r.status).json({ error: r.error });
    res.json(r);
  });

  const reactionSchema = z.object({ emoji: z.string().min(1).max(8) });
  router.post('/events/:id/reactions', body, (req, res) => {
    const parsed = reactionSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Emoji non autorisé.' });
    const r = community.react(visitor(req), Number(req.params.id), parsed.data.emoji);
    if (!r.ok) return void res.status(r.status).json({ error: r.error });
    res.json(r);
  });

  const finalSchema = z.object({ kind: z.enum(['mvp', 'moment']), choice: z.string().min(1).max(80) });
  router.post('/final-votes', body, (req, res) => {
    const parsed = finalSchema.safeParse(req.body);
    if (!parsed.success) return void res.status(400).json({ error: 'Vote invalide.' });
    const r = castFinalVote(live, parsed.data.kind, parsed.data.choice, visitor(req));
    if (!r.ok) return void res.status(r.status).json({ error: r.error });
    res.json({ ok: true });
  });

  router.get('/summary', (_req: Request, res: Response) => {
    res.json({ summary: getSummary(live), night: live.nightInfo(), winners: live.nightInfo().state === 'ended' ? finalVoteWinners(live) : null });
  });

  return router;
}
