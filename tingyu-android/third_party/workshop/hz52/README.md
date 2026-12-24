# 52Hz — 听屿 mobile adaptation

- Upstream work: **52Hz** / `visualizer52hz` v1.0.1, by **Folia Mod Samples / Folium maintainers**.
- Market: https://folium-compound.cielaniska.top/ (52Hz official module, v1.0.1).
- Current corresponding listing source: https://github.com/chthollyphile/folium-compound/tree/94cf81dca787da4e5e15e8687a72a82ce7e1d4a6/mods/official/visualizer52hz.
- Licensing provenance: https://github.com/chthollyphile/folia-major/tree/62fe53b938ff0ed78cffb253ab5c2f79fdaa4179/mods/visualizer52hz ; root `LICENSE` at that commit, Git blob `be3f7b28e564e7dd05eaf59d64adba1a4065ac0e`, AGPL-3.0. The current Folium catalog repository does not itself expose a root license (GitHub API `/license` returns 404); the historical original is independently established by exact Git blob identity. All fifteen listed entries at the two pinned paths match:

| Entry | Git object SHA |
|---|---|
| beatDetector.mjs | 7872412749279b1e5fbfe34d981085c24c853a6a |
| charTimings.mjs | 6900e300ae667c04c1a7d018b7b3979793590af4 |
| client.mjs | 605d0bf3189a8ac486382dc4c2222195d3ea5cff |
| distanceField.mjs | 816ee62a19b4036d36baa56b8de6d672504adf08 |
| folium.sig.json | cc2a52e182759f8a25f5a525a4c0cc35c3ac5b2c |
| lineLayout.mjs | fce83e328342e060eb3d463f9d65336112e3d2ab |
| lyricText.mjs | 39194d3111afb49081aaba2860617ed561efc806 |
| mod.json | 88d167ddd923b3c9e1a41ba309b7e10cba6ea79a |
| pithShape.mjs | 068f01952c36e2ce4a08431e0d4900ba16b0c5fa |
| ponder.mjs | 0724d90341353d0294988a0045e407bbade5a711 |
| preview.jpg | 5a18d9060f42a9eaeea1eab552d9663e105a455b |
| random.mjs | 989842bfe930c9f29798126f3ed5e4da0b17bd64 |
| rippleFilter.mjs | 4adf7ca54d3d13110571a3fcb7afe28b130d8e08 |
| stage.mjs | fb2a0b1d76fbc055dc2a29567e2b57eb34451433 |
| vendor tree | 07a4cfacf3ecfd32381151749199c65be7d7109d |

## Implementation and scope

The bundled source is `src/components/visualizer/workshop/secondBatch/Hz52.ts` under AGPL-3.0. It uses an independently written Canvas2D renderer informed by the verified upstream's behavior. No original module source, vendor Pixi bundle, preview artwork, tutorial, downloaded executable asset, arbitrary network URL, or copyrighted music was copied into the renderer or runtime pack.

- Outward glyph-proximity waves follow the song clock and true low-end onsets from projected audio data; actual loudness affects width and alpha.
- Instrumental/no-current-line uses deterministic an irregular pith with honest track metadata; absent audio gives explicitly static contours, not simulated beat data.
- Current whole lyric line displays together, per-grapheme brightening uses projected word timing, preserving unmatched punctuation and full source text. Caption display follows host translation mode.
- Actual upstream uses Pixi GPU field textures, history shader, glyph scatter, pulse fallback in silence, and a separate Folium Ponder tutorial. This bounded Canvas2D adaptation intentionally does not execute the upstream module/import host APIs, and is **not** represented as a pixel-identical port. Real unavailable spectrum never creates a fictitious beat.
- Full panel background, separately clipped text safe area, track-specific reset, bounded live ring history, static/paused behavior, and low-quality grid cap fit mobile and back-display constraints.
- Source license text is identical to the verified root AGPL Git blob and included here; full corresponding source must accompany the released application and resource package as applicable. No separate third-party asset redistribution needed for this renderer.
