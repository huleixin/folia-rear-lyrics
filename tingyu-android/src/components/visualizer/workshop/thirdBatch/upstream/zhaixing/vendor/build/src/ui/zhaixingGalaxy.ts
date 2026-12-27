import * as THREE from 'three';
import { galaxyCamera } from './zhaixingCamera';
import type { CoverColors } from './coverColors';
import { createStellarLyrics } from './zhaixingVerse';
import type { LumiereSongInput } from './lyricStage';
import { spectra, type GalaxySettings } from './zhaixingSettings';

// 取色服务给出 sRGB 色板。保留封面的色相，限制发光面的亮度，避免暗封面压黑或亮封面过曝。
function coverSpectrum(colors: CoverColors, fallback: GalaxySettings['spectrum']) {
  const hues = [colors.dominant, ...colors.palette]
    .filter((c) => /^#[\da-f]{6}$/i.test(c))
    .map((c) => new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace))
    .filter((c) => c.s > 0.1);
  if (!hues.length) return spectra[fallback];
  const base = hues[0];
  const delta = (h: number) => Math.min(Math.abs(base.h - h), 1 - Math.abs(base.h - h));
  const second = hues.find((c) => delta(c.h) > 0.06);
  const accent = hues.find((c) => delta(c.h) > 0.17 && c !== second);
  const tone = (h: number, s: number, l: number) =>
    '#' + new THREE.Color().setHSL(h, s, l, THREE.SRGBColorSpace).getHexString();
  return {
    gas: tone(base.h, 0.43 + 0.47 * base.s, 0.52 + 0.14 * base.l),
    rim: tone(second?.h ?? base.h + 0.095, 0.48 + 0.41 * (second?.s ?? base.s), 0.665),
    heart: tone(accent?.h ?? base.h - 0.085, 0.72, 0.807),
  };
}

// 在银盘自身的坐标系中烘焙气体、尘带与恒星形成区。相机移动时仅采样纹理。
const bakeVertex = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0., 1.);
}`;

const clouds = `
uniform sampler2D noiseTex;
float noise2(vec2 p) { return texture2D(noiseTex, p / 256.).r - .5; }
float cloud(vec2 p) {
  float n = 0., a = 1.;
  for (int i=0; i<7; i++) {
    n += a * noise2(p);
    p = mat2(1.63,1.24,-1.24,1.63) * p + 19.1;
    a *= .68;
  }
  return n;
}`;

const bakeFragment =
  clouds +
  `
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2. - 1.;
  float r = length(p);
  float a = atan(p.y,p.x) - 4.1 * log(1. + 6.*r);
  vec2 q = r * vec2(cos(a), sin(a));
  float wisps = cloud(p * 8. + 1.8 * q);
  float clumps = cloud(q * vec2(12.,35.) + .38 * wisps);
  float grit = cloud(p * 110.);
  float phase = 2. * a + .82 * wisps + .3 * clumps;
  float primary = exp(3.3 * (cos(phase)-1.));
  float spur = exp(5. * (cos(phase*2. + 1.3 * r + .5*clumps)-1.));
  float arms = .11 + .73*primary + .26*spur;
  float fog = exp(-2.3*r) * (.52 + .32*wisps);
  float gas = arms * (.94 + .82*clumps + .58*grit) * (1.32-r);
  float lanes = exp(7.*(cos(phase-.57 + .35*grit)-1.));
  float dust = smoothstep(-.1,.87, .75*wisps + .68*clumps + .45*grit + lanes*.65);
  float clear = 1. - .91*dust * smoothstep(.045,.27,r);
  float knots = smoothstep(.32,1.06,clumps + .52*grit) * arms;
  float fade = 1.-smoothstep(.59,1.,r + .11*wisps);
  gl_FragColor = vec4(vec3(max(0.,gas+fog)*clear*.78,
                     (exp(-6.5*r)*1.3 + .18*primary*exp(-3.*r))*clear,
                     knots) * fade, .5+.52*wisps);
}`;

const surfaceVertex = `
varying vec2 vUv;
void main(){
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
}`;

const colors = `
uniform vec3 gas, rim, heart;
uniform float light;
varying vec2 vUv;
`;

// 以烘焙旋臂的对数螺线为基准。光沿两条主臂依次向外扫过，自然衰减到雾气中。
const armLight = `
uniform vec2 wave;
float illuminate(vec2 p){
  if(wave.y<=0.) return 0.;
  float r=length(p);
  float phi=atan(p.y,p.x)-4.1*log(1.+6.*r);
  float crest=cos(2.*phi);
  float dist=r-(.025+.415*wave.x)+.041*sin(phi)+.018*sin(3.*phi);
  float band=exp(-dist*dist/(.002+.009*wave.x));
  float lane=exp(2.1*(crest-1.));
  return wave.y*band*(.075+.925*lane);
}
`;
const surfaceFragment =
  colors +
  armLight +
  `
