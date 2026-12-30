import { useId } from "react";

import type { Stock } from "../lib/types";

const TOP = 21, BOTTOM = 78;

/** One blood group as a bag that is filled up to its stock. The dashed line is the minimum. */
export function BloodBag({ stock, onClick, selected }: { stock: Stock; onClick?: () => void; selected?: boolean }) {
  const id = useId();
  const full = Math.max(stock.minimum * 2, 1);
  const level = Math.min(1, stock.available / full);
  const y = BOTTOM - (BOTTOM - TOP) * level;
  const line = BOTTOM - (BOTTOM - TOP) * Math.min(1, stock.minimum / full);
  const words = { good: "Enough", low: "Low", empty: "None" }[stock.status];
  const name = stock.group.replace("-", "\u2212");
  const body = (
    <>
      <svg viewBox="0 0 64 92" aria-hidden="true">
        <defs><clipPath id={id}><path d="M14 18h36a6 6 0 0 1 6 6v36a19 19 0 0 1-19 19H27A19 19 0 0 1 8 60V24a6 6 0 0 1 6-6z" /></clipPath></defs>
        <path className="bag-hook" d="M25 12V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v4" />
        <path className="bag-shell" d="M14 18h36a6 6 0 0 1 6 6v36a19 19 0 0 1-19 19H27A19 19 0 0 1 8 60V24a6 6 0 0 1 6-6z" />
        <g clipPath={`url(#${id})`}>
          <g className="bag-blood" style={{ transform: `translateY(${y}px)` }}>
            <path className="bag-wave" d="M-64 3q8-4 16 0t16 0 16 0 16 0 16 0 16 0 16 0 16 0 16 0V80H-64z" />
          </g>
          <line className="bag-line" x1="8" x2="56" y1={line} y2={line} />
        </g>
        <path className="bag-edge" d="M14 18h36a6 6 0 0 1 6 6v36a19 19 0 0 1-19 19H27A19 19 0 0 1 8 60V24a6 6 0 0 1 6-6z" />
        <path className="bag-hook" d="M20 18v-4a2 2 0 0 1 2-2h20a2 2 0 0 1 2 2v4M32 79v9" />
        <rect className="bag-label" x="15" y="36" width="34" height="19" rx="3" />
        <text x="32" y="50" textAnchor="middle">{name}</text>
      </svg>
      <strong>{stock.available}</strong>
      <span className={`bag-word ${stock.status}`}>{words}</span>
    </>
  );
  const label = `${stock.group}: ${stock.available} bags, minimum ${stock.minimum}, ${words.toLowerCase()}`;
  return onClick
    ? <button type="button" className="blood-bag" onClick={onClick} aria-label={label} aria-pressed={selected}>{body}</button>
    : <div className="blood-bag" role="img" aria-label={label}>{body}</div>;
}

export const Rack = ({ stock, onPick }: { stock: Stock[]; onPick?: (s: Stock) => void }) => (
  <div className="rack">{stock.map((s) => <BloodBag key={s.group} stock={s} onClick={onPick && (() => onPick(s))} />)}</div>
);
