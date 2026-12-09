package io.github.huleixin.tingyu.playback;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/**
 * 逻辑播放列表的原生副本 —— 阶段 A。
 *
 * 这是"下一首是谁"的权威。之前这个问题只能由 WebView 回答：Media3 播完窗口里的最后一首就停下，
 * 因为**没有任何一个原生字段**写着后面还有哪首歌。后台页面被冻结时，那个答案永远不来。
 *
 * 这里存的是 JS 在前台同步下来的**播放顺序**（随机模式时 JS 已经洗好牌），所以原生的推进规则
 * 就是"游标 +1"，不需要在 Kotlin 里复刻任何洗牌算法，也不会和 JS 的随机序列打架。
 *
 * 与 Media3 队列的关系：
 * - Media3 队列是**已解析地址的窗口**，最多几首，且随时会被换掉；
 * - 这里是**逻辑歌单**，可以几十上百首，只存身份与引用，不存播放地址；
 * - 两者靠 songKey 对账。任何时候两者不一致，以 Media3 的真实位置为准（它才是播到哪了），
 *   逻辑列表只负责回答"再往后是谁"。
 *
 * 所有实例方法都是纯的：不碰 Android、不碰 Media3，因此整个推进规则可以在 JVM 上直接测。
 */
public final class NativePlaylist {

    public enum Mode {
        /** 顺序播放，播完最后一首结束。 */
        SEQUENCE,
        /** 列表循环。 */
        LOOP_ALL,
        /** 单曲循环：原生不推进。 */
        REPEAT_ONE,
        /** 随机：JS 同步时已给出洗好的顺序，走到头是否回头看 loopAll。 */
        SHUFFLE
    }

    public enum Outcome { ADVANCE, REPEAT_CURRENT, END }

    /** 逻辑歌单里的一首。只带身份与引用，绝不带播放地址（地址会过期）。 */
    public static final class Track {
        public final String songKey;
        public final String providerId;
        public final String mediaId;
        public final String title;
        public final String artist;
        public final String album;
        public final long durationMs;
        /** 封面地址，只用于 MediaMetadata，不参与播放。 */
        public final String artwork;
        /** 音源引用里解析地址要用的补充数据（如 QQ 的 mediaMid）。 */
        public final String providerData;
        /**
         * **用户选的播放音源**：{@code lx:tx}（洛雪脚本）或 {@code qq-original}（QQ 原版）。
         *
         * <p>它与 {@link #providerId} 不是一回事：providerId 说这首属于哪个平台，sourceId 说
         * 地址该走哪条链路。原生只有拿着它才能与前台 {@code omni.getAudioSource} 的分支保持一致，
         * 否则选了 QQ 原版也会被判给洛雪解析器，然后在没装脚本的设备上回答 SCRIPT_NOT_INSTALLED。
         *
         * <p>空串表示前端没说（老版本同步包、本地与局域网曲目），此时沿用平台启发式。
         */
        public final String sourceId;

        public Track(String songKey, String providerId, String mediaId, String title, String artist,
                     String album, long durationMs, String artwork, String providerData) {
            this(songKey, providerId, mediaId, title, artist, album, durationMs, artwork, providerData, "");
        }

        public Track(String songKey, String providerId, String mediaId, String title, String artist,
                     String album, long durationMs, String artwork, String providerData, String sourceId) {
            this.songKey = songKey == null ? "" : songKey;
            this.providerId = providerId == null ? "" : providerId;
            this.mediaId = mediaId == null ? "" : mediaId;
            this.title = title == null ? "" : title;
            this.artist = artist == null ? "" : artist;
            this.album = album == null ? "" : album;
            this.durationMs = durationMs;
            this.artwork = artwork == null ? "" : artwork;
            this.providerData = providerData == null ? "" : providerData;
            this.sourceId = sourceId == null ? "" : sourceId;
        }

        /** 用户是否明确选了洛雪自定义源来播这首。 */
        public boolean prefersLx() { return SourceRouting.prefersLx(sourceId); }

