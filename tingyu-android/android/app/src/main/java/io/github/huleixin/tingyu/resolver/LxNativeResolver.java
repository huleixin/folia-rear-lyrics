package io.github.huleixin.tingyu.resolver;

import java.util.List;
import java.util.Locale;

import io.github.huleixin.tingyu.lx.LxOutcome;
import io.github.huleixin.tingyu.lx.LxPlatform;
import io.github.huleixin.tingyu.lx.LxRuntimeHost;
import io.github.huleixin.tingyu.playback.NativePlaylist;
import org.json.JSONObject;

/**
 * 洛雪音源的**原生**解析器 —— 这一轮真正要打通的那条链。
 *
 * 上一版的 {@link LxScriptResolver} 直接返回 UNSUPPORTED，理由成立但结论不完整：
 * "脚本是任意 JS，原生跑不了" 只否定了 WebView Worker 这一条路，并没有否定
 * "在原生里起一个 JS 引擎跑它"。用户实际复现的 `provider=qq kind=lx:tx` 走的正是
 * 洛雪脚本，所以上一版的原生链路**根本没有覆盖故障链路**。
 *
 * 这一版：脚本在 Service 进程里由 QuickJS 执行（见 {@link LxRuntimeHost}），
 * 宿主 API 按洛雪移动版协议实现。脚本没装、或没声明这个平台时仍然是 UNSUPPORTED
 * —— 那时才回落到 JS 通道，而不是假装"解析失败"。
 */
public final class LxNativeResolver implements SourceResolver {

    @Override
    public String id() {
        return "lx-native";
    }

    @Override
    public boolean supports(String providerId) {
        return LxPlatform.INSTANCE.sourceFor(providerId) != null
            && LxRuntimeHost.INSTANCE.capabilitiesFor(providerId) != null;
    }

    /**
     * 只回答"这个音源理论上能不能原生解析"，不发请求、不启引擎。
     *
     * 引擎没起来时能力表是空的，此时依然要返回 true：否则续播编排器会把它当成
     * "这个音源原生不支持"而直接放弃，而真相只是"引擎还没初始化"。
     */
    public boolean canAttempt(String providerId) {
        return LxPlatform.INSTANCE.sourceFor(providerId) != null
            && LxRuntimeHost.INSTANCE.hasScript();
    }

    public boolean canAttempt(NativePlaylist.Track track) {
        return track != null && canAttempt(track.providerId);
    }

    /**
     * 这首歌的取地址链路是不是洛雪自定义源。
     *
     * `provider=qq` 说的是**这首歌是谁**（身份），`lxSource=tx` 说的是**地址从哪来**（链路）。
     * `omni.getAudioSource` 里只要用户启用了脚本，所有在线歌曲都先走洛雪，所以这里判定的
     * 是"平台有没有对应的洛雪源"，与 provider 是不是 qq 无关。
     */
    public static boolean isLxTrack(NativePlaylist.Track track) {
        return track != null && LxPlatform.INSTANCE.sourceFor(track.providerId) != null;
    }

    @Override
    public SourceResolution resolve(NativePlaylist.Track track, String quality) {
        return resolve(track,quality,null);
    }

