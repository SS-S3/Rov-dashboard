import React, { useEffect, useMemo, useRef } from "react";
import type { TelemetryAlert, AlertSeverity } from "./useTelemetry";

export type AttitudeIndicatorProps = {
  roll: number;
  pitch: number;
  yaw: number; // MAVLink ATTITUDE yaw in degrees (usually -180..180 or 0..360)
  heading?: number; // optional heading tap
  battery: number;
  depth: number;
  connected: boolean;

  vehicleMode?: string;
  armed?: boolean;

  alerts: TelemetryAlert[];
  className?: string;
};

type AttitudeSample = { roll: number; pitch: number; yaw: number; ts: number };

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function normHeadingDeg(deg: number) {
  if (!Number.isFinite(deg)) return 0;
  let d = deg % 360;
  if (d < 0) d += 360;
  return d;
}

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function lerpAngleDeg(a: number, b: number, t: number) {
  // interpolate shortest path around circle
  const na = normHeadingDeg(a);
  const nb = normHeadingDeg(b);
  let delta = nb - na;
  delta = ((delta + 540) % 360) - 180; // [-180, 180]
  return na + delta * t;
}

function severityColor(sev: AlertSeverity) {
  switch (sev) {
    case "critical":
      return "#dc2626"; // red
    case "error":
      return "#f43f5e"; // rose
    case "warning":
    default:
      return "#f59e0b"; // amber
  }
}

function formatHeading(deg: number) {
  const d = normHeadingDeg(deg);
  const whole = Math.round(d);
  return `${whole.toString().padStart(3, "0")}°`;
}

