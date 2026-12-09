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
        val finished = CountDownLatch(1)
        val error = AtomicReference<PlaybackException>()
        val ready = java.util.concurrent.atomic.AtomicBoolean()
        lateinit var player: ExoPlayer
        instrumentation.runOnMainSync {
            player = ExoPlayer.Builder(context).build().apply {
                volume = 0f
                addListener(object : Player.Listener {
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
            instrumentation.runOnMainSync { assertEquals(1, player.currentMediaItemIndex) }
        } finally {
            instrumentation.runOnMainSync { player.release() }
        }
    }

    private fun trackRequest() = JSONObject().put("source", "wy").put("action", "musicUrl")
        .put("info", JSONObject().put("type", "128k").put("musicInfo", JSONObject().put("id", "fixture")))
}