    public SourceResolution resolve(NativePlaylist.Track track, String quality, String failedScriptId) {
        if (track == null) return SourceResolution.failure("no track");
        String source = LxPlatform.INSTANCE.sourceFor(track.providerId);
        if (source == null) {
            return SourceResolution.unsupported("no lx platform for provider " + track.providerId);
        }
        if (!LxRuntimeHost.INSTANCE.hasScript()) {
            // 用户没启用自定义源：这不是故障，也不是"这首歌播不了"，明确说出来，
            // 让调用方回落到 JS 通道 —— 绝不能因为 provider=qq 就静默改走 musicu。
            return SourceResolution.unsupported("SCRIPT_NOT_INSTALLED");
        }
        final String task=java.util.UUID.randomUUID().toString();
        final long deadline=System.nanoTime()+20_000_000_000L;
        List<String> scripts=io.github.huleixin.tingyu.lx.LxScriptChain.INSTANCE.ids();
        io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lx-native-resolve-start",new com.getcapacitor.JSObject()
            .put("task",task).put("preference",quality).put("originalProvider",track.providerId).put("song",io.github.huleixin.tingyu.playback.PlaybackDiagnostics.anonKey(track.mediaId))
            .put("sourceRoute",track.sourceId).put("activeScript",LxRuntimeHost.INSTANCE.scriptId()).put("applicableScripts",scripts.size()));
        return attemptScripts(task,scripts,LxRuntimeHost.INSTANCE.scriptId(),failedScriptId,deadline,(id,scriptDeadline)->{
            String actualId=id.isEmpty()?LxRuntimeHost.INSTANCE.scriptId():id;
            final int[] budget={scripts.size()>1?3:12};
            return io.github.huleixin.tingyu.lx.LxScriptChain.INSTANCE.run(id,scriptDeadline,task,scripts.size()>1,access -> {
                java.util.LinkedHashSet<String> platforms=new java.util.LinkedHashSet<>();
                String preferred=LxRuntimeHost.INSTANCE.preferredSource();
                if(!preferred.isEmpty())platforms.add(preferred);else platforms.add(source);
                if(LxRuntimeHost.INSTANCE.autoSwitch()) {platforms.add(source);platforms.addAll(LxRuntimeHost.INSTANCE.priority());}
                SourceResolution failure=SourceResolution.failure("no matching recording");
                for(String platform:platforms) {
                    if(System.nanoTime()>=scriptDeadline||budget[0]<=0||Thread.currentThread().isInterrupted())break;
                    String provider=providerFor(platform);
                    List<String> qualitys=access.qualities(provider);
                    if(qualitys==null||qualitys.isEmpty())continue;
                    NativePlaylist.Track candidate=track;
                    if(!source.equals(platform)) {
                        candidate=null;
                        try {for(NativePlaylist.Track item:new BackupCatalog().search(provider,track.title+" "+track.artist,(scriptDeadline-System.nanoTime())/1_000_000L))
                            if(OriginalPlaybackFallback.matches(track,item)){candidate=item;break;}}catch(Exception ignored){}
                        if(candidate==null)continue;
                    }
                    String targetPlatform = candidate.providerId;
                    java.util.List<String> attempts = LxPlatform.INSTANCE.attemptsFor(
                        quality,
                        qualitys,
                        LxRuntimeHost.INSTANCE.autoDowngrade(),
                        false
                    );
                    JSONObject info=LxPlatform.INSTANCE.musicInfo(platform,candidate.providerId,candidate.mediaId,candidate.title,candidate.artist,candidate.album,
                        Math.max(0,Math.round(candidate.durationMs/1000.0)),candidate.artwork,candidate.providerData,qualitys);
                    attempts=LxPlatform.INSTANCE.recordingAttempts(attempts,info,LxRuntimeHost.INSTANCE.autoDowngrade());
                    for(String type : attempts) {
                        String wireType = access.wireQuality(targetPlatform, type);
                        for(int attempt=0;attempt<=LxRuntimeHost.INSTANCE.retries()&&budget[0]>0;attempt++) {
                            long remaining=(scriptDeadline-System.nanoTime())/1_000_000L;if(remaining<=0)break;
                            budget[0]--;
                            io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lx-native-musicUrl",new com.getcapacitor.JSObject()
                                .put("task",task).put("script",actualId).put("platform",platform).put("requested",wireType)
                                .put("declared",info.optJSONArray("types").length()).put("remainingMs",remaining));
                            LxOutcome outcome=access.resolve(platform,wireType,info,remaining);
                            if(Thread.currentThread().isInterrupted()||System.nanoTime()>=scriptDeadline)
                                return SourceResolution.failure("source cancelled or timeout");
                            if(outcome!=null&&outcome.getOk()&&isPlayable(outcome.getValue())) {
                                SourceResolution result=SourceResolution.ok(outcome.getValue(),resolvedQuality(type),System.currentTimeMillis());
                                return result.asBackup("lx:"+platform+":"+actualId,candidate.mediaId);
                            }
                            String reason=outcome==null?"empty audio response":outcome.getOk()?playabilityFailure(outcome.getValue()):outcome.getReason();
                            io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lx-native-resource-failed",new com.getcapacitor.JSObject()
                                .put("task",task).put("script",actualId).put("platform",platform).put("quality",type)
                                .put("category",io.github.huleixin.tingyu.lx.LxFailureInfo.category(reason))
                                .put("detail",io.github.huleixin.tingyu.lx.LxFailureInfo.safeDetail(reason)));
                            failure=SourceResolution.failure(io.github.huleixin.tingyu.lx.LxFailureInfo.userMessage(reason));
                            switch(io.github.huleixin.tingyu.lx.LxFailureInfo.category(reason)){
                                case "connection":case "dns":case "security":case "service":case "timeout":
                                case "authorization":case "throttle":case "cancelled":return failure;
                            }
                        }
                    }
                }
                return failure;
            });
        });
    }
    interface ScriptAttempt {SourceResolution run(String id,long deadline);}
    static SourceResolution attemptScripts(List<String> scripts,String activeId,String failedId,long deadline,ScriptAttempt work){
        return attemptScripts(java.util.UUID.randomUUID().toString(),scripts,activeId,failedId,deadline,work);
    }
    private static SourceResolution attemptScripts(String task,List<String> scripts,String activeId,String failedId,long deadline,ScriptAttempt work){
        SourceResolution last=SourceResolution.failure("暂无适用的自定义音源");
        int attempted=0;
        for(String id:scripts){
            String actual=id.isEmpty()?activeId:id;
            if(actual.equals(failedId))continue;
            if(Thread.currentThread().isInterrupted()||System.nanoTime()>=deadline)break;
            long start=System.nanoTime();attempted++;
            last=work.run(id,attempted<scripts.size()?Math.min(deadline,start+14_000_000_000L):deadline);
            io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lx-native-relay-attempt",new com.getcapacitor.JSObject()
                .put("task",task).put("script",actual).put("attempt",attempted).put("elapsedMs",(System.nanoTime()-start)/1_000_000L)
                .put("result",last.ok()?"resource-returned":"failed").put("reason",io.github.huleixin.tingyu.lx.LxFailureInfo.safeDetail(last.reason)));
            if(last.ok())return last.withLxTask(task);
        }
        io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lx-native-relay-end",new com.getcapacitor.JSObject()
            .put("task",task).put("attempts",attempted).put("deadlineReached",System.nanoTime()>=deadline)
            .put("cancelled",Thread.currentThread().isInterrupted()).put("reason",last.reason));
        return last.withLxTask(task);
    }
    private static String providerFor(String source) {
        switch(source){case "tx":return "qq";case "wy":return "netease";case "kg":return "kugou";case "kw":return "kuwo";case "mg":return "migu";default:return "";}
    }

    /** 与 JS validateRemoteUrl 同规则：只认公网 http(s)。 */
    static boolean isPlayable(String url) {
        return playabilityFailure(url).isEmpty();
    }
    static String playabilityFailure(String url) {
        if (url == null || url.isEmpty()) return "empty audio URL";
        String lower = url.toLowerCase(Locale.US);
        if (!lower.startsWith("https://") && !lower.startsWith("http://")) return "invalid audio URL protocol";
        try {
            io.github.huleixin.tingyu.lx.LxHttp.INSTANCE.validateUrl(url);
        } catch (Exception error) {
            return io.github.huleixin.tingyu.lx.LxFailureInfo.safeDetail(error.getMessage());
        }
        return "";
    }

    static String resolvedQuality(String type) {
        String canonical = LxPlatform.INSTANCE.canonicalQuality(type);
        if ("128k".equals(canonical)) return "standard";
        if ("320k".equals(canonical)) return "high";
        if ("flac".equals(canonical)) return "lossless";
        if ("flac24bit".equals(canonical)) return "flac24bit";
        if ("hires".equals(canonical)) return "hires";
        if ("atmos".equals(canonical)) return "atmos";
        if ("atmos_plus".equals(canonical)) return "atmos_plus";
        if ("master".equals(canonical)) return "master";
        if ("dolby".equals(canonical) || "atmos_master".equals(canonical)
                || "sky".equals(canonical) || "vivid".equals(canonical) || "jyeffect".equals(canonical)) {
            return canonical;
        }
        return "high";
    }
}
