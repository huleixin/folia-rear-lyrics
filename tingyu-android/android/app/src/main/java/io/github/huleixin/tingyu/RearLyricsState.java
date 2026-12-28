package io.github.huleixin.tingyu;

import org.json.JSONObject;
import android.content.Context;

/** In-memory relay: full visual configuration changes rarely, clock/audio are cheap incremental updates. */
public final class RearLyricsState {
    private static volatile JSONObject config;
    private static JSONObject clock, audio;
    private static JSONObject uploadedFont;
    private static int revision;
    private static String styleStamp = "";
    private static JSONObject styledConfig, styledSource;
    private static boolean manualQuality;
    private static String fixedModeStamp, appRandomStamp;
    private static volatile boolean fixedMainPlayback;
    private static String coldOwnerStamp;
    private static final RearFixedConfigProjection.FirstConfigGate lspFirstConfig=new RearFixedConfigProjection.FirstConfigGate();
    static synchronized boolean ecoRequested() {
        return config != null && "eco".equals(config.optString("rearQuality"))
            && io.github.huleixin.tingyu.pro.ProAuthManager.rearQualityEntitled();
    }
    public static void qualityAccessChanged() { RearHostUpdates.changed(); }
    static boolean hasConfig() { return config != null || fixedMainPlaybackAvailable(); }
    static boolean fixedMainPlaybackAvailable(){
        JSONObject live=config;
        if(live!=null)return RearFixedConfigProjection.mainTrackActive(live);
        JSONObject track=RearNativeTrack.snapshot();
        return RearColdVisualConfig.enabled()&&RearColdVisualConfig.realOwner(track,RearNativeTrack.standbyFor(track.optString("songKey")));
    }

    static synchronized void update(JSONObject value) {
        JSONObject nextConfig = value.optJSONObject("config");
        if (nextConfig != null) {
            JSONObject checked=RearFixedConfigProjection.sanitize(nextConfig,config==null?"classic":config.optString("visualizerMode","classic"));
            if(checked!=null){boolean main=RearFixedConfigProjection.mainTrackActive(checked);if(main&&RearFixedConfigProjection.ordinaryModeChanged(config,checked))RearFixedBuiltinMode.ordinaryModeChanged();config = checked;fixedMainPlayback=main; revision++; RearHostUpdates.changed();}
        }
        if (value.has("uploadedFont")) uploadedFont = value.optJSONObject("uploadedFont");
        if (value.optJSONObject("clock") != null) clock = value.optJSONObject("clock");
        if (value.optJSONObject("audio") != null) audio = value.optJSONObject("audio");
    }

