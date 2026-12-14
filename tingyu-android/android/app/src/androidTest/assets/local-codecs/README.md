# Local audio codec instrumentation fixtures
All audio is generated locally from an artificial 440 Hz test signal; no copyrighted/user media is present.
The compressed sample files are represented by SHA-256 and independent decoded PCM measurements in source-manifest.json.
The .packets fixtures are ALAC packets from similarly generated synthetic MP4/M4A files. Their format is 24-byte
ALAC magic cookie, big-endian uint32 packet count, then a uint32 packet length + the original packet bytes for every frame.
The alac-precision-golden.json hashes refer to interleaved exact little-endian integer PCM (s16le or packed s24le),
decoded by the independent FFmpeg 9.0.2 desktop reference. The precision probes were generated with nonzero lower
eight bits so a falsely advertised 24-bit stream with 16-bit truncation cannot satisfy the hash.
These assets are androidTest only. They are not bundled into the production app or the user's music collection.
