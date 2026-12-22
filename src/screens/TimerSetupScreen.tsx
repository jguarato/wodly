import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  CalendarDays,
  Flame,
  Ghost,
  Info,
  Layers,
  ListChecks,
  Plus,
  Play,
  ShieldCheck,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import benchmarksData from '../data/benchmarks.json';
import type { Benchmark, TimerConfig, TimerMode } from '../types';
import { useAppStore, ghostPreview } from '../store/useAppStore';
import { makeConfig, totalDurationMs, MODE_DEFAULTS } from '../lib/timerEngine';
import { describeConfig, formatMs, intervalLabel } from '../lib/format';
import { unlockAudio } from '../lib/audio';
import { haptic } from '../lib/native';
import { CountStepper, Segmented, Toggle } from '../components/ui';

const BENCHMARKS = benchmarksData as Benchmark[];

const MODES: { mode: TimerMode; label: string; sub: string; icon: typeof Timer; tone: string }[] = [
  { mode: 'fortime', label: 'For Time', sub: 'Termine o quanto antes', icon: Timer, tone: 'green' },
  { mode: 'amrap', label: 'AMRAP', sub: 'Máximo de rounds no tempo', icon: Layers, tone: 'violet' },
  { mode: 'emom', label: 'EMOM', sub: 'Um bloco a cada intervalo', icon: CalendarDays, tone: 'blue' },
  { mode: 'tabata', label: 'Tabata', sub: 'Trabalho e descanso curtos', icon: Flame, tone: 'yellow' },
];

function defaultDrafts(): Record<TimerMode, TimerConfig> {
  return {
    fortime: makeConfig({ mode: 'fortime' }),
    amrap: makeConfig({ mode: 'amrap' }),
    emom: makeConfig({ mode: 'emom' }),
    tabata: makeConfig({ mode: 'tabata' }),
  };
}

