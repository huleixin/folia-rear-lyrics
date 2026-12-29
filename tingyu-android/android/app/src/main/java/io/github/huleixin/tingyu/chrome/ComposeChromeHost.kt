package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.chrome.TingYuMotion

import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import io.github.huleixin.tingyu.minimal.style.PlayerStyle
import android.os.Build
import android.os.SystemClock
import android.view.ViewGroup
import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.sp
import android.webkit.WebView
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.EnterExitState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.updateTransition
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.layout
import androidx.compose.ui.unit.offset
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.zIndex
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.ComposeView
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.ViewCompositionStrategy
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.input.pointer.pointerInput
import com.kyant.backdrop.backdrops.layerBackdrop
import com.kyant.backdrop.backdrops.rememberLayerBackdrop
import io.github.huleixin.tingyu.minimal.ui.MinimalQueueSheet
import kotlinx.coroutines.delay
import io.github.huleixin.tingyu.minimal.ui.MinimalSheetScrim
import io.github.huleixin.tingyu.minimal.ui.minimalSheetEnter
import io.github.huleixin.tingyu.minimal.ui.minimalSheetExit
import org.json.JSONObject
import kotlin.math.roundToInt

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/ComposeChromeHost.kt
// Stable WebView identity; native pages and the live stage use separate GPU backdrop sources.
internal val LocalWebOverlayActive = compositionLocalOf { false }
class ComposeChromeHost(private val web: WebView, var listener: ChromeActionListener) {
    private val playerStyles = io.github.huleixin.tingyu.minimal.style.PlayerStyleController(web.context)
    var playerStyleListener: ((String) -> Unit)? = null
    fun playerStyleId(): String = playerStyles.style.value.id
    fun openPlayerStyles() { playerStyles.open() }
    fun restorePlayerStyle(id: String?) { playerStyles.restoreStyle(id) }
    /** Text actions use the existing action event with a text field, never a fake numeric value. */
    var nativeTextActionListener: ((String,String,String,String)->Unit)? = null
    fun setTextActionListener(value: ((String,String,String,String)->Unit)?) { nativeTextActionListener = value }
    var stageLayoutListener:((JSONObject)->Unit)?=null
    var stageControlBlockListener:((JSONObject)->Unit)?=null
    private var stageControlBlocked=false
    fun stageControlBlockSnapshot()=JSONObject().put("blocked",stageControlBlocked)
    private var stageLayout=JSONObject()
    fun stageLayoutSnapshot():JSONObject=stageLayout
    private val brandLaunch = (web.context as? io.github.huleixin.tingyu.MainActivity)?.brandLaunch ?: BrandLaunchState()
    private var appearanceStyle by mutableStateOf(InterfaceAppearance.style(web.context))
    private var appearanceMode by mutableStateOf(InterfaceAppearance.mode(web.context))
    private var customTheme by mutableStateOf(CustomThemeStore.read(web.context))
    var customThemeAppliedListener: (() -> Unit)? = null
    internal fun applyCustomThemeSeed(seed: ThemeSeed) {
        customTheme = CustomThemeStore.save(web.context, seed)
        setAppearance(appearanceMode, "custom")
        customThemeAppliedListener?.invoke()
    }
    fun openCustomThemeEditor(): Boolean {
        if (!active || !focused || host?.isAttachedToWindow != true || stageExit.active) return false
        showNativeSettings(NativeSettingsDestination("customTheme"))
        return true
    }
    private var dockSelection by mutableStateOf(ChromeDockStyle.read(web.context))
    private val dockStyle get() = dockSelection.layout
    fun updateDockStyle(style: String?, floating: String?) {
        dockSelection = ChromeDockStyle.update(web.context, style, floating)
    }
    fun dockStyleId(): String = dockStyle
    // 极简播放页第一阶段：数据全部来自既有播放器与统一歌词交付点，命令走同一条动作总线。
    private val minimal = io.github.huleixin.tingyu.minimal.MinimalPlayerRuntime.get(web.context)
    private var stageWave by mutableStateOf<StageWaveVisit?>(null)
    private var directWave by mutableStateOf<StageWaveVisit?>(null)

    private fun cancelWave(visit: StageWaveVisit) {
        if (stageWave !== visit || visit.cancelled) return
        visit.cancelled = true
        if (visit.session == minimal.session()) {
            listener.onAction("minimal", visit.session, "returnFromStage", visit.request.toDouble())
        }
    }

    private val minimalCommands = io.github.huleixin.tingyu.minimal.BridgeMinimalCommands(
        { action, value ->
            val session = minimal.session()
            if (session.isEmpty()) return@BridgeMinimalCommands false
            if (action == io.github.huleixin.tingyu.minimal.MinimalActions.OPEN_STAGE) {
                val state = minimal.state.value
                if (stageWave != null || state.controls.detour || !active || !focused ||
                    destination != "stage" || webOverlay || stageExit.active) return@BridgeMinimalCommands false
                val request = state.controls.stageMotionToken + 1L
                stageWave = StageWaveVisit(request, session, state.playback.track.key, web.width, web.height)
                settingsTrace("wave-start", "request" to request)
                listener.onAction("minimal", session, action, request.toDouble())
            } else listener.onAction("minimal", session, action, value)
            true
        },
        { minimal.bridgeLive() },
    )
    /**
     * 队列的**宿主级**命令出口（2026-11-05 队列专项）。
     *
     * 队列抽屉可以从推荐首页、歌单、舞台、极简页任意一处打开，它不属于极简播放页；
     * 因此这里**不能**用 minimal.bridgeLive() 当可用性 —— 那是"桥帧还新鲜"的判定，
     * 只在极简页正在推帧时才成立。从首页打开队列时极简页没有帧，20 秒后 bridgeLive()
     * 恒为 false，`BridgeMinimalCommands.send()` 第一行就会 return false，点歌/播放模式/
     * 删除/排序全部静默丢弃（真机表现：按钮无反应、点歌永远停在"正在切换…"）。
     *
     * 队列动作由 JS 的模块级监听者接收（nativeMinimalQueue.onQueueActionEvent，按 id 过滤），
     * 极简页从未打开时 session 为空也照样送达；这里只要求宿主还在组合里（suspend 期间不再假装能发）。
     */
    private val queueCommands = io.github.huleixin.tingyu.minimal.BridgeMinimalCommands(
        { action, value ->
            listener.onAction("minimal", minimal.session(), action, value)
            // 日志证据：bridgeLive 为 false 时旧实现会在这里之前就 return，真机可据此对照。
            android.util.Log.i("TingyuQueue", "send $action=${value.toInt()} bridgeLive=${minimal.bridgeLive()} session=${minimal.session().take(8)}")
            true
        },
        { active },
    )
    init { minimal.start()
        if (!minimalPlayerEnabled()) android.util.Log.w("TingyuMinimal",
            "COMPOSE_MINIMAL_PLAYER=false — 极简页停在 WebView（回滚开关 TINGYU_COMPOSE_MINIMAL）")
    }
    /** JS 侧只在 probe 说 true 时才让出极简页；这里是唯一的判定点。 */
    private fun minimalPlayerEnabled(): Boolean =
        io.github.huleixin.tingyu.BuildConfig.COMPOSE_MINIMAL_PLAYER && Build.VERSION.SDK_INT >= 24

    /**
     * 桥帧：只带 Compose 页没法从原生拿到的部分（模式、可用性、浏览器音频通道的位置）。
     *
     * <p>返回"我现在能不能真的画这一页"。JS 只在这个回答为 true 之后才卸掉 WebView 极简页 ——
     * 于是"原生拿不出页面"永远不会变成一块空白，最多是晚一秒让出。
     */
    fun minimalQueue(value: JSONObject): Boolean = minimal.onQueueSnapshot(value)

    fun minimalQueueCurrent(value: JSONObject) {
        minimal.onQueueCurrent(value)
    }

    /** 工具页快照。版本倒退丢弃，与队列同一套乱序保护。 */
    fun minimalTools(value: JSONObject): Boolean = minimal.onToolsSnapshot(value)

    /** WebView 侧入口要的工具页编号 → 宿主页面名。 */
    fun openNativeTools(page: Int) {
        when (page) {
            1 -> openNativeTools("quality")
            2 -> openNativeTools("effects")
            3 -> openNativeTools("lyrics")
            4 -> Unit // Third-party sources are managed only in experimental settings.
        }
    }

    /** 上一次桥帧接受状态的日志去重：只在状态或原因变化时打一条。 */
    private var lastFrameAccept: Boolean? = null

    fun minimalFrame(value: JSONObject): Boolean {
        minimal.onBridgeFrame(value)
        val flagOn = minimalPlayerEnabled()
        val accept = flagOn && !webOverlay
        if (accept != lastFrameAccept) {
            lastFrameAccept = accept
            val reason = when {
                accept -> "accept: Compose 绘制极简页"
                !flagOn -> "reject: COMPOSE_MINIMAL_PLAYER=false → WebView 极简页"
                else -> "reject: WebView 弹层打开 → 暂时让位"
            }
            android.util.Log.i("TingyuMinimal", "$reason at=${System.currentTimeMillis()}")
        }
        return accept
    }

    fun minimalDiagnostics(): JSONObject = minimal.diagnostics()
        .put("enabled", minimalPlayerEnabled())
        .put("bound", minimal.bridgeLive())
        .put("route",destination).put("presentation",playerPresentation)
        .put("pendingStageEntry",pendingStageEntry).put("stageVisible",stageVisible)
        .put("stageShown",minimal.state.value.controls.stageMotionDetour)
        .put("stageRequest",minimal.state.value.controls.stageMotionToken)
        .put("surfacePresentation",surfacePresentation)
        .put("webLayerType",web.layerType).put("webWidth",web.width).put("webHeight",web.height)

    /** 交还极简页：JS 侧还有必须由 WebView 画的面板（如队列）时调用，原生立刻停画。 */
    fun minimalRelease(session: String) {
        minimal.releaseSession(session)
    }
    fun setAppearance(mode:String,style:String){InterfaceAppearance.save(web.context,mode,style);appearanceMode=mode;appearanceStyle=InterfaceAppearance.style(web.context)}
    private val graphics=GraphicsProbe(web)
    private val webSamplingLayer=WebSamplingLayer(web)
    private var graphicsMarker:(()->Unit)?=null
    fun setGraphicsMarkerListener(listener:()->Unit){graphicsMarker=listener}
    fun graphicsSnapshot()=graphics.snapshot(destination,webOverlay)
    fun graphicsConfigure(mode:String)=graphics.configure(mode)
    private val surfaces = mutableStateMapOf<String, ChromeSurface>()
    // Only accepted packets change identity. A bridge detach, recovery hold or cached seed cannot clear/restore it.
    private var acceptedMiniKey by mutableStateOf("")
    // 冷启动缓存 seed 的存活依据：哪些 surface 已经收到过 enabled 包（见 ChromeBootSeed）。
    private val liveChrome = mutableStateMapOf<String, Boolean>()
    private val clocks = mutableStateMapOf<String, ChromeTimeline>()
    private val pages = mutableStateMapOf<String, NativePage>()
    private val pageNavigations=mutableMapOf<String,String>()
    // 设置页刷新是兜底，不应和入场转场叠在一起；新一代路由提交会作废旧回调。
    private var settingsRefreshGeneration=0
    var pageListener: NativePageActionListener? = null
    // 「支持与交流」sheets: opened from settings page actions (support:coffee / support:group).
    private var sleepMenuOpen by mutableStateOf(false)
    // UI visibility is independent of the service-owned cast session.
    private var tvCastPickerOpen by mutableStateOf(false)
    private fun openTvCastPicker() {
        if (tvCastPickerOpen || !active || webOverlay || stageExit.active ||
            panelHost.isPresent || !io.github.huleixin.tingyu.cast.TvCastController.isAvailable(web.context)) return
        tvCastPickerOpen = true
        if (!io.github.huleixin.tingyu.cast.TvCastController.state.value.resumeOnPhone) {
            io.github.huleixin.tingyu.cast.TvCastController.search(web.context.applicationContext)
        }
    }
    private fun closeTvCastPicker() {
        if (!tvCastPickerOpen) return
        tvCastPickerOpen = false
        // Dismiss cancels discovery/connection only. Active television playback keeps running.
        io.github.huleixin.tingyu.cast.TvCastController.dismiss()
    }
    private var minimalSleepAnchor = androidx.compose.ui.geometry.Rect.Zero
    private var sleepMenuAnchor by mutableStateOf<androidx.compose.ui.geometry.Rect?>(null)
    /** 舞台桥调用不沿用其他播放器的旧锚点，按当前窗口底部定位。 */
    fun openSleepTimer(): Boolean = openSleepTimer(null)
    private fun openSleepTimer(anchor: androidx.compose.ui.geometry.Rect?): Boolean {
        if (!active || !focused || webOverlay || stageExit.active || pendingStageEntry || host?.isAttachedToWindow != true) return false
        sleepMenuAnchor = anchor?.takeIf { it.width > 0f && it.height > 0f }
        sleepMenuOpen = true
        return true
    }
    private var nativeSettings by mutableStateOf<NativeSettingsDestination?>(null)
    private var nativeSettingsLayerHeld by mutableStateOf(false)
    // Direct native settings do not change the Web shell route. Keep the visual
    // origin until the outgoing settings layer is gone, not merely until Back.
    private var nativePlayerSettingsOrigin by mutableStateOf<NativePlayerSettingsOrigin?>(null)
    private var entitlementsParent: NativeSettingsDestination? = null
    private var entitlementsFromEffects = false
    private var rearQualityCompletion: ((Boolean) -> Unit)? = null
    private var rearQualityAcquiring = false

    fun offerRearQuality(target: String, complete: (Boolean) -> Unit): Boolean {
        if (target !in setOf("max", "eco") || !active || !focused ||
            host?.isAttachedToWindow != true || rearQualityCompletion != null) return false
        if (io.github.huleixin.tingyu.pro.ProAuthManager.rearQualityEntitled()) {
            complete(true)
        } else {
            rearQualityCompletion = complete
            rearQualityAcquiring = true
            entitlementsParent = nativeSettings
            showNativeSettings(NativeSettingsDestination("entitlements"))
        }
        return true
    }

    private fun finishRearQuality(granted: Boolean) {
        rearQualityAcquiring = false
        val complete = rearQualityCompletion
        rearQualityCompletion = null
        complete?.invoke(granted)
    }

    private fun rearQualityAcquired() {
        if (!rearQualityAcquiring || nativeSettings?.kind != "entitlements") return
        finishRearQuality(true)
        closeNativeSettings()
    }
    private var effectsOpenAiTuner by mutableStateOf(false)
    private val openRelatedEntitlements: (String?, String?) -> Unit = { resume, purchaseId ->
        openEntitlementsSettings(resume, purchaseId)
    }
    private var stageProParent: NativeSettingsDestination? = null
    private val openStageProFromSettings: (String) -> Unit = { _ -> openStageProSettings("front", "resources", "") }

    fun openStageProSettings(screen: String, section: String, style: String, baseParams: org.json.JSONObject? = null): Boolean {
        if (!active || !focused || host?.isAttachedToWindow != true || stageExit.active ||
            nativeSettings?.kind == "stagePro") return false
        if (nativeSettings?.kind == "entitlements" && entitlementsParent?.kind == "stagePro") {
            closeNativeSettings()
            return true
        }
        stageProParent = nativeSettings
        backwards = false
        showNativeSettings(NativeSettingsDestination("stagePro", org.json.JSONObject().put("screen", if (screen == "rear") "rear" else "front")
            .put("section", section).put("style", style).put("baseParams", baseParams).toString()))
        return true
    }

    private fun showNativeSettings(value:NativeSettingsDestination){
        nativeSettingsLayerHeld=true;nativeSettings=value
    }
    private fun closeNativeSettings(){
        if(nativeSettings==null)return
        if (nativeSettings?.kind == "entitlements") {
            if (rearQualityAcquiring) finishRearQuality(false)
            if (entitlementsParent?.kind == "stagePro") backwards = true
            nativeSettings = entitlementsParent
            entitlementsParent = null
            if (entitlementsFromEffects) {
                entitlementsFromEffects = false
                openNativeTools("effects")
            }
            return
        }
        if (nativeSettings?.kind == "stagePro") {
            backwards = true
            nativeSettings = stageProParent
            stageProParent = null
            return
        }
        nativeSettings=null
    }
    @JvmOverloads fun openEntitlementsSettings(resume: String? = null, purchaseId: String? = null): Boolean {
        if (!active || !focused || host?.isAttachedToWindow != true || stageExit.active ||
            nativeSettings?.kind == "entitlements") return false
        entitlementsParent = nativeSettings?.let { if (resume != null) it.copy(copyJson=resume) else it }
        if (entitlementsParent?.kind == "stagePro") backwards = false
        showNativeSettings(NativeSettingsDestination("entitlements", purchaseId))
        return true
    }
    private fun openEntitlementsFromEffects(returnToAi: Boolean) {
        if (!openEntitlementsSettings(purchaseId = if (returnToAi) "ai-5" else null)) return
        entitlementsFromEffects = true
        effectsOpenAiTuner = returnToAi
        closeNativeTools()
    }
    fun openLyricsSettings(mode:String):Boolean {
        if(!active||!focused||host?.isAttachedToWindow!=true||pendingStageEntry||stageExit.active)return false
        val metrics = web.resources.displayMetrics.density
        val padDual = PadWindow(web.width / metrics, web.height / metrics).settingsDualPane
        if (padDual && destination == "settings") {
            val normalizedMode = if (mode == "bluetooth") "bluetooth" else "desktop"
            splitLyricsMode = normalizedMode
            activeSettingsAction = if (normalizedMode == "bluetooth") "lyrics:bluetooth" else "lyrics:desktop"
            settingsPrefs.edit().putString("last_split_action", activeSettingsAction).apply()
            return true
        }
        showNativeSettings(NativeSettingsDestination(if(mode=="bluetooth")"bluetooth"else"desktop"))
        return true
    }
    fun openThirdPartyLicenses(): Boolean {
        if (!active || !focused || host?.isAttachedToWindow != true || stageExit.active) return false
        showNativeSettings(NativeSettingsDestination("licenses"))
        return true
    }
    fun openDiscoveryCovers(): Boolean {
        if (!active || !focused || host?.isAttachedToWindow != true || stageExit.active) return false
        showNativeSettings(NativeSettingsDestination("discoveryCovers"))
        return true
    }
    fun openUsbAudioSettings(): Boolean {
        if (!active || !focused || host?.isAttachedToWindow != true || stageExit.active) return false
        if (nativeSettings == null && nativePlayerSettingsOrigin == null) {
            val density = web.resources.displayMetrics.density
            nativePlayerSettingsOrigin = nativeUsbSettingsOrigin(
                route = destination, webOverlay = webOverlay, pendingPlayer = pendingStageEntry,
                dualPane = PadWindow(web.width / density, web.height / density).settingsDualPane,
                stageVisible = stageVisible, nativeMinimal = minimalPlayerEnabled() &&
                    playerPresentation == "minimal" && minimal.bound.value && !minimalCollapseCommitted,
            )
        }
        showNativeSettings(NativeSettingsDestination("usbAudio"))
        return true
    }
    private var supportCopyJson by mutableStateOf<String?>(null)
    /**
     * 二级操作面板（原生化专项·第 21 轮）：歌曲 ⋯ / 歌单 ⋯ / 音源选择 / 本地文件操作等
     * 统一由这里承载。React 只下发声明式模型，Compose 负责绘制与命中 —— 见 TyPanelHost.kt。
     */
    private val panelHost = TyPanelHost()
    /** 面板动作与关闭事件的回传通道（JS 侧监听 panelAction）。 */
    var panelListener: NativePanelActionListener? = null
        set(value) {
            field = value
            panelHost.onAction = value?.let { sink ->
                { id, session, key, action, text, v -> sink.onAction(id, session, key, action, text, v) }
            }
            panelHost.onDismiss = value?.let { sink ->
                { id, session, key -> sink.onAction(id, session, key, TyPanelEvent.DISMISS, "", 0.0) }
            }
        }
    private val cache=NativeShellCache(web.context)
    private val retained=NativePageRetention()
    private val routeMotion=NativeRouteMotion()
    private val startupNavigation=PendingStartupNavigation()
    private var startupSelected by mutableStateOf<Int?>(null)
    private var startupToast:android.widget.Toast?=null
    private var navigationActionSerial=0L
    fun primaryRequest() = navigationActionSerial
    private fun clearStartupNavigation(){startupNavigation.clear();startupSelected=null;startupToast?.cancel();startupToast=null}

    private val stageExit=NativeStageExit()
    private val minimalCoverStack = io.github.huleixin.tingyu.minimal.cover.CoverStackState()
    private val minimalCoverArtwork = io.github.huleixin.tingyu.minimal.cover.CoverStackArtwork(web.context)
    /** 原生队列抽屉的开合。它是**宿主**的状态：任何页面都能打开同一张表。 */
    private var queueOpen by mutableStateOf(false)
    /** 队列列表滚动状态：宿主持有，抽屉关开（去极简页再回来）不换实例、浏览位置不跳。 */
    private val queueListState = androidx.compose.foundation.lazy.LazyListState()
    /** JS 说抽屉关了（返回键、点击遮罩），宿主跟着收。 */
    fun closeNativeQueue(){queueOpen=false}
    fun openNativeQueue(){
        sleepMenuOpen=false
        queueOpen=true
        // 打开时立刻要一份新快照。走宿主级通道：从首页/歌单/舞台打开时极简页的桥帧
        // 可能早已过期，旧实现在这里同样发不出去，抽屉会拿到过期队列。
        queueCommands.requestQueue()
    }

    /**
     * 原生工具页（音质/效果器/歌词工具/洛雪音源）的开合。第 11 轮。
     * 与队列同模式：宿主级状态，任何页面都能打开同一张页；这些页**不走 WebView**，
     * 所以极简页不再因为打开它们而让位/回退 —— 打开前先把上一个工具页收起来。
     */
    private var toolsVisit by mutableLongStateOf(0L)
    private var toolsPage by mutableStateOf("")
    private var effectsOpenPromoModal by mutableStateOf(false)
    /** 工具页打开时的路由；路由变了就收（从歌曲工具进播放设置的场景）。 */
    private var toolsRoute by mutableStateOf("stage")
    /**
     * 极简页当前停留的 pager 页（0 封面 / 1 歌词）。挂在宿主而不是页面组合里：
     * 进设置时页面会离开组合，回来时 pager 用这个值重建 ——
     * 不再重置到封面，也不再丢失用户停留的位置。
     */
    private var minimalLastPage by mutableIntStateOf(0)
    /** 极简页**当前**停留页（0 封面 / 1 歌词）。与 minimalLastPage 分开：
     *  lastPage 只用于「进设置再回来」的恢复，currentPage 用于「歌词页常亮」这类即时状态。 */
    private var minimalCurrentPage by mutableIntStateOf(0)
    /** 新会话令牌：每次从浏览页进入播放器 +1。pager 状态按它重建 → 每次打开都从封面开始。 */
    private var minimalSessionToken by mutableIntStateOf(0)
    /** 「极简歌词页常亮」开关（JS 设置随 shell 包下发，默认关）。 */
    private var lyricsAutoRotate by mutableStateOf(true)
    private var minimalLyricsKeepOnEnabled by mutableStateOf(false)
    private val toolActions = io.github.huleixin.tingyu.minimal.BridgeToolActions(
        sender = { action, value ->
            listener.onAction("minimal", minimal.session(), action, value)
            true
        },
        textSender = { action, text ->
            val session = minimal.session()
            (nativeTextActionListener ?: { id, s, act, txt -> listener.onActionText(id, s, act, txt) })("minimal", session, action, text)
            true
        },
        // Tools have a module-level JS listener, independent of minimal-player frames.
        availability = { active },
    )
    private val textToolActions = io.github.huleixin.tingyu.minimal.BridgeToolActions(
        sender = { action, value ->
            listener.onAction("minimal", minimal.session(), action, value)
            true
        },
        textSender = { action, text ->
            val session = minimal.session()
            (nativeTextActionListener ?: { id, session, action, text -> listener.onActionText(id, session, action, text) })("minimal", session, action, text)
            true
        },
        availability = { active },
    )
    fun openNativeTools(page: String) {
        if (page == "lx") return
        sleepMenuOpen=false
        if (toolsPage == page) return
        // 一次只叠一个工具页；从音质进效果器/洛雪是替换，不是叠加。
        if (toolsPage.isEmpty()) toolsVisit++
        toolsPage = page
        toolsRoute = destination
        val index = when (page) { "quality" -> 1; "effects" -> 2; "lyrics" -> 3; "lx" -> 4; else -> 0 }
        if (index > 0) toolActions.send("toolsOpen", index.toDouble())
    }
    fun closeNativeTools() {
        if (toolsPage.isEmpty()) return
        toolsPage = ""
        effectsOpenPromoModal = false
        toolActions.send("toolsClose", 0.0)
    }
    fun collapseStage(reply:(Boolean)->Unit){
        sleepMenuOpen=false
        if(destination!="stage"||webOverlay){reply(true);return}
        val nativeMinimal=minimalPlayerEnabled()&&playerPresentation=="minimal"&&minimal.bridgeLive()&&!minimal.state.value.controls.detour
        stageExit.begin(playerSourcePage ?: retained.lastBrowsing(),nativeMinimal,reply)
    }
    private var playerCollapseSettled = false
    private var nativeStatusToast by mutableStateOf<NativeStatusToastState?>(null)
    private var statusToastSeq = 0L
    fun showStatusToast(type: String, text: String, persistent: Boolean,
                        favorite: Boolean, durationMs: Int, lyricTop: Float, lyricBottom: Float) {
        val trimmed = text.trim()
        if (trimmed.isEmpty()) {
            clearStatusToast()
            return
        }
        nativeStatusToast = NativeStatusToastState(type = type, text = trimmed, token = ++statusToastSeq, persistent = persistent,
            stageSession = if (destination == "stage" && stageVisible) surfaces["stage"]?.session else null,
            favorite = favorite, durationMs = durationMs, lyricTop = lyricTop, lyricBottom = lyricBottom)
    }
    fun clearStatusToast() {
        nativeStatusToast = null
    }
    private var presented by mutableStateOf<NativePage?>(null)
    private var pageTarget=""
    private var entryKey=""
    private var navigation=""
    private var backwards by mutableStateOf(false)
    private var reducedMotion by mutableStateOf(false)
    private var motionKey=""
    private var nativeTop by mutableFloatStateOf(-1f)
    private var nativeBottom by mutableFloatStateOf(-1f)
    // 真实键盘高度（dp），由 MainSystemBars 的 content inset 监听原样下发。
    // -1 = 该监听还没跑过，退回 Compose 自己的 ime inset 推算。
    private var nativeIme by mutableFloatStateOf(-1f)
    fun setImeInset(dp:Float){ nativeIme = dp.coerceAtLeast(0f) }
    private var imeAnimating by mutableStateOf(false)
    fun setImeAnimationRunning(running:Boolean){imeAnimating=running}
    private var imeShown by mutableStateOf(false)
    fun setImeVisible(visible:Boolean){imeShown=visible}
    /**
     * Only legacy WebView-only form routes resize android.R.id.content for the IME.
     * Compose pages and native overlays keep android.R.id.content full screen and receive
     * WindowInsets.ime directly at their leaf Modifier.imePadding(), avoiding per-frame
     * WebView relayout and root BoxWithConstraints recomposition.
     */
    fun usesParentImePadding():Boolean =
        (webOverlay || destination == "web") &&
        !panelHost.isPresent &&
        !sleepMenuOpen &&
        !queueOpen &&
        toolsPage.isEmpty() &&
        nativeSettings == null
    fun setSafeInsets(top:Float,bottom:Float){
        val nextTop=top.coerceAtLeast(0f);val nextBottom=bottom.coerceAtLeast(0f)
        // 首帧诊断：安全区是底栏纵向位置的唯一输入，任何一次迟到 / 抖动都要留痕。
        if(nextTop!=nativeTop||nextBottom!=nativeBottom)StartupTrace.detail("insets"){
            put("top",nextTop);put("bottom",nextBottom);put("previousBottom",nativeBottom)
        }
        nativeTop=nextTop;nativeBottom=nextBottom
    }
    private var pendingPath: List<String>? = null
    private var presentedPath by mutableStateOf(emptyList<String>())

