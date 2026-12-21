import { Color3, Effect, FreeCamera, PostProcess, RenderTargetTexture, Texture, Vector3 } from '@babylonjs/core';
import fragmentShader from './underwater.fragment.glsl?raw';

export interface UnderwaterEffectState {
  amount: number;
  movement: number;
  bubblePhase: number;
  previousPosition: Vector3 | null;
}

export function updateUnderwaterEffectState(
  state: UnderwaterEffectState,
  position: Vector3,
  surfaceHeight: number | null,
  enabled: boolean,
  deltaTime: number,
): UnderwaterEffectState {
  const dt = Math.max(0, Math.min(deltaTime, 0.1));
  const depth = surfaceHeight === null ? 0 : surfaceHeight - position.y;
  const amount = enabled && depth > 0 ? Math.min(1, depth / 0.3) : 0;
  const speed = state.previousPosition && deltaTime > 0 && deltaTime <= 0.25
    ? Vector3.Distance(position, state.previousPosition) / deltaTime : 0;
  const targetMovement = amount > 0 ? Math.min(1, speed / 3) : 0;
  const movement = state.movement + (targetMovement - state.movement) * (1 - Math.exp(-dt * 5));
  return {
    amount,
    movement: amount > 0 ? movement : 0,
    bubblePhase: state.bubblePhase + dt * movement,
    previousPosition: position.clone(),
  };
}

export class UnderwaterPostProcess {
  private readonly postProcess: PostProcess;
  private state: UnderwaterEffectState = { amount: 0, movement: 0, bubblePhase: 0, previousPosition: null };
  private fogDensity = 0;
  private fogColor = Color3.Black();

  constructor(private readonly camera: FreeCamera, depth: RenderTargetTexture) {
    Effect.ShadersStore.lakeUnderwaterFragmentShader = fragmentShader;
    this.postProcess = new PostProcess(
      'lakeUnderwater', 'lakeUnderwater',
      ['clipPlanes', 'projectionScale', 'resolution', 'fogColor', 'fogDensity', 'underwaterAmount', 'movement', 'bubblePhase'],
      ['sceneDepth'], 1, camera, Texture.BILINEAR_SAMPLINGMODE
    );
    this.postProcess.onApply = effect => {
      const projection = camera.getProjectionMatrix().m;
      const engine = camera.getEngine();
      effect.setTexture('sceneDepth', depth);
      effect.setFloat2('clipPlanes', camera.minZ, camera.maxZ);
      effect.setFloat2('projectionScale', projection[0], projection[5]);
      effect.setFloat2('resolution', engine.getRenderWidth(), engine.getRenderHeight());
      effect.setColor3('fogColor', this.fogColor);
      effect.setFloat('fogDensity', this.fogDensity);
      effect.setFloat('underwaterAmount', this.state.amount);
      effect.setFloat('movement', this.state.movement);
      effect.setFloat('bubblePhase', this.state.bubblePhase);
    };
  }

  update(position: Vector3, surfaceHeight: number | null, enabled: boolean, deltaTime: number,
    fogDensity: number, fogColor: Color3): void {
    this.state = updateUnderwaterEffectState(this.state, position, surfaceHeight, enabled, deltaTime);
    this.fogDensity = Math.max(0, fogDensity);
    this.fogColor.copyFrom(fogColor);
  }

  dispose(): void {
    this.postProcess.dispose(this.camera);
  }
}
