/* Shared by the crop editor and the embedded MAML renderer. Fractions describe travel
   through the overflow after aspect-fill, so different viewport densities crop alike. */
class StandbySurface {
  constructor(root, spec, poster, editable = false, onFrame = null, onPoster = null) {
    this.root = root;
    this.aod = false;
    this.running = true;
    this.onFrame = onFrame;
    this.spec = {...spec};
    root.style.cssText += ';overflow:hidden;position:relative;touch-action:none' + (editable ? ';background:#000' : '');
    this.photo = document.createElement('img');
    this.photo.draggable = false;
    this.photo.onload = onPoster;
    this.photo.src = poster;
    root.append(this.photo);
    this.observer = new ResizeObserver(() => this.layout());
    this.observer.observe(root);
    if (editable) this.enableGestures();
    this.layout();
  }
  layout() {
    const {root, spec} = this;
    const scale = Math.max(root.clientWidth / spec.width, root.clientHeight / spec.height) * spec.zoom;
    const w = spec.width * scale, h = spec.height * scale;
    const left = (root.clientWidth - w) * spec.x, top = (root.clientHeight - h) * spec.y;
    this.bounds = {w,h,left,top};
    for (const el of [this.photo,this.motion]) if (el)
      Object.assign(el.style,{position:'absolute',maxWidth:'none',maxHeight:'none',width:w+'px',height:h+'px',left:left+'px',top:top+'px',pointerEvents:'none'});
  }
  enableGestures() {
    const points = new Map();
    const clamp = (v,min,max) => Math.max(min,Math.min(max,v));
    const geometry = () => {
      const [a,b] = points.values();
      return b ? [(a[0]+b[0])/2,(a[1]+b[1])/2,Math.max(1,Math.hypot(a[0]-b[0],a[1]-b[1]))] : [...a,1];
    };
    const locate = e => {const r=this.root.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];};
    this.root.onpointerdown = e => {this.root.setPointerCapture(e.pointerId);points.set(e.pointerId,locate(e));};
    this.root.onpointerup = this.root.onpointercancel = e => points.delete(e.pointerId);
    this.root.onpointermove = e => {
      if (!points.has(e.pointerId)) return;
      const before=geometry(), old=this.bounds;
      points.set(e.pointerId,locate(e));
      const after=geometry(), prev=this.spec.zoom;
      this.spec.zoom=clamp(prev*after[2]/before[2],1,5);
      const ratio=this.spec.zoom/prev;
      const travelX=old.w*ratio-this.root.clientWidth, travelY=old.h*ratio-this.root.clientHeight;
      this.spec.x=travelX>0?clamp(((before[0]-old.left)*ratio-after[0])/travelX,0,1):0.5;
      this.spec.y=travelY>0?clamp(((before[1]-old.top)*ratio-after[1])/travelY,0,1):0.5;
      this.layout();
    };
  }
  crop(){const {x,y,zoom}=this.spec;return {x,y,zoom};}
  stop() {
    const el = this.motion;
    if (!el) return;
    this.motion = null;
    this.motionUrl = null;
    if (this.decoder) {
      const video = this.decoder;
      this.cancelFrame();
      this.decoder = null;
      this.scheduleFrame = null;
      this.drawFrame = null;
      video.onloadeddata = video.ontimeupdate = video.onplaying = video.onended = video.onerror = null;
      video.pause();
      video.removeAttribute('src');
      video.load();
      video.remove();
    }
    el.onerror = el.onload = null;
    el.removeAttribute('src');
    el.remove();
  }
  cancelFrame() {
    if (this.frameId != null) this.decoder?.cancelVideoFrameCallback?.(this.frameId);
    this.frameId = null;
  }
  startVideo() {
    const decoder = this.decoder;
    if (!decoder || this.ended) return;
    this.scheduleFrame?.();
    decoder.play().catch(error => {
      if (this.decoder === decoder && this.running && error.name !== 'AbortError') this.failMotion(error.name || 'play');
    });
  }
  setPlayback(aod, running) {
    running = running && !aod;
    if (running === this.running) return;
    this.running = running;
    if (this.decoder) {
      if (running) {
        this.drawFrame?.();
        this.startVideo();
      } else {
        this.cancelFrame();
        this.decoder.pause();
        this.motion.hidden = true;
      }
    } else if (this.motion) {
      if (running) this.motion.src = this.motionUrl;
      else {
        this.motion.hidden = true;
        this.motion.removeAttribute('src');
      }
    }
  }
  failMotion(reason) {
    this.stop();
    this.onError?.(reason);
  }
  hasVideoProgress() {
    return this.videoAdvanced;
  }
  play(url, kind = this.spec.kind, onError = null) {
    this.stop();
    if (!url || kind === 'photo') return;
    this.motionUrl = url;
    this.onError = onError;
    this.ended = false;
    const video = kind === 'video';
    this.videoAdvanced = false;
    const el = document.createElement(video ? 'canvas' : 'img');
    this.motion = el;
    el.hidden = true;
    this.root.append(el);
    this.layout();
    if (video) {
      // The system host owns WebView autoplay settings. Keep an inline, muted decoder
      // attached, behind the selected poster rather than displaying its native chrome.
      const decoder = this.decoder = document.createElement('video');
      decoder.defaultMuted = decoder.muted = decoder.playsInline = true;
      decoder.volume = 0;
      decoder.loop = this.spec.loop === true;
      decoder.preload = 'metadata';
      Object.assign(decoder.style, {position:'absolute', top:'0', left:'0', width:'1px', height:'1px', opacity:'.01', pointerEvents:'none'});
      this.root.prepend(decoder);
      const ctx = el.getContext('2d', {alpha:false});
      if (!ctx) { this.failMotion('canvas'); return; }
      let lastTime = -1;
      let reported = false;
      const draw = this.drawFrame = () => {
        if (this.decoder !== decoder || !this.running || decoder.readyState < 2 || !decoder.videoWidth) return;
        const density = window.devicePixelRatio || 1;
        const ratio = Math.min(1, this.bounds.w * density / decoder.videoWidth,
                                  this.bounds.h * density / decoder.videoHeight);
        if (ratio <= 0) return;
        const w = Math.max(1, Math.round(decoder.videoWidth * ratio));
        const h = Math.max(1, Math.round(decoder.videoHeight * ratio));
        if (el.width !== w || el.height !== h || decoder.currentTime !== lastTime) {
          if (el.width !== w) el.width = w;
          if (el.height !== h) el.height = h;
          try { ctx.drawImage(decoder, 0, 0, w, h); }
          catch { this.failMotion('draw'); return; }
          if (lastTime >= 0 && lastTime !== decoder.currentTime) this.videoAdvanced = true;
          lastTime = decoder.currentTime;
        }
        el.hidden = false;
        if (!reported) { reported = true; this.onFrame?.(); }
      };
      this.scheduleFrame = () => {
        if (!this.running || this.ended || this.decoder !== decoder || this.frameId != null || !decoder.requestVideoFrameCallback) return;
        this.frameId = decoder.requestVideoFrameCallback(() => {
          this.frameId = null;
          draw();
          this.scheduleFrame?.();
        });
      };
      decoder.onloadeddata = decoder.ontimeupdate = decoder.onplaying = draw;
      decoder.onended = () => {
        this.ended = true;
        this.cancelFrame();
        el.hidden = true;
      };
      decoder.onerror = () => this.failMotion('media-' + (decoder.error?.code || 'error'));
      decoder.src = url;
      this.startVideo();
      return;
    }
    let reported = false;
    el.onload = () => {
      if (this.motion !== el || !this.running) return;
      el.hidden = false;
      if (!reported) { reported = true; this.onFrame?.(); }
    };
    el.onerror = () => { if (this.motion === el && this.running) this.failMotion('image'); };
    if (this.running) el.src = url;
  }
  destroy(){this.stop();this.observer.disconnect();this.photo.onload=null;this.photo.remove();this.root.onpointerdown=this.root.onpointermove=this.root.onpointerup=this.root.onpointercancel=null;}
}
window.StandbySurface=StandbySurface;
