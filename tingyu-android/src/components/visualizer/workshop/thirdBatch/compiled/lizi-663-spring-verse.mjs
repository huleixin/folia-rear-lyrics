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

// src/components/visualizer/workshop/thirdBatch/upstream/lizi-663-spring-verse/client.mjs
	const defaults = Object.freeze({
		transparentBackground: false,
		opacity: 1,
		stiffness: 210,
		damping: 14.5,
		stagger: 42,
		glow: .65,
		size: 1,
		liquid: false,
		bg: true,
		dim: .55,
		shake: true
	});
	function spring(t, k, c) {
		t = Math.max(0, t);
		const omega = Math.sqrt(clamp(k, 80, 420)), z = clamp(c, 6, 32) / (2 * omega);
		if (z >= 1) return 1 - Math.exp(-omega * t) * (1 + omega * t);
		const wd = omega * Math.sqrt(1 - z * z);
		return 1 - Math.exp(-z * omega * t) * (Math.cos(wd * t) + z * omega * Math.sin(wd * t) / wd);
	}
	function focalGlyph(f) {
		if (!f.glyphs.length) return {
			i: 0,
			elapsed: 0
		};
		let live = f.glyphs.filter((x) => x.progress > 0 && x.progress < 1);
		if (live.length > 1) {
			const i = Math.min(live.length - 1, Math.floor(clamp(live[0].progress) * live.length)), g = live[i];
			return {
				i: g.index,
				elapsed: Math.max(0, f.time - g.start - (g.finish - g.start) * i / live.length)
			};
		}
		const g = live[0] || f.glyphs.filter((x) => x.progress >= 1).slice(-1)[0] || f.glyphs[0];
		return {
			i: g.index,
			elapsed: Math.max(0, f.time - g.start)
		};
	}
	function background(f) {
		const { g, w, h, cfg, theme, time, still, audio, transparent, noise } = f, t = still ? 0 : time;
		const a = theme.accent, plum = rgbMix([
			153,
			128,
			201
		], a, .12), sky = rgbMix([
			115,
			190,
			203
		], a, .18), rose = rgbMix([
			219,
			139,
			180
		], a, .09), honey = rgbMix([
			237,
			193,
			125
		], a, .08);
		if (!transparent) {
			const grad = g.createLinearGradient(0, h, w, 0);
			grad.addColorStop(0, ink(rgbMix(plum, [
				83,
				91,
				151
			], .24)));
			grad.addColorStop(.49, ink(rgbMix(rose, [
				146,
				136,
				175
			], .38)));
			grad.addColorStop(1, ink(rgbMix(sky, [
				148,
				194,
				205
			], .32)));
			g.fillStyle = grad;
			g.fillRect(0, 0, w, h);
			if (cfg.bg) {
				radial(g, w * (.12 + .06 * Math.sin(t * .17)), h * (.14 + .06 * Math.cos(t * .17)), Math.max(w, h) * .63, ink(rose, .83));
				radial(g, w * (.83 + .05 * Math.sin(t * .15)), h * (.12 + .08 * Math.sin(t * .19)), Math.max(w, h) * .66, ink(sky, .88));
				radial(g, w * (.03 + .1 * Math.sin(t * .21)), h * (.93 + .03 * Math.cos(t * .19)), Math.max(w, h) * .68, ink(plum, .92));
				radial(g, w * (.9 + .06 * Math.sin(t * .14)), h * (.94 + .04 * Math.cos(t * .24)), Math.max(w, h) * .69, ink(honey, .87 + audio * .09));
			}
			g.fillStyle = "rgba(16,20,48," + clamp(cfg.dim, 0, 1) * .16 + ")";
			g.fillRect(0, 0, w, h);
		}
		grid(g, w, h, Math.max(33, Math.min(w, h) / 11), "rgba(244,246,255,.11)", t * .4);
		texture(g, noise, w, h, .24);
		if (cfg.liquid) for (let layer = 1; layer >= 0; layer--) {
			let y = h - h * (.045 + layer * .032 + audio * .02), amp = h * .02 * (.5 + audio);
			g.beginPath();
			g.moveTo(0, h);
			g.lineTo(0, y);
			for (let x = 0; x <= w + 5; x += 5) g.lineTo(x, y + amp * Math.sin(x / w * 9 + t * (.85 + layer * .18) + layer * 1.6) + .4 * amp * Math.sin(x / w * 19 - t * .55));
			g.lineTo(w, h);
			g.closePath();
			g.fillStyle = ink(layer ? plum : sky, .32);
			g.fill();
		}
	}
	function painter(f) {
		const { g, safe: r, cfg, theme, showText, glyphs, part, still, time, bass, lyricsScale, previous, next, song } = f;
		g.globalAlpha = clamp(cfg.opacity, .2, 1);
		background(f);
		if (!showText || !glyphs.length) return;
		const min = Math.min(r.width, r.height), pd = Math.max(4, min * .045), wide = r.width >= r.height * 1.2;
		const focus = focalGlyph(f), current = glyphs[focus.i], elapsed = still ? 1.5 : focus.elapsed;
		const response = still ? 1 : spring(elapsed, clamp(cfg.stiffness, 80, 420), clamp(cfg.damping, 6, 32));
		const overshoot = still ? 0 : Math.max(-.23, Math.min(.23, response - 1)), motion = still ? 0 : 1 - response;
		const beat = cfg.shake && !still ? bass * min * .014 : 0, margin = r.left + pd;
		clip(g, r, () => {
			const desired = Math.min(r.width * (wide ? .31 : .55), r.height * (wide ? .47 : .36)) * clamp(cfg.size, .75, 1.3) * lyricsScale;
			const hero = Math.min(desired, r.width * (wide ? .4 : .63), r.height * .54), side = Math.max(8, hero * .29);
			const before = glyphs.slice(Math.max(0, focus.i - (wide ? 3 : 2)), focus.i), after = glyphs.slice(focus.i + 1, focus.i + 1 + (wide ? 4 : 2));
			let cx = r.left + r.width * (wide ? .47 : .46), cy = r.top + r.height * (wide ? .52 : .46);
			if (!wide && focus.i === glyphs.length - 1) cx = r.left + r.width * .5;
			const centerX = cx + Math.sin((focus.i + 1) * 1.4) * r.width * .045, centerY = cy - motion * hero * .12 - beat;
			let heroSize = fitFont(g, current.char, r.width * (wide ? .34 : .55), hero, Math.max(theme.weight, 820), theme.font);
			g.save();
			g.translate(centerX, centerY);
			g.scale(1 + overshoot * .34, 1 + overshoot * .6);
			g.textAlign = "center";
			g.textBaseline = "middle";
			g.font = Math.max(theme.weight, 820) + " " + heroSize + "px " + theme.font;
			g.shadowColor = "rgba(34,22,59,.43)";
			g.shadowBlur = Math.max(1, heroSize * clamp(cfg.glow, .2, 1) * .19);
			g.lineWidth = Math.max(.8, heroSize * .018);
			g.strokeStyle = "rgba(65,48,81,.34)";
			g.strokeText(current.char, 0, 0);
			g.fillStyle = ink(current.keyword || [
				255,
				255,
				251
			], .98);
			g.fillText(current.char, 0, 0);
			g.restore();
			const delay = clamp(cfg.stagger, 12, 95) / 1e3;
			function satellites(items, beforeSide) {
				if (!items.length) return;
				const text = items.map((x) => x.char).join(""), maxW = wide ? r.width * .23 : r.width * .29;
				let fs = fitFont(g, text, maxW, side, Math.max(550, theme.weight - 70), theme.font);
				const stepW = g.measureText(text).width / Math.max(1, items.length);
				const base = beforeSide ? Math.max(margin + stepW * .5, centerX - heroSize * .55 - maxW * .35) : Math.min(r.left + r.width - pd - maxW, centerX + heroSize * .55);
				const y = beforeSide ? centerY - heroSize * .48 : centerY + heroSize * .17;
				g.textBaseline = "middle";
				g.textAlign = beforeSide ? "right" : "left";
				let x = beforeSide ? Math.min(centerX - heroSize * .53, r.left + r.width - padSafe()) : base;
				if (beforeSide) items = items.slice().reverse();
				for (let j = 0; j < items.length; j++) {
					const ch = items[j], k = still ? 1 : spring(Math.max(0, elapsed - j * delay), clamp(cfg.stiffness, 80, 420), clamp(cfg.damping, 6, 32));
					const alpha = beforeSide ? .28 + .17 * (1 - j / items.length) : .72 - .12 * (j / items.length);
					const dy = still ? 0 : (1 - k) * fs * (beforeSide ? -.6 : .6), xx = clamp(x, r.left + pd + fs * .5, r.left + r.width - pd - fs * .5);
					g.save();
					g.translate(xx, clamp(y + dy + (j % 2 ? fs * .13 : 0), r.top + pd + fs * .48, r.top + r.height - pd - fs * .48));
					setFont(g, fs * (1 - j * .045), Math.max(570, theme.weight - 50), theme.font);
					g.fillStyle = ink(ch.keyword || [
						255,
						255,
						251
					], alpha);
					g.shadowColor = "rgba(40,21,56,.44)";
					g.shadowBlur = 2;
					g.fillText(ch.char, 0, 0);
					g.restore();
					x += (beforeSide ? -1 : 1) * stepW;
				}
			}
			function padSafe() {
				return pd + heroSize * .04;
			}
			satellites(before, true);
			satellites(after, false);
			const topY = r.top + r.height * .18, bottomY = r.top + r.height * .8;
			g.textAlign = "left";
			g.textBaseline = "middle";
			const context = previous || String(song.title || "");
			if (context) {
				fitFont(g, context, r.width * .54, min * .032, 530, theme.font);
				g.shadowBlur = 1;
				g.shadowColor = "rgba(48,25,66,.40)";
				g.fillStyle = ink([
					255,
					252,
					250
				], .45);
				g.fillText(context, r.left + pd, topY);
			}
			const full = glyphs.map((ch) => ch.char).join(""), font = fitFont(g, full, r.width * .78, min * .041, 560, theme.font);
			g.textAlign = "left";
			const fullW = g.measureText(full).width;
			let pen = r.left + (r.width - fullW) / 2;
			for (const ch of glyphs) {
				setFont(g, font, ch.index === focus.i ? 710 : 560, theme.font);
				const w = g.measureText(ch.char).width;
				g.shadowBlur = 1;
				g.fillStyle = ink(ch.index === focus.i ? ch.keyword || [
					255,
					255,
					255
				] : [
					255,
					251,
					249
				], ch.index === focus.i ? .94 : .42);
				g.fillText(ch.char, pen, bottomY);
				pen += w;
			}
			if (part) {
				g.textAlign = "center";
				fitFont(g, part, r.width * .82, min * .035 * (f.d.subtitleFontScale ?? 1), 500, theme.font);
				g.fillStyle = ink([
					255,
					253,
					252
				], .78);
				g.fillText(part, r.left + r.width * .5, r.top + r.height * .9);
			}
		});
	}
	function activate(host) {
		createOriginalStage(host, "lizi-663-spring-verse", defaults, painter);
	}

exports.default = activate;
exports.defaults = defaults;
return exports;
})({});
return ReviewedStage.default;
}
