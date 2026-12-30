import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

/** Round numbers for the scale: 0, 5, 10 and not 0, 3.7, 7.4. */
function scale(highest: number, steps = 4): number[] {
  const rough = Math.max(1, highest) / steps;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(1, [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough) ?? rough);
  return Array.from({ length: Math.ceil(Math.max(1, highest) / step) + 1 }, (_, i) => i * step);
}

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const watch = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)));
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  return [ref, width] as const;
}

export interface Series { key: string; name: string; tone: "blue" | "red" | "gray" }
type Row = Record<string, string | number>;

const Legend = ({ series }: { series: Series[] }) => (
  <ul className="legend">{series.map((s) => <li key={s.key}><i className={s.tone} />{s.name}</li>)}</ul>
);

function TableView({ rows, series, label, format }: { rows: Row[]; series: Series[]; label: string; format: (text: string) => string }) {
  return (
    <details className="as-table">
      <summary>Show as a table</summary>
      <div className="scroll"><table>
        <thead><tr><th>{label}</th>{series.map((s) => <th key={s.key} className="right">{s.name}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r[label]}><td>{format(String(r[label]))}</td>{series.map((s) => <td key={s.key} className="right">{r[s.key]}</td>)}</tr>)}</tbody>
      </table></div>
    </details>
  );
}

interface ChartProps { rows: Row[]; series: Series[]; label: string; format: (text: string) => string; title: string; height?: number }

function Frame({ title, series, children, ...table }: ChartProps & { children: ReactNode }) {
  return <figure className="chart"><Legend series={series} />{children}<TableView {...table} series={series} /><figcaption className="hidden">{title}</figcaption></figure>;
}

const M = { top: 10, right: 8, bottom: 26, left: 34 };

/** Two or more lines over time, with one tooltip for the day under the pointer. */
export function Lines(props: ChartProps) {
  const { rows, series, label, format, title, height = 220 } = props;
  const [ref, width] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const ticks = scale(Math.max(...rows.flatMap((r) => series.map((s) => Number(r[s.key])))));
  const top = ticks[ticks.length - 1];
  const x = (i: number) => M.left + (i * (width - M.left - M.right)) / Math.max(1, rows.length - 1);
  const y = (n: number) => height - M.bottom - (n / top) * (height - M.top - M.bottom);
  const every = Math.ceil(rows.length / Math.max(2, Math.floor(width / 90)));
  const move = (clientX: number, box: DOMRect) => setAt(Math.max(0, Math.min(rows.length - 1, Math.round(((clientX - box.left - M.left) / (width - M.left - M.right)) * (rows.length - 1)))));
  const shown = at === null ? null : rows[at];
  return (
    <Frame {...props}>
      <div className="plot" ref={ref}>
        <svg width={width} height={height} role="img" aria-label={title} tabIndex={0}
          onPointerMove={(e) => move(e.clientX, e.currentTarget.getBoundingClientRect())} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
          onKeyDown={(e) => {
            const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
            if (step) { e.preventDefault(); setAt((i) => Math.max(0, Math.min(rows.length - 1, (i ?? rows.length) + step))); }
          }}>
          {ticks.map((t) => <g key={t}><line className="grid" x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} /><text x={M.left - 8} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
          {rows.map((r, i) => (i % every === 0 ? <text key={i} x={x(i)} y={height - 6} textAnchor={i === 0 ? "start" : "middle"}>{format(String(r[label]))}</text> : null))}
          {at !== null && <line className="cross" x1={x(at)} x2={x(at)} y1={M.top} y2={height - M.bottom} />}
          {series.map((s) => <polyline key={s.key} className={`line ${s.tone}`} points={rows.map((r, i) => `${x(i)},${y(Number(r[s.key]))}`).join(" ")} />)}
          {shown && at !== null && series.map((s) => <circle key={s.key} className={`dot ${s.tone}`} cx={x(at)} cy={y(Number(shown[s.key]))} r={4.5} />)}
        </svg>
        {shown && at !== null && (
          <div className="tip" style={{ left: Math.min(width - 150, Math.max(0, x(at) + 12)), top: 8 }}>
            <strong>{format(String(shown[label]))}</strong>{series.map((s) => <span key={s.key}><i className={s.tone} />{s.name}<b>{shown[s.key]}</b></span>)}
          </div>
        )}
      </div>
    </Frame>
  );
}

/** Groups of columns side by side. */
export function Columns(props: ChartProps) {
  const { rows, series, label, format, title, height = 240 } = props;
  const [ref, width] = useWidth();
  const [at, setAt] = useState<number | null>(null);
  const ticks = scale(Math.max(...rows.flatMap((r) => series.map((s) => Number(r[s.key])))));
  const top = ticks[ticks.length - 1];
  const y = (n: number) => height - M.bottom - (n / top) * (height - M.top - M.bottom);
  const band = (width - M.left - M.right) / rows.length;
  const bar = Math.min(24, (band * 0.72 - 2 * (series.length - 1)) / series.length);
  const shown = at === null ? null : rows[at];
  return (
    <Frame {...props}>
      <div className="plot" ref={ref}>
        <svg width={width} height={height} role="img" aria-label={title} onPointerLeave={() => setAt(null)}>
          {ticks.map((t) => <g key={t}><line className="grid" x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} /><text x={M.left - 8} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
          {rows.map((r, i) => {
            const start = M.left + band * i + (band - bar * series.length - 2 * (series.length - 1)) / 2;
            return (
              <g key={i} onPointerEnter={() => setAt(i)}>
                <rect className={`hit ${at === i ? "on" : ""}`} x={M.left + band * i} y={M.top} width={band} height={height - M.top - M.bottom} />
                {series.map((s, k) => {
                  const h = Math.max(0, height - M.bottom - y(Number(r[s.key])));
                  const c = Math.min(4, h, bar / 2);
                  return <path key={s.key} className={`fill ${s.tone}`} d={`M${start + k * (bar + 2)} ${height - M.bottom}v${-(h - c)}q0 ${-c} ${c} ${-c}h${bar - 2 * c}q${c} 0 ${c} ${c}v${h - c}z`} />;
                })}
                <text x={M.left + band * (i + 0.5)} y={height - 6} textAnchor="middle">{format(String(r[label]))}</text>
              </g>
            );
          })}
        </svg>
        {shown && at !== null && (
          <div className="tip" style={{ left: Math.min(width - 150, Math.max(0, M.left + band * (at + 0.5) - 70)), top: 0 }}>
            <strong>{format(String(shown[label]))}</strong>{series.map((s) => <span key={s.key}><i className={s.tone} />{s.name}<b>{shown[s.key]}</b></span>)}
          </div>
        )}
      </div>
    </Frame>
  );
}

/** One bar for each name, longest first. */
export function Ranks({ rows, unit }: { rows: Array<{ name: string; value: number; note?: string }>; unit: string }) {
  const highest = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="ranks">
      {rows.map((r) => (
        <li key={r.name} title={`${r.name}: ${r.value} ${unit}${r.note ? `, ${r.note}` : ""}`}>
          <span>{r.name}</span><div><i style={{ width: `${(100 * r.value) / highest}%` }} /><b>{r.value}</b></div>
        </li>
      ))}
    </ul>
  );
}
