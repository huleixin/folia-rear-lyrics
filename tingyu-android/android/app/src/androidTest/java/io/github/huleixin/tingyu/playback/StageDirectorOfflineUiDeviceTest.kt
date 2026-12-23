package io.github.huleixin.tingyu.playback

import android.app.Activity
import android.app.Application
import android.os.Bundle
import android.content.Context
import android.content.Intent
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.huleixin.tingyu.BuildConfig
import io.github.huleixin.tingyu.MainActivity
import io.github.huleixin.tingyu.pro.ProAuthManager
import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import io.github.huleixin.tingyu.stagepro.StageProPackManager
import io.github.huleixin.tingyu.stagepro.StageProPackPlugin
import io.github.huleixin.tingyu.stagepro.StageProPackPolicy
import io.github.huleixin.tingyu.stagepro.StageProRuntime
import io.github.huleixin.tingyu.update.BetaAuthorizationRecord
import io.github.huleixin.tingyu.update.BetaAuthStore
import io.github.huleixin.tingyu.update.UpdateManager
import io.github.huleixin.tingyu.update.UpdatePolicy
import io.github.huleixin.tingyu.update.UpdateStateStore
import io.github.huleixin.tingyu.update.UpdateTrustAnchors
import kotlinx.coroutines.flow.MutableStateFlow
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec

/**
 * Controlled offline end-to-end fixture. Ships only in the instrumentation APK.
 * Run with the separately named, debuggable motion test package, never the real customer package.
 * The driver still needs to select a local file and navigate to the real UI.
 */
