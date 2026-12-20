import { useCallback, useEffect, useRef, useState } from "react";
import { WaterControls } from "@/components/WaterControls";
import { SigmaWater, type BoatModelId, type IslandModelId, WaterType, serializeWaterTypeId, BOAT_MODEL_OPTIONS, ISLAND_MODEL_OPTIONS } from "@sigma-water/core";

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
  const [boatModel, setBoatModel] = useState<BoatModelId>('divingBoat');
  const [islandModel, setIslandModel] = useState<IslandModelId>('boathouseIsland');
  const [collisionMode, setCollisionMode] = useState(0);
  const traceSeqRef = useRef(0);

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
      oceanRef.current.updateParameter(key, value);
      const after = oceanRef.current.getDebugParameterValue(key);
      traceControlSync('parameter.applied', { key, requested: value, after, mismatch: after !== undefined && after !== value });
    }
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

  const handleIslandModelChange = useCallback((modelId: IslandModelId) => {
    if (oceanRef.current) {
      traceControlSync('islandModel.dispatch', { requested: modelId, before: oceanRef.current.getCurrentIslandModel() });
      void oceanRef.current.setIslandModel(modelId).finally(() => {
        traceControlSync('islandModel.applied', { requested: modelId, after: oceanRef.current?.getCurrentIslandModel() });
      });
    }
    setIslandModel(modelId);
  }, [traceControlSync]);

  return (
    <div className="w-full h-screen bg-gradient-to-b from-sky-200 via-sky-300 to-blue-400 overflow-hidden flex flex-col relative">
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
            <p className="text-xl font-bold text-gray-800 mb-2">🌊 Ocean Renderer</p>
            <p className="text-sm text-gray-600 mb-4">Initializing renderer (WebGPU preferred, WebGL fallback enabled)...</p>
            <div className="w-48 h-1 bg-gray-200 rounded-full overflow-hidden">
              <div className="h-full bg-gradient-to-r from-blue-400 to-cyan-400 animate-pulse"></div>
            </div>
          </div>
        </div>
      )}

      {/* Header info */}
      {initialized && !error && (
        <div className="absolute top-4 left-4 bg-white/95 backdrop-blur-md text-gray-900 p-5 rounded-xl shadow-xl z-40 border border-white/30 max-w-sm">
          <h1 className="text-2xl font-bold bg-gradient-to-r from-blue-600 to-cyan-600 bg-clip-text text-transparent">
            🌊 Sigma Water
          </h1>
          <p className="text-sm text-gray-600 mt-1 font-medium">SIGGRAPH-Grade Ocean Renderer</p>
        </div>
      )}

      {/* Performance stats (optional) */}
      {initialized && !error && (
        <div className="absolute top-4 right-4 bg-black/60 backdrop-blur-md text-white p-3 rounded-lg z-40 font-mono text-xs border border-white/10">
          <p className="text-green-400">
            {rendererInfo.renderer === 'webgpu'
              ? '✓ WebGPU Active'
              : rendererInfo.renderer === 'webgl'
                ? '✓ WebGL Fallback Active'
                : '• Renderer Initializing'}
          </p>
          <p className="text-cyan-400">
            {rendererInfo.shaderLanguage === 'wgsl'
              ? '✓ WGSL Shaders'
              : rendererInfo.shaderLanguage === 'glsl'
                ? '✓ GLSL Fallback Shaders'
                : '• Shader Pipeline Initializing'}
          </p>
          <p className="text-yellow-400">✓ 512×512 Grid</p>
        </div>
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
          onIslandModelChange={handleIslandModelChange}
          onCollisionModeChange={setCollisionMode}
          shaderLanguage={rendererInfo.shaderLanguage}
        />
      )}

      {/* Status line */}
      {initialized && !error && (
        <div className="absolute bottom-4 left-4 bg-black/60 backdrop-blur-md text-white p-3 rounded-lg z-40 text-xs border border-white/10 font-mono space-y-1">
          <p className="text-amber-400">⚓ {BOAT_MODEL_OPTIONS.find(o => o.id === boatModel)?.label ?? boatModel}</p>
          <p className="text-emerald-400">🏝 {ISLAND_MODEL_OPTIONS.find(o => o.id === islandModel)?.label ?? islandModel}</p>
          <p className="text-slate-300">🔵 {collisionMode === 0 ? 'GLB Geometry' : 'Physics Proxies'}</p>
        </div>
      )}
    </div>
  );
}
