import {tingyuFontWeight} from './lyricFont';
import * as THREE from 'three';
import { stellarCues } from './zhaixingTiming';
import { createFocusPicker } from './zhaixingFocus';
import type { LumiereSongInput } from './lyricStage';
import { lyricFontStack } from './lyricFont';
import type { GalaxySettings } from './zhaixingSettings';

type Line = LumiereSongInput['lines'][number];
type KeywordRange = { startOffset: number; endOffset: number; color: string };
const face = 'Georgia, "Noto Serif SC", "Source Han Serif SC", "Songti SC", SimSun, "Zilux2 Sans SC", serif';

const parseHex = (value: string): [number, number, number] | null => {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value ?? '').trim());
  if (!match) return null;
  const body = match[1].length === 3 ? [...match[1]].map((c) => c + c).join('') : match[1];
  return [parseInt(body.slice(0, 2), 16), parseInt(body.slice(2, 4), 16), parseInt(body.slice(4, 6), 16)];
};

const random = (i: number) => {
  const a = Math.sin(i * 37.177 + 98.1) * 47635.172;
  return a - Math.floor(a);
};
type Lighting = {
  readingFrame: THREE.IUniform<THREE.Vector4>;
  surfaceSize: THREE.IUniform<THREE.Vector2>;
  gas: THREE.IUniform<THREE.Vector3>;
  heart: THREE.IUniform<THREE.Vector3>;
  time: THREE.IUniform<number>;
  pixel: THREE.IUniform<number>;
  pulse: THREE.IUniform<number>;
  wave: THREE.IUniform<THREE.Vector2>;
  beacon: THREE.IUniform<THREE.Vector3>;
};

