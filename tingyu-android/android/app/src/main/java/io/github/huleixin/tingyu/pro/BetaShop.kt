package io.github.huleixin.tingyu.pro

import io.github.huleixin.tingyu.BuildConfig
import io.github.huleixin.tingyu.update.BetaAuthStore
import okhttp3.Request
import okio.Buffer
import org.json.JSONObject
import java.security.MessageDigest
import java.util.UUID

internal object BetaShop {
    val origin = BuildConfig.BETA_SHOP_ORIGIN
    val enabled get() = origin.isNotEmpty()
    val storageSuffix get() = if (enabled) "_beta_shop" else ""

    fun authorize(request: Request, betaStore: BetaAuthStore): Request? {
        if ("${request.url.scheme}://${request.url.host}" != origin || request.url.port != 443 ||
            request.url.encodedQuery != null
        ) return null
        val record = betaStore.loadAuthorization()?.takeIf { it.isCurrentlyValid() } ?: return null
        val installId = betaStore.getOrCreateBetaInstallId()
        val buffer = Buffer()
        request.body?.writeTo(buffer)
        val proof = JSONObject()
            .put("installId", installId)
            .put("scope", "tingyu-beta-shop")
            .put("method", request.method)
            .put("path", request.url.encodedPath)
            .put("bodyHash", sha256(buffer.readByteArray()))
            .toString()
        val timestamp = System.currentTimeMillis()
        val nonce = UUID.randomUUID().toString()
        val canonical = "POST|/api/beta/verify|$installId|$timestamp|$nonce|${sha256(proof.toByteArray(Charsets.UTF_8))}"
        return request.newBuilder()
            .header("X-Tingyu-Shop-Proof", proof)
            .header("X-Tingyu-Shop-Token", record.deviceToken)
            .header("X-Tingyu-Shop-Timestamp", timestamp.toString())
            .header("X-Tingyu-Shop-Nonce", nonce)
            .header("X-Tingyu-Shop-Signature", betaStore.signPopPayload(canonical))
            .build()
    }

    private fun sha256(bytes: ByteArray): String =
        MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
}
