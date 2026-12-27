// Cocteau Dreams WebGL2 renderer. Three passes per frame:
//   1. advect  : trail A -> trail B (fluid warp + decay)                       [half-float FBO]
//   2. points  : every light particle added into trail B (additive long exposure)
//   3. composite: backdrop (cover layers, biofilm, spectrals) + trails
//                 + 3D lyric text condensing out of the trails + grain -> screen
// The renderer owns every GL object it creates and frees them all in dispose(). Buffers are
// allocated once and reused across frames (no per-frame GC churn).
import { FRAG_ADVECT, FRAG_COMPOSITE, FRAG_POINT, VERT_FULL, VERT_POINT, UNIFORMS } from './shaders.mjs';
import { STRIDE } from './sim.mjs';

export class ShaderError extends Error {}

function compile(gl, type, src, label) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s) || '(no log)';
    gl.deleteShader(s);
    throw new ShaderError(`${label}: ${log}`);
  }
  return s;
}

function program(gl, vsSrc, fsSrc, label, attribs) {
  const vs = compile(gl, gl.VERTEX_SHADER, vsSrc, `${label}.vert`);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fsSrc, `${label}.frag`);
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  if (attribs) attribs.forEach((name, i) => gl.bindAttribLocation(p, i, name));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p) || '(no log)';
    gl.deleteProgram(p);
    throw new ShaderError(`${label}: link failed: ${log}`);
  }
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  return p;
}

export class CocteauRenderer {
  /**
   * @param canvas HTMLCanvasElement
   * @param opts { maxParticles }
   */
  constructor(canvas, opts = {}) {
    this.canvas = canvas;
    this._statBuf = null;
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('webgl2-unavailable');
    this.gl = gl;
    this.lost = false;
    this.unknownUniforms = new Set();
    this.extF = gl.getExtension('EXT_color_buffer_float');
    this.extHF = gl.getExtension('EXT_color_buffer_half_float');
    this.extAniso = gl.getExtension('EXT_texture_filter_anisotropic');
    this.extLose = gl.getExtension('WEBGL_lose_context');
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    this.gpu = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'unknown';
    const pr = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE);
    this.maxPoint = Math.max(8, Math.min(256, pr && pr[1] ? pr[1] : 64));
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;

    this.progAdvect = program(gl, VERT_FULL, FRAG_ADVECT, 'advect');
    this.progPoint = program(gl, VERT_POINT, FRAG_POINT, 'points', ['aPos', 'aSize', 'aCol']);
    this.progComp = program(gl, VERT_FULL, FRAG_COMPOSITE, 'composite');
    this.locs = {
      advect: this._locs(this.progAdvect, UNIFORMS.advect),
      point: this._locs(this.progPoint, UNIFORMS.point),
      composite: this._locs(this.progComp, UNIFORMS.composite),
    };

    this.vaoEmpty = gl.createVertexArray();
    this.vaoPoints = gl.createVertexArray();
    this.pointBuf = gl.createBuffer();
    this.pointCap = 0;
    this.setParticleCapacity(opts.maxParticles || 8000);

    // textures: cover, mask slots, word timings
    this.texCover = this._tex2d(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.MIRRORED_REPEAT);
    this.coverInfo = { w: 1, h: 1, has: false };
    this._uploadPixel(this.texCover, [0, 0, 0, 255]);
    this.texMask = [this._tex2d(gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE), this._tex2d(gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE)];
    this.maskOn = [false, false];
    this.maskTexel = [1 / 1024, 1 / 576];
    this.texTimes = this._tex2d(gl.NEAREST, gl.NEAREST, gl.CLAMP_TO_EDGE);
    this.times = new Float32Array(256 * 2 * 2);
    this._uploadTimes();

