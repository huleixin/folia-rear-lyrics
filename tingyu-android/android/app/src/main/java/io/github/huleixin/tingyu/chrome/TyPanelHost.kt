package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.chrome.TingYuMotion

import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.zIndex
import org.json.JSONObject

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/TyPanelHost.kt
//
// 宿主级二级面板状态机（原生化专项·第 21 轮）。
//
// 为什么放在宿主而不是页面里：
//   · 面板要能盖住底栏、迷你播放器、甚至极简播放页 —— 它是全屏浮层，不是页面的一部分；
//   · 一次只允许存在一张二级面板（与 WebView 侧 .ml-sheet 的单例语义一致），
//     这样"点了 ⋯ 再点另一首的 ⋯"不会叠出两层遮罩；
//   · 路由变化（进播放器/切页）时由宿主统一收起，面板不会挂在错误的页面上。
//
// 会话与修订号：面板每次打开都换 session，JS 侧据此丢弃迟到的动作；revision 单调递增，
// 旧的迟到包直接被丢掉。与页面模型包同一套防乱序机制。

/** 面板包（预解析，避免在主线程上做 JSON 解析）。 */
class PreparedTyPanel internal constructor(val panel: TyPanel) {
    companion object {
        @JvmStatic
        fun parse(value: JSONObject): PreparedTyPanel = PreparedTyPanel(TyPanel.parse(value))
    }
}

internal class TyPanelHost {
    /** 当前面板；null = 没有面板。 */
    var panel by mutableStateOf<TyPanel?>(null)
        private set
    private var retiredMenu: String? = null
    var stageMenuPresent by mutableStateOf(false)
    var sheetPresent by mutableStateOf(false)
    var pagePresent by mutableStateOf(false)
    val isPresent: Boolean get() = panel != null || sheetPresent || pagePresent || stageMenuPresent

    /** 最后一次受理的 (session, revision)，用于拒收迟到的旧包。 */
    private var session: String = ""
    private var revision: Long = 0L

    /** 面板要关闭时通知 JS（用户点遮罩/返回键/关闭按钮，或宿主主动收起）。 */
    var onDismiss: ((id: String, session: String, key: String) -> Unit)? = null

    /** 动作回传：与页面动作总线同形，宿主直接转发到 JS。 */
    var onAction: ((id: String, session: String, key: String, action: String, text: String, value: Double) -> Unit)? = null

    /**
     * 受理一包面板。
     *
     * @return 是否受理。`enabled=false` 表示关闭同 id 的面板。
     */
    fun update(next: TyPanel): Boolean {
        if (next.enabled && next.id == "stage-menu" && next.session == retiredMenu) return false
        if (next.revision < revision && next.session == session) return false
        if (!next.enabled) {
            if (next.session == session || session.isEmpty()) {
                session = next.session
                revision = next.revision
                panel = null
            }
            return true
        }
        // 换 session 视为新一代面板：revision 重新计数，不做跨代比较。
        if (next.session != session) {
            session = next.session
            revision = next.revision
            panel = next
            return true
        }
        if (next.revision < revision) return false
        revision = next.revision
        panel = next
        return true
    }

    /** A nested sheet can handle Back in place. Otherwise close locally and notify JS. */
    fun dismissFromUser() {
        val current = panel ?: return
        if (current.id == "add-owned-playlist" && current.busy) return
        if (current.backAction.isNotEmpty()) {
            dispatch(TyPanelEvent.action(current.backAction), "", 0.0)
            return
        }
        panel = null
        onDismiss?.invoke(current.id, current.session, current.id)
    }

    /** 宿主主动收起（路由变化、进入播放器、销毁）。通知 JS，否则 React 侧的开关状态会留在"打开"。 */
    fun dismissFromHost() {
        val current = panel ?: return
        panel = null
        onDismiss?.invoke(current.id, current.session, current.id)
    }

    fun remove(id: String, session: String) {
        val current = panel ?: return
        if (current.id != id) return
        if (session.isNotEmpty() && session != current.session) return
        panel = null
    }

    fun clear() {
        panel = null
        retiredMenu = null
        stageMenuPresent = false
        sheetPresent = false
        pagePresent = false
        session = ""
        revision = 0L
    }

