import { useEffect, useRef, useState } from "react";

export type AlertSeverity = "warning" | "error" | "critical";

export interface TelemetryAlert {
  id: string;
  ts: number;
  severity: AlertSeverity;
  text: string;
}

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
}

const INIT: TelemetryState = {
  connected: false,

  battery: 83,
  voltage: 14.8,
  depth: 12.4,
  speed: 0.7,
  roll: -2.1,
  pitch: 1.4,
  yaw: 247.3,
  climb: -0.3,
  throttle: 42,
  rssi: 87,
  dropRate: 0.2,
  commErr: 0,
  vcc: 5.02,
  ph: 7.4,
  temp: 24.2,
  conductivity: 1.8,
  tds: 890,
  do_: 6.8,
  orp: 312,
  turbidity: 3.4,
  sonar: 4.2,
  lat: 12.384,
  lon: 77.002,
  missionTime: 754,
  heading: 247,
  packets: 14832,
  points: 2401,
  logSize: 1.2,

  vehicleMode: "MODE",
  armed: false,
  alerts: [],

  depthHistory: [],
  sensorHistory: [],
  trajectory: [],
};

const WS_URL =
  (import.meta as any)?.env?.VITE_MAVLINK_WS_URL?.toString()?.trim() ||
  "ws://192.168.2.2/mavlink2rest/ws/mavlink";

type PartialTelemetry = Partial<
  Omit<TelemetryState, "depthHistory" | "sensorHistory" | "trajectory" | "alerts">
>;

