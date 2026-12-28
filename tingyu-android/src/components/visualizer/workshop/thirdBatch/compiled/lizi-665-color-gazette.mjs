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
	const fragment = "#version 300 es\nprecision mediump float;\nin vec2 vUv;in float vShade;uniform sampler2D uTexture;uniform float uOpacity;uniform float uLight;out vec4 outColor;void main(){vec4 c=texture(uTexture,vUv);outColor=vec4(c.rgb*vShade*uLight,c.a*uOpacity);}";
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
	function mesh(gl, curved = false) {
		const n = curved ? 18 : 1, m = curved ? 10 : 1, verts = [], indices = [];
		for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
			const u = i / n, v = j / m;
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
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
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
	function mountGazette3D(container, ctx, defaults, drawPrint, onFailure) {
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
		let program, flat, curved, prints = [], dead = false, subscriptions = [], palette = null, coverUrl = "", coverRevision = 0, coverImage = null, noise = makeNoise("color-gazette-3d"), rw = 0, rh = 0, checkedFrame = false;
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
			for (const m of [flat, curved]) if (m) {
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
			prints = [
				"backing",
				"print",
				"shadow",
				"poster"
			].map((name) => createPrint(gl, name));
			gl.useProgram(program);
			gl.uniform1i(gl.getUniformLocation(program, "uTexture"), 0);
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
		const matrixUniform = gl.getUniformLocation(program, "uMvp"), opacityUniform = gl.getUniformLocation(program, "uOpacity"), lightUniform = gl.getUniformLocation(program, "uLight"), depthBits = gl.getParameter(gl.DEPTH_BITS);
		function refreshCover(url) {
			if (url === coverUrl) return;
			coverUrl = url;
			coverRevision++;
			palette = null;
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
					], weight = 0;
					for (let i = 0; i < d.length; i += 4) {
						const a = [
							d[i],
							d[i + 1],
							d[i + 2]
						], l = (a[0] + a[1] + a[2]) / 765, k = (.2 + (Math.max(...a) - Math.min(...a)) / 255) * Math.max(.1, 1 - Math.abs(l - .5) * 1.65);
						if (d[i + 3] > 100) {
							for (let j = 0; j < 3; j++) sum[j] += a[j] * k;
							weight += k;
						}
					}
					if (weight > 0) palette = sum.map((a) => a / weight);
				} catch {}
				coverRevision++;
				ctx.requestFrame?.();
			};
			image.onerror = () => {};
			image.src = url;
		}
		const sampleText = (l) => String(l?.fullText ?? l?.text ?? "").trim();
		function makeRects(r, w, h, idx) {
			const k = Math.max(0, idx) % 3, wide = r.width > r.height * 1.18, mirror = k === 1;
			const R = (x, y, a, b) => ({
				left: r.left + r.width * x,
				top: r.top + r.height * y,
				width: r.width * a,
				height: r.height * b
			});
			const main = wide ? mirror ? R(.3, .025, .76, .96) : R(-.018, .025, .76, .96) : mirror ? R(-.02, .18, 1.04, .8) : R(-.02, -.01, 1.04, 1.02);
			const poster = wide ? mirror ? R(-.095, .04, .43, .93) : R(.665, .045, .43, .93) : mirror ? R(.28, -.08, .79, .47) : R(.415, .46, .68, .38);
			return {
				wide,
				mirror,
				main,
				poster,
				shadow: {
					...poster,
					left: poster.left + Math.min(w, h) * .015,
					top: poster.top + Math.min(w, h) * .018
				},
				backing: {
					left: -w * .34,
					top: -h * .3,
					width: w * 1.68,
					height: h * 1.6
				}
			};
		}
		function upload(p, rect, frame, key, quality) {
			const ratio = Math.max(.4, Math.min(quality === "low" ? 1 : quality === "mid" ? 1.12 : 1.4, (quality === "low" ? 640 : quality === "mid" ? 864 : 1088) / Math.max(1, rect.width, rect.height), Math.sqrt(9e5 / Math.max(1, rect.width * rect.height))));
			const pw = Math.max(32, Math.round(rect.width * ratio)), ph = Math.max(32, Math.round(rect.height * ratio));
			const state = p.name + ":" + pw + ":" + ph + ":" + key;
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
			drawPrint(p.name, {
				...frame,
				g,
				w: pw,
				h: ph,
				safe: {
					left: 0,
					top: 0,
					width: pw,
					height: ph
				},
				noise
			});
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
			const age = Math.max(0, time - (+line?.startTime || 0)), transparent = !!(surf.transparent || cfg.transparentBackground), showText = d.showText !== false, safe = readingBounds(ctx, w, h);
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
			const targetRects = makeRects(safe, w, h, idx), enter = still || idx <= 0 ? 1 : ease(age / (cfg.camStyle === "cinema" ? .78 : .43));
			const priorRects = idx > 0 && enter < 1 ? makeRects(safe, w, h, idx - 1) : targetRects;
			const blendRect = (a, b) => Object.fromEntries([
				"left",
				"top",
				"width",
				"height"
			].map((k) => [k, a[k] + (b[k] - a[k]) * enter]));
			const rects = {
				...targetRects,
				main: blendRect(priorRects.main, targetRects.main),
				poster: blendRect(priorRects.poster, targetRects.poster),
				shadow: blendRect(priorRects.shadow, targetRects.shadow)
			};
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
				previous: sampleText(lines[idx - 1]),
				next: sampleText(lines[idx + 1]),
				time,
				age: 2,
				still: true,
				audio,
				bass,
				transparent,
				wide: rects.wide,
				mirror: rects.mirror
			};
			const staticKey = JSON.stringify([
				cfg,
				themeKey,
				coverRevision,
				rects.wide,
				rects.mirror,
				transparent,
				showText,
				lyricsScale,
				idx,
				lyricText,
				glyphs.map((ch) => [
					ch.char,
					ch.progress >= 1 ? 2 : ch.progress > 0 ? 1 : 0,
					ch.keyword
				]),
				part,
				frame.previous,
				frame.next,
				song.id,
				song.title,
				song.artist
			]);
			for (const p of prints) upload(p, targetRects[p.name === "print" ? "main" : p.name], frame, p.name === "backing" || p.name === "shadow" ? JSON.stringify([
				cfg.paperTone,
				q,
				cfg.grain,
				theme.accent,
				coverRevision,
				rects.wide
			]) : staticKey, q);
			const baseDistance = 5.15, fov = Math.PI * 41 / 180, worldH = 2 * baseDistance * Math.tan(fov / 2), cinema = cfg.camStyle === "cinema";
			const t = still ? 0 : time, oldShift = idx <= 0 ? Math.max(0, idx) % 3 - 1 : (idx - 1) % 3 - 1, keyShift = oldShift + (Math.max(0, idx) % 3 - 1 - oldShift) * enter, lineEnter = still ? 1 : ease(age / .95);
			const yaw = (cinema ? .155 : .058) * Math.sin(t * .53 + keyShift * .32) + keyShift * .055;
			const pitch = (cinema ? .105 : .045) * Math.cos(t * .39 + keyShift * .45) + .055;
			const distance = baseDistance + (cinema ? .11 : .035) * Math.cos(t * .3) - (cinema ? .32 : .13) * ease(still ? .5 : progress) - .11 * (1 - lineEnter);
			const shake = cfg.shake && !still ? bass * .016 * Math.sin(time * 42) : 0;
			const target = [
				.068 * keyShift + .052 * Math.sin(t * .37) + shake,
				.045 * Math.cos(t * .39),
				0
			];
			const eye = [
				target[0] + Math.sin(yaw) * distance,
				target[1] + Math.sin(pitch) * distance,
				Math.cos(yaw) * Math.cos(pitch) * distance
			];
			const vp = multiply(perspective(fov, w / h, .1, 60), lookAt(eye, target));
			gl.useProgram(program);
			gl.enable(gl.DEPTH_TEST);
			gl.depthMask(true);
			gl.disable(gl.SCISSOR_TEST);
			const paper = cfg.paperTone === "white" ? [
				253,
				253,
				251
			] : [
				251,
				247,
				235
			];
			gl.clearColor(paper[0] / 255, paper[1] / 255, paper[2] / 255, transparent ? 0 : 1);
			gl.clearDepth(1);
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
			const opacity = clamp(cfg.opacity, .2, 1);
			rects.mirror;
			const lift = idx > 0 && !still ? Math.sin(Math.PI * enter) : 0;
			const anglesMirror = (priorRects.mirror ? -1 : 1) + ((targetRects.mirror ? -1 : 1) - (priorRects.mirror ? -1 : 1)) * enter;
			const definitions = {
				backing: {
					rect: rects.backing,
					z: -.68,
					angles: [
						-.035,
						.031,
						-.021
					],
					mesh: flat,
					light: .965
				},
				print: {
					rect: rects.main,
					z: 0,
					angles: [
						-.046 + .028 * Math.sin(t * .31),
						anglesMirror * .065,
						anglesMirror * -.034
					],
					mesh: curved,
					light: 1
				},
				shadow: {
					rect: rects.shadow,
					z: .1 + lift * .16,
					angles: [
						.048,
						anglesMirror * -.14,
						anglesMirror * .027
					],
					mesh: flat,
					light: 1
				},
				poster: {
					rect: rects.poster,
					z: .27 + .02 * Math.sin(t * .48) + lift * .19,
					angles: [
						.07 + .043 * Math.sin(t * .37) + lift * .14,
						anglesMirror * -.2 + .045 * Math.cos(t * .47) + (targetRects.mirror ? 1 : -1) * lift * .29,
						anglesMirror * .035
					],
					mesh: curved,
					light: 1
				}
			};
			const models = {};
			function draw(name, alpha) {
				const p = prints.find((x) => x.name === name), def = definitions[name];
				if (!p) return;
				const model = modelMatrix(def.rect, w, h, worldH, def.z, def.angles), mvp = multiply(vp, model);
				models[name] = {
					z: def.z,
					mvp: Array.from(mvp).map((v) => +v.toFixed(5)),
					rect: def.rect,
					vertices: def.mesh.vertexCount
				};
				gl.activeTexture(gl.TEXTURE0);
				gl.bindTexture(gl.TEXTURE_2D, p.texture);
				gl.uniformMatrix4fv(matrixUniform, false, mvp);
				gl.uniform1f(opacityUniform, alpha);
				gl.uniform1f(lightUniform, def.light);
				gl.bindVertexArray(def.mesh.vao);
				gl.drawElements(gl.TRIANGLES, def.mesh.count, gl.UNSIGNED_SHORT, 0);
			}
			if (!transparent) draw("backing", opacity);
			const x = Math.max(0, Math.floor(safe.left * rw / w)), y = Math.max(0, Math.floor((h - safe.top - safe.height) * rh / h));
			const sw = Math.max(1, Math.min(rw - x, Math.ceil(safe.width * rw / w))), sh = Math.max(1, Math.min(rh - y, Math.ceil(safe.height * rh / h)));
			gl.enable(gl.SCISSOR_TEST);
			gl.scissor(x, y, sw, sh);
			draw("print", opacity);
			gl.depthMask(false);
			draw("shadow", opacity * .28);
			gl.depthMask(true);
			draw("poster", opacity);
			gl.disable(gl.SCISSOR_TEST);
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
	function paletteOf(f) {
		if (f.cfg.palette === "editorial") return {
			primary: [
				182,
				44,
				68
			],
			secondary: [
				217,
				72,
				108
			],
			dark: [
				59,
				43,
				68
			],
			warm: [
				239,
				150,
				91
			],
			mint: [
				36,
				157,
				158
			],
			ink: [
				60,
				76,
				92
			]
		};
		if (f.cfg.palette === "cobalt") return {
			primary: [
				24,
				82,
				166
			],
			secondary: [
				231,
				91,
				145
			],
			dark: [
				44,
				37,
				87
			],
			warm: [
				242,
				166,
				85
			],
			mint: [
				60,
				191,
				199
			],
			ink: [
				43,
				94,
				145
			]
		};
		const a = f.palette || f.theme.accent;
		return {
			primary: rgbMix(a, [
				25,
				109,
				139
			], .72),
			secondary: rgbMix(a, [
				238,
				88,
				173
			], .92),
			dark: rgbMix(a, [
				65,
				39,
				86
			], .92),
			warm: rgbMix(a, [
				246,
				154,
				98
			], .92),
			mint: rgbMix(a, [
				60,
				203,
				198
			], .86),
			ink: rgbMix(a, [
				53,
				74,
				102
			], .8)
		};
	}
	function halftone(g, x, y, w, h, color, step, alpha) {
		if (w <= 0 || h <= 0) return;
		g.save();
		g.beginPath();
		g.rect(x, y, w, h);
		g.clip();
		g.fillStyle = ink(color, alpha);
		for (let yy = y, row = 0; yy < y + h + step; yy += step, row++) for (let xx = x + (row % 2 ? step / 2 : 0), col = 0; xx < x + w + step; xx += step, col++) {
			const radius = step * (.105 + .195 * (.5 + .5 * Math.sin(col * .16 + row * .12)));
			g.beginPath();
			g.arc(xx, yy, radius, 0, 2 * Math.PI);
			g.fill();
		}
		g.restore();
	}
	function camera(f, local = false) {
		const { safe: r, w, h, cfg, time, still, age, bass, idx, glyphs } = f, min = Math.min(local ? r.width : w, local ? r.height : h);
		const cinematic = cfg.camStyle === "cinema", k = Math.max(0, idx) % 3;
		const progress = glyphs.length ? glyphs.reduce((sum, x) => sum + x.progress, 0) / glyphs.length : 0;
		const angle = [
			-.057,
			.045,
			-.026
		][k] + (still ? 0 : Math.sin(time * .31) * (cinematic ? .019 : .006));
		const zoom = 1 + (cinematic ? .062 : .023) * (still ? .5 : ease(progress));
		const drift = (still ? 0 : Math.sin(time * .48) * (cinematic ? .025 : .008)) * min + (k - 1) * min * .008;
		const lift = (still ? 0 : Math.cos(time * .35) * (cinematic ? .018 : .006)) * min;
		const beat = cfg.shake && !still ? bass * min * .007 * Math.sin(time * 41) : 0;
		const cx = local ? r.left + r.width / 2 : w / 2, cy = local ? r.top + r.height / 2 : h / 2;
		f.g.translate(cx + drift + beat, cy + lift);
		f.g.rotate(angle);
		f.g.transform(zoom, -.013 * (k - 1), .024 * (k - 1), zoom, 0, 0);
		f.g.translate(-cx, -cy);
	}
	function drawPaper(f, p, paper) {
		const { g, w, h, cfg, transparent, noise, idx } = f, min = Math.min(w, h), k = Math.max(0, idx) % 3, dots = Math.max(3, min * .0128 * (cfg.quality === "low" ? 1.7 : cfg.quality === "mid" ? 1.25 : 1));
		const grain = clamp(cfg.grain, 0, 1);
		if (!transparent) {
			const bg = g.createLinearGradient(0, 0, w, h);
			bg.addColorStop(0, ink(rgbMix(paper, [
				210,
				205,
				194
			], .11)));
			bg.addColorStop(.52, ink(paper));
			bg.addColorStop(1, ink(rgbMix(paper, [
				215,
				181,
				142
			], .23)));
			g.fillStyle = bg;
			g.fillRect(0, 0, w, h);
			g.save();
			camera(f, false);
			g.fillStyle = ink(rgbMix(paper, [
				200,
				184,
				160
			], .27));
			g.fillRect(-w * .12, h * .035, w * 1.2, h * 1.1);
			g.shadowColor = "rgba(68,48,57,.22)";
			g.shadowBlur = min * .033;
			g.shadowOffsetY = min * .015;
			g.fillStyle = ink(paper);
			g.fillRect(-w * .03, -h * .1, w * 1.12, h * 1.2);
			g.shadowBlur = 0;
			g.shadowOffsetY = 0;
			const split = k === 1 ? w * .34 : w * .68;
			const fold = g.createLinearGradient(split - w * .027, 0, split + w * .036, 0);
			fold.addColorStop(0, "rgba(102,77,48,0)");
			fold.addColorStop(.43, "rgba(106,91,69,.085)");
			fold.addColorStop(.5, "rgba(98,74,60,.15)");
			fold.addColorStop(.65, "rgba(255,255,252,.76)");
			fold.addColorStop(1, "rgba(255,255,255,0)");
			g.fillStyle = fold;
			g.fillRect(split - w * .027, -h * .1, w * .063, h * 1.25);
			g.strokeStyle = ink(p.dark, .15);
			g.lineWidth = Math.max(.45, min * .0012);
			g.beginPath();
			g.moveTo(-w * .03, h * .074);
			g.lineTo(w * 1.06, h * .074);
			g.moveTo(-w * .02, h * .915);
			g.lineTo(w * 1.09, h * .915);
			g.stroke();
			const lineX = k === 1 ? w * .54 : w * .25;
			g.strokeStyle = ink(p.primary, .065);
			g.beginPath();
			g.moveTo(lineX, h * .12);
			g.lineTo(lineX, h * .88);
			g.stroke();
			g.strokeStyle = ink(p.primary, .075);
			g.lineWidth = .5;
			g.beginPath();
			for (let n = 0; n < 3; n++) {
				const yy = h * (.26 + n * .084);
				g.moveTo(w * .027, yy);
				g.lineTo(w * .18, yy);
			}
			g.stroke();
			g.restore();
			texture(g, noise, w, h, grain * .43);
		}
		g.save();
		camera(f, false);
		const px = k !== 1 ? w * .8 : -w * .22, py = k === 2 ? -h * .2 : h * .2;
		const pw = w * .57, ph = h * .75;
		g.fillStyle = ink(p.primary, .95);
		g.fillRect(px, py, pw, ph);
		g.fillStyle = ink(p.warm, .8);
		g.beginPath();
		g.arc(px + pw * .8, py + ph * .88, Math.min(pw, ph) * .45, 0, 2 * Math.PI);
		g.fill();
		g.fillStyle = ink(p.mint, .63);
		g.beginPath();
		g.moveTo(px, py + ph * .76);
		g.lineTo(px + pw, py + ph * .51);
		g.lineTo(px + pw, py + ph);
		g.lineTo(px, py + ph);
		g.closePath();
		g.fill();
		g.strokeStyle = ink(paper, .72);
		g.lineWidth = Math.max(.7, min * .002);
		g.beginPath();
		g.arc(px + pw * .25, py + ph * .26, Math.min(pw, ph) * .36, 0, 2 * Math.PI);
		g.stroke();
		halftone(g, px, py + ph * .58, pw, ph * .42, p.dark, dots, .22);
		g.restore();
	}
	function A(r, x, y, w, h) {
		return {
			left: r.left + r.width * x,
			top: r.top + r.height * y,
			width: r.width * w,
			height: r.height * h
		};
	}
	function glyphColor(ch, p, i, live) {
		if (ch.keyword && live) return ch.keyword;
		const inks = [
			p.warm,
			p.secondary,
			p.dark,
			p.mint,
			p.primary,
			p.dark,
			p.secondary
		];
		return live ? inks[i % inks.length] : rgbMix(p.dark, [
			234,
			226,
			217
		], .65);
	}
	function textCall(g, char, x, y, size, weight, font, color, opacity = 1) {
		setFont(g, size, weight, font);
		g.fillStyle = ink(color, opacity);
		g.fillText(char, x, y);
	}
	function headline(f, p, paper, chars, box, style) {
		if (!chars.length) return;
		const { g, theme, cfg, age, still, lyricsScale } = f, min = Math.min(box.width, box.height);
		const active = chars.find((x) => x.progress > 0 && x.progress < 1);
		let fs = Math.max(7, Math.min(box.height * .68, box.width * .26) * lyricsScale);
		const factors = chars.map((ch, i) => style === 0 ? i === 0 ? 1.38 : ch.index === active?.index ? .76 : i % 5 === 1 ? .57 : .46 : i === 0 ? 1.12 : ch.index === active?.index ? 1.04 : .82);
		const weight = style === 0 ? Math.max(820, theme.weight) : Math.max(650, theme.weight - 20), spacing = .018;
		let rows = [], row = [], used = 0;
		const measure = (ch, size) => {
			setFont(g, size, weight, theme.font);
			return g.measureText(ch).width + size * spacing;
		};
		for (let pass = 0; pass < 20; pass++) {
			rows = [];
			row = [];
			used = 0;
			for (let i = 0; i < chars.length; i++) {
				const ch = chars[i], size = fs * factors[i], width = measure(ch.char, size);
				if (row.length && used + width > box.width * .95) {
					rows.push({
						items: row,
						width: used
					});
					row = [];
					used = 0;
				}
				row.push({
					ch,
					size,
					width,
					i
				});
				used += width;
			}
			if (row.length) rows.push({
				items: row,
				width: used
			});
			const needed = rows.reduce((sum, row) => sum + Math.max(...row.items.map((t) => t.size)) * 1.05, 0);
			if (rows.length <= 3 && needed <= box.height * .9 && rows.every((row) => row.width <= box.width * .99)) break;
			fs *= .89;
		}
		const heights = rows.map((row) => Math.max(...row.items.map((t) => t.size)) * 1.12), height = heights.reduce((a, b) => a + b, 0);
		let y = box.top + (box.height - height) * .47;
		const shift = still ? 0 : (1 - cubic(age / (cfg.camStyle === "cinema" ? .52 : .31))) * min * .055;
		g.save();
		g.beginPath();
		g.rect(box.left, box.top, box.width, box.height);
		g.clip();
		g.textAlign = "left";
		g.textBaseline = "alphabetic";
		for (let ri = 0; ri < rows.length; ri++) {
			let x = box.left + box.width * (style === 2 ? .025 : 0), base = y + heights[ri] * .78 + shift;
			for (const it of rows[ri].items) {
				const { ch, size, width, i } = it, lit = ch.progress > 0, singing = ch.index === active?.index;
				const color = singing ? ch.keyword || p.secondary : style === 0 && lit ? ch.keyword || (i === 0 ? p.warm : i % 5 === 1 ? p.secondary : i % 7 === 4 ? p.mint : p.dark) : glyphColor(ch, p, i, lit);
				if (lit && cfg.markStyle === "highlight" && (singing || i % 4 === 2)) {
					g.fillStyle = ink(singing ? p.warm : p.mint, singing ? .51 : .23);
					g.fillRect(x, base - size * .34, width, size * .39);
				}
				if (lit && cfg.markStyle === "stamp") {
					g.lineWidth = singing ? 1.3 : .75;
					g.strokeStyle = ink(p.secondary, .65);
					g.strokeRect(x, base - size * .79, width, size * .7);
				}
				textCall(g, ch.char, x, base, size, weight, theme.font, color, .98);
				x += width;
			}
			y += heights[ri];
		}
		g.restore();
	}
	function heroPrint(f, p, paper, hero, box, side) {
		const { g, cfg, theme, still, age } = f, min = Math.min(box.width, box.height), dots = Math.max(3, min * .034 * (cfg.quality === "low" ? 1.52 : 1));
		if (!hero) return;
		g.save();
		g.beginPath();
		g.rect(box.left, box.top, box.width, box.height);
		g.clip();
		const xEdge = side === "left" ? box.left - box.width * .21 : box.left + box.width * .02, top = box.top - box.height * .07, pw = box.width * 1.2, ph = box.height * 1.12;
		g.fillStyle = ink(p.primary, .96);
		g.fillRect(xEdge, top, pw, ph);
		g.fillStyle = ink(p.warm, .91);
		g.beginPath();
		g.arc(box.left + box.width * .88, box.top + box.height * .84, min * .43, 0, 2 * Math.PI);
		g.fill();
		g.fillStyle = ink(paper, .95);
		g.fillRect(box.left, box.top + box.height * .7, box.width, box.height * .3);
		halftone(g, box.left, box.top + box.height * .6, box.width, box.height * .4, p.dark, dots, .25);
		g.strokeStyle = ink(paper, .72);
		g.lineWidth = Math.max(.6, min * .006);
		g.beginPath();
		g.arc(box.left + box.width * .6, box.top + box.height * .3, min * .42, 0, Math.PI * 2);
		g.stroke();
		const desired = Math.min(box.width * 1.46, box.height * .92), hs = Math.max(8, desired);
		const cx = box.left + box.width * (side === "left" ? .36 : .66), cy = box.top + box.height * .34;
		const osc = still ? 0 : (1 - cubic(age / .48)) * min * .055;
		g.save();
		g.translate(cx, cy + osc);
		g.rotate(-.035);
		g.textAlign = "center";
		g.textBaseline = "middle";
		setFont(g, hs, Math.max(900, theme.weight), theme.font);
		g.fillStyle = ink(hero.keyword || p.secondary, .99);
		g.fillText(hero.char, 0, 0);
		g.restore();
		g.strokeStyle = ink(p.dark, .26);
		g.lineWidth = .7;
		g.beginPath();
		g.moveTo(box.left + box.width * .05, box.top + box.height * .81);
		g.lineTo(box.left + box.width * .97, box.top + box.height * .81);
		g.stroke();
		g.textAlign = "left";
		g.textBaseline = "middle";
		fitFont(g, "MUSIC / EDITION " + String(Math.max(0, f.idx) + 1).padStart(2, "0"), box.width * .9, Math.max(5, min * .073), 700, theme.font);
		g.fillStyle = ink(p.dark, .7);
		g.fillText("MUSIC / EDITION " + String(Math.max(0, f.idx) + 1).padStart(2, "0"), box.left + box.width * .06, box.top + box.height * .9);
		g.restore();
	}
	function printNote(f, p, content, box, style) {
		const { g, theme, safe } = f;
		if (!content) return;
		const size = Math.max(5, Math.min(box.height * .34, box.width * .14, Math.min(safe.width, safe.height) * .051));
		const weight = style === 0 ? 650 : 540;
		g.save();
		g.beginPath();
		g.rect(box.left, box.top, box.width, box.height);
		g.clip();
		g.textBaseline = "top";
		g.textAlign = "left";
		g.fillStyle = ink(style === 0 ? p.dark : p.ink, style === 0 ? .84 : .67);
		if (/^[\x00-\x7f\s]+$/.test(content) && /\s/.test(content)) {
			let fs = size, rows = [];
			for (let pass = 0; pass < 12; pass++) {
				setFont(g, fs, weight, theme.font);
				rows = [];
				let part = "";
				for (const word of content.trim().split(/\s+/)) if (part && g.measureText(part + " " + word).width > box.width * .97) {
					rows.push(part);
					part = word;
				} else part += (part ? " " : "") + word;
				if (part) rows.push(part);
				if (rows.length <= 3 && rows.length * fs * 1.16 <= box.height * .9 && rows.every((x) => g.measureText(x).width <= box.width)) break;
				fs *= .86;
			}
			setFont(g, fs, weight, theme.font);
			rows.forEach((line, i) => g.fillText(line, box.left, box.top + i * fs * 1.16));
		} else {
			const rows = glyphRows(g, Array.from(content).map((char, index) => ({
				char,
				index
			})), box.width * .97, box.height * .86, size, weight, theme.font, 0, 3);
			setFont(g, rows.size, weight, theme.font);
			rows.rows.forEach((row, i) => g.fillText(row.items.map((ch) => ch.char).join(""), box.left, box.top + i * rows.size * 1.17));
		}
		g.restore();
	}
	function painter(f) {
		const { g, w, h, safe: r, cfg, theme, showText, glyphs, part, age, still, idx, song, previous, next } = f;
		const p = paletteOf(f), paper = cfg.paperTone === "white" ? [
			253,
			253,
			251
		] : [
			251,
			247,
			235
		];
		g.globalAlpha = clamp(cfg.opacity, .2, 1);
		drawPaper(f, p, paper);
		if (!showText) return;
		const min = Math.min(r.width, r.height), pad = Math.max(3, min * .035), wide = r.width > r.height * 1.18, k = Math.max(0, idx) % 3;
		const page = {
			left: r.left + pad,
			top: r.top + pad,
			width: r.width - 2 * pad,
			height: r.height - 2 * pad
		};
		clip(g, r, () => {
			g.save();
			camera(f, true);
			const left = k === 1, poster = wide ? left ? A(page, .018, .14, .31, .78) : A(page, .7, .025, .29, .91) : k === 1 ? A(page, .08, .035, .85, .35) : A(page, .43, .5, .56, .42);
			const main = wide ? left ? A(page, .39, .12, .56, .27) : A(page, .025, .14, .64, .31) : k === 1 ? A(page, .03, .42, .91, .23) : A(page, .015, .13, .91, .31);
			const c1 = wide ? left ? A(page, .41, .46, .25, .21) : A(page, .04, .54, .3, .23) : k === 1 ? A(page, .035, .67, .44, .18) : A(page, .015, .46, .4, .24);
			const c2 = wide ? left ? A(page, .7, .49, .27, .2) : A(page, .39, .5, .28, .25) : k === 1 ? A(page, .52, .66, .44, .18) : A(page, .015, .73, .4, .14);
			const footer = wide ? left ? A(page, .39, .82, .56, .1) : A(page, .04, .82, .63, .1) : A(page, .03, .91, .92, .07);
			const mast = wide ? left ? A(page, .39, .03, .56, .09) : A(page, .025, .028, .6, .085) : k === 1 ? A(page, .02, .37, .95, .05) : A(page, .025, .03, .93, .09);
			const title = String(song.title || "COLOR GAZETTE");
			g.textAlign = "left";
			g.textBaseline = "top";
			fitFont(g, title, mast.width * .92, Math.max(6, min * .036), 720, theme.font);
			g.fillStyle = ink(p.dark, .68);
			g.fillText(title, mast.left, mast.top);
			const cap = String(song.artist || "");
			if (cap) {
				fitFont(g, cap, mast.width * .9, Math.max(5, min * .022), 520, theme.font);
				g.fillStyle = ink(p.ink, .6);
				g.fillText(cap, mast.left, mast.top + mast.height * .5);
			}
			g.strokeStyle = ink(p.dark, .36);
			g.lineWidth = .65;
			g.beginPath();
			g.moveTo(mast.left, mast.top + mast.height);
			g.lineTo(mast.left + mast.width, mast.top + mast.height);
			g.stroke();
			if (!glyphs.length) {
				g.restore();
				return;
			}
			const hero = glyphs.find((x) => x.progress > 0 && x.progress < 1) || glyphs.filter((x) => x.progress >= 1).slice(-1)[0] || glyphs[0];
			heroPrint(f, p, paper, hero, poster, left ? "left" : "right");
			headline(f, p, paper, glyphs, main, 0);
			printNote(f, p, previous || String(song.artist || ""), c1, 0);
			printNote(f, p, next || String(song.title || ""), c2, 1);
			for (const [i, b] of [
				main,
				c1,
				c2
			].entries()) {
				g.strokeStyle = ink(i === 0 ? p.secondary : p.primary, .27);
				g.lineWidth = .7;
				g.beginPath();
				g.moveTo(b.left, b.top + b.height * .96);
				g.lineTo(b.left + b.width * (i === 0 ? .51 : .34), b.top + b.height * .96);
				g.stroke();
			}
			if (part) printNote(f, p, part, footer, 1);
			else if (!wide) printNote(f, p, next || previous, footer, 1);
			g.restore();
		});
	}
	function drawPrintLayer(name, f) {
		const { g, w, h, cfg, theme, noise, showText, glyphs, part, previous, next, song, wide, mirror } = f, p = paletteOf(f), paper = cfg.paperTone === "white" ? [
			253,
			253,
			251
		] : [
			251,
			247,
			235
		], min = Math.min(w, h);
		if (name === "shadow") {
			const grad = g.createRadialGradient(w * .5, h * .5, min * .1, w * .5, h * .5, Math.max(w, h) * .62);
			grad.addColorStop(0, "rgba(39,29,50,.70)");
			grad.addColorStop(.62, "rgba(39,29,50,.33)");
			grad.addColorStop(1, "rgba(0,0,0,0)");
			g.fillStyle = grad;
			g.fillRect(0, 0, w, h);
			return;
		}
		if (name === "backing") {
			const bg = g.createLinearGradient(0, 0, w, h);
			bg.addColorStop(0, ink(rgbMix(paper, [
				215,
				205,
				188
			], .18)));
			bg.addColorStop(.46, ink(paper));
			bg.addColorStop(1, ink(rgbMix(paper, [
				216,
				190,
				156
			], .27)));
			g.fillStyle = bg;
			g.fillRect(0, 0, w, h);
			texture(g, noise, w, h, clamp(cfg.grain, 0, 1) * .4);
			g.strokeStyle = ink(p.dark, .14);
			g.lineWidth = .7;
			g.beginPath();
			for (const y of [
				h * .12,
				h * .31,
				h * .58,
				h * .88
			]) {
				g.moveTo(w * .05, y);
				g.lineTo(w * .96, y);
			}
			for (const x of [
				w * .13,
				w * .47,
				w * .7,
				w * .93
			]) {
				g.moveTo(x, h * .05);
				g.lineTo(x, h * .95);
			}
			g.stroke();
			const step = Math.max(5, min * .023 * (cfg.quality === "low" ? 1.6 : 1));
			g.fillStyle = ink(p.primary, .89);
			g.fillRect(w * .84, h * .16, w * .19, h * .72);
			g.fillStyle = ink(p.warm, .79);
			g.beginPath();
			g.arc(w * .94, h * .71, min * .23, 0, 2 * Math.PI);
			g.fill();
			halftone(g, w * .84, h * .57, w * .22, h * .31, p.dark, step, .23);
			return;
		}
		if (name === "poster") {
			const hero = showText && (glyphs.find((x) => x.progress > 0 && x.progress < 1) || glyphs.filter((x) => x.progress >= 1).slice(-1)[0] || glyphs[0]);
			if (hero) heroPrint(f, p, paper, hero, {
				left: 0,
				top: 0,
				width: w,
				height: h
			}, mirror ? "left" : "right");
			else {
				g.fillStyle = ink(p.primary, .96);
				g.fillRect(0, 0, w, h);
				g.fillStyle = ink(p.secondary, .84);
				g.beginPath();
				g.arc(w * .63, h * .34, min * .32, 0, 2 * Math.PI);
				g.fill();
				g.fillStyle = ink(p.warm, .88);
				g.beginPath();
				g.arc(w * .87, h * .77, min * .3, 0, 2 * Math.PI);
				g.fill();
				halftone(g, 0, h * .67, w, h * .33, p.dark, Math.max(4, min * .027), .28);
			}
			return;
		}
		const grad = g.createLinearGradient(0, 0, w, h);
		grad.addColorStop(0, ink(rgbMix(paper, [
			255,
			255,
			253
		], .63)));
		grad.addColorStop(.68, ink(paper));
		grad.addColorStop(1, ink(rgbMix(paper, [
			215,
			194,
			166
		], .19)));
		g.fillStyle = grad;
		g.fillRect(0, 0, w, h);
		texture(g, noise, w, h, clamp(cfg.grain, 0, 1) * .42);
		const crease = g.createLinearGradient(w * .91, 0, w, 0);
		crease.addColorStop(0, "rgba(255,255,255,0)");
		crease.addColorStop(.48, "rgba(101,78,55,.11)");
		crease.addColorStop(.6, "rgba(255,252,241,.73)");
		crease.addColorStop(1, "rgba(155,129,96,.18)");
		g.fillStyle = crease;
		g.fillRect(w * .91, 0, w * .09, h);
		g.strokeStyle = ink(p.dark, .2);
		g.lineWidth = .8;
		g.beginPath();
		g.moveTo(w * .045, h * .025);
		g.lineTo(w * .045, h * .965);
		g.moveTo(w * .04, h * .91);
		g.lineTo(w * .91, h * .91);
		g.stroke();
		if (!showText) return;
		const page = {
			left: w * .06,
			top: h * .055,
			width: w * .85,
			height: h * .88
		};
		const title = String(song.title || "COLOR GAZETTE"), artist = String(song.artist || "");
		const mast = wide ? mirror ? A(page, .07, .01, .89, .1) : A(page, 0, .01, .9, .1) : mirror ? A(page, .02, .23, .88, .1) : A(page, .01, .01, .92, .1);
		g.textAlign = "left";
		g.textBaseline = "top";
		fitFont(g, title, mast.width * .95, Math.max(7, min * .039), 720, theme.font);
		g.fillStyle = ink(p.dark, .7);
		g.fillText(title, mast.left, mast.top);
		if (artist) {
			fitFont(g, artist, mast.width, .6 * Math.max(7, min * .04), 530, theme.font);
			g.fillStyle = ink(p.ink, .64);
			g.fillText(artist, mast.left, mast.top + mast.height * .44);
		}
		g.strokeStyle = ink(p.dark, .3);
		g.beginPath();
		g.moveTo(mast.left, mast.top + mast.height);
		g.lineTo(mast.left + mast.width, mast.top + mast.height);
		g.stroke();
		if (!glyphs.length) return;
		const main = wide ? mirror ? A(page, .08, .17, .85, .29) : A(page, .02, .16, .89, .29) : mirror ? A(page, .02, .36, .91, .24) : A(page, .01, .16, .95, .31);
		const c1 = wide ? mirror ? A(page, .08, .53, .38, .18) : A(page, .04, .51, .38, .2) : mirror ? A(page, .055, .65, .43, .19) : A(page, .02, .5, .36, .16);
		const c2 = wide ? mirror ? A(page, .5, .58, .43, .18) : A(page, .48, .54, .42, .2) : mirror ? A(page, .51, .66, .42, .18) : A(page, .025, .72, .34, .12);
		const footer = wide ? A(page, .04, .83, .88, .1) : A(page, .02, .91, .91, .08);
		headline(f, p, paper, glyphs, main, 0);
		printNote(f, p, previous || artist, c1, 0);
		printNote(f, p, next || title, c2, 1);
		printNote(f, p, part || "", footer, 1);
		for (const [i, b] of [
			main,
			c1,
			c2
		].entries()) {
			g.strokeStyle = ink(i === 0 ? p.secondary : p.primary, .24);
			g.lineWidth = .65;
			g.beginPath();
			g.moveTo(b.left, b.top + b.height * .96);
			g.lineTo(b.left + b.width * (i === 0 ? .48 : .33), b.top + b.height * .96);
			g.stroke();
		}
	}
	function activate(host) {
		let fallback;
		createOriginalStage({ registries: { visualizers: { register: (entry) => {
			fallback = entry;
		} } } }, "lizi-665-color-gazette", defaults, painter, { cover: true });
		host.registries.visualizers.register({
			...fallback,
			mount(container, ctx) {
				let clean3d = null, clean2d = null, stopped = false, usingFallback = false;
				const useFallback = (reason) => {
					if (stopped || usingFallback) return;
					usingFallback = true;
					clean3d?.();
					clean3d = null;
					clean2d = fallback.mount(container, ctx);
					const canvas = container.querySelector("canvas");
					if (canvas) {
						canvas.dataset.gazetteRenderer = "canvas2d-fallback";
						canvas.dataset.gazetteFallbackReason = String(reason || "webgl2_unavailable");
					}
				};
				try {
					clean3d = mountGazette3D(container, ctx, defaults, drawPrintLayer, useFallback);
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
