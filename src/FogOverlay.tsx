import { useState, useCallback, useEffect, type ChangeEvent } from "react";
import { computeFog, type FogParams, type FogStats } from "./VolumetricFog";

interface FogHUDProps {
  params: FogParams;
  stats: FogStats;
  locked: boolean;
  onChange: (params: FogParams) => void;
}

export function FogHUD({ params, stats, locked, onChange }: FogHUDProps) {
  const set = (key: keyof FogParams) => (e: ChangeEvent<HTMLInputElement>) =>
    onChange({ ...params, [key]: parseFloat(e.target.value) });

  const thumbCls = "[&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:cursor-pointer";

  return (
    <>
      {/* Status badge */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1 pointer-events-none">
        <div
          style={{ fontFamily: "'Courier New', monospace" }}
          className="bg-[#03080ecc] border border-[#102030] px-4 py-1 text-[0.6rem] uppercase tracking-wider text-[#5ac4f0] whitespace-nowrap"
        >
          — {stats.type} —
        </div>
        {!locked && (
          <div
            style={{ fontFamily: "'Courier New', monospace" }}
            className="bg-[#03080ecc] border border-[#203040] px-4 py-1 text-[0.58rem] uppercase tracking-widest text-[#e87050] animate-pulse whitespace-nowrap"
          >
            CLICK TO ENTER · WASD MOVE · SHIFT SPRINT · SPACE/Q VERTICAL
          </div>
        )}
      </div>

      {/* Controls panel */}
      <div
        style={{ fontFamily: "'Courier New', monospace" }}
        className="absolute bottom-0 left-0 right-0 bg-[#07111af0] border-t border-[#102030] p-3 grid grid-cols-2 sm:grid-cols-4 gap-4 pointer-events-auto text-[#b8d4e8] text-xs"
      >
        {/* Temperature */}
        <div className="flex flex-col gap-1">
          <div className="flex justify-between items-baseline">
            <span className="uppercase tracking-wider text-[#2e4e62]">Temperature</span>
            <span className="font-bold text-[#e87050] min-w-[3rem] text-right">{params.temp}°C</span>
          </div>
          <input type="range" min={-10} max={40} step={0.5} value={params.temp} onChange={set("temp")}
            className={`w-full h-0.5 bg-[#102030] rounded-sm appearance-none cursor-pointer ${thumbCls} [&::-webkit-slider-thumb]:bg-[#e87050]`}
          />
          <span className="text-[#2e4e62] text-[0.54rem]">Dew spread: {stats.spread}°C</span>
        </div>

        {/* Wind */}
        <div className="flex flex-col gap-1">
          <div className="flex justify-between items-baseline">
            <span className="uppercase tracking-wider text-[#2e4e62]">Wind</span>
            <span className="font-bold text-[#78c8f0] min-w-[3rem] text-right">{params.wind} m/s</span>
          </div>
          <input type="range" min={0} max={25} step={0.5} value={params.wind} onChange={set("wind")}
            className={`w-full h-0.5 bg-[#102030] rounded-sm appearance-none cursor-pointer ${thumbCls} [&::-webkit-slider-thumb]:bg-[#78c8f0]`}
          />
          <span className="text-[#2e4e62] text-[0.54rem]">Dispersal: ×{stats.windDisp.toFixed(2)}</span>
        </div>

        {/* Humidity */}
        <div className="flex flex-col gap-1">
          <div className="flex justify-between items-baseline">
            <span className="uppercase tracking-wider text-[#2e4e62]">Humidity</span>
            <span className="font-bold text-[#5ac8a0] min-w-[3rem] text-right">{params.humid}%</span>
          </div>
          <input type="range" min={0} max={100} step={1} value={params.humid} onChange={set("humid")}
            className={`w-full h-0.5 bg-[#102030] rounded-sm appearance-none cursor-pointer ${thumbCls} [&::-webkit-slider-thumb]:bg-[#5ac8a0]`}
          />
          <span className="text-[#2e4e62] text-[0.54rem]">LWC: {stats.lwc.toFixed(3)} g/m³</span>
          <span className="text-[#2e4e62] text-[0.54rem]">Visibility: {stats.visibilityKm.toFixed(1)} km</span>
        </div>

        {/* Smoke */}
        <div className="flex flex-col gap-1">
          <div className="flex justify-between items-baseline">
            <span className="uppercase tracking-wider text-[#2e4e62]">Smoke</span>
            <span className="font-bold text-[#c8b8d8] min-w-[3rem] text-right">{params.smoke}%</span>
          </div>
          <input type="range" min={0} max={100} step={1} value={params.smoke} onChange={set("smoke")}
            className={`w-full h-0.5 bg-[#102030] rounded-sm appearance-none cursor-pointer ${thumbCls} [&::-webkit-slider-thumb]:bg-[#c8b8d8]`}
          />
          <span className="text-[#2e4e62] text-[0.54rem]">Soot σ: {stats.ss.toFixed(3)}</span>
        </div>
      </div>
    </>
  );
}

// Convenience wrapper that owns the state
export function FogOverlay() {
  const [params, setParams] = useState<FogParams>({ temp: 15, wind: 5, humid: 70, smoke: 0 });
  const [stats,  setStats]  = useState<FogStats>(() => computeFog(params));
  const [locked, setLocked] = useState(false);

  const onChange = useCallback((p: FogParams) => {
    setParams(p);
    setStats(computeFog(p));
  }, []);

  useEffect(() => {
    document.addEventListener("pointerlockchange", () => {
      setLocked(!!document.pointerLockElement);
    });
  }, []);

  return <FogHUD params={params} stats={stats} locked={locked} onChange={onChange} />;
}
