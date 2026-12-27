// SPDX-License-Identifier: AGPL-3.0
// https://github.com/furry-maimai-fork/zilux2-folia @ 1e4e8d84a0eb7acb4b99fb6afc7a11b033f98561
// Isolated static factory; retain original source and license in third_party/workshop-third-batch.
export function createStage(){
var ReviewedStage = (function(exports) {

Object.defineProperties(exports, { __esModule: { value: true }, [Symbol.toStringTag]: { value: 'Module' } });
//#region src/components/visualizer/workshop/thirdBatch/upstream/huayu/vendor/huayu-engine.mjs
	const HUAYU_BACKDROPS = [[
		"cover",
		"封面",
		"把当前歌曲封面放大铺满整块背景，上面压一层很淡的亮场蒙版"
	], [
		"off",
		"关闭",
		"不画任何背景，直接透明底 —— 页面自己的底色/壁纸会透出来"
	]];
	const HUAYU_AVATAR_SHAPES = [[
		"circle",
		"圆形",
		"默认的圆头像"
	], [
		"squircle",
		"圆角方",
		"四角收拢的方块，更像聊天软件里的头像"
	]];
	const HUAYU_SHAPES = [
		[
			"bubble",
			"对话气泡",
			"尾尖朝向头像"
		],
		[
			"pill",
			"胶囊",
			"两端圆润，无尾尖"
		],
		[
			"card",
			"切角卡片",
			"朝外的一角斜切"
		],
		[
			"underline",
			"下划线",
			"文字下方一条细线，以圆点收尾"
		],
		[
			"rail",
			"侧边线",
			"在发言侧竖线旁排字"
		],
		[
			"elbow",
			"折线引导",
			"从头像旁折向歌词下方"
		],
		[
			"orbit",
			"弧线引导",
			"一条弧线牵引到歌词起点"
		],
		[
			"route",
			"站点引导",
			"沿虚线串联起点、转折和终点"
		],
		[
			"brackets",
			"取景框",
			"用四角短线围出歌词区域"
		],
		[
			"wave",
			"声波谱",
			"沿歌词底部排列波峰"
		],
		[
			"ticket",
			"票根",
			"双侧半圆缺口和检票虚线"
		],
		[
			"receipt",
			"撕边纸",
			"纸条底边带细锯齿"
		],
		[
			"ribbon",
			"燕尾旗",
			"消息末端剪出燕尾缺口"
		],
		[
			"tab",
			"索引页",
			"页顶带凸起的分类页签"
		],
		[
			"stack",
			"叠印卡",
			"错位叠放的双色卡面"
		],
		[
			"circuit",
			"电路引线",
			"双焊点之间的阶梯走线"
		],
		[
			"comet",
			"彗尾引导",
			"三道渐短的尾迹汇向星点"
		],
		[
			"needle",
			"唱针引导",
			"从转轴伸出的唱针靠向文字"
		],
		[
			"stitch",
			"针脚",
			"上下边沿的斜针脚"
		],
		[
			"staff",
			"五线谱",
			"歌词下方的谱线和音符"
		],
		[
			"ruler",
			"标尺",
			"长短刻度标出句子的宽度"
		],
		[
			"braid",
			"双股线",
			"两道交错的曲线托住文字"
		],
		[
			"morse",
			"点划电报",
			"交替的圆点和短划组成底纹"
		],
		[
			"postage",
			"邮票",
			"四边带齿孔的邮票轮廓"
		],
		[
			"bookmark",
			"书签",
			"侧边垂下一截双色书签"
		],
		[
			"film",
			"胶片",
			"双边方形片孔"
		],
		[
			"scroll",
			"卷轴",
			"两端卷起的纸轴"
		],
		[
			"cloud",
			"云笺",
			"上下边缘柔软起伏"
		],
		[
			"folder",
			"信封",
			"封口折线落在卡片两角"
		],
		[
			"awning",
			"遮阳篷",
			"顶部带条纹与扇贝边的短篷"
		]
	];
	const HUAYU_STYLES = [
		[
			"auto",
			"随曲",
			"按封面主色抽一套配色：收信是极浅纸色、发信是同色压深一档"
		],
		[
			"jelly",
			"海蓝",
			"石墨灰收信，海蓝色发信"
		],
		[
			"cream",
			"奶霜",
			"暖白收信，杏色发信"
		],
		[
			"ink",
			"黑莓",
			"深灰紫收信，莓紫色发信"
		]
	];
	const HUAYU_ENTERS = [
		[
			"auto",
			"混合",
			"随消息切换弹性动作"
		],
		[
			"hop",
			"跳豆",
			"起跳后压扁回弹"
		],
		[
			"stretch",
			"拉糖",
			"从头像一侧横向拉开"
		],
		[
			"swing",
			"摇铃",
			"绕气泡尾巴摆动落位"
		]
	];
	const HUAYU_EXITS = [[
		"gentle",
		"软收",
		"沿原轨迹缓缓收拢"
	], [
		"snappy",
		"脆收",
		"沿原轨迹快速收拢"
	]];
	const DEFAULT_HUAYU_SETTINGS = {
		chatWindow: true,
		cameraStrength: 1,
		cameraZoom: 0,
		cameraZoomSpeed: 2.25,
		showContacts: true,
		railScale: .9,
		switchGapSec: 2,
		autoSwitchChat: true,
		switchMs: 320,
		fontScale: 1,
		visibleCount: 6,
		baseRatio: .755,
		widthRatio: .56,
		radius: 1,
		sideMode: "random",
		bubbleAlpha: 1,
		unlitOpacity: .4,
		glow: 1,
		showTranslation: true,
		showTicks: true,
		showTime: true,
		showAvatar: true,
		showTyping: true,
		splitWords: true,
		splitChars: 6,
		splitChance: .75,
		quoteChance: .34,
		revokeChance: .12,
		revokeMs: 340,
		showComposer: true,
		draftTyping: true,
		sendGrowMs: 260,
		enterMs: 700,
		enterRise: 2,
		enterDrift: 3,
		overshoot: 2.2,
		elasticity: .88,
		enterElastic: .74,
		popDepth: .5,
		swayAngle: 12,
		swaySpeed: .55,
		riseSpeed: 13,
		randomShapes: true,
		shapeChance: 100,
		shapePool: [
			"underline",
			"rail",
			"elbow",
			"orbit",
			"route",
			"brackets",
			"wave"
		],
		shape: "bubble",
		bubbleStyle: "auto",
		enter: "auto",
		exit: "gentle",
		tilt: 1,
		avatarLeftText: "话",
		avatarRightText: "语",
		avatarLeftImage: "",
		avatarRightImage: "",
		avatarShape: "circle",
		bgMode: "off"
	};
	const clamp$1 = (value, min, max) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
	const readNumber$1 = (value, fallback, min, max) => typeof value === "number" && Number.isFinite(value) ? clamp$1(value, min, max) : fallback;
	const readInt$1 = (value, fallback, min, max) => Math.round(readNumber$1(value, fallback, min, max));
	const readBool$1 = (value, fallback) => typeof value === "boolean" ? value : fallback;
	const readSideMode$1 = (value, fallback) => value === "random" || value === "alternate" || value === "left" || value === "right" ? value : fallback;
	const readOneOf$1 = (value, allowed, fallback) => typeof value === "string" && allowed.includes(value) ? value : fallback;
	/** 头像上的字：留空就回默认字，长了下意识裁到 2 个字，避免把圆撑破。 */
	const readAvatarText$1 = (value, fallback) => {
		if (typeof value !== "string") return fallback;
		const text = Array.from(value.trim()).slice(0, 2).join("");
		return text.length > 0 ? text : fallback;
	};
	/** 头像图片：只认 data URL，长度按宿主设置体积兜一个上限。 */
	const readImage$1 = (value) => {
		if (typeof value !== "string") return "";
		const text = value.trim();
		if (!text.startsWith("data:image/")) return "";
		return text.length > 9e5 ? "" : text;
	};
	function normalize$1(input) {
		const fallback = DEFAULT_HUAYU_SETTINGS;
		const source = input ?? {};
		return {
			chatWindow: readBool$1(source.chatWindow, fallback.chatWindow),
			cameraStrength: readNumber$1(source.cameraStrength, fallback.cameraStrength, 0, 1),
			cameraZoom: readNumber$1(source.cameraZoom, fallback.cameraZoom, 0, 1),
			cameraZoomSpeed: readNumber$1(source.cameraZoomSpeed, fallback.cameraZoomSpeed, .15, 3),
			showContacts: readBool$1(source.showContacts, fallback.showContacts),
			railScale: readNumber$1(source.railScale, fallback.railScale, .7, 1.6),
			switchGapSec: readInt$1(source.switchGapSec, fallback.switchGapSec, 2, 20),
			autoSwitchChat: readBool$1(source.autoSwitchChat, fallback.autoSwitchChat),
			switchMs: readInt$1(source.switchMs, fallback.switchMs, 140, 900),
			fontScale: readNumber$1(source.fontScale, fallback.fontScale, .7, 1.7),
			visibleCount: readInt$1(source.visibleCount, fallback.visibleCount, 3, 14),
			baseRatio: readNumber$1(source.baseRatio, fallback.baseRatio, .45, .92),
			widthRatio: readNumber$1(source.widthRatio, fallback.widthRatio, .3, .82),
			radius: readNumber$1(source.radius, fallback.radius, .15, 1.3),
			sideMode: readSideMode$1(source.sideMode, fallback.sideMode),
			bubbleAlpha: readNumber$1(source.bubbleAlpha, fallback.bubbleAlpha, .25, 1),
			unlitOpacity: readNumber$1(source.unlitOpacity, fallback.unlitOpacity, .1, .75),
			glow: readNumber$1(source.glow, fallback.glow, 0, 2),
			showTranslation: readBool$1(source.showTranslation, fallback.showTranslation),
			showTicks: readBool$1(source.showTicks, fallback.showTicks),
			showTime: readBool$1(source.showTime, fallback.showTime),
			showAvatar: readBool$1(source.showAvatar, fallback.showAvatar),
			showTyping: readBool$1(source.showTyping, fallback.showTyping),
			splitWords: readBool$1(source.splitWords, fallback.splitWords),
			splitChars: readInt$1(source.splitChars, fallback.splitChars, 4, 20),
			splitChance: readNumber$1(source.splitChance, fallback.splitChance, 0, 1),
			quoteChance: readNumber$1(source.quoteChance, fallback.quoteChance, 0, 1),
			revokeChance: readNumber$1(source.revokeChance, fallback.revokeChance, 0, 1),
			revokeMs: readInt$1(source.revokeMs, fallback.revokeMs, 120, 900),
			showComposer: readBool$1(source.showComposer, fallback.showComposer),
			draftTyping: readBool$1(source.draftTyping, fallback.draftTyping),
			sendGrowMs: readInt$1(source.sendGrowMs, fallback.sendGrowMs, 80, 700),
			enterMs: readInt$1(source.enterMs, fallback.enterMs, 100, 700),
			enterRise: readNumber$1(source.enterRise, fallback.enterRise, 0, 3),
			enterDrift: readNumber$1(source.enterDrift, fallback.enterDrift, 0, 3),
			overshoot: readNumber$1(source.overshoot, fallback.overshoot, 0, 2.2),
			elasticity: readNumber$1(source.elasticity, fallback.elasticity, 0, 2),
			enterElastic: readNumber$1(source.enterElastic, fallback.enterElastic, 0, 2),
			popDepth: readNumber$1(source.popDepth, fallback.popDepth, 0, .5),
			swayAngle: readNumber$1(source.swayAngle, fallback.swayAngle, 0, 12),
			swaySpeed: readNumber$1(source.swaySpeed, fallback.swaySpeed, .4, 2.2),
			riseSpeed: readNumber$1(source.riseSpeed, fallback.riseSpeed, 4, 28),
			randomShapes: readBool$1(source.randomShapes, false),
			shapeChance: readInt$1(source.shapeChance, 100, 0, 100),
			shapePool: HUAYU_SHAPES.map(([id]) => id).filter((id) => Array.isArray(source.shapePool) ? source.shapePool.includes(id) : (source.shapeWeights?.[id] ?? 10) > 0),
			shape: readOneOf$1(source.shape, HUAYU_SHAPES.map((item) => item[0]), fallback.shape),
			bubbleStyle: readOneOf$1(source.bubbleStyle, HUAYU_STYLES.map((item) => item[0]), fallback.bubbleStyle),
			enter: readOneOf$1(source.enter, HUAYU_ENTERS.map((item) => item[0]), fallback.enter),
			exit: readOneOf$1(source.exit, HUAYU_EXITS.map((item) => item[0]), fallback.exit),
			tilt: readNumber$1(source.tilt, fallback.tilt, 0, 2),
			avatarLeftText: readAvatarText$1(source.avatarLeftText, fallback.avatarLeftText),
			avatarRightText: readAvatarText$1(source.avatarRightText, fallback.avatarRightText),
			avatarLeftImage: readImage$1(source.avatarLeftImage),
			avatarRightImage: readImage$1(source.avatarRightImage),
			avatarShape: readOneOf$1(source.avatarShape, HUAYU_AVATAR_SHAPES.map((item) => item[0]), fallback.avatarShape),
			bgMode: readOneOf$1(source.bgMode, HUAYU_BACKDROPS.map((item) => item[0]), fallback.bgMode)
		};
	}
	function readStored() {
		return { ...DEFAULT_HUAYU_SETTINGS };
	}
	/** 舞台每帧直接读这个对象：不复制、不分配，拖动滑杆零延迟。 */
	let live = readStored();
	/** 只读视角：舞台里用，不要改它。 */
	function huayuSettings() {
		return live;
	}
	/** 立刻生效；Folia 的持久化由宿主设置面板负责，这里不写页面存储。 */
	function saveHuayuSettings(value = live) {
		live = normalize$1(value);
	}
	/** 按歌词顺序计算，跳播、重播均复用相同的历史。 */
	function buildShapeSequence(cfg, count, random) {
		const pool = cfg.shapePool;
		const lastSeen = pool.map(() => -1);
		return Array.from({ length: count }, (_, line) => {
			let chosen = cfg.shape;
			if (cfg.randomShapes && pool.length && random() * 100 < cfg.shapeChance) {
				const weights = lastSeen.map((last) => Math.max(1, line - last - 5));
				let point = random() * weights.reduce((a, b) => a + b, 0);
				for (let i = 0; i < pool.length; i++) {
					point -= weights[i];
					if (point < 0) {
						chosen = pool[i];
						break;
					}
				}
			}
			const index = pool.indexOf(chosen);
			if (index >= 0) lastSeen[index] = line;
			return chosen;
		});
	}
	const lineMotifs = /* @__PURE__ */ new Set([
		"circuit",
		"comet",
		"needle",
		"stitch",
		"staff",
		"ruler",
		"braid",
		"morse"
	]);
	const cardMotifs = /* @__PURE__ */ new Set([
		"postage",
		"bookmark",
		"film",
		"scroll",
		"cloud",
		"folder",
		"awning"
	]);
	function drawMessageMotif(c, shape, x, y, w, h, right, u, base, ink, alpha, avatarGap) {
		if (!lineMotifs.has(shape) && !cardMotifs.has(shape)) return false;
		c.save();
		c.translate(right ? x + w : x, y);
		c.scale(right ? -1 : 1, 1);
		c.globalAlpha = alpha;
		c.lineWidth = 1.3;
		c.lineCap = c.lineJoin = "round";
		c.fillStyle = c.strokeStyle = ink;
		const foot = h - 2;
		const reach = Math.max(0, avatarGap - 3);
		const dot = (px, py, radius) => {
			c.beginPath();
			c.arc(px, py, radius, 0, Math.PI * 2);
			c.fill();
		};
		const line = (...points) => {
			c.beginPath();
			c.moveTo(points[0], points[1]);
			for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
			c.stroke();
		};
		switch (shape) {
			case "circuit":
				line(-reach, u * .7, -reach * .5, u * .7, 1, u * 1.2, 1, foot - 4, 5, foot, w * .62, foot);
				dot(-reach, u * .7, 2.3);
				dot(w * .62, foot, 2.3);
				break;
			case "comet":
				for (let i = 0; i < 3; i++) line(i * 5 - reach, foot - i * 3, u * .65, foot);
				dot(u * .9, foot, 2.8);
				break;
			case "needle":
				dot(-reach * .7, u * .65, 3.5);
				line(-reach * .7, u * .65, -reach * .45, foot - 3, u * .65, foot);
				line(u * .42, foot - 3, u * .75, foot - 1, u * .64, foot + 2);
				break;
			case "stitch":
				for (let px = 3; px < w - 3; px += 8) {
					line(px, 3, px + 3, 1);
					line(px, h - 1, px + 3, h - 3);
				}
				break;
			case "staff":
				c.lineWidth = .65;
				for (let i = 0; i < 5; i++) line(1, h - 5 + i * 1.6, w - 1, h - 5 + i * 1.6);
				dot(w * .22, foot, 2.3);
				line(w * .22 + 2, foot, w * .22 + 2, foot - 7);
				break;
			case "ruler":
				line(0, foot, w, foot);
				for (let px = 0; px <= w; px += 5) line(px, foot, px, foot - (px % 20 === 0 ? 5 : 2));
				break;
			case "braid":
				for (const sign of [-1, 1]) {
					c.beginPath();
					c.moveTo(0, foot);
					for (let px = 1; px <= w; px++) c.lineTo(px, foot + sign * 2.2 * Math.sin(px * .23));
					c.stroke();
				}
				break;
			case "morse":
				for (let px = 2; px < w - 3; px += 18) {
					dot(px, foot, 1.5);
					line(px + 5, foot, Math.min(w - 1, px + 12), foot);
				}
				break;
			default:
				c.fillStyle = base;
				c.beginPath();
				if (shape === "cloud") {
					const n = Math.max(3, Math.round(w / u));
					c.moveTo(0, 3);
					for (let i = 0; i < n; i++) c.quadraticCurveTo((i + .5) * w / n, -5, (i + 1) * w / n, 3);
					c.quadraticCurveTo(w + 4, h / 2, w, h - 3);
					for (let i = n; i > 0; i--) c.quadraticCurveTo((i - .5) * w / n, h + 5, (i - 1) * w / n, h - 3);
					c.quadraticCurveTo(-4, h / 2, 0, 3);
				} else {
					c.roundRect(0, 0, w, h, shape === "scroll" ? 4 : 2);
					if (shape === "postage") {
						for (let px = 5; px < w - 3; px += 9) for (const py of [0, h]) {
							c.moveTo(px + 2.2, py);
							c.arc(px, py, 2.2, 0, Math.PI * 2);
						}
						for (let py = 6; py < h - 3; py += 9) {
							c.rect(0, py, 2, 3);
							c.rect(w - 2, py, 2, 3);
						}
					} else if (shape === "film") for (let px = 4; px < w - 5; px += 10) {
						c.rect(px, 2, 5, 3);
						c.rect(px, h - 5, 5, 3);
					}
				}
				c.fill("evenodd");
				c.strokeStyle = "rgb(54 43 62 / .22)";
				c.stroke();
				c.fillStyle = ink;
				if (shape === "bookmark") {
					const bx = w - u * .65;
					c.beginPath();
					c.moveTo(bx, -2);
					c.lineTo(bx + 6, -2);
					c.lineTo(bx + 6, 10);
					c.lineTo(bx + 3, 7);
					c.lineTo(bx, 10);
					c.closePath();
					c.fill();
				} else if (shape === "scroll") for (const px of [0, w - 4]) {
					c.fillRect(px, -2, 4, h + 4);
					c.fillRect(px - 1, -2, 6, 2);
					c.fillRect(px - 1, h, 6, 2);
				}
				else if (shape === "folder") {
					line(0, 1, w * .5, Math.min(6, h * .15), w, 1);
					line(1, h - 1, u * .6, h - 6);
					line(w - 1, h - 1, w - u * .6, h - 6);
				} else if (shape === "awning") {
					const n = Math.max(3, Math.round(w / 9));
					for (let i = 0; i < n; i++) {
						c.fillStyle = i % 2 ? ink : base;
						c.beginPath();
						c.roundRect(i * w / n, -2, w / n, 7, [
							0,
							0,
							3,
							3
						]);
						c.fill();
						c.stroke();
					}
				}
		}
		c.restore();
		return true;
	}
	const EMPTY_STATE = {
		positionMs: 0,
		playing: false,
		index: 0,
		queue: [],
		track: null
	};
	const listeners = /* @__PURE__ */ new Set();
	let source = () => EMPTY_STATE;
	let playAtHandler = null;
	/** Folia 客户端注入：每帧读到的都是同一个快照对象（由宿主在事件里替换）。 */
	function setHuayuFoliaPlayerSource(next) {
		source = typeof next === "function" ? next : () => EMPTY_STATE;
	}
	/** 队列 / 当前曲目变化后叫醒舞台里原本订阅 Zilux2 播放器的那一个回调。 */
	function notifyHuayuFoliaPlayer() {
		for (const listener of Array.from(listeners)) try {
			listener();
		} catch {}
	}
	/** Folia 客户端注入：联系人栏点击一行时切换歌曲。 */
	function setHuayuFoliaPlayAt(handler) {
		playAtHandler = typeof handler === "function" ? handler : null;
	}
	function onPlayer(listener) {
		listeners.add(listener);
		return () => {
			listeners.delete(listener);
		};
	}
	function playerState() {
		try {
			const state = source();
			return state && typeof state === "object" ? state : EMPTY_STATE;
		} catch {
			return EMPTY_STATE;
		}
	}
	/** huayu.ts 在待播栏里只用到 track 的 id/title/artist/album/cover/durationMs。 */
	function onlineArtwork(track, _width) {
		return String(track?.cover ?? "");
	}
	function playAt(index) {
		try {
			playAtHandler?.(index);
		} catch {}
	}
	const CACHE_LIMIT = 12;
	const cache = /* @__PURE__ */ new Map();
	const inflight = /* @__PURE__ */ new Map();
	const hexOf = (r, g, b) => {
		const clamp = (value) => Math.max(0, Math.min(255, Math.round(value)));
		return `#${[
			r,
			g,
			b
		].map((value) => clamp(value).toString(16).padStart(2, "0")).join("")}`;
	};
	const quantize = (data) => {
		const buckets = /* @__PURE__ */ new Map();
		for (let index = 0; index < data.length; index += 4) {
			if ((data[index + 3] ?? 255) < 128) continue;
			const r = data[index] ?? 0;
			const g = data[index + 1] ?? 0;
			const b = data[index + 2] ?? 0;
			const max = Math.max(r, g, b);
			const min = Math.min(r, g, b);
			const lum = .299 * r + .587 * g + .114 * b;
			if (lum < 26 || lum > 232 || max - min < 10) continue;
			const key = r >> 3 << 10 | g >> 3 << 5 | b >> 3;
			const found = buckets.get(key);
			if (found) {
				found.count += 1;
				found.r += r;
				found.g += g;
				found.b += b;
			} else buckets.set(key, {
				count: 1,
				r,
				g,
				b
			});
		}
		if (buckets.size === 0) return null;
		const sorted = [...buckets.values()].sort((a, b) => b.count - a.count);
		const pickedHex = [];
		const picked = [];
		for (const bucket of sorted) {
			const r = bucket.r / bucket.count;
			const g = bucket.g / bucket.count;
			const b = bucket.b / bucket.count;
			if (picked.some(([pr, pg, pb]) => Math.abs(pr - r) + Math.abs(pg - g) + Math.abs(pb - b) < 72)) continue;
			picked.push([
				r,
				g,
				b
			]);
			pickedHex.push(hexOf(r, g, b));
			if (picked.length >= 3) break;
		}
		return {
			dominant: pickedHex[0] ?? "#8a8f9c",
			palette: pickedHex
		};
	};
	const sampleImage = (image) => {
		try {
			const size = 40;
			const canvas = document.createElement("canvas");
			canvas.width = size;
			canvas.height = size;
			const context = canvas.getContext("2d", { willReadFrequently: true });
			if (!context) return null;
			context.drawImage(image, 0, 0, size, size);
			return context.getImageData(0, 0, size, size).data;
		} catch {
			return null;
		}
	};
	const loadImage = (url) => new Promise((resolve) => {
		const image = new Image();
		image.crossOrigin = "anonymous";
		image.decoding = "async";
		image.referrerPolicy = "no-referrer";
		image.onload = () => resolve(image);
		image.onerror = () => resolve(null);
		image.src = url;
	});
	const readPixels = async (url) => {
		const image = await loadImage(url);
		if (image) {
			const data = sampleImage(image);
			if (data) return data;
		}
		try {
			const response = await fetch(url, {
				cache: "force-cache",
				mode: "cors"
			});
			if (!response.ok) return null;
			const blob = await response.blob();
			const bitmap = await createImageBitmap(blob);
			const canvas = document.createElement("canvas");
			canvas.width = 40;
			canvas.height = 40;
			const context = canvas.getContext("2d", { willReadFrequently: true });
			if (!context) {
				bitmap.close();
				return null;
			}
			context.drawImage(bitmap, 0, 0, 40, 40);
			bitmap.close();
			return context.getImageData(0, 0, 40, 40).data;
		} catch {
			return null;
		}
	};
	/** 取封面主色；没有封面或采样失败时返回 null，由舞台退回主题强调色。 */
	function coverColorsOfUrl(url) {
		if (!url) return Promise.resolve(null);
		const key = `url:${url}`;
		if (cache.has(key)) return Promise.resolve(cache.get(key) ?? null);
		const running = inflight.get(key);
		if (running) return running;
		const task = (async () => {
			const data = await readPixels(url);
			const colors = data ? quantize(data) : null;
			cache.set(key, colors);
			while (cache.size > CACHE_LIMIT) {
				const oldest = cache.keys().next().value;
				if (oldest === void 0) break;
				cache.delete(oldest);
			}
			return colors;
		})().catch(() => null).finally(() => inflight.delete(key));
		inflight.set(key, task);
		return task;
	}
	function lyricFontStack(fallback, _text, _mode) {
		return fallback;
	}
	/**
	* 歌词页「播放效果 · 话语」。
	*
	* 内容设定：整首歌就是一段聊天记录。每一句歌词是对方/自己发来的一条消息，
	* 唱到这一句才「发出去」，一句接一句从底部弹进画面，旧消息被顶上去、到顶部渐隐。
	* 左右分侧由「歌 + 行号」的确定性哈希决定（同一首歌每次进入左右一致，不会重开就换边），
	* 并强制与上一条不同侧，看起来才像有来有回。
	*
	* 画面元素：
	*   - 气泡：圆角 + 小尾巴那侧的直角、行内逐词跟唱点亮（已唱实色 / 正在唱高亮发光 / 未唱压暗）；
	*   - 译文：气泡内下方一行更小更暗的字，跟着同一句一起入场；
	*   - 头像：左侧「话」、右侧「语」，底色分别取半透明白与主题强调色；
	*   - 已发送：句子唱完后右下角浮出两个小勾（只有右侧消息有，像自己发的）；
	*   - 正在输入：句与句之间的空档，在下一句那一侧冒出三点跳动，表示下一条快来了。
	*
	* 样式契约与房间 / 唱片一致：
	*   - activate() 给 root 挂 is-on，CSS 才淡入；
	*   - 真的画出第一条消息之后才挂 is-ready / is-painted / is-content，歌词页的 CSS 看到它们才收 DOM 歌词；
	*   - deactivate() 先摘 is-on 让 CSS 淡出，700ms 后才拆画布，来回切档不硬切、不黑场；
	*   - 任何异常挂 is-failed，歌词页的 CSS 会把 DOM 歌词放回来。
	*
	* 动画三件套（AGENTS.md 硬性要求）：
	*   入场 = 气泡从自己那一侧横向滑入 + 轻微放大 + 下方 26px 归位，260ms ease-out；
	*   出场 = 被顶上来的旧气泡沿同一条轨迹的反向（向上、缩小、alpha 归零）离开，不是瞬间消失；
	*   打断 = 换句太快时，旧气泡按自己的「已经过时间」继续往上推，新气泡从自己的 0 开始入场，
	*          两个方向各自连续，谁都不会从半途跳回起点；跳播/切歌则整层淡入重来（260ms 交叉）。
	*/
	const TEARDOWN_MS = 700;
	/** 顶部渐隐线：气泡越往上越淡。 */
	const FADE_TOP_RATIO = .14;
	const DEFAULT_FONT_STACK = "\"PingFang SC\", \"Microsoft YaHei\", system-ui, sans-serif";
	const fallback = {
		primaryColor: "#f5f1ea",
		accentColor: "#e6c184",
		secondaryColor: "#8f939b"
	};
	const clamp01 = (value) => value < 0 ? 0 : value > 1 ? 1 : value;
	const lerp = (from, to, t) => from + (to - from) * t;
	const easeOutCubic = (t) => 1 - (1 - t) ** 3;
	/** 轻微的过冲弹一下，气泡落地才不像贴图。 */
	/** 时间戳：0:07 / 3:24，聊天记录那味道。 */
	const clockText = (ms) => {
		const total = Math.max(0, Math.round(ms / 1e3));
		const minute = Math.floor(total / 60);
		const second = total % 60;
		return `${minute}:${second < 10 ? "0" : ""}${second}`;
	};
	/** 歌词正文摘要：同曲换源 / 补翻译时行数与首末时间可能不变，签名必须带上正文。 */
	function lyricsTextDigest(lines) {
		if (lines.length === 0) return "0";
		let hash = 2166136261;
		for (const line of lines) {
			const text = `${line.text}\u0000${line.translation}`;
			for (let index = 0; index < text.length; index += 1) {
				hash ^= text.charCodeAt(index);
				hash = Math.imul(hash, 16777619) >>> 0;
			}
		}
		return `${lines.length}:${hash.toString(16)}`;
	}
	function songSignature(input) {
		if (!input) return "";
		const first = input.lines[0];
		const last = input.lines[input.lines.length - 1];
		return `${input.trackKey}|${input.durationMs}|${input.lyricOffsetMs}|${input.lines.length}|${first?.timeMs ?? 0}|${last?.timeMs ?? 0}|${lyricsTextDigest(input.lines)}`;
	}
	/** 左右分侧（随机）：纯确定性哈希，跟歌名+行号定死；**不再**强制和上一条换边 ——
	之前那条强制换边把「随机」变成了严格交替，和「交替」看着一模一样。 */
	function siteOf(trackKey, index, previous) {
		if (!previous) {
			let seed = 2654435769 ^ Math.imul(index + 1, 2246822507);
			for (let i = 0; i < trackKey.length; i += 1) {
				seed ^= trackKey.charCodeAt(i);
				seed = Math.imul(seed, 16777619) >>> 0;
			}
			return (seed & 1) === 0 ? "left" : "right";
		}
		let hash = 2654435769 ^ Math.imul(index + 1, 2246822507);
		for (let i = 0; i < trackKey.length; i += 1) {
			hash ^= trackKey.charCodeAt(i);
			hash = Math.imul(hash, 16777619) >>> 0;
		}
		hash ^= hash >>> 15;
		hash = Math.imul(hash, 625341585) >>> 0;
		if (!((hash >>> 8) % 10 >= 4)) return previous;
		return previous === "left" ? "right" : "left";
	}
	function hexToRgb(hex) {
		const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
		if (!match) return null;
		const raw = match[1];
		const full = raw.length === 3 ? raw.split("").map((ch) => ch + ch).join("") : raw;
		const value = Number.parseInt(full, 16);
		return [
			value >> 16 & 255,
			value >> 8 & 255,
			value & 255
		];
	}
	function mixHex(a, b, t) {
		const ca = hexToRgb(a);
		const cb = hexToRgb(b);
		if (!ca || !cb) return a;
		const channel = (i) => Math.round(lerp(ca[i], cb[i], t));
		return `rgb(${channel(0)} ${channel(1)} ${channel(2)})`;
	}
	/** 解析 '#rgb' / '#rrggbb' / 'rgb(r g b)' / 'rgb(r g b / a)'，拿不到就返回 null。 */
	function parseColor(value) {
		const text = value.trim();
		const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
		if (hex) {
			const raw = hex[1];
			const full = raw.length === 3 ? raw.split("").map((ch) => ch + ch).join("") : raw;
			const num = Number.parseInt(full, 16);
			return [
				num >> 16 & 255,
				num >> 8 & 255,
				num & 255,
				1
			];
		}
		const body = /^rgba?\(([^)]+)\)$/i.exec(text);
		if (!body) return null;
		const parts = body[1].split(/[\s,/]+/).filter(Boolean);
		if (parts.length < 3) return null;
		const channel = (raw, max) => {
			const parsed = raw.endsWith("%") ? Number.parseFloat(raw) / 100 * max : Number.parseFloat(raw);
			return Number.isFinite(parsed) ? parsed : 0;
		};
		return [
			channel(parts[0], 255),
			channel(parts[1], 255),
			channel(parts[2], 255),
			parts[3] ? channel(parts[3], 1) : 1
		];
	}
	/** 两个颜色之间插值（含 alpha），逐字点亮要的就是这种连续过渡。 */
	function blendColor(from, to, t) {
		const a = parseColor(from);
		const b = parseColor(to);
		if (!a || !b) return t < .5 ? from : to;
		const k = clamp01(t);
		const channel = (i) => Math.round(lerp(a[i], b[i], k));
		const alpha = Math.round(lerp(a[3], b[3], k) * 1e3) / 1e3;
		return `rgb(${channel(0)} ${channel(1)} ${channel(2)} / ${alpha})`;
	}
	/** 给任意颜色换一个 alpha。 */
	function withAlpha(color, alpha) {
		const parsed = parseColor(color);
		if (!parsed) return color;
		const value = Math.round(clamp01(alpha) * 1e3) / 1e3;
		return `rgb(${Math.round(parsed[0])} ${Math.round(parsed[1])} ${Math.round(parsed[2])} / ${value})`;
	}
	function createHuayuStage(options = {}) {
		const externalClock = options.clock ?? null;
		const config = options.settings ?? huayuSettings;
		const T = options.text ?? ((text) => text);
		const manual = options.manual === true;
		const root = document.createElement("div");
		root.className = "lyrics-stage is-huayu";
		const canvas = document.createElement("canvas");
		canvas.className = "huayu-canvas";
		root.append(canvas);
		const railHit = document.createElement("div");
		railHit.className = "huayu-rail-hit";
		railHit.setAttribute("aria-hidden", "true");
		root.append(railHit);
		const ctx = canvas.getContext("2d");
		const input = document.createElement("textarea");
		input.className = "huayu-input";
		input.rows = 1;
		input.spellcheck = false;
		input.autocomplete = "off";
		input.setAttribute("autocapitalize", "off");
		input.setAttribute("aria-label", T("话语输入"));
		root.append(input);
		let inputFocused = false;
		let inputValue = "";
		let locals = [];
		let localSeq = 0;
		let lastSongMs = 0;
		let overlayBox = {
			x: -1,
			y: -1,
			w: -1,
			h: -1
		};
		let disposed = false;
		let active = false;
		let song = null;
		let songKey = "";
		/** 整首歌每条消息的分侧：只跟 (trackKey, 行号) 有关，窗口怎么滑都不会变。 */
		let sides = [];
		let theme = null;
		/** 「随曲」配色：从当前封面抽出来的主色；取不到就退回主题色。 */
		let coverAccent = null;
		let coverAccentKey = "";
		/** Folia：同一首歌的封面地址可能后到，用令牌挡掉旧封面的迟到取色结果。 */
		let coverAccentToken = 0;
		/** Folia：只在「随曲」气泡外观确实需要时才取封面色（预设质感不发这次采样请求）。 */
		let coverAccentRequested = "";
		let palette = buildPalette(null);
		let raf = 0;
		let teardownTimer = 0;
		let painted = false;
		let anchorMs = 0;
		let anchorAt = 0;
		let playing = false;
		const syncPlayer = () => {
			const state = playerState();
			anchorMs = Number.isFinite(state.positionMs) ? Math.max(0, state.positionMs) : 0;
			anchorAt = performance.now();
			playing = state.playing;
		};
		const unsubscribe = onPlayer(() => {
			syncPlayer();
		});
		let fullWidth = 1, fullHeight = 1, readingLeft = 0, readingTop = 0, readingScale = 1;
		let viewWidth = 1;
		let viewHeight = 1;
		let dpr = 1;
		let bodySize = 24;
		let padX = 20;
		let padY = 15;
		let gap = 16;
		let sideMargin = 40;
		/** 右侧内容边界：对称留白只算 gutter，不再把会话栏那份宽度也留到右边。 */
		let contentRight = 1e3;
		let gutter = 40;
		let avatarSize = 34;
		/** 底部输入条：高度与顶边。 */
		let composerH = 0;
		let composerTop = 0;
		/** 发送钮的悬停/按下两个连续量（0–1），都靠阻尼跟手，不做瞬时跳变。 */
		let sendHover = 0;
		let sendHoverOn = false;
		let sendPress = 0;
		/** 草稿的淡入淡出、当前露出的字数（唱完停在原位淡出，不是「啪」一下消失）。 */
		let draftAlpha = 0;
		let draftChars = [];
		let draftShown = 0;
		let avatarGap = 10;
		let maxTextWidth = 420;
		let baseY = 400;
		let fadeTop = 80;
		let fontFamily = lyricFontStack(DEFAULT_FONT_STACK, "", "huayu");
		const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
		const metrics = () => {
			const cfg = config();
			const chatFont = Math.max(17, Math.min(28, Math.min(viewWidth, viewHeight) * .028));
			bodySize = Math.max(1, Math.min(Math.max(12, Math.round(chatFont * cfg.fontScale)), Math.floor(viewWidth / 12), Math.floor(viewHeight / 14)));
			padX = Math.round(bodySize * .73);
			padY = Math.round(bodySize * .4);
			gap = Math.round(bodySize * .6);
			railUnit = Math.max(13, Math.min(21, Math.round(viewHeight * .0195)));
			railW = cfg.showContacts && viewWidth >= 760 ? Math.round(Math.min(viewWidth * .34, Math.max(260, viewHeight * .3, railUnit * 13)) * cfg.railScale) : 0;
			gutter = Math.max(16, Math.round(viewWidth * .04));
			sideMargin = railW + gutter;
			contentRight = viewWidth - gutter;
			avatarSize = cfg.showAvatar ? Math.round(bodySize * 1.78) : 0;
			avatarGap = cfg.showAvatar ? Math.max(14, Math.round(bodySize * .92)) : 0;
			maxTextWidth = Math.round(Math.min(viewWidth * cfg.widthRatio, bodySize * 26));
			maxTextWidth = Math.max(bodySize, Math.min(maxTextWidth, viewWidth - sideMargin - gutter - avatarSize - avatarGap - 2 * padX));
			const cfgForBar = config();
			composerH = cfgForBar.showComposer ? Math.round(bodySize * 2.75) : 0;
			composerTop = viewHeight - (cfgForBar.showComposer ? Math.round(bodySize * 1.6) : 0) - composerH;
			baseY = Math.round(viewHeight * cfg.baseRatio);
			baseY = Math.min(baseY, composerTop - Math.round(gap * 2.4));
			if (cfg.chatWindow) baseY = Math.min(baseY, viewHeight - bodySize * 2.6);
			fadeTop = Math.round(viewHeight * FADE_TOP_RATIO);
			railHit.style.display = railW > 0 ? "block" : "none";
			railHit.style.width = `${Math.max(0, railW)}px`;
			railHit.style.height = `${Math.max(0, composerTop)}px`;
		};
		/** 影响排版的设置指纹：变了就重测文字宽度（拖动字号/气泡宽度滑杆时实时跟）。 */
		const layoutKeyOf = () => {
			const cfg = config();
			return `${cfg.sideMode}|${cfg.showContacts}|${cfg.railScale}|${railW}|${cfg.chatWindow}|${cfg.fontScale}|${cfg.widthRatio}|${cfg.showAvatar}|${cfg.showTime}|${cfg.showTicks}|${cfg.showTranslation}|${cfg.bubbleStyle}|${cfg.quoteChance}|${viewWidth}x${viewHeight}`;
		};
		let layoutKey = "";
		let spanKey = "";
		let spanTops = [0];
		const canvasTopOf = (index) => {
			const key = layoutKeyOf();
			if (key !== spanKey) {
				spanKey = key;
				spanTops = [0];
			}
			for (let i = spanTops.length - 1; i < index; i += 1) spanTops.push((spanTops[i] ?? 0) + layoutOf(i).height + gap);
			let shift = 0;
			for (const msg of locals) if (msg.atIndex < index) shift += (msg.layout.height + gap) * msg.grow;
			return baseY + (spanTops[index] ?? 0) + shift;
		};
		let resizeKey = "";
		const resize = () => {
			fullWidth = Math.max(1, Math.round(root.clientWidth || window.innerWidth));
			fullHeight = Math.max(1, Math.round(root.clientHeight || window.innerHeight));
			const reading = options.readingBounds?.();
			readingLeft = reading?.left ?? 0;
			readingTop = reading?.top ?? 0;
			const readingWidth = Math.max(1, reading?.width ?? fullWidth), readingHeight = Math.max(1, reading?.height ?? fullHeight);
			readingScale = Math.min(1, readingWidth / 320, readingHeight / 240);
			viewWidth = readingWidth / readingScale;
			viewHeight = readingHeight / readingScale;
			dpr = Math.min(2, Number(root.closest("[data-workshop-dpr-limit]")?.dataset.workshopDprLimit) || 2, Math.max(1, window.devicePixelRatio || 1));
			const key = [
				fullWidth,
				fullHeight,
				readingLeft,
				readingTop,
				viewWidth,
				viewHeight,
				dpr
			].join("|");
			if (key === resizeKey) return;
			resizeKey = key;
			canvas.width = Math.round(fullWidth * dpr);
			canvas.height = Math.round(fullHeight * dpr);
			canvas.style.width = `${fullWidth}px`;
			canvas.style.height = `${fullHeight}px`;
			metrics();
			layoutKey = layoutKeyOf();
			layoutCache.clear();
			for (const entry of entries) entry.layout = layoutOf(entry.index);
		};
		const onWindowResize = () => {
			if (!active) return;
			resize();
		};
		const sizeObserver = new ResizeObserver(onWindowResize);
		sizeObserver.observe(root);
		function buildPalette(source) {
			const themed = source?.accentColor ?? fallback.accentColor;
			const accent = config().bubbleStyle === "auto" && coverAccent ? mixHex(coverAccent, "#2b2530", .12) : themed;
			const primary = source?.primaryColor ?? fallback.primaryColor;
			const rightFill = accent;
			const deepAccent = mixHex(accent, "#5a3a10", .22);
			const background = source?.backgroundColor ?? "#f7f5f2";
			const rgb = parseColor(background) ?? [
				16,
				16,
				24,
				1
			];
			const luminance = (c) => c.slice(0, 3).reduce((sum, v, i) => {
				const s = v / 255;
				return sum + (s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4) * [
					.2126,
					.7152,
					.0722
				][i];
			}, 0);
			const bgL = luminance(rgb), dark = bgL < .18;
			const readable = (color) => {
				const c = parseColor(color), l = c ? luminance(c) : bgL;
				return (Math.max(l, bgL) + .05) / (Math.min(l, bgL) + .05) >= 4.5 ? color : dark ? "#f5f3fa" : "#292333";
			};
			const ink = readable(dark ? primary : mixHex(primary, "#2b2530", .66));
			return {
				leftFill: dark ? mixHex(background, primary, .08) : "rgb(255 255 255 / 0.96)",
				leftText: ink,
				leftMuted: withAlpha(ink, .5),
				rightFill,
				rightFillEdge: deepAccent,
				rightText: "#2a1c08",
				rightMuted: "rgb(58 40 14 / 0.66)",
				hotOnLeft: readable(blendColor(accent, ink, .45)),
				hotOnRight: "#3b2708",
				avatarLeft: ink,
				avatarLeftText: dark ? background : "#fdfaf6",
				avatarRight: accent,
				avatarRightText: "#2a1c08",
				tick: withAlpha(ink, .4),
				typingFill: dark ? mixHex(background, primary, .08) : "rgb(255 255 255 / 0.94)",
				typingDot: withAlpha(ink, .45)
			};
		}
		const layoutCache = /* @__PURE__ */ new Map();
		const fontOf = (size, weight = 600) => `${theme?.fontWeight ?? weight} ${size}px ${fontFamily}`;
		/** 这一行上 Folia 关键词配色的区间（UTF-16 偏移，相对 line.text）；不合法的条目直接丢掉。 */
		const keywordRangesOf = (line) => {
			const raw = Array.isArray(line.keywordRanges) ? line.keywordRanges : [];
			const textLength = line.text.length;
			const ranges = [];
			for (const range of raw) {
				if (!range || !Number.isFinite(range.startOffset) || !Number.isFinite(range.endOffset) || typeof range.color !== "string") continue;
				const start = Math.max(0, Math.min(textLength, Math.round(range.startOffset)));
				const end = Math.max(start, Math.min(textLength, Math.round(range.endOffset)));
				if (end > start) ranges.push({
					startOffset: start,
					endOffset: end,
					color: range.color
				});
			}
			return ranges.sort((a, b) => a.startOffset - b.startOffset || a.endOffset - b.endOffset);
		};
		/** 某个原文偏移落在哪条关键词区间里（区间不重叠，按起点排序）。 */
		const keywordColorAt = (ranges, offset) => {
			for (const range of ranges) {
				if (offset >= range.startOffset && offset < range.endOffset) return range.color;
				if (range.startOffset > offset) break;
			}
		};
		/**
		* 把一段连续文字按关键词区间边界切成若干 glyph。
		* rawFrom 是这段文字在原句 line.text 里的起始 UTF-16 偏移（找不到时为 -1，此时不着色）。
		* 每段的时间按字符长度在 [startMs, endMs] 内线性插值，逐字跟唱的节奏与整词一致。
		*/
		const splitGlyphsByKeywords = (text, rawFrom, startMs, endMs, ranges) => {
			const length = text.length;
			if (length === 0) return [];
			const offsets = /* @__PURE__ */ new Set([0, length]);
			if (rawFrom >= 0 && ranges.length > 0) for (const range of ranges) for (const point of [range.startOffset, range.endOffset]) {
				const local = point - rawFrom;
				if (local > 0 && local < length) offsets.add(local);
			}
			const cuts = [...offsets].sort((a, b) => a - b);
			const span = Math.max(1, endMs - startMs);
			const glyphs = [];
			for (let index = 0; index < cuts.length - 1; index += 1) {
				const from = cuts[index];
				const to = cuts[index + 1];
				if (to <= from) continue;
				const color = rawFrom >= 0 ? keywordColorAt(ranges, rawFrom + from) : void 0;
				glyphs.push({
					text: text.slice(from, to),
					width: 0,
					startMs: startMs + span * from / length,
					endMs: startMs + span * to / length,
					...color ? { color } : {}
				});
			}
			return glyphs;
		};
		const glyphsOf = (line) => {
			if (!ctx) return [];
			const ranges = keywordRangesOf(line);
			const start = line.timeMs;
			const end = start + Math.max(400, line.durationMs);
			if (line.words.length === 0) {
				if (ranges.length === 0) return [{
					text: line.text,
					width: ctx.measureText(line.text).width,
					startMs: start,
					endMs: end
				}];
				return splitGlyphsByKeywords(line.text, 0, start, end, ranges).map((glyph) => ({
					...glyph,
					width: ctx.measureText(glyph.text).width
				}));
			}
			const cjkChar = /[぀-ヿ㐀-䶿一-鿿가-힯！-｠]/;
			const glyphs = [];
			let previousRaw = "";
			let rawCursor = 0;
			for (const word of line.words) {
				if (word.text.length === 0) continue;
				const needSpace = word.spaceBefore === true && previousRaw.length > 0 && !cjkChar.test(previousRaw.slice(-1)) && !cjkChar.test(word.text.slice(0, 1));
				previousRaw = word.text;
				if (needSpace) glyphs.push({
					text: " ",
					width: bodySize * .26,
					startMs: word.startMs,
					endMs: word.startMs + 1
				});
				let rawStart = line.text.indexOf(word.text, rawCursor);
				if (rawStart < 0) rawStart = line.text.indexOf(word.text);
				if (rawStart >= 0) rawCursor = rawStart + word.text.length;
				const wordStart = word.startMs;
				const wordEnd = Math.max(word.endMs, word.startMs + 1);
				if (rawStart < 0 || ranges.length === 0) glyphs.push({
					text: word.text,
					width: 0,
					startMs: wordStart,
					endMs: wordEnd
				});
				else glyphs.push(...splitGlyphsByKeywords(word.text, rawStart, wordStart, wordEnd, ranges));
			}
			return glyphs;
		};
		/** 单个词比整行还宽（长英文 / 链接）时按字拆开，否则永远溢出。 */
		const splitWideGlyph = (glyph, limit) => {
			if (!ctx || glyph.width <= limit) return [glyph];
			const chars = Array.from(glyph.text);
			if (chars.length <= 1) return [glyph];
			return chars.map((char) => ({
				text: char,
				width: ctx.measureText(char).width,
				startMs: glyph.startMs,
				endMs: glyph.endMs,
				...glyph.color ? { color: glyph.color } : {}
			}));
		};
		const wrapGlyphs = (glyphs, limit) => {
			const rows = [];
			let row = [];
			let width = 0;
			const flush = () => {
				if (row.length > 0) rows.push({
					glyphs: row,
					width
				});
				row = [];
				width = 0;
			};
			for (const raw of glyphs) for (const glyph of splitWideGlyph(raw, limit)) {
				if (row.length === 0) {
					const text = glyph.text.replace(/^\s+/, "");
					if (text.length === 0) continue;
					const trimmed = text === glyph.text ? glyph : {
						...glyph,
						text,
						width: ctx ? ctx.measureText(text).width : glyph.width
					};
					row.push(trimmed);
					width = trimmed.width;
					continue;
				}
				if (width + glyph.width > limit) {
					flush();
					const text = glyph.text.replace(/^\s+/, "");
					if (text.length === 0) continue;
					const trimmed = text === glyph.text ? glyph : {
						...glyph,
						text,
						width: ctx ? ctx.measureText(text).width : glyph.width
					};
					row.push(trimmed);
					width = trimmed.width;
					continue;
				}
				row.push(glyph);
				width += glyph.width;
			}
			flush();
			return rows;
		};
		const metaHeightOf = (site) => {
			const cfg = config();
			return cfg.showTime || cfg.showTicks && site === "right" ? Math.round(bodySize * .8) : 0;
		};
		/** 按宽度把一句话截成一行，放不下就结尾加省略号。 */
		const fitQuote = (text, size, limit) => {
			if (!ctx) return text;
			const saved = ctx.font;
			ctx.font = fontOf(size, 500);
			let out = text;
			if (ctx.measureText(out).width > limit) {
				const chars = Array.from(out);
				while (chars.length > 1 && ctx.measureText(`${chars.join("")}\u2026`).width > limit) chars.pop();
				out = `${chars.join("")}\u2026`;
			}
			ctx.font = saved;
			return out;
		};
		/** 这一行抽到的签（0–1，跟歌名+行号定死，同一首歌每次进来一样）。 */
		const quoteDraw = (index) => spread32(hash32(`${songKey}|quote`) + Math.imul(index, 2654435761)) / 4294967296;
		/** 撤回抽签：同样跟歌名+行号定死 —— 同一首歌每次进来撤的还是那几句，不会每帧乱跳。 */
		const revokeDraw = (index) => spread32(hash32(`${songKey}|revoke`) + Math.imul(index, 2246822507)) / 4294967296;
		/** 这一句在这一刻是否已经被撤回：返回 0–1 的进度，-1 = 没撤回或在等待。
		触发点就是「下一句新歌词出现」那一瞬，正好符合「新歌词出现时撤回上一条旧消息」。 */
		const revokedProgress = (index, lyricMs) => {
			const cfg = config();
			const chance = clamp01(cfg.revokeChance);
			if (index < 0 || chance <= 0) return -1;
			if (revokeDraw(index) >= chance) return -1;
			const line = song?.lines[index];
			if (!line) return -1;
			const next = song?.lines[index + 1];
			const at = next ? lineStartMs(next) : lineEndMs(line);
			const ms = Math.max(80, cfg.revokeMs);
			if (lyricMs < at - ms) return -1;
			return clamp01((lyricMs - at) / ms);
		};
		/** 被撤回之后留下的那行小字：「你/对方撤回了一条消息」。 */
		const paintRevokeChip = (site, top, layout, alpha, progress) => {
			if (!ctx) return;
			const size = Math.round(bodySize * .78);
			const text = site === "right" ? T("你撤回了一条消息") : T("对方撤回了一条消息");
			ctx.save();
			ctx.font = fontOf(size, 500);
			const pillW = ctx.measureText(text).width + size * .78 * 2;
			const pillH = size * 1.92;
			const x = (sideMargin + contentRight) / 2 - pillW / 2;
			const y = top + layout.height / 2 - pillH / 2;
			const ease = easeOutCubic(clamp01((progress - .45) / .55));
			ctx.globalAlpha = alpha * ease;
			if (ease <= .004) {
				ctx.restore();
				return;
			}
			ctx.fillStyle = "rgb(43 37 48 / 0.055)";
			ctx.beginPath();
			ctx.roundRect(x, y, pillW, pillH, pillH / 2);
			ctx.fill();
			ctx.fillStyle = palette.leftMuted;
			ctx.textAlign = "center";
			ctx.fillText(text, x + pillW / 2, y + pillH / 2 + size * .02);
			ctx.textAlign = "left";
			ctx.restore();
		};
		/** 引用挑人：跟气泡样式无关（任何皮肤都可能随机带一句引用），按歌名+行号定死抽签。 */
		const quoteSourceOf = (index) => {
			const cfg = config();
			const chance = clamp01(cfg.quoteChance);
			if (index <= 0 || chance <= 0) return -1;
			if (quoteDraw(index) >= chance) return -1;
			if (index > 1 && quoteDraw(index - 1) < chance) return -1;
			const site = sides[index] ?? "left";
			for (let back = index - 1; back >= 0 && back >= index - 3; back -= 1) {
				const source = song?.lines[back];
				if (!source || !source.text.trim()) continue;
				if (sides[back] !== site) return back;
			}
			return -1;
		};
		const layoutOf = (index) => {
			const cached = layoutCache.get(index);
			if (cached) return cached;
			const line = song?.lines[index];
			const empty = {
				rows: [],
				translationRows: [],
				width: padX * 2 + bodySize,
				height: padY * 2 + bodySize * 1.4,
				bodySize,
				bodyLineHeight: Math.round(bodySize * 1.28),
				transSize: Math.round(bodySize * .82),
				transLineHeight: Math.round(bodySize * 1.05),
				padX,
				padY,
				metaH: 0,
				quoteText: "",
				quoteH: 0
			};
			if (!ctx || !line) {
				layoutCache.set(index, empty);
				return empty;
			}
			ctx.save();
			ctx.font = fontOf(bodySize);
			const bodyGlyphs = glyphsOf(line).map((glyph) => ({
				...glyph,
				width: glyph.width > 0 ? glyph.width : ctx.measureText(glyph.text).width
			}));
			const rows = wrapGlyphs(bodyGlyphs, maxTextWidth);
			const transSize = empty.transSize;
			let translationRows = [];
			const translation = line.translation?.trim();
			if (translation && config().showTranslation) {
				ctx.font = fontOf(transSize, 500);
				const glyph = {
					text: translation,
					width: ctx.measureText(translation).width,
					startMs: 0,
					endMs: 0
				};
				translationRows = wrapGlyphs([glyph], maxTextWidth);
			}
			ctx.restore();
			const bodyLineHeight = empty.bodyLineHeight;
			const transLineHeight = empty.transLineHeight;
			let width = 0;
			for (const row of rows) width = Math.max(width, row.width);
			for (const row of translationRows) width = Math.max(width, row.width);
			const quoteSize = Math.round(bodySize * .78);
			const quoteLineHeight = Math.round(quoteSize * 1.24);
			const quotePadL = bodySize * .22;
			const quotePadR = bodySize * .3;
			const quoteBar = Math.max(2, bodySize * .085);
			const quoteGap = bodySize * .32;
			let quoteText = "";
			let quoteH = 0;
			let quoteWidth = 0;
			const quoteIndex = quoteSourceOf(index);
			if (quoteIndex >= 0) {
				const source = song?.lines[quoteIndex]?.text.trim() ?? "";
				if (source.length > 0) {
					const quoteLimit = Math.max(60, maxTextWidth - quotePadL - quoteBar - quoteGap - quotePadR);
					quoteText = fitQuote(source, quoteSize, quoteLimit);
					ctx.font = fontOf(quoteSize, 500);
					quoteWidth = ctx.measureText(quoteText).width + quotePadL + quoteBar + quoteGap + quotePadR;
					quoteH = quoteLineHeight + bodySize * .86;
				}
			}
			if (quoteWidth > 0) width = Math.max(width, quoteWidth);
			const hasTrans = translationRows.length > 0;
			const metaH = metaHeightOf(sides[index] ?? "left");
			const height = padY * 2 + quoteH + rows.length * bodyLineHeight + (hasTrans ? Math.round(bodySize * .15) + translationRows.length * transLineHeight : 0) + metaH;
			const layout = {
				rows,
				translationRows,
				width: Math.max(width + padX * 2, bodySize * 2.4),
				height,
				bodySize,
				bodyLineHeight,
				transSize,
				transLineHeight,
				padX,
				padY,
				metaH,
				quoteText,
				quoteH
			};
			layoutCache.set(index, layout);
			return layout;
		};
		let entries = [];
		let lineIndex = -1;
		let typingAlpha = 0;
		let typingSite = "left";
		let layerAlpha = 0;
		let lastFrameAt = 0;
		const resetStream = () => {
			entries = [];
			locals = [];
			lineIndex = -1;
			typingAlpha = 0;
			layerAlpha = 0;
			spanKey = "";
			camSnap = true;
		};
		/** 列表从「当前播放前 5 首」开始，一直排到队列末尾。 */
		const RAIL_HISTORY = 5;
		/** 队列比一屏长时的滚动量（px）：target 是滚轮/点击给的目标，scroll 是画出来的位置。 */
		let railScroll = 0;
		let railScrollTarget = 0;
		/** 队列窗口（当前播放前 5 首）换起点时的补偿位移，按行数记，随时间衰减到位。 */
		let railShiftRows = 0;
		let railW = 0;
		/** 待播栏自己的字号（不跟气泡字号走，气泡缩小时联系人栏也不至于糊成一团）。 */
		let railUnit = 16;
		let railAlpha = 0;
		let railY = 0;
		let railYReady = false;
		let railRows = [];
		/** 待播栏列的是播放队列：当前播放前 5 首 + 当前 + 后面全部。 */
		let railQueue = [];
		let railQueueKey = "";
		let camX = 0;
		let camVX = 0;
		let camScroll = 0;
		let camScrollV = 0;
		let camSnap = false;
		let camClock = 0;
		let camZoom = 0;
		let camZoomV = 0;
		let camFx = 0;
		let camFy = 0;
		let camFxV = 0;
		let camFyV = 0;
		/** 镜头焦点：正在唱的这句；它还没进视野就退回最新一条。 */
		const camFocus = (line) => {
			let target = entries[entries.length - 1];
			for (let i = entries.length - 1; i >= 0; i -= 1) {
				const entry = entries[i];
				if (entry && !entry.retiring && entry.index === line) {
					target = entry;
					break;
				}
			}
			if (!target) return {
				x: viewWidth * .5,
				y: baseY
			};
			const layout = target.layout;
			return {
				x: bubbleX(layout, target.site) + layout.width * .5,
				y: target.top + layout.height * .5
			};
		};
		const bubbleX = (layout, site) => {
			if (site === "left") return sideMargin + avatarSize + avatarGap;
			return contentRight - avatarSize - avatarGap - layout.width;
		};
		const avatarX = (site) => site === "left" ? sideMargin : contentRight - avatarSize;
		const SKIN_ORDER = [
			"jelly",
			"cream",
			"ink"
		];
		const bubbleColors = {
			jelly: {
				left: "#383a40",
				right: "#1764ce",
				text: "#f8fbff",
				hot: "#ffffff"
			},
			cream: {
				left: "#f6eee4",
				right: "#efd2bb",
				text: "#362b25",
				hot: "#692f16"
			},
			ink: {
				left: "#362e40",
				right: "#63476e",
				text: "#fff5ff",
				hot: "#ffe3fc"
			},
			quote: {
				left: "#ffffff",
				right: "#f5e7d1",
				text: "#322b29",
				hot: "#634521"
			}
		};
		let skinId = "jelly";
		/** 「随曲」的壳：颜色不是预设色板，而是按当前封面主色现算 ——
		收信是封面色的极浅纸色，发信是压深一档的封面色，正文统一用暖墨色。 */
		const coverSkin = () => {
			const accent = coverAccent ?? fallback.accentColor;
			return {
				left: mixHex(accent, "#ffffff", .88),
				right: mixHex(accent, "#ffffff", .3),
				text: "#2a2418",
				hot: mixHex(accent, "#1d1710", .46)
			};
		};
		/** 当前生效的壳色：随曲跟封面，其余用预设色板。 */
		const skinColors = () => config().bubbleStyle === "auto" ? coverSkin() : bubbleColors[skinId];
		let shapeSequence = [];
		let sequenceSettings = null;
		let sequenceSong = "";
		const shapeForLine = (index) => {
			const cfg = config();
			return cfg.randomShapes && shapeSequence[index] || cfg.shape;
		};
		const isLinear = (shape) => lineMotifs.has(shape) || [
			"underline",
			"rail",
			"elbow",
			"orbit",
			"route",
			"brackets",
			"wave"
		].includes(shape);
		const bodyColor = (shape) => isLinear(shape) ? palette.leftText : skinColors().text;
		const hotColor = (shape) => isLinear(shape) ? palette.hotOnLeft : skinColors().hot;
		const mutedColor = (shape) => withAlpha(bodyColor(shape), .68);
		const paintChrome = (shape, x, y, w, h, site, alpha) => {
			if (!ctx) return;
			const cfg = config();
			const base = skinColors()[site];
			const unit = Math.min(bodySize, w / 2, h / 2);
			if (drawMessageMotif(ctx, shape, x, y, w, h, site === "right", unit, base, blendColor(base, "#514654", .58), alpha * cfg.bubbleAlpha, avatarGap)) return;
			if (isLinear(shape) && shape !== "underline" && shape !== "rail") {
				ctx.save();
				ctx.translate(site === "left" ? x : x + w, y);
				ctx.scale(site === "left" ? 1 : -1, 1);
				ctx.globalAlpha = alpha * cfg.bubbleAlpha;
				ctx.strokeStyle = ctx.fillStyle = blendColor(base, "#504555", .5);
				ctx.lineWidth = Math.max(1.2, unit * .085);
				ctx.lineCap = ctx.lineJoin = "round";
				ctx.beginPath();
				const foot = h - 2;
				const reach = cfg.showAvatar ? Math.max(0, avatarGap - 3) : 0;
				const origin = Math.min(h * .5, avatarCenterY(0));
				if (shape === "brackets") for (const [cx, cy, dx, dy] of [
					[
						1,
						1,
						1,
						1
					],
					[
						w - 1,
						1,
						-1,
						1
					],
					[
						1,
						h - 1,
						1,
						-1
					],
					[
						w - 1,
						h - 1,
						-1,
						-1
					]
				]) {
					ctx.moveTo(cx + dx * unit * .55, cy);
					ctx.lineTo(cx, cy);
					ctx.lineTo(cx, cy + dy * unit * .45);
				}
				else if (shape === "wave") {
					const count = Math.max(3, Math.floor(w / 5));
					for (let i = 0; i < count; i++) {
						const px = (i + .5) * w / count;
						ctx.moveTo(px, foot);
						ctx.lineTo(px, foot - unit * (.08 + .22 * Math.sin(i * .69) ** 2));
					}
				} else {
					ctx.moveTo(-reach, origin);
					if (shape === "orbit") {
						ctx.bezierCurveTo(-reach * .5, origin, -unit * .3, foot, unit * .6, foot);
						ctx.lineTo(unit * 1.4, foot);
					} else {
						if (shape === "route") ctx.setLineDash([3, 3]);
						ctx.lineTo(-reach * .42, origin);
						ctx.lineTo(2, foot);
						ctx.lineTo(shape === "route" ? w - 3 : unit * 1.5, foot);
					}
				}
				ctx.stroke();
				if (shape === "route" || shape === "orbit" || shape === "elbow") {
					const end = shape === "route" ? w - 3 : unit * (shape === "orbit" ? 1.4 : 1.5);
					for (const [px, py] of [[-reach, origin], [end, foot]]) {
						ctx.beginPath();
						ctx.arc(px, py, 2.3, 0, Math.PI * 2);
						ctx.fill();
					}
				}
				ctx.restore();
				return;
			}
			if (isLinear(shape)) {
				ctx.save();
				ctx.globalAlpha = alpha * cfg.bubbleAlpha;
				const horizontal = shape === "underline";
				const inset = Math.min(bodySize * .4, h / 4);
				const startX = site === "left" ? x + 2 : x + w - 2;
				const endX = horizontal ? x + w - (startX - x) : startX;
				const endY = y + h - (horizontal ? 2 : inset);
				ctx.strokeStyle = ctx.fillStyle = blendColor(base, "#514654", .42);
				ctx.lineWidth = horizontal ? 1.4 : 2.6;
				ctx.lineCap = "round";
				ctx.beginPath();
				ctx.moveTo(startX, horizontal ? endY : y + inset);
				ctx.lineTo(endX, endY);
				ctx.stroke();
				if (horizontal) {
					ctx.beginPath();
					ctx.arc(startX, endY, 2.6, 0, Math.PI * 2);
					ctx.fill();
				}
				ctx.restore();
				return;
			}
			const glaze = ctx.createLinearGradient(x, y, x, y + h);
			const glazeTop = config().bubbleStyle === "auto" ? .18 : skinId === "cream" ? .22 : .07;
			glaze.addColorStop(0, blendColor(base, "#ffffff", glazeTop));
			glaze.addColorStop(1, base);
			ctx.beginPath();
			if ([
				"ticket",
				"receipt",
				"ribbon",
				"tab",
				"stack"
			].includes(shape)) {
				ctx.save();
				ctx.translate(site === "left" ? x : x + w, y);
				ctx.scale(site === "left" ? 1 : -1, 1);
				if (shape === "stack") {
					ctx.globalAlpha = alpha * cfg.bubbleAlpha;
					ctx.fillStyle = blendColor(base, "#70647c", .38);
					ctx.fillRect(3, 3, w, h);
					ctx.rect(0, 0, w, h);
				} else {
					ctx.moveTo(0, 0);
					if (shape === "tab") {
						ctx.lineTo(0, -3);
						ctx.lineTo(w * .34, -3);
						ctx.lineTo(w * .34 + 5, 0);
					}
					ctx.lineTo(w, 0);
					if (shape === "ribbon") ctx.lineTo(w - unit * .43, h / 2);
					if (shape === "ticket") {
						ctx.lineTo(w, h / 2 - unit * .25);
						ctx.arc(w, h / 2, unit * .25, -Math.PI / 2, Math.PI / 2, true);
					}
					ctx.lineTo(w, h);
					if (shape === "receipt") {
						const teeth = Math.max(3, Math.round(w / 8));
						for (let i = teeth; i > 0; i--) {
							ctx.lineTo((i - .5) * w / teeth, h + 3);
							ctx.lineTo((i - 1) * w / teeth, h);
						}
					}
					ctx.lineTo(0, h);
					if (shape === "ticket") {
						ctx.lineTo(0, h / 2 + unit * .25);
						ctx.arc(0, h / 2, unit * .25, Math.PI / 2, -Math.PI / 2, true);
					}
					ctx.closePath();
				}
				ctx.restore();
			} else if (shape === "pill") ctx.roundRect(x, y, w, h, Math.min(w / 2, h / 2, bodySize * 1.5 * cfg.radius));
			else if (shape === "card") {
				const cut = Math.min(w / 4, h / 3, bodySize * .7);
				const leftCut = site === "right" ? cut : 0;
				const rightCut = cut - leftCut;
				ctx.moveTo(x + leftCut, y);
				ctx.lineTo(x + w - rightCut, y);
				ctx.lineTo(x + w, y + rightCut);
				ctx.lineTo(x + w, y + h);
				ctx.lineTo(x, y + h);
				ctx.lineTo(x, y + leftCut);
				ctx.closePath();
			} else roundRect(x, y, w, h, bodySize * 1.05 * cfg.radius, site);
			ctx.save();
			ctx.globalAlpha = alpha * cfg.bubbleAlpha;
			ctx.shadowColor = "rgb(58 44 24 / .12)";
			ctx.shadowOffsetY = 3;
			ctx.shadowBlur = 10;
			ctx.fillStyle = glaze;
			ctx.fill();
			ctx.shadowBlur = 0;
			ctx.shadowOffsetY = 0;
			ctx.strokeStyle = "rgb(43 37 48 / 0.07)";
			ctx.lineWidth = 1;
			ctx.stroke();
			if (shape === "ticket") {
				const seamX = site === "left" ? x + w - unit * .42 : x + unit * .42;
				ctx.beginPath();
				ctx.setLineDash([2, 3]);
				ctx.strokeStyle = withAlpha(bodyColor(shape), .35);
				ctx.moveTo(seamX, y + 2);
				ctx.lineTo(seamX, y + h - 2);
				ctx.stroke();
			}
			ctx.restore();
		};
		const drawGlyphRow = (shape, row, x, y, lyricMs, alpha) => {
			if (!ctx) return;
			const cfg = config();
			const unlit = cfg.unlitOpacity;
			const body = bodyColor(shape);
			const hot = hotColor(shape);
			/** 关键词字形：正文用宿主给的色；正在唱 / 高光时在它基础上向白色提亮，辉光也用这个提亮色。 */
			const hotOf = (color) => color ? blendColor(color, "#ffffff", .42) : hot;
			let cursor = x;
			for (const glyph of row.glyphs) {
				const glyphBody = glyph.color || body;
				const glyphHot = hotOf(glyph.color);
				const span = Math.max(60, glyph.endMs - glyph.startMs);
				const litRamp = Math.min(150, Math.max(60, span * .55));
				const doneRamp = Math.min(260, Math.max(110, span * .85));
				const lit = clamp01((lyricMs - glyph.startMs) / litRamp);
				const done = clamp01((lyricMs - glyph.endMs) / doneRamp);
				const heat = lit * (1 - done);
				const level = Math.max(lit, done);
				if (heat > .004) {
					const cx = cursor + glyph.width / 2;
					const lift = heat * bodySize * .07;
					const pop = 1 + heat * .04;
					ctx.save();
					ctx.translate(cx, y - lift);
					ctx.scale(pop, pop);
					ctx.translate(-cx, -y);
					ctx.fillStyle = blendColor(glyphBody, glyphHot, heat);
					ctx.globalAlpha = alpha * lerp(unlit, 1, level);
					ctx.shadowColor = glyphHot;
					ctx.shadowBlur = heat * bodySize * .62 * cfg.glow;
					ctx.fillText(glyph.text, cursor, y);
					ctx.restore();
				} else {
					ctx.fillStyle = glyphBody;
					ctx.globalAlpha = alpha * lerp(unlit, 1, level);
					ctx.shadowBlur = 0;
					ctx.fillText(glyph.text, cursor, y);
				}
				cursor += glyph.width;
			}
			ctx.shadowBlur = 0;
			ctx.globalAlpha = alpha;
		};
		const avatarCenterX = (site) => avatarX(site) + avatarSize / 2;
		const avatarCenterY = (top) => top + avatarSize / 2 + bodySize * .1;
		const roundRect = (x, y, w, h, radius, tail) => {
			if (!ctx) return;
			const r = Math.min(radius, w / 2, h / 2);
			ctx.save();
			ctx.translate(tail === "left" ? x : x + w, y);
			ctx.scale(tail === "left" ? 1 : -1, 1);
			ctx.beginPath();
			ctx.moveTo(r, 0);
			ctx.arcTo(w, 0, w, h, r);
			ctx.arcTo(w, h, 0, h, r);
			ctx.arcTo(0, h, 0, 0, r);
			const tipY = Math.min(h / 2, Math.max(r * .4, avatarCenterY(0)));
			ctx.lineTo(0, Math.min(h - r, tipY + r * .55));
			ctx.quadraticCurveTo(0, tipY + r * .18, -r * .22, tipY);
			ctx.quadraticCurveTo(0, tipY, r * .08, tipY - r * .24);
			ctx.quadraticCurveTo(r * .2, 0, r, 0);
			ctx.closePath();
			ctx.restore();
		};
		/** 引用块：一小块灰底 + 左侧竖条 + 被引用的那句话（一行，超了截断）。 */
		const paintQuote = (shape, x, top, layout, alpha) => {
			if (!ctx || !layout.quoteText) return;
			const boxH = layout.quoteH - bodySize * .34;
			const qx = x + layout.padX;
			const qw = layout.width - layout.padX * 2;
			const qy = top + layout.padY + bodySize * .2;
			if (qw <= bodySize * 1.6 || boxH <= bodySize * .5) return;
			const padL = bodySize * .22;
			const barW = Math.max(2, bodySize * .085);
			const gap = bodySize * .32;
			ctx.save();
			ctx.globalAlpha = alpha * .94;
			ctx.beginPath();
			ctx.roundRect(qx, qy, qw, boxH, Math.min(bodySize * .4, boxH / 2));
			ctx.fillStyle = withAlpha(bodyColor(shape), .06);
			ctx.fill();
			ctx.beginPath();
			ctx.roundRect(qx + padL, qy + boxH * .24, barW, boxH * .52, barW / 2);
			ctx.fillStyle = withAlpha(fallback.accentColor, .6);
			ctx.fill();
			ctx.font = fontOf(Math.round(bodySize * .78), 500);
			ctx.fillStyle = mutedColor(shape);
			ctx.textAlign = "left";
			ctx.textBaseline = "middle";
			ctx.fillText(layout.quoteText, qx + padL + barW + gap, qy + boxH / 2);
			ctx.textBaseline = "alphabetic";
			ctx.restore();
			ctx.font = fontOf(bodySize);
			ctx.textAlign = "left";
		};
		const paintBubble = (shape, line, layout, site, top, lyricMs, alpha, motion, sent) => {
			if (!ctx || alpha <= .004) return;
			const cfg = config();
			const x = bubbleX(layout, site);
			const centerX = avatarCenterX(site);
			const centerY = avatarCenterY(top);
			const tilt = cfg.tilt * (site === "left" ? -1 : 1) * .016;
			ctx.save();
			ctx.translate(centerX + motion.dx, centerY + motion.dy);
			const rot = motion.rot + tilt;
			if (rot !== 0) ctx.rotate(rot);
			ctx.scale(Math.max(0, motion.sx), Math.max(0, motion.sy));
			ctx.translate(-centerX, -centerY);
			ctx.globalAlpha = alpha;
			paintChrome(shape, x, top, layout.width, layout.height, site, alpha);
			if (layout.quoteH > 0) paintQuote(shape, x, top, layout, alpha);
			const textX = x + layout.padX;
			let cursorY = top + layout.padY + layout.quoteH + layout.bodyLineHeight / 2;
			ctx.font = fontOf(bodySize);
			ctx.textAlign = "left";
			for (const row of layout.rows) {
				drawGlyphRow(shape, row, textX, cursorY, lyricMs, alpha);
				cursorY += layout.bodyLineHeight;
			}
			if (cfg.showTranslation && layout.translationRows.length > 0) {
				cursorY += Math.round(bodySize * .15) - layout.bodyLineHeight / 2 + layout.transLineHeight / 2;
				ctx.font = fontOf(layout.transSize, 500);
				ctx.fillStyle = mutedColor(shape);
				for (const row of layout.translationRows) {
					ctx.globalAlpha = alpha * .72;
					ctx.fillText(row.glyphs.map((glyph) => glyph.text).join(""), textX, cursorY);
					cursorY += layout.transLineHeight;
				}
				ctx.font = fontOf(bodySize);
				ctx.globalAlpha = alpha;
			}
			const contentH = layout.height - layout.padY * 2 - layout.metaH;
			const metaY = top + layout.padY + contentH + layout.metaH * .5;
			const metaFont = fontOf(Math.round(bodySize * .66), 500);
			const metaEdge = x + layout.width - layout.padX * .55;
			const step = bodySize * .3;
			const tickW = step * 2;
			const wantsTicks = layout.metaH > 0 && cfg.showTicks && sent && site === "right";
			const tickP = wantsTicks ? clamp01((lyricMs - lineEndMs(line)) / 260) : 0;
			const tickEase = tickP <= 0 ? 0 : 1 - Math.pow(1 - tickP, 3);
			let metaRight = metaEdge - tickW * clamp01(tickEase * 1.6);
			if (wantsTicks && tickEase > .001) {
				ctx.strokeStyle = mutedColor(shape);
				ctx.lineWidth = Math.max(1.2, bodySize * .075);
				ctx.lineCap = "round";
				ctx.lineJoin = "round";
				for (let i = 0; i < 2; i += 1) {
					const local = clamp01((tickEase - i * .3) / .7);
					if (local <= .001) continue;
					const bx = metaEdge - step * .55 - i * step * .95;
					const pop = .55 + .45 * local + Math.sin(Math.PI * local) * .16;
					ctx.save();
					ctx.translate(bx, metaY);
					ctx.scale(pop, pop);
					ctx.translate(-bx, -metaY);
					ctx.globalAlpha = alpha * .9 * Math.min(1, local * 2.4);
					ctx.beginPath();
					ctx.moveTo(bx - step * .62, metaY);
					ctx.lineTo(bx - step * .2, metaY + step * .4);
					ctx.lineTo(bx + step * .55, metaY - step * .44);
					ctx.stroke();
					ctx.restore();
				}
				ctx.globalAlpha = alpha;
			}
			if (layout.metaH > 0 && cfg.showTime) {
				ctx.font = metaFont;
				ctx.fillStyle = mutedColor(shape);
				ctx.globalAlpha = alpha * .72;
				ctx.textAlign = "right";
				ctx.fillText(clockText(line.timeMs + (song?.lyricOffsetMs ?? 0)), metaRight, metaY);
				ctx.textAlign = "left";
				ctx.font = fontOf(bodySize);
				ctx.globalAlpha = alpha;
			}
			ctx.restore();
		};
		const avatarImages = /* @__PURE__ */ new Map();
		const avatarImageOf = (src) => {
			if (!src) return null;
			const hit = avatarImages.get(src);
			if (hit) {
				avatarImages.delete(src);
				avatarImages.set(src, hit);
				return hit.complete && hit.naturalWidth > 0 ? hit : null;
			}
			const image = new Image();
			image.decoding = "async";
			image.src = src;
			avatarImages.set(src, image);
			while (avatarImages.size > 20) {
				const oldest = avatarImages.keys().next().value;
				if (!oldest || oldest === src) break;
				avatarImages.delete(oldest);
			}
			return null;
		};
		/** 封面地址缓存：onlineArtwork 会把端口/token 重新绑一遍、加缩略宽度，没真封面时给程序化 SVG。
		*  直接拿 track.cover 用是不行的——那串常为空，或还绑着上次启动的端口。 */
		const coverSources = /* @__PURE__ */ new Map();
		const coverSrcOf = (track) => {
			if (!track) return "";
			const key = `${track.id}|${track.cover ?? ""}`;
			const cached = coverSources.get(key);
			if (cached) return cached;
			const src = onlineArtwork(track, 128);
			coverSources.set(key, src);
			if (coverSources.size > 24) {
				const oldest = coverSources.keys().next().value;
				if (oldest) coverSources.delete(oldest);
			}
			return src;
		};
		let trackCoverSrc = "";
		let trackCoverKey = "";
		/** 当前这首歌的封面地址：只有换歌才重新取，每帧调用不造对象。 */
		const trackCover = () => {
			const track = playerState().track;
			const key = track ? `${track.id}|${track.cover ?? ""}` : "";
			if (key !== trackCoverKey) {
				trackCoverKey = key;
				trackCoverSrc = coverSrcOf(track);
			}
			return trackCoverSrc;
		};
		let bgCache = null;
		let bgCacheKey = "";
		let bgOffApplied = null;
		/** 封面铺底：缩到 1/3 分辨率画一次模糊，再整块放大 —— 每帧只是一次 drawImage。 */
		const buildBackdrop = (image, key) => {
			const w = Math.max(2, Math.round(fullWidth / 3));
			const h = Math.max(2, Math.round(fullHeight / 3));
			const buffer = document.createElement("canvas");
			buffer.width = w;
			buffer.height = h;
			const paint = buffer.getContext("2d");
			if (!paint) return;
			const naturalW = Math.max(1, image.naturalWidth);
			const naturalH = Math.max(1, image.naturalHeight);
			const scale = Math.max(w / naturalW, h / naturalH) * 1.18;
			const dw = naturalW * scale;
			const dh = naturalH * scale;
			paint.filter = "blur(7px) saturate(1.06)";
			paint.drawImage(image, (w - dw) / 2, (h - dh) / 2, dw, dh);
			paint.filter = "none";
			const veil = paint.createLinearGradient(0, 0, 0, h);
			veil.addColorStop(0, "rgb(248 246 243 / 0.84)");
			veil.addColorStop(.55, "rgb(247 245 242 / 0.92)");
			veil.addColorStop(1, "rgb(244 241 237 / 0.88)");
			paint.fillStyle = veil;
			paint.fillRect(0, 0, w, h);
			bgCache = buffer;
			bgCacheKey = key;
		};
		const paintBackdrop = () => {
			if (!ctx) return;
			const off = config().bgMode === "off";
			if (bgOffApplied !== off) {
				bgOffApplied = off;
				root.classList.toggle("is-bg-off", off);
			}
			if (off) return;
			const src = trackCover();
			const image = src ? avatarImageOf(src) : null;
			if (!image) return;
			const key = `${src}|${Math.round(fullWidth)}|${Math.round(fullHeight)}|${dpr}`;
			if (!bgCache || bgCacheKey !== key) buildBackdrop(image, key);
			if (bgCache) ctx.drawImage(bgCache, 0, 0, fullWidth, fullHeight);
		};
		const paintAvatar = (site, top, alpha) => {
			if (!ctx || !config().showAvatar || avatarSize <= 0) return;
			const cfg = config();
			const r = avatarSize / 2;
			const cx = avatarCenterX(site);
			const cy = avatarCenterY(top);
			const shapePath = () => {
				if (!ctx) return;
				ctx.beginPath();
				if (cfg.avatarShape === "squircle") {
					const radius = avatarSize * .3;
					ctx.roundRect(cx - r, cy - r, avatarSize, avatarSize, radius);
				} else ctx.arc(cx, cy, r, 0, Math.PI * 2);
			};
			ctx.save();
			ctx.globalAlpha = alpha;
			const src = (site === "left" ? cfg.avatarLeftImage : cfg.avatarRightImage) || (site === "left" ? trackCover() : "");
			const picture = avatarImageOf(src);
			if (picture) {
				ctx.save();
				shapePath();
				ctx.clip();
				const ratio = Math.max(avatarSize / picture.naturalWidth, avatarSize / picture.naturalHeight);
				const dw = picture.naturalWidth * ratio;
				const dh = picture.naturalHeight * ratio;
				ctx.drawImage(picture, cx - dw / 2, cy - dh / 2, dw, dh);
				ctx.restore();
			} else {
				shapePath();
				if (site === "right") {
					const grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
					grad.addColorStop(0, palette.rightFill);
					grad.addColorStop(1, palette.rightFillEdge);
					ctx.fillStyle = grad;
				} else ctx.fillStyle = palette.avatarLeft;
				ctx.fill();
			}
			shapePath();
			ctx.strokeStyle = "rgb(43 37 48 / 0.12)";
			ctx.lineWidth = 1;
			ctx.stroke();
			if (!picture) {
				const text = site === "left" ? cfg.avatarLeftText : cfg.avatarRightText;
				const glyphSize = Math.round(avatarSize * (Array.from(text).length > 1 ? .34 : .5));
				ctx.fillStyle = site === "left" ? palette.avatarLeftText : palette.avatarRightText;
				ctx.font = fontOf(glyphSize, 700);
				ctx.textAlign = "center";
				ctx.textBaseline = "middle";
				ctx.fillText(text, cx, cy + .5);
			}
			ctx.restore();
			ctx.textAlign = "left";
		};
		const paintTyping = (site, alpha, now) => {
			if (!ctx || alpha <= .004) return;
			const padXTyping = bodySize * .86;
			const padYTyping = bodySize * .72;
			const dotR = bodySize * .15;
			const step = bodySize * .42;
			const width = padXTyping * 2 + step * 2;
			const height = padYTyping * 2 + dotR * 2 + bodySize * .5;
			const top = Math.min(baseY + gap, composerTop - height - Math.round(bodySize * .5));
			const x = site === "left" ? sideMargin + avatarSize + avatarGap : contentRight - avatarSize - avatarGap - width;
			ctx.save();
			ctx.globalAlpha = alpha;
			roundRect(x, top, width, height, Math.round(bodySize * .9), site);
			ctx.fillStyle = palette.typingFill;
			ctx.fill();
			ctx.strokeStyle = "rgb(43 37 48 / 0.1)";
			ctx.lineWidth = 1;
			ctx.stroke();
			ctx.fillStyle = palette.typingDot;
			const baseDotY = top + height / 2;
			for (let i = 0; i < 3; i += 1) {
				const phase = (now / 420 + i * .34) % 1;
				const lift = Math.sin(phase * Math.PI * 2) * bodySize * .12;
				const dotAlpha = .45 + .55 * Math.max(0, Math.sin(phase * Math.PI));
				ctx.globalAlpha = alpha * dotAlpha;
				ctx.beginPath();
				ctx.arc(x + padXTyping + dotR + i * step, baseDotY + lift, dotR, 0, Math.PI * 2);
				ctx.fill();
			}
			ctx.restore();
		};
		const ENTER_ORDER = [
			"hop",
			"stretch",
			"swing"
		];
		const hash32 = (text) => {
			let hash = 2166136261;
			for (let i = 0; i < text.length; i += 1) {
				hash ^= text.charCodeAt(i);
				hash = Math.imul(hash, 16777619) >>> 0;
			}
			return hash >>> 0;
		};
		/** murmur3 的 fmix32：把只差一位的种子彻底打散。
		*  FNV 直接吃「歌名|引用|12」这种只差尾字的串时，相邻行号的比值只挪 0.0039，
		*  一旦压到概率线以下就会连着上百行都命中——表现就是「引了一条以后全都引用」。 */
		const spread32 = (seed) => {
			let x = seed >>> 0;
			x ^= x >>> 16;
			x = Math.imul(x, 2146121005) >>> 0;
			x ^= x >>> 15;
			x = Math.imul(x, 2221713035) >>> 0;
			x ^= x >>> 16;
			return x >>> 0;
		};
		const enterKindOf = (index, cfgEnter) => {
			if (cfgEnter !== "auto") return cfgEnter;
			return ENTER_ORDER[hash32(`${songKey}|enter|${index}`) % ENTER_ORDER.length] ?? "hop";
		};
		/** 临界阻尼的落位响应：从 1 单调衰减到 0，永不反向 —— 位置用它，看着是被按住停下，不是飞过头。 */
		const settleResponse = (p, w) => Math.exp(-w * p) * (1 + w * p);
		/** 阻尼振子的「回正响应」：起步为 1，按弹性来回摆几次后归零。旋转用它 = 甩出去再回正。 */
		const ringResponse = (p, w, zeta) => {
			if (zeta >= .999) return settleResponse(p, w);
			const wd = w * Math.sqrt(1 - zeta * zeta);
			return Math.exp(-zeta * w * p) * (Math.cos(wd * p) + zeta * w / wd * Math.sin(wd * p));
		};
		/** 缩放的弹簧响应：从 from 逼到 1；允许过冲（体积是唯一允许过冲的通道）。 */
		const scaleResponse = (p, from, w, zeta) => 1 - (1 - from) * ringResponse(p, w, zeta);
		const motionOf = (site, phase, kind) => {
			const cfg = config();
			const p = reducedMotion.matches ? 1 : clamp01(phase);
			const dir = site === "left" ? -1 : 1;
			const enterElastic = Math.max(0, Math.min(2, cfg.enterElastic));
			const bounce = Math.max(0, Math.min(2, cfg.elasticity));
			const speed = 8.5 + enterElastic * 3.4;
			const approach = reducedMotion.matches ? 0 : settleResponse(p, speed);
			const travel = approach * (.42 + Math.min(2.2, Math.max(0, cfg.overshoot)) * .15);
			const zeta = Math.max(.18, Math.min(.99, .95 - bounce * .53));
			const depth = Math.max(0, Math.min(.5, cfg.popDepth)) + (enterElastic - 1) * .03;
			const from = Math.max(.4, Math.min(.98, 1 - depth - (kind === "stretch" ? .04 : 0)));
			const scaleW = 12 + enterElastic * 3;
			const grow = reducedMotion.matches ? 1 : scaleResponse(p, from, scaleW, zeta);
			const rotAmp = Math.max(0, Math.min(12, cfg.swayAngle)) * Math.PI / 180 * (kind === "swing" ? 1.6 : 1);
			const rotW = (16 + enterElastic * 4) * Math.max(.4, Math.min(2.2, cfg.swaySpeed));
			const rotZeta = Math.max(.22, Math.min(.62, zeta * .8));
			const sway = Math.exp(-rotZeta * rotW * p) * Math.sin(rotW * p);
			const tilt = reducedMotion.matches ? 0 : sway;
			const lateral = kind === "stretch" ? 1 : kind === "swing" ? .5 : .34;
			const vertical = kind === "hop" ? 1 : kind === "swing" ? .5 : .3;
			const squash = kind === "hop" ? approach * .06 : kind === "stretch" ? approach * .1 : 0;
			return {
				dx: -dir * bodySize * cfg.enterDrift * travel * lateral,
				dy: -bodySize * cfg.enterRise * travel * vertical,
				sx: grow * (1 + squash),
				sy: grow * (1 - squash * .7),
				rot: dir * rotAmp * tilt
			};
		};
		const lineStartMs = (line) => line.timeMs + (song?.lyricOffsetMs ?? 0);
		const lineEndMs = (line) => lineStartMs(line) + Math.max(line.durationMs, 1200);
		const activeIndexAt = (songMs) => {
			const lines = song?.lines ?? [];
			let index = -1;
			for (let i = 0; i < lines.length; i += 1) if (songMs + 1e-6 >= (lines[i]?.timeMs ?? 0) + (song?.lyricOffsetMs ?? 0)) index = i;
			else break;
			return index;
		};
		const markPainted = () => {
			if (painted) return;
			painted = true;
			root.classList.add("is-ready", "is-painted");
			if ((song?.lines.length ?? 0) > 0) root.classList.add("is-content");
		};
		let sidesMode = "";
		/** 拆词设置快照：开关或字数一变，整首歌要重新切段。 */
		let splitKey = "";
		/** 拆句抽签：这一行要不要切开，按歌+行号定死，同一首歌每次进来切的是同样几句。 */
		const splitDraw = (trackKey, index) => spread32(hash32(`${trackKey}|split`) + Math.imul(index, 2654435761)) / 4294967296;
		let rawSong = null;
		let pieceOwner = [];
		const splitKeyOf = () => {
			const cfg = config();
			return `${cfg.splitWords}|${Math.round(cfg.splitChars)}|${Math.round(cfg.splitChance * 100)}`;
		};
		/**
		* 拆句后把原句的关键词区间搬到每个分段上：按词在原文里的顺序位置，算出分段每个字符对应的
		* 原文 UTF-16 偏移（词表与原文对不上 / 合成空格记 -1），再取该偏移命中的关键词颜色，
		* 合并相邻同色字为相对分段文本的区间。关键词跨拆句边界时，两边各自保留属于自己那部分。
		*/
		const pieceKeywordRanges = (line, bucket) => {
			const rawRanges = Array.isArray(line.keywordRanges) ? line.keywordRanges : [];
			if (rawRanges.length === 0) return [];
			let rawCursor = 0;
			let piece = "";
			const sourceOf = [];
			for (const word of bucket) {
				let at = line.text.indexOf(word.text, rawCursor);
				if (at < 0) at = line.text.indexOf(word.text);
				if (at >= 0) rawCursor = at + word.text.length;
				if (word.spaceBefore) {
					piece += " ";
					sourceOf.push(-1);
				}
				piece += word.text;
				for (let i = 0; i < word.text.length; i += 1) sourceOf.push(at >= 0 ? at + i : -1);
			}
			const trimmed = piece.trim();
			if (trimmed.length === 0) return [];
			const lead = piece.length - piece.replace(/^\s+/, "").length;
			const colored = [];
			for (let i = 0; i < trimmed.length; i += 1) {
				const source = sourceOf[lead + i];
				colored.push(source === void 0 || source < 0 ? void 0 : keywordColorAt(rawRanges, source));
			}
			const ranges = [];
			let index = 0;
			while (index < colored.length) {
				const color = colored[index];
				if (!color) {
					index += 1;
					continue;
				}
				let end = index + 1;
				while (end < colored.length && colored[end] === color) end += 1;
				ranges.push({
					startOffset: index,
					endOffset: end,
					color
				});
				index = end;
			}
			return ranges;
		};
		const splitSong = (input) => {
			const cfg = config();
			pieceOwner = [];
			if (!input) return null;
			if (!cfg.splitWords) {
				pieceOwner = input.lines.map((_, index) => index);
				return input;
			}
			const limit = Math.max(4, Math.round(cfg.splitChars));
			const offset = input.lyricOffsetMs;
			const lines = [];
			input.lines.forEach((rawLine, lineIndex) => {
				const line = rawLine;
				const chars = Array.from(line.text).filter((char) => !/\s/.test(char)).length;
				const drawn = splitDraw(input.trackKey ?? "", lineIndex) < clamp01(cfg.splitChance);
				if (line.words.length < 2 || chars <= limit || !drawn) {
					lines.push(line);
					pieceOwner.push(lineIndex);
					return;
				}
				let bucket = [];
				let count = 0;
				let firstPiece = true;
				const flush = () => {
					if (bucket.length === 0) return;
					const head = bucket[0];
					const tail = bucket[bucket.length - 1];
					const text = bucket.map((word) => (word.spaceBefore ? " " : "") + word.text).join("").trim();
					const ranges = pieceKeywordRanges(line, bucket);
					lines.push({
						timeMs: Math.max(0, head.startMs - offset),
						durationMs: Math.max(600, tail.endMs - head.startMs),
						text,
						translation: firstPiece ? line.translation : "",
						words: bucket,
						...ranges.length > 0 ? { keywordRanges: ranges } : {}
					});
					pieceOwner.push(lineIndex);
					firstPiece = false;
					bucket = [];
					count = 0;
				};
				for (const word of line.words) {
					const size = Math.max(1, Array.from(word.text).length);
					if (count > 0 && count + size > limit) flush();
					bucket.push(word);
					count += size;
				}
				flush();
			});
			return {
				...input,
				lines
			};
		};
		const buildSides = (input) => {
			const key = input?.trackKey ?? "";
			const mode = config().sideMode;
			const result = [];
			let previous = null;
			let altSlot = 0;
			for (let i = 0; i < (input?.lines.length ?? 0); i += 1) {
				const owner = pieceOwner[i] ?? i;
				const previousOwner = i > 0 ? pieceOwner[i - 1] ?? i - 1 : -1;
				const sameAsPrevious = previous !== null && owner === previousOwner;
				let side;
				if (mode === "left") side = "left";
				else if (mode === "right") side = "right";
				else if (sameAsPrevious) side = previous;
				else if (mode === "alternate") side = altSlot % 2 === 0 ? "left" : "right";
				else side = siteOf(key, i, previous);
				result.push(side);
				previous = side;
				if (!sameAsPrevious) altSlot += 1;
			}
			sidesMode = mode;
			return result;
		};
		const syncEntries = (index) => {
			const cfg = config();
			const visible = Math.max(1, Math.round(cfg.visibleCount));
			const mine = [];
			if (index >= 0) {
				for (let i = index; i >= 0 && mine.length < visible; i -= 1) mine.push(i);
				mine.reverse();
			}
			const wanted = new Set(mine);
			const kept = /* @__PURE__ */ new Map();
			const next = [];
			for (const entry of entries) if (wanted.has(entry.index)) kept.set(entry.index, entry);
			else if (entry.phase > .01) {
				entry.retiring = true;
				next.push(entry);
			}
			const newest = mine[mine.length - 1];
			for (const i of mine) {
				const site = sides[i] ?? "left";
				const existing = kept.get(i);
				if (existing) {
					existing.retiring = false;
					existing.site = site;
					existing.layout = layoutOf(i);
					next.push(existing);
					continue;
				}
				const isNewest = i === newest;
				const layout = layoutOf(i);
				next.push({
					index: i,
					site,
					layout,
					top: baseY - layout.height,
					targetTop: baseY - layout.height,
					phase: isNewest ? 0 : 1,
					retiring: false,
					fade: 1
				});
			}
			next.sort((a, b) => a.index - b.index);
			entries = next;
			for (const entry of entries) {
				if (entry.retiring) continue;
				const top = canvasTopOf(entry.index);
				entry.targetTop = top;
				entry.top = top;
			}
		};
		/** 队列 / 当前曲目变了才重建这几行，别每帧都造对象。 */
		const syncRailQueue = () => {
			const st = playerState();
			const queue = st.queue;
			const current = Math.max(0, Math.min(st.index, queue.length - 1));
			const key = `${queue.length}|${current}|${st.track?.id ?? ""}`;
			if (key === railQueueKey) return;
			railQueueKey = key;
			const previousBase = railQueue[0]?.queueIndex ?? -1;
			railQueue = [];
			for (let i = Math.max(0, current - RAIL_HISTORY); i < queue.length; i += 1) {
				const track = queue[i];
				if (!track) continue;
				railQueue.push({
					queueIndex: i,
					track
				});
			}
			const nextBase = railQueue[0]?.queueIndex ?? -1;
			if (previousBase >= 0 && nextBase >= 0 && previousBase !== nextBase) {
				const jump = nextBase - previousBase;
				railShiftRows = Math.abs(jump) > 14 ? 0 : -jump;
			}
		};
		/** Canvas 的 fillText maxWidth 是把字横向压扁，这里要的是省略号截断。 */
		const fitText = (text, limit) => {
			if (!ctx || limit <= 0) return "";
			if (ctx.measureText(text).width <= limit) return text;
			const chars = Array.from(text);
			let out = "";
			for (const ch of chars) {
				if (ctx.measureText(`${out}${ch}…`).width > limit) break;
				out += ch;
			}
			return out ? `${out}…` : "";
		};
		/** 对齐到设备像素：dpr 下 1 CSS px 也可能是半格，圆形裁切 + 缩放图会因此抖动。 */
		const pxSnap = (value) => Math.round(value * dpr) / dpr;
		const paintRail = (alpha, dt) => {
			if (!ctx) return;
			railRows = [];
			if (railW <= 0) {
				railAlpha = 0;
				railYReady = false;
				return;
			}
			syncRailQueue();
			const wantShow = railW > 0 && railQueue.length > 0;
			railAlpha = lerp(railAlpha, wantShow ? 1 : 0, 1 - Math.exp(-dt * 11));
			if (railAlpha <= .004) return;
			const accent = theme?.accentColor || fallback.accentColor;
			const divider = Math.max(36, bodySize * 2.8);
			const rowH = Math.round(railUnit * 3.5);
			const padXr = Math.round(railUnit * 1.1);
			const avatarR = Math.max(railUnit * .52, Math.min(railUnit * .98, railW * .105));
			const top = divider + railUnit * .45;
			const viewH = Math.max(rowH, viewHeight - top - composerH - railUnit * .4);
			const contentH = railQueue.length * rowH;
			const maxScroll = Math.max(0, contentH - viewH);
			if (railScrollTarget > maxScroll) railScrollTarget = maxScroll;
			if (railScrollTarget < 0) railScrollTarget = 0;
			railScroll = lerp(railScroll, railScrollTarget, 1 - Math.exp(-dt * 13));
			if (Math.abs(railScrollTarget - railScroll) < .2) railScroll = railScrollTarget;
			const shiftPx = railShiftRows * rowH;
			railShiftRows *= Math.exp(-dt * 10);
			if (Math.abs(railShiftRows) < .0015) railShiftRows = 0;
			const scrollY = railScroll + shiftPx;
			const playingIndex = playerState().index;
			const playingRow = railQueue.findIndex((row) => row.queueIndex === playingIndex);
			ctx.save();
			ctx.globalAlpha = railAlpha * Math.max(.15, alpha);
			const board = ctx.createLinearGradient(0, 0, railW, 0);
			board.addColorStop(0, "rgb(43 37 48 / 0.045)");
			board.addColorStop(1, "rgb(43 37 48 / 0.012)");
			ctx.fillStyle = board;
			ctx.fillRect(0, 0, railW, viewHeight);
			ctx.fillStyle = "rgb(43 37 48 / 0.08)";
			ctx.fillRect(railW - 1, 0, 1, viewHeight);
			ctx.font = fontOf(Math.round(railUnit * .72), 700);
			ctx.fillStyle = withAlpha(palette.leftMuted, .95);
			ctx.fillText(T("待播"), padXr, divider * .52);
			ctx.save();
			ctx.beginPath();
			ctx.rect(0, top - railUnit * .2, railW, viewH + railUnit * .4);
			ctx.clip();
			const activeY = top + (playingRow >= 0 ? playingRow * rowH - scrollY : 0);
			if (!railYReady) {
				railY = activeY;
				railYReady = true;
			} else railY = lerp(railY, activeY, 1 - Math.exp(-dt * 15));
			if (playingRow >= 0) {
				ctx.fillStyle = "rgb(43 37 48 / 0.055)";
				roundRect(padXr * .4, railY + 2, railW - padXr * .8, rowH - 4, railUnit * .9, "left");
				ctx.fill();
				ctx.fillStyle = withAlpha(accent, .85);
				roundRect(padXr * .4, railY + rowH * .24, Math.max(2, railUnit * .12), rowH * .52, railUnit * .12, "left");
				ctx.fill();
			}
			for (let index = 0; index < railQueue.length; index += 1) {
				const row = railQueue[index];
				const track = row.track;
				const rowY = pxSnap(top + index * rowH - scrollY);
				if (rowY + rowH < top - railUnit * .2 || rowY > top + viewH) continue;
				railRows.push({
					queueIndex: row.queueIndex,
					y: rowY,
					h: rowH
				});
				const hot = row.queueIndex === playingIndex;
				const cy = pxSnap(rowY + rowH * .5);
				const cx = pxSnap(padXr + avatarR);
				const radius = hot ? avatarR * 1.04 : avatarR;
				const cover = avatarImageOf(coverSrcOf(track));
				if (cover) {
					ctx.save();
					ctx.beginPath();
					ctx.arc(cx, cy, radius, 0, Math.PI * 2);
					ctx.clip();
					const span = radius * 2;
					const naturalW = Math.max(1, cover.naturalWidth);
					const naturalH = Math.max(1, cover.naturalHeight);
					const fit = Math.max(span / naturalW, span / naturalH);
					const dw = pxSnap(naturalW * fit);
					const dh = pxSnap(naturalH * fit);
					ctx.drawImage(cover, pxSnap(cx - dw / 2), pxSnap(cy - dh / 2), dw, dh);
					ctx.restore();
				} else {
					const hue = hash32(`${track.artist}|${track.title}`) % 360;
					const glow = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
					glow.addColorStop(0, `hsl(${hue} 60% 64%)`);
					glow.addColorStop(1, `hsl(${(hue + 44) % 360} 52% 44%)`);
					ctx.fillStyle = glow;
					ctx.beginPath();
					ctx.arc(cx, cy, radius, 0, Math.PI * 2);
					ctx.fill();
					ctx.fillStyle = "rgb(255 252 248 / 0.94)";
					ctx.font = fontOf(Math.round(radius * .92), 700);
					ctx.textAlign = "center";
					ctx.fillText(Array.from(track.artist || track.title || "·")[0] ?? "·", cx, cy + .5);
					ctx.textAlign = "left";
				}
				if (hot) {
					ctx.beginPath();
					ctx.arc(cx, cy, radius, 0, Math.PI * 2);
					ctx.strokeStyle = withAlpha(accent, .75);
					ctx.lineWidth = Math.max(1, railUnit * .08);
					ctx.stroke();
				}
				const textX = cx + avatarR + railUnit * .62;
				const textRight = railW - padXr * .75;
				const showMeta = textRight - textX >= railUnit * 8.4;
				const timeW = showMeta ? railUnit * 3.2 : 0;
				const room = Math.max(railUnit * 1.6, textRight - textX - timeW);
				const artistName = track.artist?.trim() || track.title?.trim() || T("未知歌手");
				ctx.font = fontOf(Math.round(railUnit * .98), hot ? 700 : 600);
				ctx.fillStyle = hot ? palette.leftText : withAlpha(palette.leftText, .74);
				ctx.fillText(fitText(artistName, room), textX, cy - railUnit * .5);
				if (room >= railUnit * 2.4) {
					ctx.font = fontOf(Math.round(railUnit * .8), 500);
					ctx.fillStyle = withAlpha(palette.leftMuted, hot ? .92 : .66);
					ctx.fillText(fitText(track.title ?? "", room), textX, cy + railUnit * .66);
				}
				if (showMeta) {
					ctx.textAlign = "right";
					ctx.font = fontOf(Math.max(10, Math.round(railUnit * .64)), 500);
					ctx.fillStyle = withAlpha(palette.leftMuted, .66);
					if (typeof track.durationMs === "number" && track.durationMs > 0) ctx.fillText(clockText(track.durationMs), textRight, cy - railUnit * .54);
					if (hot) {
						ctx.fillStyle = withAlpha(accent, .8);
						ctx.fillText(T("播放中"), textRight, cy + railUnit * .64);
					}
					ctx.textAlign = "left";
				}
			}
			ctx.restore();
			ctx.restore();
		};
		/** 点左侧会话手动切过去；自动切换发生时再交回时间轴。 */
		input.addEventListener("input", () => {
			inputValue = input.value.replace(/\s+/g, " ");
			if (input.value !== inputValue) input.value = inputValue;
		});
		input.addEventListener("focus", () => {
			inputFocused = true;
		});
		input.addEventListener("blur", () => {
			inputFocused = false;
		});
		input.addEventListener("keydown", (event) => {
			event.stopPropagation();
			if (event.key === "Enter" && !event.shiftKey) {
				event.preventDefault();
				sendLocal();
				return;
			}
			if (event.key === "Escape") {
				event.preventDefault();
				input.blur();
			}
		});
		/** 发送钮的命中区：圆心在输入条右端，半径比画出来的稍大，好点。 */
		const sendHit = (x, y) => {
			if (composerH <= 0) return false;
			const cx = contentRight - composerH * .52;
			const cy = composerTop + composerH / 2;
			return Math.hypot(x - cx, y - cy) <= composerH * .42;
		};
		const onPointerMove = (event) => {
			if (!active || disposed) return;
			const rect = canvas.getBoundingClientRect();
			const hover = sendHit(event.clientX - rect.left, event.clientY - rect.top);
			if (hover !== sendHoverOn) {
				sendHoverOn = hover;
				canvas.style.cursor = hover ? "pointer" : "";
			}
		};
		const onPointerLeave = () => {
			sendHoverOn = false;
			canvas.style.cursor = "";
		};
		const onRailPointerDown = (event) => {
			if (!active || disposed) return;
			const rect = canvas.getBoundingClientRect();
			const x = event.clientX - rect.left;
			const y = event.clientY - rect.top;
			if (railW > 0 && railQueue.length > 0 && x <= railW) {
				if (y < Math.max(36, bodySize * 2.8) * .72) {
					if (options.onHideContacts) options.onHideContacts();
					else if (!options.settings) saveHuayuSettings({
						...config(),
						showContacts: false
					});
					return;
				}
				for (const row of railRows) if (y >= row.y && y < row.y + row.h) {
					if (row.queueIndex !== playerState().index) playAt(row.queueIndex);
					break;
				}
				return;
			}
			if (composerH > 0 && y >= composerTop && y <= composerTop + composerH) {
				if (sendHit(x, y)) {
					sendPress = 1;
					sendLocal();
					return;
				}
				if (x >= sideMargin && x <= contentRight) {
					input.focus({ preventScroll: true });
					return;
				}
			}
			if (inputFocused) input.blur();
		};
		canvas.addEventListener("pointerdown", onRailPointerDown);
		canvas.addEventListener("pointermove", onPointerMove);
		canvas.addEventListener("pointerleave", onPointerLeave);
		const onRailWheel = (event) => {
			if (!active || disposed || railW <= 0 || railQueue.length === 0) return;
			const rect = canvas.getBoundingClientRect();
			if (event.clientX - rect.left > railW) return;
			const rowH = Math.round(railUnit * 3.5);
			const topY = Math.max(36, bodySize * 2.8) + railUnit * .45;
			const viewH = Math.max(rowH, viewHeight - topY - composerH - railUnit * .4);
			const maxScroll = Math.max(0, railQueue.length * rowH - viewH);
			if (maxScroll <= 0) return;
			event.preventDefault();
			railScrollTarget = Math.min(maxScroll, Math.max(0, railScrollTarget + event.deltaY));
		};
		canvas.addEventListener("wheel", onRailWheel, { passive: false });
		/** 一条聊天界面的输入框：左边＋、中间草稿、右边发送。草稿就是「正在唱的这一句」，
		唱完自动清空回到占位符 —— 像是下一条消息刚打完还没发出去。 */
		/** 手动发出的消息：按当前排版量出气泡（行列与高度跟歌词气泡同一套）。 */
		const localLayoutOf = (text) => {
			const b = bodySize;
			const empty = {
				rows: [],
				translationRows: [],
				width: padX * 2 + b,
				height: padY * 2 + b * 1.4,
				bodySize: b,
				bodyLineHeight: Math.round(b * 1.28),
				transSize: Math.round(b * .82),
				transLineHeight: Math.round(b * 1.05),
				padX,
				padY,
				metaH: 0,
				quoteText: "",
				quoteH: 0
			};
			if (!ctx) return empty;
			ctx.save();
			ctx.font = fontOf(bodySize);
			const glyphs = [];
			for (const ch of Array.from(text)) glyphs.push({
				text: ch,
				width: ctx.measureText(ch).width,
				startMs: 0,
				endMs: 0
			});
			const rows = wrapGlyphs(glyphs, maxTextWidth);
			ctx.restore();
			let widest = 0;
			for (const row of rows) widest = Math.max(widest, row.width);
			const metaH = metaHeightOf("right");
			const lineHeight = empty.bodyLineHeight;
			return {
				rows,
				translationRows: [],
				width: Math.max(widest + padX * 2, bodySize * 2.4),
				height: padY * 2 + rows.length * lineHeight + metaH,
				bodySize,
				bodyLineHeight: lineHeight,
				transSize: empty.transSize,
				transLineHeight: empty.transLineHeight,
				padX,
				padY,
				metaH,
				quoteText: "",
				quoteH: 0
			};
		};
		/** 发出去：不是浮层，而是往这条聊天流里插一条「我方」消息，输入框清空。 */
		const sendLocal = () => {
			const text = input.value.replace(/\s+/g, " ").trim();
			if (text === "") return;
			const layout = localLayoutOf(text);
			const atIndex = Math.max(0, lineIndex);
			const line = {
				timeMs: lastSongMs,
				durationMs: 0,
				text,
				translation: "",
				words: []
			};
			locals.push({
				seq: ++localSeq,
				atIndex,
				line,
				layout,
				bornAt: lastFrameAt || performance.now(),
				top: 0,
				grow: 0,
				dying: false
			});
			input.value = "";
			inputValue = "";
		};
		/** 每条手动消息落在长卷的哪个 y：同一条歌词后面的按发送顺序往下排。 */
		const syncLocals = (dt) => {
			for (const msg of locals) if (msg.grow < 1) msg.grow = clamp01(msg.grow + dt / Math.max(.08, config().sendGrowMs / 1e3));
			if (locals.length === 0) return;
			locals.sort((left, right) => left.atIndex - right.atIndex || left.seq - right.seq);
			const cursor = /* @__PURE__ */ new Map();
			for (const msg of locals) {
				let top = cursor.get(msg.atIndex);
				if (top === void 0) top = canvasTopOf(msg.atIndex) + layoutOf(msg.atIndex).height + gap;
				msg.top = top;
				cursor.set(msg.atIndex, top + (msg.layout.height + gap) * msg.grow);
			}
		};
		/** 画手动发出的消息：跟着长卷一起滚，出场规则与歌词气泡完全一致。 */
		const paintLocals = (alpha, now, lyricMs, enterMs, screenY) => {
			if (!ctx || locals.length === 0) return;
			const cfg = config();
			for (const msg of locals) {
				const age = now - msg.bornAt;
				const enter = clamp01(age / Math.max(60, enterMs));
				const above = fadeTop - screenY(msg.top);
				const exitFade = above <= 0 ? 1 : 1 - clamp01(above / Math.max(48, msg.layout.height * .85));
				const a = alpha * easeOutCubic(clamp01(enter * 2.8)) * exitFade;
				if (a <= .004) continue;
				paintBubble(shapeForLine(msg.atIndex), msg.line, msg.layout, "right", msg.top, lyricMs, a, motionOf("right", Math.min(enter, exitFade), enterKindOf(msg.atIndex, cfg.enter)), true);
				paintAvatar("right", msg.top, a * .95);
			}
		};
		const paintComposer = (alpha, now, songMs, dt) => {
			if (!ctx || composerH <= 0) return;
			const left = sideMargin;
			const right = contentRight;
			if (right - left < 140) return;
			const h = composerH;
			const y = composerTop;
			const midY = y + h / 2;
			const accent = theme?.accentColor || fallback.accentColor;
			sendHover = lerp(sendHover, sendHoverOn ? 1 : 0, 1 - Math.exp(-dt * 15));
			if (Math.abs(sendHover - (sendHoverOn ? 1 : 0)) < .002) sendHover = sendHoverOn ? 1 : 0;
			sendPress *= Math.exp(-dt * 12);
			if (sendPress < .002) sendPress = 0;
			const manual = inputFocused || inputValue.length > 0;
			let ownChars = null;
			let ownShown = 0;
			if (!manual && song) for (let i = Math.max(0, lineIndex); i < song.lines.length && i < lineIndex + 8; i += 1) {
				if (sides[i] !== "right") continue;
				const target = song.lines[i];
				if (!target) continue;
				const start = lineStartMs(target);
				if (start <= songMs) continue;
				const chars = Array.from(target.text);
				if (chars.length === 0) continue;
				const windowMs = Math.min(2800, Math.max(900, chars.length * 95));
				const from = start - windowMs;
				if (songMs >= from - 120) {
					ownChars = chars;
					ownShown = config().draftTyping ? Math.floor(clamp01((songMs - from) / windowMs) * chars.length) : chars.length;
				}
				break;
			}
			if (manual) {
				draftChars = Array.from(inputValue);
				draftShown = draftChars.length;
			} else if (ownChars) {
				draftChars = ownChars;
				draftShown = ownShown;
			}
			draftAlpha = lerp(draftAlpha, manual || ownChars !== null ? 1 : 0, 1 - Math.exp(-dt * (manual ? 20 : 16)));
			const draftText = draftChars.slice(0, draftShown).join("");
			ctx.save();
			ctx.globalAlpha = alpha;
			ctx.fillStyle = "rgb(43 37 48 / 0.055)";
			ctx.fillRect(left, y - Math.max(8, gap * .7), right - left, 1);
			roundRect(left, y, right - left, h, Math.round(h / 2), "left");
			ctx.fillStyle = "rgb(255 255 255 / 0.97)";
			ctx.shadowColor = "rgb(58 44 24 / .10)";
			ctx.shadowOffsetY = 2;
			ctx.shadowBlur = 9;
			ctx.fill();
			ctx.shadowBlur = 0;
			ctx.shadowOffsetY = 0;
			ctx.strokeStyle = "rgb(43 37 48 / 0.09)";
			ctx.lineWidth = 1;
			ctx.stroke();
			const plusX = left + h * .54;
			ctx.beginPath();
			ctx.arc(plusX, midY, h * .29, 0, Math.PI * 2);
			ctx.fillStyle = "rgb(43 37 48 / 0.045)";
			ctx.fill();
			ctx.strokeStyle = withAlpha("#2b2530", .55);
			ctx.lineWidth = Math.max(1, h * .036);
			const arm = h * .1;
			ctx.beginPath();
			ctx.moveTo(plusX - arm, midY);
			ctx.lineTo(plusX + arm, midY);
			ctx.moveTo(plusX, midY - arm);
			ctx.lineTo(plusX, midY + arm);
			ctx.stroke();
			const textX = plusX + h * .52;
			const textRight = right - h * 1.35;
			const textMax = Math.max(40, textRight - textX);
			const boxX = Math.round(textX);
			const boxY = Math.round(y + h * .16);
			const boxW = Math.round(textMax);
			const boxH = Math.round(h * .68);
			if (overlayBox.x !== boxX || overlayBox.y !== boxY || overlayBox.w !== boxW || overlayBox.h !== boxH) {
				overlayBox = {
					x: boxX,
					y: boxY,
					w: boxW,
					h: boxH
				};
				input.style.left = `${boxX}px`;
				input.style.top = `${boxY}px`;
				input.style.width = `${boxW}px`;
				input.style.height = `${boxH}px`;
			}
			ctx.textAlign = "left";
			ctx.font = fontOf(Math.round(bodySize * .92), 500);
			const placeholderIn = draftChars.length === 0 ? alpha : alpha * clamp01(1 - draftAlpha * 1.15);
			if (placeholderIn > .01) {
				ctx.globalAlpha = placeholderIn;
				ctx.fillStyle = withAlpha("rgb(43 37 48 / .72)", .72);
				ctx.fillText(T("发消息…"), textX, midY, textMax);
				ctx.globalAlpha = alpha;
			}
			let caretX = textX;
			if (draftAlpha > .01 && draftChars.length > 0) {
				ctx.fillStyle = withAlpha("#2b2530", .82);
				ctx.globalAlpha = alpha * draftAlpha;
				const used = ctx.measureText(draftText).width;
				const shift = Math.max(0, used - textMax);
				ctx.save();
				ctx.beginPath();
				ctx.rect(textX, y + h * .16, textMax, h * .68);
				ctx.clip();
				const selFrom = Math.max(0, input.selectionStart ?? 0);
				const selTo = Math.max(selFrom, input.selectionEnd ?? 0);
				if (inputFocused && selTo > selFrom) {
					const chars = Array.from(inputValue);
					const before = ctx.measureText(chars.slice(0, selFrom).join("")).width;
					const span = ctx.measureText(chars.slice(selFrom, selTo).join("")).width;
					const fs = Math.round(bodySize * .92);
					ctx.save();
					ctx.globalAlpha = alpha * draftAlpha;
					ctx.fillStyle = withAlpha(accent, .22);
					ctx.fillRect(textX - shift + before, midY - fs * .78, Math.max(1.5, span), fs * .98);
					ctx.restore();
					ctx.globalAlpha = alpha * draftAlpha;
					ctx.fillStyle = withAlpha("#2b2530", .82);
				}
				ctx.fillText(draftText, textX - shift, midY);
				ctx.restore();
				ctx.globalAlpha = alpha;
				caretX = textX + Math.min(used, textMax) + (used > textMax ? 0 : Math.round(bodySize * .1));
			}
			if (Math.floor(now / 530) % 2 === 0) {
				ctx.globalAlpha = alpha;
				ctx.fillStyle = withAlpha(accent, .86);
				ctx.fillRect(caretX, midY - bodySize * .6, Math.max(1.5, bodySize * .1), bodySize * 1.2);
			}
			const sendX = right - h * .52;
			const sendScale = 1 + sendHover * .1 - sendPress * .07;
			const sendR = h * .32 * sendScale;
			if (sendHover > .01) {
				ctx.beginPath();
				ctx.arc(sendX, midY, sendR * (1.42 + sendHover * .12), 0, Math.PI * 2);
				ctx.fillStyle = withAlpha(accent, .11 * sendHover);
				ctx.fill();
			}
			ctx.beginPath();
			ctx.arc(sendX, midY, sendR, 0, Math.PI * 2);
			ctx.fillStyle = sendHover > .01 ? blendColor(accent, "#ffffff", sendHover * .14) : accent;
			ctx.fill();
			const arrow = sendR * .52;
			ctx.strokeStyle = "rgb(255 253 248 / 0.96)";
			ctx.lineWidth = Math.max(1.6, sendR * .17);
			ctx.lineCap = "round";
			ctx.lineJoin = "round";
			ctx.beginPath();
			ctx.moveTo(sendX, midY + arrow);
			ctx.lineTo(sendX, midY - arrow);
			ctx.moveTo(sendX - arrow * .74, midY - arrow * .2);
			ctx.lineTo(sendX, midY - arrow);
			ctx.lineTo(sendX + arrow * .74, midY - arrow * .2);
			ctx.stroke();
			ctx.restore();
			ctx.textAlign = "left";
		};
		function drawWindow(c, index, time) {
			const divider = Math.max(36, bodySize * 2.8);
			const centerY = divider / 2;
			const accent = theme?.accentColor || fallback.accentColor;
			c.fillStyle = accent;
			c.beginPath();
			c.arc(sideMargin, centerY, bodySize * .2, 0, Math.PI * 2);
			c.fill();
			c.fillStyle = palette.leftText;
			c.font = fontOf(Math.max(11, bodySize * .78));
			c.fillText(song?.title || T("话语"), sideMargin + bodySize * .65, centerY, viewWidth * .48);
			c.textAlign = "right";
			c.fillStyle = withAlpha(palette.leftText, .55);
			c.font = fontOf(Math.max(10, bodySize * .58), 500);
			c.fillText(`${index + 1} / ${song?.lines.length ?? 0} ${T("条")}`, Math.max(80, contentRight), centerY);
			c.textAlign = "left";
			c.fillStyle = accent;
			c.fillRect(0, divider - 2, viewWidth * clamp01(time / Math.max(1, song?.durationMs || 1)), 2);
			c.beginPath();
			c.rect(0, divider, viewWidth, Math.max(0, viewHeight - divider));
			c.clip();
		}
		const renderFrame = (at) => {
			if (!active || disposed) return;
			const now = typeof at === "number" && Number.isFinite(at) ? at : performance.now();
			const dt = lastFrameAt > 0 ? Math.min(.1, Math.max(0, (now - lastFrameAt) / 1e3)) : 1 / 60;
			lastFrameAt = now;
			const raw = externalClock ? externalClock() : anchorMs + (playing ? now - anchorAt : 0);
			const songMs = Number.isFinite(raw) ? Math.max(0, raw) : 0;
			lastSongMs = songMs;
			try {
				if (ctx) {
					ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
					ctx.clearRect(0, 0, fullWidth, fullHeight);
					ctx.shadowBlur = 0;
					ctx.shadowOffsetY = 0;
					ctx.globalAlpha = 1;
					ctx.textBaseline = "middle";
					ctx.textAlign = "left";
					ctx.font = fontOf(bodySize);
					paintBackdrop();
					if (options.showText?.() === false) {
						markPainted();
						return;
					}
					const cfg = config();
					maybeLoadCoverAccent(song, songKey);
					if (cfg.randomShapes && (cfg !== sequenceSettings || songKey !== sequenceSong)) {
						sequenceSettings = cfg;
						sequenceSong = songKey;
						let seed = hash32(song?.trackKey ?? "");
						shapeSequence = buildShapeSequence(cfg, song?.lines.length ?? 0, () => {
							seed = Math.imul(seed, 1664525) + 1013904223 >>> 0;
							return seed / 4294967296;
						});
					}
					skinId = cfg.bubbleStyle === "auto" ? SKIN_ORDER[hash32(`${songKey}|skin`) % SKIN_ORDER.length] : cfg.bubbleStyle;
					metrics();
					if (splitKeyOf() !== splitKey) {
						splitKey = splitKeyOf();
						song = splitSong(rawSong);
						sides = buildSides(song);
						layoutCache.clear();
						resetStream();
					}
					if (sidesMode !== cfg.sideMode) sides = buildSides(song);
					const stamp = layoutKeyOf();
					if (stamp !== layoutKey) {
						layoutKey = stamp;
						layoutCache.clear();
						for (const entry of entries) entry.layout = layoutOf(entry.index);
					}
					const lines = song?.lines ?? [];
					const index = activeIndexAt(songMs);
					if (index !== lineIndex) {
						const jump = lineIndex >= 0 && (index < lineIndex || index - lineIndex > 3);
						lineIndex = index;
						if (jump) {
							entries = [];
							layerAlpha = 0;
							camX = 0;
							camVX = 0;
							camSnap = true;
						}
					}
					layerAlpha += (1 - layerAlpha) * (1 - Math.exp(-dt * 9));
					if (layerAlpha < .002) layerAlpha = 0;
					syncEntries(index);
					syncLocals(dt);
					ctx.save();
					ctx.translate(readingLeft, readingTop);
					ctx.scale(readingScale, readingScale);
					ctx.beginPath();
					ctx.rect(0, 0, viewWidth, viewHeight);
					ctx.clip();
					if (cfg.chatWindow) drawWindow(ctx, index, songMs);
					paintRail(layerAlpha, dt);
					if (cfg.showComposer) {
						if (input.style.display === "none") input.style.display = "";
						paintComposer(layerAlpha, now, songMs, dt);
					} else if (input.style.display !== "none") {
						if (inputFocused) input.blur();
						input.style.display = "none";
						overlayBox = {
							x: -1,
							y: -1,
							w: -1,
							h: -1
						};
					}
					const camStrength = reducedMotion.matches ? 0 : clamp01(cfg.cameraStrength);
					const zoomWant = reducedMotion.matches ? 0 : clamp01(cfg.cameraZoom);
					camClock += dt;
					const anchor = camFocus(index);
					const spanX = viewWidth * .085;
					const wantX = Math.max(-spanX, Math.min(spanX, (viewWidth * .5 - anchor.x) * .16)) * camStrength;
					const tail = entries[entries.length - 1];
					let tailBottom = tail ? tail.top + tail.layout.height : Number.NEGATIVE_INFINITY;
					for (const msg of locals) if (msg.top + msg.layout.height > tailBottom) tailBottom = msg.top + msg.layout.height;
					const wantScroll = Number.isFinite(tailBottom) ? baseY - tailBottom : 0;
					const springK = .65 + Math.max(4, cfg.riseSpeed) * .35;
					const springC = 2 * Math.sqrt(springK) * .96;
					const springKv = Math.max(110, springK * 13);
					const springCv = 2 * Math.sqrt(springKv) * 1.02;
					const camStep = Math.min(1 / 30, Math.max(0, dt));
					camVX += (springK * (wantX - camX) - springC * camVX) * camStep;
					camX += camVX * camStep;
					const camEase = Math.max(.15, cfg.cameraZoomSpeed);
					const camEase2 = camEase * camEase;
					const focusK = Math.max(1.9, springK * .62) * camEase2;
					const focusC = 2 * Math.sqrt(focusK) * .95;
					camFxV += (focusK * (anchor.x - camFx) - focusC * camFxV) * camStep;
					camFyV += (focusK * (anchor.y - camFy) - focusC * camFyV) * camStep;
					camFx += camFxV * camStep;
					camFy += camFyV * camStep;
					const zoomK = Math.max(1.7, springK * .5) * camEase2;
					const zoomC = 2 * Math.sqrt(zoomK) * .92;
					camZoomV += (zoomK * (zoomWant - camZoom) - zoomC * camZoomV) * camStep;
					camZoom += camZoomV * camStep;
					if (camSnap) {
						camSnap = false;
						camX = wantX;
						camVX = 0;
						camScroll = wantScroll;
						camScrollV = 0;
						camFx = anchor.x;
						camFy = anchor.y;
						camFxV = 0;
						camFyV = 0;
						camZoom = zoomWant;
						camZoomV = 0;
					} else {
						camScrollV += (springKv * (wantScroll - camScroll) - springCv * camScrollV) * camStep;
						camScroll += camScrollV * camStep;
					}
					const breezeX = Math.sin(camClock * .11 + 1.6) * viewWidth * .0055 * camStrength;
					const breezeY = Math.cos(camClock * .083 + .7) * viewHeight * .0065 * camStrength;
					const camRoll = Math.sin(camClock * .062 + 2.2) * .0052 * camStrength;
					const zoomW = clamp01(camZoom);
					const camScale = 1 + zoomW * 1.15;
					const camOffX = camX + breezeX;
					const camOffY = (camScroll + breezeY) * (1 - zoomW);
					const aimX = camFx + (viewWidth * .5 - camFx) * zoomW;
					const aimY = camFy + (viewHeight * .44 - camFy) * zoomW + breezeY * zoomW;
					ctx.save();
					if (Math.abs(aimX + camOffX - camFx) > .01 || Math.abs(aimY + camOffY - camFy) > .01 || Math.abs(camScale - 1) > 1e-4 || Math.abs(camRoll) > 1e-4) {
						ctx.translate(aimX + camOffX, aimY + camOffY);
						ctx.rotate(camRoll);
						ctx.scale(camScale, camScale);
						ctx.translate(-camFx, -camFy);
					}
					/** 内容纵坐标 → 屏幕纵坐标：推近之后渐隐线、入场判据都得按屏幕算。 */
					const screenY = (y) => (y - camFy) * camScale + aimY + camOffY;
					const lyricMs = songMs;
					const enterMs = Math.max(60, cfg.enterMs);
					for (const entry of entries) {
						const rate = entry.retiring ? cfg.exit === "snappy" ? -1.8 : -1 : 1;
						const avatarInView = screenY(avatarCenterY(entry.top)) <= viewHeight - bodySize;
						if (entry.retiring || entry.phase > 0 || avatarInView) entry.phase = clamp01(entry.phase + dt * 1e3 * rate / enterMs);
						const progress = entry.phase;
						const enterAlpha = easeOutCubic(clamp01(progress * 2.8));
						const above = fadeTop - screenY(entry.top);
						const exitFade = above <= 0 ? 1 : 1 - clamp01(above / Math.max(48, entry.layout.height * .85));
						const alpha = layerAlpha * enterAlpha * exitFade;
						entry.fade = alpha;
						if (alpha <= .004) continue;
						const line = lines[entry.index];
						if (!line) continue;
						const sent = lyricMs >= lineEndMs(line);
						const motion = motionOf(entry.site, Math.min(progress, exitFade), enterKindOf(entry.index, cfg.enter));
						const revoke = revokedProgress(entry.index, lyricMs);
						if (revoke >= 0) {
							const left = 1 - revoke;
							if (left > .004) {
								const shrink = .9 + .1 * left;
								paintBubble(shapeForLine(entry.index), line, entry.layout, entry.site, entry.top, lyricMs, alpha * left, {
									dx: motion.dx * left,
									dy: motion.dy * left,
									sx: motion.sx * shrink,
									sy: motion.sy * shrink,
									rot: motion.rot * left
								}, sent);
								paintAvatar(entry.site, entry.top, alpha * left * .95);
							}
							paintRevokeChip(entry.site, entry.top, entry.layout, alpha, revoke);
							continue;
						}
						paintBubble(shapeForLine(entry.index), line, entry.layout, entry.site, entry.top, lyricMs, alpha, motion, sent);
						paintAvatar(entry.site, entry.top, alpha * .95);
						if (alpha > .9) markPainted();
					}
					paintLocals(layerAlpha, now, lyricMs, enterMs, screenY);
					ctx.restore();
					const nextLine = lines[index + 1];
					const currentLine = lines[index];
					const currentDone = currentLine ? lyricMs >= lineEndMs(currentLine) : true;
					const nextGap = nextLine ? lineStartMs(nextLine) - lyricMs : Number.POSITIVE_INFINITY;
					const showTyping = cfg.showTyping && currentDone && nextGap > 420 && nextGap < 9e3;
					if (nextLine && showTyping) typingSite = sides[index + 1] ?? "left";
					typingAlpha = lerp(typingAlpha, showTyping ? 1 : 0, 1 - Math.exp(-dt * (showTyping ? 11 : 8)));
					if (typingAlpha > .004) paintTyping(typingSite, typingAlpha * layerAlpha, songMs);
					ctx.restore();
				}
			} catch (error) {
				console.error("[huayu] frame failed", error);
				root.classList.add("is-failed");
			}
			if (!manual) raf = window.requestAnimationFrame(renderFrame);
		};
		/** 取当前封面的主色当「随曲」配色；换歌后旧请求回来不认账。 */
		function loadCoverAccent(input, key) {
			coverAccentKey = key;
			const token = ++coverAccentToken;
			const url = input?.coverUrl ?? null;
			if (!url) {
				if (coverAccent) {
					coverAccent = null;
					palette = buildPalette(theme);
				}
				return;
			}
			coverColorsOfUrl(url).then((colors) => {
				if (coverAccentKey !== key || token !== coverAccentToken) return;
				const next = colors?.dominant ?? null;
				if (next === coverAccent) return;
				coverAccent = next;
				palette = buildPalette(theme);
			});
		}
		/** Folia：懒加载封面主色。预设气泡质感不需要它；切到 auto 时下一帧会补取，同一封面只取一次。 */
		function maybeLoadCoverAccent(input, key) {
			if (config().bubbleStyle !== "auto") return;
			const requestKey = `${key}|${input?.coverUrl ?? ""}`;
			if (coverAccentRequested === requestKey) return;
			coverAccentRequested = requestKey;
			loadCoverAccent(input, key);
		}
		return {
			root,
			setMode(next) {},
			setSong(input) {
				const nextKey = songSignature(input);
				const previousCover = rawSong?.coverUrl ?? "";
				rawSong = input;
				splitKey = splitKeyOf();
				song = splitSong(input);
				if (nextKey === songKey) {
					sides = buildSides(song);
					layoutCache.clear();
					spanKey = "";
					if ((input?.coverUrl ?? "") !== previousCover) maybeLoadCoverAccent(input, nextKey);
					return;
				}
				songKey = nextKey;
				sides = buildSides(song);
				layoutCache.clear();
				maybeLoadCoverAccent(input, nextKey);
				resetStream();
				root.classList.toggle("is-content", (song?.lines.length ?? 0) > 0);
				if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
			},
			setTheme(next) {
				theme = next;
				palette = buildPalette(theme);
				fontFamily = (() => {
					const stack = next?.fontFamilyStack?.filter((name) => Boolean(name)) ?? [];
					if (stack.length > 0) return stack.map((name) => /[",]/.test(name) ? name : `"${name}"`).join(", ");
					return next?.fontFamily || lyricFontStack(DEFAULT_FONT_STACK, "", "huayu");
				})();
				layoutCache.clear();
				for (const entry of entries) entry.layout = layoutOf(entry.index);
			},
			render(now) {
				if (disposed || !active) return;
				renderFrame(now);
			},
			resize,
			activate() {
				if (disposed) return;
				if (teardownTimer) {
					window.clearTimeout(teardownTimer);
					teardownTimer = 0;
				}
				if (active) return;
				active = true;
				root.classList.add("is-on");
				root.classList.remove("is-failed");
				resize();
				syncPlayer();
				resetStream();
				lastFrameAt = 0;
				if (!manual && !raf) raf = window.requestAnimationFrame(renderFrame);
			},
			deactivate() {
				if (!active) return;
				active = false;
				input.blur();
				root.classList.remove("is-on");
				if (raf) {
					window.cancelAnimationFrame(raf);
					raf = 0;
				}
				if (teardownTimer) window.clearTimeout(teardownTimer);
				teardownTimer = window.setTimeout(() => {
					teardownTimer = 0;
					if (active || disposed) return;
					if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
					painted = false;
					root.classList.remove("is-ready", "is-painted", "is-content");
					resetStream();
				}, TEARDOWN_MS);
			},
			dispose() {
				disposed = true;
				active = false;
				sizeObserver.disconnect();
				canvas.removeEventListener("pointerdown", onRailPointerDown);
				canvas.removeEventListener("pointermove", onPointerMove);
				canvas.removeEventListener("pointerleave", onPointerLeave);
				canvas.removeEventListener("wheel", onRailWheel);
				unsubscribe();
				bgCache = null;
				bgCacheKey = "";
				if (teardownTimer) window.clearTimeout(teardownTimer);
				teardownTimer = 0;
				if (raf) window.cancelAnimationFrame(raf);
				raf = 0;
				layoutCache.clear();
				sides = [];
				root.remove();
			}
		};
	}

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/huayu/i18n.mjs
/**
	* 话语（Huayu）界面文案：zh-CN / zh-TW / en / in / vi 五种语言。
	*
	* 键是中文原文；缺译时回退英文，再回退原文。所有设置 label / description / 枚举选项、
	* 自定义面板文案与舞台上画的中文（待播、正在输入、撤回提示等）都收在同一张表里，
	* 其余模块只通过 translate() / labelOf() 取文字。
	*/
	const LOCALES = Object.freeze([
		"zh-CN",
		"zh-TW",
		"en",
		"in",
		"vi"
	]);
	const STRINGS = {
		"话语": {
			"zh-TW": "話語",
			en: "Huayu",
			in: "Huayu",
			vi: "Huayu"
		},
		"话语设置": {
			"zh-TW": "話語設定",
			en: "Huayu settings",
			in: "Pengaturan Huayu",
			vi: "Cài đặt Huayu"
		},
		"布局": {
			"zh-TW": "佈局",
			en: "Layout",
			in: "Tata letak",
			vi: "Bố cục"
		},
		"界面": {
			"zh-TW": "介面",
			en: "Interface",
			in: "Antarmuka",
			vi: "Giao diện"
		},
		"外观": {
			"zh-TW": "外觀",
			en: "Appearance",
			in: "Tampilan",
			vi: "Ngoại hình"
		},
		"头像": {
			"zh-TW": "頭像",
			en: "Avatars",
			in: "Avatar",
			vi: "Ảnh đại diện"
		},
		"动效": {
			"zh-TW": "動效",
			en: "Motion",
			in: "Animasi",
			vi: "Chuyển động"
		},
		"背景": {
			"zh-TW": "背景",
			en: "Background",
			in: "Latar belakang",
			vi: "Nền"
		},
		"透明背景": {
			"zh-TW": "透明背景",
			en: "Transparent background",
			in: "Latar belakang transparan",
			vi: "Nền trong suốt"
		},
		"Folia 透明背景": {
			"zh-TW": "Folia 透明背景",
			en: "Folia transparent background",
			in: "Latar belakang transparan Folia",
			vi: "Nền trong suốt Folia"
		},
		"透明背景 · 透出 Folia 自己的背景": {
			"zh-TW": "透明背景 · 透出 Folia 自己的背景",
			en: "Transparent background · let Folia’s own background show through",
			in: "Latar belakang transparan · tampilkan latar belakang Folia sendiri",
			vi: "Nền trong suốt · để lộ nền của chính Folia"
		},
		"已开启：Folia 背景直接透出": {
			"zh-TW": "已開啟：Folia 背景直接透出",
			en: "On: Folia’s background shows through directly",
			in: "Aktif: latar belakang Folia terlihat langsung",
			vi: "Bật: nền Folia hiện xuyên trực tiếp"
		},
		"已关闭：按「背景」项显示": {
			"zh-TW": "已關閉：按「背景」項顯示",
			en: "Off: follows the Background setting",
			in: "Mati: mengikuti pengaturan Latar belakang",
			vi: "Tắt: theo mục Nền"
		},
		"Folia 专用开关：打开时强制把背景设为「关闭」，让 Folia 自己的背景透出来。": {
			"zh-TW": "Folia 專用開關：開啟時強制把背景設為「關閉」，讓 Folia 自己的背景透出來。",
			en: "A Folia-only switch: when on, the background is forced to Off so Folia’s own background shows through.",
			in: "Sakelar khusus Folia: saat aktif, latar belakang dipaksa Mati agar latar belakang Folia sendiri terlihat.",
			vi: "Công tắc riêng cho Folia: khi bật, nền bị buộc về Tắt để lộ nền của chính Folia."
		},
		"打开后强制把背景设为「关闭」：不画封面底，舞台不铺任何底色，只保留气泡、头像、文字、会话栏与输入条，露出 Folia 自己的背景。关闭后由「背景」项决定显示封面还是透明。": {
			"zh-TW": "開啟後強制把背景設為「關閉」：不畫封面底，舞台不鋪任何底色，只保留氣泡、頭像、文字、會話欄與輸入條，露出 Folia 自己的背景。關閉後由「背景」項決定顯示封面還是透明。",
			en: "When on, the background is forced to Off: no cover backdrop and no stage fill — only bubbles, avatars, text, the contact rail and the composer remain, so Folia’s own background shows through. Turn it off to let Background choose between cover and transparent.",
			in: "Saat aktif, latar belakang dipaksa Mati: tanpa sampul dan tanpa isian panggung — hanya gelembung, avatar, teks, bilah kontak, dan kotak input yang tersisa, sehingga latar belakang Folia terlihat. Matikan untuk membiarkan Latar belakang memilih sampul atau transparan.",
			vi: "Khi bật, nền bị buộc về Tắt: không có ảnh bìa, không tô nền sân khấu — chỉ còn bong bóng, ảnh đại diện, chữ, thanh liên hệ và ô nhập, để lộ nền của Folia. Tắt để mục Nền tự chọn ảnh bìa hay trong suốt."
		},
		"透明背景打开时，「背景」被强制为关闭；关闭透明背景后，可继续选择「封面」或「关闭」。": {
			"zh-TW": "透明背景開啟時，「背景」被強制為關閉；關閉透明背景後，可繼續選擇「封面」或「關閉」。",
			en: "While transparent background is on, Background is forced to Off. Turn transparent background off to choose Cover or Off again.",
			in: "Saat latar transparan aktif, Latar belakang dipaksa Mati. Matikan latar transparan untuk memilih Sampul atau Mati lagi.",
			vi: "Khi bật nền trong suốt, mục Nền bị buộc Tắt. Tắt nền trong suốt để chọn lại Ảnh bìa hoặc Tắt."
		},
		"开启": {
			"zh-TW": "開啟",
			en: "On",
			in: "Nyala",
			vi: "Bật"
		},
		"关闭": {
			"zh-TW": "關閉",
			en: "Off",
			in: "Mati",
			vi: "Tắt"
		},
		"默认": {
			"zh-TW": "預設",
			en: "Default",
			in: "Bawaan",
			vi: "Mặc định"
		},
		"已恢复为上游默认值": {
			"zh-TW": "已恢復為上游預設值",
			en: "Restored upstream defaults",
			in: "Dikembalikan ke bawaan upstream",
			vi: "Đã khôi phục mặc định gốc"
		},
		"所有设置即时生效，并随配置导入导出。": {
			"zh-TW": "所有設定即時生效，並隨設定匯入匯出。",
			en: "All settings apply instantly and travel with config import/export.",
			in: "Semua pengaturan langsung berlaku dan ikut impor/ekspor konfigurasi.",
			vi: "Mọi cài đặt có hiệu lực ngay và đi kèm xuất/nhập cấu hình."
		},
		"恢复默认": {
			"zh-TW": "恢復預設",
			en: "Restore defaults",
			in: "Pulihkan bawaan",
			vi: "Khôi phục mặc định"
		},
		"Folia 扩展": {
			"zh-TW": "Folia 擴充",
			en: "Folia extension",
			in: "Ekstensi Folia",
			vi: "Tiện ích Folia"
		},
		"字号": {
			"zh-TW": "字號",
			en: "Font scale",
			in: "Skala huruf",
			vi: "Cỡ chữ"
		},
		"整个气泡、头像、行距一起缩放；画面越大越建议调低": {
			"zh-TW": "整個氣泡、頭像、行距一起縮放；畫面越大越建議調低",
			en: "Scales bubbles, avatars and line spacing together; lower it for larger screens.",
			in: "Menskalakan gelembung, avatar, dan jarak baris sekaligus; turunkan untuk layar yang lebih besar.",
			vi: "Thu phóng bong bóng, ảnh đại diện và giãn dòng cùng lúc; màn hình lớn nên giảm xuống."
		},
		"同屏条数": {
			"zh-TW": "同屏條數",
			en: "Messages on screen",
			in: "Pesan di layar",
			vi: "Tin trên màn hình"
		},
		"画面上最多同时留几条消息，更早的已经淡出、不再排版": {
			"zh-TW": "畫面上最多同時留幾條訊息，更早的已經淡出、不再排版",
			en: "How many messages stay on screen at once; older ones have faded out and are no longer laid out.",
			in: "Berapa pesan yang tetap di layar sekaligus; pesan lama sudah memudar dan tidak ditata lagi.",
			vi: "Số tin nhắn tối đa trên màn hình cùng lúc; tin cũ hơn đã mờ đi và không còn được dàn trang."
		},
		"落点高度": {
			"zh-TW": "落點高度",
			en: "Landing height",
			in: "Tinggi pendaratan",
			vi: "Độ cao điểm dừng"
		},
		"最新一条消息底边落在画面的高度比例；1 = 贴底，0.5 = 居中": {
			"zh-TW": "最新一則訊息底邊落在畫面的高度比例；1 = 貼底，0.5 = 居中",
			en: "Where the newest message’s bottom edge sits, as a fraction of the view height; 1 = bottom, 0.5 = middle.",
			in: "Posisi tepi bawah pesan terbaru sebagai proporsi tinggi layar; 1 = dasar, 0,5 = tengah.",
			vi: "Vị trí mép dưới tin nhắn mới nhất theo tỉ lệ chiều cao màn hình; 1 = sát đáy, 0,5 = giữa."
		},
		"气泡宽度": {
			"zh-TW": "氣泡寬度",
			en: "Bubble width",
			in: "Lebar gelembung",
			vi: "Độ rộng bong bóng"
		},
		"气泡最宽能占画面宽度的比例，长句会在这里面折行": {
			"zh-TW": "氣泡最寬能佔畫面寬度的比例，長句會在這裡面折行",
			en: "Maximum bubble width as a fraction of the view width; long lines wrap inside it.",
			in: "Lebar maksimum gelembung sebagai proporsi lebar layar; baris panjang dilipat di dalamnya.",
			vi: "Độ rộng tối đa của bong bóng theo tỉ lệ chiều rộng màn hình; câu dài sẽ xuống dòng trong đó."
		},
		"圆角": {
			"zh-TW": "圓角",
			en: "Corner radius",
			in: "Radius sudut",
			vi: "Bo góc"
		},
		"1 = 圆润气泡；0.2 接近方角，适合更「终端」的观感": {
			"zh-TW": "1 = 圓潤氣泡；0.2 接近方角，適合更「終端」的觀感",
			en: "1 = round bubble; 0.2 is nearly square, for a more terminal-like look.",
			in: "1 = gelembung bulat; 0,2 hampir bersudut, cocok untuk kesan terminal.",
			vi: "1 = bong bóng tròn; 0,2 gần như vuông góc, hợp với cảm giác terminal."
		},
		"分侧方式": {
			"zh-TW": "分側方式",
			en: "Side mode",
			in: "Mode sisi",
			vi: "Kiểu chia bên"
		},
		"随机 = 按「歌 + 行号」定死左右（每次进入都一样）；交替 = 严格一左一右；全左/全右 = 单侧流水": {
			"zh-TW": "隨機 = 按「歌 + 行號」定死左右（每次進入都一樣）；交替 = 嚴格一左一右；全左/全右 = 單側流水",
			en: "Random = sides fixed by song + line index (same every time); Alternate = strictly left/right; Left/Right = one side only.",
			in: "Acak = sisi ditetapkan oleh lagu + nomor baris (selalu sama); Bergantian = kiri/kanan ketat; Kiri/Kanan = satu sisi saja.",
			vi: "Ngẫu nhiên = bên cố định theo bài hát + số dòng (mỗi lần giống nhau); Xen kẽ = trái/phải nghiêm ngặt; Trái/Phải = chỉ một bên."
		},
		"随机": {
			"zh-TW": "隨機",
			en: "Random",
			in: "Acak",
			vi: "Ngẫu nhiên"
		},
		"交替": {
			"zh-TW": "交替",
			en: "Alternate",
			in: "Bergantian",
			vi: "Xen kẽ"
		},
		"全左": {
			"zh-TW": "全左",
			en: "Left only",
			in: "Kiri semua",
			vi: "Toàn trái"
		},
		"全右": {
			"zh-TW": "全右",
			en: "Right only",
			in: "Kanan semua",
			vi: "Toàn phải"
		},
		"引用概率": {
			"zh-TW": "引用機率",
			en: "Quote chance",
			in: "Peluang kutipan",
			vi: "Xác suất trích dẫn"
		},
		"一条消息把上一条（另一个人）的话引在气泡顶上的概率，任何气泡样式都可能触发，0 = 关": {
			"zh-TW": "一則訊息把上一則（另一個人）的話引在氣泡頂上的機率，任何氣泡樣式都可能觸發，0 = 關",
			en: "Chance that a message quotes the other person’s previous line at the top of its bubble; any bubble style can trigger it; 0 = off.",
			in: "Peluang sebuah pesan mengutip baris sebelumnya (orang lain) di atas gelembung; semua gaya bisa memicunya; 0 = mati.",
			vi: "Xác suất một tin nhắn trích câu trước đó (của người kia) lên đầu bong bóng; mọi kiểu bong bóng đều có thể gặp; 0 = tắt."
		},
		"拆词": {
			"zh-TW": "拆詞",
			en: "Split lines",
			in: "Pecah baris",
			vi: "Chia câu"
		},
		"长句按字数切成几条短消息连发，像聊天时一句一句往外冒，而不是一整段砸下来": {
			"zh-TW": "長句按字數切成幾條短訊息連發，像聊天時一句一句往外冒，而不是一整段砸下來",
			en: "Splits long lines into several short messages sent in a row, like chatting line by line instead of one big block.",
			in: "Memecah baris panjang menjadi beberapa pesan pendek berurutan, seperti mengobrol baris per baris, bukan satu blok besar.",
			vi: "Chia câu dài thành vài tin nhắn ngắn gửi liên tiếp, như nhắn tin từng câu thay vì một khối lớn."
		},
		"拆词字数": {
			"zh-TW": "拆詞字數",
			en: "Characters per split",
			in: "Karakter per potongan",
			vi: "Ký tự mỗi đoạn"
		},
		"一句歌词超过这么多字就切段，切出来的几段是同一个人连着发的": {
			"zh-TW": "一句歌詞超過這麼多字就切段，切出來的幾段是同一個人連著發的",
			en: "A line longer than this many characters is split; the pieces are sent by the same person in a row.",
			in: "Baris yang lebih panjang dari jumlah karakter ini akan dipecah; potongannya dikirim orang yang sama berurutan.",
			vi: "Câu dài hơn số ký tự này sẽ bị chia; các phần được cùng một người gửi liên tiếp."
		},
		"拆句概率": {
			"zh-TW": "拆句機率",
			en: "Split chance",
			in: "Peluang pecah",
			vi: "Xác suất chia câu"
		},
		"只有这个比例的长句会被切开，其余照常整句发出来；同一首歌切的位置是固定的": {
			"zh-TW": "只有這個比例的長句會被切開，其餘照常整句發出來；同一首歌切的位置是固定的",
			en: "Only this share of long lines gets split; the rest are sent whole; the cut positions are fixed per song.",
			in: "Hanya proporsi baris panjang ini yang dipecah; sisanya dikirim utuh; posisi potongan tetap per lagu.",
			vi: "Chỉ tỉ lệ câu dài này bị chia; còn lại gửi nguyên câu; vị trí chia cố định theo bài hát."
		},
		"会话窗口": {
			"zh-TW": "會話視窗",
			en: "Chat window",
			in: "Jendela obrolan",
			vi: "Cửa sổ hội thoại"
		},
		"显示会话标题、消息计数和播放进度": {
			"zh-TW": "顯示會話標題、訊息計數和播放進度",
			en: "Shows the conversation title, message counter and playback progress.",
			in: "Menampilkan judul percakapan, jumlah pesan, dan progres pemutaran.",
			vi: "Hiển thị tiêu đề hội thoại, số tin nhắn và tiến độ phát."
		},
		"待播列表": {
			"zh-TW": "待播列表",
			en: "Up-next list",
			in: "Daftar antrean",
			vi: "Danh sách hàng chờ"
		},
		"左侧那列待播歌曲（当前播放前 5 首 + 之后全部），点一行就切过去；关掉后画面只剩对话，也可以直接点左上角「待播」标题收起": {
			"zh-TW": "左側那列待播歌曲（目前播放前 5 首 + 之後全部），點一行就切過去；關掉後畫面只剩對話，也可以直接點左上角「待播」標題收起",
			en: "The up-next column on the left (five songs before the current one plus everything after). Click a row to switch; turn it off to leave only the chat, or click the “Up next” heading to collapse it.",
			in: "Kolom lagu berikutnya di kiri (lima lagu sebelum yang sekarang plus semua sesudahnya). Klik satu baris untuk pindah; matikan untuk menyisakan percakapan saja, atau klik judul “Antrean” untuk melipatnya.",
			vi: "Cột “tiếp theo” bên trái (năm bài trước bài hiện tại và toàn bộ phía sau). Nhấn một dòng để chuyển bài; tắt để chỉ còn hội thoại, hoặc nhấn tiêu đề “Hàng chờ” để thu gọn."
		},
		"会话栏宽度": {
			"zh-TW": "會話欄寬度",
			en: "Contact rail width",
			in: "Lebar bilah kontak",
			vi: "Độ rộng thanh liên hệ"
		},
		"左侧联系人栏的宽度倍数；1 = 默认，屏幕窄时会自动收起": {
			"zh-TW": "左側聯絡人欄的寬度倍數；1 = 預設，螢幕窄時會自動收起",
			en: "Width multiplier of the left contact rail; 1 = default. It collapses on narrow screens.",
			in: "Pengali lebar bilah kontak kiri; 1 = bawaan. Otomatis menutup di layar sempit.",
			vi: "Hệ số độ rộng thanh liên hệ bên trái; 1 = mặc định. Tự thu lại trên màn hình hẹp."
		},
		"自动切换会话": {
			"zh-TW": "自動切換會話",
			en: "Auto-switch chat",
			in: "Ganti obrolan otomatis",
			vi: "Tự chuyển hội thoại"
		},
		"上游 1.3.18 为聊天窗口自动切换预留的开关；当前舞台仍按歌词时间轴连续播放，需手动点待播列表切歌。": {
			"zh-TW": "上游 1.3.18 為聊天視窗自動切換預留的開關；目前舞台仍按歌詞時間軸連續播放，需手動點待播列表切歌。",
			en: "Reserved in upstream 1.3.18 for automatic chat-window switching; the current stage still follows the lyric timeline continuously, and switching songs is manual via the up-next list.",
			in: "Disediakan di upstream 1.3.18 untuk pergantian jendela obrolan otomatis; panggung saat ini tetap mengikuti garis waktu lirik, dan berpindah lagu dilakukan manual lewat daftar antrean.",
			vi: "Được upstream 1.3.18 dành riêng cho tự động chuyển cửa sổ trò chuyện; sân khấu hiện tại vẫn chạy liên tục theo dòng thời gian lời hát, chuyển bài thủ công qua danh sách hàng chờ."
		},
		"切换停顿": {
			"zh-TW": "切換停頓",
			en: "Switch gap",
			in: "Jeda peralihan",
			vi: "Khoảng nghỉ chuyển"
		},
		"自动切换会话前，唱词至少停顿多少秒（保留参数，当前引擎未实现自动切换）": {
			"zh-TW": "自動切換會話前，唱詞至少停頓多少秒（保留參數，目前引擎未實作自動切換）",
			en: "Minimum lyric gap in seconds before an automatic chat switch (kept for parity; auto-switch is not implemented in the current engine).",
			in: "Jeda lirik minimum dalam detik sebelum pergantian obrolan otomatis (dipertahankan; pergantian otomatis belum diterapkan di mesin saat ini).",
			vi: "Khoảng lặng lời hát tối thiểu (giây) trước khi tự chuyển hội thoại (giữ nguyên; engine hiện chưa tự động chuyển)."
		},
		"切换过渡": {
			"zh-TW": "切換過渡",
			en: "Switch transition",
			in: "Transisi peralihan",
			vi: "Chuyển tiếp chuyển bài"
		},
		"会话切换时旧消息退场、新会话进场的交叉时长，毫秒（保留参数，当前引擎未实现自动切换）": {
			"zh-TW": "會話切換時舊訊息退場、新會話進場的交叉時長，毫秒（保留參數，目前引擎未實作自動切換）",
			en: "Cross-fade duration in milliseconds for old messages leaving and the new chat entering (kept for parity; auto-switch is not implemented).",
			in: "Durasi transisi dalam milidetik saat pesan lama keluar dan obrolan baru masuk (dipertahankan; pergantian otomatis belum diterapkan).",
			vi: "Thời gian chuyển tiếp (mili giây) khi tin cũ rời đi và hội thoại mới xuất hiện (giữ nguyên; chưa có tự động chuyển)."
		},
		"输入框": {
			"zh-TW": "輸入框",
			en: "Composer",
			in: "Kotak input",
			vi: "Ô nhập"
		},
		"底部那条聊天输入条，可以直接打字发消息；关掉后底部整条让给画面，最新一句往下沉": {
			"zh-TW": "底部那條聊天輸入條，可以直接打字發訊息；關掉後底部整條讓給畫面，最新一句往下沉",
			en: "The chat composer at the bottom; you can type and send a real message. Turn it off to give the space back and let the newest line sit lower.",
			in: "Kotak input obrolan di bawah; Anda bisa mengetik dan mengirim pesan. Matikan untuk mengembalikan ruang dan membuat baris terbaru turun.",
			vi: "Ô nhập trò chuyện ở dưới; bạn có thể gõ và gửi tin thật. Tắt để trả lại không gian và cho câu mới nhất nằm thấp hơn."
		},
		"草稿打字": {
			"zh-TW": "草稿打字",
			en: "Draft typing",
			in: "Ketik draf",
			vi: "Gõ bản nháp"
		},
		"下一句歌词在输入框里逐字敲出来；关掉就整句直接显现": {
			"zh-TW": "下一句歌詞在輸入框裡逐字敲出來；關掉就整句直接顯現",
			en: "The next lyric is typed out character by character in the composer; turn it off to show the whole line at once.",
			in: "Lirik berikutnya diketik karakter demi karakter di kotak input; matikan agar seluruh baris langsung muncul.",
			vi: "Lời hát kế tiếp được gõ từng ký tự trong ô nhập; tắt để hiện nguyên câu ngay."
		},
		"发送撑开": {
			"zh-TW": "發送撐開",
			en: "Send grow time",
			in: "Waktu mengembang kirim",
			vi: "Thời gian giãn khi gửi"
		},
		"自己发出一条消息时，长卷被撑开、镜头跟上所用的时间，毫秒": {
			"zh-TW": "自己發出一則訊息時，長卷被撐開、鏡頭跟上所用的時間，毫秒",
			en: "Time in milliseconds for the chat to make room and the camera to catch up when you send a message.",
			in: "Waktu dalam milidetik bagi obrolan untuk memberi ruang dan kamera menyusul saat Anda mengirim pesan.",
			vi: "Thời gian (mili giây) để đoạn chat giãn chỗ và camera bắt kịp khi bạn gửi tin nhắn."
		},
		"封面": {
			"zh-TW": "封面",
			en: "Cover",
			in: "Sampul",
			vi: "Ảnh bìa"
		},
		"把当前歌曲封面放大铺满整块背景，上面压一层很淡的亮场蒙版": {
			"zh-TW": "把目前歌曲封面放大鋪滿整塊背景，上面壓一層很淡的亮場遮罩",
			en: "Enlarges the current song’s cover to fill the whole background, with a faint bright veil on top.",
			in: "Memperbesar sampul lagu saat ini memenuhi latar, dengan lapisan terang tipis di atasnya.",
			vi: "Phóng to ảnh bìa bài hiện tại phủ kín nền, phủ lên một lớp sáng rất nhạt."
		},
		"不画任何背景，直接透明底 —— 页面自己的底色/壁纸会透出来": {
			"zh-TW": "不畫任何背景，直接透明底 —— 頁面自己的底色/桌布會透出來",
			en: "Draws no background at all — transparent, so the page’s own colour or wallpaper shows through.",
			in: "Tidak menggambar latar sama sekali — transparan, sehingga warna atau wallpaper halaman terlihat.",
			vi: "Không vẽ nền nào — trong suốt, để màu nền hoặc hình nền của trang lộ ra."
		},
		"封面 = 当前歌曲封面放大铺满；关闭 = 透明底，露出页面自己的背景。透明背景打开时此项被强制为关闭。": {
			"zh-TW": "封面 = 目前歌曲封面放大鋪滿；關閉 = 透明底，露出頁面自己的背景。透明背景開啟時此項被強制為關閉。",
			en: "Cover = the song’s cover art enlarged to fill the stage; Off = transparent, showing the page’s own background. Forced to Off while transparent background is on.",
			in: "Sampul = gambar sampul lagu diperbesar memenuhi layar; Mati = transparan, memperlihatkan latar halaman. Dipaksa Mati saat latar transparan aktif.",
			vi: "Ảnh bìa = phóng to ảnh bìa bài hát phủ kín sân khấu; Tắt = trong suốt, lộ nền của trang. Bị buộc Tắt khi bật nền trong suốt."
		},
		"消息形状": {
			"zh-TW": "訊息形狀",
			en: "Message shape",
			in: "Bentuk pesan",
			vi: "Hình tin nhắn"
		},
		"线条样式只画文字和线条，可搭配任意配色。": {
			"zh-TW": "線條樣式只畫文字和線條，可搭配任意配色。",
			en: "Line motifs draw only text and lines, and work with any colour style.",
			in: "Motif garis hanya menggambar teks dan garis, cocok dengan gaya warna apa pun.",
			vi: "Kiểu nét chỉ vẽ chữ và đường, dùng được với mọi bảng màu."
		},
		"逐句随机形状": {
			"zh-TW": "逐句隨機形狀",
			en: "Random shape per line",
			in: "Bentuk acak per baris",
			vi: "Hình ngẫu nhiên mỗi câu"
		},
		"设置整体概率，并选择参与抽取的形状。": {
			"zh-TW": "設定整體機率，並選擇參與抽取的形狀。",
			en: "Set the overall chance and choose which shapes take part in the draw.",
			in: "Atur peluang keseluruhan dan pilih bentuk yang ikut diundi.",
			vi: "Đặt xác suất tổng và chọn những hình tham gia bốc thăm."
		},
		"整体触发概率（%）": {
			"zh-TW": "整體觸發機率（%）",
			en: "Overall chance (%)",
			in: "Peluang keseluruhan (%)",
			vi: "Xác suất tổng (%)"
		},
		"每句先按此概率决定是否随机，未触发时使用固定形状。": {
			"zh-TW": "每句先按此機率決定是否隨機，未觸發時使用固定形狀。",
			en: "Each line first rolls against this chance; when it does not trigger, the fixed shape is used.",
			in: "Setiap baris diundi dengan peluang ini; jika tidak kena, bentuk tetap yang dipakai.",
			vi: "Mỗi câu bốc thăm theo xác suất này; nếu không trúng sẽ dùng hình cố định."
		},
		"参与随机的形状（可多选）": {
			"zh-TW": "參與隨機的形狀（可多選）",
			en: "Shapes in the draw (multiple)",
			in: "Bentuk dalam undian (bisa banyak)",
			vi: "Hình tham gia bốc thăm (chọn nhiều)"
		},
		"连续缺席 6 句后，下次抽取权重升至 2 倍；之后每缺席一句再加 1 倍，出现即恢复。全部取消时使用固定形状。": {
			"zh-TW": "連續缺席 6 句後，下次抽取權重升至 2 倍；之後每缺席一句再加 1 倍，出現即恢復。全部取消時使用固定形狀。",
			en: "After six lines without appearing, a shape’s weight doubles for the next draw, then rises by one for each further miss, resetting when picked. With none selected, the fixed shape is used.",
			in: "Setelah enam baris tidak muncul, bobot bentuk naik dua kali lipat pada undian berikutnya, lalu bertambah satu untuk setiap lewat, dan pulih saat terpilih. Jika tidak ada yang dipilih, bentuk tetap dipakai.",
			vi: "Sau sáu câu không xuất hiện, trọng số của hình tăng gấp đôi cho lần bốc kế, rồi tăng thêm một mỗi lần trượt, và trở lại khi được chọn. Bỏ chọn hết thì dùng hình cố định."
		},
		"已选 {n} 项": {
			"zh-TW": "已選 {n} 項",
			en: "{n} selected",
			in: "{n} dipilih",
			vi: "Đã chọn {n}"
		},
		"气泡外观": {
			"zh-TW": "氣泡外觀",
			en: "Bubble style",
			in: "Gaya gelembung",
			vi: "Kiểu bong bóng"
		},
		"自动 = 按歌名从三种质感里抽一种，同一首歌固定": {
			"zh-TW": "自動 = 按歌名從三種質感裡抽一種，同一首歌固定",
			en: "Auto = one of the three textures chosen by song name, fixed per song.",
			in: "Otomatis = salah satu dari tiga tekstur dipilih berdasarkan judul lagu, tetap per lagu.",
			vi: "Tự động = chọn một trong ba chất liệu theo tên bài hát, cố định cho mỗi bài."
		},
		"自动 = 按封面主色现算一套配色，同一首歌固定；没有封面主色时用主题强调色": {
			"zh-TW": "自動 = 按封面主色現算一套配色，同一首歌固定；沒有封面主色時用主題強調色",
			en: "Auto = a palette computed from the cover’s main colour, fixed per song; falls back to the theme accent when there is no cover colour.",
			in: "Otomatis = palet yang dihitung dari warna utama sampul, tetap per lagu; memakai warna aksen tema bila warna sampul tidak ada.",
			vi: "Tự động = bảng màu tính từ màu chính ảnh bìa, cố định theo bài; dùng màu nhấn của chủ đề khi không có màu bìa."
		},
		"随曲": {
			"zh-TW": "隨曲",
			en: "Auto",
			in: "Otomatis",
			vi: "Tự động"
		},
		"按封面主色抽一套配色：收信是极浅纸色、发信是同色压深一档": {
			"zh-TW": "按封面主色抽一套配色：收信是極淺紙色、發信是同色壓深一檔",
			en: "Builds a palette from the cover’s main colour: received bubbles are very pale paper tones, sent bubbles are one step deeper.",
			in: "Menyusun palet dari warna utama sampul: gelembung masuk berwarna kertas sangat muda, gelembung keluar satu tingkat lebih tua.",
			vi: "Tạo bảng màu từ màu chính ảnh bìa: bong bóng nhận màu giấy rất nhạt, bong bóng gửi đậm hơn một bậc."
		},
		"海蓝": {
			"zh-TW": "海藍",
			en: "Ocean",
			in: "Biru laut",
			vi: "Xanh biển"
		},
		"石墨灰收信，海蓝色发信": {
			"zh-TW": "石墨灰收信，海藍色發信",
			en: "Graphite received bubbles, ocean-blue sent bubbles.",
			in: "Gelembung masuk abu grafit, gelembung keluar biru laut.",
			vi: "Bong bóng nhận xám than chì, bong bóng gửi xanh biển."
		},
		"奶霜": {
			"zh-TW": "奶霜",
			en: "Cream",
			in: "Krim",
			vi: "Kem sữa"
		},
		"暖白收信，杏色发信": {
			"zh-TW": "暖白收信，杏色發信",
			en: "Warm-white received bubbles, apricot sent bubbles.",
			in: "Gelembung masuk putih hangat, gelembung keluar aprikot.",
			vi: "Bong bóng nhận trắng ấm, bong bóng gửi màu mơ."
		},
		"黑莓": {
			"zh-TW": "黑莓",
			en: "Blackberry",
			in: "Blackberry",
			vi: "Dâu đen"
		},
		"深灰紫收信，莓紫色发信": {
			"zh-TW": "深灰紫收信，莓紫色發信",
			en: "Deep grey-purple received bubbles, berry-purple sent bubbles.",
			in: "Gelembung masuk ungu abu gelap, gelembung keluar ungu beri.",
			vi: "Bong bóng nhận tím xám đậm, bong bóng gửi tím quả mọng."
		},
		"气泡浓度": {
			"zh-TW": "氣泡濃度",
			en: "Bubble opacity",
			in: "Kepekatan gelembung",
			vi: "Độ đặc bong bóng"
		},
		"气泡底色有多实；调低更像半透明浮层": {
			"zh-TW": "氣泡底色有多實；調低更像半透明浮層",
			en: "How solid the bubble fill is; lower makes them feel more like translucent layers.",
			in: "Seberapa pekat isi gelembung; lebih rendah terasa seperti lapisan tembus pandang.",
			vi: "Độ đặc của nền bong bóng; thấp hơn sẽ giống lớp phủ trong mờ."
		},
		"未唱字亮度": {
			"zh-TW": "未唱字亮度",
			en: "Unlit text brightness",
			in: "Kecerahan teks belum dinyanyikan",
			vi: "Độ sáng chữ chưa hát"
		},
		"还没唱到的字压多暗；调高能预读下半句": {
			"zh-TW": "還沒唱到的字壓多暗；調高能預讀下半句",
			en: "How dim the not-yet-sung characters are; raise it to read ahead.",
			in: "Seberapa redup huruf yang belum dinyanyikan; naikkan untuk membaca lebih awal.",
			vi: "Độ mờ của chữ chưa hát; tăng lên để đọc trước."
		},
		"辉光强度": {
			"zh-TW": "輝光強度",
			en: "Glow strength",
			in: "Kekuatan pendar",
			vi: "Cường độ phát sáng"
		},
		"正在唱的字与气泡高光的光晕；0 = 完全关掉": {
			"zh-TW": "正在唱的字與氣泡高光的光暈；0 = 完全關掉",
			en: "Glow on the currently sung characters and bubble highlights; 0 = off.",
			in: "Pendar pada huruf yang sedang dinyanyikan dan sorotan gelembung; 0 = mati.",
			vi: "Độ phát sáng của chữ đang hát và điểm nhấn bong bóng; 0 = tắt hẳn."
		},
		"气泡倾角": {
			"zh-TW": "氣泡傾角",
			en: "Bubble tilt",
			in: "Kemiringan gelembung",
			vi: "Độ nghiêng bong bóng"
		},
		"围绕气泡尾部轻微倾斜，0 为水平": {
			"zh-TW": "圍繞氣泡尾部輕微傾斜，0 為水平",
			en: "A slight tilt around the bubble tail; 0 is level.",
			in: "Kemiringan halus di sekitar ekor gelembung; 0 = datar.",
			vi: "Độ nghiêng nhẹ quanh đuôi bong bóng; 0 = nằm ngang."
		},
		"撤回时长": {
			"zh-TW": "撤回時長",
			en: "Revoke duration",
			in: "Durasi tarik kembali",
			vi: "Thời gian thu hồi"
		},
		"被撤回的气泡收成一行小字所用的时间，毫秒": {
			"zh-TW": "被撤回的氣泡收成一行小字所用的時間，毫秒",
			en: "Time in milliseconds for a revoked bubble to collapse into the small notice.",
			in: "Waktu dalam milidetik bagi gelembung yang ditarik kembali untuk menyusut menjadi catatan kecil.",
			vi: "Thời gian (mili giây) để bong bóng bị thu hồi thu lại thành dòng nhỏ."
		},
		"撤回概率": {
			"zh-TW": "撤回機率",
			en: "Revoke chance",
			in: "Peluang tarik kembali",
			vi: "Xác suất thu hồi"
		},
		"每出现一句新歌词，前面已经唱过的句子按这个概率撤回成一行小字「撤回了一条消息」；0 = 关": {
			"zh-TW": "每出現一句新歌詞，前面已經唱過的句子按這個機率撤回成一行小字「撤回了一則訊息」；0 = 關",
			en: "When a new line appears, each previously sung message is revoked into “unsent a message” with this chance; 0 = off.",
			in: "Setiap baris baru muncul, pesan yang sudah dinyanyikan ditarik kembali menjadi “menarik kembali pesan” dengan peluang ini; 0 = mati.",
			vi: "Mỗi khi câu mới xuất hiện, tin đã hát trước đó bị thu hồi thành dòng “đã thu hồi một tin nhắn” theo xác suất này; 0 = tắt."
		},
		"显示译文": {
			"zh-TW": "顯示譯文",
			en: "Show translation",
			in: "Tampilkan terjemahan",
			vi: "Hiện bản dịch"
		},
		"歌词译文作为气泡内下方小字；没有译文时只是空白": {
			"zh-TW": "歌詞譯文作為氣泡內下方小字；沒有譯文時只是空白",
			en: "The lyric translation appears as small text at the bottom of the bubble; blank when there is none.",
			in: "Terjemahan lirik tampil sebagai teks kecil di bawah gelembung; kosong jika tidak ada.",
			vi: "Bản dịch lời hát hiện thành chữ nhỏ dưới bong bóng; trống nếu không có."
		},
		"已读双勾": {
			"zh-TW": "已讀雙勾",
			en: "Read ticks",
			in: "Centang dibaca",
			vi: "Dấu tích đã đọc"
		},
		"右侧消息唱完后在右下角浮出两个小勾": {
			"zh-TW": "右側訊息唱完後在右下角浮出兩個小勾",
			en: "Two small ticks appear at the bottom right after a right-side message finishes.",
			in: "Dua centang kecil muncul di kanan bawah setelah pesan sisi kanan selesai.",
			vi: "Hai dấu tích nhỏ hiện ở góc dưới phải sau khi tin bên phải hát xong."
		},
		"时间戳": {
			"zh-TW": "時間戳",
			en: "Timestamp",
			in: "Stempel waktu",
			vi: "Dấu thời gian"
		},
		"气泡右下角标出这句歌词的时间（与双勾同一行）": {
			"zh-TW": "氣泡右下角標出這句歌詞的時間（與雙勾同一行）",
			en: "Shows the line’s time at the bottom right of the bubble (on the same row as the ticks).",
			in: "Menampilkan waktu baris di kanan bawah gelembung (sebaris dengan centang).",
			vi: "Hiện thời gian của câu ở góc dưới phải bong bóng (cùng hàng với dấu tích)."
		},
		"左「话」右「语」的圆头像；关掉后气泡直接贴边距": {
			"zh-TW": "左「話」右「語」的圓頭像；關掉後氣泡直接貼邊距",
			en: "Round avatars with one glyph on each side; turn off to put bubbles right at the margin.",
			in: "Avatar bulat dengan satu huruf di tiap sisi; matikan agar gelembung menempel ke margin.",
			vi: "Ảnh đại diện tròn với một chữ ở mỗi bên; tắt để bong bóng sát lề."
		},
		"头像外框": {
			"zh-TW": "頭像外框",
			en: "Avatar frame",
			in: "Bingkai avatar",
			vi: "Khung ảnh đại diện"
		},
		"圆形是默认；圆角方更像聊天软件里的方形头像": {
			"zh-TW": "圓形是預設；圓角方更像聊天軟體裡的方形頭像",
			en: "Circle is the default; squircle looks more like a square avatar in a chat app.",
			in: "Lingkaran adalah bawaan; kotak membulat lebih mirip avatar persegi di aplikasi obrolan.",
			vi: "Hình tròn là mặc định; vuông bo góc giống ảnh đại diện vuông trong ứng dụng chat hơn."
		},
		"圆形": {
			"zh-TW": "圓形",
			en: "Circle",
			in: "Lingkaran",
			vi: "Hình tròn"
		},
		"圆角方": {
			"zh-TW": "圓角方",
			en: "Squircle",
			in: "Kotak membulat",
			vi: "Vuông bo góc"
		},
		"默认的圆头像": {
			"zh-TW": "預設的圓頭像",
			en: "The default round avatar.",
			in: "Avatar bulat bawaan.",
			vi: "Ảnh đại diện tròn mặc định."
		},
		"四角收拢的方块，更像聊天软件里的头像": {
			"zh-TW": "四角收攏的方塊，更像聊天軟體裡的頭像",
			en: "A rounded square, closer to a chat app avatar.",
			in: "Kotak membulat, lebih mirip avatar aplikasi obrolan.",
			vi: "Vuông bo góc, giống ảnh đại diện ứng dụng chat hơn."
		},
		"左侧头像字": {
			"zh-TW": "左側頭像字",
			en: "Left avatar text",
			in: "Teks avatar kiri",
			vi: "Chữ ảnh đại diện trái"
		},
		"右侧头像字": {
			"zh-TW": "右側頭像字",
			en: "Right avatar text",
			in: "Teks avatar kanan",
			vi: "Chữ ảnh đại diện phải"
		},
		"最多 2 个字；留空回到默认的「话」": {
			"zh-TW": "最多 2 個字；留空回到預設的「話」",
			en: "Up to 2 characters; leave empty to go back to the built-in default glyph.",
			in: "Maksimal 2 karakter; kosongkan untuk kembali ke huruf bawaan.",
			vi: "Tối đa 2 ký tự; để trống để trở về chữ mặc định có sẵn."
		},
		"最多 2 个字；留空回到默认的「语」": {
			"zh-TW": "最多 2 個字；留空回到預設的「語」",
			en: "Up to 2 characters; leave empty to go back to the built-in default glyph.",
			in: "Maksimal 2 karakter; kosongkan untuk kembali ke huruf bawaan.",
			vi: "Tối đa 2 ký tự; để trống để trở về chữ mặc định có sẵn."
		},
		"左侧头像图片": {
			"zh-TW": "左側頭像圖片",
			en: "Left avatar image",
			in: "Gambar avatar kiri",
			vi: "Ảnh đại diện trái"
		},
		"右侧头像图片": {
			"zh-TW": "右側頭像圖片",
			en: "Right avatar image",
			in: "Gambar avatar kanan",
			vi: "Ảnh đại diện phải"
		},
		"设了图片就替代渐变底色显示图片（自动铺满裁切，不变形）；仅接受 900 KB 以内的 data:image/ 数据。": {
			"zh-TW": "設了圖片就替代漸層底色顯示圖片（自動鋪滿裁切，不變形）；僅接受 900 KB 以內的 data:image/ 資料。",
			en: "When set, the image replaces the gradient fill (cover-cropped, never stretched); only data:image/ data up to 900 KB is accepted.",
			in: "Jika diatur, gambar menggantikan isian gradien (dipotong memenuhi, tanpa gepeng); hanya data:image/ hingga 900 KB yang diterima.",
			vi: "Khi đặt, ảnh thay cho nền chuyển sắc (cắt phủ kín, không méo); chỉ nhận dữ liệu data:image/ tối đa 900 KB."
		},
		"选图片…": {
			"zh-TW": "選圖片…",
			en: "Choose image…",
			in: "Pilih gambar…",
			vi: "Chọn ảnh…"
		},
		"清除": {
			"zh-TW": "清除",
			en: "Clear",
			in: "Hapus",
			vi: "Xóa"
		},
		"已设置": {
			"zh-TW": "已設定",
			en: "Set",
			in: "Terpasang",
			vi: "Đã đặt"
		},
		"未设置": {
			"zh-TW": "未設定",
			en: "Not set",
			in: "Belum diatur",
			vi: "Chưa đặt"
		},
		"粘贴 data URL": {
			"zh-TW": "貼上 data URL",
			en: "Paste data URL",
			in: "Tempel data URL",
			vi: "Dán data URL"
		},
		"应用 data URL": {
			"zh-TW": "套用 data URL",
			en: "Apply data URL",
			in: "Terapkan data URL",
			vi: "Áp dụng data URL"
		},
		"清除图片": {
			"zh-TW": "清除圖片",
			en: "Remove image",
			in: "Hapus gambar",
			vi: "Gỡ ảnh"
		},
		"只接受 data:image/ 开头的图片数据": {
			"zh-TW": "只接受 data:image/ 開頭的圖片資料",
			en: "Only image data starting with data:image/ is accepted.",
			in: "Hanya data gambar yang diawali data:image/ yang diterima.",
			vi: "Chỉ chấp nhận dữ liệu ảnh bắt đầu bằng data:image/."
		},
		"图片超过 900 KB 上限，未使用。": {
			"zh-TW": "圖片超過 900 KB 上限，未使用。",
			en: "The image exceeds the 900 KB limit and was not used.",
			in: "Gambar melebihi batas 900 KB dan tidak dipakai.",
			vi: "Ảnh vượt giới hạn 900 KB nên không được dùng."
		},
		"图片解码失败": {
			"zh-TW": "圖片解碼失敗",
			en: "Could not decode the image.",
			in: "Gagal mendekode gambar.",
			vi: "Không giải mã được ảnh."
		},
		"请选择图片文件": {
			"zh-TW": "請選擇圖片檔案",
			en: "Choose an image file.",
			in: "Pilih berkas gambar.",
			vi: "Hãy chọn tệp ảnh."
		},
		"图片没用上：{error}": {
			"zh-TW": "圖片沒用上：{error}",
			en: "Image not used: {error}",
			in: "Gambar tidak dipakai: {error}",
			vi: "Không dùng được ảnh: {error}"
		},
		"头像图片已更新": {
			"zh-TW": "頭像圖片已更新",
			en: "Avatar image updated.",
			in: "Gambar avatar diperbarui.",
			vi: "Đã cập nhật ảnh đại diện."
		},
		"入场动画": {
			"zh-TW": "入場動畫",
			en: "Enter animation",
			in: "Animasi masuk",
			vi: "Hiệu ứng vào"
		},
		"每条新消息各自入场；自动 = 按「歌 + 行号」抽一种，同一首歌固定": {
			"zh-TW": "每則新訊息各自入場；自動 = 按「歌 + 行號」抽一種，同一首歌固定",
			en: "Each new message enters on its own; Auto = one picked from song + line index, fixed per song.",
			in: "Setiap pesan baru masuk sendiri; Otomatis = dipilih dari lagu + nomor baris, tetap per lagu.",
			vi: "Mỗi tin mới tự vào; Tự động = chọn theo bài hát + số dòng, cố định mỗi bài."
		},
		"混合": {
			"zh-TW": "混合",
			en: "Auto",
			in: "Campuran",
			vi: "Hỗn hợp"
		},
		"随消息切换弹性动作": {
			"zh-TW": "隨訊息切換彈性動作",
			en: "Varies the springy motion from message to message.",
			in: "Memvariasikan gerakan pegas antarpesan.",
			vi: "Đổi kiểu chuyển động đàn hồi theo từng tin."
		},
		"跳豆": {
			"zh-TW": "跳豆",
			en: "Hop",
			in: "Lompat",
			vi: "Nhảy"
		},
		"起跳后压扁回弹": {
			"zh-TW": "起跳後壓扁回彈",
			en: "Jumps up, squashes and bounces back.",
			in: "Melompat lalu memipih dan memantul.",
			vi: "Nhảy lên rồi bẹp xuống và nảy lại."
		},
		"拉糖": {
			"zh-TW": "拉糖",
			en: "Stretch",
			in: "Tarik",
			vi: "Kéo giãn"
		},
		"从头像一侧横向拉开": {
			"zh-TW": "從頭像一側橫向拉開",
			en: "Stretches sideways from the avatar side.",
			in: "Meregang menyamping dari sisi avatar.",
			vi: "Kéo ngang ra từ phía ảnh đại diện."
		},
		"摇铃": {
			"zh-TW": "搖鈴",
			en: "Swing",
			in: "Ayun",
			vi: "Đung đưa"
		},
		"绕气泡尾巴摆动落位": {
			"zh-TW": "繞氣泡尾巴擺動落位",
			en: "Swings around the bubble tail into place.",
			in: "Berayun di sekitar ekor gelembung lalu menetap.",
			vi: "Đung đưa quanh đuôi bong bóng rồi vào chỗ."
		},
		"出场动画": {
			"zh-TW": "出場動畫",
			en: "Exit animation",
			in: "Animasi keluar",
			vi: "Hiệu ứng thoát"
		},
		"消息退出时沿入场轨迹反向收拢，可选两种收尾速度": {
			"zh-TW": "訊息退出時沿入場軌跡反向收攏，可選兩種收尾速度",
			en: "Messages exit by retracting along the entry path; two closing speeds are available.",
			in: "Pesan keluar dengan menyusut sepanjang jalur masuk; tersedia dua kecepatan penutup.",
			vi: "Tin thoát bằng cách thu lại ngược đường vào; có hai tốc độ kết thúc."
		},
		"软收": {
			"zh-TW": "軟收",
			en: "Gentle",
			in: "Lembut",
			vi: "Nhẹ nhàng"
		},
		"沿原轨迹缓缓收拢": {
			"zh-TW": "沿原軌跡緩緩收攏",
			en: "Retracts slowly along the original path.",
			in: "Menyusut perlahan sepanjang jalur semula.",
			vi: "Thu lại chậm rãi theo đường cũ."
		},
		"脆收": {
			"zh-TW": "脆收",
			en: "Snappy",
			in: "Cepat",
			vi: "Dứt khoát"
		},
		"沿原轨迹快速收拢": {
			"zh-TW": "沿原軌跡快速收攏",
			en: "Retracts quickly along the original path.",
			in: "Menyusut cepat sepanjang jalur semula.",
			vi: "Thu lại nhanh theo đường cũ."
		},
		"镜头跟随": {
			"zh-TW": "鏡頭跟隨",
			en: "Camera follow",
			in: "Ikuti kamera",
			vi: "Camera bám theo"
		},
		"自由跟随机位：随最新一条消息缓缓平移、带轻微手持倾角；0 为固定镜头": {
			"zh-TW": "自由跟隨機位：隨最新一則訊息緩緩平移、帶輕微手持傾角；0 為固定鏡頭",
			en: "Free-follow camera: pans gently with the newest message with a slight handheld roll; 0 = fixed camera.",
			in: "Kamera bebas mengikuti: bergeser pelan mengikuti pesan terbaru dengan kemiringan genggam ringan; 0 = kamera tetap.",
			vi: "Camera bám tự do: dịch chuyển nhẹ theo tin mới nhất kèm độ nghiêng cầm tay; 0 = camera cố định."
		},
		"推近速度": {
			"zh-TW": "推近速度",
			en: "Zoom speed",
			in: "Kecepatan zoom",
			vi: "Tốc độ thu gần"
		},
		"镜头摇向下一句、并贴近它的快慢：0.15 = 极慢的长镜头，1 = 默认，3 = 几乎立刻到位": {
			"zh-TW": "鏡頭搖向下一句、並貼近它的快慢：0.15 = 極慢的長鏡頭，1 = 預設，3 = 幾乎立刻到位",
			en: "How fast the camera pans toward the next line and closes in: 0.15 = very slow long take, 1 = default, 3 = almost instant.",
			in: "Seberapa cepat kamera bergeser ke baris berikutnya dan mendekat: 0,15 = sangat lambat, 1 = bawaan, 3 = nyaris instan.",
			vi: "Tốc độ camera lia tới câu kế và tiến lại gần: 0,15 = rất chậm, 1 = mặc định, 3 = gần như tức thì."
		},
		"镜头推近": {
			"zh-TW": "鏡頭推近",
			en: "Camera zoom",
			in: "Zoom kamera",
			vi: "Thu camera"
		},
		"把镜头拉近到「正在唱的这句」：0 = 平视不缩放，1 = 这句撑满画面（约 2 倍），中途换句是缓缓横摇过去": {
			"zh-TW": "把鏡頭拉近到「正在唱的這句」：0 = 平視不縮放，1 = 這句撐滿畫面（約 2 倍），中途換句是緩緩橫搖過去",
			en: "Zooms the camera onto the line being sung: 0 = level, no zoom; 1 = the line nearly fills the frame (about 2×); line changes pan smoothly.",
			in: "Memperbesar kamera ke baris yang sedang dinyanyikan: 0 = datar tanpa zoom; 1 = baris hampir memenuhi layar (sekitar 2×); pergantian baris bergeser halus.",
			vi: "Thu camera vào câu đang hát: 0 = ngang, không zoom; 1 = câu gần phủ kín khung (khoảng 2×); đổi câu sẽ lia mượt."
		},
		"入场时长": {
			"zh-TW": "入場時長",
			en: "Enter duration",
			in: "Durasi masuk",
			vi: "Thời gian vào"
		},
		"一条消息从出现到落位的时间，毫秒": {
			"zh-TW": "一則訊息從出現到落位的時間，毫秒",
			en: "Time in milliseconds for a message to appear and settle.",
			in: "Waktu dalam milidetik bagi pesan untuk muncul dan menetap.",
			vi: "Thời gian (mili giây) để tin nhắn xuất hiện và ổn định."
		},
		"上浮距离": {
			"zh-TW": "上浮距離",
			en: "Rise distance",
			in: "Jarak naik",
			vi: "Khoảng trồi lên"
		},
		"入场时从下方多少倍字号处漂上来；0 = 原地淡入": {
			"zh-TW": "入場時從下方多少倍字號處漂上來；0 = 原地淡入",
			en: "How many font-heights below it rises from on entry; 0 = fade in place.",
			in: "Berapa kali tinggi huruf dari bawah ia naik saat masuk; 0 = memudar di tempat.",
			vi: "Độ cao (theo cỡ chữ) mà tin trồi lên từ dưới khi vào; 0 = mờ dần tại chỗ."
		},
		"滑入距离": {
			"zh-TW": "滑入距離",
			en: "Slide distance",
			in: "Jarak geser",
			vi: "Khoảng trượt vào"
		},
		"入场时朝自己那一侧横向滑入的距离，按字号倍数": {
			"zh-TW": "入場時朝自己那一側橫向滑入的距離，按字號倍數",
			en: "Sideways slide distance on entry, in font-size multiples, from its own side.",
			in: "Jarak geser menyamping saat masuk, dalam kelipatan ukuran huruf, dari sisinya sendiri.",
			vi: "Khoảng trượt ngang khi vào, theo bội số cỡ chữ, từ phía của nó."
		},
		"入场行程": {
			"zh-TW": "入場行程",
			en: "Enter travel",
			in: "Jarak tempuh masuk",
			vi: "Quãng đường vào"
		},
		"入场时走得远不远：0 = 几乎原地淡入，越大从越远处滑到落点": {
			"zh-TW": "入場時走得遠不遠：0 = 幾乎原地淡入，越大從越遠處滑到落點",
			en: "How far the entry travels: 0 = almost fade in place; larger starts farther out.",
			in: "Seberapa jauh perjalanan masuk: 0 = hampir memudar di tempat; makin besar makin jauh mulai.",
			vi: "Quãng đường khi vào: 0 = gần như mờ tại chỗ; càng lớn càng bắt đầu xa hơn."
		},
		"弹出弹性": {
			"zh-TW": "彈出彈性",
			en: "Landing elasticity",
			in: "Elastisitas pantul",
			vi: "Độ đàn hồi khi dừng"
		},
		"落位后收尾的弹簧感：0 = 一次到位不晃，1 = 默认，2 = 明显回弹两三次": {
			"zh-TW": "落位後收尾的彈簧感：0 = 一次到位不晃，1 = 預設，2 = 明顯回彈兩三次",
			en: "Springiness on landing: 0 = settles at once with no wobble, 1 = default, 2 = bounces two or three times.",
			in: "Pegas saat mendarat: 0 = langsung diam tanpa goyang, 1 = bawaan, 2 = memantul dua-tiga kali.",
			vi: "Độ đàn hồi khi dừng: 0 = vào chỗ ngay không rung, 1 = mặc định, 2 = nảy hai ba lần."
		},
		"入场弹性": {
			"zh-TW": "入場彈性",
			en: "Enter elasticity",
			in: "Elastisitas masuk",
			vi: "Độ đàn hồi khi vào"
		},
		"入场这段行程的弹性：0 = 直线滑到位，1 = 默认轻回弹，2 = 被拽过落点再弹回来": {
			"zh-TW": "入場這段行程的彈性：0 = 直線滑到位，1 = 預設輕回彈，2 = 被拽過落點再彈回來",
			en: "Elasticity of the entry travel: 0 = straight slide, 1 = default light bounce, 2 = pulled past the target and back.",
			in: "Elastisitas perjalanan masuk: 0 = geser lurus, 1 = pantulan ringan bawaan, 2 = ditarik melewati target lalu kembali.",
			vi: "Độ đàn hồi của hành trình vào: 0 = trượt thẳng, 1 = nảy nhẹ mặc định, 2 = bị kéo quá đích rồi trả lại."
		},
		"鼓起幅度": {
			"zh-TW": "鼓起幅度",
			en: "Pop depth",
			in: "Kedalaman mengembang",
			vi: "Độ phồng"
		},
		"入场时体积从多小鼓到满：0 = 不缩放直接淡入，0.5 = 从一半大小鼓起来": {
			"zh-TW": "入場時體積從多小鼓到滿：0 = 不縮放直接淡入，0.5 = 從一半大小鼓起來",
			en: "How small the bubble starts before swelling to full size: 0 = no scale, fade only; 0.5 = grows from half size.",
			in: "Seberapa kecil gelembung mulai sebelum mengembang penuh: 0 = tanpa skala, hanya pudar; 0,5 = tumbuh dari setengah ukuran.",
			vi: "Bong bóng bắt đầu nhỏ thế nào trước khi phồng đầy: 0 = không co giãn, chỉ mờ dần; 0,5 = lớn lên từ nửa kích thước."
		},
		"晃动角度": {
			"zh-TW": "晃動角度",
			en: "Sway angle",
			in: "Sudut ayunan",
			vi: "Góc đung đưa"
		},
		"气泡吊在头像上摆出去的最大角度（度）：0 = 不晃，12 = 甩得很明显": {
			"zh-TW": "氣泡吊在頭像上擺出去的最大角度（度）：0 = 不晃，12 = 甩得很明顯",
			en: "Maximum swing angle of the bubble hanging from its avatar, in degrees: 0 = none, 12 = clearly swinging.",
			in: "Sudut ayun maksimum gelembung yang menggantung di avatar, dalam derajat: 0 = tidak bergoyang, 12 = jelas berayun.",
			vi: "Góc đung đưa tối đa của bong bóng treo trên ảnh đại diện, theo độ: 0 = không đung đưa, 12 = rõ rệt."
		},
		"晃动快慢": {
			"zh-TW": "晃動快慢",
			en: "Sway speed",
			in: "Kecepatan ayunan",
			vi: "Tốc độ đung đưa"
		},
		"摆动频率倍数：1 = 约 0.31 秒一个来回，大于 1 更快更碎": {
			"zh-TW": "擺動頻率倍數：1 = 約 0.31 秒一個來回，大於 1 更快更碎",
			en: "Swing frequency multiplier: 1 = about 0.31 s per cycle; above 1 is faster and choppier.",
			in: "Pengali frekuensi ayunan: 1 = sekitar 0,31 detik per siklus; di atas 1 lebih cepat.",
			vi: "Hệ số tần số đung đưa: 1 = khoảng 0,31 giây mỗi nhịp; lớn hơn 1 thì nhanh hơn."
		},
		"滚动速度": {
			"zh-TW": "滾動速度",
			en: "Scroll speed",
			in: "Kecepatan gulir",
			vi: "Tốc độ cuộn"
		},
		"镜头滚到新消息的跟手程度，越大越紧跟；文字本身不再被顶上去": {
			"zh-TW": "鏡頭滾到新訊息的跟手程度，越大越緊跟；文字本身不再被頂上去",
			en: "How tightly the camera follows new messages; higher is snappier. The text itself is not pushed up.",
			in: "Seberapa ketat kamera mengikuti pesan baru; makin tinggi makin responsif. Teksnya sendiri tidak lagi terdorong naik.",
			vi: "Mức camera bám theo tin mới; càng cao càng nhạy. Bản thân chữ không còn bị đẩy lên."
		},
		"正在输入": {
			"zh-TW": "正在輸入",
			en: "Typing indicator",
			in: "Indikator mengetik",
			vi: "Đang nhập"
		},
		"句间空档在下一句那一侧冒三点跳动": {
			"zh-TW": "句間空檔在下一句那一側冒三點跳動",
			en: "Three bouncing dots appear on the next line’s side during the gap between lines.",
			in: "Tiga titik memantul muncul di sisi baris berikutnya saat jeda antar baris.",
			vi: "Ba ba chấm nhảy xuất hiện ở phía câu kế trong khoảng trống giữa các câu."
		},
		"对话气泡": {
			"zh-TW": "對話氣泡",
			en: "Speech bubble",
			in: "Gelembung percakapan",
			vi: "Bong bóng hội thoại"
		},
		"尾尖朝向头像": {
			"zh-TW": "尾尖朝向頭像",
			en: "Tail points to the avatar",
			in: "Ekor mengarah ke avatar",
			vi: "Đuôi hướng về ảnh đại diện"
		},
		"胶囊": {
			"zh-TW": "膠囊",
			en: "Pill",
			in: "Kapsul",
			vi: "Viên thuốc"
		},
		"两端圆润，无尾尖": {
			"zh-TW": "兩端圓潤，無尾尖",
			en: "Rounded ends, no tail",
			in: "Ujung bulat, tanpa ekor",
			vi: "Hai đầu bo tròn, không đuôi"
		},
		"切角卡片": {
			"zh-TW": "切角卡片",
			en: "Cut-corner card",
			in: "Kartu sudut potong",
			vi: "Thẻ cắt góc"
		},
		"朝外的一角斜切": {
			"zh-TW": "朝外的一角斜切",
			en: "The outer corner is cut diagonally",
			in: "Sudut luar dipotong miring",
			vi: "Góc ngoài được cắt chéo"
		},
		"下划线": {
			"zh-TW": "底線",
			en: "Underline",
			in: "Garis bawah",
			vi: "Gạch chân"
		},
		"文字下方一条细线，以圆点收尾": {
			"zh-TW": "文字下方一條細線，以圓點收尾",
			en: "A thin line under the text, ending in a dot",
			in: "Garis tipis di bawah teks, berujung titik",
			vi: "Một nét mảnh dưới chữ, kết thúc bằng chấm tròn"
		},
		"侧边线": {
			"zh-TW": "側邊線",
			en: "Side rail",
			in: "Rel samping",
			vi: "Thanh bên"
		},
		"在发言侧竖线旁排字": {
			"zh-TW": "在發言側豎線旁排字",
			en: "Text beside a vertical line on the speaker’s side",
			in: "Teks di samping garis vertikal pada sisi pembicara",
			vi: "Chữ đặt cạnh đường thẳng đứng ở phía người nói"
		},
		"折线引导": {
			"zh-TW": "折線引導",
			en: "Elbow lead",
			in: "Garis siku",
			vi: "Đường gấp khúc"
		},
		"从头像旁折向歌词下方": {
			"zh-TW": "從頭像旁折向歌詞下方",
			en: "Bends from beside the avatar down under the text",
			in: "Menekuk dari samping avatar ke bawah teks",
			vi: "Gấp từ cạnh ảnh đại diện xuống dưới lời hát"
		},
		"弧线引导": {
			"zh-TW": "弧線引導",
			en: "Orbit lead",
			in: "Garis busur",
			vi: "Đường vòng cung"
		},
		"一条弧线牵引到歌词起点": {
			"zh-TW": "一條弧線牽引到歌詞起點",
			en: "An arc leads to the start of the text",
			in: "Busur mengarah ke awal teks",
			vi: "Một cung cong dẫn tới đầu chữ"
		},
		"站点引导": {
			"zh-TW": "站點引導",
			en: "Stop route",
			in: "Rute perhentian",
			vi: "Tuyến điểm dừng"
		},
		"沿虚线串联起点、转折和终点": {
			"zh-TW": "沿虛線串聯起點、轉折和終點",
			en: "A dashed line links start, turn and end",
			in: "Garis putus-putus menghubungkan awal, belokan, dan akhir",
			vi: "Đường nét đứt nối điểm đầu, điểm gấp và điểm cuối"
		},
		"取景框": {
			"zh-TW": "取景框",
			en: "Viewfinder",
			in: "Bingkai bidik",
			vi: "Khung ngắm"
		},
		"用四角短线围出歌词区域": {
			"zh-TW": "用四角短線圍出歌詞區域",
			en: "Short corner marks frame the lyric area",
			in: "Tanda sudut pendek membingkai area lirik",
			vi: "Các nét ngắn ở bốn góc khoanh vùng lời hát"
		},
		"声波谱": {
			"zh-TW": "聲波譜",
			en: "Sound wave",
			in: "Spektrum gelombang",
			vi: "Phổ sóng âm"
		},
		"沿歌词底部排列波峰": {
			"zh-TW": "沿歌詞底部排列波峰",
			en: "Peaks line the bottom of the text",
			in: "Puncak gelombang berjajar di bawah teks",
			vi: "Các đỉnh sóng xếp dọc đáy chữ"
		},
		"票根": {
			"zh-TW": "票根",
			en: "Ticket stub",
			in: "Tunggul tiket",
			vi: "Cuống vé"
		},
		"双侧半圆缺口和检票虚线": {
			"zh-TW": "雙側半圓缺口和檢票虛線",
			en: "Semicircular notches on both sides and a dashed tear line",
			in: "Cekungan setengah lingkaran di kedua sisi dan garis putus-putus",
			vi: "Hai khuyết bán nguyệt hai bên và đường xé nét đứt"
		},
		"撕边纸": {
			"zh-TW": "撕邊紙",
			en: "Torn receipt",
			in: "Struk robek",
			vi: "Hóa đơn xé"
		},
		"纸条底边带细锯齿": {
			"zh-TW": "紙條底邊帶細鋸齒",
			en: "Fine zigzag along the bottom edge",
			in: "Tepi bawah bergerigi halus",
			vi: "Mép dưới có răng cưa nhỏ"
		},
		"燕尾旗": {
			"zh-TW": "燕尾旗",
			en: "Swallowtail ribbon",
			in: "Pita ekor walet",
			vi: "Ruy băng đuôi én"
		},
		"消息末端剪出燕尾缺口": {
			"zh-TW": "訊息末端剪出燕尾缺口",
			en: "A swallowtail notch cut at the message end",
			in: "Takik ekor walet di ujung pesan",
			vi: "Khuyết đuôi én cắt ở cuối tin nhắn"
		},
		"索引页": {
			"zh-TW": "索引頁",
			en: "Index tab",
			in: "Tab indeks",
			vi: "Thẻ mục lục"
		},
		"页顶带凸起的分类页签": {
			"zh-TW": "頁頂帶凸起的分類頁籤",
			en: "A raised category tab at the top",
			in: "Tab kategori menonjol di atas",
			vi: "Thẻ phân loại nhô lên ở đầu"
		},
		"叠印卡": {
			"zh-TW": "疊印卡",
			en: "Stacked print",
			in: "Kartu bertumpuk",
			vi: "Thẻ in chồng"
		},
		"错位叠放的双色卡面": {
			"zh-TW": "錯位疊放的雙色卡面",
			en: "Two offset colour cards stacked",
			in: "Dua kartu warna bertumpuk bergeser",
			vi: "Hai thẻ màu xếp lệch chồng lên nhau"
		},
		"电路引线": {
			"zh-TW": "電路引線",
			en: "Circuit lead",
			in: "Jalur sirkuit",
			vi: "Mạch dẫn"
		},
		"双焊点之间的阶梯走线": {
			"zh-TW": "雙焊點之間的階梯走線",
			en: "Stepped trace between two solder points",
			in: "Jalur bertingkat antara dua titik solder",
			vi: "Đường mạch bậc thang giữa hai điểm hàn"
		},
		"彗尾引导": {
			"zh-TW": "彗尾引導",
			en: "Comet tail",
			in: "Ekor komet",
			vi: "Đuôi sao chổi"
		},
		"三道渐短的尾迹汇向星点": {
			"zh-TW": "三道漸短的尾跡匯向星點",
			en: "Three shortening trails converge on a star point",
			in: "Tiga jejak makin pendek menuju satu titik bintang",
			vi: "Ba vệt đuôi ngắn dần hội tụ về một ngôi sao"
		},
		"唱针引导": {
			"zh-TW": "唱針引導",
			en: "Stylus lead",
			in: "Jarum pemutar",
			vi: "Kim máy hát"
		},
		"从转轴伸出的唱针靠向文字": {
			"zh-TW": "從轉軸伸出的唱針靠向文字",
			en: "A stylus reaches from its pivot toward the text",
			in: "Jarum berangkat dari porosnya menuju teks",
			vi: "Kim quay từ trục vươn tới chữ"
		},
		"针脚": {
			"zh-TW": "針腳",
			en: "Stitching",
			in: "Jahitan",
			vi: "Mũi khâu"
		},
		"上下边沿的斜针脚": {
			"zh-TW": "上下邊沿的斜針腳",
			en: "Diagonal stitches along top and bottom edges",
			in: "Jahitan miring di tepi atas dan bawah",
			vi: "Các mũi khâu chéo ở mép trên và dưới"
		},
		"五线谱": {
			"zh-TW": "五線譜",
			en: "Music staff",
			in: "Paranada",
			vi: "Khuông nhạc"
		},
		"歌词下方的谱线和音符": {
			"zh-TW": "歌詞下方的譜線和音符",
			en: "Staff lines and notes beneath the text",
			in: "Garis paranada dan not di bawah teks",
			vi: "Dòng khuông nhạc và nốt nhạc dưới chữ"
		},
		"标尺": {
			"zh-TW": "標尺",
			en: "Ruler",
			in: "Penggaris",
			vi: "Thước kẻ"
		},
		"长短刻度标出句子的宽度": {
			"zh-TW": "長短刻度標出句子的寬度",
			en: "Long and short ticks measure the line width",
			in: "Tanda panjang-pendek mengukur lebar baris",
			vi: "Vạch dài ngắn đo độ rộng câu"
		},
		"双股线": {
			"zh-TW": "雙股線",
			en: "Braided line",
			in: "Garis anyam",
			vi: "Đường đan"
		},
		"两道交错的曲线托住文字": {
			"zh-TW": "兩道交錯的曲線托住文字",
			en: "Two intertwined curves cradle the text",
			in: "Dua kurva terjalin menopang teks",
			vi: "Hai đường cong đan nhau đỡ chữ"
		},
		"点划电报": {
			"zh-TW": "點劃電報",
			en: "Morse code",
			in: "Telegraf Morse",
			vi: "Điện báo Morse"
		},
		"交替的圆点和短划组成底纹": {
			"zh-TW": "交替的圓點和短劃組成底紋",
			en: "Alternating dots and dashes form the pattern",
			in: "Titik dan garis bergantian membentuk pola",
			vi: "Chấm và gạch xen kẽ tạo hoa văn"
		},
		"邮票": {
			"zh-TW": "郵票",
			en: "Postage stamp",
			in: "Perangko",
			vi: "Tem thư"
		},
		"四边带齿孔的邮票轮廓": {
			"zh-TW": "四邊帶齒孔的郵票輪廓",
			en: "A stamp outline with perforated edges",
			in: "Bingkai perangko dengan tepi bergerigi",
			vi: "Đường viền tem với mép răng cưa"
		},
		"书签": {
			"zh-TW": "書籤",
			en: "Bookmark",
			in: "Pembatas buku",
			vi: "Đánh dấu trang"
		},
		"侧边垂下一截双色书签": {
			"zh-TW": "側邊垂下一截雙色書籤",
			en: "A two-tone bookmark hangs from the side",
			in: "Pembatas buku dua warna menggantung di samping",
			vi: "Một thẻ đánh dấu hai màu buông bên cạnh"
		},
		"胶片": {
			"zh-TW": "膠片",
			en: "Film strip",
			in: "Strip film",
			vi: "Dải phim"
		},
		"双边方形片孔": {
			"zh-TW": "雙邊方形片孔",
			en: "Square sprocket holes along both sides",
			in: "Lubang persegi di kedua sisi",
			vi: "Lỗ vuông ở hai bên"
		},
		"卷轴": {
			"zh-TW": "卷軸",
			en: "Scroll",
			in: "Gulungan",
			vi: "Cuộn giấy"
		},
		"两端卷起的纸轴": {
			"zh-TW": "兩端捲起的紙軸",
			en: "Paper rolled up at both ends",
			in: "Kertas tergulung di kedua ujung",
			vi: "Giấy cuộn ở hai đầu"
		},
		"云笺": {
			"zh-TW": "雲箋",
			en: "Cloud note",
			in: "Catatan awan",
			vi: "Mây giấy"
		},
		"上下边缘柔软起伏": {
			"zh-TW": "上下邊緣柔軟起伏",
			en: "Softly wavy top and bottom edges",
			in: "Tepi atas dan bawah bergelombang lembut",
			vi: "Mép trên dưới gợn sóng mềm"
		},
		"信封": {
			"zh-TW": "信封",
			en: "Envelope",
			in: "Amplop",
			vi: "Phong bì"
		},
		"封口折线落在卡片两角": {
			"zh-TW": "封口折線落在卡片兩角",
			en: "Flap fold lines land on the two corners",
			in: "Garis lipatan tutup jatuh di dua sudut",
			vi: "Nếp gấp nắp đáp xuống hai góc"
		},
		"遮阳篷": {
			"zh-TW": "遮陽篷",
			en: "Awning",
			in: "Kanopi",
			vi: "Mái hiên"
		},
		"顶部带条纹与扇贝边的短篷": {
			"zh-TW": "頂部帶條紋與扇貝邊的短篷",
			en: "A short striped awning with scalloped edge on top",
			in: "Kanopi pendek bergaris dengan tepi bergelombang di atas",
			vi: "Mái hiên ngắn sọc với mép vỏ sò ở trên"
		},
		"待播": {
			"zh-TW": "待播",
			en: "Up next",
			in: "Antrean",
			vi: "Hàng chờ"
		},
		"播放中": {
			"zh-TW": "播放中",
			en: "Playing",
			in: "Sedang diputar",
			vi: "Đang phát"
		},
		"未知歌手": {
			"zh-TW": "未知歌手",
			en: "Unknown artist",
			in: "Artis tidak dikenal",
			vi: "Nghệ sĩ chưa rõ"
		},
		"发消息…": {
			"zh-TW": "發訊息…",
			en: "Type a message…",
			in: "Kirim pesan…",
			vi: "Nhắn tin…"
		},
		"你撤回了一条消息": {
			"zh-TW": "你撤回了一則訊息",
			en: "You unsent a message",
			in: "Anda menarik kembali sebuah pesan",
			vi: "Bạn đã thu hồi một tin nhắn"
		},
		"对方撤回了一条消息": {
			"zh-TW": "對方撤回了一則訊息",
			en: "They unsent a message",
			in: "Lawan bicara menarik kembali sebuah pesan",
			vi: "Đối phương đã thu hồi một tin nhắn"
		},
		"话语输入": {
			"zh-TW": "話語輸入",
			en: "Huayu message input",
			in: "Masukan pesan Huayu",
			vi: "Ô nhập tin nhắn Huayu"
		},
		"条": {
			"zh-TW": "條",
			en: "messages",
			in: "pesan",
			vi: "tin nhắn"
		},
		"字": {
			"zh-TW": "字",
			en: "chars",
			in: "karakter",
			vi: "ký tự"
		},
		"秒": {
			"zh-TW": "秒",
			en: "s",
			in: "dtk",
			vi: "giây"
		},
		"话语渲染失败；请检查浏览器是否支持 Canvas 2D。": {
			"zh-TW": "話語渲染失敗；請檢查瀏覽器是否支援 Canvas 2D。",
			en: "Huayu failed to render; check that this browser supports Canvas 2D.",
			in: "Huayu gagal dirender; periksa apakah peramban ini mendukung Canvas 2D.",
			vi: "Huayu không hiển thị được; hãy kiểm tra trình duyệt có hỗ trợ Canvas 2D không."
		}
	};
	const normalizeLocale = (locale) => {
		const raw = String(locale ?? "").replace(/_/g, "-").toLowerCase();
		if (raw === "zh-tw" || raw === "zh-hk" || raw === "zh-mo" || raw.includes("hant")) return "zh-TW";
		if (raw === "zh-cn" || raw === "zh" || raw.startsWith("zh-")) return "zh-CN";
		if (raw === "in" || raw === "id" || raw.startsWith("id-")) return "in";
		if (raw === "vi" || raw.startsWith("vi-")) return "vi";
		return "en";
	};
	/** 中文原文 → 当前语言；缺译时英文兜底；未知键原样返回。 */
	const translate = (text, locale) => {
		const key = normalizeLocale(locale);
		if (key === "zh-CN") return String(text);
		const entry = STRINGS[text];
		return entry?.[key] ?? entry?.en ?? String(text);
	};
	/** 把 {name} 占位符替换成值（值不再次翻译）。 */
	const format = (text, locale, values = {}) => translate(text, locale).replace(/\{(\w+)\}/g, (whole, name) => Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : whole);
	/** 给 Folia schema / label 用的五语标签。 */
	const labelOf = (text) => ({
		"zh-CN": String(text),
		"zh-TW": STRINGS[text]?.["zh-TW"] ?? String(text),
		en: STRINGS[text]?.en ?? String(text),
		in: STRINGS[text]?.in ?? STRINGS[text]?.en ?? String(text),
		vi: STRINGS[text]?.vi ?? STRINGS[text]?.en ?? String(text)
	});

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/huayu/settings.mjs
/**
	* 话语的 Folium 设置 schema、上游默认值与 normalize / optionsOf。
	*
	* 所有默认值、范围、步进、枚举与 normalize 规则照抄 Zilux2 v1.3.18 的 huayuSettings.ts
	* （DEFAULT_HUAYU_SETTINGS 与 normalize，含 readBool / readNumber / readInt / readImage 的兜底差异）。
	* 唯一新增字段是 Folia 专用的 transparentBackground：打开时 optionsOf 会把 bgMode 强制映射为 'off'。
	* 本模块不读也不写 localStorage。
	*/
	/** 上游 HUAYU_SHAPES：[id, 名称文案键, 说明文案键]，顺序与上游一致。 */
	const SHAPES = [
		[
			"bubble",
			"对话气泡",
			"尾尖朝向头像"
		],
		[
			"pill",
			"胶囊",
			"两端圆润，无尾尖"
		],
		[
			"card",
			"切角卡片",
			"朝外的一角斜切"
		],
		[
			"underline",
			"下划线",
			"文字下方一条细线，以圆点收尾"
		],
		[
			"rail",
			"侧边线",
			"在发言侧竖线旁排字"
		],
		[
			"elbow",
			"折线引导",
			"从头像旁折向歌词下方"
		],
		[
			"orbit",
			"弧线引导",
			"一条弧线牵引到歌词起点"
		],
		[
			"route",
			"站点引导",
			"沿虚线串联起点、转折和终点"
		],
		[
			"brackets",
			"取景框",
			"用四角短线围出歌词区域"
		],
		[
			"wave",
			"声波谱",
			"沿歌词底部排列波峰"
		],
		[
			"ticket",
			"票根",
			"双侧半圆缺口和检票虚线"
		],
		[
			"receipt",
			"撕边纸",
			"纸条底边带细锯齿"
		],
		[
			"ribbon",
			"燕尾旗",
			"消息末端剪出燕尾缺口"
		],
		[
			"tab",
			"索引页",
			"页顶带凸起的分类页签"
		],
		[
			"stack",
			"叠印卡",
			"错位叠放的双色卡面"
		],
		[
			"circuit",
			"电路引线",
			"双焊点之间的阶梯走线"
		],
		[
			"comet",
			"彗尾引导",
			"三道渐短的尾迹汇向星点"
		],
		[
			"needle",
			"唱针引导",
			"从转轴伸出的唱针靠向文字"
		],
		[
			"stitch",
			"针脚",
			"上下边沿的斜针脚"
		],
		[
			"staff",
			"五线谱",
			"歌词下方的谱线和音符"
		],
		[
			"ruler",
			"标尺",
			"长短刻度标出句子的宽度"
		],
		[
			"braid",
			"双股线",
			"两道交错的曲线托住文字"
		],
		[
			"morse",
			"点划电报",
			"交替的圆点和短划组成底纹"
		],
		[
			"postage",
			"邮票",
			"四边带齿孔的邮票轮廓"
		],
		[
			"bookmark",
			"书签",
			"侧边垂下一截双色书签"
		],
		[
			"film",
			"胶片",
			"双边方形片孔"
		],
		[
			"scroll",
			"卷轴",
			"两端卷起的纸轴"
		],
		[
			"cloud",
			"云笺",
			"上下边缘柔软起伏"
		],
		[
			"folder",
			"信封",
			"封口折线落在卡片两角"
		],
		[
			"awning",
			"遮阳篷",
			"顶部带条纹与扇贝边的短篷"
		]
	];
	const SHAPE_IDS = SHAPES.map(([id]) => id);
	/** 上游 HUAYU_STYLES / HUAYU_ENTERS / HUAYU_EXITS / HUAYU_AVATAR_SHAPES / HUAYU_BACKDROPS。 */
	const STYLES = [
		[
			"auto",
			"随曲",
			"按封面主色抽一套配色：收信是极浅纸色、发信是同色压深一档"
		],
		[
			"jelly",
			"海蓝",
			"石墨灰收信，海蓝色发信"
		],
		[
			"cream",
			"奶霜",
			"暖白收信，杏色发信"
		],
		[
			"ink",
			"黑莓",
			"深灰紫收信，莓紫色发信"
		]
	];
	const ENTERS = [
		[
			"auto",
			"混合",
			"随消息切换弹性动作"
		],
		[
			"hop",
			"跳豆",
			"起跳后压扁回弹"
		],
		[
			"stretch",
			"拉糖",
			"从头像一侧横向拉开"
		],
		[
			"swing",
			"摇铃",
			"绕气泡尾巴摆动落位"
		]
	];
	const EXITS = [[
		"gentle",
		"软收",
		"沿原轨迹缓缓收拢"
	], [
		"snappy",
		"脆收",
		"沿原轨迹快速收拢"
	]];
	const AVATAR_SHAPES = [[
		"circle",
		"圆形",
		"默认的圆头像"
	], [
		"squircle",
		"圆角方",
		"四角收拢的方块，更像聊天软件里的头像"
	]];
	const BACKDROPS = [[
		"cover",
		"封面",
		"把当前歌曲封面放大铺满整块背景，上面压一层很淡的亮场蒙版"
	], [
		"off",
		"关闭",
		"不画任何背景，直接透明底 —— 页面自己的底色/壁纸会透出来"
	]];
	const SIDE_MODES = [
		["random", "随机"],
		["alternate", "交替"],
		["left", "全左"],
		["right", "全右"]
	];
	/** 上游 DEFAULT_HUAYU_SETTINGS 的 56 个字段（不含 Folia 的 transparentBackground）。 */
	const UPSTREAM_DEFAULTS = Object.freeze({
		chatWindow: true,
		cameraStrength: 1,
		cameraZoom: 0,
		cameraZoomSpeed: 2.25,
		showContacts: true,
		railScale: .9,
		switchGapSec: 2,
		autoSwitchChat: true,
		switchMs: 320,
		fontScale: 1,
		visibleCount: 6,
		baseRatio: .755,
		widthRatio: .56,
		radius: 1,
		sideMode: "random",
		bubbleAlpha: 1,
		unlitOpacity: .4,
		glow: 1,
		showTranslation: true,
		showTicks: true,
		showTime: true,
		showAvatar: true,
		showTyping: true,
		splitWords: true,
		splitChars: 6,
		splitChance: .75,
		quoteChance: .34,
		revokeChance: .12,
		revokeMs: 340,
		showComposer: true,
		draftTyping: true,
		sendGrowMs: 260,
		enterMs: 700,
		enterRise: 2,
		enterDrift: 3,
		overshoot: 2.2,
		elasticity: .88,
		enterElastic: .74,
		popDepth: .5,
		swayAngle: 12,
		swaySpeed: .55,
		riseSpeed: 13,
		randomShapes: true,
		shapeChance: 100,
		shapePool: [
			"underline",
			"rail",
			"elbow",
			"orbit",
			"route",
			"brackets",
			"wave"
		],
		shape: "bubble",
		bubbleStyle: "auto",
		enter: "auto",
		exit: "gentle",
		tilt: 1,
		avatarLeftText: "话",
		avatarRightText: "语",
		avatarLeftImage: "",
		avatarRightImage: "",
		avatarShape: "circle",
		bgMode: "off"
	});
	const SHAPE_POOL_DEFAULT = UPSTREAM_DEFAULTS.shapePool.join(",");
	/** 数字项：label / hint 是 i18n 键；min/max/step 与上游 normalize 完全一致；format 只影响面板显示。 */
	const SLIDERS = {
		fontScale: {
			label: "字号",
			hint: "整个气泡、头像、行距一起缩放；画面越大越建议调低",
			min: .7,
			max: 1.7,
			step: .02,
			format: "x",
			digits: 2
		},
		visibleCount: {
			label: "同屏条数",
			hint: "画面上最多同时留几条消息，更早的已经淡出、不再排版",
			min: 3,
			max: 14,
			step: 1,
			format: "count",
			unit: "条",
			digits: 0
		},
		baseRatio: {
			label: "落点高度",
			hint: "最新一条消息底边落在画面的高度比例；1 = 贴底，0.5 = 居中",
			min: .45,
			max: .92,
			step: .01,
			format: "percent",
			digits: 1
		},
		widthRatio: {
			label: "气泡宽度",
			hint: "气泡最宽能占画面宽度的比例，长句会在这里面折行",
			min: .3,
			max: .82,
			step: .01,
			format: "percent",
			digits: 0
		},
		radius: {
			label: "圆角",
			hint: "1 = 圆润气泡；0.2 接近方角，适合更「终端」的观感",
			min: .15,
			max: 1.3,
			step: .05,
			format: "x",
			digits: 2
		},
		quoteChance: {
			label: "引用概率",
			hint: "一条消息把上一条（另一个人）的话引在气泡顶上的概率，任何气泡样式都可能触发，0 = 关",
			min: 0,
			max: 1,
			step: .02,
			format: "percent",
			digits: 0
		},
		splitChars: {
			label: "拆词字数",
			hint: "一句歌词超过这么多字就切段，切出来的几段是同一个人连着发的",
			min: 4,
			max: 20,
			step: 1,
			format: "count",
			unit: "字",
			digits: 0
		},
		splitChance: {
			label: "拆句概率",
			hint: "只有这个比例的长句会被切开，其余照常整句发出来；同一首歌切的位置是固定的",
			min: 0,
			max: 1,
			step: .05,
			format: "percent",
			digits: 0
		},
		railScale: {
			label: "会话栏宽度",
			hint: "左侧联系人栏的宽度倍数；1 = 默认，屏幕窄时会自动收起",
			min: .7,
			max: 1.6,
			step: .05,
			format: "x",
			digits: 2
		},
		switchGapSec: {
			label: "切换停顿",
			hint: "自动切换会话前，唱词至少停顿多少秒（保留参数，当前引擎未实现自动切换）",
			min: 2,
			max: 20,
			step: 1,
			format: "sec",
			digits: 0
		},
		switchMs: {
			label: "切换过渡",
			hint: "会话切换时旧消息退场、新会话进场的交叉时长，毫秒（保留参数，当前引擎未实现自动切换）",
			min: 140,
			max: 900,
			step: 10,
			format: "ms",
			digits: 0
		},
		sendGrowMs: {
			label: "发送撑开",
			hint: "自己发出一条消息时，长卷被撑开、镜头跟上所用的时间，毫秒",
			min: 80,
			max: 700,
			step: 10,
			format: "ms",
			digits: 0
		},
		bubbleAlpha: {
			label: "气泡浓度",
			hint: "气泡底色有多实；调低更像半透明浮层",
			min: .25,
			max: 1,
			step: .01,
			format: "percent",
			digits: 0
		},
		unlitOpacity: {
			label: "未唱字亮度",
			hint: "还没唱到的字压多暗；调高能预读下半句",
			min: .1,
			max: .75,
			step: .01,
			format: "percent",
			digits: 0
		},
		glow: {
			label: "辉光强度",
			hint: "正在唱的字与气泡高光的光晕；0 = 完全关掉",
			min: 0,
			max: 2,
			step: .05,
			format: "x",
			digits: 2
		},
		tilt: {
			label: "气泡倾角",
			hint: "围绕气泡尾部轻微倾斜，0 为水平",
			min: 0,
			max: 2,
			step: .05,
			format: "x",
			digits: 2
		},
		revokeMs: {
			label: "撤回时长",
			hint: "被撤回的气泡收成一行小字所用的时间，毫秒",
			min: 120,
			max: 900,
			step: 10,
			format: "ms",
			digits: 0
		},
		revokeChance: {
			label: "撤回概率",
			hint: "每出现一句新歌词，前面已经唱过的句子按这个概率撤回成一行小字「撤回了一条消息」；0 = 关",
			min: 0,
			max: 1,
			step: .02,
			format: "percent",
			digits: 0
		},
		shapeChance: {
			label: "整体触发概率（%）",
			hint: "每句先按此概率决定是否随机，未触发时使用固定形状。",
			min: 0,
			max: 100,
			step: 1,
			format: "percent100",
			digits: 0
		},
		cameraStrength: {
			label: "镜头跟随",
			hint: "自由跟随机位：随最新一条消息缓缓平移、带轻微手持倾角；0 为固定镜头",
			min: 0,
			max: 1,
			step: .05,
			format: "x",
			digits: 2
		},
		cameraZoom: {
			label: "镜头推近",
			hint: "把镜头拉近到「正在唱的这句」：0 = 平视不缩放，1 = 这句撑满画面（约 2 倍），中途换句是缓缓横摇过去",
			min: 0,
			max: 1,
			step: .02,
			format: "percent",
			digits: 0
		},
		cameraZoomSpeed: {
			label: "推近速度",
			hint: "镜头摇向下一句、并贴近它的快慢：0.15 = 极慢的长镜头，1 = 默认，3 = 几乎立刻到位",
			min: .15,
			max: 3,
			step: .05,
			format: "x",
			digits: 2
		},
		enterMs: {
			label: "入场时长",
			hint: "一条消息从出现到落位的时间，毫秒",
			min: 100,
			max: 700,
			step: 10,
			format: "ms",
			digits: 0
		},
		enterRise: {
			label: "上浮距离",
			hint: "入场时从下方多少倍字号处漂上来；0 = 原地淡入",
			min: 0,
			max: 3,
			step: .05,
			format: "x",
			digits: 2
		},
		enterDrift: {
			label: "滑入距离",
			hint: "入场时朝自己那一侧横向滑入的距离，按字号倍数",
			min: 0,
			max: 3,
			step: .05,
			format: "x",
			digits: 2
		},
		overshoot: {
			label: "入场行程",
			hint: "入场时走得远不远：0 = 几乎原地淡入，越大从越远处滑到落点",
			min: 0,
			max: 2.2,
			step: .02,
			format: "x",
			digits: 2
		},
		elasticity: {
			label: "弹出弹性",
			hint: "落位后收尾的弹簧感：0 = 一次到位不晃，1 = 默认，2 = 明显回弹两三次",
			min: 0,
			max: 2,
			step: .02,
			format: "x",
			digits: 2
		},
		enterElastic: {
			label: "入场弹性",
			hint: "入场这段行程的弹性：0 = 直线滑到位，1 = 默认轻回弹，2 = 被拽过落点再弹回来",
			min: 0,
			max: 2,
			step: .02,
			format: "x",
			digits: 2
		},
		popDepth: {
			label: "鼓起幅度",
			hint: "入场时体积从多小鼓到满：0 = 不缩放直接淡入，0.5 = 从一半大小鼓起来",
			min: 0,
			max: .5,
			step: .01,
			format: "percent",
			digits: 0
		},
		swayAngle: {
			label: "晃动角度",
			hint: "气泡吊在头像上摆出去的最大角度（度）：0 = 不晃，12 = 甩得很明显",
			min: 0,
			max: 12,
			step: .1,
			format: "deg",
			digits: 1
		},
		swaySpeed: {
			label: "晃动快慢",
			hint: "摆动频率倍数：1 = 约 0.31 秒一个来回，大于 1 更快更碎",
			min: .4,
			max: 2.2,
			step: .05,
			format: "x",
			digits: 2
		},
		riseSpeed: {
			label: "滚动速度",
			hint: "镜头滚到新消息的跟手程度，越大越紧跟；文字本身不再被顶上去",
			min: 4,
			max: 28,
			step: .5,
			format: "x",
			digits: 1
		}
	};
	/** 布尔项。 */
	const TOGGLES = {
		transparentBackground: {
			label: "透明背景 · 透出 Folia 自己的背景",
			hint: "打开后强制把背景设为「关闭」：不画封面底，舞台不铺任何底色，只保留气泡、头像、文字、会话栏与输入条，露出 Folia 自己的背景。关闭后由「背景」项决定显示封面还是透明。"
		},
		chatWindow: {
			label: "会话窗口",
			hint: "显示会话标题、消息计数和播放进度"
		},
		showContacts: {
			label: "待播列表",
			hint: "左侧那列待播歌曲（当前播放前 5 首 + 之后全部），点一行就切过去；关掉后画面只剩对话，也可以直接点左上角「待播」标题收起"
		},
		autoSwitchChat: {
			label: "自动切换会话",
			hint: "上游 1.3.18 为聊天窗口自动切换预留的开关；当前舞台仍按歌词时间轴连续播放，需手动点待播列表切歌。"
		},
		showComposer: {
			label: "输入框",
			hint: "底部那条聊天输入条，可以直接打字发消息；关掉后底部整条让给画面，最新一句往下沉"
		},
		draftTyping: {
			label: "草稿打字",
			hint: "下一句歌词在输入框里逐字敲出来；关掉就整句直接显现"
		},
		splitWords: {
			label: "拆词",
			hint: "长句按字数切成几条短消息连发，像聊天时一句一句往外冒，而不是一整段砸下来"
		},
		randomShapes: {
			label: "逐句随机形状",
			hint: "设置整体概率，并选择参与抽取的形状。"
		},
		showTranslation: {
			label: "显示译文",
			hint: "歌词译文作为气泡内下方小字；没有译文时只是空白"
		},
		showTicks: {
			label: "已读双勾",
			hint: "右侧消息唱完后在右下角浮出两个小勾"
		},
		showTime: {
			label: "时间戳",
			hint: "气泡右下角标出这句歌词的时间（与双勾同一行）"
		},
		showAvatar: {
			label: "头像",
			hint: "左「话」右「语」的圆头像；关掉后气泡直接贴边距"
		},
		showTyping: {
			label: "正在输入",
			hint: "句间空档在下一句那一侧冒三点跳动"
		}
	};
	/** 枚举 / 多选 / 文本项。options 每项 [值, 名称文案键, 说明文案键?]。 */
	const CHOICES = {
		sideMode: {
			label: "分侧方式",
			hint: "随机 = 按「歌 + 行号」定死左右（每次进入都一样）；交替 = 严格一左一右；全左/全右 = 单侧流水",
			options: SIDE_MODES
		},
		bgMode: {
			label: "背景",
			hint: "封面 = 当前歌曲封面放大铺满；关闭 = 透明底，露出页面自己的背景。透明背景打开时此项被强制为关闭。",
			options: BACKDROPS
		},
		shape: {
			label: "消息形状",
			hint: "线条样式只画文字和线条，可搭配任意配色。",
			options: SHAPES
		},
		bubbleStyle: {
			label: "气泡外观",
			hint: "自动 = 按封面主色现算一套配色，同一首歌固定；没有封面主色时用主题强调色",
			options: STYLES
		},
		enter: {
			label: "入场动画",
			hint: "每条新消息各自入场；自动 = 按「歌 + 行号」抽一种，同一首歌固定",
			options: ENTERS
		},
		exit: {
			label: "出场动画",
			hint: "消息退出时沿入场轨迹反向收拢，可选两种收尾速度",
			options: EXITS
		},
		avatarShape: {
			label: "头像外框",
			hint: "圆形是默认；圆角方更像聊天软件里的方形头像",
			options: AVATAR_SHAPES
		}
	};
	/** 文本 / 图片项。 */
	const TEXTS = {
		shapePool: {
			label: "参与随机的形状（可多选）",
			hint: "连续缺席 6 句后，下次抽取权重升至 2 倍；之后每缺席一句再加 1 倍，出现即恢复。全部取消时使用固定形状。",
			kind: "shapePool"
		},
		avatarLeftText: {
			label: "左侧头像字",
			hint: "最多 2 个字；留空回到默认的「话」",
			kind: "avatarText",
			side: "left"
		},
		avatarRightText: {
			label: "右侧头像字",
			hint: "最多 2 个字；留空回到默认的「语」",
			kind: "avatarText",
			side: "right"
		},
		avatarLeftImage: {
			label: "左侧头像图片",
			hint: "设了图片就替代渐变底色显示图片（自动铺满裁切，不变形）；仅接受 900 KB 以内的 data:image/ 数据。",
			kind: "image",
			side: "left"
		},
		avatarRightImage: {
			label: "右侧头像图片",
			hint: "设了图片就替代渐变底色显示图片（自动铺满裁切，不变形）；仅接受 900 KB 以内的 data:image/ 数据。",
			kind: "image",
			side: "right"
		}
	};
	/** 面板页签与每页的键（顺序即上游面板的排列，另补三个上游设置里保留、面板没画出的自动切换项）。 */
	const TABS = [
		{
			id: "layout",
			title: "布局",
			keys: [
				"fontScale",
				"visibleCount",
				"baseRatio",
				"widthRatio",
				"radius",
				"sideMode",
				"quoteChance",
				"splitWords",
				"splitChars",
				"splitChance"
			]
		},
		{
			id: "chat",
			title: "界面",
			keys: [
				"chatWindow",
				"showContacts",
				"railScale",
				"autoSwitchChat",
				"switchGapSec",
				"switchMs",
				"showComposer",
				"draftTyping"
			]
		},
		{
			id: "look",
			title: "外观",
			keys: [
				"bgMode",
				"shape",
				"randomShapes",
				"shapeChance",
				"shapePool",
				"bubbleStyle",
				"bubbleAlpha",
				"unlitOpacity",
				"glow",
				"tilt",
				"sendGrowMs",
				"revokeMs",
				"revokeChance",
				"showTranslation",
				"showTicks",
				"showTime",
				"showAvatar"
			]
		},
		{
			id: "avatar",
			title: "头像",
			keys: [
				"avatarShape",
				"avatarLeftText",
				"avatarRightText",
				"avatarLeftImage",
				"avatarRightImage"
			]
		},
		{
			id: "motion",
			title: "动效",
			keys: [
				"enter",
				"exit",
				"cameraStrength",
				"cameraZoom",
				"cameraZoomSpeed",
				"enterMs",
				"enterRise",
				"enterDrift",
				"overshoot",
				"elasticity",
				"enterElastic",
				"popDepth",
				"swayAngle",
				"swaySpeed",
				"riseSpeed",
				"showTyping"
			]
		}
	];
	const GROUP_OF = (() => {
		const map = { transparentBackground: "背景" };
		for (const tab of TABS) for (const key of tab.keys) map[key] = tab.title;
		return map;
	})();
	/** 面板显示格式：毫秒 / 秒 / 百分比 / 倍数 / 度 / 数量。 */
	const formatSlider = (key, value, t) => {
		const meta = SLIDERS[key];
		if (!meta) return String(value);
		const n = Number(value);
		if (!Number.isFinite(n)) return String(value);
		const digits = meta.digits ?? 2;
		switch (meta.format) {
			case "x": return `${n.toFixed(digits)}×`;
			case "percent": return `${(n * 100).toFixed(digits)}%`;
			case "percent100": return `${n.toFixed(digits)}%`;
			case "ms": return `${Math.round(n)} ms`;
			case "sec": return `${n.toFixed(digits)} ${t("秒")}`;
			case "deg": return `${n.toFixed(digits)}°`;
			case "count": return `${Math.round(n)} ${t(meta.unit ?? "条")}`;
			default: return n.toFixed(digits);
		}
	};
	const optionLabels = (options) => options.map(([value, label]) => ({
		value,
		label: labelOf(label)
	}));
	const numberField = (key, meta) => ({
		key,
		type: "number",
		label: labelOf(meta.label),
		group: labelOf(GROUP_OF[key]),
		description: labelOf(meta.hint),
		min: meta.min,
		max: meta.max,
		step: meta.step,
		defaultValue: UPSTREAM_DEFAULTS[key]
	});
	const boolField = (key, meta, fallback) => ({
		key,
		type: "boolean",
		label: labelOf(meta.label),
		group: labelOf(GROUP_OF[key]),
		description: labelOf(meta.hint),
		defaultValue: fallback
	});
	const selectField = (key, meta) => ({
		key,
		type: "select",
		label: labelOf(meta.label),
		group: labelOf(GROUP_OF[key]),
		description: labelOf(meta.hint),
		options: optionLabels(meta.options),
		defaultValue: UPSTREAM_DEFAULTS[key]
	});
	const textField = (key, meta, fallback, placeholder) => ({
		key,
		type: "text",
		label: labelOf(meta.label),
		group: labelOf(GROUP_OF[key]),
		description: labelOf(meta.hint),
		defaultValue: fallback,
		...placeholder ? { placeholder } : {}
	});
	/** Folia schema：57 项（上游 56 项 + transparentBackground）。默认值与上游对齐。 */
	const SETTINGS = [boolField("transparentBackground", TOGGLES.transparentBackground, true), ...TABS.flatMap((tab) => tab.keys.map((key) => {
		if (SLIDERS[key]) return numberField(key, SLIDERS[key]);
		if (TOGGLES[key]) return boolField(key, TOGGLES[key], UPSTREAM_DEFAULTS[key]);
		if (CHOICES[key]) return selectField(key, CHOICES[key]);
		if (key === "shapePool") return textField(key, TEXTS[key], SHAPE_POOL_DEFAULT, "underline,rail,elbow,orbit,route,brackets,wave");
		if (key === "avatarLeftText") return textField(key, TEXTS[key], UPSTREAM_DEFAULTS.avatarLeftText, "话");
		if (key === "avatarRightText") return textField(key, TEXTS[key], UPSTREAM_DEFAULTS.avatarRightText, "语");
		if (key === "avatarLeftImage" || key === "avatarRightImage") return textField(key, TEXTS[key], "", "data:image/…");
		throw new Error(`huayu settings: unknown key ${key}`);
	}))];
	/** 从 schema 派生、供 Folia 上下文与测试使用的默认值（transparentBackground=true，shapePool 为逗号文本）。 */
	const DEFAULTS = Object.freeze(Object.fromEntries(SETTINGS.map((field) => [field.key, field.defaultValue])));
	/** 测试 / 校验用：面板总键数（57）与 schema 键的对应关系。 */
	const PANEL_KEYS = ["transparentBackground", ...TABS.flatMap((tab) => tab.keys)];
	const clamp = (value, min, max) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
	const readNumber = (value, fallback, min, max) => typeof value === "number" && Number.isFinite(value) ? clamp(value, min, max) : fallback;
	const readInt = (value, fallback, min, max) => Math.round(readNumber(value, fallback, min, max));
	const readBool = (value, fallback) => typeof value === "boolean" ? value : fallback;
	const readOneOf = (value, allowed, fallback) => typeof value === "string" && allowed.includes(value) ? value : fallback;
	const readSideMode = (value, fallback) => value === "random" || value === "alternate" || value === "left" || value === "right" ? value : fallback;
	const readAvatarText = (value, fallback) => {
		if (typeof value !== "string") return fallback;
		const text = Array.from(value.trim()).slice(0, 2).join("");
		return text.length > 0 ? text : fallback;
	};
	/** 头像图片：只认 data URL，长度上限与上游一致（900 000 字符）。 */
	const readImage = (value) => {
		if (typeof value !== "string") return "";
		const text = value.trim();
		if (!text.startsWith("data:image/")) return "";
		return text.length > 9e5 ? "" : text;
	};
	/** Folia 的 shapePool 是逗号分隔的文本；normalize 也接受上游的数组和 shapeWeights。 */
	const readShapePool = (source) => {
		if (Array.isArray(source.shapePool)) return SHAPE_IDS.filter((id) => source.shapePool.includes(id));
		if (typeof source.shapePool === "string") {
			const wanted = new Set(source.shapePool.split(",").map((part) => part.trim()).filter(Boolean));
			return SHAPE_IDS.filter((id) => wanted.has(id));
		}
		return SHAPE_IDS.filter((id) => (source.shapeWeights?.[id] ?? 10) > 0);
	};
	/** 与上游 normalize 相同的兜底：注意 randomShapes 默认 false、shapeChance 默认 100、缺 shapePool 时全选 30 种。 */
	function normalize(input) {
		const fallback = UPSTREAM_DEFAULTS;
		const source = input && typeof input === "object" ? input : {};
		return {
			chatWindow: readBool(source.chatWindow, fallback.chatWindow),
			cameraStrength: readNumber(source.cameraStrength, fallback.cameraStrength, 0, 1),
			cameraZoom: readNumber(source.cameraZoom, fallback.cameraZoom, 0, 1),
			cameraZoomSpeed: readNumber(source.cameraZoomSpeed, fallback.cameraZoomSpeed, .15, 3),
			showContacts: readBool(source.showContacts, fallback.showContacts),
			railScale: readNumber(source.railScale, fallback.railScale, .7, 1.6),
			switchGapSec: readInt(source.switchGapSec, fallback.switchGapSec, 2, 20),
			autoSwitchChat: readBool(source.autoSwitchChat, fallback.autoSwitchChat),
			switchMs: readInt(source.switchMs, fallback.switchMs, 140, 900),
			fontScale: readNumber(source.fontScale, fallback.fontScale, .7, 1.7),
			visibleCount: readInt(source.visibleCount, fallback.visibleCount, 3, 14),
			baseRatio: readNumber(source.baseRatio, fallback.baseRatio, .45, .92),
			widthRatio: readNumber(source.widthRatio, fallback.widthRatio, .3, .82),
			radius: readNumber(source.radius, fallback.radius, .15, 1.3),
			sideMode: readSideMode(source.sideMode, fallback.sideMode),
			bubbleAlpha: readNumber(source.bubbleAlpha, fallback.bubbleAlpha, .25, 1),
			unlitOpacity: readNumber(source.unlitOpacity, fallback.unlitOpacity, .1, .75),
			glow: readNumber(source.glow, fallback.glow, 0, 2),
			showTranslation: readBool(source.showTranslation, fallback.showTranslation),
			showTicks: readBool(source.showTicks, fallback.showTicks),
			showTime: readBool(source.showTime, fallback.showTime),
			showAvatar: readBool(source.showAvatar, fallback.showAvatar),
			showTyping: readBool(source.showTyping, fallback.showTyping),
			splitWords: readBool(source.splitWords, fallback.splitWords),
			splitChars: readInt(source.splitChars, fallback.splitChars, 4, 20),
			splitChance: readNumber(source.splitChance, fallback.splitChance, 0, 1),
			quoteChance: readNumber(source.quoteChance, fallback.quoteChance, 0, 1),
			revokeChance: readNumber(source.revokeChance, fallback.revokeChance, 0, 1),
			revokeMs: readInt(source.revokeMs, fallback.revokeMs, 120, 900),
			showComposer: readBool(source.showComposer, fallback.showComposer),
			draftTyping: readBool(source.draftTyping, fallback.draftTyping),
			sendGrowMs: readInt(source.sendGrowMs, fallback.sendGrowMs, 80, 700),
			enterMs: readInt(source.enterMs, fallback.enterMs, 100, 700),
			enterRise: readNumber(source.enterRise, fallback.enterRise, 0, 3),
			enterDrift: readNumber(source.enterDrift, fallback.enterDrift, 0, 3),
			overshoot: readNumber(source.overshoot, fallback.overshoot, 0, 2.2),
			elasticity: readNumber(source.elasticity, fallback.elasticity, 0, 2),
			enterElastic: readNumber(source.enterElastic, fallback.enterElastic, 0, 2),
			popDepth: readNumber(source.popDepth, fallback.popDepth, 0, .5),
			swayAngle: readNumber(source.swayAngle, fallback.swayAngle, 0, 12),
			swaySpeed: readNumber(source.swaySpeed, fallback.swaySpeed, .4, 2.2),
			riseSpeed: readNumber(source.riseSpeed, fallback.riseSpeed, 4, 28),
			randomShapes: readBool(source.randomShapes, false),
			shapeChance: readInt(source.shapeChance, 100, 0, 100),
			shapePool: readShapePool(source),
			shape: readOneOf(source.shape, SHAPE_IDS, fallback.shape),
			bubbleStyle: readOneOf(source.bubbleStyle, STYLES.map((item) => item[0]), fallback.bubbleStyle),
			enter: readOneOf(source.enter, ENTERS.map((item) => item[0]), fallback.enter),
			exit: readOneOf(source.exit, EXITS.map((item) => item[0]), fallback.exit),
			tilt: readNumber(source.tilt, fallback.tilt, 0, 2),
			avatarLeftText: readAvatarText(source.avatarLeftText, fallback.avatarLeftText),
			avatarRightText: readAvatarText(source.avatarRightText, fallback.avatarRightText),
			avatarLeftImage: readImage(source.avatarLeftImage),
			avatarRightImage: readImage(source.avatarRightImage),
			avatarShape: readOneOf(source.avatarShape, AVATAR_SHAPES.map((item) => item[0]), fallback.avatarShape),
			bgMode: readOneOf(source.bgMode, BACKDROPS.map((item) => item[0]), fallback.bgMode)
		};
	}
	/** 透明背景开关：缺省按 Folia 默认 true 处理；只认显式 false 才关闭。 */
	const transparentOf = (values) => values && typeof values === "object" && values.transparentBackground !== void 0 ? values.transparentBackground === true : true;
	/**
	* 纯函数：Folia 设置值 → 上游 HuayuSettings 形状的完整对象（56 个键）。
	* transparentBackground 打开时把 bgMode 强制映射为 'off'（不画封面底）；关闭时 bgMode 按上游 normalize。
	*/
	function optionsOf(values) {
		const source = values && typeof values === "object" ? values : {};
		const result = normalize(source);
		if (transparentOf(source)) result.bgMode = "off";
		return result;
	}
	/** 把逗号分隔的 shapePool 文本解析成去重、按目录排序的 id 数组。 */
	const parseShapePool = (text) => {
		if (Array.isArray(text)) return SHAPE_IDS.filter((id) => text.includes(id));
		const wanted = new Set(String(text ?? "").split(",").map((part) => part.trim()).filter(Boolean));
		return SHAPE_IDS.filter((id) => wanted.has(id));
	};
	const encodeShapePool = (ids) => SHAPE_IDS.filter((id) => ids.includes(id)).join(",");
	/** Folia 的 ctx.getSettings() 每次给的对象可能不同；用它判断是否需要刷新舞台设置。 */
	const settingsKeyOf = (values) => SETTINGS.map(({ key }) => `${key}=${JSON.stringify(values?.[key] ?? DEFAULTS[key])}`).join("|");

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/huayu/panel.mjs
/**
	* 话语的自定义设置面板。
	*
	* 按上游 huayuSettingsPanel.ts 的分组（布局 / 界面 / 外观 / 头像 / 动效）组织全部 57 项：
	* 顶部单独放 Folia 专用的透明背景开关（打开时强制 bgMode='off'，并在「背景」项旁标明被覆盖）。
	* 滑块显示倍 / % / ms / 秒 / 度 / 条数；30 种消息形状既做单选（shape）也做多选（shapePool）；
	* 头像图片支持本机文件（FileReader.readAsDataURL）、粘贴 data URL、预览缩略图与清除，900 000 字符上限与上游一致。
	* 兼容 settings.set(patch) 与 settings.set(key, value) 两种宿主，onChange 时同步显示。
	* 所有可见文字按 panelCtx.locale 走五语言 i18n。
	*/
	const IMAGE_LIMIT = 9e5;
	const CSS = `
.hy-panel{--hy-accent:var(--folium-accent,var(--st-accent,#8b7bff));display:flex;flex-direction:column;gap:10px;color:inherit;font-family:inherit;font-size:12px;line-height:1.45;min-width:0}
.hy-head{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 10px}
.hy-title{font-size:14px;font-weight:700;color:inherit}
.hy-badge{font-size:10px;font-weight:600;letter-spacing:.04em;border-radius:999px;padding:2px 8px;color:inherit;background:color-mix(in srgb,var(--hy-accent) 20%,transparent);border:1px solid color-mix(in srgb,var(--hy-accent) 45%,transparent)}
.hy-note{font-size:11px;line-height:1.5;color:inherit;opacity:.7}
.hy-top{display:flex;flex-direction:column;gap:9px;min-width:0;border:2px solid color-mix(in srgb,var(--hy-accent) 60%,transparent);background:color-mix(in srgb,var(--hy-accent) 13%,transparent);border-radius:16px;padding:14px 16px;box-shadow:0 2px 10px color-mix(in srgb,var(--hy-accent) 16%,transparent)}
.hy-top-row{display:flex;flex-direction:column;align-items:stretch;gap:10px;min-width:0}
.hy-top-label{font-size:15px;font-weight:800;line-height:1.35;letter-spacing:.01em;color:inherit;overflow-wrap:anywhere}
.hy-top-controls{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.hy-top .hy-btn{min-width:82px;justify-content:center;border-radius:12px;padding:8px 20px;font-size:13px;font-weight:700;line-height:1.3;border-width:1.5px;border-color:color-mix(in srgb,currentColor 24%,transparent)}
.hy-top .hy-btn.is-on{background:color-mix(in srgb,var(--hy-accent) 38%,transparent);border-color:var(--hy-accent);box-shadow:0 0 0 1px color-mix(in srgb,var(--hy-accent) 50%,transparent)}
.hy-top-state{display:inline-flex;align-items:center;border-radius:999px;padding:3px 10px;font-size:11px;font-weight:700;line-height:1.5;color:inherit;border:1px solid color-mix(in srgb,currentColor 20%,transparent);background:color-mix(in srgb,currentColor 5%,transparent);overflow-wrap:anywhere}
.hy-top-state.is-on{background:color-mix(in srgb,var(--hy-accent) 22%,transparent);border-color:color-mix(in srgb,var(--hy-accent) 55%,transparent)}
.hy-top-hint{font-size:12px;line-height:1.6;color:inherit;opacity:.82}
.hy-tabs{display:flex;flex-wrap:wrap;gap:6px}
.hy-tab,.hy-btn{appearance:none;color:inherit;font:inherit;cursor:pointer;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:color-mix(in srgb,currentColor 6%,transparent)}
.hy-tab{border-radius:999px;padding:4px 12px;font-size:12px}
.hy-tab.is-on,.hy-btn.is-on{background:color-mix(in srgb,var(--hy-accent) 26%,transparent);border-color:color-mix(in srgb,var(--hy-accent) 55%,transparent);font-weight:600}
.hy-body{display:flex;flex-direction:column;gap:12px;min-width:0}
.hy-section{display:flex;flex-direction:column;gap:12px;min-width:0}
.hy-section[hidden]{display:none}
.hy-group{display:flex;flex-direction:column;gap:11px;min-width:0}
.hy-row{display:flex;flex-direction:column;gap:4px;min-width:0}
.hy-row.is-muted > .hy-row-head,.hy-row.is-muted > .hy-hint{opacity:.62}
.hy-row.is-overridden > .hy-row-head .hy-label{text-decoration:underline dotted color-mix(in srgb,currentColor 45%,transparent);text-underline-offset:3px}
.hy-row-head{display:flex;justify-content:space-between;align-items:baseline;gap:10px;min-width:0}
.hy-label{font-weight:600;overflow-wrap:anywhere}
.hy-value{font-size:11px;opacity:.66;font-variant-numeric:tabular-nums;flex:0 0 auto}
.hy-hint{font-size:11px;line-height:1.5;color:inherit;opacity:.66;overflow-wrap:anywhere}
.hy-range{width:100%;margin:0;accent-color:var(--hy-accent);cursor:pointer}
.hy-choices{display:flex;flex-wrap:wrap;gap:5px;min-width:0}
.hy-btn{display:inline-flex;align-items:center;gap:5px;max-width:100%;border-radius:999px;padding:3px 9px;font-size:11px;line-height:1.35;text-align:left}
.hy-btn:hover:not(:disabled),.hy-tab:hover{background:color-mix(in srgb,currentColor 13%,transparent)}
.hy-btn.is-on:hover:not(:disabled),.hy-tab.is-on:hover{background:color-mix(in srgb,var(--hy-accent) 33%,transparent)}
.hy-btn:disabled{opacity:.35;cursor:not-allowed}
.hy-tab:focus-visible,.hy-btn:focus-visible,.hy-range:focus-visible,.hy-text:focus-visible{outline:2px solid var(--hy-accent);outline-offset:2px}
.hy-text{width:100%;box-sizing:border-box;border-radius:8px;border:1px solid color-mix(in srgb,currentColor 16%,transparent);background:color-mix(in srgb,currentColor 6%,transparent);color:inherit;padding:6px 8px;font:inherit;font-size:12px}
.hy-text::placeholder{color:color-mix(in srgb,currentColor 45%,transparent)}
.hy-text.is-compact{max-width:240px}
.hy-avatar-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.hy-thumb{width:38px;height:38px;border-radius:10px;object-fit:cover;flex:0 0 auto;border:1px solid color-mix(in srgb,currentColor 18%,transparent);background:color-mix(in srgb,currentColor 5%,transparent)}
.hy-thumb[hidden]{display:none}
.hy-status{font-size:11px;line-height:1.5;color:inherit;opacity:.74;min-height:0;overflow-wrap:anywhere}
.hy-status.is-error{color:#c2410c;opacity:1}
.hy-status:empty{display:none}
.hy-foot{display:flex;align-items:center;gap:8px;flex-wrap:wrap;border-top:1px solid color-mix(in srgb,currentColor 10%,transparent);padding-top:9px}
.hy-btn.is-primary{background:color-mix(in srgb,var(--hy-accent) 24%,transparent);border-color:color-mix(in srgb,var(--hy-accent) 55%,transparent);font-weight:600}
@media (prefers-color-scheme: light){.hy-status.is-error{color:#b91c1c}}
`;
	function mountSettingsPanel(container, panelCtx) {
		const doc = container.ownerDocument || document;
		const locale = normalizeLocale(panelCtx.locale || doc.documentElement?.lang || "");
		const settings = panelCtx.settings;
		const read = () => settings.get() || {};
		/** 缺键/null 时回退 schema 默认，保证 Lite / 部分配置宿主的面板回显与引擎的 optionsOf 一致。 */
		const valueOf = (key) => {
			const value = read()?.[key];
			return value === void 0 || value === null ? DEFAULTS[key] : value;
		};
		const write = (key, value) => {
			if (settings.set.length >= 2) settings.set(key, value);
			else settings.set({ [key]: value });
		};
		const writeMany = (patch) => {
			if (settings.set.length >= 2) for (const [key, value] of Object.entries(patch)) settings.set(key, value);
			else settings.set(patch);
		};
		const t = (text, values) => values ? format(text, locale, values) : translate(text, locale);
		const el = (tag, className, text) => {
			const node = doc.createElement(tag);
			if (className) node.className = className;
			if (text !== void 0) node.textContent = text;
			return node;
		};
		const bindings = [];
		let disposed = false;
		let syncing = false;
		let activeTab = TABS[0].id;
		const root = el("div", "hy-panel");
		const style = doc.createElement("style");
		style.textContent = CSS;
		root.appendChild(style);
		container.appendChild(root);
		const head = el("div", "hy-head");
		head.append(el("span", "hy-title", t("话语设置")), el("span", "hy-badge", t("Folia 扩展")));
		root.appendChild(head);
		root.appendChild(el("div", "hy-note", t("所有设置即时生效，并随配置导入导出。")));
		const top = el("section", "hy-top");
		const topTitle = t("透明背景 · 透出 Folia 自己的背景");
		top.setAttribute("aria-label", topTitle);
		root.appendChild(top);
		const topRow = el("div", "hy-top-row");
		topRow.append(el("span", "hy-top-label", topTitle));
		const topControls = el("div", "hy-top-controls");
		const topChoices = el("div", "hy-choices");
		topChoices.setAttribute("role", "group");
		topChoices.setAttribute("aria-label", topTitle);
		const topState = el("span", "hy-top-state");
		topState.setAttribute("aria-live", "polite");
		[true, false].map((value) => {
			const button = el("button", "hy-btn", value ? t("开启") : t("关闭"));
			button.type = "button";
			button.addEventListener("click", () => {
				write("transparentBackground", value);
				sync();
			});
			bindings.push(() => {
				const selected = Boolean(valueOf("transparentBackground")) === value;
				button.classList.toggle("is-on", selected);
				button.setAttribute("aria-pressed", String(selected));
			});
			topChoices.appendChild(button);
			return button;
		});
		bindings.push(() => {
			const transparent = Boolean(valueOf("transparentBackground"));
			topState.textContent = transparent ? t("已开启：Folia 背景直接透出") : t("已关闭：按「背景」项显示");
			topState.classList.toggle("is-on", transparent);
		});
		topControls.append(topChoices, topState);
		topRow.appendChild(topControls);
		top.appendChild(topRow);
		top.appendChild(el("div", "hy-top-hint", t("打开后强制把背景设为「关闭」：不画封面底，舞台不铺任何底色，只保留气泡、头像、文字、会话栏与输入条，露出 Folia 自己的背景。关闭后由「背景」项决定显示封面还是透明。")));
		const topOverride = el("div", "hy-status");
		bindings.push(() => {
			const transparent = Boolean(valueOf("transparentBackground"));
			topOverride.textContent = transparent ? t("透明背景打开时，「背景」被强制为关闭；关闭透明背景后，可继续选择「封面」或「关闭」。") : "";
		});
		top.appendChild(topOverride);
		const tabs = el("div", "hy-tabs");
		tabs.setAttribute("role", "tablist");
		root.appendChild(tabs);
		const body = el("div", "hy-body");
		root.appendChild(body);
		const tabButtons = /* @__PURE__ */ new Map();
		const sectionNodes = /* @__PURE__ */ new Map();
		function activate(id) {
			activeTab = id;
			for (const [key, button] of tabButtons) {
				const on = key === id;
				button.classList.toggle("is-on", on);
				button.setAttribute("aria-selected", String(on));
				button.tabIndex = on ? 0 : -1;
			}
			for (const [key, section] of sectionNodes) section.hidden = key !== id;
		}
		function numberRow(box, key) {
			const meta = SLIDERS[key];
			const row = el("div", "hy-row");
			row.dataset.key = key;
			const headRow = el("div", "hy-row-head");
			const label = el("span", "hy-label", t(meta.label));
			const value = el("span", "hy-value");
			headRow.append(label, value);
			const input = el("input", "hy-range");
			input.type = "range";
			input.min = String(meta.min);
			input.max = String(meta.max);
			input.step = String(meta.step);
			input.setAttribute("aria-label", t(meta.label));
			input.addEventListener("input", () => {
				const next = input.valueAsNumber;
				if (!Number.isFinite(next)) return;
				write(key, next);
				sync();
			});
			row.append(headRow, input, el("div", "hy-hint", t(meta.hint)));
			box.appendChild(row);
			bindings.push(() => {
				const current = Number(valueOf(key));
				const shown = Number.isFinite(current) ? Math.min(meta.max, Math.max(meta.min, current)) : meta.max;
				if (Number(input.value) !== shown) input.value = String(shown);
				const text = formatSlider(key, shown, t);
				value.textContent = text;
				input.setAttribute("aria-valuetext", text);
				row.classList.toggle("is-muted", key === "shapeChance" && !valueOf("randomShapes"));
				row.classList.toggle("is-overridden", key === "shapeChance" && !valueOf("randomShapes"));
			});
		}
		function toggleRow(box, key) {
			const meta = TOGGLES[key];
			const row = el("div", "hy-row");
			row.dataset.key = key;
			const headRow = el("div", "hy-row-head");
			headRow.append(el("span", "hy-label", t(meta.label)));
			const choices = el("div", "hy-choices");
			choices.setAttribute("role", "group");
			choices.setAttribute("aria-label", t(meta.label));
			for (const value of [true, false]) {
				const button = el("button", "hy-btn", value ? t("开启") : t("关闭"));
				button.type = "button";
				button.addEventListener("click", () => {
					write(key, value);
					sync();
				});
				bindings.push(() => {
					const selected = Boolean(valueOf(key)) === value;
					button.classList.toggle("is-on", selected);
					button.setAttribute("aria-pressed", String(selected));
				});
				choices.appendChild(button);
			}
			row.append(headRow, choices, el("div", "hy-hint", t(meta.hint)));
			box.appendChild(row);
		}
		function choiceRow(box, key) {
			const meta = CHOICES[key];
			const multi = key === "shape";
			const row = el("div", "hy-row");
			row.dataset.key = key;
			const headRow = el("div", "hy-row-head");
			const label = el("span", "hy-label", t(meta.label));
			headRow.append(label);
			const grid = el("div", "hy-choices");
			grid.setAttribute("role", multi ? "radiogroup" : "group");
			grid.setAttribute("aria-label", t(meta.label));
			for (const [value, nameKey, descKey] of meta.options) {
				const button = el("button", "hy-btn", t(nameKey));
				button.type = "button";
				button.dataset.value = value;
				const desc = descKey ? t(descKey) : "";
				button.title = desc;
				button.setAttribute("aria-label", desc ? `${t(nameKey)} — ${desc}` : t(nameKey));
				if (multi) {
					button.setAttribute("role", "radio");
					button.setAttribute("aria-checked", "false");
				}
				button.addEventListener("click", () => {
					write(key, value);
					sync();
				});
				bindings.push(() => {
					const on = String(valueOf(key)) === value;
					button.classList.toggle("is-on", on);
					if (multi) button.setAttribute("aria-checked", String(on));
					else button.setAttribute("aria-pressed", String(on));
					if (key === "bgMode") {
						const overridden = Boolean(valueOf("transparentBackground"));
						button.classList.toggle("is-muted", overridden && value !== "off");
						button.setAttribute("aria-disabled", "false");
					}
				});
				grid.appendChild(button);
			}
			if (key === "bgMode") {
				row.append(headRow, grid);
				const overridden = el("div", "hy-hint");
				bindings.push(() => {
					overridden.textContent = Boolean(valueOf("transparentBackground")) ? t("透明背景打开时，「背景」被强制为关闭；关闭透明背景后，可继续选择「封面」或「关闭」。") : "";
				});
				row.append(overridden);
				row.append(el("div", "hy-hint", t(meta.hint)));
			} else row.append(headRow, grid, el("div", "hy-hint", t(meta.hint)));
			box.appendChild(row);
		}
		function shapePoolRow(box) {
			const meta = TEXTS.shapePool;
			const row = el("div", "hy-row");
			row.dataset.key = "shapePool";
			const headRow = el("div", "hy-row-head");
			const label = el("span", "hy-label", t(meta.label));
			const count = el("span", "hy-value");
			headRow.append(label, count);
			const grid = el("div", "hy-choices");
			grid.setAttribute("role", "group");
			grid.setAttribute("aria-label", t(meta.label));
			grid.dataset.role = "shapePool";
			for (const [id, nameKey, descKey] of SHAPES) {
				const button = el("button", "hy-btn", t(nameKey));
				button.type = "button";
				button.dataset.value = id;
				button.title = t(descKey);
				button.setAttribute("aria-label", `${t(nameKey)} — ${t(descKey)}`);
				button.addEventListener("click", () => {
					const current = parseShapePool(valueOf("shapePool"));
					const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
					write("shapePool", encodeShapePool(next));
					sync();
				});
				bindings.push(() => {
					const on = parseShapePool(valueOf("shapePool")).includes(id);
					button.classList.toggle("is-on", on);
					button.setAttribute("aria-pressed", String(on));
				});
				grid.appendChild(button);
			}
			bindings.push(() => {
				const selected = parseShapePool(valueOf("shapePool")).length;
				count.textContent = t("已选 {n} 项", { n: String(selected) });
				row.classList.toggle("is-muted", !valueOf("randomShapes"));
			});
			row.append(headRow, grid, el("div", "hy-hint", t(meta.hint)));
			box.appendChild(row);
		}
		function avatarTextRow(box, key) {
			const meta = TEXTS[key];
			const row = el("div", "hy-row");
			row.dataset.key = key;
			const headRow = el("div", "hy-row-head");
			headRow.append(el("span", "hy-label", t(meta.label)));
			const input = el("input", "hy-text is-compact");
			input.type = "text";
			input.maxLength = 2;
			input.spellcheck = false;
			input.autocomplete = "off";
			input.placeholder = t("默认");
			input.setAttribute("aria-label", t(meta.label));
			input.addEventListener("input", () => {
				write(key, Array.from(input.value.trim()).slice(0, 2).join(""));
				sync();
			});
			row.append(headRow, input, el("div", "hy-hint", t(meta.hint)));
			bindings.push(() => {
				const current = String(valueOf(key));
				if (doc.activeElement !== input && input.value !== current) input.value = current;
			});
			box.appendChild(row);
		}
		function avatarImageRow(box, key) {
			const meta = TEXTS[key];
			const row = el("div", "hy-row");
			row.dataset.key = key;
			const headRow = el("div", "hy-row-head");
			const label = el("span", "hy-label", t(meta.label));
			const state = el("span", "hy-value");
			headRow.append(label, state);
			const controls = el("div", "hy-avatar-row");
			const thumb = el("img", "hy-thumb");
			thumb.alt = t(meta.label);
			thumb.hidden = true;
			const pick = el("button", "hy-btn is-on", t("选图片…"));
			pick.type = "button";
			const clear = el("button", "hy-btn", t("清除"));
			clear.type = "button";
			const file = doc.createElement("input");
			file.type = "file";
			file.accept = "image/*";
			file.hidden = true;
			file.tabIndex = -1;
			const status = el("div", "hy-status");
			status.setAttribute("aria-live", "polite");
			const setStatus = (text, isError = false) => {
				status.textContent = text;
				status.classList.toggle("is-error", isError);
			};
			const accept = (value, source) => {
				const text = String(value ?? "").trim();
				if (!text.startsWith("data:image/")) {
					setStatus(t("只接受 data:image/ 开头的图片数据"), true);
					return false;
				}
				if (text.length > IMAGE_LIMIT) {
					setStatus(t("图片超过 900 KB 上限，未使用。"), true);
					return false;
				}
				write(key, text);
				setStatus(t(source === "paste" ? "头像图片已更新" : "头像图片已更新"), false);
				sync();
				return true;
			};
			pick.addEventListener("click", () => file.click());
			file.addEventListener("change", () => {
				const chosen = file.files && file.files[0];
				file.value = "";
				if (!chosen) {
					setStatus(t("请选择图片文件"), true);
					return;
				}
				const reader = new FileReader();
				reader.onload = () => {
					if (disposed) return;
					const result = typeof reader.result === "string" ? reader.result : "";
					accept(result, "file");
				};
				reader.onerror = () => {
					if (disposed) return;
					setStatus(t("图片解码失败"), true);
				};
				try {
					reader.readAsDataURL(chosen);
				} catch {
					setStatus(t("图片解码失败"), true);
				}
			});
			clear.addEventListener("click", () => {
				write(key, "");
				setStatus("");
				sync();
			});
			controls.append(thumb, pick, clear, file);
			row.append(headRow, controls);
			const pasteWrap = el("div", "hy-avatar-row");
			const paste = el("input", "hy-text");
			paste.type = "text";
			paste.spellcheck = false;
			paste.autocomplete = "off";
			paste.placeholder = t("粘贴 data URL");
			paste.setAttribute("aria-label", `${t(meta.label)} — ${t("粘贴 data URL")}`);
			const apply = el("button", "hy-btn", t("应用 data URL"));
			apply.type = "button";
			apply.addEventListener("click", () => {
				if (!paste.value.trim()) {
					setStatus(t("只接受 data:image/ 开头的图片数据"), true);
					return;
				}
				if (accept(paste.value, "paste")) paste.value = "";
			});
			paste.addEventListener("keydown", (event) => {
				if (event.key === "Enter") {
					event.preventDefault();
					apply.click();
				}
			});
			pasteWrap.append(paste, apply);
			row.append(pasteWrap, status, el("div", "hy-hint", t(meta.hint)));
			bindings.push(() => {
				const current = String(valueOf(key));
				const has = current.length > 0;
				state.textContent = has ? t("已设置") : t("未设置");
				thumb.hidden = !has;
				if (has && thumb.src !== current) thumb.src = current;
				if (!has && thumb.getAttribute("src")) thumb.removeAttribute("src");
				clear.disabled = !has;
				clear.classList.toggle("is-on", false);
			});
			box.appendChild(row);
		}
		function rowFor(box, key) {
			if (SLIDERS[key]) numberRow(box, key);
			else if (TOGGLES[key]) toggleRow(box, key);
			else if (CHOICES[key]) choiceRow(box, key);
			else if (key === "shapePool") shapePoolRow(box);
			else if (key === "avatarLeftText" || key === "avatarRightText") avatarTextRow(box, key);
			else if (key === "avatarLeftImage" || key === "avatarRightImage") avatarImageRow(box, key);
			else throw new Error(`huayu panel: unknown key ${key}`);
		}
		for (const tab of TABS) {
			const section = el("section", "hy-section");
			section.id = `hy-section-${tab.id}`;
			section.setAttribute("role", "tabpanel");
			section.setAttribute("aria-labelledby", `hy-tab-${tab.id}`);
			const group = el("div", "hy-group");
			group.dataset.tab = tab.id;
			for (const key of tab.keys) rowFor(group, key);
			section.appendChild(group);
			section.hidden = true;
			body.appendChild(section);
			sectionNodes.set(tab.id, section);
			const button = el("button", "hy-tab", t(tab.title));
			button.type = "button";
			button.id = `hy-tab-${tab.id}`;
			button.setAttribute("role", "tab");
			button.setAttribute("aria-controls", section.id);
			button.addEventListener("click", () => activate(tab.id));
			button.addEventListener("keydown", (event) => {
				if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
				event.preventDefault();
				const order = TABS.map((entry) => entry.id);
				const next = order[(order.indexOf(activeTab) + (event.key === "ArrowRight" ? 1 : order.length - 1)) % order.length];
				activate(next);
				tabButtons.get(next)?.focus();
			});
			tabs.appendChild(button);
			tabButtons.set(tab.id, button);
		}
		activate(activeTab);
		const foot = el("div", "hy-foot");
		const reset = el("button", "hy-btn is-primary", t("恢复默认"));
		reset.type = "button";
		const footStatus = el("span", "hy-status");
		footStatus.setAttribute("aria-live", "polite");
		reset.addEventListener("click", () => {
			writeMany({ ...DEFAULTS });
			footStatus.classList.remove("is-error");
			footStatus.textContent = t("已恢复为上游默认值");
			sync();
		});
		foot.append(reset, footStatus);
		root.appendChild(foot);
		function sync() {
			if (disposed || syncing) return;
			syncing = true;
			try {
				for (const change of bindings) change();
			} finally {
				syncing = false;
			}
		}
		const stopSettings = typeof settings.onChange === "function" ? settings.onChange(sync) : null;
		sync();
		return () => {
			disposed = true;
			if (typeof stopSettings === "function") stopSettings();
			root.remove();
		};
	}
	/** 供验证脚本核对：面板必须出现在五语表里的全部键（不含只在布局/样式 CSS 里出现的值）。 */
	const PANEL_TEXT_KEYS = [
		"话语设置",
		"Folia 扩展",
		"所有设置即时生效，并随配置导入导出。",
		"Folia 透明背景",
		"透明背景 · 透出 Folia 自己的背景",
		"已开启：Folia 背景直接透出",
		"已关闭：按「背景」项显示",
		"开启",
		"关闭",
		"恢复默认",
		"已恢复为上游默认值",
		"打开后强制把背景设为「关闭」：不画封面底，舞台不铺任何底色，只保留气泡、头像、文字、会话栏与输入条，露出 Folia 自己的背景。关闭后由「背景」项决定显示封面还是透明。",
		"透明背景打开时，「背景」被强制为关闭；关闭透明背景后，可继续选择「封面」或「关闭」。",
		"选图片…",
		"清除",
		"已设置",
		"未设置",
		"粘贴 data URL",
		"应用 data URL",
		"只接受 data:image/ 开头的图片数据",
		"图片超过 900 KB 上限，未使用。",
		"图片解码失败",
		"请选择图片文件",
		"头像图片已更新",
		"已选 {n} 项",
		...SETTINGS.flatMap((field) => [field.label["zh-CN"]].concat(field.description ? [field.description["zh-CN"]] : [])),
		...Object.values(CHOICES).flatMap((meta) => meta.options.flatMap(([, name, desc]) => [name].concat(desc ? [desc] : []))),
		...TABS.map((tab) => tab.title)
	];

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/huayu/wordcolors.mjs
/**
	* Folia 主题关键词着色桥：把 ctx.getTheme().wordColors 按 Folia 的 CJK 短语 / 拉丁词规则
	* 换算成当前歌词行里的非重叠区间（UTF-16 偏移，相对 line.fullText），供话语引擎按字形取色。
	*
	* 算法与 Folia 内置 buildWordColorRanges 同语义（也与 candy-flight 的 candyFolia 桥一致）：
	* 中文目标按短语查找；拉丁目标按词、忽略大小写匹配；重叠时更长的目标优先，
	* 结果不重叠并按起点排序。不读取其它数据，也不改动画。
	*/
	const CJK = /[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]/;
	const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
	const normalizeWord = (value) => value.toLowerCase().replace(/[^\w]/g, "");
	const overlaps = (left, right) => left.startOffset < right.endOffset && right.startOffset < left.endOffset;
	/** Folia wordColors 的净化副本：只看合法的 {word, 颜色} 条目（#rgb / #rrggbb）。 */
	const wordColorsOf = (themeOrColors) => {
		const source = Array.isArray(themeOrColors) ? themeOrColors : themeOrColors?.wordColors;
		if (!Array.isArray(source)) return [];
		return source.filter((entry) => entry && typeof entry.word === "string" && typeof entry.color === "string").map((entry) => ({
			word: entry.word.trim(),
			color: entry.color.trim()
		})).filter((entry) => entry.word && HEX.test(entry.color));
	};
	const wordColorsKeyOf = (colors) => JSON.stringify(colors || []);
	/**
	* @param {string} text 当前歌词行原文（line.fullText）
	* @param {ReadonlyArray<{word: string, color: string}> | undefined} wordColors Folia 主题的 wordColors
	* @returns {{startOffset:number,endOffset:number,color:string,priority:number}[]} 非重叠、按起点排序的区间
	*/
	const keywordColorRanges = (text, wordColors) => {
		if (!text || !Array.isArray(wordColors) || wordColors.length === 0) return [];
		const ranges = [];
		const english = /* @__PURE__ */ new Map();
		for (const entry of wordColors) {
			const target = String(entry?.word ?? "").trim();
			const color = String(entry?.color ?? "").trim();
			if (!target || !HEX.test(color)) continue;
			if (CJK.test(target)) {
				let cursor = 0;
				while (cursor < text.length) {
					const start = text.indexOf(target, cursor);
					if (start < 0) break;
					ranges.push({
						startOffset: start,
						endOffset: start + target.length,
						color,
						priority: target.length
					});
					cursor = start + Math.max(1, target.length);
				}
				continue;
			}
			const words = target.split(/\s+/).map(normalizeWord).filter(Boolean);
			if (!words.length) continue;
			const priority = Math.max(...words.map((word) => word.length));
			for (const word of words) {
				const current = english.get(word);
				if (!current || priority > current.priority) english.set(word, {
					color,
					priority
				});
			}
		}
		if (english.size) {
			const match = /\w+/g;
			let token;
			while (token = match.exec(text)) {
				const entry = english.get(normalizeWord(token[0]));
				if (entry) ranges.push({
					startOffset: token.index,
					endOffset: token.index + token[0].length,
					color: entry.color,
					priority: entry.priority
				});
			}
		}
		const chosen = [];
		for (const range of ranges.sort((left, right) => right.priority - left.priority || left.startOffset - right.startOffset || left.endOffset - right.endOffset)) if (!chosen.some((current) => overlaps(current, range))) chosen.push(range);
		return chosen.sort((left, right) => left.startOffset - right.startOffset || left.endOffset - right.endOffset);
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/huayu/client.mjs
/**
	* 话语 Huayu：Zilux2 v1.3.18 的「话语」聊天记录歌词效果（KaFuuChino2006/Zilux2，AGPL-3.0）的 Folium 移植。
	*
	* 画面全部由 vendor/huayu-engine.mjs 里的真实 createHuayuStage 绘制——它是上游 huayu.ts 的构建副本：
	* 气泡（30 种形状 × 4 种质感）、逐字跟唱、头像、引用、撤回、拆句、左右分侧、会话栏、输入条、
	* 镜头跟随/推近与全部入场/出场动效都沿用上游代码，没有另写一套。
	* 这里只做 Folium 接入：
	*   - 把 Folia 的歌词、译文、封面、主题色与字体栈翻成上游输入；
	*   - 手动驱动舞台（manual:true + ctx.onFrame），静态预览强制定格、暂停时先收敛再冻结；
	*   - 注入 Folia 播放队列（待播列表）与点播，维护透明背景与显示开关；
	*   - 透传当前语言给舞台里的文案（待播 / 播放中 / 发消息 / 撤回提示等）。
	*
	* Folia 专用「透明背景」：settings.optionsOf 在打开时把 bgMode 强制为 'off'，舞台只切掉封面底、
	* 不铺任何底色；host 本身始终透明，因此 Folia 自己的背景（渐变、壁纸、条纹……）会从气泡间透出来。
	*/
	const read = (fn, fallback) => {
		try {
			const value = fn();
			return value === void 0 || value === null ? fallback : value;
		} catch {
			return fallback;
		}
	};
	const EMPTY_PLAYER = Object.freeze({
		positionMs: 0,
		playing: false,
		index: 0,
		queue: [],
		track: null
	});
	/** 最近一次挂载的 stage 拥有全局适配层的注入（一般同一时间只有一个）。 */
	let activeOwner = null;
	let activePlayOwner = null;
	const toZiluxWords = (words) => {
		const result = [];
		let pendingSpace = false;
		for (const word of words || []) {
			const raw = String(word?.text ?? "");
			const trimmed = raw.trim();
			if (!trimmed) {
				if (raw.length > 0) pendingSpace = true;
				continue;
			}
			const startRaw = Number(word.startTime) * 1e3;
			const endRaw = Number(word.endTime) * 1e3;
			const startMs = Number.isFinite(startRaw) ? Math.max(0, startRaw) : 0;
			const endMs = Number.isFinite(endRaw) ? Math.max(startMs + 1, endRaw) : startMs + 1;
			result.push({
				text: trimmed,
				startMs,
				endMs,
				spaceBefore: pendingSpace || /^\s/.test(raw)
			});
			pendingSpace = /\s+$/u.test(raw);
		}
		return result;
	};
	/** 跟 Folia 的副字幕设置走：译文 / 罗马音 / 不显示。 */
	const captionModeOf = (display) => {
		if (!display || display.hideTranslationSubtitle || display.showSubtitleTranslation === false) return "none";
		if (display.subtitleContentMode === "none") return "none";
		if (display.subtitleContentMode === "romanization") return "romanization";
		if (display.subtitleContentMode === "translation") return "translation";
		return "translation";
	};
	const captionOf = (line, mode) => {
		if (mode === "none") return "";
		const role = mode === "romanization" ? "romanization" : "translation";
		const direct = String((role === "romanization" ? line.romanization : line.translation) ?? "").trim();
		if (direct) return direct;
		const alternate = Array.isArray(line.alternateTexts) ? line.alternateTexts.find((entry) => entry?.role === role && String(entry.text ?? "").trim()) : null;
		return alternate ? String(alternate.text) : "";
	};
	/** 静态预览只送选中的一行；正常播放送整首。译文文本照副字幕模式传入，显不显示由 huayu 的 showTranslation 决定。 */
	const toZiluxSong = (ctx, staticIndex = -1, captionMode = "translation", wordColors = []) => {
		const song = ctx.song || {};
		const all = Array.isArray(ctx.lines) ? ctx.lines : [];
		const lines = staticIndex >= 0 && all[staticIndex] ? [all[staticIndex]] : all;
		return {
			trackKey: String(song.id ?? song.trackKey ?? song.title ?? ctx.seed ?? "huayu"),
			title: String(song.title ?? ""),
			artist: String(song.artist ?? ""),
			album: String(song.album ?? ""),
			coverUrl: read(() => ctx.getCoverUrl(), null) || void 0,
			durationMs: Math.max(0, Math.round(read(() => ctx.getDuration(), 0) * 1e3)),
			lyricOffsetMs: 0,
			lines: lines.map((line) => {
				const startRaw = Number(line?.startTime) * 1e3;
				const endRaw = Number(line?.endTime) * 1e3;
				const start = Number.isFinite(startRaw) ? Math.max(0, startRaw) : 0;
				const end = Number.isFinite(endRaw) ? Math.max(start + 20, endRaw) : start + 4e3;
				const text = String(line?.fullText ?? "");
				return {
					timeMs: start,
					durationMs: end - start,
					text,
					translation: captionOf(line || {}, captionMode),
					words: toZiluxWords(line?.words),
					keywordRanges: keywordColorRanges(text, wordColors)
				};
			})
		};
	};
	const settingsOf = (ctx) => {
		const value = read(() => ctx.getSettings(), null);
		return value && typeof value === "object" ? value : {};
	};
	const currentLocale = () => normalizeLocale(read(() => document.documentElement.lang, "") || read(() => navigator.language, "en") || "en");
	const FALLBACK_THEME = Object.freeze({
		name: "Folia",
		backgroundColor: "#f7f5f2",
		primaryColor: "#2b2530",
		accentColor: "#b08a4a",
		secondaryColor: "#6b7280",
		fontFamily: void 0,
		fontFamilyStack: [],
		fontWeight: void 0,
		fontStyle: "sans",
		animationIntensity: "normal"
	});
	/** 把 Folia 主题翻成上游 StageTheme：四项主色 + 解析后的完整字体栈（huayu 的 setTheme 接 fontFamilyStack）。 */
	const stageThemeOf = (folium, ctx) => {
		const theme = read(() => ctx.getTheme(), null);
		if (!theme || typeof theme !== "object") return { ...FALLBACK_THEME };
		let fontStack = "";
		try {
			fontStack = String(folium.theme?.resolveFontStack?.(theme) ?? "");
		} catch {
			fontStack = "";
		}
		if (!fontStack) {
			const names = Array.isArray(theme.fontFamilyStack) ? theme.fontFamilyStack.filter(Boolean) : [];
			if (names.length > 0) fontStack = names.map((name) => /[",]/.test(name) ? name : `"${name}"`).join(", ");
			else if (theme.fontFamily) fontStack = `"${String(theme.fontFamily).replace(/["\\]/g, "\\$&")}"`;
		}
		return {
			name: String(theme.name ?? FALLBACK_THEME.name),
			backgroundColor: String(theme.backgroundColor ?? FALLBACK_THEME.backgroundColor),
			primaryColor: String(theme.primaryColor ?? FALLBACK_THEME.primaryColor),
			accentColor: String(theme.accentColor ?? FALLBACK_THEME.accentColor),
			secondaryColor: String(theme.secondaryColor ?? FALLBACK_THEME.secondaryColor),
			fontFamily: typeof theme.fontFamily === "string" ? theme.fontFamily : void 0,
			fontFamilyStack: fontStack ? [fontStack] : [],
			fontWeight: typeof theme.fontWeight === "number" ? theme.fontWeight : void 0,
			fontStyle: theme.fontStyle === "serif" || theme.fontStyle === "mono" ? theme.fontStyle : "sans",
			animationIntensity: theme.animationIntensity === "calm" || theme.animationIntensity === "chaotic" ? theme.animationIntensity : "normal"
		};
	};
	const themeKeyOf = (theme) => JSON.stringify([
		theme.backgroundColor,
		theme.primaryColor,
		theme.accentColor,
		theme.secondaryColor,
		theme.fontFamily,
		theme.fontFamilyStack,
		theme.fontWeight,
		theme.fontStyle,
		theme.animationIntensity
	]);
	/** FoliaSong / 队列条目 → 上游待播栏用的 track（id / title / artist / album / cover / durationMs）。 */
	const trackOf = (song, coverUrl) => ({
		source: String(song?.source ?? "folia"),
		id: String(song?.id ?? song?.ref ?? song?.title ?? "huayu"),
		title: String(song?.title ?? ""),
		artist: String(song?.artist ?? ""),
		album: String(song?.album ?? ""),
		cover: String(coverUrl ?? song?.coverUrl ?? ""),
		durationMs: 0,
		playable: true
	});
	const STAGE_CSS = `
.huayu-host{position:absolute;inset:0;overflow:hidden;background:transparent}
.huayu-host .lyrics-stage{position:absolute;inset:0;z-index:1;overflow:hidden;pointer-events:none;opacity:0;transition:opacity .7s ease}
.huayu-host .lyrics-stage.is-on.is-ready{opacity:1}
.huayu-host .lyrics-stage.is-failed{opacity:0!important}
.huayu-host .lyrics-stage.is-huayu{background:radial-gradient(124% 88% at 50% 40%,#ffffff,#f6f3ef 62%,#ebe7e1 100%),#f7f5f2}
.huayu-host .lyrics-stage.is-huayu.is-bg-off{background:transparent}
.huayu-host .lyrics-stage.is-huayu .huayu-canvas{position:absolute;inset:0;display:block;pointer-events:auto;touch-action:none}
.huayu-host .lyrics-stage.is-huayu .huayu-rail-hit{position:absolute;left:0;top:0;display:none;pointer-events:none}
.huayu-host .lyrics-stage.is-huayu .huayu-input{position:absolute;z-index:3;margin:0;padding:0;border:0;outline:0;resize:none;overflow:hidden;background:transparent;color:transparent;-webkit-text-fill-color:transparent;caret-color:transparent;font:inherit;line-height:1;white-space:pre;pointer-events:auto}
.huayu-host .lyrics-stage.is-huayu .huayu-input::selection{background:transparent;color:transparent;-webkit-text-fill-color:transparent}
.huayu-host .lyrics-stage.is-huayu .huayu-input::-moz-selection{background:transparent;color:transparent}
`;
	/**
	* 挂载一个话语舞台。透明背景由 optionsOf 强制 bgMode='off' 实现：舞台画布 clearRect 后不铺封面底，
	* `.is-bg-off` 把根节点的浅色底也去掉；host 从不设不透明底色，Folia 自己的背景因此贯穿整屏。
	*/
	const mountHuayu = (folium, container, ctx) => {
		const owner = { token: Symbol("huayu-stage") };
		const host = document.createElement("div");
		host.className = "huayu-host";
		host.style.background = "transparent";
		host.style.visibility = "visible";
		container.appendChild(host);
		const style = document.createElement("style");
		style.textContent = STAGE_CSS;
		host.appendChild(style);
		const errorBox = document.createElement("div");
		errorBox.style.cssText = "position:absolute;inset:0;z-index:4;display:none;align-items:center;justify-content:center;padding:24px;text-align:center;color:#f8fafc;background:rgba(12,14,20,.72);text-shadow:0 1px 6px rgba(0,0,0,.85);font:500 14px/1.6 system-ui,sans-serif;pointer-events:none;";
		host.appendChild(errorBox);
		let disposed = false;
		let failed = false;
		let stage = null;
		let visible = read(() => ctx.getDisplay()?.showText, true) !== false;
		host.style.visibility = "visible";
		const fail = (error) => {
			if (failed || disposed) return;
			failed = true;
			read(() => folium.log.error("[huayu] 渲染失败", error));
			errorBox.textContent = translate("话语渲染失败；请检查浏览器是否支持 Canvas 2D。", currentLocale());
			errorBox.style.display = "flex";
		};
		const allLines = Array.isArray(ctx.lines) ? ctx.lines : [];
		let staticIndex = -1;
		if (ctx.staticMode) {
			const raw = Number.isInteger(ctx.staticLineIndex) ? Number(ctx.staticLineIndex) : 0;
			staticIndex = raw >= 0 && raw < allLines.length ? raw : allLines.length > 0 ? 0 : -1;
		}
		let captionMode = captionModeOf(read(() => ctx.getDisplay(), null));
		let wordColors = wordColorsOf(read(() => ctx.getTheme(), null));
		let wordColorsKey = wordColorsKeyOf(wordColors);
		let song = toZiluxSong(ctx, staticIndex, captionMode, wordColors);
		let durationMs = Math.max(0, Math.round(Number(read(() => ctx.getDuration(), 0)) * 1e3));
		const selectedLine = staticIndex >= 0 ? song.lines[0] : null;
		const staticMs = selectedLine ? Math.max(0, selectedLine.timeMs + selectedLine.durationMs - 50) : 0;
		const clockMs = () => ctx.staticMode ? staticMs : Math.max(0, Number(read(() => ctx.lyricTime.get(), 0)) * 1e3);
		const hostSettingsKey = (values) => settingsKeyOf(values) + "|" + (ctx.getDisplay()?.lyricsFontScale || 1);
		const hostOptions = (values) => {
			const result = optionsOf(values);
			result.fontScale *= Math.max(.5, Math.min(3, Number(ctx.getDisplay()?.lyricsFontScale) || 1));
			return result;
		};
		let values = settingsOf(ctx);
		let settingsKey = hostSettingsKey(values);
		let live = hostOptions(values);
		let theme = stageThemeOf(folium, ctx);
		let themeKey = themeKeyOf(theme);
		let coverUrl = read(() => ctx.getCoverUrl(), null);
		let playerSnapshot = EMPTY_PLAYER;
		const syncPlayerSource = () => {
			const queue = [];
			let index = 0;
			let got = false;
			try {
				const playback = folium.playback;
				if (playback && typeof playback.getQueue === "function") {
					let page = playback.getQueue({ limit: 200 });
					const hostCurrent = Number.isFinite(Number(page?.currentIndex)) ? Number(page.currentIndex) : Number.isFinite(Number(page?.index)) ? Number(page.index) : -1;
					if (page && page.kind !== "stage" && Array.isArray(page.items) && hostCurrent >= 0 && !page.items.some((item) => Number(item?.index) === hostCurrent)) {
						const refetch = playback.getQueue({
							offset: Math.max(0, hostCurrent - 100),
							limit: 200
						});
						if (refetch && Array.isArray(refetch.items)) page = refetch;
					}
					if (page && page.kind !== "stage" && Array.isArray(page.items)) {
						for (const item of page.items) {
							if (!item || !item.song) continue;
							const at = Number(item.index);
							if (!Number.isInteger(at) || at < 0) continue;
							queue[at] = trackOf(item.song, item.song.coverUrl);
							got = true;
						}
						if (got) index = hostCurrent >= 0 ? hostCurrent : queue.length;
					}
				}
			} catch (error) {
				read(() => folium.log.warn("[huayu] 读取播放队列失败", error));
			}
			if (!got) {
				queue.length = 0;
				index = 0;
				queue[0] = trackOf(ctx.song || {}, coverUrl);
			}
			let current = queue[index];
			if (!current) {
				current = trackOf(ctx.song || {}, coverUrl);
				queue[index] = current;
			}
			if (coverUrl) current.cover = coverUrl;
			playerSnapshot = {
				positionMs: 0,
				playing: false,
				index,
				queue,
				track: current || null
			};
			activeOwner = owner.token;
			setHuayuFoliaPlayerSource(() => activeOwner === owner.token ? playerSnapshot : EMPTY_PLAYER);
			notifyHuayuFoliaPlayer();
		};
		syncPlayerSource();
		activePlayOwner = owner.token;
		setHuayuFoliaPlayAt((index) => {
			if (disposed || activePlayOwner !== owner.token) return;
			try {
				if (folium.playback && typeof folium.playback.playQueueItem === "function") {
					const result = folium.playback.playQueueItem(Number(index));
					if (result && typeof result.catch === "function") result.catch((error) => read(() => folium.log.warn("[huayu] 待播栏切歌失败", error)));
				}
			} catch (error) {
				read(() => folium.log.warn("[huayu] 待播栏切歌失败", error));
			}
		});
		try {
			stage = createHuayuStage({
				clock: clockMs,
				settings: () => live,
				manual: true,
				readingBounds: () => ctx.getSurface().safeArea,
				showText: () => ctx.getDisplay()?.showText !== false,
				text: (text) => translate(text, currentLocale()),
				onHideContacts: () => {
					live = {
						...live,
						showContacts: false
					};
					force = true;
					lastTs = 0;
				}
			});
			host.appendChild(stage.root);
			stage.setMode("huayu");
			stage.setTheme(theme);
			stage.setSong(song);
			stage.activate();
		} catch (error) {
			fail(error);
		}
		let frameNow = 1e3;
		let lastTs = 0;
		let force = true;
		let settled = false;
		let inputSeen = "";
		let lineSeen = Number(read(() => ctx.getLineIndex(), -1));
		/** 暂停时舞台不推进时间，但输入框、焦点、发送仍要立刻有反馈：读到变化就收敛重绘一次。 */
		const inputStateOf = () => {
			try {
				const input = stage?.root?.querySelector?.(".huayu-input");
				if (!input) return "";
				const focused = typeof input.matches === "function" ? input.matches(":focus") : document.activeElement === input;
				return `${input.value}\u0000${focused ? "1" : "0"}`;
			} catch {
				return "";
			}
		};
		/** 在固定歌词时间上把入场/镜头推进若干帧；只推进临时时钟，不把共享 frameNow 永久拉走。 */
		const warmUp = (steps = 96) => {
			if (!stage || disposed || failed) return;
			const start = frameNow;
			for (let i = 1; i <= steps; i += 1) stage.render(start + i * 1e3 / 60);
			frameNow = start;
		};
		const offFrame = ctx.onFrame((timestamp) => {
			if (disposed || failed || !stage) {
				lastTs = 0;
				return;
			}
			if (Boolean(ctx.staticMode) || Boolean(read(() => ctx.isPaused(), false))) {
				lastTs = 0;
				const nextInput = inputStateOf();
				if (nextInput !== inputSeen) {
					inputSeen = nextInput;
					force = true;
				}
				const nextLine = Number(read(() => ctx.getLineIndex(), -1));
				if (nextLine !== lineSeen) {
					lineSeen = nextLine;
					settled = false;
				}
				if (!settled) try {
					warmUp(96);
					settled = true;
				} catch (error) {
					fail(error);
				}
				else if (force) try {
					warmUp(64);
				} catch (error) {
					fail(error);
				}
				force = false;
				if (stage && !failed) try {
					stage.render(frameNow);
				} catch (error) {
					fail(error);
				}
				return;
			}
			settled = false;
			const dt = lastTs ? Math.min(120, Math.max(0, timestamp - lastTs)) : 1e3 / 60;
			lastTs = timestamp;
			frameNow += dt;
			force = false;
			try {
				stage.render(frameNow);
			} catch (error) {
				fail(error);
			}
		});
		const offChange = ctx.onChange(() => {
			if (disposed) return;
			const nextVisible = read(() => ctx.getDisplay()?.showText, true) !== false;
			if (nextVisible !== visible) {
				visible = nextVisible;
				force = true;
				if (visible) {
					force = true;
					settled = false;
					lastTs = 0;
				}
			}
			const nextCaption = captionModeOf(read(() => ctx.getDisplay(), null));
			const nextDuration = Math.max(0, Math.round(Number(read(() => ctx.getDuration(), 0)) * 1e3));
			if (nextCaption !== captionMode || nextDuration !== durationMs) {
				captionMode = nextCaption;
				durationMs = nextDuration;
				song = toZiluxSong(ctx, staticIndex, captionMode, wordColors);
				try {
					stage?.setSong(song);
				} catch (error) {
					fail(error);
				}
				settled = false;
				force = true;
				lastTs = 0;
			}
			const nextValues = settingsOf(ctx);
			const nextSettingsKey = hostSettingsKey(nextValues);
			if (nextSettingsKey !== settingsKey) {
				const resettle = [
					"splitWords",
					"splitChars",
					"splitChance"
				].some((key) => String(values?.[key] ?? DEFAULTS[key]) !== String(nextValues?.[key] ?? DEFAULTS[key]));
				settingsKey = nextSettingsKey;
				values = nextValues;
				live = hostOptions(values);
				if (resettle) settled = false;
				force = true;
				lastTs = 0;
			}
			const nextCover = read(() => ctx.getCoverUrl(), null);
			if (nextCover !== coverUrl) {
				coverUrl = nextCover;
				song = toZiluxSong(ctx, staticIndex, captionMode, wordColors);
				try {
					stage?.setSong(song);
				} catch (error) {
					fail(error);
				}
				syncPlayerSource();
				settled = false;
				force = true;
				lastTs = 0;
			}
			const nextTheme = stageThemeOf(folium, ctx);
			const nextThemeKey = themeKeyOf(nextTheme);
			if (nextThemeKey !== themeKey) {
				themeKey = nextThemeKey;
				theme = nextTheme;
				try {
					stage?.setTheme(theme);
				} catch (error) {
					fail(error);
				}
				force = true;
				lastTs = 0;
			}
			const nextWordColors = wordColorsOf(read(() => ctx.getTheme(), null));
			const nextWordColorsKey = wordColorsKeyOf(nextWordColors);
			if (nextWordColorsKey !== wordColorsKey) {
				wordColorsKey = nextWordColorsKey;
				wordColors = nextWordColors;
				song = toZiluxSong(ctx, staticIndex, captionMode, wordColors);
				try {
					stage?.setSong(song);
				} catch (error) {
					fail(error);
				}
				settled = false;
				force = true;
				lastTs = 0;
			}
		});
		const offResize = ctx.onResize((size) => {
			if (disposed || !stage) return;
			stage.resize();
			force = true;
			lastTs = 0;
		});
		const onFonts = () => {
			if (disposed || !stage || failed) return;
			try {
				theme = stageThemeOf(folium, ctx);
				themeKey = themeKeyOf(theme);
				stage.setTheme(theme);
				force = true;
				lastTs = 0;
			} catch (error) {
				fail(error);
			}
		};
		if (document.fonts?.addEventListener) document.fonts.addEventListener("loadingdone", onFonts);
		if (document.fonts?.ready) document.fonts.ready.then(() => {
			if (!disposed && !failed) onFonts();
		}).catch(() => {});
		let sizeObserver = null;
		if (typeof ResizeObserver === "function") {
			sizeObserver = new ResizeObserver(() => {
				if (disposed || !stage || failed) return;
				force = true;
				lastTs = 0;
			});
			sizeObserver.observe(host);
		}
		const eventDisposers = [];
		const onQueueChanged = () => {
			if (disposed || !stage) return;
			syncPlayerSource();
			force = true;
			lastTs = 0;
		};
		try {
			if (folium.events && typeof folium.events.on === "function") {
				eventDisposers.push(folium.events.on("playback.queueChanged", onQueueChanged));
				eventDisposers.push(folium.events.on("playback.songChanged", onQueueChanged));
			}
		} catch {}
		return () => {
			disposed = true;
			offFrame();
			offResize();
			offChange();
			for (const dispose of eventDisposers) try {
				dispose();
			} catch {}
			if (sizeObserver) {
				sizeObserver.disconnect();
				sizeObserver = null;
			}
			if (document.fonts?.removeEventListener) document.fonts.removeEventListener("loadingdone", onFonts);
			if (activePlayOwner === owner.token) {
				activePlayOwner = null;
				setHuayuFoliaPlayAt(null);
			}
			if (activeOwner === owner.token) {
				activeOwner = null;
				setHuayuFoliaPlayerSource(() => EMPTY_PLAYER);
			}
			try {
				stage?.deactivate();
				stage?.dispose();
			} catch {}
			stage = null;
			host.remove();
		};
	};
	function activate(folium) {
		folium.registries.visualizers.register({
			id: "huayu",
			label: labelOf("话语"),
			order: 492,
			hostLayers: {
				background: true,
				subtitles: false
			},
			settings: SETTINGS,
			settingsPanel: mountSettingsPanel,
			mount: (container, ctx) => mountHuayu(folium, container, ctx)
		});
	}
	/** 供 Node 行为测试核对的常量：schema 默认值与面板覆盖的键。 */
	const HUAYU_DEFAULTS = DEFAULTS;

//#endregion
exports.HUAYU_DEFAULTS = HUAYU_DEFAULTS;
exports.default = activate;
return exports;
})({});
return ReviewedStage.default;
}
