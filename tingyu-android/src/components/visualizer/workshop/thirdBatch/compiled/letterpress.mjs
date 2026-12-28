// SPDX-License-Identifier: AGPL-3.0
// Upstream adaptation: https://github.com/furry-maimai-fork/letterpress @ 5c82c5807a2f474a582b54b6d3c3c6a8bb43dfee
// Isolated static factory; retain corresponding source and license in third_party/workshop-third-batch.
export function createStage(){
var ReviewedStage = (function(exports) {

Object.defineProperties(exports, { __esModule: { value: true }, [Symbol.toStringTag]: { value: 'Module' } });
// src/components/visualizer/workshop/thirdBatch/upstream/letterpress/letterpress-bundle.mjs
/**
	* VisualizerBase.js
	* 歌词视觉渲染器基类 (Visualizer Base Class)
	* 提供标准化生命周期接口与通用工具函数
	*/
	var VisualizerBase = class {
		/**
		* @param {HTMLElement} container 挂载容器
		* @param {Object} [options] 配置项
		*/
		constructor(container, options = {}) {
			this.container = container || null;
			this.options = options;
			this.viewContainer = null;
			this.lines = [];
			this.activeLineIndex = -1;
			this.aiData = {};
			this.settings = {};
			this.themeColor = "#E8BE6A";
			this.isRunning = false;
			this.rafId = null;
		}
		/**
		* 初始化 DOM 结构
		* @param {HTMLElement} [container]
		*/
		init(container) {
			if (container) this.container = container;
			if (!this.container) return this;
			let view = this.container.querySelector(`.visualizer-stage-${this.getModeId()}`);
			if (!view) {
				view = document.createElement("div");
				view.className = `visualizer-stage visualizer-stage-${this.getModeId()}`;
				this.container.appendChild(view);
			}
			this.viewContainer = view;
			this.viewContainer.innerHTML = "";
			this.viewContainer.style.display = "block";
			this.onInit();
			this.handleResize();
			return this;
		}
		/**
		* 模式唯一标识 (子类必须实现)
		* @returns {string}
		*/
		getModeId() {
			return "base";
		}
		/**
		* 子类自定义初始化生命周期
		*/
		onInit() {}
		/**
		* 装载歌词与情绪数据
		* @param {Array} lines 标准歌词行数组
		* @param {Object} [aiData] AI 情绪分析数据
		*/
		setLyrics(lines = [], aiData = {}) {
			this.lines = Array.isArray(lines) ? lines : [];
			this.aiData = aiData || {};
			this.activeLineIndex = -1;
			this.themeColor = aiData.accent_color || this.settings.themeColor || "#E8BE6A";
			this.isRtlLyrics = this.lines.some((l) => /[\u0590-\u05ff\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff\ufb1d-\ufbff\ufb50-\ufdff\ufe70-\ufeff]/.test(String(l.original || l.text || "")));
			if (this.viewContainer) this.viewContainer.classList.toggle("vis-rtl", this.isRtlLyrics);
			this.onLyricsLoaded();
		}
		/**
		* 子类歌词装载完成回调
		*/
		onLyricsLoaded() {}
		/**
		* 逐帧时钟推进
		* @param {number} currentTimeSec 当前播放秒数
		*/
		update(currentTimeSec = 0) {
			if (!this.lines || this.lines.length === 0) return;
			const timeMs = currentTimeSec * 1e3;
			let activeIdx = -1;
			for (let i = 0; i < this.lines.length; i++) {
				const line = this.lines[i];
				const start = line.start !== void 0 ? line.start : line.time || 0;
				const end = line.end !== void 0 ? line.end : start + (line.duration || 5e3);
				if (timeMs >= start && timeMs < end) {
					activeIdx = i;
					break;
				}
				if (timeMs >= start) activeIdx = i;
			}
			if (activeIdx === -1 && this.lines.length > 0 && timeMs >= (this.lines[0].start || 0)) activeIdx = 0;
			if (activeIdx !== this.activeLineIndex && activeIdx >= 0) {
				this.activeLineIndex = activeIdx;
				this.onLineChange(activeIdx, this.lines[activeIdx]);
			}
			this.onUpdate(timeMs, currentTimeSec, activeIdx);
		}
		/**
		* 歌词行切换回调
		* @param {number} lineIndex
		* @param {Object} lineData
		*/
		onLineChange(lineIndex, lineData) {}
		/**
		* 逐帧更新回调 (子类实现)
		* @param {number} timeMs
		* @param {number} timeSec
		* @param {number} activeIndex
		*/
		onUpdate(timeMs, timeSec, activeIndex) {}
		/**
		* 启动动画循环
		*/
		start() {
			this.isRunning = true;
		}
		/**
		* 暂停动画循环
		*/
		stop() {
			this.isRunning = false;
			if (this.rafId) {
				cancelAnimationFrame(this.rafId);
				this.rafId = null;
			}
		}
		/**
		* 应用外观参数
		* @param {Object} settings
		*/
		applySettings(settings = {}) {
			this.settings = Object.assign({}, this.settings, settings);
			if (this.viewContainer) {
				if (settings.themeColor) {
					this.themeColor = settings.themeColor;
					this.viewContainer.style.setProperty("--vis-theme-color", settings.themeColor);
				}
				if (settings.highlightColor) this.viewContainer.style.setProperty("--vis-highlight-color", settings.highlightColor);
				if (settings.fontSize) this.viewContainer.style.setProperty("--vis-font-size", `${settings.fontSize}px`);
				if (settings.fontFamily !== void 0) {
					const fk = settings.fontFamily;
					if (!fk || fk === "default" || fk === "inherit") this.viewContainer.style.removeProperty("--vis-font-family");
					else {
						const resolved = typeof window !== "undefined" && typeof window.resolveFontFamily === "function" ? window.resolveFontFamily(fk) : fk;
						this.viewContainer.style.setProperty("--vis-font-family", resolved);
					}
				}
				if (settings.emotionGlow !== void 0) this.viewContainer.style.setProperty("--emotion-glow", `${parseFloat(settings.emotionGlow) || 10}px`);
			}
			this.onApplySettings(settings);
		}
		/**
		* 子类自定义参数应用
		*/
		onApplySettings(settings) {}
		/**
		* 视口尺寸变化响应
		*/
		handleResize() {
			if (!this.viewContainer) return;
			const rect = this.viewContainer.getBoundingClientRect();
			this.width = rect.width || window.innerWidth || 800;
			this.height = rect.height || window.innerHeight || 600;
			this.onResize(this.width, this.height);
		}
		onResize(width, height) {}
		/**
		* 销毁与资源释放（含强制回收所有子 Canvas 与 WebGL 上下文，避免 ANGLE D3D11 GPU 进程残留数百 MB 显存/内存）
		*/
		destroy() {
			this.stop();
			if (this.viewContainer) {
				try {
					const canvases = typeof this.viewContainer.querySelectorAll === "function" ? this.viewContainer.querySelectorAll("canvas") : [];
					for (let i = 0; i < canvases.length; i++) {
						const c = canvases[i];
						if (!c) continue;
						try {
							const gl = c.getContext && (c.getContext("webgl2") || c.getContext("webgl"));
							if (gl && typeof gl.getExtension === "function") {
								const ext = gl.getExtension("WEBGL_lose_context");
								if (ext && typeof ext.loseContext === "function") ext.loseContext();
							}
						} catch (_e) {}
						c.width = 0;
						c.height = 0;
					}
				} catch (_e) {}
				if (this.viewContainer.parentNode) this.viewContainer.parentNode.removeChild(this.viewContainer);
			}
			this.viewContainer = null;
			this.lines = [];
		}
	};
	/**
	* lyricSceneGrouper.js — 歌词「分句/分组器」（对齐 参考实现 sonnetProgram 的段落/镜头划分）
	*
	* 哪几句可以"在一起"，由 4 条规则决定：
	* 1. 时间间隙：行间间隙 ≥ 自适应阈值（中位数×2.5，钳制 1.25~3.5s）→ 新段落
	* 2. 段落标记：歌词自带的段落标记（(Chorus)/(副歌)/(主歌)/(间奏)... 或 flag 字段）变化 → 新段落
	* 3. 超大段落：> 6 行 或 总时长 > 18s → 在行间间隙最大处拆开
	* 4. 段内镜组：≤ maxLines 行 且 组内跨度 ≤ maxSpanSec → 同一镜/场景（上游参考项目 ≤4 行 ≤6s）
	* 段落类型 classify：chorus / break / outro / breath / lift / verse，供上层排版微调节奏。
	*/
	/** @type {(v:number, lo:number, hi:number) => number} */
	const clampVal = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
	/** 行开始时间（ms）：兼容 start / time 字段 */
	/** @param {any} line @returns {number} */
	const lineStartOf = (line) => {
		if (!line) return 0;
		if (line.start !== void 0) return Number(line.start) || 0;
		if (line.time !== void 0) return Number(line.time) || 0;
		return 0;
	};
	/** 行结束时间（ms）：end 优先，否则 start + duration，兜底 3s */
	/** @param {any} line @returns {number} */
	const lineEndOf = (line) => {
		if (!line) return 3e3;
		if (line.end !== void 0) return Math.max(Number(line.end) || 0, lineStartOf(line));
		const s = lineStartOf(line);
		const dur = line.duration !== void 0 ? Number(line.duration) : 3e3;
		return s + Math.max(dur, 200);
	};
	/** 视觉尾端：不越过下一行开始（上游参考项目 renderEndTime），重叠行至少等于自身结束 */
	/**
	* @param {any} line
	* @param {number} index
	* @param {any[]} lines
	* @returns {number}
	*/
	const renderEndOf = (line, index, lines) => {
		const e = lineEndOf(line);
		const next = lines[index + 1];
		if (!next) return e;
		const ns = lineStartOf(next);
		return ns > e ? e : Math.max(e, ns);
	};
	/** 提取行内段落标记：[(Chorus)] / (副歌) / (间奏) 等，或歌词对象自带 flag */
	/** @param {any} line @returns {string} */
	const tagOf = (line) => {
		if (!line) return "";
		if (line.flag && String(line.flag).trim()) return String(line.flag).trim().toLowerCase();
		if (line.songPart && String(line.songPart).trim()) return String(line.songPart).trim().toLowerCase();
		const m = String(line.original || line.text || "").match(/[\(（\[]\s*([^\)）\]]+)\s*[\)）\]]/);
		if (m) {
			const t = m[1].trim().toLowerCase();
			return /chorus|副歌|hook|间奏|bridge|break|主歌|verse|前奏|intro|尾声|outro|尾奏/i.test(t) ? t : "";
		}
		return "";
	};
	/** @param {number[]} values @returns {number} */
	const median = (values) => {
		if (values.length === 0) return 0;
		const sorted = [...values].sort((a, b) => a - b);
		const mid = Math.floor(sorted.length / 2);
		const hi = sorted[mid];
		return sorted.length % 2 === 0 ? (sorted[mid - 1] + hi) / 2 : hi;
	};
	/** 行间间隙（s），重叠行按 0 */
	/**
	* @param {any} prev
	* @param {any} next
	* @returns {number}
	*/
	const gapSecondsOf = (prev, next) => Math.max(0, (lineStartOf(next) - lineEndOf(prev)) / 1e3);
	/** 自适应段落间隙阈值（s）：median(正间隙)×2.5，钳制 1.25~3.5 */
	/** @param {any[]} lines @returns {number} */
	function resolveGapThreshold(lines) {
		const gaps = [];
		for (let i = 1; i < lines.length; i++) {
			const g = gapSecondsOf(lines[i - 1], lines[i]);
			if (g > 0) gaps.push(g);
		}
		return clampVal(median(gaps) * 2.5, 1.25, 3.5);
	}
	/** 段落类型（上游参考项目 classifyParagraph）：chorus/break/outro/breath/lift/verse */
	/**
	* @param {any[]} lines
	* @param {number} index
	* @param {number} total
	* @returns {string}
	*/
	function classifyScene(lines, index, total) {
		const tags = lines.map(tagOf).join(" ");
		if (/chorus|副歌|hook|chorus/i.test(tags)) return "chorus";
		if (/bridge|break|间奏|ブリッジ|衔接/i.test(tags)) return "break";
		if (index === total - 1) return "outro";
		const start = lineStartOf(lines[0]);
		const duration = (lineEndOf(lines[lines.length - 1]) - start) / 1e3;
		const joined = lines.map((l) => String(l.original || l.text || "")).join("");
		const punctCount = (joined.match(/[!?！？…]/g) || []).length;
		const unitCount = (joined.match(/[\u2e80-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length + (joined.match(/[A-Za-z0-9\u00c0-\u024f\u0370-\u03ff\u0400-\u04ff]+/g) || []).length;
		if (duration <= 3.5 || unitCount <= 6) return "breath";
		if (punctCount >= 2 || unitCount / Math.max(duration, 1) > 2.5) return "lift";
		return "verse";
	}
	/** 超大段落拆分：>8 行 或 总跨度 >18s → 在行间最大间隙处切
	*  ★ 原 >6 行即拆：PV 用户反馈句子被切太碎、上游参考项目 长句更连贯，放宽到 8 行 */
	/** @param {any[]} lines @returns {any[]} */
	function splitOversizedDraft(lines) {
		const output = [];
		let remaining = lines;
		let guard = 0;
		while (remaining.length > 8 || remaining.length > 1 && lineEndOf(remaining[remaining.length - 1]) - lineStartOf(remaining[0]) > 18e3) {
			if (guard++ > 1e3) break;
			const candidates = [];
			for (let i = 2; i < remaining.length - 1; i++) candidates.push({
				index: i,
				gap: gapSecondsOf(remaining[i - 1], remaining[i])
			});
			candidates.sort((a, b) => b.gap - a.gap);
			const raw = candidates.length ? candidates[0].index : Math.min(4, remaining.length - 1);
			const splitIndex = Math.max(1, raw);
			output.push(remaining.slice(0, splitIndex));
			remaining = remaining.slice(splitIndex);
		}
		output.push(remaining);
		return output;
	}
	/**
	* ★ 主入口：把歌词行划为「镜组/场景」列表
	* @param {Array<any>} lines 歌词行对象（start/end 或 time/duration + original/text）
	* @param {Object} [opts]
	* @param {number} [opts.maxLines=4] 每组最多行数（上游参考项目 4；蒙德里安传 2 快节奏）
	* @param {number} [opts.maxSpanSec=6.5] 每组时间跨度上限（秒）
	* @param {number} [opts.gapThresholdSec] 段落间隙阈值（秒）；缺省按歌词自适应
	* @returns {Array<{lines:Array<any>, kind:string, start:number, end:number, boundary:string}>}
	*/
	function buildSceneGroups(lines = [], opts = {}) {
		if (!Array.isArray(lines) || lines.length === 0) return [];
		const maxLines = Math.max(1, Math.min(8, opts.maxLines || 4));
		const maxSpanMs = Math.max(2e3, (opts.maxSpanSec != null ? opts.maxSpanSec : 6.5) * 1e3);
		const thresholdSec = opts.gapThresholdSec != null ? opts.gapThresholdSec : resolveGapThreshold(lines);
		const drafts = [];
		/** @type {any[]} */
		let current = [];
		/** @type {any[]} */ lines.forEach((line, i) => {
			const prev = lines[i - 1];
			const gapSec = prev ? gapSecondsOf(prev, line) : 0;
			const tag = tagOf(line);
			const prevTag = prev ? tagOf(prev) : "";
			const markBoundary = tag && prevTag && tag !== prevTag;
			const timeBoundary = prev && gapSec >= thresholdSec;
			if (current.length > 0 && (markBoundary || timeBoundary)) {
				drafts.push(...splitOversizedDraft(current));
				current = [];
			}
			current.push(line);
		});
		if (current.length > 0) drafts.push(...splitOversizedDraft(current));
		/** @type {any[]} */
		const scenes = [];
		drafts.forEach((draft) => {
			/** @type {any[]} */
			let group = [];
			let groupStart = 0;
			/** @type {any[]} */ draft.forEach((line, i) => {
				if (group.length === 0) {
					group = [line];
					groupStart = lineStartOf(line);
					return;
				}
				const spanMs = renderEndOf(line, i, draft) - groupStart;
				if (group.length < maxLines && spanMs <= maxSpanMs) group.push(line);
				else {
					scenes.push(group);
					group = [line];
					groupStart = lineStartOf(line);
				}
			});
			if (group.length > 0) scenes.push(group);
		});
		return scenes.map((group, index) => ({
			lines: group,
			kind: classifyScene(group, index, scenes.length),
			start: lineStartOf(group[0]),
			end: lineEndOf(group[group.length - 1]),
			boundary: "mixed"
		}));
	}
	/**
	* LetterpressVisualizer.js
	* 「活字 Letterpress」歌词视觉 v3：可移动的铅字（活板）如何变成一页印品。
	*
	* 叙事（v3 起强化到肉眼可辨）：
	*   字盘里的**反字铅字** → 唱到哪个字，那枚字模在字盘里落印（翻转 + 压印）
	*   → 版面（色纸）上对应的字被压上墨 → 整句唱完，纸页翻过，下一句继续排版。
	*
	* 关键实现约定：
	* - 巨物（hero 词）**随每一行**更换（取该行最重的词），不再一段不变
	* - 版心逐字吃真实时间轴：优先 line.words（yrcParser 产出的词元 start/end），
	*   无数据才按行区间均分
	* - 每帧只切换 class，**绝不重建 innerHTML**（重建会打断过渡、逐帧掉帧）
	* - 纸页切换用 A/B 双张交叉淡入淡出，中间没有空白瞬间
	*/
	const PAPER_BY_KIND = {
		chorus: [
			{
				cls: "lp-paper-bright",
				ink: "dark"
			},
			{
				cls: "lp-paper-bright2",
				ink: "dark"
			},
			{
				cls: "lp-paper-bright3",
				ink: "dark"
			}
		],
		lift: [{
			cls: "lp-paper-bright3",
			ink: "dark"
		}, {
			cls: "lp-paper-bright",
			ink: "dark"
		}],
		verse: [
			{
				cls: "lp-paper-neutral",
				ink: "light"
			},
			{
				cls: "lp-paper-neutral2",
				ink: "light"
			},
			{
				cls: "lp-paper-neutral3",
				ink: "light"
			},
			{
				cls: "lp-paper-neutral4",
				ink: "light"
			}
		],
		break: [{
			cls: "lp-paper-dark",
			ink: "light"
		}, {
			cls: "lp-paper-dark2",
			ink: "light"
		}],
		breath: [{
			cls: "lp-paper-dark2",
			ink: "light"
		}, {
			cls: "lp-paper-dark3",
			ink: "light"
		}],
		outro: [{
			cls: "lp-paper-dark3",
			ink: "light"
		}]
	};
	const LAYOUTS = [
		{
			cls: "lp-layout-duo",
			giantAnchor: "tr"
		},
		{
			cls: "lp-layout-poster",
			giantAnchor: "bl"
		},
		{
			cls: "lp-layout-note",
			giantAnchor: "tr"
		},
		{
			cls: "lp-layout-banner",
			giantAnchor: "br"
		},
		{
			cls: "lp-layout-banner-high",
			giantAnchor: "tl"
		},
		{
			cls: "lp-layout-banner-low",
			giantAnchor: "bl"
		},
		{
			cls: "lp-layout-ribbon",
			giantAnchor: "tr"
		},
		{
			cls: "lp-layout-strip",
			giantAnchor: "bl"
		},
		{
			cls: "lp-layout-poster-wide",
			giantAnchor: "br"
		},
		{
			cls: "lp-layout-poster-right",
			giantAnchor: "bl"
		},
		{
			cls: "lp-layout-canvas",
			giantAnchor: "ml"
		},
		{
			cls: "lp-layout-note-left",
			giantAnchor: "br"
		},
		{
			cls: "lp-layout-card",
			giantAnchor: "tr"
		},
		{
			cls: "lp-layout-ticket",
			giantAnchor: "bl"
		},
		{
			cls: "lp-layout-pillar-left",
			giantAnchor: "br"
		},
		{
			cls: "lp-layout-pillar-right",
			giantAnchor: "bl"
		},
		{
			cls: "lp-layout-pillar-center",
			giantAnchor: "mr"
		},
		{
			cls: "lp-layout-cinema-scope",
			giantAnchor: "tl"
		},
		{
			cls: "lp-layout-cinema-upper",
			giantAnchor: "bl"
		},
		{
			cls: "lp-layout-cinema-lower",
			giantAnchor: "tl"
		},
		{
			cls: "lp-layout-tilt-l",
			giantAnchor: "br"
		},
		{
			cls: "lp-layout-tilt-r",
			giantAnchor: "bl"
		},
		{
			cls: "lp-layout-tilt-poster",
			giantAnchor: "tr"
		},
		{
			cls: "lp-layout-corner-tl",
			giantAnchor: "br"
		},
		{
			cls: "lp-layout-corner-tr",
			giantAnchor: "bl"
		},
		{
			cls: "lp-layout-corner-bl",
			giantAnchor: "tr"
		},
		{
			cls: "lp-layout-corner-br",
			giantAnchor: "tl"
		},
		{
			cls: "lp-layout-offset-band",
			giantAnchor: "tr"
		},
		{
			cls: "lp-layout-half-l",
			giantAnchor: "br"
		},
		{
			cls: "lp-layout-half-r",
			giantAnchor: "bl"
		}
	];
	const isCjkCh = (ch) => /[\u2e80-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(ch);
	function splitUnits(text) {
		const out = [];
		let buf = "";
		const flush = () => {
			if (buf) {
				out.push({
					t: buf,
					w: buf.length
				});
				buf = "";
			}
		};
		for (const ch of String(text || "")) if (isCjkCh(ch)) {
			flush();
			out.push({
				t: ch,
				w: 1
			});
		} else if (ch === " ") {
			flush();
			out.push({
				t: " ",
				w: .35
			});
		} else buf += ch;
		flush();
		return out;
	}
	function buildUnits(line) {
		const text = String(line.original || line.text || "").trim();
		const lineStart = line.start !== void 0 ? line.start : line.time || 0;
		const lineEnd = line.end !== void 0 ? line.end : lineStart + (line.duration || 5e3);
		const units = [];
		const words = Array.isArray(line.words) ? line.words.filter((w) => w && w.text) : [];
		const pushSplit = (str, ws, we) => {
			const subs = splitUnits(str);
			const tw = subs.reduce((s, x) => s + x.w, 0) || 1;
			let acc = 0;
			for (const su of subs) {
				const s0 = ws + (we - ws) * (acc / tw);
				const s1 = ws + (we - ws) * ((acc + su.w) / tw);
				acc += su.w;
				units.push({
					t: su.t,
					s: s0,
					e: s1
				});
			}
		};
		if (words.length) {
			let cursor = 0;
			let prevEnd = -1;
			for (const w of words) {
				const wtxt = String(w.text).trim();
				const ws = typeof w.start === "number" ? w.start : lineStart;
				const we = typeof w.end === "number" ? w.end : ws + 200;
				if (wtxt && cursor < text.length) {
					const idx = text.indexOf(wtxt, cursor);
					if (idx >= 0) {
						const gap = text.slice(cursor, idx);
						if (gap && !/\S/.test(gap) && prevEnd >= 0 && units.length) {
							const gs = Math.min(prevEnd, ws);
							const ge = Math.max(prevEnd, ws);
							units.push({
								t: " ",
								s: gs,
								e: Math.max(ge, gs + 60)
							});
						}
						cursor = idx + wtxt.length;
					}
				}
				if (wtxt) pushSplit(wtxt, ws, Math.max(we, ws + 1));
				prevEnd = Math.max(we, ws + 1);
			}
		} else pushSplit(text, lineStart, lineEnd);
		for (let i = 0; i < units.length; i++) {
			if (units[i].e <= units[i].s) units[i].e = units[i].s + 60;
			if (i > 0 && units[i].s < units[i - 1].e) units[i].s = units[i - 1].e;
		}
		return units;
	}
	function heroOfLine(line, aiData) {
		const text = String(line.original || line.text || "").trim();
		const emoWords = aiData && Array.isArray(aiData.emotion_words) ? aiData.emotion_words.map((w) => typeof w === "string" ? w : w && w.word || "").filter(Boolean) : [];
		for (const w of emoWords) if (w.length >= 2 && text.includes(w)) return isCjkCh(w[0]) ? w.slice(0, 4) : w;
		let best = "";
		for (const seg of text.split(/\s+/)) {
			const cjk = Array.from(seg).filter(isCjkCh).join("");
			if (cjk.length > best.length) best = cjk;
		}
		if (best) return best.slice(0, 4);
		let bestWord = "";
		for (const seg of text.split(/\s+/)) {
			const w = seg.replace(/[^\p{L}\p{N}]/gu, "");
			if (w.length > bestWord.length) bestWord = w;
		}
		return bestWord.slice(0, 6);
	}
	var LetterpressVisualizer = class extends VisualizerBase {
		constructor(container, options = {}) {
			super(container, options);
			this.sections = [];
			this.lineSection = [];
			this.currentPage = -1;
			this.activeSlot = 0;
			this.charEls = [];
			this.giantChars = [];
			this._curLine = null;
			this._caseW = 0;
			this._caseH = 0;
			this._ro = null;
			this._resizeTimer = 0;
			this._onWinResize = null;
		}
		getModeId() {
			return "letterpress";
		}
		onApplySettings(settings = {}) {
			const fs = parseFloat(settings.fontSize);
			if (fs > 0 && this.viewContainer) {
				const scale = fs >= 8 ? fs / 56 : fs;
				this.viewContainer.style.setProperty("--lp-font-scale", scale.toFixed(3));
			}
			this.showTranslation = settings.showTranslation !== false;
		}
		onInit() {
			this.viewContainer.classList.add("lp-stage");
			this.viewContainer.innerHTML = `
      <div class="lp-case" aria-hidden="true"></div>
      <div class="lp-paper lp-paper-a"></div>
      <div class="lp-paper lp-paper-b"></div>`;
			this._caseEl = this.viewContainer.querySelector(".lp-case");
			this._caseMap = /* @__PURE__ */ new Map();
			this.slots = [this.viewContainer.querySelector(".lp-paper-a"), this.viewContainer.querySelector(".lp-paper-b")];
			this.buildSlot(this.slots[0]);
			this.buildSlot(this.slots[1]);
			this.slots[0].classList.add("is-active");
			const mea = document.createElement("div");
			mea.className = "lp-paper lp-mea";
			this.viewContainer.appendChild(mea);
			this._meaEl = mea;
			this._preFit = null;
			this._refit = () => {
				const slot = this.slots[this.activeSlot];
				if (slot && this.viewContainer?.isConnected) this.fitBody(slot);
			};
		}
		buildSlot(slot) {
			slot.innerHTML = `
      <div class="lp-specks" aria-hidden="true"></div>
      <div class="lp-marks" aria-hidden="true">
        <i class="lp-reg lp-reg-tl"></i><i class="lp-reg lp-reg-tr"></i>
        <i class="lp-reg lp-reg-bl"></i><i class="lp-reg lp-reg-br"></i>
      </div>
      <div class="lp-folio" aria-hidden="true"><span class="lp-folio-no"></span><span class="lp-folio-kind"></span></div>
      <div class="lp-colorbar" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
      <div class="lp-seal" aria-hidden="true"></div>
      <div class="lp-giant"></div>
      <div class="lp-roller"></div>
      <div class="lp-body">
        <div class="lp-main"></div>
        <div class="lp-trans"></div>
      </div>`;
			slot._giant = slot.querySelector(".lp-giant");
			slot._roller = slot.querySelector(".lp-roller");
			slot._main = slot.querySelector(".lp-main");
			slot._trans = slot.querySelector(".lp-trans");
			slot._specks = slot.querySelector(".lp-specks");
			slot._folioNo = slot.querySelector(".lp-folio-no");
			slot._folioKind = slot.querySelector(".lp-folio-kind");
			slot._seal = slot.querySelector(".lp-seal");
		}
		decorateSlot(slot, sec, line) {
			if (!slot || !slot._folioNo) return;
			const KIND_LABEL = {
				chorus: "CHORUS",
				lift: "PRE-CHORUS",
				verse: "VERSE",
				break: "INTERLUDE",
				breath: "BREATH",
				outro: "CODA"
			};
			slot._folioNo.textContent = "No." + String(sec.gi + 1).padStart(2, "0");
			slot._folioKind.textContent = KIND_LABEL[sec.kind] || "VERSE";
			const hero = heroOfLine(line, this.aiData) || String(line.original || line.text || "").trim();
			slot._seal.textContent = Array.from(hero)[0] || "";
			let s = (sec.gi + 1) * 2654435761 >>> 0;
			const rnd = () => {
				s = s * 1664525 + 1013904223 >>> 0;
				return s / 4294967295;
			};
			const n = 6 + Math.floor(rnd() * 6);
			let html = "";
			for (let i = 0; i < n; i++) {
				const size = (rnd() < .8 ? 2 + rnd() * 4 : 8 + rnd() * 10).toFixed(1);
				html += `<i style="left:${(rnd() * 96 + 2).toFixed(1)}%;top:${(rnd() * 94 + 3).toFixed(1)}%;width:${size}px;height:${size}px;opacity:${(.1 + rnd() * .22).toFixed(2)}"></i>`;
			}
			slot._specks.innerHTML = html;
		}
		buildCase(optW, optH) {
			const el = this._caseEl;
			if (!el || !this.viewContainer) return;
			const w = optW && optW >= 40 ? optW : this.viewContainer.clientWidth || 1280;
			const h = optH && optH >= 40 ? optH : this.viewContainer.clientHeight || 720;
			if (w < 40 || h < 40) return;
			this._caseW = w;
			this._caseH = h;
			this._caseMap = /* @__PURE__ */ new Map();
			const seen = /* @__PURE__ */ new Set();
			const chars = [];
			for (const ln of this.lines || []) {
				for (const ch of String(ln.original || ln.text || "")) {
					if (!/[\p{L}\p{N}]/u.test(ch) || seen.has(ch)) continue;
					seen.add(ch);
					chars.push(ch);
					if (chars.length >= 400) break;
				}
				if (chars.length >= 400) break;
			}
			if (!chars.length) chars.push(..."LETTERPRESS".split(""));
			const targetCell = Math.max(46, Math.min(72, Math.min(w * .052, h * .088)));
			const cols = Math.max(4, Math.round(w / targetCell));
			const rows = Math.max(4, Math.round(h / targetCell));
			const effCell = Math.min(w / cols, h / rows);
			el.style.setProperty("--lp-case-cell", effCell.toFixed(1) + "px");
			el.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
			el.style.gridTemplateRows = `repeat(${rows}, 1fr)`;
			const frag = document.createDocumentFragment();
			const total = Math.min(cols * rows, 420);
			for (let i = 0; i < total; i++) {
				const ch = chars[(i * 7 + Math.floor(i / cols) * 3) % chars.length];
				const sp = document.createElement("span");
				sp.className = "lp-sort";
				sp.textContent = ch;
				frag.appendChild(sp);
				if (!this._caseMap.has(ch)) this._caseMap.set(ch, []);
				this._caseMap.get(ch).push(sp);
			}
			el.innerHTML = "";
			el.appendChild(frag);
		}
		onResize(width, height) {
			if (!this.viewContainer) return;
			const w = width || this.viewContainer.clientWidth || 0;
			const h = height || this.viewContainer.clientHeight || 0;
			if (w < 40 || h < 40) return;
			if (Math.abs(w - this._caseW) > 6 || Math.abs(h - this._caseH) > 6) try {
				this.buildCase(w, h);
			} catch (_e) {}
			this._preFit = null;
			const slot = this.slots && this.slots[this.activeSlot];
			if (slot && slot._main) this.fitBody(slot);
		}
		pickSort(ch) {
			const list = this._caseMap && this._caseMap.get(ch);
			if (!list || !list.length) return;
			list._k = ((list._k || 0) + 1) % list.length;
			const sp = list[list._k];
			if (sp.classList.contains("lp-picked")) {
				sp.classList.remove("lp-picked");
				if (sp.isConnected) sp.classList.add("lp-picked");
			} else sp.classList.add("lp-picked");
		}
		onLyricsLoaded() {
			if (!this.lines || !this.lines.length) this.lines = [];
			const groups = buildSceneGroups(this.lines, {
				maxLines: 6,
				maxSpanSec: 7
			}) || [];
			this.sections = groups.map((g, gi) => {
				const kind = g.kind || "verse";
				const lineIdx = [];
				for (const ln of g.lines) {
					const i = this.lines.indexOf(ln);
					if (i >= 0) lineIdx.push(i);
				}
				const papers = PAPER_BY_KIND[kind] || PAPER_BY_KIND.verse;
				return {
					gi,
					kind,
					paper: papers[gi % papers.length],
					layout: LAYOUTS[gi % LAYOUTS.length],
					lineIdx
				};
			});
			this.lineSection = [];
			for (const s of this.sections) for (const i of s.lineIdx) this.lineSection[i] = s;
			this.currentPage = -1;
			this._preGi = null;
			this._pendingApply = null;
			try {
				this.buildCase();
			} catch (_e) {}
		}
		onLineChange(activeIdx, line) {
			const sec = this.lineSection[activeIdx] || this.sections.find((s) => s.lineIdx.includes(activeIdx));
			if (!sec) return;
			this._activeIdx = activeIdx;
			this._curGi = sec.gi;
			this._curLine = line;
			if (this.currentPage !== sec.gi) {
				const firstPage = this.currentPage < 0;
				this.currentPage = sec.gi;
				this.swapPaper(sec, line, firstPage);
			} else this.renderLine(line);
		}
		swapPaper(sec, line, firstPage = false) {
			const outgoing = this.slots[this.activeSlot];
			const incoming = this.slots[1 - this.activeSlot];
			incoming.className = `lp-paper lp-paper-${1 - this.activeSlot === 1 ? "b" : "a"} ${sec.paper.cls} ${sec.layout.cls}`;
			incoming.style.transition = firstPage ? "none" : "";
			outgoing.style.transition = "";
			incoming.dataset.ink = sec.paper.ink;
			incoming._giant.className = `lp-giant lp-giant-${sec.layout.giantAnchor}`;
			incoming._giant.textContent = "";
			incoming._main.innerHTML = "";
			incoming._trans.textContent = "";
			try {
				this.decorateSlot(incoming, sec, line);
			} catch (_e) {}
			this._renderSlot = incoming;
			const activate = () => {
				try {
					this.renderLine(line, incoming);
				} catch (e) {
					try {
						incoming._main.innerHTML = "";
						const span = document.createElement("span");
						span.className = "lp-char lp-sung";
						span.textContent = String(line.original || line.text || "");
						incoming._main.appendChild(span);
						incoming._trans.textContent = String(line.trans || line.translation || "");
					} catch (e2) {}
				}
				incoming._roller.classList.remove("lp-inking");
				incoming._roller.classList.add("lp-inking");
				outgoing.classList.remove("is-active");
				incoming.classList.add("is-active");
				if (this.activeSlot !== 1 - this.activeSlot) this.activeSlot = 1 - this.activeSlot;
				this._renderSlot = null;
			};
			this.whenSettled(activate);
		}
		whenSettled(fn) {
			fn();
		}
		renderLine(line, slot = this._renderSlot || this.slots[this.activeSlot]) {
			const units = buildUnits(line);
			this.charEls = [];
			this._charItems = [];
			this._lastGiantLit = -1;
			slot._main.innerHTML = "";
			const mainFrag = document.createDocumentFragment();
			for (const u of units) {
				const span = document.createElement("span");
				const isSpace = u.t === " ";
				span.className = "lp-char" + (isSpace ? " lp-space" : "");
				span.textContent = u.t;
				const s = Math.round(u.s);
				const e = Math.round(u.e);
				span.dataset.start = String(s);
				span.dataset.end = String(e);
				span.style.setProperty("--char-tilt", ((this.charEls.length % 3 - 1) * .5).toFixed(2) + "deg");
				mainFrag.appendChild(span);
				this.charEls.push(span);
				this._charItems.push({
					el: span,
					s,
					e,
					isSpace,
					firstCh: isSpace ? "" : Array.from(u.t)[0] || "",
					state: 0
				});
			}
			slot._main.appendChild(mainFrag);
			const full = units.map((u) => u.t).join("");
			const emoHits = [];
			const emoWords = this.aiData && Array.isArray(this.aiData.emotion_words) ? this.aiData.emotion_words.map((w) => typeof w === "string" ? w : w && w.word || "").filter((w) => w && w.length) : [];
			for (const ew of emoWords) {
				let from = 0;
				while (emoHits.length < 400) {
					const i = full.indexOf(ew, from);
					if (i < 0) break;
					emoHits.push([i, i + ew.length]);
					from = i + ew.length;
				}
			}
			let off = 0;
			units.forEach((u, ui) => {
				if (emoHits.some(([a, b]) => off < b && off + u.t.length > a)) this.charEls[ui].classList.add("lp-emotion");
				const ink = .9 + ui * 37 % 11 / 100;
				this.charEls[ui].style.setProperty("--char-ink", ink.toFixed(2));
				off += u.t.length;
			});
			const hero = heroOfLine(line, this.aiData) || "";
			slot._giant.dataset.hero = hero;
			slot._giant.innerHTML = "";
			this.giantChars = [];
			const giantFrag = document.createDocumentFragment();
			for (const ch of Array.from(hero)) {
				const s = document.createElement("span");
				s.className = "lp-giant-ch";
				s.textContent = ch;
				giantFrag.appendChild(s);
				this.giantChars.push(s);
			}
			slot._giant.appendChild(giantFrag);
			slot._giant.style.fontSize = "";
			const slotW = slot.clientWidth;
			if (slotW > 0 && hero) {
				const gw = slot._giant.scrollWidth;
				if (gw > slotW * .94) {
					const nextFs = (parseFloat(getComputedStyle(slot._giant).fontSize) || 100) * Math.max(.25, slotW * .9 / gw);
					slot._giant.style.fontSize = nextFs.toFixed(1) + "px";
				}
			}
			const trans = String(line.trans || line.translation || "");
			slot._trans.textContent = trans;
			slot._trans.style.display = this.showTranslation && trans ? "" : "none";
			slot._giant.classList.remove("lp-giant-press");
			if (hero) slot._giant.classList.add("lp-giant-press");
			this.fitBody(slot, this._curGi != null ? this._curGi : null);
			this._schedulePreRenderNext();
		}
		destroy() {
			if (this._resizeTimer) {
				clearTimeout(this._resizeTimer);
				this._resizeTimer = 0;
			}
			if (this._preFitTimer) {
				clearTimeout(this._preFitTimer);
				this._preFitTimer = 0;
			}
			if (this._ro) {
				this._ro.disconnect();
				this._ro = null;
			}
			if (this._onWinResize && typeof window !== "undefined") {
				window.removeEventListener("resize", this._onWinResize);
				this._onWinResize = null;
			}
			if (this._refit) document.fonts.removeEventListener?.("loadingdone", this._refit);
			super.destroy();
		}
		fitBody(slot, gi = null) {
			if (!slot || !slot._main) return;
			const pre = gi != null && this._preFit && this._preFit.gi === gi ? this._preFit.size : null;
			if (pre) {
				slot.style.fontSize = pre;
				this._preFit = null;
			} else slot.style.fontSize = "";
			const body = slot._body || (slot._body = slot.querySelector(".lp-body"));
			if (!body) return;
			const maxH = slot.clientHeight * .6;
			const maxW = slot.clientWidth;
			if (maxH <= 0 || maxW <= 0) return;
			let cur = 0;
			for (let guard = 0; guard < 5; guard++) {
				const bh = body.scrollHeight;
				const bw = body.scrollWidth;
				if (bh <= maxH && bw <= maxW) break;
				if (!cur) cur = parseFloat(slot.style.fontSize) || parseFloat(getComputedStyle(slot).fontSize) || 48;
				const rH = bh > maxH ? Math.sqrt(maxH / bh) : 1;
				const rW = bw > maxW ? maxW / bw : 1;
				const factor = Math.max(.32, Math.min(.88, Math.min(rH, rW) * .96));
				cur = cur * factor;
				slot.style.fontSize = cur.toFixed(1) + "px";
			}
		}
		checkOverflow() {
			const slot = this.slots[this.activeSlot];
			if (!slot || !slot._main) return;
			const body = slot._body || (slot._body = slot.querySelector(".lp-body"));
			if (!body) return;
			const pr = slot.getBoundingClientRect();
			const br = body.getBoundingClientRect();
			if (br.bottom > pr.bottom + 1 || br.right > pr.right + 1 || br.top < pr.top - 1) this.fitBody(slot);
		}
		_schedulePreRenderNext() {
			if (this.viewContainer?.isConnected) this.maybePreRenderNext();
		}
		maybePreRenderNext() {
			if (!this._fontsReady || !this._curLine) return;
			if (!this.lines || !this.lines.length || !this._meaEl) return;
			const nextIdx = (this._activeIdx != null ? this._activeIdx : -1) + 1;
			const nextLine = this.lines[nextIdx];
			if (!nextLine) return;
			const nextSec = this.lineSection[nextIdx];
			if (!nextSec) return;
			if (this._preFit && this._preFit.gi === nextSec.gi) return;
			const mea = this._meaEl;
			mea.className = `lp-paper lp-mea ${nextSec.paper.cls} ${nextSec.layout.cls}`;
			mea.style.fontSize = "";
			const savedMain = mea.querySelector(".lp-main");
			if (savedMain) savedMain.innerHTML = "";
			const units = buildUnits(nextLine);
			if (savedMain && units) {
				const frag = document.createDocumentFragment();
				for (const u of units) {
					const sp = document.createElement("span");
					sp.className = "lp-char" + (u.t === " " ? " lp-space" : "");
					sp.textContent = u.t;
					frag.appendChild(sp);
				}
				savedMain.appendChild(frag);
				const trans = mea.querySelector(".lp-trans");
				if (trans) trans.textContent = String(nextLine.trans || nextLine.translation || "");
				const meaBody = mea.querySelector(".lp-body");
				const maxH = mea.clientHeight * .6;
				const maxW = mea.clientWidth;
				if (meaBody && maxH > 0 && maxW > 0) {
					let cur = 0;
					for (let guard = 0; guard < 5; guard++) {
						const bh = meaBody.scrollHeight;
						const bw = meaBody.scrollWidth;
						if (bh <= maxH && bw <= maxW) break;
						if (!cur) cur = parseFloat(getComputedStyle(mea).fontSize) || 48;
						const rH = bh > maxH ? Math.sqrt(maxH / bh) : 1;
						const rW = bw > maxW ? maxW / bw : 1;
						cur = cur * Math.max(.32, Math.min(.88, Math.min(rH, rW) * .96));
						mea.style.fontSize = cur.toFixed(1) + "px";
					}
				}
				this._preFit = {
					gi: nextSec.gi,
					size: mea.style.fontSize
				};
			}
		}
		onUpdate(timeMs) {
			const items = this._charItems;
			if (items && items.length) for (let i = 0; i < items.length; i++) {
				const it = items[i];
				const want = timeMs >= it.e ? 2 : timeMs >= it.s ? 1 : 0;
				if (want === it.state) continue;
				const prev = it.state;
				it.state = want;
				const cl = it.el.classList;
				if (want === 2) {
					if (prev === 0) cl.add("lp-sung");
					if (prev === 1) cl.remove("lp-active");
				} else if (want === 1) {
					if (!it.isSpace && it.firstCh) this.pickSort(it.firstCh);
					cl.add("lp-sung", "lp-active");
				} else cl.remove("lp-sung", "lp-active");
			}
			const line = this._curLine;
			if (line && this.giantChars.length) {
				const ls = line.start !== void 0 ? line.start : line.time || 0;
				const le = line.end !== void 0 ? line.end : ls + (line.duration || 5e3);
				const p = Math.max(0, Math.min(1, (timeMs - ls) / Math.max(1, le - ls)));
				const lit = Math.floor(p * this.giantChars.length);
				if (lit !== this._lastGiantLit) {
					this._lastGiantLit = lit;
					for (let i = 0; i < this.giantChars.length; i++) this.giantChars[i].classList.toggle("lp-giant-sung", i < lit);
				}
			}
		}
		/**
		* 海报抓帧前将活字(letterpress)整句全部上墨显形，避免暂停或句中只亮半句。
		* @param {number} [targetLineIndex]
		* @returns {(() => void)|null}
		*/
		stageForPoster(targetLineIndex) {
			if (!this.viewContainer) return null;
			const prevIdx = this._curIdx;
			const lines = Array.isArray(this.lines) ? this.lines : [];
			const targetIdx = Number.isInteger(targetLineIndex) && targetLineIndex >= 0 && targetLineIndex < lines.length ? targetLineIndex : -1;
			if (targetIdx >= 0 && targetIdx !== prevIdx && lines[targetIdx]) this.onLineChange(targetIdx, lines[targetIdx]);
			const charRestore = this.charEls.map((sp) => [
				sp,
				sp.classList.contains("lp-sung"),
				sp.classList.contains("lp-active")
			]);
			const giantRestore = this.giantChars.map((ch) => [ch, ch.classList.contains("lp-giant-sung")]);
			for (const sp of this.charEls) {
				sp.classList.add("lp-sung");
				sp.classList.remove("lp-active");
			}
			for (const ch of this.giantChars) ch.classList.add("lp-giant-sung");
			return () => {
				for (const [sp, wasS, wasA] of charRestore) {
					sp.classList.toggle("lp-sung", wasS);
					sp.classList.toggle("lp-active", wasA);
				}
				for (const [ch, wasG] of giantRestore) ch.classList.toggle("lp-giant-sung", wasG);
				if (targetIdx >= 0 && prevIdx !== targetIdx && prevIdx >= 0 && lines[prevIdx]) this.onLineChange(prevIdx, lines[prevIdx]);
			};
		}
	};

// src/components/visualizer/workshop/thirdBatch/upstream/letterpress/scoped-styles.mjs
	const stylesheet = "/* ============================================================\r\n   letterpress.css — 「活字 Letterpress」歌词视觉\r\n   设计规范见 docs/歌词模式视觉规范.md「活字」一节。\r\n   结构：深底 → 色纸（非对称矩形，段落情绪定色）→ 巨物压印 + 版心大字\r\n   ============================================================ */\r\n\r\n/* —— 容器显隐（镜像 view-tunnel 的规则） —— */\r\n\r\n/* ★ 2026-10-05：必须同时藏掉**整列播放器**（.player-controls-wrapper）。\r\n   原先只藏了歌词区，靠舞台的不透明底 (#0e0e10) 把播放列盖住；一旦 MV 在播，\r\n   mv.css 的「舞台级深底透明化」规则（body.mv-bg-on .visualizer-stage-letterpress）\r\n   会把那个底变成 transparent（目的正是露出 MV），于是被底盖住的封面 / 歌曲信息 /\r\n   控制区当场穿帮露出来 —— 用户报的「活字放 MV 时底下有默认模式的左侧播放器」。\r\n   pv / tempera / dimension / tunnel 全都是显式 display:none 整列（见 pv.css:18-21、\r\n   pv-tunnel.css:22-23、viewmode.css:881-888），本模式改为与它们同构：\r\n   非 MV 场景零视觉变化（那列本来就被不透明底遮着），MV 场景不再穿帮。\r\n   ⚠ 用 display:none 而不是 visibility/opacity —— 后两者仍占 340~420px 的 flex 宽度。 */\r\n\r\n\r\n/* ============================================================\r\n   v3 版式：A/B 双纸交叉淡入 + 反字字盘 + 逐行 hero 巨物\r\n   字体/字号跟随全局设置：--vis-font-family（模式档）→ --app-font-family（全局）\r\n   ============================================================ */\r\n[data-workshop-letterpress] .visualizer-stage-letterpress {\r\n    position: absolute;\r\n    inset: 0;\r\n    overflow: hidden;\r\n    background: #0e0e10;\r\n    perspective: 1400px;\r\n    /* ★ !important 必须保留（同 neon.css）：210-color-multilang 注入的\r\n       `.player-container *` (0-1-1) 会压过本规则并使活字字体档失效，\r\n       且其 var(--app-font-family) 无 fallback、缺失时断链到默认衬线 */\r\n    font-family: var(--vis-font-family, var(--app-font-family, \"PingFang SC\", \"Microsoft YaHei\", sans-serif)) !important;\r\n    /* 字号：优先模式档的 px 值（设置面板可调），否则按视口宽自适应 */\r\n    /* ★ 基准 4.6vw（v3 尺寸，用户确认合适）；外观面板乘数（0.5~2.0x）经\r\n       --lp-font-scale 作用其上。 */\r\n    --lp-main-size: calc(clamp(26px, 4.6vw, 92px) * var(--lp-font-scale, 1));\r\n    /* fitBody 缩放 .lp-paper 的 font-size，主/译/巨物以 em 跟随（翻译不再独立于主字号） */\r\n}\r\n/* 舞台的暗底加一层印刷台质感（细密网点，极低对比） */\r\n[data-workshop-letterpress] .visualizer-stage-letterpress::before {\r\n    content: '';\r\n    position: absolute;\r\n    inset: 0;\r\n    background-image: radial-gradient(rgba(255, 255, 255, 0.035) 1px, transparent 1px);\r\n    background-size: 4px 4px;\r\n    pointer-events: none;\r\n}\r\n\r\n/* —— 纸页（A/B 两张，交叉淡入；is-active 的那张在上） —— */\r\n[data-workshop-letterpress] .lp-paper {\r\n    position: absolute;\r\n    font-size: var(--lp-main-size);\r\n    display: flex;\r\n    flex-direction: column;\r\n    justify-content: center;\r\n    padding: 4% 5%;\r\n    box-sizing: border-box;\r\n    border-radius: 3px;\r\n    overflow: hidden;   /* 巨物/翻译不出纸页边界 */\r\n    box-shadow: 0 30px 80px rgba(0, 0, 0, 0.55);\r\n    opacity: 0;\r\n    transform: translateY(2.2%) scale(0.985);\r\n    transition: opacity 0.55s ease, transform 0.7s cubic-bezier(0.22, 1, 0.36, 1),\r\n                left 0.7s cubic-bezier(0.22, 1, 0.36, 1), top 0.7s cubic-bezier(0.22, 1, 0.36, 1),\r\n                width 0.7s cubic-bezier(0.22, 1, 0.36, 1), height 0.7s cubic-bezier(0.22, 1, 0.36, 1),\r\n                background-color 0.9s ease;\r\n    pointer-events: none;\r\n    z-index: 1;\r\n}\r\n[data-workshop-letterpress] .lp-paper.is-active {\r\n    opacity: 1;\r\n    transform: none;\r\n    z-index: 2;\r\n}\r\n/* 纸张纤维压纹 */\r\n[data-workshop-letterpress] .lp-paper::before {\r\n    content: '';\r\n    position: absolute;\r\n    inset: 0;\r\n    background:\r\n        repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.022) 0 1px, transparent 1px 3px),\r\n        repeating-linear-gradient(90deg, rgba(0, 0, 0, 0.016) 0 1px, transparent 1px 4px);\r\n    pointer-events: none;\r\n}\r\n\r\n/* 三档纸色 × 多款变体（段序轮换）：米白/浅金/暖白 × 灰青/灰绿/灰蓝/灰紫 × 炭黑/黛紫/墨绿\r\n   ★ 亮纸角落「钤印」：一枚小方章（accent 色），活字印品的落款语言 */\r\n[data-workshop-letterpress] .lp-paper-bright   { background: #f2ead8; --lp-ink: #26241f; --lp-ink-dim: rgba(38, 36, 31, 0.55); --lp-accent: #c2452d; }\r\n[data-workshop-letterpress] .lp-paper-bright2  { background: #efe4cc; --lp-ink: #2b2620; --lp-ink-dim: rgba(43, 38, 32, 0.55); --lp-accent: #b8860b; }\r\n[data-workshop-letterpress] .lp-paper-bright3  { background: #f6efe6; --lp-ink: #33302a; --lp-ink-dim: rgba(51, 48, 42, 0.55); --lp-accent: #b0533a; }\r\n[data-workshop-letterpress] .lp-paper-neutral  { background: #57646a; --lp-ink: #f2f4f2; --lp-ink-dim: rgba(242, 244, 242, 0.5); --lp-accent: #ffd166; }\r\n[data-workshop-letterpress] .lp-paper-neutral2 { background: #5a6b5f; --lp-ink: #f2f4f0; --lp-ink-dim: rgba(242, 244, 240, 0.5); --lp-accent: #f0d98c; }\r\n[data-workshop-letterpress] .lp-paper-neutral3 { background: #4f5f70; --lp-ink: #eef2f6; --lp-ink-dim: rgba(238, 242, 246, 0.5); --lp-accent: #8ecaff; }\r\n[data-workshop-letterpress] .lp-paper-neutral4 { background: #5f5a6b; --lp-ink: #f2f0f4; --lp-ink-dim: rgba(242, 240, 244, 0.5); --lp-accent: #ffb3c8; }\r\n[data-workshop-letterpress] .lp-paper-dark     { background: #23252d; --lp-ink: #f2f4f2; --lp-ink-dim: rgba(242, 244, 242, 0.5); --lp-accent: #8ecaff; }\r\n[data-workshop-letterpress] .lp-paper-dark2    { background: #2a2430; --lp-ink: #f0ecf4; --lp-ink-dim: rgba(240, 236, 244, 0.5); --lp-accent: #c9a0ff; }\r\n[data-workshop-letterpress] .lp-paper-dark3    { background: #1f2a2b; --lp-ink: #ecf4f2; --lp-ink-dim: rgba(236, 244, 242, 0.5); --lp-accent: #7fd4c0; }\r\n\r\n/* —— 30 款版式（段序确定性轮换）：非对称 / 大留白 / 电影宽幅 / 角落构图 / 斜置 ——\r\n   斜置用独立 rotate 属性，不与入场 transform 冲突；底部最深 94%，控制栏 z-index 更高 —— */\r\n[data-workshop-letterpress] .lp-layout-duo { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.08); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.14); width: calc(var(--lp-safe-w,100%) * 0.84); height: calc(var(--lp-safe-h,100%) * 0.58); text-align: center; }\r\n[data-workshop-letterpress] .lp-layout-poster { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.1); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.12); width: calc(var(--lp-safe-w,100%) * 0.56); height: calc(var(--lp-safe-h,100%) * 0.6); text-align: left; }\r\n[data-workshop-letterpress] .lp-layout-note { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.3); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.22); width: calc(var(--lp-safe-w,100%) * 0.62); height: calc(var(--lp-safe-h,100%) * 0.4); text-align: right; }\r\n[data-workshop-letterpress] .lp-layout-banner { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.06); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.3); width: calc(var(--lp-safe-w,100%) * 0.88); height: calc(var(--lp-safe-h,100%) * 0.32); text-align: center; }\r\n[data-workshop-letterpress] .lp-layout-banner-high { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.08); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.1); width: calc(var(--lp-safe-w,100%) * 0.84); height: calc(var(--lp-safe-h,100%) * 0.3); text-align: center; }\r\n[data-workshop-letterpress] .lp-layout-banner-low { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.08); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.44); width: calc(var(--lp-safe-w,100%) * 0.84); height: calc(var(--lp-safe-h,100%) * 0.3); text-align: center; }\r\n[data-workshop-letterpress] .lp-layout-ribbon { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.14); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.4); width: calc(var(--lp-safe-w,100%) * 0.72); height: calc(var(--lp-safe-h,100%) * 0.26); text-align: center; }\r\n[data-workshop-letterpress] .lp-layout-strip { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.04); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.46); width: calc(var(--lp-safe-w,100%) * 0.92); height: calc(var(--lp-safe-h,100%) * 0.26); text-align: center; }\r\n[data-workshop-letterpress] .lp-layout-poster-wide { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.06); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.14); width: calc(var(--lp-safe-w,100%) * 0.66); height: calc(var(--lp-safe-h,100%) * 0.6); text-align: left; }\r\n[data-workshop-letterpress] .lp-layout-poster-right { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.34); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.12); width: calc(var(--lp-safe-w,100%) * 0.56); height: calc(var(--lp-safe-h,100%) * 0.6); text-align: right; }\r\n[data-workshop-letterpress] .lp-layout-canvas { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.08); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.12); width: calc(var(--lp-safe-w,100%) * 0.84); height: calc(var(--lp-safe-h,100%) * 0.58); text-align: center; }\r\n[data-workshop-letterpress] .lp-layout-note-left { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.08); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.22); width: calc(var(--lp-safe-w,100%) * 0.62); height: calc(var(--lp-safe-h,100%) * 0.4); text-align: left; }\r\n[data-workshop-letterpress] .lp-layout-card { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.22); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.3); width: calc(var(--lp-safe-w,100%) * 0.56); height: calc(var(--lp-safe-h,100%) * 0.44); text-align: center; }\r\n[data-workshop-letterpress] .lp-layout-ticket { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.14); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.34); width: calc(var(--lp-safe-w,100%) * 0.72); height: calc(var(--lp-safe-h,100%) * 0.36); text-align: center; }\r\n[data-workshop-letterpress] .lp-layout-pillar-left { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.08); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.14); width: calc(var(--lp-safe-w,100%) * 0.4); height: calc(var(--lp-safe-h,100%) * 0.58); text-align: left; }\r\n[data-workshop-letterpress] .lp-layout-pillar-right { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.52); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.14); width: calc(var(--lp-safe-w,100%) * 0.4); height: calc(var(--lp-safe-h,100%) * 0.58); text-align: right; }\r\n[data-workshop-letterpress] .lp-layout-pillar-center { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.3); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.14); width: calc(var(--lp-safe-w,100%) * 0.4); height: calc(var(--lp-safe-h,100%) * 0.58); text-align: center; }\r\n[data-workshop-letterpress] .lp-layout-cinema-scope { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.05); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.34); width: calc(var(--lp-safe-w,100%) * 0.9); height: calc(var(--lp-safe-h,100%) * 0.32); text-align: center; }\r\n[data-workshop-letterpress] .lp-layout-cinema-upper { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.05); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.16); width: calc(var(--lp-safe-w,100%) * 0.9); height: calc(var(--lp-safe-h,100%) * 0.32); text-align: center; }\r\n[data-workshop-letterpress] .lp-layout-cinema-lower { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.05); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.42); width: calc(var(--lp-safe-w,100%) * 0.9); height: calc(var(--lp-safe-h,100%) * 0.3); text-align: center; }\r\n[data-workshop-letterpress] .lp-layout-tilt-l { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.1); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.2); width: calc(var(--lp-safe-w,100%) * 0.76); height: calc(var(--lp-safe-h,100%) * 0.52); text-align: left; rotate: -1.6deg; }\r\n[data-workshop-letterpress] .lp-layout-tilt-r { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.14); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.22); width: calc(var(--lp-safe-w,100%) * 0.76); height: calc(var(--lp-safe-h,100%) * 0.52); text-align: right; rotate: 1.6deg; }\r\n[data-workshop-letterpress] .lp-layout-tilt-poster { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.12); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.14); width: calc(var(--lp-safe-w,100%) * 0.54); height: calc(var(--lp-safe-h,100%) * 0.56); text-align: left; rotate: 1.2deg; }\r\n[data-workshop-letterpress] .lp-layout-corner-tl { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.05); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.06); width: calc(var(--lp-safe-w,100%) * 0.52); height: calc(var(--lp-safe-h,100%) * 0.46); text-align: left; }\r\n[data-workshop-letterpress] .lp-layout-corner-tr { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.43); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.06); width: calc(var(--lp-safe-w,100%) * 0.52); height: calc(var(--lp-safe-h,100%) * 0.46); text-align: right; }\r\n[data-workshop-letterpress] .lp-layout-corner-bl { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.05); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.4); width: calc(var(--lp-safe-w,100%) * 0.52); height: calc(var(--lp-safe-h,100%) * 0.34); text-align: left; }\r\n[data-workshop-letterpress] .lp-layout-corner-br { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.43); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.4); width: calc(var(--lp-safe-w,100%) * 0.52); height: calc(var(--lp-safe-h,100%) * 0.34); text-align: right; }\r\n[data-workshop-letterpress] .lp-layout-offset-band { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.16); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.36); width: calc(var(--lp-safe-w,100%) * 0.68); height: calc(var(--lp-safe-h,100%) * 0.28); text-align: left; }\r\n[data-workshop-letterpress] .lp-layout-half-l { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.04); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.22); width: calc(var(--lp-safe-w,100%) * 0.46); height: calc(var(--lp-safe-h,100%) * 0.5); text-align: left; }\r\n[data-workshop-letterpress] .lp-layout-half-r { left: calc(var(--lp-safe-x,0px) + var(--lp-safe-w,100%) * 0.5); top: calc(var(--lp-safe-y,0px) + var(--lp-safe-h,100%) * 0.22); width: calc(var(--lp-safe-w,100%) * 0.46); height: calc(var(--lp-safe-h,100%) * 0.5); text-align: right; }\r\n\r\n/* —— 墨滚：每页开始时横向扫过一遍 —— */\r\n[data-workshop-letterpress] .lp-roller {\r\n    position: absolute;\r\n    left: 0; top: 0; bottom: 0;\r\n    width: 16%;\r\n    background: linear-gradient(90deg, transparent,\r\n        color-mix(in srgb, var(--lp-ink) 14%, transparent),\r\n        color-mix(in srgb, var(--lp-ink) 24%, transparent),\r\n        color-mix(in srgb, var(--lp-ink) 14%, transparent), transparent);\r\n    opacity: 0;\r\n    pointer-events: none;\r\n}\r\n[data-workshop-letterpress] .lp-roller.lp-inking { animation: lp-ink-sweep 0.55s ease-in-out; }\r\n@keyframes lp-ink-sweep {\r\n    from { opacity: 0; transform: translateX(-40%); }\r\n    35%  { opacity: 1; }\r\n    to   { opacity: 0; transform: translateX(580%); }\r\n}\r\n\r\n/* —— 巨物：本行 hero 词的超大压印字（逐行更换） —— */\r\n[data-workshop-letterpress] .lp-giant {\r\n    position: absolute;\r\n    font-weight: 900;\r\n    line-height: 1;\r\n    letter-spacing: 0.02em;\r\n    color: var(--lp-ink);\r\n    opacity: 0.14;\r\n    white-space: nowrap;\r\n    user-select: none;\r\n    pointer-events: none;\r\n    font-size: 2.2em;\r\n}\r\n[data-workshop-letterpress] .lp-giant-ch {\r\n    display: inline-block;\r\n    transition: opacity 0.45s ease, color 0.45s ease, transform 0.45s cubic-bezier(0.2, 0.9, 0.3, 1.3);\r\n}\r\n/* ★ 巨物落印：整块大字字模重压进纸（大→正、虚→实），行首一次性触发 */\r\n[data-workshop-letterpress] .lp-giant.lp-giant-press { animation: lp-giant-press-in 0.62s cubic-bezier(0.2, 0.9, 0.25, 1.15); }\r\n@keyframes lp-giant-press-in {\r\n    from { opacity: 0;    transform: scale(1.5);  filter: blur(10px); }\r\n    60%  { opacity: 0.2;  filter: blur(2px); }\r\n    to   { opacity: 0.14; transform: scale(1);   filter: blur(0); }\r\n}\r\n[data-workshop-letterpress] .lp-giant-ch.lp-giant-sung { opacity: 1; }\r\n[data-workshop-letterpress] .lp-giant-tl { top: 3%;    left: 4%; }\r\n[data-workshop-letterpress] .lp-giant-tr { top: 3%;    right: 4%; }\r\n[data-workshop-letterpress] .lp-giant-ml { top: 28%;   left: 4%; }\r\n[data-workshop-letterpress] .lp-giant-mr { top: 28%;   right: 4%; }\r\n[data-workshop-letterpress] .lp-giant-bl { bottom: 3%; left: 5%; }\r\n[data-workshop-letterpress] .lp-giant-br { bottom: 3%; right: 5%; }\r\n\r\n/* —— 版心：主歌词（逐字压印）+ 翻译 —— */\r\n[data-workshop-letterpress] .lp-body { position: relative; z-index: 1; }\r\n[data-workshop-letterpress] .lp-main {\r\n    font-weight: 900;\r\n    font-size: 1em;\r\n    line-height: 1.24;\r\n    letter-spacing: 0.02em;\r\n    color: var(--lp-ink);\r\n    white-space: normal;\r\n    word-break: keep-all;\r\n    overflow: visible;\r\n}\r\n/* 未唱的字不显示（无预览、无空框——用户反馈框不好看） */\r\n[data-workshop-letterpress] .lp-char {\r\n    display: inline-block;\r\n    position: relative;   /* 钢印墨晕 ::after 的定位基准 */\r\n    white-space: pre;\r\n    color: transparent;\r\n    opacity: 0;\r\n    transform: translateY(0.22em) scale(1.28);\r\n    transition: opacity 0.2s ease, transform 0.38s cubic-bezier(0.2, 0.9, 0.3, 1.2),\r\n                color 0.18s ease, text-shadow 0.5s ease;\r\n}\r\n/* ★ 钢印按压：墨影**沿笔画形状**分布——text-shadow 是跟着字形走的，\r\n   笔画中心墨最实（小 blur 高 alpha），按压瞬间 blur 变大 = 墨向笔画边缘\r\n   渐渐消散。不是套一个椭圆光斑（用户明确否定）。 */\r\n[data-workshop-letterpress] .lp-char.lp-active {\r\n    opacity: 1;\r\n    color: var(--lp-ink);\r\n    transform: translateY(0) scale(1.1);\r\n    animation: lp-press-ink 0.6s ease-out;\r\n}\r\n@keyframes lp-press-ink {\r\n    from {\r\n        text-shadow:\r\n            0 1px 0 rgba(0, 0, 0, 0.45),\r\n            0 0 3px  color-mix(in srgb, var(--lp-ink) 95%, transparent),\r\n            0 0 9px  color-mix(in srgb, var(--lp-accent) 85%, transparent);\r\n    }\r\n    to {\r\n        text-shadow:\r\n            0 1px 0 rgba(0, 0, 0, 0.24),\r\n            0 0 2px  color-mix(in srgb, var(--lp-ink) 30%, transparent),\r\n            0 0 20px color-mix(in srgb, var(--lp-accent) 0%, transparent);\r\n    }\r\n}\r\n/* 落定后的字：压痕还在（emboss），墨晕已消散，墨量带手压不均的微差 */\r\n[data-workshop-letterpress] .lp-char.lp-sung {\r\n    opacity: var(--char-ink, 1);\r\n    color: var(--lp-ink);\r\n    transform: none;\r\n    rotate: var(--char-tilt, 0deg);\r\n    text-shadow: 0 1px 0 rgba(0, 0, 0, 0.24), 0 -1px 0 rgba(255, 255, 255, 0.26);\r\n}\r\n[data-workshop-letterpress] .lp-char.lp-sung.lp-active { color: var(--lp-accent); }\r\n[data-workshop-letterpress] .lp-char.lp-sung.lp-emotion { color: var(--lp-accent); }\r\n[data-workshop-letterpress] .lp-char.lp-emotion.lp-active { color: var(--lp-accent); }\r\n[data-workshop-letterpress] .lp-trans {\r\n    margin-top: 0.6em;\r\n    font-size: 0.36em;\r\n    font-weight: 700;\r\n    letter-spacing: 0.06em;\r\n    color: var(--lp-ink-dim);\r\n}\r\n\r\n/* —— 底部控制栏：与其他视觉模式一致 —— */\r\n\r\n/* —— 模式选择弹窗的预览卡：活字铅印工作台 × 宣纸压印 —— */\r\n\r\n/* —— 外观面板的字体下拉框 ——\r\n   ★ 2026-09-20：删除旧的实底黑底覆盖（用户反馈样式与其他下拉明显不一样），\r\n   完全回归 modals.css 的标准 .setting-dropdown 半透明毛玻璃样式 */\r\n/* 外观面板内所有下拉文字跟随全局字体设置 */\r\n\r\n/* —— 纸面装饰（按变体克制点缀）—— */\r\n/* 亮纸：钤印改由 .lp-seal（带字的朱文方章）承担，原小方块下线 */\r\n/* 暗纸：内衬细线框 */\r\n[data-workshop-letterpress] .lp-paper-dark::after,\r\n[data-workshop-letterpress] .lp-paper-dark2::after,\r\n[data-workshop-letterpress] .lp-paper-dark3::after {\r\n    content: '';\r\n    position: absolute;\r\n    inset: 10px;\r\n    border: 1px solid color-mix(in srgb, var(--lp-ink) 14%, transparent);\r\n    pointer-events: none;\r\n}\r\n\r\n/* ============================================================\r\n   v4 增补元素（2026-11-18，用户反馈「活字比较单调」）\r\n   字盘 / 套准十字 / 页码 / 色标条 / 钤印 / 墨点 / 译文引线\r\n   ============================================================ */\r\n\r\n/* —— 字盘：舞台底层，反字铅字排满，唱到的字被「拣出」—— */\r\n[data-workshop-letterpress] .lp-case {\r\n    position: absolute;\r\n    inset: -2px;\r\n    display: grid;\r\n    grid-auto-rows: var(--lp-case-cell, 40px);\r\n    overflow: hidden;\r\n    contain: strict;\r\n    pointer-events: none;\r\n    z-index: 0;\r\n    /* 四周亮、中间被纸遮——再加一圈暗角，避免字盘抢眼 */\r\n    -webkit-mask-image: radial-gradient(ellipse 75% 70% at 50% 46%, rgba(0,0,0,0.35), #000 85%);\r\n            mask-image: radial-gradient(ellipse 75% 70% at 50% 46%, rgba(0,0,0,0.35), #000 85%);\r\n}\r\n[data-workshop-letterpress] .lp-sort {\r\n    display: flex;\r\n    align-items: center;\r\n    justify-content: center;\r\n    font-size: calc(var(--lp-case-cell, 40px) * 0.52);\r\n    font-weight: 900;\r\n    line-height: 1;\r\n    color: #34343a;\r\n    background: linear-gradient(160deg, #1b1b1f 0%, #141417 100%);\r\n    border-right: 1px solid #0a0a0b;\r\n    border-bottom: 1px solid #0a0a0b;\r\n    box-shadow: inset 1px 1px 0 rgba(255,255,255,0.035);\r\n    text-shadow: 0 -1px 0 rgba(255,255,255,0.06), 0 1px 1px rgba(0,0,0,0.8);\r\n    transform: scaleX(-1);          /* 铅字是反字 */\r\n    overflow: hidden;\r\n    white-space: nowrap;\r\n}\r\n[data-workshop-letterpress] .lp-sort.lp-picked { animation: lp-sort-pick 1.6s ease-out; }\r\n@keyframes lp-sort-pick {\r\n    0%   { color: #ffe2a8; background: #3a2f1f; text-shadow: 0 0 10px rgba(255,190,90,0.9); transform: scaleX(-1) translateY(-14%); }\r\n    25%  { color: #e8b866; transform: scaleX(-1) translateY(0); }\r\n    100% { color: #34343a; background: linear-gradient(160deg, #1b1b1f 0%, #141417 100%); text-shadow: 0 1px 1px rgba(0,0,0,0.8); }\r\n}\r\n\r\n/* —— 套准十字：纸页四角的印刷对位标 —— */\r\n[data-workshop-letterpress] .lp-marks { position: absolute; inset: 0; pointer-events: none; }\r\n[data-workshop-letterpress] .lp-reg {\r\n    position: absolute;\r\n    width: 16px; height: 16px;\r\n    opacity: 0.38;\r\n    background:\r\n        linear-gradient(var(--lp-ink), var(--lp-ink)) center / 1px 100% no-repeat,\r\n        linear-gradient(var(--lp-ink), var(--lp-ink)) center / 100% 1px no-repeat;\r\n    border-radius: 50%;\r\n    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--lp-ink) 70%, transparent);\r\n    background-clip: padding-box;\r\n}\r\n[data-workshop-letterpress] .lp-reg::after {\r\n    content: '';\r\n    position: absolute;\r\n    inset: 4px;\r\n    border-radius: 50%;\r\n    border: 1px solid var(--lp-ink);\r\n}\r\n[data-workshop-letterpress] .lp-reg-tl { left: 10px; top: 10px; }\r\n[data-workshop-letterpress] .lp-reg-tr { right: 10px; top: 10px; }\r\n[data-workshop-letterpress] .lp-reg-bl { left: 10px; bottom: 10px; }\r\n[data-workshop-letterpress] .lp-reg-br { right: 10px; bottom: 10px; }\r\n\r\n/* —— 页码 + 段落标签：左上角小号等宽字 —— */\r\n[data-workshop-letterpress] .lp-folio {\r\n    position: absolute;\r\n    left: 36px; top: 12px;\r\n    display: flex;\r\n    gap: 10px;\r\n    align-items: baseline;\r\n    font: 700 11px/1 ui-monospace, \"Cascadia Mono\", Consolas, monospace !important;\r\n    letter-spacing: 0.18em;\r\n    color: var(--lp-ink-dim);\r\n    pointer-events: none;\r\n}\r\n[data-workshop-letterpress] .lp-folio-no { color: var(--lp-accent); }\r\n[data-workshop-letterpress] .lp-folio-kind::before { content: '— '; opacity: 0.6; }\r\n\r\n/* —— 色标条：右上角 CMYK 校色块 —— */\r\n[data-workshop-letterpress] .lp-colorbar {\r\n    position: absolute;\r\n    right: 36px; top: 14px;\r\n    display: flex;\r\n    gap: 2px;\r\n    opacity: 0.55;\r\n    pointer-events: none;\r\n}\r\n[data-workshop-letterpress] .lp-colorbar i { width: 9px; height: 9px; display: block; }\r\n[data-workshop-letterpress] .lp-colorbar i:nth-child(1) { background: #00a0c6; }\r\n[data-workshop-letterpress] .lp-colorbar i:nth-child(2) { background: #d6247a; }\r\n[data-workshop-letterpress] .lp-colorbar i:nth-child(3) { background: #f2d230; }\r\n[data-workshop-letterpress] .lp-colorbar i:nth-child(4) { background: var(--lp-ink); }\r\n\r\n/* —— 钤印：右下角朱文方章，字取本页 hero 首字 —— */\r\n[data-workshop-letterpress] .lp-seal {\r\n    position: absolute;\r\n    right: 4.5%; bottom: 7%;\r\n    width: 1.05em; height: 1.05em;\r\n    font-size: 0.62em;\r\n    display: flex;\r\n    align-items: center;\r\n    justify-content: center;\r\n    font-weight: 900;\r\n    line-height: 1;\r\n    color: var(--lp-accent);\r\n    border: 0.08em solid var(--lp-accent);\r\n    border-radius: 0.1em;\r\n    rotate: -6deg;\r\n    opacity: 0.78;\r\n    mix-blend-mode: multiply;\r\n    pointer-events: none;\r\n    z-index: 2;\r\n}\r\n[data-workshop-letterpress] .lp-paper[data-ink=\"light\"] .lp-seal { mix-blend-mode: normal; opacity: 0.7; }\r\n[data-workshop-letterpress] .lp-seal:empty { display: none; }\r\n[data-workshop-letterpress] .lp-paper.is-active .lp-seal { animation: lp-seal-stamp 0.5s 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.3) both; }\r\n@keyframes lp-seal-stamp {\r\n    from { opacity: 0; transform: scale(1.8); }\r\n    to   { opacity: 0.78; transform: scale(1); }\r\n}\r\n\r\n/* —— 墨点：漏墨飞白 —— */\r\n[data-workshop-letterpress] .lp-specks { position: absolute; inset: 0; pointer-events: none; }\r\n[data-workshop-letterpress] .lp-specks i {\r\n    position: absolute;\r\n    display: block;\r\n    border-radius: 48% 52% 40% 60%;\r\n    background: var(--lp-ink);\r\n}\r\n\r\n/* —— 译文引线：一小段强调色铅条 —— */\r\n[data-workshop-letterpress] .lp-trans:not(:empty)::before {\r\n    content: '';\r\n    display: inline-block;\r\n    width: 1.8em;\r\n    height: 0.14em;\r\n    margin-right: 0.6em;\r\n    vertical-align: middle;\r\n    background: var(--lp-accent);\r\n    opacity: 0.85;\r\n}\r\n\r\n/* —— 纸页投影加一层纸边厚度（叠纸感）—— */\r\n[data-workshop-letterpress] .lp-paper.is-active {\r\n    box-shadow: 0 30px 80px rgba(0, 0, 0, 0.55), 6px 6px 0 -1px rgba(255, 255, 255, 0.04), 12px 12px 0 -2px rgba(255, 255, 255, 0.025);\r\n}\r\n\r\n\r\n[data-workshop-letterpress] {\r\n    position: absolute;\r\n    inset: 0;\r\n    overflow: hidden;\r\n    background: #0e0e10;\r\n}\r\n[data-workshop-letterpress] .visualizer-stage-letterpress {\r\n    width: 100%;\r\n    height: 100%;\r\n}\r\n\r\n\r\n[data-workshop-letterpress] .lp-fly {\r\n    position: fixed;\r\n    z-index: 9999;\r\n    display: flex;\r\n    align-items: center;\r\n    justify-content: center;\r\n    background: #1b1b1f;\r\n    color: #ffd166;\r\n    border: 1px solid rgba(255, 209, 102, 0.55);\r\n    border-radius: 2px;\r\n    box-shadow: 0 8px 20px rgba(0, 0, 0, 0.55);\r\n    font-weight: 900;\r\n    pointer-events: none;\r\n    will-change: transform;\r\n    transform-origin: center;\r\n}\r\n[data-workshop-letterpress] .lp-char.lp-printing {\r\n    opacity: 0 !important;\r\n}\r\n[data-workshop-letterpress] .lp-char.lp-keyword {\r\n    color: var(--lp-keyword-color) !important;\r\n}\r\n[data-workshop-letterpress] .lp-fly.lp-fly-landed {\r\n    box-shadow: 0 6px 16px rgba(0, 0, 0, 0.65);\r\n}\r\n[data-workshop-letterpress] .lp-char.lp-printed {\r\n    animation: lp-print-flash 0.38s ease-out;\r\n}\r\n@keyframes lp-print-flash {\r\n    0% { filter: brightness(2.4); }\r\n    100% { filter: none; }\r\n}\r\n\n[data-workshop-letterpress] .visualizer-stage-letterpress { --lp-main-size:calc(var(--lp-size-base,32px) * var(--lp-font-scale,1));font-family:var(--vis-font-family,sans-serif)!important; }\n[data-workshop-letterpress].lp-host-transparent, [data-workshop-letterpress].lp-host-transparent .visualizer-stage-letterpress {background:transparent;}\n[data-workshop-letterpress].lp-host-transparent .lp-case {opacity:.42;}\n[data-workshop-letterpress].lp-host-hide-text .lp-paper, [data-workshop-letterpress].lp-host-hide-text .lp-fly {visibility:hidden !important;}\n[data-workshop-letterpress].lp-host-hide-text .lp-sort {color:transparent!important;text-shadow:none!important;}\n[data-workshop-letterpress] .lp-fly {position:absolute;z-index:5;}\n[data-workshop-letterpress] .lp-mea {visibility:hidden!important;pointer-events:none!important;}\n[data-workshop-letterpress] .lp-folio, [data-workshop-letterpress] .lp-colorbar {max-width:70%;overflow:hidden;}\n[data-workshop-letterpress] .lp-paper {padding: min(4%,12px) min(5%,14px);}\n[data-workshop-letterpress] .lp-paper, [data-workshop-letterpress] .lp-giant, [data-workshop-letterpress] .lp-trans { overflow-wrap:anywhere; }\n[data-workshop-letterpress] .lp-char {white-space:pre-wrap;}\n";

// src/components/visualizer/workshop/thirdBatch/upstream/letterpress/stage.mjs
	const toAriaLines = (lines, translationMode = "translation") => (Array.isArray(lines) ? lines : []).map((line) => {
		const text = String(line.fullText || line.text || "");
		const start = Number.isFinite(line.startTime) ? line.startTime * 1e3 : (Number(line.t) || 0) * 1e3;
		const end = Number.isFinite(line.endTime) ? line.endTime * 1e3 : start + Math.max(.5, Number(line.dur) || 3) * 1e3;
		const words = Array.isArray(line.words) ? line.words.map((word) => {
			const ws = Number.isFinite(word.startTime) ? word.startTime : Number(word.start) || 0;
			const we = Number.isFinite(word.endTime) ? word.endTime : Number(word.end) || ws;
			return {
				text: String(word.text || ""),
				start: ws * 1e3,
				end: we * 1e3
			};
		}).filter((word) => word.text) : [];
		return {
			start,
			end,
			duration: Math.max(1, end - start),
			text,
			original: text,
			translation: String(translationMode === "romanization" ? line.romanization || "" : line.translation || ""),
			words
		};
	});
	var FoliumLetterpress = class extends LetterpressVisualizer {
		constructor(root, options = {}) {
			super(root, options);
			this._flyCount = 0;
			this._fontsReady = true;
			this._clockMs = 0;
			this._flights = [];
			this._lineGen = 0;
			this.keepPrinted = false;
			this.scatter = false;
			this._colorRanges = typeof options.colorRanges === "function" ? options.colorRanges : () => [];
		}
		onLineChange(activeIdx, line) {
			this._lineGen += 1;
			if (!this.keepPrinted) this.recallPrinted(false);
			super.onLineChange(activeIdx, line);
		}
		renderLine(line, slot) {
			super.renderLine(line, slot);
			this.applyKeywordColors(line);
		}
		applyKeywordColors(line) {
			const text = String(line.original || line.text || "");
			if (!text) return;
			const ranges = this._colorRanges(text) || [];
			if (!ranges.length) return;
			let offset = 0;
			for (const el of this.charEls) {
				const value = el.textContent || "";
				const startOffset = offset;
				const endOffset = offset + value.length;
				offset = endOffset;
				const range = ranges.find((item) => item.startOffset < endOffset && item.endOffset > startOffset);
				if (!range || !range.color) continue;
				el.style.setProperty("--lp-keyword-color", range.color);
				el.classList.add("lp-keyword");
			}
		}
		colorOf(item) {
			if (!item || !item.el) return "";
			return item.el.style.getPropertyValue("--lp-keyword-color").trim();
		}
		printChar(item, generation = this._lineGen, age = 0) {
			if (generation !== this._lineGen || this._flyCount >= 120 || this.still) return;
			const target = item.el, cells = this._caseMap?.get(item.firstCh) ?? [];
			const stageBounds = this.viewContainer.getBoundingClientRect(), safe = this.safe;
			const cell = (safe ? cells.find((c) => {
				const r = c.getBoundingClientRect();
				return r.left >= stageBounds.left + safe.left && r.right <= stageBounds.left + safe.left + safe.width && r.top >= stageBounds.top + safe.top && r.bottom <= stageBounds.top + safe.top + safe.height;
			}) : null) ?? cells[0];
			if (!target?.isConnected || !cell?.isConnected) return;
			const paper = target.closest(".lp-paper");
			if (!paper?.classList.contains("is-active")) return;
			const actual = cell.getBoundingClientRect(), bounds = stageBounds;
			const from = safe ? {
				width: actual.width,
				height: actual.height,
				left: Math.max(bounds.left + safe.left, Math.min(bounds.left + safe.left + safe.width - actual.width, actual.left)),
				top: Math.max(bounds.top + safe.top, Math.min(bounds.top + safe.top + safe.height - actual.height, actual.top))
			} : actual;
			const range = document.createRange();
			range.selectNodeContents(target);
			const measured = range.getBoundingClientRect();
			const to = measured.width >= 1 && measured.height >= 1 ? measured : target.getBoundingClientRect();
			if (from.width < 1 || from.height < 1 || to.width < 1 || to.height < 1) return;
			const label = String(target.textContent || "").trim() || item.firstCh;
			const fly = document.createElement("span");
			fly.className = "lp-fly";
			fly.textContent = label;
			Object.assign(fly.style, {
				position: "absolute",
				zIndex: "5",
				left: from.left - bounds.left + "px",
				top: from.top - bounds.top + "px",
				width: from.width + "px",
				height: from.height + "px",
				fontSize: Math.max(8, Math.min(34, from.height * .62 / Math.max(1, Math.sqrt([...label].length)))) + "px",
				fontFamily: getComputedStyle(this.viewContainer).fontFamily
			});
			const keywordColor = this.colorOf(item);
			if (keywordColor) {
				fly.style.color = keywordColor;
				fly.style.borderColor = keywordColor;
			}
			const index = this._charItems?.indexOf(item) ?? 0;
			const paperRect = paper.getBoundingClientRect();
			let centerX = to.left + to.width / 2, centerY = to.top + to.height / 2;
			if (this.scatter && paperRect.width > 40 && paperRect.height > 40) {
				const cols = 5, rows = Math.max(1, Math.ceil(this._charItems.length / cols));
				centerX = paperRect.left + paperRect.width * (.12 + .76 * ((index % cols + .5) / cols));
				centerY = paperRect.top + paperRect.height * (.2 + .6 * ((Math.floor(index / cols) + .5) / rows));
			}
			const dx = centerX - (from.left + from.width / 2), dy = centerY - (from.top + from.height / 2);
			const scale = Math.max(.25, Math.min(to.width / from.width, to.height / from.height));
			const rot = (index * 37 + generation * 13) % 17 - 8;
			const start = this._clockMs - Math.min(340, Math.max(0, age));
			this.viewContainer.appendChild(fly);
			target.classList.add("lp-printing");
			this._flights.push({
				fly,
				target,
				dx,
				dy,
				rot,
				scale,
				start,
				returnAt: null
			});
			this._flyCount++;
		}
		recallPrinted(immediately = true) {
			for (const f of this._flights) {
				f.target?.classList.remove("lp-printing");
				if (immediately) f.fly.remove();
				else f.returnAt ??= this._clockMs;
			}
			if (immediately) {
				this._flights = [];
				this._flyCount = 0;
			}
		}
		paintFlights(timeMs) {
			for (let i = this._flights.length - 1; i >= 0; i--) {
				const f = this._flights[i];
				const returning = f.returnAt != null;
				const a = returning ? Math.min(1, Math.max(0, (timeMs - f.returnAt) / 280)) : Math.min(1, Math.max(0, (timeMs - f.start) / 340));
				if (returning && a >= 1) {
					f.fly.remove();
					this._flights.splice(i, 1);
					continue;
				}
				const progress = returning ? 1 - a * a * (3 - 2 * a) : 1 - (1 - a) ** 3;
				f.fly.style.transform = `translate(${f.dx * progress}px,${f.dy * progress}px) rotate(${f.rot * progress}deg) scale(${1 + (f.scale - 1) * progress})`;
				f.fly.style.opacity = returning ? String(1 - a * .8) : "1";
				f.fly.classList.toggle("lp-fly-landed", !returning && a === 1);
			}
			this._flyCount = this._flights.length;
		}
		onUpdate(timeMs) {
			this._clockMs = timeMs;
			const items = this._charItems || [];
			const generation = this._lineGen;
			const before = items.map((item) => item.state);
			super.onUpdate(timeMs);
			for (let i = 0; i < items.length; i++) {
				const item = items[i];
				if (before[i] < 1 && item.state >= 1 && !item.isSpace && item.firstCh) this.printChar(item, generation, timeMs - item.s);
			}
			this.paintFlights(timeMs);
		}
		destroy() {
			this.recallPrinted(true);
			super.destroy();
		}
	};
	const mountLetterpress = (container, ctx, folium) => {
		const root = document.createElement("div");
		root.className = "lp-mod-root";
		root.dataset.workshopLetterpress = "true";
		container.append(root);
		const style = document.createElement("style");
		style.textContent = stylesheet;
		root.append(style);
		const colorRanges = (text) => folium.lyrics.buildWordColorRanges?.(text, ctx.getTheme().wordColors || []) ?? [];
		const viz = new FoliumLetterpress(root, { colorRanges });
		viz.init();
		let lyricKey = "", previousMode = "", previousScale = 0, previousTime = -Infinity;
		let display = ctx.getDisplay(), disposed = false;
		function refresh() {
			if (disposed) return;
			const settings = ctx.getSettings(), surface = ctx.getSurface(), theme = ctx.getTheme();
			display = ctx.getDisplay();
			const fontStack = folium.theme.resolveFontStack(theme);
			root.style.fontFamily = fontStack;
			root.style.setProperty("--vis-font-family", fontStack);
			root.style.setProperty("--app-font-family", fontStack);
			root.classList.toggle("lp-host-transparent", surface.transparent === true);
			root.classList.toggle("lp-host-hide-text", display.showText === false);
			const w = root.clientWidth || 1, h = root.clientHeight || 1, safe = surface.safeArea ?? {
				left: 0,
				top: 0,
				width: w,
				height: h
			};
			const x = Math.max(0, safe.left), y = Math.max(0, safe.top), sw = Math.max(1, Math.min(w - x, safe.width)), sh = Math.max(1, Math.min(h - y, safe.height));
			root.style.setProperty("--lp-safe-x", `${x}px`);
			root.style.setProperty("--lp-safe-y", `${y}px`);
			root.style.setProperty("--lp-safe-w", `${sw}px`);
			root.style.setProperty("--lp-safe-h", `${sh}px`);
			root.style.setProperty("--lp-size-base", `${Math.max(12, Math.min(92, sh * .16, surface.target === "rear" ? Math.max(24, sw * .065) : Math.max(26, sw * .046)))}px`);
			viz.safe = surface.target === "rear" ? {
				left: x,
				top: y,
				width: sw,
				height: sh
			} : null;
			const mode = display.subtitleContentMode === "romanization" ? "romanization" : "translation";
			const key = String(ctx.lyricDocumentKey ?? JSON.stringify(ctx.lines));
			if (key !== lyricKey || mode !== previousMode) {
				lyricKey = key;
				previousMode = mode;
				viz.recallPrinted(true);
				viz.setLyrics(toAriaLines(ctx.lines, mode), {});
			}
			const scale = (Number(settings.fontScale) || 1) * (Number(display.lyricsFontScale) || 1);
			const showTranslation = settings.showTranslation !== false && display.showSubtitleTranslation !== false;
			if (viz.keepPrinted && !settings.accumulate) viz.recallPrinted(true);
			if (viz.scatter !== !!settings.scatter) viz.recallPrinted(true);
			viz.still = !!ctx.staticMode;
			viz.keepPrinted = !!settings.accumulate;
			viz.scatter = !!settings.scatter;
			viz.onApplySettings({
				fontSize: scale,
				showTranslation
			});
			root.style.setProperty("--lp-font-scale", String(scale));
			for (const slot of viz.slots ?? []) slot._trans.style.display = showTranslation && slot._trans.textContent ? "" : "none";
			if (previousScale !== scale) {
				previousScale = scale;
				viz.handleResize();
			}
			if (viz.still || display.showText === false) viz.recallPrinted(true);
			if (!ctx.lines.length) root.classList.add("lp-host-hide-text");
		}
		const play = () => {
			if (disposed || display.showText === false || !ctx.lines.length) return;
			const time = ctx.lyricTime.get();
			if (time < previousTime - .05 || time - previousTime > 1) viz.recallPrinted(true);
			previousTime = time;
			viz._clockMs = time * 1e3;
			if (ctx.staticMode) {
				const i = Math.max(0, Math.min(viz.lines.length - 1, ctx.staticLineIndex ?? 0));
				const l = viz.lines[i];
				if (l) {
					viz.update(Math.max(l.start, l.end - 1) / 1e3);
					for (const s of viz.charEls) {
						s.classList.add("lp-sung");
						s.classList.remove("lp-active");
					}
				}
			} else viz.update(time);
		};
		refresh();
		ctx.onResize(() => {
			viz.recallPrinted(true);
			refresh();
			viz.handleResize();
			play();
		});
		ctx.onChange(() => {
			refresh();
			play();
		});
		ctx.onFrame(play);
		play();
		return () => {
			disposed = true;
			viz.destroy();
			root.remove();
		};
	};

// src/components/visualizer/workshop/thirdBatch/upstream/letterpress/client.mjs
	const settings = [
		{
			key: "fontScale",
			type: "number",
			label: {
				"zh-CN": "字号",
				"zh-TW": "字號",
				en: "Size",
				in: "Ukuran",
				vi: "Cỡ chữ"
			},
			description: {
				"zh-CN": "纸页主字的缩放倍数。",
				"zh-TW": "紙頁主字的縮放倍數。",
				en: "Scale of the paper text.",
				in: "Skala teks utama di halaman.",
				vi: "Tỉ lệ chữ chính trên trang."
			},
			min: .7,
			max: 1.6,
			step: .05,
			defaultValue: 1
		},
		{
			key: "showTranslation",
			type: "boolean",
			label: {
				"zh-CN": "显示翻译",
				"zh-TW": "顯示翻譯",
				en: "Show translation",
				in: "Tampilkan terjemahan",
				vi: "Hiện bản dịch"
			},
			description: {
				"zh-CN": "在正文下方显示翻译行。",
				"zh-TW": "在內文下方顯示翻譯行。",
				en: "Show the translation under the main lyric.",
				in: "Tampilkan baris terjemahan di bawah lirik utama.",
				vi: "Hiện dòng dịch dưới lời chính."
			},
			defaultValue: true
		},
		{
			key: "accumulate",
			type: "boolean",
			label: {
				"zh-CN": "累积字模",
				"zh-TW": "累積字模",
				en: "Keep printed type",
				in: "Simpan huruf",
				vi: "Giữ con chữ"
			},
			description: {
				"zh-CN": "换句时不清空上一句的字模，新的字模继续叠加上去。",
				"zh-TW": "換句時不清空上一句的字模，新的字模繼續疊加上去。",
				en: "Keep the previous line's printed type on the paper and keep stacking the next line on top.",
				in: "Saat ganti baris, blok lama tetap ada dan blok baru menumpuk di atasnya.",
				vi: "Khi đổi dòng, khối cũ vẫn còn và khối mới chồng lên trên."
			},
			defaultValue: false
		},
		{
			key: "scatter",
			type: "boolean",
			label: {
				"zh-CN": "字模散列",
				"zh-TW": "字模雜湊",
				en: "Scatter type",
				in: "Huruf tersebar",
				vi: "Con chữ rải rác"
			},
			description: {
				"zh-CN": "打开后字模散在纸面字盘格里；关闭时严格落在对应字符上。",
				"zh-TW": "開啟後字模散在紙面字盤格里；關閉時嚴格落在對應字元上。",
				en: "When on, the type is scattered across the paper tray; when off, each block lands exactly on its character.",
				in: "Saat aktif, huruf tersebar di baki kertas; saat mati, tiap blok tepat di karakternya.",
				vi: "Khi bật, con chữ rải rác trên khay giấy; khi tắt, mỗi khối nằm đúng ký tự."
			},
			defaultValue: false
		}
	];
	/** @param {import('../../mods/folium').FoliumClientApi} folium */
	function activate(folium) {
		folium.registries.visualizers.register({
			id: "letterpress",
			label: {
				"zh-CN": "活字印刷",
				"zh-TW": "活字印刷",
				en: "Letterpress",
				in: "Cetak timah",
				vi: "In chữ rời"
			},
			order: 62,
			mount: (container, ctx) => mountLetterpress(container, ctx, folium),
			settings
		});
	}

exports.default = activate;
return exports;
})({});
return ReviewedStage.default;
}
