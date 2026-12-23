package io.github.huleixin.tingyu.cast;

import android.app.Presentation;
import android.content.Context;
import android.graphics.Color;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.view.Surface;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;
import io.github.huleixin.tingyu.RearNativeTrack;
import io.github.huleixin.tingyu.RearNativeLyricLines;
import io.github.huleixin.tingyu.playback.UnifiedLyricsStore;
import io.github.huleixin.tingyu.playback.LyricTimelineOffset;
import io.github.huleixin.tingyu.stagepro.StageProRuntime;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.concurrent.FutureTask;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Private, own-content virtual display for casting app-owned visualizer pixels.
 * Never captures the handset display; the supplied Surface is the AVC encoder's input.
 * The only WebView network origin is a synthetic HTTPS origin backed by immutable APK assets.
 */
public final class TvStageRenderer implements AutoCloseable {
    private static final String HOST = "tv-stage.invalid";
    private static final AtomicReference<TvStageRenderer> ACTIVE = new AtomicReference<>();
    private static final int MAX_CONFIG = 12 * 1024 * 1024;
    /** Only retained during an active user-initiated cast session, not persisted. */
    private static final class PhoneSnapshot {
        final String config;
        final double duration, offset;
        PhoneSnapshot(String config, double duration, double offset) {
            this.config = config; this.duration = duration; this.offset = offset;
        }
    }
    private static final AtomicReference<PhoneSnapshot> SESSION_CONFIG = new AtomicReference<>();
    public static void clearSessionConfig() { SESSION_CONFIG.set(null); }
    private final Context context;
    private final Surface encoderSurface;
    private final int width, height;
    private final Handler main = new Handler(Looper.getMainLooper());
    private VirtualDisplay display;
    private TvFrameBridge frameBridge;
    private Presentation presentation;
    private WebView web;
    private volatile boolean closed, ready;
    private volatile int renderTicks, renderWindowMs, renderMaxGapMs;
    private volatile long renderStatsAtMs;
    private final java.util.concurrent.atomic.AtomicLong totalRenderTicks = new java.util.concurrent.atomic.AtomicLong();
    private volatile String error = "";
    private final Object stateLock = new Object();
    private String config = "{}";
    private JSONObject sourceConfig = new JSONObject();
    private long revision = 0;
    private long projectedRevision;
    private String projectionKey = "", projectedConfig = "{}";
    private String projectedKey = "", projectedEpoch = "", projectedStyle = "";
    private long paintToken, readyToken;
    private long lastLyricsCheck;
    private String lastLyricsKey = "";
    private UnifiedLyricsStore.Record lastLyrics;
    private long positionUs;
    private boolean playing;
    private double duration;
    private double lyricOffsetMs;
    private static final String EMPTY_AUDIO = "{\"audioPower\":0,\"bands\":{\"bass\":0,\"lowMid\":0,\"mid\":0,\"vocal\":0,\"treble\":0},\"spectrum\":[]}";
    private String audio = EMPTY_AUDIO;

    public TvStageRenderer(Context context, Surface surface, int width, int height) {
        this.context = context.getApplicationContext();
        this.encoderSurface = surface;
        this.width = width;
        this.height = height;
        PhoneSnapshot previous = SESSION_CONFIG.get();
        if (previous != null) {
            config = previous.config;
            try { sourceConfig = new JSONObject(config); } catch (Exception ignored) {}
            duration = previous.duration;
            lyricOffsetMs = previous.offset;
            revision = 1;
        }
    }

