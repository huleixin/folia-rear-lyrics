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
	const zhWords = typeof Intl?.Segmenter === "function" ? new Intl.Segmenter("zh", { granularity: "word" }) : null;
	const weak = /^[\s\p{P}\p{S}的地得了着过是与和在也而就又不我你他她它这那有把被到从令]/u;
	const isLatin = (s) => /^[\p{L}\p{N}]+$/u.test(s) && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(s);
	const whitespace = /^\s+$/u;
	const visible = (s) => !!s && !whitespace.test(s) && !/^[\p{P}\p{S}]+$/u.test(s);
	const mix = (a, b, p) => a + (b - a) * clamp(p);
	const smooth = (x) => ease(clamp(x));
	const anchors = [
		[.06, .45],
		[.29, .48],
		[.48, .35],
		[.16, .32],
		[.43, .58],
		[.09, .59],
		[.34, .28],
		[.22, .56],
		[.49, .47]
	];
	function spring(t, k, c) {
		t = Math.max(0, t);
		const omega = Math.sqrt(clamp(k, 80, 420)), z = clamp(c, 6, 32) / (2 * omega);
		if (z >= 1) return 1 - Math.exp(-omega * t) * (1 + omega * t);
		const wd = omega * Math.sqrt(1 - z * z);
		return 1 - Math.exp(-z * omega * t) * (Math.cos(wd * t) + z * omega * Math.sin(wd * t) / wd);
	}
	function groupsFor(text, glyphs) {
		const offsets = [];
		let n = 0;
		for (const item of glyphs) {
			offsets.push(n);
			n += item.char.length;
		}
		const endOf = (i) => i < glyphs.length ? offsets[i] : n;
		const list = [];
		if (zhWords) for (const token of zhWords.segment(text)) {
			const first = offsets.findIndex((v) => v === token.index);
			if (first < 0) continue;
			let end = first + 1;
			while (end < glyphs.length && endOf(end) < token.index + token.segment.length) end++;
			list.push({
				from: first,
				to: end,
				text: token.segment,
				word: token.isWordLike === true
			});
		}
		else for (let i = 0; i < glyphs.length; i++) {
			const start = i;
			let token = glyphs[i].char;
			if (isLatin(token)) while (i + 1 < glyphs.length && isLatin(glyphs[i + 1].char)) token += glyphs[++i].char;
			else if (visible(token) && i + 1 < glyphs.length && visible(glyphs[i + 1].char) && !isLatin(glyphs[i + 1].char)) token += glyphs[++i].char;
			list.push({
				from: start,
				to: i + 1,
				text: token,
				word: visible(token)
			});
		}
		return list;
	}
	function emphasisFor(text, glyphs, seed, idx) {
		const tokens = groupsFor(text, glyphs).filter((t) => t.word && visible(t.text));
		const count = glyphs.filter((g) => visible(g.char)).length;
		if (count < 4 || !tokens.length || idx === 0 || hash(seed + ":wide") % 4 === 0) return {
			whole: true,
			from: 0,
			to: glyphs.length
		};
		const scored = tokens.map((t, i) => {
			const elapsed = Math.max(.02, (glyphs[t.to - 1]?.finish ?? 0) - (glyphs[t.from]?.start ?? 0));
			const center = (t.from + t.to) / 2 / Math.max(glyphs.length, 1);
			const size = t.to - t.from;
			const valid = !weak.test(t.text) || size > 1;
			return {
				...t,
				score: (valid ? 2.3 : .2) + Math.min(1.5, elapsed * .65) + Math.min(1, size * .26) + (1 - Math.abs(center - .55)) * .55 + hash(seed + ":" + i) % 257 / 257 * .21
			};
		}).filter((t) => t.to - t.from <= Math.max(5, Math.ceil(glyphs.length * .6)));
		if (!scored.length) return {
			whole: true,
			from: 0,
			to: glyphs.length
		};
		const chosen = scored.sort((a, b) => b.score - a.score)[0];
		let from = chosen.from, to = chosen.to;
		if (count >= 9 && hash(seed + ":broad") % 4 === 0) {
			const start = tokens.filter((t) => t.from >= 2 && t.from <= glyphs.length - 3).find((t) => glyphs.length - t.from >= 4 && glyphs.length - t.from <= 7);
			if (start) {
				from = start.from;
				to = glyphs.length;
			}
		}
		if (to - from === 1 && count >= 6 && hash(seed + ":compound") % 3 === 0) {
			const forward = tokens.find((t) => t.from === to && t.to - from <= 3 && !weak.test(t.text));
			if (forward) to = forward.to;
		}
		return {
			whole: false,
			from,
			to
		};
	}
	function paintTextColor(theme, item) {
		if (item.keyword) return item.keyword;
		return (theme.raw?.isDaylight === true || theme.raw?.isLight === true) && Array.isArray(theme.text) ? theme.text : [
			255,
			254,
			251
		];
	}
	function measured(g, items, size, weight, font, tracking = 0) {
		setFont(g, size, weight, font);
		let width = 0;
		const units = items.map((item) => {
			const advance = g.measureText(item.char).width + tracking;
			width += advance;
			return {
				item,
				advance
			};
		});
		return {
			width: Math.max(0, width),
			units
		};
	}
	function stripSpaces(items) {
		let a = 0, b = items.length;
		while (a < b && whitespace.test(items[a].char)) a++;
		while (b > a && whitespace.test(items[b - 1].char)) b--;
		return items.slice(a, b);
	}
	function rowsFor(g, items, maxW, size, weight, font, tracking, maxRows) {
		let run = [], width = 0, rows = [];
		const m = measured(g, items, size, weight, font, tracking);
		for (const u of m.units) {
			if (u.item.char === "\n" || run.length && width + u.advance > maxW) {
				rows.push({
					units: run,
					width
				});
				run = [];
				width = 0;
				if (u.item.char === "\n") continue;
			}
			if (!run.length && whitespace.test(u.item.char)) continue;
			run.push(u);
			width += u.advance;
		}
		if (run.length) rows.push({
			units: run,
			width
		});
		return rows.length > maxRows ? null : rows;
	}
	function safeFit(g, items, maxW, maxH, size, weight, font, tracking, maxRows = 2) {
		const count = items.length;
		if (!count) return {
			size,
			rows: [],
			width: 0,
			height: 0
		};
		let rows = null;
		for (let i = 0; i < 24; i++) {
			rows = rowsFor(g, items, maxW, size, weight, font, tracking, maxRows);
			if (rows && rows.every((r) => r.width <= maxW + 1) && rows.length * size * 1.13 <= maxH + .1) break;
			rows = null;
			size *= .89;
		}
		if (!rows) {
			size = Math.max(1, Math.min(size, maxW / Math.max(1, count)));
			rows = rowsFor(g, items, maxW, size, weight, font, 0, Math.max(3, maxRows)) || [];
		}
		return {
			size,
			rows,
			width: Math.max(0, ...rows.map((r) => r.width)),
			height: rows.length * size * 1.14
		};
	}
	function placeRun(plan, rowSpec, x, y, kind, weight, tracking) {
		let rowY = y;
		for (const row of rowSpec.rows) {
			let px = x;
			for (const { item, advance } of row.units) {
				if (!whitespace.test(item.char)) plan.push({
					index: item.index,
					x: px + advance / 2,
					y: rowY + rowSpec.size * .53,
					size: rowSpec.size,
					weight,
					kind,
					tracking
				});
				px += advance;
			}
			rowY += rowSpec.size * 1.14;
		}
	}
	function makeLayout(g, f, line, glyphs, idx) {
		const r = f.safe, cfg = f.cfg, theme = f.theme, text = line?.fullText ?? line?.text ?? "", seed = String(f.song.id || f.song.title || "track") + ":" + idx;
		if (!glyphs.length) return {
			items: [],
			bounds: {
				left: r.left,
				top: r.top,
				width: 0,
				height: 0
			}
		};
		const narrow = r.width < r.height * .9;
		const smallPhysical = Math.min(r.width, r.height) < 300;
		const pad = Math.max(4, Math.min(r.width, r.height) * .055), w = Math.max(1, r.width - 2 * pad), h = Math.max(1, r.height - 2 * pad);
		const sz = clamp(cfg.size, .75, 1.3) * clamp(f.lyricsScale, .5, 2);
		const weight = Math.max(theme.weight, 780), normal = Math.max(510, theme.weight - 170);
		const emphasis = emphasisFor(text, glyphs, seed, idx), layout = anchors[(idx * 3 + hash(seed + ":layout") % anchors.length) % anchors.length];
		let originX = r.left + pad + w * layout[0], originY = r.top + pad + h * layout[1];
		const items = [];
		let totalWidth = 0, totalHeight = 0;
		if (emphasis.whole) {
			const desired = Math.min(w * (narrow ? .25 : .107), h * (narrow ? .125 : .136)) * sz;
			const run = safeFit(g, glyphs, w * (narrow ? .93 : .93), h * .42, desired, weight, theme.font, 0, Math.max(2, Math.min(4, Math.ceil(glyphs.length / 10))));
			totalWidth = run.width;
			totalHeight = run.height;
			originX = clamp(originX, r.left + pad, r.left + r.width - pad - totalWidth);
			originY = clamp(originY - totalHeight * .48, r.top + pad, r.top + r.height - pad - totalHeight);
			placeRun(items, run, originX, originY, "main", weight, 0);
		} else {
			const head = stripSpaces(glyphs.slice(0, emphasis.from)), hero = stripSpaces(glyphs.slice(emphasis.from, emphasis.to)), tail = stripSpaces(glyphs.slice(emphasis.to));
			const variation = [
				.135,
				.165,
				.195,
				.215
			][hash(seed + ":hero-scale") % 4];
			const desired = Math.min(w * (narrow ? .39 : .2), h * (hero.length === 1 ? variation * 1.14 : variation)) * sz;
			const heroBox = safeFit(g, hero, w * (narrow ? .76 : .67), h * .34, desired, weight, theme.font, 0, 2);
			const heroSize = heroBox.size;
			const compact = !narrow && head.length >= 3 && hero.length <= 3 && idx % 3 !== 2;
			const above = compact ? head.slice(0, -(head.length > 5 ? 2 : 1)) : head;
			const left = compact ? head.slice(above.length) : [];
			const prefixSize = Math.max(smallPhysical ? 7 : 9, Math.min(heroSize * .18, h * .032)) * Math.min(1.3, sz);
			const sideSize = Math.max(smallPhysical ? 8 : 10, Math.min(heroSize * .25, h * .044)) * Math.min(1.3, sz);
			const suffixSize = Math.max(smallPhysical ? 8 : 10, Math.min(heroSize * .27, h * .05)) * Math.min(1.3, sz);
			const prefix = safeFit(g, above, w * .65, h * .14, prefixSize, normal, theme.font, prefixSize * .14, 2);
			const side = safeFit(g, left, w * .2, h * .11, sideSize, normal, theme.font, sideSize * .05, 1);
			const suffix = safeFit(g, tail, w * .58, h * .16, suffixSize, normal, theme.font, suffixSize * .06, 2);
			const gap = Math.max(3, heroSize * .055);
			const sideMode = !narrow && !compact && heroBox.width + gap + suffix.width < w * .85 && idx % 3 !== 2;
			const leftMode = !compact && !narrow && head.length <= 2 && head.length > 0 && idx % 4 === 1 && heroBox.width + gap + prefix.width < w * .85;
			const upperH = prefix.height && !leftMode ? prefix.height + gap : 0;
			const lowerH = suffix.height && !sideMode ? suffix.height + gap : 0;
			const leftW = compact && side.width ? side.width + gap : leftMode ? prefix.width + gap : 0;
			totalWidth = Math.max(leftW + heroBox.width + (sideMode ? gap + suffix.width : 0), !leftMode ? prefix.width : 0, !sideMode ? leftW + suffix.width : 0);
			totalHeight = upperH + heroBox.height + lowerH;
			originX = clamp(originX, r.left + pad, r.left + r.width - pad - totalWidth);
			originY = clamp(originY - totalHeight * .38, r.top + pad, r.top + r.height - pad - totalHeight);
			const heroX = originX + leftW, heroY = originY + upperH;
			if (above.length) placeRun(items, prefix, compact ? originX : leftMode ? originX : heroX, leftMode ? heroY + heroBox.height * .58 - prefix.height * .5 : originY, "context", normal, prefixSize * .14);
			if (left.length) placeRun(items, side, originX, heroY + heroBox.height * .62 - side.height * .5, "context", normal, sideSize * .05);
			placeRun(items, heroBox, heroX, heroY, "hero", weight, 0);
			if (tail.length) placeRun(items, suffix, sideMode ? heroX + heroBox.width + gap : heroX, sideMode ? heroY + heroBox.height * .57 - suffix.height * .5 : heroY + heroBox.height + gap, "context", normal, suffixSize * .06);
		}
		return {
			items,
			bounds: {
				left: originX,
				top: originY,
				width: totalWidth,
				height: totalHeight
			}
		};
	}
	function timelineGlyphs(line, time, cfg) {
		const items = lyricGlyphs(line, time);
		let i = 0;
		while (i < items.length) {
			let j = i + 1;
			while (j < items.length && items[j].start === items[i].start && items[j].finish === items[i].finish) j++;
			if (j - i > 1) {
				const start = items[i].start, end = items[i].finish;
				const stagger = clamp(cfg.stagger, 12, 95) / 1e3, spacing = Math.min(stagger, Math.max(0, (end - start) * .78 / (j - i - 1)));
				for (let k = i; k < j; k++) items[k].start = start + (k - i) * spacing;
			}
			i = j;
		}
		return items;
	}
	function glyphTone(f, item, idx, fromCurrent) {
		if (fromCurrent && f.glyphs[idx]?.keyword) return {
			...item,
			keyword: f.glyphs[idx].keyword
		};
		return item;
	}
	function renderPlan(f, plan, items, { role, transition = 1, time = f.time, current = false, exitStart = Infinity }) {
		const { g, safe: r, cfg, theme, still, bass } = f;
		const dim = clamp(cfg.dim, 0, 1), baseOpacity = clamp(cfg.opacity, .2, 1);
		const previewGhost = .12 + dim * .23;
		const stiffness = clamp(cfg.stiffness, 80, 420), damping = clamp(cfg.damping, 6, 32);
		for (const p of plan.items) {
			const raw = items[p.index];
			if (!raw) continue;
			const item = glyphTone(f, raw, p.index, current);
			const age = time - item.start, hero = p.kind !== "context";
			let opacity = 1, blur = 0, dy = 0, scale = 1, dx = 0, tint = 0;
			if (!still) {
				if (age < 0) {
					if (!cfg.bg) continue;
					if (!hero && age < -.16) continue;
					const anticipation = smooth((age + .46) / .46);
					opacity = (hero ? previewGhost : .08) * (.43 + .57 * anticipation);
					blur = Math.max(.15, Math.min(20, p.size * .18) * (1 - .32 * anticipation));
					dy = -p.size * .055 * (1 - anticipation);
					scale = 1.035;
				} else {
					const appear = smooth(age / (hero ? .18 : .13));
					opacity = (hero ? previewGhost : .06) + (1 - (hero ? previewGhost : .06)) * appear;
					blur = Math.min(13, p.size * .17) * (1 - appear) ** 1.8;
					const offset = 1 - spring(age, stiffness, damping);
					dy = -p.size * (hero ? .27 : .1) * Math.max(-.36, Math.min(1, offset));
					scale = 1 + Math.max(-.24, Math.min(.25, offset * (hero ? .23 : .095)));
					if (cfg.liquid) dy += p.size * .016 * Math.sin(f.time * 2.2 + p.index * .58) * Math.max(0, 1 - age * .24);
					if (cfg.shake && hero) dy -= bass * p.size * .015 * Math.max(0, 1 - age / .25);
				}
			}
			if (role === "previous") {
				if (!cfg.bg) continue;
				const progressIndex = p.index / Math.max(1, items.length - 1);
				const start = exitStart + (hero ? (p.kind === "main" ? 0 : .065) + progressIndex * .14 : progressIndex * .045);
				const elapsed = Math.max(0, time - start);
				const outgoing = 1 - smooth(elapsed / (hero ? .21 : .15));
				opacity *= outgoing * clamp(transition);
				if (!still) {
					tint = smooth(elapsed / .095) * .72;
					blur += Math.min(18, p.size * .17) * smooth(elapsed / .18);
					dy -= p.size * .07 * (1 - outgoing);
				}
			}
			if (role === "next") {
				opacity *= transition;
				blur = Math.max(blur, Math.min(12, p.size * .14));
			}
			if (opacity * baseOpacity < .012) continue;
			const half = Math.min(p.size * .65, r.width * .075), vhalf = Math.min(p.size * .7, r.height * .13);
			const x = clamp(p.x + dx, r.left + half, r.left + r.width - half), y = clamp(p.y + dy, r.top + vhalf, r.top + r.height - vhalf);
			g.save();
			g.translate(x, y);
			g.scale(scale, scale);
			setFont(g, p.size, p.weight, theme.font);
			g.textAlign = "center";
			g.textBaseline = "middle";
			g.globalAlpha = opacity * baseOpacity;
			const foreground = paintTextColor(theme, item);
			const accent = Array.isArray(theme.accent) ? theme.accent : foreground;
			g.fillStyle = ink(item.keyword ? foreground : foreground.map((c, i) => mix(c, accent[i] ?? c, tint)), 1);
			g.shadowColor = "rgba(22,17,17,.32)";
			g.shadowBlur = Math.max(.2, Math.min(2.5, p.size * .026) * clamp(cfg.glow, .2, 1));
			if (blur > .25) {
				if ("filter" in g) g.filter = "blur(" + blur.toFixed(2) + "px)";
				else g.shadowBlur = blur;
			}
			g.fillText(item.char, 0, 0);
			g.restore();
		}
	}
	function createPainter() {
		const cache = /* @__PURE__ */ new Map();
		let identity = "";
		return function painter(f) {
			const { g, cfg, theme, safe: r, showText, still, idx, line, lines } = f;
			if (!showText || !Array.isArray(lines) || !lines.length) return;
			const track = String(f.song.id ?? f.song.title ?? "");
			if (track !== identity) {
				identity = track;
				cache.clear();
			}
			const planFor = (i) => {
				if (i < 0 || i >= lines.length) return null;
				const l = lines[i], items = timelineGlyphs(l, f.time, cfg);
				if (!items.length) return null;
				const key = JSON.stringify([
					i,
					l.fullText,
					l.startTime,
					l.endTime,
					items.map((x) => [
						x.char,
						x.start,
						x.finish
					]),
					r,
					f.lyricsScale,
					cfg.size,
					cfg.stagger,
					theme.font,
					theme.weight
				]);
				let plan = cache.get(key);
				if (!plan) {
					plan = makeLayout(g, f, l, items, i);
					cache.set(key, plan);
					if (cache.size > 7) cache.delete(cache.keys().next().value);
				}
				return {
					l,
					items,
					plan,
					index: i
				};
			};
			const current = planFor(idx);
			clip(g, r, () => {
				if (still) {
					const picked = current ?? planFor(0);
					if (picked) renderPlan(f, picked.plan, picked.items, {
						role: "current",
						current: true
					});
				} else {
					const t = f.time;
					const previous = planFor(idx - 1);
					if (previous && current && cfg.bg) {
						const exitStart = Math.max(previous.l.endTime, previous.items.at(-1)?.finish ?? 0) + .025;
						if (t - exitStart < .5) renderPlan(f, previous.plan, previous.items, {
							role: "previous",
							time: t,
							exitStart
						});
					}
					if (current) {
						const nextStart = lines[idx + 1]?.startTime ?? Infinity;
						const exitStart = Math.max(current.l.endTime, current.items.at(-1)?.finish ?? 0) + .025;
						const role = t > exitStart ? "previous" : "current";
						if (t - exitStart < .5) renderPlan(f, current.plan, current.items, {
							role,
							current: true,
							exitStart
						});
						const nxt = planFor(idx + 1);
						if (nxt && cfg.bg && nextStart - t <= .46 && nextStart - t > 0) {
							const a = .4 + .45 * smooth(1 - (nextStart - t) / .46);
							renderPlan(f, nxt.plan, nxt.items, {
								role: "next",
								transition: a
							});
						}
					} else {
						const first = planFor(0);
						if (first && cfg.bg && first.l.startTime - t < .75) renderPlan(f, first.plan, first.items, {
							role: "next",
							transition: .8
						});
					}
				}
				if (current && f.part) {
					const cap = String(f.part).trim(), font = Math.max(8, Math.min(24, r.height * .035) * clamp(f.d.subtitleFontScale ?? 1, .65, 2));
					const chars = split(cap).map((char, index) => ({
						char,
						index
					}));
					const spec = safeFit(g, chars, r.width * .8, r.height * .14, font, 510, theme.font, 0, 2);
					g.save();
					g.globalAlpha = .6 * clamp(cfg.opacity, .2, 1);
					g.fillStyle = ink(paintTextColor(theme, {}));
					g.shadowColor = "rgba(12,11,11,.32)";
					g.shadowBlur = 1;
					let y = r.top + r.height * .89 - spec.height * .5;
					for (const row of spec.rows) {
						let x = r.left + (r.width - row.width) / 2;
						setFont(g, spec.size, 510, theme.font);
						g.textBaseline = "middle";
						g.textAlign = "left";
						for (const u of row.units) {
							g.fillText(u.item.char, x, y + spec.size * .5);
							x += u.advance;
						}
						y += spec.size * 1.14;
					}
					g.restore();
				}
			});
		};
	}
	function activate(host) {
		createOriginalStage(host, "lizi-663-spring-verse", defaults, createPainter());
	}

exports.default = activate;
exports.defaults = defaults;
exports.emphasisFor = emphasisFor;
exports.groupsFor = groupsFor;
exports.makeLayout = makeLayout;
exports.spring = spring;
return exports;
})({});
return ReviewedStage.default;
}
