import type { BarType, Unit } from '../types';

export const PLATE_SETS: Record<Unit, number[]> = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  lb: [45, 35, 25, 15, 10, 5, 2.5],
};

export const BAR_WEIGHTS: Record<Unit, Record<BarType, number>> = {
  kg: { male: 20, female: 15 },
  lb: { male: 45, female: 35 },
};

/** Cores no estilo de anilhas de competição. */
export const PLATE_COLORS: Record<string, { bg: string; fg: string; edge: string }> = {
  'kg:25': { bg: '#E23D2E', fg: '#FFF7EE', edge: '#A9261B' },
  'kg:20': { bg: '#2D6CDF', fg: '#F4F8FF', edge: '#1B4699' },
  'kg:15': { bg: '#F2C230', fg: '#1B1607', edge: '#B88F14' },
  'kg:10': { bg: '#2E9B5B', fg: '#F2FFF7', edge: '#1C6B3C' },
  'kg:5': { bg: '#ECEAE0', fg: '#171912', edge: '#B9B6A8' },
  'kg:2.5': { bg: '#2B2D28', fg: '#F2F0E8', edge: '#0F100D' },
  'kg:1.25': { bg: '#B8BDC4', fg: '#15171A', edge: '#7F858D' },
  'lb:45': { bg: '#2D6CDF', fg: '#F4F8FF', edge: '#1B4699' },
  'lb:35': { bg: '#F2C230', fg: '#1B1607', edge: '#B88F14' },
  'lb:25': { bg: '#2E9B5B', fg: '#F2FFF7', edge: '#1C6B3C' },
  'lb:15': { bg: '#ECEAE0', fg: '#171912', edge: '#B9B6A8' },
  'lb:10': { bg: '#E23D2E', fg: '#FFF7EE', edge: '#A9261B' },
  'lb:5': { bg: '#2B2D28', fg: '#F2F0E8', edge: '#0F100D' },
  'lb:2.5': { bg: '#B8BDC4', fg: '#15171A', edge: '#7F858D' },
};

export function plateColor(plateUnit: Unit, weight: number): { bg: string; fg: string; edge: string } {
  return PLATE_COLORS[`${plateUnit}:${weight}`] ?? { bg: '#3A3D36', fg: '#F4F2EA', edge: '#20221D' };
}

export interface PlateLine {
  weight: number;
  count: number;
  unit: Unit;
}

export interface PlateResult {
  ok: boolean;
  error?: 'invalid_target' | 'below_bar';
  target: number;
  displayUnit: Unit;
  plateUnit: Unit;
  barType: BarType;
  barWeight: number;
  plates: PlateLine[];
  perSideWeight: number;
  loadedTotal: number;
  /** Diferença (montado - alvo) na unidade de exibição. */
  delta: number;
  exact: boolean;
  /** Texto curto: "25 + 15 + 2,5 kg" por lado. */
  perSideLabel: string;
}

function dpClosest(perSideCenti: number, coinSet: number[]): { amount: number; counts: Map<number, number> } {
  const smallest = Math.min(...coinSet);
  const largest = Math.max(...coinSet);
  const maxTarget = Math.max(0, perSideCenti) + largest;
  const maxAmount = Math.max(maxTarget, largest) + smallest; // margem para arredondamento
  const INF = Number.POSITIVE_INFINITY;
  const dp = new Array<number>(maxAmount + 1).fill(INF);
  const choice = new Array<number>(maxAmount + 1).fill(-1);
  dp[0] = 0;
  // Programação dinâmica: moedas ilimitadas, minimiza quantidade de anilhas.
  for (let amount = 1; amount <= maxAmount; amount++) {
    for (let c = 0; c < coinSet.length; c++) {
      const coin = coinSet[c];
      if (amount >= coin && dp[amount - coin] !== INF && dp[amount - coin] + 1 < dp[amount]) {
        dp[amount] = dp[amount - coin] + 1;
        choice[amount] = coin;
      }
    }
  }

  let bestAmount = 0;
  let bestDiff = Math.abs(perSideCenti);
  for (let amount = 1; amount <= maxAmount; amount++) {
    if (dp[amount] === INF) continue;
    const diff = Math.abs(amount - perSideCenti);
    if (
      diff < bestDiff ||
      // Empate: prefere não ultrapassar o alvo; depois, menos anilhas.
      (diff === bestDiff && amount < bestAmount) ||
      (diff === bestDiff && amount === bestAmount && dp[amount] < dp[bestAmount])
    ) {
      bestDiff = diff;
      bestAmount = amount;
    }
  }

  const counts = new Map<number, number>();
  let cursor = bestAmount;
  while (cursor > 0) {
    const coin = choice[cursor];
    if (coin < 0) break;
    counts.set(coin, (counts.get(coin) ?? 0) + 1);
    cursor -= coin;
  }
  return { amount: bestAmount, counts };
}

