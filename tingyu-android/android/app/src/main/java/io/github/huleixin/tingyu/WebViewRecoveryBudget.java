package io.github.huleixin.tingyu;

// Process-local budget for main WebView renderer recovery; independent of Activity recreation.
final class WebViewRecoveryBudget {
    static final int MAX_RECOVERIES = 3;
    static final long WINDOW_MS = 60_000L;
    private long lastDeathAt = -1;
    private int consecutive;

    synchronized int recordDeath(long now) {
        if (lastDeathAt < 0 || now < lastDeathAt || now - lastDeathAt > WINDOW_MS) consecutive = 0;
        lastDeathAt = now;
        if (consecutive <= MAX_RECOVERIES) consecutive++;
        return consecutive;
    }

    synchronized void reset() {
        lastDeathAt = -1;
        consecutive = 0;
    }
}
