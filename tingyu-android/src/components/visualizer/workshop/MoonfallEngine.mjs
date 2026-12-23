/*! Moonfall / 月落星阶 © 2026 KaFuuChino2006 (Zilux2), Folium adapter furry-maimai-fork; TingYu host adaptation 2026-12-22. SPDX-License-Identifier: AGPL-3.0-only. Corresponding source and notices supplied with distribution. */
const moonfallEvent = "zilux2:moonfall-settings";
const palettes = [
	[
		"月金",
		"255,211,108",
		"255,243,190",
		"#01041b",
		"24,61,150"
	],
	[
		"冰蓝",
		"115,211,255",
		"228,250,255",
		"#020e1b",
		"4,92,124"
	],
	[
		"蔷薇",
		"255,151,177",
		"255,231,209",
		"#16081c",
		"98,37,112"
	],
	[
		"翡翠",
		"89,228,192",
		"230,255,201",
		"#011514",
		"9,95,87"
	]
];
const sliders = {
	descent: [
		"移动速度",
		60,
		0,
		140,
		5,
		"%"
	],
	roll: [
		"镜头旋转",
		0,
		-8,
		8,
		.5,
		"°/秒"
	],
	zoom: [
		"镜头远近",
		100,
		72,
		140,
		2,
		"%"
	],
	tilt: [
		"俯视偏角",
		0,
		-14,
		14,
		1,
		"°"
	],
	eccentricity: [
		"绕轴半径",
		0,
		0,
		100,
		5,
		"%"
	],
	sweep: [
		"绕轴速度",
		45,
		0,
		150,
		5,
		"%"
	],
	sway: [
		"左右摇摆",
		0,
		0,
		100,
		5,
		"%"
	],
	bank: [
		"侧倾起伏",
		0,
		0,
		100,
		5,
		"%"
	],
	breath: [
		"推拉幅度",
		0,
		0,
		100,
		5,
		"%"
	],
	spin: [
		"阶梯旋转",
		4,
		-10,
		10,
		.5,
		"°/秒"
	],
	rise: [
		"阶梯起伏",
		65,
		0,
		100,
		5,
		"%"
	],
	width: [
		"阶梯宽度",
		100,
		65,
		140,
		5,
		"%"
	],
	speed: [
		"波浪速度",
		100,
		0,
		200,
		5,
		"%"
	],
	strength: [
		"波峰亮度",
		95,
		0,
		160,
		5,
		"%"
	],
	breadth: [
		"光带宽度",
		95,
		25,
		180,
		5,
		"%"
	],
	spacing: [
		"波峰间距",
		105,
		55,
		180,
		5,
		"%"
	],
	base: [
		"阶梯底光",
		52,
		10,
		100,
		2,
		"%"
	],
	line: [
		"金线粗细",
		90,
		40,
		160,
		5,
		"%"
	],
	threads: [
		"交织光丝",
		70,
		0,
		130,
		5,
		"%"
	],
	runners: [
		"沿线流光",
		75,
		0,
		100,
		5,
		"%"
	],
	runnerSpeed: [
		"流光速度",
		85,
		0,
		180,
		5,
		"%"
	],
	fontSize: [
		"歌词大小",
		100,
		65,
		135,
		5,
		"%"
	],
	letterGap: [
		"字距",
		100,
		0,
		200,
		5,
		"%"
	],
	inset: [
		"距内沿",
		100,
		30,
		170,
		5,
		"%"
	],
	arc: [
		"弧线跨度",
		100,
		65,
		125,
		5,
		"%"
	],
	highlight: [
		"唱词辉光",
		80,
		0,
		150,
		5,
		"%"
	],
	contrast: [
		"文字衬光",
		90,
		0,
		100,
		5,
		"%"
	],
	slide: [
		"沿环滑行幅度",
		100,
		0,
		150,
		5,
		"%"
	],
	entrance: [
		"滑入时间",
		780,
		100,
		1500,
		20,
		" ms"
	],
	exit: [
		"滑出时间",
		840,
		100,
		1500,
		20,
		" ms"
	],
	moonSize: [
		"主月亮大小",
		75,
		35,
		150,
		5,
		"%"
	],
	orbitRadius: [
		"公转半径",
		100,
		0,
		140,
		5,
		"%"
	],
	moonPhase: [
		"初始月相",
		125,
		0,
		360,
		5,
		"°"
	],
	lunarSpeed: [
		"月相变化速度",
		80,
		0,
		200,
		5,
		"%"
	],
	moonOrbit: [
		"月亮公转速度",
		45,
		0,
		170,
		5,
		"%"
	],
	moonHalo: [
		"月晕亮度",
		75,
		0,
		150,
		5,
		"%"
	],
	smallSize: [
		"小月相大小",
		100,
		45,
		160,
		5,
		"%"
	],
	smallSpeed: [
		"小月相变化速度",
		90,
		0,
		180,
		5,
		"%"
	],
	stars: [
		"星空密度",
		75,
		0,
		100,
		5,
		"%"
	],
	dust: [
		"星尘密度",
		55,
		0,
		100,
		5,
		"%"
	],
	bloom: [
		"整体辉光",
		80,
		0,
		150,
		5,
		"%"
	],
	sky: [
		"背景亮度",
		100,
		10,
		150,
		5,
		"%"
	],
	aurora: [
		"极光帷幕",
		65,
		0,
		150,
		5,
		"%"
	],
	astrolabe: [
		"星盘亮度",
		75,
		0,
		150,
		5,
		"%"
	],
	echo: [
		"光环强度",
		80,
		0,
		150,
		5,
		"%"
	],
	sparks: [
		"逐字星火",
		75,
		0,
		150,
		5,
		"%"
	],
	bass: [
		"低频律动",
		65,
		0,
		150,
		5,
		"%"
	]
};
const choices = {
	quality: [
		"渲染质量",
		1,
		[
			"省电",
			"均衡",
			"精细"
		]
	],
	camera: [
		"镜头模式",
		0,
		[
			"平稳移动",
			"固定镜头",
			"自由运镜"
		]
	],
	travelDirection: [
		"移动方向",
		0,
		["向前推进", "向后拉远"]
	],
	intro: [
		"开场穿入",
		0,
		["关闭", "开启"]
	],
	showLyrics: [
		"显示歌词",
		1,
		["关闭", "开启"]
	],
	ocean: [
		"星海光影",
		1,
		["关闭", "开启"]
	],
	showEcho: [
		"换句光环",
		1,
		["关闭", "开启"]
	],
	showAstrolabe: [
		"中心星盘",
		1,
		["关闭", "开启"]
	],
	waveDirection: [
		"光浪方向",
		0,
		["向下", "向上"]
	],
	mainMoon: [
		"主月亮",
		1,
		["关闭", "开启"]
	],
	satellites: [
		"月亮星轨",
		1,
		["关闭", "开启"]
	],
	smallMoons: [
		"外圈小月相",
		1,
		["关闭", "开启"]
	],
	followCover: [
		"配色方式",
		1,
		["固定配色", "跟随封面"]
	],
	palette: [
		"场景配色",
		0,
		palettes.map((p) => p[0])
	],
	arcSide: [
		"歌词沿边位置",
		0,
		[
			"自动选弧",
			"上弧",
			"下弧"
		]
	],
	font: [
		"备用字体",
		1,
		[
			"宋体",
			"黑体",
			"楷体"
		]
	],
	lyricColor: [
		"歌词颜色",
		0,
		[
			"月白",
			"雾紫",
			"珊瑚",
			"跟随场景"
		]
	],
	lyricWave: [
		"唱词光浪",
		1,
		["关闭", "开启"]
	],
	rail: [
		"双线扶手",
		1,
		["关闭", "开启"]
	],
	decor: [
		"边角星盘",
		1,
		["关闭", "开启"]
	],
	constellation: [
		"星座连线",
		1,
		["关闭", "开启"]
	]
};
const fields = {
	...sliders,
	...choices
};
const defaults = Object.fromEntries(Object.entries(fields).map(([key, row]) => [key, row[1]]));
/**
* Folium 移植：设置由 Folia 的 schema 保存，并通过 draft 传给 stage。
* 这里保留上游签名给 stage 的防御分支，但不再读写浏览器存储，也不广播 Zilux2 私有事件。
* （Folia 的 draft 总是存在，因此这条分支不会覆盖调用方传入的设置。）
*/
function readMoonfallSettings() {
	return { ...defaults };
}
//#endregion
//#region third_party/workshop/moonfall/tingyu-modified/engine-src/ui/moonfallCamera.ts
const shaftDuration = 15.6;
const orbitPeriod = 67.6;
const { sin, cos, atan2, hypot, floor } = Math;
function noise(key) {
	let n = Math.imul(key ^ key >>> 16, 2146121005);
	n = Math.imul(n ^ n >>> 15, 2221713035);
	return ((n ^ n >>> 16) >>> 0) / 4294967296;
}
function choreography(key) {
	const keyForNextStair = key + 131071 + 2654435769;
	const random = () => noise(key += 2654435769);
	const sign = () => random() < .5 ? -1 : 1;
	const between = (a, b) => a + (b - a) * random();
	const stair = sign(), gate = sign(), harp = sign(), sea = sign();
	const low = random() < .5, slalom = random() < .5, skim = random() < .5;
	const swing = between(.77, 1.21), bank = between(.23, .41);
	const path = [];
	function orbit(time, angle, r, y, roll, lens, offset) {
		path.push([
			time,
			-sin(angle) * r,
			y,
			-cos(angle) * r,
			angle,
			atan2(-y - .12, r),
			roll,
			lens,
			offset
		]);
	}
	function look(time, x, y, z, tx, ty, tz, roll, lens, offset = 0) {
		path.push([
			time,
			x,
			y,
			z,
			atan2(tx - x, tz - z),
			atan2(ty - y, hypot(tx - x, tz - z)),
			roll,
			lens,
			offset
		]);
	}
	orbit(0, stair * swing * .63, 3.28, low ? -1.65 : -2.74, -stair * .13, 1.22, -.11);
	orbit(1.96, stair * .49, 2.44, -4.1, stair * .13, 1.22, -.065);
	orbit(3.84, stair * .2, .64, -5.08, stair * .18, 1.21, 0);
	const winding = sign(), eccentricity = between(.086, .143);
	for (let i = 0; i < 9; i++) {
		const a = winding * i * 1.41 + stair * .57;
		const y = -4.82 + i * .803;
		path.push([
			5.32 + i * 1.87,
			eccentricity * cos(a),
			y,
			eccentricity * sin(a),
			.24 * sin(a * .52),
			Math.PI * .5 + .096 * sin(a),
			stair * .32 * cos(.94 * i) + .09 * sin(a),
			1.42 + .16 * cos(a * .73),
			0
		]);
	}
	path.push([
		21.92,
		-stair * .13,
		2.32,
		.11,
		.06,
		.96,
		-stair * .23,
		.95,
		0
	]);
	path.push([
		23.56,
		-.19,
		2.19,
		.66,
		.15,
		.08,
		-stair * .08,
		.86,
		0
	]);
	const endOfShaft = path.length;
	const pull = random() < .52;
	look(9.5, -.21, .28, .69, 1, .57, 6, -.1 * gate, .97, .065 * gate);
	look(11.95, 1 + gate * between(1.6, 2.7), pull ? -.79 : 1.77, pull ? 3.15 : 1.44, 1, .57, 6, bank * gate, .95, -.077 * gate);
	look(14, 1 + .39 * gate, pull ? -.56 : 1.96, pull ? 2.15 : 3.31, 1, .57, 6, -.1 * gate, 1.04);
	look(16.35, 1 - gate * between(1.4, 2.05), pull ? 1.63 : -.54, pull ? 2.78 : 3.19, 1, .57, 6, -gate * bank, .98, .083 * gate);
	look(18.15, 1 - gate * .21, .53, 4.23, 1, .57, 6, gate * .12, .86);
	look(19.95, 1, .48, 6.55, .82, .27, 9.74, gate * .45, .76);
	look(22.2, .22 + harp * between(.43, 1.2), slalom ? 1.12 : -1.02, 9.63, -.84, .35, 12.77, -harp * bank, .89);
	look(24.7, -.68 - harp * (slalom ? .89 : 1.63), slalom ? between(-1.64, -.25) : between(-.1, 1.1), 12.77, -.09, .36, 15.26, harp * bank, .95, .066 * harp);
	look(27, .66 + harp * (slalom ? .74 : -.98), slalom ? .93 : 1.53, 15.92, 1.65, .27, 18.36, .05, .83);
	look(29.5, 1.48 - harp * 1.21, slalom ? -.88 : .18, 18.87, 1.21, .32, 21.64, -harp * bank, 1.04, -.08 * harp);
	look(32.3, 1.63, .22, 22.34, 1.4, -.96, 38.5, sea * .12, 1.13, .09 * sea);
	look(35.9, 1.4 + sea * between(3.7, 5.2), skim ? .71 : -3.67, 26.9, 1.42, -1.12, 38.5, -sea * bank, 1.32, -.112 * sea);
	look(39, 1.2 + sea * 1.62, skim ? -1.73 : -1.08, skim ? 28.6 : 31.32, 1.42, -1.12, 38.5, sea * .062, 1.07);
	look(41.8, 1.42 - sea * between(2.3, 4.2), skim ? -3.85 : .48, skim ? 32.14 : 30.37, 1.42, -1.12, 38.5, sea * bank, .93, .112 * sea);
	look(44.04, 1.42 - sea * 1.97, -.41, 34.67, 1.42, -1.12, 38.5, .13 * sea, .86, .11 * sea);
	look(45.83, 1.42 - sea * 1.84, -.82, 38.46, .26, -.14, 48, -.25 * sea, .85);
	look(48, 0, -2.32, 41.21, 0, 0, 48, .08, 1.12, -.048);
	const next = noise(keyForNextStair) < .5 ? -1 : 1;
	orbit(50.14, next * .54, 4.52, -1.69, -next * .18, 1.33, -.09);
	path[path.length - 1][3] += 48;
	for (const p of path.slice(endOfShaft)) p[0] += shaftDuration;
	for (const pose of path) {
		if (pose[0] !== 0) pose[0] += pose[0] < 24 ? between(-.16, .16) : between(-.46, .46);
		pose[6] += between(-.09, .09);
		pose[7] *= between(.91, 1.1);
		pose[8] += between(-.055, .055);
	}
	return path;
}
function createFlight(seed) {
	let current = NaN, keys = [];
	return (seconds, width, height, unit) => {
		const lap = floor(seconds / orbitPeriod);
		const t = seconds - lap * orbitPeriod;
		if (lap !== current) {
			current = lap;
			const segment = (n) => choreography(seed + Math.imul(lap + n, 131071));
			const shift = (p, delta) => [
				p[0] + delta * orbitPeriod,
				p[1],
				p[2],
				p[3] + delta * 48,
				p[4],
				p[5],
				p[6],
				p[7],
				p[8]
			];
			keys = [
				shift(segment(-1).at(-1), -1),
				...segment(0),
				...segment(1).slice(0, 2).map((p) => shift(p, 1))
			];
		}
		let i = 1;
		while (keys[i + 1][0] <= t) i++;
		const a = keys[i - 1], b = keys[i], c = keys[i + 1], d = keys[i + 2];
		const dt = c[0] - b[0], u = (t - b[0]) / dt;
		const [, x, y, z, yaw, pitch, roll, lens, offset] = b.map((value, j) => {
			const enter = (c[j] - a[j]) * dt / (c[0] - a[0]);
			const exit = (d[j] - value) * dt / (d[0] - b[0]);
			return value + (c[j] - value) * u * u * (3 - 2 * u) + u * (1 - u) * ((1 - u) * enter - u * exit);
		});
		return projection(width, height, unit, x, y, z, yaw, pitch, roll, lens, offset);
	};
}
function axialSpeed(options) {
	if (options.camera === 1) return 0;
	return (options.travelDirection ? -1 : 1) * .0035 * options.descent;
}
function createDescent(seed, options = defaults) {
	const offset = noise(seed) * Math.PI * 2;
	return (seconds, width, height, unit) => {
		const t = Math.max(0, seconds);
		const fixed = options.camera === 1, free = options.camera === 2;
		const u = options.intro && !fixed ? Math.min(t / 5.5, 1) : 1;
		const enter = u * u * (3 - 2 * u);
		const sweep = t * options.sweep * .011 + offset;
		const radius = free ? .00195 * options.eccentricity : 0;
		const x = radius * cos(sweep) * enter;
		const z = -3.55 * (1 - enter) + radius * sin(sweep) * enter;
		return projection(width, height, unit, x, (options.intro && !fixed ? -4.2 : -1.82) + t * axialSpeed(options), z, free ? options.sway * .0013 * sin(sweep) : 0, atan2(3.8, 3.55 * (1 - enter)) + enter * options.tilt * Math.PI / 180 + (free ? options.sway * .0012 * cos(sweep) : 0), fixed ? 0 : options.roll * Math.PI / 180 * t + (free ? options.bank * .0016 * sin(sweep) : 0), 1.32 * options.zoom * .01 * (1 + (free ? options.breath * .001 * cos(sweep * .72) : 0)), 0);
	};
}
function projection(width, height, unit, x, y, z, yaw, pitch, roll, lens, offset) {
	const cs = cos(yaw), sn = sin(yaw), k = cos(pitch), s = sin(pitch), cb = cos(roll), sb = sin(roll), f = lens * unit;
	const cx = (.5 + offset) * width, cy = height * .49;
	function view(X, Y, Z) {
		const dx = X - x, dy = Y - y, dz = Z - z;
		const side = cs * dx - sn * dz, forward = cs * dz + sn * dx;
		const up = k * dy - s * forward, depth = s * dy + k * forward;
		return [
			cb * side - sb * up,
			sb * side + cb * up,
			depth
		];
	}
	function projectView([a, b, depth]) {
		const scale = f / Math.max(.09, depth);
		return [
			cx + a * scale,
			cy + b * scale,
			scale,
			depth
		];
	}
	function project(X, Y, Z) {
		return projectView(view(X, Y, Z));
	}
	return {
		x,
		y,
		z,
		yaw,
		pitch,
		roll,
		f,
		cx,
		cy,
		project,
		view,
		projectView
	};
}
function moonfallControls(canvas) {
	const home = {
		yaw: 0,
		tilt: 0,
		distance: 1,
		x: 0,
		y: 0,
		z: 0
	};
	const current = { ...home }, goal = { ...home };
	const keys = Object.keys(home);
	const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
	const pointers = /* @__PURE__ */ new Map();
	const events = new AbortController();
	const options = { signal: events.signal };
	let base;
	let panning = false, moving = false, moved = false, last = 0, radius = 1.9;
	function wake() {
		if (!moving) last = performance.now() - 16;
		moving = true;
	}
	function shift(dx, dy, distance) {
		if (!base) return;
		const yaw = base.yaw + goal.yaw, pitch = base.pitch + goal.tilt;
		const scale = radius * distance / base.f;
		const side = (cos(base.roll) * dx + sin(base.roll) * dy) * scale;
		const down = (cos(base.roll) * dy - sin(base.roll) * dx) * scale;
		goal.x += cos(yaw) * side - sin(yaw) * sin(pitch) * down;
		goal.y += cos(pitch) * down;
		goal.z -= sin(yaw) * side + cos(yaw) * sin(pitch) * down;
		const factor = Math.max(1, hypot(goal.x, goal.y, goal.z) / 3.5);
		goal.x /= factor;
		goal.y /= factor;
		goal.z /= factor;
	}
	function zoom(x, y, ratio) {
		if (!base) return;
		const bounds = canvas.getBoundingClientRect();
		const distance = clamp(goal.distance * ratio, .36, 2.85);
		shift(x - bounds.left - base.cx, y - bounds.top - base.cy, goal.distance - distance);
		goal.distance = distance;
		wake();
	}
	canvas.addEventListener("pointerdown", (e) => {
		if (e.button > 2 || pointers.size >= 2) return;
		e.preventDefault();
		canvas.setPointerCapture(e.pointerId);
		if (!pointers.size) panning = e.button !== 0;
		pointers.set(e.pointerId, {
			x: e.clientX,
			y: e.clientY
		});
	}, options);
	canvas.addEventListener("pointermove", (e) => {
		const point = pointers.get(e.pointerId);
		if (!point) return;
		const x = e.clientX, y = e.clientY, dx = x - point.x, dy = y - point.y;
		if (pointers.size === 2) {
			const other = [...pointers.values()].find((p) => p !== point);
			const ratio = Math.max(1, hypot(point.x - other.x, point.y - other.y)) / Math.max(1, hypot(x - other.x, y - other.y));
			shift(-dx * .5, -dy * .5, goal.distance);
			zoom((x + other.x) * .5, (y + other.y) * .5, ratio);
		} else if (panning) shift(-dx, -dy, goal.distance);
		else {
			goal.yaw += dx * .0059;
			goal.tilt = clamp(goal.tilt + dy * .004, -1.88, 1.88);
		}
		point.x = x;
		point.y = y;
		wake();
	}, options);
	for (const type of [
		"pointerup",
		"pointercancel",
		"lostpointercapture"
	]) canvas.addEventListener(type, (e) => pointers.delete(e.pointerId), options);
	canvas.addEventListener("contextmenu", (e) => e.preventDefault(), options);
	canvas.addEventListener("wheel", (e) => {
		if (e.ctrlKey) return;
		e.preventDefault();
		const pixels = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? canvas.clientHeight : 1;
		zoom(e.clientX, e.clientY, Math.exp(e.deltaY * pixels * .00142));
	}, {
		...options,
		passive: false
	});
	canvas.addEventListener("dblclick", (e) => {
		e.preventDefault();
		e.stopPropagation();
		current.yaw -= Math.round(current.yaw / (2 * Math.PI)) * 2 * Math.PI;
		Object.assign(goal, home);
		wake();
	}, options);
	function cancelDrag() {
		for (const id of pointers.keys()) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
		pointers.clear();
	}
	return {
		needsFrame: () => moving,
		get moved() {
			return moved;
		},
		cancelDrag,
		update(camera, width, height, unit, now) {
			base = camera;
			radius = 1.9 + Math.max(0, -base.z - .2);
			if (moving) {
				const k = 1 - Math.exp(-Math.max(0, now - last) * .012);
				last = now;
				moving = false;
				for (const key of keys) {
					current[key] += (goal[key] - current[key]) * k;
					if (Math.abs(goal[key] - current[key]) < 1e-4) current[key] = goal[key];
					else moving = true;
				}
				moved = keys.some((key) => current[key] !== home[key]);
			}
			if (!moved) return base;
			const yaw = base.yaw + current.yaw, pitch = base.pitch + current.tilt;
			const reach = radius * current.distance;
			return projection(width, height, unit, base.x + current.x + radius * cos(base.pitch) * sin(base.yaw) - reach * cos(pitch) * sin(yaw), base.y + current.y + radius * sin(base.pitch) - reach * sin(pitch), base.z + current.z + radius * cos(base.pitch) * cos(base.yaw) - reach * cos(pitch) * cos(yaw), yaw, pitch, base.roll, base.f / unit, 0);
		},
		dispose() {
			events.abort();
			cancelDrag();
		}
	};
}
//#endregion
//#region third_party/workshop/moonfall/tingyu-modified/engine-src/ui/moonfallScore.ts
const glyphWidth = (ch) => ch.codePointAt(0) < 128 ? .54 : 1;
const widthOf = (text) => Array.from(text).reduce((n, ch) => n + glyphWidth(ch), 0);
/** 把 Folia 宿主给的 UTF-16 关键词区间（相对完整歌词行）落到 trim 后的每个码点上。 */
function keywordColors(rawText, text, ranges) {
	const glyphs = Array.from(text);
	if (!ranges?.length) return glyphs.map(() => null);
	const lead = rawText.length - rawText.trimStart().length;
	const out = [];
	let offset = lead;
	for (const ch of glyphs) {
		let color = null;
		for (const range of ranges) if (offset >= range.startOffset && offset < range.endOffset) {
			color = range.color;
			break;
		}
		out.push(color);
		offset += ch.length;
	}
	return out;
}
function split(text, span) {
	const chars = Array.from(text);
	const width = widthOf(text);
	const pages = Math.max(1, Math.ceil(width / 21), Math.min(Math.ceil(width / 14), Math.floor(span / 1800)));
	const parts = [];
	let remaining = width;
	for (let n = pages; n > 1; n--) {
		const target = remaining / n;
		let cut = 1, cost = Infinity, sum = 0;
		for (let i = 0; i < chars.length - 1; i++) {
			sum += glyphWidth(chars[i]);
			const score = Math.abs(sum - target) + (/[，。！？、,.!?\s]/.test(chars[i]) ? 0 : 2.6);
			if (score < cost) {
				cost = score;
				cut = i + 1;
			}
			if (sum > target + 3) break;
		}
		const part = chars.splice(0, cut).join("");
		remaining -= widthOf(part);
		parts.push(part);
	}
	return [...parts, chars.join("")];
}
function lighting(line, text, end) {
	const chars = Array.from(text);
	const words = line.words ?? [];
	const timed = words.map((w) => w.text).join("").replace(/\s/g, "") === text.replace(/\s/g, "");
	const ticks = [];
	if (timed) for (const w of words) {
		const length = Array.from(w.text.replace(/\s/g, "")).length;
		for (let i = 0; i < length; i++) ticks.push(w.startMs + (w.endMs - w.startMs) * i / length);
	}
	let j = 0;
	const span = Math.min(end - line.timeMs, line.durationMs || Infinity);
	return chars.map((ch, i) => {
		const tick = ticks[j];
		if (ch.trim()) j++;
		if (tick >= line.timeMs && tick < end) return tick;
		return line.timeMs + span * .73 * i / Math.max(1, chars.length - 1);
	});
}
function moonfallScore(lines, first) {
	const score = [];
	for (let i = first; i < lines.length; i++) {
		const line = lines[i], rawText = typeof line.text === "string" ? line.text : "", text = rawText.trim(), start = line.timeMs;
		const end = lines[i + 1]?.timeMs ?? start + (line.durationMs || 5200);
		if (!text || end <= start) continue;
		const lights = lighting(line, text, end);
		const glyphColors = keywordColors(rawText, text, line.keywordRanges);
		const last = score.at(-1);
		if (last && last.end === start && end - last.start <= 3400 && (last.end - last.start < 1250 || end - start < 1050) && widthOf(last.text) + widthOf(text) < 14) {
			last.text += " " + text;
			last.lights.push(start, ...lights);
			if (!last.colors) last.colors = [];
			last.colors.push(null, ...glyphColors);
			last.end = end;
			continue;
		}
		const parts = split(text, end - start);
		let pos = 0;
		parts.forEach((raw, index) => {
			const length = Array.from(raw).length;
			const offset = pos + raw.length - raw.trimStart().length;
			pos += length;
			const chunk = raw.trim();
			if (!chunk) return;
			const a = start + (end - start) * index / parts.length;
			const b = start + (end - start) * (index + 1) / parts.length;
			score.push({
				text: chunk,
				start: a,
				end: b,
				lights: lights.slice(offset, offset + Array.from(chunk).length),
				colors: glyphColors.slice(offset, offset + Array.from(chunk).length)
			});
		});
	}
	return score;
}
function transitionWindow(cue, entrance, exit) {
	const span = cue.end - cue.start;
	return {
		pre: Math.min(entrance, span * .32),
		tail: Math.min(exit, span * .32)
	};
}
function phrasesAt(score, clock, entrance, exit) {
	let lo = 0, hi = score.length;
	while (lo < hi) {
		const mid = lo + hi >>> 1;
		if (score[mid].end <= clock - exit) lo = mid + 1;
		else hi = mid;
	}
	const visible = [];
	for (let i = lo; i < score.length && score[i].start < clock + entrance; i++) {
		const cue = score[i];
		const { pre, tail } = transitionWindow(cue, entrance, exit);
		if (clock >= cue.start - pre && clock < cue.end + tail) visible.push(cue);
	}
	return visible;
}
//#endregion
//#region third_party/workshop/moonfall/tingyu-modified/engine-src/ui/moonfallPalette.ts
function channels(hex) {
	const n = Number.parseInt(hex.slice(1), 16);
	return [
		n >> 16,
		n >> 8 & 255,
		n & 255
	];
}
function tones(hex) {
	const rgb = channels(hex);
	const low = Math.min(...rgb);
	const span = Math.max(...rgb) - low;
	return (floor, peak) => rgb.map((v) => Math.round(peak - (peak - floor) * (span + low - v) / Math.max(42, span))).join(",");
}
function moonfallPalette(settings, cover) {
	const [, gold, pale, sky, nebula] = palettes[settings.palette];
	const [pearl, tint] = [
		["234,249,255", "128,193,255"],
		["250,241,255", "192,151,255"],
		["255,242,233", "255,156,147"],
		[pale, gold]
	][settings.lyricColor];
	const swatches = cover && settings.followCover ? [.../* @__PURE__ */ new Set([cover.dominant, ...cover.palette])].filter((hex) => /^#[\da-f]{6}$/i.test(hex)) : [];
	if (!swatches.length) return {
		gold,
		pale,
		pearl,
		tint,
		sky: channels(sky).join(","),
		nebula,
		mist: "5,26,90",
		horizon: "11,28,90",
		dusk: "20,13,72",
		dust: "24,61,150",
		haze: "35,30,112",
		shaft: "8,38,113",
		star: "175,204,255",
		blue: "113,169,255",
		inkBlue: "119,164,248",
		amber: "231,166,61",
		glass: "23,59,124",
		glassShade: "15,37,89",
		glassEdge: "56,76,120",
		riser: "167,130,65",
		riserShade: "68,63,65",
		riserEdge: "152,109,43",
		moon: "247,203,70",
		moonShadow: "5,21,65",
		moonGlow: "24,59,146",
		phaseShadow: "4,19,53",
		phaseLight: "255,248,211",
		phaseMid: "255,219,128",
		phaseDark: "143,90,52",
		lyricShadow: "2,9,39",
		lyricLight: "255,255,255",
		glint: "255,255,249"
	};
	const base = tones(swatches[0]);
	const edge = tones(swatches[1] ?? swatches[0]);
	const light = tones(swatches[2] ?? swatches[0]);
	return {
		sky: base(2, 23),
		nebula: base(16, 117),
		mist: base(5, 77),
		horizon: light(8, 72),
		dusk: edge(6, 56),
		dust: base(20, 125),
		haze: light(18, 95),
		shaft: base(7, 92),
		blue: light(105, 248),
		inkBlue: base(106, 237),
		star: light(172, 255),
		gold: edge(93, 255),
		pale: edge(186, 255),
		amber: edge(56, 224),
		glass: base(17, 116),
		glassShade: base(12, 76),
		glassEdge: light(45, 110),
		riser: edge(48, 147),
		riserShade: base(29, 63),
		riserEdge: edge(40, 134),
		moon: edge(91, 252),
		moonShadow: base(4, 46),
		moonGlow: light(26, 130),
		phaseShadow: base(3, 43),
		phaseLight: edge(207, 255),
		phaseMid: edge(118, 255),
		phaseDark: edge(49, 141),
		pearl: light(219, 255),
		tint: light(140, 255),
		lyricShadow: base(2, 26),
		lyricLight: light(244, 255),
		glint: edge(238, 255)
	};
}
function blendMoonfall(from, to) {
	const keys = Object.keys(to);
	const pairs = keys.map((key) => [from[key].split(",").map(Number), to[key].split(",").map(Number)]);
	return (amount) => {
		const result = { ...to };
		keys.forEach((key, i) => {
			const [a, b] = pairs[i];
			result[key] = a.map((v, j) => Math.round(v + (b[j] - v) * amount)).join(",");
		});
		return result;
	};
}
//#endregion
//#region third_party/workshop/moonfall/tingyu-modified/engine-src/ui/lyricFont.ts
const listeners = /* @__PURE__ */ new Set();
function onLyricFont(listener) {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}
/** 宿主栈非空时只用宿主栈；为空才回退到上游根据「备用字体」选出的字族。 */
function lyricFontStack(fallback, _text, _mode) {
	return fallback;
}
//#endregion
//#region third_party/workshop/moonfall/tingyu-modified/engine-src/ui/moonfallStage.ts
const cameraPath = createDescent;
const stairsOnly = cameraPath !== createFlight;
function createTreadShape(q, n, r, a, b, mid, alpha, shade) {
	return {
		q,
		n,
		r,
		a,
		b,
		mid,
		alpha,
		shade
	};
}
/** 月落星阶。由歌词页统一调度，暂停、跳转和多窗口都以播放器时间为准。 */
function createMoonfallStage(draft, host) {
	const settings = draft ?? readMoonfallSettings();
	let dirty = true, lastDraft = "", paletteKey = "";
	function reload(event) {
		if (event instanceof StorageEvent && event.key !== "zilux2.moonfall.settings") return;
		Object.assign(settings, readMoonfallSettings());
		dirty = true;
	}
	if (!draft) {
		window.addEventListener(moonfallEvent, reload);
		window.addEventListener("storage", reload);
	}
	const fontsChanged = () => {
		dirty = true;
	};
	const offFont = host ? () => {} : onLyricFont(fontsChanged);
	let hostDpr = host?.maxDpr() ?? Infinity;
	let rearReading;
	function drawRearLyrics(draw) {
		if (!rearReading) {
			draw();
			return;
		}
		c.save();
		c.beginPath();
		c.rect(rearReading.left, rearReading.top, rearReading.width, rearReading.height);
		c.clip();
		try {
			draw();
		} finally {
			c.restore();
		}
	}
	document.fonts.addEventListener("loadingdone", fontsChanged);
	const root = document.createElement("div");
	root.className = "lyrics-stage is-moonfall";
	const screenElement = document.createElement("canvas");
	const controls = moonfallControls(screenElement);
	root.append(screenElement);
	const surface = screenElement.getContext("2d", { alpha: true });
	const { PI, sin, cos, abs, atan2, exp, hypot, pow, min, max, floor, round } = Math;
	const tau = PI * 2;
	const wrap = (x, n = 1) => (x % n + n) % n;
	const clamp = (x) => min(1, max(0, x)), lerp = (a, b, p) => a + (b - a) * p;
	const ramp = (a, b, p) => clamp((p - a) / (b - a));
	function smooth(a, b, t) {
		let x = ramp(a, b, t);
		return x * x * (3 - 2 * x);
	}
	function canvas(w, h) {
		const s = document.createElement("canvas");
		s.width = round(w);
		s.height = round(h);
		return s.getContext("2d");
	}
	let sky = canvas(8, 8);
	const light = canvas(8, 8), blur = canvas(8, 8), mist = canvas(8, 8);
	let c = surface, W = 0, H = 0, unit = 0, dpr = 1, small = false, phase = 0, cycle = 0, u = 0, stairWeight = 0;
	let focus, cam;
	const sessionSeed = Math.floor(Math.random() * 4294967296);
	let trackSeed = sessionSeed, flight = cameraPath(trackSeed, settings), linePhase = 0, direction = 1;
	let time = 0, helixZ = 0, secondsInFlight = 0;
	let seed = 76209;
	const rnd = () => (seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296;
	let targetTheme = moonfallPalette(settings, null);
	let theme = targetTheme;
	let { gold, pale, blue, inkBlue, amber } = theme;
	let lastCover = null;
	let fade;
	let mix = 1;
	const paints = /* @__PURE__ */ new Map();
	const halos = /* @__PURE__ */ new Map();
	function color(rgb, a) {
		let ramp = paints.get(rgb);
		if (!ramp) {
			if (paints.size >= 64) paints.clear();
			ramp = [];
			paints.set(rgb, ramp);
		}
		const alpha = round(clamp(a) * 255);
		return ramp[alpha] ??= "rgba(" + rgb + "," + (alpha / 255).toFixed(4) + ")";
	}
	const keywordRgbs = /* @__PURE__ */ new Map();
	let colorProbe = null;
	function keywordRgb(css) {
		const key = String(css ?? "").trim();
		if (!key) return "";
		const known = keywordRgbs.get(key);
		if (known !== void 0) return known;
		let rgb = "";
		const readHex = (value) => {
			const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
			if (!hex) return "";
			const digits = hex[1].length === 3 ? hex[1].split("").map((c) => c + c).join("") : hex[1];
			return [
				0,
				2,
				4
			].map((i) => parseInt(digits.slice(i, i + 2), 16)).join(",");
		};
		rgb = readHex(key);
		if (!rgb) {
			if (!colorProbe) colorProbe = canvas(1, 1);
			colorProbe.fillStyle = "#000000";
			colorProbe.fillStyle = key;
			const normalized = String(colorProbe.fillStyle);
			rgb = readHex(normalized);
			if (!rgb) {
				const m = /^rgba?\(\s*([0-9.]+)[,\s]+([0-9.]+)[,\s]+([0-9.]+)/i.exec(normalized);
				if (m) rgb = [
					m[1],
					m[2],
					m[3]
				].map((n) => Math.round(Number(n))).join(",");
			}
		}
		if (keywordRgbs.size >= 64) keywordRgbs.clear();
		keywordRgbs.set(key, rgb);
		return rgb;
	}
	function mixRgb(rgb, other, amount) {
		return rgb.split(",").map((n, i) => Math.round(Number(n) + (other[i] - Number(n)) * amount)).join(",");
	}
	function point(x, y, r, fill) {
		if (r < .05) return;
		c.fillStyle = fill;
		c.beginPath();
		c.arc(x, y, r, 0, tau);
		c.fill();
	}
	function stroke(x, y, X, Y, w, col) {
		c.strokeStyle = col;
		c.lineWidth = w;
		c.beginPath();
		c.moveTo(x, y);
		c.lineTo(X, Y);
		c.stroke();
	}
	function halo(x, y, r, col, strength, ctx = c) {
		if (strength < 1 / 510 || r <= 0) return;
		if (r > 256 || ctx === sky || strength > 1) {
			paintHalo(ctx, x, y, r, col, strength);
			return;
		}
		let sprite = halos.get(col);
		if (!sprite) {
			if (halos.size >= 24) halos.clear();
			const image = canvas(96, 96);
			paintHalo(image, 48, 48, 48, col, 1);
			sprite = image.canvas;
			halos.set(col, sprite);
		}
		const alpha = ctx.globalAlpha;
		ctx.globalAlpha = alpha * strength;
		ctx.drawImage(sprite, x - r, y - r, 2 * r, 2 * r);
		ctx.globalAlpha = alpha;
	}
	function paintHalo(ctx, x, y, r, col, strength) {
		const g = ctx.createRadialGradient(x, y, 0, x, y, r);
		g.addColorStop(0, color(col, strength));
		g.addColorStop(.12, color(col, strength * .71));
		g.addColorStop(.33, color(col, strength * .33));
		g.addColorStop(.65, color(col, strength * .068));
		g.addColorStop(1, color(col, 0));
		ctx.fillStyle = g;
		ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
	}
	function diamond(x, y, r, a, tilt = 0) {
		if (a <= .001) return;
		halo(x, y, 3.8 * r, gold, a * .42);
		c.save();
		c.translate(x, y);
		c.rotate(tilt);
		c.scale(r, r);
		c.fillStyle = color(pale, a);
		c.fill(starShape);
		c.restore();
	}
	const starShape = new Path2D("M0 -1 Q.045 -.09 .7 0 Q.045 .09 0 1 Q-.045 .09 -.7 0 Q-.045 -.09 0 -1");
	function gradient(x, y, X, Y, stops) {
		let g = c.createLinearGradient(x, y, X, Y);
		for (let [at, col] of stops) g.addColorStop(at, col);
		return g;
	}
	const stars = Array.from({ length: 1220 }, () => [
		rnd() * 2 - 1,
		rnd() * 2 - 1,
		rnd(),
		rnd(),
		rnd() * tau
	]);
	const groups = Array.from({ length: 18 }, () => {
		let x = 0, y = 0;
		const vertices = Array.from({ length: 5 + floor(rnd() * 6) }, () => [x += (rnd() - .5) * .32, y += (rnd() - .5) * .32]);
		return [
			rnd() * tau,
			.42 + rnd() * 1.7,
			rnd(),
			vertices
		];
	});
	const dust = Array.from({ length: 163 }, () => [
		rnd(),
		rnd(),
		rnd(),
		rnd(),
		rnd()
	]);
	const grain = canvas(193, 193);
	const noiseTile = grain.createImageData(193, 193);
	for (let i = 0; i < noiseTile.data.length; i += 4) {
		const v = rnd() + rnd() - 1;
		noiseTile.data[i] = noiseTile.data[i + 1] = noiseTile.data[i + 2] = v > 0 ? 255 : 0;
		noiseTile.data[i + 3] = abs(v) * 5;
	}
	grain.putImageData(noiseTile, 0, 0);
	function makeSky() {
		const theme = targetTheme;
		seed = 1001;
		sky.canvas.width = surface.canvas.width;
		sky.canvas.height = surface.canvas.height;
		sky.setTransform(dpr, 0, 0, dpr, 0, 0);
		sky.fillStyle = color(theme.sky, 1);
		sky.fillRect(0, 0, W, H);
		halo(.41 * W, .48 * H, unit * 1.12, theme.nebula, .66, sky);
		halo(.89 * W, .16 * H, unit * .83, theme.mist, .62, sky);
		halo(.18 * W, .96 * H, unit * .72, theme.horizon, .52, sky);
		halo(.68 * W, .87 * H, unit * .72, theme.dusk, .33, sky);
		for (let j = 0; j < 310; j++) {
			let x = rnd(), y = .83 - x * .66 + (rnd() + rnd() + rnd() - 1.5) * .28;
			halo(x * W, y * H, (.02 + pow(rnd(), 3) * .24) * unit, j % 2 ? theme.dust : theme.haze, .012 + rnd() * .027, sky);
		}
		sky.fillStyle = sky.createPattern(grain.canvas, "repeat");
		sky.fillRect(0, 0, W, H);
	}
	let renderQuality = -1;
	const dialTicks = [new Path2D(), new Path2D()];
	const dialStars = [];
	function buildDial() {
		const r = unit * .586, scale = unit / 900;
		dialStars.length = 0;
		dialTicks[0] = new Path2D();
		dialTicks[1] = new Path2D();
		for (let j = 0; j < 180; j++) {
			const a = tau * (j + 1) / 180;
			const x = -sin(a), y = cos(a);
			const big = j % 15 === 0;
			const path = dialTicks[big ? 1 : 0];
			const end = r + (big ? 15 : j % 3 === 0 ? 9 : 4) * scale;
			path.moveTo(x * r, y * r);
			path.lineTo(x * end, y * end);
			if (big) dialStars.push([
				x * (r + 24 * scale),
				y * (r + 24 * scale),
				a
			]);
		}
	}
	function resize() {
		W = root.clientWidth;
		H = root.clientHeight;
		renderQuality = settings.quality;
		const maxWidth = [
			1280,
			1920,
			2880
		][renderQuality];
		dpr = min(2, hostDpr, maxWidth / W, maxWidth * .67 / H, max(devicePixelRatio, renderQuality === 2 ? 1.5 : 1));
		unit = min(H, W / 1.6);
		buildDial();
		small = W / H < 1.14;
		for (let a of [surface, light]) {
			a.canvas.width = round(W * dpr);
			a.canvas.height = round(H * dpr);
		}
		const scale = [
			.22,
			.29,
			.36
		][renderQuality];
		for (let a of [blur, mist]) {
			a.canvas.width = max(1, round(W * dpr * scale));
			a.canvas.height = max(1, round(H * dpr * scale));
		}
		makeSky();
	}
	function makeMoon() {
		seed = 5297;
		const rgb = targetTheme.moon.split(",").map(Number);
		const m = canvas(360, 360);
		const img = m.createImageData(360, 360);
		for (let y = 0; y < 360; y++) for (let x = 0; x < 360; x++) {
			const r = hypot(x - 180, y - 180);
			const l = 15 * sin(x * .064 + y * .02) + 9 * sin(y * .103 - x * .09) + 11 * cos(.2 * x) * cos(.19 * y);
			const k = 36 * (rnd() + rnd() - 1) + l + 22 * sin(x * .012) + 38 * exp((r - 178) / 15);
			const b = 4 * (x + 360 * y);
			for (let i = 0; i < 3; i++) img.data[b + i] = rgb[i] + k * (.45 + (255 - rgb[i]) * .005);
			img.data[b + 3] = 255 * clamp(180 - r);
		}
		m.putImageData(img, 0, 0);
		return m.canvas;
	}
	let moon = makeMoon();
	function softLayer(draw, r, opacity = 1) {
		const target = c;
		c = mist;
		const scale = mist.canvas.width / W;
		c.setTransform(scale, 0, 0, scale, 0, 0);
		c.clearRect(0, 0, W, H);
		c.save();
		draw();
		c.restore();
		c = target;
		composite(mist.canvas, r, opacity);
	}
	function composite(source, r, opacity) {
		const w = blur.canvas.width, height = blur.canvas.height;
		blur.clearRect(0, 0, w, height);
		blur.filter = "blur(" + r * w / W + "px)";
		blur.drawImage(source, 0, 0, w, height);
		blur.filter = "none";
		c.save();
		c.globalCompositeOperation = "lighter";
		c.globalAlpha = opacity;
		c.drawImage(blur.canvas, 0, 0, W, H);
		c.restore();
	}
	const seconds = 5.2, total = orbitPeriod, origin = .56, N = 80, stride = 8;
	let caption = "", anchor = 0;
	const rad = tau / N, pitch = 2.11;
	let beat = 0;
	let tideAge = 1, tideLight = 0;
	let h = 1, travel = 0, turn = 0;
	let shaftY = 0, entranceY = 0;
	function camera(t, now) {
		({cycle, phase, travel, turn} = motionAt(t));
		h = unit / 900;
		time = t;
		cam = flight(t, W, H, unit);
		shaftY = cam.y;
		if (stairsOnly) {
			entranceY = min(0, t * axialSpeed(settings));
			cam = controls.update(cam, W, H, unit, now);
			stairWeight = 1;
			const enter = settings.intro && settings.camera !== 1 ? smooth(1.25, 5.5, t) : 1;
			const angle = t * .00286 * settings.moonOrbit + 1.94;
			const radius = enter * (.632 + .022 * sin(angle * 2)) * settings.orbitRadius * .01;
			focus = project(radius * cos(angle), lerp(-.095, shaftY + 2.42 + .14 * cos(angle * 2), enter), radius * sin(angle));
			return;
		}
		secondsInFlight = wrap(t, total) - shaftDuration;
		stairWeight = 1 - smooth(5.33, 6.07, secondsInFlight) + smooth(46.8, 47.6, secondsInFlight);
		helixZ = secondsInFlight < 26 ? 0 : 48;
		const drift = smooth(-11, -4.7, secondsInFlight) * smooth(5, 2, secondsInFlight);
		focus = project(.72 * drift, -.095, -.31 * drift);
	}
	function project(x, y, z) {
		return cam.project(x, y, helixZ - z);
	}
	function stepY(q, t = time) {
		const wave = t * settings.speed * .01;
		return q * pitch / N + settings.rise * .01 * (.116 * sin(.142 * q - 1.46 * wave) + .027 * sin(.327 * q + .91 * wave));
	}
	function radius(q) {
		return .455 + settings.width * .01 * (.6 + 64e-5 * settings.rise * sin(q * .142 - time * .0146 * settings.speed) + .048 * cos(2 * q * rad - phase) + .036 * sin(q * rad * 3 + phase * 2));
	}
	const axes = /* @__PURE__ */ new Float64Array(1320);
	let axisStart = 0;
	function orbit(q, r, dy = 0, da = 0) {
		if (stairsOnly && !da && Number.isInteger(q) && q >= axisStart && q < axisStart + 440) {
			const i = (q - axisStart) * 3;
			return project(r * axes[i], axes[i + 1] + dy, r * axes[i + 2]);
		}
		const a = q * rad + turn + da;
		return project(r * cos(a), stepY(q) + dy, r * sin(a));
	}
	function segment(a, b, w, col) {
		if (a[0] < -w && b[0] < -w || a[1] < -w && b[1] < -w || a[0] > W + w && b[0] > W + w || a[1] > H + w && b[1] > H + w) return;
		stroke(a[0], a[1], b[0], b[1], w, col);
	}
	function grad(a, b, stops) {
		return gradient(a[0], a[1], b[0], b[1], stops);
	}
	function poly(points, fill) {
		c.beginPath();
		for (const p of points) c.lineTo(p[0], p[1]);
		c.closePath();
		c.fillStyle = fill;
		c.fill();
	}
	function arc(x, y, r, w, col, start = 0, len = tau, dash = []) {
		c.strokeStyle = col;
		c.lineWidth = w;
		c.setLineDash(dash);
		c.beginPath();
		c.arc(x, y, r, start, start + len);
		c.stroke();
		c.setLineDash([]);
	}
	function bead(p, r, col) {
		point(p[0], p[1], r, col);
	}
	function spark(p, r, a, roll = 0) {
		diamond(p[0], p[1], r, a, roll);
	}
	function glow(p, r, col, a) {
		if (p[0] < -r || p[1] < -r || p[0] > W + r || p[1] > H + r) return;
		halo(p[0], p[1], r, col, a);
	}
	function streak(a, b, w, col, alpha) {
		segment(a, b, w, grad(a, b, [
			[0, color(col, 0)],
			[.8, color(col, .5 * alpha)],
			[1, color(col, alpha)]
		]));
	}
	function starField() {
		const driftX = -.21 * cam.yaw * unit, driftY = -.17 * cam.pitch * unit;
		const cs = cos(cam.roll * .58), sn = sin(cam.roll * .58);
		for (let i = 0; i < stars.length * settings.stars / 100; i++) {
			const [x, y, z, l, q] = stars[i], a = phase + q;
			const dx = x * W * .57 + driftX, dy = y * H * .57 + driftY;
			const sx = wrap(cs * dx - sn * dy + (.008 + .027 * z) * unit * sin(a) + .55 * W, 1.1 * W) - .05 * W;
			const sy = wrap(sn * dx + cs * dy + (.005 + .031 * z) * unit * cos(a) + .55 * H, 1.1 * H) - .05 * H;
			const v = (.25 + .72 * l) * (.59 + .39 * sin(phase * (4 + i % 6) + q));
			let r = (.19 + 1.09 * l * l) * h * (.5 + z);
			if (sx < 0 || sy < 0 || sx > W || sy > H) continue;
			if (i % 37 === 5) diamond(sx, sy, 5.9 * r, v * .94, q * .12);
			else {
				if (l > .88) halo(sx, sy, r * 6, blue, v * .37);
				const fill = color(i % 5 ? theme.star : pale, v * .84);
				if (r * dpr < .68) {
					const half = max(.29, r) * .886;
					c.fillStyle = fill;
					c.fillRect(sx - half, sy - half, 2 * half, 2 * half);
				} else point(sx, sy, r, fill);
			}
		}
		if (settings.constellation) for (const [a, r, d, pts] of groups) {
			const x = W * (.51 + .31 * r * cos(a)) + .028 * unit * sin(phase + a) + driftX;
			const y = H * (.46 + .29 * r * sin(a)) + .016 * unit * cos(phase * 2 + d) + driftY;
			const ps = pts.map(([u, v]) => [x + u * unit * .37, y + v * unit * .37]);
			for (let i = 0; i < ps.length; i++) {
				bead(ps[i], h * 1.13, color(blue, .49));
				for (let j = i + 1; j < min(i + 4, ps.length); j++) {
					const dist = hypot(ps[i][0] - ps[j][0], ps[i][1] - ps[j][1]);
					if (dist < unit * .11) segment(ps[i], ps[j], h * .65, color(inkBlue, .3 * smooth(.11, .026, dist / unit)));
				}
			}
		}
		const dialLight = settings.mainMoon * settings.satellites * smooth(1.7, 4.7, focus[3]) * smooth(10, 6, focus[3]);
		if (dialLight > 0) {
			c.save();
			c.globalAlpha = dialLight;
			c.translate(focus[0], focus[1]);
			c.rotate(.1 * sin(phase));
			const r = unit * .586;
			arc(0, 0, r, .78 * h, color(blue, .18));
			arc(0, 0, r - 8 * h, .74 * h, color(blue, .25), 0, tau, [1.35 * h, 6 * h]);
			arc(0, 0, r + unit * .215, .7 * h, color(blue, .11));
			c.lineWidth = h * .7;
			for (let i = 0; i < 2; i++) {
				c.strokeStyle = color(gold, i ? .54 : .23);
				c.stroke(dialTicks[i]);
			}
			for (const [x, y, a] of dialStars) diamond(x, y, 4 * h, .63, a);
			c.restore();
		}
		for (let i = 0; i < 4; i++) {
			const k = wrap(phase / tau * 3 + i * .24);
			if (k > .28) continue;
			const x = W * (.2 + i * .25 - k), y = H * (.07 + i % 3 * .3 + k * .56);
			const a = .77 * sin(PI * k / .28) ** 3;
			streak([x + unit * .14, y - unit * .046], [x, y], h, pale, a);
			diamond(x, y, h * 4, a);
		}
	}
	function lunarFace(radius, angle) {
		const m = cos(angle);
		c.beginPath();
		c.arc(0, 0, radius, PI * .5, PI * 1.5);
		if (abs(m) < 1e-4) c.lineTo(0, radius);
		else c.ellipse(0, 0, abs(m) * radius, radius, 0, -PI * .5, PI * .5, m < 0);
		c.closePath();
	}
	function medallion(p, id, b, rot) {
		const [x, y, s] = p, r = s * 71e-5 * settings.smallSize;
		const angle = id * PI / 4 + time * .0062 * settings.smallSpeed;
		const lit = .5 + .5 * cos(angle);
		c.save();
		c.translate(x, y);
		c.rotate(rot + .17 * sin(time * .68 + id));
		c.scale(r, r);
		c.globalAlpha *= clamp(b * 1.18);
		point(0, 0, 1.03, color(theme.phaseShadow, 1));
		arc(0, 0, 1.18, .024, color(gold, .59), time * .33, tau, [.033, .12]);
		arc(0, 0, .96, .046, color(pale, .87));
		arc(0, 0, 1.12, .029, color(pale, .85), angle, PI * .55);
		for (let j = 0; j < 4; j++) {
			c.rotate(PI / 2);
			point(1.16, 0, .049, color(pale, .95));
		}
		c.save();
		if (sin(angle) < 0) c.scale(-1, 1);
		lunarFace(.838, angle);
		c.fillStyle = gradient(-.93, -.78, .63, .95, [
			[0, color(theme.phaseLight, 1)],
			[.5, color(theme.phaseMid, 1)],
			[1, color(theme.phaseDark, 1)]
		]);
		c.fill();
		c.restore();
		diamond(1.12 * cos(angle), 1.12 * sin(angle), .24, .89, angle);
		if (lit < .23) diamond(0, 0, .34, .87 * smooth(.23, .01, lit), time * .59);
		c.restore();
	}
	function constellationMoon() {
		const [x, y] = focus, r = focus[2] * .00173 * settings.moonSize;
		const angle = settings.moonPhase * PI / 180 + time * .00375 * settings.lunarSpeed;
		const lit = .5 + .5 * cos(angle);
		halo(x, y, r * 4.23, theme.moonGlow, .0055 * settings.moonHalo);
		halo(x, y, r * 2.5, gold, (.13 + lit * .28) * .01 * settings.moonHalo);
		c.save();
		c.translate(x, y);
		c.rotate(-.27 + .17 * sin(time * .51));
		point(0, 0, r, color(theme.moonShadow, 1));
		arc(0, 0, r, .86 * h, color(gold, .6));
		c.save();
		if (sin(angle) < 0) c.scale(-1, 1);
		lunarFace(r, angle);
		c.clip();
		c.drawImage(moon, -r, -r, r * 2, r * 2);
		if (fade) {
			c.globalAlpha *= 1 - mix;
			c.drawImage(fade.moon, -r, -r, r * 2, r * 2);
		}
		c.restore();
		if (!settings.satellites) {
			c.restore();
			return;
		}
		arc(0, 0, 1.36 * r, h * .97, color(gold, .68), angle, tau * .73);
		arc(0, 0, 1.47 * r, h * .91, color(pale, .69), -time * .18, tau, [.91 * h, 5 * h]);
		for (let j = 0; j < 4; j++) {
			c.rotate(.5 * PI);
			stroke(0, -r * 1.35, 0, -r * 1.54, h, color(pale, .68));
		}
		const star = angle * .86;
		diamond(1.36 * r * cos(star), 1.36 * r * sin(star), r * .22, .97, star);
		if (lit < .32) diamond(0, 0, r * .26, smooth(.32, .02, lit), phase);
		c.rotate(.22 * sin(.72 * time));
		c.scale(1, .26 + .13 * sin(time * .68));
		arc(0, 0, r * 1.89, 1.49 * h, color(gold, .77), -.65, PI * 1.34);
		arc(0, 0, r * 2.02, .8 * h, color(pale, .76), -angle, tau * .56);
		const a = time * .94;
		c.translate(r * 1.89 * cos(a), r * 1.89 * sin(a));
		c.scale(1, 1 / (.26 + .13 * sin(time * .68)));
		halo(0, 0, 18 * h, gold, .7);
		diamond(0, 0, 7 * h, .98);
		c.restore();
	}
	function pendant(a, length, b, k) {
		const swing = .041 * sin(phase * 3 + k);
		const l = length * h, x = a[0] + swing * l, y = a[1] + l;
		segment(a, [x, y], .72 * h, color(gold, b * .59));
		const v = .59 + .21 * sin(phase * 5 + k);
		point(lerp(a[0], x, v), lerp(a[1], y, v), 1.3 * h, color(pale, b));
		arc(x, y, 4 * h, h * .72, color(gold, .82 * b));
		spark([x, y + 12 * h], h * 6, b, .13);
		if (k % 2 === 0) {
			stroke(x, y + 18 * h, x, y + 32 * h, .56 * h, color(gold, b * .63));
			point(x, y + 32 * h, h * 1.42, color(pale, b));
		}
	}
	function tread(id) {
		const q = id + travel, n = wrap(id, N), r = radius(q);
		const a = orbit(q, .455), b = orbit(q, r);
		const mid = orbit(q, .82);
		const near = clamp((focus[3] - mid[3]) * .61 + .66);
		const extra = small ? clamp((H / W - .78) * .87) : 0;
		const alpha = smooth(.16, .53, min(a[3], b[3], mid[3])) * smooth(-4.45 - extra, -2.93 - extra, q * pitch / N - entranceY) * (stairsOnly ? 1 : smooth(6.97, 4.45, q * pitch / N)) * smooth(7.5, 2.2, mid[3]);
		return createTreadShape(q, n, r, a, b, mid, alpha, alpha * (.54 + .46 * near) * settings.base * .01);
	}
	function drawTread(t) {
		const { q, n, r, a, b, mid, alpha, shade } = t;
		if (alpha < .002 || !visiblePoint(a, unit * .46) && !visiblePoint(b, unit * .46) && !visiblePoint(mid, unit * .46)) return;
		const main = n % 5 === 0, w = min(h * 4, mid[2] * .00352) * settings.line * .01;
		const z = rad * .78;
		const A = orbit(q, .455, 0, z), B = orbit(q, r, 0, z);
		const wave = tau * q / (.49 * settings.spacing) - time * .017 * settings.speed * (settings.waveDirection ? -1 : 1);
		const crest = pow(.5 + .5 * sin(wave), 1e3 / settings.breadth);
		let song = 0;
		for (const runner of singing) {
			const delta = runner.q - q;
			if (abs(delta) < 12) song = max(song, runner.strength * exp(-delta * delta / 13));
		}
		const echo = tideLight * smooth(.52, 0, abs(mid[3] - lerp(5.75, 1.02, tideAge)));
		const glint = clamp((crest + .56 * song + .32 * beat * Math.sqrt(crest) + echo * .55) * settings.strength / 100);
		const detail = smooth(3.95, 2.8, mid[3] * (renderQuality === 0 ? 1.32 : renderQuality === 2 ? .79 : 1));
		if (detail < 1) {
			const opacity = 1 - detail;
			poly([
				a,
				b,
				B,
				A
			], color(theme.glass, opacity * (shade * .85 + glint * alpha * .1)));
			const inner = orbit(q, .401);
			segment(inner, b, w * (1.37 + glint), color(pale, opacity * (shade + .67 * alpha * glint)));
			if (settings.rail) segment(inner, orbit(q + 1, .401), w, color(gold, shade * opacity));
			if (main && settings.smallMoons) bead(orbit(q, r + .25), w * 4.2, color(gold, shade * opacity * .95));
			if (!detail) return;
		}
		const layerAlpha = c.globalAlpha;
		c.globalAlpha *= detail;
		const down = (stepY(q + 1) - stepY(q)) * .84, L = orbit(q, .455, down), R = orbit(q, r, down);
		poly([
			a,
			b,
			B,
			A
		], grad(a, b, [
			[0, color(theme.glass, shade * .65)],
			[.63, color(theme.glassShade, shade * .87)],
			[1, color(theme.glassEdge, shade * .68)]
		]));
		poly([
			b,
			B,
			orbit(q, r, down, z),
			R
		], color(theme.riser, shade * .52));
		poly([
			a,
			b,
			R,
			L
		], grad(a, b, [[0, color(theme.riserShade, shade * .64)], [1, color(theme.riserEdge, shade * .45)]]));
		segment(L, R, w * .47, color(amber, shade * .64));
		segment(a, L, w * .78, color(pale, shade));
		segment(b, R, w * .82, color(pale, shade));
		segment(b, B, w * .68, color(gold, shade * .75));
		segment(A, B, w * .5, color(pale, shade * .63));
		const inner = orbit(q, .455 - (main ? .015 : .055)), outer = orbit(q, r + (main ? .082 : .013));
		segment(inner, outer, w * (main ? 2.02 : 1.46), grad(inner, outer, [
			[0, color(amber, .77 * shade)],
			[.26, color(pale, shade)],
			[.72, color(gold, (.77 + .23 * glint) * shade)],
			[1, color(pale, shade)]
		]));
		if (main) {
			const runner = orbit(q, lerp(.465, r - .05, .5 + .5 * sin(time * 1.67 - q * .16)), 0, z * .46);
			bead(runner, w * 1.48, color(pale, shade * .94));
			glow(runner, w * 9, gold, shade * .48);
			segment(orbit(q, .5, 0, z * .46), orbit(q, r - .05, 0, z * .46), w * .65, color(gold, shade * .73));
			bead(outer, w * 1.84, color(pale, shade));
			glow(outer, w * 12, gold, shade * .37);
			bead(inner, w * 1.31, color(pale, shade));
		} else {
			segment(orbit(q, r - .08), orbit(q, r - .057), w * 1.7, color(pale, .68 * shade));
			if (n % 2 === 0) bead(outer, w * 1.27, color(gold, shade));
		}
		if (glint > .012) {
			const lit = alpha * glint;
			const flame = orbit(q, .45 + (r - .45) * (.5 + .46 * sin(wave - PI * .5)));
			poly([
				a,
				b,
				B,
				A
			], grad(a, b, [
				[0, color(pale, .71 * lit)],
				[.42, color(gold, .5 * lit)],
				[1, color(gold, .16 * lit)]
			]));
			segment(inner, outer, w * 4.4, color(gold, .22 * lit));
			segment(inner, outer, w * 1.95, color(pale, lit));
			glow(flame, w * 21, gold, .58 * lit);
			glow(inner, w * 15, gold, .45 * lit);
			if (main) spark(flame, w * 5, lit);
		}
		const next = q + 1;
		const nextRadius = radius(next);
		if (settings.rail) {
			const edge = color(gold, shade * .73);
			segment(orbit(q, .401), orbit(next, .401), w * .88, edge);
			segment(orbit(q, .385, .018), orbit(next, .385, .018), w * .58, color(gold, shade * .52));
			segment(orbit(q, r + .115), orbit(next, nextRadius + .115), w * .86, edge);
			segment(orbit(q, r + .152, .018), orbit(next, nextRadius + .152, .018), w * .64, color(gold, shade * .5));
			segment(orbit(q, r + .35), orbit(next, nextRadius + .35), w * .56, color(gold, shade * .46));
		}
		if (settings.threads) for (const side of [-1, 1]) {
			const filament = (n) => {
				const v = side * sin(.216 * n - time * 1.74);
				return orbit(n, .359 + .026 * v, -.048 + .029 * v);
			};
			const p = filament(q);
			const pulse = pow(.5 + .5 * cos(.216 * q - time * 1.74 + side * 1.69), 12);
			segment(p, filament(next), w * (.38 + pulse * .73), color(side > 0 ? pale : inkBlue, alpha * settings.threads * .01 * (.45 + .5 * pulse)));
			if (pulse > .88) {
				bead(p, w * 1.39, color(pale, shade));
				glow(p, 9 * w, gold, shade * .44);
			}
		}
		if (n % 2 === 0) bead(orbit(q, r + .35), w * 1.23, color(pale, shade * .93));
		if (main) {
			const pin = orbit(q, r + .118), node = orbit(q, r + .25);
			segment(outer, pin, .92 * w, color(pale, shade * .85));
			segment(pin, node, w * .69, color(gold, shade * .72));
			spark(pin, 5 * w, shade);
			glow(node, w * 39, gold, shade * .17);
			const nextNode = orbit(next, nextRadius + .25);
			const visibility = .24 + .76 * smooth(.017, .055, hypot(nextNode[0] - node[0], nextNode[1] - node[1]) / node[2]);
			if (settings.smallMoons && visiblePoint(node, unit * .1)) medallion(node, n / 5, shade * visibility, -.28 + q * .026);
		}
		if (n % 10 === 3 && visiblePoint(outer, unit * .25)) pendant(orbit(q, r + .153, .018), 36 + 70 * (.5 + .5 * cos(n * 1.26)), .95 * shade, n);
		c.globalAlpha = layerAlpha;
	}
	function fallingLights() {
		for (let i = 0; i < 2.9 * settings.dust; i++) {
			const [a, b, r, k, v] = stars[i];
			const angle = a * PI + phase * (i % 2 ? 1 : 2);
			const y = (wrap(.5 + .5 * b + phase / tau) - .5) * 4.8;
			const rad = .42 + r * 1.56;
			const pos = project(rad * cos(angle), stairsOnly ? shaftY + 2.53 + y : y, rad * sin(angle));
			let alpha = (.18 + .71 * k) * smooth(2.38, 1.53, abs(y)) * (.58 + .42 * sin(phase * 7 + v));
			if (pos[0] < 0 || pos[0] > W || pos[1] < 0 || pos[1] > H) continue;
			if (i % 13 === 1) {
				spark(pos, 6 * h, alpha);
				streak([pos[0] - 2 * h, pos[1] - 30 * h], pos, .72 * h, gold, alpha);
			} else {
				bead(pos, (.36 + 1.29 * k) * h, color(pale, alpha));
				if (i % 3 === 0) glow(pos, 8 * h, gold, alpha * .34);
			}
		}
	}
	const stencil = canvas(144, 144);
	const samplesByGlyph = /* @__PURE__ */ new Map();
	function strokePoints(ch) {
		let points = samplesByGlyph.get(ch);
		if (points) return points;
		points = [];
		stencil.clearRect(0, 0, 144, 144);
		stencil.font = "400 100px " + (host?.fontStack() || lyricFontStack(font, ch, "moonfall"));
		stencil.textAlign = "center";
		stencil.textBaseline = "middle";
		stencil.fillText(ch, 72, 72);
		const pixels = stencil.getImageData(0, 0, 144, 144).data;
		for (let j = 0; j < 144; j += 3) for (let i = j % 5; i < 144; i += 4) if (pixels[4 * (j * 144 + i) + 3] > 64) points.push([
			i - 72,
			j - 72,
			noise(j * 144 + i)
		]);
		if (samplesByGlyph.size >= 192) samplesByGlyph.clear();
		samplesByGlyph.set(ch, points);
		return points;
	}
	function illumination(cue, i, count) {
		const span = cue.end - cue.start;
		const time = cue.lights[i] ?? cue.start;
		const onset = max(cue.start, min(cue.end - min(340, span * .22), time));
		const rise = smooth(onset - min(235, span * .16), onset + min(320, span * .18), clock);
		const offset = i / max(1, count - 1);
		return {
			rise,
			away: smooth(cue.end - min(470, span * .26) + min(120, span * .085) * offset, cue.end + min(145, span * .14), clock)
		};
	}
	function paintLetter(ch, i, count, material, scale, cue, opacity, order = 1) {
		if (!ch.trim()) return;
		const { rise: appear, away: vanish } = illumination(cue, i, count);
		const strength = appear * (1 - vanish);
		const eclipse = material === "eclipse", harp = material === "harp", water = material === "water";
		const active = strength < 1;
		c.font = "400 100px " + font;
		c.textAlign = "center";
		c.textBaseline = "middle";
		if (active && opacity > .001) {
			c.save();
			c.globalAlpha *= opacity * .86;
			c.shadowColor = "#000723";
			c.shadowBlur = min(16, scale * dpr * 12);
			c.fillStyle = "#ffe4a1";
			c.fillText(ch, 0, 0);
			c.restore();
		}
		if (strength < .001) return;
		c.save();
		c.globalAlpha *= opacity;
		if (active) {
			c.beginPath();
			if (eclipse) c.arc(-54 * order, 5, 140 * strength, 0, tau);
			else if (harp) for (let j = -6; j < 6; j++) {
				const progress = clamp(strength * 1.35 - .35 * noise(j + i * 19));
				c.rect(j * 11, -68, 11, progress * 136);
			}
			else if (water) {
				for (let j = -68; j <= 68; j += 2) c.lineTo(j, 61 - 128 * strength + 6 * sin(j * .11 + phase * 25));
				c.lineTo(68, 72);
				c.lineTo(-68, 72);
			} else c.rect(-72, 66 - 134 * strength, 144, 144);
			c.clip();
		}
		c.shadowColor = "#020525";
		c.shadowBlur = min(18, scale * dpr * 14);
		c.fillStyle = "#674027";
		c.fillText(ch, 0, 3);
		c.shadowColor = color(gold, .78);
		c.fillStyle = gradient(-13, -50, 13, 51, [
			[0, "#fffdf3"],
			[.47, "#fff4ce"],
			[1, "#f1b948"]
		]);
		c.fillText(ch, 0, 0);
		c.restore();
		if (!active) return;
		const fall = vanish > 0;
		for (const [x, y, r] of strokePoints(ch)) {
			const front = eclipse ? hypot(x + 54 * order, y - 5) / 140 : harp ? (y + 68) / 136 : (66 - y) / 134;
			const d = clamp((front - strength) * 2.14);
			if (strength > front + .055 || d >= 1) continue;
			const alpha = (1 - d) * (.51 + .49 * r);
			const X = eclipse ? x + order * 112 * d : harp ? x : water ? x + d * sin(phase * 24 + y * .2) * 38 : lerp(x, fall ? x + 72 * (r - .5) : 0, d);
			const Y = eclipse ? y * (1 - d) - d * 54 : harp ? y - d * (95 + 84 * r) : water ? lerp(y, 129 - y * .48, d) : lerp(y, fall ? 135 + 126 * r : 70, d);
			if (harp && r > .87) stroke(X, Y - 84, X, Y, .84, color(gold, alpha * .55));
			if (water && r > .82) stroke(X - 11 * d, Y, X + 11 * d, Y, 1.43, color(pale, alpha));
			point(X, Y, 1.14 + 1.24 * r, color(pale, alpha));
			if (r > .946) diamond(X, Y, 6, alpha);
		}
	}
	let lineMid = 0, lineSpan = 0;
	const fonts = [
		"\"Noto Serif SC\",\"Songti SC\",\"STSong\",\"FangSong\",\"SimSun\",serif",
		"\"Segoe UI\",\"Microsoft YaHei UI\",\"PingFang SC\",sans-serif",
		"\"KaiTi\",\"STKaiti\",serif"
	];
	let font = fonts[settings.font];
	const measurements = /* @__PURE__ */ new Map();
	function metrics() {
		const cached = measurements.get(caption);
		if (cached) return cached;
		const glyphs = Array.from(caption);
		const family = host?.fontStack() || lyricFontStack(font, caption, "moonfall");
		c.font = "400 100px " + family;
		const advances = glyphs.map((ch) => c.measureText(ch).width / 100 + ((ch.codePointAt(0) ?? 0) < 592 ? .085 : .19) * settings.letterGap * .01);
		const result = {
			glyphs,
			advances,
			family,
			width: advances.reduce((a, b) => a + b, 0)
		};
		if (measurements.size >= 32) measurements.clear();
		measurements.set(caption, result);
		return result;
	}
	function motionAt(t) {
		const cycle = t / seconds + origin;
		const phase = tau * wrap(t, total) / total;
		if (stairsOnly) return {
			cycle,
			phase,
			travel: 0,
			turn: t * settings.spin * PI / 180
		};
		return {
			cycle,
			phase,
			travel: (cycle - .5 + .084 * sin(tau * cycle)) * stride,
			turn: -.035 + .169 * sin(phase * 2 + .4)
		};
	}
	function glide(cue, ms) {
		const { pre, tail } = transitionWindow(cue, settings.entrance, settings.exit);
		const enter = smooth(cue.start - pre, cue.start + pre * .74, ms);
		const leave = Number.isFinite(cue.end) ? smooth(cue.end - tail * .8, cue.end + tail, ms) : 0;
		const duration = (cue.end - cue.start) / 1e3;
		const speed = axialSpeed(settings) * N / pitch;
		const drift = min(1.45, 6 / duration) * settings.slide * .01;
		const limit = 1.48 * settings.zoom * .01 * N / (pitch * duration);
		const rate = max(speed - limit, min(speed + limit, drift));
		return {
			offset: (ms * .001 - lineMid) * rate + (enter - 1 + leave) * .142 * settings.slide,
			enter,
			leave
		};
	}
	function chooseMount(width) {
		const mid = flight(lineMid, W, H, unit);
		const motion = motionAt(lineMid);
		const target = mid.y + 1.8 * settings.zoom / 100;
		const base = round(target * N / pitch - motion.travel);
		const samples = [
			-.42,
			0,
			.32,
			.42
		].map((f) => {
			const t = lineMid + f * lineSpan;
			const { offset } = glide(phrase, t * 1e3);
			return {
				cam: flight(t, W, H, unit),
				motion: motionAt(t),
				offset,
				t,
				weight: f === 0 ? 3 : 1
			};
		});
		const rim = .401;
		const rear = rearReading;
		const textRadius = (rim - .058 * settings.inset / 100) * (rear ? 1.18 : 1);
		const extent = min(rear ? 3.15 : 2.75, min(rear ? 2.7 : 2.37, .244 * width) * settings.fontSize * .01 * settings.arc * .01 * (rear ? 1.2 : 1));
		let best = Infinity, chosen;
		for (let j = -63; j <= 63; j++) {
			const id = base + j;
			const a = (id + motion.travel) * rad + motion.turn - mid.yaw + mid.roll;
			const side = sin(a) < 0 ? 1 : -1;
			if (settings.arcSide === 1 && side < 0 || settings.arcSide === 2 && side > 0) continue;
			let cost = 0;
			for (const { cam, motion, offset, t, weight } of samples) {
				const project = (x) => {
					const q = id + motion.travel + offset + x * extent * side / rad;
					const angle = q * rad + motion.turn;
					return cam.project(textRadius * cos(angle), stepY(q, t), -textRadius * sin(angle));
				};
				const left = project(-.5), right = project(.5), center = project(0);
				const slope = atan2(right[1] - left[1], right[0] - left[0]);
				const arc = [
					left,
					project(-.25),
					center,
					project(.25),
					right
				];
				const depth = min(...arc.map((p) => p[3]));
				let overflow = 0;
				for (const p of arc) overflow = max(overflow, (rear?.left ?? W * .08) - p[0], p[0] - (rear?.right ?? W * .92), (rear?.top ?? H * .132) - p[1], p[1] - (rear?.bottom ?? H * .828));
				cost += weight * (3.9 * slope * slope + 1.4 * (center[3] - cam.f / unit * 1.43) ** 2 + 420 * (overflow / unit) ** 2 + 36 * max(0, 1.09 * settings.zoom * .01 - depth) ** 2 + 2 * ((center[0] - (rear ? (rear.left + rear.right) / 2 : W / 2)) / unit) ** 2);
			}
			if (cost < best) {
				best = cost;
				chosen = {
					id,
					side,
					extent,
					textRadius
				};
			}
		}
		return chosen;
	}
	const singing = [];
	function inscription(occupied) {
		if (!caption || !stairWeight) return;
		const { glyphs, advances, width, family } = metrics();
		const key = [
			lineMid,
			lineSpan,
			W,
			H,
			caption
		].join("|");
		let mount = mounts.get(key);
		if (!mount) {
			if (mounts.size >= 12) mounts.clear();
			mount = chooseMount(width);
			mounts.set(key, mount);
		}
		const { id, extent, textRadius } = mount;
		const cue = phrase;
		const { offset, enter, leave } = glide(cue, clock);
		const middle = id + travel + offset;
		let side = mount.side, facing = 1;
		if (controls.moved || !cue.lights.length || lineSpan > 9) {
			const a = orbit(middle - 4, textRadius), b = orbit(middle + 4, textRadius);
			const dx = b[0] - a[0];
			side = dx < 0 ? -1 : 1;
			facing = smooth(.03, .4, abs(dx) / max(.001, hypot(dx, b[1] - a[1])));
		}
		const opacity = smooth(0, .62, enter) * smooth(1, .28, leave);
		const { pearl, tint } = theme;
		const length = side * extent / rad;
		const Q = (f) => middle + (f - .5) * length;
		const pt = (f, r) => orbit(Q(f), r, -.015);
		const layers = [];
		let pen = 0, front = 0;
		const letters = glyphs.map((ch, i) => {
			const advance = advances[i] / width;
			const x = pen + advance * .5;
			pen += advance;
			const rise = cue.lights.length ? illumination(cue, i, glyphs.length).rise : 1;
			front += rise * advance;
			return {
				ch,
				x,
				advance,
				rise,
				keyword: cue.colors?.[i] ?? null
			};
		});
		if (!settings.lyricWave || !cue.lights.length) front = 1;
		else singing.push({
			q: Q(front),
			strength: opacity * facing
		});
		const rail = (f) => pt(f, .397);
		const count = 60;
		let prev = rail(0);
		for (let i = 0; i < count; i++) {
			const f = i / count, p = prev, next = rail((i + 1) / count);
			prev = next;
			if (p[3] < .15 || next[3] < .15) continue;
			const pulse = exp(-((front - f) ** 2) * 155) * settings.lyricWave * facing;
			layers.push({
				depth: p[3] - .02,
				draw() {
					const a = opacity * lerp(1, .26 + .64 * smooth(front + .05, front - .02, f), facing);
					segment(p, next, h * (1.56 + pulse * 2.1), color(pearl, a));
					if (i === 0) spark(p, h * 6, opacity);
					if (i === 59) spark(next, h * 6, opacity);
					if (pulse > .91) {
						glow(p, h * 19, tint, opacity * .58);
						if (abs(front - f) < .009) spark(p, h * 9, opacity);
					}
				}
			});
		}
		const incoming = occupied.length;
		if (settings.ocean && settings.sparks && cue.lights.length && facing > 0) for (let j = 0; j < letters.length; j++) {
			const ms = cue.lights[j];
			const age = (clock - ms) / 1120;
			if (!(age > 0 && age < 1) || !letters[j].ch.trim()) continue;
			const burst = opacity * facing * sin(PI * age) * settings.sparks * .01;
			const origin = Q(letters[j].x);
			for (let k = 0; k < 6; k++) {
				const spin = 3.5 + 9 * noise(j * 349 + k + trackSeed);
				const dst = .25 + .51 * noise(917 + k * 17 + j * 351);
				const fly = (f) => orbit(origin + f * spin, .4 + dst * f, -.045 - .17 * sin(PI * f));
				const p = fly(age);
				if (!visiblePoint(p)) continue;
				const tail = fly(max(0, age - .051));
				if (tail[3] < .13) continue;
				const radius = min(2.7 * h, p[2] * .0025) * (1.4 - age);
				layers.push({
					depth: p[3],
					draw() {
						segment(tail, p, radius * .63, color(theme.tint, burst * .67));
						if (k === 0) spark(p, radius * 4.9, burst);
						else bead(p, radius, color(theme.pearl, burst));
					}
				});
			}
		}
		for (const { ch, x, advance, rise, keyword } of letters) {
			if (!ch.trim()) continue;
			const behind = side > 0 ? 1 - x : x;
			const reveal = smooth(.04 + .29 * behind, .65 + .28 * behind, enter) * (1 - smooth(.02 + .29 * behind, .65 + .28 * behind, leave)) * facing;
			if (reveal < .001) continue;
			const glint = settings.lyricWave * exp(-((x - front) ** 2) * 62);
			const r = lerp(.397, textRadius - .006 * glint, reveal);
			const p = pt(x, r);
			if (!visiblePoint(p, unit * .14)) continue;
			const a = pt(x - advance * .5, r), b = pt(x + advance * .5, r);
			const tangent = atan2(b[1] - a[1], b[0] - a[0]);
			let alpha = reveal * smooth(0, .115, min(p[0], W - p[0], p[1], H - p[1]) / unit) * smooth(.22, .74, p[3]);
			if (alpha < .001) continue;
			const em = advance * width;
			const px = min(unit * .105, hypot(b[0] - a[0], b[1] - a[1]) / em, p[2] * textRadius * extent / width * 1.18);
			if (px < 1) continue;
			for (let i = 0; i < incoming; i++) {
				const other = occupied[i];
				const gap = 2 * hypot(other.p[0] - p[0], other.p[1] - p[1]) / (px + other.px);
				alpha *= 1 - smooth(1.65, .82, gap) * smooth(.01, .42, other.alpha);
			}
			if (alpha < .001) continue;
			if (visible.length > 1) occupied.push({
				p,
				px,
				alpha
			});
			const intensity = settings.highlight * .01;
			const keywordColor = keyword ? keywordRgb(keyword) : "";
			const fold = 4 * reveal * (1 - reveal);
			if (fold > .02 && intensity > 0) {
				const tip = rail(x);
				const trace = orbit(Q(x) - 3.6 * fold, .397, -.015);
				const shine = fold * intensity * alpha;
				if (trace[3] > .2) layers.push({
					depth: tip[3] - .04,
					draw() {
						streak(trace, tip, h * 2.2, tint, shine);
						glow(tip, px * .56, tint, shine * .66);
						spark(tip, px * .18, shine, tangent);
					}
				});
			}
			layers.push({
				depth: p[3] - .073,
				draw() {
					c.save();
					c.globalAlpha *= alpha;
					glow(p, px * 1.65, theme.lyricShadow, settings.contrast * .009);
					c.translate(p[0], p[1]);
					c.rotate(tangent);
					const scale = (.52 + .48 * alpha) * (1 + .058 * glint);
					c.scale(scale, scale);
					c.font = "400 " + px + "px " + family;
					c.textAlign = "center";
					c.textBaseline = "middle";
					const lit = settings.lyricWave ? rise : 1;
					c.shadowBlur = dpr * px * (.12 + .28 * glint) * intensity;
					c.shadowColor = keywordColor ? color(keywordColor, .94) : color(tint, .94);
					if (settings.transparentBackground) {
						c.save();
						c.lineJoin = "round";
						c.lineWidth = max(1.5, px * .13);
						c.strokeStyle = "rgba(2,7,21,0.9)";
						c.shadowBlur = dpr * px * .28;
						c.shadowColor = "rgba(2,7,21,0.92)";
						c.strokeText(ch, 0, 0);
						c.restore();
					}
					c.fillStyle = keywordColor ? gradient(0, -px * .55, 0, px * .58, [
						[0, color(mixRgb(keywordColor, [
							255,
							255,
							255
						], .42), 1)],
						[.48 + .28 * lit, color(keywordColor, 1)],
						[1, color(mixRgb(keywordColor, [
							6,
							10,
							28
						], .36), 1)]
					]) : gradient(0, -px * .55, 0, px * .58, [
						[0, color(theme.lyricLight, 1)],
						[.48 + .28 * lit, color(pearl, 1)],
						[1, color(tint, 1)]
					]);
					c.globalAlpha *= .82 + .18 * lit;
					c.fillText(ch, 0, 0);
					if (glint > .02) {
						c.fillStyle = color(theme.glint, glint * intensity);
						c.fillText(ch, 0, 0);
					}
					c.restore();
				}
			});
		}
		return layers;
	}
	function lyrics() {
		if (!caption) return;
		const stage = shimmer;
		if (!stage) return;
		const { glyphs, advances, width } = metrics();
		const time = secondsInFlight;
		const toGate = smooth(5.3, 9.8, time), toHarp = smooth(16.4, 21.1, time);
		const toSea = smooth(28, 33, time), home = smooth(43.2, 48.8, time);
		const gateWeight = toGate - toHarp, strings = toHarp - toSea, sea = toSea - home;
		const sway = sin(phase * 6 + linePhase);
		const travelAngle = .46 * sway + .18 * direction;
		const mix = (a, b, weight) => a.map((n, i) => lerp(n, b[i], weight));
		const view = cam.view;
		const q = travel - anchor;
		const stair = (f) => {
			const a = q * rad + turn + f * .31;
			const r = radius(q) + .68 * f;
			return view(r * cos(a), q * pitch / N + f * .18, helixZ - r * sin(a));
		};
		const hoop = (f) => {
			const [x, y, z] = gatePoint(2, PI * .5 + travelAngle - f * .93, 1.19);
			return view(x, y, z);
		};
		const railZ = min(23.5, max(9.2, cam.z + 3.72 + .66 * cos(phase * 6)));
		const string = (side) => {
			const z = railZ + side * .62 * sin(phase * 7);
			const [x, y] = stringPoint(z, side);
			return view(x, y + .35, z);
		};
		const a = string(-1), b = string(1);
		const swell = (f) => {
			const z = cam.z + 6.02 + 1.42 * cos(phase * 6) + f * 2.2 * direction;
			const x = cam.x + (1.42 - cam.x) * .47 + .76 * sway + f * 3;
			return view(x, waveHeight(x, z) - .27, z);
		};
		function knot(f) {
			const bridge = mix(a, b, .5 + f * .5);
			const v = mix(mix(stair(f), hoop(f), toGate), bridge, toHarp);
			return mix(mix(v, swell(f), toSea), stair(f), home);
		}
		const base = knot(0), l = knot(-.6), r = knot(.6);
		const dist = max(1.34, base[2]);
		const moving = (u - .5) * direction;
		const lean = .54 * Math.tanh((r[1] - l[1]) / max(.75, abs(r[0] - l[0])) + cam.roll * .58 + sway * .33 + moving * .6);
		const perspective = 1 - .42 * smooth(8, 15, width);
		const depthSlope = .54 * perspective * Math.tanh((r[2] - l[2]) / max(.83, abs(r[0] - l[0])) + sin(phase * 5 + linePhase) * 1.36 + moving * .9);
		const lift = .43 + .57 * smooth(1.34, 3.2, dist);
		const depth = dist * (1 - .26 * moving);
		const rear = rearReading;
		const readability = rear ? 1.17 : 1;
		const size = min(unit * .112 * readability, unit * .091 * readability * (cam.f / unit) ** .52 * (3.4 / dist) ** .21, (rear ? rear.width * .72 : W * .63) / width, unit * 1.15 * readability / width) * depth / cam.f * (1 + .17 * moving);
		const span = width * size;
		const bend = gateWeight * -.115 + sea * .041 * cos(phase * 7) + .04 * sway;
		const shape = (v) => span * (v * lean + 4 * v * v * bend + .048 * strings * sin(v * 6.6 + phase * 6));
		const deep = (v) => depth + span * (v * depthSlope + .21 * perspective * v * v * (.58 + gateWeight) * cos(linePhase + phase * 3));
		let xmin = -Infinity, xmax = Infinity, ymin = -Infinity, ymax = Infinity;
		for (let i = -6; i <= 6; i++) {
			const v = i / 12, z = deep(v);
			xmin = max(xmin, ((rear?.left ?? W * .052) - cam.cx) * z / cam.f - v * span);
			xmax = min(xmax, ((rear?.right ?? W * .948) - cam.cx) * z / cam.f - v * span);
			ymin = max(ymin, ((rear?.top ?? H * .13) - cam.cy) * z / cam.f - shape(v) + size * 1.24);
			ymax = min(ymax, ((rear?.bottom ?? H * .86) - cam.cy) * z / cam.f - shape(v) - size * .2);
		}
		function limit(value, lo, hi) {
			const half = max(.001, (hi - lo) / 2), mid = (hi + lo) / 2;
			return mid + half * Math.tanh((value - mid) / half);
		}
		const travelX = (.13 * sway + .29 * moving) * depth * unit / cam.f;
		const x = limit(base[0] * lift * .72 + travelX, xmin, xmax);
		const y = limit(base[1] * lift * .74 + depth * (.038 + .084 * cos(phase * 6 + linePhase) + moving * .123), ymin, ymax);
		function rail(v, up = 0, dz = 0) {
			return cam.projectView([
				x + v * span,
				y + shape(v) + size * up,
				deep(v) + size * dz
			]);
		}
		c.save();
		c.globalAlpha = stage * smooth(.5, 0, stairWeight);
		const run = 1 - (1 - ramp(0, .29, u)) ** 3;
		const left = -.5 - .058 * unit * depth / (cam.f * span), right = -left;
		const tip = lerp(left, right, run);
		const sweep = (f) => rail(lerp(left, tip, f));
		const start = sweep(0), end = sweep(1);
		function tie(from, to, strength) {
			if (strength < .01 || to[2] < .65) return;
			const p = cam.projectView(to);
			if (!visiblePoint(p, unit * .55)) return;
			c.save();
			c.globalAlpha *= strength * smooth(.65, 1.6, to[2]);
			c.beginPath();
			c.moveTo(from[0], from[1]);
			c.quadraticCurveTo(lerp(from[0], p[0], .53), max(p[1], from[1]) + unit * .045, p[0], p[1]);
			c.lineWidth = h * .98;
			c.strokeStyle = color(gold, .6);
			c.stroke();
			spark(p, h * 7, .93);
			c.restore();
		}
		tie(start, stair(0), 1 - toGate + home);
		tie(start, hoop(-1), gateWeight);
		tie(end, hoop(1), gateWeight * run);
		tie(start, a, strings);
		tie(end, b, strings * run);
		for (let i = 0; i < glyphs.length + 2; i++) {
			const p = rail((i + .5) / (glyphs.length + 2) - .5, -.78);
			glow(p, size * p[2] * 2.7, "0,4,27", .82 * ink);
		}
		path3d(sweep, 64, h * 1.57, grad(start, end, [
			[0, color(gold, .37)],
			[.4, color(pale, 1)],
			[1, color(gold, .66)]
		]));
		path3d((f) => rail(lerp(left, tip, f), .112 + .05 * sin(f * 7 + phase * 4)), 64, h * .68, color(gold, .6));
		spark(start, h * 8, .96);
		spark(end, h * (9 + 11 * (1 - run)), 1);
		glow(end, h * 55, gold, .54 * (1 - run));
		c.textAlign = "center";
		c.textBaseline = "middle";
		c.font = "400 100px " + font;
		let pen = -.5;
		const letters = glyphs.map((ch, i) => {
			const v = pen + advances[i] / (2 * width);
			pen += advances[i] / width;
			const { rise, away } = illumination(phrase, i, glyphs.length);
			const up = -.763 + (1 - ink) * ((1 - rise + away) * sea * .93 - (1 - rise) * strings * .9);
			return {
				glyphIndex: i,
				p: rail(v, up),
				ch,
				v,
				up,
				fade: rise * (1 - away)
			};
		});
		for (const { glyphIndex, p, ch, v, up, fade } of letters.sort((a, b) => b.p[3] - a.p[3])) {
			if (p[3] < .12) continue;
			const t = rail(v + .01 / width, up);
			const s = p[2] * size / 100;
			const angle = atan2(t[1] - p[1], t[0] - p[0]);
			const scaleX = max(.68 * s, min(1.22 * s, hypot(t[0] - p[0], t[1] - p[1])));
			const vertical = angle * .73 + cam.roll * .12;
			const vx = -s * sin(vertical), vy = s * cos(vertical);
			c.save();
			c.transform(scaleX * cos(angle), scaleX * sin(angle), vx, vy, p[0], p[1]);
			paintLetter(ch, glyphIndex, glyphs.length, strings > .5 ? "harp" : sea > .5 ? "water" : "eclipse", s, phrase, ink);
			c.restore();
			if (strings > .01) {
				const pin = rail(v);
				segment([pin[0], pin[1] - unit * .44], pin, h * .85, gradient(pin[0], pin[1] - unit * .44, pin[0], pin[1], [
					[0, color(blue, 0)],
					[.55, color(gold, .4 * strings * fade)],
					[.74, color(gold, 0)],
					[1, color(gold, .2 * strings * fade)]
				]));
				bead(pin, h * 2.12, color(pale, .9 * strings * fade));
			}
			if (sea > .01) {
				const reflection = rail(v, .64 + sin(phase * 9 + v * 11) * .083);
				c.save();
				c.globalAlpha *= sea * (.14 + .36 * (1 - fade)) * smooth(0, .1, fade);
				c.transform(scaleX * cos(angle), scaleX * sin(angle), -vx * .53, -vy * .53, reflection[0], reflection[1]);
				c.fillStyle = color(gold, 1);
				c.fillText(ch, 0, 0);
				c.restore();
			}
		}
		for (let j = 0; j < dust.length; j++) {
			const [v, b, r, l, k] = dust[j];
			const age = ramp(.045 + .22 * v + .09 * b, .59 + .31 * v + .1 * b, u);
			const intensity = sin(age * PI) ** 2 * (.27 + .46 * l);
			if (intensity < .01) continue;
			const p = rail(v - .5 + age * (k - .5) * .1, -age * (r * 1.93 + .33), -.62 * age);
			if (j % 14 === 1) spark(p, h * 4, intensity);
			else bead(p, h * (.38 + .96 * b), color(pale, intensity));
		}
		c.restore();
	}
	function ribbonLights() {
		for (let j = -1; j <= 1; j++) {
			const center = stairsOnly ? (shaftY + 2) * N / pitch : 0;
			const lead = center + wrap(cycle * settings.runnerSpeed * .01 + .11) * 54 - 27 + j * 54;
			const P = (q) => orbit(q, radius(q) + .115);
			let last = P(lead);
			const power = smooth(60, 18, abs(lead - center));
			for (let k = 1; k <= 42; k++) {
				const p = P(lead - k * .25);
				segment(p, last, h * (2.2 - k * .041), color(pale, power * (1 - k / 42) ** 2));
				if (k % 4 === 1) glow(p, 11 * h, gold, .37 * power * (1 - k / 42));
				last = p;
			}
			const a = P(lead);
			glow(a, 30 * h, gold, .53 * power);
			spark(a, 9 * h, power);
		}
	}
	function foreground() {
		const k = .048 * cos(phase * 2);
		for (let i = 0; i < 2; i++) {
			c.save();
			const r = unit * (.66 + i * .09);
			const x = i ? W + unit * (.17 + k) : -unit * (.21 - k);
			const y = i ? -unit * .55 : H + unit * .5;
			c.translate(x, y);
			c.rotate(phase * (i ? 1 : -1) * .2);
			for (let j = 0; j < 120; j++) {
				const a = j * tau / 120;
				const v = a + phase * (i ? 1 : -1) * .2;
				if (x + r * cos(v) < -unit * .22 || x + r * cos(v) > W + unit * .22 || y + r * sin(v) < -unit * .22 || y + r * sin(v) > H + unit * .22) continue;
				c.save();
				c.rotate(a);
				stroke(r + 25 * h, 0, r + (j % 4 ? 56 : 97) * h, 0, 3 * h, color(pale, .34));
				if (j % 4 === 0) {
					point(r + 97 * h, 0, 4 * h, color(gold, .4));
					arc(r - 42 * h, 0, 23 * h, 2 * h, color(gold, .4));
					arc(r - 42 * h, 0, 18 * h, 1.7 * h, color(gold, .2));
				}
				c.restore();
			}
			arc(0, 0, r, 2 * h, color(gold, .29));
			arc(0, 0, r + 15 * h, 1.5 * h, color(gold, .27));
			c.restore();
		}
		for (let i = 0; i < 58; i++) {
			const [x, y, z, l, q] = stars[i];
			const a = wrap(y + .5 + phase / tau);
			const sx = W * (.5 + x * .59) + .078 * unit * sin(phase + q), sy = (a * 1.22 - .11) * H;
			const r = h * (1.5 + 5 * l ** 3);
			const b = (.18 + .33 * z) * (.65 + .35 * sin(phase * 4 + q));
			point(sx, sy, r, color(gold, b));
			halo(sx, sy, 4 * r, gold, b * .2);
		}
	}
	function visiblePoint(p, margin = 0) {
		return p[3] > .12 && p[0] > -margin && p[1] > -margin && p[0] < W + margin && p[1] < H + margin;
	}
	function path3d(sample, steps, width, paint) {
		c.beginPath();
		let inside = false;
		for (let i = 0; i <= steps; i++) {
			const p = sample(i / steps);
			if (p[3] < .16) {
				inside = false;
				continue;
			}
			if (inside) c.lineTo(p[0], p[1]);
			else c.moveTo(p[0], p[1]);
			inside = true;
		}
		c.lineWidth = width;
		c.strokeStyle = paint;
		c.stroke();
	}
	function flightDust() {
		for (let i = 0; i < stars.length * settings.dust / 100; i++) {
			const [dx, dy, z, b, q] = stars[i];
			const d = wrap(z * 48 - (stairsOnly ? cam.y : cam.z), 48);
			if (d > 14) continue;
			const pos = stairsOnly ? cam.project(dx * 3 + .23 * cos(phase * 2 + q), cam.y + d, dy * 3 + .24 * sin(q + phase * 3)) : cam.project(dx * 6 + .29 * cos(phase * 2 + q), dy * 4 + .42 * sin(q + phase * 3), cam.z + d);
			if (!visiblePoint(pos, 40)) continue;
			const a = smooth(.35, 1.22, pos[3]) * smooth(14, 5, pos[3]) * (.4 + .54 * b);
			const r = min(6 * h, pos[2] * (.003 + .006 * b));
			if (i % 9 === 0) spark(pos, r * 3.9, a);
			else {
				bead(pos, r, color(i % 3 ? pale : blue, a));
				if (r > 1.4 * h) glow(pos, r * 6, gold, .2 * a);
			}
		}
	}
	function gatePoint(i, a, r) {
		const Z = 6 + (i - 2) * .76;
		const yaw = sin(phase * 3 + i * 1.72) * .48, tilt = cos(phase * 4 + i * 2) * .37;
		const x = r * cos(a), y = r * sin(a);
		return [
			1 + x * cos(yaw) + y * sin(tilt) * sin(yaw),
			.57 + y * cos(tilt),
			Z - x * sin(yaw) + y * sin(tilt) * cos(yaw)
		];
	}
	function gate() {
		const z = 6;
		const dist = z - cam.z;
		if (secondsInFlight < 5 || dist < -2.4) return;
		const P = cam.project;
		const center = P(1, .57, z);
		const fade = smooth(5, 9.4, secondsInFlight) * smooth(-2.3, -1.1, dist);
		c.save();
		c.globalAlpha = fade;
		if (center[3] > 1) glow(center, min(unit, center[2] * 2.2), "55,92,221", .33);
		for (let i = 4; i >= 0; i--) {
			const depth = z + (i - 2) * .76 - cam.z;
			if (depth < -.24) continue;
			const size = [
				1.92,
				1.56,
				1.19,
				1.43,
				2.07
			][i];
			const spin = (i % 2 ? -1 : 1) * phase * (1 + i % 3) + i;
			const radial = (a, r) => {
				const [x, y, z] = gatePoint(i, a, r);
				return P(x, y, z);
			};
			const v = smooth(-.23, .9, depth);
			const width = min(3.2 * h, cam.f / max(1, depth) * .0045);
			for (const dr of [
				-.057,
				0,
				.022,
				.098
			]) path3d((p) => radial(tau * p, size + dr), 160, width * (dr === 0 ? 1.02 : .55), color(dr === .098 ? blue : gold, (dr === 0 ? .98 : .65) * v));
			const count = i === 2 ? 144 : 96;
			for (let j = 0; j < count; j++) {
				const a = spin + j * tau / count, major = j % 8 === 0;
				const start = radial(a, size - (major ? .235 : .065 + .053 * (j % 2) + .024 * cos(a * 12))), end = radial(a, size - .011);
				if (min(start[3], end[3]) < .2) continue;
				const luminous = v * (.68 + .27 * sin(a * 3 + phase * 5));
				segment(start, end, width * (major ? 1.55 : .8), color(major ? pale : gold, luminous));
				if (major) {
					segment(radial(a - .021, size - .061), start, width * .65, color(gold, .73 * v));
					segment(radial(a + .021, size - .061), start, width * .65, color(gold, .73 * v));
					spark(start, 6 * width, luminous, a);
					const node = radial(a, size + .14);
					if (visiblePoint(node, unit * .2)) {
						if (i === 1 || i === 3) medallion(node, j / 8, .94 * v, a);
						else bead(node, width * 1.75, color(pale, v));
					}
				}
			}
			const comet = radial(-spin, size + .022);
			if (visiblePoint(comet, unit * .1)) {
				glow(comet, width * 38, gold, .45 * v);
				spark(comet, 13 * width, v);
				path3d((p) => radial(-spin - p * .27, size + .022), 18, width * 1.6, color(pale, .84 * v));
			}
		}
		c.restore();
	}
	function crystal(x, y, z, r, angle, b) {
		const p = cam.project, center = p(x, y, z);
		if (!visiblePoint(center, r * center[2] * 3)) return;
		const upper = p(x, y - r * 1.91, z), lower = p(x, y + r * 2.27, z);
		const points = Array.from({ length: 6 }, (_, k) => {
			const a = angle + k * tau / 6;
			return p(x + cos(a) * r, y + .14 * r * cos(a), z + sin(a) * r);
		});
		const w = min(1.75 * h, center[2] * .004);
		for (let j = 0; j < 6; j++) {
			const a = points[j], v = points[(j + 1) % 6];
			const lit = .5 + .5 * cos(angle + j * tau / 6 + phase * 2);
			if ((a[3] + v[3]) / 2 > center[3]) continue;
			poly([
				upper,
				a,
				v
			], grad(upper, v, [[0, color(pale, b * .82)], [1, color(inkBlue, b * (.1 + .77 * lit))]]));
			poly([
				lower,
				a,
				v
			], grad(lower, v, [[0, color(blue, b * .92)], [1, color(pale, .65 * b * lit)]]));
			segment(a, upper, w, color(pale, b * .86));
			segment(lower, a, w, color(pale, b * .76));
			segment(a, v, w * .72, color(pale, b * .5));
		}
		spark(lower, w * 5, b);
		glow(center, r * center[2] * 3, blue, .24 * b);
	}
	const corridor = (z) => .4 + 1.31 * sin((z - 15) * .365);
	const stringPoint = (z, side, outer = 0) => {
		const wave = z * .82 + phase * 3 + side * 1.8;
		return [corridor(z) + side * (1.37 + .28 * sin(wave) + outer), .2 + .58 * sin(wave * .92 + .08 * phase * 3) + .28 * sin(z * 2.14 + phase * 4)];
	};
	function harp() {
		const P = cam.project;
		const b = smooth(2, 9.5, cam.z) * smooth(23.5, 19, cam.z);
		if (!b) return;
		c.save();
		c.globalAlpha = b;
		for (const side of [-1, 1]) {
			for (let lane = 0; lane < 4; lane++) path3d((t) => {
				const z = 9 + t * 15;
				const [x, y] = stringPoint(z, side, lane * .09);
				return P(x, y + .35 + lane * .052, z);
			}, 155, h * (lane ? .67 : 1.24), color(lane ? blue : gold, .57));
			for (let i = 68; i >= 0; i--) {
				const z = 9 + i * .214 + side * .079;
				if (z - cam.z < .23) continue;
				const [x, y] = stringPoint(z, side);
				const pos = P(x, y, z);
				if (pos[3] < .27) continue;
				const a = smooth(.27, 1.26, pos[3]) * smooth(15, 4, pos[3]);
				const w = min(pos[2] * .0042, 2.3 * h);
				const up = P(x, -4, z), end = P(x, y + .35, z);
				const k = i % 4 === 0;
				const pulse = pow(.5 + .5 * cos(z * 1.9 - phase * 15 + side), 14);
				segment(up, end, w * (k ? 1.2 : .54), grad(up, end, [
					[0, color(blue, .02)],
					[.43, color(inkBlue, a * .6)],
					[1, color(gold, a * (k ? 1 : .68))]
				]));
				if (k) {
					crystal(x, y, z, .081 + .028 * sin(z * 2), phase * 3 + i, a);
					bead(P(x, y - .25, z), w * 1.6, color(pale, a));
					glow(pos, 48 * w, gold, a * (.24 + .55 * pulse));
					const low = P(x, 2.9, z);
					segment(end, low, w * .59, grad(end, low, [[0, color(gold, a * .6)], [1, color(blue, 0)]]));
				} else {
					spark(pos, w * (2.8 + pulse * 6), a);
					bead(end, w * 1.45, color(gold, a));
				}
				if (pulse > .035) streak(P(x, y - 1.5, z), pos, 1.48 * w, pale, pulse * a);
			}
		}
		for (let i = 0; i < 13; i++) path3d((t) => {
			const z = 9 + t * 16, curve = sin(phase * 4 + z * .8 + i * .072);
			return P(corridor(z) + curve * .68 + (i - 6) * .088, 1.13 + .14 * curve + .18 * cos(i * .22 + z + phase * 2), z);
		}, 121, h * (i % 4 ? .58 : 1.14), color(i % 4 ? blue : gold, i % 4 ? .39 : .79));
		c.restore();
	}
	let planet;
	function makePlanet() {
		const ctx = canvas(600, 600), pixels = ctx.createImageData(600, 600);
		for (let j = 0; j < 600; j++) for (let i = 0; i < 600; i++) {
			const x = (i - 300) / 298, y = (j - 300) / 298, r = x * x + y * y;
			if (r > 1) continue;
			const z = Math.sqrt(1 - r);
			const incidence = clamp(.88 * x - .45 * y + .085 * z);
			const bands = y + .25 * x + .019 * sin(x * 9 + 3 * y) + .006 * cos(31 * x - 4 * y);
			const texture = .88 + .068 * sin(bands * 71) + .039 * cos(bands * 161) + .11 * sin(bands * 27 + .31 * cos(x * 20)) + .1 * (rnd() - .5);
			const edge = pow(1 - z, 3), v = pow(incidence, .48) * texture;
			const k = 4 * (i + 600 * j);
			pixels.data[k] = 6 + 284 * v + 202 * edge;
			pixels.data[k + 1] = 13 + 211 * v + 182 * edge;
			pixels.data[k + 2] = 41 + 88 * v + 117 * edge + 18 * sin(y * 6) * z;
			pixels.data[k + 3] = 255 * clamp((1 - r) * 149);
		}
		ctx.putImageData(pixels, 0, 0);
		return ctx.canvas;
	}
	function waveHeight(x, z) {
		return 1.18 + .105 * sin(x * 2.15 + z * 1.33 + phase * 5) + .057 * cos(x * 3.1 - z * 1.82 + phase * 4) + .036 * sin(z * 2 + phase * 5);
	}
	function tide() {
		const visible = smooth(15.6, 22.6, cam.z) * smooth(39.9, 33.8, cam.z);
		if (!visible) return;
		c.save();
		c.globalAlpha = visible;
		const P = cam.project;
		const x = 1.42, y = -1.12, z = 38.5;
		const center = P(x, y, z), r = 1.51 * center[2];
		if (center[3] > 1.45) {
			c.save();
			c.globalAlpha *= smooth(1.45, 2.94, center[3]);
			const rim = (a, radius) => {
				const X = radius * cos(a), Y = radius * .213 * sin(a), angle = -.265 + .09 * sin(phase * 3);
				return P(x + X * cos(angle) - Y * sin(angle), y + X * sin(angle) + Y * cos(angle), z + .977 * radius * sin(a));
			};
			glow(center, r * 3.8, "73,110,238", .45);
			glow([center[0] + r * .72, center[1] - r * .55], r * 2.1, gold, .36);
			for (let j = 0; j < 2; j++) {
				if (j === 1) {
					planet ??= makePlanet();
					c.save();
					c.translate(center[0], center[1]);
					c.rotate(cam.roll);
					c.drawImage(planet, -r, -r, 2 * r, 2 * r);
					arc(0, 0, r + .87 * h, 1.22 * h, color(pale, .85), -1.94, 2.73);
					arc(0, 0, r * 1.08, h * .84, color(gold, .47), phase * 2, 4.8, [2 * h, 5 * h]);
					c.restore();
				}
				for (let lane = 0; lane < 20; lane++) {
					const ringR = 1.91 + .055 * lane + (lane > 14 ? .29 : 0);
					path3d((f) => rim((j + f) * PI, ringR), 94, h * (lane % 5 === 0 ? 1.41 : .67), color(lane % 4 ? gold : pale, lane % 5 ? .21 : .83));
				}
				for (let k = 0; k < 156; k++) {
					const a = wrap(k * .618 + phase / tau) * tau;
					if (sin(a) < 0 !== (j === 1)) continue;
					const p = rim(a, 2.05 + stars[k][2] * 1.3);
					if (visiblePoint(p)) bead(p, min(h * 2, p[2] * .009), color(pale, .74));
				}
				const moonlet = rim(phase * 3, 3.66);
				if (sin(phase * 3) < 0 === (j === 1)) {
					glow(moonlet, r * .24, gold, .4);
					const R = r * .074;
					bead(moonlet, R, gradient(moonlet[0] - R, moonlet[1] + R, moonlet[0] + R, moonlet[1] - R, [
						[0, "#0b183c"],
						[.47, "#564b4d"],
						[.87, "#ffe7ae"]
					]));
				}
			}
			c.restore();
		}
		const horizon = P(cam.x, 1.05, cam.z + 24);
		halo(center[0], horizon[1], unit * .63, "49,96,213", .39);
		for (let row = 100; row >= 1; row--) {
			const Z = cam.z + 1 + row * row * .00232;
			const distance = Z - cam.z;
			const half = distance * W / cam.f * .87;
			const b = smooth(.98, 2.24, distance) * smooth(25, 9, distance);
			const vertex = (X) => P(X, waveHeight(X, Z), Z);
			path3d((f) => vertex(cam.x + (2 * f - 1) * half), 94, h * (row % 5 ? .69 : 1.25), color(row % 5 ? inkBlue : "127,194,250", b * (row % 5 ? .31 : .58)));
			const reflect = cam.x + (x - cam.x) * distance / max(2, z - cam.z);
			for (let j = 0; j < 10; j++) {
				const [a, v, w, q] = stars[row * 10 + j];
				const X = reflect + a * distance * .21;
				const p = vertex(X);
				if (!visiblePoint(p)) continue;
				const l = b * pow(.5 + .5 * cos(phase * 16 + v * 21 + Z * 5), 2) * smooth(1, .02, abs(a));
				if (l < .05) continue;
				segment(p, vertex(X + .024 + w * .114), h * (.76 + q), color(pale, l));
				if (j === 1) spark(p, 6 * h, l);
			}
		}
		c.restore();
	}
	function polarLights() {
		const strength = settings.aurora * .01 * (.88 + .22 * beat);
		if (!strength) return;
		c.save();
		c.globalCompositeOperation = "lighter";
		for (let side = 0; side < 2; side++) {
			const phase = time * .114 + side * PI + .32 * sin(time * .14);
			const knots = Array.from({ length: 72 }, (_, i) => {
				const u = i / 71, angle = phase + 3.8 * u;
				const f = sin(13 * u + phase * 2.1) * .56 + .32 * cos(22 * u - time * .4) + .11 * cos(34 * u + time * .6);
				const r = 2.7 + f * .84;
				const y = shaftY + 5.4 + 1.1 * sin(8 * u + time * .37);
				const a = cam.project(r * cos(angle), y, -r * sin(angle));
				const b = cam.project((r + .87) * cos(angle + .12), y - 1.35 - .45 * f, -(r + .87) * sin(angle + .12));
				if (a[3] < .16 || b[3] < .16) return null;
				return [
					a[0],
					a[1],
					(b[0] - a[0]) * sin(PI * u),
					(b[1] - a[1]) * sin(PI * u)
				];
			});
			for (let i = 0; i < 18; i++) {
				const t = i / 17, f = t * t;
				c.beginPath();
				let connected = false;
				for (const knot of knots) {
					if (!knot) {
						connected = false;
						continue;
					}
					const [x, y, dx, dy] = knot;
					if (connected) c.lineTo(x + dx * f, y + dy * f);
					else c.moveTo(x + dx * f, y + dy * f);
					connected = true;
				}
				c.lineWidth = max(.6, h * (i === 0 ? 1.25 : 4 + 37 * t));
				c.strokeStyle = color(i < 4 ? side ? theme.tint : theme.star : side ? theme.blue : theme.gold, strength * (i === 0 ? .31 : .066 * (1 - t)));
				c.stroke();
			}
		}
		c.restore();
	}
	function deepSky() {
		const strength = settings.showAstrolabe * settings.astrolabe * .01;
		const origin = cam.project(0, shaftY + 8.9, 0);
		if (strength && visiblePoint(origin)) {
			const r = origin[2] * .35;
			const twist = -time * .086 + cam.roll;
			c.save();
			c.translate(origin[0], origin[1]);
			c.rotate(twist);
			c.globalAlpha *= clamp(strength);
			const light = (.69 + .21 * sin(time * 1.67) + beat * .3 + tideLight * .35) * strength;
			halo(0, 0, r * 2.4, theme.blue, .4 * light);
			halo(0, 0, r * .96, gold, .38 * light);
			arc(0, 0, r * 1.06, h * .9, color(theme.star, .58), 0, tau, [h, 3 * h]);
			arc(0, 0, r * .89, h * .72, color(pale, .54));
			for (let i = 0; i < 8; i++) {
				const p = [0, -(r * (i % 2 ? .46 : .84) * (1 + .15 * beat + .11 * tideLight))];
				poly([
					[0, 0],
					[-r * .096, -r * .13],
					p
				], color(theme.pearl, light * .94));
				poly([
					[0, 0],
					[r * .096, -r * .13],
					p
				], color(gold, light * .49));
				point(0, -r * .89, r * .038, color(theme.pearl, .88));
				c.rotate(PI / 4);
			}
			diamond(0, 0, .49 * r, light);
			c.restore();
		}
		if (tideLight > 0) {
			const y = shaftY + lerp(5.75, 1.02, tideAge);
			for (const j of [0, 1]) {
				const radius = .1 + tideAge * (j ? .63 : .72);
				const sample = (f) => {
					const a = tau * f + time * .48;
					const r = radius * (1 + .025 * sin(a * 8 + time));
					return cam.project(r * cos(a), y + .076 * sin(a * 4), -r * sin(a));
				};
				path3d(sample, 90, h * (j ? .86 : 1.8), color(j ? theme.tint : pale, tideLight * .73));
				if (!j) for (let k = 0; k < 16; k++) spark(sample(k / 16), h * (k % 4 ? 3.4 : 8.5), tideLight);
			}
		}
	}
	function drawStairs() {
		const time = secondsInFlight;
		const weight = stairsOnly ? 1 : smooth(9.45, 7.34, time) * (time < 24 ? 1 : 0) + smooth(44.16, 47.8, time);
		if (weight < .001) return;
		c.save();
		c.globalAlpha = weight;
		singing.length = 0;
		const occupied = [];
		const layers = (settings.showLyrics ? visible.slice().reverse() : []).flatMap((cue) => {
			select(cue);
			const text = inscription(occupied) ?? [];
			return rearReading ? text.map((layer) => ({
				depth: layer.depth,
				draw: () => drawRearLyrics(layer.draw)
			})) : text;
		});
		if (!settings.transparentBackground) {
			const first = stairsOnly ? axisStart : -210 - floor(travel);
			const last = stairsOnly ? first + 432 : 273 - floor(travel);
			for (let i = first; i < last; i++) {
				const item = tread(i);
				if (item.alpha > .002) layers.push({
					depth: item.mid[3],
					draw: () => drawTread(item)
				});
			}
			if (settings.mainMoon && focus[3] > .55) layers.push({
				depth: focus[3],
				draw: () => {
					c.save();
					c.globalAlpha *= smooth(.55, 1.55, focus[3]);
					constellationMoon();
					c.restore();
				}
			});
		}
		layers.sort((a, b) => b.depth - a.depth);
		for (const layer of layers) layer.draw();
		if (!settings.transparentBackground && settings.runners && focus[3] > 1.3) {
			c.save();
			c.globalAlpha *= min(1, settings.runners / 100) * smooth(1.3, 2.9, focus[3]);
			ribbonLights();
			c.restore();
		}
		if (!settings.transparentBackground) fallingLights();
		c.restore();
	}
	function frame(t, now) {
		camera(t, now);
		if (stairsOnly) {
			axisStart = floor(shaftY * N / pitch) - 68;
			for (let i = 0; i < axes.length; i += 3) {
				const q = axisStart + i / 3;
				const angle = q * rad + turn;
				axes[i] = cos(angle);
				axes[i + 1] = stepY(q);
				axes[i + 2] = sin(angle);
			}
		}
		c = surface;
		c.setTransform(dpr, 0, 0, dpr, 0, 0);
		if (settings.transparentBackground) c.clearRect(0, 0, W, H);
		else {
			c.drawImage(sky.canvas, 0, 0, W, H);
			if (fade) {
				c.globalAlpha = 1 - mix;
				c.drawImage(fade.sky, 0, 0, W, H);
				c.globalAlpha = 1;
			}
			halo(cam.cx, cam.cy, unit * .75, theme.shaft, .38);
			if (settings.sky < 100) {
				c.fillStyle = color("0,0,0", 1 - settings.sky * .01);
				c.fillRect(0, 0, W, H);
			}
			if (settings.sky > 100) halo(cam.cx, cam.cy, unit * 1.1, theme.nebula, (settings.sky - 100) * .015);
			if (stairsOnly && settings.ocean) polarLights();
			starField();
			if (settings.decor) softLayer(foreground, unit * .0047, .63);
		}
		c = light;
		c.setTransform(dpr, 0, 0, dpr, 0, 0);
		c.clearRect(0, 0, W, H);
		c.lineCap = "round";
		if (stairsOnly) {
			if (settings.ocean && !settings.transparentBackground) deepSky();
			drawStairs();
			if (!settings.transparentBackground) flightDust();
		} else {
			if (!settings.transparentBackground) {
				if (cam.z > 34) drawStairs();
				tide();
				harp();
				gate();
				if (secondsInFlight < 11) drawStairs();
				flightDust();
			}
			if (stairWeight < .5) for (const cue of visible) {
				select(cue);
				drawRearLyrics(lyrics);
			}
		}
		c = surface;
		if (settings.bloom) composite(light.canvas, unit * .018, .0037 * settings.bloom);
		if (settings.bloom) composite(light.canvas, unit * .0031, .0039 * settings.bloom);
		c.drawImage(light.canvas, 0, 0, W, H);
	}
	let active = false, lastFrame = -Infinity, lastPosition = -Infinity, clock = 0, stamp = 0;
	let previousTitle = "", source, firstLine = -1, score = [];
	let visible = [], phrase, ink = 1, shimmer = 1;
	const mounts = /* @__PURE__ */ new Map();
	function select(cue) {
		phrase = cue;
		caption = cue.text;
		const duration = cue.end - cue.start;
		const elapsed = clock - cue.start;
		const { pre, tail } = transitionWindow(cue, settings.entrance, settings.exit);
		ink = smooth(-pre * .53, 0, elapsed) * smooth(-pre * .27, -pre * .78, clock - cue.end);
		shimmer = smooth(-pre, -pre * .3, elapsed) * smooth(tail, -pre * .1, clock - cue.end);
		u = clamp((elapsed + pre) / (duration + pre + tail));
		if (!cue.lights.length) {
			ink = shimmer = 1;
			u = .58;
		}
		const lineSeed = trackSeed + round(cue.start);
		linePhase = tau * noise(lineSeed);
		direction = noise(lineSeed + 3853) < .5 ? -1 : 1;
		lineSpan = Number.isFinite(duration) ? duration / 1e3 : 0;
		lineMid = cue.start / 1e3 + lineSpan * .5;
		anchor = round(motionAt(lineMid).travel);
	}
	function update(position, playing, lines, first, title, cover = null, pulse, interpolateHostTime = false) {
		if (!active || !root.clientWidth || !root.clientHeight) return;
		const now = performance.now();
		const nextHostDpr = host?.maxDpr() ?? Infinity;
		const resized = W !== root.clientWidth || H !== root.clientHeight || settings.quality !== renderQuality || hostDpr !== nextHostDpr;
		hostDpr = nextHostDpr;
		const nextReading = host?.rearContent?.(root.clientWidth, root.clientHeight);
		const readingChanged = nextReading !== rearReading;
		if (readingChanged) {
			rearReading = nextReading;
			mounts.clear();
		}
		if (draft) {
			const signature = JSON.stringify(draft);
			if (signature !== lastDraft) {
				lastDraft = signature;
				dirty = true;
			}
		}
		if (dirty) {
			font = fonts[settings.font];
			measurements.clear();
			mounts.clear();
			samplesByGlyph.clear();
		}
		const colors = settings.followCover ? cover : null;
		const coverChanged = colors !== lastCover;
		if (dirty || coverChanged) {
			lastCover = colors;
			const key = colors ? [colors.dominant, ...colors.palette].join("|") : settings.palette + ":" + settings.lyricColor;
			if (paletteKey !== key) {
				const next = moonfallPalette(settings, colors);
				if (paletteKey && playing && !resized) {
					if (fade) {
						sky.globalAlpha = 1 - mix;
						sky.drawImage(fade.sky, 0, 0, W, H);
						sky.globalAlpha = 1;
					}
					fade = {
						start: now,
						blend: blendMoonfall(theme, next),
						sky: sky.canvas,
						moon
					};
					sky = canvas(8, 8);
				} else fade = void 0;
				paletteKey = key;
				const tintMoon = next.moon !== targetTheme.moon;
				targetTheme = next;
				if (tintMoon) moon = makeMoon();
				if (!resized) makeSky();
			}
		}
		const songChanged = lines !== source || firstLine !== first || previousTitle !== title;
		const changed = dirty || songChanged || readingChanged;
		if (!playing && !fade && !resized && !changed && !coverChanged && !controls.needsFrame() && lastPosition === position) return;
		mix = fade && playing ? smooth(0, 760, now - fade.start) : 1;
		if (mix >= 1) fade = void 0;
		theme = fade ? fade.blend(mix) : targetTheme;
		({gold, pale, blue, inkBlue, amber} = theme);
		dirty = false;
		if (songChanged) {
			source = lines;
			firstLine = first;
			score = moonfallScore(lines ?? [], first);
			previousTitle = title;
			trackSeed = sessionSeed;
			for (const ch of title) trackSeed = Math.imul(trackSeed ^ ch.codePointAt(0), 16777619);
			flight = cameraPath(trackSeed, settings);
			mounts.clear();
		}
		if (resized) resize();
		if (position !== lastPosition || !playing || changed) {
			stamp = now;
			lastPosition = position;
		}
		clock = position + (interpolateHostTime && playing ? min(120, now - stamp) : 0);
		if (songChanged || !settings.ocean || !settings.bass) beat = 0;
		if (settings.ocean && settings.bass && playing) {
			const amplitude = settings.bass / 100 * smooth(.08, .92, pulse ?? 0);
			beat = lerp(beat, amplitude, 1 - exp(-(now - lastFrame) / (amplitude > beat ? 95 : 320)));
		}
		visible = phrasesAt(score, clock, settings.entrance, settings.exit);
		tideAge = 1;
		tideLight = 0;
		if (settings.ocean && settings.showLyrics && settings.showEcho && settings.echo) for (const cue of visible) {
			if (clock < cue.start) break;
			tideAge = clamp((clock - cue.start) / min(2350, cue.end - cue.start));
			tideLight = settings.echo * .01 * smooth(0, .18, tideAge) * smooth(1, .47, tideAge);
		}
		if (title && (!score.length || score[0].start > 1500)) {
			const end = score[0]?.start ?? Infinity;
			if (clock < end + settings.exit) visible.unshift({
				text: title,
				start: 0,
				end,
				lights: []
			});
		}
		frame(clock / 1e3, now);
		lastFrame = now;
		if (!root.classList.contains("is-painted")) root.classList.add("is-ready", "is-content", "is-painted");
	}
	return {
		root,
		update,
		needsFrame: controls.needsFrame,
		invalidateFonts: fontsChanged,
		activate() {
			active = true;
			lastFrame = -Infinity;
			lastPosition = -Infinity;
			root.classList.add("is-on");
		},
		deactivate() {
			active = false;
			controls.cancelDrag();
			root.classList.remove("is-on");
		},
		dispose() {
			active = false;
			controls.dispose();
			fade = void 0;
			root.remove();
			offFont();
			document.fonts.removeEventListener("loadingdone", fontsChanged);
			window.removeEventListener(moonfallEvent, reload);
			window.removeEventListener("storage", reload);
			mounts.clear();
			samplesByGlyph.clear();
			measurements.clear();
			for (const ctx of [
				surface,
				sky,
				light,
				blur,
				mist,
				stencil
			]) ctx.canvas.width = 1;
			paints.clear();
			halos.clear();
		}
	};
}
//#endregion
//#region third_party/workshop/moonfall/tingyu-modified/engine-src/moonfallEngineEntry.ts
/**
* Moonfall（月落星阶）独立引擎入口（Folium 移植）。
*
* 画面完全由 Zilux2 v1.4.0 的 createMoonfallStage 绘制；这里只把宿主容器、字体栈、
* 设置草稿、歌词/封面/脉冲/时钟接到 stage.update 上。不进行任何网络或存储访问。
*/
/**
* 挂载上游 stage。root 填满 host，canvas 由 stage 自己创建；默认就是 alpha 画布，
* 透明模式只是不画天空/背景层并 clearRect，所以运行中切换无需重建 stage。
*/
function createMoonfallEngine(host, options) {
	if (!host || !options || !options.draft) throw new Error("moonfall: host and draft are required");
	let fontStack = options.fontStack ?? "";
	const draft = options.draft;
	const stage = createMoonfallStage(draft, {
		fontStack: () => fontStack,
		maxDpr: options.maxDpr ?? (() => Infinity),
		rearContent: options.rearContent
	});
	const root = stage.root;
	root.style.cssText = "position:absolute;inset:0;width:100%;height:100%;overflow:hidden;";
	const canvas = root.querySelector("canvas");
	if (canvas) {
		canvas.setAttribute("aria-hidden", "true");
		canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:none;cursor:grab;outline:none;";
	}
	let disposed = false;
	host.appendChild(root);
	try {
		stage.activate();
	} catch (error) {
		stage.dispose();
		throw error;
	}
	const dispose = () => {
		if (disposed) return;
		disposed = true;
		try {
			stage.deactivate();
		} catch {}
		stage.dispose();
	};
	return {
		root,
		canvas,
		needsFrame: () => stage.needsFrame(),
		/** 更换宿主字体栈；替身会通知上游 stage 清空字形测量缓存并重排。 */
		setFont(stack) {
			if (!disposed && fontStack !== String(stack ?? "")) {
				fontStack = String(stack ?? "");
				stage.invalidateFonts();
			}
		},
		/** 宿主字体加载完成（或主题栈没变但需要重排）时，让 stage 的 fontsChanged 置脏并清缓存。 */
		invalidateFonts() {
			if (!disposed) stage.invalidateFonts();
		},
		/** 原地更新上游设置。stage 以 JSON 签名检测变化，无需重建 canvas。 */
		setSettings(next) {
			if (disposed || !next || typeof next !== "object") return;
			Object.assign(draft, next);
		},
		update(positionMs, playing, lines, first, title, cover = null, pulse, externalHostTime = false) {
			if (disposed) return;
			stage.update(positionMs, playing, lines, first, title, cover, pulse, externalHostTime);
		},
		dispose
	};
}
//#endregion
export { createMoonfallEngine };
