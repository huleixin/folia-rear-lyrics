import { snowStation, cloudHarbor, clockCity, frostAt, paintFrost } from './neutralWorlds.mjs';
import { paintPanorama } from './panorama.mjs';
import { globes, journey } from './journey.mjs';

const panoramas = new Map([['snow-city',snowStation],['cloud-harbor',cloudHarbor],['clock-city',clockCity]]);

function starsFor(seed) {
  let value = 17;
  for (const c of seed ?? 'reunion') value = Math.imul(value ^ c.charCodeAt(0), 16777619);
  const random = () => ((value = Math.imul(value, 1664525) + 1013904223 >>> 0) / 4294967296);
  return Array.from({ length: 96 }, () => ({ x: random(), y: random(), size: 0.5 + random() ** 3 * 2,
    speed: 0.006 + random() * 0.014, phase: random() * 6.28 }));
}

// Rasterize the distant atmosphere and rings once, not on every lyric tick.
function planet(day) {
  const sky = document.createElement('canvas');
  sky.width = 1440;
  sky.height = 880;
  const p = sky.getContext('2d');
  p.scale(2, 2);
  p.save();
  p.translate(435, 195);
  p.rotate(-0.32);
  const light = day ? '#426ab3' : '#9edaff';
  const gold = day ? '#986236' : '#ffdf9f';
  function halo(x, y, r, color) {
    const gradient = p.createRadialGradient(x, y, 0, x, y, r);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, color + '00');
    p.fillStyle = gradient;
    p.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  p.globalAlpha = day ? 0.24 : 0.42;
  halo(0, 0, 220, light);
  function orbit(rx, ry, from, to, color, width, opacity) {
    p.beginPath();
    p.ellipse(0, 0, rx, ry, 0, from, to);
    p.lineWidth = width;
    p.strokeStyle = color;
    p.globalAlpha = opacity;
    p.stroke();
  }
  function rings(from) {
    for (const [radius, width, alpha] of [[141, 1, 0.54], [153, 9, 0.23], [165, 10, 0.5], [173, 2, 0.83], [181, 1, 0.52], [204, 0.85, 0.65]]) {
      orbit(radius, radius * 0.17, from, from + Math.PI, radius > 170 ? gold : light, width, alpha);
    }
  }
  orbit(350, 117, 1.5, 5.5, gold, 0.8, 0.4);
  p.setLineDash([2, 6]);
  orbit(310, 99, 1.6, 5.8, light, 1, 0.65);
  p.setLineDash([]);
  rings(Math.PI);
  function sphere(x, y, r) {
    p.save();
    p.translate(x, y);
    p.beginPath();
    p.arc(0, 0, r, 0, Math.PI * 2);
    p.clip();
    const surface = p.createRadialGradient(r * 0.38, r * 0.46, 0, r * 0.38, r * 0.46, r * 1.6);
    const stops = day ? ['#9bafd0', '#7893b6', '#769dd1', '#aacdea', '#fff1d9']
      : ['#101b37', '#192c51', '#375b98', '#75bce2', '#f8f1cc'];
    [0, 0.57, 0.83, 0.96, 1].forEach((at, i) => surface.addColorStop(at, stops[i]));
    p.fillStyle = surface;
    p.globalAlpha = 1;
    p.fill();
    for (let i = 0; i < 54; i++) {
      const y = r * (i / 27 - 1);
      p.beginPath();
      p.moveTo(-r, y);
      p.quadraticCurveTo(0, y + 0.36 * r, r, y);
      p.globalAlpha = 0.035 + 0.05 * Math.cos(i * 2.9) ** 2;
      p.lineWidth = r * (i % 4 + 1) / 52;
      p.strokeStyle = i % 3 ? light : '#141730';
      p.stroke();
    }
    p.restore();
  }
  sphere(0, 0, 88);
  rings(0);
  sphere(-244, -61, 15);
  for (const a of [2.82, 3.76, 4.54]) {
    const x = 350 * Math.cos(a), y = 117 * Math.sin(a);
    p.globalAlpha = 0.55;
    halo(x, y, 12, gold);
    p.fillStyle = gold;
    p.fillRect(x - 2, y - 2, 4, 4);
  }
  p.restore();
  const fade = p.createLinearGradient(0, 280, 0, 352);
  fade.addColorStop(0, '#000');
  fade.addColorStop(1, 'transparent');
  p.globalCompositeOperation = 'destination-in';
  p.fillStyle = fade;
  p.fillRect(0, 0, 720, 440);
  return sky;
}

