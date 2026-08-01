// Telemetry hook - reads from MAVLink WebSocket
import { useEffect, useRef, useState } from "react";

export type AlertSeverity = "warning" | "error" | "critical";

export interface TelemetryAlert {
  id: string;
  ts: number;
  severity: AlertSeverity;
  text: string;
}

export type InsStatus = "gps_locked" | "dead_reckoning" | "coasting" | "init";

export interface TelemetryState {
  connected: boolean;
  battery: number;
  voltage: number;
  depth: number;
  speed: number;
  roll: number;
  pitch: number;
  yaw: number;
  climb: number;
  throttle: number;
  rssi: number;
  dropRate: number;
  commErr: number;
  vcc: number;
  ph: number;
  temp: number;
  conductivity: number;
  tds: number;
  do_: number;
  orp: number;
  turbidity: number;
  sonar: number;
  lat: number;
  lon: number;
  missionTime: number;
  heading: number;
  packets: number;
  points: number;
  logSize: number;
  vehicleMode: string;
  armed: boolean;
  alerts: TelemetryAlert[];
  depthHistory: { t: number; depth: number }[];
  sensorHistory: { t: number; ph: number; temp: number; do_: number }[];
  trajectory: { x: number; y: number; z: number }[];
  velx: number;
  vely: number;
  velz: number;
  calcPosX: number;
  calcPosY: number;
  calcPosZ: number;
  /** INS (Inertial Navigation System) fusion state */
  ins: {
    /** Current fusion status */
    status: InsStatus;
    /** Dead-reckoned position (local NED frame, meters from anchor) */
    drX: number;
    drY: number;
    drZ: number;
    /** GPS-fused position (local NED frame, meters from anchor) */
    posX: number;
    posY: number;
    posZ: number;
    /** GPS-fused lat/lon */
    lat: number;
    lon: number;
    /** Position uncertainty radius (meters) — grows during GPS loss */
    uncertainty: number;
    /** Time since last GPS fix (seconds) */
    gpsAge: number;
    /** GPS satellite count */
    satellites: number;
    /** GPS fix type (0=none, 2=2D, 3=3D, 4=DGPS, 5=RTK) */
    fixType: number;
  };
}

const INIT: TelemetryState = {
  connected: false,
  battery: 83, voltage: 14.8, depth: 12.4, speed: 0.7,
  roll: -2.1, pitch: 1.4, yaw: 247.3, climb: -0.3, throttle: 42,
  rssi: 87, dropRate: 0.2, commErr: 0, vcc: 5.02,
  ph: 7.4, temp: 24.2, conductivity: 1.8, tds: 890, do_: 6.8,
  orp: 312, turbidity: 3.4, sonar: 4.2,
  lat: 12.384, lon: 77.002, missionTime: 754, heading: 247,
  packets: 14832, points: 2401, logSize: 1.2,
  vehicleMode: "MODE", armed: false, alerts: [],
  depthHistory: [], sensorHistory: [], trajectory: [],
  velx: 0, vely: 0, velz: 0, calcPosX: 0, calcPosY: 0, calcPosZ: 0,
  ins: {
    status: "init",
    drX: 0, drY: 0, drZ: 0,
    posX: 0, posY: 0, posZ: 0,
    lat: 12.384, lon: 77.002,
    uncertainty: 0,
    gpsAge: 0,
    satellites: 0,
    fixType: 0,
  },
};

// Use WS URL from window.__MAVLINK_WS_URL if set by useRC, otherwise default
const getWsUrl = () => {
  if (typeof window !== 'undefined' && (window as any).__MAVLINK_WS_URL) {
    return (window as any).__MAVLINK_WS_URL;
  }
  return (import.meta as any)?.env?.VITE_MAVLINK_WS_URL?.toString()?.trim() 
    || "ws://192.168.2.2/mavlink2rest/ws/mavlink";
};

type PartialTelemetry = Partial<Omit<TelemetryState, "depthHistory" | "sensorHistory" | "trajectory" | "alerts" | "calcPosX" | "calcPosY" | "calcPosZ" | "ins">>;

