import type { ActiveSession, CompletionReason, GhostSnapshot, TimerConfig, TimerMode, TimerPreset, WorkoutExercise } from '../types';
import { formatMs } from './format';

export const MODE_DEFAULTS: Record<TimerMode, TimerConfig> = {
  fortime: {
    mode: 'fortime',
    prepSeconds: 10,
    forTimeCapSeconds: 720,
    targetRounds: null,
    amrapSeconds: 600,
    emomIntervalSeconds: 60,
    emomRounds: 10,
    tabataRounds: 8,
    tabataWorkSeconds: 20,
    tabataRestSeconds: 10,
  },
  amrap: {
    mode: 'amrap',
    prepSeconds: 10,
    forTimeCapSeconds: 720,
    targetRounds: null,
    amrapSeconds: 600,
    emomIntervalSeconds: 60,
    emomRounds: 10,
    tabataRounds: 8,
    tabataWorkSeconds: 20,
    tabataRestSeconds: 10,
  },
  emom: {
    mode: 'emom',
    prepSeconds: 10,
    forTimeCapSeconds: 720,
    targetRounds: null,
    amrapSeconds: 600,
    emomIntervalSeconds: 60,
    emomRounds: 10,
    tabataRounds: 8,
    tabataWorkSeconds: 20,
    tabataRestSeconds: 10,
  },
  tabata: {
    mode: 'tabata',
    prepSeconds: 10,
    forTimeCapSeconds: 720,
    targetRounds: null,
    amrapSeconds: 600,
    emomIntervalSeconds: 60,
    emomRounds: 10,
    tabataRounds: 8,
    tabataWorkSeconds: 20,
    tabataRestSeconds: 10,
  },
};

export function makeConfig(preset: TimerPreset, prepOverride?: number): TimerConfig {
  const base = MODE_DEFAULTS[preset.mode];
  return {
    ...base,
    ...preset,
    prepSeconds: Math.max(0, Math.min(60, prepOverride ?? preset.prepSeconds ?? 10)),
  };
}

/** Tempo total do relógio de trabalho (sem preparação). */
export function totalDurationMs(config: TimerConfig): number {
  switch (config.mode) {
    case 'fortime':
      return config.forTimeCapSeconds * 1000;
    case 'amrap':
      return config.amrapSeconds * 1000;
    case 'emom':
      return config.emomIntervalSeconds * config.emomRounds * 1000;
    case 'tabata':
      return config.tabataRounds * (config.tabataWorkSeconds + config.tabataRestSeconds) * 1000;
  }
}

/** Milissegundos de relógio ativo. Negativo durante a preparação. */
export function activeMs(session: Pick<ActiveSession, 'startedAt' | 'pausedAt' | 'pausedTotalMs'>, now: number): number {
  const end = session.pausedAt ?? now;
  return end - session.startedAt - session.pausedTotalMs;
}

export function createSession(input: {
  id: string;
  config: TimerConfig;
  workoutName: string;
  benchmarkId: string | null;
  ghost: GhostSnapshot | null;
  ghostEnabled: boolean;
  exercises?: WorkoutExercise[];
  exercisesRoundTarget?: number;
  exercisesRoundDone?: number;
  now: number;
}): ActiveSession {
  const prepMs = input.config.prepSeconds * 1000;
  return {
    id: input.id,
    config: input.config,
    workoutName: input.workoutName,
    benchmarkId: input.benchmarkId,
    startedAt: input.now + prepMs,
    pausedAt: null,
    pausedTotalMs: 0,
    splitsMs: [],
    status: 'active',
    completionReason: null,
    completedAt: null,
    ghost: input.ghostEnabled ? input.ghost : null,
    ghostEnabled: input.ghostEnabled,
    exercises: input.exercises ?? [],
    exercisesRoundTarget: input.exercisesRoundTarget ?? 1,
    exercisesRoundDone: input.exercisesRoundDone ?? 0,
    createdAt: input.now,
  };
}

/** Pausa o relógio (inclusive durante a preparação). */
export function pauseSession<T extends Pick<ActiveSession, 'pausedAt'>>(session: T, now: number): T {
  if (session.pausedAt != null) return session;
  return { ...session, pausedAt: now };
}