    static synchronized String snapshot(int knownRevision) {
        return snapshotInternal(knownRevision, null, false, null);
    }
    /** Existing native-card resource endpoint only; never publish a guessed first
     * stage while the exact persisted selection and its current owner are unresolved. */
    static synchronized String snapshotLsp(int knownRevision,Context context,String session) {
        if(session==null||session.isEmpty()||!RearHostBridge.matches(session))return "{}";
        lspFirstConfig.open(session);
        return snapshotInternal(knownRevision,null,false,null,true,false,context,session);
    }
    /** Only the app-owned rear WebView supplies this verified DTO. Existing LSP/theme snapshots stay unchanged. */
    static synchronized String snapshotAppOwned(int knownRevision, JSONObject workshopRearStage, String appRandomBuiltin) {
        return snapshotAppOwned(knownRevision, workshopRearStage, appRandomBuiltin, false);
    }
    static synchronized String snapshotAppOwned(int knownRevision, JSONObject workshopRearStage, String appRandomBuiltin, boolean workshopRearPending) {
        return snapshotInternal(knownRevision, workshopRearStage, true, appRandomBuiltin, true, workshopRearPending);
    }
    static synchronized JSONObject appOwnedRandomInput() {
        JSONObject source=config!=null?config:RearColdVisualConfig.candidate(RearNativeTrack.snapshot(),null);
        if(source==null || !"main".equals(source.optString("activePlaybackContext"))) return null;
        JSONObject policy=source.optJSONObject("randomVisualizer");
        if(policy==null||!policy.optBoolean("enabled"))return null;
        try {return new JSONObject().put("policy",new JSONObject(policy.toString()))
            .put("current",source.optString("visualizerMode","classic"));}
        catch(Exception ignored){return null;}
    }
    private static String snapshotInternal(int knownRevision, JSONObject workshopRearStage, boolean appOwned, String appRandomBuiltin) {
        return snapshotInternal(knownRevision,workshopRearStage,appOwned,appRandomBuiltin,true,false);
    }
    private static String snapshotInternal(int knownRevision, JSONObject workshopRearStage, boolean appOwned, String appRandomBuiltin, boolean allowFixed, boolean workshopRearPending) {
        return snapshotInternal(knownRevision,workshopRearStage,appOwned,appRandomBuiltin,allowFixed,workshopRearPending,null,null);
    }
    private static String snapshotInternal(int knownRevision, JSONObject workshopRearStage, boolean appOwned, String appRandomBuiltin, boolean allowFixed, boolean workshopRearPending, Context lspContext, String lspSession) {
        try {
            boolean firstLsp=lspContext!=null&&lspFirstConfig.isFirst(lspSession,knownRevision);
            boolean deliveredFirst=false;
            JSONObject value = new JSONObject().put("clock", clock).put("audio", audio);
            // Native track authority: present on every packet, because it is cheap and because a
            // rear surface that reconnects must be able to tell "this is a different song now"
            // without waiting for the (possibly frozen) foreground WebView to publish again.
            JSONObject track = RearNativeTrack.snapshot();
            if (track.length() > 0) {
                // 当前曲的歌词状态指纹：state@revision。背屏渲染器把它放进快照比较键 ——
                // 歌词从 pending 变成 ready（或版本更新）时渲染器立刻重读，不再依赖
                // 固定次数的重试预算（那正是「等到重试耗尽就永久空白」的成因）。
                track.put("lyric", io.github.huleixin.tingyu.coloros.ColorOsLyricBridge
                    .fingerprint(track.optString("songKey", "")));
                value.put("owner", track);
                value.put("track", "media3".equals(track.optString("engine"))?track:JSONObject.NULL);
            }
            JSONObject cold=config==null?RearColdVisualConfig.candidate(track,null):null;
            boolean mainTrack=RearFixedConfigProjection.mainTrackActive(config!=null?config:cold);
            String fixedMode=allowFixed&&mainTrack?RearFixedBuiltinMode.projectedMode(track,appOwned):null;
            String lspBuiltin=allowFixed&&mainTrack&&fixedMode==null?RearFixedBuiltinMode.projectedBuiltin(track,appOwned):null;
            String fixedStampValue=RearFixedConfigProjection.fixedStamp(fixedMode!=null?fixedMode:lspBuiltin==null?null:"builtin:"+lspBuiltin,track);
            if(!appOwned&&RearFixedConfigProjection.changed(fixedModeStamp,fixedStampValue)){fixedModeStamp=fixedStampValue;revision++;}
            // Cold state carries only real native owner and safe visual preferences.
            // Until the registry approves an exact fixed stage, the ordinary visual fallback remains available.
            // On revocation the ordinary config is sent again, rather than leaving a stale fixed stage mounted.
            JSONObject effective = config!=null?config:cold;
            // No new schema is required on the LSP wire. Without a first config the existing
            // rear document has no renderer to guess; the real track/clock remain available.
            // The ordinary host lease retains its existing bounded preparation timeout.
            if(firstLsp&&RearFixedConfigProjection.firstVisualMayWait(effective,track,RearNativeTrack.standbyFor(track.optString("songKey")))&&
                (!allowFixed||fixedMode==null&&RearFixedBuiltinMode.firstProjectionPending(lspContext,track))) {
                return value.put("revision",revision).put("stageProSelection",JSONObject.NULL).toString();
            }
            String nextColdStamp=effective==cold&&cold!=null?track.optString("outputSessionId")+":"+track.optString("epoch")+":"+track.optString("title")+":"+track.optString("artist"):null;
            if(!java.util.Objects.equals(coldOwnerStamp,nextColdStamp)){coldOwnerStamp=nextColdStamp;revision++;}
            if(appOwned){
                String randomStamp=RearFixedConfigProjection.fixedStamp(appRandomBuiltin,track);
                if(!java.util.Objects.equals(appRandomStamp,randomStamp)){appRandomStamp=randomStamp;revision++;}
            }
            if(fixedMode==null&&lspBuiltin==null&&effective!=null&&effective.optJSONObject("randomVisualizer")!=null){
                JSONObject policy = effective.optJSONObject("randomVisualizer");
                String song = !"stage".equals(effective.optString("activePlaybackContext")) && !track.optString("songKey").isEmpty()
                    ? track.optString("songKey") : effective.optString("playbackSongKey");
                String mode = RearRandomVisualizer.select(policy, song, effective.optString("visualizerMode"));
                String stamp = policy.toString() + ":" + song + ":" + mode;
                if (!stamp.equals(styleStamp) || styledSource != effective) {
                    if (!stamp.equals(styleStamp)) { styleStamp = stamp; revision++; }
                    styledSource = effective;
                    styledConfig = new JSONObject(effective.toString()).put("visualizerMode", mode)
                        .put("randomVisualizerSongKey", song).put("randomVisualizerSelectedMode", mode);
                }
                effective = styledConfig;
            }
            boolean manual = io.github.huleixin.tingyu.pro.ProAuthManager.rearQualityEntitled();
            if (manual != manualQuality) { manualQuality = manual; revision++; }
            // Keep the base config intact, so a stale or revoked Pro result restores free behavior.
            boolean theme = RearStageProProjection.themeDemand();
            JSONObject pro = fixedMode==null?RearStageProProjection.selection(effective, track, theme):null;
            if (!appOwned && pro!=null) pro.remove("workshopStageId");
            // A rhythm tick is only a small receipt delta. Keep full lyrics/fonts/art on
            // the existing base configuration revision and do not deep-copy them for it.
            value.put("revision", revision)
                .put("stageProSelection", pro == null ? JSONObject.NULL : pro);
            if ((knownRevision != revision||firstLsp) && effective != null) {
                JSONObject delivered = lspContext!=null
                    ?RearFixedConfigProjection.deliverForOwner(effective,fixedMode,track,RearNativeTrack.standbyFor(track.optString("songKey")))
                    :RearFixedConfigProjection.deliver(effective,fixedMode);
                if(delivered==null)return "{}";
                if(lspBuiltin!=null){delivered.put("visualizerMode",lspBuiltin).put("randomVisualizerSelectedMode",lspBuiltin).put("randomVisualizerSongKey",track.optString("songKey"));}
                // App-owned random receipt never changes the shared LSP/theme snapshot or ledger.
                if(appOwned && appRandomBuiltin!=null && !appRandomBuiltin.isEmpty()&&!RearFixedConfigProjection.spoofed(appRandomBuiltin)) {
                    delivered.put("visualizerMode",appRandomBuiltin)
                        .put("randomVisualizerSelectedMode",appRandomBuiltin)
                        .put("randomVisualizerSongKey",track.optString("songKey"));
                }
                if (!manual) delivered.put("rearQuality", "auto");
                delivered.put("rearQualityLimited", !manual);
                value.put("config", delivered).put("uploadedFont", uploadedFont);
                deliveredFirst=firstLsp;
            }
            if (appOwned) value.put("workshopRearStage", workshopRearPending || workshopRearStage == null ? JSONObject.NULL : workshopRearStage).put("workshopRearPending", workshopRearPending);
            String wire=value.toString();
            // Recompute the ordinary fallback at most once if the native selection changed during composition.
            if(fixedMode!=null&&!fixedMode.equals(RearFixedBuiltinMode.projectedMode(track,appOwned))||lspBuiltin!=null&&!lspBuiltin.equals(RearFixedBuiltinMode.projectedBuiltin(track,appOwned)))return snapshotInternal(knownRevision,workshopRearStage,appOwned,appRandomBuiltin,false,workshopRearPending,lspContext,lspSession);
            if(deliveredFirst&&RearHostBridge.matches(lspSession))lspFirstConfig.delivered(lspSession);
            return wire;
        } catch (Exception error) { return "{}"; }
    }
}
