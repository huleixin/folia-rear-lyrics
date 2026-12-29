package io.github.huleixin.tingyu.playback;

import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.function.Consumer;

// android/app/src/main/java/io/github/huleixin/tingyu/playback/TingyuPlaybackPlugin.java
@CapacitorPlugin(name="TingyuPlayback")
public final class TingyuPlaybackPlugin extends Plugin {
    private io.github.huleixin.tingyu.lx.LxForegroundSessions lxSessions;
    private static final java.util.concurrent.ExecutorService LX_HTTP_IO=java.util.concurrent.Executors.newFixedThreadPool(4);
    private static final java.util.concurrent.ExecutorService LX_VALIDATION_IO=java.util.concurrent.Executors.newFixedThreadPool(2);
    private static final java.util.concurrent.ConcurrentHashMap<String,okhttp3.Call> LX_HTTP_CALLS=new java.util.concurrent.ConcurrentHashMap<>();
    private static final java.util.Set<String> LX_HTTP_CANCELLED=java.util.concurrent.ConcurrentHashMap.newKeySet();
    private static final java.util.concurrent.ConcurrentHashMap<String,java.util.concurrent.FutureTask<Void>> LX_VALIDATIONS=new java.util.concurrent.ConcurrentHashMap<>();
    /** The Worker and native engine share the same credential-free, public-network transport. */
    @PluginMethod public void lxHttp(PluginCall call) {
        final String id=call.getString("id","");
        if(id.length()>80||LX_HTTP_CALLS.size()>=12){call.reject("LX request limit");return;}
        final org.json.JSONObject data=call.getData();
        final org.json.JSONObject options=data==null?new org.json.JSONObject():data.optJSONObject("options");
        LX_HTTP_IO.execute(()->{
        final boolean download=Boolean.TRUE.equals(call.getBoolean("scriptDownload",false));
        final io.github.huleixin.tingyu.lx.LxNetworkTrace trace=download
            ?new io.github.huleixin.tingyu.lx.LxNetworkTrace(id,"script-update",getContext())
            :null;
        try{
            io.github.huleixin.tingyu.lx.LxEgress.attach(getContext());
            kotlin.jvm.functions.Function1<okhttp3.Call,kotlin.Unit> bind=request->{
                LX_HTTP_CALLS.put(id,request);if(LX_HTTP_CANCELLED.contains(id))request.cancel();return kotlin.Unit.INSTANCE;
            };
            io.github.huleixin.tingyu.lx.LxHttp transport=io.github.huleixin.tingyu.lx.LxHttp.INSTANCE;
            String response=download
                ?transport.downloadScript(call.getString("url",""),bind,trace)
                :transport.request(call.getString("url",""),options!=null?options:new org.json.JSONObject(),bind);
            JSObject result=new JSObject().put("response",response);
            if(download)result.put("diagnostic",trace.snapshot(null));
            call.resolve(result);
        }catch(Throwable error){
            if(download){
                StringBuilder reason=new StringBuilder();
                for(Throwable cur=error;cur!=null;cur=cur.getCause()){
                    if(reason.length()>0)reason.append(" | ");
                    reason.append(cur.getClass().getSimpleName()).append(": ").append(cur.getMessage());
                }
                org.json.JSONObject diagnostic=trace.snapshot(error);
                PlaybackDiagnostics.note("lx-update-failed",diagnostic);
                call.resolve(new JSObject().put("failure",new JSObject()
                    .put("message",io.github.huleixin.tingyu.lx.LxFailureInfo.userMessage(reason.toString()))
                    .put("diagnostic",diagnostic)));
                return;
            }
            String detail=io.github.huleixin.tingyu.lx.LxRedaction.INSTANCE.clean(error.getMessage());
            call.reject("LX HTTP "+error.getClass().getSimpleName()+(detail.isEmpty()?"":": "+detail));
        }
        finally{LX_HTTP_CALLS.remove(id);LX_HTTP_CANCELLED.remove(id);}});
    }
    @PluginMethod public void cancelLxHttp(PluginCall call) {
        String id=call.getString("id","");
        if(LX_HTTP_CANCELLED.size()<128)LX_HTTP_CANCELLED.add(id);
        okhttp3.Call request=LX_HTTP_CALLS.get(id);if(request!=null)request.cancel();call.resolve();
    }
    private static final java.util.concurrent.ExecutorService AUDIO_CACHE_IO=java.util.concurrent.Executors.newSingleThreadExecutor(r->new Thread(r,"tingyu-audio-cache"));
    private static AudioCacheStaging audioStaging;
    private AudioCacheStaging audioStaging()throws java.io.IOException{
        if(audioStaging==null)audioStaging=new AudioCacheStaging(new java.io.File(getContext().getCacheDir(),"audio-bridge-v1"));return audioStaging;
    }
    @PluginMethod public void audioOffline(PluginCall call){AudioCacheJobs.dispatch(getContext(),jobs->{try{
        AudioCacheStore cache=AudioCacheStore.get(getContext());org.json.JSONObject d=call.getData();String action=call.getString("action","");
        if("bind".equals(action)){if(!cache.route().equals(call.getString("cacheRoute",""))){call.resolve();return;}cache.bind(call.getString("url",""),call.getString("key",""),call.getString("actualSource",""),d.optLong("durationMs"),call.getString("negotiatedQuality",""));io.github.huleixin.tingyu.LocalAudioServer.shared(getContext()).bindCacheAlias(call.getString("url",""));call.resolve();return;}
        if("lookup".equals(action)){java.io.File f=cache.lookup(call.getString("key",""));String url=f==null?"":io.github.huleixin.tingyu.LocalAudioServer.shared(getContext()).registerCachedAudio(f);call.resolve(new JSObject().put("url",url).put("info",cache.info(call.getString("key",""))));return;}
        if("contains".equals(action)){call.resolve(new JSObject().put("keys",cache.available(d.optJSONArray("keys"))));return;}
        if("invalidate".equals(action))cache.invalidate(call.getString("key",""));
        if("tasks".equals(action)){call.resolve(JSObject.fromJSONObject(jobs.tasks(call.getString("state","active"),call.getString("collection",""),d.optInt("offset"))));return;}
        if("configure".equals(action)){cache.configure(d);if(d.has("resourceEnabled")||d.has("wifiOnly")){android.content.SharedPreferences preferences=getContext().getSharedPreferences("resource-cache-policy",0);PlaylistResourceCache.get(getContext()).configure(d.optBoolean("resourceEnabled",preferences.getBoolean("enabled",true)),cache.wifiOnly());}}
if("catalog".equals(action))jobs.catalog(d);if("enqueue".equals(action))jobs.enqueue(d.optJSONArray("tracks"),call.getString("collection","queue"),call.getString("quality","high"));else jobs.action(action);
        call.resolve(JSObject.fromJSONObject(jobs.status()));
    }catch(Exception e){call.reject("音频缓存暂不可用："+e.getClass().getSimpleName());}},error->call.reject("音频缓存暂不可用："+error.getClass().getSimpleName()));}
    @PluginMethod public void audioCacheBegin(PluginCall call){AUDIO_CACHE_IO.execute(()->{try{
        call.resolve(new JSObject().put("token",audioStaging().begin(call.getData().optLong("size"))));
    }catch(Exception error){call.reject("Audio cache staging unavailable");}});}
    @PluginMethod public void audioCacheAppend(PluginCall call){
        String encoded=call.getString("data","");
        if(encoded.length()>87384){call.reject("Audio chunk too large");return;}
        AUDIO_CACHE_IO.execute(()->{try{
            audioStaging().append(call.getString("token",""),call.getData().optLong("offset"),android.util.Base64.decode(encoded,android.util.Base64.NO_WRAP));call.resolve();
        }catch(Exception error){call.reject("Audio cache chunk rejected");}});
    }
    @PluginMethod public void audioCacheFinish(PluginCall call){AUDIO_CACHE_IO.execute(()->{try{
        java.io.File file = audioStaging().finish(call.getString("token",""));
        call.resolve(new JSObject().put("uri",io.github.huleixin.tingyu.LocalAudioServer.shared(getContext()).registerStagedAudio(file)));
    }catch(Exception error){call.reject("Audio cache incomplete");}});}
    @PluginMethod public void audioCacheRelease(PluginCall call){AUDIO_CACHE_IO.execute(()->{try{audioStaging().release(call.getString("token",""));call.resolve();}catch(Exception error){call.reject("Audio cache release failed");}});}
    // Native audio passed device validation in the 1.3.24 test builds; the empty-buffer fix in
    // PlaybackSpectrumProcessor is what made it playable. The flag stays overridable so a build
    // can still ship WebView-only audio.
    private static final boolean ENABLED = io.github.huleixin.tingyu.BuildConfig.NATIVE_PLAYBACK;
    private NativeAudioEngine engine;
    private JSObject prepared,lastState;
    private final Consumer<JSObject> events=value->{if(!"spectrum".equals(value.optString("type")))lastState=value;notifyListeners("state",value,value.optInt("status")==4&&!"spectrum".equals(value.optString("type")));};
    private final Consumer<String> qualityNetworkEvent=network->notifyListeners("qualityNetwork",new JSObject().put("network",network));
    @PluginMethod public void setQualityProfiles(PluginCall call){
        QualityPreference.initialize(getContext());
        if(!QualityPreference.setProfiles(call.getData().optJSONObject("profiles"))){call.reject("Invalid quality profiles");return;}
        call.resolve(new JSObject().put("network",QualityPreference.network()));
    }
    @PluginMethod public void getQualityNetwork(PluginCall call){
        QualityPreference.initialize(getContext());
        call.resolve(new JSObject().put("network",QualityPreference.network()));
    }

