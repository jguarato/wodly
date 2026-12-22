import { describe, expect, it } from 'vitest';
import {
  CATEGORY_LABEL,
  MODE_LABEL,
  convertWeight,
  describeConfig,
  formatDateBR,
  formatDelta,
  formatMs,
  formatPlate,
  formatRecordScore,
  formatSeconds,
  formatWeight,
  intervalLabel,
  kgToLb,
  lbToKg,
  localDateISO,
  mergeConfig,
  modeScoreText,
  normalizeText,
  roundForUnit,
  TAG_LABEL,
} from './format';
import { makeConfig } from './timerEngine';

describe('conversão kg ↔ lb', () => {
  it('converte nos dois sentidos', () => {
    expect(kgToLb(100)).toBeCloseTo(220.462262, 5);
    expect(lbToKg(225)).toBeCloseTo(102.058283, 5);
    expect(convertWeight(100, 'kg', 'kg')).toBe(100);
    expect(convertWeight(50, 'lb', 'lb')).toBe(50);
    expect(convertWeight(50, 'kg', 'lb')).toBeCloseTo(kgToLb(50), 10);
    expect(convertWeight(50, 'lb', 'kg')).toBeCloseTo(lbToKg(50), 10);
    expect(convertWeight(convertWeight(82.5, 'kg', 'lb'), 'lb', 'kg')).toBeCloseTo(82.5, 10);
  });

  it('arredonda e formata pesos', () => {
    expect(roundForUnit(62.54, 'kg')).toBe(62.5);
    expect(roundForUnit(62.55, 'kg')).toBe(62.6);
    expect(roundForUnit(135.4, 'lb')).toBe(135);
    expect(roundForUnit(135.5, 'lb')).toBe(136);
    expect(formatWeight(62.5, 'kg')).toBe('62,5 kg');
    expect(formatWeight(62.54, 'kg')).toBe('62,5 kg');
    expect(formatWeight(60, 'kg')).toBe('60 kg');
    expect(formatWeight(135.4, 'lb')).toBe('135 lb');
    expect(formatWeight(62.5, 'kg', false)).toBe('62,5');
    expect(formatPlate(2.5)).toBe('2,5');
    expect(formatPlate(1.25)).toBe('1,25');
  });
});

describe('tempo', () => {
  it('formata mm:ss e h:mm:ss', () => {
    expect(formatMs(0)).toBe('00:00');
    expect(formatMs(999)).toBe('00:00');
    expect(formatMs(1000)).toBe('00:01');
    expect(formatMs(59000)).toBe('00:59');
    expect(formatMs(60000)).toBe('01:00');
    expect(formatMs(3599000)).toBe('59:59');
    expect(formatMs(3600000)).toBe('1:00:00');
    expect(formatMs(3661000)).toBe('1:01:01');
    expect(formatMs(-5000)).toBe('00:05');
    expect(formatSeconds(0)).toBe('00:00');
    expect(formatSeconds(75)).toBe('01:15');
    expect(formatSeconds(3600)).toBe('60:00');
  });

  it('formata deltas curtos e intervalos', () => {
    expect(formatDelta(0)).toBe('0:00');
    expect(formatDelta(8000)).toBe('0:08');
    expect(formatDelta(-62000)).toBe('1:02');
    expect(formatDelta(3600000)).toBe('60:00');
    expect(intervalLabel(60)).toBe('E1MOM');
    expect(intervalLabel(120)).toBe('E2MOM');
    expect(intervalLabel(90)).toBe('E90s');
    expect(intervalLabel(45)).toBe('E45s');
  });
});

