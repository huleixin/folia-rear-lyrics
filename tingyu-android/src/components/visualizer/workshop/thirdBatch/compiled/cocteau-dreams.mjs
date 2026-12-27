// SPDX-License-Identifier: MIT
// https://github.com/kisu-nitai/folium-cocteau-dreams @ 603dbe300c33ead63b5609f5ae4df638a17ad713
// Isolated static factory; retain original source and license in third_party/workshop-third-batch.
export function createStage(){
var ReviewedStage = (function(exports) {

Object.defineProperties(exports, { __esModule: { value: true }, [Symbol.toStringTag]: { value: 'Module' } });
//#region src/components/visualizer/workshop/thirdBatch/readingSurface.mjs
	function readingBounds(ctx, width, height) {
		const w = Math.max(1, width), h = Math.max(1, height), r = ctx.getSurface?.().safeArea;
		const left = Math.max(0, Math.min(w - 1, Number(r?.left) || 0));
		const top = Math.max(0, Math.min(h - 1, Number(r?.top) || 0));
		return {
			left,
			top,
			width: Math.max(1, Math.min(w - left, Number(r?.width) || w)),
			height: Math.max(1, Math.min(h - top, Number(r?.height) || h))
		};
	}
	function placeReadingLayer(node, bounds) {
		node.dataset.workshopReading = "true";
		Object.assign(node.style, {
			inset: "auto",
			left: bounds.left + "px",
			top: bounds.top + "px",
			width: bounds.width + "px",
			height: bounds.height + "px",
			boxSizing: "border-box"
		});
	}

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cocteau-dreams/lib/util.mjs
	const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
	const lerp = (a, b, t) => a + (b - a) * t;
	const smoothstep = (a, b, x) => {
		const t = clamp((x - a) / (b - a || 1e-9), 0, 1);
		return t * t * (3 - 2 * t);
	};
	/** Frame-rate independent exponential approach of `cur` to `target` (rate in 1/s). */
	const damp = (cur, target, rate, dt) => lerp(cur, target, 1 - Math.exp(-rate * dt));
	function hashString(s) {
		let h = 2166136261;
		for (const ch of String(s ?? "")) {
			h ^= ch.codePointAt(0);
			h = Math.imul(h, 16777619) >>> 0;
		}
		return h >>> 0;
	}
	/** Deterministic PRNG: the same seed (the song id) gives the same lights everywhere. */
	function mulberry32(seed) {
		let a = seed >>> 0;
		return () => {
			a = a + 1831565813 >>> 0;
			let t = a;
			t = Math.imul(t ^ t >>> 15, t | 1);
			t ^= t + Math.imul(t ^ t >>> 7, t | 61);
			return ((t ^ t >>> 14) >>> 0) / 4294967296;
		};
	}

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cocteau-dreams/lib/shaders.mjs
	const VERT_FULL = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;
	const FRAG_ADVECT = `#version 300 es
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
	const VERT_POINT = `#version 300 es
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
	const FRAG_POINT = `#version 300 es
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
	const FRAG_COMPOSITE = `#version 300 es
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
	function uniformNames(src) {
		const re = /uniform\s+(?:highp\s+|mediump\s+|lowp\s+)?\w+\s+(\w+)\s*(?:\[\s*\d+\s*\])?\s*;/g;
		const out = [];
		let m;
		while (m = re.exec(src)) out.push(m[1]);
		return out;
	}
	const UNIFORMS = {
		advect: uniformNames(FRAG_ADVECT),
		point: uniformNames(VERT_POINT + FRAG_POINT),
		composite: uniformNames(FRAG_COMPOSITE)
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cocteau-dreams/lib/sim.mjs
	const STRIDE = 7;
	var ParticleSystem = class {
		constructor(seed = 1) {
			this.rng = mulberry32(seed);
			this.seed = seed;
			this.n = 0;
			this.glyphCount = 0;
			this.palette = null;
			const r = this.rng;
			this.phase = [
				r() * 6.28,
				r() * 6.28,
				r() * 6.28
			];
			this._f = [0, 0];
			this.alloc(0);
		}
		alloc(n) {
			n = Math.max(0, Math.floor(n));
			const f = () => new Float32Array(n);
			this.x = f();
			this.y = f();
			this.vx = f();
			this.vy = f();
			this.z = f();
			this.size = f();
			this.age = f();
			this.life = f();
			this.ci = f();
			this.tx = f();
			this.ty = f();
			this.tws = f();
			this.twe = f();
			this.mode = new Uint8Array(n);
			this.kind = new Uint8Array(n);
			this.n = n;
			this.glyphCount = 0;
			const lights = Math.min(n, n > 0 ? Math.min(64, Math.floor(n * .012) + 4) : 0);
			this.lightCount = lights;
			for (let i = 0; i < n; i++) {
				this.kind[i] = i >= n - lights ? 1 : 0;
				this.spawn(i, true);
			}
			const dust = n - lights;
			this.perm = new Uint32Array(dust);
			for (let i = 0; i < dust; i++) this.perm[i] = i;
			for (let i = dust - 1; i > 0; i--) {
				const j = Math.floor(this.rng() * (i + 1));
				const t = this.perm[i];
				this.perm[i] = this.perm[j];
				this.perm[j] = t;
			}
		}
		spawn(i, initial) {
			const r = this.rng;
			const light = this.kind[i] === 1;
			this.x[i] = r();
			this.y[i] = r();
			this.vx[i] = 0;
			this.vy[i] = 0;
			this.z[i] = r();
			this.ci[i] = r() * 5;
			this.life[i] = light ? 18 + r() * 22 : 4 + r() * 10;
			this.age[i] = initial ? r() * this.life[i] : 0;
			this.size[i] = light ? 20 + r() * 34 : 1.4 + r() * 3;
			this.mode[i] = 0;
		}
		/** Divergence-free flow (curl of a sum of sines): lights swirl without ever clumping. */
		field(x, y, t) {
			const p = this.phase;
			const a = Math.cos(2.1 * x + 1.3 * y + .31 * t + p[0]);
			const b = Math.cos(3.7 * x - 2.9 * y + .23 * t + p[1]);
			const c = Math.cos(6.3 * x + 5.1 * y - .37 * t + p[2]);
			this._f[0] = .02 * (1.3 * a) + .011 * (-2.9 * b) + .0056 * (5.1 * c);
			this._f[1] = -(.02 * (2.1 * a) + .011 * (3.7 * b) + .0056 * (6.3 * c));
			return this._f;
		}
		/**
		* Gives the next lyric line's glyph pixels to particles.
		* @param targets { x, y, w: word index, count } or null
		* @param wordTimes Float32Array [start0, end0, start1, end1, ...] (lyric seconds)
		*/
		setTargets(targets, wordTimes, glyphBudget) {
			const dust = this.perm.length;
			const want = targets ? Math.min(targets.count, dust, Math.max(0, Math.floor(glyphBudget))) : 0;
			for (let k = want; k < this.glyphCount; k++) {
				const i = this.perm[k];
				if (this.mode[i] === 1) {
					this.mode[i] = 0;
					this.vx[i] += (this.rng() - .5) * .35 + (this.x[i] - .5) * .25;
					this.vy[i] += (this.rng() - .5) * .35 + (this.y[i] - .5) * .25;
				}
			}
			for (let k = 0; k < want; k++) {
				const i = this.perm[k];
				this.mode[i] = 1;
				this.tx[i] = targets.x[k];
				this.ty[i] = targets.y[k];
				const w = targets.w[k];
				this.tws[i] = wordTimes[w * 2];
				this.twe[i] = wordTimes[w * 2 + 1];
				this.size[i] = 2.2 + this.rng() * .5;
			}
			this.glyphCount = want;
		}
		releaseAll() {
			this.setTargets(null, null, 0);
		}
		/**
		* @param p { aspect, flow, lead, lyric, textScale, textOffX, textOffY }
		* @param env audio envelope: { bass, energy, beat, vocal, treble }
		*/
		step(dt, t, env, p) {
			if (dt <= 0 || this.n === 0) return;
			const { x, y, vx, vy, mode, kind, age, life } = this;
			const speed = p.flow * (.55 + env.energy * 1.1 + env.bass * .8);
			const kFree = 1 - Math.exp(-dt * 1.8);
			const settle = 1 - Math.exp(-dt * 12);
			const damping = Math.exp(-dt * 4.2);
			const sc = p.textScale;
			const pvx = p.pivotX ?? .5;
			const pvy = p.pivotY ?? .5;
			const offX = p.textOffX;
			const offY = p.textOffY;
			const lead = p.lead;
			const lyric = p.lyric;
			const vocalAmp = 6e-4 + .0016 * env.vocal;
			const ph0 = this.phase[0];
			const ph1 = this.phase[1];
			const ph2 = this.phase[2];
			const tt = .31 * t;
			const tt2 = .23 * t;
			const tt3 = .37 * t;
			const n = this.n;
			for (let i = 0; i < n; i++) {
				age[i] += dt;
				const xi = x[i];
				const yi = y[i];
				if (mode[i] === 1) {
					const ws = this.tws[i];
					const we = this.twe[i];
					const gx = pvx + (this.tx[i] - pvx) * sc + offX;
					const gy = pvy + (this.ty[i] - pvy) * sc + offY;
					const start = ws - lead;
					if (lyric < start) {
						const a = Math.cos(2.1 * xi + 1.3 * yi + tt + ph0);
						const b = Math.cos(3.7 * xi - 2.9 * yi + tt2 + ph1);
						const c = Math.cos(6.3 * xi + 5.1 * yi - tt3 + ph2);
						const fx = .026 * a - .0319 * b + .02856 * c;
						const fy = -(.042 * a + .0407 * b + .0336 * c);
						vx[i] += (fx * speed - vx[i]) * kFree;
						vy[i] += (fy * speed - vy[i]) * kFree;
					} else if (lyric < ws + .3 + (we - ws) * .4) {
						const prog = clamp((lyric - start) / (lead + .3), 0, 1);
						const dx = gx - xi;
						const dy = gy - yi;
						const k = 5 + 24 * prog * prog;
						const swirl = (1 - prog) * 2.6;
						vx[i] = (vx[i] + (dx * k - dy * swirl) * dt) * damping;
						vy[i] = (vy[i] + (dy * k + dx * swirl) * dt) * damping;
					} else {
						const j = Math.sin(i * 12.9898 + t * 3.1) * vocalAmp;
						const j2 = Math.cos(i * 78.233 + t * 2.7) * vocalAmp;
						x[i] = xi + (gx + j - xi) * settle;
						y[i] = yi + (gy + j2 - yi) * settle;
						vx[i] *= .5;
						vy[i] *= .5;
						continue;
					}
					x[i] = xi + vx[i] * dt;
					y[i] = yi + vy[i] * dt;
					continue;
				}
				const a = Math.cos(2.1 * xi + 1.3 * yi + tt + ph0);
				const b = Math.cos(3.7 * xi - 2.9 * yi + tt2 + ph1);
				const c = Math.cos(6.3 * xi + 5.1 * yi - tt3 + ph2);
				const fx = .026 * a - .0319 * b + .02856 * c;
				const fy = -(.042 * a + .0407 * b + .0336 * c);
				const sp = kind[i] === 1 ? speed * .55 : speed;
				vx[i] += (fx * sp - vx[i]) * kFree;
				vy[i] += (fy * sp - vy[i]) * kFree;
				const nx = xi + vx[i] * dt;
				const ny = yi + vy[i] * dt;
				x[i] = nx;
				y[i] = ny;
				if (age[i] > life[i] || nx < -.15 || nx > 1.15 || ny < -.15 || ny > 1.15) {
					this.spawn(i, false);
					if (this.rng() < .5) {
						if (this.rng() < .5) x[i] = this.rng() < .5 ? -.05 : 1.05;
						else y[i] = this.rng() < .5 ? -.05 : 1.05;
					}
				}
			}
		}
		/**
		* Fills `out` (Float32Array, STRIDE floats per particle) and returns the particle count.
		* @param pal palette.colors (array of [r,g,b])
		* @param o { dt, cam:[x,y], hueShift, lightGain, lightSize, decayHalfLife, env }
		*/
		write(out, pal, o) {
			const n = Math.min(this.n, Math.floor(out.length / 7));
			const K = pal.length;
			const env = o.env;
			const dustCount = Math.max(1, this.n - this.lightCount);
			const dustRate = 9 * clamp(Math.pow(4e3 / dustCount, .6), .15, 2) * o.lightGain;
			const lightRate = 1.4 * o.lightGain;
			const settledRate = .4 * Math.LN2 / Math.max(.05, o.decayHalfLife) * o.lightGain;
			const movingGlyphRate = 14 * o.lightGain;
			const pulse = 1 + env.beat * .8;
			const dt = o.dt;
			const sc = o.lightSize;
			const camX = o.cam[0] * .04;
			const camY = o.cam[1] * .04;
			const hueShift = o.hueShift;
			const bassSize = 1 + env.bass * .45;
			const trebleAmp = env.treble * .5;
			const { x, y, z, size, mode, kind, age, life, ci, tx, ty } = this;
			const flat = this._flatPal && this._flatPal.length === K * 3 ? this._flatPal : this._flatPal = new Float32Array(K * 3);
			for (let j = 0; j < K; j++) {
				const c = pal[j];
				flat[j * 3] = c[0];
				flat[j * 3 + 1] = c[1];
				flat[j * 3 + 2] = c[2];
			}
			const settledSpan = movingGlyphRate - settledRate;
			for (let i = 0; i < n; i++) {
				const base = i * 7;
				const zi = z[i];
				const dz = zi - .5;
				const isLight = kind[i] === 1;
				let rate;
				let sz = size[i] * (.7 + zi * .7) * sc;
				if (mode[i] === 1) {
					const dx = tx[i] - x[i];
					const dy = ty[i] - y[i];
					const d2 = dx * dx + dy * dy;
					const s = d2 >= 4e-4 ? 0 : 1 - Math.sqrt(d2) / .02;
					rate = s > .5 ? movingGlyphRate - settledSpan * s : movingGlyphRate;
					sz *= .8;
				} else {
					const e = clamp(age[i] / life[i], 0, 1);
					const env01 = Math.sqrt(Math.sin(Math.PI * e) + 1e-4) * (1 - .2 * e);
					rate = (isLight ? lightRate : dustRate) * env01;
					sz *= isLight ? bassSize : 1 + trebleAmp * Math.sin(i * 1.7);
				}
				let f = (ci[i] + hueShift) % K;
				if (f < 0) f += K;
				const i0 = Math.floor(f);
				const i1 = i0 + 1 === K ? 0 : i0 + 1;
				const fr = f - i0;
				const b0 = i0 * 3;
				const b1 = i1 * 3;
				out[base] = x[i] + camX * dz;
				out[base + 1] = y[i] + camY * dz;
				out[base + 2] = sz;
				out[base + 3] = flat[b0] + (flat[b1] - flat[b0]) * fr;
				out[base + 4] = flat[b0 + 1] + (flat[b1 + 1] - flat[b0 + 1]) * fr;
				out[base + 5] = flat[b0 + 2] + (flat[b1 + 2] - flat[b0 + 2]) * fr;
				out[base + 6] = rate * dt * pulse;
			}
			return n;
		}
	};
	/** Sound-driven position of the lyric block: smoothed offset, scale and tilt (all small). */
	var TextMotion = class {
		constructor() {
			this.offX = 0;
			this.offY = 0;
			this.scale = 1;
			this.tiltX = 0;
			this.tiltY = 0;
		}
		update(dt, t, env, cam, amount) {
			const a = amount;
			const tx = (Math.sin(t * .35) * .004 + (env.vocal - .25) * .016 + (env.mid - .25) * .006) * a;
			const ty = (Math.cos(t * .29) * .003 - env.bass * .014 + env.lowMid * .004) * a;
			const ts = 1 + (env.bass * .022 + env.beat * .014) * a;
			const gx = (Math.sin(t * .21) * .05 + cam[0] * .05) * a * (.6 + env.energy);
			const gy = (Math.cos(t * .17) * .04 + cam[1] * .04) * a * (.6 + env.energy);
			this.offX = damp(this.offX, tx, 5, dt);
			this.offY = damp(this.offY, ty, 5, dt);
			this.scale = damp(this.scale, ts, 7, dt);
			this.tiltX = damp(this.tiltX, gx, 3, dt);
			this.tiltY = damp(this.tiltY, gy, 3, dt);
			return this;
		}
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cocteau-dreams/lib/gl.mjs
	var ShaderError = class extends Error {};
	function compile(gl, type, src, label) {
		const s = gl.createShader(type);
		gl.shaderSource(s, src);
		gl.compileShader(s);
		if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
			const log = gl.getShaderInfoLog(s) || "(no log)";
			gl.deleteShader(s);
			throw new ShaderError(`${label}: ${log}`);
		}
		return s;
	}
	function program(gl, vsSrc, fsSrc, label, attribs) {
		const vs = compile(gl, gl.VERTEX_SHADER, vsSrc, `${label}.vert`);
		const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc, `${label}.frag`);
		const p = gl.createProgram();
		gl.attachShader(p, vs);
		gl.attachShader(p, fs);
		if (attribs) attribs.forEach((name, i) => gl.bindAttribLocation(p, i, name));
		gl.linkProgram(p);
		if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
			const log = gl.getProgramInfoLog(p) || "(no log)";
			gl.deleteProgram(p);
			throw new ShaderError(`${label}: link failed: ${log}`);
		}
		gl.deleteShader(vs);
		gl.deleteShader(fs);
		return p;
	}
	var CocteauRenderer = class {
		/**
		* @param canvas HTMLCanvasElement
		* @param opts { maxParticles }
		*/
		constructor(canvas, opts = {}) {
			this.canvas = canvas;
			this._statBuf = null;
			const gl = canvas.getContext("webgl2", {
				alpha: true,
				premultipliedAlpha: true,
				antialias: false,
				depth: false,
				stencil: false,
				powerPreference: "high-performance",
				preserveDrawingBuffer: false
			});
			if (!gl) throw new Error("webgl2-unavailable");
			this.gl = gl;
			this.lost = false;
			this.unknownUniforms = /* @__PURE__ */ new Set();
			this.extF = gl.getExtension("EXT_color_buffer_float");
			this.extHF = gl.getExtension("EXT_color_buffer_half_float");
			this.extAniso = gl.getExtension("EXT_texture_filter_anisotropic");
			this.extLose = gl.getExtension("WEBGL_lose_context");
			const dbg = gl.getExtension("WEBGL_debug_renderer_info");
			this.gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : "unknown";
			const pr = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);
			this.maxPoint = Math.max(8, Math.min(256, pr && pr[1] ? pr[1] : 64));
			this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
			this.progAdvect = program(gl, VERT_FULL, FRAG_ADVECT, "advect");
			this.progPoint = program(gl, VERT_POINT, FRAG_POINT, "points", [
				"aPos",
				"aSize",
				"aCol"
			]);
			this.progComp = program(gl, VERT_FULL, FRAG_COMPOSITE, "composite");
			this.locs = {
				advect: this._locs(this.progAdvect, UNIFORMS.advect),
				point: this._locs(this.progPoint, UNIFORMS.point),
				composite: this._locs(this.progComp, UNIFORMS.composite)
			};
			this.vaoEmpty = gl.createVertexArray();
			this.vaoPoints = gl.createVertexArray();
			this.pointBuf = gl.createBuffer();
			this.pointCap = 0;
			this.setParticleCapacity(opts.maxParticles || 8e3);
			this.texCover = this._tex2d(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.MIRRORED_REPEAT);
			this.coverInfo = {
				w: 1,
				h: 1,
				has: false
			};
			this._uploadPixel(this.texCover, [
				0,
				0,
				0,
				255
			]);
			this.texMask = [this._tex2d(gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE), this._tex2d(gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE)];
			this.maskOn = [false, false];
			this.maskTexel = [1 / 1024, 1 / 576];
			this.texTimes = this._tex2d(gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE);
			this.times = /* @__PURE__ */ new Float32Array(1024);
			this._uploadTimes();
			this.trail = null;
			this.trailInfo = {
				w: 0,
				h: 0,
				format: "none"
			};
			this.ti = 0;
			this.cssWidth = 1;
			this.pal = /* @__PURE__ */ new Float32Array(15);
			gl.disable(gl.DEPTH_TEST);
			gl.disable(gl.CULL_FACE);
			this._onLost = (e) => {
				e.preventDefault();
				this.lost = true;
			};
			canvas.addEventListener?.("webglcontextlost", this._onLost, false);
		}
		_locs(prog, names) {
			const gl = this.gl;
			const o = {};
			for (const n of names) o[n] = gl.getUniformLocation(prog, n);
			return o;
		}
		_tex2d(min, mag, wrap) {
			const gl = this.gl;
			const t = gl.createTexture();
			gl.bindTexture(gl.TEXTURE_2D, t);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
			return t;
		}
		_uploadPixel(tex, rgba) {
			const gl = this.gl;
			gl.bindTexture(gl.TEXTURE_2D, tex);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
		}
		_uploadTimes() {
			const gl = this.gl;
			gl.bindTexture(gl.TEXTURE_2D, this.texTimes);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
			gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, 256, 2, 0, gl.RG, gl.FLOAT, this.times);
			gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
		}
		setParticleCapacity(n) {
			const gl = this.gl;
			this.pointCap = Math.max(1, Math.floor(n));
			this.pointData = new Float32Array(this.pointCap * 7);
			gl.bindVertexArray(this.vaoPoints);
			gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuf);
			gl.bufferData(gl.ARRAY_BUFFER, this.pointData.byteLength, gl.DYNAMIC_DRAW);
			const bytes = 7 * 4;
			gl.enableVertexAttribArray(0);
			gl.vertexAttribPointer(0, 2, gl.FLOAT, false, bytes, 0);
			gl.enableVertexAttribArray(1);
			gl.vertexAttribPointer(1, 1, gl.FLOAT, false, bytes, 8);
			gl.enableVertexAttribArray(2);
			gl.vertexAttribPointer(2, 4, gl.FLOAT, false, bytes, 12);
			gl.bindVertexArray(null);
		}
		/** Uploads the cover at its native resolution (downscaled only if the GPU cannot hold it). Null = no cover. */
		setCover(source) {
			const gl = this.gl;
			if (!source) {
				this.coverInfo = {
					w: 1,
					h: 1,
					has: false
				};
				this._uploadPixel(this.texCover, [
					0,
					0,
					0,
					255
				]);
				return this.coverInfo;
			}
			const w = source.naturalWidth || source.videoWidth || source.width;
			const h = source.naturalHeight || source.videoHeight || source.height;
			let src = source;
			let uw = w;
			let uh = h;
			if (Math.max(w, h) > this.maxTex) {
				const k = this.maxTex / Math.max(w, h);
				uw = Math.max(1, Math.floor(w * k));
				uh = Math.max(1, Math.floor(h * k));
				const c = this.canvas.ownerDocument.createElement("canvas");
				c.width = uw;
				c.height = uh;
				c.getContext("2d").drawImage(source, 0, 0, uw, uh);
				src = c;
			}
			gl.bindTexture(gl.TEXTURE_2D, this.texCover);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
			gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
			gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
			gl.generateMipmap(gl.TEXTURE_2D);
			if (this.extAniso) {
				const max = gl.getParameter(this.extAniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
				gl.texParameterf(gl.TEXTURE_2D, this.extAniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, max));
			}
			this.coverInfo = {
				w,
				h,
				uploadW: uw,
				uploadH: uh,
				has: true
			};
			return this.coverInfo;
		}
		_uploadMask(slot, canvas) {
			const gl = this.gl;
			gl.bindTexture(gl.TEXTURE_2D, this.texMask[slot]);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
			gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
			gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
			this.maskTexel = [1 / canvas.width, 1 / canvas.height];
		}
		/**
		* Pushes a new current lyric mask: the previous current becomes the outgoing slot (1).
		* `canvas` null = the current line is empty (the old one just becomes the outgoing slot).
		* `times`: Float32Array(512) [start, end] per word index.
		*/
		pushMask(canvas, times) {
			[this.texMask[0], this.texMask[1]] = [this.texMask[1], this.texMask[0]];
			this.maskOn[1] = this.maskOn[0];
			this.times.copyWithin(512, 0, 512);
			if (canvas) {
				this._uploadMask(0, canvas);
				this.times.set(times.subarray(0, 512), 0);
				this.maskOn[0] = true;
			} else this.maskOn[0] = false;
			this._uploadTimes();
		}
		/** Re-renders the current mask in place (resize, font or size change); the outgoing slot is untouched. */
		replaceMask(canvas, times) {
			if (canvas) {
				this._uploadMask(0, canvas);
				this.times.set(times.subarray(0, 512), 0);
				this.maskOn[0] = true;
			} else this.maskOn[0] = false;
			this._uploadTimes();
		}
		clearOutgoing() {
			this.maskOn[1] = false;
		}
		/** Sizes the canvas (device pixels) and the trail buffers. */
		resize(widthPx, heightPx, cssWidth, trailScale) {
			this.gl;
			widthPx = Math.max(2, Math.floor(widthPx));
			heightPx = Math.max(2, Math.floor(heightPx));
			this.cssWidth = Math.max(1, cssWidth);
			const lim = Math.min(this.maxTex, 8192);
			const k = Math.min(1, lim / Math.max(widthPx, heightPx));
			widthPx = Math.max(2, Math.floor(widthPx * k));
			heightPx = Math.max(2, Math.floor(heightPx * k));
			if (this.canvas.width !== widthPx) this.canvas.width = widthPx;
			if (this.canvas.height !== heightPx) this.canvas.height = heightPx;
			const tw = Math.max(16, Math.floor(widthPx * trailScale));
			const th = Math.max(16, Math.floor(heightPx * trailScale));
			if (!this.trail || this.trailInfo.w !== tw || this.trailInfo.h !== th) this._makeTrail(tw, th);
			this.pxScale = widthPx / this.cssWidth;
		}
		_makeTrail(w, h) {
			const gl = this.gl;
			if (this.trail) for (const t of this.trail) {
				gl.deleteTexture(t.tex);
				gl.deleteFramebuffer(t.fbo);
			}
			const attempts = [];
			if (this.extF || this.extHF) attempts.push({
				internal: gl.RGBA16F,
				type: gl.HALF_FLOAT,
				name: "RGBA16F"
			});
			attempts.push({
				internal: gl.RGBA8,
				type: gl.UNSIGNED_BYTE,
				name: "RGBA8"
			});
			for (const a of attempts) {
				const pair = [0, 1].map(() => {
					const tex = this._tex2d(gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
					gl.texImage2D(gl.TEXTURE_2D, 0, a.internal, w, h, 0, gl.RGBA, a.type, null);
					const fbo = gl.createFramebuffer();
					gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
					gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
					return {
						tex,
						fbo,
						ok: gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
					};
				});
				if (pair.every((p) => p.ok)) {
					this.trail = pair;
					this.trailInfo = {
						w,
						h,
						format: a.name
					};
					break;
				}
				for (const p of pair) {
					gl.deleteTexture(p.tex);
					gl.deleteFramebuffer(p.fbo);
				}
			}
			if (!this.trail) throw new Error("no-renderable-trail-format");
			for (const t of this.trail) {
				gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
				gl.clearColor(0, 0, 0, 1);
				gl.clear(gl.COLOR_BUFFER_BIT);
			}
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			this.ti = 0;
		}
		clearTrails() {
			const gl = this.gl;
			if (!this.trail) return;
			for (const t of this.trail) {
				gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
				gl.clearColor(0, 0, 0, 1);
				gl.clear(gl.COLOR_BUFFER_BIT);
			}
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		}
		_u(set, name) {
			const l = this.locs[set][name];
			if (l === void 0) this.unknownUniforms.add(`${set}.${name}`);
			return l ?? null;
		}
		_f(set, name, v) {
			this.gl.uniform1f(this._u(set, name), v);
		}
		_i(set, name, v) {
			this.gl.uniform1i(this._u(set, name), v);
		}
		_2(set, name, a, b) {
			this.gl.uniform2f(this._u(set, name), a, b);
		}
		/** frame.particles: Float32Array already filled by ParticleSystem.write; frame.particleCount */
		stepTrails(frame) {
			if (this.lost || !this.trail || !(frame.dt > 0)) return;
			const gl = this.gl;
			const read = this.trail[this.ti];
			const write = this.trail[1 - this.ti];
			const tw = this.trailInfo.w;
			const th = this.trailInfo.h;
			gl.bindFramebuffer(gl.FRAMEBUFFER, write.fbo);
			gl.viewport(0, 0, tw, th);
			gl.disable(gl.BLEND);
			gl.useProgram(this.progAdvect);
			gl.activeTexture(gl.TEXTURE1);
			gl.bindTexture(gl.TEXTURE_2D, read.tex);
			this._i("advect", "uPrev", 1);
			this._2("advect", "uTexel", 1 / tw, 1 / th);
			this._f("advect", "uDecay", Math.pow(.5, frame.dt / Math.max(.05, frame.decayHalfLife)));
			this._f("advect", "uStep", frame.dt * 60);
			this._f("advect", "uTime", frame.time);
			this._f("advect", "uFlow", frame.flow);
			this._f("advect", "uZoom", frame.trailZoom);
			this._f("advect", "uBass", frame.bass);
			gl.bindVertexArray(this.vaoEmpty);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			const n = Math.min(frame.particleCount, this.pointCap);
			if (n > 0) {
				gl.enable(gl.BLEND);
				gl.blendFunc(gl.ONE, gl.ONE);
				gl.useProgram(this.progPoint);
				this._f("point", "uPx", tw / this.cssWidth);
				this._f("point", "uMaxPoint", this.maxPoint);
				gl.bindVertexArray(this.vaoPoints);
				gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuf);
				gl.bufferSubData(gl.ARRAY_BUFFER, 0, frame.particles.subarray(0, n * 7));
				gl.drawArrays(gl.POINTS, 0, n);
				gl.disable(gl.BLEND);
			}
			gl.bindVertexArray(null);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			this.ti = 1 - this.ti;
		}
		composite(frame) {
			if (this.lost || !this.trail) return;
			const gl = this.gl;
			const cw = this.canvas.width;
			const ch = this.canvas.height;
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, cw, ch);
			gl.disable(gl.BLEND);
			gl.useProgram(this.progComp);
			const S = "composite";
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, this.texCover);
			gl.activeTexture(gl.TEXTURE1);
			gl.bindTexture(gl.TEXTURE_2D, this.trail[this.ti].tex);
			gl.activeTexture(gl.TEXTURE2);
			gl.bindTexture(gl.TEXTURE_2D, this.texMask[0]);
			gl.activeTexture(gl.TEXTURE3);
			gl.bindTexture(gl.TEXTURE_2D, this.texMask[1]);
			gl.activeTexture(gl.TEXTURE4);
			gl.bindTexture(gl.TEXTURE_2D, this.texTimes);
			this._i(S, "uCover", 0);
			this._i(S, "uTrail", 1);
			this._i(S, "uMask0", 2);
			this._i(S, "uMask1", 3);
			this._i(S, "uTimes", 4);
			const sc = frame.scene;
			const reading = frame.readingRect ?? [
				0,
				0,
				1,
				1
			];
			gl.uniform4fv(this._u(S, "uReadingRect"), reading);
			this._f(S, "uTextAsp", cw * reading[2] / (ch * reading[3]));
			this._2(S, "uRes", cw, ch);
			this._2(S, "uTrailTexel", 1 / this.trailInfo.w, 1 / this.trailInfo.h);
			this._2(S, "uMaskTexel", this.maskTexel[0], this.maskTexel[1]);
			this._2(S, "uCam", frame.cam[0], frame.cam[1]);
			this._2(S, "uTextOff", frame.textOffX, -frame.textOffY);
			this._2(S, "uTilt", frame.tiltX, -frame.tiltY);
			this._2(S, "uExtDir", frame.extDirX, -frame.extDirY);
			gl.uniform3fv(this._u(S, "uPal"), frame.palette);
			gl.uniform3fv(this._u(S, "uBalls"), frame.balls);
			this._i(S, "uBallCount", frame.ballCount);
			this._f(S, "uAsp", cw / ch);
			this._f(S, "uCA", this.coverInfo.w / Math.max(1, this.coverInfo.h));
			this._f(S, "uFit", frame.fit);
			this._f(S, "uHasCover", this.coverInfo.has ? 1 : 0);
			this._f(S, "uTime", frame.time);
			this._f(S, "uLyric", frame.lyric);
			this._f(S, "uTransparent", frame.transparent ? 1 : 0);
			this._f(S, "uHostLight", frame.hostLight ? 1 : 0);
			gl.uniform3fv(this._u(S, "uHostInk"), frame.hostInk ?? [
				.14,
				.11,
				.19
			]);
			this._f(S, "uBright", frame.brightness);
			this._f(S, "uBass", frame.bass);
			this._f(S, "uMid", frame.mid);
			this._f(S, "uBeat", frame.beat);
			this._f(S, "uEnergy", frame.energy);
			this._f(S, "uWarp", sc.warp);
			this._f(S, "uHalf", sc.half);
			this._f(S, "uHalfCell", frame.halfCell * (cw / this.cssWidth));
			this._f(S, "uMeta", sc.meta);
			this._f(S, "uGhost", sc.ghost);
			this._f(S, "uHue", sc.hue);
			this._f(S, "uZoom", sc.zoom);
			this._f(S, "uGrain", frame.grain);
			this._f(S, "uBloom", frame.bloom);
			this._f(S, "uTrailGain", frame.trailGain);
			this._f(S, "uDepthLayers", frame.depthLayers);
			this._f(S, "uExtrude", frame.extrude);
			this._f(S, "uTextScale", frame.textScale);
			this._f(S, "uMask0On", frame.mask0On && this.maskOn[0] ? 1 : 0);
			this._f(S, "uMask1On", frame.mask1On && this.maskOn[1] ? 1 : 0);
			this._f(S, "uOut0", frame.out0);
			this._f(S, "uOut1", frame.out1);
			this._f(S, "uGlow0", frame.glow0);
			this._f(S, "uGlow1", frame.glow1);
			this._2(S, "uPivot", frame.pivotX ?? .5, frame.pivotY ?? .5);
			this._f(S, "uAcid", frame.acid);
			this._f(S, "uBandMix", frame.bandMix ?? .75);
			this._f(S, "uShard", frame.shard ?? 1);
			this._f(S, "uRibbon", frame.ribbons ?? 1);
			this._f(S, "uRibbonMatch", frame.ribbonMatch ?? 0);
			this._f(S, "uLyricFluid", frame.lyricFluid);
			this._f(S, "uLyricBlend", frame.lyricBlend);
			this._f(S, "uBlob", frame.blob);
			this._f(S, "uZoomBoost", frame.zoomBoost);
			gl.bindVertexArray(this.vaoEmpty);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.bindVertexArray(null);
		}
		/**
		* Measures the picture that was just composited: mean luma (0..1, premultiplied) and mean alpha of a
		* 4-pixel border ring. Call right after composite(), before the frame is presented.
		*/
		borderStats() {
			const gl = this.gl;
			const w = this.canvas.width;
			const h = this.canvas.height;
			const t = 4;
			const strips = [
				[
					0,
					0,
					w,
					t
				],
				[
					0,
					h - t,
					w,
					t
				],
				[
					0,
					0,
					t,
					h
				],
				[
					w - t,
					0,
					t,
					h
				]
			];
			const need = Math.max(w * t, t * h) * 4;
			const buf = this._statBuf && this._statBuf.length >= need ? this._statBuf : this._statBuf = new Uint8Array(need);
			let luma = 0;
			let alpha = 0;
			let n = 0;
			for (const [x, y, sw, sh] of strips) {
				const len = sw * sh * 4;
				gl.readPixels(x, y, sw, sh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
				for (let i = 0; i < len; i += 4) {
					luma += (.299 * buf[i] + .587 * buf[i + 1] + .114 * buf[i + 2]) / 255;
					alpha += buf[i + 3] / 255;
					n++;
				}
			}
			return {
				luma: luma / Math.max(1, n),
				alpha: alpha / Math.max(1, n)
			};
		}
		info() {
			return {
				gpu: this.gpu,
				trail: `${this.trailInfo.w}x${this.trailInfo.h} ${this.trailInfo.format}`,
				canvas: `${this.canvas.width}x${this.canvas.height}`,
				cover: this.coverInfo.has ? `${this.coverInfo.w}x${this.coverInfo.h}` : "none",
				maxPoint: this.maxPoint
			};
		}
		dispose() {
			const gl = this.gl;
			this.canvas.removeEventListener?.("webglcontextlost", this._onLost, false);
			try {
				if (this.trail) for (const t of this.trail) {
					gl.deleteTexture(t.tex);
					gl.deleteFramebuffer(t.fbo);
				}
				[
					this.texCover,
					this.texTimes,
					...this.texMask
				].forEach((t) => gl.deleteTexture(t));
				gl.deleteBuffer(this.pointBuf);
				gl.deleteVertexArray(this.vaoEmpty);
				gl.deleteVertexArray(this.vaoPoints);
				[
					this.progAdvect,
					this.progPoint,
					this.progComp
				].forEach((p) => gl.deleteProgram(p));
				this.extLose?.loseContext();
			} catch {}
		}
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cocteau-dreams/lib/director.mjs
	var AudioEnv = class {
		constructor() {
			this.bass = 0;
			this.lowMid = 0;
			this.mid = 0;
			this.vocal = 0;
			this.treble = 0;
			this.power = 0;
			this.energy = 0;
			this.beat = 0;
			this._fast = 0;
			this._slow = 0;
			this._cool = 0;
			this._silent = 0;
			this._synth = 0;
		}
		/** a = { power, bands: { bass, lowMid, mid, vocal, treble } } (each 0..1, may be zeros) */
		update(a, dt, t) {
			const b = a.bands;
			const sum = b.bass + b.lowMid + b.mid + b.vocal + b.treble;
			const silent = (a.power ?? 0) < .004 && sum < .01;
			this._silent = silent ? this._silent + dt : 0;
			this._synth = 0;
			const s = this._synth;
			const syn = {
				bass: .28 + .16 * Math.sin(t * 2.1) + .08 * Math.sin(t * .7),
				lowMid: .25 + .1 * Math.sin(t * 1.3 + 1),
				mid: .26 + .1 * Math.sin(t * .9 + 2),
				vocal: .28 + .14 * Math.sin(t * 1.1 + 4),
				treble: .18 + .1 * Math.sin(t * 3.1)
			};
			const tgt = (k) => clamp(lerp(b[k], syn[k], s), 0, 1);
			for (const k of [
				"bass",
				"lowMid",
				"mid",
				"vocal",
				"treble"
			]) {
				const target = tgt(k);
				this[k] = damp(this[k], target, target > this[k] ? 16 : 3.2, dt);
			}
			this.power = damp(this.power, lerp(a.power ?? 0, .3, s), 8, dt);
			const bt = tgt("bass");
			this._fast = damp(this._fast, bt, 25, dt);
			this._slow = damp(this._slow, bt, 1.5, dt);
			this._cool -= dt;
			if (this._cool <= 0 && this._fast > this._slow * 1.32 + .06) {
				this.beat = 1;
				this._cool = .3;
			}
			this.beat *= Math.exp(-dt * 6);
			this.energy = damp(this.energy, (this.bass + this.mid + this.vocal) / 3, .5, dt);
			return this;
		}
	};
	const SCENES = [
		{
			name: "mycelium",
			warp: .72,
			half: .08,
			meta: .18,
			ghost: .58,
			zoom: .25,
			cam: .72,
			hue: .12
		},
		{
			name: "liquid-chrome",
			warp: .82,
			half: 0,
			meta: .62,
			ghost: .48,
			zoom: .62,
			cam: .85,
			hue: .48
		},
		{
			name: "xerox",
			warp: .28,
			half: .92,
			meta: 0,
			ghost: .24,
			zoom: .12,
			cam: .38,
			hue: -.08
		},
		{
			name: "acid-bloom",
			warp: .62,
			half: .12,
			meta: .34,
			ghost: .52,
			zoom: .48,
			cam: .94,
			hue: .92
		},
		{
			name: "afterimage",
			warp: .34,
			half: 0,
			meta: .06,
			ghost: .78,
			zoom: .18,
			cam: .44,
			hue: .18
		},
		{
			name: "specimen",
			warp: .58,
			half: .3,
			meta: .26,
			ghost: .34,
			zoom: .32,
			cam: .68,
			hue: -.18
		}
	];
	const KEYS = [
		"warp",
		"half",
		"meta",
		"ghost",
		"zoom",
		"cam",
		"hue"
	];
	var Director = class {
		constructor(seed = 1) {
			this.rng = mulberry32(seed ^ 2654435769);
			this.t = 0;
			this.index = 0;
			this.cur = { ...SCENES[0] };
			this.timer = 14 + this.rng() * 8;
			this._elapsed = 0;
			this._duration = this.timer;
			this.cam = [0, 0];
			this.sceneChanges = 0;
			this.out = {
				acid: .4,
				blob: .3,
				warp: 0,
				half: 0,
				meta: 0,
				ghost: 0,
				zoom: 0,
				cam: 0,
				hue: 0
			};
			this.balls = /* @__PURE__ */ new Float32Array(36);
			this.ballCount = 10;
		}
		_pick(opts) {
			let next = this.index;
			for (let k = 0; k < 8 && next === this.index; k++) next = Math.floor(this.rng() * SCENES.length);
			this.index = next;
			this.sceneChanges++;
			const v = clamp(opts.variation, 0, 1);
			this._duration = lerp(34, 12, v) * (.7 + this.rng() * .6);
			this.timer = this._duration;
			this._elapsed = 0;
		}
		/**
		* @param opts { intensity 0..2, variation 0..1, mult: { warp, half, meta } }
		* @returns the scene (reused object) with the budget applied
		*/
		update(dt, env, opts, lineChanged, aspect) {
			this.t += dt;
			this.timer -= dt;
			this._elapsed += dt;
			if (opts.variation > .001 && (this.timer <= 0 || lineChanged && this._elapsed > this._duration * .5 && this.rng() < .5)) this._pick(opts);
			const tgt = SCENES[this.index];
			const k = 1 - Math.exp(-dt / 2.5);
			for (const key of KEYS) this.cur[key] += (tgt[key] - this.cur[key]) * k;
			const m = opts.mult;
			const o = this.out;
			const I = opts.intensity;
			let half = this.cur.half * m.half * I;
			let meta = this.cur.meta * m.meta * I;
			const budget = 1.15 * clamp(I, .3, 1.6);
			const raw = half + meta;
			if (raw > budget) {
				const s = budget / raw;
				half *= s;
				meta *= s;
			}
			o.half = half;
			o.meta = meta;
			o.acid = .4 + .15 * Math.sin(this.t * .21);
			o.blob = clamp(.3 + .2 * Math.sin(this.t * .05) ** 2 + env.energy * .2, 0, .8);
			o.warp = this.cur.warp * m.warp * I;
			o.ghost = this.cur.ghost * clamp(I, 0, 1.3);
			o.zoom = this.cur.zoom;
			o.cam = this.cur.cam;
			o.hue = this.cur.hue;
			const amp = this.cur.cam * (.5 + env.energy);
			const cx = (Math.sin(this.t * .11) * .7 + Math.sin(this.t * .23 + 1) * .3) * amp;
			const cy = (Math.cos(this.t * .09) * .7 + Math.sin(this.t * .19 + 2) * .3) * amp;
			this.cam[0] = damp(this.cam[0], cx, 2, dt);
			this.cam[1] = damp(this.cam[1], cy, 2, dt);
			const asp = aspect || 1.7778;
			const grow = 1 + env.bass * .4 + env.beat * .3;
			const sizeF = .4 + .6 * clamp(this.cur.meta / .55, 0, 1);
			for (let i = 0; i < 12; i++) {
				const a = this.t * (.07 + .013 * i) + i * 1.7;
				const b = this.t * (.05 + .011 * i) + i * 2.3;
				this.balls[i * 3] = Math.sin(a) * .45 * asp;
				this.balls[i * 3 + 1] = Math.cos(b) * .4;
				const frac = i * .37 % 1;
				this.balls[i * 3 + 2] = (.05 + .05 * frac) * grow * sizeF;
			}
			o.hue = this.cur.hue + this.t * .01;
			return o;
		}
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cocteau-dreams/lib/palette.mjs
/** Dreamy rose / violet / sky / peach / pearl, used when the cover is missing or unreadable. */
	const FALLBACK_COLORS = [
		[
			.93,
			.62,
			.76
		],
		[
			.6,
			.52,
			.86
		],
		[
			.42,
			.64,
			.9
		],
		[
			.98,
			.79,
			.6
		],
		[
			1,
			.94,
			.9
		]
	];
	const lum = (c) => .299 * c[0] + .587 * c[1] + .114 * c[2];
	const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
	function fallbackPalette() {
		return {
			colors: FALLBACK_COLORS.map((c) => c.slice()).sort((a, b) => lum(a) - lum(b)),
			isFallback: true,
			luma: .6
		};
	}
	/**
	* Dominant colours of an image: 4-bit-per-channel histogram weighted towards saturated,
	* mid-tone pixels, then greedy picking with a minimum colour distance. Always returns 5
	* colours sorted dark -> light (index 4 is the "pearl" the lyric faces are tinted with).
	*/
	function extractPalette(rgba, width, height, count = 5) {
		if (!rgba || !width || !height || rgba.length < 4) return fallbackPalette();
		const total = width * height;
		const stride = Math.max(1, Math.floor(total / 6e3));
		const bins = /* @__PURE__ */ new Map();
		let lumSum = 0;
		let n = 0;
		for (let p = 0; p < total; p += stride) {
			const o = p * 4;
			if (rgba[o + 3] < 128) continue;
			const r = rgba[o] / 255;
			const g = rgba[o + 1] / 255;
			const b = rgba[o + 2] / 255;
			const mx = Math.max(r, g, b);
			const sat = mx > 0 ? (mx - Math.min(r, g, b)) / mx : 0;
			const l = .299 * r + .587 * g + .114 * b;
			lumSum += l;
			n++;
			let w = .3 + 1.7 * sat;
			if (l < .08) w *= .2;
			if (l > .96) w *= .3;
			const key = rgba[o] >> 4 << 8 | rgba[o + 1] >> 4 << 4 | rgba[o + 2] >> 4;
			let bin = bins.get(key);
			if (!bin) bins.set(key, bin = {
				w: 0,
				r: 0,
				g: 0,
				b: 0
			});
			bin.w += w;
			bin.r += r * w;
			bin.g += g * w;
			bin.b += b * w;
		}
		if (!n) return fallbackPalette();
		const avgLuma = lumSum / n;
		const ranked = [...bins.values()].sort((a, b) => b.w - a.w);
		const chosen = [];
		for (const min of [
			.22,
			.14,
			.08
		]) {
			for (const bin of ranked) {
				if (chosen.length >= count) break;
				const c = [
					bin.r / bin.w,
					bin.g / bin.w,
					bin.b / bin.w
				];
				if (chosen.every((o) => dist(o, c) > min)) chosen.push(c);
			}
			if (chosen.length >= count) break;
		}
		if (chosen.length === 0) return fallbackPalette();
		for (const f of FALLBACK_COLORS) {
			if (chosen.length >= count) break;
			if (chosen.every((o) => dist(o, f) > .12)) chosen.push(f.slice());
		}
		while (chosen.length < count) chosen.push(chosen[chosen.length - 1].slice());
		const colors = chosen.slice(0, count).map((c) => c.map((v) => clamp(v, 0, 1)));
		colors.sort((a, b) => lum(a) - lum(b));
		return {
			colors,
			isFallback: false,
			luma: avgLuma
		};
	}
	/** Flat Float32Array(15) for `uniform vec3 uPal[5]`, with the scene's palette rotation applied by the sim, not here. */
	function paletteToUniform(palette, out = /* @__PURE__ */ new Float32Array(15)) {
		for (let i = 0; i < 5; i++) {
			const c = palette.colors[Math.min(i, palette.colors.length - 1)];
			out[i * 3] = c[0];
			out[i * 3 + 1] = c[1];
			out[i * 3 + 2] = c[2];
		}
		return out;
	}

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cocteau-dreams/lib/layout.mjs
	const trimEnd = (s) => s.replace(/\s+$/, "");
	const trimStart = (s) => s.replace(/^\s+/, "");
	function wrap(tokens, measure, px, maxWidth) {
		const lines = [];
		let cur = {
			tokens: [],
			width: 0
		};
		const close = () => {
			const last = cur.tokens[cur.tokens.length - 1];
			cur.width = last ? last.x + last.w : 0;
			lines.push(cur);
			cur = {
				tokens: [],
				width: 0,
				adv: 0
			};
		};
		cur.adv = 0;
		for (const tk of tokens) {
			let text = tk.text;
			if (!cur.tokens.length) text = trimStart(text);
			if (!text.length) continue;
			const w = measure(trimEnd(text), px);
			if (cur.tokens.length && cur.adv + w > maxWidth) {
				close();
				text = trimStart(text);
				if (!text.length) continue;
			}
			const vis = trimEnd(text);
			cur.tokens.push({
				text: vis,
				idx: tk.idx,
				x: cur.adv,
				w: measure(vis, px)
			});
			const advance = measure(text, px);
			const hasGap = text.length > vis.length;
			cur.adv += hasGap ? Math.max(advance, measure(vis, px) + px * .24) : advance;
		}
		if (cur.tokens.length) close();
		return lines;
	}
	const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;
	const NO_SPACE_BEFORE = /^[,.;:!?)\]}\u2026\u2019\u201d%]/;
	const NO_SPACE_AFTER = /[(\[{\u2018\u201c]$/;
	/**
	* Hosts often hand over words without their trailing space ("Heaven","or","Las"), which glues the
	* line together. If the words already add up to the line text, nothing changes; otherwise a space is
	* added after each Latin-style word that has none.
	* @param words [{ text }]  @param fullText the line's text (optional)
	* @returns [{ text, idx }]
	*/
	function spaceTokens(words, fullText) {
		const base = words.map((w, i) => ({
			text: String(w.text ?? ""),
			idx: i
		}));
		if (fullText && /\s/.test(fullText) && base.map((t) => t.text).join("") === fullText) return base;
		for (let i = 0; i < base.length - 1; i++) {
			const a = base[i].text;
			const b = base[i + 1].text;
			if (!a || !b || /\s$/.test(a) || /^\s/.test(b)) continue;
			if (CJK.test(a.slice(-1)) || CJK.test(b[0])) continue;
			if (NO_SPACE_BEFORE.test(b) || NO_SPACE_AFTER.test(a)) continue;
			base[i].text = `${a} `;
		}
		return base;
	}
	/**
	* @param tokensIn [{ text, idx }] words in order (idx = word number, used by the shader to look up timings)
	* @param opts { measure, maxWidth, maxHeight, basePx, maxLines?, minScale?, lineHeight? }
	* @returns { px, lines: [{ width, tokens: [{ text, idx, x, w }] }], lineHeight }
	*/
	function layoutLine(tokensIn, opts) {
		const { measure, maxWidth, maxHeight, basePx, maxLines = 4, minScale = .35, lineHeight = 1.22 } = opts;
		const tokens = tokensIn.map((t, i) => ({
			text: String(t.text ?? ""),
			idx: Math.min(255, t.idx ?? i)
		})).filter((t) => t.text.length > 0);
		if (!tokens.length) return {
			px: basePx,
			lines: [],
			lineHeight
		};
		let px = basePx;
		for (;;) {
			const lines = wrap(tokens, measure, px, maxWidth);
			if (lines.length <= maxLines && lines.length * px * lineHeight <= maxHeight && lines.every((l) => l.width <= maxWidth + .5) || px <= basePx * minScale + 1e-6) return {
				px,
				lines,
				lineHeight
			};
			px = Math.max(basePx * minScale, px * .92);
		}
	}
	/** Absolute positions in a W x H canvas, block centred on (W/2, H*centerY). */
	function placeLayout(layout, W, H, o = .5) {
		const opt = typeof o === "number" ? { cy: o } : o || {};
		const cy = opt.cy ?? .5;
		const total = layout.lines.length * layout.px * layout.lineHeight;
		const top = H * cy - total / 2;
		return layout.lines.map((line, i) => {
			const baseline = top + i * layout.px * layout.lineHeight + layout.px * .86;
			const margin = W * (opt.margin ?? .08);
			const left = opt.align === "left" ? margin + i * (opt.indent ?? 0) * W : opt.align === "right" ? W - margin - line.width : (W - line.width) / 2;
			return {
				baseline,
				tokens: line.tokens.map((t) => ({
					text: t.text,
					idx: t.idx,
					x: left + t.x,
					w: t.w
				}))
			};
		});
	}
	/**
	* Per-line layout that never repeats one arrangement: alignment, vertical position, stacked
	* word-per-line blocks, stairs and tilt. Deterministic per line index; `variety` (0..1) is how often a
	* line leaves the centred default.
	*/
	function pickLayout(index, variety) {
		const h = (n) => {
			const x = Math.sin((index + 1) * 12.9898 + n * 78.233) * 43758.5453;
			return x - Math.floor(x);
		};
		const base = {
			name: "center",
			align: "center",
			cy: .5,
			angle: 0,
			scale: 1,
			width: .78,
			height: .55,
			maxLines: 4,
			indent: 0,
			margin: .08
		};
		const v = clamp(variety, 0, 1);
		if (v <= 0 || h(1) > v) return base;
		const kinds = [
			"left-top",
			"right-bottom",
			"stack",
			"stack-left",
			"tilt",
			"stair",
			"low",
			"high"
		];
		const k = kinds[Math.floor(h(2) * kinds.length) % kinds.length];
		const o = {
			...base,
			name: k
		};
		if (k === "left-top") {
			o.align = "left";
			o.cy = .3;
		} else if (k === "right-bottom") {
			o.align = "right";
			o.cy = .7;
		} else if (k === "stack") {
			o.width = .34;
			o.height = .8;
			o.maxLines = 8;
			o.scale = 1.3;
		} else if (k === "stack-left") {
			o.align = "left";
			o.width = .36;
			o.height = .8;
			o.maxLines = 8;
			o.scale = 1.25;
		} else if (k === "tilt") o.angle = (h(3) < .5 ? -1 : 1) * (.035 + .06 * h(4));
		else if (k === "stair") {
			o.align = "left";
			o.indent = .07;
			o.cy = .42;
		} else if (k === "low") o.cy = .72;
		else if (k === "high") o.cy = .28;
		if (k !== "tilt" && h(5) < .25 * v) o.angle = (h(6) < .5 ? -1 : 1) * .04;
		return o;
	}
	/** Draws the mask: R = coverage, G = word index (so the shader knows when each pixel's word is sung). */
	function drawMask(g, placed, layout, W, H, fontCss, angle = 0) {
		g.setTransform(1, 0, 0, 1, 0, 0);
		g.fillStyle = "#000";
		g.fillRect(0, 0, W, H);
		if (angle) {
			g.translate(W / 2, H / 2);
			g.rotate(angle);
			g.translate(-W / 2, -H / 2);
		}
		g.font = fontCss(layout.px);
		g.textBaseline = "alphabetic";
		g.textAlign = "left";
		for (const line of placed) for (const t of line.tokens) {
			g.fillStyle = `rgb(255,${clamp(t.idx, 0, 255)},0)`;
			g.fillText(t.text, t.x, line.baseline);
		}
	}
	/**
	* Samples up to `maxPoints` glyph pixels as particle targets, in 0..1 top-left coordinates.
	* Edge pixels are antialiased (G scaled by R), so the word index is G / R.
	*/
	function sampleTargets(rgba, W, H, maxPoints, rng) {
		const hits = [];
		for (let i = 0, p = 0; p < W * H; p++, i += 4) if (rgba[i] > 140) hits.push(p);
		const count = Math.min(hits.length, Math.max(0, maxPoints | 0));
		for (let i = 0; i < count; i++) {
			const j = i + Math.floor(rng() * (hits.length - i));
			const t = hits[i];
			hits[i] = hits[j];
			hits[j] = t;
		}
		const x = new Float32Array(count);
		const y = new Float32Array(count);
		const w = new Uint8Array(count);
		for (let i = 0; i < count; i++) {
			const p = hits[i];
			const px = p % W;
			const py = (p - px) / W;
			x[i] = (px + .5) / W;
			y[i] = (py + .5) / H;
			const o = p * 4;
			w[i] = clamp(Math.round(rgba[o + 1] / Math.max(1, rgba[o]) * 255), 0, 255);
		}
		return {
			x,
			y,
			w,
			count
		};
	}
	/**
	* Camera safe-framing. The lyric block is transformed as  pos = pivot + (m - pivot) * scale + off  (uv, top-left).
	* Returns the offset [ox, oy] that keeps the whole block inside the frame (or centres it when it is wider than
	* the frame). During a close-up (`punch` 0..1) the sung word instead travels toward the centre, so a dive into a
	* word never drifts the line off-screen. Pure, so it is unit-tested.
	*/
	function safeFrame({ bbox, scale, pivot, off, punch = 0, wordC = null, margin = .04 }) {
		const fit = (lo, hi, P, o) => {
			const a = P + (lo - P) * scale + o;
			const b = P + (hi - P) * scale + o;
			if (b - a > 1 - 2 * margin) return o + (.5 - (a + b) / 2);
			if (a < margin) return o + (margin - a);
			if (b > 1 - margin) return o - (b - (1 - margin));
			return o;
		};
		let fx = fit(bbox[0], bbox[2], pivot[0], off[0]);
		let fy = fit(bbox[1], bbox[3], pivot[1], off[1]);
		if (punch > 0 && wordC) {
			const tx = wordC[0] + (.5 - wordC[0]) * .75 * punch - pivot[0] - (wordC[0] - pivot[0]) * scale;
			const ty = wordC[1] + (.5 - wordC[1]) * .75 * punch - pivot[1] - (wordC[1] - pivot[1]) * scale;
			fx += (tx - fx) * punch;
			fy += (ty - fy) * punch;
		}
		return [fx, fy];
	}

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cocteau-dreams/lib/cover.mjs
	function attempt(doc, url, cors, timeoutMs) {
		return new Promise((resolve) => {
			const img = doc.createElement("img");
			let done = false;
			const finish = (v) => {
				if (done) return;
				done = true;
				clearTimeout(tm);
				img.onload = null;
				img.onerror = null;
				resolve(v);
			};
			const tm = setTimeout(() => finish(null), timeoutMs);
			try {
				img.decoding = "async";
			} catch {}
			if (cors) img.crossOrigin = "anonymous";
			img.onload = () => finish(img);
			img.onerror = () => finish(null);
			img.src = url;
		});
	}
	/** @returns {Promise<{ img, tainted: boolean } | null>} */
	async function loadCover(doc, url, timeoutMs = 2e4) {
		if (!url) return null;
		const a = await attempt(doc, url, true, timeoutMs);
		if (a) return {
			img: a,
			tainted: false
		};
		const b = await attempt(doc, url, false, timeoutMs);
		if (b) return {
			img: b,
			tainted: true
		};
		return null;
	}
	/** Palette of an untainted image; null when the pixels cannot be read. */
	function paletteFromImage(doc, img) {
		try {
			const c = doc.createElement("canvas");
			c.width = 64;
			c.height = 64;
			const g = c.getContext("2d", { willReadFrequently: true });
			g.drawImage(img, 0, 0, 64, 64);
			const d = g.getImageData(0, 0, 64, 64);
			return extractPalette(d.data, 64, 64, 5);
		} catch {
			return null;
		}
	}

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cocteau-dreams/lib/settings.mjs
	const L = (en, es) => ({
		en,
		es
	});
	const num = (key, en, es, min, max, step, def, group, desc) => ({
		key,
		type: "number",
		label: L(en, es),
		min,
		max,
		step,
		defaultValue: def,
		group: L(...group),
		...desc ? { description: L(...desc) } : {}
	});
	const G_COVER = ["Cover", "Portada"];
	const G_LIGHTS = ["Lights & trails", "Luces y estelas"];
	const G_TEXT = ["Lyrics (3D font)", "Letra (fuente 3D)"];
	const G_FX = ["Effects & texture", "Efectos y textura"];
	const G_PERF = ["Performance", "Rendimiento"];
	const G_PRESET = ["Preset", "Preset"];
	/**
	* Intensity presets. Soft / Normal / Intense override the sliders below (visual intensity and render cost);
	* Custom uses the sliders. Cover on/off, fit, brightness and the stats overlay are never part of a preset.
	*/
	const PRESETS = {
		soft: {
			particles: 1500,
			lightSize: 1,
			lightGain: .8,
			trailLength: .4,
			ribbons: .15,
			ribbonMatch: true,
			flow: .6,
			textSize: 1,
			lyricFluid: .5,
			lyricBlend: .45,
			layoutVariety: .25,
			depthLayers: 12,
			extrusion: .5,
			soundMotion: .5,
			intensity: .5,
			variation: .35,
			grain: .4,
			halftone: .25,
			metaballs: .1,
			fluid: .5,
			renderScale: 1,
			trailScale: .5,
			extrudeBands: .4,
			sparks: .5
		},
		normal: {
			particles: 3e3,
			lightSize: 1.2,
			lightGain: 1,
			trailLength: .55,
			ribbons: .15,
			ribbonMatch: true,
			flow: 1,
			textSize: 1.2,
			lyricFluid: 1,
			lyricBlend: .7,
			layoutVariety: .6,
			depthLayers: 24,
			extrusion: 1,
			soundMotion: 1,
			intensity: 1,
			variation: .6,
			grain: .6,
			halftone: .25,
			metaballs: .1,
			fluid: 1,
			renderScale: 1,
			trailScale: .5,
			extrudeBands: .6,
			sparks: 1
		},
		intense: {
			particles: 1e3,
			lightSize: 2.5,
			lightGain: 1.7,
			trailLength: 1,
			ribbons: .15,
			ribbonMatch: true,
			flow: 2,
			textSize: 1.6,
			lyricFluid: 2,
			lyricBlend: 1,
			layoutVariety: 1,
			depthLayers: 64,
			extrusion: 2,
			soundMotion: 2,
			intensity: 2,
			variation: 1,
			grain: .35,
			halftone: .25,
			metaballs: .1,
			fluid: 2,
			renderScale: .6,
			trailScale: .35,
			extrudeBands: .75,
			sparks: 2
		}
	};
	const SETTINGS = [
		{
			key: "preset",
			type: "select",
			label: L("Preset", "Preset"),
			group: L(...G_PRESET),
			defaultValue: "normal",
			description: L("Soft, Normal and Intense set every intensity and quality slider below for you; choose Custom to use the sliders yourself. Show cover, fit and brightness are not affected.", "Soft, Normal e Intense ajustan por vos todos los sliders de intensidad y calidad de abajo; elegí Custom para usar los sliders. Mostrar portada, ajuste y brillo no se ven afectados."),
			options: [
				{
					value: "soft",
					label: L("Soft: gentle, light on the GPU", "Soft: suave y liviano para la GPU")
				},
				{
					value: "normal",
					label: L("Normal: balanced", "Normal: equilibrado")
				},
				{
					value: "intense",
					label: L("Intense: full psychedelia, heavy extrusion", "Intense: psicodelia total, extrusión pesada")
				},
				{
					value: "custom",
					label: L("Custom: use the sliders below", "Custom: usar los sliders de abajo")
				}
			]
		},
		{
			key: "fit",
			type: "select",
			label: L("Cover fit", "Ajuste de la portada"),
			group: L(...G_COVER),
			defaultValue: "cover",
			description: L("Fill screen crops the edges; contain never stretches or crops the cover and fills the sides with a blurred extension of it.", "Llenar pantalla recorta los bordes; contain nunca estira ni recorta la portada y rellena los lados con una extensión desenfocada de ella."),
			options: [{
				value: "contain",
				label: L("Contain (no crop, no stretch)", "Contain (sin recorte ni estiramiento)")
			}, {
				value: "cover",
				label: L("Fill screen (crops edges)", "Llenar pantalla (recorta bordes)")
			}]
		},
		{
			key: "showCover",
			type: "boolean",
			label: L("Show cover", "Mostrar portada"),
			group: L(...G_COVER),
			defaultValue: false,
			description: L("Off = no backdrop at all: only the lights and lyrics are drawn, on a transparent background (host background / alpha export). The Cocteau Dreams signature preset ships with the cover off, so the living film, ribbons and glyphs carry the whole picture.", "Apagado = sin fondo: solo luces y letra sobre fondo transparente (fondo del host / exportación con alpha). El preset insignia de Cocteau Dreams viene con la portada apagada, para que la película viva, las cintas y los glifos lleven toda la imagen.")
		},
		num("brightness", "Cover brightness", "Brillo de la portada", .4, 1.4, .01, 1, G_COVER),
		num("particles", "Light particles", "Partículas de luz", 500, 6e4, 500, 3e3, G_LIGHTS, ["A small, fast population: the look comes from large bright lights and long trails, not from thousands of dust motes (the simulation runs on the CPU).", "Una población pequeña y rápida: el look viene de luces grandes y brillantes con estelas largas, no de miles de motas (la simulación corre en CPU)."]),
		num("lightSize", "Light size", "Tamaño de las luces", .4, 3, .05, 1.2, G_LIGHTS),
		num("lightGain", "Light brightness", "Brillo de las luces", .2, 3, .05, 1, G_LIGHTS),
		num("trailLength", "Trail length", "Largo de las estelas", 0, 1, .01, .55, G_LIGHTS),
		num("ribbons", "Light ribbons opacity", "Opacidad de las cintas de luz", 0, 2, .05, .15, G_LIGHTS, ["The translucent smoke-ribbons / green caustic lines in the background. 0 = hidden. The signature preset keeps them barely-there, as a whisper under the lights.", "Las cintas de humo / líneas cáusticas verdes del fondo. 0 = ocultas. El preset insignia las deja casi invisibles, como un susurro bajo las luces."]),
		{
			key: "ribbonMatch",
			type: "boolean",
			label: L("Ribbons match the lights", "Cintas del color de las luces"),
			group: L(...G_LIGHTS),
			defaultValue: true,
			description: L("The ribbons / veins / rings take the colour of the light particles instead of their own green and violet.", "Las cintas / venas / anillos toman el color de las partículas de luz en vez de su verde y violeta propios.")
		},
		num("flow", "Fluid motion", "Movimiento fluido", 0, 2, .05, 1, G_LIGHTS),
		num("extrudeBands", "Banded extrusion", "Extrusión en bandas de color", 0, 1, .05, .6, G_TEXT, ["Cel-style colour bands with thin outlines along the 3D depth (palette from the cover). 0 = the previous soft shading.", "Bandas de color estilo cel con finos contornos en la profundidad 3D (paleta de la portada). 0 = el sombreado suave anterior."]),
		num("sparks", "Shard sparks", "Chispas", 0, 2, .05, 1, G_TEXT, ["Small capsule-shaped shards that fly off the letters as each word is sung and off the leaving line. 0 = none.", "Pequeñas astillas que salen disparadas de las letras al cantar cada palabra y de la línea que se va. 0 = ninguna."]),
		num("textSize", "Text size", "Tamaño del texto", .5, 2.2, .05, 1.2, G_TEXT),
		num("lyricFluid", "Lyric fluid motion", "Movimiento fluido de la letra", 0, 2, .05, 1, G_TEXT, ["How strongly the letters ride the same kind of flow as the lights (no glitch).", "Cuánto fluyen las letras con el mismo tipo de flujo que las luces (sin glitch)."]),
		num("lyricBlend", "Fuse with cover", "Fusión con la portada", 0, 1, .05, .7, G_TEXT, ["0 = clean lettering, 1 = the letters take the cover's colours and blend into it (readability drops).", "0 = letra limpia, 1 = las letras toman los colores de la portada y se funden con ella (baja la legibilidad)."]),
		num("layoutVariety", "Layout variety", "Variedad de composición", 0, 1, .05, .6, G_TEXT, ["How often a line leaves the centred layout: aligned left / right, high / low, stacked words, stairs, tilt.", "Cada cuánto una línea deja el centrado: alineada, arriba / abajo, palabras apiladas, escalera, inclinada."]),
		num("depthLayers", "3D depth layers", "Capas de profundidad 3D", 1, 64, 1, 24, G_TEXT, ["Extrusion slices per glyph, front to back. The signature preset uses the full 64; the renderer optimises the cost by sampling most slices coarsely and the front face finely.", "Rebanadas de extrusión por glifo, de frente a fondo. El preset insignia usa las 64 completas; el render optimiza el coste muestreando casi todo el volumen grueso y solo la cara frontal fina."]),
		num("extrusion", "Extrusion depth", "Profundidad de extrusión", 0, 2, .05, 1, G_TEXT),
		num("soundMotion", "Position by sound", "Posición según el sonido", 0, 2, .05, 1, G_TEXT, ["Moves, scales and tilts the lyrics with bass / voice.", "Mueve, escala e inclina la letra con graves / voz."]),
		num("intensity", "Effect intensity", "Intensidad de efectos", 0, 2, .05, 1, G_FX, ["Overall strength of the scene effects. Lower = calmer.", "Fuerza general de los efectos de escena. Menos = más calmo."]),
		num("variation", "Variation over time", "Variación en el tiempo", 0, 1, .05, .6, G_FX, ["How often the look changes scene (0 = never).", "Cada cuánto cambia de escena (0 = nunca)."]),
		num("grain", "Film grain", "Grano de película", 0, 1.5, .05, .6, G_FX),
		num("halftone", "Halftone", "Halftone", 0, 1.5, .05, .25, G_FX),
		num("metaballs", "Metaballs (layer clash)", "Metaballs (choque de capas)", 0, 1.5, .05, .1, G_FX),
		num("fluid", "Fluid warp", "Deformación fluida", 0, 2, .05, 1, G_FX),
		num("renderScale", "Render scale", "Escala de render", .4, 2, .05, 1, G_PERF, ["Resolution multiplier of the whole picture (2 = supersampled). The signature preset renders at 0.60× — the trails hide the softness and the frame rate stays high.", "Multiplicador de resolución de toda la imagen (2 = supermuestreo). El preset insignia renderiza a 0,60×: las estelas disimulan la suavidad y los fps se mantienen altos."]),
		num("trailScale", "Trail resolution", "Resolución de las estelas", .25, 1, .05, .5, G_PERF),
		{
			key: "showStats",
			type: "boolean",
			label: L("Show stats (version, fps, memory)", "Mostrar stats (versión, fps, memoria)"),
			group: L(...G_PERF),
			defaultValue: false
		}
	];
	function readSettings(raw) {
		const out = {};
		for (const s of SETTINGS) {
			const v = raw ? raw[s.key] : void 0;
			if (s.type === "number") {
				const n = Number.isFinite(v) ? v : s.defaultValue;
				out[s.key] = Math.min(s.max, Math.max(s.min, n));
			} else if (s.type === "select") out[s.key] = s.options.some((o) => o.value === v) ? v : s.defaultValue;
			else out[s.key] = typeof v === "boolean" ? v : s.defaultValue;
		}
		const p = PRESETS[out.preset];
		if (p) for (const [k, v] of Object.entries(p)) {
			const d = SETTINGS.find((s) => s.key === k);
			if (d) out[k] = typeof v === "number" ? Math.min(d.max, Math.max(d.min, v)) : v;
		}
		return out;
	}

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cocteau-dreams/lib/font.mjs
	const cssFamily = (name) => {
		const s = String(name || "").trim();
		if (!s) return "";
		if (/^(serif|sans-serif|monospace|system-ui|cursive|fantasy|ui-\w+)$/i.test(s)) return s;
		return `"${s.replace(/\\/g, "\\\\").replace(/"/g, "\\\"")}"`;
	};
	function lyricFontStack(folium, theme = {}) {
		try {
			const resolved = folium?.theme?.resolveFontStack?.(theme);
			if (typeof resolved === "string" && resolved.trim()) return resolved;
		} catch {}
		const stack = [];
		if (theme?.fontFamily) stack.push(cssFamily(theme.fontFamily));
		if (Array.isArray(theme?.fontFamilyStack)) for (const name of theme.fontFamilyStack) {
			const family = cssFamily(name);
			if (family && !stack.includes(family)) stack.push(family);
		}
		if (theme?.fontStyle === "serif") stack.push("Georgia", "serif");
		else if (theme?.fontStyle === "mono") stack.push("ui-monospace", "monospace");
		else stack.push("Arial", "sans-serif");
		return stack.join(", ");
	}
	function lyricFontWeight(folium, theme = {}) {
		try {
			const weight = folium?.theme?.resolveFontWeight?.(theme, 700);
			if (Number.isFinite(weight)) return weight;
		} catch {}
		return Number.isFinite(theme?.fontWeight) ? theme.fontWeight : 700;
	}
	function loadLyricFont(doc, stack, weight = 700) {
		if (!doc?.fonts || !stack) return Promise.resolve(false);
		const spec = `${weight} 16px ${stack}`;
		try {
			if (doc.fonts.check(spec)) return Promise.resolve(true);
			const load = typeof doc.fonts.load === "function" ? doc.fonts.load(spec) : doc.fonts.ready;
			return Promise.resolve(load).then(() => doc.fonts.check(spec)).catch(() => false);
		} catch {
			return Promise.resolve(false);
		}
	}

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cocteau-dreams/lib/surface.mjs
	const color = (value) => {
		const text = String(value ?? "").trim(), hex = /^#([\da-f]{3}|[\da-f]{6})(?:[\da-f]{2})?$/i.exec(text);
		if (hex) {
			const h = hex[1].length === 3 ? [...hex[1]].map((x) => x + x).join("") : hex[1];
			return [
				0,
				2,
				4
			].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
		}
		const rgb = /^rgba?\(([^)]+)\)$/i.exec(text);
		if (!rgb) return null;
		const channels = rgb[1].trim().split(/[,\s/]+/).slice(0, 3).map((v) => parseFloat(v) / (v.endsWith("%") ? 100 : 255));
		return channels.length === 3 && channels.every(Number.isFinite) ? channels.map((v) => Math.max(0, Math.min(1, v))) : null;
	};
	const luminance = (rgb) => rgb.reduce((sum, v, i) => sum + (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4) * [
		.2126,
		.7152,
		.0722
	][i], 0);
	function hostSurfaceInk(theme = {}, surface = {}) {
		const background = color(surface.backdropColor ?? theme.backgroundColor) ?? [
			.04,
			.03,
			.08
		], bg = luminance(background);
		const light = bg > .18, preferred = color(theme.primaryColor);
		return {
			light,
			ink: preferred && (Math.max(bg, luminance(preferred)) + .05) / (Math.min(bg, luminance(preferred)) + .05) >= 4.5 ? preferred : light ? [
				.14,
				.11,
				.19
			] : [
				.96,
				.95,
				.98
			]
		};
	}

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cocteau-dreams/lib/fallback2d.mjs
	function mountFallback2D(folium, container, ctx, shared, reason) {
		const doc = container.ownerDocument || document;
		const getFont = () => {
			const th = ctx.getTheme?.() || {};
			return {
				stack: lyricFontStack(folium, th),
				weight: lyricFontWeight(folium, th)
			};
		};
		const initialFont = getFont();
		loadLyricFont(doc, initialFont.stack, initialFont.weight);
		folium.log?.warn?.(`cocteau-dreams: using the Canvas2D fallback (${reason})`);
		const root = doc.createElement("div");
		root.dataset.workshopCocteauFallback = "true";
		root.style.cssText = "position:absolute;inset:0;overflow:hidden;background:#0b0714;";
		const blur = doc.createElement("div");
		blur.style.cssText = "position:absolute;inset:-6%;background-size:cover;background-position:center;filter:blur(28px) brightness(.8) saturate(1.1);";
		const img = doc.createElement("img");
		img.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:contain;";
		const cv = doc.createElement("canvas");
		cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
		const text = doc.createElement("div");
		text.style.cssText = "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;padding:0 8%;text-align:center;line-height:1.25;color:#fff3ec;";
		[
			blur,
			img,
			cv,
			text
		].forEach((e) => root.appendChild(e));
		container.appendChild(root);
		const pal = fallbackPalette().colors.map((c) => c.map((v) => Math.round(v * 255)));
		const g = cv.getContext("2d");
		let W = 1;
		let H = 1;
		const lights = Array.from({ length: 70 }, (_, i) => ({
			x: Math.random(),
			y: Math.random(),
			vx: 0,
			vy: 0,
			r: 2 + Math.random() * 14,
			c: pal[i % pal.length],
			ph: Math.random() * 6.28
		}));
		let spans = [];
		let renderedIndex = -2;
		let coverUrl = null;
		const coverOn = () => ctx.getSettings().showCover !== false;
		const applyCover = () => {
			const on = coverOn();
			root.style.background = on ? "#0b0714" : "transparent";
			blur.style.display = on ? "" : "none";
			img.style.display = on && coverUrl ? "" : "none";
		};
		const setCover = () => {
			const url = shared?.coverUrl ?? ctx.getCoverUrl();
			if (url === coverUrl) return;
			coverUrl = url;
			if (url) {
				img.src = url;
				blur.style.backgroundImage = `url("${String(url).replace(/"/g, "%22")}")`;
				img.style.display = "";
			} else {
				img.removeAttribute("src");
				blur.style.backgroundImage = "none";
				img.style.display = "none";
			}
			applyCover();
		};
		const buildLine = (index) => {
			renderedIndex = index;
			text.replaceChildren();
			spans = [];
			const line = index >= 0 ? ctx.lines[index] : null;
			if (!line) return;
			ctx.getTheme?.();
			const face = getFont();
			const words = line.words?.length ? line.words : [{
				text: line.fullText,
				startTime: line.startTime,
				endTime: line.endTime
			}];
			const spaced = spaceTokens(words, line.fullText);
			const box = doc.createElement("div");
			box.style.cssText = `font-family:${face.stack};font-weight:${face.weight};font-size:${Math.round(Math.min(56, readingBounds(ctx, W, H).height * .085) * ctx.getDisplay().lyricsFontScale)}px;`;
			for (const [i, w] of words.entries()) {
				const s = doc.createElement("span");
				s.textContent = spaced[i].text;
				s.style.cssText = "white-space:pre-wrap;display:inline;";
				box.appendChild(s);
				spans.push({
					s,
					start: w.startTime,
					end: w.endTime
				});
			}
			text.appendChild(box);
		};
		const paintText = (t) => {
			const host = hostSurfaceInk(ctx.getTheme?.(), ctx.getSurface?.());
			text.style.color = !coverOn() && host.light ? `rgb(${host.ink.map((v) => Math.round(v * 255)).join(" ")})` : "#fff3ec";
			const idx = ctx.staticMode && ctx.staticLineIndex != null ? ctx.staticLineIndex : ctx.getLineIndex();
			if (idx !== renderedIndex) buildLine(idx);
			const showText = ctx.getDisplay().showText;
			for (const { s, start } of spans) {
				const p = showText ? smoothstep(start - .1, start + .4, ctx.staticMode ? 1e9 : t) : 0;
				s.style.opacity = String(p);
				s.style.filter = `blur(${((1 - p) * 6).toFixed(2)}px)`;
				s.style.textShadow = `0 0 ${10 + 14 * p}px rgba(${pal[3][0]},${pal[3][1]},${pal[3][2]},.7)`;
			}
		};
		const draw = (dt, t) => {
			g.globalCompositeOperation = "destination-out";
			g.fillStyle = "rgba(0,0,0,0.06)";
			g.fillRect(0, 0, W, H);
			g.globalCompositeOperation = "lighter";
			for (const l of lights) {
				l.vx += (Math.sin(l.y * 6 + t * .3 + l.ph) * .02 - l.vx) * .03;
				l.vy += (Math.cos(l.x * 6 - t * .25 + l.ph) * .02 - l.vy) * .03;
				l.x += l.vx * dt;
				l.y += l.vy * dt;
				if (l.x < -.1 || l.x > 1.1 || l.y < -.1 || l.y > 1.1) {
					l.x = Math.random();
					l.y = Math.random();
				}
				const rad = l.r * (W / 1280);
				const grad = g.createRadialGradient(l.x * W, l.y * H, 0, l.x * W, l.y * H, rad);
				grad.addColorStop(0, `rgba(${l.c[0]},${l.c[1]},${l.c[2]},0.5)`);
				grad.addColorStop(1, `rgba(${l.c[0]},${l.c[1]},${l.c[2]},0)`);
				g.fillStyle = grad;
				g.fillRect(l.x * W - rad, l.y * H - rad, rad * 2, rad * 2);
			}
		};
		let t = 0;
		let last = 0;
		const offs = [
			ctx.onResize(({ width, height }) => {
				W = cv.width = Math.max(2, Math.floor(width));
				H = cv.height = Math.max(2, Math.floor(height));
				placeReadingLayer(text, readingBounds(ctx, W, H));
				renderedIndex = -2;
			}),
			ctx.onFrame((ts) => {
				const dt = last ? clamp((ts - last) / 1e3, 0, .05) : .016;
				last = ts;
				if (!(ctx.isPaused() || ctx.staticMode)) {
					t += dt;
					draw(dt, t);
				}
				paintText(ctx.lyricTime.get());
			}),
			ctx.onChange(() => {
				setCover();
				applyCover();
				paintText(ctx.lyricTime.get());
			}),
			ctx.onChange?.(() => {
				renderedIndex = -2;
				const f = getFont();
				loadLyricFont(doc, f.stack, f.weight).then(() => paintText(ctx.lyricTime.get()));
			}),
			shared?.on?.(setCover)
		];
		setCover();
		applyCover();
		paintText(ctx.lyricTime.get());
		return () => {
			offs.forEach((o) => {
				try {
					o?.();
				} catch {}
			});
			root.remove();
		};
	}

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cocteau-dreams/lib/mount.mjs
	const VERSION = "1.0.2";
	const LOG = "cocteau-dreams:";
	const easeOutCubic = (u) => 1 - (1 - clamp(u, 0, 1)) ** 3;
	const defaultCreate = (canvas, opts) => new CocteauRenderer(canvas, opts);
	function mountCocteau(folium, container, ctx, shared, deps = {}) {
		const doc = container.ownerDocument || document;
		const initialTheme = ctx.getTheme?.() || {};
		const initialFontStack = lyricFontStack(folium, initialTheme);
		const initialFontWeight = lyricFontWeight(folium, initialTheme);
		const fontReady = loadLyricFont(doc, initialFontStack, initialFontWeight);
		const win = doc.defaultView || globalThis;
		const log = folium.log || {};
		const fallbackMount = deps.mountFallback || mountFallback2D;
		let S = readSettings(ctx.getSettings());
		const root = doc.createElement("div");
		root.style.cssText = "position:absolute;inset:0;overflow:hidden;background:#0b0714;";
		const backdrop = doc.createElement("div");
		backdrop.style.cssText = "position:absolute;inset:0;display:none;";
		const bdBlur = doc.createElement("div");
		bdBlur.style.cssText = "position:absolute;inset:-6%;background-size:cover;background-position:center;filter:blur(28px) brightness(.8) saturate(1.1);";
		const bdImg = doc.createElement("img");
		bdImg.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:contain;";
		backdrop.appendChild(bdBlur);
		backdrop.appendChild(bdImg);
		const canvas = doc.createElement("canvas");
		canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;";
		root.appendChild(backdrop);
		root.appendChild(canvas);
		container.appendChild(root);
		const sim = new ParticleSystem(hashString(ctx.seed ?? ctx.song?.id ?? "cocteau-dreams"));
		sim.alloc(S.particles);
		let renderer;
		try {
			renderer = (deps.createRenderer || defaultCreate)(canvas, { maxParticles: sim.n });
		} catch (e) {
			log.error?.(`${LOG} WebGL2 renderer failed: ${e && e.message ? e.message : e}`);
			root.remove();
			return fallbackMount(folium, container, ctx, shared, String(e && e.message ? e.message : e));
		}
		log.info?.(`${LOG} WebGL2 ready, GPU ${renderer.info().gpu}`);
		const env = new AudioEnv();
		const director = new Director(hashString(ctx.seed ?? "hlv"));
		const motion = new TextMotion();
		const aIn = {
			power: 0,
			bands: null
		};
		let palette = fallbackPalette();
		const palU = paletteToUniform(palette);
		let cssCover = false;
		let cssFallbackActive = null;
		let pbuf = new Float32Array(Math.max(1, sim.n) * 7);
		const mask = doc.createElement("canvas");
		const mctx = mask.getContext("2d", { willReadFrequently: true });
		let mw = 1280;
		let mh = 720;
		let cssW = 0;
		let cssH = 0;
		let reading = {
			left: 0,
			top: 0,
			width: 1,
			height: 1
		};
		let current = null;
		let curIndex = -2;
		let out1 = 0;
		let animT = 0;
		let lastTs = 0;
		let lastLt = 0;
		let dirty = true;
		let warmed = false;
		let disposed = false;
		let failed = false;
		const kin = {
			zoom: 1,
			x: 0,
			y: 0,
			boost: 0,
			px: .5,
			py: .5
		};
		let wantBorder = false;
		let coverToken = 0;
		let lastCoverUrl;
		let warnedLowRes = false;
		const scene = { opts: {
			intensity: 1,
			variation: .6,
			mult: {
				warp: 1,
				half: 1,
				meta: 1
			}
		} };
		const frame = {
			particles: pbuf,
			particleCount: 0,
			dt: 0,
			time: 0,
			lyric: 0,
			scene: null,
			cam: [0, 0],
			palette: palU,
			balls: director.balls,
			ballCount: director.ballCount
		};
		const stats = {
			border: null,
			frames: 0,
			acc: 0,
			cpu: 0,
			el: null,
			fps: 0
		};
		const theme = () => ctx.getTheme?.() || {};
		const fontCss = (px) => {
			const th = theme();
			return `${lyricFontWeight(folium, th)} ${px}px ${lyricFontStack(folium, th)}`;
		};
		const measure = (txt, px) => {
			mctx.font = fontCss(px);
			return mctx.measureText(txt).width;
		};
		const glyphBudget = () => clamp(sim.n * .55, 150, 2e4);
		function buildLine(index) {
			const line = ctx.lines[index];
			if (!line) return null;
			const words = line.words && line.words.length ? line.words : [{
				text: line.fullText,
				startTime: line.startTime,
				endTime: line.endTime
			}];
			const tokens = spaceTokens(words, line.fullText);
			const basePx = mh * .085 * S.textSize * (ctx.getDisplay().lyricsFontScale || 1);
			const isDots = /^[\s\u2022\u00b7\u25cf\u25cb\u25e6\u2026.*\-]+$/.test(line.fullText || "");
			const lay = pickLayout(index, isDots ? 0 : S.layoutVariety);
			const layout = layoutLine(tokens, {
				measure,
				maxWidth: mw * lay.width,
				maxHeight: mh * lay.height,
				basePx: basePx * lay.scale,
				maxLines: lay.maxLines
			});
			const placed = placeLayout(layout, mw, mh, lay);
			drawMask(mctx, placed, layout, mw, mh, fontCss, lay.angle);
			const data = mctx.getImageData(0, 0, mw, mh).data;
			const targets = sampleTargets(data, mw, mh, glyphBudget(), sim.rng);
			const times = /* @__PURE__ */ new Float32Array(512);
			const endAll = line.endTime;
			for (let i = 0; i < 256; i++) {
				const w = words[Math.min(i, words.length - 1)];
				times[i * 2] = i < words.length ? w.startTime : endAll;
				times[i * 2 + 1] = i < words.length ? w.endTime : endAll;
			}
			const centers = [];
			for (const pl of placed) for (const tk of pl.tokens) {
				const dx = tk.x + tk.w / 2 - mw / 2;
				const dy = pl.baseline - layout.px * .35 - mh / 2;
				const ca = Math.cos(lay.angle);
				const sa = Math.sin(lay.angle);
				centers[tk.idx] = [(mw / 2 + dx * ca - dy * sa) / mw, (mh / 2 + dx * sa + dy * ca) / mh];
			}
			let bx0 = 1;
			let by0 = 1;
			let bx1 = 0;
			let by1 = 0;
			const cA = Math.cos(lay.angle);
			const sA = Math.sin(lay.angle);
			for (const pl of placed) for (const tk of pl.tokens) for (const [x, y] of [
				[tk.x, pl.baseline - layout.px * .86],
				[tk.x + tk.w, pl.baseline - layout.px * .86],
				[tk.x, pl.baseline + layout.px * .28],
				[tk.x + tk.w, pl.baseline + layout.px * .28]
			]) {
				const dx = x - mw / 2;
				const dy = y - mh / 2;
				const rx = (mw / 2 + dx * cA - dy * sA) / mw;
				const ry = (mh / 2 + dx * sA + dy * cA) / mh;
				bx0 = Math.min(bx0, rx);
				bx1 = Math.max(bx1, rx);
				by0 = Math.min(by0, ry);
				by1 = Math.max(by1, ry);
			}
			return {
				index,
				line,
				words,
				times,
				targets,
				centers,
				bbox: [
					bx0,
					by0,
					bx1,
					by1
				]
			};
		}
		function setLine(index) {
			curIndex = index;
			current = index >= 0 ? buildLine(index) : null;
			renderer.pushMask(current ? mask : null, current ? current.times : null);
			out1 = 0;
			sim.setTargets(current ? current.targets : null, current ? current.times : null, glyphBudget());
		}
		function rebuildCurrent() {
			if (disposed || failed || curIndex < 0) return;
			current = buildLine(curIndex);
			renderer.replaceMask(current ? mask : null, current ? current.times : null);
			sim.setTargets(current ? current.targets : null, current ? current.times : null, glyphBudget());
			dirty = true;
		}
		function applySize() {
			if (disposed || failed || !cssW || !cssH) return;
			const dpr = Math.min(clamp(win.devicePixelRatio || 1, 1, 3), ctx.getSurface().dprLimit);
			const k = Math.min(dpr * S.renderScale, Math.sqrt(3e6 / Math.max(1, cssW * cssH)));
			renderer.resize(cssW * k, cssH * k, cssW, S.trailScale);
			renderer.clearOutgoing();
			reading = readingBounds(ctx, cssW, cssH);
			frame.readingRect = [
				reading.left / cssW,
				1 - (reading.top + reading.height) / cssH,
				reading.width / cssW,
				reading.height / cssH
			];
			mw = clamp(Math.round(reading.width * dpr * .75), 640, 1920);
			mh = Math.max(2, Math.round(mw * reading.height / reading.width));
			mask.width = mw;
			mask.height = mh;
			rebuildCurrent();
			dirty = true;
		}
		function applyCoverVisibility() {
			root.style.background = S.showCover ? "#0b0714" : "transparent";
			backdrop.style.display = S.showCover && cssCover ? "block" : "none";
			bdImg.style.objectFit = S.fit;
			bdImg.style.filter = `brightness(${S.brightness})`;
			dirty = true;
		}
		function showCssCover(url) {
			bdBlur.style.backgroundImage = `url("${String(url).replace(/"/g, "%22")}")`;
			bdImg.src = url;
			cssCover = true;
			applyCoverVisibility();
		}
		async function reloadCover() {
			if (disposed || failed) return;
			const url = shared && shared.coverUrl || ctx.getCoverUrl();
			if (url === lastCoverUrl) return;
			lastCoverUrl = url;
			const tok = ++coverToken;
			const res = url ? await loadCover(doc, url) : null;
			if (disposed || failed || tok !== coverToken) return;
			cssCover = false;
			applyCoverVisibility();
			let pal = null;
			if (!res) {
				renderer.setCover(null);
				if (url) log.warn?.(`${LOG} cover could not be loaded (${url}); using the generated backdrop`);
			} else if (res.tainted) {
				renderer.setCover(null);
				showCssCover(url);
			} else try {
				const info = renderer.setCover(res.img);
				pal = paletteFromImage(doc, res.img);
				if (!warnedLowRes && Math.min(info.w, info.h) < 640) {
					warnedLowRes = true;
					log.warn?.(`${LOG} the cover is only ${info.w}x${info.h}. Use the command "choose a high-resolution cover" for a sharper backdrop.`);
				}
			} catch (e) {
				log.warn?.(`${LOG} cover texture failed (${e && e.message}); showing it with CSS`);
				renderer.setCover(null);
				showCssCover(url);
			}
			palette = pal || fallbackPalette();
			paletteToUniform(palette, palU);
			dirty = true;
		}
		function simParams(lt) {
			return {
				aspect: cssW / Math.max(1, cssH),
				flow: S.flow,
				lead: .9,
				lyric: lt,
				textScale: motion.scale * kin.zoom,
				textOffX: motion.offX + kin.x,
				textOffY: motion.offY + kin.y,
				pivotX: kin.px,
				pivotY: kin.py
			};
		}
		function fill(dt, lt) {
			const sceneOut = director.out;
			const halfLife = .15 + S.trailLength * 3;
			frame.particleCount = sim.write(pbuf, palette.colors, {
				dt,
				cam: director.cam,
				hueShift: sceneOut.hue * .8,
				lightGain: S.lightGain,
				lightSize: S.lightSize,
				decayHalfLife: halfLife,
				env
			});
			for (let i = 0; i < frame.particleCount; i++) {
				const j = i * 7;
				pbuf[j] = (reading.left + pbuf[j] * reading.width) / cssW;
				pbuf[j + 1] = (reading.top + pbuf[j + 1] * reading.height) / cssH;
				pbuf[j + 2] *= reading.width / cssW;
			}
			frame.dt = dt;
			frame.time = animT;
			frame.lyric = lt;
			frame.decayHalfLife = halfLife;
			frame.flow = S.flow;
			frame.trailZoom = 8e-4 * (.5 + env.energy);
			frame.bass = env.bass;
			frame.mid = env.mid;
			frame.beat = env.beat;
			frame.energy = env.energy;
			frame.scene = sceneOut;
			frame.cam = director.cam;
			frame.textOffX = motion.offX + kin.x;
			frame.textOffY = motion.offY + kin.y;
			frame.tiltX = motion.tiltX;
			frame.tiltY = motion.tiltY;
			frame.textScale = motion.scale * kin.zoom;
			frame.zoomBoost = kin.boost;
			frame.pivotX = kin.px;
			frame.pivotY = 1 - kin.py;
			frame.acid = sceneOut.acid;
			frame.lyricFluid = S.lyricFluid;
			frame.lyricBlend = S.lyricBlend;
			frame.blob = sceneOut.blob;
			frame.bandMix = S.extrudeBands;
			frame.shard = S.sparks;
			frame.ribbons = S.ribbons;
			frame.ribbonMatch = S.ribbonMatch ? 1 : 0;
			frame.extDirX = director.cam[0] * .7 + .35;
			frame.extDirY = director.cam[1] * .7 - .2;
			frame.extrude = .01 * S.extrusion * (1 + env.bass * .8);
			frame.depthLayers = S.depthLayers;
			frame.fit = S.fit === "cover" ? 1 : 0;
			frame.transparent = !S.showCover || cssCover;
			const host = hostSurfaceInk(theme(), ctx.getSurface());
			frame.hostLight = host.light;
			frame.hostInk = host.ink;
			frame.brightness = S.brightness;
			frame.halfCell = 7;
			frame.grain = S.grain;
			frame.bloom = 1;
			frame.trailGain = 1;
		}
		/**
		* Cocteau Dreams camera: every line settles in (0.95 -> 1) and then keeps zooming in (+10%) while it
		* is sung, with a small per-line parallax drift; the backdrop follows a little. Eased with
		* easeOutCubic and smoothed in time, so a line change never jumps.
		*/
		function updateKinetics(dt, lt) {
			const L = current && current.line;
			let z = 1;
			let px = 0;
			let py = 0;
			let pvx = .5;
			let pvy = .5;
			let kPunch = 0;
			let wordC = null;
			if (L) {
				const dur = Math.max(.5, L.endTime - L.startTime);
				const p = ctx.staticMode ? 1 : clamp((lt - L.startTime) / dur, 0, 1);
				const enter = easeOutCubic((lt - L.startTime + .25) / .7);
				const punch = Math.abs(Math.sin((curIndex + 1) * 12.9898) * 43758.5453 % 1) < .2 && !ctx.staticMode ? Math.sin(Math.PI * p) ** 1.5 : 0;
				z = (.95 + .05 * enter) * (1 + .1 * easeOutCubic(p)) * (1 + .55 * punch);
				px = Math.sin(curIndex * 2.399 + animT * .23) * .01 * (p - .5);
				py = Math.cos(curIndex * 1.7 + animT * .19) * .008 * (p - .5);
				if (punch > 0 && current.centers) {
					let a = 0;
					for (let i = 0; i < current.words.length; i++) if (current.words[i].startTime <= lt) a = i;
					const c = current.centers[a];
					if (c) {
						const k = clamp(punch * 2, 0, 1);
						pvx = .5 + (c[0] - .5) * k;
						pvy = .5 + (c[1] - .5) * k;
						kPunch = k;
						wordC = c;
					}
				}
				if (current.bbox) {
					const o = safeFrame({
						bbox: current.bbox,
						scale: z * motion.scale,
						pivot: [pvx, pvy],
						off: [px, py],
						punch: kPunch,
						wordC
					});
					px = o[0];
					py = o[1];
				}
			}
			const k = dt > 0 ? 7 : 0;
			kin.zoom = damp(kin.zoom, z, k, dt || 1);
			kin.x = damp(kin.x, px, k, dt || 1);
			kin.y = damp(kin.y, py, k, dt || 1);
			kin.px = damp(kin.px, pvx, 5, dt || 1);
			kin.py = damp(kin.py, pvy, 5, dt || 1);
			if (dt <= 0) {
				kin.zoom = z;
				kin.x = px;
				kin.y = py;
				kin.px = pvx;
				kin.py = pvy;
			}
			kin.boost = (Math.min(kin.zoom, 1.45) - 1) * 2.6;
		}
		function wordsStartedFraction(lt) {
			if (!current) return 0;
			const w = current.words;
			let n = 0;
			for (let i = 0; i < w.length; i++) if (w[i].startTime <= lt) n++;
			return n / Math.max(1, w.length);
		}
		function lyricTimeNow() {
			if (ctx.staticMode) {
				const i = ctx.staticLineIndex;
				const line = i != null && i >= 0 ? ctx.lines[i] : null;
				return line ? line.endTime + .01 : 0;
			}
			return ctx.lyricTime.get();
		}
		function warm(lt) {
			const h = 1 / 30;
			let tt = animT;
			for (let k = 0; k < 48; k++) {
				tt += h;
				sim.step(h, tt, env, simParams(lt));
				fill(h, lt);
				frame.time = tt;
				renderer.stepTrails(frame);
			}
		}
		function bail(reason) {
			if (failed) return;
			failed = true;
			log.error?.(`${LOG} ${reason}; switching to the Canvas2D fallback`);
			try {
				renderer.dispose();
			} catch {}
			root.remove();
			cssFallbackActive = fallbackMount(folium, container, ctx, shared, reason);
		}
		function render(stepDt, live) {
			animT += stepDt;
			const lt = lyricTimeNow();
			if (live && warmed && (lt < lastLt - .05 || lt - lastLt > 2.5)) {
				renderer.clearTrails();
				renderer.clearOutgoing();
				warm(lt);
			}
			lastLt = lt;
			const idx = ctx.staticMode && ctx.staticLineIndex != null ? ctx.staticLineIndex : ctx.getLineIndex();
			const lineChanged = idx !== curIndex;
			if (lineChanged) setLine(idx);
			if (stepDt > 0) {
				aIn.power = ctx.audio.getPower();
				aIn.bands = ctx.audio.getBands();
				env.update(aIn, stepDt, animT);
			}
			scene.opts.intensity = S.intensity;
			scene.opts.variation = S.variation;
			const m = scene.opts.mult;
			m.warp = S.fluid;
			m.half = S.halftone;
			m.meta = S.metaballs;
			director.update(stepDt, env, scene.opts, lineChanged && stepDt > 0, cssW / Math.max(1, cssH));
			motion.update(stepDt, animT, env, director.cam, S.soundMotion);
			updateKinetics(stepDt, lt);
			sim.step(stepDt, animT, env, simParams(lt));
			if (stepDt > 0 && renderer.maskOn[1]) out1 = Math.min(1, out1 + stepDt / .95);
			const showText = ctx.getDisplay().showText;
			fill(stepDt, lt);
			frame.mask0On = showText;
			frame.mask1On = showText && out1 < 1;
			frame.out0 = 0;
			frame.out1 = Math.pow(out1, .75);
			frame.glow0 = wordsStartedFraction(lt);
			frame.glow1 = 1;
			if (!warmed) {
				warmed = true;
				warm(lt);
				fill(stepDt, lt);
			}
			renderer.stepTrails(frame);
			renderer.composite(frame);
			canvas.dataset.rendererPainted = "true";
			if (wantBorder && S.showStats) {
				wantBorder = false;
				stats.border = renderer.borderStats();
			}
		}
		function tick(ts) {
			if (disposed || failed || !cssW) return;
			if (renderer.lost) {
				bail("WebGL context lost");
				return;
			}
			const dtRaw = lastTs ? clamp((ts - lastTs) / 1e3, 0, .1) : 1 / 60;
			lastTs = ts;
			const paused = ctx.isPaused() || ctx.staticMode;
			if (paused && !dirty) return;
			const live = !paused;
			const t0 = win.performance ? win.performance.now() : 0;
			try {
				render(live ? Math.min(dtRaw, .05) : 0, live);
			} catch (e) {
				bail(`render error: ${e && e.message ? e.message : e}`);
				return;
			}
			dirty = false;
			if (live) {
				stats.frames++;
				stats.acc += dtRaw;
				stats.cpu += (win.performance ? win.performance.now() : 0) - t0;
			}
		}
		function updateStats() {
			if (failed) return;
			if (!S.showStats) {
				if (stats.el) {
					stats.el.remove();
					stats.el = null;
				}
				return;
			}
			wantBorder = true;
			dirty = dirty || ctx.isPaused();
			if (!stats.el) {
				stats.el = doc.createElement("div");
				stats.el.style.cssText = "position:absolute;left:8px;bottom:8px;padding:4px 8px;font:11px/1.4 monospace;color:#fff;background:rgba(0,0,0,.55);border-radius:4px;white-space:pre;pointer-events:none;";
				root.appendChild(stats.el);
			}
			if (stats.acc > 0) stats.fps = stats.frames / stats.acc;
			const mem = win.performance && win.performance.memory ? `${(win.performance.memory.usedJSHeapSize / 1048576).toFixed(0)} MB JS heap` : "heap n/a";
			const i = renderer.info();
			stats.el.textContent = `Cocteau Dreams ${VERSION} · Folia ${folium.host?.folia ?? "?"}\n${stats.fps.toFixed(1)} fps  cpu ${(stats.frames ? stats.cpu / stats.frames : 0).toFixed(2)} ms/frame\n` + (stats.border ? `border luma ${stats.border.luma.toFixed(3)}  alpha ${stats.border.alpha.toFixed(3)}  cover ${S.showCover ? "on" : "off"}\n` : "") + `${sim.n} particles (${sim.glyphCount} on glyphs)  ${mem}\ncanvas ${i.canvas}  trail ${i.trail}\ncover ${i.cover}  scene #${director.index}\n${i.gpu}`;
			stats.frames = 0;
			stats.acc = 0;
			stats.cpu = 0;
		}
		const offs = [];
		offs.push(ctx.onResize(({ width, height }) => {
			cssW = width;
			cssH = height;
			applySize();
		}));
		offs.push(ctx.onFrame(tick));
		offs.push(ctx.onChange(() => {
			if (failed) return;
			const prev = S;
			S = readSettings(ctx.getSettings());
			if (S.particles !== prev.particles) {
				sim.alloc(S.particles);
				pbuf = new Float32Array(Math.max(1, sim.n) * 7);
				frame.particles = pbuf;
				renderer.setParticleCapacity(sim.n);
				if (curIndex >= 0) sim.setTargets(current ? current.targets : null, current ? current.times : null, glyphBudget());
			}
			if (S.renderScale !== prev.renderScale || S.trailScale !== prev.trailScale) applySize();
			else if (S.textSize !== prev.textSize || S.particles !== prev.particles) rebuildCurrent();
			if (S.showStats !== prev.showStats) updateStats();
			if (S.showCover !== prev.showCover || S.fit !== prev.fit || S.brightness !== prev.brightness) applyCoverVisibility();
			lastCoverUrl === (shared && shared.coverUrl || ctx.getCoverUrl()) || reloadCover();
			dirty = true;
		}));
		let lastFontSignature = `${initialFontStack}|${initialFontWeight}`;
		offs.push(ctx.onChange(() => {
			const th = theme();
			const stack = lyricFontStack(folium, th);
			const weight = lyricFontWeight(folium, th);
			const signature = `${stack}|${weight}`;
			if (signature !== lastFontSignature) {
				lastFontSignature = signature;
				loadLyricFont(doc, stack, weight).then(() => {
					if (!disposed) {
						rebuildCurrent();
						dirty = true;
					}
				});
			}
			dirty = true;
		}));
		if (shared && shared.on) offs.push(shared.on(() => reloadCover()));
		fontReady.then(() => {
			if (!disposed) {
				rebuildCurrent();
				ctx.requestFrame?.();
			}
		});
		offs.push(ctx.every(500, updateStats));
		applyCoverVisibility();
		reloadCover();
		return () => {
			disposed = true;
			offs.forEach((o) => {
				try {
					o && o();
				} catch {}
			});
			if (cssFallbackActive) {
				try {
					cssFallbackActive();
				} catch {}
				return;
			}
			if (!failed) try {
				renderer.dispose();
			} catch {}
			root.remove();
		};
	}

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cocteau-dreams/client.mjs
	const MOD_ID = "cocteau-dreams";
	const BRAND = "Cocteau Dreams";
	const GRANT_KEY = "coverGrant";
	function createShared() {
		const listeners = /* @__PURE__ */ new Set();
		const shared = {
			coverUrl: null,
			on(fn) {
				listeners.add(fn);
				return () => listeners.delete(fn);
			},
			setCover(url) {
				shared.coverUrl = url || null;
				listeners.forEach((f) => f());
			}
		};
		return shared;
	}
	function activate(folium) {
		const shared = createShared();
		const warn = (what, e) => folium.log?.warn?.(`${MOD_ID}: ${what}: ${e && e.message}`);
		let queue = Promise.resolve();
		const serial = (job) => {
			const run = queue.then(job);
			queue = run.catch(() => {});
			return run;
		};
		const release = async (grantId) => {
			if (!grantId) return;
			try {
				await folium.ui.releaseFile(grantId);
			} catch (e) {
				warn("could not release a cover file grant", e);
			}
		};
		folium.registries.visualizers.register({
			id: "lyric",
			label: {
				en: BRAND,
				es: BRAND
			},
			order: 440,
			mount: (container, ctx) => mountCocteau(folium, container, ctx, shared),
			settings: SETTINGS,
			hostLayers: {
				background: false,
				subtitles: true
			}
		});
		folium.registries.commands.register({
			id: "pick-cover",
			label: {
				en: `${BRAND}: choose a high-resolution cover…`,
				es: `${BRAND}: elegir portada en alta resolución…`
			},
			description: {
				en: "Pick an image to use instead of the song cover (its colours always apply; turn on Show cover to see it).",
				es: "Elegí una imagen en lugar de la portada (sus colores se aplican siempre; activá Mostrar portada para verla)."
			},
			run: async () => {
				const f = await folium.ui.pickFile({
					accept: "image",
					persist: true
				});
				if (!f) return { message: "Cancelled" };
				return serial(async () => {
					let oldId;
					try {
						oldId = await folium.storage.get(GRANT_KEY);
						if (f.grantId) await folium.storage.set(GRANT_KEY, f.grantId);
						else await folium.storage.delete(GRANT_KEY);
					} catch (e) {
						if (f.grantId !== oldId) await release(f.grantId);
						throw e;
					}
					shared.setCover(f.url);
					if (oldId !== f.grantId) await release(oldId);
					return { message: `Cover set: ${f.name}` };
				});
			}
		});
		folium.registries.commands.register({
			id: "clear-cover",
			label: {
				en: `${BRAND}: use the song cover again`,
				es: `${BRAND}: volver a la portada de la canción`
			},
			description: {
				en: "Go back to the song cover (visible with Show cover on).",
				es: "Vuelve a la portada de la canción (visible con Mostrar portada activado)."
			},
			run: () => serial(async () => {
				const oldId = await folium.storage.get(GRANT_KEY);
				await folium.storage.delete(GRANT_KEY);
				shared.setCover(null);
				await release(oldId);
				return { message: "Using the song cover" };
			})
		});
		if (folium.env && folium.env.context === "main") serial(async () => {
			const gid = await folium.storage.get(GRANT_KEY);
			if (!gid) return;
			const f = await folium.ui.restoreFile(gid);
			if (f) shared.setCover(f.url);
			else await folium.storage.delete(GRANT_KEY);
		}).catch((e) => warn("could not restore the chosen cover", e));
	}

//#endregion
exports.createShared = createShared;
exports.default = activate;
return exports;
})({});
return ReviewedStage.default;
}