        /** 用户是否明确选了平台原版链路来播这首。 */
        public boolean prefersOriginal() { return SourceRouting.prefersOriginal(sourceId, providerId); }

        /** 诊断用三元组（不含任何凭据或 URL）。 */
        public String routing() { return SourceRouting.describe(sourceId, providerId, null); }

        @Override
        public String toString() {
            return "Track{" + songKey + "," + providerId + "," + mediaId
                + (sourceId.isEmpty() ? "" : "," + sourceId) + "}";
        }
    }

    /** 推进结果。带 {code generation}，采纳前必须比对，过期结果一律丢弃。 */
    public static final class Step {
        public final Outcome outcome;
        public final Track track;
        public final int index;
        public final long generation;

        Step(Outcome outcome, Track track, int index, long generation) {
            this.outcome = outcome;
            this.track = track;
            this.index = index;
            this.generation = generation;
        }

        public boolean hasTrack() {
            return track != null;
        }
    }

    private static final NativePlaylist INSTANCE = new NativePlaylist();

    private final Object lock = new Object();
    private List<Track> tracks = Collections.emptyList();
    /**
     * 真实播放历史里的"上一首"（JS 侧 {@code shufflePlayback} 的历史游标）。
     *
     * <p>为什么必须由 JS 给：随机模式的播放历史不是"列表里前一个"。{@link #tracks} 存的是
     * 从当前曲**往后**的播放顺序，上一首不在里面，Kotlin 也无法在不知道历史的情况下算出来。
     * 单曲循环、列表循环的边界同样只有 JS 那份游标知道。
     *
     * <p>为 null 表示"没有上一首"（队列开头 / 顺序模式 / 老版本 JS 没推）——
     * 调用方必须据此判定不可用，而不是猜一个。
     */
    private Track previous;
    private String previousAnchor = "";
    private long orderRevision, visitEpoch;
    // 1.5.0: shuffle tracks now retains the complete round, including its played prefix.
    private Mode mode = Mode.SEQUENCE;
    private boolean loopAll;
    private boolean browserBeforePlay;
    private long generation;
    private long syncedAt;
    private String origin = "none";
    private List<Track> nextRound;
    private String observedKey = "";
    private final List<Track> playbackHistory = new ArrayList<>();
    private int historyCursor = -1;

    private NativePlaylist() { }

    public static NativePlaylist get() {
        return INSTANCE;
    }

    /** 测试用：把单例恢复到"从未同步过"的状态。 */
    public static void resetForTest() {
        synchronized (INSTANCE.lock) {
            INSTANCE.tracks = Collections.emptyList();
            INSTANCE.previous = null; INSTANCE.previousAnchor = ""; INSTANCE.orderRevision = 0; INSTANCE.visitEpoch = 0;
            INSTANCE.mode = Mode.SEQUENCE;
            INSTANCE.loopAll = false;
            INSTANCE.browserBeforePlay = false;
            INSTANCE.generation = 0;
            INSTANCE.syncedAt = 0;
            INSTANCE.origin = "none";
            INSTANCE.nextRound = null;
            INSTANCE.observedKey = "";
            INSTANCE.playbackHistory.clear();
            INSTANCE.historyCursor = -1;
        }
    }

    /**
     * 整体替换逻辑歌单。任何一次替换都会让代次 +1 —— 之前所有在飞的解析结果因此全部作废。
     *
     * @param ordered 已经按播放顺序排好的列表（随机模式由 JS 洗好）
     * @param mode    播放模式
     */
    public long replace(List<Track> ordered, Mode mode, boolean loopAll, long syncedAt, String origin) {
        return replace(ordered, mode, loopAll, syncedAt, origin, null);
    }

