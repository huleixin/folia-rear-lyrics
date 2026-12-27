// Cocteau Dreams GLSL ES 3.00 (WebGL2). Screen space: origin bottom-left, `vUv` 0..1.
// The CPU side (sim / layout) uses top-left; conversions are noted where they happen.
// The composite is organised for cost: the expensive per-pixel work (biofilm fbm,
// spectral iris, halftone screens, metaball field, trail bloom taps) is gated behind
// its effect's strength, and the text layer evaluates the full material stack only on
// the front slice — the remaining extrusion slices are a cheap tinted silhouette.

export const VERT_FULL = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

// ---------------------------------------------------------------- trail buffer (fluid long exposure)
export const FRAG_ADVECT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vUv;
out vec4 outColor;
uniform sampler2D uPrev;
uniform vec2 uTexel;
uniform float uDecay;
uniform float uStep;
uniform float uTime;
uniform float uFlow;
uniform float uZoom;
uniform float uBass;

vec2 flowField(vec2 p, float t) {
  float a = sin(p.y * 5.0 + t * 0.31) + 0.5 * sin(p.y * 11.0 - t * 0.17 + p.x * 3.0);
  float b = cos(p.x * 4.0 - t * 0.27) + 0.5 * cos(p.x * 9.0 + t * 0.21 - p.y * 2.0);
  return vec2(a, b);
}

