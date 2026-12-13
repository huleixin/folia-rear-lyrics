package io.github.huleixin.tingyu.update

import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.security.KeyFactory
import java.security.Signature
import java.security.spec.X509EncodedKeySpec

// android/app/src/main/java/io/github/huleixin/tingyu/update/AnnouncementPolicy.kt
// 独立运营公告验签与纯函数投递策略裁决（范围过滤、时间窗、频控、再次提醒与捐赠全局冷却）。

object AnnouncementPolicy {
    const val DONATION_GLOBAL_COOLDOWN_MS = 24 * 3600_000L
    const val ONE_DAY_MS = 24 * 3600_000L

    sealed class FeedVerifyResult {
        data class Valid(val feed: AnnouncementFeed) : FeedVerifyResult()
        data class Invalid(val code: String) : FeedVerifyResult()
    }

    data class DeliveryRecord(
        val seenRevision: Int = 0,
        val lastShownAtMs: Long = 0L,
    )

    private fun parseButton(obj: JSONObject?): AnnouncementButton? {
        if (obj == null) return null
        val label = obj.optString("label", "").trim()
        val action = obj.optString("action", "").trim()
        if (label.isEmpty() || action.isEmpty()) return null
        val target = obj.optString("target", "").trim()
        if (action == "open_url" && !target.startsWith("https://")) return null
        return AnnouncementButton(
            label = label,
            action = action,
            target = target,
            qrAssetId = obj.optString("qrAssetId", "").trim(),
            qrCnbUrl = obj.optString("qrCnbUrl", "").trim().takeIf { it.startsWith("https://") }.orEmpty(),
            qrCfUrl = obj.optString("qrCfUrl", "").trim().takeIf { it.startsWith("https://") }.orEmpty(),
        )
    }

    fun verifyFeed(
        rawJson: String,
        trustedKeysSpki: Map<String, String> = UpdateTrustAnchors.TRUSTED_PUBLIC_KEYS_SPKI,
        expectedAppId: String = UpdateTrustAnchors.APP_ID,
    ): FeedVerifyResult {
        val root = try {
            JSONObject(rawJson)
        } catch (_: Exception) {
            return FeedVerifyResult.Invalid("invalid_json")
        }
        if (root.optInt("schemaVersion", -1) != 1) return FeedVerifyResult.Invalid("unsupported_schema")
        val appId = root.optString("appId", "")
        if (appId != expectedAppId) return FeedVerifyResult.Invalid("app_id_mismatch")
        val channel = root.optString("channel", "")
        if (channel != "public" && channel != "private_beta") return FeedVerifyResult.Invalid("invalid_channel")
        val feedRevision = root.optLong("feedRevision", -1L)
        if (feedRevision < 1L) return FeedVerifyResult.Invalid("invalid_feed_revision")
        val publishedAt = root.optLong("publishedAtEpochMs", -1L)
        val expiresAt = root.optLong("expiresAtEpochMs", -1L)
        if (publishedAt <= 0L || expiresAt <= publishedAt) return FeedVerifyResult.Invalid("invalid_timestamps")

        val sigAlg = root.optString("signatureAlgorithm", "")
        if (sigAlg != UpdateTrustAnchors.SIGNATURE_ALGORITHM) return FeedVerifyResult.Invalid("unsupported_sig_alg")
        val keyId = root.optString("keyId", "").trim()
        val spkiB64 = trustedKeysSpki[keyId] ?: return FeedVerifyResult.Invalid("untrusted_key_id")
        val sigB64 = root.optString("signature", "").trim()
        if (sigB64.length < 64) return FeedVerifyResult.Invalid("missing_signature")

        val canonical = UpdatePolicy.canonicalizeJsonObject(root, stripTopSignature = true)
            .toByteArray(StandardCharsets.UTF_8)
        val sigOk = try {
            val pub = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(Base64.decode(spkiB64, Base64.DEFAULT)))
            val verifier = Signature.getInstance("SHA256withECDSA")
            verifier.initVerify(pub)
            verifier.update(canonical)
            verifier.verify(Base64.decode(sigB64, Base64.DEFAULT))
        } catch (_: Exception) {
            false
        }
        if (!sigOk) return FeedVerifyResult.Invalid("invalid_signature")