    /**
     * 同上，额外带上真实播放历史里的上一首。
     *
     * @param previous 上一首；null 表示没有（顺序模式的第一首、或历史为空）
     */
    public long replace(List<Track> ordered, Mode mode, boolean loopAll, long syncedAt, String origin,
                        Track previous) {
        return replace(ordered, mode, loopAll, syncedAt, origin, previous, false);
    }

    public long replace(List<Track> ordered, Mode mode, boolean loopAll, long syncedAt, String origin,
                        Track previous, boolean browserBeforePlay) {
        return replace(ordered, mode, loopAll, syncedAt, origin, previous, browserBeforePlay, "", Collections.emptyList(), -1);
    }

    public long replace(List<Track> ordered, Mode mode, boolean loopAll, long syncedAt, String origin,
                        Track previous, boolean browserBeforePlay, String anchor, List<String> history, int cursor) {
        synchronized (lock) {
            Mode nextMode = mode == null ? Mode.SEQUENCE : mode;
            List<Track> incoming = ordered == null ? Collections.emptyList() : ordered;
            boolean sameOrder = incoming.size() == tracks.size();
            if (sameOrder) for (int i = 0; i < tracks.size(); i++) {
                if (!tracks.get(i).songKey.equals(incoming.get(i).songKey)) { sameOrder = false; break; }
            }
            if (!sameOrder || nextMode != this.mode || this.loopAll != loopAll) {
                orderRevision++; nextRound = null;
            }
            this.tracks = Collections.unmodifiableList(new ArrayList<>(incoming));
            if (!orderedContains(incoming, observedKey)) {
                playbackHistory.clear(); historyCursor = -1;
            } else if (!sameOrder) {
                for (int i = playbackHistory.size() - 1; i >= 0; i--) {
                    if (!orderedContains(incoming, playbackHistory.get(i).songKey)) {
                        playbackHistory.remove(i); if (i <= historyCursor) historyCursor--;
                    }
                }
            }
            this.previous = previous;
            this.previousAnchor = anchor == null ? "" : anchor;
            // Import only on initial attachment. A JS snapshot is not a seek and must
            // never rewind an established native cursor, even when its keys still exist.
            if (nextMode == Mode.SHUFFLE && playbackHistory.size() <= 1 && !previousAnchor.isEmpty()
                    && (historyCursor < 0 || previousAnchor.equals(observedKey))
                    && history != null && cursor >= 0 && cursor < history.size()
                    && history.get(cursor).equals(previousAnchor)) {
                int start = Math.max(0, Math.min(cursor - 127, history.size() - 256));
                int stop = Math.min(start + 256, history.size());
                List<Track> imported = new ArrayList<>(); int mapped = -1;
                for (int i = start; i < stop; i++) {
                    Track heard = trackFor(history.get(i));
                    if (heard == null) continue;
                    if (i == cursor) mapped = imported.size();
                    imported.add(heard);
                }
                if (mapped >= 0 && (historyCursor != mapped || !sameKeys(playbackHistory, imported))) {
                    visitEpoch++;
                    playbackHistory.clear(); playbackHistory.addAll(imported);
                    historyCursor = mapped; observedKey = previousAnchor;
                }
            }
            this.mode = nextMode;
            this.loopAll = loopAll;
            this.browserBeforePlay = browserBeforePlay;
            this.syncedAt = syncedAt;
            this.origin = origin == null ? "none" : origin;
            this.generation += 1;
            return this.generation;
        }
    }

    long replaceFromBrowser(List<Track> incoming, Mode mode, boolean loopAll, long time, Track previous,
            boolean beforePlay, String anchor, List<String> history, int cursor, String active) {
        synchronized (lock) {
            if (staleSnapshot(anchor, active, incoming)) return -1;
            return replace(incoming, mode, loopAll, time, "webview", previous, beforePlay, anchor, history, cursor);
        }
    }