    @Override public void load(){
        QualityPreference.initialize(getContext());
        QualityPreference.addListener(qualityNetworkEvent);
        if(ENABLED)PlaybackTestDiagnostics.initialize(getContext());
        lxSessions=new io.github.huleixin.tingyu.lx.LxForegroundSessions(getContext().getApplicationContext());
        PlaylistResourceCache cache=PlaylistResourceCache.get(getContext());
        cache.io.execute(cache::scheduleNext);
        AudioCacheJobs.dispatch(getContext(),AudioCacheJobs::schedule);
        AUDIO_CACHE_IO.execute(()->{try{audioStaging();}catch(java.io.IOException ignored){}});
    }
    private final Consumer<JSObject> sleepEvents=value->notifyListeners("sleepTimerStateChanged",value);
    @PluginMethod public void compatiblePlayback(PluginCall call){getActivity().runOnUiThread(()->{try{
        SleepTimerController timer=SleepTimerController.get(getContext());timer.observe(sleepEvents);
        call.resolve(timer.compatibility(getBridge().getWebView(),call.getData()));
    }catch(Exception error){call.reject("Compatible playback ownership rejected: "+error.getMessage());}});}
    @PluginMethod public void startSleepTimer(PluginCall call){getActivity().runOnUiThread(()->{try{
        SleepTimerController timer=SleepTimerController.get(getContext());timer.observe(sleepEvents);
        call.resolve(timer.start(call.getString("mode","deadline"),call.getData().optLong("durationMs")));
    }catch(Exception error){call.reject(error.getMessage());}});}
    @PluginMethod public void cancelSleepTimer(PluginCall call){getActivity().runOnUiThread(()->call.resolve(SleepTimerController.get(getContext()).cancel("cancelled")));}
    @PluginMethod public void getSleepTimerState(PluginCall call){getActivity().runOnUiThread(()->{
        SleepTimerController timer=SleepTimerController.get(getContext());timer.observe(sleepEvents);timer.check();call.resolve(timer.snapshot());
    });}
    @PluginMethod public void readPlaybackRecovery(PluginCall call) {
        readPlaybackRecovery(call,false);
    }
    @PluginMethod public void readPlaybackRecoveryPage(PluginCall call) {
        readPlaybackRecovery(call,true);
    }
    private void readPlaybackRecovery(PluginCall call,boolean page) {
        getActivity().runOnUiThread(() -> {
            JSObject live=NativeAudioEngine.peekRecoveryState();
            JSObject tag=live==null?null:NativeAudioEngine.currentTrackTag();
            if(tag!=null){
                NativePlaylist.Track track=NativePlaylist.get().trackFor(live.optString("songKey"));
                if(track!=null){tag.put("providerId",track.providerId).put("mediaId",track.mediaId);
                    try{if(!track.providerData.isEmpty())tag.put("providerData",new org.json.JSONObject(track.providerData));}catch(Exception ignored){}
                }
            }
            PlaybackSessionPersistence p=PlaybackSessionPersistence.get(getContext());
            p.io.execute(() -> { try {
                JSObject out=JSObject.fromJSONObject(page
                    ?p.store.readPage(call.getData().optLong("epoch",-1),call.getData().optInt("offset",-1))
                    :Boolean.TRUE.equals(call.getBoolean("paged",false))?p.store.readHeader():p.store.read());
                if(live!=null)out.put("live",live).put("liveTrack",tag).put("liveLoopAll",NativePlaylist.get().loopAll()).put("liveMode",
                    NativePlaylist.get().mode()==NativePlaylist.Mode.SHUFFLE?"shuffle":NativePlaylist.get().mode()==NativePlaylist.Mode.REPEAT_ONE?"one":(NativePlaylist.get().mode()==NativePlaylist.Mode.LOOP_ALL||NativePlaylist.get().loopAll())?"all":"off");
                if(!page)PlaybackSessionPersistence.note(live!=null?"live-reused":out.optString("status"),live==null?"":live.optString("songKey"));
                if(!page&&live==null&&"restored".equals(out.optString("status")))
                    PlaybackSessionPersistence.note("cold-paused-await-user-resolver",out.optJSONObject("snapshot").optString("currentKey"));
                call.resolve(out);
            } catch(Exception error){call.reject("Session snapshot unavailable");} });
        });
    }
    @PluginMethod public void savePlaybackRecovery(PluginCall call) {
        PlaybackSessionPersistence p=PlaybackSessionPersistence.get(getContext());
        org.json.JSONObject snapshot=call.getObject("snapshot");
        getActivity().runOnUiThread(() -> {
            JSObject live=NativeAudioEngine.peekRecoveryState();
            if(snapshot!=null&&live!=null&&live.optString("songKey").equals(snapshot.optString("currentKey"))) {
                captureRecoveryCursor(snapshot,live);
            }
            p.io.execute(() -> { try {
                String liveKey=NativeAudioEngine.currentKey();
                long revision=p.store.save(snapshot,call.getData().optLong("revision"),liveKey);
                PlaybackSessionPersistence.note("queue-saved",snapshot.optString("currentKey"));
                call.resolve(new JSObject().put("revision",revision));
            }catch(Exception error){PlaybackSessionPersistence.note("save-rejected-"+error.getMessage(),"");call.reject("Session snapshot rejected");} });
        });
    }
    private static void captureRecoveryCursor(org.json.JSONObject dest,JSObject live){
        try{
            dest.put("positionMs",Math.round(live.optDouble("position")*1000)).put("capturedAt",System.currentTimeMillis());
            NativePlaylist.Mode mode=NativePlaylist.get().mode();
            dest.put("mode",mode==NativePlaylist.Mode.SHUFFLE?"shuffle":mode==NativePlaylist.Mode.REPEAT_ONE?"one":mode==NativePlaylist.Mode.LOOP_ALL?"all":"off");
            dest.put("loopMode",mode==NativePlaylist.Mode.SHUFFLE?(NativePlaylist.get().loopAll()?"all":"off"):dest.optString("mode"));
        }catch(Exception ignored){}
    }
    /** Large logical queues use bounded bridge messages with one atomic native commit. */
    @PluginMethod public void savePlaybackRecoveryPage(PluginCall call){
        PlaybackSessionPersistence p=PlaybackSessionPersistence.get(getContext());
        String action=call.getString("action",""),token=call.getString("token","");
        if("commit".equals(action)){
            getActivity().runOnUiThread(()->{
                JSObject live=NativeAudioEngine.peekRecoveryState();
                String capturedKey=live==null?"":live.optString("songKey");
                org.json.JSONObject update=live==null?null:new org.json.JSONObject();
                if(update!=null)captureRecoveryCursor(update,live);
                p.io.execute(()->{
                    try{
                        String liveKey=NativeAudioEngine.currentKey();
                        long revision=p.store.commitWrite(token,liveKey,capturedKey.equals(liveKey)?update:null);
                        PlaybackSessionPersistence.note("queue-saved",liveKey);
                        call.resolve(new JSObject().put("revision",revision));
                    }catch(Exception error){PlaybackSessionPersistence.note("save-rejected-"+error.getMessage(),"");call.reject("Session snapshot rejected");}
                });
            });
            return;
        }
        p.io.execute(()->{
            try{
                JSObject result=new JSObject();
                switch(action){
                    case "begin":
                        result.put("token",p.store.beginWrite(call.getObject("header"),call.getData().optLong("revision"),
                            call.getData().optInt("total",-1)));
                        break;
                    case "append":
                        p.store.appendWrite(token,call.getData().optInt("offset",-1),call.getData().optJSONArray("rows"),call.getData().optJSONArray("order"));
                        break;
                    case "abort":p.store.abortWrite(token);break;
                    default:throw new IllegalArgumentException("page-action");
                }
                call.resolve(result.put("revision",p.store.revision()));
            }catch(Exception error){call.reject("Session snapshot page rejected");}
        });
    }
    @PluginMethod public void checkpointPlaybackRecovery(PluginCall call) {
        if(NativeAudioEngine.isActive()){call.resolve();return;}
        PlaybackSessionPersistence p=PlaybackSessionPersistence.get(getContext());
        p.io.execute(() -> {try {
            if(!NativeAudioEngine.isActive())p.store.checkpoint(call.getString("songKey",""),call.getData().optLong("positionMs"),true,call.getString("mode","off"),false);
            call.resolve();
        }catch(Exception error){PlaybackSessionPersistence.note("save-failed","");call.reject("Session checkpoint failed");} });
    }
    @PluginMethod public void resourceSnapshot(PluginCall call) {
        PlaylistResourceCache cache = PlaylistResourceCache.get(getContext());
        cache.io.execute(() -> {
            try {
                String token = call.getString("playlistId", "");
                if (token.isEmpty() || token.length() > 100) throw new IllegalArgumentException("snapshot identity");
                if (Boolean.TRUE.equals(call.getBoolean("begin"))) cache.begin(token,Boolean.TRUE.equals(call.getBoolean("manual")));
                org.json.JSONArray page = call.getArray("tracks");
                if (page != null) cache.append(token, page, call.getInt("offset", 0), Boolean.TRUE.equals(call.getBoolean("finish")));
                cache.expected(token, call.getInt("total", 0));
                cache.descriptor(token, call.getObject("descriptor"));
                if(call.getBoolean("catalogComplete")!=null)cache.catalogComplete(token,Boolean.TRUE.equals(call.getBoolean("catalogComplete")));
                if (Boolean.TRUE.equals(call.getBoolean("finish"))) cache.prioritizeKey(call.getString("currentKey", ""));
                call.resolve();
            } catch (Exception error) { call.reject("Resource snapshot rejected: " + error.getClass().getSimpleName()); }
        });
    }
    @PluginMethod public void resourceCache(PluginCall call) {
        PlaylistResourceCache cache = PlaylistResourceCache.get(getContext());
        cache.io.execute(() -> {
            try {
                if ("configure".equals(call.getString("action"))) cache.configure(Boolean.TRUE.equals(call.getBoolean("enabled")), Boolean.TRUE.equals(call.getBoolean("wifiOnly")));
                if("resume".equals(call.getString("action"))||"retry".equals(call.getString("action")))cache.resume("retry".equals(call.getString("action")));
                if("pause".equals(call.getString("action")))cache.pause();
                if ("clear".equals(call.getString("action"))) cache.clearDownloadable();
                if("clear-lyrics".equals(call.getString("action")))cache.clearDownloadable("lyrics");
                if("clear-cover".equals(call.getString("action")))cache.clearDownloadable("cover");
                call.resolve(cache.status().put("containsCurrent",cache.metadata(call.getString("currentKey", ""))!=null));
            } catch (Exception error) { call.reject("Resource cache unavailable"); }
        });
    }
    @PluginMethod public void cacheSongLyrics(PluginCall call) {
        PlaylistResourceCache.get(getContext()).io.execute(() -> {
            try {
            String json = call.getString("lyricInfo", "");
            if (json.isEmpty() || json.length() > 200000) { call.reject("Invalid timeline"); return; }
            UnifiedLyricsStore store = UnifiedLyricsStore.get(getContext());
            String key = call.getString("songKey", "");
            UnifiedLyricsStore.Record old = store.get(key);
            if (!Boolean.TRUE.equals(call.getBoolean("userChoice")) && old != null && old.hasTimeline() && (old.userChoice || ("stage".equals(old.confirmedBy)&&!"confirmed-match".equals(call.getString("source"))))) {
                if (!old.userChoice && old.renderModel == null && equivalentTimeline(old.json, json))
                    store.attachRenderModel(key, old.json, call.getString("renderModel"));
                call.resolve(); return;
            }
            store.put(key, "ok", json,
                Boolean.TRUE.equals(call.getBoolean("hasTranslation")), Boolean.TRUE.equals(call.getBoolean("hasWordByWord")),
                call.getString("source", "platform-cache"), "confirmed-match".equals(call.getString("source"))?"stage":"platform", Boolean.TRUE.equals(call.getBoolean("userChoice")),
                LyricVariantConverter.currentRule(getContext()).id);
            store.attachRenderModel(key, json, call.getString("renderModel"));
            UnifiedLyricsStore.Record selected = store.get(key);
            SongInfoLoader loader = SongInfoLoader.get();
            if (selected != null && selected.hasTimeline() && loader != null && loader.isCurrent(key)) {
                io.github.huleixin.tingyu.coloros.ColorOsLyricBridge.setPending(selected.json, selected.hasTranslation, key, selected.offsetKnown);
                io.github.huleixin.tingyu.coloros.ColorOsLyricBridge.requestRefresh(getContext());
            }
            notifyListeners("resourceReady", new JSObject().put("songKey", key));
            call.resolve();
            } catch(Exception error) { call.reject("Resource timeline cache unavailable"); }
        });
    }
    private static boolean equivalentTimeline(String a, String b) {
        try {
            org.json.JSONObject left=new org.json.JSONObject(a), right=new org.json.JSONObject(b);
            for(String lane:new String[]{"lyric","rawLyric","translationLyric"})
                if(!left.optString(lane).equals(right.optString(lane)))return false;
            return true;
        }catch(Exception error){return false;}
    }
    @PluginMethod public void resourceCandidates(PluginCall call) {
        PlaylistResourceCache cache=PlaylistResourceCache.get(getContext());
        cache.io.execute(() -> { try { call.resolve(cache.platformCandidates()); } catch(Exception error) {call.reject("Resource candidates unavailable");} });
    }
    @PluginMethod public void resourcePlatformResult(PluginCall call) {
        PlaylistResourceCache cache=PlaylistResourceCache.get(getContext());
        cache.io.execute(() -> { try { if(!call.getString("playlistId",cache.playlistId()).equals(cache.playlistId())){call.resolve();return;} cache.platformResult(call.getString("songKey", ""), Boolean.TRUE.equals(call.getBoolean("success"))); call.resolve(); } catch(Exception error) { call.reject("Resource result unavailable"); } });
    }
    @PluginMethod public void readSongResources(PluginCall call) {
        PlaylistResourceCache.get(getContext()).io.execute(() -> {
            String key = call.getString("songKey", "");
            UnifiedLyricsStore.Record r = UnifiedLyricsStore.get(getContext()).get(key);
            JSObject out = new JSObject().put("songKey", key);
            if (r != null && r.hasTimeline() && r.offsetKnown) out.put("lyricInfo", r.json)
                .put("hasWordByWord",r.hasWordByWord).put("renderModel", r.renderModel).put("confirmedBy",r.confirmedBy).put("version", r.lyricsHash+"@"+r.revision).put("source",r.sourceId).put("userChoice",r.userChoice);
            PlaybackDiagnostics.note("resource-read", new JSObject().put("song", PlaybackDiagnostics.anonKey(key))
                .put("consumer", "front").put("hit",out.has("lyricInfo")).put("version",r==null?"":r.lyricsHash+"@"+r.revision));
            out.put("metadata",PlaylistResourceCache.get(getContext()).metadata(key));
            call.resolve(out);
        });
    }
    @PluginMethod public void diagnostics(PluginCall call){
        if(!ENABLED){call.reject("Not a playback test build");return;}
        getActivity().runOnUiThread(()->{
            JSObject value=new JSObject().put("testBuild",true).put("packageName",getContext().getPackageName())
                .put("sdk",android.os.Build.VERSION.SDK_INT).put("manufacturer",android.os.Build.MANUFACTURER).put("model",android.os.Build.MODEL)
                .put("appVersion",io.github.huleixin.tingyu.BuildConfig.VERSION_NAME).put("engineVersion","media3-1.11.1").put("events",PlaybackTestDiagnostics.snapshot())
                .put("lyricSync",LyricSyncLedger.get().describe(android.os.SystemClock.elapsedRealtime()));
            try{JSObject live=NativeAudioEngine.diagnosticSnapshot();if(live!=null)value.put("player",live);}
            catch(Exception error){PlaybackTestDiagnostics.error("diagnostics-error",error);value.put("snapshotError",PlaybackTestDiagnostics.redact(error.toString()));}
            call.resolve(value);
        });
    }
    @PluginMethod public void resetForTest(PluginCall call){
        if(!ENABLED){call.reject("Not a playback test build");return;}
        getActivity().runOnUiThread(()->{
            try{PlaybackTestDiagnostics.note("reset-start",new JSObject());NativeAudioEngine.releaseIfPresent();
                engine=null;prepared=null;lastState=null;removeAllListeners();
                PlaybackTestDiagnostics.note("reset-complete",new JSObject());call.resolve(new JSObject().put("stopped",true));
            }catch(Exception error){PlaybackTestDiagnostics.error("reset-error",error);call.reject("停止原生播放器失败");}
        });
    }
    @PluginMethod public void probe(PluginCall call){call.resolve(new JSObject().put("supported",ENABLED).put("engine","media3-1.11.1"));}
    /** Always-on playback failure trail (release builds included); entries are anonymous and URL-free. */
    @PluginMethod public void playbackDiagnostics(PluginCall call){
        try{
            PlaybackDiagnostics.initialize(getContext());
            // Critical and routine are returned separately: a merged list lets a retry tick push
            // the failure record out of the window the report prints.
            call.resolve(new JSObject()
                .put("events",PlaybackDiagnostics.snapshot())
                .put("critical",PlaybackDiagnostics.snapshotCritical())
                .put("routine",PlaybackDiagnostics.snapshotRoutine())
                .put("lifecycle",PlaybackLifecycle.snapshot())
                .put("engineState",BackgroundPlaybackDiagnostics.engineStateSnapshot())
                .put("systemStatus",io.github.huleixin.tingyu.FoliaPlaybackService.inspectServiceForDiagnostics(getContext()).toStatusSymbol())
                .put("processStatus",BackgroundSystemSnapshot.readProcessDeviceClass(getContext(),
                    PlaybackLifecycle.snapshot().optString("activityState"),
                    PlaybackLifecycle.snapshot().optInt("rendererGoneCount"),
                    PlaybackLifecycle.snapshot().optBoolean("bridgeAttached")))
                .put("audioStatus",BackgroundSystemSnapshot.readAudioSnapshot(getContext()).toModeSymbol())
                .put("compatibleFocus",CompatibleAudioFocus.get(getContext()).stateForDiagnostics())
                .put("lyricSync",LyricSyncLedger.get().describe(android.os.SystemClock.elapsedRealtime()))
                .put("lxSource",io.github.huleixin.tingyu.lx.LxRuntimeHost.INSTANCE.snapshot())
                .put("usbAudio",io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(getContext()).getSnapshot().getValue().toJson())
                .put("usbEvents",io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.snapshotJsonArray())
                .put("epoch",PlaybackDiagnostics.epoch())
                .put("resourceCache",PlaylistResourceCache.get(getContext()).status()));
        }
        catch(Exception error){call.reject("读取播放诊断失败："+error.getClass().getSimpleName());}
    }
    @PluginMethod public void clearPlaybackDiagnostics(PluginCall call){
        try{PlaybackDiagnostics.clear();call.resolve();}catch(Exception error){call.reject("清除播放诊断失败："+error.getClass().getSimpleName());}
    }
    /**
     * 阶段 A：JS 把逻辑歌单交给原生。
     *
     * 只有这一步做完，原生才知道"下一首是谁"。传的是**播放顺序**（随机模式由 JS 洗好牌）、
     * 身份与引用，**不含播放地址** —— 地址会过期，必须现取。
     *
     * 记诊断时只写条数、模式与代次，不写标题/艺术家/任何 URL。
     */
    @PluginMethod public void setNativePlaylist(PluginCall call){
        if(!ENABLED){call.reject("原生播放通道暂未启用");return;}
        try{
            NativePlaylist.Mode mode=parseMode(call.getString("mode"));
            boolean loopAll=Boolean.parseBoolean(String.valueOf(call.getData().opt("loopAll")));
            String quality=call.getString("quality");
            org.json.JSONArray incoming=call.getArray("tracks");
            java.util.List<NativePlaylist.Track> tracks=new java.util.ArrayList<>();
            if(incoming!=null)for(int i=0;i<incoming.length();i++){
                NativePlaylist.Track track=trackOf(incoming.optJSONObject(i));
                if(track!=null)tracks.add(track);
            }
            // 真实播放历史里的上一首（随机模式只有 JS 那份游标知道）。没有就 null，
            // 原生据此判定"没有上一首"，而不是拿列表里的前一条冒充。
            NativePlaylist.Track previous=trackOf(call.getData().optJSONObject("previous"));
            String snapshotAnchor = call.getString("currentKey", "");
            NativePlaylist ledger = NativePlaylist.get();
            org.json.JSONArray rawHistory=call.getData().optJSONArray("historyKeys");
            java.util.List<String> history=new java.util.ArrayList<>();
            if(rawHistory!=null) for(int i=0;i<rawHistory.length();i++) history.add(rawHistory.optString(i,""));
            long generation=ledger.replaceFromBrowser(tracks,mode,loopAll,android.os.SystemClock.elapsedRealtime(),
                previous,call.getData().optBoolean("browserBeforePlay",false),snapshotAnchor,history,
                call.getData().optInt("historyCursor",-1),NativeAudioEngine.currentKey());
            if(generation < 0) {
                call.resolve(new JSObject().put("generation",ledger.generation()).put("size",ledger.size()).put("stale",true));
                return;
            }
            if(!quality.isEmpty())QualityPreference.set(quality);
            io.github.huleixin.tingyu.resolver.ResolverCredentials.bootstrapPlatformCookies(
                NativeAudioEngine::logicalPlaylistChanged);
            PlaybackDiagnostics.note("playlist-sync",new JSObject().put("size",tracks.size())
                .put("mode",mode.name().toLowerCase(java.util.Locale.US)).put("loopAll",loopAll)
                .put("generation",generation)
                // 用户选的音源到底是什么：这份统计让"换歌后 resolver 没跟着换"能一眼看出来。
                .put("lxTracks",count(tracks,SourceRouting.Kind.LX))
                .put("originalTracks",count(tracks,SourceRouting.Kind.ORIGINAL))
                .put("unmarkedTracks",count(tracks,SourceRouting.Kind.UNKNOWN)));
            PlaybackSessionPersistence recovery=PlaybackSessionPersistence.get(getContext());
            org.json.JSONArray savedOrder=new org.json.JSONArray();
            for(NativePlaylist.Track t:tracks)savedOrder.put(t.songKey);
            String savedMode=call.getString("mode","off");
            String anchor=NativeAudioEngine.currentKey();
            recovery.io.execute(() -> {try{recovery.store.nativeOrder(savedOrder,savedMode,call.getData().optBoolean("loopAll"),anchor);}catch(Exception error){PlaybackSessionPersistence.note("save-failed","");}});
            call.resolve(new JSObject().put("generation",generation).put("size",tracks.size()));
            NativeAudioEngine.logicalPlaylistChanged();
            prefetchAfterPlaylistSync(tracks);
        }
        catch(Exception error){call.reject("同步逻辑歌单失败："+error.getClass().getSimpleName());}
    }

