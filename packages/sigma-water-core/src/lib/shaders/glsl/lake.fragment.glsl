#version 300 es
precision highp float;

in vec3 vWorld;
in vec3 vViewDirection;
in vec3 vNormal;
in vec2 vUV;
in vec4 vClip;
in vec4 vMirror;
in vec3 vFoamCoord;
in float vFoamEdge;
in float vWaveIntensity;

uniform vec3 cameraPosition;
uniform vec3 sunDirection;
uniform vec3 sunColor;
uniform vec3 foamColor;
uniform vec3 absorptionCoefficients;
uniform float beamLoss;
uniform float diffuseLoss;
uniform float refractiveIndex;
uniform float specularIntensity;
uniform float foamIntensity;
uniform float foamWidth;
uniform float foamEdgeDistance;
uniform float underwaterFactor;
uniform bool submerged;
uniform vec4 sunWater;
uniform vec4 climate;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform mat4 reflectionMatrix;
uniform mat4 mirrorInverse;
uniform vec2 clipPlanes;
uniform float terrainScale;
uniform sampler2D refractionDepth;
uniform sampler2D refractionTexture;
uniform sampler2D reflectionTexture;
uniform sampler2D reflectionDepth;
uniform sampler2D wakeMap;
uniform sampler2D surfaceAtlas;
uniform highp sampler2DShadow sunShadowMap;
uniform mat4 sunShadowMatrix;
uniform vec4 wakeRegion;
uniform float time;
uniform float waveAmplitude;
uniform float waveFrequency;
uniform float waterColorR;
uniform float waterColorG;
uniform float waterColorB;
uniform float waterColorA;

out vec4 outColor;

float saturate(float value) {
  return clamp(value, 0.0, 1.0);
}

float sunVisibility(vec3 position) {
  vec4 lightPosition = sunShadowMatrix * vec4(position, 1.0);
  vec3 p = 0.5 * (lightPosition.xyz / lightPosition.w) + 0.5;
  if (any(lessThan(p, vec3(0.0))) || any(greaterThan(p, vec3(1.0)))) return 1.0;
  vec2 texel = 1.0 / vec2(textureSize(sunShadowMap, 0));
  float visibility = 0.0;
  for (int x = -1; x <= 1; x++) {
    for (int y = -1; y <= 1; y++) {
      visibility += texture(sunShadowMap, vec3(p.xy + vec2(float(x), float(y)) * texel, p.z - 0.00016));
    }
  }
  return visibility / 9.0;
}

vec2 terrainUV(vec2 uv) {
  return vec2(uv.x, 1.0 + (uv.y - 1.0) * terrainScale);
}

float perspectiveDepthToViewZ(float depth) {
  float nearPlane = clipPlanes.x;
  float farPlane = clipPlanes.y;
  return nearPlane * farPlane / ((farPlane - nearPlane) * depth - farPlane);
}

float thickness(vec2 uv) {
  float sceneViewZ = perspectiveDepthToViewZ(
    textureLod(refractionDepth, terrainUV(uv), 0.0).r
  );
  return max(0.0, -sceneViewZ - vClip.w);
}

float availableRefraction(vec2 uv, vec2 offset) {
  vec2 space = max(vec2(0.00001), 0.5 + (0.5 - uv) * sign(offset));
  vec2 fraction = abs(offset) / space;
  float m = max(fraction.x, fraction.y) / 0.674;
  return inversesqrt(1.0 + m * m);
}

float bedRange(vec2 screen, vec2 travel) {
  float bias = min(0.2, 2.6 * (1.0 - terrainScale));
  float y = travel.y - bias * min(0.0, travel.y);
  return availableRefraction(
    terrainUV(screen),
    vec2(travel.x, y * terrainScale)
  );
}

vec2 bedIntersection(float first, float last, float w, float dw, float edge) {
  float top = edge * first * (w + last);
  float gap = w * (first - last)
    + edge * dw * (w + first) * (w + last) / max(0.001, w + dw);
  float ee = edge * edge;
  float border = max(0.0, 1.0 - ee);
  float hi = edge * inversesqrt(sqrt(0.0625 * ee * ee + border * border));
  float t = clamp(top / max(0.000003, gap), 0.04 * edge, 2.0);
  return vec2(min(t, hi), t);
}

float bedCorrection(
  float first,
  float last,
  float w,
  float dw,
  float edge,
  float t,
  float d
) {
  float k = dw / max(0.001, w + dw);
  float g = 1.0 - t * k - w * d;
  float other = last / (w + last) - edge * k;
  bool bracket = g * other < 0.0;
  float a = bracket ? abs(other) : first / (w + first);
  float b = bracket ? abs(g) : max(0.0, -g);
  float delta = (bracket ? edge : 0.0) - t;
  return delta * b / max(0.000001, a + b) * smoothstep(0.002, 0.035, abs(g) * w);
}

