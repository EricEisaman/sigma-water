#version 300 es
precision highp float;

in vec3 position;
in vec3 normal;
in vec2 uv;

uniform mat4 world;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 reflectionMatrix;
uniform sampler2D surfaceAtlas;
uniform sampler2D wakeMap;
uniform vec4 wakeRegion;
uniform float time;
uniform float waveAmplitude;
uniform float waveFrequency;
uniform vec3 cameraPosition;

out vec3 vWorld;
out vec3 vViewDirection;
out vec3 vNormal;
out vec2 vUV;
out vec4 vClip;
out vec4 vMirror;
out vec3 vFoamCoord;
out float vFoamEdge;
out float vWaveIntensity;

void main(void) {
  vec3 worldPosition = (world * vec4(position, 1.0)).xyz;
  vec2 lakeCoordinate = worldPosition.xz;

  vec4 swell = texture(
    surfaceAtlas,
    lakeCoordinate * vec2(0.023, 0.042) + vec2(-0.016, -0.034) * time
  );
  vec4 ripple = texture(
    surfaceAtlas,
    lakeCoordinate * vec2(0.053, 0.067) + vec2(0.013, -0.087) * time
  );

  float displacement = 0.038 * waveAmplitude * (swell.b + ripple.b - 1.0);
  vec2 wakeUV = 0.5 + (lakeCoordinate - wakeRegion.xy) * wakeRegion.z;
  if (wakeRegion.z > 0.0 && max(abs(wakeUV.x - 0.5), abs(wakeUV.y - 0.5)) < 0.498) {
    displacement += 0.61 * texture(wakeMap, wakeUV).r;
  }
  vec3 displacedPosition = worldPosition + vec3(0.0, displacement, 0.0);

  vec2 swellSlope = (0.5 - swell.rg) * vec2(128.0 * 0.023, 128.0 * 0.042) / 3.6;
  vec2 rippleSlope = (0.5 - ripple.rg) * vec2(128.0 * 0.053, 128.0 * 0.067) / 3.6;
  vec2 surfaceSlope = (swellSlope + rippleSlope) * (0.038 * waveAmplitude * waveFrequency);
  vec3 worldNormal = normalize(mat3(world) * normal);
  vec3 waveNormal = normalize(vec3(-surfaceSlope.x, 1.0, -surfaceSlope.y));
  vWorld = displacedPosition;
  vViewDirection = displacedPosition - cameraPosition;
  vNormal = normalize(mix(worldNormal, waveNormal, 0.82));
  vUV = uv;
  vClip = projectionMatrix * viewMatrix * vec4(displacedPosition, 1.0);
  vMirror = reflectionMatrix * vec4(displacedPosition, 1.0);
  vFoamCoord = displacedPosition;
  vFoamEdge = swell.a;
  vWaveIntensity = swell.b;
  gl_Position = vClip;
}