    private fun recordMotion(key: String) {
        if (motionKey != key) {
            motionKey = key
            backwards = routeMotion.visit(key)
        }
        // Called only for an accepted packet or exact retained hit. A shell
        // waiting on a new model must not reclassify the outgoing pixels.
        presentedPath = when {
            !key.startsWith("settings:") -> emptyList()
            pendingPath != null -> pendingPath!!
            // Older bridges and local host tests only have the retained trail.
            else -> generateSequence(key) { routeMotion.previous(it) }
                .takeWhile { it.startsWith("settings:") }.toList().asReversed()
        }
    }
    private fun resolvePage(){
        if(destination in setOf("stage","web")){
            recordMotion(destination);presented=null;return
        }
        // A section prefix identifies a family, not a particular editor. Only exact
        // settings destinations may replay retained pixels before the new model commits.
        val lookup=entryKey.ifEmpty{pageTarget}
        val found=if(destination=="settings"&&(lookup.isEmpty()||lookup.endsWith(":")))null else retained.find(destination,selectedTab,lookup)
        if(found!=null){recordMotion(found.key);presented=found;return}
        // A cached adapter may still carry an earlier settings child or collection.
        // Only a packet from this navigation can fill a retained lookup miss.
        val live=pages[destination]
        if(live!=null&&nativePageReady(live)&&pageBelongsToRoute(
                live,destination,selectedTab,pageTarget,pageNavigations[destination].orEmpty(),navigation
            )){
            recordMotion(live.key);presented=live
        }
        // A first visit keeps its outgoing native composition until the incoming
        // model arrives; never replay a boot/index screen during ordinary navigation.
    }
    private var destination by mutableStateOf("home")
    private var performanceSurfaceId = "home"
    private var performanceRenderer = "compose-bridge"
    fun refreshPerformanceSurface() {
        if (!NavigationTiming.enabled()) return
        when {
            webOverlay -> NavigationTiming.surface(performanceSurfaceId, performanceRenderer)
            tvCastPickerOpen -> NavigationTiming.surface("tv-cast-picker", "compose")
            panelHost.panel != null -> NavigationTiming.surface("native-panel", "compose-bridge")
            toolsPage.isNotEmpty() -> NavigationTiming.surface("player-tools", "compose")
            queueOpen -> NavigationTiming.surface("player-queue", "compose")
            else -> NavigationTiming.surface(performanceSurfaceId, performanceRenderer)
        }
        // This is the route/model handoff. FrameMetrics independently records the
        // following completed window frame, which can still include exit animation.
        if (webOverlay || panelHost.panel != null || tvCastPickerOpen || toolsPage.isNotEmpty() || queueOpen ||
            destination == "stage" || destination == "web" ||
            presented?.let { pageNavigations[it.id] == navigation && it.id == destination } == true) {
            NavigationTiming.ready()
        }
    }
    private var settingsRootRequested by mutableStateOf(false)
    private val settingsPrefs by lazy { web.context.getSharedPreferences("tingyu_pad_settings", android.content.Context.MODE_PRIVATE) }
    private var retainedSettingsRoot by mutableStateOf<NativePage?>(null)
    private var activeSettingsAction by mutableStateOf("settings:accounts")
    private var pendingSplitSettingsAction by mutableStateOf<String?>(null)
    private var splitLyricsMode by mutableStateOf<String?>(null)
    private var lastSettingsDetailPage by mutableStateOf<NativePage?>(null)
    private var autoOpenedSettingsVisit by mutableStateOf(false)
    private fun inferredSettingsAction(key: String): String? = when {
        key == "settings:document:lyrics-stage" -> "catalog:open:lyrics-stage"
        key.startsWith("settings:document:accounts") -> "settings:accounts"
        key == "settings:document:discovery" -> "discovery:settings"
        key == "settings:document:search" -> "search:settings"
        key == "settings:document:localMusicScan" -> "settings:storage"
        key.startsWith("settings:rear:") || key.startsWith("settings:document:rear-") -> "rear:open"
        key.startsWith("settings:document:help:") -> "help"
        key.startsWith("settings:document:options:") -> {
            val section = key.removePrefix("settings:document:options:").substringBefore(':')
            section.takeIf { it.isNotBlank() }?.let { "settings:$it" }
        }
        else -> null
    }
    private var webOverlay by mutableStateOf(false)
    private var webSheetOverlay by mutableStateOf(false)
    private var selectedTab by mutableIntStateOf(0)
    private var lastPrimaryTab by mutableIntStateOf(0)
    private var collectionDetail by mutableStateOf(false)
    private var collectionOrigin by mutableStateOf("")
    private var playerSession by mutableStateOf("")
    private var browsingFooter by mutableStateOf(NativeFooterRoute())
    private var settingsFromStage by mutableStateOf(false)
    // One visit only. No bitmap, second renderer or copy of the browsing stack.
    // The two native player styles share a retained pager. Web lyrics have their own draw fence.
    private var minimalSettingsActive by mutableStateOf(false)
    private var stageSettingsActive by mutableStateOf(false)
    private var stageSettingsChrome by mutableStateOf<ChromeSurface?>(null)
    private fun finishStageSettings() {
        stageSettingsActive = false
        stageSettingsChrome = null
    }
    private val routeFence=NativeRouteFence()
    private var requestedShellTicket:NativeRouteTicket?=null
    private var completedShellTicket:NativeRouteTicket?=null
    // A pending Chromium visual-state request has its own exactly-once bridge reply.
    private var pendingVisualShell:Pair<NativeRouteTicket,((ShellCommitAck)->Unit)>?=null
    private var settingsHandoff by mutableStateOf<StageSettingsHandoff?>(null)
    private var settingsDrawHandoff by mutableStateOf<StageSettingsHandoff?>(null)
    private var handoffFooter by mutableStateOf<ChromeSurface?>(null)
    private var settingsHandoffFailed by mutableStateOf(false)
    private var playerPresentation by mutableStateOf("stage")
    private var stageDisplayActive by mutableStateOf(false)
    private var stageVisible by mutableStateOf(true)
    private var returningFromSettings by mutableStateOf(false)
    private var minimalResumePending by mutableStateOf(false)
    /** 离开播放页去集合页时"举着"播放页：原地保持不透明，等新页面盖上来再摘。见 MinimalPlayerExitPolicy。 */
    private var minimalCoverHold by mutableStateOf(false)
    private var activePlayerSession by mutableStateOf("")
    // One source snapshot belongs to the expanded-player visit, not to its temporary detail routes.
    private var playerSourcePage by mutableStateOf<NativePage?>(null)
    private var playerSourceFooter = NativeFooterRoute()
    private var playerDetailSession by mutableStateOf("")
    private var playerDetailEntering by mutableStateOf(false)
    private var minimalCollapseCommitted by mutableStateOf(false)
    private var pendingStageEntry by mutableStateOf(false)
    /** 入场诊断：最近一次首页包被拒的原因（正常会话应为空串）。 */
    var lastHomeReject by mutableStateOf("")
    private var stageEntryRequest=0L
    // Only the initiating mini session may unwind an entry before shell takeover.
    private class MiniEntry(val session:String, val trackKey:String, val reset:()->Unit)
    private var miniEntry:MiniEntry? = null
    fun miniEntryKey() = miniEntry?.trackKey
    fun cancelMiniEntry(session:String, request:Long) {
        val entry = miniEntry ?: return
        if (request != stageEntryRequest || session != entry.session || destination == "stage") return
        miniEntry = null
        pendingStageEntry = false
        directWave = null
        entry.reset()
    }
    private var stageSurfaceRequest=0L
    private val stageDrawFence=StageDrawFence(web)
    private var stageWarming by mutableStateOf(false)
    private var lastSurfacePresentationFlags = -1
    private var surfacePresentation=JSONObject()
    fun prepareStageSurface(request:Long, direct:Boolean, reply:(JSONObject)->Unit) {
        if (direct) {
            // Suspense can resolve before the visual shell commits. Latch this
            // request only; the attached route performs the actual draw fence.
            val wave = directWave?.takeIf { it.request == request && !it.cancelled && !stageExit.active }
            wave?.rendererCommitted = true
            reply(JSONObject().put("request", request).put("accepted", wave != null))
            return
        }
        val serial=++stageSurfaceRequest
        stageDrawFence.clear()
        stageWarming=false
        fun result(accepted:Boolean, reason:String) = JSONObject().put("accepted",accepted).put("request",request).put("reason",reason)
        if(request<=0||!active||destination!="stage"||webOverlay||!web.isAttachedToWindow||web.width<=0||web.height<=0) {
            io.github.huleixin.tingyu.diagnostics.DiagnosticLog.event("ui","warn","stage-native-rejected",JSONObject().put("request",request).put("reason","surface-not-attached"))
            reply(result(false,"surface-not-attached"));return
        }
        webSamplingLayer.update(true)
        android.util.Log.i("TingyuStageEntry","surface-request request=$request serial=$serial size=${web.width}x${web.height} layer=${web.layerType}")
        io.github.huleixin.tingyu.diagnostics.DiagnosticLog.event("ui","info","stage-native-preparing",JSONObject().put("request",request).put("width",web.width).put("height",web.height).put("layer",web.layerType))
        val size=web.width to web.height
        val track=minimal.state.value.playback.track.key
        val visit=activePlayerSession
        fun current()=serial==stageSurfaceRequest && active && destination=="stage" && !webOverlay &&
            web.isAttachedToWindow && visit==activePlayerSession && size.first==web.width && size.second==web.height &&
            track==minimal.state.value.playback.track.key
        stageWarming=true
        fun finish(draw:Boolean){
            val accepted=draw && current()
            if(serial==stageSurfaceRequest)stageWarming=false
            stageWave?.takeIf { accepted && it.request == request }?.let {
                it.drawnAt = (System.nanoTime() - it.start) / 1_000_000f
            }
            android.util.Log.i("TingyuStageEntry","surface-draw request=$request accepted=$accepted serial=$serial")
            if(NavigationTiming.enabled())NavigationTiming.detail("stage:surface-draw",result(accepted,"webview-draw"))
            reply(result(accepted,when{accepted->"webview-draw"; !current()->"superseded";else->"draw-timeout"}))
        }
        web.postVisualStateCallback(serial,object:WebView.VisualStateCallback(){
            override fun onComplete(requestId:Long) {
                if(!current()){finish(false);return}
                if(NavigationTiming.enabled())NavigationTiming.detail("stage:visual-state",result(true,"ready-to-draw"))
                stageDrawFence.afterDraw(::finish)
            }
        })
    }
    private var firstHomeFrame by mutableStateOf(true)
    /** 启动底色是否已经交还透明（首个页面包落地时置位）。 */
    private var bootTintSettled=false
    private var webStageBackground: Boolean? = null
    // Classic stage keeps its opaque backing. A stage sheet over the native minimal player
    // needs a transparent WebView behind the moving visual surface to reveal that underlay.
    private fun syncWebBackground() {
        val stage = (destination == "stage" || stageSettingsActive) && !(minimalPlayerEnabled() && playerPresentation == "minimal")
        if (webStageBackground == stage) return
        webStageBackground = stage
        web.setBackgroundColor(if (stage) android.graphics.Color.rgb(3,10,9) else android.graphics.Color.TRANSPARENT)
        web.invalidate()
    }
    fun bootstrap() { NativeArtworkCache.install(web.context);if(host==null)attach();syncWebBackground() }
    fun shell(value:JSONObject,complete:((ShellCommitAck)->Unit)?=null, ingressCurrent:()->Boolean={true}) {
        val next=value.optString("route","home")
        require(next in setOf("home","collection","search","settings","stage","web"))
        val primaryRequest = value.optLong("primaryRequest")
        if(!ingressCurrent() || !currentPrimaryRequest(primaryRequest, navigationActionSerial)){
            complete?.invoke(ShellCommitAck(false,true,"superseded"));return
        }
        val generation=value.optLong("generation");val revision=value.optLong("revision")
        val ticket=routeFence.request(generation,revision)
        if(ticket==null){complete?.invoke(ShellCommitAck(false,true,"superseded"));return}
        val current={routeFence.current(ticket)&&ingressCurrent()&&currentPrimaryRequest(primaryRequest,navigationActionSerial)}
        if(requestedShellTicket==ticket) {
            val committed=completedShellTicket==ticket
            complete?.invoke(ShellCommitAck(committed,false,if(committed)"duplicate-committed"else"duplicate-pending"))
            return
        }
        requestedShellTicket=ticket
        val finish:(ShellCommitAck)->Unit={ result ->
            val ack=if(result.committed&&!current())result.copy(committed=false,superseded=true,commitReason="superseded")else result
            if(ack.committed)completedShellTicket=ticket
            complete?.invoke(ack)
        }
        pendingVisualShell?.second?.invoke(ShellCommitAck(false,true,"superseded"))
        pendingVisualShell=null
        if (!value.optBoolean("stageDisplayActive")) {
            stageDisplayActive=false
            (web.context as? io.github.huleixin.tingyu.MainActivity)?.setLyricStageBarsVisible(false)
        }
        if(settingsHandoff?.updateWaitingRoute(value,finish,current)==true)return
        val awaitingDraw=settingsDrawHandoff
        if(awaitingDraw?.updateDrawRoute(value,finish,current)==true) {
            // The target document is already native; do not request another model or release
            // the old WebView backing. A fresh draw acknowledges this shell-only revision.
            awaitingDraw.applyHost { commitShell(value) }
            host?.invalidate()
            return
        }
        val awaitingSettingsDraw=settingsHandoff!=null||settingsDrawHandoff!=null
        settingsHandoff?.cancel()
        settingsDrawHandoff?.cancel()
        settingsHandoff=null
        settingsDrawHandoff=null
        miniEntry = null
        stageEntryRequest++
        settingsHandoffFailed=false
        if(needsStageSettingsHandoff(destination,stageVisible,next,awaitingSettingsDraw)) {
            val pending=StageSettingsHandoff(value,finish,current)
            settingsHandoff=pending
            if(handoffFooter==null)handoffFooter=surfaces["stage"]
            if (destination == "stage" && stageVisible &&
                !PadWindow(web.width / web.resources.displayMetrics.density, web.height / web.resources.displayMetrics.density).settingsDualPane) {
                stageSettingsChrome = handoffFooter ?: stageSettingsChrome
                stageSettingsActive = true
            }
            // Keep the real source visible until the exact destination document has drawn.
            pageListener?.onAction("settings","","","__refresh","stage-handoff",0.0)
            web.postDelayed({
                if(settingsHandoff===pending&&pending.isCurrent()) {
                    pending.applyHost {
                        androidx.compose.runtime.snapshots.Snapshot.withMutableSnapshot {
                            settingsHandoff=null;handoffFooter=null
                            settingsDrawHandoff=pending
                            commitShell(pending.shell);presented=null;settingsHandoffFailed=true
                        }
                    }
                }
            },1500)
            return
        }
        handoffFooter=null
        val nativeMinimalReady=minimalPlayerEnabled()&&value.optString("playerPresentation")=="minimal"&&minimal.bridgeLive()&&!minimal.state.value.controls.detour
        // Compose minimal owns opaque pixels immediately. Only the existing WebView visual-state
        // handoff holds its outgoing native page; no changes to motion duration or geometry.
        val minimalComposeEntry=minimalPlayerEnabled()&&value.optString("playerPresentation")=="minimal"
        if (stageSettingsActive && destination == "settings" && next == "stage" && shellStageVisible(value)) {
            // The JS player (never the editor) has committed its lazy scene. Leave
            // settings in front until this same WebView has actually drawn it.
            val pending = Pair(ticket, finish)
            pendingVisualShell = pending
            val visit = activePlayerSession
            val track = minimal.state.value.playback.track.key
            val w = web.width
            val h = web.height
            fun settle(drawn: Boolean) {
                if (pendingVisualShell !== pending) return
                pendingVisualShell = null
                val valid = current() && stageSettingsActive && destination == "settings" &&
                    visit == activePlayerSession && track == minimal.state.value.playback.track.key &&
                    w == web.width && h == web.height && web.isAttachedToWindow
                if (drawn && valid) finish(applyShell(value, "stage-return-drawn"))
                else finish(ShellCommitAck(false, !current(), "stage-return-unavailable"))
            }
            web.postVisualStateCallback(revision, object : WebView.VisualStateCallback() {
                override fun onComplete(requestId: Long) {
                    if (pendingVisualShell === pending) stageDrawFence.afterDraw(::settle)
                }
            })
            web.postDelayed({ settle(false) }, 4000) // failure only, never promotes a missing frame
            return
        }
        if(next=="stage"&&destination!="stage"&&!nativeMinimalReady&&!minimalComposeEntry) {
            pendingStageEntry=true
            val pending=Pair(ticket,finish)
            pendingVisualShell=pending
            // The JS DOM commit precedes this request. A scheduled visual callback is not a
            // committed route. Reply when that callback actually applies the latest shell.
            web.postVisualStateCallback(revision,object:WebView.VisualStateCallback(){
                override fun onComplete(requestId:Long) {
                    if(pendingVisualShell!==pending)return
                    pendingVisualShell=null
                    if(current()) {
                        try { finish(applyShell(value,"visual-state-commit")) }
                        catch (error:Exception) {
                            pendingStageEntry=false
                            android.util.Log.w("TingyuNavigation","Native stage visual-state commit failed",error)
                            finish(ShellCommitAck(false,false,"commit-failed"))
                        }
                    } else finish(ShellCommitAck(false,true,"superseded"))
                }
            })
        } else finish(applyShell(value,"host-applied"))
    }
    private fun applyShell(value:JSONObject,reason:String):ShellCommitAck {
        val trace=value.optBoolean("performanceTrace")
        val start=if(trace)System.nanoTime()else 0L
        commitShell(value)
        return ShellCommitAck(true,false,reason,if(trace)(System.nanoTime()-start).coerceAtLeast(0L)/1_000_000.0 else null)
    }
    private fun commitShell(value:JSONObject) {
        navigationTrace("route-native-commit")
        settingsRefreshGeneration++
        miniEntry = null
        pendingStageEntry=false;stageEntryRequest++
        val from=destination
        val next=value.optString("route","home")
        val nextPlayerSession=value.optString("playerSession")
        val playerSessionChanged=nextPlayerSession.isNotEmpty()&&nextPlayerSession!=activePlayerSession
        val detailVisit=next=="collection"&&value.optString("collectionOrigin")=="player"&&
            nextPlayerSession.isNotEmpty()&&nextPlayerSession==activePlayerSession
        val detailReturn=next=="stage"&&from=="collection"&&nextPlayerSession.isNotEmpty()&&nextPlayerSession==playerDetailSession
        if(next=="stage"&&playerSessionChanged){
            playerSourcePage=presented ?: retained.lastBrowsing()
            playerSourceFooter=browsingFooter
            playerDetailSession="";playerDetailEntering=false
        }
        if(detailVisit){
            playerDetailSession=nextPlayerSession
            if(from=="stage")playerDetailEntering=true
        } else if(next !in setOf("stage","settings")){
            playerDetailSession="";playerDetailEntering=false
            playerSourcePage=null
        }
        if (stageSettingsActive && (next !in setOf("settings","stage") || next == "stage" &&
            (playerSessionChanged || !shellStageVisible(value) || from == "stage" && settingsHandoff == null && !returningFromSettings))) {
            finishStageSettings()
        }
        if (from == "stage" && next == "settings") {
            minimalSettingsActive = !stageVisible && !stageSettingsActive && !minimalCollapseCommitted &&
                playerPresentation == "minimal" && minimalPlayerEnabled() && minimal.bound.value &&
                !PadWindow(web.width/web.resources.displayMetrics.density,web.height/web.resources.displayMetrics.density).settingsDualPane
        } else if (next != "settings" && (next != "stage" || playerSessionChanged || shellStageVisible(value))) {
            minimalSettingsActive = false
        }
        if(next!=from)settingsFromStage=from=="stage"&&next=="settings"
        browsingFooter=if(detailReturn)playerSourceFooter else browsingFooter.follow(next,value.optBoolean("collectionDetail"),value.optString("pageTarget"))
        if(next!=destination)minimalCollapseCommitted=stageExit.active&&stageExit.minimal&&stageExit.completed&&next!="stage"
        if(next!=destination){returningFromSettings=destination=="settings"&&next=="stage";minimalResumePending=returningFromSettings}
        if(next!="stage")stageExit.clear()
        else if(destination!="stage")stageExit.suppressReturnMotion=false
        require(next in setOf("home","collection","search","settings","stage","web"))
        val routeChanged=next!=destination||value.optString("pageTarget")!=pageTarget||value.optString("entryKey")!=entryKey||value.optInt("selectedTab").coerceIn(0,1)!=selectedTab
        val nextPresentation=if(value.optString("playerPresentation")=="minimal")"minimal"else"stage"
        if(nextPresentation!=playerPresentation)sleepMenuOpen=false
        if (next != "stage" || nextPresentation != "stage") directWave = null
        playerPresentation=nextPresentation
        stageVisible=shellStageVisible(value)
        stageDisplayActive=value.optBoolean("stageDisplayActive")
        // 从浏览页（home/collection/search/…）进入播放器 = 一次**新会话**：令牌 +1，
        // pager 状态随之重建，首次组合就落在封面页（需求二）。设置页返回与完整舞台往返
        // 不算新会话（前者 destination=="settings"，后者 from 已是 stage），页面状态保持。
        if(next=="stage"&&from!="stage"&&from!="settings"&&playerSessionChanged){
            minimalSessionToken++
            minimalLastPage=0;minimalCurrentPage=0
        } else if(next=="stage"&&from=="settings"&&value.has("minimalPage")){
            // 从设置返回：沿用 JS 记下的页，进出设置不重置。
            minimalLastPage=if(value.optString("minimalPage")=="lyrics")1 else 0
            minimalCurrentPage=minimalLastPage
        }
        if(nextPlayerSession.isNotEmpty())activePlayerSession=nextPlayerSession
        lyricsAutoRotate=value.optBoolean("lyricsAutoRotate",true)
        minimalLyricsKeepOnEnabled=value.optBoolean("minimalLyricsKeepOn")
        val nextSelectedTab=value.optInt("selectedTab").coerceIn(0,1)
        lastPrimaryTab=NativeFooterLayout.nextPrimaryTab(next,nextSelectedTab,lastPrimaryTab)
        destination=next;webOverlay=value.optBoolean("webOverlay");selectedTab=nextSelectedTab
        webSheetOverlay=webOverlay&&value.optBoolean("webSheetOverlay")
        settingsRootRequested=value.optBoolean("settingsRoot",false)
        StartupTrace.detail("route-commit"){
            put("from",from);put("to",next);put("overlay",webOverlay);put("tab",selectedTab)
            put("presentation",playerPresentation);put("pendingStageEntry",pendingStageEntry)
            put("stageVisible",stageVisible)
        }
        if(next=="stage"&&playerPresentation=="minimal"){
            val stagePhase=surfaces["stage"]?.playerTransition?:"idle"
            val shownKey=presented?.key?:"-"
            android.util.Log.i("TingyuEntry",
                "commit stage/minimal from=$from webOverlay=$webOverlay stagePhase=$stagePhase presentedKey=$shownKey")
        }
        // 去集合页时不要自己淡出/滑走：路由一离开 stage，WebView 那份极简页就可能又挂回来，
        // 播放页一透明就会把它透出来（3~4 层叠影的来源）。改为原地保持不透明，让页面压上来盖住。
        val holdMinimalForSettings = !minimalSettingsActive && !minimalCollapseCommitted && minimalPlayerEnabled() &&
            playerPresentation == "minimal" && !stageVisible && from == "stage" && next == "settings"
        if(MinimalPlayerExitPolicy.holdForCover(from,next,playerPresentation,minimalPlayerEnabled(),minimalCollapseCommitted) || holdMinimalForSettings){minimalCoverHold=true
            android.util.Log.i("TingyuNavigation","cover-hold on: $from → $next（播放页原地保持，等页面盖住）")}
        else if(next=="stage"||minimalCollapseCommitted){minimalCoverHold=false}
        // 工具页跟着打开它的路由走：路由一变（比如从歌曲工具进"播放设置"）就收起来，
        // 返回时再由用户重新打开 —— 工具页绝不叠在别的原生页上面。
        if(toolsPage.isNotEmpty()&&((next!="stage"&&toolsRoute=="stage")||webOverlay))closeNativeTools()
        if(queueOpen&&webOverlay)closeNativeQueue()
        if(toolsPage.isNotEmpty())toolsRoute=next
        // 二级面板跟着它所属的页面走：路由一变就收起。面板里的动作对象（歌曲、集合）
        // 属于上一页的上下文，继续挂着只会让用户点到一个已经失效的目标。
        if(routeChanged && panelHost.panel != null) panelHost.dismissFromHost()
        if(routeChanged || webOverlay) closeTvCastPicker()
        if(routeChanged){
            if(nativeSettings?.kind == "announcements") io.github.huleixin.tingyu.update.UpdateManager.getAnnouncementManager(web.context).closeCenter(false)
            nativeSettings=null;nativeSettingsLayerHeld=false
            nativePlayerSettingsOrigin=null
            stageProParent=null
        }
        syncWebBackground()
        pageTarget=value.optString("pageTarget");entryKey=value.optString("entryKey");reducedMotion=value.optBoolean("reducedMotion")
        navigation=value.optString("navigation")
        pendingPath = value.optJSONArray("settingsStack")?.let { array ->
            List(array.length()) { array.optString(it) }.takeIf { it.lastOrNull() == pageTarget }
        }
        collectionDetail=value.optBoolean("collectionDetail")
        collectionOrigin=value.optString("collectionOrigin")
        playerSession=value.optString("playerSession")
        if(next!="settings"){splitLyricsMode=null;lastSettingsDetailPage=null;autoOpenedSettingsVisit=false;pendingSplitSettingsAction=null;activeSettingsAction="settings:accounts"}
        if(routeChanged||webOverlay)sleepMenuOpen=false
        if(routeChanged||presented==null)resolvePage()
        value.optString("performanceId").takeIf { it.length in 1..72 && it.matches(Regex("[a-z0-9-]+")) }
            ?.let { performanceSurfaceId = it }
        performanceRenderer = when (val type = value.optString("performanceRenderer")) {
            "compose", "webview", "mixed" -> type
            else -> "compose-bridge"
        }
        refreshPerformanceSurface()
        NavigationTiming.shellCommitted(value)
        settingsTrace("route-commit","route" to destination,"navigation" to navigation,"key" to presented?.key,"session" to presented?.session)
        if(destination=="settings"&&presented?.let{pageNavigations[it.id]!=navigation||pages[it.id]?.session!=it.session}!=false) {
            val expectedNav = navigation
            val expectedSession = presented?.session ?: ""
            val expectedKey = presented?.key ?: ""
            val refreshGeneration = settingsRefreshGeneration
            web.postDelayed({
                if (active && destination == "settings" && navigation == expectedNav &&
                    refreshGeneration == settingsRefreshGeneration &&
                    pageNavigations["settings"] != expectedNav) {
                    pageListener?.onAction("settings", expectedSession, expectedKey, "__refresh", "route-commit", 0.0)
                }
            }, 600L)
        }
        if(next!="home")firstHomeFrame=false
    }
    private val frameOrder = ChromeFrameOrder()
    private var active by mutableStateOf(true)
    private var focused by mutableStateOf(true)
    fun windowFocusChanged(value:Boolean){focused=value;host?.invalidate()}
    private fun selectPrimary(nextIdx:Int) {
        navigationActionSerial++;clearStartupNavigation()
        destination=when(nextIdx){2->"search";3->"settings";else->"home"}
        if(destination!="settings"){splitLyricsMode=null;lastSettingsDetailPage=null;autoOpenedSettingsVisit=false;pendingSplitSettingsAction=null;activeSettingsAction="settings:accounts"}
        settingsRootRequested=destination=="settings"
        syncWebBackground()
        if(nextIdx in 0..1)selectedTab=nextIdx
        lastPrimaryTab=NativeFooterLayout.nextPrimaryTab(destination,selectedTab,lastPrimaryTab)
        pageTarget=if(destination=="settings")"settings:index"else"";entryKey=pageTarget
        browsingFooter=browsingFooter.follow(destination,false,pageTarget)
        resolvePage()
    }

