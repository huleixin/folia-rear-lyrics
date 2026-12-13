package io.github.huleixin.tingyu.chrome

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import io.github.huleixin.tingyu.update.UpdateTrustAnchors
import java.util.concurrent.TimeUnit

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/CommunityGroupsRepository.kt
// 多 QQ 交流群本地轻量缓存与低频同步：
// 1. 打开页面优先秒出本地最近一次成功缓存；首次启动无缓存时使用内置一群、二群兜底配置。
// 2. 禁止每次进入页面都查库：默认 6 小时内命中缓存直接返回，失败后至少冷却 5 分钟。
// 3. 超时/断网/非 2xx 时保留最近一次有效缓存，绝不清空覆盖。

internal enum class CommunityGroupsSource { DEFAULT, CACHE, NETWORK }

internal data class CommunityGroupsState(
    val snapshot: CommunityGroupsSnapshot,
    val source: CommunityGroupsSource,
    val lastSuccessAtMs: Long,
)

internal object CommunityGroupsRepository {
    private const val PREFS_NAME = "tingyu_community_groups_v1"
    private const val KEY_GROUPS_JSON = "groups_json"
    private const val KEY_ETAG = "etag"
    private const val KEY_LAST_SUCCESS_AT = "last_success_at_ms"
    private const val KEY_LAST_ATTEMPT_AT = "last_attempt_at_ms"

    internal const val CACHE_TTL_MS = 6L * 3600_000L
    internal const val FAILURE_COOLDOWN_MS = 5L * 60_000L

    private val defaultHttpClient: OkHttpClient by lazy {
        OkHttpClient.Builder()
            .connectTimeout(4, TimeUnit.SECONDS)
            .readTimeout(5, TimeUnit.SECONDS)
            .callTimeout(7, TimeUnit.SECONDS)
            .build()
    }

    internal fun defaultSnapshot(): CommunityGroupsSnapshot = CommunityGroupsSnapshot(
        revision = 0L,
        footerHint = SupportConfig.defaultCommunityFooterHint,
        groups = SupportLinks.sortAndFilterVisible(SupportConfig.defaultCommunityGroups),
        updatedAt = 0L,
    )

    internal fun loadCachedOrDefault(context: Context): CommunityGroupsState {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val raw = prefs.getString(KEY_GROUPS_JSON, null)
        val parsed = SupportLinks.parseCommunityGroupsPayload(raw)
        val lastSuccess = prefs.getLong(KEY_LAST_SUCCESS_AT, 0L)
        return if (parsed != null) {
            CommunityGroupsState(
                snapshot = parsed,
                source = CommunityGroupsSource.CACHE,
                lastSuccessAtMs = lastSuccess,
            )
        } else {
            CommunityGroupsState(
                snapshot = defaultSnapshot(),
                source = CommunityGroupsSource.DEFAULT,
                lastSuccessAtMs = 0L,
            )
        }
    }

    internal fun shouldFetchFromNetwork(
        nowMs: Long,
        lastSuccessAtMs: Long,
        lastAttemptAtMs: Long,
        hasCachedSnapshot: Boolean,
        force: Boolean,
    ): Boolean {
        if (force) return true
        if (hasCachedSnapshot && lastSuccessAtMs > 0L && (nowMs - lastSuccessAtMs) < CACHE_TTL_MS) {
            return false
        }
        if (lastAttemptAtMs > 0L && (nowMs - lastAttemptAtMs) < FAILURE_COOLDOWN_MS) {
            return false
        }
        return true
    }

    suspend fun refreshIfNeeded(
        context: Context,
        force: Boolean = false,
        nowMsProvider: () -> Long = System::currentTimeMillis,
        urlsProvider: () -> List<String> = { UpdateTrustAnchors.communityGroupUrls() },
        httpClient: OkHttpClient = defaultHttpClient,
    ): CommunityGroupsState = withContext(Dispatchers.IO) {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val current = loadCachedOrDefault(context)
        val hasCached = current.source == CommunityGroupsSource.CACHE
        val lastSuccess = prefs.getLong(KEY_LAST_SUCCESS_AT, 0L)
        val lastAttempt = prefs.getLong(KEY_LAST_ATTEMPT_AT, 0L)
        val nowMs = nowMsProvider()

        if (!shouldFetchFromNetwork(nowMs, lastSuccess, lastAttempt, hasCached, force)) {
            return@withContext current
        }

        val currentEtag = prefs.getString(KEY_ETAG, null)?.takeIf { it.isNotBlank() }
        prefs.edit().putLong(KEY_LAST_ATTEMPT_AT, nowMs).apply()

        for (url in urlsProvider()) {
            val reqBuilder = Request.Builder()
                .url(url)
                .get()
                .header("User-Agent", "Tingyu-Android-Community/1.0")
            if (currentEtag != null && hasCached) {
                reqBuilder.header("If-None-Match", currentEtag)
            }
            try {
                httpClient.newCall(reqBuilder.build()).execute().use { res ->
                    if (res.code == 304 && hasCached) {
                        val freshSuccessAt = nowMsProvider()
                        prefs.edit().putLong(KEY_LAST_SUCCESS_AT, freshSuccessAt).apply()
                        return@withContext current.copy(lastSuccessAtMs = freshSuccessAt)
                    }
                    if (!res.isSuccessful) return@use
                    val bodyStr = res.body?.string() ?: return@use
                    val parsed = SupportLinks.parseCommunityGroupsPayload(bodyStr) ?: return@use
                    val freshSuccessAt = nowMsProvider()
                    val normalizedJson = SupportLinks.serializeCommunityGroupsPayload(parsed)
                    val newEtag = res.header("ETag").orEmpty()
                    prefs.edit()
                        .putString(KEY_GROUPS_JSON, normalizedJson)
                        .putString(KEY_ETAG, newEtag)
                        .putLong(KEY_LAST_SUCCESS_AT, freshSuccessAt)
                        .apply()
                    return@withContext CommunityGroupsState(
                        snapshot = parsed,
                        source = CommunityGroupsSource.NETWORK,
                        lastSuccessAtMs = freshSuccessAt,
                    )
                }
            } catch (_: Exception) {
                // Network error: try next endpoint, preserve existing cache without overwriting.
            }
        }
        current
    }

    internal fun clearCacheForTest(context: Context) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply()
    }
}
