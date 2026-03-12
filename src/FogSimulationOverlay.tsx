import type { FogParams, FogStats } from "./VolumetricFog";

export interface FogSimulationOverlayProps {
  params: FogParams;
  stats: FogStats;
}

/**
 * Fog overlay with depth-style falloff:
 * - Depth mask: far (top + edges) gets more fog; as density increases, higher depths "disappear".
 * - Fog (humidity) + smoke (grey-black) + wind motion + cold = thicker.
 */
export function FogSimulationOverlay({ params, stats }: FogSimulationOverlayProps) {
  const { temp, wind, humid, smoke } = params;

  const coldBoost = temp < 15 ? 1 + ((15 - temp) / 15) * 0.6 : 1;

  // Fog density from humidity; when dense, far depths should disappear
  const humidNorm = humid / 100;
  const fogDensity = Math.min(0.95, humidNorm * 0.95 * coldBoost);

  // Depth-style mask: treat "far" as top + distance from bottom-center (horizon).
  // As fog density increases, far (high depth) gets more opacity → disappears.
  const farAlpha = Math.min(0.98, fogDensity * 0.98);   // far depth = heavy fog
  const midAlpha = fogDensity * 0.45;                    // mid depth
  const nearAlpha = fogDensity * 0.06;                   // near = barely any
  const fogColor = "248, 252, 255";

  // Single radial depth map: center at bottom (horizon) = near = clear; edges/top = far = foggy.
  // Denser fog → higher farAlpha → far depths disappear.
  const fogGradient = `radial-gradient(ellipse 150% 130% at 50% 110%,
    transparent 0%,
    rgba(${fogColor}, ${nearAlpha}) 30%,
    rgba(${fogColor}, ${midAlpha}) 55%,
    rgba(${fogColor}, ${farAlpha}) 80%,
    rgba(${fogColor}, ${farAlpha}) 100%)`;

  // Smoke layer (greyish-black)
  const smokeNorm = smoke / 100;
  const smokeDensity = Math.min(0.85, smokeNorm * 0.9 * coldBoost);
  const smokeColor = `rgba(55,52,58,${smokeDensity * 0.85})`;
  const smokeGradient = `linear-gradient(105deg, ${smokeColor} 0%, rgba(45,42,48,${smokeDensity * 0.7}) 30%, ${smokeColor} 50%, rgba(50,48,52,${smokeDensity * 0.75}) 100%)`;

  const windSpeed = Math.min(25, wind);
  const hasWind = windSpeed >= 0.3;
  const driftDuration = hasWind ? Math.max(2.5, 14 - windSpeed * 0.6) : 0;

  return (
    <div className="absolute inset-0 pointer-events-none" aria-hidden>
      {/* Fog with depth mask: higher depth (far) disappears as density increases */}
      <div
        className="absolute inset-0"
        style={{
          background: fogGradient,
          backgroundSize: "115% 115%",
          mixBlendMode: "normal",
          transition: "background 0.5s ease-out",
          animation:
            hasWind && driftDuration > 0
              ? `fogWindDrift ${driftDuration}s ease-in-out infinite`
              : "none",
        }}
      />
      {/* Smoke layer */}
      <div
        className="absolute inset-0"
        style={{
          background: smokeGradient,
          backgroundSize: "130% 130%",
          mixBlendMode: "multiply",
          transition: "background 0.5s ease-out",
          animation:
            hasWind && driftDuration > 0
              ? `smokeWindDrift ${driftDuration * 1.2}s ease-in-out infinite`
              : "none",
        }}
      />
    </div>
  );
}
