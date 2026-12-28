// Transparent 800 × 300 skyline plates are rasterized only on world or theme changes.
export function layer() {
  const canvas = document.createElement('canvas');
  canvas.width = 1600;
  canvas.height = 600;
  const p = canvas.getContext('2d');
  p.scale(2, 2);
  return p;
}

export function halo(p, x, y, radius, color) {
  const gradient = p.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, color);
  gradient.addColorStop(1, color.slice(0, 7) + '00');
  p.fillStyle = gradient;
  p.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

export function polygon(p, color, ...points) {
  p.fillStyle = color;
  p.beginPath();
  for (let i = 0; i < points.length; i += 2) p.lineTo(points[i], points[i + 1]);
  p.fill();
}

export function disk(p, x, y, r, color) {
  p.fillStyle = color;
  p.beginPath();
  p.arc(x, y, r, 0, Math.PI * 2);
  p.fill();
}

export function finish(p) {
  p.globalCompositeOperation = 'destination-in';
  const vertical = p.createLinearGradient(0, 0, 0, 300);
  for (const [at, alpha] of [[0, 0], [0.1, 1], [0.62, 1], [0.76, 0.47], [0.93, 0]]) vertical.addColorStop(at, `rgba(0,0,0,${alpha})`);
  p.fillStyle = vertical;
  p.fillRect(0, 0, 800, 300);
  const edge = p.createLinearGradient(0, 0, 800, 0);
  edge.addColorStop(0, 'transparent');
  edge.addColorStop(0.3, '#000');
  edge.addColorStop(0.83, '#000');
  edge.addColorStop(1, 'transparent');
  p.fillStyle = edge;
  p.fillRect(0, 0, 800, 300);
  return p.canvas;
}

export function paintPanorama(p, world, size, frost = 0) {
  const { width: w, height: h, narrow } = size;
  const top = h * 0.028;
  const width = Math.min(w * (narrow ? 0.99 : 0.72), h * (narrow ? 0.53 : 0.835));
  if (width <= 0) return;
  const left = w * (narrow ? 0.5 : 0.68) - width * 0.5;
  p.globalAlpha = 0.95 - frost * 0.22;
  p.drawImage(world.city, left, top, width, width * 0.375);
  if (world.lights) {
    p.globalAlpha = 1 - frost * 0.92;
    p.drawImage(world.lights, left, top, width, width * 0.375);
  }
}
