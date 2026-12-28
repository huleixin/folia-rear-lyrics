# Source and modifications
Source: https://github.com/furry-maimai-fork/letterpress
Commit: `5c82c5807a2f474a582b54b6d3c3c6a8bb43dfee` (upstream `1.1.9`)
License: GNU AGPL v3 (see `original/LICENSE`). Original code by furry-maimai-fork and credited upstream contributors.
The `original/` directory retains the source files retrieved at the pinned commit; screenshots and preview imagery are deliberately not bundled. Adapted executable source lives in `src/components/visualizer/workshop/thirdBatch/upstream/letterpress/` and is compiled offline by the repository's fixed-engine build. Resource catalog packages contain only bounded declarative settings and IDs.
Original Aria implementation and packaging attributed in upstream README. Tingyu changes: isolated CSS scope (regenerate `scoped-styles.mjs` from `upstream-styles.css` using `make-scoped-styles.mjs`), host-authoritative lyric/resize clock, local deterministic flight/return animation, content-safe paper layout, live font/subtitle/visibility controls, no external timer or script.
