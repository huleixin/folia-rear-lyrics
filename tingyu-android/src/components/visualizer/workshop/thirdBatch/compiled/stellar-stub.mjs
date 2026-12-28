// SPDX-License-Identifier: AGPL-3.0
// Independent reviewed artwork and renderer; reference only: https://github.com/Yekong995/stellar-stub @ 8f7a0099a6de336aa4f19aa06dc69c2676917a1f
// Isolated static factory; retain corresponding source and license in third_party/workshop-third-batch.
export function createStage(){
var ReviewedStage = (function(exports) {

Object.defineProperties(exports, { __esModule: { value: true }, [Symbol.toStringTag]: { value: 'Module' } });
// src/components/visualizer/workshop/thirdBatch/upstream/stellar-stub/src/timeline.mjs
	const clamp = (x) => Math.max(0, Math.min(1, x));
	function normalize(text) {
		return text.normalize("NFKC").toLowerCase().replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, "").replace(/\s+/gu, " ");
	}
	function mapUnits(text, units, start, end) {
		let cursor = 0, previous = start;
		const result = [];
		for (const { text: value, startTime: a, endTime: b } of units) {
			if (!Number.isFinite(a) || !Number.isFinite(b) || a < previous || b <= a || b > end) return null;
			previous = b;
			const token = value.trim();
			if (!token) continue;
			while (/\s/u.test(text.charAt(cursor))) cursor++;
			if (!text.startsWith(token, cursor)) return null;
			result.push({
				from: cursor,
				to: cursor + token.length,
				start: a,
				end: b
			});
			cursor += token.length;
		}
		return text.slice(cursor).trim() ? null : result;
	}
	function timings(line) {
		const { fullText, words, startTime, endTime } = line;
		if (!words?.length || !Number.isFinite(endTime)) return [];
		const mapped = mapUnits(fullText, words.flatMap((word) => {
			if (!word.syllables?.length) return [word];
			return mapUnits(word.text, word.syllables, word.startTime, word.endTime)?.length ? word.syllables : [word];
		}), startTime, endTime) ?? mapUnits(fullText, words, startTime, endTime);
		return mapped?.length > 1 ? mapped : [];
	}
	function indexLyrics(lines, renderEnd) {
		const rows = [], recent = /* @__PURE__ */ new Map();
		lines.forEach((line, hostIndex) => {
			if (!line.fullText.trim() || !Number.isFinite(line.startTime)) return;
			const index = rows.length, start = line.startTime, key = normalize(line.fullText);
			if (index) rows[index - 1].end = Math.min(rows[index - 1].end, start);
			if (index >= 3) recent.set(rows[index - 3].key, index - 3);
			const old = (key.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 4 ? recent.get(key) : void 0;
			const tail = renderEnd(line);
			const end = Number.isFinite(tail) ? tail : line.endTime;
			rows.push({
				line,
				hostIndex,
				index,
				start,
				end,
				key,
				old,
				units: timings(line)
			});
		});
		const last = rows.at(-1);
		if (last && last.line.endTime > last.start) last.end = Math.min(last.end, last.line.endTime);
		for (const row of rows) row.rapid = row.end - row.start < .8 || row.start - rows[row.index - 1]?.start < .8;
		return rows;
	}
	function frameAt(rows, time, staticIndex = void 0) {
		let lo = 0, hi = rows.length;
		while (lo < hi) {
			const mid = lo + hi >>> 1;
			if (rows[mid].start <= time) lo = mid + 1;
			else hi = mid;
		}
		const current = staticIndex === void 0 ? time < rows[lo - 1]?.end ? rows[lo - 1] : null : rows.find((row) => row.hostIndex === staticIndex) ?? null;
		const count = current?.index ?? lo;
		return {
			current,
			next: rows[count + (current ? 1 : 0)],
			count,
			elapsed: current ? time - current.start : time - (rows[count - 1]?.end ?? 0),
			rapid: !!current?.rapid
		};
	}
	function progress(row, time) {
		const { units, start, line } = row;
		if (!units.length) {
			const end = line.endTime > start ? Math.min(line.endTime, row.end) : row.end;
			return {
				unit: -1,
				fraction: end > start ? clamp((time - start) / (end - start)) : 0
			};
		}
		let unit = 0;
		while (unit + 1 < units.length && units[unit + 1].start <= time) unit++;
		const part = units[unit];
		return {
			unit,
			fraction: clamp((time - part.start) / (part.end - part.start))
		};
	}

// src/components/visualizer/workshop/thirdBatch/upstream/stellar-stub/src/lyrics.mjs
	function smooth$1(t) {
		const x = clamp(t);
		return x * x * (3 - 2 * x);
	}
	function div(parent, style) {
		const node = document.createElement("div");
		node.style.cssText = `position:absolute;box-sizing:border-box;${style}`;
		parent.append(node);
		return node;
	}
	function measure(base, row, width, lineHeight) {
		const bounds = base.getBoundingClientRect();
		const scale = width / bounds.width;
		const range = document.createRange();
		function fragments(from, to) {
			range.setStart(base.firstChild, from);
			range.setEnd(base.firstChild, to);
			return Array.from(range.getClientRects()).filter((r) => r.width > 0).map((r) => ({
				x: (r.left - bounds.left) * scale,
				width: r.width * scale,
				y: Math.floor(((r.top + r.bottom) / 2 - bounds.top) * scale / lineHeight) * lineHeight
			}));
		}
		return {
			height: bounds.height * scale,
			lines: fragments(0, row.line.fullText.length),
			words: row.units.map((u) => fragments(u.from, u.to)),
			fragments
		};
	}
	function position(parts, fraction) {
		let left = fraction * parts.reduce((sum, r) => sum + r.width, 0);
		for (const part of parts) {
			if (left <= part.width || part === parts.at(-1)) return {
				...part,
				tip: part.x + Math.min(left, part.width)
			};
			left -= part.width;
		}
	}
	const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(void 0, { granularity: "word" }) : null;
	function divide(metrics, text, w) {
		const row = metrics.lines[0];
		if (row.width > w * .59 || row.width < w * .18) return;
		const cuts = metrics.words.length ? metrics.words.slice(1).map((parts) => parts[0]?.x) : (segmenter ? Array.from(segmenter.segment(text)) : []).filter((s) => s.isWordLike && s.index).map((s) => metrics.fragments(s.index, text.length)[0]?.x);
		const target = row.x + row.width * .46;
		return cuts.filter((x) => x > row.x && x < row.x + row.width && x - row.x <= w * .235 && row.x + row.width - x <= w * .35).sort((a, b) => Math.abs(a - target) - Math.abs(b - target))[0];
	}
	function trailTail(head, color) {
		return div(head, `right:0;top:0;width:100px;height:1px;z-index:-1;transform-origin:right;background:linear-gradient(90deg,transparent,${color});`);
	}
	function phrase(box, echo) {
		const moving = echo ? "inset:0;" : "inset:0;will-change:transform;";
		const group = div(box, moving);
		group.className = "stellar-phrase";
		const line = div(group, "position:relative;");
		const base = div(line, "position:relative;color:var(--ink);");
		const sung = div(line, "inset:0;color:var(--gold);text-shadow:0 0 .16em color-mix(in srgb,var(--gold) 32%,transparent);");
		const voice = div(group, moving);
		const focus = div(voice, "inset:0;color:var(--ink);");
		const glow = div(voice, "inset:0;color:var(--gold);text-shadow:0 0 .22em color-mix(in srgb,var(--gold) 52%,transparent);");
		const comet = div(group, "top:0;left:0;width:0;height:1px;");
		const dot = div(comet, "top:50%;right:0;border-radius:50%;background:var(--gold);box-shadow:0 0 9px 2px var(--gold);translate:50% -50%;");
		const flare = div(dot, "inset:-100% -185%;background:var(--ink);clip-path:polygon(0 50%,44% 43%,50% 0,56% 43%,100% 50%,56% 57%,50% 100%,44% 57%);");
		for (const node of [
			sung,
			voice,
			comet
		]) node.setAttribute("aria-hidden", "true");
		function reset(text, scale) {
			group.style.transform = "none";
			group.style.clipPath = "none";
			dot.style.width = dot.style.height = `${Math.max(5, 9 * scale)}px`;
			for (const node of [
				base,
				sung,
				focus,
				glow
			]) node.textContent = text;
		}
		return {
			group,
			line,
			base,
			sung,
			voice,
			glow,
			comet,
			flare,
			tail: trailTail(comet, "var(--gold)"),
			reset
		};
	}
	function departure(row, next) {
		if (!row) return;
		const gap = next ? next.start - row.end : Infinity;
		const hold = row.rapid ? 0 : Math.min(.38, gap * .45);
		const span = Math.min(row.rapid ? .42 : 1.55 + Math.min(.45, gap * .45), (next?.end ?? Infinity) - row.end - hold);
		if (span <= 0) return;
		return {
			current: row,
			next,
			rapid: row.rapid,
			elapsed: row.end - row.start,
			hold,
			span
		};
	}
	function createCredits(root, song) {
		const title = song?.title?.trim(), artist = song?.artist?.trim();
		if (!title && !artist) return null;
		const box = div(root, "display:none;left:50%;width:80%;text-align:center;color:var(--ink);line-height:1.25;overflow-wrap:anywhere;text-wrap:balance;");
		box.className = "stellar-credits";
		const heading = div(box, "position:relative;letter-spacing:.04em;");
		heading.textContent = title || artist;
		div(div(box, "position:relative;width:46%;margin:.36em auto;height:1px;background:linear-gradient(90deg,transparent,var(--gold) 45% 55%,transparent);"), "left:50%;top:50%;width:.18em;aspect-ratio:1;transform:translate(-50%,-50%) rotate(45deg);background:var(--gold);box-shadow:0 0 .25em var(--gold);");
		if (artist && title) {
			const name = div(box, "position:relative;color:var(--gold);font-size:.48em;font-weight:500;letter-spacing:.12em;");
			name.textContent = artist;
		}
		return {
			layout(size) {
				box.style.top = size.narrow ? "48%" : "45.5%";
				const length = Math.max(heading.textContent.length, (artist?.length ?? 0) / 2);
				box.style.fontSize = `${Math.min(86 * size.scale, size.height * .09) * Math.min(1, Math.sqrt(22 / length))}px`;
			},
			paint(progress) {
				const reveal = smooth$1((progress - .6) / .24);
				box.style.display = reveal ? "block" : "none";
				if (!reveal) return;
				box.style.opacity = String(reveal);
				box.style.transform = `translate(-50%,-50%) translateY(${.4 * (1 - reveal)}em) scale(${.93 + .07 * reveal})`;
			}
		};
	}
	function createLyrics(root, rows, song) {
		const echo = createLayer(root, true), live = createLayer(root, false);
		const credits = createCredits(root, song);
		let previous, crowded, showText;
		function layout(frame, size, display, preview, still) {
			showText = display.showText;
			credits?.layout(size);
			previous = !still && showText && departure(rows[frame.count - 1], rows[frame.count]);
			const old = echo.layout(previous || {}, size, display, false, still);
			const previewStart = frame.current?.start ?? rows[frame.count - 1]?.start ?? 0;
			const area = live.layout(frame, size, display, preview, still, previewStart);
			crowded = frame.current && (old.multiline || area.multiline || old.split && !area.split);
			return area;
		}
		function paint(frame, t, fx, still) {
			if (previous) {
				const age = t - previous.current.end;
				const exit = Math.max(clamp((age - previous.hold) / previous.span), smooth$1(fx.finale / .6));
				echo.box.style.visibility = exit < 1 ? "visible" : "hidden";
				const clearance = crowded ? smooth$1(frame.elapsed / .6) : 0;
				if (exit < 1) echo.paint(previous, previous.current.end, fx, false, exit, clearance);
			}
			live.paint(frame, t, fx, still);
			credits?.paint(showText ? fx.finale : 0);
		}
		return {
			layout,
			paint
		};
	}
	function createLayer(root, echo) {
		const box = div(root, "white-space:pre-wrap;overflow-wrap:anywhere;text-wrap:pretty;text-align:left;");
		box.className = echo ? "stellar-echo" : "stellar-current";
		if (echo) box.setAttribute("aria-hidden", "true");
		const first = phrase(box, echo), second = phrase(box, echo);
		second.group.setAttribute("aria-hidden", "true");
		const upcoming = echo ? null : div(root, "color:var(--silver);white-space:pre;width:max-content;line-height:1.24;");
		if (upcoming) upcoming.className = "stellar-upcoming";
		const sparks = echo ? Array.from({ length: 12 }, (_, i) => {
			const trail = div(box, `left:0;top:0;width:0;height:1px;color:var(--${i % 3 ? "gold" : "silver"});`);
			trail.className = "stellar-spark";
			div(trail, `right:0;top:50%;translate:50% -50%;width:${i % 3 ? .16 : .24}em;aspect-ratio:1;background:currentColor;clip-path:polygon(0 50%,40% 40%,50% 0,60% 40%,100% 50%,60% 60%,50% 100%,40% 60%);`);
			return {
				spark: trail,
				tail: trailTail(trail, "currentColor")
			};
		}) : [];
		let metrics, lineHeight, advance, waiting, boarding, lanes, cut, horizon, handoff;
		function layout(frame, size, display, preview, still, previewStart = 0) {
			const { current, next } = frame;
			const { width: w, height: h, narrow, scale } = size;
			const font = Math.max(9, Math.min(76 * scale * display.lyricsFontScale, h * .18));
			lineHeight = font * 1.24;
			const gap = 14 * scale;
			let left = w * (narrow ? .08 : .21);
			let width = w * (narrow ? .84 : .68);
			Object.assign(box.style, {
				width: `${width}px`,
				left: `${left}px`,
				fontSize: `${font}px`,
				lineHeight: `${lineHeight}px`
			});
			box.style.display = current && display.showText ? "block" : "none";
			if (upcoming) upcoming.style.display = "none";
			metrics = null;
			waiting = boarding = null;
			const text = current && display.showText ? current.line.fullText : "";
			first.reset(text, scale);
			if (text && first.base.offsetWidth && first.base.firstChild) metrics = measure(first.base, current, width, lineHeight);
			const expanded = !narrow && metrics?.height > h * .66;
			if (expanded) {
				left = w * .08;
				width = w * .84;
				Object.assign(box.style, {
					width: `${width}px`,
					left: `${left}px`
				});
				metrics = measure(first.base, current, width, lineHeight);
			}
			const height = metrics?.height ?? lineHeight;
			const multiline = height > lineHeight * 1.1;
			const row = metrics?.lines[0];
			const fly = !still && !frame.rapid && metrics?.lines.length === 1 && !multiline;
			cut = fly && !narrow ? divide(metrics, text, w) : void 0;
			const split = cut !== void 0;
			const top = Math.max(h * .035, Math.min(h * (split ? .49 : narrow ? .42 : .385) - lineHeight / 2, h * .57 - height - gap));
			box.style.top = `${top}px`;
			box.style.height = `${height}px`;
			advance = multiline ? -lineHeight * .06 : gap;
			second.reset(split ? text : "", scale);
			second.group.style.display = split ? "block" : "none";
			if (split) {
				first.group.style.clipPath = `inset(-1em calc(100% - ${cut}px) -1em -1em)`;
				second.group.style.clipPath = `inset(-1em -1em -1em ${cut}px)`;
				lanes = [{
					...first,
					side: -1,
					x: w * .445 - left - cut,
					y: 0
				}, {
					...second,
					side: 1,
					x: w * .555 - left - cut,
					y: h * .052
				}];
			} else {
				const center = row && !multiline ? Math.max(0, w * .5 - left - row.x - row.width / 2) : 0;
				lanes = [{
					...first,
					side: 0,
					x: center,
					y: 0
				}];
			}
			for (const lane of lanes) {
				lane.group.style.transformOrigin = `${split ? cut : (row?.width ?? width) / 2}px 50%`;
				lane.drift = fly ? Math.min(w * .023, font * .7) : 0;
			}
			handoff = fly && next ? 1 - clamp((next.start - current.end) / .5) : 0;
			if (echo) {
				horizon = {
					x: w / 2 - left,
					y: h * (narrow ? .56 : .455) - top - height / 2,
					arc: Math.min(top * .64, lineHeight * 1.65, narrow ? h * .085 : Infinity)
				};
				for (const lane of lanes) {
					const origin = lane.side ? cut : (row?.width ?? width) / 2;
					lane.toCenter = horizon.x - origin - lane.x;
				}
			}
			const previewY = h * (narrow ? .54 : .665);
			const limit = w * (narrow ? .84 : .59);
			function platform(songRow) {
				const side = narrow ? 0 : songRow.index % 2 ? 1 : -1;
				return {
					side,
					x: w * (.5 + side * .19),
					y: previewY - lineHeight * .38
				};
			}
			if (upcoming && preview && display.showText && next && !next.line.fullText.includes("\n")) {
				upcoming.textContent = next.line.fullText;
				Object.assign(upcoming.style, {
					display: "block",
					fontSize: `${font}px`
				});
				if (upcoming.offsetWidth <= limit) {
					waiting = platform(next);
					upcoming.style.left = `${waiting.x}px`;
					upcoming.style.top = `${previewY}px`;
					waiting.since = previewStart;
				} else upcoming.style.display = "none";
			}
			if (preview && !still && row && !multiline && row.width <= limit && current.start > 0 && !text.includes("\n")) {
				boarding = platform(current);
				for (const lane of lanes) {
					const origin = split ? cut : row.width / 2;
					lane.startX = boarding.x - left - origin + (origin - row.x - row.width / 2) * .56;
					lane.startY = boarding.y - top - height / 2;
				}
			}
			const pad = 24 * scale;
			return {
				x: left - pad,
				y: Math.min(top - pad, h * .32),
				right: left + width + pad,
				bottom: Math.max(h * .6, (waiting ? previewY + lineHeight * .28 : top + height + gap) + pad),
				ticketSpace: expanded ? 0 : narrow ? Math.min(top - pad, h * .26) : h,
				split,
				multiline
			};
		}
		function paint(frame, t, fx, still, exit = 0, clearance = 0) {
			const move = !still && !frame.rapid;
			const enter = !echo && !still && frame.current ? 1 - smooth$1(frame.elapsed / Math.min(.56, (frame.current.end - frame.current.start) * .42)) : 0;
			const liftOff = handoff ? handoff * smooth$1(1 - (frame.current.end - t) / .48) : 0;
			if (waiting) {
				const span = Math.max(.01, frame.next.start - waiting.since);
				const slide = still ? 1 : smooth$1((t - waiting.since) / Math.min(.72, span * .55));
				const approach = still ? 0 : smooth$1(1 - (frame.next.start - t) / Math.min(.52, span * .45));
				const offset = (1 - slide) * .66 - approach * .38;
				upcoming.style.transform = `translate(-50%,-50%) translate(${waiting.side * (1 - slide) * 1.25}em,${offset * lineHeight}px) scale(${.52 + .04 * approach})`;
				upcoming.style.opacity = String(slide * (.73 + .27 * approach) * (1 - fx.charge * .7 * (1 - approach)));
				upcoming.style.color = `color-mix(in srgb,var(--ink) ${approach * 100}%,var(--silver))`;
			}
			if (!metrics?.lines.length || !frame.current) return;
			const { unit, fraction } = progress(frame.current, t);
			const parts = metrics.words[unit];
			const timed = !!parts?.length;
			const p = position(timed ? parts : metrics.lines, fraction);
			if (!p) return;
			const y = p.y, bottom = y + lineHeight;
			const tip = `${p.tip}px`;
			const beat = move && fraction < 1 ? Math.sin(Math.PI * fraction) ** 2 : 0;
			const duration = timed ? frame.current.units[unit].end - frame.current.units[unit].start : 0;
			const lift = timed && parts.length === 1 && metrics.lines.length === 1 ? beat * clamp(duration / .35) : 0;
			const phase = move ? clamp(frame.elapsed / (frame.current.end - frame.current.start)) : 0;
			const cursor = timed ? p.x : p.tip;
			const flight = Math.max(exit, clearance * .75);
			const depth = flight * flight * (2 - flight);
			const arc = echo ? horizon.arc * Math.sin(Math.PI * flight) : 0;
			const fade = Math.max(clearance, smooth$1((exit - .2) / .8));
			for (const lane of lanes) {
				const { group, line, sung, voice, glow, comet, flare, tail, side, drift } = lane;
				const active = !side || (side < 0 ? cursor < cut : cursor >= cut);
				const x = lane.x + side * drift * (1 - phase) + (echo ? lane.toCenter * depth : 0);
				const sway = Math.sin(fx.travel * 1.6 + side);
				const rise = drift * (phase + .32 * sway) + lineHeight * .62 * liftOff;
				const yOffset = (lane.y - rise) * (1 - depth) + (echo ? horizon.y * depth - arc * (1 - side * .1) : 0);
				const tilt = side * (sway * .85 - exit * 7) * (1 - enter);
				const scale = (drift ? 1 - phase * .046 : 1) * (1 - depth * .96);
				const tx = boarding ? x + (lane.startX - x) * enter : x;
				const ty = boarding ? yOffset + (lane.startY - yOffset) * enter : yOffset + lineHeight * .55 * enter;
				const zoom = scale + ((boarding ? .56 : .94) - scale) * enter;
				group.style.transform = `translate(${tx}px,${ty}px) rotate(${tilt}deg) scale(${zoom})`;
				group.style.opacity = String((boarding ? 1 : Math.max(.32, 1 - enter)) * (1 - fade));
				sung.style.clipPath = metrics.lines.length === 1 ? `inset(0 calc(100% - ${tip}) 0 0)` : `polygon(0 0,100% 0,100% ${y}px,${tip} ${y}px,${tip} ${bottom}px,0 ${bottom}px)`;
				voice.style.display = lift && active ? "block" : "none";
				if (lift && active) {
					const a = `${p.x}px`, b = `${p.x + p.width}px`;
					line.style.clipPath = `polygon(0 0,${a} 0,${a} 100%,${b} 100%,${b} 0,100% 0,100% 100%,0 100%)`;
					voice.style.clipPath = `inset(0 calc(100% - ${b}) 0 ${a})`;
					voice.style.transform = `translateY(${-lift * .12}em) skewX(${-lift * 3}deg)`;
					glow.style.clipPath = sung.style.clipPath;
				} else line.style.clipPath = "none";
				comet.style.display = active ? "block" : "none";
				if (active) {
					comet.style.opacity = String((1 - smooth$1(exit * 3)) * (1 - enter));
					flare.style.transform = `scale(${.8 + beat * .5 + fx.light * .25})`;
					tail.style.transform = `scaleX(${p.tip / 100})`;
					comet.style.transform = `translate(${tip},${bottom + advance}px)`;
				}
			}
			for (let i = 0; i < sparks.length; i++) {
				const { spark, tail } = sparks[i];
				const u = clamp((exit - .16 - i * 7 % 12 * .026) / .55);
				const intensity = Math.sin(Math.PI * u);
				spark.style.opacity = String(intensity);
				if (!u || u === 1) continue;
				const lane = lanes[i % lanes.length];
				const row = metrics.lines[0];
				const from = lane.side > 0 ? cut : row.x;
				const to = lane.side < 0 ? cut : row.x + row.width;
				const dx = lane.x + from + (to - from) * ((i * 5 % 12 + .5) / 12) - horizon.x;
				const dy = lane.y - horizon.y - horizon.arc * (.65 + i % 5 * .12);
				const x = horizon.x + dx * (1 - u);
				const y = horizon.y + lineHeight / 2 + dy * (1 - u) - intensity * horizon.arc * .46;
				const angle = Math.atan2(-dy - Math.cos(Math.PI * u) * Math.PI * horizon.arc * .46, -dx);
				tail.style.transform = `scaleX(${lineHeight * (.26 + intensity * .52) / 100})`;
				spark.style.transform = `translate(${x}px,${y}px) rotate(${angle}rad)`;
			}
		}
		return {
			layout,
			paint,
			box
		};
	}

// src/components/visualizer/workshop/thirdBatch/upstream/stellar-stub/src/ticket.mjs
	function svg(parent, tag, attrs) {
		const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
		for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
		parent.append(node);
		return node;
	}
	const brass = "var(--gold)";
	const aqua = "var(--aqua)";
	const number = (n) => String(n).padStart(2, "0");
	let nextTicket = 0;
	function clockFace(panel) {
		const face = svg(panel, "g", {
			transform: "translate(105 275)",
			opacity: 0
		});
		svg(face, "path", {
			d: "M0 -88A88 88 0 0 0 0 88M0 -62A62 62 0 0 0 0 62M0 -64V64",
			opacity: .7
		});
		for (let i = 0; i <= 24; i++) svg(face, "path", {
			d: i % 4 ? "M0 -87v4" : "M0 -88v8",
			transform: `rotate(${-7.5 * i})`
		});
		const hand = svg(face, "path", {
			d: "M0 10L-2 -48L0 -68L2 -48Z",
			fill: "#ffb57a"
		});
		svg(face, "path", {
			d: "M0 -6L6 0L0 6L-6 0Z",
			fill: "#ffb57a"
		});
		return {
			face,
			hand
		};
	}
	function cloudPath(start, y0, y1) {
		const mid = (y0 + y1) / 2;
		return `M${start} ${y0}Q28 ${y0} 33 ${mid - 17}
    c-18 -1 -18 23 -3 23c12 0 12 -14 4 -14c-5 0 -6 6 -2 7
    M33 ${mid - 17}c4 -19 35 -12 27 6c-5 12 -22 5 -15 -3c3 -3 8 0 5 3
    M30 ${mid + 6}c-2 16 20 19 24 6c4 -12 -13 -14 -12 -4c0 4 6 5 6 1
    M39 ${mid + 18}Q20 ${y1} 62 ${y1}`;
	}
	function createTicket(root, rows) {
		const paper = svg(root, "svg", {
			"aria-hidden": true,
			fill: "none",
			stroke: brass,
			"stroke-width": 1.5
		});
		paper.style.cssText = "position:absolute;overflow:visible;will-change:transform;--gold:#ffe3a1;--aqua:#8af8f2;--silver:#fff0c8;filter:drop-shadow(0 6px 10px #080c2340);";
		const id = `reunion-corner-${++nextTicket}`;
		const clip = svg(svg(paper, "defs", {}), "clipPath", { id });
		const edge = "M0 -30Q-4 -6 -34 0";
		const mask = svg(clip, "path", { d: `${edge}V20H-400V-850H40V-30Z` });
		const gilt = "#d6c4a1", enamel = "#1a3947", ribbon = "#397d80";
		const panel = svg(paper, "g", {});
		const trim = svg(panel, "g", { "clip-path": `url(#${id})` });
		svg(trim, "path", {
			d: "M-24 11L-14 1H57a19 19 0 0 0 38 0H166L176 11V106a12 12 0 0 0 0 24V414a12 12 0 0 0 0 24V475L166 485H95a19 19 0 0 0-38 0H-14L-24 475V438a12 12 0 0 0 0-24V130a12 12 0 0 0 0-24Z",
			fill: gilt,
			"stroke-width": 3
		});
		svg(trim, "path", {
			d: "M-18 14L-10 7H51Q57 28 76 28T101 7H162L170 14V101L158 111H-6L-18 101Z",
			fill: ribbon
		});
		svg(trim, "path", {
			d: "M-16 138L-3 125H155L168 138V405L155 419H-3L-16 405Z",
			fill: enamel
		});
		svg(trim, "path", {
			d: "M-9 144L3 132H149L161 144V400L149 412H3L-9 400Z",
			opacity: .74
		});
		svg(trim, "path", {
			d: "M-10 118H162M-10 426H162",
			stroke: "#925241",
			"stroke-dasharray": "4 4"
		});
		for (const mirror of ["", "translate(152) scale(-1 1)"]) {
			const side = svg(trim, "g", { transform: mirror });
			svg(side, "path", {
				d: "M0 22H48V24H0ZM0 32H36V35H0ZM1 44H24V47H1Z",
				fill: gilt,
				stroke: "none"
			});
			svg(side, "path", {
				d: "M1 83H40M11 77H33M12 89H30M9 155V247M9 296V389M3 271L9 254L15 271L9 288Z",
				fill: gilt
			});
			svg(side, "path", {
				d: "M-17 442L-5 434H14V478H-9L-17 470Z",
				fill: ribbon
			});
		}
		svg(trim, "path", {
			d: "M67 47a9 9 0 1 0 18 0a9 9 0 1 0 -18 0m-6 15h30",
			fill: "none",
			stroke: "#fff9ce",
			"stroke-width": 2
		});
		for (let i = 0; i < 38; i++) svg(trim, "path", {
			d: `M${23 + i * 2.85} 438v17`,
			stroke: "#533541",
			"stroke-width": [
				1,
				2.4,
				1.6,
				.6,
				2
			][i % 5]
		});
		const serial = svg(trim, "text", {
			x: 76,
			y: 83,
			"dominant-baseline": "central",
			"text-anchor": "middle",
			"font-family": "Georgia,serif",
			"font-size": 46,
			"font-weight": 600,
			fill: "#fff6d2",
			stroke: "none"
		});
		const corner = svg(trim, "g", { stroke: "none" });
		svg(corner, "path", {
			d: `${edge}Q-18 -8 -27 -23Q-9 -17 0 -30Z`,
			fill: "#582c36",
			opacity: .27
		});
		svg(corner, "path", {
			d: `${edge}Q-17 -6 -22 -19Q-7 -15 0 -30Z`,
			fill: "#f6dfb2"
		});
		const track = svg(trim, "path", {
			stroke: "var(--silver)",
			opacity: .52,
			"stroke-width": 1
		});
		const chart = svg(panel, "path", {
			stroke: "var(--silver)",
			opacity: .65
		});
		const arc = svg(panel, "path", {
			stroke: aqua,
			"stroke-width": 2.7,
			"stroke-linecap": "round",
			pathLength: 1,
			"stroke-dasharray": 1
		});
		const holes = svg(panel, "g", {});
		const oldNumber = svg(panel, "text", {
			x: 110,
			y: 139,
			"text-anchor": "middle",
			"font-size": 16,
			stroke: "none",
			fill: aqua
		});
		let narrow, limit, previous, pins, rings, lingering, clock, twinkling = false;
		let curlSteps, lastLift;
		function layout(size, space) {
			narrow = size.narrow;
			limit = narrow ? 5 : 8;
			const { width: w, height: h } = size;
			const s = narrow ? Math.min(w * .68 / 486, space * .72 / 202, h * .16 / 202) : Math.min(w * .112 / 202, h * .48 / 486);
			const width = s * (narrow ? 486 : 202), height = s * (narrow ? 202 : 486);
			curlSteps = Math.max(1, Math.ceil(34 * s * (window.devicePixelRatio || 1) * 2));
			paper.setAttribute("viewBox", narrow ? "0 0 486 202" : "-25 0 202 486");
			panel.setAttribute("transform", narrow ? "translate(0 177) rotate(-90)" : "");
			paper.style.transformOrigin = narrow ? "8% 50%" : "50% 7%";
			serial.setAttribute("transform", narrow ? "translate(0 -3) rotate(90 76 83)" : "");
			oldNumber.setAttribute("transform", narrow ? "rotate(90 110 139)" : "");
			Object.assign(paper.style, {
				width: `${width}px`,
				height: `${height}px`,
				left: `${narrow ? w * .08 : w * .11 - width / 2}px`,
				top: `${narrow ? space - height - h * .04 : h * .475 - height / 2}px`,
				display: rows.length && space > 0 && s > .14 ? "block" : "none"
			});
			track.setAttribute("d", Array.from({ length: limit }, (_, i) => `M27 ${slot(i)}h8M117 ${slot(i)}h8`).join(""));
			previous = null;
		}
		const slot = (i) => 151 + 248 * i / (limit - 1);
		function rebuild(frame, link, cloud) {
			holes.replaceChildren();
			if (clock) clock.unfold = void 0;
			arc.removeAttribute("transform");
			const { count, current } = frame;
			const last = current ? count : count - 1;
			const first = Math.max(0, last - limit + 1);
			const lastSung = rows[count - 1];
			lingering = !cloud && link && current && current.old === void 0 && lastSung?.old !== void 0 && current.start === lastSung.end && lastSung.old >= first;
			const old = link ? lingering ? lastSung.old : current?.old : void 0;
			const offscreen = old !== void 0 && old < first;
			serial.textContent = last >= 0 ? number(last + 1) : "";
			oldNumber.textContent = offscreen ? number(old + 1) : "";
			serial.setAttribute("font-size", narrow ? last >= 99 ? 23 : 32 : last >= 99 ? 34 : 46);
			const points = [];
			pins = [];
			rings = svg(holes, "g", {
				stroke: aqua,
				"stroke-width": 1.6
			});
			for (let i = first; i <= last; i++) {
				const y = slot(i - first), active = i === count;
				points.push(`76 ${y}`);
				const circle = svg(holes, "circle", {
					cx: 76,
					cy: y,
					r: active ? 9 : 6.5,
					stroke: brass,
					"stroke-width": active ? 2.6 : 1,
					fill: active ? "none" : brass
				});
				if (active || i === old && !lingering) circle.style.filter = "drop-shadow(0 0 5px var(--gold))";
				pins.push(circle);
				if (old !== void 0 && (i === (lingering ? count - 1 : count) || i === old)) svg(rings, "circle", {
					cx: 76,
					cy: y,
					r: 14
				});
			}
			chart.setAttribute("d", points.length > 1 ? `M${points.join("L")}` : "");
			if (old === void 0) {
				arc.setAttribute("d", "");
				return;
			}
			const y0 = offscreen ? 131 : slot(old - first), y1 = slot(last - first - Number(lingering));
			if (offscreen) svg(rings, "circle", {
				cx: 76,
				cy: y0,
				r: 5,
				fill: brass
			});
			const start = offscreen ? 70 : 62;
			arc.setAttribute("d", cloud ? cloudPath(start, y0, y1) : `M${start} ${y0}C16 ${y0} 16 ${y1} 62 ${y1}`);
		}
		function paint(frame, t, fx, link, still, world) {
			if (paper.style.display === "none") return;
			const { count, current, next, elapsed, rapid } = frame;
			const cloud = world === "cloud-harbor";
			const key = `${count}:${!!current}:${link}:${world}:${still}:${still && fx.finale}`;
			if (previous !== key) {
				rebuild(frame, link, cloud);
				previous = key;
			} else if (still) return;
			const intro = !still && !count && !current && next?.start >= 1 ? clamp(t / .75) : 1;
			const out = 1 - clamp((fx.finale - .32) / .3);
			const gap = next && !current && count ? next.start - rows[count - 1].end : 0;
			const dial = world === "clock-city" && !still && gap >= 1.5;
			const stars = !dial && !still && !current && count ? clamp((elapsed - 1.5) / .6) : 0;
			paper.style.opacity = String(intro * out);
			const wind = fx.travel;
			const angle = .32 * Math.sin(wind * 1.8);
			paper.style.transform = still ? "none" : `translateX(${(intro - 1) * 24}%) rotate(${angle}deg)`;
			const lift = .88 + .14 * Math.sin(wind * 2.5) + .06 * Math.sin(wind * 4.1) + fx.burst * .12;
			const step = still ? .8 : Math.round(lift * curlSteps) / curlSteps;
			if (step !== lastLift) {
				const curl = `translate(176 485) scale(${step})`;
				mask.setAttribute("transform", curl);
				corner.setAttribute("transform", curl);
				lastLift = step;
			}
			trim.style.opacity = String(1 - stars * clamp(fx.finale / .32));
			chart.style.opacity = String(stars * .75);
			if (lingering) {
				arc.style.strokeDashoffset = "0";
				arc.style.opacity = rings.style.opacity = String(still || rapid ? 0 : 1 - clamp(elapsed / .45));
			} else if (link && current?.old !== void 0) {
				const move = !still && !rapid;
				const span = current.end - current.start;
				const fold = cloud && move ? clamp(1 - (current.end - t) / Math.min(.55, span * .3)) ** 2 : 0;
				if (fold) arc.setAttribute("transform", `translate(${12 * fold} 0) scale(${1 - fold} 1)`);
				else arc.removeAttribute("transform");
				arc.style.opacity = String(1 - fold);
				rings.style.opacity = String((move ? clamp(elapsed / .12) : 1) * (1 - fold));
				const draw = cloud ? Math.min(1.08, span * .5) : .3;
				arc.style.strokeDashoffset = String(move ? 1 - clamp((elapsed - .12) / draw) : 0);
			}
			if (dial) {
				clock ??= clockFace(panel);
				const unfold = 1 - (1 - clamp(elapsed / .72)) ** 3;
				clock.hand.setAttribute("transform", `rotate(${-180 * clamp(elapsed / gap)})`);
				if (clock.unfold !== unfold) {
					clock.unfold = unfold;
					clock.face.setAttribute("opacity", String(unfold));
					track.style.opacity = String(.52 * (1 - unfold));
					pins.forEach((pin, i) => {
						const a = pins.length === 1 ? Math.PI / 2 : Math.PI * i / (pins.length - 1);
						pin.setAttribute("cx", String(76 + (29 - 74 * Math.sin(a)) * unfold));
						pin.setAttribute("cy", String(slot(i) * (1 - unfold) + (275 - 74 * Math.cos(a)) * unfold));
					});
				}
			} else if (clock) {
				clock.face.remove();
				clock = null;
				track.style.opacity = "";
			}
			if (!stars && !twinkling) return;
			twinkling = stars > 0;
			pins.forEach((pin, i) => {
				const twinkle = stars * (.5 + .5 * Math.cos((elapsed - 1.5 - i * .25) * 4));
				pin.style.opacity = String(1 - .4 * stars + .4 * twinkle);
			});
		}
		return {
			layout,
			paint
		};
	}

// src/components/visualizer/workshop/thirdBatch/upstream/stellar-stub/src/scene/panorama.mjs
	function layer() {
		const canvas = document.createElement("canvas");
		canvas.width = 1600;
		canvas.height = 600;
		const p = canvas.getContext("2d");
		p.scale(2, 2);
		return p;
	}
	function halo(p, x, y, radius, color) {
		const gradient = p.createRadialGradient(x, y, 0, x, y, radius);
		gradient.addColorStop(0, color);
		gradient.addColorStop(1, color.slice(0, 7) + "00");
		p.fillStyle = gradient;
		p.fillRect(x - radius, y - radius, radius * 2, radius * 2);
	}
	function polygon(p, color, ...points) {
		p.fillStyle = color;
		p.beginPath();
		for (let i = 0; i < points.length; i += 2) p.lineTo(points[i], points[i + 1]);
		p.fill();
	}
	function disk(p, x, y, r, color) {
		p.fillStyle = color;
		p.beginPath();
		p.arc(x, y, r, 0, Math.PI * 2);
		p.fill();
	}
	function finish(p) {
		p.globalCompositeOperation = "destination-in";
		const vertical = p.createLinearGradient(0, 0, 0, 300);
		for (const [at, alpha] of [
			[0, 0],
			[.1, 1],
			[.62, 1],
			[.76, .47],
			[.93, 0]
		]) vertical.addColorStop(at, `rgba(0,0,0,${alpha})`);
		p.fillStyle = vertical;
		p.fillRect(0, 0, 800, 300);
		const edge = p.createLinearGradient(0, 0, 800, 0);
		edge.addColorStop(0, "transparent");
		edge.addColorStop(.3, "#000");
		edge.addColorStop(.83, "#000");
		edge.addColorStop(1, "transparent");
		p.fillStyle = edge;
		p.fillRect(0, 0, 800, 300);
		return p.canvas;
	}
	function paintPanorama(p, world, size, frost = 0) {
		const { width: w, height: h, narrow } = size;
		const top = h * .028;
		const width = Math.min(w * (narrow ? .99 : .72), h * (narrow ? .53 : .835));
		if (width <= 0) return;
		const left = w * (narrow ? .5 : .68) - width * .5;
		p.globalAlpha = .95 - frost * .22;
		p.drawImage(world.city, left, top, width, width * .375);
		if (world.lights) {
			p.globalAlpha = 1 - frost * .92;
			p.drawImage(world.lights, left, top, width, width * .375);
		}
	}

// src/components/visualizer/workshop/thirdBatch/upstream/stellar-stub/src/scene/neutralWorlds.mjs
	const TAU = Math.PI * 2;
	const smooth = (x) => {
		x = clamp(x);
		return x * x * (3 - 2 * x);
	};
	const rand = (i) => (Math.imul(i + 31, 1664525) + 1013904223 >>> 0) / 4294967296;
	function frostAt(rows, frame, time) {
		const previous = rows[frame.count - 1];
		if (!previous || !frame.current && !frame.next) return 0;
		const gap = Math.max(0, (frame.current?.start ?? time) - previous.end);
		const thaw = frame.current ? smooth(frame.elapsed / Math.max(.05, Math.min(.85, frame.current.end - frame.current.start))) : 0;
		return smooth(gap / 1.35) * (1 - thaw);
	}
	function paintFrost(p, s, frost, day) {
		p.save();
		p.strokeStyle = day ? "#7eabbc" : "#bfeaff";
		p.globalAlpha = .55 * frost;
		p.lineWidth = Math.max(.65, s.scale * .8);
		for (const x of [s.width * .07, s.width * .93]) for (let i = 0; i < 9; i++) {
			const y = s.height * (.1 + i * .1), side = x < s.width / 2 ? 1 : -1, len = Math.min(s.width, s.height) * (.04 + rand(i) * .05) * frost;
			p.beginPath();
			p.moveTo(x, y);
			p.lineTo(x + side * len, y + len * .5);
			for (let j = 1; j <= 3; j++) {
				const u = j / 4, px = x + side * len * u, py = y + len * .5 * u;
				p.moveTo(px, py);
				p.lineTo(px + side * len * .15, py - len * .15);
				p.moveTo(px, py);
				p.lineTo(px, py + len * .18);
			}
			p.stroke();
		}
		p.restore();
	}
	function snowBank(ctx, y, shade) {
		ctx.fillStyle = shade;
		ctx.beginPath();
		ctx.moveTo(0, 300);
		ctx.lineTo(0, y);
		for (let i = 0; i <= 8; i++) {
			const x = i * 100;
			ctx.quadraticCurveTo(x + 30, y - 13 * Math.sin(i * 1.7), x + 100, y + 10 * Math.cos(i * 2));
		}
		ctx.lineTo(800, 300);
		ctx.fill();
	}
	function snowStation(day) {
		const city = layer(), lights = layer();
		const moon = day ? "#fff8df" : "#d2efff";
		halo(city, 150, 82, 110, day ? "#91c2d9" : "#7aafd799");
		disk(city, 150, 82, 32, moon);
		for (let i = 0; i < 5; i++) {
			const x = i * 190 - 80, y = 170 + Math.sin(i * 1.8) * 21;
			polygon(city, day ? "#8fb2c2" : "#314e67", x, y + 30, x + 80, y - 39, x + 160, y + 30, x + 160, 220, x, 220);
		}
		snowBank(city, 208, day ? "#d1e5e9" : "#496b82");
		snowBank(city, 239, day ? "#eff7f3" : "#7595a9");
		city.save();
		city.translate(405, 150);
		city.fillStyle = day ? "#597d8d" : "#203d53";
		city.fillRect(-138, 0, 276, 71);
		city.beginPath();
		city.ellipse(0, 0, 139, 53, 0, Math.PI, TAU);
		city.fill();
		city.strokeStyle = moon;
		city.lineWidth = 4;
		city.beginPath();
		city.ellipse(0, 0, 133, 47, 0, Math.PI, TAU);
		city.stroke();
		city.fillStyle = day ? "#638996" : "#142c41";
		city.fillRect(-149, 67, 298, 11);
		for (let i = 0; i < 11; i++) {
			const x = -116 + i * 23;
			city.fillRect(x, 20, 16, 30);
			lights.fillStyle = "#ffce91";
			lights.fillRect(405 + x + 3, 173, 10, 24);
		}
		city.restore();
		lights.globalAlpha = .45;
		halo(lights, 405, 187, 85, "#ffb277");
		return {
			city: finish(city),
			lights: finish(lights)
		};
	}
	function cloudHarbor(day) {
		const city = layer(), lights = layer();
		const mist = day ? "#c1ede9" : "#65aeb3";
		for (let i = 0; i < 12; i++) {
			const x = rand(i * 19) * 780, y = 64 + rand(i * 31 + 2) * 181;
			halo(city, x, y, 38 + rand(i * 9 + 5) * 44, day ? "#8ad6da77" : "#3d9cbd55");
		}
		for (let j = 0; j < 3; j++) {
			const x = 174 + j * 230, y = 120 + j % 2 * 43;
			city.strokeStyle = day ? "#3d9b9b" : "#75cfcd";
			city.lineWidth = 2;
			city.beginPath();
			city.ellipse(x, y, 65, 21, -.12, 0, TAU);
			city.stroke();
			polygon(city, day ? "#a2cece" : "#2b6575", x - 85, y + 22, x + 85, y + 12, x + 48, y + 47, x - 40, y + 50);
			city.fillStyle = day ? "#609799" : "#1b485e";
			city.fillRect(x - 8, y - 64, 17, 85);
			city.strokeStyle = mist;
			city.beginPath();
			city.ellipse(x, y - 55, 22, 8, -.12, 0, TAU);
			city.stroke();
			halo(lights, x, y - 55, 38, "#b0fff1aa");
			disk(lights, x, y - 55, 5, "#c5fff8");
			for (let i = 0; i < 4; i++) {
				lights.fillStyle = "#c4f4e6";
				lights.fillRect(x - 47 + i * 28, y + 21, 13, 2);
			}
		}
		city.globalAlpha = .6;
		city.fillStyle = mist;
		city.fillRect(0, 235, 800, 10);
		return {
			city: finish(city),
			lights: finish(lights)
		};
	}
	function clockCity(day) {
		const city = layer(), lights = layer();
		const copper = day ? "#976b4b" : "#eabf84";
		halo(city, 580, 100, 150, day ? "#efc98d" : "#bd714c");
		city.strokeStyle = copper;
		city.lineWidth = 1.6;
		for (let k = 0; k < 3; k++) {
			city.beginPath();
			city.arc(580, 100, 40 + k * 14, 0, TAU);
			city.stroke();
		}
		city.save();
		city.translate(580, 100);
		for (let i = 0; i < 24; i++) {
			city.fillStyle = copper;
			city.fillRect(-.8, -67, 1.6, i % 2 ? 4 : 8);
			city.rotate(TAU / 24);
		}
		city.restore();
		for (let j = 0; j < 16; j++) {
			const x = j * 52, y = 145 + rand(j * 51) * 69, w = 24 + rand(j * 13) * 19;
			city.fillStyle = day ? "#b38168" : "#47344c";
			city.fillRect(x, y, w, 300 - y);
			city.fillStyle = day ? "#9d6d50" : "#523e59";
			city.fillRect(x + 5, y - 12, w - 10, 12);
			for (let s = 0; s < 6; s++) {
				lights.fillStyle = s % 3 ? "#efba88" : "#b2e8e1";
				lights.fillRect(x + 5 + s % 3 * 8, y + 7 + Math.floor(s / 3) * 11, 4, 5);
			}
		}
		lights.globalAlpha = .4;
		halo(lights, 580, 100, 95, "#ffc88d");
		city.strokeStyle = copper;
		city.lineWidth = 3;
		city.beginPath();
		city.moveTo(580, 100);
		city.lineTo(554, 72);
		city.moveTo(580, 100);
		city.lineTo(615, 111);
		city.stroke();
		return {
			city: finish(city),
			lights: finish(lights)
		};
	}

// src/components/visualizer/workshop/thirdBatch/upstream/stellar-stub/src/scene/journey.mjs
	const tau = 2 * Math.PI;
	function globes(p, size, fx, colors) {
		const { width: w, height: h, narrow } = size;
		const r = Math.min(w, h);
		function globe(x, y, radius, tilt, phase) {
			const angle = phase + fx.travel * .13;
			p.save();
			p.translate(w * x + radius * .28 * Math.sin(angle), h * y + radius * .19 * Math.cos(angle));
			p.rotate(tilt + Math.sin(angle) * .12);
			function ellipse(rx, ry, cy = 0) {
				p.beginPath();
				p.ellipse(0, cy, rx, ry, 0, 0, tau);
				p.stroke();
			}
			p.lineWidth = Math.max(.75, r / 820);
			p.strokeStyle = colors.silver;
			p.globalAlpha = .65;
			ellipse(radius, radius);
			for (let i = 0; i < 6; i++) {
				const a = angle + i * tau / 6;
				p.globalAlpha = .25 + Math.cos(a) * .13;
				p.beginPath();
				p.ellipse(0, 0, radius * Math.abs(Math.sin(a)), radius, 0, Math.sin(a) < 0 ? tau / 4 : -tau / 4, Math.sin(a) < 0 ? tau * .75 : tau / 4);
				p.stroke();
			}
			p.globalAlpha = .32;
			for (let i = -2; i <= 2; i++) {
				const v = i * .34;
				const width = radius * Math.sqrt(1 - v * v);
				ellipse(width, width * .12, radius * v);
			}
			p.strokeStyle = colors.gold;
			p.globalAlpha = .63;
			ellipse(radius * 1.67, radius * .26);
			p.globalAlpha = .93;
			disk(p, Math.cos(angle * 2) * radius * 1.67, Math.sin(angle * 2) * radius * .26, radius * .073, colors.gold);
			p.restore();
		}
		if (!narrow) globe(.286, .245, r * .061, -.46, 2);
		globe(narrow ? .83 : .838, .792, r * .076, .39, 4);
		globe(narrow ? .15 : .216, .839, r * .043, -.68, 1);
	}
	function journey(p, size, fx, colors) {
		const { width: w, height: h, narrow } = size;
		const { light, finale } = fx;
		const depart = Math.min(1, finale / .72);
		const rush = depart * depart;
		const travel = fx.travel + 2.6 * rush * (3 - 2 * depart);
		const burst = Math.max(fx.burst, Math.sin(Math.PI * rush));
		const horizon = h * (narrow ? .56 : .455);
		const gauge = Math.min(w * .085, h * .116);
		const bend = gauge * (.39 * Math.sin(travel * .32) + .13 * Math.sin(travel * .76));
		const x = (z, side = 0) => w / 2 + bend * Math.sin(z * 5) + side * gauge * z;
		const y = (z) => horizon + (h - horizon) * z;
		const s = Math.max(.7, gauge / 84);
		const gold = colors.day ? "#a56415" : "#ffdc92";
		const ice = colors.day ? "#3260a6" : "#9edbff";
		p.save();
		p.globalAlpha = .56 + burst * .38;
		halo(p, w / 2, horizon, gauge * 1.4, colors.day ? "#4e92cb80" : "#77caff88");
		halo(p, w / 2, horizon, gauge * .42, "#ffddaacc");
		function rail(side, start, end) {
			const steps = Math.max(1, Math.ceil((end - start) * 32));
			p.beginPath();
			for (let i = 0; i <= steps; i++) {
				const z = start + (end - start) * i / steps;
				p.lineTo(x(z, side), y(z));
			}
		}
		function stroke(color, width, opacity) {
			p.strokeStyle = color;
			p.lineWidth = width * s;
			p.globalAlpha = opacity;
			p.stroke();
		}
		const advance = travel * 5.4 - Math.floor(travel * 5.4);
		p.fillStyle = colors.silver;
		for (let i = 1; i <= 56; i++) {
			const z = 1 / (1 + (i - advance) * .145);
			p.globalAlpha = z * .64;
			p.fillRect(x(z, -1.27), y(z), gauge * z * 2.54, Math.max(.7, z * z * 5 * s));
		}
		for (const side of [-1, 1]) {
			rail(side, 0, 1);
			stroke(ice, 11, .12);
			stroke(colors.silver, 3, .88);
			rail(side * 1.07, 0, 1);
			stroke(gold, 1.2, .85);
			rail(side * 1.48, 0, 1);
			stroke(ice, 1, .38);
			for (let i = 0; i < 12; i++) {
				const v = ((travel * .27 + i * .618) % 1 + 1) % 1;
				const z = v * v;
				rail(side * (1.48 + i % 4 * .56), z, z * (1.12 + .36 * burst));
				stroke(i % 2 ? gold : ice, .7 + z, Math.sin(v * Math.PI) * .85);
			}
		}
		if (depart === 1) {
			p.restore();
			return;
		}
		const tail = (.61 + .012 * Math.sin(travel * 1.25)) * (1 - rush);
		const opacity = Math.min(1, (1 - rush) * 5);
		const depth = (i) => tail / (1 + i * .52);
		for (let i = 6; i >= 0; i--) {
			const a = depth(i + .96), b = depth(i);
			const u = a * gauge, v = b * gauge;
			const ax = x(a), bx = x(b), ay = y(a), by = y(b);
			p.globalAlpha = opacity;
			for (const side of [-1, 1]) {
				const xa = ax + side * u * 1.13, xb = bx + side * v * 1.13;
				polygon(p, "#1d3946", xa, ay, xb, by, xb, by - v * 1.83, xa, ay - u * 1.83);
				const wx = (t) => xa + (xb - xa) * t;
				const wy = (t, level) => ay + (by - ay) * t - (u + (v - u) * t) * level;
				p.beginPath();
				for (let j = 0; j < 6; j++) {
					const l = (j + .14) / 6, r = (j + .86) / 6;
					p.moveTo(wx(l), wy(l, 1.42));
					p.lineTo(wx(r), wy(r, 1.42));
					p.lineTo(wx(r), wy(r, .87));
					p.lineTo(wx(l), wy(l, .87));
				}
				p.fillStyle = "#ffdc92";
				p.fill();
			}
			p.strokeStyle = gold;
			p.lineWidth = s * (1 - rush);
			polygon(p, "#294e58", ax - u * 1.13, ay - u * 1.83, ax + u * 1.13, ay - u * 1.83, bx + v * 1.13, by - v * 1.83, bx - v * 1.13, by - v * 1.83);
			p.stroke();
			polygon(p, "#123039", ax - u * .69, ay - u * 1.83, ax + u * .69, ay - u * 1.83, bx + v * .69, by - v * 1.83, bx - v * .69, by - v * 1.83);
			p.strokeStyle = "#738aae";
			p.stroke();
			const roof = by - v * 1.83;
			p.fillStyle = "#415478";
			p.fillRect(bx - v * .49, roof - v * .28, v * .98, v * .16);
			p.fillStyle = "#f4c77a";
			p.fillRect(bx - v * .26, roof - v * .22, v * .52, v * .04);
		}
		p.translate(x(tail), y(tail));
		p.scale(gauge * tail / 50, gauge * tail / 50);
		p.lineWidth = 2;
		p.strokeStyle = "#f4c77a";
		function panel(left, top, width, height, radius, color) {
			p.beginPath();
			if (p.roundRect) p.roundRect(left, top, width, height, radius);
			else p.rect(left, top, width, height);
			p.fillStyle = color;
			p.fill();
			p.stroke();
		}
		panel(-55, -96, 110, 94, 13, "#23444e");
		panel(-48, -90, 96, 80, 10, "#37616a");
		panel(-18, -84, 36, 73, 5, "#132d36");
		panel(-12, -78, 24, 34, 9, "#ffe1a0");
		for (const side of [-1, 1]) {
			p.save();
			p.scale(side, 1);
			panel(25, -77, 16, 31, 4, "#ffcb80");
			p.fillStyle = "#d7e9df";
			p.fillRect(5, -32, 32, 2);
			p.fillRect(5, -26, 24, 2);
			disk(p, 40, -20, 5, "#ff695b");
			halo(p, 40, -20, 18 + light * 5, "#ff624ea0");
			p.restore();
		}
		p.strokeStyle = "#d7e9df";
		p.strokeRect(-6, -39, 12, 16);
		p.fillStyle = "#d7e9df";
		p.fillRect(-3, -36, 6, 2);
		p.fillRect(-3, -31, 6, 2);
		p.restore();
	}

// src/components/visualizer/workshop/thirdBatch/upstream/stellar-stub/src/scene/sky.mjs
	const panoramas = /* @__PURE__ */ new Map([
		["snow-city", snowStation],
		["cloud-harbor", cloudHarbor],
		["clock-city", clockCity]
	]);
	function starsFor(seed) {
		let value = 17;
		for (const c of seed ?? "reunion") value = Math.imul(value ^ c.charCodeAt(0), 16777619);
		const random = () => (value = Math.imul(value, 1664525) + 1013904223 >>> 0) / 4294967296;
		return Array.from({ length: 96 }, () => ({
			x: random(),
			y: random(),
			size: .5 + random() ** 3 * 2,
			speed: .006 + random() * .014,
			phase: random() * 6.28
		}));
	}
	function planet(day) {
		const sky = document.createElement("canvas");
		sky.width = 1440;
		sky.height = 880;
		const p = sky.getContext("2d");
		p.scale(2, 2);
		p.save();
		p.translate(435, 195);
		p.rotate(-.32);
		const light = day ? "#426ab3" : "#9edaff";
		const gold = day ? "#986236" : "#ffdf9f";
		function halo(x, y, r, color) {
			const gradient = p.createRadialGradient(x, y, 0, x, y, r);
			gradient.addColorStop(0, color);
			gradient.addColorStop(1, color + "00");
			p.fillStyle = gradient;
			p.fillRect(x - r, y - r, 2 * r, 2 * r);
		}
		p.globalAlpha = day ? .24 : .42;
		halo(0, 0, 220, light);
		function orbit(rx, ry, from, to, color, width, opacity) {
			p.beginPath();
			p.ellipse(0, 0, rx, ry, 0, from, to);
			p.lineWidth = width;
			p.strokeStyle = color;
			p.globalAlpha = opacity;
			p.stroke();
		}
		function rings(from) {
			for (const [radius, width, alpha] of [
				[
					141,
					1,
					.54
				],
				[
					153,
					9,
					.23
				],
				[
					165,
					10,
					.5
				],
				[
					173,
					2,
					.83
				],
				[
					181,
					1,
					.52
				],
				[
					204,
					.85,
					.65
				]
			]) orbit(radius, radius * .17, from, from + Math.PI, radius > 170 ? gold : light, width, alpha);
		}
		orbit(350, 117, 1.5, 5.5, gold, .8, .4);
		p.setLineDash([2, 6]);
		orbit(310, 99, 1.6, 5.8, light, 1, .65);
		p.setLineDash([]);
		rings(Math.PI);
		function sphere(x, y, r) {
			p.save();
			p.translate(x, y);
			p.beginPath();
			p.arc(0, 0, r, 0, Math.PI * 2);
			p.clip();
			const surface = p.createRadialGradient(r * .38, r * .46, 0, r * .38, r * .46, r * 1.6);
			const stops = day ? [
				"#9bafd0",
				"#7893b6",
				"#769dd1",
				"#aacdea",
				"#fff1d9"
			] : [
				"#101b37",
				"#192c51",
				"#375b98",
				"#75bce2",
				"#f8f1cc"
			];
			[
				0,
				.57,
				.83,
				.96,
				1
			].forEach((at, i) => surface.addColorStop(at, stops[i]));
			p.fillStyle = surface;
			p.globalAlpha = 1;
			p.fill();
			for (let i = 0; i < 54; i++) {
				const y = r * (i / 27 - 1);
				p.beginPath();
				p.moveTo(-r, y);
				p.quadraticCurveTo(0, y + .36 * r, r, y);
				p.globalAlpha = .035 + .05 * Math.cos(i * 2.9) ** 2;
				p.lineWidth = r * (i % 4 + 1) / 52;
				p.strokeStyle = i % 3 ? light : "#141730";
				p.stroke();
			}
			p.restore();
		}
		sphere(0, 0, 88);
		rings(0);
		sphere(-244, -61, 15);
		for (const a of [
			2.82,
			3.76,
			4.54
		]) {
			const x = 350 * Math.cos(a), y = 117 * Math.sin(a);
			p.globalAlpha = .55;
			halo(x, y, 12, gold);
			p.fillStyle = gold;
			p.fillRect(x - 2, y - 2, 4, 4);
		}
		p.restore();
		const fade = p.createLinearGradient(0, 280, 0, 352);
		fade.addColorStop(0, "#000");
		fade.addColorStop(1, "transparent");
		p.globalCompositeOperation = "destination-in";
		p.fillStyle = fade;
		p.fillRect(0, 0, 720, 440);
		return sky;
	}
	const course = [
		[.08, .14],
		[.16, .105],
		[.195, .185],
		[.27, .22],
		[.31, .15],
		[.38, .13]
	];
	function constellation(p, w, h, fx, colors) {
		p.save();
		p.translate(w * .012 * Math.sin(fx.travel * .16), 0);
		p.strokeStyle = colors.silver;
		p.globalAlpha = .29;
		p.beginPath();
		for (const [x, y] of course) p.lineTo(w * x, h * y);
		p.stroke();
		const r = Math.min(w, h) * .003;
		course.forEach(([x, y], i) => {
			p.save();
			p.translate(w * x, h * y);
			p.globalAlpha = .64 + .21 * Math.cos(i - fx.travel * 1.7);
			p.fillStyle = i === 3 ? colors.gold : colors.silver;
			if (i === 3) {
				p.beginPath();
				p.arc(0, 0, r * 4.3, 0, Math.PI * 2);
				p.stroke();
				for (let j = 0; j < 4; j++) {
					p.beginPath();
					p.moveTo(-r, 0);
					p.lineTo(0, -r * (j % 2 ? 5 : 8));
					p.lineTo(r, 0);
					p.fill();
					p.rotate(Math.PI / 2);
				}
			} else {
				p.rotate(Math.PI / 4);
				p.fillRect(-r, -r, r * 2, r * 2);
			}
			p.restore();
		});
		p.restore();
	}
	function createSky(root, seed, rows) {
		const stars = starsFor(seed);
		const glass = document.createElement("div");
		glass.style.cssText = "position:absolute;inset:2.8% 1.5%;border:1px solid var(--silver);border-radius:7% / 12%;box-shadow:0 0 0 5px var(--paper),0 0 0 6px var(--silver),inset 0 0 32px var(--paper);";
		for (const side of ["left", "right"]) {
			const ticks = document.createElement("div");
			ticks.style.cssText = `position:absolute;${side}:0;top:38%;height:24%;width:0.65%;background:repeating-linear-gradient(0deg,var(--gold) 0 1px,transparent 1px 8%);mask-image:linear-gradient(transparent,#000 40% 60%,transparent);`;
			glass.append(ticks);
		}
		const crown = document.createElement("div");
		crown.style.cssText = "position:absolute;left:30%;width:40%;top:0;height:1px;background:linear-gradient(90deg,transparent,var(--gold) 44% 56%,transparent);";
		for (const i of [
			-1,
			0,
			1
		]) {
			const gem = document.createElement("div");
			gem.style.cssText = `position:absolute;top:50%;left:${50 + 6 * i}%;width:${i ? 1.4 : 3.6}%;aspect-ratio:1;transform:translate(-50%,-50%) rotate(45deg);background:${i ? "var(--gold)" : "var(--paper)"};border:1px solid var(--gold);`;
			crown.append(gem);
		}
		glass.append(crown);
		root.prepend(glass);
		let canvas, pen, count, size, colors, exclusion, world, landscape, frozen = false;
		function layout(bounds, area, palette, amount, scene) {
			frozen = false;
			size = bounds;
			exclusion = area;
			const build = panoramas.get(scene);
			if (amount && (!world || palette.day !== colors?.day || build !== landscape)) world = build ? build(palette.day) : planet(palette.day);
			landscape = build;
			colors = palette;
			count = amount;
			if (!amount) {
				canvas?.remove();
				world = canvas = pen = null;
				return;
			}
			if (!canvas) {
				canvas = document.createElement("canvas");
				canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;clip-path:inset(2.8% 1.5% round 7% / 12%);";
				root.prepend(canvas);
				pen = canvas.getContext("2d");
			}
			const ratio = Math.max(.5, Math.min(2, window.devicePixelRatio || 1, size.dprLimit ?? 1));
			const w = Math.round(size.width * ratio), h = Math.round(size.height * ratio);
			if (canvas.width !== w || canvas.height !== h) {
				canvas.width = w;
				canvas.height = h;
				pen.setTransform(ratio, 0, 0, ratio, 0, 0);
			}
		}
		function paint(fx, cinema, frame, time, still) {
			if (still && frozen === fx.finale) return;
			frozen = still ? fx.finale : false;
			glass.style.opacity = String(.42 + fx.light * .18 + fx.burst * .32);
			if (!pen) return;
			canvas.style.opacity = String(1 - .54 * Math.max(0, Math.min(1, (fx.finale - .52) / .3)));
			const { width: w, height: h, scale } = size;
			const { burst, travel, light, charge } = fx;
			pen.clearRect(0, 0, w, h);
			pen.save();
			const cy = h * (size.narrow ? .137 : .2);
			const extent = Math.min(w * (size.narrow ? .86 : .57), h * (size.narrow ? .54 : .82));
			const cx = w * (size.narrow ? .74 : .806) + extent * .035 * Math.sin(travel * .1);
			const winter = landscape === snowStation;
			if (landscape) {
				const frost = winter && !still ? frostAt(rows, frame, time) : 0;
				paintPanorama(pen, world, size, frost);
				if (frost) paintFrost(pen, size, frost, colors.day);
			} else {
				pen.globalAlpha = (.79 + light * .17) * (exclusion ? Math.min(1, Math.max(0, (exclusion.y - cy) / (extent * .21))) : 1);
				pen.drawImage(world, cx - extent * 435 / 720, cy - extent * 195 / 720, extent, extent * 440 / 720);
				if (!size.narrow && count >= 48) constellation(pen, w, h, fx, colors);
			}
			if (exclusion) {
				const { x, y, right, bottom } = exclusion;
				pen.beginPath();
				pen.rect(0, 0, w, h);
				pen.rect(x, y, right - x, bottom - y);
				pen.clip("evenodd");
			}
			const horizon = size.narrow ? .56 : .455;
			const gather = charge || (fx.active?.cross ? Math.max(0, 1 - fx.phase) : 0);
			for (let i = 0; i < count; i++) {
				const star = stars[i];
				let x, y;
				if (winter) {
					x = ((star.x + travel * star.speed) % 1 + 1) % 1;
					y = ((star.y + travel * star.speed * 2.3) % 1 + 1) % 1;
				} else {
					const radius = (.12 + (((star.phase / 6.28 + travel * star.speed * 3.2) % 1 + 1) % 1) ** 1.6) / Math.max(.01, Math.abs(star.x - .5) * 2, Math.abs(star.y - horizon) * 2);
					x = .5 + (star.x - .5) * radius;
					y = horizon + (star.y - horizon) * radius;
				}
				const rim = x < .2 || x > .8;
				const stretch = rim ? burst * (cinema ? .42 : .27) * star.size : 0;
				if (rim) {
					x += (.5 - x) * gather * .06;
					y += (horizon - y) * gather * .28;
				}
				if (!landscape && Math.hypot(x * w - cx, y * h - cy) < extent * .122) continue;
				const r = Math.max(.72, star.size * scale * 1.35);
				let color = i % 5 === 0 || stretch ? colors.gold : colors.silver;
				if (winter && !stretch) color = colors.day ? "#6191ba" : "#dcf7ff";
				if (landscape === cloudHarbor && i % 3 && !stretch) color = colors.day ? "#187767" : "#8ce6ce";
				if (landscape === clockCity && !stretch) color = colors.day ? "#a45035" : i % 3 ? "#ffce7e" : "#ffa6c2";
				pen.globalAlpha = Math.min(1, .49 + .19 * Math.cos(star.phase + travel * .9) + light * .2 + stretch);
				pen.fillStyle = color;
				pen.beginPath();
				pen.arc(x * w, y * h, r, 0, 2 * Math.PI);
				pen.fill();
				if (stretch || !winter && i % 11 === 0) {
					pen.beginPath();
					pen.strokeStyle = color;
					pen.lineWidth = Math.max(.6, r * .7);
					if (stretch) {
						pen.moveTo(x * w, y * h);
						pen.lineTo((x + (x - .5) * stretch) * w, (y + (y - horizon) * stretch) * h);
					} else {
						pen.moveTo(x * w - 4 * r, y * h);
						pen.lineTo(x * w + 4 * r, y * h);
						pen.moveTo(x * w, y * h - 6 * r);
						pen.lineTo(x * w, y * h + 6 * r);
					}
					pen.stroke();
				}
			}
			pen.restore();
			globes(pen, size, fx, colors);
			journey(pen, size, fx, colors);
		}
		return {
			layout,
			paint
		};
	}

// src/components/visualizer/workshop/thirdBatch/upstream/stellar-stub/src/sections.mjs
	const EPS = 1e-9;
	const chorusPart = /^(?:chorus|refrain|副歌)(?:[\s_-]*(?:\d+|[a-z]))?$/i;
	const filler = /^(?:[啊呀哦噢喔呜唔嗯哼哈嘿啦喇哒嘟咿耶哟嗨哎诶]|la|na|da|oh+|ah+|uh+|woo+|yeah+|hey|ha|hm+)+$/iu;
	function repeatKey({ key, line }) {
		const part = line.songPart?.trim();
		if (part && !chorusPart.test(part)) return "";
		const text = key.replace(/[^\p{L}\p{N}]/gu, "");
		return text && !filler.test(text) ? key : "";
	}
	function repeats(rows) {
		const keys = rows.map(repeatKey);
		const longest = new Array(rows.length).fill(0);
		for (let gap = 3; gap <= rows.length - 3; gap++) {
			let right = 0;
			let lastChange = 0;
			for (let i = 0, j = gap; j + 2 < rows.length; i++, j++) {
				if (rows[j].start - rows[i].start < 19.999999999) continue;
				right = Math.max(right, i);
				while (right < j && right + gap < rows.length && rows[right].end <= rows[j].start + EPS && keys[right] && keys[right] === keys[right + gap]) {
					if (keys[right] !== keys[right - 1]) lastChange = right;
					right++;
				}
				const count = right - i;
				if (count < 3 || lastChange <= i) continue;
				if (rows[right - 1].end - rows[i].start < 5.999999999 || rows[right + gap - 1].end - rows[j].start < 5.999999999) continue;
				longest[i] = Math.max(longest[i], count);
				longest[j] = Math.max(longest[j], count);
			}
		}
		return longest.flatMap((count, i) => count ? [{
			start: rows[i].start,
			end: rows[i + count - 1].end,
			source: "repeat",
			count
		}] : []).sort((a, b) => b.count - a.count || a.start - b.start);
	}
	/** 预读按歌词时间排列的非空行。返回值可复用，不含音频偏移或分析结果。 */
	function findSections(rows) {
		const sections = [];
		let chorus = null;
		for (const { line, start, end } of rows) {
			const part = line.songPart?.trim();
			if (part ? chorusPart.test(part) : line.isChorus) {
				if (!chorus) {
					chorus = {
						start,
						end,
						source: "chorus"
					};
					sections.push(chorus);
				}
				chorus.end = end;
			} else chorus = null;
		}
		for (const { start, end, source } of repeats(rows)) if (!sections.some((s) => start < s.end - EPS && end > s.start + EPS)) sections.push({
			start,
			end,
			source
		});
		return sections.sort((a, b) => a.start - b.start);
	}
	function lowerBound(times, t) {
		let lo = 0, hi = times.length;
		while (lo < hi) {
			const mid = lo + hi >>> 1;
			if (times[mid] < t) lo = mid + 1;
			else hi = mid;
		}
		return lo;
	}
	function drumRise(times, t, duration) {
		if (!times?.length || t < 7.999999999 || duration > 0 && t + 4 > duration + EPS) return false;
		const at = lowerBound(times, t - EPS);
		const before = (at - lowerBound(times, t - 8 - EPS)) / 8;
		const after = (lowerBound(times, t + 4 - EPS) - at) / 4;
		return after >= 2 && after >= 1.3 * before;
	}
	function snapStart(times, t, previousEnd, end) {
		if (!times?.length) return t;
		const i = lowerBound(times, t);
		const left = times[i - 1] ?? -Infinity;
		const right = times[i] ?? Infinity;
		const down = t - left <= right - t ? left : right;
		return Math.abs(down - t) <= .180000001 && down >= previousEnd && down < end ? down : t;
	}
	function localBeat(times, t) {
		if (!times?.length) return null;
		const at = lowerBound(times, t);
		const gaps = [];
		for (let i = Math.max(1, at - 1); i <= Math.min(times.length - 1, at + 3); i++) {
			const gap = times[i] - times[i - 1];
			if (gap > 0 && gap <= 2 && times[i] >= t - 2 && times[i - 1] <= t + 2) gaps.push(gap);
		}
		if (!gaps.length) return null;
		gaps.sort((a, b) => a - b);
		const mid = Math.floor(gaps.length / 2);
		return gaps.length % 2 ? gaps[mid] : (gaps[mid - 1] + gaps[mid]) / 2;
	}
	/** 输出音频秒数的 [start, end)，蓄力在 start 之前，穿越和回落在区间内。 */
	function schedule(sections, { offset = 0, beats = null, drums = null, duration = 0, manual = null } = {}) {
		const custom = manual?.length > 0;
		const entries = custom ? [...manual].sort((a, b) => a.start - b.start) : sections;
		const result = [];
		let lastWarp = -Infinity;
		for (const [i, entry] of entries.entries()) {
			const source = custom ? "manual" : entry.source;
			const previousEnd = result.at(-1)?.end ?? 0;
			const originalStart = custom ? entry.start : Math.max(0, entry.start - offset);
			let start = originalStart;
			let { end, action } = entry;
			if (!custom) {
				const next = sections[i + 1]?.start ?? Infinity;
				end = Math.min(end - offset, next - offset, duration > 0 ? duration : Infinity);
				if (end <= start) continue;
				action = "glow";
				if (source === "chorus" || drumRise(drums?.times, start, duration)) {
					const entrance = snapStart(beats?.downbeats, start, previousEnd, end);
					if (entrance - lastWarp < 7.999999999) action = "cruise";
					else {
						action = "warp";
						start = entrance;
						lastWarp = entrance;
					}
				}
			}
			const beat = localBeat(beats?.times, start);
			const tailBeat = localBeat(beats?.times, end) ?? beat;
			const warp = action === "warp";
			const charge = warp && originalStart > 0 ? Math.min(start - previousEnd, beat ? 2 * beat : .8) : 0;
			const cross = warp ? entry.cross ?? (beat ? Math.max(.32, Math.min(.85, beat)) : .6) : 0;
			const fall = tailBeat ? 2 * tailBeat : .8;
			const scale = Math.min(1, (end - start) / (cross + fall));
			result.push({
				start,
				end,
				source,
				action,
				charge,
				cross: cross * scale,
				fall: fall * scale
			});
		}
		return result;
	}

// src/components/visualizer/workshop/thirdBatch/upstream/stellar-stub/src/performance.mjs
	function energyMeter() {
		const samples = [];
		let last = -Infinity, since, boost, baseline, cooldown = 0, distance = 0;
		return (t, power) => {
			if (t < last || t - last > .5) {
				samples.length = 0;
				since = boost = void 0;
				cooldown = distance = 0;
			} else if (boost !== void 0) distance += (t - last) * .4;
			last = t;
			if (samples.length && t - samples.at(-1).t < .099) return distance;
			samples.push({
				t,
				power
			});
			while (samples[1]?.t <= t - 10) samples.shift();
			if (t - samples[0].t < 10 || t < cooldown) return distance;
			let recent = 0, past = 0, n = 0;
			for (const sample of samples) if (sample.t > t - 2) {
				recent += sample.power;
				n++;
			} else past += sample.power;
			recent /= n;
			if (boost !== void 0) {
				if (recent < baseline * 1.15 || t - boost >= 6) {
					cooldown = t + 8;
					since = boost = void 0;
				}
			} else {
				baseline = past / (samples.length - n);
				if (recent > .15 && recent > baseline * 1.5) {
					since ??= t;
					if (t - since >= 1) boost = t;
				} else since = void 0;
			}
			return distance;
		};
	}
	function effects(entries, t, pulse = 0) {
		let charge = 0, phase = 1, burst = 0, light = pulse * .12, travel = t, active = null;
		for (const entry of entries) {
			const { start, end, action, cross, fall } = entry;
			if (t < start - entry.charge) break;
			if (action === "warp") {
				const dt = Math.min(t, end) - start;
				const fade = Math.max(0, dt - (end - start - fall));
				travel += Math.max(0, dt - fade * fade / (2 * fall)) * 1.5;
			}
			if (t >= end) continue;
			active = entry;
			if (t < start) charge = 1 - (start - t) / entry.charge;
			else {
				light += (action === "cruise" ? .32 : .85) * clamp((end - t) / fall);
				if (cross && t < start + cross) {
					phase = (t - start) / cross;
					burst = Math.sin(Math.PI * phase);
				}
			}
			break;
		}
		return {
			charge,
			phase,
			burst,
			light,
			travel,
			active,
			finale: 0
		};
	}
	function finaleAt(last, lyricTime, audioTime, duration) {
		if (!(duration > 0) || !Number.isFinite(duration)) return 0;
		const elapsed = lyricTime - (last?.end ?? 0);
		if (elapsed < 0) return 0;
		const remaining = duration - audioTime;
		if (remaining <= 0) return 1;
		return clamp(1 - remaining / Math.min(5, elapsed + remaining));
	}
	function createPerformance(ctx, rows) {
		const sections = findSections(rows);
		let entries = [], mode, last = -Infinity, meter = energyMeter(), duration = -1;
		return {
			paint(t, source, still) {
				if (t < last - .05 || t - last > 1) meter = energyMeter();
				last = t;
				if (mode !== source || duration !== ctx.getDuration()) {
					mode = source;
					duration = ctx.getDuration();
					entries = source === "auto" ? schedule(sections, {
						offset: 0,
						duration
					}) : [];
					meter = energyMeter();
				}
				const energy = !still && source !== "off" && !ctx.isPaused() ? ctx.audio.getPower() : 0;
				const animate = !still && source !== "off";
				const fx = animate ? effects(entries, t, energy) : effects([], still ? 0 : t);
				if (animate && !entries.length) fx.travel += meter(t, energy);
				const finale = finaleAt(rows.at(-1), t, t, duration);
				fx.finale = still ? Number(finale >= .7) : finale;
				return fx;
			},
			dispose() {}
		};
	}

// src/components/visualizer/workshop/thirdBatch/upstream/stellar-stub/src/settings.mjs
	const zh = (label) => ({ "zh-CN": label });
	const select = (key, label, options) => ({
		key,
		label: zh(label),
		type: "select",
		defaultValue: options[0][0],
		options: options.map(([value, title]) => ({
			value,
			label: zh(title)
		}))
	});
	const settings = [
		{
			key: "transparentBackground",
			label: zh("透明背景"),
			type: "boolean",
			defaultValue: false
		},
		select("source", "节奏演出", [
			["auto", "自动"],
			["beat", "能量联动"],
			["off", "关闭跃迁"]
		]),
		select("intensity", "演出强度", [
			["normal", "标准"],
			["still", "静读"],
			["cinema", "影院"]
		]),
		{
			key: "link",
			label: zh("重逢连线"),
			type: "boolean",
			defaultValue: true
		},
		{
			key: "upcoming",
			label: zh("下一句预告"),
			type: "boolean",
			defaultValue: true
		},
		select("palette", "配色", [["theme", "跟随主题"], ["brass", "复古黄铜"]]),
		select("world", "窗外世界", [
			["orbit", "星际巡航"],
			["snow-city", "雪夜站"],
			["cloud-harbor", "云海港"],
			["clock-city", "时光城"]
		]),
		select("stars", "星点数量", [
			["48", "48"],
			["0", "0"],
			["24", "24"],
			["96", "96"]
		])
	];

// src/components/visualizer/workshop/thirdBatch/upstream/stellar-stub/client.mjs
/** @typedef {import('../folium').FoliumClientApi} Folium */
	/** @typedef {import('../folium').FoliumStageContext} StageContext */
	/** @param {Folium} folium */
	function activate(folium) {
		folium.registries.visualizers.register({
			id: "stellar-stub",
			label: {
				"zh-CN": "下一站，重逢",
				en: "Next Stop: Reunion"
			},
			settings,
			mount: (container, ctx) => mount(folium, container, ctx)
		});
	}
	function palette(theme, fixed) {
		const day = theme.isDaylight ?? theme.isLight ?? false;
		const ink = day ? "#15213A" : "#F4F1E8";
		const gold = day ? "#865409" : "#F2C879";
		const silver = day ? "#415D77" : "#A3BCD6";
		return {
			day: !!day,
			ink: fixed ? ink : theme.primaryColor || ink,
			gold: fixed ? gold : theme.accentColor || gold,
			silver: fixed ? silver : theme.secondaryColor || silver,
			aqua: day ? "#067269" : "#84DED5",
			paper: day ? "#F6EFDE" : "#0B152A"
		};
	}
	/** @param {Folium} folium @param {HTMLElement} container @param {StageContext} ctx */
	function mount(folium, container, ctx) {
		const root = document.createElement("div");
		root.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none;isolation:isolate;";
		root.dataset.workshopReunion = "true";
		container.append(root);
		const content = document.createElement("div");
		content.className = "reunion-safe-content";
		content.style.cssText = "position:absolute;overflow:hidden;pointer-events:none;";
		root.append(content);
		const rows = indexLyrics(ctx.lines, (line) => Number.isFinite(line.endTime) ? line.endTime : line.startTime + 3);
		const lyrics = createLyrics(content, rows, ctx.song);
		const ticket = createTicket(content, rows);
		const sky = createSky(root, String(ctx.seed ?? ""), rows);
		const show = createPerformance(ctx, rows);
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
		const staticRow = () => ctx.staticMode ? rows.find((r) => r.hostIndex === ctx.staticLineIndex) : null;
		let size, fullSize, options, display, colors, still, disposed = false, lastRow, dirty = true;
		function draw(t) {
			if (disposed || !size?.width || !size.height) return;
			if (ctx.staticMode) {
				const row = staticRow();
				t = row ? (row.start + row.end) / 2 : 0;
			}
			const frame = frameAt(rows, t, ctx.staticMode ? ctx.staticLineIndex : void 0);
			const rowKey = frame.count * 2 + Number(!!frame.current);
			if (dirty || rowKey !== lastRow) {
				const area = lyrics.layout(frame, size, display, options.upcoming, still);
				ticket.layout(size, area.ticketSpace);
				sky.layout(fullSize, display.showText && (frame.current || frame.next) ? {
					...area,
					x: area.x + size.x,
					right: area.right + size.x,
					y: area.y + size.y,
					bottom: area.bottom + size.y
				} : null, colors, Number(options.stars), options.world);
				lastRow = rowKey;
				dirty = false;
			}
			const fx = show.paint(t, options.source, still);
			sky.paint(fx, options.intensity === "cinema", frame, t, still);
			ticket.paint(frame, t, fx, options.link, still, options.world);
			lyrics.paint(frame, t, fx, still);
		}
		function refresh() {
			if (disposed) return;
			const theme = ctx.getTheme();
			const surface = ctx.getSurface();
			display = ctx.getDisplay();
			options = ctx.getSettings();
			still = ctx.staticMode || reduced.matches || options.intensity === "still";
			colors = palette(theme, options.palette === "brass");
			for (const [key, value] of Object.entries(colors)) if (typeof value === "string") root.style.setProperty(`--${key}`, value);
			root.style.fontFamily = folium.theme.resolveFontStack(theme);
			root.style.fontWeight = String(folium.theme.resolveFontWeight(theme, 600));
			root.style.background = surface.transparent ? "transparent" : theme.isDaylight ? "#F6F4EB" : "radial-gradient(ellipse at 61% 46%,#172C44,#0B1222 70%,#060C18)";
			dirty = true;
			draw(ctx.lyricTime.get());
		}
		function resize({ width, height }) {
			if (!(width > 0 && height > 0)) return;
			const surface = ctx.getSurface();
			const bounds = surface.safeArea ?? {
				left: 0,
				top: 0,
				width,
				height
			};
			const x = Math.max(0, Math.min(width - 1, bounds.left)), y = Math.max(0, Math.min(height - 1, bounds.top));
			const sw = Math.max(1, Math.min(width - x, bounds.width)), sh = Math.max(1, Math.min(height - y, bounds.height));
			const narrow = sw < 760 || sw < sh;
			size = {
				width: sw,
				height: sh,
				narrow,
				scale: narrow ? Math.min(sw / 960, sh / 810) : Math.min(sw / 1920, sh / 1080),
				x,
				y
			};
			fullSize = {
				width,
				height,
				narrow: width < 760 || width < height,
				scale: Math.min(width / 960, height / 810),
				dprLimit: surface.dprLimit ?? 1
			};
			Object.assign(content.style, {
				left: `${x}px`,
				top: `${y}px`,
				width: `${sw}px`,
				height: `${sh}px`
			});
			refresh();
		}
		resize({
			width: container.clientWidth,
			height: container.clientHeight
		});
		ctx.onResize(resize);
		ctx.onChange(refresh);
		if (!ctx.staticMode) ctx.onLyricTime(draw);
		reduced.addEventListener("change", refresh);
		return () => {
			disposed = true;
			show.dispose();
			reduced.removeEventListener("change", refresh);
			root.remove();
		};
	}

exports.default = activate;
exports.mount = mount;
return exports;
})({});
return ReviewedStage.default;
}
