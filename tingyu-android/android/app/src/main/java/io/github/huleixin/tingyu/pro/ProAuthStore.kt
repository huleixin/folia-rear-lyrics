package io.github.huleixin.tingyu.pro

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import org.json.JSONObject
import java.nio.charset.StandardCharsets
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec
import java.util.UUID
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

// android/app/src/main/java/io/github/huleixin/tingyu/pro/ProAuthStore.kt
// 听屿音效 Pro 独立设备身份与权益本地存储（与 private_beta 完全隔离）：
// 1. 生成独立随机 pro_install_id 与 Android Keystore ECDSA-P256 密钥对（用于服务端 PoP 验签）。
// 2. 使用 AES-256-GCM 加密保存 Pro 设备令牌，绝不保存明文卡密。

data class ProEntitlementRecord(
    val accountId: String = "",
    val deviceToken: String = "",
    val tier: String = "free", // "free" | "pro"
    val isPro: Boolean = false,
    val isLifetime: Boolean = false,
    val proExpiresAtMs: Long = 0L,
    val aiCallsRemaining: Int = 0,
    val paidAiCallsRemaining: Int = 0,
    val promoAiCallsRemaining: Int = 0,
    val promoCampaignId: String = "",
    val promoExpiresAtMs: Long = 0L,
    val entitlementSource: String = "free", // "free" | "promo_trial" | "paid_pro" | "internal_test"
    val aiTokensRemaining: Int = 0,
    val maxDevices: Int = 2,
    val isInternalTester: Boolean = false,
    val workshopAccess: Boolean = false,
    val hifiProActive: Boolean = false,
    val hifiIsLifetime: Boolean = false,
    val hifiExpiresAtMs: Long = 0L,
    val hifiSource: String = "free", // "free" | "hifi_card" | "full_pro" | "internal_test"
    val lastVerifiedAtMs: Long = 0L,
) {
    fun isCurrentlyPro(nowMs: Long = System.currentTimeMillis()): Boolean =
        isPro && tier == "pro" && (isLifetime || proExpiresAtMs == 0L || proExpiresAtMs > nowMs || promoExpiresAtMs > nowMs)

    fun isCurrentlyHifiPro(nowMs: Long = System.currentTimeMillis()): Boolean =
        isInternalTester || (hifiProActive && (hifiIsLifetime || hifiExpiresAtMs == 0L || hifiExpiresAtMs > nowMs))

    fun effectiveEntitlementScope(nowMs: Long = System.currentTimeMillis()): String {
        val sound = isCurrentlyPro(nowMs)
        val hifi = isCurrentlyHifiPro(nowMs)
        return when {
            sound && hifi -> "full_pro"
            hifi -> "hifi_pro"
            sound -> "sound_pro"
            else -> "free"
        }
    }

    fun effectiveHifiSource(nowMs: Long = System.currentTimeMillis()): String {
        if (isInternalTester) return "internal_test"
        if (!isCurrentlyHifiPro(nowMs)) return "free"
        return hifiSource.ifBlank { "hifi_card" }
    }

    fun effectivePromoCallsRemaining(nowMs: Long = System.currentTimeMillis()): Int =
        if (promoExpiresAtMs > nowMs) promoAiCallsRemaining.coerceAtLeast(0) else 0

    fun effectivePaidCallsRemaining(): Int =
        if (paidAiCallsRemaining > 0 || entitlementSource == "promo_trial") {
            paidAiCallsRemaining.coerceAtLeast(0)
        } else {
            (aiCallsRemaining - promoAiCallsRemaining).coerceAtLeast(0)
        }

    fun effectiveAiCallsRemaining(nowMs: Long = System.currentTimeMillis()): Int {
        if (promoCampaignId.isNotBlank() && promoExpiresAtMs > 0L && promoExpiresAtMs <= nowMs) {
            return effectivePaidCallsRemaining()
        }
        return aiCallsRemaining.coerceAtLeast(0)
    }

    fun effectiveEntitlementSource(nowMs: Long = System.currentTimeMillis()): String {
        if (isInternalTester) return "internal_test"
        if (!isCurrentlyPro(nowMs)) return "free"
        if (entitlementSource == "promo_trial" && promoExpiresAtMs <= nowMs) return "free"
        return entitlementSource.ifBlank { "paid_pro" }
    }

    fun toJson(nowMs: Long = System.currentTimeMillis()): JSONObject = JSONObject().apply {
        val active = isCurrentlyPro(nowMs)
        val src = effectiveEntitlementSource(nowMs)
        val hifiActive = isCurrentlyHifiPro(nowMs)
        val hifiSrc = effectiveHifiSource(nowMs)
        val scope = effectiveEntitlementScope(nowMs)
        put("accountId", accountId)
        put("tier", if (active) "pro" else "free")
        put("isPro", active)
        put("isLifetime", isLifetime)
        put("proExpiresAt", proExpiresAtMs)
        put("aiCallsRemaining", effectiveAiCallsRemaining(nowMs))
        put("paidAiCallsRemaining", effectivePaidCallsRemaining())
        put("promoAiCallsRemaining", effectivePromoCallsRemaining(nowMs))
        put("promoCampaignId", promoCampaignId)
        put("promoExpiresAt", promoExpiresAtMs)
        put("entitlementSource", src)
        put("aiTokensRemaining", aiTokensRemaining)
        put("maxDevices", maxDevices)
        put("isInternalTester", isInternalTester)
        put("workshopAccess", active && src != "promo_trial" && (workshopAccess || isLifetime || proExpiresAtMs == 0L || proExpiresAtMs > nowMs))
        put("hifiProActive", hifiActive)
        put("hifiIsLifetime", hifiIsLifetime || (hifiActive && hifiExpiresAtMs == 0L))
        put("hifiExpiresAt", hifiExpiresAtMs)
        put("hifiSource", hifiSrc)
        put("entitlementScope", scope)
        put("lastVerifiedAt", lastVerifiedAtMs)
        put("hasBoundDevice", deviceToken.isNotBlank())
    }
}