export function resumeSession<T extends Pick<ActiveSession, 'pausedAt' | 'pausedTotalMs'>>(session: T, now: number): T {
  if (session.pausedAt == null) return session;
  return { ...session, pausedAt: null, pausedTotalMs: session.pausedTotalMs + Math.max(0, now - session.pausedAt) };
}

export interface RoundOutcome {
  splitsMs: number[];
  /** true quando o For Time com rounds-alvo foi concluído neste toque. */
  reachedTarget: boolean;
  /** Momento exato (relógio ativo) em que o último round foi concluído. */
  splitAtMs: number;
}

/** Registra +1 round. Ignora se a sessão não está ativa ou se o round não começou. */
export function addManualRound(
  session: Pick<ActiveSession, 'status' | 'pausedAt' | 'config' | 'splitsMs' | 'startedAt' | 'pausedTotalMs'>,
  now: number,
): RoundOutcome | null {
  if (session.status !== 'active' || session.pausedAt != null) return null;
  const raw = activeMs(session, now);
  if (raw < 0) return null; // ainda na preparação
  const cap = totalDurationMs(session.config);
  const at = Math.min(raw, cap);
  if (at <= 0 && session.splitsMs.length === 0) {
    // Round concluído em 00:00 não é válido; exige pelo menos 1 ms.
    return null;
  }
  const splitsMs = [...session.splitsMs, Math.max(1, Math.round(at))];
  const target = session.config.mode === 'fortime' ? session.config.targetRounds : null;
  const reachedTarget = target != null && splitsMs.length >= target;
  return { splitsMs, reachedTarget, splitAtMs: Math.round(at) };
}

export interface CompletedResult {
  scoreType: 'time' | 'rounds_reps';
  resultTimeMs: number | null;
  elapsedMs: number;
  rounds: number;
  dnf: boolean;
}

/** Calcula a pontuação de uma sessão encerrada (ou em encerramento). */
export function computeResult(session: ActiveSession, now: number): CompletedResult {
  const config = session.config;
  const raw = activeMs(session, now);
  const duration = totalDurationMs(config);

  if (config.mode === 'fortime') {
    const elapsed = Math.max(0, Math.min(Math.round(raw), duration));
    const target = config.targetRounds;
    const splits = session.splitsMs;
    if (target != null) {
      if (splits.length >= target) {
        return {
          scoreType: 'time',
          resultTimeMs: splits[target - 1],
          elapsedMs: splits[target - 1],
          rounds: target,
          dnf: false,
        };
      }
      return {
        scoreType: 'rounds_reps',
        resultTimeMs: elapsed,
        elapsedMs: elapsed,
        rounds: splits.length,
        dnf: true,
      };
    }
    return {
      scoreType: 'time',
      resultTimeMs: elapsed,
      elapsedMs: elapsed,
      rounds: splits.length,
      dnf: false,
    };
  }

  if (config.mode === 'amrap') {
    const elapsed = Math.max(0, Math.min(Math.round(raw), duration));
    return {
      scoreType: 'rounds_reps',
      resultTimeMs: null,
      elapsedMs: elapsed,
      rounds: session.splitsMs.length,
      dnf: false,
    };
  }

  if (config.mode === 'emom') {
    const clamped = Math.max(0, Math.min(raw, duration));
    const intervalMs = config.emomIntervalSeconds * 1000;
    const rounds = Math.min(config.emomRounds, Math.floor(clamped / intervalMs));
    return {
      scoreType: 'rounds_reps',
      resultTimeMs: null,
      elapsedMs: Math.min(Math.round(clamped), duration),
      rounds,
      dnf: false,
    };
  }

  // Tabata: conta rounds cujo bloco de trabalho já terminou.
  const clamped = Math.max(0, Math.min(raw, duration));
  const workMs = config.tabataWorkSeconds * 1000;
  const cycleMs = (config.tabataWorkSeconds + config.tabataRestSeconds) * 1000;
  const fullCycles = Math.floor(clamped / cycleMs);
  const remainder = clamped - fullCycles * cycleMs;
  const rounds = Math.min(config.tabataRounds, fullCycles + (remainder >= workMs && workMs > 0 ? 1 : 0));
  return {
    scoreType: 'rounds_reps',
    resultTimeMs: null,
    elapsedMs: Math.min(Math.round(clamped), duration),
    rounds,
    dnf: false,
  };
}

