import { useLiveStream } from './hooks/useLiveStream';
import { LivePage } from './pages/LivePage';
import { TvPage } from './pages/TvPage';
import { ResumePage } from './pages/ResumePage';
import { RegiePage } from './pages/RegiePage';

function Public({ page }: { page: 'live' | 'tv' | 'resume' }) {
  const stream = useLiveStream();
  if (page === 'tv') return <TvPage stream={stream} />;
  if (page === 'resume') return <ResumePage stream={stream} />;
  return <LivePage stream={stream} />;
}

/** Routage minimal par chemin : /, /tv, /resume, /regie. */
export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  if (path === '/regie') return <RegiePage />;
  if (path === '/tv') return <Public page="tv" />;
  if (path === '/resume') return <Public page="resume" />;
  return <Public page="live" />;
}
