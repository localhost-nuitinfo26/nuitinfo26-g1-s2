import type { Request, Response } from 'express';

export type StreamMessage =
  | 'event.created'
  | 'event.updated'
  | 'event.hidden'
  | 'score.updated'
  | 'energy.updated'
  | 'mission.updated'
  | 'celebration'
  | 'bulletin'
  | 'prediction.opened'
  | 'prediction.updated'
  | 'prediction.resolved'
  | 'encouragement'
  | 'reactions.updated'
  | 'stats.updated'
  | 'photos.updated'
  | 'votes.updated'
  | 'night.state'
  | 'viewers';

export const HEARTBEAT_MS = 20_000;
/** Les arrivées et départs de spectateurs sont regroupés avant d'être diffusés. */
export const VIEWERS_DEBOUNCE_MS = 2_000;

/** Diffusion Server-Sent Events vers toutes les pages ouvertes (direct, TV, régie). */
export class SseHub {
  private clients = new Set<Response>();
  private heartbeat: NodeJS.Timeout | null = null;
  private viewersTimer: NodeJS.Timeout | null = null;
  sent = 0;
  /** Record de spectateurs connectés en même temps. */
  peak = 0;

  get size() {
    return this.clients.size;
  }

  start() {
    this.heartbeat ??= setInterval(() => {
      for (const res of this.clients) res.write(`: ping ${Date.now()}\n\n`);
    }, HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  stop() {
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.viewersTimer) clearTimeout(this.viewersTimer);
    this.heartbeat = null;
    this.viewersTimer = null;
    for (const res of this.clients) res.end();
    this.clients.clear();
  }

  handler = (req: Request, res: Response) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 3000\n\n');
    this.clients.add(res);
    this.peak = Math.max(this.peak, this.clients.size);
    this.scheduleViewers();
    req.on('close', () => {
      this.clients.delete(res);
      this.scheduleViewers();
    });
  };

  /** Nombre de spectateurs : diffusé au plus une fois toutes les 2 secondes. */
  private scheduleViewers() {
    if (this.viewersTimer) return;
    this.viewersTimer = setTimeout(() => {
      this.viewersTimer = null;
      this.broadcast('viewers', { count: this.clients.size, peak: this.peak });
    }, VIEWERS_DEBOUNCE_MS);
    this.viewersTimer.unref();
  }

  broadcast(type: StreamMessage, data: unknown) {
    const payload = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
    this.sent++;
    for (const res of this.clients) res.write(payload);
  }
}
