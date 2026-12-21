/**
 * Photorealistic Ocean Renderer - Babylon.js 9 + WebGPU/WebGL + WGSL/GLSL
 * Pure modular shader system - NO inline shader code
 */

import {
  Engine,
  WebGPUEngine,
  Scene,
  FreeCamera,
  DirectionalLight,
  HemisphericLight,
  ShadowGenerator,
  Mesh,
  AbstractMesh,
  TransformNode,
  Matrix,
  Plane,
  Quaternion,
  RenderTargetTexture,
  Vector3,
  Color3,
  Color4,
  BaseTexture,
  EXRCubeTexture,
  HDRCubeTexture,
  DepthRenderer,
  Constants,
  RawTexture,
  Texture,
  ShaderLanguage,
  ShaderMaterial,
  SSAO2RenderingPipeline,
} from '@babylonjs/core';
import { parseWaterTypeId, type WaterTypeId } from '../water/WaterTypeRegistry';
import { getDefaultBoatYOffset, normalizeBoatModelId, type BoatModelId } from '../models/objectModels';
import { createLakeLaunch, type LakeLaunchModel } from '../models/LakeLaunch';
import { createLakeKayak } from '../models/LakeKayak';
import { ShaderRegistry } from './shaders/ShaderRegistry';
import { SHADER_DEFINITIONS } from './shaders/definitions';
import { filterParameterStateForShader, isParameterSupportedForShader, type ShaderContractLanguage } from './water/ShaderParameterFilter';
import { RippleFluxSimulation } from './water/RippleFluxSimulation';
import { WaterMeshFactory } from './water/WaterMeshFactory';
import { boostedCameraSpeed, topDownCameraPosition } from './camera';
import { buildIntersectionFoamField } from './water/IntersectionFoamField';
import { buildLakeSurfaceAtlasData, createLakeSurfaceAtlas, sampleLakeDisplacement } from './water/LakeSurfaceAtlas';
import { level } from './lake/LakeWorld';
import { createLakeTerrain, createTerrainSampler } from './lake/LakeTerrain';
import { createLakeForest } from './lake/LakeForest';
import { createLakeMountains } from './lake/LakeMountains';
import { LakeBoatDrive } from './lake/LakeBoatDrive';
import { LakeWake } from './lake/LakeWake';
import { sampleLakeWaterMeshHeight } from './lake/LakeWaterMesh';
import { UnderwaterPostProcess } from './lake/UnderwaterPostProcess';
import { LakeAudio } from './lake/LakeAudio';
import { DEFAULT_VOLUMETRIC_FOG, VolumetricFog } from './lake/VolumetricFog';

export interface SigmaWaterConfig {
  assetBaseUrl?: string;
  environmentMapPath?: string;
  modelsBasePath?: string;
  enableGlobalListeners?: boolean;
  enableSkyDome?: boolean;
}

const BOAT_INSTANCE_NUMBER = 1;
const BOAT_TOP_LEVEL_NAME = `boat_${BOAT_INSTANCE_NUMBER}`;
const DEFAULT_BOAT_X = 11.2;
const DEFAULT_BOAT_Z = 168.2;
const LAKE_LEVEL = level(DEFAULT_BOAT_Z);
export const DEFAULT_AMBIENT_LIGHT = 0.45;
export const DEFAULT_DIRECTIONAL_LIGHT = 4.4;

