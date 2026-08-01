// Bathymetry: CSV parsing (lat/lon/depth), IDW grid interpolation,
// depth colormap, canvas color helper, and MATLAB .m script generator.

export interface BathymetryPoint {
  lat: number;
  lon: number;
  depth: number;
}

export interface ParsedBathymetry {
  points: BathymetryPoint[];
  sourceName: string;
  detected: { lat: string; lon: string; depth: string };
  rowCount: number;
  latRange: [number, number];
  lonRange: [number, number];
  depthRange: [number, number];
}

// ---------------------------------------------------------------------------
// CSV parsing with auto delimiter / header / column detection
// ---------------------------------------------------------------------------

function normalizeHeader(s: string): string {
  return s
    .replace(/^\uFEFF/, "")
    .replace(/["']/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s\-./]+/g, "_")
    .replace(/_+/g, "_");
}

function sniffDelimiter(raw: string): string {
  const first = raw.split(/\r?\n/).find((l) => l.trim().length > 0) ?? "";
  const candidates = [",", ";", "\t", "|"];
  let best = ",";
  let bestCount = 0;
  for (const c of candidates) {
    const count = first.split(c).length;
    if (count > bestCount) {
      bestCount = count;
      best = c;
    }
  }
  return bestCount > 1 ? best : ",";
}

function isLatName(n: string): boolean {
  return n === "lat" || n === "latitude" || n === "y" || n === "north" || n === "northing";
}
function isLonName(n: string): boolean {
  return n === "lon" || n === "lng" || n === "long" || n === "longitude" || n === "x" || n === "east" || n === "easting";
}
function isDepthName(n: string): boolean {
  return n === "depth" || n === "z" || n === "alt" || n === "altitude" || n === "elevation" || n === "elev";
}

export function parseBathymetryCsv(raw: string, sourceName = "upload.csv"): ParsedBathymetry {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    throw new Error("CSV is empty or contains no data rows.");
  }

  const delimiter = sniffDelimiter(raw);
  const headerCells = lines[0].split(delimiter).map((c) => normalizeHeader(c));

  // Column detection: try header names first, fall back to position heuristics.
  let latIdx = headerCells.findIndex(isLatName);
  let lonIdx = headerCells.findIndex(isLonName);
  let depthIdx = headerCells.findIndex(isDepthName);

  const hasHeader = latIdx !== -1 || lonIdx !== -1 || depthIdx !== -1;

  // If no header names found, assume no header row: sniff numeric rows.
  let dataStart = 1;
  if (!hasHeader) {
    dataStart = 0;
    const firstRow = lines[0].split(delimiter).map((c) => Number(c.replace(/[^\d.\-]/g, "")));
    if (firstRow.length >= 3) {
      latIdx = 0;
      lonIdx = 1;
      depthIdx = 2;
    } else {
      throw new Error("Could not detect lat/lon/depth columns. Header should contain lat, lon and depth.");
    }
  }

  const colCount = Math.max(latIdx, lonIdx, depthIdx) + 1;
  const points: BathymetryPoint[] = [];

  for (let i = dataStart; i < lines.length; i++) {
    const cells = lines[i].split(delimiter);
    if (cells.length < colCount) continue;
    const num = (c: string) => {
      const v = Number(c.replace(/[^\d.\-]/g, ""));
      return Number.isFinite(v) ? v : NaN;
    };
    const lat = num(cells[latIdx]);
    const lon = num(cells[lonIdx]);
    const depth = num(cells[depthIdx]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(depth)) continue;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    points.push({ lat, lon, depth });
  }

  if (points.length < 4) {
    throw new Error("Need at least 4 valid lat/lon/depth data points.");
  }

  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const depths = points.map((p) => p.depth);

  return {
    points,
    sourceName,
    detected: {
      lat: headerCells[latIdx] || `col${latIdx + 1}`,
      lon: headerCells[lonIdx] || `col${lonIdx + 1}`,
      depth: headerCells[depthIdx] || `col${depthIdx + 1}`,
    },
    rowCount: points.length,
    latRange: [Math.min(...lats), Math.max(...lats)],
    lonRange: [Math.min(...lons), Math.max(...lons)],
    depthRange: [Math.min(...depths), Math.max(...depths)],
  };
}

// ---------------------------------------------------------------------------
// Inverse Distance Weighting interpolation onto a regular grid
// ---------------------------------------------------------------------------

export function idwGrid(
  points: BathymetryPoint[],
  cols: number,
  rows: number
): { grid: number[][]; lats: number[]; lons: number[]; minDepth: number; maxDepth: number } {
  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const depths = points.map((p) => p.depth);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const minDepth = Math.min(...depths), maxDepth = Math.max(...depths);
  const padLat = Math.max((maxLat - minLat) * 0.08, 1e-6);
  const padLon = Math.max((maxLon - minLon) * 0.08, 1e-6);

  const gridLats: number[] = [];
  const gridLons: number[] = [];
  for (let r = 0; r < rows; r++) gridLats.push(minLat - padLat + ((maxLat + padLat - (minLat - padLat)) * r) / (rows - 1));
  for (let c = 0; c < cols; c++) gridLons.push(minLon - padLon + ((maxLon + padLon - (minLon - padLon)) * c) / (cols - 1));

  const grid: number[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: number[] = [];
    for (let c = 0; c < cols; c++) {
      const glat = gridLats[r];
      const glon = gridLons[c];

      let wsum = 0;
      let weighted = 0;
      let hit: number | null = null;
      for (const p of points) {
        const dlat = glat - p.lat;
        const dlon = glon - p.lon;
        const d2 = dlat * dlat + dlon * dlon;
        if (d2 < 1e-16) {
          hit = p.depth;
          break;
        }
        const w = 1 / (d2 * 1e6);
        weighted += w * p.depth;
        wsum += w;
      }
      row.push(hit !== null ? hit : weighted / wsum);
    }
    grid.push(row);
  }

  return { grid, lats: gridLats, lons: gridLons, minDepth, maxDepth };
}

// ---------------------------------------------------------------------------
// Depth colormap (matlab "ocean"-like ramp: deep -> shallow)
// ---------------------------------------------------------------------------

export interface RGB { r: number; g: number; b: number }

const OCEAN_STOPS: Array<{ t: number; color: RGB }> = [
  { t: 0.0, color: { r: 8,  g: 48,  b: 107 } },   // deep navy
  { t: 0.25, color: { r: 20, g: 100, b: 170 } },  // medium blue
  { t: 0.5, color: { r: 60, g: 160, b: 210 } },   // lighter blue
  { t: 0.75, color: { r: 130, g: 210, b: 230 } },  // teal
  { t: 1.0, color: { r: 240, g: 240, b: 200 } },   // shallow / sandy
];

export function depthColor(t: number): RGB {
  const clamped = Math.max(0, Math.min(1, t));
  for (let i = 0; i < OCEAN_STOPS.length - 1; i++) {
    const a = OCEAN_STOPS[i];
    const b = OCEAN_STOPS[i + 1];
    if (clamped >= a.t && clamped <= b.t) {
      const f = (clamped - a.t) / (b.t - a.t);
      return {
        r: Math.round(a.color.r + (b.color.r - a.color.r) * f),
        g: Math.round(a.color.g + (b.color.g - a.color.g) * f),
        b: Math.round(a.color.b + (b.color.b - a.color.b) * f),
      };
    }
  }
  return OCEAN_STOPS[OCEAN_STOPS.length - 1].color;
}

export function rgbToCss(rgb: RGB): string {
  return `rgb(${rgb.r},${rgb.g},${rgb.b})`;
}

// ---------------------------------------------------------------------------
// MATLAB .m script generation
// ---------------------------------------------------------------------------

export function generateMatlabScript(data: ParsedBathymetry): string {
  const { points, detected, sourceName } = data;
  const n = points.length;

  // Build MATLAB arrays inline
  const latsArr = points.map((p) => p.lat.toFixed(8));
  const lonsArr = points.map((p) => p.lon.toFixed(8));
  const depthsArr = points.map((p) => p.depth.toFixed(4));

  const script = `%% MATLAB Bathymetry Plot — generated from "${sourceName}"
%  ${n} survey points, columns: ${detected.lat} / ${detected.lon} / ${detected.depth}
%  Auto-generated by ROV Ground Control

clear; close all; clc;

%% --- Import survey data ---
lat = [${latsArr.join(", ")}];
lon = [${lonsArr.join(", ")}];
depth = [${depthsArr.join(", ")}];   % positive = depth below surface

%% --- Create interpolation grid ---
npts = 100;
minLat = min(lat); maxLat = max(lat);
minLon = min(lon); maxLon = max(lon);

% Pad by 5%
padLat = max((maxLat - minLat) * 0.05, 1e-6);
padLon = max((maxLon - minLon) * 0.05, 1e-6);

[LATq, LONq] = meshgrid( ...
  linspace(minLon - padLon, maxLon + padLon, npts), ...
  linspace(minLat - padLat, maxLat + padLat, npts));

%% --- Interpolate (natural neighbor / linear / nearest) ---
DEPTHq = griddata(lon, lat, depth, LONq, LATq, 'natural');

%% --- 2D Contour Map ---
figure('Name', 'Bathymetry Contour Map', 'NumberTitle', 'off', 'Position', [100 100 900 700]);
contourf(LONq, LATq, DEPTHq, 20, 'LineStyle', 'none');
hold on;
[C, h] = contour(LONq, LATq, DEPTHq, 10, 'k', 'LineWidth', 0.5);
clabel(C, h, 'FontSize', 8, 'Color', 'k');
scatter(lon, lat, 20, depth, 'filled', 'MarkerEdgeColor', 'k', 'LineWidth', 0.5);
colormap(flipud(ocean));  % or: jet, parula, turbo
colorbar;
xlabel('Longitude'); ylabel('Latitude');
title('Bathymetry — Contour Map');
axis equal; grid on;

%% --- 3D Surface Map ---
figure('Name', 'Bathymetry 3D Surface', 'NumberTitle', 'off', 'Position', [200 100 1000 700]);
surf(LONq, LATq, DEPTHq, 'EdgeColor', 'none', 'FaceAlpha', 0.95);
hold on;
scatter3(lon, lat, depth, 40, depth, 'filled', 'MarkerEdgeColor', 'k', 'LineWidth', 0.5);
colormap(flipud(ocean));
colorbar;
xlabel('Longitude'); ylabel('Latitude'); zlabel('Depth (m)');
title('Bathymetry — 3D Surface');
view(140, 30);
grid on; light; lighting gouraud; material dull;

%% --- Helper: ocean colormap (deep blue -> shallow tan) ---
function cmap = ocean(n)
  if nargin < 1, n = 256; end
  c = [8   48  107;
       20  100 170;
       60  160 210;
       130 210 230;
       240 240 200] / 255;
  xi = linspace(1, size(c,1), n);
  cmap = interp1(1:size(c,1), c, xi, 'linear');
end
`;

  return script;
}

// ---------------------------------------------------------------------------
// Sample data generator (simulated survey over a simple seamount)
// ---------------------------------------------------------------------------

export function generateSampleBathymetry(): string {
  // Simulate a survey grid over a seamount ~ 100m tall, 300m wide
  const centerLat = 12.384;
  const centerLon = 77.002;
  const rows = 15;
  const cols = 15;
  const dLat = 0.13;
  const dLon = 0.303;
  const lines: string[] = ["lat,lon,depth"];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lat = centerLat - dLat * (rows - 1) / 2 + r * dLat;
      const lon = centerLon - dLon * (cols - 1) / 2 + c * dLon;
      // Gaussian seamount: 80m tall at center, 20m ambient
      const dx = (r - (rows - 1) / 2) / (rows / 2);
      const dy = (c - (cols - 1) / 2) / (cols / 2);
      const depth = 20 + 80 * Math.exp(-3 * (dx * dx + dy * dy));
      lines.push(`${lat.toFixed(6)},${lon.toFixed(6)},${depth.toFixed(2)}`);
    }
  }
  return lines.join("\n");
}