    /**
     * 一条歌单载荷 → {@link NativePlaylist.Track}。缺 songKey 的整条丢弃（没有身份就没有意义）。
     *
     * <p>抽出来是因为"当前之后的顺序"与"上一首"必须按同一套字段解析 —— 两条路径各写一遍
     * 就是这个工程里已经踩过的坑（毫秒/秒、artwork 字段读错都发生在重复的解析里）。
     */
    static NativePlaylist.Track trackOf(org.json.JSONObject raw){
        if(raw==null)return null;
        String songKey=raw.optString("songKey","");
        if(songKey.isEmpty())return null;
        String providerId=raw.optString("providerId","");
        // 用户选的播放音源（`lx:tx` / `qq-original`）。没有它，原生只能按平台猜，
        // 也就是 1.3.50 把 QQ 原版判给洛雪解析器的原因。
        String sourceId=raw.optString("sourceId","");
        return new NativePlaylist.Track(songKey,providerId,raw.optString("mediaId",""),
            raw.optString("title",""),raw.optString("artist",""),raw.optString("album",""),
            // 毫秒契约（旧秒值自动迁移），见 PlaylistDuration。
            PlaylistDuration.read(raw),raw.optString("artwork",""),
            raw.opt("providerData") instanceof org.json.JSONObject
                ?raw.optJSONObject("providerData").toString():raw.optString("providerData",""),
            sourceId);
    }