function num(value: string | null): number | null {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

interface QueryState {
  drafts: Record<TimerMode, TimerConfig>;
  mode: TimerMode;
  benchmarkId: string | null;
  workoutName: string;
  ghostEnabled: boolean;
  exercises: ExerciseRow[];
  exerciseRounds: number;
}

function stateFromQuery(search: string): QueryState {
  const params = new URLSearchParams(search);
  const drafts = defaultDrafts();
  let modeParam = params.get('mode') as TimerMode | null;
  const benchmarkId = params.get('benchmark');
  let workoutName = '';
  let resolvedBenchmark: string | null = null;

  let prefillExercises: ExerciseRow[] = [];
  let prefillExerciseRounds = 1;
  if (benchmarkId) {
    const bench = BENCHMARKS.find((b) => b.id === benchmarkId);
    if (bench) {
      if (bench.timer) {
        const preset = { ...bench.timer };
        const merged = makeConfig(preset);
        merged.prepSeconds = clamp(num(params.get('prep')) ?? merged.prepSeconds, 0, 60);
        drafts[merged.mode] = merged;
        modeParam = merged.mode;
      } else {
        modeParam = 'fortime';
      }
      workoutName = bench.name;
      resolvedBenchmark = bench.id;
      prefillExerciseRounds = Math.max(1, Math.round((bench as any).exerciseRounds || 1));
      const bEx = (bench as any).exercises as Array<{name:string; reps:number}> | undefined;
      if (Array.isArray(bEx) && bEx.length > 0) {
        prefillExercises = bEx.slice(0, 24).map((ex, i) => ({
          key: `bx-${bench.id}-${i}`,
          name: String(ex.name ?? '').trim(),
          targetReps: Math.max(1, Math.round(Number(ex.reps) || 1)),
        }));
      }
    }
  }

  const mode: TimerMode = modeParam && modeParam in MODE_DEFAULTS ? modeParam : 'fortime';
  const current = drafts[mode];
  const prep = num(params.get('prep'));
  if (prep != null) current.prepSeconds = clamp(prep, 0, 60);

  if (mode === 'fortime') {
    const cap = num(params.get('cap'));
    const minutes = num(params.get('minutes'));
    const target = num(params.get('target'));
    if (cap != null) current.forTimeCapSeconds = clamp(cap, 30, 7200);
    else if (minutes != null) current.forTimeCapSeconds = clamp(minutes * 60, 30, 7200);
    if (target != null) current.targetRounds = target > 0 ? clamp(Math.round(target), 1, 99) : null;
  } else if (mode === 'amrap') {
    const minutes = num(params.get('minutes'));
    const direct = num(params.get('amrapSeconds'));
    if (minutes != null) current.amrapSeconds = clamp(minutes * 60, 30, 7200);
    if (direct != null) current.amrapSeconds = clamp(direct, 30, 7200);
  } else if (mode === 'emom') {
    const interval = num(params.get('interval'));
    const rounds = num(params.get('rounds'));
    if (interval != null) current.emomIntervalSeconds = clamp(interval, 15, 3600);
    if (rounds != null) current.emomRounds = clamp(Math.round(rounds), 1, 99);
  } else if (mode === 'tabata') {
    const rounds = num(params.get('rounds'));
    const work = num(params.get('work'));
    const rest = num(params.get('rest'));
    if (rounds != null) current.tabataRounds = clamp(Math.round(rounds), 1, 50);
    if (work != null) current.tabataWorkSeconds = clamp(Math.round(work), 5, 300);
    if (rest != null) current.tabataRestSeconds = clamp(Math.round(rest), 0, 300);
  }
  drafts[mode] = current;
  if (!resolvedBenchmark) {
    workoutName = params.get('name') ?? '';
  }

  return { drafts, mode, benchmarkId: resolvedBenchmark, workoutName, ghostEnabled: params.get('ghost') !== '0', exercises: prefillExercises, exerciseRounds: prefillExerciseRounds };
}

function DurationInput({
  label,
  hint,
  totalSeconds,
  onChange,
  quickMinutes,
}: {
  label: string;
  hint?: string;
  totalSeconds: number;
  onChange: (seconds: number) => void;
  quickMinutes: number[];
}) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return (
    <div className="field-group">
      <div className="field-label-row">
        <label className="field-label">{label}</label>
        {hint && <span className="field-hint">{hint}</span>}
      </div>
      <div className="time-input-row">
        <div className="time-input">
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={120}
            value={minutes}
            aria-label={`${label}: minutos`}
            onChange={(e) => {
              const m = e.target.value === '' ? 0 : clamp(parseInt(e.target.value, 10) || 0, 0, 120);
              onChange(m * 60 + seconds);
            }}
          />
          <span>min</span>
        </div>
        <span className="time-colon">:</span>
        <div className="time-input">
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={59}
            step={5}
            value={seconds}
            aria-label={`${label}: segundos`}
            onChange={(e) => {
              const s = e.target.value === '' ? 0 : clamp(parseInt(e.target.value, 10) || 0, 0, 59);
              onChange(minutes * 60 + s);
            }}
          />
          <span>seg</span>
        </div>
      </div>
      <div className="chip-row">
        {quickMinutes.map((m) => (
          <button
            key={m}
            type="button"
            className={`chip ${totalSeconds === m * 60 ? 'is-active' : ''}`}
            onClick={() => onChange(m * 60)}
          >
            {m} min
          </button>
        ))}
      </div>
    </div>
  );
}

interface ExerciseRow {
  key: string;
  name: string;
  targetReps: number;
}

