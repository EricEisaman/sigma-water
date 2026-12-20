#version 300 es
precision highp float;

in vec3 vWorldDirection;

uniform vec3 sunDirection;
uniform float sunIntensity;
uniform vec3 skyColor;
uniform vec3 horizonColor;

out vec4 outColor;

void main(void) {
  vec3 viewDir = normalize(vWorldDirection);
  vec3 sunDir = normalize(sunDirection);

  float heightT = pow(clamp(viewDir.y, 0.0, 1.0), 0.55);
  vec3 skyGradient = mix(horizonColor, skyColor, heightT);
  float belowHorizon = clamp(-viewDir.y * 2.0, 0.0, 1.0);
  skyGradient = mix(skyGradient, horizonColor * 0.55, belowHorizon);

  float cosAngle = dot(viewDir, sunDir);
  float sunGlow = pow(max(cosAngle, 0.0), 8.0) * sunIntensity;
  float sunHalo = pow(max(cosAngle, 0.0), 64.0) * sunIntensity;
  float sunDisc = smoothstep(0.9997, 0.99995, cosAngle);
  vec3 sunColor = vec3(1.0, 0.95, 0.85);
  vec3 color = skyGradient + sunColor * (sunGlow * 0.35 + sunHalo * 0.6 + sunDisc * 1.2);

  outColor = vec4(color, 1.0);
}