    fun commitBrowsingBack():Boolean {
        if(!active || !focused || nativeSettingsLayerHeld || nativeSettings!=null || pendingStageEntry ||
            webOverlay || stageExit.active || sleepMenuOpen || tvCastPickerOpen || panelHost.panel?.enabled==true ||
            toolsPage.isNotEmpty() || queueOpen) return false
        val page=pages[destination]?.takeIf { it.enabled && pageNavigations[it.id]==navigation } ?: return false
        val shown=presented ?: return false
        if(!pageInteractionIsCurrent(page,shown)) return false
        when(phoneRouteBack(destination,selectedTab,page.key,page.leading,page.document?.flow?.modal!=null)) {
            PhoneRouteBack.LIBRARY_HOME -> {
                val nav=surfaces["nav"]?.takeIf { it.enabled && !it.disabled } ?: return false
                selectPrimary(0)
                listener.onAction("nav",nav.session,"navigate",0.0)
            }
            PhoneRouteBack.CLOSE_SEARCH,PhoneRouteBack.POP_COLLECTION -> {
                val target=pageListener ?: return false
                target.onAction(page.id,page.session,page.key,if(destination=="search")"close" else "back","",0.0)
            }
            PhoneRouteBack.DEFER -> return false
        }
        return true
    }

    fun requiresWebBack():Boolean=nativeSettingsLayerHeld||pendingStageEntry||destination!="home"||selectedTab!=0||webOverlay||stageExit.active
    private var host: ComposeView? = null
    private var parent: ViewGroup? = null
    private var params: ViewGroup.LayoutParams? = null
    private var index = 0
    private var updates = 0L
    private val savedPageKeys=LinkedHashSet<String>()
    fun status() = JSONObject().put("supported", Build.VERSION.SDK_INT >= 24).put("engine", "compose-backdrop-1.0.6")
        // 玻璃专项：把编辑期预设与实际生效参数一起报给 JS，真机上不必拆包就能核对装的是哪一组。
        .put("glass", ChromeGlassPresets.active().key)
        .put("glassParams", JSONObject()
            .put("blur", ChromeGlassPresets.active().blur.value.toDouble())
            .put("lensHeight", ChromeGlassPresets.active().lensHeight.value.toDouble())
            .put("lensAmount", ChromeGlassPresets.active().lensAmount.value.toDouble())
            .put("lightAlpha", ChromeGlassPresets.active().surface(true, ChromeGlassPresets.NavFill).alpha.toDouble())
            .put("darkAlpha", ChromeGlassPresets.active().surface(false, ChromeGlassPresets.NavFill).alpha.toDouble())
            .put("miniLightAlpha", ChromeGlassPresets.active().surface(true, ChromeGlassPresets.MiniFill).alpha.toDouble()))
        .put("mounted",host != null).put("active",active).put("surfaces",surfaces.values.count { it.enabled && active }).put("updates",updates).put("pages",Build.VERSION.SDK_INT >= 24)
        // 二级操作面板能力位（原生化专项·第 21 轮）：JS 只有拿到 true 才把 ⋯ 面板交给原生，
        // 否则继续用 WebView 的 .ml-sheet —— 旧包/回滚构建因此不会出现"点了没反应"。
        .put("panels", true)
        // 极简页的能力位：JS 侧只有拿到 true 才让出 WebView 极简页。回滚只需它变 false。
        .put("minimalPlayer", minimalPlayerEnabled()).put("minimal", minimalDiagnostics())
        // 首帧取证（进程启动后 3 秒内的路由 / 底栏 / 安全区 / 交接点）。诊断包直接读这一段。
        .put("startup", StartupTrace.snapshot())
    fun pageUpdate(value: PreparedNativePage, reply: (JSONObject) -> Unit) {
        val started=SystemClock.elapsedRealtime()
        check(Build.VERSION.SDK_INT >= 24)
        val next=value.page;val id="page:${next.id}"
        if(!frameOrder.accept(id,next.session,next.generation,next.revision)){
            reply(pageAcknowledgement(false,next.session,"frame-order"));return
        }
        if(next.enabled&&host==null)attach()
        val pending=settingsHandoff
        if(pending!=null&&pending.accepts(next,value.navigation)) {
            pending.applyHost {
                androidx.compose.runtime.snapshots.Snapshot.withMutableSnapshot {
                    retained.update(next);pages[next.id]=next;pageNavigations[next.id]=value.navigation
                    cache.commit(value.cache)
                    settingsHandoff=null;handoffFooter=null
                    settingsDrawHandoff=pending
                    commitShell(pending.shell);presented=next
                }
            }
            navigationTrace("page-native-commit:${next.id}")
            refreshPerformanceSurface()
            recordMotion(next.key)
            if(!bootTintSettled){bootTintSettled=true;BootSurfaceTint.settle(web.context as? android.app.Activity)}
            settingsTrace("stage-settings-handoff","key" to next.key,"navigation" to value.navigation)
            NavigationTiming.mark("page-ui-commit",(SystemClock.elapsedRealtime()-started).toDouble())
            // 原生页首次以不透明内容接管后，才让 JS 隐藏旧舞台。
            // 完成回执由目标 NativePageView 的 drawContent 发出，而非猜测下一帧已完成绘制。
            reply(pageAcknowledgement(true,next.session))
            return
        }
        // Do not poison retained geometry with an enabled packet from a route being
        // retired (e.g. the home DOM acquiring the stage's safe-area coordinates).
        val padLibrarySidecar=PadWindow(web.width/web.resources.displayMetrics.density,web.height/web.resources.displayMetrics.density).splitPlayer && destination=="collection" && selectedTab==1 && next.id=="home" && next.key.startsWith("library:") && next.enabled && value.navigation==navigation
        val prior=pages[next.id]
        if(prior!=null&&prior.session==next.session&&prior.generation==next.generation&&prior.revision==next.revision&&
            pageNavigations[next.id]==value.navigation&&(padLibrarySidecar||
            pageBelongsToRoute(prior,destination,selectedTab,pageTarget,value.navigation,navigation))) {
            reply(pageAcknowledgement(true,next.session,"duplicate-committed"));return
        }
        if(padLibrarySidecar){
            pages[next.id]=next;pageNavigations[next.id]=value.navigation
            reply(pageAcknowledgement(true,next.session));return
        }
        val ownsPresentation=retained.updateForRoute(next,destination,selectedTab,pageTarget,value.navigation,navigation)
        if(ownsPresentation){
            settingsHandoffFailed=false
            pages[next.id]=next;pageNavigations[next.id]=value.navigation
            navigationTrace("page-native-commit:${next.id}")
            recordMotion(next.key)
            presented=next
            refreshPerformanceSurface()
            StartupTrace.detail("page-commit"){
                put("id",next.id);put("key",next.key);put("session",next.session)
                put("rect",next.rect.toString());put("viewport",next.viewport)
                put("boot",bootTintSettled)
                // 区块级快照：哪一次提交里某个区块的条目数/文案变了，一眼可查 ——
                // 底部闪烁帧就是「歌单区块在一帧内从有卡片变成空态」才被找到的。
                val sections=org.json.JSONArray()
                next.sections.forEach{section->sections.put(org.json.JSONObject()
                    .put("id",section.id).put("layout",section.layout)
                    .put("items",section.items.size).put("textChars",section.text.length))}
                put("sections",sections)
            }
            // 启动底色（BootSurfaceTint）必须在「第一个页面包真正落地」时交还透明：
            // 页面已是不透明整屏渐变，此时撤色安全；按帧数撤会早于页面绘制，
            // 撤掉之后又是一块黑窗（录屏 68736/68737 的第二次复现）。
            if(!bootTintSettled){bootTintSettled=true;BootSurfaceTint.settle(web.context as? android.app.Activity)
                // 首帧诊断：启动窗口底色（LaunchSurface）→ 页面底色（第一张原生页）的交接点。
                StartupTrace.detail("window-tint-settled"){put("page",next.id);put("key",next.key)}
                android.util.Log.i("TingyuEntry","boot-tint-settled page=${next.id}")}
            // 入场错位排查埋点：首页几何包一旦带异常 viewport（与 WebView 实宽不符），
            // 原生页会按 web.width/viewport 整体放大 —— 录屏 68537 中 8% 放大副本的候补来源。
            if(next.id=="home"){
                val scale=if(next.viewport>0)web.width.toFloat()/next.viewport else 0f
                android.util.Log.i("TingyuEntry",
                    "home-packet key=${next.key} viewport=${next.viewport} rect=${next.rect} webW=${web.width} cssScale=$scale nav=${value.navigation}")
            }
        } else if(next.id=="home"){
            lastHomeReject=if(value.navigation!=navigation)"nav-mm(${value.navigation}≠$navigation)"else if(!next.enabled)"disabled"else "route-mm(dest=$destination)"
            android.util.Log.i("TingyuEntry","home-reject $lastHomeReject key=${next.key} vp=${next.viewport}")
        }
        if(ownsPresentation)cache.commit(value.cache)
        val reason=if(ownsPresentation)""else if(value.navigation!=navigation)"navigation-mismatch"else if(!next.enabled)"disabled-packet"else "route-target-mismatch"
        settingsTrace("page-update","route" to destination,"session" to next.session,"key" to next.key,"navigation" to value.navigation,"reason" to reason)
        NavigationTiming.mark("page-ui-commit",(SystemClock.elapsedRealtime()-started).toDouble())
        reply(pageAcknowledgement(ownsPresentation,next.session,reason))
    }
    fun pageRemove(id: String, session: String) {
        frameOrder.retire("page:$id",session)
        if(pages[id]?.session==session){pages.remove(id);pageNavigations.remove(id)}
    }
    /**
     * 二级面板包。与页面包同一套防乱序：session 换代 + revision 单调。
     * `enabled=false` 表示关闭；受理失败时回 accepted=false，JS 侧据此保留 DOM 版本
     * （绝不允许"原生没画、DOM 也撤了"的空窗）。
     */
    fun panelUpdate(value: PreparedTyPanel, reply: (JSONObject) -> Unit) {
        check(Build.VERSION.SDK_INT >= 24)
        val next = value.panel
        if (next.enabled && host == null) attach()
        val accepted = panelHost.update(next)
        if (accepted && next.enabled) {
            val contentView = host?.rootView?.findViewById<android.view.View>(android.R.id.content)
            if (contentView != null && contentView.paddingBottom != 0) {
                androidx.core.view.ViewCompat.requestApplyInsets(contentView)
            }
        }
        if (accepted && next.enabled && next.kind == "sheet") {
            // 二级面板与队列/工具页互斥：它们都在底部，叠在一起会抢同一块底部空间。
            if (queueOpen) { queueOpen = false; minimalCommands.closeQueue() }
            if (toolsPage.isNotEmpty()) closeNativeTools()
        }
        settingsTrace("panel-update", "panel" to next.id, "session" to next.session,
            "revision" to next.revision, "enabled" to next.enabled, "accepted" to accepted)
        reply(pageAcknowledgement(accepted,next.session))
    }
    fun panelRemove(id: String, session: String) { panelHost.remove(id, session) }
    fun update(value: PreparedChromeSurface, reply: (JSONObject) -> Unit) {
        check(Build.VERSION.SDK_INT >= 24)
        val next = value.surface
        if (!frameOrder.accept(next.id,next.session,next.generation,next.revision)) {
            reply(chromeAcknowledgement(false,next.session,false)); return
        }
        val prior=surfaces[next.id]
        if(prior!=null&&prior.session==next.session&&prior.generation==next.generation&&prior.revision==next.revision) {
            reply(chromeAcknowledgement(true,next.session,startupNavigation.selected!=null));return
        }
        if (next.enabled && host == null) attach()
        val hadLive = liveChrome[next.id] == true
        if (next.id == "mini") acceptedMiniKey = next.trackKey
        if (next.id == "mini" && (next.enabled || next.trackKey.isBlank())) miniEntry?.let {
            if (next.disabled || it.session != next.session || it.trackKey != next.trackKey) cancelMiniEntry(it.session,stageEntryRequest)
        }
        surfaces[next.id] = next
        if (next.enabled) liveChrome[next.id] = true
        StartupTrace.detail("chrome-packet"){
            put("id",next.id);put("session",next.session);put("enabled",next.enabled)
            put("top",next.rect.top);put("height",next.rect.height);put("alpha",next.rect.alpha)
            // 这一包把缓存 seed 顶掉的时刻就是底栏交接点（此后 live 接管，seed 不再出现）。
            put("retiresSeed",next.enabled&&!hadLive)
        }
        clocks[next.id] = ChromeTimeline(next.position,next.duration,next.playing,SystemClock.elapsedRealtime())
        updates++
        cache.commit(value.cache)
        reply(chromeAcknowledgement(true,next.session,startupNavigation.selected!=null))
        if(next.enabled&&next.id=="nav"&&!next.disabled){
            NavigationTiming.mark("nav-live-surface-accepted")
            val pending=startupNavigation.take()
            if(pending!=null){val serial=navigationActionSerial
                web.post{
                    if(serial==navigationActionSerial&&active&&surfaces["nav"]?.session==next.session&&surfaces["nav"]?.enabled==true){
                        NavigationTiming.mark("startup-navigation-replayed")
                        listener.onAction("nav",next.session,"navigate",pending.toDouble())
                    }
                    clearStartupNavigation()
                }
            }
        }
    }
    fun clock(value: JSONObject) {
        val current = surfaces[value.optString("id")] ?: return
        if (current.session != value.optString("session") || current.trackKey != value.optString("trackKey")) return
        val position = value.optDouble("position",0.0)
        if (position.isFinite()) clocks[current.id] = ChromeTimeline(position.coerceAtLeast(0.0), current.duration,current.playing,SystemClock.elapsedRealtime())
    }
    /** 底栏延迟摘除的代际令牌：新一次 remove/挂起都会作废尚未执行的延迟任务。 */
    private val chromeRemovalSerial = mutableMapOf<String, Long>()
    fun remove(id: String, session: String) {
        frameOrder.retire(id,session)
        if (surfaces[id]?.session == session) {
            // 第 17 轮（入场错位修复）：极简入场是「底栏原地不动、极简页作为唯一前景层
            // 从底部上滑盖住首页」。但 JS 侧 nav/mini 的 active=view==='home' 在路由切换
            // 的同一帧就失效，cleanup 会立刻 chromeNative.remove —— 录屏 68537 的
            // 0.53~0.70s 里，底栏和迷你条在被盖住前 200~300ms 就消失了。真正的摘除
            // 推迟到入场窗口之后：极简页不透明，盖住后底栏走不走都看不见；若期间
            // 路由又回到 home，JS 重挂载会用新会话 update 覆盖同一 id，这次延迟任务
            // 因会话不匹配自动失效，不会闪掉底栏。
            val entryPending = (id == "nav" || id == "mini") && !webOverlay &&
                (pendingStageEntry || destination == "stage" || stageExit.active)
            StartupTrace.detail("chrome-remove"){put("id",id);put("session",session);put("delayed",entryPending);put("route",destination)}
            if (entryPending) {
                val token = (chromeRemovalSerial[id] ?: 0L) + 1L
                chromeRemovalSerial[id] = token
                web.postDelayed({
                    if (token == chromeRemovalSerial[id] && !pendingStageEntry && destination != "stage" && !stageExit.active && surfaces[id]?.session == session) {
                        surfaces.remove(id); clocks.remove(id)
                    }
                }, CHROME_ENTRY_GRACE_MS)
            } else { surfaces.remove(id); clocks.remove(id) }
        }
    }
    fun suspend() {
        directWave = null
        stageWave?.let { cancelWave(it) }
        (web.context as? io.github.huleixin.tingyu.MainActivity)?.setLyricStageBarsVisible(false)
        navigationActionSerial++
        chromeRemovalSerial.clear()
        clearStartupNavigation()
        active = false
        sleepMenuOpen = false
        stageExit.clear()
        io.github.huleixin.tingyu.NativeKeepScreenOn.setLyrics(false)
    }
    // 回到前台重读一次权威：后台期间到达的歌词、以及引擎在后台走掉的位置都必须立刻反映出来。
    // 诊断（启动专项）：updates/pages 计数能区分暖恢复（计数累积）与 Activity 重建/进程重建
    // （host 重建后归零，updates 从小数字重新爬升）；配合 CrashDiagnostics 的 renderer-gone
    // 面包屑，可以在一次 logcat 里直接判断录屏里黑屏/空态属于哪种启动路径。
    fun resume() {
        active = true; minimal.refreshNow()
        android.util.Log.i("TingyuEntry",
            "activity-resume host=${host != null} pages=${pages.size} surfaces=${surfaces.size} updates=$updates")
    }
    private fun attach() {
        val original = web.parent as? ViewGroup ?: error("WebView has no parent")
        parent = original; params = web.layoutParams; index = original.indexOfChild(web)
        original.removeView(web)
        val compose = ComposeView(web.context)
        compose.setViewCompositionStrategy(ViewCompositionStrategy.DisposeOnViewTreeLifecycleDestroyed)
        original.addView(compose,index,params)
        host = compose
        if(graphics.enabled)graphics.compositions++
        // 启动诊断（录屏 68723）：host 重建 = Activity 重建/进程重建；配合 onResume 的
        // activity-resume 计数，一次 logcat 即可区分冷启动、暖恢复与 recreate。
        android.util.Log.i("TingyuEntry","host-attach cold-start pages=${pages.size} surfaces=${surfaces.size}")
        StartupTrace.detail("host-attach"){put("pages",pages.size);put("surfaces",surfaces.size);put("webWidth",web.width);put("webHeight",web.height)}
        compose.setContent {
            // Third-round overscroll: Miuix spring-backed OverscrollEffect replaces the
            // platform stretch for Compose scroll containers (Apache-2.0 port, see
            // TingYuOverscroll.kt). WebView content is outside Compose and stays untouched.
            androidx.compose.runtime.CompositionLocalProvider(
                androidx.compose.foundation.LocalOverscrollFactory provides TingYuOverscrollFactory,
            ) { Scene() }
        }
    }
    @Composable private fun Scene() {
        val castState by io.github.huleixin.tingyu.cast.TvCastController.state.collectAsState()
        // An unexpected receiver loss must expose the explicit phone-resume choice.
        LaunchedEffect(castState.resumeOnPhone, active) {
            if (active && castState.resumeOnPhone) tvCastPickerOpen = true
        }
        if (NavigationTiming.enabled()) {
            LaunchedEffect(panelHost.panel?.enabled, toolsPage, queueOpen, tvCastPickerOpen) { refreshPerformanceSurface() }
        }
        val playerStyle by playerStyles.style.collectAsState()
        LaunchedEffect(playerStyle) { playerStyleListener?.invoke(playerStyle.id) }
        // 原生首帧时间（录屏 68723 要求记录）：窗口背景从这一帧起被页面取代。
        LaunchedEffect(Unit){withFrameNanos{NavigationTiming.mark("first-native-frame");android.util.Log.i("TingyuEntry","first-native-frame pages=${pages.size} surfaces=${surfaces.size}")
            StartupTrace.detail("first-native-frame"){put("pages",pages.size);put("surfaces",surfaces.size);put("presented",presented?.key)} }}
        val configuration=androidx.compose.ui.platform.LocalConfiguration.current
        val sceneDensity=LocalDensity.current
        val interfaceLight=InterfaceAppearance.resolve(appearanceMode,(configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK)==android.content.res.Configuration.UI_MODE_NIGHT_NO)
        val motionReduced=reducedMotion||!active
        val palette=rememberLiquidPalette(interfaceLight,appearanceStyle,motionReduced,customTheme.takeIf { appearanceStyle == "custom" })
        val coverSelection=remember{CoverSelection()}
        val motionOrigin=remember{MotionOrigin()}
        val playerArtwork = remember(configuration.screenWidthDp, configuration.screenHeightDp) { PlayerArtworkAnchor() }
        val miniCoverBoundsState = remember(configuration.screenWidthDp, configuration.screenHeightDp) { mutableStateOf<androidx.compose.ui.geometry.Rect?>(null) }
        var miniCoverBounds by miniCoverBoundsState
        val lastMiniPanelBoundsState = remember(configuration.screenWidthDp, configuration.screenHeightDp) {
            mutableStateOf<androidx.compose.ui.geometry.Rect?>(null)
        }
        var lastMiniPanelBounds by lastMiniPanelBoundsState
        val playerPanelOriginState = remember(configuration.screenWidthDp, configuration.screenHeightDp) { mutableStateOf<androidx.compose.ui.geometry.Rect?>(null) }
        var playerPanelOrigin by playerPanelOriginState
        val playerOriginState = remember(configuration.screenWidthDp, configuration.screenHeightDp) { mutableStateOf<androidx.compose.ui.geometry.Rect?>(null) }
        var playerOrigin by playerOriginState
        val guiyuStageAnchorState = remember(configuration.screenWidthDp, configuration.screenHeightDp) {
            mutableStateOf<Float?>(null)
        }
        var guiyuStageAnchor by guiyuStageAnchorState
        val playerDetailVisit = playerDetailSession.isNotEmpty() && playerDetailSession==playerSession &&
            (destination=="stage" || destination=="collection" && collectionOrigin=="player")
        LaunchedEffect(destination, pendingStageEntry, stageExit.active, playerDetailVisit, minimalSettingsActive) {
            if(destination!="stage"&&!pendingStageEntry&&!stageExit.active&&!playerDetailVisit&&!minimalSettingsActive) {
                playerOrigin=null
                playerPanelOrigin=null
                guiyuStageAnchor=null
            }
        }
        LaunchedEffect(destination, returningFromSettings, minimalSettingsActive) {
            if(destination=="stage"&&returningFromSettings&&!minimalSettingsActive) {
                delay(TingYuMotion.MiuixNavProgrammaticMs.toLong())
                returningFromSettings=false
            }
        }

        val activity=web.context as? android.app.Activity
        val sleepUi=rememberMiniSleepUi(active&&focused)
        val backdrop = rememberLayerBackdrop()
        val stageBackdropPalette = resolveStagePlayerPalette(surfaces["stage"]?.takeIf { it.enabled } ?: stageSettingsChrome)
        val stageLayer = rememberLayerBackdrop()
        val atmosphere = com.kyant.backdrop.backdrops.rememberCanvasBackdrop {
            drawStageAtmosphereBackdrop(stageBackdropPalette)
        }
        val immersiveStyle = playerStyle == PlayerStyle.IMMERSIVE
        val playerPanelScope = rememberCoroutineScope()
        val playerPanel = remember { io.github.huleixin.tingyu.minimal.PlayerPanelState(playerPanelScope) }
        SideEffect { playerPanel.useClassicMotion(!immersiveStyle) }
        // A mini click prepares the morph before JS commits the new session. Resetting
        // on that session token discards the prepared frame and skips the entire entry.
        LaunchedEffect(destination, pendingStageEntry, stageExit.active, playerDetailVisit, settingsFromStage) {
            playerPanel.syncRoute(
                inPlayer = destination == "stage" || stageExit.active,
                pendingEntry = pendingStageEntry,
                retainedVisit = playerDetailVisit || destination == "settings" && settingsFromStage,
            )
            if (!playerPanel.initialized) playerCollapseSettled = false
        }
        // Only the WebView lyric stage uses the route-exit clock.
        val exitProgress = rememberStageExitProgress(stageExit, motionReduced, playerPanelOrigin != null, immersiveStyle)
        // 极简页归 Compose 所有时，WebView 那条 stage 控制条必须退场：两个传输并排出现
        // 就是两套「播放/暂停」在同一个屏幕上，和 1.3.119 里「极简页 vs 舞台」的规则一致。
        // 条件里的 bound 是握手：只有 JS 正在推帧（也就意味着它已经把 WebView 极简页让出来）
        // 才由原生画。桥不在时这里什么都不画，屏幕上是原来的 WebView 极简页 —— 不会两个都在。
        // 只订阅这条低频流，整个场景不跟着每秒的状态帧重建。
        val minimalBound by minimal.bound.collectAsState()
        val minimalArtwork by minimal.artwork.collectAsState()
        SideEffect { minimalCoverArtwork.seed(minimalArtwork.songKey, minimalArtwork.bitmap) }
        val hostPresentations = remember(minimal) { minimal.state.hostPresentations() }
        val playerHost by hostPresentations.collectAsState(initial = minimal.state.value.hostPresentation())
        val queueState by minimal.queue.collectAsState()
        // 顺访期间保留原生 pager，但让 WebView 舞台及其底栏占上层；返回过渡结束才交还触摸。
        // 不含退场判定的那一份：退场那 280ms 里 destination 仍是 stage、presentation 仍是 minimal，
        // 差别只在 stageExit.active。播放页必须靠这一份继续留在组合里 —— 见 playerShown。
        val nativeDetour = minimalPlayerEnabled() && minimalBound && !webOverlay && destination=="stage" && playerPresentation=="minimal"
        val wave = stageWave
        val promoting = wave == null || (wave.promote && !wave.cancelled && playerHost.stageMotionToken == wave.request)
        val showStage = playerHost.stageMotionDetour && promoting
        val detourProgress = rememberPlayerDetourProgress(nativeDetour,showStage,motionReduced,playerHost.stageMotionToken,
            waveEntry = wave != null,
            canReturn=active && focused && !queueOpen && toolsPage.isEmpty() && !sleepMenuOpen &&
                panelHost.panel?.enabled!=true && !stageExit.active && web.height>=web.width,
            onReturn={ visit ->
                val session=minimal.session()
                if(session.isNotEmpty())listener.onAction("minimal",session,"returnFromStage",visit.toDouble())
            }) { stageShown, token ->
            val session=minimal.session()
            if(session.isNotEmpty())listener.onAction("minimal",session,"stageMotionFinished",token.toDouble()*2.0+(if(stageShown)1.0 else 0.0))
        }
        val detourAbove by remember(nativeDetour,detourProgress) { derivedStateOf { nativeDetour && detourProgress.value > .0001f } }
        val stageAboveMinimal=showStage||detourAbove
        val playerReady=playerPresentation!="minimal"||!minimalPlayerEnabled()||minimalBound
        val minimalBase = minimalPlayerEnabled() && destination=="stage" && playerPresentation=="minimal" && !webOverlay && minimalBound
        val playerEntry = rememberLiquidPlayerProgress(destination=="stage" || pendingStageEntry && directWave != null,
            returningFromSettings || minimalResumePending, motionReduced, stageExit.active, playerReady, playerPanelOrigin != null, immersiveStyle)
        val nativeEntry = remember { mutableStateOf(1f) }
        val nativePanelOrigin = playerPanelOrigin ?: lastMiniPanelBounds
        val nativeCoverOrigin = playerOrigin ?: miniCoverBounds
        val islandHandoff = configuration.screenWidthDp < 840 && dockStyle != ChromeDockStyle.GUIYU &&
            nativePanelOrigin != null && nativeCoverOrigin != null
        val immersiveMorph = remember(nativePanelOrigin, nativeCoverOrigin, nativeEntry, exitProgress, motionReduced, islandHandoff) {
            io.github.huleixin.tingyu.minimal.immersive.ImmersivePlayerMotion(
                nativePanelOrigin, nativeCoverOrigin, nativeEntry, stageExit, exitProgress, motionReduced, playerPanel, islandHandoff)
        }
        val fallbackPanel = androidx.compose.ui.geometry.Rect(
            0f, configuration.screenHeightDp * .9f * sceneDensity.density,
            configuration.screenWidthDp * sceneDensity.density, configuration.screenHeightDp * sceneDensity.density)
        val minimalMorph = remember(nativePanelOrigin, nativeCoverOrigin, fallbackPanel, nativeEntry, exitProgress, motionReduced, immersiveStyle, islandHandoff) {
            if (immersiveStyle) null else MinimalPlayerMorph(nativePanelOrigin ?: fallbackPanel,
                nativeCoverOrigin ?: androidx.compose.ui.geometry.Rect.Zero, nativeEntry, stageExit, exitProgress, motionReduced, playerPanel, islandHandoff)
        }
        val webMorph = remember(playerPanelOrigin, playerOrigin, playerEntry, exitProgress, motionReduced, immersiveStyle) {
            if (immersiveStyle) null else MinimalPlayerMorph(playerPanelOrigin ?: fallbackPanel,
                playerOrigin ?: fallbackPanel, playerEntry, stageExit, exitProgress, motionReduced)
        }
        val playerReveal = remember(playerEntry, exitProgress, minimalBase) { derivedStateOf {
            if (minimalBase || minimalSettingsActive) playerPanel.progress
            else playerEntry.value * (if (stageExit.active) 1f - exitProgress.value else 1f)
        } }
        val playerEntering by remember(playerReveal) { derivedStateOf {
            destination == "stage" && playerReveal.value < 1f && !stageExit.active
        } }
        LaunchedEffect(minimalBase, playerPanel.awaitingEntry, motionReduced) {
            if (minimalBase && playerPanel.awaitingEntry && !stageExit.active) {
                // Let the real artwork and panel lay out before either advances.
                withFrameNanos { }
                if (playerPanel.awaitingEntry && !stageExit.active) playerPanel.open(motionReduced)
            }
        }
        LaunchedEffect(stageExit.active, motionReduced) {
            if (stageExit.active && stageExit.minimal && !stageExit.completed) {
                if (playerCollapseSettled) stageExit.finish()
                else playerPanel.close(motionReduced)
            }
        }
        LaunchedEffect(playerPanel.collapsePending, destination, playerReady, stageExit.active) {
            if (playerPanel.collapsePending && destination == "stage" && playerReady) {
                playerPanel.consumeCollapse()
                playerCollapseSettled = true
                if (stageExit.active && stageExit.minimal) stageExit.finish()
                else minimalCommands.collapse()
            }
        }
        val minimalOwns = minimalBase && !stageAboveMinimal && !stageExit.active
        // 极简歌词页常亮（需求一）：只有「真正显示 Compose 极简歌词页」时才申请。
        // 播放/暂停无关（页在就算）；切换封面页、退出播放器、顺访完整舞台、应用退后台
        // （active=false）都会让这个表达式变 false → 立即释放，交还系统自动息屏规则。
        // 与全局「屏幕常亮」不冲突：两个来源都交给 NativeKeepScreenOn 统一裁决（or 关系）。
        val classicLandscape = !immersiveStyle && configuration.screenWidthDp > configuration.screenHeightDp
        val playerBarsLight = if (stageVisible && stageDisplayActive && !minimalOwns)
            resolveStagePlayerPalette(surfaces["stage"], StageRegion.Header).light
            else if (minimalOwns && classicLandscape) playerHost.light ?: interfaceLight
            else surfaces["stage"]?.light ?: false
        DisposableEffect(interfaceLight, destination, playerBarsLight) {
            activity?.let { InterfaceAppearance.route(it, destination == "stage", playerBarsLight) }
            onDispose {}
        }
        val lyricsKeepOn = minimalLyricsKeepOnEnabled && minimalOwns && (minimalCurrentPage == 1 || classicLandscape) &&
            active && focused && !webOverlay && !stageExit.active && nativeSettings==null
        // Observe panel state during composition. Reads made only inside SideEffect do not
        // invalidate this scope when a sheet opens/closes in its own recomposition scope.
        // System-bar focus changes must not wake controls; actual panels and lifecycle do.
        val controlsBlocked = panelHost.isPresent || sleepMenuOpen || tvCastPickerOpen || queueOpen || toolsPage.isNotEmpty() || nativeSettings!=null || webOverlay || !active
        SideEffect {
            if(controlsBlocked!=stageControlBlocked) { stageControlBlocked=controlsBlocked; stageControlBlockListener?.invoke(stageControlBlockSnapshot()) }
            val hostActivity = web.context as? android.app.Activity
            if (hostActivity != null) io.github.huleixin.tingyu.NativeKeepScreenOn.attach(hostActivity)
            io.github.huleixin.tingyu.NativeKeepScreenOn.setLyrics(lyricsKeepOn)
            val playerVisible = destination == "stage" && active
            val stageOnScreen = playerVisible && stageVisible
            val stageBarsVisible = stageDisplayActive && stageOnScreen && focused &&
                !webOverlay && !stageExit.active && nativeSettings == null &&
            !panelHost.isPresent && !sleepMenuOpen && !tvCastPickerOpen && !queueOpen
            (hostActivity as? io.github.huleixin.tingyu.MainActivity)?.let { activity ->
                activity.setLyricStageBarsVisible(stageBarsVisible)
                // Insets, dialogs and cover/lyrics/queue page changes do not end the player session.
                activity.setPlayerOrientationSurface(stageOnScreen, playerVisible && lyricsAutoRotate)
            }
        }
        val nativeMinimalCollapse=stageExit.active&&stageExit.minimal
        val page = presented ?: if (stageExit.active) stageExit.returning else null
        val browsingUnderlay = remember { arrayOfNulls<NativePage>(1) }
        val stageRoute = destination == "stage" || pendingStageEntry
        if (!stageRoute) presented?.let {
            if (it.id == "home" || it.id == "collection" || it.id == "search") browsingUnderlay[0] = it
        }
        // The same route instance, model and bottom inset stay under the player through its visit.
        val underlayPage = if (stageRoute) playerSourcePage ?: browsingUnderlay[0] ?: page else page
        val browsingRoute = browsingFooter.route
        val footerDetail = if(destination=="stage"||pendingStageEntry)browsingFooter.detail else collectionDetail
        val startupWarmupDoneState = remember { mutableStateOf(!brandLaunch.active) }
        var startupWarmupDone by startupWarmupDoneState
        // 第 16 轮：Compose 将接管极简页（能力开关在、路由到 stage、presentation=minimal、无顺访/弹层）。
        // 这是入口动画唯一的拥有者判定：
        //   · WebView 不再升层也不再整屏上滑 —— 它这时是首页底下的备用层，动它是纯浪费，
        //     升到首页上面还会露出一帧无底栏的 WebView 首页副本（图层错位的来源）；
        //   · 底栏（迷你条+导航）在进场期间保持可见 —— 反正马上会被不透明的极简页盖住，
        //     提前抽掉它们就是真机上看到的「首页跳位」。
        val composeOwnsMinimalEntry = minimalPlayerEnabled() && destination=="stage" &&
            playerPresentation=="minimal" && !stageAboveMinimal && !webOverlay
        val brandAlpha = brandLaunchAlpha(brandLaunch, (page != null || minimalOwns) && startupWarmupDone,
            reducedMotion || brandLaunch.reduced, web,
            webContentReady = webOverlay || destination=="web" || destination=="stage"&&!composeOwnsMinimalEntry)
        val announcementMgr = remember(web.context) { io.github.huleixin.tingyu.update.UpdateManager.getAnnouncementManager(web.context) }
        val announcementVisibility = remember(announcementMgr) {
            announcementMgr.state.map { it.centerVisible }.distinctUntilChanged()
        }
        val announcementCenterVisible by announcementVisibility.collectAsState(initial = announcementMgr.state.value.centerVisible)
        LaunchedEffect(announcementCenterVisible) {
            if (announcementCenterVisible) showNativeSettings(NativeSettingsDestination("announcements"))
            else if (nativeSettings?.kind == "announcements") closeNativeSettings()
        }
        val onAnnouncementRoute: (String) -> Unit = { route ->
            when (route) {
                "support_coffee", "support_group" -> {
                    val copy = pages["settings"]?.sections?.firstOrNull { it.id == "support" }?.text ?: supportCopyJson
                    showNativeSettings(NativeSettingsDestination(route.removePrefix("support_"), copy))
                }
                "update_check" -> io.github.huleixin.tingyu.update.UpdateManager.getInstance(web.context).checkNowManual()
                "announcement_center" -> announcementMgr.openCenter()
                "effects" -> {
                    announcementMgr.closeCenter()
                    effectsOpenPromoModal = false
                    openNativeTools("effects")
                }
                "effects_promo" -> {
                    announcementMgr.closeCenter()
                    effectsOpenPromoModal = true
                    openNativeTools("effects")
                    toolActions.send("effectsPromoRefresh", 0.0)
                }
            }
        }
        // A first visit can still be drawing the outgoing tab while the model is in flight.
        // Keep its footer until the new page starts the shared tab transition.
        val pendingSettingsTab = if (!stageRoute && !webOverlay && nativeSettings == null)
            NativeFooterLayout.pendingSettingsTab(presented?.key, destination, pageTarget == "settings:index") else null
        val footerDestination = when (pendingSettingsTab) {
            0, 1 -> "home"
            2 -> "search"
            3 -> "settings"
            else -> destination
        }
        val settingsRoot = nativeSettings==null && footerDestination=="settings" && page?.key=="settings:index"
        // pendingStageEntry 不再抽走底栏：极简入场时它们会被页面自然覆盖；
        // 经典 WebView 舞台入场仍在 commit 时按路由规则收起。
        val visitChrome = if (stageSettingsActive) {
            surfaces["stage"]?.takeIf { it.enabled && (destination == "stage" || it.trackKey == stageSettingsChrome?.trackKey) }
                ?: stageSettingsChrome
        } else if (settingsHandoff != null) handoffFooter else null
        val displayedSurfaces = if (visitChrome != null)
            surfaces.values.filter { it.id != "stage" } + visitChrome else surfaces.values.toList()
        val footerBlockedByWeb = NativeFooterLayout.webOverlayBlocksFooter(destination, webOverlay, webSheetOverlay)
        val visible = if (!footerBlockedByWeb&&(!pendingStageEntry||destination!="stage"||playerEntering||stageExit.active)) displayedSurfaces.filter {
            it.enabled && (!webOverlay || it.id != "stage") && NativeFooterLayout.visible(
                it.id,
                if (it.id=="stage" && stageSettingsActive) "stage"
                else if((composeOwnsMinimalEntry||playerEntering||stageExit.active)&&it.id!="stage")browsingRoute else footerDestination,
                footerDetail,(host?.width?.takeIf{it>0}?:web.width)/web.resources.displayMetrics.density,artist=browsingFooter.artist,settingsRoot=settingsRoot) &&
                (it.id!="stage"||it.rect.width>0&&it.rect.height>0) &&
                !(composeOwnsMinimalEntry&&it.id=="stage")
        } else emptyList()
        // Reuse the route's one retained composition beneath the collapsing stage.
        // Creating a second underlay would duplicate saveable keys during a quick Back.
        val legacySampling=graphics.enabled
        // Presentation has its own hardware lease, independent of the optional glass readers.
        SideEffect{if(!legacySampling)webSamplingLayer.update(ChromeSamplingPolicy.webPresentation(destination,stageExit.active,webOverlay,active))}
        val savedPages=rememberSaveableStateHolder()
        val windowManager = remember(web.context) {
            if (Build.VERSION.SDK_INT >= 30) web.context.getSystemService(android.view.WindowManager::class.java) else null
        }
        val performanceTier = remember(web.context) {
            io.github.huleixin.tingyu.DevicePerformanceTierResolver.resolve(web.context)
        }
        // Never mix the retained browsing pages or the readers into the stage texture.
        val liveStage = !legacySampling && web.isHardwareAccelerated &&
            Build.VERSION.SDK_INT >= 33 && performanceTier != io.github.huleixin.tingyu.DevicePerformanceTier.LOW &&
            !webOverlay && stageVisible && (destination == "stage" || stageSettingsActive)
        val stageBackdrop = if (liveStage) stageLayer else atmosphere
        val rootBindings = SceneRootBindings(
            activity = activity,
            interfaceLight = interfaceLight,
            palette = palette,
            motionReduced = motionReduced,
            coverSelection = coverSelection,
            motionOrigin = motionOrigin,
            playerArtwork = playerArtwork,
            miniCoverBoundsState = miniCoverBoundsState,
            lastMiniPanelBoundsState = lastMiniPanelBoundsState,
            playerPanelOriginState = playerPanelOriginState,
            playerOriginState = playerOriginState,
            guiyuStageAnchorState = guiyuStageAnchorState,
            sleepUi = sleepUi,
            backdrop = backdrop,
            stageBackdrop = stageBackdrop,
            playerStyle = playerStyle,
            immersiveStyle = immersiveStyle,
            playerPanel = playerPanel,
            exitProgress = exitProgress,
            minimalBound = minimalBound,
            playerHost = playerHost,
            queueState = queueState,
            nativeDetour = nativeDetour,
            detourProgress = detourProgress,
            stageAboveMinimal = stageAboveMinimal,
            playerReady = playerReady,
            minimalBase = minimalBase,
            playerEntry = playerEntry,
            nativePanelOrigin = nativePanelOrigin,
            immersiveMorph = immersiveMorph,
            minimalMorph = minimalMorph,
            webMorph = webMorph,
            playerReveal = playerReveal,
            playerEntering = playerEntering,
            minimalOwns = minimalOwns,
            nativeMinimalCollapse = nativeMinimalCollapse,
            page = page,
            stageRoute = stageRoute,
            underlayPage = underlayPage,
            browsingRoute = browsingRoute,
            footerDetail = footerDetail,
            startupWarmupDoneState = startupWarmupDoneState,
            composeOwnsMinimalEntry = composeOwnsMinimalEntry,
            brandAlpha = brandAlpha,
            announcementMgr = announcementMgr,
            onAnnouncementRoute = onAnnouncementRoute,
            pendingSettingsTab = pendingSettingsTab,
            footerDestination = footerDestination,
            settingsRoot = settingsRoot,
            displayedSurfaces = displayedSurfaces,
            visible = visible,
            legacySampling = legacySampling,
            savedPages = savedPages,
            windowManager = windowManager,
            performanceTier = performanceTier,
        )
        BoxWithConstraints(Modifier.fillMaxSize().playerFrameUnderlay(
            playerPanel, exitProgress)) {
            SceneViewport(maxWidth.value, maxHeight.value, rootBindings)
        }
    }