export function useTelemetry() {
  const [state, setState] = useState<TelemetryState>(INIT);
  const tick = useRef(0);
  const depthEmaRef = useRef<number | null>(null);
  const depthStartMsRef = useRef<number | null>(null);
  const DEPTH_EMA_ALPHA = 0.25;
  const depthRawWindowRef = useRef<number[]>([]);
  const DEPTH_MEDIAN_WINDOW = 9;
  const lastDepthForPlotRef = useRef<number | null>(null);
  const MAX_DEPTH_DELTA_PER_SAMPLE = 0.8;
  const systemStartMsRef = useRef<number | null>(null);
  const lastVelRef = useRef<{ vx: number; vy: number; vz: number }>({ vx: 0, vy: 0, vz: 0 });

  // ---- INS navigation state ----
  const insRef = useRef({
    drX: 0, drY: 0, drZ: 0,          // dead-reckoned position (NED, m)
    posX: 0, posY: 0, posZ: 0,        // GPS-fused position (NED, m)
    lat: 12.384, lon: 77.002,          // GPS-fused lat/lon
    uncertainty: 1,                     // position uncertainty (m)
    gpsAge: 0,                          // seconds since last GPS fix
    satellites: 0,
    fixType: 0,
    status: "init" as InsStatus,
    lastGpsTime: 0,                     // timestamp of last GPS fix
    anchorLat: 12.384, anchorLon: 77.002,
    lastVelUpdate: Date.now(),          // for velocity integration delta-t
  });

  /** Convert degrees to radians */
  const deg2rad = (d: number) => (d * Math.PI) / 180;

  /** Compute approximate NED (in meters) from lat/lon difference relative to anchor */
  const latLonToNed = (lat: number, lon: number, anchorLat: number, anchorLon: number) => {
    const dlat = deg2rad(lat - anchorLat);
    const dlon = deg2rad(lon - anchorLon);
    const avgLat = deg2rad((lat + anchorLat) / 2);
    const x = dlon * 6371000 * Math.cos(avgLat); // East (m)
    const y = dlat * 6371000;                      // North (m)
    return { x, y };
  };

  /** Convert NED position back to lat/lon */
  const nedToLatLon = (x: number, y: number, anchorLat: number, anchorLon: number) => {
    const avgLat = deg2rad(anchorLat);
    const dlat = y / 6371000;
    const dlon = x / (6371000 * Math.cos(avgLat));
    return {
      lat: anchorLat + (dlat * 180) / Math.PI,
      lon: anchorLon + (dlon * 180) / Math.PI,
    };
  };

  const medianOf = (arr: number[]) => {
    if (arr.length === 0) return null;
    const sorted = [...arr].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)];
  };

  const quantize1dp = (v: number) => Math.round(v * 10) / 10;
  const latestRef = useRef<PartialTelemetry>({});
  const seqWindowRef = useRef<number[]>([]);
  const signalWindowStartRef = useRef<number>(Date.now());
  const mavPacketsReceivedRef = useRef<number>(0);

  const toSeqWindow = () => {
    const now = Date.now();
    if (now - signalWindowStartRef.current > 5000) {
      signalWindowStartRef.current = now;
      seqWindowRef.current = [];
    }
  };

  const computePacketLossPct = (seqHistory: number[], windowStartMs: number, nowMs: number): number | null => {
    if (seqHistory.length < 2) return null;
    const uniqueSorted = [...new Set(seqHistory)].sort((a, b) => a - b);
    let missing = 0;
    for (let i = 1; i < uniqueSorted.length; i++) {
      const gap = uniqueSorted[i] - uniqueSorted[i - 1] - 1;
      if (gap > 0) missing += gap;
    }
    const received = uniqueSorted.length;
    return received + missing > 0 ? (missing / (received + missing)) * 100 : 0;
  };

  const pushAlert = (severity: AlertSeverity, text: string) => {
    setState((prev) => {
      const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const nextAlerts = [...prev.alerts, { id, ts: Date.now(), severity, text }].slice(-8);
      return { ...prev, alerts: nextAlerts };
    });
  };

  const getMavMsg = (parsed: any) => {
    const message = parsed?.message ?? parsed?.payload ?? parsed;
    const header = parsed?.header ?? parsed?.message?.header ?? parsed?.payload?.header;
    const type = message?.type ?? parsed?.type;
    return { type: typeof type === "string" ? type : undefined, msg: message, header };
  };

  const decodeMavToPatch = (parsed: any): { patch: PartialTelemetry; seq?: number } => {
    const { type, msg, header } = getMavMsg(parsed);
    const patch: PartialTelemetry = {};
    let seq: number | undefined = undefined;

    if (typeof header?.sequence === "number" && Number.isFinite(header.sequence)) {
      seq = header.sequence;
    }

    if (!type || !msg || typeof msg !== "object") return { patch, seq };

    switch (type) {
      case "GLOBAL_POSITION_INT":
        if (typeof msg.lat === "number" && typeof msg.lon === "number") {
          const scale = Math.abs(msg.lat) > 1e3 ? 1e7 : 1;
          patch.lat = msg.lat / scale;
          patch.lon = msg.lon / scale;
        }
        if (typeof msg.relative_alt === "number") {
          const d = -msg.relative_alt / 1000;
          if (d > 0) patch.depth = d;
        }
        if (typeof msg.hdg === "number") patch.heading = msg.hdg / 100;
        if (typeof msg.vx === "number") patch.velx = msg.vx / 100;
        if (typeof msg.vy === "number") patch.vely = msg.vy / 100;
        if (typeof msg.vz === "number") patch.velz = msg.vz / 100;
        break;

      case "GPS_RAW_INT":
        if (typeof msg.lat === "number" && typeof msg.lon === "number") {
          const scale = Math.abs(msg.lat) > 1e3 ? 1e7 : 1;
          patch.lat = msg.lat / scale;
          patch.lon = msg.lon / scale;
        }
        if (typeof msg.satellites_visible === "number") patch.rssi = msg.satellites_visible;
        break;

      case "VFR_HUD":
        if (typeof msg.groundspeed === "number") patch.speed = msg.groundspeed;
        if (typeof msg.heading === "number") patch.heading = msg.heading;
        if (typeof msg.alt === "number" && -msg.alt > 0) patch.depth = -msg.alt;
        break;

      case "ATTITUDE":
        const toDegMaybe = (v: number) => Math.abs(v) <= Math.PI * 4 ? (v * 180) / Math.PI : v;
        if (typeof msg.roll === "number") patch.roll = toDegMaybe(msg.roll);
        if (typeof msg.pitch === "number") patch.pitch = toDegMaybe(msg.pitch);
        if (typeof msg.yaw === "number") patch.yaw = toDegMaybe(msg.yaw);
        break;

      case "AHRS2":
        const toDegMaybe2 = (v: number) => Math.abs(v) <= Math.PI * 4 ? (v * 180) / Math.PI : v;
        if (typeof msg.roll === "number") patch.roll = toDegMaybe2(msg.roll);
        if (typeof msg.pitch === "number") patch.pitch = toDegMaybe2(msg.pitch);
        if (typeof msg.yaw === "number") patch.yaw = toDegMaybe2(msg.yaw);
        if (typeof msg.altitude === "number") patch.depth = Math.abs(msg.altitude);
        break;

      case "SYS_STATUS":
        if (typeof msg.battery_remaining === "number") patch.battery = msg.battery_remaining;
        if (typeof msg.voltage_battery === "number") {
          patch.voltage = msg.voltage_battery > 1000 ? msg.voltage_battery / 1000 : msg.voltage_battery;
        }
        break;

      case "BATTERY_STATUS":
        if (typeof msg.battery_remaining === "number" && msg.battery_remaining !== -1) {
          patch.battery = msg.battery_remaining;
        }
        if (Array.isArray(msg.voltages)) {
          const sumMv = msg.voltages.reduce((a: number, v: number) => a + (v === 65535 ? 0 : v), 0);
          if (sumMv > 0) patch.voltage = sumMv / 1000;
        }
        break;

      case "HEARTBEAT":
        if (typeof msg.base_mode === "number") patch.armed = (msg.base_mode & 128) !== 0;
        if (typeof msg.custom_mode === "number") patch.vehicleMode = `CUSTOM(${msg.custom_mode})`;
        if (typeof msg.system_status === "number") patch.vehicleMode = patch.vehicleMode ?? `SYS(${msg.system_status})`;
        if (typeof msg.type === "string") patch.vehicleMode = patch.vehicleMode ?? msg.type;
        break;

      case "NAMED_VALUE_FLOAT":
        const rawName = msg.name;
        let nameStr = typeof rawName === "string" ? rawName : Array.isArray(rawName) ? String.fromCharCode(...rawName) : "";
        nameStr = nameStr.replace(/\0/g, "").trim();
        if (nameStr && typeof msg.value === "number" && Number.isFinite(msg.value)) {
          const v = msg.value, n = nameStr.toLowerCase();
          if (n.includes("ph")) patch.ph = v;
          else if (n.includes("temp")) patch.temp = v;
          else if (n === "do" || n.includes("oxygen") || n.includes("dissolved")) patch.do_ = v;
          else if (n.includes("conduct") || n.includes("ec")) patch.conductivity = v;
          else if (n === "tds" || n.includes("tds")) patch.tds = v;
          else if (n.includes("orp")) patch.orp = v;
          else if (n.includes("turb")) patch.turbidity = v;
          else if (n.includes("sonar") || n.includes("range") || n.includes("distance")) patch.sonar = v;
        }
        break;

      case "STATUSTEXT":
        let textStr = typeof msg.text === "string" ? msg.text : Array.isArray(msg.text) ? String.fromCharCode(...msg.text) : "";
        textStr = textStr.replace(/\0/g, "").trim();
        if (textStr) {
          const sev = textStr.toLowerCase().includes("critical") || textStr.toLowerCase().includes("fatal") ? "critical"
            : textStr.toLowerCase().includes("error") || textStr.toLowerCase().includes("err") ? "error" : "warning";
          pushAlert(sev, textStr);
        }
        break;
    }
    return { patch, seq };
  };

