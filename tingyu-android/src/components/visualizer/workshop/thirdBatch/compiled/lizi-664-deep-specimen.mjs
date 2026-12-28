// SPDX-License-Identifier: AGPL-3.0
// Independent reviewed artwork and renderer; reference only: https://github.com/furry-maimai-fork/lizi-mods @ 80d2dd5bdd47ddc17e34f97917b9a7512c1039e6
// Isolated static factory; retain corresponding source and license in third_party/workshop-third-batch.
export function createStage(){
var ReviewedStage = (function(exports) {

Object.defineProperties(exports, { __esModule: { value: true }, [Symbol.toStringTag]: { value: 'Module' } });
// src/components/visualizer/workshop/thirdBatch/readingSurface.mjs
	function readingBounds(ctx, width, height) {
		const w = Math.max(1, width), h = Math.max(1, height), r = ctx.getSurface?.().safeArea;
		const left = Math.max(0, Math.min(w - 1, Number(r?.left) || 0));
		const top = Math.max(0, Math.min(h - 1, Number(r?.top) || 0));
		return {
			left,
			top,
			width: Math.max(1, Math.min(w - left, Number(r?.width) || w)),
			height: Math.max(1, Math.min(h - top, Number(r?.height) || h))
		};
	}

// src/components/visualizer/workshop/thirdBatch/upstream/lizi-663-spring-verse/runtime.mjs
	const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, Number.isFinite(+v) ? +v : lo));
	const cubic = (t) => 1 - Math.pow(1 - clamp(t), 3);
	const mix = (a, b, t) => a + (b - a) * clamp(t);
	const hash = (s) => {
		let n = 2166136261;
		for (const ch of String(s)) {
			n ^= ch.codePointAt(0);
			n = Math.imul(n, 16777619);
		}
		return n >>> 0;
	};
	function rng(seed) {
		let x = hash(seed) || 1;
		return () => {
			x ^= x << 13;
			x ^= x >>> 17;
			x ^= x << 5;
			return (x >>> 0) / 4294967296;
		};
	}
	const rgba = (r, g, b, a = 1) => "rgba(" + [
		r,
		g,
		b
	].map((v) => Math.round(clamp(v, 0, 255))).join(",") + "," + clamp(a) + ")";
	function rgb(color, fallback = [
		120,
		165,
		224
	]) {
		const s = String(color || "").trim();
		const m = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
		if (m) {
			let h = m[1];
			if (h.length === 3) h = h.split("").map((c) => c + c).join("");
			return [
				0,
				2,
				4
			].map((i) => parseInt(h.slice(i, i + 2), 16));
		}
		const r = s.match(/^rgba?\(\s*(\d+)[, ]+\s*(\d+)[, ]+\s*(\d+)/i);
		return r ? [
			+r[1],
			+r[2],
			+r[3]
		] : fallback;
	}
	const rgbMix = (a, b, t) => a.map((x, i) => mix(x, b[i], t));
	const ink = (rgb, a = 1) => rgba(rgb[0], rgb[1], rgb[2], a);
	function safeTheme(ctx) {
		const t = ctx.getTheme?.() || {};
		return {
			accent: rgb(t.accentColor || t.primaryColor),
			bg: rgb(t.backgroundColor, [
				16,
				22,
				39
			]),
			text: rgb(t.textColor || t.foregroundColor, [
				244,
				247,
				255
			]),
			font: String(t.fontFamily || t.fontFamilyStack?.[0] || "sans-serif"),
			weight: clamp(t.fontWeight ?? 700, 400, 950),
			raw: t
		};
	}
	function rowText(line) {
		return String(line?.fullText ?? line?.text ?? "").trim();
	}
	const splitter = typeof Intl !== "undefined" && typeof Intl.Segmenter === "function" ? new Intl.Segmenter(void 0, { granularity: "grapheme" }) : null;
	const split = (s) => splitter ? Array.from(splitter.segment(String(s || "")), (x) => x.segment) : Array.from(String(s || ""));
	function lineAt(lines, time, index) {
		if (index >= 0 && index < lines.length) return index;
		for (let i = lines.length - 1; i >= 0; i--) if (+lines[i].startTime <= time && rowText(lines[i])) return i;
		return -1;
	}
	function lyricGlyphs(line, time) {
		if (!line) return [];
		const begin = +line.startTime || 0, end = Math.max(begin + .35, +line.endTime || begin + 4);
		const chars = split(rowText(line));
		const timed = Array.isArray(line.words) ? line.words.filter((w) => typeof w.text === "string" && w.text && Number.isFinite(+w.startTime) && Number.isFinite(+w.endTime)) : [];
		let pieces = [];
		if (timed.length) {
			for (const word of timed) {
				const gs = split(word.text);
				for (let i = 0; i < gs.length; i++) pieces.push({
					char: gs[i],
					start: +word.startTime,
					end: Math.max(+word.startTime + .02, +word.endTime)
				});
			}
			let wi = 0, past = begin;
			return chars.map((char, i) => {
				let match = null;
				for (let k = wi; k < Math.min(wi + 5, pieces.length); k++) if (pieces[k].char === char) {
					match = pieces[k];
					wi = k + 1;
					break;
				}
				const start = match?.start ?? past, finish = match?.end ?? Math.min(end, start + .16);
				past = start;
				return {
					char,
					index: i,
					start,
					finish,
					progress: clamp((time - start) / Math.max(.04, finish - start))
				};
			});
		}
		return chars.map((char, i) => {
			const start = begin + (end - begin) * i / Math.max(1, chars.length), finish = begin + (end - begin) * (i + 1) / Math.max(1, chars.length);
			return {
				char,
				index: i,
				start,
				finish,
				progress: clamp((time - start) / Math.max(.04, finish - start))
			};
		});
	}
	function selectCaption(line, d) {
		if (d?.showSubtitleTranslation === false || d?.hideTranslationSubtitle || d?.subtitleContentMode === "none") return "";
		return String(d?.subtitleContentMode === "romanization" ? line?.romanization ?? "" : line?.translation ?? "").trim();
	}
	function fitFont(g, text, maxW, size, weight, font) {
		size = Math.max(1, size);
		g.font = weight + " " + size + "px " + font;
		const m = g.measureText(text).width;
		if (m > maxW) {
			size = Math.max(1, size * maxW / m);
			g.font = weight + " " + size + "px " + font;
		}
		return size;
	}
	function setFont(g, size, weight, font) {
		g.font = weight + " " + Math.max(1, size) + "px " + font;
	}
	function clip(g, r, fn) {
		g.save();
		g.beginPath();
		g.rect(r.left, r.top, r.width, r.height);
		g.clip();
		try {
			fn();
		} finally {
			g.restore();
		}
	}
	function grid(g, w, h, step, color, offset = 0) {
		step = Math.max(step, 12);
		g.strokeStyle = color;
		g.lineWidth = .6;
		g.beginPath();
		for (let x = offset % step; x < w; x += step) {
			g.moveTo(x, 0);
			g.lineTo(x, h);
		}
		for (let y = offset % step; y < h; y += step) {
			g.moveTo(0, y);
			g.lineTo(w, y);
		}
		g.stroke();
	}
	function radial(g, x, y, r, color) {
		if (!(r > 0)) return;
		const grad = g.createRadialGradient(x, y, 0, x, y, r);
		grad.addColorStop(0, color);
		grad.addColorStop(1, "rgba(0,0,0,0)");
		g.fillStyle = grad;
		g.fillRect(x - r, y - r, 2 * r, 2 * r);
	}
	function makeNoise(seed) {
		const a = document.createElement("canvas");
		a.width = a.height = 128;
		const g = a.getContext("2d");
		if (!g) return a;
		const d = g.createImageData(128, 128), rand = rng(seed);
		for (let i = 0; i < d.data.length; i += 4) {
			const v = rand() < .5 ? 0 : 255;
			d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
			d.data[i + 3] = Math.floor(rand() * 36);
		}
		g.putImageData(d, 0, 0);
		return a;
	}
	function texture(g, tile, w, h, alpha) {
		try {
			const pattern = g.createPattern(tile, "repeat");
			if (!pattern) return;
			g.save();
			g.globalAlpha = clamp(alpha);
			g.fillStyle = pattern;
			g.fillRect(0, 0, w, h);
			g.restore();
		} catch {}
	}
	function drawCover(g, img, x, y, w, h) {
		const sw = img?.naturalWidth, sh = img?.naturalHeight;
		if (!(sw > 0 && sh > 0 && w > 0 && h > 0)) return false;
		const ratio = Math.max(w / sw, h / sh), dw = sw * ratio, dh = sh * ratio;
		g.save();
		g.beginPath();
		g.rect(x, y, w, h);
		g.clip();
		try {
			g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
			return true;
		} catch {
			return false;
		} finally {
			g.restore();
		}
	}
	function createOriginalStage(folium, id, defaults, painter, { cover = false } = {}) {
		folium.registries.visualizers.register({
			id,
			hostLayers: {
				background: true,
				subtitles: false
			},
			mount(container, ctx) {
				const canvas = document.createElement("canvas");
				canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";
				canvas.dataset.workshopOriginal = id;
				container.appendChild(canvas);
				const g = canvas.getContext("2d", { alpha: true });
				if (!g) {
					canvas.remove();
					throw Error("original_stage_canvas_unavailable");
				}
				let disposed = false, coverUrl = "", coverRev = 0, img = null, palette = null, tile = makeNoise(id), lastKey = "", rasterW = 0, rasterH = 0;
				const disposers = [];
				function updateCover(url) {
					if (!cover || url === coverUrl) return;
					coverUrl = url;
					coverRev++;
					img = null;
					palette = null;
					if (typeof url !== "string" || !/^https?:|^blob:|^data:image\//i.test(url)) return;
					const image = new Image();
					if (/^https?:/i.test(url)) image.crossOrigin = "anonymous";
					image.onload = () => {
						if (disposed || url !== coverUrl) return;
						img = image;
						coverRev++;
						try {
							const probe = document.createElement("canvas");
							probe.width = probe.height = 12;
							const p = probe.getContext("2d");
							p.drawImage(image, 0, 0, 12, 12);
							const data = p.getImageData(0, 0, 12, 12).data;
							let sum = [
								0,
								0,
								0
							], weight = 0;
							for (let i = 0; i < data.length; i += 4) {
								const v = [
									data[i],
									data[i + 1],
									data[i + 2]
								], l = (v[0] + v[1] + v[2]) / 765, w = (.12 + (Math.max(...v) - Math.min(...v)) / 255) * Math.max(.08, 1 - Math.abs(l - .5) * 1.7);
								if (data[i + 3] > 100) {
									sum = sum.map((n, k) => n + v[k] * w);
									weight += w;
								}
							}
							if (weight > 0) palette = sum.map((v) => v / weight);
						} catch {}
						lastKey = "";
						ctx.requestFrame?.();
					};
					image.onerror = () => {
						if (url === coverUrl) {
							img = null;
							palette = null;
						}
					};
					image.src = url;
				}
				function paint(force = false) {
					if (disposed) return;
					const width = container.clientWidth, height = container.clientHeight;
					if (width < 1 || height < 1) return;
					const surf = ctx.getSurface?.() || {}, cfg = {
						...defaults,
						...ctx.getSettings?.() || {}
					}, d = ctx.getDisplay?.() || {}, th = safeTheme(ctx);
					const quality = cfg.quality === "low" ? .7 : cfg.quality === "mid" ? .85 : 1;
					const dpr = Math.max(.5, Math.min(2, (+surf.dprLimit || 1) * quality, Math.sqrt(3e6 / (width * height)), 2048 / Math.max(width, height)));
					const rw = Math.max(1, Math.round(width * dpr)), rh = Math.max(1, Math.round(height * dpr));
					if (rw !== rasterW || rh !== rasterH) {
						canvas.width = rw;
						canvas.height = rh;
						rasterW = rw;
						rasterH = rh;
						lastKey = "";
					}
					const time = Math.max(0, Number(ctx.lyricTime?.get?.()) || 0), paused = ctx.isPaused?.() === true, still = ctx.staticMode === true || ctx.isPreview === true;
					const lines = Array.isArray(ctx.lines) ? ctx.lines : [], idx = lineAt(lines, time, ctx.getLineIndex?.() ?? -1), line = lines[idx] || null;
					const song = ctx.song || {}, part = selectCaption(line, d), safe = readingBounds(ctx, width, height);
					const audio = paused || still ? 0 : clamp(ctx.audio?.getPower?.() ?? 0), bass = paused || still ? 0 : clamp(ctx.audio?.getBands?.()?.bass ?? 0);
					const transparent = !!(cfg.transparentBackground || surf.transparent), showText = d.showText !== false, lyricsScale = clamp(d.lyricsFontScale ?? 1, .5, 2);
					updateCover(ctx.getCoverUrl?.() || "");
					const wordColors = Array.isArray(th.raw.wordColors) ? th.raw.wordColors.slice(0, 128) : [];
					const key = JSON.stringify([
						rw,
						rh,
						time,
						still,
						paused,
						idx,
						song.id,
						rowText(line),
						part,
						th.accent,
						th.bg,
						th.text,
						th.font,
						th.weight,
						wordColors,
						safe,
						cfg,
						transparent,
						showText,
						lyricsScale,
						coverRev,
						palette,
						audio,
						bass
					]);
					if (!force && key === lastKey) return;
					lastKey = key;
					const glyphs = lyricGlyphs(line, time);
					const lyricText = rowText(line);
					let offset = 0;
					const spans = [];
					for (const entry of wordColors) {
						const needle = String(entry?.word || "").trim(), color = String(entry?.color || "");
						if (!needle || needle.length > 128 || !/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(color)) continue;
						let found = lyricText.indexOf(needle);
						while (found >= 0 && spans.length < 256) {
							spans.push({
								start: found,
								end: found + needle.length,
								color: rgb(color)
							});
							found = lyricText.indexOf(needle, found + needle.length);
						}
					}
					spans.sort((a, b) => b.end - b.start - (a.end - a.start));
					for (const ch of glyphs) {
						const span = spans.find((r) => offset < r.end && offset + ch.char.length > r.start);
						if (span) ch.keyword = span.color;
						offset += ch.char.length;
					}
					const active = glyphs.findIndex((x) => x.progress > 0 && x.progress < 1);
					const age = Math.max(0, time - (+line?.startTime || 0)), next = lines[idx + 1], prev = idx > 0 ? lines[idx - 1] : null;
					g.setTransform(rw / width, 0, 0, rh / height, 0, 0);
					g.globalAlpha = 1;
					g.globalCompositeOperation = "source-over";
					g.clearRect(0, 0, width, height);
					painter({
						g,
						w: width,
						h: height,
						safe,
						cfg,
						d,
						theme: th,
						transparent,
						time,
						still,
						paused,
						audio,
						bass,
						line,
						idx,
						age,
						glyphs,
						active,
						text: rowText(line),
						previous: rowText(prev),
						next: rowText(next),
						part,
						song,
						lyricsScale,
						showText,
						noise: tile,
						cover: img,
						palette,
						seed: String(song.id || song.title || "preview") + ":" + idx
					});
					canvas.dataset.rendererPainted = "true";
					canvas.dataset.originalLine = String(idx);
					canvas.dataset.originalClock = time.toFixed(3);
				}
				const listen = (method, fn) => {
					if (typeof ctx[method] === "function") {
						let off = ctx[method](fn);
						if (typeof off === "function") disposers.push(off);
					}
				};
				listen("onFrame", () => paint());
				listen("onResize", () => paint(true));
				listen("onChange", () => paint(true));
				paint(true);
				return () => {
					disposed = true;
					for (const off of disposers) off();
					canvas.remove();
					img = null;
					tile = null;
				};
			}
		});
	}

// src/components/visualizer/workshop/thirdBatch/upstream/lizi-664-deep-specimen/client.mjs
	const defaults = Object.freeze({
		transparentBackground: false,
		opacity: 1,
		quality: "high",
		slices: 5,
		mode: "auto",
		subject: "cover",
		frames: .7,
		dust: .55,
		tint: "light",
		camera: true,
		shake: true
	});
	function frameCorners(g, x, y, w, h, c, alpha = .65) {
		const l = Math.min(w, h) * .18;
		g.lineWidth = 1;
		g.strokeStyle = ink(c, alpha);
		for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
			const a = x + (sx === 1 ? w : 0), b = y + (sy === 1 ? h : 0);
			g.beginPath();
			g.moveTo(a - sx * l, b);
			g.lineTo(a, b);
			g.lineTo(a, b - sy * l);
			g.stroke();
		}
	}
	function background(f, p) {
		const { g, w, h, cfg, theme, time, still, transparent, noise, audio } = f, t = still ? 0 : time;
		const violet = rgbMix([
			92,
			74,
			156
		], p, .13), red = rgbMix([
			185,
			70,
			139
		], p, .1), azure = rgbMix([
			21,
			124,
			160
		], p, .27), gold = rgbMix([
			177,
			123,
			72
		], p, .08);
		if (!transparent) {
			const bg = g.createLinearGradient(0, h, w, 0);
			bg.addColorStop(0, ink(rgbMix([
				28,
				35,
				79
			], violet, .55)));
			bg.addColorStop(.5, ink(rgbMix([
				31,
				44,
				69
			], red, .25)));
			bg.addColorStop(1, ink(rgbMix([
				18,
				62,
				83
			], azure, .62)));
			g.fillStyle = bg;
			g.fillRect(0, 0, w, h);
			radial(g, w * (.08 + .07 * Math.sin(t * .12)), h * .12, Math.max(w, h) * .62, ink(red, .55));
			radial(g, w * .94, h * (.16 + .08 * Math.sin(t * .19)), Math.max(w, h) * .69, ink(azure, .72));
			radial(g, w * .05, h * .95, Math.max(w, h) * .61, ink(violet, .68));
			radial(g, w * .88, h * .98, Math.max(w, h) * .62, ink(gold, .57 + audio * .06));
		}
		grid(g, w, h, Math.max(32, Math.min(w, h) / 10), ink([
			218,
			234,
			253
		], .115));
		texture(g, noise, w, h, .22);
		const rand = rng("specimens:" + f.song.id), q = cfg.quality === "low" ? .45 : cfg.quality === "mid" ? .72 : 1, count = Math.round(85 * q * clamp(cfg.dust, 0, 1));
		for (let i = 0; i < count; i++) {
			const x = (rand() + t * .002 * (rand() - .5) + 10) % 1 * w, y = (rand() - t * .004 * (.2 + rand()) + 10) % 1 * h;
			g.fillStyle = ink([
				217,
				242,
				255
			], .1 + rand() * .24);
			g.fillRect(x, y, .6 + rand() * 1.1, .6 + rand() * 1.1);
		}
		const m = Math.min(w, h), frameCount = Math.floor(clamp(cfg.frames, 0, 1) * 3);
		for (let i = 0; i < frameCount; i++) {
			const d = m * (.019 + i * .013);
			g.lineWidth = .6;
			g.strokeStyle = ink(p, .13);
			g.strokeRect(d, d, w - 2 * d, h - 2 * d);
		}
	}
	function locator(f, r, p) {
		const { g, cfg, still, time, bass, song, cover, seed, idx } = f, t = still ? 0 : time, min = Math.min(r.width, r.height), wide = r.width > r.height * 1.3;
		const mode = cfg.mode === "auto" ? [
			"xray",
			"edge",
			"halftone",
			"negative"
		][Math.max(0, idx) % 4] : cfg.mode, slices = Math.round(clamp(cfg.slices, 3, 7));
		const drive = cfg.camera && !still ? Math.sin(t * .37) * min * .035 : 0;
		const x = r.left + r.width * (wide ? .66 : .7) + drive, y = r.top + r.height * (wide ? .49 : .48) + (cfg.shake && !still ? Math.sin(t * 30) * bass * min * .007 : 0);
		const size = min * (wide ? .285 : .33), scan = t * .19 % 1;
		g.save();
		g.translate(x, y);
		g.strokeStyle = ink(p, .44);
		g.lineWidth = .7;
		g.beginPath();
		g.arc(0, 0, size * .58, 0, Math.PI * 2);
		g.stroke();
		g.strokeStyle = ink([
			231,
			247,
			253
		], .22);
		g.beginPath();
		g.moveTo(-size * .73, 0);
		g.lineTo(-size * .37, 0);
		g.moveTo(size * .37, 0);
		g.lineTo(size * .73, 0);
		g.moveTo(0, -size * .73);
		g.lineTo(0, -size * .37);
		g.moveTo(0, size * .37);
		g.lineTo(0, size * .73);
		g.stroke();
		const sc = size * .46, step = sc * .155;
		const q = cfg.quality === "low" ? 24 : cfg.quality === "mid" ? 32 : 44;
		for (let j = slices - 1; j >= 0; j--) {
			let u = j - (slices - 1) / 2, dist = u * step;
			g.save();
			g.translate(dist, -dist * .43);
			g.rotate(.23 + u * .032 + (still ? 0 : Math.sin(t * .2) * .06));
			const rr = sc * (1 - Math.abs(u) * .018), alpha = .2 + (1 - j / slices) * .28;
			g.strokeStyle = ink(p, alpha);
			g.lineWidth = .8;
			g.strokeRect(-rr, -rr, 2 * rr, 2 * rr);
			g.save();
			g.beginPath();
			g.rect(-rr, -rr, 2 * rr, 2 * rr);
			g.clip();
			if (cfg.subject === "cover" && cover) {
				g.globalAlpha = alpha * .58;
				if (mode === "negative" && "filter" in g) g.filter = "invert(.9) grayscale(.5)";
				else if (mode === "xray" || mode === "edge") g.filter = "grayscale(1) contrast(1.6)";
				drawCover(g, cover, -rr, -rr, 2 * rr, 2 * rr);
				g.filter = "none";
				g.globalAlpha = 1;
			}
			const ringCount = cfg.quality === "low" ? 4 : 7;
			for (let ring = 1; ring <= ringCount; ring++) {
				const rad = rr * ring / ringCount * .78, phase = u * .52 + hash(seed) % 168 / 90;
				g.beginPath();
				for (let k = 0; k <= q; k++) {
					const a = k / q * Math.PI * 2, v = rad * (1 + .17 * Math.sin(a * 3 + phase + t * .21) + .06 * Math.sin(a * 7 - u));
					const vx = Math.cos(a) * v, vy = Math.sin(a) * v * .68;
					if (k === 0) g.moveTo(vx, vy);
					else g.lineTo(vx, vy);
				}
				g.closePath();
				g.strokeStyle = ink(mode === "negative" ? [
					253,
					234,
					190
				] : p, alpha * (mode === "edge" ? 1.1 : .76));
				g.lineWidth = mode === "edge" ? 1.1 : .65;
				g.stroke();
			}
			if (mode === "halftone") {
				const st = Math.max(4, rr * .22);
				g.fillStyle = ink(p, alpha * .8);
				for (let xx = -rr; xx < rr; xx += st) for (let yy = -rr; yy < rr; yy += st) {
					g.beginPath();
					g.arc(xx, yy, st * .16, 0, Math.PI * 2);
					g.fill();
				}
			}
			g.fillStyle = ink(p, .31);
			g.fillRect(-rr, -rr + 2 * rr * scan, 2 * rr, .8);
			g.restore();
			g.restore();
		}
		frameCorners(g, -size * .58, -size * .58, size * 1.16, size * 1.16, [
			233,
			249,
			255
		], .68);
		g.textAlign = "center";
		g.textBaseline = "middle";
		setFont(g, Math.max(5, min * .024), 520, "monospace");
		g.fillStyle = ink([
			230,
			248,
			255
		], .67);
		g.fillText("SECTION " + String(Math.max(0, idx) + 1).padStart(2, "0"), 0, size * .81);
		g.restore();
	}
	function painter(f) {
		const { g, safe: r, cfg, theme, showText, glyphs, part, age, still, lyricsScale, idx, song } = f;
		const p = cfg.tint === "off" ? [
			143,
			215,
			232
		] : rgbMix(f.palette || theme.accent, [
			157,
			221,
			236
		], cfg.tint === "deep" ? .22 : .62);
		g.globalAlpha = clamp(cfg.opacity, .2, 1);
		background(f, p);
		locator(f, r, p);
		if (!showText) return;
		const min = Math.min(r.width, r.height), pd = Math.max(4, min * .035);
		clip(g, r, () => {
			const left = r.left + pd, top = r.top + pd, right = r.left + r.width - pd, bottom = r.top + r.height - pd;
			const micro = Math.max(5, min * .022);
			g.textAlign = "left";
			g.textBaseline = "top";
			setFont(g, micro, 600, "monospace");
			g.fillStyle = ink([
				242,
				250,
				255
			], .69);
			g.fillText("SCAN / " + String(Math.max(0, idx) + 1).padStart(2, "0"), left, top);
			g.textAlign = "right";
			fitFont(g, String(song.title || "SPECTRAL ARCHIVE"), r.width * .49, micro, 530, theme.font);
			g.fillText(String(song.title || "SPECTRAL ARCHIVE"), right, top);
			if (!glyphs.length) return;
			const maxH = r.height * .66, columns = glyphs.length > 15 ? Math.min(3, Math.ceil(glyphs.length / 12)) : 1, count = Math.ceil(glyphs.length / columns);
			const slot = Math.min(maxH / Math.max(1, count), min * .105 * lyricsScale), fs = Math.min(slot * .77, r.width * .16), startY = r.top + r.height * .5 - count * slot * .5;
			const x0 = r.left + r.width * .14, boxW = fs * 1.65 + slot * (columns - 1), boxX = x0 - fs * .82;
			const boxY = Math.max(top + micro * 2, startY - slot * .12), boxBottom = Math.min(bottom - micro * 2, startY + count * slot + slot * .12);
			g.strokeStyle = ink([
				223,
				241,
				251
			], .32);
			g.lineWidth = .65;
			g.strokeRect(boxX, boxY, boxW, boxBottom - boxY);
			frameCorners(g, boxX, boxY, boxW, boxBottom - boxY, p, .74);
			let focus = glyphs.find((ch) => ch.progress > 0 && ch.progress < 1) || glyphs.filter((ch) => ch.progress >= 1).slice(-1)[0] || glyphs[0];
			r.width;
			for (const ch of glyphs) {
				const col = Math.floor(ch.index / count), row = ch.index % count, cx = x0 + col * slot, cy = startY + slot * (row + .5), active = ch.index === focus.index;
				const lit = ch.progress > 0, animate = still ? 0 : (1 - cubic((age - ch.index * .018) / .3)) * slot * .22;
				g.save();
				g.translate(cx, cy - animate);
				g.textAlign = "center";
				g.textBaseline = "middle";
				const sz = fs * (active ? 1.17 : lit ? 1 : .88);
				setFont(g, sz, active ? Math.max(780, theme.weight) : theme.weight, theme.font);
				if (active) {
					g.fillStyle = ink(p, .2);
					g.fillRect(-fs * .77, -slot * .48, fs * 1.54, slot * .96);
					g.fillStyle = ink(p, .84);
					g.fillRect(-fs * .81, -slot * .48, Math.max(1, fs * .06), slot * .96);
					g.shadowColor = ink(p, .75);
					g.shadowBlur = Math.max(1, fs * .2);
				}
				g.lineWidth = Math.max(.5, sz * .019);
				g.strokeStyle = "rgba(28,30,63,.4)";
				g.strokeText(ch.char, 0, 0);
				g.fillStyle = ink(active ? ch.keyword || [
					200,
					248,
					255
				] : lit ? ch.keyword || [
					247,
					247,
					255
				] : [
					224,
					233,
					250
				], active ? 1 : lit ? .92 : .3);
				g.fillText(ch.char, 0, 0);
				g.restore();
			}
			if (part) {
				g.textAlign = "center";
				g.textBaseline = "middle";
				g.fillStyle = ink([
					235,
					246,
					255
				], .7);
				fitFont(g, part, r.width * .86, min * .032 * (f.d.subtitleFontScale ?? 1), 500, theme.font);
				g.fillText(part, r.left + r.width * .5, bottom - micro * .68);
			}
		});
	}
	function activate(host) {
		createOriginalStage(host, "lizi-664-deep-specimen", defaults, painter, { cover: true });
	}

exports.default = activate;
exports.defaults = defaults;
return exports;
})({});
return ReviewedStage.default;
}