    /**
     * 队列一同步就预取当前曲+后两首的歌词与封面，不等 Media3 装载。
     *
     * <p>此前 {@link SongInfoLoader#refresh} 是死代码：预取只发生在 Media3 真实换歌/装载时，
     * 冷启动与低水位窗口下「切歌瞬间无词无图，现场取词期间灵动岛留白」。
     * 逻辑歌单是洗好的播放顺序，lookahead 的答案在任何模式下都确定。
     */
    private static void prefetchAfterPlaylistSync(java.util.List<NativePlaylist.Track> tracks){
        try{
            if(tracks==null||tracks.isEmpty())return;
            SongInfoLoader loader=SongInfoLoader.get();
            if(loader==null)return;
            NativePlaylist playlist=NativePlaylist.get();
            String currentKey=io.github.huleixin.tingyu.playback.NativeAudioEngine.currentKey();
            SongInfo current=currentKey==null||currentKey.isEmpty()
                ?null:SongInfo.fromTrack(playlist.trackFor(currentKey),loader.generation());
            if(current==null)current=SongInfo.fromTrack(tracks.get(0),loader.generation());
            if(current==null)return;
            java.util.List<SongInfo> upcoming=new java.util.ArrayList<>();
            for(int offset=1;upcoming.size()<2&&offset<=tracks.size();offset++){
                NativePlaylist.Track next=playlist.lookahead(current.songKey,offset);
                if(next==null)break;
                SongInfo info=SongInfo.fromTrack(next,loader.generation());
                if(info==null||info.songKey.equals(current.songKey))continue;
                boolean duplicate=false;
                for(SongInfo seen:upcoming)if(seen.songKey.equals(info.songKey)){duplicate=true;break;}
                if(!duplicate)upcoming.add(info);
            }
            loader.refresh(current,upcoming);
            PlaybackDiagnostics.note("songinfo-prefetch",new JSObject()
                .put("current",PlaybackDiagnostics.anonKey(current.songKey))
                .put("upcoming",upcoming.size()));
        }catch(Throwable error){
            // 预取是增值动作：队列同步本身永远不该被它拖累。
            PlaybackDiagnostics.note("songinfo-failure",new JSObject()
                .put("source","playlist-prefetch").put("error",error.getClass().getSimpleName()));
        }
    }
    /** 同步包里各类音源的条数。只是计数，不含标题/地址/凭据。 */
    private static int count(java.util.List<NativePlaylist.Track> tracks, SourceRouting.Kind kind){
        int total=0;
        for(NativePlaylist.Track track:tracks) if(track!=null&&SourceRouting.kindOf(track.sourceId)==kind) total++;
        return total;
    }
    /** 只改播放模式（用户在界面/通知栏切循环或随机），同样换代次以作废在飞的解析。 */
    @PluginMethod public void setNativePlaylistMode(PluginCall call){
        if(!ENABLED){call.reject("原生播放通道暂未启用");return;}
        try{
            long generation=NativePlaylist.get().setMode(parseMode(call.getString("mode")),
                Boolean.parseBoolean(String.valueOf(call.getData().opt("loopAll"))));
            PlaybackSessionPersistence persistence=PlaybackSessionPersistence.get(getContext());
            String savedMode=call.getString("mode","off");
            persistence.io.execute(() -> {try{persistence.store.mode(savedMode,call.getData().optBoolean("loopAll"));}catch(Exception error){PlaybackSessionPersistence.note("save-failed","");}});
            getActivity().runOnUiThread(() -> {
                JSObject state=NativeAudioEngine.peekRecoveryState();
                if(state!=null)persistence.observe(state.optString("songKey"),Math.round(state.optDouble("position")*1000),state.optBoolean("paused"),"mode");
            });
            call.resolve(new JSObject().put("generation",generation));
            NativeAudioEngine.logicalPlaylistChanged();
        }
        catch(Exception error){call.reject("设置播放模式失败："+error.getClass().getSimpleName());}
    }
    /**
     * 阶段 B：把原生解析需要的后端地址与会话交给原生，**只存内存**。
     *
     * 不落盘、不硬编码、不打日志。进程结束即消失 —— 那时 Media3 也没了，存下来没有收益。
     */
    @PluginMethod public void setResolverCredentials(PluginCall call){
        if(!ENABLED){call.reject("原生播放通道暂未启用");return;}
        try{
            String providerId=call.getString("providerId");
            org.json.JSONObject values=call.getObject("values");
            if(providerId==null||providerId.isEmpty()){call.reject("缺少 providerId");return;}
            java.util.Map<String,String> map=new java.util.HashMap<>();
            if(values!=null){
                java.util.Iterator<String> keys=values.keys();
                while(keys.hasNext()){String key=keys.next();map.put(key,String.valueOf(values.opt(key)));}
            }
            long before=io.github.huleixin.tingyu.resolver.ResolverCredentials.revision();
            io.github.huleixin.tingyu.resolver.ResolverCredentials.configure(providerId,map);
            if(before!=io.github.huleixin.tingyu.resolver.ResolverCredentials.revision()){
                io.github.huleixin.tingyu.resolver.ResolverRegistry.get().refresh();
                if (Boolean.TRUE.equals(call.getBoolean("accountChanged", false))) {
                    NativeAudioEngine.cancelContinuationAfterLogout(providerId);
                } else if (!map.isEmpty()) {
                    NativeAudioEngine.recheckContinuationAfterLogin(providerId);
                    NativeAudioEngine.logicalPlaylistChanged();
                }
            } else if (Boolean.TRUE.equals(call.getBoolean("accountChanged", false))) {
                NativeAudioEngine.cancelContinuationAfterLogout(providerId);
            }
            // 诊断只记"配了哪些键"，绝不记值。
            PlaybackDiagnostics.note("resolver-credentials",new JSObject().put("provider",providerId)
                .put("keys",String.join("|",map.keySet())).put("empty",map.isEmpty()));
            call.resolve(new JSObject().put("configured",!map.isEmpty()));
        }
        catch(Exception error){call.reject("配置解析器凭据失败："+error.getClass().getSimpleName());}
    }
    /**
     * 阶段 B（洛雪）：把用户启用的音源脚本交给原生，**由播放进程持有**。
     *
     * 脚本落盘到 app 私有目录，进程被系统杀掉后重新起来也能自己把引擎拉起来 ——
     * 后台取地址不再需要 WebView 先活过来。code 为空表示用户停用了脚本。
     * 绝不记录脚本内容，只记名字与体积。
     */
    @PluginMethod public void stageLxBackupScript(PluginCall call) {
        AudioCacheJobs.dispatch(getContext(),jobs->{
            try {
                io.github.huleixin.tingyu.lx.LxScriptChain.INSTANCE.stage(getContext(),call.getString("ref", ""),call.getString("code", ""));
                call.resolve();
            } catch (Exception error) { call.reject("暂时无法保存备用音源脚本", error); }
        },error->call.reject("暂时无法保存备用音源脚本"));
    }

