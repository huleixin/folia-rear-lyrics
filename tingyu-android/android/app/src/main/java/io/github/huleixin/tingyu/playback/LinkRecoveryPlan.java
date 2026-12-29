package io.github.huleixin.tingyu.playback;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/** Per-playing-item budget. No URLs, credentials, global quality preference or queue movement. */
final class LinkRecoveryPlan {
    // Leave room for the existing 15s foreground play acknowledgement timeout.
    static final long MAX_RECOVERY_MS = 12_000L;
    private final List<String> qualities;
    private int cursor, attempts;
    private boolean backupOffered;
    private String current;
    LinkRecoveryPlan(String provider, String actual) {
        List<String> order;
        if ("qq".equals(provider)) {
            order = Arrays.asList("hires", "lossless", "high", "standard", "aac");
            if (Arrays.asList("master", "qq_premium", "atmos_master", "dolby").contains(actual)) {
                order = new ArrayList<>(order);
                order.add(0, actual);
            }
        } else if ("netease".equals(provider)) {
            order = Arrays.asList("jymaster", "hires", "lossless", "exhigh", "standard");
            if ("jymaster".equals(actual)) order = order.subList(1, order.size());
        } else order = Collections.emptyList();
        int index = order.indexOf(actual);
        qualities = index < 0 ? Collections.emptyList() : new ArrayList<>(order.subList(index, order.size()));
        current = actual;
    }
    static boolean matches(int error, int status) {
        return error == PlaybackSkipPolicy.CODE_IO_BAD_HTTP_STATUS && (status == 404 || status == 410);
    }
    boolean supported() { return !qualities.isEmpty(); }
    boolean exhausted() { return cursor >= qualities.size(); }
    int attempts() { return attempts; }
    String current() { return current; }
    boolean offerBackupOnce() { if (!exhausted() || backupOffered) return false; backupOffered=true; return true; }
    String next() { if (exhausted()) return ""; attempts++; return qualities.get(cursor++); }
    long delayMs() { return Math.min(800L, 200L * Math.max(1, attempts)); }
    /** Provider may already negotiate a lower quality. Never reattempt those skipped tiers. */
    void adopted(String actual) {
        int index = qualities.indexOf(actual);
        if (index >= 0) cursor = Math.max(cursor, index + 1);
        current = actual;
    }
}
