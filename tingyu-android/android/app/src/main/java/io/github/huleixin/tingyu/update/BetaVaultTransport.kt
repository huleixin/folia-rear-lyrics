package io.github.huleixin.tingyu.update

import android.util.Base64
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import org.json.JSONObject

/** Keys are transient, device-envelope scoped, and never persisted into the live policy raw JSON. */
internal object BetaVaultTransport {
    data class Mirrors(val full: DownloadMirror? = null, val deltas: Map<String, DownloadMirror> = emptyMap())
    private val sha = Regex("^[a-f0-9]{64}$")

    fun select(live: UpdateManifest, envelope: JSONObject?, deviceId: String, now: Long,
               trust: Map<String,String> = UpdateTrustAnchors.TRUSTED_PUBLIC_KEYS_SPKI): Mirrors {
        // Live PoP + live policy verification happens before the caller invokes this method.
        if (envelope == null || live.channel != "private_beta" || !live.updateEnabled || live.policyExpiresAtEpochMs <= now ||
            envelope.optString("status") != "active" || envelope.optString("deviceId") != deviceId ||
            (envelope.optLong("expiresAtMs") > 0 && envelope.optLong("expiresAtMs") <= now)) return Mirrors()
        val transport = envelope.optJSONObject("vaultTransportPolicy") ?: return Mirrors()
        val signed = (UpdatePolicy.verifyManifest(transport.toString(), trust) as? ManifestVerifyResult.Valid)?.manifest
            ?: return Mirrors()
        if (signed.channel != live.channel || signed.releaseId != live.releaseId || signed.sha256 != live.sha256 ||
            signed.latestVersionCode != live.latestVersionCode || signed.apkSizeBytes != live.apkSizeBytes ||
            signed.apkCertSha256 != live.apkCertSha256 || signed.policyRevision != live.policyRevision ||
            signed.keyId != live.keyId || !signed.updateEnabled || signed.policyExpiresAtEpochMs <= now)
            return Mirrors()
        val vault = transport.optJSONObject("vaultTransport") ?: return Mirrors()
        if (vault.optString("deviceId") != deviceId || vault.optLong("expiresAtMs") <= now ||
            vault.optLong("expiresAtMs") > live.policyExpiresAtEpochMs || vault.optLong("generatedAtMs") > now + 120_000)
            return Mirrors()
        val full = vault.optJSONObject("full")?.takeIf { it.optString("apkSha256") == live.sha256 &&
            it.optLong("apkSizeBytes") == live.apkSizeBytes }?.let { parseMirror(it, "cnb-beta-primary", "CNB 国内加速") }
        val deltas = mutableMapOf<String,DownloadMirror>()
        val list = vault.optJSONArray("deltas")
        if (list != null && list.length() <= 5) for (i in 0 until list.length()) {
            val row = list.optJSONObject(i) ?: continue
            val patchSha = row.optString("patchSha256")
            val actual = live.deltaPackages.firstOrNull {
                it.patchSha256 == patchSha && it.patchSizeBytes == row.optLong("patchSizeBytes") &&
                    it.baseReleaseId == row.optString("baseReleaseId") &&
                    it.baseVersionCode == row.optLong("baseVersionCode") &&
                    it.baseSha256 == row.optString("baseSha256")
            } ?: continue
            parseMirror(row, "cnb-beta-delta-primary","CNB 国内增量节点")?.let { deltas[actual.patchSha256] = it }
        }
        return Mirrors(full,deltas)
    }

    private fun parseMirror(row: JSONObject,id: String,label: String): DownloadMirror? {
        val url = row.optString("url").toHttpUrlOrNull() ?: return null
        val key = row.optString("assetKeyB64")
        val iv = row.optString("ivB64")
        val cipherHash = row.optString("ciphertextSha256")
        if (url.scheme != "https" || url.host != "cnb.cool" || url.port != 443 ||
            !url.encodedPath.startsWith("/tingyu-2026/releases/-/releases/download/beta-vault/") ||
            !url.encodedPath.endsWith(".enc") || url.query != null || url.fragment != null ||
            url.encodedUsername.isNotEmpty() || url.encodedPassword.isNotEmpty() ||
            !sha.matches(cipherHash) || row.optString("encoding") != "aes-256-ctr") return null
        if (runCatching { Base64.decode(key, Base64.NO_WRAP).size }.getOrDefault(0) != 32 ||
            runCatching { Base64.decode(iv, Base64.NO_WRAP).size }.getOrDefault(0) != 16) return null
        return DownloadMirror(id,label,url.toString(),0,"aes-256-ctr",key,iv,cipherHash)
    }

    fun merge(live: UpdateManifest, mirrors: Mirrors): UpdateManifest {
        if (live.channel != "private_beta") return live
        return live.copy(
            downloadUrls = listOfNotNull(mirrors.full) + live.downloadUrls.filter { it.encoding.isEmpty() },
            deltaPackages = live.deltaPackages.map { delta ->
                delta.copy(mirrors = listOfNotNull(mirrors.deltas[delta.patchSha256]) +
                    delta.mirrors.filter { it.encoding.isEmpty() })
            },
        )
    }
}
