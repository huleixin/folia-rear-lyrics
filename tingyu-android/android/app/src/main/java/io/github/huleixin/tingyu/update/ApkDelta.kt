package io.github.huleixin.tingyu.update

import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import org.json.JSONObject
import java.io.File

/** A difference is an optional, signed transport for the exact same target APK, never an installable package. */
data class ApkDelta(
    val baseReleaseId: String,
    val baseVersionCode: Long,
    val baseSha256: String,
    val baseSizeBytes: Long,
    val patchSha256: String,
    val patchSizeBytes: Long,
    val mirrors: List<DownloadMirror>,
)

internal object DeltaPolicy {
    const val ALGORITHM = "hdiffpatch-sd-zlib-v1"
    const val MAX_APK_BYTES = 512L * 1024L * 1024L
    const val MAX_PATCH_BYTES = 32L * 1024L * 1024L
    const val STORAGE_RESERVE_BYTES = 32L * 1024L * 1024L
    private val hex = Regex("^[a-f0-9]{64}$")
    private val releaseId = Regex("^[A-Za-z0-9._-]{1,96}$")
    private val id = Regex("^[A-Za-z0-9_-]{1,64}$")

    /**
     * Parse only after the whole manifest signature has passed. An absent, unsupported or malformed
     * extension must never break old full-package updates; unknown entries are ignored.
     */
    fun parse(root: JSONObject): List<ApkDelta> {
        if (!root.optBoolean("updateEnabled")) return emptyList()
        val channel = root.optString("channel")
        if (channel != "stable" && channel != "private_beta") return emptyList()
        val targetCode = root.optLong("latestVersionCode")
        val targetSize = root.optLong("apkSizeBytes")
        val targetHash = root.optString("sha256")
        val targetId = root.optString("releaseId")
        if (targetSize !in 1..MAX_APK_BYTES || !hex.matches(targetHash) || !releaseId.matches(targetId)) return emptyList()
        val list = root.optJSONArray("deltaPackages") ?: return emptyList()
        if (list.length() > 5) return emptyList()
        val out = mutableListOf<ApkDelta>()
        for (i in 0 until list.length()) {
            val d = list.optJSONObject(i) ?: continue
            if (d.optString("algorithm") != ALGORITHM || d.optString("channel") != channel ||
                d.optString("targetReleaseId") != targetId || d.optLong("targetVersionCode") != targetCode ||
                d.optString("targetSha256") != targetHash) continue
            val baseId = d.optString("baseReleaseId")
            val baseCode = d.optLong("baseVersionCode")
            val baseSha = d.optString("baseSha256")
            val baseSize = d.optLong("baseSizeBytes")
            val patchSha = d.optString("patchSha256")
            val patchSize = d.optLong("patchSizeBytes")
            if (!releaseId.matches(baseId) || baseCode < 1 || baseCode >= targetCode ||
                !hex.matches(baseSha) || !hex.matches(patchSha) || baseSize !in 1..MAX_APK_BYTES ||
                patchSize !in 1..MAX_PATCH_BYTES || patchSize * 10 > targetSize * 7 ||
                out.any { it.baseVersionCode == baseCode && it.baseSha256 == baseSha }) continue
            val urls = d.optJSONArray("downloadUrls") ?: continue
            if (urls.length() !in 1..3) continue
            val mirrors = mutableListOf<DownloadMirror>()
            for (j in 0 until urls.length()) {
                val entry = urls.optJSONObject(j) ?: continue
                val mid = entry.optString("id")
                val url = entry.optString("url").toHttpUrlOrNull() ?: continue
                val label = entry.optString("label")
                if (!id.matches(mid) || label.isBlank() || label.length > 64 || url.scheme != "https" ||
                    url.encodedUsername.isNotEmpty() || url.encodedPassword.isNotEmpty() ||
                    url.fragment != null || !entry.optString("encoding").isBlank()) continue
                // Beta plaintext only travels through the existing authenticated download endpoint
                // with a purpose-specific ticket, NEVER a public asset or full-APK endpoint.
                if (channel == "private_beta" &&
                    (url.host !in setOf("feedback.20262000.xyz", "tingyu-feedback-api.2473297053.workers.dev") ||
                        url.port != 443 || url.encodedPath != "/api/beta/delta" ||
                        url.queryParameter("token").isNullOrBlank())) continue
                if (channel == "stable" && (
                    url.encodedPath.startsWith("/api/beta/") || url.queryParameter("token") != null)) continue
                mirrors += DownloadMirror(mid, label, url.toString(), entry.optInt("priority", j + 1))
            }
            if (mirrors.isEmpty()) continue
            out += ApkDelta(baseId, baseCode, baseSha, baseSize, patchSha, patchSize,
                mirrors.distinctBy { it.id }.sortedBy { it.priority })
        }
        return out
    }

    fun select(manifest: UpdateManifest, currentVersionCode: Long, source: File, hasSplits: Boolean,
               sha256: (File) -> String = ApkVerifier::computeFileSha256): ApkDelta? {
        if (!manifest.updateEnabled || currentVersionCode >= manifest.latestVersionCode || hasSplits || !source.isFile) return null
        val candidates = manifest.deltaPackages.filter { it.baseVersionCode == currentVersionCode && it.baseSizeBytes == source.length() }
        if (candidates.isEmpty()) return null
        val actual = sha256(source)
        return candidates.filter { it.baseSha256 == actual }.minByOrNull { it.patchSizeBytes }
    }

    fun requiredSpace(delta: ApkDelta, targetBytes: Long): Long =
        STORAGE_RESERVE_BYTES + delta.patchSizeBytes + targetBytes +
            (if (delta.mirrors.any { it.encoding == "aes-256-ctr" }) delta.patchSizeBytes else 0L)
}

/** Loaded lazily only on a signed, matching delta. Missing ABI library falls back to full APK. */
internal object DeltaNative {
    init { System.loadLibrary("tingyu_apk_delta") }
    external fun apply(oldPath: String, patchPath: String, outputPath: String,
                       oldBytes: Long, patchBytes: Long, newBytes: Long): Int
}
