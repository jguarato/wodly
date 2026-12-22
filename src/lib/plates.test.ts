import { describe, expect, it } from 'vitest';
import { BAR_WEIGHTS, PLATE_SETS, barLabel, calculatePlates, describeDelta, plateColor, weightLabel } from './plates';

describe('calculadora de anilhas', () => {
  it('rejeita alvo inválido e abaixo da barra', () => {
    expect(calculatePlates({ target: 0, displayUnit: 'kg', plateUnit: 'kg', barType: 'male' })).toMatchObject({ ok: false, error: 'invalid_target' });
    expect(calculatePlates({ target: -5, displayUnit: 'kg', plateUnit: 'kg', barType: 'male' })).toMatchObject({ ok: false, error: 'invalid_target' });
    expect(calculatePlates({ target: Number.NaN, displayUnit: 'kg', plateUnit: 'kg', barType: 'male' })).toMatchObject({ ok: false, error: 'invalid_target' });
    expect(calculatePlates({ target: 19, displayUnit: 'kg', plateUnit: 'kg', barType: 'male' })).toMatchObject({ ok: false, error: 'below_bar' });
    expect(calculatePlates({ target: 14.9, displayUnit: 'kg', plateUnit: 'kg', barType: 'female' })).toMatchObject({ ok: false, error: 'below_bar' });
    expect(calculatePlates({ target: 44, displayUnit: 'lb', plateUnit: 'lb', barType: 'male' })).toMatchObject({ ok: false, error: 'below_bar' });
  });

  it('usa a barra do set: masculina 20 kg / feminina 15 kg', () => {
    expect(BAR_WEIGHTS).toEqual({ kg: { male: 20, female: 15 }, lb: { male: 45, female: 35 } });
    const barOnly = calculatePlates({ target: 20, displayUnit: 'kg', plateUnit: 'kg', barType: 'male' });
    expect(barOnly).toMatchObject({ ok: true, exact: true, plates: [], perSideWeight: 0, loadedTotal: 20, delta: 0 });
    expect(barOnly.perSideLabel).toBe('só a barra (20)');
    const female = calculatePlates({ target: 45, displayUnit: 'kg', plateUnit: 'kg', barType: 'female' });
    expect(female).toMatchObject({ ok: true, exact: true, barWeight: 15, loadedTotal: 45 });
    expect(female.plates).toEqual([{ weight: 15, count: 1, unit: 'kg' }]);
    expect(female.perSideLabel).toBe('15');
  });

  it('encontra carga exata em kg com poucas anilhas', () => {
    const r100 = calculatePlates({ target: 100, displayUnit: 'kg', plateUnit: 'kg', barType: 'male' });
    expect(r100).toMatchObject({ ok: true, exact: true, loadedTotal: 100, delta: 0, perSideWeight: 40 });
    expect(r100.plates).toEqual([
      { weight: 25, count: 1, unit: 'kg' },
      { weight: 15, count: 1, unit: 'kg' },
    ]);
    expect(r100.perSideLabel).toBe('25 + 15');

    const r60 = calculatePlates({ target: 60, displayUnit: 'kg', plateUnit: 'kg', barType: 'male' });
    expect(r60.plates).toEqual([{ weight: 20, count: 1, unit: 'kg' }]);

    const r62_5 = calculatePlates({ target: 62.5, displayUnit: 'kg', plateUnit: 'kg', barType: 'male' });
    expect(r62_5).toMatchObject({ exact: true, loadedTotal: 62.5 });
    expect(r62_5.perSideLabel).toBe('20 + 1,25');

    // Repetições de anilha e uso de todas as denominações.
    const heavy = calculatePlates({ target: 245, displayUnit: 'kg', plateUnit: 'kg', barType: 'male' });
    expect(heavy.exact).toBe(true);
    expect(heavy.loadedTotal).toBe(245);
    expect(heavy.plates.reduce((sum, p) => sum + p.count, 0)).toBe(6);
  });

  it('em empate prefere não ultrapassar o alvo', () => {
    // 27,5 kg: por lado 3,75. Opções: 5 (1 anilha, +1,25) ou 2,5+1,25 (2 anilhas, exato).
    // Já 30 kg? por lado 5 → exato. O empate real: alvo 27,6 → por lado 3,8 → 3,75 (dif 0,05) vence.
    const r = calculatePlates({ target: 27.5, displayUnit: 'kg', plateUnit: 'kg', barType: 'male' });
    expect(r.exact).toBe(true);
    expect(r.loadedTotal).toBe(27.5);
    expect(r.plates.map((p) => [p.weight, p.count])).toEqual([[2.5, 1], [1.25, 1]]);

    // Em lb: alvo 52,5 lb → por lado 3,75 lb. Uma anilha de 2,5 lb e uma de 5 lb empatam em
    // distância (1,25) e em quantidade (1); prefere não ultrapassar → 2,5 lb por lado, total 50 lb.
    const tie = calculatePlates({ target: 52.5, displayUnit: 'lb', plateUnit: 'lb', barType: 'male' });
    expect(tie.loadedTotal).toBe(50);
    expect(tie.delta).toBeCloseTo(-2.5, 5);
    expect(tie.exact).toBe(false);
    expect(tie.perSideLabel).toBe('2,5');

    // Já 57,5 lb → por lado 6,25 lb: 5 lb (1 anilha) vence 7,5 lb (2 anilhas) por usar menos anilhas.
    const fewer = calculatePlates({ target: 57.5, displayUnit: 'lb', plateUnit: 'lb', barType: 'male' });
    expect(fewer.loadedTotal).toBe(55);
    expect(fewer.perSideLabel).toBe('5');
  });

  it('arredonda para a carga montável mais próxima com diferença', () => {
    // Alvo 61 kg: por lado 20,5 → 20 (dif 0,5 abaixo) é a mais próxima; 20+? 21,25 (25+? não; 20+1,25, dif 0,75).
    const r = calculatePlates({ target: 61, displayUnit: 'kg', plateUnit: 'kg', barType: 'male' });
    expect(r.loadedTotal).toBe(60);
    expect(r.delta).toBeCloseTo(-1, 5);
    expect(r.exact).toBe(false);
    expect(r.perSideLabel).toBe('20');
    expect(describeDelta(r.delta, 'kg')).toBe('1 kg abaixo do alvo');

    // Alvo 22 kg: por lado 1 kg → menor anilha 1,25 → acima. Total 22,5 (1,25 por lado).
    const above = calculatePlates({ target: 22, displayUnit: 'kg', plateUnit: 'kg', barType: 'male' });
    expect(above.loadedTotal).toBe(22.5);
    expect(describeDelta(above.delta, 'kg')).toBe('0,5 kg acima do alvo');
  });

  it('funciona em libras', () => {
    const r135 = calculatePlates({ target: 135, displayUnit: 'lb', plateUnit: 'lb', barType: 'male' });
    expect(r135).toMatchObject({ ok: true, exact: true, loadedTotal: 135, barWeight: 45 });
    expect(r135.plates).toEqual([{ weight: 45, count: 1, unit: 'lb' }]);

    const r100 = calculatePlates({ target: 100, displayUnit: 'lb', plateUnit: 'lb', barType: 'male' });
    expect(r100).toMatchObject({ exact: true, loadedTotal: 100 });
    expect(r100.perSideLabel).toBe('25 + 2,5');

    const female = calculatePlates({ target: 95, displayUnit: 'lb', plateUnit: 'lb', barType: 'female' });
    expect(female).toMatchObject({ exact: true, loadedTotal: 95, barWeight: 35 });
    expect(female.plates).toEqual([{ weight: 25, count: 1, unit: 'lb' }, { weight: 5, count: 1, unit: 'lb' }]);
  });

  it('converte o alvo quando o set de anilhas é de outra unidade', () => {
    // Alvo 100 kg com set em lb: barra 45 lb, por lado ~87,73 lb → 87,5 lb (35+25+25+2,5).
    const lbSet = calculatePlates({ target: 100, displayUnit: 'kg', plateUnit: 'lb', barType: 'male' });
    expect(lbSet.ok).toBe(true);
    expect(lbSet.barWeight).toBe(45);
    expect(lbSet.perSideWeight).toBe(87.5);
    expect(lbSet.loadedTotal).toBeCloseTo(220 * 0.45359237, 6);
    expect(lbSet.delta).toBeCloseTo(lbSet.loadedTotal - 100, 6);
    expect(lbSet.plates.every((p) => p.unit === 'lb')).toBe(true);
    expect(lbSet.perSideLabel).toBe('45 + 35 + 5 + 2,5');

    // Alvo 225 lb com set em kg: por lado ~41,03 kg → 41,25 kg (25+15+1,25).
    const kgSet = calculatePlates({ target: 225, displayUnit: 'lb', plateUnit: 'kg', barType: 'male' });
    expect(kgSet.ok).toBe(true);
    expect(kgSet.perSideWeight).toBe(41.25);
    expect(kgSet.loadedTotal).toBeCloseTo(102.5 / 0.45359237, 4);
    expect(kgSet.delta).toBeCloseTo(kgSet.loadedTotal - 225, 4);
    expect(kgSet.plates.every((p) => p.unit === 'kg')).toBe(true);
    expect(kgSet.plates.map((p) => [p.weight, p.count])).toEqual([[25, 1], [15, 1], [1.25, 1]]);
  });

  it('rótulos e cores de anilha', () => {
    expect(PLATE_SETS.kg).toEqual([25, 20, 15, 10, 5, 2.5, 1.25]);
    expect(PLATE_SETS.lb).toEqual([45, 35, 25, 15, 10, 5, 2.5]);
    expect(plateColor('kg', 25).bg).toBe('#E23D2E');
    expect(plateColor('lb', 45).bg).toBe('#2D6CDF');
    expect(plateColor('kg', 99).bg).toBe('#3A3D36');
    expect(barLabel('kg', 'male')).toBe('Barra masculina · 20 kg');
    expect(barLabel('kg', 'female')).toBe('Barra feminina · 15 kg');
    expect(barLabel('lb', 'male')).toBe('Barra masculina · 45 lb');
    expect(barLabel('lb', 'female')).toBe('Barra feminina · 35 lb');
    expect(weightLabel(2.5)).toBe('2,5');
    expect(weightLabel(1.25)).toBe('1,25');
    expect(describeDelta(0, 'kg')).toBe('carga exata');
    expect(describeDelta(0.004, 'kg')).toBe('carga exata');
    expect(describeDelta(2.54, 'kg')).toBe('2,5 kg acima do alvo');
    expect(describeDelta(-3, 'lb')).toBe('3 lb abaixo do alvo');
  });
});
