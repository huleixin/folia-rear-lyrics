export type Pen = CanvasRenderingContext2D;
export const tau = Math.PI * 2;
export const wrap = (x: number, m: number) => ((x % m) + m) % m;
export function random(seed: number) {
  return () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
export function sheet(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext('2d');
  if (!c) throw new Error('Canvas 2D unavailable');
  c.imageSmoothingEnabled = false;
  return c;
}
export function box(c: Pen, x: number, y: number, w: number, h: number, color: string) {
  c.fillStyle = color;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
export function oval(c: Pen, x: number, y: number, w: number, h: number, color: string) {
  h = Math.max(1, Math.round(h));
  c.fillStyle = color;
  for (let j = -h; j <= h; j++) {
    const d = Math.round(w * Math.sqrt(1 - (j * j) / (h * h)));
    c.fillRect(Math.round(x) - d, Math.round(y) + j, d * 2 + 1, 1);
  }
}
export function line(c: Pen, x: number, y: number, u: number, v: number, color: string, size = 1) {
  const n = Math.ceil(Math.max(Math.abs(x - u), Math.abs(y - v), 1));
  c.fillStyle = color;
  for (let i = 0; i <= n; i++)
    c.fillRect(Math.round(x + ((u - x) * i) / n), Math.round(y + ((v - y) * i) / n), size, size);
}
export function glow(c: Pen, x: number, y: number, r: number, color: string) {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, color.slice(0, 7) + '00');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}
export function star(c: Pen, x: number, y: number, size: number, color: string) {
  size = Math.round(size);
  box(c, x - size, y, 2 * size + 1, 1, color);
  box(c, x, y - size, 1, 2 * size + 1, color);
  if (size > 2) box(c, x - 1, y - 1, 3, 3, color);
}

// A tiny hand-drawn traveller. Anchor at the feet, with a separate gait, tail and scarf.
const fur = ['', '#231b3c', '#fff9db', '#e9abb0', '#ed5245', '#ffac54', '#706492', '#8ee8eb', '#aa294c'];
const head = [
  '...11.......11...',
  '...121.....121...',
  '...15211111251...',
  '..125522222551...',
  '..1222222222221..',
  '.13222222222221..',
  '.132222222122121.',
  '1322223222122131.',
  '.13322255222221..',
  '..113322222221...',
  '...1444444441....',
  '...188844881.....',
  '...163322231.....',
  '..16763222311....',
  '..167632233121...',
  '...1166333311....',
  '.....111111......',
];
const tail = ['1111.....', '1222111..', '13332221.', '.13332221', '..1333221', '...11111.'];
function sprite(c: Pen, art: string[], x: number, y: number) {
  for (let j = 0; j < art.length; j++) {
    const row = art[j];
    for (let i = 0; i < row.length; i++) if (row[i] !== '.') box(c, x + i, y + j, 1, 1, fur[+row[i]]);
  }
}
export function fox(
  c: Pen,
  x: number,
  y: number,
  t: number,
  air: number,
  glide: number,
  running: boolean,
  scale: number,
) {
  c.save();
  c.translate(Math.round(x), Math.round(y));
  c.scale(scale, scale);
  const f = Math.floor(t * 11),
    step = running ? [0, 2, 3, 1, 0, -2, -3, -1][f % 8] : 0;
  const lift = air > 0.16 ? 1 : running ? f % 2 : Math.floor(t * 2) % 2;
  const swish = Math.round(Math.sin(f * 0.76) * 2);
  if (glide > 0) {
    c.save();
    c.translate(0, -19);
    c.scale(glide, glide);
    for (const sign of [-1, 1]) {
      line(c, sign * 4, 2, sign * 14, -4, fur[1]);
      for (let i = 0; i <= 20; i++) {
        const h = Math.ceil((21 - i) * 0.36),
          k = Math.floor(i * 0.3);
        box(c, i * sign, -9 + k, 1, h + 1, fur[1]);
        box(c, i * sign, -8 + k, 1, h - 1, i < 7 ? fur[5] : i < 13 ? fur[2] : fur[4]);
      }
    }
    c.restore();
  }
  for (const s of [-1, 1]) {
    const dx = s * (air > 0.16 ? 5 : 2 + step),
      dy = s * step > 1 ? 1 : 0;
    line(c, s * 2, -5 - lift, dx, -2 - dy, fur[1], 2);
    box(c, dx, -2 - dy, 3, 2, fur[1]);
  }
  c.translate(0, -lift);
  sprite(c, tail, -14, -10 + swish);
  sprite(c, head, -8, -19);
  if (f % 42 === 7) box(c, 2, -13, 1, 1, fur[2]);
  for (let i = 0; i < 14; i++) {
    const h = Math.round(Math.sin(i * 0.42 + f * 0.6) * (1 + i * 0.12)) - (air > 0 ? i * 0.18 : 0);
    box(c, -4 - i, -9 + h, 1, 3, fur[8]);
    box(c, -4 - i, -9 + h, 1, 2, i === 10 ? fur[5] : fur[4]);
  }
  c.restore();
}
