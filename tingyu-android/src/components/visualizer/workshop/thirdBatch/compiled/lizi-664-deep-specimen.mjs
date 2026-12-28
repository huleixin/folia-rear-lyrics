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
	function placeReadingLayer(node, bounds) {
		node.dataset.workshopReading = "true";
		Object.assign(node.style, {
			inset: "auto",
			left: bounds.left + "px",
			top: bounds.top + "px",
			width: bounds.width + "px",
			height: bounds.height + "px",
			boxSizing: "border-box"
		});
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

// src/components/visualizer/workshop/thirdBatch/upstream/lizi-664-deep-specimen/archiveSample.mjs
	function analyzePixels(bytes, size) {
		if (!bytes || bytes.length !== size * size * 4) return null;
		const luminance = new Float32Array(size * size), edges = new Float32Array(size * size);
		let hue = [
			0,
			0,
			0
		], total = 0, valid = 0;
		for (let i = 0; i < size * size; i++) {
			const r = bytes[i * 4], g = bytes[i * 4 + 1], b = bytes[i * 4 + 2], a = bytes[i * 4 + 3] / 255;
			luminance[i] = (r * .2126 + g * .7152 + b * .0722) / 255 * a;
			if (a > .25) {
				valid++;
				const weight = a * (.25 + .75 * ((Math.max(r, g, b) - Math.min(r, g, b)) / 255));
				hue[0] += r * weight;
				hue[1] += g * weight;
				hue[2] += b * weight;
				total += weight;
			}
		}
		if (valid < size * size * .08 || !total) return null;
		for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) {
			const i = y * size + x, dx = luminance[i + 1] - luminance[i - 1], dy = luminance[i + size] - luminance[i - size];
			edges[i] = clamp(Math.hypot(dx, dy) * 2.3);
		}
		return {
			size,
			luminance,
			edges,
			color: hue.map((v) => v / total)
		};
	}
	function imagePixels(image, doc) {
		const side = 52, c = doc.createElement("canvas");
		c.width = c.height = side;
		const g = c.getContext("2d", { willReadFrequently: true });
		if (!g) return null;
		try {
			g.drawImage(image, 0, 0, side, side);
			return analyzePixels(g.getImageData(0, 0, side, side).data, side);
		} catch {
			return null;
		}
	}
	function archiveSource(doc, onChange) {
		let image = null, url = "", state = "no-source", data = null, revision = 0, dead = false;
		function cancel() {
			if (image) {
				image.onload = image.onerror = null;
				image = null;
			}
		}
		function update(next) {
			next = typeof next === "string" ? next : "";
			if (dead || next === url) return false;
			url = next;
			cancel();
			data = null;
			revision++;
			if (!next) {
				state = "no-source";
				return true;
			}
			if (!/^(?:https?:\/\/|blob:|data:image\/)/i.test(next)) {
				state = "unavailable";
				return true;
			}
			state = "sampling";
			const token = revision, im = new Image();
			image = im;
			if (/^https?:/i.test(next)) im.crossOrigin = "anonymous";
			im.decoding = "async";
			const finish = (ok) => {
				if (dead || token !== revision || image !== im) return;
				data = ok ? imagePixels(im, doc) : null;
				state = data ? "ready" : "unavailable";
				revision++;
				cancel();
				onChange?.();
			};
			im.onload = () => finish(true);
			im.onerror = () => finish(false);
			im.src = next;
			return true;
		}
		return {
			update,
			snapshot: () => ({
				state,
				data,
				revision
			}),
			dispose() {
				dead = true;
				revision++;
				cancel();
				data = null;
			}
		};
	}
	function proceduralSample(seed) {
		const size = 52, luminance = /* @__PURE__ */ new Float32Array(2704), edges = /* @__PURE__ */ new Float32Array(2704), phase = hash(seed) % 997 / 997 * Math.PI * 2;
		const data = /* @__PURE__ */ new Uint8Array(10816);
		for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
			const a = (x - size / 2) / size, b = (y - size / 2) / size, angle = Math.atan2(b, a), r = Math.hypot(a, b);
			const shells = .5 + .5 * Math.cos(41 * r + 3 * Math.sin(4 * angle + phase) + 1.6 * Math.sin(a * 18 - b * 7));
			const grain = Math.exp(-Math.pow(r * 2.6, 4)), v = clamp(shells * grain);
			const at = (y * size + x) * 4;
			data[at] = v * 255;
			data[at + 1] = v * 243;
			data[at + 2] = v * 218;
			data[at + 3] = 255;
		}
		return analyzePixels(data, size) ?? {
			size,
			luminance,
			edges,
			color: [
				179,
				140,
				108
			]
		};
	}
	function makeAnalysisRaster(doc, sample, mode, slices, accent) {
		if (!sample) return null;
		const c = doc.createElement("canvas");
		c.width = c.height = 104;
		const g = c.getContext("2d");
		if (!g) return null;
		const n = sample.size, pix = c.width / n, steps = Math.round(clamp(slices, 3, 7));
		const active = rgbMix([
			244,
			237,
			225
		], accent, .28), light = rgbMix([
			207,
			196,
			179
		], accent, .32);
		if (mode === "halftone") {
			const stride = 3;
			for (let y = 2; y < n; y += stride) for (let x = 2; x < n; x += stride) {
				const i = y * n + x, v = sample.luminance[i], quant = Math.round(v * steps) / steps, r = (.2 + Math.pow(v, .75) * 1.08) * pix;
				g.fillStyle = ink(light, .14 + quant * .72);
				g.beginPath();
				g.arc((x + .5) * pix, (y + .5) * pix, r, 0, Math.PI * 2);
				g.fill();
			}
			return c;
		}
		const d = g.createImageData(c.width, c.height);
		for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
			const i = Math.min(n - 1, Math.floor(y / pix)) * n + Math.min(n - 1, Math.floor(x / pix)), value = sample.luminance[i], edge = sample.edges[i];
			const v = Math.round(value * steps) / steps;
			const strength = mode === "edge" ? Math.pow(edge, .75) : mode === "negative" ? Math.pow(1 - v, 1.25) * .58 + edge * .33 : v * .44 + edge * .72;
			const a = clamp(strength) * .83, offset = (y * c.width + x) * 4;
			d.data[offset] = active[0];
			d.data[offset + 1] = active[1];
			d.data[offset + 2] = active[2];
			d.data[offset + 3] = a * 255;
		}
		g.putImageData(d, 0, 0);
		return c;
	}

