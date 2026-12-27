// Minimal DOM / GL / Folium stand-ins so the mod can be exercised under plain Node.
export function makeGL({ failCompile = false } = {}) {
  const calls = [];
  const base = {
    FRAMEBUFFER_COMPLETE: 36053, COMPILE_STATUS: 35713, LINK_STATUS: 35714, MAX_TEXTURE_SIZE: 3379,
    ALIASED_POINT_SIZE_RANGE: 33901, UNMASKED_RENDERER_WEBGL: 37446,
    getShaderParameter: () => !failCompile, getProgramParameter: () => true,
    getShaderInfoLog: () => (failCompile ? "0:1: 'x' : syntax error" : ''), getProgramInfoLog: () => '',
    checkFramebufferStatus: () => 36053,
    getParameter: (p) => (p === 33901 ? new Float32Array([1, 256]) : p === 3379 ? 8192 : 'stub-gpu'),
    getExtension: () => ({}),
    getUniformLocation: (_p, n) => ({ name: n }),
    createShader: () => ({}), createProgram: () => ({}), createTexture: () => ({}), createBuffer: () => ({}),
    createFramebuffer: () => ({}), createVertexArray: () => ({}),
  };
  const gl = new Proxy(base, {
    get(t, p) {
      if (p in t) return t[p];
      if (typeof p === 'string' && /^[A-Z0-9_]+$/.test(p)) return 1;
      return (...a) => { calls.push([p, ...a]); };
    },
  });
  gl.calls = calls;
  return gl;
}

export function makeDoc(opts = {}) {
  const gl = opts.gl ?? makeGL(opts);
  const texts = [];
  const el = (tag) => {
    const e = {
      tag, style: {}, dataset:{}, children: [], width: 300, height: 150, ownerDocument: null,
      appendChild(c) { this.children.push(c); return c; },
      replaceChildren() { this.children = []; }, remove() { this.removed = true; },
      addEventListener() {}, removeEventListener() {},
      setAttribute() {}, removeAttribute() {},
    };
    e.ownerDocument = doc;
    if (tag === 'canvas') {
      e.getContext = (kind) => {
        if (kind === 'webgl2') return gl;
        const g = {
          fillRect() {}, translate() {}, rotate() {}, setTransform() {}, createRadialGradient: () => ({ addColorStop() {} }), drawImage() {}, measureText: (t) => ({ width: t.length * 20 }),
          fillText(t, x, y) { texts.push({ t, x, y, font: this.font }); },
          getImageData: (x, y, w, h) => {
            const d = new Uint8ClampedArray(w * h * 4);
            // a solid block with word index 1 in the middle so targets exist
            for (let py = Math.floor(h * 0.4); py < h * 0.6; py++) for (let px = Math.floor(w * 0.3); px < w * 0.7; px++) {
              const o = (py * w + px) * 4; d[o] = 255; d[o + 1] = px < w / 2 ? 0 : 1; d[o + 3] = 255;
            }
            return { data: d };
          },
        };
        return g;
      };
    }
    if (tag === 'img') setTimeout(() => e.onload && e.onload(), 0);
    return e;
  };
  const doc = { createElement: el, defaultView: { devicePixelRatio: 1, performance: { now: () => Date.now() } }, fonts: null };
  return { doc, gl, texts };
}

export function makeCtx(doc, over = {}) {
  const frameFns = []; const changeFns = []; const resizeFns = [];
  const line = (text, s, e) => ({
    fullText: text, startTime: s, endTime: e, renderHints: { renderEndTime: e },
    words: text.split(' ').map((w, i, a) => ({ text: i < a.length - 1 ? w + ' ' : w, startTime: s + i, endTime: s + i + 1 })),
  });
  const ctx = {
    lines: [line('Heaven or Las Vegas', 0, 4), line('Fallen from the sky', 5, 8)],
    song: { id: 's1' }, staticMode: false, staticLineIndex: null, seed: 'seed1', isPreview: false,
    lyricTime: { get: () => ctx._t },
    _t: 1, _idx: 0, _paused: false, _cover: 'https://x/cover.jpg',
    getDuration: () => 200, getLineIndex: () => ctx._idx, isPaused: () => ctx._paused,
    getTheme: () => ({ name: 't', isDaylight: false }), getSubtitleTheme: () => ({}),
    getCoverUrl: () => ctx._cover, getDisplay: () => ({ showText: true, lyricsFontScale: 1 }),
    getSettings: () => ({}), getSurface: () => ({ transparent: false, hostBackground: false, dprLimit:1 }),
    audio: { getPower: () => 0.3, getBands: () => ({ bass: 0.4, lowMid: 0.3, mid: 0.3, vocal: 0.3, treble: 0.2 }), getSpectrum: () => null },
    onChange: (f) => { changeFns.push(f); return () => {}; },
    onFrame: (f) => { frameFns.push(f); return () => {}; },
    onResize: (f) => { resizeFns.push(f); return () => {}; },
    every: () => () => {}, onDispose() {}, onLyricTime: () => () => {},
    ...over,
  };
  ctx.frameFns = frameFns; ctx.resizeFns = resizeFns; ctx.changeFns = changeFns;
  return ctx;
}

export function makeFolium(extra = {}) {
  const reg = { visualizers: [], commands: [] };
  const logs = { warn: [], error: [], info: [] };
  const folium = {
    env: { context: 'main' },
    registries: {
      visualizers: { register: (d) => { reg.visualizers.push(d); return { id: d.id, unregister() {} }; } },
      commands: { register: (d) => { reg.commands.push(d); return { id: d.id, unregister() {} }; } },
    },
    theme: { resolveFontStack: () => 'serif', resolveFontWeight: () => 500 },
    log: { warn: (m) => logs.warn.push(m), error: (m) => logs.error.push(m), info: (m) => logs.info.push(m) },
    storage: { get: async () => undefined, set: async () => {}, delete: async () => {} },
    ui: { pickFile: async () => null, restoreFile: async () => null },
    ...extra,
  };
  return { folium, reg, logs };
}

export const tick = (ctx, n = 3, step = 16) => {
  ctx.resizeFns.forEach((f) => f({ width: 1280, height: 720 }));
  for (let i = 0; i < n; i++) ctx.frameFns.forEach((f) => f(1000 + i * step));
};