/**
 * Calculadora de anilhas.
 * - `target` está na unidade de exibição (kg ou lb).
 * - Se `plateUnit` for diferente, converte o alvo e usa a barra e as anilhas do set escolhido.
 * - Sempre tenta o total mais próximo possível (prioriza não passar do alvo no empate).
 */
export function calculatePlates(params: {
  target: number;
  displayUnit: Unit;
  plateUnit: Unit;
  barType: BarType;
}): PlateResult {
  const { target, displayUnit, plateUnit, barType } = params;
  const barWeight = BAR_WEIGHTS[plateUnit][barType];
  const base: PlateResult = {
    ok: false,
    target,
    displayUnit,
    plateUnit,
    barType,
    barWeight,
    plates: [],
    perSideWeight: 0,
    loadedTotal: 0,
    delta: 0,
    exact: false,
    perSideLabel: '',
  };
  if (!Number.isFinite(target) || target <= 0) return { ...base, error: 'invalid_target' };

  // Converte o alvo para a unidade do set de anilhas.
  const targetInSet = displayUnit === plateUnit ? target : convertToUnit(target, displayUnit, plateUnit);
  if (targetInSet < barWeight - 1e-9) return { ...base, error: 'below_bar' };

  const perSideSet = (targetInSet - barWeight) / 2;
  const perSideCenti = Math.round(perSideSet * 100);
  const coinSet = PLATE_SETS[plateUnit].map((w) => Math.round(w * 100));
  const { amount, counts } = dpClosest(perSideCenti, coinSet);

  const plates: PlateLine[] = PLATE_SETS[plateUnit]
    .map((weight) => ({ weight, count: counts.get(Math.round(weight * 100)) ?? 0, unit: plateUnit }))
    .filter((line) => line.count > 0);

  const perSideWeight = amount / 100;
  const loadedSet = barWeight + perSideWeight * 2;
  const loadedTotal = plateUnit === displayUnit ? loadedSet : convertToUnit(loadedSet, plateUnit, displayUnit);
  const delta = loadedTotal - target;
  const perSideLabel = plates.length > 0
    ? plates
        .map((p) => (p.count > 1 ? `${p.count}× ${weightLabel(p.weight)}` : weightLabel(p.weight)))
        .join(' + ')
    : `só a barra (${weightLabel(barWeight)})`;

  return {
    ...base,
    ok: true,
    plates,
    perSideWeight,
    loadedTotal,
    delta,
    exact: Math.abs(delta) < 0.005,
    perSideLabel,
  };
}

function convertToUnit(value: number, from: Unit, to: Unit): number {
  if (from === to) return value;
  return from === 'kg' ? value / 0.45359237 : value * 0.45359237;
}

export function weightLabel(value: number): string {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

/** Texto amigável da barra para a UI. */
export function barLabel(plateUnit: Unit, barType: BarType): string {
  if (plateUnit === 'kg') return barType === 'male' ? 'Barra masculina · 20 kg' : 'Barra feminina · 15 kg';
  return barType === 'male' ? 'Barra masculina · 45 lb' : 'Barra feminina · 35 lb';
}

export function describeDelta(delta: number, unit: Unit): string {
  if (Math.abs(delta) < 0.005) return 'carga exata';
  const rounded = unit === 'kg' ? Math.round(Math.abs(delta) * 10) / 10 : Math.round(Math.abs(delta));
  if (rounded === 0) return 'carga exata';
  const text = rounded.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
  return delta > 0 ? `${text} ${unit} acima do alvo` : `${text} ${unit} abaixo do alvo`;
}
