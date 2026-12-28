export const clamp = x => Math.max(0, Math.min(1, x));

function normalize(text) {
  return text.normalize('NFKC').toLowerCase().replace(/^[\p{P}\s]+|[\p{P}\s]+$/gu, '').replace(/\s+/gu, ' ');
}

// Map original UTF-16 offsets, not normalized text, into a single DOM text node.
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
    result.push({ from: cursor, to: cursor + token.length, start: a, end: b });
    cursor += token.length;
  }
  return text.slice(cursor).trim() ? null : result;
}

export function timings(line) {
  const { fullText, words, startTime, endTime } = line;
  if (!words?.length || !Number.isFinite(endTime)) return [];
  const units = words.flatMap(word => {
    if (!word.syllables?.length) return [word];
    const valid = mapUnits(word.text, word.syllables, word.startTime, word.endTime);
    return valid?.length ? word.syllables : [word];
  });
  const mapped = mapUnits(fullText, units, startTime, endTime)
    ?? mapUnits(fullText, words, startTime, endTime);
  return mapped?.length > 1 ? mapped : [];
}

export function indexLyrics(lines, renderEnd) {
  const rows = [], recent = new Map();
  lines.forEach((line, hostIndex) => {
    if (!line.fullText.trim() || !Number.isFinite(line.startTime)) return;
    const index = rows.length, start = line.startTime, key = normalize(line.fullText);
    if (index) rows[index - 1].end = Math.min(rows[index - 1].end, start);
    // Only rows at least three positions back are eligible, even for A B A A.
    if (index >= 3) recent.set(rows[index - 3].key, index - 3);
    const old = (key.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 4 ? recent.get(key) : undefined;
    const tail = renderEnd(line);
    const end = Number.isFinite(tail) ? tail : line.endTime;
    rows.push({ line, hostIndex, index, start, end, key, old, units: timings(line) });
  });
  // The final echo already supplies the exit window; host padding can consume a short outro.
  const last = rows.at(-1);
  if (last && last.line.endTime > last.start) last.end = Math.min(last.end, last.line.endTime);
  for (const row of rows) {
    row.rapid = row.end - row.start < 0.8 || row.start - rows[row.index - 1]?.start < 0.8;
  }
  return rows;
}

// The count is derived rather than incremented: seeks, loops and dropped frames are identical.
export function frameAt(rows, time, staticIndex = undefined) {
  let lo = 0, hi = rows.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (rows[mid].start <= time) lo = mid + 1;
    else hi = mid;
  }
  const current = staticIndex === undefined
    ? (time < rows[lo - 1]?.end ? rows[lo - 1] : null)
    : rows.find(row => row.hostIndex === staticIndex) ?? null;
  const count = current?.index ?? lo;
  const next = rows[count + (current ? 1 : 0)];
  const elapsed = current ? time - current.start : time - (rows[count - 1]?.end ?? 0);
  return { current, next, count, elapsed, rapid: !!current?.rapid };
}

export function progress(row, time) {
  const { units, start, line } = row;
  if (!units.length) {
    const end = line.endTime > start ? Math.min(line.endTime, row.end) : row.end;
    return { unit: -1, fraction: end > start ? clamp((time - start) / (end - start)) : 0 };
  }
  let unit = 0;
  while (unit + 1 < units.length && units[unit + 1].start <= time) unit++;
  const part = units[unit];
  return { unit, fraction: clamp((time - part.start) / (part.end - part.start)) };
}
