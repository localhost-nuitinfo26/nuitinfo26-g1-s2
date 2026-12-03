import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { api } from '../lib/api';
import type { Bulletin, Celebration, CelebrationKind, Contribution, LiveEvent, Mission, NightInfo, Overview, Photo, Prediction, Score, Stats, Viewers } from '../lib/types';

export interface TickerItem {
  id: string;
  text: string;
}

type Action =
  | { type: 'init'; overview: Overview }
  | { type: 'event.created' | 'event.updated'; event: LiveEvent }
  | { type: 'event.hidden'; id: number }
  | { type: 'score'; score: Score; contributions: Contribution[] }
  | { type: 'energy'; value: number; alert: boolean }
  | { type: 'mission'; mission: Mission }
  | { type: 'stats'; stats: Stats; ticker: string[] }
  | { type: 'prediction'; prediction: Prediction }
  | { type: 'bulletin'; bulletin: Bulletin }
  | { type: 'photos'; photos: Photo[] }
  | { type: 'reactions'; eventId: number; reactions: Record<string, number> }
  | { type: 'encouragement'; id: string; count: number }
  | { type: 'night'; night: NightInfo & { votesOpen?: boolean } }
  | { type: 'viewers'; viewers: Viewers }
  | { type: 'older'; events: LiveEvent[] };

const MAX_EVENTS = 200;

function reducer(state: Overview | null, a: Action): Overview | null {
  if (a.type === 'init') return a.overview;
  if (!state) return state;
  switch (a.type) {
    case 'event.created': {
      if (state.events.some((e) => e.id === a.event.id)) return state;
      return { ...state, events: [a.event, ...state.events].slice(0, MAX_EVENTS) };
    }
    case 'event.updated': {
      const exists = state.events.some((e) => e.id === a.event.id);
      const events = exists ? state.events.map((e) => (e.id === a.event.id ? a.event : e)) : [...state.events, a.event].sort((x, y) => y.id - x.id);
      return { ...state, events };
    }
    case 'event.hidden':
      return { ...state, events: state.events.filter((e) => e.id !== a.id), photos: state.photos.filter((p) => p.eventId !== a.id) };
    case 'older': {
      const ids = new Set(state.events.map((e) => e.id));
      return { ...state, events: [...state.events, ...a.events.filter((e) => !ids.has(e.id))] };
    }
    case 'score': {
      const last = state.scoreTimeline?.at(-1);
      const changed = !last || last.team !== a.score.team || last.adversary !== a.score.adversary;
      const point = { t: new Date().toISOString(), team: a.score.team, adversary: a.score.adversary };
      return { ...state, score: a.score, contributions: a.contributions, scoreTimeline: changed ? [...(state.scoreTimeline ?? []), point] : state.scoreTimeline };
    }
    case 'energy':
      return { ...state, energy: { value: a.value, alert: a.alert } };
    case 'mission':
      return { ...state, mission: a.mission };
    case 'stats':
      return { ...state, stats: a.stats, ticker: a.ticker };
    case 'prediction':
      return state.prediction && state.prediction.id > a.prediction.id ? state : { ...state, prediction: a.prediction };
    case 'bulletin':
      return { ...state, bulletin: a.bulletin };
    case 'photos':
      return { ...state, photos: a.photos };
    case 'reactions':
      return { ...state, events: state.events.map((e) => (e.id === a.eventId ? { ...e, reactions: a.reactions } : e)) };
    case 'encouragement':
      return { ...state, encouragements: state.encouragements.map((x) => (x.id === a.id ? { ...x, count: a.count } : x)) };
    case 'viewers':
      return { ...state, viewers: a.viewers };
    case 'night':
      return { ...state, night: { ...state.night, ...a.night, votesOpen: a.night.votesOpen ?? state.night.votesOpen } };
  }
}

/**
 * État complet du direct : chargement initial (/api/overview) puis mises à jour SSE (/api/stream).
 * Reconnexion automatique avec rechargement de l'état si la connexion est perdue.
 */
