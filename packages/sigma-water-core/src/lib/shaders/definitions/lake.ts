import { ShaderContext } from '../ShaderContext';
import { ShaderRegistryEntry } from '../ShaderRegistry';
import { lakeVertexShaderGLSL, lakeFragmentShaderGLSL } from '../glsl';

/**
 * Lake Shader Definition
 * Phase One: GLSL only (WebGL2)
 * Phase Two: WGSL for WebGPU with WebGL2 fallback
 * 
 * Complete photorealistic lake rendering with refraction, reflection, 
 * spectral absorption, foam, and proper underwater optics.
 * 
 * Based on LAKE_SHADER_DESIGN_SYSTEM_SPEC sections 5-6.
 * Source: /workspaces/lake-ref (Three.js original)
 */
export const lakeDefinition: ShaderRegistryEntry = {
  id: 'lake',
  displayName: 'Lake',
  description: 'Photorealistic lake with refraction, reflection, spectral absorption, and foam',
  
  features: {
    supportsFoam: true,
    supportsCaustics: false,
    supportsCollisions: true,
    supportsWake: true,
  },
  
  shader: {
    vertex: lakeVertexShaderGLSL,
    fragment: lakeFragmentShaderGLSL,
  },
  
  babylon: {
    uniforms: [
      'time',
      'cameraPosition',
      'waveAmplitude',
      'waveFrequency',
      'waterColorShallow',
      'waterColorMid',
      'waterColorDeep',
      'foamColor',
      'reflectionColor',
      'sunDirection',
      'fresnelBase',
      'fresnelStrength',
      'fresnelPower',
      'absorptionDepth',
      'specularIntensity',
      'foamIntensity',
      'foamWidth',
      'depthFadeDistance',
      'depthFadeExponent',
    ],
    samplers: [
      'refractionTexture',
      'reflectionTexture',
      'depthTexture',
    ],
    attributes: ['position', 'normal', 'uv'],
    uniformBuffers: ['Scene', 'Mesh'],
  },

  defaults: {
    time: 0,
    cameraPosition: [0, 50, -100],
    waveAmplitude: 1.2,
    waveFrequency: 0.8,
    waterColorShallow: [0.055, 0.26, 0.38],
    waterColorMid: [0.012, 0.11, 0.21],
    waterColorDeep: [0.003, 0.02, 0.06],
    foamColor: [0.78, 0.88, 0.95],
    reflectionColor: [0.74, 0.86, 0.98],
    sunDirection: [0.5, 0.8, 0.5],
    fresnelBase: 0.02,
    fresnelStrength: 0.74,
    fresnelPower: 5.0,
    absorptionDepth: 2.0,
    specularIntensity: 1.0,
    foamIntensity: 0.7,
    foamWidth: 1.0,
    depthFadeDistance: 1.15,
    depthFadeExponent: 1.65,
  },
  
  setup: (context: ShaderContext) => {
    console.log('🌊 Setting up Lake shader (Phase One: GLSL/WebGL2)');
  },
  
  update: (context: ShaderContext, deltaTime: number) => {
    // Real-time parameter updates
  },
  
  cleanup: () => {
    console.log('🧹 Cleaning up Lake shader');
  },
};
