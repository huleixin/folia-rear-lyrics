import { type Pen } from './pixelArt';
import type { Tracking } from './pixelRoute';
export type Point = { x: number; y: number; s: number };
export type Tint = readonly [string, string, string];

export function space(
  c: Pen,
  track: Pick<Tracking, 'x' | 'y' | 'z' | 'camera'>,
  unit: number,
  anchor = [0.386, 0.465],
) {
  const { width: w, height: h } = c.canvas;
  const { x, y, z, camera } = track;
  const { yaw, pitch, scale, focus } = camera;
  const a = Math.cos(yaw),
    b = Math.sin(yaw),
    d = Math.cos(pitch),
    e = Math.sin(pitch);
  const cx = w * anchor[0],
    cy = h * anchor[1];
  function project(px: number, py: number, pz: number): Point {
    const dx = px - x,
      dy = py - y,
      dz = pz - z;
    const ahead = dx * b + dz * a;
    const s = (unit * scale * focus) / Math.max(1.8, focus + ahead * d - dy * e);
    return { x: cx + s * (dx * a - dz * b), y: cy - s * (dy * d + ahead * e), s };
  }
  function face(p: Point, q: Point, r: Point, s: Point, color: string) {
    c.beginPath();
    c.moveTo(Math.round(p.x), Math.round(p.y));
    for (const v of [q, r, s]) c.lineTo(Math.round(v.x), Math.round(v.y));
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }
  // Three visible faces of each voxel. Perspective can reveal the opposite
  // side as a platform passes the camera, especially in the side tracking shot.
  function block(px: number, py: number, pz: number, width: number, height: number, depth: number, tint: Tint) {
    const l = px - width / 2,
      r = px + width / 2,
      t = py + height / 2,
      bottom = py - height / 2,
      front = pz - depth / 2,
      back = pz + depth / 2;
    const pl = project(l, t, front),
      pr = project(r, t, front),
      ql = project(l, t, back),
      qr = project(r, t, back);
    const bl = project(l, bottom, front),
      br = project(r, bottom, front);
    const side = x - focus * b * d > px;
    if (side) face(pr, qr, project(r, bottom, back), br, tint[2]);
    else face(ql, pl, bl, project(l, bottom, back), tint[2]);
    face(pl, pr, br, bl, tint[1]);
    if (y + focus * e >= py) face(ql, qr, pr, pl, tint[0]);
    else face(bl, br, project(r, bottom, back), project(l, bottom, back), tint[2]);
  }
  return { project, block, face };
}
export type Space = ReturnType<typeof space>;

const snow: Tint = ['#fffde1', '#fff5d7', '#e9bfc4'];
const apricot: Tint = ['#ffd777', '#ff994b', '#d66a45'];
const shade: Tint = ['#5e4964', '#392442', '#261c39'];
const red: Tint = ['#ffb353', '#ff4c3c', '#b32946'];
const blue: Tint = ['#9dfff0', '#49acbf', '#434071'];

// Model coordinates in sixteenths of a landing pad, pivoted at the feet.
export function runner(
  view: Space,
  track: Pick<Tracking, 'x' | 'z' | 'air' | 'lift' | 'trail'>,
  t: number,
  base: number,
  scale: number,
  stride = 1,
) {
  const { x, z, air, trail, lift } = track;
  const k = scale / 16;
  const wave = Math.sin(t * 17);
  const gait = wave * (1 - air) * stride;
  const up = lift + Math.abs(gait) * k * 0.62;
  function part(dx: number, dy: number, dz: number, w: number, h: number, d: number, tint: Tint) {
    view.block(x + dx * k, base + up + dy * k, z + dz * k, w * k, h * k, d * k, tint);
  }
  for (let i = 0; i < 6; i++) {
    const dy = 5 + i * 0.65 + Math.sin(t * 7 - i * 0.63) * i * 0.32;
    const r = i === 5 ? 2 : i > 2 ? 3.4 : 4;
    part(-3 - i * 1.55, dy, 1, r, r, 3.5, i >= 4 ? snow : apricot);
  }
  for (const sign of [-1, 1]) {
    const step = sign * (gait * 2.2 + air * 2.9);
    part(step * 0.63, 2.6, sign * 1.75, 2.5, 3, 2.3, snow);
    part(0.6 + step, 1 + Math.max(0, -step * 0.45), sign * 1.75, 3.5, 2, 2.5, shade);
  }
  part(0, 5.1, 0, 5.5, 5.6, 5.8, snow);
  part(-3.1, 5.4, 0.1, 2.5, 4.8, 5, blue);
  part(1.3 + gait, 5, -3, 2.8, 2, 2, apricot);
  part(0.1, 8, 0, 7.6, 2, 7.2, red);
  for (let j = 0; j < 8; j++) {
    part(
      -3.6 - j * 1.38,
      8 + Math.sin(8 * t - 0.71 * j) * (j * 0.18 + 0.4) + j * air * 0.34,
      -2,
      1.8,
      1.55,
      1.4,
      j === 5 ? apricot : red,
    );
  }
  part(0.5, 12, 0, 9.6, 7, 8.7, snow);
  for (const side of [1, -1]) {
    part(-0.75, 16, side * 3, 3.7, 2.8, 2.65, snow);
    part(-1.45, 18.12, side * 3, 2.05, 1.7, 2, shade);
    part(-0.78, 16.29, side * 4.34, 2.1, 1.92, 0.18, apricot);
  }
  const blink = t % 3.65 > 3.52;
  part(3.3, 12.5, -4.4, 1.35, blink ? 0.4 : 2.3, 0.34, shade);

  part(1.6, 11, -4.45, 2.1, 0.78, 0.24, ['#fda385', '#f58e7c', '#ea7472']);
  part(5.7, 10.8, 0, 2.8, 2.15, 4, snow);
  part(7.15, 11.5, 0, 1.2, 1.1, 1.8, shade);
  if (trail > 0.05) {
    for (const sign of [1, -1]) {
      for (let j = 0; j < 8; j++) {
        const len = trail * (13 - j * 0.86);
        part(
          -j * 0.9 + 1,
          23 - Math.abs(j - 1) * 0.6,
          sign * (j + 0.5) * 2 * trail,
          len,
          0.85,
          2.05 * trail,
          [red, snow, apricot, red][j % 4],
        );
      }
      for (let j = 0; j < 14; j++)
        part(0.5 - j * 0.12, 8 + j * 0.83, sign * (3 + j * 0.47 * trail), 0.32, 0.97, 0.33, shade);
    }
  }
}
