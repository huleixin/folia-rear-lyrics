// SPDX-License-Identifier: MIT
// https://github.com/Zhangyx0824/folia-mod-wave-light @ eb950c3530694533ff63acfc9d17565d2a11a858
// Isolated static factory; retain original source and license in third_party/workshop-third-batch.
export function createStage(){
var ReviewedStage = (function(exports) {

Object.defineProperties(exports, { __esModule: { value: true }, [Symbol.toStringTag]: { value: 'Module' } });
//#region src/components/visualizer/workshop/thirdBatch/readingSurface.mjs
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

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/wave-light/client.mjs
	function activate(folium) {
		const hostMinor = Number(folium?.host?.folium?.minor) || 0;
		const hostApp = String(folium?.host?.folia || "");
		try {
			folium?.log?.info?.(`动感波光就绪（Folia ${hostApp || "未知"} / 模组 API 1.${hostMinor}）`);
		} catch {}
		const label = (zh, en) => ({
			"zh-CN": zh,
			en
		});
		const SETTINGS = [
			{
				key: "waveSource",
				type: "select",
				defaultValue: "cover",
				label: label("波光配色", "Wave colour"),
				description: label("背景与波纹、歌词的颜色来源；跟随封面会提取当前封面的主色", "Where the background, ripples and lyrics take their colour; “cover” extracts the dominant colour of the artwork"),
				options: [{
					value: "cover",
					label: label("跟随封面", "Cover colour")
				}, {
					value: "theme",
					label: label("主题色", "Theme colour")
				}]
			},
			{
				key: "brightness",
				type: "number",
				defaultValue: 1,
				min: .3,
				max: 2,
				step: .05,
				label: label("波光亮度", "Wave brightness"),
				description: label("波纹与光晕的整体强度", "Overall intensity of the ripples and glow")
			},
			{
				key: "speed",
				type: "number",
				defaultValue: 1,
				min: .2,
				max: 3,
				step: .1,
				label: label("流动速度", "Flow speed"),
				description: label("波纹移动的整体快慢", "How fast the ripples move")
			},
			{
				key: "keyword",
				type: "boolean",
				defaultValue: true,
				label: label("关键字水印", "Keyword watermark"),
				description: label("歌词背后的超大水印：取当前句里最有分量的那个词（词越长、唱得越久权重越高，与内置 sonnet 排版同一套打分）", "A huge watermark behind the lyrics: the line’s heaviest word (longer words held longer win — the same scoring the built-in sonnet typography uses)")
			},
			{
				key: "textScale",
				type: "number",
				defaultValue: 1,
				min: .6,
				max: 1.8,
				step: .05,
				label: label("歌词字号", "Lyric size")
			}
		];
		folium.registries.visualizers.register({
			id: "wave-light",
			label: label("动感波光", "Wave Light"),
			order: 431,
			hostLayers: {
				background: false,
				subtitles: false
			},
			settings: SETTINGS,
			mount: (container, ctx) => mountWaveLight(folium, container, ctx)
		});
	}
	function mountWaveLight(folium, container, ctx) {
		container.style.cssText = "position:absolute;inset:0;overflow:hidden;";
		const style = document.createElement("style");
		style.textContent = [
			".wave-keyword-in { animation: wave-keyword-in 0.55s cubic-bezier(0.2, 0.8, 0.3, 1) both; }",
			"@keyframes wave-keyword-in {",
			"  from { opacity: 0; transform: translate(-50%, -50%) scale(1.06); filter: blur(18px); }",
			"  to { opacity: 1; transform: translate(-50%, -50%) scale(1); filter: blur(var(--kw-blur, 0px)); }",
			"}",
			".wave-fade-in { animation: wave-fade-in 0.5s ease-out both; }",
			"@keyframes wave-fade-in {",
			"  from { opacity: 0; filter: blur(4px); }",
			"  to { opacity: 1; filter: blur(0); }",
			"}",
			".wave-ch { display:inline-block; will-change:transform,filter,opacity;",
			"  animation: wave-ch-in 0.52s cubic-bezier(0.2, 0.8, 0.3, 1) both; }",
			".wave-ch-static { display:inline-block; }",
			"@keyframes wave-ch-in {",
			"  from { opacity: 0; filter: blur(14px); transform: translateX(var(--dx, 0em)); }",
			"  to { opacity: 1; filter: blur(0); transform: translateX(0); }",
			"}"
		].join("\n");
		container.appendChild(style);
		const bg = document.createElement("div");
		bg.style.cssText = "position:absolute;inset:0;pointer-events:none;";
		container.appendChild(bg);
		const cv = document.createElement("canvas");
		cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";
		container.appendChild(cv);
		const g = cv.getContext("2d");
		const reading = document.createElement("div");
		reading.style.cssText = "position:absolute;inset:0;overflow:hidden;";
		container.appendChild(reading);
		const keywordEl = document.createElement("div");
		keywordEl.style.cssText = [
			"position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);",
			"font-weight:800;line-height:1;pointer-events:none;user-select:none;",
			"opacity:0.92;letter-spacing:0.02em;white-space:nowrap;"
		].join("");
		reading.appendChild(keywordEl);
		const centreCol = document.createElement("div");
		centreCol.style.cssText = ["position:absolute;inset:0;display:flex;align-items:center;justify-content:center;", "box-sizing:border-box;padding:0 7%;pointer-events:none;"].join("");
		reading.appendChild(centreCol);
		const lineEl = document.createElement("div");
		lineEl.style.cssText = "max-width:100%;text-wrap:balance;line-height:1.3;font-weight:700;text-align:center;";
		centreCol.appendChild(lineEl);
		const translationEl = document.createElement("div");
		translationEl.style.cssText = [
			"position:absolute;left:50%;top:82%;transform:translate(-50%,-50%);",
			"max-width:70%;text-align:center;line-height:1.5;font-weight:400;",
			"pointer-events:none;text-shadow:0 1px 8px rgba(0,0,0,0.35);"
		].join("");
		reading.appendChild(translationEl);
		let disposed = false;
		let width = 1;
		let height = 1;
		let textWidth = 1, textHeight = 1;
		let dpr = Math.min(window.devicePixelRatio || 1, 1.75, ctx.getSurface().dprLimit);
		let lastLineIndex = null;
		let lastTextKey = "";
		let heldIdx = -1;
		let kFontPx = 0;
		let coverColor = null;
		let coverUrlForColor = null;
		const settings = () => {
			const v = ctx.getSettings() || {};
			return {
				waveSource: v.waveSource === "theme" ? "theme" : "cover",
				brightness: clampNum(v.brightness, .3, 2, 1),
				speed: clampNum(v.speed, .2, 3, 1),
				keyword: v.keyword !== false,
				textScale: clampNum(v.textScale, .6, 1.8, 1)
			};
		};
		let palette = null;
		const baseColor = () => {
			if (settings().waveSource === "cover" && coverColor) return coverColor;
			return hexOr(ctx.getTheme()?.accentColor, "#5f7cff");
		};
		const computePalette = (hex) => {
			const rgb = hexToRgb(hex);
			if (!rgb) return null;
			const [h, sat, li] = rgbToHsl(rgb.r, rgb.g, rgb.b);
			const wave = hslToRgb(h, Math.min(.9, Math.max(.45, sat * 1.15 + .06)), .58);
			const tint = hslToRgb(h, Math.min(.45, sat * .35 + .06), .92);
			return {
				h,
				sat,
				base: rgb,
				wave: {
					r: wave[0],
					g: wave[1],
					b: wave[2]
				},
				tint: {
					r: tint[0],
					g: tint[1],
					b: tint[2]
				},
				keyword: scaleRgb(rgb, .4),
				bgMid: scaleRgb(rgb, .24),
				bgEdge: scaleRgb(rgb, .07),
				bgDeep: scaleRgb(rgb, .04)
			};
		};
		const applyPalette = () => {
			palette = computePalette(baseColor()) || palette;
			if (!palette) return;
			const { wave, tint } = palette;
			bg.style.background = ctx.getSurface().transparent ? "transparent" : `radial-gradient(135% 100% at 50% 44%, ${cssRgb(palette.bgMid)} 0%, ${cssRgb(palette.bgEdge)} 58%, ${cssRgb(palette.bgDeep)} 100%)`;
			keywordEl.style.color = cssRgba(palette.keyword, .88);
			keywordEl.style.textShadow = `0 0 ${Math.max(8, height * .02)}px ${cssRgba(palette.keyword, .3)}`;
			lineEl.style.color = cssRgba(tint, .97);
			lineEl.style.textShadow = `0 1px ${Math.max(10, height * .03)}px ${cssRgba(palette.keyword, .5)}`;
			translationEl.style.color = cssRgba(tint, .68);
		};
		const resizeCanvas = () => {
			dpr = Math.min(window.devicePixelRatio || 1, 1.75, ctx.getSurface().dprLimit);
			const w = Math.max(1, Math.round(width * dpr));
			const h = Math.max(1, Math.round(height * dpr));
			if (cv.width !== w || cv.height !== h) {
				cv.width = w;
				cv.height = h;
			}
		};
		const frac = (v) => v - Math.floor(v);
		const rand = (i, salt) => frac(Math.sin((i + 1) * 127.1 + salt * 311.7) * 43758.5453);
		const drawCluster = (cx, cy, baseR, t, seed, alphaScale) => {
			cv.width;
			const h = cv.height;
			const { wave } = palette;
			const coreR = baseR * .9;
			const rg = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, coreR));
			rg.addColorStop(0, cssRgba(wave, (.15 * alphaScale).toFixed(3)));
			rg.addColorStop(.55, cssRgba(wave, (.06 * alphaScale).toFixed(3)));
			rg.addColorStop(1, "rgba(0,0,0,0)");
			g.fillStyle = rg;
			g.fillRect(cx - coreR, cy - coreR, coreR * 2, coreR * 2);
			const n = 9;
			for (let i = 1; i <= n; i++) {
				const r1 = rand(i + seed * 13, 1);
				const r2 = rand(i + seed * 13, 2);
				const swell = 1 + .15 * Math.sin(t * (.65 + .15 * r1) - i * .62 + seed * 2.1);
				const rr = baseR * (.16 + .92 * (i / n)) * swell;
				const breathe = .6 + .4 * Math.sin(t * (.45 + .1 * r2) - i * .55 + seed);
				const alpha = Math.max(.008, alphaScale * (.03 + .095 * (1 - i / n)) * breathe);
				const grad = g.createLinearGradient(0, cy - rr, 0, cy + rr);
				grad.addColorStop(0, `rgba(${wave.r},${wave.g},${wave.b},0)`);
				grad.addColorStop(.3, `rgba(${wave.r},${wave.g},${wave.b},${(alpha * .6).toFixed(3)})`);
				grad.addColorStop(.5, `rgba(${wave.r},${wave.g},${wave.b},${alpha.toFixed(3)})`);
				grad.addColorStop(.7, `rgba(${wave.r},${wave.g},${wave.b},${(alpha * .6).toFixed(3)})`);
				grad.addColorStop(1, `rgba(${wave.r},${wave.g},${wave.b},0)`);
				g.strokeStyle = grad;
				g.lineWidth = Math.max(.8, h * (.0012 + .005 * r2));
				g.shadowColor = cssRgba(wave, Math.min(.55, alpha * 1.3));
				g.shadowBlur = h * .018;
				g.beginPath();
				g.arc(cx, cy, rr, 0, Math.PI * 2);
				g.stroke();
			}
			for (let k = 0; k < 3; k++) {
				const phase = (t * (.1 + .018 * rand(seed, 7)) + k / 3 + seed * .21) % 1;
				const rr = baseR * (.1 + 1.04 * phase);
				const fade = Math.pow(1 - phase, 1.6);
				const alpha = Math.max(0, alphaScale * .17 * fade);
				if (alpha > .004) {
					const grad = g.createLinearGradient(0, cy - rr, 0, cy + rr);
					grad.addColorStop(0, `rgba(${wave.r},${wave.g},${wave.b},0)`);
					grad.addColorStop(.3, `rgba(${wave.r},${wave.g},${wave.b},${(alpha * .6).toFixed(3)})`);
					grad.addColorStop(.5, `rgba(${wave.r},${wave.g},${wave.b},${alpha.toFixed(3)})`);
					grad.addColorStop(.7, `rgba(${wave.r},${wave.g},${wave.b},${(alpha * .6).toFixed(3)})`);
					grad.addColorStop(1, `rgba(${wave.r},${wave.g},${wave.b},0)`);
					g.strokeStyle = grad;
					g.lineWidth = Math.max(.8, h * (.0018 + .0035 * (1 - phase)));
					g.shadowColor = cssRgba(wave, Math.min(.6, alpha * 1.5));
					g.shadowBlur = h * .022;
					g.beginPath();
					g.arc(cx, cy, rr, 0, Math.PI * 2);
					g.stroke();
				}
			}
			for (let k = 0; k < 3; k++) {
				const r1 = rand(k + seed * 31, 4);
				const r2 = rand(k + seed * 31, 6);
				const rr = baseR * (.28 + .72 * r1) * (1 + .02 * Math.sin(t * .2 + k));
				const a0 = t * (.05 + .07 * r1) * (k % 2 ? -1 : 1) + k * 2.4 + seed * 1.7;
				const span = .9 + 1.5 * r2;
				const alpha = Math.max(.01, alphaScale * (.09 + .08 * rand(k + seed * 31, 5)) * (.7 + .3 * Math.sin(t * .3 + k * 2.2)));
				const grad = g.createLinearGradient(0, cy - rr, 0, cy + rr);
				grad.addColorStop(0, `rgba(${wave.r},${wave.g},${wave.b},0)`);
				grad.addColorStop(.5, `rgba(${wave.r},${wave.g},${wave.b},${alpha.toFixed(3)})`);
				grad.addColorStop(1, `rgba(${wave.r},${wave.g},${wave.b},0)`);
				g.strokeStyle = grad;
				g.lineWidth = Math.max(1, h * (.0018 + .0035 * r1));
				g.shadowColor = cssRgba(wave, Math.min(.6, alpha * 1.5));
				g.shadowBlur = h * .02;
				g.beginPath();
				g.arc(cx, cy, rr, a0, a0 + span);
				g.stroke();
			}
		};
		const draw = (now) => {
			const w = cv.width;
			const h = cv.height;
			if (!w || !h || !palette) return;
			const s = settings();
			const t = now / 1e3 * s.speed;
			const { wave } = palette;
			g.clearRect(0, 0, w, h);
			g.globalCompositeOperation = "lighter";
			const baseR = Math.min(w, h) * .62;
			const cy = h * (.45 + .02 * Math.sin(t * .09));
			const cxL = w * .015 + w * .012 * Math.sin(t * .06 + 1.2);
			const cxR = w * .985 + w * .012 * Math.sin(t * .055 + 3.9);
			drawCluster(cxL, cy, baseR, t, 1, 1);
			drawCluster(cxR, cy * .98, baseR * 1.04, t * 1.06, 2, .92);
			const px = w * (.5 + .18 * Math.sin(t * .08 + .7));
			const py = h * (.42 + .08 * Math.cos(t * .06 + 2.1));
			const pr = h * .4;
			const pga = g.createRadialGradient(px, py, 0, px, py, pr);
			pga.addColorStop(0, cssRgba(wave, (.05 * s.brightness).toFixed(3)));
			pga.addColorStop(1, "rgba(0,0,0,0)");
			g.fillStyle = pga;
			g.fillRect(px - pr, py - pr, pr * 2, pr * 2);
			g.shadowBlur = 0;
			g.globalCompositeOperation = "source-over";
		};
		let stopHostFrame = null;
		const startAnimation = () => {
			if (disposed || stopHostFrame) return;
			const paint = () => {
				alignTextLayers();
				draw(ctx.lyricTime.get() * 1e3);
			};
			paint();
			stopHostFrame = ctx.onFrame(paint);
		};
		const stopAnimation = () => {
			stopHostFrame?.();
			stopHostFrame = null;
		};
		const alignTextLayers = () => {
			keywordEl.style.left = "50%";
			keywordEl.style.top = "50%";
			centreCol.style.transform = "";
			const baseTop = Math.min(textHeight * .9, Math.round(textHeight * .75 + kFontPx / 4));
			translationEl.style.left = "50%";
			translationEl.style.top = `${baseTop}px`;
			const cr = reading.getBoundingClientRect();
			if (!cr.width || !cr.height) return;
			const scale = cr.width / Math.max(1, reading.offsetWidth || cr.width) || 1;
			const cx = cr.left + cr.width / 2;
			const layerCenter = (el) => {
				const r = el.getBoundingClientRect();
				return {
					x: r.left + r.width / 2,
					y: r.top + r.height / 2,
					empty: !r.width && !r.height
				};
			};
			const px = (v) => `${Math.round(v)}px`;
			const kw = layerCenter(keywordEl);
			if (!kw.empty) {
				keywordEl.style.left = `calc(50% + ${px((cx - kw.x) / scale)})`;
				keywordEl.style.top = `calc(50% + ${px((cr.top + cr.height / 2 - kw.y) / scale)})`;
			}
			const line = layerCenter(lineEl);
			if (!line.empty) {
				const dx = Math.round((cx - line.x) / scale);
				const dy = Math.round((cr.top + cr.height / 2 - line.y) / scale);
				centreCol.style.transform = dx || dy ? `translate(${px(dx)}, ${px(dy)})` : "";
			}
			const tr = layerCenter(translationEl);
			if (!tr.empty) {
				translationEl.style.left = `calc(50% + ${px((cx - tr.x) / scale)})`;
				translationEl.style.top = `calc(${baseTop}px + ${px((cr.top + baseTop - tr.y) / scale)})`;
			}
		};
		const applyTypography = () => {
			const theme = ctx.getTheme();
			const s = settings();
			const display = ctx.getDisplay();
			const stack = safeFontStack(folium, theme);
			const weight = safeWeight(folium, theme, 700);
			const base = Math.round(Math.min(Math.max(textHeight * .085, 18), 110) * s.textScale * display.lyricsFontScale);
			container.style.fontFamily = stack;
			lineEl.style.fontSize = `${base}px`;
			lineEl.style.fontWeight = String(weight);
			translationEl.style.fontSize = `${Math.round(base * .4)}px`;
		};
		const strHash = (s) => {
			let h = 2166136261;
			for (const c of s) {
				h ^= c.codePointAt(0);
				h = Math.imul(h, 16777619);
			}
			return h >>> 0;
		};
		const rand01 = (n) => frac(Math.sin(n * 12.9898) * 43758.5453);
		/**
		* The watermark is the line's *hero word*, chosen the way the host's own
		* lyric typography engine (`sonnet`, the mode the official K3Panel mod
		* exposes sliders for) chooses which word of a line to draw huge:
		*
		*   1. split the line into WORDS, not characters — `Intl.Segmenter` with
		*      word granularity, which is the same fallback the host itself uses
		*      (it prefers an LLM segmentation, unavailable to a mod);
		*   2. score every content word
		*          score = min(chars, 8) × 14 + min(2.5 s, sungFor) × 18
		*      so a long word held for a while beats a short one that flashes past:
		*      in 「再度重相逢」 that is 「相逢」/「再度」, never the lone 「重」 that
		*      merely happens to sit in the middle;
		*   3. the heaviest word carries the line. Equal weights are broken by a
		*      hash of the line, so consecutive lines do not all land on the same
		*      position but a line never re-picks while it is on screen.
		*
		* The host also refuses to promote a hero in lines with fewer than four
		* content words, and requires two characters minimum; a one-character
		* winner borrows its neighbour so the run stays contiguous.
		*
		* Credit lines ("作词：… 作曲：…") are special-cased: the watermark shows
		* the value after the last colon (usually a name), not the label.
		*/
		const CREDIT_RE = /(作词|作詞|作曲|编曲|編曲|填词|填詞|谱曲|譜曲|监制|監製|和声|和聲|混音|混響|母带|母帶|录音|錄音|制作|製作|出品|发行|發行|改编|改編|翻唱|原唱|演唱|主唱|词|曲|op|sp|吉他|钢琴|鋼琴|贝斯|貝斯|鼓|提琴|lyrics?|compos\w*|arrang\w*|written\s+by|produced\s+by|mix\w*|master\w*|record\w*|vocal\w*|perform\w*|remix\w*|guitar|bass|piano|drum\w*|violin)/i;
		const HERO = {
			charPoints: 14,
			charCap: 8,
			timePoints: 18,
			timeCap: 2.5,
			minChars: 2,
			tie: .94
		};
		let wordSegmenter;
		const wordLikeRe = /[\p{L}\p{N}]/u;
		const segmentWords = (text) => {
			if (!text) return [];
			if (wordSegmenter === void 0) try {
				wordSegmenter = typeof Intl !== "undefined" && typeof Intl.Segmenter === "function" ? new Intl.Segmenter(void 0, { granularity: "word" }) : null;
			} catch {
				wordSegmenter = null;
			}
			if (wordSegmenter) try {
				return Array.from(wordSegmenter.segment(text), (part, i) => ({
					text: part.segment,
					k: i,
					wordLike: part.isWordLike !== void 0 ? part.isWordLike : wordLikeRe.test(part.segment)
				}));
			} catch {
				wordSegmenter = null;
			}
			const out = [];
			const re = /([\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff])|([\p{L}\p{N}'’&.-]+)|([\s\p{P}\p{S}]+)/gu;
			let m = re.exec(text);
			while (m) {
				out.push({
					text: m[0],
					k: out.length,
					wordLike: m[3] === void 0
				});
				m = re.exec(text);
			}
			return out;
		};
		const wordChars = (text) => Array.from(text).filter((ch) => ch.trim() !== "").length;
		const scoreWords = (words, lineSeconds) => {
			const content = words.filter((w) => w.wordLike && wordChars(w.text) > 0);
			const total = content.reduce((sum, w) => sum + wordChars(w.text), 0) || 1;
			const span = Math.max(.4, Math.min(16, Number(lineSeconds) || total * .32));
			content.forEach((w) => {
				w.chars = wordChars(w.text);
				const sung = Math.min(HERO.timeCap, span * w.chars / total);
				w.score = Math.min(w.chars, HERO.charCap) * HERO.charPoints + sung * HERO.timePoints;
			});
			return content;
		};
		const pickHero = (words, lineSeconds) => {
			const content = scoreWords(words, lineSeconds);
			if (!content.length) return null;
			let best = content[0];
			content.forEach((w) => {
				if (w.score > best.score) best = w;
			});
			const near = content.filter((w) => w.score >= best.score * HERO.tie);
			if (near.length < 2) return best;
			const seed = strHash(words.map((w) => w.text).join("|"));
			return near[Math.floor(rand01(seed + 7) * near.length) % near.length] || best;
		};
		const growHero = (hero, words) => {
			let lo = hero.k;
			let hi = hero.k;
			let text = hero.text;
			while (wordChars(text) < HERO.minChars) {
				const prev = lo > 0 && words[lo - 1].wordLike ? words[lo - 1] : null;
				const next = hi < words.length - 1 && words[hi + 1].wordLike ? words[hi + 1] : null;
				if (!prev && !next) break;
				if (prev && (!next || (prev.score || 0) >= (next.score || 0))) {
					lo -= 1;
					text = prev.text + text;
				} else {
					hi += 1;
					text += next.text;
				}
			}
			return text;
		};
		const cleanKeyword = (text) => text.replace(/[\s\p{P}\p{S}]+/gu, "").slice(0, 12);
		const trimMarks = (text) => text.replace(/^[\s\p{P}\p{S}]+|[\s\p{P}\p{S}]+$/gu, "");
		const lineSeconds = (line) => {
			const start = Number(line?.startTime);
			const end = Number(line?.endTime);
			if (Number.isFinite(start) && Number.isFinite(end) && end > start) return end - start;
			if (Number.isFinite(end) && end > 0) return end;
			return 0;
		};
		const keywordOf = (text, span) => {
			const t = text.trim();
			if (!t) return "";
			if (CREDIT_RE.test(t) && /[:：]/.test(t)) {
				const raw = t.split(/[:：]/).pop().trim();
				const exact = trimMarks(raw);
				if (exact) {
					if (Array.from(exact).length <= 8) return exact;
					const words = segmentWords(raw);
					const hero = pickHero(words, span);
					return hero ? cleanKeyword(growHero(hero, words)) : exact.slice(0, 8);
				}
			}
			if (!cleanKeyword(t)) return "";
			const words = segmentWords(t);
			const hero = pickHero(words, span);
			return hero ? cleanKeyword(growHero(hero, words)) : cleanKeyword(t).slice(0, 4);
		};
		/**
		* Build the active line out of per-token spans so the entrance can be
		* choreographed: the centre token surfaces in place first, tokens further
		* out slide in from their own side (left half from the left, right half
		* from the right) and everything sharpens from blur. A token is one CJK
		* character, or a whole latin word (so words never split mid-way).
		*/
		const buildLine = (text) => {
			lineEl.textContent = "";
			const tokens = [];
			let run = "";
			const flush = () => {
				if (run) {
					tokens.push(run);
					run = "";
				}
			};
			for (const ch of text) if (/[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff]/.test(ch)) {
				flush();
				tokens.push(ch);
			} else if (/[\p{L}\p{N}'’&.-]/u.test(ch)) run += ch;
			else {
				flush();
				tokens.push(ch);
			}
			flush();
			const mid = (tokens.length - 1) / 2;
			tokens.forEach((tok, i) => {
				const sp = document.createElement("span");
				sp.textContent = tok;
				if (/^\s+$/.test(tok)) {
					sp.style.whiteSpace = "pre";
					lineEl.appendChild(sp);
					return;
				}
				const dist = Math.abs(i - mid);
				const dir = Math.sign(i - mid);
				sp.className = ctx.staticMode ? "wave-ch-static" : "wave-ch";
				sp.style.setProperty("--dx", `${(dir * Math.min(dist, 4) * .7).toFixed(2)}em`);
				sp.style.animationDelay = `${Math.round(100 + dist * 80)}ms`;
				lineEl.appendChild(sp);
			});
		};
		const renderText = (animate) => {
			const display = ctx.getDisplay();
			const s = settings();
			const showText = display.showText !== false;
			centreCol.style.display = showText ? "flex" : "none";
			keywordEl.style.display = showText && s.keyword ? "" : "none";
			if (!showText) {
				lastLineIndex = ctx.getLineIndex();
				return;
			}
			const song = ctx.song;
			const songTitle = String(song?.title ?? song?.name ?? "").trim();
			const index = ctx.staticMode && ctx.staticLineIndex !== null ? ctx.staticLineIndex : ctx.getLineIndex();
			let effIdx = -1;
			let effLine = null;
			let text = "";
			const searchFrom = index >= 0 ? index : heldIdx;
			for (let j = searchFrom; j >= 0; j--) {
				const t = ctx.lines[j]?.fullText?.trim();
				if (t) {
					effIdx = j;
					effLine = ctx.lines[j];
					text = t;
					break;
				}
			}
			if (effIdx >= 0) heldIdx = effIdx;
			let translation = effLine?.translation?.trim() || "";
			if (!text) {
				text = songTitle || "♪";
				translation = "";
			}
			const keyword = s.keyword ? keywordOf(text, lineSeconds(effLine)) : "";
			const key = `${effIdx}|${text}|${translation}|${keyword}`;
			const changed = key !== lastTextKey;
			lastTextKey = key;
			if (changed) buildLine(text);
			keywordEl.textContent = keyword;
			keywordEl.style.display = keyword && showText && s.keyword ? "" : "none";
			const kLen = keyword.length || 3;
			kFontPx = Math.max(28, Math.min(textHeight * .42, textWidth * .8 / kLen) * (.55 + .45 * s.textScale)) * .8;
			if (keyword) {
				keywordEl.style.fontSize = `${kFontPx}px`;
				const kwBlur = Math.max(2, Math.round(kFontPx * .025));
				keywordEl.style.setProperty("--kw-blur", `${kwBlur}px`);
				keywordEl.style.filter = `blur(${kwBlur}px)`;
			}
			alignTextLayers();
			translationEl.textContent = translation;
			translationEl.style.display = translation && showText ? "" : "none";
			if (changed && !ctx.staticMode) {
				keywordEl.classList.remove("wave-keyword-in");
				keywordEl.offsetWidth;
				keywordEl.classList.add("wave-keyword-in");
				translationEl.classList.remove("wave-fade-in");
				translationEl.offsetWidth;
				translationEl.classList.add("wave-fade-in");
			}
			lastLineIndex = index;
		};
		const applyCover = () => {
			if (disposed) return;
			const s = settings();
			const cover = ctx.getCoverUrl();
			if (s.waveSource === "cover" && cover) {
				if (coverUrlForColor !== cover) {
					coverUrlForColor = cover;
					coverColor = null;
					dominantColor(cover).then((color) => {
						if (disposed || coverUrlForColor !== cover) return;
						coverColor = color;
						applyPalette();
					});
				}
			} else {
				coverUrlForColor = null;
				coverColor = null;
			}
			applyPalette();
		};
		const refreshAll = (animate) => {
			resizeCanvas();
			applyCover();
			applyTypography();
			renderText(animate);
		};
		resizeCanvas();
		applyCover();
		applyTypography();
		renderText(false);
		startAnimation();
		const offResize = ctx.onResize((size) => {
			width = Math.max(1, size.width);
			height = Math.max(1, size.height);
			const bounds = readingBounds(ctx, width, height);
			textWidth = bounds.width;
			textHeight = bounds.height;
			placeReadingLayer(reading, bounds);
			refreshAll(false);
			if (ctx.staticMode) draw(12e3);
		});
		const offChange = ctx.onChange(() => {
			refreshAll(false);
		});
		const offTime = ctx.onLyricTime(() => {
			if ((ctx.staticMode && ctx.staticLineIndex !== null ? ctx.staticLineIndex : ctx.getLineIndex()) === lastLineIndex) return;
			renderText(true);
		});
		return () => {
			disposed = true;
			stopAnimation();
			offResize();
			offChange();
			offTime();
		};
	}
	const clampNum = (value, min, max, fallback) => {
		const n = Number(value);
		if (!Number.isFinite(n)) return fallback;
		return Math.min(max, Math.max(min, n));
	};
	const hexOr = (value, fallback) => typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
	const hexToRgb = (hex) => {
		if (typeof hex !== "string") return null;
		const m = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
		if (!m) return null;
		const value = parseInt(m[1], 16);
		return {
			r: value >> 16 & 255,
			g: value >> 8 & 255,
			b: value & 255
		};
	};
	const rgbToHsl = (r, g, b) => {
		const rn = r / 255;
		const gn = g / 255;
		const bn = b / 255;
		const max = Math.max(rn, gn, bn);
		const min = Math.min(rn, gn, bn);
		const l = (max + min) / 2;
		if (max === min) return [
			0,
			0,
			l
		];
		const d = max - min;
		const s = l > .5 ? d / (2 - max - min) : d / (max + min);
		let h;
		if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) / 6;
		else if (max === gn) h = ((bn - rn) / d + 2) / 6;
		else h = ((rn - gn) / d + 4) / 6;
		return [
			h,
			s,
			l
		];
	};
	const hueToRgb = (p, q, t) => {
		let tn = t;
		if (tn < 0) tn += 1;
		if (tn > 1) tn -= 1;
		if (tn < 1 / 6) return p + (q - p) * 6 * tn;
		if (tn < 1 / 2) return q;
		if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
		return p;
	};
	const hslToRgb = (h, s, l) => {
		if (s === 0) {
			const v = Math.round(l * 255);
			return [
				v,
				v,
				v
			];
		}
		const q = l < .5 ? l * (1 + s) : l + s - l * s;
		const p = 2 * l - q;
		return [
			hueToRgb(p, q, h + 1 / 3),
			hueToRgb(p, q, h),
			hueToRgb(p, q, h - 1 / 3)
		].map((v) => Math.round(v * 255));
	};
	const scaleRgb = (rgb, k) => ({
		r: Math.round(rgb.r * k),
		g: Math.round(rgb.g * k),
		b: Math.round(rgb.b * k)
	});
	const cssRgb = (rgb) => `rgb(${rgb.r},${rgb.g},${rgb.b})`;
	const cssRgba = (rgb, a) => `rgba(${rgb.r},${rgb.g},${rgb.b},${a})`;
	const COLOR_CACHE = /* @__PURE__ */ new Map();
	/**
	* Dominant colour of an image, as a `#rrggbb` string (or null).
	* A 24×24 downscale is sampled, each pixel weighted by saturation and by how
	* close its lightness is to mid-grey (a big white border or a black sleeve
	* should not wash the result out), then the average is pushed back into a
	* usable saturation/lightness.
	*
	* Reading the canvas can throw on a tainted canvas (a cross-origin cover
	* without CORS headers); that is expected and simply means "no colour".
	*/
	const dominantColor = (url) => new Promise((resolve) => {
		if (COLOR_CACHE.has(url)) {
			resolve(COLOR_CACHE.get(url));
			return;
		}
		let settled = false;
		const finish = (color) => {
			if (settled) return;
			settled = true;
			if (color) COLOR_CACHE.set(url, color);
			resolve(color);
		};
		const img = document.createElement("img");
		img.crossOrigin = "anonymous";
		img.onload = () => {
			try {
				const size = 24;
				const canvas = document.createElement("canvas");
				canvas.width = size;
				canvas.height = size;
				const g2 = canvas.getContext("2d", { willReadFrequently: true });
				g2.drawImage(img, 0, 0, size, size);
				const { data } = g2.getImageData(0, 0, size, size);
				let sum = 0;
				let r = 0;
				let gr = 0;
				let b = 0;
				for (let i = 0; i < data.length; i += 4) {
					if (data[i + 3] < 160) continue;
					const [, s, l] = rgbToHsl(data[i], data[i + 1], data[i + 2]);
					const weight = (.08 + s * s) * Math.max(0, 1 - Math.abs(l - .5) * 1.3);
					if (weight <= 0) continue;
					r += data[i] * weight;
					gr += data[i + 1] * weight;
					b += data[i + 2] * weight;
					sum += weight;
				}
				if (sum <= 0) {
					finish(null);
					return;
				}
				const [h, s, l] = rgbToHsl(r / sum, gr / sum, b / sum);
				const [rr, gg, bb] = hslToRgb(h, Math.min(.85, Math.max(.42, s * 1.2 + .08)), Math.min(.62, Math.max(.46, l)));
				finish(`#${[
					rr,
					gg,
					bb
				].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0")).join("")}`);
			} catch {
				finish(null);
			}
		};
		img.onerror = () => finish(null);
		setTimeout(() => finish(null), 4e3);
		img.src = url;
	});
	const safeFontStack = (folium, theme) => {
		try {
			const stack = folium.theme?.resolveFontStack?.(theme);
			if (typeof stack === "string" && stack) return stack;
		} catch {}
		return theme?.fontFamily || "system-ui, -apple-system, \"PingFang SC\", sans-serif";
	};
	const safeWeight = (folium, theme, fallback) => {
		try {
			const weight = folium.theme?.resolveFontWeight?.(theme, fallback);
			if (Number.isFinite(weight)) return weight;
		} catch {}
		return fallback;
	};

//#endregion
exports.default = activate;
return exports;
})({});
return ReviewedStage.default;
}