    fun dispatch(action: String, text: String, value: Double) {
        val current = panel ?: return
        // Begin the local exit immediately. JS can prepare the target in parallel.
        if (current.id == "stage-menu") {
            retiredMenu = current.session
            panel = null
        }
        onAction?.invoke(current.id, current.session, current.navigationKey.ifEmpty { current.id }, action, text, value)
    }
}

/**
 * 面板层：遮罩由宿主画、面板本体滑自己。
 *
 * 关闭时内容要留在组合里播 200ms 退场，所以用 [lastPanel] 记住最后一张面板。
 */
@Composable
internal fun TyPanelLayer(
    host: TyPanelHost,
    light: Boolean,
    modifier: Modifier = Modifier,
) {
    val menu = host.panel?.takeIf { it.id == "stage-menu" }
    // A following sheet gets its own entrance even when JS supplies the model
    // before the anchored popup has finished shrinking.
    var lastMenu by androidx.compose.runtime.remember { mutableStateOf<TyPanel?>(null) }
    if (menu != null) SideEffect { lastMenu = menu }
    TyPanelOverlay(
        visible = menu != null, light = light, modifier = modifier, motionKind = "menu", stageMenu = true,
        onClose = { if (menu != null && host.panel?.session == menu.session) host.dismissFromUser() },
        onPresenceChanged = { mounted ->
            host.stageMenuPresent = mounted
            if (!mounted) lastMenu = null
        },
    ) {
        (menu ?: lastMenu)?.let { shown ->
            TyPanelHostView(shown, light, { action, text, value ->
                if (host.panel === shown) host.dispatch(action, text, value)
            }, { if (host.panel === shown) host.dismissFromUser() })
        }
    }
    val current = host.panel?.takeUnless { it.id == "stage-menu" }
    if(current?.id=="benchmark-progress"){
        StageBenchmarkStatus(current,modifier){if(host.panel?.session==current.session)host.dismissFromUser()}
        return
    }
    // 关闭时内容要留在组合里播 200ms 退场，所以用 lastPanel 记住最后一张面板。
    // 在 LaunchedEffect 里写（而不是组合期直接写），避免"组合期改状态"引发的额外重组。
    var lastPanel by androidx.compose.runtime.remember { mutableStateOf<TyPanel?>(null) }
    androidx.compose.runtime.LaunchedEffect(current) { if (current != null) lastPanel = current }
    // Full-screen destinations occupy the secondary-page layer. The parent page stays mounted.
    val page = current?.takeIf { it.kind == "page" }
    val reduced = LocalLiquidReduced.current
    AnimatedVisibility(
        visible = page != null,
        modifier = modifier.zIndex(10f),
        enter = if (reduced) EnterTransition.None else slideInHorizontally(tween(TingYuMotion.MiuixNavProgrammaticMs, easing = TingYuMotion.MiuixNavProgrammaticEasing)) { it / 8 } + fadeIn(tween(TingYuMotion.MiuixNavProgrammaticMs, easing = TingYuMotion.MiuixNavProgrammaticEasing)),
        exit = if (reduced) ExitTransition.None else slideOutHorizontally(tween(TingYuMotion.MiuixNavProgrammaticMs, easing = TingYuMotion.MiuixNavProgrammaticEasing)) { it / 8 } + fadeOut(tween(TingYuMotion.MiuixNavProgrammaticMs, easing = TingYuMotion.MiuixNavProgrammaticEasing)),
    ) {
        DisposableEffect(host) {
            host.pagePresent = true
            onDispose { host.pagePresent = false }
        }
        (page ?: lastPanel?.takeIf { it.kind == "page" })?.let { shown ->
            TyPanelHostView(shown, light, { action, text, value ->
                if (host.panel?.session == shown.session && host.panel?.kind == "page") host.dispatch(action, text, value)
            }, { if (host.panel?.session == shown.session && host.panel?.kind == "page") host.dismissFromUser() })
        }
    }
    val visible = current != null && page == null
    TyPanelOverlay(
        visible = visible,
        light = light,
        modifier = modifier,
        motionKind = (current ?: lastPanel)?.kind,
        onClose = { if (current != null && host.panel === current) host.dismissFromUser() },
        onPresenceChanged = { host.sheetPresent = it },
    ) {
        (current ?: lastPanel)?.takeUnless { it.kind == "page" }?.let { panel ->
            TyPanelHostView(
                panel = panel,
                light = light,
                onAction = { action, text, value ->
                    // 关闭类动作先本地收起，避免"确认删除后面板还挂在那里等网络"。
                    val active = host.panel
                    if (active?.session == panel.session && active.navigationKey == panel.navigationKey) host.dispatch(action, text, value)
                },
                onClose = {
                    val active = host.panel
                    if (active?.session == panel.session && active.navigationKey == panel.navigationKey) host.dismissFromUser()
                },
            )
        }
    }
}

