import { afterEach, beforeEach, vi } from 'vitest';

vi.mock('./ShaderContext', () => {
  class MockShaderContext {
    static instances: any[] = [];

    readonly config: any;
    private readonly id: string;

    constructor(_: unknown, config: any) {
      this.config = config;
      this.id = config.id;
      MockShaderContext.instances.push(this);
    }

    initialize(): void {}
    getId(): string {
      return this.id;
    }
    setUniforms(): void {}
  }

  return {
    ShaderContext: MockShaderContext,
  };
});

import { ShaderLanguage } from '@babylonjs/core';
import { ShaderContext } from './ShaderContext';
import { ShaderRegistry } from './ShaderRegistry';

function makeEntry(shader: any, babylon: any) {
  return {
    id: 'contract-test',
    displayName: 'Contract Test',
    description: 'Test shader',
    features: {
      supportsFoam: false,
      supportsCaustics: false,
      supportsCollisions: false,
      supportsWake: false,
    },
    shader,
    babylon,
  };
}

describe('ShaderRegistry source resolution', () => {
  let logSpy: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    (ShaderContext as any).instances.length = 0;
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    logSpy.mockRestore();
    errorSpy.mockRestore();
  });

  test('register accepts module-like shader sources with default string', () => {
    const registry = new ShaderRegistry({} as any, { shaderLanguage: ShaderLanguage.WGSL });

    expect(() =>
      registry.register({
        id: 'test',
        displayName: 'Test',
        description: 'Test shader',
        features: {
          supportsFoam: false,
          supportsCaustics: false,
          supportsCollisions: false,
          supportsWake: false,
        },
        shader: {
          vertex: { default: '@vertex fn main() -> @builtin(position) vec4<f32> { return vec4<f32>(0.0); }' } as any,
          fragment: { default: '@fragment fn main() -> @location(0) vec4<f32> { return vec4<f32>(0.0, 0.3, 0.6, 1.0); }' } as any,
        },
        babylon: {
          uniforms: [],
          attributes: ['position'],
          uniformBuffers: ['Scene', 'Mesh'],
        },
      })
    ).not.toThrow();
  });

  test('register accepts nested default wrappers from bundler interop', () => {
    const registry = new ShaderRegistry({} as any, { shaderLanguage: ShaderLanguage.WGSL });

    expect(() =>
      registry.register({
        id: 'nested-default-test',
        displayName: 'Nested Default Test',
        description: 'Test shader',
        features: {
          supportsFoam: false,
          supportsCaustics: false,
          supportsCollisions: false,
          supportsWake: false,
        },
        shader: {
          vertex: { default: { default: '@vertex fn main() -> @builtin(position) vec4<f32> { return vec4<f32>(0.0); }' } } as any,
          fragment: { default: { default: '@fragment fn main() -> @location(0) vec4<f32> { return vec4<f32>(0.0, 0.3, 0.6, 1.0); }' } } as any,
        },
        babylon: {
          uniforms: [],
          attributes: ['position'],
          uniformBuffers: ['Scene', 'Mesh'],
        },
      })
    ).not.toThrow();
  });

  test('register rejects unresolved non-string shader sources', () => {
    const registry = new ShaderRegistry({} as any, { shaderLanguage: ShaderLanguage.WGSL });

    expect(() =>
      registry.register({
        id: 'invalid-source-test',
        displayName: 'Invalid Source Test',
        description: 'Test shader',
        features: {
          supportsFoam: false,
          supportsCaustics: false,
          supportsCollisions: false,
          supportsWake: false,
        },
        shader: {
          vertex: { bad: true } as any,
          fragment: { default: '@fragment fn main() -> @location(0) vec4<f32> { return vec4<f32>(0.0, 0.3, 0.6, 1.0); }' } as any,
        },
        babylon: {
          uniforms: [],
          attributes: ['position'],
          uniformBuffers: ['Scene', 'Mesh'],
        },
      })
    ).toThrow(/Invalid vertex shader source/);
  });

  test('register filters Babylon metadata to the declared WGSL contract', () => {
    const registry = new ShaderRegistry({} as any, { shaderLanguage: ShaderLanguage.WGSL });

    registry.register(
      makeEntry(
        {
          vertex: 'uniform time: f32;\nattribute position : vec3<f32>;',
          fragment:
            'uniform foamIntensity: f32;\nvar field: texture_2d<f32>;\nvar fieldSampler: sampler;',
        },
        {
          uniforms: ['time', 'foamIntensity', 'skyReflectionMix'],
          attributes: ['position', 'normal'],
          samplers: ['field', 'missingField'],
          uniformBuffers: ['Scene', 'Mesh'],
        }
      )
    );

    const config = (ShaderContext as any).instances[0].config;
    expect(config.shaderLanguage).toBe(ShaderLanguage.WGSL);
    expect(config.uniforms).toEqual(['time', 'foamIntensity']);
    expect(config.attributes).toEqual(['position']);
    expect(config.samplers).toEqual(['field']);
  });

  test('register uses and filters to the GLSL fallback when GLSL is requested', () => {
    const registry = new ShaderRegistry({} as any, { shaderLanguage: ShaderLanguage.GLSL });

    registry.register(
      makeEntry(
        {
          vertex: 'uniform time: f32;\nattribute position : vec3<f32>;',
          fragment: 'uniform boatCollisionCenter: vec3<f32>;',
          fallback: {
            vertex: 'uniform mat4 worldViewProjection;\nuniform float time;',
            fragment: 'uniform float skyReflectionMix;\nuniform sampler2D field;',
          },
        },
        {
          uniforms: ['time', 'skyReflectionMix', 'boatCollisionCenter'],
          attributes: ['position', 'normal', 'uv'],
          samplers: ['field', 'missingField'],
          uniformBuffers: ['Scene', 'Mesh'],
        }
      )
    );

    const config = (ShaderContext as any).instances[0].config;
    expect(config.vertexCode).toContain('uniform float time;');
    expect(config.shaderLanguage).toBe(ShaderLanguage.GLSL);
    expect(config.uniforms).toEqual(['time', 'skyReflectionMix']);
    expect(config.attributes).toEqual(['position', 'normal', 'uv']);
    expect(config.samplers).toEqual(['field']);
  });
});