// position 是字内坐标（em），不是屏幕位置。每个字的光核、笔画与星尘共享同一条极坐标轨迹。
const vertex = `
attribute vec4 slot;
attribute vec3 mote;
attribute vec2 styleSeed;
attribute vec4 keywordTint;
uniform float flight,leave,angle,radius,em,time,clock,pixel,tilt;
uniform vec4 readingFrame;
uniform bool still;
uniform float reveal;
uniform vec3 gas,heart,rim;
varying vec3 stroke;
varying vec2 vUv;
varying vec3 tint;
varying float intensity;
varying float kind;
// 轨迹两端的速度和加速度均为零。靠近银心时多走角度，远端沿切线减速。
float ease(float x){
  x=clamp(x,0.,1.);
  return x*x*x*(10.+x*(6.*x-15.));
}
void main(){
  kind=mote.z;
  bool caption=slot.w<0.;
  float age=clock-slot.z;
  if(age < -flight || (still && age<0.)){
    gl_Position=vec4(2.,2.,2.,1.);
    gl_PointSize=1.;
    return;
  }
  float tail=kind==2. ? mote.x : 0.;
  float lag=.172*tail;
  float focus=styleSeed.x;
  float variant=styleSeed.y;
  float duration=min(reveal*(1.+focus*.12),max(235.,slot.w*1.26+135.));
  float early=min(.19*flight,.29*duration);
  float arrival=(flight+age-lag*flight)/(flight-early);
  float depart=leave+.255-.198*slot.y-lag;
  float fly=still||caption ? 1. : ease(arrival);
  float fall=still||caption ? 0. : ease(depart/.705);
  float target=slot.x*em/radius;
  // 进场沿内侧旋臂掠过已唱出的字，退场从另一头卷入银心。
  float approach=fly*(.9+.1*fly);
  float arc=mix(mix(-2.84,target,approach),2.84,fall*(1.09-.09*fall));
  float orbit=fly*(.94+.06*fly)*(1.-fall*(1.18-.18*fall));
  float a=angle+arc;
  vec3 radial=vec3(sin(a),0.,cos(a));
  vec3 tangent=vec3(cos(a),0.,-sin(a));
  vec3 up=vec3(0.,cos(tilt),0.)-radial*sin(tilt);
  vec3 normal=radial*cos(tilt)+vec3(0.,sin(tilt),0.);
  float beat=caption||still ? 0. : exp(-pow(abs(age/max(120.,slot.w)-.38)*1.95,2.));
  float spark=mote.x*6.283+time*(.46+mote.y);
  float pulse=sin(spark)*.5+.5;
  float lift=sin(orbit*3.14159);
  float altitude=.055*orbit+.069*lift+.004*orbit*sin(4.*arc+time*.72);
  altitude+=em*orbit*(.11*focus+.043*sin(5.*slot.y+.2)+.035*beat);
  vec3 origin=radial*radius*(.047+.953*orbit)+vec3(0.,altitude,0.);
  // 先按音节抵达，再由两股星尘沿笔画归位。快句缩短收束，保留下一拍的可读性。
  float phase=still ? step(0.,age) : .425+(age-lag*flight)/duration;
  float seed=kind==0. ? mote.x-.5 : 0.;
  float sweep=mix(-position.y,position.x,variant);
  float delay=seed*.19+.21*sweep;
  float opening=smoothstep(.015,.73,phase-delay);
  float closing=ease((depart-delay*.16)/.186);
  if(caption){
    opening=ease((age+52.)/320.);
    closing=ease((leave+.17)/.16);
  }
  if(still){
    opening=step(0.,age);
    closing=0.;
  }
  float bloom=opening*(1.-closing);
  vec3 p=position;
  // 字面在原地由流光逐笔显出，避免整块字面缩放。粒子独立绕字心旋入。
  stroke=vec3(phase,sweep,focus);
  #ifdef STARDUST
    float curl=sin(bloom*3.14159);
    float turn=(1.-bloom)*(1.2+variant*2.4)*sign(variant-.5);
    vec2 lane=vec2(cos(turn),sin(turn));
    vec2 spiral=mat2(lane.x,lane.y,-lane.y,lane.x)*position.xy;
    p.xy=mix(spiral,position.xy,bloom)*sqrt(bloom);
    p.xy+=curl*(vec2(seed*.47,.12*sin(spark+turn))+.13*lane);
    p.x+=.37*closing;
    p.z=p.z*bloom+curl*.31*cos(spark+turn);
  #endif
  vec3 world=origin+em*(tangent*p.x+up*p.y+normal*p.z);
  vUv=uv;
  intensity=1.;
  #ifdef STARDUST
    float converge=1.-bloom;
    float forming=sin(3.14159*clamp(phase,0.,1.));
    float settle=smoothstep(.57,1.,phase);
    float pointSize=.86+1.37*mote.y;
    float shine=.55+.44*pulse;
    if(kind==1.){
      world=origin;
      pointSize=19.+12.*lift+forming*(12.+focus*11.);
      intensity=(1.-smoothstep(.08,.61,phase)*(1.-closing))*1.12;
    }else if(kind==2.){
      float drift=(mote.y-.5)*tail;
      world=origin+(.013+.011*lift)*drift*(up+normal*sin(7.*arc+13.*mote.y));
      pointSize=1.65+2.15*mote.y;
      intensity=(1.-tail)*(1.-tail)*converge*(.32+1.43*lift);
    }else if(kind==4.){
      // 重点词下方的微型星轨，流星逐字点亮后只留几颗星。
      float pass=exp(-pow(abs(phase*1.9-.42-mote.x)*6.,2.));
      float dotStar=step(.985,mote.y);
      pointSize=1.75+2.8*pass+dotStar*(9.+5.*pulse);
      intensity=bloom*(.23+.65*pass+dotStar*.8)*smoothstep(.22,.67,phase);
    }else if(kind==3.){
      world+=normal*(.022+.08*beat)*sin(spark);
      pointSize=1.3+8.*pow(mote.y,8.);
      intensity=(.12+.38*beat+.42*focus*beat+.28*forming)*bloom*pulse;
    }else{
      intensity=shine*(.38+.34*beat+.69*forming)*bloom;
      pointSize+=.43*beat+forming*.46;
      intensity*=1.-settle*.32;
      intensity*=min(1.,em*12.);
    }
    tint=mix(mix(gas,heart,mote.y),vec3(1.),.29+.27*beat);
    tint=mix(tint,mix(heart,vec3(1.),.14),focus*.77);
    if(kind==4.) tint=heart;
    if(kind==2.) tint=mix(heart,gas,smoothstep(.04,.53,tail));
    if(keywordTint.a>.5) tint=keywordTint.rgb*(.95+.16*pulse);
    intensity*=smoothstep(.003,.15,orbit);
    if(still) intensity=kind==0. ? .48*bloom : 0.;
    gl_PointSize=max(1.,pixel*pointSize*1.78/max(.49,-(viewMatrix*vec4(world,1.)).z));
  #else
    intensity=caption ? bloom : 1.-smoothstep(.05,.95,closing);
    vec3 pearl=mix(vec3(.98,.985,1.),mix(gas,rim,slot.y),.23);
    vec3 accent=mix(heart,mix(gas,rim,slot.y),.12);
    tint=mix(pearl,accent,focus)+beat*mix(.18,.09,focus);
    if(keywordTint.a>.5) tint=keywordTint.rgb*(.92+.14*focus);
    if(caption||still) stroke=vec3(1.,0.,0.);
  #endif
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
  // Uniform pixel scaling preserves glyph proportions within the host's reading rectangle.
  gl_Position.xy = gl_Position.xy*readingFrame.w + vec2(2.*readingFrame.x+readingFrame.z-1.,1.-2.*readingFrame.y-readingFrame.w)*gl_Position.w;
  #ifdef STARDUST
    gl_PointSize*=readingFrame.w;
  #endif
}`;
const starFragment = `
uniform vec4 readingFrame;
uniform vec2 surfaceSize;
varying vec3 tint;
varying float intensity,kind;
void main(){
  vec2 pRead=vec2(gl_FragCoord.x/surfaceSize.x,1.-gl_FragCoord.y/surfaceSize.y);
  if(any(lessThan(pRead,readingFrame.xy))||any(greaterThan(pRead,readingFrame.xy+readingFrame.zw))) discard;
  vec2 p=abs(2.*gl_PointCoord-1.);
  float d=dot(p,p);
  float lum=exp(-3.5*d);
  if(kind==1. || kind==3. || kind==4.) {
    lum=exp(-32.*d)+.21*exp(-3.5*d)+.81*exp(-min(p.x,p.y)*43.-3.*sqrt(d));
  }
  gl_FragColor=vec4(tint*intensity*lum,1.);
}`;
const inkFragment = `
uniform vec4 readingFrame;
uniform vec2 surfaceSize;
uniform sampler2D mask;
uniform float sub;
varying vec3 stroke;
varying vec2 vUv;
varying vec3 tint;
varying float intensity;
void main(){
  vec2 pRead=vec2(gl_FragCoord.x/surfaceSize.x,1.-gl_FragCoord.y/surfaceSize.y);
  if(any(lessThan(pRead,readingFrame.xy))||any(greaterThan(pRead,readingFrame.xy+readingFrame.zw))) discard;
  float a=texture2D(mask,vUv).a*intensity;
  if(a<.012) discard;
  float sparks=fract(sin(dot(floor(vUv*vec2(2800.,340.)),vec2(12.9898,78.233)))*43758.5453);
  float edge=stroke.x-.26*stroke.y-(sparks-.5)*.105;
  float ink=smoothstep(.19,.76,edge);
  if(ink<.012) discard;
  float gleam=exp(-pow(abs(edge-.59)*7.5,2.));
  vec3 color=tint*(.945+.105*sparks)+gleam*(.26+.18*stroke.z);
  gl_FragColor=vec4(color,a*ink*sub);
}`;

