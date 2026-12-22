import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarDays,
  Check,
  Dumbbell,
  Ghost,
  ListChecks,
  MessageSquareText,
  Repeat2,
  Timer,
  Trash2,
  Trophy,
} from 'lucide-react';
import benchmarksData from '../data/benchmarks.json';
import type { Benchmark, TimerMode } from '../types';
import { useAppStore } from '../store/useAppStore';
import { describeConfig, formatFullDate, formatMs, formatRecordScore, MODE_LABEL, TAG_LABEL } from '../lib/format';
import { finalGhostComparison } from '../lib/ghost';
import { ConfirmDialog, TagBadge } from '../components/ui';

const BENCHMARKS = benchmarksData as Benchmark[];

function repeatLink(record: {
  benchmarkId: string | null;
  workoutName: string;
  mode: TimerMode;
  config: {
    prepSeconds: number;
    forTimeCapSeconds: number;
    targetRounds: number | null;
    amrapSeconds: number;
    emomIntervalSeconds: number;
    emomRounds: number;
    tabataRounds: number;
    tabataWorkSeconds: number;
    tabataRestSeconds: number;
  };
}): string {
  const p = new URLSearchParams();
  if (record.benchmarkId && BENCHMARKS.some((b) => b.id === record.benchmarkId)) {
    p.set('benchmark', record.benchmarkId);
  } else {
    p.set('mode', record.mode);
    p.set('name', record.workoutName);
  }
  p.set('prep', String(record.config.prepSeconds));
  if (record.mode === 'fortime') {
    p.set('cap', String(record.config.forTimeCapSeconds));
    p.set('target', String(record.config.targetRounds ?? 0));
  } else if (record.mode === 'amrap') {
    p.set('amrapSeconds', String(record.config.amrapSeconds));
  } else if (record.mode === 'emom') {
    p.set('interval', String(record.config.emomIntervalSeconds));
    p.set('rounds', String(record.config.emomRounds));
  } else {
    p.set('rounds', String(record.config.tabataRounds));
    p.set('work', String(record.config.tabataWorkSeconds));
    p.set('rest', String(record.config.tabataRestSeconds));
  }
  p.set('ghost', '1');
  return `/timer?${p.toString()}`;
}

