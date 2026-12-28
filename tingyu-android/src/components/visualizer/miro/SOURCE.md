# Miro (米偌) mobile port

- Original Folia visualizer: https://github.com/chthollyphile/folia-major/tree/v0.8.6/src/components/visualizer/miro ; release commit 770fe5c, original introduction #1559 (eb0ca58), AGPL-3.0. Retains its paper color palette, flowing waves, dual-subtitle layout, page fades, timing and settings semantics.
- `miroPaper.ts` and `miroTiming.ts` adapted from the above corresponding source. `VisualizerMiro.tsx` is the mobile adaptation. New model-free `miroInk.ts` and `miroSnow.ts` use Tingyu's own procedural Canvas2D rendering. The reveal follows the real glyph shape but **does not predict true CJK stroke order**. No Bihua/CC BY-NC-ND model weights or dependencies, no original restricted handwriting service, no third-party scene assets.
- Snow-night implementation uses independently drawn perspective silhouettes, lamps, and snow on the actual lyric timeline, not the upstream WebGL night-city shader. Its particular skyline is different.
- Fonts follow the user's existing theme font stack and fallback, no new font files. No network or dynamic executable resources.
- Corresponding source distributed under repository AGPL license; preserve attribution and include this directory with app/theme corresponding-source releases.