/** Instante (epoch ms) em que o relógio ativo atinge determinado valor. */
export function wallTimeAtActiveMs(
  session: Pick<ActiveSession, 'startedAt' | 'pausedTotalMs'>,
  active: number,
): number {
  return session.startedAt + session.pausedTotalMs + active;
}

export function finishSession(
  session: ActiveSession,
  reason: CompletionReason,
  now: number,
): ActiveSession {
  if (session.status === 'completed') return session;
  const duration = totalDurationMs(session.config);
  const autoReason = reason === 'time_cap' || reason === 'auto';
  // Términos automáticos congelam no instante exato em que o relógio ativo bateu o limite.
  const completedAt = autoReason
    ? Math.min(now, wallTimeAtActiveMs(session, duration))
    : now;
  return {
    ...session,
    pausedAt: completedAt,
    status: 'completed',
    completionReason: reason,
    completedAt,
  };
}

/** Deve encerrar automaticamente agora? */
export function autoFinishReason(session: ActiveSession, now: number): CompletionReason | null {
  if (session.status !== 'active') return null;
  const raw = activeMs(session, now);
  const duration = totalDurationMs(session.config);
  if (raw < duration) return null;
  if (session.config.mode === 'fortime' || session.config.mode === 'amrap') return 'time_cap';
  return 'auto';
}

export interface TimerFrame {
  mode: TimerMode;
  phase: 'prep' | 'work' | 'rest' | 'done';
  /** Relógio ativo bruto (negativo na preparação). */
  rawMs: number;
  elapsedMs: number;
  totalMs: number;
  /** Valor principal em ms: contagem regressiva ou crescente. */
  displayMs: number;
  displayDirection: 'up' | 'down';
  prepRemainingMs: number;
  /** Round atual (1-based) nos modos com rounds fixos. */
  roundIndex: number | null;
  totalRounds: number | null;
  targetRounds: number | null;
  progress: number;
  isFinished: boolean;
  autoFinishAtMs: number;
  nextPhaseLabel: string | null;
}

