package io.github.huleixin.tingyu.playback;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;

import io.github.huleixin.tingyu.resolver.ResolverRegistry;
import io.github.huleixin.tingyu.resolver.SourceResolver;
import io.github.huleixin.tingyu.resolver.SourceResolution;

/**
 * 后台续播编排器 —— 阶段 B 的执行者。
 *
 * 它回答一个之前没人能回答的问题：**当 WebView 一句 JS 都不跑时，谁来给 Media3 下一首。**
 *
 * 触发点全部在原生：Media3 的 `onMediaItemTransition`、`onPlaybackStateChanged`（STATE_ENDED）
 * 和已有的稀疏退避 tick。没有任何一处需要 Capacitor 监听器、React Hook 或 WebView 定时器。
 *
 * 原生根据同步完的逻辑歌单负责 Media3 的下一首。浏览器只在歌单未知或下一首
 * 确实需要兼容处理时参与。原生解析耗尽预算时直接报告错误，不转交同一次请求。
 */
public final class BackgroundContinuation {

    public enum Decision {
        /** 原生自己去取下一首的地址。 */
        TAKE_OVER,
        /** Media3 already holds a playable successor. */
        QUEUE_READY,
        /** 这个音源原生解析不了，回落到原来的 JS 通道（不是失败，也不是结束）。 */
        FALLBACK_TO_JS,
        /** A native resolver exhausted its own bounded recovery. */
        NATIVE_UNAVAILABLE,
        /** The Android service is waiting for the default network to be usable again. */
        WAIT_FOR_NETWORK,
        /** 逻辑歌单到头，或者用户主动暂停。 */
        STOP
    }

    /** 决策输入。全部是原生可观测的量，因此决策本身是纯函数、可在 JVM 上直接测。 */
    public static final class Facts {
        public int remaining;
        public boolean ended;
        public boolean desiredPaused;
        /** 原生是否知道现在播的是谁、后面还有谁。 */
        public boolean ledgerCanDecide;
        /** 逻辑歌单里确实还有下一首（不是 END / REPEAT_CURRENT）。 */
        public boolean ledgerHasNext;
        /** 下一首所属音源能否被原生解析。 */
        public boolean resolvableNatively;

        public Facts() { }

        public Facts(int remaining, boolean ended, boolean desiredPaused,
                     boolean ledgerCanDecide, boolean ledgerHasNext, boolean resolvableNatively) {
            this.remaining = remaining;
            this.ended = ended;
            this.desiredPaused = desiredPaused;
            this.ledgerCanDecide = ledgerCanDecide;
            this.ledgerHasNext = ledgerHasNext;
            this.resolvableNatively = resolvableNatively;
        }
    }


    // ------------------------------------------------------------------ 有界重试
    //
    // 真机 1.3.48 的教训：失败后无条件 `rearmSupervision()` → 1.5 秒后再来一次，
    // 同一首歌 187 次、每次还串三档音质。失败必须是有界的：
    // - UNSUPPORTED（脚本没装 / 音源没声明这个平台）一次都不重试 —— 重试不可能让它变成支持；
    // - 普通失败最多三次，且按退避拉开间隔；
    // - 预算用完就熔断这一首，回落到原来的 JS 通道，不再排程。
    // 熔断按「歌曲 + 解析器」记，换歌、换代次、用户操作都会清空。

    private static final int MAX_ATTEMPTS = 3;
    private static final long[] BACKOFF_MS = { 5_000L, 20_000L, 60_000L };
    private static final int MAX_TRACKED = 64;

    private static final class Budget {
        int attempts;
        long nextAttemptAt;
        boolean blocked;
        String reason = "";
    }

    private final java.util.LinkedHashMap<String, Budget> budgets = new java.util.LinkedHashMap<>();

    private static volatile BackgroundContinuation instance;

    private final ExecutorService worker = Executors.newSingleThreadExecutor(runnable -> {
        Thread thread = new Thread(runnable, "tingyu-continuation");
        thread.setDaemon(true);
        return thread;
    });
    private final AtomicLong requestIds = new AtomicLong(0);

    private volatile long activeRequestId;
    private volatile String activeSongKey = "";
    private volatile long activeGeneration = -1;
    private volatile boolean resolving;
    private volatile long lastOutcomeAt;
    private volatile String lastOutcome = "none";
    private volatile int takeovers;
    private volatile int fallbacks;
    private volatile int failures;
    private volatile int lastSkippedCount;
    private volatile String lastSkipReason = "";
    private volatile String lastSkipProvider = "";
    private final java.util.Set<String> loggedSkippedKeys = java.util.Collections.synchronizedSet(new java.util.HashSet<>());

