import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BookOpenText, ChevronRight, Dumbbell, Flame, House, Settings2, Timer, WifiOff } from 'lucide-react';
import { Logo, LogoMark } from './Logo';
import { useUiStore } from '../store/useUiStore';
import { useAppStore } from '../store/useAppStore';
import { useNow } from '../lib/useNow';
import { getFrame } from '../lib/timerEngine';
import { formatMs, MODE_LABEL } from '../lib/format';

const NAV = [
  { to: '/', label: 'Início', icon: House, end: true },
  { to: '/timer', label: 'Timer', icon: Timer, end: false },
  { to: '/wods', label: 'WODs', icon: Flame, end: false },
  { to: '/cargas', label: 'Cargas', icon: Dumbbell, end: false },
  { to: '/diario', label: 'Diário', icon: BookOpenText, end: false },
];

function ActiveMiniBar() {
  const session = useAppStore((s) => s.activeSession);
  const location = useLocation();
  const navigate = useNavigate();
  const now = useNow(500, !!session);
  if (!session || location.pathname.startsWith('/treino')) return null;

  const frame = getFrame(session, now);
  const isCompleted = session.status === 'completed';
  const paused = session.pausedAt != null && !isCompleted;
  let timeLabel: string;
  if (isCompleted) timeLabel = 'Resumo';
  else if (frame.phase === 'prep') timeLabel = `${Math.ceil(frame.prepRemainingMs / 1000)}s`;
  else timeLabel = formatMs(frame.displayMs);

  return (
    <button type="button" className={`mini-bar ${isCompleted ? 'is-complete' : ''}`} onClick={() => navigate('/treino')}>
      <span className="mini-bar-pulse" aria-hidden="true" />
      <span className="mini-bar-copy">
        <strong>{isCompleted ? 'Resumo não salvo' : paused ? 'Treino pausado' : frame.phase === 'prep' ? 'Preparação' : 'Treino em andamento'}</strong>
        <small>
          {session.workoutName} · {MODE_LABEL[session.config.mode]}
        </small>
      </span>
      <span className="mini-bar-time">{timeLabel}</span>
      <ChevronRight size={18} />
    </button>
  );
}

export function AppShell() {
  const openSettings = useUiStore((s) => s.openSettings);
  const location = useLocation();

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <NavLink to="/" className="sidebar-logo" aria-label="WODly — Início">
          <Logo size={40} />
        </NavLink>
        <p className="sidebar-tagline">Treino sem perder a conta.</p>
        <nav className="sidebar-nav" aria-label="Navegação principal">
          {NAV.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `side-link ${isActive ? 'is-active' : ''}`}>
                <Icon size={20} strokeWidth={2.2} />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
        <div className="sidebar-foot">
          <div className="offline-card">
            <WifiOff size={18} />
            <div>
              <strong>Offline de verdade</strong>
              <small>Seus dados ficam neste dispositivo. Grátis, sem conta, sem servidor.</small>
            </div>
          </div>
          <button type="button" className="side-link side-settings" onClick={openSettings}>
            <Settings2 size={20} />
            <span>Ajustes</span>
          </button>
        </div>
      </aside>

      <header className="topbar">
        <NavLink to="/" className="topbar-logo" aria-label="WODly — Início">
          <Logo size={32} />
        </NavLink>
        <span className="topbar-screen">{NAV.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to)))?.label ?? 'WODly'}</span>
        <button type="button" className="icon-btn" onClick={openSettings} aria-label="Abrir ajustes">
          <Settings2 size={20} />
        </button>
      </header>

      <main className="main">
        <Outlet />
      </main>

      <nav className="bottom-nav" aria-label="Navegação principal">
        {NAV.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `bottom-link ${isActive ? 'is-active' : ''}`}>
              <Icon size={21} strokeWidth={2.2} />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      <ActiveMiniBar />
    </div>
  );
}

export function FullScreenLoader() {
  return (
    <div className="full-loader">
      <LogoMark size={44} />
    </div>
  );
}
