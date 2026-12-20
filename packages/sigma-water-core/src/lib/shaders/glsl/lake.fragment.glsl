#version 300 es
precision highp float;

in vec3 vPositionW;
in vec3 vNormalW;
in vec2 vUV;
in float vWaveHeight;
in vec3 vFoamCoord;
in float vUnderwaterFactor;
in vec3 vViewDirW;
in vec4 vRefractionCoord;
in vec4 vReflectionCoord;

// Water appearance uniforms
uniform vec3 waterColorShallow;
uniform vec3 waterColorMid;
uniform vec3 waterColorDeep;
uniform vec3 foamColor;
uniform vec3 reflectionColor;
uniform vec3 sunDirection;

// Optics uniforms
uniform float fresnelBase;
uniform float fresnelStrength;
uniform float fresnelPower;
uniform float absorptionDepth;
uniform float specularIntensity;
uniform float foamIntensity;
uniform float foamWidth;
uniform float depthFadeDistance;
uniform float depthFadeExponent;

// Render target samplers
uniform sampler2D refractionTexture;
uniform sampler2D reflectionTexture;
uniform sampler2D depthTexture;

out vec4 outColor;

// Spectral absorption coefficients for lake water (from lake-ref)
const vec3 ABSORPTION_COEFFS = vec3(0.298, 0.058, 0.044);
const float REFRACTIVE_INDEX = 1.333;

// Fresnel term
float fresnel(vec3 viewDir, vec3 normal) {
  float dotProd = max(0.0, dot(normalize(normal), normalize(viewDir)));
  float f0 = fresnelBase;
  return f0 + (1.0 - f0) * pow(1.0 - dotProd, fresnelPower) * fresnelStrength;
}

// Foam generation from wave height and noise
float foamPattern(vec3 coord, float waveHeight) {
  float noise = fract(sin(dot(coord, vec3(12.9898, 78.233, 45.164))) * 43758.5453);
  float waveFoam = smoothstep(0.0, foamWidth, waveHeight * 2.0);
  float noiseFoam = smoothstep(0.3, 0.7, noise);
  return mix(waveFoam, noiseFoam, 0.5) * foamIntensity;
}

// Absorption over path length
vec3 applySpectralAbsorption(vec3 color, float pathLength) {
  vec3 absorption = exp(-ABSORPTION_COEFFS * max(0.0, pathLength) / absorptionDepth);
  return color * absorption;
}

// Sun glitter/specular
vec3 sunGlitter(vec3 viewDir, vec3 normal, vec3 sunDir) {
  vec3 halfDir = normalize(viewDir + sunDir);
  float specPow = mix(32.0, 256.0, specularIntensity);
  float spec = pow(max(0.0, dot(normal, halfDir)), specPow);
  return vec3(spec) * specularIntensity * 0.8;
}

// Simple refraction (using uv offset)
vec3 getRefractedColor(vec3 normal, float refractionStrength) {
  vec2 uv = vRefractionCoord.xy / vRefractionCoord.w * 0.5 + 0.5;
  vec2 offset = normal.xz * 0.05 * refractionStrength;
  uv = clamp(uv + offset, 0.0, 1.0);
  return texture(refractionTexture, uv).rgb;
}

// Simple reflection
vec3 getReflectedColor(vec3 normal, float reflectionStrength) {
  vec2 uv = vReflectionCoord.xy / vReflectionCoord.w * 0.5 + 0.5;
  vec2 offset = normal.xz * 0.03 * reflectionStrength;
  uv = clamp(uv + offset, 0.0, 1.0);
  return texture(reflectionTexture, uv).rgb;
}

void main(void) {
  vec3 normal = normalize(vNormalW);
  vec3 viewDir = normalize(vViewDirW);
  
  // Fresnel calculation determines reflection vs refraction blend
  float fresnelFactor = fresnel(viewDir, normal);
  
  // Water depth and color
  float depthFactor = max(0.0, 1.0 - (abs(vWaveHeight) / depthFadeDistance));
  depthFactor = pow(depthFactor, depthFadeExponent);
  
  // Base water color interpolated by depth
  vec3 waterColor = mix(waterColorDeep, 
                        mix(waterColorMid, waterColorShallow, 0.6), 
                        depthFactor);
  
  // Refraction pass color (behind the water)
  vec3 refractedColor = getRefractedColor(normal, 0.8);
  refractedColor = applySpectralAbsorption(refractedColor, 2.0);
  
  // Reflection pass color (sky and scene)
  vec3 reflectedColor = getReflectedColor(normal, 0.6);
  
  // Blend refraction and reflection based on Fresnel
  vec3 baseColor = mix(refractedColor, reflectedColor, fresnelFactor);
  baseColor = mix(baseColor, waterColor, 0.3);
  
  // Sun glitter on surface
  vec3 glitter = sunGlitter(viewDir, normal, normalize(sunDirection));
  baseColor += glitter * fresnelFactor;
  
  // Foam
  float foamFactor = foamPattern(vFoamCoord, vWaveHeight);
  vec3 finalColor = mix(baseColor, foamColor, foamFactor);
  
  // Simple underwater darkening when submerged
  finalColor = mix(finalColor, waterColor * 0.5, vUnderwaterFactor);
  
  outColor = vec4(finalColor, 0.95);
}
