// SPDX-License-Identifier: AGPL-3.0
// https://cnb.cool/ai-zoomer/fork-from/folia @ 3994f22a9a0a82eccbca09e6d362084d5b4ece46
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

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/visualizer-jump/jumpStage.mjs
	const SVG_NS = "http://www.w3.org/2000/svg";
	const createPillarNode = () => {
		const node = document.createElement("div");
		node.style.cssText = [
			"position:absolute",
			"left:0",
			"top:0",
			"width:0",
			"height:0",
			"pointer-events:none",
			"will-change:transform"
		].join(";");
		const svg = document.createElementNS(SVG_NS, "svg");
		svg.setAttribute("aria-hidden", "true");
		svg.style.cssText = "position:absolute;overflow:visible;pointer-events:none;";
		const front = document.createElementNS(SVG_NS, "polygon");
		const side = document.createElementNS(SVG_NS, "polygon");
		const top = document.createElementNS(SVG_NS, "polygon");
		const disc = document.createElementNS(SVG_NS, "ellipse");
		const left = document.createElementNS(SVG_NS, "path");
		const right = document.createElementNS(SVG_NS, "path");
		[
			front,
			side,
			top,
			disc,
			left,
			right
		].forEach((face) => face.setAttribute("stroke-linejoin", "round"));
		[
			disc,
			left,
			right
		].forEach((face) => {
			face.style.display = "none";
		});
		svg.append(side, front, top, left, right, disc);
		const label = document.createElement("div");
		label.style.cssText = [
			"position:absolute",
			"left:0",
			"top:0",
			"pointer-events:none",
			"white-space:pre",
			"line-height:1",
			"text-align:center",
			"margin:0",
			"padding:0",
			"border:0",
			"overflow:visible",
			"transform-origin:0 0",
			"will-change:transform"
		].join(";");
		const labelClip = document.createElement("div");
		labelClip.style.cssText = "position:absolute;left:0;top:0;width:0;height:0;overflow:visible;";
		labelClip.append(label);
		node.append(svg, labelClip);
		return {
			node,
			svg,
			front,
			side,
			top,
			disc,
			left,
			right,
			label,
			labelClip
		};
	};
	const clamp01$2 = (value) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
	/**
	* 把一个 `rgba(r, g, b, a)` 拆成「不透明的那一层」+ 它自己的 alpha。
	*
	* 面色的 alpha 一直留在颜色里（正面 0.17、侧面 0.08、棱线 0.42），而 SVG 的
	* `fill-opacity` / `stroke-opacity` 是**另乘**上去的。于是「柱子透明度」拉到 100%
	* 也只画出一块 17% 的浅色——面板上写着不透明，画面上仍是一层灰，压住的译文字照样清楚，
	* 这跟「柱子要能遮住译文」是冲突的。
	*
	* 所以先把面色自身的 alpha 折进 `fill-opacity` / `stroke-opacity`：`opacity = own × 旋钮`。
	* 100% 就是 `1`，字面意义上的不透明；80%（默认档）时面仍偏透、译文照样读得出来。
	* 认不出来的颜色（命名色、`#rgb`）原样返回、alpha 当 1。
	*/
	/**
	* 旋钮的档位 → 屏幕上真正的 alpha。
	*
	* 面色的 alpha（正面 0.17、侧面 0.08）在这种画法里本来就是「这一层有多实」的一部分，
	* 旋钮只是在这之上再乘一份。所以旋钮 100% 时不能只是「原来的 0.17 × 1」——
	* 那还是 0.17。这里把旋钮当作**对满值的插值**：
	*
	*     alpha = own · t + (1 − own) · t³
	*
	* 两段各有分工：线性那段（`own · t`）保住这一面原本的轻重——侧面照旧比正面淡一档，
	* 三根滑杆推到同一个数时它们也不会糊成一样；三次那段（`(1 − own) · t³`）负责推满，
	* t = 1 时正好是 1（字面意义上的不透明）。两头都对得上：t = 1 是实心，
	* **t = 0 就一点不剩**——以前最低 0.05，而那一档仍留着 `own` 那一份底色，滑到底面上还有一层雾，
	* 想「只留轮廓」「只留字」做不到。
	*/
	const resolveFaceOpacity = (mix, own) => {
		const t = clamp01$2(Number(mix) || 0);
		const base = clamp01$2(Number.isFinite(own) ? own : 1);
		return clamp01$2(base * t + (1 - base) * t * t * t);
	};
	const splitAlpha = (color) => {
		const text = typeof color === "string" ? color.trim() : "";
		const match = /^rgba\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)$/.exec(text);
		if (!match) return {
			color: text,
			alpha: 1
		};
		const alpha = clamp01$2(Number(match[4]));
		return {
			color: `rgb(${match[1]}, ${match[2]}, ${match[3]})`,
			alpha
		};
	};
	const px = (value) => `${value.toFixed(2)}px`;
	/**
	* 译文那一块字的 `text-shadow`：一条软影 + 一圈辉光。
	*
	* 辉光走 `text-shadow` 而不是背后垫一块渐变底：`text-shadow` 跟着字形走，
	* 光只从笔画周围晕开，柱子从字缝里看得见；垫一块底则是整块矩形，压上去像贴了一张纸。
	* 两圈半径一近一远（大一半的那个更淡），晕出去才像光，而不是一圈描边。
	* 半径跟着字号走，字号拧大时光不会显得变小。
	*/
	const buildTranslationShadow = (layout) => {
		const layers = [];
		if (layout.textShadow) layers.push(layout.textShadow);
		const glow = clamp01$2(layout.glowOpacity ?? 0);
		if (layout.glow && glow > .02 && layout.glowColor) {
			const size = Math.max(1, Number(layout.sizePx) || 1);
			const tint = (share) => withGlowAlpha(layout.glowColor, glow * share);
			layers.push(`0 0 ${(size * .12).toFixed(1)}px ${tint(1)}`);
			layers.push(`0 0 ${(size * .26).toFixed(1)}px ${tint(.7)}`);
			layers.push(`0 0 ${(size * .55).toFixed(1)}px ${tint(.4)}`);
		}
		return layers.length > 0 ? layers.join(", ") : "none";
	};
	/** 把 `rgba(r, g, b, a)` 的 alpha 改成给定的值（调色板给的都是 rgba，认不出来就原样返回）。 */
	const withGlowAlpha = (color, alpha) => {
		const match = /^rgba\(([^)]+)\)$/.exec(String(color ?? ""));
		if (!match) return color;
		const parts = match[1].split(",").map((part) => part.trim());
		if (parts.length < 3) return color;
		return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${clamp01$2(alpha).toFixed(3)})`;
	};
	/**
	* 屏幕正中那块译文的壳：一层定位用的 `node` + 一块居中、可整体透视的 `body`。
	*
	* 辉光不是垫在字后面的一个节点，而是 `body` 上的 `text-shadow`（见 buildTranslationShadow）：
	* 光跟着字形走，柱子从字缝里看得见。
	*
	* 为什么一层的字要拆成「每字一格」（见 writeTranslationRows）：浏览器只对**矩阵**做
	* 真透视，对一整段 `white-space:pre` 的文字不做——那样整块字是一张平面的图，
	* 只能一起压扁。每个字自己一格（`inline-block`）之后，字仍然按行排，透视却逐字生效：
	* 靠上的字被压得更扁、更往里收，整块才像铺在地上的一行行字。
	*/
	const createTranslationLayer = () => {
		const node = document.createElement("div");
		node.style.cssText = [
			"position:absolute",
			"left:0",
			"top:0",
			"width:100%",
			"height:100%",
			"pointer-events:none",
			"visibility:hidden",
			"will-change:opacity"
		].join(";");
		const body = document.createElement("div");
		body.style.cssText = [
			"position:absolute",
			"left:0",
			"top:0",
			"width:max-content",
			"max-width:none",
			"transform-origin:50% 100%",
			"text-align:center",
			"white-space:nowrap",
			"transform-style:flat",
			"will-change:transform"
		].join(";");
		node.append(body);
		return {
			node,
			body,
			state: {
				key: null,
				look: null,
				transform: null,
				alpha: null,
				shown: false
			}
		};
	};
	/**
	* 把这一句的字码进那块译文：一句一换（`key` 变了才走这里），所以每行一个 `div`、
	* 每个字一个 `span` 是可以接受的开销——译文一次只露一句，几十个字。
	*
	* 逐字那一档（`perGlyph`）顺手给每个字算好它自己的透视矩阵：它们是**这一句的**属性，
	* 换句才变，所以写在这里而不是每帧写（逐帧写等于每帧几十次 `style.transform`）。
	*/
	const writeTranslationRows = (translation, rows, layout) => {
		const glyphs = Boolean(layout?.perGlyph);
		const tilt = layout?.glyphTilt ?? null;
		const lineCount = Math.max(1, rows.length);
		const nodes = rows.map((row, rowIndex) => ({
			row,
			rowIndex
		})).filter(({ row }) => Array.isArray(row) ? row.length > 0 : Boolean(row)).map(({ row, rowIndex }) => {
			const line = document.createElement("div");
			line.style.cssText = "display:block;white-space:nowrap;";
			if (!glyphs || typeof row === "string") {
				line.textContent = Array.isArray(row) ? row.join("") : row;
				return line;
			}
			const offset = Math.max(0, lineCount - 1 - rowIndex) * (Number(tilt?.lineHeight) || 0);
			const matrix = layout.glyphTilt?.glyphMatrix?.(offset) ?? null;
			row.forEach((char) => {
				const span = document.createElement("span");
				span.textContent = char;
				span.style.cssText = "display:inline-block;transform-origin:50% 100%;white-space:pre;";
				if (matrix) span.style.transform = matrix;
				line.append(span);
			});
			return line;
		});
		translation.body.replaceChildren(...nodes);
	};
	/**
	* 挤压时横向补多少：竖直压掉（或拉出）的那一份乘这个系数再补到横向上。
	*
	* 不是「体积守恒」的 1:1（`2 − squash`）：原版的棋子被压矮时只是略胖一点，
	* 1:1 补回来会把它压成一张饼。0.5 是「看得出来、不过头」。
	*/
	const SQUASH_WIDTH_GAIN = .5;
	const createJumpStage = (container) => {
		const root = document.createElement("div");
		root.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none;contain:layout paint style;";
		const canvas = document.createElement("div");
		canvas.style.cssText = [
			"position:absolute",
			"left:0",
			"top:0",
			"width:100%",
			"height:100%",
			"pointer-events:none",
			"will-change:transform"
		].join(";");
		const trail = document.createElement("div");
		trail.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;";
		const scene = document.createElement("div");
		scene.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;";
		const impact = document.createElement("div");
		impact.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;";
		canvas.append(trail, scene);
		const translation = createTranslationLayer();
		root.append(translation.node, canvas);
		container.append(root);
		/**
		* 译文与整套舞台谁压着谁（见 jumpTranslation 的 TRANSLATION_LAYERS）。
		*
		* 这里不用 `z-index`：两个兄弟本来就在同一个层叠上下文里，`z-index` 排得出层序
		* （`contain: layout paint style` 与 `canvas` 的合成层都不妨碍这一点），但那要多养一对
		* 数字——`z-index` 得跟 DOM 手动同步，翻档时还要保证没人动过。而这两个节点的先后
		* 本身就是答案：**后画的压在先画的上面**，`append` 一下 DOM 顺序就是层序，闭包里
		* 记一个字符串就够。
		*
		* `append` 一个已在树上的节点等于把它挪到最后一位，所以每次只动一个节点就够了：
		* 翻到「之上」就把译文挪到画布之后，翻回「之下」就把画布挪到译文之后。
		* 档位没变时一个节点都不碰——重挂会让兄弟链上那一批样式重新算一遍。
		*
		* 这一处的开销只是那一次 `append`：层级不进任何排版缓存的键，`client.repaint`
		* 也把它从「旋钮变了就整表作废」的判据里排掉了（见那里的注释）。
		*/
		let translationLayer = "behind";
		const setTranslationLayer = (layer) => {
			const next = layer === "above" ? "above" : "behind";
			if (next === translationLayer) return;
			translationLayer = next;
			root.append(next === "above" ? translation.node : canvas);
		};
		const pillars = [];
		let reading = null, cameraX = 0, cameraY = 0;
		const clipLabel = (entry) => {
			if (!reading || !entry.readingBase) return;
			const x = reading.left - cameraX - entry.readingBase.x, y = reading.top - cameraY - entry.readingBase.y;
			const right = x + reading.width, bottom = y + reading.height;
			const clip = `polygon(${px(x)} ${px(y)},${px(right)} ${px(y)},${px(right)} ${px(bottom)},${px(x)} ${px(bottom)})`;
			if (entry.readingClip !== clip) {
				entry.readingClip = clip;
				entry.labelClip.style.clipPath = clip;
			}
		};
		const setReadingBounds = (bounds, width, height) => {
			reading = bounds;
			translation.node.style.clipPath = `inset(${px(bounds.top)} ${px(Math.max(0, width - bounds.left - bounds.width))} ${px(Math.max(0, height - bounds.top - bounds.height))} ${px(bounds.left)})`;
		};
		/** 现在画不画柱顶那块字（宿主的 `getDisplay().showText`）；见 `setTextVisible`。 */
		let textVisible = true;
		let runner = null;
		let arrangeKey = null;
		const trailDots = [];
		const trailRings = [];
		/** 取（必要时新建）第 `index` 根柱子的壳。池子只增不减，多出来的藏起来。 */
		const acquirePillar = (index) => {
			const slot = Math.max(0, Math.round(index));
			while (pillars.length <= slot) {
				const entry = createPillarNode();
				entry.slot = pillars.length;
				entry.label.style.visibility = textVisible ? "" : "hidden";
				scene.append(entry.node);
				pillars.push(entry);
			}
			return pillars[slot];
		};
		/**
		* 只留下这批柱子，按给定顺序重排：后 append 的盖住先 append 的。
		* 顺序即绘制顺序（画家算法）：要画的就是这份列表本身，不再另养一套 z-index 等它同步。
		*/
		const arrange = (entries) => {
			const ordered = Array.isArray(entries) ? entries.filter(Boolean) : [];
			const key = ordered.map((entry) => entry.slot).join(" ");
			if (key === arrangeKey) return ordered;
			arrangeKey = key;
			const visible = new Set(ordered);
			pillars.forEach((entry) => {
				const hidden = !visible.has(entry);
				if (entry.hidden === hidden) return;
				entry.hidden = hidden;
				entry.node.style.display = hidden ? "none" : "";
			});
			ordered.forEach((entry) => scene.append(entry.node));
			if (runner) scene.append(runner.shadow);
			scene.append(impact);
			if (runner) scene.append(runner.node);
			return ordered;
		};
		/**
		* 镜头：整块画布在画面里的平移量（正数 = 内容往右/往下走）。
		* 行内的每一次跳、行与行之间的每一次换手，都只落在这个平移上——
		* 柱子自己的位置从来不动，于是「小人每跳一次，镜头走一格」。
		*/
		const moveCanvas = (offsetX, offsetY) => {
			canvas.style.transform = `translate3d(${px(offsetX)}, ${px(offsetY)}, 0)`;
			cameraX = offsetX;
			cameraY = offsetY;
			pillars.forEach(clipLabel);
		};
		/**
		* 写一根柱子。
		*
		* `base` 是盒底中心在屏幕上的位置；`box` 是 jumpProject.boxFaces 算好的三个面
		* （坐标以盒底中心为原点，像素）。`label.transform` 是贴面的矩阵（或「上方」那一档的
		* 平移），由 jumpProject.placeText 算好——这一层不再自己摆字。
		*
		* `faceAlpha` 是**正面 / 顶面**的浓淡（就是「柱子透明度」那一根），`sideAlpha` 是
		* **侧面填充**的浓淡（「侧面填充透明度」），`edgeAlpha` 是棱线，各管各的。
		* `rowFade` 是行与行的主次（「其他行浓淡」）：它乘在这三样**算出来的 alpha** 上，
		* 而不是再去参与插值——旋钮写多少，其他行就是当前行的几成，面板上说得清。
		* `opacity` 只管这一行登场时整块的淡入——与 `rowFade` 分开是因为字不能跟着柱面一起被压暗
		* （见 `label.opacity`），侧面也不能跟着正面的浓度走（见下面的 `paintFace`）。
		*/
		const paintPillar = (entry, options) => {
			const { base, box, cylinder, colors, opacity, faceAlpha, sideAlpha, edgeAlpha, rowFade, label } = options;
			entry.readingBase = base;
			clipLabel(entry);
			const shape = cylinder ?? box;
			const bbox = shape?.bbox ?? {
				x: 0,
				y: 0,
				width: 1,
				height: 1
			};
			const state = entry.state ?? (entry.state = {});
			if (state.shape !== shape) {
				state.shape = shape;
				entry.svg.setAttribute("viewBox", `${bbox.x.toFixed(2)} ${bbox.y.toFixed(2)} ${bbox.width.toFixed(2)} ${bbox.height.toFixed(2)}`);
				entry.svg.style.left = px(bbox.x);
				entry.svg.style.top = px(bbox.y);
				entry.svg.style.width = px(bbox.width);
				entry.svg.style.height = px(bbox.height);
				const show = (node, on) => {
					node.style.display = on ? "" : "none";
				};
				const writePoints = (node, points) => {
					node.setAttribute("points", points.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(" "));
				};
				show(entry.side, !cylinder);
				show(entry.front, !cylinder);
				show(entry.top, !cylinder);
				show(entry.left, Boolean(cylinder));
				show(entry.right, Boolean(cylinder));
				show(entry.disc, Boolean(cylinder));
				if (cylinder) {
					const disc = cylinder.disc;
					entry.disc.setAttribute("cx", disc.cx.toFixed(2));
					entry.disc.setAttribute("cy", disc.cy.toFixed(2));
					entry.disc.setAttribute("rx", disc.rx.toFixed(2));
					entry.disc.setAttribute("ry", disc.ry.toFixed(2));
					entry.left.setAttribute("d", cylinder.halves.left);
					entry.right.setAttribute("d", cylinder.halves.right);
				} else {
					writePoints(entry.side, box.faces.side);
					writePoints(entry.front, box.faces.front);
					writePoints(entry.top, box.faces.top);
				}
			}
			const look = [
				colors.top,
				colors.front,
				colors.side,
				colors.edge,
				faceAlpha,
				sideAlpha,
				edgeAlpha,
				rowFade,
				label?.text ?? "",
				label?.width,
				label?.height,
				label?.fontSize,
				label?.transform,
				label?.color,
				label?.fontFamily,
				label?.fontWeight,
				label?.opacity
			].join("|");
			if (state.look !== look) {
				state.look = look;
				const faceMix = String(clamp01$2(faceAlpha ?? 1));
				const sideMix = String(clamp01$2(sideAlpha ?? faceAlpha ?? 1));
				const edgeMix = String(clamp01$2(edgeAlpha ?? 1));
				const fade = clamp01$2(rowFade ?? 1);
				const paintFace = (node, fill, mix) => {
					const face = splitAlpha(fill);
					const edge = splitAlpha(colors.edge);
					node.setAttribute("fill", face.color);
					node.setAttribute("fill-opacity", String(clamp01$2(resolveFaceOpacity(mix, face.alpha) * fade)));
					node.setAttribute("stroke", edge.color);
					node.setAttribute("stroke-opacity", String(clamp01$2(resolveFaceOpacity(edgeMix, edge.alpha) * fade)));
					node.setAttribute("stroke-width", "1.2");
				};
				if (cylinder) {
					paintFace(entry.left, colors.front, faceMix);
					paintFace(entry.right, colors.side, sideMix);
					paintFace(entry.disc, colors.top, faceMix);
				} else {
					paintFace(entry.side, colors.side, sideMix);
					paintFace(entry.front, colors.front, faceMix);
					paintFace(entry.top, colors.top, faceMix);
				}
				if (label) {
					entry.label.style.display = "";
					entry.label.textContent = label.text ?? "";
					entry.label.style.width = px(label.width);
					entry.label.style.height = px(label.height);
					entry.label.style.fontSize = px(label.fontSize);
					entry.label.style.color = label.color;
					entry.label.style.fontFamily = label.fontFamily;
					entry.label.style.fontWeight = String(label.fontWeight);
					entry.label.style.transform = label.transform;
					entry.label.style.opacity = String(clamp01$2(label?.opacity ?? 1));
				} else entry.label.style.display = "none";
			}
			const alpha = clamp01$2(opacity).toFixed(3);
			if (state.alpha !== alpha) {
				state.alpha = alpha;
				entry.node.style.opacity = alpha;
			}
			entry.node.style.transform = `translate3d(${px(base.x)}, ${px(base.y)}, 0)`;
		};
		/**
		* 小人：照跳一跳原版那一枚「棋子」——一颗头 + 一个胶囊身子，**没有手脚**。
		* 原版里他就是这么一个棋子：蓄力时压矮、腾空时拉长，靠挤压本身表达动作。
		*
		* 尺寸一律写在 `em` 里（`fontSize` 就是他的像素高），于是整只人跟着「小人尺寸」旋钮
		* 一起放大缩小、比例不变；盒子是 `0.62em × 1em`，`transform-origin: 50% 100%`
		* 就是脚下那一点——挤压只从脚往上压，人不会陷进柱子里。
		*
		* 影子是**另一个节点**：它留在柱顶，不跟着人飞，所以不能挂在人身上被一起挤压；
		* 它画在小人之前，压不到人身上。
		*/
		const createRunner = () => {
			const shadow = document.createElement("div");
			shadow.style.cssText = [
				"position:absolute",
				"left:0",
				"top:0",
				"display:none",
				"border-radius:50%",
				"pointer-events:none",
				"will-change:transform",
				"background:radial-gradient(50% 50% at 50% 50%, rgba(6,10,22,0.62), rgba(6,10,22,0) 70%)"
			].join(";");
			const node = document.createElement("div");
			node.style.cssText = [
				"position:absolute",
				"left:0",
				"top:0",
				"width:0.62em",
				"height:1em",
				"transform-origin:50% 100%",
				"pointer-events:none",
				"display:none",
				"will-change:transform"
			].join(";");
			const part = (extra) => {
				const el = document.createElement("div");
				el.style.cssText = `position:absolute;${extra}`;
				return el;
			};
			const gloss = ["background-color:currentColor", "background-image:radial-gradient(circle at 32% 24%, rgba(255,255,255,0.5), rgba(255,255,255,0) 62%)"].join(";");
			const skin = ["background-color:currentColor", "background-image:radial-gradient(circle at 32% 22%, rgba(255,255,255,0.5), rgba(255,255,255,0) 62%),linear-gradient(rgba(6,10,22,0) 52%, rgba(6,10,22,0.2))"].join(";");
			const head = part(`left:0.14em;top:0;width:0.34em;height:0.34em;border-radius:50%;${gloss}`);
			const body = part([
				"left:0.05em",
				"top:0.32em",
				"width:0.52em",
				"height:0.68em",
				"border-radius:0.26em 0.26em 0.14em 0.14em",
				skin
			].join(";"));
			node.append(body, head);
			scene.append(shadow, node);
			return {
				node,
				shadow
			};
		};
		/**
		* 画小人。
		*
		* `feet` 是此刻脚下那一点的屏幕坐标（含腾空那一下），`ground` 是同一时刻落在线路上的
		* 那一点（不含腾空）——人踩 `feet`、影子留在 `ground`。`squash` 是竖直方向的缩放
		* （1 原样、<1 压矮、>1 拉长，见 jumpCourse），横向按它补回来；
		* `groundSquash` 是柱顶在屏幕上的扁度（影子的椭圆照它压）。
		*/
		const paintRunner = (options) => {
			if (!runner) runner = createRunner();
			const state = runner.state ?? (runner.state = {});
			if (!options) {
				if (state.shown !== false) {
					state.shown = false;
					runner.node.style.display = "none";
					runner.shadow.style.display = "none";
				}
				return;
			}
			const { feet, ground, height, color, squash, groundSquash } = options;
			const size = Math.max(6, height);
			const air = clamp01$2((ground.y - feet.y) / Math.max(1, size * .55));
			if (state.shown !== true) {
				state.shown = true;
				runner.node.style.display = "";
				runner.shadow.style.display = "";
			}
			const look = `${size.toFixed(2)}|${groundSquash}|${color}`;
			if (state.look !== look) {
				state.look = look;
				runner.node.style.fontSize = `${size.toFixed(2)}px`;
				runner.node.style.color = color;
				const rx = size * .42;
				const ry = rx * Math.max(.16, Number(groundSquash) || .5) * .8;
				runner.shadow.style.width = px(rx * 2);
				runner.shadow.style.height = px(ry * 2);
			}
			const wide = 1 + (1 - squash) * SQUASH_WIDTH_GAIN;
			const bodyTransform = [
				`translate3d(${px(feet.x)}, ${px(feet.y)}, 0)`,
				"translate(-50%, -100%)",
				`scale(${wide.toFixed(3)}, ${squash.toFixed(3)})`
			].join(" ");
			if (state.bodyTransform !== bodyTransform) {
				state.bodyTransform = bodyTransform;
				runner.node.style.transform = bodyTransform;
			}
			const shadowOpacity = (.38 * (1 - .5 * air)).toFixed(3);
			if (state.shadowOpacity !== shadowOpacity) {
				state.shadowOpacity = shadowOpacity;
				runner.shadow.style.opacity = shadowOpacity;
			}
			const shrink = (1 - .35 * air).toFixed(3);
			const shadowTransform = [
				`translate3d(${px(ground.x)}, ${px(ground.y)}, 0)`,
				"translate(-50%, -50%)",
				`scale(${shrink}, ${shrink})`
			].join(" ");
			if (state.shadowTransform !== shadowTransform) {
				state.shadowTransform = shadowTransform;
				runner.shadow.style.transform = shadowTransform;
			}
		};
		/**
		* 跳跃轨迹：已经跳过的拱线 + 落点的小坑。
		*
		* 拱线用一串小圆点画，不用「旋转的细长条」：细长条一旦角度算错就会连成一片，
		* 看起来像地面被划花了。圆点只吃位置，画不歪。
		*
		* 这一层的节点是**池化复用**的（见 takeTrailSlot）：内容在同一行里几乎不动，
		* 每帧推倒重来纯属浪费。
		*/
		const takeTrailSlot = (pool, index, kind) => {
			let slot = pool[index];
			if (!slot) {
				const node = document.createElement("div");
				node.style.cssText = kind === "ring" ? "position:absolute;left:0;top:0;display:none;box-sizing:border-box;border-radius:50%;border-style:solid;" : "position:absolute;left:0;top:0;display:none;border-radius:50%;";
				trail.append(node);
				slot = {
					node,
					shown: false,
					styles: Object.create(null)
				};
				pool[index] = slot;
			}
			return slot;
		};
		/** 写一样式前先比一次：值没变就不要去碰 CSSOM（这一层可能有几十个节点在复用）。 */
		const writeTrailStyle = (slot, prop, value) => {
			if (slot.styles[prop] === value) return;
			slot.styles[prop] = value;
			slot.node.style[prop] = value;
		};
		const showTrailSlot = (slot) => {
			if (slot.shown) return;
			slot.shown = true;
			slot.node.style.display = "";
		};
		const hideTrailSlot = (slot) => {
			if (!slot.shown) return;
			slot.shown = false;
			slot.node.style.display = "none";
		};
		const drawTrail = (segments) => {
			let dots = 0;
			let rings = 0;
			(segments ?? []).forEach((segment) => {
				const color = segment.color ?? "#8fc7ff";
				if (segment.kind === "ellipse") {
					const slot = takeTrailSlot(trailRings, rings, "ring");
					rings += 1;
					showTrailSlot(slot);
					writeTrailStyle(slot, "width", px(segment.rx * 2));
					writeTrailStyle(slot, "height", px(segment.ry * 2));
					writeTrailStyle(slot, "borderWidth", "1px");
					writeTrailStyle(slot, "borderColor", color);
					writeTrailStyle(slot, "opacity", String(clamp01$2(segment.opacity)));
					writeTrailStyle(slot, "transform", `translate3d(${px(segment.x - segment.rx)}, ${px(segment.y - segment.ry)}, 0)`);
					return;
				}
				const points = segment.points ?? [];
				points.forEach((point, index) => {
					if (index === 0) return;
					const dotSize = 2.4;
					const slot = takeTrailSlot(trailDots, dots, "dot");
					dots += 1;
					showTrailSlot(slot);
					writeTrailStyle(slot, "width", `${dotSize}px`);
					writeTrailStyle(slot, "height", `${dotSize}px`);
					writeTrailStyle(slot, "background", color);
					writeTrailStyle(slot, "opacity", String(clamp01$2(segment.opacity * (.3 + .7 * (index / Math.max(1, points.length - 1))))));
					writeTrailStyle(slot, "transform", `translate3d(${px(point.x - dotSize / 2)}, ${px(point.y - dotSize / 2)}, 0)`);
				});
			});
			for (let index = dots; index < trailDots.length; index += 1) hideTrailSlot(trailDots[index]);
			for (let index = rings; index < trailRings.length; index += 1) hideTrailSlot(trailRings[index]);
		};
		/**
		* 落地那一瞬：每个落点上一圈铺开的环 + 几粒飞散的尘。
		*
		* 环与尘都画成圆 / 椭圆：柱顶是一块斜面，纵向照 `squash` 压扁才像摊在顶面上。
		* 这一层每帧整批换掉（`replaceChildren`）——特效只在落地后那零点几秒里有内容，
		* 平时是空的，留着节点不动反而会在拖动进度时留下上一帧的环。
		*/
		const drawImpact = (stamps) => {
			const nodes = [];
			(stamps ?? []).forEach((stamp) => {
				const color = stamp.color ?? "#8fc7ff";
				const alpha = clamp01$2(stamp.opacity);
				if (alpha <= .004) return;
				const rx = Math.max(1, Number(stamp.radius) || 1);
				const ry = Math.max(1, rx * (Number(stamp.squash) || .5));
				const ring = document.createElement("div");
				ring.style.cssText = [
					"position:absolute",
					"left:0",
					"top:0",
					"box-sizing:border-box",
					`width:${px(rx * 2)}`,
					`height:${px(ry * 2)}`,
					`border:2px solid ${color}`,
					"border-radius:50%",
					`opacity:${alpha.toFixed(3)}`,
					`transform:translate3d(${px(stamp.x - rx)}, ${px(stamp.y - ry)}, 0)`
				].join(";");
				nodes.push(ring);
				(stamp.dust ?? []).forEach((dot) => {
					const size = Math.max(1.4, Number(stamp.dotSize) || 2.2);
					const dotAlpha = clamp01$2(alpha * clamp01$2(dot.opacity));
					if (dotAlpha <= .004) return;
					const grain = document.createElement("div");
					grain.style.cssText = [
						"position:absolute",
						"left:0",
						"top:0",
						"border-radius:50%",
						`width:${px(size)}`,
						`height:${px(size)}`,
						`background:${color}`,
						`opacity:${dotAlpha.toFixed(3)}`,
						`transform:translate3d(${px(dot.x - size / 2)}, ${px(dot.y - size / 2)}, 0)`
					].join(";");
					nodes.push(grain);
				});
			});
			if (nodes.length === 0 && impact.childElementCount === 0) return;
			impact.replaceChildren(...nodes);
		};
		/**
		* 屏幕正中那块译文。`layout` 是上层算好的一整块（行、字号、贴哪、透视、浓淡）：
		*
		* ```js
		* { key, rows, sizePx, lineHeight, fontFamily, fontWeight, color, glow, glowColor,
		*   glowOpacity, opacity, tilt, textShadow, anchor: { x, y }, scaleX, scaleY }
		* ```
		*
		* `rows` 是「一行的字符串」或「一行的字数组」（数组就逐字密排，透视逐字生效）。
		* 一切都由上层算好：这一层只管把字码到节点上、把矩阵写进 `transform`。
		*/
		const paintTranslation = (layout) => {
			if (!layout) {
				hideTranslation();
				return;
			}
			const state = translation.state;
			const key = String(layout.key ?? "");
			const rows = Array.isArray(layout.rows) ? layout.rows : Array.isArray(layout.rows?.lines) ? layout.rows.lines : [];
			if (state.key !== key) {
				state.key = key;
				writeTranslationRows(translation, rows, layout);
			}
			const look = [
				layout.sizePx,
				layout.lineHeight,
				layout.fontFamily,
				layout.fontWeight,
				layout.color,
				layout.textShadow,
				layout.strokeColor,
				layout.glow ? 1 : 0,
				layout.glowColor ?? "",
				layout.glowOpacity ?? "",
				layout.scaleX,
				layout.scaleY
			].join("|");
			if (state.look !== look) {
				state.look = look;
				translation.body.style.fontSize = px(layout.sizePx);
				translation.body.style.lineHeight = px(layout.lineHeight);
				translation.body.style.fontFamily = layout.fontFamily ?? "sans-serif";
				translation.body.style.fontWeight = String(layout.fontWeight ?? 500);
				translation.body.style.color = layout.color ?? "#ffffff";
				translation.body.style.webkitTextStroke = layout.strokeColor ? `1px ${layout.strokeColor}` : "0";
				translation.body.style.textShadow = buildTranslationShadow(layout);
			}
			const anchorPercent = Number.isFinite(layout.anchor?.anchorPercent) ? layout.anchor.anchorPercent : -100;
			const transformOrigin = `50% ${anchorPercent === 0 ? "0%" : anchorPercent === -50 ? "50%" : "100%"}`;
			if (state.origin !== transformOrigin) {
				state.origin = transformOrigin;
				translation.body.style.transformOrigin = transformOrigin;
			}
			const transform = [
				`translate3d(${px(layout.anchor?.x ?? 0)}, ${px(layout.anchor?.y ?? 0)}, 0)`,
				`translate(-50%, ${anchorPercent}%)`,
				`scale(${(Number(layout.scaleX) || 1).toFixed(4)}, ${(Number(layout.scaleY) || 1).toFixed(4)})`,
				layout.tilt ?? ""
			].join(" ");
			if (state.transform !== transform) {
				state.transform = transform;
				translation.body.style.transform = transform;
			}
			const alpha = clamp01$2(layout.opacity ?? 1).toFixed(3);
			if (state.alpha !== alpha) {
				state.alpha = alpha;
				translation.node.style.opacity = alpha;
			}
			if (state.shown !== true) {
				state.shown = true;
				translation.node.style.visibility = "";
			}
		};
		/** 这一帧没有译文可画（间奏、前奏、整行没有译文）：整层收起来，一个节点都不留。 */
		const hideTranslation = () => {
			const state = translation.state;
			if (state.shown === false) return;
			state.shown = false;
			translation.node.style.visibility = "hidden";
			state.key = null;
			state.look = null;
		};
		const setTextVisible = (visible) => {
			const next = visible !== false;
			if (next === textVisible) return;
			textVisible = next;
			pillars.forEach((entry) => {
				entry.label.style.visibility = next ? "" : "hidden";
			});
		};
		return {
			root,
			setReadingBounds,
			acquirePillar,
			arrange,
			moveCanvas,
			paintPillar,
			paintRunner,
			drawTrail,
			drawImpact,
			paintTranslation,
			setTextVisible,
			setTranslationLayer,
			dispose: () => {
				root.remove();
				pillars.length = 0;
				trailDots.length = 0;
				trailRings.length = 0;
				arrangeKey = null;
				runner = null;
				translation.state.key = null;
				translation.state.look = null;
			}
		};
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/visualizer-jump/jumpCourse.mjs
/**
	* 落地那一瞬的特效持续多久（秒）、飞散的尘有几粒。
	*
	* 短一点才像「磕了一下」：特效一长就变成落点上的一朵花，反而盖住小人。
	*/
	const IMPACT_SECONDS = .36;
	const IMPACT_DUST = 6;
	const SQUASH_CHARGE = .08;
	const SQUASH_IMPACT = .1;
	const STRETCH_AIR = .05;
	/** 竖直缩放的两个端点：再怎么压也留着棋子的形状，再怎么拉也别成一根棍。 */
	const SQUASH_MIN = .88;
	const SQUASH_MAX = 1.07;
	const clamp$6 = (value, min, max) => Math.max(min, Math.min(max, value));
	/**
	* 挤压 / 拉伸：返回**竖直方向的缩放**，1 是原样、<1 是压矮、>1 是拉长。
	* 横向由画小人的那一层按它补回来（见 jumpStage 的 `SQUASH_WIDTH_GAIN`）。
	*
	* `progress` 是一次跳跃里 0…1 的位置：0 起跳、1 落地。
	*/
	const resolveHopSquash = (progress) => {
		const t = clamp$6(Number.isFinite(progress) ? progress : 0, 0, 1);
		const charge = Math.exp(-Math.pow((t - .1) / .08, 2)) * SQUASH_CHARGE;
		const impact = Math.exp(-Math.pow((t - .9) / .07, 2)) * SQUASH_IMPACT;
		const stretch = Math.sin(Math.PI * clamp$6((t - .16) / .72, 0, 1)) * STRETCH_AIR;
		return clamp$6(1 - charge - impact + stretch, SQUASH_MIN, SQUASH_MAX);
	};
	/**
	* 柱子被踩下去的那一套（都是固定量，幅度再由旋钮 `strength` 缩放）：
	*   - `SINK_CELLS`：踩到底时柱子沉下去多少（格，世界里的竖直一段）；
	*   - `SINK_SECONDS`：从刚沾上到沉到底用多久——短一点才像「磕」下去的；
	*   - `SPRING_PERIOD` / `SPRING_DAMPING`：起跳之后弹回来的周期与阻尼；
	*   - `SPRING_TAIL`：振动到这么久之后就当它停了（幅度早已小于半个像素）。
	*/
	const SINK_CELLS = .45;
	const SINK_SECONDS = .09;
	const SPRING_PERIOD = .3;
	const SPRING_TAIL = 1.4;
	/**
	* 第 `index` 粒尘往哪个方向飞（单位圆上的一点）。
	*
	* 角度由序号算出来，不是每帧 `random`：随机的话拖动进度、暂停、导出会各画出一朵不同的花，
	* 而「同一秒永远是同一帧」是这一层的底线。纵向先压掉一半，剩下的压扁交给调用方
	* （柱顶是斜面，那一档由投影的 `sin` 给）。
	*/
	const rayAt = (index) => {
		const angle = Math.PI * 2 * index / 6 + .42;
		return {
			x: Math.cos(angle),
			y: Math.sin(angle) * .5
		};
	};
	/**
	* 落地那一瞬的冲击：一圈铺开的环 + 几粒飞散的尘。
	*
	* 返回**归一化**的一份（`radius` 与尘的偏移都是「落点半径」的几成），像素由调用方乘上去。
	* 没有特效可画的时候（还没落地、或者已经散完）返回 `null`，调用方直接收起那一层——
	* 于是大部分帧里这一层是空的，不占节点。
	*
	* 同样只由时间算出来：落地时刻是时间表里现成的那一秒，不累加，
	* 拖动进度不会留下半开的环，暂停也不会把它冻在中途。
	*/
	const resolveLandingBurst = (options = {}) => {
		const time = Number.isFinite(options.time) ? options.time : 0;
		const landTime = Number.isFinite(options.landTime) ? options.landTime : null;
		if (landTime === null) return null;
		const seconds = Math.max(.05, Number(options.seconds) || .36);
		const t = (time - landTime) / seconds;
		if (t < 0 || t > 1) return null;
		const spread = 1 - Math.pow(1 - t, 3);
		const fade = Math.pow(1 - t, 1.35);
		const dust = [];
		for (let index = 0; index < 6; index += 1) {
			const ray = rayAt(index);
			const reach = spread * (.62 + .38 * (index % 3 / 2));
			dust.push({
				x: ray.x * reach,
				y: ray.y * reach,
				opacity: fade * .7
			});
		}
		return {
			ring: {
				radius: .62 + .38 * spread,
				opacity: fade
			},
			dust
		};
	};
	/**
	* 柱子此刻被压下去多少（格，**正数 = 往下**），三段：
	*   1. `pressTime` 之前：没人踩，纹丝不动；
	*   2. 踩着（`pressTime` → `releaseTime`）：很快沉到底，然后压着不动；
	*   3. `releaseTime` 之后：人一走就弹回来——冲过头一点，再做几下越来越小的振动，最后归零。
	*
	* `strength` 是旋钮「柱子弹性」：0 = 一步不动（老样子），1 = 默认这一沉一弹，2 = 夸张。
	* 起跳那一刻柱子还在最深处（`cos 0 = 1`），所以三段是**连续**的：人走、柱子弹，
	* 中间不会跳一下。
	*
	* 同样只由时刻算出来、不累加：拖进度、暂停、导出看到的都是同一帧。
	*/
	const resolvePillarSpring = (options = {}) => {
		const strength = Math.max(0, Number(options.strength) || 0);
		if (strength <= 0) return 0;
		const time = Number.isFinite(options.time) ? options.time : 0;
		const press = Number.isFinite(options.pressTime) ? options.pressTime : null;
		if (press === null || time < press) return 0;
		const depth = SINK_CELLS * strength;
		const release = Number.isFinite(options.releaseTime) ? options.releaseTime : null;
		if (release !== null && release <= press) return 0;
		if (release === null || time < release) {
			const t = clamp$6((time - press) / SINK_SECONDS, 0, 1);
			return depth * (1 - Math.pow(1 - t, 3));
		}
		const tau = time - release;
		if (tau > 1.4) return 0;
		const decay = Math.exp(-7 * tau);
		if (decay < .004) return 0;
		return depth * decay * Math.cos(2 * Math.PI * tau / SPRING_PERIOD);
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/visualizer-jump/jumpSplit.mjs
/** 空白与纯标点不构成一次起跳：它们跟着前一块走。 */
	const PUNCTUATION_ONLY = /^[\s\p{P}\p{S}]+$/u;
	/** 拉丁字母/数字按「半个字」折算：切块只数格子，不数字符。 */
	const WIDE_CHAR$1 = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7af\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/u;
	/** 一个字的视觉宽度：CJK（含假名、谚文、全角）1 格，其余 0.55 格。 */
	const charWidth = (char) => WIDE_CHAR$1.test(char) ? 1 : .55;
	const widthOf = (text) => Array.from(text).reduce((sum, char) => sum + charWidth(char), 0);
	/** 英文词里可以折断的接缝：连字符、弯引号、撇号（`rock-and-roll`、`holdin'`）。 */
	const LATIN_JOINT$1 = /[-‐‑–—'’]/u;
	/** 拉丁字母 / 数字：这两头之间不该出现断点，一个词要整个留在同一根柱子上。 */
	const LATIN_WORD = /^[A-Za-z0-9]$/u;
	/**
	* 把一段文字拆成「接缝」与「词」：接缝是连字符、弯引号、撇号（`rock-and-roll`、`holdin'`），
	* 接缝归前一段。返回的几截拼起来仍等于原文字。
	*/
	const cutLatinJoints = (text) => {
		const pieces = [];
		let current = "";
		Array.from(text).forEach((char) => {
			current += char;
			if (LATIN_JOINT$1.test(char)) {
				pieces.push(current);
				current = "";
			}
		});
		if (current) pieces.push(current);
		return pieces;
	};
	/**
	* 按视觉宽度把字符序列切成不超过 `maxChars` 的若干段。
	*
	* 中文没有词内空格，按字数竖着切就够了；英文只在接缝处断，断不动就整段留着——
	* 退回去把「hello」切成「hel / lo」比留一根长柱子难读得多。
	*/
	const cutByWidth = (text, maxChars) => {
		const limit = Math.max(1, maxChars);
		const pieces = [];
		let current = "";
		let run = 0;
		const flush = () => {
			if (current) pieces.push(current);
			current = "";
			run = 0;
		};
		Array.from(text).forEach((char) => {
			if (LATIN_JOINT$1.test(char) && current.length > 0) {
				current += char;
				flush();
				return;
			}
			const width = /\s/u.test(char) ? 0 : charWidth(char);
			const nextRun = LATIN_WORD.test(char) ? run + 1 : 0;
			if (Boolean(current) && widthOf(current) + width - nextRun * charWidth(char) > limit) flush();
			current += char;
			run = nextRun;
		});
		flush();
		return pieces;
	};
	/**
	* 一整段文字 → 几块。中文按字切（一两个字的碎步）；英文按词切。
	* 词比上限宽时先找接缝折（`rock-and-roll`），折不动就整词一块。
	*/
	const splitText = (text, maxChars) => {
		const words = text.split(/(?<=\s)/u).filter(Boolean);
		return (words.length === 1 ? cutLatinJoints(text) : words.flatMap((word) => cutLatinJoints(word))).flatMap((joint) => cutByWidth(joint, maxChars));
	};
	/**
	* 分词结果 → 块。`segments` 来自 `folium.lyrics.segmentWords(line)`。
	*
	* `maxChunkChars` 是每块的字宽上限（1 = 每个字一次起跳，2 = 一两个字的碎步），
	* `preferPair` 打开时长词按上限切，关掉时整词一块（老行为，长句会变得很笨重）。
	*
	* 「超上限才切」只对切得动的词有效：`because` 一类的拉丁词整体越过上限，
	* 否则英文歌词会被切得一个单词散在几根柱子上。
	*/
	const splitJumpChunks = (segments, options = {}) => {
		const maxChars = Math.max(1, Math.round(Number(options.maxChunkChars) || 2));
		const preferSplit = options.preferPair !== false;
		const chunks = [];
		const push = (text) => {
			if (!text) return;
			if (!chunks.length) {
				chunks.push({ text });
				return;
			}
			if (PUNCTUATION_ONLY.test(text)) {
				chunks[chunks.length - 1].text += text;
				return;
			}
			chunks.push({ text });
		};
		const merged = [];
		(segments ?? []).forEach((part) => {
			const text = part?.segment ?? "";
			if (!text) return;
			const trimmed = text.replace(/^\s+|\s+$/gu, "");
			if (PUNCTUATION_ONLY.test(text) || trimmed.length === 0) {
				if (merged.length > 0) merged[merged.length - 1] += text;
				else merged.push(text);
				return;
			}
			const last = merged.length - 1;
			const lastTrimmed = last >= 0 ? merged[last].replace(/^\s+|\s+$/gu, "") : "";
			const lastIsGlyph = lastTrimmed.length > 0 && Array.from(lastTrimmed).every((char) => WIDE_CHAR$1.test(char));
			const glyphRun = Array.from(trimmed).every((char) => WIDE_CHAR$1.test(char));
			if (lastIsGlyph && glyphRun && widthOf(merged[last]) + widthOf(trimmed) <= maxChars) {
				merged[last] += text;
				return;
			}
			merged.push(text);
		});
		merged.forEach((text) => {
			const trimmed = text.replace(/^\s+|\s+$/gu, "");
			if (PUNCTUATION_ONLY.test(text) || trimmed.length === 0) {
				push(text);
				return;
			}
			const pieces = preferSplit && widthOf(trimmed) > maxChars ? splitText(trimmed, maxChars) : [trimmed];
			const leading = text.slice(0, text.indexOf(trimmed));
			const trailing = text.slice(text.indexOf(trimmed) + trimmed.length);
			pieces.forEach((piece, index) => {
				let slice = piece;
				if (index === 0) slice = leading + slice;
				if (index === pieces.length - 1) slice = slice + trailing;
				push(slice);
			});
		});
		return chunks.map((chunk) => ({
			...chunk,
			display: chunk.text.replace(/^\s+|\s+$/gu, ""),
			chars: Array.from(chunk.text)
		}));
	};
	/**
	* 块里每个字的时刻。
	*
	* 优先用宿主给的 `line.words`（逐字 / 逐词时间），词内按字均分；
	* 只有一行一个跨整行的词时，那其实是「没有逐字时间」，按整行均分。
	*/
	const MIN_HOP = .02;
	const buildCharTimings = (line) => {
		if (!line) return [];
		const words = Array.isArray(line.words) ? line.words : [];
		const start = Number.isFinite(line.startTime) ? line.startTime : 0;
		const text = line.fullText ?? "";
		const end = Number.isFinite(line.endTime) && line.endTime > start ? line.endTime : start + Math.max(.5, Array.from(text).length * .12);
		if (words.length > 0) {
			const timings = [];
			let horizontal = 0;
			words.forEach((word) => {
				const wordStart = Number.isFinite(word?.startTime) ? word.startTime : start;
				const wordEnd = Number.isFinite(word?.endTime) && word.endTime > wordStart ? word.endTime : end;
				const chars = Array.from(word?.text ?? "");
				if (chars.length === 0) return;
				const wordMoves = Math.abs(wordEnd - wordStart - (end - start)) > 1e-6 || wordStart !== start;
				const step = Math.max(MIN_HOP, (wordEnd - wordStart) / chars.length);
				chars.forEach((char, charIndex) => {
					timings.push({
						char,
						start: wordStart + step * charIndex,
						end: wordStart + step * (charIndex + 1)
					});
				});
				if (wordMoves) horizontal += 1;
			});
			if (timings.length > 0 && !(words.length === 1 && timings.length > 1)) return timings;
		}
		const chars = Array.from(text);
		const step = Math.max(MIN_HOP, (end - start) / Math.max(1, chars.length));
		return chars.map((char, charIndex) => ({
			char,
			start: start + step * charIndex,
			end: start + step * (charIndex + 1)
		}));
	};
	/** 把逐字时刻贴到块上：块的时间 = 首字起 → 末字止。 */
	const attachChunkTimings = (chunks, timings) => {
		let cursor = 0;
		return (chunks ?? []).map((chunk, index) => {
			const slice = (timings ?? []).slice(cursor, cursor + chunk.chars.length);
			cursor += chunk.chars.length;
			const first = slice[0];
			const last = slice[slice.length - 1];
			return {
				...chunk,
				index,
				chars: slice.length > 0 ? slice : chunk.chars,
				startTime: first ? first.start : 0,
				endTime: last ? last.end : first ? first.start + MIN_HOP : 0
			};
		});
	};
	/**
	* 一行最后落成几块：块数只由「切多细」决定，不再按每行跳数硬合并——
	* 合并会让「这一路」又粘回去，正是之前那版看起来太粗的原因。
	* 上限只是保护：一行 30 个字的块数太多时，按比例放大每块的字宽上限重切一次由调用方做
	* （见 resolveChunkCap）；这里给出上限值本身。
	*/
	const resolveChunkCap = (options = {}) => {
		const count = Math.max(0, Math.round(Number(options.charCount) || 0));
		const cap = Math.max(2, Math.round(Number(options.maxChunks) || 12));
		return count === 0 ? cap : Math.min(cap, Math.max(2, count));
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/visualizer-jump/jumpMeasure.mjs
/**
	* 参考字号（像素）：量这么大的字再换成 em，于是量出来的比例不受像素取整影响。
	*
	* 小字号上有些 CJK 字体走的是点阵（Windows 上 22px 以下还有），进宽并不随字号线性变化
	* （fume 那边量到 24px 以下有偏差），所以这里取一个远离点阵的大字号。
	*/
	const MEASURE_PX = 128;
	/**
	* 字盒的高在 em 里恒等于 1：`resolveTypeBox` 里 `fontSize` 取的就是字盒高。
	*
	* 它就是字宽那个分母。用它当分母，`aspect` 才正好是「以字号为单位的字宽」，
	* 字盒于是与文字同宽（老分母取的是墨迹高度，拉丁 0.58 —— 字盒高是字号，不是墨迹高，
	* 那一除就是上面那条「英文空隙更大」）。`jumpShape.resolvePillarTypePx` 那把尺子
	* 一直用的是 1，柱子这里对齐它。
	*/
	const TYPE_BOX_EM = 1;
	/** 量不到真字体时的估算：CJK 一个字一 em，拉丁约 0.58，空白更窄。 */
	const WIDE_CHAR = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7af\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/u;
	const estimateEm = (char) => /\s/u.test(char) ? .35 : WIDE_CHAR.test(char) ? 1 : .58;
	/** 老估算：Σ 每个字的字身系数。回落到它时画面与没有这一层时一致。 */
	const estimateTextSpan = (text) => Math.max(0, Array.from(text ?? "").reduce((sum, char) => sum + estimateEm(char), 0));
	/** 老估算：这块字里最高的那个字占多高（em）。回落到它时与老行为一致。 */
	const estimateGlyphEm = (text) => {
		const chars = Array.from(text ?? "").filter((char) => !/\s/u.test(char));
		if (chars.length === 0) return 1;
		return Math.max(...chars.map((char) => Math.min(1, Math.max(.4, estimateEm(char)))));
	};
	let measureContext = null;
	/** 从 `500 32px sans-serif` 这样的 font 里抠出字号；抠不到按 1px 一个字算。 */
	const estimateGlyphPx = (font) => {
		const match = /(\d+(?:\.\d+)?)px/.exec(String(font ?? ""));
		return match ? Number(match[1]) : 1;
	};
	/**
	* 量字宽用的那块画布（1×1 离屏画布，开销可以忽略）。
	*
	* 拿不到画布时（无头环境、极简 DOM 桩）给一个桩，字宽与分行仍算得出来，只是不精确
	* ——桩上带 `stub`，需要真字体的地方（`measureTextEm`）据此回落到按字身估。
	*/
	const getMeasureContext = () => {
		if (measureContext) return measureContext;
		if (typeof OffscreenCanvas !== "undefined") {
			measureContext = new OffscreenCanvas(1, 1).getContext("2d");
			return measureContext;
		}
		if (typeof document !== "undefined" && typeof document.createElement === "function") measureContext = document.createElement("canvas")?.getContext?.("2d") ?? null;
		if (!measureContext) measureContext = {
			stub: true,
			font: "",
			measureText: (text) => ({ width: Array.from(String(text ?? "")).length * estimateGlyphPx(measureContext.font) })
		};
		return measureContext;
	};
	/** 真的能量字时才返回画布：桩不算。 */
	const getCanvasContext = () => {
		const context = getMeasureContext();
		return context && !context.stub ? context : null;
	};
	/** 丢掉那块画布（测试与卸载时用）。 */
	const clearMeasureContext = () => {
		measureContext = null;
	};
	/**
	* 一块字排出来有多宽（以字号为单位，em）：`MEASURE_PX` 上量一次再换算。
	*
	* 整块字一起量（不是逐字累加），字距与合字于是都在里面。量不到时返回 `null`，
	* 由调用方回落到 `estimateTextSpan`。
	*/
	const EM_CACHE_LIMIT = 2048;
	const emCache = /* @__PURE__ */ new Map();
	const measureTextEm = (text, fontFamily, fontWeight) => {
		const source = typeof text === "string" ? text : "";
		const family = typeof fontFamily === "string" && fontFamily ? fontFamily : "sans-serif";
		const weight = Number.isFinite(fontWeight) ? fontWeight : 500;
		const key = `${weight}|${family}|${source}`;
		const cached = emCache.get(key);
		if (cached !== void 0) return cached;
		let value = null;
		const context = getCanvasContext();
		if (context) {
			context.font = `${weight} ${MEASURE_PX}px ${family}`;
			const width = Number(context.measureText(source).width);
			if (Number.isFinite(width) && width > 0) value = width / MEASURE_PX;
		}
		if (emCache.size >= EM_CACHE_LIMIT) {
			const oldest = emCache.keys().next();
			if (!oldest.done) emCache.delete(oldest.value);
		}
		emCache.set(key, value);
		return value;
	};
	/**
	* 柱顶那块字交给字盒的两个数：`span` 是字宽（em），`glyph` 是量它的那把尺子（1 em）。
	*
	* `aspect = span / glyph` 于是正好是「以字号为单位的字宽」——字盒与文字同宽，中文英文
	* 混排都一样，字边缘到柱子边缘的空当只由这块字真实有多宽决定，不再看语种。
	* 量不到真字体时回落到老估算，画面与没有这一层时一致。
	*/
	const resolveUnitMetrics = (text, fontFamily, fontWeight) => {
		const source = typeof text === "string" ? text : "";
		const widthEm = measureTextEm(source, fontFamily, fontWeight);
		if (widthEm === null) return {
			span: estimateTextSpan(source),
			glyph: estimateGlyphEm(source)
		};
		return {
			span: Math.max(0, widthEm),
			glyph: 1
		};
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/visualizer-jump/jumpTimeline.mjs
/**
	* 「非唱」那一截的最小宽度（秒）：一段音乐总得走过去，再紧凑的连唱也别让镜头一闪。
	*/
	const MIN_IDLE_SECONDS = .16;
	/**
	* 跨行那一跳的起步点：末根柱子弹回来的时刻，也是小人离开末块的那一刻。
	*
	* 它就是**这一行唱完那一刻**（`end`，收尾窗的起头）。
	*
	* 别改成「下一行开口」：那一跳从这一刻起跳（见 `resolveShiftLanding`），起步点晚一秒，
	* 收尾窗里他就会被判成「还没走」、
	* 一直钉在末块上——画面在动、人却不动，等下一个字才「瞬移」到下一行去，
	* 跨行那一跳整个消失（看着就是行末直接闪到新行的第二个字）。
	*
	* 没有下一行、或者时间排得奇怪时也回它：那时窗口是零宽，原地起步、原地落地。
	*/
	const resolveLastRelease = (options = {}) => {
		const end = Number.isFinite(options.end) ? options.end : null;
		return end === null ? null : end;
	};
	/** 空档的时间窗：`begin`（起跳）到 `end`（落地）；排不出正宽度的空档返回 `null`。 */
	const resolveGap = (options = {}) => {
		const begin = Number.isFinite(options.begin) ? options.begin : null;
		const end = Number.isFinite(options.end) ? options.end : null;
		if (begin === null || end === null || !(end > begin)) return null;
		return {
			begin,
			end,
			span: end - begin
		};
	};
	const clamp01$1 = (value) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
	/**
	* 空档走到第 `phase`（0…1）时，位置该按「起点 / 拐点 / 终点」三点怎么加权，权重和为 1。
	*
	* 两条腿（起点 → 拐点、拐点 → 终点）在屏幕上可能差着九十度，直接插值会把拐角切掉、
	* 看着像整屏被横甩；分段之后两头必然是纯一点（`phase = 0` 只剩起点、`1` 只剩终点）。
	*
	* `share` 是**拐点占整段路程的几成**（缺省一半）：按它分时间，两条腿的速度是同一个数
	* ——这样才是「绕过拐角」而不是「先在拐角前蹭一段、过去之后再窜出去」。
	* 以前固定一半对一半，而第一腿只有半个块那么长、第二腿要跨到下一行的行首，
	* 同样的时间跑差着好几倍的路，句末于是「镜头先在拐角前蹭一会儿、忽然往下一行蹿出去」。
	*
	* 每条腿内部**匀速**：整段之外镜头的每一段本来就是匀速的，再给每条腿各加一次缓动，
	* 只会让它在拐点那里把速度收到 0（旧版两段各走一次 smoothstep 就是这么糊的）——
	* 绕过拐角需要的是转向，不是刹车。
	*/
	const resolvePathWeights = (phase, share = .5) => {
		const t = clamp01$1(phase);
		const corner = Math.max(0, Math.min(1, Number.isFinite(share) ? share : .5));
		if (t <= corner) {
			const local = corner > 0 ? t / corner : 0;
			return {
				first: 1 - local,
				mid: local,
				second: 0
			};
		}
		const local = corner < 1 ? (t - corner) / (1 - corner) : 1;
		return {
			first: 0,
			mid: 1 - local,
			second: local
		};
	};
	/**
	* 空档里的相位：`{ phase, airborne }` —— 走到几成，以及「此刻还该画成在空中吗」。
	*
	* `airborne` 只覆盖两头之内那一截：越过起点和越过终点都已经落地，那是正常的站立姿势。
	* 落地与起跳那两圈环、以及被压住的柱子都靠它避开：人一旦上路，柱子就得弹回来。
	*/
	const phaseAtGap = (gap, time) => {
		const rest = {
			phase: 0,
			airborne: false
		};
		if (!gap) return rest;
		if (time <= gap.begin) return rest;
		if (time >= gap.end) return {
			phase: 1,
			airborne: false
		};
		return {
			phase: (time - gap.begin) / gap.span,
			airborne: true
		};
	};
	/**
	* 跨行那一跳的滞空（秒）：**也是几秒，不是「占空档几成」**。
	*
	* 空档铺满整段间奏在连唱时是对的，但间奏可以是好几秒、甚至几十秒：那一跳若照空档的宽度
	* 走，空档越长人就飘得越慢——同一行里那几跳却始终是同一个速度（见 `flySeconds`），
	* 于是「换行那一下忽然变成慢动作」。所以这一跳同样按秒给，只是路更长，放大一档。
	*/
	const resolveShiftFly = (options = {}) => {
		const fly = Number.isFinite(options.flySeconds) ? options.flySeconds : .45;
		return Math.max(MIN_SHIFT_FLY_SECONDS, Math.min(MAX_SHIFT_FLY_SECONDS, fly * SHIFT_FLY_SCALE));
	};
	/**
	* 他落在**下一行首块**上的那一刻（那一根柱子被踩下去的那一刻，见 `entryLand`）。
	*
	* 行末立了空柱子时就是下一行开口那一刻：他从柱子上起跳、开口那一刻落地，
	* 于是那一沉与这一行第一个音同时发生。没有那根柱子时是唱完 + 一个滞空，
	* **但不晚于下一行开口**（空档比滞空还窄时，落地就落在开口那一刻）。
	*
	* 排不出这一跳（没有下一行、或者时刻排得奇怪）返回 `null`：那时他留在末块上。
	*/
	const resolveShiftLanding = (options = {}) => {
		const release = Number.isFinite(options.release) ? options.release : null;
		const nextStart = Number.isFinite(options.nextStart) ? options.nextStart : null;
		if (release === null || nextStart === null || !(nextStart > release)) return null;
		const target = Math.max(release, nextStart);
		if (resolveRestPillar({
			...options,
			release,
			nextStart
		})) return target;
		return Math.min(release + resolveShiftFly(options), target);
	};
	/** 这一行的译文要淡多久才落定（秒）：换句时的一下，不逐字跟唱。 */
	const TRANSLATION_FADE_SECONDS = .22;
	/**
	* 这一行译文的**上台时刻**（秒）：它自己开口那一刻。
	*
	* 「上一句还在唱、屏幕正中已经是下一句的译文」不会因为这个时刻发生：
	* `pickTranslationLine` 挑行时要求 `time >= 那一行的 startTime`，宿主提前把行号挪到下一句
	* 只会让它退回按时刻找，取到的仍是正在唱的那一句。
	*
	* 曾经行末立了歇脚柱（间奏够宽）就把这一刻推到柱子落地（`rest.landTime`）——那是
	* **这一行唱完**的时刻，于是从开口到唱完，`resolveTranslationReveal` 一直是 0、
	* `translationLayoutOf` 一路返回 `null`，整层 `visibility:hidden`：有译文，画面里却没有
	* （Issue #66 的第二条）。歇脚柱管的是镜头与小人站哪儿，不该决定这块字什么时候能看。
	*
	* 只由时刻算出来、不累加：拖进度、暂停、导出看到的都是同一段淡入。
	*/
	const resolveTranslationStart = (options = {}) => {
		const start = Number.isFinite(options.start) ? options.start : null;
		const nextStart = Number.isFinite(options.nextStart) ? options.nextStart : null;
		return start ?? nextStart ?? 0;
	};
	/**
	* 译文此刻的不透明度（0…1）：上台那一刻淡进来，0 = 还没轮到它。
	*
	* 台词本身是**静态**的（不做逐字跟唱），只有换句时这一下淡入，
	* 于是它与柱顶那半透的下一行分得开：字是实的，而那一行还不是「现在」。
	*/
	const resolveTranslationReveal = (options = {}) => {
		const time = Number.isFinite(options.time) ? options.time : null;
		const start = Number.isFinite(options.start) ? options.start : null;
		if (time === null || start === null) return 1;
		const fade = Math.max(.01, Number.isFinite(options.fadeSeconds) ? options.fadeSeconds : TRANSLATION_FADE_SECONDS);
		if (time <= start) return 0;
		const t = Math.min(1, (time - start) / fade);
		return 1 - Math.pow(1 - t, 2.2);
	};
	/**
	* 「歇脚柱」那颗旋钮的缺省值（秒）：两行之间隔了这么久才在行末立那根空柱子。
	*
	* 与 `jumpSettings` 的 `restGap` 默认值是同一个数——两边各写一遍就会漂移成
	* 「面板显示一个数、画面用的是另一个数」。
	*/
	const DEFAULT_REST_GAP_SECONDS = 1.75;
	/** 镜头到站那根空柱子最多再走这么久：它要停在柱子上把间奏等完，不是慢慢挪过去。 */
	const CAMERA_REST_SETTLE = .35;
	/**
	* 行末那根空柱子（**无字的圆柱**，只用来在间奏里歇脚）：`{ landTime, liftTime }`，
	* 空档不够宽返回 `null`。
	*
	* `restGap`（秒，面板上的「歇脚柱」）是**空档**的门槛：两行之间隔了这么久才立这根柱子，
	* 于是
	*   1. 唱完最后一个字，他从这一行的末块跳到它上面；
	*   2. 整段间奏他站在它上面——这一段是静的，只有起跳与落地那两圈环；
	*   3. 下一行开口前 `shiftFly` 秒起跳，落在下一行首块上仍是开口那一刻。
	*
	* 有了它就没有「提前站到下一行首块上等」这回事了：他歇在**自己这一行**的行末，
	* 下一行一开口才动身。空档窄一点就照旧（见 `shiftHold`）。
	*
	* 门槛不会低于「跳上去 + 跳走」那两跳（`shiftFly × 2`）：再窄就没有站的时间，
	* 那一跳直接跨到下一行首块上。`restGap` 为 0 就是「只要两跳塞得下就立」。
	*
	* 调用方把这一刻排进这一行的 `landTimes` 末尾（它就是最后一块），并把返回值交给
	* `buildLineTimeline` 的 `rest`。
	*/
	const resolveRestPillar = (options = {}) => {
		const release = Number.isFinite(options.release) ? options.release : null;
		const nextStart = Number.isFinite(options.nextStart) ? options.nextStart : null;
		if (release === null || nextStart === null) return null;
		const target = Math.max(release, nextStart);
		if (!(target > release)) return null;
		const fly = resolveShiftFly(options);
		const gap = Number.isFinite(options.restGap) ? Math.max(0, options.restGap) : DEFAULT_REST_GAP_SECONDS;
		if (!(target - release > Math.max(gap, fly * 2))) return null;
		return {
			landTime: release + fly,
			liftTime: target - fly
		};
	};
	/**
	* 跨行那一跳：这一行的空档里他走到几成。没给时间窗（或时间落在窗口外）返回 `null`。
	*
	* 窗口是「起跳 → 落地」（见 `resolveShiftLanding`）：行末有空柱子时是「从柱子上面起跳 →
	* 开口那一刻落地」，没有时是「唱完那一刻起跳 → 飞一个滞空落地」。
	* 它与小人的起跳 / 落地严格同一个时刻，于是「镜头在路上」和「小人在空中」永远对得上。
	* 剩下的空档他站着等：或站在行末那根柱子上（`restPillar`），或站在下一行首块上（`shiftHold`）。
	*/
	const resolveShiftAirborne = (options = {}) => {
		const gap = resolveGap(options);
		const time = Number.isFinite(options.time) ? options.time : null;
		if (!gap || time === null) return null;
		const { phase, airborne } = phaseAtGap(gap, time);
		return {
			phase,
			airborne
		};
	};
	/**
	* 末段（末块 → 下一行首块）走到了几成，以及此刻还在不在路上。
	*
	* 它不是「唱完之后才开始」：起点是末块落点、终点是下一行开口，所以这一段**横跨**唱完那一刻
	* ——镜头运动把收尾那一刻包在里面。窗口之外返回 `null`（那时该由行内那几段接手）。
	*/
	const resolveTailAirborne = (options = {}) => {
		const gap = resolveGap(options);
		const time = Number.isFinite(options.time) ? options.time : null;
		if (!gap || time === null) return null;
		return phaseAtGap(gap, time);
	};
	/**
	* 这一行的**收尾窗**：`{ afterStart, afterEnd }` —— 最后一个字唱完到下一行开口之间。
	*
	* 唱满一行之后、下一行开口之前那一截里，原来什么都不动：小人还站在末块上（他早落地了），
	* 画面于是停住，等下一个字才「啪」地跳一下。这一截就是用来把它填平的，但它得先知道
	* 「唱完」是哪一刻：
	*
	*   - 有逐字 / 逐词时间时，末块唱完 = 最后一个词自己的 `endTime`（不是这一行的 `endTime`，
	*     那个常常是整行还剩多久）；
	*   - 没有逐字时间时，最后一块**唱完 = 唱到它**：字时刻是按这一行均分估出来的，
	*     估出来的收尾比真实唱完晚一截，照它算的话镜头会等在那里、画面还是不动。
	*
	* 收尾窗止于下一行开口，并且不窄于 `MIN_IDLE_SECONDS`（跨行那一跳**最晚**落在这一刻，
	* 见 `resolveShiftLanding`）：
	* 连唱时它很短，间奏里它很长，两种都要有东西在动（见 resolveLineMotion 与 cameraTimes）。
	*
	* `motionEnd` 是这一段音乐的收尾（调用方按歌词原文给，见 client 的 buildWriteWindows）：
	* 歌词原文唱完到下一行开口之间通常还挂着伴奏，那一段同样要算进「非唱」里。
	*/
	const resolveMotionWindow = (options = {}) => {
		const start = Number.isFinite(options.start) ? options.start : 0;
		const end = Number.isFinite(options.end) ? options.end : start;
		const nextStart = Number.isFinite(options.nextStart) ? options.nextStart : null;
		const voiced = Number.isFinite(options.voicedEnd) ? options.voicedEnd : end;
		const target = nextStart !== null ? nextStart : end;
		if (!(target > start)) return null;
		const span = target - start;
		const fallback = start + Math.max(0, Math.min(span, Math.min(Number.isFinite(options.motionEnd) ? Math.max(0, options.motionEnd - start) : span, span * (options.holdShare ?? .85))));
		const voicedEnd = !Number.isFinite(voiced) || Number.isFinite(options.motionEnd) && voiced > options.motionEnd + 1e-6 ? fallback : Math.min(Math.max(voiced, start), target);
		const afterStart = Math.min(voicedEnd, target - MIN_IDLE_SECONDS);
		return {
			afterStart: Math.max(start, afterStart),
			afterEnd: target
		};
	};
	/**
	* 一行的时间表：每根柱子的落点时刻 + 每次跳跃的窗口。
	* 间隔再大也得让所有柱子在这行唱完之前落完，否则后半句只剩一根柱子。
	*
	* `endTime` 是**这一行还能写多久**的上限，不是歌词自己的收尾：这里的最后一跳要落在
	* 下一行开口之前（跨行那一跳的落点就是那一刻），所以行内的跳必须在那之前落地，
	* 否则画面上会出现「镜头已经在走、小人还在上一行跳」。
	* 这个上限由调用方按相邻两行算好传进来（见 client 的 buildWriteWindows）。
	*/
	/** 一跳在空中待多久的下限与上限（占这一跳窗口的比例）：再快也留一点站着，再慢也别飞一整段。 */
	const MIN_FLY_SHARE = .15;
	const MAX_FLY_SHARE = .95;
	/**
	* 跨行那一跳的滞空（秒）：行内那几跳的滞空放大这么多倍。
	*
	* 它要绕过拐角、路也比行内一跳长（末块 → 拐点 → 下一行行首），同样的秒数看着会更急。
	*/
	const SHIFT_FLY_SCALE = 1.5;
	const MIN_SHIFT_FLY_SECONDS = .14;
	const MAX_SHIFT_FLY_SECONDS = 1.5;
	const buildLineTimeline = (options = {}) => {
		const { startTime, endTime } = options;
		const flySeconds = Math.max(.05, Math.min(3, Number.isFinite(options.flySeconds) ? options.flySeconds : .45));
		const shiftFly = resolveShiftFly({ flySeconds: options.flySeconds });
		const count = options.count;
		const start = Number.isFinite(startTime) ? startTime : 0;
		const end = Number.isFinite(endTime) && endTime > start ? endTime : start + 2;
		const total = Math.max(0, Math.round(Number(count) || 0));
		const steps = (end - start) / Math.max(1, total);
		const minGap = Math.max(.06, Math.min(.3, steps * .35));
		const restIndex = (Number.isFinite(options.rest?.landTime) ? options.rest : null) && total > 1 ? total - 1 : -1;
		const restLift = restIndex >= 0 ? Number.isFinite(options.rest?.liftTime) ? options.rest.liftTime : null : null;
		const landings = [];
		let previous = start;
		for (let index = 0; index < total; index += 1) {
			const due = Number.isFinite(options.landTimes?.[index]) ? options.landTimes[index] : start + steps * index;
			const landing = index === 0 ? Math.min(start, due) : index === restIndex ? due : Math.max(due, Math.min(previous + minGap, end));
			landings.push(Math.max(previous, landing));
			previous = landings[index];
		}
		const flyShares = [];
		for (let index = 0; index < Math.max(0, total - 1); index += 1) {
			const window = Math.max(.05, landings[index + 1] - landings[index]);
			flyShares.push(Math.max(MIN_FLY_SHARE, Math.min(MAX_FLY_SHARE, flySeconds / window)));
		}
		const lastRelease = Number.isFinite(options.lastRelease) ? options.lastRelease : end;
		const handover = Number.isFinite(options.handover) ? Math.max(0, Math.min(.9, options.handover)) : 0;
		const lastLanding = landings[total - 1];
		const tailEnd = Number.isFinite(options.nextStart) ? Math.max(lastRelease, options.nextStart) : lastRelease;
		const tailRelease = Number.isFinite(tailEnd) && tailEnd > lastLanding + 1e-6;
		const handoverTime = tailRelease ? lastLanding + (tailEnd - lastLanding) * handover : null;
		const shiftLanding = restIndex >= 0 ? tailEnd : tailRelease ? Math.min(lastRelease + shiftFly, tailEnd) : lastLanding;
		const hops = [];
		for (let index = 0; index < Math.max(0, total - 1); index += 1) {
			const hopStart = landings[index];
			const hopEnd = landings[index + 1];
			const fly = (hopEnd - hopStart) * (flyShares[index] ?? .95);
			const toRest = index + 1 === restIndex;
			hops.push({
				index,
				from: index,
				to: index + 1,
				start: hopStart,
				liftTime: toRest ? lastRelease : hopEnd - fly,
				landTime: hopEnd,
				end: hopEnd
			});
		}
		const leaveTimes = landings.map((landing, index) => index === restIndex && restLift !== null ? restLift : index < hops.length ? hops[index].liftTime : lastRelease);
		const cameraTimes = landings.map((landing, index) => index === 0 ? landing : index === restIndex ? landing + Math.min(Math.max(0, leaveTimes[index] - landing) / 2, CAMERA_REST_SETTLE) : landing + Math.max(0, leaveTimes[index] - landing) / 2);
		const cameraStop = cameraTimes.length > 0 ? cameraTimes[cameraTimes.length - 1] : start;
		if (tailRelease && restIndex < 0) cameraTimes.push(tailEnd);
		for (let index = 1; index < cameraTimes.length; index += 1) if (cameraTimes[index] <= cameraTimes[index - 1]) cameraTimes[index] = cameraTimes[index - 1] + .001;
		const tailBegin = restIndex >= 0 && restLift !== null ? Math.max(cameraStop + .001, restLift - shiftFly) : cameraStop;
		const cameraTail = tailRelease && Number.isFinite(options.nextStart) && shiftLanding > tailBegin ? {
			begin: tailBegin,
			end: shiftLanding
		} : null;
		const entryLand = Number.isFinite(options.entryLand) ? options.entryLand : null;
		const pillars = landings.map((landing, index) => ({
			index,
			riseTime: index === 0 ? start : landing - minGap,
			pressTime: index === 0 ? entryLand !== null ? Math.min(entryLand, start) : start : hops[index - 1]?.landTime ?? start,
			releaseTime: leaveTimes[index]
		}));
		return {
			start,
			end,
			gap: total > 1 && landings[total - 1] > landings[0] ? (landings[total - 1] - landings[0]) / (total - 1) : steps,
			pillars,
			hops,
			landings,
			cameraTimes,
			handoverTime,
			handoverFrom: landings[total - 1],
			handoverTo: tailRelease ? tailEnd : lastLanding,
			lastRiseTime: pillars.length > 0 ? pillars[pillars.length - 1].riseTime : end,
			lastRelease: Number.isFinite(lastRelease) ? lastRelease : end,
			tailSpan: {
				begin: lastLanding,
				end: tailRelease ? tailEnd : lastLanding
			},
			cameraTail,
			restPillar: restIndex >= 0 && restLift !== null ? {
				index: restIndex,
				landTime: landings[restIndex],
				liftTime: restLift
			} : null,
			gapShift: tailRelease ? restIndex >= 0 && restLift !== null ? {
				begin: restLift,
				end: tailEnd
			} : {
				begin: lastRelease,
				end: shiftLanding
			} : null,
			shiftLand: tailRelease ? shiftLanding : null,
			shiftHold: tailRelease && restIndex < 0 ? {
				begin: shiftLanding,
				end: tailEnd
			} : null
		};
	};
	/**
	* 新一行登场的过渡：整行从下往上依次落位。
	*
	* `order` 是这根柱子在本行的序号——行内第 0 根在最下、最后一根在最上，
	* 所以按序号错开就是「从下往上逐渐显示」：先底下的柱子，再一路往上。
	*
	* 返回 0…1：0 还没登场（调用方把它摆到落位点的下方、画成全透明），1 已经站定。
	* 同样只由时间算出来、不累加，拖动进度、暂停、导出看到的都是同一帧。
	* `start` 为空表示「这一行一直在画面上」（开头那两行），直接返回 1。
	*
	* `budget` 是这一行必须在多久之内全部落位（到它接手为止）：整行排完要
	* `riseSeconds + stagger × (count − 1)`，超出就按比例压一压——短句唱得快，
	* 不能让小人跳上一根还在往上升的柱子。`riseSeconds` 压到 0.12 就不再压了。
	*/
	const resolveRowReveal = (options = {}) => {
		const time = Number.isFinite(options.time) ? options.time : 0;
		const start = Number.isFinite(options.start) ? options.start : null;
		if (start === null) return 1;
		const order = Math.max(0, Math.round(Number(options.order) || 0));
		const count = Math.max(1, Math.round(Number(options.count) || 1));
		let rise = Math.max(.05, Number.isFinite(options.riseSeconds) ? options.riseSeconds : .4);
		let stagger = Math.max(0, Number.isFinite(options.stagger) ? options.stagger : .07);
		const budget = Math.max(0, Number.isFinite(options.budget) ? options.budget : 0);
		const total = rise + stagger * (count - 1);
		if (budget > 0 && total > budget) {
			const scale = budget / total;
			stagger *= scale;
			rise = Math.max(.12, rise * scale);
		}
		const begin = start + order * stagger;
		if (time <= begin) return 0;
		const t = (time - begin) / rise;
		if (t >= 1) return 1;
		return 1 - Math.pow(1 - t, 3);
	};
	/**
	* 某一时刻小人在哪：站在第几根柱子上，或者正从第 from 根跳到第 to 根（progress 0..1）。
	* 行还没开始 = 停在第 0 根；最后一跳落地之后 = 停在最后一根上。
	*
	* `timeline.gapShift`（唱完那一刻 → 下一行开口）是收尾窗里那一截：他在这一截里一路走向
	* 下一行首块，不走行内的跳。所以先把它答掉——否则「最后一跳落地之后」会把他按在末块上
	* 一整段空档。`from` / `to` 仍是末块号：跨行那一跳的另一端在**下一行**，由调用方接。
	*/
	const resolveRunnerState = (options = {}) => {
		const { timeline, time } = options;
		if (!timeline || timeline.pillars.length === 0) return {
			index: 0,
			from: 0,
			to: 0,
			progress: 1,
			airborne: false
		};
		const t = Number.isFinite(time) ? time : timeline.start;
		const last = timeline.pillars.length - 1;
		if (t < timeline.start) return {
			index: 0,
			from: 0,
			to: 0,
			progress: 0,
			airborne: false
		};
		const shift = timeline.gapShift;
		if (shift) {
			const cross = resolveShiftAirborne({
				begin: shift.begin,
				end: shift.end,
				time: t
			});
			if (cross?.airborne) return {
				index: last,
				from: last,
				to: last,
				progress: cross.phase,
				airborne: true
			};
		}
		for (const hop of timeline.hops) {
			const lift = Number.isFinite(hop.liftTime) ? hop.liftTime : hop.start;
			if (t < lift) return {
				index: hop.from,
				from: hop.from,
				to: hop.from,
				progress: 1,
				airborne: false
			};
			if (t < hop.landTime) return {
				index: hop.to,
				from: hop.from,
				to: hop.to,
				progress: (t - lift) / Math.max(1e-6, hop.landTime - lift),
				airborne: true
			};
			if (t < hop.end) return {
				index: hop.to,
				from: hop.to,
				to: hop.to,
				progress: 1,
				airborne: false
			};
		}
		return {
			index: last,
			from: last,
			to: last,
			progress: 1,
			airborne: false
		};
	};
	/**
	* 镜头此刻在路上的哪一截：返回 `{ index, progress, path }` —— 从第 `index` 块走向第 `index + 1` 块，
	* `progress` 是**线性的**（匀速），`path` 是这一段是不是跨行那一段（`'inline'` / `'gap'`）。
	*
	* 它故意不与小人同步：小人落地之后站着不动，镜头若照他的曲线走就是「走一截、停一截」。
	* 到站时刻（`cameraTimes`）把「站着那一截」也摊进相邻两段，段与段首尾相接，
	* 于是行内全程都在走、速度只随这一段的间隔变化；镜头与小人的偏差不超过半截（见 buildLineTimeline）。
	*
	* **最后那一段是跨行段**：从末块走到下一行首块，覆盖「唱完最后一个字」到下一行开口，
	* 于是换行那一下不再是「停住 → 突然换一张图」，而是整段都在走。那一段的进度不是线性的，
	* 由调用方按 `progress` 沿折线插值（见 resolvePathWeights 与 client 的 weightedFocus）。
	*/
	const resolveCameraPath = (options = {}) => {
		const stops = options.timeline?.cameraTimes;
		const time = Number.isFinite(options.time) ? options.time : 0;
		if (!Array.isArray(stops) || stops.length === 0) return {
			index: 0,
			progress: 0,
			path: "inline"
		};
		const last = stops.length - 1;
		if (last === 0) return {
			index: 0,
			progress: 0,
			path: "inline"
		};
		if (time <= stops[0]) return {
			index: 0,
			progress: 0,
			path: "inline"
		};
		for (let index = 0; index < last; index += 1) {
			const end = stops[index + 1];
			if (time >= end) continue;
			const begin = stops[index];
			return {
				index,
				progress: (time - begin) / Math.max(1e-6, end - begin),
				path: index === stops.length - 2 ? "gap" : "inline"
			};
		}
		return {
			index: Math.max(0, last - 1),
			progress: 1,
			path: "gap"
		};
	};
	/**
	* 一跳的轨迹要淡多久才到底：**按这一行的块间隔**算（`gap × TRAIL_FADE_BLOCKS` 秒），不写死几秒。
	*
	* 写死几秒的话，慢歌里早跳过的那一跳还全亮地挂着（看着像忘了擦），快歌里整条路一瞬间就
	* 空了；跟着这一行的节奏走，任何速度下画面上都是同一条尾巴：最近几跳最亮，再往前是残影。
	*/
	const TRAIL_FADE_BLOCKS = 4;
	/** 淡到底那个秒数的上下限：再密也留住一两跳，再疏也不挂上十几秒。 */
	const MIN_TRAIL_FADE_SECONDS = .8;
	const MAX_TRAIL_FADE_SECONDS = 6;
	/** 淡到最后留几分：最老那一跳还剩一层影子，走过的路不会整段凭空消失。 */
	const TRAIL_FADE_FLOOR = .22;
	/**
	* 一跳的轨迹此刻还剩几分亮（0…1）：落地那一刻最实，之后随时间线性淡到 `TRAIL_FADE_FLOOR`。
	*
	* 与别处同一条规矩：只由时刻算出来、不累加——拖进度、暂停、导出看到的都是同一帧。
	* 还没落地返回 1：那一跳这一帧还没画出来（见 client 的 trailSegments），淡不淡轮不到它。
	*/
	const resolveTrailFade = (options = {}) => {
		const time = Number.isFinite(options.time) ? options.time : null;
		const landTime = Number.isFinite(options.landTime) ? options.landTime : null;
		if (time === null || landTime === null || !(time > landTime)) return 1;
		const gap = Number.isFinite(options.timeline?.gap) ? options.timeline.gap : 0;
		const span = Math.min(6, Math.max(MIN_TRAIL_FADE_SECONDS, gap * 4));
		const age = clamp01$1((time - landTime) / span);
		return TRAIL_FADE_FLOOR + .78 * (1 - age);
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/visualizer-jump/jumpBoard.mjs
	const clamp01 = (value) => Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
	/** 平滑进出：换行那一下要「起步慢、落定稳」，不能是匀速的平移。 */
	const smooth = (t) => {
		const x = clamp01(t);
		return x * x * (3 - 2 * x);
	};
	/** 行号 → 0 或 1：负数也按「离 0 几行」算，重播到第 0 行之前不会翻向。 */
	const parity = (lineIndex) => Math.abs(lineIndex) % 2;
	/**
	* 这一行沿哪条世界轴铺：偶数行 +Y（屏幕上往右上），奇数行 +X（往左上）。
	* 两条轴在 45° 方位下互为 90°，于是相邻两行的夹角恒为 90°。
	*/
	const rowAxis = (lineIndex) => parity(lineIndex) === 0 ? "y" : "x";
	/** 这一行在屏幕上是往右（+1）还是往左（−1）：镜头的前瞻量要用。 */
	const rowDirection = (lineIndex) => parity(lineIndex) === 0 ? 1 : -1;
	/**
	* 跨行那一跳的窗口（秒）：`{ anchor, window }` —— 从 `anchor` 起跳、`lineStart` 落地。
	*
	* 窗口铺满**整段空档**（上一行唱完到下一行开口）：起跳点是上一行唱完那一刻，
	* 于是任何时候都不会出现「人还站在末块上等着，下一个字一开口才瞬移过去」。以前只在开口前
	* `duration + overlap` 那么长的一截里起跳，前面整段间奏里人和镜头都不动
	* ——「唱完一行最后一个字到下一行第一个字之间一动不动」说的就是那一截。
	*
	* 真正画出来的那一跳**不占满这个窗口**：间奏几十秒的话，照窗口走就成了几十秒的慢动作，
	* 所以滞空由 jumpTimeline 按秒给（`resolveShiftFly`），剩下的空档他**站着等**——
	* 行末立了空柱子就歇在柱子上，没有就站在下一行首块上；这一段画面是静的。
	* 这里只用它判「换行的相位走到几成」（`resolveShiftPhase`），与画出来的那一跳无关。
	*/
	const resolveShiftAnchor = (options = {}) => {
		const prevEnd = Number.isFinite(options.prevEnd) ? options.prevEnd : null;
		const lineStart = Number.isFinite(options.lineStart) ? options.lineStart : null;
		if (prevEnd === null || lineStart === null || lineStart <= prevEnd) return null;
		return {
			anchor: prevEnd,
			window: lineStart - prevEnd
		};
	};
	/**
	* 换行相位 0…1：上一行唱完到这一行开口之间，小人从上一行最后一根跳到这一行第一根。
	*
	* 窗口落在「上一行唱完、这一行开口」之间——上一行要留在原地唱完，不能边唱边被拖走。
	* 相位按时间算、不累加：拖动进度、暂停、导出走的是同一条链。
	*/
	const resolveShiftPhase = (options = {}) => {
		const time = Number.isFinite(options.time) ? options.time : 0;
		const span = resolveShiftAnchor(options);
		if (!span) return 0;
		return smooth((time - span.anchor) / Math.max(.05, span.window));
	};
	/**
	* 整首歌那条折线的**绝对**坐标：每一行起点的世界坐标 + 这一行每块沿路的偏移。
	*
	* 单位是「格」（`client` 侧按投影一次性换成像素）。一条底线：
	*   位置只由 (行号, 每块多长, 每块多宽) 决定，跟「现在轮到第几行在写」一点关系都没有——
	*   于是画几行、镜头怎么摇，都不会让任何一块挪窝，「无限画布」才立得住。
	*
	* 块按字宽排：第一块从行首让位处起步，之后每块接在前一块后面 `gap` 格，
	* 行尾留半个 `gap`——**那个行尾点就是拐点**，下一行从它开始沿自己的轴继续铺。
	*
	* 拐角要让开上一行的**柱身**，不是只让开它的沿路端点：
	*   上一行的块都躺在它自己中心线两侧各 `maxDepth / 2` 之内，下一行的行首若只退半个 `gap`，
	*   它虽然越过了末块的沿路端点，却仍插在末块的横向范围里——两行于是**在拐角上互相插入**，
	*   末块宽一点就叠掉半个字（「行尾和新行行首的两根柱子有时会重叠」）。
	*   所以行首让位取 `maxDepth / 2 + gap`：越过上一行最宽的那根柱身再留一个 `gap`，
	*   拐角上两块的垂直空当就和行内相邻两块一样，都是 `gap`。
	*/
	const accumulateRowRoad = (options = {}) => {
		const rows = Array.isArray(options.rows) ? options.rows : [];
		const gap = Math.max(0, Number.isFinite(options.gap) ? options.gap : 0);
		const road = [];
		let x = 0;
		let y = 0;
		let lead = gap / 2;
		rows.forEach((row, index) => {
			const lens = (row?.lens ?? []).map((value) => Math.max(.1, Number(value) || .1));
			const depths = (row?.depths ?? []).map((value) => Math.max(.1, Number(value) || .1));
			const offsets = [];
			let cursor = lead;
			lens.forEach((len) => {
				offsets.push(cursor + len / 2);
				cursor += len + gap;
			});
			const length = lens.length > 0 ? cursor - gap + gap / 2 : 0;
			road.push({
				index,
				along: rowAxis(index),
				direction: rowDirection(index),
				lens,
				offsets,
				length,
				x,
				y
			});
			if (rowAxis(index) === "y") y += length;
			else x += length;
			if (lens.length > 0) {
				const widest = depths.length > 0 ? Math.max(...depths) : 0;
				lead = widest > 0 ? widest / 2 + gap : gap / 2;
			}
		});
		return road;
	};
	/**
	* 第 `unitIndex` 块**块心**的世界坐标（格）：沿本行的轴走 `offsets`，横向落在这一行的中心线上。
	*
	* `offsets` 存的就是块心（`accumulateRowRoad` 已经把半个块长算进去了），调用方**不要再补半个块长**：
	* 补了的话相邻两块的空当会变成 `gap + (下一块 − 这一块) / 2`——长词后面跟一个短词就叠一截，
	* 反过来又拉出一道空，屏幕上就是「间距有大有小、甚至重叠」。
	*/
	const rowBlockCenter = (row, unitIndex) => {
		const x = Number(row?.x) || 0;
		const y = Number(row?.y) || 0;
		const middle = Number(row?.offsets?.[unitIndex]) || 0;
		return row?.along === "x" ? {
			x: x + middle,
			y
		} : {
			x,
			y: y + middle
		};
	};
	/**
	* 此刻轮到哪一行在写，以及跨行那一跳走到了几成。
	*
	* 主轴只有一条时间：每行从 `writeStart` 开始写、写到 `writeEnd` 为止。
	* 接手时刻取**上一行的 `writeEnd`**：行还在唱就把镜头拽走，最后那几个字会被跳过。
	* 下一行用不着「提前登台」——它一直摆在路上，只是还没轮到小人跳过去。
	*
	* `phase` 是跨行那一跳的进度：0 = 还站在上一行最后一根上，1 = 已经站到这一行第一根上。
	* 两者都由时间直接推出来、不累加，所以拖动进度、暂停、导出看到的是同一帧。
	*/
	const resolveBoardRows = (options = {}) => {
		const windows = Array.isArray(options.windows) ? options.windows : [];
		const time = Number.isFinite(options.time) ? options.time : 0;
		if (windows.length === 0) return {
			rowIndex: -1,
			phase: 0
		};
		const releaseOf = (window) => Number.isFinite(window?.afterEnd) ? window.afterEnd : window?.writeEnd;
		const startOf = (window) => Number.isFinite(window?.writeStart) ? window.writeStart : window?.afterEnd;
		let rowIndex = 0;
		windows.forEach((window, index) => {
			if (index === 0) return;
			const handover = releaseOf(windows[index - 1]);
			if (Number.isFinite(handover) && time >= handover) rowIndex = index;
		});
		const prevEnd = releaseOf(rowIndex > 0 ? windows[rowIndex - 1] : null);
		const lineStart = startOf(windows[rowIndex]);
		const phase = Number.isFinite(prevEnd) && Number.isFinite(lineStart) && lineStart > prevEnd ? resolveShiftPhase({
			prevEnd,
			lineStart,
			time
		}) : 1;
		return {
			rowIndex,
			phase
		};
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/visualizer-jump/jumpProject.mjs
	const DEG$1 = Math.PI / 180;
	const clamp$5 = (value, min, max) => Math.max(min, Math.min(max, value));
	/**
	* 建一套投影。`pitch` 是俯角（度），`cell` 是一个格在屏幕上的宽度（像素）。
	*/
	const createProjection = (options = {}) => {
		const pitch = clamp$5(Number(options.pitch) || 30, 5, 85);
		const cell = Math.max(1, Number(options.cell) || 100);
		const sin = Math.sin(pitch * DEG$1);
		const cos = Math.cos(pitch * DEG$1);
		const half = cell / 2;
		const lift = cell / Math.SQRT2 * cos;
		const axisX = {
			x: -half,
			y: -half * sin
		};
		const axisY = {
			x: half,
			y: -half * sin
		};
		const axisZ = {
			x: 0,
			y: -lift
		};
		const axisOf = (name) => name === "x" ? axisX : axisY;
		return {
			pitch,
			cell,
			sin,
			cos,
			half,
			lift,
			axisX,
			axisY,
			axisZ,
			axisOf,
			/** 世界坐标 → 屏幕坐标（画布自己的平移不在这里，由调用方加）。 */
			project: (x, y, z) => ({
				x: axisX.x * x + axisY.x * y,
				y: axisX.y * x + axisY.y * y + axisZ.y * z
			})
		};
	};
	const boundsOf = (points) => {
		let minX = Infinity;
		let minY = Infinity;
		let maxX = -Infinity;
		let maxY = -Infinity;
		points.forEach((point) => {
			minX = Math.min(minX, point.x);
			minY = Math.min(minY, point.y);
			maxX = Math.max(maxX, point.x);
			maxY = Math.max(maxY, point.y);
		});
		if (!Number.isFinite(minX)) return {
			x: 0,
			y: 0,
			width: 1,
			height: 1
		};
		return {
			x: minX,
			y: minY,
			width: Math.max(1, maxX - minX),
			height: Math.max(1, maxY - minY)
		};
	};
	/**
	* 一个盒子在屏幕上的样子：三个可见面的多边形 + 每个面的「文字框架」。
	*
	* 盒子自己的局部坐标：沿路 u ∈ [0, len]，横向 w ∈ [0, depth]，高 z ∈ [0, height]；
	* `along` 说明哪条世界轴是「沿路」的那条。返回的坐标全部以**盒底中心**为原点
	* （也就是柱子节点的原点），屏幕 y 向下为正。
	*
	* 它永远是一个**实心盒子**：顶面就是柱身的截面（`len × depth`），端头那面就是柱身的一个面。
	* 上一版允许「顶面横向」与「柱身厚度」分成两个数，于是顶面比柱身宽出一截、
	* 那两段斜边悬在柱子侧上方（「柱子旁边有多余的线」）。要让字装得下，就整个柱子一起长——
	* 那正是「柱子跟着字变」（见 jumpShape），不该靠一块悬空的顶面。
	*
	* 相机的方位固定 45°：世界里面对镜头的永远是那块「长得像等边四边形」的墙面，
	* 沿路那条边在屏幕上朝一个斜上方、横向那条边朝另一个斜上方。于是：
	*   - 顶面是 `len × depth` 的平行四边形；
	*   - 正面（沿路的长条面）是 `len × height`；
	*   - 侧面（端头面）是 `depth × height`。
	* 哪一面落在屏幕左下、哪一面落在右下，随这一行的朝向（along）交替——明暗按屏幕位置给，
	* 不按正/侧给，否则两行的受光会一明一暗地闪。
	*/
	const boxFaces = (projection, options = {}) => {
		const along = options.along === "x" ? "x" : "y";
		const len = Math.max(.1, Number(options.len) || 1);
		const depth = Math.max(.1, Number(options.depth) || 1);
		const height = Math.max(0, Number(options.height) || 0);
		const axisAlong = projection.axisOf(along);
		const axisCross = projection.axisOf(along === "x" ? "y" : "x");
		const down = {
			x: -projection.axisZ.x,
			y: -projection.axisZ.y
		};
		const at = (u, w, z) => {
			const point = along === "x" ? {
				x: u,
				y: w
			} : {
				x: w,
				y: u
			};
			return projection.project(point.x, point.y, z);
		};
		const center = at(len / 2, depth / 2, 0);
		const rel = (point) => ({
			x: point.x - center.x,
			y: point.y - center.y
		});
		const quad = (...corners) => corners.map(([u, w, z]) => rel(at(u, w, z)));
		const top = quad([
			0,
			0,
			height
		], [
			len,
			0,
			height
		], [
			len,
			depth,
			height
		], [
			0,
			depth,
			height
		]);
		const front = quad([
			0,
			0,
			height
		], [
			len,
			0,
			height
		], [
			len,
			0,
			0
		], [
			0,
			0,
			0
		]);
		const side = quad([
			0,
			0,
			height
		], [
			0,
			depth,
			height
		], [
			0,
			depth,
			0
		], [
			0,
			0,
			0
		]);
		const frame = (corner, u, v, uSpan, vSpan) => ({
			origin: rel(at(corner[0], corner[1], corner[2])),
			u,
			v,
			uSpan,
			vSpan
		});
		return {
			bbox: boundsOf([
				...top,
				...front,
				...side
			]),
			faces: {
				top,
				front,
				side
			},
			frames: {
				top: frame([
					0,
					depth,
					height
				], axisAlong, {
					x: -axisCross.x,
					y: -axisCross.y
				}, len, depth),
				front: frame([
					0,
					0,
					height
				], axisAlong, down, len, height),
				side: frame([
					0,
					depth,
					height
				], {
					x: -axisCross.x,
					y: -axisCross.y
				}, down, depth, height),
				above: frame([
					len / 2,
					depth / 2,
					height
				], {
					x: projection.cell,
					y: 0
				}, {
					x: 0,
					y: projection.cell
				}, len * Math.hypot(axisAlong.x, axisAlong.y) / projection.cell, depth)
			}
		};
	};
	/**
	* 一根**圆柱**在屏幕上的样子：柱顶一个椭圆 + 柱身的两半（行末那根无字的歇脚柱用它）。
	*
	* 与 `boxFaces` 同一套坐标（以柱底中心为原点，屏幕 y 向下为正）、同一个投影。
	* 方位固定 45°、正交：世界里一个直径 `diameter` 的圆，投到屏幕上正好是一个
	* **轴对齐的椭圆** —— 横半轴 `cell·d·√2/4`、纵半轴再乘 `sin`（正因为它是轴对齐的，
	* 柱身的左右两端就是椭圆的左右两端，柱身只需从这两点往下走 `height` 格）。
	*
	* 柱身在最下面那个点分成左右两半：那一处正是方料上「正面 / 侧面」两块墙的交线，
	* 明暗（见 client 的 `lit` / `shade`）于是与同一行的方块是同一套。
	*/
	const cylinderFaces = (projection, options = {}) => {
		const diameter = Math.max(.1, Number(options.diameter) || 1);
		const height = Math.max(0, Number(options.height) || 0);
		const rx = projection.cell * diameter * Math.SQRT2 / 4;
		const ry = rx * projection.sin;
		const lift = projection.lift * height;
		const cy = -lift;
		const f = (value) => value.toFixed(2);
		const arc = (x, y, sweep) => `A ${f(rx)} ${f(ry)} 0 0 ${sweep} ${f(x)} ${f(y)}`;
		const half = (side) => {
			const edge = side * rx;
			const down = side < 0 ? 0 : 1;
			return [
				`M ${f(edge)} ${f(cy)}`,
				`L ${f(edge)} 0`,
				arc(0, ry, down),
				`L 0 ${f(cy + ry)}`,
				arc(edge, cy, 1 - down),
				"Z"
			].join(" ");
		};
		return {
			bbox: {
				x: -rx,
				y: cy - ry,
				width: 2 * rx,
				height: lift + 2 * ry
			},
			disc: {
				cx: 0,
				cy,
				rx,
				ry
			},
			halves: {
				left: half(-1),
				right: half(1)
			}
		};
	};
	/**
	* 一块字贴面上的**唯一**量法：先把这块字的长宽比按格数缩到面里，再换成本地像素。
	*
	* 两件事一起做，是因为它们本来就只能一起定：
	*   1. 字盒只有一种形状（宽 ÷ 高 = `aspect`），面给它的窗是 `room`（格）；
	*   2. 面再长、格子再大，字盒都只有这一份比例——于是「字心落在面心」是一个算得出来的点，
	*      不用为每一档面各写一遍。
	*
	* 装不下时**按同一比例缩小整个字盒**（宽、高、字号一起），不单独压扁一条边：
	* 于是字永远不出框，只是变小一点，不会被压成另一个比例。
	* `scale` 是「装好之后再整体放大 / 缩小」（现在没人用它，缺省 1）：装完之后如果出框，
	* 就按同一比例整体缩回去——所以调大顶多顶到面的上限（字不会出框），调小确实变小。
	* 返回的 `width` / `height` 是本地像素（本地一格 = `cell` 像素），`fontSize` 取字盒高。
	*/
	const resolveTypeBox = (room, options = {}) => {
		const cell = Math.max(1e-6, Number(options.cell) || 1);
		const aspect = Math.max(.05, Number(options.aspect) || 1);
		const fill = Math.max(.05, Math.min(1, Number(options.fill) || .78));
		const scale = Math.max(.1, Math.min(4, Number(options.scale) || 1));
		const roomW = Math.max(.05, Number(room?.width) || .05) * fill;
		const roomH = Math.max(.05, Number(room?.height) || .05) * fill;
		const base = roomW / aspect <= roomH ? {
			width: roomW,
			height: roomW / aspect
		} : {
			width: roomH * aspect,
			height: roomH
		};
		const want = {
			width: base.width * scale,
			height: base.height * scale
		};
		const fit = Math.min(1, roomW / want.width, roomH / want.height);
		const glyph = {
			width: want.width * fit,
			height: want.height * fit
		};
		return {
			width: glyph.width * cell,
			height: glyph.height * cell,
			fontSize: glyph.height * cell
		};
	};
	/**
	* 这个面的字会不会被镜像（在屏幕上左右反着读）。
	*
	* 贴面矩阵是 `[u/cell, v/cell]` 两列，它的行列式就是这面在屏幕上还剩多少朝向：
	* 只要有朝向，行列式就不为 0；两面同时满足「横轴朝屏幕右」「竖轴朝屏幕下」时为正，
	* 差一个为负、差两个又为正。**为负就是镜像**：字是一行行从右往左铺的。
	*
	* 为什么这次两侧又崩了：两行沿世界的不同轴走（`along` 一奇一偶），同一档面在屏幕上的
	* 朝向就跟着换过来——按「哪个角当起点」逐个修，等于两行各修一次、换面档位再各修一次。
	* 所以这里不再逐个修，而是**算出来**；镜像的那些面由 `fitBoxIntoFace` 翻横轴——
	* 不换面，因为换面会让同一行里一半的字在顶面、一半在正面。
	*/
	const faceMirrored = (projection, frame) => {
		const cell = Math.max(1e-6, Number(projection?.cell) || 1);
		const u = frame?.u ?? {
			x: 0,
			y: 0
		};
		const v = frame?.v ?? {
			x: 0,
			y: 0
		};
		return u.x / cell * (v.y / cell) - u.y / cell * (v.x / cell) < 0;
	};
	/**
	* 一块字贴在某面上：给盒子尺寸、字号与贴面 `transform`。
	*
	* 摆在**面心**：面心取四个角的平均（`faces[name]`），不是「一块再切一刀」的 `bbox`——
	* 那两者的中心本来就偏（端头墙挂在盒子的横向正中，顶面那条边也有自己的中点）。
	* 字盒是本地坐标里 `0…width × 0…height` 的一张纸，矩阵把它错切成面上那块平行四边形，
	* 于是「字盒中心」就是四个角的平均：把这个中心平移到面心，字盒就正正落在面的正中。
	* 这一步与面朝哪、翻不翻横轴都无关，所以不用为镜像再修一次位置。
	*/
	const fitBoxIntoFace = (projection, box, options = {}) => {
		const named = options.frame ?? options.face;
		const frame = box?.frames?.[named] ?? box?.frames?.top;
		const quad = box?.faces?.[named] ?? box?.faces?.top;
		const boxOfType = resolveTypeBox({
			width: frame?.uSpan,
			height: frame?.vSpan
		}, {
			cell: projection?.cell,
			aspect: options.aspect,
			fill: options.fill,
			scale: options.scale
		});
		const cell = Math.max(1e-6, Number(projection?.cell) || 1);
		const sign = faceMirrored(projection, frame) ? -1 : 1;
		const u = {
			x: sign * frame.u.x / cell,
			y: sign * frame.u.y / cell
		};
		const v = {
			x: frame.v.x / cell,
			y: frame.v.y / cell
		};
		const center = {
			x: quad.reduce((sum, point) => sum + point.x, 0) / Math.max(1, quad.length),
			y: quad.reduce((sum, point) => sum + point.y, 0) / Math.max(1, quad.length)
		};
		const halfW = boxOfType.width / 2;
		const halfH = boxOfType.height / 2;
		const e = center.x - (u.x * halfW + v.x * halfH);
		const f = center.y - (u.y * halfW + v.y * halfH);
		return {
			...boxOfType,
			transform: `matrix(${u.x.toFixed(5)}, ${u.y.toFixed(5)}, ${v.x.toFixed(5)}, ${v.y.toFixed(5)}, ${e.toFixed(2)}, ${f.toFixed(2)})`
		};
	};
	/**
	* 悬浮那一档：不贴任何面，屏幕正立浮在柱顶中心的上方，字号与贴面几档同一把尺子。
	*
	* 柱顶是一个平行四边形，它的中心就是四个顶点的平均（不是外接框的中心：那会随着
	* 块变长往一边偏）；底面**居中**在这个中心上，只往上留四分之一字高的缝。
	*/
	const fitBoxAbove = (projection, box, options = {}) => {
		const cell = Math.max(1e-6, Number(projection?.cell) || 1);
		const frame = box?.frames?.above;
		const boxOfType = resolveTypeBox({
			width: frame?.uSpan,
			height: frame?.vSpan
		}, {
			cell,
			aspect: options.aspect,
			fill: options.fill,
			scale: options.scale
		});
		const quad = Array.isArray(options.quad) ? options.quad : null;
		const center = quad && quad.length > 0 ? {
			x: quad.reduce((sum, point) => sum + point.x, 0) / quad.length,
			y: quad.reduce((sum, point) => sum + point.y, 0) / quad.length
		} : {
			x: frame?.origin?.x ?? 0,
			y: frame?.origin?.y ?? 0
		};
		return {
			...boxOfType,
			transform: `translate3d(${(center.x - boxOfType.width / 2).toFixed(2)}px, ${(center.y - boxOfType.height * 1.25).toFixed(2)}px, 0)`
		};
	};
	/**
	* 把一块字放进旋钮选定的那一档。
	*
	* 只有一件事要调用方说清楚：这块字的长宽比（`aspect`）。面给的字盒比例由它反推，
	* 于是「字心对准面心」对每一档面都成立——不用再传第二份投影、也不用为侧面那档
	* 换一套轴（换轴量出来的房间与贴面矩阵量出来的不是同一个方向，字就歪在墙的一边）。
	*/
	const placeText = (projection, box, options = {}) => {
		const named = typeof options.frame === "string" ? options.frame : options.face;
		const aspect = Math.max(.05, Number(options.aspect) || 1);
		const fill = Number(options.fill) || .78;
		const scale = Number(options.scale) || 1;
		if (!named || named === "above") return fitBoxAbove(projection, box, {
			aspect,
			fill,
			scale,
			quad: box?.faces?.top
		});
		return fitBoxIntoFace(projection, box, {
			frame: named,
			aspect,
			fill,
			scale
		});
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/visualizer-jump/jumpShape.mjs
	const clamp$4 = (value, min, max) => Math.max(min, Math.min(max, value));
	const MIN_UNIT_CELLS = .8;
	/** 柱身（与柱高垂直的那两条边）的边长（格）：顶面 / 正面那一档的块长与块厚都由它起步。 */
	const FACE_SPAN_CELLS = 1.35;
	/**
	* 行末那根**空柱子**（圆柱，无字，只用来在间奏里歇脚）的直径（格）。
	*
	* 比柱身（`FACE_SPAN_CELLS` 那一档）略宽一点：它是「歇脚的墩子」，不是一句词——
	* 沿路只有这么长、顶上一枚椭圆、也没有字，一眼就看得出这一句唱完了。
	* 柱高与这一行的字柱同高：他站上去的高度不变，跳过来跳过去才是同一套动作。
	*/
	const REST_DIAMETER_CELLS = 1.9;
	/**
	* 块长的下限与上限（格）：太短的词别成一根棍，太长的词别把一条路撑出画面。
	*
	* 上限要留够「字盒 = 字宽 ÷ `FACE_FILL_ALONG`」那一档：`FACE_FILL_ALONG` 一调小（字更大），
	* 块就跟着变长，上限卡住的话字盒会被夹小——长词的字于是比短词的字小一档。
	*/
	const MIN_BLOCK_LEN_CELLS = .6;
	const MAX_BLOCK_LEN_CELLS = 12;
	/**
	* 端头墙宽（侧面那档放字那个方向）的下限与上限（格）：字少的柱子还有一点厚度，字多也别宽成一堵墙。
	*
	* 上限与块长同一个数：这一档放字的方向就是墙宽，墙宽顶到上限之后字才开始缩小，
	* 与顶面 / 正面那一档「块长顶到上限」是同一种取舍。
	*/
	const MIN_WALL_CELLS = .8;
	const MAX_WALL_CELLS = 12;
	/**
	* 柱顶面占一格宽（`cell` 像素）的几成：这一面在屏幕上得装得下一块字。
	*
	* 顶面横向（世界里的对角线）在屏幕上正好是一格宽，沿路一条边只有 1/√2 格宽——
	* 于是「沿路 78%、横向 78%」装出来的字盒，横向是沿路的 1.4 倍，字盒比面还宽。
	* 同一个数（`TEXT_FILL`）装进长短两条边必定溢出其中一条，这是上一版「字号一大就出框」的根因。
	* 现在面按「字盒的横竖各占几成」来定大小：横向 76%、沿路 40%，字盒铺匀了，面就是字盒的 1.1 倍。
	*/
	const TEXT_FILL = .78;
	/**
	* 顶面 / 正面上，字盒沿路那一条占面长的几成、横向那一条占面宽的几成。
	*
	* 这两个数就是「字号有多大」：字盒高 = `TEXT_FILL / FACE_FILL_ALONG`（沿路那一边的预算）
	* 与 `TEXT_FILL × 柱顶横向` 取小的那个，而柱顶横向 = 柱高 ÷ `FACE_FILL_ACROSS`。
	* 于是默认字号由 `FACE_FILL_ALONG` 与「柱子高度」旋钮一起定：字要更大就调柱高，
	* 面跟着一起长（字盒与面同比例，永远不会顶出框）。
	*/
	const FACE_FILL_ALONG = .4;
	const FACE_FILL_ACROSS = .76;
	/**
	* 侧面那一档柱高相对旋钮值的倍数（下限兜住「拧到最小也得装得下一格字」）与绝对上限：
	* 这一档的柱子高一点更好读，但也不该高成一根杆。
	*/
	const SIDE_PILLAR_FLOOR_CELLS = .35;
	const SIDE_PILLAR_MAX_SCALE = 1.3;
	/** 侧面那一档柱高相对旋钮值的倍数不超过它：柱身太高的柱子不像跳一跳的方料。 */
	const SIDE_PILLAR_CAP_CELLS = 2.6;
	/**
	* 侧面那一档沿路的块长（格）：这一档字横写在端头那面墙上，沿路只要一截柱身撑住它。
	*
	* **固定不动**——跟着字长的只有墙宽。块长要是也跟着字长，柱子的截面就成了正方形，
	* 屏幕上是一排越念越大的方柱；固定住，柱子才是一根长方块。
	*/
	const SIDE_STEM_CELLS = 1.8;
	/**
	* 这一行的柱高（格）：旋钮给的那个数，侧面那一档往上放宽一点。
	*
	* 侧面的柱子就是**端头墙的高**：墙矮，字只能小。所以在这一档把旋钮值放大一档
	* （`SIDE_PILLAR_MAX_SCALE`），矮柱子也能写字。放宽只跟旋钮走，与这一行有多长、
	* 屏幕上哪一块正在唱都无关——一屏里的字号仍是同一个。
	*/
	const resolvePillarHeight = (face, heightCells = 1) => {
		const height = Math.max(.2, Number(heightCells) || .2);
		if (face !== "side") return height;
		return Math.min(SIDE_PILLAR_CAP_CELLS, Math.max(SIDE_PILLAR_FLOOR_CELLS, height * SIDE_PILLAR_MAX_SCALE));
	};
	/**
	* 字盒的长宽比（宽 ÷ 高）：一块字的字宽 ÷ 一个字的字高。
	*
	* 长宽比原来写成「字宽 ÷ 字号倍数」，倍数不是 1 的时候两边就被同时缩放——
	* 那正是「字多的时候字体会缩小、字还是会超出柱子」：字盒变扁，宽那头把字推出墙外。
	* 字盒只该由字本身的长宽比给，字号由「面有多大」给（见 FACE_FILL_ALONG）。
	*
	* 拉丁字母比汉字矮一些（0.72 个字高），所以「how」这类块的字会比汉字小一档，
	* 而英文一行几乎全是拉丁字母，一屏里的字号仍然是同一个。
	*/
	const resolveTextRatio = (span, glyph = 1) => {
		return Math.max(MIN_UNIT_CELLS, Number(span) || .8) / clamp$4(Number(glyph) || 1, .4, 1.4);
	};
	/**
	* 这块字自己的长宽比（宽 ÷ 高）——贴面排版的唯一依据。
	*
	* `placeText` 用它决定字盒的形状：面再长、窗再宽，字盒也只有这一种比例，
	* 于是「字心对准面心」是一个可以算出来的点，不用猜每一档面自己的方向。
	*/
	const resolveTextAspect = (span, glyph = 1) => resolveTextRatio(span, glyph);
	/**
	* 顶面 / 正面那一档：一块柱子的形状。
	*
	* 按字盒的长宽比反推面的长宽，于是面永远装得下字盒：块再长，面也跟着长，
	* 字盒始终铺满它的同一个成数、落在同一个面心上。
	*
	* - `len`：沿路那条边（块长），按字宽 × `FACE_FILL_ALONG` 反推；
	* - `faceDepth`：横向那条边（柱顶的 b），按柱高 × `FACE_FILL_ACROSS` 反推；
	* - `depth`：柱身厚度，只留柱顶那点厚度，块再长也不把柱身垫胖。
	*/
	const resolveFaceShape = (span, glyph = 1, heightCells = 1) => {
		const height = Math.max(.2, Number(heightCells) || .2);
		const aspect = resolveTextAspect(span, glyph);
		const len = clamp$4(Math.max(MIN_UNIT_CELLS, aspect) / FACE_FILL_ALONG, MIN_BLOCK_LEN_CELLS, 12);
		const faceDepth = clamp$4(height / FACE_FILL_ACROSS, Math.min(FACE_SPAN_CELLS, MIN_WALL_CELLS), 12);
		return {
			len,
			depth: faceDepth,
			faceDepth,
			height,
			reading: "along"
		};
	};
	/**
	* 侧面那一档：字横着写在端头那面墙（宽 × 高）上。
	*
	* 墙宽（放字的那条边）跟着字宽走；沿路的块长固定成柱身那点厚度（`SIDE_STEM_CELLS`），
	* 柱子于是还是一根长方块——**不是**跟着字长一起变大的方柱。柱高整屏一个数。
	* 墙宽按顶面那一档同一把尺子给：`字宽 ÷ FACE_FILL_ALONG`，字盒是它固定的几成，
	* 字号于是与顶面 / 正面一致。
	*/
	const resolveSideShape = (span, glyph = 1, heightCells = 1) => {
		const aspect = resolveTextAspect(span, glyph);
		const height = Math.max(.2, Number(heightCells) || .2);
		const wall = clamp$4(aspect / FACE_FILL_ALONG, MIN_WALL_CELLS, 12);
		return {
			len: SIDE_STEM_CELLS,
			depth: wall,
			faceDepth: wall,
			height,
			reading: "across"
		};
	};
	/**
	* 「上方」那一档：字浮在柱顶之上，不贴面。
	*
	* 同样按字盒的长宽比反推柱顶：字盒要铺满柱顶的这个成数，于是「柱子跟着字长」，
	* 字盒永远落在柱顶的投影里，字心落在柱顶中心。
	*/
	const resolveAboveShape = (span, glyph = 1, heightCells = 1) => {
		const height = Math.max(.2, Number(heightCells) || .2);
		const aspect = resolveTextAspect(span, glyph);
		const len = clamp$4(Math.max(MIN_UNIT_CELLS, aspect) / FACE_FILL_ALONG, MIN_BLOCK_LEN_CELLS, 12);
		const faceDepth = clamp$4(height / FACE_FILL_ACROSS, MIN_WALL_CELLS, 12);
		return {
			len,
			depth: faceDepth,
			faceDepth,
			height,
			reading: "along"
		};
	};
	/**
	* 柱顶那块字有多高（像素）：译文那一层拿它当尺子（「译文字号 = 1」就与柱子上的字一样高）。
	*
	* 与 `jumpProject.resolveTypeBox` 给字号的方式是同一套：那一档面给字盒的窗（沿路 × 横向），
	* 字盒按一个方字的长宽比（1:1）铺进去，取「谁先顶满」。所以这里不需要再猜第二把尺子，
	* 只把同一条算式按方块字的比例写一遍。
	*
	* `face` 是面板上那个「文字所在面」，`heightCells` 是这一行的柱高（格）——不按字宽算：
	* 一屏里的字号本来就是同一个数，与正在唱的是哪个词无关。
	*/
	const resolvePillarTypePx = (face, heightCells, projection) => {
		const cell = Math.max(1e-6, Number(projection?.cell) || 1);
		const height = Math.max(.2, Number(heightCells) || .2);
		const span = face === "side" ? resolvePillarHeight("side", height) * FACE_FILL_ALONG : 1;
		const shape = resolveBlockShape(face, span, resolvePillarHeight(face, height), 1);
		const roomW = (face === "side" ? shape.faceDepth : shape.len) * TEXT_FILL;
		const roomH = (face === "side" ? shape.height : shape.faceDepth) * TEXT_FILL;
		return Math.max(0, Math.min(roomW, roomH) * cell);
	};
	/**
	* 一块柱子长什么样：`len` 沿路的块长、`depth` 柱身厚度、`faceDepth` 柱顶横向的边长、
	* `height` 柱高。每档面只让一个方向跟着字走（见上面三段）。
	*/
	const resolveBlockShape = (face, span, heightCells = 1, glyph = 1) => {
		if (face === "side") return resolveSideShape(span, glyph, resolvePillarHeight(face, heightCells));
		if (face === "above") return resolveAboveShape(span, glyph, heightCells);
		return resolveFaceShape(span, glyph, heightCells);
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/visualizer-jump/jumpFrame.mjs
	const DEG = Math.PI / 180;
	const clamp$3 = (value, min, max) => Math.max(min, Math.min(max, value));
	/**
	* 「俯角」的三根数：面板滑杆的两端与默认值。
	*
	* 只有这一份。面板 schema（`jumpSettings`）、译文透视（`jumpTranslation`）、
	* 取景（这里）都从这里取；`client.readKnobs` 的夹取走 schema 那份范围，于是也回到这里。
	* 各写一遍就是「面板能拖到 50，画面按 60 算」这类漂移——它不报错，只让旋钮在某一头没反应。
	*/
	const PITCH_MIN = 18;
	const PITCH_MAX = 60;
	/**
	* 取景的参照俯角（度）：面板上「俯角」的默认值（`PITCH_MIN`–`PITCH_MAX` 之间）。
	*
	* 它就是「这个模组长什么样」的那一版取景。俯角往下调时画面不再跟着放大，
	* 调上去时仍然会缩——于是这一个数就是缩放曲线的拐点。
	*/
	const REFERENCE_PITCH = 34;
	/** 一条路最多占画面宽的多少：留边给柱顶的字、小人与侧面那块柱身。 */
	const LANE_WIDTH_SHARE = .82;
	/** 一屏之中允许被路占掉的高度份额（剩下的留给边框、柱子与小人）。 */
	const FIT_SHARE = .92;
	/** 柱顶的字与边框之间留多少空（占柱宽的比例）：算进最坏情况，画面才不会一屏一屏地变。 */
	const FRAME_PAD_CELLS = .7;
	/**
	* 纵向预算按多长的一行算（格）：取「最多几块」再加两块余量。
	* 这个数固定下来，短句与长句才是同一把尺子，换一行整屏不会缩一下。
	*/
	const BUDGET_ROW_CELLS = 7;
	/** 小人身高（格）÷ 面板里的「小人尺寸」：人也是竖直的，走同一条 `lift`。 */
	const RUNNER_RATIO = 2.6;
	/** 「镜头距离」的范围与默认值（与面板 schema 同一份数）。 */
	const CAMERA_DISTANCE_MIN = .6;
	const CAMERA_DISTANCE_MAX = 1.8;
	/**
	* 一个俯角下的取景预算（单位：格宽）。
	*
	* - `belowCells` / `aboveCells`：小人脚下、头顶各要装下多少；
	* - `roadSpread`：整条路在屏幕上横着占多宽（三行接起来算）；
	* - `crossCells` / `risePerCell`：只有横向那一份用得上，留给调用方核对。
	*/
	const resolveFrameBudget = (options = {}) => {
		const pitch = clamp$3(Number(options.pitch) || 34, 18, 60);
		const heightCells = Math.max(.2, Number(options.heightCells) || .2);
		const widestDepth = Math.max(.1, Number(options.widestDepth) || .1);
		const widestCross = Math.max(.1, Number(options.widestCross) || 1.35);
		const spacing = Math.max(.05, Number(options.spacing) || .05);
		const runnerScale = Math.max(.1, Number(options.runnerScale) || 1);
		const arc = Math.max(0, Number(options.arc) || 0);
		const textFace = options.textFace === "side" ? "side" : "face";
		const sin = Math.sin(pitch * DEG);
		const cos = Math.cos(pitch * DEG);
		const risePerCell = sin / 2;
		const climbCells = (7 + widestDepth) * risePerCell;
		const laneCells = (7 + spacing) * risePerCell;
		const pillarCells = heightCells * cos / Math.SQRT2;
		const crownCells = textFace === "side" ? pillarCells + widestDepth * cos / Math.SQRT2 : TEXT_FILL * FACE_SPAN_CELLS;
		const runnerCells = RUNNER_RATIO * runnerScale * cos / Math.SQRT2;
		const arcCells = arc * cos / Math.SQRT2;
		const crownTopCells = crownCells + Math.max(TEXT_FILL, runnerCells + arcCells) + FRAME_PAD_CELLS / 2;
		const belowCells = 2 * climbCells + laneCells + crownCells + FRAME_PAD_CELLS / 2;
		const aboveCells = 2 * climbCells + laneCells + crownTopCells + FRAME_PAD_CELLS / 2;
		const crossCells = (widestDepth + widestCross) / Math.SQRT2;
		return {
			pitch,
			belowCells,
			aboveCells,
			crossCells,
			roadSpread: Math.max(21 / Math.SQRT2, (7 + 2 * widestDepth) / Math.SQRT2, (7 + widestDepth) * risePerCell + crossCells)
		};
	};
	/**
	* 这一个俯角、这块屏幕下，格子最大能有多大（不夹地板、不乘镜头距离）。
	*
	* 取四条约束里最小的那一条：纵向两份预算之和、横向的路宽、以及「一格不超过半屏高、
	* 不超过三分之一屏宽」这两条——句子很短时预算会放得很大，压一层上限，
	* 别让一块比一行字还高。
	*/
	const resolveFitCell = (size, budget) => {
		const width = Math.max(1, Number(size?.width) || 1);
		const height = Math.max(1, Number(size?.height) || 1);
		const frameCells = budget.belowCells + budget.aboveCells;
		return Math.min(height * FIT_SHARE / frameCells, width * LANE_WIDTH_SHARE / Math.max(1, budget.roadSpread), height / 2.8, width / 3);
	};
	/**
	* 一屏的取景：格子多少像素、投影、小人脚下留多高。
	*
	* 缩放由**两件事**决定，别的都不许再改它：
	*   - 取景封顶：`min(当前俯角的取景, 参照俯角的取景)`——俯角变小不再放大画面；
	*   - 镜头距离：乘在取景上（`÷ distance`），远处看整条路、近处看这一句。
	*
	* 「镜头距离」只缩放**场景**（柱子、小人、路）。译文那一层不跟它走：它浮在画面上，
	* 量字号的尺子是 `referenceProjection`（距离 = 1 那一版取景），于是拖距离时柱子变大变小
	* 而译文字号纹丝不动，只有俯角能改它（俯角压得越平，取的格子越小，字也跟着小一档）。
	*
	* `belowCells` 仍取**当前俯角**那一份：它是构图（小人钉在画面往下的第几成），
	* 不是缩放。俯角压低时画面下方能装的内容少，他也不该被推得那么高。
	*/
	const resolveJumpFrame = (options = {}) => {
		const size = {
			width: Number(options.size?.width) || 0,
			height: Number(options.size?.height) || 0
		};
		const pitch = clamp$3(Number(options.pitch) || 34, 18, 60);
		const asked = Number(options.cameraDistance);
		const distance = Number.isFinite(asked) && asked > 0 ? clamp$3(asked, CAMERA_DISTANCE_MIN, CAMERA_DISTANCE_MAX) : 1;
		const geometry = {
			heightCells: options.heightCells,
			widestDepth: options.widestDepth,
			widestCross: options.widestCross,
			spacing: options.spacing,
			runnerScale: options.runnerScale,
			arc: options.arc,
			textFace: options.textFace
		};
		const budget = resolveFrameBudget({
			...geometry,
			pitch
		});
		const reference = resolveFrameBudget({
			...geometry,
			pitch: 34
		});
		const fit = Math.min(resolveFitCell(size, budget), resolveFitCell(size, reference));
		const referenceCellPx = Math.max(.25, fit);
		const cellPx = referenceCellPx / distance;
		const projection = createProjection({
			pitch,
			cell: cellPx
		});
		return {
			pitch,
			distance,
			cellPx,
			fitCellPx: fit,
			referenceCellPx,
			referenceProjection: createProjection({
				pitch,
				cell: referenceCellPx
			}),
			projection,
			belowCells: budget.belowCells,
			aboveCells: budget.aboveCells,
			anchorBelowPx: budget.belowCells * cellPx
		};
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/visualizer-jump/jumpTranslation.mjs
	const clamp$2 = (value, min, max) => Math.max(min, Math.min(max, value));
	/**
	* 译文块的排法：**只缩字号，不压字**。
	*
	* 这里不再先把一行放宽再横着压回来：那样一句话在窄屏上会被压成细长的一条
	* （宽高比失真，越窄越难看）。放不下就换小一档字号重排，横向缩放只剩
	* 「撞到字号下限还放不下」时的保底，而且收得很少（见 fitTranslationLayout）。
	*/
	/** 字号往下收时的收缩步长（每档缩这么多）与最多收几档。 */
	const SIZE_STEP = .94;
	const MAX_SIZE_STEPS = 24;
	/**
	* 实在放不下时，横向最多再收这么多（`fitTranslationLayout`）。
	*
	* 只是保底系数，不是排版手段：正常路径靠缩字号，横向缩放一直停在 1。
	* 收到 0.86 时宽高比已经看得出不对，所以不许再往下。
	*/
	const MAX_SQUEEZE_X = .86;
	/** 这一行有没有能读的字：纯标记行（`//`、`●●●`）不算，跟宿主的字幕判据一致。 */
	const hasReadableText = (text) => typeof text === "string" && /[\p{L}\p{N}]/u.test(text);
	/** 中日韩与全角标点：这些字之间随便断，一个词摆在两行里也读得通。 */
	const CJK = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7af\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/u;
	/** 拉丁词里允许断开的接缝（`rock-and-roll`、`holdin'`）。 */
	const LATIN_JOINT = /[-‐‑–—'’]/u;
	/**
	* 这一行显示哪一条替代文字：`translation`（译文）或 `romanization`（罗马音）。
	* 与宿主的字幕口径一致：优先行上的同名字段，其次 `alternateTexts` 里同角色且有字的那一条。
	*/
	const resolveAlternateText = (line, role = "translation") => {
		if (!line) return "";
		const direct = role === "romanization" ? line.romanization : line.translation;
		if (typeof direct === "string" && direct.trim()) return direct.trim();
		const found = (Array.isArray(line.alternateTexts) ? line.alternateTexts : []).find((entry) => entry?.role === role && typeof entry.text === "string" && entry.text.trim());
		return found ? found.text.trim() : "";
	};
	/**
	* 这一刻译文属于哪一行。
	*
	* 优先用宿主给的行号（`getLineIndex()`）：那是播放器认定的「现在这一句」，和别处
	* （柱顶的亮度、字幕）用的是同一个答案。它取不到（`-1`：两句之间的空档）、或者
	* 那一行没有译文时，按时刻自己找：最后一句**已经开口**、且还没被下一句顶掉的行。
	* 一句都没有开口（前奏）时返回 `null`——那时屏幕上本来也不该有字。
	*/
	const pickTranslationLine = (lines, options = {}) => {
		const list = Array.isArray(lines) ? lines : [];
		const time = Number.isFinite(options.time) ? options.time : 0;
		const role = options.role === "romanization" ? "romanization" : "translation";
		const readable = (line) => Boolean(line) && hasReadableText(resolveAlternateText(line, role));
		const index = Number(options.index);
		if (Number.isInteger(index) && index >= 0 && index < list.length) {
			const line = list[index];
			if (readable(line) && time >= (Number.isFinite(line.startTime) ? line.startTime : 0)) return line;
		}
		for (let cursor = list.length - 1; cursor >= 0; cursor -= 1) {
			const line = list[cursor];
			if (!line) continue;
			if (time < (Number.isFinite(line.startTime) ? line.startTime : 0)) continue;
			return readable(line) ? line : null;
		}
		return null;
	};
	/**
	* 一句译文按「一行大概能放几个字」铺成几行。
	*
	* `capacity` 是这一行还能放多少**字宽**（以字号为单位）：中日韩一个字占 1，拉丁约 0.55。
	* 断点：中文（CJK）之间随便断，词摆在两行里也读得通；拉丁只在词与词之间断，接缝
	* （连字符、撇号）归前一块——不会把 `hello` 劈成 `hel / lo`。一个词自己就超了宽时独占一行。
	* 标点黏在前一个字上（下一行不从逗号、句号开头）。
	*/
	const wrapTranslationRows = (text, capacity) => {
		const source = typeof text === "string" ? text.replace(/\s+/gu, " ").trim() : "";
		if (!source) return [];
		const limit = Math.max(1, Number(capacity) || 1);
		const widthOf = (value) => Array.from(value).reduce((sum, char) => sum + (/\s/u.test(char) ? .35 : CJK.test(char) ? 1 : .55), 0);
		const tokens = [];
		let token = "";
		Array.from(source).forEach((char) => {
			if (/\s/u.test(char)) {
				if (token) tokens.push(token);
				token = "";
				tokens.push(" ");
				return;
			}
			const last = token.slice(-1);
			if (Boolean(token) && (CJK.test(char) || LATIN_JOINT.test(last))) {
				tokens.push(token);
				token = char;
				return;
			}
			token += char;
		});
		if (token) tokens.push(token);
		const rows = [];
		let row = "";
		let rowWidth = 0;
		tokens.forEach((piece) => {
			if (piece === " ") {
				if (row) row += " ";
				return;
			}
			const width = widthOf(piece);
			if (row && rowWidth + width > limit) {
				rows.push(row.trim());
				row = "";
				rowWidth = 0;
			}
			row += piece;
			rowWidth += width;
		});
		if (row.trim()) rows.push(row.trim());
		return rows;
	};
	/** 按字号量出来的字宽（像素），一行放得下多少字由它反推（见 buildTranslationLayout）。 */
	const measureTranslationWidth = (rows, sizePx, fontFamily, fontWeight) => {
		const list = Array.isArray(rows) ? rows : [];
		const textOf = (row) => Array.isArray(row) ? row.join("") : row ?? "";
		const widest = list.reduce((max, row) => Math.max(max, Array.from(textOf(row)).length), 0);
		const context = getMeasureContext();
		if (!context || widest === 0) return widest * sizePx * .6;
		context.font = `${fontWeight} ${sizePx}px ${fontFamily}`;
		return list.reduce((max, row) => Math.max(max, context.measureText(textOf(row)).width), 0);
	};
	/**
	* 行盒比**字**高出来的那两条空白（像素）：块的顶边到第一行的墨迹、最后一行墨迹到块的底边。
	*
	* 块在 CSS 里的边界是行盒的边界，而行盒比字高：多出来的那一份就是 half-leading
	* （行高比字体给的字形盒高出的部分上下各一半）。摆位问的是「字的上边缘贴没贴上沿」，
	* 所以顶对齐得把整块往上抬第一条、底对齐对称地往下坠。
	*
	* 只扣 half-leading，不再扣 `ascent − 墨迹 ascent`：canvas 的 `fontBoundingBoxAscent`
	* 与浏览器排版用的那一份并不完全一致，把那个差也减掉会多抬两三个像素，字顶反而被切掉一线。
	* 实测两种文字量下来，half-leading 加上这一点点差正好落在亚像素级。
	*
	* 量不到字体度量时（无头环境、极简 DOM 桩）按「行高比字号松的那一份折半」估：
	* 只影响贴边的那几像素，不影响摆到哪。
	*/
	const measureTranslationInk = (options = {}) => {
		const sizePx = Math.max(1, Number(options.sizePx) || 1);
		const lineHeight = Math.max(sizePx, Number(options.lineHeight) || 0);
		const fontFamily = typeof options.fontFamily === "string" && options.fontFamily ? options.fontFamily : "sans-serif";
		const fontWeight = Number.isFinite(options.fontWeight) ? options.fontWeight : 500;
		const rows = Array.isArray(options.rows) ? options.rows : [];
		const textOf = (row) => Array.isArray(row) ? row.join("") : typeof row === "string" ? row : "";
		const blankOf = (text) => {
			const context = text ? getMeasureContext() : null;
			if (!context) return (lineHeight - sizePx) / 2;
			context.font = `${fontWeight} ${sizePx}px ${fontFamily}`;
			const box = context.measureText(text);
			const ascent = Number(box?.fontBoundingBoxAscent);
			const descent = Number(box?.fontBoundingBoxDescent);
			if (!Number.isFinite(ascent) || !Number.isFinite(descent)) return (lineHeight - sizePx * .9) / 2;
			return Math.max(0, (lineHeight - (ascent + descent)) / 2);
		};
		const first = textOf(rows[0]);
		const last = textOf(rows[rows.length - 1]);
		if (!first) return {
			top: 0,
			bottom: 0
		};
		return {
			top: blankOf(first),
			bottom: last ? blankOf(last) : 0
		};
	};
	/** 丢掉量字宽用的那块画布（测试与卸载时用：它只是一张 1×1 的离屏画布，开销可以忽略）。 */
	const clearTranslationMeasureCache = () => clearMeasureContext();
	/**
	* 译文块的字号：试几档字号，取第一个「折出来的行数不超过 `maxRows`」的。
	*
	* 不写死一行能放几个字：中文一个字一格、拉丁一个词大半个格，写死就必然在另一种语言上
	* 出错。所以这里用真字体量（`measureTranslationWidth`）一边折行一边试——从大字号往小试，
	* 第一个折得下的就是它。都折不下（一句长台词）时取下限那一档，再由
	* `fitTranslationLayout` 把多出来的行收进这块高度里。
	*
	* `size` 是旋钮给的目标字号（像素），`width/room` 是这块字横向能占多宽、`roomHeight` 是
	* 纵向能占多高。返回的行数与尺寸就是这一帧要画的。
	*/
	const buildTranslationLayout = (options = {}) => {
		const text = typeof options.text === "string" ? options.text : "";
		const width = Math.max(1, Number(options.room) || 1);
		const roomHeight = Math.max(1, Number(options.roomHeight) || 1);
		const maxRows = Math.max(1, Math.round(Number(options.maxRows) || 3));
		const target = Math.max(1, Number(options.size) || 1);
		const scale = clamp$2(Number(options.scale) || 1, .2, 4);
		const fontFamily = typeof options.fontFamily === "string" && options.fontFamily ? options.fontFamily : "sans-serif";
		const fontWeight = Number.isFinite(options.fontWeight) ? options.fontWeight : 500;
		const lineHeightRatio = Number.isFinite(options.lineHeight) ? options.lineHeight : 1.24;
		const floorSize = Math.max(10, Math.min(target * .95, Number(options.minSize) || 14));
		const attempt = (sizePx) => {
			const rows = wrapTranslationRows(text, width / Math.max(1, sizePx));
			const widest = measureTranslationWidth(rows, sizePx, fontFamily, fontWeight);
			const rowCount = Math.max(1, rows.length);
			return {
				sizePx,
				rows,
				width: Math.max(1, widest),
				height: rowCount * sizePx * lineHeightRatio,
				lineCount: rowCount
			};
		};
		let best = null;
		for (let step = 0; step <= MAX_SIZE_STEPS; step += 1) {
			const sizePx = Math.max(floorSize, target * scale * Math.pow(SIZE_STEP, step));
			const candidate = attempt(sizePx);
			best = candidate;
			if (candidate.lineCount <= maxRows && candidate.height <= roomHeight) break;
			if (sizePx <= floorSize + 1e-6) break;
		}
		const height = best.height;
		return {
			...best,
			maxRows,
			lineHeight: best.sizePx * lineHeightRatio,
			clipped: best.lineCount > maxRows || height > roomHeight + 1e-6
		};
	};
	/**
	* 译文透视的三档（见 jumpSettings 的 `translationPerspective`）：
	*   `off`   正面对着镜头，不做任何变换——最好读；
	*   `block` 整块字当一张平面一起压扁（一个字一个矩阵的那种纵深没有）；
	*   `glyph` 透视逐字生效，靠里的字收得更紧，像一行行躺在往远处去的地上。
	*/
	const TRANSLATION_PERSPECTIVES = [
		"off",
		"block",
		"glyph"
	];
	/** 旋钮值 → 三档之一（认不出来时按最好读的那一档，不按面板默认值）。 */
	const resolveTranslationPerspective = (value) => TRANSLATION_PERSPECTIVES.includes(value) ? value : "off";
	/**
	* 透视的参照俯角就是取景那一个（`REFERENCE_PITCH`）：变形量在那里正好是 1 ——
	* 也就是没有「变形量」这个概念时的那一版画面。于是拖俯角只会在「比它更像正面」
	* 与「比它更像贴在地上的地砖」之间移动，默认观感不变。两处各写一个 34 的话，
	* 改默认俯角时译文会自己留在一个旧拐点上。
	*/
	const TILT_PITCH = 34;
	/**
	* 俯角 → **变形量**（1 = 参照俯角那一档）。
	*
	* 一块躺在脚下的字，从低处平着看几乎被压成一条线，从头顶直着看下去则一点也不扁：
	* 变形的深浅跟着 `1 − sinθ` 走。按参照俯角归一化之后：
	*
	*   - 俯角**变大**（更接近俯视）→ 变形量变小：字越来越像正对着镜头的一片，读得更清；
	*   - 俯角**变小**（更接近平视）→ 变形量变大：压得更扁、歪得更厉害，真像躺在远处地上。
	*
	* 以前这个量写死成 1：两种透视档位各有一套固定形状，拖俯角滑杆时译文纹丝不动。
	*
	* 值域由俯角的定义域给：两头都被面板自己那段范围卡住，这里不再另设上限——
	* 那种常数在面板范围之内永远碰不到，改了范围又悄悄生效。
	*/
	const resolveTranslationTiltAmount = (pitch) => {
		const rad = clamp$2(Number(pitch) || TILT_PITCH, 18, 60) * Math.PI / 180;
		const reference = TILT_PITCH * Math.PI / 180;
		return (1 - Math.sin(rad)) / Math.max(1e-6, 1 - Math.sin(reference));
	};
	/** 参照俯角下纵向压扁的深度：旧版那个 `1 − cosθ`，变形量 1 时压扁就压这么多。 */
	const SQUASH_AT_REFERENCE = 1 - Math.cos(TILT_PITCH * Math.PI / 180);
	/** 参照俯角下「近大远小」的深浅：旧版给 `depth` 的那一份（`0.42 + 0.9`）。 */
	const DEPTH_GAIN_AT_REFERENCE = 1.32;
	/** 参照俯角下那块侧倾（横向错切）的系数。 */
	const LEAN_AT_REFERENCE = .18;
	/**
	* 「镜头俯角」那一档的透视：把整块字当成躺在脚下的一层地砖。
	*
	* 返回一个 4×4 矩阵（`matrix3d` 的十六个分量，列优先），只做三件事：
	*   1. 沿纵轴压扁（俯角越大越不扁——越接近俯视，地面上的一片字就越接近它本来的样子）；
	*   2. 沿竖轴侧倾一点（只够「站歪了一点」的程度，不至于读不出）；
	*   3. 用 `depth` 做一点点真透视：近处大、远处小，字因此略呈梯形。
	*
	* 三件事的**深浅由同一个变形量给**（`resolveTranslationTiltAmount`）：俯角大 → 都变浅，
	* 俯角小 → 都变深。变形量 1 就是参照俯角那一档，与旧版逐项相同；`strength` 再乘一层，
	* 给到 0 时整份矩阵就是恒等（不压、不歪、不呈梯形）。
	*
	* 角度按「块高的一半」算，所以整块字的重心仍在原处：压扁是朝中心收的，不是整块往下掉。
	*/
	const translationTilt = (options = {}) => {
		const pitch = clamp$2(Number(options.pitch) || TILT_PITCH, 18, 60);
		const strength = clamp$2(Number(options.strength ?? 1), 0, 1);
		const amount = Math.max(0, resolveTranslationTiltAmount(pitch) * strength);
		const squash = 1 - SQUASH_AT_REFERENCE * amount;
		const lean = LEAN_AT_REFERENCE * amount;
		const depth = amount > 1e-6 ? (Number(options.depth) || 600) * DEPTH_GAIN_AT_REFERENCE / amount : Number.POSITIVE_INFINITY;
		const half = (Number(options.height) || 1) / 2;
		return [
			1,
			0,
			0,
			0,
			-lean,
			squash,
			0,
			-1 / depth,
			0,
			0,
			1,
			0,
			0,
			half * (1 - squash),
			0,
			1 + half / depth * (1 - squash)
		];
	};
	/** 一档 `matrix3d(...)` 字符串（`null` 表示不透视：旋钮关掉时那一档就是这么画）。 */
	const formatMatrix3d = (values) => Array.isArray(values) && values.length === 16 ? `matrix3d(${values.map((value) => Number.isFinite(value) ? value.toFixed(5) : "0").join(", ")})` : null;
	/**
	* 量过之后收这一块：只在**真的放不下**时才收，而且收得很少。
	*
	* 正常路径上字号已经把这块字折进屏幕了（见 buildTranslationLayout），所以这里的两个系数
	* 基本都是 1。留着它只为保底：字号的档位回收有下限（不比柱顶的字还小），长台词撞到那个
	* 下限时整块会略超出一点——那时宁可把它整体收进屏幕，也不能让字跑到画面外面去。
	*
	* 横向与纵向**各收各的**（不按面积等比），并且横向最多只收 `MAX_SQUEEZE_X`：
	* 收得再多就是「把字压扁」，宽高比一失真，字读起来就变味了。
	*/
	const fitTranslationLayout = (options = {}) => {
		const width = Math.max(1, Number(options.width) || 1);
		const room = Math.max(1, Number(options.room) || 1);
		const height = Math.max(1, Number(options.height) || 1);
		const roomHeight = Math.max(1, Number(options.roomHeight) || 1);
		const widthFit = Math.min(1, room / width);
		const heightFit = Math.min(1, roomHeight / height);
		return {
			scaleX: Math.max(MAX_SQUEEZE_X, widthFit),
			scaleY: heightFit,
			squeezed: widthFit < .999 || heightFit < .999
		};
	};
	/** 整块译文横向占画面宽的多少：两边各留一点，长句于是折行而不是顶到边。 */
	const TRANSLATION_ROOM_SHARE = .84;
	/**
	* 译文排版的三档（见 jumpSettings 的 `translationAlign`）：
	*   `top`    第一行的上边缘钉在**窗口上沿**，多出来的行往下长；
	*   `center` 块心钉在**窗口正中**——折几行都围着同一个中心，行数变化时上下各长一半；
	*   `bottom` 最后一行的下边缘钉在**窗口下沿**，多出来的行往上长（跟底栏字幕同一条底线）。
	*/
	const TRANSLATION_ALIGNS$1 = [
		"top",
		"center",
		"bottom"
	];
	/** 旋钮值 → 三档之一（认不出来时按「底部」，那是这个特效一直以来的摆法）。 */
	const resolveTranslationAlign = (value) => TRANSLATION_ALIGNS$1.includes(value) ? value : "bottom";
	/**
	* 译文那一块字排版时按画面高的多少给纵向余地（折行与缩字号的预算）。
	*
	* 只是排版预算，**不约束摆在哪**：位置完全由 resolveTranslationAnchor 给，
	* 偏移摆到尽头就是把字推出画面。这里的用处是「长台词别缩成一行小字」——
	* 超出这一段的句子宁可多折两行，也不把字号压到看不清。
	*/
	const TRANSLATION_BAND_SHARE = .8;
	/**
	* 偏移的极限（占窗口高的比例）。
	*
	* `0.8` 意味着摆到尽头时整块字被推出画面大半——这是有意的：想把译文挪出屏幕看背景，
	* 这个旋钮就得到得了那儿。面板滑杆的范围也从这里取（见 jumpSettings）。
	*/
	const TRANSLATION_OFFSET_LIMIT = .8;
	/**
	* 译文与整套舞台谁压着谁（见 jumpSettings 的 `translationLayer`）：
	*   `behind` **压在柱子之下**：柱子、小人、轨迹从这块字前面经过，它是印在画面背景上的一层注解；
	*   `above`  **浮在柱子之上**：整片台阶都挡不住它，一行字任何时候都读得出来。
	*
	* 两档只差在绘制顺序上（见 jumpStage.setTranslationLayer）：几何、字号、透明度一概不变。
	* 下面那一档要的是「柱子真的走在字前面」的画面感，上面那一档要的是「注解永远读得出来」。
	*/
	const TRANSLATION_LAYERS = ["behind", "above"];
	/** 旋钮值 → 两档之一（认不出来时按「压在柱子下面」，那是这个特效一直以来的层序）。 */
	const resolveTranslationLayer = (value) => TRANSLATION_LAYERS.includes(value) ? value : "behind";
	/**
	* 整块译文摆在哪：横向屏幕正中，纵向由**对齐方式 + 偏移**给。
	*
	* 两件事各管一件：
	*   - **对齐**只回答「钉住这块字的哪一头、那一头的零点在窗口的哪里」：
	*     顶对齐钉第一行的上边缘、零点在窗口上沿；居中钉块心、零点在窗口正中；
	*     底对齐钉最后一行的下边缘、零点在窗口下沿。
	*   - **偏移**是「整块挪几个窗口高」：`0` 就是正好贴在零点上——顶部对齐时第一行的
	*     上边缘压着窗口上沿，底部对齐时最后一行的下边缘压着窗口下沿；`±0.8` 就挪掉
	*     0.8 个窗口高，够把字拉出画面。正值往上。
	*
	* 以前这里是「在上沿留白与底栏之间的那条区间里按几成扫」：0 落在区间正中，顶对齐永远
	* 差着 6% 的留白，滑到头也出不去——「要贴边贴不上」就是这么来的。现在没有隐藏的留白、
	* 也没有底栏当地板，画面自己的边距不再约束这个旋钮。
	*
	* `topInk` / `bottomInk` 是行盒比**字**高出来的那两条空白（像素，见 measureTranslationInk）：
	* 块在 CSS 里的边界是行盒的边界，不扣掉这两份，偏移归零时字的上边缘就总差着一小截。
	* 顶对齐扣 `topInk`（整块往上抬，第一行真正的字才贴上沿）、底对齐扣 `bottomInk`
	* （对称地往下坠），居中两头一样多、正好抵消。
	*
	* 返回 `y`（锚点像素）与 `anchorPercent`（块的哪一头钉在锚点上：`0%` / `-50%` / `-100%`）。
	* 块的尺寸由 CSS 的 `translate(-50%, Y%)` 自己算，所以这里不需要知道块有多高。
	*/
	const resolveTranslationAnchor = (options = {}) => {
		const width = Math.max(1, Number(options.width) || 1);
		const height = Math.max(1, Number(options.height) || 1);
		const align = resolveTranslationAlign(options.align);
		const offset = clamp$2(Number(options.offset) || 0, -.8, TRANSLATION_OFFSET_LIMIT);
		const pinY = align === "top" ? 0 : align === "center" ? height / 2 : height;
		const shift = -offset * height;
		const topInk = Math.max(0, Number(options.topInk) || 0);
		const bottomInk = Math.max(0, Number(options.bottomInk) || 0);
		const bleed = align === "top" ? -topInk : align === "bottom" ? bottomInk : 0;
		return {
			x: width / 2,
			y: pinY + shift + bleed,
			align,
			anchorPercent: align === "top" ? 0 : align === "center" ? -50 : -100
		};
	};
	/**
	* 逐字那一档的行：把**按字号折好的那几行**拆成一个个字格。
	*
	* 以前这里是拿 `room` 逐字重量一遍：`room` 是整串量出来的宽（见 client 的
	* translationGlyphRowsOf），而这里是一个字一个字累加的——两套基准差着字距与浮点尾数
	* （实测 1.5e-5 px）。一句刚好把整行排满时，最后一个字就被挤到下一行，再被行数上限剪掉，
	* 屏幕上就是「译文末尾缺一个字」（Issue #66）。断点只该有一份：折行交给
	* `wrapTranslationRows`（按字号与 room 折），这里只负责切开——字格只是给逐字透视
	* 一个能落矩阵的地方。
	*
	* 返回的每一行是**字数组**（每个字一格），空行不占位。
	*/
	const toGlyphRows = (rows) => {
		return (Array.isArray(rows) ? rows : []).map((row) => Array.from(typeof row === "string" ? row : String(row ?? ""))).filter((row) => row.length > 0);
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/visualizer-jump/jumpSettings.mjs
/** 分组：先决定镜头怎么摆，再决定路怎么铺，然后决定字贴在哪，再是译文，最后是小人与外观。 */
	const GROUPS = {
		camera: {
			"zh-CN": "镜头",
			en: "Camera"
		},
		course: {
			"zh-CN": "跳台",
			en: "Pillars"
		},
		text: {
			"zh-CN": "文字",
			en: "Text"
		},
		translation: {
			"zh-CN": "译文",
			en: "Translation"
		},
		motion: {
			"zh-CN": "小人",
			en: "Runner"
		},
		look: {
			"zh-CN": "外观",
			en: "Looks"
		}
	};
	const number = (key, group, label, description, min, max, step, defaultValue) => ({
		key,
		type: "number",
		group,
		label,
		description,
		min,
		max,
		step,
		defaultValue
	});
	const select = (key, group, label, description, options, defaultValue) => ({
		key,
		type: "select",
		group,
		label,
		description,
		options,
		defaultValue
	});
	const JUMP_SETTINGS_SCHEMA = [
		number("pitch", GROUPS.camera, {
			"zh-CN": "俯角",
			en: "Camera pitch"
		}, {
			"zh-CN": "镜头往下看多少度；调大台阶更陡、柱子更矮，调小更接近平视。",
			en: "How far the camera tilts down; higher steepens the steps and shortens the pillars, lower flattens toward eye level."
		}, 18, 60, 1, 34),
		number("cameraDistance", GROUPS.camera, {
			"zh-CN": "镜头距离",
			en: "Camera distance"
		}, {
			"zh-CN": "画面缩放：1 是原样大小，调大拉远、调小推近。只缩放柱子、小人和路，译文不跟。",
			en: "Zoom of the frame: 1 is the original size, higher pulls the camera back, lower pushes in. Scales the pillars, the runner and the road only — never the translation."
		}, CAMERA_DISTANCE_MIN, CAMERA_DISTANCE_MAX, .05, 1),
		number("spacing", GROUPS.course, {
			"zh-CN": "柱子间隙",
			en: "Pillar gap"
		}, {
			"zh-CN": "两块之间空几格；空档越大，跳得越远、整屏也小一档。",
			en: "Empty cells between two blocks; a wider gap makes longer hops and a slightly smaller frame."
		}, .1, 6, .05, 1.2),
		number("pillarHeight", GROUPS.course, {
			"zh-CN": "柱子高度",
			en: "Pillar height"
		}, {
			"zh-CN": "柱顶离地多高；柱子上的字也按它定大小。",
			en: "How tall the pillars stand; the type on them is sized from it too."
		}, .2, 3, .05, 1.9),
		number("restGap", GROUPS.course, {
			"zh-CN": "歇脚柱",
			en: "Rest pillar"
		}, {
			"zh-CN": "两行之间的空档超过几秒，就在行末立一根无字圆柱歇脚；0 = 只要跳得过去就立。",
			en: "Seconds of silence between two lines before a blank rest pillar stands at the row end; 0 = stand one whenever the hops fit."
		}, 0, 10, .05, 1.75),
		number("pillarSpring", GROUPS.course, {
			"zh-CN": "柱子弹性",
			en: "Pillar bounce"
		}, {
			"zh-CN": "柱子被踩下去、再弹回来多少；0 = 纹丝不动。",
			en: "How much a pillar sinks under a landing and springs back; 0 keeps it still."
		}, 0, 2, .05, 1),
		select("textFace", GROUPS.text, {
			"zh-CN": "文字所在面",
			en: "Text face"
		}, {
			"zh-CN": "字贴在方块的哪一面；悬浮那面最好读，顶面最贴场景。",
			en: "Which face the words sit on. Floating reads easiest, the top face stays most in the scene."
		}, [
			{
				value: "top",
				label: {
					"zh-CN": "顶面",
					en: "Top"
				}
			},
			{
				value: "front",
				label: {
					"zh-CN": "正面（沿路那面）",
					en: "Front (along the road)"
				}
			},
			{
				value: "side",
				label: {
					"zh-CN": "侧面（端头）",
					en: "Side (end cap)"
				}
			},
			{
				value: "above",
				label: {
					"zh-CN": "上方（悬浮）",
					en: "Above (floating)"
				}
			}
		], "top"),
		number("chunkChars", GROUPS.course, {
			"zh-CN": "每块字数",
			en: "Chars per block"
		}, {
			"zh-CN": "一根柱子最多几个字；只对中文有用，英文按词。",
			en: "Most characters on one pillar — Chinese only, English breaks by word."
		}, 1, 4, 1, 2),
		number("preferPair", GROUPS.course, {
			"zh-CN": "长词切细",
			en: "Split long words"
		}, {
			"zh-CN": "超长的中文词要不要再切小；关掉就一个词一根柱子。",
			en: "Whether over-long Chinese words get split; off keeps a word on one pillar."
		}, 0, 1, 1, 1),
		select("translationMode", GROUPS.translation, {
			"zh-CN": "译文显示",
			en: "Translation"
		}, {
			"zh-CN": "画面中部那一层写什么：译文、罗马音，或不显示。",
			en: "What the layer across the middle shows: the translation, the romanization, or nothing."
		}, [
			{
				value: "translation",
				label: {
					"zh-CN": "显示译文",
					en: "Translation"
				}
			},
			{
				value: "romanization",
				label: {
					"zh-CN": "显示罗马音",
					en: "Romanization"
				}
			},
			{
				value: "off",
				label: {
					"zh-CN": "不显示",
					en: "Off"
				}
			}
		], "translation"),
		number("translationSize", GROUPS.translation, {
			"zh-CN": "译文字号",
			en: "Translation size"
		}, {
			"zh-CN": "译文相对柱顶字的大小；放不下会自己收一档。",
			en: "Translation size against the words on the pillars; it steps down when it does not fit."
		}, .5, 3, .05, 1.05),
		number("translationRows", GROUPS.translation, {
			"zh-CN": "最多几行",
			en: "Row cap"
		}, {
			"zh-CN": "最多折几行；到上限就缩字号，不丢字。",
			en: "Row cap before the size steps down; no text is dropped."
		}, 1, 5, 1, 3),
		select("translationAlign", GROUPS.translation, {
			"zh-CN": "译文排版",
			en: "Translation alignment"
		}, {
			"zh-CN": "整块译文钉在窗口的哪一头。",
			en: "Which edge of the window the block is pinned to."
		}, [
			{
				value: "top",
				label: {
					"zh-CN": "顶部对齐",
					en: "Top"
				}
			},
			{
				value: "center",
				label: {
					"zh-CN": "中心对齐",
					en: "Center"
				}
			},
			{
				value: "bottom",
				label: {
					"zh-CN": "底部对齐",
					en: "Bottom"
				}
			}
		], "top"),
		number("translationOffset", GROUPS.translation, {
			"zh-CN": "排版偏移",
			en: "Offset"
		}, {
			"zh-CN": "从那条边再挪几个窗口高；正数往上。",
			en: "Moves the block by window heights from that edge; positive goes up."
		}, -TRANSLATION_OFFSET_LIMIT, TRANSLATION_OFFSET_LIMIT, .05, 0),
		number("translationOpacity", GROUPS.translation, {
			"zh-CN": "译文透明度",
			en: "Translation opacity"
		}, {
			"zh-CN": "译文有多实；调低更像印在画面上的水印。",
			en: "How solid the translation reads; lower turns it into a watermark."
		}, .15, 1, .05, .8),
		select("translationLayer", GROUPS.translation, {
			"zh-CN": "译文层级",
			en: "Translation layer"
		}, {
			"zh-CN": "柱子压在译文上，还是译文浮在柱子之上。",
			en: "Whether the pillars cover the translation or it floats above them."
		}, [{
			value: "behind",
			label: {
				"zh-CN": "压在柱子之下",
				en: "Behind the pillars"
			}
		}, {
			value: "above",
			label: {
				"zh-CN": "浮在柱子之上",
				en: "Above the pillars"
			}
		}], "behind"),
		select("translationPerspective", GROUPS.translation, {
			"zh-CN": "译文透视",
			en: "Translation perspective"
		}, {
			"zh-CN": "译文要不要跟着俯角倒进地面；关闭最好读。",
			en: "Whether the translation tips into the ground by the camera pitch; off reads easiest."
		}, [
			{
				value: "off",
				label: {
					"zh-CN": "关闭",
					en: "Off"
				}
			},
			{
				value: "block",
				label: {
					"zh-CN": "整体透视",
					en: "Whole block"
				}
			},
			{
				value: "glyph",
				label: {
					"zh-CN": "逐字透视",
					en: "Per glyph"
				}
			}
		], "glyph"),
		number("pillarOpacity", GROUPS.course, {
			"zh-CN": "柱子透明度",
			en: "Pillar opacity"
		}, {
			"zh-CN": "柱子正面与顶面有多实；0 = 只剩棱线。",
			en: "How solid the front and top faces are; 0 leaves only the outline."
		}, 0, 1, .05, .8),
		number("pillarSideOpacity", GROUPS.course, {
			"zh-CN": "侧面填充透明度",
			en: "Side fill opacity"
		}, {
			"zh-CN": "侧面（端头那面墙）的填充有多实；0 = 只剩一条棱。",
			en: "Fill of the side faces, the end wall included; 0 leaves only the edge."
		}, 0, 1, .05, .8),
		number("pillarEdgeOpacity", GROUPS.course, {
			"zh-CN": "棱线透明度",
			en: "Edge opacity"
		}, {
			"zh-CN": "柱子轮廓那圈描边有多实；0 = 连轮廓一起消失。",
			en: "How solid the outlines are; 0 removes them too."
		}, 0, 1, .05, .8),
		number("otherRowOpacity", GROUPS.course, {
			"zh-CN": "其他行浓淡",
			en: "Other rows"
		}, {
			"zh-CN": "上下两行相对正在唱的这行淡多少；100% = 三行同色。",
			en: "How far the rows above and below fade against the one being sung; 100% = all alike."
		}, 0, 1, .05, .9),
		number("translationGlow", GROUPS.translation, {
			"zh-CN": "译文辉光",
			en: "Translation glow"
		}, {
			"zh-CN": "字周围那圈光的强度；0 = 只留细描边。",
			en: "Strength of the halo around the letters; 0 leaves the outline alone."
		}, 0, 1, .05, .28),
		number("flySeconds", GROUPS.motion, {
			"zh-CN": "滞空时间",
			en: "Air time"
		}, {
			"zh-CN": "一次跳跃在空里待几秒；快歌慢歌一样快。",
			en: "Seconds one hop stays in the air, the same on fast and slow lines."
		}, .1, 1.2, .05, .45),
		number("runnerScale", GROUPS.motion, {
			"zh-CN": "小人尺寸",
			en: "Runner size"
		}, {
			"zh-CN": "小人有多高；调大他只会挤掉一点柱子的地盘，不会顶出画面。",
			en: "How tall the runner stands; raising it only costs the pillars a little room."
		}, .2, 2, .05, 1.2),
		number("arc", GROUPS.motion, {
			"zh-CN": "跳跃高度",
			en: "Hop arc"
		}, {
			"zh-CN": "腾空时抬多高（格）；0 = 贴地滑过去。",
			en: "How high the hop lifts, in cells; 0 slides along the ground."
		}, 0, 2.4, .05, 1.2),
		number("trail", GROUPS.look, {
			"zh-CN": "跳跃轨迹",
			en: "Hop trail"
		}, {
			"zh-CN": "跳过的地方留多清楚的虚线；0 = 轨迹整层收起。",
			en: "How visible the trail of past hops is; 0 hides the whole trail."
		}, 0, 1, .05, .5)
	];
	/** 缺省值的一份快照：主机没给值（或给了非法值）时按它回落。 */
	const JUMP_DEFAULT_KNOBS = Object.freeze(Object.fromEntries(JUMP_SETTINGS_SCHEMA.map((param) => [param.key, param.defaultValue])));
	/**
	* 每根数字旋钮的 `[min, max]`：面板这一份 schema 就是唯一那份范围。
	*
	* `client.readKnobs` 的夹取从这里取，不再自己抄一遍数——以前两边各写一份，
	* 谁只改了面板，画面就按一个滑杆拖不到的值算，而且不报错，只是某一头没反应。
	*/
	const JUMP_KNOB_RANGES = Object.freeze(Object.fromEntries(JUMP_SETTINGS_SCHEMA.filter((param) => param.type === "number").map((param) => [param.key, Object.freeze([param.min, param.max])])));
	/** 把一个外面写进来的值夹回面板范围（键不在 schema 里就原样返回）。 */
	const clampKnobNumber = (key, value) => {
		const range = JUMP_KNOB_RANGES[key];
		return range ? Math.max(range[0], Math.min(range[1], value)) : value;
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/visualizer-jump/jumpPalette.mjs
	const clamp$1 = (value, min, max) => Math.max(min, Math.min(max, value));
	const mix = (from, to, amount) => from + (to - from) * amount;
	/** 棱线取字色与强调色各半，作为比纯强调色更亮（暗主题下偏白）的高光。 */
	const EDGE_ACCENT_MIX = .5;
	const formatRgba = (channels, alpha) => [
		"rgba(",
		Math.round(clamp$1(channels.r, 0, 255)),
		", ",
		Math.round(clamp$1(channels.g, 0, 255)),
		", ",
		Math.round(clamp$1(channels.b, 0, 255)),
		", ",
		clamp$1(alpha, 0, 1),
		")"
	].join("");
	/** 读出一个颜色的三个通道：认 #rgb / #rrggbb / #rrggbbaa / rgb() / rgba()，其余返回 null。 */
	const readChannels = (color) => {
		if (typeof color !== "string") return null;
		const text = color.trim();
		if (text.startsWith("#")) {
			const hex = text.slice(1);
			const byte = (value) => Number.parseInt(value, 16);
			if (/^[0-9a-f]{3}$/i.test(hex)) return {
				r: byte(hex[0] + hex[0]),
				g: byte(hex[1] + hex[1]),
				b: byte(hex[2] + hex[2])
			};
			if (/^[0-9a-f]{6}$/i.test(hex)) return {
				r: byte(hex.slice(0, 2)),
				g: byte(hex.slice(2, 4)),
				b: byte(hex.slice(4, 6))
			};
			if (/^[0-9a-f]{8}$/i.test(hex)) return {
				r: byte(hex.slice(0, 2)),
				g: byte(hex.slice(2, 4)),
				b: byte(hex.slice(4, 6))
			};
			return null;
		}
		const match = text.match(/^rgba?\(([^)]+)\)$/i);
		if (!match) return null;
		const parts = match[1].trim().split(/[,\s/]+/).slice(0, 3).map((part) => Number.parseFloat(part.trim()));
		if (parts.length !== 3 || parts.some((part) => !Number.isFinite(part))) return null;
		return {
			r: parts[0],
			g: parts[1],
			b: parts[2]
		};
	};
	/** 给一个颜色套上 alpha；解析不出来的按原样透传（它本来就是合法 CSS 颜色）。 */
	const colorWithAlpha = (color, alpha) => {
		const channels = readChannels(color);
		return channels ? formatRgba(channels, alpha) : typeof color === "string" ? color.trim() : "";
	};
	/** 两色相混；有一头解析不出来就取能解析的那一头（透传的那一头原样返回）。 */
	const mixColors = (from, to, amount, alpha = 1) => {
		const ratio = clamp$1(amount, 0, 1);
		const a = readChannels(from);
		const b = readChannels(to);
		if (!a && !b) return colorWithAlpha(from, alpha);
		if (!a) return colorWithAlpha(to, alpha);
		if (!b) return colorWithAlpha(from, alpha);
		return formatRgba({
			r: mix(a.r, b.r, ratio),
			g: mix(a.g, b.g, ratio),
			b: mix(a.b, b.b, ratio)
		}, alpha);
	};
	/** Rec.709 亮度（0…255）；解析不出来返回 null——此时不要猜，交给调用方回落。 */
	const luminanceOf = (color) => {
		const channels = readChannels(color);
		if (!channels) return null;
		return channels.r * .2126 + channels.g * .7152 + channels.b * .0722;
	};
	/**
	* 主题是亮是暗。
	*
	* 优先用宿主给的 `theme.isDaylight`：它是宿主的判据，不该在这里重推一遍。
	* 只有在它缺失时才回落到背景色亮度（与旧口径同一个阈值 0.5），并且这一回落认
	* `rgb()` / `rgba()` —— 旧版只认 `#` 开头的字符串，主题一旦给 `rgb()` 就会被判成暗色，
	* 亮色主题下柱子会整片翻成浅色。
	*/
	const resolveThemeIsDark = (theme) => {
		if (typeof theme?.isDaylight === "boolean") return !theme.isDaylight;
		const luma = luminanceOf(theme?.backgroundColor);
		return luma === null ? true : luma < 127.5;
	};
	/** 主题里那个「字色」（primaryColor）：空值（旧存档、宿主没给）按明暗落回一个中性色。 */
	const resolveInk = (theme, dark) => {
		return (typeof theme?.primaryColor === "string" ? theme.primaryColor.trim() : "") || (dark ? "#f3f5ff" : "#12151c");
	};
	const resolveAccent = (theme) => {
		return (typeof theme?.accentColor === "string" ? theme.accentColor.trim() : "") || "#8fc7ff";
	};
	/** 主题里那个「辅助色」：缺省（旧主题 / 宿主没给）回落到强调色，避免崩成空色。 */
	const resolveSecondary = (theme, accent = "#8fc7ff") => {
		return (typeof theme?.secondaryColor === "string" ? theme.secondaryColor.trim() : "") || accent;
	};
	/**
	* 一份调色板。形状与旧版一致（client 只消费这几个键），变的只是它们的来源：
	* 面色不再是写死的中性冷灰：面（正面 / 侧面 / 顶面）取主题的辅助色（`secondaryColor`），
	* 棱线取字色与强调色各半（`mixColors(ink, accent, 0.5)`）。
	*/
	const resolveJumpPalette = (theme, folium) => {
		const dark = resolveThemeIsDark(theme);
		const ink = resolveInk(theme, dark);
		const accent = resolveAccent(theme);
		const face = resolveSecondary(theme, accent);
		const edge = mixColors(ink, accent, EDGE_ACCENT_MIX);
		const paper = typeof theme?.backgroundColor === "string" && theme.backgroundColor.trim() ? theme.backgroundColor.trim() : dark ? "#101014" : "#ffffff";
		const luma = (color) => {
			const c = readChannels(color);
			if (!c) return null;
			return [
				c.r,
				c.g,
				c.b
			].reduce((sum, v, i) => {
				const s = v / 255;
				return sum + (s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4) * [
					.2126,
					.7152,
					.0722
				][i];
			}, 0);
		};
		const pL = luma(paper), iL = luma(ink);
		const translationInk = pL !== null && iL !== null && (Math.max(pL, iL) + .05) / (Math.min(pL, iL) + .05) < 4.5 ? dark ? "#f5f3fa" : "#292333" : ink;
		const translationFontFamily = typeof folium?.theme?.resolveTranslationFontStack === "function" ? folium.theme.resolveTranslationFontStack(theme) : typeof theme?.fontFamily === "string" && theme.fontFamily.trim() ? `"${theme.fontFamily.trim()}", ${typeof folium?.theme?.resolveFontStack === "function" ? folium.theme.resolveFontStack(theme) : "sans-serif"}` : typeof folium?.theme?.resolveFontStack === "function" ? folium.theme.resolveFontStack(theme) : "sans-serif";
		return {
			dark,
			text: ink,
			accent,
			edge: colorWithAlpha(edge, .42),
			front: colorWithAlpha(face, .17),
			side: colorWithAlpha(face, .08),
			fontFamily: folium?.theme?.resolveFontStack(theme),
			fontWeight: folium?.theme?.resolveFontWeight(theme, 600),
			translationText: translationInk,
			translationStroke: colorWithAlpha(paper, dark ? .45 : .3),
			translationShadow: `0 1px 8px ${colorWithAlpha(paper, dark ? .55 : .6)}, 0 2px 3px ${colorWithAlpha(paper, .4)}`,
			translationGlowColor: colorWithAlpha(accent, 1),
			translationFontFamily,
			translationFontWeight: folium?.theme?.resolveFontWeight(theme, 500),
			paper
		};
	};

//#endregion
//#region src/components/visualizer/workshop/thirdBatch/upstream/visualizer-jump/client.mjs
/** 量不到容器时按 16:9 摆一版，等能量到再纠正。 */
	const FALLBACK_SIZE = {
		width: 1280,
		height: 720
	};
	/**
	* 「一格多少像素」与「镜头钉在哪」整套算术都在 jumpFrame：那里把**投影**（俯角）
	* 与**缩放**（镜头距离）分开——俯角只改形状，缩放只认镜头距离。这里只管消费它的结果。
	*/
	/**
	* 镜头的前瞻量（格）：小人不钉在正中，而是往路的**后方**偏这么点，
	* 前面那几块还没跳到的柱子才看得全。别给太大——换行要换向，这一笔会被来回甩。
	*/
	const LOOK_AHEAD_CELLS = 1;
	/**
	* 起跳那一圈相对落地那一圈的大小与浓淡：蹬开的力道不如磕上去那一记，
	* 所以环小一点、淡一点，也不溅尘——两圈一眼能分出「落下」与「跳出去」。
	*/
	const TAKEOFF_RING_SCALE = .78;
	const TAKEOFF_RING_FADE = .7;
	/**
	* 起跳那一圈与**落在同一根柱子上**的那一圈至少隔多久，才两圈都画（秒）。
	*
	* 他在这一块上站得比这还短就走时，两圈是同一根柱子上前后脚铺开的，看着是一团，
	* 也分不出「落下」与「跳出去」——这时候**只画落地那一圈**（磕上去那一记更重）。
	*
	* 默认是一圈环自己的寿命（`IMPACT_SECONDS`）：落地那圈散完了起跳那圈才起，两圈永远不叠。
	* 调小 = 允许两圈叠一点（唱得快的句子里也看得见起跳那圈）；0 = 只要起跳就画，不管多挤。
	*/
	const TAKEOFF_RING_MIN_GAP = IMPACT_SECONDS;
	/**
	* 入场那一跳（全曲第一块上的原地起跳）借用「滞空时间」那颗旋钮的几秒，但它有自己的
	* 上下限：太短看不出他起跳、太长就要把开口前那一截吃掉一大半。
	*
	* 这一对**不是**面板范围的抄本（那个范围管的是行内那几跳），是「这一段借多久」：
	* 旋钮拖到两端时这一跳仍在这两个数之间。
	*/
	const ENTRANCE_LEAD_MIN = .2;
	const ENTRANCE_LEAD_MAX = .9;
	/**
	* 收尾那一刻落在末段里的位置：0…1，越小越靠前。
	*
	* 末段（末块落点 → 下一行开口）整段都在走，这个数只回答「唱完那一刻镜头已经走了几成」：
	* 取一个比 0 明显大的数，于是**镜头运动包住「唱完最后一个字」那一刻**，
	* 不是等唱完了才起步。它只影响 `handoverTime` 这个参考时刻，不再拿去拼排版缓存键。
	*/
	const HANDOVER_SHARE = .22;
	/** 译文的行高（倍字号）：比柱顶那块字松一点，中文两行之间才不黏在一起。 */
	const TRANSLATION_LINE_HEIGHT = 1.26;
	/** 译文字号收到底的那一档（相对柱顶那块字）：再小就不如不显示。长台词宁可多折一行，
	* 也不会缩成一行小字（见 jumpTranslation.buildTranslationLayout 的 `minSize`）。
	*/
	const MIN_TRANSLATION_SIZE = .55;
	/** 新行登场：柱子从落位点下方这么多格处往上滑出来。 */
	const REVEAL_RISE_CELLS = .9;
	/** 新行登场：单根柱子滑上来用多久（秒）。 */
	const REVEAL_SECONDS = .4;
	/** 新行登场：相邻两根柱子之间错开多少（秒）——整行因此是从下往上依次亮出来的。 */
	const REVEAL_STAGGER = .07;
	/**
	* 新行登场最多占掉「从登场到这一行接手」这段时间的几成。
	* 留一成几的余量：跨行那一跳是在这一行接手**之前**就起跳的，柱子必须先站定。
	*/
	const REVEAL_BUDGET_SHARE = .7;
	const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
	/** 文字贴在哪个面：顶面 / 正面（沿路的长条面）/ 侧面（端头）/ 悬浮在上方。 */
	const TEXT_FACES = [
		"top",
		"front",
		"side",
		"above"
	];
	/** 译文那一层显示的到底是哪一条替代文字（见 jumpTranslation.pickTranslationLine）。 */
	const TRANSLATION_MODES = [
		"translation",
		"romanization",
		"off"
	];
	/** 译文的排版对齐：整块字贴在它那块竖向空间的哪一头（见 jumpTranslation.resolveTranslationAnchor）。 */
	const TRANSLATION_ALIGNS = [
		"top",
		"center",
		"bottom"
	];
	/** 读设置：宿主已并入缺省，但非法值（旧版本存下的、面板外写进来的）按缺省回落。 */
	const readKnobs = (settings) => {
		const source = settings && typeof settings === "object" ? settings : {};
		const readNumber = (key) => {
			const raw = Number(source[key]);
			return clampKnobNumber(key, Number.isFinite(raw) ? raw : JUMP_DEFAULT_KNOBS[key]);
		};
		const textFace = typeof source.textFace === "string" && TEXT_FACES.includes(source.textFace) ? source.textFace : JUMP_DEFAULT_KNOBS.textFace;
		return {
			pitch: readNumber("pitch"),
			cameraDistance: readNumber("cameraDistance"),
			textFace,
			restGap: readNumber("restGap"),
			spacing: readNumber("spacing"),
			pillarHeight: readNumber("pillarHeight"),
			pillarSpring: readNumber("pillarSpring"),
			chunkChars: Math.round(readNumber("chunkChars")),
			preferPair: readNumber("preferPair") >= .5,
			flySeconds: readNumber("flySeconds"),
			arc: readNumber("arc"),
			runnerScale: readNumber("runnerScale"),
			pillarOpacity: readNumber("pillarOpacity"),
			pillarSideOpacity: readNumber("pillarSideOpacity"),
			pillarEdgeOpacity: readNumber("pillarEdgeOpacity"),
			otherRowOpacity: readNumber("otherRowOpacity"),
			trail: readNumber("trail"),
			translationMode: TRANSLATION_MODES.includes(source.translationMode) ? source.translationMode : JUMP_DEFAULT_KNOBS.translationMode,
			translationSize: readNumber("translationSize"),
			translationRows: Math.round(readNumber("translationRows")),
			translationAlign: TRANSLATION_ALIGNS.includes(source.translationAlign) ? source.translationAlign : JUMP_DEFAULT_KNOBS.translationAlign,
			translationOffset: readNumber("translationOffset"),
			translationOpacity: readNumber("translationOpacity"),
			translationPerspective: resolveTranslationPerspective(source.translationPerspective),
			translationLayer: resolveTranslationLayer(source.translationLayer),
			translationGlow: readNumber("translationGlow")
		};
	};
	/** 这一行的第一个字开口的时刻：换行就是它，不是 `startTime`。 */
	const resolveEnterTime = (line) => {
		if (!line) return NaN;
		const first = Array.isArray(line.words) && line.words.length > 0 ? line.words[0]?.startTime : null;
		if (Number.isFinite(first)) return first;
		return Number.isFinite(line.startTime) ? line.startTime : NaN;
	};
	/**
	* 这一行最后一个字什么时候唱完：末块自己的收尾（不是这一行的 `endTime`，那个常常是
	* 「整行还能写多久」）。
	*
	* 没有逐字时间时，字时刻是按这一行均分估出来的，估出来的收尾比真实唱完晚一截；
	* 照它算的话镜头会一直等到下一个字才动，画面仍旧停住——所以只有末块真的比行首晚开口
	* （有逐字 / 逐词时间）时才用它，否则返回 `NaN`，由 `resolveMotionWindow` 按下限估。
	*/
	const resolveVoicedEnd = (line) => {
		const words = Array.isArray(line?.words) ? line.words : [];
		if (words.length === 0) return NaN;
		const lastEnd = Number(words[words.length - 1]?.endTime);
		if (!Number.isFinite(lastEnd)) return NaN;
		if (words.length === 1 && Math.abs(lastEnd - Number(line?.endTime)) < 1e-6) return NaN;
		return lastEnd;
	};
	/**
	* 这一次 mount 里每一行的「时间窗」。
	*
	* 三条都按时间算，所以拖动进度、暂停、导出走同一条链：
	*   - `writeStart`：行首字开口的时刻（换行就发生在这之前一点）；
	*   - `writeEnd`：这一行最晚还能跳的时刻 —— 下一行开口之前（留一点跨行的余量），
	*     并且不超过宿主给的 `renderHints.renderEndTime`（那之后这一句就该让位了）；
	*   - `afterStart` / `afterEnd`：**收尾窗**，最后一个字唱完到下一行开口之间。
	*     这一截里画面的动静只有落地与起跳那两圈环（见 paintFrame 的 landings），
	*     环之间本来就是静的——间奏里没有在唱的东西，静着是对的。
	*
	* `afterEnd` 就是下一行开口（没有下一行时是这一段音乐的收尾）：跨行那一跳与镜头的
	* 末段最晚到这一刻为止。间奏比滞空长时它们先落地 / 到站（唱完 + 一个滞空，见
	* jumpTimeline.resolveShiftFly），剩下的空档小人站着歇——行末立了空柱子就歇在柱子上，
	* 没有就站在下一行首块上。
	*/
	const buildWriteWindows = (lines) => {
		const enters = lines.map(resolveEnterTime);
		const voicedEnds = lines.map(resolveVoicedEnd);
		return lines.map((line, index) => {
			const start = Number.isFinite(line.startTime) ? line.startTime : 0;
			const writeStart = Number.isFinite(enters[index]) ? enters[index] : start;
			const nextEnter = Number.isFinite(enters[index + 1]) ? enters[index + 1] : null;
			const renderEnd = Number.isFinite(line.renderHints?.renderEndTime) ? line.renderHints.renderEndTime : line.endTime;
			const ahead = nextEnter !== null ? nextEnter - writeStart : NaN;
			const reserve = Number.isFinite(ahead) ? Math.min(.28, Math.max(.12, ahead * .15)) : .12;
			const handOver = nextEnter !== null ? nextEnter - reserve : null;
			const writeEnd = Math.max(writeStart, handOver !== null ? Math.min(renderEnd, handOver) : renderEnd);
			const motion = resolveMotionWindow({
				start,
				end: writeEnd,
				nextStart: nextEnter !== null ? nextEnter : Math.max(writeEnd, renderEnd),
				voicedEnd: voicedEnds[index],
				motionEnd: renderEnd
			});
			return {
				writeStart,
				writeEnd,
				afterStart: motion ? motion.afterStart : writeEnd,
				afterEnd: motion ? motion.afterEnd : writeEnd
			};
		});
	};
	/**
	* 一行的排版：切块 → 每字时刻 → 每块字宽 → 时间表。
	*
	* 世界坐标的尺度留给投影那一步（`buildBoard` 决定一「格」多少像素），
	* 这里只回答「这一行有几块、每块几个字、什么时候落地」。
	*/
	const layoutLine = ({ line, folium, knobs, lineIndex, window, cap, nextStart, handover, entryLand, fontFamily, fontWeight }) => {
		const text = typeof line?.fullText === "string" ? line.fullText : "";
		if (!text.trim()) return null;
		const segments = typeof folium?.lyrics?.segmentWords === "function" ? folium.lyrics.segmentWords(line) : null;
		const source = segments && segments.length > 0 ? segments : [{ segment: text }];
		let chunks = splitJumpChunks(source, {
			maxChunkChars: knobs.chunkChars,
			preferPair: knobs.preferPair
		});
		let perChunk = knobs.chunkChars;
		while (chunks.length > cap && perChunk < 10) {
			perChunk += 1;
			const wider = splitJumpChunks(source, {
				maxChunkChars: perChunk,
				preferPair: knobs.preferPair
			});
			if (wider.length >= chunks.length) break;
			chunks = wider;
		}
		if (chunks.length === 0) return null;
		const timed = attachChunkTimings(chunks, buildCharTimings(line));
		const heightCells = resolvePillarHeight(knobs.textFace, knobs.pillarHeight * 1);
		const units = timed.filter((chunk) => (chunk.display ?? chunk.text).length > 0).map((chunk) => {
			const display = chunk.display ?? chunk.text;
			const charCount = Math.max(1, Array.from(display).length);
			const { span, glyph } = resolveUnitMetrics(display, fontFamily, fontWeight);
			const shape = resolveBlockShape(knobs.textFace, span, heightCells, glyph);
			return {
				text: display,
				chars: chunk.chars ?? [],
				startTime: chunk.startTime,
				endTime: chunk.endTime,
				span,
				glyph,
				len: shape.len,
				depth: shape.depth,
				faceDepth: shape.faceDepth,
				height: shape.height ?? heightCells,
				charCount
			};
		});
		if (units.length === 0) return null;
		const lastRelease = resolveLastRelease({
			end: window.afterStart ?? window.writeEnd,
			nextStart
		});
		const restPillar = resolveRestPillar({
			release: lastRelease,
			nextStart,
			flySeconds: knobs.flySeconds,
			restGap: knobs.restGap
		});
		if (restPillar) units.push({
			text: "",
			chars: [],
			startTime: restPillar.landTime,
			endTime: restPillar.liftTime,
			span: REST_DIAMETER_CELLS,
			glyph: 1,
			len: REST_DIAMETER_CELLS,
			depth: REST_DIAMETER_CELLS,
			faceDepth: REST_DIAMETER_CELLS,
			height: heightCells,
			charCount: 0,
			rest: true
		});
		return {
			lineIndex,
			text,
			units,
			timeline: buildLineTimeline({
				startTime: window.writeStart,
				endTime: window.writeEnd,
				count: units.length,
				flySeconds: knobs.flySeconds,
				landTimes: units.map((unit) => unit.startTime),
				lastRelease,
				rest: restPillar,
				entryLand,
				nextStart,
				handover
			})
		};
	};
	const mountJump = (folium, container, ctx) => {
		const stage = createJumpStage(container);
		let knobs = readKnobs(ctx.getSettings());
		const layoutCache = /* @__PURE__ */ new Map();
		let windows = buildWriteWindows(ctx.lines ?? []);
		let palette = resolveJumpPalette(ctx.getTheme(), folium);
		/**
		* 真的去量一次容器尺寸。
		*
		* 量的时候浏览器要把上一帧写进去的那几百处样式 flush 成一次同步布局，代价很高：
		* 逐帧地量（老写法）等于每帧都强制 layout 一次，会把整屏拖成掉帧。
		* 所以这里改成按「可能变了」标记来量：只有标脏了才真的去量一次。
		*/
		const measureMetrics = () => {
			const width = stage.root.clientWidth || container.clientWidth || 0;
			const height = stage.root.clientHeight || container.clientHeight || 0;
			if (width > 0 && height > 0) {
				const reading = readingBounds(ctx, width, height);
				stage.setReadingBounds(reading, width, height);
				return reading;
			}
			return { ...FALLBACK_SIZE };
		};
		let metrics = { ...FALLBACK_SIZE };
		let metricsDirty = true;
		const readMetrics = () => {
			if (!metricsDirty) return metrics;
			metricsDirty = false;
			const next = measureMetrics();
			const moved = next.width !== metrics.width || next.height !== metrics.height;
			metrics = next;
			if (moved) {
				blockCache.clear();
				translationCache.clear();
			}
			return metrics;
		};
		let translationCache = /* @__PURE__ */ new Map();
		/**
		* 这会儿画不画译文、画哪一条替代文字（`null` = 不画）。
		*
		* 只认自己的旋钮与宿主的「现在该不该有歌词」：不再跟随宿主的字幕开关与内容模式——
		* 歌词特效自己给了译文，就不该再让底栏那条字幕替它把开关转述一遍。
		*/
		const resolveTranslationRole = (display) => {
			if (knobs.translationMode === "off") return null;
			if (display && display.showText === false) return null;
			return knobs.translationMode === "romanization" ? "romanization" : "translation";
		};
		/**
		* 这一帧该画哪一块译文：这一行、这一块排版、这一刻的浓淡。
		* 一条都排不出来（没有译文、旋钮关了、宿主收起了歌词）时返回 `null`。
		*/
		const translationLayoutOf = (time, size, display) => {
			const role = resolveTranslationRole(display);
			if (!role) return null;
			const index = Number(ctx.getLineIndex?.());
			const line = pickTranslationLine(ctx.lines ?? [], {
				time,
				index,
				role
			});
			if (!line) return null;
			const text = resolveAlternateText(line, role);
			if (!text) return null;
			const lineIndex = (ctx.lines ?? []).indexOf(line);
			const window = windows[lineIndex] ?? {};
			const nextStart = windows[lineIndex + 1]?.writeStart;
			const start = resolveTranslationStart({
				start: window.writeStart,
				nextStart
			});
			const opacity = resolveTranslationReveal({
				time,
				start
			});
			if (opacity <= .004) return null;
			const fontFamily = palette.translationFontFamily;
			const fontWeight = palette.translationFontWeight;
			const pillarTypePx = Math.max(10, resolvePillarTypePx(knobs.textFace, resolvePillarHeight(knobs.textFace, knobs.pillarHeight * 1), boardOf(size).referenceProjection));
			const room = size.width * TRANSLATION_ROOM_SHARE;
			const targetSize = pillarTypePx * knobs.translationSize;
			const roomHeight = Math.max(targetSize, size.height * TRANSLATION_BAND_SHARE);
			const perspective = knobs.translationPerspective;
			const perGlyph = perspective === "glyph";
			const tiltAmount = resolveTranslationTiltAmount(knobs.pitch);
			const warpTag = `${perspective}:${tiltAmount.toFixed(3)}`;
			const key = [
				lineIndex,
				text,
				knobs.translationSize,
				knobs.translationRows,
				Math.round(size.width),
				Math.round(size.height),
				roomHeight.toFixed(1),
				fontFamily,
				fontWeight
			].join("|");
			const cached = translationCache.get(key);
			const block = cached ?? buildTranslationLayout({
				text,
				room,
				roomHeight,
				size: targetSize,
				maxRows: knobs.translationRows,
				minSize: pillarTypePx * MIN_TRANSLATION_SIZE,
				fontFamily,
				fontWeight,
				lineHeight: TRANSLATION_LINE_HEIGHT
			});
			if (!cached) translationCache.set(key, block);
			if (translationCache.size > 4) {
				const oldest = translationCache.keys().next().value;
				if (oldest !== void 0 && oldest !== key) translationCache.delete(oldest);
			}
			const rows = { lines: (perGlyph ? translationGlyphRowsOf(key, block) : null) ?? block.rows };
			const fit = fitTranslationLayout({
				width: block.width,
				room,
				height: block.height,
				roomHeight
			});
			const ink = measureTranslationInk({
				rows: rows.lines,
				sizePx: block.sizePx,
				lineHeight: block.lineHeight,
				fontFamily,
				fontWeight
			});
			const anchor = resolveTranslationAnchor({
				width: size.width,
				height: size.height,
				align: knobs.translationAlign,
				offset: knobs.translationOffset,
				topInk: ink.top * (fit.scaleY || 1),
				bottomInk: ink.bottom * (fit.scaleY || 1)
			});
			const tilt = perspective === "block" ? formatMatrix3d(translationTilt({
				pitch: knobs.pitch,
				strength: 1,
				height: Math.max(1, block.height),
				depth: Math.max(240, size.height * 1.1)
			})) : null;
			const glowAlpha = knobs.translationGlow;
			return {
				key: `${key}|${warpTag}|${opacity > 0 ? 1 : 0}`,
				rows,
				perGlyph,
				glyphTilt: perGlyph ? {
					pitch: knobs.pitch,
					depth: Math.max(240, size.height * 1.1),
					lineHeight: Math.max(1, block.lineHeight),
					rows: block.rows.length,
					glyphMatrix: (offset) => {
						const from = Math.max(0, Number(offset) || 0);
						const depth = Math.max(240, size.height * 1.1);
						const values = translationTilt({
							pitch: knobs.pitch,
							strength: 1,
							height: Math.max(1, block.lineHeight),
							depth
						});
						const shrinkFloor = Math.max(.78, 1 - .1 * tiltAmount);
						const shrink = Math.max(shrinkFloor, 1 - from / depth * .9 * tiltAmount);
						values[5] *= shrink;
						return formatMatrix3d(values);
					}
				} : null,
				sizePx: block.sizePx,
				lineHeight: block.lineHeight,
				fontFamily,
				fontWeight,
				color: palette.translationText,
				strokeColor: palette.translationStroke,
				textShadow: palette.translationShadow,
				glow: glowAlpha > .02,
				glowColor: palette.translationGlowColor,
				glowOpacity: glowAlpha,
				opacity: opacity * knobs.translationOpacity,
				anchor,
				scaleX: fit.scaleX,
				scaleY: fit.scaleY,
				tilt
			};
		};
		/**
		* 逐字密排那几行：**直接切自「按字号折好的那几行」**，按句缓存（几十个字而已）。
		*
		* 断点只留一份（`wrapTranslationRows`）：这一层只把每行拆成字格，好让逐字透视的矩阵
		* 落到每个字上。以前这里拿整串量出来的宽再逐字累加重量一遍，两套基准差着字距与浮点
		* 尾数，一句刚好排满整行时最后一个字被挤到下一行、再被行数上限剪掉——译文末尾缺字
		* 就是这么来的（Issue #66）。
		*/
		const translationGlyphRowsOf = (key, block) => {
			const cacheKey = `glyph|${key}`;
			const cached = translationCache.get(cacheKey);
			if (cached) return cached;
			const rows = toGlyphRows(block.rows);
			translationCache.set(cacheKey, rows);
			return rows;
		};
		/**
		* 一行的排版（带缓存）。缓存键里带时间窗与旋钮：两者变了整表作废（见 repaint），
		* 所以只按行号存一份就够。
		*/
		const layoutOf = (index) => {
			const line = ctx.lines[index];
			if (!line) return null;
			const window = windows[index] ?? {
				writeStart: line.startTime,
				writeEnd: line.endTime
			};
			const charCount = Array.from(typeof line.fullText === "string" ? line.fullText : "").length;
			const cap = resolveChunkCap({
				charCount,
				maxChunks: 5
			});
			const nextStart = windows[index + 1]?.writeStart;
			const after = `${window.afterStart ?? "-"}:${window.afterEnd ?? "-"}`;
			const prevAfter = windows[index - 1]?.afterStart ?? null;
			const entryLand = resolveShiftLanding({
				release: prevAfter,
				nextStart: window.writeStart,
				flySeconds: knobs.flySeconds,
				restGap: knobs.restGap
			});
			const key = [
				index,
				line.fullText,
				window.writeStart,
				window.writeEnd,
				after,
				nextStart,
				knobs.chunkChars,
				knobs.preferPair ? 1 : 0,
				knobs.flySeconds,
				cap,
				prevAfter ?? "-",
				knobs.restGap,
				palette.fontFamily,
				palette.fontWeight
			].join("|");
			const cached = layoutCache.get(index);
			if (cached && cached.key === key) return cached.layout;
			if (charCount === 0) {
				layoutCache.delete(index);
				return null;
			}
			const layout = layoutLine({
				line,
				folium,
				knobs,
				lineIndex: index,
				window,
				cap,
				nextStart,
				handover: HANDOVER_SHARE,
				entryLand,
				fontFamily: palette.fontFamily,
				fontWeight: palette.fontWeight
			});
			if (layout) layoutCache.set(index, {
				key,
				layout
			});
			else layoutCache.delete(index);
			return layout;
		};
		/**
		* 每一行有哪些块（按字宽排）：路的形状由它定，块长跟着字走。
		* 块厚只有侧面那一档会随字宽变（见 jumpShape），所以一并带上。
		*/
		const resolveRoadRows = () => (ctx.lines ?? []).map((line, index) => {
			const layout = layoutOf(index);
			return {
				index,
				lens: layout ? layout.units.map((unit) => unit.len) : [],
				depths: layout ? layout.units.map((unit) => unit.depth) : [],
				crosses: layout ? layout.units.map((unit) => unit.faceDepth) : []
			};
		});
		let roadCache = {
			key: "",
			road: []
		};
		const roadRows = (rows) => {
			const key = `${rows.map((row) => {
				const widest = (row.depths ?? []).reduce((max, value) => Math.max(max, Number(value) || 0), 0);
				return `${row.lens.join(" ")}@${widest}`;
			}).join("|")}|${knobs.spacing}`;
			if (roadCache.key !== key) roadCache = {
				key,
				road: accumulateRowRoad({
					rows,
					gap: knobs.spacing
				})
			};
			return roadCache.road;
		};
		const blockCache = /* @__PURE__ */ new Map();
		/** 行末那根空柱子：一根圆柱，没有字，同一 (直径, 柱高, 格子, 俯角) 下只有一份几何。 */
		const cylinderOf = (projection, cells) => {
			const key = [
				"round",
				REST_DIAMETER_CELLS.toFixed(3),
				cells.toFixed(3),
				projection.cell.toFixed(2),
				projection.pitch
			].join("|");
			const cached = blockCache.get(key);
			if (cached) return cached;
			const entry = {
				box: null,
				cylinder: cylinderFaces(projection, {
					diameter: REST_DIAMETER_CELLS,
					height: cells
				}),
				label: null
			};
			blockCache.set(key, entry);
			return entry;
		};
		const blockOf = (projection, unit, along, cells) => {
			if (unit.rest) return cylinderOf(projection, cells);
			const shape = resolveBlockShape(knobs.textFace, unit.span, cells, unit.glyph);
			const aspect = resolveTextAspect(unit.span, unit.glyph);
			const height = shape.height ?? cells;
			const key = [
				along,
				shape.len.toFixed(3),
				shape.depth.toFixed(3),
				height.toFixed(3),
				projection.cell.toFixed(2),
				projection.pitch,
				knobs.textFace,
				aspect.toFixed(3)
			].join("|");
			const cached = blockCache.get(key);
			if (cached) return cached;
			const box = boxFaces(projection, {
				along,
				len: shape.len,
				depth: shape.depth,
				height
			});
			const entry = {
				box,
				label: placeText(projection, box, {
					face: knobs.textFace,
					aspect,
					fill: TEXT_FILL
				})
			};
			blockCache.set(key, entry);
			return entry;
		};
		/**
		* 这一屏的几何：一格多少像素、投影、每一行每一块的位置。
		*
		* 位置一律是**绝对**的：世界坐标由全局行号推出来（`accumulateRowRoad`），再由投影
		* 换成屏幕，与「现在轮到第几行」无关。镜头往前推进只是画布自己的位移，任何一块
		* 都不会因为换行而挪窝——于是整条路是连续的，画面怎么移动都是同一条路。
		*/
		const buildBoard = (size) => {
			const rows = resolveRoadRows();
			const road = roadRows(rows);
			const heightCells = resolvePillarHeight(knobs.textFace, 1 * knobs.pillarHeight);
			const widestDepth = road.reduce((max, row) => (row.depths ?? []).reduce((inner, value) => Math.max(inner, Number(value) || 0), max), resolveBlockShape(knobs.textFace, MIN_UNIT_CELLS, heightCells).depth);
			const widestCross = road.reduce((max, row) => (row.crosses ?? []).reduce((inner, value) => Math.max(inner, Number(value) || 0), max), FACE_SPAN_CELLS);
			const depth = widestDepth;
			const frame = resolveJumpFrame({
				size,
				pitch: knobs.pitch,
				cameraDistance: knobs.cameraDistance,
				heightCells,
				widestDepth,
				widestCross,
				spacing: knobs.spacing,
				runnerScale: knobs.runnerScale,
				arc: knobs.arc,
				textFace: knobs.textFace
			});
			const { cellPx, projection } = frame;
			const crossCells = (widestDepth + widestCross) / Math.SQRT2;
			/** 一行每一块的屏幕位置：沿本行的世界轴铺开，块心落在路的中心线上。 */
			const placeRow = (lineIndex) => {
				const entry = road[Math.max(0, Math.min(road.length - 1, lineIndex))] ?? null;
				if (!entry) return [];
				return entry.lens.map((len, unitIndex) => {
					const world = rowBlockCenter(entry, unitIndex);
					const screen = projection.project(world.x, world.y, 0);
					const blockHeight = heightCells;
					return {
						lineIndex,
						unitIndex,
						len,
						along: entry.along,
						direction: entry.direction,
						screen,
						height: blockHeight,
						top: projection.project(world.x, world.y, blockHeight)
					};
				});
			};
			/**
			* 这一行的**路尾**（拐点）在柱顶高度上的屏幕位置：下一行从这里起铺，
			* 跨行那一跳的两端就落在它两侧（`accumulateRowRoad` 的行尾点）。
			*
			* 镜头绕过拐角要经过它：从末块一路走到这里，才拐向下一行的首块。
			* 以前是从末块的屏幕坐标上硬推一个 x 偏移量当拐点（`len / √2`），
			* 那一点离末块只有几个像素——「绕拐角」等于原地掉头，两条腿差着几十倍的路。
			*/
			const placeCorner = (lineIndex) => {
				const entry = road[Math.max(0, Math.min(road.length - 1, lineIndex))] ?? null;
				if (!entry) return null;
				const world = entry.along === "x" ? {
					x: entry.x + entry.length,
					y: entry.y
				} : {
					x: entry.x,
					y: entry.y + entry.length
				};
				return projection.project(world.x, world.y, heightCells);
			};
			return {
				cellPx,
				depth,
				crossCells,
				heightCells,
				projection,
				referenceProjection: frame.referenceProjection,
				road,
				placeRow,
				placeCorner,
				anchorBelowPx: frame.anchorBelowPx
			};
		};
		let boardEpoch = 0;
		let boardCache = {
			key: "",
			board: null
		};
		const boardOf = (size) => {
			const key = `${Math.round(size.width)}|${Math.round(size.height)}|${boardEpoch}`;
			if (boardCache.key !== key) boardCache = {
				key,
				board: buildBoard(size)
			};
			return boardCache.board;
		};
		/**
		* 一屏上要画哪几行、各自是什么角色。
		*
		* 三行是从那条绝对折线上截下来的一段：下面刚唱完的、正在写的、上面等着接的。
		* 行的位置由全局行号给出，换行时谁都不动，动的只有镜头。
		*/
		const sceneRows = (rows) => {
			const total = ctx.lines?.length ?? 0;
			const list = [];
			for (let index = rows.rowIndex - 1; index >= 0 && index >= rows.rowIndex - 3; index -= 1) {
				if (!layoutOf(index)) continue;
				list.push({
					index,
					role: "prev"
				});
				break;
			}
			if (rows.rowIndex >= 0) list.push({
				index: rows.rowIndex,
				role: "current"
			});
			for (let index = rows.rowIndex + 1; index < total; index += 1) {
				if (!layoutOf(index)) continue;
				list.push({
					index,
					role: "next"
				});
				break;
			}
			return list;
		};
		/**
		* 这一行之前还排得出柱子吗？排不出就是**整曲第一行**：它前面没有人可跳过来（见入场一跳）。
		* 判法和 `sceneRows` 里找「刚唱完那一行」一样：往回退几行找第一个排得出柱子的行。
		*/
		const hasRowBefore = (rowIndex) => {
			for (let index = rowIndex - 1; index >= 0 && index >= rowIndex - 3; index -= 1) if (layoutOf(index)) return true;
			return false;
		};
		/**
		* 这一行登场的两个时刻：
		*   - `start`：它第一次出现在画面上的那一刻——他落在**它前一行**首块上的那一刻
		*     （n 行唱完、跳到 n+1 行时，n+2 行才挂上画面）。那一刻是前一行的时间窗里的
		*     `afterEnd`（= 这一行的开口），**不是** `writeEnd`：`writeEnd` 比交班早一截
		*     （还要留出跨行那一跳的余量），照它排班的话动画在他还在空中时就放完了——
		*     等这一行真的挂上画面，柱子已经站定，看着就是「凭空出现」。
		*     两行之间夹了空行时它会被提前挂上来，那时按行号排班的时刻还在未来，
		*     取两者中更早的那个，免得这一行先隐身一段时间再冒出来；
		*   - `budget`：它必须落位完成的秒数 —— 到它自己接手（变成「正在写」的那一行）为止。
		*     短句时这一截很短，错开量会被压一压，免得小人跳上一根还在上升的柱子。
		*
		* 开头那两行从第一句开口起就在画面上，没有登场时刻（`start` 为 null = 一直在）。
		*/
		const revealWindowOf = (index, rowIndex) => {
			if (index <= 1) return {
				start: null,
				budget: 0
			};
			const scheduled = windows[index - 2]?.afterEnd;
			const onScreen = rowIndex >= 1 ? windows[rowIndex - 1]?.afterEnd : null;
			const start = Math.min(Number.isFinite(scheduled) ? scheduled : Number.POSITIVE_INFINITY, Number.isFinite(onScreen) ? onScreen : Number.POSITIVE_INFINITY);
			if (!Number.isFinite(start)) return {
				start: null,
				budget: 0
			};
			const handOver = windows[index - 1]?.writeEnd;
			return {
				start,
				budget: (Number.isFinite(handOver) ? Math.max(0, handOver - start) : 0) * REVEAL_BUDGET_SHARE
			};
		};
		/**
		* 画一帧：所有位置都由 timeSec 算出来，不累加。
		*
		* 镜头只干一件事：把小人踩着的那根柱子钉在画面的锚点上。他不动画面就是静止的，
		* 他跳一格——行内一格、跨行也是一格——画布就朝反方向挪一格。
		* 于是整条路从头到尾是同一条，不用在某一行唱完之后重排一次。
		*/
		const paintFrame = (timeSec) => {
			const size = readMetrics();
			stage.setTranslationLayer(knobs.translationLayer);
			const rows = resolveBoardRows({
				windows,
				time: timeSec
			});
			const listing = sceneRows(rows);
			if (listing.length === 0) {
				stage.arrange([]);
				stage.paintRunner(null);
				stage.drawTrail([]);
				stage.drawImpact([]);
				stage.moveCanvas(0, 0);
				return;
			}
			const board = boardOf(size);
			const { cellPx, projection } = board;
			const placed = [];
			listing.forEach(({ index, role }) => {
				const layout = layoutOf(index);
				if (!layout) return;
				const debut = revealWindowOf(index, rows.rowIndex);
				board.placeRow(index).forEach((item, unitIndex) => {
					const unit = layout.units[unitIndex];
					if (!unit) return;
					placed.push({
						...item,
						unit,
						role,
						count: layout.units.length,
						debut,
						timeline: layout.timeline
					});
				});
			});
			const faceOpacity = knobs.pillarOpacity;
			const sideOpacity = knobs.pillarSideOpacity;
			const edgeOpacity = knobs.pillarEdgeOpacity;
			const risePx = cellPx * REVEAL_RISE_CELLS;
			const arcPx = knobs.arc * projection.lift;
			const timeline = rows.rowIndex >= 0 ? layoutOf(rows.rowIndex)?.timeline : null;
			const hold = timeline?.shiftHold ?? null;
			const waiting = Boolean(hold) && hold.end > hold.begin && timeSec >= hold.begin && timeSec < hold.end;
			const openingAt = Number.isFinite(windows[rows.rowIndex]?.writeStart) ? windows[rows.rowIndex].writeStart : null;
			const debutRow = rows.rowIndex >= 0 && !hasRowBefore(rows.rowIndex) && openingAt !== null;
			const entranceLead = clamp(knobs.flySeconds, ENTRANCE_LEAD_MIN, ENTRANCE_LEAD_MAX);
			const hasEntrance = debutRow && openingAt >= entranceLead;
			const sinklessOpening = debutRow && !hasEntrance;
			/**
			* 这一根柱子此刻沉下去多少（像素）：小人踩上来就沉、跳走就弹回来并小幅振动几下。
			*
			* 每块自带**这一行自己的**时间表（挂在 `item.timeline` 上），所以上下三行各算各的：
			* 刚唱完的那一行末块在他跨走那一刻弹回来，正在写的这行跟着他一沉一弹。
			* 幅度由旋钮「柱子弹性」给，0 = 纹丝不动。
			*/
			const sinkPxOf = (item) => {
				if (sinklessOpening && item.role === "current" && item.unitIndex === 0) return 0;
				const spring = item.timeline?.pillars?.[item.unitIndex];
				if (!spring) return 0;
				return resolvePillarSpring({
					time: timeSec,
					pressTime: spring.pressTime,
					releaseTime: spring.releaseTime,
					strength: knobs.pillarSpring
				}) * projection.lift;
			};
			const painted = placed.slice().sort((a, b) => a.screen.y - b.screen.y);
			painted.forEach((item, order) => {
				item.entry = stage.acquirePillar(order);
				const reveal = resolveRowReveal({
					time: timeSec,
					start: item.debut.start,
					budget: item.debut.budget,
					order: item.unitIndex,
					count: item.count,
					riseSeconds: REVEAL_SECONDS,
					stagger: REVEAL_STAGGER
				});
				item.sinkPx = sinkPxOf(item);
				const lit = palette.front;
				const shade = palette.side;
				const rowFade = item.role === "current" ? 1 : knobs.otherRowOpacity;
				const block = blockOf(projection, item.unit, item.along, board.heightCells);
				stage.paintPillar(item.entry, {
					base: {
						x: item.screen.x,
						y: item.screen.y + (1 - reveal) * risePx + item.sinkPx
					},
					box: block.box,
					cylinder: block.cylinder,
					colors: {
						edge: palette.edge,
						top: lit,
						front: item.along === "x" ? lit : shade,
						side: item.along === "x" ? shade : lit
					},
					faceAlpha: faceOpacity,
					sideAlpha: sideOpacity,
					edgeAlpha: edgeOpacity,
					rowFade,
					opacity: reveal,
					label: block.label && {
						text: item.unit.text,
						width: block.label.width,
						height: block.label.height,
						fontSize: block.label.fontSize,
						transform: block.label.transform,
						color: palette.text,
						fontFamily: palette.fontFamily,
						fontWeight: palette.fontWeight,
						opacity: rowFade
					}
				});
			});
			stage.arrange(painted.map((item) => item.entry).filter(Boolean));
			const inOrder = (item) => item.unitIndex;
			const current = placed.filter((item) => item.role === "current").sort((a, b) => inOrder(a) - inOrder(b));
			const previous = placed.filter((item) => item.role === "prev").sort((a, b) => inOrder(a) - inOrder(b));
			const next = placed.filter((item) => item.role === "next").sort((a, b) => inOrder(a) - inOrder(b));
			const lastOfPrevious = previous[previous.length - 1];
			const shiftGap = timeline?.gapShift;
			const tailSpan = timeline?.tailSpan;
			const shiftSpans = shiftGap && shiftGap.end > shiftGap.begin ? shiftGap : {
				begin: tailSpan?.begin,
				end: tailSpan?.end
			};
			const shiftAir = resolveShiftAirborne({
				...shiftSpans,
				time: timeSec
			});
			const runner = resolveRunnerState({
				timeline,
				time: timeSec
			});
			const tailFrom = current[current.length - 1];
			const canCross = Boolean(tailFrom) && next.length > 0;
			const entranceAir = hasEntrance ? resolveTailAirborne({
				begin: openingAt - entranceLead,
				end: openingAt,
				time: timeSec
			}) : null;
			const entrancing = Boolean(entranceAir?.airborne) && Boolean(current[0]);
			const hopper = shiftAir?.airborne && canCross ? {
				kind: "shift",
				from: tailFrom,
				to: next[0],
				progress: shiftAir.phase
			} : waiting && canCross ? {
				kind: "shift",
				from: tailFrom,
				to: next[0],
				progress: 1
			} : entrancing ? {
				kind: "entrance",
				from: current[0],
				to: current[0],
				progress: entranceAir.phase
			} : {
				kind: "inline",
				from: current[runner.from],
				to: current[runner.to],
				progress: runner.progress
			};
			const hopping = hopper.kind === "shift";
			const fromUnit = hopper.from;
			const toUnit = hopper.to;
			const airProgress = hopper.progress;
			const airborne = Boolean(shiftAir?.airborne) || entrancing || runner.airborne;
			const fallback = lastOfPrevious ?? placed[placed.length - 1];
			const camera = resolveCameraPath({
				timeline,
				time: timeSec
			});
			const cameraTail = timeline?.cameraTail ?? null;
			const tailFlight = current.length > 0 && next.length > 0 && cameraTail ? resolveTailAirborne({
				begin: cameraTail.begin,
				end: cameraTail.end,
				time: timeSec
			}) : null;
			const tailing = Boolean(tailFlight) && timeSec >= (cameraTail?.begin ?? Number.POSITIVE_INFINITY) && timeSec < (tailSpan?.end ?? Number.POSITIVE_INFINITY);
			const camFrom = hopping || tailing ? current[current.length - 1] : current[Math.min(camera.index, current.length - 1)];
			const camTo = hopping || tailing ? next[0] : current[Math.min(camera.index + 1, current.length - 1)];
			const camProgress = hopping || tailing ? tailFlight?.phase ?? 1 : camera.progress;
			let focus = alongRoad((camFrom ?? fallback)?.top, (camTo ?? fallback)?.top, camProgress);
			if ((hopping || tailing) && camFrom && camTo) {
				const corner = board.placeCorner(camFrom.lineIndex) ?? camFrom.top;
				const weights = resolvePathWeights(camProgress, cornerShareOf(camFrom.top, corner, camTo.top));
				focus = weightedFocus([
					[camFrom.top, weights.first],
					[corner, weights.mid],
					[camTo.top, weights.second]
				]);
			}
			const lookDir = hopping || tailing ? (camFrom?.direction ?? 1) + ((camTo?.direction ?? camFrom?.direction ?? 1) - (camFrom?.direction ?? 1)) * camProgress : current[0]?.direction ?? lastOfPrevious?.direction ?? 1;
			stage.moveCanvas((size.left || 0) + size.width / 2 - lookDir * board.projection.half * LOOK_AHEAD_CELLS - focus.x, (size.top || 0) + size.height - board.anchorBelowPx - focus.y);
			if (!fromUnit || !toUnit) stage.paintRunner(null);
			else stage.paintRunner({
				feet: runnerFeet({
					from: fromUnit,
					to: toUnit,
					progress: airProgress,
					arc: arcPx,
					sinkFrom: fromUnit.sinkPx ?? 0,
					sinkTo: toUnit.sinkPx ?? 0
				}),
				ground: runnerFeet({
					from: fromUnit,
					to: toUnit,
					progress: airProgress,
					arc: 0,
					sinkFrom: fromUnit.sinkPx ?? 0,
					sinkTo: toUnit.sinkPx ?? 0
				}),
				height: projection.lift * RUNNER_RATIO * knobs.runnerScale,
				color: palette.accent,
				squash: airborne ? resolveHopSquash(airProgress) : 1,
				groundSquash: projection.sin
			});
			stage.drawTrail(trailSegments({
				placed: current,
				timeline,
				time: timeSec,
				arc: arcPx,
				color: palette.accent,
				opacity: knobs.trail * .8
			}));
			const landings = [];
			const takeOffRing = (block, liftTime, landedAt) => {
				if (!block || !(liftTime - landedAt >= TAKEOFF_RING_MIN_GAP)) return;
				landings.push({
					landTime: liftTime,
					top: block.top,
					sink: block.sinkPx ?? 0,
					scale: TAKEOFF_RING_SCALE,
					fade: TAKEOFF_RING_FADE,
					dust: false
				});
			};
			(timeline?.hops ?? []).forEach((hop) => {
				const target = current[hop.to];
				if (target) landings.push({
					landTime: hop.landTime,
					top: target.top,
					sink: target.sinkPx ?? 0
				});
				takeOffRing(current[hop.from], hop.liftTime, hop.start);
			});
			if (waiting && next[0]) landings.push({
				landTime: hold.begin,
				top: next[0].top,
				sink: next[0].sinkPx ?? 0
			});
			const crossedAt = Number.isFinite(lastOfPrevious?.timeline?.shiftLand) ? lastOfPrevious.timeline.shiftLand : windows[rows.rowIndex]?.writeStart;
			if (!sinklessOpening && Number.isFinite(crossedAt) && current[0] && (rows.rowIndex > 0 && !debutRow || hasEntrance)) landings.push({
				landTime: crossedAt,
				top: current[0].top,
				sink: current[0].sinkPx ?? 0
			});
			if (Number.isFinite(shiftSpans?.begin)) takeOffRing(tailFrom, shiftSpans.begin, timeline?.landings?.[timeline.landings.length - 1] ?? Number.NEGATIVE_INFINITY);
			stage.drawImpact(impactStamps({
				landings,
				time: timeSec,
				radius: Math.max(10, cellPx * .8),
				squash: projection.sin,
				color: palette.accent,
				opacity: .35 + .65 * knobs.trail
			}));
			const translation = translationLayoutOf(timeSec, size, ctx.getDisplay?.());
			stage.paintTranslation(translation && {
				...translation,
				anchor: {
					...translation.anchor,
					x: (translation.anchor?.x || 0) + (size.left || 0),
					y: (translation.anchor?.y || 0) + (size.top || 0)
				}
			});
			stage.setTextVisible(ctx.getDisplay()?.showText);
		};
		/**
		* 几个点按权重加权：跨行那一段沿折线走，位置就是「起点 / 拐点 / 终点」的加权和。
		* 权重由 jumpTimeline 的 `resolvePathWeights` 给（和恒为 1），所以两头必然精确落在块上；
		* 小人与镜头用的是同一把尺子，他跳过的路和镜头绕过的拐角是同一条折线。
		*/
		const weightedFocus = (entries) => {
			let x = 0;
			let y = 0;
			let total = 0;
			entries.forEach(([point, weight]) => {
				const w = Number.isFinite(weight) ? weight : 0;
				if (!point || w <= 0) return;
				x += point.x * w;
				y += point.y * w;
				total += w;
			});
			return total > 0 ? {
				x: x / total,
				y: y / total
			} : {
				x: 0,
				y: 0
			};
		};
		/**
		* 拐点把整段折路分成两条腿，各自在屏幕上多长 → 它占路程的几成。
		*
		* 这个数拿去给 `jumpTimeline.resolvePathWeights` 分时间：按**路程**分，两条腿的速度
		* 才一样。头一腿（末块 → 拐点）通常只有半个块那么短，第二腿要一路走到下一行的行首，
		* 平分时间的话镜头就先在短腿上磨蹭、过了拐点再猛窜出去，句末看着像卡了一帧再跳一下。
		*/
		const cornerShareOf = (startPoint, cornerPoint, endPoint) => {
			const reach = (pointA, pointB) => Math.hypot(pointB.x - pointA.x, pointB.y - pointA.y);
			const first = reach(startPoint, cornerPoint);
			const total = first + reach(cornerPoint, endPoint);
			return total > 1e-6 ? first / total : .5;
		};
		/** 两点之间按 `progress` 取一点：镜头锚的是「它在路上走到哪儿」，不含抛物线那一下。 */
		const alongRoad = (from, to, progress) => {
			const t = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
			if (!from || !to) return from ?? to ?? {
				x: 0,
				y: 0
			};
			return {
				x: from.x + (to.x - from.x) * t,
				y: from.y + (to.y - from.y) * t
			};
		};
		/**
		* 小人脚下那一点：两块柱顶之间插值，空中再抬一个抛物线（都在屏幕坐标里算）。
		*
		* `sinkFrom` / `sinkTo` 是这两根柱子此刻沉下去的像素：脚下那一点跟着柱子一起动，
		* 起跳时从「压着的柱顶」离地、落地时落到「还没沉的柱顶」上再随它沉下去。
		*/
		const runnerFeet = ({ from, to, progress, arc, sinkFrom = 0, sinkTo = 0 }) => {
			const t = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
			const sink = (Number(sinkFrom) || 0) + ((Number(sinkTo) || 0) - (Number(sinkFrom) || 0)) * t;
			return {
				x: from.top.x + (to.top.x - from.top.x) * t,
				y: from.top.y + (to.top.y - from.top.y) * t - arc * Math.sin(t * Math.PI) + sink
			};
		};
		/**
		* 跳跃轨迹：已经跳过的拱线 + 落点的小坑。
		*
		* 只画「这一行自己落过地」的那几跳；未落地的那一跳交给小人自己表达。
		* 拱线用一串小圆点画，不用「旋转的细长条」：细长条一旦角度算错就会连成一片。
		*
		* 已经跳过的那几跳**按过了多久淡下来**（`resolveTrailFade`）：最近那一跳最实，
		* 往前依次变淡，老远的只剩一层影子——走过的路是看得出来的，但不会一直全亮地挂着。
		*/
		const trailSegments = ({ placed, timeline, time, arc, color, opacity }) => {
			if (opacity <= .01 || !timeline) return [];
			const segments = [];
			(timeline.hops ?? []).forEach((hop) => {
				const from = placed[hop.from];
				const to = placed[hop.to];
				if (!from || !to || time < hop.landTime) return;
				const fade = resolveTrailFade({
					timeline,
					time,
					landTime: hop.landTime
				});
				const points = [];
				const steps = 8;
				for (let step = 0; step <= steps; step += 1) {
					const t = step / steps;
					points.push(runnerFeet({
						from,
						to,
						progress: t,
						arc
					}));
				}
				segments.push({
					kind: "path",
					points,
					color,
					opacity: opacity * .45 * fade
				});
				segments.push({
					kind: "ellipse",
					x: to.top.x,
					y: to.top.y,
					rx: 5,
					ry: 2.5,
					color,
					opacity: opacity * .3 * fade
				});
			});
			return segments;
		};
		/**
		* 落地那一瞬的特效（一圈环 + 几粒尘）：`landings` 是这一行（外加跨行那一跳）的落点与时刻。
		*
		* 只把「刚刚落地」的那一下画出来（`resolveLandingBurst` 之外的时间返回 null），
		* 于是这一层绝大多数帧是空的；每一份特效也都只由时刻算出来，不累加。
		*/
		const impactStamps = ({ landings, time, radius, squash, color, opacity }) => {
			if (opacity <= .02) return [];
			const stamps = [];
			(landings ?? []).forEach((stop) => {
				const burst = resolveLandingBurst({
					time,
					landTime: stop.landTime,
					seconds: IMPACT_SECONDS
				});
				if (!burst || !stop.top) return;
				const sink = Number(stop.sink) || 0;
				const scale = Number.isFinite(stop.scale) ? stop.scale : 1;
				const fade = Number.isFinite(stop.fade) ? stop.fade : 1;
				const ring = radius * scale;
				stamps.push({
					x: stop.top.x,
					y: stop.top.y + sink,
					radius: ring * burst.ring.radius,
					squash,
					color,
					opacity: opacity * burst.ring.opacity * fade,
					dotSize: Math.max(1.6, ring * .09),
					dust: stop.dust === false ? [] : burst.dust.map((dot) => ({
						x: stop.top.x + dot.x * ring,
						y: stop.top.y + sink + dot.y * ring * squash,
						opacity: dot.opacity * fade
					}))
				});
			});
			return stamps;
		};
		const still = Boolean(ctx.staticMode);
		/** 定格在行内六成处：块基本写完、人也在行内，和宿主给别的样式定格的取法一致。 */
		const STILL_LINE_RATIO = .6;
		const stillTime = () => {
			const index = ctx.staticLineIndex ?? ctx.getLineIndex?.() ?? -1;
			const line = index >= 0 ? (ctx.lines ?? [])[index] : null;
			const span = line && Number.isFinite(line.endTime) ? line.endTime - line.startTime : 0;
			return line ? line.startTime + (span > 0 ? span * STILL_LINE_RATIO : 0) : ctx.lyricTime.get();
		};
		const nowTime = () => still ? stillTime() : ctx.lyricTime.get();
		let paintedTime = NaN;
		let failedOnce = false;
		/**
		* 画一帧。`force` 给「播放时间一步没走、但输入变了」的那些场合：拖旋钮、换主题、改尺寸。
		*/
		const paint = (timeSec, force = false) => {
			if (!Number.isFinite(timeSec)) return;
			if (!force && timeSec === paintedTime) return;
			paintedTime = timeSec;
			try {
				paintFrame(timeSec);
			} catch (error) {
				if (!failedOnce) {
					failedOnce = true;
					if (typeof folium?.log?.warn === "function") folium.log.warn("jump visualizer frame failed", error);
				}
			}
		};
		const repaint = () => {
			const next = readKnobs(ctx.getSettings());
			if (Object.keys(next).filter((key) => key !== "translationLayer").some((key) => next[key] !== knobs[key])) {
				layoutCache.clear();
				blockCache.clear();
				translationCache.clear();
				boardEpoch += 1;
			}
			knobs = next;
			if (windows.length !== (ctx.lines?.length ?? 0)) {
				windows = buildWriteWindows(ctx.lines ?? []);
				layoutCache.clear();
				blockCache.clear();
				translationCache.clear();
				boardEpoch += 1;
			}
			palette = resolveJumpPalette(ctx.getTheme(), folium);
			paint(nowTime(), true);
		};
		const resizeObserver = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
			metricsDirty = true;
			paint(nowTime(), true);
		}) : null;
		resizeObserver?.observe(container);
		const offResize = ctx.onResize(() => {
			metricsDirty = true;
			paint(nowTime(), true);
		});
		paint(nowTime());
		const offTime = still ? null : ctx.onLyricTime((value) => paint(value));
		const offChanges = ctx.onChange(repaint);
		return () => {
			offResize();
			offTime?.();
			offChanges();
			resizeObserver?.disconnect();
			layoutCache.clear();
			blockCache.clear();
			translationCache.clear();
			clearTranslationMeasureCache();
			stage.dispose();
		};
	};
	function activate(folium) {
		folium.registries.visualizers.register({
			id: "jump-course",
			label: {
				"zh-CN": "跳一跳",
				en: "Hopscotch"
			},
			order: 440,
			settings: JUMP_SETTINGS_SCHEMA,
			mount: (container, ctx) => mountJump(folium, container, ctx)
		});
	}

//#endregion
exports.default = activate;
return exports;
})({});
return ReviewedStage.default;
}