    @Composable
    private fun SceneViewport(width: Float, height: Float, deps: SceneRootBindings) {
        val activity = deps.activity
        val interfaceLight = deps.interfaceLight
        val palette = deps.palette
        val motionReduced = deps.motionReduced
        val coverSelection = deps.coverSelection
        val motionOrigin = deps.motionOrigin
        val playerArtwork = deps.playerArtwork
        var miniCoverBounds by deps.miniCoverBoundsState
        var lastMiniPanelBounds by deps.lastMiniPanelBoundsState
        var playerPanelOrigin by deps.playerPanelOriginState
        var playerOrigin by deps.playerOriginState
        var guiyuStageAnchor by deps.guiyuStageAnchorState
        val sleepUi = deps.sleepUi
        val backdrop = deps.backdrop
        val stageBackdrop = deps.stageBackdrop
        val immersiveStyle = deps.immersiveStyle
        val playerPanel = deps.playerPanel
        val exitProgress = deps.exitProgress
        val minimalBound = deps.minimalBound
        val playerHost = deps.playerHost
        val queueState = deps.queueState
        val nativeDetour = deps.nativeDetour
        val detourProgress = deps.detourProgress
        val stageAboveMinimal = deps.stageAboveMinimal
        val playerReady = deps.playerReady
        val minimalBase = deps.minimalBase
        val playerEntry = deps.playerEntry
        val nativePanelOrigin = deps.nativePanelOrigin
        val immersiveMorph = deps.immersiveMorph
        val minimalMorph = deps.minimalMorph
        val webMorph = deps.webMorph
        val playerReveal = deps.playerReveal
        val playerEntering = deps.playerEntering
        val minimalOwns = deps.minimalOwns
        val nativeMinimalCollapse = deps.nativeMinimalCollapse
        val page = deps.page
        val stageRoute = deps.stageRoute
        val underlayPage = deps.underlayPage
        val browsingRoute = deps.browsingRoute
        val footerDetail = deps.footerDetail
        var startupWarmupDone by deps.startupWarmupDoneState
        val composeOwnsMinimalEntry = deps.composeOwnsMinimalEntry
        val brandAlpha = deps.brandAlpha
        val announcementMgr = deps.announcementMgr
        val onAnnouncementRoute = deps.onAnnouncementRoute
        val pendingSettingsTab = deps.pendingSettingsTab
        val footerDestination = deps.footerDestination
        val settingsRoot = deps.settingsRoot
        val displayedSurfaces = deps.displayedSurfaces
        val visible = deps.visible
        val legacySampling = deps.legacySampling
        val savedPages = deps.savedPages
        val windowManager = deps.windowManager
        val performanceTier = deps.performanceTier
        CompositionLocalProvider(
            LocalTvCastOpen provides (if (destination == "stage" && active && !webOverlay && nativeSettings == null && !stageExit.active)
                ::openTvCastPicker else null),
            io.github.huleixin.tingyu.LocalPerformanceTier provides performanceTier,
            LocalPadWindow provides padLayoutWindow(width, height,
                windowManager?.currentWindowMetrics?.bounds?.height()?.div(LocalDensity.current.density)
                    ?: if (Build.VERSION.SDK_INT >= 30) height else height + (if (nativeIme > 0f) nativeIme else 0f)),
            LocalChromeRendering provides (active&&focused),LocalMiniSleepUi provides sleepUi,LocalInterfacePalette provides palette,LocalLiquidReduced provides motionReduced,LocalMotionOrigin provides motionOrigin,LocalPlayerReveal provides playerReveal,LocalPlayerArtworkAnchor provides playerArtwork,
            LocalFloatingStyle provides dockSelection.floating,
            LocalStageGlass provides remember(stageBackdrop,width,height,surfaces["stage"]?.session) {
                StageGlassLayout(stageBackdrop)
            },
            LocalStageCover provides remember(playerArtwork,detourProgress,immersiveStyle){StageCoverAnchor(detourProgress)},
            LocalMinimalMorph provides minimalMorph,LocalPlayerPanelState provides playerPanel,io.github.huleixin.tingyu.minimal.immersive.LocalImmersiveMorph provides (if(immersiveStyle)immersiveMorph else null)) {
            SceneViewportTree(width, height, deps)
        }
    }