    @PluginMethod public void sourceRelayPolicy(PluginCall call) {
        getContext().getSharedPreferences("source-relay", 0).edit()
            .putBoolean("official", Boolean.TRUE.equals(call.getBoolean("official", true)))
            .putString("providers", call.getString("providers", "")).apply();
        call.resolve();
    }

    @PluginMethod public void setLxScript(PluginCall call){
        AudioCacheJobs.dispatch(getContext(),jobs->{try{
            io.github.huleixin.tingyu.lx.LxRuntimeHost.INSTANCE.attach(getContext().getApplicationContext());
            org.json.JSONObject data=call.getData();
            jobs.sourceChanged(call.getString("cacheRoute",""));
            String code=data==null?"":String.valueOf(data.opt("code"));
            boolean installed=io.github.huleixin.tingyu.lx.LxRuntimeHost.INSTANCE.install(
                data==null?"":String.valueOf(data.opt("id")),
                data==null?"":String.valueOf(data.opt("name")),
                data==null?"":String.valueOf(data.opt("version")),
                data==null?"":String.valueOf(data.opt("description")),
                data==null?"":String.valueOf(data.opt("author")),
                data==null?"":String.valueOf(data.opt("homepage")),
                "null".equals(code)?"":code, data==null?"{}":data.optString("policy","{}"));
            io.github.huleixin.tingyu.lx.LxScriptChain.INSTANCE.install(data==null?null:data.optJSONArray("fallbackScripts"));
            // 脚本换了，之前"这首取不到"的判定不再适用：清掉续播的有界预算。
            BackgroundContinuation.get().resetBudgets();
            if(!installed){
                PlaybackDiagnostics.note("lx-script-sync",new JSObject()
                    .put("installed",false)
                    .put("started",false)
                    .put("sources","")
                    .put("version","")
                    .put("bytes",0));
                call.resolve(new JSObject().put("installed",false).put("warming",false));
                return;
            }
            // 预热：前台就把 QuickJS 拉起来。后台真要取地址时引擎已经是热的，
            // 诊断里也就能看到 started=yes / sources=tx，而不是等到续播失败才发现没起来。
            // 引擎初始化会阻塞，所以放在后台线程，不占主线程。
            Thread warmer=new Thread(() -> {
                try {
                    boolean started=io.github.huleixin.tingyu.lx.LxRuntimeHost.INSTANCE.warmUp();
                    org.json.JSONObject snapshot=io.github.huleixin.tingyu.lx.LxRuntimeHost.INSTANCE.snapshot();
                    PlaybackDiagnostics.note("lx-script-sync",new JSObject()
                        .put("installed",installed)
                        .put("started",started)
                        .put("sources",snapshot.optString("sources",""))
                        .put("version",snapshot.optString("version",""))
                        .put("bytes",code.length()));
                } catch (Throwable error) {
                    PlaybackDiagnostics.note("lx-warmup-error",new JSObject().put("type",error.getClass().getSimpleName()));
                }
            },"tingyu-lx-warmup");
            warmer.setDaemon(true);
            warmer.start();
            call.resolve(new JSObject().put("installed",installed).put("warming",installed));
        }
        catch(Throwable error){call.reject("安装音源脚本失败："+error.getClass().getSimpleName());}},error->call.reject("安装音源脚本失败："+error.getClass().getSimpleName()));
    }