    boolean staleSnapshot(String anchor, String active, List<Track> incoming) {
        synchronized (lock) {
            if (anchor == null || anchor.isEmpty() || observedKey.isEmpty() || !observedKey.equals(active)
                    || anchor.equals(active) || !contains(anchor) || tracks.size() != incoming.size()) return false;
            java.util.HashSet<String> keys = new java.util.HashSet<>();
            for (Track t : incoming) keys.add(t.songKey);
            for (Track t : tracks) if (!keys.contains(t.songKey)) return false;
            return true;
        }
    }

    public boolean needsBrowserBeforePlay() {
        synchronized (lock) { return browserBeforePlay; }
    }

    /**
     * 真实播放历史里的上一首；没有就 null。
     *
     * <p>只读快照，不推进任何游标 —— 调用方拿到的是"如果现在按上一首，会播哪首"。
     */
    public Track previous() {
        synchronized (lock) { return observedKey.isEmpty() ? previous : manualTarget(observedKey, true); }
    }

    private static boolean orderedContains(List<Track> ordered, String key) {
        if (ordered != null) for (Track track : ordered) if (track.songKey.equals(key)) return true;
        return false;
    }

    /** A projected command position; no history is written until Media3 commits. */
    static final class Position {
        final Track track;
        final int history;
        final List<Track> round;
        final long revision, visit;
        final Position prior;
        final boolean backwards;
        Position(Track t, int h, List<Track> r, long rev, long visit, Position p, boolean b) {
            track=t; history=h; round=r; revision=rev; this.visit=visit; prior=p; backwards=b;
        }
    }

    Position plan(String current, Position pending, boolean back) {
        synchronized (lock) {
            Position from = pending;
            if (from == null || from.revision != orderRevision || from.visit != visitEpoch) {
                Track anchor = trackFor(current);
                if (anchor == null) return null;
                from = new Position(anchor, current.equals(observedKey) ? historyCursor : -1,
                    tracks, orderRevision, visitEpoch, null, false);
            }
            if (from.prior != null && back != from.backwards) return from.prior;
            int h = from.history + (back ? -1 : 1);
            if (mode == Mode.SHUFFLE && from.history >= 0 && h >= 0 && h < playbackHistory.size()) {
                return new Position(playbackHistory.get(h), h, from.round, orderRevision, visitEpoch, from, back);
            }
            if (mode == Mode.SHUFFLE && back) {
                return previous != null && previousAnchor.equals(from.track.songKey)
                    && !previous.songKey.equals(from.track.songKey) && contains(previous.songKey)
                    ? new Position(previous, -1, from.round, orderRevision, visitEpoch, from, true) : null;
            }
            List<Track> round = from.round;
            int i = -1;
            for (int j = 0; j < round.size(); j++) if (round.get(j).songKey.equals(from.track.songKey)) { i=j; break; }
            if (i < 0) return null;
            i += back ? -1 : 1;
            if (i < 0 || i >= round.size()) {
                if (mode != Mode.LOOP_ALL && !(mode == Mode.SHUFFLE && loopAll)) return null;
                if (mode == Mode.SHUFFLE) round = sameKeys(round, tracks) ? followingRound() : ShuffleCycle.next(round);
                i = back ? round.size() - 1 : 0;
            }
            return new Position(round.get(i), -1, round, orderRevision, visitEpoch, from, back);
        }
    }

    public Track manualTarget(String current, boolean backwards) {
        Position pos = plan(current, null, backwards);
        return pos == null ? null : pos.track;
    }

    boolean valid(Position target) {
        synchronized (lock) { return target != null && target.revision == orderRevision && target.visit == visitEpoch && contains(target.track.songKey); }
    }

    /** 只改模式（用户在通知栏/界面切了循环），同样换代次。 */
    public long setMode(Mode mode, boolean loopAll) {
        synchronized (lock) {
            if (this.mode != mode || this.loopAll != loopAll) orderRevision++;
            this.mode = mode == null ? Mode.SEQUENCE : mode;
            this.loopAll = loopAll;
            this.generation += 1;
            return this.generation;
        }
    }

    public long generation() {
        synchronized (lock) { return generation; }
    }

