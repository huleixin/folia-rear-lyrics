package io.github.huleixin.tingyu.chrome;

import android.app.Activity;
import android.content.Context;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Build;
import android.os.Looper;
import android.os.SystemClock;
import android.view.FrameMetrics;
import android.view.Window;
import io.github.huleixin.tingyu.BuildConfig;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/NavigationTiming.java
// One opt-in startup timeline. No credentials, routes, labels, URLs or view text.
public final class NavigationTiming {
    private static volatile boolean enabled;
    private static volatile boolean recording;
    private static final long MAX_SESSION_MS = 30 * 60_000L;
    private static volatile long sessionEnd;
    private static volatile long recordingStoppedAt;
    private static volatile PerformanceSession performance = new PerformanceSession();
    private static volatile JSONObject device = new JSONObject();
    private static volatile Context diagnosticContext;
    private static long gesture;
    private static final long originElapsed=SystemClock.elapsedRealtime(), originEpoch=System.currentTimeMillis();
    private static final ArrayList<JSONObject> samples=new ArrayList<>();
    private static final Handler main=new Handler(Looper.getMainLooper());
    private static Window window;
    private static volatile Window.OnFrameMetricsAvailableListener frameListener;
    private static HandlerThread frameThread;
    private static Runnable pulse, stop;
    private static android.hardware.display.DisplayManager displayManager;
    private static android.hardware.display.DisplayManager.DisplayListener displayListener;
    private static volatile long fallbackDeadline;
    private static volatile long samplingGeneration;
    private static final Object FRAME_RECORD_LOCK = new Object();
    private static volatile FrameWindowStats frames = new FrameWindowStats();
    private static volatile long frameWindowStartedAt;
    private NavigationTiming() {}
    public static boolean enabled(){return enabled && recording && SystemClock.elapsedRealtime()<sessionEnd;}
    public static long epochNow(){return originEpoch+SystemClock.elapsedRealtime()-originElapsed;}
    public static double monotonicMs(){return System.nanoTime()/1e6;}
    public static void initialize(Activity activity){
        diagnosticContext=activity.getApplicationContext();
        enabled=activity.getSharedPreferences("navigation_timing",Context.MODE_PRIVATE).getBoolean("enabled",false);
        if (enabled && sessionEnd == 0) beginSession();
        mark("activity-create-start");
        if(!enabled)return;
        startSampling(activity);
    }
    private static void beginSession() {
        recording = true;
        recordingStoppedAt = 0;
        sessionEnd = SystemClock.elapsedRealtime() + MAX_SESSION_MS;
        frameWindowStartedAt = epochNow();
        synchronized(FRAME_RECORD_LOCK){frames = new FrameWindowStats();performance = new PerformanceSession();}
        synchronized (NavigationTiming.class) { samples.clear(); }
    }
    public static void startSampling(Activity activity){
        final Window target = activity.getWindow();
        if (window == target && frameListener != null && enabled()) return;
        stopSampling();
        if(!enabled()) {
            if (recording && SystemClock.elapsedRealtime() >= sessionEnd) finishSession();
            return;
        }
        final long generation = samplingGeneration;
        final FrameWindowStats windowStats = frames;
        final PerformanceSession currentSession = performance;
        final android.view.Display display = activity.getWindowManager().getDefaultDisplay();
        final float refresh = display.getRefreshRate();
        fallbackDeadline = deadlineForRefresh(refresh);
        final FrameRefreshHistory refreshHistory = new FrameRefreshHistory();
        refreshHistory.record(System.nanoTime(),fallbackDeadline);
        displayManager = activity.getSystemService(android.hardware.display.DisplayManager.class);
        displayListener = new android.hardware.display.DisplayManager.DisplayListener() {
            public void onDisplayAdded(int id) {}
            public void onDisplayRemoved(int id) {}
            public void onDisplayChanged(int id) {
                if (generation == samplingGeneration && id == display.getDisplayId()) {
                    android.view.Display updated=displayManager==null?null:displayManager.getDisplay(id);
                    fallbackDeadline=updated==null?0:deadlineForRefresh(updated.getRefreshRate());
                    refreshHistory.record(System.nanoTime(),fallbackDeadline);
                }
            }
        };
        if (displayManager != null) displayManager.registerDisplayListener(displayListener, main);
        try {
            android.content.pm.PackageInfo web = Build.VERSION.SDK_INT >= 26 ? android.webkit.WebView.getCurrentWebViewPackage() : null;
            device = new JSONObject().put("sdk", Build.VERSION.SDK_INT).put("refreshAtAttachHz", refresh)
                .put("webViewVersion", web == null ? JSONObject.NULL : web.versionName)
                .put("performanceTier",io.github.huleixin.tingyu.DevicePerformanceTierResolver.INSTANCE.resolve(activity).getKey())
                .put("cpuSlots",Runtime.getRuntime().availableProcessors())
                .put("mediaPerformanceClass",Build.VERSION.SDK_INT >= 31 ? Build.VERSION.MEDIA_PERFORMANCE_CLASS : 0);
        } catch(Exception ignored) { }
        final long end=sessionEnd;
        pulse=new Runnable(){long due=SystemClock.uptimeMillis()+1000;
            public void run(){if(!enabled||!recording||SystemClock.elapsedRealtime()>end)return;
                long lag=SystemClock.uptimeMillis()-due;if(lag>32)mark("main-looper-lag",lag);
                due=SystemClock.uptimeMillis()+1000;main.postDelayed(this,1000);
            }};
        main.postDelayed(pulse,1000);
        window=target;frameThread=new HandlerThread("tingyu-performance-frames");frameThread.start();
        frameListener=new Window.OnFrameMetricsAvailableListener(){boolean first=true;
            public void onFrameMetricsAvailable(Window w,FrameMetrics metrics,int dropped){
                if(w!=target||!enabled||!recording||generation!=samplingGeneration||SystemClock.elapsedRealtime()>=end)return;
                final boolean deadlineSupported = Build.VERSION.SDK_INT >= 31;
                final long deadline = deadlineSupported ? metrics.getMetric(FrameMetrics.DEADLINE) : -1;
                final long duration=metrics.getMetric(FrameMetrics.TOTAL_DURATION);
                final long vsync = Build.VERSION.SDK_INT >= 26 ? metrics.getMetric(FrameMetrics.VSYNC_TIMESTAMP) : -1;
                final long intended = Build.VERSION.SDK_INT >= 26 ? metrics.getMetric(FrameMetrics.INTENDED_VSYNC_TIMESTAMP) : -1;
                final long timelineId = Build.VERSION.SDK_INT >= 36 ? metrics.getMetric(FrameMetrics.FRAME_TIMELINE_VSYNC_ID) : -1;
                final long dispatch = System.nanoTime();
                final boolean clockValid=FrameWindowStats.clockValid(intended,vsync,dispatch);
                final long interval=refreshHistory.intervalFor(clockValid?intended:0);
                // Global and page counters form one consistent snapshot. Old callbacks are
                // retained globally but not falsely attributed to the newly opened page.
                synchronized(windowStats){
                    if(generation!=samplingGeneration||!enabled())return;
                    if (!windowStats.add(duration, deadline, dropped, metrics.getMetric(FrameMetrics.LAYOUT_MEASURE_DURATION),
                        metrics.getMetric(FrameMetrics.DRAW_DURATION), vsync, interval, deadlineSupported, intended, timelineId, dispatch)) return;
                    if (clockValid) {
                        final long completed = duration <= dispatch - intended ? intended + duration : dispatch;
                        currentSession.frame(duration,FrameWindowStats.validatedDeadline(deadline,interval,deadlineSupported,intended,vsync,dispatch),interval,
                            intended / 1_000_000, completed / 1_000_000, intended, vsync, timelineId);
                    } else currentSession.unattributedFrame();
                }
                if(first){mark("first-app-frame-metric",duration/1e6);first=false;}
            }};
        windowStats.attach();
        window.addOnFrameMetricsAvailableListener(frameListener,new Handler(frameThread.getLooper()));
        stop=NavigationTiming::finishSession;main.postDelayed(stop,Math.max(0,end-SystemClock.elapsedRealtime()));
    }
    private static long deadlineForRefresh(float hz) { return Float.isFinite(hz) && hz > 0 ? Math.round(1e9 / hz) : 0; }
    private static void stopSampling(){
        samplingGeneration++;
        if(pulse!=null)main.removeCallbacks(pulse);if(stop!=null)main.removeCallbacks(stop);
        if(window!=null&&frameListener!=null)window.removeOnFrameMetricsAvailableListener(frameListener);
        if(frameThread!=null)frameThread.quitSafely();window=null;frameListener=null;frameThread=null;
        if(displayManager!=null&&displayListener!=null)displayManager.unregisterDisplayListener(displayListener);
        displayManager=null;displayListener=null;
    }
    public static void pause(Activity activity){if(window==activity.getWindow())stopSampling();}
    public static void resume(Activity activity){if(recording)startSampling(activity);}
    public static void destroy(Activity activity){pause(activity);}
    public static void configure(Context context,boolean value){
        context.getSharedPreferences("navigation_timing",Context.MODE_PRIVATE).edit().putBoolean("enabled",value).apply();
        enabled=value;
        if(!value && recording) finishSession();
    }
    private static void finishSession() {
        if (recording) recordingStoppedAt=originEpoch+Math.min(sessionEnd,SystemClock.elapsedRealtime())-originElapsed;
        recording=false;stopSampling();
    }
    public static void command(Activity activity, String command) {
        switch(command) {
            case "start": if(enabled){stopSampling();beginSession();startSampling(activity);} break;
            case "stop": finishSession();break;
            case "clear":
                stopSampling();recording=false;recordingStoppedAt=0;frameWindowStartedAt=0;
                synchronized(FRAME_RECORD_LOCK){frames=new FrameWindowStats();performance=new PerformanceSession();}
                synchronized(NavigationTiming.class){samples.clear();} break;
        }
    }
    public static void surface(String id, String renderer) {
        if (enabled && recording) performance.enter(id,renderer,SystemClock.uptimeMillis(),System.nanoTime());
    }
    public static void ready() {
        if (enabled && recording) performance.ready(SystemClock.uptimeMillis());
    }
    public static void contentDrawn() {
        if (enabled()) performance.contentDrawn(SystemClock.uptimeMillis());
    }
    public static void contextEvent(String kind, double duration) {
        if (enabled && recording) performance.event(kind,SystemClock.uptimeMillis(),duration);
    }
    static void settingsTransition(String phase, String id) {
        if (enabled && recording) performance.event("motion-settings-" + phase, SystemClock.uptimeMillis(), -1, id);
    }
    public static void shellCommitted(JSONObject packet) {
        if (enabled() && packet.optBoolean("performanceTrace")) {
            performance.event("bridge-shell-commit", SystemClock.uptimeMillis(), -1,
                packet.optLong("generation") + ":" + packet.optLong("revision"));
        }
    }
    public static void mark(String phase){mark(phase,-1);}
    public static synchronized long gestureId(){return gesture;}
    public static synchronized void beginTouch(double queueLag){
        if(!enabled())return;
        gesture++;
        record("touch-received",queueLag,gesture);
        contextEvent("touch-queue-delay",queueLag);
    }
    public static synchronized void markGesture(String phase,double duration){
        record(phase,duration,gesture);
        if("touch-dispatch-return".equals(phase))contextEvent("touch-dispatch",duration);
    }
    public static synchronized void mark(String phase,double duration){
        record(phase,duration,0);
        if (("page-packet-parse".equals(phase) || "panel-packet-parse".equals(phase) ||
            "main-looper-lag".equals(phase)) && duration >= 8) contextEvent(phase,duration);
    }
    public static synchronized void detail(String phase,JSONObject detail){
        if(!enabled||!recording)return;
        record(phase,-1,gesture);
        try{samples.get(samples.size()-1).put("detail",detail);}catch(Exception ignored){}
    }
    private static void record(String phase,double duration,long gestureId){
        if(!enabled||!recording)return;
        try {JSONObject entry=new JSONObject().put("phase",phase).put("at",epochNow());
            if(duration>=0)entry.put("elapsedMs",duration);
            if(gestureId>0)entry.put("gestureId",gestureId);
            // Preserve the beginning of startup while retaining recent clicks at the tail.
            if(samples.size()>=256)samples.remove(128);samples.add(entry);
        }catch(Exception ignored){}
    }
    public static JSONObject snapshot(){
        final JSONArray timeline;
        synchronized (NavigationTiming.class) { timeline = new JSONArray(samples); }
        final JSONObject frameSnapshot, pageSnapshot;
        synchronized(FRAME_RECORD_LOCK){
            final FrameWindowStats frameState=frames;final PerformanceSession pageState=performance;
            synchronized(frameState){frameSnapshot=frameState.snapshot();pageSnapshot=pageState.snapshot();}
        }
        JSONObject result=new JSONObject();try{return result.put("enabled",enabled).put("startedAt",originEpoch)
            .put("nativeNow",epochNow()).put("nativeMonotonicMs",monotonicMs())
            .put("samples",timeline).put("samplingWindowMs",MAX_SESSION_MS)
            .put("build",new JSONObject().put("versionName",BuildConfig.VERSION_NAME)
                .put("versionCode",BuildConfig.VERSION_CODE).put("buildType",BuildConfig.BUILD_TYPE)
                .put("buildId",BuildConfig.BUILD_ID)
                .put("gitCommit",BuildConfig.BUILD_ID.substring(BuildConfig.BUILD_ID.lastIndexOf('@')+1).replace("-dirty","")))
            .put("recording",recording && SystemClock.elapsedRealtime() < sessionEnd)
            .put("performance",pageSnapshot).put("device",deviceState())
            .put("smartStage",io.github.huleixin.tingyu.stagepro.StageProRuntime.diagnosticsSnapshot())
            .put("javaHeapUsedBytes",Runtime.getRuntime().totalMemory()-Runtime.getRuntime().freeMemory())
            .put("gcCount",Build.VERSION.SDK_INT >= 23 ? android.os.Debug.getRuntimeStat("art.gc.gc-count") : JSONObject.NULL)
            .put("frames",frameSnapshot)
            .put("recordingStoppedAt",recordingStoppedAt == 0 ? JSONObject.NULL : recordingStoppedAt)
            .put("frameWindowStartedAt",frameWindowStartedAt).put("frameSamplingActive",frameListener!=null)
            .put("frameEvidence","FrameMetrics describes completed app frames, not physical display presentation");
        }catch(Exception ignored){return result;}
    }
    private static JSONObject deviceState() throws org.json.JSONException {
        final JSONObject source = device;
        final JSONObject status = new JSONObject();
        for (java.util.Iterator<String> keys=source.keys(); keys.hasNext();) {
            final String key=keys.next();
            status.put(key,source.opt(key));
        }
        final Context context = diagnosticContext;
        if (fallbackDeadline > 0) status.put("lastDisplayRefreshHz",1e9/fallbackDeadline);
        if (context == null || frameWindowStartedAt == 0) return status;
        final android.app.ActivityManager manager = context.getSystemService(android.app.ActivityManager.class);
        if (manager != null) {
            final android.app.ActivityManager.MemoryInfo info = new android.app.ActivityManager.MemoryInfo();
            manager.getMemoryInfo(info);
            status.put("memoryAvailableBytes",info.availMem).put("memoryTotalBytes",info.totalMem)
                .put("memoryLow",info.lowMemory).put("lowRamDevice",manager.isLowRamDevice())
                .put("appHeapClassMb",manager.getMemoryClass());
        }
        final android.os.PowerManager power = context.getSystemService(android.os.PowerManager.class);
        if (power != null) {
            status.put("powerSave",power.isPowerSaveMode());
            if (Build.VERSION.SDK_INT >= 29) status.put("thermalStatus",power.getCurrentThermalStatus());
        }
        return status;
    }
}
