import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpenText, Check, Ghost, ListChecks, Trash2 } from 'lucide-react';
import type { ActiveSession, WodTag } from '../types';
import { useAppStore } from '../store/useAppStore';
import { computeResult, totalDurationMs } from '../lib/timerEngine';
import { formatMs, TAG_LABEL } from '../lib/format';
import { finalGhostComparison } from '../lib/ghost';
import { CountStepper, TagBadge } from '../components/ui';
import { LogoMark } from '../components/Logo';

const TAGS: { value: WodTag; hint: string }[] = [
  { value: 'RX', hint: 'Prescrição do WOD' },
  { value: 'Scaled', hint: 'Cargas ou reps adaptadas' },
  { value: 'Foundations', hint: 'Movimento e carga acessíveis' },
];

function reasonLabel(session: ActiveSession): string {
  switch (session.completionReason) {
    case 'time_cap':
      return session.config.mode === 'fortime' ? 'Time cap atingido' : 'Tempo esgotado';
    case 'target':
      return 'Rounds alvo concluídos';
    case 'auto':
      return 'Tempo completo';
    default:
      return 'Finalizado por você';
  }
}

export function WorkoutSummary({ session }: { session: ActiveSession }) {
  const navigate = useNavigate();
  const saveActive = useAppStore((s) => s.saveActive);
  const clearSession = useAppStore((s) => s.clearSession);
  const discardActive = useAppStore((s) => s.discardActive);
  const savedIdRef = useRef<string | null>(null);

  // Ao sair do resumo depois de salvar, libera a sessão ativa (sem redirecionar para "/").
  useLayoutEffect(
    () => () => {
      if (savedIdRef.current) clearSession(savedIdRef.current);
    },
    [clearSession],
  );

  const [tag, setTag] = useState<WodTag>('RX');
  const [notes, setNotes] = useState('');
  const [extraReps, setExtraReps] = useState(0);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  const result = useMemo(() => computeResult(session, session.completedAt ?? Date.now()), [session]);
  const ghostCmp = useMemo(
    () =>
      finalGhostComparison(
        {
          mode: session.config.mode,
          scoreType: result.scoreType,
          resultTimeMs: result.resultTimeMs,
          rounds: result.rounds,
          extraReps: session.config.mode === 'amrap' ? extraReps : 0,
          dnf: result.dnf,
        },
        session.ghost,
      ),
    [session, result, extraReps],
  );

  const isTimeScore = result.scoreType === 'time' && result.resultTimeMs != null;
  const totalRoundsAuto =
    session.config.mode === 'emom'
      ? session.config.emomRounds
      : session.config.mode === 'tabata'
        ? session.config.tabataRounds
        : null;

  const handleSave = () => {
    if (savedIdRef.current) return;
    const record = saveActive({ tag, notes, extraReps, id: session.id });
    if (record) {
      savedIdRef.current = record.id;
      navigate(`/diario/${record.id}`, { replace: true, state: { saved: true } });
    }
  };

  const handleDiscard = () => {
    discardActive();
    navigate('/', { replace: true });
  };

  return (
    <div className="workout summary-workout phase-done">
      <div className="summary-top">
        <div className="summary-brand">
          <LogoMark size={30} />
          <span>WODly // RESUMO DO TREINO</span>
        </div>
        <span className="pill pill-lime">
          <Check size={14} /> {reasonLabel(session)}
        </span>
      </div>

      <div className="summary-inner">
        <header className="summary-head">
          <span className="eyebrow">
            <span className="slash">//</span> Treino concluído
          </span>
          <h1 className="summary-title">{session.workoutName}</h1>
          <p className="summary-sub">
            {session.config.mode === 'fortime' && session.config.targetRounds && result.dnf
              ? `Você marcou ${result.rounds} de ${session.config.targetRounds} rounds antes de encerrar. Registre como DNF ou complete as voltas que faltam.`
              : 'Relógio parado. Registre a tag, as notas e o que mais importa para lembrar deste treino depois.'}
          </p>
        </header>

        <div className="summary-grid">
          <div className="summary-main">
            <section className={`summary-result-card ${result.dnf ? 'is-dnf' : ''}`}>
              <div className="summary-result-head">
                <span className="eyebrow">
                  {isTimeScore ? 'Tempo final' : result.dnf ? 'Resultado · DNF' : session.config.mode === 'amrap' ? 'Rounds completos' : 'Rounds concluídos'}
                </span>
                {result.dnf && <span className="dnf-badge">DNF</span>}
              </div>
              {isTimeScore ? (
                <div className="summary-score">
                  {formatMs(result.resultTimeMs ?? 0)}
                  <span className="summary-score-unit">tempo</span>
                </div>
              ) : (
                <div className="summary-score">
                  {result.rounds}
                  <span className="summary-score-unit">
                    {result.rounds === 1 ? 'round' : 'rounds'}
                    {totalRoundsAuto ? ` de ${totalRoundsAuto}` : ''}
                  </span>
                </div>
              )}
              <div className="summary-result-meta">
                <span className="pill pill-dark">{TAG_LABEL[tag]} · {session.config.mode === 'fortime' ? 'For Time' : session.config.mode === 'amrap' ? 'AMRAP' : session.config.mode === 'emom' ? 'EMOM' : 'Tabata'}</span>
                <span className="pill pill-dark">Relógio ativo {formatMs(result.elapsedMs)}</span>
                {result.dnf && <span className="pill pill-orange">Meta: {session.config.targetRounds} rounds</span>}
              </div>

              {session.config.mode === 'amrap' && (
                <div className="extra-reps-row">
                  <div>
                    <strong>Reps extras no round final</strong>
                    <small>Se o tempo acabou no meio de um round, some aqui as repetições feitas.</small>
                  </div>
                  <CountStepper label="Repetições extras" value={extraReps} min={0} max={999} onChange={setExtraReps} suffix="reps" />
                </div>
              )}
            </section>

            {(session.exercises ?? []).length > 0 && (
              <section className="card summary-exercises">
                <div className="card-head">
                  <span className="eyebrow">
                    <ListChecks size={14} /> Checklist de exercícios
                  </span>
                  <span className="pill pill-dark">
                    {(session.exercises ?? []).reduce((sum: number, ex: any) => sum + Math.min(ex.repsDone ?? ex.done ?? 0, ex.targetReps ?? ex.rounds ?? 0), 0)}/
                    {(session.exercises ?? []).reduce((sum: number, ex: any) => sum + (ex.targetReps ?? ex.rounds ?? 0), 0)} {typeof (session.exercises ?? [])[0]?.targetReps === 'number' ? 'reps' : 'marcados'}
                  </span>
                </div>
                <ul className="summary-exercise-list">
                  {(session.exercises ?? []).map((ex: any) => {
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
                <p className="field-note">O progresso do checklist fica salvo no diário junto com o resultado do timer.</p>
              </section>
            )}

            {session.splitsMs.length > 0 && (
              <section className="card summary-splits">
                <div className="card-head">
                  <span className="eyebrow">Splits por round</span>
                  <span className="pill pill-dark">{session.splitsMs.length} toques</span>
                </div>
                <div className="splits-scroll">
                  {session.splitsMs.map((split, index) => {
                    const lap = split - (index === 0 ? 0 : session.splitsMs[index - 1]);
                    return (
                      <div className="split-chip" key={index}>
                        <small>Round {index + 1}</small>
                        <strong>{formatMs(split)}</strong>
                        <span>+{formatMs(lap)}</span>
                      </div>
                    );
                  })}
                </div>
                <p className="field-note">O tempo de cada chip é acumulado desde o “vai”; o valor menor é o parcial daquele round.</p>
              </section>
            )}

            <section className="card summary-form">
              <div className="card-head">
                <span className="eyebrow">Registro no diário</span>
              </div>
              <div className="field-group">
                <div className="field-label-row">
                  <span className="field-label">Tag do treino</span>
                  <span className="field-hint">obrigatória</span>
                </div>
                <div className="tag-picker" role="group" aria-label="Tag do treino">
                  {TAGS.map((t) => (
                    <button
                      key={t.value}
                      type="button"
                      aria-pressed={tag === t.value}
                      className={`tag-option ${tag === t.value ? 'is-active' : ''} tag-opt-${t.value.toLowerCase()}`}
                      onClick={() => setTag(t.value)}
                    >
                      <TagBadge tag={t.value} />
                      <small>{t.hint}</small>
                    </button>
                  ))}
                </div>
              </div>
              <div className="field-group">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="summary-notes">
                    Notas rápidas
                  </label>
                  <span className="field-hint">{notes.length}/280</span>
                </div>
                <textarea
                  id="summary-notes"
                  className="text-area"
                  rows={3}
                  maxLength={280}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder='Ex.: "quebrei os pull-ups em 7-7-7; próximo alvo é 12 min"'
                />
              </div>
            </section>
          </div>

          <aside className="summary-side">
            {ghostCmp && session.ghost ? (
              <section className={`summary-ghost ghost-card-${ghostCmp.status}`}>
                <span className="ghost-summary-icon">
                  <Ghost size={20} />
                </span>
                <div>
                  <span className="eyebrow">Fantasma</span>
                  <strong>{ghostCmp.headline}</strong>
                  <small>{ghostCmp.detail}</small>
                </div>
              </section>
            ) : (
              <section className="summary-ghost is-empty">
                <span className="ghost-summary-icon">
                  <Ghost size={20} />
                </span>
                <div>
                  <span className="eyebrow">Fantasma</span>
                  <strong>
                    {session.ghostEnabled === false
                      ? 'Comparação desligada neste treino'
                      : session.config.mode === 'fortime' || session.config.mode === 'amrap'
                        ? 'Primeira marca deste WOD'
                        : 'Sem Fantasma em rounds automáticos'}
                  </strong>
                  <small>
                    {session.config.mode === 'fortime' || session.config.mode === 'amrap'
                      ? 'Ao salvar no diário, esta marca vira sua referência para a próxima repetição.'
                      : 'O Fantasma aparece em For Time e AMRAP, onde o ritmo depende de você.'}
                  </small>
                </div>
              </section>
            )}

            <section className="card summary-details">
              <span className="eyebrow">Detalhes do timer</span>
              <dl className="summary-details-list">
                <div>
                  <dt>Formato</dt>
                  <dd>
                    {session.config.mode === 'fortime'
                      ? `For Time · cap ${formatMs(session.config.forTimeCapSeconds * 1000)}`
                      : session.config.mode === 'amrap'
                        ? `AMRAP ${formatMs(session.config.amrapSeconds * 1000)}`
                        : session.config.mode === 'emom'
                          ? `EMOM ${session.config.emomRounds} × ${formatMs(session.config.emomIntervalSeconds * 1000)}`
                          : `Tabata ${session.config.tabataRounds} × ${session.config.tabataWorkSeconds}s/${session.config.tabataRestSeconds}s`}
                  </dd>
                </div>
                <div>
                  <dt>Duração total do timer</dt>
                  <dd>{formatMs(totalDurationMs(session.config))}</dd>
                </div>
                <div>
                  <dt>Tempo de relógio ativo</dt>
                  <dd>{formatMs(result.elapsedMs)}</dd>
                </div>
                <div>
                  <dt>Rounds manuais</dt>
                  <dd>{session.splitsMs.length}</dd>
                </div>
                <div>
                  <dt>Encerramento</dt>
                  <dd>{reasonLabel(session)}</dd>
                </div>
              </dl>
              {session.ghost && (
                <p className="field-note">
                  Referência: {session.ghost.workoutName} · {session.ghost.tag ? `${session.ghost.tag} · ` : ''}
                  {session.ghost.label}
                </p>
              )}
            </section>

            <div className="summary-actions">
              <button type="button" className="btn btn-primary btn-xl btn-block" onClick={handleSave}>
                <BookOpenText size={19} /> Salvar no diário
              </button>
              {!confirmDiscard ? (
                <button type="button" className="btn btn-ghost btn-block summary-discard-link" onClick={() => setConfirmDiscard(true)}>
                  <Trash2 size={16} /> Descartar treino
                </button>
              ) : (
                <div className="discard-confirm">
                  <p>Descartar este resultado sem salvar?</p>
                  <div>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmDiscard(false)}>
                      Cancelar
                    </button>
                    <button type="button" className="btn btn-danger btn-sm" onClick={handleDiscard}>
                      Descartar mesmo
                    </button>
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
