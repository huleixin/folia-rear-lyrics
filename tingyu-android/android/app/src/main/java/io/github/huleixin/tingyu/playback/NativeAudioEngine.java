package io.github.huleixin.tingyu.playback;

import io.github.huleixin.tingyu.stagepro.StageProRuntime;
import io.github.huleixin.tingyu.stagepro.StageProShowTimeline;
import android.content.Context;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.os.PowerManager;
import androidx.media3.common.*;
import androidx.media3.common.audio.AudioProcessor;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import androidx.media3.exoplayer.*;
import androidx.media3.exoplayer.audio.*;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import com.getcapacitor.JSObject;
import com.getcapacitor.JSArray;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import okhttp3.OkHttpClient;

// android/app/src/main/java/io/github/huleixin/tingyu/playback/NativeAudioEngine.java
/** Process/service-owned Media3 player; Activity focus and WebView drawing do not own playback. */
public final class NativeAudioEngine implements BackgroundContinuation.Host {
    /** Consecutive broken items the engine may skip through before it reports the error. */
    private static final int MAX_ERROR_SKIPS=3;
    /**
     * How many times an unreconcilable window may be re-asked inside one track. A stale anchor
     * means the UI store is looking at an older item than Media3, which one window rebuilt from
     * the engine's own position usually fixes; the cap keeps a permanently confused resolver from
     * becoming a request loop. The counter resets on every transition.
     */
    private static final int MAX_STALE_NUDGES=5;
    private static NativeAudioEngine instance;
    private static volatile boolean defaultAllowSimultaneous = false;
    public static NativeAudioEngine get(Context context){if(instance==null)instance=new NativeAudioEngine(context.getApplicationContext());return instance;}
    public static boolean hasInstance(){return instance!=null&&!instance.released;}
    public static void setAllowSimultaneousDefault(boolean allow){
        defaultAllowSimultaneous=allow;
        NativeAudioEngine live=instance;
        if(live!=null&&!live.released){
            live.main.post(()->{if(instance==live&&!live.released)live.applyAudioFocusPolicy(allow,true);});
        }else{
            PlaybackDiagnostics.note("audio-focus-policy",new JSObject().put("allowSimultaneous",allow).put("enginePresent",false));
        }
    }
    public static boolean isActive(){return instance!=null&&!instance.sourceId.isEmpty();}
    /** Main-thread sample of the player itself. The service clock is collected separately. */
    static boolean readBackgroundDiagnostics(JSObject fields, long now) {
        NativeAudioEngine engine = instance;
        if (engine == null || engine.released || engine.sourceId.isEmpty()) return false;
        ExoPlayer live = engine.player;
        NativeAudioDeck deck = engine.activeDeck;
        PlaybackException error = live.getPlayerError();
        int state = live.getPlaybackState();
        fields.put("playing", live.isPlaying()).put("ready", state == Player.STATE_READY)
            .put("buffering", state == Player.STATE_BUFFERING).put("positionMs", live.getCurrentPosition())
            .put("bufferMs", live.getBufferedPosition()).put("errorCode", error == null ? 0 : error.errorCode);
        fields.put("state", "live st:" + state + " pwr:" + BackgroundSystemSnapshot.bit(live.getPlayWhenReady())
            + " sup:" + live.getPlaybackSuppressionReason()
            + " rsn:" + engine.backgroundReadyChangeReason
            + " sid:" + live.getAudioSessionId()
            + " off:" + BackgroundSystemSnapshot.bit(live.isSleepingForOffload()));
        fields.put("quality", "focusMgr:" + BackgroundSystemSnapshot.bit(deck.focusManaged)
            + " sim:" + BackgroundSystemSnapshot.bit(engine.allowSimultaneousPlayback)
            + " vol:" + live.getVolume());
        fields.put("type", "audTrk:" + BackgroundSystemSnapshot.bit(deck.audioTrackInitialized)
            + " outAge:" + BackgroundPlaybackDiagnostics.age(now, deck.audioPositionStartedAt)
            + " u:" + deck.underruns + " e:" + deck.sinkErrors + "." + deck.codecErrors);
        androidx.media3.exoplayer.DecoderCounters counters = live.getAudioDecoderCounters();
        if (counters != null) {
            counters.ensureUpdated();
            fields.put("count", counters.renderedOutputBufferCount);
        }
        fields.put("connected", engine.hasUsableNetwork());
        fields.put("provider", engine.songKey.startsWith("local:") ? "local"
            : engine.songKey.startsWith("online:") || engine.songKey.startsWith("navidrome:") ? "online" : "unknown");
        return true;
    }
    /** True while the engine holds a source and the user has not paused it; lets the service survive a sticky restart with playback intact. */
    public static boolean isPlaybackActive(){return instance!=null&&!instance.sourceId.isEmpty()&&!instance.desiredPaused;}
    /**
     * The window drained but the logical playlist still has tracks: the session is held open
     * instead of reporting a finished playlist. Used by the MediaSession layer to publish
     * BUFFERING rather than PAUSED for the gap.
     */
    public static boolean isWaitingForNext(){return instance!=null&&instance.supervision.waiting()&&!instance.continuationExhausted;}
    public static boolean isContinuationUnavailable(){return instance!=null&&instance.continuationExhausted;}
    public static boolean hasPlaybackFailure(String key){
        return instance!=null&&instance.failure!=null&&instance.songKey.equals(key);
    }
    public static boolean isWaitingForPlaybackRecovery(String key){
        return instance!=null&&instance.songKey.equals(key)
            &&(instance.networkWait.waiting()&&instance.networkFailure!=null
                ||instance.globalSuspendUntil>SystemClock.elapsedRealtime());
    }
    static void qualityPolicyChanged(){
        NativeAudioEngine engine=instance;
        if(engine==null)return;
        engine.main.post(()->{
            if(engine.released||engine.sourceId.isEmpty())return;
            // The current item, its progress and DSP are untouched. Only already resolved
            // upcoming online items with stale requested quality must be discarded.
            int next=engine.player.getCurrentMediaItemIndex()+1;
            for(int index=next;index<engine.player.getMediaItemCount();index++){
                MediaItem item=engine.player.getMediaItemAt(index);
                if(!item.mediaId.startsWith("online:"))continue;
                NativePlaylist.Track track=NativePlaylist.get().trackFor(item.mediaId);
                if(track==null)continue;
                if(!QualityPreference.get(track).equals(preferredTag(item))){
                    engine.player.removeMediaItems(index,engine.player.getMediaItemCount());
                    engine.supervision.satisfied();
                    break;
                }
            }
            if(!engine.desiredPaused())engine.superviseQueue("quality-profile-updated");
        });
    }
    private static String preferredTag(MediaItem item){
        Object raw=item==null||item.localConfiguration==null?null:item.localConfiguration.tag;
        if(!(raw instanceof org.json.JSONObject))return "";
        org.json.JSONObject tag=(org.json.JSONObject)raw;
        for(String key:new String[]{"qualityPreference","requestedQuality","nativeResolvedQuality","reportedQuality"}){
            String q=tag.optString(key);
            if(QualityPreference.valid(q))return q;
        }
        return "";
    }
    private String currentRequestedQuality(NativePlaylist.Track track){
        String q=preferredTag(player.getCurrentMediaItem());
        return q.isEmpty()?QualityPreference.get(track):q;
    }

    static void logicalPlaylistChanged(){
        NativeAudioEngine engine=instance;
        if(engine!=null)engine.main.post(()->{
            if(engine.released||engine.sourceId.isEmpty())return;
            engine.discardObsoleteNativeSuccessor();
            if(!engine.desiredPaused()&&engine.remaining()==0)engine.superviseQueue("playlist-updated");
        });
    }
    public static void recheckContinuationAfterLogin(String provider) {
        NativeAudioEngine engine = instance;
        if (engine == null) return;
        engine.main.post(() -> {
            if (engine.released || engine.desiredPaused() || engine.sourceId.isEmpty()
                    || engine.cancelledRecoveryAnchor.equals(engine.songKey)) return;
            if (engine.continuationExhausted && BackgroundContinuation.get().wasBlockedOnLogin(provider)) {
                engine.continuationExhausted = false;
                engine.superviseQueue("account-restored");
            }
        });
    }

    public static void cancelContinuationAfterLogout(String provider) {
        NativeAudioEngine engine = instance;
        if (engine == null) return;
        engine.main.post(() -> {
            if (engine.released || engine.sourceId.isEmpty()) return;
            NativePlaylist playlist = NativePlaylist.get();
            if (engine.continuationExhausted && BackgroundContinuation.get().wasBlockedOnLogin(provider)) {
                engine.cancelledRecoveryAnchor = engine.songKey;
                BackgroundContinuation.get().cancel();
            }
            for (int index = engine.player.getMediaItemCount() - 1;
                    index > engine.player.getCurrentMediaItemIndex(); index--) {
                NativePlaylist.Track queued = playlist.trackFor(engine.player.getMediaItemAt(index).mediaId);
                if (queued != null && provider.equals(queued.providerId)
                        && SourceRouting.kindOf(queued.sourceId) != SourceRouting.Kind.LX) {
                    engine.player.removeMediaItem(index);
                }
            }
        });
    }

    private void discardObsoleteNativeSuccessor(){
        int currentIndex=player.getCurrentMediaItemIndex();
        int nextIndex=currentIndex+1;
        NativePlaylist playlist=NativePlaylist.get();
        if(nextIndex<player.getMediaItemCount()){
            MediaItem item=player.getMediaItemAt(nextIndex);
            if(item.localConfiguration!=null&&(item.localConfiguration.tag instanceof JSObject)
                    &&((JSObject)item.localConfiguration.tag).optBoolean("nativeContinuation")){
                NativePlaylist.Step next=playlist.advance(currentSongKey());
                if(playlist.needsBrowserBeforePlay()||next.outcome!=NativePlaylist.Outcome.ADVANCE
                        ||!next.hasTrack()||!next.track.songKey.equals(item.mediaId))
                    player.removeMediaItems(nextIndex,player.getMediaItemCount());
            }
        }
        for(int index=currentIndex+1;index<player.getMediaItemCount();index++){
            MediaItem queuedItem=player.getMediaItemAt(index);
            if(queuedItem.localConfiguration==null||!(queuedItem.localConfiguration.tag instanceof JSObject))continue;
            JSObject tag=(JSObject)queuedItem.localConfiguration.tag;
            if(!tag.optString("backupProviderId","").isEmpty())continue;
            NativePlaylist.Track track=playlist.trackFor(queuedItem.mediaId);
            if(track==null||track.providerData==null||track.providerData.isEmpty())continue;
            try{
                double nextGain=new org.json.JSONObject(track.providerData).optDouble("replayGain",1);
                tag.put("replayGain",(Double.isFinite(nextGain)&&nextGain>0)?nextGain:1.0);
            }catch(org.json.JSONException ignored){}
        }
    }
    /** The item Media3 is really on, for callers that must not trust the UI's idea of it. */
    public static String currentKey(){
        NativeAudioEngine engine=instance;
        if(engine==null||engine.sourceId.isEmpty())return "";
        // Media3 的 Player 只能在它自己的应用线程（主线程）上读。后台线程（原生取词/取图）也会问
        // 「现在还是这首吗」，直接访问 player 会抛 IllegalStateException —— 那条线程上的任务会
        // 静默消失，表现成「原生取词从来没跑过」。非主线程一律读缓存下来的身份。
        if(Looper.myLooper()!=Looper.getMainLooper())return engine.songKey==null?"":engine.songKey;
        try{
            MediaItem item=engine.player.getCurrentMediaItem();
            return item==null?engine.songKey:item.mediaId;
        }catch(Throwable error){
            return engine.songKey==null?"":engine.songKey;
        }
    }
    /** The item Media3 is really on, so a rebuilt service can restore metadata without JS. */
    public static JSObject currentTrackTag(){
        NativeAudioEngine engine=instance;
        if(engine==null||engine.sourceId.isEmpty())return null;
        Player player=engine.player;
        MediaItem item=player.getCurrentMediaItem();
        JSObject value=item!=null&&item.localConfiguration!=null&&item.localConfiguration.tag instanceof JSObject
            ?copy((JSObject)item.localConfiguration.tag):new JSObject();
        value.put("songKey",item==null?engine.songKey:item.mediaId);
        value.put("position",Math.max(0,player.getCurrentPosition()));
        value.put("playing",player.isPlaying());
        return value;
    }

    /**
     * Media3 对**当前这首歌**真实有效的时长；未知（TIME_UNSET / ≤0）或不是当前曲时返回 -1。
     *
     * 系统卡片的「总时长」和进度条的上界都由它说话，tag 里的 durationMs 只是先验
     * （换歌瞬间 Media3 还没解析出时长，只能用歌单给的值）。两者优先级反了，卡片就会
     * 显示一个和播放器无关的数字，或者像 1.3.50 那样显示 00:00。
     */
    public static long durationMsFor(String songKey){
        NativeAudioEngine engine=instance;
        if(engine==null||engine.sourceId.isEmpty()||songKey==null||!songKey.equals(engine.songKey))return -1L;
        long duration=engine.player.getDuration();
        return duration>0L?duration:-1L;
    }
    public static String uriFor(String songKey){
        NativeAudioEngine engine=instance;
        if(engine==null||songKey==null||!songKey.equals(engine.songKey))return "";
        return engine.songUri==null?"":engine.songUri;
    }
    public static boolean mediaSeek(long positionMs){
        if(!isActive())return false;
        NativeAudioEngine engine=instance;
        Runnable seek=()->{engine.player.seekTo(Math.max(0,positionMs));engine.emit("seeked",true);};
        if(Looper.myLooper()==Looper.getMainLooper())seek.run();else engine.main.post(seek);
        return true;
    }
    /** The system notification reads the decoder clock, even when the visual clock is asleep. */
    public static long[] mediaClock(String songKey){
        NativeAudioEngine engine=instance;
        if(!isActive()||Looper.myLooper()!=Looper.getMainLooper()||!engine.songKey.equals(songKey))return null;
        return new long[]{Math.max(0,engine.player.getCurrentPosition()),engine.player.isPlaying()?1:0};
    }
    public static float mediaSpeed(String key){
        NativeAudioEngine engine=instance;
        return isActive()&&Looper.myLooper()==Looper.getMainLooper()&&engine.songKey.equals(key)
            ?engine.player.getPlaybackParameters().speed:1f;
    }
    public static boolean mediaAction(String action) {
        return mediaAction(action, "native-control", SystemClock.elapsedRealtimeNanos());
    }
    public static boolean mediaAction(String action, String origin, long requestId){
        if(!isActive())return false;
        if (action.equals("previous") || action.equals("next")) {
            // Scoped accounts and user before-play hooks retain their existing business owner.
            if (NativePlaylist.get().needsBrowserBeforePlay()) return false;
            NativeAudioEngine engine = instance;
            Runnable navigate = () -> engine.navigateMedia(action, origin, requestId);
            if (Looper.myLooper() == Looper.getMainLooper()) navigate.run(); else engine.main.post(navigate);
            return true;
        }
        if(!java.util.Arrays.asList("play","pause","stop","toggle").contains(action))return false;
        NativeAudioEngine engine=instance;
        Runnable transport=()->{
            if(instance!=engine||engine.sourceId.isEmpty())return;
            engine.transport(NativeTransportIntent.resolve(action,engine.desiredPaused,engine.player.getPlayWhenReady()),true);
            PlaybackDiagnostics.note("media-control-transport", new JSObject().put("id", requestId)
                .put("source", origin).put("action", action).put("phase", "applied")
                .put("playWhenReady", engine.player.getPlayWhenReady()).put("playing", engine.player.isPlaying()));
        };
        if(Looper.myLooper()==Looper.getMainLooper())transport.run();else engine.main.post(transport);return true;
    }
    /** Read-only diagnostics also work after the Activity/plugin instance was recreated. */
    public static JSObject diagnosticSnapshot(){
        return isActive()&&Looper.myLooper()==Looper.getMainLooper()?instance.snapshot("diagnostics",false):null;
    }
    /** Read-only recovery view. Never calls get(), prepares a source, or changes transport. */
    public static JSObject peekRecoveryState() {
        return isActive() && Looper.myLooper()==Looper.getMainLooper() ? instance.snapshot("session-reuse",true) : null;
    }
    public static void releaseIfPresent(){if(instance!=null){instance.release();instance=null;}StageProRuntime.mediaStopped();}
    public static void updateStageProAnalysis(boolean enabled){
        NativeAudioEngine engine=instance;
        if(engine==null)return;
        engine.main.post(()->{
            if(instance==engine&&!engine.released&&engine.spectrum!=null){
                engine.applyStageSpectrumPolicy();
            }
        });
    }
    private void applyStageSpectrumPolicy(){
        // Stage Pro has a dedicated bounded PCM observer. Do not turn the legacy FFT on for Pro alone.
        spectrum.setEmissionIntervalMs(50);
        spectrum.setEnabled(analysisRequested||castEncoder!=null);
        applyStageFeaturePolicy();
    }
    private record StageFeatureOwner(PlaybackSpectrumProcessor processor,String key,String epoch,String lease,
                                     String unavailable,boolean profile,boolean live){}
    private record StagePulseDelivery(StageFeatureOwner owner,long generation,StagePcmFeatures.Pulse pulse,long time){}
    private StageFeatureOwner stageFeatureOwner;
    private final StageProShowTimeline stageShow = new StageProShowTimeline();
    private MediaItem.LocalConfiguration stageShowAsset;
    private String stageShowAssetVersion = "";
    private long stageShowPcmGeneration = -1, stagePlayingEdgeAt;

    private void resetStageShowStream(){
        stageShow.discontinuity();
        stageShowPcmGeneration=-1;
        pendingStagePulse.set(null);
    }

