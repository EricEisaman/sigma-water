import { Color3, FreeCamera, NullEngine, RenderTargetTexture, Scene, Vector3 } from '@babylonjs/core';
import { vi } from 'vitest';
import { SigmaWater } from '../SigmaWater';
import { VolumetricFog } from './VolumetricFog';

test('fog controls update the volumetric effect and restore the original scene fog', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  scene.fogMode = Scene.FOGMODE_EXP2;
  const update = vi.fn();
  const water = new SigmaWater({} as HTMLCanvasElement);
  Object.assign(water, { scene, volumetricFog: { update } });

  water.updateParameter('volumetricFogDensity', 0.012);
  expect(scene.fogMode).toBe(Scene.FOGMODE_NONE);
  expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
    enabled: true, density: 0.012, noiseSeed: 4522, noiseIntensity: 0.25,
    color: expect.objectContaining({ r: 0.4, g: 0.4, b: 0.4 }),
  }));

  water.updateParameter('volumetricFogDensity', 0.02);
  water.updateParameter('volumetricFogNoiseSeed', 37);
  water.updateParameter('volumetricFogNoiseIntensity', 0.8);
  water.updateParameter('volumetricFogColorR', 0.3);
  water.updateParameter('volumetricFogColorG', 0.5);
  water.updateParameter('volumetricFogColorB', 0.7);
  water.updateParameter('volumetricFogEnabled', 1);
  expect(scene.fogMode).toBe(Scene.FOGMODE_NONE);
  expect(update).toHaveBeenLastCalledWith(expect.objectContaining({
    enabled: true, density: 0.02, noiseSeed: 37, noiseIntensity: 0.8,
    color: expect.objectContaining({ r: 0.3, g: 0.5, b: 0.7 }),
  }));
  expect(() => water.updateParameter('volumetricFogDensity', NaN)).toThrow();
  expect(water.getDebugParameterValue('volumetricFogDensity')).toBe(0.02);
  water.updateParameter('volumetricFogEnabled', 0);
  expect(scene.fogMode).toBe(Scene.FOGMODE_EXP2);
  expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ enabled: false }));
  scene.dispose();
  engine.dispose();
});

test('fog binds its animated time, height, and medium settings', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const camera = new FreeCamera('camera', Vector3.Zero(), scene);
  const depth = new RenderTargetTexture('depth', 4, scene);
  const fog = new VolumetricFog(camera, depth, -4);
  const effect = {
    setTexture: vi.fn(), setFloat2: vi.fn(), setMatrix: vi.fn(),
    setVector3: vi.fn(), setColor3: vi.fn(), setFloat: vi.fn(),
  };
  try {
    Reflect.get(fog, 'postProcess').onApplyObservable.notifyObservers(effect);
    expect(effect.setFloat).toHaveBeenCalledWith('fogEnabled', 1);
    expect(effect.setFloat).toHaveBeenCalledWith('fogDensity', 0.012);
    expect(effect.setFloat).toHaveBeenCalledWith('noiseSeed', 4522);
    expect(effect.setColor3).toHaveBeenCalledWith('fogColor', expect.objectContaining({ r: 0.4, g: 0.4, b: 0.4 }));
    effect.setFloat.mockClear();

    fog.update({ enabled: true, density: 0.02, noiseSeed: 37, noiseIntensity: 0.8, color: Color3.White() });
    fog.setTime(12);
    Reflect.get(fog, 'postProcess').onApplyObservable.notifyObservers(effect);
    expect(effect.setFloat).toHaveBeenCalledWith('fogHeight', -4);
    expect(effect.setFloat).toHaveBeenCalledWith('fogTime', 12);
    expect(effect.setFloat).toHaveBeenCalledWith('fogDensity', 0.02);
    expect(effect.setFloat).toHaveBeenCalledWith('noiseSeed', 37);
    expect(effect.setFloat).toHaveBeenCalledWith('fogEnabled', 1);
  } finally {
    fog.dispose();
    depth.dispose();
    scene.dispose();
    engine.dispose();
  }
});