/** Traduz o relógio ativo em informações prontas para a tela de execução. */
export function getFrame(session: ActiveSession, now: number): TimerFrame {
  const config = session.config;
  const totalMs = totalDurationMs(config);
  const rawMs = activeMs(session, now);
  const finished = session.status === 'completed' || rawMs >= totalMs;
  const completed = session.status === 'completed';
  const raw = completed && session.completedAt != null
    ? Math.max(0, session.completedAt - session.startedAt - session.pausedTotalMs)
    : rawMs;

  if (!completed && raw < 0) {
    return {
      mode: config.mode,
      phase: 'prep',
      rawMs,
      elapsedMs: 0,
      totalMs,
      displayMs: -raw,
      displayDirection: 'down',
      prepRemainingMs: -raw,
      roundIndex: null,
      totalRounds: config.mode === 'fortime' ? config.targetRounds : null,
      targetRounds: config.mode === 'fortime' ? config.targetRounds : null,
      progress: config.prepSeconds > 0 ? Math.max(0, Math.min(1, 1 + raw / (config.prepSeconds * 1000))) : 1,
      isFinished: false,
      autoFinishAtMs: totalMs,
      nextPhaseLabel: null,
    };
  }

  const clamped = Math.max(0, Math.min(raw, totalMs));
  const progress = totalMs > 0 ? Math.max(0, Math.min(1, raw / totalMs)) : 1;

  if (config.mode === 'fortime') {
    return {
      mode: 'fortime',
      phase: finished ? 'done' : 'work',
      rawMs: raw,
      elapsedMs: Math.min(clamped, totalMs),
      totalMs,
      displayMs: Math.min(clamped, totalMs),
      displayDirection: 'up',
      prepRemainingMs: 0,
      roundIndex: null,
      totalRounds: config.targetRounds,
      targetRounds: config.targetRounds,
      progress,
      isFinished: finished,
      autoFinishAtMs: totalMs,
      nextPhaseLabel: null,
    };
  }

  if (config.mode === 'amrap') {
    return {
      mode: 'amrap',
      phase: finished ? 'done' : 'work',
      rawMs: raw,
      elapsedMs: clamped,
      totalMs,
      displayMs: Math.max(0, totalMs - clamped),
      displayDirection: 'down',
      prepRemainingMs: 0,
      roundIndex: null,
      totalRounds: null,
      targetRounds: null,
      progress,
      isFinished: finished,
      autoFinishAtMs: totalMs,
      nextPhaseLabel: null,
    };
  }

  if (config.mode === 'emom') {
    const intervalMs = config.emomIntervalSeconds * 1000;
    const rounds = config.emomRounds;
    const index = Math.min(rounds, Math.floor(clamped / intervalMs) + 1);
    const inInterval = clamped - (index - 1) * intervalMs;
    const remaining = finished ? 0 : Math.max(0, intervalMs - inInterval);
    return {
      mode: 'emom',
      phase: finished ? 'done' : 'work',
      rawMs: raw,
      elapsedMs: clamped,
      totalMs,
      displayMs: remaining,
      displayDirection: 'down',
      prepRemainingMs: 0,
      roundIndex: index,
      totalRounds: rounds,
      targetRounds: null,
      progress,
      isFinished: finished,
      autoFinishAtMs: totalMs,
      nextPhaseLabel: finished ? null : `Round ${index}`,
    };
  }

  // Tabata
  const workMs = config.tabataWorkSeconds * 1000;
  const restMs = config.tabataRestSeconds * 1000;
  const cycleMs = workMs + restMs;
  const rounds = config.tabataRounds;
  if (finished) {
    return {
      mode: 'tabata',
      phase: 'done',
      rawMs: raw,
      elapsedMs: clamped,
      totalMs,
      displayMs: 0,
      displayDirection: 'down',
      prepRemainingMs: 0,
      roundIndex: rounds,
      totalRounds: rounds,
      targetRounds: null,
      progress: 1,
      isFinished: true,
      autoFinishAtMs: totalMs,
      nextPhaseLabel: null,
    };
  }
  const index = Math.min(rounds, Math.floor(clamped / cycleMs) + 1);
  const inCycle = clamped - (index - 1) * cycleMs;
  const isWork = inCycle < workMs;
  const remaining = isWork ? workMs - inCycle : cycleMs - inCycle;
  return {
    mode: 'tabata',
    phase: isWork ? 'work' : 'rest',
    rawMs: raw,
    elapsedMs: clamped,
    totalMs,
    displayMs: remaining,
    displayDirection: 'down',
    prepRemainingMs: 0,
    roundIndex: index,
    totalRounds: rounds,
    targetRounds: null,
    progress,
    isFinished: false,
    autoFinishAtMs: totalMs,
    nextPhaseLabel: isWork ? null : 'Descanso',
  };
}

/* -------------------------------------------------------------------------- */
/*                                   Cues                                     */
/* -------------------------------------------------------------------------- */

export type CueSound = 'tick' | 'go' | 'round' | 'rest' | 'finish';

export interface CueEvent {
  key: string;
  atMs: number;
  sound: CueSound;
  speak?: string;
  vibrate: number | number[];
}

const VIBE: Record<'tick' | 'go' | 'round' | 'rest' | 'finish', number | number[]> = {
  tick: 35,
  go: 90,
  round: [70, 50, 70],
  rest: [50, 40, 50],
  finish: [140, 80, 140, 80, 260],
};

