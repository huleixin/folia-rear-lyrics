import { defaults, type MoonfallSettings } from './moonfallSettings';
// World coordinates: Y points down and the next staircase is 48 units along Z.
export const shaftDuration = 15.6;
export const orbitPeriod = 52 + shaftDuration;
export const worldLength = 48;
const { sin, cos, atan2, hypot, floor } = Math;
type Pose = [
  time: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
  roll: number,
  lens: number,
  offset: number,
];

export function noise(key: number) {
  let n = Math.imul(key ^ (key >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// Choose whole manoeuvres, never add noise to individual frames. Adjacent
// circuits share control points so revisiting a timestamp restores the shot.
function choreography(key: number) {
  const keyForNextStair = key + 131071 + 0x9e3779b9;
  const random = () => noise((key += 0x9e3779b9));
  const sign = () => (random() < 0.5 ? -1 : 1);
  const between = (a: number, b: number) => a + (b - a) * random();
  const stair = sign(),
    gate = sign(),
    harp = sign(),
    sea = sign();
  const low = random() < 0.5,
    slalom = random() < 0.5,
    skim = random() < 0.5;
  const swing = between(0.77, 1.21),
    bank = between(0.23, 0.41);
  const path: Pose[] = [];
  function orbit(
    time: number,
    angle: number,
    r: number,
    y: number,
    roll: number,
    lens: number,
    offset: number,
  ) {
    path.push([time, -sin(angle) * r, y, -cos(angle) * r, angle, atan2(-y - 0.12, r), roll, lens, offset]);
  }
  function look(
    time: number,
    x: number,
    y: number,
    z: number,
    tx: number,
    ty: number,
    tz: number,
    roll: number,
    lens: number,
    offset = 0,
  ) {
    path.push([time, x, y, z, atan2(tx - x, tz - z), atan2(ty - y, hypot(tx - x, tz - z)), roll, lens, offset]);
  }
  orbit(0, stair * swing * 0.63, 3.28, low ? -1.65 : -2.74, -stair * 0.13, 1.22, -0.11);
  orbit(1.96, stair * 0.49, 2.44, -4.1, stair * 0.13, 1.22, -0.065);
  orbit(3.84, stair * 0.2, 0.64, -5.08, stair * 0.18, 1.21, 0);
  // Inside the 0.385-radius handrail. The eye describes a narrow helix
  // around the axis while looking down through several storeys.
  const winding = sign(),
    eccentricity = between(0.086, 0.143);
  for (let i = 0; i < 9; i++) {
    const a = winding * i * 1.41 + stair * 0.57;
    const y = -4.82 + i * 0.803;
    path.push([
      5.32 + i * 1.87,
      eccentricity * cos(a),
      y,
      eccentricity * sin(a),
      0.24 * sin(a * 0.52),
      Math.PI * 0.5 + 0.096 * sin(a),
      stair * 0.32 * cos(0.94 * i) + 0.09 * sin(a),
      1.42 + 0.16 * cos(a * 0.73),
      0,
    ]);
  }
  // Clear the lower lip before levelling out towards the lunar gate.
  path.push([21.92, -stair * 0.13, 2.32, 0.11, 0.06, 0.96, -stair * 0.23, 0.95, 0]);
  path.push([23.56, -0.19, 2.19, 0.66, 0.15, 0.08, -stair * 0.08, 0.86, 0]);

  const endOfShaft = path.length;
  // Reverse dolly around the gate, then dive between the brass rings.
  const pull = random() < 0.52;
  look(9.5, -0.21, 0.28, 0.69, 1, 0.57, 6, -0.1 * gate, 0.97, 0.065 * gate);
  look(
    11.95,
    1 + gate * between(1.6, 2.7),
    pull ? -0.79 : 1.77,
    pull ? 3.15 : 1.44,
    1,
    0.57,
    6,
    bank * gate,
    0.95,
    -0.077 * gate,
  );
  look(14, 1 + 0.39 * gate, pull ? -0.56 : 1.96, pull ? 2.15 : 3.31, 1, 0.57, 6, -0.1 * gate, 1.04);
  look(
    16.35,
    1 - gate * between(1.4, 2.05),
    pull ? 1.63 : -0.54,
    pull ? 2.78 : 3.19,
    1,
    0.57,
    6,
    -gate * bank,
    0.98,
    0.083 * gate,
  );
  look(18.15, 1 - gate * 0.21, 0.53, 4.23, 1, 0.57, 6, gate * 0.12, 0.86);
  look(19.95, 1, 0.48, 6.55, 0.82, 0.27, 9.74, gate * 0.45, 0.76);
  // Cross the strings at changing heights, or track them from the outside.
  look(
    22.2,
    0.22 + harp * between(0.43, 1.2),
    slalom ? 1.12 : -1.02,
    9.63,
    -0.84,
    0.35,
    12.77,
    -harp * bank,
    0.89,
  );
  look(
    24.7,
    -0.68 - harp * (slalom ? 0.89 : 1.63),
    slalom ? between(-1.64, -0.25) : between(-0.1, 1.1),
    12.77,
    -0.09,
    0.36,
    15.26,
    harp * bank,
    0.95,
    0.066 * harp,
  );
  look(27, 0.66 + harp * (slalom ? 0.74 : -0.98), slalom ? 0.93 : 1.53, 15.92, 1.65, 0.27, 18.36, 0.05, 0.83);
  look(
    29.5,
    1.48 - harp * 1.21,
    slalom ? -0.88 : 0.18,
    18.87,
    1.21,
    0.32,
    21.64,
    -harp * bank,
    1.04,
    -0.08 * harp,
  );
  look(32.3, 1.63, 0.22, 22.34, 1.4, -0.96, 38.5, sea * 0.12, 1.13, 0.09 * sea);
  // Skim the crests, or climb for an overhead view before banking away.
  look(
    35.9,
    1.4 + sea * between(3.7, 5.2),
    skim ? 0.71 : -3.67,
    26.9,
    1.42,
    -1.12,
    38.5,
    -sea * bank,
    1.32,
    -0.112 * sea,
  );
  look(39, 1.2 + sea * 1.62, skim ? -1.73 : -1.08, skim ? 28.6 : 31.32, 1.42, -1.12, 38.5, sea * 0.062, 1.07);
  look(
    41.8,
    1.42 - sea * between(2.3, 4.2),
    skim ? -3.85 : 0.48,
    skim ? 32.14 : 30.37,
    1.42,
    -1.12,
    38.5,
    sea * bank,
    0.93,
    0.112 * sea,
  );
  look(44.04, 1.42 - sea * 1.97, -0.41, 34.67, 1.42, -1.12, 38.5, 0.13 * sea, 0.86, 0.11 * sea);
  look(45.83, 1.42 - sea * 1.84, -0.82, 38.46, 0.26, -0.14, 48, -0.25 * sea, 0.85);
  look(48, 0, -2.32, 41.21, 0, 0, 48, 0.08, 1.12, -0.048);
  // Start swinging into the next orbit before the period boundary.
  const next = noise(keyForNextStair) < 0.5 ? -1 : 1;
  orbit(50.14, next * 0.54, 4.52, -1.69, -next * 0.18, 1.33, -0.09);
  path[path.length - 1][3] += worldLength;
  for (const p of path.slice(endOfShaft)) p[0] += shaftDuration;
  // Vary the pacing and framing independently of the direction choices.
  // The smallest gap is 1.47 s so adjacent poses always stay in order.
  for (const pose of path) {
    if (pose[0] !== 0) pose[0] += pose[0] < 24 ? between(-0.16, 0.16) : between(-0.46, 0.46);
    pose[6] += between(-0.09, 0.09);
    pose[7] *= between(0.91, 1.1);
    pose[8] += between(-0.055, 0.055);
  }
  return path;
}
export function createFlight(seed: number) {
  let current = NaN,
    keys: Pose[] = [];
  return (seconds: number, width: number, height: number, unit: number) => {
    const lap = floor(seconds / orbitPeriod);
    const t = seconds - lap * orbitPeriod;
    if (lap !== current) {
      current = lap;
      const segment = (n: number) => choreography(seed + Math.imul(lap + n, 131071));
      const shift = (p: Pose, delta: number): Pose => [
        p[0] + delta * orbitPeriod,
        p[1],
        p[2],
        p[3] + delta * worldLength,
        p[4],
        p[5],
        p[6],
        p[7],
        p[8],
      ];
      keys = [
        shift(segment(-1).at(-1)!, -1),
        ...segment(0),
        ...segment(1)
          .slice(0, 2)
          .map((p) => shift(p, 1)),
      ];
    }
    let i = 1;
    while (keys[i + 1][0] <= t) i++;
    const a = keys[i - 1],
      b = keys[i],
      c = keys[i + 1],
      d = keys[i + 2];
    const dt = c[0] - b[0],
      u = (t - b[0]) / dt;
    const [, x, y, z, yaw, pitch, roll, lens, offset] = b.map((value, j) => {
      const enter = ((c[j] - a[j]) * dt) / (c[0] - a[0]);
      const exit = ((d[j] - value) * dt) / (d[0] - b[0]);
      return value + (c[j] - value) * u * u * (3 - 2 * u) + u * (1 - u) * ((1 - u) * enter - u * exit);
    });
    return projection(width, height, unit, x, y, z, yaw, pitch, roll, lens, offset);
  };
}

export function axialSpeed(options: MoonfallSettings) {
  if (options.camera === 1) return 0;
  return (options.travelDirection ? -1 : 1) * 0.0035 * options.descent;
}

export function createDescent(seed: number, options: MoonfallSettings = defaults) {
  const offset = noise(seed) * Math.PI * 2;
  return (seconds: number, width: number, height: number, unit: number) => {
    const t = Math.max(0, seconds);
    const fixed = options.camera === 1,
      free = options.camera === 2;
    const u = options.intro && !fixed ? Math.min(t / 5.5, 1) : 1;
    const enter = u * u * (3 - 2 * u);
    const sweep = t * options.sweep * 0.011 + offset;
    const radius = free ? 0.00195 * options.eccentricity : 0;
    const x = radius * cos(sweep) * enter;
    const z = -3.55 * (1 - enter) + radius * sin(sweep) * enter;
    const y = (options.intro && !fixed ? -4.2 : -1.82) + t * axialSpeed(options);
    const yaw = free ? options.sway * 0.0013 * sin(sweep) : 0;
    const pitch =
      atan2(3.8, 3.55 * (1 - enter)) +
      (enter * options.tilt * Math.PI) / 180 +
      (free ? options.sway * 0.0012 * cos(sweep) : 0);
    const roll = fixed
      ? 0
      : ((options.roll * Math.PI) / 180) * t + (free ? options.bank * 0.0016 * sin(sweep) : 0);
    const lens = 1.32 * options.zoom * 0.01 * (1 + (free ? options.breath * 0.001 * cos(sweep * 0.72) : 0));
    return projection(width, height, unit, x, y, z, yaw, pitch, roll, lens, 0);
  };
}
function projection(
  width: number,
  height: number,
  unit: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
  pitch: number,
  roll: number,
  lens: number,
  offset: number,
) {
  const cs = cos(yaw),
    sn = sin(yaw),
    k = cos(pitch),
    s = sin(pitch),
    cb = cos(roll),
    sb = sin(roll),
    f = lens * unit;
  const cx = (0.5 + offset) * width,
    cy = height * 0.49;
  function view(X: number, Y: number, Z: number) {
    const dx = X - x,
      dy = Y - y,
      dz = Z - z;
    const side = cs * dx - sn * dz,
      forward = cs * dz + sn * dx;
    const up = k * dy - s * forward,
      depth = s * dy + k * forward;
    return [cb * side - sb * up, sb * side + cb * up, depth];
  }
  function projectView([a, b, depth]: number[]) {
    const scale = f / Math.max(0.09, depth);
    return [cx + a * scale, cy + b * scale, scale, depth];
  }
  function project(X: number, Y: number, Z: number) {
    return projectView(view(X, Y, Z));
  }
  return { x, y, z, yaw, pitch, roll, f, cx, cy, project, view, projectView };
}
export type FlightCamera = ReturnType<ReturnType<typeof createFlight>>;

// Orbit a moving point on the original line of sight. The authored camera
// continues its descent during a drag, and reset rejoins it at song time.
export function moonfallControls(canvas: HTMLCanvasElement) {
  const home = { yaw: 0, tilt: 0, distance: 1, x: 0, y: 0, z: 0 };
  const current = { ...home },
    goal = { ...home };
  const keys = Object.keys(home) as (keyof typeof home)[];
  const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
  const pointers = new Map<number, { x: number; y: number }>();
  const events = new AbortController();
  const options = { signal: events.signal };
  let base: FlightCamera | undefined;
  let panning = false,
    moving = false,
    moved = false,
    last = 0,
    radius = 1.9;

  function wake() {
    if (!moving) last = performance.now() - 16;
    moving = true;
  }
  // Screen-space drag mapped onto the camera's right and down vectors.
  function shift(dx: number, dy: number, distance: number) {
    if (!base) return;
    const yaw = base.yaw + goal.yaw,
      pitch = base.pitch + goal.tilt;
    const scale = (radius * distance) / base.f;
    const side = (cos(base.roll) * dx + sin(base.roll) * dy) * scale;
    const down = (cos(base.roll) * dy - sin(base.roll) * dx) * scale;
    goal.x += cos(yaw) * side - sin(yaw) * sin(pitch) * down;
    goal.y += cos(pitch) * down;
    goal.z -= sin(yaw) * side + cos(yaw) * sin(pitch) * down;
    const factor = Math.max(1, hypot(goal.x, goal.y, goal.z) / 3.5);
    goal.x /= factor;
    goal.y /= factor;
    goal.z /= factor;
  }
  function zoom(x: number, y: number, ratio: number) {
    if (!base) return;
    const bounds = canvas.getBoundingClientRect();
    const distance = clamp(goal.distance * ratio, 0.36, 2.85);
    shift(x - bounds.left - base.cx, y - bounds.top - base.cy, goal.distance - distance);
    goal.distance = distance;
    wake();
  }
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button > 2 || pointers.size >= 2) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      if (!pointers.size) panning = e.button !== 0;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    },
    options,
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      const point = pointers.get(e.pointerId);
      if (!point) return;
      const x = e.clientX,
        y = e.clientY,
        dx = x - point.x,
        dy = y - point.y;
      if (pointers.size === 2) {
        const other = [...pointers.values()].find((p) => p !== point)!;
        const ratio =
          Math.max(1, hypot(point.x - other.x, point.y - other.y)) /
          Math.max(1, hypot(x - other.x, y - other.y));
        shift(-dx * 0.5, -dy * 0.5, goal.distance);
        zoom((x + other.x) * 0.5, (y + other.y) * 0.5, ratio);
      } else if (panning) {
        shift(-dx, -dy, goal.distance);
      } else {
        // Drag the scene with the pointer, matching the other lyric stages:
        // moving right turns the view left so the picture follows the hand.
        goal.yaw += dx * 0.0059;
        goal.tilt = clamp(goal.tilt + dy * 0.004, -1.88, 1.88);
      }
      point.x = x;
      point.y = y;
      wake();
    },
    options,
  );
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    canvas.addEventListener(type, (e) => pointers.delete(e.pointerId), options);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault(), options);
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      const pixels = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
      zoom(e.clientX, e.clientY, Math.exp(e.deltaY * pixels * 0.00142));
    },
    { ...options, passive: false },
  );
  canvas.addEventListener(
    'dblclick',
    (e) => {
      e.preventDefault();
      e.stopPropagation();
      current.yaw -= Math.round(current.yaw / (2 * Math.PI)) * 2 * Math.PI;
      Object.assign(goal, home);
      wake();
    },
    options,
  );
  function cancelDrag() {
    for (const id of pointers.keys()) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    pointers.clear();
  }
  return {
    needsFrame: () => moving,
    get moved() {
      return moved;
    },
    cancelDrag,
    update(camera: FlightCamera, width: number, height: number, unit: number, now: number) {
      base = camera;
      radius = 1.9 + Math.max(0, -base.z - 0.2);
      if (moving) {
        const k = 1 - Math.exp(-Math.max(0, now - last) * 0.012);
        last = now;
        moving = false;
        for (const key of keys) {
          current[key] += (goal[key] - current[key]) * k;
          if (Math.abs(goal[key] - current[key]) < 0.0001) current[key] = goal[key];
          else moving = true;
        }
        moved = keys.some((key) => current[key] !== home[key]);
      }
      if (!moved) return base;
      const yaw = base.yaw + current.yaw,
        pitch = base.pitch + current.tilt;
      const reach = radius * current.distance;
      const x = base.x + current.x + radius * cos(base.pitch) * sin(base.yaw) - reach * cos(pitch) * sin(yaw);
      const y = base.y + current.y + radius * sin(base.pitch) - reach * sin(pitch);
      const z = base.z + current.z + radius * cos(base.pitch) * cos(base.yaw) - reach * cos(pitch) * cos(yaw);
      return projection(width, height, unit, x, y, z, yaw, pitch, base.roll, base.f / unit, 0);
    },
    dispose() {
      events.abort();
      cancelDrag();
    },
  };
}
