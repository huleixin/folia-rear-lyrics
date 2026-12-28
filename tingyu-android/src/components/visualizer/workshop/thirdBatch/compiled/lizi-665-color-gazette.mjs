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
					const lines = Array.isArray(ctx.lines) ? ctx.lines : [], idx = still && Number.isInteger(ctx.staticLineIndex) && ctx.staticLineIndex >= 0 && ctx.staticLineIndex < lines.length ? ctx.staticLineIndex : lineAt(lines, time, ctx.getLineIndex?.() ?? -1), line = lines[idx] || null;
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
						ctx.lyricDocumentKey ?? JSON.stringify(lines),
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
						lines,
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

// src/components/visualizer/workshop/thirdBatch/upstream/lizi-665-color-gazette/broadsheet.mjs
	const templates = [
		[
			[
				.076,
				.225,
				.37,
				.17,
				0,
				1.22,
				1.82,
				-.061
			],
			[
				.124,
				.435,
				.34,
				.17,
				.72,
				.91,
				1,
				.041
			],
			[
				.079,
				.66,
				.365,
				.18,
				0,
				.99,
				1,
				-.037
			],
			[
				.545,
				.475,
				.395,
				.17,
				.22,
				1.18,
				1.56,
				.062
			],
			[
				.585,
				.745,
				.355,
				.16,
				.74,
				.88,
				1,
				-.053
			]
		],
		[
			[
				.105,
				.217,
				.352,
				.17,
				.62,
				.94,
				1,
				.044
			],
			[
				.077,
				.43,
				.39,
				.17,
				0,
				1.18,
				1.78,
				-.06
			],
			[
				.106,
				.671,
				.36,
				.16,
				.45,
				1.02,
				1,
				.032
			],
			[
				.544,
				.47,
				.392,
				.16,
				0,
				1.1,
				1.45,
				-.039
			],
			[
				.565,
				.745,
				.375,
				.16,
				.54,
				.94,
				1,
				.057
			]
		],
		[
			[
				.536,
				.205,
				.392,
				.17,
				0,
				1.19,
				1.74,
				-.051
			],
			[
				.558,
				.44,
				.38,
				.16,
				.46,
				.97,
				1,
				.058
			],
			[
				.54,
				.69,
				.396,
				.18,
				.15,
				1.08,
				1.15,
				-.038
			],
			[
				.075,
				.54,
				.39,
				.17,
				.52,
				.95,
				1,
				.043
			],
			[
				.085,
				.775,
				.375,
				.16,
				0,
				1.02,
				1.2,
				-.053
			]
		]
	];
	const editionSize = 5;
	const slotAt = (index) => templates[Math.floor(Math.max(0, index) / 5) % templates.length][Math.max(0, index) % 5];
	function focusAt(index, lines) {
		const a = slotAt(index), line = lines[Math.max(0, index)], len = split(line?.fullText || line?.text || "").length;
		const k = clamp((Math.min(14, len) + a[6] - 1) * .026 * a[5] / (a[2] * 1.46), .15, 1);
		return [a[0] + a[2] * (a[4] * (1 - k) + k * .5), a[1] + a[3] * .33];
	}
	const rect = (g, x, y, w, h, c) => {
		g.fillStyle = c;
		g.fillRect(x, y, w, h);
	};
	function typography(g, value, x, y, size, max, weight, font, fill) {
		fitFont(g, value, max, size, weight, font);
		g.fillStyle = fill;
		g.fillText(value, x, y);
	}
	function rule(g, x, y, x2, y2, color, width = .7) {
		g.strokeStyle = color;
		g.lineWidth = width;
		g.beginPath();
		g.moveTo(x, y);
		g.lineTo(x2, y2);
		g.stroke();
	}
	function colors(f) {
		const accent = f.palette || f.theme.accent, dark = [
			77,
			67,
			61
		];
		if (f.cfg.palette === "cobalt") return {
			dark: [
				44,
				57,
				86
			],
			mark: [
				105,
				190,
				222
			],
			muted: [
				103,
				113,
				133
			],
			hero: [
				53,
				97,
				167
			],
			rose: [
				214,
				117,
				159
			],
			sand: [
				235,
				183,
				91
			]
		};
		if (f.cfg.palette === "editorial") return {
			dark: [
				67,
				42,
				45
			],
			mark: [
				237,
				152,
				153
			],
			muted: [
				133,
				98,
				96
			],
			hero: [
				178,
				64,
				78
			],
			rose: [
				228,
				118,
				137
			],
			sand: [
				238,
				186,
				100
			]
		};
		return {
			dark: rgbMix(accent, dark, .86),
			mark: [
				235,
				188,
				99
			],
			muted: rgbMix(accent, [
				129,
				125,
				119
			], .86),
			hero: rgbMix(accent, [
				104,
				142,
				139
			], .78),
			rose: [
				207,
				124,
				132
			],
			sand: [
				222,
				174,
				92
			]
		};
	}
	function sheetPaper(f) {
		const { g, w, h, cfg, noise } = f, paper = cfg.paperTone === "white" ? [
			254,
			254,
			252
		] : [
			250,
			248,
			240
		];
		const bg = g.createLinearGradient(0, 0, w, h);
		bg.addColorStop(0, ink(rgbMix(paper, [
			255,
			255,
			254
		], .55)));
		bg.addColorStop(.65, ink(paper));
		bg.addColorStop(1, ink(rgbMix(paper, [
			234,
			226,
			211
		], .55)));
		g.fillStyle = bg;
		g.fillRect(0, 0, w, h);
		const crease = g.createLinearGradient(w * .477, 0, w * .522, 0);
		crease.addColorStop(0, "rgba(65,49,39,0)");
		crease.addColorStop(.48, "rgba(65,49,39,.075)");
		crease.addColorStop(.56, "rgba(255,255,255,.60)");
		crease.addColorStop(1, "rgba(255,255,255,0)");
		g.fillStyle = crease;
		g.fillRect(w * .477, 0, w * .045, h);
		texture(g, noise, w, h, clamp(cfg.grain) * .17);
	}
	function renderLyrics(f, lines, start) {
		const { g, w, h, theme, cfg, idx, time, lyricsScale, d } = f, p = colors(f);
		const maxScale = clamp(lyricsScale, .5, 2);
		g.textBaseline = "alphabetic";
		g.textAlign = "left";
		for (let k = 0; k < 5; k++) {
			const row = lines[start + k];
			if (!row) continue;
			const i = start + k, live = i === idx, past = i < idx, a = slotAt(i), x = a[0] * w, y = a[1] * h, bw = a[2] * w, bh = a[3] * h;
			const glyphs = lyricGlyphs(row, i === idx ? time : past ? Number(row.endTime) + .01 : -1);
			if (!glyphs.length) continue;
			for (const entry of (Array.isArray(theme.raw.wordColors) ? theme.raw.wordColors : []).slice(0, 128)) {
				const word = String(entry.word || "");
				if (!word || !/^#[0-9a-f]{6}$/i.test(entry.color || "")) continue;
				const pos = String(row.fullText || row.text || "").indexOf(word);
				if (pos >= 0) {
					let off = 0;
					for (const ch of glyphs) {
						if (off >= pos && off < pos + word.length) ch.color = entry.color;
						off += ch.char.length;
					}
				}
			}
			let fs = Math.min(h * .026 * maxScale * a[5], bh * .3, bw * .18), weight = Math.max(a[6] > 1.36 ? 740 : 590, theme.weight - 85 + (a[6] > 1.36 ? 125 : 0)), widths = [];
			for (let trial = 0; trial < 18; trial++) {
				widths = glyphs.map((ch, j) => {
					let s = fs * (j === 0 ? a[6] : 1);
					setFont(g, s, weight, theme.font);
					return {
						ch,
						j,
						s,
						width: g.measureText(ch.char).width + s * .01
					};
				});
				if (widths.reduce((a, b) => a + b.width, 0) < bw * 1.8) break;
				fs *= .91;
			}
			const glyphWidth = widths.reduce((sum, ch) => sum + ch.width, 0);
			const startX = x + Math.max(0, (bw - glyphWidth) * a[4]);
			let rowX = startX, base = y + fs * 1.58;
			for (const thing of widths) {
				const { ch, s, width, j } = thing;
				if (rowX > startX && rowX + width > x + bw) {
					rowX = x;
					base += fs * 1.37;
				}
				const progress = live ? ch.progress : 0;
				if (live && progress > 0 && cfg.markStyle !== "none") {
					const mark = ch.color || ink(p.mark, cfg.markStyle === "stamp" ? .45 : .7);
					g.save();
					g.beginPath();
					g.rect(rowX, base - s * .86, width * progress, s * 1);
					g.clip();
					if (cfg.markStyle === "stamp") {
						g.strokeStyle = mark;
						g.lineWidth = 1.5;
						g.strokeRect(rowX, base - s * .8, width, s * .9);
					} else rect(g, rowX, base - s * .82, width, s * .91, mark);
					g.restore();
				}
				setFont(g, s, weight, theme.font);
				const retained = !live && past && j === 0 && a[6] > 1.4 ? rgbMix(p.sand, p.dark, .1) : null;
				g.fillStyle = ink(retained || (live && progress > 0 || past ? p.dark : p.muted), retained ? .94 : live ? progress > 0 ? .95 : .49 : past ? .7 : .43);
				g.fillText(ch.char, rowX, base);
				rowX += width;
			}
			if (live) {
				const caption = selectCaption(row, d);
				if (caption) typography(g, caption, startX, Math.min(y + bh, base + fs * .8), h * .013, bw, 500, theme.font, ink(p.muted, .82));
			}
		}
	}
	function sheetInk(f) {
		const { g, w, h, theme, cfg, song, showText, lines, start } = f, p = colors(f), edition = Math.floor(start / 5), leftArt = edition % templates.length === 2, tx = (leftArt ? .535 : .075) * w, artX = (leftArt ? .075 : .535) * w;
		g.textBaseline = "alphabetic";
		g.textAlign = "left";
		typography(g, "Folio / Sound", tx, h * .087, h * .06, w * .4, 500, "Georgia, Times New Roman, serif", ink(p.dark, .9));
		typography(g, "MUSIC IN PRINT", tx, h * .107, h * .012, w * .4, 500, theme.font, ink(p.muted, .8));
		typography(g, String(song.title || "听屿") + " / " + String(song.artist || ""), tx, h * .148, h * .025, w * .4, 650, theme.font, ink(p.dark, .86));
		rule(g, tx, h * .158, tx + w * .39, h * .158, ink(p.dark, .58), 1);
		rule(g, tx, h * .162, tx + w * .39, h * .162, ink(p.dark, .22), .55);
		typography(g, String(edition + 1).padStart(2, "0") + "  /  LYRICS PRESS", artX, h * .065, h * .017, w * .41, 600, theme.font, ink(p.muted, .88));
		rule(g, artX, h * .079, artX + w * .405, h * .079, ink(p.dark, .3));
		const bx = artX, by = h * .092, bw = w * .405, bh = h * .307;
		const source = (Array.isArray(f.swatches) && f.swatches.length ? f.swatches : [
			p.hero,
			p.sand,
			p.rose
		]).slice(0, 4), marks = [
			source[0] || p.hero,
			source[1] || p.sand,
			source[2] || p.rose,
			p.dark
		], issue = Math.floor(start / 5) + 1;
		const variant = hash(String(song.id || song.title || "field-notes") + ":" + issue) % 3;
		const paper = [
			245,
			239,
			222
		], bg = rgbMix(marks[0], paper, .45), tone = rgbMix(marks[1], paper, .12);
		rect(g, bx, by, bw, bh, ink(bg));
		g.save();
		g.beginPath();
		g.rect(bx, by, bw, bh);
		g.clip();
		const a = bx + bw * (variant === 1 ? .5 : .37), b = by + bh * .53, r = Math.min(bw, bh) * .46;
		g.fillStyle = ink(tone, .91);
		g.beginPath();
		g.moveTo(bx, by + bh);
		g.bezierCurveTo(bx + bw * .15, by + bh * .08, bx + bw * .68, by + bh * .35, bx + bw * .8, by);
		g.lineTo(bx + bw, by);
		g.lineTo(bx + bw, by + bh);
		g.closePath();
		g.fill();
		g.fillStyle = ink(marks[0], .86);
		g.beginPath();
		g.moveTo(a - r * .72, b + r * .53);
		g.lineTo(a + r * .17, b - r * .92);
		g.bezierCurveTo(a + r, b - r * .4, a + r * .81, b + r * .66, a + r * .1, b + r * .92);
		g.closePath();
		g.fill();
		g.fillStyle = ink(marks[2], .82);
		g.beginPath();
		g.ellipse(a + r * .76, b - r * .22, r * .42, r * .32, -.45, 0, Math.PI * 2);
		g.fill();
		const kern = split(String(song.title || "SOUND").trim())[0] || "S";
		g.save();
		g.translate(bx + bw * (variant === 2 ? .73 : .24), by + bh * .72);
		g.rotate((variant - 1) * .11 - .08);
		setFont(g, bh * .91, 900, theme.font);
		g.fillStyle = ink(paper, .84);
		g.textAlign = "center";
		g.fillText(kern, 0, 0);
		g.restore();
		const step = Math.max(4, bh * .024);
		g.fillStyle = ink(p.dark, .3);
		for (let y = by + bh * .65; y < by + bh * .95; y += step) for (let x = bx + bw * .68; x < bx + bw * .98; x += step) {
			g.beginPath();
			g.arc(x, y, step * .13, 0, Math.PI * 2);
			g.fill();
		}
		rule(g, bx + bw * .055, by + bh * .89, bx + bw * .9, by + bh * .13, ink(p.dark, .4), 1.3);
		rect(g, bx + bw * .049, by + bh * .046, bw * .39, bh * .075, ink(p.dark, .88));
		typography(g, "THE LISTENING ISSUE", bx + bw * .065, by + bh * .103, bh * .046, bw * .35, 650, theme.font, ink(paper, .97));
		typography(g, String(issue).padStart(2, "0"), bx + bw * .86, by + bh * .86, bh * .12, bw * .12, 780, theme.font, ink(p.dark, .87));
		g.restore();
		g.strokeStyle = ink(p.dark, .29);
		g.lineWidth = .8;
		g.strokeRect(bx, by, bw, bh);
		for (let j = 0; j < 4; j++) rect(g, bx + j * bw * .09, by + bh + h * .02, bw * .073, h * .016, ink(marks[j], .93));
		typography(g, "COLOUR STUDY  /  ARCHIVE NO. " + String(issue).padStart(2, "0"), bx + bw * .41, by + bh + h * .035, h * .012, bw * .57, 500, theme.font, ink(p.muted, .8));
		const sx = bx + bw * .01, sy = by + bh + h * .043;
		for (let j = 0; j < 8; j++) rect(g, sx + j * bw * .029, sy, bw * .019, h * .004, ink(marks[j % 4], .75));
		rule(g, tx, h * .91, tx + w * .39, h * .91, ink(p.dark, .23));
		typography(g, "VOL. " + String(issue).padStart(2, "0") + " / TYPE REGISTER", tx, h * .93, h * .013, w * .38, 550, theme.font, ink(p.muted, .75));
		for (let j = 0; j < 72; j++) {
			const ht = h * (.009 + (.5 + .5 * Math.sin(j * 1.7 + j * j * .013)) * .024);
			rect(g, tx + j * w * .00535, h * .973 - ht, w * .0028, ht, ink(marks[j % 4], .48));
		}
		if (showText) renderLyrics(f, lines, start);
	}

// src/components/visualizer/workshop/thirdBatch/upstream/lizi-665-color-gazette/pageTurn.mjs
	function pageTurn(lines, idx, time, still) {
		if (still || idx < 0) return null;
		const start = Math.floor(idx / 5) * 5;
		const boundary = idx % 5 === 0 && start > 0 ? start : (idx + 1) % 5 === 0 ? idx + 1 : -1;
		if (boundary <= 0 || !lines[boundary]) return null;
		const point = Number(lines[boundary].startTime);
		if (!Number.isFinite(point)) return null;
		const previousEnd = Number(lines[boundary - 1]?.endTime), begin = Math.max(point - .74, Math.min(Number.isFinite(previousEnd) ? previousEnd : point - .12, point - .05)), end = begin + .68, pullStart = begin - .64;
		if (time < pullStart || time > end && idx >= boundary || idx < boundary - 1 || idx > boundary) return null;
		return {
			boundary,
			begin,
			end,
			pullStart,
			pull: ease((time - pullStart) / (begin - pullStart)),
			phase: clamp((time - begin) / (end - begin)),
			active: time >= begin && time <= end
		};
	}
	function curledLeaf(phase, pageWorldWidth, columns = 32, rows = 20) {
		const t = ease(phase), wave = Math.sin(Math.PI * t), points = [];
		for (let j = 0; j <= rows; j++) {
			const v = j / rows;
			const twist = (v - .5) * 1.16;
			let x = 0, z = 0;
			for (let i = 0; i <= columns; i++) {
				const u = i / columns, theta = Math.PI * t + wave * ((u - .42) * 1.36 + twist);
				if (i) {
					const mid = (i - .5) / columns, ang = Math.PI * t + wave * ((mid - .42) * 1.36 + twist);
					x += Math.cos(ang) * .5 / columns;
					z += Math.sin(ang) * .5 / columns * pageWorldWidth;
				}
				const lighting = .8 + .16 * Math.abs(Math.cos(theta)) + .04 * Math.sin(Math.PI * v) * wave;
				const paperU = clamp(x + .5);
				const lift = .045 * Math.sin(paperU * Math.PI) + .018 * Math.sin(v * Math.PI) - .038 * Math.exp(-(((paperU - .91) * 17) ** 2)) + .035 * Math.pow(paperU, 10) + .024 * Math.sin(Math.PI * u) * wave + .007;
				points.push(x, .5 - v, z + lift, .5 + .5 * u, v, clamp(lighting, .64, 1));
			}
		}
		return new Float32Array(points);
	}

// src/components/visualizer/workshop/thirdBatch/upstream/lizi-665-color-gazette/gazetteScene3d.mjs
	const identity = () => new Float32Array([
		1,
		0,
		0,
		0,
		0,
		1,
		0,
		0,
		0,
		0,
		1,
		0,
		0,
		0,
		0,
		1
	]);
	function multiply(a, b) {
		const m = /* @__PURE__ */ new Float32Array(16);
		for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) m[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
		return m;
	}
	function perspective(fov, aspect, near, far) {
		const f = 1 / Math.tan(fov / 2), d = near - far;
		return new Float32Array([
			f / aspect,
			0,
			0,
			0,
			0,
			f,
			0,
			0,
			0,
			0,
			(far + near) / d,
			-1,
			0,
			0,
			2 * far * near / d,
			0
		]);
	}
	const sub = (a, b) => a.map((x, i) => x - b[i]);
	const dot = (a, b) => a.reduce((n, x, i) => n + x * b[i], 0);
	const cross = (a, b) => [
		a[1] * b[2] - a[2] * b[1],
		a[2] * b[0] - a[0] * b[2],
		a[0] * b[1] - a[1] * b[0]
	];
	const normalize = (a) => {
		const l = Math.hypot(...a) || 1;
		return a.map((x) => x / l);
	};
	function lookAt(eye, target, up = [
		0,
		1,
		0
	]) {
		const z = normalize(sub(eye, target)), x = normalize(cross(up, z)), y = cross(z, x);
		return new Float32Array([
			x[0],
			y[0],
			z[0],
			0,
			x[1],
			y[1],
			z[1],
			0,
			x[2],
			y[2],
			z[2],
			0,
			-dot(x, eye),
			-dot(y, eye),
			-dot(z, eye),
			1
		]);
	}
	const translation = (x, y, z) => {
		const m = identity();
		m[12] = x;
		m[13] = y;
		m[14] = z;
		return m;
	};
	const scale = (x, y, z) => new Float32Array([
		x,
		0,
		0,
		0,
		0,
		y,
		0,
		0,
		0,
		0,
		z,
		0,
		0,
		0,
		0,
		1
	]);
	const rotationX = (t) => {
		let c = Math.cos(t), s = Math.sin(t);
		return new Float32Array([
			1,
			0,
			0,
			0,
			0,
			c,
			s,
			0,
			0,
			-s,
			c,
			0,
			0,
			0,
			0,
			1
		]);
	};
	const rotationY = (t) => {
		let c = Math.cos(t), s = Math.sin(t);
		return new Float32Array([
			c,
			0,
			-s,
			0,
			0,
			1,
			0,
			0,
			s,
			0,
			c,
			0,
			0,
			0,
			0,
			1
		]);
	};
	const rotationZ = (t) => {
		let c = Math.cos(t), s = Math.sin(t);
		return new Float32Array([
			c,
			s,
			0,
			0,
			-s,
			c,
			0,
			0,
			0,
			0,
			1,
			0,
			0,
			0,
			0,
			1
		]);
	};
	function modelMatrix(rect, w, h, worldH, z, angles) {
		const u = worldH / h, cx = (rect.left + rect.width / 2 - w / 2) * u, cy = (h / 2 - rect.top - rect.height / 2) * u;
		return multiply(translation(cx, cy, z), multiply(rotationZ(angles[2]), multiply(rotationY(angles[1]), multiply(rotationX(angles[0]), scale(rect.width * u, rect.height * u, 1)))));
	}
	const vertex = "#version 300 es\nprecision highp float;\nlayout(location=0) in vec3 aPosition;layout(location=1) in vec2 aUv;layout(location=2) in float aShade;uniform mat4 uMvp;out vec2 vUv;out float vShade;void main(){gl_Position=uMvp*vec4(aPosition,1.0);vUv=aUv;vShade=aShade;}";
	const fragment = "#version 300 es\nprecision mediump float;\nin vec2 vUv;in float vShade;uniform sampler2D uTexture;uniform sampler2D uBackTexture;uniform float uTwoSided;uniform float uOpacity;uniform float uLight;uniform float uShadow;out vec4 outColor;void main(){if(uShadow>=0.0){float t=uShadow;float shift=0.5+cos(t*3.14159265)*0.22;float spread=0.09+sin(t*3.14159265)*0.13;float alpha=exp(-pow((vUv.x-shift)/spread,2.0))*sin(t*3.14159265)*0.30;outColor=vec4(0.16,0.12,0.09,alpha*uOpacity);return;}bool back=uTwoSided>0.5&&!gl_FrontFacing;vec4 c=back?texture(uBackTexture,vec2(1.0-vUv.x,vUv.y)):texture(uTexture,vUv);outColor=vec4(c.rgb*vShade*uLight*(back?0.91:1.0),c.a*uOpacity);}";
	function makeProgram(gl) {
		const shaders = [];
		let p;
		try {
			for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
				const s = gl.createShader(type);
				if (!s) throw Error("gazette_shader_create");
				shaders.push(s);
				gl.shaderSource(s, source);
				gl.compileShader(s);
				if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error("gazette_shader_compile");
			}
			p = gl.createProgram();
			if (!p) throw Error("gazette_program_create");
			for (const s of shaders) gl.attachShader(p, s);
			gl.linkProgram(p);
			if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error("gazette_shader_link");
			return p;
		} catch (e) {
			if (p) gl.deleteProgram(p);
			throw e;
		} finally {
			for (const s of shaders) gl.deleteShader(s);
		}
	}
	function mesh(gl, curved = false, half = 0, leaf = false) {
		const n = leaf ? 32 : curved ? half ? 9 : 18 : 1, m = leaf ? 20 : curved ? 10 : 1, verts = [], indices = [];
		for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
			const u = half < 0 ? i / n * .5 : half > 0 ? .5 + i / n * .5 : i / n, v = j / m;
			const z = curved ? .045 * Math.sin(u * Math.PI) + .018 * Math.sin(v * Math.PI) - .038 * Math.exp(-(((u - .91) * 17) ** 2)) + .035 * Math.pow(u, 10) : 0;
			const shade = curved ? .972 + .026 * Math.cos((u - .31) * Math.PI) - .095 * Math.exp(-(((u - .91) * 26) ** 2)) : 1;
			verts.push(u - .5, .5 - v, z, u, v, shade);
		}
		for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
			const a = j * (n + 1) + i, b = a + 1, c = (j + 1) * (n + 1) + i, d = c + 1;
			indices.push(a, c, b, b, c, d);
		}
		const vao = gl.createVertexArray(), vbo = gl.createBuffer(), ibo = gl.createBuffer();
		if (!vao || !vbo || !ibo) throw Error("gazette_mesh");
		gl.bindVertexArray(vao);
		gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), leaf ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0);
		gl.enableVertexAttribArray(1);
		gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 24, 12);
		gl.enableVertexAttribArray(2);
		gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 24, 20);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(indices), gl.STATIC_DRAW);
		gl.bindVertexArray(null);
		return {
			vao,
			vbo,
			ibo,
			count: indices.length,
			vertexCount: verts.length / 6
		};
	}
	function createPrint(gl, name) {
		const c = document.createElement("canvas");
		c.dataset.gazettePrintLayer = name;
		const g = c.getContext("2d", { alpha: true });
		const texture = gl.createTexture();
		if (!g || !texture) throw Error("gazette_print_texture");
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		return {
			name,
			canvas: c,
			g,
			texture,
			key: ""
		};
	}
	function colorKeywords(glyphs, text, colors) {
		let offset = 0;
		const spans = [];
		for (const entry of colors) {
			const word = String(entry?.word || "").trim(), c = String(entry?.color || "");
			if (!word || word.length > 128 || !/^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(c)) continue;
			let i = text.indexOf(word);
			while (i >= 0 && spans.length < 256) {
				spans.push({
					start: i,
					end: i + word.length,
					color: rgb(c)
				});
				i = text.indexOf(word, i + word.length);
			}
		}
		spans.sort((a, b) => b.end - b.start - (a.end - a.start));
		for (const ch of glyphs) {
			const span = spans.find((s) => offset < s.end && offset + ch.char.length > s.start);
			if (span) ch.keyword = span.color;
			offset += ch.char.length;
		}
	}
	function mountGazette3D(container, ctx, defaults, onFailure) {
		const canvas = document.createElement("canvas");
		canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";
		canvas.dataset.gazetteRenderer = "webgl2-3d";
		canvas.dataset.rendererPainted = "false";
		container.appendChild(canvas);
		let gl;
		try {
			gl = canvas.getContext("webgl2", {
				alpha: true,
				antialias: false,
				depth: true,
				premultipliedAlpha: false,
				preserveDrawingBuffer: false,
				powerPreference: "low-power"
			});
		} catch (error) {
			canvas.remove();
			throw error;
		}
		if (!gl) {
			canvas.remove();
			throw Error("gazette_webgl2_unavailable");
		}
		let program, flat, curved, leftHalf, rightHalf, leaf, prints = [], dead = false, subscriptions = [], palette = null, swatches = [], coverUrl = "", coverRevision = 0, coverImage = null, noise = makeNoise("color-gazette-3d"), rw = 0, rh = 0, checkedFrame = false;
		const dispose = () => {
			if (dead) return;
			dead = true;
			for (const off of subscriptions) off();
			subscriptions = [];
			canvas.removeEventListener("webglcontextlost", lost);
			if (coverImage) {
				coverImage.onload = null;
				coverImage.onerror = null;
			}
			for (const p of prints) {
				gl.deleteTexture(p.texture);
				p.canvas.width = 1;
				p.canvas.height = 1;
			}
			prints = [];
			for (const m of [
				flat,
				curved,
				leftHalf,
				rightHalf,
				leaf
			]) if (m) {
				gl.deleteVertexArray(m.vao);
				gl.deleteBuffer(m.vbo);
				gl.deleteBuffer(m.ibo);
			}
			if (program) gl.deleteProgram(program);
			canvas.remove();
			noise = null;
			if (!gl.isContextLost()) try {
				gl.getExtension("WEBGL_lose_context")?.loseContext();
			} catch {}
		};
		function lost(event) {
			event.preventDefault();
			if (!dead) {
				dispose();
				onFailure?.("gazette_context_lost");
			}
		}
		try {
			program = makeProgram(gl);
			flat = mesh(gl, false);
			curved = mesh(gl, true);
			leftHalf = mesh(gl, true, -1);
			rightHalf = mesh(gl, true, 1);
			leaf = mesh(gl, false, 1, true);
			prints = [
				"backing",
				"print",
				"poster",
				"next"
			].map((name) => createPrint(gl, name));
			gl.useProgram(program);
			gl.uniform1i(gl.getUniformLocation(program, "uTexture"), 0);
			gl.uniform1i(gl.getUniformLocation(program, "uBackTexture"), 1);
			gl.enable(gl.DEPTH_TEST);
			gl.depthFunc(gl.LEQUAL);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
			gl.disable(gl.CULL_FACE);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
			canvas.addEventListener("webglcontextlost", lost);
		} catch (e) {
			dispose();
			throw e;
		}
		const matrixUniform = gl.getUniformLocation(program, "uMvp"), opacityUniform = gl.getUniformLocation(program, "uOpacity"), lightUniform = gl.getUniformLocation(program, "uLight"), twoSided = gl.getUniformLocation(program, "uTwoSided"), shadowUniform = gl.getUniformLocation(program, "uShadow"), depthBits = gl.getParameter(gl.DEPTH_BITS);
		function refreshCover(url) {
			if (url === coverUrl) return;
			coverUrl = url;
			coverRevision++;
			palette = null;
			swatches = [];
			if (coverImage) {
				coverImage.onload = null;
				coverImage.onerror = null;
				coverImage = null;
			}
			if (typeof url !== "string" || !/^https?:|^blob:|^data:image\//i.test(url)) return;
			const image = new Image();
			coverImage = image;
			if (/^https?:/i.test(url)) image.crossOrigin = "anonymous";
			image.onload = () => {
				if (dead || url !== coverUrl) return;
				try {
					const c = document.createElement("canvas");
					c.width = c.height = 12;
					const g = c.getContext("2d");
					g.drawImage(image, 0, 0, 12, 12);
					const d = g.getImageData(0, 0, 12, 12).data;
					let sum = [
						0,
						0,
						0
					], weight = 0, bins = /* @__PURE__ */ new Map();
					for (let i = 0; i < d.length; i += 4) {
						const a = [
							d[i],
							d[i + 1],
							d[i + 2]
						], l = (a[0] + a[1] + a[2]) / 765, k = (.2 + (Math.max(...a) - Math.min(...a)) / 255) * Math.max(.1, 1 - Math.abs(l - .5) * 1.65);
						if (d[i + 3] > 100) {
							for (let j = 0; j < 3; j++) sum[j] += a[j] * k;
							weight += k;
							const key = a.map((x) => Math.floor(x / 48)).join(",");
							let v = bins.get(key) || {
								sum: [
									0,
									0,
									0
								],
								w: 0
							};
							v.sum = v.sum.map((x, j) => x + a[j] * k);
							v.w += k;
							bins.set(key, v);
						}
					}
					if (weight > 0) palette = sum.map((a) => a / weight);
					swatches = [];
					for (const v of Array.from(bins.values()).sort((x, y) => y.w - x.w)) {
						const c = v.sum.map((x) => x / v.w);
						if (swatches.every((x) => Math.hypot(...x.map((a, i) => a - c[i])) > 50)) swatches.push(c);
						if (swatches.length >= 4) break;
					}
				} catch {}
				coverRevision++;
				ctx.requestFrame?.();
			};
			image.onerror = () => {};
			image.src = url;
		}
		const sampleText = (l) => String(l?.fullText ?? l?.text ?? "").trim();
		function makeRects(r, w, h) {
			const ratio = 1.46, width = Math.min(w * .9, h * .88 * ratio), height = width / ratio;
			const paper = {
				left: (w - width) / 2,
				top: (h - height) / 2,
				width,
				height
			};
			return {
				print: paper,
				poster: paper,
				backing: {
					...paper,
					left: paper.left + w * .006,
					top: paper.top + h * .012
				}
			};
		}
		function upload(p, rect, frame, key, quality) {
			const pw = p.name === "poster" || p.name === "next" ? quality === "low" ? 850 : quality === "mid" ? 1140 : 1600 : 640, ph = Math.round(pw * rect.height / rect.width), state = p.name + ":" + pw + ":" + ph + ":" + key;
			if (state === p.key) return;
			if (p.canvas.width !== pw || p.canvas.height !== ph) {
				p.canvas.width = pw;
				p.canvas.height = ph;
			}
			const g = p.g;
			g.setTransform(1, 0, 0, 1, 0, 0);
			g.globalAlpha = 1;
			g.globalCompositeOperation = "source-over";
			g.clearRect(0, 0, pw, ph);
			const data = {
				...frame,
				g,
				w: pw,
				h: ph,
				noise
			};
			if (p.name === "poster" || p.name === "next") sheetInk(data);
			else sheetPaper(data);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, p.texture);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p.canvas);
			const error = gl.getError();
			if (error !== gl.NO_ERROR) throw Error("gazette_texture_" + error);
			p.key = state;
		}
		let lastDrawKey = "";
		function paint(force = false) {
			if (dead) return;
			const w = container.clientWidth, h = container.clientHeight;
			if (!(w > 0 && h > 0)) return;
			if (gl.isContextLost()) return;
			const cfg = {
				...defaults,
				...ctx.getSettings?.() || {}
			}, surf = ctx.getSurface?.() || {}, d = ctx.getDisplay?.() || {}, theme = safeTheme(ctx), q = cfg.quality;
			const quality = q === "low" ? .64 : q === "mid" ? .84 : 1;
			const dpr = Math.max(.5, Math.min(1.8, (+surf.dprLimit || 1) * quality, Math.sqrt(2e6 / (w * h)), 1700 / Math.max(w, h)));
			const nextW = Math.max(1, Math.round(w * dpr)), nextH = Math.max(1, Math.round(h * dpr));
			if (nextW !== rw || nextH !== rh) {
				rw = nextW;
				rh = nextH;
				canvas.width = rw;
				canvas.height = rh;
				gl.viewport(0, 0, rw, rh);
				lastDrawKey = "";
				checkedFrame = false;
			}
			const time = Math.max(0, Number(ctx.lyricTime?.get?.()) || 0), still = ctx.staticMode === true || ctx.isPreview === true, paused = ctx.isPaused?.() === true;
			const song = ctx.song || {}, lines = Array.isArray(ctx.lines) ? ctx.lines : [], idx = lineAt(lines, time, ctx.getLineIndex?.() ?? -1), line = lines[idx] || null;
			const lyricText = sampleText(line), glyphs = lyricGlyphs(line, time), part = selectCaption(line, d), wordColors = Array.isArray(theme.raw.wordColors) ? theme.raw.wordColors.slice(0, 128) : [];
			colorKeywords(glyphs, lyricText, wordColors);
			const progress = glyphs.reduce((sum, ch) => sum + ch.progress, 0) / Math.max(1, glyphs.length), active = glyphs.find((ch) => ch.progress > 0 && ch.progress < 1)?.index ?? glyphs.filter((ch) => ch.progress >= 1).at(-1)?.index ?? 0;
			const age = Math.max(0, time - (+line?.startTime || 0)), transparent = !!(surf.transparent || cfg.transparentBackground || surf.hostBackground), showText = d.showText !== false, safe = readingBounds(ctx, w, h);
			const audio = paused || still ? 0 : clamp(ctx.audio?.getPower?.() ?? 0), bass = paused || still ? 0 : clamp(ctx.audio?.getBands?.()?.bass ?? 0);
			const lyricsScale = clamp(d.lyricsFontScale ?? 1, .5, 2);
			refreshCover(ctx.getCoverUrl?.() || "");
			const themeKey = [
				theme.accent,
				theme.bg,
				theme.text,
				theme.font,
				theme.weight,
				wordColors
			], visualKey = JSON.stringify([
				rw,
				rh,
				time,
				idx,
				lyricsScale,
				part,
				showText,
				still,
				safe,
				cfg,
				themeKey,
				coverRevision,
				paused,
				bass,
				lyricText,
				active,
				sampleText(lines[idx - 1]),
				sampleText(lines[idx + 1]),
				song.id
			]);
			if (!force && lastDrawKey === visualKey) return;
			lastDrawKey = visualKey;
			const turn = pageTurn(lines, idx, time, still);
			const rects = makeRects(safe, w, h), start = Math.max(0, Math.floor(Math.max(0, idx) / 5) * 5);
			const frame = {
				ctx,
				cfg,
				d,
				theme,
				idx,
				glyphs,
				part,
				showText,
				lyricsScale,
				song,
				palette,
				swatches,
				lines,
				start,
				time,
				age,
				still,
				audio,
				bass,
				transparent
			};
			const staticKey = JSON.stringify([
				cfg,
				themeKey,
				coverRevision,
				showText,
				lyricsScale,
				idx,
				start,
				lines.slice(start, start + 5).map((l) => [
					sampleText(l),
					l.translation,
					l.romanization
				]),
				glyphs.map((ch) => [
					ch.char,
					Math.round(ch.progress * 12),
					ch.keyword
				]),
				part,
				song.id,
				song.title,
				song.artist
			]);
			const paperKey = JSON.stringify([
				cfg.paperTone,
				q,
				cfg.grain
			]);
			const priorStart = turn ? turn.boundary - 5 : start, nextStartEdition = turn ? turn.boundary : start;
			const priorFrame = priorStart !== start ? {
				...frame,
				start: priorStart,
				idx: turn.boundary - 1,
				time: Math.max(time, Number(lines[turn.boundary - 1]?.endTime) || time)
			} : frame;
			const nextFrame = {
				...frame,
				start: nextStartEdition,
				idx: idx >= nextStartEdition ? idx : nextStartEdition - 1
			};
			for (const p of prints) if (p.name === "poster") upload(p, rects.poster, priorFrame, staticKey + ":prev:" + priorStart, q);
			else if (p.name === "next") {
				if (turn && turn.phase > 0) upload(p, rects.poster, nextFrame, JSON.stringify([
					cfg,
					themeKey,
					coverRevision,
					showText,
					lyricsScale,
					nextStartEdition,
					idx,
					glyphs.map((ch) => Math.round(ch.progress * 12)),
					song.title,
					song.artist,
					lines.slice(nextStartEdition, nextStartEdition + 5).map((l) => [
						sampleText(l),
						l.translation,
						l.romanization
					]),
					song.id
				]), q);
			} else upload(p, rects[p.name], frame, paperKey, q);
			const baseDistance = 5.15, fov = Math.PI * 41 / 180, worldH = 2 * baseDistance * Math.tan(fov / 2), cinema = cfg.camStyle === "cinema";
			const scaleWorld = worldH / h, page = rects.print, pageW = page.width * scaleWorld, pageH = page.height * scaleWorld;
			const slot = slotAt(Math.max(0, idx)), prior = slotAt(Math.max(0, idx - 1));
			const center = ([x, y]) => [(x - .5) * pageW, (.5 - y) * pageH];
			const currCenter = center(focusAt(Math.max(0, idx), lines)), prevCenter = idx > 0 ? center(focusAt(idx - 1, lines)) : [0, 0];
			const first = idx < 0 || idx % 5 === 0, transition = first ? cinema ? .94 : .7 : cinema ? .66 : .48;
			const lineLength = Math.max(.55, Number(line?.endTime || 0) - Number(line?.startTime || 0));
			const previousTurn = first && idx > 0 ? pageTurn(lines, idx, Number(line?.startTime) || 0, false) : null, pushDelay = previousTurn ? Math.max(0, previousTurn.end - (Number(line?.startTime) || 0)) + .1 : 0;
			const enter = idx < 0 ? 0 : still ? 1 : ease(Math.max(0, age - pushDelay) / Math.min(transition, lineLength * .68));
			const from = first ? [0, 0] : prevCenter;
			const turning = turn ? turn.pull : 0;
			const tCenter = [(from[0] + (currCenter[0] - from[0]) * enter) * (1 - turning), (from[1] + (currCenter[1] - from[1]) * enter) * (1 - turning)];
			const desiredScale = Math.min(safe.width / (page.width * .405) * .91, safe.height / (page.height * .19) * .85);
			const zoom = 1 + (first ? enter : 1) * (Math.max(1.24, Math.min(cinema ? 3.2 : 2.65, desiredScale)) - 1) * (1 - turning);
			const flip = turn?.phase || 0;
			const distance = baseDistance / zoom * (1 - (still ? 0 : .065) * ease(progress) * (1 - turning)) * (1 + Math.sin(flip * Math.PI) * .56);
			const screenScale = scaleWorld * distance / baseDistance, safeCx = safe.left + safe.width / 2, safeCy = safe.top + safe.height / 2;
			const sx = (safeCx - w / 2) * screenScale, sy = (h / 2 - safeCy) * screenScale;
			const xPose = first ? 0 : prior[0] < .5 ? 1 : -1;
			const yPose = first ? 0 : prior[1] < .42 ? -1 : 1;
			const rear = surf.target === "rear";
			const yaw = (cinema ? rear ? .14 : .24 : .08) * (xPose + ((slot[0] < .5 ? 1 : -1) - xPose) * enter) * (1 - turning);
			const pitch = (cinema ? rear ? .085 : .155 : .055) * (yPose + ((slot[1] < .42 ? -1 : 1) - yPose) * enter) * (1 - turning);
			const shake = cfg.shake && !still ? bass * .012 * Math.sin(time * 42) : 0;
			const drift = still || idx < 0 ? 0 : (ease(progress) - .5) * .034 * pageW * (slot[4] > .5 ? -1 : 1) * (1 - turning);
			const target = [
				tCenter[0] - sx * (1 - turning) + shake * (1 - turning) + drift,
				tCenter[1] - sy * (1 - turning),
				0
			];
			const eye = [
				target[0] + Math.sin(yaw) * distance,
				target[1] + Math.sin(pitch + .08 * Math.sin(flip * Math.PI)) * distance,
				Math.cos(yaw) * Math.cos(pitch) * distance
			];
			const roll = (first ? 0 : prior[7]) + ((slot[7] || 0) - (first ? 0 : prior[7])) * enter;
			const bank = (cinema ? 1 : .45) * (rear ? .65 : 1) * roll * (1 - turning);
			const vp = multiply(perspective(fov, w / h, .1, 60), lookAt(eye, target, [
				Math.sin(bank),
				Math.cos(bank),
				0
			]));
			gl.useProgram(program);
			gl.enable(gl.DEPTH_TEST);
			gl.depthMask(true);
			gl.disable(gl.SCISSOR_TEST);
			const bg = theme.bg;
			gl.clearColor(bg[0] / 255, bg[1] / 255, bg[2] / 255, transparent ? 0 : 1);
			gl.clearDepth(1);
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
			const opacity = clamp(cfg.opacity, .2, 1);
			const definitions = {
				backing: {
					rect: rects.backing,
					z: -.07,
					angles: [
						0,
						0,
						-.01
					],
					mesh: curved,
					light: .87
				},
				print: {
					rect: rects.print,
					z: 0,
					angles: [
						0,
						0,
						-.01
					],
					mesh: curved,
					light: 1
				},
				poster: {
					rect: rects.poster,
					z: .004,
					angles: [
						0,
						0,
						-.01
					],
					mesh: curved,
					light: 1
				}
			};
			const models = {};
			function draw(name, alpha, override = {}, backName = null, shadow = -1) {
				const p = prints.find((x) => x.name === (override.texture || name)), def = {
					...definitions[override.base || name],
					...override
				};
				if (!p || !def.mesh) return;
				const model = modelMatrix(def.rect, w, h, worldH, def.z, def.angles), mvp = multiply(vp, model);
				models[name] = {
					z: def.z,
					mvp: Array.from(mvp).map((v) => +v.toFixed(5)),
					rect: def.rect,
					vertices: def.mesh.vertexCount
				};
				gl.activeTexture(gl.TEXTURE0);
				gl.bindTexture(gl.TEXTURE_2D, p.texture);
				gl.activeTexture(gl.TEXTURE1);
				gl.bindTexture(gl.TEXTURE_2D, backName ? prints.find((x) => x.name === backName).texture : p.texture);
				gl.activeTexture(gl.TEXTURE0);
				gl.uniform1f(twoSided, backName ? 1 : 0);
				gl.uniform1f(shadowUniform, shadow);
				gl.uniformMatrix4fv(matrixUniform, false, mvp);
				gl.uniform1f(opacityUniform, alpha);
				gl.uniform1f(lightUniform, def.light);
				gl.bindVertexArray(def.mesh.vao);
				gl.drawElements(gl.TRIANGLES, def.mesh.count, gl.UNSIGNED_SHORT, 0);
			}
			draw("backing", opacity);
			draw("print", opacity);
			const x = Math.max(0, Math.floor(safe.left * rw / w)), y = Math.max(0, Math.floor((h - safe.top - safe.height) * rh / h));
			const sw = Math.max(1, Math.min(rw - x, Math.ceil(safe.width * rw / w))), sh = Math.max(1, Math.min(rh - y, Math.ceil(safe.height * rh / h)));
			const scissorOn = () => {
				gl.enable(gl.SCISSOR_TEST);
				gl.scissor(x, y, sw, sh);
			};
			const scissorOff = () => gl.disable(gl.SCISSOR_TEST);
			const flipping = !!turn && flip > 0 && flip < 1;
			if (!flipping) {
				scissorOn();
				gl.depthMask(false);
				draw("poster", opacity, flip >= 1 ? { texture: "next" } : {});
				gl.depthMask(true);
				scissorOff();
			} else {
				scissorOn();
				gl.depthMask(false);
				draw("poster", opacity, { mesh: leftHalf });
				draw("newRight", opacity, {
					base: "poster",
					texture: "next",
					mesh: rightHalf
				});
				scissorOff();
				draw("turnShadow", opacity, {
					base: "print",
					texture: "print",
					z: .006
				}, null, flip);
				gl.depthMask(true);
				const verts = curledLeaf(flip, pageW);
				gl.bindBuffer(gl.ARRAY_BUFFER, leaf.vbo);
				gl.bufferSubData(gl.ARRAY_BUFFER, 0, verts);
				draw("turnLeaf", opacity, {
					base: "print",
					texture: "print",
					mesh: leaf,
					z: .032
				}, "print");
				scissorOn();
				gl.depthMask(false);
				draw("turnInk", opacity, {
					base: "poster",
					texture: "poster",
					mesh: leaf,
					z: .034
				}, "next");
				scissorOff();
				gl.depthMask(true);
				let maxZ = 0, minX = 0, maxX = 0;
				for (let j = 0; j < verts.length; j += 6) {
					maxZ = Math.max(maxZ, verts[j + 2]);
					minX = Math.min(minX, verts[j]);
					maxX = Math.max(maxX, verts[j]);
				}
				models.turnLeaf = {
					...models.turnLeaf,
					phase: flip,
					maxZ,
					minX,
					maxX,
					front: "old-right",
					back: "new-left"
				};
			}
			gl.bindVertexArray(null);
			if (!checkedFrame) {
				const error = gl.getError();
				if (error !== gl.NO_ERROR) throw Error("gazette_webgl_" + error);
				checkedFrame = true;
			}
			canvas.dataset.rendererPainted = "true";
			canvas.dataset.originalLine = String(idx);
			canvas.dataset.originalClock = time.toFixed(3);
			canvas.dataset.gazetteRenderer = "webgl2-3d";
			canvas.dataset.gazetteCamera = JSON.stringify({
				edition: start,
				slot: Math.max(0, idx) % 5,
				zoom,
				enter,
				pageTurn: turn ? {
					phase: flip,
					pull: turn.pull,
					boundary: turn.boundary,
					active: flipping
				} : null,
				roll: bank,
				swatches: swatches.map((c) => c.map(Math.round)),
				eye: eye.map((v) => +v.toFixed(5)),
				target: target.map((v) => +v.toFixed(5)),
				viewProjection: Array.from(vp).map((v) => +v.toFixed(5))
			});
			canvas.dataset.gazetteDepth = JSON.stringify({
				enabled: gl.isEnabled(gl.DEPTH_TEST),
				bits: depthBits,
				layers: models,
				scissor: {
					x,
					y,
					width: sw,
					height: sh
				}
			});
		}
		const safePaint = (force) => {
			try {
				paint(force);
			} catch (e) {
				if (!dead) {
					dispose();
					onFailure?.(String(e?.message || e));
				}
			}
		};
		const listen = (method, fn) => {
			if (typeof ctx[method] === "function") {
				const off = ctx[method](fn);
				if (typeof off === "function") subscriptions.push(off);
			}
		};
		try {
			listen("onFrame", () => safePaint(false));
			listen("onResize", () => safePaint(true));
			listen("onChange", () => safePaint(true));
			paint(true);
		} catch (e) {
			dispose();
			throw e;
		}
		return dispose;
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
	function painter(f) {
		const { g, w, h, safe, cfg, theme, idx, time, age, still, ctx, transparent, showText } = f;
		const lines = Array.isArray(ctx.lines) ? ctx.lines : [], start = Math.max(0, Math.floor(Math.max(0, idx) / 5) * 5), slot = slotAt(Math.max(0, idx)), prior = slotAt(Math.max(0, idx - 1));
		const pageW = Math.min(w * .9, h * .88 * 1.46), pageH = pageW / 1.46, center = ([x, y]) => [(x - .5) * pageW, (y - .5) * pageH];
		const curr = center(focusAt(Math.max(0, idx), lines)), first = idx < 0 || idx % 5 === 0, prev = first ? [0, 0] : center(focusAt(idx - 1, lines)), cinema = cfg.camStyle === "cinema";
		const earlier = first && idx > 0 ? pageTurn(lines, idx, Number(lines[idx]?.startTime) || 0, false) : null, pushDelay = earlier ? Math.max(0, earlier.end - (Number(lines[idx]?.startTime) || 0)) + .1 : 0;
		const enter = idx < 0 ? 0 : still ? 1 : ease(Math.max(0, age - pushDelay) / Math.min(first ? cinema ? .94 : .7 : cinema ? .66 : .48, Math.max(.55, Number(lines[idx]?.endTime || 0) - Number(lines[idx]?.startTime || 0)) * .68));
		const turn = pageTurn(lines, idx, time, still), turning = turn ? turn.pull : 0, phase = turn?.phase || 0;
		g.canvas.dataset.gazettePageTurn = JSON.stringify(turn ? {
			phase,
			active: phase > 0 && phase < 1,
			boundary: turn.boundary
		} : null);
		const focus = Math.max(1.24, Math.min(cinema ? 3.2 : 2.65, safe.width / (pageW * .405) * .91, safe.height / (pageH * .19) * .85));
		const zoom = 1 + (first ? enter : 1) * (focus - 1) * (1 - turning), tx = (prev[0] + (curr[0] - prev[0]) * enter) * (1 - turning), ty = (prev[1] + (curr[1] - prev[1]) * enter) * (1 - turning);
		if (!transparent && !ctx.getSurface?.()?.hostBackground) {
			g.fillStyle = ink(theme.bg);
			g.fillRect(0, 0, w, h);
		}
		const scene = {
			...f,
			w: pageW,
			h: pageH,
			lines,
			start,
			showText
		};
		const transform = () => {
			g.translate((safe.left + safe.width / 2) * (1 - turning) + w * .5 * turning, (safe.top + safe.height / 2) * (1 - turning) + h * .5 * turning);
			g.rotate(((first ? 0 : prior[7]) + ((slot[7] || 0) - (first ? 0 : prior[7])) * enter) * (cinema ? 1 : .45) * (1 - turning) - .01);
			const scale = zoom / (1 + Math.sin(Math.PI * phase) * .18);
			g.scale(scale, scale);
			g.translate(-pageW / 2 - tx, -pageH / 2 - ty);
		};
		g.globalAlpha = clamp(cfg.opacity, .2, 1);
		g.save();
		transform();
		g.fillStyle = "rgba(24,20,16,.23)";
		g.fillRect(2, 4, pageW, pageH);
		sheetPaper(scene);
		g.restore();
		if (!turn || phase === 0) {
			clip(g, safe, () => {
				g.save();
				transform();
				sheetInk(scene);
				g.restore();
			});
			return;
		}
		const nextScene = {
			...scene,
			start: turn.boundary,
			idx: idx >= turn.boundary ? idx : turn.boundary - 1
		}, oldScene = {
			...scene,
			start: turn.boundary - 5,
			idx: Math.min(idx, turn.boundary - 1)
		};
		if (phase >= 1) {
			clip(g, safe, () => {
				g.save();
				transform();
				sheetInk(nextScene);
				g.restore();
			});
			return;
		}
		clip(g, safe, () => {
			g.save();
			transform();
			clip(g, {
				left: 0,
				top: 0,
				width: pageW * .5,
				height: pageH
			}, () => sheetInk(oldScene));
			clip(g, {
				left: pageW * .5,
				top: 0,
				width: pageW * .5,
				height: pageH
			}, () => sheetInk(nextScene));
			g.restore();
		});
		const cache = f.pageCache;
		function image(which, whichScene, paper) {
			const key = which + ":" + Math.round(pageW) + ":" + Math.round(pageH) + ":" + whichScene.song.id + ":" + whichScene.start + ":" + whichScene.idx + ":" + whichScene.theme.accent + ":" + whichScene.cfg.palette + ":" + whichScene.cfg.paperTone + ":" + whichScene.showText + ":" + whichScene.lyricsScale;
			let item = cache.get(which);
			if (!item) {
				item = {
					canvas: document.createElement("canvas"),
					key: ""
				};
				cache.set(which, item);
			}
			if (item.key === key) return item.canvas;
			const c = item.canvas;
			c.width = Math.max(110, Math.round(pageW));
			c.height = Math.max(80, Math.round(pageH));
			const g = c.getContext("2d");
			g.clearRect(0, 0, c.width, c.height);
			const data = {
				...whichScene,
				g,
				w: c.width,
				h: c.height
			};
			if (paper) sheetPaper(data);
			else sheetInk(data);
			item.key = key;
			return c;
		}
		const paper = image("paper", scene, true), oldInk = image("oldInk", oldScene, false), newInk = image("newInk", nextScene, false);
		const p = ease(phase), wave = Math.sin(Math.PI * p), n = 24, strip = pageW / 2 / n, segments = [];
		let dx = 0;
		for (let i = 0; i < n; i++) {
			const u = (i + .5) / n, ang = Math.PI * p + wave * (u - .42) * 1.36, c = Math.cos(ang), end = dx + c * strip;
			segments.push({
				i,
				x: Math.min(dx, end) + pageW * .5,
				w: Math.max(.1, Math.abs(end - dx)),
				back: c < 0,
				shade: .78 + .2 * Math.abs(c),
				lift: Math.sin(ang) * wave * pageH * .025
			});
			dx = end;
		}
		function strips(oldImage, newImage, paintShadow) {
			g.save();
			transform();
			for (const b of segments) {
				const image = b.back ? newImage : oldImage, sw = image.width / 48, sx = b.back ? image.width * .5 - (b.i + 1) * sw : image.width * .5 + b.i * sw;
				g.drawImage(image, sx, 0, sw, image.height, b.x, -b.lift, b.w + .6, pageH + b.lift);
				if (paintShadow) {
					g.fillStyle = "rgba(37,29,24," + (1 - b.shade) * .46 + ")";
					g.fillRect(b.x, -b.lift, b.w + .6, pageH + b.lift);
				}
			}
			g.restore();
		}
		g.save();
		transform();
		const gradient = g.createLinearGradient(pageW * .22, 0, pageW * .78, 0);
		gradient.addColorStop(0, "rgba(42,25,19,0)");
		gradient.addColorStop(.5, "rgba(42,25,19," + wave * .24 + ")");
		gradient.addColorStop(1, "rgba(42,25,19,0)");
		g.fillStyle = gradient;
		g.fillRect(pageW * .22, 0, pageW * .56, pageH);
		g.restore();
		strips(paper, paper, true);
		clip(g, safe, () => strips(oldInk, newInk, false));
	}
	function activate(host) {
		const makeFallback = (ctx) => {
			let entry;
			const pageCache = /* @__PURE__ */ new Map();
			createOriginalStage({ registries: { visualizers: { register: (v) => {
				entry = v;
			} } } }, "lizi-665-color-gazette", defaults, (f) => painter({
				...f,
				ctx,
				pageCache
			}), { cover: true });
			return entry;
		};
		const fallback = makeFallback(null);
		host.registries.visualizers.register({
			...fallback,
			mount(container, ctx) {
				let clean3d = null, clean2d = null, stopped = false, usingFallback = false;
				const useFallback = (reason) => {
					if (stopped || usingFallback) return;
					usingFallback = true;
					clean3d?.();
					clean3d = null;
					clean2d = makeFallback(ctx).mount(container, ctx);
					const canvas = container.querySelector("canvas");
					if (canvas) {
						canvas.dataset.gazetteRenderer = "canvas2d-fallback";
						canvas.dataset.gazetteFallbackReason = String(reason || "webgl2_unavailable");
					}
				};
				try {
					clean3d = mountGazette3D(container, ctx, defaults, useFallback);
				} catch (error) {
					useFallback(error?.message || "webgl2_unavailable");
				}
				return () => {
					stopped = true;
					clean3d?.();
					clean2d?.();
					clean3d = clean2d = null;
				};
			}
		});
	}

exports.default = activate;
exports.defaults = defaults;
return exports;
})({});
return ReviewedStage.default;
}
