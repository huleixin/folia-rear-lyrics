package io.github.huleixin.tingyu.playback

import android.content.Context
import androidx.media3.common.C
import androidx.media3.common.audio.AudioProcessor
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
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.PI
import kotlin.math.exp
import kotlin.math.sin

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], instrumentedPackages = ["io.github.huleixin.tingyu.stagepro"])
class StageProMusicAuditTest {
    private data class Sample(val id: String, val bpm: Int, val bass: Double, val middle: Double,
        val treble: Double, val level: Double, val accent: Double)
    private val samples = listOf(
        Sample("soft-slow", 72, .08, .74, .10, .20, .52),
        Sample("strong-bass", 102, .84, .12, .03, .73, .68),
        Sample("fast-electronic", 152, .49, .20, .28, .63, .52),
        Sample("light-pop", 116, .25, .47, .20, .42, .27),
        Sample("wide-dynamics", 93, .31, .33, .26, .51, .62),
        Sample("steady-instrumental", 0, .09, .77, .09, .11, 0.0),
        Sample("quiet-to-loud", 124, .51, .31, .11, .60, .46),
    )
    private data class Capture(val result: StagePcmFeatures.Result, val pulses: List<StagePcmFeatures.Pulse>)

    @Test fun sevenPcmProfilesThroughRealProcessorAndAllFiveModes() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val authField = ProAuthManager::class.java.getDeclaredField("entitlementStateFlow").apply { isAccessible = true }
        @Suppress("UNCHECKED_CAST")
        val auth = authField.get(null) as MutableStateFlow<ProEntitlementRecord>
        val manager = StageProPackManager::class.java.getDeclaredField("instance").apply { isAccessible = true }
        val prior = auth.value
        val priorManager = manager.get(null)
        try {
            auth.value = ProEntitlementRecord(accountId = "music-matrix-fixture",
                deviceToken = "local-fixture-only", stageProExpiresAtMs = System.currentTimeMillis()+300_000L)
            manager.set(null, fixturePack(context))
            StageProRuntime.snapshotReady(context)
            waitFor("signed fixture pack") { StageProRuntime.snapshotReady(context).optBoolean("installed") }
            fun command(op: String, vararg fields: Pair<String, Any>) {
                val value = JSONObject().put("screen", "front").put("op", op)
                fields.forEach { (k,v) -> value.put(k,v) }
                val response = StageProRuntime.action(context,value)
                assertFalse(response.toString(), response.has("error"))
            }
            fun output() = StageProRuntime.output(context,"front")
            command("visibility","active" to true)
            val measurements = samples.map(::capture)
            assertNotNull(measurements[0].result.bpm())
            assertNotNull(measurements[2].result.bpm())
            assertEquals("strong low end must not divide expected tempo",102.0,requireNotNull(measurements[1].result.bpm()),4.0)
            assertNull("steady signal cannot establish tempo",measurements[5].result.bpm())
            assertTrue(requireNotNull(measurements[1].result.low()) > requireNotNull(measurements[0].result.low()))
            assertTrue(requireNotNull(measurements[4].result.dynamicRange()) > requireNotNull(measurements[5].result.dynamicRange()))
            val contrast = measurements.last().pulses.map { it.rms() }
            assertTrue("live measurements must distinguish quiet and loud sections",contrast.max()-contrast.min() > .12)
            val matched = mutableSetOf<String>()
            val strategies = mutableListOf<List<String>>()
            for ((mode,pref) in listOf("fixed" to "balanced","random" to "balanced","smart" to "balanced",
                "smart" to "atmosphere","smart" to "rhythm")) {
                command("configure","mode" to mode,"preference" to pref,"style" to "classic","rhythm" to false)
                val stages = mutableListOf<String>()
                samples.forEachIndexed { i,sample ->
                    val (m,pulses) = measurements[i]
                    val track = listOf("matrix",mode,pref,sample.id).joinToString("-")
                    val epoch = "epoch-" + track
                    val lease = "matrix-output"
                    val version = "fixture-pcm-v1:" + sample.id
                    StageProRuntime.mediaTrack(context,track,epoch,lease,null,true,version)
                    waitFor("active track " + track) { output().optString("trackId") == track && output().optString("mode") == mode }
                    var firstStage: String? = null
                    if (mode == "smart") {
                        waitFor("PCM demand " + track) { StageProRuntime.wantsPlaybackFeatures(track,epoch,lease) }
                        val first = output()
                        firstStage = first.getString("stage")
                        assertEquals("fallback",first.getString("status"))
                        StageProRuntime.offerPlaybackFeatures(track,epoch,lease,m.bpm(),m.energy(),m.bpmConfidence(),
                            m.low(),m.mid(),m.high(),m.transientEnergy(),m.dynamicRange(),m.rhythmStability(),m.analysisMs())
                        waitFor("analysis processed " + track) { !StageProRuntime.wantsPlaybackFeatures(track,epoch,lease) }
                        assertEquals(firstStage,output().getString("stage"))
                        assertEquals(first.getLong("sceneId"),output().getLong("sceneId"))
                        assertNull(output().optJSONObject("sceneProposal"))
                        StageProRuntime.mediaTrack(context,"separator-" + track,"separator",lease,null,true)
                        waitFor("separate playback instance " + track) { output().optString("trackId") == "separator-" + track }
                        StageProRuntime.mediaTrack(context,track,epoch+"-repeat",lease,null,true,version)
                        waitFor("same verified audio version in next encounter " + track) {
                            output().optString("epoch") == epoch+"-repeat" && !StageProRuntime.wantsPlaybackFeatures(track,epoch+"-repeat",lease)
                        }
                        assertNotEquals(first.getLong("sceneId"),output().getLong("sceneId"))
                        assertTrue(StageProRuntime.diagnosticsSnapshot().getJSONObject("analysis").getBoolean("cacheHit"))
                    } else assertFalse(StageProRuntime.wantsPlaybackFeatures(track,epoch,lease))
                    val rendered = output()
                    val stage = rendered.optString("stage")
                    val status = rendered.optString("status")
                    assertTrue(stage in StageProRuntime.styles)
                    if (mode=="fixed") assertEquals("classic",stage)
                    if (mode=="smart" && status=="matched") matched += stage
                    stages += stage
                    println("STAGE_PRO_MUSIC_MATRIX " + JSONObject().put("sample",sample.id).put("mode",mode)
                        .put("strategy",pref).put("stage",stage).put("status",status).put("firstStage",firstStage)
                        .put("bpm",m.bpm()?:JSONObject.NULL).put("energy",m.energy()?:JSONObject.NULL).put("low",m.low()?:JSONObject.NULL)
                        .put("mid",m.mid()?:JSONObject.NULL).put("high",m.high()?:JSONObject.NULL).put("dynamicRange",m.dynamicRange()?:JSONObject.NULL)
                        .put("transient",m.transientEnergy()?:JSONObject.NULL).put("stability",m.rhythmStability()?:JSONObject.NULL).put("analysisMs",m.analysisMs())
                        .put("pulses",pulses.size).put("pulseRmsMin",pulses.minOf { it.rms() })
                        .put("pulseRmsMax",pulses.maxOf { it.rms() }).put("pulseTransientPeak",pulses.maxOf { it.transientEnergy() }))
                }
                if (mode=="random") assertEquals(stages.size,stages.distinct().size)
                if (mode=="smart") strategies += stages
            }
            assertTrue("Expected three or more fitted stages: " + strategies, matched.size >= 3)
            assertTrue("Strategies should not be equal: " + strategies, strategies.distinct().size > 1)
        } finally {
            StageProRuntime.mediaStopped()
            StageProRuntime.setScreenActive(context,"front",false,false)
            auth.value = prior
            manager.set(null,priorManager)
        }
    }

    private fun capture(s: Sample): Capture {
        val sampleMs = AtomicLong(1)
        val processor = PlaybackSpectrumProcessor({ fail("Feature-only capture must not use the existing FFT loop") }, sampleMs::get)
        val figures = LinkedBlockingQueue<StagePcmFeatures.Result>()
        val pulses = LinkedBlockingQueue<StagePcmFeatures.Pulse>()
        val rate = 48_000
        val observed = mutableListOf<StagePcmFeatures.Pulse>()
        try {
            processor.configure(AudioProcessor.AudioFormat(rate,2,C.ENCODING_PCM_16BIT))
            processor.flush()
            processor.setStageFeaturesObserver({ result, _ -> figures.offer(result) }, { pulse, _ -> pulses.offer(pulse) })
            val chunk = 960
            val pcm = ByteBuffer.allocateDirect(chunk*4).order(ByteOrder.LITTLE_ENDIAN)
            for (start in 0 until 12*rate step chunk) {
                pcm.clear()
                for (i in start until start+chunk) {
                    val t = i.toDouble()/rate
                    val beat = if (s.bpm==0) 0.0 else exp(-12.0*(t%(60.0/s.bpm)))
                    val contrast = when (s.id) {
                        "quiet-to-loud" -> if (t in 3.5..8.5) 1.0 else .25
                        "wide-dynamics" -> .28+.72*(1.0+sin(2.0*PI*.23*t))*.5
                        else -> 1.0
                    }
                    val envelope = contrast*s.level*(1.0-s.accent+s.accent*beat)
                    val signal = s.bass*sin(2*PI*70*t)+s.middle*sin(2*PI*540*t)+s.treble*sin(2*PI*3190*t)
                    val value = (32760*signal*envelope).toInt().toShort()
                    pcm.putShort(value).putShort(value)
                }
                pcm.flip()
                val expected = pcm.duplicate()
                val ms = sampleMs.addAndGet(20)
                processor.queueInput(pcm)
                if (ms >= 361 && ms % 100 == 61L) pulses.poll(30,TimeUnit.MILLISECONDS)?.let(observed::add)
                assertEquals("output PCM changed: "+s.id,expected,processor.output)
            }
            val m = figures.poll(4,TimeUnit.SECONDS) ?: error("No analysis: "+s.id)
            pulses.drainTo(observed)
            assertTrue("insufficient live windows: "+s.id,observed.size >= 8)
            return Capture(m,observed)
        } finally { processor.close() }
    }

    private fun fixturePack(ctx: Context): StageProPackManager {
        val signer = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
        // Production rule bytes (v1), locally re-signed with an ephemeral fixture key.
        val rules = checkNotNull(javaClass.getResourceAsStream("/stage-pro-music/rules-v1.json")).use { it.readBytes() }
        val manifest = JSONObject().put("schemaVersion",1).put("appId",UpdateTrustAnchors.APP_ID)
            .put("kind","tingyu-stage-pro-data").put("channel","private_beta").put("revision",1).put("bytes",rules.size)
            .put("sha256",StageProPackPolicy.sha256(rules)).put("minVersionCode",569).put("maxVersionCode",600)
            .put("keyId","fixture").put("signatureAlgorithm",UpdateTrustAnchors.SIGNATURE_ALGORITHM)
        val signature = Signature.getInstance("SHA256withECDSA").run {
            initSign(signer.private)
            update(UpdatePolicy.canonicalizeJsonObject(manifest).encodeToByteArray())
            sign()
        }
        manifest.put("signature",StageProPackPolicy.encode(signature))
        val f = File(ctx.noBackupFilesDir,"stage-pro/installed.json")
        f.parentFile!!.mkdirs()
        f.writeText(JSONObject().put("manifest",manifest.toString()).put("rules",StageProPackPolicy.encode(rules)).toString())
        return StageProPackManager(ctx,policy=StageProPackPolicy(572,mapOf("fixture" to StageProPackPolicy.encode(signer.public.encoded))))
    }

    private fun waitFor(hint: String, predicate: () -> Boolean) {
        val end = System.nanoTime()+5_000_000_000L
        while (!predicate() && System.nanoTime()<end) Thread.sleep(15)
        assertTrue(hint,predicate())
    }
}
