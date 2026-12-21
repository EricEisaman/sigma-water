precision highp float;

varying vec2 vUV;
uniform sampler2D textureSampler;
uniform sampler2D sceneDepth;
uniform vec2 clipPlanes;
uniform vec2 projectionScale;
uniform vec2 resolution;
uniform vec3 fogColor;
uniform float fogDensity;
uniform float underwaterAmount;
uniform float movement;
uniform float bubblePhase;

float bubbleHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

void main(void) {
  vec4 source = texture2D(textureSampler, vUV);
  if (underwaterAmount <= 0.0001) {
    gl_FragColor = source;
    return;
  }

  float depth = texture2D(sceneDepth, vUV).r;
  float viewDistance = clipPlanes.x * clipPlanes.y
    / max(0.00001, clipPlanes.y - depth * (clipPlanes.y - clipPlanes.x));
  vec2 ray = (vUV * 2.0 - 1.0) / projectionScale;
  float distanceToScene = min(80.0, viewDistance * length(vec3(ray, 1.0)));
  float fog = 1.0 - exp(-distanceToScene * fogDensity * 0.12);
  vec3 tinted = mix(source.rgb * vec3(0.72, 0.91, 0.88), fogColor, fog);
  vec3 color = mix(source.rgb, tinted, underwaterAmount);

  vec2 bubbleUV = vec2(vUV.x * resolution.x / resolution.y, vUV.y);
  bubbleUV *= 8.0;
  float riseRate = mix(0.48, 0.72, bubbleHash(vec2(floor(bubbleUV.x), 41.7)));
  bubbleUV.y -= bubblePhase * riseRate;
  vec2 cell = floor(bubbleUV);
  float seed = bubbleHash(cell);
  vec2 center = vec2(0.2 + 0.6 * bubbleHash(cell + 3.1),
                     0.2 + 0.6 * bubbleHash(cell + 9.7));
  vec2 offset = fract(bubbleUV) - center;
  offset.y /= mix(1.0, 0.68, smoothstep(0.05, 0.95, vUV.y));
  float radius = mix(0.03, 0.075, bubbleHash(cell + 18.2));
  float d = length(offset);
  float edge = max(fwidth(d), 0.006);
  float outer = 1.0 - smoothstep(radius - edge, radius + edge, d);
  float inner = 1.0 - smoothstep(radius * 0.65 - edge, radius * 0.65 + edge, d);
  float highlight = (outer - inner) * 0.65 + outer * max(0.0, -offset.y) / radius * 0.12;
  float bubbles = highlight * step(0.88, seed) * movement * underwaterAmount * 0.45;
  color = mix(color, vec3(0.72, 0.88, 0.88), clamp(bubbles, 0.0, 0.35));
  gl_FragColor = vec4(color, source.a);
}
