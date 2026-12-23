package io.github.huleixin.tingyu.cast

import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.getcapacitor.JSObject
import io.github.huleixin.tingyu.BuildConfig
import io.github.huleixin.tingyu.FoliaNativePlugin
import io.github.huleixin.tingyu.FoliaPlaybackService
import io.github.huleixin.tingyu.playback.NativeAudioEngine
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONArray
import java.util.concurrent.Executors
import java.util.concurrent.Future

// One service-owned, user-initiated TV cast. Media3 remains the only song/transport owner.
data class TvCastDeviceUi(val id: String, val name: String)
data class TvCastState(
    val phase: String = "idle",
    val devices: List<TvCastDeviceUi> = emptyList(),
    val name: String? = null,
    val detail: String? = null,
    val takeover: Boolean = false,
    val active: Boolean = false,
    val searching: Boolean = false,
    val resumeOnPhone: Boolean = false,
)

object TvCastController {
    private val main = Handler(Looper.getMainLooper())
    private val work = Executors.newFixedThreadPool(3) { r -> Thread(r, "tingyu-tv-worker").apply { isDaemon = true } }
    private val mutable = MutableStateFlow(TvCastState())
    val state: StateFlow<TvCastState> = mutable.asStateFlow()
    private var app: Context? = null
    private var devices = emptyList<DlnaDevice>()
    @Volatile private var discovery = 0L
    @Volatile private var generation = 0L
    private var choice: DlnaDevice? = null
    private var run: Run? = null
    private var audioAttached = false
    private var muted = false
    private var ownsService = false
    private var restartPending = false
    private var restartAt = 0L
    private var discontinuityAt = 0L
    private var lastQueryAt = 0L
    private var lastReceiverMs: Long? = null
    private var queryInProgress = false
    private var consecutiveReceiverChecksFailed = 0
    private var cleanupBarrier: Future<*>? = null
    private var lastConfirmedAt = 0L
    private var stopping = false
    private var resumeKey = ""
    private var resumeMs: Long? = null
    private var pendingKey = ""
    private var pendingAnchor: Long? = null
    private var pendingReadyDeadline = 0L

    private class Run(val generation: Long, val device: DlnaDevice, val session: DlnaSession,
                      val stage: TvStageRenderer, val encoder: CastAvEncoder, val readyDeadline: Long) {
        var key = ""
        var anchor = 0L
        var attached = false
        var confirmed = false
        var bufferingAt = 0L
    }

    @JvmStatic fun enabledForBuild(): Boolean = BuildConfig.DEBUG || BuildConfig.TV_CAST_APPROVED
    @JvmStatic fun isAvailable(context: Context): Boolean = enabledForBuild() && Build.VERSION.SDK_INT >= 24

    @JvmStatic fun stateJson(): JSObject {
        val s = state.value
        return JSObject().put("phase", s.phase).put("active", TvStageRenderer.active())
            .put("name", s.name ?: "").put("detail", s.detail ?: "")
            .put("takeover", s.takeover).put("searching", s.searching)
            .put("devices", JSONArray(s.devices.map { JSObject().put("id", it.id).put("name", it.name) }))
    }

    private fun post(action: () -> Unit) {
        if (!enabledForBuild()) return
        if (Looper.myLooper() == Looper.getMainLooper()) action() else main.post(action)
    }

    private fun show(value: TvCastState) {
        mutable.value = value
        FoliaNativePlugin.publishTvCastState(stateJson())
        TvCastService.refresh(value)
    }

    /** Search is explicitly initiated by the TV control. Does not replace an active connection. */
    fun search(context: Context) = post {
        app = context.applicationContext
        if (mutable.value.active || mutable.value.phase == "connecting" || stopping) return@post
        scan()
    }

    fun rescan() = post { if (app != null && !stopping && mutable.value.phase != "connecting") scan() }

