# Media3 USB PCM sink patch

Source: Google Maven androidx.media3:media3-exoplayer:1.11.1 sources.jar, `androidx/media3/exoplayer/audio/DefaultAudioSink.java`.

License: Apache-2.0 (upstream copyright/license retained in Java).
Upstream file SHA-256: `a918358e0264e8768bd0c3ddcac51ed10b13e6f2b1cfb2bc97aab6d7f83e28c4`.

The renamed USB-only UsbPcmAudioSink reuses Media3 buffering, draining, timestamps, stall recovery and AudioOutput lifecycle. Bounded changes query literal PCM support, omit int16/float converters and the startup software volume ramp, run host processors at native depth, and omit Sonic/silence skipping to retain unity speed/pitch and every frame. Deprecated AudioTrack provider interfaces are imported from DefaultAudioSink to remain compatible with the pinned Media3 helpers. System output uses unmodified DefaultAudioSink. Compare the pinned upstream source when upgrading. Hardware delivery remains unverified.