void main() {
  vec2 c = vUv - 0.5;
  vec2 d = flowField(vUv, uTime) * uFlow * (0.0007 + 0.0012 * uBass) * uStep;
  vec2 src = vUv - d - c * uZoom * uStep;
  vec3 s0 = texture(uPrev, src).rgb * 0.40;
  s0 += texture(uPrev, src + uTexel * vec2(0.7, 0.7)).rgb * 0.15;
  s0 += texture(uPrev, src + uTexel * vec2(-0.7, 0.7)).rgb * 0.15;
  s0 += texture(uPrev, src + uTexel * vec2(0.7, -0.7)).rgb * 0.15;
  s0 += texture(uPrev, src + uTexel * vec2(-0.7, -0.7)).rgb * 0.15;
  s0 = max(s0 * uDecay - 0.0003, 0.0);
  outColor = vec4(s0, 1.0);
}
`;

// ---------------------------------------------------------------- light particles
export const VERT_POINT = `#version 300 es
in vec2 aPos;
in float aSize;
in vec4 aCol;
uniform float uPx;
uniform float uMaxPoint;
out vec4 vCol;
void main() {
  gl_Position = vec4(aPos.x * 2.0 - 1.0, 1.0 - aPos.y * 2.0, 0.0, 1.0);
  gl_PointSize = clamp(aSize * uPx, 1.0, uMaxPoint);
  vCol = aCol;
}
`;

export const FRAG_POINT = `#version 300 es
precision highp float;
in vec4 vCol;
out vec4 outColor;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(p, p);
  if (r2 > 1.0) discard;
  float g = exp(-r2 * 3.2);
  outColor = vec4(vCol.rgb * (vCol.a * g), 1.0);
}
`;

// ---------------------------------------------------------------- composite
export const FRAG_COMPOSITE = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vUv;
out vec4 outColor;

uniform sampler2D uCover;
uniform sampler2D uTrail;
uniform sampler2D uMask0;
uniform sampler2D uMask1;
uniform sampler2D uTimes;

uniform vec4 uReadingRect;
uniform float uTextAsp;
uniform vec2 uRes;
uniform vec2 uTrailTexel;
uniform vec2 uMaskTexel;
uniform vec2 uCam;
uniform vec2 uTextOff;
uniform vec2 uTilt;
uniform vec2 uExtDir;
uniform vec3 uPal[5];
uniform vec3 uBalls[12];
uniform int uBallCount;

uniform float uAsp;
uniform float uCA;
uniform float uFit;
uniform float uHasCover;
uniform float uTime;
uniform float uLyric;
uniform float uTransparent;
uniform float uHostLight;
uniform vec3 uHostInk;
uniform float uBright;
uniform float uBass;
uniform float uMid;
uniform float uBeat;
uniform float uEnergy;
uniform float uWarp;
uniform float uHalf;
uniform float uHalfCell;
uniform float uMeta;
uniform float uGhost;
uniform float uHue;
uniform float uZoom;
uniform float uGrain;
uniform float uBloom;
uniform float uTrailGain;
uniform float uDepthLayers;
uniform float uExtrude;
uniform float uTextScale;
uniform float uMask0On;
uniform float uMask1On;
uniform float uOut0;
uniform float uOut1;
uniform float uGlow0;
uniform float uGlow1;
uniform float uAcid;      // strength of the acid dissolve (liquid warp, blur, acid-eaten rim) around line entry/exit
uniform float uBlob;      // slow luminous blobs
uniform float uZoomBoost;
uniform vec2 uPivot;
uniform float uLyricFluid; // flow of the lyric letters (same family of motion as the lights)
uniform float uBandMix;     // colour-banded extrusion amount
uniform float uShard;       // shard sparks amount
uniform float uRibbon;      // opacity of the light ribbons (veins, iris, smoke)
uniform float uRibbonMatch; // 1 = ribbons take the colour of the lights
uniform float uLyricBlend; // how much the lyrics fuse with the cover beneath them

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + 17.1;
    a *= 0.5;
  }
  return s;
}

vec3 hueShift(vec3 c, float ang) {
  const mat3 toYIQ = mat3(0.299, 0.596, 0.211, 0.587, -0.274, -0.523, 0.114, -0.322, 0.312);
  const mat3 toRGB = mat3(1.0, 1.0, 1.0, 0.956, -0.272, -1.106, 0.621, -0.647, 1.703);
  vec3 y = toYIQ * c;
  float h = atan(y.z, y.y) + ang;
  float ch = length(y.yz);
  return toRGB * vec3(y.x, ch * cos(h), ch * sin(h));
}

// Procedural dreamy backdrop used only when the cover is missing or unreadable.
vec3 procBg(vec2 uv) {
  vec2 p = (uv - 0.5) * vec2(uAsp, 1.0);
  float n1 = fbm(p * 1.4 + uTime * 0.02);
  float n2 = fbm(p * 2.1 - vec2(uTime * 0.015, 3.0));
  vec3 c = mix(uPal[0] * 0.55, uPal[1], smoothstep(0.2, 0.8, n1));
  c = mix(c, uPal[2], smoothstep(0.35, 0.9, n2) * 0.7);
  c = mix(c, uPal[3], smoothstep(0.55, 1.0, n1 * n2 * 2.0) * 0.5);
  float v = 1.0 - length(p) * 0.6;
  return c * (0.55 + 0.5 * v);
}

// The cover is never stretched and never cropped (fit = contain). What the image does not
// reach is filled by a blurred, mirrored extension of the cover itself.
vec3 coverLayer(vec2 uv, float lod) {
  if (uHasCover < 0.5) return procBg(uv);
  vec2 k = (uFit < 0.5)
    ? vec2(max(uAsp / uCA, 1.0), max(uCA / uAsp, 1.0))
    : vec2(min(uAsp / uCA, 1.0), min(uCA / uAsp, 1.0));
  vec2 cu = (uv - 0.5) * k + 0.5;
  float edge = min(min(cu.x, 1.0 - cu.x), min(cu.y, 1.0 - cu.y));
  float on = smoothstep(-0.002, 0.012, edge);
  vec3 sharp = textureLod(uCover, clamp(cu, vec2(0.001), vec2(0.999)), lod).rgb;
  vec2 mi = abs(fract(cu * 0.5) * 2.0 - 1.0);
  vec3 bleed = textureLod(uCover, mi, 5.0).rgb * 0.82;
  return mix(bleed, sharp, on);
}

vec3 halftoneCol(vec3 c, vec2 fc) {
  // Three slightly misregistered ink screens, like a worn screen-print rather than a uniform filter.
  float cell = max(uHalfCell, 3.0);
  vec3 outc = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float ang = 0.2618;
    if (k == 1) ang = 1.3090;
    if (k == 2) ang = 0.7854;
    mat2 R = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
    vec2 g = (R * (fc + vec2(float(k) * 0.7, float(k) * -0.45))) / cell;
    vec2 f = fract(g) - 0.5;
    float wobble = (vnoise(floor(g) * 0.17 + float(k) * 9.0) - 0.5) * 0.075;
    float d = length(f * vec2(1.0 + 0.10 * sin(g.y * 0.7), 1.0));
    float r = sqrt(clamp(c[k], 0.0, 1.0)) * 0.66 + wobble;
    float dotInk = 1.0 - smoothstep(r - 0.075, r + 0.075, d);
    float paperWear = smoothstep(0.02, 0.22, vnoise(floor(g) * 0.31 + 31.0));
    outc[k] = dotInk * mix(0.72, 1.0, paperWear);
  }
  return outc;
}

// Slow bioluminescent film: acid-green capillaries and topographic membranes that
// crawl over the cover. It is deliberately translucent, so the artwork remains legible.
// Colour of the light particles: the cover palette cycling slowly, like the lights do.
vec3 lightTint(float k) {
  float f = 1.0 + mod(k + uTime * 0.08, 4.0);
  int i0 = int(floor(f));
  int i1 = (i0 >= 4) ? 1 : i0 + 1;
  return mix(uPal[i0], uPal[i1], fract(f));
}

vec3 biofilm(vec2 q) {
  vec2 p = q * vec2(1.0, 1.15);
  float n = fbm(p * 2.4 + vec2(uTime * 0.018, -uTime * 0.012));
  float warped = fbm(p * 4.2 + vec2(n * 2.2, -n * 1.7) + uTime * 0.025);
  float veins = 1.0 - smoothstep(0.018, 0.095, abs(warped - 0.48));
  float membrane = smoothstep(0.58, 0.88, n * 0.72 + warped * 0.42);
  float pulse = 0.55 + 0.45 * sin(uTime * 0.22 + n * 8.0 + uBass * 2.0);
  vec3 acid = mix(vec3(0.58, 0.96, 0.36), lightTint(0.0), uRibbonMatch);
  vec3 plasma = mix(vec3(0.34, 0.24, 0.88), lightTint(2.0), uRibbonMatch);
  return (acid * veins * pulse * 0.16 + plasma * membrane * 0.045) * uRibbon;
}

// Prismatic interference: warped, almost topographic rings that drift like thin-film colour.
// Kept in the midtones and at low amplitude so it feels embedded in the cover, not pasted on.
vec3 spectralIris(vec2 q) {
  vec2 p = q * vec2(1.0, 1.08);
  float n = fbm(p * 2.8 + vec2(uTime * 0.012, -uTime * 0.009));
  vec2 warp = vec2(fbm(p * 4.0 + 2.7), fbm(p * 4.0 - 5.1)) - 0.5;
  float r = length(p + warp * 0.11);
  float phase = r * 47.0 + n * 7.0 + uTime * 0.028;
  float rings = pow(0.5 + 0.5 * sin(phase), 13.0);
  float broken = smoothstep(0.22, 0.78, fbm(p * 5.2 + vec2(0.0, uTime * 0.016)));
  float sheen = rings * broken;
  vec3 prism = mix(uPal[3], uPal[4], 0.5 + 0.5 * sin(phase * 0.31 + 1.7));
  prism = mix(prism, lightTint(phase * 0.05), uRibbonMatch);
  return prism * sheen * 0.105 * uRibbon;
}

// Photoshop-"acid" brush coverage: big organic blobs broken up by bristle noise and grit, a hard
// ragged threshold, and punched-out holes. amt (0..1) is roughly how much of the area is covered;
// at amt = 1 the mask is solid (no holes), so settled lyrics stay clean.
float acidMaskS(vec2 p, float amt, float seed, float soft) {
  float lo = fbm(p * 2.2 + seed);
  float bristle = vnoise(p * vec2(34.0, 9.0) + seed * 3.1);
  float grit = hash12(floor(p * 140.0) + seed);
  float f = lo * 0.74 + bristle * 0.18 + grit * 0.10;
  float thr = 1.0 - amt;
  float m = smoothstep(thr, thr + soft, f);
  float holeT = 0.22 * (1.0 - smoothstep(0.6, 1.0, amt));
  float holes = smoothstep(holeT, holeT + 0.04, vnoise(p * 24.0 - seed * 5.0));
  holes = mix(1.0, holes, step(amt, 0.995));
  return m * holes;
}
float acidMask(vec2 p, float amt, float seed) { return acidMaskS(p, amt, seed, 0.025); }

// Replaces the old radial blobs with translucent smoke-ribbons / liquid caustics.
// They stretch, fold and split instead of reading as four obvious circles.
vec3 lightVeil(vec2 q) {
  vec3 acc = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    vec2 p = q * vec2(1.0 + fk * 0.16, 1.0);
    p += vec2(fbm(p * 2.0 + uTime * 0.025), fbm(p * 2.0 + 8.0 - uTime * 0.021)) * 0.22;
    float wave = sin(p.y * (7.0 + fk * 2.0) + p.x * 3.0 + uTime * (0.055 + fk * 0.012) + fk * 2.1);
    float ridge = exp(-abs(wave) * (5.0 + fk * 1.8));
    float cloud = fbm(p * 3.0 + fk * 13.0 + uTime * 0.018);
    float mask = ridge * smoothstep(0.28, 0.72, cloud);
    vec3 tint0 = (k == 0) ? uPal[1] : ((k == 1) ? uPal[3] : vec3(0.58, 0.96, 0.36));
    vec3 tint = mix(tint0, lightTint(fk * 1.3), uRibbonMatch);
    acc += tint * mask * (0.035 + 0.018 * uEnergy);
  }
  return acc * uRibbon;
}

vec3 trailBloom(vec2 uv) {
  vec3 core = texture(uTrail, uv).rgb;
  if (uBloom < 0.01) return core * uTrailGain;
  vec2 px = uTrailTexel;
  vec3 b1 = texture(uTrail, uv + vec2(px.x * 3.0, 0.0)).rgb
          + texture(uTrail, uv - vec2(px.x * 3.0, 0.0)).rgb
          + texture(uTrail, uv + vec2(0.0, px.y * 3.0)).rgb
          + texture(uTrail, uv - vec2(0.0, px.y * 3.0)).rgb;
  vec3 b2 = texture(uTrail, uv + px * 10.0).rgb
          + texture(uTrail, uv - px * 10.0).rgb
          + texture(uTrail, uv + px * vec2(10.0, -10.0)).rgb
          + texture(uTrail, uv + px * vec2(-10.0, 10.0)).rgb;
  return core * uTrailGain + b1 * 0.25 * uBloom * 0.6 + b2 * 0.25 * uBloom * 0.9;
}

// Halftone as a colour TRANSITION (not an overlay): coverage t grows dots that merge from one colour into
// the other. The dot grid rotates slowly and its pitch breathes with the bass, with a little wear.
float htCover(float t, vec2 fc, float ang) {
  float cell = max(uHalfCell * 1.15, 5.0) * (1.0 + 0.12 * sin(uTime * 0.31) + uBass * 0.18);
  float ca = cos(ang + uTime * 0.012);
  float sa = sin(ang + uTime * 0.012);
  vec2 g = (mat2(ca, -sa, sa, ca) * fc) / cell;
  float wear = 0.9 + 0.2 * vnoise(floor(g) * 0.7 + uTime * 0.05);
  float r = sqrt(clamp(t, 0.0, 1.0)) * 0.74 * wear;
  return 1.0 - smoothstep(r - 0.08, r + 0.08, length(fract(g) - 0.5));
}

// Slow coherent flow for the letters, in the family of the fluid light field. No tearing, no glitch.
vec2 lyricFlow(vec2 p) {
  vec2 s = p * vec2(uAsp, 1.0) * 3.2;
  return (vec2(fbm(s + vec2(uTime * 0.07, 0.0)), fbm(s + vec2(7.3, -uTime * 0.06))) - 0.5) * 0.028 * (1.0 + uBass * 0.8);
}

// Lyrics fuse with what is beneath them: overlay-style blend plus the cover's own colour.
vec3 fuseText(vec3 under, vec4 t) {
  if (t.a < 0.002) return under;
  vec3 txt = t.rgb / t.a;
  vec3 ov = mix(2.0 * under * txt, vec3(1.0) - 2.0 * (vec3(1.0) - under) * (vec3(1.0) - txt), step(vec3(0.5), under));
  vec3 fused = mix(txt, ov, 0.65 * uLyricBlend);
  fused = mix(fused, under * 1.35 + txt * 0.25, 0.25 * uLyricBlend);
  return mix(under, fused, t.a);
}

// One lyric line as a 3D, extruded, lit text layer. Legibility rules: a pixel appears only
// where the light trails are dense (trail luminance gates it) and dissolves back into the
// trails when the line leaves. Cost rules (the 2.0 optimisation): everything that depends only
// on the block position — the acid-warp probe, the fluid drift, the word timing, the ragged
// brush mask and the rim — is evaluated ONCE per pixel at uvT, not once per depth slice.
// The back slices are a cheap tinted silhouette; only the front slice (i == 0) pays for the
// full material stack (normal lighting, xerox/engraved/living-pigment blend, cover sampling).
// With the signature 64-layer preset every slice then composites for the price of one.
vec4 textLayer(sampler2D mk, float row, float outAmt, vec2 uvT, float glowGain, out float glow) {
  const int MAXK = 64;
  int K = int(clamp(uDepthLayers, 1.0, 64.0));
  vec2 e = uMaskTexel;
  // Sample budget: slices closer than ~0.75 px are sub-pixel and invisible, so cap the loop to what
  // the extrusion can actually resolve (at least 1). The slices stay evenly spaced across the full
  // extrusion, and the tint gradient keeps its 0..1 parameter, so the silhouette is unchanged —
  // e.g. 64 requested layers on a 10 px extrusion cost ~14 fetches instead of 64.
  float exPx = length(uExtDir * uExtrude * uRes);
  int N = int(clamp(ceil(exPx / 0.75), 1.0, float(K)));
  // ---- shared per-pixel state (computed once, reused by every slice) ----
  vec2 pa = uvT * vec2(uTextAsp, 1.0) * 7.0; // from the block position, so every depth slice warps together
  vec2 liq = vec2(vnoise(pa + uTime * 0.4), vnoise(pa + 17.0 - uTime * 0.35)) - 0.5;
  vec3 mP = texture(mk, uvT + liq * 0.022).rgb;
  float idxP = floor(mP.g / max(mP.r, 0.004) * 255.0 + 0.5);
  vec2 wtP = texelFetch(uTimes, ivec2(int(clamp(idxP, 0.0, 255.0)), int(row)), 0).rg;
  float revP = smoothstep(wtP.x - 0.10, wtP.x + 0.40 + 0.25 * max(wtP.y - wtP.x, 0.0), uLyric);
  float dis = clamp(max(1.0 - revP, outAmt), 0.0, 1.0);
  // Lyric fluid: the letters ride a slow, coherent flow shared by every depth slice (no tearing, no glitch)
  vec2 glyphDrift = lyricFlow(uvT) * (0.6 + dis) * uLyricFluid;
  vec2 pw0 = uvT + liq * 0.022 * dis * uAcid + glyphDrift;
  // per-character stagger inside a word (column cell of the glyph): shared by every slice
  float st = hash12(vec2(floor(pw0.x * uTextAsp * 46.0), idxP)) * 0.22;
  vec3 tcol0 = texture(uTrail, uReadingRect.xy + uvT*uReadingRect.zw).rgb;
  float tl0 = clamp(luma(tcol0), 0.0, 1.5);
  vec3 tintShared = tcol0 / (max(max(tcol0.r, tcol0.g), tcol0.b) + 0.02);
  float amtVis0 = clamp(revP * 1.25 + tl0 * 0.25 - outAmt * 1.3, 0.0, 1.0);
  float emShared = acidMask(pw0 * vec2(uTextAsp, 1.0) * 1.6, amtVis0, idxP * 1.7);
  float rimAcid = 0.0;
  if (amtVis0 < 0.97) {
    float emLo0 = acidMask(pw0 * vec2(uTextAsp, 1.0) * 1.6, max(amtVis0 - 0.09, 0.0), idxP * 1.7);
    rimAcid = clamp(emShared - emLo0, 0.0, 1.0);
  }
  float nzOld = vnoise(uvT * vec2(uTextAsp, 1.0) * 46.0 + vec2(uTime * 0.35, -uTime * 0.2));
  float emOld0 = smoothstep(0.0, 1.0, revP * 1.35 + tl0 * 0.9 - nzOld * 0.55 - outAmt * 2.3);
  float emBase = mix(emShared, max(emShared, emOld0), 0.4);
  float revBase = 0.22 + 0.78 * revP;
  vec3 pc = vec3(0.0);
  float alpha = 0.0;
  for (int i = MAXK - 1; i >= 0; i--) {
    if (i >= N) continue;
    float f = (N > 1) ? float(i) / float(N - 1) : 0.0;
    vec2 pu = uvT - uExtDir * (f * uExtrude);
    vec2 pw = pw0 - uExtDir * (f * uExtrude);
    vec3 m = texture(mk, pw).rgb;
    float cov = m.r;
    if (dis > 0.02) {
      float rb = (3.0 + 14.0 * dis);
      float bl = 0.25 * (texture(mk, pw + vec2(e.x * rb, 0.0)).r + texture(mk, pw - vec2(e.x * rb, 0.0)).r
                       + texture(mk, pw + vec2(0.0, e.y * rb)).r + texture(mk, pw - vec2(0.0, e.y * rb)).r);
      cov = mix(cov, bl, dis * 0.7);
    }
    if (cov < 0.004) continue;
    float idx = floor(m.g / max(m.r, 0.004) * 255.0 + 0.5);
    vec3 c;
    float a;
    if (i == 0) {
      vec2 wt = texelFetch(uTimes, ivec2(int(clamp(idx, 0.0, 255.0)), int(row)), 0).rg;
      float rev = smoothstep(wt.x - 0.10 + st, wt.x + 0.40 + st + 0.25 * max(wt.y - wt.x, 0.0), uLyric);
      vec3 tcol = texture(uTrail, uReadingRect.xy + pu*uReadingRect.zw).rgb;
      float tl = clamp(luma(tcol), 0.0, 1.5);
      vec3 tint = tcol / (max(max(tcol.r, tcol.g), tcol.b) + 0.02);
      // acid dissolve: letters appear / leave through a ragged brush mask with holes, not a smooth fade
      float amtVis = clamp(rev * 1.25 + tl * 0.25 - outAmt * 1.3, 0.0, 1.0);
      float em = acidMask(pw * vec2(uTextAsp, 1.0) * 1.6, amtVis, idx * 1.7);
      // acid-eaten edge: while a word forms or dissolves, the rim of the ragged mask glows like burning acid
      float rimI = rimAcid;
      if (amtVis < 0.97) {
        float emLo = acidMask(pw * vec2(uTextAsp, 1.0) * 1.6, max(amtVis - 0.09, 0.0), idx * 1.7);
        rimI = clamp(em - emLo, 0.0, 1.0);
      }
      // Let a little of the old smooth, noisy dissolve overlap the acid-brush one, so the two appearances merge.
      float emOld = smoothstep(0.0, 1.0, rev * 1.35 + tl * 0.9 - nzOld * 0.55 - outAmt * 2.3);
      em = mix(em, max(em, emOld), 0.4);
      a = cov * em * (0.22 + 0.78 * rev);
      if (a < 0.003) continue;
      // note: rimI replaces the shared rim in the front-face rim glow below
      // The lyric surface borrows colour and texture from the actual cover beneath it.
      // This is the visual seam where the artwork and the words begin to become one object.
      vec3 specimen = coverLayer(clamp(pu, vec2(0.001), vec2(0.999)), 0.0);
      vec3 pearl = mix(vec3(1.0, 0.95, 0.92), specimen, 0.34 + 0.5 * uLyricBlend);
      vec2 g = vec2(
        texture(mk, pu + vec2(e.x * 1.5, 0.0)).r - texture(mk, pu - vec2(e.x * 1.5, 0.0)).r,
        texture(mk, pu + vec2(0.0, e.y * 1.5)).r - texture(mk, pu - vec2(0.0, e.y * 1.5)).r);
      vec3 nrm = normalize(vec3(-g * 2.5, 1.0));
      vec3 L = normalize(vec3(0.5 * cos(uTime * 0.17 + uMid * 3.0), 0.55, 0.75));
      float diff = dot(nrm, L) * 0.5 + 0.5;
      float spec = pow(max(dot(reflect(-L, nrm), vec3(0.0, 0.0, 1.0)), 0.0), 22.0);

      // Three material states drift through the same glyph: xerox ink, engraved relief,
      // and mycelial / living pigment. They are deliberately blended, never hard presets.
      vec2 texP = pw * vec2(uTextAsp, 1.0);
      float grain = vnoise(floor(texP * 185.0) * 0.13 + idx * 2.7);
      vec2 cell = fract(texP * 175.0) - 0.5;
      float dotPrint = 1.0 - smoothstep(0.13, 0.24, length(cell));
      float printMode = 0.5 + 0.5 * sin(uTime * 0.047 + idx * 0.31 + uMid * 1.8);
      float carveMode = 0.5 + 0.5 * sin(uTime * 0.033 + idx * 0.17 + 2.1);
      float livingMode = clamp(1.0 - printMode * 0.55 - carveMode * 0.35, 0.0, 1.0);
      float edge = clamp(length(g) * 13.0, 0.0, 1.0);
      float veins = 1.0 - smoothstep(0.015, 0.075, abs(fbm(texP * 9.0 + vec2(uTime * 0.025, idx * 0.03)) - 0.48));
      float erosion = smoothstep(0.18, 0.82, grain + 0.18 * sin(uTime * 0.11 + idx));
      vec3 printInk = mix(specimen, vec3(0.12, 0.055, 0.17), 0.42 + 0.18 * dotPrint);
      vec3 carved = pearl * (0.48 + 0.55 * diff) * 1.35 + vec3(edge * 0.20) + tint * 0.12;
      vec3 living = mix(pearl, mix(uPal[1], uPal[3], veins), 0.32 + veins * 0.22);
      c = mix(printInk, carved, carveMode * 0.72);
      c = mix(c, living, livingMode * 0.62);
      c *= 0.78 + 0.22 * grain;
      c += tint * 0.24 * clamp(tl, 0.0, 1.0) + tcol * 0.20 + vec3(spec * 0.32);
      c = mix(c, specimen * 1.3 + 0.04, 0.28 * uLyricBlend);
      c += mix(vec3(0.58, 0.96, 0.36), uPal[3], 0.4) * rimI * 1.6;
      a *= 1.0 - 0.22 * uLyricBlend;
      // Xerographic flecks erode the silhouette only while the word is forming or dissolving.
      float fleck = smoothstep(0.72, 0.96, grain + dotPrint * 0.12);
      a *= 1.0 - fleck * printMode * (0.10 + 0.18 * (1.0 - rev));
      c = mix(c, printInk, printMode * erosion * 0.10);
    } else {
      // Back slices: cheap tinted silhouette reusing the shared mask state (no fbm, no cover sample, no acid mask).
      a = cov * emBase * revBase;
      if (a < 0.003) continue;
      float dd = 1.0 - f;
      vec3 softC = mix(uPal[1] * 0.30, uPal[2] * 0.55, dd) * (0.35 + 0.65 * dd) + tintShared * 0.22 * dd + vec3(0.35) * rimAcid;
      // moji.dance-like extrusion: flat colour bands taken from the cover palette, thin cel outlines between them
      float fb = f * 4.0;
      vec3 bandC = uPal[3 - int(min(floor(fb), 2.0))];
      bandC = mix(vec3(luma(bandC)), bandC, 1.5) * (1.12 - 0.4 * f);
      bandC *= 0.55 + 0.45 * smoothstep(0.0, 0.16, fract(fb));
      c = mix(softC, bandC + vec3(0.35) * rimAcid, uBandMix);
    }
    pc = c * a + pc * (1.0 - a);
    alpha = a + alpha * (1.0 - a);
  }
  vec2 r1 = e * 5.0;
  vec2 r2 = e * 14.0;
  float g1 = texture(mk, uvT + vec2(r1.x, 0.0)).r + texture(mk, uvT - vec2(r1.x, 0.0)).r
           + texture(mk, uvT + vec2(0.0, r1.y)).r + texture(mk, uvT - vec2(0.0, r1.y)).r;
  float g2 = texture(mk, uvT + vec2(r2.x, 0.0)).r + texture(mk, uvT - vec2(r2.x, 0.0)).r
           + texture(mk, uvT + vec2(0.0, r2.y)).r + texture(mk, uvT - vec2(0.0, r2.y)).r;
  glow = (g1 * 0.14 + g2 * 0.10) * glowGain * (1.0 - clamp(outAmt, 0.0, 1.0));
  return vec4(pc, alpha);
}

// moji.dance-like sparks: short capsule shards fly off the letters when their word is sung, and off the leaving
// line. One candidate shard per grid cell; most pixels return before touching a texture, so it is cheap.
vec4 shardLayer(sampler2D mk, float row, float outAmt, vec2 uvT) {
  const float N = 14.0;
  vec2 pa = uvT * vec2(uTextAsp, 1.0);
  vec2 cid = floor(pa * N);
  if (hash12(cid + 3.1) > 0.35 * clamp(uShard, 0.0, 2.0)) return vec4(0.0);
  float h2 = hash12(cid + 7.7);
  float h3 = hash12(cid + 13.3);
  float h4 = hash12(cid + 19.9);
  float ang = h2 * 6.2831853;
  vec2 dir = vec2(cos(ang), sin(ang));
  vec2 bc = (cid + 0.35 + 0.3 * vec2(h3, h4)) / N;
  vec3 m = texture(mk, bc / vec2(uTextAsp, 1.0)).rgb;
  if (m.r < 0.5) return vec4(0.0);
  float idx = floor(m.g / max(m.r, 0.004) * 255.0 + 0.5);
  vec2 wt = texelFetch(uTimes, ivec2(int(clamp(idx, 0.0, 255.0)), int(row)), 0).rg;
  float t = (row < 0.5) ? (uLyric - wt.x + 0.10) / 0.85 : outAmt;
  if (t <= 0.0 || t >= 1.0) return vec4(0.0);
  float eo = 1.0 - (1.0 - t) * (1.0 - t);
  float len = (0.016 + 0.012 * h3) * (1.0 - 0.5 * t);
  vec2 rel = pa - (bc + dir * (0.006 + 0.022 * eo));
  float proj = clamp(dot(rel, dir), -len * 0.5, len * 0.5);
  float d = length(rel - dir * proj);
  float r = 0.0045 * pow(1.0 - t, 0.7) + 0.0008;
  float a = 1.0 - smoothstep(r * 0.65, r, d);
  if (a < 0.01) return vec4(0.0);
  vec3 col = uPal[1 + int(min(h2 * 3.0, 2.99))];
  col = mix(vec3(luma(col)), col, 1.5) * 1.1 * (0.65 + 0.35 * (1.0 - smoothstep(r * 0.3, r, d)));
  return vec4(col * a, a);
}

float grainN(vec2 p, float f) {
  return hash12(p + f * 17.13) + hash12(p * 1.37 + f * 5.71) + hash12(p * 0.73 - f * 9.31);
}

void main() {
  vec2 uv = vUv;
  vec2 fc = gl_FragCoord.xy;
  vec2 q = (uv - 0.5) * vec2(uAsp, 1.0);

  // ---------------------------------------------------------------- backdrop
  vec3 col = vec3(0.0);
  if (uTransparent < 0.5) {
    vec2 wv = (vec2(fbm(q * 1.6 + vec2(uTime * 0.05, 0.0)), fbm(q * 1.6 + vec2(3.1, uTime * 0.045))) - 0.5)
      * 0.06 * uWarp * (1.0 + uBass * 0.6);

    vec2 uvF = (uv - 0.5) / (1.16 + 0.05 * (uZoom + uZoomBoost)) + 0.5 + uCam * 0.012 + wv * 0.4;
    vec3 farLayer = coverLayer(uvF, 3.0);
    float depth = luma(farLayer);
    vec2 uvM = (uv - 0.5) / (1.0 + 0.035 * (uZoom + uZoomBoost) + 0.015 * uBeat) + 0.5 + uCam * 0.022 * (0.6 + depth) + wv;
    vec3 mid = coverLayer(uvM, 0.0);
    col = mix(mid, farLayer * 1.1, 0.18);

    if (uGhost > 0.01) {
      vec2 g = vec2(1.0 - uv.x, uv.y);
      vec2 ug = (g - 0.5) / (1.28 + 0.1 * sin(uTime * 0.07)) + 0.5
        + vec2(sin(uTime * 0.041), cos(uTime * 0.037)) * 0.04 + wv * 1.6 - uCam * 0.03;
      vec3 gh = hueShift(coverLayer(ug, 1.5), 0.5 * sin(uTime * 0.03) + uHue);
      col = 1.0 - (1.0 - col) * (1.0 - gh * 0.65 * uGhost);
    }
    col = hueShift(col, uHue * 0.6);
    // A slow, almost biological acid bloom; strongest in the midtones, never a flat wash.
    // Both layers scale with uRibbon, so with ribbons at zero their fbm stacks are skipped entirely.
    if (uRibbon > 0.002) {
      float lumCol = luma(col);
      float bioGate = smoothstep(0.08, 0.72, lumCol) * (1.0 - smoothstep(0.88, 1.0, lumCol));
      if (uRibbon > 0.004) col += biofilm(q) * bioGate;
      // Thin-film diffraction adds delicate spectral contouring to the living surface.
      if (uRibbon > 0.004) col += spectralIris(q) * bioGate;
    }

    // metaballs: a direct clash of two superimposed versions of the cover
    if (uMeta > 0.01 && uBallCount > 0) {
      float fld = 0.0;
      for (int i = 0; i < 12; i++) {
        if (i >= uBallCount) break;
        vec2 d = q - uBalls[i].xy;
        fld += (uBalls[i].z * uBalls[i].z) / (dot(d, d) + 0.0004);
      }
      float inside = smoothstep(0.92, 1.08, fld);
      float rim = smoothstep(0.6, 1.0, fld) * (1.0 - smoothstep(1.0, 1.5, fld));
      vec2 ua = uv - 0.5;
      float cr = cos(0.5);
      float sr = sin(0.5);
      ua = mat2(cr, -sr, sr, cr) * ua;
      ua = ua / 1.55 + 0.5 + wv * 2.5 + uCam * 0.03;
      vec3 alt = coverLayer(ua, 0.0);
      alt = hueShift(alt, 2.2 + uHue);
      alt = mix(alt, 1.0 - alt, 0.3);
      alt = mix(vec3(luma(alt)), alt, 1.35) * 1.05;
      col = mix(col, alt, inside * uMeta);
      col += rim * mix(uPal[3], uPal[4], 0.5) * 0.55 * uMeta * (0.7 + uBeat * 0.6);
    }

    // Halftone is a colour transition: a slow field decides where the picture melts into a hue-rotated
    // version of itself, and the melt happens through growing dots (never a uniform overlay).
    if (uHalf > 0.01) {
      float tf = smoothstep(0.35, 0.75, fbm(q * 1.15 + vec2(uTime * 0.02, 4.0)));
      vec3 alt2 = hueShift(col, 2.1 + sin(uTime * 0.05));
      col = mix(col, alt2, htCover(tf, fc, 0.5) * clamp(uHalf, 0.0, 1.0) * 0.85);
    }

    col *= uBright;
  }

  // ---------------------------------------------------------------- lyric text (3D, from the trails)
  vec2 readingUv=(uv-uReadingRect.xy)/uReadingRect.zw;
  float inReading=step(0.,readingUv.x)*step(readingUv.x,1.)*step(0.,readingUv.y)*step(readingUv.y,1.);
  float pz = 1.0 + dot(readingUv - 0.5, uTilt);
  vec2 uvT = (readingUv - uPivot) / (pz * uTextScale) + uPivot - uTextOff;
  float g0 = 0.0;
  float g1 = 0.0;
  vec4 t0 = vec4(0.0);
  vec4 t1 = vec4(0.0);
  vec2 uvT1 = uvT;
  if (uMask1On > 0.5) {
    // the leaving line drifts upward and swells as it dissolves, so it never sits under the next line
    float o1 = clamp(uOut1, 0.0, 1.0);
    uvT1 = (uvT - 0.5) / (1.0 + 0.22 * o1) + 0.5 - vec2(0.0, 0.075 * o1);
    t1 = textLayer(uMask1, 1.0, uOut1, uvT1, uGlow1, g1);
  }
  if (uMask0On > 0.5) t0 = textLayer(uMask0, 0.0, uOut0, uvT, uGlow0, g0);
  vec4 sh = vec4(0.0);
  if (uShard > 0.01) {
    if (uMask0On > 0.5) sh = shardLayer(uMask0, 0.0, uOut0, uvT);
    if (uMask1On > 0.5 && sh.a < 0.5) {
      vec4 s1 = shardLayer(uMask1, 1.0, uOut1, uvT1);
      if (s1.a > sh.a) sh = s1;
    }
  }
  t0*=inReading; t1*=inReading; sh*=inReading;
  float glow = clamp(g0 + g1, 0.0, 1.2)*inReading;

  // ---------------------------------------------------------------- lights (the trails)
  vec3 tr = trailBloom(uv);
  tr = vec3(1.0) - exp(-tr * 1.25);

  vec3 glowCol = glow * mix(uPal[2], uPal[3], 0.5) * 0.45;
  vec3 outRgb;
  float outA;
  if (uTransparent > 0.5) {
    // Cover off: every effect survives, drawn as light on transparency (living film, prismatic rings,
    // metaball glow, acid-brush strokes, worn halftone, grain), so the look never depends on the backdrop.
    vec3 lights = tr + glowCol;
    vec3 pearlT = mix(uPal[4], vec3(1.0), 0.6);
    if (uRibbon > 0.002) {
      lights += lightVeil(q) * uBlob * 0.12;
      if (uRibbon > 0.004) lights += (biofilm(q) * 2.2 + spectralIris(q) * 1.6) * clamp(uAcid, 0.0, 1.5);
    }
    if (uMeta > 0.01 && uBallCount > 0) {
      float fld = 0.0;
      for (int i = 0; i < 12; i++) {
        if (i >= uBallCount) break;
        vec2 d = q - uBalls[i].xy;
        fld += (uBalls[i].z * uBalls[i].z) / (dot(d, d) + 0.0004);
      }
      float inside = smoothstep(0.92, 1.08, fld);
      float rim = smoothstep(0.6, 1.0, fld) * (1.0 - smoothstep(1.0, 1.5, fld));
      lights += uMeta * (mix(uPal[2], uPal[3], 0.5) * inside * 0.22 + pearlT * rim * 0.7);
    }
    if (uHalf > 0.01) {
      vec3 htL = halftoneCol(clamp(lights, 0.0, 1.0), fc);
      float amtL = uHalf * smoothstep(0.30, 0.65, fbm(q * 2.2 + vec2(uTime * 0.03, 2.0)));
      lights = mix(lights, htL * max(max(lights.r, lights.g), lights.b) * 1.1, amtL * 0.8);
    }
    lights *= 1.0 + (grainN(fc, floor(uTime * 24.0)) / 3.0 - 0.5) * uGrain * 0.6;
    if(uHostLight>0.5){
      // Premultiplied dark pigment on a bright transparent host. Coverage comes
      // from the glyph mask, not RGB brightness: dark ink must remain opaque.
      float bgAlpha=clamp(max(max(lights.r,lights.g),lights.b),0.,1.);
      vec3 ink1=mix(uHostInk*.65,uHostInk,clamp(luma(t1.rgb)/max(t1.a,.001),0.,1.))*t1.a;
      vec3 ink0=mix(uHostInk*.65,uHostInk,clamp(luma(t0.rgb)/max(t0.a,.001),0.,1.))*t0.a;
      vec3 inks=mix(uHostInk*.65,uHostInk,clamp(luma(sh.rgb)/max(sh.a,.001),0.,1.))*sh.a;
      vec3 result=ink1+clamp(lights,0.,1.)*(1.-t1.a);
      result=ink0+result*(1.-t0.a);
      result=inks+result*(1.-sh.a);
      outA=1.-(1.-bgAlpha)*(1.-t1.a)*(1.-t0.a)*(1.-sh.a);
      outRgb=result;
    }else{
    lights = t1.rgb + lights * (1.0 - t1.a);
    lights = t0.rgb + lights * (1.0 - t0.a);
    lights = sh.rgb + lights * (1.0 - sh.a);
    lights = clamp(lights, 0.0, 1.0);
    outA = max(max(lights.r, lights.g), lights.b);
    outRgb = lights;
    }
  } else {
    col *= 1.0 - glow * 0.5 * (1.0 - 0.8 * uLyricBlend);
    col += glowCol;
    if (uRibbon > 0.002) {
      vec3 veil = lightVeil(q) * uBlob * 0.30 * (1.0 - clamp(glow * 2.0, 0.0, 0.8)) * (1.0 - clamp(luma(col), 0.0, 0.9));
      col += veil;
    }
    // lights add (screen)
    col = vec3(1.0) - (vec3(1.0) - col) * (vec3(1.0) - tr);
    col = fuseText(col, t1);
    col = fuseText(col, t0);
    col = sh.rgb + col * (1.0 - sh.a);

    float vg = 1.0 - smoothstep(0.35, 1.15, length((uv - 0.5) * vec2(uAsp * 0.9, 1.0)));
    col *= mix(0.72, 1.0, vg);
    col = max(col, mix(uPal[0], uPal[1], 0.5) * 0.55 * 0.22);

    // film grain (fine + coarse + a little chroma grain), animated at 24 fps
    float gf = floor(uTime * 24.0);
    float n1 = grainN(fc, gf) / 3.0 - 0.5;
    float n2 = grainN(floor(fc * 0.5), gf + 3.0) / 3.0 - 0.5;
    float amp = uGrain * (0.20 + 0.22 * (1.0 - luma(col)));
    col += (n1 * 0.75 + n2 * 0.5) * amp;
    col += (vec3(hash12(fc * 1.1 + gf * 2.0), hash12(fc * 1.2 + gf * 3.0 + 5.0), hash12(fc * 1.3 + gf * 4.0 + 9.0)) - 0.5)
      * 0.05 * uGrain;
    outRgb = clamp(col, 0.0, 1.0);
    outA = 1.0;
  }
  outColor = vec4(outRgb, outA);
}
`;

/** Every uniform a program declares, read from its source so JS and GLSL cannot drift apart. */
export function uniformNames(src) {
  const re = /uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?\w+\s+(\w+)\s*(?:\[\s*\d+\s*\])?\s*;/g;
  const out = [];
  let m;
  while ((m = re.exec(src))) out.push(m[1]);
  return out;
}

export const UNIFORMS = {
  advect: uniformNames(FRAG_ADVECT),
  point: uniformNames(VERT_POINT + FRAG_POINT),
  composite: uniformNames(FRAG_COMPOSITE),
};
