package io.github.huleixin.tingyu.update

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
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.unit.dp
import io.github.huleixin.tingyu.chrome.InterfacePalette
import io.github.huleixin.tingyu.chrome.LocalInterfacePalette
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w393dp-h852dp-160dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class AnnouncementRichTextThemeTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private fun richDocSample(): RichTextDoc = RichTextDoc(
        schemaVersion = 1,
        blocks = listOf(
            RichBlock.Heading(1, listOf(RichRun("听屿 1.5.170 正式版更新", bold = true))),
            RichBlock.Callout("accent", listOf(RichRun("归屿样式全面完善，播放与设备兼容持续升级。"))),
            RichBlock.Heading(2, listOf(RichRun("新增功能", bold = true, color = "accent"))),
            RichBlock.ListBlock(
                ordered = false,
                items = listOf(
                    listOf(RichRun("新增「隐喻」歌词舞台", bold = true), RichRun("，支持水墨视觉节奏呈现。")),
                    listOf(RichRun("新增听屿合伙人 2 群", bold = true), RichRun("：优化交流群卡片展示与一键加群。")),
                ),
            ),
            RichBlock.Divider,
            RichBlock.Heading(2, listOf(RichRun("问题修复", bold = true))),
            RichBlock.Paragraph(listOf(RichRun("优化 USB 独占输出稳定性与平台账号登录页安全区域。"))),
        ),
    )

    @Test
    fun announcementPopupRendersRichTextAcrossAllLightAndDarkThemes() {
        var palette by mutableStateOf(InterfacePalette(true, "glacier"))
        val item = AnnouncementItem(
            id = "ann-stable-170",
            revision = 1,
            title = "听屿 v1.5.170 · 正式版发布",
            summary = "全新歌词舞台、归屿完善与交流群升级",
            kind = "notice",
            richContent = richDocSample(),
            scope = "stable",
            publishedAtEpochMs = 1795747200000L,
            primaryButton = AnnouncementButton("加入交流群", "open_route", "support_group"),
            secondaryButton = AnnouncementButton("我知道了", "close"),
        )

        compose.setContent {
            CompositionLocalProvider(LocalInterfacePalette provides palette) {
                Box(
                    Modifier
                        .width(393.dp)
                        .height(852.dp)
                        .background(if (palette.light) Color(0xFFE6EDF5) else Color(0xFF0E161E)),
                ) {
                    AnnouncementPopupDialog(
                        item = item,
                        nodeLabel = "CNB 主节点",
                        safeTopDp = 24f,
                        safeBottomDp = 16f,
                        onDismiss = {},
                        onButtonClick = { _, _ -> },
                    )
                }
            }
        }

        for (style in listOf("glacier", "classic")) {
            for (light in listOf(true, false)) {
                compose.runOnIdle { palette = InterfacePalette(light, style) }
                compose.waitForIdle()
                compose.onNodeWithText("官方公告").assertIsDisplayed()
                compose.onNodeWithText("听屿 v1.5.170 · 正式版发布").assertIsDisplayed()
                compose.onNodeWithText("新增功能").assertIsDisplayed()
                compose.onNodeWithText("加入交流群").assertIsDisplayed()
                compose.onNodeWithText("我知道了").assertIsDisplayed()
                val primaryBounds = compose.onNodeWithText("加入交流群").fetchSemanticsNode().boundsInRoot
                assertTrue("Button must stay inside viewport in $style/$light", primaryBounds.bottom <= 853f)
            }
        }
    }

    @Test
    fun updateDialogRendersRichNotesAcrossLightAndDarkThemes() {
        var palette by mutableStateOf(InterfacePalette(true, "glacier"))
        val manifest = UpdateManifest(
            schemaVersion = 1,
            appId = "io.github.huleixin.tingyu",
            channel = "stable",
            policyRevision = 14L,
            policyAction = "normal",
            updateEnabled = true,
            latestVersionName = "1.5.170",
            latestVersionCode = 386L,
            minSupportedVersionCode = 1L,
            releaseId = "rel-stable-1.5.170-386",
            gitCommit = "22ecdf01",
            releaseNotes = "听屿 1.5.170 正式版更新",
            richNotes = richDocSample(),
            publishedAt = "2026-11-27T10:00:00Z",
            publishedAtEpochMs = 1795747200000L,
            policyExpiresAt = "2026-12-27T10:00:00Z",
            policyExpiresAtEpochMs = 1798339200000L,
            offlineGraceHours = 168,
            apkSizeBytes = 62_000_000L,
            sha256 = "0".repeat(64),
            apkCertSha256 = "a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d",
            minSdk = 24,
            supportedAbis = listOf("arm64-v8a", "armeabi-v7a"),
            downloadUrls = listOf(DownloadMirror("cnb-primary", "CNB 国内高速主节点", "https://cnb.cool/tingyu-2026/releases/-/releases/download/v1.5.170/tingyu-1.5.170-release.apk", 1)),
            signatureAlgorithm = UpdateTrustAnchors.SIGNATURE_ALGORITHM,
            keyId = "tingyu-policy-2026-k1",
            signature = "test",
            rawJson = "{}",
        )
        val uiState = UpdateUiState(
            currentVersionName = "1.5.151",
            currentVersionCode = 367L,
            channel = "stable",
            decision = UpdateDecision(UpdateDecisionMode.OPTIONAL_UPDATE, "newer", manifest),
            dialogVisible = true,
            selectedMirrorId = "cnb-primary",
        )

        compose.setContent {
            CompositionLocalProvider(LocalInterfacePalette provides palette) {
                Box(Modifier.width(393.dp).height(852.dp)) {
                    UpdateDialogSurface(
                        state = uiState,
                        manifest = manifest,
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

        for (style in listOf("glacier", "classic")) {
            for (light in listOf(true, false)) {
                compose.runOnIdle { palette = InterfacePalette(light, style) }
                compose.waitForIdle()
                compose.onNodeWithText("发现新版本 v1.5.170").assertIsDisplayed()
                compose.onNodeWithText("新增功能").assertIsDisplayed()
                compose.onNodeWithText("立即更新").assertIsDisplayed()
            }
        }
    }
}
