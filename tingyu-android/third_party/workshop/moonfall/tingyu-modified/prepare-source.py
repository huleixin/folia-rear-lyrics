from pathlib import Path
import shutil
root=Path(r'C:\Users\DELL\tingyu-workshop-phase2\moonfall')
src=Path(r'C:\Users\DELL\tingyu-workshop-phase2\upstream-audit\market\mods\community\moonfall')
orig=root/'corresponding-source'/'folium-original'
adapt=root/'corresponding-source'/'tingyu-modified'
shutil.copytree(src,orig,dirs_exist_ok=True)
shutil.copytree(src/'vendor'/'build'/'src',adapt/'engine-src',dirs_exist_ok=True)
stage=adapt/'engine-src'/'ui'/'moonfallStage.ts'
s=stage.read_text(encoding='utf-8')
def edit(old,new):
 global s
 assert s.count(old)==1,old
 s=s.replace(old,new)
edit('export function createMoonfallStage(draft?: MoonfallSettings) {','export function createMoonfallStage(draft?: MoonfallSettings, host?: { fontStack: () => string; maxDpr: () => number }) {')
edit('const offFont = onLyricFont(fontsChanged);','const offFont = host ? () => {} : onLyricFont(fontsChanged);\n  let hostDpr = host?.maxDpr() ?? Infinity;')
edit("lyricFontStack(font, ch, 'moonfall')","(host?.fontStack() || lyricFontStack(font, ch, 'moonfall'))")
edit("lyricFontStack(font, caption, 'moonfall')","(host?.fontStack() || lyricFontStack(font, caption, 'moonfall'))")
edit('dpr = min(2, maxWidth / W, (maxWidth * 0.67) / H, max(devicePixelRatio, renderQuality === 2 ? 1.5 : 1));','dpr = min(2, hostDpr, maxWidth / W, (maxWidth * 0.67) / H, max(devicePixelRatio, renderQuality === 2 ? 1.5 : 1));')
edit('const resized = W !== root.clientWidth || H !== root.clientHeight || settings.quality !== renderQuality;', 'const nextHostDpr = host?.maxDpr() ?? Infinity;\n    const resized = W !== root.clientWidth || H !== root.clientHeight || settings.quality !== renderQuality || hostDpr !== nextHostDpr;\n    hostDpr = nextHostDpr;')
edit('needsFrame: controls.needsFrame,','needsFrame: controls.needsFrame,\n    invalidateFonts: fontsChanged,')
stage.write_text(s,encoding='utf-8')
entry=adapt/'engine-src'/'moonfallEngineEntry.ts'
s=entry.read_text(encoding='utf-8')
s=s.replace("import { invalidateLyricFont, setFoliaFontStack } from './ui/lyricFont';\n",'')
s=s.replace('fontStack?: string;','fontStack?: string;\n  maxDpr?: () => number;')
s=s.replace("  setFoliaFontStack(options.fontStack ?? '');\n  const draft = options.draft;\n  const stage = createMoonfallStage(draft);","  let fontStack = options.fontStack ?? '';\n  const draft = options.draft;\n  const stage = createMoonfallStage(draft, {fontStack: () => fontStack, maxDpr: options.maxDpr ?? (() => Infinity)});")
s=s.replace("      if (!disposed) setFoliaFontStack(String(stack ?? ''));","      if (!disposed && fontStack !== String(stack ?? '')) { fontStack = String(stack ?? ''); stage.invalidateFonts(); }")
s=s.replace('      if (!disposed) invalidateLyricFont();','      if (!disposed) stage.invalidateFonts();')
assert 'setFoliaFontStack' not in s and 'invalidateLyricFont' not in s
entry.write_text(s,encoding='utf-8')
# Only pure upstream palette functions; uplevel host obtains cover pixels using approved existing pipeline.
palette=(src/'palette.mjs').read_text(encoding='utf-8')
palette=palette[:palette.index('const sampleImage =')]
palette=palette.replace('const CACHE_LIMIT = 12;\nconst cache = new Map();\nconst inflight = new Map();\n','')
palette += '\n/** TingYu host adapter: exact upstream quantization on an already obtained bounded pixel buffer. */\nexport const coverColorsOfPixels = pixels => pixels instanceof Uint8ClampedArray && pixels.length <= 40000 ? quantize(pixels) : null;\n'
(adapt/'MoonfallPalette.mjs').write_text(palette,encoding='utf-8')
for f in ['settings.mjs','i18n.mjs','wordcolors.mjs']:
 shutil.copyfile(src/f, adapt/('Moonfall'+f[0].upper()+f[1:]))
p=adapt/'MoonfallSettings.mjs'; s=p.read_text(encoding='utf-8').replace("'./i18n.mjs'","'./MoonfallI18n.mjs'"); p.write_text(s,encoding='utf-8')
print('source copies ready')
