import * as THREE from 'three';

// 与樱川放映局的 beginDrag / moveDrag / zoom 共享鼠标灵敏度和时间常数。
// 这里是透视镜头，平移和缩放使用焦点所在的平面，并计入银盘倾角和取景偏移。
export function galaxyCamera(canvas: HTMLCanvasElement, camera: THREE.PerspectiveCamera) {
  const home = {
    yaw: 0,
    pitch: Math.atan2(1.04, 2.54),
    distance: Math.hypot(1.04, 2.54),
    target: new THREE.Vector3(),
  };
  const goal = { ...home, target: home.target.clone() };
  const current = { ...home, target: home.target.clone() };
  const clamp = THREE.MathUtils.clamp;
  const pointers = new Map<number, THREE.Vector2>();
  const right = new THREE.Vector3(),
    up = new THREE.Vector3();
  let roll = 0;
  let pan = false;
  const offset = (pitch: number) => 0.068 + 0.117 * Math.max(0, Math.abs(Math.sin(pitch)) - 0.38);
  const events = new AbortController();
  const options = { signal: events.signal };
  function axes() {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-goal.pitch, goal.yaw, roll, 'YXZ'));
    right.set(1, 0, 0).applyQuaternion(q);
    up.set(0, 1, 0).applyQuaternion(q);
  }
  function shift(dx: number, dy: number, amount: number) {
    axes();
    const factor = (2 * Math.tan((camera.fov * Math.PI) / 360) * amount) / Math.max(1, canvas.clientHeight);
    goal.target
      .addScaledVector(right, dx * factor)
      .addScaledVector(up, -dy * factor)
      .clampLength(0, 3.5);
  }
  function zoom(x: number, y: number, ratio: number) {
    const rect = canvas.getBoundingClientRect();
    const distance = clamp(goal.distance * ratio, 0.73, 10);
    shift(
      x - rect.left - rect.width * 0.5,
      y - rect.top - rect.height * (0.5 - offset(goal.pitch)),
      goal.distance - distance,
    );
    goal.distance = distance;
  }
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button > 2) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      if (!pointers.size) pan = e.button !== 0;
      pointers.set(e.pointerId, new THREE.Vector2(e.clientX, e.clientY));
    },
    options,
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      const last = pointers.get(e.pointerId);
      if (!last) return;
      const x = e.clientX,
        y = e.clientY,
        dx = x - last.x,
        dy = y - last.y;
      if (pointers.size === 2) {
        const other = Array.from(pointers.values()).find((p) => p !== last)!;
        const ratio = last.distanceTo(other) / Math.max(1, Math.hypot(x - other.x, y - other.y));
        shift(-dx * 0.5, -dy * 0.5, goal.distance);
        zoom((x + other.x) * 0.5, (y + other.y) * 0.5, ratio);
      } else if (pan) shift(-dx, -dy, goal.distance);
      else {
        goal.yaw -= dx * 0.0059;
        goal.pitch = clamp(goal.pitch + dy * 0.004, -1.503, 1.503);
      }
      last.set(x, y);
    },
    options,
  );
  const release = (e: PointerEvent) => pointers.delete(e.pointerId);
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    canvas.addEventListener(type, release, options);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault(), options);
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      const units = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
      zoom(e.clientX, e.clientY, Math.exp(e.deltaY * units * 0.00142));
    },
    { ...options, passive: false },
  );
  canvas.addEventListener(
    'dblclick',
    () => {
      goal.yaw = Math.round(current.yaw / (2 * Math.PI)) * 2 * Math.PI;
      goal.pitch = home.pitch;
      goal.target.copy(home.target);
      goal.distance = home.distance;
    },
    options,
  );
  return {
    update(dt: number, inclination: number) {
      roll = (-inclination * Math.PI) / 235;
      const t = dt > 0 ? 1 - Math.exp(-10 * dt) : 1;
      current.target.lerp(goal.target, t);
      for (const k of ['yaw', 'pitch', 'distance'] as const)
        current[k] = THREE.MathUtils.lerp(current[k], goal[k], t);
      camera.rotation.set(-current.pitch, current.yaw, 0, 'YXZ');
      camera.position.set(0, 0, current.distance).applyQuaternion(camera.quaternion).add(current.target);
      const view = camera.view!;
      view.offsetY = view.height * offset(current.pitch);
      camera.updateProjectionMatrix();
      return roll;
    },
    dispose() {
      events.abort();
      pointers.clear();
    },
  };
}