    private fun scan() {
        val ctx = app ?: return
        val id = ++discovery
        val old = mutable.value
        show(old.copy(phase = if (old.active) old.phase else "searching", searching = true, detail = null, takeover = false))
        work.execute {
            try {
                val result = DlnaLan(ctx).discover { id != discovery }
                main.post {
                    if (id != discovery) return@post
                    devices = result
                    val now = mutable.value
                    show(now.copy(phase = if (now.active) now.phase else "devices",
                        devices = result.map { TvCastDeviceUi(it.id, it.name) }, searching = false,
                        detail = if (result.isEmpty()) "未发现支持实时视频的电视。请检查同一 Wi-Fi、电视投屏功能与局域网权限。" else null))
                }
            } catch (failure: Throwable) {
                main.post {
                    if (id != discovery) return@post
                    val now = mutable.value
                    show(now.copy(phase = if (now.active) now.phase else "error", searching = false, detail = reason(failure)))
                }
            }
        }
    }

    fun confirmTakeover() = post {
        val device = choice ?: return@post
        if (mutable.value.resumeOnPhone && !NativeAudioEngine.isPlaybackActive()) {
            val ctx = app ?: return@post
            if (!NativeAudioEngine.hasInstance()) return@post
            val engine = NativeAudioEngine.get(ctx)
            val error = engine.castIncompatibility()
            if (error != null) { show(mutable.value.copy(detail = audioReason(error))); return@post }
            engine.setCastLocalMuted(true); muted = true
            NativeAudioEngine.mediaAction("play")
        }
        connect(device.id, true)
    }
    fun connect(id: String, allowTakeover: Boolean = false) = post {
        if (stopping || mutable.value.phase == "connecting") return@post
        val device = devices.firstOrNull { it.id == id } ?: choice?.takeIf { it.id == id } ?: return@post
        val ctx = app ?: return@post
        connectDiscovered(ctx, device, allowTakeover)
    }
    /** Accept a device only after descriptor/capability verification. */
    internal fun connectDiscovered(context: Context, device: DlnaDevice, allowTakeover: Boolean = false) = post {
        if (stopping || mutable.value.phase == "connecting") return@post
        if (run?.device?.id == device.id && mutable.value.phase == "active") return@post
        app = context.applicationContext
        val ctx = app ?: return@post
        if (!NativeAudioEngine.hasInstance() || !NativeAudioEngine.isPlaybackActive() || !FoliaPlaybackService.isRunning()) {
            if (muted && !audioAttached) { if(NativeAudioEngine.isActive())NativeAudioEngine.mediaAction("pause"); clearOutput(false) }
            show(mutable.value.copy(phase = "error", detail = "请先播放一首支持投屏的本地歌曲。", takeover = false))
            return@post
        }
        val reason = NativeAudioEngine.get(ctx).castIncompatibility()
        if (reason != null) {
            if (muted && !audioAttached) { NativeAudioEngine.mediaAction("pause"); clearOutput(false) }
            show(mutable.value.copy(phase = "error", detail = audioReason(reason), takeover = false)); return@post
        }
        discovery++
        if(muted){if(pendingKey != NativeAudioEngine.currentKey() || pendingAnchor==null)rememberAnchor()}
        else clearAnchor()
        choice = device
        restartPending = false
        val old = detachRun()
        if (!ownsService) {
            try {
                androidx.core.content.ContextCompat.startForegroundService(ctx, Intent(ctx, TvCastService::class.java))
                ownsService = true
            } catch (_: RuntimeException) {
                closeAsync(old); clearOutput(false)
                show(mutable.value.copy(phase = "error", detail = "系统限制了后台投屏服务，请重新打开播放页后再试。", active = false))
                return@post
            }
        }
        launch(device, allowTakeover, old)
    }

