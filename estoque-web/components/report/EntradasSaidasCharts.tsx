import { useState } from 'react';
import type { AgrupamentoResumo } from '../../api/generated';
import { useElementWidth } from '../../hooks/useElementWidth';
import {
  rotuloCompletoDoPeriodo,
  rotuloDoPeriodo,
  ticksBonitos,
} from '../../lib/report';
import type { PontoGrafico } from '../../lib/report';

/**
 * A hand-drawn SVG bar chart comparing entradas and saidas by period. No chart
 * library: the project had none, and one bar chart does not justify one.
 * Colors come from `--chart-entrada` / `--chart-saida` (see styles/index.css),
 * validated as a colorblind-safe pair; identity is never color alone — there
 * is always a legend, value labels, a tooltip and a table view.
 */

const BAR_MAX = 24; // thickest bar, in px
const BAR_GAP = 2; // surface gap between the two bars of a group
const RADIUS = 4; // rounded data end

/** A column with the top corners rounded and a square baseline. */
function barPath(x: number, y: number, width: number, height: number) {
  const r = Math.min(RADIUS, width / 2, height);
  return `M${x},${y + height} L${x},${y + r} Q${x},${y} ${x + r},${y} L${x + width - r},${y} Q${x + width},${y} ${x + width},${y + r} L${x + width},${y + height} Z`;
}

export function Legend() {
  return (
    <ul className="chart-legend" aria-label="Legenda">
      <li>
        <span
          className="chart-swatch chart-swatch--entrada"
          aria-hidden="true"
        />
        Entradas
      </li>
      <li>
        <span className="chart-swatch chart-swatch--saida" aria-hidden="true" />
        Saídas
      </li>
    </ul>
  );
}

interface TooltipState {
  /** Horizontal center of the hovered mark, in px inside the chart box. */
  x: number;
  /** Vertical position in px; omitted = top of the chart. */
  y?: number;
  title: string;
  entradas: string;
  saidas: string;
}

function Tooltip({ tip, width }: { tip: TooltipState; width: number }) {
  // Keep the box inside the chart horizontally.
  const half = 90;
  const left = Math.min(Math.max(tip.x, half), Math.max(width - half, half));
  return (
    <div className="chart-tooltip" style={{ left, top: tip.y }} role="status">
      <div className="chart-tooltip__title">{tip.title}</div>
      <div className="chart-tooltip__row">
        <span
          className="chart-swatch chart-swatch--entrada"
          aria-hidden="true"
        />
        <strong>{tip.entradas}</strong>
        <span>Entradas</span>
      </div>
      <div className="chart-tooltip__row">
        <span className="chart-swatch chart-swatch--saida" aria-hidden="true" />
        <strong>{tip.saidas}</strong>
        <span>Saídas</span>
      </div>
    </div>
  );
}

interface YAxisProps {
  ticks: number[];
  top: number;
  plotH: number;
  left: number;
  right: number;
  max: number;
  format: (value: number) => string;
}

function YAxis({ ticks, top, plotH, left, right, max, format }: YAxisProps) {
  return (
    <g>
      {ticks.map(tick => {
        const y = top + plotH - (tick / max) * plotH;
        return (
          <g key={tick}>
            <line className="chart-grid" x1={left} x2={right} y1={y} y2={y} />
            <text
              className="chart-axis"
              x={left - 8}
              y={y + 4}
              textAnchor="end"
            >
              {format(tick)}
            </text>
          </g>
        );
      })}
    </g>
  );
}

interface SerieProps {
  /** Counts are whole numbers: no 2,5 on the axis. */
  inteiro?: boolean;
  pontos: PontoGrafico[];
  agrupar: AgrupamentoResumo;
  format: (value: number) => string;
  ariaLabel: string;
}

/** Entradas vs saidas over time: a pair of columns per period. */
export function SerieChart({
  pontos,
  agrupar,
  format,
  ariaLabel,
  inteiro,
}: SerieProps) {
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [tip, setTip] = useState<TooltipState | null>(null);
  const [ativo, setAtivo] = useState<number | null>(null);

  const H = 280;
  const m = { top: 16, right: 16, bottom: 40, left: 56 };
  const plotW = Math.max(width - m.left - m.right, 1);
  const plotH = H - m.top - m.bottom;
  const maxValor = pontos.reduce(
    (acc, p) => Math.max(acc, p.entradas, p.saidas),
    0,
  );
  const ticks = ticksBonitos(maxValor, 4, inteiro);
  const max = ticks[ticks.length - 1];

  const groupW = plotW / Math.max(pontos.length, 1);
  const barW = Math.max(1, Math.min(BAR_MAX, (groupW * 0.7 - BAR_GAP) / 2));
  // Show a label only every `step` groups so they never collide.
  const step = Math.max(1, Math.ceil(54 / groupW));

  const show = (index: number, cx: number) => {
    const p = pontos[index];
    setAtivo(index);
    setTip({
      x: cx,
      title: rotuloCompletoDoPeriodo(p.periodo, agrupar),
      entradas: format(p.entradas),
      saidas: format(p.saidas),
    });
  };
  const hide = () => {
    setAtivo(null);
    setTip(null);
  };

  return (
    <div className="chart-box" ref={ref} onPointerLeave={hide}>
      <svg width={width} height={H} role="group" aria-label={ariaLabel}>
        <YAxis
          ticks={ticks}
          top={m.top}
          plotH={plotH}
          left={m.left}
          right={width - m.right}
          max={max}
          format={n => format(n)}
        />
        {pontos.map((p, i) => {
          const gx = m.left + i * groupW;
          const cx = gx + groupW / 2;
          const hE = (p.entradas / max) * plotH;
          const hS = (p.saidas / max) * plotH;
          const x0 = cx - barW - BAR_GAP / 2;
          const x1 = cx + BAR_GAP / 2;
          return (
            <g
              key={p.periodo}
              tabIndex={0}
              role="img"
              aria-label={`${rotuloCompletoDoPeriodo(p.periodo, agrupar)}: entradas ${format(p.entradas)}, saídas ${format(p.saidas)}`}
              onPointerMove={() => show(i, cx)}
              onFocus={() => show(i, cx)}
              onBlur={hide}
            >
              {/* Whole column as hit target; lifts a faint wash when hovered. */}
              <rect
                x={gx}
                y={m.top}
                width={groupW}
                height={plotH}
                className={ativo === i ? 'chart-hover' : undefined}
                fill={ativo === i ? undefined : 'transparent'}
              />
              {hE > 0 && (
                <path
                  className="chart-bar chart-bar--entrada"
                  d={barPath(x0, m.top + plotH - hE, barW, hE)}
                />
              )}
              {hS > 0 && (
                <path
                  className="chart-bar chart-bar--saida"
                  d={barPath(x1, m.top + plotH - hS, barW, hS)}
                />
              )}
              {i % step === 0 && (
                <text
                  className="chart-axis"
                  x={cx}
                  y={H - 16}
                  textAnchor="middle"
                >
                  {rotuloDoPeriodo(p.periodo, agrupar)}
                </text>
              )}
            </g>
          );
        })}
        <line
          className="chart-baseline"
          x1={m.left}
          x2={width - m.right}
          y1={m.top + plotH}
          y2={m.top + plotH}
        />
      </svg>
      {tip && <Tooltip tip={tip} width={width} />}
    </div>
  );
}
