import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Search, SlidersHorizontal, Trophy } from 'lucide-react';
import benchmarksData from '../data/benchmarks.json';
import type { Benchmark, BenchmarkCategory, ScoreType } from '../types';
import { useAppStore } from '../store/useAppStore';
import { benchmarkBestLabel } from '../lib/stats';
import { CATEGORY_LABEL, normalizeText, SCORE_LABEL } from '../lib/format';

const BENCHMARKS = benchmarksData as Benchmark[];

const CATEGORY_FILTERS: { value: 'all' | BenchmarkCategory; label: string }[] = [
  { value: 'all', label: 'Todos' },
  { value: 'girls', label: 'The Girls' },
  { value: 'heroes', label: 'Heroes' },
  { value: 'open', label: 'Open' },
  { value: 'strength', label: 'Força' },
  { value: 'other', label: 'Outros' },
];

const SCORE_FILTERS: { value: 'all' | ScoreType; label: string }[] = [
  { value: 'all', label: 'Todos os tipos' },
  { value: 'time', label: 'Tempo' },
  { value: 'rounds_reps', label: 'Rounds + Reps' },
  { value: 'max_load', label: 'Carga Máxima' },
];

export function WodsScreen() {
  const records = useAppStore((s) => s.records);
  const prs = useAppStore((s) => s.prs);
  const unit = useAppStore((s) => s.settings.unit);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'all' | BenchmarkCategory>('all');
  const [scoreType, setScoreType] = useState<'all' | ScoreType>('all');

  const filtered = useMemo(() => {
    const q = normalizeText(search);
    return BENCHMARKS.filter((b) => {
      if (category !== 'all' && b.category !== category) return false;
      if (scoreType !== 'all' && b.scoreType !== scoreType) return false;
      if (!q) return true;
      return normalizeText(`${b.name} ${b.format} ${b.summary} ${b.description}`).includes(q);
    });
  }, [search, category, scoreType]);

  const hasFilters = search.trim() !== '' || category !== 'all' || scoreType !== 'all';
  const counts = useMemo(() => {
    const acc: Record<string, number> = {};
    for (const b of BENCHMARKS) acc[b.category] = (acc[b.category] ?? 0) + 1;
    return acc;
  }, []);

  return (
    <div className="page wods-page">
      <header className="page-header">
        <span className="eyebrow">
          <span className="slash">//</span> Biblioteca de benchmarks
        </span>
        <h1 className="page-title">
          Clássicos para sofrer <em>com propósito.</em>
        </h1>
        <p className="page-sub">
          {BENCHMARKS.length} WODs pré-carregados offline — The Girls, Heroes, Open e testes de força. Estruturados por tipo de
          pontuação: tempo, rounds + reps e carga máxima.
        </p>
      </header>

      <section className="wods-toolbar card">
        <div className="search-box">
          <Search size={18} />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome ou movimento (ex.: Fran, row, burpee…)"
            aria-label="Buscar benchmarks"
          />
        </div>
        <div className="score-select">
          <SlidersHorizontal size={16} />
          <select value={scoreType} onChange={(e) => setScoreType(e.target.value as 'all' | ScoreType)} aria-label="Filtrar por tipo de pontuação">
            {SCORE_FILTERS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
        <div className="filter-chips" role="group" aria-label="Filtrar por categoria">
          {CATEGORY_FILTERS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              className={`chip ${category === opt.value ? 'is-active' : ''}`}
              aria-pressed={category === opt.value}
              onClick={() => setCategory(opt.value)}
            >
              {opt.label}
              <small>{opt.value === 'all' ? BENCHMARKS.length : counts[opt.value] ?? 0}</small>
            </button>
          ))}
        </div>
      </section>

      <div className="wods-count">
        <span>
          {filtered.length} {filtered.length === 1 ? 'WOD encontrado' : 'WODs encontrados'}
        </span>
        {hasFilters && (
          <button
            type="button"
            className="text-link"
            onClick={() => {
              setSearch('');
              setCategory('all');
              setScoreType('all');
            }}
          >
            Limpar filtros
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="empty-panel empty-large">
          <span className="empty-icon">
            <Search size={22} />
          </span>
          <div>
            <strong>Nenhum WOD com esses filtros.</strong>
            <p>Tente outro termo ou limpe os filtros para ver a biblioteca inteira.</p>
          </div>
          <button
            type="button"
            className="btn btn-dark"
            onClick={() => {
              setSearch('');
              setCategory('all');
              setScoreType('all');
            }}
          >
            Limpar filtros
          </button>
        </div>
      ) : (
        <div className="wods-grid">
          {filtered.map((b) => {
            const best = benchmarkBestLabel(b.id, records, prs, unit);
            return (
              <Link key={b.id} to={`/wods/${b.id}`} className="wod-card">
                <div className="wod-card-top">
                  <span className={`cat-badge cat-${b.category}`}>{CATEGORY_LABEL[b.category]}</span>
                  <span className={`score-pill score-${b.scoreType}`}>{SCORE_LABEL[b.scoreType]}</span>
                </div>
                <h2 className="wod-card-name">{b.name}</h2>
                <p className="wod-card-format">{b.format}</p>
                <p className="wod-card-summary">{b.summary}</p>
                <div className="wod-card-foot">
                  {best ? (
                    <span className="wod-best">
                      <Trophy size={15} /> Seu melhor: <strong>{best}</strong>
                    </span>
                  ) : (
                    <span className="wod-best is-empty">Sem registro ainda</span>
                  )}
                  <span className="wod-card-arrow" aria-hidden="true">
                    <ArrowUpRight size={19} />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
