// SPDX-License-Identifier: AGPL-3.0
// https://cnb.cool/ai-zoomer/fork-from/folia @ a75b8f18f6a9f2f17e5538fc3797a7e43bedd3cd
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
//#region src/components/visualizer/workshop/thirdBatch/upstream/cinerama/cineramaRandom.mjs
	const hashCineramaSeed = (value) => {
		let hash = 2166136261;
		const text = String(value);
		for (let index = 0; index < text.length; index += 1) {
			hash ^= text.charCodeAt(index);
			hash = Math.imul(hash, 16777619);
		}
		return hash >>> 0;
	};
	const mixCineramaSeed = (seed, salt) => Math.imul((Math.trunc(seed) ^ salt) >>> 0, 2654435761) >>> 0;
	const cineramaHash01 = (seed, index, salt) => mixCineramaSeed(seed + Math.imul(index + 1, 97), salt) / 4294967296;
	const chooseCineramaWithoutRepeat = (choices, seed, previous) => {
		if (!choices || choices.length === 0) return null;
		if (choices.length === 1) return choices[0];
		const start = hashCineramaSeed(seed) % choices.length;
		for (let offset = 0; offset < choices.length; offset += 1) {
			const candidate = choices[(start + offset) % choices.length];
			if (candidate !== previous) return candidate;
		}
		return choices[start];
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cinerama/cineramaSplit.mjs
	const CINERAMA_SPLIT_KINDS = [
		"whole",
		"word",
		"clause",
		"grapheme",
		"half"
	];
	const CLAUSE_BREAK = /[，,。、；;：:！!？?…—~\n]/;
	const MAX_GRAPHEME_UNITS = 32;
	const resolveCineramaLineWindow = (line) => {
		const startTime = Number.isFinite(line?.startTime) ? line.startTime : 0;
		const hinted = line?.renderHints?.renderEndTime;
		const fallback = Number.isFinite(line?.endTime) ? line.endTime : startTime;
		const endTime = Number.isFinite(hinted) && hinted > startTime ? hinted : fallback;
		return {
			startTime,
			endTime: Math.max(startTime + .001, endTime)
		};
	};
	const segmentGraphemes = (text) => {
		if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
			const segmenter = new Intl.Segmenter(void 0, { granularity: "grapheme" });
			return Array.from(segmenter.segment(text), (item) => item.segment);
		}
		return Array.from(text);
	};
	const WORD_LIKE = /[\p{L}\p{N}]/u;
	const segmentCineramaWords = (line) => {
		const text = line?.fullText ?? "";
		if (!text.trim()) return [];
		const saved = Array.isArray(line?.wordSegments) && line.wordSegments.length > 0 ? line.wordSegments : null;
		const parts = saved && saved.join("") === text ? saved : segmentWords(text);
		const words = [];
		parts.forEach((part) => {
			if (!part) return;
			if (WORD_LIKE.test(part)) {
				words.push(part);
				return;
			}
			const trimmed = part.trim();
			if (!trimmed) {
				if (words.length > 0) words[words.length - 1] += part;
				return;
			}
			if (words.length > 0) words[words.length - 1] += trimmed;
			else words.push(trimmed);
		});
		return words.filter((word) => word.trim().length > 0);
	};
	const segmentWords = (text) => {
		if (typeof Intl !== "undefined" && typeof Intl.Segmenter === "function") {
			const segmenter = new Intl.Segmenter(void 0, { granularity: "word" });
			return Array.from(segmenter.segment(text), (item) => item.segment);
		}
		return text.split(/(\s+)/u).filter(Boolean);
	};
	const splitKeepingDelimiters = (text, pattern) => {
		const parts = [];
		const regex = new RegExp(pattern.source, "gu");
		let cursor = 0;
		let match = regex.exec(text);
		while (match) {
			if (match.index > cursor) parts.push(text.slice(cursor, match.index));
			parts.push(match[0]);
			cursor = match.index + match[0].length;
			match = regex.exec(text);
		}
		if (cursor < text.length) parts.push(text.slice(cursor));
		return parts.filter((part) => part.length > 0);
	};
	const splitBalanced = (text, count) => {
		if (count < 2) return [text];
		const isBreak = (char) => /\s/u.test(char) || CLAUSE_BREAK.test(char);
		const cuts = [];
		for (let step = 1; step < count; step += 1) {
			const target = Math.round(text.length * step / count);
			let best = -1;
			for (let offset = 0; offset <= 6; offset += 1) {
				if (isBreak(text[target + offset])) {
					best = target + offset;
					break;
				}
				if (isBreak(text[target - offset])) {
					best = target - offset;
					break;
				}
			}
			const cut = best > 0 ? best + 1 : target;
			if (cut > (cuts.at(-1) ?? 0) && cut < text.length) cuts.push(cut);
		}
		const parts = [];
		let cursor = 0;
		cuts.forEach((cut) => {
			parts.push(text.slice(cursor, cut));
			cursor = cut;
		});
		parts.push(text.slice(cursor));
		return parts.filter((part) => part.length > 0);
	};
	const partsForKind = (text, kind, line) => {
		if (kind === "word") {
			if (Array.isArray(line?.wordSegments) && line.wordSegments.length > 0) return line.wordSegments;
			return segmentWords(text);
		}
		if (kind === "clause") return splitKeepingDelimiters(text, CLAUSE_BREAK);
		if (kind === "grapheme") return segmentGraphemes(text);
		if (kind === "half") return splitBalanced(text, segmentGraphemes(text).length > 16 ? 3 : 2);
		return [text];
	};
	const CINERAMA_SPLIT_SUPPORT = {
		whole: () => true,
		word: (text) => segmentWords(text).length > 1,
		clause: (text) => CLAUSE_BREAK.test(text),
		grapheme: (text) => {
			const count = segmentGraphemes(text).length;
			return count > 1 && count <= MAX_GRAPHEME_UNITS;
		},
		half: (text) => segmentGraphemes(text).length >= 6
	};
	const supportsCineramaSplit = (kind, text) => Boolean(CINERAMA_SPLIT_SUPPORT[kind]?.(text ?? ""));
	const pickCineramaSplitKind = (line, seed, previous) => {
		const text = line?.fullText ?? "";
		const supported = CINERAMA_SPLIT_KINDS.filter((kind) => supportsCineramaSplit(kind, text));
		return chooseCineramaWithoutRepeat(supported, seed, previous) ?? "whole";
	};
	const REVEAL_FLOOR_RATIO = .3;
	const resolveCineramaRevealWindow = (line, window) => {
		const start = window.startTime;
		const span = Math.max(.001, window.endTime - window.startTime);
		const words = Array.isArray(line?.words) ? line.words : [];
		let lastWordEnd = null;
		for (let index = words.length - 1; index >= 0; index -= 1) {
			const end = Number(words[index]?.endTime);
			if (Number.isFinite(end)) {
				lastWordEnd = end;
				break;
			}
		}
		const authored = Number.isFinite(line?.endTime) ? line.endTime : window.endTime;
		const sung = lastWordEnd !== null ? lastWordEnd : authored;
		const end = Math.min(window.endTime, Math.max(sung, start + span * REVEAL_FLOOR_RATIO));
		return {
			startTime: start,
			endTime: Math.max(end, start + .001)
		};
	};
	const findGraphemeSequence = (source, target, fromIndex) => {
		if (target.length === 0) return fromIndex;
		for (let index = fromIndex; index <= source.length - target.length; index += 1) {
			let matched = true;
			for (let targetIndex = 0; targetIndex < target.length; targetIndex += 1) if (source[index + targetIndex] !== target[targetIndex]) {
				matched = false;
				break;
			}
			if (matched) return index;
		}
		return -1;
	};
	const evenGraphemeTimings = (graphemes, startTime, endTime) => {
		const unit = Math.max(0, endTime - startTime) / Math.max(1, graphemes.length);
		return graphemes.map((char, index) => ({
			char,
			startTime: startTime + unit * index,
			endTime: index === graphemes.length - 1 ? endTime : startTime + unit * (index + 1)
		}));
	};
	const buildCineramaGraphemeTimeline = (line, window) => {
		const graphemes = segmentGraphemes(line?.fullText ?? "");
		if (graphemes.length === 0) return [];
		const reveal = resolveCineramaRevealWindow(line, window);
		const words = (Array.isArray(line?.words) ? line.words : []).filter((word) => Number.isFinite(Number(word?.startTime)) && Number.isFinite(Number(word?.endTime)));
		if (words.length === 0) return evenGraphemeTimings(graphemes, reveal.startTime, reveal.endTime);
		const clampTime = (value) => Math.min(window.endTime, Math.max(window.startTime, value));
		const timeline = new Array(graphemes.length);
		let cursor = 0;
		let lastEnd = reveal.startTime;
		words.forEach((word) => {
			const wordGraphemes = segmentGraphemes(String(word.text ?? ""));
			if (wordGraphemes.length === 0) return;
			const wordStart = clampTime(Number(word.startTime));
			const wordEnd = clampTime(Number(word.endTime));
			const matched = findGraphemeSequence(graphemes, wordGraphemes, cursor);
			const start = matched >= 0 ? matched : cursor;
			const end = Math.min(start + wordGraphemes.length, graphemes.length);
			for (let index = cursor; index < start; index += 1) timeline[index] = {
				char: graphemes[index],
				startTime: wordStart,
				endTime: wordStart
			};
			const timings = evenGraphemeTimings(wordGraphemes, wordStart, wordEnd);
			for (let index = start; index < end; index += 1) {
				const timing = timings[index - start];
				if (timing) timeline[index] = {
					char: graphemes[index],
					startTime: timing.startTime,
					endTime: timing.endTime
				};
			}
			lastEnd = Math.max(lastEnd, wordEnd);
			cursor = Math.max(cursor, end);
		});
		for (let index = 0; index < graphemes.length; index += 1) if (!timeline[index]) timeline[index] = {
			char: graphemes[index],
			startTime: lastEnd,
			endTime: lastEnd
		};
		let previousEnd = reveal.startTime;
		const retimed = timeline.map((entry) => {
			if (entry.endTime > entry.startTime) {
				previousEnd = entry.endTime;
				return entry;
			}
			const at = Math.max(reveal.startTime, previousEnd);
			return {
				...entry,
				startTime: at,
				endTime: at
			};
		});
		let previousStart = window.startTime;
		return retimed.map((entry) => {
			const start = Math.min(window.endTime, Math.max(entry.startTime, previousStart));
			previousStart = start;
			return {
				...entry,
				startTime: start,
				endTime: Math.min(window.endTime, Math.max(entry.endTime, start))
			};
		});
	};
	const evenUnits = (parts, from, to) => {
		const span = Math.max(.001, to - from);
		return parts.map((part, index) => ({
			index,
			text: part,
			startTime: from + span * index / parts.length,
			endTime: from + span * (index + 1) / parts.length
		}));
	};
	const resolveCineramaSegmentSpans = (parts, line, window = resolveCineramaLineWindow(line)) => {
		if (!Array.isArray(parts) || parts.length === 0) return null;
		const graphemes = segmentGraphemes(line?.fullText ?? "");
		if (graphemes.length === 0) return null;
		const timeline = buildCineramaGraphemeTimeline(line, window);
		const spans = [];
		let cursor = 0;
		for (const part of parts) {
			const chars = segmentGraphemes(part);
			let start = Number.POSITIVE_INFINITY;
			let end = Number.NEGATIVE_INFINITY;
			for (const char of chars) {
				while (cursor < graphemes.length && graphemes[cursor] !== char && graphemes[cursor].trim() === "") cursor += 1;
				const timing = timeline[Math.min(cursor, graphemes.length - 1)];
				if (timing) {
					start = Math.min(start, timing.startTime);
					end = Math.max(end, timing.endTime);
				}
				cursor += 1;
			}
			if (!Number.isFinite(start) || !Number.isFinite(end)) {
				const at = timeline[Math.min(cursor, graphemes.length - 1)]?.startTime ?? 0;
				spans.push({
					startTime: at,
					endTime: at
				});
				continue;
			}
			spans.push({
				startTime: start,
				endTime: Math.max(end, start)
			});
		}
		return spans;
	};
	const buildCineramaUnits = (line, kind) => {
		const text = line?.fullText ?? "";
		if (!text) return [];
		const window = resolveCineramaLineWindow(line);
		const reveal = resolveCineramaRevealWindow(line, window);
		const parts = partsForKind(text, kind, line);
		const graphemes = segmentGraphemes(text);
		const timeline = buildCineramaGraphemeTimeline(line, window);
		if (parts.join("") !== text || timeline.length !== graphemes.length) return evenUnits(parts, reveal.startTime, reveal.endTime);
		const units = [];
		let cursor = 0;
		parts.forEach((part) => {
			const size = segmentGraphemes(part).length;
			const slice = timeline.slice(cursor, cursor + size);
			cursor += size;
			if (slice.length === 0) return;
			let start = Number.POSITIVE_INFINITY;
			let end = Number.NEGATIVE_INFINITY;
			slice.forEach((entry) => {
				start = Math.min(start, entry.startTime);
				end = Math.max(end, entry.endTime);
			});
			if (!Number.isFinite(start) || !Number.isFinite(end)) return;
			units.push({
				index: units.length,
				text: part,
				startTime: start,
				endTime: Math.max(end, start + .001)
			});
		});
		return units.length > 0 ? units : evenUnits(parts, reveal.startTime, reveal.endTime);
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cinerama/cineramaOptions.mjs
	const clamp$2 = (value, low, high) => Math.min(high, Math.max(low, value));
	const CINERAMA_STYLE_WEIGHT_FIELDS = {
		"hero-type": "heroWeight",
		"small-type": "smallWeight",
		"ribbon-collage": "ribbonWeight"
	};
	const CINERAMA_STYLE_WEIGHT_KEYS = Object.values(CINERAMA_STYLE_WEIGHT_FIELDS);
	const CINERAMA_LAYOUT_WEIGHT_FIELDS = {
		early: "layoutEarlyWeight",
		letterbox: "layoutLetterboxWeight"
	};
	const CINERAMA_LAYOUT_WEIGHT_KEYS = Object.values(CINERAMA_LAYOUT_WEIGHT_FIELDS);
	const CINERAMA_LAYOUT_WEIGHT_GROUPS = {
		"center-stage": "center",
		"upper-third": "early",
		"lower-third": "early",
		"left-band": "early",
		"right-band": "early",
		"letterbox-wide": "letterbox"
	};
	const CINERAMA_LAYOUT_KIND_ORDER = Object.keys(CINERAMA_LAYOUT_WEIGHT_GROUPS);
	const CINERAMA_STYLE_KINDS = Object.keys(CINERAMA_STYLE_WEIGHT_FIELDS);
	const CINERAMA_MARQUEE_VALUES = [
		"off",
		"auto",
		"bands",
		"frame"
	];
	const CINERAMA_MARQUEE_FILL_VALUES = ["none", "tint"];
	const CINERAMA_MARQUEE_FILL_COLOR_VALUES = ["accent", "secondary"];
	const CINERAMA_MARQUEE_EDGE_VALUES = [
		"none",
		"solid",
		"glow"
	];
	const CINERAMA_MARQUEE_EDGE_COLOR_VALUES = [
		"auto",
		"accent",
		"secondary"
	];
	const CINERAMA_MARQUEE_EDGE_SIDES_VALUES = ["inner", "both"];
	const LEGACY_MARQUEE_FILL = {
		none: {
			fill: "none",
			edge: "none"
		},
		stroke: {
			fill: "none",
			edge: "solid"
		},
		fill: {
			fill: "tint",
			edge: "solid"
		}
	};
	const CINERAMA_HERO_FILL_AXIS_VALUES = [
		"both",
		"x",
		"y"
	];
	const DEFAULTS = {
		heroWeight: .4,
		smallWeight: .2,
		ribbonWeight: .4,
		heroScale: 1,
		smallScale: 1,
		heroChunkChance: .55,
		unitStagger: .6,
		marquee: "auto",
		marqueeFill: "none",
		marqueeFillColor: "accent",
		marqueeEdge: "glow",
		marqueeEdgeColor: "auto",
		marqueeEdgeSides: "inner",
		marqueeGlow: .3,
		marqueeTextGlow: .2,
		marqueeSpeed: 1,
		marqueeBandPct: 12,
		marqueeFontRatio: .55,
		marqueeTitleChance: .25,
		layoutEarlyWeight: 1,
		layoutLetterboxWeight: .5,
		italicChance: .35,
		fillChance: 1,
		fontScale: 1,
		letterSpacing: 1,
		lineHeight: 1,
		heroMotion: 1,
		heroFillAxis: "both",
		marqueeEdgeDrift: 0,
		ribbonCount: 6,
		ribbonAngle: 1,
		ribbonDrift: 1,
		viewportAspect: 16 / 9
	};
	const RANGES = {
		heroWeight: {
			min: 0,
			max: 1
		},
		smallWeight: {
			min: 0,
			max: 1
		},
		ribbonWeight: {
			min: 0,
			max: 1
		},
		heroScale: {
			min: .6,
			max: 1.4
		},
		smallScale: {
			min: .6,
			max: 1.4
		},
		heroChunkChance: {
			min: 0,
			max: 1
		},
		unitStagger: {
			min: .4,
			max: 2
		},
		marqueeSpeed: {
			min: .2,
			max: 3
		},
		marqueeGlow: {
			min: 0,
			max: 1.5
		},
		marqueeTextGlow: {
			min: 0,
			max: 2
		},
		marqueeBandPct: {
			min: 6,
			max: 20
		},
		marqueeFontRatio: {
			min: .3,
			max: .8
		},
		marqueeTitleChance: {
			min: 0,
			max: 1
		},
		layoutEarlyWeight: {
			min: 0,
			max: 1
		},
		layoutLetterboxWeight: {
			min: 0,
			max: 1
		},
		italicChance: {
			min: 0,
			max: 1
		},
		fillChance: {
			min: 0,
			max: 1
		},
		fontScale: {
			min: .8,
			max: 1.3
		},
		letterSpacing: {
			min: .6,
			max: 1.6
		},
		lineHeight: {
			min: .85,
			max: 1.25
		},
		heroMotion: {
			min: 0,
			max: 1.5
		},
		marqueeEdgeDrift: {
			min: 0,
			max: 3
		},
		ribbonCount: {
			min: 3,
			max: 9
		},
		ribbonAngle: {
			min: .4,
			max: 1.4
		},
		ribbonDrift: {
			min: 0,
			max: 3
		}
	};
	const CINERAMA_MARQUEE_FILL_DEFAULT = DEFAULTS.marqueeFill;
	const CINERAMA_MARQUEE_EDGE_DEFAULT = DEFAULTS.marqueeEdge;
	const CINERAMA_MARQUEE_GLOW_DEFAULT = DEFAULTS.marqueeGlow;
	const CINERAMA_MARQUEE_TEXT_GLOW_DEFAULT = DEFAULTS.marqueeTextGlow;
	const ENUMS = {
		marquee: CINERAMA_MARQUEE_VALUES,
		marqueeFill: CINERAMA_MARQUEE_FILL_VALUES,
		marqueeFillColor: CINERAMA_MARQUEE_FILL_COLOR_VALUES,
		marqueeEdge: CINERAMA_MARQUEE_EDGE_VALUES,
		marqueeEdgeColor: CINERAMA_MARQUEE_EDGE_COLOR_VALUES,
		marqueeEdgeSides: CINERAMA_MARQUEE_EDGE_SIDES_VALUES,
		heroFillAxis: CINERAMA_HERO_FILL_AXIS_VALUES
	};
	const numberOr = (value, fallback, key) => {
		const parsed = Number(value);
		if (!Number.isFinite(parsed)) return fallback;
		const range = RANGES[key];
		return range ? clamp$2(parsed, range.min, range.max) : parsed;
	};
	const enumOr = (value, fallback, key) => typeof value === "string" && ENUMS[key].includes(value) ? value : fallback;
	const resolveCineramaOptions = (settings, modulation) => {
		const base = settings ?? {};
		const live = modulation ?? {};
		const resolved = { ...DEFAULTS };
		resolved.marquee = enumOr(live.marquee !== void 0 ? live.marquee : base.marquee, DEFAULTS.marquee, "marquee");
		const rawFill = live.marqueeFill !== void 0 ? live.marqueeFill : base.marqueeFill;
		const legacy = typeof rawFill === "string" && rawFill in LEGACY_MARQUEE_FILL ? LEGACY_MARQUEE_FILL[rawFill] : null;
		resolved.marqueeFill = enumOr(legacy ? legacy.fill : rawFill, DEFAULTS.marqueeFill, "marqueeFill");
		const rawEdge = [live.marqueeEdge, base.marqueeEdge].find((value) => value !== void 0 && value !== null && value !== "");
		resolved.marqueeEdge = rawEdge === void 0 ? legacy ? legacy.edge : DEFAULTS.marqueeEdge : enumOr(rawEdge, DEFAULTS.marqueeEdge, "marqueeEdge");
		[
			"marqueeFillColor",
			"marqueeEdgeColor",
			"marqueeEdgeSides"
		].forEach((key) => {
			const given = [live[key], base[key]].find((value) => value !== void 0 && value !== null && value !== "");
			resolved[key] = enumOr(given, DEFAULTS[key], key);
		});
		Object.keys(RANGES).forEach((key) => {
			const given = [live[key], base[key]].find((value) => value !== void 0 && value !== null && value !== "");
			resolved[key] = numberOr(given, DEFAULTS[key], key);
		});
		resolved.ribbonCount = Math.round(resolved.ribbonCount);
		resolved.viewportAspect = Number.isFinite(live.viewportAspect) && live.viewportAspect > .2 ? live.viewportAspect : Number.isFinite(base.viewportAspect) && base.viewportAspect > .2 ? base.viewportAspect : DEFAULTS.viewportAspect;
		const rawMetrics = live.stageMetrics !== void 0 ? live.stageMetrics : base.stageMetrics;
		resolved.stageMetrics = rawMetrics && typeof rawMetrics === "object" ? rawMetrics : null;
		return resolved;
	};
	const resolveCineramaBandPct = (options) => clamp$2(numberOr(options?.marqueeBandPct, DEFAULTS.marqueeBandPct, "marqueeBandPct"), 6, 20);
	const resolveCineramaBandFontCq = (options) => resolveCineramaBandPct(options) * clamp$2(numberOr(options?.marqueeFontRatio, DEFAULTS.marqueeFontRatio, "marqueeFontRatio"), .3, .8);
	const cineramaStyleWeights = (options) => Object.fromEntries(Object.entries(CINERAMA_STYLE_WEIGHT_FIELDS).map(([kind, key]) => {
		const value = Number(options?.[key]);
		return [kind, Number.isFinite(value) ? clamp$2(value, 0, 1) : DEFAULTS[key]];
	}));
	const cineramaLayoutWeights = (options) => Object.fromEntries(Object.entries(CINERAMA_LAYOUT_WEIGHT_FIELDS).map(([group, key]) => {
		const value = Number(options?.[key]);
		return [group, Number.isFinite(value) ? clamp$2(value, 0, 1) : DEFAULTS[key]];
	}));
	const cineramaStyleWeightSignature = (options) => [...Object.values(cineramaStyleWeights(options)), ...Object.values(cineramaLayoutWeights(options))].map((weight) => weight.toFixed(3)).join("|");
	const cineramaStructureSignature = (options) => [
		...CINERAMA_STYLE_WEIGHT_KEYS.map((key) => options[key]),
		options.marquee,
		options.italicChance,
		options.fillChance,
		options.fontScale,
		options.letterSpacing,
		options.lineHeight,
		options.heroMotion,
		options.heroFillAxis,
		options.marqueeFill,
		options.marqueeFillColor,
		options.marqueeEdge,
		options.marqueeEdgeColor,
		options.marqueeEdgeSides,
		Number(options.marqueeGlow ?? 0).toFixed(2),
		Number(options.marqueeTextGlow ?? 0).toFixed(2),
		options.marqueeBandPct,
		options.marqueeFontRatio,
		options.marqueeTitleChance,
		options.heroScale,
		options.smallScale,
		options.heroChunkChance,
		options.ribbonCount,
		options.ribbonAngle,
		(Number(options.viewportAspect) || 0).toFixed(2)
	].join("|");

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cinerama/cineramaLayout.mjs
	const CINERAMA_LAYOUT_KINDS = CINERAMA_LAYOUT_KIND_ORDER;
	const CINERAMA_LAYOUT_TABLE = {
		"center-stage": {
			alignItems: "center",
			justifyContent: "center",
			textAlign: "center",
			padX: .07,
			padY: .08,
			fontScale: 1,
			tracking: "0.02em",
			lineHeight: 1.08,
			maxWidthRatio: .88
		},
		"upper-third": {
			alignItems: "flex-start",
			justifyContent: "center",
			textAlign: "center",
			padX: .08,
			padY: .1,
			fontScale: .9,
			tracking: "0.03em",
			lineHeight: 1.12,
			maxWidthRatio: .84
		},
		"lower-third": {
			alignItems: "flex-end",
			justifyContent: "center",
			textAlign: "center",
			padX: .08,
			padY: .1,
			fontScale: .9,
			tracking: "0.03em",
			lineHeight: 1.3,
			maxWidthRatio: .84
		},
		"left-band": {
			alignItems: "center",
			justifyContent: "flex-start",
			textAlign: "left",
			padX: .09,
			padY: .08,
			fontScale: .86,
			tracking: "0.015em",
			lineHeight: 1.16,
			maxWidthRatio: .72
		},
		"right-band": {
			alignItems: "center",
			justifyContent: "flex-end",
			textAlign: "right",
			padX: .09,
			padY: .08,
			fontScale: .86,
			tracking: "0.015em",
			lineHeight: 1.16,
			maxWidthRatio: .72
		},
		"letterbox-wide": {
			alignItems: "flex-end",
			justifyContent: "center",
			textAlign: "center",
			padX: .06,
			padY: .16,
			fontScale: 1.12,
			tracking: "0.06em",
			lineHeight: 1.1,
			maxWidthRatio: .92
		}
	};
	const resolveCineramaLayout = (kind) => CINERAMA_LAYOUT_TABLE[kind] ?? CINERAMA_LAYOUT_TABLE["center-stage"];
	const pickCineramaLayoutKind = (seed, previous, weights = null) => {
		const weightOf = (kind) => {
			const group = CINERAMA_LAYOUT_WEIGHT_GROUPS[kind];
			if (group === "center") return 1;
			const given = Number(weights?.[group]);
			return Number.isFinite(given) ? Math.min(1, Math.max(0, given)) : 0;
		};
		const pool = CINERAMA_LAYOUT_KINDS.map((kind) => ({
			kind,
			weight: weightOf(kind)
		})).filter((entry) => entry.weight > 0);
		if (pool.length === 0) return "center-stage";
		const pick = (entries) => {
			const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
			if (!(total > 0)) return null;
			let roll = cineramaHash01(seed, 0, 401) * total;
			for (const entry of entries) {
				roll -= entry.weight;
				if (roll < 0) return entry.kind;
			}
			return entries[entries.length - 1].kind;
		};
		const picked = pick(pool);
		if (!picked || !previous || picked !== previous) return picked ?? "center-stage";
		return pick(pool.filter((entry) => entry.kind !== previous)) ?? picked;
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cinerama/cineramaTransition.mjs
	const CINERAMA_TRANSITION_POOL = ["dissolve"];
	const TRANSITION_MIN_SEC = .14;
	const TRANSITION_MAX_SEC = .28;
	const TRANSITION_RATIO = .22;
	const TRANSITION_GAP_SEC = .6;
	const clamp01 = (value) => Math.min(1, Math.max(0, value));
	const smoothstep$1 = (value) => {
		const t = clamp01(value);
		return t * t * (3 - 2 * t);
	};
	const isCineramaTransitionAdjacent = (plan, next) => {
		if (!plan || !next) return false;
		return next.startTime - plan.window.endTime <= TRANSITION_GAP_SEC;
	};
	const resolveCineramaTransitionDuration = (plan, next) => {
		const span = Math.max(.001, (next?.startTime ?? plan.window.endTime) - plan.window.startTime);
		return Math.min(TRANSITION_MAX_SEC, Math.max(TRANSITION_MIN_SEC, span * TRANSITION_RATIO));
	};
	const RELAY_MIN_SEC = .22;
	const RELAY_MAX_SEC = .42;
	const RELAY_RATIO = .3;
	const resolveCineramaRelayDuration = (plan, next) => {
		const span = Math.max(.001, (next?.startTime ?? plan.window.endTime) - plan.window.startTime);
		return Math.min(RELAY_MAX_SEC, Math.max(RELAY_MIN_SEC, span * RELAY_RATIO));
	};
	const resolveCineramaTransitionFrame = (kind, amount, seed = 0) => {
		const presence = clamp01(amount);
		const away = 1 - presence;
		let frame;
		if (kind === "fast-blur") frame = {
			opacity: 1 - away * .82,
			x: 0,
			y: 0,
			scale: 1,
			blur: away * 14,
			clip: null
		};
		else if (kind === "press-glitch") {
			const step = Math.floor(away * 6);
			const jitter = cineramaHash01(seed, step, 31) - .5;
			frame = {
				opacity: away > .86 ? 0 : 1 - away * .5,
				x: jitter * away * .06,
				y: 0,
				scale: 1,
				blur: away * 1.2,
				clip: null
			};
		} else if (kind === "pull-back") frame = {
			opacity: 1 - away * .72,
			x: 0,
			y: 0,
			scale: 1 - away * .08,
			blur: 0,
			clip: null
		};
		else if (kind === "wipe-out") frame = {
			opacity: 1,
			x: 0,
			y: 0,
			scale: 1,
			blur: 0,
			clip: `inset(0 0 ${(away * 100).toFixed(2)}% 0)`
		};
		else frame = {
			opacity: presence,
			x: 0,
			y: 0,
			scale: 1 - away * .03,
			blur: 0,
			clip: null
		};
		const tail = 1 - clamp01((away - .85) / .15);
		return {
			...frame,
			opacity: frame.opacity * tail
		};
	};
	const resolveCineramaTransitionExitFrame = (kind, progress, seed = 0) => resolveCineramaTransitionFrame(kind, 1 - smoothstep$1(progress), seed);
	const resolveCineramaTransitionEnterFrame = (kind, progress, seed = 0) => resolveCineramaTransitionFrame(kind, smoothstep$1(progress), seed);
	const resolveCineramaBandExitPresence = (progress) => 1 - smoothstep$1(clamp01(progress) * 2);
	const resolveCineramaBandEnterPresence = (progress) => smoothstep$1(clamp01(progress) * 2 - 1);
	const pickCineramaTransitionKind = (seed, previous) => chooseCineramaWithoutRepeat(CINERAMA_TRANSITION_POOL, seed, previous) ?? "dissolve";
	const resolveCineramaHandoff = (elapsed, duration, incomingPresence) => {
		const ready = incomingPresence >= .18;
		const nominal = clamp01(elapsed / Math.max(.001, duration));
		return {
			complete: elapsed >= duration && ready,
			progress: ready ? nominal : Math.min(nominal, .5)
		};
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cinerama/cineramaTreatment.mjs
	const RIBBON_ANGLE_POOL = [
		-54,
		-42,
		-32,
		-23,
		-13,
		12,
		21,
		31,
		41,
		53
	];
	const HERO_CHUNK_SCALE_POOL = [
		.95,
		1,
		1.05
	];
	const HERO_BASE_TRACK_EM = .01;
	const HERO_SPREAD_SCALE_TO = 1.3;
	const HERO_SPREAD_TRACK_EM = .15;
	const HERO_STILL_MOTION = {
		scaleFrom: 1,
		scaleTo: 1,
		xFrom: 0,
		yFrom: 0,
		trackFrom: 0,
		trackTo: 0
	};
	const HERO_MOTION_POOL = [
		{
			weight: 4,
			...HERO_STILL_MOTION
		},
		{
			weight: 2,
			scaleFrom: .93,
			scaleTo: 1.5,
			xFrom: -1.5,
			yFrom: 0
		},
		{
			weight: 2,
			scaleFrom: 1.5,
			scaleTo: .93,
			xFrom: 1.5,
			yFrom: 0
		},
		{
			weight: 2,
			scaleFrom: 1,
			scaleTo: 1,
			xFrom: -2.2,
			yFrom: 0
		},
		{
			weight: 1,
			scaleFrom: 1,
			scaleTo: 1,
			xFrom: 0,
			yFrom: -2.6
		},
		{
			weight: 2,
			scaleFrom: 1,
			scaleTo: HERO_SPREAD_SCALE_TO,
			xFrom: 0,
			yFrom: 0,
			trackFrom: 0,
			trackTo: HERO_SPREAD_TRACK_EM
		}
	];
	const HERO_FILL_AXIS_POOL = ["x", "y"];
	const heroMotionOf = (entry) => ({
		scaleFrom: entry.scaleFrom,
		scaleTo: entry.scaleTo,
		xFrom: entry.xFrom,
		yFrom: entry.yFrom,
		trackFrom: entry.trackFrom ?? 0,
		trackTo: entry.trackTo ?? 0
	});
	const pickHeroMotion = (seed, index) => {
		const total = HERO_MOTION_POOL.reduce((sum, entry) => sum + entry.weight, 0);
		let roll = cineramaHash01(seed, index, 149) * total;
		for (const entry of HERO_MOTION_POOL) {
			roll -= entry.weight;
			if (roll < 0) return heroMotionOf(entry);
		}
		return heroMotionOf(HERO_MOTION_POOL[0]);
	};
	const scaleHeroMotion = (motion, gain) => {
		const gainValue = Number(gain);
		const amount = Number.isFinite(gainValue) ? clamp$1(gainValue, 0, 1.5) : 1;
		if (amount === 1) return motion;
		const scale = (value) => 1 + (value - 1) * amount;
		return {
			scaleFrom: scale(motion.scaleFrom),
			scaleTo: scale(motion.scaleTo),
			xFrom: motion.xFrom * amount,
			yFrom: motion.yFrom * amount,
			trackFrom: (motion.trackFrom ?? 0) * amount,
			trackTo: (motion.trackTo ?? 0) * amount
		};
	};
	const RIBBON_ANGLE_LIMIT = 60;
	const RIBBON_SHALLOW_ANGLE = 26;
	const RIBBON_SHALLOW_RATIO = 1 / 3;
	const RIBBON_MIN_VISIBLE_VH = 3;
	const RIBBON_VH_SCALE = 1.8;
	const RIBBON_THICKNESS_VH = {
		min: 3.4 * RIBBON_VH_SCALE,
		max: 4.6 * RIBBON_VH_SCALE
	};
	const RIBBON_FONT_RATIO = .66;
	const RIBBON_RELAY_STAY_RATIO = .4;
	const RIBBON_RELAY_RIP_DELAY_SPAN = .12;
	const RIBBON_RELAY_RIP_SPAN = .8;
	const RIBBON_RELAY_FLY_DELAY_MIN = .18;
	const RIBBON_RELAY_FLY_DELAY_SPAN = .1;
	const RIBBON_RELAY_FLY_SPAN = .72;
	const shuffleWith = (list, seed, salt) => {
		const out = [...list];
		for (let index = out.length - 1; index > 0; index -= 1) {
			const swap = Math.floor(cineramaHash01(seed, index, salt) * (index + 1));
			[out[index], out[swap]] = [out[swap], out[index]];
		}
		return out;
	};
	const pickRibbonAngles = (count, seed, { angleScale = 1, excludeAngles = [], shallowBudget = null } = {}) => {
		const pool = shuffleWith(RIBBON_ANGLE_POOL, seed, 211);
		const isExcluded = (raw) => {
			const scaled = clamp$1(raw * angleScale, -60, RIBBON_ANGLE_LIMIT);
			return excludeAngles.some((angle) => Math.abs(angle - scaled) < .51);
		};
		const sides = [-1, 1].map((sign) => pool.filter((angle) => Math.sign(angle) === sign));
		const shallowCap = shallowBudget ?? Math.max(1, Math.floor(count * RIBBON_SHALLOW_RATIO));
		const picked = [];
		let shallowUsed = 0;
		let side = cineramaHash01(seed, 0, 281) < .5 ? 0 : 1;
		while (picked.length < count) {
			const list = sides[side];
			while (list.length > 0) {
				const angle = list.shift();
				if (isExcluded(angle)) continue;
				const shallow = Math.abs(angle) < RIBBON_SHALLOW_ANGLE;
				if (shallow && shallowUsed >= shallowCap) continue;
				if (shallow) shallowUsed += 1;
				picked.push(angle);
				break;
			}
			side = 1 - side;
			if (sides[0].length === 0 && sides[1].length === 0) break;
		}
		return picked;
	};
	const CINERAMA_TUNING = {
		debugStyle: null,
		hero: {
			minFontVh: 11.2,
			maxFontVh: 51.2,
			lineHeight: 1.02,
			italicChance: .35,
			usableWidthVw: 73.6,
			minFontPx: 28,
			fitFontVh: 25.6,
			maxChunks: 5,
			maxWordsPerChunk: 6,
			motionRefSec: 1.2,
			outlineWidthEm: .014,
			fillChance: {
				from: 1,
				to: 5,
				cap: 2 / 15
			},
			baseTrackEm: HERO_BASE_TRACK_EM,
			spreadScaleTo: HERO_SPREAD_SCALE_TO,
			spreadTrackEm: HERO_SPREAD_TRACK_EM
		},
		smallType: {
			baseVh: 14,
			minFontVh: 5,
			maxFontVh: 26,
			minFontPx: 20
		},
		marquee: {
			repeatMax: 40,
			repeatMin: 3,
			widthSafety: 1.2,
			tightenRatio: .15,
			safeClearanceRatio: .25,
			edge: {
				solidAlpha: 38,
				solidOffsetPx: 1,
				edgeClearanceRatio: .08,
				edgeDriftSpan: 0,
				edgeHaloOverscan: .5,
				edgeDriftFloor: .8,
				coreAlpha: 100,
				coreRatio: .22,
				innerAlpha: 42,
				wideAlpha: 22,
				wideRatio: .5,
				midRatio: .5,
				outerRatio: .5,
				outerAlpha: 46,
				spillRatio: .6,
				alphaFloor: .55,
				grooveAlpha: 52,
				grooveSpillAlpha: 22,
				grooveRatio: .4,
				darkMix: 58,
				tintAlphaDark: 12,
				tintAlphaLight: 9
			},
			text: {
				shadowBlur: .22,
				shadowAlpha: 55,
				dropBlur: 6,
				dropAlpha: .3,
				baselineDropRatio: .03
			},
			speedMin: .12,
			speedSpan: .12,
			speedSpanSec: 10
		},
		ribbon: {
			driftVelPxPerSec: 4,
			driftClampPx: 70,
			coverageMarginRatio: .06,
			textPxPerSec: .16,
			travelSlackSec: 2,
			travelTailSec: 1,
			repeatMax: 64,
			repeatMin: 3,
			driftEdgeMarginVh: 3,
			driftClampMaxVh: 15,
			widthSafety: 1.35,
			minOverflowPct: 8
		},
		relayout: {
			firstFrames: 30,
			idleEvery: 30
		}
	};
	const clamp$1 = (value, low, high) => Math.min(high, Math.max(low, value));
	const graphemeCount = (text) => Array.from(text ?? "").length;
	const visibleGraphemeCount = (text) => Array.from(text ?? "").filter((char) => /[\p{L}\p{N}]/u.test(char)).length;
	const smoothstep01 = (value) => {
		const t = clamp$1(value, 0, 1);
		return t * t * (3 - 2 * t);
	};
	const heroFillChance = (count, tuning = CINERAMA_TUNING.hero, gain = 1) => {
		const { from, to, cap } = tuning.fillChance;
		const scaled = cap * clamp$1(Number(gain) || 0, 0, 1);
		if (!(to > from)) return count >= to ? scaled : 0;
		return scaled * smoothstep01((count - from) / (to - from));
	};
	const CINERAMA_STYLE_SUPPORT = {
		"hero-type": (plan) => {
			return graphemeCount(plan.line?.fullText) >= 1;
		},
		"small-type": () => true,
		"ribbon-collage": (plan) => (plan.units?.length ?? 0) >= 1 || !String(plan.line?.fullText ?? "").trim()
	};
	const supportsCineramaStyle = (kind, plan) => Boolean(CINERAMA_STYLE_SUPPORT[kind]?.(plan));
	const drawWeightedKind = (entries, seed, salt) => {
		const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
		if (!(total > 0)) return null;
		let roll = cineramaHash01(seed, 0, salt) * total;
		for (const entry of entries) {
			roll -= entry.weight;
			if (roll < 0) return entry.kind;
		}
		return entries[entries.length - 1].kind;
	};
	const pickCineramaStyleKind = (plan, previous, weights = null) => {
		const forced = CINERAMA_TUNING.debugStyle;
		if (forced) return forced;
		const table = weights ?? cineramaStyleWeights();
		const pool = CINERAMA_STYLE_KINDS.filter((kind) => supportsCineramaStyle(kind, plan)).map((kind) => ({
			kind,
			weight: clamp$1(Number(table?.[kind]), 0, 1) || 0
		})).filter((entry) => entry.weight > 0);
		if (pool.length === 0) return "small-type";
		const seed = plan?.seed ?? 0;
		const picked = drawWeightedKind(pool, seed, 349);
		if (picked === null || picked !== previous || pool.length === 1) return picked ?? "small-type";
		return drawWeightedKind(pool.filter((entry) => entry.kind !== previous), seed, 353) ?? picked;
	};
	const resolveBandText = (plan, source) => {
		const line = plan.line?.fullText?.trim() ?? "";
		const translation = plan.line?.translation?.trim() ?? "";
		if (source === "title") return plan.title ? String(plan.title).trim() : line;
		if (source === "translation") return translation || line;
		if (source === "line+translation") return [line, translation].filter(Boolean).join("　");
		return line;
	};
	const pickMarqueeSource = (plan, salt, titleChance) => {
		const hasTranslation = Boolean(plan.line?.translation?.trim());
		if (cineramaHash01(plan.seed, salt, 71) < clamp$1(titleChance, 0, 1)) return "title";
		const pool = ["line"];
		if (hasTranslation) pool.push("translation", "line+translation");
		return pool[Math.floor(cineramaHash01(plan.seed, salt, 73) * pool.length) % pool.length];
	};
	const resolveCineramaBandPeriodSec = ({ screensPerSec = 0, unitPx = 0, boxPx = 0, horizontal = true, viewportWidthPx = 0, fallbackPeriodSec = 0 } = {}) => {
		const screenWidthPx = horizontal ? boxPx > 0 ? boxPx : viewportWidthPx : viewportWidthPx;
		if (!(screensPerSec > 0) || !(unitPx > 0) || !(screenWidthPx > 0)) return fallbackPeriodSec;
		return unitPx / (screensPerSec * screenWidthPx);
	};
	const resolveCineramaMarquee = (mode, plan, style, options = resolveCineramaOptions()) => {
		if (!mode || mode === "off") return null;
		if (style === "ribbon-collage") return null;
		const seed = plan.seed ?? 0;
		const kind = mode === "auto" ? cineramaHash01(seed, 21, 151) < .55 ? "bands" : "frame" : mode === "frame" ? "marquee-frame" : "marquee-bands";
		const marqueeKind = kind === "marquee-frame" || kind === "frame" ? "marquee-frame" : "marquee-bands";
		const source = pickMarqueeSource(plan, marqueeKind === "marquee-frame" ? 8 : 7, options.marqueeTitleChance);
		const orbit = cineramaHash01(seed, 9, 83) < .5 ? 1 : -1;
		const screensPerSec = CINERAMA_TUNING.marquee.speedMin + cineramaHash01(seed, 10, 89) * CINERAMA_TUNING.marquee.speedSpan;
		const bandPct = resolveCineramaBandPct(options);
		const bandFontCq = resolveCineramaBandFontCq(options);
		const repeat = clamp$1(Math.round(26 / Math.max(1, graphemeCount(plan.line?.fullText))), 2, CINERAMA_TUNING.marquee.repeatMax);
		const fill = CINERAMA_MARQUEE_FILL_VALUES.includes(options.marqueeFill) ? options.marqueeFill : CINERAMA_MARQUEE_FILL_DEFAULT;
		const edge = CINERAMA_MARQUEE_EDGE_VALUES.includes(options.marqueeEdge) ? options.marqueeEdge : CINERAMA_MARQUEE_EDGE_DEFAULT;
		const glow = Number.isFinite(Number(options.marqueeGlow)) ? clamp$1(Number(options.marqueeGlow), 0, 1.5) : CINERAMA_MARQUEE_GLOW_DEFAULT;
		const textGlow = Number.isFinite(Number(options.marqueeTextGlow)) ? clamp$1(Number(options.marqueeTextGlow), 0, 2) : CINERAMA_MARQUEE_TEXT_GLOW_DEFAULT;
		const fillColor = CINERAMA_MARQUEE_FILL_COLOR_VALUES.includes(options.marqueeFillColor) ? options.marqueeFillColor : "accent";
		const edgeColor = CINERAMA_MARQUEE_EDGE_COLOR_VALUES.includes(options.marqueeEdgeColor) ? options.marqueeEdgeColor : "auto";
		const edgeSides = CINERAMA_MARQUEE_EDGE_SIDES_VALUES.includes(options.marqueeEdgeSides) ? options.marqueeEdgeSides : "inner";
		if (marqueeKind === "marquee-frame") {
			const text = resolveBandText(plan, source);
			return {
				kind: marqueeKind,
				screensPerSec,
				period: screensPerSec * CINERAMA_TUNING.marquee.speedSpanSec,
				orbit,
				bandPct,
				bandFontCq,
				fill,
				fillColor,
				edge,
				edgeColor,
				edgeSides,
				glow,
				textGlow,
				text
			};
		}
		const topText = resolveBandText(plan, source === "line+translation" ? "line" : source);
		const bottomText = (source === "line+translation" ? resolveBandText(plan, "translation") : resolveBandText(plan, source === "title" ? "title" : "translation")) || topText;
		const mirror = bottomText === topText;
		return {
			kind: marqueeKind,
			repeat,
			screensPerSec,
			period: screensPerSec * CINERAMA_TUNING.marquee.speedSpanSec,
			periodPct: 100 / clamp$1(repeat, 1, CINERAMA_TUNING.marquee.repeatMax),
			orbit,
			bandPct,
			bandFontCq,
			fill,
			fillColor,
			edge,
			edgeColor,
			edgeSides,
			glow,
			textGlow,
			bands: [{
				slot: "top",
				text: topText,
				rotate: 0,
				reverse: false
			}, {
				slot: "bottom",
				text: bottomText,
				rotate: mirror ? 180 : 0,
				reverse: !mirror
			}]
		};
	};
	const ribbonCoverageWidth = (width, height, angleDeg, centerFrac = .5) => {
		const rad = Math.abs(angleDeg) * Math.PI / 180;
		const cos = Math.abs(Math.cos(rad));
		const sin = Math.abs(Math.sin(rad));
		const center = clamp$1(centerFrac, 0, 1);
		const halfSpan = Math.max(center, 1 - center) * height;
		return width * cos + 2 * halfSpan * sin;
	};
	const ribbonBoxLength = (width, height, angleDeg, centerFrac, verticalShiftPx = 0) => {
		const rad = Math.abs(angleDeg) * Math.PI / 180;
		return ribbonCoverageWidth(width, height, angleDeg, centerFrac) * (1 + CINERAMA_TUNING.ribbon.coverageMarginRatio) + 2 * Math.abs(verticalShiftPx) * Math.abs(Math.sin(rad));
	};
	const ribbonOverflowPct = (coverage, width) => {
		if (!(width > 0)) return CINERAMA_TUNING.ribbon.minOverflowPct;
		return Math.max(CINERAMA_TUNING.ribbon.minOverflowPct, (coverage / width - 1) / 2 * 100);
	};
	const ribbonExitDistance = (width, height, angleDeg, centerFrac, boxLength, dir = 1) => {
		if (!(width > 0) || !(height > 0) || !(boxLength > 0)) return 0;
		const rad = angleDeg * Math.PI / 180;
		const cos = Math.cos(rad);
		const sin = Math.sin(rad);
		const axisCenter = width / 2 * cos + clamp$1(centerFrac, 0, 1) * height * sin;
		const corners = [
			0,
			width * cos,
			height * sin,
			width * cos + height * sin
		];
		const low = Math.min(...corners);
		const high = Math.max(...corners);
		return dir >= 0 ? high + boxLength / 2 - axisCenter : axisCenter - low + boxLength / 2;
	};
	const estimateCharWidthEm = (char) => {
		if (/[\u3000-\u9fff\uff00-\uffef\u3040-\u30ff]/.test(char)) return 1;
		if (/[A-Z0-9]/.test(char)) return .62;
		if (/[a-z]/.test(char)) return .55;
		if (/\s/.test(char)) return .28;
		return .4;
	};
	const estimateChunkWidthEm = (text) => Array.from(text ?? "").reduce((sum, char) => sum + estimateCharWidthEm(char) + HERO_BASE_TRACK_EM, 0);
	const resolveCineramaBandInset = (marquee, options) => {
		const none = {
			top: 0,
			bottom: 0,
			left: 0,
			right: 0
		};
		if (!marquee) return none;
		const pct = resolveCineramaBandPct(options) / 100 * (1 + CINERAMA_TUNING.marquee.safeClearanceRatio);
		if (marquee.kind !== "marquee-frame") return {
			...none,
			top: pct,
			bottom: pct
		};
		const side = pct / (Number.isFinite(options?.viewportAspect) && options.viewportAspect > .2 ? options.viewportAspect : 16 / 9);
		return {
			top: pct,
			bottom: pct,
			left: side,
			right: side
		};
	};
	const heroTuningWithinBand = (inset) => {
		const tuning = CINERAMA_TUNING.hero;
		const vertical = (100 - (inset.top + inset.bottom) * 100) / tuning.lineHeight;
		const horizontal = tuning.usableWidthVw - (inset.left + inset.right) * 100;
		return {
			...tuning,
			maxFontVh: Math.max(tuning.minFontVh, Math.min(tuning.maxFontVh, vertical)),
			usableWidthVw: Math.max(20, horizontal)
		};
	};
	const heroFontVhForChunk = (text, aspect, tuning) => clamp$1(heroRawFontVhForChunk(text, aspect, tuning), tuning.minFontVh, tuning.maxFontVh);
	const heroRawFontVhForChunk = (text, aspect, tuning) => {
		const vertical = tuning.maxFontVh;
		const widthEm = Math.max(.4, estimateChunkWidthEm(text));
		const horizontal = tuning.usableWidthVw * aspect / widthEm;
		return Math.min(vertical, horizontal);
	};
	const packHeroChunks = (words, maxPerChunk, chance, fit, seed) => {
		const chunks = [];
		let cursor = 0;
		let chunkIndex = 0;
		while (cursor < words.length) {
			let take = 1;
			while (take < maxPerChunk && cursor + take < words.length && fit(words.slice(cursor, cursor + take + 1).join("")) && cineramaHash01(seed, chunkIndex, 300 + take) < chance) take += 1;
			chunks.push(words.slice(cursor, cursor + take).join(""));
			cursor += take;
			chunkIndex += 1;
		}
		return chunks;
	};
	const splitLongWord = (word, fit) => {
		const chars = Array.from(word);
		const pieces = [];
		let current = "";
		chars.forEach((char) => {
			const next = current + char;
			if (current && !fit(next)) {
				pieces.push(current);
				current = char;
				return;
			}
			current = next;
		});
		if (current) pieces.push(current);
		return pieces;
	};
	const buildHeroChunks = (plan, options, tuning = CINERAMA_TUNING.hero) => {
		const aspect = Number.isFinite(options.viewportAspect) && options.viewportAspect > .2 ? options.viewportAspect : 16 / 9;
		const threshold = tuning.fitFontVh * clamp$1(options.heroScale, .6, 1.4);
		const fit = (text) => heroFontVhForChunk(text, aspect, tuning) >= threshold;
		const words = segmentCineramaWords(plan.line).flatMap((word) => fit(word) ? [word] : splitLongWord(word, fit));
		if (words.length === 0) words.push((plan.line?.fullText ?? "").trim() || "　");
		const chance = clamp$1(options.heroChunkChance, 0, 1);
		let packed = packHeroChunks(words, tuning.maxWordsPerChunk, chance, fit, plan.seed);
		const maxChunks = CINERAMA_TUNING.hero.maxChunks;
		while (packed.length > maxChunks) {
			let bestIndex = -1;
			let bestWidth = Number.POSITIVE_INFINITY;
			let narrowIndex = -1;
			let narrowWidth = Number.POSITIVE_INFINITY;
			for (let index = 0; index < packed.length - 1; index += 1) {
				const merged = packed[index] + packed[index + 1];
				const width = estimateChunkWidthEm(merged);
				if (width < narrowWidth && heroRawFontVhForChunk(merged, aspect, tuning) >= tuning.minFontVh) {
					narrowWidth = width;
					narrowIndex = index;
				}
				if (!fit(merged)) continue;
				if (width < bestWidth) {
					bestWidth = width;
					bestIndex = index;
				}
			}
			const mergeIndex = bestIndex >= 0 ? bestIndex : narrowIndex;
			if (mergeIndex < 0) break;
			packed = [
				...packed.slice(0, mergeIndex),
				packed[mergeIndex] + packed[mergeIndex + 1],
				...packed.slice(mergeIndex + 2)
			];
		}
		packed = packed.map((text) => text.trimEnd());
		const reveal = resolveCineramaRevealWindow(plan.line, plan.window);
		const spans = resolveCineramaSegmentSpans(packed, plan.line, plan.window);
		if (spans !== null && spans.every((span, index) => index === 0 || span.startTime > spans[index - 1].startTime + 1e-4)) {
			const starts = spans.map((span) => clamp$1(span.startTime, reveal.startTime, reveal.endTime));
			return packed.map((text, index) => ({
				text,
				startTime: starts[index],
				endTime: Math.max(starts[index] + .001, index + 1 < packed.length ? starts[index + 1] : reveal.endTime)
			}));
		}
		const span = Math.max(.001, reveal.endTime - reveal.startTime) / packed.length;
		return packed.map((text, index) => ({
			text,
			startTime: reveal.startTime + span * index,
			endTime: reveal.startTime + span * (index + 1)
		}));
	};
	const ribbonTextsOf = (plan) => {
		const line = (plan.line?.fullText ?? "").trim();
		const translation = (plan.line?.translation ?? "").trim();
		const pool = [];
		if (line) pool.push(line);
		if (translation) pool.push(translation);
		return pool;
	};
	const spreadRibbonTops = (count, seed) => shuffleWith(Array.from({ length: count }, (_, index) => -6 + 104 * index / Math.max(1, count - 1)), seed, 223).map((top, index) => top + (cineramaHash01(seed, index, 227) - .5) * 20);
	const buildRibbonStrip = (plan, seed, index, angleDeg, topRaw, text) => {
		const thicknessVh = RIBBON_THICKNESS_VH.min + cineramaHash01(seed, index, 241) * (RIBBON_THICKNESS_VH.max - RIBBON_THICKNESS_VH.min);
		const topPct = clamp$1(topRaw, -(thicknessVh - RIBBON_MIN_VISIBLE_VH), 97);
		return {
			unitIndex: index % Math.max(1, plan.units.length),
			text,
			angleDeg,
			driftDir: cineramaHash01(seed, index, 271) < .5 ? 1 : -1,
			driftVelScale: .8 + cineramaHash01(seed, index, 277) * .4,
			topPct,
			fontVh: thicknessVh * RIBBON_FONT_RATIO,
			thicknessVh,
			shadeAngle: 100 + cineramaHash01(seed, index, 251) * 160,
			shadeStart: cineramaHash01(seed, index, 257) * 20,
			shadeSpan: 46 + cineramaHash01(seed, index, 263) * 26,
			shadeStrength: .2 + cineramaHash01(seed, index, 269) * .22,
			repeat: clamp$1(Math.round(30 / Math.max(1, graphemeCount(text))), 1, 3)
		};
	};
	const resolveRibbonStrips = (plan, seed, options) => {
		const count = clamp$1(options.ribbonCount, 3, 9);
		const angleScale = clamp$1(options.ribbonAngle, .4, 1.4);
		const angles = pickRibbonAngles(count, seed, { angleScale }).map((angle) => clamp$1(angle * angleScale, -60, RIBBON_ANGLE_LIMIT));
		const tops = spreadRibbonTops(count, seed);
		const texts = ribbonTextsOf(plan);
		if (texts.length === 0) return [];
		const strips = [];
		for (let index = 0; index < count; index += 1) {
			const text = texts[index % texts.length];
			if (!text) continue;
			strips.push(buildRibbonStrip(plan, seed, index, angles[index % angles.length], tops[index], text));
		}
		return strips;
	};
	const ribbonRelaySeed = (prevPlan, plan) => hashCineramaSeed(`${prevPlan?.seed ?? 0}|${plan?.seed ?? 0}|ribbon-relay`);
	const ribbonRelayStayFlags = (count, relaySeed) => {
		if (!(count > 0)) return [];
		const stayCount = clamp$1(Math.round(count * RIBBON_RELAY_STAY_RATIO), 1, Math.max(1, count - 1));
		const order = shuffleWith(Array.from({ length: count }, (_, index) => index), relaySeed, 307);
		const flags = Array.from({ length: count }, () => false);
		for (let index = 0; index < stayCount; index += 1) flags[order[index]] = true;
		return flags;
	};
	const markRibbonRelayExitStrips = (strips, relaySeed) => {
		const stayFlags = ribbonRelayStayFlags(strips.length, relaySeed);
		return strips.map((strip, index) => ({
			...strip,
			relayOut: stayFlags[index] ? "stay" : "leave",
			ripDir: cineramaHash01(relaySeed, index, 311) < .5 ? 1 : -1,
			ripDelay: cineramaHash01(relaySeed, index, 313) * RIBBON_RELAY_RIP_DELAY_SPAN,
			ripSpan: RIBBON_RELAY_RIP_SPAN
		}));
	};
	const resolveRibbonDriftClampPx = (strips, { width, height, enterWindowSec = 0 } = {}) => {
		const fallback = CINERAMA_TUNING.ribbon.driftClampPx;
		const list = (strips ?? []).filter((strip) => strip?.driftDir);
		if (!(width > 0) || !(height > 0) || list.length === 0) return fallback;
		const margin = height * (CINERAMA_TUNING.ribbon.driftEdgeMarginVh / 100);
		return list.reduce((lowest, strip) => {
			const sinAbs = Math.abs(Math.sin(strip.angleDeg * Math.PI / 180));
			const center = clamp$1(strip.topPct / 100 + strip.thicknessVh / 100 / 2, 0, 1);
			const edge = Math.min(center, 1 - center) * height;
			if (sinAbs < 1e-6 || edge <= margin) return Math.min(lowest, fallback);
			const base = (edge - margin) / sinAbs;
			const offscreen = strip.relay === "new" ? 2 + Math.min(2, enterWindowSec * CINERAMA_TUNING.ribbon.driftVelPxPerSec / Math.max(1, base)) : 1;
			return Math.min(lowest, base * offscreen);
		}, Number.POSITIVE_INFINITY);
	};
	const ribbonDriftReachSec = (strip, limitPx) => {
		const sinAbs = Math.abs(Math.sin(strip.angleDeg * Math.PI / 180));
		const vel = CINERAMA_TUNING.ribbon.driftVelPxPerSec * (strip.driftVelScale ?? 1);
		if (!(vel > 0) || sinAbs < 1e-6) return Number.POSITIVE_INFINITY;
		return limitPx * sinAbs / vel;
	};
	const ribbonDriftClampWithFloor = (strips, minReachSec, bounds) => {
		const list = (strips ?? []).filter((strip) => strip?.driftDir);
		const limit = resolveRibbonDriftClampPx(list, bounds);
		if (!(minReachSec > 0)) return limit;
		const shortest = Math.min(...list.map((strip) => ribbonDriftReachSec(strip, limit)));
		if (!Number.isFinite(shortest) || shortest >= minReachSec) return limit;
		const scale = minReachSec / shortest;
		const ceiling = bounds.height * (CINERAMA_TUNING.ribbon.driftClampMaxVh / 100);
		return Math.min(limit * scale, Math.min(limit * 12, ceiling));
	};
	const resolveRibbonRelayStrips = (plan, prevPlan, options) => {
		const prevStrips = resolveRibbonStripsFor(prevPlan, options);
		const relaySeed = ribbonRelaySeed(prevPlan, plan);
		const stayFlags = ribbonRelayStayFlags(prevStrips.length, relaySeed);
		const enterWindowSec = RIBBON_RELAY_RIP_SPAN * resolveCineramaRelayDuration(prevPlan, plan);
		const inherited = prevStrips.filter((_, index) => stayFlags[index]).map((strip) => ({
			...strip,
			relay: "stay",
			driftOrigin: strip.driftOrigin ?? prevPlan.window.startTime
		}));
		const count = clamp$1(options.ribbonCount, 3, 9);
		const inheritedAngles = inherited.map((strip) => strip.angleDeg);
		const newCount = Math.max(0, count - inherited.length);
		const angleScale = clamp$1(options.ribbonAngle, .4, 1.4);
		let freshAngles = pickRibbonAngles(newCount, relaySeed, {
			angleScale,
			excludeAngles: inheritedAngles,
			shallowBudget: Math.max(0, Math.max(1, Math.floor(count * RIBBON_SHALLOW_RATIO)) - inheritedAngles.filter((angle) => Math.abs(angle) < RIBBON_SHALLOW_ANGLE).length)
		});
		if (freshAngles.length === 0) freshAngles = pickRibbonAngles(newCount, relaySeed, { angleScale });
		const angles = freshAngles.map((angle) => clamp$1(angle * angleScale, -60, RIBBON_ANGLE_LIMIT));
		const tops = spreadRibbonTops(Math.max(1, newCount), relaySeed);
		const fresh = [];
		for (let index = 0; index < newCount; index += 1) fresh.push({
			...buildRibbonStrip(plan, relaySeed, index, angles[index % angles.length], tops[index % tops.length], ""),
			relay: "new",
			flyDir: cineramaHash01(relaySeed, index, 331) < .5 ? 1 : -1,
			flyDelay: RIBBON_RELAY_FLY_DELAY_MIN + cineramaHash01(relaySeed, index, 337) * RIBBON_RELAY_FLY_DELAY_SPAN,
			flySpan: RIBBON_RELAY_FLY_SPAN,
			driftOrigin: plan.window.startTime
		});
		const texts = ribbonTextsOf(plan);
		if (texts.length === 0) return [];
		return normalizeRibbonDriftClamp([...inherited, ...fresh], plan, options, {
			enterWindowSec,
			tailSec: CINERAMA_TUNING.ribbon.travelTailSec
		}).map((strip, index) => {
			const text = texts[index % texts.length];
			return {
				...strip,
				text,
				repeat: clamp$1(Math.round(30 / Math.max(1, graphemeCount(text))), 1, 3)
			};
		});
	};
	const normalizeRibbonDriftClamp = (strips, plan, options, { tailSec = 0 } = {}) => {
		const bounds = {
			width: 1e3 * (Number.isFinite(options?.viewportAspect) && options.viewportAspect > .2 ? options.viewportAspect : 16 / 9),
			height: 1e3
		};
		const span = Math.max(0, (plan?.window?.endTime ?? 0) - (plan?.window?.startTime ?? 0));
		const reference = ribbonDriftClampWithFloor(strips, span + tailSec, bounds);
		return (strips ?? []).map((strip) => ({
			...strip,
			driftClampPx: reference
		}));
	};
	const resolveRibbonStripsFor = (plan, options) => {
		const prevPlan = plan?.prevPlan ?? null;
		if (isCineramaRibbonRelayPair(prevPlan, plan, options)) return resolveRibbonRelayStrips(plan, prevPlan, options);
		return normalizeRibbonDriftClamp(resolveRibbonStrips(plan, plan?.seed ?? 0, options), plan, options, { tailSec: CINERAMA_TUNING.ribbon.travelTailSec });
	};
	const isCineramaRibbonRelayPair = (prevPlan, plan) => {
		if (!prevPlan || !plan) return false;
		if (!isCineramaTransitionAdjacent(prevPlan, plan)) return false;
		return resolveCineramaStyleKind(prevPlan) === "ribbon-collage" && resolveCineramaStyleKind(plan) === "ribbon-collage";
	};
	const resolveCineramaStyle = (kind, plan, options = resolveCineramaOptions(), marquee = null) => {
		const seed = plan.seed ?? 0;
		const inset = resolveCineramaBandInset(marquee, options);
		if (kind === "hero-type") {
			const tuning = heroTuningWithinBand(inset);
			const aspect = Number.isFinite(options.viewportAspect) && options.viewportAspect > .2 ? options.viewportAspect : 16 / 9;
			const italicChance = clamp$1(tuning.italicChance * clamp$1(Number(options.italicChance ?? 1) || 0, 0, 1), 0, 1);
			const chunks = buildHeroChunks(plan, options, tuning).map((chunk, index) => ({
				...chunk,
				italic: cineramaHash01(seed, index, 113) < italicChance
			}));
			const fitVh = chunks.reduce((min, chunk) => Math.min(min, heroFontVhForChunk(chunk.text, aspect, tuning)), tuning.maxFontVh);
			const scale = clamp$1(options.heroScale, .6, 1.4);
			const lineFontVh = clamp$1(fitVh * Math.min(1, scale), tuning.minFontVh, tuning.maxFontVh);
			let previousChunkScale = null;
			let previousFillAxis = null;
			return {
				kind,
				chunks: chunks.map((chunk, index) => {
					const factor = chooseCineramaWithoutRepeat(HERO_CHUNK_SCALE_POOL, `${seed}:chunk-scale:${index}`, previousChunkScale) ?? 1;
					previousChunkScale = factor;
					const fillAxisMode = options.heroFillAxis;
					const fillAxis = fillAxisMode === "x" || fillAxisMode === "y" ? fillAxisMode : chooseCineramaWithoutRepeat(HERO_FILL_AXIS_POOL, `${seed}:fill-axis:${index}`, previousFillAxis) ?? "x";
					previousFillAxis = fillAxis;
					const fill = cineramaHash01(seed, index, 191) < heroFillChance(visibleGraphemeCount(chunk.text), tuning, options.fillChance);
					const motion = fill ? HERO_STILL_MOTION : scaleHeroMotion(pickHeroMotion(seed, index), options.heroMotion);
					return {
						...chunk,
						fontVh: clamp$1(lineFontVh * factor, tuning.minFontVh, heroFontVhForChunk(chunk.text, aspect, tuning)),
						motion,
						fill,
						fillAxis
					};
				}),
				chunkChance: clamp$1(options.heroChunkChance, 0, 1),
				heroFontVh: lineFontVh
			};
		}
		if (kind === "ribbon-collage") return {
			kind,
			strips: resolveRibbonStripsFor(plan, options)
		};
		const tuning = CINERAMA_TUNING.smallType;
		const layout = resolveCineramaLayout(plan.layout);
		const scale = clamp$1(options.smallScale ?? 1, .6, 1.4);
		return {
			kind: "small-type",
			fontVh: clamp$1(layout.fontScale * tuning.baseVh * scale, tuning.minFontVh, tuning.maxFontVh),
			inset: {
				top: Math.max(layout.padY, inset.top),
				bottom: Math.max(layout.padY, inset.bottom),
				left: Math.max(layout.padX, inset.left),
				right: Math.max(layout.padX, inset.right)
			}
		};
	};
	const resolveCineramaStyleKind = (plan) => plan?.style ?? "small-type";

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cinerama/cineramaProgram.mjs
	const compileCineramaProgram = (lines, seed = "cinerama", meta = {}) => {
		const { title = null, styleWeights = null, layoutWeights = null } = meta ?? {};
		const resolvedSeed = String(seed);
		let previousSplit = null;
		let previousLayout = null;
		let previousTransition = null;
		let previousStyle = null;
		const visibleLines = (lines ?? []).filter((line) => [
			line?.fullText,
			line?.translation,
			line?.romanization,
			...(Array.isArray(line?.words) ? line.words : []).map((word) => word?.text)
		].some((text) => typeof text === "string" && text.trim()));
		const plans = visibleLines.map((line, index) => {
			const raw = resolveCineramaLineWindow(line);
			const nextStart = Number.isFinite(visibleLines[index + 1]?.startTime) ? visibleLines[index + 1].startTime : Number.POSITIVE_INFINITY;
			const clampedEnd = Math.min(raw.endTime, nextStart);
			const window = {
				startTime: raw.startTime,
				endTime: Math.max(raw.startTime + .001, Number.isFinite(clampedEnd) ? clampedEnd : raw.endTime)
			};
			const lineSeed = `${resolvedSeed}:${index}:${line?.fullText ?? ""}`;
			const split = pickCineramaSplitKind(line, `${lineSeed}:split`, previousSplit);
			const layout = pickCineramaLayoutKind(`${lineSeed}:layout`, previousLayout, layoutWeights);
			const transition = pickCineramaTransitionKind(`${lineSeed}:transition`, previousTransition);
			previousSplit = split;
			previousLayout = layout;
			previousTransition = transition;
			const base = {
				index,
				line,
				window,
				startTime: window.startTime,
				endTime: window.endTime,
				units: buildCineramaUnits(line, split),
				split,
				layout,
				transition,
				title,
				seed: hashCineramaSeed(lineSeed)
			};
			const style = pickCineramaStyleKind(base, previousStyle, styleWeights);
			previousStyle = style;
			return {
				...base,
				style
			};
		});
		plans.forEach((plan, index) => {
			plan.prevPlan = plans[index - 1] ?? null;
		});
		return {
			version: 1,
			seed: resolvedSeed,
			plans
		};
	};
	const findCineramaPlanAtTime = (program, time) => {
		const plans = program?.plans ?? [];
		for (let index = plans.length - 1; index >= 0; index -= 1) if (time >= plans[index].startTime) return plans[index];
		return null;
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cinerama/cineramaAnimation.mjs
	const CINERAMA_IDLE_ANIMATION_FRAME = {
		opacity: 1,
		x: 0,
		y: 0,
		scale: 1,
		blur: 0,
		clip: null
	};
	const smoothstep = (value) => {
		const t = Math.min(1, Math.max(0, value));
		return t * t * (3 - 2 * t);
	};
	const resolveCineramaLinePhase = (window, time, { enter = .28, exit = .22 } = {}) => {
		const span = Math.max(.001, window.endTime - window.startTime);
		const enterDuration = Math.min(enter, span * .4);
		const exitDuration = Math.min(exit, span * .35);
		if (time < window.startTime) return {
			phase: "pre",
			progress: 0
		};
		if (time < window.startTime + enterDuration) return {
			phase: "enter",
			progress: (time - window.startTime) / enterDuration
		};
		if (exitDuration > 0 && time > window.endTime - exitDuration) return {
			phase: "exit",
			progress: Math.min(1, (time - (window.endTime - exitDuration)) / exitDuration)
		};
		return {
			phase: "hold",
			progress: 1
		};
	};
	const resolveCineramaUnitProgress = (unit, time, { enter = .3 } = {}) => {
		const span = Math.max(.001, (unit?.endTime ?? 0) - (unit?.startTime ?? 0));
		const duration = Math.min(enter, span * .5);
		return smoothstep((time - (unit?.startTime ?? 0)) / duration);
	};
	const resolveCineramaPresentation = (window, time, hasNext) => ({
		time: hasNext ? Math.min(time, window.endTime) : time,
		...resolveCineramaLinePhase(window, time, { exit: hasNext ? 0 : .22 })
	});
	const resolveCineramaHeroChunkFrame = (chunk, time, { last, retainTail, enter, exit }) => {
		const span = Math.max(.001, chunk.endTime - chunk.startTime);
		const enterSec = Math.max(1e-6, Math.min(enter, span * .4));
		const exitSec = Math.max(1e-6, Math.min(exit, span * .35));
		const keep = last && retainTail;
		const exitAt = last ? chunk.endTime - exitSec : chunk.endTime;
		const sample = Math.min(time, chunk.endTime);
		const visible = time >= chunk.startTime && (keep || time <= exitAt + exitSec);
		const fadeIn = visible ? resolveCineramaUnitProgress({
			startTime: chunk.startTime,
			endTime: chunk.startTime + enterSec * 2
		}, sample, { enter: enterSec }) : 0;
		return {
			sample,
			fadeIn,
			opacity: fadeIn * (1 - (visible && !keep ? resolveCineramaUnitProgress({
				startTime: exitAt,
				endTime: exitAt + exitSec * 2
			}, time, { enter: exitSec }) : 0)),
			visible
		};
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cinerama/cineramaStage.mjs
	const readThemeIsDark = (theme, host) => {
		try {
			const probe = document.createElement("span");
			probe.style.cssText = "position:absolute;left:-9999px;top:-9999px;width:0;height:0;";
			probe.style.color = theme?.backgroundColor ?? "#0a0a0f";
			(host ?? document.body).append(probe);
			const computed = typeof getComputedStyle === "function" ? getComputedStyle(probe).color : "";
			probe.remove();
			const rgb = (computed.match(/[\d.]+/g) ?? []).map(Number);
			if (rgb.length >= 3) return (.299 * rgb[0] + .587 * rgb[1] + .114 * rgb[2]) / 255 < .5;
		} catch {}
		return null;
	};
	const resolveCineramaPalette = (theme, host) => {
		const themeText = theme?.primaryColor ?? "#f5f7ff";
		const surface = theme?.backgroundColor ?? "#0a0a0f";
		const isDark = readThemeIsDark(theme, host) !== false;
		const toward = isDark ? "#ffffff" : "#000000";
		return {
			primary: themeText,
			accent: theme?.accentColor ?? "#8fc7ff",
			secondary: theme?.secondaryColor ?? "#6f8cff",
			background: surface,
			screenText: themeText,
			screenTop: `color-mix(in srgb, ${surface} 92%, ${toward})`,
			screenBottom: `color-mix(in srgb, ${surface} 84%, ${toward})`,
			screenLine: `color-mix(in srgb, ${themeText} 8%, transparent)`,
			screenShade: `color-mix(in srgb, ${themeText} 16%, transparent)`,
			dark: isDark,
			fontWeight: theme?.fontWeight ?? 600,
			fontFamily: Array.isArray(theme?.fontFamilyStack) && theme.fontFamilyStack.length > 0 ? theme.fontFamilyStack.join(", ") : theme?.fontFamily ?? "inherit"
		};
	};
	const createLayer = (cssText) => {
		const layer = document.createElement("div");
		layer.style.cssText = cssText;
		return layer;
	};
	const chromeStyles = (palette) => ({
		screen: `background:linear-gradient(180deg, ${palette.screenTop}, ${palette.screenBottom})`,
		scanlines: `background:repeating-linear-gradient(to bottom, ${palette.screenLine} 0px, ${palette.screenLine} 1px, transparent 1px, transparent 3px)`,
		vignette: `box-shadow:inset 0 0 150px ${palette.screenShade}`
	});
	const createCineramaStage = (element, palette, { transparentSurface = false, hostBackground = false } = {}) => {
		const root = createLayer([
			"position:absolute",
			"inset:0",
			"overflow:hidden",
			"pointer-events:none"
		].join(";"));
		const screen = createLayer([
			"position:absolute",
			"inset:0",
			"overflow:hidden",
			"container-type:size"
		].join(";"));
		const scanlines = createLayer([
			"position:absolute",
			"inset:0",
			"opacity:0.5"
		].join(";"));
		const vignette = createLayer(["position:absolute", "inset:0"].join(";"));
		const textHost = createLayer([
			"position:absolute",
			"inset:0",
			"display:block",
			"box-sizing:border-box",
			"will-change:transform,opacity"
		].join(";"));
		let currentPalette = palette;
		let fillVisible = !hostBackground;
		const applyPalette = (next) => {
			currentPalette = next;
			const chrome = chromeStyles(currentPalette);
			screen.style.background = fillVisible ? chrome.screen : "transparent";
			scanlines.style.background = chrome.scanlines;
			vignette.style.boxShadow = chrome.vignette;
		};
		const applyScreenFill = (visible) => {
			if (visible === fillVisible) return;
			fillVisible = visible;
			screen.style.background = fillVisible ? chromeStyles(currentPalette).screen : "transparent";
		};
		applyPalette(palette);
		if (transparentSurface) {
			root.append(textHost);
			element.append(root);
			return {
				root,
				screen: null,
				textHost,
				applyPalette: () => {},
				applyScreenFill: () => {},
				dispose: () => root.remove()
			};
		}
		screen.append(scanlines, vignette, textHost);
		root.append(screen);
		element.append(root);
		return {
			root,
			screen,
			textHost,
			applyPalette,
			applyScreenFill,
			dispose: () => root.remove()
		};
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cinerama/cineramaRender.mjs
	const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
	const EMPTY_METRICS = Object.freeze({
		rootFontPx: 0,
		viewportWidthPx: 0,
		viewportHeightPx: 0,
		boxWidthPx: 0
	});
	const readBandFontPx = () => {
		const root = document.documentElement;
		if (typeof getComputedStyle !== "function") return 0;
		const size = Number.parseFloat(root ? getComputedStyle(root).fontSize : "");
		return Number.isFinite(size) && size > 0 ? size : 0;
	};
	const readBandStageMetrics = (box) => {
		const viewport = typeof window === "undefined" ? null : window;
		const root = document.documentElement;
		const width = box?.clientWidth || viewport?.innerWidth || root?.clientWidth || 0;
		const height = box?.clientHeight || viewport?.innerHeight || root?.clientHeight || 0;
		return {
			rootFontPx: height > 0 ? height / 100 : readBandFontPx(),
			viewportWidthPx: width,
			viewportHeightPx: height,
			boxWidthPx: box?.clientWidth || 0
		};
	};
	const stageWidthPxOf = (metrics, horizontal) => {
		if (horizontal && metrics.boxWidthPx > 0) return metrics.boxWidthPx;
		const font = metrics.rootFontPx;
		if (!(font > 0)) return 0;
		const width = metrics.viewportWidthPx;
		const height = metrics.viewportHeightPx;
		if (!(width > 0) || !(height > 0)) return 0;
		return font * 100 * width / height;
	};
	const divideBySpeed = (period, marqueeSpeed) => {
		const gain = Number(marqueeSpeed);
		return Number.isFinite(gain) && gain > 0 ? period / gain : period;
	};
	const resolvePeriod = (marquee, { marqueeSpeed, unitPx, horizontal = true, metrics = null }) => resolveCineramaBandPeriodSec({
		screensPerSec: marquee.screensPerSec * marqueeSpeed,
		unitPx,
		horizontal,
		viewportWidthPx: stageWidthPxOf(metrics ?? EMPTY_METRICS, horizontal),
		fallbackPeriodSec: divideBySpeed(marquee.period, marqueeSpeed)
	});
	const RIBBON_RELAY_RIP_SWING_DEG = 5;
	const relayProgress = (time, window, delayFrac, spanFrac) => {
		const frac = (time - window.boundary) / Math.max(.001, window.duration);
		const span = spanFrac ?? Math.max(.001, 1 - delayFrac);
		return clamp((frac - delayFrac) / Math.max(.001, span), 0, 1);
	};
	const relayEase = (t) => t * t * (3 - 2 * t);
	const relayExiting = (relay, time) => Boolean(relay?.exit) && time >= relay.exit.boundary;
	const relayAxialOffset = (strip, relay, time, dist) => {
		if (!relay) return 0;
		const exiting = relayExiting(relay, time);
		if (exiting && strip.relayOut === "leave") {
			const progress = relayProgress(time, relay.exit, strip.ripDelay ?? 0, strip.ripSpan);
			return (strip.ripDir ?? 1) * relayEase(progress) * dist.exitPx;
		}
		if (!exiting && relay.enter && strip.relay === "new" && relay.enter.staged) {
			const progress = relayProgress(time, relay.enter, strip.flyDelay ?? 0, strip.flySpan);
			return -(strip.flyDir ?? 1) * (1 - relayEase(progress)) * dist.enterPx;
		}
		return 0;
	};
	const relaySwingDeg = (strip, relay, time) => {
		if (!relayExiting(relay, time) || strip.relayOut !== "leave") return 0;
		const progress = relayProgress(time, relay.exit, strip.ripDelay ?? 0, strip.ripSpan);
		return (strip.ripDir ?? 1) * relayEase(progress) * RIBBON_RELAY_RIP_SWING_DEG;
	};
	const relayStripOpacity = (strip, relay, time) => {
		if (relay?.exit && strip.relayOut === "stay" && time >= relay.exit.boundary) return 0;
		return 1;
	};
	const resolveCineramaRelayStripFrame = (strip, relay, time, { exitPx = 1600, enterPx = 1600 } = {}) => ({
		opacity: relayStripOpacity(strip, relay, time),
		axialPx: relayAxialOffset(strip, relay, time, {
			exitPx,
			enterPx
		}),
		swingDeg: relaySwingDeg(strip, relay, time)
	});
	const resolveCineramaRibbonDriftFrame = (strip, time, { driftOrigin = 0, vel = 0, clampPx = 0 } = {}) => {
		const limit = Math.max(0, clampPx);
		const raw = (strip?.driftDir ?? 1) * vel * Math.max(0, time - driftOrigin);
		return {
			clampPx: limit,
			drift: clamp(raw, -limit, limit)
		};
	};
	const createDiv = (cssText) => {
		const element = document.createElement("div");
		element.style.cssText = cssText;
		return element;
	};
	const createPhaseAccumulator = () => {
		let anchorTime = null;
		let anchorPhase = 0;
		let anchorRate = 0;
		return (time, rate) => {
			if (anchorTime === null) {
				anchorTime = time;
				anchorRate = rate;
				anchorPhase = (time * rate % 1 + 1) % 1;
			} else if (rate !== anchorRate) {
				anchorPhase = ((anchorPhase + (time - anchorTime) * anchorRate) % 1 + 1) % 1;
				anchorTime = time;
				anchorRate = rate;
			}
			return ((anchorPhase + (time - anchorTime) * rate) % 1 + 1) % 1;
		};
	};
	const createRelayoutGate = (host) => {
		let tick = 0;
		let allowed = true;
		return {
			nextFrame() {
				tick += 1;
				allowed = host?.isConnected === false ? false : tick <= CINERAMA_TUNING.relayout.firstFrames || tick % CINERAMA_TUNING.relayout.idleEvery === 0;
			},
			allowed: () => allowed
		};
	};
	const createStyleWriter = () => {
		const last = /* @__PURE__ */ new Map();
		return (element, property, value) => {
			let props = last.get(element);
			if (!props) {
				props = /* @__PURE__ */ new Map();
				last.set(element, props);
			}
			if (props.get(property) === value) return;
			props.set(property, value);
			element.style[property] = value;
		};
	};
	const textShadowOf = (palette) => `0 2px 14px rgba(0,0,0,0.55), 0 0 30px ${palette.accent}`;
	const skinOf = (palette) => [
		`color:${palette.accent}`,
		`font-family:${palette.fontFamily}`,
		`font-weight:${palette.fontWeight}`,
		`text-shadow:${textShadowOf(palette)}`
	];
	const bandTextShadowOf = (palette, fontCq, glowGain = 1) => {
		const tune = CINERAMA_TUNING.marquee.text;
		const gain = clamp(Number(glowGain) || 0, 0, 2);
		const radius = (Math.max(0, fontCq) * tune.shadowBlur * gain).toFixed(2);
		const alpha = Math.round(clamp(tune.shadowAlpha * gain, 0, 100));
		const ink = `color-mix(in srgb, ${palette.accent ?? "#ffffff"} ${alpha}%, transparent)`;
		return `${`0 ${(Math.max(0, fontCq) * tune.baselineDropRatio).toFixed(2)}cqh ${tune.dropBlur}px rgba(0,0,0,${tune.dropAlpha})`}, 0 0 ${radius}cqh ${ink}`;
	};
	const bandSkinOf = (palette, fontCq, glowGain = 1) => [
		`color:${palette.accent}`,
		`font-family:${palette.fontFamily}`,
		`font-weight:${palette.fontWeight}`,
		`text-shadow:${bandTextShadowOf(palette, fontCq, glowGain)}`
	];
	const repeatText = (text, count) => Array.from({ length: Math.max(1, count) }, () => text).join("　");
	const resolveCineramaTextStyle = (options) => ({
		fontScale: finiteGain(options?.fontScale),
		letterSpacing: finiteGain(options?.letterSpacing),
		lineHeight: finiteGain(options?.lineHeight)
	});
	const finiteGain = (value) => {
		const parsed = Number(value);
		return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
	};
	const scaleEm = (value, gain) => {
		const parsed = Number.parseFloat(String(value ?? "0"));
		return `${((Number.isFinite(parsed) ? parsed : 0) * gain).toFixed(4)}em`;
	};
	const buildSmallType = ({ plan, style, palette, set, readOptions }) => {
		const layout = resolveCineramaLayout(plan.layout);
		const smallType = CINERAMA_TUNING.smallType;
		const textStyle = resolveCineramaTextStyle(readOptions());
		const fontVh = style?.fontVh ?? layout.fontScale * smallType.baseVh;
		const inset = style?.inset ?? {
			top: layout.padY,
			bottom: layout.padY,
			left: layout.padX,
			right: layout.padX
		};
		const padTop = (inset.top * 100).toFixed(2);
		const padBottom = (inset.bottom * 100).toFixed(2);
		const padSide = (Math.max(inset.left, inset.right) * 100).toFixed(2);
		const host = createDiv([
			"position:absolute",
			"inset:0",
			"display:flex",
			"box-sizing:border-box",
			"overflow:hidden",
			`align-items:${layout.alignItems}`,
			"justify-content:center",
			`padding:${padTop}vh ${padSide}vw ${padBottom}vh`,
			`padding:${padTop}cqh ${padSide}cqw ${padBottom}cqh`
		].join(";"));
		const box = createDiv([
			"width:100%",
			"box-sizing:border-box",
			`max-width:${(layout.maxWidthRatio * 100).toFixed(1)}%`,
			"text-align:center",
			`letter-spacing:${scaleEm(layout.tracking, textStyle.letterSpacing)}`,
			`line-height:${(layout.lineHeight * textStyle.lineHeight).toFixed(3)}`,
			`font-size:max(${smallType.minFontPx}px, ${(fontVh * textStyle.fontScale).toFixed(2)}cqh)`,
			...skinOf(palette)
		].join(";"));
		const spans = plan.units.map((unit) => {
			const span = createDiv("display:inline-block;white-space:pre-wrap;");
			span.textContent = unit.text;
			box.append(span);
			return span;
		});
		host.append(box);
		return {
			root: host,
			update: (time) => {
				const { unitStagger } = readOptions();
				let presence = 0;
				spans.forEach((span, index) => {
					const progress = resolveCineramaUnitProgress(plan.units[index], time, { enter: .3 * unitStagger });
					const jitter = cineramaHash01(plan.seed, index, 7);
					presence = Math.max(presence, progress);
					set(span, "opacity", progress.toFixed(3));
					set(span, "transform", `translate3d(0, ${((1 - progress) * (8 + jitter * 10)).toFixed(2)}%, 0) scale(${(.94 + .06 * progress).toFixed(3)})`);
				});
				return presence;
			}
		};
	};
	const buildHero = ({ plan, style, palette, set, readOptions, retainTail }) => {
		const host = createDiv([
			"position:absolute",
			"inset:0",
			"overflow:hidden",
			...skinOf(palette)
		].join(";"));
		const textStyle = resolveCineramaTextStyle(readOptions());
		const layerStyle = (extra) => [
			"position:absolute",
			"left:50%",
			"top:50%",
			"transform:translate(-50%, -50%)",
			"text-align:center",
			"white-space:pre"
		].concat(extra).join(";");
		const chunks = style.chunks.map((chunk) => {
			const element = createDiv([
				"position:absolute",
				"inset:0",
				"opacity:0",
				`line-height:${(CINERAMA_TUNING.hero.lineHeight * textStyle.lineHeight).toFixed(3)}`,
				`letter-spacing:${(CINERAMA_TUNING.hero.baseTrackEm * textStyle.letterSpacing).toFixed(4)}em`,
				`font-size:max(${CINERAMA_TUNING.hero.minFontPx}px, ${((chunk.fontVh ?? style.heroFontVh) * textStyle.fontScale).toFixed(2)}cqh)`,
				...chunk.italic ? ["font-style:italic"] : []
			].join(";"));
			const glow = chunk.fill ? createDiv(layerStyle(["color:transparent", `text-shadow:${textShadowOf(palette)}`])) : null;
			const outline = chunk.fill ? createDiv(layerStyle([
				"color:transparent",
				`-webkit-text-stroke:${CINERAMA_TUNING.hero.outlineWidthEm}em ${palette.accent}`,
				"text-shadow:none"
			])) : null;
			const fill = createDiv(layerStyle(chunk.fill ? [...skinOf(palette), "text-shadow:none"] : skinOf(palette)));
			[
				glow,
				outline,
				fill
			].filter(Boolean).forEach((layer) => {
				layer.textContent = chunk.text;
			});
			element.append(...[
				glow,
				outline,
				fill
			].filter(Boolean));
			host.append(element);
			return {
				element,
				glow,
				outline,
				fill,
				chunk
			};
		});
		return {
			root: host,
			update: (time) => {
				const { unitStagger } = readOptions();
				const enter = .18 * unitStagger;
				const exit = .12 * unitStagger;
				let presence = 0;
				chunks.forEach(({ element, outline, fill, chunk }, index) => {
					const span = Math.max(.001, chunk.endTime - chunk.startTime);
					const frame = resolveCineramaHeroChunkFrame(chunk, time, {
						last: index === chunks.length - 1,
						retainTail,
						enter,
						exit
					});
					if (!frame.visible) {
						set(element, "opacity", "0");
						return;
					}
					const { sample, fadeIn, opacity: visible } = frame;
					presence = Math.max(presence, visible);
					set(element, "opacity", visible.toFixed(3));
					const u = Math.min(1, Math.max(0, (sample - chunk.startTime) / span));
					const { motion } = chunk;
					const amount = Math.min(1, span / CINERAMA_TUNING.hero.motionRefSec);
					const driftX = motion ? motion.xFrom * (1 - u) * amount : 0;
					const driftY = motion ? motion.yFrom * (1 - u) * amount : 0;
					const glide = motion ? 1 + ((1 - u) * (motion.scaleFrom - 1) + u * (motion.scaleTo - 1)) * amount : 1;
					const entrance = .92 + .08 * fadeIn;
					set(element, "transform", `translate3d(${driftX.toFixed(3)}%, ${driftY.toFixed(3)}%, 0) scale(${(entrance * glide).toFixed(3)})`);
					const trackFrom = motion ? motion.trackFrom ?? 0 : 0;
					const trackTo = motion ? motion.trackTo ?? 0 : 0;
					if (trackFrom !== 0 || trackTo !== 0) {
						const scaledTrack = ((1 - u) * trackFrom + u * trackTo) * amount * textStyle.letterSpacing;
						set(element, "letterSpacing", `${(CINERAMA_TUNING.hero.baseTrackEm * textStyle.letterSpacing + scaledTrack).toFixed(4)}em`);
						set(element, "marginRight", `-${scaledTrack.toFixed(4)}em`);
					}
					if (chunk.fill && outline) {
						const filled = u * 100;
						const remain = (100 - filled).toFixed(2);
						const done = filled.toFixed(2);
						if (chunk.fillAxis === "y") {
							set(fill, "clipPath", `inset(0 0 ${remain}% 0)`);
							set(outline, "clipPath", `inset(${done}% 0 0 0)`);
						} else {
							set(fill, "clipPath", `inset(0 ${remain}% 0 0)`);
							set(outline, "clipPath", `inset(0 0 0 ${done}%)`);
						}
					}
				});
				return presence;
			}
		};
	};
	const RING_CORNER_RATIO = .4;
	const SVG_NS = "http://www.w3.org/2000/svg";
	let ringUid = 0;
	const roundedRectPath = (width, height, inset, radius) => {
		const m = inset;
		const r = Math.min(radius, Math.max(0, Math.min(width, height) / 2 - m - 1));
		const x0 = m + r;
		const x1 = width - m - r;
		const y0 = m + r;
		const y1 = height - m - r;
		return [
			`M ${x0} ${m}`,
			`L ${x1} ${m}`,
			`A ${r} ${r} 0 0 1 ${x1 + r} ${y0}`,
			`L ${x1 + r} ${y1}`,
			`A ${r} ${r} 0 0 1 ${x1} ${y1 + r}`,
			`L ${x0} ${y1 + r}`,
			`A ${r} ${r} 0 0 1 ${m} ${y1}`,
			`L ${m} ${y0}`,
			`A ${r} ${r} 0 0 1 ${x0} ${m}`,
			"Z"
		].join(" ");
	};
	const buildMarqueeRing = ({ marquee, palette, readOptions }) => {
		const stageMetrics = () => readOptions()?.stageMetrics ?? EMPTY_METRICS;
		const pct = marquee.bandPct;
		const bandFont = marquee.bandFontCq;
		const host = createDiv([
			"position:absolute",
			"inset:0",
			"pointer-events:none",
			...bandFontDeclarations(bandFont),
			"line-height:1",
			...bandSkinOf(palette, bandFont, marquee.textGlow)
		].join(";"));
		const ringEdges = ringEdgeDeclarations({
			edge: marquee.edge,
			edgeColor: marquee.edgeColor,
			edgeSides: marquee.edgeSides,
			glow: marquee.glow,
			palette,
			bandCq: pct
		});
		const frameFill = createDiv([
			"position:absolute",
			"inset:0",
			"pointer-events:none",
			"box-sizing:border-box",
			`border:${pct.toFixed(2)}vh solid transparent`,
			`border-width:${pct.toFixed(2)}cqh`,
			...bandTintDeclarations({
				fill: marquee.fill,
				fillColor: marquee.fillColor,
				palette,
				target: "ring"
			}),
			...ringEdges.ring
		].join(";"));
		const innerHalo = ringEdges.innerHalo.length > 0 ? createDiv([
			"position:absolute",
			"pointer-events:none",
			`inset:${pct.toFixed(2)}vh`,
			`inset:${pct.toFixed(2)}cqh`,
			...ringEdges.innerHalo
		].join(";")) : null;
		const outerHalo = ringEdges.outerHalo.length > 0 ? createDiv([
			"position:absolute",
			"inset:0",
			"pointer-events:none",
			...ringEdges.outerHalo
		].join(";")) : null;
		const svg = document.createElementNS(SVG_NS, "svg");
		svg.setAttribute("width", "100%");
		svg.setAttribute("height", "100%");
		const pathEl = document.createElementNS(SVG_NS, "path");
		pathEl.setAttribute("fill", "none");
		const uid = `cinerama-ring-${ringUid += 1}`;
		pathEl.setAttribute("id", uid);
		const text = document.createElementNS(SVG_NS, "text");
		text.setAttribute("dominant-baseline", "central");
		text.style.fill = "currentColor";
		text.setAttribute("xml:space", "preserve");
		text.style.whiteSpace = "pre";
		const textPath = document.createElementNS(SVG_NS, "textPath");
		textPath.setAttribute("href", `#${uid}`);
		text.append(textPath);
		svg.append(pathEl, text);
		host.append(frameFill);
		if (innerHalo) host.append(innerHalo);
		if (outerHalo) host.append(outerHalo);
		host.append(svg);
		const state = {
			ready: false,
			wrapPct: 25,
			unitPx: 0
		};
		const layout = () => {
			const width = host.clientWidth || 0;
			const height = host.clientHeight || 0;
			if (!(width > 0) || !(height > 0)) return false;
			const thickness = height * pct / 100;
			pathEl.setAttribute("d", roundedRectPath(width, height, thickness / 2, thickness * RING_CORNER_RATIO));
			const lap = pathEl.getTotalLength();
			if (!(lap > 0)) return false;
			const one = `${marquee.text}　`;
			const glyphs = Array.from(one).length;
			text.style.letterSpacing = "0px";
			textPath.textContent = one;
			const period = text.getComputedTextLength();
			if (!(period > 0) || !(glyphs > 0)) return false;
			let copies = Math.max(1, Math.round(lap / period));
			let spacing = (lap / copies - period) / glyphs;
			const limit = -CINERAMA_TUNING.marquee.tightenRatio * (period / glyphs);
			if (spacing < limit) {
				copies = Math.max(1, copies - 1);
				spacing = (lap / copies - period) / glyphs;
			}
			text.style.letterSpacing = `${spacing.toFixed(3)}px`;
			textPath.textContent = one.repeat(copies + 1);
			const total = text.getComputedTextLength();
			if (!(total > 0)) return false;
			state.wrapPct = 100 * (total / (copies + 1)) / lap;
			state.unitPx = total / (copies + 1);
			state.ready = true;
			return true;
		};
		let dead = false;
		document.fonts?.ready?.then(() => {
			if (dead) return;
			state.ready = false;
		});
		const observer = new ResizeObserver(() => {
			state.ready = false;
		});
		observer.observe(host);
		const phase = createPhaseAccumulator();
		const relayout = createRelayoutGate(host);
		return {
			root: host,
			update: (time) => {
				const { marqueeSpeed } = readOptions();
				relayout.nextFrame();
				if (!state.ready) {
					if (relayout.allowed()) layout();
					if (!state.ready) return;
				}
				const period = state.ready ? resolvePeriod(marquee, {
					marqueeSpeed,
					unitPx: state.unitPx,
					horizontal: false,
					metrics: stageMetrics()
				}) : 0;
				if (!(period > 0)) return;
				const shift = phase(time, 1 / period);
				const wrapped = (marquee.orbit * shift * state.wrapPct % state.wrapPct + state.wrapPct) % state.wrapPct - state.wrapPct;
				textPath.setAttribute("startOffset", `${wrapped.toFixed(4)}%`);
			},
			dispose: () => {
				dead = true;
				observer.disconnect();
			}
		};
	};
	const bandFontDeclarations = (bandFontCq) => {
		const value = (Number.isFinite(bandFontCq) ? bandFontCq : 0).toFixed(2);
		return [`font-size:max(12px, ${value}cqh)`, `font-size:max(12px, min(${value}cqh, ${value}cqw))`];
	};
	const bandTintDeclarations = ({ fill, fillColor, palette, target }) => {
		if (fill !== "tint") return [];
		const tune = CINERAMA_TUNING.marquee.edge;
		const wash = `color-mix(in srgb, ${pickBandColor(palette, fillColor)} ${palette?.dark ? tune.tintAlphaDark : tune.tintAlphaLight}%, transparent)`;
		return [target === "ring" ? `border-color:${wash}` : `background:${wash}`];
	};
	const pickBandColor = (palette, axis) => {
		const accent = palette?.accent ?? "#ffffff";
		return axis === "secondary" ? palette?.secondary ?? accent : accent;
	};
	const resolveBandEdgeColor = (palette, edgeColor, tier) => {
		if (edgeColor === "accent" || edgeColor === "secondary") return pickBandColor(palette, edgeColor);
		return pickBandColor(palette, tier === "solid" ? "secondary" : "accent");
	};
	const bandEdgeDeclarations = ({ edge, edgeColor, edgeSides, glow, palette, bandCq, inward }) => {
		if (!edge || edge === "none") return {
			layers: [],
			drift: null
		};
		const tune = CINERAMA_TUNING.marquee.edge;
		const color = resolveBandEdgeColor(palette, edgeColor, edge);
		const strength = clamp(Number(glow) || 0, 0, 1.5);
		const response = tune.alphaFloor + (1 - tune.alphaFloor) * strength;
		const mixed = (base, percent) => `color-mix(in srgb, ${base} ${Math.round(clamp(percent, 0, 100))}%, transparent)`;
		const towardCenter = inward === void 0 ? 1 : Math.sign(inward) || 1;
		const towardScreenEdge = -towardCenter;
		const both = edgeSides === "both";
		if (edge === "solid") {
			const hairline = (dir) => `inset 0 ${-dir * tune.solidOffsetPx}px 0 0 ${mixed(color, tune.solidAlpha)}`;
			const lines = [hairline(towardCenter)];
			if (both) lines.push(hairline(towardScreenEdge));
			return {
				layers: [`box-shadow:${lines.join(", ")}`],
				drift: null
			};
		}
		const halo = (unit) => {
			const blurOf = (ratio) => Math.max(0, bandCq * ratio * strength).toFixed(2);
			const ring = (inset, ratio, ink) => `${inset ? "inset " : ""}0 0 ${blurOf(ratio)}${unit} ${ink}`;
			const edgeInk = palette?.dark ? (alpha) => mixed(color, alpha) : (alpha) => mixed(mixed(color, tune.darkMix), alpha);
			if (!palette?.dark) return {
				border: [
					ring(true, tune.grooveRatio, edgeInk(tune.grooveAlpha * response)),
					ring(false, tune.spillRatio, edgeInk(tune.grooveSpillAlpha * response)),
					ring(true, tune.spillRatio, edgeInk(tune.grooveSpillAlpha * response))
				],
				screenEdge: both ? [ring(true, tune.grooveRatio, edgeInk(tune.grooveAlpha * response)), ring(true, tune.spillRatio, edgeInk(tune.grooveSpillAlpha * response))] : []
			};
			return {
				border: [
					ring(true, tune.coreRatio, edgeInk(tune.coreAlpha * response)),
					ring(true, tune.midRatio, edgeInk(tune.innerAlpha * response)),
					ring(false, tune.outerRatio, edgeInk(tune.wideAlpha * response))
				],
				screenEdge: both ? [
					ring(true, tune.coreRatio, edgeInk(tune.coreAlpha * response)),
					ring(true, tune.outerRatio, edgeInk(tune.outerAlpha * response)),
					ring(true, tune.midRatio, edgeInk(tune.wideAlpha * response))
				] : []
			};
		};
		const cqHalo = halo("cqh");
		const vhHalo = halo("vh");
		const shadowOf = (decls) => decls.length > 0 ? `box-shadow:${decls.join(", ")}` : null;
		return {
			layers: [shadowOf(vhHalo.screenEdge), shadowOf(cqHalo.screenEdge)].filter(Boolean),
			halo: [shadowOf(vhHalo.border), shadowOf(cqHalo.border)].filter(Boolean)
		};
	};
	const ringEdgeDeclarations = ({ edge, edgeColor, edgeSides, glow, palette, bandCq }) => {
		const empty = {
			ring: [],
			innerHalo: [],
			outerHalo: []
		};
		if (!edge || edge === "none") return empty;
		const tune = CINERAMA_TUNING.marquee.edge;
		const color = resolveBandEdgeColor(palette, edgeColor, edge);
		const strength = clamp(Number(glow) || 0, 0, 1.5);
		const response = tune.alphaFloor + (1 - tune.alphaFloor) * strength;
		const mixed = (base, percent) => `color-mix(in srgb, ${base} ${Math.round(clamp(percent, 0, 100))}%, transparent)`;
		const ink = (percent) => palette?.dark ? mixed(color, percent) : mixed(mixed(color, tune.darkMix), percent);
		const both = edgeSides === "both";
		if (edge === "solid") return {
			ring: [`box-shadow:inset 0 0 0 1px ${mixed(color, tune.solidAlpha)}`],
			innerHalo: [],
			outerHalo: both ? [`box-shadow:inset 0 0 0 1px ${mixed(color, tune.solidAlpha)}`] : []
		};
		const ring = [];
		const innerHalo = [];
		const outerHalo = [];
		["vh", "cqh"].forEach((unit) => {
			const by = (ratio) => Math.max(0, bandCq * ratio * strength).toFixed(2);
			const toBand = by(tune.wideRatio);
			const toCenter = by(tune.midRatio);
			const toCore = by(tune.coreRatio);
			const near = by(tune.wideRatio);
			if (!palette?.dark) {
				const groove = ink(tune.grooveAlpha * response);
				const grooveSpill = ink(tune.grooveSpillAlpha * response);
				ring.push(`box-shadow:inset 0 0 ${by(tune.grooveRatio)}${unit} ${groove}`);
				innerHalo.push(`box-shadow:0 0 ${near}${unit} ${grooveSpill}`);
				if (both) outerHalo.push(`box-shadow:inset 0 0 ${by(tune.grooveRatio)}${unit} ${groove}, inset 0 0 ${near}${unit} ${grooveSpill}`);
				return;
			}
			const core = `inset 0 0 ${toCore}${unit} ${ink(tune.coreAlpha * response)}`;
			const toCenterLayer = `inset 0 0 ${toCenter}${unit} ${ink(tune.innerAlpha * response)}`;
			const toEdgeLayer = `inset 0 0 ${near}${unit} ${ink(tune.wideAlpha * response)}`;
			const outerToBand = `inset 0 0 ${by(tune.outerRatio)}${unit} ${ink(tune.outerAlpha * response)}`;
			ring.push(`box-shadow:${core}, ${toCenterLayer}`);
			innerHalo.push(`box-shadow:0 0 ${toBand}${unit} ${ink(tune.wideAlpha * response)}`);
			if (both) outerHalo.push(`box-shadow:${core}, ${outerToBand}, ${toEdgeLayer}`);
		});
		return {
			ring,
			innerHalo,
			outerHalo
		};
	};
	const bandBox = (slot, pct) => slot === "top" ? [
		"top:0",
		"left:0",
		"right:0",
		`height:${pct}%`
	] : [
		"bottom:0",
		"left:0",
		"right:0",
		`height:${pct}%`
	];
	const repeatBandText = (text, count) => `${repeatText(text, count)}　`;
	const fillBandText = (box, inner, band) => {
		const { repeatMin, repeatMax, widthSafety } = CINERAMA_TUNING.marquee;
		const limit = box.clientWidth || 0;
		if (!(limit > 0)) return 0;
		inner.textContent = repeatBandText(band.text, 2);
		const period = (inner.scrollWidth || 0) / 2;
		if (!(period > 0)) return 0;
		const copies = clamp(Math.ceil(limit * widthSafety / period) + 1, repeatMin, repeatMax);
		inner.textContent = repeatBandText(band.text, copies);
		return copies;
	};
	const bandUnitPxOf = (entry) => {
		if (!entry || !(entry.cycle > 0)) return 0;
		const width = entry.inner?.scrollWidth || 0;
		return width > 0 ? width / entry.cycle : 0;
	};
	const measureBandGlyph = (inner) => {
		const text = inner?.firstChild;
		if (!text || text.nodeType !== 3 || !(text.length > 0)) return null;
		const range = document.createRange();
		try {
			range.setStart(text, 0);
			range.setEnd(text, 1);
			const rect = range.getBoundingClientRect();
			if (!rect || !(rect.height > 0)) return null;
			const origin = inner.getBoundingClientRect();
			return {
				top: rect.top - origin.top,
				height: rect.height
			};
		} catch {
			return null;
		}
	};
	const bandMinHeightOf = (inkHeight) => {
		const ink = Number(inkHeight) || 0;
		if (!(ink > 0)) return 0;
		return ink / (1 - 2 * CINERAMA_TUNING.marquee.edge.edgeClearanceRatio);
	};
	const buildMarqueeBands = ({ marquee, palette, set, readOptions }) => {
		const stageMetrics = () => readOptions()?.stageMetrics ?? EMPTY_METRICS;
		const pct = marquee.bandPct;
		const bandFont = marquee.bandFontCq;
		const tune = CINERAMA_TUNING.marquee.edge;
		const host = createDiv([
			"position:absolute",
			"inset:0",
			"pointer-events:none",
			...bandSkinOf(palette, bandFont, marquee.textGlow)
		].join(";"));
		const edgeDriftGain = clamp(Number(readOptions().marqueeEdgeDrift) || 0, 0, 3);
		const bands = marquee.bands.map((band) => {
			const edge = bandEdgeDeclarations({
				edge: marquee.edge,
				edgeColor: marquee.edgeColor,
				edgeSides: marquee.edgeSides,
				glow: marquee.glow,
				palette,
				bandCq: pct,
				inward: band.slot === "top" ? 1 : -1
			});
			const boxStyle = [
				"position:absolute",
				"overflow:hidden",
				...bandBox(band.slot, pct),
				...bandTintDeclarations({
					fill: marquee.fill,
					fillColor: marquee.fillColor,
					palette,
					target: "band"
				})
			];
			const overscan = clamp(Number(tune.edgeHaloOverscan) || 0, 0, 2) * 100;
			const haloNode = edge.halo.length > 0 ? createDiv([
				"position:absolute",
				`left:-${overscan}%`,
				`right:-${overscan}%`,
				band.slot === "top" ? `top:${pct}%` : `bottom:${pct}%`,
				band.slot === "top" ? "bottom:0" : "top:0",
				"pointer-events:none",
				...edge.halo
			].join(";")) : null;
			const screenEdgeNode = edge.layers.length > 0 ? createDiv([
				"position:absolute",
				band.slot === "top" ? "top:0" : "bottom:0",
				`left:-${overscan}%`,
				`right:-${overscan}%`,
				`height:${pct}%`,
				"pointer-events:none",
				...edge.layers
			].join(";")) : null;
			const drifting = Boolean(haloNode) && edgeDriftGain > 0;
			const box = createDiv(boxStyle.join(";"));
			const inner = createDiv([
				"position:absolute",
				"left:0",
				"top:0",
				"display:flex",
				"align-items:center",
				"white-space:nowrap",
				"will-change:transform",
				"letter-spacing:0.12em",
				...bandFontDeclarations(bandFont),
				"line-height:1"
			].join(";"));
			inner.textContent = repeatBandText(band.text, marquee.repeat);
			box.append(inner);
			if (screenEdgeNode) host.append(screenEdgeNode);
			host.append(box);
			if (haloNode) host.append(haloNode);
			const alignInner = () => {
				const boxHeight = box.clientHeight || 0;
				const lineHeight = inner.scrollHeight || inner.clientHeight || 0;
				if (!(boxHeight > 0) || !(lineHeight > 0)) return false;
				const glyph = measureBandGlyph(inner);
				const inkHeight = glyph && glyph.height > lineHeight ? glyph.height : lineHeight;
				const inkOffset = glyph ? glyph.top : 0;
				const centering = (boxHeight - inkHeight) / 2 - inkOffset;
				set(inner, "marginTop", `${centering.toFixed(2)}px`);
				const overhang = Math.max(0, -centering);
				const width = (box.clientWidth || 0) > 0 ? `${overhang.toFixed(2)}px` : "0px";
				set(inner, "marginLeft", `-${width}`);
				set(inner, "marginRight", `-${width}`);
				const needed = bandMinHeightOf(inkHeight, boxHeight);
				set(box, "minHeight", needed > boxHeight ? `${needed.toFixed(2)}px` : "");
				if (needed > boxHeight) set(inner, "marginTop", `${(centering + (needed - boxHeight) / 2).toFixed(2)}px`);
				return true;
			};
			return {
				box,
				inner,
				band,
				cycle: marquee.repeat,
				unitPx: 0,
				filled: false,
				haloNode,
				drifting,
				alignInner
			};
		});
		const observer = new ResizeObserver(() => {
			bands.forEach((entry) => {
				entry.filled = false;
			});
		});
		observer.observe(host);
		let dead = false;
		document.fonts?.ready?.then(() => {
			if (dead) return;
			bands.forEach((entry) => {
				entry.filled = false;
			});
		});
		const phase = createPhaseAccumulator();
		const relayout = createRelayoutGate(host);
		return {
			root: host,
			update: (time) => {
				const { marqueeSpeed } = readOptions();
				relayout.nextFrame();
				const canMeasure = relayout.allowed();
				const period = resolvePeriod(marquee, {
					marqueeSpeed,
					unitPx: bandUnitPxOf(bands[0]),
					metrics: stageMetrics()
				});
				const shift = period > 0 ? phase(time, 1 / period) : 0;
				bands.forEach((entry) => {
					const { box, inner, band } = entry;
					if (!entry.filled && canMeasure) {
						entry.alignInner();
						const copies = fillBandText(box, inner, band);
						if (copies > 0) {
							entry.cycle = copies;
							entry.unitPx = bandUnitPxOf(entry);
							entry.filled = true;
						}
					}
					const m = marquee.orbit > 0 ? -shift : shift - 1;
					const offset = ((Math.abs(band.rotate) === 180 ? m + 1 : band.reverse ? -1 - m : m) * 100 / entry.cycle).toFixed(4);
					set(inner, "transform", `rotate(${band.rotate}deg) translateX(${offset}%)`);
					if (entry.haloNode && entry.drifting) {
						const walk = Math.sin(shift * Math.PI * 2);
						const along = walk * tune.edgeDriftSpan * (entry.band.slot === "top" ? 1 : -1);
						set(entry.haloNode, "transform", `translate3d(0, ${along.toFixed(2)}%, 0)`);
						set(entry.haloNode, "opacity", along === 0 ? "1" : (tune.edgeDriftFloor + (1 - tune.edgeDriftFloor) * Math.cos(walk * Math.PI / 2) ** 2).toFixed(3));
					}
				});
			},
			dispose: () => {
				dead = true;
				observer.disconnect();
			}
		};
	};
	const fillRibbonText = (inner, text, { limit = 0 } = {}) => {
		const { repeatMin, repeatMax, widthSafety } = CINERAMA_TUNING.ribbon;
		const measure = () => typeof inner.scrollWidth === "number" ? inner.scrollWidth : 0;
		inner.textContent = text;
		const singlePx = measure();
		if (!(singlePx > 0)) {
			inner.textContent = repeatText(text, repeatMin);
			return {
				copies: repeatMin,
				unitPx: 0
			};
		}
		inner.textContent = repeatText(text, 2);
		const unitPx = singlePx + Math.max(0, measure() - 2 * singlePx);
		const copies = clamp(Math.ceil(limit * widthSafety / unitPx) + 1, repeatMin, repeatMax);
		inner.textContent = repeatText(text, copies);
		return {
			copies,
			unitPx
		};
	};
	const ribbonSkin = (palette) => {
		const accent = palette.accent ?? "#8fc7ff";
		const ink = palette.background ?? "#ffffff";
		if (palette.dark) return {
			fill: accent,
			ink,
			shadow: [
				`0 0 24px color-mix(in srgb, ${accent} 60%, transparent)`,
				"0 6px 16px rgba(0,0,0,0.45)",
				"0 1px 0 rgba(255,255,255,0.3)"
			].join(", "),
			shadeLight: 1.4,
			shadeDark: .5
		};
		return {
			fill: accent,
			ink,
			shadow: ["0 6px 18px rgba(0,0,0,0.55)", "0 1px 0 rgba(255,255,255,0.12)"].join(", "),
			shadeLight: 1,
			shadeDark: .9
		};
	};
	const buildRibbon = ({ plan, style, palette, set, readOptions, relay }) => {
		const host = createDiv("position:absolute;inset:0;overflow:hidden;");
		const { textPxPerSec, travelSlackSec, travelTailSec } = CINERAMA_TUNING.ribbon;
		const skin = ribbonSkin(palette);
		const strips = [...style.strips].sort((left, right) => right.topPct - left.topPct).map((strip) => {
			const outer = createDiv([
				"position:absolute",
				"display:flex",
				"align-items:center",
				"overflow:hidden",
				"left:-40%",
				"right:-40%",
				`top:${strip.topPct.toFixed(2)}%`,
				`height:${strip.thicknessVh.toFixed(2)}vh`,
				`font-size:clamp(10px, ${strip.fontVh.toFixed(2)}vh, ${strip.thicknessVh.toFixed(2)}cqh)`,
				"line-height:1",
				`background:${skin.fill}`,
				`color:${skin.ink}`,
				"padding:0",
				"font-weight:800",
				"letter-spacing:0.05em",
				`box-shadow:${skin.shadow}`,
				"will-change:transform"
			].join(";"));
			const shadeStart = strip.shadeStart;
			const shadeSpan = strip.shadeSpan;
			const lightAlpha = clamp(strip.shadeStrength * skin.shadeLight, 0, .55);
			const darkAlpha = clamp(strip.shadeStrength * skin.shadeDark, 0, .55);
			const shading = createDiv([
				"position:absolute",
				"inset:0",
				"pointer-events:none",
				`background:linear-gradient(${strip.shadeAngle.toFixed(1)}deg, rgba(255,255,255,0) ${shadeStart.toFixed(1)}%, rgba(255,255,255,${lightAlpha.toFixed(3)}) ${(shadeStart + shadeSpan * .5).toFixed(1)}%, rgba(255,255,255,0) ${(shadeStart + shadeSpan).toFixed(1)}%, rgba(0,0,0,0) ${(shadeStart + shadeSpan + 12).toFixed(1)}%, rgba(0,0,0,${darkAlpha.toFixed(3)}) ${Math.min(96, shadeStart + shadeSpan * 1.5 + 12).toFixed(1)}%, rgba(0,0,0,0) 100%)`
			].join(";"));
			const inner = createDiv([
				"position:absolute",
				"left:0",
				"top:0",
				"height:100%",
				"display:flex",
				"align-items:center",
				"white-space:nowrap",
				"will-change:transform"
			].join(";"));
			inner.textContent = repeatText(strip.text, strip.repeat);
			outer.append(shading, inner);
			host.append(outer);
			return {
				outer,
				inner,
				strip,
				unitPx: 0,
				pxPerSec: 0,
				filled: false,
				exitDistPx: 0,
				enterDistPx: 0,
				maxTravelPx: 0
			};
		});
		const clampPxFor = (strip) => {
			const reference = Number(strip.driftClampPx);
			if (!Number.isFinite(reference) || reference <= 0) return CINERAMA_TUNING.ribbon.driftClampPx;
			const height = host.clientHeight || 0;
			return height > 0 ? reference * height / 1e3 : reference;
		};
		const relayout = createRelayoutGate(host);
		const observer = new ResizeObserver(() => {
			strips.forEach((entry) => {
				entry.filled = false;
			});
		});
		observer.observe(host);
		let dead = false;
		document.fonts?.ready?.then(() => {
			if (dead) return;
			strips.forEach((entry) => {
				entry.filled = false;
			});
		});
		const layout = (entry) => {
			const { outer, inner, strip } = entry;
			const width = host.clientWidth || 0;
			const height = host.clientHeight || 0;
			if (!(width > 0) || !(height > 0)) return false;
			const thicknessPx = outer.offsetHeight || 0;
			const centerFrac = clamp(strip.topPct / 100 + thicknessPx / (2 * height), 0, 1);
			const need = ribbonBoxLength(width, height, strip.angleDeg, centerFrac, clampPxFor(strip));
			entry.pxPerSec = textPxPerSec * width;
			const span = Math.max(0, (plan.window?.endTime ?? 0) - (plan.window?.startTime ?? 0));
			const travelPx = entry.pxPerSec * (span + Math.max(travelSlackSec, travelTailSec));
			const { copies, unitPx } = fillRibbonText(inner, strip.text, { limit: need + travelPx });
			if (!(unitPx > 0)) return false;
			const usable = Math.max(width, (copies - 1) * unitPx);
			const overflowPct = ribbonOverflowPct(Math.min(need, usable), width);
			set(outer, "left", `-${overflowPct.toFixed(2)}%`);
			set(outer, "right", `-${overflowPct.toFixed(2)}%`);
			const boxLength = width * (1 + 2 * overflowPct / 100);
			entry.exitDistPx = Math.max(1, ribbonExitDistance(width, height, strip.angleDeg, centerFrac, boxLength, strip.ripDir ?? 1) * 1.05);
			entry.enterDistPx = Math.max(1, ribbonExitDistance(width, height, strip.angleDeg, centerFrac, boxLength, strip.flyDir ?? 1) * 1.05);
			entry.maxTravelPx = Math.max(0, Math.min(entry.pxPerSec * (span + travelTailSec), usable - boxLength));
			entry.unitPx = unitPx;
			entry.filled = true;
			return copies > 0;
		};
		return {
			root: host,
			update: (time) => {
				const { ribbonDrift } = readOptions();
				let presence = 0;
				relayout.nextFrame();
				const canMeasure = relayout.allowed();
				strips.forEach((entry) => {
					const { outer, inner, strip } = entry;
					const laid = entry.filled || canMeasure && layout(entry);
					const driftOrigin = strip.driftOrigin ?? plan.window?.startTime ?? 0;
					const vel = CINERAMA_TUNING.ribbon.driftVelPxPerSec * (strip.driftVelScale ?? 1) * ribbonDrift;
					const { clampPx, drift } = resolveCineramaRibbonDriftFrame(strip, time, {
						driftOrigin,
						vel,
						clampPx: clampPxFor(strip)
					});
					const { opacity, axialPx: axial, swingDeg: swing } = resolveCineramaRelayStripFrame(strip, relay, time, {
						exitPx: entry.exitDistPx,
						enterPx: entry.enterDistPx
					});
					set(outer, "opacity", opacity.toFixed(3));
					set(outer, "transform", `translate3d(0, ${drift.toFixed(3)}px, 0) rotate(${(strip.angleDeg + swing).toFixed(2)}deg) translateX(${axial.toFixed(3)}px)`);
					if (!laid) return;
					presence = Math.max(presence, opacity);
					const elapsed = Math.max(0, time - (plan.window?.startTime ?? 0));
					set(inner, "transform", `translateX(${(-Math.min(elapsed * entry.pxPerSec, entry.maxTravelPx)).toFixed(3)}px)`);
				});
				return presence;
			},
			dispose: () => {
				dead = true;
				observer.disconnect();
			}
		};
	};
	const CINERAMA_STYLE_BUILDERS = {
		"hero-type": buildHero,
		"small-type": buildSmallType,
		"ribbon-collage": buildRibbon
	};
	const buildStyleLayer = ({ kind, plan, style, palette, set, readOptions, relay, retainTail }) => {
		if (kind === "ribbon-collage" && !(style?.strips?.length > 0)) return {
			root: createDiv("position:absolute;inset:0;"),
			update: () => 0,
			kind
		};
		return (CINERAMA_STYLE_BUILDERS[kind] ?? buildSmallType)({
			plan,
			style,
			palette,
			set,
			readOptions,
			relay,
			retainTail
		});
	};
	const cineramaOutgoingKeepsMoving = (layer) => layer?.kind === "ribbon-collage";
	const buildCineramaLayer = ({ plan, palette, options, getOptions, getBandOptions, contentBounds = null, relay = null, retainTail = false }) => {
		const set = createStyleWriter();
		const readOptions = getOptions ?? (() => options ?? resolveCineramaOptions());
		const resolved = options ?? readOptions();
		const readBandOptions = getBandOptions ?? readOptions;
		const kind = resolveCineramaStyleKind(plan);
		const marquee = resolveCineramaMarquee(resolved.marquee, plan, kind, readBandOptions());
		let style = resolveCineramaStyle(kind, plan, resolved, marquee);
		if (relay?.exit && Array.isArray(style.strips)) style = {
			...style,
			strips: markRibbonRelayExitStrips(style.strips, ribbonRelaySeed(plan, relay.exit.nextPlan))
		};
		const root = createDiv("position:absolute;inset:0;");
		root.dataset.cineramaLayer = kind;
		const envelope = createDiv("position:absolute;inset:0;");
		const main = buildStyleLayer({
			kind,
			plan,
			style,
			palette,
			set,
			readOptions,
			relay,
			retainTail
		});
		envelope.append(main.root);
		const bands = marquee ? marquee.kind === "marquee-frame" ? buildMarqueeRing({
			marquee,
			palette,
			readOptions: readBandOptions
		}) : buildMarqueeBands({
			marquee,
			palette,
			set,
			readOptions: readBandOptions
		}) : null;
		const contentViewport = contentBounds && bands ? createDiv("position:absolute;overflow:hidden;container-type:size;box-sizing:border-box;") : null;
		if (contentViewport) {
			contentViewport.dataset.cineramaContent = "true";
			Object.assign(contentViewport.style, {
				left: contentBounds.left + "px",
				top: contentBounds.top + "px",
				width: contentBounds.width + "px",
				height: contentBounds.height + "px"
			});
			contentViewport.append(envelope);
			root.append(contentViewport);
		} else root.append(envelope);
		if (bands) bands.root.dataset.cineramaBands = marquee.kind;
		if (bands) root.append(bands.root);
		const update = (time) => {
			const presence = main.update(time);
			if (bands) bands.update(time);
			return typeof presence === "number" ? presence : 1;
		};
		update(plan.window.startTime);
		return {
			root,
			contentViewport,
			envelope,
			bands: bands ? bands.root : null,
			update,
			kind,
			dispose: () => {
				main.dispose?.();
				bands?.dispose?.();
			}
		};
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cinerama/cineramaSettingsSchema.mjs
	const CHOICE_OPTIONS = {
		marquee: CINERAMA_MARQUEE_VALUES,
		marqueeFill: CINERAMA_MARQUEE_FILL_VALUES,
		marqueeFillColor: CINERAMA_MARQUEE_FILL_COLOR_VALUES,
		marqueeEdge: CINERAMA_MARQUEE_EDGE_VALUES,
		marqueeEdgeColor: CINERAMA_MARQUEE_EDGE_COLOR_VALUES,
		marqueeEdgeSides: CINERAMA_MARQUEE_EDGE_SIDES_VALUES,
		heroFillAxis: CINERAMA_HERO_FILL_AXIS_VALUES
	};
	const CHOICE_LABELS = {
		heroFillAxis: {
			both: {
				"zh-CN": "自动",
				en: "Auto"
			},
			x: {
				"zh-CN": "水平",
				en: "Horizontal"
			},
			y: {
				"zh-CN": "竖直",
				en: "Vertical"
			}
		},
		marquee: {
			off: {
				"zh-CN": "关",
				en: "Off"
			},
			auto: {
				"zh-CN": "自动",
				en: "Auto"
			},
			bands: {
				"zh-CN": "双带",
				en: "Two bands"
			},
			frame: {
				"zh-CN": "四边",
				en: "Four sides"
			}
		},
		marqueeFill: {
			none: {
				"zh-CN": "不填色",
				en: "None"
			},
			tint: {
				"zh-CN": "淡色底",
				en: "Tint"
			}
		},
		marqueeFillColor: {
			accent: {
				"zh-CN": "强调色",
				en: "Accent"
			},
			secondary: {
				"zh-CN": "辅助色",
				en: "Secondary"
			}
		},
		marqueeEdge: {
			none: {
				"zh-CN": "不画边",
				en: "None"
			},
			solid: {
				"zh-CN": "实线",
				en: "Solid"
			},
			glow: {
				"zh-CN": "辉光",
				en: "Glow"
			}
		},
		marqueeEdgeColor: {
			auto: {
				"zh-CN": "跟随",
				en: "Auto"
			},
			accent: {
				"zh-CN": "强调色",
				en: "Accent"
			},
			secondary: {
				"zh-CN": "辅助色",
				en: "Secondary"
			}
		},
		marqueeEdgeSides: {
			inner: {
				"zh-CN": "内侧",
				en: "Inner"
			},
			both: {
				"zh-CN": "双侧",
				en: "Both"
			}
		}
	};
	const GROUPS = {
		"内容与概率": {
			"title": {
				"zh-CN": "内容与概率",
				"en": "Content & odds"
			},
			"hint": {
				"zh-CN": "屏幕上出现什么，以及各占多少。排版本体每句按三项之比抽一个，排版落点同理：只看比例，不必加起来是 1；拖到 0 就是不再出现它。",
				"en": "What appears on screen, and in what proportion. A layout body is drawn per line from the three weights, and the placement weights work the same way: only the ratio matters, and they need not add up to 1. Drag one to 0 to drop it."
			}
		},
		"歌词处理": {
			"title": {
				"zh-CN": "歌词处理",
				"en": "Lyric treatment"
			},
			"hint": {
				"zh-CN": "整首歌词怎么被切分与处理。前三项每句掷点，同一首歌每次播放结果一致。",
				"en": "How the lyrics get split and treated. The first three are drawn per line and stay identical across replays of the same song."
			}
		},
		"文字样式": {
			"title": {
				"zh-CN": "文字样式",
				"en": "Type style"
			},
			"hint": {
				"zh-CN": "大字报与小字报共用的一份字形与疏密，1 就是设计默认。斜切丝带与跑马灯带上的字另有自己的尺度，不受这组影响。",
				"en": "One shared type treatment for hero and small type, where 1 is the design default. Ribbon and marquee text keep their own scales and are not affected."
			}
		},
		"跑马灯带": {
			"title": {
				"zh-CN": "跑马灯带",
				"en": "Marquee bands"
			},
			"hint": {
				"zh-CN": "叠加大字报与小字报的一层，斜切丝带不与它同现。可以是一条横带，也可以绕屏一圈。",
				"en": "A layer added on top of hero and small type, never combined with ribbons. Either two bands across the screen or one ring around it."
			}
		},
		"斜切丝带": {
			"title": {
				"zh-CN": "斜切丝带",
				"en": "Ribbons"
			},
			"hint": {
				"zh-CN": "抽到斜切丝带时这一叠胶带长什么样。丝带整句上带、自己上下漂移，文字沿带滚动，两个速度互不牵动。",
				"en": "What the tape stack looks like when the ribbon body is drawn. A whole line per ribbon; the stack drifts up and down while the text scrolls along it, and the two speeds are independent."
			}
		}
	};
	const CINERAMA_SETTINGS_SCHEMA = [
		{
			key: "heroWeight",
			type: "number",
			group: GROUPS["内容与概率"].title,
			label: {
				"zh-CN": "大字报",
				"en": "Hero type"
			},
			description: {
				"zh-CN": "整行按词切块、逐块闪现，每块都在屏内。",
				"en": "The line is cut into word chunks and flashes chunk by chunk; every chunk stays on screen."
			},
			min: 0,
			max: 1,
			step: .05,
			defaultValue: .4
		},
		{
			key: "smallWeight",
			type: "number",
			group: GROUPS["内容与概率"].title,
			label: {
				"zh-CN": "小字报",
				"en": "Small type"
			},
			description: {
				"zh-CN": "兜底样式，任何行都排得下，整行一个字号。",
				"en": "The fallback: any line fits, one size for the whole line."
			},
			min: 0,
			max: 1,
			step: .05,
			defaultValue: .2
		},
		{
			key: "ribbonWeight",
			type: "number",
			group: GROUPS["内容与概率"].title,
			label: {
				"zh-CN": "斜切丝带",
				"en": "Ribbons"
			},
			description: {
				"zh-CN": "整句上带、斜切拼贴，不与跑马灯带同现。",
				"en": "The whole line on skewed ribbons; never shown together with the marquee."
			},
			min: 0,
			max: 1,
			step: .05,
			defaultValue: .4
		},
		{
			key: "layoutEarlyWeight",
			type: "number",
			group: GROUPS["内容与概率"].title,
			label: {
				"zh-CN": "偏置落点",
				"en": "Off-centre placement"
			},
			description: {
				"zh-CN": "上/下三分之一、左右两栏这几档合在一起的权重。它们都离开画面正中，给多了整屏居中的那一档就少。",
				"en": "Weight of the upper / lower third and the left / right bands grouped together. They all leave the centre, so more of them means fewer fully-centred lines."
			},
			min: 0,
			max: 1,
			step: .05,
			defaultValue: 1
		},
		{
			key: "layoutLetterboxWeight",
			type: "number",
			group: GROUPS["内容与概率"].title,
			label: {
				"zh-CN": "宽银幕字幕条",
				"en": "Letterbox strip"
			},
			description: {
				"zh-CN": "电影字幕那一档：字号更小、字距更宽，压在屏体下缘。",
				"en": "The cinema-subtitle tier: smaller type, wider tracking, pressed against the bottom edge."
			},
			min: 0,
			max: 1,
			step: .05,
			defaultValue: .5
		},
		{
			key: "heroChunkChance",
			type: "number",
			group: GROUPS["歌词处理"].title,
			label: {
				"zh-CN": "并词强度",
				"en": "Word-join"
			},
			description: {
				"zh-CN": "大字报按词分词，收一个词后按此概率再并下一个。0 最碎，一词一闪；1 装得下就并到底。",
				"en": "Hero type segments by word: after each word it keeps joining at this chance. 0 is the most fragmented, one word per flash; 1 joins while it fits."
			},
			min: 0,
			max: 1,
			step: .05,
			defaultValue: .55
		},
		{
			key: "unitStagger",
			type: "number",
			group: GROUPS["歌词处理"].title,
			label: {
				"zh-CN": "逐段落位节奏",
				"en": "Segment cadence"
			},
			description: {
				"zh-CN": "整行各段落位的快慢。调大各段叠得多，像一道扫过去；调小一段一段点着来。不改出词的时刻。",
				"en": "How fast the segments settle in. Higher overlaps them into one sweep, lower ticks them out one by one. The moments themselves never move."
			},
			min: .4,
			max: 2,
			step: .05,
			defaultValue: .6
		},
		{
			key: "heroMotion",
			type: "number",
			group: GROUPS["歌词处理"].title,
			label: {
				"zh-CN": "块级运动强度",
				"en": "Chunk motion"
			},
			description: {
				"zh-CN": "大字报每块挂住时的持续动作幅度：推近、拉远、横移、摊开一起缩。0 落定后完全不动，1 是设计默认。填色的块本来就不动。",
				"en": "Amplitude of the sustained per-chunk motion: push, pull, slide and spread scale together. 0 freezes chunks once settled, 1 is the design default. Filled chunks never move anyway."
			},
			min: 0,
			max: 1.5,
			step: .05,
			defaultValue: 1
		},
		{
			key: "heroFillAxis",
			type: "select",
			group: GROUPS["歌词处理"].title,
			label: {
				"zh-CN": "填色方向",
				"en": "Fill direction"
			},
			description: {
				"zh-CN": "大字报填色推进的方向。自动按块抽横或竖，相邻两块不重复；钉死之后整首只走一个方向。",
				"en": "Direction the fill sweeps. Auto draws it per chunk, horizontal or vertical and never twice in a row; pinning it locks the whole song to one direction."
			},
			defaultValue: "both",
			options: CHOICE_OPTIONS.heroFillAxis.map((value) => ({
				value,
				label: CHOICE_LABELS.heroFillAxis[value]
			}))
		},
		{
			key: "fillChance",
			type: "number",
			group: GROUPS["歌词处理"].title,
			label: {
				"zh-CN": "填色概率",
				"en": "Fill odds"
			},
			description: {
				"zh-CN": "填色的出现概率倍率，1 是设计默认，本来就只在长块上偶尔出现。拖到 0 整首不填色，那些块改做运动。",
				"en": "Multiplier on the odds of the fill, which is already rare and only on longer chunks at the design default of 1. At 0 nothing fills and those chunks take a motion instead."
			},
			min: 0,
			max: 1,
			step: .05,
			defaultValue: 1
		},
		{
			key: "fontScale",
			type: "number",
			group: GROUPS["文字样式"].title,
			label: {
				"zh-CN": "字号",
				"en": "Type size"
			},
			description: {
				"zh-CN": "在不把词挤出屏的安全字号上再乘一次。调大就可能出屏，大字报被裁掉、小字报顶上屏沿，这是刻意的：安全字号是保底不是上限。",
				"en": "Multiplies the safe size that keeps every chunk on screen. Going over 1 can overflow, clipping hero chunks or pushing small type into the edge, and that is on purpose: the safe size is a floor, not a cap."
			},
			min: .8,
			max: 1.3,
			step: .02,
			defaultValue: 1
		},
		{
			key: "letterSpacing",
			type: "number",
			group: GROUPS["文字样式"].title,
			label: {
				"zh-CN": "字距",
				"en": "Tracking"
			},
			description: {
				"zh-CN": "字与字之间多松。整块会跟着变宽，拖大之后字号可能要收一点。",
				"en": "How loose the glyphs sit. The block widens with it, so you may want to pull the type size back when raising it."
			},
			min: .6,
			max: 1.6,
			step: .05,
			defaultValue: 1
		},
		{
			key: "lineHeight",
			type: "number",
			group: GROUPS["文字样式"].title,
			label: {
				"zh-CN": "行距",
				"en": "Line height"
			},
			description: {
				"zh-CN": "折行时两行之间多紧。调小两行贴得更近，长句折出的几行收成一块密字。",
				"en": "How tight wrapped lines sit. Lower pulls them together, so a long line reads as one dense block."
			},
			min: .85,
			max: 1.25,
			step: .01,
			defaultValue: 1
		},
		{
			key: "italicChance",
			type: "number",
			group: GROUPS["文字样式"].title,
			label: {
				"zh-CN": "斜体比例",
				"en": "Italics"
			},
			description: {
				"zh-CN": "大字报里有多少块用斜体，按块抽，0 是一块都不斜。中文字体没有真斜体，浏览器只能合成倾斜，开高会读成渲染出错。",
				"en": "Share of hero chunks drawn in italic, drawn per chunk. 0 means none. CJK has no true italic face, so the browser synthesises the slant, and turning this up reads as a rendering bug."
			},
			min: 0,
			max: 1,
			step: .05,
			defaultValue: .35
		},
		{
			key: "marquee",
			type: "select",
			group: GROUPS["跑马灯带"].title,
			label: {
				"zh-CN": "带型",
				"en": "Bands"
			},
			description: {
				"zh-CN": "自动按句抽双带或四边，同一首歌每次一致。怀疑某一档没出现时，直接选它即可验证。",
				"en": "Auto draws two bands or the ring per line, stable across replays. Pick one explicitly to force it for verification."
			},
			defaultValue: "auto",
			options: CHOICE_OPTIONS.marquee.map((value) => ({
				value,
				label: CHOICE_LABELS.marquee[value]
			}))
		},
		{
			key: "marqueeSpeed",
			type: "number",
			group: GROUPS["跑马灯带"].title,
			label: {
				"zh-CN": "带速",
				"en": "Band speed"
			},
			description: {
				"zh-CN": "带上文字横向滚动的速度。与歌词长短无关，短句长句一样快。",
				"en": "How fast the band text scrolls. Independent of lyric length: short and long lines move alike."
			},
			min: .2,
			max: 3,
			step: .05,
			defaultValue: 1
		},
		{
			key: "marqueeBandPct",
			type: "number",
			group: GROUPS["跑马灯带"].title,
			label: {
				"zh-CN": "带高（屏高%）",
				"en": "Band height (% of screen)"
			},
			description: {
				"zh-CN": "固定值，不随歌词变化。双带各占这么多，四边四条边都占。",
				"en": "Fixed, and does not follow the lyric. Each of the two bands takes this much; the ring takes it on all four sides."
			},
			min: 6,
			max: 20,
			step: .5,
			defaultValue: 12
		},
		{
			key: "marqueeFontRatio",
			type: "number",
			group: GROUPS["跑马灯带"].title,
			label: {
				"zh-CN": "带内字高（占带高）",
				"en": "Text size (of band height)"
			},
			description: {
				"zh-CN": "固定值，按带高的比例取字号，长短句不会忽大忽小。",
				"en": "Fixed as a share of the band height, so it never jumps between lines."
			},
			min: .3,
			max: .8,
			step: .05,
			defaultValue: .55
		},
		{
			key: "marqueeTitleChance",
			type: "number",
			group: GROUPS["跑马灯带"].title,
			label: {
				"zh-CN": "歌名出现概率",
				"en": "Song-title odds"
			},
			description: {
				"zh-CN": "带上跑当前行、译文还是歌曲标题，这一项是歌名被抽中的系数。歌名是装饰，默认压得比较低。",
				"en": "What runs on the band: the line, the translation or the song title. This is the title's share, and being a decoration it defaults low."
			},
			min: 0,
			max: 1,
			step: .05,
			defaultValue: .25
		},
		{
			key: "marqueeFill",
			type: "select",
			group: GROUPS["跑马灯带"].title,
			label: {
				"zh-CN": "带身填色",
				"en": "Band fill"
			},
			description: {
				"zh-CN": "带子那块区域着不着色。默认不填：带子本身就是屏体，靠边线那道灯与带上的字读出来，铺色底反而会压成一块色条。",
				"en": "Whether the band area is tinted. Off by default: the band is the screen itself, read from its edge light and the text, while a wash flattens it into a coloured bar."
			},
			defaultValue: "none",
			options: CHOICE_OPTIONS.marqueeFill.map((value) => ({
				value,
				label: CHOICE_LABELS.marqueeFill[value]
			}))
		},
		{
			key: "marqueeFillColor",
			type: "select",
			group: GROUPS["跑马灯带"].title,
			label: {
				"zh-CN": "填色色彩",
				"en": "Fill color"
			},
			description: {
				"zh-CN": "淡色底取哪个色轴。强调色是底与带上的字同一个光源，辅助色是两层。只影响填色，不动边线。",
				"en": "Which color axis the fill uses. Accent puts the fill and the band text under one light source, secondary splits them into two layers. Fill only; the edge is separate."
			},
			defaultValue: "accent",
			options: CHOICE_OPTIONS.marqueeFillColor.map((value) => ({
				value,
				label: CHOICE_LABELS.marqueeFillColor[value]
			}))
		},
		{
			key: "marqueeEdge",
			type: "select",
			group: GROUPS["跑马灯带"].title,
			label: {
				"zh-CN": "边线",
				"en": "Band edge"
			},
			description: {
				"zh-CN": "带子那两条长边怎么画。实线是 1px 硬边，勾出范围；辉光只有光晕没有硬边。",
				"en": "How the band's long edges are drawn. Solid is a 1px hairline that outlines the band; glow is a halo with no hairline."
			},
			defaultValue: "glow",
			options: CHOICE_OPTIONS.marqueeEdge.map((value) => ({
				value,
				label: CHOICE_LABELS.marqueeEdge[value]
			}))
		},
		{
			key: "marqueeGlow",
			type: "number",
			group: GROUPS["跑马灯带"].title,
			label: {
				"zh-CN": "边线辉光",
				"en": "Edge glow"
			},
			description: {
				"zh-CN": "边子那道灯的强度：缩放亮芯与光晕的扩散，缺省 0.3 就够浓。0 整档淡出，1 各层满扩散。不管带上的字。",
				"en": "Strength of the lamp along the edge: how far the bright core and halo spread. 0.3 already reads; 0 fades it out, 1 is full spread. Does not touch the text."
			},
			min: 0,
			max: 1.5,
			step: .05,
			defaultValue: .3
		},
		{
			key: "marqueeTextGlow",
			type: "number",
			group: GROUPS["跑马灯带"].title,
			label: {
				"zh-CN": "文字辉光",
				"en": "Text glow"
			},
			description: {
				"zh-CN": "带上的字那圈同色光的大小与浓度。缺省 0.2 只留一点弱影：带子的亮主要来自边线那道灯。拖到 2 字自己在发光。",
				"en": "Size and density of the same-colour glow around the band text. The 0.2 default keeps only a faint halo, since the edge lamp carries the brightness; 2 makes the text glow on its own."
			},
			min: 0,
			max: 2,
			step: .05,
			defaultValue: .2
		},
		{
			key: "marqueeEdgeColor",
			type: "select",
			group: GROUPS["跑马灯带"].title,
			label: {
				"zh-CN": "边线色彩",
				"en": "Edge color"
			},
			description: {
				"zh-CN": "边线取哪个色轴。跟随是实线取辅助色、辉光取强调色，即旧观感。亮色主题下辉光是一道压进屏面的暗槽，槽色由这一轴压暗而成。",
				"en": "Which color axis the edge uses. Auto gives the hairline the secondary color and the glow the accent, matching the previous look. On light themes the glow is a pressed groove whose colour is this axis darkened."
			},
			defaultValue: "auto",
			options: CHOICE_OPTIONS.marqueeEdgeColor.map((value) => ({
				value,
				label: CHOICE_LABELS.marqueeEdgeColor[value]
			}))
		},
		{
			key: "marqueeEdgeSides",
			type: "select",
			group: GROUPS["跑马灯带"].title,
			label: {
				"zh-CN": "边线范围",
				"en": "Edge sides"
			},
			description: {
				"zh-CN": "画在哪几条边上。内侧只画朝屏幕中心的那条或那几条，双侧连贴着屏沿的也画；左右两端一律不画。",
				"en": "Which sides get the edge. Inner draws only the side facing the screen center, one for each band or four for the ring, and both also draws the side hugging the screen edge. The two short ends are never drawn."
			},
			defaultValue: "inner",
			options: CHOICE_OPTIONS.marqueeEdgeSides.map((value) => ({
				value,
				label: CHOICE_LABELS.marqueeEdgeSides[value]
			}))
		},
		{
			key: "marqueeEdgeDrift",
			type: "number",
			group: GROUPS["跑马灯带"].title,
			label: {
				"zh-CN": "边线流动",
				"en": "Edge flow"
			},
			description: {
				"zh-CN": "边线那道灯沿带子流动的快慢。缺省 0：带上的字本来就贴着边线，灯一流动就会穿过字身、读成第二条线。",
				"en": "How fast the edge light travels along the band. 0 by default: the band text sits against the edge, so a moving light crosses the glyphs and reads as a second line."
			},
			min: 0,
			max: 3,
			step: .05,
			defaultValue: 0
		},
		{
			key: "ribbonCount",
			type: "number",
			group: GROUPS["斜切丝带"].title,
			label: {
				"zh-CN": "条数",
				"en": "Count"
			},
			description: {
				"zh-CN": "一叠几条。角度与位置都不重复，所以条数越多越密。",
				"en": "How many strips. Angles and positions never repeat, so more means a denser stack."
			},
			min: 3,
			max: 9,
			step: 1,
			defaultValue: 6
		},
		{
			key: "ribbonAngle",
			type: "number",
			group: GROUPS["斜切丝带"].title,
			label: {
				"zh-CN": "倾角",
				"en": "Skew"
			},
			description: {
				"zh-CN": "整体斜切幅度，超过 1.2 接近竖排，字仍保持正交，只是落点歪了。",
				"en": "Overall skew, where past 1.2 it reads near-vertical; the glyphs stay upright and only the baseline tilts."
			},
			min: .4,
			max: 1.4,
			step: .05,
			defaultValue: 1
		},
		{
			key: "ribbonDrift",
			type: "number",
			group: GROUPS["斜切丝带"].title,
			label: {
				"zh-CN": "上下漂移",
				"en": "Drift"
			},
			description: {
				"zh-CN": "整叠丝带上下漂移的快慢，0 是不动。文字在带上的滚动速度不受这项影响。",
				"en": "How fast the stack drifts up and down, with 0 for still. The text scroll speed is independent."
			},
			min: 0,
			max: 3,
			step: .05,
			defaultValue: 1
		}
	];

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/cinerama/client.mjs
	const resolveKnobs = (ctx, { viewportAspect = null, stageMetrics = null } = {}) => {
		const live = {};
		if (viewportAspect !== null) live.viewportAspect = viewportAspect;
		if (stageMetrics) live.stageMetrics = stageMetrics;
		return resolveCineramaOptions(ctx.getSettings(), live);
	};
	const readViewportAspect = (element) => {
		try {
			const width = element?.clientWidth ?? 0;
			const height = element?.clientHeight ?? 0;
			if (!(width > 0) || !(height > 0)) return null;
			return width / height;
		} catch {
			return null;
		}
	};
	const mountCinerama = (element, ctx) => {
		let palette = resolveCineramaPalette(ctx.getTheme(), element);
		const surface = ctx.getSurface();
		let hostBackground = Boolean(surface.hostBackground);
		const stage = createCineramaStage(element, palette, {
			transparentSurface: Boolean(surface.transparent),
			hostBackground
		});
		stage.textHost.style.containerType = "size";
		stage.textHost.style.overflow = "hidden";
		let contentBounds = null;
		let placeContent = () => {};
		const offReading = ctx.onResize(({ width, height }) => {
			contentBounds = readingBounds(ctx, width, height);
			placeReadingLayer(stage.textHost, contentBounds);
			placeContent(contentBounds);
		});
		const fullRibbonHost = document.createElement("div");
		fullRibbonHost.dataset.cineramaFullRibbon = "true";
		fullRibbonHost.style.cssText = "position:absolute;inset:0;overflow:hidden;container-type:size;pointer-events:none;";
		stage.textHost.parentElement.append(fullRibbonHost);
		const fullFrameHost = document.createElement("div");
		fullFrameHost.dataset.cineramaFullFrame = "true";
		fullFrameHost.style.cssText = fullRibbonHost.style.cssText;
		stage.textHost.parentElement.append(fullFrameHost);
		const fullRibbon = (plan) => ctx.getSurface().target === "rear" && plan?.style === "ribbon-collage";
		const appendLayer = (layer, plan) => {
			const host = fullRibbon(plan) && layer.kind === "ribbon-collage" ? fullRibbonHost : layer.contentViewport ? fullFrameHost : stage.textHost;
			host.append(layer.root);
			host.parentElement.append(host);
		};
		const readOptions = () => resolveKnobs(ctx, {
			viewportAspect: readViewportAspect(stage.textHost),
			stageMetrics: readBandStageMetrics(stage.textHost)
		});
		const compileProgram = () => {
			const knobs = readOptions();
			const song = ctx.song;
			return compileCineramaProgram(ctx.lines ?? [], `${song?.title ?? ""}|${song?.artist ?? ""}`, {
				title: song?.title ?? null,
				styleWeights: cineramaStyleWeights(knobs),
				layoutWeights: cineramaLayoutWeights(knobs)
			});
		};
		let program = compileProgram();
		let documentKey = ctx.lyricDocumentKey ?? ctx.lines;
		let lastPaintTime = null;
		const createEnvelopeWriter = (node) => {
			const last = /* @__PURE__ */ new Map();
			return (property, value) => {
				if (last.get(property) === value) return;
				last.set(property, value);
				node.style[property] = value;
			};
		};
		const envelopeRoot = (layer) => layer.envelope ?? layer.root;
		const bandWriter = (layer) => layer.bands ? createEnvelopeWriter(layer.bands) : null;
		const applyBandOpacity = (writer, presence) => {
			if (!writer) return;
			writer("opacity", presence.toFixed(3));
		};
		const applyFrame = (set, frame) => {
			set("opacity", frame.opacity.toFixed(3));
			set("transform", `translate3d(${(frame.x * 100).toFixed(2)}%, ${(frame.y * 100).toFixed(2)}%, 0) scale(${frame.scale.toFixed(3)})`);
			set("filter", frame.blur > .01 ? `blur(${frame.blur.toFixed(2)}px)` : "none");
			set("clipPath", frame.clip ?? "none");
		};
		const resolveLayerFrame = ({ plan, relayIn }, phase, progress) => {
			if (phase === "pre") return {
				...CINERAMA_IDLE_ANIMATION_FRAME,
				opacity: 0
			};
			if (phase === "exit") return resolveCineramaTransitionExitFrame(plan.transition, progress, plan.seed);
			if (phase !== "enter") return CINERAMA_IDLE_ANIMATION_FRAME;
			return relayIn ? CINERAMA_IDLE_ANIMATION_FRAME : resolveCineramaTransitionEnterFrame(plan.transition, progress, plan.seed);
		};
		const buildFallbackLayer = (plan) => {
			const root = document.createElement("div");
			root.style.cssText = [
				"position:absolute",
				"inset:0",
				"display:flex",
				"align-items:center",
				"justify-content:center",
				"text-align:center",
				"white-space:pre-wrap",
				"padding:0 8%",
				`color:${palette.screenText}`,
				"font-size:clamp(20px, 11vh, 236px)"
			].join(";");
			root.textContent = plan.line?.fullText || plan.line?.translation || plan.line?.romanization || "";
			return {
				root,
				update: () => root.textContent.trim() ? 1 : 0
			};
		};
		let renderedIndex = -1;
		let structureKey = "";
		let weightKey = cineramaStyleWeightSignature(readOptions());
		let current = null;
		let paintFailed = false;
		let outgoing = null;
		let updateFailed = false;
		placeContent = (bounds) => {
			for (const slot of [outgoing, current]) if (slot?.layer.contentViewport) placeReadingLayer(slot.layer.contentViewport, bounds);
		};
		const disposeSlot = (slot) => {
			if (!slot) return;
			slot.layer.dispose?.();
			slot.layer.root.remove();
		};
		const renderPlan = (plan, timeSec, rebuild, continuous) => {
			const previous = current;
			const priorOutgoing = outgoing;
			const sequential = !rebuild && continuous && previous?.plan.index + 1 === plan.index;
			const handoffRelay = sequential && isCineramaTransitionAdjacent(previous.plan, plan) && isCineramaRibbonRelayPair(previous.plan, plan);
			let handoff = sequential ? {
				plan: previous.plan,
				layer: previous.layer,
				set: previous.set,
				setBands: bandWriter(previous.layer),
				boundary: plan.startTime,
				duration: handoffRelay ? resolveCineramaRelayDuration(previous.plan, plan) : resolveCineramaTransitionDuration(previous.plan, plan),
				relay: handoffRelay,
				keepUpdating: cineramaOutgoingKeepsMoving(previous.layer)
			} : null;
			let layer;
			const nextPlan = program.plans[plan.index + 1] ?? null;
			const relayEnter = plan.prevPlan && isCineramaRibbonRelayPair(plan.prevPlan, plan) ? {
				boundary: plan.startTime,
				duration: resolveCineramaRelayDuration(plan.prevPlan, plan),
				staged: Boolean(handoff?.relay) && handoff.plan === plan.prevPlan
			} : null;
			const relayExit = nextPlan && isCineramaRibbonRelayPair(plan, nextPlan) ? {
				boundary: nextPlan.startTime,
				duration: resolveCineramaRelayDuration(plan, nextPlan),
				nextPlan
			} : null;
			const relay = relayEnter || relayExit ? {
				enter: relayEnter,
				exit: relayExit
			} : null;
			try {
				const read = fullRibbon(plan) ? fullOptionsForFrame : optionsForFrame;
				const rear = ctx.getSurface().target === "rear";
				layer = buildCineramaLayer({
					plan,
					palette,
					options: read(),
					getOptions: read,
					relay,
					getBandOptions: rear ? fullOptionsForFrame : read,
					contentBounds: rear && !fullRibbon(plan) ? contentBounds : null,
					retainTail: Boolean(nextPlan)
				});
			} catch (error) {
				console.warn("[cinerama] layer build failed, falling back to plain line", error);
				layer = buildFallbackLayer(plan);
			}
			let initialPresence = 0;
			try {
				appendLayer(layer, plan);
				initialPresence = layer.update(nextPlan ? Math.min(timeSec, plan.window.endTime) : timeSec);
			} catch (error) {
				layer.dispose?.();
				layer.root.remove();
				console.warn("[cinerama] initial layer update failed", error);
				layer = buildFallbackLayer(plan);
				appendLayer(layer, plan);
				initialPresence = layer.update(timeSec);
			}
			const candidate = {
				plan,
				layer,
				set: createEnvelopeWriter(envelopeRoot(layer)),
				setBands: bandWriter(layer),
				relayIn: Boolean(relayEnter?.staged),
				presented: false
			};
			const presentation = resolveCineramaPresentation(plan.window, timeSec, Boolean(nextPlan));
			const candidatePresence = initialPresence * resolveLayerFrame(candidate, presentation.phase, presentation.progress).opacity;
			if (rebuild && continuous && previous?.presented && candidatePresence < .18 && (nextPlan || timeSec < plan.window.endTime)) handoff = {
				plan: previous.plan,
				layer: previous.layer,
				set: previous.set,
				setBands: bandWriter(previous.layer),
				boundary: timeSec,
				duration: .14,
				relay: false,
				keepUpdating: false
			};
			disposeSlot(priorOutgoing);
			if (!handoff) disposeSlot(previous);
			outgoing = handoff;
			current = candidate;
			renderedIndex = plan.index;
			updateFailed = false;
			paintFailed = false;
		};
		let frameOptions = null;
		let fullFrameOptions = null;
		const fullOptionsForFrame = () => {
			if (!fullFrameOptions) fullFrameOptions = resolveKnobs(ctx, {
				viewportAspect: readViewportAspect(fullRibbonHost),
				stageMetrics: readBandStageMetrics(fullRibbonHost)
			});
			return fullFrameOptions;
		};
		const optionsForFrame = () => {
			if (!frameOptions) frameOptions = readOptions();
			return frameOptions;
		};
		let lastTheme = ctx.getTheme();
		const paintFrame = (timeSec) => {
			if (!Number.isFinite(timeSec)) return;
			frameOptions = null;
			fullFrameOptions = null;
			const continuous = lastPaintTime !== null && timeSec >= lastPaintTime - .02 && timeSec - lastPaintTime <= 1.25;
			lastPaintTime = timeSec;
			let rebuild = false;
			const nextDocument = ctx.lyricDocumentKey ?? ctx.lines;
			if (nextDocument !== documentKey) {
				documentKey = nextDocument;
				program = compileProgram();
				rebuild = true;
			}
			const theme = ctx.getTheme();
			if (theme !== lastTheme) {
				lastTheme = theme;
				palette = resolveCineramaPalette(theme, element);
				stage.applyPalette(palette);
				rebuild = true;
			}
			const nextHostBackground = Boolean(ctx.getSurface().hostBackground);
			if (nextHostBackground !== hostBackground) {
				hostBackground = nextHostBackground;
				stage.applyScreenFill(!hostBackground);
			}
			const options = optionsForFrame();
			const nextWeightKey = cineramaStyleWeightSignature(options);
			if (nextWeightKey !== weightKey) {
				weightKey = nextWeightKey;
				program = compileProgram();
				rebuild = true;
			}
			const key = cineramaStructureSignature(options);
			if (key !== structureKey) {
				structureKey = key;
				rebuild = true;
			}
			const plan = findCineramaPlanAtTime(program, timeSec);
			if (!plan) {
				if (renderedIndex !== -1) {
					disposeSlot(outgoing);
					outgoing = null;
					disposeSlot(current);
					current = null;
					renderedIndex = -1;
				}
				return;
			}
			if (rebuild || plan.index !== renderedIndex) renderPlan(plan, timeSec, rebuild, continuous);
			if (!current) return;
			const next = program.plans[current.plan.index + 1];
			const { phase, progress, time: heldTime } = resolveCineramaPresentation(current.plan.window, timeSec, Boolean(next));
			const currentFrame = resolveLayerFrame(current, phase, progress);
			applyFrame(current.set, currentFrame);
			let presence = 0;
			try {
				presence = current.layer.update(heldTime) * currentFrame.opacity;
			} catch (error) {
				if (!updateFailed) {
					updateFailed = true;
					console.warn("[cinerama] layer update failed, falling back to plain line", error);
				}
				const previous = current;
				const layer = buildFallbackLayer(previous.plan);
				appendLayer(layer, previous.plan);
				current = {
					plan: previous.plan,
					layer,
					set: createEnvelopeWriter(envelopeRoot(layer)),
					setBands: bandWriter(layer)
				};
				applyFrame(current.set, currentFrame);
				presence = layer.update(heldTime) * currentFrame.opacity;
				disposeSlot(previous);
			}
			current.presented = Number.isFinite(presence) && presence >= .02;
			if (outgoing) {
				const elapsed = timeSec - outgoing.boundary;
				const handoff = resolveCineramaHandoff(elapsed, outgoing.duration, presence);
				if (!continuous || elapsed < 0 || handoff.complete || !next && timeSec >= current.plan.window.endTime) {
					disposeSlot(outgoing);
					outgoing = null;
				} else {
					const progress = handoff.progress;
					applyFrame(outgoing.set, outgoing.relay ? CINERAMA_IDLE_ANIMATION_FRAME : resolveCineramaTransitionExitFrame(outgoing.plan.transition, progress, outgoing.plan.seed));
					applyBandOpacity(outgoing.setBands, resolveCineramaBandExitPresence(progress));
					if (outgoing.relay || outgoing.keepUpdating) try {
						outgoing.layer.update(outgoing.relay && presence < .18 ? outgoing.boundary - .001 : timeSec);
					} catch (error) {
						console.warn("[cinerama] exit update failed; retaining last painted frame", error);
					}
				}
			}
			const bandEnterWindow = current.plan.prevPlan && outgoing?.plan === current.plan.prevPlan ? outgoing.duration : 0;
			let bandPresence = 1;
			if (phase === "pre") bandPresence = 0;
			else if (bandEnterWindow > 0 && timeSec < current.plan.startTime + bandEnterWindow) bandPresence = resolveCineramaBandEnterPresence((timeSec - current.plan.startTime) / bandEnterWindow);
			else if (phase === "exit") bandPresence = resolveCineramaBandExitPresence(progress);
			applyBandOpacity(current.setBands, bandPresence);
		};
		const paint = (timeSec) => {
			try {
				paintFrame(timeSec);
			} catch (error) {
				if (!paintFailed) {
					paintFailed = true;
					console.warn("[cinerama] paint failed, keeping the frame loop alive", error);
				}
			}
		};
		const disposeLayers = () => {
			disposeSlot(outgoing);
			outgoing = null;
			disposeSlot(current);
			current = null;
			renderedIndex = -1;
		};
		const paintForContext = (timeSec) => {
			if (ctx.staticMode) {
				const index = ctx.staticLineIndex ?? 0;
				const plan = program.plans[index] ?? program.plans[0];
				const line = ctx.lines?.[index];
				const start = Number.isFinite(line?.startTime) ? line.startTime : plan?.window.startTime;
				paint(Number.isFinite(start) ? start + .25 : 0);
			} else paint(timeSec);
		};
		paintForContext(ctx.lyricTime.get());
		const offTime = ctx.onLyricTime(paintForContext);
		const offChanges = ctx.onChange(() => paintForContext(ctx.lyricTime.get()));
		return () => {
			offTime();
			offChanges();
			disposeLayers();
			offReading();
			stage.dispose();
		};
	};
	function activate(folium) {
		folium.registries.visualizers.register({
			id: "cinerama-screen",
			label: {
				"zh-CN": "巨幕",
				en: "Cinerama"
			},
			order: 430,
			settings: CINERAMA_SETTINGS_SCHEMA,
			mount: (container, ctx) => mountCinerama(container, ctx)
		});
	}

//#endregion
exports.default = activate;
return exports;
})({});
return ReviewedStage.default;
}
