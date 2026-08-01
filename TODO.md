# TODO — CSV Export, MATLAB Bathymetry Plots, INS Navigation

- [x] Create `src/app/lib/log.ts` — shared LogRow type, LOG_COLS, column labels, download helper
- [x] Create `src/app/lib/bathymetry.ts` — CSV parsing (delimiter/header/column detection), IDW grid interpolation, depth colormap, MATLAB `.m` script generator, sample data generator
- [x] Create `src/app/components/BathymetryPreview.tsx` — canvas renderer with 2D contour-map view and 3D isometric surface view
- [x] Create `src/app/components/DataPanel.tsx` — collapsible right side panel: data-log section (record, columns, export/clear CSV) + bathymetry section (upload button, summary, view-mode toggle, preview, export MATLAB, load sample)
- [x] Edit `src/app/hooks/useTelemetry.ts` — improve INS navigation: dead-reckoning velocity integration (NED), GPS complementary-fusion to bound drift, GPS-locked / dead-reckoning / coasting status
- [x] Edit `src/app/App.tsx` — use shared log lib, add logCount/duration state, column-aware CSV export, clear log, wrap main rows with right-side DataPanel, remove duplicate status-bar export button
- [x] Verify with `pnpm build` and `pnpm dev`
