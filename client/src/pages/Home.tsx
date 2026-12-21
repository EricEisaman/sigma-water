import { useCallback, useEffect, useRef, useState } from "react";
import { WaterControls } from "@/components/WaterControls";
import { SigmaWater, type BoatModelId, WaterType, serializeWaterTypeId, BOAT_MODEL_OPTIONS } from "@sigma-water/core";
import { Maximize, Minimize, Volume2, VolumeX } from "lucide-react";
import { toast } from "sonner";

export default function Home() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const oceanRef = useRef<SigmaWater | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [rendererInfo, setRendererInfo] = useState<{ renderer: 'webgpu' | 'webgl' | 'unknown'; shaderLanguage: 'wgsl' | 'glsl' | 'unknown' }>({
    renderer: 'unknown',
    shaderLanguage: 'unknown',
  });
  const [boatModel, setBoatModel] = useState<BoatModelId>('lakeLaunch');
  const [driving, setDriving] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [soundBusy, setSoundBusy] = useState(false);
  const [soundError, setSoundError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const driveInputs = useRef(new Set<string>());
  const traceSeqRef = useRef(0);

  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(document.fullscreenElement !== null);
    syncFullscreen();
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch (err) {
      console.error("Unable to toggle fullscreen:", err);
      toast.error("Unable to change fullscreen mode");
    }
  }, []);

  const syncDriveInput = useCallback(() => {
    const keys = driveInputs.current;
    oceanRef.current?.setBoatDriveInput(
      Number(keys.has('forward')) - Number(keys.has('brake')),
      Number(keys.has('right')) - Number(keys.has('left')),
    );
  }, []);

  useEffect(() => {
    oceanRef.current?.setBoatDriving(driving);
    driveInputs.current.clear();
    syncDriveInput();
    if (!driving) return;
    const names: Record<string, string> = {
      KeyW: 'forward', ArrowUp: 'forward',
      KeyS: 'brake', ArrowDown: 'brake',
      KeyA: 'left', ArrowLeft: 'left',
      KeyD: 'right', ArrowRight: 'right',
    };
    const keydown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      const name = names[event.code];
      if (!name) return;
      event.preventDefault();
      driveInputs.current.add(name);
      syncDriveInput();
    };
    const keyup = (event: KeyboardEvent) => {
      const name = names[event.code];
      if (!name) return;
      driveInputs.current.delete(name);
      syncDriveInput();
    };
    const clear = () => {
      driveInputs.current.clear();
      syncDriveInput();
    };
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      window.removeEventListener('blur', clear);
      clear();
    };
  }, [driving, syncDriveInput]);

  const traceControlSync = useCallback((event: string, payload: Record<string, unknown>) => {
    if (!import.meta.env.DEV) {
      return;
    }

    traceSeqRef.current += 1;
    console.debug(`[control-sync:${traceSeqRef.current}] ${event}`, payload);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let oceanInstance: SigmaWater | null = null;

    const initializeScene = async () => {
      try {
        console.log("🎬 SIGGRAPH Ocean Renderer - Initializing...");

        // Create and initialize ocean
        const ocean = new SigmaWater(canvas, {
          assetBaseUrl: `${import.meta.env.BASE_URL}assets`,
          // React owns listener lifecycle in this integration layer.
          enableGlobalListeners: false,
          enableSkyDome: new URLSearchParams(window.location.search).get('skydome') !== 'false',
        });
        await ocean.initialize();

        if (disposed) {
          ocean.dispose();
          return;
        }

        oceanInstance = ocean;
        oceanRef.current = ocean;
        setRendererInfo(ocean.getRendererInfo());

        setInitialized(true);
        setLoading(false);
        console.log("✅ Ocean scene initialized successfully");

        // Babylon blessed pattern: canvas host owns resize subscription and cleanup.
        const handleResize = () => {
          ocean.resize();
        };
        const handleHostKeyDown = (event: KeyboardEvent) => {
          if (event.key === 'Shift') {
            ocean.setSpeedBoostActive(true);
          }
        };
        const handleHostKeyUp = (event: KeyboardEvent) => {
          if (event.key === 'Shift') {
            ocean.setSpeedBoostActive(false);
          }
        };
        const handleWindowBlur = () => {
          ocean.setSpeedBoostActive(false);
        };

        handleResize();
        window.addEventListener("resize", handleResize);
        window.addEventListener("keydown", handleHostKeyDown);
        window.addEventListener("keyup", handleHostKeyUp);
        window.addEventListener("blur", handleWindowBlur);
        return () => {
          window.removeEventListener("resize", handleResize);
          window.removeEventListener("keydown", handleHostKeyDown);
          window.removeEventListener("keyup", handleHostKeyUp);
          window.removeEventListener("blur", handleWindowBlur);
          ocean.setSpeedBoostActive(false);
        };
      } catch (err) {
        if (disposed) return;
        const errorMsg = err instanceof Error ? err.message : "Unknown error";
        console.error("❌ Initialization error:", err);
        setError(errorMsg);
        setLoading(false);
        return () => {};
      }
    };

    let removeResizeListener: (() => void) | undefined;
    void initializeScene().then((cleanup) => {
      removeResizeListener = cleanup;
    });

    return () => {
      disposed = true;
      removeResizeListener?.();
      oceanInstance?.dispose();
      oceanRef.current = null;
    };
  }, []);

  const handleParameterChange = useCallback((key: string, value: number) => {
    if (oceanRef.current) {
      const before = oceanRef.current.getDebugParameterValue(key);
      traceControlSync('parameter.dispatch', { key, requested: value, before });
      try {
        oceanRef.current.updateParameter(key, value);
      } catch (err) {
        console.error('Unable to apply setting:', err);
        toast.error(err instanceof Error ? err.message : 'Unable to apply setting');
        return false;
      }
      const after = oceanRef.current.getDebugParameterValue(key);
      traceControlSync('parameter.applied', { key, requested: value, after, mismatch: after !== undefined && after !== value });
    }
    return true;
  }, [traceControlSync]);

  const handleCameraChange = useCallback((x: number, y: number, z: number) => {
    if (oceanRef.current) {
      oceanRef.current.updateCamera(x, y, z);
    }
  }, []);

  const handleTopDownView = useCallback(() => {
    if (oceanRef.current) {
      oceanRef.current.setTopDownView(260);
    }
  }, []);

  const handleShaderChange = useCallback((waterType: WaterType) => {
    if (oceanRef.current) {
      const nextShader = serializeWaterTypeId(waterType);
      traceControlSync('shader.dispatch', { requested: nextShader, before: oceanRef.current.getCurrentShader() });
      void oceanRef.current.switchShader(nextShader).finally(() => {
        traceControlSync('shader.applied', { requested: nextShader, after: oceanRef.current?.getCurrentShader() });
      });
    }
  }, [traceControlSync]);

  const handleSkyPresetChange = useCallback((skyPresetFile: string) => {
    if (oceanRef.current) {
      const requestedPath = `${import.meta.env.BASE_URL}assets/images/${skyPresetFile}`;
      traceControlSync('sky.dispatch', { requested: requestedPath, before: oceanRef.current.getCurrentEnvironmentMapPath() });
      void oceanRef.current.switchSky(requestedPath).finally(() => {
        traceControlSync('sky.applied', { requested: requestedPath, after: oceanRef.current?.getCurrentEnvironmentMapPath() });
      });
    }
  }, [traceControlSync]);

  const handleBoatModelChange = useCallback((modelId: BoatModelId) => {
    if (oceanRef.current) {
      traceControlSync('boatModel.dispatch', { requested: modelId, before: oceanRef.current.getCurrentBoatModel() });
      void oceanRef.current.setBoatModel(modelId).finally(() => {
        traceControlSync('boatModel.applied', { requested: modelId, after: oceanRef.current?.getCurrentBoatModel() });
      });
    }
    setBoatModel(modelId);
  }, [traceControlSync]);

  const toggleSound = useCallback(async () => {
    const ocean = oceanRef.current;
    if (!ocean || soundBusy) return;
    setSoundBusy(true);
    setSoundError(null);
    try {
      await ocean.setSoundEnabled(!soundEnabled);
      if (oceanRef.current === ocean) setSoundEnabled(!soundEnabled);
    } catch (err) {
      console.error("Lake audio failed:", err);
      if (oceanRef.current === ocean) {
        setSoundEnabled(false);
        setSoundError(err instanceof Error ? err.message : "Unable to play lake sounds");
      }
    } finally {
      if (oceanRef.current === ocean) setSoundBusy(false);
    }
  }, [soundBusy, soundEnabled]);

  return (
    <div className="relative flex h-dvh w-full flex-col overflow-hidden bg-gradient-to-b from-sky-200 via-sky-300 to-blue-400">
      {/* Canvas */}
      <canvas
        ref={canvasRef}
        className="w-full h-full absolute inset-0"
        style={{ display: "block" }}
      />

      {/* Error display */}
      {error && (
        <div className="absolute top-4 left-4 bg-red-900/95 backdrop-blur-sm text-white p-5 rounded-xl shadow-2xl z-50 max-w-md border border-red-700/50">
          <p className="font-bold text-lg mb-2">⚠️ Initialization Error</p>
          <p className="text-sm mb-3">{error}</p>
          <p className="text-xs text-red-200">
            💡 <strong>Troubleshooting:</strong>
            <br />• WebGPU is preferred; WebGL fallback is used automatically when needed
            <br />• Check browser console for detailed errors
            <br />• Try refreshing the page
          </p>
        </div>
      )}

      {/* Loading indicator */}
      {loading && !error && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/40 backdrop-blur-sm z-40">
          <div className="bg-white/98 backdrop-blur-md rounded-2xl p-8 shadow-2xl text-center border border-white/20">
            <div className="mb-6 flex justify-center">
              <div className="relative w-16 h-16">
                <div className="absolute inset-0 rounded-full border-4 border-blue-200 border-t-blue-600 animate-spin"></div>
                <div className="absolute inset-2 rounded-full border-2 border-transparent border-r-blue-400 animate-spin" style={{ animationDirection: 'reverse', animationDuration: '1.5s' }}></div>
              </div>
            </div>
            <p className="text-xl font-bold text-gray-800 mb-2">SIGMA WATER</p>
            <p className="text-sm text-gray-600 mb-4">Initializing WebGL2 renderer...</p>
            <div className="w-48 h-1 bg-gray-200 rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-r from-blue-400 to-cyan-400 animate-pulse"></div>
            </div>
          </div>
        </div>
      )}

      {/* Header info */}
      {initialized && !error && (
        <div className="absolute left-4 top-4 z-40 max-w-[calc(100%-5.5rem)] rounded-2xl border border-white/50 bg-white/90 p-3 text-slate-900 shadow-xl backdrop-blur-md sm:p-4">
          <div className="flex items-center gap-4">
            <div>
              <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">Sigma Water</h1>
              <p className="mt-0.5 text-[10px] font-semibold tracking-widest text-slate-500 sm:text-xs">FINE WATER FOR SIGMAS</p>
            </div>
            <button type="button" onClick={toggleSound} disabled={soundBusy}
              aria-label={soundEnabled ? "Mute lake sounds" : "Play lake sounds"}
              aria-pressed={soundEnabled} title={soundEnabled ? "Mute lake sounds" : "Play lake sounds"}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700 transition-colors hover:bg-slate-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50">
              {soundEnabled ? <Volume2 size={19} aria-hidden="true" /> : <VolumeX size={19} aria-hidden="true" />}
            </button>
          </div>
          {soundError && <p role="alert" className="mt-2 text-sm text-red-700">{soundError}</p>}
        </div>
      )}

      {initialized && !error && (
        <button
          type="button"
          onClick={toggleFullscreen}
          disabled={!document.fullscreenEnabled}
          aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          aria-pressed={isFullscreen}
          title={!document.fullscreenEnabled ? "Fullscreen is unavailable" : isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
          className="absolute right-4 top-4 z-40 flex h-11 w-11 items-center justify-center rounded-xl border border-white/50 bg-white/90 text-slate-700 shadow-xl backdrop-blur-md transition-colors hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isFullscreen ? <Minimize size={20} aria-hidden="true" /> : <Maximize size={20} aria-hidden="true" />}
        </button>
      )}

      {/* Water Controls */}
      {initialized && !error && (
        <WaterControls
          onParameterChange={handleParameterChange}
          onCameraChange={handleCameraChange}
          onTopDownView={handleTopDownView}
          onShaderChange={handleShaderChange}
          onSkyPresetChange={handleSkyPresetChange}
          onBoatModelChange={handleBoatModelChange}
          renderer={rendererInfo.renderer}
          shaderLanguage={rendererInfo.shaderLanguage}
        />
      )}

      {/* Status line */}
      {initialized && !error && (
        <div className={`absolute left-4 z-40 max-w-[calc(100%-2rem)] space-y-2 rounded-xl border border-white/10 bg-slate-900/85 p-3 text-xs text-white shadow-xl backdrop-blur-md ${driving ? 'bottom-20 sm:bottom-4' : 'bottom-4 max-w-[calc(100%-9rem)]'}`}>
          <p className="font-medium text-slate-300">{BOAT_MODEL_OPTIONS.find(o => o.id === boatModel)?.label ?? boatModel}</p>
          <button type="button" className="rounded-lg bg-blue-600 px-3 py-2 font-semibold text-white transition-colors hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            onClick={() => setDriving(value => !value)}>
            {driving ? 'Exit boat driving' : 'Drive boat'}
          </button>
          {driving && (
            <>
              <p>{boatModel === 'lakeKayak' ? 'W / ↑ paddle · S / ↓ stop' : 'W / ↑ accelerate · S / ↓ brake'} · A D / ← → steer</p>
              <p>Scroll to zoom</p>
              <div className="flex flex-wrap gap-2">
                {([
                  ['left', 'Steer left'], ['forward', boatModel === 'lakeKayak' ? 'Paddle' : 'Accelerate'],
                  ['brake', boatModel === 'lakeKayak' ? 'Stop paddling' : 'Brake'], ['right', 'Steer right'],
                ] as const).map(([name, label]) => (
                  <button key={name} type="button" aria-label={label}
                    className="touch-none rounded-lg bg-slate-700 px-3 py-2 transition-colors hover:bg-slate-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    onPointerDown={(event) => {
                      event.currentTarget.setPointerCapture(event.pointerId);
                      driveInputs.current.add(name);
                      syncDriveInput();
                    }}
                    onPointerUp={() => { driveInputs.current.delete(name); syncDriveInput(); }}
                    onPointerCancel={() => { driveInputs.current.delete(name); syncDriveInput(); }}>
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