uniform sampler2D disk;
uniform float pulse;
void main() {
  vec3 f = texture2D(disk, vUv).rgb;
  float r = length(2.*vUv - 1.);
  vec3 tint = mix(gas, rim, .04 + .83*smoothstep(.43,.79,r));
  vec3 c = tint * f.r * vec3(.67,.97,1.) * smoothstep(.0,.30,r) + heart * f.g * .65
         + mix(rim,vec3(1.,.16,.31),.71) * f.b * 1.1;
  vec2 p = vUv*2.-1.;
  float a = atan(p.y,p.x);
  float trail = sin(3.*a-28.*log(.07+r));
  float ignition = illuminate(p);
  float details = texture2D(disk, vUv * 5.37).a;
  float grit = texture2D(disk, vUv * 15.31).a;
  c *= (.64+.54*details+.32*grit)*(.5+.49*smoothstep(.19,.39,r));
  c += (.33*rim+.22*gas)*smoothstep(.48,.96,details)*smoothstep(.56,.87,grit)*f.r;
  c += (.021+.065*pulse)*heart*exp(-r*12.)*trail;
  c += mix(heart,gas,smoothstep(.05,.36,r))*ignition*(.073+.45*f.r)*(.54+details);
  gl_FragColor = vec4(c * light * .92,1.);
}`;

const skyFragment =
  colors +
  `
uniform float aspect;
uniform vec2 center;
uniform sampler2D haze;
void main() {
  vec2 p = (vUv-center)*vec2(aspect,1.);
  float r = length(p);
  float f = texture2D(haze, vUv * .65 + .2).a;
  float veil = .47 + .69*f;
  vec3 bg = vec3(.009,.013,.039) + gas * vec3(.09,.12,.18)*exp(-2.4*r)*veil
          + rim * vec3(.073,.044,.12)*f*f*exp(-1.6*r);
  vec3 glow = heart * (.28*exp(-20.*r)+.74*exp(-62.*r));
  glow += vec3(1.,.95,.85)*exp(-180.*r);
  glow += heart * .06 * exp(-abs(p.y)*350. - abs(p.x)*11.);
  gl_FragColor = vec4(bg + glow * light * .77 + gas * .06 * f, 1.);
}`;

const starVertex =
  armLight +
  `