vec4 bedRay(vec2 screen, vec3 V, vec3 ray, float depth) {
  float basePath = thickness(screen);
  float radial = length(cameraPosition - vWorld) / max(0.01, vClip.w);
  float vertical = min(depth, max(0.0, basePath * radial * max(0.21, V.y)));
  float distanceAlongRay = vertical / max(0.52, -ray.y);
  vec3 shift = mat3(viewMatrix) * ray * distanceAlongRay;
  vec4 projected = vClip + projectionMatrix * vec4(shift, 0.0);
  vec2 toBed = 0.5 + 0.5 * projected.xy / max(0.001, projected.w) - screen;
  float edgeMask = bedRange(screen, toBed);
  float closestT = thickness(screen + toBed * edgeMask);
  float valid = smoothstep(0.009, 0.12, closestT) * step(0.001, projected.w);
  float dw = projected.w - vClip.w;
  vec2 hit = bedIntersection(basePath, closestT, vClip.w, dw, edgeMask);

  float refine = smoothstep(158.0, 165.0, vWorld.z)
    * smoothstep(0.07, 0.25, abs(hit.x - edgeMask))
    * valid * smoothstep(0.045, 0.64, edgeMask);
  if (refine > 0.0) {
    float uvDepth = textureLod(
      refractionDepth,
      terrainUV(screen + toBed * hit.x),
      0.0
    ).r;
    float inverseZ = (1.0 - uvDepth) / clipPlanes.x + uvDepth / clipPlanes.y;
    hit += refine * bedCorrection(basePath, closestT, vClip.w, dw, edgeMask, hit.x, inverseZ);
  }

  vec2 uvBed = screen + toBed * (valid * hit.x);
  float stepLength = hit.y * vClip.w / max(0.001, vClip.w + (1.0 - hit.y) * dw);
  float section = min(distanceAlongRay, basePath * radial);
  float confidence = valid * smoothstep(0.045, 0.64, edgeMask);
  float path = mix(section, distanceAlongRay * min(1.77, stepLength), confidence);
  return vec4(uvBed, path, basePath);
}

float filmFresnel(vec3 V, vec3 N, float path) {
  float v = saturate(dot(V, N));
  float t = sqrt(0.43722 + 0.56278 * v * v);
  float rs = (v - 1.333 * t) / (v + 1.333 * t);
  float rp = (t - 1.333 * v) / (t + 1.333 * v);
  float f = 0.5 * (rs * rs + rp * rp);
  return f * (0.43 + 0.57 * smoothstep(0.0, 0.13, path));
}

vec3 directSun(vec3 V, vec3 N, float roughness) {
  float nv = saturate(dot(N, V));
  float nl = saturate(dot(N, normalize(sunDirection)));
  vec3 R = 2.0 * nv * N - V;
  float ldotr = saturate(dot(R, normalize(sunDirection)));
  vec3 toRay = R - normalize(sunDirection) * ldotr;
  float solarRadius = 0.00465;
  vec3 closest = normalize(
    normalize(sunDirection)
      + toRay * min(1.0, solarRadius * inversesqrt(max(0.000001, dot(toRay, toRay))))
  );
  vec3 H = normalize(V + closest);
  float nh = saturate(dot(N, H));
  float hv = saturate(dot(H, V));
  float fresnel = 0.0204 + 0.9796 * pow(1.0 - hv, 5.0);
  vec3 sx = dFdx(N);
  vec3 sy = dFdy(N);
  float lake = smoothstep(148.0, 173.0, vWorld.z);
  float variance = mix(0.088, 0.039, lake) * (dot(sx, sx) + dot(sy, sy));
  float a = 0.009 + 0.014 * roughness + 0.028 * smoothstep(8.0, 50.0, vClip.w);
  float aa = a * a + min(0.0034, variance);
  float ratio = 1.0 + 0.208 * lake * (1.0 - roughness);
  vec3 tangent = vec3(0.25708, 0.0, 0.96639);
  tangent -= dot(tangent, N) * N;
  float along = dot(tangent, H);
  float residual = max(0.0, 1.0 - nh * nh);
  float along2 = min(residual, along * along / max(0.001, dot(tangent, tangent)));
  float dn = along2 / ratio + (residual - along2) * ratio + nh * nh * aa;
  float distribution = aa / (3.14159265 * dn * dn);
  float mask = smoothstep(0.001, 0.09, nl) * smoothstep(0.0, 0.047, nv);
  float reflection = min(25.0, distribution * fresnel * mix(0.238, 0.183, lake) / max(0.19, nv));
  float shoulder = (0.51 + 0.122 * lake) * pow(nh, 320.0) * (0.124 + 0.68 * fresnel);
  return sunColor * (reflection + shoulder) * mask * specularIntensity;
}

