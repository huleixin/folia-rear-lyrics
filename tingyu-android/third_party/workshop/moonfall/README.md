# Moonfall/月落星阶 — TingYu trusted compiled adapter

- Original Folium market identity: moonfall 1.4.0, furry-maimai-fork.
- Market tree commit: 681bee3ea5842a57f39ddd99c4fa3f0f03ec3d2d; code pinned from community moonfall directory; original complete audited directory preserved in folium-original.
- Original upstream: KaFuuChino2006/Zilux2, v1.4.0 release 89dd6d5, checkout 68af6449b5550629dbccd9e124009f2ace15d4a9. Exact license AGPL-3.0-only; upstream full notice and original/modified vendor source/patch provided in folium-original/vendor/build. No runtime image/font/other project code bundled.
- TingYu modifications 2026-12-22: standard compiled host adapter only; per-engine font instance rather than shared global, optional host DPR cap, original 69 settings retained; pure cover quantizer only, using actual host-owned bounded image pixels; host existing translation/harmony/background overlays; no module URL/fetch/network/storage access or remote scripts. Rear pointer input intentionally disabled to protect app-owned rear interaction and camera/system controls. LSP/theme unsupported.
- Engine build: from modified engine-src/moonfallEngineEntry.ts, using Rolldown v1.2.11: rolldown <entry> --format esm --platform browser --file MoonfallEngine.mjs; prepend the SPDX/license attribution preserved by build-engine.ps1.
- Generated engine SHA-256: b642a18ef3a383f49bdde066d20c84894475d4a55cc1564085913e82c831a972
- Build and integration scripts included. Engine source re-usable independently; full TingYu corresponding source and build/install documentation must be conveyed to every APK recipient as applicable by AGPL; this module bundle alone is not an assertion that full APK distribution obligations are met.
- No proprietary third-party assets or test keys included. Runtime uses host font stack and existing selected song's cover color only; if unavailable falls back original fixed palette.

## 2026-12-22 rear viewport fit
The engine paints the full rear panel. Host-provided rearContent bounds drive the orbital text search, clip lyric drawing, and position the subtitle and harmony overlays. Geometry changes invalidate cached text mounts, including while paused. Flight, lyric timing, scene effects and front rendering are preserved. Build using tingyu-modified/build-engine.ps1 and pinned Rolldown 1.2.11.
