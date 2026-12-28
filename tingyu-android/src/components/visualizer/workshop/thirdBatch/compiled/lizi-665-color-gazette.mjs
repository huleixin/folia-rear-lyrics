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
	const ease = (t) => {
		t = clamp(t);
		return t * t * (3 - 2 * t);
	};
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
	function glyphRows(g, glyphs, w, h, preferred, weight, font, gap = .055, maxRows = 3) {
		let size = Math.max(1, preferred), rows = [];
		for (let pass = 0; pass < 20; pass++) {
			setFont(g, size, weight, font);
			rows = [];
			let row = [], used = 0;
			for (const item of glyphs) {
				const width = g.measureText(item.char).width + size * gap;
				if (row.length && used + width > w) {
					rows.push({
						items: row,
						width: used
					});
					row = [];
					used = 0;
				}
				row.push({
					...item,
					width
				});
				used += width;
			}
			if (row.length) rows.push({
				items: row,
				width: used
			});
			if (rows.length <= maxRows && size * rows.length * 1.32 <= h && rows.every((r) => r.width <= w + .1)) break;
			size *= .88;
		}
		return {
			size,
			rows
		};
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
	function rect(g, x, y, w, h, r = 0) {
		g.beginPath();
		if (r > 0 && g.roundRect) g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
		else g.rect(x, y, w, h);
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

// src/components/visualizer/workshop/thirdBatch/upstream/lizi-665-color-gazette/client.mjs
	const defaults = Object.freeze({
		transparentBackground: false,
		opacity: 1,
		quality: "high",
		palette: "cover",
		paperTone: "ivory",
		camStyle: "cinema",
		markStyle: "highlight",
		grain: .65,
		shake: false
	});
	function paletteOf(f) {
		if (f.cfg.palette === "editorial") return {
			primary: [
				181,
				37,
				67
			],
			secondary: [
				221,
				115,
				66
			],
			dark: [
				41,
				37,
				49
			],
			warm: [
				241,
				183,
				104
			],
			mint: [
				29,
				147,
				138
			]
		};
		if (f.cfg.palette === "cobalt") return {
			primary: [
				43,
				81,
				163
			],
			secondary: [
				226,
				110,
				100
			],
			dark: [
				30,
				47,
				88
			],
			warm: [
				235,
				195,
				98
			],
			mint: [
				37,
				151,
				163
			]
		};
		const a = f.palette || f.theme.accent;
		return {
			primary: rgbMix(a, [
				33,
				105,
				138
			], .53),
			secondary: rgbMix(a, [
				225,
				79,
				153
			], .8),
			dark: rgbMix(a, [
				40,
				29,
				63
			], .82),
			warm: rgbMix(a, [
				244,
				175,
				92
			], .81),
			mint: rgbMix(a, [
				40,
				178,
				176
			], .64)
		};
	}
	function halftone(g, x, y, w, h, color, step, alpha) {
		g.fillStyle = ink(color, alpha);
		for (let row = 0; row * step < h; row++) for (let col = 0; col * step < w; col++) {
			const xx = x + col * step + (row % 2 ? step * .5 : 0), yy = y + row * step;
			if (xx >= x + w) continue;
			const radius = step * (.12 + .15 * (.5 + .5 * Math.sin(col * .18 + row * .14)));
			g.beginPath();
			g.arc(xx, yy, radius, 0, 2 * Math.PI);
			g.fill();
		}
	}
	function artwork(f, p, paper) {
		const { g, w, h, cfg, transparent, time, still, bass, noise } = f, min = Math.min(w, h), t = still ? 0 : time;
		if (!transparent) {
			const grad = g.createLinearGradient(0, 0, w, h);
			grad.addColorStop(0, ink(paper));
			grad.addColorStop(.65, ink(rgbMix(paper, [
				226,
				219,
				194
			], .13)));
			grad.addColorStop(1, ink(rgbMix(paper, [
				215,
				174,
				112
			], .19)));
			g.fillStyle = grad;
			g.fillRect(0, 0, w, h);
			texture(g, noise, w, h, clamp(cfg.grain, 0, 1) * .56);
		}
		const k = Math.max(0, f.idx) % 3, wide = w >= h, step = (cfg.quality === "low" ? 1.6 : cfg.quality === "mid" ? 1.22 : 1) * Math.max(5, min * .022);
		const a = k === 1 ? .14 : .86, cy = k === 2 ? .14 : .88, amp = cfg.camStyle === "cinema" ? .04 : .012;
		g.save();
		g.translate(w * a + (cfg.shake && !still ? bass * min * .009 : 0), h * cy);
		g.rotate(-.21 + (still ? 0 : amp * Math.sin(t * .4)));
		const cw = w * (wide ? .3 : .4), ch = h * (wide ? .58 : .33);
		g.fillStyle = ink(p.primary, .84);
		g.fillRect(-cw / 2, -ch / 2, cw, ch);
		g.fillStyle = ink(p.secondary, .76);
		g.beginPath();
		g.arc(cw * .08, ch * .1, cw * .32, 0, 2 * Math.PI);
		g.fill();
		g.strokeStyle = ink(paper, .75);
		g.lineWidth = 1.3;
		g.beginPath();
		g.arc(-cw * .13, -ch * .1, cw * .34, 0, 2 * Math.PI);
		g.stroke();
		halftone(g, -cw / 2, ch * .05, cw, ch * .44, p.dark, step, .23);
		g.restore();
		if (!transparent) {
			g.strokeStyle = ink(p.dark, .16);
			g.lineWidth = .85;
			g.beginPath();
			g.moveTo(w * .5, 0);
			g.lineTo(w * .5, h);
			g.stroke();
			g.strokeStyle = ink(p.dark, .4);
			const marks = [[min * .03, min * .04], [w - min * .03, h - min * .04]];
			for (const [xx, yy] of marks) {
				g.beginPath();
				g.moveTo(xx - min * .02, yy);
				g.lineTo(xx + min * .02, yy);
				g.moveTo(xx, yy - min * .02);
				g.lineTo(xx, yy + min * .02);
				g.stroke();
			}
		}
	}
	const layoutWide = [
		{
			blocks: [
				[
					.05,
					.18,
					.54,
					.24
				],
				[
					.09,
					.5,
					.34,
					.18
				],
				[
					.4,
					.63,
					.31,
					.16
				]
			],
			hero: [
				.68,
				.12,
				.32,
				.65
			],
			cue: [
				.05,
				.86,
				.6,
				.1
			]
		},
		{
			blocks: [
				[
					.44,
					.19,
					.51,
					.2
				],
				[
					.49,
					.44,
					.36,
					.17
				],
				[
					.56,
					.65,
					.38,
					.15
				]
			],
			hero: [
				.01,
				.18,
				.37,
				.65
			],
			cue: [
				.42,
				.86,
				.52,
				.1
			]
		},
		{
			blocks: [
				[
					.05,
					.17,
					.51,
					.22
				],
				[
					.11,
					.44,
					.34,
					.2
				],
				[
					.25,
					.66,
					.5,
					.16
				]
			],
			hero: [
				.57,
				.13,
				.4,
				.48
			],
			cue: [
				.05,
				.86,
				.62,
				.1
			]
		}
	];
	const layoutNarrow = [
		{
			blocks: [
				[
					.05,
					.15,
					.87,
					.19
				],
				[
					.09,
					.4,
					.64,
					.14
				],
				[
					.3,
					.55,
					.64,
					.12
				]
			],
			hero: [
				.01,
				.69,
				.85,
				.21
			],
			cue: [
				.02,
				.93,
				.93,
				.07
			]
		},
		{
			blocks: [
				[
					.04,
					.38,
					.91,
					.17
				],
				[
					.12,
					.59,
					.7,
					.13
				],
				[
					.24,
					.76,
					.72,
					.12
				]
			],
			hero: [
				.3,
				.04,
				.66,
				.31
			],
			cue: [
				.04,
				.93,
				.92,
				.07
			]
		},
		{
			blocks: [
				[
					.03,
					.18,
					.86,
					.17
				],
				[
					.07,
					.45,
					.49,
					.2
				],
				[
					.12,
					.71,
					.84,
					.15
				]
			],
			hero: [
				.55,
				.38,
				.44,
				.29
			],
			cue: [
				.02,
				.91,
				.94,
				.09
			]
		}
	];
	function area(r, b) {
		return {
			left: r.left + r.width * b[0],
			top: r.top + r.height * b[1],
			width: r.width * b[2],
			height: r.height * b[3]
		};
	}
	function painter(f) {
		const { g, safe: r, cfg, theme, showText, glyphs, part, age, still, bass, previous, next, idx, song, lyricsScale } = f;
		const p = paletteOf(f), paper = cfg.paperTone === "white" ? [
			253,
			252,
			249
		] : [
			248,
			241,
			221
		];
		g.globalAlpha = clamp(cfg.opacity, .2, 1);
		artwork(f, p, paper);
		if (!showText) return;
		const min = Math.min(r.width, r.height), pd = Math.max(4, min * .031), wide = r.width > r.height * 1.2, k = Math.max(0, idx) % 3;
		const frame = {
			left: r.left + pd,
			top: r.top + pd,
			width: r.width - 2 * pd,
			height: r.height - 2 * pd
		};
		const layout = (wide ? layoutWide : layoutNarrow)[k], heroBox = area(frame, layout.hero);
		clip(g, r, () => {
			const m = still ? 0 : (1 - ease(age / (cfg.camStyle === "cinema" ? .6 : .36))) * min * .04;
			g.textBaseline = "top";
			g.textAlign = "left";
			let tiny = Math.max(5, min * .026);
			setFont(g, tiny, 620, theme.font);
			g.fillStyle = ink(p.dark, .68);
			const title = String(song.title || "COLOR GAZETTE");
			fitFont(g, title, frame.width * .64, tiny, 620, theme.font);
			g.fillText(title, frame.left + frame.width * .025, frame.top + frame.height * .022);
			g.strokeStyle = ink(p.dark, .24);
			g.lineWidth = .7;
			g.beginPath();
			g.moveTo(frame.left + frame.width * .025, frame.top + frame.height * .075);
			g.lineTo(frame.left + frame.width * .65, frame.top + frame.height * .075);
			g.stroke();
			if (!glyphs.length) return;
			const heroGlyph = glyphs.find((x) => x.progress > 0 && x.progress < 1) || glyphs.filter((x) => x.progress >= 1).slice(-1)[0] || glyphs[0];
			const H = heroBox;
			g.save();
			rect(g, H.left, H.top, H.width, H.height, 1);
			g.clip();
			g.fillStyle = ink(k === 1 ? p.secondary : p.primary, .96);
			g.fillRect(H.left, H.top, H.width, H.height);
			g.fillStyle = ink(p.warm, .91);
			g.beginPath();
			g.arc(H.left + H.width * .92, H.top + H.height * .8, Math.min(H.width, H.height) * .49, 0, 2 * Math.PI);
			g.fill();
			g.fillStyle = ink(k === 2 ? p.mint : p.secondary, .77);
			g.beginPath();
			g.moveTo(H.left, H.top + H.height * .62);
			g.lineTo(H.left + H.width, H.top + H.height * .4);
			g.lineTo(H.left + H.width, H.top + H.height);
			g.lineTo(H.left, H.top + H.height);
			g.closePath();
			g.fill();
			const step = Math.max(3, min * .022 * (cfg.quality === "low" ? 1.52 : 1));
			halftone(g, H.left + H.width * .48, H.top + H.height * .52, H.width * .51, H.height * .48, p.dark, step, .22);
			g.strokeStyle = ink(paper, .8);
			g.lineWidth = 1;
			g.beginPath();
			g.arc(H.left + H.width * .28, H.top + H.height * .42, Math.min(H.width, H.height) * .41, 0, 2 * Math.PI);
			g.stroke();
			const hs = Math.min(H.height * .88, H.width * .84), osc = still ? 0 : Math.sin(clamp(heroGlyph.progress) * Math.PI) * hs * .065;
			fitFont(g, heroGlyph.char, H.width * .85, hs, Math.max(840, theme.weight), theme.font);
			g.textAlign = "center";
			g.textBaseline = "middle";
			g.fillStyle = ink([
				251,
				246,
				231
			], .98);
			g.fillText(heroGlyph.char, H.left + H.width * .46, H.top + H.height * .47 + osc - m * .4);
			setFont(g, Math.max(5, Math.min(min * .029, H.height * .12)), 600, "monospace");
			g.textAlign = "left";
			g.textBaseline = "bottom";
			g.fillStyle = ink(paper, .76);
			g.fillText("EDITION " + String(Math.max(0, idx) + 1).padStart(2, "0"), H.left + H.width * .07, H.top + H.height * .94);
			g.restore();
			const n = glyphs.length, cut = Math.max(1, Math.ceil(n * .36)), cut2 = Math.max(cut + 1, Math.ceil(n * .7));
			const chunks = [
				glyphs.slice(0, cut),
				glyphs.slice(cut, cut2),
				glyphs.slice(cut2)
			];
			for (let i = 0; i < 3; i++) {
				const group = chunks[i];
				if (group.length === 0) continue;
				const b = area(frame, layout.blocks[i]);
				const inset = Math.max(1, min * .013), sz = Math.min(b.height * (i === 0 ? .82 : i === 1 ? .69 : .62), b.width * (i === 0 ? .3 : .23)) * lyricsScale;
				const meta = glyphRows(g, group, b.width - 2 * inset, b.height * .88, Math.max(6, sz), i === 0 ? Math.max(theme.weight, 780) : Math.max(560, theme.weight - 70), theme.font, .005, 3);
				const rowH = meta.size * 1.1, y0 = b.top + b.height * .5 - rowH * (meta.rows.length - 1) / 2;
				g.save();
				rect(g, b.left, b.top, b.width, b.height, 1);
				g.clip();
				if (i === 0) {
					g.fillStyle = ink(paper, .94);
					g.fillRect(b.left, b.top, b.width, b.height);
				} else if ((i + k) % 2 === 0) {
					g.fillStyle = ink(rgbMix(paper, p.warm, .17), .94);
					g.fillRect(b.left, b.top + b.height * .15, b.width * .94, b.height * .7);
				}
				const weight = i === 0 ? Math.max(theme.weight, 780) : Math.max(560, theme.weight - 70);
				meta.rows.forEach((row, ri) => {
					let x = b.left + inset + (i === 2 ? Math.min(b.width * .1, (b.width - row.width) / 2) : 0);
					for (const ch of row.items) {
						const current = ch.index === heroGlyph.index, lit = ch.progress > 0, dy = still ? 0 : Math.min(meta.size * .11, m * .24) * (i % 2 ? -1 : 1);
						g.save();
						g.textBaseline = "middle";
						g.textAlign = "left";
						setFont(g, meta.size, weight, theme.font);
						if (lit && cfg.markStyle === "highlight") {
							g.fillStyle = ink(current ? p.warm : i === 0 ? p.secondary : p.mint, current ? .83 : .3);
							g.fillRect(x - 1, y0 + ri * rowH + dy - meta.size * .08, ch.width + 1, meta.size * .39);
						}
						if (cfg.markStyle === "stamp" && lit) {
							g.strokeStyle = ink(current ? p.secondary : p.primary, .77);
							g.lineWidth = current ? 1.8 : .8;
							g.beginPath();
							g.moveTo(x, y0 + ri * rowH + meta.size * .43 + dy);
							g.lineTo(x + ch.width - 1, y0 + ri * rowH + meta.size * .43 + dy);
							g.stroke();
						}
						g.fillStyle = ink(lit && ch.keyword ? ch.keyword : current ? p.secondary : lit ? i === 0 ? p.dark : p.primary : rgbMix(p.dark, paper, .48), .98);
						g.fillText(ch.char, x, y0 + ri * rowH + dy);
						g.restore();
						x += ch.width;
					}
				});
				g.restore();
				g.strokeStyle = ink(i % 2 ? p.secondary : p.primary, .52);
				g.lineWidth = .65;
				g.beginPath();
				g.moveTo(b.left, b.top + b.height * .94);
				g.lineTo(b.left + b.width * .15, b.top + b.height * .94);
				g.stroke();
			}
			const cue = part || next || previous, footer = area(frame, layout.cue);
			if (cue) {
				g.fillStyle = ink(p.dark, .77);
				g.textBaseline = "middle";
				g.textAlign = "left";
				fitFont(g, cue, footer.width, Math.min(min * .035, footer.height * .52) * (part ? f.d.subtitleFontScale ?? 1 : 1), 580, theme.font);
				g.fillText(cue, footer.left, footer.top + footer.height * .46);
			}
		});
	}
	function activate(host) {
		createOriginalStage(host, "lizi-665-color-gazette", defaults, painter, { cover: true });
	}

exports.default = activate;
exports.defaults = defaults;
return exports;
})({});
return ReviewedStage.default;
}
