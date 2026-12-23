import {
  shaftDuration,
  createFlight,
  createDescent,
  axialSpeed,
  moonfallControls,
  type FlightCamera,
  noise,
  worldLength,
  orbitPeriod,
} from './moonfallCamera';
import { moonfallScore, phrasesAt, transitionWindow, type Phrase } from './moonfallScore';
import type { LumiereSongInput } from './lyricStage';
import type { CoverColors } from './coverColors';
import { blendMoonfall, moonfallPalette } from './moonfallPalette';
import { lyricFontStack, onLyricFont } from './lyricFont';
import { type MoonfallSettings, moonfallEvent, moonfallKey, readMoonfallSettings } from './moonfallSettings';
type LyricLine = LumiereSongInput['lines'][number];

// 暂停多场景路线，保留星门、星弦和星海的绘制代码，方便后续继续打磨。
// const cameraPath = createFlight;
const cameraPath = createDescent;
const stairsOnly = cameraPath !== createFlight;

type Paint = string | CanvasGradient;
type Stops = [number, string][];
type Tread = ReturnType<typeof createTreadShape>;
function createTreadShape(
  q: number,
  n: number,
  r: number,
  a: number[],
  b: number[],
  mid: number[],
  alpha: number,
  shade: number,
) {
  return { q, n, r, a, b, mid, alpha, shade };
}