    public static boolean active() { return TvCastController.enabledForBuild() && ACTIVE.get() != null; }
    public static boolean publishFromPhone(JSONObject payload) {
        if (!TvCastController.enabledForBuild()) return false;
        TvStageRenderer current = ACTIVE.get();
        if (current == null || payload == null) return false;
        JSONObject value = payload.optJSONObject("config");
        if (value == null) return false;
        String nativeKey = RearNativeTrack.songKey();
        if (!nativeKey.isEmpty() && !nativeKey.equals(value.optString("playbackSongKey"))) return false;
        String json = value.toString();
        if (json.length() > MAX_CONFIG) return false;
        synchronized (current.stateLock) {
            if (current.closed || ACTIVE.get() != current) return false;
            double duration = payload.optDouble("duration", 0);
            double offset = payload.optDouble("lyricOffsetMs", 0);
            current.duration = Double.isFinite(duration) ? Math.max(0, duration) : 0;
            current.lyricOffsetMs = Double.isFinite(offset) ? offset : 0;
            if (!json.equals(current.config)) {
                current.config = json;
                current.sourceConfig = value; // read-only reference; projected object is always cloned
                current.revision++;
            }
            SESSION_CONFIG.set(new PhoneSnapshot(current.config, current.duration, current.lyricOffsetMs));
        }
        return true;
    }

    /** Absolute media time, not encoder wall clock. */
    private long clockSequence;
    public void updateClock(long mediaPositionUs, boolean playing) {
        final long sequence, token, position;
        synchronized (stateLock) {
            positionUs = Math.max(0L, mediaPositionUs);
            this.playing = playing;
            sequence = ++clockSequence;
            token = paintToken;
            position = positionUs;
        }
        // A private WebView can throttle JS timers when the handset is locked. Deliver
        // the decoded-media clock from the service as well as the normal pull path.
        // No data or callable Android interface is exposed to any external origin.
        final Runnable push = () -> {
            if (closed || web == null || token <= 0) return;
            web.evaluateJavascript("window.__tingyuTvClock&&window.__tingyuTvClock(" +
                sequence + "," + token + "," + position + "," + playing + ")",null);
        };
        if (Looper.myLooper()==Looper.getMainLooper()) push.run(); else main.post(push);
    }

    /** Optional real playback analysis; the renderer never opens a microphone or capture session. */
    public void updateAudio(JSONObject value) {
        if (value == null) return;
        String json = value.toString();
        if (json.length() <= 32_768) synchronized (stateLock) { audio = json; }
    }

    public int renderTicks() { return renderTicks; }
    public long renderTotalTicks() { return totalRenderTicks.get(); }
    public int renderWindowMs() { return renderWindowMs; }
    public int renderMaxGapMs() { return renderMaxGapMs; }
    public long renderStatsAgeMs() {
        return renderStatsAtMs == 0 ? -1 : Math.max(0, android.os.SystemClock.elapsedRealtime() - renderStatsAtMs);
    }
    /** Match the existing native-playback FFT mapping; no synthetic or microphone input. */
    public static void publishNativeSpectrum(int[] bins, String key) {
        TvStageRenderer current = ACTIVE.get();
        if (current == null || current.closed || bins == null || bins.length == 0 || key == null
            || !key.equals(RearNativeTrack.songKey())) return;
        try {
            double bass = energy(bins,20,150), lowMid = energy(bins,150,400), mid = energy(bins,400,1200),
                vocal = energy(bins,1000,3500), treble = energy(bins,3500,12000);
            org.json.JSONArray spectrum = new org.json.JSONArray();
            for(int i=0;i<Math.min(2048,bins.length);i++) spectrum.put(Math.max(0,Math.min(255,bins[i])));
            JSONObject bands = new JSONObject().put("bass",shape(bass,1.8)).put("lowMid",shape(lowMid,2))
                .put("mid",shape(mid,2)).put("vocal",shape(vocal,1.5)).put("treble",shape(treble,2));
            if (ACTIVE.get() == current && key.equals(RearNativeTrack.songKey()))
                current.updateAudio(new JSONObject().put("audioPower",shape((bass+lowMid)/2,3))
                    .put("bands",bands).put("spectrum",spectrum).put("sentAtMs",System.currentTimeMillis()));
        } catch(Exception ignored) {}
    }
    private static double energy(int[] bins,int low,int high) {
        int from=(int)Math.floor(low/21.5), to=Math.min(bins.length-1,(int)Math.floor(high/21.5));
        if(to<from) return 0;
        double sum=0;
        for(int i=from;i<=to;i++)sum+=Math.max(0,Math.min(255,bins[i]));
        return sum/(to-from+1);
    }
    private static double shape(double value,double power) { return Math.pow(value/255d,power)*255; }
    public boolean ready() { return readyForTrack(RearNativeTrack.songKey()); }
    /** Verify current native identity and selected stage, including an unpolled style change. */
    public boolean readyForTrack(String key) {
        if (closed || !ready || !error.isEmpty() || key == null || key.isEmpty()
            || !key.equals(RearNativeTrack.songKey())) return false;
        String epoch = RearNativeTrack.epoch();
        JSONObject pro = StageProRuntime.output(context, "front");
        synchronized (stateLock) {
            String desired = key.equals(pro.optString("trackId")) && epoch.equals(pro.optString("epoch"))
                ? pro.optString("stage",sourceConfig.optString("visualizerMode")) : sourceConfig.optString("visualizerMode");
            return ready && readyToken == paintToken && paintToken > 0 && key.equals(projectedKey)
                && epoch.equals(projectedEpoch) && desired.equals(projectedStyle)
                && key.equals(RearNativeTrack.songKey()) && epoch.equals(RearNativeTrack.epoch());
        }
    }
    public boolean isReady() { return ready(); }
    public boolean hasRendererError() { return !error.isEmpty(); }
    public String errorMessage() { return error; }

