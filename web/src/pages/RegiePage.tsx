import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, Eye, EyeOff, LogOut, RefreshCw, XCircle } from 'lucide-react';
import { api, ApiError } from '../lib/api';
import { hourMinute, timeAgo, TYPE_META } from '../lib/format';
import type { LiveEvent, Mission, NightInfo, Score } from '../lib/types';

const TOKEN_KEY = 'nuit-regie-token';

interface ServiceStatus {
  configured?: boolean;
  ok?: boolean;
  lastOkAt?: string | null;
  lastError?: string | null;
}

interface CommandCenter {
  now: string;
  night: NightInfo;
  score: Score;
  energy: number;
  lastActivityAt: string;
  groups: { id: string; name: string; color: string; lastActivityAt: string | null; silentMinutes: number | null; alert: boolean; commits: number; highlights: number; contribution: number }[];
  failures: { id: number; type: string; title: string; repo: string | null; team: string | null; createdAt: string }[];
  mission: Mission;
  services: {
    database: ServiceStatus & { kind: string; pending: number };
    ai: { paused: boolean; quotaRemaining: number; maxPerMinute: number; rejected: number; providers: { name: string; configured: boolean; lastOkAt: string | null; lastError: string | null; failures: number; successes: number }[] };
    telegram: ServiceStatus & { allowedUsers: number; lastUpdateAt: string | null };
    discord: ServiceStatus & { pending: number; sent: number };
    queue: { length: number; processed: number; failed: number };
    sse: { clients: number; peak?: number };
    github: { webhookSecret: boolean; polling: boolean; lastPollAt: string | null };
  };
  settings: { aiPaused: boolean; idlePaused: boolean };
  predictionTemplates: { id: string; question: string }[];
  pendingPhotos: { id: number; proposedCaption: string | null; finalCaption: string | null; createdAt: string }[];
  recentEvents: (LiveEvent & { hidden: boolean })[];
  story: { summary: string; updatedAt: string };
}

function Card({ title, children, className = '' }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`panel p-4 ${className}`}>
      <h2 className="mb-2 font-display text-2xl text-gold-300">{title}</h2>
      {children}
    </section>
  );
}