float foamPattern() {
  float edge = 1.0 - smoothstep(0.012, max(0.013, foamWidth * 0.11), vFoamEdge * foamEdgeDistance);
  float intensity = smoothstep(0.49, 0.8, vWaveIntensity);
  return saturate(max(edge, intensity) * foamIntensity);
}

vec3 outsideWater(vec3 ray) {
  vec4 skyPosition = projectionMatrix * vec4(mat3(viewMatrix) * ray, 0.0);
  vec2 uv = 0.5 + 0.5 * skyPosition.xy / max(0.001, skyPosition.w);
  if (skyPosition.w > 0.001
    && max(abs(uv.x - 0.5), abs(uv.y - 0.5)) < 0.578) {
    return textureLod(reflectionTexture, clamp(uv, 0.001, 0.999), 0.0).rgb;
  }
  return textureLod(reflectionTexture, vec2(0.5), 4.0).rgb;
}

vec3 underWindow(vec3 I, vec3 N, float depth) {
  float c = saturate(dot(I, N));
  vec3 exitRay = refract(I, -N, refractiveIndex);
  float ct = sqrt(max(0.0, 1.0 - refractiveIndex * refractiveIndex * (1.0 - c * c)));
  float s = (refractiveIndex * c - ct) / max(0.001, refractiveIndex * c + ct);
  float p = (c - refractiveIndex * ct) / max(0.001, c + refractiveIndex * ct);
  float f = mix(1.0, 0.5 * (s * s + p * p), smoothstep(0.001, 0.103, ct));
  vec3 R = reflect(I, N);
  float reach = clamp(depth, 0.29, 3.85);
  vec4 hit = reflectionMatrix * vec4(
    vWorld + R * min(9.0, reach / max(0.24, -R.y)),
    1.0
  );
  vec2 uv = 0.5 + 0.5 * hit.xy / max(0.01, hit.w);
  float rim = max(abs(uv.x - 0.5), abs(uv.y - 0.5));
  float valid = 1.0 - smoothstep(0.42, 0.52, rim);
  float d = textureLod(reflectionDepth, clamp(uv, 0.001, 0.999), 0.0).r;
  vec4 mirrorHit = mirrorInverse * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec3 delta = mirrorHit.xyz / max(0.00001, mirrorHit.w) - vWorld;
  float along = clamp(dot(delta, R), 0.05, 15.0);
  float miss = length(delta - R * along);
  float confidence = valid * (1.0 - smoothstep(0.054, 0.27, miss / (0.5 + along)))
    * step(d, 0.99997) * smoothstep(0.011, 0.085, -delta.y)
    * step(0.00001, mirrorHit.w) * step(0.01, hit.w);
  float nearTint = confidence * (1.0 - smoothstep(1.2, 7.6, along));
  vec3 bedColor = textureLod(reflectionTexture, clamp(uv, 0.001, 0.999), mix(1.72, 0.74, nearTint)).rgb;
  vec3 body = vec3(0.006, 0.053, 0.066);
  bedColor = mix(body, bedColor, valid);
  float path = mix(min(15.0, reach / max(-R.y, 0.108)), along, confidence);
  vec3 tint = mix(vec3(0.62, 0.84, 0.872), vec3(0.931, 0.97, 0.998), nearTint);
  bedColor = mix(body, bedColor * tint, exp(-vec3(0.38, 0.171, 0.143) * path));
  vec3 outside = ct > 0.001 ? outsideWater(exitRay) : vec3(0.0);
  float shelf = 1.0 - smoothstep(1.25, 4.85, depth);
  float focus = saturate(dot(-R, normalize(sunDirection)));
  vec3 soft = mix(vec3(0.018, 0.052, 0.063), vec3(0.133, 0.136, 0.058), shelf);
  bedColor += soft * (0.278 + 0.63 * pow(focus, 9.0)) * (1.0 - nearTint * 0.65);
  vec3 color = mix(outside, bedColor, f);
  float back = saturate(dot(I, -refract(-normalize(sunDirection), vec3(0.0, 1.0, 0.0), 0.7502)));
  float flash = saturate(dot(I, -refract(-normalize(sunDirection), N, 0.7502)));
  float silver = pow(back, 10.0) * (0.106 + 0.77 * pow(1.0 - ct, 2.0)) + 0.33 * pow(flash, 114.0);
  color += sunColor * vec3(1.01, 0.969, 0.655) * silver * mix(0.32, 1.18, smoothstep(0.45, 0.81, c));
  return color;
}