export function MissionPlannerAttitudeIndicator({
  roll,
  pitch,
  yaw,
  heading,
  battery,
  depth,
  connected,
  vehicleMode,
  armed,
  alerts,
  className,
}: AttitudeIndicatorProps) {
  // Interpolated values updated via RAF.
  const canvasRef = useRef<HTMLDivElement | null>(null);

  const lastReceivedRef = useRef<AttitudeSample>({
    roll,
    pitch,
    yaw,
    ts: performance.now(),
  });

  const nextReceivedRef = useRef<AttitudeSample>({
    roll,
    pitch,
    yaw,
    ts: performance.now(),
  });

  const interpRef = useRef<{ roll: number; pitch: number; yaw: number }>({
    roll,
    pitch,
    yaw,
  });

  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number>(performance.now());

  // Update "next" sample whenever props change (MAVLink update).
  useEffect(() => {
    lastReceivedRef.current = nextReceivedRef.current;
    nextReceivedRef.current = { roll, pitch, yaw, ts: performance.now() };
  }, [roll, pitch, yaw]);

  const headingValue = useMemo(() => {
    const h = heading !== undefined ? heading : yaw;
    return formatHeading(h);
  }, [heading, yaw]);

  // RAF loop for interpolation and manual DOM style updates (avoid React re-render at 60fps).
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const update = () => {
      const now = performance.now();
      const prev = lastReceivedRef.current;
      const next = nextReceivedRef.current;

      const denom = Math.max(1, next.ts - prev.ts);
      const t = clamp((now - prev.ts) / denom, 0, 1);

      const r = lerp(prev.roll, next.roll, t);
      const p = lerp(prev.pitch, next.pitch, t);
      const y = lerpAngleDeg(prev.yaw, next.yaw, t);

      interpRef.current = { roll: r, pitch: p, yaw: y };

      const horizonCenter = 110; // y center in px (inside viewBox 0..220)
      const pitchScale = 3.4; // px per degree (tuned visually)

      // Roll rotates horizon around center.
      // Pitch shifts by translating horizon group vertically.
      const rollDeg = clamp(r, -90, 90);
      const pitchPx = clamp(p, -45, 45) * pitchScale;

      const horizon = el.querySelector<HTMLElement>("[data-horizon]");
      const bandEarth = el.querySelector<HTMLElement>("[data-band-earth]");
      const bandSky = el.querySelector<HTMLElement>("[data-band-sky]");

      if (horizon) {
        horizon.style.transform = `translate(-50%, -50%) translateY(${pitchPx}px) rotate(${rollDeg}deg)`;
      }
      if (bandEarth) {
        // subtle counter-adjustment to keep sharp
        bandEarth.style.transform = `translateY(${0}px)`;
      }
      if (bandSky) {
        bandSky.style.transform = `translateY(${0}px)`;
      }

      // Compass tape: rotate/offset small markings using yaw
      const compass = el.querySelector<HTMLElement>("[data-compass]");
      if (compass) {
        // use yaw in degrees to shift tape horizontally
        // px per degree tuning: 0.85
        const pxPerDeg = 0.85;
        const shift = -(normHeadingDeg(y) - 0) * pxPerDeg;
        compass.style.transform = `translateX(${shift}px)`;
      }

      lastTsRef.current = now;
      rafRef.current = requestAnimationFrame(update);
    };

    rafRef.current = requestAnimationFrame(update);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, []);

  const rollClamped = clamp(roll, -90, 90);
  const pitchClamped = clamp(pitch, -45, 45);

  return (
    <div
      ref={canvasRef}
      className={className}
      style={{
        position: "relative",
        width: "100%",
        height: 260,
        background: "#0b1220",
        border: "1.5px solid #cbd5e1",
        borderRadius: 10,
        overflow: "hidden",
        boxShadow: "0 1px 4px rgba(0,0,0,0.08)",
      }}
    >
      {/* Horizon / Artificial Horizon */}
      <div
        style={{
          position: "absolute",
          inset: 0,
        }}
      >
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "55%",
            width: 420,
            height: 300,
            transformOrigin: "center",
          }}
          data-horizon
        >
          {/* Sky and Earth bands */}
          {/* We create a simple repeated horizon grid look */}
          <div
            data-band-sky
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: "100%",
              height: "50%",
              background: "linear-gradient(#0ea5e9, #0284c7)",
              opacity: 0.92,
            }}
          />
          <div
            data-band-earth
            style={{
              position: "absolute",
              left: 0,
              top: "50%",
              width: "100%",
              height: "50%",
              background: "linear-gradient(#14532d, #052e16)",
              opacity: 0.94,
            }}
          />

          {/* Horizon line */}
          <div
            style={{
              position: "absolute",
              left: -40,
              top: "50%",
              width: "calc(100% + 80px)",
              height: 2,
              background: "#e2e8f0",
              opacity: 0.85,
              boxShadow: "0 0 0 1px rgba(0,0,0,0.25)",
            }}
          />

          {/* Pitch ladder (visual only; inside horizon group so it rotates with roll) */}
          {[-30, -20, -10, 0, 10, 20, 30].map((deg) => {
            if (deg === 0) return null;
            const isUp = deg > 0; // pitch ladder labels relative
            // Translate in the unrotated frame; gets rotated with horizon anyway
            const y = 50 - (deg * 3.4); // %
            const length = Math.abs(deg) % 20 === 0 ? 70 : 44;
            const label = Math.abs(deg) % 10 === 0 ? `${Math.abs(deg)}°` : "";
            return (
              <div key={deg}>
                <div
                  style={{
                    position: "absolute",
                    left: "50%",
                    top: `${y}%`,
                    width: length,
                    height: 3,
                    background: "#e2e8f0",
                    opacity: 0.5,
                    transform: "translate(-50%, -50%)",
                    borderRadius: 2,
                  }}
                />
                {label && (
                  <div
                    style={{
                      position: "absolute",
                      left: "50%",
                      top: `${y}%`,
                      transform: "translate(14px, -50%)",
                      fontSize: 10,
                      color: "#e2e8f0",
                      opacity: 0.85,
                      fontFamily: "JetBrains Mono, monospace",
                      textShadow: "0 1px 2px rgba(0,0,0,0.4)",
                    }}
                  >
                    {isUp ? label : label}
                  </div>
                )}
              </div>
            );
          })}

          {/* Center marker */}
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              width: 2,
              height: 20,
              background: "#e2e8f0",
              opacity: 0.9,
              transform: "translate(-50%, -50%)",
              borderRadius: 1,
            }}
          />
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: "50%",
              width: 30,
              height: 2,
              background: "#e2e8f0",
              opacity: 0.9,
              transform: "translate(-50%, -50%)",
              borderRadius: 1,
            }}
          />
        </div>
      </div>

      {/* HUD Overlay */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
        }}
      >
        {/* Top-left status */}
        <div style={{ position: "absolute", top: 10, left: 10, display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span
              style={{
                fontSize: 10,
                fontFamily: "JetBrains Mono, monospace",
                color: connected ? "#22c55e" : "#94a3b8",
                fontWeight: 700,
              }}
            >
              ● {connected ? "LIVE" : "OFFLINE"}
            </span>
            {armed !== undefined && (
              <span style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace", color: armed ? "#dc2626" : "#94a3b8", fontWeight: 700 }}>
                {armed ? "ARMED" : "DISARMED"}
              </span>
            )}
          </div>

          {vehicleMode && (
            <div style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace", color: "#93c5fd" }}>{vehicleMode}</div>
          )}

          {/* Battery + Depth */}
          <div style={{ display: "flex", gap: 12, marginTop: 2 }}>
            <div style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace", color: "#e2e8f0" }}>
              <span style={{ color: "#16a34a", fontWeight: 800 }}>{battery.toFixed(0)}%</span>
            </div>
            <div style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace", color: "#e2e8f0" }}>
              <span style={{ color: "#0284c7", fontWeight: 800 }}>{depth.toFixed(1)}m</span>
            </div>
          </div>
        </div>

        {/* Compass (yaw/heading) */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 10,
            height: 36,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <div style={{ width: "100%", position: "relative", opacity: 0.95 }}>
            <div
              style={{
                position: "absolute",
                left: 16,
                right: 16,
                top: 4,
                height: 28,
                overflow: "hidden",
                borderRadius: 8,
                background: "rgba(2,6,23,0.22)",
                border: "1px solid rgba(203,213,225,0.22)",
              }}
            >
              <div
                data-compass
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  height: "100%",
                  width: 2000,
                  transform: "translateX(0px)",
                }}
              >
                {Array.from({ length: 37 }, (_, i) => {
                  const deg = i * 10;
                  const x = i * 22;
                  return (
                    <div
                      key={deg}
                      style={{
                        position: "absolute",
                        left: x,
                        top: 8,
                        width: 1,
                        height: deg % 30 === 0 ? 14 : 10,
                        background: deg % 30 === 0 ? "#e2e8f0" : "rgba(226,232,240,0.5)",
                        borderRadius: 1,
                      }}
                    >
                      {deg % 30 === 0 && (
                        <div
                          style={{
                            position: "absolute",
                            left: -10,
                            top: 14,
                            fontSize: 9,
                            fontFamily: "JetBrains Mono, monospace",
                            color: "#e2e8f0",
                            opacity: 0.85,
                          }}
                        >
                          {deg.toString().padStart(2, "0")}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Center heading pointer */}
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: 2,
                transform: "translateX(-50%)",
                width: 0,
                height: 0,
                borderLeft: "6px solid transparent",
                borderRight: "6px solid transparent",
                borderBottom: "10px solid #e2e8f0",
                filter: "drop-shadow(0 1px 2px rgba(0,0,0,0.35))",
              }}
            />
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: 18,
                transform: "translateX(-50%)",
                fontSize: 11,
                fontFamily: "JetBrains Mono, monospace",
                color: "#e2e8f0",
                fontWeight: 800,
                textShadow: "0 1px 2px rgba(0,0,0,0.4)",
              }}
            >
              {headingValue}
            </div>
          </div>
        </div>

        {/* Pitch/roll numeric readouts */}
        <div style={{ position: "absolute", right: 12, bottom: 12, display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ fontSize: 10, color: "#e2e8f0", fontFamily: "JetBrains Mono, monospace", opacity: 0.95 }}>
            ROLL{" "}
            <span style={{ color: "#60a5fa", fontWeight: 900 }}>
              {rollClamped.toFixed(1)}°
            </span>
          </div>
          <div style={{ fontSize: 10, color: "#e2e8f0", fontFamily: "JetBrains Mono, monospace", opacity: 0.95 }}>
            PITCH{" "}
            <span style={{ color: "#fbbf24", fontWeight: 900 }}>
              {pitchClamped.toFixed(1)}°
            </span>
          </div>
        </div>

        {/* STATUSTEXT overlay (top-center) */}
        <div style={{ position: "absolute", top: 52, left: 0, right: 0, paddingInline: 12 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "center" }}>
            {alerts
              .slice()
              .reverse()
              .slice(0, 3)
              .map((a) => {
                const c = severityColor(a.severity);
                return (
                  <div
                    key={a.id}
                    style={{
                      width: "100%",
                      maxWidth: 460,
                      background: "rgba(2,6,23,0.55)",
                      border: `1px solid rgba(203,213,225,0.2)`,
                      borderLeft: `4px solid ${c}`,
                      borderRadius: 8,
                      padding: "4px 8px",
                      boxShadow: "0 1px 3px rgba(0,0,0,0.25)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                      <div style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace", color: c, fontWeight: 900 }}>
                        {a.severity.toUpperCase()}
                      </div>
                      <div style={{ flex: 1, minWidth: 0, fontSize: 10, fontFamily: "JetBrains Mono, monospace", color: "#e2e8f0", opacity: 0.95, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {a.text}
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      </div>
    </div>
  );
}