        val itemsArr = root.optJSONArray("items") ?: JSONArray()
        val items = mutableListOf<AnnouncementItem>()
        for (i in 0 until itemsArr.length()) {
            val it = itemsArr.optJSONObject(i) ?: continue
            val id = it.optString("id", "").trim()
            val title = it.optString("title", "").trim()
            val rich = RichTextParser.parse(it.optJSONObject("richContent")) ?: continue
            if (id.isEmpty() || title.isEmpty()) continue
            val targetArr = it.optJSONArray("targetDeviceIds")
            val targets = mutableListOf<String>()
            if (targetArr != null) {
                for (j in 0 until targetArr.length()) {
                    val d = targetArr.optString(j, "").trim()
                    if (d.isNotEmpty()) targets.add(d)
                }
            }
            items.add(
                AnnouncementItem(
                    id = id,
                    revision = it.optInt("revision", 1),
                    title = title,
                    summary = it.optString("summary", "").ifBlank { RichTextParser.toPlainText(rich).take(140) },
                    kind = it.optString("kind", "notice"),
                    richContent = rich,
                    scope = it.optString("scope", "all"),
                    minVersionCode = it.optLong("minVersionCode", 0L),
                    maxVersionCode = it.optLong("maxVersionCode", 0L),
                    targetDeviceIds = targets,
                    frequencyCap = it.optString("frequencyCap", "once_per_device"),
                    notifyAgain = it.optBoolean("notifyAgain", false),
                    priority = it.optInt("priority", 100),
                    startsAtEpochMs = it.optLong("startsAtEpochMs", 0L),
                    endsAtEpochMs = it.optLong("endsAtEpochMs", 0L),
                    publishedAtEpochMs = it.optLong("publishedAtEpochMs", publishedAt),
                    primaryButton = parseButton(it.optJSONObject("primaryButton")),
                    secondaryButton = parseButton(it.optJSONObject("secondaryButton")),
                )
            )
        }
        return FeedVerifyResult.Valid(
            AnnouncementFeed(
                schemaVersion = 1,
                appId = appId,
                channel = channel,
                feedRevision = feedRevision,
                publishedAtEpochMs = publishedAt,
                expiresAtEpochMs = expiresAt,
                items = items,
                keyId = keyId,
                signature = sigB64,
                rawJson = rawJson,
            )
        )
    }

    fun matchesTarget(
        item: AnnouncementItem,
        channel: String,
        versionCode: Long,
        betaDeviceId: String?,
        nowMs: Long,
    ): Boolean {
        if (item.startsAtEpochMs > 0L && nowMs < item.startsAtEpochMs) return false
        if (item.endsAtEpochMs > 0L && nowMs >= item.endsAtEpochMs) return false
        return when (item.scope) {
            "all" -> true
            "stable" -> channel == "stable" || channel == "testing"
            "private_beta" -> channel == "private_beta" && !betaDeviceId.isNullOrBlank()
            "specific_beta_devices" -> channel == "private_beta" && !betaDeviceId.isNullOrBlank() && betaDeviceId in item.targetDeviceIds
            "version_range" -> {
                val minOk = item.minVersionCode <= 0L || versionCode >= item.minVersionCode
                val maxOk = item.maxVersionCode <= 0L || versionCode <= item.maxVersionCode
                minOk && maxOk
            }
            else -> false
        }
    }

    fun selectPopupCandidate(
        items: List<AnnouncementItem>,
        channel: String,
        versionCode: Long,
        betaDeviceId: String?,
        nowMs: Long,
        deliveryFor: (String) -> DeliveryRecord,
        lastDonationShownAtMs: Long,
    ): AnnouncementItem? {
        return items
            .filter { matchesTarget(it, channel, versionCode, betaDeviceId, nowMs) }
            .filter { it.frequencyCap != "center_only" }
            .filter { item ->
                if (item.kind == "donation" && lastDonationShownAtMs > 0L && nowMs - lastDonationShownAtMs < DONATION_GLOBAL_COOLDOWN_MS) {
                    return@filter false
                }
                val rec = deliveryFor(item.id)
                when {
                    rec.lastShownAtMs == 0L -> true
                    item.notifyAgain && item.revision > rec.seenRevision -> true
                    item.frequencyCap == "once_per_day" -> (nowMs - rec.lastShownAtMs) >= ONE_DAY_MS
                    else -> false // once_per_device
                }
            }
            .sortedWith(compareByDescending<AnnouncementItem> { it.priority }.thenByDescending { it.publishedAtEpochMs })
            .firstOrNull()
    }
}