    @Composable
    private fun SceneViewportTree(width: Float, height: Float, deps: SceneRootBindings) {
        val activity = deps.activity
        val interfaceLight = deps.interfaceLight
        val palette = deps.palette
        val motionReduced = deps.motionReduced
        val coverSelection = deps.coverSelection
        val playerArtwork = deps.playerArtwork
        var miniCoverBounds by deps.miniCoverBoundsState
        var lastMiniPanelBounds by deps.lastMiniPanelBoundsState
        var playerPanelOrigin by deps.playerPanelOriginState
        var playerOrigin by deps.playerOriginState
        var guiyuStageAnchor by deps.guiyuStageAnchorState
        val backdrop = deps.backdrop
        val stageBackdrop = deps.stageBackdrop
        val immersiveStyle = deps.immersiveStyle
        val playerPanel = deps.playerPanel
        val exitProgress = deps.exitProgress
        val minimalBound = deps.minimalBound
        val playerHost = deps.playerHost
        val queueState = deps.queueState
        val nativeDetour = deps.nativeDetour
        val detourProgress = deps.detourProgress
        val stageAboveMinimal = deps.stageAboveMinimal
        val minimalBase = deps.minimalBase
        val playerEntry = deps.playerEntry
        val immersiveMorph = deps.immersiveMorph
        val minimalMorph = deps.minimalMorph
        val webMorph = deps.webMorph
        val playerReveal = deps.playerReveal
        val playerEntering = deps.playerEntering
        val nativeMinimalCollapse = deps.nativeMinimalCollapse
        val page = deps.page
        val stageRoute = deps.stageRoute
        val underlayPage = deps.underlayPage
        val browsingRoute = deps.browsingRoute
        val footerDetail = deps.footerDetail
        var startupWarmupDone by deps.startupWarmupDoneState
        val composeOwnsMinimalEntry = deps.composeOwnsMinimalEntry
        val brandAlpha = deps.brandAlpha
        val announcementMgr = deps.announcementMgr
        val onAnnouncementRoute = deps.onAnnouncementRoute
        val pendingSettingsTab = deps.pendingSettingsTab
        val footerDestination = deps.footerDestination
        val settingsRoot = deps.settingsRoot
        val displayedSurfaces = deps.displayedSurfaces
        val visible = deps.visible
        val legacySampling = deps.legacySampling
        val savedPages = deps.savedPages
        val density=LocalDensity.current
            val safeTop=if(nativeTop>=0)nativeTop else WindowInsets.statusBars.getTop(density)/density.density
            val safeBottom=if(nativeBottom>=0)nativeBottom else WindowInsets.navigationBars.getBottom(density)/density.density
            // Only read WindowInsets.ime as a fallback when MainSystemBars has never attached (nativeIme < 0).
            // During normal Compose IME animations nativeIme stays 0f so the scene root avoids per-frame recomposition.
            val imeInsetPx = if (nativeIme < 0f) WindowInsets.ime.getBottom(density) else 0
            val rootPx = height * density.density
            val screenPx = web.resources.displayMetrics.heightPixels.toFloat()
            val windowLocation = IntArray(2)
            web.getLocationOnScreen(windowLocation)
            val pinnedToScreenBottom = windowLocation[1] + web.height >= screenPx - 24f * density.density
            val keyboardPx = chromeKeyboardPx(
                nativeImeDp = nativeIme,
                imeInsetPx = imeInsetPx,
                pinnedToScreenBottom = pinnedToScreenBottom,
                screenPx = screenPx,
                rootPx = rootPx,
                density = density.density,
            )
            val footerHiddenForIme=imeAnimating||imeShown||keyboardPx>0f
            val bootId=if(destination=="home"&&selectedTab==1)"library"else if(destination in setOf("home","collection","search","settings"))destination else "home"
            // A live browsing slot already owns the frame; don't parse a boot JSON snapshot on tab taps.
            val bootPage=if(!stageRoute&&underlayPage!=null)underlayPage else
                remember(bootId,width,height,safeTop,safeBottom){cache.page(bootId,width,height,safeTop).copy(safeBottom=safeBottom)}
            val retainedPlayerDetail = playerDetailSession.isNotEmpty() && playerDetailSession==playerSession &&
                playerPresentation=="minimal" && minimalPlayerEnabled() && minimalBound
            val routePage = when {
                retainedPlayerDetail && playerDetailEntering -> page
                // A detail pops over the retained player, not over its browsing source.
                // Ordinary entry/collapse keeps that source painted beneath the morph.
                retainedPlayerDetail && stageRoute && !stageExit.active -> null
                else -> nativeSettings?.page(page ?: bootPage, width, height) ?: underlayPage
            }
            val phoneSettings = routePage?.id == "settings" && !PadWindow(width, height).settingsDualPane
            val settingsEntry = if (phoneSettings) remember(routePage, presentedPath, nativeSettings, entitlementsParent) {
                val path = buildList {
                    addAll(settingsScenePath(presentedPath, if (nativeSettings == null) routePage.key else page?.key.orEmpty()))
                    if (nativeSettings?.kind == "entitlements") entitlementsParent?.let { add(it.key) }
                    if (nativeSettings != null || isEmpty()) add(routePage.key)
                }
                SettingsEntry(path, routePage)
            } else null
            val stageVisit = (stageSettingsActive || nativePlayerSettingsOrigin == NativePlayerSettingsOrigin.WEB_STAGE) && !webOverlay
            val minimalVisit = (minimalSettingsActive || nativePlayerSettingsOrigin == NativePlayerSettingsOrigin.NATIVE_MINIMAL) && !webOverlay
            val playerVisit = minimalVisit || stageVisit
            val waitingMenu = stageVisit && panelHost.stageMenuPresent && destination == "settings"
            // Keep the actual collection as the interaction/ack target. Only the outer
            // transition belongs to the directory while both panes share this window.
            val libraryDirectory = if (!waitingMenu && LocalPadWindow.current.splitPlayer) {
                when {
                    routePage?.key?.startsWith("library:") == true -> routePage
                    routePage?.id == "collection" && selectedTab == 1 && collectionOrigin != "player" ->
                        pages["home"]?.takeIf { it.enabled && it.key.startsWith("library:") && pageNavigations["home"] == navigation }
                            ?: retained.find("home", 1, "")
                    else -> null
                }
            } else null
            val settingsMotion = rememberSettingsRouteMotion(if (waitingMenu) playerSourcePage else routePage,
                if (waitingMenu) null else settingsEntry, motionReduced, backwards, libraryDirectory)
            val layers = settingsMotion.layers
            val innerMotion = phoneSettings && layers.moving && !motionReduced
            LaunchedEffect(destination, nativeSettings) {
                if (destination != "settings" && nativeSettings == null) retainedSettingsRoot = null
            }
            val routeTransition = settingsMotion.transition
            val stageCover = settingsMotion.stageCoverage(playerVisit, motionReduced)
            val stageCovered by remember(stageCover) { derivedStateOf { stageCover.value >= 1f } }
            val uncovered by remember(stageCover) { derivedStateOf { stageCover.value <= 0f } }
            LaunchedEffect(playerVisit, destination, routeTransition.currentState?.id,
                routeTransition.targetState?.id, routeTransition.isRunning, uncovered, settingsHandoff, nativeSettings) {
                if (playerVisit && destination == "stage" && settingsHandoff == null && nativeSettings == null &&
                    !routeTransition.isRunning && routeTransition.currentState?.id != "settings" &&
                    routeTransition.targetState?.id != "settings" && uncovered) {
                    if (nativePlayerSettingsOrigin != null) nativePlayerSettingsOrigin = null
                    else if (minimalSettingsActive) {
                        minimalSettingsActive = false
                        returningFromSettings = false
                    } else finishStageSettings()
                }
            }
            val detailHandoff = retainedPlayerDetail && (playerDetailEntering || (stageRoute && !stageExit.active))
            val detailRevealingPlayer = retainedPlayerDetail && stageRoute && !stageExit.active &&
                (routeTransition.currentState!=null || routeTransition.targetState!=null || routeTransition.isRunning)
            LaunchedEffect(playerDetailSession,routePage?.key,routeTransition.currentState,routeTransition.targetState,routeTransition.isRunning){
                if(playerDetailEntering && routePage?.key==pageTarget && routeTransition.currentState?.key==routePage.key &&
                    routeTransition.targetState?.key==routePage.key && !routeTransition.isRunning)playerDetailEntering=false
            }
            val stageSurface=visible.firstOrNull{it.id=="stage"}
            val stageShown=stageSurface!=null&&!stageSurface.controlsHidden
            val stageRect=NativeFooterLayout.rect("stage",width,height,safeTop,safeBottom,false)
            val stageReduced=reducedMotion||stageSurface?.reducedMotion==true
            // 新路由/旋转从实际姿态起步；只有舞台内的显隐切换播放跟随动画。
            val stagePresenceState = key(destination=="stage",stageVisible,width>height) {
                animateFloatAsState(if(stageShown)1f else 0f,
                    tween(if(stageReduced)0 else TingYuMotion.StageControlsMs),label="stage-controls-presence")
            }
            val stageShownActive by remember(stagePresenceState) { derivedStateOf { stagePresenceState.value > 0.001f } }
            val stageLayoutActive = (destination == "stage" || stageVisit && !stageCovered) && stageVisible
            val subtitleLayout = remember(width, height, safeBottom, stageRect, stageReduced, stageLayoutActive) {
                stageSubtitleLayout(width, height, safeBottom, stageRect, true, stageReduced)
                    .put("active", stageLayoutActive)
            }
            SideEffect {
                if (stageLayout !== subtitleLayout) {
                    stageLayout = subtitleLayout
                    stageLayoutListener?.invoke(subtitleLayout)
                }
            }
            val phoneIsland = width < 840f && dockStyle != ChromeDockStyle.GUIYU
            val miniEligible = NativeFooterLayout.islandMiniEligible(phoneIsland, acceptedMiniKey)
            val direction = androidx.compose.ui.platform.LocalLayoutDirection.current
            val safeSides = WindowInsets.safeDrawing
            val sideInset = maxOf(safeSides.getLeft(density, direction), safeSides.getRight(density, direction)) / density.density
            var lastSettingsNav by remember { mutableStateOf<ChromeSurface?>(null) }
            val retainedFooter = remember { mutableStateMapOf<String, ChromeSurface>() }
            val footerBlockedByWeb = NativeFooterLayout.webOverlayBlocksFooter(destination, webOverlay, webSheetOverlay)
            SideEffect {
                displayedSurfaces.forEach {
                    if (it.enabled && (it.id == "nav" || it.id == "mini" && miniEligible)) retainedFooter[it.id] = it
                }
            }
            val layerSeg = resolveSettingsLayerSegment(
                segFrom = routeTransition.segment.initialState,
                segTo = routeTransition.segment.targetState,
                isRunning = routeTransition.isRunning,
                firstHomeFrame = firstHomeFrame,
                phoneSettings = phoneSettings,
                backwards = backwards,
                stageVisible = stageVisible,
                hasSettingsDrawHandoff = settingsDrawHandoff != null,
                returningFromSettings = returningFromSettings,
                playerPresentation = playerPresentation,
                motionReduced = motionReduced,
                suppressStageReturnMotion = stageExit.suppressReturnMotion,
                width = width,
                webOverlay = footerBlockedByWeb,
                footerHiddenForIme = footerHiddenForIme,
            )
            val segFromKey = layerSeg.segFromKey
            val segToKey = layerSeg.segToKey
            val compactSettingsLayer = innerMotion || layerSeg.compactSettingsLayer
            val directStage = !webOverlay && playerPanelOrigin != null && playerPresentation == "stage" &&
                (destination == "stage" || pendingStageEntry && directWave != null)
            val guiyuDock = dockStyle == ChromeDockStyle.GUIYU && width < 840f
            val dockPhase = if (width < 840f && phoneSettings && !motionReduced && footerDestination == "settings" &&
                !footerBlockedByWeb && !footerHiddenForIme && !layerSeg.settingsLayerMoving && !pendingStageEntry)
                settingsDockPhase(layers.slots.firstOrNull()?.page?.key, layers.moving, settingsRoot)
            else null
            val dockUnderlay = dockPhase == SettingsDockPhase.Underlay
            val rootReveal = dockUnderlay || (innerMotion && layers.rootBelow && width < 840f &&
                !footerBlockedByWeb && !footerHiddenForIme && footerDestination == "settings")
            // Same parent plane and same depth clock as SettingsFrames. The outer
            // clip stays in window coordinates, the glass and its content move inside it.
            val dockDirection = nativeRouteDirection()
            fun dockParentX() = dockDirection * width * density.density * settingsOffset(1f - layers.reveal.value)
            val segFromHasNav = layerSeg.segFromHasNav
            val segFromHasMini = layerSeg.segFromHasMini
            val enteringSettingsForeground = !innerMotion && layerSeg.enteringSettingsForeground
            val exitingSettingsForeground = !innerMotion && layerSeg.exitingSettingsForeground
            var foregroundSettingsSlide by remember { mutableStateOf<State<Float>?>(null) }
            val navTarget = NativeFooterLayout.targetVisible(
                id = "nav",
                route = footerDestination,
                returningRoute = browsingRoute,
                pendingStageEntry = pendingStageEntry,
                stageExiting = stageExit.active,
                detail = footerDetail,
                width = width,
                artist = browsingFooter.artist,
                settingsRoot = settingsRoot,
                webOverlay = footerBlockedByWeb,
                imeHidden = footerHiddenForIme,
            )
            val miniTarget = miniEligible && NativeFooterLayout.targetVisible(
                id = "mini",
                route = footerDestination,
                returningRoute = browsingRoute,
                pendingStageEntry = pendingStageEntry,
                stageExiting = stageExit.active,
                detail = footerDetail,
                width = width,
                artist = browsingFooter.artist,
                settingsRoot = settingsRoot,
                webOverlay = footerBlockedByWeb,
                imeHidden = footerHiddenForIme,
            )
            // Disable input on request as before. Until the panel owns the animation,
            // keep the source nav at rest instead of starting a second exit and snapping back.
            val holdIslandNav = pendingStageEntry && playerPanelOrigin != null && minimalPlayerEnabled() &&
                !footerBlockedByWeb && !footerHiddenForIme &&
                NativeFooterLayout.holdMiniSourceNav(phoneIsland, playerPresentation, browsingFooter, width)
            val navPresence = animateFloatAsState(
                targetValue = if (navTarget || holdIslandNav) 1f else 0f,
                animationSpec = if (motionReduced || compactSettingsLayer || navTarget && stageExit.active) snap()
                    else if (destination=="settings") tween(TingYuMotion.MiuixNavProgrammaticMs,easing=TingYuMotion.MiuixNavProgrammaticEasing)
                    else if (navTarget) tween(
                        durationMillis = TingYuMotion.FooterEnterMs,
                        easing = androidx.compose.animation.core.CubicBezierEasing(0.22f, 1f, 0.36f, 1f),
                    )
                    else tween(
                        durationMillis = TingYuMotion.FooterExitMs,
                        easing = androidx.compose.animation.core.CubicBezierEasing(0.32f, 0f, 0.67f, 0f),
                    ),
                label = "nav-footer-presence",
            )
            // Within settings, footer presence moves on the same clock as the two pages.
            // Seeking this clock also restores the footer smoothly on gesture cancellation.
            val routeNavPresence = settingsMotion.navPresence(navPresence, motionReduced,
                !phoneSettings && width < 840f && !webOverlay && !footerHiddenForIme && routePage?.id == "settings")
            // During player collapse, use the player's single exit clock for the
            // navigation bar. Its route target is already available at frame zero;
            // an independent delayed tween caused the bar to pop in near the end.
            fun navVisualPresence() = when {
                directStage -> if (NativeFooterLayout.visible("nav", browsingRoute, footerDetail, width)) sourceInk(playerReveal.value) else 0f
                minimalBase -> if (NativeFooterLayout.visible("nav", browsingRoute, footerDetail, width)) 1f - playerPanel.progress else 0f
                stageExit.active -> exitProgress.value
                dockPhase != null -> if (dockPhase.visible) 1f else 0f
                innerMotion -> if (rootReveal) 1f else 0f
                phoneSettings && footerDestination == "settings" && !layerSeg.settingsLayerMoving -> if (navTarget) 1f else 0f
                enteringSettingsForeground -> if (segFromHasNav) 1f else 0f
                exitingSettingsForeground -> if (navTarget) 1f else 0f
                else -> routeNavPresence.value
            }
            // Same endpoint handoff as the mini bar: the nav's own presence still starts at
            // zero on the route commit, which would drop it 20dp and fade it back in.
            // Arm the handoff only when the exit clock has actually landed. Arming it at the
            // start would make the bar jump to full presence on the first exit frame.
            var navStageHandoff by remember(stageExit.lastFinished, stageExit.active) {
                mutableStateOf(stageExit.lastFinished && !stageExit.active && navTarget)
            }
            val navPhase = rememberFooterPresencePhase(routeNavPresence)
            LaunchedEffect(navStageHandoff, navPhase.value, stageExit.active, navTarget) {
                if (navStageHandoff && !stageExit.active && !NativeFooterLayout.handoffPending(navTarget, navPhase.value)) navStageHandoff = false
            }
            // Same committed page segment and fade as the TAB body. The indicator has its own longer clock.
            val settingsTab = NativeFooterLayout.settingsTab(segFromKey, segToKey)
            val miniPresence = animateFloatAsState(
                targetValue = if (miniTarget || miniEligible && playerPanel.dragging) 1f else 0f,
                animationSpec = if (motionReduced || compactSettingsLayer) snap()
                else if (settingsTab || settingsRoot) tween(TingYuMotion.MediumMs, easing = TingYuMotion.Quick)
                    else if (destination=="settings") tween(TingYuMotion.MiuixNavProgrammaticMs,easing=TingYuMotion.MiuixNavProgrammaticEasing)
                    else if (miniTarget) tween(
                        durationMillis = TingYuMotion.FooterEnterMs,
                        easing = androidx.compose.animation.core.CubicBezierEasing(0.22f, 1f, 0.36f, 1f),
                    )
                    else tween(
                        durationMillis = TingYuMotion.FooterExitMs,
                        easing = androidx.compose.animation.core.CubicBezierEasing(0.32f, 0f, 0.67f, 0f),
                    ),
                label = "mini-footer-presence",
            )
            // During a pull, let the mini bar enter only in the last part of the travel.
            // It must not overlap the still-moving lyric shell.
            val miniPhase = rememberFooterPresencePhase(miniPresence)
            if (!miniEligible) {
                val hidden = miniPhase.value == FooterPresencePhase.HIDDEN
                SideEffect {
                    miniCoverBounds = null
                    lastMiniPanelBounds = null
                    if (hidden) retainedFooter.remove("mini")
                    if (playerPanel.dragging && !stageRoute) playerPanel.reset()
                }
            }
            fun pullMiniPresence() = if (!playerPanel.initialized) miniPresence.value
                else miniPresence.value * ((1f - playerPanel.progress) / .22f).coerceIn(0f, 1f)
            // The stage owns the mini-player pixels during its exit. Drive that
            // incoming footer from the same exit clock instead of starting from
            // miniPresence's zero stage target and making the footer pop in.
            fun miniExitPresence() = ((exitProgress.value - .58f) / .42f).coerceIn(0f, 1f)
            // The shell already landed on the real mini bar. Its presence must not restart
            // from the footer's own zero-to-one entry tween after the route commits, or the
            // bar vanishes and slides in again (the visible "pop" at the end of the exit).
            var miniStageHandoff by remember(stageExit.lastFinished, stageExit.active) {
                mutableStateOf(stageExit.lastFinished && !stageExit.active && miniTarget)
            }
            // Release the handoff only after the footer's own presence has caught up, so
            // the next ordinary footer transition keeps its original slide.
            LaunchedEffect(miniStageHandoff, miniPhase.value, stageExit.active, miniTarget) {
                if (miniStageHandoff && !stageExit.active &&
                    !NativeFooterLayout.handoffPending(miniTarget, miniPhase.value)) miniStageHandoff = false
            }
            fun miniVisualPresence() = when {
                !miniEligible || settingsTab -> miniPresence.value
                directStage -> directMiniOpacity(playerReveal.value)
                minimalBase -> minimalMorph?.miniAlpha() ?: immersiveMorph.miniAlpha()
                stageExit.active -> miniExitPresence()
                enteringSettingsForeground -> if (segFromHasMini) 1f else 0f
                exitingSettingsForeground -> if (miniTarget) 1f else 0f
                miniStageHandoff && miniTarget -> 1f
                playerPanel.dragging -> pullMiniPresence()
                else -> miniPresence.value
            }
            val miniVisibleDuringWebExit by remember(exitProgress, directStage, playerReveal) { derivedStateOf(structuralEqualityPolicy()) {
                stageExit.active && !stageExit.minimal && (if (directStage) directMiniOpacity(playerReveal.value) else miniExitPresence()) > 0.001f
            } }
            val guiyuStageFreeze = guiyuDock && guiyuStageAnchor != null &&
                (stageRoute || stageExit.active || playerPanel.dragging || navStageHandoff && miniTarget)
            fun guiyuNavProgress() = when {
                stageExit.active && !navTarget -> 0f
                navStageHandoff && !minimalBase && navTarget -> 1f
                else -> navVisualPresence()
            }
            fun guiyuPlayerProgress() = if (guiyuStageFreeze) 1f else miniVisualPresence()
            fun guiyuPanelRect(nav: Float = if (guiyuStageFreeze) guiyuStageAnchor ?: 0f else guiyuNavProgress()) =
                GuiyuDockLayout.panelRect(width, height, safeBottom, guiyuPlayerProgress(), nav)
            val miniStageOpacity = remember(destination,immersiveStyle,immersiveMorph,minimalMorph,playerReveal,directStage) { derivedStateOf {
                if (directStage) directMiniOpacity(playerReveal.value)
                else if(destination=="stage") { if(immersiveStyle)immersiveMorph.miniAlpha() else if(minimalMorph!=null)minimalMorph.miniAlpha() else (1f-playerReveal.value*4f).coerceIn(0f,1f) } else 1f
            } }
            val miniMountAllowed = NativeFooterLayout.miniMountAllowed(
                route = destination,
                fullStage = stageVisible || stageDisplayActive || stageAboveMinimal,
                exiting = stageExit.active && !stageExit.minimal,
                entryMiniVisible = !minimalBase && playerEntering && miniStageOpacity.value > .001f,
                exitMiniVisible = miniVisibleDuringWebExit,
            )
            fun miniPaintOpacity() = NativeFooterLayout.miniPresenceAlpha(destination,miniVisualPresence(),settingsFromStage) *
                (if(directStage || minimalBase || stageExit.active)1f else miniStageOpacity.value)
            val miniMounted by rememberUpdatedState(miniMountAllowed)
            fun guiyuMiniOpacity() = if (miniMounted) miniPaintOpacity() else 0f
            fun guiyuPanelOpacity() = maxOf(guiyuNavProgress(), guiyuMiniOpacity())
            val panelOpacity by rememberUpdatedState { guiyuPanelOpacity() }
            val guiyuPanelVisible by remember { derivedStateOf { panelOpacity() > .001f } }
            fun guiyuPageFooterTop(shown: NativePage): List<Float> {
                if (footerHiddenForIme) return emptyList()
                val settingsIndex = shown.key == "settings:index"
                fun hasSurface(id: String) =
                    NativeFooterLayout.visible(id, shown.id, shown.id == "collection", width, settingsRoot = settingsIndex) &&
                        (retainedFooter[id] != null || displayedSurfaces.any { it.id == id && it.enabled } ||
                            ChromeBootSeed.shouldSeed(id, shown.id, firstHomeFrame, false, liveChrome))
                val nav = hasSurface("nav")
                val player = hasSurface("mini")
                if (!nav && !player) return emptyList()
                val panel = GuiyuDockLayout.panelRect(width, height, safeBottom, if (player) 1f else 0f, if (nav) 1f else 0f)
                return listOf(panel.top * density.density)
            }
            fun islandPageFooterTop(shown: NativePage): List<Float> {
                if (guiyuDock || footerHiddenForIme) return emptyList()
                if (shown.id == "settings") {
                    return if (shown.key == "settings:index" && NativeFooterLayout.bottomBar("nav", width))
                        listOf(chromeFooterRect("nav", width, height, safeTop, safeBottom, density.density, keyboardPx, false).top * density.density)
                    else emptyList()
                }
                val footerRoute = if (shown.id == "stage") browsingRoute else shown.id
                val detail = footerRoute == "collection"
                return listOf("nav", "mini").mapNotNull { id ->
                    if (id == "mini" && !miniEligible) return@mapNotNull null
                    if (!NativeFooterLayout.bottomBar(id, width)) return@mapNotNull null
                    if (!NativeFooterLayout.visible(id, footerRoute, detail, width, artist = shown.key.startsWith("collection:artist:"), settingsRoot = false)) return@mapNotNull null
                    val hasSurface = displayedSurfaces.any { it.id == id && it.enabled } ||
                        retainedFooter[id] != null ||
                        ChromeBootSeed.shouldSeed(id, footerRoute, firstHomeFrame, false, liveChrome)
                    if (!hasSurface) return@mapNotNull null
                    val topDp = chromeFooterRect(id, width, height, safeTop, safeBottom, density.density, keyboardPx, detail).top
                    topDp * density.density
                }
            }
            val nativePageColors = (routePage ?: bootPage).surfaceColors()
            val nativePageBrush = remember(guiyuDock, nativePageColors) {
                if (guiyuDock) Brush.verticalGradient(nativePageColors) else null
            }
            val settingsInTransition = routeTransition.currentState?.id == "settings" || routePage?.id == "settings"
            val settingsMoving = waitingMenu || innerMotion || settingsInTransition && (
                routeTransition.isRunning ||
                    routeTransition.currentState?.let { NativeMotionPolicy.pageRouteKey(it.key) } !=
                    routePage?.let { NativeMotionPolicy.pageRouteKey(it.key) }
                )
            LaunchedEffect(Unit) {
                kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                    warmPageIcons(web.context)
                    cachedRearHardwareSupport(web.context)
                }
            }
            LaunchedEffect(routeTransition.isRunning, routeTransition.currentState?.key, nativeSettings) {
                if (nativeSettings == null && !routeTransition.isRunning &&
                    NativeSettingsDestination.fromKey(routeTransition.currentState?.key.orEmpty()) == null) {
                    nativeSettingsLayerHeld = false
                }
            }
            if (brandLaunch.active && !startupWarmupDone) {
                StartupSurfaceWarmup(
                    cache = cache,
                    width = width,
                    height = height,
                    safeTop = safeTop,
                    safeBottom = safeBottom,
                    minimal = minimal,
                    minimalCommands = minimalCommands,
                    queueState = queueState,
                    coverStack = minimalCoverStack,
                    coverArtwork = minimalCoverArtwork,
                    playerArtwork = playerArtwork,
                    interfaceLight = interfaceLight,
                    minimalEnabled = minimalPlayerEnabled(),
                    onDone = { startupWarmupDone = true },
                )
            }
            // Historical diagnostic groups retain the original whole-scene sampling path.
            // Normal builds exclude WebView from native-page sampling and gate stage recording.
            // Startup elevates only the retained WebView; native page/footer render underneath.
                // A reproduces the unverified 1.3.32 isolation hypothesis; a TextureView
                // workaround is not evidence that this fixes WebView. C31 removes only
                // this modifier. Neither path changes lyric effects or global frame rate.
                if(graphics.enabled&&graphics.mode!=GraphicsProbeMode.C31)DisposableEffect(Unit){graphics.layerMounts++;onDispose{graphics.layerDisposals++}}
                // This wrapper/AndroidView keeps the same identity across routes and auto-hide.
                // A live reader uses the tested C2 texture only for the reader's lifetime.
                // 第 16 轮：Compose 接管极简入场时 WebView 退回 zIndex 0（首页底下），
                // 升层+上滑都只属于 WebView 回退模式和经典舞台。
                val stageDirectMorph = !directStage && webStageDirectMorph(destination,nativeDetour,webOverlay,webMorph!=null,
                    composeOwnsMinimalEntry,stageExit.active,nativeMinimalCollapse)
                val webStagePixelsVisible = webSurfaceVisible(destination, webOverlay, stageExit.active,
                    nativeMinimalCollapse, composeOwnsMinimalEntry, minimalBound)
                SideEffect {
                    val flags = (if (nativeDetour) 1 else 0) or
                        (if (stageAboveMinimal) 2 else 0) or
                        (if (playerHost.stageMotionDetour) 4 else 0) or
                        (if (webStagePixelsVisible) 8 else 0) or
                        (if (composeOwnsMinimalEntry) 16 else 0) or
                        (if (webOverlay) 32 else 0) or
                        (if (nativeMinimalCollapse) 64 else 0)
                    if (flags != lastSurfacePresentationFlags) {
                        lastSurfacePresentationFlags = flags
                        surfacePresentation=JSONObject().put("detour",nativeDetour).put("above",stageAboveMinimal)
                            .put("motion",playerHost.stageMotionDetour)
                            .put("webPixels",webStagePixelsVisible).put("composeEntry",composeOwnsMinimalEntry)
                            .put("overlay",webOverlay).put("collapse",nativeMinimalCollapse)
                    }
                }
                LaunchedEffect(webStagePixelsVisible, destination, webOverlay) {
                    android.util.Log.i("TingyuStageEntry","surface-presentation $surfacePresentation route=$destination")
                }
                if (settingsInTransition) {
                    Box(Modifier.fillMaxSize().zIndex(-2f).background(Brush.verticalGradient(palette.settingsBackgrounds)))
                }
                StageWebLayerSurface(
                    stageSource = if (stageLayoutActive && (stageShownActive || stageShown || panelHost.stageMenuPresent))
                        stageBackdrop as? com.kyant.backdrop.backdrops.LayerBackdrop else null,
                    settingsCover = if (stageVisit) stageCover else null,
                    web = web,
                    brandActive = brandLaunch.active,
                    brandReduced = reducedMotion || brandLaunch.reduced,
                    brandAlpha = brandAlpha,
                    destination = destination,
                    composeOwnsMinimalEntry = composeOwnsMinimalEntry,
                    webOverlay = webOverlay,
                    webSheetOverlay = webSheetOverlay,
                    stageExiting = stageExit.active,
                    nativeMinimalCollapse = nativeMinimalCollapse,
                    stageDirectMorph = stageDirectMorph,
                    directProgress = if (directStage && destination == "stage") playerReveal else null,
                    stageAboveMinimal = stageAboveMinimal,
                    palette = palette,
                    webMorph = webMorph,
                    legacySampling = legacySampling,
                    disableC31Layer = graphics.mode == GraphicsProbeMode.C31,
                    nativeDetour = nativeDetour,
                    webStagePixelsVisible = webStagePixelsVisible,
                    playerOrigin = playerOrigin,
                    playerEntry = playerEntry,
                    stageExit = stageExit,
                    exitProgress = exitProgress,
                    warming = stageWarming,
                    detourProgress = detourProgress,
                )
            val settingsGlassChromeActive = dockUnderlay || destination != "settings" ||
                routeTransition.currentState?.key == "settings:index" ||
                routePage?.key == "settings:index" ||
                guiyuPanelVisible || miniMounted || stageExit.active
            // Keep sampling the browsing page until even the independent navigation has left.
            val islandTransfer = phoneIsland && minimalBase && (playerEntering || stageExit.active || playerPanel.dragging)
            val captureBackdrop = settingsGlassChromeActive &&
                    (destination != "stage" || stageExit.active || webOverlay || islandTransfer || directStage && playerEntering)
            if (playerVisit) Box(Modifier.fillMaxSize().zIndex(3f).pointerInput(Unit) {
                awaitPointerEventScope { while (true) awaitPointerEvent().changes.forEach { it.consume() } }
            })
            Box(Modifier.fillMaxSize().zIndex(if(playerVisit) 3.5f else if(nativeSettingsLayerHeld&&destination!="settings")8f else if(destination!="stage"||detailRevealingPlayer)1f else 0f).then(if(legacySampling&&Build.VERSION.SDK_INT>=31&&captureBackdrop&&graphics.sampleStage(destination))Modifier.layerBackdrop(backdrop)else Modifier)) {
                Box(Modifier.fillMaxSize().zIndex(1f).then(if(!legacySampling&&Build.VERSION.SDK_INT>=31&&captureBackdrop)Modifier.layerBackdrop(backdrop)else Modifier)) {
                if(underlayPage==null&&firstHomeFrame&&destination=="home")NativePageView(bootPage,Modifier.fillMaxSize().zIndex(1f)){_,_,_->}
                // One route-level animation, with no HTML exit animation or full-screen blur.
                // Data/clock revisions keep the same content key and do not restart it.
                // 尺寸动画必须关掉（2026-11-05 拖影修复）：togetherWith 默认带 SizeTransform，
                // 容器尺寸变化时会把整页做缩放+裁剪动画。首页退场是「延迟 520ms 再瞬间淡出」
                // （等极简页盖住），这 520ms 里默认 SizeTransform 正把整页缩成一张小卡片 ——
                // 真机录屏里极简页上方那张缩小、上移、带裁剪的首页残影（拖影）就是它。
                // 这些页面全是整屏，结构上绝不该缩放；sizeAnimationSpec 返回 null 即无尺寸动画。
                androidx.compose.animation.SharedTransitionLayout {
                val sharedScope=this
                val splitSettingsKey = PadWindow(width, height).settingsDualPane
                val routeDirection = nativeRouteDirection()
                routeTransition.AnimatedContent(modifier=Modifier.fillMaxSize().zIndex(1f)
                    .then(if (settingsInTransition) Modifier.clipToBounds() else Modifier),
                    contentKey={candidate->
                        when {
                            candidate==null -> "stage"
                            !splitSettingsKey && candidate.id=="settings" -> "settings:phone"
                            splitSettingsKey && candidate.id=="settings" && !candidate.isFullscreenSettingsEditor() && NativeSettingsDestination.fromKey(candidate.key)==null -> "settings:split"
                            else -> NativeMotionPolicy.pageRouteKey(candidate.key)
                        }
                    },
                    transitionSpec={
                        // 转场只认**路由**，不认模型 key：home/library/search 的模型 key 带着会变的
                        // 数据身份（音源、歌单 id），按它建内容实例会同时存在两份首页，旧的那份
                        // （歌单还是空态）就在新的一份少画一块时从底下露出来（23:29 录屏实测）。
                        val from=initialState?.let{NativeMotionPolicy.pageRouteKey(it.key)}?:if(firstHomeFrame)""else"stage"
                        val to=targetState?.let{NativeMotionPolicy.pageRouteKey(it.key)}?:"stage"
                        val ease = when {
                            from == "stage" || to == "stage" -> TingYuMotion.Soft
                            NativeMotionPolicy.kind(from,to,false,false) == NativeMotionKind.TAB || from == "search" || to == "search" -> TingYuMotion.Quick
                            else -> TingYuMotion.Standard
                        }
                        val travel=with(density){28.dp.roundToPx()}
                        val tabTravel=with(density){8.dp.roundToPx()}
                        // 2026-12-11: page motion is spring-driven. The old tween clock
                        // reached its endpoint without inheriting finger velocity and
                        // never produced the small iOS-style settle. Fades stay tweened
                        // because opacity should not overshoot.
                        val position=TingYuMotion.StandardOffsetSpring
                        val tabPosition=TingYuMotion.StandardOffsetSpring
                        val enterScale=scaleIn(TingYuMotion.StandardSpring, initialScale=.988f)
                        val exitScale=scaleOut(TingYuMotion.StandardSpring, targetScale=.992f)
                        val enterFade=fadeIn(tween(TingYuMotion.MediumMs, easing=ease))
                        val exitFade=fadeOut(tween(TingYuMotion.MediumMs, easing=ease))
                        val back = NativeSettingsDestination.returning(from,to,backwards)
                        val opaqueSettingsEntry=from=="stage"&&to.startsWith("settings:")&&(stageVisible||settingsDrawHandoff!=null)
                        val minimalSettingsReturn=returningFromSettings&&playerPresentation=="minimal"&&!stageVisible
                        val kind = NativeMotionPolicy.kind(from,to,back,motionReduced||(returningFromSettings&&!minimalSettingsReturn)||opaqueSettingsEntry||stageExit.suppressReturnMotion&&from=="stage")
                        (if (playerVisit && (initialState?.id == "settings") != (targetState?.id == "settings")) {
                            EnterTransition.None togetherWith ExitTransition.KeepUntilTransitionsFinished
                        } else if (detailHandoff) {
                            if(motionReduced) EnterTransition.None togetherWith ExitTransition.None
                            else if(stageRoute) EnterTransition.None togetherWith
                                (slideOutHorizontally(position){travel}+exitFade+exitScale)
                            else (slideInHorizontally(position){travel}+enterFade+enterScale) togetherWith ExitTransition.None
                        } else if (NativeMotionPolicy.usesSettingsLayer(from,to,kind)) {
                            if (initialState?.id=="settings" && targetState?.id=="settings") {
                                if (splitSettingsKey) settingsLayerTransform(back,motionReduced)
                                else EnterTransition.None togetherWith ExitTransition.None
                            } else if (targetState?.id=="settings" && !back) {
                                if (motionReduced) (EnterTransition.None togetherWith ExitTransition.None)
                                else scaleIn(TingYuMotion.StandardSpring, initialScale = 1f) togetherWith ExitTransition.KeepUntilTransitionsFinished
                            } else {
                                if (motionReduced) (EnterTransition.None togetherWith ExitTransition.None)
                                else (EnterTransition.None togetherWith scaleOut(TingYuMotion.StandardSpring, targetScale = 1f))
                                    .apply { targetContentZIndex = -1f }
                            }
                        } else when(kind){
                            NativeMotionKind.NONE->EnterTransition.None togetherWith ExitTransition.None
                            NativeMotionKind.STAGE->fadeIn(tween(TingYuMotion.PageFadeMs,easing=ease)) togetherWith fadeOut(tween(if(to=="stage")1 else TingYuMotion.PageExitFadeMs,delayMillis=if(to=="stage")520 else 0,easing=ease))
                            NativeMotionKind.TAB->(slideInHorizontally(tabPosition){tabTravel}+enterFade+enterScale) togetherWith (slideOutHorizontally(tabPosition){-tabTravel}+exitFade+exitScale)
                            NativeMotionKind.PUSH, NativeMotionKind.POP ->
                                settingsPageTransform(kind == NativeMotionKind.POP, motionReduced, routeDirection)
                        }).using(null)
                    }) routeContent@ { slot ->
                // Browse content remains saved underneath the player, never in the
                // stage-to-settings segment, including the first pre-transition frame.
                if (playerVisit && slot?.id != "settings") return@routeContent
                val outer = slot?.let { settingsMotion.latestPageFor(it) }
                // The outgoing browsing slot belongs beneath the live player during its detour.
                if(retainedPlayerDetail && playerDetailEntering && outer?.key!=pageTarget)return@routeContent
                val stacked = slot?.id == "settings" && phoneSettings && layers.slots.isNotEmpty()
                SettingsFrames(if (stacked) layers.slots else emptyList(), outer, splitSettingsKey) { frame, original ->
                val shown = remember(original, width, height, safeTop, safeBottom, phoneIsland) {
                    original?.settingsViewport(width,height,safeTop,safeBottom)?.let { model ->
                        // Page models include a fixed web footer. Compose measures the actual overlap below.
                        if (phoneIsland && (model.id == "home" || model.id == "collection") &&
                            !model.key.startsWith("collection:artist:") && model.bottomClearance >= 100f)
                            model.copy(bottomClearance = 20f)
                        else model
                    }
                }
                // 空态也占满整屏（透明）：two states same size —— AnimatedContent 的
                // SizeTransform 没有尺寸差可动画，首页退场就不会被缩成小卡片（拖影）。
                if(shown==null){Box(Modifier.fillMaxSize())}
                if(original!=null && shown!=null) {
                    val isCurrent = shown.key == routePage?.key
                    val slotWrapperModifier = if (frame != null && (innerMotion ||
                        routeTransition.segment.initialState?.id == "settings" && routeTransition.segment.targetState?.id == "settings")) {
                        val direction = if (androidx.compose.ui.platform.LocalLayoutDirection.current ==
                            androidx.compose.ui.unit.LayoutDirection.Rtl) -1f else 1f
                        Modifier.fillMaxSize().zIndex(frame.plane.toFloat()).graphicsLayer {
                            translationX = direction * size.width * settingsOffset(layers.depth - frame.plane)
                        }
                    } else if (playerVisit && shown.id == "settings") {
                        Modifier.fillMaxSize().playerSettingsChild(stageCover)
                    } else if (shown.id == "settings") {
                        this@routeContent.rememberSettingsSlotWrapperModifier(
                            shown = shown,
                            isCurrent = isCurrent,
                            segFrom = routeTransition.segment.initialState,
                            segTo = routeTransition.segment.targetState,
                            firstHomeFrame = firstHomeFrame,
                            backwards = backwards,
                            stageVisible = stageVisible,
                            hasSettingsDrawHandoff = settingsDrawHandoff != null,
                            returningFromSettings = returningFromSettings,
                            playerPresentation = playerPresentation,
                            motionReduced = motionReduced,
                            suppressStageReturnMotion = stageExit.suppressReturnMotion,
                            onBindForegroundSlide = { state -> foregroundSettingsSlide = state },
                            onUnbindForegroundSlide = { state -> if (foregroundSettingsSlide === state) foregroundSettingsSlide = null },
                        )
                    } else if (guiyuDock && !stageRoute && !stageExit.active && !footerHiddenForIme &&
                        shown.id in setOf("home", "collection", "search")) {
                        Modifier.fillMaxSize().drawWithContent {
                            if (guiyuPanelOpacity() > .001f && nativePageBrush != null) {
                                val edge = guiyuPanelRect().top.dp.toPx().coerceIn(0f, size.height)
                                clipRect(top = edge) { drawRect(nativePageBrush) }
                                clipRect(bottom = edge) { this@drawWithContent.drawContent() }
                            } else drawContent()
                        }
                    } else Modifier.fillMaxSize()
                    Box(slotWrapperModifier) {
                    CompositionLocalProvider(LocalWebOverlayActive provides (webOverlay || !isCurrent),
                        LocalSettingsNavigationBack provides (if (stacked) layers.popping else backwards)) {
                    val nativeKind=NativeSettingsDestination.fromKey(shown.key)
                    if(nativeKind!=null){
                        CompositionLocalProvider(LocalSettingsSafeInsets provides SettingsSafeInsets(safeTop,safeBottom),
                            LocalOpenEntitlements provides openRelatedEntitlements,
                            LocalOpenStagePro provides openStageProFromSettings){
                            if (nativeKind == "announcements") {
                                io.github.huleixin.tingyu.update.AnnouncementCenterPage(announcementMgr, onAnnouncementRoute)
                            } else {
                                NativeSettingsContent(nativeKind,web.context as android.app.Activity,shown.subtitle, ::applyCustomThemeSeed, if (rearQualityAcquiring) ::rearQualityAcquired else null) {
                                    if (nativeSettings?.key == shown.key) closeNativeSettings()
                                }
                            }
                        }
                    }else{
                    val shownLibrary = if (LocalPadWindow.current.splitPlayer && slot?.key?.startsWith("library:") == true)
                        libraryDirectory ?: slot else null
                    val coverRoute = NativeMotionPolicy.pageRouteKey(shownLibrary?.key ?: shown.key)
                    val coverDestination=remember(coverRoute){coverSelection.enter(coverRoute,backwards)}
                    CompositionLocalProvider(
                        LocalCoverScope provides if (shownLibrary != null) null else CoverScope(sharedScope,this@routeContent,coverRoute,coverSelection,coverDestination),
                        LocalDetailReveal provides rememberDetailReveal(this@routeContent, detailHandoff)
                    ) {
                    // 页面实例与保存态都按**路由**归并：同一路由的模型更新只重组，不换实例、
                    // 不丢滚动位置；LRU 记账也按路由，避免模型 key 每次变化都把状态挤出去。
                    val shownRoute=if(splitSettingsKey && shown.id=="settings" && !shown.isFullscreenSettingsEditor() && NativeSettingsDestination.fromKey(shown.key)==null) "settings:split" else coverRoute
                    LaunchedEffect(shownRoute){withFrameNanos{navigationTrace("compose-frame-boundary")}}
                    DisposableEffect(shownRoute){
                        savedPageKeys.remove(shownRoute);savedPageKeys.add(shownRoute)
                        while(savedPageKeys.size>12){val oldest=savedPageKeys.first();savedPageKeys.remove(oldest);savedPages.removeState(oldest)}
                        onDispose{}
                    }
                    val density=LocalDensity.current;val scale=if(usesHostViewport(shown.id))density.density else web.width/shown.viewport
                    if(scale.isFinite()&&scale>0) savedPages.SaveableStateProvider(shownRoute) {
                        val pageTopPx=shown.rect.top*scale
                        val pageHeightPx=nativePageHeightPx(shown.id,shown.document!=null,shown.rect.height*scale,pageTopPx,rootPx)
                        val footerTops = if (guiyuDock) guiyuPageFooterTop(shown) else islandPageFooterTop(shown)
                        val pageBottomPx=nativePageBottomClearance(pageTopPx,pageHeightPx,footerTops,12f*density.density)
                        val placement=Modifier.offset{IntOffset((shown.rect.left*scale).roundToInt(),pageTopPx.roundToInt())}
                            .size(with(density){(shown.rect.width*scale).toDp()},with(density){pageHeightPx.toDp()})
                            .drawWithContent {
                                drawContent()
                                if (NavigationTiming.enabled() && isCurrent && !pendingStageEntry &&
                                    pageNavigations[shown.id] == navigation) NavigationTiming.contentDrawn()
                                val pending=settingsDrawHandoff
                                if(pending!=null&&destination=="settings" && (!stageVisit || stageCover.value >= 1f)) {
                                    pending.pageDrawn(original,presented,pageNavigations[shown.id]?:"") { completion ->
                                        web.post { if(settingsDrawHandoff===pending){completion();if(pending.finished){settingsDrawHandoff=null;navigationTrace("stage-settings-drawn")}} }
                                    }
                                }
                            }
                        CompositionLocalProvider(LocalNativePageBottomPx provides pageBottomPx,
                            LocalGlobalSettingsModalHostActive provides true,
                            LocalSettingsTraceIdentity provides SettingsTraceIdentity(destination,shown.session,shown.key,navigation,isCurrent&&!settingsMoving&&!pendingStageEntry&&destination=="settings")) {
                        if (shown.id == "settings" && shown.enabled && shown.key == "settings:index") {
                            retainedSettingsRoot = shown
                        }
                        val padSettingsDual = LocalPadWindow.current.settingsDualPane
                        if (padSettingsDual && shown.id == "settings" && (shown.document != null || shown.key.startsWith("settings:rear:")) && !shown.isFullscreenSettingsEditor()) {
                            lastSettingsDetailPage = shown
                            if (splitLyricsMode == null) {
                                val inferred = inferredSettingsAction(shown.key)
                                if (!inferred.isNullOrBlank()) {
                                    if (pendingSplitSettingsAction == null || pendingSplitSettingsAction == inferred) {
                                        pendingSplitSettingsAction = null
                                        activeSettingsAction = inferred
                                        settingsPrefs.edit().putString("last_split_action", inferred).apply()
                                    }
                                }
                            }
                        }
                        val effectiveSettingsPage = if (
                            padSettingsDual &&
                            shown.id == "settings" &&
                            shown.document == null &&
                            !shown.key.startsWith("settings:rear:") &&
                            shown.key == "settings:index" &&
                            splitLyricsMode == null &&
                            lastSettingsDetailPage != null
                        ) {
                            lastSettingsDetailPage!!
                        } else {
                            shown
                        }
                        val liveSettingsRoot = pages["settings"]
                        val isLiveSettingsIndexReady = destination == "settings" &&
                            active &&
                            !pendingStageEntry &&
                            shown.id == "settings" &&
                            shown.document == null &&
                            !shown.key.startsWith("settings:rear:") &&
                            shown.key == "settings:index" &&
                            liveSettingsRoot?.session == shown.session &&
                            pageNavigations["settings"] == navigation
                        LaunchedEffect(destination, isLiveSettingsIndexReady, shown.session, padSettingsDual) {
                            if (destination != "settings" || !padSettingsDual) {
                                if (destination != "settings") {
                                    autoOpenedSettingsVisit = false
                                    pendingSplitSettingsAction = null
                                }
                                return@LaunchedEffect
                            }
                            if (isLiveSettingsIndexReady && splitLyricsMode == null && !autoOpenedSettingsVisit && pendingSplitSettingsAction == null) {
                                autoOpenedSettingsVisit = true
                                val rearSupported = io.github.huleixin.tingyu.RearLyricsCoordinator.hasRearDisplayHardware(web.context)
                                val availableActions = filterSettingsSectionsForDevice(shown.sections, tablet = true, rearHardwareSupported = rearSupported)
                                    .flatMap { it.items }
                                    .filter { it.action.isNotBlank() && !it.action.startsWith("support:") && !it.disabled }
                                    .map { it.action }
                                val targetAction = "catalog:open:playback-queue".takeIf { it in availableActions }
                                    ?: "settings:accounts".takeIf { it in availableActions }
                                    ?: availableActions.firstOrNull()
                                if (!targetAction.isNullOrBlank()) {
                                    pendingSplitSettingsAction = targetAction
                                    activeSettingsAction = targetAction
                                    settingsPrefs.edit().putString("last_split_action", targetAction).apply()
                                    if (targetAction == "lyrics:desktop" || targetAction == "lyrics:bluetooth") {
                                        splitLyricsMode = if (targetAction == "lyrics:bluetooth") "bluetooth" else "desktop"
                                    } else {
                                        pageListener?.onAction("settings", shown.session, shown.key, "__splitSelect", targetAction, 0.0)
                                    }
                                }
                            }
                        }
                        io.github.huleixin.tingyu.chrome.CommittedBackHandler(
                            enabled = padSettingsDual && destination == "settings" && splitLyricsMode != null && nativeSettings == null && !webOverlay
                        ) {
                            val current = pages["settings"] ?: shown
                            splitLyricsMode = null
                            pageListener?.onAction(current.id, current.session, current.key, "close", "", 0.0)
                        }
                        val fallbackSettingsRoot = if (!padSettingsDual) null else (retainedSettingsRoot?.takeIf { it.enabled }
                            ?: cache.page("settings", width, height, safeTop).takeIf { it.sections.isNotEmpty() })
                            ?.settingsViewport(width,height,safeTop,safeBottom)
                        NativePageView(
                            effectiveSettingsPage,
                            placement,
                            scale,
                            libraryPage=shownLibrary,
                            libraryAction={action,text,value->
                                val library=pages["home"]
                                if(active&&!pendingStageEntry&&destination=="collection"&&selectedTab==1&&library?.enabled==true&&shownLibrary!=null&&pageInteractionIsCurrent(library,shownLibrary)&&pageNavigations["home"]==navigation)
                                    pageListener?.onAction("home",library.session,library.key,action,text,value)
                            },
                            settingsRootPage = fallbackSettingsRoot,
                            settingsActiveAction = activeSettingsAction,
                            splitLyricsMode = splitLyricsMode,
                            onCloseSplitLyrics = {
                                val current = pages["settings"] ?: shown
                                splitLyricsMode = null
                                pageListener?.onAction(current.id, current.session, current.key, "close", "", 0.0)
                            },
                            onSettingsSelect = { itemAction, _, _ ->
                                if (itemAction.startsWith("support:")) {
                                    val root = retainedSettingsRoot ?: fallbackSettingsRoot ?: pages[shown.id]
                                    supportCopyJson = root?.sections?.firstOrNull { it.id == "support" }?.text
                                    showNativeSettings(NativeSettingsDestination(itemAction.removePrefix("support:"), supportCopyJson))
                                } else if (itemAction == "lyrics:desktop" || itemAction == "lyrics:bluetooth") {
                                    val mode = if (itemAction == "lyrics:bluetooth") "bluetooth" else "desktop"
                                    pendingSplitSettingsAction = null
                                    splitLyricsMode = mode
                                    activeSettingsAction = itemAction
                                    settingsPrefs.edit().putString("last_split_action", itemAction).apply()
                                } else if (itemAction.isNotBlank()) {
                                    pendingSplitSettingsAction = itemAction
                                    splitLyricsMode = null
                                    activeSettingsAction = itemAction
                                    settingsPrefs.edit().putString("last_split_action", itemAction).apply()
                                    val current = pages[shown.id] ?: shown
                                    pageListener?.onAction("settings", current.session, current.key, "__splitSelect", itemAction, 0.0)
                                }
                            },
                        ){action,text,value->
                            if(nativeSettings!=null)return@NativePageView
                            val current=pages[shown.id]
                            val reason=when {
                                !active->"host-inactive"
                                pendingStageEntry->"stage-entry-pending"
                                destination!=shown.id->"route-mismatch"
                                presented?.key!=shown.key->"presentation-mismatch"
                                current==null->"retired-session"
                                !pageInteractionIsCurrent(current,shown)->pageInteractionRejection(current,shown)
                                pageNavigations[shown.id]!=navigation->"navigation-mismatch"
                                else->""
                            }
                            settingsTrace("page-action","route" to destination,"control" to action,"key" to shown.key,"session" to shown.session,"currentKey" to current?.key,"currentSession" to current?.session,"navigation" to navigation,"reason" to reason)
                            if(reason.isNotEmpty()){
                                if(destination==shown.id)pageListener?.onAction(shown.id,shown.session,shown.key,"__refresh",reason,0.0)
                                return@NativePageView
                            }
                            coverSelection.acceptAction(shownRoute,action)
                            if(action=="catalog:announcements"){
                                io.github.huleixin.tingyu.update.UpdateManager.getAnnouncementManager(web.context).openCenter()
                                return@NativePageView
                            }
                            if(action=="catalog:usbAudio" || action=="usb:audio"){
                                openUsbAudioSettings()
                                return@NativePageView
                            }
                            if(action=="catalog:entitlements"){
                                openEntitlementsSettings()
                                return@NativePageView
                            }
                            // Support sheets are fully native: intercept before the JS action bus.
                            if(action.startsWith("support:")){
                                supportCopyJson=pages[shown.id]?.sections?.firstOrNull{it.id=="support"}?.text
                                showNativeSettings(NativeSettingsDestination(action.removePrefix("support:"),supportCopyJson));return@NativePageView
                            }
                            pageListener?.onAction(shown.id,shown.session,shown.key,action,text,value)
                        }
                        }
                    }
                }
                }
                }
            }
            } // keyed settings frame
            } } } } } // Shared route scope and per-route cover identity.
            if(firstHomeFrame&&destination=="home"&&!webOverlay) {
                LaunchedEffect(Unit){withFrameNanos{NavigationTiming.mark("cached-shell-frame-boundary")}}
            }
            // 输入法弹出时窗口会 resize（adjustResize），Compose 根高度随之变小 —— 底栏如果
            // 还按"根高度 - 底栏高"定位，就会被顶到键盘上方（68591/68593 黄框）。这里把
            // 键盘高度补回"虚拟屏高"，让迷你条/导航栏继续以**物理屏幕底边**为基准：
            // 键盘升起时它们跟着下沉、被键盘盖住（需求允许"自然覆盖"），收起后原位回来。
            // 只作用于 nav/mini，不碰舞台控制条，也不改全局播放器位置规则。
            // 免form小窗/分屏修复（录屏 68720）：窗口不贴物理屏幕底边时，「屏幕-窗口」差值
            // 是桌面或其它窗口的高度，会被误当键盘把底栏推出窗外裁掉（内容正常、双栏消失）。
            // 因此只有窗口底边贴着屏幕底边（全屏/底部半屏）才允许这个兜底；真实 IME 高度优先。
            // 一个 id 只画一次（2026-11-07 首页底部闪烁专项）。
            //
            // 旧实现是**两处调用点**：缓存 seed 一处、live 包一处，交接时 Compose 拆掉一棵、
            // 另建一棵 —— 玻璃的 backdrop/lens 图层、文字排版、进度环全部重新分配。真机上
            // 「页面已经上屏、底栏闪一下 / 重复出现一下」就是这次重建，而 nav 与 mini 又是
            // 分别交接的（mini 在播放恢复完成前被 hold 住），所以底部会连着闪两次。
            //
            // 现在 seed 只是「这一路 live 还没到」时喂给同一个节点的数据：节点、key、几何
            // 全部共用，live 到达只是换数据，没有第二次挂载。
            // 进入设置只让迷你条淡出、导航条原位不动（需求 4.2）。
            // 做法：mini 消失后保留它上一帧的数据 170ms 只做透明度收尾；位置仍由
            // chromeFooterRect 算，所以不会上下跳；节点不重建，玻璃图层也不重分配。
            // 只在 settings 生效 —— 舞台/详情/启动期完全走原来的路径，不碰既有的闪烁修复。
            val resolvedNavSelection = NativeFooterLayout.navSelection(
                destination = footerDestination,
                browsingRoute = browsingRoute,
                primaryTab = lastPrimaryTab,
                selectedTab = pendingSettingsTab ?: selectedTab,
                startupSelected = startupSelected,
            )
            val effectiveNavSelection = if (dockUnderlay) 3 else if (rootReveal) layers.navSelection(resolvedNavSelection) else if (enteringSettingsForeground) {
                when {
                    segFromKey == "library" -> 1
                    segFromKey == "search" -> 2
                    segFromKey == "settings:index" -> 3
                    else -> 0
                }
            } else resolvedNavSelection
            if (guiyuDock && (guiyuPanelVisible || enteringSettingsForeground && (segFromHasNav || segFromHasMini)) && !footerHiddenForIme) {
                GuiyuDockSurface(backdrop, Modifier.zIndex(2f)
                    .offset { IntOffset(0, guiyuPanelRect().top.dp.roundToPx()) }
                    .layout { measurable, constraints ->
                        val panel = guiyuPanelRect()
                        val panelHeight = panel.height.dp.roundToPx().coerceIn(0, constraints.maxHeight)
                        val child = measurable.measure(Constraints.fixed(constraints.maxWidth, panelHeight))
                        layout(child.width, child.height) { child.place(0, 0) }
                    }
                    .settingsRevealClip(
                        active = compactSettingsLayer,
                        slide = if (innerMotion) layers.reveal else foregroundSettingsSlide,
                        mirror = innerMotion,
                        unboundSlide = if (enteringSettingsForeground) 1f else 0f,
                        screenWidthDp = width,
                    )
                    .graphicsLayer {
                        if (dockUnderlay) translationX = dockParentX()
                        alpha = guiyuPanelOpacity()
                    },
                    clocks["mini"].takeIf { miniMountAllowed }, miniMountAllowed && (miniTarget || miniPhase.value != FooterPresencePhase.HIDDEN || enteringSettingsForeground && segFromHasMini),
                    { guiyuPlayerProgress() }, { guiyuMiniOpacity() })
            }
            val liveById = visible.associateBy { it.id }.toMutableMap()
            // Read both attached nodes on the same click. Layer translations need not trigger layout.
            val miniNodes = remember(width,height) { arrayOfNulls<androidx.compose.ui.layout.LayoutCoordinates>(2) }
            for(id in listOf("nav","mini","stage")) key(id) {
                val live = liveById[id]?.takeUnless { id == "mini" && !miniEligible }
                val seeded = remember("seed",id,live,phoneIsland,width,height,safeBottom,safeTop,effectiveNavSelection,firstHomeFrame,destination,webOverlay,collectionDetail) {
                    if(live!=null || id=="mini" && phoneIsland) null
                    else if(ChromeBootSeed.shouldSeed(id,destination,firstHomeFrame,webOverlay,liveChrome) &&
                        NativeFooterLayout.visible(id,destination,collectionDetail,width,settingsRoot=settingsRoot))
                        cache.chrome(id,width,height,safeBottom,safeTop).let{if(id=="nav")it.copy(selected=effectiveNavSelection)else it}
                    else null
                }
                val miniStageVisible by remember(miniStageOpacity) { derivedStateOf { miniStageOpacity.value > .001f } }
                val retainFooter = when(id) {
                    "nav" -> islandTransfer || navTarget || navPhase.value != FooterPresencePhase.HIDDEN || rootReveal || (enteringSettingsForeground && segFromHasNav)
                    "mini" -> islandTransfer || playerPanel.dragging ||
                        (enteringSettingsForeground && segFromHasMini) ||
                        (miniTarget || miniPhase.value != FooterPresencePhase.HIDDEN || miniVisibleDuringWebExit || directStage && miniStageVisible) &&
                        (minimalBase || destination != "stage" || miniStageVisible || stageExit.active || playerEntering)
                    else -> false
                }
                // 两路数据里最多只有一个存在：live 优先，缺席时才用 seed；都没有就不画。
                // Keep the pointer owner alive until an expansion drag releases or cancels.
                val original = if (playerVisit && id != "stage" && !settingsRoot) null
                    else if (id == "nav" && dockPhase == SettingsDockPhase.Covered) null
                    else if (id == "mini" && phoneIsland && (!retainFooter || !miniEligible && miniPhase.value == FooterPresencePhase.HIDDEN)) null
                else if (id == "mini" && !miniMountAllowed && !playerPanel.dragging) null
                    else live ?: seeded ?: if(retainFooter) (retainedFooter[id] ?: if(id=="nav")lastSettingsNav else null) else null
                if (original != null) {
                if(id=="nav"&&live!=null)SideEffect{lastSettingsNav=live;retainedFooter["nav"]=live}
                if(id=="mini"&&live!=null)SideEffect{retainedFooter["mini"]=live}
                val navSelection = effectiveNavSelection
                val surface = original.interfacePaint(palette)
                    .let {
                        if (id != "nav") it else it.copy(
                            vertical = width >= 840f,
                            selected = navSelection,
                            // A covered root still paints its selected tab. Input is gated separately below.
                            disabled = !dockUnderlay && (innerMotion || NativeFooterLayout.imeHides(id,width,footerHiddenForIme) ||
                                live != null && it.disabled || (footerDestination == "settings" && !settingsRoot &&
                                width < 840f && !enteringSettingsForeground))
                        )
                    }
                // seed 与 live 共用同一个定位入口，而且**只在 dp 空间里算一次**：JS 的 innerWidth
                // 是整数（375），真实 dp 宽是 375.38，走 CSS px × scale 会让交接时整条底栏
                // 上台 0.8dp（23:02 报告实测）。现在两路只有 density 一个比例，矩形逐位相同。
                val rect=when {
                    guiyuDock && id=="nav" -> GuiyuDockLayout.navigationRect(width, height, safeBottom, 1f)
                    guiyuDock && id=="mini" -> GuiyuDockLayout.movingPlayerRect(guiyuPanelRect(nav = 0f), guiyuPlayerProgress())
                    else -> chromeFooterRect(id,width,height,safeTop,safeBottom,density.density,keyboardPx,footerDetail,sideInset)
                }
                // 首帧诊断：底栏第一次以 seed / live 身份落地时的几何与可见性。
                LaunchedEffect(id,live==null,surface.session){StartupTrace.detail(if(live==null)"footer-seed-frame" else "footer-live-frame"){
                    put("id",id);put("session",surface.session);put("top",rect.top);put("height",rect.height)
                    put("alpha",rect.alpha);put("safeBottom",safeBottom);put("root",width.toString()+"x"+height)
                }}
                val y=rect.top
                // 初始挂载不做位移动画：首帧还没「落地」时的安全区/尺寸修正如果走 spring，
                // 屏幕上就是底栏从错误位置滑到正确位置（用户看到的就是底部闪一下/错位）。
                // 落地后（一帧之后）恢复原来的 spring，正常页面切换的手感不变。
                var settled by remember(id){mutableStateOf(false)}
                LaunchedEffect(id){withFrameNanos{};settled=true}
                // 键盘升起/收起时直接吸附：底栏是按「虚拟整屏」定位的，走 spring 会看到
                // 一条从原位滑到键盘下面（或滑回来）的补间，而需求要的是"原位不动、被键盘盖住"。
                val animatedY = if (guiyuDock && id != "stage") null else
                    animateFloatAsState(y,if(id=="stage"||keyboardPx>0f||!focused||!active||surface.reducedMotion||reducedMotion||!settled)snap()else spring(dampingRatio=NativeMotionPolicy.Damping,stiffness=NativeMotionPolicy.Stiffness),label="native-chrome-y")
                fun placedY() = when {
                    guiyuDock && id == "nav" -> GuiyuDockLayout.navigationRect(width, height, safeBottom, guiyuNavProgress()).top
                    guiyuDock && id == "mini" -> guiyuPanelRect().top + GuiyuDockLayout.PlayerTopPaddingDp
                    else -> animatedY?.value ?: y
                }
                val layerMini = phoneIsland && id == "mini"
                val placement = Modifier.zIndex(2f)
                    .offset { IntOffset(rect.left.dp.roundToPx(), (if (layerMini) y else placedY()).dp.roundToPx()) }
                    .size(rect.width.dp,rect.height.dp)
                    .then(
                        if (id != "stage") Modifier.settingsRevealClip(
                            active = compactSettingsLayer,
                            slide = if (innerMotion) layers.reveal else foregroundSettingsSlide,
                            mirror = innerMotion,
                            unboundSlide = if (enteringSettingsForeground) 1f else 0f,
                            screenWidthDp = width,
                            leftDp = rect.left,
                        ) else Modifier
                    )
                    .footerLayer(phoneIsland && id == "nav") {
                        if (id == "nav" && dockUnderlay) translationX = dockParentX()
                        val sp = stagePresenceState.value
                        if(id=="stage" && !nativeDetour)translationY=8f*density.density*(1f-sp)
                        alpha = when {
                            NativeFooterLayout.imeHides(id,width,footerHiddenForIme) -> 0f
                            id=="mini" -> if (miniMounted) rect.alpha * miniPaintOpacity() else 0f
                            id=="nav" -> rect.alpha * if (guiyuDock) guiyuNavProgress() else if (navStageHandoff && !minimalBase) 1f else navVisualPresence()
                            id=="stage" -> rect.alpha * sp
                            else -> rect.alpha
                        }
                        if(id=="nav" && !guiyuDock) {
                            val presence = if (navStageHandoff && !minimalBase) 1f else navVisualPresence()
                            translationY = with(density) { (NativeFooterLayout.NavSlideOffsetDp * (1f - presence)).dp.toPx() }
                            val navScale = 0.96f + 0.04f * presence
                            scaleX = navScale; scaleY = navScale
                        } else if(id=="mini" && !guiyuDock && destination != "stage" && !pendingStageEntry && !stageExit.active && !miniStageHandoff) {
                            val miniSlidePresence = if (settingsTab || !miniEligible || enteringSettingsForeground || exitingSettingsForeground) miniVisualPresence() else pullMiniPresence()
                            translationY = with(density) { (NativeFooterLayout.MiniSlideOffsetDp * (1f - miniSlidePresence)).dp.toPx() }
                        }
                        // Keep the layout at its target and apply the spring in physical subpixels.
                        if (layerMini) translationY += placedY() * density.density - y.dp.roundToPx()
                    }
                    val actions: (String,Double)->Unit = actions@ { action,value ->
                        if (layerMini && (acceptedMiniKey.isBlank() || acceptedMiniKey != surface.trackKey)) return@actions
                        if ((id == "nav" || id == "mini") && (webOverlay || panelHost.isPresent)) return@actions
                        if(settingsHandoff!=null||nativeSettingsLayerHeld||compactSettingsLayer)return@actions
                        if(id=="stage"&&(surface.controlsHidden || stageVisit))return@actions
                        if (directStage && id == "stage" && (stageExit.active || stageControls(playerReveal.value) <= 0f)) return@actions
                        if(NativeFooterLayout.imeHides(id,width,footerHiddenForIme))return@actions
                        if(id=="nav"&&footerDestination=="settings"&&!settingsRoot&&width<840f)return@actions
                        if(id=="nav"&&(!navTarget||navVisualPresence()<0.85f))return@actions
                        if(id=="mini"&&(!miniTarget||miniPresence.value<0.85f||destination=="stage"||pendingStageEntry||stageExit.active))return@actions
                        val activeLive = live ?: surfaces[id]?.takeIf { it.enabled }
                        // seed 不是 live 控制条：只接受启动期导航，
                        // 缓存快照绝不触发业务命令（其余一律丢弃）。
                        if (activeLive == null) {
                            if(action=="interactionStart")NavigationTiming.markGesture("startup-nav-press",-1.0)
                            else if(action=="interactionEnd")NavigationTiming.markGesture("startup-nav-release",-1.0)
                            else if(id=="nav"&&action=="navigate"&&active&&startupNavigation.request(value.toInt())){
                                navigationActionSerial++;startupSelected=value.toInt();NavigationTiming.mark("startup-navigation-requested")
                                startupToast?.cancel();startupToast=android.widget.Toast.makeText(web.context,"正在准备${listOf("推荐","资料库","搜索","设置")[value.toInt()]}，就绪后自动打开",android.widget.Toast.LENGTH_SHORT).also{it.show()}
                            }
                            return@actions
                        }
                        val entering = id == "mini" && action == "openStage"
                        if (entering && (surface.disabled || surfaces[id]?.disabled != false ||
                            surface.trackKey.isBlank() || surfaces[id]?.trackKey != surface.trackKey)) return@actions
                        if (active && surfaces[surface.id]?.enabled==true && surfaces[surface.id]?.session == surface.session && (action !in setOf("next","previous","toggle","seek","padLike","stageLike") || surfaces[surface.id]?.trackKey == surface.trackKey)) {
                            if(action=="navigate"||action=="openStage"||action=="queue"||action=="quality")sleepMenuOpen=false
                            if(surface.id=="mini"&&action=="padLike"){toolActions.send("padLike",0.0);return@actions}
                            if(surface.id=="mini"&&action=="seek"){
                                toolActions.send("padSeek",value);return@actions
                            }
                            // Dismiss home chrome on the UI thread before the JS route transition starts.
                            if (entering) {
                                guiyuStageAnchor = if (guiyuDock) guiyuNavProgress() else null
                                // Layer translations do not guarantee a new onGloballyPositioned callback.
                                val top = placedY() + if (layerMini)
                                    NativeFooterLayout.MiniSlideOffsetDp * (1f - miniVisualPresence()) else 0f
                                val topPx = top * density.density
                                fun measured(index: Int) = miniNodes[index]?.takeIf { it.isAttached }
                                    ?.boundsInRoot()?.takeIf { it.width > 0f && it.height > 0f }
                                val measuredBar = if (layerMini) measured(0) else null
                                val measuredCover = if (layerMini) measured(1) else null
                                playerPanelOrigin = measuredBar ?: lastMiniPanelBounds ?: androidx.compose.ui.geometry.Rect(
                                    rect.left * density.density, topPx, (rect.left + rect.width) * density.density,
                                    (top + rect.height) * density.density,
                                )
                                val coverTop = top + if (layerMini) 4.5f else 9f
                                playerOrigin = measuredCover ?: miniCoverBounds ?: androidx.compose.ui.geometry.Rect(
                                    (rect.left + 16f) * density.density, coverTop * density.density,
                                    (rect.left + 50f) * density.density, (coverTop + 34f) * density.density)
                                pendingStageEntry=true
                                playerCollapseSettled = false
                                playerArtwork.clear()
                                playerPanel.prepareEntry()
                                val request=++stageEntryRequest
                                if (playerPresentation == "stage") {
                                    directWave = StageWaveVisit(request, surface.session, surface.trackKey, web.width, web.height)
                                }
                                miniEntry = MiniEntry(surface.session,surface.trackKey) {
                                    playerPanel.reset()
                                    playerOrigin=null
                                    playerPanelOrigin=null
                                    guiyuStageAnchor=null
                                }
                                web.postDelayed({cancelMiniEntry(surface.session,request)},900)
                                try {
                                    listener.onAction(id,surface.session,action,request.toDouble())
                                } catch (error:Exception) {
                                    cancelMiniEntry(surface.session,request)
                                    android.util.Log.w("TingyuNavigation","Mini entry dispatch failed",error)
                                }
                                return@actions
                            }
                            if(surface.id=="nav"&&action=="navigate"){
                                selectPrimary(value.toInt().coerceIn(0,3))
                            }
                            listener.onAction(surface.id,surface.session,action,value)
                        }
                    }
                    val measuredPlacement = if (id == "mini" && miniEligible && !stageRoute) placement.onGloballyPositioned {
                        miniNodes[0] = it
                        val topLeft = it.localToRoot(androidx.compose.ui.geometry.Offset.Zero)
                        lastMiniPanelBounds = androidx.compose.ui.geometry.Rect(topLeft,
                            androidx.compose.ui.geometry.Size(it.size.width.toFloat(), it.size.height.toFloat()))
                    } else placement
                    val dockInputBlocked = id == "nav" && dockPhase?.interactive == false
                    val miniInputBlocked = layerMini && (!miniEligible || !miniTarget && !playerPanel.dragging && !pendingStageEntry)
                    val interactivePlacement = if (dockInputBlocked || miniInputBlocked || id == "mini" && directStage)
                        measuredPlacement.clearAndSetSemantics {}
                        else measuredPlacement.chromeInteraction(actions)
                    when(id) {
                        "nav" -> ChromeNavigation(surface,backdrop,interactivePlacement,
                            dockStyle=dockStyle,
                            navigationEnabled=navTarget && !dockInputBlocked && !webOverlay && !panelHost.isPresent,
                            safeBottom=safeBottom.dp,
                            action=actions)
                        "mini" -> ChromeMiniPlayer(surface,if(live==null)null else clocks[id],backdrop,interactivePlacement,
                            minimal=minimal,
                            onExpandDragStart=dragStart@{
                                if (webOverlay || panelHost.isPresent) return@dragStart
                                val fromMini=destination!="stage"&&!pendingStageEntry
                                if(fromMini) {
                                    actions("openStage",0.0)
                                    if (!pendingStageEntry) return@dragStart
                                }
                                if(playerPanel.initialized)playerPanel.beginDrag(if(fromMini)0f else null)
                            },
                            onExpandDrag = { delta ->
                                if (playerPanel.dragging) {
                                    val travel = playerPanelOrigin?.top?.takeIf { it > 0f } ?: height * density.density * .86f
                                    playerPanel.dragBy(delta, travel)
                                }
                            },
                            onExpandDragEnd={velocity,canceled->if(playerPanel.dragging)playerPanel.release(velocity,canceled,motionReduced)},
                            onCoverPositioned={ if (miniEligible && !stageRoute) miniNodes[1] = it },
                            onCoverBounds={ if (miniEligible && !stageRoute && it.width > 0f) miniCoverBounds = it },
                            inputEnabled=!miniInputBlocked,
                            dockStyle=dockStyle,
                            embedded=guiyuDock,
                            action=actions)
                        "stage" -> if(stageShownActive && !(stageVisit && stageCovered)) {
                            val chromeTransform=if (stageVisit) Modifier.stageSettingsParent(stageCover).clearAndSetSemantics {}
                                else if (directStage && (playerEntering || stageExit.active)) Modifier.clearAndSetSemantics {}
                                else if(nativeDetour || directStage)Modifier else if(webMorph!=null)Modifier.minimalSection("controls", webMorph)
                                else Modifier.liquidPlayer(playerOrigin,playerEntry,stageExit,exitProgress,handoffAlpha=guiyuDock)
                            val stageProgress = when {
                                stageVisit -> null
                                directStage -> playerReveal
                                nativeDetour -> detourProgress
                                else -> null
                            }
                            Box(Modifier.fillMaxSize().zIndex(2.6f).then(chromeTransform)){
                                if(surface.labels["nativeHeader"]=="1"){
                                    val art by minimal.artwork.collectAsState()
                                    StageHeader(surface,art,safeTop,rect.width,stageProgress,
                                        stagePresenceState,nativeDetour && minimalCurrentPage==1 && width<height,actions)
                                }
                                Box(Modifier.fillMaxSize().graphicsLayer { alpha=stageProgress?.let { stageControls(it.value) } ?: 1f }){
                                    ChromeStagePlayer(surface,clocks[id],stageBackdrop,interactivePlacement,actions)
                                }
                            }
                        }
                    }
                }
            }
            val islandBar = if (islandTransfer && miniEligible) retainedFooter["mini"]?.takeIf {
                it.trackKey == acceptedMiniKey && !it.disabled
            } else null
            val origin = minimalMorph?.panel ?: immersiveMorph.panel
            val transfer = if (islandBar != null && origin != null && !origin.isEmpty) {
                val clock = clocks["mini"]
                remember(islandBar, origin, width, height, density, minimalMorph, immersiveMorph, backdrop, palette, clock) {
                    val canvas = androidx.compose.ui.geometry.Size(width * density.density, height * density.density)
                    IslandTransfer(origin, canvas, {
                        minimalMorph?.panelBounds(canvas) ?: immersiveMorph.panelBounds(canvas)
                    }, islandBar.interfacePaint(palette), clock, backdrop, minimal)
                }
            } else null
            CompositionLocalProvider(LocalIslandTransfer provides transfer) {
                ScenePlayerAndOverlays(
                    settingsCover = if (minimalVisit) stageCover else null,
                    webStageSettingsParent = stageVisit,
                    width = width,
                    height = height,
                    safeTop = safeTop,
                    safeBottom = safeBottom,
                    deps = deps,
                )
            }
    }

    @Composable
    private fun ScenePlayerAndOverlays(
        settingsCover: State<Float>?,
        webStageSettingsParent: Boolean,
        width: Float,
        height: Float,
        safeTop: Float,
        safeBottom: Float,
        deps: SceneRootBindings,
    ) {
        val density = LocalDensity.current
        val activity = deps.activity
        val interfaceLight = deps.interfaceLight
        val motionReduced = deps.motionReduced
        val playerArtwork = deps.playerArtwork
        val sleepUi = deps.sleepUi
        val playerStyle = deps.playerStyle
        val immersiveStyle = deps.immersiveStyle
        val playerPanel = deps.playerPanel
        val exitProgress = deps.exitProgress
        val playerHost = deps.playerHost
        val queueState = deps.queueState
        val stageAboveMinimal = deps.stageAboveMinimal
        val minimalBase = deps.minimalBase
        val playerEntry = deps.playerEntry
        val nativePanelOrigin = deps.nativePanelOrigin
        val minimalMorph = deps.minimalMorph
        val minimalOwns = deps.minimalOwns
        val page = deps.page
        val announcementMgr = deps.announcementMgr
        val onAnnouncementRoute = deps.onAnnouncementRoute
        val playerOrigin = deps.playerOriginState.value
        val playerReveal = deps.playerReveal
        val retainedPlayerDetail = playerDetailSession.isNotEmpty() && playerDetailSession == playerSession &&
            playerPresentation == "minimal" && minimalPlayerEnabled() && deps.minimalBound
        val detailRevealingPlayer = retainedPlayerDetail &&
            (destination == "stage" || destination == "collection" && collectionOrigin == "player") &&
            deps.stageRoute
        // 极简播放页：整页原生绘制，压在 WebView 之上。
            // 进场是从迷你播放器位置升起来（420ms）—— 与原页面同一组曲线。
            // 退场分两种（见 MinimalPlayerExitPolicy）：
            //   · 去集合页：不自演退场，原地保持不透明并退到新页面**下面**，让页面压上来盖住；
            //     任何"淡出/滑走"都会把 WebView 里还没换掉的另一份播放页透出来（真机 3~4 层叠影）。
            //   · 其余路由：维持原来的下滑 + 淡出，因为底下露出来的就是目标页本身。
            // 例外：从设置页回到极简页不重放入场动画 —— 用户没有离开播放器，只是去设了个开关。
            // 退场那 280ms（stageExit）里 destination 仍是 stage、minimalOwns 已为 false：
            // 此刻若把播放页摘掉，等路由提交回集合页 minimalCoverHold 会把它**重新入场**，
            // 真机上就是"按返回回到歌单 → 又弹回极简歌词页 → 再跳回歌单"。
            // 用不含退场判定的 minimalBase 继续举着它（此时 zIndex 在页面之下，被页面整块盖住），
            // 就没有第二次入场；桥没握上手时 minimalBase 也是 false，不会凭空冒出一个空播放页。
            // In-flight collapse can be reversed in the area where the mini player lands.
            val canReopen by remember(playerPanel) { derivedStateOf {
                stageExit.active && stageExit.minimal && !stageExit.completed && playerPanel.progress < .30f
            } }
            val reopenBounds = nativePanelOrigin
            if (canReopen && reopenBounds != null) {
                Box(Modifier.zIndex(3.1f)
                    .offset { IntOffset(reopenBounds.left.roundToInt(), reopenBounds.top.roundToInt()) }
                    .size(with(density) { reopenBounds.width.toDp() }, with(density) { reopenBounds.height.toDp() })
                    .clickable(indication = null, interactionSource = null, onClickLabel = "展开播放页") {
                        if (stageExit.active && !stageExit.completed) {
                            stageExit.cancel()
                            playerCollapseSettled = false
                            playerPanel.open(motionReduced)
                        }
                    })
            }
            val retainedPlayerDetour = retainedPlayerDetail && destination=="collection"&&collectionOrigin=="player"
            val playerShown = settingsCover != null || minimalBase || minimalCoverHold || retainedPlayerDetour
            val playerZ = when {
                settingsCover != null -> 2f // Below the settings slot and its input shield, above the browsing source.
                webStageSettingsParent -> .5f // This is only the ambience below the Web stage.
                minimalBase&&!stageAboveMinimal&&!detailRevealingPlayer&&!(returningFromSettings&&!stageVisible) -> 3f
                else -> 0.5f
            }
            val covered by remember(settingsCover) { derivedStateOf { settingsCover != null && settingsCover.value >= 1f } }
            val parentMotion = if (settingsCover == null) Modifier else Modifier
                .stageSettingsParent(settingsCover)
                .drawWithContent { if (!covered) drawContent() }
                .clearAndSetSemantics {}
            AnimatedVisibility(
                visible = playerShown,
                // 入场只滑不淡：这一页不透明，淡入会强制一整屏离屏图层。
                // 360ms（320~380ms 目标带），入场是页面唯一的一套上滑 ——
                // WebView 侧的同名位移已在 composeOwnsMinimalEntry 里关掉。
                enter = EnterTransition.None, // The retained canvas is revealed by liquidPlayer below.
                // The panel already animated to the mini endpoint. Do not run a second
                // slide/fade when the route commits; that was the visible double exit.
                exit = when (MinimalPlayerExitPolicy.exit(destination, page != null,
                    minimalCollapseCommitted || playerCollapseSettled)) {
                    MinimalPlayerExitPolicy.Exit.NONE -> ExitTransition.None
                    MinimalPlayerExitPolicy.Exit.SLIDE_AND_FADE -> slideOutVertically(
                        animationSpec = tween(TingYuMotion.MinimalExitMs, easing = TingYuMotion.StageExit),
                        targetOffsetY = { it },
                    ) + fadeOut(tween(TingYuMotion.MinimalFadeMs))
                },
                modifier = Modifier.fillMaxSize().zIndex(playerZ).then(parentMotion).then(if(immersiveStyle)Modifier else if(minimalMorph!=null)Modifier.minimalPlayerContainer(minimalMorph) else Modifier.liquidPlayer(playerOrigin,playerEntry,stageExit,exitProgress)),
            ) {
                // The Web stage owns settings motion. The stage -> settings route
                // commit disables normal detour motion; that must not restore the
                // retained cover artwork through a transparent lyric surface.
                val progress = settingsDetourContinuity(webStageSettingsParent, deps.nativeDetour, deps.detourProgress)
                val sourceVisible by remember(progress){derivedStateOf { progress == null || progress.value < .9999f }}
                MinimalPlayerSurface(
                    runtime = minimal,
                    continuity = progress,
                    active = active && focused && !webStageSettingsParent && (if (settingsCover != null) !covered && !webOverlay
                        else minimalOwns || deps.nativeDetour && sourceVisible && !stageExit.active),
                    playerStyle = playerStyle,
                    onOpenStyle = { playerStyles.open() },
                    commands = minimalCommands,
                    queueCommands = queueCommands,
                    queue = queueState,
                    onOpenQueue = { openNativeQueue() },
                    onOpenTools = { page -> openNativeTools(page) },
                    onOpenSleep = {
                        if (!openSleepTimer(minimalSleepAnchor))
                            android.widget.Toast.makeText(web.context, "原生定时面板暂不可用，请稍后重试", android.widget.Toast.LENGTH_SHORT).show()
                    },
                    onSleepAnchor = { minimalSleepAnchor = it },
                    sleepActive = sleepUi.snapshot.active,
                    sleepLabel = if (!sleepUi.snapshot.active) "定时关闭"
                        else if (sleepUi.snapshot.waiting) "本曲结束暂停，点击修改或取消"
                        else "定时已开启，点击修改或取消",
                    // 每次新会话都从封面页开始（resetToken 变了 pager 状态会重建）；
                    // 完整舞台往返 / 设置往返不换令牌，页面状态与进出动画保持原样。
                    initialPage = 0,
                    resetToken = minimalSessionToken,
                    coverStack = minimalCoverStack,
                    coverArtwork = minimalCoverArtwork,
                    onPageChanged = { page ->
                        minimalCurrentPage = page
                        if(minimalLastPage!=page){minimalLastPage=page;listener.onAction("minimal",minimal.session(),"pageChanged",page.toDouble())}
                    },
                    light = interfaceLight,
                    safeTop = safeTop,
                    safeBottom = safeBottom,
                    onCollapse = {
                        // Start the route exit immediately. Closing PlayerPanelState first
                        // created a second animation clock; the shell reached mini bounds,
                        // then stageExit started and made the lyrics / mini footer jump.
                        // stageExit now drives the shell, artwork, lyrics and both footers
                        // from its first frame. Gesture settling still uses PlayerPanelState.
                        minimalCommands.collapse()
                    },
                    onOpenStage = { minimalCommands.openStage() },
                    modifier = Modifier.fillMaxSize().onGloballyPositioned { playerArtwork.canvas(it) },
                )
            }
            // Direct visits keep the existing route Back handler. No minimal
            // destination or extra history entry is created to show the wave.
            directWave?.let { visit ->
                val panel = deps.playerPanelOriginState.value
                val routeReady = destination == "stage" && stageVisible && !webOverlay && !stageExit.active
                LaunchedEffect(visit, routeReady, visit.rendererCommitted) {
                    if (routeReady && visit.rendererCommitted && !visit.cancelled) {
                        prepareStageSurface(visit.request, false) { result ->
                            if (directWave === visit && !visit.cancelled) {
                            if (result.optBoolean("accepted")) visit.drawnAt = (System.nanoTime() - visit.start) / 1_000_000f
                            else visit.cancelled = true
                            }
                        }
                    }
                }
                if (panel != null && active && !webOverlay) {
                    StageWaveOverlay(visit, visit.request, routeReady && visit.drawnAt >= 0f, routeReady,
                        deps.motionReduced, ownsBack = false,
                        valid = {
                            !stageExit.active && (pendingStageEntry || destination == "stage") &&
                            visit.width == web.width && visit.height == web.height &&
                            surfaces["stage"]?.takeIf { it.enabled && destination == "stage" }
                                ?.trackKey?.takeIf { it.isNotBlank() }?.let { it == visit.track } != false
                        },
                        onCancel = { visit.cancelled = true },
                        onFinish = { if (directWave === visit) directWave = null },
                        modifier = Modifier.zIndex(5f).directStageShell(panel, playerReveal))
                } else LaunchedEffect(visit) { if (directWave === visit) directWave = null }
            }
            stageWave?.let { visit ->
                if (deps.nativeDetour && active && !stageExit.active) {
                    StageWaveOverlay(
                        visit, deps.playerHost.stageMotionToken, deps.playerHost.stageMotionDetour,
                        deps.stageAboveMinimal, deps.motionReduced,
                        valid = { visit.matches(visit.request, minimal.session(), minimal.state.value.playback.track.key,
                            web.width, web.height) },
                        onCancel = { cancelWave(visit) },
                        onFinish = { if (stageWave === visit) stageWave = null },
                        modifier = Modifier.zIndex(5f),
                    )
                } else LaunchedEffect(visit) {
                    cancelWave(visit)
                    if (stageWave === visit) stageWave = null
                }
            }
            // 页面进组合后还要等它压上来（PUSH 240ms）才摘播放页；页面迟迟不来就超时放手，
            // 让接下来的退场照常走 —— 宁可有一次普通动画，也不要一直把播放页当遮罩举着。
            LaunchedEffect(minimalCoverHold, page?.key, retainedPlayerDetour) {
                if (!minimalCoverHold) return@LaunchedEffect
                if(retainedPlayerDetour){minimalCoverHold=false;return@LaunchedEffect}
                delay(if (page == null) MinimalPlayerExitPolicy.HOLD_TIMEOUT_MS else MinimalPlayerExitPolicy.COVER_SETTLE_MS)
                minimalCoverHold = false
            }
            // Consume only this resume. A later visit to the full stage keeps its usual motion.
            LaunchedEffect(minimalOwns,minimalResumePending){if(minimalOwns&&minimalResumePending){withFrameNanos{};minimalResumePending=false}}
            // 新会话从封面开始后，把 JS 侧的页面记录同步成 0：否则它仍记着上次的歌词页，
            // 下次「设置 → 返回播放器」时 shell 包会把旧页带回来，和封面不一致。
            LaunchedEffect(minimalSessionToken){
                if(minimalSessionToken>0){
                    minimalLastPage=0
                    if(minimal.session().isNotEmpty())
                        listener.onAction("minimal",minimal.session(),"pageChanged",0.0)
                }
            }
            // 队列抽屉：宿主级，和哪一页在显示无关 —— 极简页、舞台、首页都开这一张。
            // 开合动画：走统一 TyPanelOverlay + 卡片级 liquidPanel("sheet")，
            // 面板按自身真实高度弹性上滑与收起，遮罩同步渐显渐隐。
            TyPanelOverlay(
                visible = queueOpen,
                light = interfaceLight,
                modifier = Modifier.fillMaxSize().zIndex(6f),
                onClose = { queueOpen = false; queueCommands.closeQueue() },
            ) {
                MinimalQueueSheet(
                    queue = queueState,
                    light = interfaceLight,
                    mode = queueState.mode.ifEmpty { playerHost.mode },
                    // 列表状态宿主持有：去极简页再回来，队列浏览位置不跳。
                    listState = queueListState,
                    playing = playerHost.playing,
                    active = queueOpen,
                    onClose = { queueOpen = false; queueCommands.closeQueue() },
                    onPlay = { queueCommands.queuePlay(it) },
                    onRemove = { queueCommands.queueRemove(it) },
                    onSongOperations = { index -> queueCommands.queueSongOperations(index, queueState.version) },
                    onReorder = { from, to -> queueCommands.queueReorder(from, to, queueState.version) },
                    onToggleMode = { queueCommands.togglePlaybackMode() },
                )
            }
            // 工具页（音质/效果器/歌词工具/洛雪）：宿主级，叠在队列之下不冲突 ——
            // 打开前已互斥收起，歌词工具的“队列”标签也会先收自己再开队列。
            // 关闭时内容要留在组合里播 200ms 退场，所以用 lastToolsPage 记住最后一张页。
            var lastToolsPage by remember { mutableStateOf("") }
            LaunchedEffect(toolsPage) { if (toolsPage.isNotEmpty()) lastToolsPage = toolsPage }
            TyPanelOverlay(
                visible = toolsPage.isNotEmpty(),
                light = interfaceLight,
                modifier = Modifier.fillMaxSize().zIndex(6f),
                onClose = { closeNativeTools() },
            ) {
                val toolsState by minimal.tools.collectAsState()
                val activeToolsPage = toolsPage.ifEmpty { lastToolsPage }
                key(toolsVisit) {
                    AnimatedContent(
                        targetState = activeToolsPage,
                        transitionSpec = {
                            if (motionReduced) return@AnimatedContent EnterTransition.None togetherWith ExitTransition.None
                            val dir = if (initialState == "quality" && (targetState == "effects" || targetState == "lx")) 1 else -1
                            (slideInHorizontally(TingYuMotion.MiuixSheetSlideOffsetSpring) { it * dir / 5 } +
                                fadeIn(tween(TingYuMotion.ControlFadeMs, easing = TingYuMotion.Quick))) togetherWith
                                (slideOutHorizontally(TingYuMotion.MiuixSheetSlideOffsetSpring) { -it * dir / 6 } +
                                    fadeOut(tween(TingYuMotion.PageFadeMs, easing = TingYuMotion.Quick)))
                        },
                        label = "minimal-tools-sheet-page",
                    ) { pageName ->
                        when(pageName){
                            "quality"->io.github.huleixin.tingyu.minimal.ui.MinimalQualitySheet(
                                tools=toolsState,light=interfaceLight,actions=toolActions,
                                onClose={closeNativeTools()},
                                onOpenEffects={openNativeTools("effects")},
                                onOpenUsbAudio={closeNativeTools();openUsbAudioSettings()},
                            )
                            "effects"->io.github.huleixin.tingyu.minimal.ui.MinimalEffectsSheet(
                                tools=toolsState,light=interfaceLight,actions=toolActions,
                                onClose={effectsOpenPromoModal=false;closeNativeTools()},
                                initialShowPromoDialog=effectsOpenPromoModal,
                                onPromoDialogConsumed={effectsOpenPromoModal=false},
                                onOpenEntitlements=::openEntitlementsFromEffects,
                                initialShowAiTuner=effectsOpenAiTuner && !entitlementsFromEffects,
                                onAiTunerConsumed={effectsOpenAiTuner=false},
                            )
                            "lyrics"->io.github.huleixin.tingyu.minimal.ui.MinimalLyricsToolsSheet(
                                tools=toolsState,light=interfaceLight,actions=toolActions,transport=minimalCommands,
                                mode=playerHost.mode,playing=playerHost.playing,
                                onClose={closeNativeTools()},
                                onOpenQueue={closeNativeTools();openNativeQueue()},
                            )

                        }
                    }
                }
            }
            io.github.huleixin.tingyu.minimal.style.PlayerStyleLayer(playerStyles, interfaceLight,
                minimal, minimalCommands, queueState)
            if(stageExit.active)Box(Modifier.fillMaxSize().zIndex(4f).pointerInput(Unit){awaitPointerEventScope{while(true)awaitPointerEvent().changes.forEach{it.consume()}}})
            if(graphics.enabled)Text("N · 记闪烁",color=Color(0xFFB8FFE3),fontSize=10.sp,
                modifier=Modifier.zIndex(20f).offset(12.dp,(safeTop+3).dp).background(Color(0xDD09251C))
                    .clickable{graphicsMarker?.invoke()}.padding(horizontal=5.dp,vertical=3.dp))
            // 页面接管失败的可视状态（2026-11-05 第二轮）：Android 上旧 DOM 已不再渲染，
            // 一旦没有任何可呈递的页面（probe 失败 / 持续拒收 / 首页包未到达），不能让用户
            // 盯着 WebView 下面的空白。这里在超时后画一块原生错误页并提供重试，走的是
            // __refresh 动作（JS 侧 last=undefined + 重新 measure 重发），不复用旧 WebView UI。
            var pageFallback by remember{mutableStateOf(false)}
            LaunchedEffect(destination,presented?.key,webOverlay){
                val routeAtStart=destination
                val pageRoute=routeAtStart in setOf("home","collection","search","settings")
                pageFallback=false
                if(pageRoute&&presented==null&&!webOverlay){
                    kotlinx.coroutines.delay(1500)
                    if(presented==null&&destination==routeAtStart&&!webOverlay)pageFallback=true
                }
            }
            if(pageFallback||settingsHandoffFailed)NativePageFallbackPanel(
                route=destination,
                light=LocalInterfacePalette.current.light,
                modifier=Modifier.fillMaxSize().zIndex(if (settingsCover != null) 4f else 1.5f).drawWithContent {
                    drawContent()
                    val pending=settingsDrawHandoff
                    if(pending!=null&&settingsHandoffFailed)pending.afterDraw({ completion ->
                        web.post { if(settingsDrawHandoff===pending){completion();if(pending.finished)settingsDrawHandoff=null} }
                    },"settings-fallback-drawn")
                },
                onRetry={
                    pageFallback=false;settingsHandoffFailed=false
                    pageListener?.onAction(destination,"","","__refresh","manual-retry",0.0)
                },
            )
            val sleepVisible=sleepMenuOpen&&!webOverlay&&active&&!stageExit.active
            TyPanelOverlay(
                visible = sleepVisible,
                light = interfaceLight,
                modifier = Modifier.fillMaxSize().zIndex(10f),
                onClose = { sleepMenuOpen = false },
            ) {
                MiniSleepMenu(sleepUi,
                    preferredMinutes=surfaces["mini"]?.sleepPreferredMinutes?:30,reduced=reducedMotion){sleepMenuOpen=false}
            }
            // 二级操作面板：盖在底栏/迷你播放器/极简页之上，任何路由都可呈现。
            CompositionLocalProvider(LocalSettingsSafeInsets provides SettingsSafeInsets(safeTop, safeBottom)) {
                CompositionLocalProvider(LocalStageMenuSurface provides surfaces["stage"]?.takeIf {
                    destination == "stage" && stageVisible && it.labels["nativeHeader"] == "1"
                }) {
                    TyPanelLayer(panelHost,interfaceLight,Modifier.fillMaxSize().zIndex(9f))
                }
            }
            TvCastPickerOverlay(
                visible = tvCastPickerOpen && active,
                light = interfaceLight,
                modifier = Modifier.fillMaxSize().zIndex(10.5f),
                onClose = ::closeTvCastPicker,
            )
            // 全局设置模态弹窗宿主（问题反馈等）：挂在整个应用窗口最高业务层（zIndex 11f），
            // 遮罩覆盖全局导航栏、中间设置列表、右侧详情与迷你播放器，不再被裁切或困在右侧分栏内。
            val activeSettingsModalPage = presented?.takeIf {
                destination == "settings" && !webOverlay && active && !stageExit.active && it.document?.flow?.modal != null
            }
            val activeSettingsModal = activeSettingsModalPage?.document?.flow?.modal
            var retainedSettingsModal by remember { mutableStateOf<Pair<NativePage, TySettingsPage>?>(null) }
            LaunchedEffect(activeSettingsModalPage?.session, activeSettingsModal?.key) {
                if (activeSettingsModalPage != null && activeSettingsModal != null) {
                    retainedSettingsModal = activeSettingsModalPage to activeSettingsModal
                }
            }
            // Quality choices are native-owned. Refresh their retained pixels on every committed
            // model (including a choice revision) so dismissal never falls back to an earlier form.
            SideEffect {
                if (activeSettingsModalPage != null && activeSettingsModal != null &&
                    isStreamingQualityModal(activeSettingsModal.key)) {
                    retainedSettingsModal = activeSettingsModalPage to activeSettingsModal
                }
            }
            val currentGlobalModalKey = activeSettingsModal?.key
            val globalModalDensity = LocalDensity.current
            val globalModalViewportW = with(globalModalDensity) { width.dp.toPx() }
            val globalModalViewportH = with(globalModalDensity) { height.dp.toPx() }
            TyPanelOverlay(
                visible = activeSettingsModal != null,
                light = interfaceLight,
                modifier = Modifier.fillMaxSize().zIndex(11f).testTag("global-settings-modal-overlay"),
                motionKind = settingsModalMotionKind((activeSettingsModal ?: retainedSettingsModal?.second)?.key, LocalPadWindow.current.tablet),
                onClose = {
                    val targetPage = activeSettingsModalPage ?: retainedSettingsModal?.first
                    if (targetPage != null && currentGlobalModalKey != null) {
                        pageListener?.onAction(targetPage.id, targetPage.session, targetPage.key, "dismiss", "", 0.0)
                    }
                },
            ) {
                val shownPair = if (activeSettingsModalPage != null && activeSettingsModal != null) {
                    activeSettingsModalPage to activeSettingsModal
                } else {
                    retainedSettingsModal
                }
                shownPair?.let { (modalPage, modal) ->
                    val modalTheme = settingsFlowTheme()
                    val modalAction: PageAction = { name, text, value ->
                        if (currentGlobalModalKey == modal.key) {
                            pageListener?.onAction(modalPage.id, modalPage.session, modalPage.key, name, text, value)
                        }
                    }
                    SettingsModalDialogContent(modal, modalTheme, globalModalViewportW, globalModalViewportH, modalAction)
                }
            }
            // 原生软件内更新弹窗与强制更新业务拦截门（UpdateGate）：独立于 WebView，置于最高层级。
            val updateMgr = remember(web.context) { io.github.huleixin.tingyu.update.UpdateManager.getInstance(web.context) }
            io.github.huleixin.tingyu.update.UpdateOverlayHost(
                manager = updateMgr,
                activity = activity,
                safeTopDp = safeTop,
                safeBottomDp = safeBottom,
                modifier = Modifier.fillMaxSize().zIndex(50f),
            )
            io.github.huleixin.tingyu.update.AnnouncementOverlayHost(
                manager = announcementMgr,
                safeTopDp = safeTop,
                safeBottomDp = safeBottom,
                onActionRoute = onAnnouncementRoute,
                modifier = Modifier.fillMaxSize().zIndex(49f),
            )
            NativeStatusToastHost(
                state = nativeStatusToast,
                stage = surfaces["stage"]?.takeIf { destination == "stage" && stageVisible && !stageExit.active && it.enabled },
                safeBottomDp = safeBottom,
                menuOpen = panelHost.panel?.id == "stage-menu",
                light = if (destination == "stage") (surfaces["stage"]?.light ?: interfaceLight) else interfaceLight,
                safeTopDp = safeTop,
                onDismiss = { token -> if (nativeStatusToast?.token == token) nativeStatusToast = null },
                modifier = Modifier.fillMaxSize().zIndex(48f),
            )
    }
    fun destroy() {
        stageSurfaceRequest++
        stageDrawFence.clear()
        settingsHandoff?.cancel();settingsHandoff=null;handoffFooter=null
        settingsDrawHandoff?.cancel();settingsDrawHandoff=null
        minimalSettingsActive=false
        miniEntry=null
        finishStageSettings()
        pendingVisualShell?.second?.invoke(ShellCommitAck(false,true,"superseded"));pendingVisualShell=null
        if(nativeSettings?.kind == "announcements") io.github.huleixin.tingyu.update.UpdateManager.getAnnouncementManager(web.context).closeCenter(false)
        nativeSettings=null;nativeSettingsLayerHeld=false
        nativePlayerSettingsOrigin=null
        stageProParent=null
        sleepMenuOpen=false;sleepMenuAnchor=null;minimalSleepAnchor=androidx.compose.ui.geometry.Rect.Zero
        routeFence.close()
        webSamplingLayer.close()
        graphics.close()
        chromeRemovalSerial.clear()
        minimalCoverArtwork.release()
        val compose = host ?: return
        active = false;navigationActionSerial++;clearStartupNavigation();stageExit.clear(); surfaces.clear();acceptedMiniKey="";liveChrome.clear(); clocks.clear();pages.clear();retained.clear();presented=null
        panelHost.clear()
        io.github.huleixin.tingyu.NativeKeepScreenOn.reset()
        compose.disposeComposition()
        (web.parent as? ViewGroup)?.removeView(web)
        (compose.parent as? ViewGroup)?.removeView(compose)
        // A renderer-dead WebView is detached permanently; never reattach it during Activity teardown.
        if ((web.context as? io.github.huleixin.tingyu.MainActivity)?.isMainWebRendererGone() != true)
            parent?.addView(web,index.coerceAtMost(parent?.childCount ?: 0),params)
        host = null; parent = null
    }
}

