import { Mesh, NullEngine, Scene, ShaderLanguage, ShaderMaterial } from '@babylonjs/core';
import { describe, expect, test, vi } from 'vitest';
import { SigmaWater } from '../SigmaWater';
import { ShaderRegistry } from '../shaders/ShaderRegistry';
import { lakeDefinition } from '../shaders/definitions/lake';

describe('lake color controls', () => {
  test('each RGBA parameter reaches the active shader material and survives rebinding', () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    const registry = new ShaderRegistry(scene, { shaderLanguage: ShaderLanguage.GLSL });
    registry.register(lakeDefinition);
    const mesh = new Mesh('water', scene);
    registry.switchTo('lake', mesh);
    const water = new SigmaWater({} as HTMLCanvasElement, { enableGlobalListeners: false });
    Object.assign(water, { shaderRegistry: registry, activeShaderLanguage: ShaderLanguage.GLSL });
    const setFloat = vi.spyOn(ShaderMaterial.prototype, 'setFloat');
    const values = { waterColorR: 0.21, waterColorG: 0.34, waterColorB: 0.47, waterColorA: 0.62 };
    for (const [key, value] of Object.entries(values)) {
      water.updateParameter(key, value);
      expect(registry.getUniform(key)).toBe(value);
      expect(setFloat).toHaveBeenCalledWith(key, value);
    }
    registry.disposeActiveMaterial();
    setFloat.mockClear();
    registry.switchTo('lake', mesh);
    for (const [key, value] of Object.entries(values)) {
      expect(setFloat).toHaveBeenCalledWith(key, value);
      expect(registry.getUniform(key)).toBe(value);
    }
    setFloat.mockRestore();
    registry.dispose();
    scene.dispose();
    engine.dispose();
  });
});
