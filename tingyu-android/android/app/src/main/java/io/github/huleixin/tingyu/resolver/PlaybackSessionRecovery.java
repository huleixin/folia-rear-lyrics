package io.github.huleixin.tingyu.resolver;

import android.os.SystemClock;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

/** One recovery per provider and credential generation. Only explicit authentication failures enter here. */
final class PlaybackSessionRecovery {
    private static final long COOLDOWN_MS = 45_000L;
    private final Map<String, Attempt> providers = new HashMap<>();

    private static final class Attempt {
        final long revision;
        final long started;
        final CompletableFuture<Boolean> result = new CompletableFuture<>();
        Attempt(long revision, long started) { this.revision = revision; this.started = started; }
    }

    boolean recover(String provider, long revision, BooleanSupplier action) {
        Attempt attempt;
        boolean owner = false;
        synchronized (providers) {
            long now = SystemClock.elapsedRealtime();
            attempt = providers.get(provider);
            if (attempt == null || (attempt.result.isDone()
                    && (attempt.revision != revision || now - attempt.started >= COOLDOWN_MS))) {
                attempt = new Attempt(revision, now);
                providers.put(provider, attempt);
                owner = true;
            } else if (attempt.revision != revision || attempt.result.isDone()) {
                return false;
            }
        }
        if (owner) {
            boolean recovered = false;
            try {
                recovered = ResolverCredentials.revision() == revision && action.getAsBoolean();
            } catch (RuntimeException ignored) {
                // Recovery failures keep the original authentication diagnosis.
            } finally {
                attempt.result.complete(recovered);
            }
            return recovered;
        }
        try {
            return attempt.result.get(11, TimeUnit.SECONDS);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return false;
        } catch (Exception ignored) {
            return false;
        }
    }
}
