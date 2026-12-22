import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpenText,
  CalendarDays,
  ChevronRight,
  Dumbbell,
  Flame,
  Ghost,
  Layers,
  Timer,
  TrendingUp,
} from 'lucide-react';
import benchmarksData from '../data/benchmarks.json';
import type { Benchmark, DiaryRecord } from '../types';
import { useAppStore } from '../store/useAppStore';
import {
  benchmarkBestLabel,
  isSameDay,
  latestPr,
  liftName,
  weekStats,
} from '../lib/stats';
import { finalGhostComparison } from '../lib/ghost';
import { formatMs, formatWeekdayLong, formatWeight, SCORE_LABEL } from '../lib/format';
import { TagBadge } from '../components/ui';
import { Bell } from 'lucide-react';
import { useUiStore } from '../store/useUiStore';

const BENCHMARKS = benchmarksData as Benchmark[];

const QUICK_STARTS = [
  { to: '/timer?mode=fortime&cap=720', label: 'For Time', sub: 'Cap 12:00', icon: Timer, tone: 'green' },
  { to: '/timer?mode=amrap&minutes=10', label: 'AMRAP', sub: '10 minutos', icon: Layers, tone: 'violet' },
  { to: '/timer?mode=emom&rounds=10&interval=60', label: 'EMOM', sub: '10 × 1:00', icon: CalendarDays, tone: 'blue' },
  { to: '/timer?mode=tabata&rounds=8&work=20&rest=10', label: 'Tabata', sub: '8 × 20s / 10s', icon: Flame, tone: 'yellow' },
] as const;

function greetingFor(hour: number): string {
  if (hour < 5) return 'Boa madrugada';
  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';
  return 'Boa noite';
}

function dayOfYear(date: Date): number {
  const start = new Date(date.getFullYear(), 0, 0);
  return Math.floor((date.getTime() - start.getTime()) / 86400000);
}

function recentGhostLine(record: DiaryRecord): string | null {
  const cmp = finalGhostComparison(
    {
      mode: record.mode,
      scoreType: record.scoreType,
      resultTimeMs: record.resultTimeMs,
      rounds: record.rounds,
      extraReps: record.extraReps,
      dnf: record.dnf,
    },
    record.ghost,
  );
  return cmp ? cmp.headline : null;
}

