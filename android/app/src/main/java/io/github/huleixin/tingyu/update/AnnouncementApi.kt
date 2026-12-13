package io.github.huleixin.tingyu.update

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import okio.ByteString.Companion.decodeBase64
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

// android/app/src/main/java/io/github/huleixin/tingyu/update/AnnouncementApi.kt
// 运营公告双节点拉取（CNB 国内加速主节点 -> Cloudflare 备用节点）、签名验证、双节点图片 SHA-256 校验与匿名指标上报。

class AnnouncementApi(
    private val httpClient: OkHttpClient = defaultHttpClient(),
) {
    sealed class FeedFetchResult {
        data class Success(
            val nodeId: String,
            val nodeLabel: String,
            val feed: AnnouncementFeed,
        ) : FeedFetchResult()
        data class Failure(val reason: String) : FeedFetchResult()
    }

    suspend fun fetchPublicFeed(
        minAcceptedRevision: Long,
        nowMs: Long = System.currentTimeMillis(),
    ): FeedFetchResult = withContext(Dispatchers.IO) {
        val nodes = UpdateTrustAnchors.publicAnnouncementEndpoints().sortedBy { it.priority }
        var bestNode: UpdateEndpointNode? = null
        var bestFeed: AnnouncementFeed? = null
        var lastError = "network_unreachable"

        for (node in nodes) {
            val raw = fetchText(node.url)
            if (raw == null) {
                lastError = "node_${node.id}_unreachable"
                continue
            }
            when (val res = AnnouncementPolicy.verifyFeed(raw)) {
                is AnnouncementPolicy.FeedVerifyResult.Invalid -> {
                    lastError = "${node.id}_${res.code}"
                }
                is AnnouncementPolicy.FeedVerifyResult.Valid -> {
                    val f = res.feed
                    if (f.channel != "public" || f.expiresAtEpochMs <= nowMs || f.feedRevision < minAcceptedRevision) {
                        lastError = "${node.id}_stale_or_expired"
                        continue
                    }
                    if (bestFeed == null || f.feedRevision > bestFeed.feedRevision) {
                        bestFeed = f
                        bestNode = node
                    }

                }
            }
        }
        if (bestFeed != null && bestNode != null) {
            FeedFetchResult.Success(bestNode.id, bestNode.label, bestFeed)
        } else {
            FeedFetchResult.Failure(lastError)
        }
    }

    suspend fun fetchVerifiedImageBytes(
        cnbUrl: String,
        cfUrl: String,
        expectedSha256: String = "",
    ): ByteArray? = withContext(Dispatchers.IO) {
        val alternate = cfUrl.toHttpUrlOrNull()?.takeIf {
            it.host == "feedback.20262000.xyz" && it.encodedPath.startsWith("/api/beta/announcements/images/")
        }?.newBuilder()?.host("tingyu-feedback-api.2473297053.workers.dev")?.build()?.toString()
        val urls = listOfNotNull(cnbUrl, cfUrl, alternate).filter { it.startsWith("https://") }.distinct()
        for (url in urls) {
            val parsedUrl = url.toHttpUrlOrNull() ?: continue
            val fragment = parsedUrl.fragment
            val encrypted = fragment?.startsWith("ty-ann-v1=") == true
            if (encrypted && (parsedUrl.host != "cnb.cool" ||
                !parsedUrl.encodedPath.startsWith("/tingyu-2026/releases/-/git/raw/main/beta-vault/announcement-images/"))
            ) continue
            // The fragment is a key from the verified, device-scoped feed. It never goes to the asset host.
            val req = Request.Builder()
                .url(parsedUrl.newBuilder().fragment(null).build())
                .get()
                .header("User-Agent", "Tingyu-Android-AnnImage/1.0")
                .build()
            try {
                httpClient.newCall(req).execute().use { res ->
                    if (!res.isSuccessful) return@use
                    val body = res.body ?: return@use
                    val maxBytes = 4L * 1024 * 1024
                    if (body.contentLength() > maxBytes) return@use
                    val buffer = okio.Buffer()
                    val source = body.source()
                    while (buffer.size <= maxBytes && source.read(buffer, minOf(8192L, maxBytes + 1 - buffer.size)) != -1L) { }
                    if (buffer.size == 0L || buffer.size > maxBytes) return@use
                    val downloaded = buffer.readByteArray()
                    val bytes = if (encrypted) decryptPrivateImage(downloaded, fragment.orEmpty()) ?: return@use else downloaded
                    if (expectedSha256.isNotBlank()) {
                        val sha = MessageDigest.getInstance("SHA-256")
                            .digest(bytes)
                            .joinToString("") { "%02x".format(it) }
                        if (!sha.equals(expectedSha256, ignoreCase = true)) return@use
                    }
                    return@withContext bytes
                }
            } catch (_: Exception) { }
        }
        null
    }

    suspend fun reportMetric(
        announcementId: String,
        event: String,
        anonKey: String,
    ) = withContext(Dispatchers.IO) {
        val payload = JSONObject().apply {
            put("announcementId", announcementId)
            put("event", event)
            put("anonKey", anonKey)
        }.toString()
        for (url in UpdateTrustAnchors.announcementMetricUrls()) {
            val req = Request.Builder()
                .url(url)
                .post(payload.toRequestBody(JSON_MEDIA))
                .header("User-Agent", "Tingyu-Android-AnnMetric/1.0")
                .build()
            try {
                httpClient.newCall(req).execute().use { res ->
                    if (res.isSuccessful) return@withContext
                }
            } catch (_: Exception) { }
        }
    }

    private fun fetchText(url: String): String? {
        val req = Request.Builder()
            .url(url)
            .get()
            .header("Accept", "application/json")
            .header("Cache-Control", "no-cache")
            .header("User-Agent", "Tingyu-Android-Announcement/1.0")
            .build()
        return try {
            httpClient.newCall(req).execute().use { res ->
                if (!res.isSuccessful) null else res.body?.string()?.takeIf { it.isNotBlank() }
            }
        } catch (_: Exception) {
            null
        }
    }

    companion object {
        internal fun decryptPrivateImage(bytes: ByteArray, fragment: String): ByteArray? = runCatching {
            val fields = fragment.removePrefix("ty-ann-v1=").split('.')
            require(fragment.startsWith("ty-ann-v1=") && fields.size == 2)
            val key = requireNotNull(fields[0].decodeBase64()).toByteArray()
            val iv = requireNotNull(fields[1].decodeBase64()).toByteArray()
            require(key.size == 32 && iv.size == 12)
            Cipher.getInstance("AES/GCM/NoPadding").run {
                init(Cipher.DECRYPT_MODE, SecretKeySpec(key, "AES"), GCMParameterSpec(128, iv))
                doFinal(bytes)
            }
        }.getOrNull()

        private val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()
        fun defaultHttpClient(): OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(6, TimeUnit.SECONDS)
            .readTimeout(10, TimeUnit.SECONDS)
            .followRedirects(true)
            .build()
    }
}
