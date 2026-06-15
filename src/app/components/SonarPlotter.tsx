import { useEffect, useRef } from "react";

export function SonarPlotter({ distance }: { distance: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dataPointsRef = useRef<{ angle: number; distance: number; time: number }[]>([]);
  const distanceRef = useRef(distance);

  useEffect(() => {
    distanceRef.current = distance;
  }, [distance]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    
    let animationFrameId: number;
    let angle = 0;
    let direction = 1; // 1 for clockwise, -1 for counterclockwise
    const speed = 0.02; // radians per frame
    const maxDistance = 15; // typical max sonar distance in meters
    
    // Set up canvas size
    const resize = () => {
      const parent = canvas.parentElement;
      if (parent) {
        canvas.width = parent.clientWidth;
        canvas.height = parent.clientHeight;
      }
    };
    window.addEventListener("resize", resize);
    resize();
    
    const draw = () => {
      // Update angle
      angle += speed * direction;
      if (angle >= Math.PI) {
        angle = Math.PI;
        direction = -1;
      } else if (angle <= 0) {
        angle = 0;
        direction = 1;
      }
      
      const now = Date.now();
      const currentDistance = distanceRef.current;
      
      // Store current point
      dataPointsRef.current.push({ angle, distance: currentDistance, time: now });
      
      // Keep only recent points (e.g., last 3 seconds)
      dataPointsRef.current = dataPointsRef.current.filter(p => now - p.time < 3000);
      
      // Clear canvas with a fade effect
      ctx.fillStyle = "rgba(0, 0, 0, 0.2)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      
      const cx = canvas.width / 2;
      const cy = canvas.height - 20; // bottom center for 180 degree radar
      const radius = Math.min(cx, cy) - 20;
      
      // Draw grid lines
      ctx.strokeStyle = "rgba(16, 185, 129, 0.3)"; // Emerald green grid
      ctx.lineWidth = 1;
      
      // Arcs
      for (let r = 1; r <= 4; r++) {
        ctx.beginPath();
        ctx.arc(cx, cy, radius * (r / 4), Math.PI, 0);
        ctx.stroke();
      }
      
      // Radiating lines
      for (let a = 0; a <= 6; a++) {
        const theta = Math.PI + a * (Math.PI / 6);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + radius * Math.cos(theta), cy + radius * Math.sin(theta));
        ctx.stroke();
      }
      
      // Draw sweeping line
      ctx.strokeStyle = "rgba(16, 185, 129, 0.8)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      const sweepAngle = Math.PI + angle;
      ctx.lineTo(cx + radius * Math.cos(sweepAngle), cy + radius * Math.sin(sweepAngle));
      ctx.stroke();
      
      // Draw beam area (gradient)
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, sweepAngle - 0.2 * direction, sweepAngle, direction === -1);
      ctx.lineTo(cx, cy);
      ctx.fillStyle = "rgba(16, 185, 129, 0.1)";
      ctx.fill();
      
      // Draw data points
      dataPointsRef.current.forEach(p => {
        const pAngle = Math.PI + p.angle;
        const normalizedDist = Math.min(p.distance / maxDistance, 1);
        const px = cx + radius * normalizedDist * Math.cos(pAngle);
        const py = cy + radius * normalizedDist * Math.sin(pAngle);
        
        const age = now - p.time;
        const opacity = Math.max(0, 1 - age / 3000);
        
        ctx.fillStyle = `rgba(239, 68, 68, ${opacity})`; // Red dots
        ctx.beginPath();
        ctx.arc(px, py, 4, 0, 2 * Math.PI);
        ctx.fill();
        
        // Glow
        ctx.fillStyle = `rgba(239, 68, 68, ${opacity * 0.3})`;
        ctx.beginPath();
        ctx.arc(px, py, 8, 0, 2 * Math.PI);
        ctx.fill();
      });
      
      animationFrameId = requestAnimationFrame(draw);
    };
    
    draw();
    
    return () => {
      cancelAnimationFrame(animationFrameId);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return (
    <div style={{ width: "100%", height: "100%", position: "relative", overflow: "hidden" }}>
      <canvas
        ref={canvasRef}
        style={{ display: "block", width: "100%", height: "100%" }}
      />
    </div>
  );
}