    public String surfaceCounts(){TvFrameBridge b=frameBridge;return b==null?"direct-surface":b.counts();}
    public void start() throws Exception {
        // A software codec that gets no direct virtual-display frames can use an
        // app-owned SurfaceTexture consumer + EGL delivery of genuine new buffers.
        // Hardware path is unchanged pending separate device verification.
        final Surface displaySurface;
        if(width<=854){
            frameBridge=new TvFrameBridge(encoderSurface,width,height,message->error=message);
            displaySurface=frameBridge.start();
        }else displaySurface=encoderSurface;
        try { invokeMain(() -> {
            if (closed || !encoderSurface.isValid()) throw new IllegalStateException("TV render surface unavailable");
            if (!ACTIVE.compareAndSet(null, this)) throw new IllegalStateException("TV renderer already active");
            try {
                DisplayManager manager = context.getSystemService(DisplayManager.class);
                if (manager == null) throw new IllegalStateException("display service unavailable");
                int flags = DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY | DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION;
                VirtualDisplay.Callback callback = new VirtualDisplay.Callback() {
                    @Override public void onStopped() { if (!closed) error = "virtual display stopped"; }
                };
                if (android.os.Build.VERSION.SDK_INT >= 34 && width <= 854) {
                    // Restrict compositor cadence only on this independent software fallback display.
                    android.hardware.display.VirtualDisplayConfig cfg = new android.hardware.display.VirtualDisplayConfig.Builder(
                        "Tingyu-TV",width,height,160).setSurface(displaySurface).setFlags(flags).setRequestedRefreshRate(15f).build();
                    display = manager.createVirtualDisplay(cfg, main, callback);
                } else {
                    display = manager.createVirtualDisplay("Tingyu-TV", width, height, 160, displaySurface, flags, callback, main);
                }
                if (display == null || display.getDisplay() == null) throw new IllegalStateException("TV display unavailable");
                presentation = new Presentation(context, display.getDisplay()) {
                    @Override protected void onCreate(android.os.Bundle state) {
                        super.onCreate(state);
                        if (getWindow() != null) {
                            getWindow().addFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
                            getWindow().setDimAmount(0f);
                            getWindow().getDecorView().setSystemUiVisibility(5894); // layout/fullscreen, immersive sticky
                        }
                    }
                };
                web = new WebView(presentation.getContext());
                web.setBackgroundColor(Color.BLACK);
                web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
                web.setVerticalScrollBarEnabled(false);
                web.setHorizontalScrollBarEnabled(false);
                web.getSettings().setJavaScriptEnabled(true);
                web.getSettings().setDomStorageEnabled(true); // separate synthetic origin; no user credentials
                web.getSettings().setAllowFileAccess(false);
                web.getSettings().setAllowContentAccess(false);
                web.getSettings().setMediaPlaybackRequiresUserGesture(true);
                web.setWebViewClient(new Assets());
                presentation.setContentView(web);
                presentation.setOnDismissListener(dialog -> { if (!closed) error = "TV render window dismissed"; });
                presentation.show();
                if (presentation.getWindow() != null) presentation.getWindow().setLayout(
                    WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT);
                web.loadUrl("https://" + HOST + "/tv-lyrics.html" + (width <= 854 ? "?quality=software" : ""));
            } catch (Exception failure) {
                error = "TV render initialization failed";
                closeMain();
                throw failure;
            }
            return null;
        }); } catch(Exception failure){if(frameBridge!=null){frameBridge.close();frameBridge=null;}throw failure;}
    }

