import { describe, expect, it } from 'vitest';
import type { DiaryRecord, PrRecord, TimerConfig } from '../types';
import { PERCENTAGES, bestPrFor, percentageRows, roundToPlate } from '../data/lifts';
import {
  benchmarkBestLabel,
  bestResultForBenchmark,
  latestPr,
  liftName,
  modeSignature,
  overallStats,
  prWeightDisplay,
  weekStats,
} from './stats';

const config = (mode: DiaryRecord['mode'], extra: Partial<TimerConfig> = {}): TimerConfig => ({
  mode,
  prepSeconds: 10,
  forTimeCapSeconds: 720,
  targetRounds: null,
  amrapSeconds: 600,
  emomIntervalSeconds: 60,
  emomRounds: 10,
  tabataRounds: 8,
  tabataWorkSeconds: 20,
  tabataRestSeconds: 10,
  ...extra,
});

function rec(partial: Partial<DiaryRecord> & Pick<DiaryRecord, 'id'>): DiaryRecord {
  return {
    completedAt: 0,
    benchmarkId: null,
    workoutName: 'Treino',
    mode: 'fortime',
    config: config('fortime'),
    tag: 'RX',
    notes: '',
    elapsedMs: 60000,
    scoreType: 'time',
    resultTimeMs: 60000,
    rounds: 0,
    extraReps: 0,
    splitsMs: [],
    ghost: null,
    dnf: false,
    ...partial,
  };
}

describe('lifts e tabela de percentuais', () => {
  it('roundToPlate arredonda para 0,5 kg ou 5 lb', () => {
    expect(roundToPlate(46.24, 'kg')).toBe(46);
    expect(roundToPlate(46.25, 'kg')).toBe(46.5);
    expect(roundToPlate(46.74, 'kg')).toBe(46.5);
    expect(roundToPlate(46.76, 'kg')).toBe(47);
    expect(roundToPlate(112.4, 'lb')).toBe(110);
    expect(roundToPlate(112.6, 'lb')).toBe(115);
    expect(roundToPlate(0, 'kg')).toBe(0);
  });

  it('percentageRows gera 50%–105% de 5 em 5 arredondado', () => {
    expect(PERCENTAGES).toEqual([50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100, 105]);
    const rows = percentageRows(100, 'kg');
    expect(rows).toHaveLength(12);
    expect(rows.map((r) => r.percent)).toEqual(PERCENTAGES);
    expect(rows.map((r) => r.weight)).toEqual([50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100, 105]);

    const lbRows = percentageRows(225, 'lb');
    expect(lbRows[0]).toEqual({ percent: 50, weight: 115 });
    expect(lbRows[4]).toEqual({ percent: 70, weight: 160 });
    expect(lbRows[9]).toEqual({ percent: 95, weight: 215 });
    expect(lbRows[10]).toEqual({ percent: 100, weight: 225 });
    expect(lbRows[11]).toEqual({ percent: 105, weight: 235 });

    // Com RM fracionado em kg, arredonda cada linha para o meio quilo mais próximo.
    const rows925 = percentageRows(92.5, 'kg');
    expect(rows925.every((r) => Math.abs(r.weight * 2 - Math.round(r.weight * 2)) < 1e-9)).toBe(true);
    expect(rows925.find((r) => r.percent === 100)?.weight).toBe(92.5);
  });

  it('bestPrFor retorna o PR mais pesado preservando o id', () => {
    const prs = [
      { id: 'p1', liftId: 'snatch' as const, repMax: '1RM' as const, weightKg: 70 },
      { id: 'p2', liftId: 'snatch' as const, repMax: '1RM' as const, weightKg: 80 },
      { id: 'p3', liftId: 'snatch' as const, repMax: '3RM' as const, weightKg: 90 },
      { id: 'p4', liftId: 'deadlift' as const, repMax: '1RM' as const, weightKg: 200 },
    ];
    expect(bestPrFor(prs, 'snatch', '1RM')?.id).toBe('p2');
    expect(bestPrFor(prs, 'snatch', '3RM')?.id).toBe('p3');
    expect(bestPrFor(prs, 'snatch')).toEqual({ id: 'p3', liftId: 'snatch', repMax: '3RM', weightKg: 90 });
    expect(bestPrFor(prs, 'back-squat', '1RM')).toBeNull();
    expect(bestPrFor([], 'snatch')).toBeNull();
  });
});

