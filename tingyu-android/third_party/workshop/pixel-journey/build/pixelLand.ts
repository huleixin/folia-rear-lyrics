import { box, glow, line, oval, random, sheet, star, tau, wrap, type Pen } from './pixelArt';
const inks = [
  ['#443e93', '#ef7691', '#ffcc7e', '#fff3af', '#bd6285', '#854875', '#503466', '#2c2452', '#181738', '#ffc261'],
  ['#0c2343', '#157579', '#c1efa1', '#feffc3', '#419987', '#226573', '#18415a', '#152942', '#0c172f', '#bdff7f'],
  ['#2762c1', '#6accf1', '#ffefcb', '#fffbe0', '#92bee2', '#6b90c5', '#517598', '#354675', '#202551', '#ffad78'],
  ['#141040', '#622e99', '#ff72ac', '#ffbda5', '#934497', '#572678', '#2a235d', '#201b4b', '#100f31', '#52f6ff'],
  ['#3adcd8', '#1c669b', '#242063', '#94ffee', '#337faa', '#23487f', '#193065', '#171f50', '#101338', '#fb92bb'],
  ['#100f38', '#442784', '#f696c2', '#ffe6cb', '#89499a', '#543789', '#382b6c', '#251d50', '#141334', '#7deaff'],
];
function sky(c: Pen, id: number, w: number, p: string[]) {
  const rng = random(4824 + id),
    x = Math.round(w * 0.72),
    y = id === 0 ? 86 : 68;
  const g = c.createLinearGradient(0, 0, 0, 204);
  g.addColorStop(0, p[0]);
  g.addColorStop(0.54, p[1]);
  g.addColorStop(1, p[2]);
  c.fillStyle = g;
  c.fillRect(0, 0, w, 288);
  if (id === 4) {
    for (let i = 0; i < 36; i++) {
      const u = rng() * w;
      for (let j = 0; j < 154; j++) box(c, u - j * 0.42, j, 4 + rng() * 5, 1, '#a0ffeb0a');
    }
    return;
  }
  if (id === 5)
    for (let i = 0; i < w * 4; i++) {
      const u = rng() * w,
        v = 144 - u * 0.28 + (rng() + rng() + rng() - 1.5) * 54;
      if (i % 34 === 0) glow(c, u, v, 38, i % 3 ? '#b270ff24' : '#29eaff25');
      box(c, u, v, 1, 1, i % 5 ? '#fcf0ff50' : '#faf2ffc9');
    }
  glow(c, x, y, 121, p[3] + '90');
  const r = id === 5 ? 39 : id === 0 ? 32 : 23;
  oval(c, x, y, r + 3, r + 3, p[3] + '33');
  oval(c, x, y, r, r, p[3]);
  if (id === 5) {
    oval(c, x - 4, y + 3, r - 5, r - 4, '#bc83dc');
    oval(c, x - 7, y + 5, r - 8, r - 7, '#805bc5');
    for (let i = 0; i < 2; i++)
      for (let a = 0; a < Math.PI; a += 0.012) {
        const dx = (70 + i * 6) * Math.cos(a);
        box(c, x + dx, y - dx * 0.31 + Math.sin(a) * 11, 1, 3 - i, p[3]);
      }
    oval(c, x - 69, y - 22, 6, 6, p[9]);
  } else if (id === 0) for (let j = 0; j < 5; j++) box(c, x - 36, y + 7 + j * 5, 72, 1 + j * 0.28, p[2]);
  else for (let j = 0; j < 8; j++) oval(c, x + rng() * 22 - 11, y + rng() * 29 - 14, 1 + rng() * 4, 2, p[2] + '75');
}
function clouds(c: Pen, w: number, p: string[], id: number) {
  const rng = random(123 + id);
  for (let n = 0; n < w / 32; n++) {
    const x = rng() * w,
      y = 26 + rng() * 142,
      s = 0.38 + rng();
    const light = id === 2 ? '#fffcec' : p[3],
      base = id === 2 ? '#f8e6eb' : p[2];
    for (const u of [x - w, x, x + w]) {
      for (let a = 0; a < 7; a++) {
        const d = Math.round(s * (5 + Math.sin(a * 0.88) * 7 + Math.sin(x + a) * 3));
        oval(c, u + a * 8 * s, y - d, 9 * s, d, light);
        oval(c, u + a * 8 * s - 1, y - d + 2, 9 * s, d, base);
      }
      box(c, u - 13 * s, y - 2, 69 * s, 4, p[4] + '70');
      box(c, u - 17 * s, y + 3, 43 * s, 1, light);
      box(c, u + 2 * s, y + 6, 57 * s, 1, base);
    }
  }
}
function tree(c: Pen, x: number, y: number, h: number, color: string, tip: string) {
  box(c, x - 1, y - h, 2, h, color);
  for (let i = 1; i <= h * 0.86; i++) {
    const r = Math.round(i * 0.23 * (1 - (0.48 * ((h - i) % 8)) / 8));
    box(c, x - r, y - h + i, r * 2 + 1, 1, color);
    if (i % 3 === 1) box(c, x + r - 1, y - h + i, 2, 1, tip);
  }
}
function hills(c: Pen, w: number, id: number, p: string[], front: boolean) {
  const rng = random(front ? 122 : 935),
    ink = p[front ? 6 : 4];
  let noise = 0;
  for (let x = 0; x < w; x++) {
    const a = (tau * x) / w;
    noise = noise * 0.91 + (rng() - 0.5) * 3;
    const y = Math.floor(
      164 + (front ? 24 : 0) + 16 * Math.sin(3 * a + id) + 10 * Math.sin(a * 6 + 2) + 6 * Math.sin(a * 11) + noise,
    );
    box(c, x, y, 1, 288 - y, ink);
    if (id === 1 && x % 5 === 0) tree(c, x, y + 5, 19 + rng() * 47, ink, p[front ? 5 : 2] + '77');
    else if (id !== 1) {
      box(c, x, y, 1, Math.max(1, Math.cos(a * 16) * 9 + rng() * 5), p[front ? 5 : 2] + '53');
      for (let j = 1; j < 4; j++) box(c, x, y + Math.floor(rng() * 24), 1, 2, p[front ? 7 : 5] + '38');
    }
  }
}
function town(c: Pen, w: number, p: string[], id: number, front: boolean) {
  const rng = random(527 + (front ? 0 : 251)),
    city = id === 3;
  const base = 202,
    ink = p[front ? 7 : 5],
    side = p[front ? 6 : 4];
  for (let u = 0; u < w; ) {
    const size = Math.ceil(12 + rng() * (front ? 26 : 16)),
      y = Math.floor(base - (city ? 26 + rng() * (front ? 82 : 126) : 6 + rng() * 26));
    box(c, u, y, size, base - y, ink);
    box(c, u, y, size * 0.29, base - y, side);
    if (city) {
      box(c, u, y, size, 2, p[9] + '99');
      box(c, u + 4, y - 4, size * 0.5, 4, ink);
      if (rng() < 0.6) {
        box(c, u + 7, y - 16, 1, 16, ink);
        box(c, u + 7, y - 16, 1, 2, p[2]);
      }
      if (front && rng() < 0.43) {
        const neon = rng() < 0.5 ? p[9] : p[2];
        box(c, u + size - 7, y + 4, 8, 27, neon);
        box(c, u + size - 6, y + 5, 6, 25, p[7]);
        for (let j = 0; j < 3; j++) star(c, u + size - 4, y + 9 + 8 * j, 2, neon);
        glow(c, u + size - 3, y + 17, 19, neon + '67');
      }
    } else {
      for (let j = 0; j < 7; j++) box(c, u + j - 2, y - j, size + 4 - j * 2, 1, j === 6 ? p[2] : ink);
      box(c, u + 3, y - 9, 3, 9, ink);
    }
    for (let v = y + 4; v < base - 3; v += 6)
      for (let a = u + 2; a < u + size - (city ? 6 : 2); a += 5) {
        const lit = rng();
        box(c, a, v, city ? 2 : 3, city ? 2 : 3, lit < 0.26 ? p[9] : lit < 0.4 ? p[3] : p[8] + '83');
        if (lit < 0.1) glow(c, a, v, 6, p[9] + 'aa');
      }
    u += size - 1;
  }
}
function blades(c: Pen, x: number, y: number, t: number, p: string[]) {
  for (let i = 0; i < 4; i++) {
    const a = t * 0.68 + (i * Math.PI) / 2,
      dx = Math.cos(a),
      dy = Math.sin(a);
    line(c, x, y, x + dx * 21, y + dy * 21, p[7], 2);
    for (let j = 6; j < 22; j++)
      line(c, x + dx * j, y + dy * j, x + dx * j - dy * 4, y + dy * j + dx * 4, j % 5 ? p[3] : p[9]);
  }
  oval(c, x, y, 2, 2, p[7]);
}
function island(c: Pen, x: number, y: number, r: number, p: string[], mill: boolean) {
  const rng = random(Math.floor(x + 432));
  for (let j = -r; j <= r; j++) {
    const d = (1 - Math.abs(j / r)) * (r * 0.65 + 5 * Math.sin(j * 0.5));
    box(c, x + j, y, 1, d + 3, j % 7 ? p[6] : p[7]);
    box(c, x + j, y - 1, 1, 4 + rng() * 4, '#40b6a4');
    box(c, x + j, y - 2, 1, 2, '#b5ef9f');
    if (rng() < 0.1) box(c, x + j, y + 3, 1, 8 + rng() * 16, '#288999');
    if (j % 12 === 0 && (!mill || Math.abs(j) > 10)) tree(c, x + j, y - 2, 8 + rng() * 15, p[6], p[3]);
  }
  if (!mill) return;
  for (let i = 0; i < 30; i++) {
    const d = 9 - Math.floor(i * 0.15);
    box(c, x - d, y - i - 2, d * 2, 1, p[3]);
    box(c, x - d, y - i - 2, d * 0.86, 1, p[4]);
  }
  for (let i = 0; i < 10; i++) box(c, x - 9 + i, y - i - 30, 19 - i * 2, 1, i % 3 ? '#cd4d59' : '#ff8176');
  box(c, x - 2, y - 10, 5, 9, p[7]);
  box(c, x - 1, y - 18, 3, 4, p[6]);
}
function ruins(c: Pen, w: number, p: string[]) {
  for (let x = 18; x < w; x += 128) {
    for (const k of [0, 43]) {
      const u = x + k;
      box(c, u, 151, 14, 86, p[7]);
      box(c, u, 151, 3, 86, p[5]);
      for (let j = 0; j < 5; j++) box(c, u, 153 + j * 16, 14, 1, p[6]);
      box(c, u - 3, 148, 20, 6, p[6]);
      box(c, u - 4, 147, 22, 2, p[9]);
      for (let j = 0; j < 9; j++) box(c, u + j, 149, 1, (j * 13) % 17, p[4]);
    }
    for (let i = 0; i <= 42; i++) {
      const v = Math.sqrt(21 * 21 - (i - 21) ** 2);
      box(c, x + 7 + i, 149 - v, 1, 9, p[7]);
      box(c, x + 7 + i, 148 - v, 1, 2, p[4]);
    }
  }
}
function foreground(c: Pen, w: number, p: string[], id: number) {
  const rng = random(754);
  if (id === 3 || id === 0) {
    for (let x = 0; x < w; x += 39) {
      box(c, x, 222, 3, 25, p[8]);
      box(c, x, 222, 3, 1, p[3]);
    }
    box(c, 0, 224, w, 2, p[8]);
    box(c, 0, 235, w, 1, p[8]);
    for (let x = 40; x < w; x += 312) {
      box(c, x - 2, 158, 4, 86, p[8]);
      box(c, x - 2, 158, 1, 86, p[6]);
      box(c, x - 9, 164, 18, 3, p[8]);
      for (let i = -7; i <= 7; i += 7) box(c, x + i, 160, 2, 4, p[8]);
      for (let i = -40; i < 272; i++) {
        const sag = Math.sin((wrap(i, 312) * Math.PI) / 312);
        box(c, x + i, 161 + sag * 34, 1, 1, p[8]);
        box(c, x + i, 166 + sag * 46, 1, 1, p[8]);
      }
      line(c, x, 175, x + 11, 166, p[8], 2);
      box(c, x + 8, 166, 10, 3, p[8]);
      box(c, x + 10, 169, 7, 2, p[3]);
      glow(c, x + 13, 171, 23, p[9] + 'cf');
    }
  }
  box(c, 0, 243, w, 45, p[8]);
  box(c, 0, 243, w, 3, p[5]);
  box(c, 0, 246, w, 4, p[7]);
  for (let x = 0; x < w; x += 2) {
    if (id !== 3) {
      const h = Math.round(rng() * 8 + 4 * Math.sin(x * 0.04));
      line(c, x, 245, x + 2, 242 - h, p[7], 2);
      if (rng() < 0.36) box(c, x + 1, 241 - h, 2, 3, p[5]);
      if (rng() < 0.09) {
        line(c, x, 245, x - 2, 234 - h, p[6]);
        star(c, x - 2, 234 - h, 1, rng() < 0.5 ? p[9] : p[3]);
      }
    } else if (x % 24 === 0) box(c, x, 243, 1, 6, p[8]);
    for (let n = 0; n < 3; n++) box(c, x, 247 + rng() * 21, 1 + rng() * 4, 2, p[7]);
  }
}
function landscape(id: number, w: number) {
  const p = inks[id],
    tile = 624;
  const skybox = sheet(w, 288),
    mist = sheet(tile, 288),
    far = sheet(tile, 288),
    mid = sheet(tile, 288),
    near = sheet(tile, 288);
  sky(skybox, id, w, p);
  if (id !== 4 && id !== 5) clouds(mist, tile, p, id);
  if (id === 3) town(far, tile, p, id, false);
  else hills(far, tile, id, p, false);
  if (id === 0 || id === 3) town(mid, tile, p, id, true);
  else if (id === 4) ruins(mid, tile, p);
  else if (id === 2) {
    for (let i = 0; i < 4; i++) island(mid, i * 156 + 60, i % 2 ? 167 : 114, i % 2 ? 49 : 29, p, !!(i % 2));
  } else hills(mid, tile, id, p, true);
  if (id === 0) {
    // A white lighthouse above the roofs.
    for (let j = 0; j < 46; j++) {
      const r = 8 - Math.floor(j / 12);
      box(mid, 119 - r, 196 - j, 2 * r, 1, Math.floor(j / 11) % 2 ? p[3] : '#ed5c67');
      box(mid, 119 - r, 196 - j, r * 0.7, 1, p[6] + '80');
    }
    box(mid, 111, 149, 16, 3, p[7]);
    box(mid, 114, 141, 10, 8, p[7]);
    box(mid, 115, 142, 8, 6, p[3]);
    for (let i = 0; i < 7; i++) box(mid, 112 + i, 141 - i, 15 - 2 * i, 1, p[7]);
    box(mid, 119, 130, 1, 8, p[7]);
    glow(mid, 119, 145, 21, p[3] + 'ca');
  }
  if (id === 1) {
    const rng = random(37);
    for (let u = 34; u < tile; u += 208) {
      for (let y = 0; y < 226; y++) {
        const x = u + Math.sin(y * 0.029) * 6;
        box(mid, x, y, 13 + Math.max(0, 24 - y * 0.6), 1, p[7]);
        box(mid, x + 12, y, 2, 1, p[5]);
        if (y < 106 && y % 22 === 0) line(mid, x, y + 36, x + 51, y, p[7], 5);
      }
      for (let i = 0; i < 90; i++) {
        const x = u + rng() * 159 - 69,
          y = rng() * 49;
        oval(mid, x, y, 7 + rng() * 19, 10, p[5]);
        oval(mid, x, y - 4, 9 + rng() * 18, 10, p[7]);
        if (i % 5 === 0) box(mid, x, y, 1, rng() * 57, p[6]);
      }
    }
  }
  foreground(near, tile, p, id);
  const pool = sheet(w, 288);
  function paint(t: number, scroll: number, pulse: number) {
    const c = pool;
    c.drawImage(skybox.canvas, 0, 0);
    const rng = random(id * 796 + 1);
    for (let i = 0; i < w * 0.29; i++) {
      const x = rng() * w,
        y = rng() * 141,
        a = Math.sin(t * 2.6 + i * 17);
      if (id === 4) {
        const v = wrap(y * 2 - t * (4 + (i % 11)), 288);
        if (i % 4 === 0) oval(c, x + 3 * Math.sin(t + i), v, 2, 2, '#afffff50');
        box(c, x + 3 * Math.sin(t + i), v - 1, 1, 1, '#e8ffffaa');
      } else if (a > 0.16) star(c, x, y, a > 0.97 ? 2 : 0, p[3]);
    }
    function layer(src: Pen, speed: number, alpha = 1) {
      const start = -wrap(Math.round(scroll * speed), tile);
      c.globalAlpha = alpha;
      for (let x = start; x < w; x += tile) c.drawImage(src.canvas, x, 0);
      c.globalAlpha = 1;
      return start;
    }
    layer(mist, 1.8, id === 2 ? 0.85 : 0.31);
    layer(far, 3.3, id === 2 ? 0.56 : 0.82);
    if (id === 0 || id === 3 || id === 5) {
      box(c, 0, 194, w, 49, p[5]);
      for (let i = 0; i < w * 0.6; i++) {
        const u = rng() * w,
          v = 194 + rng() * 49;
        const lit = Math.abs(u - w * 0.72) < rng() * (v - 157) * 0.83;
        box(c, u + 4 * Math.sin(i + t * 2), v, 2 + rng() * 14, 1, lit ? p[3] : i % 2 ? p[6] : p[4]);
      }
    }
    if (id === 0 || id === 3) {
      // Windows and harbour reflections broken up by waves.
      c.save();
      c.beginPath();
      c.rect(0, 0, w, 199);
      c.clip();
      layer(mid, 8);
      c.restore();
      const start = -wrap(Math.round(scroll * 8), tile);
      c.globalAlpha = 0.42;
      for (let y = 0; y < 43; y += 2) {
        const dx = Math.round(Math.sin(y * 62 + t * 3) * 3);
        for (let x = start - tile; x < w + tile; x += tile)
          c.drawImage(mid.canvas, 0, 198 - y, tile, 2, x + dx, 199 + y, tile, 2);
      }
      c.globalAlpha = 1;
    } else {
      const start = layer(mid, 8);
      if (id === 2)
        for (let x = start; x < w; x += tile) for (let i = 1; i < 4; i += 2) blades(c, x + 156 * i + 60, 138, t, p);
    }
    if (id === 0 || id === 2 || id === 4) {
      for (let i = 0; i < 8; i++) {
        const x = wrap(w * 0.28 + 18 * i + t * 7, w + 27) - 14,
          y = 59 + Math.sin(i * 3 + t * 0.42) * 11 - i * 0.9;
        const flap = Math.round(Math.sin(t * 6 + i * 55) * 2);
        if (id === 4) {
          oval(c, x, y + 92, 5, 2, p[7]);
          line(c, x - 5, y + 92, x - 8, y + 94 + flap, p[7], 2);
          box(c, x + 3, y + 91, 1, 1, p[3]);
        } else {
          line(c, x, y, x - 3, y - 1 + flap, p[7]);
          line(c, x, y, x + 3, y - 1 + flap, p[7]);
        }
      }
    }
    if (id === 4) {
      for (let i = 0; i < 6; i++) {
        const x = wrap(i * 126 + 82 - scroll * 12, 756) - 33,
          y = 74 + ((i * 67) % 141) + Math.sin(t + i) * 9;
        glow(c, x, y, 26, '#fa89ff55');
        for (let k = -2; k <= 2; k++)
          for (let j = 0; j < 19; j++) box(c, x + k * 3 + 2 * Math.sin(j * 0.34 + t * 2 + k), y + j, 1, 2, '#efa1fdaf');
        oval(c, x, y, 9, 7, '#f993e8b9');
        box(c, x - 10, y, 21, 2, '#ffe4ed');
        box(c, x - 4, y - 5, 4, 2, '#fffffb');
      }
    }
    layer(near, 23);
    for (let i = 0; i < w * 0.17; i++) {
      const x = wrap(rng() * w - scroll * 14, w),
        y = wrap(rng() * 275 - t * (3 + (i % 6)), 275);
      if (id === 3) {
        line(c, x, wrap(y + t * 129, 288), x - 2, wrap(y + t * 129, 288) + 7, '#bfdcff58');
      } else if (i % 3 === 0 || id === 1) {
        const d = (1 + Math.sin(i * 439 + t * 2.1)) * 0.5;
        if (id === 1 || d > 0.86) glow(c, x, y, 3 + d * 6 + pulse * 4, p[9] + '80');
        if (d > 0.22) box(c, x, y, 1 + Number(d > 0.85), 1 + Number(d > 0.85), p[3]);
      }
    }
    {
      const g = c.createLinearGradient(0, 0, 0, 288);
      g.addColorStop(0, '#0c0b2a66');
      g.addColorStop(0.27, '#18143400');
      g.addColorStop(0.72, '#13143200');
      g.addColorStop(1, '#080923ab');
      c.fillStyle = g;
      c.fillRect(0, 0, w, 288);
    }
    return c.canvas;
  }
  return {
    paint,
    dispose() {
      for (const c of [skybox, mist, far, mid, near, pool]) c.canvas.width = 0;
    },
  };
}