export function HomeScreen() {
  const records = useAppStore((s) => s.records);
  const prs = useAppStore((s) => s.prs);
  const settings = useAppStore((s) => s.settings);
  const openSettings = useUiStore((s) => s.openSettings);
  const today = useMemo(() => new Date(), []);
  const backupDue = useMemo(() => {
    const days = Number(settings.backupReminderDays ?? 7);
    if (!days || days <= 0) return false;
    const hasData = records.length > 0 || prs.length > 0;
    if (!hasData) return false;
    const last = settings.lastBackupAt ? Number(settings.lastBackupAt) : 0;
    if (!last) return true;
    return (Date.now() - last) >= days * 24 * 60 * 60 * 1000;
  }, [settings.backupReminderDays, settings.lastBackupAt, records.length, prs.length]);

  const girls = useMemo(() => BENCHMARKS.filter((b) => b.category === 'girls'), []);
  const featured = useMemo(() => girls[dayOfYear(today) % girls.length], [girls, today]);
  const week = useMemo(() => weekStats(records, today), [records, today]);
  const pr = useMemo(() => latestPr(prs), [prs]);
  const recent = useMemo(() => [...records].sort((a, b) => b.completedAt - a.completedAt).slice(0, 3), [records]);
  const featuredBest = benchmarkBestLabel(featured.id, records, prs, settings.unit);
  const maxDayCount = Math.max(1, ...week.days.map((d) => d.count));

  return (
    <div className="page home-page">
      <header className="page-greeting">
        <div>
          <span className="eyebrow">
            <span className="slash">//</span> {formatWeekdayLong(today)}
          </span>
          <h1 className="greeting-title">
            {greetingFor(today.getHours())}, <em>atleta.</em>
          </h1>
        </div>
        <p className="greeting-sub">Sem perder a conta. Nem o fôlego.</p>
      </header>

      {backupDue && (
        <div className="card backup-reminder" role="status">
          <div className="backup-reminder-copy">
            <Bell size={18} />
            <div>
              <strong>Hora de fazer backup</strong>
              <p>Exporte seus dados e guarde no Google Drive para não perder seu histórico.</p>
            </div>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={openSettings}>Fazer backup</button>
        </div>
      )}

      <section className="home-top">
        <article className="hero-card">
          <div className="hero-copy">
            <span className="eyebrow eyebrow-light">
              <span className="slash">//</span> WOD em destaque · {SCORE_LABEL[featured.scoreType]}
            </span>
            <h2 className="hero-name">{featured.name}</h2>
            <p className="hero-format">{featured.format}</p>
            <p className="hero-summary">{featured.summary}</p>
            <div className="hero-actions">
              <Link to={`/wods/${featured.id}`} className="btn btn-primary">
                Ver WOD <ArrowUpRight size={18} />
              </Link>
              <Link to={`/timer?benchmark=${featured.id}`} className="btn btn-hero-ghost">
                <Timer size={17} /> Iniciar no timer
              </Link>
            </div>
            {featuredBest && (
              <p className="hero-best">
                <TrendingUp size={15} /> Seu melhor neste WOD: <strong>{featuredBest}</strong>
              </p>
            )}
          </div>
          <div className="hero-art" aria-hidden="true">
            <div className="hero-ring hero-ring-a" />
            <div className="hero-ring hero-ring-b" />
            <div className="hero-ring hero-ring-c" />
            <span className="hero-art-word">WOD</span>
            <span className="hero-art-tag">Nº {String(dayOfYear(today)).padStart(3, '0')}</span>
          </div>
        </article>

        <aside className="home-side">
          <article className="card week-card">
            <div className="card-head">
              <span className="eyebrow">Sua semana</span>
              <span className="pill pill-lime">
                {week.count} {week.count === 1 ? 'treino' : 'treinos'}
              </span>
            </div>
            <div className="week-bars" aria-label={`${week.count} treinos nesta semana`}>
              {week.days.map((day) => {
                const isToday = isSameDay(day.date, today);
                const initial = day.date.toLocaleDateString('pt-BR', { weekday: 'narrow' }).toUpperCase();
                return (
                  <div key={day.date.toISOString()} className={`week-day ${isToday ? 'is-today' : ''} ${day.trained ? 'is-trained' : ''}`}>
                    <div className="week-bar-track">
                      <div className="week-bar-fill" style={{ height: day.trained ? `${Math.max(28, (day.count / maxDayCount) * 100)}%` : '0%' }} />
                    </div>
                    <span>{initial}</span>
                  </div>
                );
              })}
            </div>
            <div className="week-metrics">
              <div>
                <strong>{week.totalRounds}</strong>
                <span>rounds na semana</span>
              </div>
              <div>
                <strong>{formatMs(week.totalMs)}</strong>
                <span>tempo em treino</span>
              </div>
            </div>
          </article>

          <article className="card pr-mini-card">
            <div className="card-head">
              <span className="eyebrow">Último PR</span>
              <Dumbbell size={18} className="muted-icon" />
            </div>
            {pr ? (
              <>
                <p className="pr-mini-lift">{liftName(pr.liftId)}</p>
                <p className="pr-mini-value">
                  {formatWeight(settings.unit === 'kg' ? pr.weightKg : pr.weightKg / 0.45359237, settings.unit)}
                  <span>{pr.repMax}</span>
                </p>
                <Link to={`/cargas/${pr.liftId}`} className="text-link">
                  Abrir tabela de porcentagens <ChevronRight size={15} />
                </Link>
              </>
            ) : (
              <>
                <p className="pr-mini-empty">Seu primeiro PR merece lugar de destaque.</p>
                <Link to="/cargas" className="text-link">
                  Registrar uma carga <ChevronRight size={15} />
                </Link>
              </>
            )}
          </article>
        </aside>
      </section>

      <section className="home-section">
        <div className="section-head">
          <div>
            <span className="eyebrow">Início rápido</span>
            <h2 className="section-title">Escolha o formato. A gente conta.</h2>
          </div>
          <Link to="/timer" className="text-link">
            Configurar do zero <ArrowRight size={15} />
          </Link>
        </div>
        <div className="quick-grid">
          {QUICK_STARTS.map((item) => {
            const Icon = item.icon;
            return (
              <Link key={item.label} to={item.to} className={`quick-card quick-${item.tone}`}>
                <span className="quick-icon">
                  <Icon size={22} />
                </span>
                <span className="quick-copy">
                  <strong>{item.label}</strong>
                  <small>{item.sub}</small>
                </span>
                <ArrowUpRight size={19} className="quick-arrow" />
              </Link>
            );
          })}
        </div>
      </section>

      <section className="home-section">
        <div className="section-head">
          <div>
            <span className="eyebrow">Diário</span>
            <h2 className="section-title">Últimos treinos</h2>
          </div>
          <Link to="/diario" className="text-link">
            Ver diário completo <ArrowRight size={15} />
          </Link>
        </div>
        {recent.length === 0 ? (
          <div className="empty-panel">
            <span className="empty-icon">
              <BookOpenText size={22} />
            </span>
            <div>
              <strong>Seu diário está esperando o primeiro WOD.</strong>
              <p>Escolha um timer, segure para finalizar e salve com a sua tag: RX, Scaled ou Foundations.</p>
            </div>
            <Link to="/timer" className="btn btn-dark">
              Começar agora
            </Link>
          </div>
        ) : (
          <div className="recent-list">
            {recent.map((record) => {
              const ghostLine = recentGhostLine(record);
              const score = record.scoreType === 'time' && record.resultTimeMs != null
                ? formatMs(record.resultTimeMs)
                : `${record.rounds} ${record.rounds === 1 ? 'round' : 'rounds'}${record.extraReps ? ` + ${record.extraReps}` : ''}`;
              return (
                <Link key={record.id} to={`/diario/${record.id}`} className="card recent-card">
                  <div className="recent-main">
                    <div className="recent-meta">
                      <span>
                        {new Date(record.completedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '')}
                      </span>
                      <TagBadge tag={record.tag} size="sm" />
                    </div>
                    <strong className="recent-name">{record.workoutName}</strong>
                    <small className="recent-mode">{record.mode === 'fortime' ? 'For Time' : record.mode === 'amrap' ? 'AMRAP' : record.mode === 'emom' ? 'EMOM' : 'Tabata'}</small>
                    {ghostLine && (
                      <span className={`ghost-line ${record.ghost ? '' : ''}`}>
                        <Ghost size={14} /> {ghostLine}
                      </span>
                    )}
                  </div>
                  <div className="recent-score">
                    <strong>{score}</strong>
                    <ChevronRight size={18} />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