export function DiaryDetailScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const records = useAppStore((s) => s.records);
  const deleteRecord = useAppStore((s) => s.deleteRecord);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const record = useMemo(() => records.find((r) => r.id === id) ?? null, [records, id]);
  const justSaved = Boolean((location.state as { saved?: boolean } | null)?.saved);

  if (!record) {
    return (
      <div className="page">
        <div className="empty-panel empty-large">
          <span className="empty-icon">
            <MessageSquareText size={24} />
          </span>
          <div>
            <strong>Registro não encontrado.</strong>
            <p>Ele pode ter sido excluído do diário neste dispositivo.</p>
          </div>
          <Link to="/diario" className="btn btn-primary">
            <ArrowLeft size={17} /> Voltar ao diário
          </Link>
        </div>
      </div>
    );
  }

  const benchmark = record.benchmarkId ? BENCHMARKS.find((b) => b.id === record.benchmarkId) ?? null : null;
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
  const isTime = record.scoreType === 'time' && record.resultTimeMs != null;
  const splitList = record.splitsMs;

  return (
    <div className="page diary-detail-page">
      <Link to="/diario" className="back-link">
        <ArrowLeft size={17} /> Diário de treino
      </Link>

      {justSaved && (
        <div className="saved-banner" role="status">
          <span className="saved-check">
            <Check size={17} />
          </span>
          <div>
            <strong>Treino salvo no diário.</strong>
            <p>Seus splits, notas e esta marca já estão valendo como referência para o próximo Fantasma.</p>
          </div>
        </div>
      )}

      <header className="detail-head">
        <div className="detail-head-main">
          <div className="diary-card-badges">
            <TagBadge tag={record.tag} />
            <span className="pill pill-dark">{MODE_LABEL[record.mode]}</span>
            {record.dnf && <span className="pill pill-orange">DNF · não completou</span>}
            {benchmark && <span className={`cat-badge cat-${benchmark.category}`}>{benchmark.name}</span>}
          </div>
          <h1 className="detail-title">{record.workoutName}</h1>
          <p className="detail-date">
            <CalendarDays size={15} /> {formatFullDate(record.completedAt)} · {describeConfig(record.config)}
          </p>
        </div>
        <div className="detail-score-card">
          <span className="eyebrow">{isTime ? 'Tempo final' : record.mode === 'amrap' ? 'Rounds + reps' : 'Rounds completos'}</span>
          <strong>{formatRecordScore(record)}</strong>
          <small>
            {TAG_LABEL[record.tag]} · {formatMs(record.elapsedMs)} de relógio ativo
          </small>
        </div>
      </header>

      <div className="detail-grid">
        <div className="detail-main">
          {cmp && record.ghost && (
            <section className={`card detail-ghost-card ghost-card-${cmp.status}`}>
              <div className="detail-ghost-icon">
                <Ghost size={22} />
              </div>
              <div>
                <span className="eyebrow">Contra o Fantasma</span>
                <h2>{cmp.headline}</h2>
                <p>{cmp.detail} · {record.ghost.workoutName}</p>
              </div>
            </section>
          )}

          <section className="card detail-metrics">
            <div className="card-head">
              <span className="eyebrow">Resultado do timer</span>
              <span className="pill pill-dark">{MODE_LABEL[record.mode]}</span>
            </div>
            <div className="detail-metric-grid">
              {isTime ? (
                <div className="detail-metric is-highlight">
                  <span>Tempo final</span>
                  <strong>{formatMs(record.resultTimeMs ?? 0)}</strong>
                  <small>registrado no último toque</small>
                </div>
              ) : (
                <div className="detail-metric is-highlight">
                  <span>Rounds completos</span>
                  <strong>{record.rounds}</strong>
                  <small>
                    {record.extraReps > 0 ? `+ ${record.extraReps} reps extras` : record.mode === 'amrap' ? 'sem reps extras' : 'contagem do timer'}
                  </small>
                </div>
              )}
              <div className="detail-metric">
                <span>Relógio ativo</span>
                <strong>{formatMs(record.elapsedMs)}</strong>
                <small>pausas não contam</small>
              </div>
              <div className="detail-metric">
                <span>Rounds manuais</span>
                <strong>{splitList.length}</strong>
                <small>{splitList.length === 1 ? 'toque registrado' : 'toques registrados'}</small>
              </div>
              <div className="detail-metric">
                <span>Tag</span>
                <strong>{record.tag}</strong>
                <small>obrigatória no registro</small>
              </div>
            </div>
          </section>

          {(record.exercises ?? []).length > 0 && (
            <section className="card detail-exercises">
              <div className="card-head">
                <div>
                  <span className="eyebrow">
                    <ListChecks size={14} /> Checklist de exercícios
                  </span>
                  <h3 className="card-title">O que foi marcado</h3>
                </div>
                <span className="pill pill-dark">
                  {(record.exercises ?? []).reduce((sum: number, ex: any) => sum + Math.min(ex.repsDone ?? ex.done ?? 0, ex.targetReps ?? ex.rounds ?? 0), 0)}/
                  {(record.exercises ?? []).reduce((sum: number, ex: any) => sum + (ex.targetReps ?? ex.rounds ?? 0), 0)} {typeof (record.exercises ?? [])[0]?.targetReps === 'number' ? 'reps' : 'marcados'}
                </span>
              </div>
              <ul className="summary-exercise-list">
                {(record.exercises ?? []).map((ex: any) => {
                  const target = ex.targetReps ?? ex.rounds ?? 1;
                  const done = ex.repsDone ?? ex.done ?? 0;
                  const complete = done >= target;
                  const isReps = typeof ex.targetReps === 'number';
                  return (
                    <li key={ex.id} className={complete ? 'is-done' : 'is-partial'}>
                      <span className="summary-exercise-check" aria-hidden="true">
                        {complete ? <Check size={14} /> : done}
                      </span>
                      <span className="summary-exercise-copy">
                        <strong>{ex.name}</strong>
                        <small>{isReps ? `${target} reps` : (ex.quantity?.trim() || '1')}</small>
                      </span>
                      <span className="summary-exercise-progress">
                        {done}/{target} {isReps ? 'reps' : (target === 1 ? 'round' : 'rounds')}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {splitList.length > 0 && (
            <section className="card detail-splits">
              <div className="card-head">
                <div>
                  <span className="eyebrow">Splits por round</span>
                  <h3 className="card-title">Onde o treino aconteceu</h3>
                </div>
                <span className="pill pill-dark">{splitList.length} rounds</span>
              </div>
              <div className="splits-table">
                <div className="splits-row splits-head-row">
                  <span>Round</span>
                  <span>Tempo acumulado</span>
                  <span>Parcial</span>
                </div>
                {splitList.map((split, index) => {
                  const lap = split - (index === 0 ? 0 : splitList[index - 1]);
                  return (
                    <div className="splits-row" key={index}>
                      <span className="split-round">{String(index + 1).padStart(2, '0')}</span>
                      <strong>{formatMs(split)}</strong>
                      <span className="split-lap">+{formatMs(lap)}</span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="card detail-notes">
            <div className="card-head">
              <span className="eyebrow">
                <MessageSquareText size={14} /> Notas do treino
              </span>
            </div>
            {record.notes ? (
              <blockquote className="notes-quote">“{record.notes}”</blockquote>
            ) : (
              <p className="notes-empty">Nenhuma nota registrada neste treino.</p>
            )}
          </section>
        </div>

        <aside className="detail-side">
          <section className="card detail-info-card">
            <span className="eyebrow">Configuração do timer</span>
            <dl className="summary-details-list">
              <div>
                <dt>Formato</dt>
                <dd>{describeConfig(record.config)}</dd>
              </div>
              <div>
                <dt>Preparação</dt>
                <dd>{record.config.prepSeconds > 0 ? `${record.config.prepSeconds}s` : 'sem contagem'}</dd>
              </div>
              <div>
                <dt>Data do registro</dt>
                <dd>{formatFullDate(record.completedAt)}</dd>
              </div>
              <div>
                <dt>Benchmark</dt>
                <dd>{benchmark ? benchmark.name : 'Treino livre / nome próprio'}</dd>
              </div>
              <div>
                <dt>Regra do Fantasma</dt>
                <dd>
                  {record.mode === 'fortime' || record.mode === 'amrap'
                    ? 'Mesmo nome ou benchmark + mesma estrutura'
                    : 'Não se aplica a EMOM/Tabata'}
                </dd>
              </div>
            </dl>
          </section>

          <div className="detail-actions">
            <Link to={repeatLink(record)} className="btn btn-primary btn-xl btn-block">
              <Repeat2 size={19} /> Repetir este treino
            </Link>
            {benchmark && (
              <Link to={`/wods/${benchmark.id}`} className="btn btn-outline btn-block">
                <Trophy size={17} /> Ver WOD na biblioteca
              </Link>
            )}
            {!benchmark && record.workoutName && (
              <Link
                to={`/timer?mode=${record.mode}&name=${encodeURIComponent(record.workoutName)}`}
                className="btn btn-outline btn-block"
              >
                <Timer size={17} /> Abrir timer com este nome
              </Link>
            )}
            <button type="button" className="btn btn-ghost btn-block btn-danger-text" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={17} /> Excluir registro
            </button>
          </div>

          <div className="detail-tip">
            <Dumbbell size={17} />
            <p>
              Bora para a próxima? Use o mesmo nome ou benchmark para o Fantasma comparar cada round seu com esta marca em tempo
              real.
            </p>
          </div>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title="Excluir este registro?"
        message={
          <>
            <strong>{record.workoutName}</strong> · {formatRecordScore(record)} · {TAG_LABEL[record.tag]}
            <br />
            Se for sua melhor marca, o Fantasma passará a usar o próximo melhor resultado. Essa ação não pode ser desfeita.
          </>
        }
        confirmLabel="Excluir do diário"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          deleteRecord(record.id);
          navigate('/diario', { replace: true });
        }}
      />
    </div>
  );
}