    private BackgroundContinuation() { }

    public static BackgroundContinuation get() {
        if (instance == null) {
            synchronized (BackgroundContinuation.class) {
                if (instance == null) instance = new BackgroundContinuation();
            }
        }
        return instance;
    }

    /** 纯决策，无副作用。 */
    public static Decision decide(Facts facts) {
        if (facts == null) return Decision.STOP;
        // 用户主动暂停/停止：什么都不做，也不许偷偷往队列里塞东西。
        if (facts.desiredPaused) return Decision.STOP;
        if (facts.remaining > 0) return Decision.QUEUE_READY;
        if (!facts.ledgerCanDecide) return Decision.FALLBACK_TO_JS;
        if (!facts.ledgerHasNext) return Decision.STOP;
        if (!facts.resolvableNatively) return Decision.FALLBACK_TO_JS;
        return Decision.TAKE_OVER;
    }

    /** 引擎侧需要实现的回调，方便用假实现做 JVM 测试。 */
    public interface Host {
        String currentSongKey();
        boolean desiredPaused();
        int remaining();
        boolean ended();
        /** 距离 JS 上次补窗口多久；-1 = 从未。 */
        long msSinceJsWindow();
        /** Media3 队列里（当前位置之后）是否已经有这首歌。 */
        boolean queueContains(String songKey);
        default Decision networkDecision(NativePlaylist.Track track) { return Decision.TAKE_OVER; }
        /** 主线程执行：加入 Media3 并在需要时恢复播放；真正入队或已在队列里才返回 true。 */
        boolean adopt(NativePlaylist.Track track, String uri, long requestId, long generation);
        default boolean adopt(NativePlaylist.Track track, String uri, long requestId, long generation, SourceResolution source) {
            return adopt(track, uri, requestId, generation);
        }
        default boolean adopt(NativePlaylist.Track track,String uri,long requestId,long generation,SourceResolution source,String requestedQuality){
            return adopt(track,uri,requestId,generation,source);
        }
        /** 让监督器在 delayMs 之后重新排程（失败后退避再试，而不是每 1.5 秒一次）。 */
        void rearmSupervision(long delayMs);
        /** 主线程执行。 */
        void runOnMain(Runnable action);
    }

    /**
     * 把解析到的远端地址挂到本地代理上的动作。
     *
     * 抽成接口只有一个理由：这段逻辑必须能在 JVM 上跑完整的后台续播模拟，
     * 而 `LocalAudioServer` 需要 Android。正式代码永远走 {@link #DEFAULT}。
     */
    public interface Registrar {
        String register(String url) throws Exception;
    }

    private static final Registrar DEFAULT = url -> io.github.huleixin.tingyu.LocalAudioServer
        .shared(PlaybackDiagnostics.contextOrNull())
        .registerResolvedAudio(url, false);

    /**
     * 解析结果 → 播放器实际使用的 URI。
     *
     * 默认在本地代理登记（kuwo/网易/波点/洛雪/汽水：前台也是这么走的，请求形态必须
     * 同构）；解析器声明了直连（SourceResolution.okDirect，QQ 系）就把直链原样交给
     * Media3 —— 代理的转发请求（兑底 kuwo Referer + 固定 UA）与前台直连不同形态，
     * 真机 1.3.182 上 QQ CDN 拒收后代理包成 502，正是后台 QQ 连续失败的原因。
     * 后台与前台必须走**同一条**取流路径。
     */
    public String registerForPlayback(SourceResolution resolution) throws Exception {
        if (resolution == null || !resolution.ok()) throw new IllegalArgumentException("resolution not ok");
        String uri;
        if (resolution.isLxSource() && registrar == DEFAULT) {
            uri = io.github.huleixin.tingyu.LocalAudioServer.shared(PlaybackDiagnostics.contextOrNull()).registerLxAudio(resolution.url,resolution.lxTask);
        } else {
            uri = resolution.proxy() ? registrar.register(resolution.url) : resolution.url;
        }
        if (!PlaybackUriPolicy.supports(uri)) throw new IllegalArgumentException("Unsupported native audio URI");
        return uri;
    }

    private volatile Registrar registrar = DEFAULT;

    /** 测试用：替换地址登记动作，让后台续播可以在 JVM 上整段模拟。 */
    public void setRegistrarForTest(Registrar value) {
        registrar = value == null ? DEFAULT : value;
    }

    private volatile long clockShiftMs = 0L;