function buffers() {
  const pos: number[] = [],
    slot: number[] = [],
    style: number[] = [],
    seeds: number[] = [],
    uv: number[] = [],
    keyword: number[] = [];
  let tone = [0, 0, 0, 0];
  /** 后续 add 的顶点统一带这个关键词色；空值恢复为不着色。 */
  function setKeyword(color?: string | null) {
    const rgb = color ? parseHex(color) : null;
    tone = rgb ? [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, 1] : [0, 0, 0, 0];
  }
  function add(x: number, y: number, z: number, info: number[], a: number, b: number, kind: number, u = 0, v = 0) {
    pos.push(x, y, z);
    slot.push(info[0], info[1], info[2], info[3]);
    style.push(info[4] ?? 0, info[5] ?? 0);
    seeds.push(a, b, kind);
    uv.push(u, v);
    keyword.push(tone[0], tone[1], tone[2], tone[3]);
  }
  function finish() {
    const geo = new THREE.BufferGeometry();
    for (const [name, values, n] of [
      ['position', pos, 3],
      ['slot', slot, 4],
      ['styleSeed', style, 2],
      ['mote', seeds, 3],
      ['uv', uv, 2],
      ['keywordTint', keyword, 4],
    ] as const)
      geo.setAttribute(name, new THREE.Float32BufferAttribute(values, n));
    return geo;
  }
  return { add, finish, setKeyword };
}

