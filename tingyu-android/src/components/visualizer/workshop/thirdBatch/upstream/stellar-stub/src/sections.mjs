// 秒数相减会有舍入误差，例如 8.2 - 0.2 略小于 8。
const EPS = 1e-9;

// 只匹配完整段名，避免把 Pre-Chorus、预副歌等当成副歌。
const chorusPart = /^(?:chorus|refrain|副歌)(?:[\s_-]*(?:\d+|[a-z]))?$/i;
const filler = /^(?:[啊呀哦噢喔呜唔嗯哼哈嘿啦喇哒嘟咿耶哟嗨哎诶]|la|na|da|oh+|ah+|uh+|woo+|yeah+|hey|ha|hm+)+$/iu;

function repeatKey({ key, line }) {
  // 有标记的副歌可佐证另一处未标记的重复；明确的其他段落不可参与推断。
  const part = line.songPart?.trim();
  if (part && !chorusPart.test(part)) return '';
  const text = key.replace(/[^\p{L}\p{N}]/gu, '');
  return text && !filler.test(text) ? key : '';
}

function repeats(rows) {
  const keys = rows.map(repeatKey);
  const longest = new Array(rows.length).fill(0);

  // 固定两段的行距，沿同一对序列滑动。右端只前进，长串重复也只需 O(n²) 时间、O(n) 空间。
  for (let gap = 3; gap <= rows.length - 3; gap++) {
    let right = 0;
    let lastChange = 0;
    for (let i = 0, j = gap; j + 2 < rows.length; i++, j++) {
      if (rows[j].start - rows[i].start < 20 - EPS) continue;
      right = Math.max(right, i);
      while (right < j && right + gap < rows.length && rows[right].end <= rows[j].start + EPS
        && keys[right] && keys[right] === keys[right + gap]) {
        if (keys[right] !== keys[right - 1]) lastChange = right;
        right++;
      }
      const count = right - i;
      if (count < 3 || lastChange <= i) continue; // 同一句反复吟唱不是一段。
      if (rows[right - 1].end - rows[i].start < 6 - EPS || rows[right + gap - 1].end - rows[j].start < 6 - EPS) continue;
      longest[i] = Math.max(longest[i], count);
      longest[j] = Math.max(longest[j], count);
    }
  }

  return longest.flatMap((count, i) => count ? [{
    start: rows[i].start, end: rows[i + count - 1].end, source: 'repeat', count,
  }] : []).sort((a, b) => b.count - a.count || a.start - b.start);
}

/** 预读按歌词时间排列的非空行。返回值可复用，不含音频偏移或分析结果。 */
export function findSections(rows) {
  const sections = [];
  let chorus = null;
  for (const { line, start, end } of rows) {
    const part = line.songPart?.trim();
    if (part ? chorusPart.test(part) : line.isChorus) {
      if (!chorus) {
        chorus = { start, end, source: 'chorus' };
        sections.push(chorus);
      }
      chorus.end = end;
    } else {
      chorus = null;
    }
  }
  for (const { start, end, source } of repeats(rows)) {
    if (!sections.some(s => start < s.end - EPS && end > s.start + EPS)) sections.push({ start, end, source });
  }
  return sections.sort((a, b) => a.start - b.start);
}

// 分析时间数组按升序排列；半开区间 [a, b) 内的次数即两个下界之差。
function lowerBound(times, t) {
  let lo = 0, hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (times[mid] < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function drumRise(times, t, duration) {
  if (!times?.length || t < 8 - EPS || (duration > 0 && t + 4 > duration + EPS)) return false;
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
  return Math.abs(down - t) <= 0.18 + EPS && down >= previousEnd && down < end ? down : t;
}

function localBeat(times, t) {
  if (!times?.length) return null;
  const at = lowerBound(times, t);
  const gaps = [];
  // 取附近最多五个间距，跳过重复时间戳、分析断档及远离入口的拍点。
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
export function schedule(sections, { offset = 0, beats = null, drums = null, duration = 0, manual = null } = {}) {
  const custom = manual?.length > 0;
  const entries = custom ? [...manual].sort((a, b) => a.start - b.start) : sections;
  const result = [];
  let lastWarp = -Infinity;
  for (const [i, entry] of entries.entries()) {
    const source = custom ? 'manual' : entry.source;
    const previousEnd = result.at(-1)?.end ?? 0;
    const originalStart = custom ? entry.start : Math.max(0, entry.start - offset);
    let start = originalStart;
    let { end, action } = entry;
    if (!custom) {
      const next = sections[i + 1]?.start ?? Infinity;
      end = Math.min(end - offset, next - offset, duration > 0 ? duration : Infinity);
      if (end <= start) continue;
      action = 'glow';
      if (source === 'chorus' || drumRise(drums?.times, start, duration)) {
        const entrance = snapStart(beats?.downbeats, start, previousEnd, end);
        if (entrance - lastWarp < 8 - EPS) {
          action = 'cruise';
        } else {
          action = 'warp';
          start = entrance;
          lastWarp = entrance;
        }
      }
    }

    const beat = localBeat(beats?.times, start);
    const tailBeat = localBeat(beats?.times, end) ?? beat;
    const warp = action === 'warp';
    const charge = warp && originalStart > 0 ? Math.min(start - previousEnd, beat ? 2 * beat : 0.8) : 0;
    const cross = warp ? entry.cross ?? (beat ? Math.max(0.32, Math.min(0.85, beat)) : 0.6) : 0;
    const fall = tailBeat ? 2 * tailBeat : 0.8;
    const scale = Math.min(1, (end - start) / (cross + fall));
    result.push({ start, end, source, action, charge, cross: cross * scale, fall: fall * scale });
  }
  return result;
}

function pulse(times, t) {
  if (!times?.length) return 0;
  const i = lowerBound(times, t);
  if (times[i] === t) return 1;
  return i ? Math.max(0, 1 - (t - times[i - 1]) / 0.18) ** 2 : 0;
}

/** 无状态的拍后闪光，跳转或倒拖时直接按当前位置求值。 */
export function beatPulse(beats, audioSeconds) {
  return Math.max(pulse(beats?.downbeats, audioSeconds), 0.65 * pulse(beats?.times, audioSeconds));
}
