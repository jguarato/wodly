import type { DiaryRecord, RepMax, TimerConfig, TimerMode, TimerPreset, Unit, WodTag } from '../types';

export const KG_PER_LB = 0.45359237;

export function kgToLb(kg: number): number {
  return kg / KG_PER_LB;
}

export function lbToKg(lb: number): number {
  return lb * KG_PER_LB;
}

export function convertWeight(value: number, from: Unit, to: Unit): number {
  if (from === to) return value;
  return from === 'kg' ? kgToLb(value) : lbToKg(value);
}

/** Arredonda para a menor casa de exibição útil (0,1 kg / 1 lb). */
export function roundForUnit(value: number, unit: Unit): number {
  return unit === 'kg' ? Math.round(value * 10) / 10 : Math.round(value);
}

export function formatWeight(value: number, unit: Unit, withUnit = true): string {
  const rounded = roundForUnit(value, unit);
  const digits = unit === 'kg' && !Number.isInteger(rounded) ? 1 : 0;
  const text = rounded.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return withUnit ? `${text} ${unit}` : text;
}

/** Peso "bonito" para placas: 2,5 kg / 5 lb. */
export function formatPlate(value: number): string {
  return value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

export function formatSeconds(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/** mm:ss ou h:mm:ss para tempos longos (ex.: Murph). */
export function formatMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(Math.abs(ms) / 1000));
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Tempo curto para diferenças: 0:08, 1:02. */
export function formatDelta(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(Math.abs(ms) / 1000));
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatClockTime(epochMs: number): string {
  const d = new Date(epochMs);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (sameDay) return `Hoje, ${time}`;
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '')}, ${time}`;
}

export function formatFullDate(epochMs: number): string {
  return new Date(epochMs).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
}

export function formatWeekdayLong(date: Date): string {
  const text = date.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function localDateISO(epochMs = Date.now()): string {
  const d = new Date(epochMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatDateBR(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  if (!y || !m || !d) return dateISO;
  return new Date(y, m - 1, d).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).replace('.', '');
}

export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export const TAG_LABEL: Record<WodTag, string> = {
  RX: 'RX',
  Scaled: 'Scaled',
  Foundations: 'Foundations',
};

export const REP_MAX_LABEL: Record<RepMax, string> = {
  '1RM': '1RM',
  '3RM': '3RM',
  '5RM': '5RM',
};

export const MODE_LABEL: Record<TimerMode, string> = {
  fortime: 'For Time',
  amrap: 'AMRAP',
  emom: 'EMOM',
  tabata: 'Tabata',
};

export const CATEGORY_LABEL = {
  girls: 'The Girls',
  heroes: 'Heroes',
  open: 'Open',
  strength: 'Força',
  other: 'Outros',
} as const;

export const SCORE_LABEL = {
  time: 'Tempo',
  rounds_reps: 'Rounds + Reps',
  max_load: 'Carga Máxima',
} as const;

/** Unifica o preset do benchmark com os padrões do timer. */
export function mergeConfig(preset: TimerPreset, prepOverride?: number): TimerConfig {
  const prep = prepOverride ?? preset.prepSeconds ?? 10;
  return {
    mode: preset.mode,
    prepSeconds: Math.max(0, Math.min(60, prep)),
    forTimeCapSeconds: preset.forTimeCapSeconds ?? 720,
    targetRounds: preset.targetRounds ?? null,
    amrapSeconds: preset.amrapSeconds ?? 600,
    emomIntervalSeconds: preset.emomIntervalSeconds ?? 60,
    emomRounds: preset.emomRounds ?? 10,
    tabataRounds: preset.tabataRounds ?? 8,
    tabataWorkSeconds: preset.tabataWorkSeconds ?? 20,
    tabataRestSeconds: preset.tabataRestSeconds ?? 10,
  };
}

export function intervalLabel(seconds: number): string {
  if (seconds % 60 === 0) return `E${seconds / 60}MOM`;
  return `E${seconds}s`;
}

export function describeConfig(config: TimerConfig): string {
  switch (config.mode) {
    case 'fortime':
      return `For Time · cap ${formatMs(config.forTimeCapSeconds * 1000)}${config.targetRounds ? ` · ${config.targetRounds} rounds` : ''}`;
    case 'amrap':
      return `AMRAP ${formatMs(config.amrapSeconds * 1000)}`;
    case 'emom':
      return `EMOM ${config.emomRounds} × ${formatMs(config.emomIntervalSeconds * 1000)} (${intervalLabel(config.emomIntervalSeconds)})`;
    case 'tabata':
      return `Tabata ${config.tabataRounds} × ${config.tabataWorkSeconds}s/${config.tabataRestSeconds}s`;
  }
}

/** Texto de pontuação de um registro do diário. */
export function formatRecordScore(record: Pick<DiaryRecord, 'mode' | 'scoreType' | 'resultTimeMs' | 'rounds' | 'extraReps' | 'dnf'>): string {
  if (record.scoreType === 'time' && record.resultTimeMs != null) {
    return formatMs(record.resultTimeMs);
  }
  const base = record.mode === 'amrap'
    ? `${record.rounds} ${record.rounds === 1 ? 'round' : 'rounds'}${record.extraReps > 0 ? ` + ${record.extraReps} reps` : ''}`
    : `${record.rounds} ${record.rounds === 1 ? 'round' : 'rounds'}`;
  return record.dnf ? `${base} · DNF` : base;
}

export function modeScoreText(config: TimerConfig, splitsCount: number, extraReps = 0): string {
  if (config.mode === 'fortime') return formatMs(0);
  if (config.mode === 'amrap') {
    return `${splitsCount} ${splitsCount === 1 ? 'round' : 'rounds'}${extraReps ? ` + ${extraReps} reps` : ''}`;
  }
  if (config.mode === 'emom') return `${config.emomRounds} rounds`;
  return `${config.tabataRounds} rounds`;
}
