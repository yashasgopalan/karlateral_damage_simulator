import { Canvas, useThree } from "@react-three/fiber";
import { SplatMesh } from "./components/spark/SplatMesh";
import { SparkRenderer } from "./components/spark/SparkRenderer";
import { FogHUD } from "./FogOverlay";
import { FogSimulationOverlay } from "./FogSimulationOverlay";
import { FPSController } from "./FPSController";
import { computeFog, type FogParams } from "./VolumetricFog";
import { useMemo, useRef, useState, useEffect } from "react";
import type { SplatMesh as SparkSplatMesh } from "@sparkjsdev/spark";

// ─── App — owns all fog state so both HUD and R3F scene share it ─────────────
function App() {
  const [params, setParams] = useState<FogParams>({ temp: 15, wind: 5, humid: 70, smoke: 0 });
  const [locked, setLocked] = useState(false);

  const stats = useMemo(() => computeFog(params), [params]);

  useEffect(() => {
    const handler = () => setLocked(!!document.pointerLockElement);
    document.addEventListener("pointerlockchange", handler);
    return () => document.removeEventListener("pointerlockchange", handler);
  }, []);

  return (
    <div className="relative flex h-screen w-screen bg-black overflow-hidden">
      <Canvas
        className="absolute inset-0"
        gl={{ antialias: false, alpha: false }}
        camera={{ fov: 75, near: 0.1, far: 500 }}
      >
        <Scene />
      </Canvas>

      {/* 2D fog overlay — same physics as HUD, no 3D post-process */}
      <FogSimulationOverlay params={params} stats={stats} />

      {/* HUD — pointer-events-none on wrapper, panel re-enables them */}
      <div className="absolute inset-0 pointer-events-none">
        <FogHUD params={params} stats={stats} locked={locked} onChange={setParams} />
      </div>
    </div>
  );
}

// ─── Scene — rendered inside the R3F Canvas ──────────────────────────────────
function Scene() {
  const renderer = useThree((state) => state.gl);
  const meshRef  = useRef<SparkSplatMesh>(null);

  const sparkRendererArgs = useMemo(() => ({ renderer }), [renderer]);
  const splatMeshArgs     = useMemo(() => ({ url: "/vibrant-urban-cityscape-fog.spz" }) as const, []);

  return (
    <>
      {/* FPS Controller — replaces Controls (orbit) */}
      <FPSController speed={8} sprintSpeed={20} sensitivity={0.0015} />

      {/* Gaussian splat city */}
      <SparkRenderer args={[sparkRendererArgs]}>
        <SplatMesh ref={meshRef} args={[splatMeshArgs]} />
      </SparkRenderer>
    </>
  );
}

export default App;
