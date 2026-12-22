import { describe, expect, it } from 'vitest';
import type { ActiveSession, DiaryRecord, GhostSnapshot, TimerConfig } from '../types';
import {
  computeGhostDelta,
  finalGhostComparison,
  ghostDeltaAt,
  type GhostDelta,
} from './ghost';
import { findBestGhost, ghostFromRecord, ghostSignature, makeConfig, sourceToGhost } from './timerEngine';

const TIME_GHOST: GhostSnapshot = {
  recordId: 'r1',
  workoutName: 'Fran',
  kind: 'time',
  timeMs: 300000,
  splitsMs: [12000, 24000, 36000],
  label: '05:00',
  tag: 'RX',
};

const ROUNDS_GHOST: GhostSnapshot = {
  recordId: 'r2',
  workoutName: 'Cindy',
  kind: 'rounds',
  rounds: 2,
  extraReps: 5,
  splitsMs: [],
  label: '2 rounds + 5 reps',
};

function sessionFor(mode: string, ghost: GhostSnapshot | null, splitsMs: number[] = []): {
  config: { mode: string };
  splitsMs: number[];
  ghost: GhostSnapshot | null;
} {
  return { config: { mode }, splitsMs, ghost };
}

describe('computeGhostDelta (durante o treino)', () => {
  it('sem fantasma retorna null e em modos sem fantasma também', () => {
    expect(computeGhostDelta(sessionFor('fortime', null), 10000)).toBeNull();
    expect(computeGhostDelta(sessionFor('tabata', TIME_GHOST), 10000)).toBeNull();
  });

  it('durante a preparação apenas apresenta o fantasma', () => {
    const out = computeGhostDelta(sessionFor('fortime', TIME_GHOST), -5000);
    expect(out).toEqual({
      status: 'even',
      headline: 'Fantasma: 05:00',
      detail: 'Melhor marca anterior',
      diffMs: null,
      roundsDiff: 0,
    });
  });

  it('com splits do fantasma: adiantado por rounds', () => {
    const out = computeGhostDelta(sessionFor('fortime', TIME_GHOST, [10000]), 11000);
    expect(out).toEqual({
      status: 'ahead',
      headline: '+1 round à frente',
      detail: 'Você: 1 · Fantasma: 0 nesse tempo',
      diffMs: null,
      roundsDiff: 1,
    });
  });

  it('com splits do fantasma: atrasado por rounds', () => {
    const ghost: GhostSnapshot = { ...TIME_GHOST, splitsMs: [10000, 20000, 30000] };
    const out = computeGhostDelta(sessionFor('fortime', ghost, []), 35000);
    expect(out).toMatchObject({
      status: 'behind',
      headline: '3 rounds atrás',
      detail: 'Você: 0 · Fantasma: 3 nesse tempo',
      roundsDiff: -3,
    });
  });

  it('empatado em rounds: compara o tempo do último split', () => {
    const ahead = computeGhostDelta(sessionFor('fortime', TIME_GHOST, [10000]), 13000);
    expect(ahead).toMatchObject({ status: 'ahead', headline: 'Adiantado 0:02', roundsDiff: 0 });
    expect(ahead?.detail).toBe('Round 1: você 00:10 · fantasma 00:12');

    const behind = computeGhostDelta(sessionFor('fortime', TIME_GHOST, [15000]), 16000);
    expect(behind).toMatchObject({ status: 'behind', headline: 'Atrasado 0:03' });

    const even = computeGhostDelta(sessionFor('fortime', TIME_GHOST, [12300]), 13000);
    expect(even).toMatchObject({ status: 'even', headline: 'No ritmo do fantasma', diffMs: 300 });

    const tie = computeGhostDelta(sessionFor('fortime', TIME_GHOST, [12000]), 13000);
    expect(tie).toMatchObject({ status: 'even', headline: 'No ritmo do fantasma', diffMs: 0 });
  });

  it('com 0 rounds e fantasma com splits ainda no começo', () => {
    const out = computeGhostDelta(sessionFor('fortime', TIME_GHOST, []), 5000);
    expect(out).toMatchObject({
      status: 'even',
      headline: 'No ritmo do fantasma',
      detail: 'Melhor anterior: 05:00',
    });
  });

  it('fantasma só com tempo final (sem splits)', () => {
    const ghost: GhostSnapshot = { ...TIME_GHOST, splitsMs: [] };
    expect(computeGhostDelta(sessionFor('fortime', ghost), 120000)).toMatchObject({
      status: 'even',
      headline: 'Fantasma: 05:00',
      detail: 'Faltam 3:00 para o tempo dele',
      diffMs: null,
    });
    expect(computeGhostDelta(sessionFor('fortime', ghost), 310000)).toMatchObject({
      status: 'behind',
      headline: 'Atrasado 0:10',
      detail: 'Fantasma concluiu em 05:00',
      diffMs: 10000,
    });
    expect(computeGhostDelta(sessionFor('fortime', ghost), 300000)).toMatchObject({
      status: 'even',
      headline: 'Fantasma: 05:00',
      detail: 'Faltam 0:00 para o tempo dele',
      diffMs: null,
    });
  });

  it('AMRAP com fantasma de rounds sem splits', () => {
    const zeroGhost: GhostSnapshot = {
      recordId: 'r0',
      workoutName: 'Cindy',
      kind: 'rounds',
      rounds: 0,
      extraReps: 0,
      splitsMs: [],
      label: '0 rounds',
    };
    expect(computeGhostDelta(sessionFor('amrap', zeroGhost, [5000]), 8000)).toMatchObject({
      status: 'ahead',
      headline: '+1 round à frente',
      detail: 'Fantasma fez 0 rounds',
    });
    expect(computeGhostDelta(sessionFor('amrap', zeroGhost, []), 8000)).toMatchObject({
      status: 'even',
      headline: 'No ritmo do fantasma',
      detail: 'Melhor anterior: 0 rounds',
    });
  });

  it('ghostDeltaAt usa o relógio ativo da sessão', () => {
    const config: TimerConfig = makeConfig({ mode: 'fortime', prepSeconds: 10 });
    const session: ActiveSession = {
      id: 's1',
      config,
      workoutName: 'Fran',
      benchmarkId: 'fran',
      startedAt: 10000,
      pausedAt: null,
      pausedTotalMs: 0,
      splitsMs: [10000],
      status: 'active',
      completionReason: null,
      completedAt: null,
      ghost: TIME_GHOST,
      ghostEnabled: true,
      createdAt: 0,
    };
    // 39 s de relógio ativo: usuário já fez 1 round (em 10 s); fantasma fez 3 rounds (12 s, 24 s, 36 s).
    const out = ghostDeltaAt(session, 10000 + 39000) as GhostDelta;
    expect(out.status).toBe('behind');
    expect(out.headline).toBe('2 rounds atrás');
  });
});