/**
   * INS update: dead-reckoning velocity integration + GPS complementary fusion.
   * Called every time we have a depth update (i.e., ~10 Hz).
   */
  const updateIns = (latGps: number | undefined, lonGps: number | undefined, velx: number, vely: number, velz: number) => {
    const now = Date.now();
    const dt = Math.min((now - insRef.current.lastVelUpdate) / 1000, 0.5); // cap at 500ms
    insRef.current.lastVelUpdate = now;

    const ins = insRef.current;

    // ---- 1. Dead-reckoning: integrate velocity in NED frame ----
    // vx = East velocity (m/s), vy = North velocity (m/s), vz = Down velocity (m/s)
    ins.drX += velx * dt;
    ins.drY += vely * dt;
    ins.drZ += velz * dt;

    // ---- 2. GPS fusion (complementary filter) ----
    const hasGps = typeof latGps === "number" && Number.isFinite(latGps)
      && typeof lonGps === "number" && Number.isFinite(lonGps)
      && Math.abs(latGps) > 0.01; // non-zero

    if (hasGps) {
      // Convert GPS lat/lon to NED relative to anchor
      const ned = latLonToNed(latGps!, lonGps!, ins.anchorLat, ins.anchorLon);

      // Complementary filter: blend GPS position with dead-reckoned position
      // GPS weight = 0.95 (strong GPS), DR weight = 0.05 (avoid jitter)
      // When GPS is fresh, weight is high; when GPS is lost, weight decays
      const gpsWeight = Math.max(0.05, 0.95 - ins.gpsAge * 0.005); // decays over ~190s
      const drWeight = 1 - gpsWeight;

      ins.posX = gpsWeight * ned.x + drWeight * ins.drX;
      ins.posY = gpsWeight * ned.y + drWeight * ins.drY;
      ins.posZ = gpsWeight * 0 + drWeight * ins.drZ; // depth from pressure sensor, not GPS

      // Update GPS-fused lat/lon
      const fused = nedToLatLon(ins.posX, ins.posY, ins.anchorLat, ins.anchorLon);
      ins.lat = fused.lat;
      ins.lon = fused.lon;

      // Reset GPS age and reduce uncertainty
      ins.gpsAge = 0;
      ins.uncertainty = Math.max(0.5, ins.uncertainty * 0.9); // shrink uncertainty
      ins.lastGpsTime = now;
      ins.status = "gps_locked";
    } else {
      // No GPS: propagate dead-reckoned position
      ins.gpsAge += dt;
      ins.posX = ins.drX;
      ins.posY = ins.drY;
      ins.posZ = ins.drZ;

      // Update lat/lon from dead-reckoned position
      const fused = nedToLatLon(ins.posX, ins.posY, ins.anchorLat, ins.anchorLon);
      ins.lat = fused.lat;
      ins.lon = fused.lon;

      // Grow uncertainty over time (drift ~ 1% of distance traveled)
      const drift = Math.sqrt(ins.drX * ins.drX + ins.drY * ins.drY) * 0.01;
      ins.uncertainty = Math.max(0.5, ins.uncertainty + drift * dt + 0.05 * dt);

      // Update status based on GPS age
      if (ins.gpsAge > 30) {
        ins.status = "dead_reckoning";
      } else if (ins.gpsAge > 5) {
        ins.status = "coasting";
      } else if (ins.status === "init") {
        ins.status = "coasting";
      }
    }
  };

  const pushHistoriesFromLatest = (tSec: number, depthRaw: number) => {
    const latest = latestRef.current;
    const depthVal = depthRaw, latVal = latest.lat, lonVal = latest.lon;
    const phVal = latest.ph, tempVal = latest.temp, doVal = latest.do_;
    const velxVal = latest.velx, velyVal = latest.vely, velzVal = latest.velz;

    if (typeof depthVal !== "number" || !Number.isFinite(depthVal)) return;

    if (systemStartMsRef.current === null) systemStartMsRef.current = Date.now();
    const timeSinceStartSec = (Date.now() - systemStartMsRef.current) / 1000;

    // Update last velocity refs
    if (typeof velxVal === "number" && Number.isFinite(velxVal)) lastVelRef.current.vx = velxVal;
    if (typeof velyVal === "number" && Number.isFinite(velyVal)) lastVelRef.current.vy = velyVal;
    if (typeof velzVal === "number" && Number.isFinite(velzVal)) lastVelRef.current.vz = velzVal;

    // ---- INS update ----
    updateIns(latVal, lonVal, lastVelRef.current.vx, lastVelRef.current.vy, lastVelRef.current.vz);

    // Get fused INS position for trajectory
    const ins = insRef.current;

    // Robust depth filtering
    const nextRawWindow = [...depthRawWindowRef.current, depthVal].slice(-DEPTH_MEDIAN_WINDOW);
    depthRawWindowRef.current = nextRawWindow;
    const median = medianOf(nextRawWindow) ?? depthVal;
    const last = lastDepthForPlotRef.current;
    let clamped = median;
    if (last !== null && Number.isFinite(last)) {
      const delta = median - last;
      clamped = last + Math.max(-MAX_DEPTH_DELTA_PER_SAMPLE, Math.min(MAX_DEPTH_DELTA_PER_SAMPLE, delta));
    }
    lastDepthForPlotRef.current = clamped;
    const clampedQ = quantize1dp(clamped);
    if (depthEmaRef.current === null) depthEmaRef.current = clampedQ;
    else depthEmaRef.current = quantize1dp(DEPTH_EMA_ALPHA * clampedQ + (1 - DEPTH_EMA_ALPHA) * depthEmaRef.current);

    const depthSmoothed = depthEmaRef.current as number;

    setState((prev) => {
      const nextBase: TelemetryState = { ...prev, ...(latest as any) };
      const nextDepthHistory = [...prev.depthHistory.slice(-119), { t: tSec, depth: depthSmoothed }];

      const hasSensor = typeof phVal === "number" && Number.isFinite(phVal)
        && typeof tempVal === "number" && Number.isFinite(tempVal)
        && typeof doVal === "number" && Number.isFinite(doVal);

      const nextSensorHistory = hasSensor
        ? [...prev.sensorHistory.slice(-119), { t: tSec, ph: phVal as number, temp: tempVal as number, do_: doVal as number }]
        : prev.sensorHistory;

      // Use INS-fused position for trajectory
      const nextTrajectory = [
        ...prev.trajectory.slice(-299),
        { x: ins.posX, y: -quantize1dp(depthVal), z: ins.posY },
      ];

      return {
        ...nextBase,
        depthHistory: nextDepthHistory,
        sensorHistory: nextSensorHistory,
        trajectory: nextTrajectory,
        calcPosX: ins.posX,
        calcPosY: ins.posY,
        calcPosZ: ins.posZ,
        lat: ins.lat,
        lon: ins.lon,
        ins: {
          status: ins.status,
          drX: quantize1dp(ins.drX),
          drY: quantize1dp(ins.drY),
          drZ: quantize1dp(ins.drZ),
          posX: quantize1dp(ins.posX),
          posY: quantize1dp(ins.posY),
          posZ: quantize1dp(ins.posZ),
          lat: ins.lat,
          lon: ins.lon,
          uncertainty: Math.round(ins.uncertainty * 10) / 10,
          gpsAge: Math.round(ins.gpsAge * 10) / 10,
          satellites: ins.satellites,
          fixType: ins.fixType,
        },
      };
    });
  };

  useEffect(() => {
    let ws: WebSocket | null = null;
    let shouldReconnect = true;
    let reconnectDelayMs = 1000;

    const connect = () => {
      ws = new WebSocket(getWsUrl());

      ws.onopen = () => {
        reconnectDelayMs = 1000;
        latestRef.current = {};
        seqWindowRef.current = [];
        signalWindowStartRef.current = Date.now();
        mavPacketsReceivedRef.current = 0;
        depthEmaRef.current = null;
        depthStartMsRef.current = null;
        setState((prev) => ({ ...prev, connected: true }));
      };

      ws.onmessage = (ev) => {
        let parsed: any;
        try { parsed = JSON.parse(ev.data); } catch { return; }

        toSeqWindow();
        const { patch, seq } = decodeMavToPatch(parsed);

        if (typeof seq === "number" && Number.isFinite(seq)) {
          mavPacketsReceivedRef.current += 1;
          seqWindowRef.current.push(seq);
          const now = Date.now();
          const lossPct = computePacketLossPct(seqWindowRef.current, signalWindowStartRef.current, now);
          if (lossPct !== null) {
            latestRef.current = { ...latestRef.current, dropRate: Math.max(0, Math.min(100, lossPct)), commErr: Math.max(0, Math.min(100, lossPct)) } as PartialTelemetry;
          }
        }

        if (Object.keys(patch).length > 0) {
          latestRef.current = { ...latestRef.current, ...patch };
        }

        if (Object.keys(patch).length === 0 && !(typeof seq === "number" && Number.isFinite(seq))) return;

        if (typeof patch.depth === "number" && Number.isFinite(patch.depth)) {
          tick.current += 1;
          if (depthStartMsRef.current === null) depthStartMsRef.current = Date.now();
          const tSec = (Date.now() - depthStartMsRef.current) / 1000;
          pushHistoriesFromLatest(tSec, patch.depth as number);
        }
      };

      ws.onclose = (ev) => {
        ws = null;
        setState((prev) => ({ ...prev, connected: false }));
        if (!shouldReconnect) return;
        setTimeout(() => {
          if (!shouldReconnect) return;
          reconnectDelayMs = Math.min(8000, reconnectDelayMs * 1.5);
          connect();
        }, reconnectDelayMs);
      };

      ws.onerror = () => { };
    };

    connect();
    return () => { shouldReconnect = false; if (ws) ws.close(); };
  }, []);

  return state;
}