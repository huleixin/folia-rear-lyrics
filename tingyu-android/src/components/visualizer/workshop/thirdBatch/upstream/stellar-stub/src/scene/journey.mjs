import { disk, halo, polygon } from './panorama.mjs';

const tau = 2 * Math.PI;

// Wire globes rotate about a tilted axis. Meridians share the same two poles.
export function globes(p, size, fx, colors) {
  const { width: w, height: h, narrow } = size;
  const r = Math.min(w, h);
  function globe(x, y, radius, tilt, phase) {
    const angle = phase + fx.travel * 0.13;
    p.save();
    p.translate(w * x + radius * 0.28 * Math.sin(angle), h * y + radius * 0.19 * Math.cos(angle));
    p.rotate(tilt + Math.sin(angle) * 0.12);
    function ellipse(rx, ry, cy = 0) {
      p.beginPath();
      p.ellipse(0, cy, rx, ry, 0, 0, tau);
      p.stroke();
    }
    p.lineWidth = Math.max(0.75, r / 820);
    p.strokeStyle = colors.silver;
    p.globalAlpha = 0.65;
    ellipse(radius, radius);
    for (let i = 0; i < 6; i++) {
      const a = angle + i * tau / 6;
      p.globalAlpha = 0.25 + Math.cos(a) * 0.13;
      p.beginPath();
      p.ellipse(0, 0, radius * Math.abs(Math.sin(a)), radius, 0,
        Math.sin(a) < 0 ? tau / 4 : -tau / 4, Math.sin(a) < 0 ? tau * 0.75 : tau / 4);
      p.stroke();
    }
    p.globalAlpha = 0.32;
    for (let i = -2; i <= 2; i++) {
      const v = i * 0.34;
      const width = radius * Math.sqrt(1 - v * v);
      ellipse(width, width * 0.12, radius * v);
    }
    p.strokeStyle = colors.gold;
    p.globalAlpha = 0.63;
    ellipse(radius * 1.67, radius * 0.26);
    p.globalAlpha = 0.93;
    disk(p, Math.cos(angle * 2) * radius * 1.67, Math.sin(angle * 2) * radius * 0.26, radius * 0.073, colors.gold);
    p.restore();
  }
  if (!narrow) globe(0.286, 0.245, r * 0.061, -0.46, 2);
  globe(narrow ? 0.83 : 0.838, 0.792, r * 0.076, 0.39, 4);
  globe(narrow ? 0.15 : 0.216, 0.839, r * 0.043, -0.68, 1);
}

