/* Original experiment protocol and clock. No Folia implementation is copied. */
(function (root) {
  'use strict';
  function crc32(bytes) {
    let c = -1;
    for (const b of bytes) { c ^= b; for (let i = 0; i < 8; i++) c = (c >>> 1) ^ ((c & 1) ? 0xedb88320 : 0); }
    return (c ^ -1) >>> 0;
  }
  function bytes64(s) { const t = atob(s); return Uint8Array.from(t, c => c.charCodeAt(0)); }
  function decode(s) { return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes64(s))); }
  async function unpack(parts, meta) {
    if (parts.length !== meta.chunks || parts.some(p => !(p instanceof Uint8Array))) throw Error('missing chunks');
    let n = parts.reduce((s, p) => s + p.length, 0), wire = new Uint8Array(n), offset = 0;
    for (const p of parts) { wire.set(p, offset); offset += p.length; }
    if (n !== meta.wireBytes || crc32(wire) !== meta.wireCrc32) throw Error('wire CRC/length mismatch');
    let raw = wire;
    if (meta.encoding === 'gzip') {
      if (typeof DecompressionStream !== 'function') throw Error('gzip decoder unavailable; identity chunks remain supported');
      raw = new Uint8Array(await new Response(new Blob([wire]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    }
    if (raw.length !== meta.rawBytes || crc32(raw) !== meta.crc32) throw Error('raw CRC/length mismatch');
    if (root.crypto?.subtle && meta.sha256) {
      const h = [...new Uint8Array(await root.crypto.subtle.digest('SHA-256', raw))].map(x => x.toString(16).padStart(2, '0')).join('');
      if (h !== meta.sha256) throw Error('SHA256 mismatch');
    }
    return raw;
  }
  class Clock {
    constructor(now = () => performance.now()) { this.now = now; this.sample = null; this.anchor = 0; this.base = 0; this.holdMs = 0; this.errorMs = null; this.retired = new Set(); }
    accept(s, wall = Date.now()) {
      if (!s || !Number.isFinite(s.positionMs) || !Number.isFinite(s.durationMs) || !Number.isFinite(s.serverWallMs) || !Number.isFinite(s.generation) || !Number.isFinite(s.revision)) throw Error('invalid snapshot');
      const old = this.sample, identity = s.session;
      if (this.retired.has(identity)) return false;
      if (old && old.session === identity && (s.generation < old.generation || s.revision < old.revision || (s.revision === old.revision && s.serverElapsedMs < old.serverElapsedMs))) return false;
      if (old && old.session !== identity) { this.retired.add(old.session); if (this.retired.size > 16) this.retired.delete(this.retired.values().next().value); }
      const age = wall - s.serverWallMs;
      if (age < -1000 || age > 5000) throw Error('snapshot wall clock stale/skew; retry');
      const target = Math.max(0, Math.min(s.durationMs, s.positionMs + (s.playing ? Math.max(0, age) * s.rate : 0)));
      const same = old && old.session === s.session && old.generation === s.generation && old.discontinuity === s.discontinuity && old.playing === s.playing && old.rate === s.rate;
      const previous = this.at(); this.errorMs = same ? target - previous : null;
      // Smooth tiny calibration deltas; explicit seeks may legitimately move backwards.
      if(same && s.playing) {
        const correction = Math.abs(this.errorMs)<120 ? this.errorMs*.2 : this.errorMs;
        // Absorb a negative calibration by briefly holding; only an explicit seek may rewind.
        this.base=previous+Math.max(0,correction);this.holdMs=Math.max(0,-correction)/s.rate;
      } else { this.base=target;this.holdMs=0; }
      this.anchor = this.now(); this.sample = s; return true;
    }
    at() { const s = this.sample; return s ? Math.max(0, Math.min(s.durationMs, this.base + (s.playing ? Math.max(0, this.now() - this.anchor - this.holdMs) * s.rate : 0))) : 0; }
    invalidate() { this.sample = null; this.errorMs = null; }
  }
  class Assembly {
    constructor(key) { this.key = key; this.parts = []; this.meta = null; }
    add(p) {
      if (this.meta && (p.sha256 !== this.meta.sha256 || p.chunks !== this.meta.chunks || p.encoding !== this.meta.encoding || p.rawBytes !== this.meta.rawBytes || p.wireCrc32 !== this.meta.wireCrc32)) throw Error('mixed payload');
      if (!Number.isInteger(p.chunk) || p.chunk < 0 || p.chunk >= p.chunks || p.chunks > (this.key.startsWith('/standby?') ? 512 : 256)) throw Error('invalid chunk');
      if (this.parts[p.chunk]) throw Error('duplicate chunk');
      this.meta = p; this.parts[p.chunk] = bytes64(p.data);
    }
    finish() { return unpack(Array.from({length: this.meta?.chunks || 0}, (_, i) => this.parts[i]), this.meta); }
  }
  const api = {crc32, bytes64, decode, unpack, Clock, Assembly}; root.ThemeCore = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