    private fun launch(device: DlnaDevice, allowTakeover: Boolean, old: Run? = null) {
        val ctx = app ?: return
        val id = ++generation
        lastQueryAt = 0L; lastReceiverMs = null; queryInProgress = false; consecutiveReceiverChecksFailed = 0
        lastConfirmedAt = 0L; restartPending = false
        show(mutable.value.copy(phase = "connecting", name = device.name, detail = "正在连接电视…", takeover = false,
            searching = false, active = muted, resumeOnPhone = false))
        val barrier = cleanupBarrier
        work.execute {
            runCatching { barrier?.get() }; closeRun(old)
            if (id != generation) return@execute
            var session: DlnaSession? = null
            try {
                session = DlnaLan(ctx).open(device)
                if (!allowTakeover && session.isAlreadyPlaying()) {
                    session.cancel(); session.close()
                    main.post {
                        if (id != generation) return@post
                        val hadMuted = muted
                        if (hadMuted) {
                            NativeAudioEngine.mediaAction("pause"); clearOutput(false)
                        }
                        show(mutable.value.copy(phase = "devices", detail = "电视正在播放其他内容，是否切换为听屿？",
                            active = false, takeover = true, name = device.name, resumeOnPhone = hadMuted))
                        stopService()
                    }
                    return@execute
                }
                if (id != generation) { session.cancel(); session.close(); return@execute }
                val accepted = checkNotNull(session)
                main.post { if (id == generation) prepare(ctx, device, accepted, allowTakeover, id)
                    else { accepted.cancel(); work.execute { accepted.close() } } }
            } catch (e: Throwable) {
                session?.cancel()
                runCatching { session?.close() }
                main.post { if (id == generation) fail(reason(e), muted) }
            }
        }
    }

    private fun prepare(ctx: Context, device: DlnaDevice, session: DlnaSession, allowTakeover: Boolean, id: Long) {
        var encoder: CastAvEncoder? = null
        var stage: TvStageRenderer? = null
        try {
            val hardware=CastAvEncoder.supportsHardware720p()
            encoder = CastAvEncoder(if(hardware)1280 else 640,if(hardware)720 else 360,if(hardware)24 else 15,
                { bytes -> session.publish(bytes) }, { error ->
                    main.post { if (id == generation) fail(encoderReason(error), muted) }
                })
            encoder.start()
            stage = TvStageRenderer(ctx, encoder.videoSurface(), encoder.width(), encoder.height())
            stage.start()
            val value = Run(id, device, session, stage, encoder, SystemClock.elapsedRealtime() + 20000)
            run = value
            // This state is also the opt-in gate for the existing stage-config publisher.
            show(mutable.value.copy(active = muted, detail = "正在准备横屏歌词舞台…"))
            awaitStage(value, allowTakeover)
        } catch (error: Throwable) {
            stage?.close()
            val abandonedEncoder = encoder
            session.cancel()
            work.execute { runCatching { abandonedEncoder?.close() }; runCatching { session.close() } }
            fail(reason(error), muted)
        }
    }

