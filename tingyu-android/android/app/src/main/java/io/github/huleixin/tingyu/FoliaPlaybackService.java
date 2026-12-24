package io.github.huleixin.tingyu;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.graphics.Bitmap;
import android.content.Context;
import android.content.Intent;
import android.net.wifi.WifiManager;
import android.media.MediaMetadata;
import android.media.AudioAttributes;
import android.media.session.MediaController;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;

import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;

import java.util.Collections;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.json.JSONObject;

import io.github.huleixin.tingyu.coloros.ColorOsLyricBridge;
import io.github.huleixin.tingyu.playback.PlaybackArtworkBinding;

public class FoliaPlaybackService extends Service {
    private static final String CHANNEL_ID = "folia_playback";
    private static final int NOTIFICATION_ID = 31009;
    public static final String ACTION_REFRESH_METADATA = "io.github.huleixin.tingyu.action.REFRESH_METADATA";
    private MediaSession mediaSession;
    private io.github.huleixin.tingyu.playback.usb.UsbMediaSessionVolume usbSessionVolume;
    private final ExecutorService artworkExecutor = Executors.newSingleThreadExecutor();
    // 封面下载统一走 NativeArtworkRepository（songKey 键，内存 LRU + 磁盘缓存）。
    // 此前服务这里自建 OkHttp、以 URL 为键独立下载独立缓存 —— 与 SongInfoLoader 的
    // 仓库互不命中，同一张图被两条链各下载一次、各存一份，锁屏与舞台还会互相触发重建。
    private final Set<PlaybackArtworkBinding.Track> pendingArtwork = Collections.newSetFromMap(new ConcurrentHashMap<>());
    private final PlaybackArtworkBinding artworkBinding = new PlaybackArtworkBinding();
    private boolean publishedPlayback = false;
    private PlaybackArtworkBinding.Track artworkAttempt;
    private long artworkAttemptAt = 0L;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private volatile String currentArtworkUrl = "";
    private volatile String appliedArtworkUrl = "";
    private volatile Bitmap appliedArtworkBitmap = null;
    private volatile String lastRequestedCoverUrl = "";
    private volatile String cachedTitle = "";
    private volatile String cachedArtist = "";
    private volatile boolean foregroundStarted = false;

    private volatile String cachedAlbum = "";
    private volatile String cachedCoverUrl = "";
    private volatile String cachedSongKey = "";
    private volatile long cachedDurationMs = 0L;
    private volatile String lastForegroundStartResult = "none";
    private volatile long lastForegroundStartAtElapsed = 0L;

    private void ensureForegroundStarted() {
        if (foregroundStarted) return;
        promoteForeground(
            buildNotification(cachedTitle, cachedArtist, cachedPlaying, appliedArtworkBitmap),
            true
        );
    }