    /** 测试用：把"现在"往前推，用来验证退避与有界重试。 */
    public void advanceClockForTest(long deltaMs) {
        clockShiftMs += deltaMs;
    }

    private long now() {
        return System.nanoTime() / 1_000_000L + clockShiftMs;
    }

    /** 由引擎在每次 supervise 时调用。 */
    public Decision consider(Host host, String reason) {
        if (host == null) return Decision.STOP;
        String current = host.currentSongKey();
        if (current == null || current.isEmpty()) return Decision.STOP;

        NativePlaylist playlist = NativePlaylist.get();
        boolean canDecide = playlist.canDecide(current);
        NativePlaylist.Step step = null;
        int skippedInWalk = 0;
        String lastSkipProvider = "";
        String lastSkipFailure = "";
        if (canDecide && !host.desiredPaused()) {
            String cursor = current;
            java.util.HashSet<String> visited = new java.util.HashSet<>();
            visited.add(current);
            while (true) {
                step = playlist.advance(cursor);
                if (step == null || step.outcome != NativePlaylist.Outcome.ADVANCE || !step.hasTrack()) {
                    if (skippedInWalk > 0) {
                        lastOutcomeAt = now();
                        lastOutcome = Decision.NATIVE_UNAVAILABLE.name().toLowerCase(java.util.Locale.US);
                        lastSkippedCount = skippedInWalk;
                        lastSkipReason = lastSkipFailure;
                        this.lastSkipProvider = lastSkipProvider;
                        PlaybackDiagnostics.note("continuation-blocked", new com.getcapacitor.JSObject()
                            .put("provider", safeField(lastSkipProvider))
                            .put("reason", safeField(lastSkipFailure))
                            .put("skippedCount", skippedInWalk)
                            .put("reason0", "queue exhausted after skipping unplayable tracks"));
                        return Decision.NATIVE_UNAVAILABLE;
                    }
                    break;
                }
                if (!visited.add(step.track.songKey)) {
                    if (skippedInWalk > 0) {
                        lastOutcomeAt = now();
                        lastOutcome = Decision.NATIVE_UNAVAILABLE.name().toLowerCase(java.util.Locale.US);
                        lastSkippedCount = skippedInWalk;
                        lastSkipReason = lastSkipFailure;
                        this.lastSkipProvider = lastSkipProvider;
                        PlaybackDiagnostics.note("continuation-blocked", new com.getcapacitor.JSObject()
                            .put("provider", safeField(lastSkipProvider))
                            .put("reason", safeField(lastSkipFailure))
                            .put("skippedCount", skippedInWalk)
                            .put("reason0", "all remaining tracks unplayable"));
                        return Decision.NATIVE_UNAVAILABLE;
                    }
                    step = null;
                    break;
                }
                if (ResolverRegistry.get().canResolveNatively(step.track)) {
                    SourceResolver candidateResolver = ResolverRegistry.get().forTrack(step.track);
                    String candidateResolverId = candidateResolver == null ? "none" : candidateResolver.id();
                    String candidateQuality = QualityPreference.get(step.track);
                    long candidateCredentials = credentialsFor(step.track);
                    String candidateBudgetKey = budgetKey(step.track, candidateResolverId, candidateQuality, candidateCredentials);
                    if (blocked(candidateBudgetKey)) {
                        skippedInWalk++;
                        lastSkipProvider = step.track.providerId;
                        lastSkipFailure = blockReason(candidateBudgetKey);
                        noteAutoSkipOnce(candidateBudgetKey, lastSkipProvider, lastSkipFailure, skippedInWalk);
                        if (skippedInWalk >= PlaybackSkipPolicy.MAX_CONSECUTIVE_SKIPS) {
                            lastOutcomeAt = now();
                            lastOutcome = Decision.NATIVE_UNAVAILABLE.name().toLowerCase(java.util.Locale.US);
                            lastSkippedCount = skippedInWalk;
                            lastSkipReason = lastSkipFailure;
                        this.lastSkipProvider = lastSkipProvider;
                            PlaybackDiagnostics.note("continuation-blocked", new com.getcapacitor.JSObject()
                                .put("provider", safeField(lastSkipProvider))
                                .put("reason", safeField(lastSkipFailure))
                                .put("skippedCount", skippedInWalk)
                                .put("reason0", "consecutive skip limit reached"));
                            return Decision.NATIVE_UNAVAILABLE;
                        }
                        cursor = step.track.songKey;
                        continue;
                    }
                }
                break;
            }
        }
        boolean hasNext = step != null && step.outcome == NativePlaylist.Outcome.ADVANCE && step.hasTrack();
        boolean resolvable = hasNext && ResolverRegistry.get().canResolveNatively(step.track);

        Facts facts = new Facts(
            host.remaining(), host.ended(), host.desiredPaused(),
            canDecide, hasNext, resolvable);
        Decision decision = decide(facts);
        if (decision == Decision.TAKE_OVER && playlist.needsBrowserBeforePlay())
            decision = Decision.FALLBACK_TO_JS;

        lastOutcomeAt = now();
        lastOutcome = decision.name().toLowerCase(java.util.Locale.US);

        if (decision != Decision.TAKE_OVER) {
            if (decision == Decision.FALLBACK_TO_JS) fallbacks++;
            boolean activityAlive = isActivityAlive();
            boolean audioCacheHit = hasAudioCache(hasNext ? step.track : null);
            String jsFallbackReason = "";
            if (decision == Decision.FALLBACK_TO_JS) {
                if (!canDecide) jsFallbackReason = "ledger-cannot-decide";
                else if (playlist.needsBrowserBeforePlay()) jsFallbackReason = "browser-before-play-hook";
                else jsFallbackReason = "not-natively-resolvable";
            }
            PlaybackDiagnostics.note("continuation-decision", new com.getcapacitor.JSObject()
                .put("decision", lastOutcome)
                .put("reason", reason == null ? "" : reason)
                .put("song", PlaybackDiagnostics.anonKey(current))
                .put("source", hasNext ? step.track.sourceId : "")
                .put("audioCacheHit", audioCacheHit)
                .put("activityAlive", activityAlive)
                .put("jsFallbackReason", jsFallbackReason)
                .put("remaining", facts.remaining)
                .put("ended", facts.ended)
                .put("jsQuietMs", host.msSinceJsWindow())
                .put("ledgerSize", playlist.size())
                .put("ledgerKnows", canDecide)
                .put("hasNext", hasNext)
                .put("resolvable", resolvable));
            return decision;
        }
        SourceResolver chosen = ResolverRegistry.get().forTrack(step.track);
        final String resolverId = chosen == null ? "none" : chosen.id();
        final String quality = QualityPreference.get(step.track);
        final long credentials = credentialsFor(step.track);
        final String budgetKey = budgetKey(step.track, resolverId, quality, credentials);
        // 这首歌已经排在当前曲之后了（多半就是上一轮 adopt 进来的）：再取一次地址只会重复
        // 消耗预算和流量。老代码只在 adopt 那一刻查过一次队列，之后队列一被动过（同步、
        // 跳过、被误删）就查不到，于是同一首在真机上被反复解析，还各自烧掉三档尝试。
        if (host.queueContains(step.track.songKey)) {
            lastOutcome = "already-queued";
            PlaybackDiagnostics.note("continuation-skip", new com.getcapacitor.JSObject()
                .put("song", PlaybackDiagnostics.anonKey(step.track.songKey))
                .put("reason", "already-queued")
                .put("resolver", resolverId)
                .put("remaining", facts.remaining)
                .put("ended", facts.ended));
            return Decision.QUEUE_READY;
        }
        // 有界重试：这首歌已经被熔断（明确不可恢复）就不再取地址，也不再排程。
        if (blocked(budgetKey)) {
            lastSkipProvider = step.track.providerId;
            lastSkipReason = blockReason(budgetKey);
            lastOutcome = Decision.NATIVE_UNAVAILABLE.name().toLowerCase(java.util.Locale.US);
            PlaybackDiagnostics.note("continuation-blocked", new com.getcapacitor.JSObject()
                .put("song", PlaybackDiagnostics.anonKey(step.track.songKey))
                .put("resolver", resolverId)
                .put("reason", blockReason(budgetKey))
                .put("reason0", "budget exhausted / not supported"));
            return Decision.NATIVE_UNAVAILABLE;
        }
        if (!hasAudioCache(step.track)) {
            Decision network = host.networkDecision(step.track);
            if (network != Decision.TAKE_OVER) {
                lastOutcome = network.name().toLowerCase(java.util.Locale.US);
                return network;
            }
        }
        // 退避窗口内不重复取；下一次排程由失败时的 rearm 决定。
        if (now() < nextAttemptAt(budgetKey)) return Decision.TAKE_OVER;
        // 已经在飞的请求只认同一首歌；换了歌就作废重来。
        if (resolving && activeSongKey.equals(step.track.songKey)) return Decision.TAKE_OVER;
        resolving = true;
        activeSongKey = step.track.songKey;
        activeGeneration = step.generation;
        activeRequestId = requestIds.incrementAndGet();
        final long requestId = activeRequestId;
        final long generation = step.generation;
        final NativePlaylist.Track track = step.track;
        final String anchor = current;

        final boolean audioCacheHit = hasAudioCache(track);
        final boolean activityAlive = isActivityAlive();
        final String precacheStatus = facts.ended ? "on-demand-drained" : "precache-ahead";
        final long startedAtMs = System.currentTimeMillis();
        PlaybackDiagnostics.note("continuation-fetch", new com.getcapacitor.JSObject()
            .put("song", PlaybackDiagnostics.anonKey(track.songKey))
            .put("provider", track.providerId)
            .put("source", track.sourceId)
            .put("resolver", resolverId)
            .put("audioCacheHit", audioCacheHit)
            .put("precacheStatus", precacheStatus)
            .put("activityAlive", activityAlive)
            .put("attempt", attemptCount(budgetKey) + 1)
            .put("requestId", requestId)
            .put("generation", generation)
            .put("anchor", PlaybackDiagnostics.anonKey(anchor))
            .put("reason", reason == null ? "" : reason));

        Runnable job = () -> {
            SourceResolution resolution;
            try {
                resolution = ResolverRegistry.get().resolve(track, quality);
            } catch (Throwable error) {
                resolution = SourceResolution.failure("resolver crashed: " + error.getClass().getSimpleName());
            }
            final long elapsedMs = Math.max(0L, System.currentTimeMillis() - startedAtMs);
            finish(host, resolution, track, requestId, generation, anchor, quality, resolverId, credentials, budgetKey,
                audioCacheHit, precacheStatus, elapsedMs);
        };
        // 测试开关：让"后台续播 30 首"这类模拟可以在 JVM 上确定性重放，正式代码永远走线程池。
        if (inlineForTest) job.run();
        else worker.execute(job);
        return Decision.TAKE_OVER;
    }

