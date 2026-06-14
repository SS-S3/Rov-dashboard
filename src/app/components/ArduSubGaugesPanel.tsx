import React from "react";
import { ArcGauge } from "./ArcGauge";

type RovState = {
  batteryPct: number | null;
  voltage: number | null;
  depth: number | null;
  groundspeed: number | null;
  roll: number | null;
  pitch: number | null;
  heading: number | null;
  mode?: string;
  armed?: boolean;
  ekfOk?: boolean;
};

export type ArduSubParams = {
  depthKp?: number;
  depthKi?: number;
  depthKd?: number;
  batteryVoltage?: number;
  batteryCurrent?: number;
  failsafeTimeout?: number;
};

interface Props {
  rovState: RovState;
  params?: ArduSubParams;
}

function clampPct(val: number, min: number, max: number) {
  const pct = ((val - min) / (max - min)) * 100;
  return Math.min(100, Math.max(0, pct));
}

export function ArduSubGaugesPanel({ rovState, params }: Props) {
  const formatGauge = (
    val: number | null,
    min: number,
    max: number,
    unit: string,
    name: string,
    maxArcPct?: number
  ) => {
    if (val === null || val === undefined) return null;
    const pct = clampPct(val, min, max);
    return { val, pct, unit, name, min, max, maxArcPct };
  };

  const batteryGauge = formatGauge(rovState.batteryPct, 0, 100, "%", "Battery");
  const voltageGauge = formatGauge(rovState.voltage, 10, 16, "V", "Voltage");
  const depthGauge = formatGauge(rovState.depth, 0, 100, "m", "Depth");
  const speedGauge = formatGauge(rovState.groundspeed, 0, 5, "m/s", "Speed");

  const rollGauge = formatGauge(rovState.roll, -45, 45, "°", "Roll");
  const pitchGauge = formatGauge(rovState.pitch, -45, 45, "°", "Pitch");
  const headingGauge = formatGauge(rovState.heading, 0, 360, "°", "Heading");

  const gauges = [batteryGauge, voltageGauge, depthGauge, speedGauge, rollGauge, pitchGauge, headingGauge].filter(
    Boolean
  ) as NonNullable<ReturnType<typeof formatGauge>>[];

  const getColor = (pct: number | null) => {
    if (pct === null) return "var(--text-muted, #64748b)";
    if (pct > 70) return "var(--accent-green, #16a34a)";
    if (pct > 30) return "var(--accent-yellow, #d97706)";
    return "var(--accent-danger, #dc2626)";
  };

  return (
    <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>ArduSub Gauges</div>
        <span
          style={{
            marginLeft: "auto",
            background: "#0b1220",
            color: "#fff",
            fontSize: 10,
            fontFamily: "JetBrains Mono, monospace",
            padding: "2px 8px",
            borderRadius: 9999,
            opacity: 0.95,
          }}
        >
          {rovState.mode ?? "MODE"}
        </span>
      </div>

      <div style={{ display: "flex", justifyContent: "space-around", gap: 10, flexWrap: "wrap" }}>
        {gauges.map((g) => {
          // Map to ArcGauge props
          let color = getColor(g.pct);
          if (g.name === "Depth") color = "#0284c7";
          if (g.name === "Speed") color = "#7c3aed";
          if (g.name === "Battery") color = "#16a34a";
          if (g.name === "Voltage") color = "#0891b2";
          if (g.name === "Roll") color = "#0284c7";
          if (g.name === "Pitch") color = "#d97706";
          if (g.name === "Heading") color = "#0f172a";

          return (
            <div key={g.name} style={{ width: 120 }}>
              <ArcGauge
                value={g.val}
                max={Math.abs(g.max) >= Math.abs(g.min) ? g.max : g.min}
                color={color}
                label={g.name}
                unit={g.unit === "°" ? "°" : g.unit}
                sub={g.unit === "%" ? undefined : undefined}
              />
            </div>
          );
        })}
      </div>

      {params && (
        <div
          style={{
            borderTop: "1px solid #cbd5e1",
            paddingTop: 8,
            display: "grid",
            gridTemplateColumns: "1fr 1fr 1fr",
            gap: 8,
          }}
        >
          <div>
            <div style={{ fontSize: 8, color: "#64748b", letterSpacing: "0.06em", fontFamily: "Inter, sans-serif" }}>
              Depth Kp
            </div>
            <div style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace" }}>{params.depthKp ?? "--"}</div>
          </div>
          <div>
            <div style={{ fontSize: 8, color: "#64748b", letterSpacing: "0.06em", fontFamily: "Inter, sans-serif" }}>
              Depth Ki
            </div>
            <div style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace" }}>{params.depthKi ?? "--"}</div>
          </div>
          <div>
            <div style={{ fontSize: 8, color: "#64748b", letterSpacing: "0.06em", fontFamily: "Inter, sans-serif" }}>
              Depth Kd
            </div>
            <div style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace" }}>{params.depthKd ?? "--"}</div>
          </div>
          <div>
            <div style={{ fontSize: 8, color: "#64748b", letterSpacing: "0.06em", fontFamily: "Inter, sans-serif" }}>
              Bat V
            </div>
            <div style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace" }}>
              {params.batteryVoltage?.toFixed(1) ?? "--"}V
            </div>
          </div>
          <div>
            <div style={{ fontSize: 8, color: "#64748b", letterSpacing: "0.06em", fontFamily: "Inter, sans-serif" }}>
              Bat A
            </div>
            <div style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace" }}>
              {params.batteryCurrent?.toFixed(1) ?? "--"}A
            </div>
          </div>
          <div>
            <div style={{ fontSize: 8, color: "#64748b", letterSpacing: "0.06em", fontFamily: "Inter, sans-serif" }}>
              Failsafe
            </div>
            <div style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace" }}>
              {params.failsafeTimeout ? `${params.failsafeTimeout}s` : "--"}
            </div>
          </div>
        </div>
      )}

      <div style={{ marginTop: 4, display: "flex", justifyContent: "space-between", fontSize: 10 }}>
        <span style={{ color: rovState.armed ? "#dc2626" : "#64748b", fontFamily: "JetBrains Mono, monospace" }}>
          {rovState.armed ? "ARMED" : "DISARMED"}
        </span>
        <span style={{ color: rovState.ekfOk ? "#16a34a" : "#dc2626", fontFamily: "JetBrains Mono, monospace" }}>
          EKF: {rovState.ekfOk ? "OK" : "ERROR"}
        </span>
      </div>
    </div>
  );
}