/** 月落星阶。由歌词页统一调度，暂停、跳转和多窗口都以播放器时间为准。 */
export function createMoonfallStage(draft?: MoonfallSettings, host?: { fontStack: () => string; maxDpr: () => number; rearContent?: (width:number,height:number)=>{left:number;top:number;right:number;bottom:number;width:number;height:number}|undefined }) {
  const settings = draft ?? readMoonfallSettings();
  let dirty = true,
    lastDraft = '',
    paletteKey = '';
  function reload(event: Event) {
    if (event instanceof StorageEvent && event.key !== moonfallKey) return;
    Object.assign(settings, readMoonfallSettings());
    dirty = true;
  }
  if (!draft) {
    window.addEventListener(moonfallEvent, reload);
    window.addEventListener('storage', reload);
  }
  const fontsChanged = () => {
    dirty = true;
  };
  const offFont = host ? () => {} : onLyricFont(fontsChanged);
  let hostDpr = host?.maxDpr() ?? Infinity;
  let rearReading: ReturnType<NonNullable<NonNullable<typeof host>['rearContent']>> | undefined;

  function drawRearLyrics(draw: () => void) {
    if (!rearReading) {
      draw();
      return;
    }
    c.save();
    c.beginPath();
    c.rect(rearReading.left, rearReading.top, rearReading.width, rearReading.height);
    c.clip();
    try {
      draw();
    } finally {
      c.restore();
    }
  }
  document.fonts.addEventListener('loadingdone', fontsChanged);

  const root = document.createElement('div');
  root.className = 'lyrics-stage is-moonfall';
  const screenElement = document.createElement('canvas');
  const controls = moonfallControls(screenElement);
  root.append(screenElement);
  // Folia: keep the surface alpha-capable. Normal mode still paints the opaque sky over it;
  // transparent mode clears it every frame and only composites the lyric light layer.
  const surface = screenElement.getContext('2d', { alpha: true })!;
  const { PI, sin, cos, abs, atan2, exp, hypot, pow, min, max, floor, round } = Math;
  const tau = PI * 2;
  const wrap = (x: number, n = 1) => ((x % n) + n) % n;
  const clamp = (x: number) => min(1, max(0, x)),
    lerp = (a: number, b: number, p: number) => a + (b - a) * p;
  const ramp = (a: number, b: number, p: number) => clamp((p - a) / (b - a));
  function smooth(a: number, b: number, t: number) {
    let x = ramp(a, b, t);
    return x * x * (3 - 2 * x);
  }
  function canvas(w: number, h: number) {
    const s = document.createElement('canvas');
    s.width = round(w);
    s.height = round(h);
    return s.getContext('2d')!;
  }
  let sky = canvas(8, 8);
  const light = canvas(8, 8),
    blur = canvas(8, 8),
    mist = canvas(8, 8);
  let c = surface,
    W = 0,
    H = 0,
    unit = 0,
    dpr = 1,
    small = false,
    phase = 0,
    cycle = 0,
    u = 0,
    stairWeight = 0;
  let focus: number[], cam: FlightCamera;
  const sessionSeed = Math.floor(Math.random() * 4294967296);
  let trackSeed = sessionSeed,
    flight = cameraPath(trackSeed, settings),
    linePhase = 0,
    direction = 1;
  let time = 0,
    helixZ = 0,
    secondsInFlight = 0;
  let seed = 76209;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  let targetTheme = moonfallPalette(settings, null);
  let theme = targetTheme;
  let { gold, pale, blue, inkBlue, amber } = theme;
  let lastCover: CoverColors | null = null;
  let fade:
    | {
        start: number;
        blend: ReturnType<typeof blendMoonfall>;
        sky: HTMLCanvasElement;
        moon: HTMLCanvasElement;
      }
    | undefined;
  let mix = 1;
  // The 2D canvas ultimately stores 8-bit alpha. Reuse colour strings
  // instead of parsing a different long decimal for every star and edge.
  const paints = new Map<string, string[]>();
  const halos = new Map<string, HTMLCanvasElement>();
  function color(rgb: string, a: number) {
    let ramp = paints.get(rgb);
    if (!ramp) {
      if (paints.size >= 64) paints.clear();
      ramp = [];
      paints.set(rgb, ramp);
    }
    const alpha = round(clamp(a) * 255);
    return (ramp[alpha] ??= 'rgba(' + rgb + ',' + (alpha / 255).toFixed(4) + ')');
  }
  /* Folia: resolve a host keyword CSS colour into the `r,g,b` string the stage paint cache uses. */
  const keywordRgbs = new Map<string, string>();
  let colorProbe: CanvasRenderingContext2D | null = null;
  function keywordRgb(css: string) {
    const key = String(css ?? '').trim();
    if (!key) return '';
    const known = keywordRgbs.get(key);
    if (known !== undefined) return known;
    let rgb = '';
    const readHex = (value: string) => {
      const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
      if (!hex) return '';
      const digits = hex[1].length === 3 ? hex[1].split('').map((c) => c + c).join('') : hex[1];
      return [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16)).join(',');
    };
    rgb = readHex(key);
    if (!rgb) {
      if (!colorProbe) colorProbe = canvas(1, 1);
      colorProbe.fillStyle = '#000000';
      colorProbe.fillStyle = key;
      const normalized = String(colorProbe.fillStyle);
      rgb = readHex(normalized);
      if (!rgb) {
        const m = /^rgba?\(\s*([0-9.]+)[,\s]+([0-9.]+)[,\s]+([0-9.]+)/i.exec(normalized);
        if (m) rgb = [m[1], m[2], m[3]].map((n) => Math.round(Number(n))).join(',');
      }
    }
    if (keywordRgbs.size >= 64) keywordRgbs.clear();
    keywordRgbs.set(key, rgb);
    return rgb;
  }
  function mixRgb(rgb: string, other: [number, number, number], amount: number) {
    return rgb.split(',').map((n, i) => Math.round(Number(n) + (other[i] - Number(n)) * amount)).join(',');
  }
  function point(x: number, y: number, r: number, fill: Paint) {
    if (r < 0.05) return;
    c.fillStyle = fill;
    c.beginPath();
    c.arc(x, y, r, 0, tau);
    c.fill();
  }
  function stroke(x: number, y: number, X: number, Y: number, w: number, col: Paint) {
    c.strokeStyle = col;
    c.lineWidth = w;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(X, Y);
    c.stroke();
  }
  function halo(x: number, y: number, r: number, col: string, strength: number, ctx = c) {
    if (strength < 1 / 510 || r <= 0) return;
    // Keep sky-sized gradients at native resolution. The hundreds of
    // smaller lights share one soft sprite per colour, including the moon.
    if (r > 256 || ctx === sky || strength > 1) {
      paintHalo(ctx, x, y, r, col, strength);
      return;
    }
    let sprite = halos.get(col);
    if (!sprite) {
      if (halos.size >= 24) halos.clear();
      const image = canvas(96, 96);
      paintHalo(image, 48, 48, 48, col, 1);
      sprite = image.canvas;
      halos.set(col, sprite);
    }
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * strength;
    ctx.drawImage(sprite, x - r, y - r, 2 * r, 2 * r);
    ctx.globalAlpha = alpha;
  }
  function paintHalo(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    col: string,
    strength: number,
  ) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color(col, strength));
    g.addColorStop(0.12, color(col, strength * 0.71));
    g.addColorStop(0.33, color(col, strength * 0.33));
    g.addColorStop(0.65, color(col, strength * 0.068));
    g.addColorStop(1, color(col, 0));
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  function diamond(x: number, y: number, r: number, a: number, tilt = 0) {
    if (a <= 0.001) return;
    halo(x, y, 3.8 * r, gold, a * 0.42);
    c.save();
    c.translate(x, y);
    c.rotate(tilt);
    c.scale(r, r);
    c.fillStyle = color(pale, a);
    c.fill(starShape);
    c.restore();
  }
  const starShape = new Path2D('M0 -1 Q.045 -.09 .7 0 Q.045 .09 0 1 Q-.045 .09 -.7 0 Q-.045 -.09 0 -1');
  function gradient(x: number, y: number, X: number, Y: number, stops: Stops) {
    let g = c.createLinearGradient(x, y, X, Y);
    for (let [at, col] of stops) g.addColorStop(at, col);
    return g;
  }
  const stars = Array.from({ length: 1220 }, () => [rnd() * 2 - 1, rnd() * 2 - 1, rnd(), rnd(), rnd() * tau]);
  const groups = Array.from({ length: 18 }, () => {
    let x = 0,
      y = 0;
    const vertices = Array.from({ length: 5 + floor(rnd() * 6) }, () => [
      (x += (rnd() - 0.5) * 0.32),
      (y += (rnd() - 0.5) * 0.32),
    ]);
    return [rnd() * tau, 0.42 + rnd() * 1.7, rnd(), vertices] as const;
  });
  const dust = Array.from({ length: 163 }, () => [rnd(), rnd(), rnd(), rnd(), rnd()]);
  // Tile a little neutral grain over the sky. Avoid reading all pixels of
  // a full-resolution GPU canvas back to the CPU on every cover change.
  const grain = canvas(193, 193);
  const noiseTile = grain.createImageData(193, 193);
  for (let i = 0; i < noiseTile.data.length; i += 4) {
    const v = rnd() + rnd() - 1;
    noiseTile.data[i] = noiseTile.data[i + 1] = noiseTile.data[i + 2] = v > 0 ? 255 : 0;
    noiseTile.data[i + 3] = abs(v) * 5;
  }
  grain.putImageData(noiseTile, 0, 0);
  function makeSky() {
    const theme = targetTheme;
    seed = 1001;
    sky.canvas.width = surface.canvas.width;
    sky.canvas.height = surface.canvas.height;
    sky.setTransform(dpr, 0, 0, dpr, 0, 0);
    sky.fillStyle = color(theme.sky, 1);
    sky.fillRect(0, 0, W, H);
    halo(0.41 * W, 0.48 * H, unit * 1.12, theme.nebula, 0.66, sky);
    halo(0.89 * W, 0.16 * H, unit * 0.83, theme.mist, 0.62, sky);
    halo(0.18 * W, 0.96 * H, unit * 0.72, theme.horizon, 0.52, sky);
    halo(0.68 * W, 0.87 * H, unit * 0.72, theme.dusk, 0.33, sky);
    // A soft, diagonal field of dust beneath the moving points.
    for (let j = 0; j < 310; j++) {
      let x = rnd(),
        y = 0.83 - x * 0.66 + (rnd() + rnd() + rnd() - 1.5) * 0.28;
      halo(
        x * W,
        y * H,
        (0.02 + pow(rnd(), 3) * 0.24) * unit,
        j % 2 ? theme.dust : theme.haze,
        0.012 + rnd() * 0.027,
        sky,
      );
    }
    sky.fillStyle = sky.createPattern(grain.canvas, 'repeat')!;
    sky.fillRect(0, 0, W, H);
  }
  let renderQuality = -1;
  // The star dial turns as one rigid piece. Keep its subdivisions as
  // two paths so a rotation needs two strokes instead of 180.
  const dialTicks = [new Path2D(), new Path2D()];
  const dialStars: number[][] = [];
  function buildDial() {
    const r = unit * 0.586,
      scale = unit / 900;
    dialStars.length = 0;
    dialTicks[0] = new Path2D();
    dialTicks[1] = new Path2D();
    for (let j = 0; j < 180; j++) {
      const a = (tau * (j + 1)) / 180;
      const x = -sin(a),
        y = cos(a);
      const big = j % 15 === 0;
      const path = dialTicks[big ? 1 : 0];
      const end = r + (big ? 15 : j % 3 === 0 ? 9 : 4) * scale;
      path.moveTo(x * r, y * r);
      path.lineTo(x * end, y * end);
      if (big) dialStars.push([x * (r + 24 * scale), y * (r + 24 * scale), a]);
    }
  }
  function resize() {
    W = root.clientWidth;
    H = root.clientHeight;
    renderQuality = settings.quality;
    const maxWidth = [1280, 1920, 2880][renderQuality];
    dpr = min(2, hostDpr, maxWidth / W, (maxWidth * 0.67) / H, max(devicePixelRatio, renderQuality === 2 ? 1.5 : 1));
    unit = min(H, W / 1.6);
    buildDial();
    small = W / H < 1.14;
    for (let a of [surface, light]) {
      a.canvas.width = round(W * dpr);
      a.canvas.height = round(H * dpr);
    }
    const scale = [0.22, 0.29, 0.36][renderQuality];
    for (let a of [blur, mist]) {
      a.canvas.width = max(1, round(W * dpr * scale));
      a.canvas.height = max(1, round(H * dpr * scale));
    }
    makeSky();
  }
  // Use the same grain for every cover, changing only its tint.
  function makeMoon() {
    seed = 5297;
    const rgb = targetTheme.moon.split(',').map(Number);
    const m = canvas(360, 360);
    const img = m.createImageData(360, 360);
    for (let y = 0; y < 360; y++)
      for (let x = 0; x < 360; x++) {
        const r = hypot(x - 180, y - 180);
        const l =
          15 * sin(x * 0.064 + y * 0.02) + 9 * sin(y * 0.103 - x * 0.09) + 11 * cos(0.2 * x) * cos(0.19 * y);
        const k = 36 * (rnd() + rnd() - 1) + l + 22 * sin(x * 0.012) + 38 * exp((r - 178) / 15);
        const b = 4 * (x + 360 * y);
        for (let i = 0; i < 3; i++) img.data[b + i] = rgb[i] + k * (0.45 + (255 - rgb[i]) * 0.005);
        img.data[b + 3] = 255 * clamp(180 - r);
      }
    m.putImageData(img, 0, 0);
    return m.canvas;
  }
  let moon = makeMoon();
  function softLayer(draw: () => void, r: number, opacity = 1) {
    const target = c;
    c = mist;
    const scale = mist.canvas.width / W;
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.clearRect(0, 0, W, H);
    c.save();
    draw();
    c.restore();
    c = target;
    composite(mist.canvas, r, opacity);
  }
  function composite(source: HTMLCanvasElement, r: number, opacity: number) {
    const w = blur.canvas.width,
      height = blur.canvas.height;
    blur.clearRect(0, 0, w, height);
    blur.filter = 'blur(' + (r * w) / W + 'px)';
    blur.drawImage(source, 0, 0, w, height);
    blur.filter = 'none';
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = opacity;
    c.drawImage(blur.canvas, 0, 0, W, H);
    c.restore();
  }
  // The helix turns continuously, independently of the length of the current lyric.
  const seconds = 5.2,
    total = orbitPeriod,
    origin = 0.56,
    N = 80,
    stride = 8;
  let caption = '',
    anchor = 0;
  const rad = tau / N,
    pitch = 2.11;
  let beat = 0;
  let tideAge = 1,
    tideLight = 0;
  let h = 1,
    travel = 0,
    turn = 0;
  let shaftY = 0,
    entranceY = 0;
  function camera(t: number, now: number) {
    ({ cycle, phase, travel, turn } = motionAt(t));
    h = unit / 900;
    time = t;
    cam = flight(t, W, H, unit);
    shaftY = cam.y;
    if (stairsOnly) {
      // In reverse, stream earlier turns indefinitely past the entrance.
      entranceY = min(0, t * axialSpeed(settings));
      cam = controls.update(cam, W, H, unit, now);
      stairWeight = 1;
      const enter = settings.intro && settings.camera !== 1 ? smooth(1.25, 5.5, t) : 1;
      const angle = t * 0.00286 * settings.moonOrbit + 1.94;
      const radius = enter * (0.632 + 0.022 * sin(angle * 2)) * settings.orbitRadius * 0.01;
      focus = project(
        radius * cos(angle),
        lerp(-0.095, shaftY + 2.42 + 0.14 * cos(angle * 2), enter),
        radius * sin(angle),
      );
      return;
    }
    secondsInFlight = wrap(t, total) - shaftDuration;
    stairWeight = 1 - smooth(5.33, 6.07, secondsInFlight) + smooth(46.8, 47.6, secondsInFlight);
    helixZ = secondsInFlight < 26 ? 0 : worldLength;
    const drift = smooth(-11, -4.7, secondsInFlight) * smooth(5, 2, secondsInFlight);
    focus = project(0.72 * drift, -0.095, -0.31 * drift);
  }
  function project(x: number, y: number, z: number) {
    return cam.project(x, y, helixZ - z);
  }
  // One height field for glass, rail, pendants, type and the mount solver.
  // The slope of the two waves stays below the rise between adjacent steps.
  function stepY(q: number, t = time) {
    const wave = t * settings.speed * 0.01;
    return (
      (q * pitch) / N +
      settings.rise * 0.01 * (0.116 * sin(0.142 * q - 1.46 * wave) + 0.027 * sin(0.327 * q + 0.91 * wave))
    );
  }
  function radius(q: number) {
    return (
      0.455 +
      settings.width *
        0.01 *
        (0.6 +
          0.00064 * settings.rise * sin(q * 0.142 - time * 0.0146 * settings.speed) +
          0.048 * cos(2 * q * rad - phase) +
          0.036 * sin(q * rad * 3 + phase * 2))
    );
  }
  // Integer steps share a height and a radial axis across every rail,
  // edge and pendant. Fractional positions keep full curve precision.
  const axes = new Float64Array(440 * 3);
  let axisStart = 0;
  function orbit(q: number, r: number, dy = 0, da = 0) {
    if (stairsOnly && !da && Number.isInteger(q) && q >= axisStart && q < axisStart + 440) {
      const i = (q - axisStart) * 3;
      return project(r * axes[i], axes[i + 1] + dy, r * axes[i + 2]);
    }
    const a = q * rad + turn + da;
    return project(r * cos(a), stepY(q) + dy, r * sin(a));
  }
  function segment(a: number[], b: number[], w: number, col: Paint) {
    if (
      (a[0] < -w && b[0] < -w) ||
      (a[1] < -w && b[1] < -w) ||
      (a[0] > W + w && b[0] > W + w) ||
      (a[1] > H + w && b[1] > H + w)
    )
      return;
    stroke(a[0], a[1], b[0], b[1], w, col);
  }
  function grad(a: number[], b: number[], stops: Stops) {
    return gradient(a[0], a[1], b[0], b[1], stops);
  }
  function poly(points: number[][], fill: Paint) {
    c.beginPath();
    for (const p of points) c.lineTo(p[0], p[1]);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  }
  function arc(
    x: number,
    y: number,
    r: number,
    w: number,
    col: Paint,
    start = 0,
    len = tau,
    dash: number[] = [],
  ) {
    c.strokeStyle = col;
    c.lineWidth = w;
    c.setLineDash(dash);
    c.beginPath();
    c.arc(x, y, r, start, start + len);
    c.stroke();
    c.setLineDash([]);
  }
  function bead(p: number[], r: number, col: Paint) {
    point(p[0], p[1], r, col);
  }
  function spark(p: number[], r: number, a: number, roll = 0) {
    diamond(p[0], p[1], r, a, roll);
  }
  function glow(p: number[], r: number, col: string, a: number) {
    if (p[0] < -r || p[1] < -r || p[0] > W + r || p[1] > H + r) return;
    halo(p[0], p[1], r, col, a);
  }
  function streak(a: number[], b: number[], w: number, col: string, alpha: number) {
    segment(
      a,
      b,
      w,
      grad(a, b, [
        [0, color(col, 0)],
        [0.8, color(col, 0.5 * alpha)],
        [1, color(col, alpha)],
      ]),
    );
  }
  function starField() {
    const driftX = -0.21 * cam.yaw * unit,
      driftY = -0.17 * cam.pitch * unit;
    const cs = cos(cam.roll * 0.58),
      sn = sin(cam.roll * 0.58);
    for (let i = 0; i < (stars.length * settings.stars) / 100; i++) {
      const [x, y, z, l, q] = stars[i],
        a = phase + q;
      const dx = x * W * 0.57 + driftX,
        dy = y * H * 0.57 + driftY;
      const sx = wrap(cs * dx - sn * dy + (0.008 + 0.027 * z) * unit * sin(a) + 0.55 * W, 1.1 * W) - 0.05 * W;
      const sy = wrap(sn * dx + cs * dy + (0.005 + 0.031 * z) * unit * cos(a) + 0.55 * H, 1.1 * H) - 0.05 * H;
      const v = (0.25 + 0.72 * l) * (0.59 + 0.39 * sin(phase * (4 + (i % 6)) + q));
      let r = (0.19 + 1.09 * l * l) * h * (0.5 + z);
      if (sx < 0 || sy < 0 || sx > W || sy > H) continue;
      if (i % 37 === 5) diamond(sx, sy, 5.9 * r, v * 0.94, q * 0.12);
      else {
        if (l > 0.88) halo(sx, sy, r * 6, blue, v * 0.37);
        const fill = color(i % 5 ? theme.star : pale, v * 0.84);
        // Subpixel stars need only coverage, not a tessellated arc.
        if (r * dpr < 0.68) {
          const half = max(0.29, r) * 0.886;
          c.fillStyle = fill;
          c.fillRect(sx - half, sy - half, 2 * half, 2 * half);
        } else point(sx, sy, r, fill);
      }
    }
    if (settings.constellation)
      for (const [a, r, d, pts] of groups) {
        const x = W * (0.51 + 0.31 * r * cos(a)) + 0.028 * unit * sin(phase + a) + driftX;
        const y = H * (0.46 + 0.29 * r * sin(a)) + 0.016 * unit * cos(phase * 2 + d) + driftY;
        const ps = pts.map(([u, v]) => [x + u * unit * 0.37, y + v * unit * 0.37]);
        for (let i = 0; i < ps.length; i++) {
          bead(ps[i], h * 1.13, color(blue, 0.49));
          for (let j = i + 1; j < min(i + 4, ps.length); j++) {
            const dist = hypot(ps[i][0] - ps[j][0], ps[i][1] - ps[j][1]);
            if (dist < unit * 0.11)
              segment(ps[i], ps[j], h * 0.65, color(inkBlue, 0.3 * smooth(0.11, 0.026, dist / unit)));
          }
        }
      }
    const dialLight =
      settings.mainMoon * settings.satellites * smooth(1.7, 4.7, focus[3]) * smooth(10, 6, focus[3]);
    if (dialLight > 0) {
      // An engraved stellar atlas, just visible behind the staircase.
      c.save();
      c.globalAlpha = dialLight;
      c.translate(focus[0], focus[1]);
      c.rotate(0.1 * sin(phase));
      const r = unit * 0.586;
      arc(0, 0, r, 0.78 * h, color(blue, 0.18));
      arc(0, 0, r - 8 * h, 0.74 * h, color(blue, 0.25), 0, tau, [1.35 * h, 6 * h]);
      arc(0, 0, r + unit * 0.215, 0.7 * h, color(blue, 0.11));
      c.lineWidth = h * 0.7;
      for (let i = 0; i < 2; i++) {
        c.strokeStyle = color(gold, i ? 0.54 : 0.23);
        c.stroke(dialTicks[i]);
      }
      for (const [x, y, a] of dialStars) diamond(x, y, 4 * h, 0.63, a);
      c.restore();
    }
    for (let i = 0; i < 4; i++) {
      const k = wrap((phase / tau) * 3 + i * 0.24);
      if (k > 0.28) continue;
      const x = W * (0.2 + i * 0.25 - k),
        y = H * (0.07 + (i % 3) * 0.3 + k * 0.56);
      const a = 0.77 * sin((PI * k) / 0.28) ** 3;
      streak([x + unit * 0.14, y - unit * 0.046], [x, y], h, pale, a);
      diamond(x, y, h * 4, a);
    }
  }
  // The boundary between sunlight and shade projects to half an ellipse.
  // Use the same orbit for the main moon and the phased brass pendants.
  function lunarFace(radius: number, angle: number) {
    const m = cos(angle);
    c.beginPath();
    c.arc(0, 0, radius, PI * 0.5, PI * 1.5);
    if (abs(m) < 0.0001) c.lineTo(0, radius);
    else c.ellipse(0, 0, abs(m) * radius, radius, 0, -PI * 0.5, PI * 0.5, m < 0);
    c.closePath();
  }
  function medallion(p: number[], id: number, b: number, rot: number) {
    const [x, y, s] = p,
      r = s * 0.00071 * settings.smallSize;
    const angle = (id * PI) / 4 + time * 0.0062 * settings.smallSpeed;
    const lit = 0.5 + 0.5 * cos(angle);
    c.save();
    c.translate(x, y);
    c.rotate(rot + 0.17 * sin(time * 0.68 + id));
    c.scale(r, r);
    c.globalAlpha *= clamp(b * 1.18);
    point(0, 0, 1.03, color(theme.phaseShadow, 1));
    arc(0, 0, 1.18, 0.024, color(gold, 0.59), time * 0.33, tau, [0.033, 0.12]);
    arc(0, 0, 0.96, 0.046, color(pale, 0.87));
    arc(0, 0, 1.12, 0.029, color(pale, 0.85), angle, PI * 0.55);
    for (let j = 0; j < 4; j++) {
      c.rotate(PI / 2);
      point(1.16, 0, 0.049, color(pale, 0.95));
    }
    c.save();
    if (sin(angle) < 0) c.scale(-1, 1);
    lunarFace(0.838, angle);
    c.fillStyle = gradient(-0.93, -0.78, 0.63, 0.95, [
      [0, color(theme.phaseLight, 1)],
      [0.5, color(theme.phaseMid, 1)],
      [1, color(theme.phaseDark, 1)],
    ]);
    c.fill();
    c.restore();
    diamond(1.12 * cos(angle), 1.12 * sin(angle), 0.24, 0.89, angle);
    if (lit < 0.23) diamond(0, 0, 0.34, 0.87 * smooth(0.23, 0.01, lit), time * 0.59);
    c.restore();
  }
  function constellationMoon() {
    const [x, y] = focus,
      r = focus[2] * 0.00173 * settings.moonSize;
    const angle = (settings.moonPhase * PI) / 180 + time * 0.00375 * settings.lunarSpeed;
    const lit = 0.5 + 0.5 * cos(angle);
    halo(x, y, r * 4.23, theme.moonGlow, 0.0055 * settings.moonHalo);
    halo(x, y, r * 2.5, gold, (0.13 + lit * 0.28) * 0.01 * settings.moonHalo);
    c.save();
    c.translate(x, y);
    c.rotate(-0.27 + 0.17 * sin(time * 0.51));
    point(0, 0, r, color(theme.moonShadow, 1));
    arc(0, 0, r, 0.86 * h, color(gold, 0.6));
    c.save();
    if (sin(angle) < 0) c.scale(-1, 1);
    lunarFace(r, angle);
    c.clip();
    c.drawImage(moon, -r, -r, r * 2, r * 2);
    if (fade) {
      c.globalAlpha *= 1 - mix;
      c.drawImage(fade.moon, -r, -r, r * 2, r * 2);
    }
    c.restore();
    if (!settings.satellites) {
      c.restore();
      return;
    }
    arc(0, 0, 1.36 * r, h * 0.97, color(gold, 0.68), angle, tau * 0.73);
    arc(0, 0, 1.47 * r, h * 0.91, color(pale, 0.69), -time * 0.18, tau, [0.91 * h, 5 * h]);
    for (let j = 0; j < 4; j++) {
      c.rotate(0.5 * PI);
      stroke(0, -r * 1.35, 0, -r * 1.54, h, color(pale, 0.68));
    }
    const star = angle * 0.86;
    diamond(1.36 * r * cos(star), 1.36 * r * sin(star), r * 0.22, 0.97, star);
    if (lit < 0.32) diamond(0, 0, r * 0.26, smooth(0.32, 0.02, lit), phase);
    c.rotate(0.22 * sin(0.72 * time));
    c.scale(1, 0.26 + 0.13 * sin(time * 0.68));
    arc(0, 0, r * 1.89, 1.49 * h, color(gold, 0.77), -0.65, PI * 1.34);
    arc(0, 0, r * 2.02, 0.8 * h, color(pale, 0.76), -angle, tau * 0.56);
    const a = time * 0.94;
    c.translate(r * 1.89 * cos(a), r * 1.89 * sin(a));
    c.scale(1, 1 / (0.26 + 0.13 * sin(time * 0.68)));
    halo(0, 0, 18 * h, gold, 0.7);
    diamond(0, 0, 7 * h, 0.98);
    c.restore();
  }

  function pendant(a: number[], length: number, b: number, k: number) {
    const swing = 0.041 * sin(phase * 3 + k);
    const l = length * h,
      x = a[0] + swing * l,
      y = a[1] + l;
    const end = [x, y];
    segment(a, end, 0.72 * h, color(gold, b * 0.59));
    const v = 0.59 + 0.21 * sin(phase * 5 + k);
    point(lerp(a[0], x, v), lerp(a[1], y, v), 1.3 * h, color(pale, b));
    arc(x, y, 4 * h, h * 0.72, color(gold, 0.82 * b));
    spark([x, y + 12 * h], h * 6, b, 0.13);
    if (k % 2 === 0) {
      stroke(x, y + 18 * h, x, y + 32 * h, 0.56 * h, color(gold, b * 0.63));
      point(x, y + 32 * h, h * 1.42, color(pale, b));
    }
  }
  // All treads are level wedges. Consecutive wedges are separated by a
  // fixed drop. The transparent risers and the rails follow that drop.
  function tread(id: number) {
    const q = id + travel,
      n = wrap(id, N),
      r = radius(q);
    const a = orbit(q, 0.455),
      b = orbit(q, r);
    const mid = orbit(q, 0.82);
    const near = clamp((focus[3] - mid[3]) * 0.61 + 0.66);
    const extra = small ? clamp((H / W - 0.78) * 0.87) : 0;
    const alpha =
      smooth(0.16, 0.53, min(a[3], b[3], mid[3])) *
      smooth(-4.45 - extra, -2.93 - extra, (q * pitch) / N - entranceY) *
      (stairsOnly ? 1 : smooth(6.97, 4.45, (q * pitch) / N)) *
      smooth(7.5, 2.2, mid[3]);
    const shade = alpha * (0.54 + 0.46 * near) * settings.base * 0.01;
    return createTreadShape(q, n, r, a, b, mid, alpha, shade);
  }
  function drawTread(t: Tread) {
    const { q, n, r, a, b, mid, alpha, shade } = t;
    if (
      alpha < 0.002 ||
      (!visiblePoint(a, unit * 0.46) && !visiblePoint(b, unit * 0.46) && !visiblePoint(mid, unit * 0.46))
    )
      return;
    const main = n % 5 === 0,
      w = min(h * 4, mid[2] * 0.00352) * settings.line * 0.01;
    const z = rad * 0.78;
    const A = orbit(q, 0.455, 0, z),
      B = orbit(q, r, 0, z);
    const wave =
      (tau * q) / (0.49 * settings.spacing) - time * 0.017 * settings.speed * (settings.waveDirection ? -1 : 1);
    const crest = pow(0.5 + 0.5 * sin(wave), (10 * 100) / settings.breadth);
    let song = 0;
    for (const runner of singing) {
      const delta = runner.q - q;
      if (abs(delta) < 12) song = max(song, runner.strength * exp((-delta * delta) / 13));
    }
    const echo = tideLight * smooth(0.52, 0, abs(mid[3] - lerp(5.75, 1.02, tideAge)));
    const glint = clamp(
      ((crest + 0.56 * song + 0.32 * beat * Math.sqrt(crest) + echo * 0.55) * settings.strength) / 100,
    );
    // At depth the risers and filaments project onto the same pixels.
    // Keep the silhouette, rotating wave and outer pin, skip subpixel detail.
    const detail = smooth(3.95, 2.8, mid[3] * (renderQuality === 0 ? 1.32 : renderQuality === 2 ? 0.79 : 1));
    if (detail < 1) {
      const opacity = 1 - detail;
      poly([a, b, B, A], color(theme.glass, opacity * (shade * 0.85 + glint * alpha * 0.1)));
      const inner = orbit(q, 0.401);
      segment(inner, b, w * (1.37 + glint), color(pale, opacity * (shade + 0.67 * alpha * glint)));
      if (settings.rail) segment(inner, orbit(q + 1, 0.401), w, color(gold, shade * opacity));
      if (main && settings.smallMoons) {
        const node = orbit(q, r + 0.25);
        bead(node, w * 4.2, color(gold, shade * opacity * 0.95));
      }
      if (!detail) return;
    }
    const layerAlpha = c.globalAlpha;
    c.globalAlpha *= detail;
    const down = (stepY(q + 1) - stepY(q)) * 0.84,
      L = orbit(q, 0.455, down),
      R = orbit(q, r, down);
    // Edge strips stay radial in world space.
    poly(
      [a, b, B, A],
      grad(a, b, [
        [0, color(theme.glass, shade * 0.65)],
        [0.63, color(theme.glassShade, shade * 0.87)],
        [1, color(theme.glassEdge, shade * 0.68)],
      ]),
    );
    poly([b, B, orbit(q, r, down, z), R], color(theme.riser, shade * 0.52));
    poly(
      [a, b, R, L],
      grad(a, b, [
        [0, color(theme.riserShade, shade * 0.64)],
        [1, color(theme.riserEdge, shade * 0.45)],
      ]),
    );
    segment(L, R, w * 0.47, color(amber, shade * 0.64));
    segment(a, L, w * 0.78, color(pale, shade));
    segment(b, R, w * 0.82, color(pale, shade));
    segment(b, B, w * 0.68, color(gold, shade * 0.75));
    segment(A, B, w * 0.5, color(pale, shade * 0.63));
    const k = main ? 0.015 : 0.055;
    const inner = orbit(q, 0.455 - k),
      outer = orbit(q, r + (main ? 0.082 : 0.013));
    segment(
      inner,
      outer,
      w * (main ? 2.02 : 1.46),
      grad(inner, outer, [
        [0, color(amber, 0.77 * shade)],
        [0.26, color(pale, shade)],
        [0.72, color(gold, (0.77 + 0.23 * glint) * shade)],
        [1, color(pale, shade)],
      ]),
    );
    if (main) {
      const beadRadius = lerp(0.465, r - 0.05, 0.5 + 0.5 * sin(time * 1.67 - q * 0.16));
      const runner = orbit(q, beadRadius, 0, z * 0.46);
      bead(runner, w * 1.48, color(pale, shade * 0.94));
      glow(runner, w * 9, gold, shade * 0.48);
      segment(orbit(q, 0.5, 0, z * 0.46), orbit(q, r - 0.05, 0, z * 0.46), w * 0.65, color(gold, shade * 0.73));
      bead(outer, w * 1.84, color(pale, shade));
      glow(outer, w * 12, gold, shade * 0.37);
      bead(inner, w * 1.31, color(pale, shade));
    } else {
      const s = orbit(q, r - 0.08);
      segment(s, orbit(q, r - 0.057), w * 1.7, color(pale, 0.68 * shade));
      if (n % 2 === 0) bead(outer, w * 1.27, color(gold, shade));
    }
    if (glint > 0.012) {
      const lit = alpha * glint;
      const flame = orbit(q, 0.45 + (r - 0.45) * (0.5 + 0.46 * sin(wave - PI * 0.5)));
      poly(
        [a, b, B, A],
        grad(a, b, [
          [0, color(pale, 0.71 * lit)],
          [0.42, color(gold, 0.5 * lit)],
          [1, color(gold, 0.16 * lit)],
        ]),
      );
      segment(inner, outer, w * 4.4, color(gold, 0.22 * lit));
      segment(inner, outer, w * 1.95, color(pale, lit));
      glow(flame, w * 21, gold, 0.58 * lit);
      glow(inner, w * 15, gold, 0.45 * lit);
      if (main) spark(flame, w * 5, lit);
    }
    const next = q + 1;
    const nextRadius = radius(next);
    if (settings.rail) {
      const edge = color(gold, shade * 0.73);
      segment(orbit(q, 0.401), orbit(next, 0.401), w * 0.88, edge);
      segment(orbit(q, 0.385, 0.018), orbit(next, 0.385, 0.018), w * 0.58, color(gold, shade * 0.52));
      segment(orbit(q, r + 0.115), orbit(next, nextRadius + 0.115), w * 0.86, edge);
      segment(
        orbit(q, r + 0.152, 0.018),
        orbit(next, nextRadius + 0.152, 0.018),
        w * 0.64,
        color(gold, shade * 0.5),
      );
      segment(orbit(q, r + 0.35), orbit(next, nextRadius + 0.35), w * 0.56, color(gold, shade * 0.46));
    }
    // Two filaments cross above the inner rim. Their glints chase the swell.
    if (settings.threads)
      for (const side of [-1, 1]) {
        const filament = (n: number) => {
          const v = side * sin(0.216 * n - time * 1.74);
          return orbit(n, 0.359 + 0.026 * v, -0.048 + 0.029 * v);
        };
        const p = filament(q);
        const pulse = pow(0.5 + 0.5 * cos(0.216 * q - time * 1.74 + side * 1.69), 12);
        segment(
          p,
          filament(next),
          w * (0.38 + pulse * 0.73),
          color(side > 0 ? pale : inkBlue, alpha * settings.threads * 0.01 * (0.45 + 0.5 * pulse)),
        );
        if (pulse > 0.88) {
          bead(p, w * 1.39, color(pale, shade));
          glow(p, 9 * w, gold, shade * 0.44);
        }
      }
    if (n % 2 === 0) bead(orbit(q, r + 0.35), w * 1.23, color(pale, shade * 0.93));
    if (main) {
      const pin = orbit(q, r + 0.118),
        node = orbit(q, r + 0.25);
      segment(outer, pin, 0.92 * w, color(pale, shade * 0.85));
      segment(pin, node, w * 0.69, color(gold, shade * 0.72));
      spark(pin, 5 * w, shade);
      glow(node, w * 39, gold, shade * 0.17);
      // The far side at a fold projects into a smaller area.
      const nextNode = orbit(next, nextRadius + 0.25);
      const gap = hypot(nextNode[0] - node[0], nextNode[1] - node[1]) / node[2];
      const visibility = 0.24 + 0.76 * smooth(0.017, 0.055, gap);
      if (settings.smallMoons && visiblePoint(node, unit * 0.1))
        medallion(node, n / 5, shade * visibility, -0.28 + q * 0.026);
    }
    if (n % 10 === 3 && visiblePoint(outer, unit * 0.25)) {
      const pin = orbit(q, r + 0.153, 0.018);
      pendant(pin, 36 + 70 * (0.5 + 0.5 * cos(n * 1.26)), 0.95 * shade, n);
    }
    c.globalAlpha = layerAlpha;
  }
  function fallingLights() {
    for (let i = 0; i < 2.9 * settings.dust; i++) {
      const [a, b, r, k, v] = stars[i];
      const angle = a * PI + phase * (i % 2 ? 1 : 2);
      const y = (wrap(0.5 + 0.5 * b + phase / tau) - 0.5) * 4.8;
      const rad = 0.42 + r * 1.56;
      const pos = project(rad * cos(angle), stairsOnly ? shaftY + 2.53 + y : y, rad * sin(angle));
      let alpha = (0.18 + 0.71 * k) * smooth(2.38, 1.53, abs(y)) * (0.58 + 0.42 * sin(phase * 7 + v));
      if (pos[0] < 0 || pos[0] > W || pos[1] < 0 || pos[1] > H) continue;
      if (i % 13 === 1) {
        spark(pos, 6 * h, alpha);
        streak([pos[0] - 2 * h, pos[1] - 30 * h], pos, 0.72 * h, gold, alpha);
      } else {
        bead(pos, (0.36 + 1.29 * k) * h, color(pale, alpha));
        if (i % 3 === 0) glow(pos, 8 * h, gold, alpha * 0.34);
      }
    }
  }
  // Extract points from the actual strokes, once per glyph. These sparks
  // follow the reveal front instead of appearing at random in a rectangle.
  const stencil = canvas(144, 144);
  const samplesByGlyph = new Map<string, number[][]>();
  function strokePoints(ch: string) {
    let points = samplesByGlyph.get(ch);
    if (points) return points;
    points = [];
    stencil.clearRect(0, 0, 144, 144);
    // Folia: use the same effective family as the type (host stack first) so the spark
    // sampling stencil cannot silently fall back to the backup face while a host font is active.
    stencil.font = '400 100px ' + (host?.fontStack() || lyricFontStack(font, ch, 'moonfall'));
    stencil.textAlign = 'center';
    stencil.textBaseline = 'middle';
    stencil.fillText(ch, 72, 72);
    const pixels = stencil.getImageData(0, 0, 144, 144).data;
    for (let j = 0; j < 144; j += 3)
      for (let i = j % 5; i < 144; i += 4) {
        if (pixels[4 * (j * 144 + i) + 3] > 64) points.push([i - 72, j - 72, noise(j * 144 + i)]);
      }
    if (samplesByGlyph.size >= 192) samplesByGlyph.clear();
    samplesByGlyph.set(ch, points);
    return points;
  }
  type Material = 'step' | 'eclipse' | 'harp' | 'water';
  // The readable layer and the animated gold edge have separate clocks.
  // A whole phrase is already engraved while each sung word lights up.
  function illumination(cue: Phrase, i: number, count: number) {
    const span = cue.end - cue.start;
    const time = cue.lights[i] ?? cue.start;
    const onset = max(cue.start, min(cue.end - min(340, span * 0.22), time));
    const rise = smooth(onset - min(235, span * 0.16), onset + min(320, span * 0.18), clock);
    const offset = i / max(1, count - 1);
    const away = smooth(
      cue.end - min(470, span * 0.26) + min(120, span * 0.085) * offset,
      cue.end + min(145, span * 0.14),
      clock,
    );
    return { rise, away };
  }
  function paintLetter(
    ch: string,
    i: number,
    count: number,
    material: Material,
    scale: number,
    cue: Phrase,
    opacity: number,
    order = 1,
  ) {
    if (!ch.trim()) return;
    const { rise: appear, away: vanish } = illumination(cue, i, count);
    const strength = appear * (1 - vanish);
    const eclipse = material === 'eclipse',
      harp = material === 'harp',
      water = material === 'water';
    const active = strength < 1;
    c.font = '400 100px ' + font;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    if (active && opacity > 0.001) {
      c.save();
      c.globalAlpha *= opacity * 0.86;
      c.shadowColor = '#000723';
      c.shadowBlur = min(16, scale * dpr * 12);
      c.fillStyle = '#ffe4a1';
      c.fillText(ch, 0, 0);
      c.restore();
    }
    if (strength < 0.001) return;
    c.save();
    c.globalAlpha *= opacity;
    if (active) {
      // A circular penumbra, taut filaments, a wave front or a gold seam.
      c.beginPath();
      if (eclipse) {
        c.arc(-54 * order, 5, 140 * strength, 0, tau);
      } else if (harp) {
        for (let j = -6; j < 6; j++) {
          const progress = clamp(strength * 1.35 - 0.35 * noise(j + i * 19));
          c.rect(j * 11, -68, 11, progress * 136);
        }
      } else if (water) {
        for (let j = -68; j <= 68; j += 2) c.lineTo(j, 61 - 128 * strength + 6 * sin(j * 0.11 + phase * 25));
        c.lineTo(68, 72);
        c.lineTo(-68, 72);
      } else c.rect(-72, 66 - 134 * strength, 144, 144);
      c.clip();
    }
    c.shadowColor = '#020525';
    c.shadowBlur = min(18, scale * dpr * 14);
    c.fillStyle = '#674027';
    c.fillText(ch, 0, 3);
    c.shadowColor = color(gold, 0.78);
    c.fillStyle = gradient(-13, -50, 13, 51, [
      [0, '#fffdf3'],
      [0.47, '#fff4ce'],
      [1, '#f1b948'],
    ]);
    c.fillText(ch, 0, 0);
    c.restore();
    if (!active) return;
    const fall = vanish > 0;
    for (const [x, y, r] of strokePoints(ch)) {
      const front = eclipse ? hypot(x + 54 * order, y - 5) / 140 : harp ? (y + 68) / 136 : (66 - y) / 134;
      const d = clamp((front - strength) * 2.14);
      if (strength > front + 0.055 || d >= 1) continue;
      const alpha = (1 - d) * (0.51 + 0.49 * r);
      const X = eclipse
        ? x + order * 112 * d
        : harp
          ? x
          : water
            ? x + d * sin(phase * 24 + y * 0.2) * 38
            : lerp(x, fall ? x + 72 * (r - 0.5) : 0, d);
      const Y = eclipse
        ? y * (1 - d) - d * 54
        : harp
          ? y - d * (95 + 84 * r)
          : water
            ? lerp(y, 129 - y * 0.48, d)
            : lerp(y, fall ? 135 + 126 * r : 70, d);
      if (harp && r > 0.87) stroke(X, Y - 84, X, Y, 0.84, color(gold, alpha * 0.55));
      if (water && r > 0.82) stroke(X - 11 * d, Y, X + 11 * d, Y, 1.43, color(pale, alpha));
      point(X, Y, 1.14 + 1.24 * r, color(pale, alpha));
      if (r > 0.946) diamond(X, Y, 6, alpha);
    }
  }

  type Mount = { id: number; side: number; extent: number; textRadius: number };
  let lineMid = 0,
    lineSpan = 0;
  const fonts = [
    '"Noto Serif SC","Songti SC","STSong","FangSong","SimSun",serif',
    '"Segoe UI","Microsoft YaHei UI","PingFang SC",sans-serif',
    '"KaiTi","STKaiti",serif',
  ];
  let font = fonts[settings.font];
  const measurements = new Map<
    string,
    { glyphs: string[]; advances: number[]; width: number; family: string }
  >();
  function metrics() {
    const cached = measurements.get(caption);
    if (cached) return cached;
    const glyphs = Array.from(caption);
    const family = (host?.fontStack() || lyricFontStack(font, caption, 'moonfall'));
    c.font = '400 100px ' + family;
    const advances = glyphs.map(
      (ch) =>
        c.measureText(ch).width / 100 +
        ((ch.codePointAt(0) ?? 0) < 592 ? 0.085 : 0.19) * settings.letterGap * 0.01,
    );
    const result = { glyphs, advances, family, width: advances.reduce((a, b) => a + b, 0) };
    if (measurements.size >= 32) measurements.clear();
    measurements.set(caption, result);
    return result;
  }
  function motionAt(t: number) {
    const cycle = t / seconds + origin;
    const phase = (tau * wrap(t, total)) / total;
    if (stairsOnly) return { cycle, phase, travel: 0, turn: (t * settings.spin * PI) / 180 };
    return {
      cycle,
      phase,
      travel: (cycle - 0.5 + 0.084 * sin(tau * cycle)) * stride,
      turn: -0.035 + 0.169 * sin(phase * 2 + 0.4),
    };
  }
  // All distances are in steps on the same 3D helix. During a held note,
  // carry the line with the camera enough to keep it ahead of the near plane.
  function glide(cue: Phrase, ms: number) {
    const { pre, tail } = transitionWindow(cue, settings.entrance, settings.exit);
    const enter = smooth(cue.start - pre, cue.start + pre * 0.74, ms);
    const leave = Number.isFinite(cue.end) ? smooth(cue.end - tail * 0.8, cue.end + tail, ms) : 0;
    const duration = (cue.end - cue.start) / 1000;
    const speed = (axialSpeed(settings) * N) / pitch;
    const drift = min(1.45, 6 / duration) * settings.slide * 0.01;
    const limit = (1.48 * settings.zoom * 0.01 * N) / (pitch * duration);
    const rate = max(speed - limit, min(speed + limit, drift));
    const offset = (ms * 0.001 - lineMid) * rate + (enter - 1 + leave) * 0.142 * settings.slide;
    return { offset, enter, leave };
  }
  // Select a span of the inner handrail for the whole phrase, including
  // the approach to the next line. Avoid the rim's steep vertical tangents.
  function chooseMount(width: number): Mount {
    const mid = flight(lineMid, W, H, unit);
    const motion = motionAt(lineMid);
    const target = mid.y + (1.8 * settings.zoom) / 100;
    const base = round((target * N) / pitch - motion.travel);
    const samples = [-0.42, 0, 0.32, 0.42].map((f) => {
      const t = lineMid + f * lineSpan;
      const { offset } = glide(phrase, t * 1000);
      return { cam: flight(t, W, H, unit), motion: motionAt(t), offset, t, weight: f === 0 ? 3 : 1 };
    });
    const rim = 0.401;
    const rear=rearReading;
    // Rear typography only: extend the same orbital inscription to larger readable radius/span, with safe bounds in mount search.
    const textRadius = (rim - (0.058 * settings.inset) / 100) * (rear ? 1.18 : 1);
    const extent = min(rear ? 3.15 : 2.75, min(rear ? 2.70 : 2.37, 0.244 * width) * settings.fontSize * 0.01 * settings.arc * 0.01 * (rear ? 1.20 : 1));
    let best = Infinity,
      chosen: Mount | undefined;
    for (let j = -63; j <= 63; j++) {
      const id = base + j;
      const a = (id + motion.travel) * rad + motion.turn - mid.yaw + mid.roll;
      const side = sin(a) < 0 ? 1 : -1;
      if ((settings.arcSide === 1 && side < 0) || (settings.arcSide === 2 && side > 0)) continue;
      let cost = 0;
      for (const { cam, motion, offset, t, weight } of samples) {
        const project = (x: number) => {
          const q = id + motion.travel + offset + (x * extent * side) / rad;
          const angle = q * rad + motion.turn;
          return cam.project(textRadius * cos(angle), stepY(q, t), -textRadius * sin(angle));
        };
        const left = project(-0.5),
          right = project(0.5),
          center = project(0);
        const slope = atan2(right[1] - left[1], right[0] - left[0]);
        const arc = [left, project(-0.25), center, project(0.25), right];
        const depth = min(...arc.map((p) => p[3]));
        let overflow = 0;
        for (const p of arc) {
          overflow = max(overflow, (rear?.left ?? W * 0.08) - p[0], p[0] - (rear?.right ?? W * 0.92), (rear?.top ?? H * 0.132) - p[1], p[1] - (rear?.bottom ?? H * 0.828));
        }
        cost +=
          weight *
          (3.9 * slope * slope +
            1.4 * (center[3] - (cam.f / unit) * 1.43) ** 2 +
            420 * (overflow / unit) ** 2 +
            36 * max(0, 1.09 * settings.zoom * 0.01 - depth) ** 2 +
            2 * ((center[0] - (rear ? (rear.left + rear.right) / 2 : W / 2)) / unit) ** 2);
      }
      if (cost < best) {
        best = cost;
        chosen = { id, side, extent, textRadius };
      }
    }
    return chosen!;
  }

  // The illuminated segment moves through the letter centres at the word
  // timestamps. A second, wider pulse travels continuously along the stairs.
  const singing: { q: number; strength: number }[] = [];
  type GlyphSpace = { p: number[]; px: number; alpha: number };
  function inscription(occupied: GlyphSpace[]) {
    if (!caption || !stairWeight) return;
    const { glyphs, advances, width, family } = metrics();
    const key = [lineMid, lineSpan, W, H, caption].join('|');
    let mount = mounts.get(key);
    if (!mount) {
      if (mounts.size >= 12) mounts.clear();
      mount = chooseMount(width);
      mounts.set(key, mount);
    }
    const { id, extent, textRadius } = mount;
    const cue = phrase;
    const { offset, enter, leave } = glide(cue, clock);
    const middle = id + travel + offset;
    // An instrumental title can make many full turns. Keep its centre
    // moving uninterrupted, folding the type edge-on before reversing
    // reading direction. The illuminated rail stays visible throughout.
    let side = mount.side,
      facing = 1;
    if (controls.moved || !cue.lights.length || lineSpan > 9) {
      const a = orbit(middle - 4, textRadius),
        b = orbit(middle + 4, textRadius);
      const dx = b[0] - a[0];
      side = dx < 0 ? -1 : 1;
      facing = smooth(0.03, 0.4, abs(dx) / max(0.001, hypot(dx, b[1] - a[1])));
    }
    const opacity = smooth(0, 0.62, enter) * smooth(1, 0.28, leave);
    const { pearl, tint } = theme;
    const length = (side * extent) / rad;
    const Q = (f: number) => middle + (f - 0.5) * length;
    const pt = (f: number, r: number) => orbit(Q(f), r, -0.015);
    const layers: { depth: number; draw: () => void }[] = [];
    let pen = 0,
      front = 0;
    const letters = glyphs.map((ch, i) => {
      const advance = advances[i] / width;
      const x = pen + advance * 0.5;
      pen += advance;
      const rise = cue.lights.length ? illumination(cue, i, glyphs.length).rise : 1;
      front += rise * advance;
      return { ch, x, advance, rise, keyword: cue.colors?.[i] ?? null };
    });
    if (!settings.lyricWave || !cue.lights.length) front = 1;
    else singing.push({ q: Q(front), strength: opacity * facing });
    const rail = (f: number) => pt(f, 0.397);
    // A fine, luminous inlay follows the actual rail in depth, leaving
    // the centre of the shaft clear. No straight baseline or flying text.
    const count = 60;
    let prev = rail(0);
    for (let i = 0; i < count; i++) {
      const f = i / count,
        p = prev,
        next = rail((i + 1) / count);
      prev = next;
      if (p[3] < 0.15 || next[3] < 0.15) continue;
      const pulse = exp(-((front - f) ** 2) * 155) * settings.lyricWave * facing;
      layers.push({
        depth: p[3] - 0.02,
        draw() {
          const a = opacity * lerp(1, 0.26 + 0.64 * smooth(front + 0.05, front - 0.02, f), facing);
          segment(p, next, h * (1.56 + pulse * 2.1), color(pearl, a));
          if (i === 0) spark(p, h * 6, opacity);
          if (i === count - 1) spark(next, h * 6, opacity);
          if (pulse > 0.91) {
            glow(p, h * 19, tint, opacity * 0.58);
            if (abs(front - f) < 0.009) spark(p, h * 9, opacity);
          }
        },
      });
    }
    const incoming = occupied.length;
    if (settings.ocean && settings.sparks && cue.lights.length && facing > 0) {
      // Each syllable sends a little spray outwards from the illuminated
      // lip. Sample by song time so a seek never leaves orphan particles.
      for (let j = 0; j < letters.length; j++) {
        const ms = cue.lights[j];
        const age = (clock - ms) / 1120;
        if (!(age > 0 && age < 1) || !letters[j].ch.trim()) continue;
        const burst = opacity * facing * sin(PI * age) * settings.sparks * 0.01;
        const origin = Q(letters[j].x);
        for (let k = 0; k < 6; k++) {
          const offset = noise(j * 349 + k + trackSeed);
          const spin = 3.5 + 9 * offset;
          const dst = 0.25 + 0.51 * noise(917 + k * 17 + j * 351);
          const fly = (f: number) => orbit(origin + f * spin, 0.4 + dst * f, -0.045 - 0.17 * sin(PI * f));
          const p = fly(age);
          if (!visiblePoint(p)) continue;
          const tail = fly(max(0, age - 0.051));
          if (tail[3] < 0.13) continue;
          const radius = min(2.7 * h, p[2] * 0.0025) * (1.4 - age);
          layers.push({
            depth: p[3],
            draw() {
              segment(tail, p, radius * 0.63, color(theme.tint, burst * 0.67));
              if (k === 0) spark(p, radius * 4.9, burst);
              else bead(p, radius, color(theme.pearl, burst));
            },
          });
        }
      }
    }
    for (const { ch, x, advance, rise, keyword } of letters) {
      if (!ch.trim()) continue;
      // Leading glyphs unfold first. The trailing ones follow them down
      // the rim, sinking into the light instead of cutting on a timestamp.
      const behind = side > 0 ? 1 - x : x;
      const open = smooth(0.04 + 0.29 * behind, 0.65 + 0.28 * behind, enter);
      const close = smooth(0.02 + 0.29 * behind, 0.65 + 0.28 * behind, leave);
      const reveal = open * (1 - close) * facing;
      if (reveal < 0.001) continue;
      const glint = settings.lyricWave * exp(-((x - front) ** 2) * 62);
      const r = lerp(0.397, textRadius - 0.006 * glint, reveal);
      const p = pt(x, r);
      if (!visiblePoint(p, unit * 0.14)) continue;
      const a = pt(x - advance * 0.5, r),
        b = pt(x + advance * 0.5, r);
      const tangent = atan2(b[1] - a[1], b[0] - a[0]);
      const edge = min(p[0], W - p[0], p[1], H - p[1]) / unit;
      let alpha = reveal * smooth(0, 0.115, edge) * smooth(0.22, 0.74, p[3]);
      if (alpha < 0.001) continue;
      const em = advance * width;
      const px = min(
        unit * 0.105,
        hypot(b[0] - a[0], b[1] - a[1]) / em,
        ((p[2] * textRadius * extent) / width) * 1.18,
      );
      if (px < 1) continue;
      // Reserve projected space for the arriving phrase, including when
      // two turns line up in perspective. Never change the old trajectory.
      for (let i = 0; i < incoming; i++) {
        const other = occupied[i];
        const gap = (2 * hypot(other.p[0] - p[0], other.p[1] - p[1])) / (px + other.px);
        alpha *= 1 - smooth(1.65, 0.82, gap) * smooth(0.01, 0.42, other.alpha);
      }
      if (alpha < 0.001) continue;
      if (visible.length > 1) occupied.push({ p, px, alpha });
      const intensity = settings.highlight * 0.01;
      const keywordColor = keyword ? keywordRgb(keyword) : '';
      const fold = 4 * reveal * (1 - reveal);
      if (fold > 0.02 && intensity > 0) {
        const tip = rail(x);
        const trace = orbit(Q(x) - 3.6 * fold, 0.397, -0.015);
        const shine = fold * intensity * alpha;
        if (trace[3] > 0.2)
          layers.push({
            depth: tip[3] - 0.04,
            draw() {
              streak(trace, tip, h * 2.2, tint, shine);
              glow(tip, px * 0.56, tint, shine * 0.66);
              spark(tip, px * 0.18, shine, tangent);
            },
          });
      }
      layers.push({
        depth: p[3] - 0.073,
        draw() {
          c.save();
          c.globalAlpha *= alpha;
          glow(p, px * 1.65, theme.lyricShadow, settings.contrast * 0.009);
          c.translate(p[0], p[1]);
          c.rotate(tangent);
          const scale = (0.52 + 0.48 * alpha) * (1 + 0.058 * glint);
          c.scale(scale, scale);
          c.font = '400 ' + px + 'px ' + family;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          const lit = settings.lyricWave ? rise : 1;
          c.shadowBlur = dpr * px * (0.12 + 0.28 * glint) * intensity;
          c.shadowColor = keywordColor ? color(keywordColor, 0.94) : color(tint, 0.94);
          if (settings.transparentBackground) {
            // Folia: in transparent mode the lyric overlays any host background. A dark contour
            // plus a soft shadow keeps the light glyphs readable on daylight wallpapers.
            c.save();
            c.lineJoin = 'round';
            c.lineWidth = max(1.5, px * 0.13);
            c.strokeStyle = 'rgba(2,7,21,0.9)';
            c.shadowBlur = dpr * px * 0.28;
            c.shadowColor = 'rgba(2,7,21,0.92)';
            c.strokeText(ch, 0, 0);
            c.restore();
          }
          c.fillStyle = keywordColor
            ? gradient(0, -px * 0.55, 0, px * 0.58, [
                [0, color(mixRgb(keywordColor, [255, 255, 255], 0.42), 1)],
                [0.48 + 0.28 * lit, color(keywordColor, 1)],
                [1, color(mixRgb(keywordColor, [6, 10, 28], 0.36), 1)],
              ])
            : gradient(0, -px * 0.55, 0, px * 0.58, [
                [0, color(theme.lyricLight, 1)],
                [0.48 + 0.28 * lit, color(pearl, 1)],
                [1, color(tint, 1)],
              ]);
          c.globalAlpha *= 0.82 + 0.18 * lit;
          c.fillText(ch, 0, 0);
          if (glint > 0.02) {
            c.fillStyle = color(theme.glint, glint * intensity);
            c.fillText(ch, 0, 0);
          }
          c.restore();
        },
      });
    }
    return layers;
  }

  // The rail is defined in camera space after transforming its world anchors.
  // Sculpt its centre, tangent and depth before projecting any letters.
  function lyrics() {
    if (!caption) return;
    const stage = shimmer;
    if (!stage) return;
    const { glyphs, advances, width } = metrics();
    const time = secondsInFlight;
    const toGate = smooth(5.3, 9.8, time),
      toHarp = smooth(16.4, 21.1, time);
    const toSea = smooth(28, 33, time),
      home = smooth(43.2, 48.8, time);
    const gateWeight = toGate - toHarp,
      strings = toHarp - toSea,
      sea = toSea - home;
    const sway = sin(phase * 6 + linePhase);
    const travelAngle = 0.46 * sway + 0.18 * direction;
    const mix = (a: number[], b: number[], weight: number) => a.map((n, i) => lerp(n, b[i], weight));
    const view = cam.view;
    const q = travel - anchor;
    const stair = (f: number) => {
      const a = q * rad + turn + f * 0.31;
      const r = radius(q) + 0.68 * f;
      return view(r * cos(a), (q * pitch) / N + f * 0.18, helixZ - r * sin(a));
    };
    const hoop = (f: number) => {
      const angle = PI * 0.5 + travelAngle - f * 0.93;
      const [x, y, z] = gatePoint(2, angle, 1.19);
      return view(x, y, z);
    };
    const railZ = min(23.5, max(9.2, cam.z + 3.72 + 0.66 * cos(phase * 6)));
    const string = (side: number) => {
      const z = railZ + side * 0.62 * sin(phase * 7);
      const [x, y] = stringPoint(z, side);
      return view(x, y + 0.35, z);
    };
    const a = string(-1),
      b = string(1);
    const swell = (f: number) => {
      const z = cam.z + 6.02 + 1.42 * cos(phase * 6) + f * 2.2 * direction;
      const x = cam.x + (1.42 - cam.x) * 0.47 + 0.76 * sway + f * 3;
      return view(x, waveHeight(x, z) - 0.27, z);
    };
    // Use the rotating step, moving hoop, a span between strings and a
    // wave crest in sequence. Blend the anchors during scene changes.
    function knot(f: number) {
      const bridge = mix(a, b, 0.5 + f * 0.5);
      const v = mix(mix(stair(f), hoop(f), toGate), bridge, toHarp);
      return mix(mix(v, swell(f), toSea), stair(f), home);
    }
    const base = knot(0),
      l = knot(-0.6),
      r = knot(0.6);
    const dist = max(1.34, base[2]);
    const moving = (u - 0.5) * direction;
    const lean =
      0.54 *
      Math.tanh((r[1] - l[1]) / max(0.75, abs(r[0] - l[0])) + cam.roll * 0.58 + sway * 0.33 + moving * 0.6);
    const perspective = 1 - 0.42 * smooth(8, 15, width);
    const depthSlope =
      0.54 *
      perspective *
      Math.tanh((r[2] - l[2]) / max(0.83, abs(r[0] - l[0])) + sin(phase * 5 + linePhase) * 1.36 + moving * 0.9);
    const lift = 0.43 + 0.57 * smooth(1.34, 3.2, dist);
    // Ease toward a reading distance when the original anchor is passing
    // through the near plane. The projected letter size still varies with Z.
    const depth = dist * (1 - 0.26 * moving);
    const rear=rearReading;
    const readability=rear?1.17:1;
    const size =
      ((min(
        unit * 0.112 * readability,
        unit * 0.091 * readability * (cam.f / unit) ** 0.52 * (3.4 / dist) ** 0.21,
        (rear ? rear.width * 0.72 : W * 0.63) / width,
        (unit * 1.15 * readability) / width,
      ) *
        depth) /
        cam.f) *
      (1 + 0.17 * moving);
    const span = width * size;
    const bend = gateWeight * -0.115 + sea * 0.041 * cos(phase * 7) + 0.04 * sway;
    const shape = (v: number) =>
      span * (v * lean + 4 * v * v * bend + 0.048 * strings * sin(v * 6.6 + phase * 6));
    const deep = (v: number) =>
      depth +
      span * (v * depthSlope + 0.21 * perspective * v * v * (0.58 + gateWeight) * cos(linePhase + phase * 3));
    // Keep the entire inscription in the frustum by limiting the translation
    // of the whole rail. Individual letters are never snapped to the viewport.
    let xmin = -Infinity,
      xmax = Infinity,
      ymin = -Infinity,
      ymax = Infinity;
    for (let i = -6; i <= 6; i++) {
      const v = i / 12,
        z = deep(v);
      xmin = max(xmin, (((rear?.left ?? W * 0.052) - cam.cx) * z) / cam.f - v * span);
      xmax = min(xmax, (((rear?.right ?? W * 0.948) - cam.cx) * z) / cam.f - v * span);
      ymin = max(ymin, (((rear?.top ?? H * 0.13) - cam.cy) * z) / cam.f - shape(v) + size * 1.24);
      ymax = min(ymax, (((rear?.bottom ?? H * 0.86) - cam.cy) * z) / cam.f - shape(v) - size * 0.2);
    }
    function limit(value: number, lo: number, hi: number) {
      const half = max(0.001, (hi - lo) / 2),
        mid = (hi + lo) / 2;
      return mid + half * Math.tanh((value - mid) / half);
    }
    const travelX = ((0.13 * sway + 0.29 * moving) * depth * unit) / cam.f;
    const x = limit(base[0] * lift * 0.72 + travelX, xmin, xmax);
    const y = limit(
      base[1] * lift * 0.74 + depth * (0.038 + 0.084 * cos(phase * 6 + linePhase) + moving * 0.123),
      ymin,
      ymax,
    );
    function rail(v: number, up = 0, dz = 0) {
      return cam.projectView([x + v * span, y + shape(v) + size * up, deep(v) + size * dz]);
    }
    c.save();
    c.globalAlpha = stage * smooth(0.5, 0, stairWeight);
    const run = 1 - (1 - ramp(0, 0.29, u)) ** 3;
    const left = -0.5 - (0.058 * unit * depth) / (cam.f * span),
      right = -left;
    const tip = lerp(left, right, run);
    const sweep = (f: number) => rail(lerp(left, tip, f));
    const start = sweep(0),
      end = sweep(1);
    // Filigree joins the actual scene geometry at the ends of the inscription.
    function tie(from: number[], to: number[], strength: number) {
      if (strength < 0.01 || to[2] < 0.65) return;
      const p = cam.projectView(to);
      if (!visiblePoint(p, unit * 0.55)) return;
      c.save();
      c.globalAlpha *= strength * smooth(0.65, 1.6, to[2]);
      c.beginPath();
      c.moveTo(from[0], from[1]);
      c.quadraticCurveTo(lerp(from[0], p[0], 0.53), max(p[1], from[1]) + unit * 0.045, p[0], p[1]);
      c.lineWidth = h * 0.98;
      c.strokeStyle = color(gold, 0.6);
      c.stroke();
      spark(p, h * 7, 0.93);
      c.restore();
    }
    tie(start, stair(0), 1 - toGate + home);
    tie(start, hoop(-1), gateWeight);
    tie(end, hoop(1), gateWeight * run);
    tie(start, a, strings);
    tie(end, b, strings * run);
    // A narrow travelling shadow follows the curve and leaves the rest of the scene visible.
    for (let i = 0; i < glyphs.length + 2; i++) {
      const p = rail((i + 0.5) / (glyphs.length + 2) - 0.5, -0.78);
      glow(p, size * p[2] * 2.7, '0,4,27', 0.82 * ink);
    }
    path3d(
      sweep,
      64,
      h * 1.57,
      grad(start, end, [
        [0, color(gold, 0.37)],
        [0.4, color(pale, 1)],
        [1, color(gold, 0.66)],
      ]),
    );
    path3d(
      (f) => rail(lerp(left, tip, f), 0.112 + 0.05 * sin(f * 7 + phase * 4)),
      64,
      h * 0.68,
      color(gold, 0.6),
    );
    spark(start, h * 8, 0.96);
    spark(end, h * (9 + 11 * (1 - run)), 1);
    glow(end, h * 55, gold, 0.54 * (1 - run));
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '400 100px ' + font;
    let pen = -0.5;
    const letters = glyphs.map((ch, i) => {
      const v = pen + advances[i] / (2 * width);
      pen += advances[i] / width;
      const { rise, away } = illumination(phrase, i, glyphs.length);
      const up = -0.763 + (1 - ink) * ((1 - rise + away) * sea * 0.93 - (1 - rise) * strings * 0.9);
      const p = rail(v, up);
      return { glyphIndex: i, p, ch, v, up, fade: rise * (1 - away) };
    });
    // Project the tangent and the vertical axis separately, back to front.
    for (const { glyphIndex, p, ch, v, up, fade } of letters.sort((a, b) => b.p[3] - a.p[3])) {
      if (p[3] < 0.12) continue;
      const t = rail(v + 0.01 / width, up);
      const s = (p[2] * size) / 100;
      const angle = atan2(t[1] - p[1], t[0] - p[0]);
      const scaleX = max(0.68 * s, min(1.22 * s, hypot(t[0] - p[0], t[1] - p[1])));
      const vertical = angle * 0.73 + cam.roll * 0.12;
      const vx = -s * sin(vertical),
        vy = s * cos(vertical);
      c.save();
      c.transform(scaleX * cos(angle), scaleX * sin(angle), vx, vy, p[0], p[1]);
      paintLetter(
        ch,
        glyphIndex,
        glyphs.length,
        strings > 0.5 ? 'harp' : sea > 0.5 ? 'water' : 'eclipse',
        s,
        phrase,
        ink,
      );
      c.restore();
      if (strings > 0.01) {
        const pin = rail(v);
        segment(
          [pin[0], pin[1] - unit * 0.44],
          pin,
          h * 0.85,
          gradient(pin[0], pin[1] - unit * 0.44, pin[0], pin[1], [
            [0, color(blue, 0)],
            [0.55, color(gold, 0.4 * strings * fade)],
            [0.74, color(gold, 0)],
            [1, color(gold, 0.2 * strings * fade)],
          ]),
        );
        bead(pin, h * 2.12, color(pale, 0.9 * strings * fade));
      }
      if (sea > 0.01) {
        const reflection = rail(v, 0.64 + sin(phase * 9 + v * 11) * 0.083);
        c.save();
        c.globalAlpha *= sea * (0.14 + 0.36 * (1 - fade)) * smooth(0, 0.1, fade);
        c.transform(
          scaleX * cos(angle),
          scaleX * sin(angle),
          -vx * 0.53,
          -vy * 0.53,
          reflection[0],
          reflection[1],
        );
        c.fillStyle = color(gold, 1);
        c.fillText(ch, 0, 0);
        c.restore();
      }
    }
    for (let j = 0; j < dust.length; j++) {
      const [v, b, r, l, k] = dust[j];
      const age = ramp(0.045 + 0.22 * v + 0.09 * b, 0.59 + 0.31 * v + 0.1 * b, u);
      const intensity = sin(age * PI) ** 2 * (0.27 + 0.46 * l);
      if (intensity < 0.01) continue;
      const p = rail(v - 0.5 + age * (k - 0.5) * 0.1, -age * (r * 1.93 + 0.33), -0.62 * age);
      if (j % 14 === 1) spark(p, h * 4, intensity);
      else bead(p, h * (0.38 + 0.96 * b), color(pale, intensity));
    }
    c.restore();
  }

  function ribbonLights() {
    // Gold light follows the same helical rail as the steps.
    for (let j = -1; j <= 1; j++) {
      const center = stairsOnly ? ((shaftY + 2) * N) / pitch : 0;
      const lead = center + wrap(cycle * settings.runnerSpeed * 0.01 + 0.11) * 54 - 27 + j * 54;
      const P = (q: number) => orbit(q, radius(q) + 0.115);
      let last = P(lead);
      const power = smooth(60, 18, abs(lead - center));
      for (let k = 1; k <= 42; k++) {
        const q = lead - k * 0.25,
          p = P(q);
        segment(p, last, h * (2.2 - k * 0.041), color(pale, power * (1 - k / 42) ** 2));
        if (k % 4 === 1) glow(p, 11 * h, gold, 0.37 * power * (1 - k / 42));
        last = p;
      }
      const a = P(lead);
      glow(a, 30 * h, gold, 0.53 * power);
      spark(a, 9 * h, power);
    }
  }
  function foreground() {
    // Out-of-focus brass meridian just in front of the lens.
    const k = 0.048 * cos(phase * 2);
    for (let i = 0; i < 2; i++) {
      c.save();
      const r = unit * (0.66 + i * 0.09);
      const x = i ? W + unit * (0.17 + k) : -unit * (0.21 - k);
      const y = i ? -unit * 0.55 : H + unit * 0.5;
      c.translate(x, y);
      c.rotate(phase * (i ? 1 : -1) * 0.2);
      for (let j = 0; j < 120; j++) {
        const a = (j * tau) / 120;
        const v = a + phase * (i ? 1 : -1) * 0.2;
        if (
          x + r * cos(v) < -unit * 0.22 ||
          x + r * cos(v) > W + unit * 0.22 ||
          y + r * sin(v) < -unit * 0.22 ||
          y + r * sin(v) > H + unit * 0.22
        )
          continue;
        c.save();
        c.rotate(a);
        stroke(r + 25 * h, 0, r + (j % 4 ? 56 : 97) * h, 0, 3 * h, color(pale, 0.34));
        if (j % 4 === 0) {
          point(r + 97 * h, 0, 4 * h, color(gold, 0.4));
          arc(r - 42 * h, 0, 23 * h, 2 * h, color(gold, 0.4));
          arc(r - 42 * h, 0, 18 * h, 1.7 * h, color(gold, 0.2));
        }
        c.restore();
      }
      arc(0, 0, r, 2 * h, color(gold, 0.29));
      arc(0, 0, r + 15 * h, 1.5 * h, color(gold, 0.27));
      c.restore();
    }
    for (let i = 0; i < 58; i++) {
      const [x, y, z, l, q] = stars[i];
      const a = wrap(y + 0.5 + phase / tau);
      const sx = W * (0.5 + x * 0.59) + 0.078 * unit * sin(phase + q),
        sy = (a * 1.22 - 0.11) * H;
      const r = h * (1.5 + 5 * l ** 3);
      const b = (0.18 + 0.33 * z) * (0.65 + 0.35 * sin(phase * 4 + q));
      point(sx, sy, r, color(gold, b));
      halo(sx, sy, 4 * r, gold, b * 0.2);
    }
  }
  // Render in world units. Each object rolls off at the near plane; no
  // behind-camera vertices are mirrored into the image during a fly-through.
  function visiblePoint(p: number[], margin = 0) {
    return p[3] > 0.12 && p[0] > -margin && p[1] > -margin && p[0] < W + margin && p[1] < H + margin;
  }
  function path3d(sample: (f: number) => number[], steps: number, width: number, paint: Paint) {
    c.beginPath();
    let inside = false;
    for (let i = 0; i <= steps; i++) {
      const p = sample(i / steps);
      if (p[3] < 0.16) {
        inside = false;
        continue;
      }
      if (inside) c.lineTo(p[0], p[1]);
      else c.moveTo(p[0], p[1]);
      inside = true;
    }
    c.lineWidth = width;
    c.strokeStyle = paint;
    c.stroke();
  }
  function flightDust() {
    for (let i = 0; i < (stars.length * settings.dust) / 100; i++) {
      const [dx, dy, z, b, q] = stars[i];
      const d = wrap(z * worldLength - (stairsOnly ? cam.y : cam.z), worldLength);
      if (d > 14) continue;
      const pos = stairsOnly
        ? cam.project(dx * 3 + 0.23 * cos(phase * 2 + q), cam.y + d, dy * 3 + 0.24 * sin(q + phase * 3))
        : cam.project(dx * 6 + 0.29 * cos(phase * 2 + q), dy * 4 + 0.42 * sin(q + phase * 3), cam.z + d);
      if (!visiblePoint(pos, 40)) continue;
      const a = smooth(0.35, 1.22, pos[3]) * smooth(14, 5, pos[3]) * (0.4 + 0.54 * b);
      const r = min(6 * h, pos[2] * (0.003 + 0.006 * b));
      if (i % 9 === 0) spark(pos, r * 3.9, a);
      else {
        bead(pos, r, color(i % 3 ? pale : blue, a));
        if (r > 1.4 * h) glow(pos, r * 6, gold, 0.2 * a);
      }
    }
  }
  function gatePoint(i: number, a: number, r: number) {
    const Z = 6 + (i - 2) * 0.76;
    const yaw = sin(phase * 3 + i * 1.72) * 0.48,
      tilt = cos(phase * 4 + i * 2) * 0.37;
    const x = r * cos(a),
      y = r * sin(a);
    return [
      1 + x * cos(yaw) + y * sin(tilt) * sin(yaw),
      0.57 + y * cos(tilt),
      Z - x * sin(yaw) + y * sin(tilt) * cos(yaw),
    ];
  }
  function gate() {
    const z = 6;
    const dist = z - cam.z;
    if (secondsInFlight < 5 || dist < -2.4) return;
    const P = cam.project;
    const center = P(1, 0.57, z);
    const fade = smooth(5, 9.4, secondsInFlight) * smooth(-2.3, -1.1, dist);
    c.save();
    c.globalAlpha = fade;
    if (center[3] > 1) glow(center, min(unit, center[2] * 2.2), '55,92,221', 0.33);
    // Five independent brass hoops. Their normals precess about different axes.
    for (let i = 4; i >= 0; i--) {
      const Z = z + (i - 2) * 0.76;
      const depth = Z - cam.z;
      if (depth < -0.24) continue;
      const size = [1.92, 1.56, 1.19, 1.43, 2.07][i];
      const spin = (i % 2 ? -1 : 1) * phase * (1 + (i % 3)) + i;
      const radial = (a: number, r: number) => {
        const [x, y, z] = gatePoint(i, a, r);
        return P(x, y, z);
      };
      const v = smooth(-0.23, 0.9, depth);
      const width = min(3.2 * h, (cam.f / max(1, depth)) * 0.0045);
      for (const dr of [-0.057, 0, 0.022, 0.098]) {
        path3d(
          (p) => radial(tau * p, size + dr),
          160,
          width * (dr === 0 ? 1.02 : 0.55),
          color(dr === 0.098 ? blue : gold, (dr === 0 ? 0.98 : 0.65) * v),
        );
      }
      const count = i === 2 ? 144 : 96;
      for (let j = 0; j < count; j++) {
        const a = spin + (j * tau) / count,
          major = j % 8 === 0;
        const r = size - (major ? 0.235 : 0.065 + 0.053 * (j % 2) + 0.024 * cos(a * 12));
        const start = radial(a, r),
          end = radial(a, size - 0.011);
        if (min(start[3], end[3]) < 0.2) continue;
        const luminous = v * (0.68 + 0.27 * sin(a * 3 + phase * 5));
        segment(start, end, width * (major ? 1.55 : 0.8), color(major ? pale : gold, luminous));
        if (major) {
          segment(radial(a - 0.021, size - 0.061), start, width * 0.65, color(gold, 0.73 * v));
          segment(radial(a + 0.021, size - 0.061), start, width * 0.65, color(gold, 0.73 * v));
          spark(start, 6 * width, luminous, a);
          const node = radial(a, size + 0.14);
          if (visiblePoint(node, unit * 0.2)) {
            if (i === 1 || i === 3) medallion(node, j / 8, 0.94 * v, a);
            else bead(node, width * 1.75, color(pale, v));
          }
        }
      }
      const comet = radial(-spin, size + 0.022);
      if (visiblePoint(comet, unit * 0.1)) {
        glow(comet, width * 38, gold, 0.45 * v);
        spark(comet, 13 * width, v);
        path3d((p) => radial(-spin - p * 0.27, size + 0.022), 18, width * 1.6, color(pale, 0.84 * v));
      }
    }
    c.restore();
  }

  // Hanging strings flank a winding corridor. A cut crystal hangs from
  // each one, with the near and far facets drawn in depth order.
  function crystal(x: number, y: number, z: number, r: number, angle: number, b: number) {
    const p = cam.project,
      center = p(x, y, z);
    if (!visiblePoint(center, r * center[2] * 3)) return;
    const upper = p(x, y - r * 1.91, z),
      lower = p(x, y + r * 2.27, z);
    const points = Array.from({ length: 6 }, (_, k) => {
      const a = angle + (k * tau) / 6;
      return p(x + cos(a) * r, y + 0.14 * r * cos(a), z + sin(a) * r);
    });
    const w = min(1.75 * h, center[2] * 0.004);
    for (let j = 0; j < 6; j++) {
      const a = points[j],
        v = points[(j + 1) % 6];
      const lit = 0.5 + 0.5 * cos(angle + (j * tau) / 6 + phase * 2);
      if ((a[3] + v[3]) / 2 > center[3]) continue;
      poly(
        [upper, a, v],
        grad(upper, v, [
          [0, color(pale, b * 0.82)],
          [1, color(inkBlue, b * (0.1 + 0.77 * lit))],
        ]),
      );
      poly(
        [lower, a, v],
        grad(lower, v, [
          [0, color(blue, b * 0.92)],
          [1, color(pale, 0.65 * b * lit)],
        ]),
      );
      segment(a, upper, w, color(pale, b * 0.86));
      segment(lower, a, w, color(pale, b * 0.76));
      segment(a, v, w * 0.72, color(pale, b * 0.5));
    }
    spark(lower, w * 5, b);
    glow(center, r * center[2] * 3, blue, 0.24 * b);
  }
  const corridor = (z: number) => 0.4 + 1.31 * sin((z - 15.0) * 0.365);
  const stringPoint = (z: number, side: number, outer = 0) => {
    const wave = z * 0.82 + phase * 3 + side * 1.8;
    const x = corridor(z) + side * (1.37 + 0.28 * sin(wave) + outer);
    const y = 0.2 + 0.58 * sin(wave * 0.92 + 0.08 * phase * 3) + 0.28 * sin(z * 2.14 + phase * 4);
    return [x, y];
  };
  function harp() {
    const P = cam.project;
    const b = smooth(2, 9.5, cam.z) * smooth(23.5, 19, cam.z);
    if (!b) return;
    c.save();
    c.globalAlpha = b;
    for (const side of [-1, 1]) {
      for (let lane = 0; lane < 4; lane++) {
        path3d(
          (t) => {
            const z = 9 + t * 15;
            const [x, y] = stringPoint(z, side, lane * 0.09);
            return P(x, y + 0.35 + lane * 0.052, z);
          },
          155,
          h * (lane ? 0.67 : 1.24),
          color(lane ? blue : gold, 0.57),
        );
      }
      for (let i = 68; i >= 0; i--) {
        const z = 9 + i * 0.214 + side * 0.079;
        if (z - cam.z < 0.23) continue;
        const [x, y] = stringPoint(z, side);
        const pos = P(x, y, z);
        if (pos[3] < 0.27) continue;
        const a = smooth(0.27, 1.26, pos[3]) * smooth(15, 4, pos[3]);
        const w = min(pos[2] * 0.0042, 2.3 * h);
        const up = P(x, -4, z),
          end = P(x, y + 0.35, z);
        const k = i % 4 === 0;
        const pulse = pow(0.5 + 0.5 * cos(z * 1.9 - phase * 15 + side), 14);
        segment(
          up,
          end,
          w * (k ? 1.2 : 0.54),
          grad(up, end, [
            [0, color(blue, 0.02)],
            [0.43, color(inkBlue, a * 0.6)],
            [1, color(gold, a * (k ? 1 : 0.68))],
          ]),
        );
        if (k) {
          crystal(x, y, z, 0.081 + 0.028 * sin(z * 2), phase * 3 + i, a);
          const knot = P(x, y - 0.25, z);
          bead(knot, w * 1.6, color(pale, a));
          glow(pos, 48 * w, gold, a * (0.24 + 0.55 * pulse));
          const low = P(x, 2.9, z);
          segment(
            end,
            low,
            w * 0.59,
            grad(end, low, [
              [0, color(gold, a * 0.6)],
              [1, color(blue, 0)],
            ]),
          );
        } else {
          spark(pos, w * (2.8 + pulse * 6), a);
          bead(end, w * 1.45, color(gold, a));
        }
        if (pulse > 0.035) streak(P(x, y - 1.5, z), pos, 1.48 * w, pale, pulse * a);
      }
    }
    // Thread of star notes at the foot of the strings.
    for (let i = 0; i < 13; i++) {
      path3d(
        (t) => {
          const z = 9 + t * 16,
            curve = sin(phase * 4 + z * 0.8 + i * 0.072);
          return P(
            corridor(z) + curve * 0.68 + (i - 6) * 0.088,
            1.13 + 0.14 * curve + 0.18 * cos(i * 0.22 + z + phase * 2),
            z,
          );
        },
        121,
        h * (i % 4 ? 0.58 : 1.14),
        color(i % 4 ? blue : gold, i % 4 ? 0.39 : 0.79),
      );
    }
    c.restore();
  }

  // A procedural, side-lit world with a penumbra and a fine atmospheric rim.
  let planet: HTMLCanvasElement | undefined;
  function makePlanet() {
    const ctx = canvas(600, 600),
      pixels = ctx.createImageData(600, 600);
    for (let j = 0; j < 600; j++)
      for (let i = 0; i < 600; i++) {
        const x = (i - 300) / 298,
          y = (j - 300) / 298,
          r = x * x + y * y;
        if (r > 1) continue;
        const z = Math.sqrt(1 - r);
        const incidence = clamp(0.88 * x - 0.45 * y + 0.085 * z);
        const bands = y + 0.25 * x + 0.019 * sin(x * 9 + 3 * y) + 0.006 * cos(31 * x - 4 * y);
        const texture =
          0.88 +
          0.068 * sin(bands * 71) +
          0.039 * cos(bands * 161) +
          0.11 * sin(bands * 27 + 0.31 * cos(x * 20)) +
          0.1 * (rnd() - 0.5);
        const edge = pow(1 - z, 3),
          v = pow(incidence, 0.48) * texture;
        const k = 4 * (i + 600 * j);
        pixels.data[k] = 6 + 284 * v + 202 * edge;
        pixels.data[k + 1] = 13 + 211 * v + 182 * edge;
        pixels.data[k + 2] = 41 + 88 * v + 117 * edge + 18 * sin(y * 6) * z;
        pixels.data[k + 3] = 255 * clamp((1 - r) * 149);
      }
    ctx.putImageData(pixels, 0, 0);
    return ctx.canvas;
  }
  function waveHeight(x: number, z: number) {
    return (
      1.18 +
      0.105 * sin(x * 2.15 + z * 1.33 + phase * 5) +
      0.057 * cos(x * 3.1 - z * 1.82 + phase * 4) +
      0.036 * sin(z * 2 + phase * 5)
    );
  }
  function tide() {
    const visible = smooth(15.6, 22.6, cam.z) * smooth(39.9, 33.8, cam.z);
    if (!visible) return;
    c.save();
    c.globalAlpha = visible;
    const P = cam.project;
    const x = 1.42,
      y = -1.12,
      z = 38.5;
    const center = P(x, y, z),
      r = 1.51 * center[2];
    if (center[3] > 1.45) {
      c.save();
      c.globalAlpha *= smooth(1.45, 2.94, center[3]);
      const rim = (a: number, radius: number) => {
        const X = radius * cos(a),
          Y = radius * 0.213 * sin(a),
          angle = -0.265 + 0.09 * sin(phase * 3);
        return P(
          x + X * cos(angle) - Y * sin(angle),
          y + X * sin(angle) + Y * cos(angle),
          z + 0.977 * radius * sin(a),
        );
      };
      glow(center, r * 3.8, '73,110,238', 0.45);
      glow([center[0] + r * 0.72, center[1] - r * 0.55], r * 2.1, gold, 0.36);
      for (let j = 0; j < 2; j++) {
        if (j === 1) {
          planet ??= makePlanet();
          c.save();
          c.translate(center[0], center[1]);
          c.rotate(cam.roll);
          c.drawImage(planet, -r, -r, 2 * r, 2 * r);
          arc(0, 0, r + 0.87 * h, 1.22 * h, color(pale, 0.85), -1.94, 2.73);
          arc(0, 0, r * 1.08, h * 0.84, color(gold, 0.47), phase * 2, 4.8, [2 * h, 5 * h]);
          c.restore();
        }
        for (let lane = 0; lane < 20; lane++) {
          const ringR = 1.91 + 0.055 * lane + (lane > 14 ? 0.29 : 0);
          path3d(
            (f) => rim((j + f) * PI, ringR),
            94,
            h * (lane % 5 === 0 ? 1.41 : 0.67),
            color(lane % 4 ? gold : pale, lane % 5 ? 0.21 : 0.83),
          );
        }
        for (let k = 0; k < 156; k++) {
          const a = wrap(k * 0.618 + phase / tau) * tau;
          if (sin(a) < 0 !== (j === 1)) continue;
          const p = rim(a, 2.05 + stars[k][2] * 1.3);
          if (visiblePoint(p)) bead(p, min(h * 2, p[2] * 0.009), color(pale, 0.74));
        }
        const moonlet = rim(phase * 3, 3.66);
        if (sin(phase * 3) < 0 === (j === 1)) {
          glow(moonlet, r * 0.24, gold, 0.4);
          const R = r * 0.074;
          bead(
            moonlet,
            R,
            gradient(moonlet[0] - R, moonlet[1] + R, moonlet[0] + R, moonlet[1] - R, [
              [0, '#0b183c'],
              [0.47, '#564b4d'],
              [0.87, '#ffe7ae'],
            ]),
          );
        }
      }
      c.restore();
    }
    const horizon = P(cam.x, 1.05, cam.z + 24);
    halo(center[0], horizon[1], unit * 0.63, '49,96,213', 0.39);
    // World-space swells. The highlights are confined to the reflection
    // under the planet, with parallax from the camera's lateral movement.
    for (let row = 100; row >= 1; row--) {
      const Z = cam.z + 1 + row * row * 0.00232;
      const distance = Z - cam.z;
      const half = ((distance * W) / cam.f) * 0.87;
      const b = smooth(0.98, 2.24, distance) * smooth(25, 9, distance);
      const vertex = (X: number) => P(X, waveHeight(X, Z), Z);
      path3d(
        (f) => vertex(cam.x + (2 * f - 1) * half),
        94,
        h * (row % 5 ? 0.69 : 1.25),
        color(row % 5 ? inkBlue : '127,194,250', b * (row % 5 ? 0.31 : 0.58)),
      );
      const reflect = cam.x + ((x - cam.x) * distance) / max(2, z - cam.z);
      for (let j = 0; j < 10; j++) {
        const [a, v, w, q] = stars[row * 10 + j];
        const X = reflect + a * distance * 0.21;
        const p = vertex(X);
        if (!visiblePoint(p)) continue;
        const l = b * pow(0.5 + 0.5 * cos(phase * 16 + v * 21 + Z * 5), 2) * smooth(1, 0.02, abs(a));
        if (l < 0.05) continue;
        const end = vertex(X + 0.024 + w * 0.114);
        segment(p, end, h * (0.76 + q), color(pale, l));
        if (j === 1) spark(p, 6 * h, l);
      }
    }
    c.restore();
  }

  // Two distant curtains wrap around the shaft. All the strands in a
  // curtain share one sampled curve and peel away in depth at its folds.
  function polarLights() {
    const strength = settings.aurora * 0.01 * (0.88 + 0.22 * beat);
    if (!strength) return;
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (let side = 0; side < 2; side++) {
      const phase = time * 0.114 + side * PI + 0.32 * sin(time * 0.14);
      const knots = Array.from({ length: 72 }, (_, i) => {
        const u = i / 71,
          angle = phase + 3.8 * u;
        const f =
          sin(13 * u + phase * 2.1) * 0.56 + 0.32 * cos(22 * u - time * 0.4) + 0.11 * cos(34 * u + time * 0.6);
        const r = 2.7 + f * 0.84;
        const y = shaftY + 5.4 + 1.1 * sin(8 * u + time * 0.37);
        const a = cam.project(r * cos(angle), y, -r * sin(angle));
        const b = cam.project(
          (r + 0.87) * cos(angle + 0.12),
          y - 1.35 - 0.45 * f,
          -(r + 0.87) * sin(angle + 0.12),
        );
        if (a[3] < 0.16 || b[3] < 0.16) return null;
        return [a[0], a[1], (b[0] - a[0]) * sin(PI * u), (b[1] - a[1]) * sin(PI * u)];
      });
      for (let i = 0; i < 18; i++) {
        const t = i / 17,
          f = t * t;
        c.beginPath();
        let connected = false;
        for (const knot of knots) {
          if (!knot) {
            connected = false;
            continue;
          }
          const [x, y, dx, dy] = knot;
          if (connected) c.lineTo(x + dx * f, y + dy * f);
          else c.moveTo(x + dx * f, y + dy * f);
          connected = true;
        }
        c.lineWidth = max(0.6, h * (i === 0 ? 1.25 : 4 + 37 * t));
        c.strokeStyle = color(
          i < 4 ? (side ? theme.tint : theme.star) : side ? theme.blue : theme.gold,
          strength * (i === 0 ? 0.31 : 0.066 * (1 - t)),
        );
        c.stroke();
      }
    }
    c.restore();
  }
  function deepSky() {
    const strength = settings.showAstrolabe * settings.astrolabe * 0.01;
    const origin = cam.project(0, shaftY + 8.9, 0);
    if (strength && visiblePoint(origin)) {
      const r = origin[2] * 0.35;
      const twist = -time * 0.086 + cam.roll;
      c.save();
      c.translate(origin[0], origin[1]);
      c.rotate(twist);
      c.globalAlpha *= clamp(strength);
      const light = (0.69 + 0.21 * sin(time * 1.67) + beat * 0.3 + tideLight * 0.35) * strength;
      halo(0, 0, r * 2.4, theme.blue, 0.4 * light);
      halo(0, 0, r * 0.96, gold, 0.38 * light);
      arc(0, 0, r * 1.06, h * 0.9, color(theme.star, 0.58), 0, tau, [h, 3 * h]);
      arc(0, 0, r * 0.89, h * 0.72, color(pale, 0.54));
      // An eight-point compass whose vanes open with the low end.
      for (let i = 0; i < 8; i++) {
        const k = i % 2 ? 0.46 : 0.84;
        const radius = r * k * (1 + 0.15 * beat + 0.11 * tideLight);
        const p = [0, -radius];
        poly([[0, 0], [-r * 0.096, -r * 0.13], p], color(theme.pearl, light * 0.94));
        poly([[0, 0], [r * 0.096, -r * 0.13], p], color(gold, light * 0.49));
        point(0, -r * 0.89, r * 0.038, color(theme.pearl, 0.88));
        c.rotate(PI / 4);
      }
      diamond(0, 0, 0.49 * r, light);
      c.restore();
    }
    if (tideLight > 0) {
      const y = shaftY + lerp(5.75, 1.02, tideAge);
      for (const j of [0, 1]) {
        const radius = 0.1 + tideAge * (j ? 0.63 : 0.72);
        const sample = (f: number) => {
          const a = tau * f + time * 0.48;
          const r = radius * (1 + 0.025 * sin(a * 8 + time));
          return cam.project(r * cos(a), y + 0.076 * sin(a * 4), -r * sin(a));
        };
        path3d(sample, 90, h * (j ? 0.86 : 1.8), color(j ? theme.tint : pale, tideLight * 0.73));
        if (!j) for (let k = 0; k < 16; k++) spark(sample(k / 16), h * (k % 4 ? 3.4 : 8.5), tideLight);
      }
    }
  }
  function drawStairs() {
    const time = secondsInFlight;
    const weight = stairsOnly ? 1 : smooth(9.45, 7.34, time) * (time < 24 ? 1 : 0) + smooth(44.16, 47.8, time);
    if (weight < 0.001) return;
    c.save();
    c.globalAlpha = weight;
    singing.length = 0;
    const occupied: GlyphSpace[] = [];
    const layers = (settings.showLyrics ? visible.slice().reverse() : []).flatMap((cue) => {
      select(cue);
      const text = inscription(occupied) ?? [];
      return rearReading ? text.map(layer => ({depth: layer.depth, draw: () => drawRearLyrics(layer.draw)})) : text;
    });
    if (!settings.transparentBackground) {
      // Stream the visible turns by absolute step number. Distant steps fade
      // before entering or leaving this window, even on very long tracks.
      const first = stairsOnly ? axisStart : -210 - floor(travel);
      const last = stairsOnly ? first + 432 : 273 - floor(travel);
      for (let i = first; i < last; i++) {
        const item = tread(i);
        if (item.alpha > 0.002) layers.push({ depth: item.mid[3], draw: () => drawTread(item) });
      }
      if (settings.mainMoon && focus[3] > 0.55)
        layers.push({
          depth: focus[3],
          draw: () => {
            c.save();
            c.globalAlpha *= smooth(0.55, 1.55, focus[3]);
            constellationMoon();
            c.restore();
          },
        });
    }
    layers.sort((a, b) => b.depth - a.depth);
    for (const layer of layers) layer.draw();
    if (!settings.transparentBackground && settings.runners && focus[3] > 1.3) {
      c.save();
      c.globalAlpha *= min(1, settings.runners / 100) * smooth(1.3, 2.9, focus[3]);
      ribbonLights();
      c.restore();
    }
    if (!settings.transparentBackground) fallingLights();
    c.restore();
  }
  function frame(t: number, now: number) {
    camera(t, now);
    if (stairsOnly) {
      axisStart = floor((shaftY * N) / pitch) - 68;
      for (let i = 0; i < axes.length; i += 3) {
        const q = axisStart + i / 3;
        const angle = q * rad + turn;
        axes[i] = cos(angle);
        axes[i + 1] = stepY(q);
        axes[i + 2] = sin(angle);
      }
    }
    c = surface;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (settings.transparentBackground) {
      // Folia: drop the opaque sky, moons, stairs, aurora and star field; keep only the
      // lyric light layer composited below so the host's own background shows through.
      c.clearRect(0, 0, W, H);
    } else {
      c.drawImage(sky.canvas, 0, 0, W, H);
      if (fade) {
        c.globalAlpha = 1 - mix;
        c.drawImage(fade.sky, 0, 0, W, H);
        c.globalAlpha = 1;
      }
      halo(cam.cx, cam.cy, unit * 0.75, theme.shaft, 0.38);
      if (settings.sky < 100) {
        c.fillStyle = color('0,0,0', 1 - settings.sky * 0.01);
        c.fillRect(0, 0, W, H);
      }
      if (settings.sky > 100) halo(cam.cx, cam.cy, unit * 1.1, theme.nebula, (settings.sky - 100) * 0.015);
      if (stairsOnly && settings.ocean) polarLights();
      starField();
      if (settings.decor) softLayer(foreground, unit * 0.0047, 0.63);
    }
    c = light;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    c.lineCap = 'round';
    if (stairsOnly) {
      if (settings.ocean && !settings.transparentBackground) deepSky();
      drawStairs();
      if (!settings.transparentBackground) flightDust();
    } else {
      // 暂时停用，切回 createFlight 可恢复整段巡游。
      if (!settings.transparentBackground) {
        if (cam.z > 34) drawStairs();
        tide();
        harp();
        gate();
        if (secondsInFlight < 11) drawStairs();
        flightDust();
      }
      if (stairWeight < 0.5)
        for (const cue of visible) {
          select(cue);
          drawRearLyrics(lyrics);
        }
    }
    c = surface;
    if (settings.bloom) composite(light.canvas, unit * 0.018, 0.0037 * settings.bloom);
    if (settings.bloom) composite(light.canvas, unit * 0.0031, 0.0039 * settings.bloom);
    c.drawImage(light.canvas, 0, 0, W, H);
  }

  let active = false,
    lastFrame = -Infinity,
    lastPosition = -Infinity,
    clock = 0,
    stamp = 0;
  let previousTitle = '',
    source: readonly LyricLine[] | undefined,
    firstLine = -1,
    score: Phrase[] = [];
  let visible: Phrase[] = [],
    phrase: Phrase,
    ink = 1,
    shimmer = 1;
  const mounts = new Map<string, Mount>();
  function select(cue: Phrase) {
    phrase = cue;
    caption = cue.text;
    const duration = cue.end - cue.start;
    const elapsed = clock - cue.start;
    const { pre, tail } = transitionWindow(cue, settings.entrance, settings.exit);
    // Light travels in before the vocal and lingers after it. Solid type is
    // legible for the sung phrase, even on closely spaced lines.
    ink = smooth(-pre * 0.53, 0, elapsed) * smooth(-pre * 0.27, -pre * 0.78, clock - cue.end);
    shimmer = smooth(-pre, -pre * 0.3, elapsed) * smooth(tail, -pre * 0.1, clock - cue.end);
    u = clamp((elapsed + pre) / (duration + pre + tail));
    if (!cue.lights.length) {
      ink = shimmer = 1;
      u = 0.58;
    }
    const lineSeed = trackSeed + round(cue.start);
    linePhase = tau * noise(lineSeed);
    direction = noise(lineSeed + 3853) < 0.5 ? -1 : 1;
    // Instrumental titles have no closing timestamp. Anchor them once at
    // the opening and use the same continuous descent for the whole track.
    lineSpan = Number.isFinite(duration) ? duration / 1000 : 0;
    lineMid = cue.start / 1000 + lineSpan * 0.5;
    anchor = round(motionAt(lineMid).travel);
  }
  function update(
    position: number,
    playing: boolean,
    lines: readonly LyricLine[] | undefined,
    first: number,
    title: string,
    cover: CoverColors | null = null,
    pulse?: number,
    interpolateHostTime = false,
  ) {
    if (!active || !root.clientWidth || !root.clientHeight) return;
    const now = performance.now();
    const nextHostDpr = host?.maxDpr() ?? Infinity;
    const resized = W !== root.clientWidth || H !== root.clientHeight || settings.quality !== renderQuality || hostDpr !== nextHostDpr;
    hostDpr = nextHostDpr;
    const nextReading = host?.rearContent?.(root.clientWidth, root.clientHeight);
    const readingChanged = nextReading !== rearReading;
    if (readingChanged) {
      rearReading = nextReading;
      mounts.clear();
    }
    if (draft) {
      const signature = JSON.stringify(draft);
      if (signature !== lastDraft) {
        lastDraft = signature;
        dirty = true;
      }
    }
    if (dirty) {
      font = fonts[settings.font];
      measurements.clear();
      mounts.clear();
      samplesByGlyph.clear();
    }
    const colors = settings.followCover ? cover : null;
    const coverChanged = colors !== lastCover;
    if (dirty || coverChanged) {
      lastCover = colors;
      const key = colors
        ? [colors.dominant, ...colors.palette].join('|')
        : settings.palette + ':' + settings.lyricColor;
      if (paletteKey !== key) {
        const next = moonfallPalette(settings, colors);
        // Crossfade cached textures once per switch. Rebuilding the grain
        // on every animation frame would stall the camera on large displays.
        if (paletteKey && playing && !resized) {
          if (fade) {
            sky.globalAlpha = 1 - mix;
            sky.drawImage(fade.sky, 0, 0, W, H);
            sky.globalAlpha = 1;
          }
          fade = { start: now, blend: blendMoonfall(theme, next), sky: sky.canvas, moon };
          sky = canvas(8, 8);
        } else fade = undefined;
        paletteKey = key;
        const tintMoon = next.moon !== targetTheme.moon;
        targetTheme = next;
        if (tintMoon) moon = makeMoon();
        if (!resized) makeSky();
      }
    }
    const songChanged = lines !== source || firstLine !== first || previousTitle !== title;
    const changed = dirty || songChanged || readingChanged;
    // Called once per display frame. An extra 22 ms timer would discard
    // every second frame on a 60 Hz screen, including during camera drags.
    if (
      !playing &&
      !fade &&
      !resized &&
      !changed &&
      !coverChanged &&
      !controls.needsFrame() &&
      lastPosition === position
    )
      return;
    mix = fade && playing ? smooth(0, 760, now - fade.start) : 1;
    if (mix >= 1) fade = undefined;
    theme = fade ? fade.blend(mix) : targetTheme;
    ({ gold, pale, blue, inkBlue, amber } = theme);
    dirty = false;
    if (songChanged) {
      source = lines;
      firstLine = first;
      score = moonfallScore(lines ?? [], first);
      previousTitle = title;
      trackSeed = sessionSeed;
      for (const ch of title) trackSeed = Math.imul(trackSeed ^ ch.codePointAt(0)!, 16777619);
      flight = cameraPath(trackSeed, settings);
      mounts.clear();
    }
    if (resized) resize();
    if (position !== lastPosition || !playing || changed) {
      stamp = now;
      lastPosition = position;
    }
    clock = position + (interpolateHostTime && playing ? min(120, now - stamp) : 0);
    if (songChanged || !settings.ocean || !settings.bass) beat = 0;
    if (settings.ocean && settings.bass && playing) {
      const amplitude = (settings.bass / 100) * smooth(0.08, 0.92, pulse ?? 0);
      beat = lerp(beat, amplitude, 1 - exp(-(now - lastFrame) / (amplitude > beat ? 95 : 320)));
    }
    visible = phrasesAt(score, clock, settings.entrance, settings.exit);
    tideAge = 1;
    tideLight = 0;
    if (settings.ocean && settings.showLyrics && settings.showEcho && settings.echo) {
      for (const cue of visible) {
        if (clock < cue.start) break;
        tideAge = clamp((clock - cue.start) / min(2350, cue.end - cue.start));
        tideLight = settings.echo * 0.01 * smooth(0, 0.18, tideAge) * smooth(1, 0.47, tideAge);
      }
    }
    if (title && (!score.length || score[0].start > 1500)) {
      const end = score[0]?.start ?? Infinity;
      if (clock < end + settings.exit) visible.unshift({ text: title, start: 0, end, lights: [] });
    }
    // Camera time always advances 1:1 with audio, including at line breaks.
    frame(clock / 1000, now);

    lastFrame = now;
    if (!root.classList.contains('is-painted')) root.classList.add('is-ready', 'is-content', 'is-painted');
  }
  return {
    root,
    update,
    needsFrame: controls.needsFrame,
    invalidateFonts: fontsChanged,
    activate() {
      active = true;
      lastFrame = -Infinity;
      lastPosition = -Infinity;
      root.classList.add('is-on');
    },
    deactivate() {
      active = false;
      controls.cancelDrag();
      root.classList.remove('is-on');
    },
    dispose() {
      active = false;
      controls.dispose();
      fade = undefined;
      root.remove();
      offFont();
      document.fonts.removeEventListener('loadingdone', fontsChanged);
      window.removeEventListener(moonfallEvent, reload);
      window.removeEventListener('storage', reload);
      mounts.clear();
      samplesByGlyph.clear();
      measurements.clear();
      for (const ctx of [surface, sky, light, blur, mist, stencil]) ctx.canvas.width = 1;
      paints.clear();
      halos.clear();
    },
  };
}
export type MoonfallStage = ReturnType<typeof createMoonfallStage>;