    private volatile boolean inlineForTest;

    public void setInlineForTest(boolean value) {
        inlineForTest = value;
    }

    private void finish(Host host, SourceResolution resolution, NativePlaylist.Track track,
                        long requestId, long generation, String anchor, String quality,
                        String resolverId, long credentials, String budgetKey,
                        boolean audioCacheHit, String precacheStatus, long elapsedMs) {
        // 过期结果拒绝：请求号、歌曲身份、以及「这首歌是否还在逻辑歌单里」。
        // 代次**不**参与判定：一次普通同步就会让代次 +1，但它不会让已经取到的地址失效。
        // 真机 1.3.50 就是在这里把握手成功的地址丢掉的（generation 5→7 → stale），
        // 然后重新解析同一首，撞上后台网络失败，最后 giveup、队列空、停播。
        boolean stale = requestId != activeRequestId
            || !track.songKey.equals(activeSongKey)
            || !NativePlaylist.get().contains(track.songKey);
        if (stale) {
            if (requestId == activeRequestId) resolving = false;
            PlaybackDiagnostics.note("continuation-stale", new com.getcapacitor.JSObject()
                .put("song", PlaybackDiagnostics.anonKey(track.songKey))
                .put("requestId", requestId)
                .put("requestIdNow", activeRequestId)
                .put("generation", generation)
                .put("generationNow", NativePlaylist.get().generation())
                .put("inPlaylist", NativePlaylist.get().contains(track.songKey)));
            return;
        }
        if (credentials != credentialsFor(track)) {
            host.runOnMain(() -> {
                if (!isCurrentRequest(requestId, track.songKey)) return;
                resolving = false;
                if (!host.desiredPaused() && anchor.equals(host.currentSongKey())) consider(host, "account-changed");
            });
            return;
        }
        if (resolution == null || !resolution.ok()) {
            resolving = false;
            failures++;
            String status = resolution == null ? "null" : resolution.status.name().toLowerCase(java.util.Locale.US);
            String reason = resolution == null ? "null resolution" : resolution.reason;
            PlaybackDiagnostics.note("continuation-failed", new com.getcapacitor.JSObject().put("task",resolution==null?"":resolution.lxTask)
                .put("song", PlaybackDiagnostics.anonKey(track.songKey))
                .put("source", track.sourceId)
                .put("resolver", resolverId)
                .put("audioCacheHit", audioCacheHit)
                .put("precacheStatus", precacheStatus)
                .put("activityAlive", isActivityAlive())
                .put("elapsedMs", elapsedMs)
                .put("status", status)
                .put("reason", reason)
                .put("requestId", requestId));
            // 有界重试：UNSUPPORTED 一次都不重试（重试不可能让脚本突然装上），
            // 其余失败退避递增，预算用完就熔断这一首，不再排程。
            long backoff = noteFailure(budgetKey, resolution == null ? null : resolution.status, reason);
            if (backoff < 0) {
                PlaybackDiagnostics.note("continuation-giveup", new com.getcapacitor.JSObject()
                    .put("song", PlaybackDiagnostics.anonKey(track.songKey))
                    .put("resolver", resolverId)
                    .put("status", status)
                    .put("reason", reason));
                recheckOnMain(host, anchor, track, requestId, 0L);
                return;
            }
            recheckOnMain(host, anchor, track, requestId, backoff);
            return;
        }
        String uri;
        try {
            uri = registerForPlayback(resolution);
        } catch (Exception error) {
            resolving = false;
            failures++;
            PlaybackDiagnostics.note("continuation-failed", new com.getcapacitor.JSObject()
                .put("song", PlaybackDiagnostics.anonKey(track.songKey))
                .put("resolver", resolverId)
                .put("status", "register")
                .put("reason", error.getClass().getSimpleName())
                .put("requestId", requestId));
            long backoff = noteFailure(budgetKey, SourceResolution.Status.FAILURE, "register");
            if (backoff < 0) {
                recheckOnMain(host, anchor, track, requestId, 0L);
                return;
            }
            recheckOnMain(host, anchor, track, requestId, backoff);
            return;
        }
        PlaybackDiagnostics.note("continuation-resolved", new com.getcapacitor.JSObject().put("task",resolution.lxTask)
            .put("song", PlaybackDiagnostics.anonKey(track.songKey))
            .put("provider", track.providerId)
            .put("source", track.sourceId)
            .put("resolver", resolution.backupProviderId != null && !resolution.backupProviderId.isEmpty()
                ? resolution.backupProviderId : resolverId)
            .put("audioCacheHit", audioCacheHit)
            .put("precacheStatus", precacheStatus)
            .put("activityAlive", isActivityAlive())
            .put("elapsedMs", elapsedMs)
            .put("quality", resolution.quality)
            .put("requestId", requestId)
            .put("generation", generation));
        host.runOnMain(() -> {
            if (requestId == activeRequestId) resolving = false;
            // Main-loop delivery is another async boundary: Pause/Next may have cancelled us meanwhile.
            if (!isCurrentRequest(requestId, track.songKey) || host.desiredPaused()
                    || !anchor.equals(host.currentSongKey())) {
                PlaybackDiagnostics.note("continuation-stale-delivery", new com.getcapacitor.JSObject()
                    .put("requestId", requestId).put("song", PlaybackDiagnostics.anonKey(track.songKey)));
                return;
            }
            if (!isPlannedSuccessor(anchor, track) || !quality.equals(QualityPreference.get(track))
                    || credentials != credentialsFor(track)) {
                PlaybackDiagnostics.note("continuation-stale-delivery", new com.getcapacitor.JSObject()
                    .put("requestId", requestId).put("song", PlaybackDiagnostics.anonKey(track.songKey))
                    .put("reason", "order-source-quality-or-account-changed"));
                consider(host, "plan-changed");
                return;
            }
            if (host.queueContains(track.songKey)) {
                clearBudget(budgetKey);
                return;
            }
            String rejection = "rejected";
            try {
                if (host.adopt(track, uri, requestId, generation, resolution,quality)) {
                    clearBudget(budgetKey);
                    lastSkippedCount = 0;
                    lastSkipReason = "";
                    takeovers++;
                    return;
                }
            } catch (RuntimeException error) {
                rejection = error.getClass().getSimpleName();
            }
            // Resolution alone is not success: a rejected handoff must retain its retry budget.
            if (!isCurrentRequest(requestId, track.songKey) || host.desiredPaused()
                    || !anchor.equals(host.currentSongKey()) || !NativePlaylist.get().contains(track.songKey)) return;
            failures++;
            PlaybackDiagnostics.note("continuation-failed", new com.getcapacitor.JSObject()
                .put("song", PlaybackDiagnostics.anonKey(track.songKey)).put("resolver", resolverId)
                .put("status", "adopt").put("reason", rejection).put("requestId", requestId));
            long backoff = noteFailure(budgetKey, SourceResolution.Status.FAILURE, "adopt");
            host.rearmSupervision(Math.max(0L, backoff));
        });
    }