export function scenery() {
  const cache = new Map<number, ReturnType<typeof landscape>>();
  let width = 0;
  function clear() {
    cache.forEach((l) => l.dispose());
    cache.clear();
  }
  function paint(
    c: Pen,
    id: number,
    t: number,
    scroll: number,
    pulse: number,
    zoom: number,
    dy: number,
    alpha: number,
  ) {
    const w = c.canvas.width,
      h = c.canvas.height;
    const next = Math.round((w * 288) / h);
    if (next !== width) {
      clear();
      width = next;
    }
    if (!cache.has(id)) {
      if (cache.size >= 2) {
        const key = cache.keys().next().value!;
        cache.get(key)?.dispose();
        cache.delete(key);
      }
      cache.set(id, landscape(id, width));
    }
    const l = cache.get(id)!;
    cache.delete(id);
    cache.set(id, l);
    const area = l.paint(t, scroll, pulse);
    const pad = Math.round((h * zoom) / 2);
    c.globalAlpha = alpha;
    c.drawImage(
      area,
      -Math.round((w * zoom) / 2),
      -pad + Math.round(dy * pad),
      w + 2 * Math.round((w * zoom) / 2),
      h + 2 * pad,
    );
    c.globalAlpha = 1;
  }
  return { paint, clear };
}
