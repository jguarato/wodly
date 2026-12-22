import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpenText, ChevronRight, Clock, Flame, Ghost, Search, Tag, Timer } from 'lucide-react';
import benchmarksData from '../data/benchmarks.json';
import type { Benchmark, WodTag } from '../types';
import { useAppStore } from '../store/useAppStore';
import { finalGhostComparison } from '../lib/ghost';
import { formatFullDate, formatMs, formatRecordScore, MODE_LABEL, normalizeText, TAG_LABEL } from '../lib/format';
import { overallStats, weekStats } from '../lib/stats';
import { Segmented, TagBadge } from '../components/ui';

const BENCHMARKS = benchmarksData as Benchmark[];

type TagFilter = 'all' | WodTag;

function benchmarkCategoryName(benchmarkId: string | null): string | null {
  if (!benchmarkId) return null;
  return BENCHMARKS.find((b) => b.id === benchmarkId)?.category ?? null;
}

function scoreUnit(record: { mode: string; scoreType: string }): string {
  if (record.scoreType === 'time') return 'tempo';
  return record.mode === 'amrap' ? 'rounds + reps' : 'rounds';
}

export function DiaryScreen() {
  const records = useAppStore((s) => s.records);
  const [tagFilter, setTagFilter] = useState<TagFilter>('all');
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<'all' | 'fortime' | 'amrap' | 'emom' | 'tabata'>('all');

  const sorted = useMemo(() => [...records].sort((a, b) => b.completedAt - a.completedAt), [records]);
  const week = useMemo(() => weekStats(records), [records]);
  const overall = useMemo(() => overallStats(records), [records]);

  const filtered = useMemo(() => {
    const q = normalizeText(search);
    return sorted.filter((r) => {
      if (tagFilter !== 'all' && r.tag !== tagFilter) return false;
      if (mode !== 'all' && r.mode !== mode) return false;
      if (!q) return true;
      return normalizeText(`${r.workoutName} ${r.notes} ${r.tag} ${MODE_LABEL[r.mode]}`).includes(q);
    });
  }, [sorted, tagFilter, mode, search]);

  const tagCounts = useMemo(() => {
    const acc = { RX: 0, Scaled: 0, Foundations: 0 } as Record<WodTag, number>;
    for (const r of records) acc[r.tag] += 1;
    return acc;
  }, [records]);

  const hasFilters = tagFilter !== 'all' || mode !== 'all' || search.trim() !== '';
  const clear = () => {
    setTagFilter('all');
    setMode('all');
    setSearch('');
  };

  return (
    <div className="page diary-page">
      <header className="page-header">
        <span className="eyebrow">
          <span className="slash">//</span> Diário de treino
        </span>
        <h1 className="page-title">
          Cada round conta. <em>Aqui fica registrado.</em>
        </h1>
        <p className="page-sub">
          Seus WODs concluídos, com tag RX, Scaled ou Foundations, splits, notas e a comparação com o Fantasma. Tudo salvo só neste
          dispositivo.
        </p>
      </header>

      <section className="diary-stats">
        <div className="stat-card">
          <span className="stat-icon stat-orange">
            <Flame size={19} />
          </span>
          <strong>{overall.total}</strong>
          <span>treinos no diário</span>
        </div>
        <div className="stat-card">
          <span className="stat-icon stat-green">
            <BookOpenText size={19} />
          </span>
          <strong>{week.count}</strong>
          <span>nesta semana</span>
        </div>
        <div className="stat-card">
          <span className="stat-icon stat-blue">
            <Timer size={19} />
          </span>
          <strong>{formatMs(week.totalMs)}</strong>
          <span>tempo ativo na semana</span>
        </div>
        <div className="stat-card">
          <span className="stat-icon stat-violet">
            <Tag size={19} />
          </span>
          <strong>{overall.rounds}</strong>
          <span>rounds registrados</span>
        </div>
      </section>

      <section className="card diary-toolbar">
        <div className="search-box">
          <Search size={18} />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome do treino, nota ou tag…"
            aria-label="Buscar no diário"
          />
        </div>
        <div className="diary-filters">
          <Segmented<TagFilter>
            ariaLabel="Filtrar por tag"
            value={tagFilter}
            onChange={setTagFilter}
            options={[
              { value: 'all', label: 'Todas', hint: `${records.length}` },
              { value: 'RX', label: 'RX', hint: `${tagCounts.RX}` },
              { value: 'Scaled', label: 'Scaled', hint: `${tagCounts.Scaled}` },
              { value: 'Foundations', label: 'Foundations', hint: `${tagCounts.Foundations}` },
            ]}
          />
          <Segmented<'all' | 'fortime' | 'amrap' | 'emom' | 'tabata'>
            ariaLabel="Filtrar por formato"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'all', label: 'Todos os formatos' },
              { value: 'fortime', label: 'For Time' },
              { value: 'amrap', label: 'AMRAP' },
              { value: 'emom', label: 'EMOM' },
              { value: 'tabata', label: 'Tabata' },
            ]}
          />
        </div>
      </section>

      <div className="diary-result-head">
        <span>
          {filtered.length} {filtered.length === 1 ? 'registro' : 'registros'}
          {hasFilters ? ' com os filtros atuais' : ''}
        </span>
        {hasFilters && (
          <button type="button" className="text-link" onClick={clear}>
            Limpar filtros
          </button>
        )}
      </div>

      {sorted.length === 0 ? (
        <div className="empty-panel empty-large">
          <span className="empty-icon">
            <BookOpenText size={24} />
          </span>
          <div>
            <strong>O diário ainda está em branco.</strong>
            <p>Escolha um timer, conclua o treino e salve com a sua tag. Cada registro vira histórico e referência para o Fantasma.</p>
          </div>
          <Link to="/timer" className="btn btn-primary">
            <Timer size={18} /> Configurar primeiro treino
          </Link>
        </div>
      ) : filtered.length === 0 ? (
        <div className="empty-panel empty-large">
          <span className="empty-icon">
            <Search size={22} />
          </span>
          <div>
            <strong>Nenhum treino com esses filtros.</strong>
            <p>Ajuste a busca, a tag ou o formato para ver seus registros.</p>
          </div>
          <button type="button" className="btn btn-dark" onClick={clear}>
            Limpar filtros
          </button>
        </div>
      ) : (
        <div className="diary-list">
          {filtered.map((record) => {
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
            const category = benchmarkCategoryName(record.benchmarkId);
            return (
              <Link key={record.id} to={`/diario/${record.id}`} className="diary-card">
                <div className="diary-card-when">
                  <strong>{new Date(record.completedAt).getDate().toString().padStart(2, '0')}</strong>
                  <span>
                    {new Date(record.completedAt)
                      .toLocaleDateString('pt-BR', { month: 'short' })
                      .replace('.', '')
                      .toUpperCase()}
                  </span>
                </div>
                <div className="diary-card-main">
                  <div className="diary-card-badges">
                    <TagBadge tag={record.tag} size="sm" />
                    <span className="pill pill-dark">{MODE_LABEL[record.mode]}</span>
                    {category === 'girls' && <span className="cat-badge cat-girls">The Girls</span>}
                    {category === 'heroes' && <span className="cat-badge cat-heroes">Heroes</span>}
                    {category === 'open' && <span className="cat-badge cat-open">Open</span>}
                    {record.dnf && <span className="pill pill-orange">DNF</span>}
                  </div>
                  <h2 className="diary-card-name">{record.workoutName}</h2>
                  <p className="diary-card-meta">
                    <Clock size={13} /> {formatFullDate(record.completedAt)} · {formatMs(record.elapsedMs)} de relógio ativo
                  </p>
                  {record.notes && <p className="diary-card-notes">“{record.notes}”</p>}
                  {cmp && record.ghost && (
                    <p className={`diary-ghost-line ghost-text-${cmp.status}`}>
                      <Ghost size={14} /> {cmp.headline} · {cmp.detail}
                    </p>
                  )}
                </div>
                <div className="diary-card-score">
                  <span className="eyebrow">{scoreUnit(record)}</span>
                  <strong>{formatRecordScore(record)}</strong>
                  <span className="diary-open">
                    Ver detalhes <ChevronRight size={15} />
                  </span>
                </div>
                <span className="diary-tag-label">{TAG_LABEL[record.tag]}</span>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