    private JSONObject state(long knownRevision) {
        final JSONObject track = RearNativeTrack.snapshot();
        final String key = track.optString("songKey"), epoch = track.optString("epoch");
        JSONObject pro = StageProRuntime.output(context, "front");
        if (!key.equals(pro.optString("trackId")) || !epoch.equals(pro.optString("epoch"))) pro = new JSONObject();
        // Only this app-owned WebView's resource IO thread performs the native lyric-cache read.
        long now = android.os.SystemClock.elapsedRealtime();
        synchronized (stateLock) {
            JSONObject result = new JSONObject();
            try {
                JSONObject source = sourceConfig;
                boolean changedTrack = !key.isEmpty() && !key.equals(source.optString("playbackSongKey"));
                boolean missingLyrics = source.isNull("lyrics");
                boolean nativeLyrics = !key.isEmpty() && (changedTrack || missingLyrics);
                if (nativeLyrics && (!key.equals(lastLyricsKey) || now - lastLyricsCheck >= 650)) {
                    lastLyrics = UnifiedLyricsStore.get(context).get(key);
                    lastLyricsCheck = now;
                    lastLyricsKey = key;
                }
                long offset = LyricTimelineOffset.forSong(key);
                String lyricIdentity = nativeLyrics && lastLyrics != null
                    ? lastLyrics.revision + ":" + lastLyrics.lyricsHash + ":" + offset + ":" + (lastLyrics.renderModel != null)
                    : "";
                JSONObject proStyle = new JSONObject(pro.toString());
                proStyle.remove("music");
                String identity = revision + ":" + key + ":" + epoch + ":" + lyricIdentity + ":" + proStyle.toString();
                if (!identity.equals(projectionKey)) {
                    JSONObject base = new JSONObject(config);
                    if (changedTrack) {
                        base.put("playbackSongKey", key).put("playbackEpoch", epoch);
                        base.put("song", new JSONObject().put("id", key).put("name", track.optString("title")));
                        base.put("songArtist", track.optString("artist")).put("songAlbum", JSONObject.NULL);
                        base.put("coverUrl", JSONObject.NULL).put("lyrics", JSONObject.NULL).put("seed", key);
                        base.put("hasTrack", true);
                    }
                    if (nativeLyrics && lastLyrics != null && key.equals(lastLyrics.songKey)) {
                        String rows = lastLyrics.offsetKnown && lastLyrics.renderModel != null
                            ? RearNativeLyricLines.rowsFromRenderModel(lastLyrics.renderModel, key, offset)
                            : RearNativeLyricLines.rowsFromLyricInfo(LyricTimelineOffset.bakeIfKnown(lastLyrics.json, key, lastLyrics.offsetKnown), key);
                        if (rows != null) {
                            JSONObject parsed = new JSONObject(rows);
                            base.put("lyrics", new JSONObject().put("lines", parsed.optJSONArray("lines"))
                                .put("isWordByWord", parsed.optBoolean("isWordByWord")));
                        }
                    }
                    if (proStyle.has("stage")) {
                        base.put("visualizerMode", proStyle.optString("stage", base.optString("visualizerMode")));
                        base.put("tvStagePro", proStyle);
                    } else {
                        base.remove("tvStagePro");
                    }
                    // Do not serve a song that changed during a cache or StagePro read.
                    if (key.equals(RearNativeTrack.songKey()) && epoch.equals(RearNativeTrack.epoch())) {
                        String style = base.optString("visualizerMode");
                        // The stage paint lease only changes on selected stage / actual song epoch.
                        // Metadata, font or lyrics refreshes do not remount a live runtime.
                        if (!key.equals(projectedKey) || !epoch.equals(projectedEpoch) || !style.equals(projectedStyle)) {
                            if (!key.equals(projectedKey) || !epoch.equals(projectedEpoch)) audio = EMPTY_AUDIO;
                            paintToken++;
                            ready = false;
                            projectedKey = key; projectedEpoch = epoch; projectedStyle = style;
                        }
                        if (paintToken == 0) paintToken++;
                        base.put("tvPaintToken",paintToken);
                        base.put("playbackSongKey",key).put("playbackEpoch",epoch);
                        projectionKey = identity;
                        projectedConfig = base.toString();
                        projectedRevision++;
                    }
                }
                result.put("revision", projectedRevision);
                if (projectedRevision != knownRevision && revision != 0
                    && projectedKey.equals(RearNativeTrack.songKey()) && projectedEpoch.equals(RearNativeTrack.epoch()))
                    result.put("config", new JSONObject(projectedConfig));
                if (pro.has("music")) result.put("pro", pro);
                JSONObject clock = new JSONObject();
                clock.put("currentTime", positionUs / 1_000_000d);
                clock.put("duration", changedTrack ? track.optLong("durationMs") / 1000d : duration);
                // Native rows are already offset-baked. Web rows remain unshifted.
                clock.put("lyricOffsetMs", nativeLyrics ? 0 : lyricOffsetMs);
                clock.put("playerState", playing ? "PLAYING" : "PAUSED");
                clock.put("playbackRate", 1);
                clock.put("sentAtMs", System.currentTimeMillis());
                result.put("clock", clock);
                result.put("clockSequence",clockSequence);
                result.put("audio", new JSONObject(audio));
            } catch (Exception ignored) {}
            return result;
        }
    }
    @Override public void close() {
        closed = true;
        ACTIVE.compareAndSet(this, null);
        try { invokeMain(() -> { closeMain(); return null; }); }
        catch (Exception ignored) { main.post(this::closeMain); }
    }

