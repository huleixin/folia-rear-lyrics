// Cocteau Dreams settings schema (host-rendered form). Values come back already merged with
// defaults and clamped. The defaults below are the author's tuned "signature" preset:
// cover hidden, few but large bright lights, maximum fluid/text depth, low grain and
// halftone, and a low render scale for a smooth frame rate on modest GPUs.
const L = (en, es) => ({ en, es });
const num = (key, en, es, min, max, step, def, group, desc) => ({
  key, type: 'number', label: L(en, es), min, max, step, defaultValue: def,
  group: L(...group), ...(desc ? { description: L(...desc) } : {}),
});

const G_COVER = ['Cover', 'Portada'];
const G_LIGHTS = ['Lights & trails', 'Luces y estelas'];
const G_TEXT = ['Lyrics (3D font)', 'Letra (fuente 3D)'];
const G_FX = ['Effects & texture', 'Efectos y textura'];
const G_PERF = ['Performance', 'Rendimiento'];

const G_PRESET = ['Preset', 'Preset'];

/**
 * Intensity presets. Soft / Normal / Intense override the sliders below (visual intensity and render cost);
 * Custom uses the sliders. Cover on/off, fit, brightness and the stats overlay are never part of a preset.
 */
export const PRESETS = {
  soft: { particles: 1500, lightSize: 1.0, lightGain: 0.8, trailLength: 0.4, ribbons: 0.15, ribbonMatch: true, flow: 0.6, textSize: 1.0, lyricFluid: 0.5, lyricBlend: 0.45, layoutVariety: 0.25, depthLayers: 12, extrusion: 0.5, soundMotion: 0.5, intensity: 0.5, variation: 0.35, grain: 0.4, halftone: 0.25, metaballs: 0.1, fluid: 0.5, renderScale: 1.0, trailScale: 0.5, extrudeBands: 0.4, sparks: 0.5 },
  normal: { particles: 3000, lightSize: 1.2, lightGain: 1.0, trailLength: 0.55, ribbons: 0.15, ribbonMatch: true, flow: 1.0, textSize: 1.2, lyricFluid: 1.0, lyricBlend: 0.7, layoutVariety: 0.6, depthLayers: 24, extrusion: 1.0, soundMotion: 1.0, intensity: 1.0, variation: 0.6, grain: 0.6, halftone: 0.25, metaballs: 0.1, fluid: 1.0, renderScale: 1.0, trailScale: 0.5, extrudeBands: 0.6, sparks: 1.0 },
  intense: { particles: 1000, lightSize: 2.5, lightGain: 1.7, trailLength: 1.0, ribbons: 0.15, ribbonMatch: true, flow: 2.0, textSize: 1.6, lyricFluid: 2.0, lyricBlend: 1.0, layoutVariety: 1.0, depthLayers: 64, extrusion: 2.0, soundMotion: 2.0, intensity: 2.0, variation: 1.0, grain: 0.35, halftone: 0.25, metaballs: 0.1, fluid: 2.0, renderScale: 0.6, trailScale: 0.35, extrudeBands: 0.75, sparks: 2.0 },
};

