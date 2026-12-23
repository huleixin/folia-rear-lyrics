package io.github.huleixin.tingyu.lx

import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.huleixin.tingyu.LocalAudioServer
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertFalse
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

// Device tests use authored scripts and a public-domain tone from Wikimedia Commons.
@RunWith(AndroidJUnit4::class)
class LxSandboxDeviceTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private val audio = "https://upload.wikimedia.org/wikipedia/commons/c/ce/Tone_440Hz.ogg"
    private val declaration = """
        lx.send(lx.EVENT_NAMES.inited, {sources:{
            wy:{name:'Fixture',type:'music',actions:['musicUrl'],qualitys:['128k']}
        }});
    """.trimIndent()

    @Test fun validatesLargeScriptAndRejectsLocalEgress() = runBlocking {
        val sandbox = LxSandboxClient(context)
        try {
            val script = "/*${"x".repeat(5_240_000)}*/\n" + """
                if (typeof require !== 'undefined' || typeof fetch !== 'undefined' || typeof __http !== 'undefined') {
                    throw Error('Unexpected host API');
                }
                lx.request('http://127.0.0.1/example', {}, (error) => {
                    if (!error) throw Error('Private address was reachable');
                    $declaration
                });
                lx.on(lx.EVENT_NAMES.request, () => Promise.resolve('$audio'));
            """.trimIndent()
            sandbox.start(script, JSONObject(), 10_000)
            assertEquals(listOf("128k"), sandbox.capabilities["wy"])
            assertEquals(audio, sandbox.request(trackRequest(), 4_000).value)
        } finally {
            sandbox.shutdown()
        }
    }

    @Test fun timesOutBusyScriptAndStartsNewSandbox() = runBlocking {
        val stuck = LxSandboxClient(context)
        try {
            val result = runCatching { stuck.start("while (true) {}", JSONObject(), 2_500) }
            assertTrue("busy initialization must fail", result.isFailure)
        } finally {
            stuck.shutdown()
        }
        val next = LxSandboxClient(context)
        try {
            next.start("lx.on(lx.EVENT_NAMES.request, () => Promise.resolve('$audio'));\n$declaration", JSONObject(), 10_000)
            assertEquals(audio, next.request(trackRequest(), 4_000).value)
        } finally {
            next.shutdown()
        }
    }

    @Test fun sandboxAudioPlaysThroughRangeProxyAndContinues() {
        val outcome = runBlocking {
            val sandbox = LxSandboxClient(context)
            try {
                sandbox.start("lx.on(lx.EVENT_NAMES.request, () => Promise.resolve('$audio'));\n$declaration", JSONObject(), 10_000)
                sandbox.request(trackRequest(), 4_000)
            } finally {
                sandbox.shutdown()
            }
        }
        assertTrue(outcome.reason, outcome.ok)
        val proxy = LocalAudioServer.shared(context)
        val first = proxy.registerLxAudio(outcome.value!!)
        val second = proxy.registerLxAudio(outcome.value)
        verifyPlayback(first, second)
    }

    // The test-only Media3 data source maps the two returned URLs to generated PCM.
    @Test fun waitsThenRecoversAndDecodes() {
        val client=LxSandboxClient(context)
        val songs=runBlocking {
            try {
                client.start("""
                    /** @version 563-test */
                    if(lx.env !== 'mobile'||lx.version !== '2.0.0'||!lx.currentScriptInfo.rawScript) throw Error('contract')
                    lx.on(lx.EVENT_NAMES.request, async ({source,action,info}) => {
                        if(source !== 'tx' || action !== 'musicUrl' || info.type !== '128k' ||
                            info.musicInfo._types.flac || info.musicInfo.songId !== 42) throw Error('bad input')
                        if(info.musicInfo.name === 'bad') throw Error('song not found')
                        if(info.musicInfo.name === 'down') throw Error('HTTP 503')
                        if(info.musicInfo.name === 'slow') await new Promise(resolve=>setTimeout(resolve,3100))
                        return 'https://controlled.example/'+info.musicInfo.name+'.wav'
                    })
                    setTimeout(()=>lx.send('inited',{sources:{tx:{type:'music',name:'fixture',actions:['musicUrl'],qualitys:['128k','320k','flac']}}}),70)
                """.trimIndent(),JSONObject().put("name","controlled"),10000)
                suspend fun get(name:String):LxOutcome {
                    val levels=client.capabilities.getValue("tx")
                    val info=LxPlatform.musicInfo("tx","qq","m",name,"fixture","",1,"",
                        """{"songId":42,"mediaMid":"f","_types":{"128k":{"type":"128k"}}}""",levels)
                    val quality=LxPlatform.recordingAttempts(LxPlatform.attemptsFor("lossless",levels),info,true).first()
                    return client.request(JSONObject().put("source","tx").put("action","musicUrl")
                        .put("info",JSONObject().put("type",quality).put("musicInfo",info)),6000)
                }
                val start=System.nanoTime()
                val first=get("slow")
                val elapsed=(System.nanoTime()-start)/1000000
                assertTrue(first.reason,first.ok && elapsed>=3000)
                android.util.Log.i("LxControlled","slow resolved ms=$elapsed")
                assertFalse(get("bad").ok)
                repeat(2){assertFalse(get("down").ok)}
                val second=get("good")
                assertTrue(second.reason,second.ok)
                listOf(first.value!!,second.value!!)
            } finally { client.shutdown() }
        }
        val rate=16000
        val out=java.nio.ByteBuffer.allocate(44+rate*2).order(java.nio.ByteOrder.LITTLE_ENDIAN)
        out.put("RIFF".toByteArray()).putInt(36+rate*2).put("WAVEfmt ".toByteArray()).putInt(16)
            .putShort(1).putShort(1).putInt(rate).putInt(rate*2).putShort(2).putShort(16)
            .put("data".toByteArray()).putInt(rate*2)
        repeat(rate){out.putShort((1000*kotlin.math.sin(it*2*Math.PI*440/rate)).toInt().toShort())}
        verifyPlayback(songs.first(),songs.last(),out.array())
    }

    private fun verifyPlayback(first:String,second:String,pcm:ByteArray?=null) {
        val finished = CountDownLatch(1)
        val error = AtomicReference<PlaybackException>()
        val ready = java.util.concurrent.atomic.AtomicBoolean()
        val indices=mutableListOf<Int>()
        lateinit var player: ExoPlayer
        instrumentation.runOnMainSync {
            player = ExoPlayer.Builder(context).apply {
                if(pcm!=null)setMediaSourceFactory(androidx.media3.exoplayer.source.DefaultMediaSourceFactory(
                    androidx.media3.datasource.DataSource.Factory { androidx.media3.datasource.ByteArrayDataSource(pcm) }))
            }.build().apply {
                volume = 0f
                addListener(object : Player.Listener {
                    override fun onMediaItemTransition(item:MediaItem?,reason:Int){if(item!=null)indices.add(currentMediaItemIndex)}
                    override fun onPlaybackStateChanged(state: Int) {
                        if (state == Player.STATE_READY) ready.set(true)
                        if (state == Player.STATE_ENDED) finished.countDown()
                    }
                    override fun onPlayerError(failure: PlaybackException) {
                        error.set(failure)
                        finished.countDown()
                    }
                })
                setMediaItems(listOf(MediaItem.fromUri(first), MediaItem.fromUri(second)))
                prepare()
                play()
            }
        }
        try {
            assertTrue("Media3 timed out", finished.await(25, TimeUnit.SECONDS))
            error.get()?.let { throw AssertionError("Media3 failed", it) }
            assertTrue(ready.get())
            instrumentation.runOnMainSync { assertEquals(1, player.currentMediaItemIndex)
                if(pcm!=null){
                    android.util.Log.i("LxControlled","indices=$indices endMs="+player.currentPosition)
                    assertEquals(listOf(0,1),indices)
                    assertTrue(player.currentPosition>=900)
                } }
        } finally {
            instrumentation.runOnMainSync { player.release() }
        }
    }

    private fun trackRequest() = JSONObject().put("source", "wy").put("action", "musicUrl")
        .put("info", JSONObject().put("type", "128k").put("musicInfo", JSONObject().put("id", "fixture")))
}
