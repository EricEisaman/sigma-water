// SkyDome: procedural gradient sky with sun glow, halo, and disc.
// Replaces the environment skybox mesh visually; the environment
// texture remains for image-based lighting and reflections.
// Phase One: GLSL only (WebGL2)
import {
  Color3, Material, Mesh, MeshBuilder, Scene,
  ShaderLanguage, ShaderMaterial, Vector3,
} from '@babylonjs/core';
import { skyDomeFragmentShaderGLSL, skyDomeVertexShaderGLSL } from '../shaders/glsl';

// Direction from the scene toward the sun, matching the water shaders.
export const SUN_DIRECTION = new Vector3(0.28, 0.92, 0.3).normalize();

export interface SkyDomeOptions {
  shaderLanguage: ShaderLanguage;
  sunDirection?: Vector3;
  sunIntensity?: number;
  skyColor?: Color3;
  horizonColor?: Color3;
  radius?: number;
}

export class SkyDome {
  readonly sunDirection: Vector3;
  private readonly mesh: Mesh;
  private readonly material: ShaderMaterial;

  constructor(scene: Scene, options: SkyDomeOptions) {
    this.sunDirection = (options.sunDirection ?? SUN_DIRECTION).clone().normalize();
    
    // Phase One: GLSL only
    const uniforms = ['sunDirection', 'sunIntensity', 'skyColor', 'horizonColor', 'worldViewProjection', 'world'];

    this.material = new ShaderMaterial(
      'skyDome',
      scene,
      {
        vertexSource: skyDomeVertexShaderGLSL,
        fragmentSource: skyDomeFragmentShaderGLSL,
      },
      {
        attributes: ['position'],
        uniforms,
        uniformBuffers: [],
        needAlphaBlending: false,
        shaderLanguage: ShaderLanguage.GLSL,
      },
    );
    this.material.transparencyMode = Material.MATERIAL_OPAQUE;
    this.material.backFaceCulling = false;
    this.material.disableDepthWrite = true;
    this.material.fogEnabled = false;
    this.material.setVector3('sunDirection', this.sunDirection);
    this.material.setFloat('sunIntensity', options.sunIntensity ?? 1.0);
    this.material.setColor3('skyColor', options.skyColor ?? new Color3(0.1, 0.35, 0.75));
    this.material.setColor3('horizonColor', options.horizonColor ?? new Color3(0.72, 0.86, 0.98));

    this.mesh = MeshBuilder.CreateSphere(
      'skyDome',
      { diameter: (options.radius ?? 4000) * 2, segments: 32, sideOrientation: Mesh.BACKSIDE },
      scene,
    );
    this.mesh.material = this.material;
    this.mesh.infiniteDistance = true;
    this.mesh.isPickable = false;
    this.mesh.alwaysSelectAsActiveMesh = true;
  }

  dispose(): void {
    this.mesh.dispose();
    this.material.dispose();
  }
}