    private static String budgetKey(NativePlaylist.Track track, String resolver, String quality, long credentials) {
        return track.songKey + "|" + resolver + "|" + track.sourceId + "|" + quality + "|" + credentials;
    }

    private static long credentialsFor(NativePlaylist.Track track) {
        return "local".equals(track.providerId) ? 0L : io.github.huleixin.tingyu.resolver.ResolverCredentials.revision();
    }

    private void recheckOnMain(Host host, String anchor, NativePlaylist.Track track, long requestId, long delay) {
        host.runOnMain(() -> {
            if (isCurrentRequest(requestId, track.songKey) && !host.desiredPaused()
                    && anchor.equals(host.currentSongKey())) host.rearmSupervision(delay);
        });
    }

    /** Metadata-only generations preserve the lookup; order or source changes invalidate it. */
    static boolean isPlannedSuccessor(String anchor, NativePlaylist.Track resolved) {
        if (NativePlaylist.get().needsBrowserBeforePlay()) return false;
        NativePlaylist.Track expected = get().nextNonBlockedTrack(anchor);
        return expected != null
            && expected.songKey.equals(resolved.songKey)
            && expected.sourceId.equals(resolved.sourceId)
            && expected.providerId.equals(resolved.providerId)
            && expected.mediaId.equals(resolved.mediaId)
            && expected.providerData.equals(resolved.providerData);
    }