export function useLiveStream() {
  const [data, dispatch] = useReducer(reducer, null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [celebrations, setCelebrations] = useState<Celebration[]>([]);
  const [cheers, setCheers] = useState<TickerItem[]>([]);
  const [skew, setSkew] = useState(0);
  const keyRef = useRef(0);
  const [newIds, setNewIds] = useState<Set<number>>(new Set());

  const load = useCallback(async () => {
    try {
      const overview = await api.get<Overview>('/api/overview');
      setSkew(Date.parse(overview.night.now) - Date.now());
      dispatch({ type: 'init', overview });
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    let es: EventSource | null = null;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let closed = false;

    const connect = () => {
      es = new EventSource('/api/stream');
      const on = (name: string, fn: (d: any) => void) =>
        es!.addEventListener(name, (ev) => {
          try {
            fn(JSON.parse((ev as MessageEvent).data));
          } catch {
            /* message illisible : ignoré */
          }
        });
      es.onopen = () => {
        setConnected(true);
        void load();
      };
      es.onerror = () => {
        setConnected(false);
        if (es?.readyState === EventSource.CLOSED && !closed) {
          es.close();
          retry = setTimeout(connect, 3000);
        }
      };
      on('event.created', (event: LiveEvent) => {
        dispatch({ type: 'event.created', event });
        setNewIds((s) => new Set(s).add(event.id));
      });
      on('event.updated', (event: LiveEvent) => dispatch({ type: 'event.updated', event }));
      on('event.hidden', (d: { id: number }) => dispatch({ type: 'event.hidden', id: d.id }));
      on('score.updated', (d) => dispatch({ type: 'score', score: d.score, contributions: d.contributions }));
      on('energy.updated', (d) => dispatch({ type: 'energy', value: d.value, alert: d.alert }));
      on('mission.updated', (mission: Mission) => dispatch({ type: 'mission', mission }));
      on('stats.updated', (d) => dispatch({ type: 'stats', stats: d.stats, ticker: d.ticker }));
      for (const n of ['prediction.opened', 'prediction.updated', 'prediction.resolved']) on(n, (prediction: Prediction) => dispatch({ type: 'prediction', prediction }));
      on('bulletin', (bulletin: Bulletin) => dispatch({ type: 'bulletin', bulletin }));
      on('photos.updated', (photos: Photo[]) => dispatch({ type: 'photos', photos }));
      on('reactions.updated', (d) => dispatch({ type: 'reactions', eventId: d.eventId, reactions: d.reactions }));
      on('encouragement', (d: { id: string; text: string; count: number; via?: 'site' | 'discord' }) => {
        dispatch({ type: 'encouragement', id: d.id, count: d.count });
        const text = d.id === 'energie' ? d.text : `📣 ${d.via === 'discord' ? 'Depuis Discord' : 'Le public'} : « ${d.text} »`;
        setCheers((c) => [...c.slice(-9), { id: `${d.id}-${d.count}-${Date.now()}`, text }]);
      });
      on('viewers', (viewers: Viewers) => dispatch({ type: 'viewers', viewers }));
      on('night.state', (night) => {
        dispatch({ type: 'night', night });
        if (night.summaryReady) void load();
      });
      on('celebration', (d: { kind: CelebrationKind; title?: string; team?: Celebration['team'] }) => {
        keyRef.current += 1;
        const c: Celebration = { kind: d.kind, title: d.title, team: d.team, key: keyRef.current };
        setCelebrations((q) => [...q.slice(-3), c]);
      });
    };

    void load();
    connect();
    return () => {
      closed = true;
      if (retry) clearTimeout(retry);
      es?.close();
    };
  }, [load]);

  const loadOlder = useCallback(async () => {
    if (!data?.events.length) return false;
    const oldest = Math.min(...data.events.map((e) => e.id));
    const res = await api.get<{ events: LiveEvent[]; hasMore: boolean }>(`/api/events?before=${oldest}&limit=30`);
    dispatch({ type: 'older', events: res.events });
    return res.hasMore;
  }, [data?.events]);

  const nextCelebration = useCallback(() => setCelebrations((q) => q.slice(1)), []);

  return { data, connected, error, celebration: celebrations[0] ?? null, nextCelebration, cheers, skew, newIds, loadOlder, reload: load };
}

export type LiveStream = ReturnType<typeof useLiveStream>;
