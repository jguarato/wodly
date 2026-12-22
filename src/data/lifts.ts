import type { Benchmark, LiftId, LiftInfo, RepMax } from '../types';

export const LIFTS: LiftInfo[] = [
  { id: 'snatch', name: 'Snatch', short: 'Arranco', group: 'Olímpico' },
  { id: 'clean', name: 'Clean', short: 'Levantamento ao ombro', group: 'Olímpico' },
  { id: 'clean-jerk', name: 'Clean & Jerk', short: 'Arremesso', group: 'Olímpico' },
  { id: 'strict-press', name: 'Strict Press', short: 'Desenvolvimento estrito', group: 'Press' },
  { id: 'push-press', name: 'Push Press', short: 'Desenvolvimento com impulso', group: 'Press' },
  { id: 'push-jerk', name: 'Push Jerk', short: 'Arremesso com impulso', group: 'Press' },
  { id: 'thruster', name: 'Thruster', short: 'Agachamento + press', group: 'Press' },
  { id: 'back-squat', name: 'Back Squat', short: 'Agachamento costas', group: 'Força' },
  { id: 'front-squat', name: 'Front Squat', short: 'Agachamento frente', group: 'Força' },
  { id: 'overhead-squat', name: 'Overhead Squat', short: 'Agachamento overhead', group: 'Força' },
  { id: 'deadlift', name: 'Deadlift', short: 'Levantamento terra', group: 'Força' },
  { id: 'bench-press', name: 'Bench Press', short: 'Supino reto', group: 'Força' },
];

export const LIFT_BY_ID: Record<LiftId, LiftInfo> = LIFTS.reduce(
  (acc, lift) => {
    acc[lift.id] = lift;
    return acc;
  },
  {} as Record<LiftId, LiftInfo>,
);

export const REP_MAXES: RepMax[] = ['1RM', '3RM', '5RM'];

/** Percentuais exibidos na tabela (50% a 105%, de 5 em 5). */
export const PERCENTAGES = [50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100, 105];

/** Usado para sugestões de aquecimento e séries: arredonda para o incremento mais próximo. */
export function roundToPlate(value: number, unit: 'kg' | 'lb'): number {
  const step = unit === 'kg' ? 0.5 : 5;
  return Math.round(value / step) * step;
}

export function percentageRows(rmWeight: number, unit: 'kg' | 'lb'): { percent: number; weight: number }[] {
  return PERCENTAGES.map((percent) => ({
    percent,
    weight: roundToPlate((rmWeight * percent) / 100, unit),
  }));
}

export function bestPrFor<T extends { liftId: LiftId; repMax: RepMax; weightKg: number }>(
  prs: T[],
  liftId: LiftId,
  repMax?: RepMax,
): T | null {
  const filtered = prs.filter((pr) => pr.liftId === liftId && (repMax ? pr.repMax === repMax : true));
  if (filtered.length === 0) return null;
  return filtered.reduce((best, pr) => (pr.weightKg > best.weightKg ? pr : best));
}

export function defaultBenchmarkForCategory(benchmarks: Benchmark[], category: string) {
  return benchmarks.find((b) => b.category === category) ?? benchmarks[0];
}
