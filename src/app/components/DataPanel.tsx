import { useCallback, useRef, useState, useMemo } from "react";
import { LogRow, LOG_COLS, COLUMN_LABELS, downloadText, formatDuration } from "../lib/log";
import { BathymetryPoint, parseBathymetryCsv, generateMatlabScript, generateSampleBathymetry, ParsedBathymetry } from "../lib/bathymetry";
import { BathymetryPreview } from "./BathymetryPreview";

// ---- shared style constants ----
const S = {
  bgPanel: "#0a0a0a",
  border: "#333333",
  textPrimary: "#f8fafc",
  textMuted: "#94a3b8",
  textHint: "#64748b",
  blue: "#0284c7",
  green: "#16a34a",
  red: "#dc2626",
  amber: "#d97706",
};

// ---- props ----
interface Props {
  recording: boolean;
  logRef: React.MutableRefObject<LogRow[]>;
  onToggleRecording: () => void;
  onClearLog: () => void;
  expanded: boolean;
  onToggleExpanded: () => void;
}

export function DataPanel({
  recording,
  logRef,
  onToggleRecording,
  onClearLog,
  expanded,
  onToggleExpanded,
}: Props) {
  // ---- data-log column selection ----
  const [selectedCols, setSelectedCols] = useState<Set<keyof LogRow>>(new Set(LOG_COLS));

  const toggleCol = useCallback((col: keyof LogRow) => {
    setSelectedCols((prev) => {
      const next = new Set(prev);
      if (next.has(col)) next.delete(col);
      else next.add(col);
      return next;
    });
  }, []);

  const selectAll = useCallback(() => {
    setSelectedCols(new Set(LOG_COLS));
  }, []);

  const deselectAll = useCallback(() => {
    setSelectedCols(new Set());
  }, []);

  // ---- export CSV ----
  const exportCsv = useCallback(() => {
    const rows = logRef.current;
    if (rows.length === 0) return;
    const cols = LOG_COLS.filter((c) => selectedCols.has(c));
    if (cols.length === 0) return;
    const header = cols.map((c) => COLUMN_LABELS[c] || c).join(",");
    const body = rows.map((r) => cols.map((k) => r[k]).join(",")).join("\n");
    downloadText(
      `rov_log_${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.csv`,
      header + "\n" + body,
      "text/csv"
    );
  }, [logRef, selectedCols]);

  // ---- bathymetry state ----
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [bathyData, setBathyData] = useState<ParsedBathymetry | null>(null);
  const [bathyError, setBathyError] = useState<string | null>(null);
  const [bathyViewMode, setBathyViewMode] = useState<"2d" | "3d">("2d");

  const handleFileUpload = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBathyError(null);
    const reader = new FileReader();
    reader.onload = (ev) => {
      const raw = ev.target?.result;
      if (typeof raw !== "string") {
        setBathyError("Failed to read file.");
        return;
      }
      try {
        const parsed = parseBathymetryCsv(raw, file.name);
        setBathyData(parsed);
      } catch (err: any) {
        setBathyError(err.message || "Parse error.");
      }
    };
    reader.onerror = () => setBathyError("File read error.");
    reader.readAsText(file);
    // Reset input so same file can be re-uploaded
    e.target.value = "";
  }, []);

  const handleLoadSample = useCallback(() => {
    setBathyError(null);
    try {
      const csv = generateSampleBathymetry();
      const parsed = parseBathymetryCsv(csv, "sample_seamount.csv");
      setBathyData(parsed);
    } catch (err: any) {
      setBathyError(err.message || "Sample generation error.");
    }
  }, []);

  const handleExportMatlab = useCallback(() => {
    if (!bathyData) return;
    const script = generateMatlabScript(bathyData);
    downloadText(
      `bathymetry_${new Date().toISOString().slice(0, 10)}.m`,
      script,
      "text/plain"
    );
  }, [bathyData]);

  const handleClearBathy = useCallback(() => {
    setBathyData(null);
    setBathyError(null);
  }, []);

  // ---- log duration ----
  const logDuration = useMemo(() => {
    const rows = logRef.current;
    if (rows.length < 2) return 0;
    return rows[rows.length - 1].t - rows[0].t;
  }, [logRef.current.length]);

  // ---- panel width ----
  const panelWidth = expanded ? 320 : 0;

  return (
    <>
      {/* Toggle button (floating on the right edge) */}
      <button
        onClick={onToggleExpanded}
        title={expanded ? "Close panel" : "Open data panel"}
        style={{
          position: "absolute",
          top: "50%",
          right: expanded ? panelWidth : 0,
          transform: "translateY(-50%)",
          zIndex: 100,
          width: 20,
          height: 48,
          background: S.bgPanel,
          border: `1px solid ${S.border}`,
          borderRight: "none",
          borderRadius: "4px 0 0 4px",
          cursor: "pointer",
          color: S.textMuted,
          fontSize: 10,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "JetBrains Mono, monospace",
          transition: "right 0.2s",
        }}
      >
        {expanded ? "▸" : "◂"}
      </button>

      {/* Panel */}
      <div
        style={{
          width: panelWidth,
          flexShrink: 0,
          overflow: "hidden",
          transition: "width 0.2s",
          borderLeft: expanded ? `1px solid ${S.border}` : "none",
          background: S.bgPanel,
          display: "flex",
          flexDirection: "column",
          position: "relative",
        }}
      >
        <div style={{ flex: 1, overflowY: "auto", padding: expanded ? 10 : 0, minWidth: 0 }}>
          {!expanded ? null : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {/* ========== SECTION: DATA LOG ========== */}
              <div>
                <div style={{ fontSize: 9, color: S.textMuted, letterSpacing: "0.08em", textTransform: "uppercase", fontFamily: "Inter, sans-serif", marginBottom: 8 }}>
                  Data Log
                </div>

                {/* Recording controls */}
                <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                  <button
                    onClick={onToggleRecording}
                    style={{
                      flex: 1, padding: "6px 0", fontSize: 10, fontFamily: "JetBrains Mono, monospace",
                      border: `1px solid ${recording ? S.red : S.green}`, borderRadius: 4,
                      background: "transparent", color: recording ? S.red : S.green, cursor: "pointer",
                    }}
                  >
                    {recording ? "■ STOP" : "● REC"}
                  </button>
                  <button
                    onClick={onClearLog}
                    disabled={logRef.current.length === 0}
                    style={{
                      padding: "6px 10px", fontSize: 10, fontFamily: "JetBrains Mono, monospace",
                      border: `1px solid ${S.textHint}`, borderRadius: 4,
                      background: "transparent", color: S.textHint, cursor: logRef.current.length === 0 ? "not-allowed" : "pointer",
                      opacity: logRef.current.length === 0 ? 0.4 : 1,
                    }}
                  >
                    Clear
                  </button>
                </div>

                {/* Stats */}
                <div style={{ display: "flex", gap: 10, marginBottom: 8, fontSize: 10, fontFamily: "JetBrains Mono, monospace", color: S.textMuted }}>
                  <span>Rows: <b style={{ color: S.textPrimary }}>{logRef.current.length}</b></span>
                  <span>Duration: <b style={{ color: S.textPrimary }}>{formatDuration(logDuration)}</b></span>
                </div>

                {/* Column selection */}
                <div style={{ marginBottom: 8 }}>
                  <div style={{ display: "flex", gap: 6, marginBottom: 4 }}>
                    <button onClick={selectAll} style={{ fontSize: 8, fontFamily: "JetBrains Mono, monospace", background: "transparent", border: `1px solid ${S.border}`, borderRadius: 2, padding: "1px 6px", cursor: "pointer", color: S.blue }}>All</button>
                    <button onClick={deselectAll} style={{ fontSize: 8, fontFamily: "JetBrains Mono, monospace", background: "transparent", border: `1px solid ${S.border}`, borderRadius: 2, padding: "1px 6px", cursor: "pointer", color: S.textMuted }}>None</button>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 2 }}>
                    {LOG_COLS.map((col) => (
                      <label
                        key={col}
                        onClick={() => toggleCol(col)}
                        style={{
                          display: "flex", alignItems: "center", gap: 4, fontSize: 9, fontFamily: "JetBrains Mono, monospace",
                          color: selectedCols.has(col) ? S.textPrimary : S.textHint, cursor: "pointer",
                          padding: "1px 4px", borderRadius: 2, userSelect: "none",
                        }}
                      >
                        <span style={{
                          width: 8, height: 8, borderRadius: 2, border: `1px solid ${selectedCols.has(col) ? S.blue : S.border}`,
                          background: selectedCols.has(col) ? S.blue : "transparent", display: "inline-flex", alignItems: "center", justifyContent: "center",
                          fontSize: 6, color: "#fff", lineHeight: 1,
                        }}>
                          {selectedCols.has(col) ? "✓" : ""}
                        </span>
                        {col}
                      </label>
                    ))}
                  </div>
                </div>

                {/* Export */}
                <button
                  onClick={exportCsv}
                  disabled={logRef.current.length === 0 || selectedCols.size === 0}
                  style={{
                    width: "100%", padding: "6px 0", fontSize: 10, fontFamily: "JetBrains Mono, monospace",
                    border: `1px solid ${S.blue}`, borderRadius: 4,
                    background: "transparent", color: S.blue, cursor: logRef.current.length === 0 ? "not-allowed" : "pointer",
                    opacity: logRef.current.length === 0 ? 0.4 : 1,
                  }}
                >
                  ↓ Export CSV ({selectedCols.size} cols)
                </button>
              </div>

              {/* Divider */}
              <div style={{ height: 1, background: S.border }} />

              {/* ========== SECTION: BATHYMETRY ========== */}
              <div>
                <div style={{ fontSize: 9, color: S.textMuted, letterSpacing: "0.08em", textTransform: "uppercase", fontFamily: "Inter, sans-serif", marginBottom: 8 }}>
                  Bathymetry (MATLAB)
                </div>

                {/* Upload button */}
                <div style={{ display: "flex", gap: 6, marginBottom: 8 }}>
                  <button
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      flex: 1, padding: "6px 0", fontSize: 10, fontFamily: "JetBrains Mono, monospace",
                      border: `1px solid ${S.blue}`, borderRadius: 4,
                      background: "transparent", color: S.blue, cursor: "pointer",
                    }}
                  >
                    ↑ Upload CSV
                  </button>
                  <button
                    onClick={handleLoadSample}
                    style={{
                      padding: "6px 8px", fontSize: 9, fontFamily: "JetBrains Mono, monospace",
                      border: `1px solid ${S.amber}`, borderRadius: 4,
                      background: "transparent", color: S.amber, cursor: "pointer",
                    }}
                  >
                    Sample
                  </button>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt"
                  onChange={handleFileUpload}
                  style={{ display: "none" }}
                />

                {/* Error */}
                {bathyError && (
                  <div style={{ fontSize: 10, color: S.red, fontFamily: "JetBrains Mono, monospace", marginBottom: 6, padding: 4, background: "rgba(220,38,38,0.1)", borderRadius: 4 }}>
                    {bathyError}
                  </div>
                )}

                {/* Summary */}
                {bathyData && (
                  <div style={{ marginBottom: 8, fontSize: 10, fontFamily: "JetBrains Mono, monospace", color: S.textMuted, background: "#111", borderRadius: 4, padding: 6 }}>
                    <div><b style={{ color: S.textPrimary }}>{bathyData.rowCount}</b> points</div>
                    <div>Lat: {bathyData.latRange[0].toFixed(5)} … {bathyData.latRange[1].toFixed(5)}</div>
                    <div>Lon: {bathyData.lonRange[0].toFixed(5)} … {bathyData.lonRange[1].toFixed(5)}</div>
                    <div>Depth: <b style={{ color: S.blue }}>{bathyData.depthRange[0].toFixed(2)}</b> … <b style={{ color: S.red }}>{bathyData.depthRange[1].toFixed(2)}</b> m</div>
                    <div>Cols: {bathyData.detected.lat}, {bathyData.detected.lon}, {bathyData.detected.depth}</div>
                  </div>
                )}

                {/* Preview */}
                {bathyData && (
                  <BathymetryPreview
                    data={bathyData}
                    viewMode={bathyViewMode}
                    onViewModeChange={setBathyViewMode}
                  />
                )}

                {/* Export & Clear */}
                {bathyData && (
                  <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                    <button
                      onClick={handleExportMatlab}
                      style={{
                        flex: 1, padding: "6px 0", fontSize: 10, fontFamily: "JetBrains Mono, monospace",
                        border: `1px solid ${S.green}`, borderRadius: 4,
                        background: "transparent", color: S.green, cursor: "pointer",
                      }}
                    >
                      ↓ Export MATLAB (.m)
                    </button>
                    <button
                      onClick={handleClearBathy}
                      style={{
                        padding: "6px 10px", fontSize: 10, fontFamily: "JetBrains Mono, monospace",
                        border: `1px solid ${S.textHint}`, borderRadius: 4,
                        background: "transparent", color: S.textHint, cursor: "pointer",
                      }}
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
