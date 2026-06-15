import { useMemo, useRef, useState, useCallback } from "react";
import { LineChart, Line, XAxis, YAxis, ResponsiveContainer, Area, AreaChart } from "recharts";
import { useTelemetry } from "./components/useTelemetry";
import { ArcGauge } from "./components/ArcGauge";
import { MissionPlannerAttitudeIndicator } from "./components/MissionPlannerAttitudeIndicator";
import { SignalBars } from "./components/SignalBars";
import { SensorCard } from "./components/SensorCard";
import { ThreeTrajectory } from "./components/ThreeTrajectory";
import { ROVMap } from "./components/ROVMap";
import { WebRtcCamPanel } from "./components/WebRtcCamPanel";

const S = {
  blue: "#0284c7",
  green: "#16a34a",
  amber: "#d97706",
  purple: "#7c3aed",
  red: "#dc2626",
  teal: "#0891b2",
  orange: "#ea580c",
  gray: "#64748b",
  bgApp: "#f1f5f9",
  bgPanel: "#ffffff",
  bgCard: "#f8fafc",
  bgHeader: "#0f172a",
  border: "#cbd5e1",
  textPrimary: "#0f172a",
  textMuted: "#64748b",
  textHint: "#94a3b8",
};

function label(text: string) {
  return (
    <div style={{ fontSize: 9, color: S.textMuted, letterSpacing: "0.08em", textTransform: "uppercase" as const, fontFamily: "Inter, sans-serif" }}>
      {text}
    </div>
  );
}

function mono(val: string | number, color = S.textPrimary, size = 14) {
  return (
    <div style={{ fontSize: size, fontWeight: 500, color, fontFamily: "JetBrains Mono, monospace", lineHeight: 1.2 }}>
      {val}
    </div>
  );
}

