interface ArcGaugeProps {
  value: number;
  max: number;
  color: string;
  label: string;
  unit: string;
  sub?: string;
}

export function ArcGauge({ value, max, color, label, unit, sub }: ArcGaugeProps) {
  const r = 38;
  const cx = 50;
  const cy = 50;
  const startAngle = 220;
  const sweepAngle = 280;
  const pct = Math.min(value / max, 1);
  const filled = pct * sweepAngle;

  function arcPath(deg: number) {
    const start = (startAngle * Math.PI) / 180;
    const end = ((startAngle + deg) * Math.PI) / 180;
    const x1 = cx + r * Math.cos(start);
    const y1 = cy + r * Math.sin(start);
    const x2 = cx + r * Math.cos(end);
    const y2 = cy + r * Math.sin(end);
    const large = deg > 180 ? 1 : 0;
    return `M ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2}`;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
      <svg width={100} height={100} viewBox="0 0 100 100">
        <path d={arcPath(sweepAngle)} fill="none" stroke="#e2e8f0" strokeWidth={6} strokeLinecap="round" />
        {filled > 0 && (
          <path d={arcPath(filled)} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round" />
        )}
        <text x={cx} y={cy - 4} textAnchor="middle" dominantBaseline="middle"
          style={{ fontSize: 14, fontWeight: 700, fill: "#0f172a", fontFamily: "JetBrains Mono, monospace" }}>
          {typeof value === "number" ? (value % 1 === 0 ? value : value.toFixed(1)) : value}
        </text>
        <text x={cx} y={cy + 10} textAnchor="middle" dominantBaseline="middle"
          style={{ fontSize: 9, fill: "#94a3b8", fontFamily: "JetBrains Mono, monospace" }}>
          {unit}
        </text>
      </svg>
      <div style={{ fontSize: 9, color: "#64748b", letterSpacing: "0.08em", fontFamily: "Inter, sans-serif", textTransform: "uppercase" }}>{label}</div>
      {sub && <div style={{ fontSize: 8, color: "#94a3b8", fontFamily: "JetBrains Mono, monospace" }}>{sub}</div>}
    </div>
  );
}
