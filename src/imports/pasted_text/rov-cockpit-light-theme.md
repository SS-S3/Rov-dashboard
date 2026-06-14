Bhai sorry 😭 yeh lo light theme mein:

---

## ROV Cockpit Dashboard — Frontend Design Spec (Light Theme)

---

### Overall Shell

Light, high-contrast cockpit. Background `#f1f5f9`, panels `#ffffff`, cards `#f8fafc`. Panel separation via `1.5px solid #cbd5e1` borders aur subtle `box-shadow: 0 1px 4px rgba(0,0,0,0.08)`. Border-radius 6–8px — clean, professional, not bubbly.

Font: `JetBrains Mono` ya `IBM Plex Mono` for live values. `Inter` for labels. Labels sab `UPPERCASE` in `#64748b`. Live values `#0f172a` bold. Units `#94a3b8` small.

---

### Color Tokens

```
--bg-app:        #f1f5f9   ← page background
--bg-panel:      #ffffff   ← panel surface
--bg-card:       #f8fafc   ← inner cards
--bg-header:     #0f172a   ← header stays dark (cockpit feel)
--border:        #cbd5e1
--border-strong: #94a3b8

--text-primary:  #0f172a
--text-muted:    #64748b
--text-hint:     #94a3b8

--blue:    #0284c7   ← depth, water, MAVLink
--green:   #16a34a   ← healthy, armed, GPS
--amber:   #d97706   ← warnings, temp
--purple:  #7c3aed   ← attitude, pH
--red:     #dc2626   ← alerts, close sonar
--teal:    #0891b2   ← conductivity, DO
```

---

### Layout Grid

```
┌─────────────────────────────────────────────────┐
│  HEADER  (dark strip, 44px)                     │
├───────────┬───────────┬────────────────────────┤
│  CAM 1    │  CAM 2    │  TELEMETRY PANEL        │
│  (video)  │  (video)  │  gauges + attitude      │
│           │           │  signal + params        │
│           │           ├────────────────────────┤
│           │           │  SENSOR PANEL           │
│           │           │  8 sensor cards         │
├───────────┴───────────┴────────────────────────┤
│  MAP    │ DEPTH PLOT │ 3D TRAJ  │ SENSOR TREND  │
│  240px  │  flex 1    │  flex 1  │  flex 1       │
├─────────────────────────────────────────────────┤
│  STATUS BAR  (36px)                             │
└─────────────────────────────────────────────────┘
```

Main row height `~58vh`, bottom row `~180px`. CSS Grid with named areas.

---

### Header Bar

Background `#0f172a` — yeh dark rakhna, baaki sab light hai toh contrast milta hai ek cockpit-style anchor ke liye.

Left se right:

- `ROV·CTRL` logo, white, 13px, letter-spaced
- `ARMED` badge — green pill `#dcfce7` bg, `#16a34a` text
- `STABILIZE` badge — blue pill `#dbeafe` bg, `#1d4ed8` text
- `● REC` badge — red dot + text, `#fee2e2` bg, `#dc2626` text
- Divider `1px #334155`
- Live values: `DEPTH 12.4m` · `HEADING 247°` · `BATT 83%` — white text, muted label above
- Right side: `MISSION 00:12:34` in blue monospace

---

### Video Panels (CAM 1 + CAM 2)

`<img>` tag for MJPEG stream, `object-fit: cover`, full panel fill. Thin `1.5px` border, `border-radius: 6px`.

Overlay (absolute, bottom of video):
- Bottom-left: `MJPEG · 720p · 24fps` in small monospace, semi-transparent dark pill
- Top-left: small label `CAM 1 · /cam1/` in muted text
- Top-right: `● LIVE` red badge
- Crosshair overlay: 2 faint lines center-cross, `rgba(0,0,0,0.15)` — subtle aiming reference

---

### Telemetry Panel (right column, top half)

White panel, split into 3 sub-sections stacked:

**Gauges row (3 gauges side by side):**

Each gauge is a circular SVG arc gauge:
- Outer ring: `#e2e8f0` (empty track)
- Fill arc: colored per gauge
- Center: large value + unit
- Below: small label `BATTERY`, `DEPTH`, `SPEED`

| Gauge | Color | Range | Unit |
|---|---|---|---|
| Battery | `#16a34a` green | 0–100% | % + voltage |
| Depth | `#0284c7` blue | 0–300m | m |
| Speed | `#7c3aed` purple | 0–3m/s | m/s |

**Attitude section:**

- Roll bar: horizontal slider-style bar, center-zero, fills left or right in `#3b82f6`
- Pitch bar: same, fills in `#f59e0b` amber
- 3 mini-cards below in a row: `YAW 247.3°` · `CLIMB -0.3 m/s` · `THROTTLE 42%`
- Each mini-card: `#f8fafc` bg, border, value in `#0f172a`, label in `#64748b`

