precision highp float;

varying vec3 vNormal;
varying vec3 vColor;
varying vec2 vUV;
varying vec4 vSunPosition;
uniform sampler2D foliageAtlas;
uniform highp sampler2DShadow sunDepth;
uniform vec3 sunDirection;
uniform float ambientStrength;
uniform float sunStrength;

float sunVisibility() {
#ifdef SM_DEPTHTEXTURE
  return 1.0;
#else
  vec3 p = 0.5 * (vSunPosition.xyz / vSunPosition.w) + 0.5;
  if (any(lessThan(p, vec3(0.0))) || any(greaterThan(p, vec3(1.0)))) return 1.0;
  vec2 texel = 1.0 / vec2(textureSize(sunDepth, 0));
  float sum = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      sum += texture(sunDepth, vec3(p.xy + vec2(float(x), float(y)) * texel, p.z - 0.00016));
    }
  }
  return mix(0.12, 1.0, sum / 9.0);
#endif
}

void main() {
  vec4 leaf = texture(foliageAtlas, vUV);
  if (leaf.a < 0.22) discard;
  vec3 n = normalize(vNormal);
  float light = 0.48 * ambientStrength
    + 0.52 * sunStrength * max(0.0, dot(n, normalize(sunDirection))) * sunVisibility();
  gl_FragColor = vec4(leaf.rgb * vColor * light, 1.0);
}