const course = [[0.08, 0.14], [0.16, 0.105], [0.195, 0.185], [0.27, 0.22], [0.31, 0.15], [0.38, 0.13]];

function constellation(p, w, h, fx, colors) {
  p.save();
  p.translate(w * 0.012 * Math.sin(fx.travel * 0.16), 0);
  p.strokeStyle = colors.silver;
  p.globalAlpha = 0.29;
  p.beginPath();
  for (const [x, y] of course) p.lineTo(w * x, h * y);
  p.stroke();
  const r = Math.min(w, h) * 0.003;
  course.forEach(([x, y], i) => {
    p.save();
    p.translate(w * x, h * y);
    p.globalAlpha = 0.64 + 0.21 * Math.cos(i - fx.travel * 1.7);
    p.fillStyle = i === 3 ? colors.gold : colors.silver;
    if (i === 3) {
      p.beginPath();
      p.arc(0, 0, r * 4.3, 0, Math.PI * 2);
      p.stroke();
      for (let j = 0; j < 4; j++) {
        p.beginPath();
        p.moveTo(-r, 0);
        p.lineTo(0, -r * (j % 2 ? 5 : 8));
        p.lineTo(r, 0);
        p.fill();
        p.rotate(Math.PI / 2);
      }
    } else {
      p.rotate(Math.PI / 4);
      p.fillRect(-r, -r, r * 2, r * 2);
    }
    p.restore();
  });
  p.restore();
}