    this.trail = null;
    this.trailInfo = { w: 0, h: 0, format: 'none' };
    this.ti = 0;
    this.cssWidth = 1;
    this.pal = new Float32Array(15);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);

    this._onLost = (e) => { e.preventDefault(); this.lost = true; };
    canvas.addEventListener?.('webglcontextlost', this._onLost, false);
  }

  _locs(prog, names) {
    const gl = this.gl;
    const o = {};
    for (const n of names) o[n] = gl.getUniformLocation(prog, n);
    return o;
  }

  _tex2d(min, mag, wrap) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  }

  _uploadPixel(tex, rgba) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
  }

  _uploadTimes() {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texTimes);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG32F, 256, 2, 0, gl.RG, gl.FLOAT, this.times);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  }

  // ------------------------------------------------------------------ public setup API

  setParticleCapacity(n) {
    const gl = this.gl;
    this.pointCap = Math.max(1, Math.floor(n));
    this.pointData = new Float32Array(this.pointCap * STRIDE);
    gl.bindVertexArray(this.vaoPoints);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.pointData.byteLength, gl.DYNAMIC_DRAW);
    const bytes = STRIDE * 4;
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, bytes, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 1, gl.FLOAT, false, bytes, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, bytes, 12);
    gl.bindVertexArray(null);
  }

  /** Uploads the cover at its native resolution (downscaled only if the GPU cannot hold it). Null = no cover. */
  setCover(source) {
    const gl = this.gl;
    if (!source) {
      this.coverInfo = { w: 1, h: 1, has: false };
      this._uploadPixel(this.texCover, [0, 0, 0, 255]);
      return this.coverInfo;
    }
    const w = source.naturalWidth || source.videoWidth || source.width;
    const h = source.naturalHeight || source.videoHeight || source.height;
    let src = source;
    let uw = w;
    let uh = h;
    if (Math.max(w, h) > this.maxTex) {
      const k = this.maxTex / Math.max(w, h);
      uw = Math.max(1, Math.floor(w * k));
      uh = Math.max(1, Math.floor(h * k));
      const c = this.canvas.ownerDocument.createElement('canvas');
      c.width = uw; c.height = uh;
      c.getContext('2d').drawImage(source, 0, 0, uw, uh);
      src = c;
    }
    gl.bindTexture(gl.TEXTURE_2D, this.texCover);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src); // throws SecurityError for tainted images
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (this.extAniso) {
      const max = gl.getParameter(this.extAniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
      gl.texParameterf(gl.TEXTURE_2D, this.extAniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, max));
    }
    this.coverInfo = { w, h, uploadW: uw, uploadH: uh, has: true };
    return this.coverInfo;
  }

  _uploadMask(slot, canvas) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.texMask[slot]);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    this.maskTexel = [1 / canvas.width, 1 / canvas.height];
  }

  /**
   * Pushes a new current lyric mask: the previous current becomes the outgoing slot (1).
   * `canvas` null = the current line is empty (the old one just becomes the outgoing slot).
   * `times`: Float32Array(512) [start, end] per word index.
   */
  pushMask(canvas, times) {
    [this.texMask[0], this.texMask[1]] = [this.texMask[1], this.texMask[0]];
    this.maskOn[1] = this.maskOn[0];
    this.times.copyWithin(512, 0, 512);
    if (canvas) {
      this._uploadMask(0, canvas);
      this.times.set(times.subarray(0, 512), 0);
      this.maskOn[0] = true;
    } else {
      this.maskOn[0] = false;
    }
    this._uploadTimes();
  }

  /** Re-renders the current mask in place (resize, font or size change); the outgoing slot is untouched. */
  replaceMask(canvas, times) {
    if (canvas) {
      this._uploadMask(0, canvas);
      this.times.set(times.subarray(0, 512), 0);
      this.maskOn[0] = true;
    } else {
      this.maskOn[0] = false;
    }
    this._uploadTimes();
  }

  clearOutgoing() { this.maskOn[1] = false; }

  /** Sizes the canvas (device pixels) and the trail buffers. */
  resize(widthPx, heightPx, cssWidth, trailScale) {
    const gl = this.gl;
    widthPx = Math.max(2, Math.floor(widthPx));
    heightPx = Math.max(2, Math.floor(heightPx));
    this.cssWidth = Math.max(1, cssWidth);
    const lim = Math.min(this.maxTex, 8192);
    const k = Math.min(1, lim / Math.max(widthPx, heightPx));
    widthPx = Math.max(2, Math.floor(widthPx * k));
    heightPx = Math.max(2, Math.floor(heightPx * k));
    if (this.canvas.width !== widthPx) this.canvas.width = widthPx;
    if (this.canvas.height !== heightPx) this.canvas.height = heightPx;
    const tw = Math.max(16, Math.floor(widthPx * trailScale));
    const th = Math.max(16, Math.floor(heightPx * trailScale));
    if (!this.trail || this.trailInfo.w !== tw || this.trailInfo.h !== th) this._makeTrail(tw, th);
    this.pxScale = widthPx / this.cssWidth;
  }

  _makeTrail(w, h) {
    const gl = this.gl;
    if (this.trail) for (const t of this.trail) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
    const attempts = [];
    if (this.extF || this.extHF) attempts.push({ internal: gl.RGBA16F, type: gl.HALF_FLOAT, name: 'RGBA16F' });
    attempts.push({ internal: gl.RGBA8, type: gl.UNSIGNED_BYTE, name: 'RGBA8' });
    for (const a of attempts) {
      const pair = [0, 1].map(() => {
        const tex = this._tex2d(gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, a.internal, w, h, 0, gl.RGBA, a.type, null);
        const fbo = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        return { tex, fbo, ok: gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE };
      });
      if (pair.every((p) => p.ok)) {
        this.trail = pair;
        this.trailInfo = { w, h, format: a.name };
        break;
      }
      for (const p of pair) { gl.deleteTexture(p.tex); gl.deleteFramebuffer(p.fbo); }
    }
    if (!this.trail) throw new Error('no-renderable-trail-format');
    for (const t of this.trail) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.ti = 0;
  }

  clearTrails() {
    const gl = this.gl;
    if (!this.trail) return;
    for (const t of this.trail) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ------------------------------------------------------------------ uniform helpers

  _u(set, name) {
    const l = this.locs[set][name];
    if (l === undefined) this.unknownUniforms.add(`${set}.${name}`);
    return l ?? null;
  }
  _f(set, name, v) { this.gl.uniform1f(this._u(set, name), v); }
  _i(set, name, v) { this.gl.uniform1i(this._u(set, name), v); }
  _2(set, name, a, b) { this.gl.uniform2f(this._u(set, name), a, b); }

  // ------------------------------------------------------------------ frame

  /** frame.particles: Float32Array already filled by ParticleSystem.write; frame.particleCount */
  stepTrails(frame) {
    if (this.lost || !this.trail || !(frame.dt > 0)) return;
    const gl = this.gl;
    const read = this.trail[this.ti];
    const write = this.trail[1 - this.ti];
    const tw = this.trailInfo.w;
    const th = this.trailInfo.h;
    gl.bindFramebuffer(gl.FRAMEBUFFER, write.fbo);
    gl.viewport(0, 0, tw, th);
    gl.disable(gl.BLEND);
    gl.useProgram(this.progAdvect);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, read.tex);
    this._i('advect', 'uPrev', 1);
    this._2('advect', 'uTexel', 1 / tw, 1 / th);
    this._f('advect', 'uDecay', Math.pow(0.5, frame.dt / Math.max(0.05, frame.decayHalfLife)));
    this._f('advect', 'uStep', frame.dt * 60);
    this._f('advect', 'uTime', frame.time);
    this._f('advect', 'uFlow', frame.flow);
    this._f('advect', 'uZoom', frame.trailZoom);
    this._f('advect', 'uBass', frame.bass);
    gl.bindVertexArray(this.vaoEmpty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    const n = Math.min(frame.particleCount, this.pointCap);
    if (n > 0) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.progPoint);
      this._f('point', 'uPx', tw / this.cssWidth);
      this._f('point', 'uMaxPoint', this.maxPoint);
      gl.bindVertexArray(this.vaoPoints);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.pointBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, frame.particles.subarray(0, n * STRIDE));
      gl.drawArrays(gl.POINTS, 0, n);
      gl.disable(gl.BLEND);
    }
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.ti = 1 - this.ti;
  }

  composite(frame) {
    if (this.lost || !this.trail) return;
    const gl = this.gl;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, cw, ch);
    gl.disable(gl.BLEND);
    gl.useProgram(this.progComp);
    const S = 'composite';
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texCover);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.trail[this.ti].tex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.texMask[0]);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.texMask[1]);
    gl.activeTexture(gl.TEXTURE4);
    gl.bindTexture(gl.TEXTURE_2D, this.texTimes);
    this._i(S, 'uCover', 0);
    this._i(S, 'uTrail', 1);
    this._i(S, 'uMask0', 2);
    this._i(S, 'uMask1', 3);
    this._i(S, 'uTimes', 4);

    const sc = frame.scene;
    const reading=frame.readingRect ?? [0,0,1,1];
    gl.uniform4fv(this._u(S,'uReadingRect'),reading);
    this._f(S,'uTextAsp',cw*reading[2]/(ch*reading[3]));
    this._2(S, 'uRes', cw, ch);
    this._2(S, 'uTrailTexel', 1 / this.trailInfo.w, 1 / this.trailInfo.h);
    this._2(S, 'uMaskTexel', this.maskTexel[0], this.maskTexel[1]);
    this._2(S, 'uCam', frame.cam[0], frame.cam[1]);
    this._2(S, 'uTextOff', frame.textOffX, -frame.textOffY); // shader y points up
    this._2(S, 'uTilt', frame.tiltX, -frame.tiltY);
    this._2(S, 'uExtDir', frame.extDirX, -frame.extDirY);
    gl.uniform3fv(this._u(S, 'uPal'), frame.palette);
    gl.uniform3fv(this._u(S, 'uBalls'), frame.balls);
    this._i(S, 'uBallCount', frame.ballCount);

    this._f(S, 'uAsp', cw / ch);
    this._f(S, 'uCA', this.coverInfo.w / Math.max(1, this.coverInfo.h));
    this._f(S, 'uFit', frame.fit);
    this._f(S, 'uHasCover', this.coverInfo.has ? 1 : 0);
    this._f(S, 'uTime', frame.time);
    this._f(S, 'uLyric', frame.lyric);
    this._f(S, 'uTransparent', frame.transparent ? 1 : 0);
    this._f(S,'uHostLight',frame.hostLight?1:0);
    gl.uniform3fv(this._u(S,'uHostInk'),frame.hostInk??[.14,.11,.19]);
    this._f(S, 'uBright', frame.brightness);
    this._f(S, 'uBass', frame.bass);
    this._f(S, 'uMid', frame.mid);
    this._f(S, 'uBeat', frame.beat);
    this._f(S, 'uEnergy', frame.energy);
    this._f(S, 'uWarp', sc.warp);
    this._f(S, 'uHalf', sc.half);
    this._f(S, 'uHalfCell', frame.halfCell * (cw / this.cssWidth));
    this._f(S, 'uMeta', sc.meta);
    this._f(S, 'uGhost', sc.ghost);
    this._f(S, 'uHue', sc.hue);
    this._f(S, 'uZoom', sc.zoom);
    this._f(S, 'uGrain', frame.grain);
    this._f(S, 'uBloom', frame.bloom);
    this._f(S, 'uTrailGain', frame.trailGain);
    this._f(S, 'uDepthLayers', frame.depthLayers);
    this._f(S, 'uExtrude', frame.extrude);
    this._f(S, 'uTextScale', frame.textScale);
    this._f(S, 'uMask0On', frame.mask0On && this.maskOn[0] ? 1 : 0);
    this._f(S, 'uMask1On', frame.mask1On && this.maskOn[1] ? 1 : 0);
    this._f(S, 'uOut0', frame.out0);
    this._f(S, 'uOut1', frame.out1);
    this._f(S, 'uGlow0', frame.glow0);
    this._f(S, 'uGlow1', frame.glow1);
    this._2(S, 'uPivot', frame.pivotX ?? 0.5, frame.pivotY ?? 0.5);
    this._f(S, 'uAcid', frame.acid);
    this._f(S, 'uBandMix', frame.bandMix ?? 0.75);
    this._f(S, 'uShard', frame.shard ?? 1);
    this._f(S, 'uRibbon', frame.ribbons ?? 1);
    this._f(S, 'uRibbonMatch', frame.ribbonMatch ?? 0);
    this._f(S, 'uLyricFluid', frame.lyricFluid);
    this._f(S, 'uLyricBlend', frame.lyricBlend);
    this._f(S, 'uBlob', frame.blob);
    this._f(S, 'uZoomBoost', frame.zoomBoost);

    gl.bindVertexArray(this.vaoEmpty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
  }

  /**
   * Measures the picture that was just composited: mean luma (0..1, premultiplied) and mean alpha of a
   * 4-pixel border ring. Call right after composite(), before the frame is presented.
   */
  borderStats() {
    const gl = this.gl;
    const w = this.canvas.width;
    const h = this.canvas.height;
    const t = 4;
    const strips = [[0, 0, w, t], [0, h - t, w, t], [0, 0, t, h], [w - t, 0, t, h]];
    // One reusable scratch buffer instead of four fresh allocations per readback.
    const need = Math.max(w * t, t * h) * 4;
    const buf = this._statBuf && this._statBuf.length >= need ? this._statBuf : (this._statBuf = new Uint8Array(need));
    let luma = 0; let alpha = 0; let n = 0;
    for (const [x, y, sw, sh] of strips) {
      const len = sw * sh * 4;
      gl.readPixels(x, y, sw, sh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      for (let i = 0; i < len; i += 4) {
        luma += (0.299 * buf[i] + 0.587 * buf[i + 1] + 0.114 * buf[i + 2]) / 255;
        alpha += buf[i + 3] / 255;
        n++;
      }
    }
    return { luma: luma / Math.max(1, n), alpha: alpha / Math.max(1, n) };
  }

  info() {
    return {
      gpu: this.gpu,
      trail: `${this.trailInfo.w}x${this.trailInfo.h} ${this.trailInfo.format}`,
      canvas: `${this.canvas.width}x${this.canvas.height}`,
      cover: this.coverInfo.has ? `${this.coverInfo.w}x${this.coverInfo.h}` : 'none',
      maxPoint: this.maxPoint,
    };
  }

  dispose() {
    const gl = this.gl;
    this.canvas.removeEventListener?.('webglcontextlost', this._onLost, false);
    try {
      if (this.trail) for (const t of this.trail) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fbo); }
      [this.texCover, this.texTimes, ...this.texMask].forEach((t) => gl.deleteTexture(t));
      gl.deleteBuffer(this.pointBuf);
      gl.deleteVertexArray(this.vaoEmpty);
      gl.deleteVertexArray(this.vaoPoints);
      [this.progAdvect, this.progPoint, this.progComp].forEach((p) => gl.deleteProgram(p));
      this.extLose?.loseContext();
    } catch { /* already gone */ }
  }
}
