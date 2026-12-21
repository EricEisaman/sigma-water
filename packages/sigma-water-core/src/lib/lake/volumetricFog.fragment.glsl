precision highp float;

varying vec2 vUV;
uniform sampler2D textureSampler;
uniform sampler2D sceneDepth;
uniform vec2 clipPlanes;
uniform vec2 projectionScale;
uniform mat4 inverseView;
uniform vec3 cameraPosition;
uniform vec3 fogColor;
uniform float fogDensity;
uniform float noiseSeed;
uniform float noiseIntensity;
uniform float fogEnabled;
uniform float fogHeight;
uniform float fogTime;

float hash3(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise3(vec3 p) {
  vec3 cell = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float z0 = mix(mix(hash3(cell), hash3(cell + vec3(1, 0, 0)), f.x),
                 mix(hash3(cell + vec3(0, 1, 0)), hash3(cell + vec3(1, 1, 0)), f.x), f.y);
  float z1 = mix(mix(hash3(cell + vec3(0, 0, 1)), hash3(cell + vec3(1, 0, 1)), f.x),
                 mix(hash3(cell + vec3(0, 1, 1)), hash3(cell + vec3(1, 1, 1)), f.x), f.y);
  return mix(z0, z1, f.z);
}

void main(void) {
  vec4 source = texture2D(textureSampler, vUV);
  if (fogEnabled < 0.5 || fogDensity <= 0.0) {
    gl_FragColor = source;
    return;
  }

  float depth = texture2D(sceneDepth, vUV).r;
  float viewDistance = clipPlanes.x * clipPlanes.y
    / max(0.00001, clipPlanes.y - depth * (clipPlanes.y - clipPlanes.x));
  vec3 viewRay = vec3((vUV * 2.0 - 1.0) / projectionScale, 1.0);
  float distanceToScene = min(250.0, viewDistance * length(viewRay));
  vec3 direction = normalize((inverseView * vec4(viewRay, 0.0)).xyz);
  float stepLength = distanceToScene / 16.0;
  float offset = hash3(vec3(gl_FragCoord.xy, 0.0));
  float accumulated = 0.0;
  for (int i = 0; i < 16; i++) {
    vec3 position = cameraPosition + direction * (float(i) + offset) * stepLength;
    vec3 drift = vec3(-0.12, 0.0, 0.08) * fogTime;
    vec3 seed = vec3(noiseSeed * 0.137);
    float coarse = noise3((position + drift) * vec3(0.025, 0.055, 0.025) + seed);
    float detail = noise3((position - drift * 0.4) * vec3(0.055, 0.09, 0.055) + seed + 17.0);
    float fogPatch = smoothstep(0.38, 0.65, coarse * 0.75 + detail * 0.25);
    float altitude = exp(-0.045 * max(0.0, position.y - fogHeight));
    accumulated += mix(1.0, 0.12 + 2.6 * fogPatch, noiseIntensity) * altitude * stepLength;
  }
  float fog = 1.0 - exp(-fogDensity * accumulated);
  gl_FragColor = vec4(mix(source.rgb, fogColor, clamp(fog, 0.0, 1.0)), source.a);
}
