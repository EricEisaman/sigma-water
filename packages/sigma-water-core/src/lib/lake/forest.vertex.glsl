precision highp float;

attribute vec3 position;
attribute vec3 normal;
attribute vec4 color;
attribute vec2 uv;
attribute float flutter;
attribute float billboard;

uniform mat4 worldViewProjection;
uniform mat4 sunMatrix;
uniform vec3 cameraPosition;
uniform float gustTime;

varying vec3 vNormal;
varying vec3 vColor;
varying vec2 vUV;
varying vec4 vSunPosition;

void main() {
  vec3 transformed = position;
  if (billboard != 0.0) {
    vec2 axis = position.xz - normalize(normal.xz) * abs(billboard);
    vec2 toward = normalize(cameraPosition.xz - axis);
    transformed.xz = axis + billboard * vec2(toward.y, -toward.x);
  }
  float breeze = sin(position.z * 0.23 + position.x * 0.21 - gustTime * 1.48);
  float ripple = sin(position.y * 1.41 + position.x * 2.17 - gustTime * 3.83);
  float gust = 0.68 + 0.29 * sin(0.06 * position.z + 0.14 * position.x - 0.64 * gustTime);
  transformed.xz += flutter * vec2(breeze + ripple * 0.35, ripple * 0.44) * gust;
  vec4 worldPos = vec4(transformed, 1.0);
  vec3 vNormalW = normal;
  #define SHADOWDEPTH_NORMALBIAS
  vNormal = normal;
  vColor = color.rgb;
  vUV = uv;
  vSunPosition = sunMatrix * worldPos;
  gl_Position = worldViewProjection * worldPos;
}
