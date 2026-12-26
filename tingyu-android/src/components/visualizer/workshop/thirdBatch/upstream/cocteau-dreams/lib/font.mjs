// Resolve the lyric face from Folia's global Font tab. A lyric style must not
// silently replace the user's font choice with a hard-coded display face.
const cssFamily = (name) => {
  const s = String(name || '').trim();
  if (!s) return '';
  if (/^(serif|sans-serif|monospace|system-ui|cursive|fantasy|ui-\w+)$/i.test(s)) return s;
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
};

export function lyricFontStack(folium, theme = {}) {
  try {
    const resolved = folium?.theme?.resolveFontStack?.(theme);
    if (typeof resolved === 'string' && resolved.trim()) return resolved;
  } catch { /* older Folium host: build a safe CSS stack below */ }
  const stack = [];
  if (theme?.fontFamily) stack.push(cssFamily(theme.fontFamily));
  if (Array.isArray(theme?.fontFamilyStack)) {
    for (const name of theme.fontFamilyStack) {
      const family = cssFamily(name);
      if (family && !stack.includes(family)) stack.push(family);
    }
  }
  if (theme?.fontStyle === 'serif') stack.push('Georgia', 'serif');
  else if (theme?.fontStyle === 'mono') stack.push('ui-monospace', 'monospace');
  else stack.push('Arial', 'sans-serif');
  return stack.join(', ');
}

export function lyricFontWeight(folium, theme = {}) {
  try {
    const weight = folium?.theme?.resolveFontWeight?.(theme, 700);
    if (Number.isFinite(weight)) return weight;
  } catch { /* use the display-weight fallback */ }
  return Number.isFinite(theme?.fontWeight) ? theme.fontWeight : 700;
}

export function loadLyricFont(doc, stack, weight = 700) {
  if (!doc?.fonts || !stack) return Promise.resolve(false);
  const spec = `${weight} 16px ${stack}`;
  try {
    if (doc.fonts.check(spec)) return Promise.resolve(true);
    const load = typeof doc.fonts.load === 'function' ? doc.fonts.load(spec) : doc.fonts.ready;
    return Promise.resolve(load).then(() => doc.fonts.check(spec)).catch(() => false);
  } catch { return Promise.resolve(false); }
}
