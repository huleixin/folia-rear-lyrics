// Work with the aligned glyphs, including word boundaries supplied by the
// lyric file. Never move an actual onset to improve the composition.
export type Refrain = { group: number; beat: number; count: number };
type Cue = { text: string; onset: number; end: number; time: number; timed: boolean; repeat?: Refrain };
const clean = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');

export function findRefrains(tokens: Cue[], stop: number) {
  const parts = tokens.map((g, k) => ({ key: clean(g.text), g, k })).filter((p) => p.key);
  for (let i = 0; i < parts.length; i++) {
    for (let period = 1; period <= 6 && i + 2 * period <= parts.length; period++) {
      let n = period;
      while (
        i + n < parts.length &&
        parts[i + n].key === parts[i + (n % period)].key &&
        parts[i + n].g.onset - parts[i + n - 1].g.end < 820
      )
        n++;
      const count = Math.floor(n / period);
      if (count < 2) continue;
      const first = parts[i].g;
      const last = parts[i + count * period - 1].g;
      // Common doubled characters like 妈妈 are usually one noun, not two beats.
      if (
        period === 1 &&
        count === 2 &&
        first.onset === last.onset &&
        parts[i].key.length === 1 &&
        !/[啊啦哈嘿哦哒哇喵咚]/u.test(first.text)
      )
        continue;
      const end = Math.min(stop, parts[i + count * period]?.g.onset ?? Infinity, last.end);
      const shared = last.onset === first.onset && end - first.onset >= count * 80;
      const start = first.onset;
      for (let beat = 0; beat < count; beat++) {
        const ref = { group: parts[i].k, beat, count };
        const from = parts[i + period * beat].k,
          to = parts[i + period * (beat + 1)]?.k ?? tokens.length;
        for (let k = from; k < to; k++) {
          const g = tokens[k];
          g.repeat = ref;
          if (shared) {
            g.onset = start + ((end - start) * beat) / count;
            g.end = start + ((end - start) * (beat + 1)) / count;
            g.time = g.onset + Math.min(42, (k - from) * 18);
          }
        }
      }
      i += count * period - 1;
      break;
    }
  }
}

export type Mark = { start: number; end: number; repeat?: Refrain; held: boolean; key: boolean; explicit: boolean };
export function phrase(tokens: Cue[], keywords: string, title: string, stop: number) {
  const list: Mark[] = [],
    groups: { mark: Mark; text: string; timed: boolean; units: number; offset: number }[] = [];
  let full = '';
  for (const t of tokens) {
    let group = groups.at(-1);
    if (!group || group.mark.start !== t.onset || group.mark.repeat !== t.repeat) {
      group = {
        mark: { start: t.onset, end: t.end, repeat: t.repeat, key: false, held: false, explicit: false },
        text: '',
        timed: false,
        units: 0,
        offset: full.length,
      };
      groups.push(group);
    }
    group.text += t.text;
    if (clean(t.text)) {
      full += clean(t.text);
      group.units++;
      group.timed ||= t.timed;
      group.mark.end = Math.max(group.mark.end, t.end);
    }
    list.push(group.mark);
  }
  const chosen = keywords
    .split(/[,，、;；|\n]+/)
    .map(clean)
    .filter(Boolean);
  const name = clean(title);
  const lengths = groups
    .filter((g) => g.timed && g.units)
    .map((g) => (g.mark.end - g.mark.start) / g.units)
    .sort((a, b) => a - b);
  const normal = Math.min(520, lengths[Math.floor((lengths.length - 1) / 2)] ?? 350);
  let best: Mark | undefined,
    score = 1.48;
  for (const [i, g] of groups.entries()) {
    const { mark: m } = g;
    if (!g.units) continue;
    const next = groups[i + 1]?.mark.start ?? stop;
    m.end = Math.max(m.start + 65, Math.min(m.end, next, stop));
    const duration = m.end - m.start,
      rate = duration / g.units;
    const key = clean(g.text);
    const left = i ? m.start - groups[i - 1].mark.end : 0;
    const punct = /[！!？?]/.test(g.text);
    m.held = g.timed && duration >= 840 && rate >= Math.max(398, normal * 1.08);
    m.explicit = chosen.some((word) => {
      const pos = full.indexOf(word, Math.max(0, g.offset - word.length + 1));
      return pos >= 0 && pos < g.offset + key.length;
    });
    if (m.explicit) {
      m.key = true;
      continue;
    }
    if (m.repeat || m.held || /^(的|了|着|和|与|得|地|是|在|the|a|of|to|and|は|の|が)$/.test(key)) continue;
    const rank =
      (punct ? 1.2 : 0) +
      (key.length >= 2 && name.includes(key) ? 1.32 : 0) +
      (g.timed ? Math.min(1.42, (rate / Math.max(130, normal)) * 0.68) : 0.26) +
      (left >= 135 ? 0.6 : 0) +
      (next < Infinity && next - m.end >= 145 ? 0.36 : 0) +
      (key.length > 1 ? 0.27 : 0);
    if (rank > score) {
      best = m;
      score = rank;
    }
  }
  if (best && !list.some((m) => m.explicit)) best.key = true;
  return list;
}
