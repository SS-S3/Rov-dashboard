import React, { useEffect, useRef } from "react";
import type { TelemetryAlert, AlertSeverity } from "./useTelemetry";

export type AttitudeIndicatorProps = {
  roll: number;
  pitch: number;
  yaw: number;
  heading?: number;
  battery: number;
  depth: number;
  connected: boolean;
  vehicleMode?: string;
  armed?: boolean;
  alerts: TelemetryAlert[];
  className?: string;
  variant?: "default" | "crosshair";
};

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function normDeg(deg: number) {
  let d = deg % 360;
  if (d < 0) d += 360;
  return d;
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function severityColor(sev: AlertSeverity) {
  if (sev === "critical") return "#dc2626";
  if (sev === "error") return "#f43f5e";
  return "#f59e0b";
}

export function MissionPlannerAttitudeIndicator({
  roll, pitch, yaw, heading, battery, depth, connected,
  vehicleMode, armed, alerts, className, variant = "default"
}: AttitudeIndicatorProps) {
  const isCrosshair = variant === "crosshair";
  const SIZE = isCrosshair ? 200 : 130; // larger for crosshair overlay
  const R = SIZE / 2;
  const svgRef = useRef<SVGSVGElement>(null);

  const lastRef = useRef({ roll, pitch, yaw, ts: performance.now() });
  const nextRef = useRef({ roll, pitch, yaw, ts: performance.now() });
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    lastRef.current = nextRef.current;
    nextRef.current = { roll, pitch, yaw, ts: performance.now() };
  }, [roll, pitch, yaw]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const pitchScale = isCrosshair ? 3.5 : 2.2; // scale up pitch movement for larger size

    const tick = () => {
      const now = performance.now();
      const prev = lastRef.current, next = nextRef.current;
      const t = clamp((now - prev.ts) / Math.max(1, next.ts - prev.ts), 0, 1);
      const r = lerp(prev.roll, next.roll, t);
      const p = lerp(prev.pitch, next.pitch, t);

      const horizon = svg.querySelector<SVGGElement>("[data-horizon]");
      if (horizon) {
        const py = clamp(p, -45, 45) * pitchScale;
        horizon.setAttribute("transform", `translate(${R},${R}) rotate(${-clamp(r, -90, 90)}) translate(0,${py})`);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [R, isCrosshair]);

  const headingDeg = normDeg(heading !== undefined ? heading : yaw);
  const headingStr = `${Math.round(headingDeg).toString().padStart(3, "0")}°`;
  const rollClamped = clamp(roll, -90, 90);
  const pitchClamped = clamp(pitch, -45, 45);

  const rollTicks = [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60];
  const strokeColor = isCrosshair ? "#10b981" : "#e2e8f0"; // green for crosshair
  const alertStroke = isCrosshair ? "#10b981" : "#fbbf24";

  return (
    <div className={className} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
      <div style={{ position: "relative", width: SIZE, height: SIZE }}>
        <svg
          ref={svgRef}
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          style={{ borderRadius: isCrosshair ? "0" : "50%", display: "block", overflow: "visible" }}
        >
          <defs>
            <clipPath id="adi-clip">
              {isCrosshair ? (
                <rect x={0} y={0} width={SIZE} height={SIZE} />
              ) : (
                <circle cx={R} cy={R} r={R - 1} />
              )}
            </clipPath>
            {!isCrosshair && (
              <radialGradient id="adi-vignette" cx="50%" cy="50%" r="50%">
                <stop offset="60%" stopColor="transparent" />
                <stop offset="100%" stopColor="rgba(0,0,0,0.55)" />
              </radialGradient>
            )}
            <filter id="shadow">
              <feDropShadow dx="1" dy="1" stdDeviation="1" floodColor="#000" floodOpacity="0.8" />
            </filter>
          </defs>

          {/* === HORIZON GROUP === */}
          <g clipPath="url(#adi-clip)" filter={isCrosshair ? "url(#shadow)" : ""}>
            {!isCrosshair && <rect x={0} y={0} width={SIZE} height={SIZE} fill="#0ea5e9" />}

            <g data-horizon transform={`translate(${R},${R})`}>
              {!isCrosshair && (
                <>
                  <rect x={-R * 3} y={0} width={R * 6} height={R * 6} fill="#14532d" />
                  <rect x={-R * 3} y={-R * 6} width={R * 6} height={R * 6} fill="#0ea5e9" />
                </>
              )}

              <line x1={-R * 3} y1={0} x2={R * 3} y2={0} stroke={strokeColor} strokeWidth={isCrosshair ? 2 : 1.5} opacity={isCrosshair ? 1 : 0.9} />

              {[-30, -20, -10, 10, 20, 30].map((deg) => {
                const y = -deg * (isCrosshair ? 3.5 : 2.2);
                const w = Math.abs(deg) % 20 === 0 ? (isCrosshair ? 40 : 28) : (isCrosshair ? 24 : 18);
                return (
                  <g key={deg}>
                    <line x1={-w} y1={y} x2={w} y2={y} stroke={strokeColor} strokeWidth={isCrosshair ? 1.5 : 1} opacity={isCrosshair ? 0.9 : 0.6} />
                    <text x={w + 4} y={y + 3} fontSize={isCrosshair ? 8 : 5} fill={strokeColor} opacity={isCrosshair ? 0.9 : 0.7} fontFamily="JetBrains Mono, monospace" fontWeight="bold">{Math.abs(deg)}</text>
                    <text x={-w - 4} y={y + 3} fontSize={isCrosshair ? 8 : 5} fill={strokeColor} opacity={isCrosshair ? 0.9 : 0.7} fontFamily="JetBrains Mono, monospace" fontWeight="bold" textAnchor="end">{Math.abs(deg)}</text>
                  </g>
                );
              })}
            </g>
          </g>

          {!isCrosshair && <circle cx={R} cy={R} r={R - 1} fill="url(#adi-vignette)" />}

          <g filter={isCrosshair ? "url(#shadow)" : ""}>
            {/* === ROLL SCALE ARC === */}
            {rollTicks.map((deg) => {
              const rad = ((deg - 90) * Math.PI) / 180;
              const inner = isCrosshair ? R - 15 : R - 8;
              const outer = isCrosshair ? R - 5 : R - 3;
              return (
                <line
                  key={deg}
                  x1={R + inner * Math.cos(rad)} y1={R + inner * Math.sin(rad)}
                  x2={R + outer * Math.cos(rad)} y2={R + outer * Math.sin(rad)}
                  stroke={strokeColor} strokeWidth={deg === 0 ? 2 : 1.5} opacity={isCrosshair ? 0.9 : 0.7}
                />
              );
            })}

            {/* Roll pointer */}
            <g transform={`translate(${R},${R}) rotate(${-rollClamped})`}>
              {isCrosshair ? (
                <polygon
                  points={`0,${-(R - 18)} -6,${-(R - 6)} 6,${-(R - 6)}`}
                  fill={strokeColor} opacity={1}
                />
              ) : (
                <polygon
                  points={`0,${-(R - 9)} -4,${-(R - 3)} 4,${-(R - 3)}`}
                  fill="#fbbf24" opacity={0.95}
                />
              )}
            </g>

            {/* === CROSSHAIR / FIXED AIRCRAFT SYMBOL === */}
            <circle cx={R} cy={R} r={isCrosshair ? 3.5 : 2.5} fill={alertStroke} />
            <line x1={R - (isCrosshair ? 40 : 28)} y1={R} x2={R - (isCrosshair ? 15 : 10)} y2={R} stroke={alertStroke} strokeWidth={isCrosshair ? 3 : 2} strokeLinecap="round" />
            <line x1={R - (isCrosshair ? 15 : 10)} y1={R} x2={R - (isCrosshair ? 15 : 10)} y2={R + (isCrosshair ? 10 : 6)} stroke={alertStroke} strokeWidth={isCrosshair ? 3 : 2} strokeLinecap="round" />
            <line x1={R + (isCrosshair ? 15 : 10)} y1={R} x2={R + (isCrosshair ? 40 : 28)} y2={R} stroke={alertStroke} strokeWidth={isCrosshair ? 3 : 2} strokeLinecap="round" />
            <line x1={R + (isCrosshair ? 15 : 10)} y1={R} x2={R + (isCrosshair ? 15 : 10)} y2={R + (isCrosshair ? 10 : 6)} stroke={alertStroke} strokeWidth={isCrosshair ? 3 : 2} strokeLinecap="round" />
            <line x1={R} y1={R - (isCrosshair ? 22 : 16)} x2={R} y2={R - (isCrosshair ? 6 : 4)} stroke={alertStroke} strokeWidth={isCrosshair ? 2.5 : 1.5} strokeLinecap="round" />
          </g>

          {/* === OUTER RING === */}
          {!isCrosshair && (
            <>
              <circle cx={R} cy={R} r={R} fill="none" stroke="#1e293b" strokeWidth={12} opacity={0.82} />
              <circle cx={R} cy={R} r={R - 1} fill="none" stroke="#cbd5e1" strokeWidth={0.8} opacity={0.4} />
            </>
          )}

          {/* System info on the dial */}
          {!isCrosshair && (
            <g>
              <text x={R - 20} y={SIZE - 2} fontSize={6.5} fill={battery < 20 ? "#dc2626" : "#22c55e"} fontFamily="JetBrains Mono, monospace" fontWeight="700" textAnchor="middle">{battery.toFixed(0)}%</text>
              <text x={R + 20} y={SIZE - 2} fontSize={6.5} fill="#38bdf8" fontFamily="JetBrains Mono, monospace" fontWeight="700" textAnchor="middle">{depth.toFixed(1)}m</text>
              <text x={R} y={8} fontSize={6.5} fill="#e2e8f0" fontFamily="JetBrains Mono, monospace" fontWeight="700" textAnchor="middle">{headingStr}</text>
              <text x={5} y={R + 2} fontSize={5.5} fill="#60a5fa" fontFamily="JetBrains Mono, monospace" textAnchor="middle">R{rollClamped.toFixed(0)}°</text>
              <text x={SIZE - 5} y={R + 2} fontSize={5.5} fill="#fbbf24" fontFamily="JetBrains Mono, monospace" textAnchor="middle">P{pitchClamped.toFixed(0)}°</text>
              {vehicleMode && <text x={18} y={12} fontSize={5} fill="#93c5fd" fontFamily="JetBrains Mono, monospace" textAnchor="middle">{vehicleMode.slice(0, 5)}</text>}
              <text x={SIZE - 16} y={12} fontSize={5} fill={armed ? "#dc2626" : "#94a3b8"} fontFamily="JetBrains Mono, monospace" textAnchor="middle">{armed ? "ARMD" : "SAFE"}</text>
              <circle cx={R} cy={SIZE - 4} r={2} fill={connected ? "#22c55e" : "#94a3b8"} />
            </g>
          )}
        </svg>
      </div>

      {/* Alerts */}
      {!isCrosshair && alerts.length > 0 && (
        <div style={{ width: SIZE, display: "flex", flexDirection: "column", gap: 2 }}>
          {alerts.slice().reverse().slice(0, 2).map((a) => (
            <div
              key={a.id}
              style={{
                fontSize: 8,
                fontFamily: "JetBrains Mono, monospace",
                color: severityColor(a.severity),
                background: "rgba(2,6,23,0.7)",
                borderLeft: `3px solid ${severityColor(a.severity)}`,
                borderRadius: 3,
                padding: "2px 4px",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {a.text}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