private class SceneRootBindings(
    val activity: android.app.Activity?,
    val interfaceLight: Boolean,
    val palette: InterfacePalette,
    val motionReduced: Boolean,
    val coverSelection: CoverSelection,
    val motionOrigin: MotionOrigin,
    val playerArtwork: PlayerArtworkAnchor,
    val miniCoverBoundsState: MutableState<androidx.compose.ui.geometry.Rect?>,
    val lastMiniPanelBoundsState: MutableState<androidx.compose.ui.geometry.Rect?>,
    val playerPanelOriginState: MutableState<androidx.compose.ui.geometry.Rect?>,
    val playerOriginState: MutableState<androidx.compose.ui.geometry.Rect?>,
    val guiyuStageAnchorState: MutableState<Float?>,
    val sleepUi: MiniSleepUi,
    val backdrop: com.kyant.backdrop.backdrops.LayerBackdrop,
    val stageBackdrop: com.kyant.backdrop.Backdrop,
    val playerStyle: PlayerStyle,
    val immersiveStyle: Boolean,
    val playerPanel: io.github.huleixin.tingyu.minimal.PlayerPanelState,
    val exitProgress: State<Float>,
    val minimalBound: Boolean,
    val playerHost: PlayerHostPresentation,
    val queueState: io.github.huleixin.tingyu.minimal.MinimalQueue,
    val nativeDetour: Boolean,
    val detourProgress: State<Float>,
    val stageAboveMinimal: Boolean,
    val playerReady: Boolean,
    val minimalBase: Boolean,
    val playerEntry: State<Float>,
    val nativePanelOrigin: androidx.compose.ui.geometry.Rect?,
    val immersiveMorph: io.github.huleixin.tingyu.minimal.immersive.ImmersivePlayerMotion,
    val minimalMorph: MinimalPlayerMorph?,
    val webMorph: MinimalPlayerMorph?,
    val playerReveal: State<Float>,
    val playerEntering: Boolean,
    val minimalOwns: Boolean,
    val nativeMinimalCollapse: Boolean,
    val page: NativePage?,
    val stageRoute: Boolean,
    val underlayPage: NativePage?,
    val browsingRoute: String,
    val footerDetail: Boolean,
    val startupWarmupDoneState: MutableState<Boolean>,
    val composeOwnsMinimalEntry: Boolean,
    val brandAlpha: State<Float>,
    val announcementMgr: io.github.huleixin.tingyu.update.AnnouncementManager,
    val onAnnouncementRoute: (String) -> Unit,
    val pendingSettingsTab: Int?,
    val footerDestination: String,
    val settingsRoot: Boolean,
    val displayedSurfaces: List<ChromeSurface>,
    val visible: List<ChromeSurface>,
    val legacySampling: Boolean,
    val savedPages: androidx.compose.runtime.saveable.SaveableStateHolder,
    val windowManager: android.view.WindowManager?,
    val performanceTier: io.github.huleixin.tingyu.DevicePerformanceTier,
)

