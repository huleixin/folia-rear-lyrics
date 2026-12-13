package io.github.huleixin.tingyu.playback;

/** One event-driven reconnect window for the current track and its immediate successor. */
final class PlaybackNetworkWait {
    static final long TIMEOUT_MS = 120_000L;
    enum Result { IGNORE, RESUME, EXPIRE }

    private long deadline;
    private boolean used;

    boolean begin(long now) {
        if (used) return false;
        used = true;
        deadline = now + TIMEOUT_MS;
        return true;
    }

    boolean waiting() { return deadline != 0L; }

    Result onSignal(long now, boolean connected, boolean mayResume) {
        if (!waiting()) return Result.IGNORE;
        if (!mayResume) {
            deadline = 0L;
            return Result.IGNORE;
        }
        if (now >= deadline) {
            deadline = 0L;
            return Result.EXPIRE;
        }
        if (!connected) return Result.IGNORE;
        deadline = 0L;
        return Result.RESUME;
    }

    void reset() {
        deadline = 0L;
        used = false;
    }
}
