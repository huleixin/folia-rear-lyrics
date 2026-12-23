package io.github.huleixin.tingyu.cast

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import androidx.core.content.ContextCompat
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.getcapacitor.JSObject
import io.github.huleixin.tingyu.FoliaPlaybackService
import io.github.huleixin.tingyu.MainActivity
import io.github.huleixin.tingyu.RearNativeTrack
import io.github.huleixin.tingyu.playback.NativeAudioEngine
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.net.Inet4Address
import java.net.InetAddress
import java.util.concurrent.atomic.AtomicReference
import javax.xml.parsers.DocumentBuilderFactory

// A test-only receiver and legally generated local waveform. No test discovery entry reaches production.
@RunWith(AndroidJUnit4::class)
class TvCastEndToEndTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val ctx = instrumentation.targetContext
    private val out = requireNotNull(ctx.getExternalFilesDir("dlna-qa"))
    private val sourceDir = "/sdcard/Download/TingyuDLNAQA"
    private val loopback = InetAddress.getByAddress(byteArrayOf(127,0,0,1)) as Inet4Address

    private fun <T> main(block: () -> T): T {
        val result = AtomicReference<Result<T>>()
        instrumentation.runOnMainSync { result.set(runCatching(block)) }
        return result.get().getOrThrow()
    }

    private fun shell(command: String): String =
        ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand(command))
            .bufferedReader().use { it.readText() }

    private fun fixture(name: String): File {
        require(name.matches(Regex("TingyuCastQA-[A-Za-z]+\\.(wav|ttml|lrc)")))
        val dest = File(ctx.cacheDir, name)
        ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand("cat $sourceDir/$name"))
            .use { input -> dest.outputStream().use { input.copyTo(it) } }
        assertTrue("fixture missing $name", dest.length() > 128)
        return dest
    }
    private fun prepare(wave: File, id: String, duration: Long) {
        main {
            if (!FoliaPlaybackService.isRunning()) ContextCompat.startForegroundService(ctx,
                Intent(ctx,FoliaPlaybackService::class.java)
                    .setAction("io.github.huleixin.tingyu.action.START_PLAYBACK")
                    .putExtra("title", "Original DLNA test $id").putExtra("artist", "CC0").putExtra("playing", true))
            val engine = NativeAudioEngine.get(ctx)
            val key = "local:dlna-fixture-$id"
            val command = JSObject().put("action","prepare").put("id","dlna-qa-$id").put("sequence",1L)
                .put("songKey",key).put("uri",Uri.fromFile(wave).toString()).put("title","Cast QA $id")
                .put("artist","Original CC0 QA").put("durationMs",duration).put("interactive",true)
                .put("analysis",true).put("fade",false).put("volume",0.12).put("position",0)
            assertTrue(engine.command(command).optBoolean("accepted"))
            assertTrue(NativeAudioEngine.mediaAction("play"))
        }
        waitFor("native Media3 playback", 15000) {
            main {
                val key = NativeAudioEngine.currentKey()
                NativeAudioEngine.mediaClock(key)?.getOrNull(1) == 1L && FoliaPlaybackService.isRunning()
            }
        }
        assertNull(main { NativeAudioEngine.get(ctx).castIncompatibility() })
    }
    private fun seconds(raw: String): Double {
        val p=raw.split(":")
        return p[0].toInt()*3600.0+p[1].toInt()*60.0+p[2].toDouble()
    }
    /** The exact TTML supplied with the original WAV forms the visual input. Audio is decoded by Media3, not injected. */
    private fun lyricModel(ttml: File?): JSONObject? {
        ttml ?: return null
        val xml=ttml.readText()
        require(!Regex("<!\\s*(DOCTYPE|ENTITY)",RegexOption.IGNORE_CASE).containsMatchIn(xml))
        val f = DocumentBuilderFactory.newInstance()
        runCatching { f.setFeature("http://apache.org/xml/features/disallow-doctype-decl",true) }
        val parser=f.newDocumentBuilder()
        parser.setEntityResolver { _, _ -> throw org.xml.sax.SAXException("external entity denied") }
        val doc = parser.parse(org.xml.sax.InputSource(java.io.StringReader(xml)))
        val lines = JSONArray()
        val p = doc.getElementsByTagName("p")
        for (i in 0 until p.length) {
            val e=p.item(i) as org.w3c.dom.Element
            val words=JSONArray()
            val spans=e.getElementsByTagName("span")
            for (j in 0 until spans.length) {
                val word=spans.item(j) as org.w3c.dom.Element
                words.put(JSONObject().put("text",word.textContent).put("startTime",seconds(word.getAttribute("begin")))
                    .put("endTime",seconds(word.getAttribute("end"))))
            }
            lines.put(JSONObject().put("id","line-$i").put("fullText",e.textContent).put("startTime",seconds(e.getAttribute("begin")))
                .put("endTime",seconds(e.getAttribute("end"))).put("words",words))
        }
        return JSONObject().put("lines",lines).put("isWordByWord",true)
    }
    private fun payload(id: String, duration: Long, style: String, lyrics: JSONObject?): JSONObject {
        val theme = JSONObject().put("name","Midnight Default").put("backgroundColor","#09090b")
            .put("primaryColor","#f4f4f5").put("accentColor","#ae90ff").put("secondaryColor","#71717a")
            .put("fontStyle","sans").put("animationIntensity","normal")
        val key="local:dlna-fixture-$id"
        return JSONObject().put("duration",duration / 1000.0).put("lyricOffsetMs",0)
            .put("config",JSONObject().put("activePlaybackContext","main").put("stageSource",JSONObject.NULL)
                .put("hasTrack",true).put("song",JSONObject().put("id",key).put("name","Cast QA $id"))
                .put("playbackSongKey",key).put("playbackEpoch",RearNativeTrack.epoch())
                .put("songArtist","Original CC0 QA").put("songAlbum",JSONObject.NULL).put("coverUrl",JSONObject.NULL)
                .put("lyrics", lyrics ?: JSONObject.NULL).put("theme",theme).put("isDaylight",false)
                .put("visualizerMode",style).put("lyricsFontScale",1).put("visualizerOpacity",1)
                .put("subtitleOverlayOpacity",1).put("staticMode",false).put("hideTranslationSubtitle",false)
                .put("seed","cast-qa-$id").put("updatedAt",System.currentTimeMillis()))
    }
    private fun waitFor(label: String, timeout: Long, check: () -> Boolean) {
        val until=SystemClock.elapsedRealtime()+timeout
        while (SystemClock.elapsedRealtime()<until) {
            if(check())return
            val state=TvCastController.state.value
            if(state.phase=="error" && label!="stopped") error("$label: ${state.detail}")
            Thread.sleep(150)
        }
        error("$label timeout; state=${TvCastController.state.value}")
    }
    private fun publishWhenReady(config: JSONObject) {
        waitFor("renderer configured", 15000) { main { TvStageRenderer.active() && TvStageRenderer.publishFromPhone(config) } }
    }
    @Test fun realDynamicStageAudioAndLockscreen() {
        out.mkdirs()
        val report=JSONObject()
        val reportFile=File(out,"dynamic-report.json")
        val capture=File(out,"dynamic.ts")
        val wave=fixture("TingyuCastQA-A.wav")
        val lyrics=lyricModel(fixture("TingyuCastQA-A.ttml"))
        ActivityScenario.launch(MainActivity::class.java).use {
            try {
                prepare(wave,"A",48000)
                val config=payload("A",48000,"hanabi",lyrics)
                DlnaLoopbackReceiver(loopback,capture).use { receiver ->
                    val device=receiver.device()
                    val begin=SystemClock.elapsedRealtime()
                    main { TvCastController.connectDiscovered(ctx,device) }
                    publishWhenReady(config)
                    waitFor("receiver active",32000) { TvCastController.state.value.phase=="active" }
                    report.put("connectedMs",SystemClock.elapsedRealtime()-begin)
                    val active=main { TvCastController.counters() }
                    report.put("active",active)
                    assertTrue(active.optBoolean("muted"))
                    assertTrue(active.optLong("nonZeroSamples")>0)
                    Thread.sleep(4500)
                    val before=main { TvCastController.counters() }
                    report.put("beforeLock",before)
                    val bytes=receiver.capturedBytes
                    shell("input keyevent 223")
                    Thread.sleep(7500)
                    val after=main { TvCastController.counters() }
                    report.put("afterLock",after)
                    report.put("screenOff",!ctx.getSystemService(android.os.PowerManager::class.java).isInteractive)
                    report.put("receivedGrowthLocked",receiver.capturedBytes-bytes)
                    assertEquals("active",TvCastController.state.value.phase)
                    assertTrue("video froze while locked", after.optLong("videoFrames")-before.optLong("videoFrames")>15)
                    assertTrue("audio froze while locked", after.optLong("audioFrames")-before.optLong("audioFrames")>40)
                    assertTrue("renderer tick loop froze during screen-off",after.optLong("renderTotalTicks")-before.optLong("renderTotalTicks")>8)
                    assertTrue("local decoded PCM was not silenced",after.optLong("mutedPcmBytes")>before.optLong("mutedPcmBytes"))
                    assertTrue("receiver stalled while locked",receiver.capturedBytes>bytes+188*30)
                    shell("input keyevent 224")
                    shell("wm dismiss-keyguard")
                    Thread.sleep(4000)
                    report.put("afterWake",main { TvCastController.counters() })
                    main { TvCastController.stop() }
                    waitFor("stopped",12000) { TvCastController.state.value.phase in setOf("idle","error") }
                    report.put("stoppedState",TvCastController.state.value.phase)
                    report.put("stoppedDetail",TvCastController.state.value.detail ?: "")
                    report.put("stopped",main { TvCastController.counters() })
                    report.put("operations",JSONArray(receiver.operationLog))
                    assertTrue(receiver.operationLog.contains("Stop"))
                    assertFalse(main { TvStageRenderer.active() })
                    assertTrue("capture too short",receiver.capturedBytes>188*500)
                }
                report.put("ok",true)
            } catch (e: Throwable) {
                report.put("ok",false).put("error",e.message ?: e.javaClass.simpleName)
                report.put("state",TvCastController.state.value.toString())
                report.put("counters",main { TvCastController.counters() })
                throw e
            } finally {
                shell("input keyevent 224"); shell("wm dismiss-keyguard")
                main { TvCastController.stop(); NativeAudioEngine.mediaAction("pause") }
                reportFile.writeText(report.toString(2))
            }
        }
    }

    /** Additional genuinely encoded scenes and an explicit seek/new session are run independently. */
    @Test fun realStaticNoLyricsAndMachi() {
        out.mkdirs()
        val report=JSONArray()
        ActivityScenario.launch(MainActivity::class.java).use {
            for ((id,style,ms) in listOf(Triple("B","machi",36000L),Triple("NoLyrics","still",24000L))) {
                val entry=JSONObject().put("scene",style)
                try {
                    val wave=fixture("TingyuCastQA-$id.wav")
                    val lyrics=if(id=="B")lyricModel(fixture("TingyuCastQA-B.ttml"))else null
                    prepare(wave,id,ms)
                    val config=payload(id,ms,style,lyrics)
                    DlnaLoopbackReceiver(loopback,File(out,"$style.ts")).use { receiver ->
                        val started=SystemClock.elapsedRealtime()
                        val verifiedDevice=receiver.device()
                        main { TvCastController.connectDiscovered(ctx,verifiedDevice) }
                        publishWhenReady(config)
                        waitFor("receiver active",32000){TvCastController.state.value.phase=="active"}
                        entry.put("connectedMs",SystemClock.elapsedRealtime()-started)
                        Thread.sleep(6500)
                        entry.put("sample",main { TvCastController.counters() })
                        assertTrue(receiver.capturedBytes>188*200)
                        main { TvCastController.stop() }
                        waitFor("stopped",12000) { TvCastController.state.value.phase in setOf("idle","error") }
                        assertTrue(receiver.operationLog.contains("Stop"))
                    }
                    entry.put("ok",true)
                } catch (e: Throwable) {
                    entry.put("ok",false).put("error",e.message ?: e.javaClass.simpleName)
                    throw e
                } finally {
                    main { TvCastController.stop(); NativeAudioEngine.mediaAction("pause") }
                    report.put(entry)
                    File(out,"additional-scenes.json").writeText(report.toString(2))
                }
            }
        }
    }

    @Test fun realTransportRebind() {
        val report=JSONObject()
        val wave=fixture("TingyuCastQA-A.wav")
        val lyrics=lyricModel(fixture("TingyuCastQA-A.ttml"))
        ActivityScenario.launch(MainActivity::class.java).use {
            try {
                prepare(wave,"A",48000)
                val config=payload("A",48000,"hanabi",lyrics)
                DlnaLoopbackReceiver(loopback,File(out,"rebind.ts")).use { receiver ->
                    main { TvCastController.connectDiscovered(ctx,receiver.device()) }
                    publishWhenReady(config)
                    waitFor("receiver active",32000) { TvCastController.state.value.phase=="active" }
                    val uri1=receiver.requestedUri
                    Thread.sleep(1800)
                    main { assertTrue(NativeAudioEngine.mediaAction("pause")) }
                    waitFor("paused",15000) { TvCastController.state.value.phase=="paused" }
                    report.put("paused",main { TvCastController.counters() })
                    main { assertTrue(NativeAudioEngine.mediaAction("play")) }
                    waitFor("resumed",32000) { TvCastController.state.value.phase=="active" && receiver.requestedUri!=uri1 }
                    report.put("resumed",main { TvCastController.counters() })
                    val uri2=receiver.requestedUri
                    main { NativeAudioEngine.mediaSeek(15000) }
                    Thread.sleep(200)
                    main { NativeAudioEngine.mediaSeek(20000) }
                    waitFor("seek rebound",32000) { TvCastController.state.value.phase=="active" && receiver.requestedUri!=uri2 }
                    val sample=main { TvCastController.counters() }
                    report.put("seek",sample)
                    assertTrue("latest explicit seek anchor not preserved: $sample", kotlin.math.abs(sample.optLong("anchorMediaPositionMs")-20000)<750)
                    assertTrue(sample.optBoolean("muted"))
                    Thread.sleep(2000)
                    main { TvCastController.stop() }
                    waitFor("stopped",12000){TvCastController.state.value.phase in setOf("idle","error")}
                    report.put("operations",JSONArray(receiver.operationLog))
                    assertTrue(receiver.operationLog.count { it=="Play" }>=3)
                }
                report.put("ok",true)
            } catch(e:Throwable){
                report.put("ok",false).put("error",e.message ?: e.javaClass.simpleName)
                report.put("counters",main { TvCastController.counters() })
                throw e
            } finally {
                main { TvCastController.stop(); NativeAudioEngine.mediaAction("pause") }
                File(out,"rebind-report.json").writeText(report.toString(2))
            }
        }
    }
}