export function createSky(root, seed, rows) {
  const stars = starsFor(seed);
  const glass = document.createElement('div');
  glass.style.cssText = 'position:absolute;inset:2.8% 1.5%;border:1px solid var(--silver);border-radius:7% / 12%;box-shadow:0 0 0 5px var(--paper),0 0 0 6px var(--silver),inset 0 0 32px var(--paper);';
  // Inlaid brass ticks on the edge of the observation window.
  for (const side of ['left', 'right']) {
    const ticks = document.createElement('div');
    ticks.style.cssText = `position:absolute;${side}:0;top:38%;height:24%;width:0.65%;background:repeating-linear-gradient(0deg,var(--gold) 0 1px,transparent 1px 8%);mask-image:linear-gradient(transparent,#000 40% 60%,transparent);`;
    glass.append(ticks);
  }
  const crown = document.createElement('div');
  crown.style.cssText = 'position:absolute;left:30%;width:40%;top:0;height:1px;background:linear-gradient(90deg,transparent,var(--gold) 44% 56%,transparent);';
  for (const i of [-1, 0, 1]) {
    const gem = document.createElement('div');
    gem.style.cssText = `position:absolute;top:50%;left:${50 + 6 * i}%;width:${i ? 1.4 : 3.6}%;aspect-ratio:1;transform:translate(-50%,-50%) rotate(45deg);background:${i ? 'var(--gold)' : 'var(--paper)'};border:1px solid var(--gold);`;
    crown.append(gem);
  }
  glass.append(crown);
  root.prepend(glass);
  let canvas, pen, count, size, colors, exclusion, world, landscape, frozen = false;
  function layout(bounds, area, palette, amount, scene) {
    frozen = false;
    size = bounds;
    exclusion = area;
    const build = panoramas.get(scene);
    if (amount && (!world || palette.day !== colors?.day || build !== landscape)) {
      world = build ? build(palette.day) : planet(palette.day);
    }
    landscape = build;
    colors = palette;
    count = amount;
    if (!amount) {
      canvas?.remove();
      world = canvas = pen = null;
      return;
    }
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;clip-path:inset(2.8% 1.5% round 7% / 12%);';
      root.prepend(canvas);
      pen = canvas.getContext('2d');
    }
    const ratio = Math.max(.5,Math.min(2,window.devicePixelRatio||1,size.dprLimit??1));
    const w = Math.round(size.width * ratio), h = Math.round(size.height * ratio);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    }
  }
  function paint(fx, cinema, frame, time, still) {
    if (still && frozen === fx.finale) return;
    frozen = still ? fx.finale : false;
    glass.style.opacity = String(0.42 + fx.light * 0.18 + fx.burst * 0.32);
    if (!pen) return;
    canvas.style.opacity = String(1 - 0.54 * Math.max(0, Math.min(1, (fx.finale - 0.52) / 0.3)));
    const { width: w, height: h, scale } = size;
    const { burst, travel, light, charge } = fx;
    pen.clearRect(0, 0, w, h);
    pen.save();
    const cy = h * (size.narrow ? 0.137 : 0.2);
    const extent = Math.min(w * (size.narrow ? 0.86 : 0.57), h * (size.narrow ? 0.54 : 0.82));
    const cx = w * (size.narrow ? 0.74 : 0.806) + extent * 0.035 * Math.sin(travel * 0.1);
    const winter = landscape === snowStation;
    if (landscape) {
      const frost = winter && !still ? frostAt(rows, frame, time) : 0;
      paintPanorama(pen, world, size, frost);
      if (frost) paintFrost(pen, size, frost, colors.day);
    } else {
      pen.globalAlpha = (0.79 + light * 0.17) * (exclusion ? Math.min(1, Math.max(0, (exclusion.y - cy) / (extent * 0.21))) : 1);
      pen.drawImage(world, cx - extent * 435 / 720, cy - extent * 195 / 720, extent, extent * 440 / 720);
      if (!size.narrow && count >= 48) constellation(pen, w, h, fx, colors);
    }

    if (exclusion) {
      const { x, y, right, bottom } = exclusion;
      pen.beginPath();
      pen.rect(0, 0, w, h);
      pen.rect(x, y, right - x, bottom - y);
      pen.clip('evenodd');
    }
    const horizon = size.narrow ? 0.56 : 0.455;
    const gather = charge || (fx.active?.cross ? Math.max(0, 1 - fx.phase) : 0);
    for (let i = 0; i < count; i++) {
      const star = stars[i];
      let x, y;
      if (winter) {
        x = ((star.x + travel * star.speed) % 1 + 1) % 1;
        y = ((star.y + travel * star.speed * 2.3) % 1 + 1) % 1;
      } else {
        const depth = ((star.phase / 6.28 + travel * star.speed * 3.2) % 1 + 1) % 1;
        const radius = (0.12 + depth ** 1.6) / Math.max(0.01, Math.abs(star.x - 0.5) * 2, Math.abs(star.y - horizon) * 2);
        x = 0.5 + (star.x - 0.5) * radius;
        y = horizon + (star.y - horizon) * radius;
      }
      const rim = x < 0.2 || x > 0.8;
      const stretch = rim ? burst * (cinema ? 0.42 : 0.27) * star.size : 0;
      if (rim) {
        x += (0.5 - x) * gather * 0.06;
        y += (horizon - y) * gather * 0.28;
      }
      if (!landscape && Math.hypot(x * w - cx, y * h - cy) < extent * 0.122) continue;
      const r = Math.max(0.72, star.size * scale * 1.35);
      let color = i % 5 === 0 || stretch ? colors.gold : colors.silver;
      if (winter && !stretch) color = colors.day ? '#6191ba' : '#dcf7ff';
      if (landscape === cloudHarbor && i % 3 && !stretch) color = colors.day ? '#187767' : '#8ce6ce';
      if (landscape === clockCity && !stretch) color = colors.day ? '#a45035' : i % 3 ? '#ffce7e' : '#ffa6c2';
      pen.globalAlpha = Math.min(1, 0.49 + 0.19 * Math.cos(star.phase + travel * 0.9) + light * 0.2 + stretch);
      pen.fillStyle = color;
      pen.beginPath();
      pen.arc(x * w, y * h, r, 0, 2 * Math.PI);
      pen.fill();
      if (stretch || (!winter && i % 11 === 0)) {
        pen.beginPath();
        pen.strokeStyle = color;
        pen.lineWidth = Math.max(0.6, r * 0.7);
        if (stretch) {
          pen.moveTo(x * w, y * h);
          pen.lineTo((x + (x - 0.5) * stretch) * w, (y + (y - horizon) * stretch) * h);
        } else {
          pen.moveTo(x * w - 4 * r, y * h); pen.lineTo(x * w + 4 * r, y * h);
          pen.moveTo(x * w, y * h - 6 * r); pen.lineTo(x * w, y * h + 6 * r);
        }
        pen.stroke();
      }
    }
    pen.restore();
    globes(pen, size, fx, colors);
    journey(pen, size, fx, colors);
  }
  return { layout, paint };
}
