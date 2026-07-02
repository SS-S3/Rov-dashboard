// RC Hook - handles gamepad input and RC connection state
import { useEffect, useRef, useState, useCallback } from "react";

export type RCState = 
  | "idle" 
  | "gamepad_waiting" 
  | "active" 
  | "stale" 
  | "vehicle_unreachable";

export interface RCStatus {
  state: RCState;
  armed: boolean;
}

const RC_WS_URL = (import.meta as any)?.env?.VITE_RC_WS_URL?.toString()?.trim()
  || "ws://localhost:3001";

const MAVLINK_WS_URL = (import.meta as any)?.env?.VITE_MAVLINK_WS_URL?.toString()?.trim()
  || "ws://192.168.2.2/mavlink2rest/ws/mavlink";

export function useRC() {
  const [status, setStatus] = useState<RCStatus>({ state: "idle", armed: false });
  const wsRef = useRef<WebSocket | null>(null);
  const gamepadRef = useRef<Gamepad | null>(null);
  const animationRef = useRef<number>(0);
  const connectedRef = useRef(false);

  // Map gamepad axes to RC axes
  const pollGamepad = useCallback(() => {
    const gamepads = navigator.getGamepads();
    const gp = gamepads[0];
    
    if (!gp) {
      if (connectedRef.current) {
        connectedRef.current = false;
        setStatus(s => ({ ...s, state: "gamepad_waiting" }));
      }
      animationRef.current = requestAnimationFrame(pollGamepad);
      return;
    }

    gamepadRef.current = gp;

    // Map standard gamepad to axes
    const axes = {
      x: gp.axes[0] || 0,        // left stick X
      y: gp.axes[1] || 0,        // left stick Y
      z: gp.buttons[7]?.value * 1000 || 500,  // right trigger (throttle)
      r: gp.axes[2] || 0         // right stick X
    };

    // Buttons: bitmask of pressed buttons
    let buttons = 0;
    gp.buttons.forEach((b, i) => { if (b.pressed) buttons |= (1 << i); });

    if (wsRef.current?.readyState === WebSocket.OPEN) {
      if (!connectedRef.current) {
        connectedRef.current = true;
        setStatus(s => ({ ...s, state: "active" }));
      }
      wsRef.current.send(JSON.stringify({ type: "rc_input", axes, buttons }));
    }

    animationRef.current = requestAnimationFrame(pollGamepad);
  }, []);

  // Connect to RC WebSocket
  useEffect(() => {
    const ws = new WebSocket(RC_WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      console.log("RC: Connected to backend");
    };

    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.type === "status") {
          setStatus(s => ({ ...s, state: data.state }));
        } else if (data.type === "armed") {
          setStatus(s => ({ ...s, armed: data.value }));
        }
      } catch (e) { }
    };

    ws.onclose = () => {
      setStatus(s => ({ ...s, state: "idle" }));
      connectedRef.current = false;
      // Reconnect after delay
      setTimeout(() => {
        if (wsRef.current?.readyState !== WebSocket.OPEN) {
          // Will be handled by re-mount
        }
      }, 2000);
    };

    // Start gamepad polling
    animationRef.current = requestAnimationFrame(pollGamepad);
    
    // Expose MAVLink URL for components that need direct connection
    (window as any).__MAVLINK_WS_URL = MAVLINK_WS_URL;

    // Handle gamepad connection events
    const onGamepadConnected = () => {
      if (!connectedRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
        setStatus(s => ({ ...s, state: "active" }));
        connectedRef.current = true;
      }
    };

    const onGamepadDisconnected = () => {
      connectedRef.current = false;
      setStatus(s => ({ ...s, state: "gamepad_waiting" }));
      // Send neutral input when gamepad disconnects
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "rc_input", axes: { x: 0, y: 0, z: 500, r: 0 }, buttons: 0 }));
      }
    };

    window.addEventListener("gamepadconnected", onGamepadConnected);
    window.addEventListener("gamepaddisconnected", onGamepadDisconnected);

    return () => {
      cancelAnimationFrame(animationRef.current);
      window.removeEventListener("gamepadconnected", onGamepadConnected);
      window.removeEventListener("gamepaddisconnected", onGamepadDisconnected);
      ws.close();
    };
  }, [pollGamepad]);

  // Arm/disarm function
  const setArmed = useCallback((value: boolean) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: "arm", value }));
    }
  }, []);

  return { status, setArmed, mavlinkUrl: MAVLINK_WS_URL };
}