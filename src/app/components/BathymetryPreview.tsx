import { useRef, useEffect, useMemo, useState } from "react";
import { BathymetryPoint, idwGrid, depthColor, rgbToCss, ParsedBathymetry } from "../lib/bathymetry";

type ViewMode = "2d" | "3d";

interface Props {
  data: ParsedBathymetry;
  viewMode: ViewMode;
  onViewModeChange: (m: ViewMode) => void;
}

const GRID_COLS = 60;
const GRID_ROWS = 50;

export function BathymetryPreview({ data, viewMode, onViewModeChange }: Props) {
  const canvas2dRef = useRef<HTMLCanvasElement>(null);
  const canvas3dRef = useRef<HTMLCanvasElement>(null);
  const [hoveredDepth, setHoveredDepth] = useState<number | null>(null);

  const grid = useMemo(() => {
    try {
      return idwGrid(data.points, GRID_COLS, GRID_ROWS);
    } catch {
      return null;
    }
  }, [data]);

  // --- 2D contour view ---
  useEffect(() => {
    const canvas = canvas2dRef.current;
    if (!canvas || !grid) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const parent = canvas.parentElement;
    const w = parent?.clientWidth ?? 320;
    const h = parent?.clientHeight ?? 240;
    canvas.width = w * devicePixelRatio;
    canvas.height = h * devicePixelRatio;
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    ctx.scale(devicePixelRatio, devicePixelRatio);

    const padX = 20, padY = 20;
    const plotW = w - padX * 2;
    const plotH = h - padY * 2;

    // Background
    ctx.fillStyle = "#0a0a0a";
    ctx.fillRect(0, 0, w, h);

    const { grid: gridData, lats, lons, minDepth, maxDepth } = grid;
    const rows = gridData.length;
    const cols = gridData[0].length;
    const dr = plotH / rows;
    const dc = plotW / cols;

    // Draw heatmap cells
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const val = gridData[r][c];
        const t = maxDepth - minDepth > 0.01 ? (val - minDepth) / (maxDepth - minDepth) : 0.5;
        const rgb = depthColor(t);
        ctx.fillStyle = rgbToCss(rgb);
        ctx.fillRect(padX + c * dc, padY + r * dr, dc + 0.5, dr + 0.5);
      }
    }

    // Draw survey points
    for (const p of data.points) {
      const x = padX + ((p.lon - lons[0]) / (lons[lons.length - 1] - lons[0])) * plotW;
      const y = padY + ((p.lat - lats[0]) / (lats[lats.length - 1] - lats[0])) * plotH;
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fillStyle = "#fff";
      ctx.fill();
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Draw colorbar
    const cbX = w - 14;
    const cbW = 8;
    const cbH = plotH - 20;
    const cbY = padY + 10;
    for (let i = 0; i < cbH; i++) {
      const t = 1 - i / cbH;
      const rgb = depthColor(t);
      ctx.fillStyle = rgbToCss(rgb);
      ctx.fillRect(cbX, cbY + i, cbW, 1);
    }
    ctx.fillStyle = "#94a3b8";
    ctx.font = "8px monospace";
    ctx.textAlign = "right";
    ctx.fillText(maxDepth.toFixed(1), cbX - 2, cbY + 8);
    ctx.fillText(minDepth.toFixed(1), cbX - 2, cbY + cbH);
  }, [grid, data]);

  // --- 3D isometric view ---
  useEffect(() => {
    const canvas = canvas3dRef.current;
    if (!canvas || !grid || viewMode !== "3d") return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const parent = canvas.parentElement;
    const w = parent?.clientWidth ?? 320;
    const h = parent?.clientHeight ?? 240;
    canvas.width = w * devicePixelRatio;
    canvas.height = h * devicePixelRatio;
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    ctx.scale(devicePixelRatio, devicePixelRatio);

    ctx.fillStyle = "#0a0a0a";
    ctx.fillRect(0, 0, w, h);

    const { grid: gridData, lats, lons, minDepth, maxDepth } = grid;
    const rows = gridData.length;
    const cols = gridData[0].length;

    // Isometric projection
    const cx = w / 2;
    const cy = h / 2 + 20;
    const scale = Math.min(w, h) * 0.35;
    const depthScale = scale * 0.6 / Math.max(maxDepth - minDepth, 1);
    const isoX = (i: number, j: number, z: number) => cx + (j - cols / 2) * scale * 0.8 + (i - rows / 2) * scale * -0.8;
    const isoY = (i: number, j: number, z: number) => cy + (j - cols / 2) * scale * 0.4 + (i - rows / 2) * scale * 0.4 - z * depthScale;

    // Draw surface (back to front)
    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const z00 = gridData[r][c];
        const z10 = gridData[r + 1][c];
        const z01 = gridData[r][c + 1];
        const z11 = gridData[r + 1][c + 1];
        const avg = (z00 + z10 + z01 + z11) / 4;
        const t = maxDepth - minDepth > 0.01 ? (avg - minDepth) / (maxDepth - minDepth) : 0.5;
        const rgb = depthColor(t);

        const x0 = isoX(r, c, z00);
        const y0 = isoY(r, c, z00);
        const x1 = isoX(r + 1, c, z10);
        const y1 = isoY(r + 1, c, z10);
        const x2 = isoX(r + 1, c + 1, z11);
        const y2 = isoY(r + 1, c + 1, z11);
        const x3 = isoX(r, c + 1, z01);
        const y3 = isoY(r, c + 1, z01);

        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.lineTo(x3, y3);
        ctx.closePath();
        ctx.fillStyle = rgbToCss(rgb);
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.15)";
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }
    }

    // Label depth range
    ctx.fillStyle = "#94a3b8";
    ctx.font = "9px monospace";
    ctx.textAlign = "left";
    ctx.fillText(`Depth: ${minDepth.toFixed(1)} – ${maxDepth.toFixed(1)} m`, 8, 14);
  }, [grid, data, viewMode]);

  // Hover tooltip
  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvas2dRef.current;
    if (!canvas || !grid) return;
    const rect = canvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const padX = 20, padY = 20;
    const plotW = rect.width - padX * 2;
    const plotH = rect.height - padY * 2;
    const { lons, lats, grid: gridData } = grid;
    const rows = gridData.length;
    const cols = gridData[0].length;

    if (mx < padX || mx > padX + plotW || my < padY || my > padY + plotH) {
      setHoveredDepth(null);
      return;
    }

    const fc = Math.round(((mx - padX) / plotW) * (cols - 1));
    const fr = Math.round(((my - padY) / plotH) * (rows - 1));
    const ci = Math.max(0, Math.min(cols - 1, fc));
    const ri = Math.max(0, Math.min(rows - 1, fr));
    setHoveredDepth(gridData[ri][ci]);
  };

  const handleMouseLeave = () => setHoveredDepth(null);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, width: "100%" }}>
      {/* View-mode toggle */}
      <div style={{ display: "flex", gap: 6 }}>
        <button
          onClick={() => onViewModeChange("2d")}
          style={{
            flex: 1, padding: "4px 0", fontSize: 10, fontFamily: "JetBrains Mono, monospace",
            border: `1px solid ${viewMode === "2d" ? "#0284c7" : "#333"}`, borderRadius: 4,
            background: viewMode === "2d" ? "#0284c7" : "transparent", color: viewMode === "2d" ? "#fff" : "#94a3b8",
            cursor: "pointer",
          }}
        >
          2D Contour
        </button>
        <button
          onClick={() => onViewModeChange("3d")}
          style={{
            flex: 1, padding: "4px 0", fontSize: 10, fontFamily: "JetBrains Mono, monospace",
            border: `1px solid ${viewMode === "3d" ? "#0284c7" : "#333"}`, borderRadius: 4,
            background: viewMode === "3d" ? "#0284c7" : "transparent", color: viewMode === "3d" ? "#fff" : "#94a3b8",
            cursor: "pointer",
          }}
        >
          3D Surface
        </button>
      </div>

      {/* Preview canvas */}
      <div style={{ position: "relative", width: "100%", height: 200, borderRadius: 4, overflow: "hidden", background: "#0a0a0a" }}>
        <canvas
          ref={canvas2dRef}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
          style={{ display: viewMode === "2d" ? "block" : "none", width: "100%", height: "100%", cursor: "crosshair" }}
        />
        <canvas
          ref={canvas3dRef}
          style={{ display: viewMode === "3d" ? "block" : "none", width: "100%", height: "100%", cursor: "crosshair" }}
        />
        {/* Hover tooltip */}
        {hoveredDepth !== null && viewMode === "2d" && (
          <div style={{ position: "absolute", bottom: 6, left: 6, background: "rgba(0,0,0,0.8)", color: "#f8fafc", padding: "2px 8px", borderRadius: 4, fontFamily: "JetBrains Mono, monospace", fontSize: 11, pointerEvents: "none" }}>
            Depth: {hoveredDepth.toFixed(2)} m
          </div>
        )}
      </div>
    </div>
  );
}