    private static String stageAssetVersion(MediaItem.LocalConfiguration asset){
        if(asset==null)return "";
        org.json.JSONObject tag=asset.tag instanceof org.json.JSONObject?(org.json.JSONObject)asset.tag:null;
        String version=tag==null?"":tag.optString("audioVersion");
        boolean remote="https".equals(asset.uri.getScheme())||"http".equals(asset.uri.getScheme());
        // Mutable local/content files without a declared version cannot safely reuse cache.
        if(!remote&&version.isEmpty())return "";
        // Keep only an opaque process-local fingerprint; the URL may carry CDN credentials.
        try{
            var digest=java.security.MessageDigest.getInstance("SHA-256");
            digest.update(asset.uri.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
            if(tag!=null)for(String field:new String[]{"actualSource","actualMediaId","reportedQuality","audioVersion"}){
                digest.update((byte)0);
                digest.update(tag.optString(field).getBytes(java.nio.charset.StandardCharsets.UTF_8));
            }
            return android.util.Base64.encodeToString(digest.digest(),android.util.Base64.NO_WRAP);
        }catch(java.security.NoSuchAlgorithmException ignored){return "";}
    }
    private String stageVersionFor(MediaItem.LocalConfiguration asset){
        if(stageShowAsset!=asset){
            stageShowAsset=asset;
            stageShowAssetVersion=stageAssetVersion(asset);
        }
        return stageShowAssetVersion;
    }
    private final java.util.concurrent.atomic.AtomicReference<StagePulseDelivery> pendingStagePulse =
        new java.util.concurrent.atomic.AtomicReference<>();
    private final java.util.concurrent.atomic.AtomicBoolean stagePulsePosted =
        new java.util.concurrent.atomic.AtomicBoolean();
    private void applyStageFeaturePolicy(){
        if(spectrum==null)return;
        StageFeatureOwner next=null;
        if(StageProRuntime.wantsOutputCapability()&&!sourceId.isEmpty()&&!decoderClaimed){
            MediaItem item=player.getCurrentMediaItem();
            String epoch=io.github.huleixin.tingyu.RearNativeTrack.epoch();
            if(item!=null){
                // Do not change either transport to obtain analysis data.
                String unavailable=stageOutputUnavailable();
                StageProRuntime.mediaOutputCapability(item.mediaId,epoch,sourceId,unavailable);
                boolean profile=StageProRuntime.wantsPlaybackFeatures(item.mediaId,epoch,sourceId);
                boolean live=StageProRuntime.wantsPlaybackPulse(item.mediaId,epoch,sourceId);
                if(profile||live)next=new StageFeatureOwner(spectrum,item.mediaId,epoch,sourceId,unavailable,profile,live);
            }
        }
        if(java.util.Objects.equals(next,stageFeatureOwner))return;
        StageFeatureOwner previous=stageFeatureOwner;
        stageFeatureOwner=next;
        if(previous==null||next==null||previous.processor()!=next.processor()
                ||!previous.key().equals(next.key())||!previous.epoch().equals(next.epoch())
                ||!previous.lease().equals(next.lease())||!previous.unavailable().equals(next.unavailable())){
            resetStageShowStream();
        }
        if(previous!=null&&previous.processor()!=(next==null?null:next.processor()))
            previous.processor().setStageFeaturesObserver(null,null);
        if(next==null)return;
        StageFeatureOwner captured=next;
        if(!captured.unavailable().isEmpty()){
            captured.processor().setStageFeaturesObserver(null,null);
            if(captured.profile())
                StageProRuntime.mediaPlaybackFeaturesUnavailable(captured.key(),captured.epoch(),captured.lease(),captured.unavailable());
            return;
        }
        captured.processor().setTimedStageFeaturesObserver(captured.profile()?(result,generation)->{
            main.post(()->{
                if(!validStageCapture(captured,generation))return;
                StageProRuntime.offerPlaybackFeatures(captured.key(),captured.epoch(),captured.lease(),
                    result.bpm(),result.energy(),result.bpmConfidence(),result.low(),result.mid(),result.high(),
                    result.transientEnergy(),result.dynamicRange(),result.rhythmStability(),result.analysisMs());
            });
        }:null,captured.live()?(pulse,generation,observedAtMs)->{
            pendingStagePulse.set(new StagePulseDelivery(captured,generation,pulse,observedAtMs));
            scheduleStagePulseDelivery();
        }:null);
    }
    private String stageOutputUnavailable(){
        if(isBitPerfectBypassActive())return "usb_exclusive";
        // The custom USB-direct processor is not a Stage Pro tap, even with DSP enabled.
        io.github.huleixin.tingyu.playback.usb.AudioOutputManager.LivePipelineSnapshot output =
            io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(context).getSnapshot().getValue();
        if("usb_exclusive_dac".equals(output.getEffectiveRouteId()))return "usb_exclusive";
        if(output.getCompatibleChannelActive())return "compatible_output";
        return stageOffloadActive||player.isSleepingForOffload()?"offload":"";
    }
    private boolean validStageCapture(StageFeatureOwner captured,long generation){
        if(released||stageFeatureOwner!=captured||captured.processor().stageAnalysisGeneration()!=generation
                ||!sourceId.equals(captured.lease())||!captured.epoch().equals(io.github.huleixin.tingyu.RearNativeTrack.epoch())
                ||decoderClaimed)return false;
        MediaItem item=player.getCurrentMediaItem();
        return item!=null&&captured.key().equals(item.mediaId);
    }
    private void scheduleStagePulseDelivery(){
        if(!stagePulsePosted.compareAndSet(false,true))return;
        main.post(()->{
            try{
                StagePulseDelivery delivery=pendingStagePulse.getAndSet(null);
                if(delivery==null||delivery.time()<stagePlayingEdgeAt||SystemClock.elapsedRealtime()-delivery.time()>280
                        ||!validStageCapture(delivery.owner(),delivery.generation())||!player.isPlaying())return;
                if(mixer!=null&&mixer.overlapping()){resetStageShowStream();return;}
                StageFeatureOwner owner=delivery.owner();
                StagePcmFeatures.Pulse pulse=delivery.pulse();
                if(!StageProRuntime.wantsPlaybackPulse(owner.key(),owner.epoch(),owner.lease()))return;
                MediaItem item=player.getCurrentMediaItem();
                if(item==null)return;
                if(stageShowPcmGeneration!=delivery.generation()){
                    stageShow.discontinuity();
                    stageShowPcmGeneration=delivery.generation();
                }
                stageShow.bind(owner.key(),stageVersionFor(item.localConfiguration),player.getDuration());
                long observedPositionMs=player.getCurrentPosition();
                StageProShowTimeline.Event show=stageShow.observe(observedPositionMs,pulse.rms(),pulse.shortEnergy(),
                    pulse.longEnergy(),pulse.transientEnergy());
                StageProRuntime.offerPlaybackPulse(owner.key(),owner.epoch(),owner.lease(),pulse.rms(),pulse.low(),
                    pulse.mid(),pulse.high(),pulse.transientEnergy(),pulse.shortEnergy(),pulse.longEnergy(),show,
                    delivery.time(),observedPositionMs);
            }finally{
                stagePulsePosted.set(false);
                if(pendingStagePulse.get()!=null)scheduleStagePulseDelivery();
            }
        });
    }
    private final Handler main=new Handler(Looper.getMainLooper());
    private boolean stageOffloadActive;
    private final ExoPlayer.AudioOffloadListener stageOffloadListener=new ExoPlayer.AudioOffloadListener(){
        @Override public void onOffloadedPlayback(boolean offloaded){
            stageOffloadActive=offloaded;
            if(!released)applyStageFeaturePolicy();
        }
        @Override public void onSleepingForOffloadChanged(boolean sleeping){
            if(!released)applyStageFeaturePolicy();
        }
    };
    // A TV session only taps the current normal Media3 PCM deck, not the USB/direct path.
    private volatile io.github.huleixin.tingyu.cast.CastAvEncoder castEncoder;
    private boolean castLocalMuted;
    private long castAnchorPendingMs=-1;
    private ExoPlayer player;
    private NativeAudioDeck activeDeck;
    private Player.Listener engineListener;
    private int backgroundReadyChangeReason = -1;
    private NativeMixController mixer;
    private JSObject equalizerSettings=new JSObject();
    private double replayGain=1;
    private final Context context;
    private PlaybackSpectrumProcessor spectrum;
    private final NativeAudioOutputPolicy outputPolicy=new NativeAudioOutputPolicy();
    private final QueueSupervision supervision=new QueueSupervision();
    private boolean interactive=true;
    private Consumer<JSObject> listener;
    private boolean sleepStopped;
    private volatile String sourceId="";
    private String shuffleClockKey = "";
    private volatile boolean released=false;
    public boolean isReleased(){return released;}
    private volatile String songKey="";
    private volatile String songUri="";
    private MediaItem formatItem;
    private androidx.media3.common.Tracks sourceTracks;
    private final PowerManager.WakeLock handoffWake;
    private boolean endedHandoff;
    private boolean continuationExhausted;
    private String cancelledRecoveryAnchor = "";
    private String requestedNextFrom="";
    private long sequence,fadeGeneration,eventRevision;
    private final String engineSessionId=java.util.UUID.randomUUID().toString();
    private float volume=1;
    private boolean fade=true,analysisRequested;
    private boolean desiredPaused=true;
    private PlaybackException failure;
    private int networkRetries;
    private int urlRefreshRetries;
    private boolean urlRefreshInFlight;
    private long urlRefreshTicket;
    private int errorSkips;
    /** 连续跳过的坏歌数量：中间只要有一首真的播出声就清零，达到上限就停下来说清楚。 */
    private int consecutiveSkips;
    /** 整场会话累计跳过了多少首。 */
    private int skipCount;
    /** 429 / 鉴权失效之类的全局故障：同类请求暂停到这个时刻，期间不逐首判失效。 */
    private long globalSuspendUntil;
    private boolean rateLimitRetried;
    /** 队列里没有下一首时先让原生解析一首，成功后由这个标记补上跳转。 */
    private boolean skipPending;
    private String lastSkipReason="",lastSkipTarget="";
    private long retryGeneration;
    private static final long BUFFERING_STALL_TIMEOUT_MS=15_000L;
    private long bufferingStartedAt,bufferingStartPosMs;
    private String bufferingSongKey="",lastOutputCheckKey="";
    private final Runnable bufferingWatchdog=()->onBufferingStallTimeout();
    private final DecoderFallbackOffer decoderFallback=new DecoderFallbackOffer();
    private PlaybackException offeredDecoderFailure;
    private long decoderTicket;
    private boolean decoderClaimed;
    private long queueGeneration=-1;
    private int queueAccepted,queueRejected,queueStale,staleNudges;
    /**
     * 最近一次窗口同步对队列做了什么。
     *
     * 真机 1.3.50 的停播里，唯一能看出"下一首被删了"的线索是 `accepted=0 removed=1`
     * 这两个数字，而删掉的是哪一首、它是不是已经接管好的，报告里完全没有 ——
     * 于是只能靠猜。这几位把「谁被删、谁被保留、保留的是不是已接管项」固定下来。
     */
    private volatile int lastQueueRemoved,lastQueuePreserved,lastQueueAdded;
    private volatile String lastQueueDroppedAdopted="",lastQueueAddedFirst="";
    private volatile long lastQueueDiffAtMs;
    /** Last verdict the engine actually honoured; diagnostics only. */
    private volatile boolean allowSimultaneousPlayback=false;
    private volatile boolean pausedByCall=false;
    private android.media.AudioManager audioManager;
    private final android.media.AudioDeviceCallback audioDeviceCallback;
    private final Runnable stopAudioModeListener;
    private String lastVerdict="none";
    private long lastQueueAppliedAt;
    /**
     * Forensics for "the WebView stopped answering".
     *
     * Every command that crosses the bridge is proof the renderer ran at that instant, so the
     * age of the newest one is the only number that separates "JS is dead" from "JS answered
     * and the answer was wrong". It is sampled next to every queue ask so one report answers
     * the question without a second reproduction.
     */
    private long lastJsCommandAt=0L;
    private int jsCommands=0;
    private long jsSilentAtAsk=-1L;
    private final Runnable superviseTick=new Runnable(){public void run(){superviseQueue("tick");}};
    private final Runnable nativeRetryTick=()->superviseQueue("native-retry");
    private final PlaybackNetworkWait networkWait=new PlaybackNetworkWait();
    private final android.net.ConnectivityManager connectivity;
    private final android.net.ConnectivityManager.NetworkCallback networkCallback;
    private final boolean networkCallbackRegistered;
    private final Runnable networkWake=()->onPlaybackNetworkSignal();
    private PlaybackException networkFailure;
    // ---- 后台补词的有界重问 ----
    // 只在这首歌仍然是当前曲、且原生缓存里仍然没有它的时间轴时才再问一次；换歌/暂停即取消。
    // 两次（3s / 12s）足够覆盖「监听器正在重挂」和「联网取词慢」两种情况，也不构成重试风暴。
    private static final long[] LYRIC_RETRY_MS=LyricRetryPolicy.RETRY_DELAYS_MS;
    private int lyricRetryAttempt=0;
    private String lyricRetrySongKey="";
    private static final NativeListeningTracker listeningTracker=new NativeListeningTracker();
    private final Runnable lyricRetryTick=new Runnable(){public void run(){
        if(!LyricRetryPolicy.shouldAsk(lyricRetrySongKey,songKey,
            io.github.huleixin.tingyu.coloros.ColorOsLyricBridge.stateOf(songKey),lyricRetryAttempt))return;
        PlaybackDiagnostics.note("lyric-request",new JSObject()
            .put("song",PlaybackDiagnostics.anonKey(songKey)).put("state","pending")
            .put("retry",lyricRetryAttempt+1)
            .put("jsSilentMs",lastJsCommandAt==0L?-1L:SystemClock.elapsedRealtime()-lastJsCommandAt));
        emit("lyric-request",false);
        lyricRetryAttempt++;
        long next=LyricRetryPolicy.delayFor(lyricRetryAttempt);
        if(next>0L)main.postDelayed(this,next);
    }};
    private void scheduleLyricRetry(String key){
        main.removeCallbacks(lyricRetryTick);
        lyricRetrySongKey=key==null?"":key;
        lyricRetryAttempt=0;
        if(!lyricRetrySongKey.isEmpty())main.postDelayed(lyricRetryTick,LYRIC_RETRY_MS[0]);
    }

    private final Runnable heartbeat=new Runnable(){public void run(){if(!sourceId.isEmpty()){
        listeningTracker.onTick(player.isPlaying(),SystemClock.elapsedRealtime(),System.currentTimeMillis());
        emit("clock",false);
        // 背屏的时钟权威：1 s 一次把 Media3 的真实位置与时长灌进去。
        // 只有两个 volatile 写入，不取词、不连带、不写诊断 —— 它替代的是「背屏靠
        // 上一次快照外推」这个旧行为（外推在暂停/追帧/切后台后必然偏）。
        syncRearTrack();
        if(needsClock())main.postDelayed(this,1000);
    }}};
    /** Media3 事实 → {@link io.github.huleixin.tingyu.RearNativeTrack}（背屏唯一的时钟权威）。 */
    private void syncRearTrack(){
        try{
            if(sourceId.isEmpty()||decoderClaimed)return;
            MediaItem rearItem=player.getCurrentMediaItem();
            if(rearItem==null)return;
            JSObject rearTag=rearItem.localConfiguration!=null&&rearItem.localConfiguration.tag instanceof JSObject
                ?(JSObject)rearItem.localConfiguration.tag:null;
            io.github.huleixin.tingyu.RearNativeTrack.bindNative(sourceId,rearItem.mediaId,rearTag);
            boolean rearPlaying=player.isPlaying();
            io.github.huleixin.tingyu.RearNativeTrack.onPlayback(rearPlaying,Math.max(0L,player.getCurrentPosition()),player.getPlaybackParameters().speed);
            StageProRuntime.mediaTrack(context,rearItem.mediaId,io.github.huleixin.tingyu.RearNativeTrack.epoch(),
                sourceId,rearTag,rearPlaying,stageVersionFor(rearItem.localConfiguration));
            applyStageFeaturePolicy();
            io.github.huleixin.tingyu.RearNativeTrack.onDuration(player.getDuration());
        }catch(Throwable ignored){
            // 背屏时钟同步失败绝不能影响播放。
        }
    }
    private NativeAudioEngine(Context context){
        this.context=context;
        QualityPreference.initialize(context);
        listeningTracker.attachContext(context, new NativeListeningTracker.Listener() {
            @Override
            public void onSessionFinalized(NativeListeningTracker.SessionSnapshot snapshot) {
                main.post(() -> {
                    io.github.huleixin.tingyu.telemetry.TelemetryManager.getInstance(context)
                        .onListeningProgress(
                            listeningTracker.snapshotDailyEffectiveSeconds(),
                            listeningTracker.snapshotDailyValidPlays(),
                            true
                        );
                    if (listener != null && !sourceId.isEmpty()) {
                        JSObject event = new JSObject();
                        event.put("type", "listening-session");
                        event.put("sourceId", sourceId);
                        event.put("session", snapshot.toJson());
                        listener.accept(event);
                    }
                });
            }

            @Override
            public void onDailyTotalsChanged(java.util.Map<String, Long> dailySeconds, java.util.Map<String, Long> dailyValidPlays, boolean flushNow) {
                main.post(() -> io.github.huleixin.tingyu.telemetry.TelemetryManager.getInstance(context)
                    .onListeningProgress(dailySeconds, dailyValidPlays, flushNow));
            }
        });
        PlaybackTestDiagnostics.note("engine-create-start",new JSObject());
        PlaybackDiagnostics.initialize(context);
        android.media.AudioManager audioManager=(android.media.AudioManager)context.getSystemService(Context.AUDIO_SERVICE);
        this.audioManager=audioManager;
        connectivity=(android.net.ConnectivityManager)context.getSystemService(Context.CONNECTIVITY_SERVICE);
        networkCallback=new android.net.ConnectivityManager.NetworkCallback(){
            @Override public void onCapabilitiesChanged(android.net.Network network,android.net.NetworkCapabilities capabilities){
                if(capabilities.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED))
                    main.post(()->onPlaybackNetworkSignal());
            }
        };
        boolean networkRegistered=false;
        if(connectivity!=null){
            try{connectivity.registerDefaultNetworkCallback(networkCallback);networkRegistered=true;}
            catch(RuntimeException ignored){}
        }
        networkCallbackRegistered=networkRegistered;
        if(audioManager!=null&&android.os.Build.VERSION.SDK_INT>=android.os.Build.VERSION_CODES.S){
            android.media.AudioManager.OnModeChangedListener listener=this::handleAudioModeChanged;
            audioManager.addOnModeChangedListener(main::post,listener);
            stopAudioModeListener=()->audioManager.removeOnModeChangedListener(listener);
        }else stopAudioModeListener=()->{};
        audioDeviceCallback=new android.media.AudioDeviceCallback(){
            private JSObject describe(android.media.AudioDeviceInfo[] devices){
                JSObject value=new JSObject();
                for(int i=0;i<Math.min(8,devices.length);i++)value.put("type"+i,devices[i].getType());
                return value;
            }
            @Override public void onAudioDevicesAdded(android.media.AudioDeviceInfo[] added){
                PlaybackDiagnostics.note("audio-devices-added",describe(added));
                if(listener!=null){
                    JSObject event=new JSObject();
                    event.put("type","dolby-capabilities-changed");
                    event.put("sourceId",sourceId);
                    event.put("dolby",DolbyAudioCapabilities.inspect(context).toJson());
                    listener.accept(event);
                }
            }
            @Override public void onAudioDevicesRemoved(android.media.AudioDeviceInfo[] removed){
                PlaybackDiagnostics.note("audio-devices-removed",describe(removed));
                if(listener!=null){
                    JSObject event=new JSObject();
                    event.put("type","dolby-capabilities-changed");
                    event.put("sourceId",sourceId);
                    event.put("dolby",DolbyAudioCapabilities.inspect(context).toJson());
                    listener.accept(event);
                }
                for(android.media.AudioDeviceInfo device:removed){
                    if(privateMediaDevice(device.getType())){
                        cancelCallResumeAfterRouteLoss();
                        return;
                    }
                }
            }
        };
        if(audioManager!=null)audioManager.registerAudioDeviceCallback(audioDeviceCallback,main);
        PowerManager power=(PowerManager)context.getSystemService(Context.POWER_SERVICE);
        handoffWake=power==null?null:power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"Tingyu:TrackHandoff");
        if(handoffWake!=null)handoffWake.setReferenceCounted(false);
        this.allowSimultaneousPlayback=defaultAllowSimultaneous;
        io.github.huleixin.tingyu.playback.usb.AudioOutputManager usbMgr=io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(context);
        activeDeck=new NativeAudioDeck(context,!allowSimultaneousPlayback,true,this::emitSpectrum);
        player=activeDeck.player;spectrum=activeDeck.spectrum;
        usbMgr.setOnDetachPauseRequired(()->{
            main.post(()->{
                if(!released&&!sourceId.isEmpty()&&!desiredPaused){
                    transport("pause",true);
                    PlaybackDiagnostics.note("usb-detach-pause",new JSObject().put("song",PlaybackDiagnostics.anonKey(songKey)));
                }
            });
            return kotlin.Unit.INSTANCE;
        });
        usbMgr.setOnOutputConfigChanged(bypass->{
            main.post(()->{
                if(released)return;
                if(activeDeck!=null){
                    activeDeck.processing.setBitPerfectBypass(false);
                    activeDeck.usbProcessing.setBitPerfectBypass(bypass);
                }
                if(bypass&&mixer!=null&&mixer.overlapping()){
                    mixer.cancel();
                }
                if(player!=null&&(mixer==null||!mixer.overlapping())){
                    player.setVolume(bypass?1.0f:volume);
                }
                applyStageFeaturePolicy();
                refreshUsbPipelineTelemetry();
                emit("audio-spec",false);
            });
            return kotlin.Unit.INSTANCE;
        });
        io.github.huleixin.tingyu.diagnostics.DiagnosticLog.event(
            "playback", "info", "media3-engine-created", null);
        engineListener=new Player.Listener(){
            @Override public void onTimelineChanged(androidx.media3.common.Timeline timeline,int reason){
                if(castEncoder!=null){String error=castIncompatibility();if(error!=null){player.pause();castEncoder.fail(error);}}
            }
            @Override public void onTracksChanged(androidx.media3.common.Tracks tracks){
                // 音轨规格变化（换歌 / 换质 / 解码器切换）立刻把最新快照递给 JS：
                // 上一首歌的规格不允许残留到下一首的标签上。
                formatItem=player.getCurrentMediaItem();sourceTracks=tracks;
                // Media3 can report READY and advance an audio-only item's clock even
                // when every audio track is unsupported (e.g. ALAC without a decoder).
                // Do not infer silence from PCM amplitudes: intentional silence is valid.
                if(!decoderClaimed&&formatItem!=null&&!sourceId.isEmpty()
                        && UnsupportedAudioSelection.knownUnplayable(tracks)) {
                    MediaItem item=formatItem;
                    String owner=sourceId;
                    long ticket=retryGeneration;
                    main.post(()->{
                        if(decoderClaimed||failure!=null||offeredDecoderFailure!=null||!owner.equals(sourceId)
                                ||ticket!=retryGeneration||item!=player.getCurrentMediaItem()
                                ||!UnsupportedAudioSelection.knownUnplayable(player.getCurrentTracks()))return;
                        player.pause();
                        engineListener.onPlayerError(new PlaybackException("No supported audio track",null,
                            PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED));
                    });
                }
                refreshUsbPipelineTelemetry();
                if(decoderClaimed||sourceId.isEmpty())return;
                emit("audio-spec",false);
            }
            @Override public void onPlaybackParametersChanged(androidx.media3.common.PlaybackParameters parameters){
                syncRearTrack(); emit("clock",false);
                io.github.huleixin.tingyu.FoliaPlaybackService.nativePlaybackChanged(true);
            }
            @Override public void onMediaItemTransition(MediaItem item,int reason){
                if(decoderClaimed)return;
                if(sourceId.isEmpty()||item==null||item.localConfiguration==null||!(item.localConfiguration.tag instanceof JSObject))return;
                JSObject queued=(JSObject)item.localConfiguration.tag;
                if(!songKey.equals(item.mediaId))resetTrackRecovery();
                songKey=item.mediaId;songUri=item.localConfiguration.uri.toString();
                if(castEncoder!=null){
                    String castError=castIncompatibility();if(castError!=null){player.pause();castEncoder.fail(castError);}
                    else io.github.huleixin.tingyu.cast.TvCastController.onNativeDiscontinuity();
                }
                endedHandoff=false;continuationExhausted=false;cancelledRecoveryAnchor="";requestedNextFrom="";staleNudges=0;
                cancelBufferingWatchdog();lastOutputCheckKey="";
                boolean forceNewSession = reason == Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT
                    || reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO;
                listeningTracker.onTrackTransition(player.isPlaying(),SystemClock.elapsedRealtime(),System.currentTimeMillis(),currentListeningMeta(item),forceNewSession);
                double rawReplay=queued.optDouble("replayGain",1);
                replayGain=(!Double.isFinite(rawReplay)||rawReplay<=0)?1.0:rawReplay;
                boolean bitPerfectNow=isBitPerfectBypassActive();
                activeDeck.processing.setBitPerfectBypass(false);
                activeDeck.usbProcessing.setBitPerfectBypass(bitPerfectNow);
                activeDeck.processing.configure(equalizerSettings,replayGain);
                if(bitPerfectNow&&player.getVolume()<0.999f){
                    player.setVolume(1.0f);
                }else if(!bitPerfectNow&&(mixer==null||!mixer.overlapping())&&volume>0.001f&&player.getVolume()<=0.001f){
                    player.setVolume(volume);
                    PlaybackDiagnostics.note("volume-restored",new JSObject().put("where","media-transition")
                        .put("song",PlaybackDiagnostics.anonKey(songKey)).put("volume",volume));
                }
                NativePlaylist.Position committed = mediaSubmittedPosition;
                mediaSubmittedPosition = null;
                if (NativePlaylist.get().observeCurrent(songKey, reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO,
                        committed != null && committed.backwards && committed.track.songKey.equals(songKey), committed)) {
                    PlaybackSessionPersistence recovery = PlaybackSessionPersistence.get(context);
                    org.json.JSONArray order = NativePlaylist.get().orderKeys();
                    boolean loop = NativePlaylist.get().loopAll();
                    String anchor = songKey;
                    recovery.io.execute(() -> { try { recovery.store.nativeOrder(order, "shuffle", loop, anchor); }
                        catch (Exception error) { PlaybackSessionPersistence.note("save-failed", ""); } });
                }
                if(reason==Player.MEDIA_ITEM_TRANSITION_REASON_AUTO)applyOutputPolicy(true);
                // 歌词按**真实的 MediaItem id** 取，且先钉住当前曲、再保护下一首：换歌这一刻
                // 缓存里的「下一首」若被预置淘汰掉，灵动岛就会空到下一次换歌。
                int aheadIndex=player.getNextMediaItemIndex();
                String aheadKey=aheadIndex<0||aheadIndex>=player.getMediaItemCount()?null:player.getMediaItemAt(aheadIndex).mediaId;
                io.github.huleixin.tingyu.coloros.ColorOsLyricBridge.protectAhead(aheadKey);
                // 四层证据的第一层：这首歌在原生缓存里到底有没有、有多少条、上次写入多久之前。
                // 没有这一行，「灵动岛空着」分不清是没取到、没构建、没发布，还是发布了没人消费。
                PlaybackDiagnostics.note("lyric-lookup",new JSObject()
                    .put("song",PlaybackDiagnostics.anonKey(songKey))
                    .put("mediaItemId",PlaybackDiagnostics.anonKey(songKey))
                    .put("state",io.github.huleixin.tingyu.coloros.ColorOsLyricBridge.stateOf(songKey))
                    .put("cached",io.github.huleixin.tingyu.coloros.ColorOsLyricBridge.cachedCount())
                    .put("lastPublishAgeMs",io.github.huleixin.tingyu.coloros.ColorOsLyricBridge.lastPublishAgeMs())
                    .put("takeover",((JSObject)item.localConfiguration.tag).optBoolean("nativeContinuation",false))
                    .put("index",player.getCurrentMediaItemIndex()).put("ahead",aheadKey==null?"":PlaybackDiagnostics.anonKey(aheadKey)));
                io.github.huleixin.tingyu.FoliaPlaybackService.publishQueuedTrack(context,queued,player.getPlayWhenReady());
                // 背屏的「当前歌曲」权威来源与上面同源：真实的 MediaItem id + 队列 tag。
                // 换曲即递增 epoch，背屏据此丢弃上一首的时间轴，不再外推旧歌。
                if(!sourceId.isEmpty()&&!decoderClaimed){
                    if(reason==Player.MEDIA_ITEM_TRANSITION_REASON_REPEAT||reason==Player.MEDIA_ITEM_TRANSITION_REASON_AUTO&&songKey.equals(io.github.huleixin.tingyu.RearNativeTrack.songKey()))io.github.huleixin.tingyu.RearNativeTrack.repeatNative(sourceId,songKey,queued);
                    else io.github.huleixin.tingyu.RearNativeTrack.bindNative(sourceId,songKey,queued);
                }
                io.github.huleixin.tingyu.RearNativeTrack.onDuration(durationMsFor(songKey));
                io.github.huleixin.tingyu.RearNativeTrack.onPlayback(player.getPlayWhenReady()&&player.isPlaying(),
                    Math.max(0L,player.getCurrentPosition()));
                // The first link of the rear lyric chain, written to the same trace as the rear
                // renderer's own report: without it there is no way to tell whether a stuck line
                // was Media3 not switching, a lyric not arriving, or the renderer not applying it.
                io.github.huleixin.tingyu.RearLyricsTrace.record(context,"media3-track",
                    "song="+PlaybackDiagnostics.anonKey(io.github.huleixin.tingyu.RearNativeTrack.songKey())
                    +", epoch="+io.github.huleixin.tingyu.RearNativeTrack.epoch()
                    +", title="+queued.optString("title","")
                    +", index="+player.getCurrentMediaItemIndex()
                    +", playing="+(player.getPlayWhenReady()&&player.isPlaying()));
                // 原生自己在后台把歌词和封面补齐：身份取真实的当前 MediaItem，顺序取 Media3 的真实队列
                // （随机播放也已经是洗好的顺序）。这一步不依赖 Activity、不依赖 WebView。
                scheduleSongInfo(item);
                // A background auto-advance into a track whose timeline was never primed leaves
                // the island empty. Ask the WebView for it now (it answers whenever it does run);
                // the player itself keeps going either way.
                if("pending".equals(io.github.huleixin.tingyu.coloros.ColorOsLyricBridge.stateOf(songKey))){
                    // The island goes blank at exactly this boundary when nothing is primed. It was
                    // never recorded before, so "lyrics vanished" had no native trace at all.
                    PlaybackDiagnostics.note("lyric-request",new JSObject()
                        .put("song",PlaybackDiagnostics.anonKey(songKey))
                        .put("state","pending").put("index",player.getCurrentMediaItemIndex())
                        .put("jsSilentMs",lastJsCommandAt==0L?-1L:SystemClock.elapsedRealtime()-lastJsCommandAt));
                    emit("lyric-request",false);
                    // 一次询问可能落空（监听器正好在重挂、或 JS 正在重载），也可能这首歌的
                    // 词本来就要联网取几十秒。有界地再问一两次，换歌即取消 —— 不重试的话，
                    // 第一次没答上就等于整首没词，只能等用户打开 App。
                    scheduleLyricRetry(songKey);
                }else{
                    main.removeCallbacks(lyricRetryTick);
                }
                PlaybackDiagnostics.note("queue-transition",new JSObject().put("reason",reason)
                    .put("song",PlaybackDiagnostics.anonKey(songKey)).put("index",player.getCurrentMediaItemIndex())
                    .put("items",player.getMediaItemCount()).put("remaining",Math.max(0,player.getMediaItemCount()-player.getCurrentMediaItemIndex()-1)));
                emit("queue-transition",true);
                // Low-water check on the boundary: asking here gives JS the whole next track's
                // duration to answer, instead of only the seconds after the queue has drained.
                superviseQueue("transition");
            }
            @Override public void onIsPlayingChanged(boolean isPlaying){
                stagePlayingEdgeAt=SystemClock.elapsedRealtime();
                pendingStagePulse.set(null);
                if(!decoderClaimed)StageProRuntime.mediaPlaying(songKey,isPlaying);
                // Only real audible playback proves the current item is healthy; a skip that
                // immediately fails again keeps its budget.
                if(isPlaying)errorSkips=0;
                if(isPlaying&&linkRecoveryAwaitingPlayback&&linkRecovery!=null&&linkRecoveryKey.equals(songKey)){
                    linkRecoveryAwaitingPlayback=false;linkRecoveryStarted=0L;
                    PlaybackDiagnostics.note("link-recovery-result",new JSObject().put("song",PlaybackDiagnostics.anonKey(songKey))
                        .put("quality",linkRecovery.current()).put("attempts",linkRecovery.attempts()).put("result","playing"));
                }
                // 真的播出声 = 这首歌没问题：连续跳过的计数在这里清零，
                // 否则一份开头坏几首的歌单会在后面被误判成"全是坏歌"。
                if(isPlaying){
                    if (mediaAwaitingAudioKey.equals(songKey)) { mediaControlNote("playing", "audio-started", songKey); mediaAwaitingAudioKey = ""; }
                    consecutiveSkips=0;
                    BackgroundContinuation.get().notePlaybackStarted();
                }
                listeningTracker.onTrackOrPlayState(isPlaying,SystemClock.elapsedRealtime(),System.currentTimeMillis(),currentListeningMeta(player.getCurrentMediaItem()));
                // Backscreen clock authority: the WebView that used to feed it is frozen in the
                // background, so playing state and position must also be readable natively.
                syncRearTrack();
            }
            @Override public void onPlayWhenReadyChanged(boolean playWhenReady,int reason){
                backgroundReadyChangeReason = reason;
                if(!playWhenReady&&mixer!=null)mixer.cancel();
                if(!playWhenReady&&reason==Player.PLAY_WHEN_READY_CHANGE_REASON_END_OF_MEDIA_ITEM)SleepTimerController.get(context).boundary();
                // The reason field distinguishes user pause from focus loss / noisy output /
                // remote commands; this is the difference between "user stopped it" and
                // "the system stopped it" in a post-mortem.
                PlaybackDiagnostics.note("play-when-ready",new JSObject().put("playWhenReady",playWhenReady)
                    .put("reason",reason).put("suppression",player.getPlaybackSuppressionReason())
                    .put("desiredPaused",desiredPaused)
                    .put("interruption",!playWhenReady&&reason==Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_BECOMING_NOISY
                        ?"private-output-lost":!playWhenReady&&reason==Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS?"focus-lost":"")
                    .put("song",PlaybackDiagnostics.anonKey(songKey)));
                String pauseReasonSource=!playWhenReady?(
                    reason==Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_BECOMING_NOISY?"noisy_output":
                    reason==Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS?"focus_loss":
                    reason==Player.PLAY_WHEN_READY_CHANGE_REASON_END_OF_MEDIA_ITEM?"end_of_item":
                    reason==Player.PLAY_WHEN_READY_CHANGE_REASON_REMOTE?"remote_pause":"user_or_bridge_pause"
                ):"play_ready";
                io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(context).notePlayerState(
                    player.getPlaybackState(),playWhenReady,reason,player.getPlaybackSuppressionReason(),pauseReasonSource);
                if(!playWhenReady&&(reason==Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_FOCUS_LOSS
                        ||reason==Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_BECOMING_NOISY)){
                    retryGeneration++;
                    main.removeCallbacks(nativeRetryTick);
                    resetNetworkWait();
                    BackgroundContinuation.get().cancel();
                }
                io.github.huleixin.tingyu.RearNativeTrack.onPlayback(playWhenReady&&player.isPlaying(),
                    player.getCurrentPosition());
            }
            @Override public void onPlaybackSuppressionReasonChanged(int reason){
                PlaybackDiagnostics.note("suppression",new JSObject().put("reason",reason)
                    .put("playing",player.isPlaying()).put("song",PlaybackDiagnostics.anonKey(songKey)));
                if(reason==Player.PLAYBACK_SUPPRESSION_REASON_NONE&&player.getPlayWhenReady()&&!desiredPaused&&!sourceId.isEmpty()){
                    activeDeck.configureFocus(!allowSimultaneousPlayback,true);
                    player.setVolume(targetPlayerVolume());
                }
                syncRearTrack();
                io.github.huleixin.tingyu.FoliaPlaybackService.nativePlaybackChanged(true);
            }
            @Override public void onEvents(Player p,Player.Events events){
                if(mixer!=null)mixer.wake();
                if(!events.containsAny(Player.EVENT_PLAYBACK_STATE_CHANGED,Player.EVENT_IS_PLAYING_CHANGED,Player.EVENT_PLAY_WHEN_READY_CHANGED,Player.EVENT_PLAYER_ERROR,Player.EVENT_TIMELINE_CHANGED,Player.EVENT_POSITION_DISCONTINUITY))return;
                // Media3 releases its normal wake lock at EOF. Protect only the bounded async
                // queue/source handoff; hidden WebView animations remain stopped.
                if(p.getPlaybackState()==Player.STATE_ENDED){
                    listeningTracker.onEndedOrStopped(SystemClock.elapsedRealtime(),System.currentTimeMillis());
                }
                if(p.getPlaybackState()==Player.STATE_ENDED&&SleepTimerController.get(context).waiting())SleepTimerController.get(context).boundary();
                boolean draining=p.getPlaybackState()==Player.STATE_ENDED&&!desiredPaused()&&!sourceId.isEmpty()&&!endedHandoff;
                if(draining){
                    endedHandoff=true;if(handoffWake!=null)handoffWake.acquire(20_000L);
                }
                if(p.isPlaying()||p.getPlayerError()!=null)releaseHandoff();
                boolean drained=p.getPlaybackState()==Player.STATE_ENDED&&p.getNextMediaItemIndex()<0;
                if(drained&&draining)
                    // The playlist drained with no queued successor. Whether this is a real end or
                    // a late refill decides the whole long-session question, so the flag is part
                    // of the same record.
                    PlaybackDiagnostics.note("queue-exhausted",new JSObject()
                        .put("song",PlaybackDiagnostics.anonKey(songKey)).put("positionMs",Math.max(0,p.getCurrentPosition()))
                        .put("index",p.getCurrentMediaItemIndex()).put("items",p.getMediaItemCount()).put("remaining",0)
                        .put("playWhenReady",p.getPlayWhenReady()).put("suppression",p.getPlaybackSuppressionReason())
                        .put("continues",supervision.continues()));
                // 原生接管的那一首是否**真的播起来了**：解析成功 ≠ 播放成功。
                // 这里记的是 Media3 自己的事实：进入 READY、以及播到结尾（位置等于时长）。
                noteNativeContinuationProgress(p,drained);
                // Decide before the state is published: a drained window with playlist left is a
                // gap to bridge, not a finished session, and the session layer reports it as such.
                // 换歌瞬间 Media3 常常还没解析出容器时长（TIME_UNSET），RearNativeTrack 只能
                // 记到 0；READY 之后真实时长到达时必须补一次，否则背屏整首的进度条与
                // 「位置不超过时长」的钳制都基于一个错误的 0。
                if (p.getPlaybackState() == Player.STATE_READY && !mediaExpectedKey.isEmpty() && mediaExpectedKey.equals(songKey)) {
                    mediaControlNote("ready", "decoder-ready", mediaExpectedKey);
                    mediaAwaitingAudioKey = mediaExpectedKey;
                    mediaExpectedKey = "";
                }
                if(p.getPlaybackState()==Player.STATE_READY){
                    syncRearTrack();
                    checkPlaybackOutput(p);
                }
                io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(context).notePlayerState(
                    p.getPlaybackState(),
                    p.getPlayWhenReady(),
                    backgroundReadyChangeReason,
                    p.getPlaybackSuppressionReason(),
                    (p.getPlaybackState()==Player.STATE_BUFFERING&&p.getPlayWhenReady()&&!desiredPaused())
                        ?"transient_buffering":(p.isPlaying()?"playing":(desiredPaused()?"user_or_bridge_pause":"state_transition")));
                if(p.getPlaybackState()==Player.STATE_BUFFERING&&p.getPlayWhenReady()&&!desiredPaused()
                        &&p.getPlaybackSuppressionReason()==Player.PLAYBACK_SUPPRESSION_REASON_NONE&&!sourceId.isEmpty()){
                    armBufferingWatchdog();
                }else{
                    cancelBufferingWatchdog();
                }
                // 缓冲事实喂给身份登记处：极简页据此区分「歌名已换、声音未响」与「正常播放」，
                // 不再把 STATE_BUFFERING 里的新歌当成已经出声。
                io.github.huleixin.tingyu.RearNativeTrack.onBuffering(p.getPlaybackState()==Player.STATE_BUFFERING);
                if(drained||p.getPlaybackState()==Player.STATE_READY)superviseQueue(drained?"drained":"events");
                if(!p.getPlayWhenReady()||p.getPlaybackState()==Player.STATE_ENDED)applyOutputPolicy(true);
                emit("state",false);main.removeCallbacks(heartbeat);if(needsClock())main.postDelayed(heartbeat,1000);
            }
            @Override public void onPlayerError(PlaybackException error){
                cancelBufferingWatchdog();
                if (mediaExpectedKey.equals(songKey) || mediaAwaitingAudioKey.equals(songKey)) {
                    mediaControlNote("failed", "decoder-error-" + error.errorCode, songKey);
                    mediaExpectedKey = ""; mediaAwaitingAudioKey = "";
                }
                PlaybackTestDiagnostics.error("player-error",error);
                int httpStatus=httpStatusOf(error);
                // 失败定位（不含任何凭据/完整 URL）：真实状态码、音频服务器域名、音质档、
                // 失败阶段（InvalidResponseCodeException 只在 open 阶段抛 → URL 打开被拒；
                // 否则是读数据阶段）、是否伴随重定向头。
                String phase=httpStatus>0?"url-open":"read-or-unknown";
                Uri currentUri=player.getCurrentMediaItem()==null||player.getCurrentMediaItem().localConfiguration==null
                    ?null:player.getCurrentMediaItem().localConfiguration.uri;
                // 代理诊断三件套：是否经本地代理（host=127.0.0.1）、代理标注的真实上游状态码、
                // 地址从落地到被拒存活了多久（tag.adoptedAt）。有了它们，「后台 502」才能
                // 区分是代理转发形态被上游拒、还是地址真的过期。
                Object tagObject=currentUri==null?null:player.getCurrentMediaItem().localConfiguration.tag;
                com.getcapacitor.JSObject tagMeta=tagObject instanceof com.getcapacitor.JSObject
                    ?(com.getcapacitor.JSObject)tagObject:null;
                boolean proxied=currentUri!=null&&"127.0.0.1".equals(String.valueOf(currentUri.getHost()));
                long adoptedAt=tagMeta==null?0L:(long)tagMeta.optDouble("adoptedAt",0L);
                long posMs=Math.max(0L,player.getCurrentPosition());
                long urlAgeMs=adoptedAt>0?SystemClock.elapsedRealtime()-adoptedAt:-1L;
                int upstreamStatus=upstreamStatusOf(error);
                PlaybackExceptionDetails.Details errDetails=PlaybackExceptionDetails.describe(error);
                io.github.huleixin.tingyu.playback.usb.AudioOutputManager.LivePipelineSnapshot usbSnap=null;
                try{
                    usbSnap=io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(context).getSnapshot().getValue();
                }catch(Exception ignored){}
                JSObject errorEvent=new JSObject().put("code",error.errorCode)
                    .put("name",error.getErrorCodeName()).put("song",PlaybackDiagnostics.anonKey(songKey))
                    .put("positionMs",posMs)
                    .put("index",player.getCurrentMediaItemIndex()).put("items",player.getMediaItemCount())
                    .put("remaining",Math.max(0,player.getMediaItemCount()-player.getCurrentMediaItemIndex()-1))
                    .put("retries",networkRetries)
                    .put("httpStatus",httpStatus>0?httpStatus:"?")
                    .put("host",currentUri==null?"":String.valueOf(currentUri.getHost()))
                    .put("qualityPrefix",currentUri==null?"":io.github.huleixin.tingyu.resolver.QqResolver.prefixFromFilename(String.valueOf(currentUri.getLastPathSegment())))
                    .put("phase",phase)
                    .put("redirectSeen",redirectSeen(error))
                    .put("proxied",proxied)
                    .put("upstreamStatus",upstreamStatus)
                    .put("urlAgeMs",urlAgeMs)
                    .put("playerSessionId",engineSessionId)
                    .put("trackGen",retryGeneration)
                    .put("exClass",errDetails.exceptionClass)
                    .put("exMsg",errDetails.message)
                    .put("failingCheck",errDetails.failingCheck)
                    .put("causes",errDetails.causeChain)
                    .put("stackTop",errDetails.stackTop);
                if(!errDetails.renderer.isEmpty())errorEvent.put("renderer",errDetails.renderer);
                if(!errDetails.rendererFormat.isEmpty())errorEvent.put("rendererFmt",errDetails.rendererFormat);
                if(usbSnap!=null){
                    errorEvent.put("usbMode",usbSnap.getOutputMode().getId())
                        .put("usbRoute",usbSnap.getEffectiveRouteId())
                        .put("usbClaimed",usbSnap.getInterfaceClaimed())
                        .put("usbBitPerfect",usbSnap.getBitPerfectActive());
                }
                PlaybackDiagnostics.note("player-error",errorEvent);
                boolean usbRelevantError=error.errorCode==PlaybackException.ERROR_CODE_FAILED_RUNTIME_CHECK
                    ||error.errorCode==PlaybackException.ERROR_CODE_AUDIO_TRACK_INIT_FAILED
                    ||error.errorCode==PlaybackException.ERROR_CODE_AUDIO_TRACK_WRITE_FAILED
                    ||errDetails.causeChain.contains("BufferUnderflowException")
                    ||errDetails.stackTop.contains("AudioSink")
                    ||errDetails.stackTop.contains("PcmAudioUtil")
                    ||(usbSnap!=null&&usbSnap.getOutputMode()==io.github.huleixin.tingyu.playback.usb.AudioOutputManager.OutputMode.USB_EXCLUSIVE);
                if(usbRelevantError){
                    java.util.Map<String,Object> usbFields=new java.util.LinkedHashMap<>();
                    usbFields.put("code",error.errorCode);
                    usbFields.put("name",error.getErrorCodeName());
                    usbFields.put("song",PlaybackDiagnostics.anonKey(songKey));
                    usbFields.put("posMs",posMs);
                    usbFields.put("retries",networkRetries);
                    usbFields.put("playerSessionId",engineSessionId);
                    usbFields.put("trackGen",retryGeneration);
                    usbFields.put("exClass",errDetails.exceptionClass);
                    usbFields.put("failingCheck",errDetails.failingCheck);
                    usbFields.put("causes",errDetails.causeChain);
                    usbFields.put("stackTop",errDetails.stackTop);
                    if(!errDetails.renderer.isEmpty())usbFields.put("renderer",errDetails.renderer);
                    if(!errDetails.rendererFormat.isEmpty())usbFields.put("rendererFmt",errDetails.rendererFormat);
                    if(usbSnap!=null){
                        usbFields.put("usbMode",usbSnap.getOutputMode().getId());
                        usbFields.put("usbRoute",usbSnap.getEffectiveRouteId());
                        usbFields.put("claimed",usbSnap.getInterfaceClaimed());
                        usbFields.put("bitPerfect",usbSnap.getBitPerfectActive());
                    }
                    io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                        "player_error","ERROR",
                        "Media3 code="+error.errorCode+" "+errDetails.failingCheck,
                        usbFields);
                }
                if(desiredPaused())return;
                if(waitForPlaybackNetwork(error))return;
                if(recoverCachedAudio(error))return;
                int effectiveStatus=upstreamStatus>0?upstreamStatus:httpStatus;
                if(LinkRecoveryPlan.matches(error.errorCode,effectiveStatus)){
                    if(recoverExpiredLink(error,effectiveStatus))return;
                    // A permitted backup may also return 404. Do not re-enter the old
                    // global-preference refresh path once this item's ladder was exhausted.
                    if(linkRecovery!=null&&linkRecoveryKey.equals(songKey)&&linkRecovery.exhausted()){
                        if(!handleUnplayableError(error))terminalPlaybackError(error,"link-recovery-exhausted");
                        return;
                    }
                }
                if(UrlRefreshPolicy.shouldRefreshUrl(error.errorCode,httpStatus,upstreamStatus,proxied,urlAgeMs,posMs,networkRetries,urlRefreshRetries,desiredPaused(),urlRefreshInFlight)){
                    long generation=++retryGeneration;
                    if(refreshCurrentItemBeforeRetry(songKey,generation,sourceId,posMs,error))return;
                }
                if(!desiredPaused&&NativeRetryPolicy.canRetry(error.errorCode,networkRetries)){
                    int attempt=++networkRetries;String token=sourceId;long generation=++retryGeneration;
                    PlaybackTestDiagnostics.note("network-retry",new JSObject().put("attempt",attempt).put("code",error.errorCode));
                    main.postDelayed(()->{if(generation!=retryGeneration||!sourceId.equals(token)||desiredPaused())return;
                        if(!waitForPlaybackNetwork(error)){failure=null;player.prepare();player.play();}},attempt==1?1_000L:4_000L);
                    return;
                }
                // A dead/expired URL for one queued item must not end the session: the next
                // resolved items are already in the native playlist, and in the background the
                // WebView may never run its own failure handling. Skip natively, bounded, so a
                // playlist of broken sources still surfaces an error instead of spinning-
                // 规则集中在 PlaybackSkipPolicy（纯逻辑、已单测）：用户主动暂停不算故障、
                // 429 与鉴权失效全局暂停、单曲循环不替用户跳、连续跳过有上限。
                if(listener!=null&&!desiredPaused&&DecoderFallbackOffer.decoderError(error.errorCode)){
                    final String output=sourceId,key=songKey;final long ticket=++retryGeneration;
                    offeredDecoderFailure=error;decoderClaimed=false;decoderTicket=ticket;decoderFallback.begin(output,key,ticket);
                    emit("decoder-offer",false);
                    // A frozen renderer cannot hold native continuation hostage.
                    main.postDelayed(()->{
                        if(!decoderFallback.current(sourceId,songKey,ticket,retryGeneration,desiredPaused)||!output.equals(sourceId)||!key.equals(songKey))return;
                        decoderFallback.clear();offeredDecoderFailure=null;
                        PlaybackDiagnostics.note("decoder-offer-timeout",new JSObject().put("code",error.errorCode));
                        if(!handleUnplayableError(error))terminalPlaybackError(error,"decoder");
                    },1500);
                    return;
                }
                if(handleUnplayableError(error))return;
                terminalPlaybackError(error,"unrecoverable");
            }
            @Override public void onPositionDiscontinuity(Player.PositionInfo old,Player.PositionInfo next,int reason){
                boolean explicitSeek=reason==Player.DISCONTINUITY_REASON_SEEK||reason==Player.DISCONTINUITY_REASON_SEEK_ADJUSTMENT;
                boolean restarted=reason==Player.DISCONTINUITY_REASON_AUTO_TRANSITION&&next.positionMs<old.positionMs;
                if(!explicitSeek&&!restarted){syncRearTrack();return;}
                boolean ownCastAnchor=reason==Player.DISCONTINUITY_REASON_SEEK&&castAnchorPendingMs>=0&&next.positionMs==castAnchorPendingMs;
                castAnchorPendingMs=-1;
                if(castEncoder!=null&&!ownCastAnchor)io.github.huleixin.tingyu.cast.TvCastController.onNativeDiscontinuity();
                // Invalidate a worker receipt even if the Media3 render thread is still processing the old seek position.
                StageFeatureOwner stageOwner=stageFeatureOwner;
                if(stageOwner!=null){
                    stageFeatureOwner=null;
                    stageOwner.processor().setStageFeaturesObserver(null,null);
                    resetStageShowStream();
                    StageProRuntime.mediaPlaybackPulseReset(stageOwner.key(),stageOwner.epoch(),stageOwner.lease());
                }
                if(reason!=Player.DISCONTINUITY_REASON_SEEK){syncRearTrack();return;}
                // 拖动进度条/外部 seek 仅重新锚定采样时刻，绝不将跳转位置误算为有效收听时长。
                listeningTracker.onSeekAnchor(player.isPlaying(),SystemClock.elapsedRealtime(),System.currentTimeMillis());
                // 背屏的时间轴锚点以前只有「换歌 / 播放状态变化 / 按钮 seek」三个入口：
                // 通知栏、蓝牙、车载端发起的 seek 走的是 MediaSession.onSeekTo → player.seekTo，
                // 只触发这一个回调。当时没有同步 RearNativeTrack，于是背屏继续按旧锚点外推，
                // 歌词行停留在错误的位置直到下一次换歌。
                if(mixer!=null)mixer.cancel();
                syncRearTrack();
                emit("seeked",false);
            }
        };
        player.addListener(engineListener);
        player.addAudioOffloadListener(stageOffloadListener);
        mixer=new NativeMixController(main,new NativeMixController.Host(){
            public NativeAudioDeck active(){return activeDeck;}
            public NativeAudioDeck create(){return new NativeAudioDeck(context,false,false,NativeAudioEngine.this::emitSpectrum);}
            public boolean allowed(){return castEncoder==null&&!castLocalMuted&&!desiredPaused&&!sourceId.isEmpty()&&!decoderClaimed&&!SleepTimerController.get(context).waiting()&&!io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(context).shouldSuppressAutomixOverlap();}
            public boolean allowSimultaneous(){return allowSimultaneousPlayback;}
            public float volume(){return volume;}
            public void configure(NativeAudioDeck deck,MediaItem item){
                org.json.JSONObject tag=item.localConfiguration!=null&&item.localConfiguration.tag instanceof org.json.JSONObject?(org.json.JSONObject)item.localConfiguration.tag:null;
                deck.processing.configure(equalizerSettings,tag==null?1:tag.optDouble("replayGain",1));
            }
            public void promote(NativeAudioDeck incoming){
                NativeAudioDeck outgoing=activeDeck;
                player.removeListener(engineListener);player.removeAudioOffloadListener(stageOffloadListener);cancelFade();
                try{outgoing.configureFocus(false,false);incoming.configureFocus(!allowSimultaneousPlayback,true);incoming.player.play();}
                catch(RuntimeException error){
                    incoming.configureFocus(false,false);outgoing.configureFocus(!allowSimultaneousPlayback,true);applyStageSpectrumPolicy();
                    outgoing.player.addListener(engineListener);outgoing.player.addAudioOffloadListener(stageOffloadListener);throw error;
                }
                activeDeck=incoming;player=incoming.player;spectrum=incoming.spectrum;stageOffloadActive=false;
                outgoing.setUsbOwner(false);incoming.setUsbOwner(true);
                formatItem=player.getCurrentMediaItem();sourceTracks=player.getCurrentTracks();
                applyStageSpectrumPolicy();
                player.addListener(engineListener);player.addAudioOffloadListener(stageOffloadListener);attachSleepTimer();
                engineListener.onMediaItemTransition(player.getCurrentMediaItem(),Player.MEDIA_ITEM_TRANSITION_REASON_AUTO);
                syncRearTrack();emit("state",true);
            }
        });
        PlaybackTestDiagnostics.note("engine-create-ready",new JSObject());
    }
    public void listen(Consumer<JSObject> listener){this.listener=listener;PlaybackLifecycle.noteBridge(true);}
    private void attachSleepTimer(){SleepTimerController.get(context).attach(player,()->{sleepStopped=true;boolean original=fade;fade=false;try{transport("pause",true);}finally{fade=original;}});}
    public void unlisten(Consumer<JSObject> listener){if(this.listener==listener){this.listener=null;PlaybackLifecycle.noteBridge(false);}}
    public JSObject command(JSObject value){
        String action=value.optString("action");if(action.equals("prepare"))sleepStopped=false;String id=value.optString("id");long seq=value.optLong("sequence");
        lastJsCommandAt=SystemClock.elapsedRealtime();jsCommands++;PlaybackLifecycle.noteJsCommand();
        if("audioFocusPolicy".equals(action)){
            boolean allow=value.optBoolean("allowSimultaneous",false);
            applyAudioFocusPolicy(allow,true);
            return new JSObject().put("accepted",true).put("allowSimultaneous",allow);
        }
        if("claim-compatibility".equals(action)){
            String key=value.optString("songKey");long ticket=value.optLong("offer",-1);
            if(offeredDecoderFailure==null||!sourceId.equals(id)||seq<sequence||!songKey.equals(key)||!currentKey().equals(key)||!decoderFallback.current(id,key,ticket,retryGeneration,desiredPaused))return new JSObject().put("accepted",false);
            sequence=seq;retryGeneration++;decoderFallback.clear();decoderClaimed=true;failure=offeredDecoderFailure;offeredDecoderFailure=null;
            BackgroundContinuation.get().cancel();desiredPaused=true;cancelFade();io.github.huleixin.tingyu.RearNativeTrack.handoff(sourceId);StageProRuntime.mediaStopped();applyStageFeaturePolicy();player.pause();
            PlaybackDiagnostics.note("decoder-offer-claimed",new JSObject().put("code",failure.errorCode).put("song",PlaybackDiagnostics.anonKey(key)));
            emit("error",true);return new JSObject().put("accepted",true);
        }
        if(action.equals("prepare")){
            CompatibleAudioFocus compatFocus=CompatibleAudioFocus.getIfPresent();
            if(compatFocus!=null)compatFocus.release();
            if(value.has("allowSimultaneous"))applyAudioFocusPolicy(value.optBoolean("allowSimultaneous",false),false);
            decoderClaimed=false;decoderFallback.clear();offeredDecoderFailure=null;
            if(id.isEmpty())throw new IllegalArgumentException("Missing source identity");
            String url=value.optString("uri");Uri uri=Uri.parse(url);
            if(!PlaybackUriPolicy.supports(url))throw new IllegalArgumentException("Unsupported native audio URI");
            MediaItem active=player.getCurrentMediaItem();
            if(value.optBoolean("adopt")){
                sourceId=id;sequence=seq;syncRearTrack();
                if(active!=null&&active.localConfiguration!=null&&active.mediaId.equals(value.optString("songKey"))&&active.localConfiguration.uri.equals(uri)){
                    configure(value);
                    emit("load",false);return new JSObject().put("accepted",true);
                }
                // JS can wake after more than one native transition. Do not rewind to
                // its stale intermediate item; reconcile the current native item again.
                return new JSObject().put("accepted",true).put("state",snapshot("queue-transition",true));
            }
            PlaybackTestDiagnostics.note("prepare",new JSObject().put("scheme",uri.getScheme()).put("host",uri.getHost()));
            String wantKey=value.optString("songKey");
            String haveKey=active!=null&&active.localConfiguration!=null?active.mediaId:"";
            String haveUri=active!=null&&active.localConfiguration!=null?active.localConfiguration.uri.toString():"";
            PrepareGuard.Action guard=PrepareGuard.decide(haveKey,haveUri,wantKey,url);
            PlaybackDiagnostics.note("prepare-guard",new JSObject()
                .put("action",guard.name().toLowerCase(java.util.Locale.US))
                .put("song",PlaybackDiagnostics.anonKey(wantKey))
                .put("itemsBefore",player.getMediaItemCount())
                .put("index",player.getCurrentMediaItemIndex()));
            if(guard==PrepareGuard.Action.KEEP_WINDOW){
                // 同曲同址的重复 prepare：Media3 的 setMediaItem 会清空整个播放列表，
                // 这里绝不能跟着走。窗口、位置、continuation-adopt 的下一首全部保留，
                // 只把这次 JS 会话重新挂回引擎。
                configure(value);sourceId=id;sequence=seq;failure=null;errorSkips=0;desiredPaused=false;syncRearTrack();
                emit("load",false);
                PlaybackDiagnostics.note("prepare-kept-window",new JSObject()
                    .put("items",player.getMediaItemCount())
                    .put("remaining",Math.max(0,player.getMediaItemCount()-player.getCurrentMediaItemIndex()-1)));
                return new JSObject().put("accepted",true);
            }
            if(guard==PrepareGuard.Action.REPLACE_CURRENT){
                // 同一首歌、地址刷新了：只换当前项的地址，队列其余部分与已入队的下一首保留。
                configure(value);
                MediaItem refreshed=new MediaItem.Builder().setUri(uri).setMediaId(wantKey).setTag(copy(value)).build();
                resetTrackRecovery();sourceId=id;sequence=seq;errorSkips=0;desiredPaused=false;
                player.replaceMediaItem(Math.max(0,player.getCurrentMediaItemIndex()),refreshed);
                player.prepare();player.play();
                scheduleSongInfo(player.getCurrentMediaItem());emit("load",false);
                PlaybackDiagnostics.note("prepare-replaced-current",new JSObject()
                    .put("items",player.getMediaItemCount())
                    .put("remaining",Math.max(0,player.getMediaItemCount()-player.getCurrentMediaItemIndex()-1)));
                return new JSObject().put("accepted",true);
            }
            mixer.cancel();resetTrackRecovery();sourceId="";mediaCommandId++; navigationRevision++; mediaPendingPosition=null; mediaSubmittedPosition=null;
            mediaPlannedKey=""; mediaExpectedKey=""; mediaPendingResolution=null;
            songKey=wantKey;songUri=url;endedHandoff=false;sequence=seq;desiredPaused=true;cancelFade();player.pause();
        BackgroundContinuation.get().cancel();
            // A new source starts a new continuation story; the window command that follows
            // re-declares it. The generation is never invented here - JS owns that counter.
            supervision.continuation(false,supervision.generation());supervision.satisfied();errorSkips=0;
            main.removeCallbacks(superviseTick);
            configure(value);player.setMediaItem(new MediaItem.Builder().setUri(uri).setMediaId(songKey).setTag(copy(value)).build(),Math.max(0,value.optLong("position")));sourceId=id;
            // setMediaItem above runs with the old session detached: its transition
            // callback can be skipped. Commit the actual newly loaded media identity.
            if (NativePlaylist.get().contains(songKey)) NativePlaylist.get().observeCurrent(songKey,false);
            player.prepare();syncRearTrack();attachSleepTimer();
            io.github.huleixin.tingyu.FoliaPlaybackService.publishQueuedTrack(context,value,false);
            scheduleSongInfo(player.getCurrentMediaItem());emit("load",false);
        }else{
            // A queue update is not transport. It arrives exactly when identity has just churned
            // (the engine auto-advanced while JS was asleep), so gating it on `id`/`sequence`
            // would reject the one message that keeps playback alive. Staleness is guarded by
            // the anchor rule inside applyQueue instead.
            if("queue".equals(action))return applyQueue(value);
            if(!sourceId.equals(id)||seq<sequence)return new JSObject().put("accepted",false);
            sequence=seq;
            switch(action){
                case "play":case "pause":case "stop":
                    PlaybackDiagnostics.note("transport-command",new JSObject().put("reason",action).put("state","bridge").put("positionMs",Math.max(0,player.getCurrentPosition())));
                    transport(action,false);if("play".equals(action))noteLiveness("play");break;
                case "detach":mediaCommandId++;navigationRevision++;mediaPendingPosition=null;mediaSubmittedPosition=null;mediaPlannedKey="";mediaExpectedKey="";mediaPendingResolution=null;mixer.cancel();resetNetworkWait();io.github.huleixin.tingyu.RearNativeTrack.clear();BackgroundContinuation.get().cancel();desiredPaused=true;retryGeneration++;cancelFade();PlaybackDiagnostics.note("engine-detach",new JSObject().put("song",PlaybackDiagnostics.anonKey(songKey))
                        .put("positionMs",Math.max(0,player.getCurrentPosition())));sourceId="";player.stop();player.clearMediaItems();io.github.huleixin.tingyu.RearNativeTrack.clear();SleepTimerController.get(context).nativeDetached();main.removeCallbacks(heartbeat);supervision.continuation(false,supervision.generation());supervision.satisfied();main.removeCallbacks(superviseTick);break;
                case "seek":mixer.cancel();player.seekTo(Math.max(0,value.optLong("position")));break;
                case "volume":volume=(float)Math.max(0,Math.min(1,value.optDouble("volume",1)));cancelFade();if(!mixer.overlapping())player.setVolume(targetPlayerVolume());break;
                case "configure":configure(value);break;
                case "snapshot":{
                    // Sent by the element whenever the page becomes visible again: the one reliable
                    // "the renderer is alive" signal a backgrounded session produces.
                    noteLiveness("snapshot");
                    return new JSObject().put("accepted",true).put("state",snapshot("snapshot",true));
                }
                default:throw new IllegalArgumentException("Unknown native playback command");
            }
        }
        return new JSObject().put("accepted",true);
    }
    /**
     * Only resolved playable URIs enter this playlist; Media3 owns boundary timing.
     *
     * The payload is anchored: {@code songKey} names the track the window was computed for and
     * {@code continues} says whether the logical playlist has more after it. A window can arrive
     * when the player has already advanced past the anchor (the background WebView was late), so
     * the anchor is searched *inside* the offered window: everything up to and including it is
     * already history and is dropped instead of being replayed. A window that contains neither
     * the anchor nor the current item cannot be reconciled at all and is refused - the engine
     * then asks for a fresh window instead of corrupting the order.
     */
    /**
     * 采纳原生自己解析出来的下一首（阶段 B）。
     *
     * 走的是与 JS 窗口同一套校验，只是来源不同：代次、请求号、用户意图、队列去重，
     * 任一不过就丢弃 —— 迟到的解析结果绝不能盖掉已经播起来的队列。
     */
    boolean adoptContinuation(io.github.huleixin.tingyu.playback.NativePlaylist.Track track, String uri,
                           long requestId, long generation){
        return adoptContinuation(track,uri,requestId,generation,null);
    }

    private boolean adoptContinuation(NativePlaylist.Track track, String uri, long requestId, long generation,
                                      io.github.huleixin.tingyu.resolver.SourceResolution source){
        return adoptContinuation(track,uri,requestId,generation,source,QualityPreference.get(track));
    }
    private boolean adoptContinuation(NativePlaylist.Track track,String uri,long requestId,long generation,
                                      io.github.huleixin.tingyu.resolver.SourceResolution source,String requestedQuality){
        if(track!=null&&!requestedQuality.equals(QualityPreference.get(track)))return false;
        if(track==null||uri==null||uri.isEmpty())return false;
        if(!BackgroundContinuation.get().isCurrentRequest(requestId,track.songKey))return false;
        if(desiredPaused||sourceId.isEmpty()){
            PlaybackDiagnostics.note("continuation-rejected",new JSObject()
                .put("song",PlaybackDiagnostics.anonKey(track.songKey)).put("reason","paused-or-detached"));
            return false;
        }
        // 只在「这首歌真的被移出逻辑歌单」时作废。代次相等不是条件：一次普通同步就会
        // 让代次 +1，但它并不改变这首歌的地址；拿代次卡这里，等于把已经准备好的下一首
        // 在用户看不见的地方丢掉（真机 1.3.50：adopt → playlist-sync → 同一首重新解析）。
        if(!io.github.huleixin.tingyu.playback.NativePlaylist.get().contains(track.songKey)){
            PlaybackDiagnostics.note("continuation-rejected",new JSObject()
                .put("song",PlaybackDiagnostics.anonKey(track.songKey)).put("reason","dropped-from-playlist")
                .put("generation",generation)
                .put("generationNow",io.github.huleixin.tingyu.playback.NativePlaylist.get().generation()));
            return false;
        }
        if(queueContainsInternal(track.songKey)){
            // JS 终究还是答了（或者这首歌本来就在窗口里）：原生这份作废，不能出现两遍。
            PlaybackDiagnostics.note("continuation-rejected",new JSObject()
                .put("song",PlaybackDiagnostics.anonKey(track.songKey)).put("reason","duplicate")
                .put("requestId",requestId));
            return true;
        }
        Uri parsed=Uri.parse(uri);
        if(!PlaybackUriPolicy.supports(uri)){
            PlaybackDiagnostics.note("continuation-rejected",new JSObject()
                .put("song",PlaybackDiagnostics.anonKey(track.songKey)).put("reason","bad-uri"));
            return false;
        }
        MediaItem adopted = resolvedMediaItem(track, uri, source,requestedQuality);
        boolean wasEnded=player.getPlaybackState()==Player.STATE_ENDED;
        player.addMediaItem(adopted);
        int remaining=Math.max(0,player.getMediaItemCount()-player.getCurrentMediaItemIndex()-1);
        PlaybackDiagnostics.note("continuation-adopt",new JSObject()
            .put("song",PlaybackDiagnostics.anonKey(track.songKey)).put("requestId",requestId)
            .put("index",player.getCurrentMediaItemIndex()).put("items",player.getMediaItemCount())
            .put("remaining",remaining).put("wasEnded",wasEnded));
        if(wasEnded||requestedNextFrom.equals(currentSongKey())){
            requestedNextFrom="";
            resumeFromWindow();
        }
        else if(remaining>QueueSupervision.LOW_WATER)supervision.satisfied();
        // 上一首不可播放、当时队列里又没有下一首：现在补上了，把那次欠着的跳转做完。
        if(skipPending)completePendingSkip(track.songKey);
        return true;
    }

    private MediaItem resolvedMediaItem(NativePlaylist.Track track, String uri,
            io.github.huleixin.tingyu.resolver.SourceResolution source,String requestedQuality) {
        JSObject tag=new JSObject();
        tag.put("songKey",track.songKey);
        tag.put("title",track.title);
        tag.put("artist",track.artist);
        tag.put("album",track.album);
        tag.put("duration",track.durationMs);
        // 两个字段名都写：队列窗口用 `coverUrl`，逻辑歌单用 `artwork`，而读的人在服务与
        // 歌曲信息调度器两边。只写一个，另一侧就会把封面当成空值 —— 这正是"原生自动切歌
        // 后封面消失"的形态。
        tag.put("artwork",track.artwork);
        tag.put("coverUrl",track.artwork);
        tag.put("providerId",track.providerId);
        tag.put("mediaId",track.mediaId);
        try{tag.put("replayGain",new org.json.JSONObject(track.providerData).optDouble("replayGain",1));}
        catch(org.json.JSONException ignored){}
        if(source!=null){
            tag.put("actualSource",source.backupProviderId.isEmpty()?track.providerId:source.backupProviderId);
            tag.put("nativeResolvedQuality",source.quality);
            tag.put("actualMediaId",source.actualMediaId.isEmpty()?track.mediaId:source.actualMediaId);
            if ("qq".equals(tag.optString("actualSource"))) {
                tag.put("reportedQuality", source.quality);
                tag.put("qualityFallbackReason", source.reason);
            }
            if(!source.backupProviderId.isEmpty())tag.put("replayGain",1);
        }
        tag.put("nativeContinuation",true);
        tag.put("qualityPreference",requestedQuality);
        // 地址落地时刻：后续 url-open 失败时用它算「地址从解析到被拒存活了多久」，
        // 直接回答「是不是解析完还没播就过期了」。
        tag.put("adoptedAt",SystemClock.elapsedRealtime());
        return new MediaItem.Builder().setUri(Uri.parse(uri)).setMediaId(track.songKey).setTag(tag).build();
    }

    private long mediaCommandId, mediaStartedAt;
    // External IDs identify diagnostics, not ownership (two controls may use the same clock tick).
    private long navigationRevision;
    private NativePlaylist.Position mediaPendingPosition, mediaSubmittedPosition;
    private String mediaPlannedKey = "", mediaExpectedKey = "", mediaCommandAction = "", mediaCommandOrigin = "", mediaAwaitingAudioKey = "";
    private Runnable mediaPendingResolution;
    private boolean mediaResolving;

    private void mediaControlNote(String phase, String reason, String target) {
        PlaybackDiagnostics.note("media-control-execution", new JSObject()
            .put("id", mediaCommandId).put("action", mediaCommandAction).put("source", mediaCommandOrigin).put("phase", phase)
            .put("reason", reason).put("song", PlaybackDiagnostics.anonKey(songKey))
            .put("target", PlaybackDiagnostics.anonKey(target)).put("elapsedMs", SystemClock.elapsedRealtime() - mediaStartedAt)
            .put("items", player.getMediaItemCount()).put("playlistSize", NativePlaylist.get().size())
            .put("queueMode", NativePlaylist.get().mode().name())
            .put("historySize", NativePlaylist.get().snapshot().optInt("historySize"))
            .put("historyCursor", NativePlaylist.get().snapshot().optInt("historyCursor")));
    }

    private void navigateMedia(String action, String origin, long requestId) {
        if (instance != this || sourceId.isEmpty() || released) return;
        final long priorTicket = mediaCommandId;
        final long priorStartedAt = mediaStartedAt;
        final String priorAction = mediaCommandAction, priorOrigin = mediaCommandOrigin;
        mediaCommandId = requestId;
        mediaCommandOrigin = origin;
        mediaStartedAt = SystemClock.elapsedRealtime();
        mediaCommandAction = action;
        NativePlaylist ledger = NativePlaylist.get();
        NativePlaylist.Position next = ledger.plan(songKey,
            mediaPlannedKey.isEmpty() ? mediaSubmittedPosition : mediaPendingPosition, action.equals("previous"));
        NativePlaylist.Track target = next == null ? null : next.track;
        mediaControlNote("received", "native-owner", target == null ? "" : target.songKey);
        if (target == null && NativePlaylist.get().isEmpty()) {
            int at = player.getCurrentMediaItemIndex() + (action.equals("previous") ? -1 : 1);
            if (at >= 0 && at < player.getMediaItemCount()) {
                navigationRevision++; mediaPlannedKey=""; mediaPendingResolution=null; mediaPendingPosition=null; mediaSubmittedPosition=null;
                mediaExpectedKey = player.getMediaItemAt(at).mediaId;
                mixer.cancel();
                BackgroundContinuation.get().cancel();
                mediaControlNote("accepted", "prepared-window", mediaExpectedKey);
                player.seekTo(at, 0);
                return;
            }
        }
        if (target == null) {
            mediaControlNote("rejected", "queue-boundary-or-missing-ledger", "");
            mediaCommandId = priorTicket;
            mediaStartedAt = priorStartedAt;
            mediaCommandAction = priorAction;
            mediaCommandOrigin = priorOrigin;
            return;
        }
        final long commandRevision = ++navigationRevision;
        {
            java.util.ArrayList<String> window = new java.util.ArrayList<>(player.getMediaItemCount());
            for (int i=0;i<player.getMediaItemCount();i++) window.add(player.getMediaItemAt(i).mediaId);
            int at = QueueLedger.positionOf(window, player.getCurrentMediaItemIndex(), target.songKey, action.equals("previous"));
            if (at >= 0) {
                mediaPendingPosition = null; mediaPlannedKey = ""; mediaPendingResolution = null;
                mediaSubmittedPosition = next; mediaExpectedKey = target.songKey;
                mixer.cancel();
                BackgroundContinuation.get().cancel();
                mediaControlNote("accepted", "prepared-window", target.songKey);
                mediaControlNote("switch-started", "prepared-window", target.songKey);
                boolean alreadyHere = at == player.getCurrentMediaItemIndex();
                player.seekTo(at, 0);
                if (alreadyHere) { // Media3 emits no transition for a seek within the same item.
                    ledger.observeCurrent(target.songKey, false, next.backwards, next);
                    mediaSubmittedPosition = null;
                }
                return;
            }
        }
        final long ticket = mediaCommandId;

        final String originalSong = songKey, originalUri = songUri;
        final long credentials = io.github.huleixin.tingyu.resolver.ResolverCredentials.revision();
        mediaPendingPosition = next; mediaSubmittedPosition = null;
        mediaPlannedKey = target.songKey;
        mediaExpectedKey = "";
        mixer.cancel();
        BackgroundContinuation.get().cancel();
        requestedNextFrom = "";
        mediaControlNote("accepted", "resolve-target", target.songKey);
        mediaPendingResolution = () -> {
            io.github.huleixin.tingyu.resolver.SourceResolution result = null;
            String uri = null;
            final String requestedQuality=QualityPreference.get(target);
            try {
                result = io.github.huleixin.tingyu.resolver.ResolverRegistry.get().resolve(target, requestedQuality);
                if (result != null && result.ok()) uri = BackgroundContinuation.get().registerForPlayback(result);
            } catch (Exception ignored) { }
            final io.github.huleixin.tingyu.resolver.SourceResolution resolved = result;
            final String address = uri;
            main.post(() -> {
                mediaResolving = false;
                if (commandRevision == navigationRevision && ticket == mediaCommandId && instance == this && !released && !sourceId.isEmpty()
                        && originalSong.equals(songKey) && originalUri.equals(songUri) && credentials == io.github.huleixin.tingyu.resolver.ResolverCredentials.revision()
                        && ledger.valid(next)) {
                    mediaPendingPosition = null; mediaPlannedKey = "";
                    if (address == null) mediaControlNote("failed", resolved != null && resolved.authRequired ? "authorization-required" : "resolution-unavailable", target.songKey);
                    else {
                        mediaSubmittedPosition = next; mediaExpectedKey = target.songKey;
                        mediaControlNote("switch-started", "resolved", target.songKey);
                        player.setMediaItem(resolvedMediaItem(target, address, resolved,requestedQuality));
                        player.prepare();
                        player.setPlayWhenReady(!desiredPaused);
                    }
                } else if (commandRevision == navigationRevision && ticket == mediaCommandId) {
                    mediaPendingPosition = null; mediaPlannedKey = "";
                    mediaControlNote("cancelled", "state-changed", target.songKey);
                }
                if (commandRevision != navigationRevision || ticket != mediaCommandId) PlaybackDiagnostics.note("media-control-execution", new JSObject()
                    .put("id", ticket).put("phase", "cancelled").put("reason", "superseded-or-timeout")
                    .put("target", PlaybackDiagnostics.anonKey(target.songKey)));
                startMediaResolution();
            });
        };
        main.postDelayed(() -> {
            if (commandRevision != navigationRevision || ticket != mediaCommandId || (mediaPlannedKey.isEmpty() && mediaExpectedKey.isEmpty())) return;
            mediaControlNote("timeout", "target-not-ready", target.songKey);
            mediaCommandId++; navigationRevision++; mediaPendingPosition = null; mediaSubmittedPosition = null;
            mediaPlannedKey = "";
            mediaExpectedKey = "";
            mediaPendingResolution = null;
        }, 25_000L);
        startMediaResolution();
    }

    private void startMediaResolution() {
        if (mediaResolving || mediaPendingResolution == null || released) return;
        Runnable task = mediaPendingResolution;
        mediaPendingResolution = null;
        mediaResolving = true;
        new Thread(task, "tingyu-media-navigation").start();
    }

    // ---------------------------------------------------------------------------------
    // 不可播放歌曲：重试 / 跳过 / 停止 / 全局暂停
    //
    // 规则本体在 PlaybackSkipPolicy（纯逻辑、可单测）。这里只负责把 Media3 的事实喂进去，
    // 并把结果翻译成播放器动作，绝不在两处各自实现一半规则。
    // ---------------------------------------------------------------------------------

    /** 429/鉴权失效之类的全局故障暂停时长。 */

    private boolean canResolveNatively(NativePlaylist.Track track){
        return track!=null&&io.github.huleixin.tingyu.resolver.ResolverRegistry.get().canResolveNatively(track);
    }

    // ---- HTTP 事实提取：只取状态码/提示头，绝不记录 Cookie、musicKey、完整签名 URL ----

    /** 从异常 cause chain 里取 `InvalidResponseCodeException.responseCode`；取不到返回 0。 */
    static int httpStatusOf(Throwable error){
        Throwable cause=error;
        for(int depth=0;cause!=null&&depth<8;depth++){
            if(cause instanceof androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException){
                return ((androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException)cause).responseCode;
            }
            cause=cause.getCause();
        }
        return 0;
    }

    /** 429 的 Retry-After 提示（毫秒）；没有或不可解析返回 0。 */
    static long retryAfterMsOf(Throwable error){
        Throwable cause=error;
        for(int depth=0;cause!=null&&depth<8;depth++){
            if(cause instanceof androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException){
                java.util.Map<String,java.util.List<String>> headers=
                    ((androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException)cause).headerFields;
                if(headers==null)return 0;
                for(java.util.Map.Entry<String,java.util.List<String>> entry:headers.entrySet()){
                    if(entry.getKey()!=null&&"retry-after".equalsIgnoreCase(entry.getKey())
                        &&entry.getValue()!=null&&!entry.getValue().isEmpty()){
                        return NativeRetryPolicy.retryAfterMs(entry.getValue().get(0),System.currentTimeMillis());
                    }
                }
                return 0;
            }
            cause=cause.getCause();
        }
        return 0;
    }

    /** 响应里是否带了 Location 头（OkHttp 自动跟随重定向；仍带此头说明链上发生过跳转）。 */
    static boolean redirectSeen(Throwable error){
        return !upstreamHeader(error,"location").isEmpty();
    }

    /**
     * 从错误链的 InvalidResponseCodeException 里读响应头（大小写不敏感）。
     * 本地代理把真实上游状态码放在 {@code X-Tingyu-Upstream-Status} 里，诊断与
     * 恢复决策都靠它区分「上游拒了地址（403 类）」与「上游服务端故障（5xx）」。
     */
    static String upstreamHeader(Throwable error,String name){
        Throwable cause=error;
        for(int depth=0;cause!=null&&depth<8;depth++){
            if(cause instanceof androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException){
                java.util.Map<String,java.util.List<String>> headers=
                    ((androidx.media3.datasource.HttpDataSource.InvalidResponseCodeException)cause).headerFields;
                if(headers==null)return"";
                for(java.util.Map.Entry<String,java.util.List<String>> entry:headers.entrySet()){
                    if(entry.getKey()!=null&&name.equalsIgnoreCase(entry.getKey())
                        &&entry.getValue()!=null&&!entry.getValue().isEmpty())return entry.getValue().get(0);
                }
                return"";
            }
            cause=cause.getCause();
        }
        return"";
    }

    /** 代理标注的真实上游状态码；非代理路径返回 -1。 */
    static int upstreamStatusOf(Throwable error){
        String value=upstreamHeader(error,"X-Tingyu-Upstream-Status");
        if(value.isEmpty())return -1;
        try{return Integer.parseInt(value.trim());}catch(NumberFormatException ignored){return -1;}
    }

    /** 当前播放项的音质前缀（从 URL 尾段认，如 RS01/F000/M800/M500）。 */
    /** 当前这首歌所属平台；歌单对不上时返回空串。 */
    private static String providerOf(NativePlaylist list, String songKey) {
        NativePlaylist.Track track = list.trackFor(songKey);
        return track == null ? "" : track.providerId;
    }

    private String currentQualityPrefix(){
        MediaItem item=player.getCurrentMediaItem();
        if(item==null||item.localConfiguration==null)return"";
        return io.github.huleixin.tingyu.resolver.QqResolver.prefixFromFilename(
            String.valueOf(item.localConfiguration.uri.getLastPathSegment()));
    }

    /** 本会话内已对哪首歌做过音质降级（同一首只降一轮）。 */
    private String downgradeTriedKey="";
    private LinkRecoveryPlan linkRecovery;
    private long linkRecoveryInFlight=-1;
    private String linkRecoveryKey="";
    private boolean linkRecoveryAwaitingPlayback;
    private long linkRecoveryStarted;
    private String backupTriedToken="";

    private String cachedRetryToken="";
    /** Invalidate a failed cached file and resolve fresh audio once; keep the existing skip policy. */
    private boolean recoverCachedAudio(PlaybackException error){
        final MediaItem expected=player.getCurrentMediaItem();
        if(expected==null||expected.localConfiguration==null)return false;
        Uri uri=expected.localConfiguration.uri;
        AudioCacheStore cache=AudioCacheStore.peek();
        boolean cached="file".equals(uri.getScheme())&&uri.getPath()!=null&&uri.getPath().contains("/audio-offline-v1/")
            ||"127.0.0.1".equals(uri.getHost())&&uri.getPath()!=null&&uri.getPath().startsWith("/offline-audio/");
        if(!cached||cache==null)return false;
        final String target=songKey,token=sourceId,attempt=token+"|"+target;
        final NativePlaylist.Track track=NativePlaylist.get().trackFor(target);
        if(track==null||attempt.equals(cachedRetryToken))return false;
        cachedRetryToken=attempt;final long generation=++retryGeneration;
        final String quality=currentRequestedQuality(track);
        PlaybackRecoveryWork.start(work->main.post(work),()->{
            try{
                for(String q:new String[]{"standard","high","lossless","flac24bit","hires","master","jyeffect","atmos","atmos_plus","atmos_master","sky","vivid","dolby"})cache.invalidate(AudioCacheStore.key(track,q));
                io.github.huleixin.tingyu.resolver.SourceResolution result=io.github.huleixin.tingyu.resolver.ResolverRegistry.get().resolve(track,quality);
                return result.ok()?new String[]{BackgroundContinuation.get().registerForPlayback(result),result.backupProviderId,result.actualMediaId}:null;
            }catch(Exception ignored){return null;}
        },()->generation==retryGeneration&&sourceId.equals(token)&&songKey.equals(target)&&player.getCurrentMediaItem()==expected,result->{
            if(result==null){if(!handleUnplayableError(error))terminalPlaybackError(error,"cache-recovery-failed");return;}
            int index=Math.max(0,player.getCurrentMediaItemIndex());long position=player.getCurrentPosition();
            JSObject tag=expected.localConfiguration.tag instanceof JSObject?copy((JSObject)expected.localConfiguration.tag):new JSObject();
            tag.put("adoptedAt",SystemClock.elapsedRealtime());
            tag.put("actualSource",result[1].isEmpty()?track.providerId:result[1]);
            tag.put("actualMediaId",result[2].isEmpty()?track.mediaId:result[2]);
            if(!result[1].isEmpty()){tag.put("backupProviderId",result[1]);tag.put("replayGain",1);replayGain=1;activeDeck.processing.configure(equalizerSettings,replayGain);}
            player.replaceMediaItem(index,expected.buildUpon().setUri(Uri.parse(result[0])).setTag(tag).build());player.seekTo(index,position);
            failure=null;player.prepare();if(!desiredPaused)player.play();
            PlaybackDiagnostics.note("audio-cache-recovery",new JSObject().put("code",error.errorCode));
        });return true;
    }

    /** Try the same recording on another platform once before the existing retry/skip policy. */
    private boolean recoverFromBackup(PlaybackException error) {
        final String target=songKey,token=sourceId,attempt=token+"|"+target;
        if(attempt.equals(backupTriedToken))return false;
        final NativePlaylist.Track track=NativePlaylist.get().trackFor(target);
        final MediaItem expected=player.getCurrentMediaItem();
        final io.github.huleixin.tingyu.resolver.ResolverRegistry registry=io.github.huleixin.tingyu.resolver.ResolverRegistry.get();
        if(expected==null||expected.localConfiguration==null||!registry.canTryBackup(track))return false;
        backupTriedToken=attempt;
        final long generation=++retryGeneration;
        final String quality=currentRequestedQuality(track);
        PlaybackRecoveryWork.start(work->main.post(work),()->{
            try {
                io.github.huleixin.tingyu.resolver.SourceResolution result=registry.resolveBackup(track,quality);
                if(result.ok())return new String[]{BackgroundContinuation.get().registerForPlayback(result),result.backupProviderId,result.actualMediaId};
            }catch(Exception ignored){}
            return new String[]{null,""};
        },()->generation==retryGeneration&&sourceId.equals(token)&&songKey.equals(target)
            &&player.getCurrentMediaItem()==expected,result->{
                if(result[0]==null){
                    if(!handleUnplayableError(error))terminalPlaybackError(error,"backup-failed");
                    return;
                }
                JSObject tag=expected.localConfiguration.tag instanceof JSObject?copy((JSObject)expected.localConfiguration.tag):new JSObject();
                tag.put("adoptedAt",SystemClock.elapsedRealtime()).put("backupProviderId",result[1]).put("replayGain",1)
                    .put("actualSource",result[1]).put("actualMediaId",result[2]);
                MediaItem recovered=expected.buildUpon().setUri(Uri.parse(result[0])).setTag(tag).build();
                int index=Math.max(0,player.getCurrentMediaItemIndex());
                long position=player.getCurrentPosition();
                player.replaceMediaItem(index,recovered);player.seekTo(index,position);
                replayGain=1;activeDeck.processing.configure(equalizerSettings,replayGain);
                failure=null;player.prepare();if(!desiredPaused)player.play();else player.pause();
                PlaybackDiagnostics.note("cross-provider-backup",new JSObject()
                    .put("song",PlaybackDiagnostics.anonKey(target)).put("provider",result[1]));
        });
        return true;
    }

    /** 返回 true 表示这次失败已经被接管（重试/跳过/全局暂停），调用方不要再当致命错误上报。 */
    private boolean recoverExpiredLink(PlaybackException error,int httpStatus){
        if(desiredPaused()||released||SystemClock.elapsedRealtime()<globalSuspendUntil)return false;
        final NativePlaylist.Track track=NativePlaylist.get().trackFor(songKey);
        final MediaItem expected=player.getCurrentMediaItem();
        if(track==null||expected==null||expected.localConfiguration==null||!songKey.startsWith("online:")
                ||SourceRouting.kindOf(track.sourceId)==SourceRouting.Kind.LX)return false;
        Object raw=expected.localConfiguration.tag;
        JSObject tag=raw instanceof JSObject?(JSObject)raw:new JSObject();
        String provider=track.providerId;
        if(!provider.equals(tag.optString("actualSource",provider)))return false;
        io.github.huleixin.tingyu.resolver.SourceResolver selected=io.github.huleixin.tingyu.resolver.ResolverRegistry.get().forTrack(track);
        if(selected==null||!provider.equals(selected.id())||!io.github.huleixin.tingyu.resolver.ResolverRegistry.get().canResolveNatively(track))return false;
        if(linkRecovery==null||!songKey.equals(linkRecoveryKey)){
            String actual=tag.optString("nativeResolvedQuality",tag.optString("reportedQuality"));
            if("qq".equals(provider)){
                String prefix=currentQualityPrefix();
                if(!prefix.isEmpty())actual=io.github.huleixin.tingyu.resolver.QqResolver.qualityTokenForPrefix(prefix);
            }else if("netease".equals(provider)){
                String level=io.github.huleixin.tingyu.resolver.NeteaseResolver.lastLevelFor(songKey);
                if(actual.isEmpty()&&!level.isEmpty())actual=level;
            }
            if(actual.isEmpty())return false;
            LinkRecoveryPlan plan=new LinkRecoveryPlan(provider,actual);
            if(!plan.supported())return false;
            linkRecovery=plan;linkRecoveryKey=songKey;
        }
        if(linkRecoveryStarted==0L){
            final LinkRecoveryPlan activePlan=linkRecovery;
            final String key=songKey;
            final long started=linkRecoveryStarted=SystemClock.elapsedRealtime();
            main.postDelayed(()->{
                if(linkRecovery==activePlan&&linkRecoveryStarted==started&&linkRecoveryKey.equals(key)&&!desiredPaused()&&!player.isPlaying()
                        &&(linkRecoveryInFlight==retryGeneration||linkRecoveryAwaitingPlayback)){
                    retryGeneration++;linkRecoveryInFlight=-1;linkRecoveryAwaitingPlayback=false;
                    PlaybackDiagnostics.note("link-recovery-result",new JSObject().put("song",PlaybackDiagnostics.anonKey(key))
                        .put("result","deadline").put("attempts",activePlan.attempts()));
                    terminalPlaybackError(error,"link-recovery-deadline");
                }
            },LinkRecoveryPlan.MAX_RECOVERY_MS);
        }
        if(linkRecoveryInFlight==retryGeneration)return true;
        final LinkRecoveryPlan plan=linkRecovery;
        if(SystemClock.elapsedRealtime()-linkRecoveryStarted>=LinkRecoveryPlan.MAX_RECOVERY_MS){
            terminalPlaybackError(error,"link-recovery-deadline");return true;
        }
        final String from=plan.current();
        final String quality=plan.next();
        final String target=songKey;
        if(quality.isEmpty()){
            linkRecoveryAwaitingPlayback=false;
            PlaybackDiagnostics.note("link-recovery-result",new JSObject().put("song",PlaybackDiagnostics.anonKey(target))
                .put("result","exhausted").put("attempts",plan.attempts()).put("httpStatus",httpStatus));
            if(!handleUnplayableError(error))terminalPlaybackError(error,"link-recovery-exhausted");
            return true;
        }
        final long generation=++retryGeneration;
        final long credentials=io.github.huleixin.tingyu.resolver.ResolverCredentials.revision();
        final long position=Math.max(0L,player.getCurrentPosition());
        linkRecoveryInFlight=generation;
        linkRecoveryAwaitingPlayback=false;
        PlaybackDiagnostics.note("link-recovery-attempt",new JSObject().put("song",PlaybackDiagnostics.anonKey(target))
            .put("provider",provider).put("from",from).put("quality",quality).put("attempt",plan.attempts())
            .put("httpStatus",httpStatus).put("fresh",true).put("delayMs",plan.delayMs()));
        main.postDelayed(()->{
            if(!linkRecoveryCurrent(generation,target,expected))return;
            PlaybackRecoveryWork.start(work->main.post(work),()->{
                try{return io.github.huleixin.tingyu.resolver.ResolverRegistry.get().resolveFreshPrimary(track,quality);}
                catch(Exception ignored){return null;}
            },()->linkRecoveryCurrent(generation,target,expected),resolved->{
                linkRecoveryInFlight=-1;
                if(credentials!=io.github.huleixin.tingyu.resolver.ResolverCredentials.revision()){
                    terminalPlaybackError(error,"link-recovery-account-changed");return;
                }
                if(resolved==null||!resolved.ok()){
                    PlaybackDiagnostics.note("link-recovery-result",new JSObject().put("song",PlaybackDiagnostics.anonKey(target))
                        .put("quality",quality).put("result","resolve-failed"));
                    if(resolved!=null&&resolved.authRequired){terminalPlaybackError(error,"link-recovery-auth");return;}
                    recoverExpiredLink(error,httpStatus);return;
                }
                String uri;
                try{uri=BackgroundContinuation.get().registerForPlayback(resolved);}
                catch(Exception ignored){uri=null;}
                if(uri==null||uri.isEmpty()){recoverExpiredLink(error,httpStatus);return;}
                plan.adopted(resolved.quality);
                JSObject updated=copy(tag);
                updated.put("adoptedAt",SystemClock.elapsedRealtime()).put("actualSource",provider)
                    .put("nativeResolvedQuality",resolved.quality);
                if("qq".equals(provider)){
                    updated.put("reportedQuality",resolved.quality);
                    if(!from.equals(resolved.quality))updated.put("qualityFallbackReason","request-failed");
                }
                MediaItem item=expected.buildUpon().setUri(Uri.parse(uri)).setTag(updated).build();
                int index=Math.max(0,player.getCurrentMediaItemIndex());
                linkRecoveryAwaitingPlayback=true;
                player.replaceMediaItem(index,item);songUri=uri;player.seekTo(index,position);
                failure=null;player.prepare();if(!desiredPaused)player.play();else player.pause();
                PlaybackDiagnostics.note("link-recovery-result",new JSObject().put("song",PlaybackDiagnostics.anonKey(target))
                    .put("quality",resolved.quality).put("result","reopened-pending"));
            });
        },plan.delayMs());
        return true;
    }

    private boolean linkRecoveryCurrent(long generation,String target,MediaItem expected){
        return !released&&generation==retryGeneration&&songKey.equals(target)
            &&player.getCurrentMediaItem()==expected&&!desiredPaused();
    }

    private boolean handleUnplayableError(PlaybackException error){
        // 用户主动暂停/停止：这条规则不存在。缓冲中的抖动也不会走到这里（那不是 error）。
        if(desiredPaused()||sourceId.isEmpty())return false;
        if(waitForPlaybackNetwork(error))return true;
        if(SystemClock.elapsedRealtime()<globalSuspendUntil){
            PlaybackDiagnostics.note("player-error-suspended",new JSObject()
                .put("code",error.errorCode).put("song",PlaybackDiagnostics.anonKey(songKey))
                .put("resumeInMs",globalSuspendUntil-SystemClock.elapsedRealtime()));
            return true;
        }
        NativePlaylist list=NativePlaylist.get();
        NativePlaylist.Step step=list.canDecide(songKey)?list.advance(songKey):null;
        boolean hasNext=player.getNextMediaItemIndex()>=0;
        boolean materializable=step!=null&&step.hasTrack()&&canResolveNatively(step.track);
        boolean hasCandidates=list.remainingAfter(songKey)>0;
        int upstreamStatus=upstreamStatusOf(error);
        int httpStatus=upstreamStatus>0?upstreamStatus:httpStatusOf(error);
        PlaybackSkipPolicy.Kind failureKind=PlaybackSkipPolicy.classify(error.errorCode,httpStatus);
        boolean linkExhausted=linkRecovery!=null&&linkRecoveryKey.equals(songKey)&&linkRecovery.exhausted()
            &&LinkRecoveryPlan.matches(error.errorCode,httpStatus);
        // Preserve the user's already-enabled cross-provider backup, but only after the
        // primary provider's bounded URL-open recovery ladder, once per playback item.
        if(failureKind!=PlaybackSkipPolicy.Kind.GLOBAL_THROTTLE&&failureKind!=PlaybackSkipPolicy.Kind.GLOBAL_AUTH
                &&(!linkExhausted||linkRecovery.offerBackupOnce())&&recoverFromBackup(error))return true;
        String prefix=currentQualityPrefix();
        String nextPrefix=io.github.huleixin.tingyu.resolver.QqResolver.nextLowerPrefix(prefix);
        // 网易云没有 QQ 的 filename 前缀；降档按上次实际解析到的 level 往下走一档。
        boolean netease=nextPrefix.isEmpty()&&"netease".equals(providerOf(list,songKey));
        String neteaseQuality=netease
            ?io.github.huleixin.tingyu.resolver.NeteaseResolver.lowerLevelFor(songKey):"";
        NativePlaylist.Track currentTrack=list.trackFor(songKey);
        String lxQuality="";
        if(nextPrefix.isEmpty()&&neteaseQuality.isEmpty()&&currentTrack!=null
                &&SourceRouting.kindOf(currentTrack.sourceId)==SourceRouting.Kind.LX
                &&io.github.huleixin.tingyu.lx.LxRuntimeHost.INSTANCE.autoDowngrade()){
            java.util.List<String> lxSupported=io.github.huleixin.tingyu.lx.LxRuntimeHost.INSTANCE.capabilitiesFor(currentTrack.providerId);
            if(lxSupported!=null&&!lxSupported.isEmpty()){
                lxQuality=io.github.huleixin.tingyu.lx.LxPlatform.INSTANCE.nextDowngradePreference(
                    currentRequestedQuality(currentTrack),lxSupported,DecoderFallbackOffer.decoderError(error.errorCode));
            }
        }
        boolean canDowngrade=!linkExhausted&&(!nextPrefix.isEmpty()||!neteaseQuality.isEmpty()||!lxQuality.isEmpty())
            &&!downgradeTriedKey.equals(songKey);
        PlaybackSkipPolicy.Facts facts=new PlaybackSkipPolicy.Facts(error.errorCode,networkRetries,
            consecutiveSkips,list.mode(),desiredPaused,sourceId.isEmpty(),hasNext,materializable,hasCandidates);
        facts.httpStatus=httpStatus;
        facts.retryAfterMs=retryAfterMsOf(error);
        facts.canDowngrade=canDowngrade;
        facts.downgradeTried=!canDowngrade&&downgradeTriedKey.equals(songKey);
        PlaybackSkipPolicy.Decision decision=PlaybackSkipPolicy.decide(facts);
        lastSkipReason=linkExhausted?"link-recovery-exhausted":decision.reason;
        PlaybackDiagnostics.note("skip-decision",new JSObject().put("task",io.github.huleixin.tingyu.LocalAudioServer.lxTask(songUri))
            .put("code",error.errorCode).put("song",PlaybackDiagnostics.anonKey(songKey))
            .put("httpStatus",httpStatus>0?httpStatus:"?")
            .put("action",decision.action.name().toLowerCase(java.util.Locale.US))
            .put("reason",decision.reason)
            .put("retries",networkRetries).put("consecutiveSkips",consecutiveSkips)
            .put("skipCount",skipCount)
            .put("hasNext",hasNext).put("canMaterializeNext",materializable)
            .put("candidates",hasCandidates)
            .put("mode",list.mode().name().toLowerCase(java.util.Locale.US))
            .put("target",step!=null&&step.hasTrack()?PlaybackDiagnostics.anonKey(step.track.songKey):""));
        switch(decision.action){
            case STOP:
                return false;
            case SUSPEND:
                if(failureKind==PlaybackSkipPolicy.Kind.GLOBAL_THROTTLE){
                    if(!scheduleRateLimitRetry(facts.retryAfterMs))terminalPlaybackError(error,"rate-limit-retry-exhausted");
                }else terminalPlaybackError(error,decision.reason);
                return true;
            case RETRY_SAME: {
                int attempt=++networkRetries;String token=sourceId;long generation=++retryGeneration;
                String target=songKey;
                main.postDelayed(()->{
                    if(generation!=retryGeneration||!sourceId.equals(token)||desiredPaused())return;
                    if(waitForPlaybackNetwork(error))return;
                    PlaybackDiagnostics.note("skip-retry",new JSObject()
                        .put("attempt",attempt).put("song",PlaybackDiagnostics.anonKey(target))
                        .put("reason",decision.reason).put("code",error.errorCode));
                    // Only refresh URLs for online HTTP/network failures; never refresh local files,
                    // 1004 runtime check failures, or AudioSink/decoder failures.
                    if(UrlRefreshPolicy.canRefreshOnRetry(error.errorCode,target)
                        &&refreshCurrentItemBeforeRetry(target,generation,token,Math.max(0L,player.getCurrentPosition()),null))return;
                    failure=null;player.prepare();player.play();
                },Math.max(400L,attempt*800L));
                return true;
            }
            case MATERIALIZE_THEN_SKIP:
                // 队列里还没有下一首：先按用户选的音源解析一首加进来，补上了再跳。
                skipPending=true;
                superviseQueue("skip-unplayable");
                return true;
            case DOWNGRADE_RETRY: {
                // 同一首、降一档音质重取地址（RS01→F000→M800→M500）。降级也只这一轮：
                // 重新解析失败或低档也播不动，就走正常的重试/跳过路径。
                downgradeTriedKey=songKey;
                final NativePlaylist.Track self=list.trackFor(songKey);
                final String target=songKey;
                final long generation=++retryGeneration;
                final MediaItem expected=player.getCurrentMediaItem();
                final String quality=!nextPrefix.isEmpty()
                    ?io.github.huleixin.tingyu.resolver.QqResolver.qualityTokenForPrefix(nextPrefix)
                    :(!neteaseQuality.isEmpty()?neteaseQuality:lxQuality);
                if(self==null||expected==null||expected.localConfiguration==null)return false;
                // URL resolution can perform HTTP. Keep it off the Media3 application thread.
                // UI adoption changes sourceId while retaining this exact media item.
                // Playback changes, pause, stop and release still invalidate the generation.
                PlaybackRecoveryWork.start(work->main.post(work),()->{
                    io.github.huleixin.tingyu.resolver.SourceResolution resolved=null;
                    String uri=null,reason="resolve-failed";
                    try{
                        resolved=io.github.huleixin.tingyu.resolver.ResolverRegistry.get().resolve(self,quality);
                        if(resolved!=null&&resolved.ok())uri=BackgroundContinuation.get().registerForPlayback(resolved);
                        else reason=resolved==null?"no-resolution":resolved.reason;
                    }catch(Exception problem){reason=problem.getClass().getSimpleName();}
                    return new String[]{uri,reason};
                },()->!released&&generation==retryGeneration&&songKey.equals(target)
                    &&player.getCurrentMediaItem()==expected,result->{
                        final String loweredUri=result[0],failureReason=result[1];
                        if(loweredUri==null){
                            PlaybackDiagnostics.note("quality-downgrade-failed",new JSObject()
                                .put("song",PlaybackDiagnostics.anonKey(target)).put("reason",failureReason).put("nextPrefix",nextPrefix));
                            if(!desiredPaused()&&player.getNextMediaItemIndex()>=0)executeSkip("downgrade-unavailable");
                            else terminalPlaybackError(error,"downgrade-failed");
                            return;
                        }
                        JSObject tag=expected.localConfiguration.tag instanceof JSObject?copy((JSObject)expected.localConfiguration.tag):new JSObject();
                        tag.put("adoptedAt",SystemClock.elapsedRealtime());
                        MediaItem lowered=expected.buildUpon().setUri(Uri.parse(loweredUri)).setTag(tag).build();
                        int index=Math.max(0,player.getCurrentMediaItemIndex());
                        long position=player.getCurrentPosition();
                        player.replaceMediaItem(index,lowered);player.seekTo(index,position);
                        failure=null;player.prepare();if(!desiredPaused)player.play();else player.pause();
                        PlaybackDiagnostics.note("quality-downgrade",new JSObject()
                            .put("song",PlaybackDiagnostics.anonKey(target)).put("from",prefix).put("to",nextPrefix)
                            .put("httpStatus",httpStatus>0?httpStatus:"?"));
                });
                return true;
            }
            case SKIP_NEXT:
            default:
                executeSkip(lastSkipReason);
                return true;
        }
    }

    /**
     * RETRY_SAME 前把当前这首的地址刷新一遍（仅限原生续播补进的条目）。
     *
     * 在后台线程重新解析（同一首、同一音质偏好），再按「前台同构」的规则登记
     * （代理/直连由 {@link SourceResolution#proxy()} 决定），然后原位替换当前条目。
     * 重新解析或登记失败时返回 false，调用方退回原来的原地重试 —— 有界性不变。
     * 任何返回 true 的路径都已经完成 prepare/play，调用方不要再动播放器。
     */
    private boolean refreshCurrentItemBeforeRetry(String target,long generation,String token,long resumePositionMs,PlaybackException fallbackError){
        if(urlRefreshInFlight||urlRefreshRetries>=UrlRefreshPolicy.MAX_URL_REFRESH_PER_TRACK)return false;
        MediaItem current=player.getCurrentMediaItem();
        if(current==null||current.localConfiguration==null)return false;
        NativePlaylist list=NativePlaylist.get();
        final NativePlaylist.Track self=list.trackFor(target);
        if(self==null||!io.github.huleixin.tingyu.resolver.ResolverRegistry.get().canResolveNatively(self))return false;
        final String quality=currentRequestedQuality(self);
        final long credentialsRev=io.github.huleixin.tingyu.resolver.ResolverCredentials.revision();
        final long resumePosition=Math.max(0L,resumePositionMs);
        urlRefreshInFlight=true;
        urlRefreshTicket=generation;
        urlRefreshRetries++;
        Thread worker=new Thread(()->{
            io.github.huleixin.tingyu.resolver.SourceResolution resolution;
            try{resolution=io.github.huleixin.tingyu.resolver.ResolverRegistry.get().resolve(self,quality);}
            catch(Throwable error){resolution=null;}
            final io.github.huleixin.tingyu.resolver.SourceResolution fresh=resolution;
            String resolvedUri=null;
            if(fresh!=null&&fresh.ok()){
                try{resolvedUri=BackgroundContinuation.get().registerForPlayback(fresh);}
                catch(Exception ignored){}
            }
            final String refreshedUri=resolvedUri;
            main.post(()->{
                if(urlRefreshTicket==generation)urlRefreshInFlight=false;
                if(generation!=retryGeneration)return;
                if(!sourceId.equals(token)||!songKey.equals(target)||desiredPaused())return;
                MediaItem existing=player.getCurrentMediaItem();
                if(existing!=current)return;
                if(credentialsRev!=io.github.huleixin.tingyu.resolver.ResolverCredentials.revision()){
                    PlaybackDiagnostics.note("retry-refresh",new JSObject().put("refreshed",false)
                        .put("song",PlaybackDiagnostics.anonKey(target)).put("reason","account-changed"));
                    if(refreshCurrentItemBeforeRetry(target,++retryGeneration,token,resumePosition,fallbackError))return;
                    if(fallbackError!=null)terminalPlaybackError(fallbackError,"refresh-account-changed");
                    else{failure=null;player.prepare();player.play();}
                    return;
                }
                if(refreshedUri==null){
                    PlaybackDiagnostics.note("retry-refresh",new JSObject()
                        .put("song",PlaybackDiagnostics.anonKey(target)).put("refreshed",false)
                        .put("reason",fresh==null?"resolve-crashed":fresh.ok()?"register-failed":fresh.reason));
                    if(fallbackError!=null){
                        if(!handleUnplayableError(fallbackError))terminalPlaybackError(fallbackError,"refresh-failed");
                    }else{
                        failure=null;player.prepare();player.play();
                    }
                    return;
                }
                Object rawTag=existing.localConfiguration.tag;
                JSObject refreshedTag=rawTag instanceof JSObject?copy((JSObject)rawTag):new JSObject();
                refreshedTag.put("adoptedAt",SystemClock.elapsedRealtime());
                MediaItem refreshed=existing.buildUpon()
                    .setUri(Uri.parse(refreshedUri))
                    .setTag(refreshedTag).build();
                int index=Math.max(0,player.getCurrentMediaItemIndex());
                player.replaceMediaItem(index,refreshed);
                songUri=refreshedUri;
                if(resumePosition>0L)player.seekTo(index,resumePosition);
                PlaybackDiagnostics.note("retry-refresh",new JSObject()
                    .put("song",PlaybackDiagnostics.anonKey(target)).put("refreshed",true)
                    .put("positionMs",resumePosition)
                    .put("quality",fresh.quality).put("proxy",fresh.proxy()));
                failure=null;player.prepare();player.play();
            });
        },"tingyu-retry-refresh");
        worker.setDaemon(true);
        worker.start();
        return true;
    }

    /** 跳过这一首：计数、留痕、然后真的往前一首。 */
    private void executeSkip(String reason){
        if(desiredPaused()||player.getNextMediaItemIndex()<0)return;
        consecutiveSkips++;skipCount++;errorSkips++;
        failure=null;networkRetries=0;urlRefreshRetries=0;urlRefreshInFlight=false;retryGeneration++;
        noteSkip(reason,PlaybackDiagnostics.anonKey(songKey));
        player.seekToNextMediaItem();player.prepare();player.play();
    }

    /** 原生补上下一首之后，把欠着的跳步做完。 */
    private void completePendingSkip(String adopted){
        skipPending=false;
        if(desiredPaused()||player.getNextMediaItemIndex()<0)return;
        consecutiveSkips++;skipCount++;errorSkips++;
        failure=null;networkRetries=0;retryGeneration++;
        noteSkip(lastSkipReason,PlaybackDiagnostics.anonKey(songKey));
        PlaybackDiagnostics.note("skip-decision",new JSObject().put("task",io.github.huleixin.tingyu.LocalAudioServer.lxTask(songUri))
            .put("action","skip-after-native-enqueue")
            .put("reason",lastSkipReason).put("adopted",PlaybackDiagnostics.anonKey(adopted))
            .put("skipCount",skipCount));
        player.seekToNextMediaItem();player.prepare();player.play();
    }

    // ---- 诊断：路由三元组与解析能力，全部只读，不含任何凭据或 URL ----

    /** 当前曲目在逻辑歌单里的 providerId。 */
    private String songProvider(){
        NativePlaylist.Track track=NativePlaylist.get().trackFor(songKey);
        return track==null?"":track.providerId;
    }

    /** 当前曲目上用户选的播放音源（`lx:tx` / `qq-original`）。 */
    private String selectedSourceId(){
        NativePlaylist.Track track=NativePlaylist.get().trackFor(songKey);
        return track==null?"":track.sourceId;
    }

    /** 下一首实际会由哪个解析器接。 */
    private String actualResolverId(){
        NativePlaylist list=NativePlaylist.get();
        NativePlaylist.Step step=list.canDecide(songKey)?list.advance(songKey):null;
        if(step==null||!step.hasTrack())return "none";
        io.github.huleixin.tingyu.resolver.SourceResolver chosen=
            io.github.huleixin.tingyu.resolver.ResolverRegistry.get().forTrack(step.track);
        return chosen==null?"none":chosen.id();
    }

    /** 下一首原生能不能自己取到地址。 */
    private boolean nativeReady(){
        return BackgroundContinuation.get().hasResolvableSuccessor(songKey);
    }

    /** 是否正因为队列空而等待原生解析（区分"等原生"与"真的没歌了"）。 */
    private boolean awaitingNativeResolution(){
        return skipPending||(player.getMediaItemCount()-player.getCurrentMediaItemIndex()-1<=QueueSupervision.LOW_WATER
            &&!desiredPaused&&BackgroundContinuation.get().isResolving());
    }

    private void noteSkip(String reason,String target){
        lastSkipTarget=target;
        PlaybackDiagnostics.note("link-recovery-exhausted".equals(reason)?"queue-skip-unplayable":"queue-skip-error",new JSObject()
            .put("reason",reason).put("song",target)
            .put("skipCount",skipCount).put("consecutiveSkips",consecutiveSkips)
            .put("index",player.getCurrentMediaItemIndex()).put("items",player.getMediaItemCount())
            .put("remaining",Math.max(0,player.getMediaItemCount()-player.getCurrentMediaItemIndex()-1)));
    }

    // ---------------------------------------------------------------------------------
    // BackgroundContinuation.Host —— 原生续播需要的全部观测量，没有一项来自 WebView。
    // ---------------------------------------------------------------------------------
    @Override public String currentSongKey(){return currentKey();}
    @Override public boolean desiredPaused(){
        return desiredPaused||pausedByCall||!player.getPlayWhenReady();
    }
    @Override public int remaining(){
        return Math.max(0,player.getMediaItemCount()-player.getCurrentMediaItemIndex()-1);
    }
    @Override public boolean ended(){return player.getPlaybackState()==Player.STATE_ENDED;}
    @Override public long msSinceJsWindow(){
        if(lastQueueAppliedAt==0L)return -1L;
        return SystemClock.elapsedRealtime()-lastQueueAppliedAt;
    }
    @Override public boolean queueContains(String songKey){return queueContainsInternal(songKey);}
    @Override public BackgroundContinuation.Decision networkDecision(NativePlaylist.Track track){
        if(track.songKey.startsWith("online:")&&!hasUsableNetwork())
            return beginNetworkWait("next")?BackgroundContinuation.Decision.WAIT_FOR_NETWORK
                :BackgroundContinuation.Decision.NATIVE_UNAVAILABLE;
        return BackgroundContinuation.Decision.TAKE_OVER;
    }
    @Override public boolean adopt(NativePlaylist.Track track,String uri,long requestId,long generation){
        return adoptContinuation(track,uri,requestId,generation);
    }
    @Override public boolean adopt(NativePlaylist.Track track,String uri,long requestId,long generation,
                                   io.github.huleixin.tingyu.resolver.SourceResolution source){
        return adoptContinuation(track,uri,requestId,generation,source);
    }
    @Override public boolean adopt(NativePlaylist.Track track,String uri,long requestId,long generation,
                                   io.github.huleixin.tingyu.resolver.SourceResolution source,String requestedQuality){
        return adoptContinuation(track,uri,requestId,generation,source,requestedQuality);
    }
    @Override public void rearmSupervision(long delayMs){
        main.removeCallbacks(nativeRetryTick);
        main.postDelayed(nativeRetryTick,delayMs);
    }
    @Override public void runOnMain(Runnable action){main.post(action);}

    /** 当前位置之后（含当前项）是否已经有这首歌。用于原生与 JS 两条通道的去重。 */
    private boolean queueContainsInternal(String songKey){
        if(songKey==null||songKey.isEmpty())return false;
        for(int i=player.getCurrentMediaItemIndex();i<player.getMediaItemCount();i++){
            MediaItem item=player.getMediaItemAt(i);
            if(item!=null&&songKey.equals(item.mediaId))return true;
        }
        return false;
    }

    /**
     * 这一项是不是原生自己取到地址放进来的（而不是 JS 窗口给的）。
     *
     * 区别只在「谁保证它有地址」：JS 窗口项由 JS 负责，窗口换代就该整体替换；
     * 原生接管项是已经解析完成的，一次解析不出东西的窗口不能把它带走。
     */
    private static boolean isAdoptedContinuation(MediaItem item){
        if(item==null||item.localConfiguration==null)return false;
        Object tag=item.localConfiguration.tag;
        return tag instanceof JSObject&&((JSObject)tag).optBoolean("nativeContinuation",false);
    }

    /** 当前曲之后是否已经有一首原生接管好的（=后台续播的把握）。诊断用。 */
    private boolean hasAdoptedAhead(){
        for(int i=player.getCurrentMediaItemIndex()+1;i<player.getMediaItemCount();i++){
            if(isAdoptedContinuation(player.getMediaItemAt(i)))return true;
        }
        return false;
    }

    /** 服务重建后补一次：把当前曲重新交给歌曲信息调度器（不换代次）。 */
    public static void scheduleSongInfoForCurrent(){
        try{
            NativeAudioEngine engine=instance;
            if(engine==null||engine.sourceId.isEmpty()||engine.player==null)return;
            if(Looper.myLooper()!=Looper.getMainLooper()){engine.main.post(NativeAudioEngine::scheduleSongInfoForCurrent);return;}
            engine.scheduleSongInfo(engine.player.getCurrentMediaItem());
        }catch(Throwable ignored){
            // 补一次信息失败不是播放错误：服务已经恢复了，别让它再塌一次。
        }
    }

    /**
     * 把「当前曲 + 后面两首」交给原生的歌曲信息调度器。
     *
     * <p>身份只认 Media3 当前的 MediaItem，顺序只认 Media3 的真实队列 —— 随机播放时队列本身
     * 已经是洗好的顺序，所以这里不需要（也不应该）再问 JS「下一首是谁」。
     */
    private void scheduleSongInfo(MediaItem item){
        // 「顺带把歌词/封面准备好」是增值动作，不是播放的前置条件。它跑在播放装载与换歌的
        // 主线程上，任何异常都不能传导到播放本身（之前正是这里能把进程带走）。
        try{
            if(item==null||item.localConfiguration==null||!(item.localConfiguration.tag instanceof JSObject))return;
            if(!decoderClaimed)StageProRuntime.mediaTrack(context,item.mediaId,io.github.huleixin.tingyu.RearNativeTrack.epoch(),
                    sourceId,(JSObject)item.localConfiguration.tag,player.isPlaying(),stageVersionFor(item.localConfiguration));
            SongInfoLoader loader=SongInfoLoader.attach(context);
            int generation=loader.generation();
            SongInfo current=SongInfo.fromTag((JSObject)item.localConfiguration.tag,generation);
            if(current==null)return;
            current=withPlaylistArtwork(current);
            java.util.ArrayList<SongInfo> upcoming=new java.util.ArrayList<>(2);
            for(int i=player.getCurrentMediaItemIndex()+1;i<player.getMediaItemCount()&&upcoming.size()<2;i++){
                MediaItem next=player.getMediaItemAt(i);
                if(next==null||next.localConfiguration==null||!(next.localConfiguration.tag instanceof JSObject))continue;
                SongInfo info=SongInfo.fromTag((JSObject)next.localConfiguration.tag,generation);
                if(info!=null)upcoming.add(withPlaylistArtwork(info));
            }
            // Media3 窗口只是「已解析地址的几首」，低水位时可能只剩 1 首甚至 0 首 ——
            // 歌词/封面的预取深度不能跟着窗口深度缩水。窗口不足 2 首时用逻辑歌单
            // 补齐（随机播放时它也是洗好的真实顺序），查到的歌仍以 songKey 去重。
            upcoming = fillUpcomingFromPlaylist(current, upcoming, generation);
            loader.onTrackChanged(current,upcoming);
        }catch(Throwable error){
            try{
                io.github.huleixin.tingyu.CrashDiagnostics.record(context,"engine-songinfo","main",error);
                PlaybackDiagnostics.note("songinfo-failure",new JSObject()
                    .put("source","engine-schedule").put("error",error.getClass().getSimpleName()));
            }catch(Throwable ignored){}
        }
    }

    /**
     * Media3 窗口不足 2 首时，用逻辑歌单把预取窗口补齐到「当前曲+后 2 首」。
     *
     * <p>纯函数（可 JVM 直测）：只读 {@link NativePlaylist}，去重靠 songKey，
     * guard 兜底保证在 wrap+全重复的退化歌单上也不会死循环。
     * 返回的列表直接交给 {@link SongInfoLoader}，不需要再过 {@link #withPlaylistArtwork} ——
     * {@code Track.artwork} 本来就来自同一份逻辑歌单。
     */
    static java.util.ArrayList<SongInfo> fillUpcomingFromPlaylist(SongInfo current,
            java.util.ArrayList<SongInfo> upcoming, int generation){
        int guard=0;
        for(int offset=upcoming.size()+1;upcoming.size()<2&&guard<16;offset++,guard++){
            NativePlaylist.Track next=NativePlaylist.get().lookahead(current.songKey,offset);
            if(next==null)break;
            SongInfo info=SongInfo.fromTrack(next,generation);
            if(info==null)continue;
            boolean duplicate=info.songKey.equals(current.songKey);
            if(!duplicate)for(SongInfo seen:upcoming)if(seen.songKey.equals(info.songKey)){duplicate=true;break;}
            if(!duplicate)upcoming.add(info);
        }
        return upcoming;
    }

    /**
     * tag 里没有封面地址时，回到**当前**的逻辑歌单按 songKey 再查一次。
     *
     * <p>队列里的 MediaItem 带的是它入队那一刻的 tag。旧版本同步交上来的 `artwork` 恒为空，
     * 即使之后 JS 用正确字段重新同步，队列里那一项的 tag 也不会变 —— 切到它时封面仍然缺。
     * 逻辑歌单是按 songKey 索引的最新副本，用它补齐即可；查不到就保持空，不乱猜图。
     */
    private SongInfo withPlaylistArtwork(SongInfo info){
        if(info==null||!info.artworkUrl.isEmpty())return info;
        String artwork=io.github.huleixin.tingyu.playback.NativePlaylist.get().artworkFor(info.songKey);
        if(artwork==null||artwork.isEmpty())return info;
        PlaybackDiagnostics.note("artwork-uri",new JSObject()
            .put("song",PlaybackDiagnostics.anonKey(info.songKey))
            .put("state","from-playlist"));
        return info.withArtwork(artwork);
    }

    private JSObject applyQueue(JSObject value){
        if(value.optBoolean("browserFallback")&&nativeReady())
            return new JSObject().put("accepted",false).put("reason","native-owns-successor");
        String anchor=value.optString("songKey");
        org.json.JSONArray entries=value.optJSONArray("tracks");
        // `verdict` is the three-valued answer; `continues` is the legacy boolean. A resolver
        // that could not decide (aborted, anchor not found, every candidate failed) must not be
        // able to declare the playlist finished - that single conversion is what turned one lost
        // window into a session that never asked for another.
        QueueSupervision.Continuation verdict=QueueSupervision.Continuation.parse(
            value.has("verdict")?value.optString("verdict"):null,value.optBoolean("continues",true));
        long generation=value.optLong("generation",-1L);
        if(generation>=0&&generation<supervision.generation()){
            queueStale++;queueRejected++;
            PlaybackDiagnostics.note("queue-stale-generation",new JSObject().put("generation",generation)
                .put("generationNow",supervision.generation()).put("song",PlaybackDiagnostics.anonKey(songKey)));
            return new JSObject().put("accepted",false).put("reason","stale-generation");
        }
        java.util.ArrayList<MediaItem> items=new java.util.ArrayList<>();
        java.util.ArrayList<String> ids=new java.util.ArrayList<>();
        int rejected=0;
        if(entries!=null)for(int i=0;i<Math.min(1000,entries.length());i++){
            org.json.JSONObject raw=entries.optJSONObject(i);if(raw==null)break;
            Uri uri=Uri.parse(raw.optString("uri"));
            if(!PlaybackUriPolicy.supports(raw.optString("uri"))||raw.optString("songKey").isEmpty()){rejected++;continue;}
            JSObject tag=copy(raw);
            if(QualityPreference.hasProfiles()&&tag.optString("songKey").startsWith("online:")){
                NativePlaylist.Track logical=NativePlaylist.get().trackFor(tag.optString("songKey"));
                String requested=tag.optString("qualityPreference");
                if(logical!=null&&!QualityPreference.get(logical).equals(requested)){
                    // A previous-network asynchronous refill is not a finished queue.
                    return new JSObject().put("accepted",false).put("reason","stale-quality-profile");
                }
            }
            // 队列窗口的 tag 只有 `coverUrl`。原生其余读封面的人（服务、歌曲信息调度器）
            // 两个名字都认，但把这份 tag 再读出来的人可能只认 `artwork` —— 这里补齐，
            // 让一个 MediaItem 无论从哪条路径进来，封面字段都是完整的。
            if(tag.optString("artwork","").isEmpty()&&!tag.optString("coverUrl","").isEmpty()){
                tag.put("artwork",tag.optString("coverUrl"));
            }
            if(tag.optString("coverUrl","").isEmpty()&&!tag.optString("artwork","").isEmpty()){
                tag.put("coverUrl",tag.optString("artwork"));
            }
            items.add(new MediaItem.Builder().setUri(uri).setMediaId(tag.optString("songKey")).setTag(tag).build());
            ids.add(tag.optString("songKey"));
        }
        java.util.ArrayList<String> nativeIds=new java.util.ArrayList<>();
        for(int i=0;i<player.getMediaItemCount();i++)nativeIds.add(player.getMediaItemAt(i).mediaId);
        QueueLedger.Plan plan=QueueLedger.reconcile(nativeIds,player.getCurrentMediaItemIndex(),anchor,ids);
        if(!plan.accepted){
            queueStale++;queueRejected++;
            PlaybackDiagnostics.note("queue-stale",new JSObject().put("anchor",PlaybackDiagnostics.anonKey(anchor))
                .put("song",PlaybackDiagnostics.anonKey(songKey)).put("offered",items.size())
                .put("verdict",verdict.name().toLowerCase(java.util.Locale.US)).put("nudges",staleNudges));
            // A window we cannot reconcile says nothing trustworthy about the playlist either, so
            // its verdict is deliberately dropped. The important part is that we keep asking: a
            // stale anchor means JS is alive but looking at an older item, which one more window
            // built from the engine's own position fixes. Going quiet here was the old behaviour
            // and it is exactly the state a drained session never came back from.
            if(nativeReady()){
                superviseQueue("stale-browser-window");
            }else if(!NativePlaylist.get().needsBrowserBeforePlay()&&staleNudges++<MAX_STALE_NUDGES){
                requestWindow("stale-anchor");
            }
            return new JSObject().put("accepted",false).put("reason","stale-anchor");
        }
        // Explicit source revocation differs from an unresolved empty window.
        // It is accepted only after the generation and current-anchor checks above.
        if(value.optBoolean("invalidateResolved",false)){
            int afterCurrent=player.getCurrentMediaItemIndex()+1;
            if(afterCurrent<player.getMediaItemCount())player.removeMediaItems(afterCurrent,player.getMediaItemCount());
        }
        if(generation>=0)supervision.continuation(verdict,generation);
        else supervision.continuation(verdict,supervision.generation());
        lastVerdict=verdict.name().toLowerCase(java.util.Locale.US);
        int start=plan.trim;
        if(start>0)items=new java.util.ArrayList<>(items.subList(start,items.size()));
        // Settings/planner updates may keep identical URIs. Refresh only processing metadata,
        // retaining the MediaItems and their buffered decoders instead of removing/reloading them.
        java.util.HashMap<String,MediaItem> processingItems=new java.util.HashMap<>();
        for(MediaItem offered:items)processingItems.put(offered.mediaId,offered);
        for(int i=player.getCurrentMediaItemIndex()+1;i<player.getMediaItemCount();i++){
            MediaItem existing=player.getMediaItemAt(i),offered=processingItems.get(existing.mediaId);
            if(offered==null||existing.localConfiguration==null||offered.localConfiguration==null
                ||!existing.localConfiguration.uri.equals(offered.localConfiguration.uri)
                ||!(existing.localConfiguration.tag instanceof org.json.JSONObject)||!(offered.localConfiguration.tag instanceof org.json.JSONObject))continue;
            org.json.JSONObject oldTag=(org.json.JSONObject)existing.localConfiguration.tag,newTag=(org.json.JSONObject)offered.localConfiguration.tag;
            try{oldTag.put("replayGain",newTag.optDouble("replayGain",1));oldTag.put("transition",newTag.optJSONObject("transition"));}catch(org.json.JSONException ignored){}
        }
        boolean wasEnded=player.getPlaybackState()==Player.STATE_ENDED;
        int next=player.getCurrentMediaItemIndex()+1;
        int before=player.getMediaItemCount();
        int removed=0,preserved=0,actuallyAdded=0;
        String droppedFirst="",droppedAdopted="",addedFirst=items.isEmpty()?"":items.get(0).mediaId;
        // 空窗口的意思是「这一轮一首都没解析出来」，不是「当前曲后面应该清空」。
        //
        // 老代码无条件 `removeMediaItems(next, count)` 再 `addMediaItems(items)`：只要 JS 那次
        // 窗口一首都没解析出来（备用域名挂了、网络被掐、候选全跳过），就会把原生已经接管、
        // 已经握着可播放地址的下一首一起删掉。真机 1.3.50 的
        // `queue-replenish accepted=0 removed=1` → 剩余 1 首变 0 首 → 播完当前曲 queue-exhausted
        // 就是这一行，与 QueueLedger 里「空窗口是合法答案，不是拒绝」的约定相反。
        if(!items.isEmpty()){
            java.util.HashSet<String> offered=new java.util.HashSet<>();
            for(MediaItem item:items)offered.add(item.mediaId);
            java.util.ArrayList<String> afterIds=new java.util.ArrayList<>();
            java.util.ArrayList<Boolean> afterAdopted=new java.util.ArrayList<>();
            for(int i=next;i<player.getMediaItemCount();i++){
                MediaItem existing=player.getMediaItemAt(i);
                afterIds.add(existing==null?"":existing.mediaId);
                afterAdopted.add(isAdoptedContinuation(existing));
                if(existing!=null&&droppedFirst.isEmpty())droppedFirst=existing.mediaId;
            }
            QueuePrune.Plan prune=QueuePrune.plan(afterIds,afterAdopted,offered);
            if(prune.replace&&next<=player.getMediaItemCount()){
                java.util.ArrayList<MediaItem> keep=new java.util.ArrayList<>();
                java.util.HashSet<String> keptIds=new java.util.HashSet<>();
                if(next<player.getMediaItemCount()){
                    for(int index:prune.keepIndices){
                        MediaItem existing=player.getMediaItemAt(next+index);
                        if(existing!=null){
                            keep.add(existing);
                            keptIds.add(existing.mediaId);
                            if(droppedAdopted.isEmpty())droppedAdopted=existing.mediaId;
                        }
                    }
                    // 已接管项与 JS 窗口同曲时只保留一份：旧代码把同名项删了重加，队列在
                    // queue-diff 里反复 removed/added 抖动，还可能把原生握着的可用地址换掉。
                    // 与保留项重复的窗口项直接丢弃，不参与"删除后重加"。
                    int beforeDedupe=items.size();
                    java.util.ArrayList<MediaItem> deduped=new java.util.ArrayList<>();
                    for(MediaItem item:items){
                        if(item!=null&&keptIds.contains(item.mediaId))continue;
                        deduped.add(item);
                    }
                    int dedupedOut=beforeDedupe-deduped.size();
                    items=deduped;
                    removed=player.getMediaItemCount()-next;
                    player.removeMediaItems(next,player.getMediaItemCount());
                    if(dedupedOut>0)PlaybackDiagnostics.note("queue-dedupe",new JSObject()
                        .put("dropped",dedupedOut).put("preserved",keep.size()));
                }
                if(!items.isEmpty()){
                    player.addMediaItems(items);
                    actuallyAdded=items.size();
                }
                if(!keep.isEmpty()){player.addMediaItems(keep);preserved=keep.size();}
            }
        }
        queueAccepted++;
        staleNudges=0;
        int remaining=Math.max(0,player.getMediaItemCount()-player.getCurrentMediaItemIndex()-1);
        if(remaining>0&&!items.isEmpty())lastQueueAppliedAt=SystemClock.elapsedRealtime();
        PlaybackDiagnostics.note("queue-replenish",new JSObject().put("accepted",actuallyAdded).put("rejected",rejected)
            .put("trimmed",start).put("removed",removed).put("preserved",preserved).put("items",player.getMediaItemCount())
            .put("index",player.getCurrentMediaItemIndex()).put("remaining",remaining)
            .put("verdict",verdict.name().toLowerCase(java.util.Locale.US)).put("continues",supervision.continues())
            .put("generation",supervision.generation()).put("wasEnded",wasEnded)
            // 空窗口时 removed 必然为 0（没动队列），这一位让报告能直接读出"是空窗口，不是删了"
            .put("emptyWindow",items.isEmpty()));
        PlaybackDiagnostics.note("queue-diff",new JSObject()
            .put("before",before).put("after",player.getMediaItemCount())
            .put("removed",removed).put("preserved",preserved).put("added",actuallyAdded)
            .put("droppedFirst",PlaybackDiagnostics.anonKey(droppedFirst))
            .put("droppedAdopted",PlaybackDiagnostics.anonKey(droppedAdopted))
            .put("addedFirst",PlaybackDiagnostics.anonKey(addedFirst))
            .put("generation",supervision.generation()).put("source","js-window"));
        lastQueueRemoved=removed;lastQueuePreserved=preserved;lastQueueAdded=actuallyAdded;
        lastQueueDroppedAdopted=droppedAdopted;lastQueueAddedFirst=addedFirst;
        lastQueueDiffAtMs=SystemClock.elapsedRealtime();
        if(items.isEmpty()){
            // 这一轮一首都没解析出来。如果后面还有已备好的（JS 早先给的窗口项或原生接管的），
            // 就不算危机：按正常低水位节奏等下一个窗口，不要 1.5 秒一次地催。
            if(remaining>QueueSupervision.LOW_WATER){
                supervision.satisfied();
                return new JSObject().put("accepted",true).put("remaining",remaining).put("emptyWindow",true);
            }
            // A stream of empty replies cannot reset the bounded recovery schedule.
            superviseQueue("empty-window");
            return new JSObject().put("accepted",true).put("remaining",remaining).put("emptyWindow",true);
        }
        if(wasEnded)resumeFromWindow();
        else if(remaining>QueueSupervision.LOW_WATER)supervision.satisfied();
        return new JSObject().put("accepted",true).put("remaining",remaining);
    }
    /**
     * The gap is what a background session used to die in. Adding items to an ended Media3
     * playlist does not restart it by itself, so the player is moved onto the first new item
     * explicitly - but only while the user still wants sound.
     */
    private void resumeFromWindow(){
        if(desiredPaused()||sourceId.isEmpty()){supervision.satisfied();return;}
        if(player.getMediaItemCount()<=player.getCurrentMediaItemIndex()+1){supervision.satisfied();return;}
        supervision.satisfied();
        continuationExhausted=false;
        PlaybackDiagnostics.note("queue-resume",new JSObject().put("song",PlaybackDiagnostics.anonKey(songKey))
            .put("index",player.getCurrentMediaItemIndex()).put("items",player.getMediaItemCount()));
        main.removeCallbacks(superviseTick);
        errorSkips=0;
        player.seekTo(player.getCurrentMediaItemIndex()+1,0L);
        player.prepare();
        player.play();
        releaseHandoff();
    }
    /**
     * Native owns ordinary refill from Media3 callbacks and resource retry completion.
     * The older bounded browser protocol remains available for an explicit compatibility decision.
     */
    private void superviseQueue(String reason){
        if (!mediaPlannedKey.isEmpty()) return;
        if(offeredDecoderFailure!=null&&decoderFallback.current(sourceId,songKey,decoderTicket,retryGeneration,desiredPaused))return;
        if(sourceId.isEmpty() || songKey.equals(cancelledRecoveryAnchor))return;
        int remaining=Math.max(0,player.getMediaItemCount()-player.getCurrentMediaItemIndex()-1);
        boolean ended=player.getPlaybackState()==Player.STATE_ENDED;
        BackgroundContinuation.Decision decision=BackgroundContinuation.get().consider(this,reason);
        if(decision!=BackgroundContinuation.Decision.FALLBACK_TO_JS){
            main.removeCallbacks(superviseTick);
            if((ended||skipPending)&&!desiredPaused()&&remaining==0
                    &&(decision==BackgroundContinuation.Decision.TAKE_OVER
                    ||decision==BackgroundContinuation.Decision.WAIT_FOR_NETWORK
                    ||decision==BackgroundContinuation.Decision.NATIVE_UNAVAILABLE)){
                supervision.continuation(true,supervision.generation());
                QueueSupervision.Action action=supervision.evaluate(songKey,remaining,true,false,SystemClock.elapsedRealtime());
                if(action==QueueSupervision.Action.WAIT)
                    io.github.huleixin.tingyu.FoliaPlaybackService.nativePlaybackChanged(true);
                if(decision==BackgroundContinuation.Decision.NATIVE_UNAVAILABLE){
                    publishContinuationUnavailable("native-resolution-exhausted");
                }else if(continuationExhausted){
                    continuationExhausted=false;
                    io.github.huleixin.tingyu.FoliaPlaybackService.nativePlaybackChanged(true);
                }
            }else{
                supervision.satisfied();
                continuationExhausted=false;
                if(ended)releaseHandoff();
            }
            return;
        }
        // Hooks must run exactly on their existing JS ended path. Do not preload around them.
        if(NativePlaylist.get().needsBrowserBeforePlay()){
            supervision.satisfied();
            continuationExhausted=false;
            if(ended)releaseHandoff();
            return;
        }
        if(!supervision.continues())supervision.continuation(true,supervision.generation());
        QueueSupervision.Action action=supervision.evaluate(songKey,remaining,ended,desiredPaused(),SystemClock.elapsedRealtime());
        jsSilentAtAsk=lastJsCommandAt==0L?-1L:SystemClock.elapsedRealtime()-lastJsCommandAt;
        switch(action){
            case REQUEST:
                PlaybackDiagnostics.note("queue-request",new JSObject().put("reason",reason)
                    .put("song",PlaybackDiagnostics.anonKey(songKey)).put("remaining",remaining)
                    .put("index",player.getCurrentMediaItemIndex()).put("items",player.getMediaItemCount())
                    .put("jsSilentMs",jsSilentAtAsk));
                emit("queue-request",false);
                break;
            case WAIT:
                PlaybackDiagnostics.note("queue-wait",new JSObject().put("reason",reason)
                    .put("song",PlaybackDiagnostics.anonKey(songKey)).put("positionMs",Math.max(0,player.getCurrentPosition()))
                    .put("index",player.getCurrentMediaItemIndex()).put("items",player.getMediaItemCount())
                    .put("budget",QueueSupervision.retryBudget()).put("jsSilentMs",jsSilentAtAsk));
                // Bounded CPU window so a merely throttled (not dead) WebView gets its chance to
                // answer; nothing is held once the budget or the retry schedule runs out.
                if(handoffWake!=null)handoffWake.acquire(15_000L);
                io.github.huleixin.tingyu.FoliaPlaybackService.nativePlaybackChanged(true);
                emit("queue-wait",false);
                break;
            case RETRY:
                emit("queue-request",false);
                break;
            default:
                break;
        }
        long delay=supervision.retryDelay(SystemClock.elapsedRealtime());
        main.removeCallbacks(superviseTick);
        if(delay>=0)main.postDelayed(superviseTick,delay);
        else if(supervision.waiting())publishContinuationUnavailable("browser-refill-exhausted");
    }
    private void publishContinuationUnavailable(String cause){
        if(continuationExhausted)return;
        continuationExhausted=true;
        requestedNextFrom="";
        releaseHandoff();
        PlaybackDiagnostics.note("queue-wait-exhausted",new JSObject().put("reason",cause)
            .put("song",PlaybackDiagnostics.anonKey(songKey)).put("retries",supervision.retries())
            .put("index",player.getCurrentMediaItemIndex()).put("items",player.getMediaItemCount()));
        io.github.huleixin.tingyu.FoliaPlaybackService.nativePlaybackChanged(true);
        emit("state",false);
    }
    /**
     * Any command from the WebView proves the renderer is running again. A drained session whose
     * retry budget had already run out is restarted from here instead of waiting for the user to
     * reopen the app - which was, until now, the only thing that ever restarted it.
     */
    private void noteLiveness(String reason){
        if(supervision.liveness(SystemClock.elapsedRealtime())){
            continuationExhausted=false;
            PlaybackDiagnostics.note("queue-rearm",new JSObject().put("reason",reason)
                .put("song",PlaybackDiagnostics.anonKey(songKey))
                .put("index",player.getCurrentMediaItemIndex()).put("items",player.getMediaItemCount())
                .put("rearms",supervision.livenessRearms()));
            superviseQueue("liveness");
        }
    }
    /** Explicit "please rebuild the window from my current item" nudge. */
    private void requestWindow(String reason){
        if(sourceId.isEmpty())return;
        PlaybackDiagnostics.note("queue-request",new JSObject().put("reason",reason)
            .put("song",PlaybackDiagnostics.anonKey(songKey)));
        emit("queue-request",false);
    }
    private void configure(JSObject value){
        fade=value.optBoolean("fade",fade);analysisRequested=value.optBoolean("analysis",analysisRequested);applyStageSpectrumPolicy();
        if(value.optJSONObject("equalizer")!=null)equalizerSettings=copy(value.optJSONObject("equalizer"));
        if(value.has("replayGain"))replayGain=value.optDouble("replayGain",1);
        boolean bitPerfectBypass=io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(context).isBitPerfectBypassRequired();
        activeDeck.processing.setBitPerfectBypass(false);
        activeDeck.usbProcessing.setBitPerfectBypass(bitPerfectBypass);
        activeDeck.processing.configure(equalizerSettings,replayGain);
        if(mixer!=null)mixer.configure(value.optJSONObject("mix"));
        if(value.has("volume")){volume=(float)Math.max(0,Math.min(1,value.optDouble("volume",volume)));if(mixer==null||!mixer.overlapping())player.setVolume(bitPerfectBypass?1.0f:volume);}
        player.setRepeatMode(value.optBoolean("loop",false)?Player.REPEAT_MODE_ONE:Player.REPEAT_MODE_OFF);
        interactive=value.optBoolean("interactive",interactive);
        outputPolicy.request(interactive,castEncoder!=null||castLocalMuted||spectrum.enabled||activeDeck.processing.needed()||(mixer!=null&&mixer.enabled())||bitPerfectBypass);
        applyOutputPolicy(!player.getPlayWhenReady()||player.getPlaybackState()==Player.STATE_IDLE||player.getPlaybackState()==Player.STATE_ENDED);
        refreshUsbPipelineTelemetry();
    }
    private void refreshUsbPipelineTelemetry(){
        try{
            io.github.huleixin.tingyu.playback.usb.AudioOutputManager usbMgr=io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(context);
            JSObject spec=audioSpecSnapshot();
            androidx.media3.common.Format decoded=player==null?null:player.getAudioFormat();
            boolean dspNeeded=activeDeck!=null&&(isBitPerfectBypassActive()?activeDeck.usbProcessing.needed():activeDeck.processing.needed());
            boolean userHasDsp=activeDeck!=null&&activeDeck.processing.hasUserDspConfigured();
            boolean mixEnabled=mixer!=null&&mixer.enabled();
            usbMgr.notifySourceAndDecodedFormat(spec,decoded,dspNeeded,userHasDsp,replayGain,volume,mixEnabled,decoderClaimed);
        }catch(Exception ignored){}
    }
    private void applyOutputPolicy(boolean safeBoundary){
        int mode=outputPolicy.change(safeBoundary);if(mode<0)return;
        PlaybackTestDiagnostics.note("output-policy",new JSObject().put("offloadPreference",mode).put("safeBoundary",safeBoundary).put("interactive",interactive).put("analysis",spectrum.enabled));
        PlaybackDiagnostics.note("output-policy",new JSObject().put("offloadPreference",mode).put("safeBoundary",safeBoundary));
        player.setTrackSelectionParameters(player.getTrackSelectionParameters().buildUpon().setAudioOffloadPreferences(
            new TrackSelectionParameters.AudioOffloadPreferences.Builder().setAudioOffloadMode(mode).build()).build());
    }
    private boolean isBitPerfectBypassActive(){
        try{return io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(context).isBitPerfectBypassRequired();}
        catch(Exception ignored){return false;}
    }
    private static boolean castLocalItem(MediaItem item){
        if(item==null||!item.mediaId.startsWith("local:")||item.localConfiguration==null||item.localConfiguration.drmConfiguration!=null)return false;
        android.net.Uri uri=item.localConfiguration.uri;String scheme=uri.getScheme();
        return "content".equalsIgnoreCase(scheme)||"file".equalsIgnoreCase(scheme)||io.github.huleixin.tingyu.LocalAudioServer.ownsLocalPlaybackUri(uri);
    }
    /** Main-thread checks: only local, clear, ordinary PCM can be forwarded by this experimental path. */
    public String castIncompatibility(){
        if(released||sourceId.isEmpty()||player.getCurrentMediaItem()==null||decoderClaimed)return "no_native_pcm";
        MediaItem.LocalConfiguration local=player.getCurrentMediaItem().localConfiguration;
        if(local==null||local.drmConfiguration!=null)return "protected_source";
        if(!castLocalItem(player.getCurrentMediaItem()))return "source_not_verified_for_cast";
        for(int i=0;i<player.getMediaItemCount();i++)if(!castLocalItem(player.getMediaItemAt(i)))return "source_not_verified_for_cast";
        if(Math.abs(player.getPlaybackParameters().speed-1f)>0.001f)return "unsupported_playback_speed";
        if(mixer!=null&&(mixer.enabled()||mixer.overlapping()))return "automix_enabled";
        io.github.huleixin.tingyu.playback.usb.AudioOutputManager usb=io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(context);
        if(usb.wantsExclusivePcm()||isBitPerfectBypassActive())return "usb_exclusive";
        String unavailable=stageOutputUnavailable();return unavailable.isEmpty()?null:unavailable;
    }
    /** Returns null only when the real decoder can use the cast tap; no volume/user-setting writes. */
    public String beginCastPcm(io.github.huleixin.tingyu.cast.CastAvEncoder encoder){return beginCastPcm(encoder,false);}
    public String beginCastPcm(io.github.huleixin.tingyu.cast.CastAvEncoder encoder,boolean seekAnchor){
        return beginCastPcm(encoder,seekAnchor,-1);
    }
    public String beginCastPcm(io.github.huleixin.tingyu.cast.CastAvEncoder encoder,boolean seekAnchor,long requestedAnchorMs){
        if(castEncoder!=null)return "cast_already_active";
        String error=castIncompatibility();if(error!=null)return error;
        if(!player.isPlaying())return "playback_not_active";
        castEncoder=encoder;activeDeck.pcm();applyStageSpectrumPolicy();attachCastAnchor(encoder,seekAnchor,requestedAnchorMs);return null;
    }
    /** Replace the decoder observer without a mute gap during a seek/track session restart. */
    public String replaceCastPcm(io.github.huleixin.tingyu.cast.CastAvEncoder encoder){return replaceCastPcm(encoder,false);}
    public String replaceCastPcm(io.github.huleixin.tingyu.cast.CastAvEncoder encoder,boolean seekAnchor){
        return replaceCastPcm(encoder,seekAnchor,-1);
    }
    public String replaceCastPcm(io.github.huleixin.tingyu.cast.CastAvEncoder encoder,boolean seekAnchor,long requestedAnchorMs){
        if(castEncoder==null)return beginCastPcm(encoder,seekAnchor,requestedAnchorMs);
        String error=castIncompatibility();if(error!=null)return error;
        castEncoder=encoder;activeDeck.pcm();applyStageSpectrumPolicy();attachCastAnchor(encoder,seekAnchor,requestedAnchorMs);return null;
    }
    private void attachCastAnchor(io.github.huleixin.tingyu.cast.CastAvEncoder encoder,boolean seekAnchor,long requestedAnchorMs){
        long position=Math.max(0,player.getCurrentPosition());
        if(seekAnchor){
            // A tiny rewind forces a distinct seek and a new decoder/AudioSink flush, avoiding
            // the already-buffered native AudioTrack lead. Never manufacture a PCM clock.
            long anchor=requestedAnchorMs>=0?requestedAnchorMs:Math.max(0,position-100);
            long mediaDuration=player.getDuration();
            if(mediaDuration>0)anchor=Math.min(anchor,Math.max(0,mediaDuration-1));
            // A nonzero exact same-position seek may be coalesced by the decoder; a 1ms
            // rewind establishes a new sink flush without skipping the user's target seconds.
            if(anchor==position&&position>0)anchor=position-1;
            encoder.setAnchorMediaPositionMs(anchor);
            if(position==anchor){spectrum.setCastTap(encoder,castLocalMuted);return;}
            spectrum.armCastTap(encoder,castLocalMuted);castAnchorPendingMs=anchor;player.seekTo(anchor);
        }else{encoder.setAnchorMediaPositionMs(position);spectrum.setCastTap(encoder,castLocalMuted);}
    }
    public void setCastLocalMuted(boolean muted){castLocalMuted=muted;spectrum.setCastTap(castEncoder,muted);}
    public void endCastPcm(){castAnchorPendingMs=-1;castEncoder=null;castLocalMuted=false;spectrum.setCastTap(null,false);applyStageSpectrumPolicy();}
    private float targetPlayerVolume(){return isBitPerfectBypassActive()?1.0f:volume;}
    private boolean needsClock(){return player.getPlayWhenReady()&&player.getPlaybackState()!=Player.STATE_ENDED&&player.getPlayerError()==null;}
    private void cancelFade(){
        fadeGeneration++;
        if((mixer==null||!mixer.overlapping())&&player!=null)player.setVolume(targetPlayerVolume());
    }

    private void armBufferingWatchdog(){
        if(bufferingStartedAt>0&&songKey.equals(bufferingSongKey))return;
        cancelBufferingWatchdog();
        bufferingStartedAt=SystemClock.elapsedRealtime();
        bufferingStartPosMs=Math.max(0L,player.getCurrentPosition());
        bufferingSongKey=songKey;
        main.postDelayed(bufferingWatchdog,BUFFERING_STALL_TIMEOUT_MS);
    }

    private void cancelBufferingWatchdog(){
        main.removeCallbacks(bufferingWatchdog);
        bufferingStartedAt=0L;
        bufferingStartPosMs=0L;
        bufferingSongKey="";
    }

    private void onBufferingStallTimeout(){
        if(released||sourceId.isEmpty()||desiredPaused()||!player.getPlayWhenReady())return;
        if(player.getPlaybackState()!=Player.STATE_BUFFERING
                ||player.getPlaybackSuppressionReason()!=Player.PLAYBACK_SUPPRESSION_REASON_NONE){
            cancelBufferingWatchdog();
            return;
        }
        long pos=Math.max(0L,player.getCurrentPosition());
        if(songKey.equals(bufferingSongKey)&&Math.abs(pos-bufferingStartPosMs)>500L){
            bufferingStartedAt=SystemClock.elapsedRealtime();
            bufferingStartPosMs=pos;
            main.postDelayed(bufferingWatchdog,BUFFERING_STALL_TIMEOUT_MS);
            return;
        }
        long elapsedMs=bufferingStartedAt>0?SystemClock.elapsedRealtime()-bufferingStartedAt:BUFFERING_STALL_TIMEOUT_MS;
        cancelBufferingWatchdog();
        PlaybackDiagnostics.note("buffering-stall",new JSObject()
            .put("song",PlaybackDiagnostics.anonKey(songKey))
            .put("provider",songProvider())
            .put("elapsedMs",elapsedMs)
            .put("positionMs",pos)
            .put("index",player.getCurrentMediaItemIndex())
            .put("remaining",Math.max(0,player.getMediaItemCount()-player.getCurrentMediaItemIndex()-1))
            .put("playWhenReady",player.getPlayWhenReady())
            .put("suppression",player.getPlaybackSuppressionReason())
            .put("playerVolume",player.getVolume())
            .put("engineVolume",volume)
            .put("mixOverlap",mixer!=null&&mixer.overlapping()));
        engineListener.onPlayerError(new PlaybackException(
            "Buffering stalled after "+elapsedMs+"ms",
            null,
            PlaybackException.ERROR_CODE_IO_NETWORK_CONNECTION_TIMEOUT));
    }

    private void checkPlaybackOutput(Player p){
        if(sourceId.isEmpty()||desiredPaused()||!p.getPlayWhenReady())return;
        boolean restored=false;
        float desiredVolume=targetPlayerVolume();
        if((mixer==null||!mixer.overlapping())&&desiredVolume>0.001f&&p.getVolume()<=0.001f){
            p.setVolume(desiredVolume);
            restored=true;
        }else if(isBitPerfectBypassActive()&&p.getVolume()<0.999f){
            p.setVolume(1.0f);
            restored=true;
        }
        String checkKey=songKey+"|"+p.isPlaying()+"|"+p.getPlaybackSuppressionReason()+"|"+restored;
        if(checkKey.equals(lastOutputCheckKey))return;
        lastOutputCheckKey=checkKey;
        int sysVol=-1;
        boolean sysMuted=false;
        if(audioManager!=null){
            sysVol=audioManager.getStreamVolume(android.media.AudioManager.STREAM_MUSIC);
            sysMuted=audioManager.isStreamMute(android.media.AudioManager.STREAM_MUSIC);
        }
        PlaybackDiagnostics.note("playback-output-check",new JSObject()
            .put("song",PlaybackDiagnostics.anonKey(songKey))
            .put("provider",songProvider())
            .put("index",p.getCurrentMediaItemIndex())
            .put("remaining",Math.max(0,p.getMediaItemCount()-p.getCurrentMediaItemIndex()-1))
            .put("playWhenReady",p.getPlayWhenReady())
            .put("isPlaying",p.isPlaying())
            .put("suppression",p.getPlaybackSuppressionReason())
            .put("playerVolume",p.getVolume())
            .put("engineVolume",volume)
            .put("systemMusicVolume",sysVol)
            .put("systemMuted",sysMuted)
            .put("mixOverlap",mixer!=null&&mixer.overlapping())
            .put("replayGain",replayGain)
            .put("volumeRestored",restored));
    }
    /**
     * 原生接管链路的"真播放"证据。
     *
     * 解析拿到地址只是第一步；这一段回答的是后面三步：Media3 真的接纳了这个 MediaItem、
     * 它真的进入了 STATE_READY、播放位置真的在推进（播完时位置等于时长）。
     */
    private void noteNativeContinuationProgress(Player p,boolean drained){
        if(sourceId.isEmpty())return;
        MediaItem item=p.getCurrentMediaItem();
        if(item==null||item.localConfiguration==null||!(item.localConfiguration.tag instanceof JSObject))return;
        JSObject tag=(JSObject)item.localConfiguration.tag;
        if(!tag.optBoolean("nativeContinuation"))return;
        String key=item.mediaId==null?songKey:item.mediaId;
        long position=Math.max(0,p.getCurrentPosition());
        long duration=p.getDuration();
        if(p.getPlaybackState()==Player.STATE_READY){
            PlaybackDiagnostics.note("continuation-ready",new JSObject()
                .put("song",PlaybackDiagnostics.anonKey(key)).put("positionMs",position)
                .put("durationMs",duration>0?duration:0));
        }else if(drained){
            PlaybackDiagnostics.note("continuation-completed",new JSObject()
                .put("song",PlaybackDiagnostics.anonKey(key)).put("positionMs",position)
                .put("durationMs",duration>0?duration:0));
        }
    }

    private void releaseHandoff(){if(handoffWake!=null&&handoffWake.isHeld())handoffWake.release();}

    private boolean hasUsableNetwork(){
        if(!networkCallbackRegistered)return true;
        try{
            android.net.NetworkCapabilities capabilities=connectivity.getNetworkCapabilities(connectivity.getActiveNetwork());
            return capabilities!=null&&capabilities.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED);
        }catch(RuntimeException unavailable){return true;}
    }

    private boolean beginNetworkWait(String phase){
        if(networkWait.waiting())return true;
        if(!networkWait.begin(SystemClock.elapsedRealtime()))return false;
        PlaybackDiagnostics.note("playback-network-wait",new JSObject().put("phase",phase)
            .put("song",PlaybackDiagnostics.anonKey(songKey)).put("timeoutMs",PlaybackNetworkWait.TIMEOUT_MS));
        main.postDelayed(networkWake,PlaybackNetworkWait.TIMEOUT_MS);
        return true;
    }

    private boolean waitForPlaybackNetwork(PlaybackException error){
        int upstream=upstreamStatusOf(error);
        int status=upstream>0?upstream:httpStatusOf(error);
        if(!songKey.startsWith("online:")||desiredPaused()||hasUsableNetwork()
                ||PlaybackSkipPolicy.classify(error.errorCode,status)!=PlaybackSkipPolicy.Kind.TRANSIENT)return false;
        if(beginNetworkWait("current")){
            networkFailure=error;
            failure=null;
            io.github.huleixin.tingyu.FoliaPlaybackService.nativePlaybackChanged(true);
        }else{
            terminalPlaybackError(error,"network-wait-exhausted");
        }
        return true;
    }

    private void onPlaybackNetworkSignal(){
        if(released||!networkWait.waiting())return;
        boolean mayResume=!sourceId.isEmpty()&&!desiredPaused();
        PlaybackNetworkWait.Result result=networkWait.onSignal(SystemClock.elapsedRealtime(),hasUsableNetwork(),mayResume);
        if(result==PlaybackNetworkWait.Result.IGNORE){
            if(!mayResume)resetNetworkWait();
            return;
        }
        main.removeCallbacks(networkWake);
        PlaybackException error=networkFailure;
        networkFailure=null;
        PlaybackDiagnostics.note("playback-network-result",new JSObject().put("song",PlaybackDiagnostics.anonKey(songKey))
            .put("phase",error==null?"next":"current").put("result",result.name().toLowerCase(java.util.Locale.US)));
        if(result==PlaybackNetworkWait.Result.EXPIRE){
            if(error!=null)terminalPlaybackError(error,"network-timeout");
            else if(ended()||skipPending)publishContinuationUnavailable("network-timeout");
            return;
        }
        if(error==null){
            superviseQueue("network-restored");
            return;
        }
        long generation=++retryGeneration;
        if(refreshCurrentItemBeforeRetry(songKey,generation,sourceId,Math.max(0L,player.getCurrentPosition()),error))return;
        failure=null;
        player.prepare();
        player.play();
    }

    private void resetNetworkWait(){
        main.removeCallbacks(networkWake);
        networkWait.reset();
        networkFailure=null;
        globalSuspendUntil=0L;
    }

    private void resetTrackRecovery(){
        resetNetworkWait();
        retryGeneration++;
        networkRetries=0;
        urlRefreshRetries=0;
        urlRefreshInFlight=false;
        linkRecovery=null;linkRecoveryKey="";linkRecoveryInFlight=-1;linkRecoveryAwaitingPlayback=false;linkRecoveryStarted=0L;
        downgradeTriedKey="";
        rateLimitRetried=false;
        failure=null;
        skipPending=false;
    }

    private void terminalPlaybackError(PlaybackException error,String reason){
        if(failure==error)return;
        failure=error;
        PlaybackDiagnostics.note("playback-terminal",new JSObject().put("task",io.github.huleixin.tingyu.LocalAudioServer.lxTask(songUri)).put("reason",reason)
            .put("code",error.errorCode).put("httpStatus",httpStatusOf(error))
            .put("song",PlaybackDiagnostics.anonKey(songKey)));
        emit("error",false);
    }

    private boolean scheduleRateLimitRetry(long retryAfterMs){
        long delay=NativeRetryPolicy.rateLimitDelay(retryAfterMs,rateLimitRetried);
        if(delay<0)return false;
        rateLimitRetried=true;
        String token=sourceId;
        long generation=++retryGeneration;
        globalSuspendUntil=SystemClock.elapsedRealtime()+delay;
        PlaybackDiagnostics.note("playback-rate-limit-wait",new JSObject()
            .put("song",PlaybackDiagnostics.anonKey(songKey)).put("delayMs",delay));
        io.github.huleixin.tingyu.FoliaPlaybackService.nativePlaybackChanged(true);
        main.postDelayed(()->{
            if(generation!=retryGeneration||!sourceId.equals(token)||desiredPaused())return;
            globalSuspendUntil=0L;
            failure=null;
            player.prepare();
            player.play();
        },delay);
        return true;
    }
    static boolean isCallOrRingtoneMode(int mode){
        return mode==android.media.AudioManager.MODE_IN_CALL
            ||mode==android.media.AudioManager.MODE_RINGTONE;
    }
    static boolean privateMediaDevice(int type){
        return switch(type){
            case android.media.AudioDeviceInfo.TYPE_WIRED_HEADSET,android.media.AudioDeviceInfo.TYPE_WIRED_HEADPHONES,
                android.media.AudioDeviceInfo.TYPE_BLUETOOTH_A2DP,android.media.AudioDeviceInfo.TYPE_USB_HEADSET,
                android.media.AudioDeviceInfo.TYPE_BLE_HEADSET,android.media.AudioDeviceInfo.TYPE_HEARING_AID -> true;
            default -> false;
        };
    }
    private void cancelCallResumeAfterRouteLoss(){
        if(released||!pausedByCall)return;
        pausedByCall=false;
        PlaybackDiagnostics.note("call-resume-blocked",new JSObject().put("reason","private-output-removed")
            .put("song",PlaybackDiagnostics.anonKey(songKey)));
    }
    private void applyAudioFocusPolicy(boolean allowSimultaneous,boolean log){
        this.allowSimultaneousPlayback=allowSimultaneous;
        if(activeDeck!=null)activeDeck.configureFocus(!allowSimultaneous,true);
        if(log)PlaybackDiagnostics.note("audio-focus-policy",new JSObject().put("allowSimultaneous",allowSimultaneous));
    }
    private void handleAudioModeChanged(int mode){
        if(released)return;
        if(isCallOrRingtoneMode(mode)){
            if(!sourceId.isEmpty()&&!desiredPaused&&player.getPlayWhenReady()){
                pausedByCall=true;
                retryGeneration++;
                main.removeCallbacks(nativeRetryTick);
                resetNetworkWait();
                BackgroundContinuation.get().cancel();
                mixer.cancel();
                cancelFade();
                player.pause();
                emit("state",true);
                PlaybackDiagnostics.note("call-pause",new JSObject().put("mode",mode));
            }
            return;
        }
        if(pausedByCall){
            pausedByCall=false;
            if(!sourceId.isEmpty()&&!desiredPaused){
                player.play();
                emit("state",true);
                PlaybackDiagnostics.note("call-resume",new JSObject());
            }
        }
    }
    private void transport(String action,boolean external){
        if ("stop".equals(action)) io.github.huleixin.tingyu.RearNativeTrack.markStandby(songKey);
        if ("play".equals(action)) io.github.huleixin.tingyu.RearNativeTrack.markStandby(null);
        BackgroundPlaybackDiagnostics.noteTransport(sleepStopped ? "native-sleep-timer"
            : external ? "native-external" : "native-bridge", action);
        if (action.equals("stop")) { mediaCommandId++; navigationRevision++; mediaPendingPosition=null; mediaSubmittedPosition=null; mediaPlannedKey = ""; mediaExpectedKey = ""; mediaPendingResolution = null; }
        if(!action.equals("play")){mixer.cancel();pausedByCall=false;}cancelFade();
        boolean wasPaused=desiredPaused;
        desiredPaused=!action.equals("play");
        if (!desiredPaused) cancelledRecoveryAnchor = "";
        resetNetworkWait();
        if(!desiredPaused){
            rateLimitRetried=false;
            if(continuationExhausted)BackgroundContinuation.get().resetBudgets();
        }
        continuationExhausted=false;
        if(desiredPaused&&(!wasPaused||action.equals("stop"))){
            PlaybackDiagnostics.note("transport-pause",new JSObject().put("action",action).put("external",external)
                .put("song",PlaybackDiagnostics.anonKey(songKey)));
            if(player!=null){
                String src=sleepStopped?"sleep_timer":(action.equals("stop")?"user_stop":(external?"external_pause":"user_pause"));
                io.github.huleixin.tingyu.playback.usb.AudioOutputManager.get(context).notePlayerState(
                    player.getPlaybackState(),false,Player.PLAY_WHEN_READY_CHANGE_REASON_USER_REQUEST,
                    player.getPlaybackSuppressionReason(),src);
            }
        }
        if(desiredPaused)releaseHandoff();
        if(desiredPaused){
            requestedNextFrom="";
            retryGeneration++;main.removeCallbacks(superviseTick);main.removeCallbacks(nativeRetryTick);supervision.satisfied();
            // 用户主动暂停/停止：作废在飞的原生解析，迟到的结果不许再往队列里塞。
            BackgroundContinuation.get().cancel();
        }
        // 服务正常停止时保存的是停止前的真实位置，不是 0：seekTo(0) 只作用于播放器，
        // 不该把刚写进快照的有效进度抹掉。stopped 意图与自动播放策略仍按原逻辑处理。
        if(action.equals("stop")){SleepTimerController.get(context).cancel("stopped");PlaybackSessionPersistence.get(context).observe(songKey,Math.max(0,player.getCurrentPosition()),true,"stop");player.pause();player.seekTo(0);emit("state",external);main.removeCallbacks(heartbeat);
            // 用户主动停止：洛雪脚本引擎没有理由继续占着内存，脚本本身留着（下次播放再起）。
            io.github.huleixin.tingyu.lx.LxRuntimeHost.INSTANCE.release();return;}
        if(action.equals("play")){
            pausedByCall=false;
            if(audioManager!=null&&isCallOrRingtoneMode(audioManager.getMode())){
                pausedByCall=true;
                emit("state",external);
                return;
            }
            sleepStopped=false;if(player.getPlaybackState()==Player.STATE_IDLE&&player.getCurrentMediaItem()!=null){failure=null;networkRetries=0;player.prepare();}
            boolean bitPerfect=isBitPerfectBypassActive();
            float effectiveVol=bitPerfect?1.0f:volume;
            mixer.wake();boolean fadeIn=!bitPerfect&&fade&&!player.isPlaying()&&!mixer.overlapping();if(!mixer.overlapping())player.setVolume(fadeIn?0:effectiveVol);player.play();emit("state",external);
            // Pressing play on a drained window is an explicit "I still want music": re-arm the
            // refill schedule instead of leaving the session parked.
            if(player.getPlaybackState()==Player.STATE_ENDED){supervision.satisfied();main.postDelayed(()->superviseQueue("user-play"),200);}
            if(fadeIn){long generation=fadeGeneration,start=SystemClock.elapsedRealtime();main.post(new Runnable(){public void run(){
                if(generation!=fadeGeneration)return;float progress=Math.min(1,(SystemClock.elapsedRealtime()-start)/200f);player.setVolume(targetPlayerVolume()*progress);
                if(progress<1)main.postDelayed(this,16);
            }});}return;}
        boolean bitPerfectPause=isBitPerfectBypassActive();
        if(bitPerfectPause||!fade||!player.isPlaying()){player.pause();player.setVolume(targetPlayerVolume());emit("state",external);return;}
        long generation=fadeGeneration,start=SystemClock.elapsedRealtime();float startVolume=player.getVolume();
        main.post(new Runnable(){public void run(){if(generation!=fadeGeneration)return;
            float progress=Math.min(1,(SystemClock.elapsedRealtime()-start)/200f);player.setVolume(startVolume*(1-progress));
            if(progress<1)main.postDelayed(this,16);else{player.pause();player.setVolume(targetPlayerVolume());emit("state",external);}
        }});
    }
    public JSObject snapshot(String type,boolean external){
        JSObject value=new JSObject();value.put("id",sourceId);value.put("sequence",sequence);value.put("type",type);value.put("external",external);
        value.put("songKey",songKey);value.put("endedBySleep",sleepStopped);
        // Include complete rounds on handoff/snapshot and the first heartbeat of a new song.
        // Routine clocks and spectrum frames never resend the full playlist.
        if (NativePlaylist.get().mode() == NativePlaylist.Mode.SHUFFLE
                && (type.equals("queue-transition") || type.equals("snapshot") || type.equals("session-reuse")
                    || type.equals("state") || type.equals("clock") && !songKey.equals(shuffleClockKey))) {
            value.put("shuffleOrder", NativePlaylist.get().orderKeys());
            NativePlaylist.get().writeHistory(value);
            if (type.equals("clock")) shuffleClockKey = songKey;
        }
        // 只读的当前音轨规格快照：随 state 帧走（状态变化即携带），换轨/换质不残留。
        if(type.equals("state")||type.equals("audio-spec")||type.equals("snapshot")
                ||type.equals("session-reuse")||type.equals("queue-transition")||type.equals("load")){
            JSObject spec=audioSpecSnapshot();
            if(spec!=null)value.put("audioSpec",spec);
        }
        MediaItem item=player.getCurrentMediaItem();
        if(!type.equals("diagnostics")&&item!=null&&item.localConfiguration!=null&&item.localConfiguration.tag instanceof JSObject){
            value.put("uri",item.localConfiguration.uri.toString());
            JSObject tag=(JSObject)item.localConfiguration.tag;
            String actual=tag.optString("actualSource");
            if(!actual.isEmpty()&&!actual.equals("cached-unknown"))value.put("playbackSource",new JSObject()
                .put("id",actual).put("mediaId",tag.optString("actualMediaId"))
                .put("requestedQuality",tag.optString("qualityPreference"))
                .put("reportedQuality",tag.optString("reportedQuality"))
                .put("qualityFallbackReason",tag.optString("qualityFallbackReason")));
        }
        // JS receives this asynchronously. Anchor interpolation to sampling, not delivery,
        // so delayed heartbeats cannot rewind lyric/word animations at a boundary.
        value.put("capturedAtMs",System.currentTimeMillis());
        value.put("capturedAtElapsedMs",SystemClock.elapsedRealtime()).put("eventRevision",++eventRevision)
            .put("engineSessionId",engineSessionId).put("trackGeneration",io.github.huleixin.tingyu.RearNativeTrack.generation())
            .put("playbackRate",player.getPlaybackParameters().speed);
        value.put("position",Math.max(0,player.getCurrentPosition())/1000.0);value.put("duration",Math.max(0,player.getDuration())/1000.0);
        value.put("buffered",Math.max(0,player.getBufferedPosition())/1000.0);value.put("playing",player.isPlaying());value.put("paused",desiredPaused||!player.getPlayWhenReady());
        value.put("status",player.getPlaybackState());
        if(player.getPlaybackState()==Player.STATE_ENDED&&supervision.waiting()&&!desiredPaused()){
            value.put("awaitingNext",!continuationExhausted).put("continuationUnavailable",continuationExhausted);
            if(continuationExhausted){
                value.put("continuationSkippedCount",BackgroundContinuation.get().lastSkippedCount())
                    .put("continuationSkipReason",BackgroundContinuation.get().lastSkipReason())
                    .put("continuationProvider",BackgroundContinuation.get().lastSkipProvider());
            }
        }
        if(failure!=null){value.put("errorCode",failure.errorCode);value.put("message",failure.getErrorCodeName());if(DecoderFallbackOffer.decoderError(failure.errorCode))value.put("compatibilityClaimed",decoderClaimed);}
        if("decoder-offer".equals(type)&&offeredDecoderFailure!=null)value.put("decoderOffer",decoderTicket).put("errorCode",offeredDecoderFailure.errorCode).put("message",offeredDecoderFailure.getErrorCodeName());
        if(type.equals("diagnostics")){
            JSObject mix=mixer.diagnostics();java.util.Iterator<String> mixKeys=mix.keys();while(mixKeys.hasNext()){String key=mixKeys.next();value.put(key,mix.opt(key));}
            value.put("nativeDsp",activeDeck.processing.needed());
            value.put("nativeQueueItems",player.getMediaItemCount()).put("nativeQueueIndex",player.getCurrentMediaItemIndex())
                .put("analysis",spectrum.enabled).put("offloadPreference",outputPolicy.applied()).put("interactive",interactive).put("handoffWakeHeld",handoffWake!=null&&handoffWake.isHeld());
            value.put("volume",player.getVolume()).put("playWhenReady",player.getPlayWhenReady()).put("suppressionReason",player.getPlaybackSuppressionReason()).put("audioSessionId",player.getAudioSessionId());
            androidx.media3.common.Format format=player.getAudioFormat();
            if(format!=null)value.put("mime",format.sampleMimeType).put("sampleRate",format.sampleRate).put("channels",format.channelCount).put("pcmEncoding",format.pcmEncoding);
            putQueueSupervision(value);
        }
        if(type.startsWith("queue-"))putQueueSupervision(value);
        return value;
    }
    /**
     * 只读的当前音轨规格快照：取 Media3 **所选音轨的源 Format**（sampleMimeType/codecs/bitrate/
     * bitsPerSample/sampleRate/channels），不是 `player.getAudioFormat()` 的解码后 PCM 参数 ——
     * pcmEncoding 是解码位深，永远不能当成原始文件的位深。
     * 不重新下载、不二次解码、在主线程读内存字段，不阻塞播放。
     * 数据来源与确认状态用 `confirmed` 明示：只有真的读到了所选音轨的 Format 才是 true。
     */
    private JSObject audioSpecSnapshot(){
        try{
            MediaItem current=player.getCurrentMediaItem();
            if(decoderClaimed||failure!=null||sourceId.isEmpty()||current==null||current!=formatItem
                    ||!songKey.equals(current.mediaId))return null;
            androidx.media3.common.Tracks tracks=sourceTracks;
            if(tracks==null)return null;
            androidx.media3.common.Format selected=null;
            for(androidx.media3.common.Tracks.Group group:tracks.getGroups()){
                if(group.getType()!=C.TRACK_TYPE_AUDIO)continue;
                for(int i=0;i<group.length;i++){
                    if(group.isTrackSelected(i)){
                        if(selected!=null)return null; // An adaptive selection can contain several distinct formats.
                        selected=group.getTrackFormat(i);
                    }
                }
            }
            JSObject spec=SourceAudioFormat.fromSelectedTrack(selected);
            return spec==null?null:spec.put("songKey",songKey).put("sourceId",sourceId).put("confirmed",true);
        }catch(Exception ignored){return null;}
    }
    private void putQueueSupervision(JSObject value){        value.put("queueItems",player.getMediaItemCount()).put("queueIndex",player.getCurrentMediaItemIndex())
            .put("queueRemaining",Math.max(0,player.getMediaItemCount()-player.getCurrentMediaItemIndex()-1))
            .put("queueContinues",supervision.continues()).put("queueWaiting",supervision.waiting())
            .put("queueGeneration",supervision.generation()).put("queueRetries",supervision.retries())
            .put("queueAccepted",queueAccepted).put("queueRejected",queueRejected).put("queueStale",queueStale)
            .put("lastQueueAppliedAtMs",lastQueueAppliedAt).put("errorSkips",errorSkips)
            // ---- 失败自动跳过 ----
            .put("skipCount",skipCount).put("consecutiveSkips",consecutiveSkips)
            .put("lastSkipReason",lastSkipReason)
            .put("lastSkipTarget",PlaybackDiagnostics.anonKey(lastSkipTarget))
            .put("skipPending",skipPending)
            .put("globalSuspendInMs",Math.max(0L,globalSuspendUntil-SystemClock.elapsedRealtime()))
            // ---- 音源路由：provider / 用户选的音源 / 实际解析器 三者分开 ----
            .put("selectedPlaybackSource",selectedSourceId())
            .put("songProvider",songProvider())
            .put("actualResolver",actualResolverId())
            .put("nativeReady",nativeReady())
            .put("candidateCount",NativePlaylist.get().size())
            .put("materializedMediaItemCount",player.getMediaItemCount())
            .put("awaitingNativeResolution",awaitingNativeResolution());
        // The joint post-mortem fields: was the session drained while the logical playlist still
        // had music ("stopped" rather than "finished"), and did an answer admit it could not tell?
        value.put("queueVerdict",lastVerdict)
            .put("queueUnknownAnswers",supervision.unknownAnswers())
            .put("queueLivenessRearms",supervision.livenessRearms())
            .put("queueHeldOpen",player.getPlaybackState()==Player.STATE_ENDED
                && supervision.waiting()&&supervision.continues())
            .put("queueBudget",QueueSupervision.retryBudget())
            // "Did JS ever run?" in one number. -1 = no command has ever crossed the bridge.
            .put("jsSilentMs",lastJsCommandAt==0L?-1L:SystemClock.elapsedRealtime()-lastJsCommandAt)
            .put("jsCommands",jsCommands)
            .put("bridgeAttached",listener!=null)
            .put("jsSilentAtLastAskMs",jsSilentAtAsk);
        // 队列保活：上一次窗口同步删了几首、保住了几首已接管项、加进来的是哪一首。
        // 停播复盘时这几项直接回答"已经准备好的下一首有没有被同步带走"。
        value.put("queueLastRemoved",lastQueueRemoved)
            .put("queueLastPreserved",lastQueuePreserved)
            .put("queueLastAdded",lastQueueAdded)
            .put("queueLastDroppedAdopted",lastQueueDroppedAdopted)
            .put("queueLastAddedFirst",lastQueueAddedFirst)
            .put("queueLastDiffAgeMs",lastQueueDiffAtMs==0L?-1L:SystemClock.elapsedRealtime()-lastQueueDiffAtMs)
            .put("queueNextAdopted",hasAdoptedAhead());
        // 阶段 A/B：原生现在自己知道下一首是谁，也能自己取地址 —— 这两个字段说明它做得怎么样。
        value.put("ledgerSize",io.github.huleixin.tingyu.playback.NativePlaylist.get().size())
            .put("ledgerKnowsCurrent",io.github.huleixin.tingyu.playback.NativePlaylist.get().canDecide(songKey))
            .put("ledgerMode",io.github.huleixin.tingyu.playback.NativePlaylist.get().mode().name().toLowerCase(java.util.Locale.US));
        try{
            org.json.JSONObject continuation=BackgroundContinuation.get().snapshot();
            java.util.Iterator<String> keys=continuation.keys();
            while(keys.hasNext()){String key=keys.next();value.put("continuation"+Character.toUpperCase(key.charAt(0))+key.substring(1),continuation.opt(key));}
        }catch(Exception ignored){}
        // 解析器只暴露"能不能"，绝不暴露地址与凭据。
        value.put("resolvers",io.github.huleixin.tingyu.resolver.ResolverRegistry.get().describe());
        // 音源兼容性：当前这首歌"原本从哪来 / 原生用哪个解析器 / 洛雪引擎跑到哪一步"。
        // 这一段是判定"本轮到底有没有覆盖用户故障链路"的唯一依据。
        try{
            io.github.huleixin.tingyu.playback.NativePlaylist.Track current=
                io.github.huleixin.tingyu.playback.NativePlaylist.get().trackFor(songKey);
            if(current!=null){
                String provider=current.providerId==null?"":current.providerId;
                // 注意：必须是 forTrack（看这首歌的链路），不是 forProvider（只看身份）——
                // 真机 1.3.48 就是在这一行上把 lxSource=tx 的歌判给了 resolver=qq。
                io.github.huleixin.tingyu.resolver.SourceResolver chosen=
                    io.github.huleixin.tingyu.resolver.ResolverRegistry.get().forTrack(current);
                value.put("songSourceType",provider)
                    .put("songLxSource",String.valueOf(io.github.huleixin.tingyu.lx.LxPlatform.INSTANCE.sourceFor(provider)))
                    .put("songResolver",chosen==null?"none":chosen.id())
                    .put("songResolvable",io.github.huleixin.tingyu.resolver.ResolverRegistry.get().canResolveNatively(current));
            }
        }catch(Exception ignored){}
        try{
            org.json.JSONObject lx=io.github.huleixin.tingyu.lx.LxRuntimeHost.INSTANCE.snapshot();
            java.util.Iterator<String> keys=lx.keys();
            while(keys.hasNext()){String key=keys.next();value.put("lx"+Character.toUpperCase(key.charAt(0))+key.substring(1),lx.opt(key));}
        }catch(Exception ignored){}
    }
    private String lxObservedUri="", lxObservedTask="";
    private long lxReadyAt=-1;
    private boolean lxAdvanced=false;

    private void observeLxPlayback(){
        if(!lxObservedUri.equals(songUri)){
            if(!lxObservedTask.isEmpty())PlaybackDiagnostics.note("lx-item-end",new JSObject().put("task",lxObservedTask)
                .put("advanced",lxAdvanced).put("paused",desiredPaused));
            lxObservedUri=songUri==null?"":songUri;
            lxObservedTask=io.github.huleixin.tingyu.LocalAudioServer.lxTask(lxObservedUri);
            lxReadyAt=-1;
            lxAdvanced=false;
        }
        if(lxObservedTask.isEmpty()||lxAdvanced||player.getPlaybackState()!=Player.STATE_READY)return;
        MediaItem item=player.getCurrentMediaItem();
        if(item==null||item.localConfiguration==null||!lxObservedUri.equals(item.localConfiguration.uri.toString()))return;
        long at=player.getCurrentPosition();
        if(lxReadyAt<0){
            lxReadyAt=at;
            PlaybackDiagnostics.note("lx-media-ready",new JSObject().put("task",lxObservedTask).put("positionMs",at));
        }else if(player.isPlaying()&&at>lxReadyAt){
            lxAdvanced=true;
            PlaybackDiagnostics.note("lx-media-progress",new JSObject().put("task",lxObservedTask).put("positionMs",at));
        }
    }

    private void emit(String type,boolean external){
        if(!released&&!"spectrum".equals(type))observeLxPlayback();
        SleepTimerController.get(context).check();
        if(!sourceId.isEmpty() && !"spectrum".equals(type) && !"diagnostics".equals(type))
            PlaybackSessionPersistence.get(context).observe(songKey,Math.max(0,player.getCurrentPosition()),desiredPaused||!player.getPlayWhenReady(),type);
        // The system session must follow Media3 even with no plugin listener or a sleeping WebView.
        // Deduplicated native events only; clock/spectrum frames never rebuild the notification.
        if(!sourceId.isEmpty()&&!type.equals("clock")&&!type.equals("spectrum")&&!type.equals("diagnostics")
            &&!type.equals("queue-request"))
            io.github.huleixin.tingyu.FoliaPlaybackService.nativePlaybackChanged(type.equals("seeked")||type.equals("error"));
        // An ask with no listener is a positive observation, not an absence of one: it means the
        // engine wanted to reach JS and the bridge was gone. Recorded for the two asks that keep
        // a session alive; "state" frames are far too frequent to note here.
        if(listener==null&&("queue-request".equals(type)||"lyric-request".equals(type)||"error".equals(type))){
            PlaybackLifecycle.noteDroppedAsk(type);
            if("queue-request".equals(type))
                PlaybackDiagnostics.note("ask-dropped",new JSObject().put("type",type)
                    .put("song",PlaybackDiagnostics.anonKey(songKey))
                    .put("items",player.getMediaItemCount())
                    .put("remaining",Math.max(0,player.getMediaItemCount()-player.getCurrentMediaItemIndex()-1))
                    .put("jsSilentMs",PlaybackLifecycle.jsSilentMs()));
        }
        if(listener==null&&!io.github.huleixin.tingyu.BuildConfig.PLAYBACK_ENGINE_TEST)return;
        JSObject value=snapshot(type,external);
        if(!type.equals("clock")&&io.github.huleixin.tingyu.BuildConfig.PLAYBACK_ENGINE_TEST){JSObject safe=copy(value);safe.remove("uri");PlaybackTestDiagnostics.note(type,safe);}
        if(listener!=null&&!sourceId.isEmpty())listener.accept(value);
    }
    private static JSObject copy(org.json.JSONObject value){JSObject result=new JSObject();java.util.Iterator<String> keys=value.keys();while(keys.hasNext()){String key=keys.next();result.put(key,value.opt(key));}return result;}
    private void emitSpectrum(int[] bins){
        String token=sourceId;
        io.github.huleixin.tingyu.cast.CastAvEncoder cast=castEncoder;
        String key=io.github.huleixin.tingyu.RearNativeTrack.songKey();
        main.post(()->{
            if(!spectrum.enabled||sourceId.isEmpty()||!sourceId.equals(token))return;
            if(cast!=null&&cast==castEncoder&&!key.isEmpty()&&key.equals(io.github.huleixin.tingyu.RearNativeTrack.songKey()))
                io.github.huleixin.tingyu.cast.TvStageRenderer.publishNativeSpectrum(bins,key);
            // Keep the existing WebView spectrum subscription independent of the TV.
            if(!analysisRequested||listener==null)return;
            JSObject value=snapshot("spectrum",false);
            JSArray array=new JSArray();
            for(int bin:bins)array.put(bin);
            value.put("spectrum",array);
            listener.accept(value);
        });
    }
    private NativeListeningTracker.TrackMeta currentListeningMeta(MediaItem item){
        String key=item!=null&&item.mediaId!=null&&!item.mediaId.isEmpty()?item.mediaId:songKey;
        if(key==null||key.isEmpty())return null;
        NativePlaylist.Track track=NativePlaylist.get().trackFor(key);
        if(track!=null){
            return new NativeListeningTracker.TrackMeta(track.songKey,track.providerId,track.mediaId,
                track.title,track.artist,track.album,track.artwork,track.durationMs);
        }
        JSObject tag=item!=null&&item.localConfiguration!=null&&item.localConfiguration.tag instanceof JSObject
            ?(JSObject)item.localConfiguration.tag:null;
        if(tag==null)return new NativeListeningTracker.TrackMeta(key,"","","","","","",0L);
        return new NativeListeningTracker.TrackMeta(key,tag.optString("providerId",""),tag.optString("mediaId",""),
            tag.optString("title",""),tag.optString("artist",""),tag.optString("album",""),
            tag.optString("artwork",tag.optString("coverUrl","")),tag.optLong("duration",0L));
    }

    public static JSArray drainListeningSessions(Context context){
        listeningTracker.attachContext(context,null);
        JSArray out=new JSArray();
        for(NativeListeningTracker.SessionSnapshot s:listeningTracker.drainPending())out.put(s.toJson());
        NativeAudioEngine engine=instance;
        if(engine!=null&&engine.player!=null){
            NativeListeningTracker.SessionSnapshot active=listeningTracker.peekActive(
                engine.player.isPlaying(),SystemClock.elapsedRealtime(),System.currentTimeMillis());
            if(active!=null)out.put(active.toJson());
        }
        return out;
    }

    public static void clearListeningSessions(Context context){
        listeningTracker.attachContext(context,null);
        listeningTracker.clearAll();
    }

    private void release(){if(castEncoder!=null){castEncoder.fail("player_released");endCastPcm();}released=true;desiredPaused=true;retryGeneration++;failure=null;networkRetries=0;urlRefreshRetries=0;urlRefreshInFlight=false;cancelBufferingWatchdog();
            if(networkCallbackRegistered){try{connectivity.unregisterNetworkCallback(networkCallback);}catch(RuntimeException ignored){}}
            if(audioManager!=null){
                try{audioManager.unregisterAudioDeviceCallback(audioDeviceCallback);}catch(RuntimeException ignored){}
                try{stopAudioModeListener.run();}catch(RuntimeException ignored){}
            }
            resetNetworkWait();listeningTracker.onEndedOrStopped(SystemClock.elapsedRealtime(),System.currentTimeMillis());mixer.close();sourceId="";io.github.huleixin.tingyu.RearNativeTrack.clear();SleepTimerController.get(context).detach();PlaybackDiagnostics.note("engine-release",new JSObject().put("song",PlaybackDiagnostics.anonKey(songKey))
            .put("positionMs",Math.max(0,player.getCurrentPosition())));songKey="";songUri="";releaseHandoff();cancelFade();main.removeCallbacksAndMessages(null);sourceId="";listener=null;PlaybackLifecycle.noteBridge(false);player.release();spectrum.close();
            io.github.huleixin.tingyu.FoliaPlaybackService.notifyEngineReleased();
            io.github.huleixin.tingyu.lx.LxRuntimeHost.INSTANCE.release();}
}
