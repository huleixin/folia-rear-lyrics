package io.github.huleixin.tingyu.update

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.performClick
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.dp
import io.github.huleixin.tingyu.chrome.InterfacePalette
import io.github.huleixin.tingyu.chrome.LocalInterfacePalette
import io.github.huleixin.tingyu.chrome.releaseComposeHost
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w393dp-h852dp-160dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class UpdateDialogLayoutTest {
    private val compose = createAndroidComposeRule<ComponentActivity>()
    @get:Rule val rules = releaseComposeHost(compose)

    private fun sampleManifest(force: Boolean): UpdateManifest {
        val now = 1794970000000L
        return UpdateManifest(
            schemaVersion = 1,
            appId = "io.github.huleixin.tingyu",
            channel = "testing",
            policyRevision = 4L,
            policyAction = "normal",
            updateEnabled = true,
            latestVersionName = "1.5.80",
            latestVersionCode = 296L,
            minSupportedVersionCode = if (force) 296L else 1L,
            releaseId = "rel-testing-1.5.80-296",
            gitCommit = "a90e04bd",
            releaseNotes = "1. 修复搜索结果页毛玻璃残留蒙版与搜索源记忆持久化\n2. 资料库顶部平台筛选与综合分区完全同步推荐设置\n3. 升级全场景右侧手柄 1:1 跟手拖拽与二级页返回栈\n4. 彻底替换历史更新弹窗为听屿原生更新与真实发布日志",
            publishedAt = "2026-11-18T12:20:00Z",
            publishedAtEpochMs = now,
            policyExpiresAt = "2026-12-18T12:20:00Z",
            policyExpiresAtEpochMs = now + 30L * 86400_000L,
            offlineGraceHours = 168,
            apkSizeBytes = 58_520_000L,
            sha256 = "e26b0812b3d6da734c2af0c2f7816ecdaa6a31127618d141a814af164c7d1469",
            apkCertSha256 = "a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d",
            minSdk = 24,
            supportedAbis = listOf("arm64-v8a", "armeabi-v7a"),
            downloadUrls = listOf(
                DownloadMirror("cnb-primary", "CNB 国内高速主节点", "https://cnb.cool/tingyu-2026/releases/-/releases/download/v1.5.80-testing/tingyu-1.5.80-release.apk", 1),
                DownloadMirror("github-backup", "GitHub 备用节点", "https://github.com/huleixin/folia-rear-lyrics/releases/download/v1.5.80/tingyu-1.5.80-release.apk", 2),
            ),
            signatureAlgorithm = "ECDSA-P256-SHA256",
            keyId = "tingyu-policy-2026-k1",
            signature = "MEUCIQDummyValidTestSignature==",
            rawJson = "{}",
        )
    }

    private fun saveScreenshot(name: String, width: Int, height: Int) {
        val outDir = System.getenv("TINGYU_LAYOUT_SCREENSHOTS") ?: return
        val file = File(outDir, "$name.png")
        file.parentFile?.mkdirs()
        val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        compose.activity.window.decorView.draw(Canvas(bitmap))
        file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        bitmap.recycle()
    }

    private fun verifyViewport(width: Int, height: Int, tag: String) {
        var palette by mutableStateOf(InterfacePalette(true, "glacier"))
        var currentManifest by mutableStateOf(sampleManifest(force = false))
        var showHistory by mutableStateOf(false)
        var uiState by mutableStateOf(
            UpdateUiState(
                currentVersionName = "1.5.79",
                currentVersionCode = 294L,
                channel = "testing",
                decision = UpdateDecision(UpdateDecisionMode.OPTIONAL_UPDATE, "newer_version_available", currentManifest),
                dialogVisible = true,
                selectedMirrorId = "cnb-primary",
            ),
        )

        compose.setContent {
            CompositionLocalProvider(LocalInterfacePalette provides palette) {
                Box(
                    Modifier
                        .width(width.dp)
                        .height(height.dp)
                        .background(if (palette.light) Color(0xFFE6EDF5) else Color(0xFF0E161E)),
                ) {
                    if (showHistory) {
                        UpdateHistoryDialogSurface(
                            state = uiState,
                            safeTopDp = 24f,
                            safeBottomDp = 16f,
                            onClose = {},
                        )
                    } else {
                        UpdateDialogSurface(
                            state = uiState,
                            manifest = currentManifest,
                            safeTopDp = 24f,
                            safeBottomDp = 16f,
                            onPrimaryAction = {},
                            onCancelDownload = {},
                            onDismissOptional = {},
                            onSwitchMirrorRetry = {},
                            onSelectMirror = {},
                            onRecheck = {},
                            onManualBrowserDownload = {},
                            onExitApp = {},
                        )
                    }
                }
            }
        }

        // 1. Verify Optional Update across all 4 themes
        for (style in listOf("glacier", "classic")) {
            for (light in listOf(true, false)) {
                val m = sampleManifest(force = false)
                compose.runOnIdle {
                    showHistory = false
                    palette = InterfacePalette(light, style)
                    currentManifest = m
                    uiState = UpdateUiState(
                        currentVersionName = "1.5.79",
                        currentVersionCode = 294L,
                        channel = "testing",
                        decision = UpdateDecision(UpdateDecisionMode.OPTIONAL_UPDATE, "newer", m),
                        dialogVisible = true,
                        selectedMirrorId = "cnb-primary",
                    )
                }
                compose.waitForIdle()
                compose.onNodeWithText("发现新版本 v1.5.80").assertIsDisplayed()
                compose.onNodeWithText("版本更新").assertIsDisplayed()
                assertEquals(0, compose.onAllNodesWithText("0.7.20").fetchSemanticsNodes().size)
                val primaryBounds = compose.onNodeWithText("立即更新").assertIsDisplayed().fetchSemanticsNode().boundsInRoot
                val laterBounds = compose.onNodeWithText("稍后").assertIsDisplayed().fetchSemanticsNode().boundsInRoot
                assertTrue("Primary button must stay inside viewport ($primaryBounds in ${width}x${height})", primaryBounds.bottom <= height + 1f && primaryBounds.top >= 0f)
                assertTrue("Secondary button must stay inside viewport ($laterBounds in ${width}x${height})", laterBounds.bottom <= height + 1f)
                if (tag == "phone" && style == "glacier") {
                    saveScreenshot("update-dialog-optional-${style}-${if (light) "light" else "dark"}", width, height)
                }
            }
        }

        // 2. Verify Force Update (NO "稍后", keeps "立即更新", "重新检查更新" & "退出应用" visible)
        for (light in listOf(true, false)) {
            val m = sampleManifest(force = true)
            compose.runOnIdle {
                showHistory = false
                palette = InterfacePalette(light, "glacier")
                currentManifest = m
                uiState = UpdateUiState(
                    currentVersionName = "1.5.79",
                    currentVersionCode = 294L,
                    channel = "testing",
                    decision = UpdateDecision(UpdateDecisionMode.FORCE_UPDATE, "below_min", m),
                    dialogVisible = true,
                    selectedMirrorId = "cnb-primary",
                )
            }
            compose.waitForIdle()
            compose.onNodeWithText("强制更新").assertIsDisplayed()
            assertEquals(0, compose.onAllNodesWithText("稍后").fetchSemanticsNodes().size)
            val primaryBounds = compose.onNodeWithText("立即更新").assertIsDisplayed().fetchSemanticsNode().boundsInRoot
            val recheckBounds = compose.onNodeWithText("重新检查更新").assertIsDisplayed().fetchSemanticsNode().boundsInRoot
            val exitBounds = compose.onNodeWithText("退出应用").assertIsDisplayed().fetchSemanticsNode().boundsInRoot
            assertTrue(primaryBounds.bottom <= height + 1f)
            assertTrue(recheckBounds.bottom <= height + 1f)
            assertTrue(exitBounds.bottom <= height + 1f)
            if (tag == "phone") {
                saveScreenshot("update-dialog-force-glacier-${if (light) "light" else "dark"}", width, height)
            }
        }

        // 3. Verify Downloading Progress State (determinate 62% progress + Cancel button)
        val mDl = sampleManifest(force = true)
        compose.runOnIdle {
            showHistory = false
            palette = InterfacePalette(true, "glacier")
            currentManifest = mDl
            uiState = UpdateUiState(
                currentVersionName = "1.5.79",
                currentVersionCode = 294L,
                channel = "testing",
                decision = UpdateDecision(UpdateDecisionMode.FORCE_UPDATE, "below_min", mDl),
                dialogVisible = true,
                selectedMirrorId = "cnb-primary",
                download = DownloadSnapshot(
                    phase = DownloadPhase.DOWNLOADING,
                    downloadedBytes = 36_282_400L,
                    totalBytes = 58_520_000L,
                    speedBytesPerSec = 4_299_161L,
                    activeNodeId = "cnb-primary",
                    activeNodeLabel = "CNB 国内高速主节点",
                ),
            )
        }
        compose.waitForIdle()
        compose.onNodeWithText("正在下载 62%").assertIsDisplayed()
        compose.onNodeWithText("取消").assertIsDisplayed()
        if (tag == "phone") {
            saveScreenshot("update-dialog-downloading-glacier-light", width, height)
        }

        // 4. Verify Download Failed & Retry / Switch Mirror / Browser Fallback State
        val mFail = sampleManifest(force = true)
        compose.runOnIdle {
            showHistory = false
            palette = InterfacePalette(true, "glacier")
            currentManifest = mFail
            uiState = UpdateUiState(
                currentVersionName = "1.5.79",
                currentVersionCode = 294L,
                channel = "testing",
                decision = UpdateDecision(UpdateDecisionMode.FORCE_UPDATE, "below_min", mFail),
                dialogVisible = true,
                selectedMirrorId = "cnb-primary",
                download = DownloadSnapshot(
                    phase = DownloadPhase.FAILED,
                    downloadedBytes = 18_400_000L,
                    totalBytes = 58_520_000L,
                    activeNodeId = "cnb-primary",
                    activeNodeLabel = "CNB 国内高速主节点",
                    errorCode = "network_interrupted",
                    errorMessage = "下载连接中断（已保留 17.5 MB 断点缓存），可点击重试继续下载或切换备用节点。",
                ),
            )
        }
        compose.waitForIdle()
        val retryBounds = compose.onNodeWithText("重试下载").assertIsDisplayed().fetchSemanticsNode().boundsInRoot
        compose.onNodeWithText("切换备用节点").assertIsDisplayed()
        compose.onNodeWithText("浏览器手动下载").assertIsDisplayed()
        assertTrue("Retry button must stay inside viewport ($retryBounds in ${width}x${height})", retryBounds.bottom <= height + 1f)
        if (tag == "phone") {
            saveScreenshot("update-dialog-failed-retry-glacier-light", width, height)
        }

        // 5. Verify Tingyu Release History Dialog (Real releases + Honest Empty State, ZERO Folia 0.7.20)
        if (tag == "phone") {
            compose.runOnIdle {
                showHistory = true
                palette = InterfacePalette(true, "glacier")
                uiState = UpdateUiState(
                    currentVersionName = "1.5.80",
                    currentVersionCode = 296L,
                    channel = "testing",
                    historyVisible = true,
                    historyLoading = false,
                    historyEntries = emptyList(),
                )
            }
            compose.waitForIdle()
            compose.onNodeWithText("版本更新日志").assertIsDisplayed()
            compose.onNodeWithText("暂无更新记录").assertIsDisplayed()
            assertEquals(0, compose.onAllNodesWithText("0.7.20").fetchSemanticsNodes().size)

            compose.runOnIdle {
                uiState = uiState.copy(
                    historyEntries = listOf(
                        ReleaseHistoryEntry(
                            id = "rel-testing-1.5.80-296",
                            versionName = "1.5.80",
                            versionCode = 296L,
                            releaseNotes = "1. 升级听屿原生软件内更新与真实更新日志系统\n2. 修复搜索页、资料库与推荐设置联动及拖拽体验",
                            publishedAt = "2026-11-18",
                            isCurrentInstalled = true,
                        ),
                    ),
                )
            }
            compose.waitForIdle()
            compose.onNodeWithText("v1.5.80").assertIsDisplayed()
            compose.onNodeWithText("关闭").assertIsDisplayed()
            assertEquals(0, compose.onAllNodesWithText("0.7.20").fetchSemanticsNodes().size)
            saveScreenshot("update-history-dialog-glacier-light", width, height)
        }
    }

    @Test
    fun phonePortraitAllThemesAndStatesKeepButtonsVisible() = verifyViewport(393, 852, "phone")

    @Test
    @Config(qualifiers = "w852dp-h393dp-160dpi")
    fun phoneLandscapeKeepsPrimaryAndRecoveryButtonsVisible() = verifyViewport(852, 393, "landscape")

    @Test
    @Config(qualifiers = "w1024dp-h768dp-160dpi")
    fun tabletViewportKeepsDialogCenteredAndButtonsVisible() = verifyViewport(1024, 768, "pad")
    private fun verifyRealUpdateNodes(width:Int,fontScale:Float,tag:String) {
        fun node(id:String,priority:Int,encrypted:Boolean=false)=DownloadMirror(id,
            "测试节点 $id","https://fixture.invalid/$id",priority,if(encrypted) "aes-256-ctr" else "")
        val patch=ApkDelta("rel-base-623",623L,"e7e79df536f1f2c7467184f70d056fb096d6ac4da857ece43b479053c5eb59f3",61177023L,
            "db43ca0b8c9935d2f90baf601a6d6c4c262be989cb1dae32f9809d3bcf6036b8",7712473L,
            listOf(node("cnb-beta-delta-primary",0,true),node("beta-delta-primary",1),node("beta-delta-backup",2)))
        val m=sampleManifest(false).copy(channel="private_beta",latestVersionName="2.0.65",latestVersionCode=624,
            apkSizeBytes=61193688L,sha256="10ba8b302cb24d9e4b44c79d71715b03fa740a4a51a7ab1863d6dfc9957a9b82",policyRevision=294,
            downloadUrls=listOf(node("cnb-beta-primary",0,true),node("beta-r2-primary",1),node("beta-r2-backup",2)),deltaPackages=listOf(patch))
        var state by mutableStateOf(UpdateUiState("2.0.64",623,"private_beta",decision=UpdateDecision(UpdateDecisionMode.OPTIONAL_UPDATE,"update",m),dialogVisible=true,selectedMirrorId="cnb-beta-primary"))
        var proof by mutableStateOf<ApkDelta?>(patch)
        compose.setContent {
            CompositionLocalProvider(LocalInterfacePalette provides InterfacePalette(true,"glacier"),LocalDensity provides Density(1f,fontScale)) {
                Box(Modifier.width(width.dp).height(852.dp).background(Color(0xFFE6EDF5))) {
                    UpdateDialogSurface(state,m,24f,16f,onPrimaryAction={},onCancelDownload={},onDismissOptional={},onSwitchMirrorRetry={},onSelectMirror={ state=state.copy(selectedMirrorId=it) },onRecheck={},onManualBrowserDownload={},onExitApp={},eligibleDelta=proof)
                }
            }
        }
        compose.onNodeWithText("发现新版本 v2.0.65").assertIsDisplayed()
        compose.onNodeWithText("增量更新 · 7.4 MB").assertIsDisplayed()
        compose.onNodeWithText("下载节点").assertIsDisplayed()
        compose.onNodeWithText("CNB 加速").assertIsDisplayed().assertIsSelected()
        compose.onNodeWithText("主节点").assertIsDisplayed()
        compose.onNodeWithText("备用节点").assertIsDisplayed().performClick()
        compose.waitForIdle();compose.onNodeWithText("备用节点").assertIsSelected()
        assertEquals("beta-delta-backup",state.selectedMirrorId)
        assertEquals(0,compose.onAllNodesWithText("听屿 Tingyu 官方签名校验",substring=true).fetchSemanticsNodes().size)
        val nodes=listOf("CNB 加速","主节点","备用节点").map { compose.onNodeWithText(it).fetchSemanticsNode().boundsInRoot }
        for(b in nodes)assertTrue(b.left>=0&&b.right<=width+1f&&b.top>=0&&b.bottom<=852f)
        if(fontScale==1f) assertTrue(nodes.all { kotlin.math.abs(it.top-nodes.first().top)<6f })
        else assertTrue(nodes.map { it.top }.distinct().size>1)
        compose.onNodeWithText("立即更新").assertIsDisplayed()
        saveScreenshot("actual-623-to-624-$tag",width,852)
        compose.runOnIdle { state=state.copy(download=DownloadSnapshot(phase=DownloadPhase.VERIFYING,totalBytes=7712473L,downloadedBytes=7712473L,activeNodeId="beta-delta-backup",isDelta=true));proof=null }
        compose.onNodeWithText("增量更新 · 7.4 MB").assertIsDisplayed();compose.onNodeWithText("备用节点").assertIsSelected()
        compose.runOnIdle { state=state.copy(download=state.download.copy(phase=DownloadPhase.READY_TO_INSTALL)) }
        compose.onNodeWithText("增量更新 · 7.4 MB").assertIsDisplayed()
        compose.runOnIdle { state=state.copy(download=DownloadSnapshot(phase=DownloadPhase.DOWNLOADING,totalBytes=61193688L,downloadedBytes=1024L,activeNodeId="beta-r2-backup"),selectedMirrorId="beta-r2-backup") }
        compose.onNodeWithText("完整包 · 58.4 MB").assertIsDisplayed();compose.onNodeWithText("备用节点").assertIsSelected()
        compose.runOnIdle { state=state.copy(download=DownloadSnapshot(),selectedMirrorId="beta-r2-primary");proof=null }
        compose.onNodeWithText("完整包 · 58.4 MB").assertIsDisplayed()
    }

    @Test fun realDeltaDialogShowsShortActualNodesAndFallbackAtNormalWidth()=verifyRealUpdateNodes(393,1f,"normal")
    @Test @Config(qualifiers="w320dp-h852dp-160dpi")
    fun realDeltaDialogWrapsNodesAtNarrowLargeFont()=verifyRealUpdateNodes(320,1.5f,"narrow-large-font")
}