export class SigmaWater {
  private canvas: HTMLCanvasElement;
  private config: Required<SigmaWaterConfig>;
  private engine: Engine | WebGPUEngine | null = null;
  private scene: Scene | null = null;
  private camera: FreeCamera | null = null;
  private reflectionCamera: FreeCamera | null = null;
  private oceanMesh: Mesh | null = null;
  private lakeReflectionTarget: RenderTargetTexture | null = null;
  private lakeRefractionTarget: RenderTargetTexture | null = null;
  private lakeReflectionDepthRenderer: DepthRenderer | null = null;
  private lakeSurfaceAtlas: RawTexture | null = null;
  private lakeSurfaceAtlasData: Uint8Array | null = null;
  private shadowGenerator: ShadowGenerator | null = null;
  private ambientLight: HemisphericLight | null = null;
  private directionalLight: DirectionalLight | null = null;
  private readonly shadowBoundMaterials = new WeakSet<ShaderMaterial>();
  private skyboxMesh: Mesh | null = null;
  private shaderRegistry: ShaderRegistry | null = null;
  private currentShaderName: WaterTypeId = 'lake';
  private activeShaderLanguage: ShaderLanguage | null = null;
  private activeRenderer: 'webgpu' | 'webgl' | null = null;
  private depthRenderer: DepthRenderer | null = null;
  private parameterState: Record<string, number> = {};
  private lastFrameTimeMs = 0;
  private lastAdaptiveRetierCheckMs = 0;
  private elapsedTime = 0;
  private hasLoggedFirstFrame = false;
  private boatRoot: TransformNode | null = null;
  private boatModel: LakeLaunchModel | null = null;
  private boatMeshes: AbstractMesh[] = [];
  private boatModelId: BoatModelId = 'lakeLaunch';
  private boatCollisionCenter = new Vector3(DEFAULT_BOAT_X, LAKE_LEVEL, DEFAULT_BOAT_Z);
  private boatCollisionRadius = 2.2;
  private boatIntersectionFactor = 0;
  private boatIntersectionFoamTexture: RawTexture | null = null;
  private boatIntersectionFoamFieldBounds: [number, number, number, number] = [-16, -28, 8, 8];
  private boatIntersectionFoamFieldBoundsBase: [number, number, number, number] = [-16, -28, 8, 8];
  private boatIntersectionFoamFieldBakeCenterXZ: [number, number] = [-12, -24];
  private boatIntersectionFoamFieldMaxDistance = 6;
  private boatIntersectionFoamFieldValid = 0;
  private boatIntersectionFoamFieldCacheKey: string | null = null;
  private underwaterFactor = 0;
  private underwaterPostProcess: UnderwaterPostProcess | null = null;
  private lakeAudio: LakeAudio | null = null;
  private ssaoPipeline: SSAO2RenderingPipeline | null = null;
  private volumetricFog: VolumetricFog | null = null;
  private boatVerticalVelocity = 0;
  private boatRippleVelocity = new Vector3(0, 0, 0);
  private boatHeadingYaw = 0;
  private boatHeadingYawInitialized = false;
  private readonly boatDrive = new LakeBoatDrive();
  private lakeWake: LakeWake | null = null;
  private boatDriving = false;
  private boatDriveThrottle = 0;
  private boatDriveSteering = 0;
  private rippleFluxSimulation: RippleFluxSimulation | null = null;
  private ripplePointerActive = false;
  private readonly defaultRippleFluxFieldSize = 120;
  private readonly baseCameraSpeed = 0.5;
  private readonly speedBoostMultiplier = 4;
  private isSpeedBoostActive = false;
  private isMoveUpActive = false;
  private isMoveDownActive = false;
  private readonly handleResize = (): void => {
    this.engine?.resize();
    this.resizeLakeRenderTargets();
  };
  private readonly handleCanvasPointerDown = (event: PointerEvent): void => {
    if (event.button !== 0) {
      return;
    }
    this.ripplePointerActive = true;
    this.injectRippleFluxPointerImpulse(event);
  };
  private readonly handleCanvasPointerMove = (event: PointerEvent): void => {
    if (!this.ripplePointerActive) {
      return;
    }
    this.injectRippleFluxPointerImpulse(event);
  };
  private readonly handleCanvasPointerUp = (): void => {
    this.ripplePointerActive = false;
  };
  private readonly handleCanvasWheel = (event: WheelEvent): void => {
    if (!this.boatDriving || !this.camera || !this.boatRoot || event.ctrlKey) return;
    const offset = this.camera.position.subtract(this.boatRoot.position);
    const distance = offset.length();
    if (distance < 0.0001) return;
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.canvas.clientHeight : 1);
    const nextDistance = Math.max(2, Math.min(300, distance * Math.exp(Math.max(-400, Math.min(400, delta)) * 0.0015)));
    this.camera.position.copyFrom(this.boatRoot.position.add(offset.scale(nextDistance / distance)));
    event.preventDefault();
  };
  private applySpeedBoostState(active: boolean): void {
    this.isSpeedBoostActive = active;
    if (!this.camera) {
      return;
    }
    this.camera.speed = boostedCameraSpeed(this.baseCameraSpeed, active, this.speedBoostMultiplier);
  }
  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.camera) {
      return;
    }

    if (event.key === 'Shift') {
      if (this.isSpeedBoostActive) {
        return;
      }
      this.applySpeedBoostState(true);
      return;
    }

    if (event.code === 'KeyQ') {
      this.isMoveUpActive = true;
      return;
    }

    if (event.code === 'KeyE') {
      this.isMoveDownActive = true;
    }
  };
  private readonly handleKeyUp = (event: KeyboardEvent): void => {
    if (!this.camera) {
      return;
    }

    if (event.key === 'Shift') {
      if (!this.isSpeedBoostActive) {
        return;
      }
      this.applySpeedBoostState(false);
      return;
    }

    if (event.code === 'KeyQ') {
      this.isMoveUpActive = false;
      return;
    }

    if (event.code === 'KeyE') {
      this.isMoveDownActive = false;
    }
  };

  constructor(canvas: HTMLCanvasElement, config: SigmaWaterConfig = {}) {
    this.canvas = canvas;
    const assetBaseUrl = config.assetBaseUrl ?? '/assets';
    this.config = {
      assetBaseUrl,
      environmentMapPath: config.environmentMapPath ?? `${assetBaseUrl}/images/citrus_orchard_road_puresky_1k.exr`,
      modelsBasePath: config.modelsBasePath ?? `${assetBaseUrl}/models/`,
      enableGlobalListeners: config.enableGlobalListeners ?? true,
      enableSkyDome: config.enableSkyDome ?? true,
    };
  }

  async initialize(): Promise<void> {
    console.log('🌊 Initializing Sigma Water Ocean Renderer...');
    this.engine = await this.createBestAvailableEngine();
    
    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.7686, 0.8549, 0.9176, 1.0);
    this.scene.fogMode = Scene.FOGMODE_NONE;
    this.scene.fogColor = new Color3(0.6706, 0.749, 0.8549);
    this.scene.fogDensity = 0.00388;
    
    await this.setupCamera();
    await this.setupLighting();
    await this.setupEnvironment();
    const terrain = createLakeTerrain(
      this.scene,
      `${this.config.assetBaseUrl}/lake-terrain/dry_river_pebbles_diff.webp`,
      `${this.config.assetBaseUrl}/lake-terrain/gravelly_sand_diff.webp`
    );
    createLakeMountains(this.scene, `${this.config.assetBaseUrl}/lake-terrain/rock_boulder_dry_diff.webp`);
    if (!this.shadowGenerator) throw new Error('Lake shadow generator was not initialized');
    createLakeForest(this.scene, createTerrainSampler(terrain),
      `${this.config.assetBaseUrl}/lake-terrain/forest.webp`, this.shadowGenerator);
    await this.createOceanMesh();
    await this.setupSceneObjects();
    
    console.log('✅ Ocean Renderer initialized');
    
    this.lastFrameTimeMs = performance.now();
    this.engine.runRenderLoop(() => {
      try {
        this.updateRuntimeUniforms();
        this.scene?.render();
        if (!this.hasLoggedFirstFrame) {
          this.hasLoggedFirstFrame = true;
          console.log('✅ First render frame completed');
        }
      } catch (error) {
        console.error('❌ Render loop error:', error);
      }
    });
    
    if (this.config.enableGlobalListeners) {
      window.addEventListener('resize', this.handleResize);
    }

    this.canvas.addEventListener('pointerdown', this.handleCanvasPointerDown);
    this.canvas.addEventListener('pointermove', this.handleCanvasPointerMove);
    this.canvas.addEventListener('wheel', this.handleCanvasWheel, { passive: false });
    window.addEventListener('pointerup', this.handleCanvasPointerUp);
    window.addEventListener('pointercancel', this.handleCanvasPointerUp);
  }

  private async createBestAvailableEngine(): Promise<Engine | WebGPUEngine> {
    // Phase One: Force WebGL2/GLSL only. WebGPU/WGSL support comes in Phase Two.
    console.log('ℹ️ Phase One: Using WebGL2 engine with GLSL shaders');

    const webglEngine = new Engine(this.canvas, true, {
      preserveDrawingBuffer: false,
      stencil: false,
      antialias: false,
      disableWebGL2Support: false,
    });
    if (webglEngine.webGLVersion !== 2) {
      webglEngine.dispose();
      throw new Error('Sigma Water Phase One requires a WebGL2-capable browser');
    }
    this.activeRenderer = 'webgl';
    this.activeShaderLanguage = ShaderLanguage.GLSL;
    console.log('✅ WebGL2 engine initialized');
    return webglEngine;
  }

  private async setupCamera(): Promise<void> {
    if (!this.scene) throw new Error('Scene not initialized');
    
    this.camera = new FreeCamera('camera', new Vector3(
      DEFAULT_BOAT_X + Math.cos(225 * Math.PI / 180) * 12,
      -3,
      DEFAULT_BOAT_Z + Math.sin(225 * Math.PI / 180) * 12,
    ), this.scene);
    this.camera.setTarget(new Vector3(DEFAULT_BOAT_X, LAKE_LEVEL, DEFAULT_BOAT_Z));
    this.camera.fov = 54 * Math.PI / 180;
    this.camera.minZ = 0.1;
    this.camera.maxZ = 1400;
    this.scene.activeCamera = this.camera;
    this.camera.attachControl(this.canvas, true);
    this.camera.speed = this.baseCameraSpeed;
    this.camera.angularSensibility = 1000;
    this.camera.keysUp = [38, 87];
    this.camera.keysDown = [40, 83];
    this.camera.keysLeft = [37, 65];
    this.camera.keysRight = [39, 68];

    // Keep camera speed coherent if boost state changed before camera setup completed.
    this.applySpeedBoostState(this.isSpeedBoostActive);

    if (this.config.enableGlobalListeners) {
      window.addEventListener('keydown', this.handleKeyDown);
      window.addEventListener('keyup', this.handleKeyUp);
    }
  }

  private async setupLighting(): Promise<void> {
    if (!this.scene) throw new Error('Scene not initialized');
    
    const light = new DirectionalLight(
      'sunLight',
      new Vector3(-0.035, -0.41, 0.94).normalize(),
      this.scene
    );
    light.diffuse = new Color3(1, 0.9373, 0.8039);
    light.intensity = DEFAULT_DIRECTIONAL_LIGHT;
    this.directionalLight = light;
    light.range = 5000;

    const hemisphere = new HemisphericLight('lakeSkyFill', Vector3.Up(), this.scene);
    hemisphere.diffuse = new Color3(0.7608, 0.8392, 0.9294);
    hemisphere.groundColor = new Color3(0.7216, 0.651, 0.5373);
    hemisphere.intensity = DEFAULT_AMBIENT_LIGHT;
    this.ambientLight = hemisphere;
    
    light.shadowFrustumSize = 152;
    light.shadowMinZ = 8;
    light.shadowMaxZ = 310;
    this.shadowGenerator = new ShadowGenerator(2048, light);
    this.shadowGenerator.usePercentageCloserFiltering = true;
    this.shadowGenerator.filteringQuality = ShadowGenerator.QUALITY_HIGH;
    this.shadowGenerator.bias = 0.00016;
    this.shadowGenerator.normalBias = 0.095;
    this.shadowGenerator.setDarkness(0.12);
    let shadowZ = Infinity;
    this.scene.onBeforeRenderObservable.add(() => {
      const z = this.camera?.position.z;
      if (z === undefined || Math.abs(z - shadowZ) <= 40) return;
      shadowZ = Math.max(-160, Math.min(265, Math.round(z / 45) * 45 - 10));
      light.position.set(0, 2, shadowZ).subtractInPlace(light.direction.scale(160));
    });
  }

  private async setupEnvironment(): Promise<void> {
    if (!this.scene) throw new Error('Scene not initialized');

    await this.applyEnvironmentMap(this.config.environmentMapPath);
  }

  private createEnvironmentTexture(environmentMapPath: string): BaseTexture {
    if (!this.scene) {
      throw new Error('Scene not initialized');
    }

    const normalizedPath = environmentMapPath.toLowerCase();
    if (normalizedPath.endsWith('.hdr')) {
      return new HDRCubeTexture(
        environmentMapPath,
        this.scene,
        512,
        false,
        true,
        false,
        true,
        undefined,
        undefined,
        false,
        true,
      );
    }

    if (normalizedPath.endsWith('.exr')) {
      return new EXRCubeTexture(
        environmentMapPath,
        this.scene,
        512,
        false,
        true,
        false,
        true,
        undefined,
        undefined,
        false,
        true,
      );
    }

    throw new Error(`Unsupported environment map format: ${environmentMapPath}`);
  }

  private async applyEnvironmentMap(environmentMapPath: string): Promise<void> {
    if (!this.scene) throw new Error('Scene not initialized');
    if (this.scene.environmentTexture && this.config.environmentMapPath === environmentMapPath) return;

    try {
      const previousTexture = this.scene.environmentTexture;
      const envTexture = this.createEnvironmentTexture(environmentMapPath);
      this.skyboxMesh?.dispose();
      this.scene.environmentTexture = envTexture;
      this.scene.environmentIntensity = 1.2;
      this.skyboxMesh = this.scene.createDefaultSkybox(envTexture, true, 5000, 0.3, false) ?? null;
      if (previousTexture && previousTexture !== envTexture) {
        previousTexture.dispose();
      }
      this.config.environmentMapPath = environmentMapPath;
      console.log(`✅ Environment loaded: ${environmentMapPath}`);
    } catch (e) {
      console.warn(`⚠️ Environment load failed for ${environmentMapPath}`, e);
    }
  }

  public async switchSky(environmentMapPath: string): Promise<void> {
    await this.applyEnvironmentMap(environmentMapPath);
  }

  private async createOceanMesh(): Promise<void> {
    if (!this.scene) throw new Error('Scene not initialized');

    console.log('🌊 Creating ocean mesh...');
    const cameraPos = this.camera?.position;
    this.oceanMesh = WaterMeshFactory.createWaterMesh(
      'lake',
      this.scene,
      cameraPos ? { x: cameraPos.x, y: cameraPos.y, z: cameraPos.z } : undefined,
      this.getWaterMeshScale()
    );

    console.log('📦 Initializing ShaderRegistry...');
    this.shaderRegistry = new ShaderRegistry(this.scene, {
      shaderLanguage: this.activeShaderLanguage ?? ShaderLanguage.GLSL,
      preferFallbackShader: this.activeRenderer === 'webgl',
    });
    this.shaderRegistry.registerBatch(SHADER_DEFINITIONS);
    console.log('✅ ShaderRegistry initialized with all shader definitions');

    this.createLakeRenderTargets();
    if (!this.camera || !this.depthRenderer) throw new Error('Underwater post-process requires a camera and depth renderer');
    this.volumetricFog = new VolumetricFog(this.camera, this.depthRenderer.getDepthMap(), LAKE_LEVEL + 2);
    this.underwaterPostProcess = new UnderwaterPostProcess(this.camera, this.depthRenderer.getDepthMap());
    this.lakeSurfaceAtlasData = buildLakeSurfaceAtlasData();
    this.lakeSurfaceAtlas = createLakeSurfaceAtlas(this.scene, this.lakeSurfaceAtlasData);
    this.lakeWake = new LakeWake(this.scene);
    this.ensureIntersectionFoamFieldTextures();

    // Apply initial shader
    await this.switchShader('lake');
    this.bindLakeRenderResources();

    // Event-driven first-frame health check to recover material loss during dev/HMR.
    this.scene.onAfterRenderObservable.addOnce(() => {
      this.verifyRenderStateAndRecover();
    });
  }

  private createLakeRenderTargets(): void {
    if (!this.scene || !this.camera) {
      throw new Error('Scene and camera must be initialized before lake render targets');
    }

    const width = Math.max(1, this.engine?.getRenderWidth() ?? this.canvas.width);
    const height = Math.max(1, this.engine?.getRenderHeight() ?? this.canvas.height);
    const withoutWater = (mesh: AbstractMesh): boolean => mesh !== this.oceanMesh;

    this.lakeRefractionTarget = new RenderTargetTexture(
      'lakeRefractionColor',
      { width, height },
      this.scene,
      false,
      true,
      Constants.TEXTURETYPE_UNSIGNED_BYTE,
      false,
      Texture.BILINEAR_SAMPLINGMODE,
      true
    );
    this.lakeRefractionTarget.renderListPredicate = withoutWater;
    this.lakeRefractionTarget.activeCamera = this.camera;

    this.lakeReflectionTarget = new RenderTargetTexture(
      'lakeReflectionColor',
      { width: 768, height: 512 },
      this.scene,
      true,
      true,
      Constants.TEXTURETYPE_UNSIGNED_BYTE,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
      true
    );
    this.lakeReflectionTarget.renderListPredicate = withoutWater;

    this.reflectionCamera = new FreeCamera(
      'lakeReflectionCamera',
      new Vector3(0, -50, 0),
      this.scene
    );
    this.reflectionCamera.minZ = this.camera.minZ;
    this.reflectionCamera.maxZ = this.camera.maxZ;
    this.lakeReflectionTarget.activeCamera = this.reflectionCamera;

    this.depthRenderer = new DepthRenderer(
      this.scene,
      Constants.TEXTURETYPE_FLOAT,
      this.camera,
      true,
      Texture.NEAREST_SAMPLINGMODE,
      false,
      'lakeRefractionDepth'
    );
    this.depthRenderer.getDepthMap().renderListPredicate = withoutWater;

    this.lakeReflectionDepthRenderer = new DepthRenderer(
      this.scene,
      Constants.TEXTURETYPE_FLOAT,
      this.reflectionCamera,
      true,
      Texture.NEAREST_SAMPLINGMODE,
      false,
      'lakeReflectionDepth'
    );
    this.lakeReflectionDepthRenderer.getDepthMap().renderListPredicate = withoutWater;

    const reflectedClipPlane = new Plane(0, 1, 0, -LAKE_LEVEL + 0.12);
    const applyReflectionClip = (target: RenderTargetTexture): void => {
      let previousClipPlane: Plane | null = null;
      target.onBeforeRenderObservable.add(() => {
        previousClipPlane = this.scene!.clipPlane;
        this.scene!.clipPlane = reflectedClipPlane;
      });
      target.onAfterRenderObservable.add(() => {
        this.scene!.clipPlane = previousClipPlane;
      });
    };
    applyReflectionClip(this.lakeReflectionTarget);
    applyReflectionClip(this.lakeReflectionDepthRenderer.getDepthMap());

    this.scene.customRenderTargets.push(
      this.depthRenderer.getDepthMap(),
      this.lakeRefractionTarget,
      this.lakeReflectionDepthRenderer.getDepthMap(),
      this.lakeReflectionTarget
    );
  }

  private resizeLakeRenderTargets(): void {
    if (!this.engine) {
      return;
    }

    const size = {
      width: Math.max(1, this.engine.getRenderWidth()),
      height: Math.max(1, this.engine.getRenderHeight()),
    };
    this.lakeRefractionTarget?.resize(size);
    this.depthRenderer?.getDepthMap().resize(size);
    this.lakeReflectionTarget?.resize({ width: 768, height: 512 });
    this.lakeReflectionDepthRenderer?.getDepthMap().resize({ width: 768, height: 512 });
  }

  private bindLakeRenderResources(): void {
    if (!this.shaderRegistry || !this.lakeSurfaceAtlas || !this.lakeRefractionTarget
      || !this.lakeReflectionTarget || !this.depthRenderer || !this.lakeReflectionDepthRenderer) {
      return;
    }

    const refractionDepth = this.depthRenderer.getDepthMap();
    const reflectionDepth = this.lakeReflectionDepthRenderer.getDepthMap();
    const material = this.shaderRegistry.getManager().getContext('lake')?.getMaterial();
    if (material && !this.shadowBoundMaterials.has(material)) {
      material.onBindObservable.add(() => {
        const shadowMap = this.shadowGenerator?.getShadowMapForRendering();
        const effect = material.getEffect();
        if (!shadowMap || !effect || !this.shadowGenerator) return;
        effect.setMatrix('sunShadowMatrix', this.shadowGenerator.getTransformMatrix());
        effect.setDepthStencilTexture('sunShadowMap', shadowMap);
      });
      this.shadowBoundMaterials.add(material);
    }
    this.shaderRegistry.setUniforms({
      surfaceAtlas: this.lakeSurfaceAtlas,
      wakeMap: this.lakeWake?.getTexture(),
      refractionTexture: this.lakeRefractionTarget,
      refractionDepth,
      reflectionTexture: this.lakeReflectionTarget,
      reflectionDepth,
      clipPlanes: [this.camera?.minZ ?? 0.1, this.camera?.maxZ ?? 1400],
      terrainScale: 1,
      absorptionCoefficients: [0.298, 0.058, 0.044],
      beamLoss: 0.22,
      diffuseLoss: 0.03,
      refractiveIndex: 1.333,
      sunDirection: [0.035, 0.41, -0.94],
    });
  }

  private updateLakeCameraState(): void {
    if (!this.camera || !this.reflectionCamera || !this.shaderRegistry) {
      return;
    }

    const target = this.camera.getTarget();
    this.reflectionCamera.position.set(
      this.camera.position.x,
      2 * LAKE_LEVEL - this.camera.position.y,
      this.camera.position.z
    );
    this.reflectionCamera.upVector.set(
      this.camera.upVector.x,
      -this.camera.upVector.y,
      this.camera.upVector.z
    );
    this.reflectionCamera.minZ = this.camera.minZ;
    this.reflectionCamera.maxZ = this.camera.maxZ;
    this.reflectionCamera.fov = this.camera.fov;
    this.reflectionCamera.setTarget(new Vector3(target.x, 2 * LAKE_LEVEL - target.y, target.z));
    this.reflectionCamera.unfreezeProjectionMatrix();
    const reflectedProjectionValues = Array.from(this.reflectionCamera.getProjectionMatrix().m);
    reflectedProjectionValues[0] *= 0.805;
    reflectedProjectionValues[5] *= 0.72;
    this.reflectionCamera.freezeProjectionMatrix(Matrix.FromArray(reflectedProjectionValues));

    const mirrorMatrix = this.reflectionCamera.getTransformationMatrix().clone();
    const mirrorInverse = mirrorMatrix.clone();
    mirrorInverse.invert();
    this.shaderRegistry.setUniform('reflectionMatrix', mirrorMatrix);
    this.shaderRegistry.setUniform('mirrorInverse', mirrorInverse);
    this.shaderRegistry.setUniform('viewMatrix', this.camera.getViewMatrix());
    this.shaderRegistry.setUniform('projectionMatrix', this.camera.getProjectionMatrix());
    this.shaderRegistry.setUniform('clipPlanes', [this.camera.minZ, this.camera.maxZ]);
    this.shaderRegistry.setUniform('submerged', this.underwaterFactor > 0.5);
  }

  private isRippleFluxActive(): boolean {
    return this.currentShaderName === 'rippleFlux';
  }

  private getRippleFluxAmplitude(): number {
    return Math.max(this.parameterState.waveAmplitude ?? 1, 0.05);
  }

  private getBoatBaseX(): number {
    return this.parameterState.boatX ?? DEFAULT_BOAT_X;
  }

  private getBoatBaseZ(): number {
    return this.parameterState.boatZ ?? DEFAULT_BOAT_Z;
  }

  private getWaterMeshScale(): number {
    return Math.min(Math.max(this.parameterState.waterMeshScale ?? 1, 0.1), 2.0);
  }

  private ensureRippleFluxSimulation(): void {
    if (!this.scene || this.rippleFluxSimulation) {
      return;
    }

    const oceanBounds = this.getOceanMeshRippleBounds();

    this.rippleFluxSimulation = new RippleFluxSimulation(this.scene, {
      resolution: 128,
      domainWidth: oceanBounds?.[2] ?? this.defaultRippleFluxFieldSize,
      domainHeight: oceanBounds?.[3] ?? this.defaultRippleFluxFieldSize,
      centerX: oceanBounds ? oceanBounds[0] + oceanBounds[2] * 0.5 : 0,
      centerZ: oceanBounds ? oceanBounds[1] + oceanBounds[3] * 0.5 : 0,
    });
    this.syncRippleFluxFieldToOceanMesh();
    this.syncRippleFluxParameters();
    this.applyRippleFluxUniforms();
  }

  private syncRippleFluxParameters(): void {
    this.rippleFluxSimulation?.setParameters({
      damping: this.parameterState.rippleDamping ?? 0.965,
      propagation: this.parameterState.ripplePropagation ?? 0.9,
    });
  }

  private applyRippleFluxUniforms(): void {
    if (!this.shaderRegistry || !this.rippleFluxSimulation) {
      return;
    }

    this.syncRippleFluxFieldToOceanMesh();

    const texture = this.rippleFluxSimulation.getTexture();
    if (texture) {
      this.shaderRegistry.setUniform('rippleHeightTexture', texture);
    }
    this.shaderRegistry.setUniform('rippleFieldBounds', this.rippleFluxSimulation.getFieldBounds());
    this.shaderRegistry.setUniform('rippleTexelSize', this.rippleFluxSimulation.getTexelSize());
  }

  private getOceanMeshRippleBounds(): [number, number, number, number] | null {
    if (!this.oceanMesh) {
      return null;
    }

    this.oceanMesh.computeWorldMatrix(true);
    const bounds = this.oceanMesh.getBoundingInfo().boundingBox;
    const minX = bounds.minimumWorld.x;
    const minZ = bounds.minimumWorld.z;
    const width = bounds.maximumWorld.x - minX;
    const height = bounds.maximumWorld.z - minZ;
    if (width <= 0 || height <= 0) {
      return null;
    }

    return [minX, minZ, width, height];
  }

  private syncRippleFluxFieldToOceanMesh(): void {
    if (!this.rippleFluxSimulation) {
      return;
    }

    const oceanBounds = this.getOceanMeshRippleBounds();
    if (!oceanBounds) {
      return;
    }

    this.rippleFluxSimulation.setFieldBounds(
      oceanBounds[0],
      oceanBounds[1],
      oceanBounds[2],
      oceanBounds[3],
    );
  }

  private injectRippleFluxPointerImpulse(event: PointerEvent): void {
    if (!this.scene || !this.oceanMesh || !this.isRippleFluxActive()) {
      return;
    }

    this.ensureRippleFluxSimulation();
    if (!this.rippleFluxSimulation) {
      return;
    }

    const bounds = this.canvas.getBoundingClientRect();
    const x = event.clientX - bounds.left;
    const y = event.clientY - bounds.top;
    const pick = this.scene.pick(x, y, (mesh) => mesh === this.oceanMesh);
    const point = pick?.pickedPoint;
    if (!point) {
      return;
    }

    const radius = Math.max(this.parameterState.rippleRadius ?? 3.2, 0.2);
    const strength = -(this.parameterState.rippleStrength ?? 0.35);
    this.rippleFluxSimulation.disturbWorld(point.x, point.z, radius, strength);
    this.rippleFluxSimulation.refreshTexture();
    this.applyRippleFluxUniforms();
  }

  private createFallbackIntersectionFoamTexture(name: string): RawTexture | null {
    if (!this.scene) {
      return null;
    }

    const data = new Uint8Array([255, 255, 255, 255]);
    const texture = new RawTexture(
      data,
      1,
      1,
      Constants.TEXTUREFORMAT_RGBA,
      this.scene,
      false,
      false,
      Texture.BILINEAR_SAMPLINGMODE,
      Constants.TEXTURETYPE_UNSIGNED_BYTE
    );
    texture.name = name;
    texture.wrapU = Texture.CLAMP_ADDRESSMODE;
    texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    return texture;
  }

  private ensureIntersectionFoamFieldTextures(): void {
    if (!this.boatIntersectionFoamTexture) {
      this.boatIntersectionFoamTexture = this.createFallbackIntersectionFoamTexture('boatIntersectionFoamFieldFallback');
    }
  }

  private resolveLiveFoamFieldBounds(
    baseBounds: [number, number, number, number],
    bakeCenterXZ: [number, number],
    meshes: AbstractMesh[]
  ): [number, number, number, number] {
    const live = this.getBoundsData(meshes);
    if (!live) {
      return [...baseBounds] as [number, number, number, number];
    }

    const dx = live.center.x - bakeCenterXZ[0];
    const dz = live.center.z - bakeCenterXZ[1];
    return [baseBounds[0] + dx, baseBounds[1] + dz, baseBounds[2], baseBounds[3]];
  }

  private rebuildBoatIntersectionFoamField(): void {
    if (!this.scene) {
      return;
    }

    const boatScale = this.parameterState.boatScale ?? 1;
    const boatBounds = this.getBoundsData(this.boatMeshes);
    const nextKey = boatBounds
      ? `${this.boatModelId}|${boatScale.toFixed(4)}|${boatBounds.extentX.toFixed(3)}|${boatBounds.extentY.toFixed(3)}|${boatBounds.extentZ.toFixed(3)}`
      : `${this.boatModelId}|${boatScale.toFixed(4)}|empty`;
    if (this.boatIntersectionFoamFieldCacheKey === nextKey) {
      return;
    }

    const field = buildIntersectionFoamField({
      scene: this.scene,
      meshes: this.boatMeshes,
      resolution: 256,
      textureName: 'boatIntersectionFoamField',
    });

    if (!field) {
      this.boatIntersectionFoamFieldCacheKey = nextKey;
      this.boatIntersectionFoamFieldValid = 0;
      console.warn('⚠️ Boat intersection foam field build failed; mesh-based intersection foam disabled for boat', {
        modelId: this.boatModelId,
        meshCount: this.boatMeshes.length,
        cacheKey: nextKey,
      });
      this.ensureIntersectionFoamFieldTextures();
      return;
    }

    this.boatIntersectionFoamTexture?.dispose();
    this.boatIntersectionFoamTexture = field.texture;
    this.boatIntersectionFoamFieldBounds = field.bounds;
    this.boatIntersectionFoamFieldBoundsBase = field.bounds;
    if (boatBounds) {
      this.boatIntersectionFoamFieldBakeCenterXZ = [boatBounds.center.x, boatBounds.center.z];
    }
    this.boatIntersectionFoamFieldMaxDistance = field.maxDistance;
    this.boatIntersectionFoamFieldValid = 1;
    this.boatIntersectionFoamFieldCacheKey = nextKey;
  }

  private rebuildIntersectionFoamFields(): void {
    this.rebuildBoatIntersectionFoamField();
  }

  private async setupSceneObjects(): Promise<void> {
    if (!this.scene) {
      return;
    }

    this.boatModel = createLakeLaunch(this.scene, { name: BOAT_TOP_LEVEL_NAME });
    this.boatRoot = this.boatModel.root;
    this.boatMeshes = this.boatRoot.getChildMeshes();
    for (const mesh of this.boatMeshes) this.shadowGenerator?.addShadowCaster(mesh);
    const boatBaseX = this.getBoatBaseX();
    const boatBaseZ = this.getBoatBaseZ();
    const boatWaterHeight = this.sampleWaterSurface(boatBaseX, boatBaseZ).height;
    this.boatRoot.position = new Vector3(boatBaseX, boatWaterHeight + (this.parameterState.boatYOffset ?? getDefaultBoatYOffset(this.boatModelId)), boatBaseZ);
    this.applyObjectScales();
    this.rebuildIntersectionFoamFields();
    this.updateCollisionSimulation();
  }

  private getBoatAnchorCenter(): Vector3 {
    const boatBounds = this.getBoundsData(this.boatMeshes);
    if (boatBounds) {
      return boatBounds.center.clone();
    }
    if (this.boatRoot) {
      return this.boatRoot.getAbsolutePosition().clone();
    }
    const waterHeight = this.sampleWaterSurface(this.getBoatBaseX(), this.getBoatBaseZ()).height;
    return new Vector3(this.getBoatBaseX(), waterHeight + (this.parameterState.boatYOffset ?? getDefaultBoatYOffset(this.boatModelId)), this.getBoatBaseZ());
  }

  private getWaveHeightAt(x: number, z: number): number {
    const waveAmplitude = Math.max(this.parameterState.waveAmplitude ?? 1.8, 0.05) * 0.42;
    const waveFrequency = Math.max(this.parameterState.waveFrequency ?? 1.2, 0.12) * 0.78;
    const windDirectionDeg = this.parameterState.windDirection ?? 45;
    const windSpeed = Math.max(this.parameterState.windSpeed ?? 0.6, 0.05);

    const angle = windDirectionDeg * 0.017453292519943295;
    const windDir = new Vector3(Math.cos(angle), 0, Math.sin(angle)).normalize();
    const crossDir = new Vector3(-windDir.z, 0, windDir.x).normalize();
    const dirA = windDir;
    const dirB = windDir.scale(0.9).add(crossDir.scale(0.42)).normalize();
    const dirC = windDir.scale(0.64).add(crossDir.scale(-0.78)).normalize();
    const dirD = crossDir.scale(0.98).add(windDir.scale(0.18)).normalize();
    const dirE = crossDir.scale(-0.82).add(windDir.scale(0.42)).normalize();
    const dirF = windDir.scale(-0.3).add(crossDir.scale(0.95)).normalize();

    const travel = 0.24 + windSpeed * 0.36;
    const pA = (x * dirA.x + z * dirA.z) * (waveFrequency * 0.86) - this.elapsedTime * (travel * 0.88);
    const pB = (x * dirB.x + z * dirB.z) * (waveFrequency * 1.12) - this.elapsedTime * (travel * 1.16) + 1.7;
    const pC = (x * dirC.x + z * dirC.z) * (waveFrequency * 1.44) - this.elapsedTime * (travel * 1.36) + 4.2;
    const pD = (x * dirD.x + z * dirD.z) * (waveFrequency * 1.82) - this.elapsedTime * (travel * 1.72) + 2.3;
    const pE = (x * dirE.x + z * dirE.z) * (waveFrequency * 2.08) - this.elapsedTime * (travel * 2.04) + 5.1;
    const pF = (x * dirF.x + z * dirF.z) * (waveFrequency * 2.42) - this.elapsedTime * (travel * 2.36) + 0.9;

    const crestness = Math.min(Math.max(0.22 + windSpeed * 0.58, 0.0), 1.0);
    const crestWave = (phase: number, asym: number): number => {
      const s = Math.sin(phase);
      const crest = Math.max(s, 0);
      const trough = Math.min(s, 0);
      const sharpened = crest * (1 + crest * (0.65 + asym * 0.55));
      return trough * (1 - asym * 0.35) + sharpened;
    };

    const wA = crestWave(pA, crestness) * waveAmplitude * 0.28;
    const wB = crestWave(pB, crestness * 0.9) * waveAmplitude * 0.22;
    const wC = crestWave(pC, crestness * 0.75) * waveAmplitude * 0.18;
    const wD = crestWave(pD, crestness * 0.62) * waveAmplitude * 0.14;
    const wE = Math.sin(pE) * waveAmplitude * 0.1;
    const wF = Math.sin(pF) * waveAmplitude * 0.08;
    const interference = (
      Math.sin((pA - pC) * 0.63)
      + Math.sin((pB - pD) * 0.57)
      + Math.sin((pE - pF) * 0.71)
    ) * waveAmplitude * 0.03;

    return wA + wB + wC + wD + wE + wF + interference;
  }

  private sampleWaterSurface(x: number, z: number): { height: number; normal: Vector3 } {
    if (this.isRippleFluxActive() && this.rippleFluxSimulation) {
      return this.rippleFluxSimulation.sampleWorld(x, z, this.getRippleFluxAmplitude());
    }

    const sampleDistance = 0.6;
    const heightAt = (px: number, pz: number) => this.currentShaderName === 'lake'
      ? this.sampleLakeWaterHeight(px, pz) : this.getWaveHeightAt(px, pz);
    const height = heightAt(x, z);
    const left = heightAt(x - sampleDistance, z);
    const right = heightAt(x + sampleDistance, z);
    const down = heightAt(x, z - sampleDistance);
    const up = heightAt(x, z + sampleDistance);
    const normal = new Vector3(
      -(right - left) / (sampleDistance * 2),
      1,
      -(up - down) / (sampleDistance * 2)
    ).normalize();
    return { height, normal };
  }

  private sampleLakeWaterHeight(x: number, z: number): number {
    const data = this.lakeSurfaceAtlasData;
    if (!data) throw new Error('Lake surface atlas is not initialized');
    const displacement = (px: number, pz: number) =>
      sampleLakeDisplacement(data, px, pz, this.elapsedTime, this.parameterState.waveAmplitude ?? 1.2)
      + 0.61 * (this.lakeWake?.sample(px, pz)[0] ?? 0);
    return sampleLakeWaterMeshHeight(x, z, displacement) ?? level(z) + displacement(x, z);
  }

  private sampleVisibleLakeWaterHeight(x: number, z: number): number | null {
    const data = this.lakeSurfaceAtlasData;
    if (!data) throw new Error('Lake surface atlas is not initialized');
    return sampleLakeWaterMeshHeight(x, z, (px, pz) =>
      sampleLakeDisplacement(data, px, pz, this.elapsedTime, this.parameterState.waveAmplitude ?? 1.2)
      + 0.61 * (this.lakeWake?.sample(px, pz)[0] ?? 0));
  }

  private normalizeAngle(angle: number): number {
    let normalized = angle;
    while (normalized > Math.PI) {
      normalized -= Math.PI * 2;
    }
    while (normalized < -Math.PI) {
      normalized += Math.PI * 2;
    }
    return normalized;
  }

  private getBoatHeadingYaw(deltaTime: number, followVelocity: boolean): number {
    if (!this.boatHeadingYawInitialized) {
      const initialYaw = this.boatRoot?.rotationQuaternion?.toEulerAngles().y
        ?? this.boatRoot?.rotation.y
        ?? 0;
      this.boatHeadingYaw = initialYaw;
      this.boatHeadingYawInitialized = true;
    }

    if (!followVelocity) {
      return this.boatHeadingYaw;
    }

    const speed = Math.sqrt(this.boatRippleVelocity.x ** 2 + this.boatRippleVelocity.z ** 2);
    if (speed < 0.02) {
      return this.boatHeadingYaw;
    }

    const desiredYaw = Math.atan2(this.boatRippleVelocity.x, this.boatRippleVelocity.z);
    const yawError = this.normalizeAngle(desiredYaw - this.boatHeadingYaw);
    const maxYawRate = 0.55;
    const yawStep = Math.max(-maxYawRate * deltaTime, Math.min(maxYawRate * deltaTime, yawError * 0.3));
    this.boatHeadingYaw = this.normalizeAngle(this.boatHeadingYaw + yawStep);
    return this.boatHeadingYaw;
  }

  private getBoatSamplingFrame(): { center: Vector3; length: number; width: number } {
    const bounds = this.getBoundsData(this.boatMeshes);
    const center = bounds?.center.clone() ?? this.boatRoot?.getAbsolutePosition().clone() ?? this.boatCollisionCenter.clone();
    const scale = this.parameterState.boatScale ?? 1;

    return {
      center,
      length: Math.max(bounds?.extentZ ?? 4.1 * scale, 1.4),
      width: Math.max(bounds?.extentX ?? 1.52 * scale, 0.9),
    };
  }

  private applyRippleFluxBoatDynamics(deltaTime: number): void {
    if (!this.boatRoot) {
      return;
    }

    this.ensureRippleFluxSimulation();
    if (!this.rippleFluxSimulation) {
      return;
    }

    const baseOffset = this.parameterState.boatYOffset ?? getDefaultBoatYOffset(this.boatModelId);
    const wakeStrength = Math.max(this.parameterState.boatWakeStrength ?? 0.24, 0);
    const wakeRadius = Math.max(this.parameterState.boatWakeRadius ?? 2.4, 0.2);
    const sampleFrame = this.getBoatSamplingFrame();
    const boatLength = Math.max(sampleFrame.length, this.boatCollisionRadius * 2.0);
    const boatWidth = Math.max(sampleFrame.width, this.boatCollisionRadius * 1.3);
    const currentSpeed = Math.sqrt(this.boatRippleVelocity.x ** 2 + this.boatRippleVelocity.z ** 2);
    const headingYaw = this.getBoatHeadingYaw(deltaTime, true);
    const forward = new Vector3(Math.sin(headingYaw), 0, Math.cos(headingYaw));
    const right = new Vector3(forward.z, 0, -forward.x);
    const centerPosition = sampleFrame.center;
    const frontPosition = centerPosition.add(forward.scale(boatLength * 0.45));
    const backPosition = centerPosition.add(forward.scale(-boatLength * 0.45));
    const leftPosition = centerPosition.add(right.scale(-boatWidth * 0.5));
    const rightPosition = centerPosition.add(right.scale(boatWidth * 0.5));

    const centerSample = this.sampleWaterSurface(centerPosition.x, centerPosition.z);
    const frontSample = this.sampleWaterSurface(frontPosition.x, frontPosition.z);
    const backSample = this.sampleWaterSurface(backPosition.x, backPosition.z);
    const leftSample = this.sampleWaterSurface(leftPosition.x, leftPosition.z);
    const rightSample = this.sampleWaterSurface(rightPosition.x, rightPosition.z);

    const targetY = centerSample.height + baseOffset;
    const displacement = targetY - centerPosition.y;
    const acceleration = displacement * 10.0 - this.boatVerticalVelocity * 5.4;
    this.boatVerticalVelocity += acceleration * deltaTime;
    this.boatRoot.position.y += this.boatVerticalVelocity * deltaTime;

    const driftAcceleration = new Vector3(-centerSample.normal.x, 0, -centerSample.normal.z).scale(0.95 + wakeStrength * 1.1);
    this.boatRippleVelocity.x += driftAcceleration.x * deltaTime;
    this.boatRippleVelocity.z += driftAcceleration.z * deltaTime;
    const horizontalDamping = Math.exp(-deltaTime * 3.2);
    this.boatRippleVelocity.x *= horizontalDamping;
    this.boatRippleVelocity.z *= horizontalDamping;
    this.boatRoot.position.x += this.boatRippleVelocity.x;
    this.boatRoot.position.z += this.boatRippleVelocity.z;

    const [minX, minZ, sizeX, sizeZ] = this.rippleFluxSimulation.getFieldBounds();
    const maxX = minX + sizeX;
    const maxZ = minZ + sizeZ;
    const clampMargin = Math.max(this.boatCollisionRadius * 0.6, 2.0);
    this.boatRoot.position.x = Math.min(Math.max(this.boatRoot.position.x, minX + clampMargin), maxX - clampMargin);
    this.boatRoot.position.z = Math.min(Math.max(this.boatRoot.position.z, minZ + clampMargin), maxZ - clampMargin);

    const pitch = Math.max(-0.32, Math.min(0.32, Math.atan2(frontSample.height - backSample.height, boatLength) * 0.86));
    const roll = Math.max(-0.32, Math.min(0.32, Math.atan2(rightSample.height - leftSample.height, boatWidth) * 0.78));
    const targetRotation = Quaternion.RotationYawPitchRoll(headingYaw, pitch, -roll);
    if (!this.boatRoot.rotationQuaternion) {
      this.boatRoot.rotationQuaternion = targetRotation;
    } else {
      this.boatRoot.rotationQuaternion = Quaternion.Slerp(
        this.boatRoot.rotationQuaternion,
        targetRotation,
        Math.min(deltaTime * 4.5, 1.0)
      );
    }

    const disturbance = -wakeStrength * (0.14 + Math.min(currentSpeed * 2.5, 0.4) + Math.min(Math.abs(this.boatVerticalVelocity) * 0.03, 0.16));
    this.rippleFluxSimulation.disturbWorld(centerPosition.x, centerPosition.z, wakeRadius, disturbance);
    this.rippleFluxSimulation.disturbWorld(frontPosition.x, frontPosition.z, wakeRadius * 0.78, disturbance * 0.72);
    this.rippleFluxSimulation.disturbWorld(backPosition.x, backPosition.z, wakeRadius * 0.92, disturbance * 0.58);
    this.rippleFluxSimulation.refreshTexture();
    this.applyRippleFluxUniforms();
  }

  private applyBoatFlotation(deltaTime: number): void {
    if (!this.boatRoot) {
      return;
    }

    if (this.isRippleFluxActive()) {
      this.applyRippleFluxBoatDynamics(deltaTime);
      return;
    }

    const sampleFrame = this.getBoatSamplingFrame();
    const boatX = sampleFrame.center.x;
    const boatZ = sampleFrame.center.z;
    const boatLength = Math.max(sampleFrame.length, 1.4);
    const boatWidth = Math.max(sampleFrame.width, 0.9);
    const baseOffset = this.parameterState.boatYOffset ?? getDefaultBoatYOffset(this.boatModelId);

    const headingYaw = this.getBoatHeadingYaw(deltaTime, false);
    const forward = new Vector3(Math.sin(headingYaw), 0, Math.cos(headingYaw));
    const right = new Vector3(forward.z, 0, -forward.x);
    const frontSamplePosition = sampleFrame.center.add(forward.scale(boatLength * 0.45));
    const backSamplePosition = sampleFrame.center.add(forward.scale(-boatLength * 0.45));
    const leftSamplePosition = sampleFrame.center.add(right.scale(-boatWidth * 0.5));
    const rightSamplePosition = sampleFrame.center.add(right.scale(boatWidth * 0.5));

    const heightAt = (x: number, z: number) => this.currentShaderName === 'lake'
      ? this.sampleLakeWaterHeight(x, z) : this.getWaveHeightAt(x, z);
    const centerHeight = heightAt(boatX, boatZ);
    const frontHeight = heightAt(frontSamplePosition.x, frontSamplePosition.z);
    const backHeight = heightAt(backSamplePosition.x, backSamplePosition.z);
    const leftHeight = heightAt(leftSamplePosition.x, leftSamplePosition.z);
    const rightHeight = heightAt(rightSamplePosition.x, rightSamplePosition.z);

    const targetY = centerHeight + baseOffset;
    const springK = 9.0;
    const damping = 4.2;
    const displacement = targetY - sampleFrame.center.y;
    const acceleration = displacement * springK - this.boatVerticalVelocity * damping;
    this.boatVerticalVelocity += acceleration * deltaTime;
    this.boatRoot.position.y += this.boatVerticalVelocity * deltaTime;

    const pitch = Math.max(-0.28, Math.min(0.28, Math.atan2(frontHeight - backHeight, boatLength) * 0.72));
    const roll = Math.max(-0.28, Math.min(0.28, Math.atan2(rightHeight - leftHeight, boatWidth) * 0.68));

    const targetRotation = Quaternion.RotationYawPitchRoll(headingYaw, pitch, -roll);
    if (!this.boatRoot.rotationQuaternion) {
      this.boatRoot.rotationQuaternion = targetRotation;
    } else {
      this.boatRoot.rotationQuaternion = Quaternion.Slerp(this.boatRoot.rotationQuaternion, targetRotation, Math.min(deltaTime * 4.0, 1.0));
    }
  }

  private applyObjectScales(): void {
    const boatAnchor = this.getBoundsData(this.boatMeshes)?.center ?? this.getBoatAnchorCenter();
    const boatScale = this.parameterState.boatScale ?? 1;

    if (this.boatRoot) {
      this.boatRoot.scaling = new Vector3(boatScale, boatScale, boatScale);
      this.alignRootToBoundsCenter(this.boatRoot, this.boatMeshes, boatAnchor);
    }

  }

  private getBoundsData(meshes: AbstractMesh[]): {
    min: Vector3;
    max: Vector3;
    center: Vector3;
    extentX: number;
    extentY: number;
    extentZ: number;
  } | null {
    if (meshes.length === 0) {
      return null;
    }

    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let minZ = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;
    let maxZ = Number.NEGATIVE_INFINITY;

    for (const mesh of meshes) {
      if (!mesh.isEnabled()) {
        continue;
      }
      mesh.computeWorldMatrix(true);
      const bounds = mesh.getBoundingInfo().boundingBox;
      minX = Math.min(minX, bounds.minimumWorld.x);
      minY = Math.min(minY, bounds.minimumWorld.y);
      minZ = Math.min(minZ, bounds.minimumWorld.z);
      maxX = Math.max(maxX, bounds.maximumWorld.x);
      maxY = Math.max(maxY, bounds.maximumWorld.y);
      maxZ = Math.max(maxZ, bounds.maximumWorld.z);
    }

    if (!Number.isFinite(minX) || !Number.isFinite(maxX)) {
      return null;
    }

    const center = new Vector3((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5);
    return {
      min: new Vector3(minX, minY, minZ),
      max: new Vector3(maxX, maxY, maxZ),
      center,
      extentX: maxX - minX,
      extentY: maxY - minY,
      extentZ: maxZ - minZ,
    };
  }

  private alignRootToBoundsCenter(root: TransformNode | null, meshes: AbstractMesh[], targetCenter: Vector3): void {
    if (!root) {
      return;
    }

    const bounds = this.getBoundsData(meshes);
    if (!bounds) {
      return;
    }

    const delta = targetCenter.subtract(bounds.center);
    root.setAbsolutePosition(root.getAbsolutePosition().add(delta));
  }

  private computeIntersectionFactor(bounds: {
    min: Vector3;
    max: Vector3;
    extentY: number;
  }, waterHeight: number): number {
    const minY = bounds.min.y;
    const maxY = bounds.max.y;
    if (waterHeight <= minY || waterHeight >= maxY) {
      return 0;
    }

    const objectHeight = Math.max(bounds.extentY, 0.25);
    const t = Math.min(Math.max((waterHeight - minY) / objectHeight, 0), 1);
    return Math.sin(t * Math.PI);
  }

  private updateCollisionSimulation(): void {
    const boatYOffset = this.parameterState.boatYOffset ?? getDefaultBoatYOffset(this.boatModelId);
    const boatBounds = this.getBoundsData(this.boatMeshes);
    if (boatBounds) {
      const waterHeight = this.sampleWaterSurface(boatBounds.center.x, boatBounds.center.z).height;
      this.boatCollisionCenter.set(boatBounds.center.x, waterHeight, boatBounds.center.z);
      this.boatCollisionRadius = Math.max(0.45, Math.max(boatBounds.extentX, boatBounds.extentZ) * 0.42);
      this.boatIntersectionFactor = this.computeIntersectionFactor(boatBounds, waterHeight);
    } else {
      const position = this.boatRoot?.getAbsolutePosition() ?? this.boatCollisionCenter;
      const waterHeight = this.sampleWaterSurface(position.x, position.z).height;
      this.boatCollisionCenter.set(position.x, waterHeight, position.z);
      this.boatCollisionRadius = Math.max(0.5, 2.2 * (this.parameterState.boatScale ?? 1));
      this.boatIntersectionFactor = Math.max(0, Math.min(1, (waterHeight - boatYOffset + 0.6) / 1.5));
    }

  }

  private applyCollisionUniforms(): void {
    if (!this.shaderRegistry) {
      return;
    }

    this.ensureIntersectionFoamFieldTextures();

    this.boatIntersectionFoamFieldBounds = this.resolveLiveFoamFieldBounds(
      this.boatIntersectionFoamFieldBoundsBase,
      this.boatIntersectionFoamFieldBakeCenterXZ,
      this.boatMeshes
    );
    this.shaderRegistry.setUniform('boatCollisionCenter', [this.boatCollisionCenter.x, this.boatCollisionCenter.y, this.boatCollisionCenter.z]);
    this.shaderRegistry.setUniform('boatCollisionRadius', this.boatCollisionRadius);
    this.shaderRegistry.setUniform('boatIntersectionFoamFieldBounds', this.boatIntersectionFoamFieldBounds);
    this.shaderRegistry.setUniform('boatIntersectionFoamFieldMaxDistance', this.boatIntersectionFoamFieldMaxDistance);
    this.shaderRegistry.setUniform('boatIntersectionFoamFieldValid', this.boatIntersectionFoamFieldValid);
    if (this.boatIntersectionFoamTexture) {
      this.shaderRegistry.setUniform('boatIntersectionFoamField', this.boatIntersectionFoamTexture);
    }
    this.shaderRegistry.setUniform('boatIntersectionFactor', this.boatIntersectionFactor);
  }

  private updateUnderwaterState(deltaTime: number): void {
    if (!this.scene || !this.camera || !this.shaderRegistry) {
      return;
    }

    const enabled = (this.parameterState.underwaterEnabled ?? 1) >= 0.5;
    const transitionDepth = Math.max(this.parameterState.underwaterTransitionDepth ?? 8, 0.25);
    const fogDensity = Math.max(this.parameterState.underwaterFogDensity ?? 0.32, 0);
    const horizonMix = Math.max(0, Math.min(1, this.parameterState.underwaterHorizonMix ?? 0.38));

    const cameraY = this.camera.position.y;
    const target = enabled ? Math.max(0, Math.min(1, (level(this.camera.position.z) - cameraY + transitionDepth) / (transitionDepth * 2))) : 0;
    const lerpRate = Math.min(1, deltaTime * 2.8);
    this.underwaterFactor += (target - this.underwaterFactor) * lerpRate;

    const u = this.underwaterFactor;
    const underwaterColor = new Color4(
      Math.max(0, Math.min(1, this.parameterState.underwaterColorR ?? 0.03)),
      Math.max(0, Math.min(1, this.parameterState.underwaterColorG ?? 0.16)),
      Math.max(0, Math.min(1, this.parameterState.underwaterColorB ?? 0.24)),
      1
    );
    const surfaceHeight = this.currentShaderName === 'lake'
      ? this.sampleVisibleLakeWaterHeight(this.camera.position.x, this.camera.position.z)
      : this.sampleWaterSurface(this.camera.position.x, this.camera.position.z).height;
    this.underwaterPostProcess?.update(
      this.camera.position, surfaceHeight, enabled, deltaTime, fogDensity,
      new Color3(underwaterColor.r, underwaterColor.g, underwaterColor.b)
    );
    const surfaceColor = new Color4(0.1, 0.3, 0.5, 1);
    this.scene.clearColor = Color4.Lerp(surfaceColor, underwaterColor, u * (0.6 + fogDensity * 0.4));

    this.shaderRegistry.setUniform('underwaterEnabled', enabled ? 1 : 0);
    this.shaderRegistry.setUniform('underwaterTransitionDepth', transitionDepth);
    this.shaderRegistry.setUniform('underwaterFogDensity', fogDensity);
    this.shaderRegistry.setUniform('underwaterHorizonMix', horizonMix);
    this.shaderRegistry.setUniform('underwaterColorR', underwaterColor.r);
    this.shaderRegistry.setUniform('underwaterColorG', underwaterColor.g);
    this.shaderRegistry.setUniform('underwaterColorB', underwaterColor.b);
    this.shaderRegistry.setUniform('underwaterFactor', u);
  }

  private verifyRenderStateAndRecover(): void {
    if (!this.oceanMesh || !this.shaderRegistry) {
      return;
    }

    const activeId = this.shaderRegistry.getActiveId();
    const hasMaterial = !!this.oceanMesh.material;

    if (!activeId || !hasMaterial) {
      const fallbackId = activeId ?? this.currentShaderName;
      console.warn(`⚠️ Render health check failed, recovering with shader: ${fallbackId}`);
      void this.switchShader(fallbackId);
      return;
    }

    console.log(`✅ Render health check passed (shader=${activeId})`);
  }

  public async switchShader(shaderName: string): Promise<void> {
    if (!this.oceanMesh || !this.shaderRegistry || !this.scene) {
      console.error('❌ Ocean mesh, shader registry, or scene not initialized');
      return;
    }

    const nextWaterType = parseWaterTypeId(shaderName);

    try {
      if (nextWaterType === 'rippleFlux') {
        this.ensureRippleFluxSimulation();
      } else {
        this.ripplePointerActive = false;
      }

      // Check if mesh needs to be replaced
      const meshScale = this.getWaterMeshScale();
      const needsRecreation = WaterMeshFactory.needsMeshRecreation(this.oceanMesh, nextWaterType, meshScale);

      // Always dispose active material before switching.
      // If mesh is reused, a fresh material will be created on the new context.
      this.shaderRegistry.disposeActiveMaterial();

      if (needsRecreation) {
        console.log(`🔄 Mesh recreation needed for ${nextWaterType}`);
        const cameraPos = this.camera?.position;
        this.oceanMesh = WaterMeshFactory.replaceWaterMesh(
          this.oceanMesh,
          nextWaterType,
          this.scene,
          cameraPos ? { x: cameraPos.x, y: cameraPos.y, z: cameraPos.z } : undefined,
          meshScale
        );
        this.syncRippleFluxFieldToOceanMesh();
      }

      // Switch shader in registry
      this.shaderRegistry.switchTo(nextWaterType, this.oceanMesh);
      this.currentShaderName = nextWaterType;
      this.shaderRegistry.setUniforms(filterParameterStateForShader(this.parameterState, nextWaterType, this.activeShaderContractLanguage()));
      this.shaderRegistry.setUniform('time', this.elapsedTime);
      this.bindLakeRenderResources();
      if (nextWaterType === 'rippleFlux') {
        this.applyRippleFluxUniforms();
      }
      this.applyCollisionUniforms();

      if (!this.oceanMesh.material) {
        throw new Error(`Shader switch completed without material assignment (${nextWaterType})`);
      }

      console.log(`✅ Switched to ${nextWaterType} at ${new Date().toISOString()}`);
    } catch (error) {
      console.error(`❌ Failed to switch shader: ${error}`);
    }
  }

  public async switchWaterType(waterTypeId: WaterTypeId): Promise<void> {
    return this.switchShader(waterTypeId);
  }

  public updateParameter(key: string, value: number): void {
    if (key === 'ambientLightIntensity' || key === 'directionalLightIntensity') {
      if (!Number.isFinite(value) || value < 0) {
        throw new Error('Light intensity must be a non-negative number');
      }
      const light = key === 'ambientLightIntensity' ? this.ambientLight : this.directionalLight;
      if (!light) throw new Error('Lighting is not initialized');
      light.intensity = value;
      this.parameterState[key] = value;
      return;
    }

    if (key.startsWith('volumetricFog')) {
      if (!Number.isFinite(value)) throw new Error('Fog settings must be finite numbers');
      this.parameterState[key] = value;
      const enabled = (this.parameterState.volumetricFogEnabled ?? Number(DEFAULT_VOLUMETRIC_FOG.enabled)) >= 0.5;
      if (this.scene) this.scene.fogMode = enabled ? Scene.FOGMODE_NONE : Scene.FOGMODE_EXP2;
      const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
      this.volumetricFog?.update({
        enabled,
        density: clamp(this.parameterState.volumetricFogDensity ?? DEFAULT_VOLUMETRIC_FOG.density, 0, 0.1),
        noiseSeed: clamp(this.parameterState.volumetricFogNoiseSeed ?? DEFAULT_VOLUMETRIC_FOG.noiseSeed, 0, 9999),
        noiseIntensity: clamp(this.parameterState.volumetricFogNoiseIntensity ?? DEFAULT_VOLUMETRIC_FOG.noiseIntensity, 0, 1),
        color: new Color3(
          clamp(this.parameterState.volumetricFogColorR ?? DEFAULT_VOLUMETRIC_FOG.color[0], 0, 1),
          clamp(this.parameterState.volumetricFogColorG ?? DEFAULT_VOLUMETRIC_FOG.color[1], 0, 1),
          clamp(this.parameterState.volumetricFogColorB ?? DEFAULT_VOLUMETRIC_FOG.color[2], 0, 1),
        ),
      });
      return;
    }

    this.parameterState[key] = value;

    if (key === 'ssaoEnabled') {
      if (value >= 0.5 && !this.ssaoPipeline) {
        if (!this.scene || !this.camera) {
          this.parameterState.ssaoEnabled = 0;
          throw new Error('Ambient occlusion requires an initialized scene');
        }
        const geometry = this.scene.enableGeometryBufferRenderer();
        if (!geometry?.isSupported) {
          this.scene.disableGeometryBufferRenderer();
          this.parameterState.ssaoEnabled = 0;
          throw new Error('Screen-space ambient occlusion is not supported by this renderer');
        }
        try {
          this.ssaoPipeline = new SSAO2RenderingPipeline(
            'lakeSSAO', this.scene, { ssaoRatio: 0.5, blurRatio: 1 }, [this.camera], true,
          );
          this.ssaoPipeline.totalStrength = Math.max(0, Math.min(2, this.parameterState.ssaoAmount ?? 0.8));
        } catch (error) {
          this.scene.disableGeometryBufferRenderer();
          this.parameterState.ssaoEnabled = 0;
          throw error;
        }
      } else if (value < 0.5 && this.ssaoPipeline) {
        this.ssaoPipeline.dispose(true);
        this.ssaoPipeline = null;
      }
      return;
    }

    if (key === 'ssaoAmount') {
      if (this.ssaoPipeline) this.ssaoPipeline.totalStrength = Math.max(0, Math.min(2, value));
      return;
    }

    if (key === 'rippleRadius' || key === 'rippleStrength' || key === 'boatWakeStrength' || key === 'boatWakeRadius') {
      return;
    }

    if (key === 'rippleDamping' || key === 'ripplePropagation') {
      this.syncRippleFluxParameters();
      return;
    }

    if (key === 'waterMeshScale') {
      if (this.currentShaderName === 'lake') {
        return;
      }
      if (!this.scene || !this.oceanMesh || !this.shaderRegistry) {
        return;
      }

      const cameraPos = this.camera?.position;
      this.shaderRegistry.disposeActiveMaterial();
      this.oceanMesh = WaterMeshFactory.replaceWaterMesh(
        this.oceanMesh,
        this.currentShaderName,
        this.scene,
        cameraPos ? { x: cameraPos.x, y: cameraPos.y, z: cameraPos.z } : undefined,
        this.getWaterMeshScale()
      );
      this.syncRippleFluxFieldToOceanMesh();
      this.shaderRegistry.switchTo(this.currentShaderName, this.oceanMesh);
      this.shaderRegistry.setUniforms(filterParameterStateForShader(this.parameterState, this.currentShaderName, this.activeShaderContractLanguage()));
      this.shaderRegistry.setUniform('time', this.elapsedTime);
      this.applyCollisionUniforms();
      if (this.isRippleFluxActive()) {
        this.applyRippleFluxUniforms();
      }
      return;
    }

    if (key === 'boatScale') {
      this.applyObjectScales();
      this.rebuildBoatIntersectionFoamField();
      this.updateCollisionSimulation();
      this.applyCollisionUniforms();
      return;
    }

    if (key === 'boatX' || key === 'boatZ' || key === 'boatYOffset') {
      const boatBaseX = key === 'boatX' ? this.getBoatBaseX() : this.boatRoot?.position.x ?? this.getBoatBaseX();
      const boatBaseZ = key === 'boatZ' ? this.getBoatBaseZ() : this.boatRoot?.position.z ?? this.getBoatBaseZ();
      const boatYOffset = this.parameterState.boatYOffset ?? getDefaultBoatYOffset(this.boatModelId);

      if (this.boatRoot) {
        const boatHeight = this.sampleWaterSurface(boatBaseX, boatBaseZ).height;
        this.boatRoot.position.set(boatBaseX, boatHeight + boatYOffset, boatBaseZ);
      }

      this.boatRippleVelocity.set(0, 0, 0);
      this.boatVerticalVelocity = 0;
      this.updateCollisionSimulation();
      this.applyCollisionUniforms();
      return;
    }

    if (key === 'waveAmplitude' || key === 'waveFrequency' || key === 'windDirection' || key === 'windSpeed') {
      this.updateCollisionSimulation();
      this.applyCollisionUniforms();
    }

    if (!isParameterSupportedForShader(key, this.currentShaderName, this.activeShaderContractLanguage())) {
      return;
    }

    this.shaderRegistry?.setUniform(key, value);
  }

  public async setBoatModel(modelId: string): Promise<void> {
    const next = normalizeBoatModelId(modelId);
    if (!next) throw new Error(`Unknown boat model: ${modelId}`);
    if (next === this.boatModelId) return;
    if (!this.scene || !this.boatRoot) throw new Error('Boat scene is not initialized');
    this.parameterState.boatYOffset = getDefaultBoatYOffset(next);
    const position = this.boatRoot.position.clone();
    const rotation = this.boatRoot.rotationQuaternion?.clone();
    for (const mesh of this.boatMeshes) this.shadowGenerator?.removeShadowCaster(mesh);
    this.boatModel?.dispose();
    this.boatModelId = next;
    this.boatDrive.reset();
    this.lakeWake?.dispose();
    this.lakeWake = new LakeWake(this.scene);
    this.shaderRegistry?.setUniform('wakeMap', this.lakeWake.getTexture());
    this.shaderRegistry?.setUniform('wakeRegion', this.lakeWake.getRegion());
    this.boatModel = next === 'lakeKayak'
      ? createLakeKayak(this.scene, BOAT_TOP_LEVEL_NAME)
      : createLakeLaunch(this.scene, { name: BOAT_TOP_LEVEL_NAME });
    this.boatRoot = this.boatModel.root;
    this.boatRoot.position.copyFrom(position);
    if (rotation) this.boatRoot.rotationQuaternion = rotation;
    this.boatMeshes = this.boatRoot.getChildMeshes();
    for (const mesh of this.boatMeshes) this.shadowGenerator?.addShadowCaster(mesh);
    this.boatIntersectionFoamFieldCacheKey = null;
    this.applyObjectScales();
    this.boatRoot.position.x = position.x;
    this.boatRoot.position.z = position.z;
    this.rebuildIntersectionFoamFields();
    this.updateParameter('boatYOffset', this.parameterState.boatYOffset);
    this.updateCollisionSimulation();
  }

  public updateCamera(x: number, y: number, z: number): void {
    if (!this.camera) return;
    this.camera.position = new Vector3(x, y, z);
    this.camera.setTarget(new Vector3(this.getBoatBaseX(), level(this.getBoatBaseZ()), this.getBoatBaseZ()));
  }

  public setSpeedBoostActive(active: boolean): void {
    if (this.isSpeedBoostActive === active) {
      return;
    }
    this.applySpeedBoostState(active);
  }

  public async setSoundEnabled(enabled: boolean): Promise<void> {
    if (!enabled && !this.lakeAudio) return;
    const audio = this.lakeAudio ?? new LakeAudio(`${this.config.assetBaseUrl}/lake-sounds.mp3`);
    this.lakeAudio = audio;
    try {
      await audio.setEnabled(enabled);
    } catch (error) {
      if (this.lakeAudio === audio) {
        audio.dispose();
        this.lakeAudio = null;
      }
      throw error;
    }
  }

  public setBoatDriving(active: boolean): void {
      this.boatDriving = active;
      this.boatDriveThrottle = 0;
      this.boatDriveSteering = 0;
      if (!this.camera) return;
      this.camera.keysUp = active ? [] : [38, 87];
      this.camera.keysDown = active ? [] : [40, 83];
      this.camera.keysLeft = active ? [] : [37, 65];
      this.camera.keysRight = active ? [] : [39, 68];
      if (active && this.boatRoot) this.camera.setTarget(this.boatRoot.position);
    }

    public setBoatDriveInput(throttle: number, steering: number): void {
      this.boatDriveThrottle = Math.max(-1, Math.min(1, throttle));
      this.boatDriveSteering = Math.max(-1, Math.min(1, steering));
    }

    private updateBoatDrive(deltaTime: number): void {
      if (!this.boatDriving || !this.boatRoot) return;
      const root = this.boatRoot;
      const oldX = root.position.x, oldZ = root.position.z;
      const pose = this.boatDrive.update(oldX, oldZ, this.getBoatHeadingYaw(deltaTime, false),
        this.boatDriveThrottle, this.boatDriveSteering, deltaTime, this.boatModelId === 'lakeKayak');
      root.position.x = pose.x;
      root.position.z = pose.z;
      this.boatHeadingYaw = pose.yaw;
      if (this.camera) {
        this.camera.position.x += pose.x - oldX;
        this.camera.position.z += pose.z - oldZ;
      }
  }

  public setTopDownView(height: number): void {
    if (!this.camera) return;
    const p = topDownCameraPosition(height);
    this.camera.position = new Vector3(this.getBoatBaseX() + p.x, p.y, this.getBoatBaseZ() + p.z);
    this.camera.setTarget(new Vector3(this.getBoatBaseX(), level(this.getBoatBaseZ()), this.getBoatBaseZ()));
  }

  public resize(): void {
    this.engine?.resize();
  }

  public getCurrentShader(): string {
    return this.currentShaderName;
  }

  public getCurrentBoatModel(): BoatModelId {
    return this.boatModelId;
  }

  public getCurrentEnvironmentMapPath(): string {
    return this.config.environmentMapPath;
  }

  private activeShaderContractLanguage(): ShaderContractLanguage | undefined {
    if (this.activeShaderLanguage === ShaderLanguage.WGSL) {
      return 'wgsl';
    }
    if (this.activeShaderLanguage === ShaderLanguage.GLSL) {
      return 'glsl';
    }
    return undefined;
  }

  public getRendererInfo(): { renderer: 'webgpu' | 'webgl' | 'unknown'; shaderLanguage: 'wgsl' | 'glsl' | 'unknown' } {
    return {
      renderer: this.activeRenderer ?? 'unknown',
      shaderLanguage: this.activeRenderer === 'webgpu' ? 'wgsl' : this.activeRenderer === 'webgl' ? 'glsl' : 'unknown',
    };
  }

  public getDebugParameterValue(key: string): number | undefined {
    return this.parameterState[key];
  }

  private updateRuntimeUniforms(): void {
    if (!this.shaderRegistry) return;

    const now = performance.now();
    const deltaTime = Math.max(0, (now - this.lastFrameTimeMs) / 1000);
    this.lastFrameTimeMs = now;
    this.elapsedTime += deltaTime;
    this.volumetricFog?.setTime(this.elapsedTime);

    if (this.isRippleFluxActive()) {
      this.ensureRippleFluxSimulation();
      this.syncRippleFluxParameters();
      this.rippleFluxSimulation?.update(deltaTime);
      this.applyRippleFluxUniforms();
    }

    this.updateBoatDrive(deltaTime);
    this.updateCollisionSimulation();
    if (this.lakeWake && this.boatRoot) {
      this.lakeWake.update(deltaTime, this.boatRoot.position.x, this.boatRoot.position.z,
        this.boatHeadingYaw, this.boatDriving ? this.boatDrive.speed : 0,
        this.boatDriving ? this.boatDrive.throttle : 0, this.boatModelId === 'lakeKayak');
      this.shaderRegistry.setUniform('wakeRegion', this.lakeWake.getRegion());
    }
    this.applyBoatFlotation(deltaTime);
    this.boatModel?.animate(
      this.elapsedTime,
      this.boatDriving ? this.boatDrive.steering : 0,
      this.boatDriving ? (this.boatModelId === 'lakeKayak' && this.boatDriveThrottle <= 0 ? 0 : this.boatDrive.speed)
        : Math.sqrt(this.boatRippleVelocity.x ** 2 + this.boatRippleVelocity.z ** 2),
    );
    this.updateCollisionSimulation();
    this.shaderRegistry.update(deltaTime);
    this.shaderRegistry.setUniform('time', this.elapsedTime);
    const sunIntensity = (this.directionalLight?.intensity ?? DEFAULT_DIRECTIONAL_LIGHT) / DEFAULT_DIRECTIONAL_LIGHT;
    this.shaderRegistry.setUniform('sunColor', [sunIntensity, 0.94 * sunIntensity, 0.8 * sunIntensity]);
    this.updateLakeCameraState();
    this.applyCollisionUniforms();

    if (this.camera) {
      if (this.isMoveUpActive || this.isMoveDownActive) {
        const moveDir = (this.isMoveUpActive ? 1 : 0) - (this.isMoveDownActive ? 1 : 0);
        if (moveDir !== 0) {
          const verticalSpeed = this.camera.speed * 12.0;
          this.camera.position.y += moveDir * verticalSpeed * deltaTime;
        }
      }

      const p = this.camera.position;
      this.shaderRegistry.setUniform('cameraPosition', [p.x, p.y, p.z]);

      if (this.oceanMesh && now - this.lastAdaptiveRetierCheckMs > 900) {
        this.lastAdaptiveRetierCheckMs = now;
        const shouldRetier = WaterMeshFactory.needsAdaptiveRetier(
          this.oceanMesh,
          this.currentShaderName,
          { x: p.x, y: p.y, z: p.z }
        );

        if (shouldRetier && this.scene) {
          try {
            this.oceanMesh = WaterMeshFactory.replaceWaterMesh(
              this.oceanMesh,
              this.currentShaderName,
              this.scene,
              { x: p.x, y: p.y, z: p.z },
              this.getWaterMeshScale()
            );
            this.syncRippleFluxFieldToOceanMesh();
            this.shaderRegistry.switchTo(this.currentShaderName, this.oceanMesh);
            this.shaderRegistry.setUniforms(filterParameterStateForShader(this.parameterState, this.currentShaderName, this.activeShaderContractLanguage()));
            this.shaderRegistry.setUniform('time', this.elapsedTime);
            this.applyCollisionUniforms();

            if (!this.oceanMesh.material) {
              throw new Error('Adaptive retier completed without assigning a material');
            }
          } catch (error) {
            console.error('❌ Adaptive retier failed, attempting recovery', error);
            this.verifyRenderStateAndRecover();
          }
        }
      }
    }

    this.updateUnderwaterState(deltaTime);
    if (this.lakeAudio && this.camera) {
      const position = this.camera.position;
      const surface = this.currentShaderName === 'lake'
        ? this.sampleVisibleLakeWaterHeight(position.x, position.z)
        : this.sampleWaterSurface(position.x, position.z).height;
      this.lakeAudio.update({
        model: this.boatModelId,
        driving: this.boatDriving,
        speed: this.boatDriving ? this.boatDrive.speed : 0,
        throttle: this.boatDrive.throttle,
        paddling: this.boatDriving && this.boatModelId === 'lakeKayak' && this.boatDriveThrottle > 0,
        paddlePhase: this.boatModel?.getPaddlePhase?.() ?? 0,
        underwater: surface !== null && position.y < surface,
        cameraY: position.y,
        cameraZ: position.z,
        waterHeight: surface ?? level(position.z),
        wind: this.parameterState.windSpeed ?? 0.6,
      });
    }

  }

  public dispose(): void {
    this.applySpeedBoostState(false);
    this.volumetricFog?.dispose();
    this.volumetricFog = null;
    this.ssaoPipeline?.dispose(true);
    this.ssaoPipeline = null;
    this.lakeAudio?.dispose();
    this.lakeAudio = null;
    this.underwaterPostProcess?.dispose();
    this.underwaterPostProcess = null;
    this.lakeWake?.dispose();
    this.lakeWake = null;
    this.rippleFluxSimulation?.dispose();
    this.rippleFluxSimulation = null;
    this.boatIntersectionFoamTexture?.dispose();
    this.boatIntersectionFoamTexture = null;
    this.lakeReflectionDepthRenderer?.dispose();
    this.lakeReflectionDepthRenderer = null;
    this.depthRenderer?.dispose();
    this.depthRenderer = null;
    this.lakeReflectionTarget?.dispose();
    this.lakeReflectionTarget = null;
    this.lakeRefractionTarget?.dispose();
    this.lakeRefractionTarget = null;
    this.lakeSurfaceAtlas?.dispose();
    this.lakeSurfaceAtlas = null;
    this.lakeSurfaceAtlasData = null;
    this.reflectionCamera?.dispose();
    this.reflectionCamera = null;
    this.boatModel?.dispose();
    this.boatModel = null;
    this.skyboxMesh?.dispose();
    this.skyboxMesh = null;
    this.scene?.environmentTexture?.dispose();
    this.canvas.removeEventListener('pointerdown', this.handleCanvasPointerDown);
    this.canvas.removeEventListener('pointermove', this.handleCanvasPointerMove);
    this.canvas.removeEventListener('wheel', this.handleCanvasWheel);
    window.removeEventListener('pointerup', this.handleCanvasPointerUp);
    window.removeEventListener('pointercancel', this.handleCanvasPointerUp);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.scene?.dispose();
    this.engine?.dispose();
  }
}
