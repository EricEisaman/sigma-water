# Lake Shader Design System Spec

Status: binding reference for the lake-shader-refactor branch.
Last updated: 2026-12-20

## 1) Mandate

- The lake shader is ported to Babylon and must be identical to the
  original in look and performance.
- Every variant shader in sigma-water goes to school on the lake
  shader. Structure and approach for each and every variant are
  upgraded based upon the lake shader.
- Variants differ by profile and parameters over one shared lake
  core. No variant keeps an inferior fake shading model.
- Underwater is the real lake underwater treatment, not a fog mix.

## 2) Source of truth

Original: /workspaces/lake-ref (Three.js). Key files:

- src/water.js, 1877 lines. Shared GLSL, vertex shader at line 307,
  fragment shader at line 590, main at line 1591, createWater at 1615.
- src/stage.js, 336 lines. Render passes and reflected camera.
- src/optics.js, 540 lines. opticsGLSL.
- src/lake-optics.js, 37 lines. Spectral absorption coefficients.
- src/dive.js, 468 lines. windowGLSL, underwater window.
- src/sky.js, 269 lines. src/sun.js, 78 lines. softenSun.
- src/caustics.js, 125 lines.
- MODEL.md. Model description and approximations.

When this spec and the lake source disagree, the lake source wins
and this spec is corrected in the same commit.

## 3) Current sigma-water state, recorded honestly

- There is no lake shader in sigma-water. No lake file, no Lake
  entry in WATER_TYPES, no underwater shader file.
- profiled-ocean.fragment.glsl is 291 lines and fakes the look:
  depth is camera distance, reflection is a flat color, alpha is 1,
  there is no bed, no refraction texture, no reflection texture.
- Underwater today is a fog color mix driven by underwaterFactor.
- Screenshot evidence 2026-12-20: Ocean default is dark and choppy
  under a washed out sky, underwater view is broken, and the Water
  Type list has no Lake. The lake reference shows clear green
  shallows, bed detail, tree and mountain reflection, sun glint.

## 4) Banned anti-patterns

- No depth faked from camera distance.
- No flat reflection color standing in for a reflection pass.
- No underwater as a plain fog color mix.
- No variant with its own inferior fragment shader structure.
- No deleting lake features to make the port easier. Features are
  ported, profiled, or explicitly listed as deferred with a reason.
- No claiming identical look or performance without the verification
  evidence in section 9.

## 5) Lake core architecture

One shared core, used by the lake and every variant:

### 5.1 Render passes, from stage.js

- Refraction pass: scene behind the water, color plus depth.
  Original target 1280x720 with depth texture, resized to canvas,
  MSAA samples 0 on low tier, 2 on high tier.
- Reflection pass: mirrored scene, color plus depth, mipmapped.
  Original target 768x512, LinearMipmapLinearFilter, scaled by
  mirrorScale relative to canvas.
- Reflected camera with oblique near plane clipping at the water
  surface, reflectedCamera in stage.js line 16.
- Reflection renders only when needed: natural view and mirror
  visible, submerged, waterline, or game active. Otherwise skipped.
- Vessel pass: isolated moving boat reflection on high tier.
- Terrain pass doubles as the underwater background. Terrain color
  and depth are restored for the final lens pass.
- Only the depth-free final lens pass draws to the default
  framebuffer in the original. Babylon mapping must preserve the
  pass order and what each pass feeds.

### 5.2 Optics, from lake-optics.js and optics.js

- Spectral absorption, linear RGB: 0.298, 0.058, 0.044.
- Beam loss 0.22, diffuse loss 0.03.
- Refractive index 1.333. refractedSun bends the sun ray and keeps
  the cosine ratio for bed shading.
- Bed return: diffuse upwelling flux returned through the column by
  the water-air interface, summed over successive reflections,
  returnFit 0.47459, 5.8254, 2.6168, 29.6214.
- Clear water optical depth separates the sky trip, the viewer
  trip veil, and diffuse drop. See clearWaterGLSL.
- Shader combines refracted bed with Fresnel reflection.
  Total internal reflection includes fish and moving plants in the
  original, meaning submerged objects are in the reflection pass.

### 5.3 Surface

- Multi-octave normals from the periodic surface atlas in water.js:
  two wave slopes, an intensity field, bubble edge distance, one
  256 tile, mip clean across octaves.
- Hydraulic displacement, local wave packets, wind ripples,
  shoreline attenuation, contact waves. Shoaling and lake swell
  resolve more detail on the high tier.
- Foam from the atlas edge field and aeration history where the
  original uses it, not from a generic noise threshold alone.
- Sun specular and glint from the same normal field as reflection
  distortion. softenSun from sun.js.

### 5.4 Underwater

- windowGLSL from dive.js: the underwater window, Snell window
  behavior at the surface seen from below.
- Terrain pass as underwater background with restored depth.
- Absorption and veil from section 5.2 applied over real path
  length, not a uniform fog color.
- Caustics from caustics.js where the original applies them.

### 5.5 Sky and sun

- Sky from sky.js and sun direction and softening from sun.js are
  part of the look. A washed out sky fails the spec even if the
  water is right. Sky dome work serves this section, not itself.

## 6) Babylon mapping rules

- RenderTargetTexture for refraction and reflection, with depth.
- Custom reflected camera with oblique clipping, or MirrorTexture
  only if it reproduces the same clip, scale, and mip behavior.
- WGSL and GLSL paths both carry the lake core. Per-language
  control support is derived from the shaders, never hand faked.
- Uniform names and control keys stay stable where they already
  exist. New lake controls are added to the registry and contracts.
- Scene inputs the original gets from its world, such as bed height,
  shore distance, and flow, map to sigma-water scene equivalents:
  island and boat signed distance fields, depth from the refraction
  pass, and mesh world position. Every substitution is listed in
  the port notes with the original term it replaces.

## 7) Variant system

All variants run the lake core. A variant is a profile:

- Gerstner Waves: lake optics and passes, Gerstner displacement.
- Ocean Waves: lake optics and passes, ocean spectrum and depth.
- Toon: lake structure, stylized quantization of the same terms.
- Tropical: lake optics, shallow absorption and color profile.
- Stormy: lake optics, rough spectrum, foam and sky profile.
- Glassy: lake optics, low roughness, reflection dominant.
- RippleFlux: lake optics and passes, simulated ripple field.
- Lake: the reference profile. Identical to the original.

A variant may change spectrum, absorption, colors, foam amount,
roughness, and displacement. A variant may not remove the bed,
the refraction pass, the reflection pass, spectral absorption,
or the underwater treatment.

## 8) Performance budget

- Pass resolutions and scales match the original tiers in 5.1.
- Reflection is conditional, never unconditional full rate.
- No extra full resolution pass without removing or shrinking one.
- Measure frame time in the dev server e2e at a fixed viewport for
  lake-ref and sigma-water Lake, same camera class, and record
  both numbers in the commit message. Identical performance means
  sigma-water Lake is within 10 percent of the original frame time
  on the same machine, or the gap is named as an open defect.
- Check Codespace memory and disk per GUIDE_FOR_BOTS.md section 11
  before and after e2e runs.

## 9) Verification, required evidence

- Dev server e2e test for Lake, and separately for underwater.
- Dev server e2e for each variant after its profile lands.
- Screenshots compared against lake-ref shots and the reference
  image: clear green shallows, visible bed, reflection of trees
  and mountains, sun glint path, shoreline transition.
- Both WGSL and GLSL paths compile with no shader errors.
- pnpm check, pnpm test, pnpm check:library-boundary pass before
  every checkpoint commit.
- A variant is not done because it compiles. It is done when its
  screenshot shows lake structure: bed, refraction, reflection,
  absorption gradient, and glint.

## 10) Extraction checklist, in order

- [x] water.js shared GLSL and vertex shader, lines 1 to 589.
- [x] water.js fragment shader, lines 590 to 1614, section by section.
- [x] optics.js opticsGLSL and lake-optics.js coefficients.
- [x] stage.js passes, targets.js, reflected camera and clipping.
- [x] dive.js windowGLSL and underwater background handling.
- [x] sky.js, sun.js, caustics.js.
- [x] createWater uniforms and update loop, lines 1615 to 1877.
- [ ] Sigma-water scene inputs inventory: island, boat, posts,
      terrain, camera, water mesh scale and bounds.

## 11) Definition of done

- Lake appears in Water Type and is the quality reference.
- Lake screenshot matches the original look per section 9.
- Underwater screenshot shows the window, absorption, and bed.
- Every variant screenshot shows lake structure per section 7.
- Frame time evidence recorded per section 8.
- This spec updated with every substitution and deferral.

## 12) Extraction record, 2026-12-20

Juicy details below are transcribed from the lake source during
section by section extraction. They are binding numbers, not
inspiration. If a Babylon port changes one, the change is a named
substitution in section 13, never a silent simplification.

### 12.1 Bed ray, water.js fragment shader

- terrainUV maps screen uv into the padded refraction target:
  vec2(uv.x, 1. + (uv.y - 1.) * terrainScale). Every sceneColor
  and sceneDepth read in the water shader goes through it.
- thickness(uv) is max(0., -perspectiveDepthToViewZ(sceneDepth)
    - vClip.w). It is the unbent water path gap to the bed, in
  view depth units, and it drives contact, swash, and clearLake.
- availableRefraction limits refraction before sampling depth.
  space = max(.00001, .5 + (.5 - uv) * sign(offset)),
  fraction = abs(offset) / space, m = max(fraction.x, fraction.y)
  / .674, return inversesqrt(1. + m * m). Reason recorded in
  source: a fade tied to the projected endpoint can reverse the
  UV gradient and show a doubled band of gravel. The gradient
  must stay positive to all four screen edges.
- bedRange biases only downward travel into the padded rows:
  bias = min(.2, 2.6 * (1. - terrainScale)),
  y = travel.y - bias * min(0., travel.y). Even on the deepest
  guard the limiting displacement consumes at most .8425 of the
  distance to the bottom of the target.
- bedIntersection intersects the projected refracted ray with the
  chord through two bed samples, using linearity of inverse view
  depth along a screen segment. top = edge * first * (w + last).
  gap = w * (first - last) + edge * dw * (w + first) * (w + last)
  / max(.001, w + dw). hi = edge * inversesqrt(sqrt(.0625 * ee
    * ee + border * border)) with ee = edge * edge and
  border = max(0., 1. - ee). t = clamp(top / max(.000003, gap),
  .04 * edge, 2.). Returns vec2(min(t, hi), t): the texture
  coordinate stays on screen, absorption and focusing use the
  physical distance along the bent ray.
- bedCorrection keeps the tightest sign changing interval among
  the two rightmost samples, falling back to the ray origin.
  Signed gap is 1 - t * dw / (w + dw) - w * d. Correction is
  gated by smoothstep(.002, .035, abs(g) * w).
- bedRay: basePath = thickness(screen). radial = length(
  cameraPosition - vWorld) / max(.01, vClip.w). vertical =
  min(depth, max(0., basePath * radial * max(.21, V.y))).
  distanceAlongRay = vertical / max(.52, -ray.y). Only the
  displacement is projected, to keep precision in the far lake:
  shift = mat3(viewMatrix) * ray * distanceAlongRay,
  projected = vClip + projectionMatrix * vec4(shift, 0.).
  valid = smoothstep(.009, .12, closestT) * step(.001,
  projected.w). Ledge refinement, skipped under SIMPLE_SHADOW,
  is gated by smoothstep(158., 165., vWorld.z) *
  smoothstep(.07, .25, abs(hit.x - edgeMask)) * valid *
  smoothstep(.045, .64, edgeMask), then one bedCorrection.
  path = mix(section, distanceAlongRay * min(1.77, stepLength),
  confidence), confidence = valid * smoothstep(.045, .64,
  edgeMask), section = min(distanceAlongRay, basePath * radial).
  Returns vec4(uvBed, path, basePath). Both lenses, meaning
  refraction and caustics, consume the same colour coordinate,
  water path, and unbent terrain depth gap.
- Refraction index ratio is .7502 everywhere: ray = refract(
  -V, N, .7502). Underwater exit uses 1.333. No other value.
- swashLine only runs for vWorld.z > 166., h < .144, and
  abs(vGrid.x - .5) >= .36. crest uses level(166) baked in.
  foam = spill * edge * (.057 + .71 * flecks) *
  smoothstep(.002, .019, h), bubbles = vec3(.69, .78, .75) *
  (.24 + .83 * light) * (.68 + .58 * waves.b).
- clearLake(z, speed, flow, foam, wake, contact) is the open
  lake fast path and a performance contract: z > 162. and
  either speed < .39, foam < .075, flow.a < .20, or the second
  clause with wash bound .0021. At .0021 the film is zero and
  even the darkest hole attenuates by at most 0.00143 percent.
  Contact, craft, and wind terms survive either way. Babylon
  Lake must keep an equivalent early out, measured, not assumed.

### 12.2 Surface shading, shadeRiver and movingWater

- Advection: rate 1.65, spanA vec2(.19, .09), spanB
  vec2(-.071, .17), offset = .112 * sin(wavePhase.x) + .063 *
  sin(wavePhase.y), phase = fract(clock * rate + .365 + offset).
  Two overlapping advections reset to zero distortion when
  invisible. Phase gradient stays below .036 cycles per metre.
  drift = vec2(.186, 1.786) is subtracted so the hidden reset
  never replays the same eddies. Fine layer is offset by a
  quarter turn: pFine = fract(phase + .25), so its fastest
  blend coincides with a single undiluted broad sample.
- flowGain(k, amount) = 1. + amount * (.861892 * inversesqrt(
    1. - 2. * k * (1. - k)) - 1.). Integral of k squared plus
  (1 - k) squared over the cycle is 26/35. Contrast is
  .76 * smoothstep(.22, .64, tke) * smoothstep(.03, .44,
  dot(travel, travel)).
- Still slope, shadeRiver: waves .61, swell .46 at
  st * vec2(.041, .072) + clock * vec2(-.005, -.045), wind .39
  at st * vec2(.332, .59) + clock * vec2(-.19, -.16), caps .43
  at aFine * .502, fleck .40 through mat2(.83, -.56, .56, .83)
    * st * vec2(.63, .84) - clock * vec2(.12, .35). Sum scaled by
  vec2(.78, 1.), then slope *= .036 + tke * .76, then
  surfaceWind, then wake gain 1. + .87 * wake.x + .62 * wake.y,
  then trail.rg + (motor ? .216 : .097) * trail.a *
  (waves.rg - .5). N = normalize(vPlane + vec3(slope.x, 0.,
  slope.y)). vPlane is the hydraulic surface plane, not up.
- Moving slope, movingWater: waves .77, wind .58, swirls .33,
  scaled (.058 + .92 * vHydro.a) * (1. + .78 * wake.x + .58 *
  wake.y). Downstream of the last channel rocks, z >= 158.,
  gust and rock wake reads are spent on terrain depth instead.
  lakeLens = smoothstep(158., 165., vWorld.z) blends the cheap
  offset refraction into full bedRay. Cheap path offset uses
  -.042 * saturate(path) through bedRange. Moving reflection
  projects vWorld + R * 36. through mirrorMatrix, samples
  reflection at bias -.35, sky fallback mix vec3(.136, .219,
  .239) to vec3(.39, .52, .641) by smoothstep(.06, .4, R.y),
  environment capped min(environment * .88, vec3(.87)).
- Bottom point for caustics is the same crossing:
  point = vWorld + ray * path, vertical = path * max(.52,
  -ray.y). Hull shade is evaluated at the sun entry point
  solar.xy, not the eye exit. bottom *= beam. Shelf tint:
  smoothstep(161., 174., z) * (1. - smoothstep(.84, 2.09,
  load.g)) mixes bottom toward vec3(1.08, 1.23, .969).
- Mirror slope is not the refraction slope. waterFace =
  smoothstep(149., 174., z) * smoothstep(.24, .65, load.g).
  mirrorSlope = mix(slope, longSlope, .248 * openWater + .438
    * waterFace). opticalN = normalize(vPlane + vec3(
  mirrorSlope.x, 0., mirrorSlope.y) * (.86 + .228 *
  waterFace)). Fresnel normal mixes sunFace to opticalN by
  .649 * waterFace. Flash tilt only for z < 149., vClip.w < 32.,
  tke > .23, currentSpeed > 1.5.
- Order of composition, still path: scatter, stirredBed,
  aerated, propellerWash recorded, riverMirror, sheetAlongRay,
  mix by filmFresnel, plus crestLightThrough, plus directSun,
  swashLine, contactTint, clearLake early return through
  hullWater, then foam film, contactTint again, waterfall mix
  by vProfile.w, hullWater last with prop wash on top.
  contactShade = .39 * (1. - smoothstep(.01, .14, basePath))
    + .28 * (1. - smoothstep(.0, .24, rimDepth)) + .19 * wake.x,
  contactTint = 1. - contactShade * vec3(.98, .88, .75),
  rimDepth sampled at screen + vec2(0., min(.012, .063 /
  vClip.w)). Shallow darkening water *= 1. - .19 * wake.x
    - .26 * (1. - smoothstep(0., .22, load.g)) in moving path.
- Foam film: film = smoothstep(.314, .738, boiling) *
  smoothstep(.077, .354, wash) * surfaceCover. spume =
  foamLight * face * (.19 + .64 * grains.b + .41 * lace.g
    + .27 * fleck.b + crestLight + .52 * plunge) in still path,
  (.26 + .65 * grains.b + .43 * grains.g + .19 * wind.b
    + crestLight + .52 * fan.z) in moving path. Occlusion
  darkens water before the mix: water *= 1. - (.24 + .135 *
  rolling) * occlusion. Mix weight film * (.75 + .24 *
  grains.r). foamIllumination mixes vec3(.141, .182, .209) to
  vec3(.966, 1.04, 1.02) by light, with mist bounce below
  z < -17. Climate tints: storm mix toward vec3(.68, .749,
  .792) by climate.y, warm toward vec3(1.16, .848, .664) by
  climate.x. climate is vec4(warm, storm, clarity, polar).
- main: discard inside portRadius at the waterline.
  interfaceTag = waterline and back face ? .13 : .43. Alpha is
  a surface class tag for the lens and dive passes, not opacity.
  Fog is custom: waterFog = 1. - exp(-.28 * fogDensity squared
    * vFogDepth squared), because mirror and bed passes already
  include aerial attenuation. Babylon must not double fog.

### 12.3 Optics, optics.js and lake-optics.js

- lake-optics.js: absorption vec3(.298, .058, .044), beamLoss
  .22, diffuseLoss .03, returnFit [.47459, 5.8254, 2.6168,
  29.6214]. lakeExtinction = lakeAbsorption + .22.
  lakeOpticalDepth(path, incoming, drop) = lakeAbsorption *
  (path + incoming) + .22 * path + .03 * drop. Absorption acts
  on both trips, beam scattering only on the viewer trip,
  diffuse loss only on the drop. Only the bed to surface path
  veils the view.
- refractedSun: n = 1.333, y = sqrt(1 - (1 - light.y squared)
  / n squared), returns vec4(light.x / n, y, light.z / n,
  light.y / y). The w cosine ratio lets sloping rocks shade
  with their own normals. bedReturnGLSL runs only for
  geology == 0, vLandPos.z > 187., height < -.04, lakeWeight =
  smoothstep(187., 208., z) * smoothstep(.04, .28, -height),
  tau = -height * bedTurbidity * (absorption + diffuseLoss),
  poly = 1. + tau * (5.8254 + tau * (2.6168 + 29.6214 * tau)),
  color *= poly / (poly - .47459 * lakeWeight * min(color,
  vec3(.81))). This is diffuse upwelling returned by the
  interface, summed over successive reflections, applied on
  the bed material, not in the water shader.
- scatter(load, sun, bedSun, path, drop, bottom, agitation,
  lift, N, V): sediment = smoothstep(.105, .55, load.b),
  h = clamp(load.g + lift * .48, .0, 7.), lake =
  smoothstep(170., 201., vWorld.z), clear = saturate(bedSun)
    * sunWater.w, inlet = smoothstep(149., 175., z) *
  smoothstep(.015, .35, min(h, path)). downPath = mix(h *
  1.27, drop * mix(1.193, sunWater.x, clear), inlet), capped
  at path * 1.95. 1.193 is the mean diffuse dome path, .93359
  the integrated dome transmission, factor = mix(1., .56278 *
  mix(.934, 1. - sunWater.y, clear), inlet). .56278 is
  (n_air / n_water) squared emergence scaling. Outgoing
  Fresnel is already in the environment blend, never twice.
- Extinction: mix(vec3(.91, .65, .747), vec3(.723, .377,
  .344), lake) + vec3(.68, 1.28, 1.62) * sediment - vec3(.032,
  .05, .084) * clearBasin. clearBasin = .83 * lake *
  smoothstep(1.18, 4.14, min(h, path)) * (1. - sediment) *
  smoothstep(.38, 1.13, climate.z). Deep scour pocket flush
  subtracts vec3(.364, .311, .378). settled =
  smoothstep(187., 208., z) * (1. - sediment) blends tau to
  lakeOpticalDepth and veil to 1. - exp(-lakeExtinction *
  path / climate.z). transmission = exp(-mix(extinction * L,
  tau, settled) / climate.z), L = path + downPath. Clarity
  divides optical depth, it is not a color tint.
- Scatter source: green = vec3(.0015, .0098, .0068) +
  vec3(.009, .026, .017) * exp(-.88 * h), mixed to sediment
  source vec3(.116, .075, .03). Sun scaling mix(vec3(.145,
  .231, .297), vec3(1., 1.06, .99), sun) * (.91 + .18 *
  agitation). Basin return and skyReturn vec3(.008, .026,
  .058) plus sun term, aperture .15 + .85 * smoothstep(.065,
  .52, dot(V, N)), escape smoothstep(.105, .78, dot(V, N)).
  Return source * veil + bottom * vec3(1.02, 1.015, .951) *
  transmission * factor.
- surfaceWind SPECTRAL path: macro band period 26.4, short
  band 5.82, capillary mix(1.719, .962, reach), reach =
  smoothstep(135., 174., p.y). LOD floor max(1.055 *
  nearWater, 1.3 * reach * smoothstep(24., 80., vClip.w)) and
  footprint LOD from derivatives. Crossing waves use chop
  mat2(.2079, .9781, -.9781, .2079), bias 2.05 * reach, and
  integrated phase ramps so wavelength changes without phase
  jumps at the lake mouth. Gust patch from atlas at
  vec2(.019, .015), gust .43 + .57 * smoothstep(.32, .724,
  ...). Capillary energy biased to windward shoulder by
  height against level(170) and facing dot(macro, vec2(.46,
  .89)) with headSea sign. amount = (.72 + .38 * reach) *
  (1. - .61 * foamZone) * windForce. longSlope is macro plus
  groupTilt * .14 * (.55 + .45 * exposure), scaled amount *
  (1. - .079 * reach - .042 * nearWater). Ripples .468 * micro
  plus rotated fine (.262 + .194 * reach), ridge boost
  smoothstep(.0114, .0324, dot(ripples, ripples)) * reach.
  Non spectral fallback bands: 7.2, 2.1, capillary .73 scale,
  crossing 3.96, weights .46, .28, .19, .239, vec2(1.22, .99).
  Rain impact rings from rainMap gated climate.y > .001,
  scaled .37 * climate.y * (1. - .81 * foamZone).

### 12.4 Fresnel, sun, and mirror, optics.js lines 201 to 540

- filmFresnel is exact polarized Fresnel, not Schlick:
  v = saturate(dot(V, N)), t = sqrt(.43722 + .56278 * v * v),
  rs = (v - 1.333 * t) / (v + 1.333 * t), rp = (t - 1.333 * v)
  / (t + 1.333 * v), f = .5 * (rs * rs + rp * rp). .43722 is
  1 - 1 / 1.333 squared, .56278 is 1 / 1.333 squared. Return
  f * (.43 + .57 * smoothstep(.0, .13, path)): a zero path
  film reflects at 43 percent strength, full by .13 m path.
- Polarizer, climate.w > .5: project the camera vertical
  analyser into the transverse plane, s2 = saturate(a * a /
  max(1e-6, dot(analyser, analyser) * dot(perpendicular,
  perpendicular))), f = mix(f, mix(rp * rp, rs * rs, s2),
  .94). Six percent of unfiltered signal is preserved.
  directSun applies the matching disk correction with
  1.88 = 2 * .94 and h = hv * sqrt(.776889 + hv * hv),
  z = 1 - hv * hv, disk *= 1 + 1.88 * h * (2 * projected - z)
  / (h * h + z * z). Polarizer is a port feature, not a tint.
- directSun finite disk: s = .00465 rad solar radius,
  closest = normalize(sunDir + toRay * min(1., s *
  inversesqrt(max(.000001, dot(toRay, toRay))))), H from
  closest, not from sunDir. fresnel = .0204 + .9796 *
  pow(1 - hv, 5). Subpixel variance from dFdx(N), dFdy(N):
  variance = mix(.088, .039, lake) * (dot(sx, sx) + dot(sy,
  sy)), lake = smoothstep(148., 173., vWorld.z).
  a = .009 + .014 * rough + .028 * smoothstep(8., 50.,
  vClip.w), aa = a * a + min(.0034, variance).
- Anisotropic GGX, area preserving: ratio = 1 + .208 * lake
    * min(1., windForce) * (1 - rough), tangent vec3(.25708, 0.,
  .96639), 0.26 rad from +z, aligned with short band wind.
  dn = along2 / ratio + (residual - along2) * ratio + nh * nh
    * aa, D = aa / (3.14159265 * dn * dn). mask =
  smoothstep(.001, .09, nl) * smoothstep(.0, .047, nv).
  reflection = min(25., D * fresnel * mix(.238, .183, lake)
  / max(.19, nv)). Cap 25 is part of the look and the HDR
  budget. Shoulder = (.51 + .122 * lake) * pow(nh, 320.) *
  (.124 + .68 * fresnel).
- Low sun arc, spread = 1 - smoothstep(.226, .415, sunDir.y):
  long face = normalize(mix(vPlane + vec3(longSlope.x, 0.,
  longSlope.y), N, .092)), groupRay = reflect(-V, face),
  source = mix(R, groupRay, .74 * lake), altitude = mix(R.y,
  groupRay.y, .77 * lake). side = 2.2606893 * exp(-201.24 *
  tilt * tilt - 15. * across * across) * wing *
  smoothstep(.08, .28, source.y), wing = smoothstep(.028,
  .232, abs(across)). core = exp(-108. * (1 - saturate(
  dot(groupRay, sunDir)))), cluster = .14 + 1.23 * core + 19.
    * side * wing, fringe = 2.8 * side * spread, halo = .072 *
  core * smoothstep(.0, .19, groupRay.y) + .33 * side *
  exp(-71. * offset * offset). Four sky components share one
  logarithm: horizontal vec4(15., 29. + 92. * close, 68. *
  widthFactor, 76. * widthFactor + 119. * close), vertical
  vec4(48., 723. + 2090. * close, 12., 215. + 660. * close),
  close = smoothstep(.143, .34, V.y). Arc broadening uses
  1:2:1 elevations at shift .11455 * roughArc, RMS spread
  .081 at full wind and morning. haze weights vec4(.255,
  3.92, 3.51 * distanceFade, 3.47 * (1. + .14 * horizon))
  times (arcFresnel * 2.15 + .024) * spread. Penumbra: tree
  blocks disk, not arc. clear = vis * vis * mix(1., .58,
  spread). Return warmth * (disk * vSunBeam + haze *
  penumbra) * dist * (1. - .987 * climate.y), dist = 1. -
  .79 * smoothstep(47., 135., sunRange), warmth mixes
  vec3(1., .956, .908) to vec3(1., .489, .173) by climate.x.
- Flashes, second facet population: activity = lake *
  min(1., windForce) * (1. - smoothstep(.06, .41, rough)),
  only V.y in .065 to .676. Facet size 2.51 SPECTRAL, 1.76
  otherwise, coord mat2(.8936473, -.8258702, .6769428,
  .7324977), turn mat2(.73441, -.67871, .67871, .73441),
  textureGrad with pixel derivatives. glitter = mix(1., 2.66
    * smoothstep(-.104, .184, flank), .71 * spread *
  abs(windSide)), flank from facets.rg dot vec2(.46, .89).
  slope = rip * 2.82 * min(windForce, 1.13). facetVariance
  .001125, aa2 = facetVariance * 1.63 + min(.006, area *
  .72), spot = aa2 / (aa2 + max(0., 1. - alignment *
  alignment)), energy = facetVariance * .75 * min(15.1, 105.
    * fresnel). glint = (.686 * fringe + 3.17 * flankLight) *
  exp(-(181. - 99. * flankLight) * (1. - alignment)).
  Energy sharing: reflection *= 1. - (.942 + .04 * close) *
  blend, haze *= 1. - .71 * close * blend, blend = activity
    * spread. Smooth mirror, skylight, foam get no glitter.
- riverMirror range correction: base = vMirror.xy /
  max(.0001, vMirror.w), horizon knee .016 wide,
  upward.y = max(incident.y, .007) + 15.625 * knee * knee.
  trust = (1. - smoothstep(.07, .48, vHydro.a)) * (1. -
  smoothstep(.41, .495, border)), border = max(abs(base.x -
  .5), abs(base.y - .5)). Default distanceToHit 28. With
  trust, depth = textureLod(reflectDepth, base, 0.).r, hit =
  mirrorInverse * vec4(base, depth, 1.), ahead =
  smoothstep(-.06, .68, 1. / max(.001, hit.w) - vMirror.w),
  reach = clamp(length(hit.xyz / max(.0001, hit.w) -
  vWorld), .05, 220.), sky depth step(.99997, depth) gives
  reach 169. folded = smoothstep(.05, .26, vHydro.a) * (1. -
  smoothstep(-.035, .12, incident.y)). distanceToHit = mix(
  28., reach, trust * ahead * (1. - folded)). Probe = vMirror
    + mirrorMatrix * vec4(upward, 0.) * distanceToHit. A
  shoreline centimetres away barely shifts, distant trees
  and sky see full angular deviation. This is the reflection
  quality mechanism. A plain planar UV sample fails the spec.
- Mirror LOD: sm = uv * textureSize(reflection, 0), spread =
  dot(dx, dx) + dot(dy, dy), lod = min(4., .5 * log2(2.65 +
  mix(.32, .178, smoothstep(154., 174., vWorld.z)) *
  spread)). Sky fallback mix vec3(.125, .21, .234) to
  vec3(.37, .526, .705) by smoothstep(.06, .4, upward.y),
  warm vec3(.651, .324, .216) by climate.x, storm
  vec3(.196, .236, .255) by climate.y. environment = mix(
  min(vec3(.84), sampleRGB * (.89 + .107 * basin)), sky,
  smoothstep(.449, .503, rim)), basin = smoothstep(143.,
  174., z). Escape = smoothstep(-.067, .072, incident.y),
  rapid hidden mixes toward .14 * environment + .54 *
  nearWater with Narrows grade .006 + .40909 * run *
  (1. - run), run = saturate((z - 21.) / 66.). Dawn gain:
  dawn = sunWater.z * smoothstep(.025, .65, windForce),
  facing band incidence .14 to .51 in, .82 to .96 out, halo
  elevation .16 to .243 in, .249 to .319 out, gain = 1. +
  dawn * facing * (1.557 * halo - .58 * overhead),
  environment *= mix(1., gain * (.34 + .66 * escape) * (1. -
  .325 * smoothstep(.12, .391, V.y)), basin).
- Vessel ellipsoid, not SIMPLE_SHADOW: z > 154., dot(vHull,
  vHull) < 144., incident.y > .003. scale motor vec3(1.16,
  .48, 1.36), else vec3(2., .72, 1.78), q z motor -.38 else
  -.26. miss2 < 2.31 squared and t > -.56 to sample
  vesselReflection at entry point. coverage = (1. -
  smoothstep(1.05, 2.31, sqrt(miss2))) * smoothstep(-.56,
  .34, t) * smoothstep(.003, .022, incident.y) * (1. -
  smoothstep(.484, .5, edge)). environment = environment *
  (1. - coverage * vessel.a) + vessel.rgb * coverage.
  Babylon boat equivalent is a named substitution, section 13.
- causticsOnBed SPECTRAL: crest = vWorld.y - level(166) -
  vProfile.z, entry = h - crest * smoothstep(160., 169., z)
    * smoothstep(.06, .21, h), solar.z = max(0., entry),
  bedFocus(windMap, xz, 1. / 5.82, solar.z, windForce,
  sunDir, .81 * light, solar.xy). Light enters at a
  different wave than the eye ray. Non spectral fallback:
    1. + (.34 * g.x - .16 * g.y) * windForce * light at xz /
  2.1. bedPixel h: rows = textureSize(sceneDepth, 0).y *
  terrainScale, smoothstep(160., 169., z) * 2. * (vClip.w +
  h) / (rows * projectionMatrix[1][1]).

### 12.5 Stage, passes, and targets, stage.js and targets.js

- reflectedCamera: mirror position y = 2 * height - camera y,
  up and look direction reflected over vec3(0, 1, 0),
  projection copied then widened: elements[0] *= .805,
  elements[5] *= .72, so offscreen shore stays in the mirror
  when a small wave tilts the ray. Texture matrix is the
  .5 bias matrix times projection times matrixWorldInverse,
  built before the oblique clip so projective xy is stable.
  Split view at the meniscus skips clipping entirely, sky and
  bed preserved together until the lens is clear.
- Oblique near plane, Lengyel construction, margin .12:
  plane normal up, or negated below, constant height + margin
  above, -height + margin below, transformed by
  matrixWorldInverse. q = vec4(sign(clip.x) / e[0],
  sign(clip.y) / e[5], -1, (1 + e[10]) / e[14]), scale =
  2 / clip.dot(q), clip scaled, e[2] = clip.x, e[6] = clip.y,
  e[10] = clip.z + 1, e[14] = clip.w. Returns height - margin
  only when not below, scale > 0, and finite, because a steep
  upward look can reverse the retained half space. That clipY
  feeds aquatic.withMirror. reflection.fromTexture is the
  inverse of bias times full clipped projection times inverse
  view, because oblique changes z not xy and hit distances
  must reconstruct from the depth pass projection.
- Renderer: antialias false, alpha false, depth false, only
  the depth free final lens pass draws to the default
  framebuffer. autoClear false, PCFSoftShadowMap, shadow
  autoUpdate false, ACESFilmic exposure 1.03, clear 0xc4daea,
  FogExp2 0xabbfda density .00388. Camera fov 54, near .12,
  far 1400. Mirror camera clones and enables mirrorOnly layer.
- Tier detection: software renderer regex swiftshader,
  llvmpipe, software. compact is max-width 650px, or coarse
  pointer and max-height 650px. constrained is compact, or
  maxTouchPoints > 1, or hardwareConcurrency <= 4, or
  deviceMemory <= 4, or maxTextureSize < 8192, or no
  EXT_color_buffer_float. low is patch quality low or medium,
  query low, or software or constrained without query high.
  iPads count constrained on purpose. Sigma-water students on
  iPads land in this tier, so low tier is a first class look.
- Sun: initial dir vec3(.035, .41, -.94) normalized, color
  0xffefcd intensity 4.4, shadow camera near 8 far 310,
  left right top bottom plus minus 76, mapSize 1024 software
  or low, 4096 query high, else 2048. bias -.00016,
  normalBias .095, shadow intensity .88. Ambient hemisphere
  0xc2d6ed over 0xb8a689 intensity 1.21. Per frame colors:
  sun warm 0xffb372, storm 0xc1cfe2, noon 0xfff0d5, else
  0xffefcd, intensity storm .84, warm 3.84, noon 3.68, else
  4.27. Ambient intensity storm 1.48, warm .92, else 1.19.
  Fog density storm .0090, warm .00486, noon .00336, else
  .00388, times (.25 + .75 * haze). Shadow target recenters
  when camera z moves more than 40: shadowZ = clamp(round(
  z / 45) * 45 - 10, -160, 265), sun at sunDir * 160 plus
  target vec3(0, 2, shadowZ).
- Targets: type HalfFloat with EXT_color_buffer_float else
  UnsignedByte. Reflection initial 768x512, LinearMipmapLinear,
  mipmaps on, DepthTexture UnsignedInt. Vessel initial 2x2,
  resized only when not low. Refraction initial 1280x720,
  depth texture, samples 2 only when not low and query high,
  else 0. On resize refraction is canvas width by canvas
  height plus extra rows, terrainScale = canvas height /
  refraction height. Mirror scale .38 when low or scale <
  .88, else .55. Vessel scale .329 of canvas. MSAA samples
  drop to 0 when low, no high query, scale < .94, or
  underway pursuing. Disposing on sample change only.
- terrainMargin(height, limit, low) = 2 * min(max(0, floor(
  (limit - height) / 2)), round(height / (low ? 32 : 16))).
  Even row count keeps 2x2 derivative quads aligned at odd
  sizes, guard dropped before exceeding device limit.
  drawTerrain with s = terrainScale: e[5] = zoom * s, e[9] =
  shift * s + (s - 1), NDC y maps to s * y + (1 - s), top
  edge fixed, same pixel centres, jitter included, restored
  in finally. Extra rows below picture preserve refracted
  bed crossing below the lower lens edge.
- Copy pass restores terrain as underwater background:
  source uv vec2(x, 1 + (y - 1) * terrainScale), gl_FragDepth
  from depthMap, color rgb with alpha .84, tonemapping and
  colorspace includes, depthFunc AlwaysDepth, frustumCulled
  false. Alpha .84 is the terrain class tag, water .43, split
  back face .13. Lens and dive classify by alpha. Babylon
  equivalent tag channel is required, values preserved.
- blitTerrain fast path: single sampled both, no scissor,
  integer margin >= 0, source width equal, source height =
  frame height + margin, same type format depth type, frame
  bound. blitFramebuffer(0, margin, w, h + margin, 0, 0, w,
  h, COLOR or DEPTH, NEAREST). Handles looked up anew after
  resize or context restore. Transient views invalidate
  DEPTH_ATTACHMENT after geometry. Render targets detach
  dispose listeners on webglcontextlost via WeakMap groups,
  so a resize after restore cannot delete framebuffers from
  the previous context. Babylon port needs the same lifetime
  discipline on context loss, named if Babylon handles it.
- Adaptive resolution: est EMA .065 toward min(ms, 50),
  ignore hidden, ms > 220, ms <= 0, software. pressure
  clamp(pressure + (est > 17.23 ? 1 : -2), 0, 40). No step
  before 36 frames since resize. pressure >= 20 steps scale
  down .105, floor .58. est < 16.78, pressure 0, sinceResize
  > 420 steps up .0525, ceiling 1. Pixel budgets: full
  2073600 adaptive without high, else 3200000, fixed 3200000,
  software 195000, low 680000. hostLimit patch low .75,
  medium 1, else 2. ratio = scale * min(hostLimit,
  devicePixelRatio, sqrt(pixels / (w * h))). Fixed and manual
  query disable adaptive. Identical performance includes
  this governor, or its absence is a named defect.
- Pass scheduling: reflect only when view natural and game
  active, submerged, waterline, or water.mirrorVisible.
  Paused, unmoved, clean, unjittered, same revision returns
  early. fast low tier when game active, motion within
  190 ms, moved clean, or waterline, toggling resize and
  water.setMoving(fast and not submerged and not waterline).
  Terrain refresh period: submerged or waterline 0, low
  surging or drying not nearby .132, nearby software .24
  else .083, natural low 2.6 else .063, other views low .52
  else .075 seconds. Drying threshold rain film or damp
  change > .048. Nearby is low, aquatic.nearLake, natural.
  Mirror period frames: low wet lens unmoved software 6 else
  4, moving software 6 else 2, scale < .93 or underway 2,
  else 1. Projective coordinates keep last mirror camera
  until refresh, amortized update stays stable in a run.
  Vessel pass only not low, game active, game.lake, not
  submerged or waterline, natural, clear color 0 alpha 0,
  game group visible, landscape forest sky hidden. Final
  geometry hides landscape forest sky, blits or copies
  terrain, shows water effects game, renders, lens.process.
  Jitter only advanced, moved, not cut, not paused, natural,
  not submerged or waterline, offsets elements[8] and [9] by
  cameraSamples[frame % length] over canvas size, restored
  after post. Settled view reuses MSAA terrain and mirror at
  exact neutral position.

### 12.6 Underwater, dive.js windowGLSL and lens pass

- outsideWater: exit ray projected by projectionMatrix times
  mat3(viewMatrix) times ray, skyUV .5 + .5 * xy / max(.001,
  w). Only edge < .578 and w > .001 samples scene. Nearby
  silhouettes projected at measured distance, sky keeps world
  direction and original solar disc: range from sceneDepth
  through terrainUV, near = 1 - smoothstep(37., 120., range),
  inverse = near * min(.07, skyPos.w / max(3., range -
  vClip.w)), shift = skyPos + vClip * inverse, trust = 1 -
  smoothstep(.297 + .109 * near, .498, rim). Untrusted part
  falls back to valleyRim(ray, align, smoothstep(.18, .82,
  light)) from snell.js. z < 0 applies sheetAlongRay true.
- underWindow: c = saturate(dot(I, N)), exitRay = refract(I,
  -N, 1.333), ct = sqrt(max(0., 1 - 1.777889 * (1 - c * c)))
  written as 1.333 * 1.333 in source. Polarized Fresnel from
  below: s = (1.333 * c - ct) / max(.001, 1.333 * c + ct),
  p = (c - 1.333 * ct) / max(.001, c + 1.333 * ct), f = mix(
  1., .5 * (s * s + p * p), smoothstep(.001, .103, ct)).
  Total internal reflection is f = 1 past the cone, blended
  over ct .001 to .103, never a hard Snell circle edge.
  outside sampled only when ct > .001.
- Reflected bed probe: R = reflect(I, N), reach = clamp(
  depth, .29, 3.85), hit = mirrorMatrix * vec4(vWorld + R *
  min(9., reach / max(.24, -R.y)), 1.). Mirror depth recovers
  interrupting boulder distance: delta from mirrorInverse,
  along = clamp(dot(delta, R), .05, 15.), miss = length(
  delta - R * along), confidence = valid * (1 - smoothstep(
  .054, .27, miss / (.5 + along))) * step(d, .99997) *
  smoothstep(.011, .085, -delta.y) * step(.00001,
  mirrorHit.w) * step(.01, hit.w), valid = 1 - smoothstep(
  .42, .52, rim). nearTint = confidence * (1 - smoothstep(
  1.2, 7.6, along)). bedColor sampled at LOD mix(1.72, .74,
  nearTint), body vec3(.006, .053, .066), path = mix(min(15.,
  reach / max(-R.y, .108)), along, confidence), tint mix
  vec3(.62, .84, .872) to vec3(.931, .97, .998) by nearTint,
  attenuation exp(-vec3(.38, .171, .143) * path). Shelf soft
  return: shelf = 1 - smoothstep(1.25, 4.85, depth), focus =
  saturate(dot(-R, sunDir)), soft mix vec3(.018, .052, .063)
  to vec3(.133, .136, .058), bedColor += soft * light *
  (.278 + .63 * pow(focus, 9.)) * (1 - nearTint * .65).
  col = mix(outside, bedColor, f).
- Silver: back = saturate(dot(I, -refract(-sunDir, up,
  .7502))), flash = saturate(dot(I, -refract(-sunDir, N,
  .7502))), silver = pow(back, 10.) * (.106 + .77 * pow(1 -
  ct, 2.)) + .33 * pow(flash, 114.). shaft = mix(.42, .85,
  smoothstep(-5., 55., z)) * (1 - .94 * climate.y). col +=
  light * vec3(1.01, .969, .655) * silver * mix(.32, 1.18,
  smoothstep(.45, .81, c)) * shaft. Forward scatter broader
  than disk, edge of total reflection follows shallow beam,
  inside window breaks on facets. Two terms, both required.
- Trapped air film: edgeFilm frothMap at vWorld.xz * .86 +
  trail.xy * .13 + clock * .029. Rapid camera advects with
  phase fract(clock * 1.63 + dot(xz, vec2(.081, .036)) +
  vec2(0., .5)), stepUV vHydro.xy * .46, two samples offset
  vec2(.441, .768). wash = smoothstep(.06, .81, trail.b +
  trail.a * .28 + .41 * (edgeFilm.g - .5)) * smoothstep(.01,
  .19, trail.b). bubbles vec3(.39, .478, .388) * (.184 +
  edgeFilm.b * 1.42). Rapid darkens col by mix(vec3(.93, 1.,
  1.), vec3(.179, .401, .52), f), bubbles times vec3(.784,
  .924, 1.08), churn.r remapped smoothstep(.06, .87, churn.r
    + .32 * churn.g + .46 * (edgeFilm.g - .51)). Pool z < -10
  col times mix(vec3(1.), vec3(.19, .34, .41), f), bubbles
  times vec3(.49, .62, .77). Return mix(col, bubbles, max(
  .67 * churn.r, wash * .96)).
- Dive lens pass is a fullscreen reconstruction, not fog:
  depth texture z, hit = inversePV * vec4(2v - 1, 2z - 1, 1),
  ray normalize(hit.xyz - eye * hit.w), depth = min(36.,
  length(delta) / max(hit.w, .00001)), h = max(0, surface -
  at.y) or rapidLevel. scenery is alpha > .65 and < .96,
  the .84 terrain tag. direct = scenery ? light * mix(.63,
  .91, smoothstep(.11, .78, sunDir.y)) * (1 - smoothstep(
  4.9, 12., depth)) : 0. beam = bedFocus(wind, at.xz,
  windScale, h, force, sunDir, direct, solar). Waterline
  wetRay(raw.a, delta, hit.w, eye, surface) decides medium,
  dry ray returns airView untouched. Hull entryShade mixes
  beam to 1 and base times 1 - vec3(.854, .794, .732) *
  light * shade, scenery only. base *= beam.
- Extinction vec3(.336, .146, .112) + vec3(.215, .411, .603)
    * sediment, times turbidity 1 / clarity. Ambient mix
  vec3(.0014, .017, .028) to vec3(.006, .074, .094) by point
  squared, point .5 + .5 * ray.y, inlet 1 - smoothstep(164.,
  196., eye.z) adds vec3(.005, .013, .002) * (.5 + .7 *
  point) and extinction times mix(1, vec3(.925, 1.03, 1.21),
  inlet). Sediment ambient vec3(.136, .116, .054), ambient
  times .41 + .59 * light.
- Shafts: focus target 256x256 RedFormat UnsignedByte, no
  depth, LinearMipmapLinear, repeat. Gather gain =
  smoothstep(.024, .38, force * dot(b - a, vec2(1., .7))),
  a wind ba, b offset vec2(.145, .126) * windScale. Average
  focused light over projected segment, nonlinear response
  of blurred slope would erase scattered light. Eight
  midpoint samples, travel min(depth, 12.), entry eye.xz +
  start * refraction, refraction sunRay.xz / max(.001,
  sunRay.y), sunRay = -refract(-sunDir, up, .7502). pitch =
  length(travelXZ) * travel * .125 * windScale * 256,
  focusLod = log2(max(1., .25 * pitch)), explicit footprint
  keeps fish and reeds from changing level across depth
  discontinuity. weight exp(-.147 * travel * .0625),
  transmission weight squared, geometric sequence, one exp.
  Wake air per sample: depthMix exp(-max(0, dip) * mix(21.,
  5.8, wash.g)), motor plume energy smoothstep(.022, .375,
  wash.g), q = (dip - mix(.095, .43, energy)) * mix(4.2, 6.,
  energy), plume .43 * wash.g * exp(-q * q), air += (wash.x
    * depthMix + plume) * (.44 + 1.02 * brightness) * ff.
  shaftLight projects whole segment along refracted sun onto
  elliptical hull, scale motor vec2(1.25, .481) else vec2(
  2.92, .714), raised sunDir.xz * (motor .16 else .074) /
  max(.12, sunDir.y), cover from half chord sqrt(max(0, (h +
  .18) * inv)), return 1 - .876 * cover * smoothstep(-.18,
  .43, h), hullPose.x > 1e4 returns 1. Distant shafts merge:
  distant .84 * smoothstep(3., 13., depth) * (1 - .49 *
  forward), shafts mix to 1.51 by .79 * distant, ambient +=
  vec3(.002, .017, .028) * distant * light * (1 - sediment).
  scatter = ambient + light * lit * vec3(.095, .205, .196) *
  (.24 + .76 * forward) * (shafts * .195 + .91 *
  pow(forward, 9.)).
- Veil and settled lake: tau = extinction * (depth + h *
  .593 + 1.35 * distant), beta = mix(extinction, vec3(.208 *
  turbidity), .40 * (1 - sediment)), settled = smoothstep(
  187., 208., eye.z) * (1 - sediment), incoming = h * mix(
  1.193, 1 / sunRay.y, light), tau mixes to lakeOpticalDepth(
  depth, incoming, h) * turbidity, beta to lakeExtinction *
  turbidity. T = exp(-tau), veil = 1 - exp(-beta * depth),
  veil vanishes at contact. body = smoothstep(.938, .997,
  raw.a) * (1 - smoothstep(7., 14., depth)) occludes shaft
  tail. exposure = light * smoothstep(.095, .73, start) *
  (1 - .77 * sediment), skin alpha < .6 times smoothstep(
  .05, .76, ray.y), bounce mix(.26, 1.43, shelf) * (1 - .36
    * smoothstep(2., 11., depth)), times 1 - .90 * skin unless
  pool or rapids. tint mix vec3(1) to vec3(1.34, 1.103, .721)
  by bounce * exposure. Henyey Greenstein g .575: hg =
  .669375 * pow(1.330625 - 1.15 * scatteringCosine, -1.5).
  flux mix vec3(.038, .077, .092) to vec3(.15, .139, .064)
  by bounce, broad = flux * (.288 * hg + .221) * (.235 +
  .185 * shafts) * (1 - .69 * body) + flux * .248 * roof *
  (.64 + .34 * hg) * (1 - .74 * body), roof smoothstep(-.01,
  .64, ray.y). result = base * T * mix(1, tint, .74) +
  scatter * tint * veil * (1 - .39 * body) + broad *
  exposure * (.17 + .83 * lit) * (1 - exp(-min(11., depth) *
  .264)), times 1 + (.473 + .34 * skin) * exposure, then
  suspendedLight, air mix to vec3(.224, .335, .332) by 1 -
  exp(-.276 * air * travel).
- Rapids underwater: deep vec3(.002, .078, .088) * (.31 +
  .69 * light), result mix deep to result * vec3(.56, .74,
  .913) by exp(-vec3(.33, .26, .23) * depth), resolvePlume.
  Pool sheltered 1 - smoothstep(-30., -17., eye.z), result
  times mix(1, vec3(.38, .43, .46), sheltered), resolvePlume.
  Flecks not ECONOMY: fleck scales 3.21 and 6.7, eight cell
  steps, hash fract p * vec3(.1831, .2737, .3119), orb offset
  .08 + .84 * seed, radius (.00058 + .00182 * seed.y) * (1 +
  .27 * t), alpha 1 - smoothstep(.16 * rad, rad, d), weight
  smoothstep(.04, .6, along) * (1 - smoothstep(dist * .95,
  dist, along)) / (1 + .85 * along * along). result +=
  vec3(.368, .467, .342) * dust * (.36 + .91 * forward) *
  (.35 + .65 * light * lit). Low tier defines ECONOMY, flecks
  and solar shoal lookup compiled out, named tier difference.
- Process wiring: light = 1 - .73 * storm - .18 * warm,
  windScale 1 / 5.82 with wind height else 1 / 2.1, surface =
  level(camera z) plus surge stage, shelf clamp((4.6 -
  sample depth) / 3.6, 0, 1) * (.76 + .24 * sand), sediment
  smoothstep(turbidity, .105, .55) in MathUtils order.
  Fleck drift integrated, blend smooth(.08, .38, speed),
  gain .24 / sqrt(.0576 + speed squared), vx .028 * (1 -
  blend) + x * gain * blend, vz .047 likewise, follow 1 -
  exp(-dt * 7), reset dt < 0 or > .3, cap keeps millimetre
  specks legible at game rates. Gather drawn every process,
  plume and swarm lazily created for pool and rapids.

### 12.7 Sky, sun, and caustics

- scatteringTable: observer at lake elevation, kilometres.
  width low 96 else 192, layers low 14 else 24, radius 6360,
  eye radius + 1.9, ceiling radius + 86. h = (i / (width -
  1)) squared, span = sqrt(ceiling squared - eye squared +
  (eye * h) squared) - eye * h. Layer bounds quadratic in
  l / layers. z altitude, air density exp(-z / 8), aerosol
  exp(-(z - 1.9) / 1.35), ozone max(0, 1 - abs(z - 25) / 15)
  / 15, separate high absorption profile. Table stores half
  segment optical depths and segment lengths, column stores
  8 * r, 1.35 * m, ozone column piecewise quadratic peaking
  .5 to 1 between 10 and 40 km.
- Lookup texture width x 2 RGBA HalfFloat linear. Row .25
  air, row .75 aerosol in shader. rayleigh [.005802,
  .013558, .0331], absorption [.012, .031, .0014]. Update
  cached on sun y, warm, storm, haze, azimuth and clock need
  no upload. sun = max(.008, y * (1 - .56 * warm)), aerosol
  .009 + .009 * haze + .027 * storm + .015 * warm, energy
  16.8 * (1 - .23 * storm), per band m scaled 1.08 - .08 *
  band, tau = 6.31 * r + 1.35 * m + o, direct = exp(-tau /
  sqrt(sun * sun + .0013)). toSun uses h = sun + s / radius
    * .45, denominator sqrt(h * h + .0013). Data air energy *
  r * air integral, aerosol energy * m * .92 * particles.
- weatherMap: seed rand(320839), 256x256 lut random - .5.
  Value noise smoothstep interpolation x * x * (3 - 2x),
  cellular jitter .43 - sqrt(nearest), cell offset .5 + .92
    * lut. Warp x and y by .046 * value scale 4 plus .012 *
  value scale 16, distinct phases. Channels: r .44 * broad
  scale 4 + .37 * mid scale 8 + .31 * cell scale 16 + .18 *
  broken scale 32 + .12 * f, g f = .62 * value16 + .44 *
  fine32 + .34 * finer64 + .19 * value128, b .56 * value8 +
  .38 * value16 + .28 * fine + .22 * finer, a .86 * broken
    + .37 * finer + .28 * f. pack clamp 255 * (.5 + x). Size
  low 256 else 512, repeat, LinearMipmapLinear, mipmaps.
  Periodic, gently warped extent, jittered turrets, two
  detail bands erode and draw wind combed ice above.
- Sky fragment: d normalize rd, h max(0, d.y), mu dot with
  lightDir, height sqrt(h) indexes scattering table.
  rayleigh phase .059683 * (1 + mu * mu), mie Henyey
  Greenstein phase(mu, .855 - .107 * storm), phase =
  .07957747 * (1 - g * g) * inversesqrt(t cubed), t = 1 +
  g * g - 2 * g * mu. highSun smoothstep(.62, .80, lightDir.y),
  visibility clamp(haze, 0, 2). diffuse = air * rayleigh *
  mix(vec3(.80, .94, 1.06), vec3(.78, .975, 1.16), warm).
  broad pow(face, 4), arc pow(face, 19), chroma solar /
  max(.035, solar.r), tint mix to chroma .78 by warm.
  afterglow mix vec3(.452, .563, .783) to vec3(1.13, .515,
  .24) by broad, horizon mix vec3(.66, .79, .91) to
  afterglow by warm, to vec3(.355, .435, .495) by storm.
  crown smoothstep(.08, .60, h) * (1 - .54 * warm), sky =
  diffuse * mix(1, vec3(.70, .81, 1.03), crown) + mie *
  aerosol. bounce mix vec3(.024, .044, .088) to warm mix
  vec3(.042, .066, .159) and vec3(.118, .068, .047) by broad,
  scaled warm * (1 - h * h), sky += bounce * (.63 + .92 *
  (1 - h)) * (.80 + .20 * visibility) + tint * (.022 * broad
    + (.107 + .082 * warm) * arc). Overcast mix horizon to
  vec3(.125, .163, .223) by smoothstep(.04, .75, h), sky mix
  to overcast * (1 + .53 * pow(face, 5)) by .96 * storm.
  Horizon blend smoothstep(-.036, .145 + .025 * visibility,
  h). Washed out sky means this table and these terms are
  missing, not a color tweak.
- Cirrus: range 1.97 / (h + sqrt(h * h + .0032)), horizontal
  d.xz * range, wind vec2(.00054, .00008) * clock, eddies
  weather base * 3.51 - wind * .67, cirrus horizontal *
  vec2(.095, .268) + wind * 1.87 + .026 * (eddies.xy - .5),
  cirrus.y += .45 * cirrus.x, veil smoothstep(.515, .82,
  ice.b + .14 * (ice.a - .5)), sky += veil * (.058 + .088 *
  face) * mix(vec3(.96, 1., 1.08), vec3(1.38, .76, .52),
  warm) * smoothstep(.08, .42, h) * (1 - .85 * storm).
  cloudBase from cloud-light.js defines base, extraction of
  that file still owed before sky port, section 13.
- Cloud march LAYERS low 4 else 7: thickness (.017 + .013 *
  highSun + .015 * storm) * (.51 + .49 * smoothstep(.08,
  .34, h)), ray horizontal * thickness, toSun lightDir.xz *
  thickness / max(.31, lightDir.y + .09), base += .013 *
  (eddies.ga - .5), threshold .589 - .194 * storm - .016 *
  warm - .023 * highSun - .080 * (eddies.b - .5) - .056 *
  (eddies.a - .5), extinction (1.49 + 1.26 * storm) /
  (LAYERS * (.24 + .53 * h)). Footprint at least one third
  ray step: max derivative dots, .11 * dot(ray, ray) /
  LAYERS squared, lod .5 * log2(max(1, footprint * size
  squared)). Per layer extent w.r + .077 * (w.g - .5) +
  (.041 + .048 * level) * (w.a - .5) - threshold, eroded
  extent - .045 * level - .143 * level squared, depth
  smoothstep(-.021, .065, eroded), weight trans * (1 -
  exp(-depth * extinction)). Sunward block sample p + toSun
    * (.64 - .51 * level), shadow smoothstep(-.025, .15,
  block.r + .044 * (block.a - .5) - threshold - .188 *
  level), max with .66 * smoothstep(.04, .22, eroded),
  direct .09 + .91 / (1 + 9.1 * shadow squared * (1 - .72 *
  level)), lit += weight * direct * (.67 + .54 * level +
  .45 * (w.a - .5)), trans -= weight. Two reads per layer.
- Cloud composite: coverage 1 - trans, ambient mix vec3(
  .186, .246, .344) to vec3(.105, .141, .249) by warm, times
  1 - .66 * storm, sunbeam solar + mix(vec3(.26, .245, .27),
  .586 * chroma + vec3(.035, .042, .048), warm), cloud =
  coverage * ambient + sunbeam * lit * (1.29 + .60 *
  phase(mu, .68)) * (1 - .68 * storm) + tint * (.54 + .90 *
  trans) * coverage * arc * (1 - .80 * storm). aerial
  smoothstep(.057, .244 + .026 * visibility, h), sky mix to
  sky * trans + cloud. glow (1 - .72 * coverage) * (1 -
  .968 * storm), disk smoothstep(.999967, .999993, mu).
  Morning inversion: morning (1 - smoothstep(.27, .45,
  lightDir.y)) * (1 - .82 * warm) * (1 - storm), dry
  morning * (1 - smoothstep(.82, .972, face)) * min(1,
  visibility), optical visibility * .34 / max(.042, h),
  airlight morning * smoothstep(.145, .60, face) * (1 -
  exp(-optical)), hazeBase 1 - smoothstep(.185, .399, h),
  sky mix to vec3(1.09, 1.2, 1.24) by airlight * hazeBase *
  .86, sky times 1 - dry * (1 - hazeBase) * .43, sky +=
  solar * glow * (.91 * pow(face, 151.) + 23. * disk * (1 -
  storm)). Final mix horizon to sky smoothstep(-.015, .035,
  d.y), tonemapping and colorspace includes.
- Atmosphere mesh sphere radius 1100, 24x16, BackSide,
  depthWrite false, frustumCulled false, renderOrder 90,
  vertex rd = position, gl_Position projection * mat3(view)
    * position, z = w * .999999. Name Sierra atmosphere.
  onBeforeRender updates scattering table. Babylon sky dome
  must reproduce table, weather, march, disk, and horizon,
  or name each missing piece. A gradient dome fails.
- airWaterSun: v clamp sunY, n 1.333, t sqrt(1 - (1 - v
  squared) / n squared), s and p polarized amplitudes,
  morning (1 - smooth(.27, .45, v)) * (1 - .82 * warm) *
  (1 - storm) * clamp(haze, 0, 1), out vec4(1 / t, .5 * (s
  squared + p squared), morning, 1 - storm). sunWater.x is
  1 / cos transmitted, y flat interface Fresnel, z morning,
  w clear of storm. Facets still resolve arc and camera
  Fresnel individually.
- createSunDepth: n min(limit, shadow mapSize), DepthTexture
  UnsignedInt, LessEqualCompare, linear filtering, shadow
  map target Nearest color with depth texture attached.
  Packed color still feeds volumetric and water, depth
  exposed for hardware PCF on leaves and granite.
  filteredSunShadow: p coord / w, z += bias, outside 0 to 1
  returns 1. SINGLE_PCF one tap offset z -.00019. Else
  separable PCFSoft: f fract(p.xy * size + .5), w0 2 - f,
  w1 1 + f, a p.xy + (-f - 1 + 1 / w0) / size, b p.xy + (1 -
  f + f / w1) / size, four taps weighted w0 w1 products over
  9, mix(1, s, intensity). Horizontal weights on taps -1 0
  1 2 are (1 - f, 1, 1, f) / 3 at texel centres. getShadow
  macro discards packed color argument, high tier uses all
  16 fragment samplers and reads depth only. Sampler budget
  is a port constraint in WGSL and GLSL both.
- softenSun: cloud uniforms merged, cloudVertex prepended,
  vSunBeam = cloudLight(transformed) before project_vertex,
  water variant cloudLight(world) before fog_vertex,
  fragment directDiffuse, directSpecular, directLight.color
  times vSunBeam after lights_fragment_end. No cloud and
  water defines vSunBeam 1. Shadow pars replaced by
  filteredSun, single adds SINGLE_PCF define. cloud-light.js
  extraction still owed, section 13.
- bedFocus caustics: receiver space, same two slope fields
  as surface. invCos .7502 * inversesqrt(.43720 + .56280 *
  L.y squared), r L.xz * invCos, flat ray rises eta * L.xz /
  cos t, derivative (1 - eta * L.y / cos t) * (I + r rT),
  focusProjection(n, r) = n + r * dot(n, r). Derivatives px
  pz hx hz scaled invPeriod, dx px + hx * r, dz pz + hz * r,
  areaXZ and footprint determinants, rise px * hz - pz * hx.
  BED_PIXEL support 1.31 * pitch squared, pitch bedPixel(h)
    * invPeriod, side areaXZ * inversesqrt(areaXZ squared +
  support squared), width abs(areaXZ) + support, cosine
  (width + side * (footprint - areaXZ)) * inversesqrt(width
  squared + dot(rise, rise)). Folded eye ray blends to level
  patch over one terrain sample, rise retained. Else cosine
  sign(areaXZ) * footprint * inversesqrt(areaXZ squared +
  dot(rise, rise)).
- Caustic visibility: pixel max dot dx dz, lod max(0, .5 *
  log2(max(.001, n squared * pixel))), visible direct *
  smoothstep(.115, .77, cosine) * smoothstep(.023, .309, h)
    * (1 - smoothstep(1.92, 4.78, h)) * (1 - smoothstep(.4,
  2.86, lod)). still p + r * h, entry still, early return 1
  when visible < .002 or force <= 0. FFT slopes encoded 2.2
  times physical, strength .412 * force, travel strength *
  min(h, 1.63) * (1 - L.y * invCos). Band invPeriod < .3
  vec2(1 / 26.4, .16) else vec2(1 / 7.2, .082). SOLAR_SHOAL
  chart solarShoal(still), lake smoothstep(158., 172., p.y)
    * (1 - step(.3, invPeriod)), primary max(1.055 * lake,
  lod - 1.98), m sampled still + chart.x * windBearing,
  m = (m + dot(m, windBearing) * chart.yz) * chart.w. Else
  m at still * band.x, lod - 1.98 floored 0. slow travel *
  focusProjection(m, r), q still + slow + band.y * m, n0 ba
  at q * invPeriod, shift travel * focusProjection(n0, r),
  fast .545 * shift * inversesqrt(1 + 164 * dot(shift,
  shift)), fixed point correction limited near folds about
  4 cm. entry += (slow + fast) * smoothstep(.002, .035,
  visible), hull shadow follows same physical entry, band.y
  advection does not move ray in space.
- Caustic Jacobian: span .058 + .011 * min(2, h), shoal mix
  to .052 + .126 * travel by lake, e vec2(span * invPeriod,
  0), centred differences x z from ba, power .5 * travel /
  span, a power * focusProjection(x, r), b likewise, N .425
    * strength * (m + n0), a -= r * N.x, b -= r * N.y, trace
  a.x + b.y, J 1 - trace + a.x * b.y - a.y * b.x, flux 1 +
  clamp(dot(N, L.xz) / max(.25, L.y), -.4, .47), strain dot
  a a + dot b b, stretch 2 - 2 * trace + strain. Shoal
  opening sigma .377 + .12 * travel + .052 * lod, v sigma
  squared, opening (1 + v) * inversesqrt(J squared + v *
  (stretch + v + .35 * strain)), lake >= 1 returns mix(1,
  flux * opening, visible) directly. Else scatter .176 +
  .052 * lod, variance scatter squared, fold variance /
  (variance * (stretch + variance + .42) + J squared) -
  variance / (variance * (2.42 + variance) + 1), flat
  response subtracted, peak bounded. diffuse trace *
  inversesqrt(1 + trace squared), local 1 + .515 * diffuse +
  2.22 * fold, shoal mixes local to opening by lake, return
  mix(1, flux * local, visible). Stretched fold dimmer than
  point focus, det(A A T + v I) logic preserved in port.

### 12.8 createWater, mesh, defines, and update loop

- Construction order: stones, surfaceAtlas, makeWind low and
  software aware, breeze turn, shoal only wind.height and
  not low, lakeSwell only with shoal, crossingContact only
  lake and shoal, packets, makeWake, flowMap, pool volume
  only not low, stageProfile, createSilt cloud, froth texture
  froth.webp repeat anisotropy low 1 else 2, skyline from
  forest crowns and landscape ledgeAt, rain, makeFoam
  aeration with volume, coupleReturn. Fine lake grid only
  resolves transverse wavelengths, shoal gate is structural.
  Every factory here is an extraction debt until read:
  surfaceAtlas, makeWind, breeze, buildShoal, lakeSwell,
  crossingContact, makePackets, makeWake, flowMap,
  makePoolVolume, stageProfile, createSilt, createSkyline,
  createRain, makeFoam, coupleReturn, makeStones, makeJets,
  makeCrowns. Section 13 lists them, none silently dropped.
- Uniforms merged: cloud, lake, stones, stage, wavePackets,
  rollerPace, floatPair vec4(0, -1e4, 0, -1e4), portPlane
  Float32Array(3), sheetClock 0, fallLift vec2, frothMap,
  foamHistory null, foamBand vec2(-232, 192), fog and lights
  UniformsLib merged, rapidCamera submerged waterline moving
  false, clock 0, discharge params.flow, mode 0, sunDir,
  sunWater shared object, atlas surface, windMap, windForce
  1, windHeight or null, shoalMap or null, headSea and
  gustClock from breeze, vesselReflection, reflectDepth,
  mirrorInverse fromTexture, wakeSurface null, wakeResolved
  false, wakeMap wakeRegion wakeResidual wakeDrift
  wakeAdvection, deltaGrid vec2(1 / nx, 1 / nz), poolVolume,
  channel, flowTime, wakeMask wakeTexture, climate vec4(0,
  0, 1, 0), motor false, hullPose vec4(1e5, 0, 0, 1),
  fallPlane vec4(center(TOE), .5 * (LIP + TOE), level(TOE),
  DROP), clipPlanes vec2(camera near, far), mirrorMatrix,
  reflection, terrainScale shared, sceneColor, sceneDepth,
  lipToe vec2(LIP, TOE), ends vec2(ZMIN, ZMAX), sillWidth
  width(LIP), skyline profile, rainMap. Shared uniform
  objects, sunWater terrainScale headSea, mutate once.
  Babylon port keeps one shared uniform store per scene.
- Material name Advected river, fog true, lights true,
  DoubleSide. Defines conditional: HISTORY when aeration,
  SIMPLE_SHADOW when low, SPECTRAL when wind.height, SHOAL
  when shoal, PLUNGE when volume, PORT_NORMAL when
  EXT_color_buffer_float, RESERVOIR when sim.reservoir with
  foldPose intakeEye intake lakeDrop uniforms. softenSun
  material, sunDepth, low as single, water true. Low tier
  single PCF tap, high four bilinear comparisons reproduce
  software PCF kernel on same filtered depth as trees.
- Mesh columns low 58 else 144, step low 1.38 else 1.
  append(start, end, spacing, tiles): span columns / tiles,
  detailed reach(start, end, spacing * step, span,
  sheetSpacing * step, shoal, first, columns), refine add
  when start >= 160 and end <= 250, crossing add start >=
  160, segment receiveShadow true, coarse low reach spacing
    * 2.22, 36 columns, sheetSpacing * 1.6, else detailed.
  reaches.add(segment, span, coarse, 36). drainTiles add
  end >= 202 and start <= 240, sheet is end === TOE segment,
  rapidBed is start === 30 geometry. Split only broad finely
  tessellated lake, adjacent tiles evaluate exact same full
  width column at shared edge. No seam vertices diverge.
- Append table, z ranges and spacing: -254 to -65 spacing
  .98, -65 to LIP .46, LIP to TOE sheetSpacing, TOE to 30
  low .37 else .207, 30 to 96 low .217 else .175, 96 to 160
  low .71 else .43, low 160 to 328 spacing 1.64 single tile,
  high 160 to 202 spacing .217 tiles 4, 202 to 250 spacing
  .331 tiles 3, 250 to 328 spacing 1.10. Lake detail budget
  is concentrated 160 to 250, far lake coarse. Babylon Lake
  mesh density follows camera distance zones equivalently,
  vertex count recorded in performance evidence.
- Update loop: reservoir swirl foldPose zeroed, intake
  clock and strength, intakeEye x z depth radius when
  strength > 0. rapidCamera from chute, submerged, waterline
  booleans, skyline update at camera x, level plus surge, z
  when submerged or waterline. clipPlanes x camera near,
  stage update, field upload only natural view, packets
  advance dt flow, breeze turn update returns back, lake
  update time back, floatPair copy game or reset sentinel.
  Natural view only: wind update, pool volume update when
  camera z < 0 and submerged or waterline, aeration update.
  Wake local update always, wakeSurface from pixel count
  natural else 0, wakeResolved when surface differs from map.
  Cloud silt update dt. motor game active and launch,
  hullPose boat x z sin cos rotation y, else x 1e5 sentinel.
  Refine update pose only motor, natural, wake region z > 0.
  Jets visible natural and not submerged or waterline,
  submerged rays see spillways through interface, dry port
  sees air geometry. portPlane copied when present.
- Clock and climate: clock time, windForce params.wind ?? 1,
  lip surge stage LIP, pool stage TOE + 1.5, flow params.flow
  plus surge extra(LIP) / 60, fallLift lip pool, fallPlane z
  level(TOE) + pool, w DROP + lip - pool, top and bottom of
  sheet do not rise in lockstep. discharge flow, sheetClock
  += dt * (.88 + flow * .12), climate set warm storm clarity
  polar 1 or 0, defaults 0 0 1 0. Rain, stones, crowns
  update. Rapid volume lazy create when chute and waterline
  or submerged, with rapidBed columns uniforms vertexShader
  shared defines, else clear. mode natural 0 flow 1 else 2.
  reflectDepth null in survey modes, binding depth sampler
  after resize could allocate immutable storage at old size
  before depth texture attaches to newly sized framebuffer.
- setMoving: moving uniform, reaches update moving surging
  wind force when wind.height else 0, drainTiles apply
  intake strength > 0, sheet visible only mode not 0 and
  drawRange count > 0, surveys draw complete hydraulic
  surface, mode switch at rest leaves camera and draw range.
  mirrorVisible getter any child visible with water material,
  rapids getter chute ? rapid : null. Reach culler applies
  motion mesh choice and jitter guard before stage asks,
  launch refinement shares material, independent visibility.
- CPU surface sampling must match GPU: textureHeight bilinear
  atlas channel b over 255, mask n - 1 wrap, x n * u - .5.
  crestAt swell textureHeight(x * .023 - t * .016, z * .042
    - t * .034), ripple (x * .053 + t * .013, z * .067 - t *
  .087), energy smooth(.17, .65, turbulence) * smooth(.48,
  3.1, speed) * (.43 + .84 * swell), packet fade *
  (impactHeight + energy packets height), head aeration and
  z < 149, low .82 else 1, rollerHead(sample wave + packet,
  energy * fade), return fade * (.038 + .21 * turbulence) *
  (swell + ripple - 1) + packet + head. Lead predicts crest
  travel while hull responds, excludes hydraulic head.
- primaryAt: lakeOrbit shoal and wind height image width
  128, weight z 160 to 250 smooth(160, 165, z) * (1 -
  smooth(247, 250, z)), shoal sample, px x + windX * pair0,
  pz z + windZ * pair0, gain pair1, no weight returns .88 *
  gain * wind.heightAt. Shader shifts vertex .154 * 2.2 *
  strength * gain times gradient, CPU inverts once at
  contact with shoaling chain rule, shift .154 * 2.2 *
  strength * gain * smooth(148, 173, z) * (dx squared + dz
  squared), return .88 * gain * blend original and h minus
  shift. Only primary wave corrected. surfaceAt fade
  shoreGain(dx, half, z), base crestAt plus sinkHeight,
  wind 0 or fade 0 returns base, strength fade * wind * (1 -
  .72 * turbulence), crossing z > 160 with refine blend and
  pitch, wind heightAt primaryAt else gravityHeight * (.68 +
  .57 * textureHeight swell coords), lap swashHeight with
  shoal, return base + (w + cross + lap) * strength. Boat,
  spray, splash sampling uses same waves as shader.
- invalidate: field, volume, wind, clearFoam rapid aeration
  crowns, local update 0 drops lost wake textures keeps boat.
  clearFoam clears rapid aeration crowns. Returned API group,
  mirrorVisible, rapids, volume, update, setMoving,
  invalidate, splash, clearStones, atlas, wind, shoal, lake,
  crossing, headSea, cloud, primaryAt, surfaceAt, crestAt,
  refine, packetUniform, stir, wakeMap region residual,
  hullPose, foldPose, motor, discharge, inspectWake,
  inspectFoam, clearFoam. Babylon Lake exposes equivalents
  or names missing API in section 13.

### 12.9 Imports, atlas, wake mask, reach mesh, shared and vertex GLSL

- Import graph is the extraction map: vortex-mesh outletTiles,
  vortex-shader sink uniforms vertex fragment, vortex-flow
  sinkHeight, wake-detail wakeDetail, lake-swell lakeSwell
  lakeSwellGLSL crossingContact, snell createSkyline,
  port-normal portPack, crowns makeCrowns rollerReliefGLSL
  rollerHead maxRollerShift, pool-volume makePoolVolume,
  flow-map flowGLSL flowMap, flood-front bankGLSL,
  river-level stageProfile rockWakeGLSL, sun softenSun,
  hull-light hullLightGLSL, impact impactGLSL impactHeight,
  runup bankPitch swashGLSL swashHeight, swash shoreGain
  waterColumn, waterline portRadius, silt createSilt
  stirPatch siltGLSL siltSurfaceGLSL, reach-grid
  reachIndices reachStations sheetSpacing, reach-culling
  createReachCuller, breaking breakingGLSL, dive windowGLSL,
  optics opticsGLSL, rollers makePackets rollerGLSL,
  return-light coupleReturn, capillary makeWind, breeze
  breeze gravityHeight gravityGLSL, fetch windExposure,
  shoal buildShoal shoalGLSL windX windZ, foam makeFoam,
  stones makeStones stoneGLSL, rain createRain, wake makeWake
  wakeCoordGLSL, world ZMIN ZMAX LIP TOE DROP width center
  level noise clamp smooth rand rocks. Every module is a
  section 13 debt until its lake-relevant part is extracted.
  No module is dismissed as river-only without reading it.
- surfaceAtlas: one periodic 256 tile supplies two wave
  slopes, intensity, distance to nearest bubble edge, built
  once so all octaves mip cleanly. Seed 0x719cada, LCG
  1664525 plus 1013904223. Value noise tile cells with
  smoothstep interpolation, wrap cells minus 1. Domain warp
  x u + .066 tile 8 + .012 tile 16, y v + .065 tile 8 + .012
  tile 16, offsets 0 16 32 48. Octaves a 4 b 8 c 16 d 32 e 64
  offsets 60 64 72 88 120. height .43b + .33c + .17d + .07e.
  Channel b packed a*.41 + b*.29 + c*.19 + d*.18 + e*.13 -
  .1. Channel a bubble edge: 16 by 16 jittered points,
  sqrt d2 minus sqrt d1, packed times 1.64. Slopes central
  difference wrapped, rg packed .5 minus dx or dz times 3.6.
  DataTexture repeat, LinearMipmapLinear, Linear mag,
  mipmaps true. Babylon generates identical atlas on CPU,
  same seed, same packing, or ships baked bytes with proof.
- wakeTexture(stones = rocks): 256 by 2048 channel-space
  mask, stride (ZMAX - ZMIN) / 2048. Resolve narrow wakes
  below solver cell, bake distance to exposed boulder rims
  and paired downstream shear layers, live solution supplies
  energy and advection, texture alone has no moving water.
  Skip z >= 154, outside width + rx*.86, fall band, buried
  y + ry < level - .23, rx < .18. scale sqrt(1 - clamp((level
    - y)/ry, 0, .88) squared), head clamp((y + ry - level)/1.5),
  rotated projected r hypot(rx cs, rz sn) * scale, l
  hypot(rx sn, rz cs), radius sqrt(rx rz), side 1.55r + 1.28,
  tail 2.4 + 3.1r. Drift smooth(.1, 2.8, d) follows bend,
  shift to normalized u. Rim band swept to .625 m stage
  bound, mesh hides inner edge until rising water reaches
  crown. dip level - y, rim and inner ellipse factors,
  exposed 1 - .90 smooth(0, .34, dip - ry), curl .24
  sin(d*3.1/(r+.38) + z) * drift. Bow crest exposed *
  exp(-(gap*radius/(.17+.132r)) squared), gap radial minus
  clamp(radial, inner, rim), local roof height lets outer
  rim drown first, channel b bow * clamp(roof/1.5). Wake
  lane r*(1 - .27 drift), width .13 + .16r + .031d, strength
  smooth(-.08,.36,d)*(1 - smooth(.12 tail, tail, d))*exp(-
  ((lateral - lane)/width) squared), channel g wake, a wake
    * head. Max composite, never additive. Mipmaps linear.
  Lake shore rocks and posts need equivalent baked mask or
  named absence, foam cannot be noise-only.
- lipRocks near LIP above level inside width. sheetStrength
  attenuation max .78*(1 - smooth(.12,1.04,gap)), return .43
  noise(dx*.81,90) + .16 noise(dx*2.43,34) - attenuation.
- reach(begin,end,dz,columns,sheetStep,shoal,first,total):
  stations reachStations, index reachIndices. Per station
  center width level, drop clamp((head - y)/(head -
  level(TOE))), arc sqrt(drop), curtain smooth(LIP-.07,
  LIP+.39,z)*(1 - smooth(TOE-.15,TOE,z)), slope central
  difference level .08, shift center derivative, taper width
  derivative, shore shoal z 166 to 250 uses bankPitch both
  sides else slope. Per vertex dx waterColumn(first+i,total,
  w,z) nonuniform columns, jet sheetStrength near fall,
  fallZ LIP + (TOE-LIP)*arc + jet*arc*(1 - smooth(.77,1,
  drop)), ballistic curtain, edges spread with channel, main
  jet stays sill width, cliff faces exposed. Position x0+dx,
  y, z + (fallZ-z)*curtain. uv .5+.5dx/w, (z-ZMIN)/(ZMAX-
  ZMIN). profile x dx, y z>135 windExposure else arc, fall
  trajectory interpolant reused in lake, no extra sampler,
  z shoreGain z>=160 else jet, w bank pitch by side.
  sectionData normalized bytes: x windExposure headSea
  variant z>135, y min(255, 255*6/w), z clamp(128 + 38*(shift
    + taper*dx/w)). Attributes position uv sectionData
  normalized profile, index buffer. Babylon Lake mesh bakes
  equivalent per-vertex exposure, shore gain, bank pitch,
  metric; plain grid plus fragment noise is not equivalent.
- Shared GLSL: common, atlas wakeMask windMap, flowGLSL,
  windHeight, headSea gustClock, rollerPace, SHOAL shoalGLSL
  vShoal, fallPlane, climate warm storm clarity polarizer,
  frothMap foamHistory, HISTORY foamBand detailWeight z
  460y-200 smoothstep(12,32,min distance to band), detail
  zero y>=.78, foamHistory uv*(1,460/360), ba weighted,
  fade 1 - smoothstep(.749,.78,y), else zero. wakeCoordGLSL,
  vHull, clock sheetClock windForce, SIMPLE_SHADOW moving
  uniform else const false compiler removes coarse path,
  vHydro, vLoad, vLight vRoll, lipToe ends sillWidth,
  mirrorMatrix, vClip vMirror vProfile, vWorld vPlane,
  vGrid, sinkUniforms. One shared block both stages.
- Vertex sun: shadow pars, sunlightDepth sampler2DShadow,
  solar radius .00465 rad covers 41 cm at 88 m, disk four
  taps axis and perpendicular, lakeSun bias, outside frustum
  lit 1, z>147 SIMPLE wide disk .33/152 mix moving .62 else
  1 weight .2, full outer disk .41/152 axis (.927,.375),
  inner (.308,.680), lit (center+outer+inner)/9, mix by
  shadowIntensity. Distant pine shadows softened at vertex
  rate, same depth attachment as fragment, point sample in
  river. Babylon equivalent: vertex-rate sun visibility
  varying for lake, fragment shadow only where section 12.2
  requires. Full-screen fragment PCF everywhere is a
  performance regression to justify.
- Vertex includes rollerGLSL rollerReliefGLSL impactGLSL,
  riverStage wakeMap, RESERVOIR lakeDrop, rising rapidCamera,
  bankGLSL, profile sectionData attributes, gravityGLSL
  lakeSwellGLSL swashGLSL sinkVertex, deltaGrid.
- Vertex main: hydro flowAt(uv), st position xz, foamZone
  hydro.a, z mix ends by uv.y, fall smoothstep band, fade
  z>=160 profile.z shoreGain else shore smoothstep .87 to
  1.02 times 1-fall. Atlas swell st*(.023,.042) + (-.016,
  -.034)*clock, ripple st*(.053,.067) + (.013,-.087)*clock,
  amp (.038+.21 foamZone)*fade. metric sectionData.y/24 is
  1/(4 half-width), (255*sectionData.z-128)/38 is dx/dz at
  constant u, factor four full width two-sided stencil.
- Rising flood: riverStage at (.5,uv.y), mesh continues 1.05
  m past channel edge, strip z 28.5 to 83.5 smooth bands,
  band .14+4.2 metric.x strip, wing smoothstep f, reach 2.95
  smoothstep(0,.11,stage.x)+5.65 stage.x, side section a or
  b, edge, bankFront, lateral smoothstep(0,.1875,edge),
  bankWeight lateral*smoothstep(.001,.035,stage.x)*strip,
  bankNormal, world.y bank height, wash rough .14
  smoothstep(.025,.88,length), hydro mixed below whitewater
  roller threshold, fade reduced. world.y stage, world.x
  wing reach, metric corrected for stretch and stage slope.
  Variant storm surge uses this mechanism, not y offset.
- Height assembly: world.y += hydro.z*fade + amp*(1-
  bankWeight)*(swell.b+ripple.b-1). SPECTRAL strength fade*
  windForce*(1-.72 foamZone), SHOAL vShoal localShoal,
  phasePoint += windBearing*vShoal.x, strength *= vShoal.w,
  swellHeight windHeight at phasePoint/26.4, world.y +=
  swellHeight*.88*strength. Crossing lakePacket z>160,
  height and crossSlope. Orbit smoothstep(148,173,z), tilt
  windMap rg-.5, SHOAL tilt += vShoal.yz*dot(tilt,
  windBearing), world.xz -= .154*strength*tilt*orbit,
  shallow circular orbit sharpens windward crests softens
  troughs, mesh moves opposite local normal, upstream only
  wind height, fetch inside nonzero taper. Non-spectral
  gravityWaves, ampW (.014,.011,.009)*fade*windForce*(.68+
  .57 swell.b)*(1-.72 foamZone), height dot, dW derivatives.
- Packets: energy fade*smoothstep(.17,.65,foamZone)*
  smoothstep(.48,3.1,length hydro.rg)*(.43+.84 swell.b),
  train(st,swell.b)*energy when energy>.0001, plus
  impactWave*fade, slope packet.xy plus crossSlope. Grade
  profile.w, SHOAL z 166 to 250 grade 0, r abs(2uv.x-1),
  r>.29 margin abs(profile.x)*(1-r)/r, shoreWaves lap
  scaled fade*windForce*(1-.72 foamZone), height and slope.
  vRoll packet.z, world.y += vRoll. HISTORY boil detail(uv),
  crown smoothstep(.025,.171,hydro.z+vRoll+boil.b)*min(1,
  energy), only breaking crown carries raised froth,
  thickness local upstroke never lake swell, lift crown*
  boil.r*detailWeight*(.017+.022 ripple.b+.015 smoothstep(-
  .12,.15,boil.a)), boilHeight (boil.b+lift)*fade. SIMPLE
  live smoothstep(0,.54,energy)*detailWeight, lipFold,
  rise .82 rollerRise+fold.z, shift .81 rollerShift, slope
  fold plus lip*.537 packet, vRoll += .44 rise. Full rise
  rollerRise+fold.z, orbital motion crowds front, only
  pressurised rising crest travels over, slope fold plus
  lip*(.42 packet + .65 along*min(0,dot(along,packet))),
  along normalized hydro.xy. world.y and vRoll += boilHeight.
- Lip lift .25*profile.z*(1-smoothstep(.35,1.5,abs(z-
  lipToe.x))). Fall curtain texture only fall>0, world.z +=
  fall*.32*(atlas(profile.x*.12, profile.y-sheetClock*.66).b
  -.42). Hydraulic slope flowSlope(uv,deltaGrid) scaled
  metric.x and .5/460 over deltaGrid, hydraulic.y -= metric.y
  *hydraulic.x. vPlane normalize(hydraulic.x*fade-slope.x+
  bankNormal.x, 1, grade+hydraulic.y*fade-slope.y+stage.y+
  bankNormal.y). Simulated slopes give smooth crests over
  channel gradient at low geometric resolution. Non-spectral
  vPlane.xz -= dot products dW with (.88,-1.5,.21) and
  (1.87,1.23,3.11). Wake mesh displacement wakeRegion.z>0,
  q wakeCoord, d<.5 broad diverging wake texture r*wakeGain*
  fade, pixel pass samples uncropped gradients full tile.
- Lens guard: high world.y-camera.y+.311, not rapidCamera,
  high>0, camera z 10 to 147, r2<.98 squared, lens 1-
  smoothstep(.31 squared,.98 squared,r2) times z bands,
  t high/(high+.095), world.y -= lens*high*t, centre excess
  tends 9.5 cm leaving 21.6 cm headroom, vPlane.xz *= 1-
  lens*t*(2-t), renormalize, diving areas independent.
  RESERVOIR stage and world.y -= lakeDrop*smoothstep(164,
  191,z), pullSurface(world,vPlane). vWorld world, exposure
  z>135 mix(profile.y,sectionData.x,headSea) else profile.y,
  vProfile bankWeight or profile.x by z sign, exposure,
  stage.x, fall, waterfall varying reused on disjoint flood
  reach full metre margin. vGrid uv, vHull hull-local rel
  dot basis, worldPosition, mvPosition, transformedNormal
  view vPlane, vClip projection, vMirror mirrorMatrix,
  gl_Position vClip, shadowmap vertex, vLight 1, vHydro,
  vLoad metric plus lift*fade HISTORY full, moving loadAt,
  lakeSun when world.z>147 or moving, fog vertex, fog depth
  z>148 mix to .9 radial length smoothstep(148,173,z), solar
  path and thin air layer use radial range.
- Fragment head: packing fog shadow pars, reflection
  vesselReflection reflectDepth sceneColor sceneDepth
  rainMap, wakeSurface wakeDrift, wakeAdvection, floatPair,
  wakeResolved, projectionMatrix mirrorInverse, clipPlanes,
  sunDir, waterline, interfaceTag global, PORT_NORMAL
  portPack, mode int, rockWakeGLSL, breakingGLSL.
- sunVisibility(openWater): SIMPLE non-single manual four
  compare bilinear PCF, fract texel alignment, mix(.12,1,
  bilinear), shadow floor .12 never black. Full deep water
  openWater>=.999 one bilinear comparison sunlightDepth,
  small share direct light needs per-pixel occlusion. Else
  getShadow radius. No shadowmap returns 1. terrainUV y
  scaled terrainScale, thickness max(0, -viewZ(sceneDepth
  lod0) - vClip.w). availableRefraction limit before depth
  sample, endpoint fade can reverse UV gradient doubled
  gravel band, positive gradient all edges, space max(.00001,
  .5+(.5-uv)*sign(offset)), fraction abs(offset)/space, m
  max/.674, return inversesqrt(1+m*m). bedRange bias min(.2,
  2.6*(1-terrainScale)), downward travel uses more new area,
  full headroom three unpadded edges, deepest guard limiting
  displacement at most .8425 distance to bottom.
  bedIntersection inverse view depth linear along screen
  segment, intersect projected refracted ray with chord
  through two bed samples, second sample shorter near edge,
  shallow covering plane may be too near, longer interior
  path, upper limit smooth edge compression same limiting
  fraction. Full body extraction continues next section.

### 12.10 Bed ray, swash line, wavelet, aeration, propeller, moving path

- bedIntersection body: ee edge squared, border max(0,1-ee),
  hi edge*inversesqrt(sqrt(.0625 ee squared + border squared)),
  texture coordinate stays on screen, absorption and focusing
  use physical bent ray distance, t clamp(top/max(.000003,
  gap), .04 edge, 2), return vec2(min(t,hi), t), x screen
  fraction, y physical fraction. bedCorrection signed gap
  1 - t*dw/(w+dw) - w*d, tightest sign-changing interval two
  rightmost samples fallback ray origin, k dw/max(.001,w+dw),
  g 1-t*k-w*d, other last/(w+last)-e*k, bracket g*other<0,
  a bracket abs(other) else first/(w+first), b bracket abs(g)
  else max(0,-g), delta (bracket?e:0)-t, return delta*b/
  max(.000001,a+b)*smoothstep(.002,.035,abs(g)*w).
- bedRay(screen,V,ray,depth): both lenses same colour
  coordinate, water path, unbent terrain depth gap. basePath
  thickness(screen), radial length(camera-vWorld)/max(.01,
  vClip.w), vertical min(depth, max(0,basePath*radial*max(.21,
  V.y))), distanceAlongRay vertical/max(.52,-ray.y), project
  only displacement far lake precision, shift view ray times
  distance, projected vClip + projection shift, toBed screen
  delta, edgeMask bedRange, closestT thickness(screen+toBed*
  edgeMask), valid smoothstep(.009,.12,closestT)*step(.001,
  projected.w), dw projected.w-vClip.w, hit bedIntersection.
  Full tier ledge refine smoothstep(158,165,z)*smoothstep(.07,
  .25,abs(hit.x-edgeMask))*valid*smoothstep(.045,.64,edgeMask),
  two samples different surfaces, predicted depth at uv,
  inverseZ (1-d)/near + d/far, hit += refine*bedCorrection.
  uvBed screen+toBed*valid*hit.x, stepLength hit.y*vClip.w/
  max(.001,vClip.w+(1-hit.y)*dw), section min(distance,
  basePath*radial), confidence valid*smoothstep(.045,.64,
  edgeMask), path mix(section, distance*min(1.77,stepLength),
  confidence), return uvBed path basePath. Babylon bed pass
  implements this solver, linear depth offset is banned.
- swashLine(color,h,light,waves,curls): only z>166, h<.144,
  abs(vGrid.x-.5)>=.36 shore band. crest vWorld.y-level(166)
  baked constant -vProfile.z stage, edge 1-smoothstep(.016,
  .144,h), flecks smoothstep(.49,.8,curls.g+.62(waves.r-.5)+
  .39(curls.b-.5)), spill smoothstep(.003,.056,crest)*
  smoothstep(166,181,z), foam spill*edge*(.057+.71 flecks)*
  smoothstep(.002,.019,h), bubbles vec3(.69,.78,.75)*(.24+
  .83 light)*(.68+.58 waves.b), mix. Shoreline foam tied to
  crest height and depth, never painted ring.
- flowColor survey ramp blue (.024,.065,.166) cyan (.024,
  .418,.355) yellow (1.22,.7,.18) white 2, speed bands 0-2.5,
  2.5-5, 5-6. directionGlyph cell 2.5 m, Jacobians world and
  hydro, determinant guard 1e-9, centerUV inverse mapping,
  flowAt origin rigid arrows across shear and bends, bank
  override vHydro, len .34+.38 smoothstep(0,6,speed), line
  and barb wing (.21,-.27), aa min(.07, max Jacobian column
  *.5), alpha smoothstep speed .12-.32, fade distance 27-55.
  Survey modes only, natural path pays nothing.
- Fragment include order fallsGLSL, opticsGLSL, siltGLSL,
  siltSurfaceGLSL, windowGLSL. Each still owed extraction.
- wavelet(xz): wake patch finer than lake triangle, actual
  height differences to reflection and refraction without
  moving coarse vertices. wakeRegion.z<=0 zero, q wakeCoord,
  outside .498 zero, q+=.5, w wakeSurface, slope w.rg
  resolved gradients, unresolved central difference d
  wakeRegion.z*wakeRegion.w, resolved outer half texel slope
  restored min(1,.5+min(q,1-q)*textureSize), return clamp
  slope*(.48/wakeRegion.w) to plus minus .57, w.ba. Boat wake
  normal detail is fragment-rate, mesh only broad part.
- hullLightGLSL then boatSun 1-.91*boatShade(vHull,sunDir,0).
  foamIllumination mist bounce z<-17, bounce .27 max(fan.w,
  fan.z)+.16(1-smoothstep(-30,-17,z)), light += (1-light)*
  (.84+.38 grain)*bounce*smoothstep(-35,-32,z), mix shadow
  vec3(.141,.182,.209) to lit vec3(.966,1.04,1.02).
- crestLightThrough(N,V,slope,surge,tke,light,fresnel):
  forward scattering thin breaking crest face, static hump
  deep pool must not turn triangle solid green, preserve
  reflected radiance. thin smoothstep(.015,.234,vRoll+surge)*
  smoothstep(.135,.57,tke+.28 length slope)*(.32+.68
  smoothstep(.1,.47,dot(N,sunDir))), through smoothstep(.09,
  .96,dot(-V,sunDir)), return vec3(.026,.212,.158)*thin*
  through*light*(1-fresnel). Translucency gated by roll,
  turbulence, sun alignment, view alignment.
- aerated(water,load,churn,gradG,ray,path,N,lit,breakup,
  pockets): z>=149 returns water, lake excluded. Subsurface
  air and surface film distinct sources lifetimes, scatter
  under interface before sky reflection. depth clamp(path,0,
  .34), air .6 load.r, HISTORY linearize refracted sample
  mean depth 9 cm, dist min(depth,.09/max(.54,-ray.y)),
  offset clamp(dot(gradG,ray.xz)*dist,-.26,.26), air mix to
  max(churn.g+offset,.24 load.r) by detailWeight, reuse G
  taps from film slopes. body clamp(air+.28 dot(breakup-.5,
  (.48,.52,.62)),0,1). Cloud overlap min(churn.g,.79 churn.r+
  .21 air), wet roller pale trail below film gaps, old rafts
  no air and clear lanes keep depth, cloud smoothstep(3,15,z)
  *detailWeight*smoothstep(.282,.593,overlap+.18 clamp
  pockets). thick max(0,body-.315+.156 cloud), tau 48 thick
  squared depth, projected bubble area 1 mm population,
  exponential subpixel path average, alpha (1-smoothstep(129,
  149,z))*tau/(1+tau), SIMPLE HISTORY alpha reduced .16
  detail smear troughs. face clamp(.63+.84 max(0,dot(N,
  sunDir))-.132 dot(gradG,sunDir.xz),.29,1.46), mint mix
  (.012,.046,.044) to (.061,.17,.135) lit, pearl (.106,.161,
  .164) to (.36,.518,.47), bounce mix .82 smoothstep(.544,
  .94,body), face folds pockets clamp plus minus .62 z -9 to
  8, streak cloud*smoothstep(.302,.693,body+.16 pockets),
  plume (.125,.239,.201) to (.399,.718,.574), mix water to
  bounce*face or plume*(.25+.798 face) by alpha.
- propellerWash(inout water,ray,path,silt,waves,swirls,
  trail,lit): scatter submerged jet before glossy surface,
  return sparser floating bubbles over reflection. Early out
  not motor or max(trail.a,trail.b)<=.002. q world xz plus
  wakeDrift rg, plus .097(swirls.gr-.5)+.096 trail.rg.
  column min(path,.24/max(.54,-ray.y)) bed or 24 cm bubble
  layer, centre halfway visible refracted ray, cloud froth
  rotated mat2(.82,.57,-.57,.82)*at*.41-.026 clock+advection
  xy bias .84, film froth q*.87+.038 waves.rg+clock*(-.025,
  .013)+advection zw. aft -vHull.y-2.05, core hull lateral
  and aft smoothsteps with wave and cloud breakup, mass
  cloud.r-.5 clump cloud.b-.5 grain film.b-.5, plume trail.a+
  .077 trail.b, flocs max(0,1+2.44 mass+2.34 clump+1.12
  grain), tau 2.43 plume column (1-.84 core) flocs, light mix
  (.089,.153,.165) to (.298,.391,.366) lit, silt tint 1-
  (.08,.24,.32)*smoothstep(.105,.55,silt), water mix light*
  (1-.38 storm) tau/(1+tau). Fresh film breaking smoothstep
  trail.a .109-.348 and trail.b .034-.157, rafts .39 mass+
  .45(film.r-.5)+.36(cloud.g-.5)+.57 clump+.59 grain, fresh
  smoothstep(-.084,.302,rafts+.058(trail.a-.35)), islands .88
  trail.b+.22 trail.a+.65 mass+.79 clump+.56 grain, aged
  smoothstep(.38,.82,islands)*smoothstep(.026,.235,trail.b+
  .145 trail.a), density (1-.97 core)*max(.298 aged,.434
  fresh*breaking) overlap counted once, bubbles mix (.15,.21,
  .25) to (.79,.87,.864) foamLight, grain clump modulation,
  storm .35. Return bubbles density.
- clearLake(z,speed,flow,foam,wake,contact): outside foam
  history and falls fast current can be perfectly clear, no
  breaking crest wash bounds film models, .0021 film zero,
  darkest hole attenuation at most .00143 percent, keep
  contact craft wind terms. True z>162 and speed<.39 foam<
  .075 flow.a<.20, or vGrid.y>=.78 and flow.b+vRoll+.076
  vPlane.z<=.021 and max(.33 foam,max(.71 wake.x,.52 wake.y))
  +contact*.25 flow.a<=.0021. This is the performance gate:
  clear lake skips entire foam film block. Babylon Lake must
  have equivalent early-out, profiled, not foam math per
  pixel everywhere.
- movingWater(screen,V,waves,swirls,trail,visibility,aFine,
  bFine,kFine,gainFine): slower devices motion interpolated
  hydraulics simplified shadows, retain projected bed lake.
  lit visibility*vSunBeam, load vLoad, lakeLens smoothstep
  (158,165,z), gustUV xz*(.332,.59)+clock*(-.19,-.16), rockUV
  vGrid+(swirls.rg-.5)*(.047,.0038), textureGrad derivatives
  computed before branch, wind default (.5,.5,waves.b,.5),
  z<158 gust atlas grad mixed out 155-158, wake rockWake
  wakeMask grad stage, downstream last rocks spend reads on
  terrain depth, retain advected ripples wind spectrum.
  slope ((waves.rg-.5)*.77+(wind.rg-.5)*.58+(swirls.rg-.5)*
  .33)*(.058+.92 hydro.a)*(1+.78 wake.x+.58 wake.y), plus
  surfaceWind longSlope, trail.rg+(motor .216 else .097)*
  trail.a*(waves.rg-.5). churn detail, bankFilm 1-.88 bank
  weight, shelf lateral momentum no roller entrained air,
  load.r churn.rg scaled. HISTORY film slope fragment quad
  derivatives, turbulent smoothstep(.28,.82,hydro.a), filmRim
  .036 turbulent detailWeight churn.r, filmPos y .67 churn.b+
  filmRim, grad cross derivatives, detailSlope clamp plus
  minus .19 times turbulent, avoids four reads movement.
  N normalize(vPlane+vec3((.78+.22 lakeLens)slope.x,0,
  slope.y)), ray refract(-V,N,.7502), offset slope projected
  view x and view xz, path load.g/sqrt(.43722+.56278 V.y
  squared), toBed -offset*.042 saturate(path), refractedUV
  bedRange limited, lakeLens bedRay mix uv path drop.
  bottom sceneColor terrainUV, boat bottomShade hit along
  mix(-.7502 V.xz,ray.xz,lakeLens)*path, drop<3.4, darken
  .73*(1-.76 storm). Shelf tint smoothstep(161,174,z)*(1-
  smoothstep(.84,2.09,load.g)) multiply (1.08,1.23,.969).
  scatter, stirredBed, pockets dot(waves.rg-swirls.gr,(.94,
  1.4))+.71(waves.b-swirls.b), aerated, propellerWash.
  Reflection R reflect, R.y max .006, project vWorld+R*36
  mirrorMatrix, environment reflection bias -.35, rim mirror
  UV edge, sky mix (.136,.219,.239) to (.39,.52,.641)
  smoothstep(.06,.4,R.y), environment mix min(env*.88,.87)
  to sky smoothstep(.441,.5,rim), larger shifts distant
  horizon soften finest glints. fresnel filmFresnel, mix,
  crestLightThrough, directSun.
- movingWater foam block only not clearLake: fast
  smoothstep(.39,2.04,speed), front spilling plane dot,
  crest smoothstep(.021,.233,hydro.b+vRoll+.076 vPlane.z)*
  (.31+.78 front), fan plungePool, base .33 load.r, fanWash
  .81 fan.z+.34 fan.w, HISTORY fine detailWeight base mix
  max(churn.r*(.726+.088 fan.w),.11 load.r), fanWash .63 fan.z
  +.22 fan.w, churn.r fine. wash max base, fast wake, fanWash,
  crest*(.48+.14 hydro.a)*fast, then .224 load.r+.198 crest
  fast+.166 churn.r, plus .078 abs(churn.a). rolling max
  fan.w, fast smoothstep(.36,.86,hydro.a). warp .051 waves+
  .040 swirls, froth two fine taps size (.396,.350) mix
  kFine gainFine recenter. body .69 swirls.b+.59 waves.b
  centered, weave body+.55 grains.r+.35 grains.g+.27 grains.b
  +.22 wind.b centered, opacity wash+.84 weave, cover 1.
  SIMPLE HISTORY two taps motion, strip fine fast z -9 to 8
  fade 129-149 hydro .105-.395, rim strip smoothstep(.14,.54,
  wash), jet clamp(7.45 churn.b+.81 churn.a), cells .53 body+
  dot(grains.gb-.5,(.86,.77)), gaps smoothstep(.12,.54,-cells
  -.24 weave-.153 jet), opacity strip and rim adjustments,
  cover -= .73 rim gaps. froth smoothstep(.314,.738,opacity)*
  smoothstep(.077,.354,wash)*cover. face .48+.52 saturate
  (dot(N,sunDir)+.39), rolling wind sun modulation clamp.
  crestLight crest*.52 smoothstep(.39,.82,swirls.b+.26
  grains.b) plus rolling*(.18+.61 crest)*smoothstep(.51,.84,
  grains.b+.37(wind.b-.5)), SIMPLE reductions. foamLight
  climate storm and warm tints, spume foamLight*face*(.26+
  .65 grains.b+.43 grains.g+.19 wind.b+crestLight+.52 fan.z).
  occlusion smoothstep(0,.59,wash)*(1-smoothstep(.01,.25,
  grains.r)), water *= 1-(.24+.135 rolling)*occlusion, mix
  spume froth*(.75+.24 grains.r). Final water *= 1-.19 wake.x
  -.26(1-smoothstep(0,.22,load.g)), swashLine, waterfall mix
  vProfile.w, propeller bubbles over.

### 12.11 Hull water, flow gain, shadeRiver main path, fragment main

- hullWater(color,waves,swirls,trail,lit): solver waves
  drifting astern, immediate hull soft contact shadow twin
  breaking ridges. Motor off trail.b>.002 residual wash:
  q xz+.062(swirls.gr-.5)+.13 trail.rg, plus .061 trail.a
  sin cos clock spatial, grain froth rotated .41 advection xy,
  bits froth .87 waves clock advection zw, islands .895
  trail.b+.49(grain.r-.5)+.45(grain.g-.5)+.54(bits.g-.5)+.24
  (bits.b-.5), density smoothstep(.19,.71,islands)*
  smoothstep(.027,.33,trail.b), aerated smoothstep(0,.62,
  trail.b)*(.24+.28 trail.a), color mix vec3(.056,.128,.114),
  bubbles mix (.15,.21,.25) to (.79,.87,.864) lit times
  (.104+.68 bits.b+.34 grain.g) storm, mix density*(.59+.39
  bits.g). Float pair meniscus abs(z-floatPair.y)<3, nearest
  of two centres by x midpoint, d length+.021(waves.r+swirls.b
  -1), plastic narrow dark meniscus color *= 1-.67(1-
  smoothstep(.159,.284,d)), rim 1-smoothstep(.002,.031,abs(d-
  .224)), reflected broken highlights outside edge color +=
  vec3(.51,.58,.49)*rim*lit*smoothstep(.42,.78,swirls.r).
  Hull absent sentinel hullPose.x>1e4 or abs(vHull.x)>2 or
  abs(vHull.y)>3.5 return. Motor curved stations transom
  launch.js, occlusion ends raised stem not ahead bow, u
  clamp(vHull.y/2.05), beam aft .76-.096u squared, fore .76
  pow(1-pow(u,2.1),.79), fore vHull.y-1.987, stern -2.05+
  .154 vHull.x squared-vHull.y, gap max lateral beam, fore,
  stern, shadow 1-smoothstep(-.12,.236,gap), color mix to
  vec3(.105,.148,.164). Drifting q vHull*(1.92,.71),
  occlusion 1-smoothstep(.18,1.51,dot q), tint vec3(.115,.19,
  .24), lengthwise .97-vHull.y, crest distance abs(abs(x)-
  .147-.265 lengthwise+.24(waves.r-.5)+.22(swirls.b-.5)),
  edge 1-smoothstep(.03,.11+.064 max lengthwise), taper
  smoothstep(0,.44)*(1-smoothstep(1.25,4.35)), lace
  smoothstep(.12,.86,waves.b+.5(swirls.b-.5)), mix vec3(.88,
  1.12,1.17) weight wakeRegion .081 else .295 edge taper
  lace. Boat contact is analytic hull geometry, not blob.
- stoneGLSL included before flowGain. flowGain(k,amount):
  two mixed samples variances squared weights, integral k
  squared+(1-k) squared cycle 26/35, preserve average ease
  nearby correlated, return 1+amount*(.861892*inversesqrt(1-
  2k(1-k))-1). sinkFragment included. Advection blending
  without variance compensation loses contrast, banned.
- shadeRiver(screen): mode 2 bed diagnostic mix sceneColor
  vec3(.028,.165,.172) .031 grain morphology palette visible.
  velocity moving or bank vHydro else flowAt(vGrid), z ends
  mix, st world xz, V normalize camera-world, tke velocity.a.
  HISTORY material coordinate advancing lip, st.y mix to z
  .84*(1-smoothstep(120,145,z))*smoothstep(.42,.87,tke),
  horizontal projection stretches bubbles steep face.
- Dual advection: rate 1.65, spanA (.19,.09) spanB (-.071,
  .17), wavePhase dots, offset .112 sin x+.063 sin y, phase
  fract(clock*rate+.365+offset), phaseB phase+.5, k
  smoothstep abs(2phase-1). Two overlapping advections reset
  zero distortion invisible, phase gradient below .036
  cycles/m, one 8-bit offset step moved fast ripple pixels.
  Skin velocity: HISTORY run z -9 to 8 fade 129-149, roller
  run*smoothstep(.22,.69,tke)*smoothstep(1.2,2.39,speed),
  forward velocity.g/(speed+.01), roller *= .945 smoothstep
  (.35,.85,forward), hold 1-roller*max(0,1-rollerPace.x/
  (speed+.01)), mode 0 skin *= hold. Hydraulic jump skin
  rolls back, limit hole speed keep direction, transported
  foam spray maps boat sediment full current. Drift (.186,
  1.786), origin st-drift*clock, hidden reset not same
  eddies, HISTORY origin.y -= run*rollerPace.y, drift.y +=
  run*rollerPace.z, reset close passing trains correct once.
  travel (skin-drift)/rate, a origin-travel*(phase-.5), b
  phaseB, waves atlas a b *(.075,.169), swirls *(.168,.081),
  mix k. Full HISTORY ownA ownB .052 wave rg+.039 swirl gr
  centered per parcel warp. Mode 1 flow arrows streaks
  smoothstep(.60,.79,swirls.b+.34(.42-waves.a)), base
  flowColor*(.93+.16 swirls.b)+streaks*.33, arrow mix 2.1 to
  vec3(.017,.063,.07) speed 2.2-3.9, glyph*(1-fall).
- hiddenSheet fall>.001 exposure .059-.994 discard later.
  contrast .76 smoothstep(.22,.64,tke)*smoothstep(.03,.44,
  dot travel), gain flowGain, waves swirls rgb recenter gain.
  trail wavelet(st), RESERVOIR sprayHere, stoneCount
  stoneSlope. Fine layer quarter turn pFine phase+.25,
  fastest blend coincides undiluted broad sample, aFine bFine
  kFine gainFine. Moving path lit vLight*boatSun, movingWater,
  hidden discard, hullWater lit*vSunBeam. Still path hidden
  discard, load loadAt, openWater smoothstep(149,171,z)*mix
  (.075,1,smoothstep(.23,1.43,load.g)), tight shadows shallow
  rocks hull projection close receiver deep water, softness
  SIMPLE .66 else .89, terrainLight mix sunVisibility
  openWater to vLight softness*openWater, visibility
  terrainLight*boatSun, light visibility*vSunBeam.
- Still slope field: caps atlas aFine*.502+swirls.rg*.075
  mix kFine gainFine, swell atlas st*(.041,.072)+clock*(-.005,
  -.045), wind st*(.332,.59)+clock*(-.19,-.16), rippleUV
  rotated mat2(.83,-.56,.56,.83)*st*(.63,.84)-clock*(.12,.35)
  fleck. slope ((waves.rg-.5)*.61+(swell.rg-.5)*.46+(wind.rg
  -.5)*.39+(caps.rg-.5)*.43+(fleck.rg-.5)*.40)*vec2(.78,1),
  slope *= .036+tke*.76, surfaceWind longSlope. curls
  (swirls.rg-.5)*(.047,.0038)+(waves.rg-.5)*(.028,.0018),
  rockUV vGrid+curls derivatives before branch, wake z<158
  rockWake grad stage, slope *= 1+.87 wake.x+.62 wake.y,
  trail slope motor factor. churn detail, HISTORY stencil
  SIMPLE dx 1/96 dz 1/1840 invSpan 96*vLoad.x,2, full 1/240
  1/3680 invSpan 240*vLoad.x,4, reuse wave stencil foam rim,
  left right back ahead detail rgb, dxB left-right dzB back-
  ahead, full curvature bend 4 churn-neighbors relief clamp
  13 bend.b+1.4 bend.r, hollow froth recedes rising lobes,
  dxB invSpan.x, dzB invSpan.y-vLoad.y*dxB channel metric,
  foamTilt dxB.r dzB.r *.046 detailWeight smoothstep(.26,.77,
  tke), slope += height gradient plus foamTilt, gradG
  negative G gradient. bankFilm load churn. N normalize
  vPlane+slope. Waterline backface or submerged returns
  underWindow(-V,N,trail,light,churn,load.g), PORT_NORMAL
  z<0 or rapidCamera interfaceTag undersideCode mix vPlane N
  .64. Underwater is same material backface, section 12.6.
- Bed and scatter: ray refract .7502, crossing bedRay, point
  world+ray*path, vertical path*max(.52,-ray.y), bottom
  sceneColor uvBed, causticsOnBed point xz vertical bedSun
  solar out, hull blocks sun entry not eye exit, SPECTRAL
  entryShade solar else bottomShade, bedSun reduced, beam
  mix to 1 shade, bottom tint 1-(.854,.794,.732) shade storm
  factor, bottom *= beam, shelf tint, scatter load light
  bedSun path vertical bottom waves.b velocity.b N V,
  stirredBed ray vertical light*(.51+.49 beam) swirl caps
  mix, pockets .71 gainFine*(.435-caps.a)+.84(caps.b-.5)+dot
  (waves.rg-swirls.gr,(.66,1.02)), alpha cell edge mean .435
  pockets distinct sky slopes, aerated, propellerWash.
- Mirror and sun: waterFace smoothstep(149,174,z)*
  smoothstep(.24,.65,load.g), mirrorSlope mix slope longSlope
  .248 openWater+.438 waterFace, flash z<149 clip<32 tke>.23
  speed>1.5, smoothsteps tke speed z distance, tilt caps
  (.73,1), mirrorSlope += tilt*.495 flash*inversesqrt(.009+
  dot tilt), short ripple turns narrow reflections sharper
  than bed shift bound steep faces, sunFace from mirrorSlope.
  opticalN vPlane+mirrorSlope*(.86+.228 waterFace), reflected
  riverMirror(V,opticalN,flash,water), sheetAlongRay reflected
  reflect false, fresnel filmFresnel mix sunFace opticalN
  .649 waterFace path, mix water reflected, crestLightThrough,
  directSun sunFace longSlope visibility tke fresnel. Three
  normals: N bed refraction, opticalN mirror, sunFace glint.
  Collapsing to one normal changes look, banned.
- Contact and clear exit: rimDepth thickness screen plus y
  min(.012,.063/vClip.w), contactShade .39(1-smoothstep(.01,
  .14,basePath))+.28(1-smoothstep(0,.24,rimDepth))+.19 wake.x,
  contactTint 1-contactShade*(.98,.88,.75), swashLine
  vertical, contact 1-smoothstep(.025,.134,basePath),
  clearLake return hullWater mix water*contactTint prop.
  No rip film open lake, keep transom wash ripples stone
  rings shore contact, bypass four whitewater lookups roller
  shading. Performance and look gate together.
- Foam film still path: pool plungePool, PLUNGE HISTORY
  pool.w mix 1 to .43+.39 churn.g detailWeight, core
  prescribed solver carries white streaks recirculating pool.
  plunge pool.z, fast, ejection fast max wake, front spilling,
  crest, ridge fast smoothstep(.30,.81,tke), outlet 1-
  smoothstep(129,149,z). web speck HISTORY (.144,.181)
  (.468,.621) else (.198,.17) (.682,.603), warp .084 waves+
  .062 swirls, lace grain warps, fine detailWeight.
  Full HISTORY rapid parcel correction: burst ridge outlet
  fine, rapid burst smoothstep(-6,3,z), phase rate correction
  change (.112,.063) cos wavePhase, crossing clamp dot skin
  gradients plus minus .42, invRate, slip travel rapid
  crossing invRate, stepUV .064 channel metric, before
  channel textureLod vGrid-stepUV, accel velocity minus mix
  before flowTime times hold/.064, turn current mapped width
  direction, clip rock backtrace, along damp roller accel,
  accel cap 8, turn accel*.5 rapid invRate squared, lag
  phases, fineWarp warp*(.54-.41 rapid), laceA B mix warp own
  rapid plus slip turn lag squared web, grainA B speck.
  Warping both samples blended slope visible moves other
  fades, each warp own parcel.
- lace froth a web+laceA b web+laceB mix k gain, grains
  aFine speck+grainA mix kFine gainFine, patches .63 swirls.b
  +.53 waves.b+.81 lace.r+.37 lace.g+.45 grains.g+.17 grains.b
  centered. base HISTORY mix .33 load.r to max(churn.r*(.726+
  .088 pool.w),.11 load.r) fine, upwelling mix .81 plunge+.34
  pool.w to .63 plunge+.22 pool.w, churn.r fine, else coarse.
  shoulder crest*(.48+.14 tke)*fast, full HISTORY jet clamp
  8 churn.b+.82 churn.a, froth smoothstep(.21,.86,churn.r+.23
  jet), compress clamp(.63 jet+.74(froth-.64),-.83,.76),
  shoulder base burst compress adjustments, standing jump
  location passing parcels coverage residual height rise
  speed fine solver fade hydraulic ends. turbulence max base
  ejection upwelling shoulder, wash max turbulence, .224
  load.r+.198 crest fast+.166 churn.r, plus contact*.25 tke+
  .078 abs churn.a, strands pool.w smoothstep(.17,.69,lace.g+
  .45 churn.r+.49(swirls.b-.5)), narrow streamers impact dark
  pool film return flow, wash max .71 strands+.235 pool.w
  plus .119 strands, boiling wash+.84 patches+.12 strands,
  rolling max pool.w ridge outlet, face .48+.52 saturate dot
  N sun+.39, surfaceCover 1.
- SIMPLE HISTORY film channels: curve churn rb stencil, bend
  clamp 1.14 curve.x+9 curve.y, jet 7.45 churn.b+.81 churn.a,
  strip fast fine run smoothstep(.105,.395,tke), rough clamp
  1.57 churn.r-.36+.31 jet+.13 bend, lift strip smoothstep
  (.14,.54,wash), cells dot waves swirls grains lace weights
  (.51,.32,.66,.61), trough grains lace weights (.69,.63,.78)
  +.56(lace.g-.5)+.18(swirls.r-.5), gaps smoothstep(.12,.54,
  -.73 trough-.41 cells-.176 bend-.153 jet), narrow unbroken
  channels broader film both noise scales curvature live,
  boiling strip lift adjustments, surfaceCover -= .73 lift
  gaps, face lift bend cells trough gaps clamp.
- Full HISTORY film holes: strain swirls waves lace grains
  weights (.46,.64,.45,.47), trough grains lace (.68,.75,.89)
  -.08, rapid transverse band pocket finer grain rim,
  washFront rapid smoothstep(.14,.54,wash), valley
  smoothstep(-.61,.22,-relief+.17 jet), gaps smoothstep(.09,
  .46,-.72 trough-(lace.b-.56)*.29-.37 strain-.26 relief),
  holes smoothstep(-.06,.42,-trough-.24 jet-.31 strain+.146
  rapid valley), thin spots holes collapsing lip, advected
  bands albedo self-shadow fold, moving textures alone fixed
  white cap banned. boiling -= .69 rapid max(0,wash-.52),
  folded crests twice coverage compress excess slits green
  face, surfaceCover -= .69 washFront gaps, face washFront
  relief lace gaps, boiling washFront terms, torn .54 holes
  smoothstep(.23,.618,wash) burst, rise .132 jet+.72(lace.b
  -.5)+.33(grains.b-grains.g)+.255(waves.b-lace.r) rapid
  terms, boiling burst min(1,wash*2) rise-torn, cover -= .35
  torn. Emerging overlap rapid smoothstep(.254,.62,min churn
  g r), front factor, smoothstep strain trough relief jet,
  boiling += .384 emerging, cover += .47 emerging*(1-cover),
  fresh bubbles falling lip open slots grain lace part.
  curl saturate dot foamTilt (.14,.86)*4+.52, cavity
  smoothstep(-.05,.44,-.54 jet-.58(lace.b-.5)-.33 strain+.38
  (.54-curl)), face burst strain trough lace cavity clamp.
- film smoothstep(.314,.738,boiling)*smoothstep(.077,.354,
  wash)*surfaceCover, rake dot(2.4 foamTilt+rolling(caps.rg
  -.5),sunDir.xz), decimetre relief inner crease finer slopes
  bright clumps exposed lip, face clamp rake. crestLight
  crest rolling caps variant, rapid strip reductions water
  darkening. foamLight climate tints, spume foamLight*face*
  (.19+.64 grains.b+.41 lace.g+.27 fleck.b+crestLight+.52
  plunge), occlusion smoothstep(0,.59,wash)*smoothstep(.75,
  .99,1-lace.r), water *= 1-(.24+.135 rolling) occlusion,
  filmColor mix spume film*(.75+.24 grains.r).
- Close foam full HISTORY: porous white cap wetter dimmer
  layer mesh lifted vLoad.z, closeFoam run fine fast
  smoothstep(.06,.27,max(tke,.74 wash))*(1-smoothstep(6,12,
  vClip.w)), derivatives st, gate closeFoam>.01 wash>.077,
  head smoothstep(.12,.83,wash+.14 crest+.08 jet), pile min
  (.054,.006+.67 vLoad.z+head*(.015+.010 front+.006 rolling))
  contact reduced, roof normalize mix vPlane up .2, mu clamp
  dot roof V .33-1, offsetUV parallax speck, pores froth 7x
  advected parcels offset mip footprint geometric mean pixel,
  mip .5 log2 max(1,1360000 footprint), pores gainFine,
  webbing dot (.27,.81,.83), canal grains (.67,.42,.24)+.32
  lace, packing smoothstep(.09,.402,wash)*cover, dry packing
  smoothstep(.426,.806,boiling+.18 canal+.49 webbing), wet
  packing smoothstep(.31,.744,boiling+.22 grains.r+.14 lace.r
  centered), pore smoothstep(.045,.45,-pores.b-.37 pores.r-
  .53 canal-.14(caps.b-.49)), frothAtFoot emerging smoothstep
  canal webbing, wet dry unoccupied area bubbles survive wet
  base thin cap, dry pore cut, wet pore modulation. tau 195
  pile inversesqrt(mu), diffuse slab transmission 1/(1+tau)
  grazing broken finite patch, capT baseT .48 tau wet,
  support foamLight*(.30,.43,.44)*(.54+.34 grains.r+.41
  saturate face) capT rake shade, shade canal webbing pores,
  cap foamLight .21+.51 min(spume,foamLight*1.77) clamp shade
  plus foamLight .53 pores highlight, stack mix 1.24 cap to
  mix support water baseT by capT, filmColor mix closeFoam.
  water filmColor, contactTint, waterfall mix sceneColor
  screen light fall, return hullWater prop over.
- Fragment main: waterline discard camera distance below
  portRadius baked 4 decimals, interfaceTag waterline
  backface .13 else .43, RESERVOIR intakeFilm, colour
  shadeRiver screen from vClip, RESERVOIR foldContact
  shadeIntake, gl_FragColor colour interfaceTag, tonemapping,
  colorspace, fog waterFog 1-exp(-.28 fogDensity squared
  vFogDepth squared), mirror bed passes already aerial
  attenuation, mix fogColor. Alpha is interface tag for port
  normal pass, not transparency. Babylon keeps tag channel
  or proves no consumer needs it.

### 12.12 Optics scatter, surfaceWind, Fresnel, directSun, mirror, caustics

- optics.js imports level, causticGLSL, clearWaterGLSL.
  Bed pass reflected sediment light, attenuate sky to bed
  and shorter return. sunWater vec4 shared: x incoming path
  factor direct, y Fresnel loss, z dawn arc strength, w
  clear weight. Exact producer extraction owed sun.js solar.js.
- scatter(load,sun,bedSun,path,drop,bottom,agitation,lift,N,V):
  sediment smoothstep(.105,.55,load.b), h clamp(load.g+lift
  *.48,0,7), lake smoothstep(170,201,z), river more coloured
  dissolved and suspended separate. Incident flux loses
  reflected part, emergence bed radiance scales (n_air/
  n_water) squared .56278, outgoing Fresnel final blend.
  Lake vertical refracted hit even boulder interrupts column,
  diffuse dome T .93359 mean path 1.193 vertical, bed incoming
  ray direct diffuse split, eye surface illumination scatter
  source. clear saturate(bedSun)*sunWater.w, inlet
  smoothstep(149,175,z)*smoothstep(.015,.35,min(h,path)),
  downPath mix(h*1.27, drop*mix(1.193,sunWater.x,clear),
  inlet), cap path*1.95, L path+downPath, factor mix(1,
  .56278*mix(.934,1-sunWater.y,clear),inlet). clearBasin .83
  lake*smoothstep(1.18,4.14,min(h,path))*(1-sediment)*
  smoothstep(.38,1.13,clarity), sheltered bars warm substrate
  far clear blue-green limit actual return rock interrupts.
  extinction mix river (.91,.65,.747) lake (.723,.377,.344)
  plus sediment (.68,1.28,1.62) minus clearBasin (.032,.05,
  .084). Pocket z -35 to -13 flush smoothstep(.45,1.55,min)
  (1-sediment), extinction minus (.364,.311,.378) flush,
  settling scour approach submerged clear, silt shallows
  channel values. settled smoothstep(187,208,z)*(1-sediment),
  tau lakeOpticalDepth(path,downPath,drop), transmission
  exp(-mix(extinction*L,tau,settled)/clarity), veil 1-
  transmission, settled veil mix 1-exp(-lakeExtinction*path/
  clarity), only bed to surface veils view. green (.0015,
  .0098,.0068)+(.009,.026,.017)exp(-.88h), source mix sediment
  (.116,.075,.03), source *= mix shadow (.145,.231,.297) lit
  (1,1.06,.99) sun *(.91+.18 agitation). openWater
  smoothstep(149,178,z)*smoothstep(.43,1.96,h)*(1-sediment)
  +.74 flush, diffuse skylight basin downward eye terrain
  shadow weak grazing shallow gravel. escape smoothstep(.105,
  .78,dot V N), sunward clamp(.66+1.74 dot(N.xz,sunDir.xz),
  .22,1.21), basin (.0023,.0167,.0144)+(.003,.012,.008)sun
  sunward, focus 1+escape clamp(1.56 dot,-.36,.60), aperture
  .15+.85 smoothstep(.065,.52,dot), skyReturn (.008,.026,.058)
  +(.003,.008,.018)sun sunward, basin*(.28+.82 escape)+
  skyReturn clearBasin aperture warm storm, source += basin
  openWater*(.83+.31 agitation)*focus warm. Return source*
  veil + bottom*(1.02,1.015,.951)*transmission*factor.
  Variant profiles change extinction source clarity only
  through named parameters, structure identical.
- surfaceWind(p,distortion,foamZone,out longSlope): second
  slope glitter facet group same spectrum. Rain impact
  climate.y>.001, rainArea uv fade edge, ring rainMap rg-ba
  *.37 storm*(1-.81 foam). reach smoothstep(135,174,p.y),
  exposure mix(1,vProfile.y,reach). SPECTRAL nearWater reach
  *(1-smoothstep(20,68,vClip.w)), lod max(1.055 nearWater,
  1.3 reach smoothstep(24,80,w)), footprint derivatives dp
  textureSize/26.4 lod .5 log2 max dot, limit short tail long
  band projected footprint filter width. SHOAL macro windMap
  (p+vShoal.x windBearing)/26.4 lod rg-.5, transform macro+
  dot(macro,windBearing)vShoal.yz times vShoal.w, else p/26.4.
  q p+.16 macro+.23 distortion. SIMPLE shortBand windMap
  q/5.82-.5 micro ba metre slopes coarse lake, else ba-.5.
  rotation (.891,.454,-.454,.891), fine windMap rotation*
  (q+.061 micro)/mix(1.719,.962,reach) ba-.5, capillary cm
  beneath observer mip retire footprint. chop (.2079,.9781,
  -.9781,.2079), bent q+.124 micro+.016 fine, transverse
  ripples break long glints flashes under swell. Integrated
  ramp wavelength channel opens no phase stretch origin,
  anchored eye fov resolution: ramp clamp((p.y-135)/39),
  along 19.5 ramp cubed(2-ramp)+max(0,p.y-174), phase bent.x
  reach, along+(bent.y-p.y)reach, channel bent/2.67+(1.7,.86)
  /26.4-1/2.67 phase. Second ramp oblique crests valley,
  s clamp((p.y-160)/14), basin smoothstep, path 7 s cubed
  (2-s)+max(0,p.y-174)+(bent.y-p.y)basin, channel += (.60
  phase.x basin,0)+(1.32,.38)path over 26.4, crossing windMap
  chop*channel bias 2.05 reach -.5, groupTilt micro, micro +=
  (.612+.19 reach) transpose chop crossing.ba.
- Gust streaks air p-gustClock*(.698,2.61), patchWind atlas
  (air+.65 macro)*(.019,.015), gust .43+.57 smoothstep(.32,
  .724,patchWind.b+.41(patchWind.g-.5)), small ripples wind
  streaks large waves sheltered. height world.y-level(170)
  baked-stage, facing (1-2 headSea)dot(macro,(.46,.89)), cap
  smoothstep(-.036,.044,height+.114 facing), capillary
  windward shoulder lee long wave clean reflection.
  shortEnergy (.33+.67 exposure)*(gust+reach*.324)*mix(1,.10+
  .94 cap squared,.79 nearWater), amount (.72+.38 reach)*(1-
  .61 foam)*windForce, macro *= (.385+.148 reach)*(1+.37
  nearWater), crossing azimuth sky, longitudinal filter low
  view small slopes resolve, macro *= mix(1,(.95,1.05),
  nearWater). secondary transpose chop crossing.rg long
  slopes shared reflection bed sun path one wave turns glints,
  response (.5246,.3416), secondary.y += .5544 basin
  secondary.x sheared phase normal half grazing, response mix
  (.6505,.3109) basin. SIMPLE resolved smoothstep(.075,.185,
  view y), response *= 1-.90 basin(1-resolved), grazing pixel
  many crests mask short normal sky streaks solid bars.
  macro += nearWater*(secondary*response*(.855,1.254)-.449
  macro), SIMPLE macro += nearWater basin .80 resolved
  shortBand.rg. longSlope (macro+groupTilt*.14*(.55+.45
  exposure))*amount*(1-.079 reach-.042 nearWater). ripples
  (.468 micro+transpose rotation fine*(.262+.194 reach))*(1-
  .145 reach), most facets smooth cross seas steep ridges
  flash outside sun path, ridges smoothstep(.0114,.0324,dot
  ripples)reach, ripples += ridges ripples*(.13,.31), return
  impact+(macro+shortEnergy ripples)amount.
- Non-spectral surfaceWind: q p+.14 distortion, d windMap
  q/7.2 bias -.34 reach rg-.5, longSlope .46 d*(1-.54 foam)
  windForce, s windMap (q+.082 d)/2.1 ba-.5, fine rotated
  (.71,.702) q*.73+.08 s ba-.5, turn (.391,.92), distant
  reach smoothstep(14,56,w), crossBand turn*(q+.087 fine)/
  3.96, shortWave mix ba rg distant, low incidence capillary
  unresolved crossing metre band same clock one lookup,
  return impact+((.46 d+(.28 s+.19 fine+.239 transpose turn
  shortWave)*(.33+.67 exposure))*(1.22,.99))*(1-.54 foam)
  windForce. Portable tier still multi-band, not one normal.
- filmFresnel(V,N,path): v saturate dot, t sqrt(.43722+
  .56278 v squared), rs (v-1.333t)/(v+1.333t), rp (t-1.333v)/
  (t+1.333v), f .5(rs squared+rp squared) exact polarizations.
  Polarizer climate.w>.5 camera vertical analyser transverse
  plane alignment s basis wide lens facet, preserve 6 percent,
  up viewMatrix column y, analyser up-V dot, perpendicular
  cross V N, s2 saturate ratio, f mix(f,mix(rp squared,rs
  squared,s2),.94). Return f*(.43+.57 smoothstep(0,.13,path))
  thin film path gate. Schlick banned for Lake.
- directSun(V,N,longSlope,vis,rough,arcFresnel): finite solar
  disk rough interface subpixel variance highlights narrow.
  nv nl saturate, R 2nvN-V, ldotr, toRay, s .00465, closest
  sunDir+toRay min(1,s inversesqrt dot), H normalize V+closest,
  nh hv, fresnel .0204+.9796(1-hv)^5 half-vector only.
  derivatives N, lake smoothstep(148,173,z), variance mix
  (.088,.039,lake)(dot sx+dot sy), a .009+.014 rough+.028
  smoothstep(8,50,w), aa a squared+min(.0034,variance).
  Area-preserving anisotropic GGX longer distribution short
  wind .26 rad +z, river foam isotropic, ratio 1+.208 lake
  min(1,windForce)(1-rough), tangent (.25708,0,.96639)
  projected N, along dot tangent H, residual 1-nh squared,
  along2 min residual along squared/dot tangent, dn along2/
  ratio+(residual-along2)ratio+nh squared aa, D aa/(pi dn
  squared), mask smoothstep(.001,.09,nl)*smoothstep(0,.047,
  nv), reflection min(25,D fresnel mix(.238,.183,lake)/max
  (.19,nv)).
- Solar arc haze: spread 1-smoothstep(.226,.415,sunDir.y),
  basin SPECTRAL smoothstep(160,174,z), close smoothstep(.143,
  .34,V.y), uniform branch high sun chute no low sky facet
  derivatives outside. Lake face normalize mix(vPlane+
  longSlope,N,.092), groupRay reflect face, long face redirects
  arc specular points filtered slope no second render, source
  mix R groupRay .74 lake, altitude .77, tilt groupRay.y-
  sunDir.y, across dot groupRay.xz sunDir.zx(1,-1), wing
  smoothstep(.028,.232,abs across), side 2.2606893 exp(-201.24
  tilt squared-15 across squared)wing smoothstep(.08,.28,
  source.y), core exp(-108(1-dot groupRay sun)), cluster .14+
  1.23 core+19 side wing, fringe 2.8 side spread, bank
  smoothstep(.112,.29,V.y)lake spread, halo .072 core
  smoothstep(0,.19,groupRay.y)+.33 side exp(-71 offset
  squared). phi azimuth saturate, horizon lake(1-smoothstep
  (.125,.291,V.y)), elev source.y-.61 sunDir.y, widthFactor
  1-.216 horizon plus SPECTRAL .64 basin, horizontal vec4 15,
  29+92 close, 68 width, 76 width+119 close, vertical 48,
  723+2090 close,12,215+660 close, haloLight exp2(log2 phi*
  horizontal-1.442695 elev squared vertical) four components
  one logarithm broad haze tree silhouette. roughArc lake
  sunWater.z min wind, incidence mix V.y altitude .18 roughArc,
  shift .11455 roughArc, elevations incidence plus minus,
  arc 1-smoothstep(.084,.223+.019 lake), 1:2:1 RMS .081 full
  wind morning, distanceFade mix arc.y average .5*(1+1.24
  lake), haze dot haloLight (.255,3.92,3.51 distanceFade,3.47
  (1+.14 horizon))*(arcFresnel*2.15+.024)spread, bank core
  halo mix.
- Penumbra tree blocks disk not sky: mix(.49+.51 vis,1,.316
  lake)*smoothstep(-.084,.122,altitude), *=1-lake(.45+.215
  close), SPECTRAL basin low ray forest less sky mask diffuse
  arc separate disk *=1-.79 basin(1-smoothstep(.045,.21,
  altitude)). clear vis squared mix(1,.58,spread), shoulder
  (.51+.122 lake)pow(nh,320)(.124+.68 fresnel).
- Flash facet population: activity lake min wind (1-
  smoothstep(.06,.41,rough)), blend activity spread, sunRange
  clip or fog depth, pixel derivatives world xz. Gate
  activity, V.y .065-.676. Turn coord matrices elongation
  channel columns 1.217 .997 rotation, size SPECTRAL 2.51
  else 1.76, facets windMap textureGrad coord xz/size pixel
  gradients -.5, rip transpose turn ba, windSide 1-2 headSea,
  flank windSide dot facets.rg (.46,.89), glitter mix(1,2.66
  smoothstep(-.104,.184,flank),.71 spread abs windSide),
  coarse footprint ripple train wind side sheltered fewer
  neutral wind turn. slope rip*2.82 min(windForce,1.13),
  facet N+slope, alignment dot facet H, area pixel determinant,
  facetVariance .001125, aa2 variance*1.63+min(.006,area*.72),
  broader lobe pixel small waves projected power aliasing,
  spot aa2/(aa2+max(0,1-alignment squared)), exposed (.14+.86
  vis)smoothstep facet sun view, edge 1.53(.081+.919
  smoothstep(.001,.119,residual)), weight V.y bands, cluster
  max spread smoothstep(.307,.51,V.y) near eye ripple sun dark
  support low sun ordinary weight bright groups steep fade,
  energy facetVariance*.75 min(15.1,105 fresnel), flankLight
  spread oblique H V.y sunRange, glint (.686 fringe+3.17
  flankLight)exp(-(181-99 flankLight)(1-alignment)), low sun
  short ripples swell shoulder outside long glint widen
  oblique resolved arm reach. flashes glitter weight activity
  exposed (cluster edge energy/aa2 spot squared+glint).
  Share sunlight populations smooth mirror skylight foam no
  glitter texture: reflection *=1-(.942+.04 close)blend, haze
  *= (1-.71 close blend)(1+lake*.085(1-close)), dist 1-.79
  smoothstep(47,135,sunRange), warmth mix (1,.956,.908) to
  (1,.489,.173) warm, disk flashes*(1-.312 lake spread close)
  +(reflection+shoulder)mask clear, haze *=1+.257(1-close)
  lake spread. Polarizer disk H analyser unfiltered lobe sky
  arc own Fresnel, h hv sqrt(.776889+hv squared), z 1-hv
  squared, projected upCross ratio clamp z, disk *=1+1.88 h
  (2 projected-z)/(h squared+z squared), 6 percent lens.
  Return warmth*(disk vSunBeam+haze penumbra)*dist*(1-.987
  storm).
- riverMirror(V,N,rapid,nearWater): planar reflection range
  previous mirror depth, shoreline cm barely shift distant
  trees sky full angular wave. base vMirror projective,
  incident reflect, upward horizon knee max(0,.016-abs(y-.007)),
  y max(y,.007)+15.625 knee squared round last degree ray
  slope continuous. border base edge, trust turbulence and
  border smoothsteps, distance default 28, trust depth
  reflectDepth lod0, hit mirrorInverse base depth, hit.w
  reciprocal mirror view depth cobble reflected eye facet not
  object, ahead smoothstep(-.06,.68,1/hit.w-vMirror.w), reach
  clamp length hit world .05-220, sky depth step .99997 reach
  169, folded turbulence incident y, distance mix 28 reach
  trust ahead 1-folded. Rapid skip depth inverse. rayStep
  mirrorMatrix upward direction, probe vMirror+rayStep
  distance, uv projective, rim edge, sky mix (.125,.21,.234)
  to (.37,.526,.705) upward y, projected pixel variance mirror
  .4 texel pixel flat .74 mip floor widen folds, sm uv texture
  size derivatives spread, lod min(4,.5 log2(2.65+mix(.32,.178,
  smoothstep(154,174,z))spread)), sample reflection lod, sky
  warm (.651,.324,.216) storm (.196,.236,.255), basin
  smoothstep(143,174,z), environment mix min(.84,sample*(.89+
  .107 basin)) sky rim .449-.503. escape smoothstep(-.067,.072,
  incident.y), rapid grade Narrows run saturate((z-21)/66)
  grade .006+.40909 run(1-run), hidden rapid incident grade,
  environment mix .14 env+.54 nearWater trough underside next
  facet attenuate second reflection not stretch horizon wave
  shadow. incidence sun, facing bands, dawn sunWater.z
  smoothstep wind, elevation mix V.y dot V vPlane .386, halo
  elevation band .16-.319, overhead .221-.329, gain 1+dawn
  facing(1.557 halo-.58 overhead), broad low sky facets mesh
  orientation fine normal silhouettes disk own path,
  environment basin mix gain escape view factor.
- Vessel reflection full tier: z>154 hull radius squared<144
  incident.y>.003, near hull turns reflected image centre,
  dir hull basis, scale motor (1.16,.48,1.36) else (2,.72,
  1.78), q hull depth scale ray dir upward scale, ellipsoid
  closest miss2 t, reject zero coverage projection vessel
  read, miss2<2.31 squared t>-.56, entry t-sqrt(max(0,1-miss2)
  inv), pos mirror rayStep entry, vessel texture lod0,
  coverage miss t incident edge, environment alpha composite
  paddle rail seated figure tangent closest alpha mask.
- Caustics bedPixel rows sceneDepth y terrainScale,
  smoothstep(160,169,z)*2*(vClip.w+h)/(rows projection[1][1]).
  SOLAR_SHOAL chart vShoal delay projected exit wave source
  chart.x += dot(chart.yz,source-xz). causticsOnBed SPECTRAL
  crest level166 stage, entry h-crest lake swash factors,
  solar.z max entry, bedFocus windMap xz 1/5.82 entry windForce
  sunDir .81 light solar.xy, light enters different wave eye
  ray lake level submerged lens depth swash channel. Portable
  solar xz h, g windMap xz/2.1 ba, return 1+(.34g.x-.16g.y)
  windForce light.
- lake-optics measured spectral absorption linear RGB 1-6 m,
  angular split estimate MODEL.md: absorption [.298,.058,.044],
  beamLoss .22 diffuseLoss .03, returnFit [.47459,5.8254,
  2.6168,29.6214]. refractedSun n 1.333 y sqrt(1-(1-light.y
  squared)/n squared), out light.x/n,y,light.z/n,light.y/y
  cosine ratio w sloping rocks normals, collimated direction
  same horizontal area before Fresnel. bedReturnGLSL geology 0
  z>187 height<-.04, lakeWeight smoothstep z depth, tau
  -height bedTurbidity*(absorption+diffuseLoss), poly 1+tau
  (5.8254+tau(2.6168+29.6214 tau)), color *= poly/(poly-
  .47459 lakeWeight min(color,.81)), diffuse upwelling returned
  interface successive reflections. Bed material must include
  this or lake bed too dark. clearWater lakeAbsorption,
  lakeExtinction absorption+.22, lakeOpticalDepth absorption
  (path+incoming)+.22 path+.03 drop, sky loss underwater ray
  downward irradiance viewer veil only.
- caustics.js receiver space same two slope fields surface.
  focusProjection n+r dot(n,r), derivative slope (1-eta L.y/
  cos t)(I+r r transpose), r eta L.xz/cos t. bedFocus swellMap
  p invPeriod h force L direct out entry: invCos .7502
  inversesqrt(.43720+.56280 L.y squared), r L.xz invCos,
  derivatives p h invPeriod, dx px+hx r dz pz+hz r, bed
  orientation steep back slope filament rock face, areaXZ
  footprint rise, BED_PIXEL pitch bedPixel invPeriod support
  1.31 pitch squared side area normalized width cosine folded
  eye ray depth sample level patch retain rise steep face sun,
  else signed cosine. pixel max derivative dots, n texture
  size, lod .5 log2 n squared pixel, visible direct cosine
  .115-.77 depth .023-.309 fade 1.92-4.78 lod .4-2.86, still
  p+r h entry, early visible<.002 force<=0 return 1.
  FFT slopes 2.2 physical strength .412 force, travel strength
  min(h,1.63)(1-L.y invCos), source ray long wave steers short
  band surfaceWind drift fixed point folds 4 cm, band invPeriod
  <.3 (1/26.4,.16) else (1/7.2,.082). SOLAR_SHOAL chart still,
  lake smoothstep(158,172,p.y) spectral, primary max(1.055
  lake,lod-1.98), m windMap still+chart delay /26.4 rg transform
  chart, else still band lod-1.98. slow travel focus m, q still
  +slow+band.y m, n0 q invPeriod ba, shift travel focus n0,
  fast .545 shift inversesqrt(1+164 dot shift), entry slow+fast
  visible smoothstep hull shadow texture advection not spatial,
  q=(q+fast)invPeriod. Centred differences source footprint
  depth damp flicker span .058+.011 min(2,h), SOLAR span mix
  .052+.126 travel lake projected lateral wider deeper lower
  sun, e span invPeriod, x z texture differences ba, power .5
  travel/span, a b power focus x z, interface flux drop tilt
  N .425 strength(m+n0), a-=r N.x b-=r N.y, trace, J 1-trace+
  determinant, flux 1+clamp(dot(N,L.xz)/max(.25,L.y),-.4,.47),
  strain stretch. SOLAR opening sigma .377+.12 travel+.052 lod,
  v sigma squared, opening (1+v)inversesqrt(J squared+v
  (stretch+v+.35 strain)), unresolved normal projected patch
  det A A transpose+vI squared area distorted folds, lake>=1
  return mix(1,flux opening,visible). General scatter .176+
  .052 lod variance, fold variance/(variance(stretch+variance
  +.42)+J squared)-variance/(variance(2.42+variance)+1),
  det A transpose A+variance I stretched fold dimmer point
  subtract flat bound peak axes collapse, diffuse trace
  inversesqrt, local 1+.515 diffuse+2.22 fold, SOLAR mix
  opening lake, return mix(1,flux local,visible). Overload no
  entry. Caustic texture overlay banned.

### 12.13 Lake swell modes, capillary tier gate, breeze reversal, portable gravity

- lake-swell.js: four incommensurate gravity waves across the
  main fetch. Wave numbers radians/metre, amplitudes metres,
  phases radians. Opposite direction has a fresh phase so a
  reversal cannot run time backwards. Imports dispersion from
  spectrum.js and smooth from world.js. Extraction still owed
  for both producers.
- lakeModes exact table, fields x,z,a,f,r with omega set to
  dispersion(hypot(x,z)):
  (.96,-.36,.01904,.35,3.4), (1.15,-.09,.0168,2.48,1.3),
  (.81,.31,.0224,3.11,4.7), (1.27,.55,.01344,5.80,.9).
  Sum of amplitudes .07168 m. Modes point mostly +x with z
  spread -.36 to .55. GLSL constants lakeKX, lakeKZ,
  lakeAmplitude, lakeF, lakeR are vec4 values baked with
  toFixed(6). Lake profile uses this table verbatim. A variant
  may carry its own mode table as named profile data, but the
  structure stays few directional modes plus shoal delay, not
  a single Gerstner wave or a normal-map-only surface.
- phases(time,back,phase,weight): norm 1/hypot(1-back,back),
  weight[0]=(1-back)*norm, weight[1]=back*norm, phase[i]=
  (time*omega[i]) mod 2pi. Normalized weights preserve energy
  through the turn, .707 each at back=.5. Time stays bounded
  on the GPU. Each incident direction sees a different depth
  history. Blend transported heights and slopes during the
  turn. Interpolating accumulated delays instead would slide
  the crests. Banned in the port: reversing a time uniform,
  lerping shoal delay between directions, unnormalized blend.
- lakeSwell(): phase Float32Array(4), weight Float32Array(2),
  uniforms lakePhase and lakeWeight. CPU mirror keeps p
  Float64Array(4), w Float64Array(2), previous and direction
  cache keys starting NaN. Hull samples a future waterline,
  spray can sample the past, so heightAt takes explicit time.
  heightAt(x,z,station,time,back,shift=zero8): station<=160
  returns 0. On time or back change, phases(max(0,time),back).
  h sums w[0]*a*cos(kx*x+kz*z+f-p[i]+shift[i]) plus
  w[1]*a*cos(kx*x+kz*z+r+p[i]+shift[i+4]), skipping zero
  weights. Return h*smooth(160,174,station). Station gates
  independently of z. update(time,back) writes the uniforms
  through phases with no max(0) clamp. Babylon and WGSL keep
  lakePhase vec4 and lakeWeight vec2 with the same wrapping.
- crossingContact(lake,shoal): buoyancy sees a plane inside a
  rendered triangle. Evaluate the four crossing waves at its
  corners including local depth gain. Keep the primary
  spectrum on the original single probe per contact. Analytic
  height alone is banned for hull contact because the hull
  would float or sink against the tessellated mesh.
  tiles list, pair [0,1], shift Float64Array(8), joins Map so
  row spacing meets continuously at a change of spacing, even
  across tiles. add(geometry,columns): position array p,
  stride 3*(columns+1), rows p.length/stride-1, lo p[2], hi
  last z, step (hi-lo)/rows, start.after=end.before=step.
  spacing(p,row,i,stride,u): at a vertex use the mean of its
  two incident cell widths, gap p[i+3]-p[i], prev and next
  gaps with edge fallback to gap, return .5*(gap+(1-u)*prev+
  u*next). Treating each cell as uniform would make the probe
  jump at a shoreline column.
  wave(x,z,time,back): z<=160 returns 0, shoal.sample(x,z,
  pair,back,shift), return pair[1]*lake.heightAt(x,z,z,time,
  back,shift). pair[1] is the local depth gain here. pair[0]
  semantics and shift packing are shoal.js extraction debt,
  with shift[0..3] forward delays and shift[4..7] reverse
  delays as consumed by heightAt.
  heightAt(x,z,time,back,blend=0,cell): cell zeroed first,
  z<=160 returns 0. In the moving patch the fine triangles
  resolve the incident waves, ease back to static tessellation
  at the patch edge. blend>=1 returns wave directly. fine is
  blend*wave when blend>0. Tile search by z range, row from
  uniform lake rows with Float32 rounding correction, t across
  the row, left edge interpolated, x bounds checked, lateral
  spacing near shore found by binary search over actual
  columns. The two triangles share edge b-c, b=a+stride,
  d=c+stride, diagonal interpolated. cell[0]=(1-blend)*row
  interpolated spacing, cell[1]=(1-blend)*dz, dz adjusted by
  join before/after steps at tile ends. Caller use of cell is
  extraction debt. Corner heights hb, hc plus ha or hd through
  wave, barycentric weights on the correct triangle, result
  fine+(1-blend)*triangle height. Fallback outside tiles is
  wave. Returns add and heightAt.
- lakeSwellGLSL, SHOAL tier only: uniforms lakePhase vec4,
  lakeWeight vec2, baked mode constants. lakeHeight(p):
  p.y<=160 returns 0, uv=shoalUV(p), a=lakeKX*p.x+lakeKZ*p.y.
  Forward adds lakeWeight.x*dot(lakeAmplitude,cos(a+lakeF-
  lakePhase+texture2D(shoalMap,uv+(0,.25)))). Reverse adds
  lakeWeight.y*dot(lakeAmplitude,cos(a+lakeR+lakePhase+
  texture2D(shoalMap,uv+(0,.625)))). Texture fetch is vec4,
  one signed angular delay per mode. Return smoothstep(160,
  174,p.y)*h. Zero-weight direction branch skipped.
  incidentLake(uv,a): a+=texture2D(shoalMap,uv), dh=
  -lakeAmplitude*sin(a), return vec3(dot(dh,lakeKX+texture2D(
  shoalMap,uv+(0,.125))), dot(dh,lakeKZ+texture2D(shoalMap,
  uv+(0,.25))), dot(lakeAmplitude,cos(a))). Derivatives of
  the signed angular delays correct the optical slopes.
  Exact atlas rows consumed: forward phase .25, dKx .375,
  dKz .5; reverse phase .625, dKx .75, dKz .875. Rows 0 and
  .125 belong to other shoal data, packing explanation owed
  by shoal.js. Do not repack without updating every consumer.
  lakePacket(p): uv and a as above, packet starts zero,
  forward incidentLake(uv+(0,.25),a+lakeF-lakePhase) weighted,
  reverse incidentLake(uv+(0,.625),a+lakeR+lakePhase)
  weighted. t=clamp((p.y-160)/14,0,1). Product rule for the
  entrance taper: return packet*(t*t*(3-2t))+vec3(0,packet.z*
  (6/14)*t*(1-t),0). Packet is slopeX, slopeStation, height.
  Six vec4 fetches when both directions live, three when one
  weight is zero. CPU heightAt and GPU lakeHeight/lakePacket
  must agree, including taper and delay derivatives.
- capillary.js makeWind(renderer,low,software): no
  setRenderTarget returns {texture:null,update(){}}. With
  EXT_color_buffer_float and (!low or !software) returns
  createSpectrum(renderer,low). Otherwise returns
  createPortableSpectrum(renderer). Only low plus software
  together force portable when float buffers exist. Portable
  still produces the wind slope field, it is a tier, not a
  no-wind fallback. Null texture only when the renderer
  cannot render to targets at all. Babylon gate must map to
  real float render-target capability, not device sniffing.
  Extraction owed: spectrum.js, portable-spectrum.js, and the
  low/software producer. windMap channel layout rg macro
  slopes, ba short slopes is consumed in section 12.12 and
  must be confirmed from the producers.
- breeze.js: two directional spectra continue to oscillate
  while a wave train dies away and its counterpart grows.
  Never reverse world time or move a gust by a multiple of
  the age of the running game. exchange=6 seconds. bound is
  clamp01, ease is x*x*(3-2x), distance(x)=x*(1-x*x*(2-x))
  is the integral of 1-2*ease(x), the signed drift of the
  wind patches.
  breeze(params): target is 0 when params.fromLake===false,
  else 1. to and phase start at target, travel 0, headSea
  {value:to}, gustClock {value:travel}, elapsed 0, turns
  [{start:0,phase,to}]. On launch half a second of spray is
  already airborne, keep the turns needed to locate its
  takeoff including a mid-turn reversal.
  predict(lead,next): if next!==to and params.paused return
  next. Negative lead walks turn history back to the turn
  covering elapsed+lead, returns bound(h.phase+(2*h.to-1)*
  max(0,time-h.start)/exchange). Future lead returns bound(
  phase+sign(next-phase)*lead/exchange).
  at(lead=0): lead 0 with target===to returns headSea.value,
  else ease(predict(lead,target())). Past and future probes
  for spray and hull go through at, not through raw time.
  update(dt): next=target, p=predict(dt,next). Direction
  change records a turn, paused clears history and snaps
  phase to next, same-instant turn replaced, history pruned
  to about the last second. dt>0 advances elapsed, dir=
  sign(p-phase), moved=exchange*abs(p-phase), travel +=
  dir*exchange*(distance(p)-distance(phase))+(dt-moved)*
  (1-2*next). Settled from-lake travel decreases at dt rate,
  settled opposite increases. phase=p, to=next, gustClock=
  travel, headSea=ease(p), return headSea. Consumers already
  extracted: gustClock drifts surfaceWind air coordinates,
  headSea sets windSide=1-2*headSea. Port keeps phase,
  travel integral, and turn history as CPU state feeding
  uniforms. A single reversed clock uniform is banned.
- Portable mesh gravity waves in breeze.js: independent
  phases approaching from the far side keep a reset or a
  stationary pool from turning into a standing node.
  gravity(x,z,t,reverse)=.014*sin(.88x+1.87z-4.49t+2.36 if
  reverse)+.011*sin(-1.5x+1.23z-4.37t+5.19 if reverse)+
  .009*sin(.21x+3.11z-5.53t+1.13 if reverse). Total amplitude
  .034 m. gravityHeight(x,z,t,b): b=0 forward, b=1 gravity
  at -t reverse, else ((1-b)*forward+b*reverse at -t)/
  hypot(1-b,b).
  gravityGLSL, non-SPECTRAL only: gravityWaves(p,t,b,out s,
  out c), k is dot(p,(.88,1.87)), dot(p,(-1.5,1.23)),
  dot(p,(.21,3.11)), wt=t*(4.49,4.37,5.53), w=normalize(
  (1-b,b)), s and c start zero. b<1 adds w.x*sin(k-wt) and
  w.x*cos(k-wt). b>0 adds j=k+wt+(2.36,5.19,1.13), w.y*
  sin(j), w.y*cos(j). Sine and cosine stay separate so the
  caller builds height and slopes from one evaluation.
  Caller amplitudes and slope assembly are extraction debt.
  Portable gravity is the low tier surface, not a variant
  look, and it still blends directions with fresh phases.

### 12.14 Sun beam, solar presets, world mapping

- sun.js imports cloudVertex from cloud-light.js, renderTarget
  from targets.js, THREE, clamp and smooth from world.js.
  Extraction owed for cloud-light and targets.
- airWaterSun(out,sunY,warm=0,storm=0,haze=1): collimated beam
  crosses flat air-water boundary. Transmission angle and both
  polarizations once for whole view. Arc glints and camera
  Fresnel still resolve individual facets. v=clamp(sunY,0,1),
  n=1.333, t=sqrt(1-(1-v*v)/(n*n)) is cosine of transmitted
  angle, s=(v-n*t)/(v+n*t), p=(t-n*v)/(t+n*v), morning=
  (1-smooth(.27,.45,v))*(1-.82*warm)*(1-storm)*clamp(haze,0,1).
  out.set(1/t,.5*(s*s+p*p),morning,1-storm). This is the
  sunWater producer: x incoming path factor, y flat-interface
  Fresnel reflectance, z dawn arc strength, w clear weight.
  Warm cuts arc strength by up to .82, storm kills arc and
  clear weight, haze scales arc only. Lake preset sunY .249
  gives t about .687, x about 1.455, y about .224, z 1 before
  weather, w 1 before storm. Noon sunY .812 gives x about
  1.112, y about .023, z 0. Per-facet Schlick substitution
  for this flat term is banned, and the reverse is banned too.
- createSunDepth(light,limit,renderer): packed colour
  attachment feeds volumetric pass and water shader. Same
  render depth buffer exposed to lit leaves and granite for
  hardware-filtered percentage-closer comparisons. n=min(
  limit,light.shadow.mapSize.x), mapSize setScalar n,
  DepthTexture(n,n,UnsignedIntType), compareFunction
  LessEqualCompare, min and mag LinearFilter, shadow.map=
  renderTarget(renderer,n,n,{Nearest,Nearest,depthTexture}).
  Return {value:depth}. Babylon equivalent is a shadow depth
  texture with comparison sampling. Reading packed colour as
  depth is banned. Sampler budget is binding, see below.
- filteredSun GLSL: includes shadowmap_pars_fragment, active
  only with USE_SHADOWMAP and NUM_DIR_LIGHT_SHADOWS>0.
  uniform highp sampler2DShadow sunlightDepth.
  filteredSunShadow(size,intensity,bias,radius,coord):
  p=coord.xyz/coord.w, p.z+=bias, outside p.xy 0..1 or any
  p component above 1 returns 1. SINGLE_PCF returns mix(1,
  texture(sunlightDepth,p-(0,0,.00019)),intensity). Full path
  f=fract(p.xy*size+.5), w0=2-f, w1=1+f. At texel centers
  PCFSoft kernel is separable, horizontal weights on taps
  (-1,0,1,2) are (1-f,1,1,f)/3. a=p.xy+(-f-1+1/w0)/size,
  b=p.xy+(1-f+f/w1)/size, four hardware-filtered taps weighted
  w0.x*w0.y, w1.x*w0.y, w0.x*w1.y, w1.x*w1.y, sum over 9,
  mix by intensity. radius is signature only. Macro getShadow
  discards packed-colour argument before static use analysis.
  High tier uses all 16 guaranteed fragment samplers and reads
  depth attachment only. Port must count fragment samplers
  across water, bed, reflection, shadow, and cloud before
  adding any texture. WGSL comparison sampler is separate
  from sampled texture budget but still declared explicitly.
- softenSun(shader,texture,single=false,water=false): cloud
  object rides on texture.cloud. Assign cloud uniforms,
  prepend cloudVertex, replace project_vertex with
  vSunBeam=cloudLight(transformed) before projection. Water
  instead replaces fog_vertex with vSunBeam=cloudLight(world)
  because world position exists there. Fragment prepends
  varying vSunBeam, after lights_fragment_end multiplies
  reflectedLight.directDiffuse and directSpecular by vSunBeam,
  and directLight.color when NUM_DIR_LIGHTS>0. No cloud plus
  water defines vSunBeam 1. Then sunlightDepth uniform set and
  shadowmap_pars_fragment replaced by optional SINGLE_PCF plus
  filteredSun. Cloud attenuation hits direct sun only, never
  ambient or sky. directSun disk and haze already consume
  vSunBeam. cloudLight spatial form is extraction debt.
- solar.js: world -Z north, +X east. Two angles position a
  directional light independently of weather palette. rad=
  pi/180, tenths rounds to .1. solarPosition(azimuth,
  elevation): non-finite, azimuth outside 0..360, or elevation
  outside 6..80 returns null. Both rounded to tenths.
  az=(azimuth%360)*rad, el=elevation*rad, r=cos(el),
  direction x=r*sin(az), y=sin(el), z=-r*cos(az). Azimuth 360
  accepted and wraps in direction. parseSolar accepts only
  digits with optional decimal, comma, digits with optional
  decimal. No spaces, signs, or exponent. Then solarPosition
  validates ranges.
- setSunDirection(out,{params,game,nav,study}): preset changes
  only at a cut or weather change. Custom direction stays
  fixed in world space throughout navigation. params.solar
  exact component compare returns false when unchanged, else
  copies direction and returns true. downstream=game.active
  or nav.index 3 or study active. lake=downstream and
  (!game.active or game.lake). cove nav 5 not game, pool nav 0
  not game, bank nav 1 or 4 not game.
  y=params.sunY if present, else study bank .49, noon .812,
  storm .413, warm lake .132 bank .243 other .187, clear lake
  .249 cove .318 bank .579 game .48 pool .456 other .367.
  x=params.sunX if present, else study bank -.277, noon
  downstream -.374 other .396, lake -.351, cove .736, bank
  -.54, game .33, pool .084, other .132. sign is +1
  downstream, -1 otherwise. Unchanged x, y, and z sign returns
  false. Else z=sign*sqrt(1-x*x-y*y), return true. Overrides
  are not range validated. Lake clear sun is x -.351, y .249,
  z about .903, low and toward +z. Warm lake y .132, z about
  .925. Screenshot parity uses these presets, not an arbitrary
  noon sun. Variant profiles may name a different preset, but
  Lake identical means this direction plus warm, storm, haze
  feeding airWaterSun and climate. Params and climate producer
  extraction owed.
- sunAngles(ctx): params.solar returned as-is. Else temporary
  direction through setSunDirection, azimuth tenths of
  (atan2(d.x,-d.z)/rad+360)%360, elevation tenths of
  asin(d.y)/rad. bearingLabel rounds azimuth/45 into N, NE, E,
  SE, S, SW, W, NW and formats azimuth, degree mark, axis.
- world.js: longitudinal coordinate is world z, metres
  downstream. Bed, rendering meshes, and hydrodynamics use
  same mapped channel including lip. ZMIN -200, ZMAX 260,
  FALL -36, DROP 12, LIP -38, TOE -34. clamp(x,lo,hi).
  smooth(a,b,x) clamps (x-a)/(b-a) then t*t*(3-2t). Argument
  order differs from GLSL smoothstep, port must not swap.
  rand(seed) deterministic integer hash: s=seed|0, each call
  s=s+0x6D2B79F5|0, v=imul(s^(s>>>15),1|s), v^=v+imul(
  v^(v>>>7),61|v), return ((v^(v>>>14))>>>0)/4294967296.
  rng=rand(35881), values Float32Array 65536 of rng()*2-1.
  noise(x,z): floor cell, fractional parts smoothstepped,
  lattice indices masked 255 with row shifted 8, bilinear
  blend. Period 256, range -1..1, deterministic. Math.random
  substitution anywhere in scene generation is banned.
- center(z)=5.4*sin((z+4)*.069)+2.2*sin(z*.108+.2)+
  (1-smooth(-152,-40,z)+smooth(66,124,z))*17*sin(z*.042).
  width(z): base w=11.6+1.45*sin(z*.103-1.78)+1.21*cos(z*.17)
  +1.08*noise(7,z*.156)+.53*noise(42,z*.33), neck=
  (1-smooth(-51,LIP,z))+smooth(LIP,TOE+.7,z), return 7.6+
  (w-7.6)*neck+3.4*bell((z+22)/11)-1.6*rapids(z)+
  67*smooth(158,231,z), bell(t)=exp(-t*t). Lake half-width
  grows by 67 m across z 158..231, about 19.5 m at z 174,
  54 m at z 201, 78.6 m at z 231 before noise terms. Full
  lake width about 157 m at the far basin. Station thresholds
  in every shader are tied to this mapping.
- rapids(z)=smooth(18,40,z)*(1-smooth(72,93,z))+.62*
  smooth(-149,-122,z)*(1-smooth(-92,-65,z))+.48*bell((z-116)/8).
  level(z): q=clamp(z-148,0,18), return -.006*(min(z,166)-
  q*q/36)+12*(1-smooth(LIP,TOE,z))-4.5*smooth(21,87,z)+
  2.5*(1-smooth(-150,-74,z))-.74*smooth(106,125,z). Channel
  gradient fades over last 18 m of delta. Lake level is about
  -6.176 at z 160 and -6.182 from z 166 onward, effectively
  flat. Caustics baked level(166) matches. Upstream of falls
  level carries +12 drop term, downstream pool near 0 before
  later falls in profile.
- moraine(x,z): submerged glacial till ridge crosses old
  valley floor, two lobes carry sand and loose granite, groove
  between stays deeper. Relief belongs to lake bed including
  wave and flow solvers. Zero outside z 207..256, x -41..32.
  l=x+5, bend=z-232.6+.24*l+.006*l*l, roll=noise(x*.088+31,
  z*.113+78), a=bend+.87*roll. main=1-smooth(.21,1,
  ((l+1.7)*.034)^2+(a*.075)^2+.115*roll). spur=1-smooth(.20,1,
  ((l-11.5)*.064)^2+((a-7.75)*.132)^2+.061*roll). channel=
  .34*bell((l-5-.43*a)*.28)*smooth(-2,6,a). Return
  (1-channel)*max(main,.99*spur).
- inlet(x,z,bank,cut,n,d): gravel mouth laid in two tapering
  bars, asymmetric scalloped drop-offs into deeper former
  channel. Same relief for hydraulics, substrate painting,
  boat sampling. bank here is edge, negative inside, so -bank
  is distance inside shore. curl=noise(.121*x,.084*z)*1.62+
  .31*n+.14*d, along=z-167, axis=8.3+2.28*sin(.178*along)-
  .063*along+curl, b=x-axis. right shoulder 3.26+.025*along+
  1.6*sin(.311*along-.6), left 5.71+.11*along+2.22*sin(
  .211*along+1.83). s fades in z 158..166 right or 162..171
  left, out by z 182..202+.48*b right or 185..201-.28*b left.
  gravel=smooth(shoulder-1.3,shoulder+3.97,abs(b)). shelf=
  max(.19,.39+smooth(3,18,-bank)*.275+.128*n+.069*d+.058*curl).
  bars=max(gravel*s,.72*(1-smooth(1,10+1.6*curl,-bank))).
  lobe=bell((z-199+.25*x)*.104)*bell((x-19)*.12). bowl=
  1.22*bell((b+1)*.16)*bell((z-179)*.071). basin=1.54*
  smooth(183,221,z)*(1-smooth(238,274,z)). floor0=cut+basin+
  bowl, cap=.908+.147*n+.062*d+.105*curl, floor=floor0+
  (max(.665,cap)-floor0)*moraine(x,z). Return cut+smooth(153,
  162,z)*((floor-cut)+(shelf-floor)*max(bars,.96*lobe)).
  Shelf depths roughly .19 to .7 m are the clear green
  shallows in the reference. Flattening inlet to a uniform
  depth ramp destroys the look and is banned.
- ground(x,z): dx=x-center(z), w=width(z), edge=abs(dx)-w,
  h=level(z), r=rapids(z), n=noise(x*.15,z*.15), d=noise(
  x*.51,z*.51). Inside edge<0: thalweg swings outside bends,
  deep scour below falls, shoals in riffles and beside banks.
  u=dx/w, thalweg=.38*sin(z*.072), core=.88+.94*bell(
  (u-thalweg)*1.55)+1.38*bell((z+29)*.12)+1.5*smooth(157,239,z).
  shelf=smooth(0,1,-edge). cut=(core*(1-.49*r)+(.28+.12*r)*n+
  .15*d+.07*noise(x*1.2,z*1.2))*(1-.57*bell((z+39)*.36)).
  recess=3.6*smooth(LIP-.35,FALL-.5,z)*(1-smooth(FALL,TOE+1.6,z)).
  relief is inlet when z>153 else cut. bar=smooth(0,5,-edge)*
  (1-smooth(3,9,-edge))*bell((z+2.4)*.115)*smooth(-2,2,dx).
  Return h-max(.02,relief*(1-.53*bar))*(1-exp(edge*.41))-
  .09*shelf-recess. Shore approach factor 1-exp(edge*.41)
  reaches .34 at 1 m inside, .87 at 5 m. Outside: broad=
  noise(x*.035,z*.034), bank=(.24+.13*broad)*edge+.45*n+.21*d+
  .09*noise(x*1.33,z*1.33), steep=smooth(12,55,edge)*edge*
  (.22+.21*broad), return h+(.09+max(.015,bank)+steep)*
  smooth(0,.83,edge)+smooth(0,15,edge)*bell((z+38)*.079)*
  (4.6+3.5*n). depth(x,z)=max(0,level(z)-ground(x,z)).
- rocks deterministic, pick=rand(105922). boulder(u,z,rx,ry,
  rz,top,angle=pick()*pi): x=center(z)+width(z)*u, y is
  ground(x,z) when abs(u)>.98 else level(z), plus top-ry.
  Record x,y,z,rx,ry,rz,rot. Per side: 18 stacked granite
  sill shoulders z LIP-5+pick()*13, u side*(1.03+pick()*.58),
  size 1.7+pick()*3.9, radii size*(.86,1.32,1.05), top
  size*(.56+pick()*.77). 81 shoreline outcrops per side,
  z ZMIN+pick()*460 skipping -43..-31, u side*(.82+pick()*.58),
  size .4+2.7*pick()^1.6, radii size, size*(.54+pick()*.52),
  size*.89, top size*(.38+pick()*.61), each with 5 stones
  s=size*(.09+pick()*.36), u jitter side*(pick()-.5)*.34,
  z jitter (pick()-.5)*size*3, radii s*(1.2,.86,1), top
  s*(.19+pick()*.68). 176 channel tries, z -174+pick()*329,
  skip z -47..26 or pick()>.21+.88*rapids(z), s=(.28+
  pick()^2*1.4)*(.8+.25*rapids(z)), u uniform -.9..9, radii
  s,.9*s,1.22*s, top s*(pick()*.88-.12), companion when
  pick()>.42 at u+pick()*.19, z+s*1.16, radii s*(.54,.55,.59),
  top s*.28. Composed clusters exact u,z,rx,ry,rz,top:
  (-.55,-38.4,1.42,1.22,1.7,.82) (.36,-39,1.05,1.2,1.3,.29)
  (.68,-32.7,2.85,2.7,1.85,2.45) (-.16,-31.3,1.52,1.45,1.15,.5)
  (-.78,-20.8,2.44,1.92,2.7,1.16) (-.59,-19.9,1.21,.87,1.22,.66)
  (.74,-13.7,1.62,1.63,2.11,1.51) (.59,-12.6,.85,1.22,1.22,.46)
  (-.2,-8.1,.76,.81,1.34,.32) (-.06,-7.4,.42,.63,.57,.13)
  (-.54,-2.7,1.51,1.19,1.54,.86) (-.39,-1.76,.68,.74,.7,.39)
  (.77,2.4,1.48,1.26,1.81,1.02) (.61,3.12,.78,.95,.99,.38)
  (.21,7.45,.94,1.45,1.2,.44) (.37,7.92,.49,.72,.53,.21)
  (-.7,11,2.2,1.76,1.62,1.29) (-.5,11.9,.82,.93,1.32,.51)
  (.54,15.8,1.2,1.5,1.63,.79) (-.16,21,1.06,1.2,1.6,.44).
  islets x,z,cross radius,along radius,pine height:
  (24,267,11.3,6.3,14) (12,264,3.8,2.4,4) (-39,266,15.6,6.8,17)
  (51,270,8,5.6,10). Beyond ZMAX, distant lake backdrop and
  reflection content.
- Scene contract: Babylon Lake reference either adopts this
  world mapping for center, width, level, ground, rocks, and
  islets, or supplies equivalent named fields for station,
  lateral position, bed height, depth, shore distance, and
  substrate load with thresholds remapped as one unit.
  Dropping the shader onto an unrelated island scene with
  station constants untouched breaks entrance taper, shoal,
  scatter, caustics, and mirror basin terms. Sigma-water
  scene inventory must record which option each variant uses.
  Consumers of ground, depth, and rocks in landscape, hydro,
  and shoal remain extraction debt.

### 12.15 Spectral wind bands, seeds, FFT, CPU probe

- spectrum.js imports renderTarget from targets.js, THREE,
  rand and smooth from world.js. Two independent finite-fetch
  wave bands. World wavelengths metres. Directional k^-4 tail,
  soft low-k cutoff, short-wave cap. Variance parameter is RMS
  surface slope, dimensionless. Art-directed inland wind, not
  measured wind speed. periods [26.4,5.82] tile lengths.
  waveBands exact: long length 26.4, peak wavelength 4.6,
  heading .48, spread 3.9, rms .081. Short length 5.82, peak
  .96, heading .26, spread 2.25, rms .051. Combined slope RMS
  about .0957 before downstream windForce scaling. Variant
  profiles may name different band data, Lake uses these
  verbatim. One-band normal noise is banned.
- dispersion(k)=sqrt(9.81*k+.000074*k^3), gravity plus
  capillary term. spatialFrequency(i,n)=i when i<n/2 else i-n,
  Nyquist maps to -n/2. cutoff=.45. peakK=tau/4.6 about 1.366,
  peakRate=dispersion(peakK) about 3.661. Both bands use long
  sea peak for direction. Second band resolves short tail
  while keeping own radial energy spectrum. branchMass per
  band matches integrated power of max(cos(theta),0)^spread:
  step pi/1024, sum cos((i+.5)*step)^spread for i 0..511,
  times step/sqrt(tau), divide by sqrt(2pi) for each Gaussian.
- windSpread(ca,k,band): directional density relative to band
  heading. Existing peak and return lobe survive. Shorter
  waves turn either side of wind, wrapped pair from Grainger
  et al. 2023 Eq. 2.4 and Appendix A. Crossfade, finite split,
  widths art-directed for this lake. forward=max(0,ca)^spread.
  weight=smooth(1.15,2.75,k/peakK). When weight>0, inv=
  peakRate/dispersion(k), angle=min(pi/4,2*exp(-2.12*inv)),
  width=.43-(.145/3)*(4*inv*inv-inv^8), theta=acos(clamp(ca)),
  a=(theta-angle)/width, b=(theta+angle)/width, c=(theta+
  angle-tau)/width nearest wrap on 0..pi, pair=(exp(-.5*a*a)+
  exp(-.5*b*b)+exp(-.5*c*c))*branchMass[band]/width, forward
  blends toward pair by weight. Return .012+.96*forward+.08*
  max(0,-ca)^(spread*.53). At 45 degrees pair contributes
  equal along and crosswind slope variance, wider would make
  crosswind dominate. Short peak k about 6.545, weight 1,
  inv about .457, split angle about .759 rad, width about
  .390. Return lobe .08 term and .012 floor keep opposing and
  cross waves alive. Pure cos^spread directional spectrum is
  banned for Lake.
- waveSeeds(n,fromLake=false): Float32Array 4*n*n, random=
  rand(3847103) fresh each call, sign -1 from lake else +1.
  Same seed sequence both directions, same skipped modes, so
  directional distributions share random phases at each k.
  Per band step=length/n, frequency=tau/length, kp=tau/peak.
  Loop j,i, x and z spatial frequencies, m=hypot(x,z), skip
  m=0 or m>=n*.45. k=frequency*m. ca=sign*(cos(heading)*z+
  sin(heading)*x)/m, heading vector in xz is (sin,cos), long
  about (.462,.887), short about (.257,.966). directional=
  windSpread(ca,k,band). taper=1-smooth(.24,.45,m/n), bands
  overlap gently, suppress high edge before Nyquist where
  differences underresolve slope. density=directional*taper^2*
  exp(-1.28*(kp/k)^2)/k^4. amp=sqrt(-2*log(max(1e-7,random()))*
  density), Rayleigh amplitude. phase=tau*random(). Index
  4*(i+j*n)+2*band, store amp*cos(phase), amp*sin(phase).
  Seed texture RGBA is long complex amplitude in rg, short
  complex amplitude in ba. Slope variance accumulates .5*amp^2*
  (dx^2+dz^2), dx=sin(tau*x/n)/step, dz=sin(tau*z/n)/step,
  centred-difference derivative factors. factor=rms/sqrt(
  slopeVariance) scales both channels of the band. RMS slope
  exact under centred differences, not analytic derivative.
  Texel step at n=128 is .20625 m long, .04547 m short. At
  n=64, .4125 and .09094. Cutoff wavelength about .458 m long
  band, .101 m short band. Taper starts m/n=.24.
- slopeCorrelation(a,b,n,band): shared phases mean cross term
  survives time averaging. Same centred differences as seeds,
  common 1/(2*step^2) cancels in ratio. d[i]=sin(tau*
  spatialFrequency(i,n)/n)^2, weight d[i]+d[j], accumulate aa,
  ab, bb over complex amplitude power per band, return
  ab/sqrt(aa*bb). gain(back,rho)=1/sqrt(1-2*back*(1-back)*
  (1-rho)) restores slope RMS through direction blend.
  Unnormalized lerp of the two directional fields during a
  breeze turn is banned.
- buoyancy(seeds,size) CPU probe: boat, gate, paddle sample
  different points at one instant. Rotate spectrum once per
  instant, integer frequencies need only first complex
  exponential each axis. Dominant modes are top 896 by long
  band power seeds^2+seeds[4i+1]^2 only. Short band never
  enters CPU height or slope. Opposite waves merge in pairs
  Map: u,v spatial frequencies, sign -1 when v<0 or v=0 and
  u<0, x=sign*u, z=sign*v, key z*(size+1)+x, record r=x*x+z*z,
  a+=seed real, b+=seed imag, c+=sign*seed imag,
  d-=sign*seed real. Opposite travelling waves share spatial
  sine and cosine, retain both complex amplitudes and full
  time dependence. Modes sorted by r. Shells group equal r,
  omega=dispersion(sqrt(r)*tau/26.4), dispersion depends only
  on |k|, upstream waves share shell rotation. coeff
  Float64Array modes*4, rotated modes*2, coords Uint16Array,
  limit max abs x or z, coords 2*(x+limit), 2*(z+limit).
  filter[j]=(sin(a)/a)^2 with a=pi*j/size, mean response of
  linear interpolation across texel is sinc squared, matches
  centred finite difference in GPU slope texture. derivative
  at signed order j is sin(2a)*size/26.4, negative mirrored.
  axis(out,pos,filtered): theta=tau*(pos/26.4-.5/size), texel
  centre phase offset, recurrence through integer powers of
  exp(i*theta), negative orders conjugates, start each probe
  afresh to avoid temporal drift, filtered scales by sinc^2.
  footprint(out,pitch): coarse mesh interpolates second time,
  separable tent response (sin(j*a)/(j*a))^2, a=pi*pitch/26.4,
  single sine recurrence per axis. Cell pitch comes from
  crossingContact. Returned probe caches rotation by exact
  time, rotates shells cos and sin omega*time into rotated.
  Slope call filters axes, applies cell footprint when cell
  given, sums height and derivative-weighted slope. Height
  only call is unfiltered. Same phase as GPU without
  framebuffer download. Replacing probe with analytic Gerstner
  or reading back height texture per frame is banned.
- createSpectrum(renderer,low): size 64 low, 128 otherwise.
  seeds and lake seeds, rho per band, probe and lakeProbe.
  init and reverse DataTexture RGBA Float, needsUpdate.
  Scratch targets RG format, Nearest, Repeat, no depth.
  a and b Float32, result HalfFloat. Accumulating every
  butterfly in half precision introduced systematic loss in
  low waves, keep tiny scratch float32 and round once to
  filterable half-float height field. result Linear both.
  gradients HalfFloat, Repeat, LinearMipmapLinear, mipmaps
  generated, anisotropy min(4,max). Format default is targets
  extraction debt. Camera plus PlaneGeometry(2,2) quad.
  Uniforms seed, lake, blend Vector3(0,1,1), clock 0,
  inputMap null, vertical false, lengthPair periods, subsize 2.
  pass(code) ShaderMaterial depthTest and depthWrite false,
  vertex gl_Position=vec4(position.xy,0,1), fragment declares
  const n, tau, highp seed and inputMap, clock, lengthPair,
  subsize, vertical. Mesh frustumCulled false.
- advance pass: amplitude(k) texelFetch seed, when blend.x>0
  mix toward lake seed by blend.x then multiply blend.yyzz,
  per-band gain on rg and ba. modes=(uv0+n/2)%n-n/2. Same
  circular support as seeds, dot(modes,modes)>=(size*.45)^2
  baked constant writes zero and skips lookups and rotation.
  k=tau*length(modes)/lengthPair per band, omega=sqrt(9.81*k+
  .000074*k^3). H(k)=.5*(A(k,t)+conj(A(-k,t))), pair shares
  dispersion, opposite k seeds independent. a at uv0, b at
  (n-uv0)%n, c=cos(omega*clock), s=sin(omega*clock), re=
  .5*((a.xz+b.xz)*c+(a.yw+b.yw)*s), im=.5*((a.yw-b.yw)*c-
  (a.xz-b.xz)*s), output vec4(re.x-im.y,im.x+re.y,0,1). Two
  real travelling fields pack as real and imaginary parts of
  one complex Stockham FFT, rg height texture holds long
  height and short height after transform.
- butterfly pass fuses two radix-2 Stockham stages. Second
  stage source indices n/2 apart, first-stage twiddles
  coincide, fetch four quarter-spaced entries, shared rotation
  once. turn(x,w) complex multiply. subsize 2 is one initial
  pair for odd log2 stages, fetch i/2 and i/2+n/2 along axis,
  even sum odd difference. Otherwise mask=(subsize>>2)-1,
  j=((i>>2)&~mask)|(i&mask), d=axis*n/4, phase=tau*(i&
  (subsize-1))/subsize, w=(cos,sin), w2=w squared, even=
  input[j]+turn(input[j+2d],w2), odd=input[j+d]+turn(
  input[j+3d],w2), output even+turn(odd,w). All fetches rg
  texelFetch, no filtering inside FFT.
- derivatives pass: h(q) wrapped texelFetch rg. dx=h(p-(1,0))-
  h(p+(1,0)), dz=h(p-(0,1))-h(p+(0,1)), k=1.1*n/lengthPair,
  output .5+vec4(dx.x,dz.x,dx.y,dz.y)*k.xxyy. Gradients RGBA
  is long normal-xz pair in rg, short pair in ba, each .5
  offset and about -2.2 times physical height slope. Sign and
  2.2 scale are contract, consumers in surfaceWind and
  caustics already tuned to it. Half-float values may leave
  0..1, no clamp. Mipmaps and anisotropy 4 are part of look
  at grazing angles.
- update(time,back=0): skip when not dirty, back unchanged,
  0<=time-last<.006. About 166 Hz cap, backward time jump or
  invalidate forces update. Save and restore render target.
  clock=time. Settled back=1 swaps seed uniform to reverse and
  blend.x=0, either settled direction costs original two seed
  reads. Else blend=(back,gain(back,rho[0]),gain(back,rho[1])).
  Advance into a. Butterfly axes horizontal then vertical,
  strides 2,8,32,128 at size 128, strides 4,16,64 at size 64,
  ping-pong a and b, final vertical stride writes result.
  Pass count 10 at 128, 8 at 64 including advance and
  derivatives. Derivatives read result, write gradients.
  Babylon WebGL2 keeps texelFetch passes. WGSL keeps same
  stage order, packing, precision split, and throttle.
  Substituting a noise texture update or a single inverse FFT
  with different normalization breaks phase parity with CPU
  probe and is banned.
- inspect() regression hook for test harness only. Reads
  result RGBA Float, per-band RMS sqrt(power)/size, direct
  Fourier sum at texels (0,0), (13,7), (size-5,size-1),
  (28,32), (26,5), phi=tau*(fx*x+fz*z)/size-dispersion(k)*last,
  blended seed amplitude times gain, max error per band.
  CPU probe compared with GPU texel centres every 5 texels,
  x=(i+.5)*26.4/size, returns buoyancy rmse and max, errors,
  rms, size, glError. Port must keep an equivalent parity
  check in tests, not in shipping frame loop.
- heightAt(x,z,lead=0,time=last,back=lastBack,slope,cell):
  survey views skip GPU transform, boat can start from any
  palette, CPU probes follow water clock directly. t=max(0,
  time+lead). back 0 probe, back 1 lakeProbe, else both with
  reverseSlope scratch, blend heights and slopes by back,
  multiply gain(back,rho[0]). Blend gradients before inverse
  orbit at caller. Return object texture gradients, height
  result, update, inspect, heightAt, invalidate sets dirty.
  Exports slopeCorrelation, spectrumGain, spectrumProbe for
  portable data-texture implementation with identical
  directional blend and instantaneous contact, no framebuffer.
  Portable spectrum extraction next.

### 12.16 Portable spectrum CPU FFT tier

- portable-spectrum.js: alternate 64 by 64 spectral path uses
  ordinary sampled textures. WebGL2 can filter binary16 even
  when device cannot draw into float target. Imports
  dispersion, periods, spatialFrequency, waveSeeds,
  slopeCorrelation, spectrumGain, spectrumProbe. n=64,
  size=4096, mask=63. Same seeds as GPU low tier. Lower
  resolution noise substitution is banned.
- reverse(i)=((i&3)<<4)|(i&12)|((i>>4)&3) reverses three
  base-four digits while scattering frequency pairs. Each axis
  then needs three in-place radix-four stages in natural
  order. Negative inputs work through bitwise masking, giving
  digit reversal of the modulo-64 index. twiddles Float64Array
  96 values, k 0..15, p 1..3, angle tau*k*p/64, cos and sin
  pairs. Computed once at module load.
- transform(f,step,line): positive-exponent transform, sum
  unscaled as in shader. f interleaved complex Float64Array
    8192. Rows start row*line, span n*step. Groups 1,4,16.
  Length-four butterfly needs three complex twiddles, 16 and
  4 point stages use subset of 64 point table through delta=
  turns.length/group. For a,b,c,d spaced stride=group*step,
  rotate b,c,d by twiddle powers 1,2,3. er=f[a]+cr, fr=
  f[a]-cr, or=br+dr, gr=br-dr with imaginary parts matching.
  Outputs f[a]=e+o, f[c]=e-o, f[b]=fr-gi and fi+gr, f[d]=
  fr+gi and fi-gr. Sign convention is contract with project
  packing and seed phase. Flipping exponent sign mirrors the
  field and breaks CPU probe parity.
- plan(seeds,lake,rho): frequencies k and -k share dispersion
  rate. Store half lattice grouped by squared radius, single
  rotation per shell and band. Layers by r=spatialFrequency
  squares. Skip other<=index for opposite index ((-i)&63,
  (-j)&63), and skip zero long-band seed. Both bands and
  directions use same radial support. Coords per kept index:
  2*(reverse(x)+64*reverse(z)) and opposite scattered index,
  interleaved complex offsets in f. Pairs per index 16
  Float64 values in order forward long, forward short, lake
  long, lake short. Each band Hermitian projection from seed
  at k index i and -k index j: .5*(seed[p]+seed[q]),
  .5*(seed[p+1]+seed[q+1]), .5*(seed[p+1]-seed[q+1]),
  .5*(seed[q]-seed[p]), where p and q are band channel offsets.
  H(k)=.5*(A(k,t)+conj(A(-k,t))) for two independent
  travelling directions. Shell record end, long=dispersion(
  tau*sqrt(r)/26.4), short=dispersion(tau*sqrt(r)/5.82).
  indices Uint16Array, modes Float64Array. About 1300 kept
  frequency pairs inside radius 28.8 support.
- project(f,t,back): f.fill(0). g=spectrumGain(back,rho[0]),
  h=spectrumGain(back,rho[1]). Per shell c=cos(t*long)*g,
  s=sin(t*long)*g, u=cos(t*short)*h, v=sin(t*short)*h.
  Forward long x=c*modes[p]+s*modes[p+1], y=c*modes[p+2]+
  s*modes[p+3]. Forward short z,w likewise with u,v and
  modes[p+4..7]. Blend toward lake values modes[p+8..15] by
  back into h0..h3. Gain applied in rotation coefficients.
  Scatter f[a]=h0-h3, f[a+1]=h1+h2, f[b]=h0+h3, f[b+1]=
  h2-h1. H_long+i*H_short, one complex inverse FFT yields two
  heights, conjugate pair at -k. Direction blend and RMS gain
  identical to GPU tier.
- dataTexture(width,format): Uint16Array backing, HalfFloatType,
  Repeat wrap, Linear min and mag. RedFormat count 1, RGBA
  count 4. packer uses Float16Array view over same buffer
  when available, half.set(f), else DataUtils.toHalfFloat per
  value. No float renderability required anywhere.
- writeSurface(height,texture): mirror centred differences and
  channel order of GPU. Supply each mip explicitly so
  filtering never requires float renderability. heights
  Uint16Array 8192, slope Float32Array 16384. Mip widths 64,
  32, 16, 8, 4, 2, 1 pushed into texture.mipmaps with own
  Uint16 data except base uses texture image data. Base mip
  values are slope Float32Array, smaller mips own Float32
  values. texture minFilter LinearMipmapLinear. long scale
  1.1*64/26.4, short 1.1*64/5.82.
  Publish f: pack both heights to half, then round f itself
  back from half, GPU rounds both heights to RG16F before
  differentiating. Long-band red texture needs only even
  words, red[index]=heights[2*index]. Wrapped centred
  differences in x and z per texel. Slope channels .5+long*
  (left-right), .5+long*(up-down in index space), .5+short*
  short x difference, .5+short*short z difference. Same -2.2
  physical slope encoding and channel order as GPU gradients.
  Base mip packed from slope. Smaller mips box average 2 by 2
  from previous Float32 values, not from rounded half base.
  That differs from GPU generateMipmaps and is exact tier
  behavior. height and texture needsUpdate set true.
  Upload per update about 8 KB red height plus 42.7 KB RGBA
  gradient chain before driver overhead.
- createPortableSpectrum(renderer): seeds and lake at n=64,
  rho per band, project plan, probe and lakeProbe through
  spectrumProbe, f Float64Array 8192, height RedFormat,
  texture RGBAFormat, anisotropy min(4,max), publish closure.
  last=-1, lastBack=0, dirty=true at birth. update(time,
  back=0) same throttle as GPU, skip unchanged back inside
  .006 s forward time, invalidate forces. project, transform
  (f,2,128) along x per row, transform(f,128,2) along z per
  column, publish. CPU cost about 1300 projected pairs, two
  64-line radix-four transforms, 4096 slope texels, mip chain.
  No framebuffer, no readback.
- heightAt(x,z,lead=0,time=last,back=lastBack): height only.
  No slope or cell parameters in portable interface, unlike
  GPU spectrum heightAt. t=max(0,time+lead), settled probe or
  lakeProbe, blend multiplied spectrumGain(back,rho[0]).
  Caller handling of missing slope and cell on this tier is
  extraction debt. Do not claim blade slope parity here.
  Height texture is red long band only, short height exists
  in CPU f during publish and inspect but is not uploaded.
  Consumer use of height texture channels is extraction debt.
- inspect(): errors and rms per band from interleaved f,
  rms sqrt(mean square) over 4096 texels. Direct Fourier sum
  at same five texels as GPU inspect, blended seeds times
  gain, max error. CPU probe versus f long height every 5
  texels at texel centres, rmse and max. Returns errors, rms,
  size 64, buoyancy, glError through optional renderer context,
  portable true. Existing field inspector reads both half
  precision heights from CPU state.
- Babylon port: CPU path is engine-agnostic, upload half-float
  sampled textures with explicit mips, Repeat, trilinear,
  anisotropy 4. WebGPU tier may still use GPU FFT from section
  12.15. Capability choice stays in capillary makeWind gate.
  Portable tier keeps identical band data, seeds, direction
  blend, slope encoding, throttle, and probe phase at n=64.

### 12.17 Shoal refraction chart and crossing atlas

- shoal.js: refraction and shoaling of longer spectral band.
  Entrance to shallow water holds frequency fixed, solves new
  wavenumber. Stationary map bends wave coordinates, no
  per-frame FFT or texture upload beyond deep-water transform.
  Imports THREE, clamp depth smooth from world, lakeModes,
  waveBands. Long band peak 4.6, heading .48, k0=2pi/4.6 about
  1.366. windX=sin(.48) about .461779, windZ=cos(.48) about
  .886995, exported. Grid x0=-112, z0=144, nx=224, nz=188,
  1 m cells, x -112..111, z 144..331 at texel positions.
- fixedFrequency(h,reference=k0): Airy gravity waves,
  capillary negligible at 4.6 m. Solve k*tanh(kh)=reference.
  Constant ray width, energy flux amplitude squared times
  group velocity, exact group-velocity ratio from derivative
  of finite-depth dispersion. h<=0 throws RangeError. h>16
  returns reference k and gain 1. Initial k=sqrt(reference^2+
  reference/h), five Newton steps t=tanh(kh), k-=(k*t-
  reference)/(t+kh*(1-t*t)). Gain=1/sqrt(t+kh*(1-t*t)).
  At h=1, k about 1.51, ratio about 1.105, gain about .923.
  At h=.18, k about 2.87, ratio about 2.10 before index cap,
  gain about 1.069. Shoaling is not a monotonic amplitude
  boost. Replacing with sqrt depth amplitude rule is banned.
- wavefront(index,bx=windX,bz=windZ): solve |grad T|=index,
  index is k(h)/k0, first-order upwind discretization 1 m
  grid. T units equivalent deep-water path length. Two upwind
  edges carry incoming plane wave. Dry cells extend wind
  forcing through shore with index 1, new fronts can enter.
  Stationary phase model, no reflection or diffraction.
  t Float64Array 42112, edge i=0 or j=0 initialized bx*i+bz*j,
  interior 1e6. Sweep four diagonal directions, excluding
  row and column 0, x=min(left,right or 1e6 at edge), z=
  min(below,above or 1e6), d=abs(x-z), candidate d>=n ?
  min(x,z)+n : .5*(x+z+sqrt(2n^2-d^2)). Solve (T-x)^2+
  (T-z)^2=n^2 using only upwind neighbours. Lower t only,
  track max change. Up to 8 cycles of four sweeps, stop change
  <=1e-7. Delay=max(0,t-(bx*i+bz*j)). Return delay, cycles,
  change. Fast sweeping eikonal solver, exact update formula
  is contract.
- riverTaper(z): front travelling upstream already crossed
  lake, fade accumulated delay linearly over 20 m, round ends
  over 2 m, limit stretching without normal kinks. z<=149
  zero, z<151 (z-149)^2/80, z<=169 (z-150)/20, z<171
  1-(171-z)^2/80, else 1. smoothDelay(delay): Float32 copy,
  interior .5 centre plus .125 each four neighbours, edges
  copied. Smooth curvature discontinuities across one cell
  before chain-rule correction for reflected sky and
  highlights.
- writeChart(texels,delay,gain,reverse): phase=smoothDelay.
  Reverse chart rows z<171 multiply phase by riverTaper(z)
  before differentiation, chain rule includes fade. RGBA half
  texel phase, .5 central difference x, .5 central difference
  z, gain. Edge differences use clamped neighbour with same
  .5 factor. This primary chart is long spectral band only.
  Short band gets transported by macro field downstream, it
  has no own shoal solve.
- writeCrossing(data,mode,layer,delay,k,flip): one signed
  angular delay and two derivatives per crossing mode. Each
  RGBA texel covers all four waves at one position. Solve
  separately in two wind directions rather than interpolating
  between rays. stride=4*nx*nz=168448 half values. p=
  smoothDelay(delay). Row mirrored when flip. data layer
  channel mode=half(k*p), layer+1 channel mode=half(.5*k*x
  difference), layer+2 channel mode=half((flip?-.5:.5)*k*z
  difference). Atlas layers exact: 0 primary down chart, 1
  primary up chart, 2 crossing forward phase, 3 forward
  dPhase/dx, 4 forward dPhase/dz, 5 crossing reverse phase,
  6 reverse dPhase/dx, 7 reverse dPhase/dz. This explains
  lakePacket offsets .25, .375, .5, .625, .75, .875.
- chartTexture(data,height): DataTexture nx by height, RGBA
  HalfFloat, Linear mag and min, needsUpdate. No mipmaps,
  default clamp wrap. bilinear(texels,p,f,g) decodes half
  values and blends channel at p across x and next row.
  CPU sample and GPU displacement use same half-float lookup.
- buildShoal({riverIncident=false}): plane boundary fixed for
  lifetime of chart. Alternate boundary compares ray paths,
  independent of live wind. factor=200, limit=1200, table
  fixedFrequency(max(.18,i/200)) for i 0..1200, depth
  quantized .005 m, capped table depth 6 m. index and gain
  Float32Array filled 1, bed Uint16Array, weight Float32Array.
  Rows j>=1, z=144+j, fade=smooth(149,163,z), skip fade 0.
  Columns i>=1, h=depth(-112+i,z), skip h<=0. bed=min(1200,
  round(h*200)), weight=fade*smooth(.01,.36,h). Table k,g.
  index+=fade*smooth(.01,.36,h)*(min(1.48,k/k0)-1), cap
  prevents unbounded steepening at moving waterline.
  gain+=fade*(g*(.34+.66*smooth(.05,.35,h))-1). Dry and edge
  cells keep index 1, gain 1, weight 0.
  Refraction depends on depth, not wind envelope. One FFT for
  both directions, single stationary phase map, time reverse
  follows same paths. Mixing two delays would add fictitious
  Doppler term to every carrier as wind turns. Primary solve
  wavefront(index) for riverIncident, wavefront(index.reverse())
  default. Reverse is in-place whole-array reversal. data
  Uint16Array 8*stride, down layer 0 subarray, up layer 1.
  Source is down for riverIncident, up default. writeChart
  source with delay reversed back default, taper flag
  !riverIncident. Opposite layer copies source with half-float
  sign bit flipped on delay and derivatives, gain channel and
  zero unchanged. texture wraps down, reverseTexture wraps up,
  both nz height views into same backing data.
  Crossing modes: oblique modes all face +x, mirror rows for
  those entering from +z, opposite wind reverses both axes in
  local frame. Per mode k=hypot(x,z), bx=x/k, bz=abs(z)/k,
  flip=z<0. rate table min(1.48,fixedFrequency(max(.18,i/200),
  k).k/k)-1 for i 0..1200. index at mirrored row=
  1+weight*rate[bed] for every cell. Forward writeCrossing
  layer 2 from wavefront(index,bx,bz).delay with +k. Reverse
  layer 5 from wavefront(index.reverse(),bx,bz).delay.reverse()
  with -k. Index overwritten fully each mode, in-place reverse
  is safe. atlas texture data 224 by 1504 RGBA half, about
  1.35 MB. Startup cost nine wavefront solves, primary plus
  eight crossing, each up to 32 sweeps over 42112 cells, plus
  about 40k depth evaluations. Build once, never per frame.
- sample(x,z,out,back=0,cross,gradient=false): z<148 writes
  out delay 0, gain 1, gradient zeros when requested, returns.
  u=clamp(x+112,0,223), v=clamp(z-144,0,187), cell i,j clamped
  to nx-2,nz-2, fractions f,g, t=clamp(back,0,1). out[0]
  bilinear down delay, out[1] bilinear down gain channel 3,
  gradient out[2],out[3] derivative channels 1,2. Crossing
  only z>=160, t<1 fills cross[0..3] from layer 2, t>0 fills
  cross[4..7] from layer 5. Skipped direction and z<160 leave
  cross untouched, caller weights make stale values inert.
  Return texture, reverseTexture, atlas, sample, cycles and
  change from primary, reverseCycles and reverseChange aliased
  to same primary values.
- GLSL: shoalDirectionGLSL windBearing vec2 baked 9 decimals.
  shoalUV(xz) clamps xz-(-112,144) to (0,0)..(223,187), returns
  (ij+.5)/(224,1504), clamp to pixel centres within layer
  before filtering atlas. shoalGLSL uniform shoalMap,
  localShoal(xz) returns vec4(0,0,0,1) for xz.y<148 else
  texture2D(shoalMap,shoalUV(xz)), layer 0 primary chart.
  vShoal consumers use delay, derivative pair, gain for macro
  transport, slope transform, caustic source, and bed focus.
  Binding choice among texture, reverseTexture, atlas and
  vShoal producer remain extraction debt.
- Babylon contract: precompute on CPU from actual depth field
  with same grid, table, caps, eikonal sweeps, smoothing,
  taper, half packing, atlas layer order. Sampled half-float
  linear clamp texture 224 by 1504, no mips. CPU bilinear half
  decode for contact. Remapped scene rebuilds chart from its
  depth field. Reusing lake chart over unrelated terrain is
  banned. WGSL uses same atlas offsets as GLSL.

### 12.18 Shoal bindings, tier gate, and consumers

- Only production producer is water.js createWater:
  const shoal=wind.height && !low ? buildShoal() : null.
  No caller passes riverIncident. Alternate river-incident
  boundary is comparison code, not shipped scene behavior.
  Production path is default reversed-index solve with river
  taper. Do not expose riverIncident as a variant toggle.
- Tier gate is compile-time. Water material defines include
  SPECTRAL only when wind.height exists and SHOAL only when
  shoal object exists. Neighbouring defines in same assembly:
  HISTORY from aeration, SIMPLE_SHADOW from low, PLUNGE from
  volume, PORT_NORMAL from EXT_color_buffer_float support.
  Low tier and no-spectral-height tier compile shoal code out.
  They do not sample a dummy identity texture and do not pay
  per-fragment branch for missing chart. Babylon port uses
  shader variant key or define equivalent, not runtime null
  texture fallback.
- Uniform binding is shoalMap:{value:shoal?.atlas||null}.
  Atlas is the only shoal texture bound to GPU consumers.
  Returned texture and reverseTexture have no consumer in
  lake-ref src. They are inspection surfaces over layers 0
  and 1. Babylon port uploads atlas once. Uploading separate
  down and up textures in addition to atlas is waste and is
  banned unless an external API contract requires them.
- Water vertex producer: varying vec4 vShoal declared under
  SHOAL. Assignment vShoal=localShoal(st). Immediate use
  phasePoint+=windBearing*vShoal.x and strength*=vShoal.w.
  Later tilt+=vShoal.yz*dot(tilt,windBearing). Order matters:
  delay shifts spectral sample coordinate along wind bearing,
  gain scales strength, derivative pair applies chain-rule
  slope correction proportional to tilt projection on wind.
  Additional SHOAL blocks in water vertex at the lake packet,
  hull, and normal assembly points consume same chart. No
  second chart sample replaces vShoal in fragment optics.
- Fragment optics consumes vShoal directly. Macro wind sample
  coordinate uses p+vShoal.x*windBearing over 26.4. Macro
  slope becomes (macro+dot(macro,windBearing)*vShoal.yz)*
  vShoal.w under SHOAL. Solar path copies chart=vShoal and
  defines SOLAR_SHOAL only inside SHOAL block. Caustics code
  branches on SOLAR_SHOAL for shoal-aware sun transport.
  Dive shader assembly defines SOLAR_SHOAL through its own
  path. Keep water SHOAL and caustic SOLAR_SHOAL as separate
  compile switches in port, matching source ownership.
- Secondary GPU consumers inherit same atlas, never rebuild
  chart. effects.js sets shoalMap from ctx.water?.shoal?.atlas,
  defines SHOAL from uniform presence, samples localShoal(q.xz)
  under guard, with a second guarded shoal block in its shader
  assembly. rain.js passes fields.shoalMap through, defines
  SHOAL from its presence, samples localShoal(xz) under guard.
  runup.js and wake.js contain guarded SHOAL blocks. Lake
  packet GLSL in lake-swell.js is guarded as one unit, atlas
  phase and derivative offsets from section 12.17 only exist
  in SHOAL variant.
- CPU consumers use same half-float chart. water.js probe:
  if(shoal) shoal.sample(x,z,shoalPair,back,null,weight>0),
  gradient requested only when caller weight is positive.
  lake-swell.js sample(x,z,pair,back,shift) fills crossing
  phase shifts. plant-flow.js sample(x,z,pair,.5,shift) uses
  midpoint direction blend for plant motion. CPU contact,
  vegetation, and GPU displacement therefore share delay,
  gain, derivative, and crossing phase data. Separate CPU
  approximation of shoaling is banned.
- Null-tier behavior exact: shoal=null, shoalMap uniform null,
  SHOAL undefined, vShoal and localShoal code absent, CPU
  sample skipped by caller guards. Spectral field still runs
  in low tier through portable or low GPU spectrum, but long
  band receives no stationary refraction delay, no shoal gain,
  no derivative slope correction, and no crossing packet phase
  shift. That is a tier difference to preserve and measure,
  not a defect to silently repair in one variant.

### 12.19 Capillary tier gate and wind fetch exposure

- capillary.js makeWind(renderer,low,software): only spectrum
  tier selector. If renderer has no setRenderTarget, return
  stub {texture:null,update(){}}. Stub has no height texture,
  heightAt, inspect, or invalidate. Consumers gate on
  wind.height, not on wind object existence. If
  EXT_color_buffer_float exists and (!low || !software),
  return createSpectrum(renderer,low). Otherwise return
  createPortableSpectrum(renderer). Truth table exact: float
  target plus high tier uses GPU spectrum even when software
  flag is true. Float target plus low tier plus hardware uses
  GPU low spectrum. Float target plus low tier plus software
  demotes to portable CPU spectrum. No float target always
  portable, provided renderer can set render target. No
  try/catch fallback. Capability failure is not silently
  converted into another look.
- Production caller water.js: wind=makeWind(renderer,low,
  ctx.software). Software detection belongs to scene context,
  not spectrum modules. Babylon mapping needs equivalent
  float render-target capability plus explicit software flag.
  Do not infer software rendering from frame time after scene
  start and switch spectrum tier mid-session.
- fetch.js wind exposure: measure fetch over narrow fan of
  upwind directions weighted toward short spectrum heading.
  Only computed when building lake mesh. Imports center,
  width, smooth from world and waveBands from spectrum.
  lo=135, hi=330, recovery=39, rows=40. bankX and half are
  Float32Array length 371, filled z=95..370 with center(z)
  and width(z). Both directions need full fan at last visible
  row. One extra row covers origins between survey rows, even
  on ray parallel to z. Survey is 1 m rows, geometry is actual
  channel centre and half-width, not a radial distance mask.
- unobstructed(slope,step): for each start row 135..330,
  project next forty bank intervals back to starting row.
  Intersection has full fetch, only test crossings in lee.
  span Float64Array pairs. left and right start at infinities.
  For n=1..40, dz=n*step, row=start+dz, mid=bankX[row]-
  slope*dz, intersect [mid-half[row],mid+half[row]]. Stored
  span is x interval at start row whose ray stays inside
  channel for full 40 m survey. Precompute both step signs.
- Rays offsets -.57,-.32,-.15,0,.15,.32,.57 radians around
  waveBands[1].heading, short band heading. slope=tan(angle),
  length=1/cos(angle), weight=exp(-6*offset^2). Centre weight
  1, plus/minus .15 about .874, plus/minus .32 about .541,
  plus/minus .57 about .142, total about 4.115. Down and up
  unobstructed spans per ray. Module load cost seven rays by
  196 start rows by 40 intervals, about 55k intersections.
  Long waves travel into lee after capillary ripples
  dissipate. Short waves recover over tens of metres with
  empirical transfer. Exposure therefore belongs to short
  capillary band strength, not whole water amplitude.
- upwind(x,z,edge,step): start row ceil(z) searching step -1,
  floor(z) searching step +1. End row start+step*41. Per ray,
  origin=x+slope*(start-z). Origin inside precomputed span
  contributes full ray weight immediately. Otherwise scan rows
  toward end. inside=half[row]-abs(x+slope*(row-z)-bankX[row]).
  First inside<0 crossing interpolated between previous inside
  distance and current row to avoid bands at discrete survey
  rows: d+=(q-d)*prev/(prev-inside), q is positive z distance.
  No crossing leaves d near 40. Contribution weight*
  smooth(.45,39,d*length), d*length converts z distance to
  ray length. Return weighted average. Recovery begins almost
  immediately at .45 m fetch and reaches full at 39 m ray
  length. Hard shore shadow and linear fetch ramp are banned.
- windExposure(x,z,back=0): z<=135 or z>=330 returns 1.
  Inside range, edge distance interpolated between survey rows
  first-1 and first=ceil(z): interpolated half-width minus
  abs(x-interpolated centre). edge<=0 returns 0 outside banks.
  back<=0 searches step -1, back>=1 searches step +1, middle
  back blends both directional exposures linearly. Direction
  reversal therefore crossfades two precomputed fetch fields,
  matching spectral direction blend, no geometry rebuild.
- Mesh packing in water.js reach(): profile is Float32 vec4,
  sectionData is normalized Uint8 vec3. profile.x=dx cross-
  stream offset. profile.y=z>135 ? windExposure(x0+dx,z) : arc,
  fall trajectory only used at fall, same interpolant reused
  in lake without another texture or sampler. Reverse exposure
  sectionData.x=z>135 ? round(255*windExposure(x0+dx,z,1)) : 0.
  Forward exposure keeps float attribute precision, reverse
  exposure quantized to 8 bits. Asymmetry is source behavior.
  profile.z=z>=160 ? shoreGain(dx,w,z) : jet. profile.w=left
  or right bank pitch in shoal reach, else channel slope.
  sectionData.y=min(255,round(255*6/w)). sectionData.z=
  clamp(round(128+38*(shift+taper*dx/w)),0,255), shift and
  taper from centre and width derivatives over .16 m.
- Build cost per lake vertex: two windExposure calls, forward
  and reverse, each seven rays, span hit constant time or scan
  up to forty rows. No per-frame fetch cost, no texture, no
  sampler. Babylon port bakes same attributes during mesh
  build from scene centre and half-width functions. Replacing
  fan fetch with distance-to-shore attenuation changes lee
  pattern behind bends and is banned.

### 12.20 Runup swash, shore gain, and littoral columns

- runup.js: short shoreward groups over last few metres of
  shelving beach. Tangent from centred survey, evaluated once
  per mesh row. d=half-width-abs(offset), gradient is
  (-side,pitch). bankPitch(z,side)=((width(z+.62)-width(z-.62))
  +side*(center(z+.62)-center(z-.62)))/1.24. This is dz
  derivative of margin at fixed x for bank side sign(offset).
  Reach mesh packs left and right bankPitch into profile.w
  only for shoal reach 166<z<250, otherwise profile.w is
  channel slope. Vertex shader sets grade=0 in that z range
  because profile.w has changed meaning to bank pitch.
- swashHeight(z,offset,half,t,back) CPU contact probe and
  shoreWaves GLSL are same waves. Spatial frequency increases
  toward shore while each clock keeps its rate. Weak reflected
  copy of longer component interferes on return. shoreGain,
  wind strength, turbulent damping applied by caller.
  margin=half-abs(offset). CPU returns 0 for z<=166, z>=250,
  margin>8, or margin<=-1.05. side=sign(offset), pitch=
  bankPitch(z,side), scale=1/sqrt(1+pitch^2), d=margin*scale
  perpendicular shore distance. d>=2.55 returns 0.
  incident=(windX*side-windZ*pitch)*scale*(1-2*back).
  GLSL inward=vec2(-side,pitch)*scale, incident=dot(-inward,
  windBearing)*(1-2*headSea), identical. Strength base
  .49+.51*smooth(-.69,.46,incident), windward bank stronger
  than lee bank but never zero from incidence alone. Multiply
  smooth(166,173,z)*(1-smooth(243,250,z)). CPU also multiplies
  1-smooth(.55,2.55,d). GLSL applies same envelope separately
  to height and gradient derivative.
  phase=d*(1.71+1.62/(1+.87*max(0,d))). Derivative for d>0
  k=1.71+1.62/(1+.87d)^2. At shoreline d=0, k=3.33 rad/m,
  wavelength about 1.89 m. At outer fade d=2.55, k about 1.87
  rad/m, wavelength about 3.37 m. One crest fits between mean
  shore and outer fade. first=3.57t+.43z+1.94side,
  second=4.73t-.69z. Height strength*(.026*sin(first+phase)+
  .013*sin(second+1.39phase)+.0052*sin(first-phase-.51)).
  Reflected component amplitude one fifth of primary, phase
  reversed. Maximum summed amplitude .0442 before caller gain.
- shoreWaves(z,offset,margin,pitch) GLSL exists only under
  SHOAL. No z guard inside function, caller owns range.
  u=clamp((d-.55)/2,0,1), envelope=1-u^2(3-2u), inv=
  1/(1+.87max(0,d)), phase and k as CPU. Phase vector
  (first+phase,second+1.39phase,first-phase-.51), amplitude
  (.026,.013,.0052)*strength, h=dot(amplitude,sin(a)),
  g=amplitude*cos(a)*envelope. crossSlope=k*dot(g,(1,1.39,-1))
  -6u(1-u)h/2. Second term is envelope derivative wrt d,
  h deliberately unenveloped there. grad=inward*crossSlope+
  vec2(0,dot(g,(.43,-.69,.43))). Return vec3(grad,h*envelope).
  Analytic gradient, no finite difference shore normal.
- Vertex caller: SHOAL only, 166<position.z<250, r=
  abs(2uv.x-1), require r>.29 and fade>0. margin=
  abs(profile.x)*(1-r)/r. Since r=abs(dx)/half-width, this
  reconstructs half-width-abs(dx) without another attribute.
  lap=shoreWaves(position.z,profile.x,margin,profile.w)*
  (fade*windForce*(1-.72foamZone)). world.y+=lap.z,
  slope+=lap.xy. Scalar caller gain multiplies height and
  gradient together. CPU surfaceAt: lap=shoal?swashHeight(z,
  dx,half,t,back):0, strength=fade*(params.wind??1)*
  (1-.72turbulence), return base+(primary+crossing+lap)*
  strength. CPU pitch recomputed per probe, GPU pitch baked
  per row. CPU margin exact, GPU margin reconstructed.
- swash.js shoreGain(offset,half,z): fraction of channel
  width works for narrow reach, at lake that would still last
  ten metres. Dissipate orbital motion over short fringe,
  right through mean waterline. Bed depth test cuts surface
  at instantaneous wet edge. river=1-smooth(.87,1.02,
  abs(offset)/half), returned z<=160. Lake d=half-abs(offset),
  swash=(.63+.37smooth(0,1.38,d))*smooth(-.97,-.1,d), blend
  river to swash by smooth(160,184,z). Lake gain 1 at d>=1.38,
  .63 at mean waterline and still .63 at d=-.1, then falls to
  0 at d=-.97 beyond shore. Orbital motion is not stilled at
  waterline. Consumers: profile.z fade in mesh, crestAt and
  surfaceAt CPU fade, effects.js shoreGain(x-mid,half,z),
  stones.js fade. One gain field gates water, effects, stones.
- waterColumn(i,n,w,z): shift outer columns toward littoral
  zone without adding triangles or changing first and last
  vertices. Derivative of distance from edge never falls below
  1-strength. outer=w+1.05, p=(2i/n-1)*outer, z<=160 returns
  p. step=2outer/n, strength=.79*smooth(160,188,z)*
  smooth(.35,1.13,step). d=outer-abs(p), influence=
  min(.75outer,max(10,8step)), t=clamp(1-d/influence,0,1),
  return p+sign(p)*strength*d*t^2. Edge vertices stay at
  plus/minus outer. Near-edge columns move outward and cluster
  in littoral fringe, spacing factor at least .21. Coarse mesh
  step>=1.13 gets full .79 strength, fine step<=.35 gets none
  because columns already dense. Reach dx uses waterColumn,
  position x=center+dx, uv.x=.5+.5dx/w can exceed unit range
  by 1.05/w. hydro.js has unrelated local waterColumn name for
  depth, do not confuse modules.
- Babylon contract: bake bank pitch and shore gain into same
  profile channels, cluster littoral columns in geometry,
  compile shoreWaves only with shoal variant, CPU probe uses
  swashHeight formula. Every water variant inherits shore
  fringe through shared core. Radial shore fade, waterline
  amplitude zero, and uniform column spacing in lake reach
  are banned substitutions.

### 12.21 Packed underside normal and Snell skyline

- port-normal.js: RGBA16F lens already uses small alpha to
  mark underside. Ten mantissa bits and nine normal exponent
  ranges allow 96 by 96 slopes without second surface
  attachment. All codes stay below .125 so medium tests also
  work on smallest positive encoding. Fetch exact texels
  before decoding. Interpolation of packed values invalid.
  undersideCode(n): q=floor(clamp(n.xz*(47.5/.82)+47.5,0,95)
  +.5), return unpackHalf2x16(3072+q.x+96q.y).x. Slope
  components clamp to plus/minus .82, quantized 96 steps,
  step .82/47.5 about .017263. Half bit patterns 3072..12287,
  values .000244140625 to just below .125. 9216 codes.
  undersideNormal(code): code below .000244140625 or at least
  .125 returns vec3(0). i=(packHalf2x16(vec2(code,0))&65535)
  -3072, s=(vec2(i%96,i/96)-47.5)*(.82/47.5), return
  vec3(s.x,sqrt(max(.01,1-dot(s,s))),s.y). Decoded y always
  positive. Corner codes have dot(s,s)>1 and y floor .1, so
  decoded vector is not unit length at extreme corners.
  Consumer normalizes summed vectors. WGSL port uses
  pack2x16float and unpack2x16float bit equivalents, same
  integer code range, no float approximation of code values.
- Producer: water fragment includes portPack only under
  PORT_NORMAL, defined when EXT_color_buffer_float exists.
  interfaceTag global initialized in main to .13 for waterline
  backface, .43 otherwise. In submerged or waterline backface
  branch, only z<0 or rapidCamera overwrites interfaceTag=
  undersideCode(normalize(mix(vPlane,N,.64))). Lake underside
  does not receive packed normal unless rapidCamera. Output
  gl_FragColor=vec4(colour,interfaceTag) before tonemapping
  and colorspace includes. Alpha is medium and normal code,
  not opacity. Bands exact: packed underside below .125,
  waterline backface .13, ordinary surface .43.
- Consumer plume-optics.js includes portUnpack. When alpha<.60
  and PORT_NORMAL, decode current alpha plus three texelFetch
  neighbours at (p.x,other.y), (other.x,p.y), other, where
  other=max(p-1,0). Sum four undersideNormal vectors. If
  beam.y>.05, n=normalize(beam). Zero codes from non-underside
  texels contribute nothing. Without PORT_NORMAL, fallback
  n=mix(up,geo*sign(geo.y),.36) when abs(geo.y)>.54. Exact
  texel fetch is contract. Bilinear alpha filtering would
  invent invalid codes between exponent ranges.
- snell.js: compact elevation profile of actual valley in
  refracted directions. Each bin stores sine of elevation for
  crown and rock wall separately. Pack two directions per
  vec4 for WebGL2 devices. bins=128, angle=128/(2pi) about
  20.371833 bins per radian. ux=sin(i/angle), uz=cos(i/angle),
  azimuth convention x=sin, z=cos. data Float32Array 256,
  profile uniform value is data. Layout data=crown sine,
  data[2i+1]=wall sine. GLSL uniform vec4 skyline[64],
  silhouette(i) selects skyline[(i>>1)&63].xy for even i,
  .zw for odd i.
- createSkyline(crowns=[],ledgeAt): update(x,y,z) returns
  early when horizontal movement squared <.0064, 8 cm, and
  abs(y-py)<.06. Otherwise store position and data.fill(0).
  Crowns stride 4 values x,y,z,radius. dx,dz,h=crownY-y,
  d=dx^2+dz^2. Skip d>9801 beyond 99 m, h<1, or h^2<.035d
  low silhouette. a=atan2(dx,dz)*angle. span=min(24,.57+
  angle*radius/sqrt(d+.49)) bins, cap angular width beneath
  branch. For integer j ceil(a-span)..floor(a+span), r=
  (j-a)/span, tip=h*(1-.53abs(r)), crown bin j modulo 128
  keeps max tip/sqrt(tip^2+d), sine of tapered crown elevation.
  Highest silhouette wins, crowns do not accumulate opacity.
- Ledge wall only pool: z<0 and ledgeAt present. Collision
  survey stores upper envelope of triangles around lip. Cast
  radial lines through it only in pool. Per bin slope=0,
  t=.76, t<43, t+=.42+.061t exponential radial steps.
  v=z+t*uz. Break v<-50, or v>-22 while uz>=0. slope=max
  (slope,(ledgeAt(x+t*ux,v)-y)/t). Wall bin stores
  slope/sqrt(1+slope^2), sine elevation, never negative.
  About 45 ledge samples per bin, 5760 per pool update before
  early breaks. Crown update cost proportional crown count
  times angular span up to 49 bins.
- Producer water.js: skyline=createSkyline(ctx.forest?.crowns,
  ctx.landscape?.ledgeAt), uniforms.skyline=skyline.profile.
  Update only ctx.submerged or ctx.waterline. Position camera
  x,z but y=level(z)+(sim.surging?sim.stage(z):0), water level
  at camera z, not camera eye height. Throttle inside update
  makes repeated calls cheap. No skyline update above water.
- skylineGLSL valleyRim(ray,face,sunlight): detail above
  horizon unresolved in compressed periphery of Snell window.
  Approach occupied height in world directions so fallback
  stays fixed while camera rolls or turns. az=ray.xz normalized
  with epsilon .000001. angle=128+20.371833*atan(az.x,
  az.y+.00001), index=int(angle), limit=mix(silhouette(index),
  silhouette(index+1),fract(angle)). Index wraps through
  silhouette mask. limit.x crown sine, limit.y wall sine.
  Reuse two bands of surface atlas for fine needles and larger
  lobes. Vertical marks cover bare gaps in granite.
  uv=az*(.54,.69)+vec2(ray.y*.07,ray.y*.82), branch=
  textureLod(atlas,uv,.32), leaves=textureLod(atlas,
  uv*(4.2,6.73),1.29).
  edge=limit.x-ray.y+.113(branch.b-.5)+.121(leaves.b-.5)+
  .052(leaves.r-.5), crown=smoothstep(-.007,.014,edge).
  wall=limit.y-ray.y+.042(branch.b-.5), stone=smoothstep
  (-.026,.014,wall). mountain=1-smoothstep(.19,.29,ray.y-
  .084(branch.g-.5)). uplight=.42+.72saturate(.16-dot(az,
  sunDir.xz)). fissure=smoothstep(.22,.82,branch.g+
  .37(leaves.b-.5)). leaf=smoothstep(.24,.81,leaves.r+
  .59(branch.r-.5)).
  granite=mix((.017,.024,.032),(.105,.111,.104),fissure).
  pine=mix((.008,.019,.015),(.075,.111,.05),leaf), pine*=
  .56+1.48branch.b. distant=1-smoothstep(.22,.62,limit.x),
  ridge=(.093,.129,.165)*(.55+.93branch.g), pine=mix(pine,
  ridge,.52distant). cover=mix(mix(ridge,pine,crown),granite,
  stone), cover*=.55+.72uplight*(1-.85climate.y).
  sky=mix((.254,.348,.487),(.042,.099,.238),smoothstep(.15,.78,
  ray.y)). Off-screen exit rays use compact clear-sky fit to
  dusk scattering table, blue overhead, warm solar side.
  forward=face^6, sky+=(.186,.178,.154)forward. slant=
  1-saturate(ray.y), dusk=mix((.039,.070,.161),(.218,.334,.683),
  slant^2), sky=mix(sky,dusk+(.474,.297,.192)forward,climate.x),
  sky=mix(sky,(.121,.172,.193),climate.y). tint=mix((1,.942,.81),
  (1,.543,.251),climate.x), sky+=tint*sunlight*(.62face^114+
  8.6face^9200)*(1-.99climate.y). Return mix(sky,cover,
  max(mountain,max(crown,stone))).
- Dive consumer calls valleyRim(ray,align,smoothstep(.18,.82,
  light)). Dependencies atlas, sunDir, climate supplied by
  dive shader assembly. Babylon port keeps 128-bin CPU profile
  from actual crown and ledge geometry, vec4 array uniform or
  equivalent storage, world-direction lookup. Screen-space
  skyline texture and generic mountain silhouette are banned.

### 12.22 Pool impacts, breaking fan, landings, hull light

- landings.js shared with droplet emitters. Upper right tongue
  intercepted by granite ledge. Two shorter fans leave front
  and side of ledge. Western shoulder splits lower chute, its
  landing stays index 1 for wave solver. Both ledges eject
  spray above pool. westShelf x=-9.61,y=3.03,z=-31.73,rx=.61,
  rz=.39,strength=.31. fallImpacts exact:
  index 0 x=-4.08,z=-32.68,rx=4.22,rz=1.08,strength=1,
  y=level(-32.68)+.05. Index 1 x=-7.91,z=-29.52,rx=.81,
  rz=.52,strength=.36,y=level(-29.52)+.05. Index 2 x=2.65,
  y=6.60,z=-34.36,rx=1.67,rz=.73,strength=.56. Index 3
  x=.56,z=-31.38,rx=1.23,rz=.82,strength=.38,
  y=level(-31.38)+.05. Index 4 x=4.28,z=-29.88,rx=1.02,
  rz=.66,strength=.33,y=level(-29.88)+.05. Index 5 westShelf.
  Geometry, gas measurements, pool calculation share exact
  release points. Width and thickness in fall sections are
  ellipse radii metres. sheet y=lip-.94thickness. Sections:
  (-2.48,LIP,head,3.85,.78,.31,68,44), (-8.14,LIP,head-.12,
  1.68,.42,.04,28,32), (2.65,LIP,head,2.03,.57,.27,40,30),
  (1.94,-35.07,6.99,1.03,.33,1.36,32,31), (3.36,-35.13,6.92,
  1.08,.32,1.89,34,31), (shelf.x,shelf.z,shelf.y+.19,.58,.23,
  .76,24,18), fields x,z,lip,width,thickness,vy,cols,rows.
- impact.js: carrier and slower group leave each of four pool
  impacts. Deep-water gravity dispersion for open pool.
  Short-crested waves ride solver discharge, add no volume to
  budget. Modes sheet index,wavelength,launch amplitude,
  bandwidth,phase: (0,2.81,.087,.159,2.43), (1,2.09,.043,.202,
  3.24), (3,2.38,.057,.184,5.38), (4,1.85,.044,.175,1.31).
  Position from fallImpacts index. k=2pi/L, w=sqrt(9.81k),
  dk=bandwidth*k, dw=.5bandwidth*w. Approx k,w: 2.236,4.684;
  3.006,5.431; 2.640,5.090; 3.396,5.772. Group clock is half
  carrier frequency scaled by bandwidth, deep-water group
  velocity relation.
- impactHeight(x,z,t,flow=1): zero z<=-34 or z>=-1. Band
  smooth(-34,-30,z)*(1-smooth(-12,-1,z)). Per mode r=
  sqrt(dx^2+dz^2+.25), soft core .5 m. Packet=.68+.32cos
  (r*dk-t*dw+3p). Height sum a*exp(-.09r)*packet*sin(r*k-t*w+p).
  Return h*band*sqrt(flow). GLSL calls baked with x,z,k,w,a,p,
  dk,dw at 9 decimals. fanWave radial derivative includes group
  travel and spreading loss: q=rk-wt+p, b=rdk-dwt+3p, gain=
  a exp(-.09r), amp=.68+.32cos(b), h=sin(q)amp, dh=k cos(q)amp
  -.32dk sin(b)sin(q)-.09h, return vec3(d*(dh/r),h)*gain.
  impactWave analytic band fade s=clamp(.25(z+34),0,1),
  e=clamp((z+12)/11,0,1), fade=smoothstep polynomial s times
  one minus e polynomial, gradient=1.5s(1-s)-(6/11)e(1-e).
  u=fade*u+vec3(0,gradient*old u.z,0), return sqrt(discharge)u.
  Consumers: water vertex packet+=impactWave(st,clock)*fade,
  effects height adds impactWave(q.xz,tick).z inside current
  gain, CPU crestAt packet includes fade*impactHeight(x,z,t,
  discharge). CPU and GPU same four modes.
- breaking.js uses same landings as airborne spray. Ledge
  feeds two secondary falls, does not inject foam into pool.
  Filter fallImpacts y<2, leaving indices 0,1,3,4. GLSL calls
  baked x,z,rx,rz,strength 3 decimals. spilling(downslope,
  rate,gust)=smoothstep(-.074,.207,downslope-.19rate+
  .23(gust-.5)). Front face steepens then collapses, standing
  wave underneath moving breakers translucent between bursts.
  poolFan(d,radius,force) returns surface return flow xy,
  foam source z, aerated footprint w. Upwelling at foot spreads
  sideways moving out into pool. reach=max(d.y,0), across=
  d.x/(radius.x+.57+.23reach), along=d.y/(radius.y+1.11),
  source=1-smoothstep(.15,1.28,across^2+along^2), tail=
  1-smoothstep(.03,1,.76across^2+.0118reach^2), boil=tail*
  smoothstep(-1.25,.27,d.y), push=vec2(1.96across,.83+
  .41reach)*boil, return (.47+.53force)vec4(push,source,boil).
  plungePool(st,rise,eddy): zero st.y<-34.4 or st.y>-18.
  p=st+(eddy.rb-.5)*vec2(.87,1.33), p.y-=.56rise, fan=sum
  poolFan calls, fan.xy/=max(1,fan.w), fan.zw=min(fan.zw,1),
  return fan*smoothstep(-34.4,-33.7,st.y). Eddy channels r,b
  jitter fan origin, rise shifts origin upstream. Consumers:
  water fragment and vertex plungePool with vProfile.z and
  waves.rgb, foam plungePool(s,load.a,gust.rgb). spilling
  consumers water front from plane dot hydro velocity over
  speed+.1, churn.a, waves.b; foam from negative rolling dot
  velocity over speed+.1, prior.a, gust.b.
- hull-light.js projects hull, deck, seated figure onto water
  or bottom. In water incoming sunlight bends toward vertical,
  bottom shadow shifts far less than air-only projection at
  same depth. Postprocess and above-water material share
  approximation. Dependencies hullPose vec4 and motor bool.
  localBoat(d)=vec2(dot(d,vec2(hullPose.w,-hullPose.z)),
  dot(d,hullPose.zw)). hullPose.xy boat position, zw heading
  basis. boatShade(p,light,h): absent hullPose.x>1e4 or
  dot(p,p)>144 returns 0, 12 m local radius. l=localBoat
  (light.xz)/max(.10,light.y). Look for nearest intercept
  between chine and rail, distance to rounded deck along short
  axis. scale=motor?(1,.376):(1,.236), q=p*scale, ray=l*scale,
  t=clamp(-dot(q,ray)/max(.001,dot(ray,ray)),0,motor?.342:.158),
  deck=q+ray*t, span=motor?.771:.337, soft=.078+.151h,
  d=length(deck). Motor d=mix(d,max(abs(deck.x),abs(deck.y)),
  .56smoothstep(0,.478,-deck.y)), rounded rectangle stern.
  shadow=1-smoothstep(span-soft,span+soft,d).
  seat=p+(motor?(.274,.329):(0,.105)), y=clamp(-dot(seat,l)/
  max(.01,dot(l,l)),.19,motor?1:.89), r=mix(.217,.125,
  smoothstep(.62,.87,y)), blur=soft+.075y, figure=
  1-smoothstep(r-blur,r+blur,length(seat+l*y)). Short waves
  widen penumbra under water, thin head and shoulders lose
  contrast before hull at oblique incidence. scatter=
  1-.72smoothstep(.04,1.77,h). Return max(shadow,figure*
  scatter*(1-.33smoothstep(.47,.95,y))).
- entryShade(source,light,h): h<.012 returns 0, else
  boatShade(localBoat(source-hullPose.xy),light,h)*
  smoothstep(.012,.106,h). bottomShade(point,light,h,slope):
  moving Economy path has no resolved solar ray. offset=
  point-hullPose.xy, absent hull, dot(offset,offset)>324, or
  h<.012 returns 0, 18 m radius. Level interface tangent
  sin(theta_water)/cos(theta_water), bounded shift for sloping
  facet at entry. bend=light.xz*.7502*inversesqrt(.43720+
  .56280light.y^2), offset+=h*(bend+.49clamp(slope,-.28,.28)),
  return boatShade(localBoat(offset),light,h)*
  smoothstep(.012,.106,h). Refraction ratio .7502 shared with
  bed ray. Consumers: water surface 1-.91boatShade(vHull,
  sunDir,0), bed bottom*=1-.73bottomShade(hit,sunDir,drop,
  N.xz)*(1-.76climate.y), solar entryShade and bottomShade,
  dive entryShade, launch 1-boatShade(localBoat(hit-
  hullPose.xy),lightDir,0). One analytic hull shadow model
  across surface, bed, underwater, launch. Shadow-map-only
  hull occlusion is banned substitution.

### 12.23 Waterline port, medium state, meniscus

- waterline.js: spherical port centred at eye. Ray leaves
  glass either in air or under water. First visible surface
  face gives side, even if crest bends back across horizon.
  No second scene needed. portRadius=.204 m, portSpeed=2.14
  m/s. Water main discards fragments within portRadius of
  camera while waterline active. Port is geometry and medium
  classification device, not a transparent sphere mesh.
- poolMargin(x,z)=min(z+29.4,-16-z,x+13.5,2.8-x), signed
  horizontal distance to swim corridor between shoulders of
  plunge pool, x -13.5..2.8, z -29.4..-16. Upstream limit
  leaves room for camera port in front of falling sheets.
  Test actual bed, jet envelope, rock roofs separately when
  moving camera. chuteMargin(x,z)=min(z-39,81-z,width(z)-1.65
  -abs(x-center(z))). Submerged camera can move through active
  part of local pressure tile, stay inside banks and fine
  surface mesh. Views navigation reuses both margins for swim
  permission, floor tests, bank tests, approach detection.
- portClip GLSL uniform vec3 portPlane. Wet ray can reach rock
  behind fall without crossing modeled surface. Near moving
  toe use side of glass it left. Clearance and direction can
  both be homogeneous units. Beyond splash zone trust water
  mesh on steep waves. wetToe(d,clearance,w)=clearance<.39w
  && dot(portPlane.xz,d.xz)+.204d.y+(portPlane.y+.018)
  length(d)<0. Small margin allows crest sampled between mesh
  vertices. wetRay(tag,delta,w,eye,surface): tag<.65 returns
  tag<.29. Packed underside codes below .125 and waterline
  backface .13 are wet, ordinary surface .43 is dry. Tag at
  least .65 is scene or other medium geometry. Under
  CHUTE_PORT and inRapids, port=eye+.204normalize(delta),
  return port.y<rapidLevel(port.xz). Otherwise gap=delta.y-
  (surface-eye.y)w, return gap<0 or eye.z<0 and wetToe(delta,
  gap,w). Dive and plume optics call wetRay with raw alpha,
  homogeneous delta, hit.w, eye, surface. Falls shader also
  includes portClip. Alpha tag classification is shared, no
  pass re-derives medium from depth alone.
- crest(ctx,x,z,lead): sim.sample(x,z,sample,true), return
  surfaceLevel(sim,z)+sample.wave+water.surfaceAt(x,z,sample,
  lead). setMedium(ctx,lead=0) called from sierra frame loop
  with dt as lead. eye=camera.position, h=eye.y-surfaceLevel
  (sim,eye.z). Pointer and audio need geometric side even when
  survey palette disables optical interface and postprocess.
  pool=poolMargin>0. chute=nav.chute and not game.active and
  not study.active and chuteMargin>0. ctx.chute=chute.
  wetRegion=eye.z>=159 or pool or chute. belowSurface=
  wetRegion and h<0. optics=wetRegion and view natural.
  Immersion controls use steady stage. Lens follows local
  impact waves including displacement under passing crest.
  moving=(pool or chute) and optics and abs(h)<(chute?1.4:.9)
  and water.surfaceAt exists. optical=moving?eye.y-crest(eye,
  lead):h. submerged=optics and optical<0.
  Keep both mesh faces through entire swept height of breaking
  roller, local slope and orbital shift can carry nearest crest
  across eye even when broad pressure estimate lower.
  waterline=optics and chute ? -.99<h<1.34 : abs(optical)<
  (pool?.32:.405). Lake waterline band .405 m around steady
  surface, pool .32 m around moving crest, chute asymmetric
  -.99..1.34 m around steady h.
- portPlane persistent Float32Array(3) on ctx. Moving case fit
  plane through four points around glass, ray grazing toe
  crosses close to ring even when eye under raised centre of
  short wave. r=.204, a=crest(x-r,z), b=crest(x+r,z),
  c=crest(x,z-r), d=crest(x,z+r), all with lead. p[0]=.5(a-b),
  p[1]=eye.y-.25(a+b+c+d), p[2]=.5(c-d). p.xz are negative
  radius-scaled surface slopes, p.y eye height over mean crest.
  Non-moving p[0]=p[2]=0,p[1]=optical. If submerged or
  waterline state changes, update ctx and invalidate. Camera
  near .019 in waterline, .12 otherwise, update projection
  only on change.
- throughPort(previous,target,towards,dt,radius=.204): cap
  velocity through glass, integrating partial steps so slow
  frame cannot skip clear sky to completely submerged picture.
  a=previous*towards,b=target*towards. Return target if b<=a,
  a>=radius, b<=-radius, or dt<=0. enter=max(0,(-radius-a)/
  (b-a)) fraction of step before glass. cap=max(-radius,a)+
  dt(1-enter)*2.14. Return towards*min(b,cap). Signed height
  coordinate orientation lets same limiter cross either way.
- glideThroughPort(previous,target,orientation,dt,auto):
  limit approach and departure as well as crossing. Outside
  glass convert remaining gap into time at constant
  acceleration, bring camera to port speed before entry,
  release limit gradually after exit. Floor and obstacle tests
  still win. a=orientation*previous,b=orientation*target.
  dt<=0 or b<=a returns target. pace=2.14, accel=auto?22:
  a<0?150:58. outside=abs(a)-.204. Inside glass delegates
  throughPort. duration=(sqrt(pace^2+2accel*outside)-pace)/
  accel, left=duration+dt*sign(a), limit=left<=0?
  -.204-left*pace:sign(a)*(.204+left*(pace+.5accel*left)).
  Return throughPort(previous,orientation*min(limit,b),
  orientation,dt). Kayak consumer limits camHeight-water to
  target-water, orientation -1 when submersed else 1, auto
  from diveTrack. Views consumer throughPort radius 1.09
  chute approaching, .53 approaching, default .204 otherwise.
- glassLine GLSL: waterline in alpha of resolved colour only
  while camera crosses surface. Thin meniscus magnifies
  surroundings, reflects softer filament of sky along high
  edge of film. lineTap(pos,tangent)=.38 centre+.23 each
  plus/minus tangent+.08 each plus/minus 2 tangent, directional
  tent filter, weights sum 1. Film few pixels thick even if
  transition binary coverage mask.
  meniscus(base): waterline false returns base. span=max(4.5,
  .015/px.y), stepY=(0,span*px.y), stepX=(span*px.x,0).
  Alpha taps up,dn,lt,rt, n=(lt-rt,dn-up), dot(n,n)<.002
  returns base. normal=normalize(n), bend=normal*span*px,
  tangent=(normal.y,-normal.x)*max(1.48,.22span)*px.
  Estimate signed coverage centre, sampling both sides rim
  avoids dark one-pixel staircase horizontal shot. a=lineTap
  (v+.20bend), b=lineTap(v-.20bend), c=lineTap(v), d=lineTap
  (v+.51bend), e=lineTap(v-.51bend), all tangent filtered.
  Integrate circle of confusion at glass, bright reflection and
  darker underside blend several scanlines even horizontal
  surface. wet=.50c.a+.46(a.a+b.a)+.43(d.a+e.a)+sum eight
  alpha taps v+((i-3.5)*.202)bend, wet/=10.28.
  transition=1-abs(2wet-1). l=beauty(v+(.60-1.46wet)bend).rgb,
  film=.26c.rgb+.175(a.rgb+b.rgb)+.092(d.rgb+e.rgb)+.206l,
  sky=beauty(v+1.22bend).rgb. dark=smoothstep(.20,.64,wet)*
  (1-smoothstep(.64,.98,wet)), silver=smoothstep(.025,.245,wet)
  *(1-smoothstep(.245,.535,wet)). film*=1-.64dark, film+=
  silver*(.105sky+vec3(.024,.032,.029)). Return mix(base,film,
  smoothstep(.014,.47,transition)). Lens consumer applies
  portFocus(meniscus(film))+amount*glow.
- Babylon contract: spherical port discard, alpha medium tags,
  wetRay classification, crest-fitted port plane, camera near
  switch, port speed limiter, meniscus pass are one system.
  Replacing with camera y sign test and screen-space blur
  breaks crest crossing, rock behind fall, and slow-frame
  immersion. Variants inherit same medium system.

### 12.24 Flow map array, packing, band uploads

- flow-map.js: velocity pairs, wave pairs, current load,
  and wave differences share one sampler. Unlike a 3D
  texture, a 2D array can hold 460 rows even on WebGL 2
  devices whose maximum 3D texture dimension is only 256.
  Texture array is a capacity requirement, not convenience.
- flowGLSL declares uniform highp sampler2DArray channel
  and uniform float flowTime. flowAt(uv) reads layer 0
  velocity and layer 1 surface, returns mix(vec4(velocity.xy,
  surface.xy),vec4(velocity.zw,surface.zw),flowTime).
  Result xy is interpolated velocity, z wave height, w
  turbulence. loadAt(uv) reads layer 2 with no temporal mix.
  flowSlope(uv,stepUV) reads layer 3 differences, returns
  mix(d.xy,d.zw,flowTime)*edge, where edge=clamp(.5+
  min(uv,1-uv)/stepUV,0,1) per axis. Centred differences
  commute with spatial and temporal interpolation. Clamped
  tap shortens span at outer edge, edge factor carries that
  correction into shader.
- Layer channel map exact. Layer 0: previous vx, previous
  vz, current vx, current vz. Layer 1: prior baseWave plus
  impact, prior turbulence, current wave, current
  turbulence. Layer 2: foam, depth, turbidity, flood rise.
  Layer 3: prior wave previous-column minus next-column,
  prior wave previous-row minus next-row, current wave same
  two differences. Load is current only, never interpolated.
  Both wave samples include current impulse, prior sample
  adds impact to baseWave explicitly. Difference sign is
  negative centred gradient direction, interior span two
  cells, clamped neighbour at borders. Packing does not
  normalize by cell size, consumers own scaling and axes.
- halfWriter(data,pixels) uses same truncation as Three
  toHalfFloat for finite hydraulic fields, reads float bits
  directly from existing staging buffer. bits is Uint32Array
  over data.buffer. Tables base and shift have 512 entries,
  index is sign plus exponent from value>>>23. For entry i,
  exponent=(i&255)-127, base[i]=toHalfFloat((i<256?1:-1)*
  min(65504,2**exponent)), shift[i]=exponent>15?24:
  min(24,max(13,-exponent-1)). Ten mantissa bits for normals,
  progressively fewer for subnormals, saturation at 65504,
  float subnormals flush through zero base and shift 24.
  half(value)=base[index]+((value&0x7fffff)>>>shift[index]),
  truncation toward zero magnitude, not round to nearest.
  Returned writer takes start,end ranges containing complete
  RGBA texels, steps 4, writes all four components. Table
  lookup replaces per-value DataUtils conversion in hot
  repack loops.
- flowMap(sim,renderer): nx,nz from sim.grid. linearFloat
  is renderer.extensions.has OES_texture_float_linear.
  count=nx*nz*4 elements per layer, data is Float32Array
  count*4, sixteen float32 staging values per cell. pixels
  aliases data when linearFloat, else separate Uint16Array
  same element count and toHalf packs into it. channel is
  DataArrayTexture(pixels,nx,nz,4), FloatType or
  HalfFloatType, magFilter and minFilter both LinearFilter.
  Half float path preserves linear filtering, it is the
  first-class low tier, no nearest fallback in source.
  velocity, surface, load, d are data subarrays at offsets
  0, count, 2count, 3count. previous=sim.flowHistory?.(),
  flowTime object starts value 1.
- Upload state: revision, packed, resident, acknowledged
  all start -1, firstImpact starts nz, lastImpact -1.
  Drawing may be skipped after staging a full update. Until
  Three confirms that upload, an intervening impact must
  keep all four layers. channel.onUpdate sets resident=
  packed and acknowledged=channel.version, first call adds
  webglcontextlost listener release=channel.dispose on
  renderer.domElement. Three builds new property maps on
  restoration, release old handle and disposal listener
  while context is still lost. Dispose listener removes
  context-lost listener and calls invalidate, which resets
  revision, packed, resident, acknowledged to -1 and clears
  layer updates. Next upload after invalidate is full.
- uploadBand(first,end) partial-row path. Three r180
  exposes layer updates but no partial-row array uploads.
  Use binding cache and existing handle only after complete
  draw. Different backend or unacknowledged update takes
  layer path. Returns false when end<=first, band height
  at least nz, acknowledged!==channel.version, renderer
  properties entry missing, entry.__webglTexture missing,
  entry.__version!==acknowledged, state activeTexture,
  bindTexture, or unbindTexture missing, or context has no
  texSubImage3D. On success binds TEXTURE_2D_ARRAY handle
  on TEXTURE0 through renderer state, sets UNPACK_FLIP_Y
  false, UNPACK_PREMULTIPLY_ALPHA false, UNPACK_ALIGNMENT
  channel.unpackAlignment, matching Three unpack state for
  raw unflipped array. Uploads layers 1 and 3 only, loop
  layer=1 to 3 step 2, offset=(layer*nz+first)*nx*4 typed
  elements including half precision, texSubImage3D target,
  level 0, x 0, y first, z layer, width nx, height
  end-first, depth 1, RGBA, FLOAT or HALF_FLOAT, pixels,
  offset. Finally unbinds texture even on throw. Velocity
  and load layers 0 and 2 never band upload, they do not
  change between hydraulic solves.
- upload(animate=true) sets flowTime.value=previous and
  animate ? previous.fraction : 1 before revision test, so
  temporal interpolation advances even when no repack is
  needed. animate false or no history forces current sample
  flowTime 1. If sim.revision===revision, return. Else
  revision=sim.revision, flow=sim.flowRevision??revision,
  wave and turbulence from sim.grid. Only pressure waves
  move between hydraulic solves. Repack union of old and
  new impact support, including rows that dried or fell
  below wave threshold. Bounds belong to staging buffer, so
  skipped draws and a second reader need no special case.
  first=previous?.firstImpact??0, last=previous?.
  lastImpact??nz-1, stride=4nx elements per row, changed=
  flow!==packed. begin=changed?0:min(first,firstImpact)*
  stride, end=changed?count:(max(last,lastImpact)+1)*
  stride. Stored firstImpact,lastImpact then become first,
  last for next union. Begin and end are element offsets
  inside one layer.
- Changed flow revision repacks velocity and load for all
  cells. vx,vz,foam,depth,turbidity from sim.grid, previous
  vx,vz from previous or current grid when no history.
  Per row rise=sim.surging?sim.flood.rise[row]:0, replicated
  across row. velocity gets previous vx,vz,current vx,vz.
  load gets foam,depth,turbidity,rise. Half conversion
  ranges 0..count and 2count..3count only. packed=flow.
  Impact-only upload skips this whole block, velocity and
  load staging and GPU layers stay resident.
- Surface repack runs begin..end every accepted revision.
  prior=previous?.baseWave??wave, impact=previous?.impact,
  rough=previous?.turbulence??turbulence. For cell i and
  element j=4i in range, surface[j]=prior[i]+impact?impact
  [i]:0, surface[j+1]=rough[i], surface[j+2]=wave[i],
  surface[j+3]=turbulence[i]. Difference stencil reuses
  between hydraulic ticks even while interpolation
  advances, include one neighbour beyond each end of
  centred stencil. start=max(0,begin-stride), limit=min
  (count,end+stride). Each row in start..limit uses clamped
  previous and next rows, each column clamped previous and
  next texels at x-4 and x+4 element offsets. d[j]=surface
  [left]-surface[right], d[j+1]=surface[up+x]-surface
  [down+x], d[j+2] and d[j+3] same from current wave
  component offset 2. Turbulence gets no difference
  channels. Half conversion ranges count+begin..count+end
  for surface, 3count+start..3count+limit for differences.
- Upload decision after repack: if resident===flow, GPU
  already holds current velocity and load, try uploadBand
  (start/stride,limit/stride) and return on success without
  needsUpdate, version and acknowledgement stay valid for
  next band. Band failure adds layer updates 1 and 3 only.
  If resident!==flow, clear layer updates so needsUpdate
  uploads all four layers. needsUpdate=true in both layer
  and full paths, onUpdate confirmation advances resident
  and acknowledged. Flow revision change, context restore,
  invalidate, or unacknowledged skipped draw therefore
  cannot be narrowed into band or two-layer update.
  flowMap calls upload once before returning object
  {channel,flowTime,upload,invalidate}, channel staged
  before first bind.
- Babylon contract: one 2D array texture binding in WGSL
  and GLSL, four layers, exact channel order, linear
  filtering, float32 only with linear float capability,
  half float otherwise, shader temporal mix by flowTime,
  current-only load, precomputed centred wave differences
  with edge factor. Preserve revision split between sim
  revision and flow revision, impact row union plus one
  stencil neighbour row, partial row upload of layers 1
  and 3, whole-layer fallback when partial array upload is
  unavailable, full upload when resident flow unconfirmed.
  Separate textures per field, dropping previous pair,
  interpolating load, derivative or extra-tap slope,
  nearest half sampling, and full upload every impact are
  named substitutions needing performance evidence, never
  silent simplifications. Variants inherit same flow map
  system, profile parameters do not remove it.
- Consumer bindings verified by grep. Only water.js calls
  flowMap(sim,renderer), binds channel uniform to
  field.channel and flowTime to field.flowTime object
  itself, alongside wakeMask wakeTexture. Crowns, foam,
  and rain share that channel and flowTime, no second
  flowMap allocation. Crowns also shares wavePackets,
  foam shares poolVolume and wakeMask, rain binds its own
  strip texture separately from fields.channel. One field
  instance feeds surface, crowns, foam, rain programs.
- Water consumer formulas: hydro=flowAt(uv) in vertex
  stage, hydraulic=flowSlope(uv,deltaGrid) unscaled at
  assignment, vLoad=loadAt(uv).rgb only when moving,
  flow=flowAt(centerUV).rg, fragment velocity=moving or
  vWorld.z>1 and vProfile.x>0 ? vHydro : flowAt(vGrid),
  load=loadAt(vGrid).rgb, accel=(velocity.xy-mix(before.xy,
  before.zw,flowTime))*(hold/.064). Before pair uses same
  previous-current mix convention as layer 0 and 1.
- Crowns consumer formulas: base=mix(h.x,h.z,flowTime)+f.b,
  hydro=flowAt(uv), early return energy<.02 or loadAt(uv).g
  <.15, depth channel gates crown emission at .15.
  hydraulic=flowSlope(uv,deltaGrid)*vec2(.25/bank.y,
  .5/460.)/deltaGrid. The 460 row count is binding in
  consumer scaling, not only texture capacity comment.
  Foam reads flow=flowAt(uv0), load=loadAt(uv0), advecting
  velocity flowAt(vec2(halfStep.x,halfStep.y*ratio)).xy
  plus vortices, poolSkin(cell,flowTime) and poolJet(cell,
  0,flowTime). Rain drift=advection(mix(v.xy,v.zw,flowTime)),
  current=flowAt(vec2(.5+.5*coord,sy)). Rapid-volume shader
  calls loadAt(vGrid), its program assembly must include
  flowGLSL and channel binding despite no direct import.
- halfWriter shared beyond flowMap: pool-volume packs
  sim.pool.previous into pixels and sim.pool.data into
  pixels.subarray(size) with two writers, river-level
  pack=halfWriter(staging,values). Truncating half packer
  is shared hydraulic infrastructure, Babylon port keeps
  one implementation for flow, pool volume, river level.
  Dive keeps separate flowTime uniform object, updated to
  water.volume?sim.flowHistory().fraction:1. Bubble swarm
  shares flowTime into poolJet, aerated dive declares own
  flowTime uniform for poolJet. Same fraction semantics,
  not every program shares uniform object identity.

### 12.25 Crowns, roller relief, spilling sheet

- crowns.js: short surface rollers. Hydraulic solver sets
  standing jump, staggered foam field crowds lip, individual
  lobes spill through it. Addresses belong to channel even
  as view moves. Crowns are gated hydraulic events, not
  decorative lake foam. maxRollerShift=.165/sqrt(3.72)+
  .39*1.64/2.2, about .376 m. Pressurised crest advances
  downstream and exposed film thickens, two bounded terms
  and shorter orbit set culling envelope. Water passes
  aeration?maxRollerShift:0 to reach culler.
- rollerHead(crest,energy) JS: craft only feels broad
  column, GPU also knows thickness, rise, instantaneous
  packing fraction of fine foam. crest<=.068 or energy<=0
  returns 0, else .42*smooth(0,.54,energy)*smooth(.068,.2,
  crest)*crest/sqrt(1+5.76crest^2). Water head=aeration
  and z<149 ? (low?.82:1)*rollerHead(sample.wave+packet,
  energy*fade):0.
- rollerReliefGLSL shared with water vertex shader so two
  surfaces stay in step. packing(foam): pulse=clamp(foam.a
  *.86+foam.b*5.3,-.85,.85), return 1+.36pulse+.28clamp
  ((foam.r-.56)*2.4,-.76,.84). breakerHead(crest,live)=
  .42live*smoothstep(.068,.20,crest)*crest*inversesqrt
  (1+5.76crest^2). rollerRise(crest,foam,live): breaker=
  smoothstep(.016,.18,crest), head=clamp(foam.b*.70+
  foam.a*.046+.044(foam.r-.38),-.063,.074), return .69live
  *breaker*head+breakerHead*packing. Water one branch uses
  .82rollerRise and .81rollerShift, other branch unscaled,
  both add lipFold.z and shift world.xz.
- lipFold(tile,at,time,crest,foam,live,swell,ripple):
  turbulent front folds shorter scale than hydraulic jump,
  reuse moving eddy forcing from foam filtered to vertex
  spacing, two oblique undulations travel through front
  different phases, larger wave packets intact. wet=live*
  smoothstep(.035,.158,crest)*smoothstep(.11,.67,.74foam.r
  +.49foam.g), then wet*=smoothstep(30,38,at.y)*(1-
  smoothstep(88,96,at.y)), at.y is world z, downstream
  43 cm rows cannot resolve wavelengths. wet<.008 returns
  zero. SIMPLE_SHADOW: shorter waves alias half-metre rows
  in motion, keep same speed, two already filtered samples.
  kx=(4.7,-3.68),kz=(3.62,4.51), phase=at.xkx+at.ykz-time
  *(8.56,10.66)+swell(1.7,-1.46)+ripple(2.16,1.16), amp=
  (.033,.026), grad=amp cos phase, return wet*(dot(grad,kx),
  dot(grad,kz),dot(amp,sin phase)).
  Full path gust=textureLod(tile,at*(.133,.090)-time
  *(.059,.282),1.36), kx=(8.8,-6.7),kz=(4.78,7.11), phase=
  at.xkx+at.ykz-time*(11.3,16.8)+swell(2.1,-1.8)+ripple
  (3.4,1.7), amp=(.032,.026), rim=smoothstep(.35,.92,.51
  foam.r+.35foam.g+.65foam.b+.12foam.a), dz=dot(amp,sin
  phase)+.129(gust.b-.5+.2(.44-gust.a))+.029-.062rim.
  Bound extra displacement 8 cm, bound=inversesqrt(1+
  156.25dz^2), slope=(dot(grad,kx),dot(grad,kz))+(.61,.41)
  *(.5-gust.rg), return wet*(slope*bound^3,dz*bound),
  approximate slope inside envelope, same compression
  derivative.
- rollerShift(slope,live,flow,crest,foam): orbit=.165live
  *slope*inversesqrt(1+3.72dot(slope,slope)), along=flow*
  inversesqrt(1+dot(flow,flow)), head=live*max(0,crest+.08),
  lunge=clamp(packing(foam)+.28dot(along,slope),0,1.64),
  return orbit+.39lunge*head*inversesqrt(1+4.84head^2)
  *along. Orbit bounded .165/sqrt(3.72), lunge bounded
  .39*1.64/2.2, sum is maxRollerShift culling bound.
- Address grid columns=36,rows=480,spacing=.625,origin=
  -160,visible=56,margin=4. Row centres z=-160+(j+.5).625,
  visible window 35 m, state target height 64 rows with
  margins. slots GLSL stations sampler, clock, count 36,
  start -160, pitch .625. dice(uint id) hash multipliers
  0x7feb352d,0x846ca68b,0x9e3779b9, xor shift16 twice,
  scale 1/4294967296. Hash world address and firing index,
  adjacent cells different turnover times and displacements
  every release. cycle(cell,before): id=cell.y*36+cell.x+1,
  h=dice(id), rate=2.42+.95h.x, life=1/rate, t=clock*rate
  +h.y, rolled=floor(before*rate+h.y)!=floor(t), compare
  cycle numbers at two actual clocks, age threshold alone
  can skip or double release as clock precision falls,
  age=fract(t), return dice(id+floor(t)*11777).
  source(cell,station): u=(cell.x+.5)(2/36)-1, root=
  (station.x+.894station.y*u,station.z,-160+(cell.y+.5)
  *.625). Station x centre, y half width, z level, w slope.
- Step shader includes slots, flowGLSL, rollerGLSL,
  rollerReliefGLSL. Uniforms prior,motion,foamHistory,eddy,
  section highp samplers, atlas,riverStage,windHeight,
  deltaGrid,windForce,first,previousFirst,rising,elapsed,
  previousTime, wavePackets passed for rollerGLSL.
  layout location1 out nextMotion, location0 state.
  coating(crest,foam,energy,ripple,live)=smoothstep(.025,
  .171,crest)*min(1,energy)*foam.r*(.017+.022ripple+.015
  smoothstep(-.12,.15,foam.a))+rollerRise(crest,foam,live).
  surfaceHead(q,wave,energy,ripple,live) reads channel
  layer1 at q*(1,360/460), foamHistory at q, base=mix(h.x,
  h.z,flowTime)+f.b, return base+coating(base+wave,f,
  energy,ripple,live).
- Step main: small moving window caches world-addressed
  rows, reproject slot into previous window first including
  camera cut. cell=fragcoord+(0,first-4), outside rows
  0..479 return zero. prev=cell-(0,previousFirst-4), cycle
  with previousTime gives hash,age,rolled,life. birth=
  prev.y outside 0..63 or rolled. last=birth?0:texelFetch
  prior prev. Non-birth last.w<=0 returns zero. Non-birth
  elapsed0 copies last state and motion exactly. xs=
  stations row cell.y, root=source, old motion xy or zero.
  offset=birth?(h.xy-.5)*(1.83xs.y/36,.625):last.xz+elapsed
  *old, p=root.xz+offset. Section table nearest filtered,
  interpolate own derivatives so drifting roll never snaps
  simulation row: pixel=1/textureSize(eddy), y=(p.y+200)/
  360, crossSection=section(.5,y), bank=crossSection.xy+
  crossSection.zw*((fract(y/pixel.y)-.5)*360pixel.y),
  u=(p.x-bank.x)/bank.y. Reject abs(u)>.93 or abs(p.y+36)
  <4, falls exclusion. q=(.5+.5u,y), uv=q*(1,360/460),
  hydro=flowAt(uv), speed=length(hydro.xy), energy=
  smoothstep(.17,.65,hydro.w)*smoothstep(.48,3.1,speed),
  reject energy<.02 or loadAt(uv).g depth<.15.
- Foam and eddy: foam=foamHistory(q), face-centred
  velocities e=eddy(q).xy, r=(eddy(q+(pixel.x,0)).r,eddy
  (q+(0,pixel.y)).g), delta=(r-e)/(pixel*(2bank.y,360))
  forward divergence in metres, squeeze=-delta.x-delta.y,
  drift=.5(r+e), drift.x+=dot(crossSection.zw,(1,u))
  *drift.y meander correction. velocity=(.70+.23h.z)
  *hydro.xy+.94drift, cap magnitude 8.9 by min(1,8.9/max
  (.01,length)), non-birth velocity=mix(old,velocity,1-
  exp(-16elapsed)).
  swell=atlas(p*(.023,.042)-(.016,.034)clock).b, ripple=
  atlas(p*(.053,.067)+(.013,-.087)clock).b, textureLod0,
  energy*=.43+.84swell, wave=train(p,swell)*energy from
  rollers.js, crest=hydro.z+wave.z+foam.b. hydraulic=
  flowSlope(uv,deltaGrid)*vec2(.25/bank.y,.5/460)/deltaGrid,
  hydraulic.y-=dot(crossSection.zw,(1,u))*hydraulic.x,
  across-channel head differences converted same world
  tangent as hydraulic mesh including meander. slope=
  wave.xy-hydraulic+(0,xs.w).
- Power lifecycle: activation requires exposed aerated
  ridge, once lip spills keep momentum, collapse in trough.
  Birth lip=smoothstep(.025,.198,crest+.39foam.b), air=
  smoothstep(.21,.68,.64foam.r+.53foam.g), rush=smoothstep
  (-.083,.265,-dot(slope,hydro.xy)/(speed+.1)), impulse=
  smoothstep(-.17,.42,foam.a+.104squeeze+.92foam.b),
  power=min(1,energy*1.4)*air*lip*(.30+.41rush+.56impulse),
  power*=1-smoothstep(.76,.93,abs(u)), reject power<.24.
  Existing mobile=smoothstep(-.065,.084,crest+.08foam.g),
  contact=smoothstep(.18,.58,.71foam.r+.53foam.g), returning
  tongue disappears rapidly bare water, power*=exp(-elapsed
  *(1-mobile*contact)*(13+8smoothstep(.39,.76,age))),
  reject power<.132.
  live=smoothstep(0,.54,energy), height=offset.y*xs.w+
  crest+(.038+.21hydro.w)*(swell+ripple-1), fold=lipFold
  (atlas,p,clock,crest,foam,live,swell,ripple), height+=
  coating(crest,foam,energy,ripple,live)+fold.z. SPECTRAL
  height+=.88windForce*(1-.72hydro.w)*windHeight(p/26.4).r.
  rising height+=riverStage(.5,uv.y).r.
  Hydraulic normal spans metre, fit base of live roll over
  own footprint including moving foam relief. bend=dot
  (crossSection.zw,(1,u)), across=(.18/(2bank.y),0), along=
  (-.16bend/(2bank.y),.16/360), contact x=surfaceHead(q+
  across,wave.z+.18wave.x)-surfaceHead(q-across,wave.z-.18
  wave.x) over .36, contact y=surfaceHead(q+along,wave.z+
  .16wave.y)-surfaceHead(q-along,wave.z-.16wave.y) over
  .32, same energy,ripple,live. slope=wave.xy+contact+
  fold.xy+(0,xs.w). Follow orbit intersecting displaced
  tangent with vertical through parcel, reintegrating
  horizontal offset as velocity would drift off moving
  front: height-=clamp(dot(slope,rollerShift(wave.xy,live,
  hydro.xy,crest,foam)),-.105,.14). Non-birth height+=
  clamp(last.y-height,-.065,.009)*exp(-35elapsed).
  State output vec4(offset.x,height,offset.y,power),
  nextMotion vec4(velocity,clamp(slope,-.85,.85)).
  Half-floats retain millimetre offsets, storing world z
  directly would quantise transport by centimetres.
- Vertex sheet: hullPose, immersion uniforms. Portable
  attributes parcel,velocity,style vec4. GPU state,turn
  samplers, first, slots. Flat varyings originLocal,radii,
  turnover,plane,cover,pitchAxis,sheet, coords varying.
  Default gl_Position (0,0,2,1) culled. GPU slot=
  (instanceID%36,4+instanceID/36), blob=state slot, power
  <=0 return, cell=slot+(0,first-4), root=source(cell,
  stations row)+blob.xyz, cycle clock hash age life.
  Portable blob=parcel, root=parcel.xyz, h=style.xyz,
  age=style.w, life=velocity.w.
  fade=smoothstep(.006,.193,age)*(1-smoothstep(.69,.986,
  age)), range camera distance, fade*=smoothstep(1.64,
  2.66,range)*(1-smoothstep(7.7,11.3,range))*smoothstep
  (.293,.693,blob.w), fade*=(1-immersion)*smoothstep(1.91,
  3.1,length(root.xz-hullPose.xy)), reject fade<.047.
  dynamics=turn slot or portable velocity, reject dot
  (dynamics.xy)<.04, flow normalized with max(.01,length),
  portable dynamics.zw=velocity.z*flow, slope along flow
  only. axis=normalize(flow+.75(h.x-.5)*(flow.y,-flow.x)),
  side=(axis.y,-axis.x), power=min(1,blob.w), speed=
  length(dynamics.xy), span=(.217+.347h.y)*(.83+.438power),
  slope=.942dynamics.zw+side*.117(h.z-.5), steep=
  smoothstep(.17,.67,-dot(slope,axis)).
  Ballistic release travelling frame, front apex after v/g
  seconds then falls through launch plane. height=(.063+
  .151power)*(.738+.487h.x), flight=sqrt(2height/9.81),
  along=flight*clamp(.223+.134speed+.381h.z,.726,1.37),
  front=.221+age*life/flight, skew=.51(2h.z-1), thick=
  .067+.292h.z, sheet=(front,skew,thick), fade*=1-
  smoothstep(1.84,2.46,front), reject fade<.039.
  Submerge cap before releasing or leaving near window,
  shoulder wetted root entire cycle. open=smoothstep(.056,
  .93,fade), near=smoothstep(1.892,3.484,range), ground=
  1-open*(.64+.36near), strain=smoothstep(.18,.69,abs(dot
  (slope,side))), height*=1-.46ground, along*=1-.24ground,
  span*=max(.51,1-.32ground-.23strain), sink=.090+.139
  steep+.32smoothstep(1.326,2.142,front)+.426ground+.056
  strain, fade=sqrt(fade), pitchAxis=((h.z-.5).79,.155-.16
  steep), root.y-=height*sink.
  coords=position, y remapped low=.30sink to high=1.224,
  z=min(z,front+abs(skew)+.712), z=max(z,-.103+.45low),
  z=min(z,2.103-.45low). within=(span,along)*(coords.x,
  coords.z-.55)+pitchAxis*height*coords.y, offset=side
  *within.x+axis*within.y, world=root+(offset.x,height
  *coords.y+dot(slope,offset),offset.y).
  Manual directional shadow sun=1, inside shadow frustum
  sun=.17+.83step(p.z+bias,unpacked depth). eye=camera-root,
  vertical=eye.y-dot(slope,eye.xz), flatEye=(dot(eye.xz,
  side),dot(eye.xz,axis))-vertical*pitchAxis, originLocal=
  (flatEye.x/span,vertical/height,flatEye.y/along+.55),
  radii=(span,height,along,age), turnover=(h.xy*4.1,front,
  6.283185h.z), plane=(axis,slope), cover=(power,fade,sun,
  sink), fog vertex.
- Fragment analytic sheet: atlas,frothMap,climate,sunDir,
  projectionMatrix uniforms. roots(a,b,c) solves A t^2+2B t
  +C<=0, discriminant b*b-ac, negative returns (9e5,-9e5),
  q=-b+(b<0?1:-1)sqrt(k), line=q/max(1e-7,a), near=c/
  clamped q sign, sorted roots, product roots keeps full
  precision vertical rays and grazing angles.
  Sheet difference of two convex paraboloids, clipped by
  travelling front, sheared frame one unit per flight to
  apex, evaluate pixel footprint before discard. ray=
  coords-originLocal, inv=inversesqrt(max(1e-6,dot(ray))),
  d=ray*inv, dx=dFdx(coords)*radii.xyz, dy likewise,
  span2=min(dot(dx),dot(dy)). q=coords-(0,1,1), bend=.726
  +.075turnover.x, g=(bend,1). Project lip band onto section
  perpendicular ray, no seams faces, lose perturbation down
  span rather than cross section fold. sx=q.x-dot(q,d)d.x,
  facing=1-d.x^2, band=sx*(3.61+.947turnover.x,9.68+.62
  turnover.y,21.14)+turnover.w*(1,2.41,3.14)+turnover.z
  *(.351,-1.13,1.57), folds=sin(band), cave=facing*(.115-
  dot(folds,(.066,.049,.028))), phase=facing*dot(folds,
  (.18,-.102,.047)), q.y+=cave.
  Top A=dot(g*d.xz,d.xz), B=.5d.y+dot(g*q.xz,d.xz), C=q.y+
  dot(g*q.xz,q.xz)-.185, top=roots(A,B,C), discard empty.
  Clip curved=.105+.092turnover.x,r=.31,a=rA+curved d.x^2,
  b=rB+.5(d.z-d.x sheet.y)+curved q.x d.x,c=rC+coords.z-
  sheet.x-sheet.y coords.x+curved q.x^2-phase, clip=roots
  (a,b,c), entry=max(top.x,clip.x), exit=min(top.y,clip.y).
  Thick root feeds hollow tip forward shoulder: u=q.z-.225,
  thickness=.19+sheet.z,a2=2.33,a3=.54, airSpace=roots
  (A+a2d.z^2+a3d.x^2,B+a2u d.z+a3d.x q.x,C+thickness+a2u^2
  +a3q.x^2), underside entry inside airSpace moves entry to
  airSpace.y, else exit=min(exit,airSpace.x), discard empty.
  p=coords+d*entry, discard p.y<0 or abs(p.x)>.916.
  side=p.x,travel=p.z,lip=sheet.x+sheet.y side-curved
  side^2+phase,toRim=lip-travel,edge=1-smoothstep(-.019,
  .201,toRim), shell=1.185-p.y-cave-(travel-1)^2-bend
  side^2, front=clamp(sqrt(max(0,B*B-AC)),0,1), lod=.5log2
  (max(.0001,65536span2)/(front+.14)).
  Material coordinate departing sheet and rolling rim:
  s=side,t=travel-turnover.z+.65shell-.148p.y, slope=sin
  ((4.61+1.91turnover.x)s+turnover.w+.59t), deform=.86slope
  +.53folds.y+.38sin(29.1s+3.13t), uv=turnover.xy+(s radii.x
  +.029sin(4.7t+turnover.w),t radii.z+.025deform+.043
  (travel-1)abs(travel-1)). swirl=atlas(uv*(1.03,.98),lod
  +.20), bubbles=froth(uv*(.917,1.01)+.084swirl.rg,lod+.754).
  Front tongue exposes vertical section, second projection
  strand=mat2(.83,-.558,.558,.83)*(s radii.x,t radii.z-.52
  p.y radii.y), grain=atlas(strand*(3.94,3.16)+.19bubbles.rg
  +turnover.xy,lod+1.31). foam=dot(bubbles.rgb,(.24,.39,
  .37))+.431(swirl.b-.5)+.93(grain.b-.5)+.38(grain.a-.437).
  depth=(p.y-cover.w)radii.y, wide lip meets next wave
  beyond local slope samples, wet flanks over 8 cm lipFold
  relief: wetEdge=.08smoothstep(.16,.29,abs(s)radii.x),
  lower=smoothstep(-.054,.062,depth-wetEdge+.015deform+.078
  (grain.b-.5)), tear=.106radii.w+.295(1-cover.x)smoothstep
  (.37,.803,radii.w), fingers=.19deform+.47(swirl.r-.5)+.39
  (grain.a-.43), ragged=foam+.66fingers+.179cover.x-tear
  -.253s^2-.048edge+.036, density=smoothstep(.135,.570,
  ragged+.118(1-edge)), alpha=lower*smoothstep(.31cover.w,
  .155+.31cover.w,p.y)*cover.y*density, border=exit-entry,
  alpha*=smoothstep(.051,.541,border+.52fingers+.76
  (grain.b-.55))*(1-smoothstep(.669,.91,abs(s))), discard
  alpha<.015.
  Analytic depth ratio=1+entry*inv, gl_FragDepth=.5+.5
  (-projection[2][2]+projection[3][2]*gl_FragCoord.w/ratio),
  entry surface depth, not proxy triangle depth.
  Normals noise=-facing*dot(cos(band),(.28,.32,.35)), topN=
  (2bend s+noise,1,2(p.z-1)), rimN=(2curved s-sheet.y,0,1)
  +topN*r, capN=underside?-topN-(2a3s,0,2a2(travel-1.225))
  :topN, local=(mix(capN,rimN,.88edge)+(.45slope,-.24
  deform,.19deform))/radii.xyz, local.y-=dot(pitchAxis,
  local.xz), nXZ=plane.xy*local.z+(plane.y,-plane.x)
  *local.x-plane.zw*local.y, broad=normalize(nXZ.x,local.y,
  nXZ.y), n=normalize(broad+3.14(grain.r-.5,.44(swirl.g-.5),
  grain.g-.5)).
  exposure=max(0,dot(n,sunDir)), skin=smoothstep(-.34,.8,
  .71n.y+.26exposure+.42(swirl.b-.45)), veins=smoothstep
  (.132,.708,foam+.212skin-.108radii.w), dark gap under
  projecting lip follows cavity, multiply-scattered thick
  froth softens self-shadow: shade=1-smoothstep(.12,.81,
  edge+.38skin+1.2(bubbles.g-.44)), shadow=(underside?.914
  :.41)*shade*smoothstep(.51,1.03,travel), shadow*=1-
  smoothstep(1.55,2,travel), light=.329+.652skin+.25
  exposure+.38bubbles.b+.33grain.a+.97smoothstep(.615,.865,
  grain.b+.32(swirl.r-.5)), air=mix((.095,.193,.214),(.967,
  1,.957),veins*(.55+.45skin)), air=mix(air,(.029,.095,.106)
  +.088foam^2,shadow), lit=mix((.13,.22,.25),(.92,1,.99),
  cover.z sun), lit*=mix(1,(1.16,.85,.68),climate.x)*mix
  (1,(.68,.75,.79),climate.y), colour=lit*light*air, alpha,
  then tonemapping, colorspace, fog fragments in order.
- GPU history: stations table Float32 4*480, each row
  center(z),width(z),level(z),level(z+.5)-level(z-.5),
  DataTexture 1x480 RGBA float needsUpdate. Target height
  visible+2margin=64, options depthBuffer false, HalfFloat,
  count2 MRT, nearest min/mag, two targets ping-pong.
  fields first,state,turn,stations,clock assigned for
  vertex. Material Curl dynamics depthTest false depthWrite
  false, SPECTRAL define only windHeight value present,
  uniforms first,previousFirst,previousTime,prior,motion,
  elapsed,stations,clock,atlas,eddy,section,windHeight,
  windForce,channel,flowTime,wavePackets,foamHistory,
  riverStage,rising,deltaGrid, fullscreen plane, plain
  camera. shape.instanceCount=36*56=2016.
  advance(start,dt,time,fresh): previousFirst=fresh?-1000
  :first.value, first=start, previousTime=time-dt, elapsed
  =dt, prior=a.texture,motion=a.textures[1], render plane
  into b, restore old target, swap a,b, state=a.texture,
  turn=a.textures[1]. World-addressed reprojection handles
  window scroll and camera cut, margins absorb shift.
- Portable path: smaller set same world-space rolls for
  Economy and devices without float attachments, coarse
  flow and transported hydraulic foam replace two fine-grid
  samples, only live lobes reach GPU. nx=12,capacity=
  visible*nx/2=336,total=rows*nx/2=2880, seeds rand(6035)
  length2total rate/phase, ticks Float64 capacity, data
  Float32 capacity*12, InstancedInterleavedBuffer stride12
  DynamicDraw, attributes parcel,velocity,style vec4 at
  offsets0,4,8. Layout parcel xyz power, velocity vx vz
  slope life, style hash xyz age.
  advance rows even-aligned start to start+visible step2,
  i0..11,id=row*nx/2+i,slot=id%capacity, rate=2.42+.95
  seed rate,t=time*rate+seed phase,n=floor(t),tick=total
  *(n+1)+id,birth=fresh or ticks[slot]!=tick. Birth rand
  seed imul(tick,0x5112df31), z=origin+(row+2r)spacing,
  x=center(z)+width(z)*.86*(2(i+r)/nx-1), power0, style
  three r values. Existing power0 skip, else advect x,z by
  dt velocity. sim.sample(x,z,p,true), reject depth<.15,
  turbulence<.28, foam<.23, abs(z+36)<4. speed=hypot(vx,vz),
  h=p.wave+crestAt(x,z,p,0,1), y=level(z)+h+surging stage.
  Birth power=smooth(.018,.21,h)*smooth(.29,.75,foam)*
  smooth(.8,3.1,speed), existing power*=exp(-dt*11*(1-
  smooth(-.084,.12,h))), reject power<.18 or speed<.62.
  drag=min(.70+.23style.z,8.9/speed), birth or dt>0 slope=
  birth?-.11:clamp((y-old y)/(speed dt),-.85,.85), life=
  1/rate, store y,power,velocity=drag*(vx,vz),age=t-n,
  compact copy 12 floats live only, instanceCount=live,
  buffer needsUpdate when live. Portable thresholds and
  decay differ GPU path by design, same roll sheet vertex
  and fragment with PORTABLE define.
- makeCrowns(ctx,uniforms,foam,group,crestAt): instanced
  proxy ring y,z pairs (0,-.109),(.3,-.109),(1,.492),(1,
  1.508),(.3,2.109),(0,2.109), x=-.92 and .92 each ring,
  quads between rings wrap, cap triangles from first ring
  for middle rings. Tangents to top face bound every launch
  angle and lip width. Fields merge lights and fog uniforms,
  sunDir,climate,atlas,frothMap,hullPose shared, immersion
  own 0. gpu=!!foam?.eddy selects history, else portable
  with ctx.sim and crestAt. Skin material Curl film,
  transparent, depthWrite false, FrontSide, forceSinglePass,
  custom blending SrcAlpha,OneMinusSrcAlpha colour, alpha
  Zero,One so destination waterline alpha preserved, fog
  and lights true. Mesh Spilling rollers, frustumCulled
  false, receiveShadow true, renderOrder11, visible false,
  added group.
  update(time): start=floor((eye.z-origin)/spacing)-
  visible/2, mesh hidden first. split=ctx.chute and
  ctx.waterline, immersion=split?1-smooth(-.32,.008,
  portPlane[1] or0):0, crossing waves leave parts of port
  in air, wait entire sphere cleared interface suppress
  lips. Return hidden when view not natural, split
  immersion>.953, non-split submerged or waterline, game
  active lake, start>=rows, start+visible<=0, or abs(eye.y
  -level(eye.z))>18. Past row window brightest tongue fails
  vertex fade. Advance only time or start changes, lag=
  time-previous, fresh=previous<0 or lag<0 or lag>.11,
  advance(start,fresh?0:lag,time,fresh), visible=
  instanceCount>0. clear sets previous=-1, next update
  fresh birth all.
- Babylon contract: world-addressed 36x480 slot field,
  visible 56-row window, MRT half-float state and motion
  or portable CPU compaction, shared rollerRelief with
  water vertex, analytic paraboloid sheet with entry depth,
  flat varyings, instance index, manual shadow sun, fog,
  tonemap, colorspace order, renderOrder11, destination
  alpha preserved. WGSL MRT, flat interpolation, frag depth
  are named equivalents. Sprite, textured quad, CPU update
  of all 17280 slots, or decorative crowns on calm lake are
  banned substitutions. Energy, depth, power, row window,
  immersion, hull, range gates decide existence. Variants
  inherit gates, profile energy may change incidence, not
  remove sheet or relief system.

### 12.26 Roller packets, train derivative, pace

- rollers.js: finite trains crossing standing hydraulic
  jump. Shoal determines where waves break. New groups
  continually run through region, incidence, phase speed,
  wavelength varying independently. Squared-sine envelope
  and first derivative both vanish as each group enters
  and leaves pool. groupCount=6, lifetime=3.28 s, period=
  lifetime/6=.5466667 s. Six groups overlap, new group
  every period, oldest expires at lifetime.
- makePackets state: value Float32Array 24, six vec4
  packets. ahead Float64Array same length for look-ahead.
  pace value [0,0,0]: current phase speed m/s, correction
  to drift coordinate m, instantaneous rate m/s. Look-ahead
  must not edit them. cache Array 7, clock0, leadTime-1,
  speed1. Seven cache slots hold six live groups plus
  neighbouring group reached by look-ahead or rollover.
- group(id): cache index positive modulo7, miss generates
  deterministic rand seed (imul(id,0x4f1bbcdc) xor
  -1204921)|0. Random draw order binding. sign=id odd?1:-1,
  kx=sign*(.38+1.05r), kz=1.38+1.92r, frequency=1.03+
  1.12kz+1.88r, seed=r*6.28318531, amplitude=(.062+.044r)
  *sqrt(2.15/kz). Incidence sign alternates group id,
  kx magnitude .38..1.43, kz1.38..3.30, z wavelength about
  4.55..1.90 m, frequency about2.58..6.61 rad/s, longer
  waves larger amplitude through sqrt(2.15/kz). Cache stores
  id,kx,kz,frequency,seed,amplitude.
- populate(array,time): base=floor(time/period), groups
  i0..5 use id=base-i, age=time-id*period, youngest age
  0..period, oldest 5period..lifetime. Packet vec4 is
  kx,kz,seed-age*frequency,amplitude*sin(pi*age/lifetime)
  ^2. Phase anchored group birth seed, not whole clock
  times frequency. Envelope and derivative zero both ends.
  Only populate into live value computes pace: power=
  envelope amplitude^2, slope+=power*kz^2, flux+=power*kz
  *frequency, pace[0]=speed*flux/slope. Single downstream
  speed for foamy skin, minimise squared phase drift of
  principal waves weighting instantaneous power, fading
  trains contribute smoothly. Weighted phase speed, weights
  power*kz^2. Ahead populate never changes pace.
- uniform object wraps live Float32Array value. advance
  (dt,flow): speed=.88+.12flow, clock+=dt*speed, before=
  pace[0], populate(value,clock). Changing velocity times
  whole simulation clock would move late wave metres on
  single frame. Integrate excess over1.786 m/s carrier,
  offset returns zero1.37 s time scale, taper zero reach
  ends. rate=.73,drift=1.786, pace[1]+=((before+pace[0])
  *.5-drift-rate*pace[1])*(-expm1(-rate*dt)/rate), exact
  exponential step using average pace across frame.
  pace[2]=pace[0]-drift-rate*pace[1]. Initial advance(0,1)
  populates clock0, offset stays0, rate pace minus drift.
  Water advances packets(dt,params.flow), binds wavePackets
  packets.uniform and rollerPace packets.pace.
- height(x,z,swell,lead=0) JS parity path: lead0 reads
  live value. Nonzero lead uses ahead Float64Array at
  t=clock+speed*lead, repopulates only t!==leadTime, sets
  leadTime=t, does not edit live value, pace, or clock.
  Sum six groups arc=(x*kx+z*kz)*.136+.63*phase, shift=
  sin(arc), s=sin(x*kx+z*kz+phase+2.15swell+.71shift),
  h+=packet.w*(.91+.37shift)*(s+.109*(2s*s-1)). Slow arc
  envelope modulates amplitude .54..1.28 factor and warps
  phase .71shift, swell warps phase2.15, second harmonic
  term .109(2s^2-1). Water surfaceAt adds energy>.0001?
  energy*packets.height(x,z,swell,lead):0.
- rollerGLSL uniform vec4 wavePackets[6]. train(st,swell)
  static derivative packet envelope and second harmonic,
  caller folds separate texture roughness into shading
  normal. r=0, each w: q=dot(st,w.xy), arc=.136q+.63w.z,
  shift=sin(arc), ca=.136cos(arc), angle=q+w.z+2.15swell
  +.71shift, s=sin(angle), h=s+.109(2s^2-1), k=cos(angle)
  *(1+.436s)*(1+.71ca), a=.91+.37shift, r+=w.w*vec3(w.xy
  *(k*a+h*.37ca),h*a). Return xy exact spatial gradient,
  z height. Derivative includes second harmonic .436s,
  phase warp .71ca, amplitude envelope .37ca. JS height
  and GPU train z must agree for same packets and swell.
- Consumers: water packet=energy>.0001?train(st,swell.b)
  *energy:0. Crowns wave=train(p,swell)*energy after own
  energy and depth gates. Effects roll=energy>.0001?
  train(q.xz,swell).z*energy, binds wavePackets from
  ctx.water packetUniform. Foam copies live packets into
  older and sample arrays, binds own wavePackets sample
  uniform so foam history can time-shift without editing
  water packets, rolling=train(s,swell)*strength*(.43+
  .84swell). One packet source, copied samples only where
  consumer needs different time.
- Babylon contract: six vec4 uniform array in WGSL and
  GLSL, deterministic group generation and draw order,
  seven-entry cache, Float64 look-ahead, pace exponential
  integration, JS height parity with GPU train. Flow scales
  packet clock .88+.12flow and pace, consumer energy gates
  where shoal breaks. Replacing finite trains with endless
  sine, random per-frame groups, clock*frequency phase, or
  height without analytic gradient breaks entry, exit,
  foam pace, crown crest, and surfaceAt agreement.
  Variants may scale consumer energy, packet system itself
  stays shared.

### 12.27 Foam history, eddy layer, banded solve

- foam.js: persistent sub-cell water detail moving river.
  Transport froth, entrained air, small-amplitude relief
  finer grid than sediment solver. Foam has no mass
  feedback into that solver. end=160, extent=end-ZMIN,
  wave speed c=.94, tick=1/60. filmRestore=.44, airRestore
  =.53*filmRestore=.2332. Undo part variance bilinear
  departure sample, coefficients up to1/2 contract every
  constant-velocity Fourier mode.
- Pool constants same grid and cavity model as poolAir in
  plunge.js, convert top layer gas loading equivalent
  volume atmospheric pressure. inletSpeed=sqrt(9.81*
  poolGrid.dx) fixed4, halfLayer=.5poolGrid.dy,
  travelLimit=(halfLayer/poolGrid.dx)^2, arrivals=(.75*230
  *(1+1000*9.81*halfLayer/101325)/12.8) fixed1. Values are
  baked into shader strings at module load.
- makeFoam(ctx,uniforms,volume): low nx96,nz1440,reach59.
  High nx240,nz2880,reach96. Return null without renderer
  setRenderTarget or EXT_color_buffer_float. Targets
  renderTarget depthBuffer false, HalfFloat, count low1
  high2, high second texture RGFormat eddy. Two ping-pong
  targets, fresh true,timeBalance0,lastClock-1. Both targets
  keep original world coordinates, swap remembers rows
  clearing if window shifted, start full targets first
  readback defined borders: aLo,bLo0,aHi,bHi nz.
  band is uniforms.foamBand.value or new Vector2, water
  initial foamBand (-232,192). rowLimits Vector4.
  Section table nz rows, z=ZMIN+(j+.5)extent/nz, values
  center(z),width(z),center(z+.5)-center(z-.5),width(z+.5)
  -width(z-.5), DataTexture1xnz RGBA float. previous,step
  tick,clock0,reset true,eddyState null, eddy null low or
  value object high. packets=uniforms.wavePackets.value,
  older and sample slices, own wavePackets sample, peak0.
- Material defines ECONOMY low, else PLUNGE when volume,
  else none. Uniforms wavePackets,peak,eddyState,floatPair,
  previous,stepSize,clock,reset,rowLimits,section,
  poolVolume,channel,flowTime,wakeMask,atlas,frothMap.
  Depth write/test false, fullscreen plane. Fragment
  includes rollerGLSL, rockWakeGLSL, breakingGLSL, flowGLSL,
  poolVolumeGLSL only PLUNGE. Non-economy eddyState sampler
  and layout location1 out vec2 eddyOut. pixel=(1/nx,1/nz),
  dz=extent/nz, meters=extent, ratio=extent/(ZMAX-ZMIN),
  waveSpeed=.94. State channels r film, g entrained air,
  b relief height, a relief rate. Eddy rg transverse and
  downstream face velocities.
- Step main clears eddyOut zero, also abandoned rows and
  local seeds. Frag row outside rowLimits.z..w writes zero
  and returns, clear rows left behind target previous use
  same draw, no texture work even first pass. uv0=(v.x,
  v.y*ratio), flow=flowAt(uv0), tke=flow.w, load=loadAt
  (uv0), wet=smoothstep(.013,.16,load.g depth). xs=section
  (.5,v.y), u=2v.x-1 signed cross-stream, dx=2xs.y*pixel.x,
  s=(xs.x+u*xs.y,meters*v.y+ZMIN) world. Iso-u position
  changes width and meander. gust=atlas(s*(.133,.090)-
  clock*(.059,.282)), vortices=(gust.g-.5,.5-gust.r)
  *(1.27,1.10)*tke, bend=xs.z+xs.w*u.
  Midpoint departure halfStep=v-.5step*((flow.x-bend*
  flow.y)/max(2,2xs.y),flow.y/meters), vel=flowAt
  (halfStep.x,halfStep.y*ratio).xy+vortices.
  pool=plungePool(s,load.a rise,gust.rgb), seeding=s.
- PLUNGE pool coupling: emerging,cloud0, cell=poolUV(s),
  inside cell.y0..1 weight=poolWeight(cell)*smoothstep
  (.10,.43,depth), pool.xy*=1-weight, section texture
  already projected top current, remove matching analytic
  push. Rising plumes burst interface feed old film.
  stream=poolSkin(cell,flowTime), gas=poolJet(cell,0,
  flowTime), exclude connected cavity descending inlet,
  top cell averages velocities both faces. inlet=clamp
  ((stream.w-2gas.y)/inletSpeed,0,1), down=max(0,-gas.y),
  cavity=.18inlet*down^2/(down^2+9.81poolGrid.dy), a=max
  (0,(gas.a-cavity)/(1-cavity)). Projected bubble area per
  1/12.8 s film renewal, both classes slip/radius near230
  per s, gas per water a/(1-a) times hindered slip sqrt
  (1-a) gives a/sqrt(1-a) before overlap: voids=1-exp
  (-arrivals*a*inversesqrt(max(.05,1-a))).
  Sample breakup upstream bubbles rose from, trace half
  layer down large bubble slip, limit horizontal travel
  one pool cell: rise=.23+max(0,stream.w), travel=
  inversesqrt(rise^2+travelLimit*dot(gas.xz,gas.xz)),
  seeding-=weight*halfLayer*travel*gas.xz. boils=
  smoothstep(.025,.61,stream.w), submerged light return
  persists lull upwelling, fraction cloud bubble film:
  cloud=weight*voids, emerging=cloud*(.097+.77boils),
  pool.w=mix(pool.w,max(.38pool.w,voids*(.39+.38boils)),
  weight).
  vel+=pool.xy*wet.
- Moored float collar: floatPair holds two float centres
  xy,zw. Only abs(s.y-floatPair.y)<3, choose centre by
  s.x midpoint, r=s-centre,d=length(r), d<.76 potential
  flow circular cylinder cancels normal component shell,
  blend river within76 cm. normal=r/max(.001,d),
  obstruction=min(1,.0361/max(.00001,d^2))*(1-smoothstep
  (.38,.76,d)), toward=dot(vel,normal), collar=(1-
  smoothstep(.03,.194,abs(d-.195)))*smoothstep(.6,3.2,
  length(vel)), vel+=obstruction*(vel-2toward*normal),
  vel*=smoothstep(.06,.196,d).
- Departure back=v-step*((vel.x-bend*vel.y)/(2xs.y),
  vel.y/meters), check actual departure including plunge
  current. seed=reset or back.y outside rowLimits.x..y,
  new or uncovered rows same local seed fresh solve.
  prior=seed?0:previous(back). wake=rockWake(wakeMask
  (uv0+(gust.rg-.5)*(.015,.00087)),load.a), speed=
  length(vel), noise=frothMap(seeding*(.211,.154)-.16clock
  *(.37,1.7)+.083gust.rg), strength=smoothstep(.17,.71,tke)
  *smoothstep(.46,3.35,speed). rolling0, strength>.001
  swell=atlas(s*(.023,.042)-clock*(.016,.034)).b. Economy
  only train trig when flow.z+prior.b+peak*strength*(.43+
  .84swell)>.0449, only use rolling gated jump, if six
  packets peaking together cannot activate skip trig.
  rolling=train(s,swell)*strength*(.43+.84swell).
  crest=flow.z+rolling.z+prior.b, front=spilling(-dot
  (rolling.xy,vel)/(speed+.1),prior.a,gust.b), jump=
  smoothstep(.045,.267,crest)*strength, ejection=max
  (wake.g*.45,wake.r*.89)*smoothstep(.11,1.8,speed),
  impact=pool.z*(.77+.42gust.b), fold=max(impact,.81collar,
  ejection,jump*(.29+.88front)).
  Seed output film=max(fold*.77,load.r*(.16+.44noise.r)),
  vec4(clamp(film*wet,0,1),clamp(.64load.r*wet,0,1),0,0).
- Relief wave: neighbours left,right,above,below previous
  at back plus/minus pixel. lap=(left.b+right.b-2prior.b)
  /dx^2+(above.b+below.b-2prior.b)/dz^2. Massless wavelets
  emitted splashes, smallest cells stability cap two-axis
  stencil limit=.81/(step^2*(1/dx^2+1/dz^2)), c2=min
  (.94^2,limit). impulse=(noise.r-.5)*(.73strength+fold
  *1.61)+.656fold*(noise.b-.5)+pool.w*(1.38(noise.g-.5)
  +1.08(gust.b-.5)). accel=c2lap+impulse*13.7-54prior.b.
  exchange0, activeJet=smoothstep(.16,.29,depth)*min(1,
  strength+ejection+pool.w).
- Non-economy eddy layer: thin layer rides bulk current,
  transverse and downstream velocities left and upstream
  faces m/s. eddy=eddyState(back).rg, across=+x neighbour,
  along=+y neighbour, gx=(across-eddy)/dx,gz=(along-eddy)
  /dz, div=gx.x+gz.y, stretch=gx.x-gz.y, shear=stretch^2
  +4gx.y*gz.x, squared strain minus squared vorticity,
  cross derivatives offset half cell, local estimate only.
  layer=.154,drag=.942, forward divergence backward
  pressure gradient same five-tap Laplacian, share Courant
  cap c2: pressure=min(4.9,(limit-c2)/layer), slope=
  (prior.b-left.b,prior.b-above.b)/(dx,dz), kick=29*(.52
  strength+1.18fold)*vortices-5.3rolling.xy, kick.x-=
  bend*kick.y, eddyOut=wet*clamp(drag*eddy+step*(kick-
  pressure*slope),-1.55,1.55), exchange=layer*(step
  *pressure*lap-drag*div).
  Rotation depresses surface boil, strain raises rim,
  steepen restoring relief near storage cap. accel+=13.7
  *(1.45strength+2.58fold)*(gust.b-.5), non-economy
  accel+=activeJet*clamp(.26shear,-5,5), accel-=255*
  smoothstep(.043,.13,abs(prior.b))*prior.b.
- Departure restore: linear backtracing spreads parcel
  variance f(1-f) each direction, f fractional texel index,
  cancel most second-order error film, less air. Compute
  before eddy displacement, pressure and face velocities
  original taps. fraction=fract(back/pixel-.5), blend=.44
  fraction*(1-fraction), restore=blend.x*(2prior.rg-left.rg
  -right.rg)+blend.y*(2prior.rg-above.rg-below.rg).
  Non-economy move film and air mean face velocity after
  bulk backtrace, bounded upwind reuses taps: shift=.5step
  *(eddy+(across.x,along.y))/(dx,dz), shift/=max(1,abs
  shift.x+abs shift.y), donorX=shift.x>0?left.rg:right.rg,
  donorZ=shift.y>0?above.rg:below.rg, prior.rg+=abs
  (shift.x)*(donorX-prior.rg)+abs(shift.y)*(donorZ-prior
  .rg). prior.rg=clamp(prior.rg+restore*(1,.53),0,1).
  rate=(prior.a+step*accel)*exp(-step*4.9), surface=
  clamp(prior.b+(rate+exchange)*step,-.097,.107)*wet.
- Film and air residence: two residence times, air clouds
  persist below surface after large bubbles broken apart,
  compression replenishes streaks coherent foam, high shear
  stretches filaments. breaking=fold*(.55+.84noise.g),
  ridge=smoothstep(.012,.058,prior.b)*smoothstep(.28,3,
  -lap), breaking+=.35activeJet*ridge, birth=smoothstep
  (.16,.88,breaking+strength*(noise.r-.4)*.41), returnAir=
  pool.w*(.42+.41noise.g), entrain=min(1,max(pool.z,
  returnAir,.74jump,.42tke^2,fold)). PLUNGE birth=max
  (birth,emerging*smoothstep(.18,.82,noise.g+.33(gust.b
  -.5))), entrain=max(entrain,cloud).
  Surface film convergence packs bubbles open fraction,
  material rise short wave estimates convergence, surface
  boils clear centres gather bubbles moving rims atlas
  alpha. mobile=strength*smoothstep(.16,.28,depth)*(1-max
  (pool.z,pool.w)). Economy strain=10(surface-prior.b)+
  step*22(.43-gust.a). Full strain=4(surface-prior.b)+step
  *(12(.43-gust.a)-4.8div), resolved convergence replaces
  part rise and rim proxy. packedFilm=prior.r+prior.r
  *(1-prior.r)*mobile*clamp(strain,-.65,.65), full
  packedFilm*=1-step*mobile*.59*smoothstep(.55,7,shear).
  Fine bubbles survive longer outward aerated flow foot
  falls, resume normal decay outside fans: film=
  packedFilm*exp(-step*(.93+.87noise.b)*(1-.76pool.w)),
  film+=(1-film)*(1-exp(-step*12.8birth)).
  air=mix(prior.y,.25(left.g+right.g+above.g+below.g),.14).
  Dense newly entrained pocket larger faster-rising bubbles,
  after escape finer population clears slowly, rise time
  depth mixing over slip: before=air, slip=mix(.058,.23,
  smoothstep(.20,.64,air)), mixingDepth=clamp(.30depth,
  .06,.22), air=mix(air,entrain,1-exp(-step*(entrain>air?
  7.1:slip/mixingDepth))), film+=(1-film)*.45max(0,before
  -air). Output vec4(clamp(film*wet,0,1),clamp(air*wet,0,1),
  surface,clamp(rate*wet,-1.85,1.85)).
- lakeOnly culling: perspective camera only, update world
  matrix parents, projection offsets, roll, pad stage
  subpixel jitter. Eye z must exceed end+2=162. Padded
  frustum corners sx=1+1/canvas width, sy=1+1/height,
  rays through inverse projection and camera direction.
  All ray.z>.01 means every padded perspective cone point
  downstream, return true. Detail and last derivative tap
  fade z158.925 high,159.05 economy, extra room wave
  displacement and mesh interpolation. Channel in frame
  exception distant LOD low chase only: game active lake,
  boat z>193, eye z>193, projection scale0..2.05, inlet=
  level(160)+stage(160), abs(eye.y-inlet)*scale*.5<.06
  *(z-160), inlet-horizon separation under6 percent frame.
- selectBand: default band ZMIN-32..192, non-perspective
  returns192. Eye outside ZMIN-96..256, scale<=0, or
  non-finite eye.y returns full. altitude=abs(eye.y-level
  (eye.z)), near=1-max(smooth(9,24,altitude),smooth(2.1,
  2.75,scale)), tall overlooks and telephoto resolve distant
  foam, widen gradually zoom never switches entire river
  one tick. band.x+=(z-reach-band.x)near, band.y+=(z+reach
  -band.y)near. Surface detail full weight32 m inside each
  edge, zero12 m inside, virtual edges continuous real rows
  clip texture. Water detail d=min(z-foamBand.x,foamBand.y
  -z), samples foamHistory uv0*(1,460/360).
  near>0 padded rays lo,hi ray.z. Low band.x+=(reach-35)
  *near*smooth(.08,.37,lo). upriver=near*smooth(.08,.37,
  -hi), band.y-=(reach-35)upriver. All padded rays upriver,
  downstream strip behind eye, keep32 fade plus3 mesh and
  stencil, preserve upstream history parcels carried view,
  open both sides before turn. Low returns band.y-11upriver,
  economy no crest particles far edge, last12 zero detail,
  leave1 filtered taps. High returns band.y.
- Packet sampling: samplePackets(f), f>=1 copies live
  packets. Newborn packet moves older down one slot, match
  wave vectors before interpolating unwrapped phases.
  shift=older kx or ky differs packets first slot?4:0.
  Each slot sample kx,ky current. Newborn slot k<shift
  phase current, amplitude packets amplitude*f*f. Other
  phase and amplitude older[j-shift]*(1-f)+packets[j]*f.
  Foam solve time lags live packets without phase jumps.
- update(dt,time): non-fresh same time returns. Time goes
  backward clear. lakeOnly non-fresh returns without solve,
  fresh dt0 always bind seeded texture including explicit
  clear. Gap time-lastClock>.163 clear. Otherwise non-fresh
  dt=max(dt,time-lastClock), brief orbit bounded catch-up.
  lastClock=time, dt clamp0..08, timeBalance+=dt, count=
  floor((timeBalance+1e-10)/tick), balance remainder.
  Fixed interpolation and diffusion operations per second
  keeps residence time foam patch independent display Hz.
  Non-fresh count0 copies older packets and returns.
  Fresh older copies packets. solveEnd=selectBand, pool
  volume updates only volume present, band.x<poolExit+.2,
  solveEnd>-34.2. Row lo clamp floor((band.x-ZMIN)nz/extent),
  hi ceil((solveEnd-ZMIN)nz/extent), at least lo+1, short
  window can miss physical channel far lake, keep valid
  one-row seed invisible under fade.
  Loop i fresh0 else1 through count, pass0 seeds without
  integrating elapsed. lag=timeBalance+(count-i)tick,
  clock=time-lag, samplePackets(dt>0?max(0,1-lag/dt):1).
  Low peak total abs sample amplitudes, peak=1.42total,
  bound height1.109 envelope1.28 rollers. previous=a
  texture, reset=fresh, eddyState=a.textures[1] high.
  rowLimits=(aLo?(aLo+2)/nz:-1,aHi<nz?(aHi-2)/nz:2,lo,hi),
  neighbour tap plus linear filtering reaches1.5 rows
  departure, real domain ends clamp edge. Scissor target b
  rows min(lo,bLo)..max(hi,bHi), full width, render, swap
  a,b, old a bounds become b bounds, a bounds lo,hi, fresh
  false. Restore render target, foamHistory=a.texture,
  eddy=a.textures[1] high, older=packets.
- clear fresh true,timeBalance0. inspect reads current
  target RGBA float pixels, counts non-finite bad, active
  abs relief>.001, bounded film and air0..1, mean air and
  foam, max abs height and rate. Return update,clear,
  inspect,eddy,section value param.
- Consumers: water aeration=makeFoam(ctx,uniforms,volume),
  update(dt,time) each frame, clearFoam clears rapid,
  aeration, crowns, inspectFoam exposed. Crowns receives
  foam.eddy and foam.section, shares uniforms.foamHistory,
  GPU crown path only foam.eddy present, low foam eddy null
  selects portable crowns, makeFoam null also portable.
- Babylon contract: ping-pong half-float state, high RG
  eddy MRT, economy single target and no eddy, fixed60 Hz
  substeps with balance, packet phase interpolation, row
  band and scissor, lakeOnly skip, seed rows, restore
  coefficients, state channel bounds. High grid240x2880,
  low96x1440, banding and lake skip are performance system,
  not optional culling. Variants inherit film, air, relief,
  eddy transport, profile parameters do not replace history
  with procedural foam texture.

### 12.28 Plunge pool volume texture

- pool-volume.js: CPU to GPU bridge for plunge pool
  currents and gas fraction. Imports poolGrid from
  plunge.js and halfWriter from flow-map.js. Grid fields
  left,top,nx,nz,dx,dy,layers,size. Horizontal spacing dx
  serves both x and z extents, dy is vertical layer
  thickness. slices=2*(layers+1). poolExit=top+nz*dx,
  downstream z edge of pool grid. Foam updates volume
  only when foam band.x<poolExit+.2 and solveEnd>-34.2.
- Two time levels share one 3D texture. Integer layer
  centres keep final surface-only layer out of trilinear
  taps on deepest velocity. Layout is previous time level
  first, current time level second, each layers+1 slices:
  layers velocity and gas slices plus one surface skin
  slice. Depth offset between matching slices is exactly
  half the 3D texture depth.
- makePoolVolume(sim): return null when sim.pool absent.
  pixels=Uint16Array(2*size), size is poolGrid element
  count for one time level. Data3DTexture(pixels,nx,nz,
  slices), name Plunge currents and gas fraction,
  HalfFloatType, LinearFilter min and mag, unpackAlignment
    1. No mip chain is requested, shader reads textureLod
  level0. revision starts -1. old=halfWriter
  (sim.pool.previous,pixels), current=halfWriter
  (sim.pool.data,pixels.subarray(size)). halfWriter owns
  float to half conversion and element ordering, this
  module owns time level placement.
- update(): if revision equals sim.flowRevision return
  false, no conversion and no upload. Otherwise store
  revision, old(0,size), current(0,size), set
  texture.needsUpdate true, return true. Both time levels
  rewrite together on a flow revision change, even though
  current becomes previous in simulation ownership.
  invalidate() sets revision -1 and forces next update.
  dispose() disposes texture only, simulation arrays stay
  owned by plunge solver.
- poolVolumeGLSL declares uniform highp sampler3D
  poolVolume. poolUV(pos) maps world xz to normalized
  pool coordinates: (pos-vec2(left,top)) divided by
  vec2(nx*dx,nz*dx), constants baked fixed4. No clamp in
  poolUV, callers test cell.y range or multiply by
  poolWeight. x outside range can still be sampled by a
  careless caller, weight is the guard.
- poolWeight(p): d=min(p,1-p)*vec2(nx*dx,nz*dx), metres
  to nearest edge on each axis. Return smoothstep(0,1.2,
  d.x)*smoothstep(0,p.y<.5?1.35:5,d.y). Cross-stream fade
  1.2 m both sides. Longitudinal fade asymmetric, 1.35 m
  at top or inlet half, 5 m at downstream half. Outside
  rectangle gives negative d and zero weight. This GLSL
  poolWeight is distinct from CPU poolWeight(x,z) in
  pool-reach.js used by plant-flow.js and audio.js, and
  distinct from local poolUV variable in pool-bed.js for
  pool contacts. Same names, different systems, do not
  merge them in port.
- poolRead(p,slice,alpha): uv=vec3(p,slice/slices), return
  mix(textureLod(poolVolume,uv,0),textureLod(poolVolume,
  uv+vec3(0,0,.5),0),alpha). Alpha is flowTime in
  consumers, interpolation previous to current. Slice
  argument is not a raw integer index. Texel centres in
  depth sit at (index+.5)/slices, so slice=.5 samples
  centre of layer0, slice=1.5 centre layer1, slice=
  layers-.5 centre deepest velocity layer, slice=
  layers+.5 centre surface-only skin layer. Continuous
  slice values trilinearly interpolate between layer
  centres. Adding .5 normalized depth lands matching
  slice in current time level.
- poolJet(p,depth,alpha): poolRead with slice clamp
  (depth/dy,.5,layers-.5). Depth at or above half layer
  reads top velocity centre, depth=dy reads halfway
  between layer0 and layer1 centres, deep reads clamp at
  deepest velocity centre. Skin slice never enters jet
  interpolation. Consumers read jet xyz as current
  velocity with y vertical, xz horizontal, and w or a as
  gas fraction in foam cavity correction. Bubble swarm
  returns poolJet(uv,h,flowTime)*poolWeight(uv) only when
  volumeReady. Aerated dive reads poolJet(cell,dip,
  flowTime) with poolWeight(cell) separately.
- poolSkin(p,alpha): poolRead slice layers+.5, surface-
  only layer centre. Foam stream=poolSkin(cell,flowTime),
  stream.w drives inlet estimate, boil strength, bubble
  rise speed. Skin w is surface upwelling signal for that
  consumer, not interchangeable with jet gas fraction
  without plunge.js data layout proof. Preserve separate
  skin slice in port, do not synthesize it from top jet
  layer.
- Consumers and gating: water volume=low?null:
  makePoolVolume(sim), uniforms.poolVolume texture or
  null. Economy has no pool volume, foam defines PLUNGE
  only when volume object exists, bubble and dive paths
  use volumeReady style guards. Dive copies
  water.volume texture into its poolVolume uniform each
  setup. Null texture must never be sampled, define or
  ready flag is part of contract. Low variant keeps
  analytic plungePool path from breaking and foam, it
  does not get a fake flat volume.
- Babylon contract: 3D half-float texture nx by nz by
  2*(layers+1), linear filtering, level0 reads, previous
  and current halves, revision-gated CPU conversion and
  upload, invalidate and dispose lifecycle. WGSL uses
  texture_3d with explicit level, GLSL sampler3D. Verify
  x, z, depth, and time-level orientation against
  lake-ref before trusting coordinates, Babylon texture
  origin and row order are not assumed identical to
  Three Data3DTexture. Preserve texel-centre slice math,
  asymmetric poolWeight fades, poolExit update gate, and
  skin versus jet separation. Upload cost is two time
  levels of half data only on flowRevision change, foam
  band overlap gate avoids updates when pool off solve
  window.

### 12.29 Plunge pool solver

- plunge.js: local depth-resolved replacement for current
  below waterfall. Air storage uses atmospheric volume
  equivalents in m3. Pressure factor K increases with
  depth, texture Y velocities point up in world space.
  MODEL.md is cited for model limits. Imports ground,
  level, rocks, clamp, noise from world.js, fallSections
  from landings.js, jetGrowth, resolvedFraction,
  effectiveWidth from jet-stress.js.
- Grid constants left=-22, top=-34, nx=40, nz=23,
  layers=8, dx=.8, dy=.45. Plane=920 columns, size=
  4*920*9=33120 values, dt=1/8, 8 Hz water dynamics.
  World x span -22..10, z span -34..-15.6, poolExit
  -15.6, maximum resolved depth 3.6 m. Cell centres
  X=left+(column+.5)dx, Z=top+(row+.5)dx. roughBed=.05,
  bedDrag=(.41/log(15dy/roughBed))^2/dy, about .0155.
  Equivalent sand roughness, centre of last cell above
  bed is reference for fully rough wall stress.
  minImpactSpeed2=.1, burstShare=.5, area=dx*dx=.64,
  side=dx*dy=.36, volume=area*dy=.288, g=9.81.
  poolGrid frozen with left,top,nx,nz,layers,dx,dy,size,dt.
  index arrays Uint16, real Float64, temp Float32.
- jets(impacts): two shelves are internal transfers, split
  parent discharges once at four water landings. Elliptical
  cross sections at three lip launches set first split,
  impact speeds from individual ballistic drops measured
  centre of sheet. section=fallSections(impacts[5]),
  weights width*thickness for main,west,east,left,right,
  common pi cancels fractions. total=main+west+east,
  fork=left/(left+right). Origins are impact0 main with
  section0, impact1 west with section5, impact3 east*fork
  with section3, impact4 east*(1-fork) with section4.
  For origin x0,z0,y0,vy=v0 and impact x,y,z,rx,rz:
  down=sqrt(v0^2+2g(y0-y)), flight=(v0+down)/g,
  share=weight/total, vx=(x-x0)/flight, vz=(z-z0)/flight.
  Returned jet keeps id,x,z,rx,rz,share,vx,vz,down.
- survey(): depth per column level(Z)-ground(X,Z).
  Cartesian wet-cell mask shared with game surveyed river
  bed. Each rock cuts column at upper surface of rotated
  ellipsoid. Cull by r=max(rx,rz) against grid bounds,
  c=cos(rot), s=sin(rot), scan overlapped columns,
  a=X-x, b=Z-z, d=((ca-sb)/rx)^2+((sa+cb)/rz)^2.
  If d<1 depth=min(depth,level(Z)-y-ry*sqrt(1-d)).
  bins=clamp(round(depth/dy),0,layers) Uint8.
  Keep only water connected to centre of downstream
  boundary, queue starts plane-(nx>>1), flood fill four
  horizontal neighbours through bins>0, unseen bins set0.
  surveyPool exports survey for diagnostics without
  mutating solver state.
- gridTopology(): packed active cells, oriented interior
  faces, elementary dual loops. Face0 solid wall sentinel,
  flux there exactly zero. n=sum(bins), ids length
  plane*layers, ids are 1-based active cell index plus1,
  zero means solid. Cells packed layer-major, surface
  layer first then deeper layers, plane order inside each
  layer, only columns with bins greater than layer.
  surface is count of cell entries below plane, wet
  columns. xp,xm,zp,zm,dp,dm are per-cell face ids by
  direction, zero wall or boundary handled later.
  a,b face endpoint arrays start [0],[0], waves empty.
  edges(offset,positive,negative) skips beyond ids,
  x wrap at last column, z wrap at last row, links active
  neighbour j with new face f, positive[i]=negative[j]=f,
  waves push f when j<surface. Build x faces, startZ,
  z faces, startD, depth faces, end. Interior face ranges
  x 1..startZ-1, z startZ..startD-1, depth startD..end-1.
  Waves are surface horizontal adjacency faces.
- Rings: each horizontal slice follows directed half-edges
  with water on right, dirs xp,zp,xm,zm, seen 4n.
  Walk face to next cell, signed ring entry f for xp,zp
  and -f for xm,zm, accumulate shoelace area2 from cell
  column and row, turn d=(d+1)&3 then back while no face.
  Positive-area bounded faces larger than one square,
  area2>2, surround emergent rock. Their circulation is
  independent of elementary loops and enters projection.
  Rings stored Int16Array signed faces.
  cycles(u,v,out) adds elementary four-face loop when
  f=u[i], k=v[i], v[b[f]], u[b[k]] all exist, order
  f, v[b[f]], u[b[k]], k. Horizontal cycles xp,zp.
  Vertical cycles xp,dp and zp,dp.
  drag Float32 per cell .045 plus .15 when any horizontal
  face missing. Last row cells replace zp with new outlet
  face appended to a, b entry remains zero sentinel.
  startJet after outlets. Every wet surface column gets
  top jet face in dm, including zero launch, appended to
  a with b zero. Boundary face ranges outlet end..
  startJet-1, jet startJet..a.length-1.
- jetProfile(mesh,streams,spread,flux): two normalized
  impact footprints, broader high-discharge profile
  spreads jet more cells, both unit total volumetric
  flow. weights Float64 surface. Per jet width=spread*
  max(1,sqrt(share/(.016rx*rz*down))). Narrow western
  chute continuation of wider parent, spread footprint
  if ballistic sheet could not carry implied volume at
  lip discharge, especially lower shelf.
  wx=hypot(.6rx*width,.31). thickness=21share/(2rx*down).
  wz=spread>1?hypot(.59rz*width,.31):sqrt((id0?.14:.11)^2
  +thickness^2/12). Integrate narrow slot across each
  cell at base flow, position fluctuations plus variance
  rectangular sheet, edge deviations rounded from
  tools/sheet-roughness.mjs nominal flow, flood profile
  retains wider landing fan. Axis per row z=Z-j.z, skip
  abs(z)>dx*.5+4.5wz, 12 subsamples exp(-.5((z+dx*
  ((m+.5)/12-.5))/wz)^2). Surface weight r=((X-j.x)/wx)^2,
  r<=10 ? exp(-.5r)*axis[row] : 0. Zero sum throws
  RangeError Missing wet impact footprint. Normalize
  q=weight*share/sum into flux[startJet+i], record cell
  {i,q,energy0,phase=X*.79+Z*.31}.
  Outlet profile over outlet faces: depth=bins[column],
  flux=sqrt(depth)*(1-.32*(layer+.5)/depth), normalize
  unit total. Outlet shape depends only surveyed depth
  and layer, shared by low and high profiles.
- potential(mesh,flux): unit throughflow least kinetic
  energy, computed twice on start, diagonally
  preconditioned graph Poisson solve, spanning tree
  correction later to machine precision. cx=side/dx=.45,
  cd=area/dy about1.4222. diag sums face conductance
  cx horizontal, cd depth. Boundary residual r[a[f]] +=
  outlet -flux[f], jet +flux[f]. Initial p=r/diag,
  norm=sum(p*r). PCG up to160 iterations while norm>1e-15:
  ap graph Laplacian c(p[l]-p[h]), step=norm/sum(ap*p),
  phi+=step p, r-=step ap, next=sum(r^2/diag),
  p=r/diag+(next/norm)p. Return phi Float64.
  throughflow sets interior flux=c(phi[a]-phi[b]), BFS
  spanning tree from cell0 through interior faces only,
  parent[0]=end sentinel, disconnected grid throws.
  Reverse BFS order computes cell divergence flux[xp]
  -flux[xm]+flux[zp]-flux[zm]+flux[dp]-flux[dm], adds
  correction to parent face with sign by endpoint, so
  residual is pushed to root and constraints close.
- Startup seed integrity: only surveyed geometry can use
  optional lossless launch data. Fingerprint is FNV style
  key=imul(key^byte,16777619) unsigned, seed2166136261.
  alongZ=.13, verticalBurst=.19, localWeight=.45 momentum
  perturbations along z and downwards at impact plane.
  geometryKey constants nx,nz,layers,dx,dy,dt,(39/204)^.8,
  cbrt(volume),.00025^1.357,noise(.41,-.8), parcel2,
  resolvedFraction(1),effectiveWidth(.1,dy),
  minImpactSpeed2,burstShare,roughBed,jetGrowth,bedDrag,
  alongZ,verticalBurst,localWeight, then each stream
  x,z,rx,rz,share,vx,vz,down. Hash bins, then low and
  high Float64 bytes from mesh.end*8, boundary inlet and
  outlet values. Key string constants joined commas slash
  hash. Invalidate obsolete seed after geometry, inlet,
  outlet, numerical constant, or math library change.
  unpack(record,length) requires base64 bytes string,
  Uint8Array.fromBase64 when present else atob, exact
  8*length bytes, fingerprint equals record.hash, returns
  Float64Array view or null on any failure.
- profiles(mesh,streams,startup,capture): low spread.88,
  high spread1.44, each flux Float64 a.length. Reset jet
  cells per profile, save low cells, merge union into
  high cells as c.lo narrow q or0, c.q broad q. Surveyed
  broad footprints contain narrow counterparts, keep
  union if changed landing clips obstacle by appending
  narrow-only cells with lo=q,q=0. key computed only when
  startup or capture present. Key mismatch discards
  startup. Stored pressure unpack 2n, first n low phi,
  second n high phi, missing stored values use potential.
  capture(key,a,b) callback receives key and potentials.
  throughflow low and high, return low,high,seed=
  startup state when key valid.
- donor(q,u,l,h,lo,hi,limiter): monotonized linear
  reconstruction inflow side face, donor correction
  limited smaller one-sided difference. p=q>=0?l:h,
  c=u[p], before=lo<0?c:u[lo], after=hi<0?c:u[hi],
  left=c-before, right=after-c. If left*right<=0 return
  q*c. Else q*(c+limiter[p]*(abs(left)<abs(right)?
  left:right)). Limiter values are set in predict.
  relax(loops,flux,err,wx,wy) coordinate descent local
  circulation, minimize squared deviation provisional
  field with kinetic metric distance/area. Four-face loop
  d=wx(err[f]-err[j])+wy(err[h]-err[l]), flux f,h +=d,
  j,l -=d, err opposite. Same volume round closed loop,
  first sweep preserves finite-volume constraints.
  around(rings,flux,err,omega) signed ring error sum,
  d=omega*sum/ring length, apply signed flux and err.
- airRatio(jet,q,down): q<=0 returns0. Approximate sheet
  normal in z,down is (1,-slope), slope=vz/down. Project
  perturbations retaining shared local term. local=alongZ
  -verticalBurst*localWeight*slope, shared=verticalBurst
  *(1-localWeight)*slope. Each smoothstep noise axis
  variance factor26/35, variance=(26/35)^2/3.
  roughness=down^2*variance*(local^2+shared^2)/
  (g(1+slope^2)), Sene u prime n squared over g proxy.
  speed=sqrt(down^2+vz^2+vx^2), equal-area circular jet
  radius=sqrt(q/(pi speed)), r=1.075roughness/radius,
  return min(2.1,r(2+r)). Redor et al 2024 Eq21 Table3,
  Eq25 caps Qa/Qw not local void fraction, MODEL.md
  extrapolation limits apply.
- createPlunge(impacts,{flow=60,warmup=24,startup=null,
  capture=null}): build mesh, streams, profiles. Wide and
  narrow solutions exactly same outlet, only difference
  and free circulation evolve. scalars=16 checkpoint
  slots. State Float64 layout scalars, flux a.length,
  air n, fine n, prior ageSlots, delivered3, eta surface,
  rate waves.length. Slots0 narrow coefficient,1 broad,
  2 tick,3 injected gas,4 vented gas,5 exported gas,
  6 stage,7 last Courant per substep,8 substep count,
  9 integrated water in,10 fine vented,11 fine exported,
  12 integrated released water,13..15 signed inlet
  momentum rate over rho.
  history=1+ceil((layers-1)dy/(dt sqrt(minImpactSpeed2)))
  =81 ticks, ageSlots=243. Packet unresolvable stress
  reaches each depth different time, reconstruct launch
  tick, discharge, footprint, stage, retain slowest.
  Work arrays u,w,v,du,dw,dv Float32 n, da,df Float64 n,
  pressure,limiter Float32 n, sourceU,sourceW,sourceV
  Float64 n, sourceA Float64 surface, impact,drive
  Float32 surface, release,arrival Float64 layers,
  column map plane to surface index, err Float32 end,
  decay Float32 waves.
- Gas groups: atmospheric equivalents conserved while
  actual bubble volume contracts depth. Millimetre and
  .25 mm radius groups drift relative water. slip=.23area
  =.1472, microSlip=4474*.00025^1.357*area about .037,
  fineShare=.18. pressure[i]=1+1000g dy(layer+.5)/101325.
  voidFraction=(air+fine)/(pressure+air+fine).
  sigma=.78, cs2=.14^2*cbrt(volume)^2 about .00855,
  diffuseX=side/dx=.45, diffuseD=area/dy about1.4222.
  poolAir(i) distinguishes rapidly vented surface-
  connected cavity from dispersed bubbles travelling
  current, connected air only descending cores under
  actual inlet. dispersed=voidFraction, cover=flux[dm
  [column]]/area, cover<=0 returns dispersed.
  down=max(0,(flux[dp]+flux[dm])*.5/area), internal flux
  sign makes downward positive here, depth=(layer+.5)dy,
  attached=.18min(1,cover/sqrt(g dx))*down^2/(down^2
  +2g depth), return attached+(1-attached)dispersed.
  retention=.76. Wave decay per surface edge outlet=
  clamp((Z(cell[a[f]])-top-nz dx+5)/5,0,1), decay=
  exp(-dt(.43+2.92outlet^2)), sponge last5 m.
- boundary(q,stage,time): validate finite q0..225.001
  and finite stage else RangeError. beta=clamp(max(0,
  (q-21)/204)^.8+.17noise(time*1.21,1.92),0,1),
  narrow=q(1-beta), broad=q beta. Interior flux +=
  low*(narrow-state0)+high*(broad-state1). Boundary
  flux=low*narrow+high*broad. Store state0,1,6 stage.
  Zero sourceU,V,W,sourceA,drive,impact. Record prior
  ring slot tick%history as q,beta,stage. Zero inlet
  momentum slots13..15. For lag0..history-1 and lag<=tick,
  launch tick t, water,beta,stage from prior, speed=
  sqrt(max(.1,down^2-2g stage)), travel=dy/(speed dt)
  ticks per layer, skip lag>=1+(layers-1)travel,
  deliver each jet. delivered sums sourceU,-sourceV,
  sourceW after all lags.
- deliver(jet,q,beta,speed,travel,time,lag): water=
  q share, narrow and broad totals, entrainment=
  airRatio(jet,water,speed), slope=vz/speed, width=
  (1+entrainment)water/(2rx speed), path=dy sqrt(1+
  slope^2+(vx/speed)^2). Release and arrival per layer:
  left starts1, next last layer0 else1-resolvedFraction
  (effectiveWidth(width,path(k+1))/dx), take=max(0,
  1-abs(lag-k travel)), release=take(left-next),
  arrival=take left, left=next. Resolved momentum up
  top, deeper deposit loss unresolved stress or all
  remaining above wall, split arrival adjoining clock
  ticks without changing integral or mean time, speeds
  frozen water entry.
  seed=jet.id*7.147, burst=noise(seed+4.91,time*2.65).
  Per footprint cell local=noise(phase+seed,time*2.32),
  x=noise(phase*.6+seed+6.2,time*1.86), m=narrow lo+
  broad q, vary=.55burst+.45local, mx=m(vx+.15speed x),
  mz=m(vz+.13speed local), my=m speed(1+.19vary).
  Descend column through dp faces, deposit release[k]
  when lower exists else arrival[k], sourceU,V,W +=
  deposit times mx,my,mz. Shallow bed receives all
  remaining arrival. Lagged packets stop after momentum.
  Lag0 adds inlet momentum mx,-my,mz, impact[i]+=my,
  drive[i]+=m speed .19vary, energy=m(.13local-.19slope
  vary)^2. Gas source concentrate burstShare=.5 fixed
  supply where resolved normal perturbation strongest,
  rest follows sheet: localShare=total>0?.5:0, base=
  entrainment(1-localShare), rate=entrainment*water*
  localShare/total, sourceA += base*m+rate*energy.
- predict(): reconstruct cell momenta opposing MAC face
  fluxes, incoming ballistic momentum replaces top donor,
  reserve CFL gas drift stagnant cell. u=(flux xp+xm)
  .5/side, w=(zp+zm).5/side, v=(dp+dm).5/area, internal
  v positive down. Outgoing rate sum positive xp,zp,dp
  minus negative xm,zm,dm, limiter=rate+slip.
  du=2((xp-xm)^2+(zp-zm)^2+(dp-dm)^2)/volume^2.
  Shear neighbours clamp to self at walls, outlet zp and
  jet dm excluded as neighbours. xz=(w right-w left+
  u downstream-u upstream)/(2dx), xd=(v right-v left)/
  (2dx)+(u deeper-u shallower)/(2dy), zd=(v downstream
  -v upstream)/(2dx)+(w deeper-w shallower)/(2dy).
  dw=.004+cs2 sqrt(du+xz^2+xd^2+zd^2), eddy viscosity,
  opposing derivatives combined before squaring so rigid
  rotation adds no viscosity. Face diffusion err=.5
  (dw[l]+dw[h])*(diffuseX horizontal or diffuseD depth),
  limiter endpoints +=err/sigma. cfl=dt/volume*max
  limiter, steps=ceil(cfl/.895), seconds=dt/steps,
  scale=seconds/volume. limiter[i]=min(.5,.98/(scale*
  limiter[i])-1), nonnegative scalar minmod correction
  reserve outgoing faces, diffusion, fastest upward gas.
  Store Courant per substep and steps.
- Predict substeps: zero du,dw,dv,da,df. Interior face
  q=flux, hinder horizontal0, depth sqrt(1-voidFraction
  (destination h)), gas=q-slip hinder, micro=q-microSlip
  hinder. Predecessor and successor faces by axis give
  donor reconstruction stencil L,H, prev and next chosen
  flux sign. Momentum face transport donor(q,u or w or v)
  +err*(value[l]-value[h]). Air transport donor(gas,air)
  +err/sigma*(air[l]-air[h]), fine donor(micro,fine)
  +err/sigma*(fine[l]-fine[h]). Accumulate antisymmetric
  cell deltas. Outlet faces export q*u,q*w,q*v,q*air,
  q*fine, ledger exported air and fine. Surface cells
  hinder=sqrt(1-void), big=slip hinder air, small=
  microSlip hinder fine, da+=.82sourceA-big, df+=
  .18sourceA-small, vented and injected ledgers.
  Cell update damp=1+seconds drag, tangent=damp plus
  bed term only no dp lower face: seconds bedDrag
  sqrt(u^2+w^2), bed shear tangential only. u=(u+scale
  (du+sourceU))/tangent, w same, v=(v+scale(dv+sourceV)
  -seconds g voidFraction)/damp, buoyancy upward against
  down-positive v. air+=scale da, fine+=scale df, no
  explicit clamp, positivity from limiter and CFL.
  Ledgers state3 +=seconds injected sum over substeps,
  state4 vented, state5 exported, state10 fine vented,
  state11 fine exported.
- project(): blend transported momentum cell-centred
  change, partial retention damps unresolved face-to-face
  oscillation. du=.5side u-.25retention(flux xp+xm),
  dw=.5side w-.25retention(zp+zm), dv=.5area v
  -.25retention(dp+dm). Face err=direction delta[a]+
  delta[b]-(1-retention)flux. wx=dx/side about2.222,
  wy=dy/area=.703125, omega=1.625, h=.25omega,
  x=.5omega wx/(wx+wy), y=.5omega wy/(wx+wy).
  Nine sweeps relax horizontal h,h, relax vertical x,y,
  around rings omega. Boundary fluxes untouched, loop
  corrections preserve divergence constraints.
- wave(): short nearly deep-water gravity waves forced
  impact pressure and vertical return current, each edge
  equal opposite signed volume, sponge outlet. k=.68.
  Surface head=impact/(area g), up=-flux[dp]/area,
  unsteady=drive/(area g), drive=.017head+.083unsteady
  -.028up. Edge depth d=min(k,dy bins left,dy bins right),
  rate=decay rate+dt g d/dx(eta[l]-eta[h]+drive[l]
  -drive[h]). Then eta[a]-=rate dt/dx, eta[b]+=same.
  step(discharge=state0+state1,stage=0) boundary at
  tick dt, predict, project, wave, tick++, state9 +=
  dt discharge, state12 +=dt sum outlet flux. Q from lip,
  surge included once, stage metres reduces ballistic
  drop.
- pack(data Float32Array size): validate type and length,
  fill0. RGBA volume x,z,depth order then surface slice,
  caller-owned views into transfer packet allowed.
  Cell k=4cell[i], x=(flux xp+xm).5/side, y=-(dp+dm)
  .5/area up positive, z=(zp+zm).5/side, w=poolAir(i).
  Surface skin offset k+4plane layers: x surfaceX,
  y surfaceZ, z eta height, w=-flux[dp]/area up.
  Orbital surface motion only skin layer: wave edge
  depth=min(.68,dy bins endpoints), velocity=.5rate/depth,
  add to skin x channel for x edge or z channel for z
  edge at both endpoint columns. Rate stores perturbation
  discharge per unit transverse width. This resolves
  poolSkin channels x,z,height,up, distinct from jet
  velocity xyz plus gas w.
- budget(): diagnostics n,surface,faces=end-1,rings,
  loops, tick, waterIn sum jet flux, waterOut last row
  zp flux, throughput state9, released state12,
  waterError difference, jets id,share,q,peak flow,
  vx,vz,vy=-speed at stage,gasPerWater,peak/area,
  footprint area q/peak, momentum slots13..15, delivered,
  maxDivergence, maxSectionError cumulative injected by
  row versus section zp flux, minAir,maxAir poolAir,
  minGas raw air or fine, gas atmospheric volume,
  peakDispersed voidFraction, injected,vented,exported,
  fineGas,fineInjected state3*.18,fineVented,fineExported,
  gasError gas+vented+exported-injected, minVertical,
  maxVertical up velocity, maxSpeed, reverse mean per row,
  peakElevation, waveVolume, cfl, steps. Budget is
  verification surface, not optional debug decoration.
- save(target Float64 state length) copies state,
  restore validates and sets, checkpoint returns closure
  restoring saved copy. reset(q=flow,count=warmup)
  validates safe integer count>=0. Preserve every Float64
  bit including air and volume ledgers. Retained pre-roll
  valid only recorded discharge: warm seed used only
  q=60, seed present, count>=seed.ticks, unpack state,
  warm tick equals seed.ticks. Else zero state and
  boundary(q,0,0). Step q until tick count. Construction
  calls reset default flow60 warmup24, three seconds
  simulated pre-roll. Return step,pack,state,save,
  restore,checkpoint,reset,budget.
- samplePlunge(data,x,z,depth=0,out): match linear
  filtering and clamp-to-edge WebGL2 RGBA Data3DTexture,
  positive metres below surface. a=clamp((x-left)/dx-.5,
  0,nx-1), b same z, d=clamp(depth/dy-.5,0,layers-1),
  floor indices capped nx-2,nz-2,layers-2, bilinear
  weights, trilinear depth between velocity slices.
  out vx,vy,vz,air plus skin surfaceX,surfaceZ,height,up
  bilinear. Depth0 reads top layer centre, matching GPU
  poolJet slice clamp after centre offset conventions.
- Consumers: pool-reach creates createPlunge fallImpacts
  warmup0 startup, steps flow*60+water.excess[lip] with
  water.rise[row] stage, packs data, reset(60,24) path,
  exposes data,previous,budget,sample. plant-flow samples
  depth-.63h, pool-bed depth-.42, audio samples offset
  half dx by spread sign and uses poolGrid dx, foam uses
  dx,dy constants, pool-volume reads sim.pool previous
  and data. Solver therefore feeds GPU volume and CPU
  plants, bed, audio, diagnostics. Low water volume null
  does not prove solver absent.
- Babylon contract: CPU Float64 8 Hz finite-volume solver
  feeding packed volume, not a fragment shader effect.
  Preserve surveyed bins, packed topology, face ranges,
  rings, outlet and jet faces, low and high throughflow,
  startup fingerprint and lossless seed, history packets,
  two gas groups, CFL substeps, projection sweeps, wave
  eta and rate, state checkpoint bits, budget invariants.
  Variant profiles may change discharge, stage, quality
  presentation, and volume sampling, but replacing pool
  with analytic swirl or flat aeration breaks lake core.
  Performance drivers active n, interior faces, loop and
  ring sweeps nine times, predict substeps, boundary lag
  delivery four jets over footprint columns and depth.

### 12.30 Pool reach coupling to hydraulics

- pool-reach.js: couple depth-resolved pool to 8 Hz
  hydraulic state. Neither auxiliary water volume nor air
  tracer belongs in flood ledger. Imports createPlunge,
  poolGrid, samplePlunge from plunge.js, fallImpacts from
  landings.js, ZMIN,TOE,center,width,smooth,clamp from
  world.js. Grid constants top,left,dx,nx,nz,layers,size.
  poolEnd=top+nz*dx=-15.6. row=round(TOE-ZMIN),
  tail=floor(poolEnd-ZMIN), lip=row-4. Row is hydraulic
  grid row at lower toe, tail first row at or beyond pool
  exit, lip four rows upstream of toe for excess flow.
- CPU poolWeight(x,z): smooth(top,top+1.35,z) times
  1-smooth(poolEnd-5,poolEnd,z) times smooth(0,1.2,
  min(x-left,left+dx*nx-x)). Match lower toe to impact
  current, rejoin depth-averaged stream through final
  five metres, fade before tile edge. World-coordinate
  version of GLSL poolWeight fades, upstream1.35 m,
  downstream5 m, cross-stream1.2 m. Distinct function
  from pool-volume GLSL poolWeight(p), same taper intent,
  different coordinate space and callers. plant-flow
  stores pool=z<0?poolWeight(x,z):0, audio uses it only
  below surface when sim.pool.sample exists.
- createPoolReach(grid,startup=null): pool=createPlunge
  (fallImpacts,{warmup:0,startup}). Warmup deferred to
  reset, construction alone does not run24 ticks.
  data and previous Float32Array(size), packed current
  and previous plunge volumes for pool-volume texture.
  Grid fields wave,vx,vz,turbulence,depth destructured,
  w=grid.nx. These arrays are mutated in place during
  update, caller owns rebuilding base hydraulic fields
  each tick before coupling.
- Sites precomputed once: rows j=row..tail-1, z=ZMIN+j+.5,
  columns i=0..w-1, x=center(z)+width(z)*((2i+1)/w-1),
  hydraulic cell centres across channel half-width.
  blend=poolWeight(x,z), skip zero blend. Bilinear sample
  coordinates match samplePlunge depth0: a=clamp((x-left)
  /dx-.5,0,nx-1), b=clamp((z-top)/dx-.5,0,nz-1),
  c=min(floor(a),nx-2), r=min(floor(b),nz-2), u=a-c,
  v=b-r, base=4(r nx+c), weights A=(1-u)(1-v), B=u(1-v),
  C=(1-u)v, D=uv, hydraulic index k=j w+i.
  Precompute bilinear weights and taper once, only wet
  depths and projected fields can change when erosion or
  flood reaches pool. Channel centre, width, TOE, pool
  geometry changes invalidate sites, depth change does
  not. read(site,p) bilinear data p,p+4,p+4nx,p+4nx+4.
- update(flow,water,dt,baseWave,impact): dt truthy gates
  exactly one pool.step(flow*60+water.excess[lip],
  water.rise[row]), then pool.pack(data). Dt magnitude is
  not integrated here, caller is 8 Hz hydraulic clock and
  plunge dt fixed1/8. Flow is normalized around1, lip
  excess added discharge units, rise at toe row is stage
  reducing ballistic drop. Falsy dt still projects
  existing packed data into grid fields.
- Projection per site: a=blend*smooth(.1,.43,depth[k]),
  skip a=0. Skin offset=base+4nx nz layers. Read
  surfaceX,surfaceZ,height,up from skin slice, air from
  top velocity slice base+3. Only air and surface slice
  contribute, matching samplePlunge depth0. Shallow
  obstacles still use section model through depth gate,
  open pool uses signed top-layer current including
  upstream returns.
  speed=hypot(surfaceX,surfaceZ), limit=1/sqrt(1+speed^2
  /156.25), 156.25=12.5^2 soft cap, projected speed
  approaches12.5 m/s asymptote. vx[k]+=a(limit surfaceX
  -vx[k]), vz[k]+=a(limit surfaceZ-vz[k]).
  heave=.94clamp(height,-.29,.27), baseWave[k]+=a(heave
  -.65baseWave[k]), wave[k]=baseWave[k]+impact[k].
  boil=clamp(6.2air+.33abs(up),0,1), turbulence[k]=max
  (turbulence[k],a boil). Air fraction dominates boil,
  absolute upwelling adds, turbulence never lowered by
  pool projection.
- In-place ordering contract: vx and vz blend toward pool
  surface current, baseWave update uses .65 existing
  baseWave inside target difference, turbulence max.
  Repeated update without caller rebuilding hydraulic
  fields is not idempotent, velocities converge to capped
  pool current, baseWave iterates toward heave/.65 at
  full a, wave rewrites baseWave plus impact. Port must
  preserve hydro caller order, not treat update as pure
  sampling function.
- reset(): pool.reset(60,24), pack data, previous.set
  (data). Current and previous identical after warmup,
  flowTime interpolation starts stationary. restore
  (state,refresh=true): pool.restore(state), pack data
  only refresh true, previous untouched. Caller controls
  previous when restoring checkpoint or transfer packet.
  remember(): previous.set(data), snapshot current packed
  volume as previous time level. Ordering against step
  and pack belongs hydro caller, pool-volume interpolates
  previous to data by flowTime.
- Return update,reset,remember,restore,save=pool.save,
  state=pool.state,data,previous,budget=pool.budget,
  sample(x,z,h,out)=samplePlunge(data,x,z,h,out).
  Sample reads current packed data only, not previous,
  depth h positive metres below surface.
- Consumers: hydro basin=plunge?createPoolReach(grid,
  plungeStart):null at setup, later basin??=
  createPoolReach(grid,p.plungeSetup) lazy creation.
  Startup seed passes through createPlunge geometry key
  validation. Pool reach object is sim.pool surface used
  by pool-volume previous/data, plant-flow sample,
  pool-bed sample, audio sample and weight.
- Babylon contract: precomputed sites from hydraulic grid
  geometry, exact row,tail,lip indices, flow*60 plus lip
  excess, toe rise stage, one fixed plunge tick per
  hydraulic update, packed data and previous ownership,
  remember and restore ordering, depth-gated projection
  into vx,vz,baseWave,wave,turbulence. Variants may scale
  presentation quality, but pool current, heave, boil,
  and air tracer stay coupled to solver state, not
  replaced by radial outflow or foam texture. Auxiliary
  volume and air stay out of flood ledger accounting.

### 12.31 Fall landings and release sections

- landings.js: shared geometry for droplet emitters,
  falls, gas measurements, pool calculation. Exact release
  points and impact indices are contract, do not reorder
  or clone entries casually. Imports level and LIP from
  world.js. Upper right tongue intercepted by granite
  ledge, two shorter fans leave front and side of ledge,
  western shoulder splits off lower chute, western landing
  stays index1 for wave solver, both ledges eject spray
  above pool.
- westShelf object x=-9.61,y=3.03,z=-31.73,rx=.61,rz=.39,
  strength=.31. fallImpacts[5] is same object reference,
  effects identity checks hit===fallImpacts[5] and
  hit===fallImpacts[1] rely stable array identity.
- fallImpacts index0 main pool landing x=-4.08,
  y=level(-32.68)+.05,z=-32.68,rx=4.22,rz=1.08,
  strength=1. Broad main footprint, spray-bow anchor,
  audio rumble and rush anchor, falls run length uses
  fallImpacts[0].z-LIP.
- Index1 western lower chute pool landing x=-7.91,
  y=level(-29.52)+.05,z=-29.52,rx=.81,rz=.52,
  strength=.36. Plunge west jet, falls westTail special
  case, effects and audio special case.
- Index2 eastern granite ledge interception x=2.65,
  y=6.60,z=-34.36,rx=1.67,rz=.73,strength=.56.
  Elevated ledge landing, excluded from pool jet filters
  hit.y<2, parent of eastern chutes index3 and4.
- Index3 eastern front fan pool landing x=.56,
  y=level(-31.38)+.05,z=-31.38,rx=1.23,rz=.82,
  strength=.38. Index4 eastern side fan pool landing
  x=4.28,y=level(-29.88)+.05,z=-29.88,rx=1.02,rz=.66,
  strength=.33. Effects aeration and placement special
  cases use x thresholds and index4 identity.
- Index5 westShelf elevated ledge x=-9.61,y=3.03,
  z=-31.73,rx=.61,rz=.39,strength=.31. Excluded pool
  filters y<2, parent release for western lower chute
  index1 through fallSections shelf argument.
- Pool consumers filter fallImpacts y<2, giving main,
  west chute, east front, east side in index order
  0,1,3,4 when level plus .05 remains below2. Bubble
  swarm maps x,z,rx,rz to Vector4 jets. Breaking and
  aerated dive map x,z,rx,rz,strength columns. Strength
  is emitter and aeration weight, plunge discharge share
  instead derives fallSections ellipse area, do not
  substitute strength for share.
- sheet(x,z,lip,width,thickness,vy,cols,rows) returns
  x,z,y=lip-.94thickness,width,thickness,vy,cols,rows.
  Width and thickness ellipse radii metres. Visible lip
  sits above ballistic centre of section, y is ballistic
  centre release height. Cols and rows sheet sampling
  grid dimensions shared falls and sheet-roughness tool.
- fallSections(shelf=westShelf): head=level(LIP).
  Section0 main lip sheet x=-2.48,z=LIP,lip=head,
  width3.85,thickness.78,vy.31,cols68,rows44,
  centre y=head-.7332.
  Section1 western shoulder lip x=-8.14,z=LIP,
  lip=head-.12,width1.68,thickness.42,vy.04,cols28,
  rows32, centre y=head-.5148.
  Section2 eastern tongue lip x=2.65,z=LIP,lip=head,
  width2.03,thickness.57,vy.27,cols40,rows30,
  centre y=head-.5358.
  Section3 eastern ledge front chute x=1.94,z=-35.07,
  lip6.99,width1.03,thickness.33,vy1.36,cols32,rows31,
  centre y=6.6798.
  Section4 eastern ledge side chute x=3.36,z=-35.13,
  lip6.92,width1.08,thickness.32,vy1.89,cols34,rows31,
  centre y=6.6192.
  Section5 west shelf chute x=shelf.x,z=shelf.z,
  lip=shelf.y+.19,width.58,thickness.23,vy.76,cols24,
  rows18, default centre y=3.0038.
- Section and impact index mapping is not one-to-one
  parentage. Sections0,1,2 are lip sheets main, west,
  east. Sections3,4 are eastern ledge chutes landing
  impacts3,4. Section5 west shelf chute landing impact1.
  Plunge jets call fallSections(impacts[5]), shares from
  section0 main, section5 west, section3 and4 fork of
  east total section2 area. Falls launch parent mapping
  and droplet emitters share same sections. Shelf
  parameter lets pool calculation use exact impact5
  object values rather than default westShelf copy.
- Consumers: pool-reach passes fallImpacts createPlunge.
  impact.js reads each impact x,z for wave phase and
  dispersion. falls imports westShelf, fallImpacts,
  fallSections and re-exports fallImpacts, effects import
  through falls. Audio emitters anchor main impact0 and
  foam impact1 or4 by side. Sheet-roughness tool reads
  cols,rows every section and impact y plus height offset,
  discharge scale clamp sqrt(q/60),.57,1.55 in tool.
- Babylon contract: one shared landings data module,
  stable indices0..5, westShelf identity, level-derived
  impact and lip heights, ellipse radii, strength,
  ballistic centre offset .94 thickness, cols and rows.
  Variant profiles may scale discharge and presentation,
  but moving landings or sections changes plunge shares,
  footprints, spray, bubbles, breaking, audio, and wave
  forcing together. Geometry edits must update all
  consumers through this module, not local copies.

### 12.32 Jet stress width and resolved fraction

- jet-stress.js: MODEL.md defines scope approximation.
  Planar water jet half-speed growth .112 has developed
  Gaussian momentum width growing .3372 m per metre
  travel. Export jetGrowth=.337206 exactly. This constant
  enters plunge startup geometry key, changing it
  invalidates retained seed.
- Twelve-point Gauss-Legendre quadrature evaluates
  2 integral t=0..1 (1-t)exp(-pi t^2/s^2) dt. Map
  [-1,1] into [0,1] once at module load. All terms
  nonnegative and increase with width. Positive abscissa
  .1252334085114689,.3678314989981802,.5873179542866175,
  .7699026741943047,.9041172563704748,.9815606342467192.
  Matching weights .2491470458134027,.2334925365383546,
  .2031674267230657,.1600783285433464,.1069393259953191,
  .0471753363865114. decay and factor Float64Array12.
  For i0..11 t=.5(1+(i<6?-1:1)abscissa[i%6]),
  decay=-pi t^2, factor=weight[i%6](1-t). Paired t values
  sum1, infinite width factor sum1.
- resolvedFraction(s): s effective momentum width in grid
  spacings. Triangular factor1-t probability two points
  separated t grid spacings fall same face after shifting
  grid. Thin sheet s<.45 returns s(1-s/pi), integral
  extended infinity, error below3.5e-10 up to switch.
  s=0 returns0. Larger s inv=1/s^2, sum factor[i]
  exp(decay[i]inv) over12 terms, return min(1,sum).
  No lower clamp beyond formula, caller supplies positive
  effective width over dx. Preserve Float64 quadrature,
  lookup table replacement needs same error bound and
  startup key treatment.
- effectiveWidth(b,distance): continue uniform slot
  thickness b to self-similar Gaussian with two limiting
  slopes diffusing momentum profile. If not b>0 return
  jetGrowth*distance, covers zero, negative, NaN b.
  h=jetGrowth*distance, excess=2pi/3-1 about1.0944,
  return sqrt(h^2+b^2(1+excess(1-exp(-1.124h/
  (excess b))))). Distance0 returns b for positive b.
  Small distance width slope approaches .562jetGrowth,
  large distance approaches sqrt(h^2+(2pi/3)b^2), slope
  jetGrowth with slot thickness offset. Caller distance
  path length positive, negative distance outside model.
- Sole runtime consumer plunge deliver: slot width=
  (1+entrainment)water/(2rx speed), path per layer from
  jet slope, next unresolved fraction at layer k is
  1-resolvedFraction(effectiveWidth(width,path(k+1))/dx),
  final layer next0. Difference left-next deposits
  unresolved momentum stress that layer, arrival left
  deposits all remaining above shallow bed. Geometry key
  samples resolvedFraction(1), effectiveWidth(.1,dy),
  jetGrowth to invalidate seed after math changes.
- Babylon contract: exact jetGrowth, quadrature nodes,
  weights, thin-sheet switch .45, effective width excess
  and1.124 transition. This is CPU solver mathematics,
  not shader foam tuning. Approximating resolved fraction
  as clamp(width/dx) changes depth distribution of jet
  momentum, pool circulation, gas source placement through
  coupled state, and startup seed validity.

### 12.33 Falls sheet, launch sections, aerated jets, and spray

- falls.js imports portClip from waterline.js, THREE,
  LIP, level, noise, rand, smooth from world.js, and
  westShelf, fallImpacts, fallSections from landings.js.
  westShelf has no runtime use in this file. Exports are
  fallsGLSL, aerationTexture, launchGeometry, makeJets,
  and re-exported fallImpacts. Landings section 12.31
  supplies section and impact records. Waterline section
  12.23 supplies portClip and wetToe.
- Sole runtime consumer is water.js. It injects fallsGLSL
  into the water fragment shader and calls
  makeJets(uniforms). Initial fallPlane is Vector4(
  center(TOE), .5*(LIP+TOE), level(TOE), DROP),
  lipToe is Vector2(LIP,TOE), sheetClock starts0, and
  fallLift starts Vector2(0,0). Per update fallLift is
  set to (lip,pool), fallPlane.z=level(TOE)+pool,
  fallPlane.w=DROP+lip-pool, and sheetClock advances
  dt*(.88+flow*.12). fallPlane.x is unused by falls.js,
  fallPlane.y is the sheet intersection z, fallPlane.z
  is pool level, fallPlane.w is current drop.
- tools/sheet-roughness.mjs imports aerationTexture and
  launchGeometry, reads launchGeometry([]).attributes and
  aerationTexture().image.data. Attribute names, channel
  meanings, deterministic seeds, and texture bytes are
  therefore tool contracts, not private implementation.
- falls.js contains no low or portable tier define.
  Omitting shell, return fans, ledge packets, or edge
  spray in a Babylon tier is a named behavior difference,
  not an equivalent fallback.

#### River lip and ray sheet in fallsGLSL

- waterfall(bedColor,lighting) assumes vProfile, atlas,
  and clock from water.js. t=vProfile.y,
  lip=1-smoothstep(.065,.13,t), eddies is atlas channel b
  at (.16*vProfile.x,t-.64*clock), edge mixes
  (.042,.128,.106) to (.62,.71,.72) by
  smoothstep(.32,.69,eddies), result mixes bedColor to
  edge*(.54+.46*lighting) by lip. The shallow-water grid
  remains continuous for field views. In natural mode
  shadeRiver culls its steep face, leaving lip and toe.
- sheetAlongRay(color,ray,beneath) returns color when
  ray.z>-.07, vWorld.z<=lipToe.y, or vWorld.z>55.
  Initial distanceToSheet=(fallPlane.y+.68-vWorld.z)/ray.z
  and crest=1. It assumes vWorld, atlas, clock,
  sheetClock, climate, fallPlane, and lipToe.
- Beneath branch intersects the outgoing ray with the
  central ballistic arc y=lip-drop*t*t,
  z=lipZ+run*t. slope=ray.y/max(.01,-ray.z),
  run is fallImpacts[0].z-LIP baked into GLSL with
  toFixed(2), drop=fallPlane.w, b=.5*slope*run/drop,
  disc=b*b+(fallPlane.z+drop-vWorld.y
  -slope*(vWorld.z-lipToe.x))/drop,
  t=b+sqrt(max(0,disc)),
  crest=smoothstep(-.018,.018,disc)
  *(1-smoothstep(1,1.13,t)), and distanceToSheet=
  (lipToe.x+run*min(t,1)-vWorld.z)/ray.z.
- Sheet point p=vWorld.xy+ray.xy*distanceToSheet.
  height=(p.y-fallPlane.z)/fallPlane.w,
  flight=sqrt(saturate(1-height)),
  spread=smoothstep(0,.49,.53-height).
  trunk=abs(p.x-mix(-2.48,-4.08,flight))/(3.58+.64*flight).
  west=abs(p.x-mix(-8.14,-9.77,flight)
  +1.86*(1-smoothstep(0,.24,height)))/1.53.
  east=abs(p.x-2.65+1.83*spread)/1.76.
  far=abs(p.x-2.65-1.76*spread)/1.57.
  outline=min(min(trunk,west),min(east,far)).
  coverage=smoothstep(-.08,.04,height)
  *(1-smoothstep(.94,1.03,height))
  *(1-smoothstep(.66,1.17,outline)).
- Beneath shading uses uv=(p.x+.64*flight,
  flight-.64*sheetClock), rope=textureLod(atlas,
  uv*(.235,.64),.65), lace=textureLod(atlas,
  uv*(.64,1.73)+.067*(rope.rg-.5),.78),
  density=.66*rope.b+.42*lace.b+.22*flight-.15*outline,
  beads=smoothstep(.348,.794,density), spray mixes
  (.084,.14,.148) to (.576,.663,.693), then
  spray*=.71+.54*lace.g-.37*climate.y,
  fringe=smoothstep(-.02,.064,height)
  *(1-smoothstep(.72,1.14,outline+.24*(rope.b-.51))),
  return mix(color,spray,crest*fringe*.91).
- Above shading uses pulse atlas b at
  (p.x*.128,(flight-clock*.64)*.44), shade mixes
  (.042,.083,.095) to (.52,.61,.64) by
  smoothstep(.25,.71,pulse-.17*outline+.14*flight),
  return mix(color,shade,.76*coverage). Explicit texture
  LOD .65 and .78 must become WGSL textureSampleLevel.

#### Aeration texture

- aerationTexture uses rand(11373), n=256, and a
  Float32Array of n*n random values in row-major order.
  tile(x,y,k,o) scales x and y by k, floors to ix and iy,
  mask=k-1, fractional parts are smoothed by
  x*x*(3-2x) and y*y*(3-2y), columns are
  a=(ix&mask)+o and b=((ix+1)&mask)+o, rows are
  c=(iy&mask)*n and d=((iy+1)&mask)*n, result is the
  bilinear interpolation table[c+a], table[c+b],
  table[d+a], table[d+b]. Offsets select shifted periodic
  subtiles. Preserve seed, call order, offsets, and wrap.
- pack(x)=clamp(round(255*x),0,255). For pixel i,j,
  u=i/n, v=j/n, byte index k=4*(i+j*n),
  x=u+.102*tile(u,v,4,0)+.019*tile(u,v,16,9),
  y=v+.117*tile(u,v,4,4)+.014*tile(u,v,32,33),
  a=tile(x,y,4,25)-.5, b=tile(x,y,8,66)-.5,
  c=tile(x,y,16,74)-.5, d=tile(x,y,32,90)-.5,
  e=tile(x,y,64,124)-.5, f=tile(x,y,128,128)-.5,
  broad=.84*a+.44*b+.26*c+.12*d,
  detail=.78*c+.54*d+.31*e+.24*f.
  RGBA is pack(.50+broad),
  pack(.49+.65*b+.38*c+.42*d+.46*e+.24*f),
  pack(.5+detail), pack(1-abs(2.8*detail+.92*broad)).
- THREE.DataTexture is 256 by256 RGBA8, RepeatWrapping
  both axes, LinearFilter magnification,
  LinearMipmapLinearFilter minification, generated
  mipmaps, needsUpdate true, no sRGB colorspace. Babylon
  equivalent is a linear raw texture with repeat wrap and
  trilinear mip sampling. Mips preserve mean brightness
  of small bubbles across the pool. Replacing it with the
  atlas or a generic noise texture changes every jet,
  fan, spray packet, and sheet-roughness result.

#### Launch geometry core sections

- launchGeometry(emitters) mutates emitters and returns
  one BufferGeometry containing core jet sections, return
  fans, and ledge spray quads. Arrays are positions,
  normals, stream, profile, endLift, index. gravity=9.81,
  launch=fallSections(). Closed transverse sections are
  perpendicular to launch velocity. Each parcel retains
  launch location and time as material coordinates.
  Independent horizontal momentum across the lip splits
  the dense core.
- shelf(i,parent) reads hit=fallImpacts[i] and parent
  launch y, width, vy. age=(vy+sqrt(vy*vy
  +2*gravity*(py-hit.y)))/gravity,
  scale=i===5?1:pw/hit.rx, seed=(parent+1)*17.63,
  across(x)=seed+(x-hit.x)*scale. east=shelf(2,2),
  west=shelf(5,1). A collision inherits time and lateral
  position from the arriving sheet, so both sides of a
  split sample the same broad swell.
- westTail is {x:-9.77,y:level(-31.03)+.05,z:-31.03,
  rx:1.26,strength:.37}. The western parent continues
  through rock so the exposed inner margin falls without
  interruption. Its outer margin strikes the shoulder
  near y=3.
- For section i, x0,z0,y0,width w,thickness depth,vy,
  cols,rows come from launch[i]. chute is i===5.
  source is west for chute, east for i>2, otherwise null.
  end is westTail for i===1, fallImpacts[1] for chute,
  otherwise fallImpacts[i].
  flight=(vy+sqrt(vy*vy+2*gravity*(y0-end.y)))/gravity,
  seed=(i+1)*17.63.
- Row j=0..rows has age=-.21+(flight+.32)*j/rows,
  fraction=max(0,age/flight), inlet=smooth(-.21,0,age).
  Inlet starts submerged .21 seconds before launch and
  geometry continues .11 seconds beyond nominal flight.
- Column k=0..cols has theta=2*pi*k/cols,
  lateral=sin(theta), front=cos(theta),
  u=lateral*(.84+.16*lateral*lateral), origin=u*w,
  coarse=noise(origin*1.07,seed),
  ridges=.57*coarse+.34*noise(origin*2.83,seed+4)
  +.16*noise(origin*6.4,seed+18), fork=i>2.
  vx=(end.x-x0+(end.rx-w)*u+(fork?.18:.33)*coarse)/flight.
  ledge is i===2. split is .44*ridges-.32*u for chute,
  -.77+.35*ridges for ledge, .78*ridges-.79*u for i===4,
  otherwise (fork?.51:.78)*ridges.
  vz=(end.z-z0+split)/flight.
- down=gravity*age-vy, speed=hypot(vz,down),
  radius=depth*(.83+.24*ridges)*sqrt(vz/speed)
  +(.08+.42*fraction*fraction)*end.strength,
  tangentY=vz/speed, tangentZ=down/speed,
  x=x0+origin+vx*age. Jet thins as it accelerates.
  Breakup entrains air and fills the lower section.
- lip is .23*noise(.48*origin,seed+38) for i===0,
  -.20*u for chute, otherwise0.
  y=y0+vy*age-.5*gravity*age*age
  +front*radius*tangentY+(fork?.25:.15)*ridges
  *(1-fraction)-.48*(1-inlet)
  +lip*inlet*(1-smooth(.07,.43,fraction)).
  z=z0+vz*(ledge?min(flight,age):age)
  +front*radius*tangentZ. Upper right stream enters the
  slab top rather than its front face. Eastern tongue
  inner edge overshoots the outer edge on a slanted wall.
- At j===0, k<cols, front>-.08, push emitter
  {x:x0+origin,y:y0,z:z0,vy,vx,vz,flight,u,front,
  thickness:depth*(.83+.24*ridges),
  strength:end.strength,ledge}. Emitter order is section
  order, then increasing k. Edge spray depends on it.
- Vertex position is (x,y,z). Normal is
  (lateral*radius/w,front*tangentY,front*tangentZ), not
  normalized in geometry. exposure is
  ledge?1-smooth(.82,1.04,fraction):1.
  across is source.across(x0+origin) when source exists,
  otherwise origin+seed. stream is
  (across,age+(source age or0),fraction,inlet*exposure).
  profile is (radius,u,ridges,fork?1:0).
  f2=min(1,fraction*fraction), endLift is
  (fork?0:1-f2,ledge?0:f2). Jets starting or landing on
  granite stay pinned at that endpoint.
- Core indices for k<cols and j<rows use
  next=id+cols+1 and triangles (id,next,id+1),
  (next,next+1,id+1). Winding and default FrontSide
  material culling are part of the visible result.

#### Return fans and ledge spray packets

- coreLength=index.length after core sections and before
  fans and spray. It is an index count, not vertex count.
  Opaque draw uses only this range. Shell draw uses all.
- Return fans use pulse=rand(2862) and configurations
  [impact,count] = [0,8],[1,3],[3,3],[4,3]. Random call
  order per fan is u, z0, rises, distance, yaw, fan, seed.
  u=(m+.31+.38*pulse())*2/count-1,
  x0=hit.x+u*hit.rx, z0=hit.z+hit.rz*(.18+.7*pulse()),
  rises=(.56+.46*hit.strength)*(.82+.61*pulse())
  *(i===4?1.26:1), flight=2*sqrt(2*rises/gravity),
  distance=(1.75+1.94*pulse())*(.81+.43*hit.strength),
  yaw=(i===1?.56+.36*u:i===4?-.59+.39*u:.72*u)
  +.76*(pulse()-.5), fan=(.36+.32*pulse())*(i===1?.62:1),
  seed=pulse()*117, cols=10, rows=11.
- Fan grid t=j/rows, s=2*k/cols-1, theta=yaw+fan*s,
  dx=sin(theta), dz=cos(theta),
  lobe=noise(seed+1.53*s,seed),
  width=distance*(1+.15*lobe)*(i===1?.77:1),
  peak=rises*(1-.47*s*s+.12*lobe),
  vertical=4*peak*(1-2*t), h=4*peak*t*(1-t).
  Position is (x0+dx*(.46+t*width),hit.y-.41+h,
  z0+dz*(.46+t*width)). Normal is
  (-vertical*dx,width,-vertical*dz).
  stream=(seed+1.02*s,t*flight,t,h),
  profile=(.32,s,lobe,-1), endLift=(0,1).
  Same index pattern as core. Impact momentum turns
  upward, fans overlap jet feet, launch energy varies
  along contact and incoming wave. Western ramp fans
  retain lateral momentum and turn away from rock.
- Ledge spray uses spray=rand(92366), sources [east,west]
  in that order, ramp means west, count=166 for ramp and
  284 for east. Random call order per packet is u, z, vx,
  vy, vz, size, phase. spill is m%5===0,
  u=(spill?.94:1.89)*(spray()-.5), x=hit.x+u*hit.rx,
  y=hit.y+(ramp?.08-.26*u:-.04-.18*u),
  z=hit.z+hit.rz*(.61+.42*spray()),
  vx=(ramp?.71+1.19*u:1.83*u)+1.82*(spray()-.5),
  vy=spill?.11+.97*spray():1.05+(ramp?2.73:2.97)*spray(),
  vz=(ramp?2.31:2.92)+1.86*spray()+(spill?1.32:0),
  flight=(vy+sqrt(vy*vy+2*gravity*1.23))/gravity,
  seed=across(x),
  size=spill||m%3===0?.13+.24*spray():.007+.022*spray(),
  phase=spray(). Eastern impact kicks sideways, thinner
  forward spill passes the gap, western ramp turns inward.
- Each ledge packet is four vertices at same position.
  Normal stores launch velocity (vx,vy,vz).
  stream=(seed,source age,phase,flight).
  profile=(k===1||k===2?1:-1,k<2?-1:1,size,-2).
  endLift=(0,0). Indices are (id,id+1,id+2),
  (id,id+2,id+3). Nominal free-fall lifetime uses 1.23 m
  drop. Realized travel depends on launch pulse and drag.
- Geometry attributes are Float32 position3, endLift2,
  normal3, stream4, profile4, with setIndex(index),
  userData.coreLength, computeBoundingSphere, then
  boundingSphere.radius+=1.55. Attribute multiplexing:
  profile.w>=0 core, -1 return fan, -2 ledge spray.
  stream.w is inlet exposure, fan height, or spray flight
  by class. Normal is section normal, fan normal, or
  spray velocity by class. Do not normalize or repack
  without preserving shader class dispatch.

#### Jet vertex shader

- Common shader includes common and packing, uniform
  bubbles, clock, discharge, varyings vMaterial and
  vSection vec4, vRim float, vP and vN vec3, vShadow.
  Vertex includes fog and shadow pars. When
  USE_SHADOWMAP and NUM_DIR_LIGHT_SHADOWS>0 it declares
  directionalShadowMap array. Attributes stream and
  profile vec4, endLift vec2, uniform fallLift vec2.
  Main flow=clamp(sqrt(discharge),.57,1.55).
- SHELL ledgeSpray(flow) runs only for profile.w<-1.5.
  t=fract(clock/stream.w+stream.z), age=t*stream.w,
  uv=(stream.x,stream.y+age-clock), uv.x+=.415*uv.y,
  wave=bubbles at uv*(.132,.42),
  packet=smoothstep(.26,.71,wave.r),
  v=normal*(.77+.34*packet)*(.71+.29*flow)
  +vec3(wave.gba-.5)*1.43. Incoming packet broad swell
  sets launch strength. Successive flights inherit a new
  velocity, released packets fly freely.
- diffuse=step(.095,profile.z), drag=.25+1.51*diffuse,
  damping=exp(-drag*age), travel=(1-damping)/drag,
  p+=travel*v, p.y-=9.81*(age-travel)/drag,
  v*=damping, v.y-=9.81*travel. Fine spray has drag1.76,
  beads drag.25. This is exact linear-drag integration.
- eye=mat3(viewMatrix)*(p-cameraPosition),
  speed=mat3(viewMatrix)*v,
  d=speed.xy-speed.z*eye.xy/min(-.1,eye.z),
  dir=normalize(d+vec2(.0001)),
  radius=profile.z*(.6+.75*t)*(.72+.58*packet),
  off=profile.x*vec2(dir.y,-dir.x)*radius
  +profile.y*(dir*radius+d*(.009+.033*diffuse)),
  gate=smoothstep(.005,.16,t)*(1-smoothstep(.53,.98,t)),
  alpha=gate*(.18+.82*packet)*mix(.8,.139,diffuse)*flow,
  support=sqrt(max(0,1-diffuse*sqrt(.000879
  /max(.000879,alpha)))),
  p+=vec3(off*support,0)*mat3(viewMatrix).
  Row-vector matrix multiplication is view-to-world for
  the billboard offset. Support crops diffuse quads where
  alpha envelope 1.82*alpha*(1-r*r)^2 falls below .0016
  and scales UVs so visible interior does not shrink.
  vMaterial=(profile.xy*support,t,alpha),
  vSection=(wave.gb,diffuse,-2), vRim=0, vN=(0,1,0).
  Ledge spray does not add fallLift.
- jet(flow) handles core and fans. t=stream.z,
  uvw=(stream.x,stream.y-clock), uvw.x+=.415*uvw.y,
  swell=bubbles uvw*(.132,.42),
  air=bubbles uvw*(.217,.69),
  disturbance=(.85*(swell.r-.5)+.43*(air.g-.5))
  *(.62+.38*flow), n=normalize(normal). Disturbances
  sweep across lip at .415 m/s. Age minus clock stays
  constant on a parcel, preserving pattern down the fall
  while successive wraps sample different tile regions.
- Fan branch profile.w<0: surge=stream.w,
  p.y+=surge*(.44*(flow-1)+.42*disturbance
  +.08*(air.g-.5)), p.x+=surge*.26*(swell.g-.5),
  p.z+=surge*(.39*(flow-1)+.29*disturbance),
  outward=.10*surge*(air.b-.5). Rising front swells as a
  packet hits and breaks into thinner fringe.
- Core branch: spread=stream.w*(.065+.52*t)
  *(1-.31*profile.w),
  outward=disturbance*spread+(flow-1)*profile.x*.51,
  p.y+=.31*disturbance*stream.w
  *(1-smoothstep(.08,.39,t))*(1-profile.w),
  p.x+=(swell.g-.5)*spread
  *(.62+.86*smoothstep(.72,1,t)*abs(profile.y)),
  kick=profile.w*smoothstep(.02,.18,t)
  *(1-smoothstep(.31,.59,t)),
  p.x+=kick*(.38*(swell.r-.5)+.29*profile.y*disturbance),
  p.y+=kick*.52*disturbance,
  plume=1-smoothstep(.45,4.34,p.y),
  p.x+=plume*profile.y*(.27+.77*swell.r)
  *(1-.38*profile.w), p.z+=plume*(.19+.43*air.r),
  p.z+=(flow-1)*.62*t*stream.w. Redirected jet swells
  beyond stone, contact and pool trajectory stay pinned,
  tail entrains air and fans before impact.
- SHELL adds outward+=stream.w*(.024
  +(.46+.51*air.b)*t*swell.g+.074*air.r)
  *(1-.4*abs(profile.w))*(profile.w<0?.33:1).
  Then p+=n*outward. SHELL core slip=.183*t*t and
  uvw+=vec2(.415*slip+.39*t*(swell.r-.5),slip).
  Entrained spray lags quadratically with zero slip at
  release. Outward expansion still follows original jet.
- p.y+=dot(endLift,fallLift), vN=n,
  vMaterial=(uvw,t,min(stream.w,1)), vRim=abs(profile.y),
  density=.125*(profile.z+.91*(flow-1))
  +.32*disturbance,
  lead=clamp(.55*profile.z+.40*disturbance+.05,-.225,.225),
  vSection=(profile.x*flow,density,lead,profile.w).
  Faster deeper flood flow entrains more air. Protruding
  runnel lead carries sill relief and launch swell.
- Main selects ledgeSpray only in SHELL when
  profile.w<-1.5, otherwise jet. vP=p, vShadow=1.
  With shadowmap, shadow=directionalShadowMatrix[0]
  *vec4(p,1), s=shadow.xyz/shadow.w. Only when all s in
  (0,1), depth=unpackRGBAToDepth(directionalShadowMap[0]
  at s.xy), vShadow=.12+.88*step(
  s.z+directionalLightShadows[0].shadowBias,depth).
  Binary first-map shadow, no PCF. Outside frustum or no
  shadow define leaves vShadow=1.
- mvPosition=viewMatrix*vec4(p,1),
  gl_Position=projectionMatrix*mvPosition, fog_vertex.
  Model transform is identity. Babylon port must either
  keep jets in world space or transform p, vP, normals,
  shadow position, and billboard offsets consistently.

#### Jet fragment shader

- Fragment includes fog pars, sceneColor, sceneDepth,
  terrainScale, clipPlanes vec2, fallPlane and climate
  vec4, submerged and waterline bool, portClip, sunDir.
  t=vMaterial.z, p=vMaterial.xy.
- SHELL ledge spray branch vSection.w<-1.5 discards when
  waterline and wetToe(vP-cameraPosition,
  vP.y-fallPlane.z,1). fleck=bubbles at
  vSection.xy+vec2(.128,.158)*p+vec2(.027*t,.083*t),
  diffuse=vSection.z, falloff=max(0,1-dot(p,p)),
  fine=smoothstep(.16,.83,.63*fleck.g+.37*fleck.b),
  alpha=falloff*vMaterial.w
  *mix(.93,falloff*(.19+1.63*fine),diffuse),
  spray mixes (.50,.61,.68) to (1.36,1.50,1.58) by
  vShadow, forward=pow(saturate(dot(sunDir,
  normalize(vP-cameraPosition))),4),
  spray*=.83+.34*fine+.54*forward*vShadow.
  Warm climate multiplies mix(vec3(1),
  vec3(1.16,.88,.68),climate.x*vShadow). Overcast
  multiplies mix(vec3(1),vec3(.58,.67,.73),climate.y).
  Output alpha=min(.9,alpha), then tonemapping,
  colorspace, fog chunks, return.
- Core and fan shading samples uvw=p*(.132,.42),
  low=bubbles uvw, shear=(low.rg-.5)*(.037+.071*t),
  ropes=bubbles p*(.43,.57)+shear,
  skin=p+vec2(0,.064*t*t),
  lace=bubbles skin*(.59,1.62)+shear+.083*(ropes.rg-.5).
  Thick glassy channels gather air. Long eddies shear
  into finer structures. Fine strands lag jet center as
  drag tears surface, preserving lip release time.
- Discard waterline wetToe as spray branch. Discard when
  submerged or waterline and vP.y<fallPlane.z-.08
  +.21*(low.r-.5)+.13*(lace.b-.5). Airborne mesh extends
  below moving toe to avoid cracks from above. From pool,
  submerged jet is handled as 3D gas cloud elsewhere.
  Hidden skirt must not become straight underwater wall.
- fork=max(vSection.w,0), surge=max(-vSection.w,0),
  ragged=smoothstep(.71-.13*fork-.3*surge
  +.25*(low.r-.5),1,vRim)
  *(.27+.73*t+.26*fork+.39*surge),
  density=.53+vSection.y+.092*(low.r-.5)
  +.33*(ropes.r-.5)+.19*(lace.b-.5),
  impact=mix(smoothstep(.78,1.04,t+.13*(low.g-.5)),
  4*t*(1-t),surge),
  splashEdge=impact*smoothstep(.57,.96,vRim),
  air=smoothstep(.25,.96,density+.13*t+.12*fork
  +.14*impact+.095*surge).
- trunk=(1-smoothstep(.52,.91,vRim))*(1-fork-surge),
  shift=trunk*max(0,4*t*(1-t))*vSection.z,
  depth=t+shift+.157*(low.r-.5)+.115*(ropes.g-.5),
  frothy=trunk*smoothstep(.265,.79,depth),
  air=mix(air,max(air,.796+.153*(lace.b-.5)),frothy),
  air+=2.2*shift*air*(1-air). Depth here is froth clock,
  not metric depth. Lead shift keeps parcel clock slope
  positive, at least .1. Core breaks into bright optically
  thick mixture, thin side channels keep translucent edge.
- fullness=.46*ropes.g+.31*lace.r+.23*lace.b,
  voids=1-smoothstep(.23,.51,fullness),
  air*=1-.33*voids*smoothstep(.09,.52,t)
  *(1-.24*fork-surge). Fine stretched channels vent air
  between ropes, continuous basal film remains.
  V=normalize(cameraPosition-vP),
  crest=(1-fork-surge)*(1-smoothstep(0,.23,t))
  *smoothstep(.01,.57,V.y), air*=1-.38*crest.
  Upstream pool remains visible through glassy first roll
  from trail above ledge.
- geometric=normalize(cross(dFdx(vP),dFdy(vP))),
  N=normalize(mix(normalize(vN),geometric,
  .31-.18*fork-.20*surge)
  +vec3(ropes.g-.5,.39*(lace.r-.5),.27*(ropes.b-.5))),
  facing=abs(dot(N,V)), sun=saturate(dot(N,sunDir)),
  forward=pow(saturate(dot(sunDir,-V)),4).
  WGSL needs dpdx and dpdy. Geometric normal sign follows
  winding and view. facing uses abs, sun does not.
- toSun=vec2(sunDir.x*.068,-sunDir.y*.104),
  blocker=bubbles(uvw+toSun).r,
  shelter=smoothstep(.02,.43,blocker-low.r
  +.12*(.5-ropes.r)),
  scatter=air*(.20+.42*frothy+.11*forward)
  *(1-.31*fork-surge), fill=mix(vShadow,1,scatter),
  irradiance=(.66+.48*fill+.36*sun*vShadow)
  *(1-.44*shelter),
  lightEdge=pow(1-facing,2)*(.22+.54*forward)*vShadow.
  Upstream bulge on light ray shades folds under lip and
  undersides. Multiple scattering fills sheltered core,
  solar term remains cliff occluded.
- foam mixes (.29,.37,.44) to (.81,.87,.88) by fill,
  foam*=irradiance*(.64+.44*lace.r+.29*ropes.g
  +.21*impact), foam+=lightEdge*vec3(.69,.78,.81),
  foam*=1+(.12+.25*forward)
  *smoothstep(.48,.77,fullness)*(1-.24*fork-surge),
  foam*=1-surge*(.11+.46*smoothstep(.51,.86,t)).
  Warm and overcast climate multipliers match spray.
  Values above1 are linear HDR before tonemapping.
- SHELL core and fan opacity:
  flecks=.58*lace.g+.47*ropes.b+.34*(lace.a-.5),
  opacity=smoothstep(.43,.79,flecks+.29*(low.g-.5))
  *(.09+.49*t+.25*air+.35*ragged)*vMaterial.w,
  opacity*=smoothstep(.035,.17,1-vRim+.29*lace.r),
  opacity*=1-.55*splashEdge. vMaterial.w is inlet
  exposure for core and capped fan height for fans.
  Air drag pulls thin surface into knots. Dense beads
  veil core, clear water shows between them.
- SHELL surge>.5 replaces opacity and foam:
  fine=bubbles p*(.91,1.87)+.11*lace.gb, froth=fine.g,
  body=.29+.42*lace.g+.29*ropes.g+.59*(froth-.5),
  opacity=.77*smoothstep(.12,1.04,body)
  *smoothstep(.065,.49,facing)
  *(1-smoothstep(.27,.96,vRim))
  *smoothstep(.07,.64,vMaterial.w),
  cloud=.45*lace.g+.39*froth+.29*fine.a
  +.27*(ropes.r-.5), white=smoothstep(.26,.82,cloud),
  foam=mix(vec3(.066,.110,.129),
  foam*(.71+.53*white),white).
  Shell output is vec4(foam*(1.05+.51*lace.b),
  min(1,opacity)).
- Opaque core refraction uses
  screen=gl_FragCoord.xy/textureSize(sceneDepth,0),
  screen.y+=1-terrainScale,
  uv=screen+vec2(1,terrainScale)
  *(mat3(viewMatrix)*N).xy*(.008+.016*(1-air)),
  d=-perspectiveDepthToViewZ(sceneDepth at uv .r,
  clipPlanes.x,clipPlanes.y),
  gap=max(0,d-1/gl_FragCoord.w),
  path=min(.14+gap,vSection.x*(.30+1.76*facing)).
  sceneColor and sceneDepth are pre-falls opaque scene
  copies. terrainScale viewport offset and clipPlanes
  near/far are pass contracts. 1/gl_FragCoord.w is view
  depth. Path approximates lenticular section thickness
  and limits it on contact.
- fringe=.57*lace.g+.43*ropes.b,
  edge=(.42+.16*smoothstep(.84,.99,vRim))*ragged
  +.21*splashEdge. Discard fringe<edge-.028.
  tau=exp(-path*(vec3(2.15,1.12,.91)+air*4.3)),
  rock=sceneColor at mix(screen,uv,
  smoothstep(.01,.23,gap)),
  inside=vec3(.021,.079,.084)*(.49+.77*irradiance),
  col=mix(inside,rock,tau),
  col=mix(col,rock,.63*crest*(1-.83*vMaterial.w)),
  whitening=air*(.61+.31*air)*(.97+.13*lace.a),
  col=mix(col,foam,whitening),
  col+=vec3(.13,.16,.18)*pow(1-facing,4)*(1-air),
  col*=.53+.47*smoothstep(.025,.34,gap),
  coverage=smoothstep(edge-.043,1.26*edge+.027,fringe),
  col=mix(rock,col,coverage*(1-.34*splashEdge)),
  alpha=1. Thin section vents first. Intermediate veil
  attenuates cliff instead of cutting hard opaque flap.
- Fragment ends tonemapping_fragment,
  colorspace_fragment, fog_fragment in that order.
  Babylon port must preserve linear HDR, fog after color
  conversion as in source, derivative normal, explicit
  LOD, scene copy timing, and destination alpha.

#### Edge spray instances

- edgeSpray(emitters,uniforms) builds InstancedBuffer
  Geometry quad positions (-.5,-.5,0),(.5,-.5,0),
  (.5,.5,0),(-.5,.5,0), index 0,1,2,0,2,3.
  r=rand(611890). Per emitter count=
  9+4*strength+(9+3*strength)*abs(u). Loop i<count, so
  fractional count effectively rounds up. Budget shares
  by flow strength and favors free edges.
- Per instance random order is origin x, then pulse xyzw.
  origin=(e.x+(r()-.5)*.25,e.y,e.z,e.flight),
  pulse=(r(),r(),r(),r()),
  velocity=(e.vx,e.vy,e.vz,e.u),
  section=(e.front,e.thickness,e.strength,e.ledge?1:0).
  Instanced Float32 attributes origin, pulse, velocity,
  section, each vec4. instanceCount=origin.length/4.
- ShaderMaterial name Sheet breakup, transparent true,
  depthWrite false, fog true, uniforms are shared falls
  uniforms. Shader uses fallLift, clock, discharge,
  sunDir. Bubbles uniform is present but unused here.
  Depth test remains enabled. Default FrontSide and
  normal blending remain enabled.
- Vertex time=clock/origin.w+pulse.x, t=fract(time),
  cycle=fract(floor(time)*.61803399+pulse.y),
  age=origin.w*t, vel=velocity.xyz, u=velocity.w,
  p=origin.xyz+vel*age, p.y-=4.905*age*age,
  p.y+=mix(origin.z<-37?fallLift.x:0,
  (1-section.w)*fallLift.y,t*t), vel.y-=9.81*age,
  speed=length(vel.yz),
  radius=section.y*sqrt(vel.z/speed)
  +(.08+.42*t*t)*section.z,
  flow=clamp(sqrt(discharge),.57,1.55).
  Position is evaluated from age on GPU. Successive
  launches sample different pulse and sideways speed.
- detach=.075+.51*pulse.z, dt=max(0,t-detach),
  spread=(.14+1.55*cycle*cycle)*dt,
  p.x+=u*(spread+.16*pulse.z*t),
  radial=(radius*section.x+.33*spread)*(.6+.4*flow),
  p.yz+=vec2(vel.z,-vel.y)*(radial/speed),
  p.z+=(flow-1)*.62*t+(.08+cycle)*dt.
  Origin z<-37 selects lip lift at start, otherwise0.
  End lift is pool lift except ledge emitters get0.
- mvPosition=viewMatrix*vec4(p,1),
  vel.x+=u*(.14+1.55*cycle*cycle+.16*pulse.z)/origin.w,
  vel.z+=(.62*(flow-1)+.08+cycle)/origin.w,
  v=mat3(viewMatrix)*vel,
  motion=v.xy-v.z*mvPosition.xy/min(-.1,mvPosition.z),
  dir=normalize(motion+vec2(.0001)),
  width=max(.008+.033*pulse.w*pulse.w,
  -mvPosition.z*.00079),
  streak=width+(.003+.009*pulse.z)
  *min(1.65*speed,length(motion)),
  mvPosition.xy+=position.x*vec2(dir.y,-dir.x)*width
  +position.y*dir*streak, vUV=position.xy*2.
  Velocity resolves after shedding and projects into
  image plane. Foreshortened drops stay compact.
- vOpacity=smoothstep(0,.164,dt)
  *(1-smoothstep(.83-.14*section.w,1,t))
  *(.24+.62*cycle)*(.5+.5*pulse.w)*(.44+.56*flow)
  *(.58+.42*smoothstep(.48,.95,
  dot(sunDir,normalize(p-cameraPosition))))
  *(1-.63*smoothstep(16,48,-mvPosition.z)).
  Ledge spray fade starts t=.69, other edge spray .83.
  Fragment weight=max(0,1-dot(vUV,vUV)), color
  vec3(1.5,1.65,1.73), alpha=weight*vOpacity, then
  tonemapping, colorspace, fog. Mesh renderOrder=7.

#### makeJets assembly and Babylon contract

- makeJets(uniforms) creates Group named Granite
  spillways, emitters=[], geometry=launchGeometry(
  emitters), shared={...uniforms,bubbles:{value:
  aerationTexture()}}. Uniform objects are shallow-shared
  with water.js. Bubbles texture is created once per
  makeJets call. Clock, discharge, fallLift, fallPlane,
  climate, sunDir, sceneColor, sceneDepth, terrainScale,
  clipPlanes, submerged, and waterline updates must reach
  both jet materials and edge spray where used.
- Shell loop order is false then true. Materials are
  ShaderMaterial named Plunging water and Aerated fringe,
  uniforms shared, lights true, fog true, defines {}
  or {SHELL:1}, transparent=shell, depthWrite=!shell.
  Side, depthTest, and castShadow are defaults:
  FrontSide, depth test on, castShadow false.
  receiveShadow=true on both meshes enables shadow
  defines and uniforms for custom shader.
- Shell blending is CustomBlending, blendSrc SrcAlpha,
  blendDst OneMinusSrcAlpha, blendSrcAlpha Zero,
  blendDstAlpha One. Destination alpha identifies side
  of waterline during immersion. Transparent fringe
  carries light across port but cannot turn underwater
  ray into above-water geometry hit. Babylon render
  target and blend state must preserve destination alpha
  exactly. Ordinary transparent sorting is not enough.
- Shell mesh uses full geometry. Opaque mesh uses new
  BufferGeometry sharing same attribute objects and same
  index, drawRange(0,coreLength), same boundingSphere
  object. Dilute return spray uses only translucent pass.
  Opaque water shares GPU buffers and ends before fan and
  spray indices. RenderOrder opaque0, edge spray7,
  shell14. Edge flecks boundingSphere is clone of jet
  boundingSphere, assigned to both mesh.boundingSphere
  and geometry.boundingSphere. Group returns opaque,
  shell, flecks in creation order.
- Babylon/WGSL port needs two draws over shared buffers
  plus instanced edge spray, class dispatch by profile.w,
  vertex texture sampling at explicit LOD, fragment
  derivatives, textureDimensions, reciprocal gl_FragCoord
  w equivalent, perspective depth reconstruction, packed
  shadow depth decode, first shadow map binary test, fog,
  tonemapping, colorspace order, scene color/depth copy
  before opaque falls, terrainScale offset, identity
  world transform, FrontSide winding, render orders, and
  shell destination-alpha preservation.
- Deterministic seeds are aeration11373, fans2862,
  ledge spray92366, edge spray611890. Preserve random
  call order and emitter order. Preserve noise, smooth,
  level, LIP, fallSections, and fallImpacts from their
  owning sections. Banned substitutions: generic falls
  plane, alpha curtain texture, generic particle system
  replacing material-coordinate sections, dropping return
  fans, ledge packets, or edge spray, replacing aeration
  texture with atlas noise, normalizing geometry normals,
  merging opaque and shell into one transparent draw,
  sampling scene depth after falls, or treating shell as
  ordinary transparent material without alpha preservation.

### 12.34 Reservoir vortex flow, outlet refinement, and intake shader

- Vortex cluster is vortex-flow.js, vortex-mesh.js, and
  vortex-shader.js. It models a free-surface vortex over
  the deep channel east of the settlement. Distances are
  metres. Time-lapse gate and local swirl run on different
  scales so crest motion stays legible during drawdown.
  The drain deforms the same lake surface that carries
  wind waves. Reflection, depth, light, refraction, and
  shore clipping see the funnel. No second translucent
  disk or screen-space cutout is equivalent.
- Runtime consumers are water.js, reservoir.js,
  lake-reveal.js, audio.js, lite.js, vortex-drift.js, and
  lite-vortex.js. Reservoir, drift, lite vortex, reveal,
  audio, and lite remain extraction debt. Their use of
  state, parcel invariants, and foldPose is recorded here
  as consumer contract. Landscape RESERVOIR define is a
  separate terrain lakeDrop variant, not sink shader.

#### Vortex state and reversible clock

- EYE_X=23.25, EYE_Z=218.25. sat clamps0..1.
  ease(x)=x*x*(3-2*x) after saturation.
  vortexStrength(t)=ease((t-.08)/2.12)
  *(1-ease((t-9.8)/2.2)). Strength rises t=.08..2.20,
  plateaus until9.8, falls to0 at12.0, zero outside.
  t is show or story time supplied by reservoir, audio,
  or lite. Do not replace with accumulated frame dt.
- integral(t,a,w) is integral of smooth gate. If
  t>=a+w return t-a-w*.5. Otherwise k=sat((t-a)/w),
  return w*k*k*k*(1-.5*k). Before a result0.
  vortexClock(t)=integral(t,.08,2.12)
  -integral(t,9.8,2.2). This is integral of strength.
  Clock is0 before .08, 8.66 at9.8, plateaus10.76 after
  12.0. Scrubbing backwards is exact and never carries
  foam or flotsam state from an earlier time.
- vortexState(t,drop,out={}) mutates and returns out.
  f=out.strength=vortexStrength(t),
  u=out.clock=vortexClock(t), head=max(0,17.6-drop),
  out.x=EYE_X+f*(.29*sin(1.92*u)+.17*sin(.86*u+.37)),
  out.z=EYE_Z+f*(.31*cos(1.92*u)+.13*cos(.75*u)),
  out.radius=(.47+.53*sqrt(f))*(.89+.11*sat(head/10)),
  out.depth=f*min(10.4,.89*head), out.time=t.
  Air column wanders in incoming cross-current. At zero
  strength center is exact eye and depth0. Radius is
  radial dilation for normalized shader coordinates.
  Depth is pressure head in metres.
- reservoir.js initializes swirl=vortexState(0,0).
  Its set(time) samples drop, then calls
  vortexState(time,drop.value,state.swirl). audio.js
  calls vortexState(show.time,reservoir drop or0,
  vortexEye) into separate object. lite.js uses
  vortexStrength(story.time) for drain audio and scene
  state. Water and reveal consume reservoir swirl.

#### Pressure profile and CPU sink height

- vortexDraw(r) uses u=r*r/12.25, v=r*r/2.43, returns
  (.67/(1+u)+.33/(1+v*v*v))*(1-ease((r-11)/9)).
  r is radius-normalized distance. Euler radial pressure
  balance g*dh/dr=v_theta^2/r. Regularized outer vortex
  joins steeper finite air core. Envelope returns to
  background waves beyond catchment, full until r=11,
  zero at r=20. No external src or tools consumer was
  found for vortexDraw. Keep exported profile for parity.
- sinkHeight(x,z,s) returns0 unless s?.strength>0.
  dx=x-s.x, dz=z-s.z, d2=(dx*dx+dz*dz)/(s.radius^2).
  Return0 when d2>=400. t=s.clock,
  r=sqrt(max(.00001,d2)),
  a=atan2(dz,dx+.00001*s.radius),
  neck=ease((r-.14)/1.36),
  k=a+2.42*log(.65+r)-.75*t,
  warp=.041*sin(2*k+.71*sin(.71*r+t))
  +.027*sin(3*k-.41*r+.26*t)+.023*sin(5*k-.62*t),
  rr=d2*(1+2*neck*warp), v=rr/2.43,
  pressure=.67/(1+rr/12.25)+.33/(1+v*v*v),
  swell=.65*sin(4*k+.36*r+.61*t)
  +.35*sin(7*k-1.41*r-1.22*t),
  ridge=sin(3*a+3.9*r+4.8*t+1.3*sin(k-.3*t)
  +1.8*sin(a+1.5*r+.7*t)).
  Return (1-ease((r-11)/9))*(-s.depth*pressure
  +s.strength*neck*(.117*swell+.029*ridge)/(1+.009*d2)).
- Two travelling disturbances perturb waterline and
  gradient seen by sky and reflected shore. Warp magnitude
  keeps rr positive. CPU atan epsilon is scaled by radius
  so normalized GPU atan(p.y,p.x+.00001) matches.
- water.js CPU crest height adds sinkHeight(x,z,
  sim.reservoir?.swirl) to crestAt result. lake-reveal.js
  adds sinkHeight(x,zz,swirl) to localY. CPU height and
  GPU pullSurface must remain formula-identical.

#### Parcel invariants and velocity

- SPIN=27.4, DRAW=8.3, CORE=4.35.
  potential(r)=.5*r*r+CORE*log(r).
  Surface parcels move in thin converging layer.
  q=r*r/2+CORE*log(r) decreases linearly with vortex
  clock. theta+(SPIN/DRAW)*log(r) stays constant.
  SPIN/DRAW=3.301204, shader uses3.3012. Integrate
  invariants directly so same stroke follows same track
  at30 Hz, fast display, or backwards scrub.
- parcelRadius(q) starts r=sqrt(max(.01,2*q)).
  If q<1.5 r=exp((q-.5)/CORE), otherwise r=max(1,r).
  Four Newton iterations:
  step=(potential(r)-q)*r/(r*r+CORE),
  r=max(r*.3,r-step). Return r. Derivative is
  (r*r+CORE)/r. Clamp prevents more than70 percent
  collapse in one iteration. Negative q uses exponential
  core approximation before Newton correction.
- vortex-drift consumer uses q=o.p-DRAW*time and
  r=q>-3.3?parcelRadius(q):0, angle includes
  SPIN/DRAW*log(o.r/max(.25,r)). lite-vortex uses
  clock=time>21.4?0:vortexClock(time), start8.62,
  q=potential(start)-DRAW*clock, returns when
  q<=potential(.67), otherwise parcelRadius(q).
  Full drift and lite behavior remains extraction debt.
- velocityAt(x,z,s,out={}) uses a=x-s.x, b=z-s.z,
  r2=a*a+b*b, f=s.strength
  *(1-ease((sqrt(r2)-11)/9))/(r2+CORE),
  out.vx=f*(-DRAW*a-SPIN*b),
  out.vz=f*(-DRAW*b+SPIN*a). Here r2 and envelope are
  physical metres, unlike sinkHeight normalized radius.
  Do not unify the two scales. No external consumer was
  found. Missing s throws because strength is read
  directly. Radial inflow and tangential spin share
  regularized denominator r2+4.35.

#### Outlet mesh refinement

- refineOutlet(source,low=false) imports THREE and eye
  constants. It bisects shared edge based solely on edge
  length and midpoint. Both triangles make same decision,
  including across lake tile borders. Draw ranges remain
  expressible in original reach-strip coordinates.
- src=source.index.array, attr=source.attributes,
  n=position.count. xx and zz store vertex x,z relative
  to EYE_X,EYE_Z. parents=[], halves=Map, idx=[],
  range=Uint32Array(src.length/3+1).
  spacing=low?.188:.097. Low tier target spacing is
  .188 m at eye, normal tier .097 m.
- score(a,b): dx=xx[a]-xx[b], dz=zz[a]-zz[b],
  x=xx[a]+xx[b], z=zz[a]+zz[b], d2=.25*(x*x+z*z).
  d2 is midpoint distance squared from eye. If d2>256
  return0. edge=spacing*(1+d2*.043), return
  (dx*dx+dz*dz)/(edge*edge). Target spacing grows
  quadratically with distance. At16 m factor12.008.
  Beyond16 m midpoint, edge never forces refinement.
- split(a,b,c) scores ab,bc,ca. If all <=1 push
  triangle. Otherwise rotate longest scored edge into
  ab position. If bc>ab and bc>=ca, rotate
  (a,b,c)->(b,c,a). Else if ca>ab and ca>bc, rotate
  (a,b,c)->(c,b,a) using source temporary assignments.
  Tie behavior is part of deterministic topology.
  Edge key=min(a,b)*1048576+max(a,b), assuming vertex
  indices below1048576. Midpoint is cached in halves.
  New xx,zz are edge midpoint relative eye. parents
  pushes a,b in discovery order. Recurse split(a,m,c),
  then split(m,b,c), preserving winding.
- For each source triangle, range[triangleIndex]=
  idx.length before processing. If abs(xx[a])>23 or
  abs(zz[a])>23, push original triangle. Otherwise call
  split. Gate tests first vertex only, not all vertices.
  Final range[src.length/3]=idx.length. If parents empty
  return null.
- Refined geometry copies every source attribute.
  For each attribute, dst is new array of same typed
  array constructor, length xx.length*itemSize, base
  values copied, each new vertex component is average of
  parent components. BufferAttribute preserves itemSize
  and normalized flag. setIndex(idx) uses plain array.
  All attributes are linearly interpolated, so source
  attributes must be interpolable quantities. Position
  midpoint averaging in world coordinates matches xx,zz.
  No explicit bounding sphere is computed in refine.
- outletTiles(low) returns {add,apply}. tiles slots hold
  mesh, source, active. cache maps source geometry to
  refined tile or null. shown starts false.
  add(mesh) pushes {mesh,source:null,active:null}.
- apply(enabled): if disabled and not shown, return.
  shown=enabled. For each slot, src is slot.source when
  mesh.geometry===slot.active, otherwise mesh.geometry.
  slot.source=src. Disabled restores mesh.geometry=src,
  active=null. Enabled skips invisible mesh after source
  update. Visible mesh uses cache or refineOutlet(src,low)
  once per source geometry. Null tile leaves source.
- Refined draw range maps source drawRange through range:
  first=range[start/3],
  end=range[min(src.index.count,start+count)/3],
  geo.setDrawRange(first,end-first),
  slot.active=mesh.geometry=geo. Indexed geometry and
  triangle-multiple draw range are assumed. Count
  Infinity maps to index end. Cache shares one refined
  geometry per source, so drawRange belongs to refined
  geometry, not mesh. Simultaneous meshes sharing one
  source with different ranges would overwrite each
  other. Consumer segments must avoid that or match range.
- water.js creates drainTiles=sim.reservoir?
  outletTiles(low):null. Reach segment is added only
  when end>=202 and start<=240. Per update
  drainTiles.apply(uniforms.intake.value.y>0).
  Refinement appears only while strength positive and
  original geometry is restored at zero. Reach culler
  segment production remains extraction debt.

#### Sink uniforms and vertex deformation

- sinkUniforms declares under RESERVOIR:
  intakeEye vec4 centre xz, pressure head, radial
  dilation; intake vec2 integral of strength and
  instantaneous strength. sinkVertex and sinkFragment
  are empty without RESERVOIR. Consumer must declare
  intake uniforms in both vertex and fragment stages.
- drawdown(p) takes normalized p=(world.xz-centre)/radius.
  d2=dot(p,p), r=sqrt(max(.00001,d2)), t=intake.x,
  a=atan(p.y,p.x+.00001), neck=smoothstep(.14,1.5,r),
  s=a+2.42*log(.65+r)-.75*t,
  warp=sin(2*s+.71*sin(.71*r+t))*.041
  +sin(3*s-.41*r+.26*t)*.027+.023*sin(5*s-.62*t),
  r2=d2*(1+2*neck*warp), v=r2/2.43,
  depth=.67/(1+r2/12.25)+.33/(1+v*v*v),
  swell=sin(4*s+.36*r+.61*t)*.65
  +sin(7*s-1.41*r-1.22*t)*.35,
  ridge=sin(3*a+3.9*r+4.8*t+1.3*sin(s-.3*t)
  +1.8*sin(a+1.5*r+.7*t)).
  Return (1-smoothstep(11,20,r))*(-depth*intakeEye.z
  +intake.y*neck*(.117*swell+.029*ridge)/(1+.009*d2)).
  This matches sinkHeight with clock, strength, depth,
  radius supplied through uniforms.
- pullSurface(inout world,inout plane) returns when
  intake.y<=0. p=(world.xz-intakeEye.xy)/intakeEye.w.
  Return when dot(p,p)>=400. eps=vec2(.024,0),
  y=drawdown(p), grad=vec2(
  drawdown(p+eps)-drawdown(p-eps),
  drawdown(p+eps.yx)-drawdown(p-eps.yx))
  /(2*intakeEye.w*eps.x), world.y+=y,
  plane=normalize(plane-plane.y*vec3(grad.x,0,grad.y)).
  Five drawdown evaluations. Finite difference step is
  .024 normalized units, division by radius converts to
  world slope. Water vertex calls pullSurface(world,
  vPlane) under RESERVOIR before downstream shading.
- vortex-drift reuses sinkUniforms+sinkVertex with
  RESERVOIR define and own intakeEye and intake uniforms.
  It sets intakeEye to s.x,s.z,s.depth,s.radius and
  intake to s.clock,s.strength. Drift mesh and packet
  behavior remains extraction debt.

#### Fold contact and intake film fragment

- sinkFragment under RESERVOIR declares foldPose vec4:
  xz plus unit heading divided by hull length. Globals
  sprayHere vec4, airWell float, rimLight float.
  Assumes vWorld, vPlane, vLight, sunDir, atlas,
  frothMap, intake, intakeEye from water shader.
  WGSL port should make globals an explicit struct
  returned by intakeFilm and consumed by trail and shade.
- foldContact(water): delta=vWorld.xz-foldPose.xy.
  Return water when dot(delta,delta)>2.6 or
  dot(foldPose.zw,foldPose.zw)<.01.
  s=dot(delta,foldPose.zw),
  b=abs(dot(delta,vec2(foldPose.w,-foldPose.z))),
  edge=b+.37*abs(s), shade=1-smoothstep(.105,.238,edge),
  line=1-smoothstep(.003,.032,abs(edge-.149)),
  capillary=line*(1-smoothstep(.23,.397,abs(s))),
  return mix(water*(1-.63*shade),vec3(.45,.71,.68),
  .27*capillary). Heading scale makes s and b hull-length
  units. Radius gate is sqrt(2.6) metres. Paper drifts
  with current, parts scum along folds, casts contact
  shadow, very little bow wave.
- vortex-drift sets ctx.water.foldPose to
  x,z,sin(yaw)/l,cos(yaw)/l. Water exposes same uniform
  object to context and resets it zero during update
  when drainTiles exists, before drift can set it.
  foldContact runs after shadeIntake and can apply even
  when intake strength is zero if foldPose is nonzero.
- turnParcel(p,d): a=27.4*d/(dot(p,p)+4.35),
  q=vec2(sin(a),cos(a)),
  return mat2(q.y,-q.x,q.x,q.y)*p*(1+.303*a).
  GLSL column-major matrix rotates by -a. Scale factor
  .303 approximates DRAW/SPIN. Two short backward traces
  crossfade before inner wall stretches texel into circle.
- intakeFilm resets sprayHere=vec4(0), airWell=0,
  rimLight=0. Return when intake.y<=0.
  p=(vWorld.xz-intakeEye.xy)/intakeEye.w, d=dot(p,p).
  Return when d>=400. r=sqrt(max(.00001,d)), t=intake.x,
  theta=atan(p.y,p.x+.00001), e=p/r, side=vec2(-e.y,e.x),
  wet=intake.y*(1-smoothstep(11,20,r)),
  beat=fract(t*1.16), k=smoothstep(0,1,abs(2*beat-1)),
  u=turnParcel(p,(beat-.5)*.862),
  v=turnParcel(p,(fract(beat+.5)-.5)*.862).
- belt=mix(atlas .086*u,atlas .086*v,k),
  film=mix(atlas .31*u,atlas .31*v,k),
  grains=mix(frothMap .28*u+.028*belt.rg,
  frothMap .28*v+.028*belt.rg,k),
  lacuna=mix(frothMap1.27*u+.076*film.rg,
  frothMap1.27*v+.076*film.rg,k). Texture coordinates
  are material traces, not screen or world planar foam.
- roll=theta+2.42*log(.65+r)-.75*t,
  logR=log(max(.22,r)), parcel=theta+3.3012*logR,
  sink=.5*d+4.35*logR+8.3*t,
  axis=vec2(cos(parcel),sin(parcel)),
  lace=atlas axis*.29+sink*vec2(.0047,.0018),
  train=atlas axis*.68+sink*vec2(-.005,.0031)
  +.06*lace.rg,
  thread=frothMap axis*.68+sink*vec2(.018,.0084)
  +.06*train.gr,
  flow=.56*(lace.b-.5)+.28*(train.b-.5)
  +.1*(thread.r-.5). Streamline label and radius
  potential are constant along parcel. Angle is wrapped
  as vector so phase and derivatives do not jump at
  negative x axis. logR clamp .22 affects parcel and sink
  inside that radius while d continues to vary.
- rough=(belt.b-.5)*1.09+(film.b-.5)*.64
  +(grains.g-.5)*.46,
  a=roll+.24*rough+.39*flow
  +.105*sin(1.3*r-1.4*t+theta)+.22*sin(roll+.4*t),
  comb=.50*sin(3*a+.72*sin(2*a+1.4*t))
  +.27*sin(6*a-.48*t+.53*sin(r*.81-t))
  +.19*sin(11*a+.81*r-2.1*t)+.14*cos(2*a-1.2*t),
  draw=1-smoothstep(1.8,10.3,r),
  strap=smoothstep(.17,.79,comb+.69*rough),
  ridges=sin(21*a+1.37*r-.36*t)+.57*sin(27*a+.84*t),
  lip=1-smoothstep(2,4.8,r+comb*.46),
  flecks=dot(grains-.5,vec3(.47,.73,.42))
  +dot(lacuna-.5,vec3(.47,.82,.61)),
  radial=1-smoothstep(4,13,r),
  mottle=1.15*flow+.54*rough,
  streakFlow=.5*(sin(27*parcel+9.3*flow+.033*sink)
  +.61*sin(18*parcel+2.4*flow+.071*sink)),
  bands=.31*strap+.24*comb+.046*ridges+.27*draw
  +.155*lip+.55*mottle+.105*streakFlow+.05*radial,
  bubbles=smoothstep(.36,1.04,bands+.59*flecks),
  streak=smoothstep(.50,1.05,bands+.065*ridges
  +.32*flecks+.06*streakFlow),
  wisps=smoothstep(.17,.70,.75*mottle+.12*streakFlow
  +.10*(thread.r-.5)+.16*draw+.15*strap),
  packedFoam=clamp(.80*bubbles+.51*streak+.32*wisps
  +.061*strap,0,.95).
- inner=r+(.27*comb+.28*rough)*smoothstep(.12,1.28,r),
  airWell=smoothstep(.13,.92,intake.y)
  *(1-smoothstep(1.12,3.24,inner)),
  rimLight=clamp(.59+.43*flecks+.38*rough+.15*comb
  +.43*flow,.14,1.08),
  curl=sin(15*a+2.15*r+.7*t+rough),
  flowNormal=(belt.rg-.5)*.39+(film.rg-.5)*.29
  +e*(.073*curl+.13*rough+.056*streakFlow)
  +side*(.056*comb),
  sprayHere.xy=wet*flowNormal*(.58+.94*draw),
  sprayHere.z=packedFoam*wet*smoothstep(.64,1.73,inner),
  sprayHere.w=wet*clamp(.61*draw+.36*strap+.16*rough,0,1).
  Tongue closes over central cavity. Near-vertical wall
  reflections see opposing water rather than sky.
  sprayHere.xy is normal perturbation, z foam mix,
  w suspended-water mix.
- Water fragment calls intakeFilm under RESERVOIR,
  adds sprayHere.xy to trail.rg, later computes
  colour=foldContact(shadeIntake(colour)). Order is
  contract: film globals first, trail normal second,
  intake shade third, paper contact last.
- shadeIntake(base) returns base when intake.y<=0.
  sunlit=max(0,dot(normalize(vPlane),sunDir)),
  glow=clamp(.21+.84*vLight*sunlit,.17,1.1),
  suspended=vec3(.046,.234,.232)*glow,
  body=mix(base,suspended,.46*sprayHere.w),
  body=mix(body,vec3(.0024,.011,.015)
  +.13*suspended*rimLight,airWell*.968),
  foam=mix(vec3(.14,.24,.275),vec3(.96,1.17,1.22),glow),
  foam*=rimLight*(1-.84*airWell),
  return mix(body,foam,sprayHere.z).
  Outside normalized radius20, intakeFilm leaves globals
  zero and shadeIntake returns base unchanged.

#### Water uniform lifecycle and Babylon contract

- Water creates drainTiles only when sim.reservoir.
  Only then uniforms.foldPose=Vector4(0,0,0,0),
  intakeEye=Vector4(0,0,0,1), intake=Vector2(0,0),
  lakeDrop=sim.reservoir.drop, material.defines.
  RESERVOIR=1. Reach culler receives sim.reservoir.limit.
- Update reads swirl=sim.reservoir?.swirl. When
  drainTiles exists, foldPose resets0,
  intake=(swirl?.clock||0,swirl?.strength||0), and only
  when strength>0 intakeEye=(swirl.x,swirl.z,swirl.depth,
  swirl.radius). At zero strength intakeEye retains prior
  center, depth, radius, but vertex and fragment gate on
  strength and outlet tiles restore original geometry.
- Babylon port needs RESERVOIR compile variant only for
  reservoir scene, intakeEye, intake, foldPose uniforms,
  CPU/GPU sinkHeight parity, normalized radius envelope,
  five-sample gradient, lake vertex and plane deformation
  before reflection, depth, light, refraction, and shore
  clipping. Fragment globals become explicit outputs.
  Atlas and frothMap material traces, vWorld, vPlane,
  vLight, and sunDir dependencies must be preserved.
- Mesh port is CPU preprocessing: low spacing tier,
  shared-edge midpoint cache, recursive longest-edge
  bisection, all-attribute averaging, source draw-range
  mapping, cache by source geometry, visible-only apply,
  restore original at zero strength. Refining whole lake
  uniformly or refining tiles independently breaks crack
  and draw-range contracts.
- Banned substitutions: animated drain decal, radial
  alpha hole, normal-only funnel, generic spiral texture,
  particle-only foam, accumulated dt clock, Euler parcel
  integration replacing invariants, separate translucent
  disk, screen-space cutout, or unifying normalized and
  physical velocity scales.

### 12.35 Reach stations, banded indices, and conservative culling

- Reach cluster is reach-grid.js and reach-culling.js.
  Sole runtime consumer is water.js reach construction
  and setMoving update. It also interacts with falls
  central sheet, crowns maxRollerShift, reservoir limit,
  and vortex outletTiles draw-range refinement.
- Vertex rows run across x. Stations run downstream z.
  Indices cover complete strips downstream, keeping one
  contiguous index interval per reach even when river
  bends out of view. Manual culling replaces mesh sphere
  culling because vertex shader displaces surface.

#### Sheet spacing and stations

- sheetSpacing=.075 m.
  reachStations(begin,end,dz,sheetStep) first computes
  rows=ceil((end-begin)/dz) and stations linear from
  begin to end inclusive, rows+1 values, exact endpoints,
  actual spacing (end-begin)/rows. Assumes end>begin and
  dz>0. If end!==LIP and begin!==TOE and begin!==LIP,
  return regular stations unchanged.
- Fall-adjacent reaches use n=ceil((TOE-LIP)/sheetStep),
  rim=ceil(n/9), at(j)=LIP+(TOE-LIP)*j/n.
  Exact equality with LIP or TOE selects behavior.
  Floating near misses do not.
- Sheet reach begin===LIP returns at(rim) through
  at(n-rim), length n+1-2*rim. Only central rows are
  optional sheet geometry. In central7/9 of fall, every
  vertex has full curtain weight and its arc lies strictly
  inside natural shader hidden interval.
- Upstream reach end===LIP appends at(1) through at(rim)
  after regular stations ending LIP. Downstream reach
  begin===TOE unshifts at(n-rim) through at(n-1) before
  regular stations beginning TOE. Original stations join
  exposed rims of falling sheet to adjacent reaches.
  Rim stations at(rim) and at(n-rim) are duplicated across
  separate geometries, not welded.
- Consumer reach(begin,end,dz,columns,sheetStep,...)
  uses rows=stations.length-1, stride=columns+1,
  index=reachIndices(rows,columns). Position x is
  center(z)+dx, y=level(z), z=station+(fallZ-station)
  *curtain, curtain=smooth(LIP-.07,LIP+.39,z)
  *(1-smooth(TOE-.15,TOE,z)). Culling boxes therefore
  include curved waterfall vertices between banks, not
  only station z values.
- Fall append uses spacing=sheetSpacing. Detailed dz and
  sheetStep are sheetSpacing*step. Normal step1 gives
  .075. Low step1.38 gives .1035. Low coarse dz is
  sheetSpacing*2.22=.1665 and sheetStep is
  sheetSpacing*1.6=.12. Rim count n and rim therefore
  differ between detailed and coarse low geometry.

#### Banded Uint16 indices

- bandRows=4, reachStripRows=8.
  reachIndices(rows,columns) stride=columns+1.
  Non-integer or below1 dimensions throw RangeError
  Expected positive reach dimensions.
  If (rows+1)*stride>65535 throw RangeError Split long
  reaches before 16-bit index overflow. WebGL2 reserves
  0xffff as fixed primitive restart index, so vertex
  count limit is65535 and maximum index65534.
- Indices are Uint16Array(rows*columns*6). Traversal is
  base=0,4,8... rows, end=min(rows,base+4), then
  x=0..columns-1, then z=base..end-1.
  v=z*stride+x. Triangles are
  (v,v+stride,v+1) and (v+stride,v+stride+1,v+1).
  Traverse four cells along stream before stepping across.
  Next column shares five vertices, including144-column
  mesh. Diagonal is v+stride to v+1. Water material is
  DoubleSide, but winding remains topology contract.
- Eight-row culling strip contains two complete four-row
  bands. All indices for strip rows are contiguous.
  Changing index traversal to ordinary row-major breaks
  strip start and end arithmetic and cache locality.

#### Water reach construction tiers

- Water columns=low?58:144, step=low?1.38:1.
  append(start,end,spacing,tiles=1) span=columns/tiles.
  For first=0;first<columns;first+=span, detailed=
  reach(start,end,spacing*step,span,sheetSpacing*step,
  shoal,first,columns). Adjacent lake tiles evaluate exact
  same full-width column at shared edge through first and
  total. Segment mesh uses shared water material and
  receiveShadow=true.
- Low coarse=reach(start,end,spacing*2.22,36,
  sheetSpacing*1.6), with shoal false, first0, total36
  defaults. Normal coarse=detailed. reaches.add(segment,
  span,coarse,36). Coarse columns argument is ignored
  when coarse is detailed object. Low moving geometry is
  always36 columns even though detailed span is58.
- Append ranges and spacing:
  -254..-65 spacing.98; -65..LIP .46;
  LIP..TOE sheetSpacing; TOE..30 low.37 normal.207;
  30..96 low.217 normal.175; 96..160 low.71 normal.43;
  low160..328 spacing1.64 one tile;
  normal160..202 spacing.217 four tiles span36;
  normal202..250 spacing.331 three tiles span48;
  normal250..328 spacing1.10 one tile span144.
  Split only broad finely tessellated lake.
- Segment with end>=202 and start<=240 is added to
  drainTiles. Segment end===TOE is sheet. Segment
  start===30 detailed geometry is rapidBed.
  createReachCuller(camera,renderer.domElement,
  aeration?maxRollerShift:0,sim.reservoir?.limit).
  packetOrbit is crowns maximum roller shift only when
  aeration enabled. lowerLimit defaults0 when reservoir
  absent. Reservoir limit value remains extraction debt.

#### Strip bounding boxes

- strips(geometry,columns,packetOrbit) stride=columns+1,
  rows=geometry.index.count/(6*columns). Blocks step
  start by reachStripRows8, end=min(rows,start+8).
  Box expands by every position vertex from start*stride
  through (end+1)*stride-1. Both end rows included.
- swing=box.min.z<160?packetOrbit:0, computed before
  scalar expansion. Extra orbital travel only applies to
  fine river surface. box.expandByScalar(.01) for
  projection and texture-coordinate roundoff. Then
  box.min.x-=swing, box.min.z-=swing, box.max.x+=swing,
  box.max.z+=swing. No y swing.
- orbitScale=smooth(148,173,box.max.z), after swing and
  .01 expansion. curtain=.25 when box.max.z>=LIP-1 and
  box.min.z<=TOE+1, otherwise0. Block index start=
  start*6*columns, end=end*6*columns. Boxes are static
  undeformed geometry bounds. Dynamic displacement is
  added during update, not baked into block box.

#### Behind-sill occlusion

- behindSill({min,max},eye) uses two cross sections of
  actual terrain, including70 cm bed displacement either
  direction. Across pool bed is below1.65 m between
  x=-21 and13. At sill bed is above10.25 m across whole
  valley. Ray above first and below second must hit
  opaque terrain. Test full displaced box, never centre.
- Return false when max.z>LIP-8, min.x<-120, or
  max.x>120. near=eye.z-max.z, far=eye.z-min.z.
  Return false when eye.y+(max.y-eye.y)
  *(eye.z-LIP+1)/near>=10.25. This projects box top to
  plane z=LIP-1 and requires it below sill height.
- a=(eye.z-TOE-.8)/near, b=(eye.z-TOE-.8)/far.
  Return all three:
  eye.y+(min.y-eye.y)*(min.y<eye.y?a:b)>1.65;
  eye.x+(min.x-eye.x)*(min.x<eye.x?a:b)>-21;
  eye.x+(max.x-eye.x)*(max.x>eye.x?a:b)<13.
  Projection plane is z=TOE+.8. Near or far parameter is
  chosen by whether box extreme is on eye side, giving
  conservative full-box projection into pool opening.
- Sill test is enabled only when camera is perspective,
  near<=.3, projection e[0]>.25, e[5]>.25, e[8]==0,
  e[9]==0, eye.z>TOE+4, eye.z<150, abs(eye.x)<120,
  eye.y<10.25. Pool section stays clear of near plane at
  wide-lens corners. Off-axis and underwater views decline
  analytic occlusion.

#### Culler update and draw interval

- createReachCuller(camera,canvas,packetOrbit=0,
  lowerLimit=0) stores reaches, Frustum, test Box3,
  current and prior Matrix4, eye Vector3, last motion,
  surge, wind. add(mesh,columns,coarse=mesh.geometry,
  coarseColumns=columns) builds normal strips from mesh
  geometry. moving is normal object when coarse is same
  geometry, otherwise strips(coarse,coarseColumns,
  packetOrbit). Packet orbit and lower limit are fixed
  closure values for culler lifetime.
- update(motion,surging,wind) is called after camera
  update and before temporal jitter.
  camera.updateWorldMatrix(true,false),
  current=projectionMatrix*matrixWorldInverse.
  w=canvas?.width||1, h=canvas?.height||1.
  For matrix elements i=0,4,8,12, m[i]*=w/(w+1),
  m[i+1]*=h/(h+1). Column-major row scaling widens
  frustum by half drawing-buffer pixel on each edge.
- Cache returns when motion, surging, wind unchanged and
  prior.equals(current). Canvas resize changes scaled
  matrix and invalidates. Otherwise store last values,
  prior.copy(current), volume.setFromProjectionMatrix(
  current), eye from camera.matrixWorld.
- lift=2.5+1.5*wind, orbit=2.8*wind.
  Bounds include pulses, rollers, falling lip, wake, and
  history. Long-band coefficient sum bounds wind height
 1.36 m per wind unit and shoal-corrected orbit2.57 m.
  Crossing group adds at most sqrt(2)*.072 m per wind
  unit. flare=surging?7:0. Seventy-five cubic metre per
  second event stays below.625 m rise, shader outer-bank
  expansion2.95+5.65*rise stays below6.49 m.
- Each reach selects geometry and blocks from moving
  when motion truthy, otherwise normal. first starts
  geometry.index.count, last0. For each block,
  lateral=orbitScale*orbit.
  test.min=(box.min.x-flare-lateral,
  box.min.y-lift-(box.max.z>164?lowerLimit:0),
  box.min.z-lateral-curtain).
  test.max=(box.max.x+flare+lateral,
  box.max.y+lift+(surging?1:0),
  box.max.z+lateral+curtain).
  Reservoir lower limit expands downward only lake blocks
  with max.z>164. Curtain expands z .25 near falls.
  Flare expands x only during surge. Lift expands y both
  directions, surge adds1 m top.
- Skip block when frustum does not intersect test box or
  sill gate and behindSill(test,eye). Otherwise if last
  is0 first=block.start, then last=block.end. Visible
  result is one interval from first visible strip to last
  visible strip, including invisible middle strips.
  No visible strip leaves last0.
- mesh.geometry=selected geometry, mesh.frustumCulled=
  false, mesh.visible=last>0, geometry.setDrawRange(
  last?first:0,last?last-first:0). Undeformed Three.js
  sphere could reject visible flood margins. Geometry is
  assumed unique per segment because drawRange is stored
  on geometry, not mesh.
- Water setMoving(moving) sets uniforms.moving, calls
  reaches.update(moving,sim.surging,
  wind.height?(params.wind??1):0), then
  drainTiles.apply(intake strength>0). Order matters:
  culler selects detailed or coarse geometry and draw
  range, outlet refinement maps that range into refined
  indices. Sheet visible is then overridden to
  mode!==0 and sheet.geometry.drawRange.count>0.
  Natural mode hides central sheet even when culler
  interval includes it. Flow and bed surveys draw sheet.

#### Babylon contract

- Port needs CPU strip culling with eight-row blocks,
  banded index order, Uint16 vertex limit, fall rim
  station duplication, central sheet optional geometry,
  low detailed/coarse geometry swap, one contiguous draw
  interval per reach, manual visible flag, and
  frustumCulled disabled equivalent.
- Conservative displaced boxes must include packetOrbit
  swing for z<160, orbitScale lateral expansion, wind
  lift, surge flare and top lift, curtain z expansion,
  reservoir lower limit for z>164, .01 roundoff, and
  half-pixel frustum widening. Behind-sill test must use
  full expanded box and exact terrain cross-section
  constants1.65,10.25,-21,13.
- Banned substitutions: bounding-sphere-only culling,
  centre-point sill test, per-triangle culling that
  changes draw interval, ordinary row-major indices,
  welding fall rim stations into one geometry, using
  coarse geometry at rest, refining outlet before reach
  culling, or dropping invisible middle strips into
  multiple draws while claiming identical draw contract.

### 12.36 Wake-detail lake refinement patch

- Wake-detail cluster is wake-detail.js. Runtime consumers
  are water.js shoal lake construction, update, and CPU
  surfaceAt crossing weight, plus wake.js wakeLead GLSL.
  Purpose is subdivide only immediate neighbourhood of
  moving pressure source. Extra rows end on original lake
  lattice. Outer edge collapses onto nearest coarse
  endpoint, recovering original b-c diagonal.
- wakeLead=1.52 m, inner=3.4, outer=6.5,
  radius2=42.25, width=145 global vertices, stride=12
  floats, capacity=19000 refined vertices.
  Width assumes normal144-column lake. Consumer creates
  refine only when shoal enabled and adds detailed reaches
  start>=160 and end<=250: normal160..202 four tiles and
 202..250 three tiles. Low160..328 reach is not added.

#### Dynamic refined grid

- makeGrid(material,group) allocates Float32Array
  capacity*stride and Uint16Array capacity*6.
  InterleavedBuffer stride12 DynamicDrawUsage.
  Attributes position3 offset0, uv2 offset3, profile4
  offset5, sectionData3 offset9. Index BufferAttribute
  itemSize1 DynamicDrawUsage. Same water material and
  group as coarse lake.
- Mesh name Planing surface, frustumCulled=false,
  receiveShadow=true, visible=false initially.
  show(n,count) sets visible=count>0 and drawRange
  0,count. If count0 return before capacity check or
  upload. If n>capacity or count>capacity*6 throw Error
  Exceeded wake refinement capacity n count, after
  visible and drawRange already set.
- Successful show clears vertex and index update ranges,
  adds vertex range0..n*stride floats, index range
  0..count, sets needsUpdate both. Partial uploads only.
  Uint16 index capacity is consistent with19000 vertices.

#### Collecting coarse lake lattice

- collect(tiles) runs lazily on first update. Each tile
  is detailed geometry, span, first global column.
  tile.original=index.slice(). wide=span+1, row count
  position length/(3*wide). Stations Map key is exact
  position z of first vertex in each row. Adjacent tiles
  share row object only when station z floats exactly
  equal. Rows sorted ascending z after collection.
- rowAt(z) points Float32Array width*stride, slot
  Int32Array width-1, tiles array, edge Float32Array
  width, lo,hi,base,first,last numeric state.
  For tile row j and local i0..span, global column
  first+i, copy position3, uv2, profile4 into stride12
  record. sectionData Uint8 values divided255, because
  refined attribute is float while coarse is normalized
  byte data. Shared tile edge column is overwritten by
  adjacent tile with exact same full-width column values.
- When j<rows-1 and i<span, row.tiles[first+i]=tile.
  Cell ownership belongs to lower station row and global
  column. For each coarse index group k step6, first
  vertex v=index[k], row=rows[floor(v/wide)],
  slot[first+v%wide]=k. This depends on reachIndices
  first triangle vertex identifying coarse cell.
  Ordinary index reordering breaks masking.
- Each station splits=min(8,max(2,ceil((x73-x72)/.168))),
  using points columns72 and73 x spacing at lake centre.
  Spacing grows17 cm inside inlet to1.25 m offshore.
  Split count fixed per station as boat turns, not
  recomputed from pose or camera. Range2..8 subdivisions
  per coarse cell.

#### Masking coarse cells

- replace(row,a,b,hidden) iterates global cells a..b-1.
  tile=row.tiles[i], k=row.slot[i]. Hidden fills six
  indices at k with0, making degenerate triangles.
  Unhidden restores six values from tile.original.
  tile.start=min(tile.start,k), tile.end=max(tile.end,
  k+6). Only newly covered or uncovered coarse cells
  change index data.
- mask(row,l,r) no-ops when row.first===l and
  row.last===r. Otherwise restore cells leaving interval
  [a,min(l,b)) and [max(a,r),b), hide cells entering
  [l,min(a,r)) and [max(l,b),r), then first=l,last=r.
  Initial interval0,0. Masking is per lower station row.
- After patch generation, each tile with end>start
  uploads one index update range. Existing pending
  updateRange is coalesced by expanding tile start/end
  to include it, clearing ranges, adding merged range,
  needsUpdate=true, resetting start=Infinity,end=0.
  Several updates during camera cut can precede next
  submission without losing hidden-tile index changes.

#### Pressure centre and edge weights

- wakeDetail(group,material) tiles empty, rows and grid
  lazy, oldX=oldZ=Infinity. add(geometry,span,first)
  stores tile startInfinity,end0.
- update(pose) centre x=pose?pose.x-wakeLead*pose.z:
  Infinity, z=pose?pose.y-wakeLead*pose.w:Infinity.
  Water pose is Vector4 boat position.x, position.z,
  sin(rotation.y), cos(rotation.y). Centre is1.52 m
  behind heading. Wake GLSL uses
  d=world-hullPose.xy+wakeLead*hullPose.zw, zero at same
  centre. If centre exactly equals old centre return.
  Old centre updates before lazy collect and grid creation.
- Water calls refine.update(pose) only when motor true,
  view natural, local.region.value.z>0. Motor is game
  active and launch. Otherwise pose null, centre Infinity,
  coarse masks restored and refined mesh hidden.
- For each row, dz=row.z-centreZ, lo=width,hi=0.
  Skip abs(dz)>=outer. fade=smooth(160,163,row.z)
  *(1-smooth(247,250,row.z)). Skip fade0.
  edge.fill(0). For global i0..144, d=points x-centreX,
  q=d*d+dz*dz. Skip q>=radius2. amount=fade
  *(1-smooth(inner*inner,radius2,q)). Skip amount<.0015.
  lo=min(lo,i), hi=i+1, edge[i]=amount.
  Full fade weight inside3.4 m, taper to0 at6.5 m,
  inlet taper160..163, outlet taper247..250.
  Weights shared by all incident faces across lake tiles.
- blend(x,z) returns0 when grid mesh absent or hidden.
  Otherwise smooth(160,163,z)*(1-smooth(247,250,z))
  *(1-smooth(inner*inner,radius2,dx*dx+dz*dz)) around
  old centre. No .0015 threshold. Water surfaceAt passes
  blend as crossing.heightAt weight only when crossing
  exists, z>160, game active and launch. Shoal, crossing,
  refine coupling remains extraction debt.

#### Subdivided row vertices

- interpolate copies all12 floats linearly. Refined
  vertices therefore interpolate position, uv, profile,
  sectionData together. No attribute is recomputed from
  world formulas except profile.w correction below.
- For each row j, neighbour extent l=min(row.lo,
  below.lo or width, above.lo or width), r=max(row.hi,
  below.hi or0, above.hi or0). Skip r0.
  left=max(0,l-1), right=min(width-1,r).
  Row generated when neighbour weighted even if own hi0,
  forming transition band. splits=row.splits,
  row.base=n-left*splits virtual origin. Global sample
  i*splits maps vertex base+i*splits.
- For coarse cell i left..right-1, u=row.hi?
  edge[i]/splits:0, w=row.hi?edge[i+1]/splits:0.
  Samples k0..splits-1 use t=2*k<=splits?k*u:
  1-(splits-k)*w, interpolate coarse endpoints i,i+1.
  After cells append exact right endpoint.
  Full edge weight1 gives uniform t=k/splits.
  Zero weight gives first half repeated left endpoint,
  second half repeated right endpoint. Partial weight
  compresses samples toward endpoints. As hull leaves
  station, split edge reunites before disappearing.
  Zero-weight edge consists only repeated exact endpoints.

#### Row-pair stitching

- For row pair a=rows[j], b=rows[j+1], if neither hi
  mask(a,0,0) and continue. left=max(0,min(a.lo,b.lo)-1),
  right=min(144,max(a.hi,b.hi)), mask(a,left,right).
  Coarse cells left..right-1 hidden under refined patch.
  splits=a.splits,start=left*splits,end=right*splits,
  mid=n-start virtual mid-row origin.
- If a.splits!==b.splits, no mid row. For each coarse
  cell i, av=a.base+i*a.splits, bv=b.base+i*b.splits,
  ma=a.splits>>1, mb=b.splits>>1, m=k=0.
  While m<a.splits or k<b.splits emit triangle
  av+m,bv+k, then advance lower or upper sample.
  lower=(k===mb&&m<=ma)?true:(m===ma&&k<mb)?false:
  (m+1)*b.splits<=(k+1)*a.splits.
  Ordered samples stitch with lower edge first on ties.
  Lower central gap taken first when both edges collapse.
  One transition band handles lateral density change.
- Equal splits generate mid-row samples col left..right-1.
  w=a.hi&&b.hi?.5*min(a.edge[col],b.edge[col]):0.
  r=a.hi&&b.hi&&col+1<right?.5*min(a.edge[col+1],
  b.edge[col+1]):0. Rates below.002 become0.
  Sample i in first half uses leftRate, second half
  rightRate, except i===start uses0. Interpolate between
  corresponding a and b samples. Final mid endpoint
  interpolates a.base+end to b.base+end at t0.
  Full weight places interior mid samples halfway between
  rows. Zero weight collapses mid row onto lower row.
  Each mid vertex slides on line joining corresponding
  samples, subcell stays inside its trapezoid. Collapsed
  subcolumns interpolate to same midpoint. Actual row
  weights including inlet and far-end tapers are followed.
- Profile.w correction when a.z<=166 and b.z>166.
  For mid sample i start..end, k=(mid+i)*stride,
  z=vertices[k+2]. Skip z===a.z exact collapsed endpoint.
  vertices[k+8]=z<=166?(level(z-.08)-level(z+.08))/.16:
  upper sample profile.w. Offset8 is profile.w.
  Profile.w changes river grade to bank tangent at lake.
  Interpolating across row would tilt flat strip by shore
  slope. Collapsed endpoints stay exact.
- Equal-split indices i start..end-1, lo=a.base+i,
  m=mid+i, hi=b.base+i. Triangles:
  lo,m,lo+1; m,m+1,lo+1; m,hi,m+1; hi,hi+1,m+1.
  Both halves of column drawn together. Next column
  reuses three vertices along common edge. Diagonals are
  m..lo+1 and hi..m+1, preserving coarse b-c orientation
  when samples collapse.

#### Babylon contract

- Port needs dynamic interleaved stride12 vertex buffer,
  Uint16 index buffer capacity19000 vertices, partial
  update ranges, exact station sharing across tiles,
  global145-column lattice, fixed per-station splits2..8,
  coarse-cell zero-index masking and original restoration,
  merged tile index uploads, same water shader/material.
- Preserve wakeLead centre, inner3.4 outer6.5 weight,
  z fade160..163 and247..250, amount threshold.0015,
  collapsed endpoint sample formula, split-transition
  stitch order, mid-row rate formula and.002 cutoff,
  profile.w shore correction, blend CPU weight.
- Banned substitutions: uniform moving grid independent
  of lake lattice, generic tessellation shader, hiding
  coarse lake by draw range, recomputing splits per frame,
  welding repeated collapsed vertices, interpolating only
  position, or using boat position instead of pressure
  centre behind hull. Wake gain taper in wake.js is
  separate: SHOAL motor gain1-.39*smoothstep(12,36,dot(d,d)),
  otherwise motor.61 or.41. Dedicated wake extraction
  remains debt.

### 12.37 Wake solver, wake bed, and shared wake coordinates

- Wake cluster is wake.js plus wake-bed.js.
  Fine waves and entrained air around both hulls move in
  a square simulated patch with boats, independent of
  channel mesh and game frame rate. Snapped origin plus
  continuous drift retains old waves in local current.
  No framebuffer readback during play.
- Consumers are water.js vertex displacement, fragment
  wavelet, propeller wash, bottom shade, hull foam;
  effects.js streak and leaf vertices; dive.js ray-marched
  entrained air; launch.js reflected foam. Shared uniform
  objects are map, region, residual, drift, advection,
  hullPose, motor. Map texture object swaps after ticks,
  so consumers must retain uniform object, not texture.

#### Shared coordinate and gain GLSL

- wakeCoordGLSL declares wakeRegion, wakeResidual,
  hullPose vec4 and motor bool.
  wakeGain(world): under SHOAL and motor,
  d=world-hullPose.xy+1.52*hullPose.zw, return
  1-.39*smoothstep(12,36,dot(d,d)). Otherwise return
  motor?.61:.41. Pressure centre is wakeLead behind hull,
  same centre as wake-detail patch. Gain radius taper is
  sqrt12 to6 m, distinct from refinement radius6.5 m.
- wakeCoord(world): r=world-hullPose.xy,
  w=1-smoothstep(motor?5.5:1.85,motor?24:11,dot(r,r)).
  d=(wakeResidual.z-1)*r+wakeResidual.w*vec2(r.y,-r.x).
  Return (world-wakeRegion.xy+w*(d-wakeResidual.xy))
  *wakeRegion.z. Region xy is patch origin, z=1/extent,
  w=cell. Returned q is centred patch coordinate, valid
  roughly -.5..5 each axis.
- Residual is rendered boat minus last resolved pressure
  source: align sets x-lastX,z-lastZ,cos(lastYaw-yaw),
  sin(lastYaw-yaw). Near footprint interpolates fractional
  step since last solve. Distant wake stays where shed
  while boat changes course. Residual never enters wave
  integration or moves stored trail.
- Water vertex: if region.z>0, q=wakeCoord(world.xz),
  if max(abs(q))<.5 world.y += wakeMap(.5+q).r
  *wakeGain(world.xz)*fade. Broad diverging wake moves
  mesh. Pixel pass samples uncropped gradients full tile
  resolution.
- Water fragment wavelet(xz): region.z<=0 or
  max(abs(q))>.498 returns0. q+=.5, w=wakeSurface(q).
  Unresolved slope is height left-right and down-up with
  texel step region.z*region.w=1/n. Resolved slope is
  w.rg signed differences, scaled in outer half texel by
  min(1,.5+min(q,1-q)*textureSize). Return
  clamp(slope*(.48/region.w),-.57,.57), w.ba.
  Channels ba are surface foam and entrained air.
- Propeller wash samples wakeDrift at .5+wakeCoord,
  adds drift metres to world xz before froth sampling.
  wakeAdvection xy and zw are repeating froth phases.
  Bottom shade applies when region active and drop<3.4.
  Kayak hull lace gain is region active?.081:.295.
- Effects streak/leaf vertex uses same q, max<.5,
  height*wakeGain*current.z. Dive samples wake.ba along
  ray, edge fade1-smoothstep(.46,.50,max(abs(uv))),
  depth mix exp(-dip*mix(21,5.8,wash.g)), motor plume
  from wash.g. Launch reflection foam is
  smoothstep(.04,.38,air.x+.27*air.y), textureLod0.
  Dive copies region, residual, hullPose, motor values
  into own uniforms each update.

#### Allocation and disabled state

- makeWake(renderer,low,sim) map value null,
  region Vector4(1e5,1e5,0,0), drift null,
  advection Vector4 zero, residual Vector4(0,0,1,0).
  Disabled object update noop, surface returns null, no
  inspect. Returned when renderer.setRenderTarget absent
  or EXT_color_buffer_float absent.
- Enabled n=low?192:384, fixed step1/60.
  Initial extent low15 normal22.5, cell=extent/n.
  Two targets a,b from renderTarget(renderer,n,n,
  HalfFloatType,count2,depthBuffer false).
  Attachment1 format RG. Attachment0 state RGBA:
  R height metres, G velocity scaled by fixed timestep,
  B surface foam, A entrained-air energy.
  Attachment1 RG originOffset drift metres.
  renderTarget exact filtering and wrap remain targets
  extraction debt.
- Solver uniforms prior, priorDrift, shift, pose, stroke,
  release, fresh true, dx, span, c2, motor, drive,
  fans(1,1), bathymetry, wideBed, origin, dispersion,
  speedHead, boil, weight, longHop, tipTransfer.
  Fullscreen plane depthTest false depthWrite false,
  frustumCulled false, generic camera.
- Water creates local=makeWake(renderer,low,sim).
  Uniforms wakeMap local.map, wakeRegion local.region,
  wakeResidual local.residual, wakeDrift local.drift,
  wakeAdvection local.advection, wakeSurface separate,
  wakeResolved false. Update order local.update(dt,game),
  pixels natural?screen width*height:0,
  wakeSurface=local.surface(pixels),
  wakeResolved=wakeSurface!==local.map.value, then pose,
  motor, wake-detail refine. Invalidate calls
  local.update(0) with no game, drops wake textures by
  region.z=0 while keeping boat state elsewhere.
  Water API exposes wakeMap, region, residual, hullPose,
  motor, inspectWake.

#### Wake bed tile

- bedSize=64. One-metre world grid resolves near-shore
  shelves more closely than44 cells across lake. Cache bed
  by row, apply hydraulic live bed change and excess stage.
- section(z): mid=center(z), w=width(z), water=level(z),
  left=floor(mid-w)-4, right=ceil(mid+w)+4.
  bottom Float32 NaN, gap Float32 Infinity, length
  right-left. Rocks radius=max(rx,rz), v=z-r.z, skip
  abs(v)>=radius. x from max(left,floor(r.x-radius)) to
  min(right,ceil(r.x+radius))-1, u=x+.5-r.x,
  a=((cos(rot)*u-sin(rot)*v)/rx)^2
  +((sin(rot)*u+cos(rot)*v)/rz)^2.
  If a<1 gap=min(gap,water-r.y-r.ry*sqrt(1-a)).
  Stone clearance separate so deposition can bury stone
  and higher stage overtop without moving it with sand.
- Data texture64x64 RedFormat Uint8, linear mag/min.
  wideBed lazy RG Uint8 linear. For each texel clear when
  minimum3x3 neighbourhood, clamp-to-edge indices, raw
  depth>=34. Raw34 is3.125 cm water. Flag dry node and
  Chebyshev distance1 neighbours. Output RG raw depth,
  clear255 or0. Cache by texture.version, needsUpdate on
  rebuild. Launch1.3 m stencil wet endpoints can straddle
  dry rock, depth and clearance together avoid extra reads.
- If sim.grid.erosion absent, data fill255, texture
  needsUpdate, return x0,z0,update noop, wideBed.
  Decoded depth is3.484 m everywhere.
- Tile update(x,z): x0=floor(x)-32,z0=floor(z)-32.
  Version is sim.surging?sim.revision:
  sim.bedRevision??sim.stats?.days??sim.revision.
  Return when version and surging unchanged and
  abs(x0-tile.x)<5 and abs(z0-tile.z)<5.
  Motor patch reaches24.96 m astern, leaving stencil and
  motion margin. Paddle stroke leaves bed untouched.
  Surge needs stage in addition to bed revision.
- Rebuild data fill0. Row j, world row=z0+j,
  m=clamp(row-ZMIN,0,nz-1), cached section(row+.5).
  slope=nx/(2*w), rise=surging?sim.flood.rise[m]:0.
  i=max(left,x0)..min(right,x0+64)-1.
  bottom cached water-ground(i+.5,row+.5) when NaN.
  u=clamp((i+.5-mid)*slope+(nx-1)*.5,0,nx-1.00001),
  a=floor(u), erosion change linearly interpolated
  erosion[m*nx+a] to next. h=min(bottom-change,gap)+rise.
  data=clamp(round(64*h)+32,0,255).
  Signed column range -.50..3.48 m. Interpolate across
  shoreline before discarding dry cells, not after clamp.
  Outside cached section remains0 dry. texture needsUpdate.
- Solver decodeDepth(d)=max(0,(255*d-32)/64).
  column(p)=decode(bathymetry(p/64).r).
  wideColumn(p)=vec2(decode(RG.r),RG.g).
  p is patch world coordinate relative bed tile origin:
  origin uniform=(ox-bed.x,oz-bed.z), p=origin+(v-.5)*span.

#### Solver wave operator

- Fragment originOffset starts0. p=origin+(v-.5)*span.
  centre=motor?wideColumn(p):vec2(column(p),1), h=centre.x.
  h<.03 outputs state0 and drift0.
  uv0=v+shift. state, nearH, air, spread, broad start0.
- If not fresh and max(abs(uv0-.5))<.499, sample state
  and four neighbours one texel dx/span=1/n.
  nearH is right,left,up,down heights.
  Motor spread=.01*(neighbour velocity sum-4*state.y),
  diffuse only fast motion.
  air=.76*state.b+.06*neighbour foam sum.
- Motor long hop when h>.13 and centre.y>.9.
  hop=longHop.xy metres. plus/minus wideColumn(p±hop),
  face=2*h*depth/(h+depth) harmonic per endpoint.
  aperture=smoothstep(.9,1,min(centre clearance,
  endpoint clearances)). other prior heights at
  uv0±hop/span. broad=longHop.z*aperture
  *smoothstep(.26,1.54,face).
  spread+=dot(broad,other-state.xx).
  Second scale separates long shoulder phase speed from
  short crests, alternate opposite pairs four directions,
  matched coefficients both directions including shallow
  shelf. Dry segment point implies dry bed node within
 1 m each axis, nearer endpoint within1.65 m, losing at
  least.35^2 clearance. Both ends must pass.
- lap=sum(nearH)-4*state.x.
  rim=1-smoothstep(.395,.498,max(abs(v-.5))) absorbs
  outgoing waves at patch boundary.
  shortPart=1.8/(2.49*2.49)=.29032.
  flux=motor?shortPart*lap:lap initially.
- If h<3, neighbour columns at p±(dx,0),p±(0,dx),
  zero depths below.03, face harmonic2*h*other/(h+other),
  conductance=min(1,tanh(dispersion.x*face)
  *dispersion.y). Motor share=(1-shortPart)
  *smoothstep(.26,1.54,face), conductance=
  max(0,conductance-share). flux=dot(conductance,
  nearH-state.x). Finite-depth speed at representative
  k=g/cInf^2, symmetric face flux, harmonic depth blocks
  dry shoreline, saturate2.5 m. Above3 m steepest R8
  gradient keeps harmonic faces in saturated range.
- shoal=1-smoothstep(.46,1.96,h),
  wet=smoothstep(.03,.16,h),
  drag=1-smoothstep(.13,.68,h).
  velocity=(.9855-.007*shoal-.096*drag*drag)*state.y
  +c2*flux+spread.
  Local r=(v-.5)*span-pose.xy.
  q=(dot(r,vec2(pose.w,-pose.z)),dot(r,pose.zw)).
  q.x transverse right, q.y forward heading.
  foam=air*(motor?.983:.977), energy=state.a,
  emergence=0, departure=0.

#### Motor hull source

- Gate abs(q.x)<4.3, q.y<3.53, q.y>-9.
  plane=smoothstep(.43,.98,drive.y), x=abs(q.x),
  f2=speedHead/h depth Froude squared,
  critical=shoal/(1+5*(f2-1)^2),
  wash=shoal*smoothstep(.9,2.2,f2),
  clearance=smoothstep(.11,.91,h),
  pressureLoad=drive.y*(1.2-.32*plane)*clearance,
  y=q.y+.51*plane.
  Runabout rides after hull, trim lifts bow, each
  waterline shoulder sheds oblique wave. Pressure peaks
  near critical speed, prop stream mixes in shallows.
- fore=(q.x,q.y+.51*weight.z-1.17)/(.46,.72).
  transom=(q.x,q.y+1.76)/(.611,.46).
  chine=.673-.2*max(0,y-.37)+.041*min(0,y+.1).
  rail=(x-chine,y-.47)/(.159,.73).
  screw=(q.x,q.y+2.28)/(.434,.63).
  heel=1+drive.z*sign(q.x), fan=q.x<0?fans.x:fans.y,
  railImpact=exp(-dot(rail,rail)),
  jet=exp(-dot(screw,screw)).
  pulse=sin(drive.w*(27,12.6)+(q.y*6.5,-q.x*11)),
  pulses=sum pulse.
- forward=(dot(fore*fore,(1.42,.58))-1)
  *exp(-dot(fore,fore)).
  aft=(dot(transom*transom,(.724,1.276))-1)
  *exp(-dot(transom,transom)).
  edge=rail*(.88827,1), dipole=mix(heel,fan,.63),
  shoulder=(.00215*heel*(dot(edge*edge,(1.89,.11))-1)
  +.0038*dipole*edge.x)*exp(-dot(edge,edge)).
  Elliptical pressure Laplacian axis coefficients sum2.
  head=speedHead/(speedHead+2.82).
  velocity+=(1+.026*critical+.106*wash)*head*clearance
  *(.00415*weight.x*forward+.00385*weight.y*aft
  +(.82+.47*weight.z)*shoulder)
  +.0019*drive.x*dot(pulse,tipTransfer)*jet*clearance.
- Dynamic lift footprint=(q.x,q.y+.67)/(.59,1.22).
  hop is longHop transformed into hull frame divided
  (.59,1.22). support=exp(-dot(footprint±hop)).
  loadHead=exp(-dot(footprint,footprint)).
  curvature=dot(4*footprint*footprint-2,
  1/(.59^2,1.22^2)).
  nearLoad=c2*shortPart*dx*dx*clearance*loadHead*curvature.
  velocity+=weight.w*smoothstep(.1,1.8,speedHead)
  *(dot(broad,support-loadHead)+nearLoad).
  Full plane lift carries about.264 m3 displacement,
  afterbody pressure integrates volume, both operator
  parts apply, wide pair transmits4.4/6.2 deep water.
  Analytic Gaussian Laplacian replaces four evaluations.

#### Motor foam, air, and drift source

- astern=-q.y-2, radius=.395+.155*max(0,astern),
  axis=q.x-boil.y*clamp(astern,0,1.8).
  current=exp(-axis^2/radius^2)
  *smoothstep(-.56,.23,astern)
  *(1-smoothstep(.28,4.93,astern))*drive.x.
  sheet=pressureLoad*smoothstep(.23,.65,x)
  *(1-smoothstep(1.83,3.1,x-.7*max(0,fan-heel)))
  *smoothstep(-2.83,-1.91,astern)
  *(1-smoothstep(1.03,5.89,astern)).
- If not fresh and current+sheet>.003:
  outward=sign(q.x)*min(1,x*6).
  shear=sin(2.6*q.y+8.7*drive.w+2.1*q.x)
  *sin(13.2*drive.w-3.6*q.x).
  lateral=(1.92+.52*shear)*sheet*fan+.68*current.
  back=heading*2.93*current
  -right*(outward*lateral), departure=back/60.
  priorAir=prior(uv0+departure/span).ba.
  foam=mix(foam,priorAir.x*.983,.90), energy=priorAir.y.
  Near-field current transports foam and air, outward
  sheets leave narrower prop jet, paths retained through
  turns, old stern track falls behind sweeping transom,
  unsteady shear and ventilation wrinkle edges.
- corners=(x-.63,q.y+1.98)/(.167,.24),
  sideJets=exp(-dot(corners,corners)).
  churn=(.184*railImpact+.068*sideJets)
  *mix(heel,fan,.7)*pressureLoad*(1+.177*pulses).
  foam+=clamp(churn,0,1)*(1-foam).
- ventilation=.5+.32*sin(7.9*drive.w)
  +.18*sin(13.1*drive.w+2.3*q.x).
  intake=.069+.196*ventilation+.085*boil.x.
  plume=jet*(1.29-.98*smoothstep(.08,1.18,abs(screw.x))).
  energy+=drive.x*plume*clearance*intake
  *(1+.19*wash)*(1-energy).
  Screw entrains intermittently, air injected nearer
  shaft than pressure, remains until rises to film.
- crest=smoothstep(.37,.84,astern)
  *(1-smoothstep(1.17,1.83,astern)).
  intermittent=smoothstep(-.91,1.29,pulses+.53*boil.x).
  crown=1-smoothstep(.17,.53,abs(axis)).
  emergence=plane*current*crest*crown
  *(.017+.098*intermittent+.032*boil.x).
  Short breaking crest surfaces jet air, dry transom gap
  and outer ridges stay clear.

#### Kayak source and state output

- Non-motor gate abs(q.x)<1.72, abs(q.y)<2.1.
  pressure(q)=(dot(q,q)-1)*exp(-dot(q,q)).
  bow=(q-(0,.79))/(.23,.44),
  stern=(q+(0,.79))/(.26,.35),
  blade=(q-stroke.xy)/(.123,.189).
  load=(.00447*pressure(bow)+.0038*pressure(stern))
  *stroke.w. velocity+=load+pressure(blade)
  *(.0092*stroke.z-.019*release).
  churn=exp(-dot(stern,stern))*.114*stroke.w
  +exp(-dot(blade,blade))*(.62*stroke.z+.2*release).
  foam+=churn*(1-foam). Balanced sources displace water
  outward from hull and blade.
- velocity*=rim*wet, height=state.x+velocity.
  Motor releaseAir=(.028+.006*shoal+emergence)*energy,
  energy-=releaseAir.
  breaker=smoothstep(.005,.021,-lap)
  *smoothstep(.012,.084,height).
  spill=shoal*(1-drag)*smoothstep(.055,.16,height/h)
  *smoothstep(.0007,.0062,-lap).
  foam+=(releaseAir+.009*breaker+.026*spill)*(1-foam).
  Residence away boil about.58 s, steep elevated crests
  entrain foam, troughs reflective.
- Kayak energy=max(.968*state.a,
  smoothstep(.003,.022,abs(lap))).
  foam+=.0042*energy*energy*(1-foam).
- Drift when motor, not fresh, rim>0, uv0 inside.499:
  old=priorDrift(uv0+departure/span).rg,
  along=heading*dot(heading,departure),
  stretch=mix(along,departure,.31),
  originOffset=rim*wet*clamp(.9977*old+stretch,-2,2).
  Backtrace bubble detail same path, accumulate all
  longitudinal and part lateral displacement, split in
  local frame each step so heading change cannot rotate
  previously shed trail into long threads.
- amplitude=min(motor?.195:.105,.34*h).
  Output rim*wet*vec4(clamp(height,-amplitude,amplitude),
  clamp(velocity,-.04,.04),clamp(foam,0,1),
  min(1,energy)). Fresh state starts zero except sources
  injected this tick.

#### Gradient resolve pass

- Slopes material name Wake gradients, uniform stateMap
  local.map, depth false. Fragment location1 unused0.
  p=gl_FragCoord, hi=textureSize-1.
  x=texelFetch(left).r-texelFetch(right).r.
  z=texelFetch(down).r-texelFetch(up).r.
  Output vec4(x,z,state.ba) into scratch target b.
  Signed differences stored before filtering, linear
  stencils commute bilinear interpolation, nonlinear clamp
  remains wavelet().
- surface(pixels): if inactive, fresh, or pixels<4*n*n
  return map.value. Small viewport five per-pixel reads
  may cost less than pass, no diagnostics or dormant work.
  If not resolved render slopes into b preserving previous
  render target, resolved=true. Return b.texture.
  Update ticks reset resolved=false. No-tick update keeps
  resolved map because state unchanged.

#### CPU fixed-step update

- State prior,now,active,balance,lastX,lastZ,lastYaw,
  ox,oz,lastSide,wet,band. Latest rendered pose and last
  completed60 Hz sample differ fractional frame rates.
  Keep both avoid alternating pressure impulses.
- update(dt,game): inactive game sets active false,
  balance0, region.z0, residual identity, return.
  dt clamp0..08. Boat x,z,theta, blade, motor=launch.
  now elapsed, side, blade x/z, wet finished?0:blade.wet,
  throttle, speed, pitch motor?sin(rotation.x||0):0,
  lift motor?planingLift??0:0,
  heel clamp(-rotation.z*2.57,-.57,.57).
- Reset when inactive, motor changes, prior elapsed ahead,
  restart frame elapsed<=dt+1e-10 with prior elapsed equal
  and not finished, or boat jump hypot>3 from prior.
  Extent motor low26.4 normal38.4, kayak low15 normal22.5.
  Cell normal motor.1, low motor.1375, normal kayak
  .05859375, low kayak.078125.
  speed motor2.49 kayak1.95, k=9.81/speed^2,
  courant=speed*step/cell, throw Wake Courant limit
  exceeded when courant>=sqrt(1/2).
  span=extent,dx=cell,c2=courant^2,
  dispersion=(k,1/tanh(k*2.5)), motor, band0.
- Reset prior=now, rewind prior position run=
  speed*min(dt,elapsed) along heading, shift prior blade
  by same delta. Approach motor speed>1 and elapsed<=
  dt+1e-10: min(36,floor(3.6/(step*speed))) ticks.
  Runabout brings.6 s approach, limit3.6 m inlet.
  last and origin=prior-step*approach*speed*heading.
  lastYaw=theta,balance0,advection0,lastSide,wet,
  region.z0,fresh true.
- active true,balance+=dt,count=floor((balance+1e-10)/step).
  No count and no approach: align current, prior=now,
  return. Balance=max(0,balance-count*step).
  Bed lazy makeWakeBed(sim), bed.update(current boat x,z),
  bathymetry=bed.texture, wideBed=motor?bed.wideBed():
  bed.texture. Preserve renderer target.
  turn=atan2(sin(theta-prior.yaw),cos(theta-prior.yaw)),
  handoff=prior.side!==now.side.
- Tick i=1-approach..count. lag=balance+(count-i)*step.
  f=i<=0?0:clamp(1-lag/dt,0,1).
  yaw=prior.yaw+turn*f,s=sin,c=cos.
  past=i<0?i*step*now.speed:0.
  px=prior.x+(x-prior.x)*f+s*past,
  pz=prior.z+(z-prior.z)*f+c*past.
  sim.sample(px,pz,current).
  vx=(px-lastX)/step-current.vx,
  vz=(pz-lastZ)/step-current.vz,
  relSpeed=hypot, speedHead=relSpeed^2/9.81,
  drive=min(1.33,relSpeed*.26).
- Blade relative rx,rz: handoff uses now blade minus
  current boat, otherwise interpolated blade minus tick
  boat. force handoff now.wet else interpolated wet.
  Never interpolate wet source across boat on hand swap.
- Origin advects ox+=step*current.vx, oz+=step*current.vz.
  Advection phases dx=step*current.vx,dz=step*current.vz:
  xy subtract.41*(.82dx-.57dz,.57dx+.82dz) modulo1,
  zw subtract.87*(dx,dz) modulo1. Ambient current carried
  by patch, phases integrate without texel snaps.
  aft=motor?extent*.15:0.
  sx=round((px-aft*s-ox)/cell),
  sz=round((pz-aft*c-oz)/cell), ox+=sx*cell,oz+=sz*cell.
  Recentre exact texel steps avoid smearing low speed,
  bias patch astern retain yaw changes camera far side.
  origin=(ox-bed.x,oz-bed.z), shift=(sx/n,sz/n),
  pose=(px-ox,pz-oz,s,c).
- Motor pitch and lift lerp by f. trim=clamp(pitch,
  -.105,.025). volume=lift*(4.83-3.42*lift+4.59*trim)
  +trim*(1.06-4.32*trim).
  weight.x=clamp((.259-lift+.86*pitch)/.196,.4,1.4),
  weight.y=clamp((.276-lift-1.52*pitch)/.29,.52,1.45),
  weight.z=clamp(lift/.072,0,1),
  weight.w=clamp(volume,0,.264)/(pi*.59*1.22).
  Fore/aft drafts keel +.86 and-1.52 m, volume quadratic
  submerged stations lift0..72 mm trim-.105...025.
- Prop depth=max(0,.462-.143-lift-1.61*pitch).
  tipTransfer=(exp(-6.5*depth),exp(-11*depth)).
  Submerged source short pressure exp(-k*d) at top of
 143 mm prop orbit, pulse air full strength.
- Long hop distance=cell*round(1.25/(cell*(band<2?1:
  sqrt2))). xHop band1?0:band3?-distance:distance.
  zHop band0?0:distance.
  longHop.z=2*4.4*step^2/(xHop^2+zHop^2), band cycle4.
  Axes band0 east,1 north,2 northeast,3 northwest,
  opposite pair sampled. Quantise grid, normalise actual
  squared separation, each direction half Laplacian.
- heel and speed lerp. drive=(throttle lerp,
  min(1.25,speed*.124),heel,elapsed-lag).
  omega=sin(yaw-lastYaw)/step.
  sweep=vx*c-vz*s-1.85*omega.
  kick=clamp(.55*sweep,-1,1)
  *smoothstep(abs(omega),.03,.32)
  *smoothstep(speed,.8,3.7).
  demand=.11+11.03*throttle^.96.
  excess=smoothstep(demand-(vx*s+vz*c),.12,3.12).
  boil=(excess,-.22*kick).
  fans=(1-heel-.65*kick+.24*max(0,-kick),
  1+heel+.65*kick+.24*max(0,kick)) clamp.43..1.8.
  Aft chine skid plus rotation, positive yaw sweeps stern
  -X while deeper +X chine bears pressure. Demand target
  from kayak drive compared axial inflow at wake tick.
- release=same side?max(0,wet-force):0.
  stroke=(rx*c-rz*s,rx*s+rz*c,force,drive).
  prior=a.texture, priorDrift=a.textures[1].
  Approach scissor when i<0 and i>2-approach:
  hx=4.1*abs(c)+6.35*abs(s),
  hz=4.1*abs(s)+6.35*abs(c),
  cx=n*.5+(px-ox-2.42*s)/cell,
  cy=n*.5+(pz-oz-2.42*c)/cell,
  scissor floor(cx-hx/cell),floor(cy-hz/cell),
  ceil(2hx/cell)+1,ceil(2hz/cell)+1.
  Initial two draws clear both complete targets, short
  run-in restricted rectangle incoming hull and wake,
  play resumes free propagation.
- Render solver plane into b, scissorTest false, swap
  a/b, fresh false, lastX/Z/Yaw tick values,
  lastSide=now.side, wet=force. After loop restore target,
  resolved false, map=a.texture, drift=a.textures[1],
  region=(ox,oz,1/extent,cell), align current boat,
  prior=now.
- inspect explicit test hook never render loop.
  Inactive or fresh null. Read RGBA float pixels target a,
  return dimension,extent,min,max height,wet count
  abs(h)>.0005,foam count b>.05,bad nonfinite count.
  Preserve previous render target.

#### Babylon contract

- Port needs two MRT half-float targets384 or192,
  RGBA state plus RG drift, fixed60 Hz accumulator,
  dt clamp.08, reset approach ticks, texel-snapped origin,
  residual fractional pose transform, R8/RG64 bed tile,
  exact wave operator, hull sources, foam/air advection,
  gradient resolve threshold4*n*n pixels.
- Preserve channel meanings, wakeGain, wakeCoord,
  region gate, extent and cell tiers, Courant check,
  long-hop band cycle, bed encoding and clearance,
  scissored approach, shared uniform object identity.
- Banned substitutions: screen-space wake decal, generic
  normal perturbation, variable timestep, continuous
  bilinear origin recentring, CPU readback during play,
  single-channel height only, dropping entrained air or
  drift, or sampling wake without residual near hull.
  Targets helper, sim.sample velocity fields, game blade
  and launch fields remain extraction debts.

### 12.38 Suspended silt moments, stirring, and mineral optics

- Silt cluster is silt.js. It records world-space optical
  thickness and first two vertical depth moments, rather
  than drawing per-pixel particles. Overlapping clouds sum
  extinction. Map follows visible deposits, so a tap in
  clear shallows is not limited by flow-grid resolution.
- Imports rolling.js, targets.js, world smooth,
  river-level surfaceLevel, entrained.js. Consumers are
  water.js surface stirredBed, dive.js suspendedLight,
  water API stir wrapper. Entrained grains and rolling
  bedload are separate producers called from update.

#### Stir impulses

- stirPatch(sim,x,z,energy=1,atBed=false,dx=0,dz=0):
  q=sim.sample(x,z). If not atBed and q.depth>2.4 return
  sim.stir(x,z,energy). Deep water uses one impulse.
- angle=atBed?atan2(dx,dz):atan2(q.vx,q.vz).
  twist=2.81*sin(.37*x+.88*z).
  lobes=atBed?6:5, scale=atBed?.65:.55.
  Centre hit=sim.stir(x,z,(1-scale)*energy,0,0,atBed).
- Lobe i jitter=sin(1.47+i*2.399+twist).
  phi=atBed?angle+.62*(i-2.5)+.21*jitter:
  angle+1.257*i+twist. At-bed fan spans about+-1.55 rad.
  Open-water lobes form ring about72 degrees apart.
  u=sin(phi),v=cos(phi), radius=.081+.032*jitter,
  kick=(atBed?1.61:1.05)+.68*jitter.
  lifted=sim.stir(x+radius*u,z+radius*v,
  scale*energy/lobes,kick*u,kick*v,atBed).
  hit ||= lifted, return hit.
  Stone lifts ring of bed material, diver sweeps forward.
  Split impulse, not mass. Each lobe entrains only grains
  under footprint and keeps trajectory and settling.
- stirBed(sim,game,probe): inactive game or missing
  sim.stir returns false.
  Launch thrust=game.throttle, below.04 false.
  Boat heading s=sin(rotation.y),c=cos(rotation.y),
  prop point x=position.x-2.25*s,z=position.z-2.25*c.
  sim.sample(x,z,probe).
  influence=1-smooth(.64,1.21+.55*thrust,probe.depth),
  below.04 false. jet=-thrust*2.67.
  Return sim.stir(x,z,.284*influence*thrust,s*jet,c*jet).
  Gravel roughness exposes progressively more fines to
  propeller jet as clearance falls.
- Kayak blade absent or blade.wet<=.12 false.
  Sample blade x,z into probe.
  near=1-smooth(.34,.74,probe.depth), below.015 false.
  Return sim.stir(blade.x,blade.z,.16*near*blade.wet,
  .37*blade.side,-.53).
- Water API stir=(...args)=>stirPatch(sim,...args).
  sim.stir and suspension parcel production remain
  extraction debts. Preserve argument order energy,
  axisX,axisZ,atBed.

#### Moment rasterizer

- Half-float deposit stores vec4(tau,tau*z,
  tau*(z*z+var),tau*sand), z metres below local waterline.
  Normalized8-bit fallback packs same moments lower
  precision with gain below.
- Raster vertex uniforms siltRegion, attributes site,
  volume, eddySeed. local=position.xy*3.15, quad corners
  -1..1 therefore local radius units -3.15..3.15.
  seed=eddySeed.
  uv=(site.xy-siltRegion.xy+site.zw*local)*siltRegion.zw.
  site.xy parcel centre xz, site.zw radii rx,rz.
  gl_Position=(2*uv-1,0,1), moments=volume.
- Raster fragment uniforms grain,seconds.
  p=local*.104+seed.
  eddy=grain(p+seconds*(.019,.024)).rgb-.5.
  fine=grain(2.16*p+.22*eddy.rg
  -seconds*(.047,.013)).rgb-.5.
  point=local+1.23*eddy.rg+.79*fine.rg,q=dot(point,point).
  border=1-smoothstep(6,9.92,dot(local,local)).
  curls=clamp(1+2.38*eddy.b+1.84*fine.b,.043,2.43).
- dy=(.83*eddy.b+.55*fine.b)*sqrt(max(0,
  moments.b/max(.000001,moments.r)
  -(moments.g/max(.000001,moments.r))^2)).
  Square root term is vertical standard deviation.
  col=moments, col.b+=dy*(2*moments.g+moments.r*dy),
  col.g+=moments.r*dy. Preserve stored vertical variance
  while upper edge rolls. Output
  col*(curls*exp(-.5*q)*border).
- Brush material name Suspended grains, transparent,
  depthTest false, depthWrite false, CustomBlending
  blendSrc One, blendDst One. Additive moments are
  mandatory. Normal alpha blending would not sum optical
  thickness or depth moments.

#### Shared mineral GLSL

- siltGLSL uniforms siltRegion,siltGain,siltMap.
  suspendedAt(p): uv=(p-siltRegion.xy)*siltRegion.zw.
  Any abs(uv-.5)>.499 returns0.
  Return textureLod(siltMap,uv,0)*siltGain.
  Region xy origin, zw inverse map extent x,z.
- cloudDensity(m,dip,stepHeight):
  u=m.g/max(.00001,m.r) mean depth.
  var=max(.0025,m.b/max(.00001,m.r)-u*u)
  +stepHeight*stepHeight/12.
  q=(dip-u)*inversesqrt(var).
  Return .39894228*m.r*inversesqrt(var)*exp(-.5*q*q).
  Gaussian vertical density of tau. Step height adds
  uniform-step variance.
- mineral(base,tau,sand,light,path):
  fine=mix((.203,.146,.067),(.412,.293,.159),sand).
  lit=fine*mix((.24,.34,.47),(1.16,1.09,.994),light).
  source=lit*exp(-(.484,.238,.167)*path).
  Return mix(base,source,1-exp(-min(8,tau))).

#### Surface stirred bed

- siltSurfaceGLSL stirredBed(base,ray,h,sun,eddy):
  siltRegion.z<=0 or h<.025 returns base.
  bend=max(.46,-ray.y), origin=vWorld.xz,
  slope=ray.xz/bend. Refracted ray follows to near-bed
  mixing layer, then corrects measured depth.
  guess=max(.60*h,h-.17), offset=.126*eddy.
  m=suspendedAt(origin+slope*guess+offset).
  m.r<.0005 returns base.
  dip=clamp(m.g/m.r,0,h).
  q=suspendedAt(origin+slope*dip+offset).
  complete=smoothstep(-.08,.075,h-dip+.046).
  tau=mix(m.r,q.r,.66)*complete/bend.
  tone=clamp((m.a+q.a)/max(.0001,m.r+q.r),0,1).
  Return mineral(base,tau,tone,sun,dip/bend).
  Weather and foam added later by water.
- Water main consumer after scatter:
  stirredBed(water,ray,drop,lit,swirls.rg-.5), before
  aerated and propellerWash.
  Second consumer after scatter:
  stirredBed(water,ray,vertical,light*(.51+.49*beam),
  .67*(swirls.rg-.5)+.33*(caps.gr-.5)).

#### Dive suspended light

- siltDiveGLSL uniforms siltBounds,siltGrain.
  suspendedLight(image,eye0,dir,startDip,end,lit):
  siltRegion.z<=0 returns image. Camera can enter cloud,
  intersect viewing ray with active bounds before work.
  inverseRay=1/mix(.00001,dir.xz,abs(dir.xz)>.00001)
  componentwise. a=(bounds.xy-eye0.xz)*inverseRay,
  b=(bounds.zw-eye0.xz)*inverseRay.
  nearT=min(a,b),farT=max(a,b).
  lo=max(0,max(nearT.x,nearT.y)),
  hi=min(min(16,end),min(farT.x,farT.y)).
  hi<=lo returns image. Bounds are x0,z0,x1,z1.
- Samples ECONOMY12, otherwise22.
  footprint=length(dir.xz*siltRegion.zw
  *textureSize(siltMap,0)) texels per horizontal metre.
  prev=lo,path=0. Step i u=(i+1)/samples,
  next=mix(lo,hi,u*(.37+.63*u)), ds=next-prev,
  d=.5*(prev+next). More samples near camera.
  p=eye0+dir*d, uv=(p.xz-region.xy)*region.zw.
  lod=log2(max(1,ds*footprint*.883)).
  column=textureLod(siltMap,uv,lod)*siltGain.
  column.r<.0005 continue.
  Filter horizontal and vertical moments over step to
  avoid alternating dark and light bands.
- flecks=siltGrain(.47*(p.xz+(.7,-.83)*p.y)
  +clock*(.04,.017),lod0).rgb-.5.
  grainFade=1-smoothstep(.14,.70,ds).
  amount=cloudDensity(column,
  startDip-dir.y*d+.149*flecks.r*grainFade,dir.y*ds)*ds
  *max(.075,1+2.3*flecks.b*grainFade)
  *(1-smoothstep(8,15.5,d)).
  path+=amount*vec4(1,column.a/column.r,d,
  .60*flecks.b+flecks.g).
  Path channels integrated tau, tau*sand, tau*distance,
  tau*texture variation.
- path.x<=.0001 returns image. d=path.z/path.x,
  p=eye0+dir*d.
  q=(p.xz+p.y*(.36,.42))*(.81,.78)+.066*clock.
  textureLight=siltGrain(q,lod.67).b.
  crown=clamp(.36+1.16*textureLight+path.w/path.x,
  .17,1.59). dip=max(.03,startDip-dir.y*d).
  Return mineral(image,path.x,clamp(path.y/path.x,0,1),
  lit*crown,.51*d+.58*dip).
- Dive consumer result=suspendedLight(result,eye,ray,
  start,depth,light) after broad scatter and exposure,
  before entrained-air mix, rapids, pool treatment.
  Dive copies water.cloud uniforms each update:
  siltGrain=water.atlas, siltMap, siltRegion,
  siltBounds, siltGain values from field. Region, bounds,
  gain object references shared.

#### Parcel raster allocation and add

- createSilt(ctx,grain): renderer,sim,params,camera,low.
  half=EXT_color_buffer_float present.
  size=low?224:384. region Vector4 zero.
  map=renderTarget(size,size,type half?HalfFloat:
  UnsignedByte,depthBuffer false,
  minFilter LinearMipmapLinear,generateMipmaps true).
  gain half(1,1,1,1), fallback(2,4,8,2).
  Uniforms siltMap,siltRegion,siltGain,siltBounds.
- Instanced quad position corners -1..1, index
  0,1,2,2,1,3. N=384 maximum parcels.
  data Float32Array8*N interleaved stride8 DynamicDraw.
  seed Float32Array2*N DynamicDraw.
  site interleaved vec4 offset0, volume vec4 offset4,
  eddySeed vec2.
  patch WeakMap, seconds uniform0.
  grains=ctx.landscape?.group?createEntrained(ctx):null.
  rolling=grains&&sim.bedload?createRolling(ctx):null.
- interp(p,k,prev,f)=prev undefined?current:
  prev+(current-prev)*f.
  add(p): count>=384 return.
  fine=interp silt/prevSilt*13700.
  coarse=interp sand/prevSand*2030
  +interp gravel/prevGravel*56.
  area=fine+coarse, below.000012 return.
  r=max(.065,interp radius/prevRadius).
  area<.004*r*r return.
  x,z,height,depth interpolated prev/current by alpha.
  mean=max(.01,depth-height).
  position=(x,surfaceLevel(sim,z)-mean,z).
  bounds sphere centre position radius3.15*r+depth+1.
  Outside camera frustum return.
  vertical=max(.036,interp vertical/prevVertical).
- Pattern per parcel WeakMap or
  (.359*p.prevX%1,.579*p.prevZ%1). JavaScript modulo can
  retain negative seed. Seed stored per instance.
  Data site=(x,z,r,r).
  Volume=(area,area*mean,area*(mean^2+vertical^2),coarse).
  Coarse itself is tau*sand component.
  Bounds expand x+-3.32*r,z+-3.32*r.
  Parcels processed before retiring, first384 qualifying
  visible instances win, no sorting.

#### Update, cache, and region quantization

- update(dt): rolling?.() first.
  game=ctx.game,state=sim.suspension, absent state return.
  params.erosion advances seconds by dt.
  Active game, dt>0, erosion, and floor(8*elapsed)
  changes from floor(8*(elapsed-dt)): stirBed at8 Hz.
- View not natural or parcels and retiring both empty:
  count0,region.z0,grains?.(null),return.
  Camera updateMatrixWorld, frustum from
  projectionMatrix*camera.matrixWorldInverse.
  grains?.(state,frustum).
  medium=(submerged?1:0)|(waterline?2:0).
- Cache return when count nonzero, not surging,
  revision>=0 and equals state.revision, alpha equals
  state.alpha, drawnTime equals seconds, drawnMedium
  equals medium, drawnGrain equals grain.version,
  drawnView equals camera matrix.
  Paused or frozen sediment keeps optical map. Individual
  grains still update weather and light. Surge moves
  culling spheres between hydraulic ticks.
  Map dispose resets revision-1.
- Redraw revision-1,count0,region.z0,bounds infinities,
  alpha=state.alpha. Add parcels then retiring.
  Count0 return with region.z0.
  siltBounds=(x0,z0,x1,z1).
  cellX=max(1,ceil(24*(x1-x0)/(size-6)))/24.
  cellZ=max(1,ceil(24*(z1-z0)/(size-6)))/24.
  Quantize grid avoid swimming when bounding box moves.
  region origin=(floor(x0/cellX)-3)*cellX,
  (floor(z0/cellZ)-3)*cellZ.
  region.zw=(1/(size*cellX),1/(size*cellZ)).
- Per instance original r:
  rx=max(.74*cellX,hypot(r,.289*cellX)),
  rz=max(.74*cellZ,hypot(r,.289*cellZ)).
  scale=1/(2*pi*rx*rz).
  Volume components multiply scale/gain component.
  Gaussian plane integral preserved before border/curls.
  instanceCount=count, live and seed needsUpdate.
- Preserve render target, clear colour and alpha.
  Bind map, clear colour0 alpha0, clear.
  map.texture.generateMipmaps=!!medium before render.
  Surface reads level0. Dive or split view integrates
  wider footprint. Bind first allocate complete chain,
  including after context loss.
  Render brush with generic camera.
  Not surging records drawnView,time,medium,grain version,
  revision=state.revision.
  Finally generateMipmaps=true, restore clear and target.
- Return update,uniforms,count getter.
  Water creates cloud=createSilt(ctx,surface atlas),
  spreads cloud.uniforms into water uniforms,
  cloud.update(dt) in water update, exposes cloud.

#### Babylon contract

- Port needs instanced additive moment raster384 or224,
  half-float or packed byte target, conditional mipmaps,
  quantized anisotropic region, frustum-culled parcel
  interpolation, WeakMap-stable eddy seeds, exact stir
  impulses and8 Hz bed stirring, surface two-sample ray
  correction, dive bounds-clipped22 or12 sample Gaussian
  integration.
- Preserve moment channels, gain fallback, area weights
  13700,2030,56, radius and vertical floors, bounds
  expansion3.32r, cell quantization1/24 m, Gaussian scale,
  mineral colours and path extinction.
- Banned substitutions: particle sprites, normal alpha
  blend, screen-space fog, single tau channel without
  mean/variance/sand, uniform dive samples, no bounds
  intersection, mip sampling surface level, or stirring
  every frame. Suspension producer, surfaceLevel,
  entrained, rolling, targets remain extraction debts.

### 12.39 Entrained sand flecks and gravel chips

- Entrained cluster is entrained.js. Suspended volume
  already contributes extinction in silt.js. Resolved
  material here only adds small silhouettes and mineral
  highlights. Silt fraction itself is not drawn as grains.
- createEntrained(ctx) is called by silt.js only when
  landscape.group exists. Returned update(state,frustum)
  is called before silt map cache decision, and with null
  when no parcels or view is not natural. Grains still
  update for weather and light when optical map is cached.
- Imports bedSampler from aquatic.js, surfaceLevel from
  river-level.js, rand and smooth from world.js.
  smooth(a,b,x): t=clamp((x-a)/(b-a),0,1),
  return t*t*(3-2*t).
  rand(seed) exact integer generator:
  s=(s+0x6D2B79F5)|0, v=imul(s^(s>>>15),1|s),
  v^=v+imul(v^(v>>>7),61|v),
  return ((v^(v>>>14))>>>0)/4294967296.

#### Bed and surface producers

- floor=bedSampler(landscape.bedGeo).
  Missing bed or grain attribute returns ground(x,z).
  Otherwise cols is first row length where z changes,
  end=row count-1, height(i)=position.y+grain.w.
  Binary search row segment, v fractional z between rows.
  Binary search column segment using x interpolated
  between rows. diagonal=x[lo+cols]*v+x[hi]*(1-v).
  y=height(lo+cols)*v+height(hi)*(1-v).
  i=x<diagonal?lo:lo+cols.
  Return y+(x-diagonal)*(height(i+1)-height(i))
  /(x[i+1]-x[i]).
  Reconstruct triangle actually under roots, including
  moving gravel layer on coarsely tessellated lake shelf.
- surfaceLevel(sim,z,x): reservoir returns
  level(z)+sim.reservoir.offsetAt(z). Not surging returns
  level(z). Surging uses bankSample(sim,x,z).rise when x
  supplied and local sample exists, otherwise sim.stage(z),
  added to level(z).

#### Sand fleck shader

- Attributes site vec4, grain vec2 seed and phase.
  Uniform direct. p=modelViewMatrix*vec4(site.xyz,1).
  size=(.00147+.00176*fract(seed*13))*sqrt(site.w).
  angle=.63*phase+27*seed.
  q=2.15*position.xy, uv0=q.
  q.y*=.55+.28*fract(seed*27).
  Rotate q by mat2(cos,sin,-sin,cos), p.xy+=size*q.
  Plane geometry is2x2, position xy -1..1.
- mica=pow(max(0,cos(phase+seed*13)),9).
  albedo=mix((.039,.026,.016),(.77,.507,.264),
  smoothstep(.15,.96,seed)).
  tint=albedo*(.49+.62*direct)
  +(.87,.74,.48)*mica*direct.
- Fragment derivatives dx=dFdx(uv0),dy=dFdy(uv0).
  inv=1/(1+.333*(dx*dx+dy*dy)).
  alpha=min(1,1.88*sqrt(inv.x*inv.y)
  *exp(-2*dot(uv0*uv0,inv))).
  Discard alpha<.102. Retain subpixel energy while grain
  slides across pixel grid.
  Colour tint*(1+clamp(.48*uv0.y+.13*uv0.x,-.49,.49)),
  alpha as above.
- Sand material name Sand flecks, transparent true,
  depthWrite true, default alpha blending.

#### Gravel chip shader

- Attributes site,grain. Varyings normal0,offset,albedo.
  roll=turn(phase+41*seed), yaw=turn(8*seed),
  turn(a)=mat2(cos,sin,-sin,cos).
  shape=(1.14,.57+.33*seed,.82+.23*fract(seed*27)).
  p=position*shape from unit icosahedron.
  p.x+=.24*p.y*p.z, p.y+=.13*p.z*p.x.
  p.yz=roll*p.yz, p.xz=yaw*p.xz.
  n=position/shape, apply same roll and yaw.
  Shear derivative is not included in normal.
  offset=p, normal0=n.
  albedo=mix((.095,.077,.052),(.43,.37,.309),seed).
  gl_Position site.xyz+p*site.w. Site.w is chip radius
  in metres after weight scaling.
- Fragment face=normalize(cross(dFdx(offset),
  dFdy(offset))). n=normalize(normal0+.72*face).
  L=-refract(-sunDir,vec3(0,1,0),.7502).
  color=albedo*(.33+.16*n.y
  +1.13*direct*max(0,dot(n,L))), alpha1.
- Gravel material name Gravel chips, transparent false,
  depthWrite true. Uniforms direct shared object and
  sunDir value ctx.sunDir.

#### Batches and fixed samples

- Group name Entrained minerals added landscape.group,
  initially visible false.
  batch(gravel,budget) copies IcosahedronGeometry(1) or
  PlaneGeometry(2,2) into InstancedBufferGeometry.
  Data Float32 budget*6, interleaved stride6 DynamicDraw.
  site vec4 offset0, grain vec2 offset4.
  Mesh frustumCulled false, added group.
- Budgets sand low112 normal256, gravel low12 normal24.
  Emit order gravel then sand.
  eye is camera.position object reference.
- Fixed Gaussian footprint samples1024 from rand(39416).
  angle=random*2*pi,
  r=min(2.52,sqrt(-2*log(1-random))),
  sample x=r*cos(angle),z=r*sin(angle),seed=random.
  Draw both grain classes from fixed points.
- pebble=pi/6*.015^3, bulk volume15 mm sphere, no
  porosity correction. sandVolume low1.15e-6,
  normal.56e-6. Sand groups are sub-resolution.
- priority1024 binary radical inverse:
  v=.5; for k=512 down to1 by halves
  v=(v+((i/k)&1))*.5. Equivalent bit-reversed rank plus
  half step over1024. Densest plumes shed low-priority
  samples across entire view. Halved limit preserves every
  other particle with no renumbering survivors.

#### Parcel selection

- select(p,t,frustum), t=state.alpha.
  x,z,radius linearly interpolated prev to current.
  reach=4.2+2.7*r. Horizontal eye distance squared
  greater reach squared returns.
  h=2*interpolated height.
  centre=(x,surfaceLevel(sim,z,x)-interpolated depth
  +h*.5,z). Bounds radius=2.75*r+h+.5.
  Outside frustum sphere returns.
- birth prev silt+sand+gravel equals0.
  retire current silt+sand+gravel equals0.
  fade=birth?(p.joined?t:smooth(0,.75,t)):
  retire?1-t:1. Zero fade returns.
  mix=birth?1:retire?0:t. Birth uses current composition,
  retire uses previous composition, otherwise interpolate.
- Reused pool lobe x,z,r,fade.
  lobe.h=h*(birth&&!p.joined?t*(2-t):1).
  rank=imul(633,p.stencil)&1023.
  index=imul(2654435761,p.stencil)>>>12.
  Coprime step visits all1024 quantile midpoints once per
  cycle. Placement and cutoff rank independent.
  lobe.sand=interpolated sand amount/sandVolume.
  lobe.gravel=interpolated gravel amount/pebble.
  sand.demand+=lobe.sand*fade.
  gravel.demand+=lobe.gravel*fade.
  Parcel stencil, joined, height, depth, composition
  producer remains suspension extraction debt.

#### Deterministic emission

- emit(batch): stone=batch is gravel.
  limit=max(1/1024,min(1,batch.budget*.95/batch.demand)).
  stride starts1, while2*stride*limit<1 stride*=2.
  Loop pool lobes until batch budget full.
  amount=stone?gravel:sand, zero continue.
  spin=.83*x+1.91*z+16*r.
  offset=stone?index:index+543.
  jitter=(((rank+(stone?0:389))&1023)+.5)/1024.
  n=amount-jitter.
- j starts (-offset)&(stride-1), increments stride while
  j<n and budget remains.
  slot=(offset+j)&1023.
  priorityWeight=limit>=1?1:
  1-smooth(limit*(.80+.20*limit),limit,priority[slot]).
  Weight<=.01 continue.
  a=samples[(slot+(offset>>>10)+1)&1023].
  u=1-(j+jitter)/amount.
  Rank disappears when remaining bulk volume falls below
  it and reaches bed before retirement. Exports and merged
  parents crossfade over last hydraulic interval.
- phase=spin+8*u+7*a.seed.
  px=x+r*(a.x+.1*sin(phase)).
  pz=z+r*(a.z+.1*cos(phase)).
  dy=floor(px,pz), head=surfaceLevel(sim,pz,px)-dy.
  head<.055 continue.
  height=min(head-.036,h)*u, y=dy+height.
  d2 squared eye distance.
  weight=priorityWeight*fade*smooth(.034,.098,d2)
  *(1-smooth(5,16,d2)). Below.015 continue.
  Near fade about.184..313 m, far fade2.236..4 m.
- Instance data site=(px,y,pz,siteW), grain=(a.seed,phase).
  Gravel siteW=(.0067+.002*a.seed)*weight
  *smooth(0,.011,height).
  Sand siteW=weight*smooth(0,.009,height), dimensionless
  because shader takes square root for size.
  Count increments only emitted instance.

#### Update gate and upload

- update(state,frustum): group.visible=false first.
  Return when state absent, neither ctx.submerged nor
  ctx.waterline, or params.view not natural.
  Resolved grains are underwater or split-view only.
- total0, sand and gravel demand and count0.
  direct=1-.72*(params.storm||0)-.19*(params.warm||0).
  Select parcels then retiring at state.alpha.
- For gravel then sand: demand nonzero emit.
  geo.instanceCount=count, mesh.visible=count nonzero.
  Count nonzero clears update ranges, adds range
  0..6*count floats, buffer needsUpdate, group visible.
  No upload when count0.

#### Babylon contract

- Port needs two instanced batches, plane sand256/112 and
  icosahedron gravel24/12, interleaved site/grain,
  fixed1024 Gaussian samples seed39416, radical-inverse
  priority, deterministic stencil rank/index, bed triangle
  sampler, surface level, frustum and reach culling,
  birth/retire composition rules, exact shaders.
- Preserve bulk volume conversion, demand limit.95 budget,
  stride thinning, jitter rank, u height ordering, bed
  head gates, near/far weight, direct storm/warm factor.
- Banned substitutions: random particles per frame,
  generic point sprites, drawing silt fraction, ignoring
  bed gravel layer, surface-only visibility, alpha fading
  whole batch instead of priority thinning, or sorting by
  distance. Suspension stencil and joined fields, aquatic
  bed geometry, river level producers remain debts.

### 12.40 Rolling bedload, resting gravel, and bed tracks

- Rolling cluster is rolling.js plus bed-tracks.js.
  Near-bed tracers for optional surface gravel route.
  Simulation records only accepted transfers. Trajectory
  between endpoints is illustration at game speed,
  independent of erosion clock.
- Silt creates rolling only when entrained grains exist
  and sim.bedload true. Returned update() takes no dt.
  Hydro observeBed lazily creates bed tracks only when
  bedload solver exists, otherwise null.
- Gravel diameter.015 m. Settling speed sim.grains[2]
  from Ferguson and Church quartz in20 C water:
  1.65*9.81*d*d/(18e-6+sqrt(.75*1.65*9.81*d*d*d)),
  about.567 m/s for gravel.

#### Saltation and transfer sampling

- g=9.81*(1-1/2.65), fract(x)=x-floor(x).
  saltation(t,duration,w): outside0..duration return0.
  k=g/w,r=.5*k*duration.
  q=r*(1+r*r*(.25+.05*r*r)).
  Two Newton steps d=1/(1+q*q),
  q-=(atan(q)+asinh(q)-2*r)/(d+sqrt(d)).
  u=k*t-atan(q).
  ratio=sqrt(1+q*q)*(u<0?cos(u):1/cosh(u)).
  Return w/k*log(max(1,ratio)).
  Height under buoyancy and quadratic drag calibrated
  terminal speed w. q launch speed/w, ascent atan(q)/k,
  descent asinh(q)/k, match sampled airtime inverse series.
- Track record stride8: donor X,z, receiver Y,speed,seed,
  key,gravel volume,distance squared. Rolling uses first
  five fields. Receiver z is donor z+progress, nominal
  one-metre downstream transfer.
- rollSample(data,i,elapsed,out,settling):
  speed=data[i+3],seed=data[i+4].
  age=elapsed-.125*fract(seed*43.23).
  dx=data[i+2]-data[i],length=sqrt(1+dx*dx).
  life=clamp(length/(.08+speed*(.36+.28
  *fract(seed*33.9))),.8,3).
  t=age/life, outside0..1 return false.
  steps=ceil(life*(4.25+1.35*fract(seed*51.3))).
  phase=t*steps,step=floor(phase),u=fraction.
  pulse=.047+.077*fract(seed*89.9+step*.381966).
  progress=t-pulse*sin(2*pi*u)/steps.
  Slow contact, accelerate release, integrated speed
  positive and ends receiver.
  drift=.027*sin(3*pi*progress+seed*36)
  *sin(pi*progress).
  speedRatio=smooth(.42,1.97,speed).
  launch=fract(seed*83.4+step*(.353+.32*seed+.174*step)).
- Height starts0. If launch<.18+.28*speedRatio:
  w=.71+.27*fract(91.7*seed+step*.692).
  a=(u-.5*(1-w))*life/steps,duration=w*life/steps.
  height=saltation(a,duration,settling).
  Vary release roughness retaining contact interval.
- out.x=data[i]+dx*progress+drift/length.
  out.z=data[i+1]+progress-drift*dx/length.
  out.tx=dx/length,out.tz=1/length,out.seed=seed,
  out.lift=height.
  radius=.00645+.00235*fract(73.6*seed).
  rotation=length*(.38+.17*seed)/radius.
  spin=27*seed+min(rotation,
  (14+8*fract(57.9*seed))*life)*progress.
  show=smooth(0,.11,age)*smooth(0,.15,life-age).
  Return true.

#### Stone and contact shaders

- Shared attributes site,roll,bedSlope vec4.
  site xyz and radius. roll tangent x,z,spin,seed.
  bedSlope slope x,z,lift,show.
  shape(seed)=(.8+.36*fract(17*seed),
  .66+.28*fract(31*seed),1.17).
  support(scale,c,s): r=scale*abs(c,s),
  return max(.8506508*r.x,
  .5257311*r.x+.8506508*r.y).
  Exact support three icosahedron vertex families local
  bed plane. X deformation leaves support unchanged.
- Stone vertex up=normalize(-bedSlope.x,1,-bedSlope.y).
  forward=normalize(roll.x,dot(roll.xy,bedSlope.xy),
  roll.y). basis columns cross(up,forward),up,forward.
  seed=roll.w,c=cos(roll.z),s=sin(roll.z),
  scale=shape(seed),n=position/scale,p=position*scale.
  p.x+=.19*p.y*p.z, localPoint=p before rotation.
  turn=mat2(c,s,-s,c), p.yz and n.yz rotated.
  facet=basis*p,normal0=basis*n.
  radius=support(scale.yz,c,s).
  y=site.w*(radius-2.34*(1-bedSlope.w))
  +bedSlope.z*bedSlope.w.
  world=site.xyz+facet*site.w, world.y+=y/up.y.
  Show1 places support on bed plus lift. Show0 buries
  chip by2.34 radii relative support. Partial show
  interpolates burial and scales lift.
  tint=mix((.069,.052,.041),(.46,.395,.323),
  seed*(.56+.44*seed)).
  tint*=mix(.54,1,smoothstep(.31,1,bedSlope.w)).
- Stone fragment n=normalize(normal0+.73*normalize(
  cross(dFdx(facet),dFdy(facet)))).
  L=-refract(-sunDir,up,.7502).
  mica=smoothstep(.74,.98,
  sin(dot(localPoint,(4.1,6.2,3.8)))).
  color=(tint+.055*mica)*(.34+.16*n.y
  +light*max(0,dot(n,L))), alpha1.
  Material Rolling gravel opaque depthWrite true.
- Contact vertex lift=bedSlope.z,c=cos(roll.z).
  reach=site.w*(1.66+.35*c*c)+.34*lift.
  offset=(position.x,-position.y)*reach
  -.78*sunDir.xz*(.42*site.w+lift).
  v=site.xyz+(offset.x,.00053+dot(offset,bedSlope.xy),
  offset.y). point=position.xy.
  radius=support(shape(roll.w).yz,c,sin(roll.z)).
  exposed=1-1.17*(1-bedSlope.w)/radius.
  shade=smoothstep(.03,.86,exposed)
  *(.57+.21*light)/(1+57*lift).
- Contact fragment contact=1-smoothstep(.025,.998,
  dot(point,point)).
  Colour(.01,.011,.008,shade*contact).
  Material Bedload contact transparent depthWrite false.
  Stones and shadows share same instance buffer and count.

#### Allocation

- tracks=sim.observeBed(), settling gravel.
  floor=bedSampler(landscape.bedGeo).
  Group Moving bedload added landscape.group.
  Moving limit low88 normal160.
  Capacity limit+low230 or normal540, total318 or700.
  Data Float32 12*capacity interleaved stride12 Dynamic.
  Distance Float32 limit. Light uniform1.
- Batch ground plane2x2 or stone icosahedron1 copied
  InstancedBufferGeometry. Attributes site,roll,bedSlope
  offsets0,4,8 same buffer. Uniforms sunDir ctx.sunDir,
  light shared. Mesh frustumCulled false.
  Stones created before shadows.
- Bounds sphere radius.076. far2 low7.95 normal12.25,
  moving distance about2.82 or3.5 m.
  eye=camera.position reference.

#### Resting lake gravel

- Close lake bed, partly buried chips fill gaps between
  carriers. Tile deterministic clusters emerge measured
  surface gravel fraction. Both batches same draws and
  visible mesh depth.
- Tile sphere radius.34, reach low1.48 normal2.08,
  extent=ceil(4*reach+1). Integer tile offsets x,z
  -extent..extent where x*x+z*z<=(4*reach+1.68)^2,
  sorted squared offset. Tile spacing.25 m.
- resting(): eye.z<164 return0.
  a=floor(eye.x*4),b=floor(eye.z*4).
  Tile i=a+offset.x,j=b+offset.z,
  X=(i+.5)*.25,Z=(j+.5)*.25.
  Horizontal eye distance>(reach+.22)^2 continue.
  Y=floor(X,Z), tile centre(X,Y,Z).
  Outside frustum or eye distance squared>
  (reach+.34)^2 continue.
  surfaceLevel(sim,Z,X)-Y<.09 continue.
  load=sim.sample(X,Z,bed).gravel.
  key=imul(i,12698827)^imul(j,65349569).
  load<.025 continue.
  patch=load+.21*noise(3.9*X-5.7*Z,X+Z)
  +.093*noise(8*X,8*Z). Below.032 continue.
  Streamwise streaks interrupted pockets fine cover.
  dx=(floor(X+.028,Z)-Y)/.028,
  dz=(floor(X,Z+.028)-Y)/.028.
  Slope squared>1.14 continue.
- Nine candidates v=0..8 id=(key+v*19603)|0.
  threshold=.032+.405*hash(id+1).
  exposed=smooth(.025,.125,load)
  *smooth(threshold,threshold+.087,patch).
  Zero continue.
  cluster=key+floor(v/3)*13829.
  x=X+.205*(hash(cluster+16)-.5)
  +.091*(hash(id+2)-.5).
  z=Z+.205*(hash(cluster+17)-.5)
  +.091*(hash(id+3)-.5),y=floor(x,z).
  Eye d2>reach^2 continue. Bounds frustum test.
  show=exposed*(.51+.31*hash(id+4))
  *(1-smooth(.49*reach^2,reach^2,d2)).
  Below.23 continue.
- Instance site x,y,z,radius.0048+.0079*hash(id+6).
  yaw=6.28*hash(id+5), roll sin(yaw),cos(yaw),
  spin.58*(hash(id+7)-.5),seed hash(id+8).
  bedSlope dx,dz,lift0,show.
  Stop at capacity-limit resting instances230 or540.

#### Update and moving selection

- Resting prefix remains buffer between bed and camera
  revisions. Moving tail evaluated game seconds.
  Cache lastMatrix,lastBed-1,lastMesh-1,embedded0.
- update(): group visible false,userData.rolling0.
  View not natural or neither submerged nor waterline:
  tracks.focus() with undefined focus, return.
  Camera direction ray, tracks.focus(eye.x+ray.x,
  eye.z+ray.z), one metre ahead.
  light=1-.72*storm-.19*warm.
  Frustum projection*camera inverse.
  version=bedGeo grain attribute version.
  Surging, bedRevision change, mesh version change, or
  camera matrix change: embedded=resting().
  lastBed=surging?-1:sim.bedRevision,lastMesh=version,
  lastMatrix copy.
- Moving count0,cut Infinity. History frames elapsed=
  tracks.time-frame.at, skip <=0 or>3.125.
  Records stride8, rollSample each.
  Horizontal d2>far2 skip. y=floor(x,z), add vertical
  eye distance. Skip d2>far2,d2<.032, or
  surfaceLevel(sim,z,x)-y<.066.
  Bounds centre(x,y+.016,z) frustum.
  dx=(floor(x+.018,z)-y)/.018,
  dz=(floor(x,z+.018)-y)/.018.
  Slope squared>1.32 skip. Reconstruct plane visible
  mesh including displacement since transfer measured.
- Keep nearest moving limit. Saturated count finds
  farthest existing slot, cut=min(cut,
  max(d2,distance[slot])). Candidate d2>=farthest skip,
  otherwise replace. Unsaturated count increments.
  distance[slot]=d2.
  Instance index embedded+slot.
  Site x,y,z,radius. Roll tx,tz,spin,seed.
  BedSlope dx,dz,lift,show where show=
  sample.show*smooth(.032,.08,d2)
  *(1-smooth(.45*far2,far2,d2)).
- If cut<far2 moving show *=1-smooth(.78*cut,cut,
  distance[i]). Fade just inside saturated budget so pan
  or transport burst cannot switch distant grains.
  userData.rolling=moving count.
  Total count+=embedded, both geometry instanceCount.
  Zero return hidden. Otherwise group visible, buffer
  update range0..count*12, needsUpdate.

#### Bed track history and packet

- Optional near-camera samples actual downstream gravel
  transfers. Transport solver sole owner volume. Visual
  sample never spends stock, affects forecast, or moves
  between rejected cells.
- maxPerTick32,stride8,frames26,pebble pi/6*.015^3.
  hash(x): x=imul(x^(x>>>16),0x7feb352d),
  x=imul(x^(x>>>15),0x846ca68b),
  return ((x^(x>>>16))>>>0)/4294967296.
- History26 frames at0,count0,data Float32 32*8.
  reset counts,time,serial0. focus(px,pz) stores focus.
  Hidden camera focus undefined sends no window.
- request(days,old): days<=0 or focus undefined return
  undefined. Reuse old packet or allocate data buffer.
  count0,x,z focus,stamp=serial+1.
  scale=.65/(100*pebble*max(1,8*days)).
  Thin equivalent15 mm grains by100. Above one model
  day per second sample flux nominal clock. Particles
  never race frame erosion speed.
- commit(packet): frame serial%26,at=time,count packet,
  copy packet data count*stride,serial++.
  Checkpoint saves time,serial,focus,frame at/count/data
  slices and returns restore closure. Committed history
  independent reusable worker packet, checkpoint restored
  twice safe.
  advance(dt) time+=dt. Getters time,serial.
- Hydro schedule attaches tracks.request(days,old watch)
  to worker packet. Local or worker transport receives
  watch. Commit packet.watch or localWatch after bed step.
  Advance tracks by erosion span or dt.

#### Recording accepted gravel

- recordGravel(p,grid,psi,j,r,i,g,receiving):
  g<=0 return. Donor column r row j-1, receiver i row j.
  src=(j-1)*nx+r,dst=j*nx+i,key=src*64+i,noise=hash(key).
  n=min(2.25,g*p.scale),q=noise+p.stamp*.61803398875.
  n<=fraction(q) return.
  a=(j-1)*(nx+1)+r,b=receiving?i:j*(nx+1)+i,
  to=receiving??psi.
  left=max(psi[a],to[b]),right=min(psi[a+1],to[b+1]).
  right<=left return. Shared cumulative discharge
  coordinate both endpoints accepted streamtube.
- k starts fraction(q), increments1 while k<n.
  id=key^imul(p.stamp,0x9e3779b1)
  ^imul(k|0,0x63d83595).
  u=left+(right-left)*hash(id+1).
  A=r+(u-psi[a])/(psi[a+1]-psi[a]).
  B=i+(u-to[b])/(to[b+1]-to[b]).
  z=ZMIN+j-.5+.74*(hash(id+2)-.5).
  X=center(z)+width(z)*(2*A/nx-1).
  Y=center(z+1)+width(z+1)*(2*B/nx-1).
  Randomize longitudinal offset cell while samples stay
  respective mapped columns.
  d2=(p.x-.5*(X+Y))^2+(p.z-z-.5)^2.
  d2>10.24 or abs(Y-X)>2.65 continue.
- Packet cap32 preserves closest transfers. Full packet
  finds record largest stored d2, candidate farther skip,
  otherwise replace. Unsaturated count increments.
  Data X,z,Y,speed.5*hypot(vx[src]+vx[dst],
  vz[src]+vz[dst]),seed hash(id+3),key,g,d2.
- Bedload route near when watch exists and
  abs(ZMIN+j-watch.z)<3.65. Record only accepted gravel
  g after climb, overlap, room acceptance. Turned route
  passes receiving cumulative array G, otherwise null.

#### Babylon contract

- Port needs shared instanced stone/contact buffer700 or
  318, resting prefix540 or230, moving nearest160 or88,
  deterministic lake tiles, accepted-transfer history26x32,
  saltation trajectory, bed plane basis and support,
  contact shadow, focus packet thinning.
- Preserve hash, packet scale, streamtube endpoints,
  record fields, life and pulse formulas, radius, spin,
  show burial, slope gates, far and near fades, cache
  invalidation, userData rolling moving count.
- Banned substitutions: generic particle rain, erosion
  clock trajectory, recording rejected transfers, spending
  stock for visuals, random resting gravel per frame,
  separate shadow instances, or ignoring visible bed mesh.
  Bedload route, hydro worker packet, aquatic bed geometry
  remain extraction debts.

### 12.41 Surface bedload route, bend steering, and slump

- Cluster is bedload.js, bend-load.js, slump.js, and the
  grain constants in entrainment.js. Surface sand and
  gravel mode after Wilcock and Kenworthy (2002). Solids
  travel one mapped row within existing transport budget.
- Grain diameters sizes=[.000041,.00046,.015] m for silt,
  sand, gravel. solidFraction=.65. Concentrations and
  stored thickness include pore space.
  coverDepth=d/(1.5*.65)=d/.975, giving about
  [.0000421,.0004718,.0153846] m.
- Hydro settling[g]=1.65*9.81*d*d/
  (18e-6+sqrt(.75*1.65*9.81*d*d*d)).
  capacity=[48e-6,1.6e-6,.52e-6] equivalent bed volume
  per water volume. waterCapacity starts as a copy and is
  the capacity object seen by suspended mixture exchange.
- createHydro options bedload=false,bends=false.
  selectBedload(enabled,steer=false) resets sand and
  gravel waterCapacity, then creates or destroys rolling.
  Initial and reset selection use bedload||bends, so bend
  steering implies bedload. bends may be false,true, or
  gravity. True enables helical circulation. Gravity
  creates bend faces with helical=false.
  sim.bedload is !!rolling. sim.bends is rolling?.bends
  or false. Packet and forecast identity include both.
- Per-cell order is rolling.reserve before water transfer
  and equilibrium adaptation. rolling.route runs after
  each row when seconds>0. slump runs after row routing.
  Contact and waterCapacity therefore couple suspended
  exchange to the reserved near-bed route.

#### Mobility and reference shear

- Rg=1.65*9.81=16.1865.
  A=70,ratio=7.5/(7.5+.25*4.5)=.869565.
  phi0=(A*(1-ratio)^4.5/.002)^(1/7.5), about1.18881.
  chi=ratio*phi0^.25, about.907988.
  Rounded laboratory constants resolved by matching value
  and slope at join.
- mobility(phi): phi<=0 returns0.
  phi<phi0 returns.002*phi^7.5.
  Otherwise a=1-chi/phi^.25, return70*a^4.5.
- reference(F,Ds,Dg,out,gravity=Rg): F is sand share of
  the two noncohesive surface fractions.
  e=exp(-14*F).
  out[1]=1000*gravity*(.065*Ds*(1-e)+.035*Dg*e).
  out[2]=1000*gravity*Dg*(.011+.024*e).
  out[0] untouched. Pressure Pa, lengths m.
  With source sizes, pure gravel gives about8.498 Pa for
  both sand and gravel reference. Pure sand gives about
  .484 Pa sand and2.671 Pa gravel.

#### Reserve

- createBedload inputs grid,dx,dz,bottom,cover,falls,
  thickness,ceiling,store,psi,settling,sizes,capacity,
  waterCapacity,grains,bends=false.
  Grid supplies nx,nz,sand,gravel,depth,erosion.
  stride=nx+1.
  fall[j]=level(z)-level(z+dz), z=ZMIN+(j+.5)*dz.
  Bend solver created only when bends truthy, receiving
  fall and helical=bends!=='gravity'.
- Two parity rows, each Float64 s,g,ds,dg length nx.
  sendS and sendG are Float64 donor scratch rows.
  ref and contact are Float64 length3.
- reserve(j,i,q,shear,t,exposure,seconds,layers):
  k=j*nx+i,p=rows[j&1],area=dx[j]*dz,wet=1-cover[k].
  p.s[i]=p.g[i]=0. If bend exists bend.shear[i]=shear.
  contact[g]=-expm1(-settling[g]*area/q)*wet for all
  three classes, including silt.
- Reserve ineligible when j=nz-1, falls[j], falls[j+1],
  cover[k] truthy, or depth[k]<=.06. Then
  waterCapacity[1]=capacity[1],
  waterCapacity[2]=capacity[2], and return. Contact is
  still computed for suspended adaptation and transfer.
- Eligible cells reserve near-bed share in both preview
  and play: a=contact[1],b=contact[2],
  waterCapacity[1]=capacity[1]*(1-a),
  waterCapacity[2]=capacity[2]*(1-b).
  This reduction happens before seconds and shear gates.
- If seconds=0 or shear<.02 Pa return. Source comment:
  below.02 Pa even fastest class moves under1e-13 m3 in
  longest step and widest cell.
  fs=sand[k],fg=gravel[k]. fs+fg<=0 return.
  reference(fs/(fs+fg),sizes[1],sizes[2],ref).
- u2=shear*.001.
  raw=dx[j]*seconds*u2*sqrt(u2)/(Rg*.65).
  Laboratory relation is potential solid volume per unit
  width, converted through width, time, and solid share.
  budget=q*seconds*(1+.85*t)*exposure.
  h=layers?.active??store.
  limited(raw,cap)=raw>0?raw*cap/(raw+cap):0.
- p.s[i]=min(.5*area*h[1][k],
  fs*limited(raw*mobility(shear/ref[1]),
  capacity[1]*budget*a*a)).
  p.g[i]=min(.5*area*h[2][k],
  fg*limited(raw*mobility(shear/ref[2]),
  capacity[2]*budget*b*b)).
  Smoothly bound by unused share of game entrainment
  capacity, then original surface stock. Reserve spends
  no stock.

#### Route and delayed burial

- route(j,stage,layers,refresh,watch):
  turned=bend?.faces(j) is evaluated first. j=0 returns.
  near=watch and abs(ZMIN+j-watch.z)<3.65.
  src=rows[(j-1)&1],dst=rows[j&1].
  h=layers?.active??store.
  prev=(j-1)*nx,now=j*nx,up=(j-1)*stride,
  down=j*stride. Donor area=dx[j-1]*dz.
  Receiving area=dx[j]*dz.
- Transfer block runs only when neither falls[j] nor
  falls[j-1]. Donor scan zeroes s and g where donor
  depth<=.06. Nonzero donors are capped again to
  .5*area*h[1][k] and.5*area*h[2][k], limiting first to
  original surface and then to what survives scour.
  lo and hi bound nonzero donor span.
- S=turned?bend.sand:psi. G=turned?bend.gravel:psi.
  offset=turned?0:down. Bend face arrays are row-local
  length nx+1. Unturned route reads psi receiving row.
  leftBound=psi[up+lo],rightBound=psi[up+hi].
  first starts lo and only advances across receivers.
- Receiver i face=offset+i.
  left=min(S[face],G[face]),
  right=max(S[face+1],G[face+1]).
  left>=rightBound breaks. right<=leftBound continues.
  Covered receiver or depth<=.06 continues.
  room=(thickness[k]+ceiling[k]-store[0][k]
  -store[1][k]-store[2][k])*receiving.
  room<=0 continues. Room uses total store even when
  layered active stock supplies donors.
- Advance first while psi[up+first+1]<=left.
  Donor end starts first and iterates do-while
  psi[up+end]<right, so every donor interval intersecting
  either receiving face interval is examined.
  Donor interval lo=psi[up+end],hi=psi[up+end+1].
  overlapS=max(0,min(hi,S[face+1])
  -max(lo,S[face]))/(hi-lo).
  overlapG is same with G when turned, otherwise
  overlapS. A receiving row can intersect several donor
  psi intervals and limits them together by room.
- drop=fall[j-1]+(bottom[k]-bottom[r])
  +(erosion[r]-erosion[k]), receiver k, donor r.
  reposeSlope=tan(33 degrees), about.6494.
  climb=clamp(1+drop/(dz*reposeSlope),0,1).
  sendS[end]=src.s[end]*climb*overlapS.
  sendG[end]=src.g[end]*climb*overlapG.
  a and b accumulate proposed sand and gravel volumes.
- a+b<=0 continues. accepted=min(1,room/(a+b)).
  For each donor, s=sendS*accepted,g=sendG*accepted.
  Near watch calls recordGravel(watch,grid,psi,j,r,i,g,
  turned?G:null), using accepted gravel only.
  src.ds[r]-=s,src.dg[r]-=g.
  dst.ds[i]+=s,dst.dg[i]+=g.
  grains[1].rolled+=a*accepted.
  grains[2].rolled+=b*accepted.
- No stock is spent until receiver accepts. Delay burial
  until receiver has also sent its original mixture
  onward. Newly deposited bedload travels just once.
  apply(src,prev,area,stage[j-1],layers,refresh) always
  runs after transfer block, including falls rows.
  Final row also applies dst with receiving area and
  stage[j].
- apply(p,start,area,stage,layers,refresh): nonzero
  ds or dg gives a=ds/area,b=dg/area, zeroes both,
  calls layers.exchange(k,0,a,b) or adds store[1][k]+=a
  and store[2][k]+=b, then refresh(k,stage).
  Hydro passes water.rise as stage and refreshLayers or
  refreshBed. Return object is reserve,route,contact,
  bends with original bends value.

#### Bend response and gravity factor

- kappa=.41,friction=.0023,m=kappa/sqrt(friction),
  about8.549. length=(m-2)/(2*kappa*kappa), about19.48.
  strength=3*length/m, about6.837.
  betaScale=(.41/m)^-.55, about5.31.
- bendResponse(prior,curvature,arc,h,u,gradient=0):
  u<=0 or h<=0 returns0.
  production=strength*h*curvature*u.
  Positive curvature turns toward +x downstream.
  If curvature nonzero, alpha=clamp(-gradient/curvature,
  -1,1), beta=sqrt(h*abs(curvature)*sqrt(1+alpha))
  *betaScale. beta>0 multiplies production by
  -expm1(-.4/(beta*(.5+beta*(1.05*beta-.89)))).
  Return production+(prior-production)
  *exp(-arc/(length*h)).
  Lazzarin and Viero Table1 and Eqs.12,38. Kalkwijk and
  Booij spatial relaxation integrated exactly for constant
  section. Signed near-bed velocity opposite surface.
- gravityFactor inverse mobility term Baar Eq.11.
  samples=512,min=1-1/1.025,max=1-.045/1.59,
  scale=samples/(max-min).
  Lazy table513 entries u=min+i/scale,
  value=((1-u)/u)^.2. Uniform in1-tau_c/tau resolves low
  excess shear and avoids two powers per face.
  tau<=1.025*critical returns table[0], about2.091.
  pos=(1-critical/tau-min)*scale.
  pos>=512 returns table[512], about.493.
  Otherwise linear interpolation. Bounds onset singularity
  and flume upper Shields limit without initiating motion
  or altering transport law.

#### Bend faces

- createBendLoad inputs grid,dx,dz,bottom,cover,falls,
  fall,psi,sizes,centerline=center,helical=true.
  Grid supplies nx,nz,depth,erosion,discharge.
  Float32 arc,curvature,tangent,offset length nz.
  z=ZMIN+(j+.5)*dz,run=3*dz,x=centerline(z),
  a=centerline(z-run),b=centerline(z+run).
  tangent=(b-a)/(2*run),arc=hypot(1,tangent),
  curvature=(a+b-2*x)/(run*run*arc^3),
  offset=x-centerline(z-dz).
- shear Float64 nx. sand and gravel Float64 nx+1.
  permit(d)=1/(25*min(d,.004)^.37).
  bs=permit(sizes[1]) about.687.
  bg=permit(sizes[2]) about.308.
  ts=.045*1650*9.81*sizes[1], about.335 Pa.
  tg=.045*1650*9.81*sizes[2], about10.925 Pa.
  swirl state starts0.
- faces(j): z=ZMIN+(j+.5)*dz.
  j=0,falls[j],or z>=166 resets swirl=0,returns false.
  Depth-weighted linear fit estimates (du/dn)/u without
  differentiating individual bank or wake cells.
  Sum H,Q,Hx,Qx,Hxx,count over depth>.06 and no cover,
  using column index i and discharge[k].
  count<3 or Q<=0 resets swirl,returns false.
  mean=H/count,u=arc[j]*Q/(H*dx[j]).
  variance=Hxx/H-(Hx/H)^2.
  grad=(Qx/Q-Hx/H)*arc[j]/(variance*dx[j]).
- Helical mode swirl=bendResponse(swirl,curvature[j],
  arc[j]*dz,mean,u,grad). Gravity mode leaves swirl0.
  inward=swirl/u.
  sweep=arc[j]^2*dz/dx[j]*(1-smooth(144,166,z)).
  Normal column separation width/stretch and station
  distance dz*stretch produce sweep. Correction tapers
  into lake.
  tx=tangent[j]/arc[j],tz=1/arc[j],
  dw=dx[j]-dx[j-1].
  sand[0]=gravel[0]=0,sand[nx]=gravel[nx]=1.
- Interior face i=1..nx-1,k=j*nx+i,p=j*(nx+1)+i,
  c=psi[p]. Cover either side or depth either side<=.06
  sets sand[i]=gravel[i]=c.
  diff=(bottom[k-1]-bottom[k])
  +(erosion[k]-erosion[k-1]).
  upstream=k-nx.
  drop=fall[j-1]+.5*(bottom[k]+bottom[k-1]
  -bottom[upstream]-bottom[upstream-1]
  +erosion[upstream]+erosion[upstream-1]
  -erosion[k]-erosion[k-1]).
  drift=(offset[j]+(i-.5*nx)*dw)/dz.
  slope=(tz+tx*drift)*diff/dx[j]+tx*drop/dz.
  Bed gradient projected onto section normal. Preceding
  mapped face shifts as channel turns or changes width.
- tau=.5*(shear[i-1]+shear[i]), shear reserved this row.
  ds=clamp((inward-slope*bs*gravityFactor(tau,ts))
  *sweep,-.45,.45).
  dg=clamp((inward-slope*bg*gravityFactor(tau,tg))
  *sweep,-.45,.45).
  lower=c-psi[p-1],upper=psi[p+1]-c.
  sand[i]=c-ds*(ds>0?lower:upper).
  gravel[i]=c-dg*(dg>0?lower:upper).
  Backtrack receiving face through adjacent upwind parcel.
  Even two maximally opposing shifts leave10 percent of
  a cell open. Return true.
  Exported object shear,sand,gravel,faces.

#### Slump relaxation

- Relax newly oversteepened transverse faces after
  hydraulic exchange. Equal-area neighbours in one mapped
  row share common water datum. HEC-RAS 2D Sediment
  avalanching equations2-5. Internal transfers do not
  enter erosion or deposition ledger.
- passes=6,tolerance=1e-6.
  createSlump inputs grid,bottom,dx,dz,falls,cover,
  thickness,ceiling,store,grains.
  limit Float32 nx*nz. rise=dx[j]*reposeSlope.
  Face i=1..nx-1 fixed when falls[j]>0 or cover either
  side>0. limit=Infinity when fixed, otherwise
  max(rise,abs(bottom[k]-bottom[k-1])).
  Protect inherited relief, stone footprints, plunge sill.
- Row accumulators silt,sand,gravel Float64 nx reused.
  Accumulate signed changes before touching stock, so
  neighbours see same source mixture and sweep order does
  not bias a bar.
- slump(stages,layers,refresh): top=layers?.active??store.
  Each row area=dx[j]*dz,lo=1,hi=nx-1.
  Up to6 passes. drop=(bottom[k]-bottom[k-1])
  +(erosion[k-1]-erosion[k]).
  excess=abs(drop)-limit[k]. excess<=1e-6 continues.
  from is lower neighbour, to higher neighbour.
  depth[from]<=0 or depth[to]<=0 continues.
  stock=sum top classes at from.
  room=thickness[to]+ceiling[to]-sum store classes to.
  move=min(.25*excess,.5*stock,.5*room).
  move<=.25e-6 continues.
  Isolated pair needs half excess height. Relax by half
  and reserve half stock and space for other face. Layered
  bed sweep removes at most active layer through top.
- ratio=move/stock. Class moves are top[from]*ratio.
  Accumulators subtract donor and add receiver.
  grains[g].slumped+=classMove*area.
  Track first and last moving face. No move breaks pass.
  Apply columns first-1..last with nonzero accumulator:
  zero accumulator, layers.exchange(k,a,b,c) or add all
  store classes, refresh(k,stages[j]).
  Next pass lo=max(1,first-1),hi=min(nx-1,last+1).
  Only neighbours of moving face can become unstable.
- Hydro always creates slump with grid,bottom,dx,dz,
  falls,cover,thickness,ceiling,store,grains.
  Calls slump(water.rise,layers,refreshLayers or
  refreshBed) after bedload routing.

#### Babylon contract

- CPU solver state, not shader state: parity reserve and
  delta rows, contact, waterCapacity, bend shear and face
  arrays, persistent swirl, gravity table, slump limits
  and row accumulators, rolled and slumped ledgers.
- Preserve call order reserve, suspended transfer and
  adaptation, route per row, slump after rows. Preserve
  psi interval overlap, joint receiver room, climb gate,
  delayed dst burial, accepted-only gravel recording,
  bend taper and face backtracking, gravity-only mode.
- Banned substitutions: generic Shields threshold only,
  spending stock during reserve, routing through falls,
  cover, or shallow cells, ignoring room, climb, or psi
  overlap, immediate burial, repeated travel in one tick,
  resetting swirl every row, differentiating noisy cell
  velocities, slumping inherited relief, or counting slump
  as erosion and deposition.
- Extraction debts remain hydro worker packet, aquatic
  bed geometry, suspension and thinExchange, layered
  exchange and refresh internals, and psi construction.

### 12.42 Real-time suspended sediment parcels

- suspension.js is local real-time counterpart to slower
  bed clock. Each cloud carries bulk volumes m3, horizontal
  Gaussian footprint, vertically mixed layer from bed to
  twice centroid height.
- Classes names=[silt,sand,gravel].
  pickup=[1.05,.85,.07]. Coarse grains resist short impulse.
  Parcel limit192,pending limit32,jetTime=.25 s.
  inside(x,z): ZMIN<=z<ZMAX and
  abs(x-center(z))<width(z).
- Parcel fields x,z,depth,height,vertical,radius,silt,
  sand,gravel,axisX,axisZ. Creation height=.5*layer,
  vertical=layer/sqrt(12), volumes0.
  remember copies prevX,prevZ,prevDepth,prevHeight,
  prevVertical,prevRadius,prevSilt,prevSand,prevGravel.
  Renderer contract includes previous footprint, stencil,
  joined, retiring list, alpha, revision.
- createSuspension(sim,domain). Domain dx,thickness,
  ceiling,store,cover,refreshBed, dynamic layers.
  Sim grid,grains,sample,flood.rise.
  dz=(ZMAX-ZMIN)/nz.
  parcels,retiring,pending arrays.
  view={parcels,retiring,at,alpha:1,revision:0}.
  Scratch probe,mid,loss,paid,change Float64 length3,
  cells Uint32 length36, lazy weights Float64 nx*nz,
  count,serial.
- Workers forecast slow bed exchange only. Live parcels
  stay local and change same double-precision stock after
  hydraulic commit. Domain refreshBed is refreshLocalBed:
  sets localBedChanged, delegates refreshLayers or
  refreshBed. selectLayers updates bed.layers.
- sim.suspension=suspension.view.
  sim.stir(x,z,energy=1,axisX=0,axisZ=0,atBed=false)
  queues only when lastErosion true.
  Cutbank failure queues at contact x-side*(.29+.29dx[j]),
  energy min(2.6,122*volume), axis(-.51*side,.28),
  atBed true. Turning erosion off cancels pending.
  Suspension steps after stepBed only when erosion and
  active. Local bed change marks conveyance and one bed
  revision after both exchanges. Between ticks alpha is
  max(alpha,elapsed/step) when active.

#### Queue, reset, checkpoint

- cancel clears pending.
  reset cancels, serial0, parcels and retiring empty,
  alpha1, revision increments.
- checkpoint saves alpha,serial, shallow copies of every
  parcel, retiring, pending item. Restore refills same
  public arrays with fresh copies, restores serial and
  alpha, increments revision. Advancing after one restore
  cannot spoil next restore. Hydro checkpoint restores
  suspension with bed snapshot and increments bedRevision.
- queue(x,z,energy=1,axisX=0,axisZ=0,atBed=false):
  reject pending>=32, energy<=0 or nonfinite, any
  coordinate or axis nonfinite, outside domain, or
  sim.sample depth<.04. Axis speed above10 scales to10.
  Stored energy=min(4,energy). Return true if queued.
  Queued impulse has no mass until next hydraulic commit,
  leaving in-flight bed forecast valid for mid-frame input.

#### Scatter quadrature

- add(k,w): w<=0,cover[k]>=1,or grid.depth[k]<.02
  returns. First nonzero weight appends k to cells.
  weights[k]+=w*(1-cover[k]).
- scatterRow(x,z,r,weight): z outside [ZMIN,ZMAX)
  returns. offset=x-center(z),half=width(z),
  scale=.5*nx/half.
  b=clamp((z-ZMIN)/dz-.5,0,nz-1),
  j=min(nz-2,floor(b)),v=b-j,span=r>0?1:0.
  q=-span..span,local=offset+q*r.
  abs(local)>=half continues.
  a=clamp(.5*(nx-1)+local*scale,0,nx-1),
  i=min(nx-2,floor(a)),k=j*nx+i,u=a-i.
  w=weight*(q===0&&span?4:1).
  Bilinear add k,k+1,k+nx,k+nx+1 with
  (1-u)(1-v),u(1-v),(1-u)v,uv.
- Maps point to four cell centres used by sim.sample.
  Three-by-three Gaussian quadrature for settling resolves
  wide plumes. Repeated cells combine before finite
  inventory or space limits. Cells capacity36 covers
  three rows, three offsets, four bilinear corners.

#### Lift from bed

- lift(input): h=sample depth. h<.04 returns.
  Full192 parcels first attempts merge, failure returns.
  e=sqrt(energy).
  layer=min(.88*h,.17+.28*e).
  radius=.105+.061*e.
  Parcel axis is queued axis.
- path=atBed?1:h.
  dose=.000131*energy*smooth(.04,.28,h)*1.5/
  (1+.5*path^3).
  Tuned impact about.1 litre on sandy1 m shelf. Deep
  column attenuates jet before substrate. At-bed impulse
  uses path1 regardless depth.
- Allocate weights if needed. scatterRow(x,z,0,1).
  source=layers?.active??store.
  Each touched cell row,area=dx[row]*dz,
  part=weights[k]*dose, weight reset0.
  For each class v=min(area*source[g][k],
  part*pickup[g]*grid[class][k]).
  Grid class fields are surface fractions.
  Layered change[g]=-min(source[g][k],v/area).
  Unlayered store[g][k]=max(0,store[g][k]-v/area).
  grains[g].eroded+=v, parcel class volume+=v.
  layers.exchange(k,change0,change1,change2) when layered.
  refreshBed(k,sim.flood.rise[row]) every touched cell.
- count reset0. Positive total volume gets
  stencil=++serial and parcel appended. Zero-volume parcel
  discarded without serial increment. Serial is stable
  visual sampling phase per accepted pickup or merge,
  keeping repeated jets distinct at same axis and location.

#### Settling deposit

- settle(p,exposure): each class v.
  loss=v<1e-10?v:-v*expm1(-grains[g].settling*exposure).
  Exposure is integrated dt/layerDepth, so settling speed
  times exposure dimensionless. Infinity loses full load.
  Sub-microlitre tail offered to bed, never discarded by
  formula. paid reset0,total=sum loss.
- Scatter midpoint x=.5*(p.x+p.prevX),
  z=.5*(p.z+p.prevZ).
  motion=(p.x-p.prevX)^2+(p.z-p.prevZ)^2.
  r=sqrt(1.5*(radius^2+prevRadius^2)+motion/8).
  scatterRow at z-r,z,z+r with radius r and weights1,4,1.
  Combined offset kernel is1,4,1 by1,4,1 before bilinear
  and cover weighting. Uniform travel adds displacement
  squared/12 to spatial covariance trace.
- sum touched weights. Each cell full=ceiling+thickness,
  bed=sum store classes,area=dx[row]*dz.
  share=min(weights[k]/sum,
  max(0,full-bed)*area/total).
  Weight reset0. share<=0 continues.
  v=share*loss[g] each class.
  Layered change[g]=v/area. Unlayered store+=v/area.
  paid[g]+=v. Exchange and refresh as lift.
- count reset0. Accepted v=paid>=loss*(1-1e-14)?loss:paid.
  grains[g].deposited+=v,parcel volume-=v.
  Capacity rejected by full or obstructed cell stays in
  water. No redistribution pass after rejected shares.
- retire(p) zeroes current volumes. Positive previous
  volume pushes parcel to retiring, allowing old footprint
  fade one tick.

#### Merge at capacity

- Coalesce spatially similar dilute neighbours. Preserve
  volume, horizontal first moment, covariance trace. Two
  old footprints fade into combined one for one tick.
- Every pair m,n volumes,error=(dx)^2+(dz)^2
  +2*(radiusA-radiusB)^2.
  scale=.04+min(1,radiusA^2+radiusB^2).
  score=error/scale*(5e-6+min(.0001,m*n/(m+n))).
  Limit advantage of diffuse or nearly empty cloud. Small
  remnants still merge locally along valley.
- Candidate first moment fx=(a.x*m+b.x*n)/(m+n),
  fz likewise. Reject outside or sample depth<.025, since
  wet centres may straddle boulder or bank bend.
  Lowest score wins. No candidate returns false.
- f=m/(m+n),g=1-f.
  layer=min(depth,2*(f*a.height+g*b.height)).
  r2=f*a.radius^2+g*b.radius^2
  +.5*f*g*((a.x-b.x)^2+(a.z-b.z)^2).
  Axis weighted f,g. Class volumes sum.
  stencil=++serial,joined=true.
  Retire both old parcels, replace left, swap-remove right.

#### Advance, diffusion, exposure

- advance(p,dt): remember previous state, sample probe.
  speed=hypot(probe.vx,probe.vz)+hypot(axisX,axisZ).
  steps=max(1,ceil(speed*dt/.5)),step=dt/steps.
  Midpoint trajectories, exact displacement decaying jet,
  bends and rock wakes resolved roughly half metre.
  half=exp(-.5*step/jetTime),decay=half*half.
  halfJet=jetTime*(1-half),jet=jetTime*(1-decay).
- Substep midpoint mx=p.x+probe.vx*.5*step
  +axisX*halfJet, mz likewise. Sample mid.
  along=mid.vz*step+axisZ*jet.
  z=clamp(p.z+along,ZMIN,ZMAX).
  f=z===ZMAX?min(1,(ZMAX-p.z)/along):1.
  x=clamp(p.x+f*(mid.vx*step+axisX*jet),
  center(z)-width(z)+.015,center(z)+width(z)-.015).
  wash=hypot(axis)*jet/step, average jet speed.
  axis*=decay after displacement calculation.
- Collision slide: accept x,z if sample depth>=.025.
  Else accept z alone if inside(p.x,z) and depth>=.025.
  Else accept x alone if inside(x,p.z) and depth>=.025.
  Else sample old position. p.depth=probe.depth.
- depth<.025 strands cloud: height=depth*.5,
  vertical=depth/sqrt(12),exposure=Infinity,break.
  Full load offered nearby exposed cells, rejected load
  retained.
- span=p.z===ZMAX?step*f:step.
  agitation=min(mid.depth,2)*hypot(mid.vx,mid.vz)
  *(.35+1.6*mid.turbulence).
  kh=.002+.017*agitation+.009*wash.
  kv=.0003+.0032*agitation+.004*wash.
  Eddy diffusivities m2/s. Mixing length scales wet depth,
  shortens shelves, transient wash contribution.
  radius=sqrt(radius^2+2*span*kh).
- start=min(2*height,depth).
  mixing=min(span,(depth^2-start^2)/(2*kv)).
  end=mixing<span?depth:sqrt(start^2+2*mixing*kv).
  exposure+=2*mixing/(start+end)+(span-mixing)/depth.
  height=end*.5,vertical=end/sqrt(12).
  dV/dt=-w*V/H. H squared grows linearly under diffusion
  until layer reaches surface. Integrate1/H each regime.
  z=ZMAX breaks after diffusion for partial span.
- settle(p,exposure) after substeps.
  At ZMAX remaining class volumes add grains exported,
  then retire. Else zero volume retires.

#### Step and probe

- step(dt): retiring cleared first.
  Advance existing parcels in order, compact positive
  volume parcels in place. Then lift pending in queue
  order and cancel pending. Newly lifted parcels do not
  advect or settle until next step. Merge during lift can
  add retiring footprints for current view.
  grains[g].suspended=sum parcel class volumes.
  alpha=0,revision increments.
- at(x,z,out={}) probe only. Zero silt,sand,gravel,total.
  No parcels, outside, or sample depth<.02 returns zero.
  q=exp(-.5*d2/radius^2)/(2*pi*radius^2*h).
  Add q*class volume. total=sum.
  Depth-averaged additional bulk volume per water volume
  at latest hydraulic tick. No vertical attenuation and
  no retiring contribution. Hot sample path stays cheap.
- Return view,step,queue,cancel,reset,checkpoint,active.
  active true when pending,parcels,or retiring nonempty.

#### Babylon contract

- CPU state max192 parcels,32 pending, double-precision
  class volumes, previous footprints, stencil serial,
  retiring fades, alpha interpolation, checkpoint copies.
  Conservative exchange with active layer or total store,
  refresh and local-bed revision coupling.
- Preserve queue delay, dose and pickup, scatter weights,
  merge score and moments, midpoint advection, exact jet
  decay, collision sliding, diffusion, exposure integral,
  rejected deposit retention, export at ZMAX, ledger sums.
- Banned substitutions: visual-only particles, mass at
  queue time, discarding capacity-rejected sediment,
  Euler jet displacement, teleport through obstructions,
  arbitrary parcel deletion at capacity, settling from dt
  alone, or including retiring parcels in concentration.
- Extraction debts remain hydro worker packet, aquatic
  bed geometry, strata and thinExchange, sim.sample and
  flood rise internals, and cutbank failure generation.

### 12.43 Hirano strata, grain exchange, and thin exchange

- strata.js finite-volume active layer after Hirano.
  Only exposed mixture can enter flow. Next9 cm record
  recently buried material. Remaining substrate is one
  mixed reservoir.
- layerDepth H=.09 m. All stocks bulk grain volume per
  horizontal cell area, units m, including original mixed
  store. Classes silt,sand,gravel.
- Hydro threshold=[.55,.045*1650*9.81*.00046,
  .045*1650*9.81*.015], about[.55,.335,10.925] Pa.
  Mixture capacity is waterCapacity, so bedload reserve
  can reduce sand and gravel capacity before exchange.
  Inlet concentrations [11e-6,.85e-6,.07e-6] times supply.
- createHydro strata=false default. selectLayers creates
  or destroys layers, updates bed.layers, sets packet=null
  because transfer buffers differ by mode.
  sim.strata is !!layers. Forecast and snapshot identity
  include strata mode.

#### Cumulative layer state

- active and upper are three Float64 fields each.
  fields=[active0,active1,active2,upper0,upper1,upper2].
  Cumulative inventories at two interfaces.
  Invariant per grain 0<=active<=upper<=store.
  Middle layer is upper-active. Deep reserve store-upper.
  Layer transfer itself never touches store or external
  grain ledger.
- reset(): total=sum store.
  a=total>H?H/total:1,b=total>2H?2H/total:1.
  active[g]=a*store[g],upper[g]=b*store[g].
  Initial active and upper inherit total mixture.
  Hydro reset sets store from initial fractions times
  thickness, assigns roundoff to sand as
  thickness-silt-gravel, then layers.reset().
- Snapshot layout places six strata Float64 fields after
  three store fields. copyTo fills strataFields.
  copyFrom selects bedload, layers, bank before restoring
  store and strata fields. Worker packet layout debt
  remains, but field order and mode identity are fixed.

#### Exchange interfaces

- exchange(k,d0,d1,d2) applies external grain changes at
  surface, then moves both interfaces.
  a_i=active_i[k]+d_i,b_i=upper_i[k]+d_i.
  t_i=store_i[k]+=d_i,t=sum t_i.
  t<=H: active=upper=store per class, return.
- a=sum a_i,b=sum b_i,x_i starts a_i.
  Burial a>H: retain=H/a,x_i*=retain.
  Donor is freshly mixed layer above. Excess active
  mixture becomes middle implicitly.
  Scour a<H and b>a:
  draw=min(1,(H-a)/(b-a)),x_i+=draw*(b_i-a_i).
  Draw previous layer below first.
  active=x. Active sum restored H under invariant.
- t<=2H: upper=store.
  b>2H: retain=H/(b-H),
  upper_i=x_i+retain*(b_i-x_i).
  Middle retains H of provisional b-x inventory.
  Otherwise draw=min(1,(2H-b)/(t-b)),
  upper_i=b_i+draw*(t_i-b_i).
  Replenish middle from deeper stock. Deep reserve never
  bypasses middle.
- Consumers call exchange for every external surface
  change: grain transport, bedload apply, slump,
  suspension lift and settle, cutbank advance.
  Unlayered consumers add store directly instead.

#### Surface fractions and refresh

- refreshBed: erosion=sum store-thickness.
  fractions=total>1e-9?store/total:initial.
  depth=waterColumn(k,stage).
- refreshLayers: erosion still sum store-thickness.
  h=sum active. fractions=h>0?active/h:initial.
  depth same water column.
  All stock contributes bed elevation. Only exposed
  surface controls entrainment, Manning roughness, and
  visible grain mix.
- Hydro transport chooses layers.transport or
  mixedTransport and refreshLayers or refreshBed once per
  transport call. Rolling route, slump, bank receive same
  layers and publish function.

#### Grain exchange setup

- createGrainExchange(mixture,active=store,exchange=null).
  Mixed column every grain exposed. Layered model alone
  transfers across interfaces.
  Scratch arrival,entrainment,delta,net Float64 length3.
- transport(k,area,seconds,q,shear,t,exposure,incoming,
  dilution,load,outlet,contact):
  through=q*seconds/area.
  full=thickness[k]+ceiling[k].
  possible=0,feed=0.
  weight=(contact?contact[g]:
  -expm1(-settling[g]*area/q)*(1-cover[k]))*through.
  arrival[g]=weight*incoming[g]*dilution.
- shear<=threshold[g]: entrainment[g]=0. Settling and
  arrival continue.
  Else excess=shear/threshold[g]-1,
  mobility=excess/(excess+12),
  entrainment[g]=weight*capacity[g]*mobility
  *(1+.85*t)*exposure.
  possible=max possible entrainment. feed=sum arrival.
  net reset0.
- Hydro call context: base discharge60*flow,
  Q=base+water.excess[j],q=Q*(psi right-left),
  dilution=j?(base+excess[j-1])/Q:1.
  Incoming row routed by exact psi overlap from upstream
  load, or inlet*supply first row.
  shear=1000*.0023*bedSpeedSquared*crossBias*(1+.7*t).
  exposure=(.67+.17*sqrt(bedSpeedSquared))
  *exp(1.7*grid.erosion[k]).
  Transfer only seconds>0, outlet last row, contact from
  rolling reserve when bedload enabled.
- Preview zero seconds does not call grain exchange.
  It uses equilibrium fraction=min(fractions[g][k],
  store[g][k]/coverDepth[g]), waterCapacity, same mobility,
  turbulence, exposure, contact adaptation. Preserve that
  distinction in hydro extraction.

#### Substeps, room, load

- count=exchange?max(1,ceil(max(possible,feed)/
  (.5*layerDepth))):1.
  Layered denominator.045 m. Never move more than half a
  layer across buried interface per substep. Mixed column
  has no buried interfaces and one step.
  Hold8 Hz hydraulic solution fixed while surface sorting
  evolves. Each local step sees incoming time-averaged
  concentration. Route actual integrated change onward
  once after last step.
- Each substep h=sum active[k].
  available=max(0,full-sum store[k]).
  Fast turnover may exhaust thin surface in one step.
  possible>.5*h*count selects thinExchange.
  Otherwise fraction=active[g][k]/max(h,coverDepth[g]),
  delta[g]=(arrival[g]-entrainment[g]*fraction)/count.
- cut=sum negative delta magnitudes.
  fill=sum positive delta.
  accepted=fill>available+cut?(available+cut)/fill:1.
  Share limited room proportionally. Rejected grains pass
  downstream. Scour can create room for different class
  same step.
- Negative delta: grains[g].eroded-=delta*area.
  Positive delta first multiplied accepted, then
  grains[g].deposited+=delta*area.
  net[g]+=final delta.
  Layered exchange(k,delta0,delta1,delta2).
  Mixed store classes add delta.
- After substeps load[g][k]=max(0,
  incoming[g]*dilution-net[g]/through).
  Outlet grains[g].exported+=load[g][k]*q*seconds.
  Net deposition lowers outgoing concentration. Net
  erosion raises it. Rejected deposition remains load.

#### Thin exchange solver

- thinExchange(active,k,h,A,B,count,peak,delta).
  A whole-tick deposit, B whole-tick pure-grain
  entrainment, peak possible maximum entrainment.
  Split entrainment old and new surface composition.
  Explicit step up to half stock, excess implicit, so
  nearly bare cell need not subcycle to zero depth.
- coverDepth silt,sand,gravel from section12.41.
  old=.5*h/peak,late=1/count-old.
  a,b,c are active stocks.
  x=a*(1-old*B[0]/max(h,coverSilt))+A[0]/count.
  y=b*(1-old*B[1]/max(h,coverSand))+A[1]/count.
  z=c*(1-old*B[2]/max(h,coverGravel))+A[2]/count.
  u=late*B[0],v=late*B[1],w=late*B[2].
- Provisional stock x final p=x*L/(L+u),
  L=max(m,coverDepth), m final total active thickness.
  Solve p+q+r=m.
  Initial m=max(x*coverSilt/(u+coverSilt)
  +y*coverSand/(v+coverSand)
  +z*coverGravel/(w+coverGravel),
  x-u,y-v,z-w,x+y+z-late*peak).
  Lower bound sum at m=0 or stock minus largest loss.
  Ratio decreasing convex.
- Sixteen Newton iterations:
  L0=max(m,coverSilt),L1=max(m,coverSand),
  L2=max(m,coverGravel).
  inv=1/(L+lateEntrainment) per class.
  p=x*L0*inv0,q=y*L1*inv1,r=z*L2*inv2.
  error=p+q+r-m. error<=1e-12*m breaks.
  slope=(m>=coverSilt?p*L0*inv0:p)
  +(m>=coverSand?q*L1*inv1:q)
  +(m>=coverGravel?r*L2*inv2:r).
  m+=m*error/slope.
  Slope is negative derivative ratio times m squared.
- delta[0]=min(A[0]/count,p-a).
  delta[1]=min(A[1]/count,q-b).
  delta[2]=min(A[2]/count,r-c).
  Roundoff cannot deposit more than arrived. Room
  acceptance and ledger handling remain caller duties.

#### Core inspector

- readCore(store,layers,read).
  record(bottom,top): mass[g]=max(0,
  read(bottom[g])-(top?read(top[g]):0)).
  thickness=sum mass. Fractions mass/(thickness||1).
  Empty record zero fractions.
- No layers returns [record(store)].
  Layers returns [record(active),
  record(upper,active),record(store,upper)].
  Interpolate volumes before normalizing, so nearly empty
  neighbour contributes only grains it holds.
  Inspector only allocating path.
  Hydro core sample passes bilinear read
  A*f[k]+B*f[k+1]+C*f[k+nx]+D*f[k+nx+1].

#### Babylon contract

- CPU state six cumulative Float64 strata fields plus
  store, mode identity, packet field order, active surface
  fractions, exchange interface movement, transport
  substep count, thin solver scratch.
- Preserve external-change-first exchange, burial donor,
  scour draw order, deep replenishment through middle,
  contact and waterCapacity coupling, room sharing,
  rejected load, outlet export, preview distinction.
- Banned substitutions: independent layer stocks breaking
  cumulative invariant, deep stock bypassing middle,
  entraining total store in layered mode, one huge step
  across interface, discarding rejected deposition,
  normalizing core fractions before volume interpolation.
- Extraction debts remain hydro worker packet, psi and
  conveyance construction, aquatic bed geometry, and
  cutbank failure generation.

### 12.44 Cutbank failure and bank-shape projection

- cutbank.js finite soil strip behind scoured, unarmoured
  margin. Triangular terrain displacement runs waterline
  to fixed.74 m shelf.
  shelf=.37, area per metre vertical drop per metre
  downstream, one half times.74.
- Keep model off falls, floodplain, delta, clear fixed
  willow and wood anchors. Side indices0,1 are -x,+x.
  willows=[[-132,-94,-64,-24,-2,34,53,87,113,139],
  [-108,-53,-16,6,25,61,73,98,126,145]].
  wood=[[-98.6,-1.9,47.8,111],[-13,59.96]].
- obstructed(x,z,side,dx): b=+(side>0).
  Willow abs(z-u)<3. Wood u-1.8<=z<=u+4.8.
  Rock u=side*(r.x-x),v=abs(z-r.z),
  hypot(max(0,-1.5*dx-u,u-.74),max(0,v-.55))
  <=max(r.rx,r.rz)+.12.

#### Site selection

- createCutbank inputs grid,bottom,dx,dz,cover,thickness,
  ceiling,store,grains,initial,bedSpeedSquared,
  bedTurbulence,crossBias,rooted=true.
  Hydro cutbank=false,rooted=true defaults.
  selectBank recreates only enabled or rooted identity
  change, sets packet=null.
- height,toe,root,critical,drop,notch,retreat,shield,
  failures are Float64 length2*nz.
  fields=[drop,notch,retreat,shield,failures].
  First four static site properties, fields snapshot state.
- Candidate row z=ZMIN+(j+.5)*dz.
  Exclude z<-180,z>=150,-50<z<-13,26<=z<=86.
  Sides[-1,1],index=2*j+(side>0),
  k=j*nx+(side>0?nx-1:0).
  Exclude bottom[k]<.095,thickness[k]<.06, or cover at
  k,k-side,k-2*side. Keep clear through second cell
  centre, then check every receiver for rock cover.
- edge(t)=center(t)+side*width(t),x=edge(z),
  u=x+.34*side,stage=level(z),h=ground(u,z)-stage.
  Exclude h<.12,ground(x+.74*side,z)-stage<.30, or
  obstructed(x,z,side,dx[j]).
  normal=1/hypot(1,(edge(z+dz)-edge(z-dz))/(2*dz)).
  mix=[initial silt,1-silt-gravel,initial gravel] at k.
- Site requires candidate index i-2 or i+2, at least two
  adjacent strips same side.
  height[i]=min(.205,h-.04),toe[i]=.27*height[i].
  Leave margin swash relief rendered shoulder.
  root[i]=rooted?smooth(-.40,.65,noise(.38*u,.38*z))
  *(.62+.38*smooth(-.37,.04,noise(.71*u,.71*z))):0.
- Rectangular cap,35% crack. hc=height-toe,hd=.65*hc.
  C=1.6+4*root,tc=10,tt=2+4*root,weight=17*hc.
  critical[i]=min(C*hd/weight,
  hd*sqrt(tc*tt/(tc+tt)/weight))/normal.
  Shear and beam criteria FS=1, Patsinghasanee et al.
  2016 equations5-6. Pressure kPa, unit weight kN/m3.
  Root cover strengthens cap, does not change sediment
  or flow forcing.
  site.age=Infinity initially.

#### Inventory, reset, deposit

- reset(): every site age Infinity, five fields zero,
  every grains[g].banked=0.
  Hydro reset selects bank then bank.reset().
- inventory(): remaining volume per site
  shelf*(height[i]-drop[i])*dz, split mix, summed classes.
- room(k,area): grid.depth[k]<=0 returns0.
  Else max(0,thickness+ceiling-sum store)*area.
  Capacity after suspension, rolling, slump passes.
  Hydro order transport cells, rolling route, slump,
  bank.advance(seconds,water.rise,layers,refresh).
- deposit(k,volume,area,mix,stage,layers,refresh):
  volume<=0 return. a=volume*mix[0],c=volume*mix[2],
  b=volume-a-c.
  Layers exchange(k,a/area,b/area,c/area), else store
  classes add depth. grains banked add a,b,c.
  refresh(k,stage).

#### Toe erosion and roof failure

- advance seconds<=0 return.
  Site area=dx[j]*dz,k1=k-side,k2=k-2*side.
  tau=2.3*bedSpeedSquared[k]*crossBias[k]
  *(1+.7*bedTurbulence[k]), same skin stress suspended
  transport in Pa.
  erosion=depth>0?5e-9*max(0,tau-1)*seconds:0.
  Bed scour opens toe, excess stress drives erosion
  normal to bank.
- Shield decaying index debris already wet bed.
  shield>0: local=sum all store classes k,k1,k2,
  shield=min(shield,local*area)*exp(-1.2*erosion/.10).
  Debris wear never credits sediment ledger second time.
- roof=height-toe.
  exposure=min(1,max(0,-grid.erosion[k]/toe)).
  shelter=1/(1+shield/(.035*roof*dz)).
  cut=min(shelf-retreat,critical).
  growth=min(cut-notch,erosion*exposure*shelter/normal).
  growth<=0 and notch<critical continues.
  Notch already critical proceeds to failure test even
  without new growth.
- r0,r1,r2 room k,k1,k2,free sum. free<=0 continue.
  old=notch.
  notch=min(cut,old+min(growth,free/(toe*dz))).
  Toe chips may stop at full receiver.
  chips=(notch-old)*toe*dz,block=roof*notch*dz.
  volume=chips.
- Failure only notch>=critical and chips+block<=free:
  volume+=block,shield+=block,retreat+=notch,
  notch=0,failures++.
  Failed roof must fit full before weight, movement,
  shielding committed. Insufficient room deposits chips
  only and leaves critical notch pending.
  volume<=0 continue.
- drop=(height*retreat+toe*notch)/shelf.
  Compact apron tapers into current. Reserve all space
  before writing, full first cell sends excess deeper:
  a=min(r0,max(.55*volume,volume-r1-r2)).
  b=min(r1,max(.72*(volume-a),volume-a-r2)).
  Deposit k a,k1 b,k2 volume-a-b.
- Snapshot bankFields five fields in fields order plus
  rooted. copyTo and copyFrom preserve exact order.
  Site age is local checkpoint state, not worker packet.

#### Committed failure effects

- stepBed records site.previous=failures before worker
  packet commit or local transport.
  After commit age=failures>previous?0:age+.125.
  Forecast private until exact hydraulic tick commits.
- age exactly.125 triggers first chips strike water after
  about8 cm free fall, one tick after failure.
  volume=(height-toe)*critical*dz.
  contact=x-side*(.29+.29*dx[j]).
  disturb(contact,z,min(.058,2.8*volume),.71).
  lastErosion queues suspension(contact,z,
  min(2.6,122*volume),-.51*side,.28,true).
  Grains already in bed. Pickup small share inventory
  same conservative exchange paddle strike.
- Checkpoint saves ages and restores after copyFrom.
  Ages remain monotonic timeline local state.

#### Bank-shape terrain projection

- bank-shape.js finite-volume rows one metre long.
  Terrain triangles unequal spacings fixed diagonal.
  Project lost soil volume onto first dry vertex strip,
  preserving integral plan view.
- Vertex area: six neighbours i-1,i-cols,i-cols+1,i+1,
  i+cols,i+cols-1 around i.
  tri(a,b)=abs((x_a-x_i)(z_b-z_i)
  -(x_b-x_i)(z_a-z_i)).
  area=sum six tri determinants/6.
  Each triangle displaces one third horizontal area when
  single corner moves one metre.
- add(i,index,weight,mix): weight<=0 return.
  Binding silt+=weight*mix[0],gravel+=weight*mix[2],
  length+=weight,terms push
  {index,w:weight*shelf/area(i)}.
- middle=(cols-1)/2.
  Site row l=z-.5,r=z+.5. Binary search terrain rows
  a=1,b=p.count/cols-2 while b-a>1,
  getZ(mid*cols)<l?a=mid:b=mid.
  Vertices i=a*cols+middle+side*(half+1), step cols,
  i<p.count-cols and getZ(i)<r.
  Segment x=getZ(i),y=getZ(i+cols),
  begin=max(l,x),end=min(r,y), skip end<=begin.
  v=(.5*(begin+end)-x)/(y-x).
  add(i,index,(end-begin)*(1-v),mix).
  add(i+cols,index,(end-begin)*v,mix).
  Integrate linear basis exactly overlap row.
  Distribution nonnegative, weights sum row length.
- move(g,bank): drop=sum term.w*bank.drop[index].
  Bank XYZW=(1-(silt+gravel)/length,gravel/length,
  silt/length,drop?-drop:0).
  Matching sediment fractions keep soil face continuous
  between slices. Direct and reflected draws share buffer.
  No bank XYZW=(.37,.56,.07,0).
  Return move and vertex indices.
- Landscape creates bankShape once from sites, calls
  move(grain,sim.cutbank), clears vertices when disabled,
  publishes erodingBank uniform. Bank debris separate.

#### Babylon contract

- CPU sites, static height toe root critical, five state
  fields, age and previous failure count, inventory,
  room-limited apron, terrain bindings and grain XYZW.
- Preserve obstruction map, adjacent-site rule, root
  strength, critical beam/shear minimum, shield decay,
  exposure and shelter, full-roof room gate, drop integral,
  committed age effects, exact terrain basis projection.
- Banned substitutions: random bank sites, partial roof
  failure, shield ledger credit, deposit beyond room,
  uniform apron split, terrain drop without vertex area
  integral, forecast failure effects before commit.
- Extraction debts remain bank-debris clods, landscape
  soil-face shader, hydro worker packet, psi conveyance,
  aquatic bed geometry.

### 12.45 Bank-debris clods and strike spray

- bank-debris.js short reconstruction each committed
  cutbank failure. Actual grains move once cutbank.js.
  Clods carry no additional inventory.
  count=26 fragments/site,duration=1.34 s,gravity=9.81.
- Landscape lazily creates debris first update with
  sim.cutbank, calls update(dt) every frame.
  Active transition or active dt>0 invalidates stationary
  terrain cache, including first clean frame.
  bankSpray getter exposes spray to effects drop batch.

#### Clod geometry and material

- IcosahedronGeometry radius1,detail1, vertex colors.
  Per vertex wobble=sin(7.73x+4.37y-7.12z).
  a=1+.191*wobble+.139*cos(13.3z+4.2x-7.1y).
  Position=(a*x+.13*y,min(y*a,.65+.08*x+.09*z),
  a*z+.24*x). Broken clump flaky roughly level top,
  jagged lower edges. Coincident vertices identical
  offsets seal mesh.
- crumb=.85+.34*wobble+.39*y.
  Color=(crumb,crumb*(.91+.21*smooth(.51,.78,y)),
  crumb*.90). Compute vertex normals.
- MeshPhongMaterial vertexColors,flatShading,
  specular0x28211a,shininess21.
  debrisFine=maps.fine. Varying crumb=position.
  soil=texture(debrisFine,.085*crumb.xz
  +vec2(.054,.067)*crumb.y).rgb.
  diffuseColor.rgb*=.225+6.9*soil after color fragment.
- InstancedMesh capacity26*sites, name Collapsing soil
  and gravel. Initial count0,invisible,frustumCulled
  false,dynamic instance matrix,receiveShadow.
  strikes Float32 6*8*sites, eight large pieces maximum.

#### Fall path

- fallPath(out,t,height,vx,vz,currentX,currentZ,terminal).
  Initial tumble, submerged clod relaxes local current
  and settling speed. Integrating velocity preserves
  position and velocity water entry.
- contact=sqrt(2*height/gravity).
  wet=max(0,t-contact),dry=min(t,contact).
  tau=terminal/gravity.
  coast=-tau*expm1(-wet/tau).
  out.x=(dry+coast)*vx+(wet-coast)*currentX.
  out.z=(dry+coast)*vz+(wet-coast)*currentZ.
  out.y=height-.5*gravity*dry^2
  -terminal*(wet-coast)-gravity*dry*coast.
  out.wet=wet.

#### Fragment generation

- fragments(bank,site,age,distance):
  random=rand(11931+311*index+failures[index]*1337).
  Deterministic per site and failure. Random call order
  preserved even fragments later culled.
  roof=height-toe,span=critical,volume=roof*span.
  tx=center(z)-side*(.36-width(z)).
  signal=sim.sample(tx,z,probe).
  slope=center(z+.5)-center(z-.5)
  +side*(width(z+.5)-width(z-.5)).
  pieces=5+floor(random()*4), five to eight sections.
  stage=sim.stage(z).
- Each k0..25,large=k<pieces.
  offset=large?(k+.12+.76*random())/pieces-.5
  :random()-.5.
  t=age-.061*random()-.051*abs(offset).
  z0=z+offset,edge=center(z0)+side*width(z0).
  x0=edge+side*(.065+.133*random()).
  size=cbrt(volume*(large?.77/pieces
  :.23/(count-pieces))*.2387)*(.54+.47*random()).
  Scale a=size*(.66+.34*random()),
  b=size*(.62+.39*random()),c=size*(.92+.61*random()).
- surface=level(z0)+stage.
  lip=clamp(floor(x0,z0)-surface+.024+.38*b,.057,.229),
  floor from bedSampler(bed geometry).
  out=side*(.92+.63*random())*sqrt(2*gravity*lip)*normal.
  roll=random()-.5,spin=.9+2.67*random().
  shade=.68+.78*random(),sink=.53+.22*random().
  Skip t<0, or small fragment distance>11^2.
  Large pieces remain to28 m site cull.
- hit=sqrt(2*lip/gravity).
  Large and hit<=t<hit+.47 records strike:
  x=x0-out*hit,z=z0+(out*slope+.26*roll)*hit,
  age=t-hit,out,slope,seed=index*1024+k*59+failures.
- fallPath(path,t,lip,-out,out*slope+.26*roll,
  .68*signal.vx,.68*signal.vz,sqrt(1.6*gravity*size)).
  x=x0+path.x,w=z0+path.z,bottom=floor(x,w).
  settle=1-smooth(.86*sink,1.17,t). Skip settle<.013.
  ratio=.06+.51*smooth(.071,.31,t).
  y=max(surface+path.y,bottom+ratio*b).
  bury=(1-settle)*(1.44*b+.023).
- rotation=spin*(1-exp(-4.7*t)).
  Position(x,y-bury,w).
  Euler YXZ(roll*(.74+rotation),
  atan(slope)+1.19*roll,side*rotation+.28*roll).
  Scale(a,b,c)*smooth(0,.052,t)*(.52+.48*settle).
  Roll rapidly lip, water damps rotation, irregular face
  sinks receiving gravel settling.
- tint RGB(.27,.226,.179)*wet*shade.
  wet=y<surface?.75:1. Instance color and matrix append.

#### Update, audio, culling

- update(dt): n=jets=0.
  Only bank, params.view natural, camera present.
  age=sim.bankAge(site)=site.age+elapsed.
  Skip age>1.34.
  distance=(eye.x-x)^2+(eye.z-z)^2
  +(eye.y-level(z))^2. Skip >28^2.
- Audio once age in[.125-1e-9,.125+dt-1e-9):
  volume=(height-toe)*critical.
  audio.splash(x-.33*side,z,
  .38+.32*smooth(.005,.024,volume)).
  Then fragments.
- mesh.count=n,visible=n>0.
  Nonempty clears update ranges, adds matrix range0..16n
  and color range0..3n, marks both needsUpdate.
  Return n>0.

#### Strike spray

- spray(drops,base,capacity) every clod independently
  failed edge, existing spray batch, downstream current
  deflects. Strike sample=sim.sample(x,z,probe,true).
  top=level(z)+sample.wave+sim.stage(z).
  amount=low?19:39 drops per strike.
- random=rand(seed). Each attempt while base<capacity:
  t=age-.068*r(),angle=r()*6.2831853,h=.18+.78*r().
  vx=cos(angle)*h-.247*out+.12*sample.vx.
  vz=sin(angle)*h+.248*out*slope+.12*sample.vz.
  vy=.4+(1.06+.32*abs(out))*r()^1.65.
  life=vy/4.905,diameter=.003+.014*r()^2,seed=r().
  Skip t<0 or t>=life, random sequence still consumed.
- alpha=.63*smooth(0,.043,t/life)
  *(1-smooth(.6,1,t/life)).
  drops.put(base++,x+vx*(t+.044),
  top+t*(vy-4.905*t),z+vz*(t+.044),
  vx,vy-9.81*t,vz,diameter,diameter*1.55,alpha,-seed).
  Return base. Effects uploads bank spray after prior
  used drops when cutbank enabled.

#### Babylon contract

- Thin instances capacity26*sites, deterministic fragment
  and spray random streams, bedSampler floor, strike
  records, instance color, dynamic ranges, natural-view
  and distance gates, low-tier spray count.
- Preserve no-inventory rule, fallPath entry continuity,
  lip clamp, large/small volume split, settle bury,
  rotation damping, wet tint, audio age window.
- Banned substitutions: physics bodies, extra sediment
  ledger, nondeterministic respawn each frame, uniform
  spheres, spray without strike records.
- Extraction debts remain aquatic bedSampler, drop batch
  shader, splash audio, landscape soil-face shader,
  hydro worker packet and psi conveyance.

## 13) Named Babylon boat substitutions

The procedural `createLakeLaunch` model is sourced from
`/workspaces/lake-ref/src/launch.js` and exported from
`@sigma-water/core`. SigmaWater parents the factory root directly
to its scene; actual child-mesh bounds drive flotation sampling,
collision uniforms, and intersection-foam fields. The local axes
and full length are preserved: +z points to the bow and the hull is
4.1 m long.

- **Station-mesh hull for `Surface` hull/deck generation:** Babylon
  vertex grids reproduce the reference's station profile, chines,
  sheer, cockpit opening, and stern warp. The grids use fixed
  tessellation; the source's custom surface batching and per-vertex
  finish/grain encoding are not carried over.
- **StandardMaterial wood for `varnish`:** cedar, mahogany, walnut,
  navy bottom, and ivory boot stripe are material/color regions.
  Procedural wood grain, plank caulking and seams, custom wet-band
  lighting, Fresnel environment response, and hull/skipper shadowing
  are omitted.
- **Alpha-tinted windshield for the source reflective glass:** the
  curved screen, frame, uprights, and wiper are modeled, but the
  lake-scene reflection/glare, water droplet detail, and reference
  shader response are omitted.
- **Primitive cockpit and brightwork for source detailed fittings:**
  floor, bench, dashboard, gauge faces, vents, exhausts, cleats,
  hatch hardware, navigation lights, helm, shaft, propeller, and
  rudder are represented. Fine machined/engraved detail, full
  instrument behavior, and the source's custom three-blade foil
  geometry are simplified.
- **Stylized seated skipper for the source sculpted skipper:** seat
  pose, clothing colors, cap, glasses, arms/hands, and shoes remain
  recognizable, but the detailed anatomy, tailored folds, wristwatch,
  facial features, and articulated steering pose are not ported.
- **Reduced `buildLaunch` world bindings:** SigmaWater applies
  buoyancy/pitch/roll and RippleFlux drift to the factory root, and
  updates collision and intersection-foam inputs from its child-mesh
  bounds. The source's water-aware material reflections, wake lighting,
  sun/shadow maps, landscape materials, dynamic helm/skipper pose, and
  instrument updates remain unported.