    @PluginMethod public void validateLxScript(PluginCall call) {
        final org.json.JSONObject metadata=call.getData()!=null?call.getData():new org.json.JSONObject();
        final String code=call.getString("code","");
        final String requestId=call.getString("requestId",java.util.UUID.randomUUID().toString());
        final long timeoutMs=Math.max(1000,Math.min(60000,call.getInt("timeoutMs",60000)));
        if(requestId.length()>80||LX_VALIDATIONS.size()>=4){call.reject("音源校验任务过多，请取消后重试");return;}
        final java.util.concurrent.atomic.AtomicBoolean replied=new java.util.concurrent.atomic.AtomicBoolean();
        java.util.concurrent.FutureTask<Void> task=new java.util.concurrent.FutureTask<>(()->{
            try {
                org.json.JSONObject result=io.github.huleixin.tingyu.lx.LxRuntimeHost.INSTANCE.validate(getContext(),code,metadata,timeoutMs);
                if(replied.compareAndSet(false,true))call.resolve(JSObject.fromJSONObject(result));
            } catch(Throwable error) {if(replied.compareAndSet(false,true))call.reject("LX validation failed: "+error.getClass().getSimpleName());}
            return null;
        }) {
            @Override protected void done() {
                LX_VALIDATIONS.remove(requestId,this);
                // Cancellation can happen while queued, before the callable's finally ever runs.
                if(isCancelled()&&replied.compareAndSet(false,true))call.reject("已取消导入");
            }
        };
        if(LX_VALIDATIONS.putIfAbsent(requestId,task)!=null){call.reject("音源校验已在进行");return;}
        LX_VALIDATION_IO.execute(task);
    }

