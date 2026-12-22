import { useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ArrowUpRight, Clock, Ghost, Play, Timer, Trophy } from 'lucide-react';
import benchmarksData from '../data/benchmarks.json';
import type { Benchmark } from '../types';
import { useAppStore } from '../store/useAppStore';
import { makeConfig } from '../lib/timerEngine';
import { describeConfig, formatRecordScore, formatWeight, localDateISO, SCORE_LABEL, CATEGORY_LABEL, formatDateBR, KG_PER_LB } from '../lib/format';
import { bestPrFor, LIFT_BY_ID, REP_MAXES } from '../data/lifts';
import { bestResultForBenchmark } from '../lib/stats';
import { finalGhostComparison } from '../lib/ghost';
import { TagBadge } from '../components/ui';

const BENCHMARKS = benchmarksData as Benchmark[];

export function WodDetailScreen() {
  const { id } = useParams();
  const benchmark = BENCHMARKS.find((b) => b.id === id) ?? null;
  const records = useAppStore((s) => s.records);
  const prs = useAppStore((s) => s.prs);
  const unit = useAppStore((s) => s.settings.unit);

  const history = useMemo(
    () => records.filter((r) => r.benchmarkId === id).sort((a, b) => b.completedAt - a.completedAt),
    [records, id],
  );

  if (!benchmark) {
    return (
      <div className="page">
        <div className="empty-panel empty-large">
          <div>
            <strong>WOD não encontrado.</strong>
            <p>Ele pode ter saído da biblioteca ou o link está errado.</p>
          </div>
          <Link to="/wods" className="btn btn-primary">
            Voltar para WODs
          </Link>
        </div>
      </div>
    );
  }

  const isStrength = benchmark.scoreType === 'max_load';
  const best = bestResultForBenchmark(records, benchmark.id);
  const config = benchmark.timer ? makeConfig(benchmark.timer) : null;

  return (
    <div className="page wod-detail-page">
      <Link to="/wods" className="back-link">
        <ArrowLeft size={17} /> Biblioteca de WODs
      </Link>

      <header className="wod-detail-head">
        <div>
          <div className="wod-detail-badges">
            <span className={`cat-badge cat-${benchmark.category}`}>{CATEGORY_LABEL[benchmark.category]}</span>
            <span className={`score-pill score-${benchmark.scoreType}`}>{SCORE_LABEL[benchmark.scoreType]}</span>
          </div>
          <h1 className="wod-detail-name">{benchmark.name}</h1>
          <p className="wod-detail-format">{benchmark.format}</p>
        </div>
        <div className="wod-detail-mark" aria-hidden="true">
          <span>{benchmark.category === 'strength' ? 'PR' : benchmark.category === 'open' ? 'OPEN' : benchmark.category === 'heroes' ? 'HERO' : 'GIRL'}</span>
        </div>
      </header>

      <div className="wod-detail-grid">
        <div className="wod-detail-main">
          <section className="card wod-description-card">
            <div className="card-head">
              <span className="eyebrow">O treino</span>
              {config && <span className="pill pill-dark">{describeConfig(config)}</span>}
            </div>
            <p className="wod-description">{benchmark.description}</p>
            {benchmark.scaling && (
              <div className="wod-note wod-scaling">
                <span className="eyebrow">Adaptações</span>
                <p>{benchmark.scaling}</p>
              </div>
            )}
            {benchmark.tip && (
              <div className="wod-note wod-tip">
                <span className="eyebrow">Como usar no WODly</span>
                <p>{benchmark.tip}</p>
              </div>
            )}
          </section>

          <section className="card wods-history-card">
            <div className="card-head">
              <span className="eyebrow">Seu histórico neste WOD</span>
              <span className="pill pill-dark">{history.length} {history.length === 1 ? 'registro' : 'registros'}</span>
            </div>
            {history.length === 0 ? (
              <div className="inline-empty">
                <Ghost size={20} />
                <p>
                  {isStrength
                    ? 'Nenhum PR registrado para este teste ainda. Registre sua carga máxima na tela de Cargas.'
                    : 'Você ainda não registrou este WOD. A primeira marca salva no diário vira seu Fantasma nas próximas repetições.'}
                </p>
              </div>
            ) : (
              <div className="history-list">
                {history.map((record) => {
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
                  return (
                    <Link key={record.id} to={`/diario/${record.id}`} className="history-row">
                      <div className="history-main">
                        <small>{formatDateBR(localDateISO(record.completedAt))}</small>
                        <strong>{formatRecordScore(record)}</strong>
                        <span>
                          <TagBadge tag={record.tag} size="sm" /> {describeConfig(record.config)}
                        </span>
                        {cmp && record.ghost && <em className={`history-ghost ghost-text-${cmp.status}`}>{cmp.headline}</em>}
                      </div>
                      <ArrowUpRight size={18} />
                    </Link>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        <aside className="wod-detail-side">
          {isStrength && benchmark.liftId ? (
            <section className="card wod-action-card">
              <span className="eyebrow">Seu PR atual</span>
              <div className="strength-rm-grid">
                {REP_MAXES.map((rm) => {
                  const pr = bestPrFor(prs, benchmark.liftId!, rm);
                  const value = pr ? (unit === 'kg' ? pr.weightKg : pr.weightKg / KG_PER_LB) : null;
                  return (
                    <div key={rm} className="strength-rm">
                      <small>{rm}</small>
                      <strong>{value != null ? formatWeight(value, unit, false) : '—'}</strong>
                      <span>{unit}</span>
                    </div>
                  );
                })}
              </div>
              <p className="field-note">
                Movimento: {LIFT_BY_ID[benchmark.liftId].name} ({LIFT_BY_ID[benchmark.liftId].short}). A tabela de porcentagens e a
                calculadora de anilhas ficam na tela de Cargas.
              </p>
              <Link to={`/cargas/${benchmark.liftId}?novo=1`} className="btn btn-primary btn-xl btn-block">
                <Trophy size={19} /> Registrar PR em Cargas <ArrowRight size={18} />
              </Link>
            </section>
          ) : (
            <>
              <section className="card wod-action-card">
                <span className="eyebrow">Sua melhor marca</span>
                {best ? (
                  <div className="wod-best-block">
                    <strong>{formatRecordScore(best)}</strong>
                    <span>
                      <TagBadge tag={best.tag} size="sm" /> {new Date(best.completedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).replace('.', '')}
                    </span>
                  </div>
                ) : (
                  <p className="wod-no-best">Sem marca registrada. A primeira repetição define o Fantasma.</p>
                )}
                <div className="ghost-callout">
                  <Ghost size={18} />
                  <p>
                    {best
                      ? 'Ao repetir este WOD, o timer compara cada round e split com essa marca em tempo real.'
                      : 'Quando você salvar este WOD no diário, o próximo timer mostra em tempo real se você está adiantado ou atrasado.'}
                  </p>
                </div>
                <Link to={`/timer?benchmark=${benchmark.id}`} className="btn btn-primary btn-xl btn-block">
                  <Play size={19} fill="currentColor" /> Iniciar no timer <ArrowRight size={18} />
                </Link>
                <p className="start-hint">
                  <Clock size={15} /> Você revisa o timer e a preparação antes de começar.
                </p>
              </section>

              {config && (
                <section className="card wod-config-card">
                  <span className="eyebrow">Timer sugerido</span>
                  <ul className="wod-config-list">
                    <li>
                      <Timer size={16} />
                      <span>{describeConfig(config)}</span>
                    </li>
                    <li>
                      <Clock size={16} />
                      <span>Preparação de {config.prepSeconds}s com contagem 3-2-1</span>
                    </li>
                    <li>
                      <Ghost size={16} />
                      <span>
                        {config.mode === 'emom' || config.mode === 'tabata'
                          ? 'Rounds contados automaticamente'
                          : 'Toque +1 round na tela; splits registrados sozinhos'}
                      </span>
                    </li>
                  </ul>
                </section>
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