    private fun awaitStage(value: Run, takeover: Boolean) {
        if (value !== run || value.generation != generation) return
        if (value.stage.hasRendererError()) { fail(value.stage.errorMessage() ?: "歌词舞台无法渲染。", muted); return }
        val preparingKey=NativeAudioEngine.currentKey()
        if (!value.stage.readyForTrack(preparingKey)) {
            // Preserve a requested seek/new-track anchor during muted renderer rebuilds.
            val requested=pendingAnchor?.takeIf { pendingKey==preparingKey }
            NativeAudioEngine.mediaClock(preparingKey)?.let {
                value.stage.updateClock((requested?:it[0])*1000,requested==null&&it[1]==1L)
            }
            if (SystemClock.elapsedRealtime() >= value.readyDeadline) { fail("歌词舞台初始化超时。", muted); return }
            main.postDelayed({ awaitStage(value, takeover) }, 100)
            return
        }
        val ctx = app ?: return
        val key = NativeAudioEngine.currentKey()
        val clock = NativeAudioEngine.mediaClock(key)
        if (key.isEmpty() || clock == null || clock[1] != 1L) {
            if (SystemClock.elapsedRealtime() >= value.readyDeadline) { fail("当前没有可编码的播放音频。", muted); return }
            main.postDelayed({ awaitStage(value, takeover) }, 100)
            return
        }
        value.key = key; value.anchor = clock[0]
        value.stage.updateClock(value.anchor * 1000, true)
        val engine = NativeAudioEngine.get(ctx)
        val requested=pendingAnchor?.takeIf { pendingKey==key } ?: -1L
        val failure = if (audioAttached) engine.replaceCastPcm(value.encoder, true, requested) else engine.beginCastPcm(value.encoder, true, requested)
        if (failure != null) { fail(audioReason(failure), muted); return }
        value.anchor = value.encoder.anchorMediaPositionMs()
        clearAnchor()
        value.stage.updateClock(value.anchor * 1000, true)
        audioAttached = true; value.attached = true
        show(mutable.value.copy(detail = "正在确认电视播放音视频流…"))
        awaitEncoded(value,takeover,SystemClock.elapsedRealtime()+10000)
        tick()
    }

    private fun awaitEncoded(value:Run,takeover:Boolean,deadline:Long) {
        if(run!==value||value.generation!=generation)return
        // The renderer must have produced real encoded video and decoder-sourced audio
        // before asking the television to play. Static scenes may use repeated visual frames.
        if(value.encoder.videoFrames()<3 || value.encoder.audioFrames()<10) {
            if(SystemClock.elapsedRealtime()>=deadline){android.util.Log.w("TingyuTvCast", "startup_timeout "+value.encoder.startupCounts()+" renderedTicks="+value.stage.renderTotalTicks()+" "+value.stage.surfaceCounts());fail("电视舞台编码尚未产生足够的音视频帧。",muted);return}
            main.postDelayed({awaitEncoded(value,takeover,deadline)},100)
            return
        }
        val ctx=app ?: return
        work.execute {
            try {
                value.session.start({ value.generation != generation }, takeover)
                main.post {
                    if (run !== value || value.generation != generation) return@post
                    if (!value.encoder.hasAv()) { fail("电视尚未收到完整的音视频编码。", muted); return@post }
                    NativeAudioEngine.get(ctx).setCastLocalMuted(true)
                    muted = true; value.confirmed = true; lastConfirmedAt = SystemClock.elapsedRealtime()
                    show(mutable.value.copy(phase = "active", active = true, detail = null, takeover = false))
                }
            } catch (error: Throwable) {
                main.post { if (value === run && value.generation == generation) fail(reason(error), muted) }
            }
        }
    }

    private val tickRunnable = Runnable { tick() }