    private NativePlaylist.Track nextNonBlockedTrack(String anchor) {
        NativePlaylist playlist = NativePlaylist.get();
        if (!playlist.canDecide(anchor)) return null;
        String cursor = anchor;
        java.util.HashSet<String> visited = new java.util.HashSet<>();
        visited.add(anchor);
        int skipped = 0;
        while (true) {
            NativePlaylist.Step step = playlist.advance(cursor);
            if (step == null || step.outcome != NativePlaylist.Outcome.ADVANCE || !step.hasTrack()) return null;
            if (!visited.add(step.track.songKey)) return null;
            if (ResolverRegistry.get().canResolveNatively(step.track)) {
                SourceResolver resolver = ResolverRegistry.get().forTrack(step.track);
                String resolverId = resolver == null ? "none" : resolver.id();
                String key = budgetKey(step.track, resolverId, QualityPreference.get(step.track), credentialsFor(step.track));
                if (blocked(key)) {
                    if (++skipped >= PlaybackSkipPolicy.MAX_CONSECUTIVE_SKIPS) return null;
                    cursor = step.track.songKey;
                    continue;
                }
            }
            return step.track;
        }
    }

    boolean hasResolvableSuccessor(String anchor) {
        NativePlaylist.Track next = nextNonBlockedTrack(anchor);
        return next != null && ResolverRegistry.get().canResolveNatively(next);
    }