/** Agenda de bipes/vibrações em ms de relógio ativo (negativo = preparação). */
export function buildCueSchedule(config: TimerConfig): CueEvent[] {
  const events: CueEvent[] = [];
  const prep = config.prepSeconds;
  for (let s = Math.min(3, prep); s >= 1; s--) {
    events.push({ key: `prep-${s}`, atMs: -s * 1000, sound: 'tick', speak: String(s), vibrate: VIBE.tick });
  }

  const startSpeak =
    config.mode === 'emom' ? 'Round 1' : config.mode === 'tabata' ? 'Trabalho' : 'Vai!';
  events.push({ key: 'start', atMs: 0, sound: 'go', speak: startSpeak, vibrate: VIBE.go });

  const addWarnings = (boundaryMs: number, id: string) => {
    for (let s = 3; s >= 1; s--) {
      const at = boundaryMs - s * 1000;
      if (at > 0) {
        events.push({ key: `${id}-warn-${s}`, atMs: at, sound: 'tick', speak: String(s), vibrate: VIBE.tick });
      }
    }
  };

  if (config.mode === 'fortime' || config.mode === 'amrap') {
    const duration = totalDurationMs(config);
    addWarnings(duration, 'end');
    events.push({ key: 'finish', atMs: duration, sound: 'finish', speak: 'Tempo!', vibrate: VIBE.finish });
  } else if (config.mode === 'emom') {
    const intervalMs = config.emomIntervalSeconds * 1000;
    const rounds = config.emomRounds;
    for (let k = 1; k <= rounds; k++) {
      const boundary = k * intervalMs;
      addWarnings(boundary, `b${k}`);
      if (k === rounds) {
        events.push({ key: 'finish', atMs: boundary, sound: 'finish', speak: 'Tempo!', vibrate: VIBE.finish });
      } else {
        events.push({
          key: `round-${k + 1}`,
          atMs: boundary,
          sound: 'round',
          speak: `Round ${k + 1}`,
          vibrate: VIBE.round,
        });
      }
    }
  } else {
    const workMs = config.tabataWorkSeconds * 1000;
    const restMs = config.tabataRestSeconds * 1000;
    const cycleMs = workMs + restMs;
    const rounds = config.tabataRounds;
    const totalMs = totalDurationMs(config);
    if (restMs <= 0) {
      // Sem descanso: cada bloco de trabalho vira um round, como um EMOM com intervalo = trabalho.
      for (let c = 0; c < rounds; c++) {
        const boundary = (c + 1) * workMs;
        addWarnings(boundary, `w${c + 1}`);
        if (c === rounds - 1) {
          events.push({ key: 'finish', atMs: boundary, sound: 'finish', speak: 'Tempo!', vibrate: VIBE.finish });
        } else {
          events.push({
            key: `round-${c + 2}`,
            atMs: boundary,
            sound: 'round',
            speak: `Round ${c + 2}`,
            vibrate: VIBE.round,
          });
        }
      }
    } else {
      for (let c = 0; c < rounds; c++) {
        const base = c * cycleMs;
        const workEnd = base + workMs;
        const restEnd = base + cycleMs;
        addWarnings(workEnd, `w${c + 1}`);
        events.push({
          key: `rest-${c + 1}`,
          atMs: workEnd,
          sound: 'rest',
          speak: 'Descanso',
          vibrate: VIBE.rest,
        });
        if (c + 1 < rounds) {
          addWarnings(restEnd, `r${c + 1}`);
          events.push({
            key: `work-${c + 2}`,
            atMs: restEnd,
            sound: 'go',
            speak: `Round ${c + 2}`,
            vibrate: VIBE.go,
          });
        } else {
          addWarnings(totalMs, 'end');
          events.push({ key: 'finish', atMs: totalMs, sound: 'finish', speak: 'Tempo!', vibrate: VIBE.finish });
        }
      }
    }
  }

  // Remove possíveis duplicatas (ex.: Tabata com descanso 0) e ordena.
  const seen = new Set<string>();
  return events
    .filter((event) => {
      const dedupeKey = `${event.atMs}:${event.sound}`;
      if (seen.has(dedupeKey)) return false;
      seen.add(dedupeKey);
      return true;
    })
    .sort((a, b) => a.atMs - b.atMs);
}

/** Eventos cruzam o intervalo (prevMs, currMs]? Se o app "pulou" muito tempo, toca só o último. */
export function cuesBetween(schedule: CueEvent[], prevMs: number, currMs: number): CueEvent[] {
  if (currMs <= prevMs) return [];
  const crossed = schedule.filter((event) => event.atMs > prevMs && event.atMs <= currMs);
  if (crossed.length <= 2) return crossed;
  return [crossed[crossed.length - 1]];
}

/* -------------------------------------------------------------------------- */
/*                              Benchmarks / ghost                            */
/* -------------------------------------------------------------------------- */

