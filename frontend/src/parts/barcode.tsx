import { bars } from "../lib/code39";

export function Barcode({ text, height = 44 }: { text: string; height?: number }) {
  const code = bars(text);
  return (
    <svg className="barcode" viewBox={`-10 0 ${code.total + 20} ${height}`} preserveAspectRatio="none" role="img" aria-label={`Barcode ${text}`}>
      <rect x="-10" width={code.total + 20} height={height} fill="#fff" />
      {code.bars.map((b) => <rect key={b.x} x={b.x} width={b.width} height={height} fill="#000" />)}
    </svg>
  );
}