    public void notePlaybackStarted() {
        lastSkippedCount = 0;
        lastSkipReason = "";
        loggedSkippedKeys.clear();
    }

    public int lastSkippedCount() { return lastSkippedCount; }
    public String lastSkipReason() { return lastSkipReason; }
    public String lastSkipProvider() { return lastSkipReason.isEmpty() ? "" : lastSkipProvider; }
    public boolean wasBlockedOnLogin(String provider) {
        return provider != null && provider.equals(lastSkipProvider) && lastSkipReason.contains("sign-in required");
    }

    private void noteAutoSkipOnce(String budgetKey, String providerId, String reason, int skippedCount) {
        if (!loggedSkippedKeys.add(budgetKey)) return;
        PlaybackDiagnostics.note("continuation-auto-skip", new com.getcapacitor.JSObject()
            .put("provider", safeField(providerId))
            .put("reason", safeField(reason))
            .put("skippedCount", skippedCount));
    }

    private static String safeField(String value) {
        return value == null ? "" : value;
    }

    /** 仅试听、缺登录、地区/版权/下架等单曲硬性不可播原因不重复退避等待，直接进入跳过。 */
    static boolean isImmediateUnplayableReason(SourceResolution.Status status, String reason) {
        if (status == SourceResolution.Status.UNSUPPORTED) return true;
        if (reason == null || reason.isEmpty()) return false;
        String lower = reason.toLowerCase(java.util.Locale.US);
        return lower.contains("preview-only")
            || lower.contains("sign-in required")
            || lower.contains("28001003")
            || lower.contains("28001007")
            || lower.contains("28001008")
            || lower.contains("10007")
            || lower.contains("auth-required")
            || lower.contains("membership")
            || lower.contains("purchase")
            || lower.contains("entitlement")
            || lower.contains("region")
            || lower.contains("taken-down")
            || lower.contains("protected")
            || lower.contains("no song id")
            || lower.contains("no valid media id");
    }

    // ------------------------------------------------------------------ budget internals

    private static boolean isActivityAlive() {
        try {
            return PlaybackLifecycle.snapshot().optBoolean("activityAlive", false);
        } catch (Throwable ignored) {
            return false;
        }
    }