/** Identidade e assinatura comparável para o Fantasma (mesmo WOD e mesma estrutura). */
export function ghostSignature(input: {
  mode: TimerMode;
  benchmarkId: string | null;
  workoutName: string;
  config: TimerConfig;
}): string | null {
  const { mode, config } = input;
  if (mode !== 'fortime' && mode !== 'amrap') return null;
  const identity = input.benchmarkId
    ? `b:${input.benchmarkId}`
    : input.workoutName.trim()
      ? `n:${input.workoutName.trim().toLowerCase()}`
      : null;
  if (!identity) return null;
  if (mode === 'fortime') {
    return `${identity}|fortime|${config.targetRounds ?? 'open'}`;
  }
  return `${identity}|amrap|${config.amrapSeconds}`;
}

export function ghostFromRecord(record: {
  id: string;
  mode: TimerMode;
  benchmarkId: string | null;
  workoutName: string;
  config: TimerConfig;
  scoreType: 'time' | 'rounds_reps';
  resultTimeMs: number | null;
  rounds: number;
  extraReps: number;
  splitsMs: number[];
  tag?: 'RX' | 'Scaled' | 'Foundations';
}): GhostSnapshot | null {
  if (record.scoreType === 'time' && record.resultTimeMs != null) {
    return {
      recordId: record.id,
      workoutName: record.workoutName,
      kind: 'time',
      timeMs: record.resultTimeMs,
      splitsMs: record.splitsMs,
      label: formatMs(record.resultTimeMs),
      tag: record.tag,
    };
  }
  if (record.mode === 'amrap') {
    return {
      recordId: record.id,
      workoutName: record.workoutName,
      kind: 'rounds',
      rounds: record.rounds,
      extraReps: record.extraReps,
      splitsMs: record.splitsMs,
      label: `${record.rounds} ${record.rounds === 1 ? 'round' : 'rounds'}${record.extraReps ? ` + ${record.extraReps} reps` : ''}`,
      tag: record.tag,
    };
  }
  return null;
}

export function sourceToGhost(source: {
  id: string;
  mode: TimerMode;
  benchmarkId: string | null;
  workoutName: string;
  config: TimerConfig;
  scoreType: 'time' | 'rounds_reps';
  resultTimeMs: number | null;
  rounds: number;
  extraReps: number;
  splitsMs: number[];
  dnf?: boolean;
  tag?: 'RX' | 'Scaled' | 'Foundations';
}): GhostSnapshot | null {
  if (source.dnf) return null;
  return ghostFromRecord(source);
}

/** Escolhe o melhor registro anterior comparável (menor tempo ou mais rounds+reps). */
export function findBestGhost<T extends {
  id: string;
  mode: TimerMode;
  benchmarkId: string | null;
  workoutName: string;
  config: TimerConfig;
  scoreType: 'time' | 'rounds_reps';
  resultTimeMs: number | null;
  rounds: number;
  extraReps: number;
  splitsMs: number[];
  dnf?: boolean;
  tag?: 'RX' | 'Scaled' | 'Foundations';
}>(records: T[], input: { mode: TimerMode; benchmarkId: string | null; workoutName: string; config: TimerConfig }): T | null {
  const signature = ghostSignature(input);
  if (!signature) return null;
  const candidates = records.filter((record) => {
    if (record.dnf) return false;
    if (record.mode !== input.mode) return false;
    return ghostSignature({
      mode: record.mode,
      benchmarkId: record.benchmarkId,
      workoutName: record.workoutName,
      config: record.config,
    }) === signature;
  });
  if (candidates.length === 0) return null;
  if (input.mode === 'fortime') {
    return candidates
      .filter((r) => r.scoreType === 'time' && r.resultTimeMs != null)
      .sort((a, b) => (a.resultTimeMs ?? Infinity) - (b.resultTimeMs ?? Infinity))[0] ?? null;
  }
  return candidates
    .filter((r) => r.scoreType === 'rounds_reps')
    .sort((a, b) => {
      if (b.rounds !== a.rounds) return b.rounds - a.rounds;
      if (b.extraReps !== a.extraReps) return b.extraReps - a.extraReps;
      // Empate em rounds+reps: quem chegou ao último round mais rápido vence.
      const aLast = a.splitsMs[a.rounds - 1] ?? Infinity;
      const bLast = b.splitsMs[b.rounds - 1] ?? Infinity;
      return aLast - bLast;
    })[0] ?? null;
}

export { formatMs };
