import type { Live } from '../live.js';

/** Annonce manuelle de la Régie (ou de Mariem via /annonce). */
export function createAnnouncement(live: Live, text: string, highlight: boolean, source: 'admin' | 'telegram' = 'admin') {
  const e = live.createEvent({
    source,
    type: 'announcement',
    title: text,
    commentary: text,
    commentaryStatus: 'done',
    isHighlight: false,
    meta: { highlight },
  });
  if (e && highlight) {
    live.sse.broadcast('celebration', { kind: 'announcement', eventId: e.id, title: text });
    live.discord.post(`📣 ${text}`);
  }
  return e;
}
