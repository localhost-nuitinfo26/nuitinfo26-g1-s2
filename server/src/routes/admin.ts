import { Router, json, type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { Live } from '../live.js';
import { safeEqual } from '../webhooks/signature.js';
import { createAnnouncement } from '../community/announcements.js';
import { openPrediction, resolvePrediction, TEMPLATES } from '../community/predictions.js';
import { publishPhoto, receivePhoto, rejectPhoto } from '../community/photos.js';
import { createIdleEvent } from '../story/idleRunner.js';
import { enqueueBulletin, enqueueSummary } from '../jobs/bulletin.js';
import { ingestGithub } from '../domain/githubIngest.js';
import { fakeGithubDelivery } from '../simulation.js';
import { ACTIVITY_TYPES, ADVERSARY_STRIKE_TYPES } from '../domain/types.js';
import { MINUTE } from '../lib/time.js';

export const SILENT_GROUP_ALERT_MIN = 45;

export function commandCenter(live: Live) {
  const now = live.now();
  const stats = live.stats();
  const groups = live.teams.list
    .filter((t) => t.id !== 'REGIE')
    .map((t) => {
      const last = stats.perTeam[t.id]?.lastActivityAt ?? null;
      const silentMin = last ? Math.floor((now.getTime() - Date.parse(last)) / MINUTE) : null;
      return {
        id: t.id,
        name: t.name,
        color: t.color,
        lastActivityAt: last,
        silentMinutes: silentMin,
        alert: live.nightInfo().state === 'live' && (silentMin === null || silentMin >= SILENT_GROUP_ALERT_MIN),
        commits: stats.perTeam[t.id]?.commits ?? 0,
        highlights: stats.perTeam[t.id]?.highlights ?? 0,
        contribution: live.contributions().find((c) => c.team === t.id)?.points ?? 0,
      };
    });
  const failures = live.state.events
    .filter((e) => ADVERSARY_STRIKE_TYPES.includes(e.type))
    .slice(-10)
    .reverse()
    .map((e) => ({ id: e.id, type: e.type, title: e.title, repo: e.repo, team: e.team, createdAt: e.createdAt }));
  const ai = live.narrator.status();
  return {
    now: now.toISOString(),
    night: live.nightInfo(),
    score: live.score(),
    energy: live.state.energy,
    groups,
    failures,
    mission: live.mission(),
    lastActivityAt: live.lastActivityAt().toISOString(),
    services: {
      database: { kind: live.persistence.kind, ...live.persistence.status() },
      ai,
      telegram: {
        configured: live.telegram.configured,
        allowedUsers: live.config.telegramAllowedIds.size,
        lastUpdateAt: live.state.getSetting('telegram_last_update_at') ?? null,
        lastOkAt: live.telegram.lastOkAt,
        lastError: live.telegram.lastError,
      },
      discord: { configured: live.discord.configured, lastOkAt: live.discord.lastOkAt, lastError: live.discord.lastError, pending: live.discord.pending, sent: live.discord.sentCount },
      queue: { length: live.queue.length, processed: live.queue.processed, failed: live.queue.failed },
      sse: { clients: live.sse.size, peak: live.sse.peak },
      discordCommands: { configured: Boolean(live.config.DISCORD_PUBLIC_KEY) },
      github: { webhookSecret: Boolean(live.config.GITHUB_WEBHOOK_SECRET), polling: live.config.GITHUB_POLLING, lastPollAt: live.state.getSetting('github_last_poll_at') ?? null },
    },
    settings: { aiPaused: live.state.flag('ai_paused'), idlePaused: live.state.flag('idle_paused') },
    predictionTemplates: TEMPLATES.map((t) => ({ id: t.id, question: t.question })),
    pendingPhotos: [...live.state.photos.values()]
      .filter((p) => p.status === 'pending')
      .map((p) => ({ id: p.id, proposedCaption: p.proposedCaption, finalCaption: p.finalCaption, createdAt: p.createdAt })),
    recentEvents: live.state.events
      .slice(-60)
      .reverse()
      .map((e) => ({ ...live.publicEvent(e), hidden: e.hidden, activity: ACTIVITY_TYPES.includes(e.type) })),
    story: live.state.story,
  };
}

export function adminRouter(live: Live) {
  const router = Router();
  router.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false }));
  router.use(json({ limit: '8mb' }));
  router.use((req: Request, res: Response, next: NextFunction) => {
    if (!live.config.ADMIN_TOKEN) return void res.status(503).json({ error: 'ADMIN_TOKEN non configuré : Régie désactivée.' });
    const header = req.get('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!safeEqual(token, live.config.ADMIN_TOKEN)) return void res.status(401).json({ error: 'Jeton invalide.' });
    next();
  });

  const bad = (res: Response, error = 'Requête invalide.') => res.status(400).json({ error });

  router.get('/command-center', (_req, res) => {
    res.set('Cache-Control', 'no-store').json(commandCenter(live));
  });

  const announcement = z.object({ text: z.string().trim().min(1).max(280), highlight: z.boolean().optional() });
  router.post('/announcement', (req, res) => {
    const p = announcement.safeParse(req.body);
    if (!p.success) return void bad(res, 'Texte requis (280 caractères max).');
    const e = createAnnouncement(live, p.data.text, p.data.highlight ?? false);
    res.json({ ok: true, id: e?.id });
  });

  router.post('/events/:id/hide', (req, res) => {
    const e = live.setHidden(Number(req.params.id), true);
    if (!e) return void res.status(404).json({ error: 'Événement introuvable.' });
    res.json({ ok: true });
  });
  router.post('/events/:id/unhide', (req, res) => {
    const e = live.setHidden(Number(req.params.id), false);
    if (!e) return void res.status(404).json({ error: 'Événement introuvable.' });
    res.json({ ok: true });
  });

  router.post('/bulletin', (_req, res) => {
    enqueueBulletin(live, true);
    res.json({ ok: true, queued: true });
  });

  const prediction = z.union([
    z.object({ templateId: z.string() }),
    z.object({ question: z.string().trim().min(3).max(160), options: z.array(z.string().trim().min(1).max(40)).min(2).max(4), durationMin: z.number().int().min(2).max(180).optional() }),
  ]);
  router.post('/prediction', (req, res) => {
    const p = prediction.safeParse(req.body);
    if (!p.success) return void bad(res);
    const r = openPrediction(live, p.data);
    if ('error' in r) return void res.status(409).json({ error: r.error });
    res.json({ ok: true, id: r.id });
  });

  const resolve = z.object({ answer: z.string().nullable() });
  router.post('/prediction/:id/resolve', (req, res) => {
    const p = live.state.predictions.get(Number(req.params.id));
    const body = resolve.safeParse(req.body);
    if (!p || p.status !== 'open') return void res.status(404).json({ error: 'Aucun pronostic ouvert avec cet identifiant.' });
    if (!body.success || (body.data.answer !== null && !p.options.includes(body.data.answer))) return void bad(res, 'Réponse invalide.');
    resolvePrediction(live, p, body.data.answer);
    res.json({ ok: true });
  });

  const relance = z.object({ kind: z.enum(['stat', 'flashback', 'commentaire']) });
  router.post('/relance', (req, res) => {
    const p = relance.safeParse(req.body);
    if (!p.success) return void bad(res);
    const action = p.data.kind === 'stat' ? 'stat_moment' : p.data.kind === 'flashback' ? 'flashback' : 'idle_comment';
    const e = createIdleEvent(live, action);
    res.json({ ok: true, id: e?.id });
  });

  const settings = z.object({ aiPaused: z.boolean().optional(), idlePaused: z.boolean().optional() });
  router.post('/settings', (req, res) => {
    const p = settings.safeParse(req.body);
    if (!p.success) return void bad(res);
    if (p.data.aiPaused !== undefined) {
      live.setSetting('ai_paused', String(p.data.aiPaused));
      live.narrator.paused = p.data.aiPaused;
    }
    if (p.data.idlePaused !== undefined) live.setSetting('idle_paused', String(p.data.idlePaused));
    res.json({ ok: true, settings: { aiPaused: live.state.flag('ai_paused'), idlePaused: live.state.flag('idle_paused') } });
  });

  router.post('/photos/:id/publish', (req, res) => {
    const p = publishPhoto(live, Number(req.params.id));
    if (!p) return void res.status(404).json({ error: 'Photo en attente introuvable.' });
    res.json({ ok: true });
  });
  router.post('/photos/:id/reject', (req, res) => {
    const p = rejectPhoto(live, Number(req.params.id));
    if (!p) return void res.status(404).json({ error: 'Photo en attente introuvable.' });
    res.json({ ok: true });
  });

  router.post('/summary', (_req, res) => {
    enqueueSummary(live);
    res.json({ ok: true, queued: true });
  });

  // ── Simulation (désactivée en production sauf ALLOW_SIMULATE=true) ──
  const simulate = z.object({ count: z.number().int().min(1).max(200).default(10) });
  router.post('/simulate', (req, res) => {
    if (!live.config.simulateAllowed) return void res.status(403).json({ error: 'Simulation désactivée en production.' });
    const p = simulate.safeParse(req.body ?? {});
    if (!p.success) return void bad(res);
    const ids: number[] = [];
    for (let i = 0; i < p.data.count; i++) {
      const d = fakeGithubDelivery(live.teams, live.random);
      const r = ingestGithub(live, d.event, d.payload);
      ids.push(...r.events.map((e) => e.id));
    }
    res.json({ ok: true, created: ids.length, ids });
  });

  const simPhoto = z.object({ imageBase64: z.string().min(10), caption: z.string().max(200).optional() });
  router.post('/simulate-photo', async (req, res) => {
    if (!live.config.simulateAllowed) return void res.status(403).json({ error: 'Simulation désactivée en production.' });
    const p = simPhoto.safeParse(req.body);
    if (!p.success) return void bad(res);
    try {
      const photo = await receivePhoto(live, { buffer: Buffer.from(p.data.imageBase64, 'base64'), senderCaption: p.data.caption ?? null, autoPublish: true });
      res.json({ ok: true, id: photo.id });
    } catch {
      bad(res, 'Image illisible.');
    }
  });

  return router;
}
