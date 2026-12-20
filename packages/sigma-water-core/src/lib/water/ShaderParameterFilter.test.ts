import {
  filterParameterStateForShader,
  getSupportedShaderControlKeys,
  isParameterSupportedForShader,
  isShaderControlKey,
} from './ShaderParameterFilter';
import { SHADER_CONTROL_KEYS, WATER_TYPES } from '../../water/WaterTypeRegistry';

describe('ShaderParameterFilter', () => {
  test('isShaderControlKey identifies shader control keys', () => {
    expect(isShaderControlKey('waveAmplitude')).toBe(true);
    expect(isShaderControlKey('cameraHeight')).toBe(false);
  });

  test('filterParameterStateForShader drops unsupported shader controls', () => {
    const input = {
      waveAmplitude: 1.7,
      foamIntensity: 0.9,
      depthFadeDistance: 1.2,
      cameraHeight: 55,
    };

    const filteredToToon = filterParameterStateForShader(input, 'toonWater');

    expect(filteredToToon).toEqual({
      waveAmplitude: 1.7,
      foamIntensity: 0.9,
      cameraHeight: 55,
    });
  });

  test('isParameterSupportedForShader allows generic params and blocks unsupported controls', () => {
    expect(isParameterSupportedForShader('cameraHeight', 'toonWater')).toBe(true);
    expect(isParameterSupportedForShader('waveAmplitude', 'toonWater')).toBe(true);
    expect(isParameterSupportedForShader('foamIntensity', 'toonWater')).toBe(true);
    expect(isParameterSupportedForShader('depthFadeDistance', 'toonWater')).toBe(false);
  });

  test('filtering keeps only supported shader controls for each water type', () => {
    const genericParam = { cameraHeight: 50 };

    for (const water of WATER_TYPES) {
      const input: Record<string, number> = { ...genericParam };
      for (const key of SHADER_CONTROL_KEYS) {
        input[key] = 1;
      }

      const filtered = filterParameterStateForShader(input, water.id);

      // Generic params should always survive filtering.
      expect(filtered.cameraHeight).toBe(50);

      for (const key of SHADER_CONTROL_KEYS) {
        const isSupported = water.shaderControlKeys.includes(key);
        expect(Object.prototype.hasOwnProperty.call(filtered, key)).toBe(isSupported);
      }
    }
  });

  test('support checks align with contract across all water types', () => {
    for (const water of WATER_TYPES) {
      for (const key of SHADER_CONTROL_KEYS) {
        expect(isParameterSupportedForShader(key, water.id)).toBe(water.shaderControlKeys.includes(key));
      }
      expect(isParameterSupportedForShader('cameraHeight', water.id)).toBe(true);
    }
  });

  test('per-language support unions back to the listed controls', () => {
    for (const water of WATER_TYPES) {
      const wgsl = getSupportedShaderControlKeys(water.id, 'wgsl');
      const glsl = getSupportedShaderControlKeys(water.id, 'glsl');

      expect(new Set([...wgsl, ...glsl])).toEqual(new Set(water.shaderControlKeys));

      for (const key of water.cpuControlKeys ?? []) {
        expect(wgsl).toContain(key);
        expect(glsl).toContain(key);
      }
    }
  });

  test('filtering and support checks honor the selected language', () => {
    for (const water of WATER_TYPES) {
      for (const language of ['wgsl', 'glsl'] as const) {
        const supported = getSupportedShaderControlKeys(water.id, language);
        const input: Record<string, number> = { cameraHeight: 50 };
        for (const key of SHADER_CONTROL_KEYS) {
          input[key] = 1;
        }

        const filtered = filterParameterStateForShader(input, water.id, language);

        expect(filtered.cameraHeight).toBe(50);
        for (const key of SHADER_CONTROL_KEYS) {
          expect(Object.prototype.hasOwnProperty.call(filtered, key)).toBe(
            supported.includes(key)
          );
          expect(isParameterSupportedForShader(key, water.id, language)).toBe(
            supported.includes(key)
          );
        }
      }
    }
  });
});
