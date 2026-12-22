import type { DiaryRecord, PrRecord, TimerConfig, TimerMode, WodTag } from '../types';
import { bestPrFor, LIFT_BY_ID } from '../data/lifts';
import { formatMs, formatWeight, localDateISO } from './format';
import { KG_PER_LB } from './format';

export function weekStart(date = new Date()): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = (d.getDay() + 6) % 7; // segunda = 0
  d.setDate(d.getDate() - day);
  return d;
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export interface WeekStats {
  count: number;
  totalMs: number;
  days: { date: Date; trained: boolean; count: number }[];
  totalRounds: number;
}

export function weekStats(records: DiaryRecord[], now = new Date()): WeekStats {
  const start = weekStart(now);
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const count = records.filter((r) => isSameDay(new Date(r.completedAt), date)).length;
    return { date, trained: count > 0, count };
  });
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
  const thisWeek = records.filter((r) => {
    const d = new Date(r.completedAt);
    return d >= start && d < end;
  });
  const totalMs = thisWeek.reduce((sum, r) => sum + r.elapsedMs, 0);
  const totalRounds = thisWeek.reduce((sum, r) => {
    if (r.mode === 'fortime') return sum + r.splitsMs.length;
    return sum + r.rounds;
  }, 0);
  return { count: thisWeek.length, totalMs, days, totalRounds };
}

export function overallStats(records: DiaryRecord[]): { total: number; rounds: number; totalMs: number } {
  return records.reduce(
    (acc, r) => {
      acc.total += 1;
      acc.totalMs += r.elapsedMs;
      acc.rounds += r.mode === 'fortime' ? r.splitsMs.length : r.rounds;
      return acc;
    },
    { total: 0, rounds: 0, totalMs: 0 },
  );
}

export function latestPr(prs: PrRecord[]): PrRecord | null {
  if (prs.length === 0) return null;
  return [...prs].sort((a, b) => b.createdAt - a.createdAt)[0];
}

export function bestResultForBenchmark(records: DiaryRecord[], benchmarkId: string): DiaryRecord | null {
  const list = records.filter((r) => r.benchmarkId === benchmarkId && !r.dnf);
  if (list.length === 0) return null;
  const timed = list.filter((r) => r.scoreType === 'time' && r.resultTimeMs != null);
  const rounds = list.filter((r) => r.scoreType === 'rounds_reps');
  if (timed.length > 0) {
    return timed.reduce((best, r) => ((r.resultTimeMs ?? Infinity) < (best.resultTimeMs ?? Infinity) ? r : best));
  }
  if (rounds.length > 0) {
    return rounds.reduce((best, r) => {
      if (r.rounds !== best.rounds) return r.rounds > best.rounds ? r : best;
      return r.extraReps > best.extraReps ? r : best;
    });
  }
  return null;
}

/** Resumo curto do melhor resultado de um benchmark no diário ou nos PRs (para cards da biblioteca). */
export function benchmarkBestLabel(
  benchmarkId: string,
  records: DiaryRecord[],
  prs: PrRecord[],
  unit: 'kg' | 'lb',
): string | null {
  const best = bestResultForBenchmark(records, benchmarkId);
  if (best) {
    if (best.scoreType === 'time' && best.resultTimeMs != null) return formatMs(best.resultTimeMs);
    return `${best.rounds} rounds${best.extraReps ? ` + ${best.extraReps} reps` : ''}`;
  }
  // Benchmarks de força: melhor PR entre os lifts correspondentes.
  const liftMap: Record<string, PrRecord['liftId']> = {
    'strength-snatch': 'snatch',
    'strength-clean-jerk': 'clean-jerk',
    'strength-back-squat': 'back-squat',
    'strength-deadlift': 'deadlift',
    'strength-strict-press': 'strict-press',
  };
  const liftId = liftMap[benchmarkId];
  if (!liftId) return null;
  const best1 = bestPrFor(prs, liftId, '1RM');
  if (!best1) return null;
  const value = unit === 'kg' ? best1.weightKg : best1.weightKg / KG_PER_LB;
  return formatWeight(value, unit);
}

export function prWeightDisplay(weightKg: number, unit: 'kg' | 'lb'): number {
  return unit === 'kg' ? weightKg : weightKg / KG_PER_LB;
}

export function liftName(liftId: PrRecord['liftId']): string {
  return LIFT_BY_ID[liftId]?.name ?? liftId;
}

export function modeSignature(config: TimerConfig, mode: TimerMode): string {
  return `${mode}:${config.forTimeCapSeconds}:${config.targetRounds ?? '-'}:${config.amrapSeconds}:${config.emomIntervalSeconds}:${config.emomRounds}:${config.tabataRounds}:${config.tabataWorkSeconds}:${config.tabataRestSeconds}`;
}

export function todayISO(): string {
  return localDateISO();
}

export function tagFromNotes(tags: WodTag[]): string {
  return tags.join(', ');
}
