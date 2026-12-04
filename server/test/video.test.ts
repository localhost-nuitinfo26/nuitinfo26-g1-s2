import { describe, expect, it } from 'vitest';
import request from 'supertest';
import sharp from 'sharp';
import { createApp } from '../src/app.js';
import { TelegramApi } from '../src/integrations/telegramApi.js';
import { publishPhoto } from '../src/community/photos.js';
import { makeLive } from './helpers.js';

const OWNER = 4242;
const VIDEO = Buffer.from('0123456789abcdefghij'); // 20 octets de « vidéo »

/** Faux Telegram : enregistre les appels, sert une vignette JPEG et une vidéo qui accepte les Range. */
async function fakeTelegram() {
  const thumb = await sharp({ create: { width: 320, height: 568, channels: 3, background: '#336699' } }).jpeg().toBuffer();
  const calls: { method: string; body: Record<string, unknown> }[] = [];
  const fetchImpl = (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/file/bot')) {
      if (url.endsWith('thumb.jpg')) return new Response(thumb, { status: 200 });
      const range = new Headers(init?.headers).get('range');
      const m = range?.match(/bytes=(\d+)-(\d*)/);
      if (m) {
        const start = Number(m[1]);
        const end = m[2] ? Number(m[2]) : VIDEO.length - 1;
        return new Response(VIDEO.subarray(start, end + 1), {
          status: 206,
          headers: { 'content-range': `bytes ${start}-${end}/${VIDEO.length}`, 'content-length': String(end - start + 1), 'accept-ranges': 'bytes' },
        });
      }
      return new Response(VIDEO, { status: 200, headers: { 'content-length': String(VIDEO.length), 'accept-ranges': 'bytes' } });
    }
    const method = url.split('/').pop()!;
    const body = JSON.parse(String(init?.body ?? '{}'));
    calls.push({ method, body });
    if (method === 'getFile') return Response.json({ ok: true, result: { file_path: body.file_id === 'THUMB' ? 'thumbs/thumb.jpg' : 'videos/clip.mp4' } });
    return Response.json({ ok: true, result: { message_id: calls.length } });
  }) as typeof fetch;
  return { api: new TelegramApi('tok', fetchImpl), calls };
}

async function setup() {
  const t = makeLive({ env: { TELEGRAM_BOT_TOKEN: 'tok', TELEGRAM_ALLOWED_USER_IDS: String(OWNER) } });
  const tg = await fakeTelegram();
  (t.live as unknown as { telegram: TelegramApi }).telegram = tg.api;
  return { ...t, ...tg, app: createApp(t.live, { webDir: '/nowhere' }) };
}

const settle = async (live: { queue: { idle(): Promise<void> } }) => {
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 10));
    await live.queue.idle();
  }
};

let updateId = 1;
const update = (message: Record<string, unknown>) => ({ update_id: updateId++, message: { message_id: 1, chat: { id: OWNER }, from: { id: OWNER }, ...message } });

describe('Vidéos Telegram', () => {
  it('une vidéo devient une publication en attente, avec sa vignette et un aperçu vidéo', async () => {
    const { live, app, calls } = await setup();
    await request(app).post('/webhooks/telegram').send(update({ video: { file_id: 'VID', file_size: 5_000_000, mime_type: 'video/mp4', thumbnail: { file_id: 'THUMB' } }, caption: 'Démo' }));
    await settle(live);

    const [photo] = [...live.state.photos.values()];
    expect(photo.mime).toBe('video/mp4');
    expect(photo.telegramFileId).toBe('VID');
    expect(photo.status).toBe('pending');
    expect(calls.some((c) => c.method === 'sendVideo' && c.body.video === 'VID')).toBe(true);

    // Rien n'est servi tant que la vidéo n'est pas publiée.
    expect((await request(app).get(`/api/photos/${photo.id}/video`)).status).toBe(404);

    publishPhoto(live, photo.id);
    const pub = live.publicPhotos()[0];
    expect(pub.videoUrl).toBe(`/api/photos/${photo.id}/video`);

    const poster = await request(app).get(pub.url);
    expect(poster.status).toBe(200);
    expect(poster.headers['content-type']).toBe('image/webp');

    const full = await request(app).get(pub.videoUrl!).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(full.status).toBe(200);
    expect(full.headers['content-type']).toBe('video/mp4');
    expect(Buffer.compare(full.body as Buffer, VIDEO)).toBe(0);

    const part = await request(app).get(pub.videoUrl!).set('Range', 'bytes=5-9');
    expect(part.status).toBe(206);
    expect(part.headers['content-range']).toBe('bytes 5-9/20');
  });

  it('refuse une vidéo de plus de 20 Mo, avec un message clair', async () => {
    const { live, app, calls } = await setup();
    await request(app).post('/webhooks/telegram').send(update({ video: { file_id: 'BIG', file_size: 25 * 1024 * 1024, mime_type: 'video/mp4' } }));
    await settle(live);
    expect(live.state.photos.size).toBe(0);
    expect(calls.some((c) => c.method === 'sendMessage' && String(c.body.text).includes('20 Mo'))).toBe(true);
  });

  it('une vidéo sans vignette reçoit un aperçu de secours', async () => {
    const { live, app } = await setup();
    await request(app).post('/webhooks/telegram').send(update({ video_note: { file_id: 'ROND', file_size: 1000 } }));
    await settle(live);
    const [photo] = [...live.state.photos.values()];
    expect(photo.mime).toBe('video/mp4');
    expect(photo.data?.length).toBeGreaterThan(0);
  });
});