    public int size() {
        synchronized (lock) { return tracks.size(); }
    }

    public Mode mode() {
        synchronized (lock) { return mode; }
    }

    public boolean loopAll() {
        synchronized (lock) { return loopAll; }
    }

    public long syncedAt() {
        synchronized (lock) { return syncedAt; }
    }

    public String origin() {
        synchronized (lock) { return origin; }
    }

    public boolean isEmpty() {
        synchronized (lock) { return tracks.isEmpty(); }
    }

    /**
     * 这首歌是否仍在这份逻辑歌单里。
     *
     * 续播结果的过期判定用它，而不是用「代次必须相等」：代次表达的是「歌单内容变过一次」，
     * 一次普通同步（哪怕只是顺序微调）就会 +1，但**已经取到的播放地址与歌单重排无关**。
     * 用代次当过期条件，会让握手成功的地址在同步之后被丢掉、然后重新解析一遍 ——
     * 真机 1.3.50 的 "adopt 成功 → playlist-sync 换代次 → 同一首重新解析 → 网络失败 giveup"
     * 就是这条。这首歌真的被移出歌单时才该作废。
     */
    public boolean contains(String songKey) {
        if (songKey == null || songKey.isEmpty()) return false;
        synchronized (lock) {
            for (Track track : tracks) if (songKey.equals(track.songKey)) return true;
            return false;
        }
    }

    /**
     * 逻辑歌单里这首歌的封面地址（没有就空串）。
     *
     * <p>存在的理由：已经进入 Media3 队列的 MediaItem 带着**当时**的 tag。如果那一次同步
     * 交上来的封面是空的（旧版本读错了字段），即使之后 JS 重新同步补上了正确地址，
     * 队列里那一项的 tag 也不会变 —— 切到它时仍然没有封面。这里给读取方一条「按 songKey
     * 回到当前逻辑歌单查一次」的路，让修正过的数据能追上已经在队列里的项。
     */
    public String artworkFor(String songKey) {
        if (songKey == null || songKey.isEmpty()) return "";
        synchronized (lock) {
            for (Track track : tracks) {
                if (songKey.equals(track.songKey)) return track.artwork;
            }
            return "";
        }
    }

    /** 逻辑歌单里第 index 首。越界返回 null。 */
    public Track at(int index) {        synchronized (lock) {
            return index >= 0 && index < tracks.size() ? tracks.get(index) : null;
        }
    }

    /** 取逻辑歌单里 songKey 对应的那一首，用于诊断说明"这首歌原本从哪个音源来"。 */
    public Track trackFor(String songKey) {
        int index = indexOf(songKey);
        return index < 0 ? null : at(index);
    }

    /** 找到 songKey 在逻辑歌单里的位置；不在列表里返回 -1。 */
    public int indexOf(String songKey) {
        if (songKey == null || songKey.isEmpty()) return -1;
        synchronized (lock) {
            for (int i = 0; i < tracks.size(); i++) if (tracks.get(i).songKey.equals(songKey)) return i;
            return -1;
        }
    }

    /** 逻辑歌单里 currentSongKey 之后还剩几首（不含它自己）。不在列表里返回 0。 */
    public int remainingAfter(String songKey) {
        synchronized (lock) {
            int index = indexOf(songKey);
            if (index < 0) return 0;
            return Math.max(0, tracks.size() - index - 1);
        }
    }