// src/components/visualizer/workshop/thirdBatch/upstream/lizi-664-deep-specimen/archiveLyrics.mjs
	const modes = [
		"strip",
		"vertical",
		"center",
		"lower"
	];
	function layoutFor(index) {
		if (index < 0) return {
			kind: "none",
			side: "left",
			cycle: 0
		};
		const cycle = Math.floor(index / 4), kind = modes[index % 4];
		return {
			kind,
			side: kind === "vertical" && cycle % 2 === 0 ? "right" : "left",
			cycle
		};
	}
	function measure(g, items, size, font, weight, gap, maxW, maxRows, maxH) {
		const source = items.map((x) => x.char);
		let px = Math.max(1, size), rows = [], step = px * 1.19;
		for (let pass = 0; pass < 20; pass++) {
			setFont(g, px, weight, font);
			step = px * 1.23;
			const widths = source.map((char) => Math.max(px * .15, g.measureText(char).width) + px * gap);
			const total = widths.reduce((a, b) => a + b, 0);
			const count = Math.max(1, Math.ceil(total / maxW)), limit = count > 1 ? Math.min(maxW, total / count * 1.14) : maxW;
			rows = [];
			let current = [], used = 0;
			for (let i = 0; i < source.length; i++) {
				const width = widths[i];
				if (current.length && used + width > limit) {
					rows.push({
						items: current,
						width: used - px * gap
					});
					current = [];
					used = 0;
				}
				if (!current.length && /^\s+$/.test(source[i])) continue;
				current.push({
					index: i,
					x: used + (width - px * gap) * .5,
					width: width - px * gap
				});
				used += width;
			}
			if (current.length) rows.push({
				items: current,
				width: used - px * gap
			});
			if (rows.length <= maxRows && rows.length * step <= maxH || px <= 7) break;
			px *= .87;
		}
		return {
			rows,
			px,
			step
		};
	}
	function geometry(g, glyphs, r, font, weight, scale, descriptor, rear) {
		const { kind, side, cycle } = descriptor, min = Math.min(r.width, r.height), w = r.width, h = r.height;
		const x0 = r.left, y0 = r.top, compact = w < 280 || h < 220;
		if (kind === "vertical") {
			const chars = glyphs.map((x, i) => ({
				char: x.char,
				index: i
			})).filter((x) => !/^\s+$/u.test(x.char)), maxH = h * .66;
			let slot = Math.max(9, min * (compact ? .1 : rear ? .067 : .046) * scale);
			let columns = Math.max(1, Math.ceil(chars.length * slot / maxH));
			columns = Math.min(compact ? 3 : 4, columns);
			const rows = Math.ceil(chars.length / columns);
			slot = Math.min(slot, maxH / Math.max(1, rows));
			const px = slot * .81, cell = Math.max(px * 1.16, slot), pad = Math.max(2, px * .2), boxW = columns * cell + pad * 2, boxH = rows * slot + pad * 2;
			const x = side === "right" ? x0 + w - w * .053 - boxW : x0 + w * .053;
			const y = clamp(y0 + h * .49 - boxH * .5, y0 + h * .14, y0 + h * .84 - boxH);
			return {
				kind,
				side,
				px,
				slots: chars.map((c, i) => {
					const col = Math.floor(i / rows), row = i % rows;
					return {
						index: c.index,
						x: x + pad + cell * (columns - col - .5),
						y: y + pad + slot * (row + .5),
						width: px
					};
				}),
				box: {
					x,
					y,
					w: boxW,
					h: boxH
				},
				vertical: true
			};
		}
		const isStrip = kind === "strip", isCenter = kind === "center";
		const preferred = isStrip ? min * (compact ? .09 : rear ? .055 : .027) : isCenter ? min * (compact ? .17 : rear ? .158 : cycle % 2 === 0 ? .141 : .105) : min * (compact ? .118 : rear ? .095 : .07);
		const maxW = w * (isStrip ? .75 : isCenter ? .94 : .88), maxH = h * (isStrip ? .21 : isCenter ? .55 : .32);
		const letterGap = isCenter ? .005 : isStrip ? .025 : .16, maxRows = compact ? 3 : isCenter ? rear ? 2 : w / h > 1.12 ? 1 : 2 : 2;
		const result = measure(g, glyphs, Math.max(isStrip ? 10 : 12, preferred * scale), font, weight, letterGap, maxW, maxRows, maxH);
		const maxLineWidth = Math.max(0, ...result.rows.map((row) => row.width)), pad = isCenter ? 0 : Math.max(2, result.px * (isStrip ? .27 : .22));
		const boxW = Math.min(w * .95, maxLineWidth + pad * 2), boxH = result.rows.length * result.step + pad * 2;
		const x = isCenter ? x0 + (w - boxW) / 2 : x0 + w * (isStrip ? .055 : .06);
		const centerY = y0 + h * (isStrip ? .57 : isCenter ? .51 : .715);
		const y = clamp(centerY - boxH / 2, y0 + h * .1, y0 + h * .87 - boxH);
		const slots = result.rows.flatMap((row, i) => row.items.map((item) => ({
			...item,
			x: x + pad + item.x + (isCenter ? (maxLineWidth - row.width) * .5 : 0),
			y: y + pad + result.step * (i + .5)
		})));
		return {
			kind,
			side,
			px: result.px,
			slots,
			box: {
				x,
				y,
				w: boxW,
				h: boxH
			},
			vertical: false
		};
	}
	function lyricCompositor() {
		let key = "", cache = /* @__PURE__ */ new Map();
		function geom(g, glyphs, r, font, weight, scale, index, rear) {
			const base = JSON.stringify([
				r,
				font,
				weight,
				scale,
				rear
			]);
			if (base !== key) {
				key = base;
				cache.clear();
			}
			const descriptor = layoutFor(index), id = index + ":" + glyphs.map((x) => x.char).join("");
			if (!cache.has(id)) {
				if (cache.size > 12) cache.delete(cache.keys().next().value);
				cache.set(id, geometry(g, glyphs, r, font, weight, scale, descriptor, rear));
			}
			return cache.get(id);
		}
		function draw(g, glyphs, layout, theme, accent, alpha, enter, isLight) {
			if (!layout || !layout.slots.length) return;
			const { box, kind, px, vertical } = layout, strip = kind === "strip", panel = kind === "vertical" || kind === "lower";
			const fg = isLight ? [
				42,
				31,
				31
			] : [
				250,
				246,
				241
			], base = isLight ? [
				46,
				39,
				38
			] : [
				242,
				226,
				206
			];
			g.save();
			g.globalAlpha *= clamp(alpha);
			const baseAlpha = g.globalAlpha;
			if (strip) {
				g.fillStyle = ink([
					252,
					249,
					244
				], .97);
				g.fillRect(box.x, box.y, box.w, box.h);
				g.fillStyle = ink(accent, .76);
				g.fillRect(box.x - 3, box.y, 2, Math.max(2, px * .2));
			} else if (panel) {
				g.strokeStyle = ink(fg, .42);
				g.lineWidth = Math.max(.6, Math.min(1, px * .03));
				g.strokeRect(box.x + .5, box.y + .5, Math.max(1, box.w - 1), Math.max(1, box.h - 1));
			}
			setFont(g, px, theme.weight, theme.font);
			g.textAlign = "center";
			g.textBaseline = "middle";
			g.shadowColor = strip ? "transparent" : isLight ? "rgba(245,238,222,0.18)" : "rgba(10,7,5,.30)";
			g.shadowBlur = strip ? 0 : Math.max(.5, px * .035);
			for (const pos of layout.slots) {
				const ch = glyphs[pos.index];
				if (!ch || /^\s+$/u.test(ch.char)) continue;
				const progress = clamp(ch.progress);
				const current = strip ? [
					34,
					27,
					23
				] : ch.keyword ? rgbMix(fg, ch.keyword, .72) : fg;
				g.globalAlpha = baseAlpha * (strip ? .28 : isLight ? .25 : .25);
				g.fillStyle = ink(strip ? [
					89,
					80,
					76
				] : base, 1);
				g.fillText(ch.char, pos.x, pos.y);
				if (progress > 0) {
					g.save();
					g.globalAlpha = baseAlpha;
					if (progress < 1) {
						g.beginPath();
						if (vertical) g.rect(pos.x - px * .83, pos.y - px * .68, px * 1.66, px * 1.36 * progress);
						else g.rect(pos.x - pos.width * .52 - px * .025, pos.y - px * .72, (pos.width + px * .05) * progress, px * 1.44);
						g.clip();
					}
					g.fillStyle = ink(current, 1);
					g.fillText(ch.char, pos.x, pos.y);
					g.restore();
				}
			}
			g.restore();
		}
		function paint(g, frame) {
			const { safe: r, line, lines, index, time, staticMode, theme, scale, accent, isLight, wordColors, rear } = frame;
			if (index < 0 || !line) return layoutFor(index);
			const glyphs = decorate(lyricGlyphs(line, time), line, wordColors);
			if (!glyphs.length) return layoutFor(-1);
			const current = geom(g, glyphs, r, theme.font, theme.weight, scale, index, rear);
			const age = Math.max(0, time - (+line.startTime || 0)), arrival = staticMode ? 1 : ease(age / .18), previous = index > 0 ? lines[index - 1] : null;
			clip(g, r, () => {
				if (previous && !staticMode && age < .18) {
					const outgoing = decorate(lyricGlyphs(previous, time), previous, wordColors);
					const old = geom(g, outgoing, r, theme.font, theme.weight, scale, index - 1, rear);
					if (old?.kind !== current?.kind) draw(g, outgoing, old, theme, accent, (1 - arrival) * .62, 0, isLight);
				}
				draw(g, glyphs, current, theme, accent, .42 + .58 * arrival, 1 - arrival, isLight);
			});
			return {
				kind: current.kind,
				side: current.side,
				box: current.box,
				px: current.px
			};
		}
		return {
			paint,
			clear() {
				key = "";
				cache.clear();
			}
		};
	}
	function decorate(glyphs, line, colors) {
		const text = String(line.fullText ?? line.text ?? "").trim(), ranges = [];
		if (Array.isArray(colors)) for (const value of colors.slice(0, 128)) {
			const needle = String(value?.word ?? "").trim(), h = String(value?.color ?? "");
			if (!needle || !/^#[\da-f]{3}(?:[\da-f]{3})?$/i.test(h)) continue;
			const hex = h.length === 4 ? h.slice(1).split("").map((s) => s + s).join("") : h.slice(1), rgb = [
				0,
				2,
				4
			].map((i) => parseInt(hex.slice(i, i + 2), 16));
			let pos = 0;
			while (pos < text.length && ranges.length < 256) {
				const at = text.indexOf(needle, pos);
				if (at < 0) break;
				ranges.push({
					start: at,
					end: at + needle.length,
					rgb
				});
				pos = at + needle.length;
			}
		}
		ranges.sort((a, b) => b.end - b.start - (a.end - a.start));
		let offset = 0;
		for (const ch of glyphs) {
			const match = ranges.find((r) => offset < r.end && offset + ch.char.length > r.start);
			if (match) ch.keyword = match.rgb;
			offset += ch.char.length;
		}
		return glyphs;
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
	const enums = {
		quality: [
			"low",
			"mid",
			"high"
		],
		mode: [
			"auto",
			"xray",
			"edge",
			"halftone",
			"negative"
		],
		subject: ["cover", "specimen"],
		tint: [
			"off",
			"light",
			"deep"
		]
	};
	const numberLimits = {
		opacity: [.2, 1],
		slices: [3, 7],
		frames: [0, 1],
		dust: [0, 1]
	};
	function validated(ctx) {
		const raw = ctx.getSettings?.() || {}, s = { ...defaults };
		for (const [k, v] of Object.entries(defaults)) if (enums[k] && enums[k].includes(raw[k])) s[k] = raw[k];
		else if (numberLimits[k] && typeof raw[k] === "number" && Number.isFinite(raw[k])) s[k] = clamp(raw[k], ...numberLimits[k]);
		else if (typeof v === "boolean" && typeof raw[k] === "boolean") s[k] = raw[k];
		return s;
	}
	const modeAt = (cfg, index) => cfg.mode === "auto" ? [
		"xray",
		"edge",
		"negative",
		"halftone"
	][Math.max(0, index) % 4] : cfg.mode;
	function lineAtTime(lines, time, hint) {
		if (lines[hint] && time >= +lines[hint].startTime && time <= +lines[hint].endTime) return hint;
		let low = 0, high = lines.length - 1, out = -1;
		while (low <= high) {
			const mid = low + high >> 1;
			if (+lines[mid].startTime <= time) {
				out = mid;
				low = mid + 1;
			} else high = mid - 1;
		}
		return out;
	}
	function newCanvas(doc) {
		const c = doc.createElement("canvas");
		c.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";
		c.setAttribute("aria-hidden", "true");
		return c;
	}
	function resizeCanvas(c, width, height, dpr) {
		const w = Math.max(1, Math.round(width * dpr)), h = Math.max(1, Math.round(height * dpr));
		const changed = c.width !== w || c.height !== h;
		if (c.width !== w) c.width = w;
		if (c.height !== h) c.height = h;
		return changed;
	}
	function begin(g, c, w, h, opacity) {
		g.setTransform(c.width / Math.max(1, w), 0, 0, c.height / Math.max(1, h), 0, 0);
		g.globalAlpha = 1;
		g.globalCompositeOperation = "source-over";
		g.clearRect(0, 0, w, h);
		g.globalAlpha = opacity;
	}
	function luminance(c) {
		return (c[0] * .2126 + c[1] * .7152 + c[2] * .0722) / 255;
	}
	function accentOf(cfg, data, theme) {
		const base = [
			186,
			165,
			139
		];
		if (cfg.tint === "off") return [
			146,
			177,
			195
		];
		const source = data?.color ?? theme.accent;
		return rgbMix(base, source, cfg.tint === "deep" ? .63 : .2);
	}
	function scanPosition(time, staticMode = false) {
		return staticMode ? .18 : ((time / 3.2 + .36) % 1 + 1) % 1;
	}
	function overlayPainter() {
		let particles = [], seedKey = "";
		function motion(seed, count) {
			if (seedKey !== seed) {
				seedKey = seed;
				const rr = rng(seed);
				particles = Array.from({ length: 160 }, () => [
					rr(),
					rr(),
					rr(),
					rr()
				]);
			}
			return particles.slice(0, count);
		}
		function paint(g, frame) {
			const { w, h, cfg, time, staticMode, audio, bass, accent, isLight, baseFill, backdrop, seed } = frame;
			const t = staticMode ? 0 : time, fg = isLight ? [
				54,
				37,
				28
			] : [
				250,
				239,
				222
			], min = Math.min(w, h), frameDensity = cfg.frames;
			if (baseFill) {
				g.fillStyle = ink(backdrop, 1);
				g.fillRect(0, 0, w, h);
			}
			const drift = cfg.camera && !staticMode ? Math.sin(t * .24) * min * .005 : 0;
			const step = Math.max(15, Math.min(h * .17, w * .1) / (.72 + .38 * frameDensity));
			const ox = (drift % step + step) % step, oy = 0;
			g.lineWidth = Math.max(.45, Math.min(.7, min * .001));
			g.strokeStyle = ink(fg, .034 + frameDensity * .052);
			g.beginPath();
			for (let x = ox; x < w; x += step) {
				g.moveTo(x, 0);
				g.lineTo(x, h);
			}
			for (let y = oy; y < h; y += step) {
				g.moveTo(0, y);
				g.lineTo(w, y);
			}
			g.stroke();
			if (frameDensity > .1) {
				g.strokeStyle = ink(fg, .09 * frameDensity);
				g.strokeRect(.5, .5, w - 1, h - 1);
			}
			const ps = motion(seed, Math.round((cfg.quality === "low" ? 58 : cfg.quality === "mid" ? 88 : 126) * cfg.dust)), wrap = (v) => (v % 1 + 1) % 1;
			g.lineWidth = .5;
			for (const p of ps) {
				const x = wrap(p[0] + t * .0022 * (p[2] - .5)) * w, y = wrap(p[1] - t * .0041 * (.2 + .8 * p[3])) * h;
				const a = (.07 + p[2] * .21) * (1 + audio * .14), size = Math.max(.48, min * (64e-5 + .00135 * p[3] * p[3]));
				g.fillStyle = ink(fg, a);
				g.beginPath();
				g.arc(x, y, size, 0, Math.PI * 2);
				g.fill();
			}
			const scan = scanPosition(t, staticMode);
			const micro = cfg.shake && !staticMode ? Math.sin(t * 23) * bass * min * .0016 : 0;
			const y = h * (.024 + scan * .49) + micro, x0 = w * .058, x1 = w * .943;
			const gl = Math.max(.7, min * .006), grad = g.createLinearGradient(0, y - gl, 0, y + gl);
			grad.addColorStop(0, ink(fg, 0));
			grad.addColorStop(.43, ink(accent, .05));
			grad.addColorStop(.5, ink(fg, .18 + audio * .07));
			grad.addColorStop(.57, ink(accent, .05));
			grad.addColorStop(1, ink(fg, 0));
			g.fillStyle = grad;
			g.fillRect(x0, y - gl, x1 - x0, gl * 2);
			g.strokeStyle = ink(fg, .19 + frameDensity * .11);
			g.lineWidth = Math.max(.5, min * .001);
			g.beginPath();
			g.moveTo(x0, y + .5);
			g.lineTo(x1, y + .5);
			g.stroke();
		}
		return {
			paint,
			dispose() {
				particles = [];
			}
		};
	}
	function badge(g, label, x, y, fs, fg, { align = "left", maxW = Infinity, secondary = "", fill = null } = {}) {
		setFont(g, fs, 600, "monospace");
		const w = Math.min(maxW, Math.max(g.measureText(label).width, secondary ? g.measureText(secondary).width : 0) + fs * .65), h = fs * (secondary ? 2.35 : 1.68), xx = align === "right" ? x - w : align === "center" ? x - w * .5 : x;
		if (fill) {
			g.fillStyle = ink(fill, .83);
			g.fillRect(xx + .5, y + .5, Math.max(1, w - 1), Math.max(1, h - 1));
		}
		g.strokeStyle = ink(fg, .65);
		g.lineWidth = Math.max(.55, fs * .057);
		g.strokeRect(xx + .5, y + .5, Math.max(1, w - 1), Math.max(1, h - 1));
		g.textAlign = "center";
		g.textBaseline = "middle";
		g.fillStyle = ink(fg, .87);
		fitFont(g, label, Math.max(1, w - fs * .48), fs, 610, "monospace");
		g.fillText(label, xx + w * .5, y + fs * .8);
		if (secondary) {
			fitFont(g, secondary, Math.max(1, w - fs * .48), fs * .99, 680, "sans-serif");
			g.fillText(secondary, xx + w * .5, y + fs * 1.79);
		}
		return {
			x: xx,
			y,
			w,
			h
		};
	}
	function instrumentPanel(doc) {
		let cache = /* @__PURE__ */ new Map(), procedure = null, procSeed = "";
		function raster(cfg, source, mode, accent, seed) {
			let data = source.data, key = String(source.revision);
			if (cfg.subject === "specimen") {
				key = "field:" + seed;
				if (seed !== procSeed) {
					procSeed = seed;
					procedure = proceduralSample(seed);
					cache.clear();
				}
				data = procedure;
			}
			if (!data) return null;
			key = [
				key,
				mode,
				cfg.slices,
				accent.map((v) => Math.round(v)).join(",")
			].join(":");
			if (!cache.has(key)) {
				if (cache.size > 9) cache.delete(cache.keys().next().value);
				cache.set(key, makeAnalysisRaster(doc, data, mode, cfg.slices, accent));
			}
			return cache.get(key);
		}
		function paint(g, f) {
			const { safe: r, cfg, time, staticMode, source, song, mode, layout, index, theme, accent, isLight, showText, caption, previous, seed } = f;
			const min = Math.min(r.width, r.height), compact = r.width < 230 || r.height < 160, fg = isLight ? [
				49,
				34,
				28
			] : [
				250,
				241,
				226
			], micro = clamp(min * .015, compact ? 5 : 7, 12);
			const sidePad = Math.max(3, r.width * .025), top = r.top + Math.max(2, r.height * .028), bottom = r.top + r.height - Math.max(2, r.height * .027);
			const left = r.left + sidePad, right = r.left + r.width - sidePad;
			if (!compact) {
				badge(g, cfg.mode === "auto" ? "MODE / AUTO" : "MODE / " + mode.toUpperCase(), left, top, micro, fg, { maxW: r.width * .25 });
				if (song.title) badge(g, "SAMPLE " + String(Math.max(0, index) + 1).padStart(2, "0"), right, top, micro, fg, {
					align: "right",
					maxW: r.width * .28,
					secondary: String(song.title)
				});
			}
			const status = cfg.subject === "specimen" ? "FIELD SAMPLE" : source.state === "ready" ? "COVER SAMPLE" : source.state === "sampling" ? "READING COVER" : source.state === "unavailable" ? "COVER UNAVAILABLE" : "NO COVER";
			const tile = raster(cfg, source, mode, accent, seed), tileSide = tile ? Math.min(r.height * .135, r.width * .16, 105) : 0;
			const centerX = r.left + r.width * .5;
			const panelY = r.top + r.height * ((r.width < 540 || r.height < 320) && layout?.kind === "center" ? .23 : .49) - (tileSide ? tileSide * .57 : 0) - micro * .46;
			const statusFs = micro * (compact ? .93 : .92);
			if (tile) {
				const tx = centerX - tileSide * .5, ty = panelY;
				g.save();
				g.globalAlpha *= .65;
				g.drawImage(tile, tx, ty, tileSide, tileSide);
				g.restore();
				g.strokeStyle = ink(fg, .36);
				g.lineWidth = .7;
				g.strokeRect(tx + .5, ty + .5, tileSide - 1, tileSide - 1);
				const y = ty + tileSide * (staticMode ? .32 : (time * .35 % 1 + 1) % 1);
				g.strokeStyle = ink(accent, .54);
				g.beginPath();
				g.moveTo(tx, y);
				g.lineTo(tx + tileSide, y);
				g.stroke();
			}
			badge(g, status, centerX, panelY + tileSide + (tileSide ? micro * .25 : 0), statusFs, fg, {
				align: "center",
				maxW: r.width * .61,
				fill: isLight ? [
					244,
					235,
					221
				] : [
					37,
					26,
					22
				]
			});
			if (!compact) {
				const fs = micro * .94;
				if (showText && (caption || previous)) {
					const sub = previous || caption;
					g.textAlign = "left";
					g.textBaseline = "bottom";
					g.fillStyle = ink(fg, caption ? .63 : .35);
					fitFont(g, sub, r.width * .81, fs, 500, theme.font);
					g.fillText(sub, left, bottom - micro * 1.88);
				}
				badge(g, "DEEP ARCHIVE / " + String(Math.max(0, index) + 1).padStart(2, "0"), left, bottom - micro * 1.65, micro * .94, fg, { maxW: r.width * .46 });
			}
			return status;
		}
		return {
			paint,
			dispose() {
				cache.clear();
				procedure = null;
			}
		};
	}
	function mountDeepArchive(container, ctx) {
		const doc = container.ownerDocument ?? document, root = doc.createElement("div");
		root.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none;";
		root.dataset.deepArchive = "true";
		const background = newCanvas(doc);
		background.dataset.deepOverlay = "true";
		const readLayer = doc.createElement("div");
		readLayer.style.cssText = "position:absolute;overflow:hidden;pointer-events:none;";
		const foreground = newCanvas(doc);
		foreground.dataset.deepReading = "true";
		readLayer.append(foreground);
		root.append(background, readLayer);
		container.append(root);
		const bg = background.getContext("2d", { alpha: true }), fg = foreground.getContext("2d", { alpha: true });
		if (!bg || !fg) {
			root.remove();
			throw Error("deep_archive_canvas_unavailable");
		}
		const scanner = overlayPainter(), lyrics = lyricCompositor(), panel = instrumentPanel(doc);
		let dead = false, lastKey = "", lastConfig = "", lastTime = -Infinity, rasterKey = "", width = 0, height = 0, r = {
			left: 0,
			top: 0,
			width: 1,
			height: 1
		};
		let markDirty = () => {
			lastKey = "";
		};
		const src = archiveSource(doc, () => {
			if (!dead) {
				markDirty();
				ctx.requestFrame?.();
			}
		});
		const offs = [];
		function geometry(surf, cfg) {
			width = Math.max(1, container.clientWidth);
			height = Math.max(1, container.clientHeight);
			r = readingBounds(ctx, width, height);
			const tier = cfg.quality === "low" ? .63 : cfg.quality === "mid" ? .84 : 1, dpr = Math.max(.5, Math.min(2, (Number(surf.dprLimit) || 1) * tier, Math.sqrt(22e5 / (width * height)), 2048 / Math.max(width, height)));
			const next = [
				width,
				height,
				r.left,
				r.top,
				r.width,
				r.height,
				dpr
			].join("|");
			if (next === rasterKey) return;
			rasterKey = next;
			placeReadingLayer(readLayer, r);
			resizeCanvas(background, width, height, dpr);
			resizeCanvas(foreground, r.width, r.height, dpr);
			lyrics.clear();
			lastKey = "";
		}
		function paint(force = false) {
			if (dead || container.clientWidth < 1 || container.clientHeight < 1) return;
			const cfg = validated(ctx), surf = ctx.getSurface?.() || {}, display = ctx.getDisplay?.() || {}, theme = safeTheme(ctx);
			geometry(surf, cfg);
			const actualTime = Math.max(0, Number(ctx.lyricTime?.get?.()) || 0), staticMode = ctx.staticMode === true || ctx.isPreview === true, paused = ctx.isPaused?.() === true;
			const lines = Array.isArray(ctx.lines) ? ctx.lines : [], hint = ctx.getLineIndex?.() ?? -1, staticIndex = Number(ctx.staticLineIndex);
			const index = staticMode && Number.isInteger(staticIndex) && lines[staticIndex] ? staticIndex : lineAtTime(lines, actualTime, hint), line = lines[index] ?? null;
			const time = staticMode && line ? Math.max(actualTime, (+line.startTime + Math.max(+line.startTime, +line.endTime)) / 2) : actualTime;
			const song = ctx.song || {}, seed = String(song.id || song.title || "archive"), caption = selectCaption(line, display), previous = String(lines[index - 1]?.fullText ?? "");
			const showText = display.showText !== false, scale = clamp(display.lyricsFontScale ?? 1, .5, 2), transparent = cfg.transparentBackground === true || surf.transparent === true;
			const baseFill = !transparent && surf.hostBackground !== true, backdrop = rgb(surf.backdropColor, theme.bg), isLight = luminance(backdrop) > .6;
			src.update(cfg.subject === "cover" ? ctx.getCoverUrl?.() || "" : "");
			const source = src.snapshot(), accent = accentOf(cfg, source.data, theme), mode = modeAt(cfg, index), wordColors = Array.isArray(theme.raw.wordColors) ? theme.raw.wordColors.slice(0, 128) : [];
			const still = paused || staticMode, audio = still ? 0 : clamp(ctx.audio?.getPower?.() ?? 0), bass = still ? 0 : clamp(ctx.audio?.getBands?.()?.bass ?? 0);
			const configKey = JSON.stringify([
				rasterKey,
				cfg,
				theme.accent,
				theme.bg,
				theme.font,
				theme.weight,
				showText,
				scale,
				transparent,
				baseFill,
				backdrop,
				seed,
				index,
				line?.fullText,
				caption,
				wordColors,
				source.revision,
				source.state,
				paused,
				staticMode
			]);
			const key = configKey + "|" + time + "|" + audio + "|" + bass;
			if (!force && key === lastKey) return;
			const minGap = cfg.quality === "low" ? 1 / 30 : cfg.quality === "mid" ? 1 / 42 : 1 / 60;
			const gap = time - lastTime;
			if (!force && configKey === lastConfig && gap > 0 && gap < minGap) return;
			lastTime = time;
			lastConfig = configKey;
			lastKey = key;
			const safe = {
				left: 0,
				top: 0,
				width: r.width,
				height: r.height
			}, descriptor = layoutFor(index);
			begin(bg, background, width, height, cfg.opacity);
			scanner.paint(bg, {
				w: width,
				h: height,
				cfg,
				time,
				staticMode,
				audio,
				bass,
				accent,
				isLight,
				baseFill,
				backdrop,
				seed
			});
			begin(fg, foreground, r.width, r.height, cfg.opacity);
			let layout = descriptor;
			const hudFrame = {
				safe,
				cfg,
				time,
				staticMode,
				source,
				song,
				mode,
				layout: descriptor,
				index,
				theme,
				accent,
				isLight,
				showText,
				caption,
				previous,
				seed
			};
			if (showText && line) layout = lyrics.paint(fg, {
				safe,
				line,
				lines,
				index,
				time,
				staticMode,
				theme,
				scale,
				accent,
				isLight,
				wordColors,
				rear: surf.target === "rear"
			});
			const status = panel.paint(fg, hudFrame);
			root.dataset.deepLayout = layout.kind + (layout.kind === "vertical" ? "-" + layout.side : "");
			root.dataset.deepArchiveStatus = status;
			root.dataset.deepSource = source.state;
			root.dataset.deepHostBackground = String(surf.hostBackground === true);
			background.dataset.rendererPainted = "true";
			background.dataset.originalLine = String(index);
			background.dataset.originalClock = time.toFixed(3);
		}
		const listen = (name, fn) => {
			if (typeof ctx[name] === "function") {
				const off = ctx[name](fn);
				if (typeof off === "function") offs.push(off);
			}
		};
		listen("onFrame", () => paint());
		listen("onResize", () => paint(true));
		listen("onChange", () => {
			markDirty();
			paint(true);
		});
		const fonts = () => {
			lyrics.clear();
			markDirty();
			ctx.requestFrame?.();
		};
		doc.fonts?.addEventListener("loadingdone", fonts);
		paint(true);
		return () => {
			if (dead) return;
			dead = true;
			for (const off of offs) off();
			doc.fonts?.removeEventListener("loadingdone", fonts);
			src.dispose();
			scanner.dispose();
			panel.dispose();
			lyrics.clear();
			root.remove();
		};
	}
	function activate(host) {
		host.registries.visualizers.register({
			id: "lizi-664-deep-specimen",
			hostLayers: {
				background: true,
				subtitles: false
			},
			mount: mountDeepArchive
		});
	}

exports.default = activate;
exports.defaults = defaults;
exports.lineAtTime = lineAtTime;
exports.mountDeepArchive = mountDeepArchive;
exports.scanPosition = scanPosition;
return exports;
})({});
return ReviewedStage.default;
}
