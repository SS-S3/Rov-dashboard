interface SignalBarsProps {
  rssi: number;
}

export function SignalBars({ rssi }: SignalBarsProps) {
  const bars = 5;
  const filled = Math.ceil((rssi / 100) * bars);
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
      <div style={{ display: "flex", alignItems: "flex-end", gap: 3, height: 30 }}>
        {Array.from({ length: bars }, (_, i) => (
          <div
            key={i}
            style={{
              width: 6,
              height: 6 + i * 5,
              background: i < filled ? "#0284c7" : "#e2e8f0",
              borderRadius: 2,
            }}
          />
        ))}
      </div>
      <div style={{ fontSize: 16, fontWeight: 700, color: "#0f172a", fontFamily: "JetBrains Mono, monospace" }}>
        {rssi.toFixed(0)}%
      </div>
      <div style={{ fontSize: 8, color: "#64748b", letterSpacing: "0.08em", textTransform: "uppercase", fontFamily: "Inter, sans-serif" }}>RSSI</div>
    </div>
  );
}