function newExerciseRow(): ExerciseRow {
  return {
    key: `ex-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    name: '',
    targetReps: 10,
  };
}

export function TimerSetupScreen() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const records = useAppStore((s) => s.records);
  const activeSession = useAppStore((s) => s.activeSession);
  const startWorkout = useAppStore((s) => s.startWorkout);

  const initial = useMemo(() => stateFromQuery(searchParams.toString()), [searchParams]);
  const [drafts, setDrafts] = useState<Record<TimerMode, TimerConfig>>(initial.drafts);
  const [mode, setMode] = useState<TimerMode>(initial.mode);
  const [benchmarkId, setBenchmarkId] = useState<string | null>(initial.benchmarkId);
  const [workoutName, setWorkoutName] = useState(initial.workoutName);
  const [ghostEnabled, setGhostEnabled] = useState(initial.ghostEnabled);
  const [exercises, setExercises] = useState<ExerciseRow[]>(initial.exercises);
  const [exerciseRounds, setExerciseRounds] = useState<number>(initial.exerciseRounds);

  // Reaplica quando a URL muda (ex.: abrir um benchmark estando na aba Timer).
  const searchKey = searchParams.toString();
  useEffect(() => {
    const next = stateFromQuery(searchKey);
    setDrafts(next.drafts);
    setMode(next.mode);
    setBenchmarkId(next.benchmarkId);
    setWorkoutName(next.workoutName);
    setGhostEnabled(next.ghostEnabled);
    setExercises(next.exercises);
    setExerciseRounds(next.exerciseRounds);
  }, [searchKey]);

  const current = drafts[mode];
  const benchmark = benchmarkId ? BENCHMARKS.find((b) => b.id === benchmarkId) ?? null : null;
  const isManual = mode === 'fortime' || mode === 'amrap';
  const ghost = useMemo(
    () =>
      ghostPreview(records, {
        mode,
        benchmarkId,
        workoutName,
        config: current,
      }),
    [records, mode, benchmarkId, workoutName, current],
  );

  const update = (patch: Partial<TimerConfig>) => {
    setDrafts((prev) => ({ ...prev, [mode]: { ...prev[mode], ...patch } }));
  };

  const updateExercise = (key: string, patch: Partial<ExerciseRow>) => {
    setExercises((prev) => prev.map((ex) => (ex.key === key ? { ...ex, ...patch } : ex)));
  };

  const addExercise = () => {
    setExercises((prev) => (prev.length >= 24 ? prev : [...prev, newExerciseRow()]));
  };

  const removeExercise = (key: string) => {
    setExercises((prev) => prev.filter((ex) => ex.key !== key));
  };

  const validExercises = useMemo(
    () =>
      mode === 'fortime'
        ? exercises
            .filter((ex) => ex.name.trim().length > 0)
            .map(({ name, targetReps }) => ({ name, targetReps: Math.max(1, Math.round(targetReps) || 1) }))
        : [],
    [exercises, mode],
  );

  const chooseMode = (next: TimerMode) => {
    if (next === mode) return;
    setMode(next);
    if (benchmarkId) {
      const b = BENCHMARKS.find((x) => x.id === benchmarkId);
      if (b && b.timer?.mode !== next) {
        setBenchmarkId(null);
        if (workoutName === b.name) setWorkoutName('');
      }
    }
  };

  const handleStart = async () => {
    if (activeSession) return;
    await unlockAudio();
    void haptic(40);
    startWorkout({
      config: current,
      workoutName: workoutName.trim() || (benchmark ? benchmark.name : mode === 'fortime' ? 'For Time' : mode === 'amrap' ? 'AMRAP' : mode === 'emom' ? 'EMOM' : 'Tabata'),
      benchmarkId,
      ghostEnabled: ghostEnabled && ghost != null,
      exercises: validExercises,
      exercisesRoundTarget: exerciseRounds,
    });
    navigate('/treino');
  };

  const totalMs = totalDurationMs(current);
  const startLabel = current.prepSeconds > 0 ? `Iniciar preparação · ${current.prepSeconds}s` : 'Iniciar treino agora';

  return (
    <div className="page timer-page">
      <header className="page-header">
        <span className="eyebrow">
          <span className="slash">//</span> Timer · configurar
        </span>
        <h1 className="page-title">
          Monte seu treino. <em>O resto é com a gente.</em>
        </h1>
        <p className="page-sub">Escolha o formato, ajuste o relógio e entre na zona. A tela fica acesa e cada toque vira um split.</p>
      </header>

      <div className="setup-layout">
        <div className="setup-main">
          <section className="card setup-card">
            <div className="card-head">
              <span className="eyebrow">01 // Formato</span>
            </div>
            <div className="mode-grid" role="tablist" aria-label="Formato do timer">
              {MODES.map(({ mode: m, label, sub, icon: Icon, tone }) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  className={`mode-tile tone-${tone} ${mode === m ? 'is-active' : ''}`}
                  onClick={() => chooseMode(m)}
                >
                  <span className="mode-icon">
                    <Icon size={22} />
                  </span>
                  <span className="mode-copy">
                    <strong>{label}</strong>
                    <small>{sub}</small>
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="card setup-card">
            <div className="card-head">
              <span className="eyebrow">02 // Ajustes do {MODES.find((m) => m.mode === mode)?.label}</span>
            </div>

            {mode === 'fortime' && (
              <>
                <DurationInput
                  label="Time cap"
                  hint="tempo máximo para concluir"
                  totalSeconds={current.forTimeCapSeconds}
                  onChange={(seconds) => update({ forTimeCapSeconds: seconds })}
                  quickMinutes={[8, 10, 12, 15, 20]}
                />
                <div className="field-group">
                  <div className="field-label-row">
                    <span className="field-label">Rounds alvo</span>
                    <span className="field-hint">opcional · encerra sozinho ao completar</span>
                  </div>
                  <Segmented<string>
                    ariaLabel="Rounds alvo"
                    value={current.targetRounds == null ? 'free' : 'target'}
                    onChange={(v) => update({ targetRounds: v === 'target' ? 3 : null })}
                    options={[
                      { value: 'free', label: 'Livre', hint: 'só o relógio' },
                      { value: 'target', label: 'Definir alvo', hint: 'toque +1 round' },
                    ]}
                  />
                  {current.targetRounds != null && (
                    <div className="target-row">
                      <CountStepper
                        label="Rounds alvo"
                        value={current.targetRounds}
                        min={1}
                        max={50}
                        onChange={(v) => update({ targetRounds: v })}
                      />
                      <p className="field-note">
                        A cada round concluído, toque em <strong>+1 round</strong>. Ao bater a meta, o timer encerra e registra o tempo
                        do último toque.
                      </p>
                    </div>
                  )}
                </div>
              </>
            )}

            {mode === 'amrap' && (
              <>
                <DurationInput
                  label="Duração do AMRAP"
                  totalSeconds={current.amrapSeconds}
                  onChange={(seconds) => update({ amrapSeconds: seconds })}
                  quickMinutes={[5, 7, 10, 12, 15, 20]}
                />
                <div className="info-strip">
                  <Info size={17} />
                  <p>
                    O relógio corre contra você. Cada round concluído é um toque na tela; se o tempo acabar no meio, informe as reps
                    extras no resumo.
                  </p>
                </div>
              </>
            )}

            {mode === 'emom' && (
              <>
                <div className="field-grid-2">
                  <div className="field-group">
                    <div className="field-label-row">
                      <span className="field-label">Intervalo</span>
                      <span className="pill pill-dark">{intervalLabel(current.emomIntervalSeconds)}</span>
                    </div>
                    <div className="stepper-row">
                      <CountStepper
                        label="Intervalo em segundos"
                        value={current.emomIntervalSeconds}
                        min={15}
                        max={3600}
                        step={15}
                        onChange={(v) => update({ emomIntervalSeconds: v })}
                        format={(v) => formatMs(v * 1000)}
                      />
                    </div>
                    <div className="chip-row">
                      {[60, 90, 120, 180].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          className={`chip ${current.emomIntervalSeconds === sec ? 'is-active' : ''}`}
                          onClick={() => update({ emomIntervalSeconds: sec })}
                        >
                          {sec === 60 ? 'E1MOM' : sec === 120 ? 'E2MOM' : sec === 180 ? 'E3MOM' : 'E90s'}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="field-group">
                    <div className="field-label-row">
                      <span className="field-label">Rounds</span>
                      <span className="field-hint">
                        {current.emomRounds} × {intervalLabel(current.emomIntervalSeconds)}
                      </span>
                    </div>
                    <div className="stepper-row">
                      <CountStepper
                        label="Número de rounds do EMOM"
                        value={current.emomRounds}
                        min={1}
                        max={99}
                        onChange={(v) => update({ emomRounds: v })}
                      />
                    </div>
                  </div>
                </div>
                <div className="info-strip">
                  <Timer size={17} />
                  <p>
                    Duração total: <strong>{formatMs(totalDurationMs(current))}</strong>. O timer avança os rounds sozinho, bipa a cada
                    intervalo e faz 3-2-1 antes de cada virada.
                  </p>
                </div>
              </>
            )}

            {mode === 'tabata' && (
              <>
                <div className="chip-row chip-row-label">
                  <span className="field-hint">Predefinições:</span>
                  <button
                    type="button"
                    className={`chip ${current.tabataWorkSeconds === 20 && current.tabataRestSeconds === 10 && current.tabataRounds === 8 ? 'is-active' : ''}`}
                    onClick={() => update({ tabataWorkSeconds: 20, tabataRestSeconds: 10, tabataRounds: 8 })}
                  >
                    Clássico · 8 × 20s/10s
                  </button>
                  <button
                    type="button"
                    className={`chip ${current.tabataWorkSeconds === 40 && current.tabataRestSeconds === 20 && current.tabataRounds === 8 ? 'is-active' : ''}`}
                    onClick={() => update({ tabataWorkSeconds: 40, tabataRestSeconds: 20, tabataRounds: 8 })}
                  >
                    HIIT · 8 × 40s/20s
                  </button>
                </div>
                <div className="field-grid-3">
                  <div className="field-group">
                    <span className="field-label">Rounds</span>
                    <div className="stepper-row">
                      <CountStepper
                        label="Rounds de Tabata"
                        value={current.tabataRounds}
                        min={1}
                        max={50}
                        onChange={(v) => update({ tabataRounds: v })}
                      />
                    </div>
                  </div>
                  <div className="field-group">
                    <span className="field-label">Trabalho</span>
                    <div className="stepper-row">
                      <CountStepper
                        label="Segundos de trabalho"
                        value={current.tabataWorkSeconds}
                        min={5}
                        max={300}
                        step={5}
                        suffix="s"
                        onChange={(v) => update({ tabataWorkSeconds: v })}
                      />
                    </div>
                  </div>
                  <div className="field-group">
                    <span className="field-label">Descanso</span>
                    <div className="stepper-row">
                      <CountStepper
                        label="Segundos de descanso"
                        value={current.tabataRestSeconds}
                        min={0}
                        max={300}
                        step={5}
                        suffix="s"
                        onChange={(v) => update({ tabataRestSeconds: v })}
                      />
                    </div>
                  </div>
                </div>
                <div className="info-strip">
                  <Flame size={17} />
                  <p>
                    Duração total: <strong>{formatMs(totalDurationMs(current))}</strong>. A tela muda de cor no trabalho e no descanso,
                    com bipes e 3-2-1 antes de cada troca.
                  </p>
                </div>
              </>
            )}

            <div className="field-group prep-group">
              <div className="field-label-row">
                <span className="field-label">Preparação</span>
                <span className="field-hint">contagem antes do “vai”</span>
              </div>
              <Segmented<string>
                ariaLabel="Tempo de preparação"
                value={String(current.prepSeconds)}
                onChange={(v) => update({ prepSeconds: Number(v) })}
                options={[
                  { value: '0', label: 'Sem prep' },
                  { value: '5', label: '5s' },
                  { value: '10', label: '10s' },
                  { value: '15', label: '15s' },
                ]}
              />
            </div>
          </section>

          <section className="card setup-card">
            <div className="card-head">
              <span className="eyebrow">03 // Identidade do treino</span>
            </div>
            <div className="field-group">
              <div className="field-label-row">
                <label className="field-label" htmlFor="workout-name">
                  Nome do treino
                </label>
                {benchmark ? (
                  <span className="linked-badge">
                    <Flame size={14} /> Benchmark vinculado
                    <button
                      type="button"
                      aria-label="Desvincular benchmark"
                      onClick={() => setBenchmarkId(null)}
                    >
                      <X size={13} />
                    </button>
                  </span>
                ) : (
                  <span className="field-hint">opcional</span>
                )}
              </div>
              <input
                id="workout-name"
                className="text-input"
                type="text"
                value={workoutName}
                maxLength={40}
                placeholder="Ex.: Treino de sábado, Fran, EMOM de força…"
                onChange={(e) => setWorkoutName(e.target.value)}
              />
              <p className="field-note">
                {benchmark
                  ? `Você está usando a estrutura de ${benchmark.name}. Pode ajustar o timer acima — o Fantasma só compara com registros de estrutura igual.`
                  : 'Use o mesmo nome (ou abra um benchmark da biblioteca) para o Fantasma comparar suas repetições.'}
              </p>
              {benchmark && (
                <button
                  type="button"
                  className="text-link text-link-left"
                  onClick={() => {
                    setBenchmarkId(null);
                    setWorkoutName('');
                  }}
                >
                  Remover vínculo e limpar nome
                </button>
              )}
            </div>
          </section>

          {mode === 'fortime' && (() => {
            const benchmarkLocked = !!benchmark && Array.isArray((benchmark as any).exercises) && (benchmark as any).exercises.length > 0;
            return (
          <section className="card setup-card">
            <div className="card-head">
              <span className="eyebrow">04 // Exercícios do treino</span>
              <span className="pill pill-dark">
                <ListChecks size={13} /> {benchmarkLocked ? 'benchmark' : 'opcional'}
              </span>
            </div>
            <p className="field-note exercise-intro">
              {benchmarkLocked
                ? 'Exercícios do benchmark já carregados. É só iniciar o treino.'
                : 'Quer não perder a conta? Monte a lista com o exercício e a meta de repetições. Durante o treino você soma as reps aos poucos (ex.: +5, +10) e o app mostra quanto falta.'}
            </p>
            <div className="field-group" style={{marginBottom:12}}>
              <div className="field-label-row">
                <span className="field-label">Rounds do WOD</span>
                <span className="field-hint">{benchmarkLocked ? 'definido pelo benchmark' : 'quantas vezes repetir a lista'}</span>
              </div>
              {benchmarkLocked ? (
                <div className="chip-row"><span className="chip is-active">{exerciseRounds} {exerciseRounds === 1 ? 'round' : 'rounds'}</span></div>
              ) : (
                <div className="stepper-row">
                  <CountStepper
                    label="Rounds do WOD"
                    value={exerciseRounds}
                    min={1}
                    max={50}
                    onChange={(v) => setExerciseRounds(v)}
                  />
                </div>
              )}
            </div>

            {exercises.length > 0 && (
              <div className="exercise-editor">
                <div className={`exercise-editor-head ${benchmarkLocked ? 'exercise-editor-head-readonly' : 'exercise-editor-head-reps'}`} aria-hidden="true">
                  <span>Exercício</span>
                  <span>Meta de reps</span>
                  {!benchmarkLocked && <span />}
                </div>
                {exercises.map((ex, i) => (
                  <div className={`exercise-editor-row ${benchmarkLocked ? 'exercise-editor-row-readonly' : 'exercise-editor-row-reps'}`} key={ex.key}>
                    {benchmarkLocked ? (
                      <>
                        <div className="text-input exercise-readonly">{ex.name}</div>
                        <div className="text-input exercise-rounds-input exercise-readonly">{ex.targetReps}</div>
                      </>
                    ) : (
                      <>
                        <input
                          className="text-input"
                          type="text"
                          maxLength={48}
                          placeholder="Ex.: Wall Balls"
                          aria-label={`Exercício ${i + 1}: nome`}
                          value={ex.name}
                          onChange={(e) => updateExercise(ex.key, { name: e.target.value })}
                        />
                        <input
                          className="text-input exercise-rounds-input"
                          type="number"
                          inputMode="numeric"
                          min={1}
                          max={9999}
                          placeholder="100"
                          aria-label={`Exercício ${i + 1}: meta de repetições`}
                          value={ex.targetReps}
                          onChange={(e) => {
                            const n = parseInt(e.target.value, 10);
                            updateExercise(ex.key, { targetReps: Number.isFinite(n) ? clamp(n, 1, 9999) : 1 });
                          }}
                        />
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm icon-btn-danger"
                          aria-label={`Remover exercício ${i + 1}`}
                          onClick={() => removeExercise(ex.key)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}

            {!benchmarkLocked && (
              <button
                type="button"
                className="btn btn-outline btn-sm exercise-add"
                onClick={addExercise}
                disabled={exercises.length >= 24}
              >
                <Plus size={16} /> Adicionar exercício
              </button>
            )}
            <p className="field-note">
              {benchmarkLocked ? 'No treino, você soma as repetições e o app controla os rounds automaticamente.' : 'No For Time você soma as repetições durante o treino. No AMRAP, a contagem é por rounds no toque da tela.'}
            </p>
          </section>
            );
          })()}
        </div>

        <aside className="setup-side">
          <div className="card summary-card">
            <span className="eyebrow">Resumo do timer</span>
            <h2 className="summary-mode">{MODES.find((m) => m.mode === mode)?.label}</h2>
            <p className="summary-desc">{describeConfig(current)}</p>

            <dl className="summary-list">
              <div>
                <dt>Duração total</dt>
                <dd>{formatMs(totalMs)}</dd>
              </div>
              <div>
                <dt>Preparação</dt>
                <dd>{current.prepSeconds > 0 ? `${current.prepSeconds}s` : 'sem contagem'}</dd>
              </div>
              <div>
                <dt>Encerramento</dt>
                <dd>
                  {mode === 'fortime'
                    ? current.targetRounds
                      ? 'ao bater os rounds ou segurar 2s'
                      : 'segure 2s para finalizar'
                    : 'automático no fim do tempo'}
                </dd>
              </div>
              <div>
                <dt>Contagem de rounds</dt>
                <dd>
                  {mode === 'fortime' || mode === 'amrap'
                    ? 'toque na tela (+1 round)'
                    : 'automática pelo intervalo'}
                </dd>
              </div>
              <div>
                <dt>Checklist de exercícios</dt>
                <dd>
                  {validExercises.length === 0
                    ? 'nenhum (opcional)'
                    : `${validExercises.length} ${validExercises.length === 1 ? 'exercício' : 'exercícios'}`}
                </dd>
              </div>
            </dl>

            {isManual ? (
              ghost ? (
                <div className={`ghost-preview ${ghostEnabled ? 'is-on' : ''}`}>
                  <div className="ghost-preview-head">
                    <span className="ghost-icon">
                      <Ghost size={18} />
                    </span>
                    <div>
                      <strong>Fantasma disponível</strong>
                      <small>Melhor marca anterior neste WOD</small>
                    </div>
                    <span className="ghost-label">{ghost.label}</span>
                  </div>
                  <Toggle
                    checked={ghostEnabled}
                    onChange={setGhostEnabled}
                    label="Correr contra o Fantasma"
                    description="Mostra em tempo real se você está adiantado ou atrasado."
                  />
                </div>
              ) : (
                <div className="ghost-preview is-empty">
                  <div className="ghost-preview-head">
                    <span className="ghost-icon">
                      <Ghost size={18} />
                    </span>
                    <div>
                      <strong>Sem Fantasma ainda</strong>
                      <small>
                        {benchmarkId || workoutName.trim()
                          ? 'Salve este WOD uma vez para criar sua referência.'
                          : 'Dê um nome ao treino ou escolha um benchmark para habilitar.'}
                      </small>
                    </div>
                  </div>
                </div>
              )
            ) : (
              <div className="ghost-preview is-empty">
                <div className="ghost-preview-head">
                  <span className="ghost-icon">
                    <Ghost size={18} />
                  </span>
                  <div>
                    <strong>Sem Fantasma neste formato</strong>
                    <small>EMOM e Tabata têm rounds automáticos. O Fantasma aparece em For Time e AMRAP.</small>
                  </div>
                </div>
              </div>
            )}

            {activeSession ? (
              <>
                <button type="button" className="btn btn-primary btn-xl btn-block" onClick={() => navigate('/treino')}>
                  <Play size={20} fill="currentColor" />
                  {activeSession.status === 'completed' ? 'Salvar resumo pendente' : 'Retomar treino em andamento'}
                  <ArrowRight size={18} />
                </button>
                <p className="start-hint start-hint-warn">
                  Você já tem um treino {activeSession.status === 'completed' ? 'aguardando salvamento' : 'em andamento'}. Salve ou
                  descarte antes de iniciar outro.
                </p>
              </>
            ) : (
              <>
                <button type="button" className="btn btn-primary btn-xl btn-block" onClick={() => void handleStart()}>
                  <Play size={20} fill="currentColor" />
                  {startLabel}
                </button>
                <p className="start-hint">
                  <ShieldCheck size={15} /> Tela sempre acesa. Para encerrar ou zerar, só segurando 2 segundos.
                </p>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