private fun navigationTrace(phase:String){NavigationTiming.mark(phase);if(android.util.Log.isLoggable("TingyuNavigation",android.util.Log.DEBUG))android.util.Log.d("TingyuNavigation","$phase at=${System.currentTimeMillis()}")}

@Composable
internal fun StartupSurfaceWarmup(
    cache: NativeShellCache,
    width: Float,
    height: Float,
    safeTop: Float,
    safeBottom: Float,
    minimal: io.github.huleixin.tingyu.minimal.MinimalPlayerRuntime,
    minimalCommands: io.github.huleixin.tingyu.minimal.MinimalPlayerCommands,
    queueState: io.github.huleixin.tingyu.minimal.MinimalQueue,
    coverStack: io.github.huleixin.tingyu.minimal.cover.CoverStackState,
    coverArtwork: io.github.huleixin.tingyu.minimal.cover.CoverStackArtwork,
    playerArtwork: PlayerArtworkAnchor,
    interfaceLight: Boolean,
    minimalEnabled: Boolean,
    onDone: () -> Unit,
) {
    val warmupPages = remember(width, height, safeTop, safeBottom) {
        runCatching {
            val collectionJson = JSONObject()
                .put("id", "collection").put("session", "warmup").put("generation", 0).put("revision", 0)
                .put("enabled", true).put("left", 0).put("top", 0).put("width", width).put("height", height)
                .put("viewportWidth", width.coerceAtLeast(1f)).put("safeTop", safeTop).put("safeBottom", safeBottom)
                .put("model", JSONObject().put("key", "collection:warmup").put("title", "歌单").put("leading", "back").put("trailing", "menu")
                    .put("sections", org.json.JSONArray()
                        .put(JSONObject().put("id", "toolbar").put("layout", "chips").put("items", org.json.JSONArray().put(JSONObject().put("id", "back").put("title", "返回").put("action", "back"))))
                        .put(JSONObject().put("id", "intro").put("layout", "rows").put("items", org.json.JSONArray().put(JSONObject().put("id", "cover").put("title", "歌单"))))
                        .put(JSONObject().put("id", "controls").put("layout", "chips").put("items", org.json.JSONArray().put(JSONObject().put("id", "play").put("title", "播放全部").put("action", "playAll"))))
                        .put(JSONObject().put("id", "tracks").put("layout", "rows").put("total", 1).put("offset", 0).put("items", org.json.JSONArray().put(JSONObject().put("id", "0:warmup").put("title", "预热").put("number", "01").put("duration", "03:00"))))
                    ))
            listOf(
                NativePage.parse(collectionJson),
                cache.page("search", width.coerceAtLeast(1f), height.coerceAtLeast(1f), safeTop).copy(safeBottom = safeBottom),
                cache.page("settings", width.coerceAtLeast(1f), height.coerceAtLeast(1f), safeTop).copy(safeBottom = safeBottom),
            )
        }.getOrElse { emptyList() }
    }
    LaunchedEffect(Unit) {
        withFrameNanos {}
        NavigationTiming.mark("native-surface-warmup-done")
        onDone()
    }
    Box(Modifier.fillMaxSize().zIndex(-10f).graphicsLayer { alpha = 0f }) {
        if (minimalEnabled) {
            CompositionLocalProvider(LocalPlayerArtworkAnchor provides playerArtwork) {
            MinimalPlayerSurface(
                runtime = minimal,
                commands = minimalCommands,
                queue = queueState,
                onOpenQueue = {},
                initialPage = 0,
                resetToken = 0,
                active = false,
                coverStack = coverStack,
                coverArtwork = coverArtwork,
                light = interfaceLight,
                safeTop = safeTop,
                safeBottom = safeBottom,
                onCollapse = {},
                onOpenStage = {},
                modifier = Modifier.fillMaxSize().onGloballyPositioned { playerArtwork.canvas(it) },
            )
            }
        }
        warmupPages.forEach { warmPage ->
            key(warmPage.key) {
                NativePageView(warmPage, Modifier.fillMaxSize()) { _, _, _ -> }
            }
        }
    }
}

