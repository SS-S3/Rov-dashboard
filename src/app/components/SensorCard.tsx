interface SensorCardProps {
  label: string;
  value: number;
  unit: string;
  color: string;
  min: number;
  max: number;
  normalMin: number;
  normalMax: number;
  decimals?: number;
}

export function SensorCard({ label, value, unit, color, min, max, normalMin, normalMax, decimals = 1 }: SensorCardProps) {
  const pct = Math.min(Math.max((value - min) / (max - min), 0), 1) * 100;
  const isAlert = value < normalMin || value > normalMax;
  return (
    <div style={{
      background: "#f8fafc",
      border: `1.5px solid ${isAlert ? color : "#cbd5e1"}`,
      borderRadius: 6,
      padding: 8,
      display: "flex",
      flexDirection: "column",
      gap: 4,
    }}>
      <div style={{ fontSize: 8, color: "#64748b", letterSpacing: "0.08em", textTransform: "uppercase", fontFamily: "Inter, sans-serif" }}>{label}</div>
      <div style={{ fontSize: 18, fontWeight: 500, color, fontFamily: "JetBrains Mono, monospace", lineHeight: 1 }}>
        {value.toFixed(decimals)} <span style={{ fontSize: 9, color: "#94a3b8" }}>{unit}</span>
      </div>
      <div style={{ height: 3, background: "#e2e8f0", borderRadius: 2, overflow: "hidden" }}>
        <div style={{ height: "100%", width: `${pct}%`, background: color, borderRadius: 2, transition: "width 0.5s" }} />
      </div>
    </div>
  );
}