    /**
     * 从 currentSongKey 推进一次。
     *
     * 返回 END 只有一种含义：**逻辑歌单真的到头了**（顺序模式且没有列表循环）。
     * 找不到 currentSongKey 也返回 END —— 但那不是"播完了"，而是"原生不知道现在播的是谁"，
     * 调用方必须把它当成"需要重新同步"，而不是"可以停"。见 {@link #canDecide}。
     */
    public Step advance(String currentSongKey) {
        synchronized (lock) {
            if (tracks.isEmpty()) return new Step(Outcome.END, null, -1, generation);
            if (mode == Mode.REPEAT_ONE) {
                int index = indexOf(currentSongKey);
                Track current = index >= 0 ? tracks.get(index) : null;
                return new Step(Outcome.REPEAT_CURRENT, current, index, generation);
            }
            int index = indexOf(currentSongKey);
            if (index < 0) return new Step(Outcome.END, null, -1, generation);
            if (mode == Mode.SHUFFLE && currentSongKey.equals(observedKey) && historyCursor >= 0
                    && historyCursor + 1 < playbackHistory.size()) {
                Track next = playbackHistory.get(historyCursor+1);
                return new Step(Outcome.ADVANCE, next, indexOf(next.songKey), generation);
            }
            int next = index + 1;
            if (next < tracks.size()) return new Step(Outcome.ADVANCE, tracks.get(next), next, generation);
            boolean wrap = mode == Mode.LOOP_ALL || (mode == Mode.SHUFFLE && loopAll);
            if (!wrap) return new Step(Outcome.END, null, -1, generation);
            if (tracks.size() == 1) return new Step(Outcome.REPEAT_CURRENT, tracks.get(0), 0, generation);
            if (mode == Mode.SHUFFLE) return new Step(Outcome.ADVANCE, followingRound().get(0), 0, generation);
            return new Step(Outcome.ADVANCE, tracks.get(0), 0, generation);
        }
    }

    /**
     * 原生能不能自己决定下一首。
     *
     * 与 {@link Step#outcome} == END 区分开：列表为空、或当前曲目不在这个列表里，
     * 都意味着"原生无法判断"，此时绝不能推出"播放结束"，只能继续走原来的 JS 通道。
     */
    public boolean canDecide(String currentSongKey) {
        synchronized (lock) {
            if (tracks.isEmpty()) return false;
            if (mode == Mode.REPEAT_ONE) return true;
            return indexOf(currentSongKey) >= 0;
        }
    }

    /** 把当前曲目之后、尚未解析的第 n 首（n 从 1 开始）取出来，用于提前补窗口。 */
    public Track lookahead(String currentSongKey, int offset) {
        synchronized (lock) {
            int index = indexOf(currentSongKey);
            if (index < 0) return null;
            if (offset > 0 && mode == Mode.SHUFFLE && currentSongKey.equals(observedKey) && historyCursor >= 0) {
                int remaining = playbackHistory.size() - historyCursor - 1;
                if (offset <= remaining) return playbackHistory.get(historyCursor + offset);
                if (remaining > 0) { index = indexOf(playbackHistory.get(playbackHistory.size()-1).songKey); offset -= remaining; }
            }
            int target = index + offset;
            if (target < 0 || target >= tracks.size()) {
                boolean wrap = mode == Mode.LOOP_ALL || (mode == Mode.SHUFFLE && loopAll);
                if (!wrap || tracks.isEmpty()) return null;
                if (mode == Mode.SHUFFLE && target >= tracks.size()) {
                    List<Track> round = followingRound();
                    target -= tracks.size();
                    while (target >= round.size()) { target -= round.size(); round = ShuffleCycle.next(round); }
                    return round.get(target);
                }
                target = target % tracks.size();
                if (target < 0) target += tracks.size();
            }
            return tracks.get(target);
        }
    }

    private List<Track> followingRound() {
        if (nextRound == null) nextRound = ShuffleCycle.next(tracks);
        return nextRound;
    }

    /** Commit a forecast only when Media3 actually enters it; peeks never consume songs. */
    public boolean observeCurrent(String key) {
        return observeCurrent(key, true);
    }

    public boolean observeCurrent(String key, boolean automatic) {
        return observeCurrent(key, automatic, false);
    }

    public boolean observeCurrent(String key, boolean automatic, boolean backwards) {
        return observeCurrent(key, automatic, backwards, null);
    }