/** 极简入场期间底栏的延迟摘除窗口：commit 延迟（真机 100~300ms）+ 360ms 上滑 + 余量。 */
private const val CHROME_ENTRY_GRACE_MS = 900L

private data class SettingsLayerSegment(
    val segFromKey: String,
    val segToKey: String,
    val settingsLayerMoving: Boolean,
    val compactSettingsLayer: Boolean,
    val segFromHasNav: Boolean,
    val segFromHasMini: Boolean,
    val enteringSettingsForeground: Boolean,
    val exitingSettingsForeground: Boolean,
)

private fun resolveSettingsLayerSegment(
    segFrom: NativePage?,
    segTo: NativePage?,
    isRunning: Boolean,
    firstHomeFrame: Boolean,
    phoneSettings: Boolean,
    backwards: Boolean,
    stageVisible: Boolean,
    hasSettingsDrawHandoff: Boolean,
    returningFromSettings: Boolean,
    playerPresentation: String,
    motionReduced: Boolean,
    suppressStageReturnMotion: Boolean,
    width: Float,
    webOverlay: Boolean,
    footerHiddenForIme: Boolean,
): SettingsLayerSegment {
    val segFromKey = segFrom?.let { NativeMotionPolicy.pageRouteKey(it.key) } ?: if (firstHomeFrame) "" else "stage"
    val segToKey = segTo?.let { NativeMotionPolicy.pageRouteKey(it.key) } ?: "stage"
    val segBack = NativeSettingsDestination.returning(segFromKey, segToKey, backwards)
    val segOpaqueEntry = segFromKey == "stage" && segToKey.startsWith("settings:") && (stageVisible || hasSettingsDrawHandoff)
    val segMinimalReturn = returningFromSettings && playerPresentation == "minimal" && !stageVisible
    val segKind = NativeMotionPolicy.kind(
        segFromKey, segToKey, segBack,
        motionReduced || (returningFromSettings && !segMinimalReturn) || segOpaqueEntry || suppressStageReturnMotion && segFromKey == "stage",
    )
    val settingsLayerTransition = NativeMotionPolicy.usesSettingsLayer(segFromKey, segToKey, segKind)
    val settingsLayerMoving = settingsLayerTransition && isRunning &&
        !(phoneSettings && segFrom?.id == "settings")
    val compactSettingsLayer = settingsLayerMoving && width < 840f
    val segFromFooterRoute = segFrom?.id ?: if (firstHomeFrame) "" else "stage"
    val segFromDetail = segFrom?.id == "collection"
    val segFromSettingsRoot = segFromKey == "settings:index"
    val segFromHasNav = !webOverlay && !footerHiddenForIme &&
        NativeFooterLayout.visible("nav", segFromFooterRoute, segFromDetail, width, settingsRoot = segFromSettingsRoot)
    val segFromHasMini = !webOverlay && !footerHiddenForIme &&
        NativeFooterLayout.visible("mini", segFromFooterRoute, segFromDetail, width, settingsRoot = segFromSettingsRoot)
    val enteringSettingsForeground = compactSettingsLayer && segTo?.id == "settings" && !segBack
    val exitingSettingsForeground = compactSettingsLayer && segFrom?.id == "settings" && (segBack || segTo?.id != "settings")
    return SettingsLayerSegment(
        segFromKey = segFromKey,
        segToKey = segToKey,
        settingsLayerMoving = settingsLayerMoving,
        compactSettingsLayer = compactSettingsLayer,
        segFromHasNav = segFromHasNav,
        segFromHasMini = segFromHasMini,
        enteringSettingsForeground = enteringSettingsForeground,
        exitingSettingsForeground = exitingSettingsForeground,
    )
}

internal fun computeSettingsRevealRightPx(
    slideFactor: Float,
    screenWidthPx: Float,
    leftPx: Float,
    widthPx: Float,
): Float = (screenWidthPx * slideFactor.coerceIn(0f, 1f) - leftPx).coerceIn(0f, widthPx)

internal fun Modifier.settingsRevealClip(
    active: Boolean,
    slide: State<Float>?,
    unboundSlide: Float,
    screenWidthDp: Float,
    leftDp: Float = 0f,
    mirror: Boolean = false,
): Modifier = if (!active) this else this.drawWithContent {
    val scale = density
    val slideFactor = slide?.value ?: unboundSlide
    val rtl = mirror && layoutDirection == androidx.compose.ui.unit.LayoutDirection.Rtl
    val revealRightPx = computeSettingsRevealRightPx(
        slideFactor = slideFactor,
        screenWidthPx = screenWidthDp * scale,
        leftPx = if (rtl) (screenWidthDp - leftDp) * scale - size.width else leftDp * scale,
        widthPx = size.width,
    )
    if (revealRightPx >= size.width - 0.5f) {
        this@drawWithContent.drawContent()
    } else if (revealRightPx > 0.5f) {
        // Applied after offset/size placement so DrawScope matches footer bounds, then clipped horizontally only.
        val leftPadPx = leftDp.coerceIn(0f, 24f) * scale
        clipRect(
            left = if (rtl) size.width - revealRightPx else -leftPadPx,
            top = -64f * scale,
            right = if (rtl) size.width + leftPadPx else revealRightPx,
            bottom = size.height + 64f * scale,
        ) {
            this@drawWithContent.drawContent()
        }
    }
}

@Composable
private fun androidx.compose.animation.AnimatedVisibilityScope.rememberSettingsSlotWrapperModifier(
    shown: NativePage,
    isCurrent: Boolean,
    segFrom: NativePage?,
    segTo: NativePage?,
    firstHomeFrame: Boolean,
    backwards: Boolean,
    stageVisible: Boolean,
    hasSettingsDrawHandoff: Boolean,
    returningFromSettings: Boolean,
    playerPresentation: String,
    motionReduced: Boolean,
    suppressStageReturnMotion: Boolean,
    onBindForegroundSlide: (State<Float>) -> Unit,
    onUnbindForegroundSlide: (State<Float>) -> Unit,
): Modifier {
    val slotSegFromKey = segFrom?.let { NativeMotionPolicy.pageRouteKey(it.key) } ?: if (firstHomeFrame) "" else "stage"
    val slotSegToKey = segTo?.let { NativeMotionPolicy.pageRouteKey(it.key) } ?: "stage"
    val segSubSettings = segFrom?.id == "settings" && segTo?.id == "settings"
    val slotSegBack = NativeSettingsDestination.returning(slotSegFromKey, slotSegToKey, backwards)
    val slotSegOpaqueEntry = slotSegFromKey == "stage" && slotSegToKey.startsWith("settings:") && (stageVisible || hasSettingsDrawHandoff)
    val slotSegMinimalReturn = returningFromSettings && playerPresentation == "minimal" && !stageVisible
    val slotSegKind = NativeMotionPolicy.kind(
        slotSegFromKey, slotSegToKey, slotSegBack,
        motionReduced || (returningFromSettings && !slotSegMinimalReturn) || slotSegOpaqueEntry || suppressStageReturnMotion && slotSegFromKey == "stage",
    )
    val activeSettingsLayer = NativeMotionPolicy.usesSettingsLayer(slotSegFromKey, slotSegToKey, slotSegKind)
    val slideFactorState = this.transition.animateFloat(
        transitionSpec = {
            // Miuix miuix-nav: programmatic depth is one NavSettle clock (500 ms,
            // response .8 / damping .95). Keep translationX on graphicsLayer only.
            if (activeSettingsLayer) tween(
                durationMillis = TingYuMotion.MiuixNavProgrammaticMs,
                easing = TingYuMotion.MiuixNavProgrammaticEasing,
            ) else snap()
        },
        label = "settings-layer-slide",
    ) { state ->
        if (!activeSettingsLayer) 0f else when (state) {
            EnterExitState.Visible -> 0f
            EnterExitState.PreEnter -> if (segSubSettings) (if (slotSegBack) -0.25f else 1f) else if (segTo?.id == "settings" && !slotSegBack) 1f else 0f
            EnterExitState.PostExit -> if (segSubSettings) (if (slotSegBack) 1f else -0.25f) else if (segFrom?.id == "settings") 1f else 0f
        }
    }
    val isForegroundSettingsSlot = activeSettingsLayer && (
        (segTo?.id == "settings" && !slotSegBack && isCurrent) ||
        (segFrom?.id == "settings" && (slotSegBack || segTo?.id != "settings") && !isCurrent)
    )
    if (isForegroundSettingsSlot) {
        SideEffect { onBindForegroundSlide(slideFactorState) }
        DisposableEffect(NativeMotionPolicy.pageRouteKey(shown.key)) {
            onDispose { onUnbindForegroundSlide(slideFactorState) }
        }
    }
    return Modifier.fillMaxSize().graphicsLayer {
        val factor = if (activeSettingsLayer) slideFactorState.value else 0f
        translationX = if (factor == 0f) 0f else size.width * factor
    }
}

@Composable
private fun StageWebLayerSurface(
    stageSource: com.kyant.backdrop.backdrops.LayerBackdrop?,
    settingsCover: State<Float>?,
    web: WebView,
    brandActive: Boolean,
    brandReduced: Boolean,
    brandAlpha: State<Float>,
    destination: String,
    composeOwnsMinimalEntry: Boolean,
    webOverlay: Boolean,
    webSheetOverlay: Boolean,
    stageExiting: Boolean,
    nativeMinimalCollapse: Boolean,
    stageDirectMorph: Boolean,
    directProgress: State<Float>?,
    stageAboveMinimal: Boolean,
    palette: InterfacePalette,
    webMorph: MinimalPlayerMorph?,
    legacySampling: Boolean,
    disableC31Layer: Boolean,
    nativeDetour: Boolean,
    webStagePixelsVisible: Boolean,
    playerOrigin: androidx.compose.ui.geometry.Rect?,
    playerEntry: State<Float>,
    stageExit: NativeStageExit,
    exitProgress: State<Float>,
    warming: Boolean,
    detourProgress: State<Float>,
) {
    val containerZ = when {
        brandActive -> 100f
        settingsCover != null -> 1.25f
        webSheetOverlay && destination != "stage" -> 7f
        (destination == "stage" && !composeOwnsMinimalEntry) || webOverlay || (stageExiting && !nativeMinimalCollapse) -> when {
            stageDirectMorph -> 2.2f
            destination == "stage" && !stageAboveMinimal -> .5f
            else -> 1.25f
        }
        else -> -1f
    }
    Box(
        Modifier.fillMaxSize().zIndex(containerZ)
            .graphicsLayer { alpha = if (brandActive) brandAlpha.value else 1f }
            .then(if (brandActive) Modifier.background(palette.launch) else Modifier)
            .then(if (settingsCover != null) Modifier.stageSettingsParent(settingsCover)
                else if (stageDirectMorph) Modifier.minimalPlayerContainer(webMorph) else Modifier),
    ) {
        AndroidView(
            factory = { web },
            modifier = Modifier.fillMaxSize()
                .then(if (stageSource != null) Modifier.layerBackdrop(stageSource) else Modifier)
                .then(
                    if (legacySampling && !disableC31Layer) {
                        Modifier.graphicsLayer { alpha = if (Build.VERSION.SDK_INT >= 31) .999f else 1f }
                    } else Modifier
                )
                .then(
                    when {
                        settingsCover != null -> Modifier
                        directProgress != null -> Modifier.revealStage(directProgress, warming, webStagePixelsVisible)
                        nativeDetour -> Modifier.revealStage(detourProgress,warming,webStagePixelsVisible)
                        stageDirectMorph -> Modifier.minimalStageCanvas(webMorph, webStagePixelsVisible)
                        else -> Modifier.liquidPlayer(playerOrigin, playerEntry, stageExit, exitProgress, webStagePixelsVisible)
                    }
                ),
        )
        if (brandActive) {
            BrandLaunchSurface(palette = palette, reduced = brandReduced)
        }
    }
}

// A fading graphicsLayer composites into a rectangle. Reserve room for the dock's
// exterior shadow inside that layer, then undo the inset before measuring the bar.
// Both origins, the scale pivot, the optical sampler and the touch bounds stay put.
private fun Modifier.footerLayer(
    floatingNav: Boolean,
    transform: androidx.compose.ui.graphics.GraphicsLayerScope.() -> Unit,
): Modifier {
    if (!floatingNav) return graphicsLayer(transform)
    val outset = 32.dp
    return layout { measurable, constraints ->
        val edge = outset.roundToPx()
        val extra = edge * 2
        val layer = measurable.measure(constraints.offset(extra, extra))
        layout(layer.width - extra, layer.height - extra) {
            layer.place(-edge, -edge)
        }
    }.graphicsLayer(transform).padding(outset)
}