    private static boolean hasAudioCache(NativePlaylist.Track track) {
        if (track == null) return false;
        try {
            AudioCacheStore cache = AudioCacheStore.peek();
            return cache != null && cache.hasFiles(AudioCacheStore.key(track, QualityPreference.get(track)));
        } catch (Throwable ignored) {
            return false;
        }
    }

    private Budget budget(String key) {
        synchronized (budgets) {
            Budget value = budgets.get(key);
            if (value == null) {
                // 极简 LRU：跟踪的歌有限，超了就把最老的丢掉，避免后台长时间播放越攒越多。
                if (budgets.size() >= MAX_TRACKED) {
                    java.util.Iterator<String> keys = budgets.keySet().iterator();
                    if (keys.hasNext()) keys.remove();
                }
                value = new Budget();
                budgets.put(key, value);
            }
            return value;
        }
    }

    private boolean blocked(String key) {
        synchronized (budgets) {
            Budget value = budgets.get(key);
            return value != null && value.blocked;
        }
    }

    private String blockReason(String key) {
        synchronized (budgets) {
            Budget value = budgets.get(key);
            return value == null ? "" : value.reason;
        }
    }

    private long nextAttemptAt(String key) {
        synchronized (budgets) {
            Budget value = budgets.get(key);
            return value == null ? 0L : value.nextAttemptAt;
        }
    }

    private int attemptCount(String key) {
        synchronized (budgets) {
            Budget value = budgets.get(key);
            return value == null ? 0 : value.attempts;
        }
    }

    private void clearBudget(String key) {
        synchronized (budgets) { budgets.remove(key); }
    }

    /** 脚本换了、音源换了：之前的失败判定不再适用，全部作废。 */
    public void resetBudgets() {
        synchronized (budgets) { budgets.clear(); }
        loggedSkippedKeys.clear();
        lastSkippedCount = 0;
        lastSkipReason = "";
    }

    /**
     * 记一次失败，返回下次重试前要等多久；返回 -1 表示**别再试了**（熔断）。
     *
     * UNSUPPORTED 与单曲硬性不可播原因（仅试听/需登录/地区版权受限）直接熔断跳过，
     * 网络/超时类瞬时故障保留有界退避重试，预算耗尽后再跳过。
     */
    private long noteFailure(String key, SourceResolution.Status status, String reason) {
        synchronized (budgets) {
            Budget value = budget(key);
            value.attempts++;
            value.reason = reason == null ? "" : reason;
            if (isImmediateUnplayableReason(status, reason)) {
                value.blocked = true;
                return -1L;
            }
            if (value.attempts >= MAX_ATTEMPTS) {
                value.blocked = true;
                return -1L;
            }
            long delay = BACKOFF_MS[Math.min(value.attempts - 1, BACKOFF_MS.length - 1)];
            value.nextAttemptAt = now() + delay;
            return delay;
        }
    }

    /** 用户暂停/停止/换歌时调用：作废在飞的解析，避免迟到的结果污染队列。 */
    public void cancel() {
        activeRequestId = requestIds.incrementAndGet();
        activeSongKey = "";
        resolving = false;
    }

    /** 是否正在解析某一首。诊断里用来区分"等原生解析"与"后面真的没歌了"。 */
    public boolean isResolving() { return resolving; }
    public boolean isCurrentRequest(long requestId, String songKey) {
        return requestId == activeRequestId && songKey != null && songKey.equals(activeSongKey);
    }

    public org.json.JSONObject snapshot() {
        int blockedCount = 0;
        synchronized (budgets) {
            for (Budget value : budgets.values()) if (value.blocked) blockedCount++;
        }
        try {
            return new org.json.JSONObject()
                .put("lastDecision", lastOutcome)
                .put("decidedAt", lastOutcomeAt)
                .put("resolving", resolving)
                .put("takeovers", takeovers)
                .put("fallbacks", fallbacks)
                .put("failures", failures)
                // 有界重试是否真的有界：熔断了几首、跟踪了几首。
                .put("budgetBlocked", blockedCount)
                .put("budgetTracked", budgets.size())
                .put("budgetMax", MAX_ATTEMPTS)
                .put("skippedCount", lastSkippedCount)
                .put("skipReason", lastSkipReason);
        } catch (Exception error) {
            return new org.json.JSONObject();
        }
    }

    /** 测试用计数。 */
    int takeoversForTest() { return takeovers; }
    int fallbacksForTest() { return fallbacks; }
    int failuresForTest() { return failures; }
}