    /** All reads of Media3 and renderer updates run on the application main looper. */
    private fun tick() {
        main.removeCallbacks(tickRunnable)
        if (stopping) return
        val ctx = app ?: return
        val value = run
        val now = SystemClock.elapsedRealtime()
        if (restartPending && value == null) {
            val device = choice ?: return
            if (!NativeAudioEngine.isActive()) { fail("播放已结束，电视投屏已停止。", muted); return }
            if (!NativeAudioEngine.isPlaybackActive()) {
                pendingReadyDeadline=0L
                if(mutable.value.phase!="paused")show(mutable.value.copy(phase = "paused", active = true, detail = "已暂停，继续播放时重新接入电视。"))
                main.postDelayed(tickRunnable,500);return
            } else if (now >= restartAt && cleanupBarrier?.isDone != false) {
                if(pendingReadyDeadline==0L)pendingReadyDeadline=now+20000
                if(now>=pendingReadyDeadline){fail("播放恢复超时，电视已断开。",true);return}
                val key = NativeAudioEngine.currentKey()
                val clock = NativeAudioEngine.mediaClock(key)
                if (clock != null && clock[1] == 1L) {
                    launch(device, false)
                    return
                }
            }
            main.postDelayed(tickRunnable, 160)
            return
        }
        if (value == null || !value.attached) return
        if (!NativeAudioEngine.isActive()) { fail("播放已结束，电视投屏已停止。", muted); return }
        if (!NativeAudioEngine.isPlaybackActive()) {
            if (!muted) { fail("播放已暂停，未完成连接。", false); return }
            restartFromCurrent(paused = true); return
        }
        val key = NativeAudioEngine.currentKey()
        val incompatibility = NativeAudioEngine.get(ctx).castIncompatibility()
        if (incompatibility != null) { fail(audioReason(incompatibility), muted); return }
        if (key != value.key && key.isNotEmpty()) {
            if (muted) restartFromCurrent() else fail("切歌时连接尚未完成，请重新连接电视。", false)
            return
        }
        if (value.stage.hasRendererError()) { fail(value.stage.errorMessage() ?: "电视舞台渲染中断。", muted); return }
        if (!value.encoder.running()) { fail("实时音视频编码已停止。", muted); return }
        value.session.failure?.let { fail(it, muted); return }
        val clock = NativeAudioEngine.mediaClock(key)
        val playing=clock?.getOrNull(1)==1L
        if(!playing && value.confirmed){
            if(value.bufferingAt==0L)value.bufferingAt=now
            else if(now-value.bufferingAt>=1500L){restartFromCurrent();return}
        }else if(playing)value.bufferingAt=0L
        value.stage.updateClock(value.anchor * 1000 + value.encoder.renderPositionUs(),playing)
        if (value.confirmed && now - lastConfirmedAt > 4000 && !value.session.hasReceiver) {
            fail("电视已断开，请重新连接或在手机继续。", true); return
        }
        if (value.confirmed && !queryInProgress && now - lastQueryAt >= 2500) {
            lastQueryAt = now; queryInProgress = true
            work.execute {
                val verified = runCatching { value.session.verifyReceiver() }.getOrDefault(false)
                val position = if (verified) runCatching { value.session.positionMs() }.getOrNull() else null
                main.post {
                    if (run !== value) return@post
                    queryInProgress = false
                    if (verified) { lastConfirmedAt = SystemClock.elapsedRealtime(); consecutiveReceiverChecksFailed = 0 }
                    else if (++consecutiveReceiverChecksFailed >= 2) { fail("电视已停止接收或由其他内容接管。", true); return@post }
                    val emitted = value.encoder.audioPositionUs() / 1000
                    if (position != null && position in 0..(emitted + 1000) && (lastReceiverMs ?: 0) <= position) lastReceiverMs = position
                }
            }
        }
        main.postDelayed(tickRunnable, 160)
    }

    @JvmStatic fun onNativeDiscontinuity() = post {
        if (!audioAttached || stopping) return@post
        // A second seek while the prior session is closing/preparing replaces its target.
        if (muted && (restartPending || run?.attached != true)) { rememberAnchor(); return@post }
        if(run?.attached != true)return@post
        // Native callbacks for one physical seek/track transition may arrive in a burst.
        val now = SystemClock.elapsedRealtime()
        if (now - discontinuityAt < 250) { if(muted)rememberAnchor();return@post }
        discontinuityAt = now
        if (muted) restartFromCurrent()
        else fail("播放位置已改变，请重新连接电视。", false)
    }

    private fun rememberAnchor(){
        val key=NativeAudioEngine.currentKey()
        val clock=NativeAudioEngine.mediaClock(key)
        if(key.isNotEmpty()&&clock!=null){pendingKey=key;pendingAnchor=clock[0]}
    }
    private fun clearAnchor(){pendingKey="";pendingAnchor=null;pendingReadyDeadline=0}