describe('finalGhostComparison (resumo e diário)', () => {
  it('sem fantasma retorna null', () => {
    expect(
      finalGhostComparison(
        { mode: 'fortime', scoreType: 'time', resultTimeMs: 300000, rounds: 0, extraReps: 0, dnf: false },
        null,
      ),
    ).toBeNull();
  });

  it('compara tempos', () => {
    const base = { mode: 'fortime', scoreType: 'time' as const, rounds: 0, extraReps: 0, dnf: false };
    expect(finalGhostComparison({ ...base, resultTimeMs: 295000 }, TIME_GHOST)).toEqual({
      status: 'ahead',
      headline: '0:05 mais rápido',
      detail: 'Fantasma: 05:00',
    });
    expect(finalGhostComparison({ ...base, resultTimeMs: 305000 }, TIME_GHOST)).toEqual({
      status: 'behind',
      headline: '0:05 mais lento',
      detail: 'Fantasma: 05:00',
    });
    expect(finalGhostComparison({ ...base, resultTimeMs: 300200 }, TIME_GHOST)).toMatchObject({
      status: 'even',
      headline: 'Junto com o fantasma',
    });
    expect(
      finalGhostComparison({ ...base, scoreType: 'rounds_reps', resultTimeMs: null, rounds: 2, dnf: true }, TIME_GHOST),
    ).toEqual({ status: 'behind', headline: 'Não completou · 2 rounds', detail: 'Fantasma: 05:00' });
    expect(
      finalGhostComparison({ ...base, scoreType: 'rounds_reps', resultTimeMs: null, rounds: 2, dnf: false }, TIME_GHOST),
    ).toMatchObject({ status: 'behind', headline: 'Sem tempo · 2 rounds' });
  });

  it('compara rounds e reps em AMRAP', () => {
    const base = { mode: 'amrap', scoreType: 'rounds_reps' as const, resultTimeMs: null, dnf: false };
    const compare = (rounds: number, extraReps: number) =>
      finalGhostComparison({ ...base, rounds, extraReps }, ROUNDS_GHOST);
    expect(compare(3, 0)).toEqual({ status: 'ahead', headline: '1 round a mais', detail: 'Fantasma: 2 rounds + 5 reps' });
    expect(compare(1, 9)).toEqual({ status: 'behind', headline: '1 round a menos', detail: 'Fantasma: 2 rounds + 5 reps' });
    expect(compare(2, 7)).toEqual({ status: 'ahead', headline: '2 reps a mais', detail: 'Fantasma: 2 rounds + 5 reps' });
    expect(compare(2, 1)).toEqual({ status: 'behind', headline: '4 reps a menos', detail: 'Fantasma: 2 rounds + 5 reps' });
    expect(compare(2, 5)).toEqual({ status: 'even', headline: 'Empatou com o fantasma', detail: 'Fantasma: 2 rounds + 5 reps' });
  });
});

