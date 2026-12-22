import type { GhostSnapshot } from '../types';
import { formatDelta, formatMs } from './format';
import { activeMs as engineActiveMs } from './timerEngine';

export type GhostStatus = 'ahead' | 'behind' | 'even';

export interface GhostDelta {
  status: GhostStatus;
  headline: string;
  detail: string;
  diffMs: number | null;
  roundsDiff: number;
}

function pluralRounds(n: number): string {
  return `${n} ${Math.abs(n) === 1 ? 'round' : 'rounds'}`;
}

function statusFromMs(diffMs: number): GhostStatus {
  if (diffMs <= -500) return 'ahead';
  if (diffMs >= 500) return 'behind';
  return 'even';
}

function timeCompare(userTimeMs: number, ghostTimeMs: number): { status: GhostStatus; headline: string; diffMs: number } {
  const diff = userTimeMs - ghostTimeMs;
  const status = statusFromMs(diff);
  if (status === 'ahead') return { status, headline: `Adiantado ${formatDelta(diff)}`, diffMs: diff };
  if (status === 'behind') return { status, headline: `Atrasado ${formatDelta(diff)}`, diffMs: diff };
  return { status: 'even', headline: 'No ritmo do fantasma', diffMs: diff };
}

/**
 * Compara o andamento atual com o melhor registro anterior (Fantasma).
 * Usa os splits do fantasma quando existem; senão, compara com o tempo final dele.
 */
export function computeGhostDelta(
  session: { config: { mode: string }; splitsMs: number[]; ghost: GhostSnapshot | null },
  rawActiveMs: number,
): GhostDelta | null {
  const ghost = session.ghost;
  if (!ghost) return null;
  const mode = session.config.mode;
  if (mode !== 'fortime' && mode !== 'amrap') return null;

  if (rawActiveMs < 0) {
    return {
      status: 'even',
      headline: `Fantasma: ${ghost.label}`,
      detail: 'Melhor marca anterior',
      diffMs: null,
      roundsDiff: 0,
    };
  }

  const t = Math.max(0, rawActiveMs);
  const userSplits = session.splitsMs;
  const userRounds = userSplits.length;
  const ghostSplits = ghost.splitsMs;

  if (ghostSplits.length > 0) {
    const ghostRoundsAtT = ghostSplits.filter((s) => s <= t).length;
    const diffRounds = userRounds - ghostRoundsAtT;
    if (diffRounds > 0) {
      return {
        status: 'ahead',
        headline: `+${pluralRounds(diffRounds)} à frente`,
        detail: `Você: ${userRounds} · Fantasma: ${ghostRoundsAtT} nesse tempo`,
        diffMs: null,
        roundsDiff: diffRounds,
      };
    }
    if (diffRounds < 0) {
      return {
        status: 'behind',
        headline: `${pluralRounds(Math.abs(diffRounds))} atrás`,
        detail: `Você: ${userRounds} · Fantasma: ${ghostRoundsAtT} nesse tempo`,
        diffMs: null,
        roundsDiff: diffRounds,
      };
    }
    if (userRounds > 0) {
      const mine = userSplits[userRounds - 1];
      const theirs = ghostSplits[userRounds - 1] ?? ghostSplits[ghostSplits.length - 1];
      const cmp = timeCompare(mine, theirs);
      return {
        ...cmp,
        detail: `Round ${userRounds}: você ${formatMs(mine)} · fantasma ${formatMs(theirs)}`,
        roundsDiff: 0,
      };
    }
    // Ambos com 0 rounds e fantasma tem splits: se o primeiro split do fantasma já passou,
    // diffRounds teria sido negativo. Então aqui só resta o início.
    return {
      status: 'even',
      headline: 'No ritmo do fantasma',
      detail: `Melhor anterior: ${ghost.label}`,
      diffMs: 0,
      roundsDiff: 0,
    };
  }

  // Fantasma sem splits: rounds (AMRAP com 0 rounds) ou tempo final (For Time).
  if (ghost.kind === 'rounds') {
    // Fantasma fez 0 rounds; qualquer round do usuário é vantagem.
    const ghostRounds = ghost.rounds ?? 0;
    const diff = userRounds - ghostRounds;
    if (diff > 0) {
      return {
        status: 'ahead',
        headline: `+${pluralRounds(diff)} à frente`,
        detail: `Fantasma fez ${pluralRounds(ghostRounds)}`,
        diffMs: null,
        roundsDiff: diff,
      };
    }
    return {
      status: 'even',
      headline: 'No ritmo do fantasma',
      detail: `Melhor anterior: ${ghost.label}`,
      diffMs: 0,
      roundsDiff: 0,
    };
  }

  const ghostTime = ghost.timeMs ?? 0;
  if (t > ghostTime) {
    const diff = t - ghostTime;
    return {
      status: 'behind',
      headline: `Atrasado ${formatDelta(diff)}`,
      detail: `Fantasma concluiu em ${formatMs(ghostTime)}`,
      diffMs: diff,
      roundsDiff: 0,
    };
  }
  return {
    status: 'even',
    headline: `Fantasma: ${formatMs(ghostTime)}`,
    detail: `Faltam ${formatDelta(ghostTime - t)} para o tempo dele`,
    diffMs: null,
    roundsDiff: 0,
  };
}

