# ROV Ground Control Dashboard

A web-based Ground Control Station (GCS) for Remotely Operated Underwater Vehicles (ROVs). It provides a real-time cockpit interface for monitoring telemetry, controlling the vehicle via gamepad, viewing live camera feeds, analyzing sensor data, and post-processing bathymetry surveys.

This project is a **Technical Feasibility Assessment** originally based on a Figma design (https://www.figma.com/design/oHFSJnFUgBFuHNinclC8Cf/Technical-Feasibility-Assessment) and evolved into a production-grade dashboard that talks to an [ArduSub](https://www.ardusub.com/) flight controller through [BlueOS](https://blueos.cloud/) / MAVLink.

---

## Table of Contents

1. [Features](#features)
2. [Tech Stack](#tech-stack)
3. [Getting Started](#getting-started)
4. [Environment Variables](#environment-variables)
5. [Architecture & Data Flow](#architecture--data-flow)
6. [Project Structure](#project-structure)
7. [Feature Documentation](#feature-documentation)
8. [API Endpoints & WebSocket Protocol](#api-endpoints--websocket-protocol)
9. [MAVLink Protocol Reference](#mavlink-protocol-reference)
10. [Component Reference](#component-reference)
11. [Hooks Reference](#hooks-reference)
12. [Lib Reference](#lib-reference)
13. [UI Component Library](#ui-component-library)
14. [License & Attributions](#license--attributions)

---

## Features

| # | Feature | Description |
|---|---------|-------------|
| 1 | **Live Video** | Two MediaMTX WebRTC camera feeds (`/cam1/`, `/cam2/`) with togglable OSD overlay (depth, speed, attitude crosshair, alerts) |
| 2 | **Attitude Indicator (ADI)** | Mission-Planner style artificial horizon showing roll/pitch/yaw, battery, depth, heading, vehicle mode, armed state and alerts |
| 3 | **GPS Map & Tracking** | Leaflet map with OpenStreetMap tiles, GPS anchor, live ROV marker and path track |
| 4 | **Sonar Radar** | Canvas-based 180° forward-looking sonar sweep with distance echo points |
| 5 | **3D Trajectory** | Three.js 3D plot of the vehicle path (NED frame) with orbit controls and ground shadow |
| 6 | **Water Quality Sensors** | Cards for pH, Temperature, Conductivity, TDS, Sonar with normal-range alert highlighting |
| 7 | **Data Log & Export** | Telemetry recording, row/column selection and CSV export with client-side download |
| 8 | **Bathymetry** | Upload survey CSV, auto-detect columns, IDW interpolation, 2D/3D preview, MATLAB `.m` script export |
| 9 | **RC Control** | Gamepad (Browser Gamepad API) → MAVLink `MANUAL_CONTROL`, arm/disarm via `COMMAND_LONG` |
| 10 | **Telemetry** | Live MAVLink decoding of 15+ message types over WebSocket with reconnection |
| 11 | **INS / Dead-Reckoning** | Complementary GPS + velocity-integration fusion with uncertainty estimation and coasting states |
| 12 | **Backend Bridge** | Node.js Express + WebSocket server that aggregates RC/telemetry and exposes a health API |

---

## Tech Stack

### Frontend

| Layer | Technology |
|-------|------------|
| Language | TypeScript (React 18.3) |
| Build | Vite 6 + `@vitejs/plugin-react` |
| Styling | Tailwind CSS 4 (`@tailwindcss/vite`), CSS variables / theme tokens |
| Charts | Recharts 2 |
| 3D | Three.js + OrbitControls |
| Maps | Leaflet + react-leaflet |
| UI Kit | shadcn/ui (Radix primitives + lucide-react icons) |
| Animation | motion (Framer Motion), tw-animate-css |
| Forms | react-hook-form, @radix-ui/react-form |
| Fonts | Inter (labels), JetBrains Mono (live values) |

### Backend

| Layer | Technology |
|-------|------------|
| Runtime | Node.js (ESM) |
| HTTP | Express 4 |
| WebSocket | `ws` (WebSocketServer) |
| MAVLink | axios → mavlink2rest REST API |

---

## Getting Started

### Prerequisites

- **Node.js** 18+ (pnpm workspace; `packageManager: pnpm@10.28.2`)
- **pnpm** 9+ (`corepack enable` if needed)
- An ROV / ArduSub vehicle reachable over the network (or run in demo mode with defaults)

### Installation

```bash
# Install all workspace dependencies (root + backend)
pnpm install

# Or with npm (only if you are not using pnpm)
npm install
```

### Running the Frontend (Dev Server)

```bash
pnpm dev
# or
npm run dev
```

Starts Vite dev server at `http://localhost:5173` (default).

### Running the Backend

```bash
pnpm --filter blueos-dashboard-backend dev
# or, from the backend/ directory:
cd backend
pnpm dev
```

Starts the Express + WebSocket bridge on `http://localhost:3001`.

### Building for Production

```bash
pnpm build
```

Outputs the static bundle to `dist/`.

> **Note on workspace:** `pnpm-workspace.yaml` defines packages `"."` (root frontend) and `"backend"`. The backend package is named `blueos-dashboard-backend`.

---

## Environment Variables

All environment variables are optional — sensible defaults are built in.

| Variable | Default | Used By | Description |
|----------|---------|---------|-------------|
| `VITE_RC_WS_URL` | `ws://localhost:3001` | Frontend (`useRC`) | WebSocket URL for RC control bridge |
| `VITE_MAVLINK_WS_URL` | `ws://192.168.2.2/mavlink2rest/ws/mavlink` | Frontend (`useTelemetry`) | MAVLink WebSocket stream URL |
| `PORT` | `3001` | Backend (`server/index.js`) | HTTP/WS port for the bridge server |
| `MAVLINK_WS_URL` | `ws://192.168.2.2/mavlink2rest/ws/mavlink` | Backend (`telemetry_service.js`) | MAVLink WebSocket URL used by the backend subscriber |
| `MAVLINK2REST_URL` | `http://192.168.2.2:6040` | Backend (`rc_service.js`) | Base URL of the mavlink2rest REST API used to send MAVLink commands |

### Typical deployment

- The ROV runs **BlueOS** with mavlink2rest.
- The **backend** runs on the surface laptop / companion computer and bridges to the vehicle at `192.168.2.2`.
- The **frontend** connects to the backend WebSocket (`ws://localhost:3001`) for RC and directly to the MAVLink WebSocket for telemetry.

---

## Architecture & Data Flow

```
┌─────────────────────────────── ROV / VEHICLE ───────────────────────────────┐
│                                                                             │
│   ArduSub Flight Controller                                                 │
│        │                                                                     │
│        │ MAVLink (UDP / Serial)                                              │
│        ▼                                                                     │
│   BlueOS / mavlink2rest                                                      │
│        │                                                                     │
│        ├── REST  http://192.168.2.2:6040/mavlink2rest/v1/mavlink  ◄──┐      │
│        │                                                              │      │
│        └── WS    ws://192.168.2.2/mavlink2rest/ws/mavlink             │      │
└────────────┬──────────────────────────────────────────────────────────│──────┘
             │                                                          │
             │  MAVLink stream                                          │
             ▼                                                          │
┌─────────────────────────────── BACKEND ──────────────────────────────┐│─────┐
│  server/index.js (Express + WebSocketServer :3001)                  ││     │
│    ├─ StatusService  (pub/sub for video/telemetry/rc status)        ││     │
│    ├─ TelemetryService (subscribes to MAVLink WS, updates status)   ││     │
│    └─ RCService       (20Hz supervisor loop)                        │───────┤
│                         ├─ Gamepad input from clients               │ RC    │
│                         └─ Sends MANUAL_CONTROL / COMMAND_LONG ────┘ cmds  │
│            │                                                        │      │
│            │  WS: rc_input / arm / status / armed                   │      │
│            ▼                                                        │      │
└──────────────────────────────────────────────────────────────────────┘──────┘
             │
             ▼
┌─────────────────────────────── FRONTEND (React) ────────────────────────────┐
│  useTelemetry.ts ──► MAVLink WS (direct) — decodes messages, INS fusion    │
│  useRC.ts         ──► Backend WS — gamepad polling + arm/disarm            │
│  App.tsx assembles:                                                        │
│    ├─ Header (status dots, badges, live values)                            │
│    ├─ CamWithOSD × 2 (WebRtcCamPanel + MissionPlannerAttitudeIndicator)    │
│    ├─ ROVMap (Leaflet)  / SonarPlotter / ThreeTrajectory / SensorCard grid │
│    ├─ DataPanel (data log + CSV export + bathymetry)                       │
│    └─ Status bar (WS state, log size, INS status, record button)           │
└─────────────────────────────────────────────────────────────────────────────┘
```

**Key data flows:**

1. **Telemetry** — Frontend subscribes directly to the MAVLink WebSocket. Messages are decoded in `useTelemetry.ts`, filtered/smoothed, run through the INS fusion, and pushed into React state at ~10 Hz.
2. **RC control** — Browser Gamepad is polled in `useRC.ts` (requestAnimationFrame). Axes/buttons are JSON-encoded and sent to the backend WebSocket. The backend forwards them as MAVLink `MANUAL_CONTROL` packets to the vehicle via mavlink2rest REST.
3. **Status** — `StatusService` aggregates `video` / `telemetry` / `rc` states and publishes to the bridge WebSocket; the frontend renders status dots in the header.

---

## Project Structure

```
rov-dashboard/
├── .gitignore                      # Node, build, env, IDE ignores
├── ATTRIBUTIONS.md                 # shadcn/ui & Unsplash attribution
├── README.md                       # This file
├── TODO.md                         # Task tracking (deployment checklist)
├── default_shadcn_theme.css        # shadcn/ui generated theme tokens
├── index.html                      # Vite entry HTML (root #root + main.tsx)
├── package.json                    # Root frontend manifest (deps/scripts)
├── pnpm-lock.yaml                  # Lockfile (pnpm)
├── pnpm-workspace.yaml             # pnpm workspace: "." + "backend"
├── postcss.config.mjs              # PostCSS config (empty, Tailwind v4 auto)
├── vite.config.ts                  # Vite: React + Tailwind v4 + @ alias + asset resolver
│
├── backend/                        # Node.js bridge server (ESM)
│   ├── package.json                # blueos-dashboard-backend manifest
│   ├── server/
│   │   └── index.js                # Express + WebSocketServer entry, /health
│   └── services/
│       ├── rc_service.js           # RC state machine + MAVLink MANUAL_CONTROL sender
│       ├── status_service.js       # Pub/sub for video/telemetry/rc status
│       └── telemetry_service.js    # MAVLink WebSocket subscriber (reconnecting)
│
├── guidelines/
│   └── Guidelines.md               # AI/design system guidelines (optional template)
│
└── src/
    ├── main.tsx                    # React entry (createRoot → App)
    ├── imports/
    │   └── pasted_text/
    │       └── rov-cockpit-light-theme.md   # Light-theme design spec reference
    ├── styles/
    │   ├── fonts.css               # Google Fonts import (Inter, JetBrains Mono)
    │   ├── globals.css             # (empty) global overrides placeholder
    │   ├── index.css               # Aggregates fonts/tailwind/theme
    │   ├── tailwind.css            # Tailwind v4 import + @source + tw-animate-css
    │   └── theme.css               # CSS design tokens (light/dark) + @theme mapping
    │
    └── app/
        ├── App.tsx                 # Main dashboard shell / layout
        ├── hooks/
        │   ├── useRC.ts            # Gamepad polling, RC WebSocket, arm/disarm
        │   └── useTelemetry.ts     # MAVLink WS decode, INS fusion, histories
        ├── lib/
        │   ├── bathymetry.ts       # CSV parse, IDW grid, colormap, MATLAB gen
        │   └── log.ts              # LogRow schema, CSV download, duration format
        │
        └── components/
            ├── ArcGauge.tsx                        # SVG circular arc gauge
            ├── ArduSubGaugesPanel.tsx              # Gauges cluster + PID params panel
            ├── BathymetryPreview.tsx               # 2D/3D canvas preview of survey
            ├── DataPanel.tsx                       # Collapsible: log + bathymetry tools
            ├── MissionPlannerAttitudeIndicator.tsx # ADI (crosshair + dial variants)
            ├── ROVMap.tsx                          # Leaflet map w/ anchor, marker, track
            ├── SensorCard.tsx                      # Sensor value + range bar card
            ├── SignalBars.tsx                      # RSSI bar indicator
            ├── SonarPlotter.tsx                    # Canvas 180° sonar radar
            ├── ThreeTrajectory.tsx                 # Three.js 3D trajectory plot
            ├── WebRtcCamPanel.tsx                  # MediaMTX iframe + HUD overlay
            ├── figma/
            │   └── ImageWithFallback.tsx           # Image w/ inline SVG fallback
            └── ui/                                # shadcn/ui components (~45 files)
                ├── accordion.tsx  alert-dialog.tsx  alert.tsx  aspect-ratio.tsx
                ├── avatar.tsx  badge.tsx  breadcrumb.tsx  button.tsx  calendar.tsx
                ├── card.tsx  carousel.tsx  chart.tsx  checkbox.tsx  collapsible.tsx
                ├── command.tsx  context-menu.tsx  dialog.tsx  drawer.tsx
                ├── dropdown-menu.tsx  form.tsx  hover-card.tsx  input-otp.tsx
                ├── input.tsx  label.tsx  menubar.tsx  navigation-menu.tsx
                ├── pagination.tsx  popover.tsx  progress.tsx  radio-group.tsx
                ├── resizable.tsx  scroll-area.tsx  select.tsx  separator.tsx
                ├── sheet.tsx  sidebar.tsx  skeleton.tsx  slider.tsx  sonner.tsx
                ├── switch.tsx  table.tsx  tabs.tsx  textarea.tsx  toggle-group.tsx
                ├── toggle.tsx  tooltip.tsx  use-mobile.ts  utils.ts
                └── ... (see UI Component Library section)
```

### Directory Definitions

| Path | Purpose |
|------|---------|
| `src/app/` | Application code (components, hooks, lib). |
| `src/app/components/ui/` | Reusable shadcn/ui primitives (Radix + CVA + tailwind-merge). |
| `src/app/hooks/` | React hooks that wrap external data sources (WebSocket, Gamepad). |
| `src/app/lib/` | Pure TypeScript utilities (bathymetry math, logging/downloads). |
| `backend/services/` | Backend domain services (RC, telemetry, status). |
| `backend/server/` | HTTP + WebSocket server wiring and lifecycle. |
| `src/styles/` | Global CSS: fonts, Tailwind setup, design tokens. |

---

## Feature Documentation

### 1. Live Video (`WebRtcCamPanel` + `CamWithOSD`)

- **Component:** `src/app/components/WebRtcCamPanel.tsx`
- Two camera panels render a **MediaMTX WebRTC player** via an `<iframe>` pointed at `<baseUrl>/<camId>/` (default base `http://blueos-avahi.local:8889`).
- Each panel has an overlay HUD with:
  - Camera ID label (`CAM1 · /cam1/`)
  - **LIVE** / **CONNECT** badge
  - "NO VIDEO SIGNAL" placeholder until `onLoad` fires
  - `WEBRTC` pill
- **OSD overlay** (`CamWithOSD` in `App.tsx`):
  - Toggle button (top-right) to show/hide.
  - Top bar: `DEPTH` and `SPEED`.
  - Center: a crosshair-variant `MissionPlannerAttitudeIndicator` (roll/pitch/yaw/heading/battery/depth/vehicleMode/armed/alerts).
  - Bottom: last 3 alerts (red).
- The OSD uses `pointer-events: none` so it never blocks video interaction.

### 2. Attitude Indicator (`MissionPlannerAttitudeIndicator`)

- **Component:** `src/app/components/MissionPlannerAttitudeIndicator.tsx`
- Two variants:
  - `default` (130px circular dial): sky/ground horizon, roll scale ticks, fixed aircraft symbol, battery % (green/red), depth, heading, R/P readouts, mode, ARMD/SAFE, connection dot, and up to 2 recent alerts below.
  - `crosshair` (200px): transparent green crosshair overlay intended for camera OSD. Uses green (`#10b981`) stroke.
- **Animation:** last/next attitude values are interpolated with `requestAnimationFrame` for smooth horizon motion (lerp between samples).
- **Props:** `roll`, `pitch`, `yaw`, `heading?`, `battery`, `depth`, `connected`, `vehicleMode?`, `armed?`, `alerts`, `variant?`.

### 3. GPS Map & Tracking (`ROVMap`)

- **Component:** `src/app/components/ROVMap.tsx`
- Uses **Leaflet** + OpenStreetMap tiles at zoom 17 around the anchor point (default `12.384, 77.002`).
- Elements:
  - **GPS Anchor**: green circle marker with tooltip.
  - **ROV Marker**: blue circle marker updated from telemetry lat/lon.
  - **Track**: blue polyline of the last 300 track points (maintained in `App.tsx` via `trackRef`).
- Overlays: `GPS ACTIVE` badge, live `lat°N lon°E` readout in the corner.

### 4. Sonar Radar (`SonarPlotter`)

- **Component:** `src/app/components/SonarPlotter.tsx`
- Canvas-based 180° (forward) sonar sweep rendered at `requestAnimationFrame` speed.
- Behavior:
  - Sweep line oscillates between 0 and π.
  - Current sonar distance is plotted as red echo dots with a fading trail (3 s window).
  - Emerald grid arcs and radiating lines; gradient beam fill.
  - Max range 15 m.
- **Props:** `distance` (meters).

### 5. 3D Trajectory (`ThreeTrajectory`)

- **Component:** `src/app/components/ThreeTrajectory.tsx`
- Three.js scene with:
  - `GridHelper` (light gray) at the surface plane.
  - Colored axes: X = East (red), Y = Up (green), Z = North (blue).
  - **Trajectory line** (purple `#7c3aed`) with **ground shadow** (light gray on XZ plane).
  - Green start marker + blue current-position marker.
  - Trajectory is auto-normalized/centered to a consistent box so scale stays stable.
- **Interactivity:** `OrbitControls` with damping (drag to rotate).
- **Props:** `trajectory: {x,y,z}[]` (from INS-fused position in NED frame).

### 6. Water Quality Sensors (`SensorCard`)

- **Component:** `src/app/components/SensorCard.tsx`
- Cards render: label, large colored value + unit, and a range bar.
- **Alert behavior:** if value falls outside `[normalMin, normalMax]`, the card border turns the sensor color.
- Sensors configured in `App.tsx`:

| Sensor | Color | Range | Normal Range |
|--------|-------|-------|--------------|
| pH | Purple `#7c3aed` | 0–14 | 6.5–8.5 |
| Temperature | Amber `#d97706` | 0–50 °C | 10–35 °C |
| Conductivity | Blue `#0284c7` | 0–10 mS/cm | 0.5–5 mS/cm |
| TDS | Green `#16a34a` | 0–2000 ppm | 100–1500 ppm |
| Sonar | Red `#dc2626` | 0–15 m | 1.5–15 m |

### 7. Data Log & CSV Export (`DataPanel` + `log.ts`)

- **Component:** `src/app/components/DataPanel.tsx`
- **Recording:** `● REC` / `■ STOP` toggles a sample-append loop in `App.tsx` (`logRef`). Each sample captures: time, depth, speed, battery, voltage, roll, pitch, yaw, heading, pH, temp, conductivity, TDS, DO, sonar, lat, lon.
- **Stats:** row count + session duration (HH:MM:SS).
- **Column selection:** All / None / per-column checkboxes control which columns export.
- **Export CSV:** client-side download `rov_log_<timestamp>.csv` via Blob URL.
- Data types/schema live in `src/app/lib/log.ts` (`LogRow`, `LOG_COLS`, `COLUMN_LABELS`, `downloadText`, `formatDuration`).

### 8. Bathymetry (`DataPanel` + `bathymetry.ts` + `BathymetryPreview`)

- **Upload:** accepts `.csv` / `.txt`. Parser (`parseBathymetryCsv`) auto-detects delimiter (`,`/`;`/tab/`|`), header names (`lat`/`lon`/`depth` aliases), or falls back to positional (first 3 columns).
- **Interpolation:** `idwGrid()` builds a regular grid using Inverse Distance Weighting (60×50 preview).
- **Preview:** `BathymetryPreview` renders:
  - **2D Contour**: heatmap colored with an "ocean" colormap (deep navy → shallow sand), survey points, colorbar, hover depth tooltip.
  - **3D Surface**: isometric canvas projection with depth-colored quads.
- **Export MATLAB:** `generateMatlabScript()` produces a `.m` file with `griddata` (natural neighbor), contourf + 3D surf plots, scatter overlays, and a custom `ocean(n)` colormap function.
- **Sample data:** `generateSampleBathymetry()` produces a synthetic 15×15 seamount survey.

### 9. RC / Gamepad Control (`useRC` + backend `rc_service.js`)

- **Frontend hook:** `src/app/hooks/useRC.ts`
  - Polls `navigator.getGamepads()[0]` via `requestAnimationFrame`.
  - Axis mapping:
    - `x` = left stick X (roll)
    - `y` = left stick Y (pitch)
    - `z` = right trigger × 1000 (throttle, 0–1000, center 500)
    - `r` = right stick X (yaw)
  - Buttons encoded as a bitmask.
  - Sends `{ type: "rc_input", axes, buttons }` to backend WS.
  - Exposes `setArmed(value)` → `{ type: "arm", value }`.
  - Listens for `{ type: "status" }` and `{ type: "armed" }` messages.
- **Backend service:** `backend/services/rc_service.js`
  - **State machine:** `idle` → `gamepad_waiting` → `active` → `stale` → `vehicle_unreachable`.
  - **Supervisor loop** at 20 Hz sends `MANUAL_CONTROL` to the vehicle; neutral input when idle/stale.
  - Stale after 500 ms without input.
  - `setArmed` sends MAVLink `COMMAND_LONG` (MAV_CMD_COMPONENT_ARM_DISARM).
  - System/component IDs configurable (`SYSTEM_ID=1`, `COMPONENT_ID=1`).

### 10. Telemetry Decoding (`useTelemetry`)

- **Hook:** `src/app/hooks/useTelemetry.ts`
- Connects to the MAVLink WebSocket (URL from `window.__MAVLINK_WS_URL` or `VITE_MAVLINK_WS_URL`).
- Handles **reconnection** with exponential backoff (1 s → 8 s max).
- Decodes these message types (see [MAVLink Protocol Reference](#mavlink-protocol-reference)):
  `GLOBAL_POSITION_INT`, `GPS_RAW_INT`, `VFR_HUD`, `ATTITUDE`, `AHRS2`, `SYS_STATUS`, `BATTERY_STATUS`, `HEARTBEAT`, `NAMED_VALUE_FLOAT`, `STATUSTEXT`.
- **Signal quality:** computes packet-loss % from sequence gaps over a 5 s sliding window (`dropRate`, `commErr`).
- **Depth filtering:** median-of-9 window + delta clamp (0.8 m/sample) + EMA (α=0.25) for smooth plot data.
- **Alerts:** `STATUSTEXT` parsed into `{warning|error|critical}` and pushed (max 8 retained).

### 11. INS / Dead-Reckoning Fusion

- Implemented in `useTelemetry.ts` (`updateIns`, called on each depth update ≈10 Hz).
- **Dead reckoning:** integrates velocity (NED) with `dt` capped at 500 ms.
- **GPS complementary fusion:** blends GPS-derived NED position with dead-reckoned position; GPS weight decays from 0.95 over ~190 s of GPS loss.
- **Uncertainty:** grows during GPS loss (drift ≈ 1% of traveled distance + 0.05 m/s), shrinks on each fix.
- **States:** `gps_locked` → `coasting` (>5 s) → `dead_reckoning` (>30 s); `init` before first fix.
- **Exposed:** `tel.ins` object with `status`, `drX/Y/Z`, `posX/Y/Z`, `lat/lon`, `uncertainty`, `gpsAge`, `satellites`, `fixType`.

### 12. Header & Status Bar

- **Header:** connection dots (Video/Telemetry/RC), `Ground Control` title, ARMED / STABILIZE / REC badges, live DEPTH/HEADING/BATT, param grid (TEMP, Vcc, MODE, ARMED, STATUS), mission timer.
- **Status bar:** WS MAVLINK LIVE/OFFLINE, log size, INS status (GPS/DR/COAST/INIT) with uncertainty, and the record toggle button.

---

## API Endpoints & WebSocket Protocol

### HTTP Endpoints

| Method | Path | Description | Response |
|--------|------|-------------|----------|
| `GET` | `/health` | Health check with aggregated service status | `{ "status": "ok", "services": { "video": "idle", "telemetry": "idle", "rc": "idle" } }` |

### WebSocket Endpoints

| Endpoint | Purpose | Client/Server |
|----------|---------|---------------|
| `ws://<host>:3001` | Main bridge — RC input, arm commands, status broadcasts | Frontend ↔ Backend |
| `ws://192.168.2.2/mavlink2rest/ws/mavlink` | Raw MAVLink JSON stream | Frontend/Backend ↔ Vehicle (BlueOS) |

### Bridge WebSocket Protocol (Backend ↔ Frontend)

**Client → Server messages:**

| `type` | Payload | Description |
|--------|---------|-------------|
| `rc_input` | `{ axes: {x,y,z,r}, buttons: number }` | Gamepad axes (`x,y,r` in -1..1, `z` in 0..1000) + button bitmask |
| `arm` | `{ value: boolean }` | Arm (`true`) or disarm (`false`) the vehicle |

**Server → Client messages:**

| `type` | Payload | Description |
|--------|---------|-------------|
| `status` | `{ state: RCState }` | RC state transition (`idle`, `gamepad_waiting`, `active`, `stale`, `vehicle_unreachable`) |
| `armed` | `{ value: boolean }` | Arm/disarm confirmation |

### mavlink2rest REST (Backend → Vehicle)

| Method | Path | Payload (abridged) | Description |
|--------|------|--------------------|-------------|
| `POST` | `/mavlink2rest/v1/mavlink` | `MANUAL_CONTROL` message | Sends roll/pitch/throttle/yaw + buttons at 20 Hz |
| `POST` | `/mavlink2rest/v1/mavlink` | `COMMAND_LONG` (cmd 400) | Arm/disarm the vehicle |

---

## MAVLink Protocol Reference

Message types handled by `useTelemetry.ts`:

| MAVLink Message | Fields used | Telemetry output |
|-----------------|-------------|------------------|
| `GLOBAL_POSITION_INT` | `lat`, `lon`, `relative_alt`, `hdg`, `vx`, `vy`, `vz` | lat, lon, depth, heading, velocity (x/y/z) |
| `GPS_RAW_INT` | `lat`, `lon`, `satellites_visible` | lat, lon, RSSI (satellites) |
| `VFR_HUD` | `groundspeed`, `heading`, `alt` | speed, heading, depth |
| `ATTITUDE` | `roll`, `pitch`, `yaw` | roll/pitch/yaw (rad→deg, auto-scaled) |
| `AHRS2` | `roll`, `pitch`, `yaw`, `altitude` | roll/pitch/yaw, depth |
| `SYS_STATUS` | `battery_remaining`, `voltage_battery` | battery %, voltage (mV→V) |
| `BATTERY_STATUS` | `battery_remaining`, `voltages[]` | battery %, voltage (summed cells) |
| `HEARTBEAT` | `base_mode`, `custom_mode`, `system_status`, `type` | armed (bit 7), vehicleMode |
| `NAMED_VALUE_FLOAT` | `name`, `value` | pH / temp / DO / conductivity / TDS / ORP / turbidity / sonar |
| `STATUSTEXT` | `text` | Alerts (warning/error/critical) |

**`NAMED_VALUE_FLOAT` name matching rules** (case-insensitive, substring):

| Name contains | Sensor |
|---------------|--------|
| `ph` | pH |
| `temp` | Temperature |
| `do`, `oxygen`, `dissolved` | Dissolved O₂ |
| `conduct`, `ec` | Conductivity |
| `tds` | TDS |
| `orp` | ORP |
| `turb` | Turbidity |
| `sonar`, `range`, `distance` | Sonar distance |

---

## Component Reference

| Component | File | Props | Notes |
|-----------|------|-------|-------|
| `App` | `App.tsx` | — | Dashboard shell; owns recording state, track ref, layout. |
| `Panel` | `App.tsx` (local) | `children`, `style` | Styled panel wrapper. |
| `Badge` | `App.tsx` (local) | `children`, `bg`, `color` | Pill badge. |
| `CamWithOSD` | `App.tsx` (local) | `camId`, `baseUrl`, `tel` | Camera + OSD overlay wrapper. |
| `ArcGauge` | `ArcGauge.tsx` | `value`, `max`, `color`, `label`, `unit`, `sub?` | SVG arc gauge (220°–280° sweep). |
| `ArduSubGaugesPanel` | `ArduSubGaugesPanel.tsx` | `rovState`, `params?` | Gauge cluster (battery, voltage, depth, speed, roll, pitch, heading) + PID/params grid + armed/EKF status. |
| `BathymetryPreview` | `BathymetryPreview.tsx` | `data`, `viewMode`, `onViewModeChange` | 2D/3D canvas preview + hover depth. |
| `DataPanel` | `DataPanel.tsx` | `recording`, `logRef`, `onToggleRecording`, `onClearLog`, `expanded`, `onToggleExpanded` | Collapsible right panel: data log + bathymetry tools. |
| `MissionPlannerAttitudeIndicator` | `MissionPlannerAttitudeIndicator.tsx` | `roll`, `pitch`, `yaw`, `heading?`, `battery`, `depth`, `connected`, `vehicleMode?`, `armed?`, `alerts`, `className?`, `variant?` | ADI with animated horizon. |
| `ROVMap` | `ROVMap.tsx` | `lat`, `lon`, `heading`, `track`, `anchorLat`, `anchorLon` | Leaflet map. |
| `SensorCard` | `SensorCard.tsx` | `label`, `value`, `unit`, `color`, `min`, `max`, `normalMin`, `normalMax`, `decimals?` | Sensor card with range bar. |
| `SignalBars` | `SignalBars.tsx` | `rssi` | 5-bar RSSI indicator. |
| `SonarPlotter` | `SonarPlotter.tsx` | `distance` | 180° sonar radar. |
| `ThreeTrajectory` | `ThreeTrajectory.tsx` | `trajectory` | 3D trajectory plot. |
| `WebRtcCamPanel` | `WebRtcCamPanel.tsx` | `camId`, `baseUrl`, `className?` | MediaMTX iframe + HUD. |
| `ImageWithFallback` | `figma/ImageWithFallback.tsx` | `src`, `alt`, ...img props | Image with inline SVG fallback. |

---

## Hooks Reference

### `useTelemetry()` — `src/app/hooks/useTelemetry.ts`

Returns the full `TelemetryState` object:

```ts
{
  connected, battery, voltage, depth, speed, roll, pitch, yaw, climb, throttle,
  rssi, dropRate, commErr, vcc, ph, temp, conductivity, tds, do_, orp, turbidity,
  sonar, lat, lon, missionTime, heading, packets, points, logSize,
  vehicleMode, armed, alerts,
  depthHistory: {t, depth}[], sensorHistory: {t, ph, temp, do_}[],
  trajectory: {x, y, z}[],
  velx, vely, velz, calcPosX, calcPosY, calcPosZ,
  ins: { status, drX, drY, drZ, posX, posY, posZ, lat, lon, uncertainty, gpsAge, satellites, fixType }
}
```

### `useRC()` — `src/app/hooks/useRC.ts`

Returns:

```ts
{
  status: { state: "idle" | "gamepad_waiting" | "active" | "stale" | "vehicle_unreachable", armed: boolean },
  setArmed: (value: boolean) => void,
  mavlinkUrl: string
}
```

---

## Lib Reference

### `src/app/lib/log.ts`

| Export | Description |
|--------|-------------|
| `LogRow` (type) | Single telemetry log sample (18 fields). |
| `LOG_COLS` | Ordered array of `LogRow` keys for export/columns. |
| `COLUMN_LABELS` | Human-readable labels per column. |
| `downloadText(filename, content, mime)` | Trigger client-side download via Blob URL. |
| `formatDuration(sec)` | Format seconds as `HH:MM:SS`. |

### `src/app/lib/bathymetry.ts`

| Export | Description |
|--------|-------------|
| `BathymetryPoint` (type) | `{ lat, lon, depth }`. |
| `ParsedBathymetry` (type) | Parsed CSV result incl. ranges, detected columns, row count. |
| `parseBathymetryCsv(raw, sourceName)` | Auto-detecting CSV parser. |
| `idwGrid(points, cols, rows)` | Inverse Distance Weighting interpolation to a regular grid. |
| `depthColor(t)` | Ocean colormap ramp → `{r,g,b}`. |
| `rgbToCss(rgb)` | RGB → CSS string. |
| `generateMatlabScript(data)` | Generates a MATLAB `.m` plotting script. |
| `generateSampleBathymetry()` | Generates a synthetic seamount CSV. |

---

## UI Component Library

The `src/app/components/ui/` folder contains shadcn/ui-style components built on Radix primitives, `class-variance-authority`, and `tailwind-merge`. Notable ones used across the project:

- **`button.tsx`**, **`badge.tsx`**, **`card.tsx`**, **`input.tsx`**, **`label.tsx`**
- **`chart.tsx`** (Recharts wrapper), **`tabs.tsx`**, **`dialog.tsx`**, **`sheet.tsx`**, **`sidebar.tsx`**
- **`form.tsx`** (react-hook-form integration), **`select.tsx`**, **`slider.tsx`**, **`switch.tsx`**
- **`table.tsx`**, **`tooltip.tsx`**, **`popover.tsx`**, **`dropdown-menu.tsx`**, **`sonner.tsx`** (toasts)
- **`utils.ts`** provides `cn()` (clsx + tailwind-merge).

These are generic and theme-able via the CSS variables in `src/styles/theme.css`.

---

## License & Attributions

- This project includes components from [shadcn/ui](https://ui.shadcn.com/) under the [MIT license](https://github.com/shadcn-ui/ui/blob/main/LICENSE.md).
- Photos/assets from [Unsplash](https://unsplash.com) are used under the [Unsplash license](https://unsplash.com/license).
- See `ATTRIBUTIONS.md` for details.

---

## Troubleshooting

| Issue | Likely Cause / Fix |
|-------|--------------------|
| Video shows "NO VIDEO SIGNAL" | MediaMTX not reachable at `baseUrl`; verify `http://blueos-avahi.local:8889/cam1/` loads. |
| RC state stuck at `gamepad_waiting` | Connect a gamepad; if no gamepad, the vehicle stays neutral. |
| Telemetry disconnected | Check MAVLink WS URL (`VITE_MAVLINK_WS_URL`); the hook auto-reconnects with backoff. |
| Backend not starting | Run `pnpm --filter blueos-dashboard-backend dev` from repo root, or `cd backend && pnpm dev`. |
| CORS / WS failures | Ensure backend is on `PORT 3001` and frontend `VITE_RC_WS_URL` matches. |