function Panel({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div style={{ background: S.bgPanel, border: `1.5px solid ${S.border}`, borderRadius: 6, boxShadow: "0 1px 4px rgba(0,0,0,0.08)", overflow: "hidden", ...style }}>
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
  const trackRef = useRef<{ lat: number; lon: number }[]>([]);
  const anchorLat = 12.384;
  const anchorLon = 77.002;

  const [recording, setRecording] = useState(false);
  const logRef = useRef<LogRow[]>([]);
  const recStartRef = useRef<number>(0);

  // Build track
  useMemo(() => {
    trackRef.current.push({ lat: tel.lat, lon: tel.lon });
    if (trackRef.current.length > 300) trackRef.current.shift();
  }, [tel.lat, tel.lon]);

  // Append log row while recording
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

  const depthData = tel.depthHistory.map((d) => ({ t: d.t, depth: d.depth }));
  const depthExtents = useMemo(() => {
    const depths = tel.depthHistory.map((d) => d.depth).filter((v) => Number.isFinite(v));
    if (depths.length === 0) return { min: 0, max: 1 };
    const min = Math.min(...depths);
    const max = Math.max(...depths);
    const span = max - min;
    const pad = span > 0 ? span * 0.1 : 1;
    return { min: min - pad, max: max + pad };
  }, [tel.depthHistory]);
  const sensorData = tel.sensorHistory.map((d) => ({
    t: d.t,
    ph: parseFloat(d.ph.toFixed(2)),
    temp: parseFloat(d.temp.toFixed(1)),
    do_: parseFloat(d.do_.toFixed(2)),
  }));

  const paramGrid: HeaderParam[] = [
    { k: "TEMP", v: `${tel.temp.toFixed(1)}°C`, color: S.amber },
    { k: "Vcc", v: `${tel.vcc.toFixed(2)}V`, color: S.blue },
    { k: "MODE", v: "STAB", color: S.blue },
    { k: "ARMED", v: "YES", color: S.green },
    { k: "STATUS", v: "ACT", color: S.green },
  ];


  return (
    <div style={{ fontFamily: "Inter, sans-serif", background: S.bgApp, width: "100vw", height: "100vh", display: "flex", flexDirection: "column", overflow: "hidden" }}>

      {/* HEADER */}
      <div style={{ background: S.bgHeader, height: "6vh", display: "flex", alignItems: "center", paddingInline: 12, gap: 12, flexShrink: 0, borderBottom: `1px solid #334155` }}>
        <span style={{ color: "#fff", fontSize: 13, fontFamily: "JetBrains Mono, monospace", fontWeight: 600, letterSpacing: "0.15em" }}>Ground Control</span>
        <Badge bg="#dcfce7" color="#16a34a">ARMED</Badge>
        <Badge bg="#dbeafe" color="#1d4ed8">STABILIZE</Badge>
        <Badge bg="#fee2e2" color="#dc2626"><span style={{ width: 6, height: 6, borderRadius: "50%", background: "#dc2626", display: "inline-block" }} />REC</Badge>
        <div style={{ width: 1, height: 24, background: "#334155", marginInline: 4 }} />

        <div style={{ display: "flex", gap: 14 }}>
          {[
            { l: "DEPTH", v: `${tel.depth.toFixed(1)}m` },
            { l: "HEADING", v: `${tel.heading}°` },
            { l: "BATT", v: `${tel.battery.toFixed(0)}%` },
          ].map(({ l, v }) => (
            <div key={l} style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 8, color: "#64748b", letterSpacing: "0.08em", textTransform: "uppercase" }}>{l}</span>
              <span style={{ fontSize: 12, color: "#fff", fontFamily: "JetBrains Mono, monospace", fontWeight: 500 }}>{v}</span>
            </div>
          ))}
        </div>

        {/* Signal params moved here (yellow values) */}
        <div style={{ display: "flex", gap: 10, marginLeft: 8 }}>
          {paramGrid.map(({ k, v, color }) => (
            <div key={k} style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontSize: 8, color: "#64748b", letterSpacing: "0.08em", textTransform: "uppercase" }}>{k}</span>
              <span style={{ fontSize: 12, color: color === S.red ? "#fbbf24" : "#fbbf24", fontFamily: "JetBrains Mono, monospace", fontWeight: 600 }}>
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
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 280px", gridTemplateRows: "1fr", flex: "0 0 60vh", gap: 8, padding: 8, paddingBottom: 0 }}>

        {/* CAM 1 */}
        <Panel>
          <WebRtcCamPanel camId="cam1" baseUrl="http://blueos-avahi.local:8889" />
        </Panel>

        {/* CAM 2 */}
        <Panel>
          <WebRtcCamPanel camId="cam2" baseUrl="http://blueos-avahi.local:8889" />
        </Panel>

        {/* RIGHT COLUMN: Telemetry + Sensors */}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {/* TELEMETRY */}
          <Panel style={{ flex: 1, display: "flex", flexDirection: "column", padding: 12, gap: 10, overflow: "hidden" }}>
            {/* Gauges */}
            <div>
              {label("Gauges")}
              <div
                style={{
                  marginTop: 4,
                  display: "grid",
                  gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                  gap: 8,
                  alignItems: "start",
                  minWidth: 0,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <ArcGauge value={tel.battery} max={100} color={S.green} label="Battery" unit="%" sub={`${tel.voltage.toFixed(1)}V`} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <ArcGauge value={tel.depth} max={100} color={S.blue} label="Depth" unit="m" />
                </div>
                <div style={{ minWidth: 0 }}>
                  <ArcGauge value={tel.speed} max={15} color={S.purple} label="Speed" unit="m/s" />
                </div>
              </div>
            </div>

            <div style={{ height: 1, background: S.border }} />

            {/* Attitude */}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {label("Attitude")}
              <div style={{ marginTop: 4, display: "flex", gap: 8, alignItems: "center", justifyContent: "center" }}>
                <MissionPlannerAttitudeIndicator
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
            </div>

            <div style={{ height: 1, background: S.border }} />

            {/* Signal
            <div style={{ display: "flex", gap: 8 }}>
              {label("Signal")}
            </div> */}
            {/* <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <SignalBars rssi={tel.rssi} />
            </div> */}
          </Panel>

          {/* SENSORS */}
          <Panel style={{ flex: 1, padding: 8, overflow: "hidden" }}>
            {label("Water Quality Sensors")}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, marginTop: 6 }}>
              <SensorCard label="pH" value={tel.ph} unit="" color={S.purple} min={0} max={14} normalMin={6.5} normalMax={8.5} />
              <SensorCard label="Temperature" value={tel.temp} unit="°C" color={S.amber} min={0} max={50} normalMin={10} normalMax={35} />
              <SensorCard label="Conductivity" value={tel.conductivity} unit="mS/cm" color={S.blue} min={0} max={10} normalMin={0.5} normalMax={5} />
              <SensorCard label="TDS" value={tel.tds} unit="ppm" color={S.green} min={0} max={2000} normalMin={100} normalMax={1500} decimals={0} />
              {/* <SensorCard label="DO" value={tel.do_} unit="mg/L" color={S.teal} min={0} max={15} normalMin={5} normalMax={12} />
              <SensorCard label="ORP" value={tel.orp} unit="mV" color={S.orange} min={0} max={500} normalMin={200} normalMax={400} decimals={0} />
              <SensorCard label="Turbidity" value={tel.turbidity} unit="NTU" color={S.gray} min={0} max={100} normalMin={0} normalMax={50} /> */}
              <SensorCard label="Sonar" value={tel.sonar} unit="m" color={S.red} min={0} max={15} normalMin={1.5} normalMax={15} />
            </div>
          </Panel>
        </div>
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

        {/* DEPTH PLOT */}
        <Panel style={{ padding: 8 }}>
          {label("Depth vs Time")}
          <ResponsiveContainer width="100%" height="85%">
            <AreaChart data={depthData} margin={{ top: 4, right: 4, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="depthGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={S.blue} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={S.blue} stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="t" hide />
              <YAxis
                reversed
                domain={[depthExtents.min, depthExtents.max]}
                tick={{ fontSize: 8, fill: S.textHint }}
                tickFormatter={(v: number) => v.toFixed(1)}
              />
              <Area type="monotone" dataKey="depth" stroke={S.blue} strokeWidth={2} fill="url(#depthGrad)" dot={false} isAnimationActive={false} />
            </AreaChart>
          </ResponsiveContainer>
        </Panel>

        {/* 3D TRAJECTORY */}
        <Panel style={{ overflow: "hidden" }}>
          <ThreeTrajectory trajectory={tel.trajectory} />
        </Panel>

        {/* SENSOR TRENDS */}
        <Panel style={{ padding: 8 }}>
          {label("Sensor Trends")}
          <div style={{ display: "flex", gap: 8, marginTop: 2, marginBottom: 2 }}>
            {[{ color: S.purple, l: "pH" }, { color: S.amber, l: "Temp" }, { color: S.teal, l: "DO" }].map(({ color, l }) => (
              <div key={l} style={{ display: "flex", alignItems: "center", gap: 3 }}>
                <div style={{ width: 8, height: 3, background: color, borderRadius: 2 }} />
                <span style={{ fontSize: 8, color: S.textMuted, fontFamily: "Inter, sans-serif" }}>{l}</span>
              </div>
            ))}
          </div>
          <ResponsiveContainer width="100%" height="75%">
            <LineChart data={sensorData} margin={{ top: 0, right: 4, left: -24, bottom: 0 }}>
              <XAxis dataKey="t" hide />
              <YAxis tick={{ fontSize: 8, fill: S.textHint }} />
              <Line type="monotone" dataKey="ph" stroke={S.purple} strokeWidth={1.5} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="temp" stroke={S.amber} strokeWidth={1.5} dot={false} isAnimationActive={false} />
              <Line type="monotone" dataKey="do_" stroke={S.teal} strokeWidth={1.5} dot={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </Panel>
      </div>

      {/* STATUS BAR */}
      <div style={{ background: S.bgCard, borderTop: `1.5px solid ${S.border}`, height: "4vh", display: "flex", alignItems: "center", paddingInline: 12, gap: 16, flexShrink: 0 }}>
        <span style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace", color: tel.connected ? S.green : S.red }}>
          {tel.connected ? "● WS MAVLINK LIVE" : "○ WS MAVLINK OFFLINE"}
        </span>
        {/* <span style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace", color: S.green }}>● SERIAL ws://localhost:8765</span> */}
        {/* <span style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace", color: S.textMuted }}>PACKETS {tel.packets.toLocaleString()}</span> */}
        {/* <span style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace", color: S.textMuted }}>POINTS {tel.points.toLocaleString()} logged</span> */}
        <span style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace", color: S.textMuted }}>LOG SIZE {tel.logSize.toFixed(1)} MB</span>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <button
            onClick={toggleRecording}
            style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace", background: "transparent", border: `1.5px solid ${recording ? S.red : S.green}`, borderRadius: 4, padding: "2px 10px", cursor: "pointer", color: recording ? S.red : S.green }}
          >
            {recording ? "■ STOP REC" : "● START REC"}
          </button>
          <button
            onClick={exportCsv}
            disabled={logRef.current.length === 0}
            style={{ fontSize: 10, fontFamily: "JetBrains Mono, monospace", background: "transparent", border: `1.5px solid ${S.blue}`, borderRadius: 4, padding: "2px 10px", cursor: logRef.current.length === 0 ? "not-allowed" : "pointer", color: S.blue, opacity: logRef.current.length === 0 ? 0.4 : 1 }}
          >
            ↓ EXPORT CSV
          </button>
        </div>
      </div>
    </div>
  );
}
