package io.github.huleixin.tingyu.pro

import android.content.Context
import android.os.Build
import android.provider.Settings
import java.security.MessageDigest
import java.util.Locale

/** App-signing/user/device scoped Android identifier; not a hardware proof or an account secret. */
internal object DeviceScope {
    fun read(context: Context): String? = if (Build.VERSION.SDK_INT < 26 || BetaShop.enabled) null else
        runCatching { digest(Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)) }.getOrNull()
    fun digest(raw: String?): String? {
        val value = raw?.lowercase(Locale.ROOT) ?: return null
        if (!Regex("[0-9a-f]{9,16}").matches(value)) return null
        val id = value.padStart(16,'0')
        if (!Regex("[0-9a-f]{16}").matches(id) || id.toSet().size < 2 || id == "9774d56d682e549c") return null
        return MessageDigest.getInstance("SHA-256").digest("io.github.huleixin.tingyu:android-device-recovery-v1:$id".toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
    }
}
