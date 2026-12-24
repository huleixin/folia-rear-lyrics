# Vinyl fidelity v2 attribution

Reference: pomepii / Zhangyx0824, Folium vinyl-disc 1.8.0, immutable Git commit `8c8a3acc4ee5d21b84bc646e60ec48f59c40922c`.
- https://github.com/Zhangyx0824/folia-mod-vinyl-disc/blob/8c8a3acc4ee5d21b84bc646e60ec48f59c40922c/vinyl-disc/client.mjs
- MIT Copyright (c) 2026 pomepii; corresponding license is `LICENSE` in this directory and public license `vinyl-disc-MIT.txt`.

The v2 host-owned Canvas painter `VinylFidelity.ts` adapts the actual MIT renderer's layout proportions, materials, conic reflection, SVG tonearm path and glass capsule coordinates, metadata header, line window / opacity, per-word timing, and all original stage-specific settings. The unmodified v1 independent painter remains for legacy installed resources. v2 uses projected current-track lyrics and trusted supplied cover only; no original client.mjs executes in the app, no external media or preview JPG is included, no remote scripts, and no runtime network request. The original renderer is run separately for a synthetic, silent fixture comparison; its static preview JPG is not redistributed.

Front stage follows the actual source default geometry. Rear stage uses the host camera-safe region for the foreground and preserves the full-panel background. Canvas rendering has minor rasterization/typography differences from DOM/SVG and uses a deterministic host playback clock rather than CSS animation wall time. The source 900ms cubic-bezier(0.3,1.2,0.45,1) tonearm movement is retained by a bounded app-owned per-canvas motion state; only this renderer asks the existing visible frame host for remaining paused frames, then stops. The active lyric entrance follows the original 320ms cubic-bezier(0.2,0.8,0.3,1) using playback time. Physical rear display remains unverified.