    private fun restartFromCurrent(paused: Boolean = false) {
        rememberAnchor();pendingReadyDeadline=0
        generation++
        val old = detachRun()
        closeAsync(old)
        restartPending = true; restartAt = SystemClock.elapsedRealtime() + 350
        show(mutable.value.copy(phase = if (paused) "paused" else "connecting", active = true,
            detail = if (paused) "已暂停，继续播放时重新接入电视。" else "正在接入新的播放位置…"))
        main.removeCallbacks(tickRunnable); main.postDelayed(tickRunnable, 160)
    }

    private fun detachRun(cancelNetwork: Boolean = true): Run? {
        val value = run; run = null
        if (value != null) {
            if (cancelNetwork) value.session.cancel()
            value.stage.close()
        }
        return value
    }

    private fun closeRun(value: Run?) {
        value ?: return
        runCatching { value.session.close() }
        runCatching { value.encoder.close() }
    }

    private fun closeAsync(value: Run?) {
        if (value != null) {
            val prior = cleanupBarrier
            cleanupBarrier = work.submit { runCatching { prior?.get() }; closeRun(value) }
        }
    }

    private fun clearOutput(allowPlay: Boolean) {
        val ctx = app
        if ((audioAttached || muted) && ctx != null && NativeAudioEngine.hasInstance()) {
            if (!allowPlay && muted) NativeAudioEngine.mediaAction("pause")
            NativeAudioEngine.get(ctx).endCastPcm()
        }
        muted = false; audioAttached = false
        TvStageRenderer.clearSessionConfig()
        clearAnchor()
    }

    private fun fail(message: String, pause: Boolean) {
        generation++; restartPending = false; main.removeCallbacks(tickRunnable)
        if (pause && NativeAudioEngine.isActive()) {
            val v = run
            resumeKey = NativeAudioEngine.currentKey()
            resumeMs = if (v != null && v.key == resumeKey) receiverMediaMs(v,lastReceiverMs) else null
            NativeAudioEngine.mediaAction("pause")
        }
        val old = detachRun()
        clearOutput(false)
        closeAsync(old)
        stopService()
        show(mutable.value.copy(phase = "error", active = false, detail = message.take(240),
            takeover = false, resumeOnPhone = pause))
    }

    fun dismiss() = post {
        if (mutable.value.searching) {
            discovery++; show(mutable.value.copy(phase = if (mutable.value.active) mutable.value.phase else "idle", searching = false))
        } else if (mutable.value.phase == "connecting" && !muted) {
            generation++; restartPending = false
            clearOutput(true); closeAsync(detachRun()); stopService()
            show(TvCastState(devices = devices.map { TvCastDeviceUi(it.id, it.name) }))
        }
    }

    fun retry() = post {
        val device = choice
        if (device == null) { scan(); return@post }
        if(!mutable.value.resumeOnPhone||!NativeAudioEngine.isActive()){connect(device.id,false);return@post}
        val barrier=cleanupBarrier
        val ticket=++generation
        show(mutable.value.copy(phase="connecting",active=false,detail="正在结束上一次投屏…"))
        work.execute {
            runCatching { barrier?.get() }
            main.post {
                if(ticket!=generation)return@post
                val ctx = app ?: return@post
                val engine = NativeAudioEngine.get(ctx)
                val error = engine.castIncompatibility()
                if (error != null) { show(mutable.value.copy(phase="error",detail=audioReason(error))); return@post }
                engine.setCastLocalMuted(true); muted = true
                if(resumeKey==NativeAudioEngine.currentKey()&&resumeMs!=null){
                    pendingKey=resumeKey;pendingAnchor=resumeMs
                }else rememberAnchor()
                NativeAudioEngine.mediaAction("play")
                show(mutable.value.copy(phase="devices"))
                connect(device.id, false)
            }
        }
    }