describe('datas e texto', () => {
  it('localDateISO usa a data local', () => {
    const d = new Date(2026, 0, 5, 23, 59);
    expect(localDateISO(d.getTime())).toBe('2026-01-05');
    const d2 = new Date(2026, 11, 31, 0, 1);
    expect(localDateISO(d2.getTime())).toBe('2026-12-31');
  });

  it('formatDateBR e normalizeText', () => {
    expect(formatDateBR('2026-01-05')).toMatch(/05.*jan.*2026/i);
    expect(formatDateBR('invalido')).toBe('invalido');
    expect(normalizeText('  Aquecimento Olímpico Ç ')).toBe('aquecimento olimpico c');
  });

  it('rótulos', () => {
    expect(TAG_LABEL).toEqual({ RX: 'RX', Scaled: 'Scaled', Foundations: 'Foundations' });
    expect(MODE_LABEL.fortime).toBe('For Time');
    expect(MODE_LABEL.amrap).toBe('AMRAP');
    expect(MODE_LABEL.emom).toBe('EMOM');
    expect(MODE_LABEL.tabata).toBe('Tabata');
    expect(CATEGORY_LABEL.strength).toBe('Força');
  });
});

describe('configuração e pontuação', () => {
  it('mergeConfig aplica padrões e limites', () => {
    const c = mergeConfig({ mode: 'amrap', amrapSeconds: 300 });
    expect(c).toMatchObject({
      mode: 'amrap',
      prepSeconds: 10,
      amrapSeconds: 300,
      forTimeCapSeconds: 720,
      targetRounds: null,
      emomIntervalSeconds: 60,
      emomRounds: 10,
      tabataRounds: 8,
      tabataWorkSeconds: 20,
      tabataRestSeconds: 10,
    });
    expect(mergeConfig({ mode: 'fortime', prepSeconds: 99 }).prepSeconds).toBe(60);
    expect(mergeConfig({ mode: 'fortime', prepSeconds: -3 }).prepSeconds).toBe(0);
    expect(mergeConfig({ mode: 'fortime', prepSeconds: 25 }, 5).prepSeconds).toBe(5);
  });

  it('describeConfig descreve cada modo', () => {
    expect(describeConfig(makeConfig({ mode: 'fortime', forTimeCapSeconds: 720 }))).toBe('For Time · cap 12:00');
    expect(describeConfig(makeConfig({ mode: 'fortime', forTimeCapSeconds: 720, targetRounds: 3 }))).toBe('For Time · cap 12:00 · 3 rounds');
    expect(describeConfig(makeConfig({ mode: 'amrap', amrapSeconds: 600 }))).toBe('AMRAP 10:00');
    expect(describeConfig(makeConfig({ mode: 'emom', emomIntervalSeconds: 90, emomRounds: 5 }))).toBe('EMOM 5 × 01:30 (E90s)');
    expect(describeConfig(makeConfig({ mode: 'tabata', tabataRounds: 8, tabataWorkSeconds: 20, tabataRestSeconds: 10 }))).toBe('Tabata 8 × 20s/10s');
  });

  it('formatRecordScore e modeScoreText', () => {
    const base = { mode: 'fortime' as const, scoreType: 'time' as const, resultTimeMs: 300000, rounds: 0, extraReps: 0, dnf: false };
    expect(formatRecordScore(base)).toBe('05:00');
    expect(formatRecordScore({ ...base, mode: 'amrap', scoreType: 'rounds_reps', resultTimeMs: null, rounds: 1 })).toBe('1 round');
    expect(formatRecordScore({ ...base, mode: 'amrap', scoreType: 'rounds_reps', resultTimeMs: null, rounds: 5, extraReps: 12 })).toBe('5 rounds + 12 reps');
    expect(formatRecordScore({ ...base, scoreType: 'rounds_reps', resultTimeMs: null, rounds: 2, dnf: true })).toBe('2 rounds · DNF');
    expect(formatRecordScore({ ...base, mode: 'emom', scoreType: 'rounds_reps', resultTimeMs: null, rounds: 1 })).toBe('1 round');
    expect(modeScoreText(makeConfig({ mode: 'fortime' }), 3)).toBe('00:00');
    expect(modeScoreText(makeConfig({ mode: 'amrap' }), 1, 0)).toBe('1 round');
    expect(modeScoreText(makeConfig({ mode: 'amrap' }), 4, 12)).toBe('4 rounds + 12 reps');
    expect(modeScoreText(makeConfig({ mode: 'emom', emomRounds: 10 }), 0)).toBe('10 rounds');
    expect(modeScoreText(makeConfig({ mode: 'tabata', tabataRounds: 8 }), 0)).toBe('8 rounds');
  });
});
