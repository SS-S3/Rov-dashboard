import { useMemo, useRef, useState, useCallback } from "react";
import { LineChart, Line, XAxis, YAxis, ResponsiveContainer, Area, AreaChart } from "recharts";
import { useTelemetry } from "./hooks/useTelemetry";
import { useRC, RCState } from "./hooks/useRC";
import { MissionPlannerAttitudeIndicator } from "./components/MissionPlannerAttitudeIndicator";
import { SensorCard } from "./components/SensorCard";
import { ThreeTrajectory } from "./components/ThreeTrajectory";
import { ROVMap } from "./components/ROVMap";
import { WebRtcCamPanel } from "./components/WebRtcCamPanel";
import { SonarPlotter } from "./components/SonarPlotter";

const S = {
  blue: "#0284c7",
  green: "#16a34a",
  amber: "#d97706",
  purple: "#7c3aed",
  red: "#dc2626",
  teal: "#0891b2",
  orange: "#ea580c",
  gray: "#64748b",
  bgApp: "#000000",
  bgPanel: "#0a0a0a",
  bgCard: "#111111",
  bgHeader: "#000000",
  border: "#333333",
  textPrimary: "#f8fafc",
  textMuted: "#94a3b8",
  textHint: "#64748b",
};

function label(text: string) {
  return (
    <div style={{ fontSize: 9, color: S.textMuted, letterSpacing: "0.08em", textTransform: "uppercase" as const, fontFamily: "Inter, sans-serif" }}>
      {text}
    </div>
  );
}

function Panel({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ background: S.bgPanel, border: `1px solid ${S.border}`, borderRadius: 6, boxShadow: "0 1px 4px rgba(0,0,0,0.5)", overflow: "hidden", ...style }}>
      {children}
    </div>
  );
}

function formatTime(sec: number) {
  const h = Math.floor(sec / 3600).toString().padStart(2, "0");
  const m = Math.floor((sec % 3600) / 60).toString().padStart(2, "0");
  const s = (sec % 60).toString().padStart(2, "0");
  return `${h}:${m}:${s}`;
}

function Badge({ children, bg, color }: { children: React.ReactNode; bg: string; color: string }) {
  return (
    <span style={{ background: bg, color, fontSize: 10, fontFamily: "Inter, sans-serif", fontWeight: 600, padding: "2px 8px", borderRadius: 9999, display: "inline-flex", alignItems: "center", gap: 4 }}>
      {children}
    </span>
  );
}