vec3 lakeScatter(vec3 bottom, float path, float drop, float bedSun, vec3 N, vec3 V) {
  float sediment = 0.0;
  float h = clamp(drop, 0.0, 7.0);
  float clear = saturate(bedSun) * sunWater.w;
  float downPath = drop * mix(1.193, sunWater.x, clear);
  downPath = min(downPath, path * 1.95);
  float totalPath = path + downPath;
  float factor = 0.56278 * mix(0.934, 1.0 - sunWater.y, clear);
  float clearBasin = 0.83 * smoothstep(1.18, 4.14, min(h, path))
    * (1.0 - sediment) * smoothstep(0.38, 1.13, climate.z);
  vec3 extinction = vec3(0.723, 0.377, 0.344)
    - vec3(0.032, 0.05, 0.084) * clearBasin;
  vec3 tau = absorptionCoefficients * (path + downPath)
    + beamLoss * path + diffuseLoss * drop;
  vec3 transmission = exp(-mix(extinction * totalPath, tau, 1.0) / climate.z);
  vec3 veil = 1.0 - transmission;
  veil = mix(
    veil,
    1.0 - exp(-(absorptionCoefficients + beamLoss) * path / climate.z),
    1.0
  );
  vec3 green = vec3(0.0015, 0.0098, 0.0068)
    + vec3(0.009, 0.026, 0.017) * exp(-0.88 * h);
  float sun = saturate(dot(normalize(sunDirection), vec3(0.0, 1.0, 0.0)));
  vec3 source = green * mix(vec3(0.145, 0.231, 0.297), vec3(1.0, 1.06, 0.99), sun);
  float escape = smoothstep(0.105, 0.78, dot(V, N));
  float sunward = clamp(0.66 + 1.74 * dot(N.xz, sunDirection.xz), 0.22, 1.21);
  float aperture = 0.15 + 0.85 * smoothstep(0.065, 0.52, dot(V, N));
  vec3 skyReturn = vec3(0.008, 0.026, 0.058)
    + vec3(0.003, 0.008, 0.018) * sun * sunward;
  vec3 basin = vec3(0.0023, 0.0167, 0.0144)
    + vec3(0.003, 0.012, 0.008) * sun * sunward;
  basin = basin * (0.28 + 0.82 * escape)
    + skyReturn * clearBasin * aperture
      * (1.0 - 0.59 * climate.x) * (1.0 - 0.64 * climate.y);
  float focus = 1.0 + escape * clamp(1.56 * dot(N.xz, sunDirection.xz), -0.36, 0.60);
  source += basin * (0.83 + 0.31 * vWaveIntensity) * focus * (1.0 - 0.34 * climate.x);
  return source * veil + bottom * vec3(1.02, 1.015, 0.951) * transmission * factor;
}

vec2 rippleSlope(vec2 p) {
  vec3 phase = vec3(
    dot(p, vec2(0.88, 1.87)) - 4.49 * time,
    dot(p, vec2(-1.5, 1.23)) - 4.37 * time,
    dot(p, vec2(0.21, 3.11)) - 5.53 * time
  );
  vec3 attenuation = 1.0 - smoothstep(vec3(0.8), vec3(3.0), fwidth(phase));
  vec3 crest = cos(phase) * attenuation;
  vec2 slope = 0.014 * vec2(0.88, 1.87) * crest.x
    + 0.011 * vec2(-1.5, 1.23) * crest.y
    + 0.009 * vec2(0.21, 3.11) * crest.z;
  vec2 detail = texture(surfaceAtlas, p * vec2(0.13, 0.21) + time * vec2(-0.031, -0.084)).rg - 0.5;
  return (-slope + detail * 0.18) * max(0.0, waveAmplitude) * max(0.0, waveFrequency);
}

