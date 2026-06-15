import React, { useMemo, useState } from "react";

type Props = {
  camId: "cam1" | "cam2" | string;
  // base URL for the MediaMTX web player, e.g. http://blueos-avahi.local:8889
  baseUrl: string;
  className?: string;
};

export function WebRtcCamPanel({ camId, baseUrl, className }: Props) {
  const [loaded, setLoaded] = useState(false);

  const playerUrl = useMemo(() => {
    const trimmed = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
    return `${trimmed}/${camId}/`;
  }, [baseUrl, camId]);

  return (
    <div
      className={className}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        background: "transparent",
        overflow: "hidden",
      }}
    >
      <iframe
        title={`${camId} stream`}
        src={playerUrl}
        allow="autoplay; fullscreen; picture-in-picture"
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          border: "none",
          background: "#0b1220",
        }}
        onLoad={() => setLoaded(true)}
      />

      {/* Overlay HUD */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          pointerEvents: "none",
          display: "block",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 6,
            left: 8,
            color: "#64748b",
            fontSize: 9,
            fontFamily: "JetBrains Mono, monospace",
          }}
        >
          {camId.toUpperCase()} · /{camId}/
        </div>

        <div style={{ position: "absolute", top: 6, right: 8 }}>
          {loaded ? (
            <span
              style={{
                background: "#fee2e2",
                color: "#dc2626",
                fontSize: 9,
                padding: "1px 6px",
                borderRadius: 9999,
                fontFamily: "JetBrains Mono, monospace",
                fontWeight: 600,
              }}
            >
              ● LIVE
            </span>
          ) : (
            <span
              style={{
                background: "rgba(255,255,255,0.10)",
                color: "#94a3b8",
                fontSize: 9,
                padding: "1px 6px",
                borderRadius: 9999,
                fontFamily: "JetBrains Mono, monospace",
                fontWeight: 600,
              }}
            >
              … CONNECT
            </span>
          )}
        </div>

        {!loaded && (
          <div
            style={{
              position: "absolute",
              inset: 0,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#475569",
              fontFamily: "JetBrains Mono, monospace",
              fontSize: 11,
              padding: 16,
              textAlign: "center",
            }}
          >
            NO VIDEO SIGNAL
          </div>
        )}

        <div
          style={{
            position: "absolute",
            bottom: 8,
            left: 8,
            background: "rgba(0,0,0,0.55)",
            color: "#cbd5e1",
            fontSize: 9,
            padding: "2px 7px",
            borderRadius: 4,
            fontFamily: "JetBrains Mono, monospace",
          }}
        >
          WEBRTC
        </div>
      </div>
    </div>
  );
}
