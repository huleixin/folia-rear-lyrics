package io.github.huleixin.tingyu.chrome

import android.content.ClipboardManager
import android.content.Context
import androidx.activity.ComponentActivity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.runBlocking
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.concurrent.atomic.AtomicInteger

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w393dp-h852dp-420dpi")
class SupportGroupSheetTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    private val context: Context get() = ApplicationProvider.getApplicationContext()

    @Before
    fun resetCache() {
        CommunityGroupsRepository.clearCacheForTest(context)
    }

    @Test
    fun repositoryUsesDefaultOnColdStartCachesSyncSupports304AndPreservesCacheOnFailure() = runBlocking {
        // 1. Cold start without cache uses built-in Group 2 & Group 1 defaults
        val cold = CommunityGroupsRepository.loadCachedOrDefault(context)
        assertEquals(CommunityGroupsSource.DEFAULT, cold.source)
        assertEquals(listOf("1053984987", "991539402"), cold.snapshot.groups.map { it.groupNumber })

        val reqCount = AtomicInteger(0)
        var mode = "v1"
        val bodyV1 = """
            {
              "schemaVersion": 1,
              "revision": 12,
              "footerHint": "各交流群交流内容一致，无需重复加入。",
              "groups": [
                {
                  "id": "tingyu-partner-2",
                  "name": "听屿合伙人 2 群",
                  "groupNumber": "1053984987",
                  "status": "recommended",
                  "sortOrder": 1,
                  "joinUrl": "${SupportConfig.qqGroup2Invite}"
                },
                {
                  "id": "tingyu-partner-1",
                  "name": "听屿合伙人 1 群",
                  "groupNumber": "991539402",
                  "status": "full",
                  "sortOrder": 2,
                  "joinUrl": "${SupportConfig.qqGroupInvite}"
                }
              ]
            }
        """.trimIndent()

        val client = OkHttpClient.Builder()
            .addInterceptor { chain ->
                reqCount.incrementAndGet()
                val req = chain.request()
                val inm = req.header("If-None-Match")
                when {
                    mode == "fail" -> {
                        Response.Builder()
                            .request(req)
                            .protocol(Protocol.HTTP_1_1)
                            .code(503)
                            .message("Service Unavailable")
                            .body("".toResponseBody("text/plain".toMediaType()))
                            .build()
                    }
                    inm == "\"etag-v1\"" -> {
                        Response.Builder()
                            .request(req)
                            .protocol(Protocol.HTTP_1_1)
                            .code(304)
                            .message("Not Modified")
                            .header("ETag", "\"etag-v1\"")
                            .body("".toResponseBody(null))
                            .build()
                    }
                    else -> {
                        Response.Builder()
                            .request(req)
                            .protocol(Protocol.HTTP_1_1)
                            .code(200)
                            .message("OK")
                            .header("ETag", "\"etag-v1\"")
                            .body(bodyV1.toResponseBody("application/json".toMediaType()))
                            .build()
                    }
                }
            }
            .build()

        val url = "https://feedback.20262000.xyz/api/public/community-groups"
        var clock = 1_795_720_000_000L

        // 2. First sync fetches v1 and caches it
        val synced = CommunityGroupsRepository.refreshIfNeeded(
            context = context,
            nowMsProvider = { clock },
            urlsProvider = { listOf(url) },
            httpClient = client,
        )
        assertEquals(CommunityGroupsSource.NETWORK, synced.source)
        assertEquals(12L, synced.snapshot.revision)
        assertEquals(CommunityGroupStatus.FULL, synced.snapshot.groups[1].status)
        assertEquals(1, reqCount.get())

        // 3. Re-entering within TTL makes ZERO HTTP calls
        clock += 60_000L
        val withinTtl = CommunityGroupsRepository.refreshIfNeeded(
            context = context,
            nowMsProvider = { clock },
            urlsProvider = { listOf(url) },
            httpClient = client,
        )
        assertEquals(CommunityGroupsSource.CACHE, withinTtl.source)
        assertEquals(1, reqCount.get())

        // 4. After TTL expires, conditional GET gets 304 and refreshes timestamp
        clock += CommunityGroupsRepository.CACHE_TTL_MS + 1000L
        val revalidated = CommunityGroupsRepository.refreshIfNeeded(
            context = context,
            nowMsProvider = { clock },
            urlsProvider = { listOf(url) },
            httpClient = client,
        )
        assertEquals(CommunityGroupsSource.CACHE, revalidated.source)
        assertEquals(12L, revalidated.snapshot.revision)
        assertEquals(2, reqCount.get())

        // 5. Network failure preserves last successful cache (never clears or corrupts it)
        mode = "fail"
        clock += CommunityGroupsRepository.CACHE_TTL_MS + 1000L
        val offline = CommunityGroupsRepository.refreshIfNeeded(
            context = context,
            nowMsProvider = { clock },
            urlsProvider = { listOf(url) },
            httpClient = client,
        )
        assertEquals(CommunityGroupsSource.CACHE, offline.source)
        assertEquals(listOf("1053984987", "991539402"), offline.snapshot.groups.map { it.groupNumber })
        assertEquals(3, reqCount.get())
    }

    @Test
    fun phoneUiDisplaysIndependentCardsJoinCopyFullDisableAndFallbackDialog() {
        val joined = mutableListOf<CommunityGroupInfo>()
        var failNextJoin = false
        val fullGroupSnapshot = CommunityGroupsSnapshot(
            revision = 2L,
            footerHint = SupportConfig.defaultCommunityFooterHint,
            groups = listOf(
                SupportConfig.defaultCommunityGroups[0],
                SupportConfig.defaultCommunityGroups[1].copy(status = CommunityGroupStatus.FULL),
            ),
        )
        var snapshotState by mutableStateOf(
            CommunityGroupsSnapshot(
                revision = 1L,
                footerHint = SupportConfig.defaultCommunityFooterHint,
                groups = SupportConfig.defaultCommunityGroups,
            ),
        )

        compose.setContent {
            CompositionLocalProvider(LocalInterfacePalette provides InterfacePalette(light = true, style = "classic")) {
                SupportGroupSheet(
                    copy = parseSupportCopy(null),
                    onDismiss = {},
                    overrideSnapshot = snapshotState,
                    onJoinGroup = { _, g ->
                        joined.add(g)
                        !failNextJoin
                    },
                )
            }
        }

        // Initial both groups + badges + footer
        compose.onNodeWithText("听屿合伙人 2 群").assertIsDisplayed()
        compose.onNodeWithText("推荐加入").assertIsDisplayed()
        compose.onNodeWithText("群号：1053984987").assertIsDisplayed()
        compose.onNodeWithText("听屿合伙人 1 群").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("即将满员").assertIsDisplayed()
        compose.onNodeWithText("群号：991539402").assertIsDisplayed()
        compose.onNodeWithText("各交流群交流内容一致，无需重复加入。").performScrollTo().assertIsDisplayed()

        // Copy Group 2 and Group 1 independently
        compose.onNodeWithTag("community-copy-tingyu-partner-2").performScrollTo().performClick()
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        assertEquals("1053984987", clipboard.primaryClip?.getItemAt(0)?.text?.toString())

        compose.onNodeWithTag("community-copy-tingyu-partner-1").performScrollTo().performClick()
        assertEquals("991539402", clipboard.primaryClip?.getItemAt(0)?.text?.toString())

        // Join Group 2 and Group 1 independently with exact URLs
        compose.onNodeWithTag("community-join-tingyu-partner-2").performScrollTo().performClick()
        compose.onNodeWithTag("community-join-tingyu-partner-1").performScrollTo().performClick()
        assertEquals(2, joined.size)
        assertEquals(SupportConfig.qqGroup2Invite, joined[0].joinUrl)
        assertEquals(SupportConfig.qqGroupInvite, joined[1].joinUrl)

        // Failed QQ launch shows browser & copy fallback dialog
        failNextJoin = true
        compose.onNodeWithTag("community-join-tingyu-partner-2").performScrollTo().performClick()
        compose.onNodeWithText("未检测到 QQ 或跳转失败").assertIsDisplayed()
        compose.onNodeWithText("使用浏览器打开").assertIsDisplayed()
        compose.onNodeWithText("关闭").performClick()

        // Full status disables Group 1 join button & guides user to Group 2
        compose.runOnIdle { snapshotState = fullGroupSnapshot }
        compose.onNodeWithTag("community-join-tingyu-partner-1").performScrollTo().assertIsNotEnabled()
        compose.onNodeWithTag("community-join-tingyu-partner-2").performScrollTo().assertIsEnabled()
        compose.onNodeWithText("该群已满员，推荐加入「听屿合伙人 2 群」").performScrollTo().assertIsDisplayed()
    }

    @Test
    @Config(sdk = [34], qualifiers = "w1100dp-h800dp-160dpi")
    fun tabletAndThemesGlacierDarkLightRenderCleanly() {
        var palette by mutableStateOf(InterfacePalette(light = false, style = "glacier"))
        compose.setContent {
            CompositionLocalProvider(
                LocalInterfacePalette provides palette,
                LocalPadWindow provides padLayoutWindow(1100f, 800f, 800f),
            ) {
                SupportGroupSheet(
                    copy = parseSupportCopy(null),
                    onDismiss = {},
                    overrideSnapshot = CommunityGroupsSnapshot(
                        revision = 1L,
                        footerHint = SupportConfig.defaultCommunityFooterHint,
                        groups = SupportConfig.defaultCommunityGroups,
                    ),
                )
            }
        }
        compose.onNodeWithTag("community-group-card-tingyu-partner-2").assertIsDisplayed()
        compose.onNodeWithTag("community-group-card-tingyu-partner-1").assertIsDisplayed()
        compose.onNodeWithText("各交流群交流内容一致，无需重复加入。").assertIsDisplayed()

        // Switch to Classic Dark & Glacier Light
        compose.runOnIdle { palette = InterfacePalette(light = false, style = "classic") }
        compose.onNodeWithTag("community-group-card-tingyu-partner-2").assertIsDisplayed()
        compose.runOnIdle { palette = InterfacePalette(light = true, style = "glacier") }
        compose.onNodeWithTag("community-group-card-tingyu-partner-1").assertIsDisplayed()
        assertTrue(SupportConfig.defaultCommunityGroups[0].status == CommunityGroupStatus.RECOMMENDED)
    }
}