    fun continueOnPhone() = post {
        val barrier=cleanupBarrier
        val ticket=++generation
        val shouldResume=mutable.value.resumeOnPhone
        val key=resumeKey
        val position=resumeMs
        work.execute {
            // No concurrent local output before the prior owned-TV Stop attempt has completed.
            runCatching { barrier?.get() }
            main.post {
                if(ticket!=generation)return@post
                if(shouldResume&&NativeAudioEngine.isActive()&&
                    (key.isEmpty()||key==NativeAudioEngine.currentKey())){
                    position?.let { NativeAudioEngine.mediaSeek(it) }
                    NativeAudioEngine.mediaAction("play")
                }
                resumeKey="";resumeMs=null
                show(TvCastState(devices = devices.map { TvCastDeviceUi(it.id,it.name) }))
            }
        }
    }

    /** Stop the owned receiver before allowing any local audible output. */
    fun stop() = post {
        if (stopping) return@post
        if(!ownsService && run==null && !audioAttached && !muted && !restartPending) {
            discovery++;generation++;show(TvCastState(devices=devices.map { TvCastDeviceUi(it.id,it.name) }));return@post
        }
        discovery++; generation++; restartPending = false; main.removeCallbacks(tickRunnable)
        val value = run
        val wasMuted = muted
        val playing = NativeAudioEngine.isPlaybackActive()
        val key = NativeAudioEngine.currentKey()
        if (wasMuted && NativeAudioEngine.isActive()) NativeAudioEngine.mediaAction("pause")
        val last = lastReceiverMs
        val emittedLimit = value?.encoder?.audioPositionUs()?.div(1000) ?: 0
        stopping = true
        val old = detachRun(cancelNetwork = false)
        val barrier = cleanupBarrier
        show(mutable.value.copy(phase = "connecting", detail = "正在停止电视播放…"))
        work.execute {
            runCatching { barrier?.get() }
            val receiver = old?.let { runCatching { it.session.positionMs() }.getOrNull() }
            val trusted = receiver?.takeIf { it in 0..(emittedLimit+1000) } ?: last
            val position = old?.let { r -> if (key == r.key) receiverMediaMs(r,trusted) else null }
            closeRun(old)
            main.post {
                clearOutput(true); stopping = false; stopService()
                if (wasMuted && playing && NativeAudioEngine.currentKey() == key) {
                    if (position != null) {
                        NativeAudioEngine.mediaSeek(position); NativeAudioEngine.mediaAction("play")
                        show(TvCastState(devices = devices.map { TvCastDeviceUi(it.id, it.name) }))
                    } else {
                        resumeKey = key; resumeMs = null
                        show(mutable.value.copy(phase = "error", active = false, detail = "投屏已停止。电视实际进度无法确认，请选择在手机继续。",
                            takeover = false, resumeOnPhone = true))
                    }
                } else show(TvCastState(devices = devices.map { TvCastDeviceUi(it.id, it.name) }))
            }
        }
    }

    private fun stopService() {
        if (ownsService) {
            ownsService = false
            app?.let { it.stopService(Intent(it, TvCastService::class.java)) }
        }
    }

    @JvmStatic fun onServiceDestroyed() = post {
        if (ownsService && !stopping) { ownsService = false; fail("系统已停止投屏服务。", muted) }
    }
    @JvmStatic fun onPlaybackServiceDestroyed() = post {
        if (run != null || restartPending) fail("音乐播放服务已结束。", muted)
    }

    /** A live receiver may report elapsed time from its first GOP. Only correct known near-origin
     * sessions; reconnections and unknown program origin must ask before local resume. */
    private fun receiverMediaMs(value: Run, relative: Long?): Long? {
        if (relative == null || value.session.receiverGeneration != 1L) return null
        val audio = value.session.receiverFirstAudioPtsMs ?: return null
        val video = value.session.receiverFirstVideoPtsMs ?: return null
        if (kotlin.math.abs(audio-video) > 250) return null
        val origin = minOf(audio,video)-100L // the mux's documented 9,000-tick guard
        if (origin !in 0..250) return null
        val emitted = value.encoder.audioPositionUs()/1000
        val elapsed = relative + origin
        return (value.anchor+elapsed).takeIf { elapsed in 0..(emitted+1000) }
    }