export const SETTINGS = [
  {
    key: 'preset', type: 'select', label: L('Preset', 'Preset'), group: L(...G_PRESET), defaultValue: 'normal',
    description: L('Soft, Normal and Intense set every intensity and quality slider below for you; choose Custom to use the sliders yourself. Show cover, fit and brightness are not affected.',
      'Soft, Normal e Intense ajustan por vos todos los sliders de intensidad y calidad de abajo; elegí Custom para usar los sliders. Mostrar portada, ajuste y brillo no se ven afectados.'),
    options: [
      { value: 'soft', label: L('Soft: gentle, light on the GPU', 'Soft: suave y liviano para la GPU') },
      { value: 'normal', label: L('Normal: balanced', 'Normal: equilibrado') },
      { value: 'intense', label: L('Intense: full psychedelia, heavy extrusion', 'Intense: psicodelia total, extrusión pesada') },
      { value: 'custom', label: L('Custom: use the sliders below', 'Custom: usar los sliders de abajo') },
    ],
  },
  {
    key: 'fit', type: 'select', label: L('Cover fit', 'Ajuste de la portada'), group: L(...G_COVER), defaultValue: 'cover',
    description: L('Fill screen crops the edges; contain never stretches or crops the cover and fills the sides with a blurred extension of it.',
      'Llenar pantalla recorta los bordes; contain nunca estira ni recorta la portada y rellena los lados con una extensión desenfocada de ella.'),
    options: [
      { value: 'contain', label: L('Contain (no crop, no stretch)', 'Contain (sin recorte ni estiramiento)') },
      { value: 'cover', label: L('Fill screen (crops edges)', 'Llenar pantalla (recorta bordes)') },
    ],
  },
  {
    key: 'showCover', type: 'boolean', label: L('Show cover', 'Mostrar portada'), group: L(...G_COVER), defaultValue: false,
    description: L('Off = no backdrop at all: only the lights and lyrics are drawn, on a transparent background (host background / alpha export). The Cocteau Dreams signature preset ships with the cover off, so the living film, ribbons and glyphs carry the whole picture.',
      'Apagado = sin fondo: solo luces y letra sobre fondo transparente (fondo del host / exportación con alpha). El preset insignia de Cocteau Dreams viene con la portada apagada, para que la película viva, las cintas y los glifos lleven toda la imagen.'),
  },
  num('brightness', 'Cover brightness', 'Brillo de la portada', 0.4, 1.4, 0.01, 1.0, G_COVER),

  num('particles', 'Light particles', 'Partículas de luz', 500, 60000, 500, 3000, G_LIGHTS,
    ['A small, fast population: the look comes from large bright lights and long trails, not from thousands of dust motes (the simulation runs on the CPU).', 'Una población pequeña y rápida: el look viene de luces grandes y brillantes con estelas largas, no de miles de motas (la simulación corre en CPU).']),
  num('lightSize', 'Light size', 'Tamaño de las luces', 0.4, 3, 0.05, 1.2, G_LIGHTS),
  num('lightGain', 'Light brightness', 'Brillo de las luces', 0.2, 3, 0.05, 1.0, G_LIGHTS),
  num('trailLength', 'Trail length', 'Largo de las estelas', 0, 1, 0.01, 0.55, G_LIGHTS),
  num('ribbons', 'Light ribbons opacity', 'Opacidad de las cintas de luz', 0, 2, 0.05, 0.15, G_LIGHTS,
    ['The translucent smoke-ribbons / green caustic lines in the background. 0 = hidden. The signature preset keeps them barely-there, as a whisper under the lights.', 'Las cintas de humo / líneas cáusticas verdes del fondo. 0 = ocultas. El preset insignia las deja casi invisibles, como un susurro bajo las luces.']),
  {
    key: 'ribbonMatch', type: 'boolean', label: L('Ribbons match the lights', 'Cintas del color de las luces'), group: L(...G_LIGHTS), defaultValue: true,
    description: L('The ribbons / veins / rings take the colour of the light particles instead of their own green and violet.', 'Las cintas / venas / anillos toman el color de las partículas de luz en vez de su verde y violeta propios.'),
  },
  num('flow', 'Fluid motion', 'Movimiento fluido', 0, 2, 0.05, 1.0, G_LIGHTS),

  num('extrudeBands', 'Banded extrusion', 'Extrusión en bandas de color', 0, 1, 0.05, 0.6, G_TEXT,
    ['Cel-style colour bands with thin outlines along the 3D depth (palette from the cover). 0 = the previous soft shading.', 'Bandas de color estilo cel con finos contornos en la profundidad 3D (paleta de la portada). 0 = el sombreado suave anterior.']),
  num('sparks', 'Shard sparks', 'Chispas', 0, 2, 0.05, 1.0, G_TEXT,
    ['Small capsule-shaped shards that fly off the letters as each word is sung and off the leaving line. 0 = none.', 'Pequeñas astillas que salen disparadas de las letras al cantar cada palabra y de la línea que se va. 0 = ninguna.']),
  num('textSize', 'Text size', 'Tamaño del texto', 0.5, 2.2, 0.05, 1.2, G_TEXT),
  num('lyricFluid', 'Lyric fluid motion', 'Movimiento fluido de la letra', 0, 2, 0.05, 1.0, G_TEXT,
    ['How strongly the letters ride the same kind of flow as the lights (no glitch).', 'Cuánto fluyen las letras con el mismo tipo de flujo que las luces (sin glitch).']),
  num('lyricBlend', 'Fuse with cover', 'Fusión con la portada', 0, 1, 0.05, 0.7, G_TEXT,
    ['0 = clean lettering, 1 = the letters take the cover\'s colours and blend into it (readability drops).', '0 = letra limpia, 1 = las letras toman los colores de la portada y se funden con ella (baja la legibilidad).']),
  num('layoutVariety', 'Layout variety', 'Variedad de composición', 0, 1, 0.05, 0.6, G_TEXT,
    ['How often a line leaves the centred layout: aligned left / right, high / low, stacked words, stairs, tilt.', 'Cada cuánto una línea deja el centrado: alineada, arriba / abajo, palabras apiladas, escalera, inclinada.']),
  num('depthLayers', '3D depth layers', 'Capas de profundidad 3D', 1, 64, 1, 24, G_TEXT,
    ['Extrusion slices per glyph, front to back. The signature preset uses the full 64; the renderer optimises the cost by sampling most slices coarsely and the front face finely.', 'Rebanadas de extrusión por glifo, de frente a fondo. El preset insignia usa las 64 completas; el render optimiza el coste muestreando casi todo el volumen grueso y solo la cara frontal fina.']),
  num('extrusion', 'Extrusion depth', 'Profundidad de extrusión', 0, 2, 0.05, 1.0, G_TEXT),
  num('soundMotion', 'Position by sound', 'Posición según el sonido', 0, 2, 0.05, 1.0, G_TEXT,
    ['Moves, scales and tilts the lyrics with bass / voice.', 'Mueve, escala e inclina la letra con graves / voz.']),

  num('intensity', 'Effect intensity', 'Intensidad de efectos', 0, 2, 0.05, 1.0, G_FX,
    ['Overall strength of the scene effects. Lower = calmer.', 'Fuerza general de los efectos de escena. Menos = más calmo.']),
  num('variation', 'Variation over time', 'Variación en el tiempo', 0, 1, 0.05, 0.6, G_FX,
    ['How often the look changes scene (0 = never).', 'Cada cuánto cambia de escena (0 = nunca).']),
  num('grain', 'Film grain', 'Grano de película', 0, 1.5, 0.05, 0.6, G_FX),
  num('halftone', 'Halftone', 'Halftone', 0, 1.5, 0.05, 0.25, G_FX),
  num('metaballs', 'Metaballs (layer clash)', 'Metaballs (choque de capas)', 0, 1.5, 0.05, 0.1, G_FX),
  num('fluid', 'Fluid warp', 'Deformación fluida', 0, 2, 0.05, 1.0, G_FX),

  num('renderScale', 'Render scale', 'Escala de render', 0.4, 2, 0.05, 1.0, G_PERF,
    ['Resolution multiplier of the whole picture (2 = supersampled). The signature preset renders at 0.60× — the trails hide the softness and the frame rate stays high.', 'Multiplicador de resolución de toda la imagen (2 = supermuestreo). El preset insignia renderiza a 0,60×: las estelas disimulan la suavidad y los fps se mantienen altos.']),
  num('trailScale', 'Trail resolution', 'Resolución de las estelas', 0.25, 1, 0.05, 0.5, G_PERF),
  {
    key: 'showStats', type: 'boolean', label: L('Show stats (version, fps, memory)', 'Mostrar stats (versión, fps, memoria)'),
    group: L(...G_PERF), defaultValue: false,
  },
];

export function readSettings(raw) {
  const out = {};
  for (const s of SETTINGS) {
    const v = raw ? raw[s.key] : undefined;
    if (s.type === 'number') {
      const n = Number.isFinite(v) ? v : s.defaultValue;
      out[s.key] = Math.min(s.max, Math.max(s.min, n));
    } else if (s.type === 'select') {
      out[s.key] = s.options.some((o) => o.value === v) ? v : s.defaultValue;
    } else {
      out[s.key] = typeof v === 'boolean' ? v : s.defaultValue;
    }
  }
  // a preset overrides the intensity / quality sliders (clamped like any slider)
  const p = PRESETS[out.preset];
  if (p) for (const [k, v] of Object.entries(p)) { const d = SETTINGS.find((s) => s.key === k); if (d) out[k] = typeof v === 'number' ? Math.min(d.max, Math.max(d.min, v)) : v; }
  return out;
}
