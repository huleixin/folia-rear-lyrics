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
import io.github.huleixin.tingyu.workshop.WorkshopInstrumentationFixture
import io.github.huleixin.tingyu.workshop.WorkshopPlugin
import org.json.JSONArray
import kotlinx.coroutines.runBlocking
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
class WorkshopDirectorPlaybackDeviceTest {
    @Test fun actualPlaybackWorkshopRandomAndSmart() = runBlocking {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        check(context.packageName == "io.github.huleixin.tingyu.motiontest" && BuildConfig.DEBUG)
        check(BuildConfig.STAGE_PRO_SHOW_SWITCH)
        val dir = File(context.filesDir, "workshop-director-playback-qa").apply { mkdirs() }
        val input = File(dir, "rules.json")
        val done = File(dir, "finish")
        val status = File(dir, "state.json")
        val spectrumScenario = File(dir, "scenario.json")
        val observed = File(dir,"verified-native.json")
        val frontIds = setOf("ext:wjk.sweet-lyrics","ext:cloudy.huanjing","ext:zilux.pixel-journey","ext:folium.moonfall")
        val verified = JSONObject()
        val stagePrefs = context.getSharedPreferences("stage-pro-v2",Context.MODE_PRIVATE)
        val oldStageConfiguration = stagePrefs.getString("configuration",null)
        val rearPrefs = context.getSharedPreferences("rear_lyrics",Context.MODE_PRIVATE)
        val oldRearBackend = rearPrefs.getString("backend",null)
        check(rearPrefs.edit().putString("backend","shizuku").commit())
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
                if (activity is MainActivity) { activity.registerPlugin(StageProPackPlugin::class.java); activity.registerPlugin(WorkshopPlugin::class.java) }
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
        var workshop: WorkshopInstrumentationFixture.Session? = null
        try {
            beta.saveAuthorization(BetaAuthorizationRecord(
                "offline-stage-fixture", "offline-test-marker-not-a-token", "tester", "",
                now, now + 900_000, now,
            ))
            update.setPreferredChannel("private_beta")
            assertEquals("private_beta", UpdateManager.getInstance(context).activeChannel)
            packField.set(null, installTestRules(context, packFile, rules))
            auth.value = ProEntitlementRecord(accountId="offline-stage-fixture",deviceToken="offline-test-marker-not-a-token",stageProExpiresAtMs=now+900_000)
            val session = WorkshopInstrumentationFixture.install(instrumentation) { ProAuthManager.stageProEntitled() }
            workshop = session
            val store = session.store
            fun awaitReady(predicate:()->Boolean) {
                val limit=SystemClock.elapsedRealtime()+25_000L
                while(!predicate() && SystemClock.elapsedRealtime()<limit) SystemClock.sleep(80)
                assertTrue("Workshop fixture not ready",predicate())
            }
            fun installed(id:String):Boolean {
                val rows=store.state.value.optJSONArray("installed")?:return false
                return (0 until rows.length()).any { i -> rows.optJSONObject(i)?.let{it.optBoolean("available")&&it.optJSONObject("manifest")?.optString("id")==id}==true }
            }
            store.refresh(); awaitReady{store.state.value.optBoolean("catalogFresh")}
            for(id in frontIds){ if(!installed(id))store.install(id); awaitReady{installed(id)} }
            // Neither this test nor its marker ever calls select()/selectForSong(), simulation or renderer APIs.
            // The real app owns Media3 track, stage visibility, registry selection, and first-frame acknowledgements.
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
                    if (text != lastScenario) {
                        val request = JSONObject(text)
                        val screen=request.getString("screen");check(screen in setOf("front","rear"))
                        val mode=request.getString("mode");check(mode in setOf("random","smart"))
                        val wanted=request.getString("id");check(wanted in frontIds)
                        val marker=request.getString("marker");check(marker.matches(Regex("[A-Za-z0-9_-]{1,40}")))
                        val name="WorkshopQA-$marker"
                        val saved=StageProRuntime.action(context,JSONObject().put("op","pool-save").put("screen",screen).put("name",name)
                            .put("styles",JSONArray()).put("excluded",JSONArray()).put("workshopIds",JSONArray(listOf(wanted))))
                        check(!saved.has("error")){saved.toString()}
                        val rows=saved.getJSONArray("pools")
                        val pool=(0 until rows.length()).map{rows.getJSONObject(it)}.last { it.optString("name")==name&&it.optString("screen")==screen }
                        val configured=StageProRuntime.action(context,JSONObject().put("op","configure").put("screen",screen).put("mode",mode)
                            .put("poolId",pool.getString("id")).put("rhythm",false))
                        check(!configured.has("error")){configured.toString()}
                        lastScenario=text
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
                val rearOutput=StageProRuntime.output(context,"rear")
                if(lastScenario.isNotBlank() && media.optBoolean("active") && media.optBoolean("playing")) {
                    val scenario=JSONObject(lastScenario)
                    val target=scenario.getString("screen")
                    val candidate=if(target=="front")output else rearOutput
                    val wanted=scenario.getString("id")
                    val active=store.cachedDirectorStage(target)
                    val events=StageProRuntime.diagnosticsSnapshot().optJSONObject("show")?.optJSONArray("events") ?: JSONArray()
                    val actualFirstFrame=(0 until events.length()).any { i ->
                        val event=events.optJSONObject(i)
                        event?.optString("screen")==target && event.optString("reason")=="first_frame_presented" &&
                            event.optString("stage")==wanted && event.optLong("sceneId")==candidate.optLong("sceneId")
                    }
                    val identity=active?.optJSONObject("songIdentity")
                    if(actualFirstFrame && candidate.optString("mode")==scenario.getString("mode") && candidate.optString("workshopStageId")==wanted &&
                        active?.optString("scope")=="song" && active?.optJSONObject("manifest")?.optString("id")==wanted &&
                        identity?.optString("songKey")==candidate.optString("trackId") && identity?.optString("sessionId")==candidate.optString("outputSessionId") &&
                        identity?.optString("epoch")==candidate.optString("epoch") && candidate.optString("trackId").isNotBlank()) {
                        val marker=scenario.getString("marker")
                        if(!verified.has(marker)) {
                            verified.put(marker,JSONObject().put("screen",target).put("mode",scenario.getString("mode"))
                                .put("stage",wanted).put("candidate",candidate).put("nativeMedia",media).put("identity",identity))
                            observed.writeText(verified.toString())
                        }
                    }
                }
                val summary = JSONObject()
                    .put("nativeMedia", media)
                    .put("scenarioApplied",lastScenario)
                    .put("frontOutput",output).put("rearOutput",rearOutput)
                    .put("workshopFront",store.activeStage("front")?.optJSONObject("manifest")?.optString("id"))
                    .put("workshopRear",store.activeStage("rear")?.optJSONObject("manifest")?.optString("id"))
                    .put("workshopInstalledCount",frontIds.count{installed(it)})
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
            val proofs=verified.keys().asSequence().map{verified.getJSONObject(it)}.toList()
            for(mode in listOf("random","smart"))assertTrue("Missing real front playback receipt: $mode",proofs.any{it.optString("screen")=="front"&&it.optString("mode")==mode})
            val randomTracks=proofs.filter{it.optString("screen")=="front"&&it.optString("mode")=="random"}.mapNotNull{it.optJSONObject("candidate")?.optString("trackId")}.filter{it.isNotBlank()}.toSet()
            val smartTracks=proofs.filter{it.optString("screen")=="front"&&it.optString("mode")=="smart"}.mapNotNull{it.optJSONObject("candidate")?.optString("trackId")}.filter{it.isNotBlank()}.toSet()
            assertTrue("Smart and random must render across genuinely distinct Media3 tracks", smartTracks.any{it !in randomTracks})
        } finally {
            app.unregisterActivityLifecycleCallbacks(bridge)
            StageProRuntime.mediaStopped()
            workshop?.close()
            val editor=stagePrefs.edit();if(oldStageConfiguration==null)editor.remove("configuration")else editor.putString("configuration",oldStageConfiguration);editor.commit()
            val rearEditor=rearPrefs.edit();if(oldRearBackend==null)rearEditor.remove("backend")else rearEditor.putString("backend",oldRearBackend);rearEditor.commit()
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