// 文字蒙版只在换句或换字体时生成。按笔画采样的星点分布在字面前后，形成有厚度的星群。
function makeLine(
  group: THREE.Group,
  light: Lighting,
  line: Line,
  pick: ReturnType<typeof createFocusPicker> | null,
  next: string,
  aspect: number,
  scale: number,
) {
  const letters = stellarCues(line);
  const keywordRanges = ((line as Line & { keywordRanges?: KeywordRange[] }).keywordRanges ?? [])
    .filter((range) => range && Number.isFinite(range.startOffset) && Number.isFinite(range.endOffset) && parseHex(range.color));
  let glyphOffset = 0;
  const glyphRanges = letters.map(({ ch }) => {
    const startOffset = glyphOffset;
    glyphOffset += ch.length;
    return { startOffset, endOffset: glyphOffset };
  });
  /** 一个字位若跨多个 grapheme，取与它重叠最多的关键词颜色；没有命中则返回空串保持原配色。 */
  const keywordOf = (index: number): string => {
    const glyph = glyphRanges[index];
    if (!glyph || !keywordRanges.length) return '';
    let color = '';
    let overlap = 0;
    for (const range of keywordRanges) {
      const hit = Math.min(glyph.endOffset, range.endOffset) - Math.max(glyph.startOffset, range.startOffset);
      if (hit > overlap) {
        overlap = hit;
        color = range.color;
      }
    }
    return color;
  };
  const focus = pick?.(line.text, letters);
  const featured = (i: number) => (focus && i >= focus.from && i < focus.to ? 1 : 0);
  const canvas = document.createElement('canvas');
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  const family = lyricFontStack(face, line.text, 'zhaixing');
  pen.font = String(tingyuFontWeight)+' 100px ' + family;
  const gap = /[\u3000-\u9fff]/.test(line.text) ? 0.135 : 0.055;
  const sizes = letters.map(({ ch }, i) => (featured(i) ? 1.22 : /^\p{P}$/u.test(ch) ? 0.78 : 1));
  const widths = letters.map(({ ch }, i) => (sizes[i] * pen.measureText(ch).width) / 100);
  const span = Math.max(0.5, widths.reduce((a, b) => a + b + gap, 0) - gap);
  const em = Math.min((0.128 * scale) / 100, Math.min(1.66, aspect * 0.98) / span);
  const resolution = Math.max(1, Math.min(144, Math.floor(4000 / (span + 1))));
  canvas.width = Math.ceil((span + 1) * resolution);
  canvas.height = resolution * 2;
  pen.font = String(tingyuFontWeight)+' ' + resolution + 'px ' + family;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillStyle = '#fff';
  const solid = buffers(),
    dust = buffers();
  let cursor = 0.5;
  const glyphs = letters
    .map(({ ch, start, duration }, i) => {
      const w = widths[i],
        x = cursor + w / 2;
      cursor += w + gap;
      pen.font = String(tingyuFontWeight)+' ' + sizes[i] * resolution + 'px ' + family;
      pen.fillText(ch, x * resolution, resolution);
      const order = letters.length === 1 ? 1 : i / (letters.length - 1);
      return {
        x,
        w,
        ch,
        keyword: keywordOf(i),
        info: [
          x - 0.5 - span / 2,
          order,
          start,
          Math.max(1, duration),
          featured(i),
          random(71 * i + line.timeMs * 0.017),
        ],
      };
    })
    .filter((g) => g.ch.trim());
  const pixels = pen.getImageData(0, 0, canvas.width, canvas.height).data;
  for (const { x, w, info, keyword } of glyphs) {
    solid.setKeyword(keyword);
    dust.setKeyword(keyword);
    const half = (w + gap) / 2;
    for (const [s, t] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      solid.add(s * half, t, 0, info, 0.5, 0.5, 0, ((x + s * half) * resolution) / canvas.width, 0.5 + 0.5 * t);
    }
    const from = Math.max(0, Math.floor((x - half) * resolution));
    const to = Math.min(canvas.width, Math.ceil((x + half) * resolution));
    const step = Math.max(1, Math.round(resolution / 50));
    for (let j = 0; j < canvas.height; j += step)
      for (let i = from; i < to; i += step) {
        const n = j * canvas.width + i;
        const px = i + Math.floor(random(n) * step),
          py = j + Math.floor(random(n + 1) * step);
        if (px >= to || py >= canvas.height || pixels[4 * (py * canvas.width + px) + 3] < 65) continue;
        dust.add(
          (px + 0.5) / resolution - x,
          1 - (py + 0.5) / resolution,
          (random(n + 2) - 0.5) * 0.18,
          info,
          random(n + 3),
          random(n + 4),
          0,
        );
      }
    if (info[4]) {
      const count = Math.ceil(72 * w);
      for (let k = 0; k < count; k++) {
        const t = k / count;
        const bright = k === Math.floor(count * 0.73);
        dust.add(
          (t - 0.5) * (w + gap),
          -0.71 + 0.085 * (t - 0.5) + 0.04 * Math.sin(t * Math.PI),
          0.08,
          info,
          t,
          bright ? 1 : random(k) * 0.7,
          4,
        );
      }
    }
    dust.add(0, 0, 0, info, 0.5, 0.5, 1);
    for (let i = 0; i < 190; i++) {
      const n = i + info[0] * 513;
      dust.add(0, 0, 0, info, i / 190, random(n), 2);
      if (i < 45)
        dust.add(
          (random(n + 1) - 0.5) * 1.35,
          (random(n + 2) - 0.5) * 1.55,
          random(n + 3) - 0.5,
          info,
          random(n + 4),
          random(n + 5),
          3,
        );
    }
  }
  solid.setKeyword(null);
  dust.setKeyword(null);
  const uniforms = {
    ...light,
    flight: { value: 1 },
    still: { value: false },
    reveal: { value: 760 },
    leave: { value: 0 },
    angle: { value: 0 },
    radius: { value: 1.03 },
    em: { value: em },
    tilt: { value: 0 },
    clock: { value: 0 },
  };
  const textures: THREE.Texture[] = [];
  function mesh(geo: THREE.BufferGeometry, map: HTMLCanvasElement, alpha: number) {
    const mask = new THREE.CanvasTexture(map);
    textures.push(mask);
    const obj = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        uniforms: { ...uniforms, mask: { value: mask }, sub: { value: alpha } },
        vertexShader: vertex,
        fragmentShader: inkFragment,
        transparent: true,
        depthWrite: true,
        side: THREE.DoubleSide,
        forceSinglePass: true,
      }),
    );
    obj.frustumCulled = false;
    obj.renderOrder = 3;
    group.add(obj);
    return obj;
  }
  const text = mesh(solid.finish(), canvas, 0.89);
  const stars = new THREE.Points(
    dust.finish(),
    new THREE.ShaderMaterial({
      uniforms,
      defines: { STARDUST: 1 },
      vertexShader: vertex,
      fragmentShader: starFragment,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  stars.frustumCulled = false;
  stars.renderOrder = 4;
  group.add(stars);
  const objects: (THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | typeof stars)[] = [text, stars];
  if (next) {
    const caption = next;
    const sheet = document.createElement('canvas');
    sheet.width = 2048;
    sheet.height = 128;
    const ctx = sheet.getContext('2d')!;
    ctx.font = String(tingyuFontWeight)+' 72px ' + lyricFontStack(face, caption, 'zhaixing');
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(caption, 1024, 64, 2024);
    const geo = buffers();
    const unit = Math.min(0.44, 0.054 / em, Math.min(1.75, aspect) / em / (ctx.measureText(caption).width / 72));
    const width = (unit * 2048) / 72;

    for (let j = 0; j < 60; j++) {
      const mid = (j + 0.5) / 60;
      for (const [s, t] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        geo.add(
          (s * width) / 120,
          -0.98 + (t * unit * 64) / 72,
          0.04,
          [(mid - 0.5) * width, 0.5, glyphs[0]?.info[2] ?? 0, -1],
          0.5,
          0.5,
          0,
          mid + s / 120,
          0.5 + t * 0.5,
        );
      }
    }
    objects.push(mesh(geo.finish(), sheet, 0.46));
  }
  return {
    uniforms,
    startAngle: 0,
    glyphs,
    dispose() {
      for (const o of objects) {
        group.remove(o);
        o.geometry.dispose();
        o.material.dispose();
      }
      for (const texture of textures) texture.dispose();
    },
  };
}

export function createStellarLyrics(scene: THREE.Scene, light: Lighting) {
  const group = new THREE.Group();
  scene.add(group);
  const cache = new Map<number, ReturnType<typeof makeLine>>();
  let lastSong: LumiereSongInput | null = null;
  let pick: ReturnType<typeof createFocusPicker> | null = null;
  const clear = () => {
    for (const v of cache.values()) v.dispose();
    cache.clear();
  };
  function update(
    song: LumiereSongInput | null,
    ms: number,
    rotation: number,
    s: GalaxySettings,
    camera: THREE.PerspectiveCamera,
    quiet: boolean,
    readingAspect = camera.aspect,
  ) {
    if (song !== lastSong) {
      clear();
      lastSong = song;
      pick = song ? createFocusPicker(song) : null;
    }
    light.pulse.value = 0;
    light.wave.value.set(0, 0);
    light.beacon.value.set(0, 10, 0);
    if (!song) return;
    const lines = song.lines;
    let lo = 0,
      hi = lines.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (lines[mid].timeMs <= ms) lo = mid + 1;
      else hi = mid;
    }
    const active = lo - 1;
    // 换句前预送下一句的星光，前一句的星尾在换句后继续回落。
    const flight = (i: number) =>
      Math.max(1, Math.min(s.gather, i > 0 ? (lines[i].timeMs - lines[i - 1].timeMs) * 0.85 : Infinity));
    const retreat = (i: number) =>
      Math.max(
        1,
        Math.min(s.gather * 0.82, lines[i + 1] ? (lines[i + 1].timeMs - lines[i].timeMs) * 0.8 : Infinity),
      );
    const view = new THREE.Vector3();
    camera.getWorldDirection(view);
    const yaw = Math.atan2(-view.x, -view.z);
    const tilt = Math.asin(THREE.MathUtils.clamp(-view.y, -1, 1));
    const held = new Set<number>();
    for (let i = Math.max(-1, active - (quiet ? 0 : 1)); i <= active + (quiet ? 0 : 1) && i < lines.length; i++) {
      const line: Line =
        i < 0 ? { text: song.title, translation: '', timeMs: -1e6, durationMs: 1, words: [] } : lines[i];
      const next = lines[i + 1];
      const duration = i < 0 ? s.gather : flight(i);
      const age = ms - line.timeMs;
      const leave = next ? (ms - next.timeMs) / retreat(i + 1) : -1;
      if (!line.text.trim() || age < -duration || leave >= 1 || (i < 0 && next && next.timeMs < 300)) continue;
      held.add(i);
      let entry = cache.get(i);
      if (!entry) {
        entry = makeLine(
          group,
          light,
          line,
          i >= 0 && s.emphasis ? pick : null,
          s.next && next ? next.text : '',
          readingAspect,
          s.scale,
        );
        entry.startAngle = rotation;
        cache.set(i, entry);
      }
      const u = entry.uniforms;
      u.flight.value = duration;
      u.reveal.value = s.reveal;
      u.still.value = quiet;
      u.leave.value = leave;
      u.clock.value = age;
      const glyphs = entry.glyphs;
      let j = 0;
      while (j + 1 < glyphs.length && glyphs[j + 1].info[2] <= age) j++;
      const g = glyphs[j]?.info;
      // 每句只向银盘自转方向前进，延长音逐渐放缓，避免长时间停留时转出视野。
      const drift = 0.21 * Math.tanh((rotation - entry.startAngle) / 0.21);
      u.angle.value = yaw - Math.min(0.27, readingAspect * 0.16) * Math.sin(yaw) + drift - 0.075;
      u.radius.value = 1.07;
      u.tilt.value = tilt * 0.76;
      if (!quiet && i >= 0) {
        const phase = (age + duration * 0.84) / (duration * 0.84 + retreat(i) * 0.55);
        if (phase > 0 && phase < 1) {
          const energy = Math.sin(Math.PI * phase) ** 2;
          light.pulse.value = energy * 0.54;
          light.wave.value.set(phase, energy);
        }
        if (i === active) {
          // 在相邻音节之间平滑交接，长停顿时局部亮度自然衰减。
          if (g && age >= g[2] - 160 && age < g[2] + g[3] + 180) {
            const nextGlyph = glyphs[j + 1]?.info;
            const t = nextGlyph
              ? THREE.MathUtils.smootherstep(age, nextGlyph[2] - Math.min(210, g[3]), nextGlyph[2])
              : 0;
            const x = THREE.MathUtils.lerp(g[0], nextGlyph?.[0] ?? g[0], t);
            const a = u.angle.value + (x * u.em.value) / u.radius.value;
            const fade =
              1 -
              THREE.MathUtils.smoothstep(age, g[2] - 160, g[2]) +
              THREE.MathUtils.smoothstep(age, g[2] + g[3], g[2] + g[3] + 180);
            light.beacon.value.set(Math.sin(a) * u.radius.value, 0.04 + fade, Math.cos(a) * u.radius.value);
          }
        }
      }
    }
    for (const [i, v] of cache)
      if (!held.has(i)) {
        v.dispose();
        cache.delete(i);
      }
  }
  return { update, clear };
}
