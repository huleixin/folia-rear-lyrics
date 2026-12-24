# Word Tide / 字潮 — Tingyu independent adaptation audit

Public reference checked on 2026-12-24:
* https://folium-compound.cielaniska.top/ — Word Tide, Folium module ID zichao, version 1.5.1, reviewed commit 43403d6eaacf.
* https://github.com/furry-maimai-fork/zichao/commit/43403d6eaacfa5028a65f19edfe4948084475c80
  (API-verified full SHA, committed 2026-12-14T02:12:34Z).
* GitHub license endpoint at that exact SHA: LICENSE blob
  be3f7b28e564e7dd05eaf59d64adba1a4065ac0e, SPDX AGPL-3.0.
* https://github.com/furry-maimai-fork/zichao — README states the implementation uses
  original Muci layout/director scripts, parameter expressions, decor definitions
  and LUT data. Original referenced project: https://github.com/kmgcc/Muci
  (current license LICENSE.txt same blob SHA above, SPDX AGPL-3.0).
* Market description and repository README describe lyric-token poster layouts,
  lyric clock-synchronized motion, camera transitions and grading. The exact
  original Muci asset revision and complete asset attribution chain were not
  established; a release license string alone is not an asset-provenance audit.

No upstream renderer source, expressions, scripts, fonts, images, decorations,
LUTs, videos, songs or asset bundles were imported. The new fixed local painter,
src/components/visualizer/workshop/secondBatch/WordTide.ts, implements an
**independent behavior-inspired** typographic design using only host-projected
lyrics, real lyric timings/optional audio, existing theme fonts and native
Canvas2D.

It provides sixteen separately designed poster arrangements, timed word reveal,
restrained camera motion, procedural theme-based backdrop, transparent mode,
editorial and kinetic layout selections, text scale and intensity, independently
clipped rear reading region and translation/romanization. No Node runtime,
network request, third-party binary, GPU shader, dynamic downloaded executable
code, or extra continuous scheduling is introduced.

It is not a pixel-equivalent Muci renderer and does not claim original
heat-wave shader, 3D LUT/post-processing, optical distortion, real cinematic
export, or all of the original 1.5.1 settings. Label as an independent Tingyu
adaptation rather than implying verbatim upstream or official endorsement.
The implementation and corresponding test sources are covered by Tingyu's
AGPL-3.0 license and are to be included in the corresponding-source artifact.