    @PluginMethod public void cancelLxValidation(PluginCall call) {
        java.util.concurrent.FutureTask<Void> task=LX_VALIDATIONS.remove(call.getString("requestId",""));
        if(task!=null)task.cancel(true);
        call.resolve();
    }

    @PluginMethod public void lxSession(PluginCall call) {
        lxSessions.command(call);
    }

    /** 洛雪原生引擎的运行状态，进诊断报告。 */
    @PluginMethod public void lxSourceStatus(PluginCall call){
        try{
            io.github.huleixin.tingyu.lx.LxRuntimeHost.INSTANCE.attach(getContext().getApplicationContext());
            call.resolve(new JSObject().put("engine",io.github.huleixin.tingyu.lx.LxRuntimeHost.INSTANCE.snapshot()));
        }catch(Exception error){call.reject("读取音源状态失败："+error.getClass().getSimpleName());}
    }

    static boolean shouldRestorePreparedAfterEngineSwap(boolean hadPreviousEngine,boolean previousReleased){
        // 睡眠定时或服务销毁主动释放引擎后，绝不自动恢复/续播旧曲目，尊重定时停止意图。
        return hadPreviousEngine&&!previousReleased;
    }

    private static NativePlaylist.Mode parseMode(String value){
        if(value==null)return NativePlaylist.Mode.SEQUENCE;
        switch(value){
            case "one":return NativePlaylist.Mode.REPEAT_ONE;
            case "loop":return NativePlaylist.Mode.LOOP_ALL;
            case "shuffle":return NativePlaylist.Mode.SHUFFLE;
            default:return NativePlaylist.Mode.SEQUENCE;
        }
    }
    @PluginMethod public void reportEngineState(PluginCall call){
        try{
            PlaybackDiagnostics.initialize(getContext());
            BackgroundPlaybackDiagnostics.noteEngineSelection(
                call.getString("selectedEngine","unknown"),
                call.getString("actualEngine","unknown"),
                call.getString("reason","unknown"),
                Boolean.TRUE.equals(call.getBoolean("strictMedia3",false))
            );
            call.resolve(new JSObject().put("recorded",true));
        }catch(Exception error){call.reject("记录播放引擎状态失败");}
    }

