package io.github.huleixin.tingyu.stagepro

import io.github.huleixin.tingyu.update.UpdatePolicy
import io.github.huleixin.tingyu.update.UpdateTrustAnchors
import org.json.JSONObject
import org.json.JSONArray
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.Signature
import java.security.spec.X509EncodedKeySpec
import android.util.Base64

internal const val MANIFEST_LIMIT = 8192
internal const val RULES_LIMIT = 131072
internal val PACK_FILE_LIMIT = RULES_LIMIT * 2 + MANIFEST_LIMIT
internal class PackException(val code: String) : Exception(code)
internal fun requirePack(condition: Boolean, code: String) {
    if (!condition) throw PackException(code)
}

internal data class StageProDescriptor(
    val raw: String,
    val revision: Int,
    val bytes: Int,
    val sha256: String,
) {
    val filename: String get() = "rules-$revision-$sha256.json"
}

internal class StageProPackPolicy(
    private val hostVersion: Int,
    private val trust: Map<String, String> = STAGE_PRO_TRUST,
    private val expectedChannel: String = "private_beta",
) {
    fun descriptor(raw: String): StageProDescriptor = try {
        requirePack(raw.toByteArray().size <= MANIFEST_LIMIT, "manifest_oversize")
        val root = JSONObject(raw)
        requirePack(root.keys().asSequence().toSet() == manifestKeys, "manifest_schema")
        requirePack(root.get("schemaVersion") == 1 && root.get("appId") == UpdateTrustAnchors.APP_ID &&
            root.get("kind") == "tingyu-stage-pro-data" && root.get("channel") == expectedChannel &&
            root.get("signatureAlgorithm") == UpdateTrustAnchors.SIGNATURE_ALGORITHM, "manifest_schema")
        val publicKey = trust[root.getString("keyId")] ?: throw PackException("manifest_signature")
        val spki = KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(decode(publicKey)))
        val ok = Signature.getInstance("SHA256withECDSA").run {
            initVerify(spki)
            update(UpdatePolicy.canonicalizeJsonObject(root, stripTopSignature = true).toByteArray())
            verify(decode(root.getString("signature")))
        }
        requirePack(ok, "manifest_signature")
        val minimum = root.strictInt("minVersionCode")
        val maximum = root.strictInt("maxVersionCode")
        requirePack(minimum > 0 && maximum >= minimum && hostVersion in minimum..maximum, "host_incompatible")
        val revision = root.strictInt("revision")
        val bytes = root.strictInt("bytes")
        val hash = root.getString("sha256")
        requirePack(revision > 0 && bytes in 1..RULES_LIMIT && SHA.matches(hash), "manifest_schema")
        StageProDescriptor(raw, revision, bytes, hash)
    } catch (e: PackException) { throw e }
      catch (_: Exception) { throw PackException("manifest_invalid") }

    fun rules(pack: StageProDescriptor, bytes: ByteArray): JSONObject {
        requirePack(bytes.size == pack.bytes && sha256(bytes) == pack.sha256, "data_integrity")
        return try {
            val root = JSONObject(bytes.decodeToString(throwOnInvalidSequence = true))
            requirePack(root.keys().asSequence().toSet() == setOf("revision", "styles") &&
                root.strictInt("revision") == pack.revision, "data_schema")
            val styles = root.getJSONObject("styles")
            requirePack(styles.length() in 1..128, "data_schema")
            for (name in styles.keys()) {
                requirePack(STYLE.matches(name), "data_schema")
                val values = styles.get(name) as? JSONArray ?: throw PackException("data_schema")
                requirePack(values.length() in 1..tags.size, "data_schema")
                val unique = mutableSetOf<String>()
                for (index in 0 until values.length()) {
                    val value = values.get(index) as? String ?: throw PackException("data_schema")
                    requirePack(value in tags && unique.add(value), "data_schema")
                }
            }
            root
        } catch (e: PackException) { throw e }
          catch (_: Exception) { throw PackException("data_schema") }
    }

    companion object {
        private val manifestKeys = setOf("schemaVersion", "appId", "kind", "channel", "revision", "bytes",
            "sha256", "minVersionCode", "maxVersionCode", "signatureAlgorithm", "keyId", "signature")
        // Resource-only, non-exportable workstation key; never accepted by the APK update verifier.
        private val STAGE_PRO_TRUST = mapOf(
            "tingyu-stage-pro-private-beta-k1" to "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEFE1WEl7zz3am5rpIvonZSYL1qmUVc8NWG/shrT0egtIYgV3oz/yhDgLMBLGIsr4pKD+jV643FWUB7iicafrjhg==",
        )
        private val STAGE_PRO_STABLE_TRUST = mapOf(
            "tingyu-stage-pro-stable-k1" to "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEbHJgTpCM88efxWaxoGeHS5IrMyMtNxC8mua+SpNdc8im0MV4L8T517TO5xcrokdnMPNs0wTZFCnvj3FVxfzBIg==",
        )

        @JvmStatic fun forChannel(hostVersion: Int, channel: String): StageProPackPolicy =
            if (channel == "private_beta") StageProPackPolicy(hostVersion, STAGE_PRO_TRUST, "private_beta")
            else StageProPackPolicy(hostVersion, STAGE_PRO_STABLE_TRUST, "stable")
        private val SHA = Regex("[a-f0-9]{64}")
        private val STYLE = Regex("[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}")
        private val tags = setOf("calm", "lyrical", "dynamic", "romantic", "dreamy", "rhythmic", "minimal", "atmospheric")
        internal fun encode(bytes: ByteArray): String = Base64.encodeToString(bytes, Base64.NO_WRAP)
        internal fun decode(value: String): ByteArray = Base64.decode(value, Base64.DEFAULT)
        internal fun sha256(bytes: ByteArray): String =
            MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        private fun JSONObject.strictInt(key: String): Int = get(key) as? Int ?: throw PackException("integer_required")
    }
}