/** Shared host layer for native sheets: owns the scrim, stacking, and enter/exit motion. */
@Composable
internal fun TyPanelOverlay(
    visible: Boolean,
    light: Boolean,
    modifier: Modifier = Modifier,
    motionKind: String? = null,
    stageMenu: Boolean = false,
    onClose: () -> Unit,
    onPresenceChanged: (Boolean) -> Unit = {},
    content: @Composable () -> Unit,
) {
    val reduced = LocalLiquidReduced.current
    val focusManager = LocalFocusManager.current
    val latestReduced by rememberUpdatedState(reduced)
    val latestVisible by rememberUpdatedState(visible)
    val progress = androidx.compose.runtime.remember { Animatable(if (visible) 1f else 0f) }
    var keepMounted by androidx.compose.runtime.remember { mutableStateOf(visible) }
    // Miuix component-specific physics: sheet, dialog and anchored menu use different
    // springs. Source: miuix-ui/.../layout/SheetMotion.kt, DialogMotion.kt;
    // miuix-glass/.../glass/GlassMotion.kt @ 5acd6ec (Apache-2.0).
    val enterSpec: AnimationSpec<Float> = when (motionKind) {
        "dialog" -> TingYuMotion.MiuixDialogEnterSpring
        "menu" -> TingYuMotion.MiuixPopupMorphEnterSpring
        else -> TingYuMotion.MiuixSheetSlideSpring
    }
    val exitSpec: AnimationSpec<Float> = when (motionKind) {
        "dialog" -> tween(TingYuMotion.MiuixDialogExitMs, easing = TingYuMotion.MiuixDecelerate)
        "menu" -> TingYuMotion.MiuixPopupExitSpring
        else -> TingYuMotion.MiuixSheetSlideSpring
    }
    androidx.compose.runtime.LaunchedEffect(visible, reduced, motionKind) {
        if (visible) {
            keepMounted = true
            if (reduced) {
                progress.snapTo(1f)
            } else {
                if (progress.value <= 0.001f) progress.snapTo(0f)
                progress.animateTo(1f, enterSpec)
            }
        } else {
            if (!keepMounted && progress.value <= 0.001f) return@LaunchedEffect
            // Release text-field focus as soon as dismissal starts so the IME hides in lockstep
            // with the sheet instead of staying anchored for the entire exit transition.
            focusManager.clearFocus(force = true)
            // Drop the retained hit-test/content layer once the exit is visually gone (0.5% of
            // travel, already covered by the 120 ms body fade). The spring can keep settling
            // its invisible tail without holding the whole panel in composition.
            keepMounted = false
            if (reduced) {
                progress.snapTo(0f)
            } else {
                progress.animateTo(0f, exitSpec)
            }
        }
    }
    val progressState = androidx.compose.runtime.remember {
        androidx.compose.runtime.derivedStateOf {
            if (latestReduced) (if (latestVisible) 1f else 0f) else progress.value
        }
    }
    val mounted = visible || keepMounted || progressState.value > 0.005f
    SideEffect { onPresenceChanged(mounted) }
    Box(modifier.fillMaxSize().zIndex(9f)) {
        if (mounted) {
            // Keep the hit-test layer until the body finishes its exit, even when the scrim is gone.
            Box(Modifier.fillMaxSize().pointerInput(Unit) {
                awaitPointerEventScope { while (true) awaitPointerEvent().changes.forEach { it.consume() } }
            })
        }
        TyPanelScrim(visible = visible, light = light, onClose = onClose,
            modifier = if (stageMenu) Modifier.graphicsLayer { alpha = .22f } else Modifier)
        if (mounted) {
            CompositionLocalProvider(LocalPanelProgress provides progressState) {
                Box(Modifier.fillMaxSize().zIndex(1f)) { content() }
            }
        }
    }
}