    private void closeMain() {
        closed = true;
        ACTIVE.compareAndSet(this, null);
        ready = false;
        WebView old = web;
        web = null;
        if (old != null) {
            old.stopLoading();
            if (old.getParent() instanceof android.view.ViewGroup) ((android.view.ViewGroup)old.getParent()).removeView(old);
            old.destroy();
        }
        if (presentation != null) { presentation.dismiss(); presentation = null; }
        if (display != null) { display.release(); display = null; }
        if(frameBridge!=null){frameBridge.close();frameBridge=null;}
        // Encoder owns and releases its Surface after display closes.
    }

    private <T> T invokeMain(java.util.concurrent.Callable<T> task) throws Exception {
        if (Looper.myLooper() == Looper.getMainLooper()) return task.call();
        FutureTask<T> future = new FutureTask<>(task);
        main.post(future);
        try { return future.get(8, TimeUnit.SECONDS); }
        catch (Exception e) { future.cancel(false); throw e; }
    }

    private static WebResourceResponse response(String mime, InputStream stream) {
        return new WebResourceResponse(mime, "UTF-8", 200, "OK",
            Collections.singletonMap("Cache-Control", "no-store"), stream);
    }
    private static WebResourceResponse text(String mime, String value) {
        return response(mime, new ByteArrayInputStream(value.getBytes(StandardCharsets.UTF_8)));
    }
    private static WebResourceResponse reject() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
    private static String mime(String p) {
        String lower = p.toLowerCase(java.util.Locale.ROOT);
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "text/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".wasm")) return "application/wasm";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".ttf")) return "font/ttf";
        if (lower.endsWith(".otf")) return "font/otf";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".gif")) return "image/gif";
        return "application/octet-stream";
    }
    private final class Assets extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (!"https".equals(uri.getScheme()) || !HOST.equals(uri.getHost()) || uri.getPort() != -1
                || !"GET".equals(request.getMethod()) || closed) return reject();
            String p = uri.getPath();
            if (p == null || !p.startsWith("/") || p.contains("..") || p.contains("\\") || p.indexOf(0) >= 0) return reject();
            if ("/__tingyu_tv/state".equals(p)) {
                long rev = -1;
                try { rev = Long.parseLong(uri.getQueryParameter("revision")); } catch (Exception ignored) {}
                return text("application/json", state(rev).toString());
            }
            if ("/__tingyu_tv/frames".equals(p)) {
                try {
                    int count=Integer.parseInt(uri.getQueryParameter("count"));
                    int elapsed=Integer.parseInt(uri.getQueryParameter("elapsed"));
                    int gap=Integer.parseInt(uri.getQueryParameter("gap"));
                    if (count > 0 && count <= 2000 && elapsed >= 1900 && elapsed <= 60_000 && gap >= 0 && gap <= elapsed+1000) {
                        renderTicks=count; renderWindowMs=elapsed; renderMaxGapMs=gap;
                        totalRenderTicks.addAndGet(count);
                        renderStatsAtMs=android.os.SystemClock.elapsedRealtime();
                    }
                } catch (Exception ignored) {}
                return text("application/json","{}");
            }
            if ("/__tingyu_tv/ready".equals(p)) {
                // A retired renderer or prior song's asynchronous draw cannot acknowledge the new lease.
                long requestToken;
                try { requestToken = Long.parseLong(uri.getQueryParameter("token")); }
                catch(Exception invalid) { return reject(); }
                final long token = requestToken;
                synchronized (stateLock) {
                    if (token <= 0 || token != paintToken || projectedKey.isEmpty()
                        || !projectedKey.equals(RearNativeTrack.songKey()) || !projectedEpoch.equals(RearNativeTrack.epoch())) return reject();
                }
                main.post(() -> {
                    synchronized (stateLock) {
                        if (closed || web == null || token != paintToken) return;
                    }
                    web.postVisualStateCallback(token, new WebView.VisualStateCallback() {
                        @Override public void onComplete(long requestId) {
                            synchronized (stateLock) {
                                if (!closed && requestId == paintToken && token == paintToken
                                    && projectedKey.equals(RearNativeTrack.songKey()) && projectedEpoch.equals(RearNativeTrack.epoch())) {
                                    readyToken = token; ready = true;
                                }
                            }
                        }
                    });
                });
                return text("application/json", "{}");
            }
            if ("/__tingyu_tv/error".equals(p)) { error = "TV visualizer initialization failed"; return text("application/json", "{}"); }
            if (!"/tv-lyrics.html".equals(p) && !p.startsWith("/assets/") && !p.startsWith("/static/") && !p.startsWith("/brand/")) return reject();
            try { return response(mime(p), context.getAssets().open("public" + p)); }
            catch (Exception e) { return reject(); }
        }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) { return true; }
        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError failure) {
            if (request.isForMainFrame()) error = "TV renderer could not load local resources";
        }
        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            error = "TV WebView renderer exited";
            main.post(TvStageRenderer.this::closeMain);
            return true;
        }
    }
}