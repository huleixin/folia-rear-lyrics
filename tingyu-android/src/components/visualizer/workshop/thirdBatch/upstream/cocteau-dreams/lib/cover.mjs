// Cover loading. The image is loaded with CORS first so it can be used as a WebGL texture; if the
// host serves it without CORS it is returned as `tainted` and the mount shows it behind the lights
// with CSS instead (still full quality, just without the shader treatment of the cover itself).
import { extractPalette } from './palette.mjs';

function attempt(doc, url, cors, timeoutMs) {
  return new Promise((resolve) => {
    const img = doc.createElement('img');
    let done = false;
    const finish = (v) => {
      if (done) return;
      done = true;
      clearTimeout(tm);
      img.onload = null;
      img.onerror = null;
      resolve(v);
    };
    const tm = setTimeout(() => finish(null), timeoutMs);
    try { img.decoding = 'async'; } catch { /* stub */ }
    if (cors) img.crossOrigin = 'anonymous';
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = url;
  });
}

/** @returns {Promise<{ img, tainted: boolean } | null>} */
export async function loadCover(doc, url, timeoutMs = 20000) {
  if (!url) return null;
  const a = await attempt(doc, url, true, timeoutMs);
  if (a) return { img: a, tainted: false };
  const b = await attempt(doc, url, false, timeoutMs);
  if (b) return { img: b, tainted: true };
  return null;
}

/** Palette of an untainted image; null when the pixels cannot be read. */
export function paletteFromImage(doc, img) {
  try {
    const c = doc.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, 64, 64);
    const d = g.getImageData(0, 0, 64, 64);
    return extractPalette(d.data, 64, 64, 5);
  } catch {
    return null;
  }
}