**System / Signal section:**

- Left: 5-bar signal indicator (SVG bars, filled bars in `#0284c7`), big RSSI percentage
- Right: 2×3 param grid, each cell has key + colored value

```
DROP RATE   0.2%  (amber)
COMM ERR    0     (green)
Vcc         5.02V (blue)
MODE        STAB  (blue)
ARMED       YES   (green)
STATUS      ACT   (green)
```

---

### Sensor Panel (right column, bottom half)

8-card grid, `2 columns × 4 rows`, each card same height.

Each sensor card:
- `#f8fafc` background, `1.5px` border
- Top: label `PH`, `TEMP`, `COND` etc. in `8px uppercase #64748b`
- Middle: big value `18px bold` in sensor color
- Bottom: 3px progress bar showing position in normal range, colored

| Sensor | Color | Unit |
|---|---|---|
| pH | `#7c3aed` purple | 0–14 |
| Temperature | `#d97706` amber | °C |
| Conductivity | `#0284c7` blue | mS/cm |
| TDS | `#16a34a` green | ppm |
| DO | `#0891b2` teal | mg/L |
| ORP | `#ea580c` orange | mV |
| Turbidity | `#64748b` gray | NTU |
| Sonar | `#dc2626` red | m (close = danger) |

---

### Map Panel (bottom left, 240px wide)

Leaflet map, OpenStreetMap tiles. Compact, no zoom controls visible unless hover.

- **GPS Anchor marker**: green circle + "GPS ANCHOR" tooltip
- **ROV marker**: blue arrow icon that rotates with heading
- **Track polyline**: blue `#0284c7`, 2px, shows full path
- Dead-reckoning active → dashed line segment after last GPS fix
- Bottom corner overlay: `12.384°N 77.002°E` in monospace, small, muted
- Top corner badge: `DEAD RECKONING` or `GPS ACTIVE` pill

---

### Depth Plot

Recharts `LineChart`, white bg panel.

- X-axis: time (HH:mm:ss), muted labels
- Y-axis: depth in meters, **inverted** (0 at top, deep at bottom)
- Line: `#0284c7` blue, 2px, no dots
- Area fill below line: blue gradient fade to transparent
- `isAnimationActive={false}` — mandatory
- Sliding window: last 120 seconds of data
- Label: `DEPTH vs TIME` top-left in uppercase muted

---

### 3D Trajectory Plot

Three.js canvas, white bg panel.

- Background: `#ffffff`
- Grid plane at Y=0 (surface): `#e2e8f0` grid lines
- Trajectory line: `#7c3aed` purple, 2px
- Start marker: green sphere
- Current position: blue sphere
- Projection shadow on XZ plane: same line but `#cbd5e1` faded
- Axes: X = East (lon), Y = Up (depth inverted), Z = North (lat)
- Axis labels: `E`, `N`, `↑` in small text
- OrbitControls enabled — user can rotate
- Label: `3D TRAJECTORY` top-left

---

### Sensor Trend Plot

Recharts multi-line `LineChart`, white bg.

- 3 lines: pH (purple), Temp (amber), DO (teal)
- Legend: small colored rect + label, top of chart
- X-axis: time
- Y-axis: normalized 0–1 OR dual axis for pH vs temp
- No dots, smooth lines, `isAnimationActive={false}`
- Label: `SENSOR TRENDS` top-left

---

### Status Bar

Light `#f8fafc` bg, `1.5px` top border.

Left to right:
- `● WS MAVLINK LIVE` — green dot
- `● SERIAL ws://localhost:8765` — green dot
- `PACKETS 14,832` — monospace
- `POINTS 2,401 logged`
- `LOG SIZE 1.2 MB`
- Right: `■ STOP REC` button (outline, dark) + `↓ EXPORT CSV` button (blue outline)

All text 10–11px, monospace for values.

---

### Typography Rules

- All panel **section labels**: `9px`, `UPPERCASE`, `letter-spacing: 0.08em`, color `#64748b`
- Live **sensor values**: `16–20px`, `font-weight: 500`, monospace, colored
- Gauge **center values**: `14px bold`, `#0f172a`
- Status bar: `10–11px` monospace
- Attitude values (yaw, climb, throttle): `12–14px`, `#0f172a`
- Never below `9px` anywhere

---

### Spacing

- Panel internal padding: `12px`
- Card internal padding: `8px`
- Gap between panels: `8px`
- Gap between sensor cards: `6px`
- Gap between gauges: `8px`

---

Bas itna follow kar bhai — ek professional cockpit ban jaayega. Koi cheez aur detail chahiye toh bol.