    private fun encoderReason(code:String):String = when {
        code.startsWith("encode_") -> "设备的音视频编码器发生错误，请重试。"
        code=="pcm_backpressure" -> "电视编码速度不足，无法稳定输出音频。"
        code=="unsupported_pcm_format"||code=="pcm_format_changed" -> "当前音频 PCM 格式无法继续投屏。"
        code=="avc_missing_parameter_sets" -> "设备未提供有效 H.264 编码参数。"
        else -> audioReason(code)
    }

    private fun audioReason(code: String): String = when (code) {
        "source_not_verified_for_cast", "protected_source" -> "此音源尚未验证允许投屏；目前仅支持有权播放的本地音乐。"
        "usb_exclusive", "usb_bit_perfect" -> "USB 独占或 Bit-Perfect 路径无法提供兼容 PCM，请切回普通输出后重试。"
        "automix_enabled" -> "请关闭自动混音后重试投屏。"
        "unsupported_playback_speed" -> "目前只支持正常播放速度投屏。"
        "playback_not_active", "no_native_pcm" -> "当前没有正常播放的原生 PCM 音频。"
        "cast_already_active" -> "已有投屏音频会话，请停止后重试。"
        else -> "当前音频输出路径不支持实时投屏。"
    }

    /** Local test/diagnostic counters; never include URLs, device addresses or song identity. */
    internal fun counters(): JSObject {
        val value = run
        val encoder = value?.encoder
        return JSObject().put("phase", mutable.value.phase).put("muted", muted)
            .put("stageReady", value?.stage?.ready() == true)
            .put("videoFrames", encoder?.videoFrames() ?: 0)
            .put("audioFrames", encoder?.audioFrames() ?: 0)
            .put("nonZeroSamples", encoder?.nonZeroSamples() ?: 0)
            .put("anchorMediaPositionMs", value?.anchor ?: 0)
            .put("audioPositionUs", encoder?.audioPositionUs() ?: 0)
            .put("lastAudioPtsUs", encoder?.lastAudioPtsUs() ?: 0)
            .put("lastVideoPtsUs", encoder?.lastVideoPtsUs() ?: 0)
            .put("videoCodec", encoder?.videoCodec() ?: "").put("audioCodec", encoder?.audioCodec() ?: "")
            .put("videoWidth",encoder?.width() ?: 0).put("videoHeight",encoder?.height() ?: 0).put("targetFps",encoder?.targetFps() ?: 0)
            .put("renderPositionUs",encoder?.renderPositionUs() ?: 0)
            .put("mutedPcmBytes",encoder?.mutedPcmBytes() ?: 0)
            .put("renderTicks",value?.stage?.renderTicks() ?: 0)
            .put("renderTotalTicks",value?.stage?.renderTotalTicks() ?: 0)
            .put("renderWindowMs",value?.stage?.renderWindowMs() ?: 0)
            .put("renderMaxGapMs",value?.stage?.renderMaxGapMs() ?: 0)
            .put("renderStatsAgeMs",value?.stage?.renderStatsAgeMs() ?: 0)
            .put("receiverBytes", value?.session?.receiverBytes ?: 0)
            .put("surfaceDelivery",value?.stage?.surfaceCounts() ?: "")
    }

    private fun reason(e: Throwable): String =
        if (e is DlnaException) e.message ?: "电视投屏连接失败。"
        else when (e) {
            is SecurityException -> "局域网访问权限不可用，请检查系统设置。"
            is IllegalArgumentException -> "设备不支持当前的实时音视频格式。"
            else -> "电视投屏无法建立，请检查设备及网络后重试。"
        }
}