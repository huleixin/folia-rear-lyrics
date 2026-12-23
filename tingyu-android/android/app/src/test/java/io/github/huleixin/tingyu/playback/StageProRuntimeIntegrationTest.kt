package io.github.huleixin.tingyu.playback

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import io.github.huleixin.tingyu.pro.ProAuthManager
import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import io.github.huleixin.tingyu.stagepro.StageProPackManager
import io.github.huleixin.tingyu.stagepro.StageProPackPolicy
import io.github.huleixin.tingyu.stagepro.StageProRuntime
import io.github.huleixin.tingyu.update.UpdatePolicy
import io.github.huleixin.tingyu.update.UpdateTrustAnchors
import kotlinx.coroutines.flow.MutableStateFlow
import org.json.JSONObject
import org.json.JSONArray
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowSystemClock
import java.time.Duration
import java.io.File
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class StageProRuntimeIntegrationTest {
    @Test fun firstVisibleStageLocksLateFeaturesAndRespectsOverrideAndIndependentRearLease() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val authField = ProAuthManager::class.java.getDeclaredField("entitlementStateFlow").apply { isAccessible = true }
        @Suppress("UNCHECKED_CAST")
        val auth = authField.get(null) as MutableStateFlow<ProEntitlementRecord>
        val previousEntitlement = auth.value
        val managerField = StageProPackManager::class.java.getDeclaredField("instance").apply { isAccessible = true }
        val previousManager = managerField.get(null)
        try {
            auth.value = ProEntitlementRecord(
                accountId = "stage-runtime-fixture",
                deviceToken = "fixture-not-a-service-credential",
                stageProExpiresAtMs = System.currentTimeMillis() + 60_000,
            )
            managerField.set(null, preparePack(context))
            val previousPool = JSONObject().put("id","former-shared").put("name","Saved old pool")
                .put("styles",JSONArray(listOf("classic","hanabi")))
            context.getSharedPreferences("stage-pro-v2",Context.MODE_PRIVATE).edit().putString("configuration",
                JSONObject().put("pools",JSONArray(listOf(previousPool))).put("screens", JSONObject()
                    .put("front",JSONObject().put("showSwitch",true)).put("rear",JSONObject().put("showSwitch",true))).toString()).commit()
            StageProRuntime.snapshotReady(context)
            eventually("test rules verified and installed") {
                StageProRuntime.snapshotReady(context).optBoolean("installed")
            }
            fun command(screen: String, op: String, vararg fields: Pair<String, Any>): JSONObject {
                val json = JSONObject().put("screen", screen).put("op", op)
                fields.forEach { (k,v) -> json.put(k,v) }
                return StageProRuntime.action(context,json).also { assertFalse(it.toString(),it.has("error")) }
            }
            val pools = StageProRuntime.snapshotReady(context).getJSONArray("pools")
            assertEquals(3,pools.length()) // default, preserved front, independent rear copy
            val restored = (0 until pools.length()).map(pools::getJSONObject)
            assertEquals("former-shared",restored.first { it.optString("screen") == "front" }.optString("id"))
            assertNotEquals("former-shared",restored.first { it.optString("screen") == "rear" }.optString("id"))
            val cross = StageProRuntime.action(context,JSONObject().put("screen","rear").put("op","pool-delete").put("id","former-shared"))
            assertEquals("unknown_pool",cross.optString("error"))
            fun output(screen: String = "front") = StageProRuntime.output(context,screen)
            fun track(key: String, epoch: String, version: String = "pcm-a", lease: String = "fixture-lease") =
                StageProRuntime.mediaTrack(context,key,epoch,lease,null,true,version)
            fun presented(screen: String, receipt: JSONObject) = StageProRuntime.reportScenePresented(screen,
                receipt.getString("trackId"),receipt.getString("epoch"),receipt.getString("outputSessionId"),
                receipt.getLong("generation"),receipt.getLong("sceneId"),receipt.getString("stage"),24)
            fun failed(screen: String, receipt: JSONObject) = StageProRuntime.reportSceneRenderOutcome(screen,
                receipt.getString("trackId"),receipt.getString("epoch"),receipt.getString("outputSessionId"),
                receipt.getLong("generation"),receipt.getLong("sceneId"),receipt.getString("stage"),false)
            command("front","visibility","active" to true)
            track("song-a","epoch-a")
            assertFalse(StageProRuntime.wantsPlaybackFeatures())
            val configured = command("front","configure","mode" to "smart","showSwitch" to true)
            assertFalse(configured.getJSONObject("screens").getJSONObject("front").has("showSwitch"))
            assertFalse(configured.optBoolean("showSwitchAvailable"))
            eventually("enable after entry takes committed receipt") {
                output().optString("status") == "fallback" &&
                    StageProRuntime.wantsPlaybackFeatures("song-a","epoch-a","fixture-lease")
            }
            val first = output()
            assertTrue("only actual first frame enters history",presented("front",first))
            assertFalse(presented("front",first))
            assertFalse("a renderer failure after first display cannot switch the song",failed("front",first))
            // Produce actual PCM-derived BPM/energy using the same processor that Media3 owns.
            val fast = StagePcmFeaturesTest.runInput(48_000, 150, .72, true)
            val slow = StagePcmFeaturesTest.runInput(44_100, 80, .24, true)
            StageProRuntime.offerPlaybackFeatures("song-a","epoch-a","fixture-lease",fast.bpm(),fast.energy())
            eventually("late PCM stored for later play only") { !StageProRuntime.wantsPlaybackFeatures() }
            assertEquals(first.getString("stage"),output().getString("stage"))
            assertEquals(first.getLong("sceneId"),output().getLong("sceneId"))
            assertFalse(output().optBoolean("showSwitch"))
            assertNull(output().optJSONObject("sceneProposal"))

            command("rear","configure","mode" to "smart")
            StageProRuntime.setScreenActive(context,"rear",true,false)
            eventually("rear lease initialized") { StageProRuntime.rearSelection("song-a","epoch-a","fixture-lease") != null }
            track("song-b","epoch-b")
            eventually("second track awaits its own data") { output().optString("trackId") == "song-b" }
            assertFalse(presented("front",first))
            val beforeRear = output("rear")
            assertTrue("allow one fallback before first visible frame",failed("rear",beforeRear))
            val fallback = output("rear")
            assertNotEquals(beforeRear.getString("stage"),fallback.getString("stage"))
            assertTrue(presented("rear",fallback))
            assertFalse(failed("rear",fallback))
            command("front","select-style","style" to "hanabi")
            StageProRuntime.offerPlaybackFeatures("song-b","epoch-b","fixture-lease",slow.bpm(),slow.energy())
            eventually("PCM completion does not displace the independent rear first frame") { !StageProRuntime.wantsPlaybackFeatures() }
            assertEquals(fallback.getString("stage"),output("rear").getString("stage"))
            assertEquals("hanabi",output().optString("stage"))
            assertEquals("manual",output().optString("status"))
            assertEquals("smart",output().optString("mode"))
            assertNull(StageProRuntime.rearSelection("song-b","epoch-a","fixture-lease"))
            track("song-b","epoch-b-output","pcm-b","fixture-lease-new")
            eventually("same song rebind preserves manual and rear lock") {
                output().optString("epoch") == "epoch-b-output" && output().optString("status") == "manual" &&
                    output("rear").optLong("sceneId") == fallback.getLong("sceneId")
            }

            command("front","visibility","active" to false)
            track("song-c","epoch-c")
            eventually("rear alone owns eligible playback work") {
                output().length() == 0 && StageProRuntime.wantsPlaybackFeatures("song-c","epoch-c","fixture-lease")
            }
            val cRear = output("rear")
            StageProRuntime.offerPlaybackFeatures("song-b","epoch-b","fixture-lease",slow.bpm(),slow.energy())
            StageProRuntime.offerPlaybackFeatures("song-c","epoch-c","wrong-lease",slow.bpm(),slow.energy())
            StageProRuntime.offerPlaybackFeatures("song-c","epoch-c","fixture-lease",fast.bpm(),fast.energy())
            eventually("stale results cannot change current rear decision") { !StageProRuntime.wantsPlaybackFeatures() }
            assertEquals(cRear.getLong("sceneId"),output("rear").getLong("sceneId"))
            command("front","visibility","active" to true)
            eventually("front which never selected this track can make its first match") {
                output().optString("trackId") == "song-c" && output().optString("status") == "matched"
            }
            command("front","select-style","style" to "hanabi")
            command("front","configure","rhythm" to true)
            assertFalse(StageProRuntime.wantsSpectrum()) // Pro is not a source of ordinary FFT work
            assertTrue(StageProRuntime.wantsPlaybackPulse("song-c","epoch-c","fixture-lease"))
            // Existing stage controls retain explicit overrides until that exact
            // ordinary field is edited. Presets are separate snapshots.
            command("front","tune","style" to "hanabi","key" to "bloom","value" to .6)
            command("front","preview-tuning","style" to "hanabi","editId" to "new",
                "values" to JSONObject().put("bloom",.7).put("chorusBloom",1.7))
            command("front","clear-preview","editId" to "old")
            assertEquals(.7,output().getJSONObject("params").getDouble("bloom"),.0001)
            command("front","tune","style" to "hanabi","editId" to "new","key" to "bloom","value" to .8)
            assertEquals(1.7,output().getJSONObject("params").getDouble("chorusBloom"),.0001)
            command("front","clear-preview","editId" to "new")
            assertFalse(output().getJSONObject("params").has("chorusBloom"))
            command("front","release-base-tuning","style" to "hanabi","keys" to JSONArray(listOf("bloom")))
            assertFalse(output().getJSONObject("params").has("bloom"))
            val presetState = command("front","preset-save","name" to "Hanabi · 1.9", "style" to "hanabi",
                "baseParams" to JSONObject().put("bloom",1.9).put("glow",.3))
            val preset = presetState.getJSONArray("presets").getJSONObject(0)
            assertEquals(1.9,preset.getJSONObject("params").getDouble("bloom"),.0001)
            assertFalse(preset.getJSONObject("params").has("glow"))
            val presetId = preset.getString("id")
            command("front","preset-apply","id" to presetId)
            assertEquals(1.9,output().getJSONObject("params").getDouble("bloom"),.0001)
            command("front","preset-delete","id" to presetId)
            assertEquals(1.9,output().getJSONObject("params").getDouble("bloom"),.0001)
            command("front","reset-tuning","style" to "hanabi")
            assertFalse(output().getJSONObject("params").has("bloom"))
            val params = output().getJSONObject("params").toString()
            val seq = output().optLong("generation")
            ShadowSystemClock.advanceBy(Duration.ofMillis(500))
            StageProRuntime.offerPlaybackPulse("song-b","epoch-b","fixture-lease", .1,.2,.3,.4,.5,.6,.7)
            assertNull(output().optJSONObject("music"))
            StageProRuntime.offerPlaybackPulse("song-c","epoch-c","fixture-lease", .18,.28,.35,.10,.40,.55,.31)
            eventually("identity-matched PCM signal reaches front renderer independently of static tuning") {
                output().optJSONObject("music")?.optDouble("low") == .28
            }
            assertEquals(params,output().getJSONObject("params").toString())
            val values = JSONObject().put("burstRadius",1.42).put("privateIgnored","irrelevant-string")
            StageProRuntime.reportRenderApplied("front","song-c","epoch-a","fixture-lease",seq,"hanabi",values)
            assertEquals(0,StageProRuntime.diagnosticsSnapshot().getJSONObject("render").getJSONObject("front").getInt("rendererReceipts"))
            StageProRuntime.reportRenderApplied("front","song-c","epoch-c","fixture-lease",seq,"hanabi",values)
            val diagnostic = StageProRuntime.diagnosticsSnapshot()
            val frontRender = diagnostic.getJSONObject("render").getJSONObject("front")
            assertEquals(1,frontRender.getInt("rendererReceipts"))
            assertEquals(1.42,frontRender.getJSONObject("appliedRanges").getJSONArray("burstRadius").getDouble(0),0.0)
            assertFalse(diagnostic.toString().contains("irrelevant-string"))
            assertFalse(diagnostic.toString().contains("fixture-lease"))
            val stage = output().getString("stage")
            StageProRuntime.mediaPlaybackPulseReset("song-c","epoch-c","fixture-lease")
            eventually("seek retires the old segment without replacing the chosen stage") {
                output().optJSONObject("music") == null && output().getString("stage") == stage
            }
            StageProRuntime.mediaPlaying("song-c", false)
            eventually("pause releases live analysis demand") {
                !StageProRuntime.wantsPlaybackPulse("song-c","epoch-c","fixture-lease")
            }
            StageProRuntime.mediaPlaying("song-c", true)
            eventually("resume restarts live analysis without losing decision") {
                StageProRuntime.wantsPlaybackPulse("song-c","epoch-c","fixture-lease") && output().getString("stage") == stage
            }
            StageProRuntime.mediaOutputCapability("song-c","epoch-c","fixture-lease","usb_exclusive")
            eventually("protected output cannot be reported as capable") {
                !StageProRuntime.wantsPlaybackPulse("song-c","epoch-c","fixture-lease") && !output().optBoolean("rhythmSupported")
            }
            StageProRuntime.mediaOutputCapability("song-c","epoch-c","fixture-lease","")
            eventually("return to PCM restores permitted rhythm") {
                StageProRuntime.wantsPlaybackPulse("song-c","epoch-c","fixture-lease")
            }
            command("front","configure","mode" to "fixed","style" to "classic")
            val stale = StageProRuntime.action(context,JSONObject().put("screen","rear").put("op","select-style")
                .put("style","classic").put("trackId","song-c").put("epoch","old-c"))
            assertEquals("stale_track",stale.optString("error"))
            assertEquals("classic",output().optString("stage"))
            assertEquals("fixed",output().optString("mode"))
            // Decoder compatibility has no equivalent PCM: show the real reason and keep output untouched.
            StageProRuntime.compatibleTrack(context,"song-decoder","decoder-epoch","decoder-lease",null,true)
            eventually("compatible owner invalidates native PCM with an explicit reason") {
                output().optString("trackId") == "song-decoder" &&
                    output().optString("rhythmUnavailable") == "compatible_output" &&
                    !StageProRuntime.wantsPlaybackPulse("song-decoder","decoder-epoch","decoder-lease")
            }
            StageProRuntime.compatibleStopped("stale-decoder-lease")
            assertEquals("song-decoder",output().getString("trackId"))
            assertEquals("compatible_output", StageProRuntime.diagnosticsSnapshot().getJSONObject("analysis").optString("playbackPath"))
            StageProRuntime.compatibleStopped("decoder-lease")
            eventually("committed decoder lease ends") { output().length() == 0 }
            assertTrue(StageProRuntime.diagnosticsSnapshot().optBoolean("previousObservation"))

        } finally {
            StageProRuntime.mediaStopped()
            StageProRuntime.setScreenActive(context,"front",false,false)
            StageProRuntime.setScreenActive(context,"rear",false,false)
            auth.value = previousEntitlement
            managerField.set(null,previousManager)
        }
    }

    private fun preparePack(context: Context): StageProPackManager {
        val signer = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
        val rules = """{"revision":1,"styles":{"classic":["calm","lyrical","minimal"],"hanabi":["dynamic","rhythmic"]}}""".encodeToByteArray()
        val manifest = JSONObject().put("schemaVersion",1).put("appId",UpdateTrustAnchors.APP_ID).put("kind","tingyu-stage-pro-data")
            .put("channel","private_beta").put("revision",1).put("bytes",rules.size)
            .put("sha256",StageProPackPolicy.sha256(rules)).put("minVersionCode",569).put("maxVersionCode",600)
            .put("keyId","fixture").put("signatureAlgorithm",UpdateTrustAnchors.SIGNATURE_ALGORITHM)
        val signature = Signature.getInstance("SHA256withECDSA").run {
            initSign(signer.private)
            update(UpdatePolicy.canonicalizeJsonObject(manifest).encodeToByteArray())
            sign()
        }
        manifest.put("signature",StageProPackPolicy.encode(signature))
        val pack = File(context.noBackupFilesDir,"stage-pro/installed.json")
        pack.parentFile!!.mkdirs()
        pack.writeText(JSONObject().put("manifest",manifest.toString()).put("rules",StageProPackPolicy.encode(rules)).toString())
        return StageProPackManager(context,policy=StageProPackPolicy(571,mapOf("fixture" to StageProPackPolicy.encode(signer.public.encoded))))
    }

    private fun eventually(description: String, predicate: () -> Boolean) {
        val deadline = System.nanoTime() + 5_000_000_000L
        while (!predicate() && System.nanoTime() < deadline) Thread.sleep(20)
        assertTrue(description,predicate())
    }
}