export function useTelemetry() {
  const [state, setState] = useState<TelemetryState>(INIT);

  // Helps keep a monotonically increasing tick, but our depth plot time uses a fixed origin.
  const tick = useRef(0);

  // Depth plot:
  // - time origin fixed to first depth sample
  // - robust filtering (median + rate limiting) then EMA
  const depthEmaRef = useRef<number | null>(null);
  const depthStartMsRef = useRef<number | null>(null);
  const DEPTH_EMA_ALPHA = 0.25;

  // Median filter: suppress single-sample spikes.
  const depthRawWindowRef = useRef<number[]>([]);
  const DEPTH_MEDIAN_WINDOW = 9; // odd number preferred

  // Rate limit: clamp max depth jump per plotted sample.
  const lastDepthForPlotRef = useRef<number | null>(null);
  const MAX_DEPTH_DELTA_PER_SAMPLE = 0.8; // meters per depth update

  const medianOf = (arr: number[]) => {
    if (arr.length === 0) return null;
    const sorted = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted[mid];
  };

  const quantize1dp = (v: number) => Math.round(v * 10) / 10;

  // Latest decoded values (partial patches get merged into this cache).
  const latestRef = useRef<PartialTelemetry>({});

  // --- MAVLink sequence metrics (packet rate/loss approximation) ---
  const seqWindowRef = useRef<number[]>([]);
  const signalWindowStartRef = useRef<number>(Date.now());
  const mavPacketsReceivedRef = useRef<number>(0);
  const lastCommErrRef = useRef<number>(0);

  const toSeqWindow = () => {
    const now = Date.now();
    if (now - signalWindowStartRef.current > 5000) {
      signalWindowStartRef.current = now;
      seqWindowRef.current = [];
    }
  };

  const computePacketLossPct = (seqHistory: number[], windowStartMs: number, nowMs: number): number | null => {
    if (seqHistory.length < 2 || nowMs <= windowStartMs) return null;

    const uniqueSorted = [...new Set(seqHistory)].sort((a, b) => a - b);

    let missing = 0;
    for (let i = 1; i < uniqueSorted.length; i++) {
      const gap = uniqueSorted[i] - uniqueSorted[i - 1] - 1;
      if (gap > 0) missing += gap;
    }
    const received = uniqueSorted.length;
    const lossPct = received + missing > 0 ? (missing / (received + missing)) * 100 : 0;
    return lossPct;
  };

  const pushAlert = (severity: AlertSeverity, text: string) => {
    setState((prev) => {
      const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      const nextAlerts = [...prev.alerts, { id, ts: Date.now(), severity, text }].slice(-8);
      return { ...prev, alerts: nextAlerts };
    });
  };

  function getMavMsg(parsed: any): { type?: string; msg?: any; header?: any } {
    const message = parsed?.message ?? parsed?.payload ?? parsed;
    const header = parsed?.header ?? parsed?.message?.header ?? parsed?.payload?.header;
    const type = message?.type ?? parsed?.type;
    return { type: typeof type === "string" ? type : undefined, msg: message, header };
  }

  function decodeMavToPatch(parsed: any): { patch: PartialTelemetry; seq?: number } {
    const { type, msg, header } = getMavMsg(parsed);
    const patch: PartialTelemetry = {};
    let seq: number | undefined = undefined;

    if (typeof header?.sequence === "number" && Number.isFinite(header.sequence)) {
      seq = header.sequence;
    }

    if (!type || !msg || typeof msg !== "object") return { patch, seq };

    switch (type) {
      case "GLOBAL_POSITION_INT": {
        if (typeof msg.lat === "number" && typeof msg.lon === "number") {
          const rawLat = msg.lat;
          const rawLon = msg.lon;
          const scaleLat = Math.abs(rawLat) > 1e3 ? 1e7 : 1;
          const scaleLon = Math.abs(rawLon) > 1e3 ? 1e7 : 1;
          patch.lat = rawLat / scaleLat;
          patch.lon = rawLon / scaleLon;
        }
        // ArduSub: relative_alt is depth in mm, negative = below surface
        if (typeof msg.relative_alt === "number") {
          const d = -msg.relative_alt / 1000;
          if (d > 0) patch.depth = d;
        }
        if (typeof msg.hdg === "number") patch.heading = msg.hdg / 100;
        break;
      }

      case "GPS_RAW_INT": {
        if (typeof msg.lat === "number" && typeof msg.lon === "number") {
          const rawLat = msg.lat;
          const rawLon = msg.lon;
          const scaleLat = Math.abs(rawLat) > 1e3 ? 1e7 : 1;
          const scaleLon = Math.abs(rawLon) > 1e3 ? 1e7 : 1;
          patch.lat = rawLat / scaleLat;
          patch.lon = rawLon / scaleLon;
        }
        if (typeof msg.satellites_visible === "number") {
          patch.rssi = msg.satellites_visible;
        }
        break;
      }

      case "VFR_HUD": {
        if (typeof msg.groundspeed === "number") patch.speed = msg.groundspeed;
        if (typeof msg.heading === "number") patch.heading = msg.heading;
        // ArduSub: alt in VFR_HUD is depth in metres, negative = below surface
        if (typeof msg.alt === "number" && -msg.alt > 0) patch.depth = -msg.alt;
        break;
      }

      case "ATTITUDE": {
        const toDegMaybe = (radOrDeg: number) => {
          if (Math.abs(radOrDeg) <= Math.PI * 4) return (radOrDeg * 180) / Math.PI;
          return radOrDeg;
        };
        if (typeof msg.roll === "number") patch.roll = toDegMaybe(msg.roll);
        if (typeof msg.pitch === "number") patch.pitch = toDegMaybe(msg.pitch);
        if (typeof msg.yaw === "number") patch.yaw = toDegMaybe(msg.yaw);
        break;
      }

      case "AHRS2": {
        const toDegMaybe = (radOrDeg: number) => {
          if (Math.abs(radOrDeg) <= Math.PI * 4) return (radOrDeg * 180) / Math.PI;
          return radOrDeg;
        };
        if (typeof msg.roll === "number") patch.roll = toDegMaybe(msg.roll);
        if (typeof msg.pitch === "number") patch.pitch = toDegMaybe(msg.pitch);
        if (typeof msg.yaw === "number") patch.yaw = toDegMaybe(msg.yaw);
        if (typeof msg.altitude === "number") patch.depth = Math.abs(msg.altitude);
        break;
      }

      case "SYS_STATUS": {
        if (typeof msg.battery_remaining === "number") patch.battery = msg.battery_remaining;
        if (typeof msg.voltage_battery === "number") {
          patch.voltage = msg.voltage_battery > 1000 ? msg.voltage_battery / 1000 : msg.voltage_battery;
        }
        break;
      }

      case "BATTERY_STATUS": {
        if (typeof msg.battery_remaining === "number" && msg.battery_remaining !== -1) {
          patch.battery = msg.battery_remaining;
        }
        if (Array.isArray(msg.voltages)) {
          const arr = msg.voltages as number[];
          const sumMv = arr.reduce((a, v) => a + (v === 65535 ? 0 : v), 0);
          if (sumMv > 0) patch.voltage = sumMv / 1000;
        }
        break;
      }

      case "HEARTBEAT": {
        if (typeof msg.base_mode === "number") patch.armed = (msg.base_mode & 128) !== 0;
        if (typeof msg.custom_mode === "number") patch.vehicleMode = `CUSTOM(${msg.custom_mode})`;
        if (typeof msg.system_status === "number") patch.vehicleMode = patch.vehicleMode ?? `SYS(${msg.system_status})`;
        if (typeof msg.type === "string") patch.vehicleMode = patch.vehicleMode ?? msg.type;
        break;
      }

      case "NAMED_VALUE_FLOAT": {
        const rawName = msg.name;
        let nameStr = "";
        if (typeof rawName === "string") nameStr = rawName;
        else if (Array.isArray(rawName)) nameStr = String.fromCharCode(...rawName as number[]);
        nameStr = nameStr.replace(/\0/g, "").trim();

        if (nameStr && typeof msg.value === "number" && Number.isFinite(msg.value)) {
          const v = msg.value;
          const n = nameStr.toLowerCase();
          if (n.includes("ph")) patch.ph = v;
          else if (n.includes("temp")) patch.temp = v;
          else if (n === "do" || n.includes("oxygen") || n.includes("dissolved")) patch.do_ = v;
          else if (n.includes("conduct") || n.includes("ec")) patch.conductivity = v;
          else if (n === "tds" || n.includes("tds")) patch.tds = v;
          else if (n.includes("orp")) patch.orp = v;
          else if (n.includes("turb")) patch.turbidity = v;
          else if (n.includes("sonar") || n.includes("range") || n.includes("distance")) patch.sonar = v;
          else if (n.includes("water_flow") || n.includes("flow")) patch.sonar = patch.sonar ?? v;
        }
        break;
      }

      case "STATUSTEXT": {
        const textVal = msg.text;
        let textStr = "";
        if (typeof textVal === "string") textStr = textVal;
        else if (Array.isArray(textVal)) textStr = String.fromCharCode(...textVal as number[]);
        textStr = textStr.replace(/\0/g, "").trim();
        if (textStr) {
          const sev =
            textStr.toLowerCase().includes("critical") ||
            textStr.toLowerCase().includes("fatal") ||
            textStr.toLowerCase().includes("emergency")
              ? "critical"
              : textStr.toLowerCase().includes("error") || textStr.toLowerCase().includes("err")
                ? "error"
                : textStr.toLowerCase().includes("warn")
                  ? "warning"
                  : "warning";
          pushAlert(sev, textStr);
        }
        break;
      }

      default:
        break;
    }

    return { patch, seq };
  }

  const pushHistoriesFromLatest = (tSec: number, depthRaw: number) => {
    const latest = latestRef.current;

    const depthVal = depthRaw;
    const latVal = latest.lat;
    const lonVal = latest.lon;

    const phVal = latest.ph;
    const tempVal = latest.temp;
    const doVal = latest.do_;

    const hasDepth = typeof depthVal === "number" && Number.isFinite(depthVal);
    if (!hasDepth) return;

    // --- Robust depth filtering for plotting ---
    // 1) Update raw window
    const nextRawWindow = [...depthRawWindowRef.current, depthVal].slice(-DEPTH_MEDIAN_WINDOW);
    depthRawWindowRef.current = nextRawWindow;

    // 2) Median to kill spikes
    const median = medianOf(nextRawWindow);
    const medianFiltered = median ?? depthVal;

    // 3) Rate limit to avoid sudden jumps affecting the curve/extents
    const last = lastDepthForPlotRef.current;
    let clamped = medianFiltered;
    if (last !== null && Number.isFinite(last)) {
      const delta = medianFiltered - last;
      const clampedDelta = Math.max(-MAX_DEPTH_DELTA_PER_SAMPLE, Math.min(MAX_DEPTH_DELTA_PER_SAMPLE, delta));
      clamped = last + clampedDelta;
    }
    lastDepthForPlotRef.current = clamped;

    // 4) EMA (still smooth, but now on the robust/clamped signal)
    const clampedQ = quantize1dp(clamped);
    if (depthEmaRef.current === null) depthEmaRef.current = clampedQ;
    else depthEmaRef.current = quantize1dp(DEPTH_EMA_ALPHA * clampedQ + (1 - DEPTH_EMA_ALPHA) * depthEmaRef.current);

    const depthSmoothed = depthEmaRef.current as number;

    setState((prev) => {
      const nextBase: TelemetryState = { ...prev, ...(latest as any) };

      // Depth plot history uses the filtered value (prevents spiky min/max).
      const nextDepthHistory = [...prev.depthHistory.slice(-119), { t: tSec, depth: depthSmoothed }];

      const hasSensor =
        typeof phVal === "number" &&
        Number.isFinite(phVal) &&
        typeof tempVal === "number" &&
        Number.isFinite(tempVal) &&
        typeof doVal === "number" &&
        Number.isFinite(doVal);

      const nextSensorHistory = hasSensor
        ? [...prev.sensorHistory.slice(-119), { t: tSec, ph: phVal as number, temp: tempVal as number, do_: doVal as number }]
        : prev.sensorHistory;

      const anchorLat = 12.384;
      const anchorLon = 77.002;

      const hasLatLon =
        typeof latVal === "number" && Number.isFinite(latVal) && typeof lonVal === "number" && Number.isFinite(lonVal);

      // Trajectory y still uses the raw depth (not plotted depth), keeping 3D path consistent with raw vehicle depth.
      const nextTrajectory = hasLatLon
        ? [
            ...prev.trajectory.slice(-299),
            {
              x: ((lonVal as number) - anchorLon) * 111000,
              y: -quantize1dp(depthVal as number),
              z: ((latVal as number) - anchorLat) * 111000,
            },
          ]
        : prev.trajectory;

      return { ...nextBase, depthHistory: nextDepthHistory, sensorHistory: nextSensorHistory, trajectory: nextTrajectory };
    });
  };

  useEffect(() => {
    let ws: WebSocket | null = null;
    let shouldReconnect = true;
    let reconnectDelayMs = 1000;

    const connect = () => {
      ws = new WebSocket(WS_URL);

      ws.onopen = () => {
        reconnectDelayMs = 1000;
        latestRef.current = {};
        seqWindowRef.current = [];
        signalWindowStartRef.current = Date.now();
        mavPacketsReceivedRef.current = 0;
        lastCommErrRef.current = 0;

        depthEmaRef.current = null;
        depthStartMsRef.current = null;

        setState((prev) => ({ ...prev, connected: true }));
      };

      ws.onmessage = (ev) => {
        let parsed: any;
        try {
          parsed = JSON.parse(ev.data);
        } catch {
          pushAlert("warning", `WS received non-JSON message (${(ev.data ?? "").toString().slice(0, 120)})`);
          return;
        }

        const mergedStr = (() => {
          try {
            if (typeof parsed === "string") return parsed;
            return JSON.stringify(parsed);
          } catch {
            return "";
          }
        })()
          .toLowerCase();

        const looksLikeParamsFailure =
          mergedStr.includes("unable to fetch params") ||
          mergedStr.includes("fetch params") ||
          (mergedStr.includes("params") && (mergedStr.includes("error") || mergedStr.includes("fail")));

        const looksLikeGenericWsError =
          mergedStr.includes("error") && (mergedStr.includes("ws") || mergedStr.includes("websocket") || mergedStr.includes("mavlink"));

        if (looksLikeParamsFailure) pushAlert("error", `MAVLink bridge params fetch failed: ${mergedStr.slice(0, 180)}`);
        else if (looksLikeGenericWsError) pushAlert("warning", `MAVLink WS error payload: ${mergedStr.slice(0, 180)}`);

        toSeqWindow();

        const { patch, seq } = decodeMavToPatch(parsed);

        if (typeof seq === "number" && Number.isFinite(seq)) {
          mavPacketsReceivedRef.current += 1;
          seqWindowRef.current.push(seq);

          const now = Date.now();
          const lossPct = computePacketLossPct(seqWindowRef.current, signalWindowStartRef.current, now);
          if (lossPct !== null) {
            const clamped = Math.max(0, Math.min(100, lossPct));
            lastCommErrRef.current = clamped;

            latestRef.current = {
              ...latestRef.current,
              dropRate: clamped,
              commErr: clamped,
            } as PartialTelemetry;
          }
        }

        if (Object.keys(patch).length > 0) {
          latestRef.current = { ...latestRef.current, ...patch };
        }

        if (Object.keys(patch).length === 0 && !(typeof seq === "number" && Number.isFinite(seq))) return;

        const depthUpdated = typeof patch.depth === "number" && Number.isFinite(patch.depth);
        if (depthUpdated) {
          tick.current += 1;

          if (depthStartMsRef.current === null) depthStartMsRef.current = Date.now();
          const tSec = (Date.now() - (depthStartMsRef.current as number)) / 1000;

          pushHistoriesFromLatest(tSec, patch.depth as number);
        }
      };

      ws.onerror = () => {
        pushAlert("warning", `WebSocket error (url: ${WS_URL})`);
      };

      ws.onclose = (ev) => {
        ws = null;
        setState((prev) => ({ ...prev, connected: false }));

        const code = typeof (ev as any)?.code === "number" ? (ev as any).code : undefined;
        const reason =
          typeof (ev as any)?.reason === "string" && (ev as any).reason.trim().length ? (ev as any).reason.trim() : undefined;

        const reasonText = code !== undefined ? `WebSocket closed (code=${code})${reason ? `: ${reason}` : ""}` : `WebSocket closed${reason ? `: ${reason}` : ""}`;
        pushAlert(typeof code === "number" && code !== 1000 ? "error" : "warning", reasonText);

        if (!shouldReconnect) return;

        window.setTimeout(() => {
          if (!shouldReconnect) return;
          reconnectDelayMs = Math.min(8000, reconnectDelayMs * 1.5);
          connect();
        }, reconnectDelayMs);
      };
    };

    connect();

    return () => {
      shouldReconnect = false;
      if (ws && ws.readyState === WebSocket.OPEN) ws.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return state;
}