function CamWithOSD({ camId, baseUrl, tel }: { camId: string, baseUrl: string, tel: any }) {
  const [showOsd, setShowOsd] = useState(true);

  return (
    <Panel style={{ position: "relative", display: "flex", flexDirection: "column" }}>
      <div style={{ flex: 1, position: "relative" }}>
        <WebRtcCamPanel camId={camId} baseUrl={baseUrl} />
      </div>
      <button 
        onClick={() => setShowOsd(!showOsd)}
        style={{ position: "absolute", top: 8, right: 8, zIndex: 10, background: "rgba(0,0,0,0.6)", color: "#fff", border: "1px solid #444", borderRadius: 4, padding: "4px 8px", fontSize: 10, cursor: "pointer", fontFamily: "JetBrains Mono, monospace" }}
      >
        OSD {showOsd ? "ON" : "OFF"}
      </button>

      {showOsd && (
        <div style={{ position: "absolute", inset: 0, pointerEvents: "none", zIndex: 5, display: "flex", flexDirection: "column", padding: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", color: "#10b981", textShadow: "1px 1px 2px black", fontFamily: "JetBrains Mono, monospace", fontSize: 14, fontWeight: "bold" }}>
            <div>DEPTH: {tel.depth.toFixed(1)}m</div>
            <div>SPEED: {tel.speed.toFixed(1)}m/s</div>
          </div>
          <div style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", opacity: 0.8 }}>
             <MissionPlannerAttitudeIndicator
                variant="crosshair"
                roll={tel.roll}
                pitch={tel.pitch}
                yaw={tel.yaw}
                heading={tel.heading}
                battery={tel.battery}
                depth={tel.depth}
                connected={tel.connected}
                vehicleMode={tel.vehicleMode}
                armed={tel.armed}
                alerts={tel.alerts ?? []}
              />
          </div>
          <div style={{ marginTop: "auto", color: "#ef4444", textShadow: "1px 1px 2px black", fontFamily: "JetBrains Mono, monospace", fontSize: 12, maxWidth: "50%" }}>
            {tel.alerts?.slice(-3).map((a: any, i: number) => <div key={i}>{typeof a === 'string' ? a : a.text}</div>)}
          </div>
        </div>
      )}
    </Panel>
  );
}

type HeaderParam = { k: string; v: string; color: string };

type LogRow = {
  t: number; depth: number; speed: number; battery: number; voltage: number;
  roll: number; pitch: number; yaw: number; heading: number;
  ph: number; temp: number; conductivity: number; tds: number; do_: number; sonar: number;
  lat: number; lon: number;
};

const LOG_COLS: (keyof LogRow)[] = [
  "t","depth","speed","battery","voltage","roll","pitch","yaw","heading",
  "ph","temp","conductivity","tds","do_","sonar","lat","lon",
];

export default function App() {
  const tel = useTelemetry();
  const { status: rcStatus, setArmed } = useRC();
  const trackRef = useRef<{ lat: number; lon: number }[]>([]);
  const anchorLat = 12.384;
  const anchorLon = 77.002;

  const [recording, setRecording] = useState(false);
  const logRef = useRef<LogRow[]>([]);
  const recStartRef = useRef<number>(0);

  useMemo(() => {
    trackRef.current.push({ lat: tel.lat, lon: tel.lon });
    if (trackRef.current.length > 300) trackRef.current.shift();
  }, [tel.lat, tel.lon]);

  useMemo(() => {
    if (!recording) return;
    const t = (Date.now() - recStartRef.current) / 1000;
    logRef.current.push({
      t, depth: tel.depth, speed: tel.speed, battery: tel.battery, voltage: tel.voltage,
      roll: tel.roll, pitch: tel.pitch, yaw: tel.yaw, heading: tel.heading,
      ph: tel.ph, temp: tel.temp, conductivity: tel.conductivity, tds: tel.tds,
      do_: tel.do_, sonar: tel.sonar, lat: tel.lat, lon: tel.lon,
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tel.depth, tel.speed, tel.battery, recording]);

  const toggleRecording = useCallback(() => {
    setRecording((prev) => {
      if (!prev) {
        logRef.current = [];
        recStartRef.current = Date.now();
      }
      return !prev;
    });
  }, []);

  const exportCsv = useCallback(() => {
    const rows = logRef.current;
    if (rows.length === 0) return;
    const header = LOG_COLS.join(",");
    const body = rows.map((r) => LOG_COLS.map((k) => r[k]).join(",")).join("\n");
    const blob = new Blob([header + "\n" + body], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `rov_log_${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const paramGrid: HeaderParam[] = [
    { k: "TEMP", v: `${tel.temp.toFixed(1)}°C`, color: S.amber },
    { k: "Vcc", v: `${tel.vcc.toFixed(2)}V`, color: S.blue },
    { k: "MODE", v: "STAB", color: S.blue },
    { k: "ARMED", v: "YES", color: S.green },
    { k: "STATUS", v: "ACT", color: S.green },
  ];

  // Status dot class helper
  const dotClassFor = (state: RCState | string): string => {
    const stateStr = String(state);
    const classes: Record<string, string> = {
      active: "active",
      gamepad_waiting: "warn",
      stale: "warn",
      vehicle_unreachable: "error"
    };
    return classes[stateStr] || "";
  };

  return (
    <div style={{ fontFamily: "Inter, sans-serif", background: S.bgApp, width: "100vw", height: "100vh", display: "flex", flexDirection: "column", overflow: "hidden", color: S.textPrimary }}>

      {/* HEADER */}
      <div style={{ background: S.bgHeader, height: "6vh", display: "flex", alignItems: "center", paddingInline: 12, gap: 12, flexShrink: 0, borderBottom: `1px solid ${S.border}` }}>
        {/* Connection Status Dots */}
        <div style={{ display: "flex", gap: 8, marginRight: 8 }}>
          <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10 }}>
            <span className={`dot ${tel.connected ? 'active' : 'error'}`} style={{ width: 8, height: 8, borderRadius: "50%", background: tel.connected ? S.green : S.red }} />
            Video
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10 }}>
            <span className={`dot ${tel.connected ? 'active' : 'error'}`} style={{ width: 8, height: 8, borderRadius: "50%", background: tel.connected ? S.green : S.red }} />
            Telemetry
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 10 }}>
            <span className={`dot ${dotClassFor(rcStatus.state)}`} style={{ width: 8, height: 8, borderRadius: "50%", background: rcStatus.state === 'active' ? S.green : rcStatus.state === 'gamepad_waiting' || rcStatus.state === 'stale' ? '#d6a145' : rcStatus.state === 'vehicle_unreachable' ? S.red : '#555' }} />
            RC
          </span>
        </div>
        <div style={{ width: 1, height: 24, background: S.border, marginInline: 4 }} />
        <span style={{ color: "#fff", fontSize: 13, fontFamily: "JetBrains Mono, monospace", fontWeight: 600, letterSpacing: "0.15em" }}>Ground Control</span>
        <Badge bg="#14532d" color="#4ade80">ARMED</Badge>
        <Badge bg="#1e3a8a" color="#60a5fa">STABILIZE</Badge>
        <Badge bg="#7f1d1d" color="#f87171"><span style={{ width: 6, height: 6, borderRadius: "50%", background: "#f87171", display: "inline-block" }} />REC</Badge>
        <div style={{ width: 1, height: 24, background: S.border, marginInline: 4 }} />

        <div style={{ display: "flex", gap: 14 }}>
          {[
            { l: "DEPTH", v: `${tel.depth.toFixed(1)}m` },
            { l: "HEADING", v: `${tel.heading}°` },
            { l: "BATT", v: `${tel.battery.toFixed(0)}%` },
          ].map(({ l, v }) => (
            <div key={l} style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 8, color: S.textMuted, letterSpacing: "0.08em", textTransform: "uppercase" }}>{l}</span>
              <span style={{ fontSize: 12, color: "#fff", fontFamily: "JetBrains Mono, monospace", fontWeight: 500 }}>{v}</span>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", gap: 10, marginLeft: 8 }}>
          {paramGrid.map(({ k, v, color }) => (
            <div key={k} style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 8, color: S.textMuted, letterSpacing: "0.08em", textTransform: "uppercase" }}>{k}</span>
              <span style={{ fontSize: 12, color: "#fbbf24", fontFamily: "JetBrains Mono, monospace", fontWeight: 600 }}>
                {v}
              </span>
            </div>
          ))}
        </div>

        <div style={{ marginLeft: "auto", color: S.blue, fontFamily: "JetBrains Mono, monospace", fontSize: 13, fontWeight: 600 }}>
          MISSION {formatTime(tel.missionTime)}
        </div>
      </div>

      {/* MAIN ROW */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gridTemplateRows: "1fr", flex: "0 0 60vh", gap: 8, padding: 8, paddingBottom: 0 }}>
        {/* CAM 1 */}
        <CamWithOSD camId="cam1" baseUrl="http://blueos-avahi.local:8889" tel={tel} />

        {/* CAM 2 */}
        <CamWithOSD camId="cam2" baseUrl="http://blueos-avahi.local:8889" tel={tel} />
      </div>

      {/* BOTTOM ROW */}
      <div style={{ display: "grid", gridTemplateColumns: "240px 1fr 1fr 1fr", gap: 8, padding: 8, paddingTop: 8, flex: "0 0 30vh" }}>

        {/* MAP */}
        <Panel style={{ overflow: "hidden" }}>
          <ROVMap
            lat={tel.lat}
            lon={tel.lon}
            heading={tel.heading}
            track={trackRef.current}
            anchorLat={anchorLat}
            anchorLon={anchorLon}
          />
        </Panel>

        {/* SONAR PLOTTER (Replaced Sensor Trends Plot) */}
        <Panel style={{ padding: 8, display: "flex", flexDirection: "column" }}>
          {label("Sonar Radar")}
          <div style={{ flex: 1, minHeight: 0, marginTop: 4 }}>
            <SonarPlotter distance={tel.sonar} />
          </div>
        </Panel>

        {/* 3D TRAJECTORY */}
        <Panel style={{ overflow: "hidden" }}>
          <ThreeTrajectory trajectory={tel.trajectory} />
        </Panel>

        {/* WATER QUALITY SENSORS (Embedded readings) */}
        <Panel style={{ padding: 8, overflow: "hidden" }}>
          {label("Water Quality Sensors")}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginTop: 6 }}>
            <SensorCard label="pH" value={tel.ph} unit="" color={S.purple} min={0} max={14} normalMin={6.5} normalMax={8.5} />
            <SensorCard label="Temperature" value={tel.temp} unit="°C" color={S.amber} min={0} max={50} normalMin={10} normalMax={35} />
            <SensorCard label="Conductivity" value={tel.conductivity} unit="mS/cm" color={S.blue} min={0} max={10} normalMin={0.5} normalMax={5} />
            <SensorCard label="TDS" value={tel.tds} unit="ppm" color={S.green} min={0} max={2000} normalMin={100} normalMax={1500} decimals={0} />
            <SensorCard label="Sonar" value={tel.sonar} unit="m" color={S.red} min={0} max={15} normalMin={1.5} normalMax={15} />
          </div>
        </Panel>
      </div>

      {/* STATUS BAR */}
      <div style={{ background: S.bgCard, borderTop: `1px solid ${S.border}`, height: "4vh", display: "flex", alignItems: "center", paddingInline: 12, gap: 16, flexShrink: 0 }}>
        <span style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace", color: tel.connected ? S.green : S.red }}>
          {tel.connected ? "● WS MAVLINK LIVE" : "○ WS MAVLINK OFFLINE"}
        </span>
        <span style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace", color: S.textMuted }}>LOG SIZE {tel.logSize.toFixed(1)} MB</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <button
            onClick={toggleRecording}
            style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace", background: "transparent", border: `1px solid ${recording ? S.red : S.green}`, borderRadius: 4, padding: "2px 10px", cursor: "pointer", color: recording ? S.red : S.green }}
          >
            {recording ? "■ STOP REC" : "● START REC"}
          </button>
          <button
            onClick={exportCsv}
            disabled={logRef.current.length === 0}
            style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace", background: "transparent", border: `1px solid ${S.blue}`, borderRadius: 4, padding: "2px 10px", cursor: logRef.current.length === 0 ? "not-allowed" : "pointer", color: S.blue, opacity: logRef.current.length === 0 ? 0.4 : 1 }}
          >
            ↓ EXPORT CSV
          </button>
        </div>
      </div>
    </div>
  );
}
