export type Unit = 'kg' | 'lb';
export type TimerMode = 'fortime' | 'amrap' | 'emom' | 'tabata';
export type WodTag = 'RX' | 'Scaled' | 'Foundations';
export type ScoreType = 'time' | 'rounds_reps' | 'max_load';
export type BenchmarkCategory = 'girls' | 'heroes' | 'open' | 'strength' | 'other';
export type LiftId =
  | 'snatch'
  | 'clean-jerk'
  | 'clean'
  | 'push-jerk'
  | 'overhead-squat'
  | 'back-squat'
  | 'front-squat'
  | 'deadlift'
  | 'strict-press'
  | 'push-press'
  | 'thruster'
  | 'bench-press';
export type RepMax = '1RM' | '3RM' | '5RM';
export type BarType = 'male' | 'female';
export type Theme = 'dark' | 'light';

export interface WorkoutExercise {
  id: string;
  name: string;
  /** Meta de repetições do exercício (For Time). */
  targetReps: number;
  /** Repetições já feitas no round/pass atual. */
  repsDone: number;
  /** Campos legados (compatibilidade com registros antigos). */
  quantity?: string;
  rounds?: number;
  done?: number;
}

export type ExerciseDraft = { name: string; targetReps: number };

export interface TimerConfig {
  mode: TimerMode;
  prepSeconds: number;
  forTimeCapSeconds: number;
  targetRounds: number | null;
  amrapSeconds: number;
  emomIntervalSeconds: number;
  emomRounds: number;
  tabataRounds: number;
  tabataWorkSeconds: number;
  tabataRestSeconds: number;
}

export type TimerPreset = { mode: TimerMode } & Partial<TimerConfig>;

export interface BenchmarkExercise {
  name: string;
  reps: number;
}

export interface Benchmark {
  id: string;
  name: string;
  category: BenchmarkCategory;
  scoreType: ScoreType;
  format: string;
  summary: string;
  description: string;
  scaling?: string;
  tip?: string;
  timer?: TimerPreset;
  liftId?: LiftId;
  /** Exercícios estruturados para preencher o checklist no início. */
  exercises?: BenchmarkExercise[];
  /** Quantos rounds do WOD ao usar exercises estruturados. */
  exerciseRounds?: number;
}

export interface GhostSnapshot {
  recordId: string;
  workoutName: string;
  kind: 'time' | 'rounds';
  timeMs?: number;
  rounds?: number;
  extraReps?: number;
  splitsMs: number[];
  label: string;
  tag?: WodTag;
}

export type CompletionReason = 'time_cap' | 'target' | 'finished' | 'auto';

export interface ActiveSession {
  id: string;
  config: TimerConfig;
  workoutName: string;
  benchmarkId: string | null;
  /** Epoch ms em que o relógio de trabalho marca 00:00 (inclui a preparação). */
  startedAt: number;
  /** Epoch ms em que o timer foi pausado; null quando rodando. */
  pausedAt: number | null;
  pausedTotalMs: number;
  /** Tempo ativo (ms) de cada round manual concluído. */
  splitsMs: number[];
  status: 'active' | 'completed';
  completionReason: CompletionReason | null;
  completedAt: number | null;
  ghost: GhostSnapshot | null;
  ghostEnabled: boolean;
  /** Checklist opcional montado no início do treino. */
  exercises?: WorkoutExercise[];
  /** Rounds do WOD para o checklist (1 = sem rounds extras). */
  exercisesRoundTarget?: number;
  /** Rounds do WOD já concluídos no checklist. */
  exercisesRoundDone?: number;
  createdAt: number;
}

export interface DiaryRecord {
  id: string;
  benchmarkId: string | null;
  workoutName: string;
  mode: TimerMode;
  config: TimerConfig;
  tag: WodTag;
  notes: string;
  completedAt: number;
  elapsedMs: number;
  scoreType: 'time' | 'rounds_reps';
  resultTimeMs: number | null;
  rounds: number;
  extraReps: number;
  splitsMs: number[];
  ghost: GhostSnapshot | null;
  dnf: boolean;
  /** Checklist de exercícios concluída (opcional). */
  exercises?: WorkoutExercise[];
  exercisesRoundTarget?: number;
  exercisesRoundDone?: number;
}

export interface PrRecord {
  id: string;
  liftId: LiftId;
  repMax: RepMax;
  weightKg: number;
  enteredWeight: number;
  enteredUnit: Unit;
  date: string;
  notes: string;
  createdAt: number;
}

export interface Settings {
  theme: Theme;
  sound: boolean;
  spokenCues: boolean;
  haptics: boolean;
  unit: Unit;
  bar: BarType;
  plateUnit: Unit;
  /** Último backup exportado (epoch ms). */
  lastBackupAt?: number | null;
  /** Lembrete de backup a cada N dias (0 = desligado). */
  backupReminderDays?: number;
}

export interface LiftInfo {
  id: LiftId;
  name: string;
  short: string;
  group: 'Olímpico' | 'Força' | 'Press';
}

export interface SessionDraftMeta {
  tag: WodTag;
  notes: string;
  extraReps: number;
}