attribute vec3 seed;
uniform float time, pixel, light, field;
uniform vec3 beacon;
uniform vec3 gas, rim, heart;
varying vec3 tint;
varying float flare;
void main() {
  vec4 mv = modelViewMatrix * vec4(position,1.);
  float excited = field>0. ? illuminate(position.xy) : 0.;
  float nearWord = field*exp(-12.*length((modelMatrix*vec4(position,1.)).xyz-beacon));
  mv.z += field * .007 * sin(time*.55+seed.z*73.);
  mv.y += excited*.014*sin(seed.z*15.);
  gl_Position = projectionMatrix * mv;
  float flicker = .83 + .17*sin(seed.z*142. + time*(.66 + 2.*seed.z));
  vec3 col = seed.y < .24 ? heart : mix(gas,rim,seed.z*.75);
  tint = mix(col, vec3(1.),.16 + seed.x*.42) * flicker * light;
  flare = step(.97,seed.x);
  tint += (.26*excited + 1.25*nearWord)*heart;
  float size = (.82 + seed.x * seed.x * 4.3 + (14.+25.*seed.z)*flare) * pixel * mix(6.,2.18,field) / max(.36,-mv.z);
  size *= (1.+excited*.45+nearWord);
  tint *= smoothstep(.08,.58,-mv.z);
  gl_PointSize = max(1.,size);
  tint *= min(1.,size) * (.48 + .68*seed.x);
}`;

const starFragment = `
varying vec3 tint;
varying float flare;
void main() {
  vec2 p = abs(gl_PointCoord-.5)*2.;
  float d = dot(p,p);
  float star = exp(-3.9*d) * (1.-smoothstep(.6,1.,d));
  if(flare > .0) {
    float rays = exp(-min(p.x,p.y)*97.) * exp(-3.9*sqrt(d));
    float halo = 1.65*exp(-210.*d) + .32*exp(-18.*d) + .12*exp(-4.*d);
    star = mix(star,halo+rays,flare);
  }
  gl_FragColor = vec4(tint*star,1.);
}`;

const additive = {
  blending: THREE.AdditiveBlending,
  transparent: true,
  depthTest: false,
  depthWrite: false,
};

function starField(count: number, sky: boolean, uniforms: Record<string, THREE.IUniform>) {
  const xyz = new Float32Array(count * 3);
  const seed = new Float32Array(count * 3);
  let state = sky ? 128 : 817;
  const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  const normal = () => random() + random() + random() - 1.5;
  for (let i = 0; i < xyz.length; i += 3) {
    const r = 0.025 + Math.pow(random(), 0.91) * 0.88;
    if (sky) {
      const distance = 3.2 + random() * 6;
      const a = Math.PI * 2 * random(),
        z = 2 * random() - 1;
      xyz[i] = Math.sqrt(1 - z * z) * Math.cos(a) * distance;
      xyz[i + 1] = Math.sqrt(1 - z * z) * Math.sin(a) * distance;
      xyz[i + 2] = z * distance;
    } else {
      const arm = Math.floor(random() * 4);
      const a = 4.1 * Math.log(1 + 6 * r) + (arm * Math.PI) / 2 + normal() * (arm % 2 ? 0.79 : 0.41);
      xyz[i] = Math.cos(a) * r + normal() * 0.013;
      xyz[i + 1] = Math.sin(a) * r + normal() * 0.013;
      xyz[i + 2] = normal() * (0.032 + 0.063 * Math.exp(-r * 6)) * (random() < 0.1 ? 3 : 1);
    }
    const power = random();
    seed[i] = sky
      ? power > 0.997
        ? 1
        : 0.77 * power ** 4
      : power > 0.99975
        ? 1
        : 0.89 * power ** 2.8 * (1 - 0.41 * r);
    seed[i + 1] = random() * (sky ? 1 : 0.32 + r);
    seed[i + 2] = random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(xyz, 3));
  geometry.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
  return new THREE.Points(
    geometry,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, field: { value: sky ? 0 : 1 } },
      vertexShader: starVertex,
      fragmentShader: starFragment,
      ...additive,
      depthTest: true,
    }),
  );
}

export function createGalaxy(canvas: HTMLCanvasElement, compact: boolean) {
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: false, depth: true, premultipliedAlpha: false });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, 1, 0.025, 60);
  const controls = galaxyCamera(canvas, camera);
  const view = new THREE.PerspectiveCamera();
  const skyCamera = new THREE.Camera();
  const skyScene = new THREE.Scene();
  const disk = new THREE.Group();
  const pivot = new THREE.Group();
  pivot.rotation.x = -Math.PI / 2;
  pivot.scale.setScalar(5.65);
  pivot.add(disk);
  scene.add(pivot);

  const noise = new Uint8Array(256 * 256);
  let seed = 3042;
  for (let i = 0; i < noise.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    noise[i] = seed >>> 24;
  }
  const texture = new THREE.DataTexture(noise, 256, 256, THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const res = compact ? 1024 : 2048;
  const map = new THREE.WebGLRenderTarget(res, res, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
  });
  // 细节层跨越纹理边界时保持连续，避免放大后看到拼接线。
  map.texture.wrapS = map.texture.wrapT = THREE.MirroredRepeatWrapping;
  const plane = new THREE.PlaneGeometry(2, 2);
  const baking = new THREE.Mesh(
    plane,
    new THREE.ShaderMaterial({
      vertexShader: bakeVertex,
      fragmentShader: bakeFragment,
      uniforms: { noiseTex: { value: texture } },
    }),
  );
  function bake() {
    renderer.setRenderTarget(map);
    renderer.render(baking, camera);
    renderer.setRenderTarget(null);
  }
  bake();
  canvas.addEventListener('webglcontextrestored', bake);
  const u = {
    gas: { value: new THREE.Vector3() },
    rim: { value: new THREE.Vector3() },
    heart: { value: new THREE.Vector3() },
    readingFrame: {value:new THREE.Vector4(0,0,1,1)},
    surfaceSize: {value:new THREE.Vector2(1,1)},
    aspect: { value: 1 },
    pixel: { value: 1 },
    light: { value: 1 },
    time: { value: 0 },
    disk: { value: map.texture },
    haze: { value: map.texture },
    center: { value: new THREE.Vector2() },
    pulse: { value: 0 },
    wave: { value: new THREE.Vector2() },
    beacon: { value: new THREE.Vector3() },
  };
  const sky = new THREE.Mesh(
    plane,
    new THREE.ShaderMaterial({
      vertexShader: bakeVertex,
      fragmentShader: skyFragment,
      uniforms: u,
      depthWrite: false,
    }),
  );
  const gas = new THREE.Mesh(
    plane,
    new THREE.ShaderMaterial({
      vertexShader: surfaceVertex,
      fragmentShader: surfaceFragment,
      uniforms: u,
      ...additive,
    }),
  );
  const stars = starField(compact ? 39000 : 124000, false, u);
  const distant = starField(compact ? 12000 : 28000, true, u);
  sky.frustumCulled = false;
  skyScene.add(sky);
  gas.material.side = THREE.DoubleSide;
  gas.material.depthTest = true;
  gas.renderOrder = 1;
  stars.renderOrder = 5;
  distant.renderOrder = -1;
  scene.add(distant);
  disk.add(gas, stars);

  // 银心的光子环在银盘上方折回，内侧吸收背后的气体和恒星。
  const core = new THREE.Mesh(
    plane,
    new THREE.ShaderMaterial({
      uniforms: u,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      vertexShader: surfaceVertex,
      fragmentShader:
        colors +
        `
      uniform float pulse,time;
      void main() {
        vec2 p=2.*vUv-1.;
        float r=length(p);
        float a=atan(p.y,p.x);
        float d=r-.225-.003*pulse;
        float phi=sin(58.*r-3.*a+time*.7);
        float arc=.213*exp(-13.*p.x*p.x);
        float lens=abs(p.y-arc);
        float band=(.68*exp(-lens*65.)+.32*exp(-lens*11.))*(.86+.067*phi);
        band+=.38*exp(-abs(p.y+arc*.89)*48.);
        band*=.62+.4*smoothstep(.17,.34,abs(p.x));
        float photon=exp(-abs(d)*76.) + .45*exp(-abs(d)*22.);
        vec3 lightRay=mix(heart,vec3(1.,.99,.93),photon*.59)*(photon+band+.5*exp(-60.*abs(p.y))*smoothstep(.18,.26,r));
        float mask=1.-smoothstep(-.026,-.005,d);
        // 让透明度跟随光线本身衰减，避免在光线外留下半透明底色。
        float glow=min(1.,photon+band)*(1.-smoothstep(.65,.97,r));
        gl_FragColor=vec4(mix(lightRay*(1.75+pulse),vec3(.007,.012,.035),mask),max(mask,glow));
      }`,
    }),
  );
  // 只有 mask 完全不透明的区域写深度。透明光晕不能截断后方的星带和字轨。
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.199, 96),
    new THREE.MeshBasicMaterial({ colorWrite: false }),
  );
  core.add(shadow);
  core.scale.setScalar(0.42);
  core.renderOrder = 2;
  scene.add(core);
  const lyrics = createStellarLyrics(scene, u);
  const stream = makeStream(compact ? 11800 : 36000, u);
  scene.add(stream);
  const center = new THREE.Vector3();
  let rotation = 0;
  let palette: CoverColors | (typeof spectra)[keyof typeof spectra] | null = null;
  const tones = ['gas', 'rim', 'heart'] as const;
  const target = { gas: new THREE.Vector3(), rim: new THREE.Vector3(), heart: new THREE.Vector3() };
  renderer.autoClear = false;
  return {
    invalidate: lyrics.clear,
    resize(w: number, h: number, dpr: number, reading?: {left:number;top:number;width:number;height:number}) {
      const scale = Math.min(dpr, Math.sqrt(3400000 / (w * h)));
      renderer.setSize(Math.round(w * scale), Math.round(h * scale), false);
      const r = reading ?? {left:0,top:0,width:w,height:h};
      u.readingFrame.value.set(r.left/w,r.top/h,r.width/w,r.height/h);
      u.surfaceSize.value.set(Math.round(w*scale),Math.round(h*scale));
      camera.aspect = u.aspect.value = w / h;
      camera.setViewOffset(w, h, 0, 0.068 * h, w, h);
      camera.updateProjectionMatrix();
      u.pixel.value = scale * Math.min(1.6, Math.max(0.65, h / 860));

      lyrics.clear();
    },
    render(
      time: number,
      dt: number,
      s: GalaxySettings,
      song: LumiereSongInput | null,
      ms: number,
      quiet: boolean,
      colors: CoverColors | null = null,
      paused = false,
    ) {
      const source = s.followCover && colors ? colors : spectra[s.spectrum];
      if (palette !== source) {
        const next = 'dominant' in source ? coverSpectrum(source, s.spectrum) : source;
        for (const k of tones) {
          const c = new THREE.Color(next[k]).convertLinearToSRGB();
          target[k].set(c.r, c.g, c.b);
          if (!palette) u[k].value.copy(target[k]);
        }
        palette = source;
      }
      const blend = quiet ? 1 : 1 - Math.exp(-dt * 3.25);
      for (const k of tones) u[k].value.lerp(target[k], blend);
      const roll = controls.update(dt, s.inclination);
      view.copy(camera);
      view.rotateZ(roll);
      view.updateMatrixWorld();
      if (!paused) rotation += (dt * 0.047 * s.orbit) / 100;
      disk.rotation.z = rotation;
      // 银盘的局部 +Z 经 pivot 转到世界 +Y。星流和字轨沿相同方向前进。
      stream.rotation.y = rotation;
      center.set(0, 0, 0).project(view);
      u.center.value.set(0.5 + 0.5 * center.x, 0.5 + 0.5 * center.y);
      u.light.value = s.luminance / 100;
      u.time.value = time;
      core.quaternion.copy(camera.quaternion);
      // 星空在远处，银盘内的星体、歌词与银心使用同一深度缓冲。
      // 只有远景逆向漂移，镜头平移时保留少量视差。银盘、字轨和近处星流共享正向自转。
      // 远星在镜头前方（负 Z），近端字轨在银心的正 Z。由此得到相反的屏幕横移，叠加缓慢反向旋转。
      distant.rotation.set(0, rotation * 0.23, -rotation * 0.32, 'YXZ');
      distant.position.copy(view.position).multiplyScalar(0.88);
      lyrics.update(song, ms, rotation, s, view, quiet, camera.aspect*u.readingFrame.value.z/u.readingFrame.value.w);
      const transparent = Boolean(s.transparentBackground);
      // 先换清屏 alpha 再 clear：从常规模式运行中切到透明时必须清成透明，不能沿用上一帧的不透明清屏色。
      renderer.setClearColor(0x000000, transparent ? 0 : 1);
      renderer.clear();
      // 透明模式只保留星尘歌词本体：银盘、星云、远星与星流都是装饰背景，
      // 全部隐藏后画布其余区域保持全透明，Folia 自己选的背景才会真正透出来。
      gas.visible = stars.visible = distant.visible = core.visible = stream.visible = !transparent;
      if (!transparent) renderer.render(skyScene, skyCamera);
      renderer.render(scene, view);
    },
    dispose() {
      canvas.removeEventListener('webglcontextrestored', bake);
      controls.dispose();
      lyrics.clear();
      for (const obj of [sky, gas, stars, distant, baking, core]) obj.material.dispose();
      shadow.geometry.dispose();
      shadow.material.dispose();
      stream.geometry.dispose();
      stream.material.dispose();
      stars.geometry.dispose();
      distant.geometry.dispose();
      plane.dispose();
      texture.dispose();
      map.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

// 一条有纵深的星流横穿字轨。每颗星受到当前唱词及换句波前的局部扰动。
function makeStream(count: number, u: Record<string, THREE.IUniform>) {
  const geo = new THREE.BufferGeometry();
  const coords = new Float32Array(count * 3);
  const seed = new Float32Array(count * 3);
  let state = 384;
  const random = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < count; i++) {
    const a = random() * Math.PI * 2;
    const arm = i % 3;
    const width = random() ** 3 + 0.045;
    const r =
      1.074 +
      0.13 * Math.sin(2 * a + arm * 0.7) +
      0.064 * Math.sin(5 * a + 0.37 * arm) +
      (random() - 0.5) * width * 0.42;
    coords.set(
      [
        r * Math.sin(a),
        0.021 + 0.058 * Math.cos(3 * a + 0.6 * arm) + (random() - 0.5) * width * 0.36,
        r * Math.cos(a),
      ],
      3 * i,
    );
    seed.set([random(), random(), random()], 3 * i);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(coords, 3));
  geo.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
  const material = new THREE.ShaderMaterial({
    uniforms: u,
    ...additive,
    depthTest: true,
    vertexShader: `
      uniform float time,pixel,light;
      uniform vec2 wave;
      uniform vec3 heart,gas,beacon;
      attribute vec3 seed;
      varying vec3 tint;
      varying float flare;
      void main(){
        vec3 pos=(modelMatrix*vec4(position,1.)).xyz;
        float proximity=exp(-8.*length(pos-beacon));
        float phaseAngle=atan(position.x,position.z);
        float sweep=cos(phaseAngle+2.65-3.85*wave.x);
        float surge=wave.y*exp(5.*(sweep-1.));
        float phase=seed.x*37.+time*(.48+seed.y);
        pos.y+=(.008+.014*surge+.028*proximity)*sin(phase);
        pos.xz+=.012*vec2(cos(phase),sin(phase));
        vec4 mv=viewMatrix*vec4(pos,1.);
        gl_Position=projectionMatrix*mv;
        flare=step(.9993,seed.y);
        float size=(1.1+1.7*pow(seed.y,3.)+flare*26.)*pixel/max(.4,-mv.z)*2.;
        gl_PointSize=max(1.,size);
        tint=mix(gas,heart,.03+.78*seed.z)*(.46+.19*sin(phase)+.67*proximity+.48*surge)*light;
        tint*=min(1.,size)*smoothstep(.13,.6,-mv.z);
        if(seed.x>.92){
          gl_PointSize*=9.;
          tint*=.026;
        }
      }`,
    fragmentShader: starFragment,
  });
  const stream = new THREE.Points(geo, material);
  stream.renderOrder = 6;
  return stream;
}