export interface FinalComparison {
  status: GhostStatus;
  headline: string;
  detail: string;
}

/** Comparação final (tela de resumo e diário). */
export function finalGhostComparison(
  current: {
    mode: string;
    scoreType: 'time' | 'rounds_reps';
    resultTimeMs: number | null;
    rounds: number;
    extraReps: number;
    dnf: boolean;
  },
  ghost: GhostSnapshot | null,
): FinalComparison | null {
  if (!ghost) return null;
  const ghostDetail = `Fantasma: ${ghost.label}`;

  if (ghost.kind === 'time' && ghost.timeMs != null) {
    if (current.scoreType === 'time' && current.resultTimeMs != null) {
      const diff = current.resultTimeMs - ghost.timeMs;
      const status = statusFromMs(diff);
      if (status === 'ahead') {
        return { status, headline: `${formatDelta(diff)} mais rápido`, detail: ghostDetail };
      }
      if (status === 'behind') {
        return { status, headline: `${formatDelta(diff)} mais lento`, detail: ghostDetail };
      }
      return { status: 'even', headline: 'Junto com o fantasma', detail: ghostDetail };
    }
    return {
      status: 'behind',
      headline: `${current.dnf ? 'Não completou' : 'Sem tempo'} · ${pluralRounds(current.rounds)}`,
      detail: ghostDetail,
    };
  }

  const ghostRounds = ghost.rounds ?? 0;
  const ghostReps = ghost.extraReps ?? 0;
  if (current.rounds !== ghostRounds) {
    const diff = current.rounds - ghostRounds;
    return {
      status: diff > 0 ? 'ahead' : 'behind',
      headline: `${Math.abs(diff)} ${Math.abs(diff) === 1 ? 'round' : 'rounds'} ${diff > 0 ? 'a mais' : 'a menos'}`,
      detail: ghostDetail,
    };
  }
  if (current.extraReps !== ghostReps) {
    const diff = current.extraReps - ghostReps;
    return {
      status: diff > 0 ? 'ahead' : 'behind',
      headline: `${Math.abs(diff)} ${Math.abs(diff) === 1 ? 'rep' : 'reps'} ${diff > 0 ? 'a mais' : 'a menos'}`,
      detail: ghostDetail,
    };
  }
  return { status: 'even', headline: 'Empatou com o fantasma', detail: ghostDetail };
}

/** Atalho para testes: mostra o delta em um instante qualquer. */
export function ghostDeltaAt(
  session: { startedAt: number; pausedAt: number | null; pausedTotalMs: number; splitsMs: number[]; ghost: GhostSnapshot | null; config: { mode: string } },
  now: number,
): GhostDelta | null {
  return computeGhostDelta(session, engineActiveMs(session, now));
}