vec3 lakeReflection(vec3 V, vec3 N) {
  vec2 base = 0.5 + 0.5 * vMirror.xy / max(0.001, vMirror.w);
  vec2 safeBase = clamp(base, 0.001, 0.999);
  float border = max(abs(base.x - 0.5), abs(base.y - 0.5));
  float trust = (1.0 - smoothstep(0.41, 0.495, border)) * step(0.001, vMirror.w);
  float distanceToHit = 36.0;
  if (trust > 0.0) {
    float depth = textureLod(reflectionDepth, safeBase, 0.0).r;
    vec4 hit = mirrorInverse * vec4(base * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    if (depth < 0.99997 && abs(hit.w) > 0.0001) {
      float reach = clamp(length(hit.xyz / hit.w - vWorld), 0.05, 220.0);
      distanceToHit = mix(distanceToHit, reach, trust);
    }
  }
  vec3 reflectedRay = reflect(-V, N);
  reflectedRay.y = max(reflectedRay.y, 0.007);
  vec4 projected = reflectionMatrix * vec4(vWorld + reflectedRay * distanceToHit, 1.0);
  vec2 uv = 0.5 + 0.5 * projected.xy / max(0.001, projected.w);
  float rim = max(abs(uv.x - 0.5), abs(uv.y - 0.5));
  float valid = (1.0 - smoothstep(0.46, 0.5, rim)) * step(0.001, projected.w);
  return textureLod(reflectionTexture, mix(safeBase, clamp(uv, 0.001, 0.999), valid), 0.0).rgb;
}

void main(void) {
  vec2 ripples = rippleSlope(vWorld.xz);
  vec3 N = normalize(vNormal + vec3(ripples.x, 0.0, ripples.y));
  vec4 wake = vec4(0.0);
  vec2 wakeUV = 0.5 + (vWorld.xz - wakeRegion.xy) * wakeRegion.z;
  if (wakeRegion.z > 0.0 && max(abs(wakeUV.x - 0.5), abs(wakeUV.y - 0.5)) < 0.498) {
    wake = texture(wakeMap, wakeUV);
    vec2 d = vec2(wakeRegion.z * wakeRegion.w, 0.0);
    vec2 slope = vec2(texture(wakeMap, wakeUV - d).r - texture(wakeMap, wakeUV + d).r,
      texture(wakeMap, wakeUV - d.yx).r - texture(wakeMap, wakeUV + d.yx).r);
    N = normalize(N + vec3(clamp(slope * (0.48 / wakeRegion.w), -0.57, 0.57).x, 0.0,
      clamp(slope * (0.48 / wakeRegion.w), -0.57, 0.57).y));
  }
  vec3 V = normalize(-vViewDirection);
  vec2 screen = 0.5 + 0.5 * vClip.xy / max(0.001, vClip.w);
  float basePath = thickness(screen);
  vec3 ray = refract(-V, N, 0.7502);
  vec4 crossing = bedRay(screen, V, ray, basePath);
  vec3 bottom = textureLod(refractionTexture, terrainUV(crossing.xy), 0.0).rgb;
  float drop = crossing.z * max(0.52, -ray.y);
  vec3 refractedSun = normalize(sunDirection);
  float refractedY = sqrt(max(
    0.0,
    1.0 - (1.0 - refractedSun.y * refractedSun.y)
      / (refractiveIndex * refractiveIndex)
  ));
  vec3 bedSunRay = normalize(vec3(
    refractedSun.x / refractiveIndex,
    refractedY,
    refractedSun.z / refractiveIndex
  ));
  float bedSun = max(0.0, dot(bedSunRay, vec3(0.0, 1.0, 0.0)));
  bottom *= 0.72 + 0.28 * bedSun;
  vec3 water = lakeScatter(bottom, crossing.z, drop, bedSun, N, V);

  vec3 reflected = lakeReflection(V, N);
  float fresnel = filmFresnel(V, N, crossing.z);
  water = mix(water, reflected, fresnel);
  float sun = sunVisibility(vWorld);
  water *= mix(0.58, 1.0, sun);
  water *= vec3(waterColorR, waterColorG, waterColorB);
  water += directSun(V, N, 0.08) * sun;

  vec3 grain = texture(surfaceAtlas, vWorld.xz * 0.87 + time * vec2(-0.025, 0.013)).rgb;
  float patches = smoothstep(0.38, 0.82, 0.88 * wake.b + 0.22 * wake.a + grain.b * 0.56);
  float wakeFoam = patches * smoothstep(0.026, 0.235, wake.b + 0.145 * wake.a);
  float shoreFoam = foamPattern() * (1.0 - smoothstep(0.025, 0.3, basePath));
  float foam = max(shoreFoam, wakeFoam * foamIntensity);
  water = mix(water, foamColor, foam);
  float underwaterMix = submerged ? 1.0 : saturate(underwaterFactor);
  vec3 underwaterColor = underWindow(-V, N, basePath);
  water = mix(water, underwaterColor, underwaterMix);
  outColor = vec4(water, waterColorA);
}