    boolean observeCurrent(String key, boolean automatic, boolean backwards, Position target) {
        synchronized (lock) {
            boolean changed = false;
            int priorCursor = historyCursor;
            boolean planned = valid(target) && target.track.songKey.equals(key);
            boolean same = key != null && key.equals(observedKey);
            int forward = historyCursor + 1;
            boolean replay = mode == Mode.SHUFFLE && forward >= 0 && forward < playbackHistory.size()
                        && playbackHistory.get(forward).songKey.equals(key);
            if (!same && key != null && contains(key) && !backwards && mode == Mode.SHUFFLE
                    && loopAll && tracks.size() > 1 && !replay && (!planned || target.history < 0)) {
                List<Track> committed = null;
                if (planned && target.round != null && !sameKeys(tracks, target.round)) committed = target.round;
                else if (observedKey.equals(tracks.get(tracks.size()-1).songKey)
                        && (automatic || key.equals(followingRound().get(0).songKey))) committed = followingRound();
                if (committed != null) {
                    tracks = Collections.unmodifiableList(new ArrayList<>(committed)); nextRound = null;
                    orderRevision++; changed = true;
                }
            }
            Track entered = trackFor(key);
            if (entered != null && (!same || historyCursor < 0 || planned)) {
                if (planned && target.history >= 0 && target.history < playbackHistory.size()
                        && playbackHistory.get(target.history).songKey.equals(key)) historyCursor = target.history;
                else if (same && historyCursor >= 0) { /* repeated Media3 notification */ }
                else if ((backwards || !automatic && !planned && !replay) && historyCursor > 0
                        && playbackHistory.get(historyCursor - 1).songKey.equals(key)) historyCursor--;
                else if (!backwards && replay) historyCursor++;
                else if (backwards && historyCursor >= 0) {
                    // A known previous snapshot not in our buffer goes BEFORE the old song.
                    playbackHistory.add(historyCursor, entered);
                    if (playbackHistory.size() > 256) playbackHistory.remove(playbackHistory.size()-1);
                } else {
                    while (playbackHistory.size() > historyCursor + 1) playbackHistory.remove(playbackHistory.size()-1);
                    playbackHistory.add(entered);
                    if (playbackHistory.size() > 256) playbackHistory.remove(0);
                    historyCursor = playbackHistory.size()-1;
                }
            }
            if (!same && previousAnchor.equals(observedKey)) { previousAnchor = ""; previous = null; }
            if (!same || historyCursor != priorCursor) visitEpoch++;
            observedKey = key == null ? "" : key;
            return changed;
        }
    }

    private static boolean sameKeys(List<Track> a, List<Track> b) {
        if (a == b) return true;
        if (a.size() != b.size()) return false;
        for (int i = 0; i < a.size(); i++) if (!a.get(i).songKey.equals(b.get(i).songKey)) return false;
        return true;
    }

    void writeHistory(org.json.JSONObject state) {
        synchronized (lock) {
            org.json.JSONArray keys = new org.json.JSONArray();
            for (Track t : playbackHistory) keys.put(t.songKey);
            try { state.put("historyKeys", keys); state.put("historyCursor", historyCursor); }
            catch (org.json.JSONException ignore) { }
        }
    }

    public org.json.JSONArray orderKeys() {
        synchronized (lock) {
            org.json.JSONArray result = new org.json.JSONArray();
            for (Track track : tracks) result.put(track.songKey);
            return result;
        }
    }

    /** 诊断用快照，不含任何 URL 与歌词。 */
    public org.json.JSONObject snapshot() {
        synchronized (lock) {
            try {
                return new org.json.JSONObject()
                    .put("size", tracks.size())
                    .put("mode", mode.name().toLowerCase(Locale.US))
                    .put("loopAll", loopAll)
                    .put("generation", generation)
                    .put("syncedAt", syncedAt)
                    .put("origin", origin).put("historySize", playbackHistory.size()).put("historyCursor", historyCursor);
            } catch (Exception error) {
                return new org.json.JSONObject();
            }
        }
    }
}
