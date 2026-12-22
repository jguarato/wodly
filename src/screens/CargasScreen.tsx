import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeftRight,
  Calculator,
  ChevronRight,
  Dumbbell,
  Percent,
  Plus,
  Trash2,
  Trophy,
} from 'lucide-react';
import type { BarType, LiftId, RepMax, Unit } from '../types';
import { LIFT_BY_ID, LIFTS, REP_MAXES, bestPrFor, percentageRows } from '../data/lifts';
import { useAppStore } from '../store/useAppStore';
import {
  KG_PER_LB,
  convertWeight,
  formatDateBR,
  formatWeight,
  localDateISO,
  roundForUnit,
} from '../lib/format';
import { BAR_WEIGHTS, barLabel, calculatePlates, describeDelta, weightLabel } from '../lib/plates';
import { PlateBarbell } from '../components/PlateBarbell';
import { ConfirmDialog, Segmented } from '../components/ui';

function parseNumber(text: string): number | null {
  const cleaned = text.trim().replace(/\s/g, '').replace(',', '.');
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function toDisplay(weightKg: number, unit: Unit): number {
  return unit === 'kg' ? weightKg : weightKg / KG_PER_LB;
}

const DEFAULT_LIFT: LiftId = 'snatch';

export function CargasScreen() {
  const { liftId: liftParam } = useParams();
  const navigate = useNavigate();
  const prs = useAppStore((s) => s.prs);
  const settings = useAppStore((s) => s.settings);
  const addPr = useAppStore((s) => s.addPr);
  const deletePr = useAppStore((s) => s.deletePr);
  const updateSettings = useAppStore((s) => s.updateSettings);

  const liftId: LiftId = liftParam && liftParam in LIFT_BY_ID ? (liftParam as LiftId) : DEFAULT_LIFT;
  const lift = LIFT_BY_ID[liftId];

  useEffect(() => {
    if (!liftParam || !(liftParam in LIFT_BY_ID)) {
      navigate(`/cargas/${DEFAULT_LIFT}`, { replace: true });
    }
  }, [liftParam, navigate]);

  const [repMax, setRepMax] = useState<RepMax>('1RM');
  const [unit, setUnit] = useState<Unit>(settings.unit);
  useEffect(() => setUnit(settings.unit), [settings.unit]);

  // Formulário de PR
  const [prWeight, setPrWeight] = useState('');
  const [prUnit, setPrUnit] = useState<Unit>(settings.unit);
  const [prDate, setPrDate] = useState(() => localDateISO());
  const [prNotes, setPrNotes] = useState('');
  const [prError, setPrError] = useState<string | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);

  // Calculadora
  const [target, setTarget] = useState('60');
  const [plateUnit, setPlateUnit] = useState<Unit>(settings.plateUnit);
  const [barType, setBarType] = useState<BarType>(settings.bar);
  const [calcUnit, setCalcUnit] = useState<Unit>(settings.unit);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  // A calculadora tem o próprio seletor kg/lb e mantém o alvo digitado; aqui sincronizamos
  // apenas o que é exibido/registrado (unidade das cargas, barra e jogo de anilhas).
  useEffect(() => {
    setPrUnit(settings.unit);
    setPlateUnit(settings.plateUnit);
    setBarType(settings.bar);
  }, [settings.unit, settings.plateUnit, settings.bar]);

  // Ao trocar de lift, fecha formulário e muda contexto, mantendo unidade.
  useEffect(() => {
    setPrWeight('');
    setPrNotes('');
    setPrError(null);
    setSavedFlash(false);
    setPrDate(localDateISO());
  }, [liftId]);

  const allLiftPrs = useMemo(
    () => prs.filter((p) => p.liftId === liftId).sort((a, b) => b.createdAt - a.createdAt),
    [prs, liftId],
  );
  const currentPr = useMemo(() => bestPrFor(prs, liftId, repMax), [prs, liftId, repMax]);

  const prDisplay = currentPr ? toDisplay(currentPr.weightKg, unit) : null;
  const rows = useMemo(() => {
    if (prDisplay == null) return [];
    return percentageRows(prDisplay, unit);
  }, [prDisplay, unit]);

  const bestByRm: Record<RepMax, number | null> = useMemo(
    () => ({
      '1RM': currentOrNull(bestPrFor(prs, liftId, '1RM'), unit),
      '3RM': currentOrNull(bestPrFor(prs, liftId, '3RM'), unit),
      '5RM': currentOrNull(bestPrFor(prs, liftId, '5RM'), unit),
    }),
    [prs, liftId, unit],
  );

  const switchDisplayUnit = (next: Unit) => {
    if (next === unit) return;
    setUnit(next);
    updateSettings({ unit: next });
    // Converte os valores já digitados para não mudar a carga por acidente.
    const prNum = parseNumber(prWeight);
    if (prNum != null) setPrWeight(String(roundForUnit(convertWeight(prNum, prUnit, next), next)));
    setPrUnit(next);
  };

  const switchCalcUnit = (next: Unit) => {
    if (next === calcUnit) return;
    const tgt = parseNumber(target);
    if (tgt != null) setTarget(String(roundForUnit(convertWeight(tgt, calcUnit, next), next)));
    setCalcUnit(next);
  };

  const handleSavePr = () => {
    const weight = parseNumber(prWeight);
    if (weight == null || weight <= 0) {
      setPrError('Informe uma carga válida, maior que zero.');
      return;
    }
    if (weight > 1000) {
      setPrError('Carga acima de 1.000 kg/lb parece um erro de digitação.');
      return;
    }
    if (!prDate) {
      setPrError('Escolha a data do PR.');
      return;
    }
    addPr({ liftId, repMax, weight, unit: prUnit, date: prDate, notes: prNotes });
    setPrError(null);
    setPrWeight('');
    setPrNotes('');
    setSavedFlash(true);
    window.setTimeout(() => setSavedFlash(false), 2600);
  };

  // Calculadora
  const calcTarget = parseNumber(target);
  const calc = useMemo(
    () =>
      calculatePlates({
        target: calcTarget ?? NaN,
        displayUnit: calcUnit,
        plateUnit,
        barType,
      }),
    [calcTarget, calcUnit, plateUnit, barType],
  );

  const loadRowIntoCalc = (value: number) => {
    const inCalc = unit === calcUnit ? value : roundForUnit(convertWeight(value, unit, calcUnit), calcUnit);
    setTarget(String(inCalc));
    document.getElementById('calculadora')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const prInCalcUnit = (): number | null => {
    if (prDisplay == null) return null;
    return unit === calcUnit ? prDisplay : roundForUnit(convertWeight(prDisplay, unit, calcUnit), calcUnit);
  };

  const usePrInCalc = () => {
    const value = prInCalcUnit();
    if (value == null) return;
    setTarget(String(value));
    document.getElementById('calculadora')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const prToDelete = deleteId ? prs.find((p) => p.id === deleteId) ?? null : null;
  const bestForLiftByRm = new Map<RepMax, string | null>(
    REP_MAXES.map((rm) => [rm, bestPrFor(prs, liftId, rm)?.id ?? null]),
  );

  return (
    <div className="page cargas-page">
      <header className="page-header">
        <span className="eyebrow">
          <span className="slash">//</span> Cargas · PRs e anilhas
        </span>
        <h1 className="page-title">
          Sua força em números. <em>E as anilhas certas.</em>
        </h1>
        <p className="page-sub">
          Registre seus PRs de 1RM, 3RM e 5RM, consulte a tabela de porcentagens e monte a barra com a calculadora de anilhas —
          tudo convertido entre kg e lb na hora.
        </p>
      </header>

      <div className="cargas-layout">
        <aside className="lift-list" aria-label="Movimentos">
          <div className="lift-list-head">
            <Dumbbell size={16} />
            <span>Movimentos</span>
          </div>
          {LIFTS.map((l) => {
            const best = currentOrNull(bestPrFor(prs, l.id, '1RM'), unit);
            const active = l.id === liftId;
            return (
              <Link key={l.id} to={`/cargas/${l.id}`} className={`lift-item ${active ? 'is-active' : ''}`}>
                <span className="lift-item-copy">
                  <strong>{l.name}</strong>
                  <small>{l.short}</small>
                </span>
                <span className="lift-item-value">
                  {best != null ? (
                    <>
                      <strong>{formatWeight(best, unit, false)}</strong>
                      <small>{unit}</small>
                    </>
                  ) : (
                    <small className="is-empty">sem PR</small>
                  )}
                </span>
                <ChevronRight size={16} className="lift-item-arrow" />
              </Link>
            );
          })}
        </aside>

        <div className="cargas-main">
          <section className="card lift-hero">
            <div className="lift-hero-copy">
              <span className="pill pill-lime">{lift.group}</span>
              <h2>{lift.name}</h2>
              <p>{lift.short} · registre diferentes repetições máximas e veja a tabela mudar na hora.</p>
              <div className="unit-switch">
                <ArrowLeftRight size={15} />
                <Segmented<Unit>
                  ariaLabel="Unidade de exibição das cargas"
                  value={unit}
                  onChange={switchDisplayUnit}
                  options={[
                    { value: 'kg', label: 'Exibir em kg' },
                    { value: 'lb', label: 'Exibir em lb' },
                  ]}
                />
              </div>
            </div>
            <div className="lift-hero-rm">
              <span className="eyebrow">Repetição máxima</span>
              <Segmented<RepMax>
                ariaLabel="Repetição máxima"
                value={repMax}
                onChange={setRepMax}
                options={REP_MAXES.map((rm) => ({
                  value: rm,
                  label: rm,
                  hint: rm === '1RM' ? 'força máxima' : rm === '3RM' ? 'potência' : 'volume',
                }))}
              />
              <div className="rm-readout">
                {bestByRm[repMax] != null ? (
                  <>
                    <strong>{formatWeight(bestByRm[repMax]!, unit, false)}</strong>
                    <span>
                      {unit} · seu melhor {repMax}
                    </span>
                  </>
                ) : (
                  <p className="rm-empty">Nenhum {repMax} registrado ainda neste movimento.</p>
                )}
              </div>
            </div>
              <section className="card pr-form-card">
                <div className="card-head">
                  <div>
                    <span className="eyebrow">Registrar PR</span>
                    <h3 className="card-title">Nova marca</h3>
                  </div>
                  <span className="pill pill-lime">{repMax}</span>
                </div>
                <div className="field-group">
                  <div className="field-label-row">
                    <label className="field-label" htmlFor="pr-weight">
                      Carga
                    </label>
                    <div className="inline-unit-toggle">
                      {(['kg', 'lb'] as Unit[]).map((u) => (
                        <button
                          key={u}
                          type="button"
                          className={`unit-pill ${prUnit === u ? 'is-active' : ''}`}
                          onClick={() => {
                            const n = parseNumber(prWeight);
                            if (n != null) setPrWeight(String(roundForUnit(convertWeight(n, prUnit, u), u)));
                            setPrUnit(u);
                          }}
                        >
                          {u}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="weight-input-wrap">
                    <input
                      id="pr-weight"
                      className="text-input weight-input"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder={prUnit === 'kg' ? 'Ex.: 102,5' : 'Ex.: 225'}
                      value={prWeight}
                      onChange={(e) => {
                        setPrWeight(e.target.value);
                        setPrError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSavePr();
                      }}
                    />
                    <span className="weight-unit-tag">{prUnit}</span>
                  </div>
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="pr-date">
                    Data
                  </label>
                  <input
                    id="pr-date"
                    className="text-input"
                    type="date"
                    value={prDate}
                    max={localDateISO()}
                    onChange={(e) => setPrDate(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="pr-notes">
                    Notas <span className="field-hint">opcional</span>
                  </label>
                  <input
                    id="pr-notes"
                    className="text-input"
                    type="text"
                    maxLength={80}
                    placeholder="Ex.: técnica limpa, PR antigo era 100"
                    value={prNotes}
                    onChange={(e) => setPrNotes(e.target.value)}
                  />
                </div>
                {prError && <p className="form-error">{prError}</p>}
                {savedFlash && <p className="form-success">PR salvo. Tabela e Fantasma de cargas atualizados.</p>}
                <button type="button" className="btn btn-primary btn-block" onClick={handleSavePr}>
                  <Plus size={18} /> Salvar PR
                </button>
                <p className="field-note">
                  A carga é guardada em kg internamente. Trocar entre {prUnit === 'kg' ? 'lb e kg' : 'kg e lb'} depois mantém o
                  valor equivalente.
                </p>
              </section>
          </section>

          <div className="cargas-two-col">
            <section className="card percent-card">
              <div className="card-head">
                <div>
                  <span className="eyebrow">
                    <Percent size={13} /> Tabela de porcentagens
                  </span>
                  <h3 className="card-title">Do aquecimento ao topo</h3>
                </div>
                {currentPr && (
                  <span className="pill pill-dark">
                    base {formatWeight(prDisplay ?? 0, unit)} · {repMax}
                  </span>
                )}
              </div>
              {currentPr ? (
                <>
                  <div className="percent-table" role="table" aria-label={`Porcentagens de ${repMax}`}>
                    <div className="percent-row percent-head" role="row">
                      <span role="columnheader">%</span>
                      <span role="columnheader">Carga</span>
                      <span role="columnheader">Arred.</span>
                      <span role="columnheader" />
                    </div>
                    {rows.map((row, i) => {
                      const isTop = row.percent === 100;
                      return (
                        <button
                          key={row.percent}
                          type="button"
                          className={`percent-row ${isTop ? 'is-top' : ''} ${i % 2 ? 'is-alt' : ''}`}
                          role="row"
                          onClick={() => loadRowIntoCalc(row.weight)}
                          title="Usar esta carga na calculadora de anilhas"
                        >
                          <span role="cell" className="percent-pct">{row.percent}%</span>
                          <span role="cell" className="percent-value">
                            {formatWeight(row.weight, unit, false)} <small>{unit}</small>
                          </span>
                          <span role="cell" className="percent-approx">
                            ≈ {formatWeight(rawPercent(prDisplay!, row.percent), unit, false)}
                          </span>
                          <span role="cell" className="percent-go">
                            <Calculator size={15} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="field-note">
                    Cargas arredondadas para o incremento mais próximo ({unit === 'kg' ? '0,5 kg' : '5 lb'}); a coluna “Arred.”
                    mostra o valor exato do percentual. Toque em uma linha para calcular as anilhas.
                  </p>
                </>
              ) : (
                <div className="inline-empty percent-empty">
                  <Trophy size={20} />
                  <p>
                    Registre um PR de <strong>{repMax}</strong> em {lift.name} ao lado para desbloquear a tabela de 50% a 105%.
                  </p>
                </div>
              )}
            </section>


          </div>

          <section className="card calc-card" id="calculadora">
            <div className="card-head">
              <div>
                <span className="eyebrow">
                  <Calculator size={13} /> Calculadora de anilhas
                </span>
                <h3 className="card-title">Monte a barra, sem conta de cabeça</h3>
              </div>
              <span className="pill pill-dark">
                {barLabel(plateUnit, barType)}
              </span>
            </div>

            <div className="calc-controls">
              <div className="field-group calc-target">
                <div className="field-label-row">
                  <label className="field-label" htmlFor="calc-target">
                    Carga alvo
                  </label>
                  <div className="inline-unit-toggle">
                    {(['kg', 'lb'] as Unit[]).map((u) => (
                      <button
                        key={u}
                        type="button"
                        className={`unit-pill ${calcUnit === u ? 'is-active' : ''}`}
                        onClick={() => switchCalcUnit(u)}
                      >
                        {u}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="calc-target-row">
                  <button
                    type="button"
                    className="step-btn"
                    aria-label="Diminuir carga alvo"
                    onClick={() => {
                      const step = calcUnit === 'kg' ? 2.5 : 5;
                      const current = calcTarget ?? BAR_WEIGHTS[plateUnit][barType];
                      setTarget(String(Math.max(0, roundForUnit(current - step, calcUnit))));
                    }}
                  >
                    −
                  </button>
                  <div className="weight-input-wrap">
                    <input
                      id="calc-target"
                      className="text-input weight-input"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder={calcUnit === 'kg' ? 'Ex.: 85' : 'Ex.: 185'}
                      value={target}
                      onChange={(e) => setTarget(e.target.value)}
                    />
                    <span className="weight-unit-tag">{calcUnit}</span>
                  </div>
                  <button
                    type="button"
                    className="step-btn"
                    aria-label="Aumentar carga alvo"
                    onClick={() => {
                      const step = calcUnit === 'kg' ? 2.5 : 5;
                      const current = calcTarget ?? BAR_WEIGHTS[plateUnit][barType];
                      setTarget(String(roundForUnit(current + step, calcUnit)));
                    }}
                  >
                    +
                  </button>
                </div>
                <div className="chip-row">
                  {calcUnit === 'kg' ? (
                    <>
                      <button type="button" className="chip" onClick={usePrInCalc} disabled={!currentPr}>
                        Usar {repMax} ({prInCalcUnit() != null ? formatWeight(prInCalcUnit()!, 'kg') : '—'})
                      </button>
                      <button type="button" className="chip" onClick={() => setTarget('60')}>
                        60 kg
                      </button>
                      <button type="button" className="chip" onClick={() => setTarget('80')}>
                        80 kg
                      </button>
                      <button type="button" className="chip" onClick={() => setTarget('100')}>
                        100 kg
                      </button>
                    </>
                  ) : (
                    <>
                      <button type="button" className="chip" onClick={usePrInCalc} disabled={!currentPr}>
                        Usar {repMax} ({prInCalcUnit() != null ? formatWeight(prInCalcUnit()!, 'lb') : '—'})
                      </button>
                      <button type="button" className="chip" onClick={() => setTarget('135')}>
                        135 lb
                      </button>
                      <button type="button" className="chip" onClick={() => setTarget('185')}>
                        185 lb
                      </button>
                      <button type="button" className="chip" onClick={() => setTarget('225')}>
                        225 lb
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="calc-options">
                <div className="field-group">
                  <span className="field-label">Barra</span>
                  <Segmented<BarType>
                    ariaLabel="Tipo de barra"
                    value={barType}
                    onChange={(v) => {
                      setBarType(v);
                      updateSettings({ bar: v });
                    }}
                    options={[
                      { value: 'male', label: 'Masculina', hint: plateUnit === 'kg' ? '20 kg / 45 lb' : '45 lb / 20 kg' },
                      { value: 'female', label: 'Feminina', hint: plateUnit === 'kg' ? '15 kg / 35 lb' : '35 lb / 15 kg' },
                    ]}
                  />
                </div>
                <div className="field-group">
                  <span className="field-label">Jogo de anilhas</span>
                  <Segmented<Unit>
                    ariaLabel="Jogo de anilhas"
                    value={plateUnit}
                    onChange={(v) => {
                      setPlateUnit(v);
                      updateSettings({ plateUnit: v });
                    }}
                    options={[
                      { value: 'kg', label: 'Anilhas kg', hint: '25 a 1,25 kg' },
                      { value: 'lb', label: 'Anilhas lb', hint: '45 a 2,5 lb' },
                    ]}
                  />
                </div>
              </div>
            </div>

            <div className={`calc-result ${calc.ok ? '' : 'is-error'}`}>
              {calc.ok ? (
                <>
                  <PlateBarbell result={calc} barType={barType} />
                  <div className="calc-summary">
                    <div className="calc-summary-main">
                      <span className="eyebrow">Total montado</span>
                      <strong>
                        {weightLabel(calc.loadedTotal)} <small>{calc.displayUnit}</small>
                      </strong>
                      <p className={calc.exact ? 'is-exact' : 'is-delta'}>
                        {calc.exact ? 'Carga exata — alvo batido.' : `Δ ${describeDelta(calc.delta, calc.displayUnit)}.`}
                      </p>
                    </div>
                    <div className="calc-summary-side">
                      <span className="eyebrow">Por lado</span>
                      <p className="calc-per-side">{calc.perSideLabel}</p>
                      <small>
                        {calc.plates.reduce((sum, line) => sum + line.count, 0)} anilhas por lado · barra de {weightLabel(calc.barWeight)}{' '}
                        {calc.plateUnit}
                      </small>
                      {calc.plateUnit !== calc.displayUnit && (
                        <small className="calc-conv-note">
                          Alvo convertido para o jogo em {calc.plateUnit}: {weightLabel(convertWeight(calc.target, calc.displayUnit, calc.plateUnit))}{' '}
                          {calc.plateUnit}.
                        </small>
                      )}
                      {!calc.exact && (
                        <button
                          type="button"
                          className="text-link text-link-left calc-round-btn"
                          onClick={() => setTarget(String(roundForUnit(convertWeight(calc.loadedTotal, calc.displayUnit, calcUnit), calcUnit)))}
                        >
                          Arredondar alvo para o total montado
                        </button>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="calc-error">
                  <Calculator size={22} />
                  <div>
                    <strong>
                      {calc.error === 'below_bar'
                        ? `A carga alvo é menor que a barra (${weightLabel(calc.barWeight)} ${calc.plateUnit}${calc.plateUnit !== calc.displayUnit ? ` ≈ ${formatWeight(convertWeight(calc.barWeight, calc.plateUnit, calc.displayUnit), calc.displayUnit)}` : ''}).`
                        : 'Digite uma carga alvo válida para montar a barra.'}
                    </strong>
                    <p>
                      {calc.error === 'below_bar'
                        ? 'Use pelo menos o peso da barra ou troque para a barra feminina / outro jogo de anilhas.'
                        : 'Aceita vírgula ou ponto decimal. Ex.: 82,5 kg ou 185 lb.'}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="plate-legend">
              {(['kg', 'lb'] as Unit[]).map((u) =>
                (u === 'kg' ? [25, 20, 15, 10, 5, 2.5, 1.25] : [45, 35, 25, 15, 10, 5, 2.5]).map((w) => (
                  <button
                    key={`${u}-${w}`}
                    type="button"
                    className={`plate-dot ${plateUnit === u ? '' : 'is-dim'}`}
                    onClick={() => {
                      setPlateUnit(u);
                      updateSettings({ plateUnit: u });
                    }}
                    title={`Usar jogo de anilhas em ${u}`}
                  >
                    <span className={`plate-swatch swatch-${u}-${String(w).replace('.', '_')}`} />
                    {weightLabel(w)} {u}
                  </button>
                )),
              )}
            </div>
          </section>

          <section className="card pr-history-card">
            <div className="card-head">
              <div>
                <span className="eyebrow">Histórico de PRs</span>
                <h3 className="card-title">
                  {lift.name} <span className="title-muted">· {allLiftPrs.length} {allLiftPrs.length === 1 ? 'marca' : 'marcas'}</span>
                </h3>
              </div>
            </div>
            {allLiftPrs.length === 0 ? (
              <div className="inline-empty">
                <Trophy size={20} />
                <p>Nenhum PR registrado neste movimento. Comece pelo 1RM, 3RM ou 5RM mais confiável que você tem hoje.</p>
              </div>
            ) : (
              <div className="pr-history-list">
                {allLiftPrs.map((pr) => {
                  const entered = pr.enteredUnit === unit ? pr.enteredWeight : convertWeight(pr.weightKg, 'kg', unit);
                  const canonical = unit === 'kg' ? pr.weightKg : pr.weightKg / KG_PER_LB;
                  return (
                    <div key={pr.id} className="pr-history-row">
                      <span className="pr-rm-badge">{pr.repMax}</span>
                      <div className="pr-history-copy">
                        <strong>
                          {formatWeight(canonical, unit)}{' '}
                          {pr.enteredUnit !== unit && (
                            <small className="pr-original">
                              (registrado como {formatWeight(entered, pr.enteredUnit)})
                            </small>
                          )}
                        </strong>
                        <small>
                          {formatDateBR(pr.date)}
                          {pr.notes ? ` · ${pr.notes}` : ''}
                        </small>
                      </div>
                      {bestForLiftByRm.get(pr.repMax) === pr.id && (
                        <span className="pr-best-pill">
                          <Trophy size={13} /> Melhor
                        </span>
                      )}
                      <button
                        type="button"
                        className="icon-btn icon-btn-sm danger"
                        aria-label={`Excluir PR de ${formatWeight(canonical, unit)} em ${pr.repMax}`}
                        onClick={() => setDeleteId(pr.id)}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
            <p className="field-note">
              A tabela e o card “Melhor PR” usam sempre a maior carga registrada para o lift e repetição selecionados.
            </p>
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={deleteId != null}
        title="Excluir este PR?"
        message={
          prToDelete ? (
            <>
              <strong>
                {formatWeight(unit === 'kg' ? prToDelete.weightKg : prToDelete.weightKg / KG_PER_LB, unit)} · {prToDelete.repMax} em{' '}
                {lift.name}
              </strong>
              <br />
              A tabela de porcentagens será recalculada com o próximo melhor PR. Essa ação não pode ser desfeita.
            </>
          ) : (
            'Essa ação não pode ser desfeita.'
          )
        }
        confirmLabel="Excluir PR"
        onCancel={() => setDeleteId(null)}
        onConfirm={() => {
          if (deleteId) deletePr(deleteId);
          setDeleteId(null);
        }}
      />
    </div>
  );
}

function currentOrNull(pr: { weightKg: number } | null, unit: Unit): number | null {
  if (!pr) return null;
  return unit === 'kg' ? pr.weightKg : pr.weightKg / KG_PER_LB;
}

function rawPercent(base: number, percent: number): number {
  return (base * percent) / 100;
}
