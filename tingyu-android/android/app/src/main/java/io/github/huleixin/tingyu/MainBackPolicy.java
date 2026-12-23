package io.github.huleixin.tingyu;

// android/app/src/main/java/io/github/huleixin/tingyu/MainBackPolicy.java
// Conservative until JS reports a root page; stale bridge messages cannot enable fast Back.
final class MainBackPolicy {
    private long revision = -1;
    private volatile int webLayers = 1;
    synchronized void update(boolean handled, boolean overlay, long nextRevision) {
        if (nextRevision <= revision) return;
        revision = nextRevision;
        webLayers = overlay ? 2 : handled ? 1 : 0;
    }
    boolean needsWebHandler() { return webLayers > 0; }
    boolean hasWebOverlay() { return webLayers == 2; }
}
