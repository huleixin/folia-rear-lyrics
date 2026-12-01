package io.github.huleixin.tingyu.playback;

import androidx.media3.common.Format;
import androidx.media3.common.PlaybackException;
import androidx.media3.exoplayer.ExoPlaybackException;

/**
 * Extracts bounded, redacted runtime diagnostic details (class, message, cause chain,
 * top stack frames, failing check summary, renderer/format) from Media3 {@link PlaybackException}s
 * so errors such as 1004 ({@code ERROR_CODE_FAILED_RUNTIME_CHECK}) never disappear behind a bare code.
 */
public final class PlaybackExceptionDetails {

    public static final class Details {
        public final String exceptionClass;
        public final String message;
        public final String causeChain;
        public final String failingCheck;
        public final String stackTop;
        public final String renderer;
        public final String rendererFormat;

        public Details(
            String exceptionClass,
            String message,
            String causeChain,
            String failingCheck,
            String stackTop,
            String renderer,
            String rendererFormat
        ) {
            this.exceptionClass = exceptionClass;
            this.message = message;
            this.causeChain = causeChain;
            this.failingCheck = failingCheck;
            this.stackTop = stackTop;
            this.renderer = renderer;
            this.rendererFormat = rendererFormat;
        }
    }

    private PlaybackExceptionDetails() {}

    public static Details describe(Throwable error) {
        if (error == null) {
            return new Details("", "", "", "", "", "", "");
        }
        String topClass = error.getClass().getSimpleName();
        String topMsg = scrub(error.getMessage());

        StringBuilder causes = new StringBuilder();
        String deepClass = topClass;
        String deepMsg = topMsg;
        Throwable deepest = error;
        Throwable cur = error;
        int depth = 0;
        while (cur != null && depth < 6) {
            deepest = cur;
            String cls = cur.getClass().getSimpleName();
            String msg = scrub(cur.getMessage());
            deepClass = cls;
            if (!msg.isEmpty()) deepMsg = msg;
            if (depth > 0) causes.append(" -> ");
            causes.append(cls);
            if (!msg.isEmpty()) causes.append(": ").append(truncate(msg, 120));
            Throwable next = cur.getCause();
            if (next == cur) break;
            cur = next;
            depth++;
        }

        String stackTop = formatStack(deepest, 8);
        String failingCheck = deepMsg.isEmpty() ? deepClass : (deepClass + ": " + truncate(deepMsg, 140));

        String renderer = "";
        String rendererFormat = "";
        if (error instanceof ExoPlaybackException) {
            ExoPlaybackException exo = (ExoPlaybackException) error;
            if (exo.rendererName != null) renderer = exo.rendererName;
            Format fmt = exo.rendererFormat;
            if (fmt != null) {
                rendererFormat = (fmt.sampleMimeType == null ? "?" : fmt.sampleMimeType)
                    + "@" + fmt.sampleRate + "Hz/" + fmt.channelCount + "ch/enc=" + fmt.pcmEncoding;
            }
        } else if (error instanceof PlaybackException) {
            PlaybackException pe = (PlaybackException) error;
            if (topMsg.isEmpty() && deepMsg.isEmpty()) {
                topMsg = pe.getErrorCodeName();
            }
        }

        return new Details(
            topClass,
            truncate(topMsg, 200),
            truncate(causes.toString(), 480),
            truncate(failingCheck, 180),
            truncate(stackTop, 480),
            renderer,
            rendererFormat
        );
    }

    private static String formatStack(Throwable t, int maxFrames) {
        if (t == null) return "";
        StackTraceElement[] frames = t.getStackTrace();
        if (frames == null || frames.length == 0) return "";
        StringBuilder sb = new StringBuilder();
        int count = 0;
        // Prefer project/audio/media3 frames first so Preconditions wrappers don't hide the call site.
        for (int pass = 0; pass < 2 && count < maxFrames; pass++) {
            for (StackTraceElement el : frames) {
                if (count >= maxFrames) break;
                String cn = el.getClassName();
                boolean relevant = cn.startsWith("org.ostrichbat2k.")
                    || cn.startsWith("io.github.huleixin.tingyu.")
                    || cn.startsWith("androidx.media3.exoplayer.audio.");
                if ((pass == 0 && relevant) || (pass == 1 && !relevant)) {
                    if (sb.length() > 0) sb.append(" | ");
                    int dot = cn.lastIndexOf('.');
                    String shortClass = dot >= 0 ? cn.substring(dot + 1) : cn;
                    sb.append(shortClass).append('.').append(el.getMethodName())
                        .append(':').append(el.getLineNumber());
                    count++;
                }
            }
        }
        return sb.toString();
    }

    public static String scrub(String raw) {
        if (raw == null) return "";
        String s = raw.replaceAll("https?://[^\\s)\"']+", "<url>")
            .replaceAll("(?i)(token|cookie|auth(?:orization)?|key|secret|serial(?:_number|Number)?)\\s*[=:]\\s*[^,;\\s)]+", "$1=[REDACTED]")
            .replace('\r', ' ')
            .replace('\n', ' ')
            .trim();
        return s;
    }

    private static String truncate(String s, int maxLen) {
        if (s == null || s.length() <= maxLen) return s == null ? "" : s;
        return s.substring(0, Math.max(0, maxLen - 3)) + "...";
    }
}
