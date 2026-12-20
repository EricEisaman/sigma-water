#version 300 es
precision highp float;

// Input attributes
in vec3 position;
in vec3 normal;
in vec2 uv;

// Uniforms
uniform mat4 world;
uniform mat4 worldViewProjection;
uniform float time;
uniform float waveAmplitude;
uniform float waveFrequency;
uniform vec3 cameraPosition;

// Output varyings
out vec3 vPositionW;
out vec3 vNormalW;
out vec2 vUV;
out float vWaveHeight;
out vec3 vFoamCoord;
out float vUnderwaterFactor;
out vec3 vViewDirW;
out vec4 vRefractionCoord;
out vec4 vReflectionCoord;

// Wave constants (from lake-ref water.js)
const float WAVE_HEIGHT = 0.4;
const float WAVE_CHOPPY = 2.5;
const float WAVE_SPEED = 0.5;
const float WAVE_FREQ = 0.25;
const mat2 OCTAVE_MATRIX = mat2(1.6, 1.2, -1.2, 1.6);
const float NORMAL_EPSILON = 0.01;

// Procedural wave functions
float hash(vec2 p) {
  float h = dot(p, vec2(127.1, 311.7));
  return fract(sin(h) * 43758.5453123);
}

float smoothNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return -1.0 + 2.0 * mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

// Wave octave
float waveOctave(vec2 uvIn, float chop) {
  vec2 uv = uvIn + smoothNoise(uvIn);
  vec2 wv = 1.0 - abs(sin(uv));
  vec2 swv = abs(cos(uv));
  wv = mix(wv, swv, wv);
  return pow(1.0 - pow(wv.x * wv.y, 0.65), chop);
}

// Get water height at position
float getWaveHeight(vec3 p) {
  float freq = WAVE_FREQ * max(waveFrequency, 0.1);
  float amp = WAVE_HEIGHT * max(waveAmplitude, 0.05);
  float choppy = WAVE_CHOPPY;
  vec2 uv = p.xz * 0.75;
  float wavTime = 1.0 + time * WAVE_SPEED;
  float h = 0.0;

  for (int i = 0; i < 3; i++) {
    float d = waveOctave((uv + wavTime) * freq, choppy);
    d += waveOctave((uv - wavTime) * freq, choppy);
    h += d * amp;
    uv = OCTAVE_MATRIX * uv;
    freq *= 1.9;
    amp *= 0.22;
    choppy = mix(choppy, 1.0, 0.2);
  }
  return h;
}

// Compute normal via finite differences
vec3 computeWaveNormal(vec3 p) {
  float h0 = getWaveHeight(p);
  float hx = getWaveHeight(p + vec3(NORMAL_EPSILON, 0.0, 0.0));
  float hz = getWaveHeight(p + vec3(0.0, 0.0, NORMAL_EPSILON));
  
  return normalize(vec3(h0 - hx, NORMAL_EPSILON * 2.0, h0 - hz));
}

void main(void) {
  // Apply wave displacement
  vec3 worldPos = (world * vec4(position, 1.0)).xyz;
  float waveHeight = getWaveHeight(worldPos);
  worldPos.y += waveHeight;
  
  // Compute wave normal
  vec3 waveNormal = computeWaveNormal(worldPos);
  
  // Blend with mesh normal
  vNormalW = normalize(mat3(world) * normal * 0.3 + waveNormal * 0.7);
  
  // World position after displacement
  vPositionW = worldPos;
  vUV = uv;
  vWaveHeight = waveHeight;
  
  // Foam coordinates based on world position
  vFoamCoord = worldPos;
  
  // View direction
  vViewDirW = normalize(cameraPosition - worldPos);
  
  // Underwater factor (simple depth-based for now)
  vUnderwaterFactor = 0.0;
  
  // Screen space coordinates
  vec4 clipPos = worldViewProjection * vec4(position, 1.0);
  vRefractionCoord = clipPos;
  vReflectionCoord = clipPos;
  
  gl_Position = worldViewProjection * vec4(worldPos, 1.0);
}