class ProAuthStore(context: Context) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    @Synchronized
    fun getOrCreateProInstallId(): String {
        val existing = prefs.getString(KEY_PRO_INSTALL_ID, null)
        if (!existing.isNullOrBlank() && UUID_V4_REGEX.matches(existing)) {
            return existing
        }
        val generated = UUID.randomUUID().toString()
        prefs.edit().putString(KEY_PRO_INSTALL_ID, generated).apply()
        return generated
    }

    @Synchronized
    fun getOrCreateDevicePublicKeySpki(): String = getOrCreateEcKeyPair().spkiBase64

    @Synchronized
    fun signPopPayload(payload: String): String {
        val kp = getOrCreateEcKeyPair()
        val sig = Signature.getInstance("SHA256withECDSA")
        sig.initSign(kp.privateKey)
        sig.update(payload.toByteArray(StandardCharsets.UTF_8))
        return Base64.encodeToString(sig.sign(), Base64.NO_WRAP)
    }

    @Synchronized
    fun saveEntitlement(record: ProEntitlementRecord) {
        val obj = JSONObject().apply {
            put("accountId", record.accountId)
            put("tier", record.tier)
            put("isPro", record.isPro)
            put("isLifetime", record.isLifetime)
            put("proExpiresAtMs", record.proExpiresAtMs)
            put("aiCallsRemaining", record.aiCallsRemaining)
            put("paidAiCallsRemaining", record.paidAiCallsRemaining)
            put("promoAiCallsRemaining", record.promoAiCallsRemaining)
            put("promoCampaignId", record.promoCampaignId)
            put("promoExpiresAtMs", record.promoExpiresAtMs)
            put("entitlementSource", record.entitlementSource)
            put("aiTokensRemaining", record.aiTokensRemaining)
            put("maxDevices", record.maxDevices)
            put("isInternalTester", record.isInternalTester)
            put("workshopAccess", record.workshopAccess)
            put("hifiProActive", record.hifiProActive)
            put("hifiIsLifetime", record.hifiIsLifetime)
            put("hifiExpiresAtMs", record.hifiExpiresAtMs)
            put("hifiSource", record.hifiSource)
            put("lastVerifiedAtMs", record.lastVerifiedAtMs)
        }
        prefs.edit()
            .putString(KEY_ENTITLEMENT_JSON, obj.toString())
            .putString(KEY_ENC_DEVICE_TOKEN, if (record.deviceToken.isNotBlank()) encryptSecret(record.deviceToken) else "")
            .apply()
    }

    /** Observe server refresh/revocation without exposing the encrypted device token. */
    fun observeEntitlement(onChanged: () -> Unit): SharedPreferences.OnSharedPreferenceChangeListener {
        val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, key ->
            if (key == KEY_ENTITLEMENT_JSON) onChanged()
        }
        prefs.registerOnSharedPreferenceChangeListener(listener)
        return listener
    }

    @Synchronized
    fun loadEntitlement(): ProEntitlementRecord {
        val rawJson = prefs.getString(KEY_ENTITLEMENT_JSON, null) ?: return ProEntitlementRecord()
        val encTok = prefs.getString(KEY_ENC_DEVICE_TOKEN, null).orEmpty()
        val token = if (encTok.isNotBlank()) decryptSecret(encTok).orEmpty() else ""
        return try {
            val obj = JSONObject(rawJson)
            ProEntitlementRecord(
                accountId = obj.optString("accountId", ""),
                deviceToken = token,
                tier = obj.optString("tier", "free"),
                isPro = obj.optBoolean("isPro", false),
                isLifetime = obj.optBoolean("isLifetime", false),
                proExpiresAtMs = obj.optLong("proExpiresAtMs", 0L),
                aiCallsRemaining = obj.optInt("aiCallsRemaining", 0),
                paidAiCallsRemaining = obj.optInt("paidAiCallsRemaining", 0),
                promoAiCallsRemaining = obj.optInt("promoAiCallsRemaining", 0),
                promoCampaignId = obj.optString("promoCampaignId", ""),
                promoExpiresAtMs = obj.optLong("promoExpiresAtMs", 0L),
                entitlementSource = obj.optString("entitlementSource", "free"),
                aiTokensRemaining = obj.optInt("aiTokensRemaining", 0),
                maxDevices = obj.optInt("maxDevices", 2),
                isInternalTester = obj.optBoolean("isInternalTester", false),
                workshopAccess = obj.optBoolean("workshopAccess", false),
                hifiProActive = obj.optBoolean("hifiProActive", false),
                hifiIsLifetime = obj.optBoolean("hifiIsLifetime", false),
                hifiExpiresAtMs = obj.optLong("hifiExpiresAtMs", 0L),
                hifiSource = obj.optString("hifiSource", "free"),
                lastVerifiedAtMs = obj.optLong("lastVerifiedAtMs", 0L),
            )
        } catch (_: Throwable) {
            ProEntitlementRecord()
        }
    }

    @Synchronized
    fun clearDeviceBinding() {
        prefs.edit().remove(KEY_ENTITLEMENT_JSON).remove(KEY_ENC_DEVICE_TOKEN).apply()
    }

    private data class EcKeyMaterial(val privateKey: PrivateKey, val spkiBase64: String)

    private fun getOrCreateEcKeyPair(): EcKeyMaterial {
        try {
            val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            val existingPriv = ks.getKey(KEYSTORE_EC_ALIAS, null) as? PrivateKey
            val existingCert = ks.getCertificate(KEYSTORE_EC_ALIAS)
            if (existingPriv != null && existingCert != null) {
                return EcKeyMaterial(existingPriv, Base64.encodeToString(existingCert.publicKey.encoded, Base64.NO_WRAP))
            }
            val kpg = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, ANDROID_KEYSTORE)
            val spec = KeyGenParameterSpec.Builder(KEYSTORE_EC_ALIAS, KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256)
                .build()
            kpg.initialize(spec)
            val kp: KeyPair = kpg.generateKeyPair()
            return EcKeyMaterial(kp.private, Base64.encodeToString(kp.public.encoded, Base64.NO_WRAP))
        } catch (_: Throwable) {
            // JVM 单元测试降级路径（无 AndroidKeyStore）
            val savedPriv = prefs.getString(KEY_FALLBACK_EC_PRIV, null)
            val savedPub = prefs.getString(KEY_FALLBACK_EC_PUB, null)
            if (!savedPriv.isNullOrBlank() && !savedPub.isNullOrBlank()) {
                val kf = KeyFactory.getInstance("EC")
                val priv = kf.generatePrivate(PKCS8EncodedKeySpec(Base64.decode(savedPriv, Base64.NO_WRAP)))
                return EcKeyMaterial(priv, savedPub)
            }
            val gen = KeyPairGenerator.getInstance("EC")
            gen.initialize(ECGenParameterSpec("secp256r1"))
            val kp = gen.generateKeyPair()
            val pubB64 = Base64.encodeToString(kp.public.encoded, Base64.NO_WRAP)
            val privB64 = Base64.encodeToString(kp.private.encoded, Base64.NO_WRAP)
            prefs.edit().putString(KEY_FALLBACK_EC_PUB, pubB64).putString(KEY_FALLBACK_EC_PRIV, privB64).apply()
            return EcKeyMaterial(kp.private, pubB64)
        }
    }

    private fun getOrCreateAesKey(): SecretKey {
        return try {
            val ks = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
            val existing = ks.getKey(KEYSTORE_AES_ALIAS, null) as? SecretKey
            if (existing != null) return existing
            val kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
            kg.init(
                KeyGenParameterSpec.Builder(KEYSTORE_AES_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .setKeySize(256)
                    .build(),
            )
            kg.generateKey()
        } catch (_: Throwable) {
            val saved = prefs.getString(KEY_FALLBACK_AES, null)
            if (!saved.isNullOrBlank()) {
                return javax.crypto.spec.SecretKeySpec(Base64.decode(saved, Base64.NO_WRAP), "AES")
            }
            val kg = KeyGenerator.getInstance("AES")
            kg.init(256)
            val sk = kg.generateKey()
            prefs.edit().putString(KEY_FALLBACK_AES, Base64.encodeToString(sk.encoded, Base64.NO_WRAP)).apply()
            sk
        }
    }

    private fun encryptSecret(plain: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, getOrCreateAesKey())
        val iv = cipher.iv
        val ct = cipher.doFinal(plain.toByteArray(StandardCharsets.UTF_8))
        return Base64.encodeToString(iv, Base64.NO_WRAP) + "." + Base64.encodeToString(ct, Base64.NO_WRAP)
    }

    private fun decryptSecret(encoded: String): String? = try {
        val parts = encoded.split(".")
        if (parts.size != 2) null
        else {
            val iv = Base64.decode(parts[0], Base64.NO_WRAP)
            val ct = Base64.decode(parts[1], Base64.NO_WRAP)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateAesKey(), GCMParameterSpec(128, iv))
            String(cipher.doFinal(ct), StandardCharsets.UTF_8)
        }
    } catch (_: Throwable) {
        null
    }

    companion object {
        private const val PREFS_NAME = "tingyu_pro_entitlement_v1"
        private const val KEY_PRO_INSTALL_ID = "pro_install_id"
        private const val KEY_ENTITLEMENT_JSON = "entitlement_json"
        private const val KEY_ENC_DEVICE_TOKEN = "enc_device_token"
        private const val KEY_FALLBACK_EC_PRIV = "fallback_ec_priv"
        private const val KEY_FALLBACK_EC_PUB = "fallback_ec_pub"
        private const val KEY_FALLBACK_AES = "fallback_aes"
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val KEYSTORE_EC_ALIAS = "tingyu_pro_pop_ecdsa_v1"
        private const val KEYSTORE_AES_ALIAS = "tingyu_pro_aes_v1"
        private val UUID_V4_REGEX = Regex("^[0-9a-fA-F-]{36}$")
    }
}
