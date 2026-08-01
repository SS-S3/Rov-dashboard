// Shared data-log types & helpers used by the DataPanel and App.

export type LogRow = {
  t: number; depth: number; speed: number; battery: number; voltage: number;
  roll: number; pitch: number; yaw: number; heading: number;
  ph: number; temp: number; conductivity: number; tds: number; do_: number; sonar: number;
  lat: number; lon: number;
};

export const LOG_COLS: (keyof LogRow)[] = [
  "t","depth","speed","battery","voltage","roll","pitch","yaw","heading",
  "ph","temp","conductivity","tds","do_","sonar","lat","lon",
];

export const COLUMN_LABELS: Record<keyof LogRow, string> = {
  t: "Time (s)",
  depth: "Depth (m)",
  speed: "Speed (m/s)",
  battery: "Battery (%)",
  voltage: "Voltage (V)",
  roll: "Roll (deg)",
  pitch: "Pitch (deg)",
  yaw: "Yaw (deg)",
  heading: "Heading (deg)",
  ph: "pH",
  temp: "Temperature (°C)",
  conductivity: "Conductivity (mS/cm)",
  tds: "TDS (ppm)",
  do_: "Dissolved O₂ (mg/L)",
  sonar: "Sonar (m)",
  lat: "Latitude",
  lon: "Longitude",
};

/** Trigger a client-side file download of the given text/blob. */
export function downloadText(filename: string, content: string, mime = "text/plain") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function formatDuration(sec: number) {
  const h = Math.floor(sec / 3600).toString().padStart(2, "0");
  const m = Math.floor((sec % 3600) / 60).toString().padStart(2, "0");
  const s = Math.floor(sec % 60).toString().padStart(2, "0");
  return `${h}:${m}:${s}`;
}