function Dot({ state }: { state: 'ok' | 'warn' | 'off' | 'error' }) {
  const c = { ok: 'bg-emerald-400', warn: 'bg-amber-400', off: 'bg-white/30', error: 'bg-bug-500' }[state];
  return <span className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${c}`} aria-label={state} />;
}

/** Régie et centre de commande du chef d'équipe. */
export function RegiePage() {
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) ?? '');
  const [input, setInput] = useState('');
  const [cc, setCc] = useState<CommandCenter | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      setCc(await api.get<CommandCenter>('/api/admin/command-center', token));
      setError(null);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        sessionStorage.removeItem(TOKEN_KEY);
        setToken('');
      }
      setError((e as Error).message);
    }
  }, [token]);

  useEffect(() => {
    void refresh();
    const t = setInterval(refresh, 5000);
    return () => clearInterval(t);
  }, [refresh]);

  const act = async (url: string, body: unknown, ok: string) => {
    try {
      await api.post(url, body, token);
      setFlash(ok);
      setTimeout(() => setFlash(null), 2500);
      void refresh();
    } catch (e) {
      setFlash(`⚠️ ${(e as Error).message}`);
    }
  };

  if (!token) {
    const login = (e: FormEvent) => {
      e.preventDefault();
      sessionStorage.setItem(TOKEN_KEY, input);
      setToken(input);
    };
    return (
      <div className="grid min-h-dvh place-items-center p-4">
        <form onSubmit={login} className="panel w-full max-w-sm space-y-3 p-6">
          <h1 className="font-display text-4xl text-gold-300">Régie</h1>
          <label className="block text-sm text-white/70" htmlFor="token">
            Jeton de la Régie (ADMIN_TOKEN)
          </label>
          <input id="token" type="password" autoComplete="current-password" value={input} onChange={(e) => setInput(e.target.value)} className="focus-ring w-full rounded-lg bg-night-950 px-3 py-2 ring-1 ring-white/15" />
          {error && <p className="text-sm text-bug-400">{error}</p>}
          <button className="focus-ring w-full rounded-lg bg-gold-400 py-2 font-bold text-night-950">Entrer</button>
        </form>
      </div>
    );
  }

  if (!cc) return <p className="p-6 text-white/60">{error ?? 'Chargement du centre de commande…'}</p>;
  const tz = cc.night.tz;
  const s = cc.services;
  const svc = (configured: boolean | undefined, lastError: string | null | undefined, lastOkAt?: string | null): 'ok' | 'warn' | 'off' | 'error' =>
    !configured ? 'off' : lastError ? 'error' : lastOkAt ? 'ok' : 'warn';

  return (
    <div className="mx-auto max-w-7xl space-y-4 p-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl text-gold-300">Régie · Centre de commande</h1>
          <p className="text-sm text-white/60">
            {cc.night.state === 'before' ? 'Avant-match' : cc.night.state === 'live' ? 'En direct' : 'Terminé'} · Score {cc.score.team} – {cc.score.adversary} · Énergie {cc.energy} · Dernière activité {timeAgo(cc.lastActivityAt, Date.parse(cc.now))}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {flash && <span className="rounded-lg bg-white/10 px-3 py-1 text-sm" role="status">{flash}</span>}
          <button onClick={refresh} className="focus-ring rounded-lg bg-white/5 p-2 hover:bg-white/10" aria-label="Rafraîchir">
            <RefreshCw size={18} />
          </button>
          <button
            onClick={() => {
              sessionStorage.removeItem(TOKEN_KEY);
              setToken('');
            }}
            className="focus-ring flex items-center gap-1 rounded-lg bg-white/5 px-3 py-2 text-sm hover:bg-white/10"
          >
            <LogOut size={16} /> Quitter
          </button>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Actions">
          <Announcement onSend={(text, highlight) => act('/api/admin/announcement', { text, highlight }, 'Annonce publiée')} />
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn onClick={() => act('/api/admin/relance', { kind: 'stat' }, 'Moment Stat lancé')}>📊 Moment Stat</Btn>
            <Btn onClick={() => act('/api/admin/relance', { kind: 'flashback' }, 'Flashback lancé')}>⏪ Flashback</Btn>
            <Btn onClick={() => act('/api/admin/relance', { kind: 'commentaire' }, 'Commentaire lancé')}>🌙 Commentaire</Btn>
            <Btn onClick={() => act('/api/admin/bulletin', {}, 'Journal en préparation')}>📰 Journal maintenant</Btn>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn onClick={() => act('/api/admin/settings', { aiPaused: !cc.settings.aiPaused }, cc.settings.aiPaused ? 'IA rallumée' : 'IA coupée')} danger={cc.settings.aiPaused}>
              {cc.settings.aiPaused ? '▶️ Rallumer l’IA' : '⏸️ Couper l’IA'}
            </Btn>
            <Btn onClick={() => act('/api/admin/settings', { idlePaused: !cc.settings.idlePaused }, cc.settings.idlePaused ? 'Temps morts rallumés' : 'Temps morts coupés')} danger={cc.settings.idlePaused}>
              {cc.settings.idlePaused ? '▶️ Rallumer les temps morts' : '⏸️ Couper les temps morts'}
            </Btn>
          </div>
          <h3 className="mt-4 font-semibold">Lancer un pronostic</h3>
          <div className="mt-1 flex flex-col gap-1.5">
            {cc.predictionTemplates.map((t) => (
              <Btn key={t.id} onClick={() => act('/api/admin/prediction', { templateId: t.id }, 'Pronostic lancé')}>
                🔮 {t.question}
              </Btn>
            ))}
          </div>
        </Card>

        <Card title="Mission">
          <p className="text-sm text-white/70">
            {cc.mission.done} / {cc.mission.total} objectifs atteints
          </p>
          <ul className="thin-scroll mt-2 max-h-80 space-y-1 overflow-y-auto text-sm">
            {cc.mission.objectives.map((o) => (
              <li key={o.id} className="flex items-center gap-2">
                {o.state === 'closed' ? <CheckCircle2 size={15} className="text-emerald-400" /> : <span className="h-3.5 w-3.5 rounded-full ring-1 ring-white/30" />}
                <span className="truncate">{o.title}</span>
                <span className="ml-auto text-xs text-white/40">{o.repo}</span>
              </li>
            ))}
            {cc.mission.objectives.length === 0 && <li className="text-white/50">Créez des issues avec le label « objectif ».</li>}
          </ul>
        </Card>

        <Card title="Photos en attente">
          {cc.pendingPhotos.length === 0 ? (
            <p className="text-sm text-white/50">Aucune photo en attente de validation.</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {cc.pendingPhotos.map((p) => (
                <li key={p.id} className="rounded-lg bg-white/5 p-2">
                  <p>« {p.finalCaption ?? p.proposedCaption ?? 'légende en préparation…'} »</p>
                  <div className="mt-1 flex gap-2">
                    <Btn onClick={() => act(`/api/admin/photos/${p.id}/publish`, {}, 'Photo publiée')}>✅ Publier</Btn>
                    <Btn danger onClick={() => act(`/api/admin/photos/${p.id}/reject`, {}, 'Photo refusée')}>
                      ❌ Refuser
                    </Btn>
                  </div>
                </li>
              ))}
            </ul>
          )}
          <h3 className="mt-4 font-semibold">Mémoire narrative de l’IA</h3>
          <p className="mt-1 text-xs leading-relaxed text-white/60">{cc.story.summary || '(vide pour l’instant)'}</p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Groupes">
          <ul className="space-y-2">
            {cc.groups.map((g) => (
              <li key={g.id} className={`rounded-lg p-2 ${g.alert ? 'bg-bug-500/15 ring-1 ring-bug-500/50' : 'bg-white/5'}`}>
                <div className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: g.color }} />
                  <strong>{g.name}</strong>
                  {g.alert && <AlertTriangle size={16} className="text-bug-400" aria-label="Silencieux depuis plus de 45 minutes" />}
                  <span className="ml-auto text-sm text-white/60">{g.lastActivityAt ? timeAgo(g.lastActivityAt, Date.parse(cc.now)) : 'aucune activité'}</span>
                </div>
                <p className="text-xs text-white/50">
                  {g.commits} commits · {g.highlights} moments forts · {g.contribution} pts apportés
                </p>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Services">
          <ul className="space-y-1.5 text-sm">
            <li className="flex items-center gap-2">
              <Dot state={s.database.kind === 'memory' ? 'warn' : s.database.ok ? 'ok' : 'error'} /> Base : {s.database.kind === 'memory' ? 'mémoire (pas de DATABASE_URL)' : 'PostgreSQL'}
              {s.database.pending > 0 && ` · ${s.database.pending} écriture(s) en attente`}
              {s.database.lastError && <span className="text-bug-400"> · {s.database.lastError}</span>}
            </li>
            {s.ai.providers.map((p) => (
              <li key={p.name} className="flex items-center gap-2">
                <Dot state={s.ai.paused ? 'off' : svc(p.configured, p.lastError && (!p.lastOkAt || p.lastError) ? p.lastError : null, p.lastOkAt)} /> IA {p.name} : {p.configured ? `${p.successes} ok / ${p.failures} échecs` : 'non configurée'}
                {p.lastError && <span className="truncate text-xs text-bug-400" title={p.lastError}> · {p.lastError}</span>}
              </li>
            ))}
            {s.ai.providers.length === 0 && (
              <li className="flex items-center gap-2">
                <Dot state="off" /> IA : aucun fournisseur (textes de secours)
              </li>
            )}
            <li className="pl-4 text-xs text-white/60">
              Quota estimé : {s.ai.quotaRemaining}/{s.ai.maxPerMinute} par minute · {s.ai.rejected} réponses rejetées par la modération · file : {s.queue.length}
            </li>
            <li className="flex items-center gap-2">
              <Dot state={svc(s.telegram.configured, s.telegram.lastError, s.telegram.lastOkAt ?? s.telegram.lastUpdateAt)} /> Telegram : {s.telegram.configured ? `${s.telegram.allowedUsers} photographe(s) autorisé(s)` : 'non configuré'}
              {s.telegram.lastUpdateAt && ` · dernier message ${timeAgo(s.telegram.lastUpdateAt, Date.parse(cc.now))}`}
            </li>
            <li className="flex items-center gap-2">
              <Dot state={svc(s.discord.configured, s.discord.lastError, s.discord.lastOkAt)} /> Discord : {s.discord.configured ? `${s.discord.sent} envoyés, ${s.discord.pending} en attente` : 'désactivé'}
            </li>
            <li className="flex items-center gap-2">
              <Dot state={s.github.webhookSecret ? 'ok' : 'error'} /> GitHub : {s.github.webhookSecret ? 'webhook signé' : 'secret manquant'}
              {s.github.polling && ` · plan B actif${s.github.lastPollAt ? ` (${timeAgo(s.github.lastPollAt, Date.parse(cc.now))})` : ''}`}
            </li>
            <li className="flex items-center gap-2">
              <Dot state="ok" /> {s.sse.clients} écran(s) connecté(s) au direct{s.sse.peak ? ` (record : ${s.sse.peak})` : ''}
            </li>
          </ul>
        </Card>

        <Card title="Échecs récents (CI, déploiements)">
          {cc.failures.length === 0 ? (
            <p className="text-sm text-white/50">Aucun échec. 🎉</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {cc.failures.map((f) => (
                <li key={f.id} className="flex gap-2">
                  <XCircle size={16} className="mt-0.5 shrink-0 text-bug-400" />
                  <span className="text-white/60 tabular-nums">{hourMinute(f.createdAt, tz)}</span>
                  <span className="truncate">{f.title}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Modération du fil">
        <ul className="divide-y divide-white/5 text-sm">
          {cc.recentEvents.map((e) => (
            <li key={e.id} className={`flex items-center gap-3 py-1.5 ${e.hidden ? 'opacity-40' : ''}`}>
              <span className="w-12 shrink-0 text-white/50 tabular-nums">{hourMinute(e.createdAt, tz)}</span>
              <span aria-hidden>{TYPE_META[e.type]?.icon}</span>
              <span className="min-w-0 flex-1 truncate" title={e.commentary ?? ''}>
                {e.title} <span className="text-white/40">— {e.commentary ?? '…'}</span>
              </span>
              {e.photoUrl && !e.hidden && <img src={e.photoUrl} alt="" className="h-8 w-8 rounded object-cover" />}
              <button
                onClick={() => act(`/api/admin/events/${e.id}/${e.hidden ? 'unhide' : 'hide'}`, {}, e.hidden ? 'Événement réaffiché' : 'Événement masqué')}
                className="focus-ring flex shrink-0 items-center gap-1 rounded-lg bg-white/5 px-2 py-1 hover:bg-white/10"
              >
                {e.hidden ? <Eye size={14} /> : <EyeOff size={14} />} {e.hidden ? 'Réafficher' : 'Masquer'}
              </button>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function Btn({ children, onClick, danger }: { children: ReactNode; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={`focus-ring rounded-lg px-3 py-1.5 text-left text-sm ring-1 transition ${danger ? 'bg-bug-500/15 ring-bug-500/40 hover:bg-bug-500/25' : 'bg-white/5 ring-white/10 hover:bg-white/10'}`}>
      {children}
    </button>
  );
}

function Announcement({ onSend }: { onSend: (text: string, highlight: boolean) => Promise<void> }) {
  const [text, setText] = useState('');
  const [highlight, setHighlight] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!text.trim()) return;
        await onSend(text.trim(), highlight);
        setText('');
      }}
      className="space-y-2"
    >
      <label htmlFor="annonce" className="text-sm text-white/70">
        Annonce manuelle
      </label>
      <textarea id="annonce" value={text} onChange={(e) => setText(e.target.value)} maxLength={280} rows={2} className="focus-ring w-full rounded-lg bg-night-950 px-3 py-2 text-sm ring-1 ring-white/15" />
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-2 text-sm text-white/70">
          <input type="checkbox" checked={highlight} onChange={(e) => setHighlight(e.target.checked)} /> Plein écran + Discord
        </label>
        <button className="focus-ring rounded-lg bg-gold-400 px-3 py-1.5 text-sm font-bold text-night-950">📣 Publier</button>
      </div>
    </form>
  );
}