@RunWith(AndroidJUnit4::class)
class StageDirectorOfflineUiDeviceTest {
    @Test fun launchAppWithLocalFixturesUntilPlaybackCaptureCompletes() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        check(context.packageName == "io.github.huleixin.tingyu.motiontest" && BuildConfig.DEBUG)
        check(BuildConfig.STAGE_PRO_SHOW_SWITCH)
        val dir = File(context.filesDir, "stage-director-offline-qa").apply { mkdirs() }
        val input = File(dir, "rules.json")
        val done = File(dir, "finish")
        val status = File(dir, "state.json")
        val spectrumScenario = File(dir, "spectrum-scenario.json")
        val temp = File(dir, "state.tmp")
        check(!done.exists()) { "Remove the prior capture marker from the isolated test package" }
        val rules = input.readBytes()
        val beta = BetaAuthStore(context)
        check(beta.loadAuthorization() == null) { "Never replace a stored authorization" }
        val update = UpdateStateStore(context)
        val previousChannel = update.getPreferredChannel("stable")
        val authField = ProAuthManager::class.java.getDeclaredField("entitlementStateFlow").apply { isAccessible = true }
        @Suppress("UNCHECKED_CAST")
        val auth = authField.get(null) as MutableStateFlow<ProEntitlementRecord>
        val packField = StageProPackManager::class.java.getDeclaredField("instance").apply { isAccessible = true }
        val savedPack = packField.get(null)
        val original = auth.value
        val packFile = File(context.noBackupFilesDir, "stage-pro/installed.json")
        check(!packFile.exists()) { "Fixture must not replace an installed pack" }
        val now = System.currentTimeMillis()
        // Motion QA normally omits this bridge. Register the real plugin before MainActivity's
        // onCreate in the instrumentation only, without a production Test Mode or package exception.
        val app = context.applicationContext as Application
        val bridge = object : Application.ActivityLifecycleCallbacks {
            override fun onActivityPreCreated(activity: Activity, savedInstanceState: Bundle?) {
                if (activity is MainActivity) activity.registerPlugin(StageProPackPlugin::class.java)
            }
            override fun onActivityCreated(activity: Activity, state: Bundle?) = Unit
            override fun onActivityStarted(activity: Activity) = Unit
            override fun onActivityResumed(activity: Activity) = Unit
            override fun onActivityPaused(activity: Activity) = Unit
            override fun onActivityStopped(activity: Activity) = Unit
            override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) = Unit
            override fun onActivityDestroyed(activity: Activity) = Unit
        }
        app.registerActivityLifecycleCallbacks(bridge)
        try {
            beta.saveAuthorization(BetaAuthorizationRecord(
                "offline-stage-fixture", "offline-test-marker-not-a-token", "tester", "",
                now, now + 900_000, now,
            ))
            update.setPreferredChannel("private_beta")
            assertEquals("private_beta", UpdateManager.getInstance(context).activeChannel)
            packField.set(null, installTestRules(context, packFile, rules))
            context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            var lastScenario = ""
            val expiration = SystemClock.elapsedRealtime() + 12 * 60_000L
            while (SystemClock.elapsedRealtime() < expiration && !done.exists()) {
                // Native startup can load its real persisted state. Keep the offline fixture in this test only.
                if (!ProAuthManager.stageProEntitled()) {
                    auth.value = ProEntitlementRecord(
                        accountId = "offline-stage-fixture",
                        deviceToken = "offline-test-marker-not-a-token",
                        stageProExpiresAtMs = now + 900_000,
                    )
                }
                val runtime = StageProRuntime.snapshotReady(context)
                if (runtime.optBoolean("installed") && spectrumScenario.exists()) {
                    val text = spectrumScenario.readText()
                    if (text != lastScenario) runCatching {
                        val request = JSONObject(text).put("op", "configure")
                        check(request.optString("screen") in setOf("front", "rear"))
                        check(!StageProRuntime.action(context, request).has("error"))
                        lastScenario = text
                    }
                }
                val output = StageProRuntime.output(context, "front")
                val media = JSONObject()
                instrumentation.runOnMainSync {
                    val key = NativeAudioEngine.currentKey()
                    NativeAudioEngine.mediaClock(key)?.let { clock ->
                        media.put("playing", clock[1] == 1L)
                            .put("positionMs", clock[0])
                            .put("durationMs", NativeAudioEngine.durationMsFor(key))
                            .put("active", true)
                    }
                }
                val summary = JSONObject()
                    .put("nativeMedia", media)
                    .put("packReady", runtime.optBoolean("installed"))
                    .put("showSwitchAvailable", runtime.optBoolean("showSwitchAvailable"))
                    .put("showSwitch", output.optBoolean("showSwitch"))
                    .put("stage", output.optString("stage"))
                    .put("mode", output.optString("mode"))
                    .put("generation", output.optLong("generation"))
                    .put("playInstance", output.optLong("playInstance"))
                    .put("sceneId", output.optLong("sceneId"))
                    .put("spectrumActive", output.optBoolean("rhythm"))
                    .put("spectrumStrength", output.optString("spectrumStrength"))
                    .put("music", output.optJSONObject("music"))
                    .put("rearStage", StageProRuntime.output(context, "rear").optString("stage"))
                    .put("diagnostics", StageProRuntime.diagnosticsSnapshot())
                temp.writeText(summary.toString())
                check(temp.renameTo(status)) { "Could not publish test diagnostics" }
                SystemClock.sleep(450)
            }
            assertTrue("Capture driver did not finish", done.exists())
        } finally {
            app.unregisterActivityLifecycleCallbacks(bridge)
            StageProRuntime.mediaStopped()
            auth.value = original
            packField.set(null, savedPack)
            beta.clearAuthorization()
            update.setPreferredChannel(previousChannel)
            if (packFile.exists()) check(packFile.delete()) { "Could not remove isolated fixture" }
        }
    }

    private fun installTestRules(context: Context, pack: File, rules: ByteArray): StageProPackManager {
        val signer = KeyPairGenerator.getInstance("EC").apply {
            initialize(ECGenParameterSpec("secp256r1"))
        }.generateKeyPair()
        val build = BuildConfig.VERSION_CODE
        val manifest = JSONObject()
            .put("schemaVersion", 1).put("appId", UpdateTrustAnchors.APP_ID)
            .put("kind", "tingyu-stage-pro-data").put("channel", "private_beta")
            .put("revision", 1).put("bytes", rules.size).put("sha256", StageProPackPolicy.sha256(rules))
            .put("minVersionCode", build).put("maxVersionCode", build)
            .put("keyId", "offline-test-only").put("signatureAlgorithm", UpdateTrustAnchors.SIGNATURE_ALGORITHM)
        val signature = Signature.getInstance("SHA256withECDSA").run {
            initSign(signer.private)
            update(UpdatePolicy.canonicalizeJsonObject(manifest).encodeToByteArray())
            sign()
        }
        manifest.put("signature", StageProPackPolicy.encode(signature))
        check(pack.parentFile!!.mkdirs() || pack.parentFile!!.isDirectory)
        pack.writeText(JSONObject().put("manifest", manifest.toString()).put("rules", StageProPackPolicy.encode(rules)).toString())
        val policy = StageProPackPolicy(build, mapOf("offline-test-only" to StageProPackPolicy.encode(signer.public.encoded)))
        return StageProPackManager(context, policy = policy)
    }
}