describe('estatísticas do diário', () => {
  const now = new Date(2026, 11, 19, 12, 0); // sábado 19/12/2026
  const records: DiaryRecord[] = [
    rec({ id: 'a', completedAt: new Date(2026, 11, 14, 19, 0).getTime(), elapsedMs: 600000, scoreType: 'rounds_reps', resultTimeMs: null, mode: 'amrap', rounds: 5 }), // seg
    rec({ id: 'b', completedAt: new Date(2026, 11, 16, 8, 0).getTime(), elapsedMs: 300000, rounds: 3, splitsMs: [100000, 200000, 300000] }), // qua
    rec({ id: 'c', completedAt: new Date(2026, 11, 19, 9, 0).getTime(), elapsedMs: 1200000, rounds: 4, extraReps: 6, scoreType: 'rounds_reps', resultTimeMs: null, mode: 'amrap' }), // sáb
    rec({ id: 'd', completedAt: new Date(2026, 11, 21, 9, 0).getTime(), elapsedMs: 100000 }), // segunda seguinte (fora da semana)
    rec({ id: 'old', completedAt: new Date(2026, 11, 13, 23, 59).getTime(), elapsedMs: 99999 }), // domingo anterior (fora)
  ];

  it('weekStats considera segunda a domingo', () => {
    const stats = weekStats(records, now);
    expect(stats.count).toBe(3);
    expect(stats.totalMs).toBe(600000 + 300000 + 1200000);
    // Rounds: AMRAP usa rounds (5 + 4); For Time usa splits (3). Total 12.
    expect(stats.totalRounds).toBe(12);
    expect(stats.days.map((d) => d.trained)).toEqual([true, false, true, false, false, true, false]);
    expect(stats.days.map((d) => d.count)).toEqual([1, 0, 1, 0, 0, 1, 0]);
    expect(stats.days[0].date.getDay()).toBe(1);
  });

  it('overallStats soma todos os registros', () => {
    expect(overallStats(records)).toEqual({ total: 5, rounds: 3 + 5 + 4 + 0 + 0, totalMs: 600000 + 300000 + 1200000 + 100000 + 99999 });
    expect(overallStats([])).toEqual({ total: 0, rounds: 0, totalMs: 0 });
  });

  it('latestPr retorna o PR mais recente', () => {
    const prs: PrRecord[] = [
      { id: 'p1', liftId: 'snatch', repMax: '1RM', weightKg: 80, enteredWeight: 80, enteredUnit: 'kg', date: '2026-01-01', notes: '', createdAt: 100 },
      { id: 'p2', liftId: 'deadlift', repMax: '1RM', weightKg: 180, enteredWeight: 180, enteredUnit: 'kg', date: '2026-02-01', notes: '', createdAt: 300 },
      { id: 'p3', liftId: 'snatch', repMax: '3RM', weightKg: 70, enteredWeight: 70, enteredUnit: 'kg', date: '2026-03-01', notes: '', createdAt: 200 },
    ];
    expect(latestPr(prs)?.id).toBe('p2');
    expect(latestPr([])).toBeNull();
  });

  it('bestResultForBenchmark prioriza tempo e depois rounds+reps', () => {
    const list = [
      rec({ id: 't1', benchmarkId: 'fran', resultTimeMs: 400000, splitsMs: [1, 2, 3], elapsedMs: 400000 }),
      rec({ id: 't2', benchmarkId: 'fran', resultTimeMs: 380000, splitsMs: [1, 2, 3], elapsedMs: 380000 }),
      rec({ id: 't3', benchmarkId: 'fran', resultTimeMs: 100000, dnf: true }),
      rec({ id: 'other', benchmarkId: 'grace', resultTimeMs: 100000 }),
    ];
    expect(bestResultForBenchmark(list, 'fran')?.id).toBe('t2');
    expect(bestResultForBenchmark(list, 'grace')?.id).toBe('other');
    expect(bestResultForBenchmark(list, 'nope')).toBeNull();

    const amraps = [
      rec({ id: 'a1', benchmarkId: 'cindy', mode: 'amrap', scoreType: 'rounds_reps', resultTimeMs: null, rounds: 10, extraReps: 5 }),
      rec({ id: 'a2', benchmarkId: 'cindy', mode: 'amrap', scoreType: 'rounds_reps', resultTimeMs: null, rounds: 11, extraReps: 0 }),
      rec({ id: 'a3', benchmarkId: 'cindy', mode: 'amrap', scoreType: 'rounds_reps', resultTimeMs: null, rounds: 11, extraReps: 3 }),
    ];
    expect(bestResultForBenchmark(amraps, 'cindy')?.id).toBe('a3');
    expect(bestResultForBenchmark(amraps.filter((r) => r.id !== 'a3'), 'cindy')?.id).toBe('a2');
    expect(bestResultForBenchmark([rec({ id: 'x', benchmarkId: 'x', dnf: true })], 'x')).toBeNull();
  });

  it('benchmarkBestLabel usa diário ou PR de força', () => {
    const prs: PrRecord[] = [
      { id: 'p1', liftId: 'snatch', repMax: '1RM', weightKg: 102.05828325, enteredWeight: 225, enteredUnit: 'lb', date: '2026-01-01', notes: '', createdAt: 100 },
      { id: 'p2', liftId: 'snatch', repMax: '3RM', weightKg: 120, enteredWeight: 120, enteredUnit: 'kg', date: '2026-02-01', notes: '', createdAt: 200 },
    ];
    expect(benchmarkBestLabel('strength-snatch', [], prs, 'kg')).toBe('102,1 kg');
    expect(benchmarkBestLabel('strength-snatch', [], prs, 'lb')).toBe('225 lb');
    expect(benchmarkBestLabel('strength-clean-jerk', [], prs, 'kg')).toBeNull();
    expect(benchmarkBestLabel('nao-existe', [], prs, 'kg')).toBeNull();

    const records = [rec({ id: 'r', benchmarkId: 'strength-deadlift', resultTimeMs: 123000 })];
    expect(benchmarkBestLabel('strength-deadlift', records, prs, 'kg')).toBe('02:03');
    const amrap = [rec({ id: 'a', benchmarkId: 'cindy', mode: 'amrap', scoreType: 'rounds_reps', resultTimeMs: null, rounds: 12, extraReps: 8 })];
    expect(benchmarkBestLabel('cindy', amrap, [], 'kg')).toBe('12 rounds + 8 reps');
  });

  it('prWeightDisplay, liftName e modeSignature', () => {
    expect(prWeightDisplay(100, 'kg')).toBe(100);
    expect(prWeightDisplay(100, 'lb')).toBeCloseTo(220.462262, 5);
    expect(liftName('clean-jerk')).toBe('Clean & Jerk');
    expect(liftName('thruster')).toBe('Thruster');
    expect(modeSignature(config('amrap', { amrapSeconds: 600 }), 'amrap')).not.toBe(
      modeSignature(config('amrap', { amrapSeconds: 300 }), 'amrap'),
    );
    expect(modeSignature(config('fortime'), 'fortime')).toBe(
      modeSignature(config('fortime'), 'fortime'),
    );
  });
});
