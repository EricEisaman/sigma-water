#version 300 es
precision highp float;

in vec3 position;

uniform mat4 worldViewProjection;

out vec3 vWorldDirection;

void main(void) {
  vWorldDirection = position;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}
