import type { PlateLine, PlateResult } from '../lib/plates';
import { plateColor, weightLabel } from '../lib/plates';
import type { BarType, Unit } from '../types';

function plateHeight(weight: number, maxWeight: number): number {
  const ratio = Math.max(0.3, Math.min(1, weight / Math.max(maxWeight, 1)));
  return Math.round(54 + ratio * 70);
}

function PlateStack({ plates, unit }: { plates: PlateLine[]; unit: Unit }) {
  const maxWeight = Math.max(1, ...plates.map((p) => p.weight));
  const expanded: number[] = [];
  for (const line of plates) {
    for (let i = 0; i < line.count; i++) expanded.push(line.weight);
  }
  if (expanded.length === 0) {
    return <span className="bb-empty">sem anilhas</span>;
  }
  return (
    <div className="bb-stack">
      {expanded.map((weight, index) => {
        const color = plateColor(unit, weight);
        const height = plateHeight(weight, maxWeight);
        return (
          <span
            key={`${weight}-${index}`}
            className="bb-plate"
            style={{ height, background: color.bg, color: color.fg, borderColor: color.edge }}
            title={`${weightLabel(weight)} ${unit}`}
          >
            <span>{weightLabel(weight)}</span>
          </span>
        );
      })}
    </div>
  );
}

/** Barra olímpica com as anilhas por lado, proporcionais e nas cores de competição. */
export function PlateBarbell({
  result,
  barType,
}: {
  result: PlateResult;
  barType: BarType;
}) {
  const unit = result.plateUnit;
  const hasPlates = result.plates.length > 0;
  return (
    <div className="barbell" role="img" aria-label={`Barra ${barType === 'male' ? 'masculina' : 'feminina'} com ${result.perSideLabel} por lado`}>
      <div className="bb-row">
        <div className={`bb-side bb-side-left ${hasPlates ? '' : 'is-empty'}`}>
          <PlateStack plates={result.plates} unit={unit} />
        </div>
        <div className="bb-shaft">
          <span className="bb-collar" aria-hidden="true" />
          <span className="bb-bar-label">{result.barWeight} {unit} barra</span>
          <span className="bb-collar" aria-hidden="true" />
        </div>
        <div className={`bb-side bb-side-right ${hasPlates ? '' : 'is-empty'}`}>
          <PlateStack plates={result.plates} unit={unit} />
        </div>
      </div>
      <div className="bb-legend">
        <span>{result.plates.length ? result.perSideLabel + ' por lado' : 'Só a barra'}</span>
        <strong>
          {weightLabel(result.loadedTotal)} {result.displayUnit} no total
        </strong>
      </div>
    </div>
  );
}
