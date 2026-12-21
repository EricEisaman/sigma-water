import { ShaderLanguage } from '@babylonjs/core';
import { ShaderContext } from './ShaderContext';

describe('ShaderContext uniform contract', () => {
  test('stores only uniforms and samplers in its contract', () => {
    const context = new ShaderContext({} as any, {
      id: 'test',
      displayName: 'Test',
      description: 'Test shader',
      vertexCode: 'uniform time: f32;',
      fragmentCode: 'uniform foamIntensity: f32;',
      shaderLanguage: ShaderLanguage.WGSL,
      uniforms: ['time', 'foamIntensity'],
      attributes: ['position'],
      samplers: ['field'],
      uniformBuffers: ['Scene', 'Mesh'],
    });
    const texture = { name: 'field-texture' };

    context.setUniform('time', 1.25);
    context.setUniform('skyReflectionMix', 0.5);
    context.setUniforms({
      foamIntensity: 0.75,
      boatCollisionCenter: [0, 0, 0],
      field: texture,
    });

    expect(context.getUniform('time')).toBe(1.25);
    expect(context.getUniform('foamIntensity')).toBe(0.75);
    expect(context.getUniform('field')).toBe(texture);
    expect(context.getUniform('skyReflectionMix')).toBeUndefined();
    expect(context.getUniform('boatCollisionCenter')).toBeUndefined();
    expect(context.getState().uniforms).toEqual({
      time: 1.25,
      foamIntensity: 0.75,
      field: texture,
    });
  });
});
