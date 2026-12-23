/*! Pixel Journey original Zilux2/Folium adaptation, AGPL-3.0. Corresponding sources and notices supplied with this version. Tingyu modification: independent font context and rear-only host foreground fit. */
//#region src/ui/candyPhrasing.ts
var clean = (text) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
function findRefrains(tokens, stop) {
	const parts = tokens.map((g, k) => ({
		key: clean(g.text),
		g,
		k
	})).filter((p) => p.key);
	for (let i = 0; i < parts.length; i++) for (let period = 1; period <= 6 && i + 2 * period <= parts.length; period++) {
		let n = period;
		while (i + n < parts.length && parts[i + n].key === parts[i + n % period].key && parts[i + n].g.onset - parts[i + n - 1].g.end < 820) n++;
		const count = Math.floor(n / period);
		if (count < 2) continue;
		const first = parts[i].g;
		const last = parts[i + count * period - 1].g;
		if (period === 1 && count === 2 && first.onset === last.onset && parts[i].key.length === 1 && !/[啊啦哈嘿哦哒哇喵咚]/u.test(first.text)) continue;
		const end = Math.min(stop, parts[i + count * period]?.g.onset ?? Infinity, last.end);
		const shared = last.onset === first.onset && end - first.onset >= count * 80;
		const start = first.onset;
		for (let beat = 0; beat < count; beat++) {
			const ref = {
				group: parts[i].k,
				beat,
				count
			};
			const from = parts[i + period * beat].k, to = parts[i + period * (beat + 1)]?.k ?? tokens.length;
			for (let k = from; k < to; k++) {
				const g = tokens[k];
				g.repeat = ref;
				if (shared) {
					g.onset = start + (end - start) * beat / count;
					g.end = start + (end - start) * (beat + 1) / count;
					g.time = g.onset + Math.min(42, (k - from) * 18);
				}
			}
		}
		i += count * period - 1;
		break;
	}
}
//#endregion
//#region src/ui/candyScore.ts
var clamp = (x) => Math.max(0, Math.min(1, x));
var mix = (a, b, t) => a + (b - a) * t;
function ease(t) {
	const x = clamp(t);
	return x * x * x * (10 + x * (-15 + 6 * x));
}
var parts = new Intl.Segmenter(void 0, { granularity: "grapheme" });
var split = (text) => Array.from(parts.segment(text), (s) => s.segment);
var latin = /^(?:[\p{Script=Latin}\p{N}'’\-]\p{M}*)+$/u;
function syllables(line) {
	const chars = split(line.text.trim());
	const timings = line.words.flatMap((w) => {
		const letters = split(w.text).filter((c) => c.trim());
		const span = Math.max(1, w.endMs - w.startMs);
		return letters.map((c, i) => ({
			c,
			time: w.startMs + span * i / letters.length,
			onset: w.startMs,
			end: w.endMs
		}));
	});
	const duration = Math.max(200, line.durationMs || 3e3);
	const tokens = [];
	let offset = 0;
	let cursor = 0, gap = false;
	chars.forEach((c, i) => {
		const start = offset;
		offset += c.length;
		if (!c.trim()) {
			gap = true;
			return;
		}
		const j = timings.slice(cursor, cursor + 4).findIndex((t) => t.c === c);
		const time = j < 0 ? line.timeMs + duration * i / chars.length : timings[cursor + j].time;
		const cue = j < 0 ? null : timings[cursor + j];
		if (j >= 0) cursor += j + 1;
		const prev = tokens.at(-1);
		if (prev && !gap && latin.test(c) && latin.test(prev.text)) {
			prev.text += c;
			prev.end = Math.max(prev.end, cue?.end ?? time);
		} else tokens.push({
			text: c,
			time,
			gap,
			onset: cue?.onset ?? time,
			end: cue?.end ?? time,
			timed: !!cue,
			offset: start
		});
		gap = false;
	});
	return tokens;
}
new Intl.Segmenter("zh", { granularity: "word" });
//#endregion
//#region src/ui/pixelArt.ts
var tau = Math.PI * 2;
var wrap = (x, m) => (x % m + m) % m;
function random(seed) {
	return () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
function sheet(w, h) {
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const c = canvas.getContext("2d");
	if (!c) throw new Error("Canvas 2D unavailable");
	c.imageSmoothingEnabled = false;
	return c;
}
function box(c, x, y, w, h, color) {
	c.fillStyle = color;
	c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}
function oval(c, x, y, w, h, color) {
	h = Math.max(1, Math.round(h));
	c.fillStyle = color;
	for (let j = -h; j <= h; j++) {
		const d = Math.round(w * Math.sqrt(1 - j * j / (h * h)));
		c.fillRect(Math.round(x) - d, Math.round(y) + j, d * 2 + 1, 1);
	}
}
function line(c, x, y, u, v, color, size = 1) {
	const n = Math.ceil(Math.max(Math.abs(x - u), Math.abs(y - v), 1));
	c.fillStyle = color;
	for (let i = 0; i <= n; i++) c.fillRect(Math.round(x + (u - x) * i / n), Math.round(y + (v - y) * i / n), size, size);
}
function glow(c, x, y, r, color) {
	const g = c.createRadialGradient(x, y, 0, x, y, r);
	g.addColorStop(0, color);
	g.addColorStop(1, color.slice(0, 7) + "00");
	c.fillStyle = g;
	c.fillRect(x - r, y - r, r * 2, r * 2);
}
function star(c, x, y, size, color) {
	size = Math.round(size);
	box(c, x - size, y, 2 * size + 1, 1, color);
	box(c, x, y - size, 1, 2 * size + 1, color);
	if (size > 2) box(c, x - 1, y - 1, 3, 3, color);
}
var fur = [
	"",
	"#231b3c",
	"#fff9db",
	"#e9abb0",
	"#ed5245",
	"#ffac54",
	"#706492",
	"#8ee8eb",
	"#aa294c"
];
var head = [
	"...11.......11...",
	"...121.....121...",
	"...15211111251...",
	"..125522222551...",
	"..1222222222221..",
	".13222222222221..",
	".132222222122121.",
	"1322223222122131.",
	".13322255222221..",
	"..113322222221...",
	"...1444444441....",
	"...188844881.....",
	"...163322231.....",
	"..16763222311....",
	"..167632233121...",
	"...1166333311....",
	".....111111......"
];
var tail = [
	"1111.....",
	"1222111..",
	"13332221.",
	".13332221",
	"..1333221",
	"...11111."
];
function sprite(c, art, x, y) {
	for (let j = 0; j < art.length; j++) {
		const row = art[j];
		for (let i = 0; i < row.length; i++) if (row[i] !== ".") box(c, x + i, y + j, 1, 1, fur[+row[i]]);
	}
}
function fox(c, x, y, t, air, glide, running, scale) {
	c.save();
	c.translate(Math.round(x), Math.round(y));
	c.scale(scale, scale);
	const f = Math.floor(t * 11), step = running ? [
		0,
		2,
		3,
		1,
		0,
		-2,
		-3,
		-1
	][f % 8] : 0;
	const lift = air > .16 ? 1 : running ? f % 2 : Math.floor(t * 2) % 2;
	const swish = Math.round(Math.sin(f * .76) * 2);
	if (glide > 0) {
		c.save();
		c.translate(0, -19);
		c.scale(glide, glide);
		for (const sign of [-1, 1]) {
			line(c, sign * 4, 2, sign * 14, -4, fur[1]);
			for (let i = 0; i <= 20; i++) {
				const h = Math.ceil((21 - i) * .36), k = Math.floor(i * .3);
				box(c, i * sign, -9 + k, 1, h + 1, fur[1]);
				box(c, i * sign, -8 + k, 1, h - 1, i < 7 ? fur[5] : i < 13 ? fur[2] : fur[4]);
			}
		}
		c.restore();
	}
	for (const s of [-1, 1]) {
		const dx = s * (air > .16 ? 5 : 2 + step), dy = s * step > 1 ? 1 : 0;
		line(c, s * 2, -5 - lift, dx, -2 - dy, fur[1], 2);
		box(c, dx, -2 - dy, 3, 2, fur[1]);
	}
	c.translate(0, -lift);
	sprite(c, tail, -14, -10 + swish);
	sprite(c, head, -8, -19);
	if (f % 42 === 7) box(c, 2, -13, 1, 1, fur[2]);
	for (let i = 0; i < 14; i++) {
		const h = Math.round(Math.sin(i * .42 + f * .6) * (1 + i * .12)) - (air > 0 ? i * .18 : 0);
		box(c, -4 - i, -9 + h, 1, 3, fur[8]);
		box(c, -4 - i, -9 + h, 1, 2, i === 10 ? fur[5] : fur[4]);
	}
	c.restore();
}
//#endregion
//#region src/ui/lyricFont.ts
/** Folium 构建用的最小歌词字体替身：宿主传入完整字体栈，引擎只负责排在最前面。 */
var foliaStack = "";
function setFoliaFontStack(stack) {
	foliaStack = typeof stack === "string" ? stack.trim() : "";
}
function lyricFontStack(fallback, _text, _mode) {
	return foliaStack ? `${foliaStack}, ${fallback}` : fallback;
}
//#endregion
//#region src/ui/pixelPrint.ts
var ink = "#211c42";
var paint = [
	[
		"#fffefa",
		"#eeefff",
		"#a8bafa",
		"#33285b"
	],
	[
		"#fff8bb",
		"#ffcf56",
		"#ff9248",
		"#5e2441"
	],
	[
		"#ffffff",
		"#fffde4",
		"#ffed89",
		"#912a38"
	],
	[
		"#edffff",
		"#8fffee",
		"#46d2ec",
		"#1e3068"
	]
];
var HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
function parseHex(value) {
	const match = HEX.exec(String(value ?? "").trim());
	if (!match) return null;
	const body = match[1].length === 3 ? [...match[1]].map((char) => char + char).join("") : match[1];
	return [
		parseInt(body.slice(0, 2), 16),
		parseInt(body.slice(2, 4), 16),
		parseInt(body.slice(4, 6), 16)
	];
}
var toHex = ([r, g, b]) => "#" + [
	r,
	g,
	b
].map((value) => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0")).join("");
var mixRgb = (from, to, amount) => [
	from[0] + (to[0] - from[0]) * amount,
	from[1] + (to[1] - from[1]) * amount,
	from[2] + (to[2] - from[2]) * amount
];
function keywordPaint(color) {
	const rgb = parseHex(color);
	if (!rgb) return null;
	const white = [
		255,
		255,
		255
	];
	const ink = [
		18,
		14,
		42
	];
	const light = (amount) => toHex(mixRgb(rgb, white, amount));
	const dark = (amount) => toHex(mixRgb(rgb, ink, amount));
	return [
		[
			light(.42),
			dark(.2),
			dark(.44),
			dark(.72)
		],
		[
			light(.36),
			toHex(rgb),
			dark(.28),
			dark(.64)
		],
		[
			light(.62),
			light(.14),
			dark(.08),
			dark(.52)
		],
		[
			light(.48),
			light(.06),
			dark(.16),
			dark(.58)
		]
	];
}
/** Same-colour glow for the active keyword glyph; undefined keeps the upstream glow. */
function keywordGlow(color, alpha) {
	const rgb = parseHex(color);
	return rgb ? toHex(rgb) + alpha : void 0;
}
function typeface(text, size) {
	return (/[\u3000-\u9fff]/u.test(text) ? "500 " : "700 ") + size + "px " + lyricFontStack("\"Microsoft YaHei\", \"Segoe UI\", sans-serif", text, "pixel");
}
function stamp(text, size, color) {
	const pad = 6;
	const m = sheet(1, 1);
	const font = typeface(text, size);
	m.font = font;
	const w = Math.max(1, Math.ceil(m.measureText(text).width)) + 12, h = Math.ceil(size * 1.35) + 12;
	m.canvas.width = w;
	m.canvas.height = h;
	m.font = font;
	m.fillStyle = "#fff";
	m.textBaseline = "middle";
	m.fillText(text, pad, h / 2);
	const pixels = m.getImageData(0, 0, w, h);
	for (let i = 3; i < pixels.data.length; i += 4) pixels.data[i] = pixels.data[i] > 96 ? 255 : 0;
	m.putImageData(pixels, 0, 0);
	const palette = keywordPaint(color) ?? paint;
	const atlas = sheet(w, h * (palette.length + 2));
	for (const [i, p] of palette.entries()) {
		const y = i * h;
		const face = sheet(w, h);
		face.drawImage(m.canvas, 0, 0);
		face.globalCompositeOperation = "source-in";
		box(face, 0, 0, w, h, p[1]);
		face.globalCompositeOperation = "source-atop";
		box(face, 0, 0, w, h * .39, p[0]);
		box(face, 0, h * .58, w, h, p[2]);
		const shadow = sheet(w, h);
		for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) if (Math.abs(j) + Math.abs(k) < 4) {
			shadow.drawImage(m.canvas, j, k);
			shadow.drawImage(m.canvas, j + 1, k + 3);
		}
		shadow.globalCompositeOperation = "source-in";
		box(shadow, 0, 0, w, h, ink);
		atlas.drawImage(shadow.canvas, 0, y);
		if (i === 0) {
			atlas.drawImage(shadow.canvas, 0, h * palette.length);
			box(shadow, 0, 0, w, h, "#514385");
			atlas.drawImage(shadow.canvas, 0, h * (palette.length + 1));
		}
		shadow.clearRect(0, 0, w, h);
		shadow.globalCompositeOperation = "source-over";
		shadow.drawImage(m.canvas, 0, 0);
		shadow.globalCompositeOperation = "source-in";
		box(shadow, 0, 0, w, h, p[3]);
		atlas.drawImage(shadow.canvas, 0, y + 1);
		atlas.drawImage(shadow.canvas, 1, y + 1);
		atlas.drawImage(face.canvas, 0, y);
		face.canvas.width = shadow.canvas.width = 0;
	}
	m.canvas.width = 0;
	return {
		image: atlas.canvas,
		w,
		h
	};
}
function measureNote(text, meter) {
	meter.font = typeface(text, 40);
	return meter.measureText(text).width / 40;
}
function compose(row, w, h, act, size) {
	const m = sheet(1, 1), base = act === 1 ? 42 : 38;
	const run = row.notes.map((n) => {
		m.font = typeface(n.text, base);
		return {
			width: m.measureText(n.text).width / base,
			gap: n.gap ? .36 : 0
		};
	});
	const step = act === 1 ? .135 : .17;
	const span = (from, to) => run.slice(from, to).reduce((s, g, j) => s + g.width + (j ? step + g.gap : 0), 0);
	const total = span(0, run.length);
	const limit = w * .84;
	let font = h * (row.title ? .128 : act === 1 ? .218 : act === 2 ? .118 : .147) * size / 100;
	let cut = run.length;
	if (total * font > limit * (act === 1 ? 1.03 : 1.28) && run.length >= 2) {
		let d = Infinity, acc = 0;
		for (let i = 1; i < run.length; i++) {
			acc += run[i - 1].width + (i > 1 ? step + run[i - 1].gap : 0);
			const cost = Math.abs(total / 2 - acc) + (/^[\p{P}]/u.test(row.notes[i].text) ? 2 : 0);
			if (cost < d) {
				d = cost;
				cut = i;
			}
		}
	}
	const two = cut < run.length;
	const widest = Math.max(span(0, cut), span(cut, run.length));
	font = Math.min(font, limit / Math.max(.1, widest), h * (two ? act === 0 ? .126 : .157 : .24));
	const mid = h * (act === 2 ? .41 : act === 1 ? .48 : .51);
	const dy = font * (act === 0 ? 2.14 : 1.35);
	const baseY = mid - (two ? dy / 2 : 0);
	let x = 0;
	const glyphs = run.map((g, i) => {
		const second = i >= cut;
		if (i === 0 || i === cut) x = (w - span(i, second ? run.length : cut) * font) / 2;
		else x += (step + g.gap) * font;
		const cx = x + g.width * font / 2;
		x += g.width * font;
		const wave = act === 0 ? Math.round(Math.sin(i * 1.18 + row.index) * font * (two ? .075 : .18)) : 0;
		const y = baseY + (second ? dy : 0) + wave;
		return {
			x: cx,
			y,
			width: g.width * font,
			top: y - font * .45,
			second
		};
	});
	const floor = mid + (two ? dy * .5 : 0) + font * (act === 0 ? .91 : .75);
	return {
		glyphs,
		font,
		base,
		act,
		floor,
		two
	};
}
function printer() {
	const cache = /* @__PURE__ */ new Map();
	function draw(c, text, x, y, size, base, state, scatter, seed, kind, color) {
		const key = base + ":" + (color ?? "") + ":" + text;
		let tile = cache.get(key);
		if (!tile) {
			if (cache.size >= 180) {
				const old = cache.keys().next().value;
				cache.get(old).image.width = 0;
				cache.delete(old);
			}
			tile = stamp(text, base, color);
			cache.set(key, tile);
		}
		const { image, w, h } = tile;
		const scale = size / base;
		x = Math.round(x - w * scale / 2);
		y = Math.round(y - h * scale / 2);
		if (scatter <= 0) {
			c.drawImage(image, 0, h * state, w, h, x, y, Math.round(w * scale), Math.round(h * scale));
			return;
		}
		if (scatter >= 1) return;
		const rng = random(seed * 433);
		const prev = c.globalAlpha;
		for (let j = 0; j < h; j += 6) for (let i = 0; i < w; i += 6) {
			const f = ease(scatter * 1.32 - rng() * .32);
			const dx = (rng() - .5) * size * (kind === 1 ? 3 : .68);
			const dy = (kind === 1 ? rng() - .5 : kind === 2 ? -rng() : rng()) * size * 2.4;
			c.globalAlpha = prev * (1 - clamp(f * 1.5 - .5));
			const a = Math.min(w, i + 6), b = Math.min(h, j + 6);
			c.drawImage(image, i, state * h + j, a - i, b - j, x + Math.round(i * scale + dx * f), y + Math.round(j * scale + dy * f), Math.round(a * scale) - Math.round(i * scale), Math.round(b * scale) - Math.round(j * scale));
		}
		c.globalAlpha = prev;
	}
	function clear() {
		cache.forEach((v) => v.image.width = 0);
		cache.clear();
	}
	return {
		draw,
		clear
	};
}
//#endregion
//#region src/ui/pixelRoute.ts
function slope(a, b) {
	return (b.x - a.x) / Math.max(1, b.time - a.time);
}
function route(rows, mask) {
	const steps = [];
	const modes = [
		0,
		1,
		2
	].filter((i) => !mask || mask & 1 << i);
	let chapter = 0;
	const meter = /* @__PURE__ */ new Map();
	const context = sheet(1, 1);
	for (const row of rows) {
		if (row.title) continue;
		const act = modes.includes(row.act) ? row.act : modes[row.index % modes.length];
		let chapterTime = row.start, units = 0;
		for (const [j, n] of row.notes.entries()) {
			const prev = steps.at(-1);
			const broken = !prev || prev.row !== row && !!rows[row.index - 1]?.title;
			const boundary = j === 0 || (units >= 5.4 || n.time - chapterTime >= 2350) && n.time - chapterTime > 920 && row.notes.length - j >= 2;
			if (boundary) {
				chapter++;
				chapterTime = n.time;
				units = 0;
			}
			const same = prev && prev.row === row && (n.time - prev.time < 42 || /^[\p{P}]+$/u.test(n.text));
			const text = (same ? prev.text : "") + n.text;
			const ratio = meter.get(text) ?? measureNote(text, context);
			meter.set(text, ratio);
			const size = Math.min(1, 3.35 / Math.max(1, ratio));
			const width = Math.max(.84, ratio * size);
			if (same) {
				prev.text = text;
				prev.width = width;
				prev.size = size;
				prev.end = Math.max(n.end, prev.end);
				if (n.keywordColor) prev.keywordColor = n.keywordColor;
				continue;
			}
			const x = prev ? prev.x + (prev.width + width) * .5 + (j === 0 ? 1.29 : boundary ? .74 : n.gap ? .62 : .48) : 0;
			const index = steps.length;
			const y = .48 * Math.sin(x * .31) + .22 * Math.sin(x * .72) + .07 * Math.sin(x * 1.6);
			const z = .31 * Math.sin(x * .29) + .105 * Math.sin(x * .62);
			steps.push({
				row,
				index,
				time: n.time,
				end: n.end,
				text,
				width,
				size,
				x,
				y,
				z,
				chapter,
				start: boundary,
				breakBefore: broken,
				repeat: !!n.repeat,
				act,
				keywordColor: n.keywordColor,
				pace: 0,
				takeoff: index,
				landing: index
			});
			units += width;
		}
	}
	for (let i = 1; i + 1 < steps.length; i++) {
		const p = steps[i], a = steps[i - 1], b = steps[i + 1];
		if (p.breakBefore || b.breakBefore) continue;
		const left = slope(a, p), right = slope(p, b);
		p.pace = 2 * left * right / (left + right);
	}
	for (let i = 0; i < steps.length;) {
		let j = i;
		while (j + 1 < steps.length && !steps[j + 1].breakBefore && j - i < 3) {
			const next = steps[j + 1];
			if (j > i && (next.time - steps[j].time >= 230 || next.start)) break;
			j++;
			if (next.start || next.time - steps[i].time >= 230) break;
		}
		for (let n = i; n < j; n++) {
			steps[n].takeoff = i;
			steps[n].landing = j;
		}
		i = Math.max(i + 1, j);
	}
	return steps;
}
function at(steps, ms) {
	let lo = 0, hi = steps.length;
	while (lo < hi) {
		const j = lo + hi >>> 1;
		if (steps[j].time <= ms) lo = j + 1;
		else hi = j;
	}
	return Math.max(0, lo - 1);
}
function shot(s, choice) {
	if (choice) return choice - 1;
	return [
		0,
		1,
		2,
		0,
		2,
		1
	][(s.chapter - 1) % 6];
}
var angles = [
	[
		.29,
		.18,
		1,
		7.9
	],
	[
		.61,
		.29,
		1.075,
		8.3
	],
	[
		.39,
		.54,
		.95,
		9.3
	]
];
function follow(steps, row, ms, o) {
	let i = at(steps, ms);
	if (steps[i].row.index < row.index && steps[i + 1]?.breakBefore) i++;
	const a = steps[i], b = steps[i + 1]?.breakBefore ? void 0 : steps[i + 1];
	const duration = Math.max(1, (b?.time ?? a.row.end) - a.time);
	const age = ms - a.time;
	const u = clamp(age / duration), v = 1 - u;
	const delta = b ? b.x - a.x : 1;
	const f = b ? clamp(u * u * (3 - 2 * u) + u * v * duration * (v * a.pace - u * b.pace) / delta) : 0;
	const hold = Math.min(duration, a.end - a.time) > 775;
	const k = o.motion / 100;
	const launch = steps[a.takeoff], land = steps[a.landing];
	const multi = a.landing - a.takeoff > 1;
	const jump = multi ? clamp((ms - launch.time) / (land.time - launch.time)) : b || hold ? u : 0;
	const air = 4 * jump * (1 - jump);
	const lift = air * (multi ? .69 : (hold ? .94 : b?.start ? .83 : a.repeat ? .72 : .53) * Math.min(1, duration / 235)) * Math.min(k, 1.25);
	const x = a.x + f * delta;
	const y = mix(a.y, b?.y ?? a.y, f);
	const z = mix(a.z, b?.z ?? a.z, f);
	const trail = hold && !multi ? ease(air * 1.8) : 0;
	const camera = {
		yaw: 0,
		pitch: 0,
		scale: 0,
		focus: 0,
		charge: 0,
		soar: 0
	};
	let weight = 0, rapid = 0;
	for (let j = -6; j <= 6; j++) {
		const sample = ms + j * 119;
		const index = at(steps, sample);
		const next = steps[index + 1];
		const u = next ? ease(1 - (next.time - sample) / Math.min(205, next.time - steps[index].time)) : 0;
		for (const s of [steps[index], next]) {
			if (!s) continue;
			const w = (7 - Math.abs(j)) * (s === next ? u : 1 - u), p = angles[shot(s, o.camera)];
			weight += w;
			const end = steps[s.index + 1]?.time ?? s.row.end;
			rapid += w * ease((265 - (end - s.time)) / 145);
			camera.yaw += w * p[0];
			camera.pitch += w * p[1];
			camera.scale += w * p[2];
			camera.focus += w * p[3];
			camera.charge += w * Number(s.act === 1);
			camera.soar += w * Number(s.act === 2);
		}
	}
	for (const key of Object.keys(camera)) camera[key] /= weight;
	const depth = o.depth / 100;
	camera.yaw = Math.min(.69, (camera.yaw + .048 * Math.sin(ms * .00135) * k) * depth);
	camera.pitch = Math.min(.64, (camera.pitch + .036 * Math.sin(ms * .0018) * k) * depth);
	camera.scale *= 1 + .078 * camera.charge - .08 * camera.soar + .065 * k * Math.sin(ms * .0021);
	camera.scale *= 1 - .18 * rapid / weight;
	return {
		a,
		b,
		x,
		y,
		z,
		lift,
		air,
		trail,
		age,
		u,
		camera,
		multi
	};
}
//#endregion
//#region src/ui/pixelSpace.ts
function space(c, track, unit, anchor = [.386, .465]) {
	const { width: w, height: h } = c.canvas;
	const { x, y, z, camera } = track;
	const { yaw, pitch, scale, focus } = camera;
	const a = Math.cos(yaw), b = Math.sin(yaw), d = Math.cos(pitch), e = Math.sin(pitch);
	const cx = w * anchor[0], cy = h * anchor[1];
	function project(px, py, pz) {
		const dx = px - x, dy = py - y, dz = pz - z;
		const ahead = dx * b + dz * a;
		const s = unit * scale * focus / Math.max(1.8, focus + ahead * d - dy * e);
		return {
			x: cx + s * (dx * a - dz * b),
			y: cy - s * (dy * d + ahead * e),
			s
		};
	}
	function face(p, q, r, s, color) {
		c.beginPath();
		c.moveTo(Math.round(p.x), Math.round(p.y));
		for (const v of [
			q,
			r,
			s
		]) c.lineTo(Math.round(v.x), Math.round(v.y));
		c.closePath();
		c.fillStyle = color;
		c.fill();
	}
	function block(px, py, pz, width, height, depth, tint) {
		const l = px - width / 2, r = px + width / 2, t = py + height / 2, bottom = py - height / 2, front = pz - depth / 2, back = pz + depth / 2;
		const pl = project(l, t, front), pr = project(r, t, front), ql = project(l, t, back), qr = project(r, t, back);
		const bl = project(l, bottom, front), br = project(r, bottom, front);
		if (x - focus * b * d > px) face(pr, qr, project(r, bottom, back), br, tint[2]);
		else face(ql, pl, bl, project(l, bottom, back), tint[2]);
		face(pl, pr, br, bl, tint[1]);
		if (y + focus * e >= py) face(ql, qr, pr, pl, tint[0]);
		else face(bl, br, project(r, bottom, back), project(l, bottom, back), tint[2]);
	}
	return {
		project,
		block,
		face
	};
}
var snow = [
	"#fffde1",
	"#fff5d7",
	"#e9bfc4"
];
var apricot = [
	"#ffd777",
	"#ff994b",
	"#d66a45"
];
var shade = [
	"#5e4964",
	"#392442",
	"#261c39"
];
var red = [
	"#ffb353",
	"#ff4c3c",
	"#b32946"
];
var blue = [
	"#9dfff0",
	"#49acbf",
	"#434071"
];
function runner(view, track, t, base, scale, stride = 1) {
	const { x, z, air, trail, lift } = track;
	const k = scale / 16;
	const gait = Math.sin(t * 17) * (1 - air) * stride;
	const up = lift + Math.abs(gait) * k * .62;
	function part(dx, dy, dz, w, h, d, tint) {
		view.block(x + dx * k, base + up + dy * k, z + dz * k, w * k, h * k, d * k, tint);
	}
	for (let i = 0; i < 6; i++) {
		const dy = 5 + i * .65 + Math.sin(t * 7 - i * .63) * i * .32;
		const r = i === 5 ? 2 : i > 2 ? 3.4 : 4;
		part(-3 - i * 1.55, dy, 1, r, r, 3.5, i >= 4 ? snow : apricot);
	}
	for (const sign of [-1, 1]) {
		const step = sign * (gait * 2.2 + air * 2.9);
		part(step * .63, 2.6, sign * 1.75, 2.5, 3, 2.3, snow);
		part(.6 + step, 1 + Math.max(0, -step * .45), sign * 1.75, 3.5, 2, 2.5, shade);
	}
	part(0, 5.1, 0, 5.5, 5.6, 5.8, snow);
	part(-3.1, 5.4, .1, 2.5, 4.8, 5, blue);
	part(1.3 + gait, 5, -3, 2.8, 2, 2, apricot);
	part(.1, 8, 0, 7.6, 2, 7.2, red);
	for (let j = 0; j < 8; j++) part(-3.6 - j * 1.38, 8 + Math.sin(8 * t - .71 * j) * (j * .18 + .4) + j * air * .34, -2, 1.8, 1.55, 1.4, j === 5 ? apricot : red);
	part(.5, 12, 0, 9.6, 7, 8.7, snow);
	for (const side of [1, -1]) {
		part(-.75, 16, side * 3, 3.7, 2.8, 2.65, snow);
		part(-1.45, 18.12, side * 3, 2.05, 1.7, 2, shade);
		part(-.78, 16.29, side * 4.34, 2.1, 1.92, .18, apricot);
	}
	part(3.3, 12.5, -4.4, 1.35, t % 3.65 > 3.52 ? .4 : 2.3, .34, shade);
	part(1.6, 11, -4.45, 2.1, .78, .24, [
		"#fda385",
		"#f58e7c",
		"#ea7472"
	]);
	part(5.7, 10.8, 0, 2.8, 2.15, 4, snow);
	part(7.15, 11.5, 0, 1.2, 1.1, 1.8, shade);
	if (trail > .05) for (const sign of [1, -1]) {
		for (let j = 0; j < 8; j++) {
			const len = trail * (13 - j * .86);
			part(-j * .9 + 1, 23 - Math.abs(j - 1) * .6, sign * (j + .5) * 2 * trail, len, .85, 2.05 * trail, [
				red,
				snow,
				apricot,
				red
			][j % 4]);
		}
		for (let j = 0; j < 14; j++) part(.5 - j * .12, 8 + j * .83, sign * (3 + j * .47 * trail), .32, .97, .33, shade);
	}
}
//#endregion
//#region src/ui/pixelCrossing.ts
var palettes = [
	[
		"#ffc67a",
		"#c15662",
		"#713c62"
	],
	[
		"#b0ee73",
		"#3eab80",
		"#326374"
	],
	[
		"#99ffdc",
		"#3498b6",
		"#475288"
	],
	[
		"#ff7ffb",
		"#a247bf",
		"#402982"
	],
	[
		"#78fcf3",
		"#329ab4",
		"#305084"
	],
	[
		"#c7a2ff",
		"#8962dc",
		"#553990"
	]
];
var shadow = [
	"#54528a",
	"#302449",
	"#1c1a38"
];
var gold$1 = [
	"#fffaac",
	"#ffb33e",
	"#bc4d35"
];
var white = [
	"#fffde7",
	"#bbfff6",
	"#64abd6"
];
function floatingIsles(c, view, track, t, palette) {
	const { x, y } = track;
	const rng = random(57);
	for (let i = 0; i < 10; i++) {
		const u = Math.floor(x / 28) * 28 + 28 * rng();
		const px = u - x > 17 ? u - 28 : u - x < -11 ? u + 28 : u;
		const py = 1.2 + Math.sin(i * 75) * 1.7 + .23 * Math.cos(t + i), pz = 3 + i % 7;
		const q = view.project(px, py, pz);
		const r = .3 + rng() * .79;
		if (q.x < -q.s || q.x > c.canvas.width + q.s || q.y < -q.s) continue;
		c.globalAlpha = .47 * ease(Math.min(px - x + 11, 17 - (px - x)) / 3);
		view.block(px, py, pz, r, .21, r, palette);
		view.block(px, py - .25, pz, r * .78, .31, r * .7, shadow);
		if (i % 2) view.block(px, py + .28, pz, .12, .38, .12, white);
	}
	c.globalAlpha = 1;
	for (let i = -3; i <= 4; i++) {
		const id = Math.floor(x / 2.7) + i, px = id * 2.7;
		const p = view.project(px, y - 2.48 + .25 * Math.sin(id), track.z - 2.2);
		if (p.x < -90 || p.x > c.canvas.width + 90 || p.y < c.canvas.height * .79) continue;
		const r = .25 + .14 * Math.cos(id * 257);
		c.globalAlpha = .72;
		view.block(px, y - 2.48 + .25 * Math.sin(id), track.z - 2.2, r, r, r, palette);
	}
	c.globalAlpha = 1;
}
function ledge(c, v, s, y, active, lit, shade, t) {
	const { x, z, width } = s;
	const tint = active ? gold$1 : lit ? white : shade;
	const w = width + .15;
	v.block(x, y - .09, z, w, .11, .83, shadow);
	v.block(x, y - .025, z, w, .085, .83, tint);
	v.block(x, y - .056, z - .429, w * .82, .03, .032, active ? white : tint);
	for (const sign of [-1, 1]) v.block(x + sign * w * .43, y + .001, z - .27, .066, .04, .15, white);
	const floor = y - 1.23 * s.size;
	v.block(x, floor, z + .02, w * .78, .09, .54, shadow);
	v.block(x, floor + .06, z, w * .87, .065, .66, tint);
	const n = Math.min(8, Math.floor(w * 3.5));
	for (let j = 0; j < n; j++) {
		const r = random(975 * s.index + j * 2337);
		const dx = ((j + .5) / n - .5) * w * .76;
		const h = .1 + r() * .25;
		v.block(x + dx, floor - h / 2 - .04, z + .03, w * .72 / n, h, .36, shadow);
		if ((s.index + j) % 4 === 0) {
			const py = floor - h - .14 + .04 * Math.sin(t * 3 + j);
			v.block(x + dx, py, z, .087, .09, .09, tint);
			if (active) {
				const p = v.project(x + dx, py, z);
				glow(c, p.x, p.y, p.s * .19, "#ffa74089");
			}
		}
	}
}
function letter(c, v, type, step, y, state, scale, scatter) {
	const { x, z, text, size, width } = step;
	const py = y - .68 * size;
	const back = v.project(x, py, z + .065), face = v.project(x, py, z - .29);
	const l = v.project(x - width * .5, py, z - .29), r = v.project(x + width * .5, py, z - .29);
	const unit = face.s;
	const squeeze = Math.max(.71, Math.min(1.02, (r.x - l.x) / (unit * width)));
	const slope = .74 * (r.y - l.y) / Math.max(1, r.x - l.x);
	const count = Math.min(30, Math.ceil(Math.hypot(face.x - back.x, face.y - back.y)));
	c.save();
	c.translate(Math.round(face.x), Math.round(face.y));
	c.transform(squeeze, squeeze * slope, 0, 1, 0, 0);
	const font = unit * size * scale * .945;
	if (scatter < .07) for (let j = count; j > 0; j -= 1.4) {
		const dx = (back.x - face.x) * j / count;
		const dy = (back.y - face.y) * j / count - dx * slope;
		type.draw(c, text, dx / squeeze, dy, font * (1 - .045 * j / count), 40, j > count - 2 || j < 1.7 ? 4 : 5, 0, 0, 0, step.keywordColor);
	}
	type.draw(c, text, 0, 0, font, 40, state, scatter, step.index + 13, step.act, step.keywordColor);
	c.restore();
}
function sparks(c, view, step, age, count, fall) {
	if (age < 0 || age > 650 || !count) return;
	const rng = random(step.index * 1471 + 57), u = age / 650;
	for (let j = 0; j < count; j++) {
		const a = tau * rng(), r = (.45 + rng()) * (1 - (1 - u) ** 3), d = (.045 + .092 * rng()) * (1 - u);
		const y = fall ? -1 - 2 * u * u + u * rng() : .04 + u * (2.7 + rng() * 1.7) - 4.3 * u * u;
		const x = step.x + Math.cos(a) * r, z = step.z + Math.sin(a) * r;
		if (j % 3 === 0) {
			const p = view.project(x, step.y + y, z);
			star(c, p.x, p.y, p.s * d * .52, j % 2 ? "#ffde75" : "#fffbd8");
		} else view.block(x, step.y + y, z, d, d, d, j % 2 ? white : gold$1);
	}
}
function marker(c, view, step, ms, amount, palette) {
	const age = ms - step.time;
	if (age < -2250 || age > 570 || !amount || !step.index) return;
	const t = ms * .001;
	const progress = clamp(age / 570);
	const y = step.y + .63 + .08 * Math.sin(t * 4);
	const q = view.project(step.x, y, step.z);
	if (q.x < -q.s || q.x > c.canvas.width + q.s) return;
	c.save();
	c.globalAlpha = clamp(amount) * ease((2250 + age) / 820) * (1 - ease(progress));
	const color = step.chapter % 2 ? white : gold$1;
	if (age < 0) {
		const r = .11 + .045 * Math.cos(t * 6);
		glow(c, q.x, q.y, q.s * .48, color[1] + "aa");
		for (let i = -3; i <= 3; i++) {
			const d = r * (1 - Math.abs(i) * .26);
			view.block(step.x, y + i * .069, step.z, d * 2, .072, d * 2, i === 0 ? white : color);
		}
		star(c, q.x - 2, q.y - 3, 2, "#fffef6");
	}
	const radius = .38 + 1.15 * (1 - (1 - progress) ** 3);
	for (let i = 0; i < 18; i++) {
		const a = i * tau / 18 + t * 1.3;
		const x = step.x + Math.cos(a) * radius;
		const z = step.z + Math.cos(a) * radius * .34;
		const side = (i % 3 === 0 ? .091 : .045) * (1 - progress * .36);
		view.block(x, y + Math.sin(a) * radius, z, side, side, side, i % 3 === 0 ? palette : color);
	}
	c.restore();
}
function wake(c, view, track, t, palette) {
	const { trail, x, y, z, lift } = track;
	if (!trail) return;
	c.save();
	for (let i = 1; i <= 28; i++) {
		const f = i / 28;
		c.globalAlpha = trail * (1 - f) * .9;
		const d = .106 * (1 - .53 * f);
		for (const lane of [
			-1,
			0,
			1
		]) {
			const py = y + lift + .41 + lane * .112 + .16 * Math.sin(7 * f - 5 * t);
			view.block(x - .45 - f * 3, py, z + lane * .07, .134, d, d, [
				palette,
				white,
				gold$1
			][lane + 1]);
		}
	}
	c.restore();
}
function crossing(c, type, steps, track, ms, o, id, pulse, alpha) {
	const t = Math.max(ms, 0) / 1e3, { width: w, height: h } = c.canvas;
	const { a, b, age, air, camera } = track;
	const unit = Math.min(h * .164, w * .106) * Math.min(1.32, o.size / 100);
	const safeScale = h * .408 / (unit * (1.28 + track.lift + .39 * track.trail));
	camera.scale = Math.min(camera.scale, safeScale);
	const view = space(c, track, unit);
	const palette = palettes[id];
	const density = o.sparks / 100;
	floatingIsles(c, view, track, t, palette);
	let first = a.index, last = a.index;
	while (first > 0 && !steps[first].breakBefore && track.x - steps[first - 1].x < 5.8) first--;
	while (last + 1 < steps.length && !steps[last + 1].breakBefore && steps[last + 1].x - track.x < 12) last++;
	for (let i = last; i >= first; i--) {
		const step = steps[i], delta = step.x - track.x;
		const live = i === a.index, lit = i <= a.index;
		const since = ms - step.time;
		const gone = lit && !live ? ms - steps[i + 1].time : -1;
		const out = gone > 0 ? ease((gone - 410) / 610) : 0;
		const incoming = !lit ? Math.max(ease((delta - 5.8) / 4.2), ease((-since - 2150) / 1300)) : 0;
		const show = 1 - Math.max(out, incoming);
		if (show <= 0) continue;
		const hit = live && since >= 0 ? 1 - ease(since / 245) : 0;
		const fall = out * out * (step.act === 1 ? 1.4 : step.act === 2 ? -2.1 : 2.35);
		const raise = incoming * (step.act === 2 || step.chapter % 3 === 0 ? -1.56 : 1.62);
		const y = step.y - fall - raise - (track.multi ? 0 : .055 * hit);
		const point = view.project(step.x, y, step.z);
		if (point.x + point.s * (step.width + 1) < 0 || point.x - point.s * (step.width + 1) > w) continue;
		c.globalAlpha = alpha * show * (step.row === a.row ? 1 : .81 + .19 * ease(1 + since / 550));
		if (live) glow(c, point.x, point.y + .54 * point.s, point.s * (1.46 + pulse * .21), "#ffb539ac");
		ledge(c, view, step, y, live, lit, palette, t);
		const scatter = density ? clamp(Math.max(out, incoming) * 1.16) : 0;
		const accent = 1 + hit * (step.act === 1 ? .148 : .07) + Number(live && step.repeat) * .04;
		letter(c, view, type, step, y, live && since >= 0 ? 2 : lit && since >= 0 ? step.act === 2 ? 3 : 1 : 0, accent, scatter);
		if (step.start) marker(c, view, step, ms, density, palette);
		if (live) {
			const p = view.project(step.x, y + .032, step.z);
			oval(c, p.x, p.y, p.s * (.27 - .15 * air), p.s * .044, "#3017378f");
			const u = view.project(step.x + step.width * (track.u - .5), y - .05, step.z - .45);
			star(c, u.x, u.y, 2, "#ffffff");
		}
		if (lit && since >= 0) sparks(c, view, step, since, density * (step.start || step.act === 1 ? 22 : 8), false);
		if (gone >= 420) sparks(c, view, step, gone - 420, density * 14, true);
	}
	c.globalAlpha = alpha;
	if (b && o.fox && !track.multi) for (let i = 1; i < 7; i++) {
		const f = i / 7;
		if (f < track.u) continue;
		const q = view.project(mix(a.x, b.x, f), mix(a.y, b.y, f) + 4 * f * (1 - f) * (b.start ? .83 : .53), mix(a.z, b.z, f));
		star(c, q.x, q.y, b.start && i === 3 ? 2 : 0, "#fff3ab");
	}
	if (o.fox) {
		if (density) wake(c, view, track, t, palette);
		const q = view.project(track.x, track.y + track.lift, track.z);
		if (track.air > .1) for (let j = 0; j < density * 12; j++) {
			const r = j / 12;
			box(c, q.x - q.s * (.52 + r * 1.11), q.y - q.s * (.31 + Math.sin(t * 11 + j) * .105), 2 * (1 - r) + 1, 2, j % 2 ? "#ffe277" : "#ffffde");
		}
		const scale = Math.min(1.02, .91 * h / (unit * camera.scale * 5));
		const depression = track.multi || age < 0 ? 0 : .055 * (1 - ease(age / 245));
		runner(view, track, t, track.y + .03 - depression, scale);
	}
	c.globalAlpha = 1;
}
//#endregion
//#region src/ui/pixelLand.ts
var inks = [
	[
		"#443e93",
		"#ef7691",
		"#ffcc7e",
		"#fff3af",
		"#bd6285",
		"#854875",
		"#503466",
		"#2c2452",
		"#181738",
		"#ffc261"
	],
	[
		"#0c2343",
		"#157579",
		"#c1efa1",
		"#feffc3",
		"#419987",
		"#226573",
		"#18415a",
		"#152942",
		"#0c172f",
		"#bdff7f"
	],
	[
		"#2762c1",
		"#6accf1",
		"#ffefcb",
		"#fffbe0",
		"#92bee2",
		"#6b90c5",
		"#517598",
		"#354675",
		"#202551",
		"#ffad78"
	],
	[
		"#141040",
		"#622e99",
		"#ff72ac",
		"#ffbda5",
		"#934497",
		"#572678",
		"#2a235d",
		"#201b4b",
		"#100f31",
		"#52f6ff"
	],
	[
		"#3adcd8",
		"#1c669b",
		"#242063",
		"#94ffee",
		"#337faa",
		"#23487f",
		"#193065",
		"#171f50",
		"#101338",
		"#fb92bb"
	],
	[
		"#100f38",
		"#442784",
		"#f696c2",
		"#ffe6cb",
		"#89499a",
		"#543789",
		"#382b6c",
		"#251d50",
		"#141334",
		"#7deaff"
	]
];
function sky(c, id, w, p) {
	const rng = random(4824 + id), x = Math.round(w * .72), y = id === 0 ? 86 : 68;
	const g = c.createLinearGradient(0, 0, 0, 204);
	g.addColorStop(0, p[0]);
	g.addColorStop(.54, p[1]);
	g.addColorStop(1, p[2]);
	c.fillStyle = g;
	c.fillRect(0, 0, w, 288);
	if (id === 4) {
		for (let i = 0; i < 36; i++) {
			const u = rng() * w;
			for (let j = 0; j < 154; j++) box(c, u - j * .42, j, 4 + rng() * 5, 1, "#a0ffeb0a");
		}
		return;
	}
	if (id === 5) for (let i = 0; i < w * 4; i++) {
		const u = rng() * w, v = 144 - u * .28 + (rng() + rng() + rng() - 1.5) * 54;
		if (i % 34 === 0) glow(c, u, v, 38, i % 3 ? "#b270ff24" : "#29eaff25");
		box(c, u, v, 1, 1, i % 5 ? "#fcf0ff50" : "#faf2ffc9");
	}
	glow(c, x, y, 121, p[3] + "90");
	const r = id === 5 ? 39 : id === 0 ? 32 : 23;
	oval(c, x, y, r + 3, r + 3, p[3] + "33");
	oval(c, x, y, r, r, p[3]);
	if (id === 5) {
		oval(c, x - 4, y + 3, r - 5, r - 4, "#bc83dc");
		oval(c, x - 7, y + 5, r - 8, r - 7, "#805bc5");
		for (let i = 0; i < 2; i++) for (let a = 0; a < Math.PI; a += .012) {
			const dx = (70 + i * 6) * Math.cos(a);
			box(c, x + dx, y - dx * .31 + Math.sin(a) * 11, 1, 3 - i, p[3]);
		}
		oval(c, x - 69, y - 22, 6, 6, p[9]);
	} else if (id === 0) for (let j = 0; j < 5; j++) box(c, x - 36, y + 7 + j * 5, 72, 1 + j * .28, p[2]);
	else for (let j = 0; j < 8; j++) oval(c, x + rng() * 22 - 11, y + rng() * 29 - 14, 1 + rng() * 4, 2, p[2] + "75");
}
function clouds(c, w, p, id) {
	const rng = random(123 + id);
	for (let n = 0; n < w / 32; n++) {
		const x = rng() * w, y = 26 + rng() * 142, s = .38 + rng();
		const light = id === 2 ? "#fffcec" : p[3], base = id === 2 ? "#f8e6eb" : p[2];
		for (const u of [
			x - w,
			x,
			x + w
		]) {
			for (let a = 0; a < 7; a++) {
				const d = Math.round(s * (5 + Math.sin(a * .88) * 7 + Math.sin(x + a) * 3));
				oval(c, u + a * 8 * s, y - d, 9 * s, d, light);
				oval(c, u + a * 8 * s - 1, y - d + 2, 9 * s, d, base);
			}
			box(c, u - 13 * s, y - 2, 69 * s, 4, p[4] + "70");
			box(c, u - 17 * s, y + 3, 43 * s, 1, light);
			box(c, u + 2 * s, y + 6, 57 * s, 1, base);
		}
	}
}
function tree(c, x, y, h, color, tip) {
	box(c, x - 1, y - h, 2, h, color);
	for (let i = 1; i <= h * .86; i++) {
		const r = Math.round(i * .23 * (1 - .48 * ((h - i) % 8) / 8));
		box(c, x - r, y - h + i, r * 2 + 1, 1, color);
		if (i % 3 === 1) box(c, x + r - 1, y - h + i, 2, 1, tip);
	}
}
function hills(c, w, id, p, front) {
	const rng = random(front ? 122 : 935), ink = p[front ? 6 : 4];
	let noise = 0;
	for (let x = 0; x < w; x++) {
		const a = tau * x / w;
		noise = noise * .91 + (rng() - .5) * 3;
		const y = Math.floor(164 + (front ? 24 : 0) + 16 * Math.sin(3 * a + id) + 10 * Math.sin(a * 6 + 2) + 6 * Math.sin(a * 11) + noise);
		box(c, x, y, 1, 288 - y, ink);
		if (id === 1 && x % 5 === 0) tree(c, x, y + 5, 19 + rng() * 47, ink, p[front ? 5 : 2] + "77");
		else if (id !== 1) {
			box(c, x, y, 1, Math.max(1, Math.cos(a * 16) * 9 + rng() * 5), p[front ? 5 : 2] + "53");
			for (let j = 1; j < 4; j++) box(c, x, y + Math.floor(rng() * 24), 1, 2, p[front ? 7 : 5] + "38");
		}
	}
}
function town(c, w, p, id, front) {
	const rng = random(527 + (front ? 0 : 251)), city = id === 3;
	const base = 202, ink = p[front ? 7 : 5], side = p[front ? 6 : 4];
	for (let u = 0; u < w;) {
		const size = Math.ceil(12 + rng() * (front ? 26 : 16)), y = Math.floor(base - (city ? 26 + rng() * (front ? 82 : 126) : 6 + rng() * 26));
		box(c, u, y, size, base - y, ink);
		box(c, u, y, size * .29, base - y, side);
		if (city) {
			box(c, u, y, size, 2, p[9] + "99");
			box(c, u + 4, y - 4, size * .5, 4, ink);
			if (rng() < .6) {
				box(c, u + 7, y - 16, 1, 16, ink);
				box(c, u + 7, y - 16, 1, 2, p[2]);
			}
			if (front && rng() < .43) {
				const neon = rng() < .5 ? p[9] : p[2];
				box(c, u + size - 7, y + 4, 8, 27, neon);
				box(c, u + size - 6, y + 5, 6, 25, p[7]);
				for (let j = 0; j < 3; j++) star(c, u + size - 4, y + 9 + 8 * j, 2, neon);
				glow(c, u + size - 3, y + 17, 19, neon + "67");
			}
		} else {
			for (let j = 0; j < 7; j++) box(c, u + j - 2, y - j, size + 4 - j * 2, 1, j === 6 ? p[2] : ink);
			box(c, u + 3, y - 9, 3, 9, ink);
		}
		for (let v = y + 4; v < 199; v += 6) for (let a = u + 2; a < u + size - (city ? 6 : 2); a += 5) {
			const lit = rng();
			box(c, a, v, city ? 2 : 3, city ? 2 : 3, lit < .26 ? p[9] : lit < .4 ? p[3] : p[8] + "83");
			if (lit < .1) glow(c, a, v, 6, p[9] + "aa");
		}
		u += size - 1;
	}
}
function blades(c, x, y, t, p) {
	for (let i = 0; i < 4; i++) {
		const a = t * .68 + i * Math.PI / 2, dx = Math.cos(a), dy = Math.sin(a);
		line(c, x, y, x + dx * 21, y + dy * 21, p[7], 2);
		for (let j = 6; j < 22; j++) line(c, x + dx * j, y + dy * j, x + dx * j - dy * 4, y + dy * j + dx * 4, j % 5 ? p[3] : p[9]);
	}
	oval(c, x, y, 2, 2, p[7]);
}
function island(c, x, y, r, p, mill) {
	const rng = random(Math.floor(x + 432));
	for (let j = -r; j <= r; j++) {
		const d = (1 - Math.abs(j / r)) * (r * .65 + 5 * Math.sin(j * .5));
		box(c, x + j, y, 1, d + 3, j % 7 ? p[6] : p[7]);
		box(c, x + j, y - 1, 1, 4 + rng() * 4, "#40b6a4");
		box(c, x + j, y - 2, 1, 2, "#b5ef9f");
		if (rng() < .1) box(c, x + j, y + 3, 1, 8 + rng() * 16, "#288999");
		if (j % 12 === 0 && (!mill || Math.abs(j) > 10)) tree(c, x + j, y - 2, 8 + rng() * 15, p[6], p[3]);
	}
	if (!mill) return;
	for (let i = 0; i < 30; i++) {
		const d = 9 - Math.floor(i * .15);
		box(c, x - d, y - i - 2, d * 2, 1, p[3]);
		box(c, x - d, y - i - 2, d * .86, 1, p[4]);
	}
	for (let i = 0; i < 10; i++) box(c, x - 9 + i, y - i - 30, 19 - i * 2, 1, i % 3 ? "#cd4d59" : "#ff8176");
	box(c, x - 2, y - 10, 5, 9, p[7]);
	box(c, x - 1, y - 18, 3, 4, p[6]);
}
function ruins(c, w, p) {
	for (let x = 18; x < w; x += 128) {
		for (const k of [0, 43]) {
			const u = x + k;
			box(c, u, 151, 14, 86, p[7]);
			box(c, u, 151, 3, 86, p[5]);
			for (let j = 0; j < 5; j++) box(c, u, 153 + j * 16, 14, 1, p[6]);
			box(c, u - 3, 148, 20, 6, p[6]);
			box(c, u - 4, 147, 22, 2, p[9]);
			for (let j = 0; j < 9; j++) box(c, u + j, 149, 1, j * 13 % 17, p[4]);
		}
		for (let i = 0; i <= 42; i++) {
			const v = Math.sqrt(441 - (i - 21) ** 2);
			box(c, x + 7 + i, 149 - v, 1, 9, p[7]);
			box(c, x + 7 + i, 148 - v, 1, 2, p[4]);
		}
	}
}
function foreground(c, w, p, id) {
	const rng = random(754);
	if (id === 3 || id === 0) {
		for (let x = 0; x < w; x += 39) {
			box(c, x, 222, 3, 25, p[8]);
			box(c, x, 222, 3, 1, p[3]);
		}
		box(c, 0, 224, w, 2, p[8]);
		box(c, 0, 235, w, 1, p[8]);
		for (let x = 40; x < w; x += 312) {
			box(c, x - 2, 158, 4, 86, p[8]);
			box(c, x - 2, 158, 1, 86, p[6]);
			box(c, x - 9, 164, 18, 3, p[8]);
			for (let i = -7; i <= 7; i += 7) box(c, x + i, 160, 2, 4, p[8]);
			for (let i = -40; i < 272; i++) {
				const sag = Math.sin(wrap(i, 312) * Math.PI / 312);
				box(c, x + i, 161 + sag * 34, 1, 1, p[8]);
				box(c, x + i, 166 + sag * 46, 1, 1, p[8]);
			}
			line(c, x, 175, x + 11, 166, p[8], 2);
			box(c, x + 8, 166, 10, 3, p[8]);
			box(c, x + 10, 169, 7, 2, p[3]);
			glow(c, x + 13, 171, 23, p[9] + "cf");
		}
	}
	box(c, 0, 243, w, 45, p[8]);
	box(c, 0, 243, w, 3, p[5]);
	box(c, 0, 246, w, 4, p[7]);
	for (let x = 0; x < w; x += 2) {
		if (id !== 3) {
			const h = Math.round(rng() * 8 + 4 * Math.sin(x * .04));
			line(c, x, 245, x + 2, 242 - h, p[7], 2);
			if (rng() < .36) box(c, x + 1, 241 - h, 2, 3, p[5]);
			if (rng() < .09) {
				line(c, x, 245, x - 2, 234 - h, p[6]);
				star(c, x - 2, 234 - h, 1, rng() < .5 ? p[9] : p[3]);
			}
		} else if (x % 24 === 0) box(c, x, 243, 1, 6, p[8]);
		for (let n = 0; n < 3; n++) box(c, x, 247 + rng() * 21, 1 + rng() * 4, 2, p[7]);
	}
}
function landscape(id, w) {
	const p = inks[id], tile = 624;
	const skybox = sheet(w, 288), mist = sheet(tile, 288), far = sheet(tile, 288), mid = sheet(tile, 288), near = sheet(tile, 288);
	sky(skybox, id, w, p);
	if (id !== 4 && id !== 5) clouds(mist, tile, p, id);
	if (id === 3) town(far, tile, p, id, false);
	else hills(far, tile, id, p, false);
	if (id === 0 || id === 3) town(mid, tile, p, id, true);
	else if (id === 4) ruins(mid, tile, p);
	else if (id === 2) for (let i = 0; i < 4; i++) island(mid, i * 156 + 60, i % 2 ? 167 : 114, i % 2 ? 49 : 29, p, !!(i % 2));
	else hills(mid, tile, id, p, true);
	if (id === 0) {
		for (let j = 0; j < 46; j++) {
			const r = 8 - Math.floor(j / 12);
			box(mid, 119 - r, 196 - j, 2 * r, 1, Math.floor(j / 11) % 2 ? p[3] : "#ed5c67");
			box(mid, 119 - r, 196 - j, r * .7, 1, p[6] + "80");
		}
		box(mid, 111, 149, 16, 3, p[7]);
		box(mid, 114, 141, 10, 8, p[7]);
		box(mid, 115, 142, 8, 6, p[3]);
		for (let i = 0; i < 7; i++) box(mid, 112 + i, 141 - i, 15 - 2 * i, 1, p[7]);
		box(mid, 119, 130, 1, 8, p[7]);
		glow(mid, 119, 145, 21, p[3] + "ca");
	}
	if (id === 1) {
		const rng = random(37);
		for (let u = 34; u < tile; u += 208) {
			for (let y = 0; y < 226; y++) {
				const x = u + Math.sin(y * .029) * 6;
				box(mid, x, y, 13 + Math.max(0, 24 - y * .6), 1, p[7]);
				box(mid, x + 12, y, 2, 1, p[5]);
				if (y < 106 && y % 22 === 0) line(mid, x, y + 36, x + 51, y, p[7], 5);
			}
			for (let i = 0; i < 90; i++) {
				const x = u + rng() * 159 - 69, y = rng() * 49;
				oval(mid, x, y, 7 + rng() * 19, 10, p[5]);
				oval(mid, x, y - 4, 9 + rng() * 18, 10, p[7]);
				if (i % 5 === 0) box(mid, x, y, 1, rng() * 57, p[6]);
			}
		}
	}
	foreground(near, tile, p, id);
	const pool = sheet(w, 288);
	function paint(t, scroll, pulse) {
		const c = pool;
		c.drawImage(skybox.canvas, 0, 0);
		const rng = random(id * 796 + 1);
		for (let i = 0; i < w * .29; i++) {
			const x = rng() * w, y = rng() * 141, a = Math.sin(t * 2.6 + i * 17);
			if (id === 4) {
				const v = wrap(y * 2 - t * (4 + i % 11), 288);
				if (i % 4 === 0) oval(c, x + 3 * Math.sin(t + i), v, 2, 2, "#afffff50");
				box(c, x + 3 * Math.sin(t + i), v - 1, 1, 1, "#e8ffffaa");
			} else if (a > .16) star(c, x, y, a > .97 ? 2 : 0, p[3]);
		}
		function layer(src, speed, alpha = 1) {
			const start = -wrap(Math.round(scroll * speed), tile);
			c.globalAlpha = alpha;
			for (let x = start; x < w; x += tile) c.drawImage(src.canvas, x, 0);
			c.globalAlpha = 1;
			return start;
		}
		layer(mist, 1.8, id === 2 ? .85 : .31);
		layer(far, 3.3, id === 2 ? .56 : .82);
		if (id === 0 || id === 3 || id === 5) {
			box(c, 0, 194, w, 49, p[5]);
			for (let i = 0; i < w * .6; i++) {
				const u = rng() * w, v = 194 + rng() * 49;
				const lit = Math.abs(u - w * .72) < rng() * (v - 157) * .83;
				box(c, u + 4 * Math.sin(i + t * 2), v, 2 + rng() * 14, 1, lit ? p[3] : i % 2 ? p[6] : p[4]);
			}
		}
		if (id === 0 || id === 3) {
			c.save();
			c.beginPath();
			c.rect(0, 0, w, 199);
			c.clip();
			layer(mid, 8);
			c.restore();
			const start = -wrap(Math.round(scroll * 8), tile);
			c.globalAlpha = .42;
			for (let y = 0; y < 43; y += 2) {
				const dx = Math.round(Math.sin(y * 62 + t * 3) * 3);
				for (let x = start - tile; x < w + tile; x += tile) c.drawImage(mid.canvas, 0, 198 - y, tile, 2, x + dx, 199 + y, tile, 2);
			}
			c.globalAlpha = 1;
		} else {
			const start = layer(mid, 8);
			if (id === 2) for (let x = start; x < w; x += tile) for (let i = 1; i < 4; i += 2) blades(c, x + 156 * i + 60, 138, t, p);
		}
		if (id === 0 || id === 2 || id === 4) for (let i = 0; i < 8; i++) {
			const x = wrap(w * .28 + 18 * i + t * 7, w + 27) - 14, y = 59 + Math.sin(i * 3 + t * .42) * 11 - i * .9;
			const flap = Math.round(Math.sin(t * 6 + i * 55) * 2);
			if (id === 4) {
				oval(c, x, y + 92, 5, 2, p[7]);
				line(c, x - 5, y + 92, x - 8, y + 94 + flap, p[7], 2);
				box(c, x + 3, y + 91, 1, 1, p[3]);
			} else {
				line(c, x, y, x - 3, y - 1 + flap, p[7]);
				line(c, x, y, x + 3, y - 1 + flap, p[7]);
			}
		}
		if (id === 4) for (let i = 0; i < 6; i++) {
			const x = wrap(i * 126 + 82 - scroll * 12, 756) - 33, y = 74 + i * 67 % 141 + Math.sin(t + i) * 9;
			glow(c, x, y, 26, "#fa89ff55");
			for (let k = -2; k <= 2; k++) for (let j = 0; j < 19; j++) box(c, x + k * 3 + 2 * Math.sin(j * .34 + t * 2 + k), y + j, 1, 2, "#efa1fdaf");
			oval(c, x, y, 9, 7, "#f993e8b9");
			box(c, x - 10, y, 21, 2, "#ffe4ed");
			box(c, x - 4, y - 5, 4, 2, "#fffffb");
		}
		layer(near, 23);
		for (let i = 0; i < w * .17; i++) {
			const x = wrap(rng() * w - scroll * 14, w), y = wrap(rng() * 275 - t * (3 + i % 6), 275);
			if (id === 3) line(c, x, wrap(y + t * 129, 288), x - 2, wrap(y + t * 129, 288) + 7, "#bfdcff58");
			else if (i % 3 === 0 || id === 1) {
				const d = (1 + Math.sin(i * 439 + t * 2.1)) * .5;
				if (id === 1 || d > .86) glow(c, x, y, 3 + d * 6 + pulse * 4, p[9] + "80");
				if (d > .22) box(c, x, y, 1 + Number(d > .85), 1 + Number(d > .85), p[3]);
			}
		}
		{
			const g = c.createLinearGradient(0, 0, 0, 288);
			g.addColorStop(0, "#0c0b2a66");
			g.addColorStop(.27, "#18143400");
			g.addColorStop(.72, "#13143200");
			g.addColorStop(1, "#080923ab");
			c.fillStyle = g;
			c.fillRect(0, 0, w, 288);
		}
		return c.canvas;
	}
	return {
		paint,
		dispose() {
			for (const c of [
				skybox,
				mist,
				far,
				mid,
				near,
				pool
			]) c.canvas.width = 0;
		}
	};
}
function scenery() {
	const cache = /* @__PURE__ */ new Map();
	let width = 0;
	function clear() {
		cache.forEach((l) => l.dispose());
		cache.clear();
	}
	function paint(c, id, t, scroll, pulse, zoom, dy, alpha) {
		const w = c.canvas.width, h = c.canvas.height;
		const next = Math.round(w * 288 / h);
		if (next !== width) {
			clear();
			width = next;
		}
		if (!cache.has(id)) {
			if (cache.size >= 2) {
				const key = cache.keys().next().value;
				cache.get(key)?.dispose();
				cache.delete(key);
			}
			cache.set(id, landscape(id, width));
		}
		const l = cache.get(id);
		cache.delete(id);
		cache.set(id, l);
		const area = l.paint(t, scroll, pulse);
		const pad = Math.round(h * zoom / 2);
		c.globalAlpha = alpha;
		c.drawImage(area, -Math.round(w * zoom / 2), -pad + Math.round(dy * pad), w + 2 * Math.round(w * zoom / 2), h + 2 * pad);
		c.globalAlpha = 1;
	}
	return {
		paint,
		clear
	};
}
//#endregion
//#region src/ui/pixelScore.ts
function keywordColorAt(ranges, offset, length) {
	if (!ranges?.length) return void 0;
	const end = offset + Math.max(1, length);
	return ranges.find((range) => range.startOffset < end && offset < range.endOffset)?.color;
}
var spells = [
	/星|月|夜|光|空|star|moon|night|sky/i,
	/海|浪|河|水|潮|sea|ocean|wave|river/i,
	/雨|泪|淚|rain|tear/i,
	/花|風|风|春|叶|葉|bloom|flower|wind/i
];
function plan(song) {
	const rows = [];
	for (const l of song.lines.filter((l) => l.text.trim() && Number.isFinite(l.timeMs)).sort((a, b) => a.timeMs - b.timeMs)) {
		const prev = rows.at(-1);
		if (prev && l.timeMs - prev.timeMs < 60) {
			const shift = prev.text.length + 1;
			const prevRanges = prev.keywordRanges ?? [];
			const nextRanges = (l.keywordRanges ?? []).map((range) => ({
				...range,
				startOffset: range.startOffset + shift,
				endOffset: range.endOffset + shift
			}));
			rows[rows.length - 1] = {
				...prev,
				text: prev.text + " " + l.text,
				translation: [prev.translation, l.translation].filter(Boolean).join(" "),
				words: [...prev.words, ...l.words],
				durationMs: Math.max(l.durationMs, prev.durationMs),
				keywordRanges: [...prevRanges, ...nextRanges]
			};
		} else rows.push(l);
	}
	const verses = [];
	const seen = /* @__PURE__ */ new Set();
	function title(start, end) {
		if (end <= start) return;
		const notes = syllables({
			text: song.title.trim() || "像素旅途",
			translation: "",
			timeMs: start,
			durationMs: end - start,
			words: []
		});
		verses.push({
			start,
			end,
			notes,
			sub: song.artist,
			act: 2,
			index: verses.length,
			title: true,
			spell: -1,
			trigger: start
		});
	}
	if (!rows.length) title(0, Math.max(3e3, song.durationMs));
	else if (rows[0].timeMs > 1150) title(0, rows[0].timeMs);
	rows.forEach((line, index) => {
		const start = line.timeMs;
		const next = rows[index + 1]?.timeMs ?? Math.max(song.durationMs, start + (line.durationMs || 4e3));
		const plain = !line.words.length || line.words.length >= 3 && line.words.every((w, j, a) => split(w.text).length === 1 && Math.abs(w.startMs - start - line.durationMs * j / a.length) < 2);
		const sungEnd = plain ? start + Math.min(line.durationMs || next - start, Math.max(4800, split(line.text).length * 450)) : line.words.at(-1)?.endMs || start + line.durationMs;
		const stop = next - sungEnd > 3400 && sungEnd > start ? sungEnd + 420 : next;
		const duration = Math.max(1, Math.min(sungEnd - start || stop - start, stop - start));
		const notes = syllables({
			...line,
			durationMs: duration,
			words: plain ? [] : line.words
		});
		if (!notes.length) return;
		if (line.keywordRanges?.length) for (const note of notes) note.keywordColor = keywordColorAt(line.keywordRanges, note.offset, note.text.length);
		let last = start;
		for (const [k, n] of notes.entries()) {
			const punctuation = /^[\p{P}]+$/u.test(n.text);
			const fallback = start + duration * .88 * k / notes.length;
			n.time = last = Math.max(last, Math.min(stop - 1, n.timed ? n.time : punctuation ? last : fallback));
			if (!n.timed) {
				n.onset = n.time;
				n.end = n.time + duration * .88 / notes.length;
			}
		}
		const rhythm = notes.map((n) => ({ ...n }));
		findRefrains(rhythm, stop);
		for (const [i, n] of notes.entries()) n.repeat = rhythm[i].repeat;
		const key = line.text.trim().toLowerCase();
		const emphasis = seen.has(key) || notes.some((n) => n.repeat) || notes.length * 1e3 / duration > 6.5;
		seen.add(key);
		const cuts = [0];
		let units = 0;
		for (const [j, n] of notes.entries()) {
			units += Math.max(1, split(n.text).length * .56);
			if (units >= 16 && notes.length - j > 3 && notes[j + 1].time - notes[cuts.at(-1)].time > 1050 && stop - notes[j + 1].time > 740) {
				cuts.push(j + 1);
				units = 0;
			}
		}
		cuts.forEach((at, k) => {
			const part = notes.slice(at, cuts[k + 1]);
			const trigger = part.find((n) => spells.some((re) => re.test(n.text)));
			const act = emphasis && index % 3 !== 1 ? 1 : [
				0,
				0,
				1,
				2,
				0,
				1,
				2,
				0
			][index % 8];
			verses.push({
				start: k ? part[0].time : start,
				end: notes[cuts[k + 1]]?.time ?? stop,
				notes: part,
				sub: line.translation,
				act,
				spell: trigger ? spells.findIndex((re) => re.test(trigger.text)) : -1,
				trigger: trigger?.time ?? start,
				index: verses.length,
				title: false
			});
		});
		if (stop < next) title(stop, next);
	});
	return verses;
}
function leadOut(row) {
	return Math.max(0, Math.min(200, (row.end - row.start) * .18, (row.end - row.notes.at(-1).time) * .48));
}
function cueAt(rows, ms, anticipate) {
	let lo = 0, hi = rows.length;
	while (lo < hi) {
		const i = lo + hi >>> 1;
		if (rows[i].start <= ms) lo = i + 1;
		else hi = i;
	}
	const current = rows[Math.max(0, lo - 1)];
	return anticipate && rows[lo] && lo > 0 && ms >= current.end - leadOut(current) ? rows[lo] : current;
}
function locate(row, ms) {
	let i = 0;
	while (i + 1 < row.notes.length && row.notes[i + 1].time <= ms) i++;
	const g = row.notes[i], next = row.notes[i + 1];
	const span = Math.max(1, (next?.time ?? row.end) - g.time);
	const age = ms - g.time;
	return {
		i,
		age,
		span,
		phase: clamp(age / span),
		hold: Math.min(span, g.end - g.time)
	};
}
//#endregion
//#region src/ui/pixelSettings.ts
var journeys = [
	"落日海港",
	"萤火森林",
	"云上风车",
	"霓虹雨巷",
	"深海遗迹",
	"星河彼岸"
];
var acts = [
	"踩字冒险",
	"像素爆破",
	"世界漫游"
];
var pixelDefaults = {
	scenes: 0,
	acts: 0,
	speed: 100,
	motion: 100,
	fox: 1,
	size: 100,
	translation: 1,
	sparks: 100,
	scan: 0,
	contrast: 15,
	interval: 24,
	magic: 1,
	detail: 1,
	camera: 0,
	depth: 100
};
//#endregion
//#region src/ui/pixelWorld.ts
var indices = (labels, mask) => labels.map((_, i) => i).filter((i) => !mask || mask & 1 << i);
var gold = "#ffcb56";
var cream = "#fffee0";
var aqua = "#87fff1";
function magic(c, row, t, amount) {
	const { width: w, height: h } = c.canvas;
	const rng = random(9921 + row.index);
	c.save();
	c.globalAlpha = .84 * amount;
	switch (row.spell) {
		case 0:
			for (let i = 0; i < 7; i++) {
				const x = wrap(rng() * (w + 120) - t * (44 + i * 19), w + 120) - 60;
				const y = rng() * h * .45 + (w - x) * .25;
				for (let j = 0; j < 6; j++) line(c, x + 8 * j, y - 2 * j, x + 8 * (j + 1), y - 2 * (j + 1), [
					"#fffce6",
					"#ffecab",
					"#ffddbcbd",
					"#fffad380",
					"#ffdfca54",
					"#ffe6f525"
				][j]);
				star(c, x, y, i % 3 + 1, cream);
			}
			break;
		case 1:
			for (let k = 0; k < 3; k++) for (let x = 0; x < w; x += 2) {
				const y = h * (.73 + k * .034) + Math.sin(x * .041 + t * 2 + k) * 4 + Math.cos(x * .083 - t * 2) * 2;
				box(c, x, y, 2, 2, k % 2 ? cream : aqua);
				box(c, x, y + 2, 2, h * .12, "#239bba32");
			}
			break;
		case 2:
			for (let i = 0; i < w * .24; i++) {
				const x = wrap(rng() * w - t * 48, w), y = wrap(rng() * h + t * 192, h);
				line(c, x, y, x - 3, y + 12, "#b8eaffbb");
			}
			break;
		case 3: for (let i = 0; i < 34; i++) {
			const x = wrap(rng() * w - t * 32 + 12 * Math.cos(i + t), w);
			const y = wrap(rng() * h + t * 11 + 9 * Math.sin(i + t * 2), h);
			box(c, x, y, 3, 2, "#ff95b0");
			box(c, x + 1, y - 1, 2, 1, cream);
		}
	}
	c.restore();
}
function burst(c, x, y, age, seed, amount, radius) {
	if (age < 0 || age > 560 || !amount) return;
	const rng = random(seed * 421 + 7), u = age / 560;
	for (let j = 0; j < amount * 12; j++) {
		const a = rng() * tau, r = (.34 + rng()) * radius * (1 - (1 - u) ** 3);
		const size = (1 - u) * (1 + rng() * 3);
		box(c, x + r * Math.cos(a), y + r * Math.sin(a) + radius * u * u * .74, size, size, [
			cream,
			gold,
			"#ff677b",
			aqua
		][j % 4]);
	}
}
function rays(c, t, pulse) {
	const { width: w, height: h } = c.canvas;
	const rng = random(319);
	box(c, 0, 0, w, h, "#25154255");
	for (let i = 0; i < 62; i++) {
		const a = tau * rng();
		const r = .36 + rng() * .25 + Math.sin(t * 3 + i) * .028 - .03 * pulse;
		const x = Math.cos(a) * w, y = Math.sin(a) * h;
		const span = .028 + rng() * .11;
		line(c, w * .5 + x * r, h * .48 + y * r, w * .5 + x * (span + r), h * .48 + y * (span + r), i % 2 ? "#fff6b282" : "#ff71af8c", i % 3 + 1);
	}
}
function passage(c, u, seed, density) {
	const { width: w, height: h } = c.canvas;
	const rng = random(seed * 315);
	const peak = Math.sin(u * Math.PI);
	c.save();
	c.globalAlpha = peak * .86;
	for (let i = 0; i < 90 * density; i++) {
		const v = rng(), f = clamp(u * 1.4 - v * .4);
		const x = w * mix(1 - v, v, f), wave = Math.sin(v * 6.28 + seed) * .24;
		const y = h * (.47 + (rng() - .5) * .6 * (1 - peak) + peak * (seed % 3 === 0 ? wave : seed % 3 === 1 ? .12 * Math.cos(v * 3) : -.14 * Math.sin(v * 3)));
		const r = (1 + rng() * 4) * peak;
		box(c, x, y, r, r, [
			gold,
			cream,
			"#ff7993",
			aqua
		][i % 4]);
	}
	c.restore();
}
function postcard(c, layout, t, finish, alpha) {
	const { width: w, height: h } = c.canvas;
	const y = layout.glyphs[0].top - h * .058;
	c.save();
	c.globalAlpha = alpha;
	for (const s of [-1, 1]) {
		for (let j = 0; j < 3; j++) {
			const length = (3 - j) * 5;
			box(c, w / 2 + s * (12 + length * .5) - length * .5, y + j * 3 - 4, length, 2, j === 2 ? gold : cream);
		}
		star(c, w / 2 + s * 34, y - 4, 1, cream);
	}
	const x = w / 2;
	for (let j = -6; j <= 6; j++) {
		const d = 6 - Math.abs(j);
		box(c, x - d, y + j, 2 * d + 1, 1, j < 0 ? cream : gold);
	}
	star(c, x, y, 2, "#ff7942");
	if (finish > 0) {
		const u = w * (1.05 - .29 * finish);
		box(c, u, h * .69, 2, h * .16, cream);
		for (let j = 0; j < 22; j++) box(c, u + j, h * .69 + Math.sin(j * .3 + t * 3) * 2, 1, 13 - j * .31, "#fd544b");
		star(c, u + 7, h * .707, 2, cream);
		glow(c, u, h * .69, 22, "#ffcf4577");
	}
	c.restore();
}
function pixelWorld(canvas) {
	const pen = canvas.getContext("2d", { alpha: true });
	if (!pen) throw new Error("无法创建像素画布");
	const c = pen;
	const land = scenery(), type = printer();
	let source, rows = [];
	let aspect = 16 / 9, w = 0, h = 0;
	let steps = [];
	const layouts = /* @__PURE__ */ new Map();
	let config = "";
	function resize(width, height) {
		if (width > 0 && height > 0) aspect = Math.min(5, Math.max(.27, width / height));
	}
	function invalidate() {
		layouts.clear();
		steps = [];
		type.clear();
	}
	function dispose() {
		invalidate();
		land.clear();
		canvas.width = canvas.height = 0;
		source = void 0;
		rows = [];
	}
	function draw(song, ms, o, pulse, quiet, transparent = false, rearFit) {
		const density = [
			240,
			288,
			360
		][o.detail];
		const nextW = Math.round(density * Math.max(.95, aspect));
		const nextH = Math.round(nextW / aspect);
		if (w !== nextW || h !== nextH) {
			canvas.width = w = nextW;
			canvas.height = h = nextH;
			c.imageSmoothingEnabled = false;
			invalidate();
		}
		if (transparent) c.clearRect(0, 0, w, h);
		if (source !== song) {
			rows = plan(song);
			steps = [];
			source = song;
			layouts.clear();
		}
		const key = o.size + ":" + o.acts;
		if (config !== key) {
			config = key;
			steps = [];
			layouts.clear();
		}
		const moving = !quiet && o.motion > 0;
		const now = cueAt(rows, ms, false);
		const row = moving && (now.title || rows[now.index + 1]?.title) ? cueAt(rows, ms, true) : now;
		if (!row) return;
		const pool = indices(journeys, o.scenes), modes = indices(acts, o.acts);
		const pos = Math.max(0, ms) / 1e3;
		const stage = Math.floor(pos / o.interval);
		const scene = pool[stage % pool.length];
		const fade = stage && pool.length > 1 ? ease((pos - stage * o.interval) / 1.75) : 1;
		const motion = quiet ? 0 : o.motion / 100;
		const t = quiet ? 0 : pos, scroll = (t - (row.title && !rows[row.index + 1] ? Math.max(0, 3.6 - (song.durationMs - ms) / 1e3) ** 2 / 7.2 : 0)) * o.speed / 100;
		const amount = motion ? o.sparks / 100 : 0;
		const beat = motion ? clamp(pulse) : 0;
		function layoutOf(v) {
			let layout = layouts.get(v);
			if (!layout) {
				const act = v.title ? 2 : modes.includes(v.act) ? v.act : modes[v.index % modes.length];
				layout = compose(v, w, h, act, o.size);
				layouts.set(v, layout);
			}
			return layout;
		}
		if (!steps.length && moving && !row.title) steps = route(rows, o.acts);
		const track = !transparent && moving && !row.title && steps.length ? follow(steps, row, ms, o) : null;
		const layout = track ? null : layoutOf(row);
		const age = ms - row.start, left = row.end - ms;
		const next = rows[row.index + 1], prev = rows[row.index - 1];
		const travel = (v) => Math.min(390, (v.end - v.start) * .3);
		const lead = prev ? leadOut(prev) : 0;
		const enter = prev && motion && (!track || prev.title) ? ease(1 - (age + lead) / Math.max(1, lead + Math.min(65, travel(row) * .25))) : 0;
		const exit = next && motion && (!track || next.title) ? ease(1 - (left - leadOut(row)) / Math.min(travel(row), Math.max(1, (row.end - row.notes.at(-1).time) * .48))) : 0;
		const finish = motion && row.title && !next && song.durationMs > 5e3 ? ease(1 - (song.durationMs - ms) / 3600) : 0;
		const zoom = motion * (.036 + .016 * Math.sin(t * .74) + .06 * Math.max(enter, exit) + (track ? .026 + .08 * track.camera.charge + .036 * track.camera.yaw : 0));
		const dy = Math.sin(t * .81) * .35 + (track?.camera.pitch ?? 0) * .46;
		const pan = scroll;
		if (!transparent) {
			if (fade < 1) land.paint(c, pool[(stage - 1) % pool.length], t, pan, beat, zoom, dy, 1);
			land.paint(c, scene, t, pan, beat, zoom, dy, fade);
			if (o.contrast > 0) {
				c.globalAlpha = o.contrast / 100;
				box(c, 0, 0, w, h, "#100e33");
				c.globalAlpha = 1;
			}
			if (o.magic && row.spell >= 0 && !quiet) magic(c, row, t, ease((ms - row.trigger + 150) / 460) * (1 - exit));
			if (track && track.camera.charge > .001) {
				c.globalAlpha = track.camera.charge * (1 - enter) * (1 - exit);
				rays(c, t, beat);
				c.globalAlpha = 1;
			}
		}
		const fit = rearFit && [
			rearFit.left,
			rearFit.top,
			rearFit.width,
			rearFit.height
		].every(Number.isFinite) && rearFit.left >= 0 && rearFit.top >= 0 && rearFit.width > 0 && rearFit.height > 0 && rearFit.left + rearFit.width <= 1.001 && rearFit.top + rearFit.height <= 1.001 ? rearFit : null;
		if (fit) {
			const x = fit.left * w, y = fit.top * h, cw = fit.width * w, ch = fit.height * h, scale = Math.min(cw / w, ch / h);
			c.save();
			c.beginPath();
			c.rect(x, y, cw, ch);
			c.clip();
			c.translate(x + (cw - w * scale) / 2, y + (ch - h * scale) / 2);
			c.scale(scale, scale);
		}
		const alpha = quiet ? 1 : (1 - .77 * exit) * (1 - .66 * enter);
		if (track) crossing(c, type, steps, track, ms, o, scene, beat, alpha);
		else if (layout) {
			if (row.title && !transparent) postcard(c, layout, t, finish, 1 - Math.max(enter, exit));
			if (!transparent && motion && amount && Math.max(enter, exit) > 0) {
				const progress = enter > 0 ? .5 + .5 * (1 - enter) : exit * .5;
				passage(c, progress, enter > 0 ? row.index : row.index + 1, amount);
			}
			const { i, phase } = locate(row, ms);
			const { glyphs, font, act } = layout;
			const shift = motion * (enter * .12 - exit * .15) * w;
			c.save();
			c.translate(Math.round(shift), 0);
			c.globalAlpha = alpha;
			if (act === 0) for (const [j, g] of glyphs.entries()) {
				const len = Math.max(4, g.width * .74);
				const base = g.y + font * .64;
				box(c, g.x - len / 2 - 1, base, len + 2, 4, "#242046");
				box(c, g.x - len / 2, base, len, 2, ms >= row.notes[j].time ? gold : "#a6a2db");
				box(c, g.x - len / 2, base + 2, len * .7, 1, ms >= row.notes[j].time ? "#fc694b" : "#60649c");
			}
			for (const [j, g] of glyphs.entries()) {
				const n = row.notes[j];
				const live = ms >= n.time;
				const recent = ms - n.time;
				const hit = live && !row.title ? 1 - ease(recent / 295) : 0;
				const accent = !!n.repeat || n.end - n.time > 930;
				const bounce = motion * hit;
				const scale = 1 + bounce * (act === 1 ? .18 : .07);
				const y = g.y + font * bounce * (act === 0 ? .08 : -.09);
				const state = row.title ? 0 : !live ? 0 : j === i ? 2 : act === 2 ? 3 : 1;
				const scatter = amount ? Math.min(.99, Math.max(enter * (.45 + .36 * j / glyphs.length), exit * (1 - j / glyphs.length * .5))) : 0;
				if (j === i && live && !row.title) {
					glow(c, g.x, y, font * (1.13 + beat * .18), keywordGlow(n.keywordColor, "a3") ?? (act === 2 ? "#55fff79a" : "#ffb856a3"));
					if (act !== 0) {
						const u = g.x - g.width * .5 + phase * g.width;
						box(c, g.x - g.width * .5, y + font * .62, g.width * phase, 2, cream);
						star(c, u, y + font * .62, 2, gold);
					}
				}
				type.draw(c, n.text, g.x, y, font * scale, layout.base, state, scatter, j + row.index * 256, act, n.keywordColor);
				if (!transparent && live && !row.title) burst(c, g.x, act === 0 ? g.top : y - font * .36, recent, row.index * 111 + j, amount * (accent ? 1.4 : .68), font * (act === 1 ? 1.12 : .65));
			}
			if (!transparent && act === 2 && !layout.two && !row.title) {
				const base = layout.floor + 2;
				const a = Math.round(base - font * 1.22);
				c.globalAlpha = alpha * .23;
				for (let j = 0; j < font * .65; j += 2) {
					const sx = Math.round(Math.sin(j * .83 + t * 2.8) * 4);
					c.drawImage(canvas, 0, Math.round(a + font - j), w, 1, sx - shift, Math.round(base + j), w, 1);
				}
				c.globalAlpha = alpha;
			}
			if (!transparent && o.fox && moving) {
				c.save();
				c.translate(-Math.round(shift), 0);
				const x = mix(.386, .69, finish);
				const rise = exit * .16 + enter * .16;
				const travel = {
					x: 0,
					y: 0,
					z: 0,
					air: Math.max(enter, exit),
					lift: 0,
					trail: 0,
					camera: {
						yaw: .33 + .13 * Math.sin(t * .64),
						pitch: .19,
						scale: 1,
						focus: 8,
						charge: 0,
						soar: 0
					}
				};
				const unit = Math.min(h * .123, w * .11);
				const view = space(c, travel, unit, [x, .839 - rise]);
				oval(c, x * w, h * .84, unit * .44, 2, "#17143998");
				runner(view, travel, t, 0, 1, ease(ms / 1050) * (1 - finish));
				c.restore();
			} else if (!transparent && o.fox) {
				const x = w * .386, y = h * .835;
				const scale = Math.max(1, Math.round(Math.min(h, w) / 244));
				oval(c, x, y, scale * 10, 2, "#17143998");
				fox(c, x, y, t, 0, 0, false, scale);
			}
			c.restore();
		}
		if ((o.translation || row.title) && row.sub.trim()) {
			c.save();
			c.globalAlpha = quiet ? 1 : alpha;
			const sub = row.sub.trim(), height = Math.round(Math.min(h * .051, w * .047));
			c.font = "bold " + height + "px " + lyricFontStack("\"Microsoft YaHei\",sans-serif", sub, "pixel");
			c.textAlign = "center";
			c.textBaseline = "middle";
			c.lineJoin = "round";
			c.lineWidth = transparent ? 4 : 3;
			c.strokeStyle = "#1d1942";
			c.fillStyle = cream;
			const y = Math.round(layout ? Math.min(h * .78, layout.floor + height * 1.32) : h * .831);
			c.strokeText(sub, w / 2, y, w * .84);
			c.fillText(sub, w / 2, y, w * .84);
			c.restore();
		}
		if (fit) c.restore();
		if (!transparent && o.scan) {
			c.globalAlpha = o.scan / 100;
			for (let j = 1; j < h; j += 2) box(c, 0, j, w, 1, "#080623");
			c.globalAlpha = 1;
		}
	}
	return {
		resize,
		draw,
		invalidate,
		dispose
	};
}
//#endregion
//#region src/pixelEngineEntry.ts
/**
* 像素旅途独立引擎入口（Folium 移植）。
* 风景、歌词字模、逐字演出全部来自 Zilux2 的 pixelWorld / pixelScore / pixelPrint；
* 这里只管理 canvas、尺寸、字体和逐帧输入，并转交 Folia 的透明背景开关。
*/
var catalog = {
	pixelDefaults,
	journeys,
	acts
};
function createPixelEngine(host) {
	const canvas = document.createElement("canvas");
	canvas.setAttribute("aria-hidden", "true");
	canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:none;";
	host.appendChild(canvas);
	let world;
	try {
		world = pixelWorld(canvas);
	} catch (error) {
		canvas.remove();
		throw error;
	}
	let font = null;
	let disposed = false;
	return {
		canvas,
		/** 只记录宽高比；像素画布的真实分辨率按 detail（240 / 288 / 360）在 draw 里决定。 */
		resize(width, height) {
			if (disposed) return;
			world.resize(Math.max(1, width), Math.max(1, height));
		},
		/** 宿主字体栈叠在 Zilux2 默认字族前，并清掉按字族缓存的字模与排版。 */
		setFont(stack) {
			if (disposed || stack === font) return;
			font = stack;
			setFoliaFontStack(stack);
			world.invalidate();
		},
		invalidate() {
			if (!disposed) world.invalidate();
		},
		draw(song, ms, options, pulse = 0, quiet = false, transparent = false, rearFit) {
			if (disposed || !song) return;
			setFoliaFontStack(font ?? "");
			world.draw(song, ms, options, pulse, quiet, transparent, rearFit);
		},
		dispose() {
			if (disposed) return;
			disposed = true;
			world.dispose();
			canvas.remove();
		}
	};
}
//#endregion
export { catalog, createPixelEngine };
