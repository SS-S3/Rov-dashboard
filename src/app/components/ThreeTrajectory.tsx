import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

interface Point3D { x: number; y: number; z: number }

export function ThreeTrajectory({ trajectory }: { trajectory: Point3D[] }) {
  const mountRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    line: THREE.Line | null;
    shadowLine: THREE.Line | null;
    animId: number;
  } | null>(null);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const w = el.clientWidth;
    const h = el.clientHeight;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(w, h);
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setClearColor(0xffffff);
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 1000);
    camera.position.set(8, 8, 8);
    camera.lookAt(0, 0, 0);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;

    // Grid
    const gridHelper = new THREE.GridHelper(20, 20, 0xe2e8f0, 0xe2e8f0);
    scene.add(gridHelper);

    // Axes
    const axesMat = (color: number) => new THREE.LineBasicMaterial({ color });
    const axLen = 5;
    const addAxis = (dir: THREE.Vector3, color: number) => {
      const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0,0), dir.clone().multiplyScalar(axLen)]);
      scene.add(new THREE.Line(geo, axesMat(color)));
    };
    addAxis(new THREE.Vector3(1,0,0), 0xdc2626);
    addAxis(new THREE.Vector3(0,1,0), 0x16a34a);
    addAxis(new THREE.Vector3(0,0,1), 0x0284c7);

    // Start marker
    const startGeo = new THREE.SphereGeometry(0.2, 8, 8);
    const startMesh = new THREE.Mesh(startGeo, new THREE.MeshBasicMaterial({ color: 0x16a34a }));
    scene.add(startMesh);

    // Current position marker
    const currGeo = new THREE.SphereGeometry(0.25, 8, 8);
    const currMesh = new THREE.Mesh(currGeo, new THREE.MeshBasicMaterial({ color: 0x0284c7 }));
    scene.add(currMesh);

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    sceneRef.current = { renderer, scene, camera, controls, line: null, shadowLine: null, animId };

    const handleResize = () => {
      const w2 = el.clientWidth;
      const h2 = el.clientHeight;
      renderer.setSize(w2, h2);
      camera.aspect = w2 / h2;
      camera.updateProjectionMatrix();
    };
    window.addEventListener("resize", handleResize);

    return () => {
      window.removeEventListener("resize", handleResize);
      cancelAnimationFrame(animId);
      renderer.dispose();
      el.removeChild(renderer.domElement);
    };
  }, []);

  useEffect(() => {
    const ref = sceneRef.current;
    if (!ref || trajectory.length < 2) return;

    const { scene } = ref;

    // Remove prior line + shadow
    if (ref.line) {
      scene.remove(ref.line);
      ref.line.geometry.dispose();
      (ref.line.material as THREE.Material).dispose?.();
      ref.line = null;
    }
    if (ref.shadowLine) {
      scene.remove(ref.shadowLine);
      ref.shadowLine.geometry.dispose();
      (ref.shadowLine.material as THREE.Material).dispose?.();
      ref.shadowLine = null;
    }

    const ptsRaw = trajectory.map((p) => new THREE.Vector3(p.x, p.y, p.z));

    // Compute bounds to normalize/scale to a consistent box.
    let minX = Infinity,
      minY = Infinity,
      minZ = Infinity;
    let maxX = -Infinity,
      maxY = -Infinity,
      maxZ = -Infinity;

    for (const v of ptsRaw) {
      minX = Math.min(minX, v.x);
      maxX = Math.max(maxX, v.x);
      minY = Math.min(minY, v.y);
      maxY = Math.max(maxY, v.y);
      minZ = Math.min(minZ, v.z);
      maxZ = Math.max(maxZ, v.z);
    }

    const center = new THREE.Vector3((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
    const sizeX = maxX - minX;
    const sizeY = maxY - minY;
    const sizeZ = maxZ - minZ;
    const maxSize = Math.max(sizeX, sizeY, sizeZ) || 1;

    // Target half-size of the normalized box (keep visible with current camera settings).
    const targetHalf = 4.5;
    const scale = targetHalf / maxSize;

    const pts = ptsRaw.map((p) => p.sub(center).multiplyScalar(scale));

    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: 0x7c3aed, linewidth: 2 });
    const line = new THREE.Line(geo, mat);
    scene.add(line);
    ref.line = line;

    // Shadow on XZ plane, using the same normalized/scaled transform (project y to 0 after transform).
    const shadowPts = pts.map((p) => new THREE.Vector3(p.x, 0, p.z));
    const shadowGeo = new THREE.BufferGeometry().setFromPoints(shadowPts);
    const shadowMat = new THREE.LineBasicMaterial({ color: 0xcbd5e1 });
    const shadow = new THREE.Line(shadowGeo, shadowMat);
    scene.add(shadow);
    ref.shadowLine = shadow;
  }, [trajectory]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <div ref={mountRef} style={{ width: "100%", height: "100%" }} />
      <div style={{ position: "absolute", top: 8, left: 8, fontSize: 9, color: "#64748b", letterSpacing: "0.08em", textTransform: "uppercase", fontFamily: "Inter, sans-serif", pointerEvents: "none" }}>3D TRAJECTORY</div>
      <div style={{ position: "absolute", bottom: 8, right: 8, display: "flex", gap: 8, pointerEvents: "none" }}>
        <span style={{ fontSize: 8, color: "#94a3b8", fontFamily: "JetBrains Mono, monospace" }}>E→</span>
        <span style={{ fontSize: 8, color: "#94a3b8", fontFamily: "JetBrains Mono, monospace" }}>N↑</span>
      </div>
    </div>
  );
}
