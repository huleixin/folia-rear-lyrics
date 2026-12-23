import type { CoverColors } from './coverColors';
import { palettes, type MoonfallSettings } from './moonfallSettings';

function channels(hex: string) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

// Keep the cover hue, compressing the value range for glass and lifting
// the darkest channel for lettering. Near-neutral swatches stay neutral.
function tones(hex: string) {
  const rgb = channels(hex);
  const low = Math.min(...rgb);
  const span = Math.max(...rgb) - low;
  return (floor: number, peak: number) =>
    rgb.map((v) => Math.round(peak - ((peak - floor) * (span + low - v)) / Math.max(42, span))).join(',');
}

export function moonfallPalette(settings: MoonfallSettings, cover: CoverColors | null) {
  const [, gold, pale, sky, nebula] = palettes[settings.palette];
  const [pearl, tint] = [
    ['234,249,255', '128,193,255'],
    ['250,241,255', '192,151,255'],
    ['255,242,233', '255,156,147'],
    [pale, gold],
  ][settings.lyricColor];
  const swatches =
    cover && settings.followCover
      ? [...new Set([cover.dominant, ...cover.palette])].filter((hex) => /^#[\da-f]{6}$/i.test(hex))
      : [];
  if (!swatches.length)
    return {
      gold,
      pale,
      pearl,
      tint,
      sky: channels(sky).join(','),
      nebula,
      mist: '5,26,90',
      horizon: '11,28,90',
      dusk: '20,13,72',
      dust: '24,61,150',
      haze: '35,30,112',
      shaft: '8,38,113',
      star: '175,204,255',
      blue: '113,169,255',
      inkBlue: '119,164,248',
      amber: '231,166,61',
      glass: '23,59,124',
      glassShade: '15,37,89',
      glassEdge: '56,76,120',
      riser: '167,130,65',
      riserShade: '68,63,65',
      riserEdge: '152,109,43',
      moon: '247,203,70',
      moonShadow: '5,21,65',
      moonGlow: '24,59,146',
      phaseShadow: '4,19,53',
      phaseLight: '255,248,211',
      phaseMid: '255,219,128',
      phaseDark: '143,90,52',
      lyricShadow: '2,9,39',
      lyricLight: '255,255,255',
      glint: '255,255,249',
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
    glint: edge(238, 255),
  };
}

type Palette = ReturnType<typeof moonfallPalette>;

export function blendMoonfall(from: Palette, to: Palette) {
  const keys = Object.keys(to) as (keyof Palette)[];
  const pairs = keys.map((key) => [from[key].split(',').map(Number), to[key].split(',').map(Number)]);
  return (amount: number) => {
    const result = { ...to };
    keys.forEach((key, i) => {
      const [a, b] = pairs[i];
      result[key] = a.map((v, j) => Math.round(v + (b[j] - v) * amount)).join(',');
    });
    return result;
  };
}