    @PluginMethod public void command(PluginCall call){
        String requestedAction=call.getString("action","");
        if("audioFocusPolicy".equals(requestedAction)){
            boolean allow=call.getData()!=null&&call.getData().optBoolean("allowSimultaneous",false);
            getActivity().runOnUiThread(()->{
                try{
                    CompatibleAudioFocus.get(getContext()).setAllowSimultaneous(allow);
                    NativeAudioEngine.setAllowSimultaneousDefault(allow);
                    call.resolve(new JSObject().put("accepted",true).put("allowSimultaneous",allow));
                }catch(Exception error){call.reject("设置音频焦点策略失败");}
            });
            return;
        }
        if(!ENABLED){call.reject("原生播放通道暂未启用");return;}
        getActivity().runOnUiThread(()->{
        try{
            PlaybackTestDiagnostics.note("command",new JSObject().put("action",call.getString("action")).put("sequence",call.getData().optLong("sequence")));
            NativeAudioEngine current=NativeAudioEngine.get(getContext());
            if(current!=engine){
                boolean previousReleased=engine!=null&&engine.isReleased();
                if(engine!=null)engine.unlisten(events);
                if(previousReleased){prepared=null;lastState=null;}
                boolean restoring=shouldRestorePreparedAfterEngineSwap(engine!=null,previousReleased);
                engine=current;engine.listen(events);
                if(restoring&&prepared!=null&&!"prepare".equals(call.getString("action"))&&prepared.optString("id").equals(call.getString("id"))){
                    JSObject restore=JSObject.fromJSONObject(prepared);
                    restore.put("sequence",call.getData().optLong("sequence"));
                    restore.put("position",lastState==null?0:Math.max(0,lastState.optDouble("position"))*1000);
                    engine.command(restore);
                }
            }
            JSObject result=engine.command(call.getData());
            if(result.optBoolean("accepted")&&"prepare".equals(call.getString("action")))prepared=JSObject.fromJSONObject(call.getData());
            if("detach".equals(call.getString("action"))){prepared=null;lastState=null;}
            call.resolve(result);
        }
        catch(Exception|LinkageError error){PlaybackTestDiagnostics.error("command-error",error);call.reject("原生播放命令失败："+error.getClass().getSimpleName());}
    });}
    @PluginMethod public void drainListeningSessions(PluginCall call){
        if(!ENABLED){call.resolve(new JSObject().put("sessions",new org.json.JSONArray()));return;}
        try{
            getActivity().runOnUiThread(() -> {
                try{
                    call.resolve(new JSObject().put("sessions",NativeAudioEngine.drainListeningSessions(getContext())));
                }catch(Exception error){
                    call.resolve(new JSObject().put("sessions",new org.json.JSONArray()));
                }
            });
        }catch(Exception error){
            call.resolve(new JSObject().put("sessions",new org.json.JSONArray()));
        }
    }
    @PluginMethod public void clearListeningSessions(PluginCall call){
        try{NativeAudioEngine.clearListeningSessions(getContext());}catch(Exception ignored){}
        call.resolve();
    }
    @PluginMethod public void dolbyCapabilities(PluginCall call){
        try{
            call.resolve(DolbyAudioCapabilities.inspect(getContext()).toJson());
        }catch(Exception error){
            call.reject("Dolby capability inspection failed");
        }
    }
    @PluginMethod public void usbAudioState(PluginCall call){
        try{
            io.github.huleixin.tingyu.playback.usb.AudioOutputManager mgr=
                io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(getContext());
            mgr.refreshSnapshot();
            JSObject out=JSObject.fromJSONObject(mgr.getSnapshot().getValue().toJson());
            out.put("diagnostics",io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.snapshotJsonArray());
            call.resolve(out);
        }catch(Exception error){
            call.reject("USB 音频状态读取失败："+error.getClass().getSimpleName());
        }
    }
    @PluginMethod public void configureUsbAudio(PluginCall call){
        try{
            io.github.huleixin.tingyu.playback.usb.AudioOutputManager mgr=
                io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(getContext());
            String action=call.getString("action","");
            if ("setPlayerHardwareVolume".equals(action)) {
                Double fraction = call.getDouble("fraction");
                if (fraction == null || !Double.isFinite(fraction)) { call.reject("Invalid volume"); return; }
                JSObject result = new JSObject();
                result.put("handled", mgr.setDirectVolumeFraction(fraction.floatValue(), "app_player"));
                call.resolve(result);
                return;
            }
            if("setOutputMode".equals(action)){
                org.json.JSONObject res=mgr.setOutputMode(
                    io.github.huleixin.tingyu.playback.usb.AudioOutputManager.OutputMode.fromId(call.getString("outputMode","auto")));
                call.resolve(JSObject.fromJSONObject(res));
                return;
            }
            if("setProcessingMode".equals(action)){
                org.json.JSONObject res=mgr.setProcessingMode(
                    io.github.huleixin.tingyu.playback.usb.AudioOutputManager.ProcessingMode.fromId(call.getString("processingMode","bit_perfect")));
                call.resolve(JSObject.fromJSONObject(res));
                return;
            }
            if("requestPermission".equals(action)){
                boolean requested=mgr.requestUsbPermissionForCurrentDevice();
                call.resolve(new JSObject().put("ok",requested));
                return;
            }
            if("retryActivation".equals(action)){
                mgr.retryUsbActivation();
                call.resolve(new JSObject().put("ok",true).put("snapshot",mgr.getSnapshot().getValue().toJson()));
                return;
            }
            if(call.getData().has("autoMatchSampleRate")){
                mgr.setAutoMatchSampleRate(Boolean.TRUE.equals(call.getBoolean("autoMatchSampleRate")));
            }
            if(call.getData().has("hardwareVolumeEnabled")){
                mgr.setHardwareVolumeEnabled(Boolean.TRUE.equals(call.getBoolean("hardwareVolumeEnabled")));
            }
            if(call.getData().has("hardwareVolumeDb")){
                mgr.setHardwareVolumeDb(call.getInt("hardwareVolumeDb",0));
            }
            if(call.getData().has("hardwareMuted")){
                mgr.setHardwareMuted(Boolean.TRUE.equals(call.getBoolean("hardwareMuted")));
            }
            if(call.getData().has("maxVolumePercent")){
                mgr.setMaxVolumePercent(call.getInt("maxVolumePercent",85));
            }
            if(call.getData().has("attachPolicy")){
                mgr.setAttachPolicy(io.github.huleixin.tingyu.playback.usb.AudioOutputManager.PlugAttachPolicy.fromId(call.getString("attachPolicy")));
            }
            if(call.getData().has("detachPolicy")){
                mgr.setDetachPolicy(io.github.huleixin.tingyu.playback.usb.AudioOutputManager.PlugDetachPolicy.fromId(call.getString("detachPolicy")));
            }
            if(call.getData().has("fallbackPolicy")){
                mgr.setFallbackPolicy(io.github.huleixin.tingyu.playback.usb.AudioOutputManager.FallbackPolicy.fromId(call.getString("fallbackPolicy")));
            }
            call.resolve(new JSObject().put("ok",true).put("snapshot",mgr.getSnapshot().getValue().toJson()));
        }catch(Exception error){
            call.reject("USB 音频设置更新失败："+error.getClass().getSimpleName());
        }
    }
    @Override protected void handleOnDestroy(){QualityPreference.removeListener(qualityNetworkEvent);if(lxSessions!=null)lxSessions.destroy();SleepTimerController timer=SleepTimerController.get(getContext());timer.unobserve(sleepEvents);timer.compatibilityDestroyed(getBridge().getWebView());if(engine!=null)engine.unlisten(events);super.handleOnDestroy();}
}
