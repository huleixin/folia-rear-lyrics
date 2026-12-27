//#region src/components/visualizer/workshop/thirdBatch/upstream/huayu/vendor/build/src/ui/huayuSettings.ts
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
const clamp = (value, min, max) => Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : min;
const readNumber = (value, fallback, min, max) => typeof value === "number" && Number.isFinite(value) ? clamp(value, min, max) : fallback;
const readInt = (value, fallback, min, max) => Math.round(readNumber(value, fallback, min, max));
const readBool = (value, fallback) => typeof value === "boolean" ? value : fallback;
const readSideMode = (value, fallback) => value === "random" || value === "alternate" || value === "left" || value === "right" ? value : fallback;
const readOneOf = (value, allowed, fallback) => typeof value === "string" && allowed.includes(value) ? value : fallback;
/** 头像上的字：留空就回默认字，长了下意识裁到 2 个字，避免把圆撑破。 */
const readAvatarText = (value, fallback) => {
	if (typeof value !== "string") return fallback;
	const text = Array.from(value.trim()).slice(0, 2).join("");
	return text.length > 0 ? text : fallback;
};
/** 头像图片：只认 data URL，长度按宿主设置体积兜一个上限。 */
const readImage = (value) => {
	if (typeof value !== "string") return "";
	const text = value.trim();
	if (!text.startsWith("data:image/")) return "";
	return text.length > 9e5 ? "" : text;
};
function normalize(input) {
	const fallback = DEFAULT_HUAYU_SETTINGS;
	const source = input ?? {};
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
		shapePool: HUAYU_SHAPES.map(([id]) => id).filter((id) => Array.isArray(source.shapePool) ? source.shapePool.includes(id) : (source.shapeWeights?.[id] ?? 10) > 0),
		shape: readOneOf(source.shape, HUAYU_SHAPES.map((item) => item[0]), fallback.shape),
		bubbleStyle: readOneOf(source.bubbleStyle, HUAYU_STYLES.map((item) => item[0]), fallback.bubbleStyle),
		enter: readOneOf(source.enter, HUAYU_ENTERS.map((item) => item[0]), fallback.enter),
		exit: readOneOf(source.exit, HUAYU_EXITS.map((item) => item[0]), fallback.exit),
		tilt: readNumber(source.tilt, fallback.tilt, 0, 2),
		avatarLeftText: readAvatarText(source.avatarLeftText, fallback.avatarLeftText),
		avatarRightText: readAvatarText(source.avatarRightText, fallback.avatarRightText),
		avatarLeftImage: readImage(source.avatarLeftImage),
		avatarRightImage: readImage(source.avatarRightImage),
		avatarShape: readOneOf(source.avatarShape, HUAYU_AVATAR_SHAPES.map((item) => item[0]), fallback.avatarShape),
		bgMode: readOneOf(source.bgMode, HUAYU_BACKDROPS.map((item) => item[0]), fallback.bgMode)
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
	live = normalize(value);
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

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/huayu/vendor/build/src/ui/huayuMessageMotifs.ts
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

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/huayu/vendor/build/src/ui/huayuFoliaAdapter.ts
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

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/huayu/vendor/build/src/ui/lyricFont.ts
/** Folium 构建用的最小歌词字体替身：宿主传入完整字体栈，引擎只负责排在最前面。 */
let foliaStack = "";
function lyricFontStack(fallback, _text, _mode) {
	return foliaStack ? `${foliaStack}, ${fallback}` : fallback;
}

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/huayu/vendor/build/src/ui/huayu.ts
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
//#region src/components/visualizer/workshop/thirdBatch/upstream/huayu/vendor/build/src/huayuEngineEntry.ts
/**
* 「话语」独立引擎入口（Folium 移植，构建副本）。
*
* 画面全部来自 Zilux2 v1.3.18 的真实 createHuayuStage（huayu.ts / huayuMessageMotifs.ts）：
* 气泡壳、逐字跟唱、头像、引用、撤回、拆句、会话栏、输入条、镜头与所有动效都没有重写。
* 这个入口只做三件事：
*   1. 把舞台与 huayuSettings 的类型 / 目录（形状、样式、默认值、normalize）一起导出；
*   2. 导出 Folia 适配层（播放器状态 / 点击待播栏 / 封面取色），供 client.mjs 注入；
*   3. 让舞台用手动渲染模式（manual / text 选项在构建副本的 huayu.ts 里做最小修改）。
*/
const catalog = {
	defaults: DEFAULT_HUAYU_SETTINGS,
	shapes: HUAYU_SHAPES,
	styles: HUAYU_STYLES,
	enters: HUAYU_ENTERS,
	exits: HUAYU_EXITS,
	avatarShapes: HUAYU_AVATAR_SHAPES,
	backdrops: HUAYU_BACKDROPS
};

//#endregion
export { DEFAULT_HUAYU_SETTINGS, HUAYU_AVATAR_SHAPES, HUAYU_BACKDROPS, HUAYU_ENTERS, HUAYU_EXITS, HUAYU_SHAPES, HUAYU_STYLES, buildShapeSequence, catalog, createHuayuStage, normalize as normalizeHuayuSettings, notifyHuayuFoliaPlayer, setHuayuFoliaPlayAt, setHuayuFoliaPlayerSource };