    private void promoteForeground(Notification notification, boolean rethrow) {
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                androidx.core.app.ServiceCompat.startForeground(
                    this,
                    NOTIFICATION_ID,
                    notification,
                    android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
                );
            } else {
                startForeground(NOTIFICATION_ID, notification);
            }
            foregroundStarted = true;
            lastForegroundStartResult = "ok";
            lastForegroundStartAtElapsed = SystemClock.elapsedRealtime();
        } catch (RuntimeException error) {
            lastForegroundStartResult = error.getClass().getSimpleName();
            lastForegroundStartAtElapsed = SystemClock.elapsedRealtime();
            if (rethrow) throw error;
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                try {
                    manager.notify(NOTIFICATION_ID, notification);
                } catch (RuntimeException ignored) {
                }
            }
        }
    }
    /**
     * 这个时长是从哪来的：`media3`（播放器真实解析值，最可信）/ `playlist`（歌单给的值，
     * 换歌瞬间的期望值）/ `none`（谁都不知道）。诊断里必须能和 positionMs 一起看，
     * 否则「卡片 00:00」到底是发布错了还是播放器还没解析出来，就无法区分。
     */
    private volatile String cachedDurationSource = "none";
    private volatile long cachedPositionMs = 0L;
    private io.github.huleixin.tingyu.lyrics.LyricsFeatureHost lyricsFeatures;
    private volatile long cachedPositionUpdatedAt = 0L;
    private volatile boolean cachedPlaying = false;
    private long lastSystemSeekAt;
    private static volatile boolean running = false;
    private static volatile FoliaPlaybackService activeService;
    public static boolean playingCacheForDiagnostics() {
        FoliaPlaybackService service = activeService;
        return service != null && service.cachedPlaying;
    }

    public static io.github.huleixin.tingyu.playback.BackgroundSystemSnapshot.ServiceStatus inspectServiceForDiagnostics(Context context) {
        io.github.huleixin.tingyu.playback.BackgroundSystemSnapshot.ServiceStatus status =
            new io.github.huleixin.tingyu.playback.BackgroundSystemSnapshot.ServiceStatus();
        FoliaPlaybackService service = activeService;
        status.serviceRunning = service != null && running;
        try {
            NotificationManager nm = context.getSystemService(NotificationManager.class);
            if (nm != null) {
                status.notifEnabled = androidx.core.app.NotificationManagerCompat.from(context).areNotificationsEnabled();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    NotificationChannel ch = nm.getNotificationChannel(CHANNEL_ID);
                    status.channelImportance = ch == null ? -2 : ch.getImportance();
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    for (android.service.notification.StatusBarNotification sbn : nm.getActiveNotifications()) {
                        if (sbn != null && sbn.getId() == NOTIFICATION_ID) {
                            status.notifPosted = true;
                            Notification n = sbn.getNotification();
                            if (n != null) {
                                status.notifFgsFlag = (n.flags & Notification.FLAG_FOREGROUND_SERVICE) != 0;
                                status.notifOngoingFlag = (n.flags & Notification.FLAG_ONGOING_EVENT) != 0;
                            }
                            break;
                        }
                    }
                }
            }
        } catch (Throwable ignored) {
        }
        if (service == null) return status;
        status.fgsTypeMedia = Build.VERSION.SDK_INT >= 29
            ? (service.getForegroundServiceType() & android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK) != 0
            : service.foregroundStarted;
        status.fgStartResult = service.lastForegroundStartResult;
        status.wakeHeld = service.wakeLock != null && service.wakeLock.isHeld();
        status.cachePlaying = service.cachedPlaying;
        status.cachePositionMs = service.cachedPositionMs;
        if (service.mediaSession != null) {
            status.sessionActive = service.mediaSession.isActive();
            try {
                MediaController controller = service.mediaSession.getController();
                PlaybackState pb = controller == null ? null : controller.getPlaybackState();
                if (pb != null) {
                    status.sessionPlaybackState = pb.getState();
                    status.sessionPlaybackSpeed = pb.getPlaybackSpeed();
                }
                MediaMetadata meta = controller == null ? null : controller.getMetadata();
                status.sessionHasMediaId = meta != null && meta.getString(MediaMetadata.METADATA_KEY_MEDIA_ID) != null;
            } catch (Throwable ignored) {
            }
        }
        return status;
    }

    public static String backgroundDiagnosticState() {
        FoliaPlaybackService service = activeService;
        if (service == null) return "service:absent";
        return inspectServiceForDiagnostics(service).toStatusSymbol();
    }
    private static final String ACTION_START_PLAYBACK = "io.github.huleixin.tingyu.action.START_PLAYBACK";
    private static final String ACTION_CLEAR_PLAYBACK = "clear";
    private static final PlaybackServiceStartQueue<Intent> playbackStart = new PlaybackServiceStartQueue<>();

    // The Capacitor bridge delivers updates and clears on the same main queue as
    // service lifecycle callbacks. Only a cold start acquires an Android FGS deadline.
    static void dispatchPlaybackUpdate(Context context, Intent update) {
        if (playbackStart.replacePending(update)) return;
        FoliaPlaybackService service = activeService;
        if (service != null && service.foregroundStarted && running) {
            service.applyPlaybackUpdate(update);
            return;
        }
        playbackStart.begin(update);
        try {
            ContextCompat.startForegroundService(context, new Intent(update).setAction(ACTION_START_PLAYBACK));
        } catch (RuntimeException error) {
            playbackStart.take();
            throw error;
        }
    }

    static void clearPlaybackUpdate(Context context) {
        if (ignoreRendererClearWhilePlaying()) return;
        // Android must see the requested service promote before it may be stopped.
        if (playbackStart.replacePending(new Intent().setAction(ACTION_CLEAR_PLAYBACK))) return;
        if (context.stopService(new Intent(context, FoliaPlaybackService.class))) running = false;
    }
    private static boolean ignoreRendererClearWhilePlaying() {
        if (!io.github.huleixin.tingyu.playback.NativeAudioEngine.isPlaybackActive()) return false;
        io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("service-clear-ignored",
            new com.getcapacitor.JSObject().put("reason", "native-playback-intent"));
        return true;
    }
    private PowerManager.WakeLock wakeLock;
    private WifiManager.WifiLock wifiLock;
    private static volatile String powerDiagnostic = "inactive";
    private static final long SERVICE_HEARTBEAT_INTERVAL_MS = 10_000L;
    /**
     * `service-start` 的重复记录间隔。前台服务每次收到播放状态推送都会走一遍 `onStartCommand`，
     * 崩溃历史只留 20 条，不节流的话这些重复记录会把真正的退出原因挤掉。
     */
    private static final long SERVICE_START_RECORD_INTERVAL_MS = 5_000L;
    private volatile boolean lastPlaying = false;
    /** Last (track, lyric state) pair written to metadata; only used to dedupe diagnostics. */
    private volatile String lastLyricState = "";
    /**
     * 会话侧歌词自检。v1.3.59 是一个「每首歌只跑一次」的字符串标记，且标记写在判定之前 ——
     * 换歌瞬间歌词还 pending 时额度就被消耗掉，等歌词 ready 时函数第一行就 return 了。
     * 现在交给纯状态机 {@link LyricPublishGuard}：pending 不消耗额度、ready 要验证身份与版本、
     * 每个 (songKey, 歌词版本) 最多重发 3 次。
     */
    private final io.github.huleixin.tingyu.playback.LyricPublishGuard lyricGuard =
        new io.github.huleixin.tingyu.playback.LyricPublishGuard();
    /**
     * 歌曲切换代次。异步补发（回读后的再检、延迟重发）都带着它，换代次即作废，
     * 旧歌的迟到任务不会把新歌的 metadata 改回去。
     */
    private volatile long lyricGeneration;
    /** 自检回读的间隔：MediaSession 的 setMetadata 到 controller 可见之间有一次 IPC + 回调。 */
    private static final long LYRIC_RECHECK_MS = 400L;
    private volatile String lastLyricSessionState = "";
    /** Own-session controller, used only to read back what the session really exposes. */
    private volatile MediaController selfController;
    private volatile long lastServiceStartRecordAt = 0L;
    private volatile boolean lastServiceStartPlaying = false;
    private volatile String lastServiceStartSongKey = "";
    /**
     * 上一次写 {@code MediaSession.setPlaybackState} 的时刻（elapsedRealtime）。
     *
     * <p>后台连续播放期间，换歌/暂停/seek 之外**没有任何东西**会再刷 PlaybackState，
     * 而消费端（灵动岛 / SystemUI / 蓝牙车载）读的就是「会话里最后一个 PlaybackState」，
     * 用 {@code position + speed × (now − updateTime)} 外推。时间戳停在几分钟前时，
     * 任何重新订阅的消费端都会外推出一个远超时长的位置 —— 歌词不再推进、甚至整片消失，
     * 只能等下一次换歌才恢复。所以播放中必须周期性刷新（判定见 {@link SessionClockHeartbeat}）。
     */
    private volatile long lastPlaybackStateAtElapsed = 0L;
    /** 只刷 PlaybackState：不重建 metadata、不动通知、不写诊断、不碰封面、不取词。 */
    private final Runnable sessionClockRunnable = new Runnable() {
        @Override
        public void run() {
            try {
                refreshSessionClock();
                if (cachedPlaying) {
                    RearLyricsCoordinator.get(FoliaPlaybackService.this).pulseHeartbeat(SystemClock.elapsedRealtime());
                }
            } catch (Throwable ignored) {
                // 时钟刷新失败绝不能影响播放。
            }
            mainHandler.postDelayed(this, SessionClockHeartbeat.INTERVAL_MS);
        }
    };
    private final Runnable serviceHeartbeatRunnable = new Runnable() {
        @Override
        public void run() {
            recordServiceHeartbeat();
            // 锁屏连播期间的第三个采样时点：卡片上看到的一切，10s 落一次。
            noteSessionSample("tick");
            // 心跳顺带一次受控自检：guard 是幂等的（版本一致时什么都不做），
            // 且每个 (songKey, 版本) 最多重发 3 次，因此这不是轮询、也不会反复刷新。
            if (cachedPlaying) {
                ensureLyricPublished("heartbeat");
                RearLyricsCoordinator.get(FoliaPlaybackService.this).pulseHeartbeat(SystemClock.elapsedRealtime());
            }
            mainHandler.postDelayed(this, SERVICE_HEARTBEAT_INTERVAL_MS);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        // Create the MediaSession before starting the foreground notification so even the first
        // cold-start notification already carries MediaStyle + session token.
        createNotificationChannel();
        mediaSession = new MediaSession(this, "FoliaPlayback");
        mediaSession.setPlaybackToLocal(new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
        usbSessionVolume = new io.github.huleixin.tingyu.playback.usb.UsbMediaSessionVolume(mediaSession,
            io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(this));
        mediaSession.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
        mediaSession.setSessionActivity(PendingIntent.getActivity(this, 0,
            new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { emit("play"); }
            @Override public void onPause() { emit("pause"); }
            @Override public void onSkipToNext() { emit("next"); }
            @Override public void onSkipToPrevious() { emit("previous"); }
            @Override public void onStop() { emit("stop"); }
            @Override public void onSeekTo(long positionMs) {
                cachedPositionMs = Math.max(0L, cachedDurationMs > 0 ? Math.min(positionMs, cachedDurationMs) : positionMs);
                cachedPositionUpdatedAt = SystemClock.elapsedRealtime();
                lastSystemSeekAt = System.currentTimeMillis();
                FoliaNativePlugin.emitMediaSeek(cachedPositionMs);
                lastPlaybackStateAtElapsed = SystemClock.elapsedRealtime();
                mediaSession.setPlaybackState(buildPlaybackState(cachedPlaying, cachedPositionMs, cachedSongKey));
            }
        });
        mediaSession.setActive(true);
        // Satisfy the foreground-service deadline before disk IO, hooks or playback metadata.
        ensureForegroundStarted();
        if(getSharedPreferences("rear_lyrics",MODE_PRIVATE).getBoolean("auto_enabled",false)){
            RearColdVisualConfig.prepare(this);
            io.github.huleixin.tingyu.workshop.WorkshopStore.prepareRear(this);
        }
        // 后台播放服务单独特拉起进程时不算「主界面启动」：它不加载 React，不该计入启动失败。
        io.github.huleixin.tingyu.diagnostics.StartupGuard.noteEntry("service");
        running = true;
        if (LspRearBridge.selected(this)) LspRearBridge.request(this);
        // 恢复 JS 同步过的歌词偏移（进程重建后、WebView 启动前，原生兜底取词就要用）。
        io.github.huleixin.tingyu.playback.LyricOffsetPersistence.loadOnce(this);
        PowerManager powerManager = (PowerManager) getSystemService(POWER_SERVICE);
        if (powerManager != null) {
            wakeLock = powerManager.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Folia:Playback");
            wakeLock.setReferenceCounted(false);
        }
        WifiManager wifiManager = (WifiManager) getApplicationContext().getSystemService(WIFI_SERVICE);
        // Android 10+ low-latency locks are for interactive networking: they cost power and
        // are inactive with the screen off. Buffered music needs no gaming Wi-Fi mode.
        if (wifiManager != null && Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            wifiLock = wifiManager.createWifiLock(WifiManager.WIFI_MODE_FULL, "Folia:Playback");
            wifiLock.setReferenceCounted(false);
        }
        recordServiceLifecycle("service-create", "Foreground playback service created");
        // 洛雪音源运行时归播放进程所有：它拿的是 applicationContext，
        // MainActivity 重建、插件实例重建都与它无关。
        io.github.huleixin.tingyu.lx.LxRuntimeHost.INSTANCE.attach(this);
        io.github.huleixin.tingyu.playback.PlaybackDiagnostics.initialize(this);
        io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("service-create",
            new com.getcapacitor.JSObject().put("pid", android.os.Process.myPid()));
        activeService = this;
        lyricsFeatures = new io.github.huleixin.tingyu.lyrics.LyricsFeatureHost(this,
            new io.github.huleixin.tingyu.lyrics.CarLyricsSessionSink() {
                @Override
                public void publishMetadata(MediaMetadata metadata, boolean syncQueue) {
                    if (mediaSession == null || !running) throw new IllegalStateException("Playback session unavailable");
                    // Queue must be written before metadata: AOSP Bluetooth MediaPlayerWrapper
                    // compares the queue current item with the incoming metadata. If the queue
                    // still carries the previous title, the update goes through the 2 s timeout
                    // path and every lyric line in that window is dropped. NeriPlayer documents
                    // the same ordering. A queue failure must not block metadata publication.
                    if (syncQueue) {
                        try {
                            String mediaId = metadata.getString(MediaMetadata.METADATA_KEY_MEDIA_ID);
                            String queueKey = mediaId == null || mediaId.isEmpty() ? cachedSongKey : mediaId;
                            mediaSession.setQueue(Collections.singletonList(
                                new MediaSession.QueueItem(metadata.getDescription(), queueId(queueKey))));
                        } catch (Throwable queueError) {
                            io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lyrics-queue-error",
                                new com.getcapacitor.JSObject().put("error", queueError.getClass().getSimpleName()));
                        }
                    }
                    mediaSession.setMetadata(metadata);
                    MediaMetadata observed = readSessionMetadata();
                    io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lyrics-metadata-session",
                        new com.getcapacitor.JSObject().put("readbackMatches", observed != null
                            && java.util.Objects.equals(metadata.getString(MediaMetadata.METADATA_KEY_MEDIA_ID), observed.getString(MediaMetadata.METADATA_KEY_MEDIA_ID))
                            && java.util.Objects.equals(metadata.getString(MediaMetadata.METADATA_KEY_TITLE), observed.getString(MediaMetadata.METADATA_KEY_TITLE)))
                            .put("vehicleVerified", false));
                }

                @Override
                public void publishSessionExtras(Bundle extras) {
                    if (mediaSession == null || !running) throw new IllegalStateException("Playback session unavailable");
                    mediaSession.setExtras(extras);
                }
            });
        mainHandler.post(serviceHeartbeatRunnable);
        mainHandler.post(sessionClockRunnable);
    }

    /** 播放中周期性刷新 PlaybackState：消费端靠它的时间戳外推播放位置。 */
    private void refreshSessionClock() {
        if (mediaSession == null || !running) return;
        // Reconcile a missed pause/buffering callback before a stopped clock suppresses the heartbeat.
        refreshNativePlayback(false);
        // 门控用 Media3 的真实时钟：后台没有 WebView 推状态，cachedPlaying 可能停在
        // 几分钟前的结论上；而发布内容由 buildPlaybackState 自己取真实时钟，这里只判断
        // 「要不要发」。
        long[] clock = io.github.huleixin.tingyu.playback.NativeAudioEngine.mediaClock(cachedSongKey);
        boolean playing = clock != null ? clock[1] == 1 : cachedPlaying;
        long now = SystemClock.elapsedRealtime();
        if (!SessionClockHeartbeat.shouldPublish(mediaSession.isActive(), playing,
                now, lastPlaybackStateAtElapsed)) {
            return;
        }
        lastPlaybackStateAtElapsed = now;
        if (clock != null) {
            cachedPositionMs = clock[0];
            cachedPositionUpdatedAt = now;
            cachedPlaying = playing;
        }
        PlaybackState state = buildPlaybackState(cachedPlaying, cachedPositionMs, cachedSongKey);
        mediaSession.setPlaybackState(state);
        // 端到端账本只记「会话时钟还活着」，且只在会话真的刷新时更新一次时间戳。
        io.github.huleixin.tingyu.playback.LyricSyncLedger.get().session(
            true, cachedPlaying,
            state == null ? cachedPositionMs : state.getPosition(),
            cachedDurationMs, android.os.SystemClock.elapsedRealtime());
    }

    /** ColorOS lyric bridge uses this to decide whether a metadata refresh intent is worth sending. */
    public static boolean isRunning() {
        return running;
    }

    /**
     * A sticky restart inherits the engine but not the WebView's last push.
     *
     * Cached fields can still be empty (the service was recycled before any push landed in this
     * instance), and rebuilding metadata from empty fields would publish a nameless session -
     * for the lyric consumer that looks like "this track has no lyrics". The engine's current
     * media item is the authority here, so the identity, title and position are taken from it,
     * and the lyric timeline for that exact song key is attached by the usual metadata build.
     */
    private void restoreFromEngine() {
        com.getcapacitor.JSObject tag = io.github.huleixin.tingyu.playback.NativeAudioEngine.currentTrackTag();
        if (tag == null) return;
        String key = tag.optString("songKey");
        if (key.isEmpty()) return;
        boolean songChanged = !key.equals(cachedSongKey);
        cachedSongKey = key;
        lyricGeneration++;
        lyricGuard.onTrack(key, lyricGeneration);
        if (songChanged || tag.has("title")) cachedTitle = tag.optString("title");
        if (songChanged || tag.has("artist")) cachedArtist = tag.optString("artist");
        if (songChanged || tag.has("album")) cachedAlbum = tag.optString("album");
        // Current-item fields only: an item without cover art cannot inherit a preceding item's URI.
        String cover = tag.optString("coverUrl", "").trim();
        if (cover.isEmpty()) cover = tag.optString("artwork", "").trim();
        if (songChanged || !cover.isEmpty()) cachedCoverUrl = cover;
        long duration = tag.optLong("duration", 0L);
        if (duration <= 0L) duration = tag.optLong("durationMs", 0L);
        if (songChanged || duration > 0) cachedDurationMs = Math.max(0L, duration);
        cachedPositionMs = Math.max(0L, tag.optLong("position", 0L));
        cachedPositionUpdatedAt = SystemClock.elapsedRealtime();
        cachedPlaying = tag.optBoolean("playing", false);
        publishedPlayback = true;
        bindArtwork();
        io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("service-restore-engine",
            new com.getcapacitor.JSObject()
                .put("song", io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(cachedSongKey))
                .put("positionMs", cachedPositionMs)
                .put("lyric", ColorOsLyricBridge.stateOf(cachedSongKey)));
        // 服务进程被重建后同样要补一次歌曲信息：歌词/封面都该由原生自己续上，而不是等 App 打开。
        io.github.huleixin.tingyu.playback.NativeAudioEngine.scheduleSongInfoForCurrent();
    }

    /** Media3 state changes reach the system without routing through JS or restarting this service. */
    public static void nativePlaybackChanged(boolean forcePosition) {
        FoliaPlaybackService service = activeService;
        if (service == null) return;
        if (Looper.myLooper() != Looper.getMainLooper()) {
            service.mainHandler.post(() -> nativePlaybackChanged(forcePosition)); return;
        }
        if (!service.publishedPlayback || !running) return;
        // Publish a pause before returning to the looper: Media3 can release its wake lock now.
        service.refreshNativePlayback(forcePosition);
    }

    private void refreshNativePlayback(boolean forcePosition) {
        if (activeService != this || !running || mediaSession == null) return;
        long[] nativeClock = io.github.huleixin.tingyu.playback.NativeAudioEngine.mediaClock(cachedSongKey);
        if (nativeClock == null) return; // A new track's metadata is published separately by Media3.
        // 换歌瞬间 Media3 还没解析出容器时长，卡片先用歌单给的先验值。READY 之后真实值到了，
        // 这里纠正**一次**并重建 metadata：不做的话，凡是歌单时长与容器时长不一致的曲目，
        // 总时长会一直是错的，只有用户重新打开 App（JS 重新推一遍）才会好 —— 正是要消掉的行为。
        long engineDuration = io.github.huleixin.tingyu.playback.NativeAudioEngine.durationMsFor(cachedSongKey);
        if (engineDuration > 0L && Math.abs(engineDuration - cachedDurationMs) > 1_000L) {
            long previous = cachedDurationMs;
            cachedDurationMs = engineDuration;
            cachedDurationSource = "media3";
            io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("duration-corrected",
                new com.getcapacitor.JSObject()
                    .put("song", io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(cachedSongKey))
                    .put("fromMs", previous).put("toMs", engineDuration));
            publishMetadata(appliedArtworkBitmap);
            io.github.huleixin.tingyu.playback.SongInfoLoader.onDurationResolvedIfAvailable(cachedSongKey, engineDuration);
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) manager.notify(NOTIFICATION_ID, buildNotification(cachedTitle, cachedArtist, cachedPlaying, appliedArtworkBitmap));
        }
        PlaybackSessionClock state = PlaybackSessionClock.resolve(cachedPlaying, cachedPositionMs, nativeClock);
        long now = SystemClock.elapsedRealtime();
        long projected = PlaybackPositionClock.at(cachedPlaying, cachedPositionMs, cachedPositionUpdatedAt, now, cachedDurationMs);
        if (!state.shouldPublish(cachedPlaying, projected, forcePosition)) return;
        boolean changed = cachedPlaying != state.playing;
        cachedPlaying = state.playing; cachedPositionMs = state.position;
        cachedPositionUpdatedAt = now; lastPlaying = cachedPlaying;
        lastPlaybackStateAtElapsed = SystemClock.elapsedRealtime();
        mediaSession.setPlaybackState(buildPlaybackState(cachedPlaying, cachedPositionMs, cachedSongKey));
        ensureLyricPublished("native-state");
            if (changed) {
                io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("native-session-state",
                    new com.getcapacitor.JSObject().put("playing", cachedPlaying).put("positionMs", cachedPositionMs));
                Notification updated = buildNotification(cachedTitle, cachedArtist, cachedPlaying, appliedArtworkBitmap);
                if (cachedPlaying) {
                    promoteForeground(updated, false);
                } else {
                    NotificationManager manager = getSystemService(NotificationManager.class);
                    if (manager != null) manager.notify(NOTIFICATION_ID, updated);
                }
                updatePlaybackLocks(cachedPlaying);
            RearLyricsCoordinator.get(this).playback(cachedPlaying);
            recordServiceLifecycle("native-session-state", "playing=" + cachedPlaying + ", positionMs=" + cachedPositionMs);
        }
    }

    /** Publish the new item's lock-screen metadata without waiting for a WebView round trip. */
    public static void publishQueuedTrack(android.content.Context context, JSONObject track, boolean playing) {
        FoliaPlaybackService service=activeService;
        if(!running||service==null)return;
        Intent intent=new Intent(context,FoliaPlaybackService.class);
        for(String key:new String[]{"title","artist","album","songKey"})intent.putExtra(key,track.optString(key));
        // 封面字段有**两个**名字：JS 播放插件推当前曲时叫 coverUrl，原生队列项（以及续播接管项）
        // 的 tag 里叫 artwork。这里过去只读 coverUrl，于是每次原生自动切歌都把封面当成空值推给
        // 服务 —— 这就是「锁屏切第二首连封面也没了」的直接原因：不是没下载到，是地址在换歌那一刻就丢了。
        String cover=track.optString("coverUrl","");
        if(cover.isEmpty())cover=track.optString("artwork","");
        intent.putExtra("coverUrl",cover);
        // 同理 `duration` 与 `durationMs` 两种写法都要认（原生队列项只有后者）。
        long duration=track.optLong("duration",0L);
        if(duration<=0L)duration=track.optLong("durationMs",0L);
        intent.putExtra("duration",duration).putExtra("position",0L)
            .putExtra("capturedAtMs",System.currentTimeMillis()).putExtra("playing",playing);
        service.mainHandler.post(()->{
            if(activeService==service&&running)service.applyPlaybackUpdate(intent);
        });
    }

    /**
     * 原生取到的歌词要写进当前 metadata。
     *
     * <p>只在这一首**仍然是服务正在发布的那一首**时重建：迟到的结果既不能覆盖新歌，也不能
     * 在用户已经切走之后把卡片改回去。歌词本身早已按 songKey 存进 {@link ColorOsLyricBridge}，
     * 所以这里真正的动作是「让系统面板读一次」。
     */
    public static boolean applyNativeLyric(String songKey, String json) {
        FoliaPlaybackService service = activeService;
        if (service == null || !running || songKey == null) return false;
        service.mainHandler.post(() -> {
            try {
                if (activeService != service || !running) return;
                applyNativeLyric(songKey, json, 6);
            } catch (Throwable error) {
                // 后台歌词只是附加信息：重建 metadata 失败不能把正在放歌的进程带走。
                io.github.huleixin.tingyu.CrashDiagnostics.record(service, "lyrics-apply", "main", error);
            }
        });
        return true;
    }

    /**
     * @param retries 服务身份尚未跟上的补救机会。换歌瞬间歌词结果与 {@code onStartCommand}
     *                都排在主线程队列上，歌词可能先到 —— 直接丢弃会让这首歌在灵动岛上
     *                整首留白（真机 2026-10-31：第一首正常、第二/三首无词的主因）。
     *                与封面路径同款处理：若引擎当前曲就是它，短暂延后重认，仍要求到点时
     *                服务的当前曲确实是它。
     */
    private static void applyNativeLyric(String songKey, String json, int retries) {
        FoliaPlaybackService service = activeService;
        if (service == null || !running) return;
        boolean matched = songKey.equals(service.cachedSongKey);
        io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lyrics-apply",
            new com.getcapacitor.JSObject()
                .put("song", io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(songKey))
                .put("matched", matched)
                .put("retries", retries)
                .put("state", ColorOsLyricBridge.stateOf(songKey))
                .put("wrote", json == null ? "none" : "timeline"));
        if (!matched) {
            boolean engineIsSong = songKey.equals(
                io.github.huleixin.tingyu.playback.NativeAudioEngine.currentKey());
            if (retries > 0 && engineIsSong) {
                service.mainHandler.postDelayed(
                    () -> applyNativeLyric(songKey, json, retries - 1), 700L);
            } else if (engineIsSong) {
                // 补救次数用完，但引擎确实在这一首：再要一次 metadata 重建（走既有的
                // ACTION_REFRESH_METADATA，不新建会话），让桥上的时间轴在下一轮发布里被带上。
                // 不做这一步的话，这一首的灵动岛歌词会一直空到下一次元数据变化。
                ColorOsLyricBridge.requestRefresh(service);
            }
            return;
        }
        service.publishMetadata(service.appliedArtworkBitmap);
        NotificationManager manager = service.getSystemService(NotificationManager.class);
        if (manager != null) {
            manager.notify(NOTIFICATION_ID,
                service.buildNotification(service.cachedTitle, service.cachedArtist,
                    service.cachedPlaying, service.appliedArtworkBitmap));
        }
    }

    /**
     * 原生取到的封面要写进当前 metadata。
     *
     * <p>三道闸：仍在这一首、服务仍在跑、位图非空。任何一条不满足就什么都不做 ——
     * 把上一首的封面写进新歌，比不显示封面糟得多。
     */
    public static boolean applyNativeArtwork(String songKey, String artworkUrl, Bitmap bitmap) {
        return applyNativeArtwork(songKey, artworkUrl == null ? "" : artworkUrl.trim(), bitmap, 1);
    }

    /**
     * @param retries 还剩几次补救机会。仅用于「结果到得比服务的换歌发布还早」这一种时序：
     *                `startService` 投递的 `onStartCommand` 与本方法都排在主线程队列上，
     *                缓存命中的封面可能先到，此时 {@code cachedSongKey} 还停在上一首。
     *                直接丢弃会让这首永远没有封面（服务自己的下载路径可能同样失败），
     *                所以这里给它一次按引擎当前曲确认过的延后重试。
     */
    private static boolean applyNativeArtwork(String songKey, String artworkUrl, Bitmap bitmap, int retries) {
        FoliaPlaybackService service = activeService;
        if (service == null || !running || songKey == null || bitmap == null || bitmap.isRecycled()) return false;
        service.mainHandler.post(() -> {
            try {
                if (activeService != service || !running) return;
                boolean engineIsSong = songKey.equals(io.github.huleixin.tingyu.playback.NativeAudioEngine.currentKey());
                if (io.github.huleixin.tingyu.playback.NativeAudioEngine.isActive() && !engineIsSong) return;
                boolean matched = songKey.equals(service.cachedSongKey);
                io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("artwork-apply",
                    new com.getcapacitor.JSObject()
                        .put("song", io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(songKey))
                        .put("matched", matched)
                        .put("retries", retries)
                        .put("w", bitmap.getWidth()).put("h", bitmap.getHeight()));
                if (!matched) {
                    // 服务还没跟上，但引擎已经在放这一首：稍后再认一次，仍然要求服务那时
                    // 的当前曲就是它 —— 不能用「引擎说是」直接把封面写进别人的 metadata。
                    if (retries > 0 && engineIsSong && !bitmap.isRecycled()) {
                        service.mainHandler.postDelayed(
                            () -> applyNativeArtwork(songKey, artworkUrl, bitmap, retries - 1), 700L);
                    }
                    return;
                }
                PlaybackArtworkBinding.Track current = service.artworkBinding.current();
                if (!current.acceptsNativeResult(songKey, artworkUrl)) return;
                if (current.url.isEmpty()) {
                    service.cachedCoverUrl = artworkUrl;
                    service.bindArtwork();
                }
                String url = service.currentArtworkUrl;
                if (bitmap == service.appliedArtworkBitmap && url.equals(service.appliedArtworkUrl)) return;
                Bitmap fitted = fitForNotification(bitmap);
                service.appliedArtworkBitmap = fitted;
                service.appliedArtworkUrl = url;
                if (!url.isEmpty()) service.lastRequestedCoverUrl = url;
                service.publishMetadata(fitted);
                NotificationManager manager = service.getSystemService(NotificationManager.class);
                if (manager != null) {
                    manager.notify(NOTIFICATION_ID,
                        service.buildNotification(service.cachedTitle, service.cachedArtist,
                            service.cachedPlaying, fitted));
                }
            } catch (Throwable error) {
                io.github.huleixin.tingyu.CrashDiagnostics.record(service, "artwork-apply", "main", error);
            }
        });
        return true;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        io.github.huleixin.tingyu.playback.PlaybackDiagnostics.initialize(this);
        if (intent != null && ACTION_START_PLAYBACK.equals(intent.getAction())) {
            Intent latest = playbackStart.take();
            if (latest != null) intent = latest;
        }
        if (ACTION_CLEAR_PLAYBACK.equals(intent == null ? null : intent.getAction())) {
            if (ignoreRendererClearWhilePlaying()) {
                restoreFromEngine();
                applyCachedMetadata();
                return START_STICKY;
            }
            recordServiceLifecycle("service-stop-command", "Stop command received");
            running = false;
            stopSelf();
            return START_NOT_STICKY;
        }
        if (intent == null) {
            // A null intent means the system restarted this START_STICKY service. If the
            // engine in this same process still owns an unpaused source (service-only
            // restart, e.g. after a crash of the service or an LMK trim), tearing the
            // service down would strand a playing engine without its foreground
            // notification and the system would kill playback shortly after. Re-publish
            // the notification from cached metadata and keep living. If nothing is
            // playing, the restart is stale bookkeeping and stopping remains correct.
            boolean keepAlive = io.github.huleixin.tingyu.playback.NativeAudioEngine.isPlaybackActive();
            io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("service-restart",
                new com.getcapacitor.JSObject().put("keepAlive", keepAlive));
            if (keepAlive) {
                try {
                    restoreFromEngine();
                    applyCachedMetadata();
                    promoteForeground(buildNotification(cachedTitle, cachedArtist, cachedPlaying, appliedArtworkBitmap), true);
                    updatePlaybackLocks(cachedPlaying);
                    recordServiceLifecycle("service-restart-keepalive", "Sticky restart with active playback; foreground publication restored");
                    return START_STICKY;
                } catch (Exception error) {
                    // A background-restricted restart may refuse startForeground; without the
                    // notification the system will stop us anyway, so fall through to the
                    // honest stop path instead of half-keeping playback alive.
                    io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("service-restart-denied",
                        new com.getcapacitor.JSObject().put("error", error.getClass().getSimpleName()));
                    recordServiceLifecycle("service-restart-denied", error.getClass().getSimpleName());
                }
            }
            recordServiceLifecycle("service-stop-command", "Restart with no active playback; stop command received");
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_REFRESH_METADATA.equals(intent.getAction())) {
            applyCachedMetadata();
            return START_STICKY;
        }

        applyPlaybackUpdate(intent);
        return START_STICKY;
    }

    private void applyPlaybackUpdate(Intent intent) {
        String title = intent.getStringExtra("title");
        String artist = intent.getStringExtra("artist");
        String album = intent.getStringExtra("album");
        String cover = intent.getStringExtra("coverUrl");
        String songKey = intent.getStringExtra("songKey");
        title = title == null ? "" : title;
        artist = artist == null ? "" : artist;
        album = album == null ? "" : album;
        cover = cover == null ? "" : cover;
        songKey = songKey == null ? "" : songKey;
        // 空封面不能覆盖已经正确的封面：同一个 songKey 上，前台 JS 偶尔会推一条 coverUrl 为空的
        // 更新（预取未完成、封面字段缺失、或渲染进程重挂后状态回退）。那条更新只该改标题/进度，
        // 不该把原生已经拿到的封面擦掉 —— 擦掉之后系统卡片就只剩占位图，且不会再恢复。
        if (cover.isEmpty() && songKey.equals(cachedSongKey)
            && appliedArtworkBitmap != null && !appliedArtworkUrl.isEmpty()) {
            cover = appliedArtworkUrl;
            io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("artwork-kept",
                new com.getcapacitor.JSObject()
                    .put("song", io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(songKey))
                    .put("reason", "empty-push")
                    .put("url", appliedArtworkUrl.isEmpty() ? "none" : "kept"));
        }
        // A sleeping UI can still publish the preceding item after Media3 advanced.
        // Native prepare/transition publishes its own metadata, so stale UI cannot replace it.
        long[] nativeClock = io.github.huleixin.tingyu.playback.NativeAudioEngine.mediaClock(songKey);
        if(io.github.huleixin.tingyu.playback.NativeAudioEngine.isActive() && nativeClock==null){
            ensureForegroundStarted();
            return;
        }
        PlaybackSessionClock state = PlaybackSessionClock.resolve(intent.getBooleanExtra("playing", false),
            intent.getLongExtra("position", 0L), nativeClock);
        boolean playing = state.playing;
        // 时长的权威是 Media3 自己：它已经解析出容器时长时，歌单里的数字只是先验。
        // 换歌那一瞬间 Media3 往往还是 TIME_UNSET（durationMsFor 返回 -1），此时才回退到
        // 歌单给的 durationMs —— 两条来源都记录在 durationSource 里，报告可判。
        long duration = intent.getLongExtra("duration", 0L);
        String durationSource = duration > 0L ? "playlist" : "none";
        long engineDuration = io.github.huleixin.tingyu.playback.NativeAudioEngine.durationMsFor(songKey);
        if (engineDuration > 0L) { duration = engineDuration; durationSource = "media3"; }
        if (duration != cachedDurationMs || !durationSource.equals(cachedDurationSource)) {
            io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("duration-source",
                new com.getcapacitor.JSObject()
                    .put("song", io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(songKey))
                    .put("durationMs", duration).put("source", durationSource)
                    .put("playlistMs", intent.getLongExtra("duration", 0L))
                    .put("media3Ms", engineDuration));
        }
        boolean songChanged = !songKey.equals(cachedSongKey);
        boolean metadataChanged = !title.equals(cachedTitle) || !artist.equals(cachedArtist)
            || !album.equals(cachedAlbum) || !cover.equals(cachedCoverUrl) || !songKey.equals(cachedSongKey)
            || duration != cachedDurationMs;
        boolean progressOnly = publishedPlayback && !metadataChanged && playing == cachedPlaying;
        cachedTitle = title;
        cachedArtist = artist;
        cachedAlbum = album;
        cachedCoverUrl = cover;
        cachedSongKey = songKey;
        if (songChanged) {
            // 换代次：所有按时间排队的歌词补发都属于上一首，必须作废。
            lyricGeneration++;
            lyricGuard.onTrack(songKey, lyricGeneration);
            // 端到端账本：换歌即换代，三端的版本必须重新对齐到这首歌。
            io.github.huleixin.tingyu.playback.LyricSyncLedger.get()
                .track(songKey, io.github.huleixin.tingyu.RearNativeTrack.epoch());
        }
        cachedPlaying = playing;
        // In-flight JS publications sampled before a system seek cannot undo that seek.
        if (nativeClock != null || songChanged || intent.getLongExtra("capturedAtMs", 0L) >= lastSystemSeekAt) {
            cachedPositionMs = state.position;
            cachedPositionUpdatedAt = SystemClock.elapsedRealtime();
        }
        cachedDurationMs = Math.max(0L, duration);
        cachedDurationSource = durationSource;
        if(songChanged)lastSystemSeekAt=0L;
        if (progressOnly) {
            ensureForegroundStarted();
            // Android extrapolates position from PlaybackState's timestamp. A clock refresh must
            // not restart foreground publication or rebuild artwork/queue/notification metadata.
            lastPlaybackStateAtElapsed = SystemClock.elapsedRealtime();
            mediaSession.setPlaybackState(buildPlaybackState(cachedPlaying, cachedPositionMs, cachedSongKey));
            refreshArtwork();
            noteSessionSample("publish");
            return;
        }
        publishedPlayback = true;
        lastPlaying = cachedPlaying;
        recordServiceStartIfNoteworthy();
        bindArtwork();
        Bitmap retainedArtwork = appliedArtworkBitmap;
        if (!currentArtworkUrl.equals(lastRequestedCoverUrl)) {
            lastRequestedCoverUrl = currentArtworkUrl;
            FoliaNativePlugin.notePlaybackArtwork(
                currentArtworkUrl,
                currentArtworkUrl.isEmpty() ? "none" : "queued",
                ""
            );
        }

        // The notification goes on right below via startForeground; building it twice here was
        // one of the two writes per start command (the other is the lifecycle record).
        applyCachedMetadata(false);
        FoliaNativePlugin.notePlaybackArtworkApplied(retainedArtwork != null);

        Notification notification = buildNotification(cachedTitle, cachedArtist, cachedPlaying, retainedArtwork);
        promoteForeground(notification, true);
        updatePlaybackLocks(cachedPlaying);
        RearLyricsCoordinator.get(this).playback(cachedPlaying);
        refreshArtwork();
        noteSessionSample(songChanged ? "transition" : "publish");
        // 换歌时启动一次受控自检：这一首的歌词很可能还在路上（pending），
        // 于是这一次不会消耗任何额度，等 ready 之后由 heartbeat / 原生交付路径继续推进。
        ensureLyricPublished(songChanged ? "transition" : "publish");
        if (songChanged) {
            long generation = lyricGeneration;
            mainHandler.postDelayed(() -> {
                if (generation != lyricGeneration) return;
                ensureLyricPublished("transition-retry");
            }, 1_500L);
        }
    }

    private void bindArtwork() {
        PlaybackArtworkBinding.Track previous = artworkBinding.current();
        PlaybackArtworkBinding.Track next = artworkBinding.bind(cachedSongKey, cachedCoverUrl.trim());
        currentArtworkUrl = next.url;
        if (previous != next || next.url.isEmpty()) {
            appliedArtworkUrl = "";
            appliedArtworkBitmap = null;
            artworkAttempt = null;
        }
    }

    private boolean stillOwnsArtwork(PlaybackArtworkBinding.Track request) {
        return activeService == this && running && artworkBinding.owns(request)
            && (!io.github.huleixin.tingyu.playback.NativeAudioEngine.isActive()
                || request.songKey.equals(io.github.huleixin.tingyu.playback.NativeAudioEngine.currentKey()));
    }

    private void refreshArtwork() {
        refreshArtwork(1);
    }

    /**
     * @param retries 网络失败后的补救次数（一次，4 秒后）。
     *
     *                <p>换歌瞬间的封面请求经常正好撞上切网/弱信号：一次失败之后，30 秒冷却闸门
     *                会把同一张图挡住，而之后只有元数据再变才会重入这个方法 —— 于是一首两分钟
     *                的歌从头到尾都没有封面。补救是有界的：同一首歌最多多试一次，且必须仍然是
     *                这一首、这张地址。
     */
    private void refreshArtwork(int retries) {
        PlaybackArtworkBinding.Track request = artworkBinding.current();
        if (request.url.isEmpty() || request.url.equals(appliedArtworkUrl) || !stillOwnsArtwork(request)) return;
        long now = SystemClock.elapsedRealtime();
        if (request == artworkAttempt && now - artworkAttemptAt < 30_000L) return;
        artworkAttempt = request;
        artworkAttemptAt = now;
        loadArtwork(request, bitmap -> {
            if (!stillOwnsArtwork(request)) return;
            if (bitmap == null && retries > 0) {
                io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("artwork-retry",
                    new com.getcapacitor.JSObject()
                        .put("song", io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(cachedSongKey))
                        .put("remaining", retries - 1));
                // 放开冷却闸门，让下一跳真的会再联网一次。
                mainHandler.postDelayed(() -> {
                    if (!stillOwnsArtwork(request) || artworkAttempt != request) return;
                    artworkAttempt = null;
                    refreshArtwork(retries - 1);
                }, 4_000L);
                return;
            }
            if (bitmap != null) {
                appliedArtworkUrl = request.url;
                appliedArtworkBitmap = bitmap;
            } else if (appliedArtworkBitmap != null) {
                return; // SongInfoLoader resolved the same item while this attempt was pending.
            }
            publishMetadata(bitmap);
            FoliaNativePlugin.notePlaybackArtworkApplied(bitmap != null);
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.notify(NOTIFICATION_ID, buildNotification(cachedTitle, cachedArtist, cachedPlaying, bitmap));
            }
        });
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // 从最近任务划掉：属于用户主动退出，不能让下一次启动被误判成「连续启动失败」。
        io.github.huleixin.tingyu.diagnostics.StartupGuard.noteUserExit();
        CrashDiagnostics.recordText(
            getApplicationContext(),
            "activity-lifecycle",
            "service",
            "task-removed",
            "Task removed from recents",
            "FoliaPlaybackService.onTaskRemoved"
        );
        super.onTaskRemoved(rootIntent);
    }

    private MediaMetadata buildMetadata(
        String title,
        String artist,
        String album,
        long duration,
        Bitmap artwork,
        String coverUrl,
        String songKey
    ) {
        MediaMetadata.Builder metadata = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_MEDIA_ID, songKey)
            .putString(MediaMetadata.METADATA_KEY_DISPLAY_TITLE, title == null ? "听屿" : title)
            .putString(MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE, artist == null ? "" : artist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST, artist == null ? "" : artist)
            .putString(MediaMetadata.METADATA_KEY_TITLE, title == null ? "听屿" : title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, artist == null ? "" : artist)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, album == null ? "" : album)
            .putLong(MediaMetadata.METADATA_KEY_DURATION, duration);
        // 只有系统进程真的能解析的 URI 才值得写进 ART_URI：`folia-cover:` / `blob:` /
        // 相对路径写给 SystemUI 只会得到「解码失败」的占位图。http(s) 之外一律不写，
        // 交由原生位图路径（或无封面）兜底，而不是给系统一个必然打不开的地址。
        if (artwork == null && isPublishableArtworkUri(coverUrl)) {
            metadata.putString(MediaMetadata.METADATA_KEY_ART_URI, coverUrl);
            metadata.putString(MediaMetadata.METADATA_KEY_ALBUM_ART_URI, coverUrl);
        }
        if (artwork != null) {
            metadata.putBitmap(MediaMetadata.METADATA_KEY_ART, artwork);
            metadata.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART, artwork);
        }
        // The track being published is the one the player is on: priming the next window must
        // not be able to evict its timeline, or the boundary publishes an empty lyric field.
        ColorOsLyricBridge.pin(songKey);
        boolean colorOsEnabled = io.github.huleixin.tingyu.lyrics.LyricsPreferences.get(this)
                .getState().getValue().getColorOsLyrics();
        ColorOsLyricBridge.attach(metadata, songKey, colorOsEnabled);
        MediaMetadata built = metadata.build();
        // Read the payload back out of the object that is about to reach the session, instead of
        // trusting that "we asked for lyrics for this songKey". songKey equality says nothing
        // about whether a payload exists: pending writes no key at all, and a confirmed-no-lyric
        // track writes a stub that looks identical to a blank island from the outside.
        noteLyricPublication(songKey, built);
        return built;
    }

    /**
     * The lyric side of the session, recorded only when the (track, state) pair changes.
     *
     * "pending" is the state that used to be invisible: the system panel had already moved to
     * the next track while the WebView had not yet produced its timeline, so the bridge published
     * an explicit no-lyric payload and the island stayed empty even after lyrics arrived. Keeping
     * the transition in the trail is what makes the difference provable from a device report.
     */
    private void noteLyricPublication(String songKey) {
        noteLyricPublication(songKey, null);
    }

    /**
     * @param published the metadata just built, when the caller has it; its `lyricInfo` is read
     *                  back so the trail says what the session actually received.
     */
    private void noteLyricPublication(String songKey, MediaMetadata published) {
        String state = ColorOsLyricBridge.stateOf(songKey);
        String written = published == null ? null : published.getString(ColorOsLyricBridge.METADATA_KEY_LYRIC_INFO);
        // Independent of songKey: absent / empty stub / a real timeline are three different
        // answers to "does the island have something to show for this track".
        String kind = written == null ? "absent"
            : written.isEmpty() ? "empty"
            : written.contains("\"noLyric\":true") ? "stub" : "timeline";
        String identity = state + "|" + kind + "|"
            + io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(songKey);
        // 会话侧真的带上时间轴 = 灵动岛这一段链路走通；写进账本，「有词但没发布」可被自动归因。
        if ("timeline".equals(kind)) {
            io.github.huleixin.tingyu.playback.SongInfoLoader.ledger()
                .sessionPublished(songKey, written == null ? 0 : written.length());
            // 端到端账本：这一版真的进了 MediaSession。只记哈希与长度，不记正文。
            // 哈希取桥里的**原始**时间轴（仓库/背屏/舞台比的是同一个值）；metadata 里
            // 是交付点烘焙后的内容，直接对它算哈希会和权威哈希永远差一个偏移。
            String rawForLedger = ColorOsLyricBridge.lyricInfoFor(songKey);
            io.github.huleixin.tingyu.playback.LyricSyncLedger.get()
                .islandPublished(songKey,
                    io.github.huleixin.tingyu.playback.LyricTimelineAuthority.hashOf(
                        rawForLedger == null || rawForLedger.isEmpty() ? written : rawForLedger),
                    android.os.SystemClock.elapsedRealtime());
        }
        if (identity.equals(lastLyricState)) return;
        lastLyricState = identity;
        io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lyric-metadata", new com.getcapacitor.JSObject()
            .put("state", state)
            .put("written", kind)
            .put("len", written == null ? -1 : written.length())
            .put("song", io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(songKey))
            .put("playing", cachedPlaying));
    }

    private void applyCachedMetadata() {
        applyCachedMetadata(true);
    }

    /** `notify=false`：紧接着就要 `startForeground` 的路径，不再重复构建一次通知。 */
    private void applyCachedMetadata(boolean notify) {
        if (mediaSession == null) return;
        Bitmap retained = appliedArtworkBitmap;
        publishMetadata(retained);
        lastPlaybackStateAtElapsed = SystemClock.elapsedRealtime();
        mediaSession.setPlaybackState(buildPlaybackState(cachedPlaying, cachedPositionMs, cachedSongKey));
        if (notify) {
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null && running) {
                manager.notify(NOTIFICATION_ID, buildNotification(cachedTitle, cachedArtist, cachedPlaying, retained));
            }
        }
    }

    /** Keep AVRCP's current item, media ID and active queue item coherent; this is only the real current track. */
    private void publishMetadata(Bitmap artwork) {
        MediaMetadata metadata = buildMetadata(cachedTitle, cachedArtist, cachedAlbum, cachedDurationMs,
            artwork, cachedCoverUrl, cachedSongKey);
        if (lyricsFeatures == null) {
            mediaSession.setMetadata(metadata);
            mediaSession.setQueue(Collections.singletonList(new MediaSession.QueueItem(metadata.getDescription(), queueId(cachedSongKey))));
        } else {
            // The host owns metadata + queue publication: a projected lyric title and its queue
            // current item must be written together, never as two independent calls.
            lyricsFeatures.canonical(metadata);
        }
        // 记账：会话里现在装的是哪个歌曲版本。applyNativeLyric / requestRefresh /
        // ensureLyricPublished 三条路径都经过这里，因此它们互相之间天然去重，
        // 不会各自再刷新一次（重复重建 metadata 会拖慢播放、闪烁卡片）。
        lyricGuard.onPublished(cachedSongKey, ColorOsLyricBridge.revisionOf(cachedSongKey), lyricGeneration);
        noteLyricSessionState(cachedSongKey);
    }

    /**
     * Layer 2 of the lyric evidence: read {@code lyricInfo} back out of the MediaSession itself.
     *
     * Layer 1 ({@code lyric-metadata}) only proves what we built. This proves what the session
     * actually exposes to whoever reads it; the two can disagree when metadata is replaced,
     * dropped or shadowed between construction and publication. Layer 3 - whether the system UI
     * then renders it - is outside this process and cannot be observed without hooking the
     * consumer, so the report states the boundary instead of guessing.
     */
    private void noteLyricSessionState(String songKey) {
        if (mediaSession == null || songKey == null || songKey.isEmpty()) return;
        MediaMetadata published;
        try {
            published = readSessionMetadata();
        } catch (Throwable error) {
            published = null;
        }
        String written = published == null ? null : published.getString(ColorOsLyricBridge.METADATA_KEY_LYRIC_INFO);
        String sessionSong = published == null ? null : published.getString(MediaMetadata.METADATA_KEY_MEDIA_ID);
        String kind = written == null ? "absent"
            : written.isEmpty() ? "empty"
            : written.contains("\"noLyric\":true") ? "stub" : "timeline";
        String identity = kind
            + "|" + io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(songKey)
            + "|" + (sessionSong == null ? "none"
                : io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(sessionSong));
        if (identity.equals(lastLyricSessionState)) return;
        lastLyricSessionState = identity;
        io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lyric-session", new com.getcapacitor.JSObject()
            .put("written", kind)
            .put("len", written == null ? -1 : written.length())
            .put("song", io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(songKey))
            .put("sessionSong", sessionSong == null ? "none"
                : io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(sessionSong))
            .put("songMatches", sessionSong != null && sessionSong.equals(songKey))
            .put("sessionActive", mediaSession.isActive())
            .put("playing", cachedPlaying));
    }

    /** Reads the session through a plain controller: the same path any consumer would use. */
    private MediaMetadata readSessionMetadata() {
        try {
            if (selfController == null) {
                MediaSession.Token token = mediaSession.getSessionToken();
                if (token == null) return null;
                selfController = new MediaController(this, token);
            }
            return selfController.getMetadata();
        } catch (Throwable error) {
            selfController = null;
            return null;
        }
    }

    private static long queueId(String songKey) {
        return Integer.toUnsignedLong(songKey.hashCode());
    }

    private PlaybackState buildPlaybackState(boolean playing, long position, String songKey) {
        position = PlaybackPositionClock.at(playing, position, cachedPositionUpdatedAt,
            SystemClock.elapsedRealtime(), cachedDurationMs);
        long[] nativeClock = io.github.huleixin.tingyu.playback.NativeAudioEngine.mediaClock(songKey);
        if (nativeClock != null) { position = nativeClock[0]; playing = nativeClock[1] == 1; }
        // A drained native window with playlist left is a gap being bridged, not a finished
        // session: report buffering so the system panel does not tear the session down while
        // the next resolved items are on their way.
        boolean bridging = !playing && (io.github.huleixin.tingyu.playback.NativeAudioEngine.isWaitingForNext()
            || io.github.huleixin.tingyu.playback.NativeAudioEngine.isWaitingForPlaybackRecovery(songKey));
        boolean continuationUnavailable = io.github.huleixin.tingyu.playback.NativeAudioEngine.isContinuationUnavailable();
        boolean playbackFailure = io.github.huleixin.tingyu.playback.NativeAudioEngine.hasPlaybackFailure(songKey);
        int state = playing ? PlaybackState.STATE_PLAYING
            : continuationUnavailable || playbackFailure ? PlaybackState.STATE_ERROR
            : bridging ? PlaybackState.STATE_BUFFERING : PlaybackState.STATE_PAUSED;
        PlaybackState.Builder builder = new PlaybackState.Builder()
            .setActiveQueueItemId(queueId(songKey))
            .setActions(
                PlaybackState.ACTION_PLAY
                    | PlaybackState.ACTION_PAUSE
                    | PlaybackState.ACTION_PLAY_PAUSE
                    | PlaybackState.ACTION_SKIP_TO_NEXT
                    | PlaybackState.ACTION_SKIP_TO_PREVIOUS
                    | PlaybackState.ACTION_SEEK_TO
            )
            .setState(state, position, playing ? io.github.huleixin.tingyu.playback.NativeAudioEngine.mediaSpeed(songKey) : 0f);
        if (continuationUnavailable) builder.setErrorMessage("暂时无法加载下一首，可重试播放");
        else if (playbackFailure) builder.setErrorMessage("播放中断，可重试播放");
        boolean colorOsEnabled = io.github.huleixin.tingyu.lyrics.LyricsPreferences.get(this)
                .getState().getValue().getColorOsLyrics();
        if (ColorOsLyricBridge.isSupported() && colorOsEnabled && ColorOsLyricBridge.hasTranslationFor(songKey)) {
            builder.addCustomAction(new PlaybackState.CustomAction.Builder(
                ColorOsLyricBridge.ACTION_TOGGLE_TRANSLATION,
                "翻译",
                translationActionIcon()
            ).build());
        }
        return builder.build();
    }

    private int translationActionIcon() {
        int icon = getApplicationInfo().icon;
        return icon != 0 ? icon : android.R.drawable.ic_menu_info_details;
    }

    private Notification buildNotification(
        String title,
        String artist,
        boolean playing,
        Bitmap artwork
    ) {
        Intent activityIntent = new Intent(this, MainActivity.class);
        PendingIntent contentIntent = PendingIntent.getActivity(
            this,
            0,
            activityIntent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        int playPauseIcon = playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play;
        PendingIntent playPauseIntent = PendingIntent.getBroadcast(
            this,
            1,
            new Intent(this, PlaybackActionReceiver.class).setAction("toggle"),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        PendingIntent previousIntent = PendingIntent.getBroadcast(
            this,
            2,
            new Intent(this, PlaybackActionReceiver.class).setAction("previous"),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        PendingIntent nextIntent = PendingIntent.getBroadcast(
            this,
            3,
            new Intent(this, PlaybackActionReceiver.class).setAction("next"),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        Notification.Builder builder = new Notification.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setCategory(Notification.CATEGORY_TRANSPORT)
            .setContentTitle(title == null ? "听屿" : title)
            .setContentText(artist == null ? "" : artist)
            .setContentIntent(contentIntent)
            .setOnlyAlertOnce(true)
            .setOngoing(playing)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(android.R.drawable.ic_media_previous, "Previous", previousIntent)
            .addAction(playPauseIcon, playing ? "Pause" : "Play", playPauseIntent)
            .addAction(android.R.drawable.ic_media_next, "Next", nextIntent);
        if (mediaSession != null) builder.setStyle(new Notification.MediaStyle()
            .setMediaSession(mediaSession.getSessionToken()).setShowActionsInCompactView(0, 1, 2));
        if (artwork != null) builder.setLargeIcon(artwork);
        return builder.build();
    }

    private void loadArtwork(PlaybackArtworkBinding.Track request, ArtworkCallback callback) {
        String value = request.url;
        // 本地曲库的封面（content URI / ID3 APIC / FLAC 内嵌图）由 WebView 侧统一转成
        // data:image/jpeg;base64 过桥。它没有可下载的 URL，但 NativeArtworkRepository 已经
        // 内置 Base64 解码：放行即可走同一个位图通道，写进 MediaSession 的 METADATA_KEY_ART
        // 和通知的 largeIcon。SystemUI 打不开 data: URI，所以 buildMetadata 仍只把 http(s)
        // 写成 ART_URI（见 isPublishableArtworkUri），本地封面必须走这里的位图路径。
        // blob: / folia-cover:// 这类 WebView 内部地址原生依旧读不到，保持拒绝。
        boolean inlineArtwork = value.startsWith("data:image/") && value.contains(";base64,");
        String ownOriginal = "content://" + BuildConfig.APPLICATION_ID + ".artwork/local/";
        boolean localOriginal = value.startsWith(ownOriginal)
            && value.length() == ownOriginal.length() + 64
            && value.substring(ownOriginal.length()).matches("[0-9a-f]{64}");
        if (!inlineArtwork && !localOriginal && !(value.startsWith("http://") || value.startsWith("https://"))) {
            FoliaNativePlugin.notePlaybackArtwork(value, "error", "unsupported-cover-url");
            return;
        }
        if (!pendingArtwork.add(request)) return;
        artworkExecutor.execute(() -> {
            try {
                if (!artworkBinding.owns(request)) return;
                // Freeze both identity and URL before dispatch; never cache under a newer song key.
                io.github.huleixin.tingyu.playback.NativeArtworkRepository.Result result =
                    io.github.huleixin.tingyu.playback.NativeArtworkRepository.get(getApplicationContext())
                        .loadNotificationPixels(request.cacheKey(), value);
                Bitmap resolved = result.bitmap == null ? null : fitForNotification(result.bitmap);
                mainHandler.post(() -> {
                    if (!stillOwnsArtwork(request)) return;
                    if (resolved != null) {
                        FoliaNativePlugin.notePlaybackArtwork(
                            value, "loaded", resolved.getWidth() + "x" + resolved.getHeight());
                    } else {
                        String failure = result.status.name().toLowerCase(java.util.Locale.US)
                            + (result.httpStatus > 0 ? "-" + result.httpStatus : "");
                        FoliaNativePlugin.notePlaybackArtwork(value, "error", failure);
                    }
                    callback.onLoaded(resolved);
                });
            } catch (RuntimeException error) {
                mainHandler.post(() -> {
                    if (stillOwnsArtwork(request)) callback.onLoaded(null);
                });
            } finally {
                pendingArtwork.remove(request);
            }
        });
    }

    private interface ArtworkCallback {
        void onLoaded(Bitmap bitmap);
    }

    /**
     * 通知/锁屏缩略图统一 512px 口径：仓库层落盘的是 768px，直接塞进
     * {@code METADATA_KEY_ART} 与 {@code setLargeIcon} 会多占约 1.6MB 常驻内存。
     */
    private static Bitmap fitForNotification(Bitmap source) {
        if (source == null || source.isRecycled()) return source;
        int[] size = PlaybackArtworkSizing.fit(source.getWidth(), source.getHeight());
        if (size[0] == source.getWidth() && size[1] == source.getHeight()) return source;
        try {
            return Bitmap.createScaledBitmap(source, size[0], size[1], true);
        } catch (Throwable error) {
            return source;
        }
    }

    /** 只有 http(s) 地址系统进程才解析得动；本地歌曲的封面必须走原生位图路径。 */
    private static boolean isPublishableArtworkUri(String url) {
        if (url == null) return false;
        String value = url.trim();
        return value.startsWith("http://") || value.startsWith("https://");
    }

    /**
     * Keeps the remote-audio proxy alive in the background.
     *
     * Playback pulls the stream through LocalAudioServer, so CPU protection remains while
     * playing to avoid interruptions when the screen is off. Only pre-Android-10 devices need the legacy
     * normal Wi-Fi lock; modern Android manages buffered network audio without a low-latency lock.
     */
    private void updatePlaybackLocks(boolean playing) {
        io.github.huleixin.tingyu.telemetry.TelemetryManager.getInstance(getApplicationContext()).onPlaybackChanged(playing);
        boolean holdWake = playing || io.github.huleixin.tingyu.playback.NativeAudioEngine.isPlaybackActive();
        try {
            if (holdWake) {
                if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire();
                if (wifiLock != null && !wifiLock.isHeld()) wifiLock.acquire();
            } else {
                if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
                if (wifiLock != null && wifiLock.isHeld()) wifiLock.release();
            }
            powerDiagnostic = "wake=" + (wakeLock != null && wakeLock.isHeld() ? "held" : "released")
                + " wifi=" + (wifiLock != null && wifiLock.isHeld() ? "held" : "released")
                + " error=none";
        } catch (Exception error) {
            powerDiagnostic = "wake=" + (wakeLock != null && wakeLock.isHeld() ? "held" : "released")
                + " wifi=" + (wifiLock != null && wifiLock.isHeld() ? "held" : "released")
                + " error=" + error.getClass().getSimpleName();
        }
    }

    static String getPowerDiagnostic() {
        return powerDiagnostic;
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "听屿播放",
                NotificationManager.IMPORTANCE_LOW
            );
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) manager.createNotificationChannel(channel);
        }
    }

    private void emit(String action) {
        io.github.huleixin.tingyu.playback.BackgroundPlaybackDiagnostics.noteTransport("media-session", action);
        FoliaNativePlugin.emitMediaAction(action, "media-session");
    }

    private void recordServiceLifecycle(String type, String message) {
        CrashDiagnostics.recordText(
            getApplicationContext(),
            "service-lifecycle",
            "service",
            type,
            message,
            "FoliaPlaybackService"
        );
    }

    /**
     * C1/C2 的统一采样点：一个时点的「会话到底在发布什么」。
     *
     * 三个调用时机对应三种提问：
     * <ul>
     *   <li>{@code transition} / {@code publish}：原生自动切歌、或 JS 推来一次新元数据；</li>
     *   <li>{@code tick}：锁屏持续播放期间（10s 一次，走 routine 泳道，只留最近 40 条）；</li>
     *   <li>返回前台后 JS 会强制推一次，于是又落一条 {@code publish}，与 tick 直接可比。</li>
     * </ul>
     *
     * 一行里同时有 position/duration/durationSource/state/speed 和歌词四层的前三层
     * （取到没有 = lyricState、缓存里几条 = lyricCached、多久之前写的 = lyricPublishAgeMs）。
     * 第四层「系统端真的显示了吗」在进程外，无法在这里观测，报告里只能写边界。
     */
    private void noteSessionSample(String trigger) {
        try {
            com.getcapacitor.JSObject tag = io.github.huleixin.tingyu.playback.NativeAudioEngine.currentTrackTag();
            boolean takeover = tag != null && tag.optBoolean("nativeContinuation", false);
            MediaController controller = mediaSession == null ? null : mediaSession.getController();
            PlaybackState published = controller == null ? null : controller.getPlaybackState();
            io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("session-sample",
                new com.getcapacitor.JSObject()
                    .put("trigger", trigger)
                    .put("song", io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(cachedSongKey))
                    .put("positionMs", cachedPositionMs)
                    .put("durationMs", cachedDurationMs)
                    .put("durationSource", cachedDurationSource)
                    .put("playing", cachedPlaying)
                    .put("state", published == null ? -1 : published.getState())
                    .put("speed", published == null ? 0f : published.getPlaybackSpeed())
                    .put("lyricState", ColorOsLyricBridge.stateOf(cachedSongKey))
                    .put("lyricCached", ColorOsLyricBridge.cachedCount())
                    .put("lyricPublishAgeMs", ColorOsLyricBridge.lastPublishAgeMs())
                    // 三端版本一致性证据：当前曲在统一仓库里的来源/哈希/版本号。
                    // 「舞台版与灵动岛版是否同源」直接对比这三项即可，不含歌词正文。
                    .put("unifiedSource", unifiedSourceOf(cachedSongKey))
                    .put("unifiedHash", unifiedHashOf(cachedSongKey))
                    .put("unifiedRevision", unifiedRevisionOf(cachedSongKey))
                    // 第四层证据之外的会话侧读数：直接从已发布的 MediaMetadata 读回 lyricInfo。
                    // 「Bridge ready 但灵动岛不显示」时，这一位区分是会话侧丢了（len=-1）
                    // 还是会话侧完好、问题在系统消费端。
                    .put("sessionLyricLen", readSessionLyricLen())
                    .put("publishGuard", lyricGuard.describe())
                    // 最近 50 首的链路账本摘要 + 自动归因码：一次采样就能看出是「这首真没词」
                    // （song-missing）、「取词失败」（fetch-failed）、「调度停了」（chain-broken /
                    // prefetch-stalled），还是「有词没交付」（ready-not-delivered / -published）。
                    .put("lyricLedger", io.github.huleixin.tingyu.playback.SongInfoLoader.ledger().describe())
                    // 端到端同步账本：三端各拿着哪一版 + 唯一归因（没取到 / 没发布 / 没交付 /
                    // 时钟不对 / 渲染停了 / 系统未消费）。一次采样就能定位，不必翻几十条日志。
                    .put("lyricSync", io.github.huleixin.tingyu.playback.LyricSyncLedger.get()
                        .describe(android.os.SystemClock.elapsedRealtime()))
                    // 灵动岛歌词「亮屏有、锁屏无」类问题需要这一位来分组归因。
                    .put("locked", ((android.app.KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE))
                        .isKeyguardLocked())
                    .put("takeover", takeover));
        } catch (Throwable ignored) {
            // 诊断永远不能影响播放。
        }
    }

    private String unifiedSourceOf(String songKey) {
        try {
            io.github.huleixin.tingyu.playback.UnifiedLyricsStore.Record record = io.github.huleixin.tingyu.playback.UnifiedLyricsStore.get(this).get(songKey);
            return record == null ? "" : record.sourceId;
        } catch (Throwable error) {
            return "";
        }
    }

    private String unifiedHashOf(String songKey) {
        try {
            io.github.huleixin.tingyu.playback.UnifiedLyricsStore.Record record = io.github.huleixin.tingyu.playback.UnifiedLyricsStore.get(this).get(songKey);
            return record == null ? "" : record.lyricsHash;
        } catch (Throwable error) {
            return "";
        }
    }

    private int unifiedRevisionOf(String songKey) {
        try {
            io.github.huleixin.tingyu.playback.UnifiedLyricsStore.Record record = io.github.huleixin.tingyu.playback.UnifiedLyricsStore.get(this).get(songKey);
            return record == null ? -1 : record.revision;
        } catch (Throwable error) {
            return -1;
        }
    }

    /** 会话侧 lyricInfo 读数：-2 = 读不到会话，-1 = metadata 里没有该字段，≥0 = 内容长度。 */
    private int readSessionLyricLen() {
        try {
            MediaController controller = mediaSession == null ? null : mediaSession.getController();
            MediaMetadata published = controller == null ? null : controller.getMetadata();
            if (published == null) return -2;
            String info = published.getString(ColorOsLyricBridge.METADATA_KEY_LYRIC_INFO);
            return info == null ? -1 : info.length();
        } catch (Throwable error) {
            return -2;
        }
    }

    /**
     * 会话侧歌词自检入口。
     *
     * <p>取代 v1.3.59 那个「每首歌只跑一次」的实现，规则全部在
     * {@link io.github.huleixin.tingyu.playback.LyricPublishGuard} 里：
     * <ul>
     *   <li>歌词 pending：什么都不做，也<b>不</b>标记完成 —— 这正是连播后歌词消失的根因；</li>
     *   <li>歌词 ready：验证会话 MEDIA_ID 是不是本首、payload 是不是占位桩、版本对不对；</li>
     *   <li>不满足才受控重发，每个 (songKey, 版本) 最多 3 次，发完回读一次再判；</li>
     *   <li>换代次即作废，旧歌的迟到任务不能污染新歌。</li>
     * </ul>
     *
     * <p>与 {@link #applyNativeLyric(String, String)}、{@link ColorOsLyricBridge#requestRefresh}
     * 两条既有路径共用同一个 {@code publishedRevision} 记账：任何一条路径重建过 metadata，
     * 这里就会看到「版本已一致」而不再重发，因此不会互相叠加刷新、拖慢播放。
     */
    private void ensureLyricPublished(String trigger) {
        ensureLyricPublished(trigger, 0);
    }

    private void ensureLyricPublished(String trigger, int round) {
        if (mediaSession == null) return;
        if (!io.github.huleixin.tingyu.lyrics.LyricsPreferences.get(this).getState().getValue().getColorOsLyrics()) return;
        String songKey = cachedSongKey;
        if (songKey == null || songKey.isEmpty()) return;
        long generation = lyricGeneration;
        try {
            lyricGuard.onTrack(songKey, generation);
            io.github.huleixin.tingyu.playback.LyricPublishGuard.Observation observation =
                io.github.huleixin.tingyu.playback.LyricPublishGuard.Observation.of(songKey, generation);
            observation.bridgeState = ColorOsLyricBridge.stateOf(songKey);
            observation.bridgeRevision = ColorOsLyricBridge.revisionOf(songKey);
            SessionLyric session = readSessionLyric();
            observation.sessionSongKey = session.songKey;
            observation.sessionPayloadLen = session.length;
            observation.sessionPayloadIsStub = session.stub;
            io.github.huleixin.tingyu.playback.LyricPublishGuard.Verdict verdict =
                lyricGuard.evaluate(observation);
            if (verdict.publish()) {
                noteLyricSelfHeal(trigger, round, verdict, observation);
                publishMetadata(appliedArtworkBitmap);
                NotificationManager manager = getSystemService(NotificationManager.class);
                if (manager != null) {
                    manager.notify(NOTIFICATION_ID,
                        buildNotification(cachedTitle, cachedArtist, cachedPlaying, appliedArtworkBitmap));
                }
                // 受控回读：一次 IPC + 回调之后再看一眼。仍然是同一代次才继续。
                if (round + 1 < io.github.huleixin.tingyu.playback.LyricPublishGuard.MAX_ATTEMPTS_PER_KEY) {
                    mainHandler.postDelayed(() -> {
                        if (generation != lyricGeneration) return; // 已经换歌：旧任务作废
                        ensureLyricPublished(trigger, round + 1);
                    }, LYRIC_RECHECK_MS);
                }
                return;
            }
            if (round == 0) noteLyricSelfHeal(trigger, round, verdict, observation);
        } catch (Throwable error) {
            // 自愈失败不能影响播放状态发布。
            io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lyric-self-heal-error",
                new com.getcapacitor.JSObject()
                    .put("trigger", trigger)
                    .put("error", error.getClass().getSimpleName())
                    .put("song", io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(songKey)));
        }
    }

    /**
     * 让诊断能区分四层失败：取词（pending）、交付（桥上没内容）、会话发布（metadata 里没有/
     * 错曲/占位桩）、系统消费端（会话内容正确但仍不显示 —— 那一层在进程外，只能写明边界）。
     */
    private void noteLyricSelfHeal(String trigger, int round,
                                   io.github.huleixin.tingyu.playback.LyricPublishGuard.Verdict verdict,
                                   io.github.huleixin.tingyu.playback.LyricPublishGuard.Observation observation) {
        io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lyric-self-heal",
            new com.getcapacitor.JSObject()
                .put("trigger", trigger)
                .put("round", round)
                .put("action", verdict.action.name().toLowerCase(java.util.Locale.US))
                .put("reason", verdict.reason)
                .put("layer", verdict.layer.name().toLowerCase(java.util.Locale.US))
                .put("song", io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(observation.songKey))
                .put("bridgeState", observation.bridgeState)
                .put("bridgeRevision", observation.bridgeRevision)
                .put("publishedRevision", lyricGuard.publishedRevision())
                .put("sessionSong", observation.sessionSongKey == null
                    ? "unreadable" : io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(observation.sessionSongKey))
                .put("sessionLen", observation.sessionPayloadLen)
                .put("sessionStub", observation.sessionPayloadIsStub)
                .put("generation", observation.generation)
                .put("attempts", lyricGuard.attempts()));
    }

    /** 一次读回：会话 MEDIA_ID + lyricInfo 长度 + 是否占位桩。三个答案必须一起取。 */
    private static final class SessionLyric {
        String songKey;
        int length = -1;
        boolean stub;
    }

    private SessionLyric readSessionLyric() {
        SessionLyric result = new SessionLyric();
        MediaMetadata published;
        try {
            published = readSessionMetadata();
        } catch (Throwable error) {
            published = null;
        }
        if (published == null) {
            result.songKey = null;
            result.length = io.github.huleixin.tingyu.playback.LyricPublishGuard.SESSION_UNREADABLE;
            return result;
        }
        result.songKey = published.getString(MediaMetadata.METADATA_KEY_MEDIA_ID);
        String info = published.getString(ColorOsLyricBridge.METADATA_KEY_LYRIC_INFO);
        result.length = info == null ? io.github.huleixin.tingyu.playback.LyricPublishGuard.SESSION_ABSENT : info.length();
        result.stub = info != null && info.contains("\"noLyric\":true");
        return result;
    }

    /**
     * 只在播放状态或曲目真的变了、或距上次记录已满 {@link #SERVICE_START_RECORD_INTERVAL_MS}
     * 时记一条 `service-start`。推送本身仍然每次都处理，只是不再每次都写诊断。
     */
    private void recordServiceStartIfNoteworthy() {
        long now = SystemClock.elapsedRealtime();
        boolean stateChanged = cachedPlaying != lastServiceStartPlaying
            || !cachedSongKey.equals(lastServiceStartSongKey);
        if (!stateChanged && now - lastServiceStartRecordAt < SERVICE_START_RECORD_INTERVAL_MS) {
            return;
        }
        lastServiceStartRecordAt = now;
        lastServiceStartPlaying = cachedPlaying;
        lastServiceStartSongKey = cachedSongKey;
        recordServiceLifecycle("service-start", "playing=" + cachedPlaying);
    }

    private void recordServiceHeartbeat() {
        try {
            JSONObject payload = new JSONObject();
            payload.put("at", System.currentTimeMillis());
            payload.put("playing", lastPlaying);
            payload.put("wakeLock", wakeLock != null && wakeLock.isHeld() ? "held" : "released");
            payload.put("wifiLock", wifiLock != null && wifiLock.isHeld() ? "held" : "released");
            payload.put("foreground", true);
            CrashDiagnostics.recordServiceHeartbeat(getApplicationContext(), payload.toString());
        } catch (Exception ignored) {
            // A missed heartbeat is harmless; the next one is 10 seconds away.
        }
    }

    public static void notifyEngineReleased() {
        FoliaPlaybackService service = activeService;
        if (service == null) return;
        Runnable clear = () -> {
            service.cachedPlaying = false;
            service.lastPlaying = false;
            service.updatePlaybackLocks(false);
            if (service.mediaSession != null) {
                service.lastPlaybackStateAtElapsed = SystemClock.elapsedRealtime();
                service.mediaSession.setPlaybackState(
                    service.buildPlaybackState(false, service.cachedPositionMs, service.cachedSongKey));
            }
            if (service.foregroundStarted) {
                NotificationManager manager = service.getSystemService(NotificationManager.class);
                if (manager != null) {
                    manager.notify(NOTIFICATION_ID,
                        service.buildNotification(service.cachedTitle, service.cachedArtist, false, service.appliedArtworkBitmap));
                }
            }
        };
        if (android.os.Looper.myLooper() == android.os.Looper.getMainLooper()) clear.run();
        else service.mainHandler.post(clear);
    }

    @Override
    public void onDestroy() {
        io.github.huleixin.tingyu.cast.TvCastController.onPlaybackServiceDestroyed();
        if (lyricsFeatures != null) { lyricsFeatures.close(); lyricsFeatures = null; }
        // Recorded before the engine is released so the trail keeps the last song and
        // position; releaseIfPresent then writes its own engine-release entry.
        io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("service-destroy",
            new com.getcapacitor.JSObject()
                .put("lastSong", io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(cachedSongKey))
                .put("positionMs", cachedPositionMs).put("playing", cachedPlaying));
        cachedPlaying = false;
        lastPlaying = false;
        if (activeService == this) activeService = null;
        running = false;
        io.github.huleixin.tingyu.playback.NativeAudioEngine.releaseIfPresent();
        recordServiceLifecycle("service-destroy", "Foreground playback service destroyed");
        mainHandler.removeCallbacks(serviceHeartbeatRunnable);
        mainHandler.removeCallbacks(sessionClockRunnable);
        updatePlaybackLocks(false);
        RearLyricsCoordinator.get(this).stopped();
        artworkBinding.bind("", "");
        currentArtworkUrl = "";
        artworkExecutor.shutdownNow();
        // No callback was ever registered; the controller was only a read-back handle.
        selfController = null;
        if (usbSessionVolume != null) usbSessionVolume.close();
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
        }
        super.onDestroy();
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