// A chase camera: depth is inverse distance. The train, ties and light trails
// all sample the same projected rail, independently of the lyric lifecycle.
export function journey(p, size, fx, colors) {
  const { width: w, height: h, narrow } = size;
  const { light, finale } = fx;
  const depart = Math.min(1, finale / 0.72);
  const rush = depart * depart;
  const travel = fx.travel + 2.6 * rush * (3 - 2 * depart);
  const burst = Math.max(fx.burst, Math.sin(Math.PI * rush));
  const horizon = h * (narrow ? 0.56 : 0.455);
  const gauge = Math.min(w * 0.085, h * 0.116);
  const bend = gauge * (0.39 * Math.sin(travel * 0.32) + 0.13 * Math.sin(travel * 0.76));
  const x = (z, side = 0) => w / 2 + bend * Math.sin(z * 5) + side * gauge * z;
  const y = z => horizon + (h - horizon) * z;
  const s = Math.max(0.7, gauge / 84);
  const gold = colors.day ? '#a56415' : '#ffdc92';
  const ice = colors.day ? '#3260a6' : '#9edbff';
  p.save();
  p.globalAlpha = 0.56 + burst * 0.38;
  halo(p, w / 2, horizon, gauge * 1.4, colors.day ? '#4e92cb80' : '#77caff88');
  halo(p, w / 2, horizon, gauge * 0.42, '#ffddaacc');
  function rail(side, start, end) {
    // Keep the same maximum segment length on short streaks as on full rails.
    const steps = Math.max(1, Math.ceil((end - start) * 32));
    p.beginPath();
    for (let i = 0; i <= steps; i++) {
      const z = start + (end - start) * i / steps;
      p.lineTo(x(z, side), y(z));
    }
  }
  function stroke(color, width, opacity) {
    p.strokeStyle = color;
    p.lineWidth = width * s;
    p.globalAlpha = opacity;
    p.stroke();
  }
  // Wrap in distance space, beyond the window edges, never at a lyric boundary.
  const advance = travel * 5.4 - Math.floor(travel * 5.4);
  p.fillStyle = colors.silver;
  for (let i = 1; i <= 56; i++) {
    const z = 1 / (1 + (i - advance) * 0.145);
    p.globalAlpha = z * 0.64;
    p.fillRect(x(z, -1.27), y(z), gauge * z * 2.54, Math.max(0.7, z * z * 5 * s));
  }
  for (const side of [-1, 1]) {
    rail(side, 0, 1);
    stroke(ice, 11, 0.12);
    stroke(colors.silver, 3, 0.88);
    rail(side * 1.07, 0, 1);
    stroke(gold, 1.2, 0.85);
    rail(side * 1.48, 0, 1);
    stroke(ice, 1, 0.38);
    for (let i = 0; i < 12; i++) {
      const v = ((travel * 0.27 + i * 0.618) % 1 + 1) % 1;
      const z = v * v;
      const lane = side * (1.48 + (i % 4) * 0.56);
      rail(lane, z, z * (1.12 + 0.36 * burst));
      stroke(i % 2 ? gold : ice, 0.7 + z, Math.sin(v * Math.PI) * 0.85);
    }
  }
  // Tapered roofs and lit side windows, farthest carriage first.
  if (depart === 1) {
    p.restore();
    return;
  }
  const tail = (0.61 + 0.012 * Math.sin(travel * 1.25)) * (1 - rush);
  const opacity = Math.min(1, (1 - rush) * 5);
  const depth = i => tail / (1 + i * 0.52);
  for (let i = 6; i >= 0; i--) {
    const a = depth(i + 0.96), b = depth(i);
    const u = a * gauge, v = b * gauge;
    const ax = x(a), bx = x(b), ay = y(a), by = y(b);
    p.globalAlpha = opacity;
    for (const side of [-1, 1]) {
      const xa = ax + side * u * 1.13, xb = bx + side * v * 1.13;
      polygon(p, '#1d3946', xa, ay, xb, by, xb, by - v * 1.83, xa, ay - u * 1.83);
      const wx = t => xa + (xb - xa) * t;
      const wy = (t, level) => ay + (by - ay) * t - (u + (v - u) * t) * level;
      p.beginPath();
      for (let j = 0; j < 6; j++) {
        const l = (j + 0.14) / 6, r = (j + 0.86) / 6;
        p.moveTo(wx(l), wy(l, 1.42));
        p.lineTo(wx(r), wy(r, 1.42));
        p.lineTo(wx(r), wy(r, 0.87));
        p.lineTo(wx(l), wy(l, 0.87));
      }
      p.fillStyle = '#ffdc92';
      p.fill();
    }
    p.strokeStyle = gold;
    p.lineWidth = s * (1 - rush);
    polygon(p, '#294e58', ax - u * 1.13, ay - u * 1.83, ax + u * 1.13, ay - u * 1.83,
      bx + v * 1.13, by - v * 1.83, bx - v * 1.13, by - v * 1.83);
    p.stroke();
    polygon(p, '#123039', ax - u * 0.69, ay - u * 1.83, ax + u * 0.69, ay - u * 1.83,
      bx + v * 0.69, by - v * 1.83, bx - v * 0.69, by - v * 1.83);
    p.strokeStyle = '#738aae';
    p.stroke();
    const roof = by - v * 1.83;
    p.fillStyle = '#415478';
    p.fillRect(bx - v * 0.49, roof - v * 0.28, v * 0.98, v * 0.16);
    p.fillStyle = '#f4c77a';
    p.fillRect(bx - v * 0.26, roof - v * 0.22, v * 0.52, v * 0.04);
  }
  p.translate(x(tail), y(tail));
  p.scale(gauge * tail / 50, gauge * tail / 50);
  p.lineWidth = 2;
  p.strokeStyle = '#f4c77a';
  function panel(left, top, width, height, radius, color) {
    p.beginPath();
    if(p.roundRect)p.roundRect(left,top,width,height,radius);else p.rect(left,top,width,height);
    p.fillStyle = color;
    p.fill();
    p.stroke();
  }
  panel(-55, -96, 110, 94, 13, '#23444e');
  panel(-48, -90, 96, 80, 10, '#37616a');
  panel(-18, -84, 36, 73, 5, '#132d36');
  panel(-12, -78, 24, 34, 9, '#ffe1a0');
  for (const side of [-1, 1]) {
    p.save();
    p.scale(side, 1);
    panel(25, -77, 16, 31, 4, '#ffcb80');
    p.fillStyle='#d7e9df';p.fillRect(5,-32,32,2);p.fillRect(5,-26,24,2);
    disk(p, 40, -20, 5, '#ff695b');
    halo(p, 40, -20, 18 + light * 5, '#ff624ea0');
    p.restore();
  }
  p.strokeStyle='#d7e9df';p.strokeRect(-6,-39,12,16);p.fillStyle='#d7e9df';p.fillRect(-3,-36,6,2);p.fillRect(-3,-31,6,2);
  p.restore();
}
