import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

interface ROVMapProps {
  lat: number;
  lon: number;
  heading: number;
  track: { lat: number; lon: number }[];
  anchorLat: number;
  anchorLon: number;
}

export function ROVMap({ lat, lon, heading, track, anchorLat, anchorLon }: ROVMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const rovMarkerRef = useRef<L.CircleMarker | null>(null);
  const trackRef = useRef<L.Polyline | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, { zoomControl: false, attributionControl: false }).setView([anchorLat, anchorLon], 17);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 20 }).addTo(map);

    // GPS anchor
    L.circleMarker([anchorLat, anchorLon], { radius: 8, color: "#16a34a", fillColor: "#16a34a", fillOpacity: 0.7 })
      .bindTooltip("GPS ANCHOR", { permanent: false })
      .addTo(map);

    // ROV marker
    const rovMarker = L.circleMarker([lat, lon], { radius: 6, color: "#0284c7", fillColor: "#0284c7", fillOpacity: 0.9 }).addTo(map);
    rovMarkerRef.current = rovMarker;

    // Track
    const trackLine = L.polyline(track.map(p => [p.lat, p.lon] as [number, number]), { color: "#0284c7", weight: 2 }).addTo(map);
    trackRef.current = trackLine;

    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    rovMarkerRef.current?.setLatLng([lat, lon]);
    trackRef.current?.setLatLngs(track.map(p => [p.lat, p.lon] as [number, number]));
  }, [lat, lon, track]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
      <div style={{ position: "absolute", top: 6, right: 6, background: "#dcfce7", color: "#16a34a", fontSize: 8, padding: "2px 6px", borderRadius: 9999, fontFamily: "JetBrains Mono, monospace", fontWeight: 600, zIndex: 1000 }}>GPS ACTIVE</div>
      <div style={{ position: "absolute", bottom: 6, left: 6, background: "rgba(0,0,0,0.5)", color: "#fff", fontSize: 8, padding: "2px 6px", borderRadius: 4, fontFamily: "JetBrains Mono, monospace", zIndex: 1000 }}>
        {lat.toFixed(4)}°N {lon.toFixed(4)}°E
      </div>
    </div>
  );
}