function record(partial: Partial<DiaryRecord> & Pick<DiaryRecord, 'id'>): DiaryRecord {
  const config = makeConfig({ mode: 'fortime', forTimeCapSeconds: 720, prepSeconds: 0 });
  return {
    benchmarkId: 'fran',
    workoutName: 'Fran',
    mode: 'fortime',
    config,
    tag: 'RX',
    notes: '',
    completedAt: 1000,
    elapsedMs: 300000,
    scoreType: 'time',
    resultTimeMs: 300000,
    rounds: 0,
    extraReps: 0,
    splitsMs: [100000, 200000, 300000],
    ghost: null,
    dnf: false,
    ...partial,
  };
}

describe('assinatura e melhor fantasma', () => {
  it('ghostSignature distingue benchmark, nome e estrutura', () => {
    const ft = makeConfig({ mode: 'fortime', targetRounds: 3 });
    expect(ghostSignature({ mode: 'fortime', benchmarkId: 'fran', workoutName: 'Fran', config: ft })).toBe('b:fran|fortime|3');
    expect(ghostSignature({ mode: 'fortime', benchmarkId: null, workoutName: '  Meu WOD ', config: ft })).toBe('n:meu wod|fortime|3');
    expect(ghostSignature({ mode: 'fortime', benchmarkId: null, workoutName: '   ', config: ft })).toBeNull();
    expect(ghostSignature({ mode: 'amrap', benchmarkId: 'cindy', workoutName: 'Cindy', config: makeConfig({ mode: 'amrap', amrapSeconds: 1200 }) })).toBe('b:cindy|amrap|1200');
    expect(ghostSignature({ mode: 'emom', benchmarkId: 'x', workoutName: 'X', config: makeConfig({ mode: 'emom' }) })).toBeNull();
    expect(ghostSignature({ mode: 'tabata', benchmarkId: 'x', workoutName: 'X', config: makeConfig({ mode: 'tabata' }) })).toBeNull();
  });

  it('ghostFromRecord / sourceToGhost convertem registros válidos', () => {
    const g = ghostFromRecord(record({ id: 'a', tag: 'Scaled' }));
    expect(g).toEqual({
      recordId: 'a',
      workoutName: 'Fran',
      kind: 'time',
      timeMs: 300000,
      splitsMs: [100000, 200000, 300000],
      label: '05:00',
      tag: 'Scaled',
    });
    const amrapConfig = makeConfig({ mode: 'amrap', amrapSeconds: 600, prepSeconds: 0 });
    const amrap = ghostFromRecord(
      record({
        id: 'b',
        mode: 'amrap',
        config: amrapConfig,
        scoreType: 'rounds_reps',
        resultTimeMs: null,
        rounds: 4,
        extraReps: 12,
        splitsMs: [100000, 200000, 300000, 400000],
      }),
    );
    expect(amrap).toMatchObject({
      kind: 'rounds',
      rounds: 4,
      extraReps: 12,
      label: '4 rounds + 12 reps',
    });
    const amrapSingular = ghostFromRecord(
      record({
        id: 'b1',
        mode: 'amrap',
        config: amrapConfig,
        scoreType: 'rounds_reps',
        resultTimeMs: null,
        rounds: 1,
        extraReps: 3,
        splitsMs: [1000],
      }),
    );
    expect(amrapSingular).toMatchObject({ label: '1 round + 3 reps' });
    expect(sourceToGhost(record({ id: 'c', dnf: true }))).toBeNull();
    // For Time DNF não gera fantasma (não é AMRAP).
    expect(
      ghostFromRecord(
        record({ id: 'd', mode: 'fortime', scoreType: 'rounds_reps', resultTimeMs: 45000, dnf: true, rounds: 1 }),
      ),
    ).toBeNull();
  });

  it('findBestGhost escolhe menor tempo em For Time', () => {
    const input = { mode: 'fortime' as const, benchmarkId: 'fran', workoutName: 'Fran', config: makeConfig({ mode: 'fortime', prepSeconds: 0 }) };
    const records = [
      record({ id: 'r1', resultTimeMs: 300000 }),
      record({ id: 'r2', resultTimeMs: 280000 }),
      record({ id: 'r3', resultTimeMs: 290000 }),
      // DNF não concorre.
      record({ id: 'r4', resultTimeMs: 250000, dnf: true }),
      // Estrutura diferente (alvo) não concorre.
      record({ id: 'r5', resultTimeMs: 200000, config: makeConfig({ mode: 'fortime', targetRounds: 3, prepSeconds: 0 }) }),
      // Outro benchmark não concorre.
      record({ id: 'r6', resultTimeMs: 100000, benchmarkId: 'grace', workoutName: 'Grace' }),
      // Sem tempo final não concorre.
      record({ id: 'r7', scoreType: 'rounds_reps', resultTimeMs: null }),
    ];
    expect(findBestGhost(records, input)?.id).toBe('r2');
    expect(findBestGhost([record({ id: 'r8', scoreType: 'rounds_reps', resultTimeMs: null })], input)).toBeNull();
    expect(findBestGhost([], input)).toBeNull();
  });

  it('findBestGhost escolhe mais rounds+reps em AMRAP', () => {
    const config = makeConfig({ mode: 'amrap', amrapSeconds: 600, prepSeconds: 0 });
    const input = { mode: 'amrap' as const, benchmarkId: 'cindy', workoutName: 'Cindy', config };
    const amrap = (id: string, rounds: number, extraReps: number, extra: Partial<DiaryRecord> = {}) =>
      record({ id, benchmarkId: 'cindy', workoutName: 'Cindy', mode: 'amrap', config, scoreType: 'rounds_reps', resultTimeMs: null, rounds, extraReps, ...extra });
    const records = [
      amrap('a', 10, 5),
      amrap('b', 12, 0),
      amrap('c', 12, 8, { splitsMs: [...Array(11).fill(1000), 500000] }),
      amrap('d', 12, 8, { splitsMs: [...Array(11).fill(1000), 300000] }),
      amrap('e', 20, 0, { dnf: true }),
      amrap('f', 30, 0, { config: makeConfig({ mode: 'amrap', amrapSeconds: 1200, prepSeconds: 0 }) }),
    ];
    // c e d empatam em rounds+reps; d chegou ao último round mais rápido.
    expect(findBestGhost(records, input)?.id).toBe('d');
  });

  it('mesmo WOD sem benchmark usa o nome como identidade', () => {
    const config = makeConfig({ mode: 'fortime', prepSeconds: 0 });
    const input = { mode: 'fortime' as const, benchmarkId: null, workoutName: 'Meu WOD', config };
    const mine = record({ id: 'm1', benchmarkId: null, workoutName: 'meu wod', config, resultTimeMs: 400000 });
    const other = record({ id: 'm2', benchmarkId: null, workoutName: 'Outro', config, resultTimeMs: 100000 });
    expect(findBestGhost([other, mine], input)?.id).toBe('m1');
  });
});
