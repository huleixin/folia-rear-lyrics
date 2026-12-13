package io.github.huleixin.tingyu.pro

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.runBlocking
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.concurrent.atomic.AtomicInteger

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class ProSharedAiQuotaTest {
    private lateinit var context: Context
    private lateinit var store: ProAuthStore

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        store = ProAuthStore(context)
        store.clearDeviceBinding()
        store.clearSharedAiQuota()
    }

    @Test
    fun `uncached account shows unconfirmed null instead of raw account total 9978 then persists verified 176`() = runBlocking {
        store.saveEntitlement(
            ProEntitlementRecord(
                accountId = "pro_acc_quota",
                deviceToken = "tok_01234567890123456789012345678901",
                tier = "pro",
                isPro = true,
                isLifetime = true,
                aiCallsRemaining = 9978,
                paidAiCallsRemaining = 9976,
                promoAiCallsRemaining = 2,
                promoExpiresAtMs = System.currentTimeMillis() + 86_400_000L,
                entitlementSource = "paid_pro",
            ),
        )
        val statusCalls = AtomicInteger(0)
        val client = OkHttpClient.Builder()
            .addInterceptor { chain ->
                val req = chain.request()
                val url = req.url.toString()
                if (url.endsWith("/api/ai/tuner/status")) {
                    val call = statusCalls.incrementAndGet()
                    if (url.startsWith("https://primary.invalid")) {
                        // 验证主节点 503 自动故障转移至备节点
                        return@addInterceptor Response.Builder()
                            .request(req).protocol(Protocol.HTTP_1_1).code(503).message("Unavailable")
                            .body("{\"ok\":false,\"code\":\"upstream_down\"}".toResponseBody("application/json".toMediaType()))
                            .build()
                    }
                    Thread.sleep(35)
                    return@addInterceptor Response.Builder()
                        .request(req).protocol(Protocol.HTTP_1_1).code(200).message("OK")
                        .body(
                            JSONObject()
                                .put("ok", true)
                                .put("remoteEnabled", true)
                                .put("entitled", true)
                                .put("paletteSupported", true)
                                .put("remainingQuota", 176)
                                .put("availableQuota", 176)
                                .put("remainingDailyQuota", 200)
                                .put("remainingMonthlyQuota", 176)
                                .put("accountAiCallsRemaining", 9978)
                                .put("promoAiCallsRemaining", 2)
                                .toString()
                                .toResponseBody("application/json".toMediaType()),
                        )
                        .build()
                }
                Response.Builder()
                    .request(req).protocol(Protocol.HTTP_1_1).code(404).message("Not Found")
                    .body("{}".toResponseBody("application/json".toMediaType()))
                    .build()
            }
            .build()

        val manager = ProAuthManager(context, client)
        val (_, initial) = manager.loadInitialAuthoritativeState()
        // 首次无缓存时严禁闪出 9978，必须为 UNCONFIRMED + availableQuota == null
        assertEquals(SharedAiQuotaStatus.UNCONFIRMED, initial.status)
        assertNull(initial.availableQuota)
        assertEquals(9978, initial.accountTotalQuota)

        // 单飞去重：两个并发状态请求只发一轮双节点查询
        val nodes = listOf("https://primary.invalid", "https://backup.invalid")
        val r1 = async(Dispatchers.IO) { manager.sharedAiStatus(nodes) }
        val r2 = async(Dispatchers.IO) { manager.sharedAiStatus(nodes) }
        val res1 = r1.await()
        val res2 = r2.await()
        assertEquals(2, statusCalls.get()) // 1 round = primary(503) + backup(200)
        assertTrue(res1.optBoolean("ok"))
        assertEquals(176, res1.optInt("availableQuota"))
        assertEquals(176, res2.optInt("availableQuota"))

        val afterVerify = ProAuthManager.sharedAiState.value
        assertEquals(SharedAiQuotaStatus.READY, afterVerify.status)
        assertEquals(176, afterVerify.availableQuota)
        assertEquals(9978, afterVerify.accountTotalQuota)

        // 冷启动重进 / 新 Manager 实例先从本地确认缓存直接读到 176，不再显示待确认
        val freshManager = ProAuthManager(context, client)
        val (_, rehydrated) = freshManager.loadInitialAuthoritativeState()
        assertEquals(SharedAiQuotaStatus.READY, rehydrated.status)
        assertEquals(176, rehydrated.availableQuota)

        // 网络异常时保留最近一次已确认可用次数 176，标记同步状态错误
        val failingClient = OkHttpClient.Builder()
            .addInterceptor { throw java.io.IOException("offline") }
            .build()
        val offlineManager = ProAuthManager(context, failingClient)
        val offlineReply = offlineManager.sharedAiStatus(listOf("https://offline.invalid"))
        assertFalse(offlineReply.optBoolean("ok"))
        assertTrue(offlineReply.optBoolean("hasCachedQuota"))
        assertEquals(176, offlineReply.optInt("cachedAvailableQuota"))
        val afterOffline = ProAuthManager.sharedAiState.value
        assertEquals(SharedAiQuotaStatus.STALE_SYNC_ERROR, afterOffline.status)
        assertEquals(176, afterOffline.availableQuota)
        assertTrue(afterOffline.syncError.isNotBlank())

        // 解绑后立即清空旧账号通用额度缓存
        val unbindClient = OkHttpClient.Builder()
            .addInterceptor { chain ->
                val req = chain.request()
                Response.Builder()
                    .request(req).protocol(Protocol.HTTP_1_1).code(200).message("OK")
                    .body("{\"ok\":true}".toResponseBody("application/json".toMediaType()))
                    .build()
            }
            .build()
        val unbindManager = ProAuthManager(context, unbindClient)
        val unbindReply = unbindManager.unbindCurrentDevice(listOf("https://backup.invalid"))
        assertTrue(unbindReply.optBoolean("ok"))
        val afterUnbind = ProAuthManager.sharedAiState.value
        assertEquals(SharedAiQuotaStatus.UNAVAILABLE, afterUnbind.status)
        assertEquals(0, afterUnbind.availableQuota)
    }

    @Test
    fun `ai generation updates availableQuota and accountTotalQuota atomically`() = runBlocking {
        store.saveEntitlement(
            ProEntitlementRecord(
                accountId = "pro_acc_call",
                deviceToken = "tok_01234567890123456789012345678901",
                tier = "pro",
                isPro = true,
                isLifetime = true,
                aiCallsRemaining = 9978,
                paidAiCallsRemaining = 9976,
                promoAiCallsRemaining = 2,
                entitlementSource = "paid_pro",
            ),
        )
        val client = OkHttpClient.Builder()
            .addInterceptor { chain ->
                val req = chain.request()
                Response.Builder()
                    .request(req).protocol(Protocol.HTTP_1_1).code(200).message("OK")
                    .body(
                        JSONObject()
                            .put("ok", true)
                            .put("remainingQuota", 9977)
                            .put("availableQuota", 175)
                            .put("remainingDailyQuota", 199)
                            .put("remainingMonthlyQuota", 175)
                            .toString()
                            .toResponseBody("application/json".toMediaType()),
                    )
                    .build()
            }
            .build()
        val manager = ProAuthManager(context, client)
        manager.loadInitialAuthoritativeState()
        val callRes = manager.callProtectedAiTuner(JSONObject().put("prompt", "warm vocal"), listOf("https://backup.invalid"))
        assertTrue(callRes.optBoolean("ok"))
        val state = ProAuthManager.sharedAiState.value
        assertEquals(SharedAiQuotaStatus.READY, state.status)
        assertEquals(175, state.availableQuota)
        assertEquals(9977, state.accountTotalQuota)
        assertEquals(199, state.dailyRemaining)
        assertEquals(175, state.monthlyRemaining)
    }
}
