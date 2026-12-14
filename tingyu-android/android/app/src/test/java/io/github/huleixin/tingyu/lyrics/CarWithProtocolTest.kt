package io.github.huleixin.tingyu.lyrics

import android.media.MediaMetadata
import android.os.Bundle
import io.github.huleixin.tingyu.minimal.*
import kotlinx.coroutines.flow.MutableStateFlow
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLooper
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [30])
class CarWithProtocolTest {
    private val protocol = CarLyricsProtocol.XIAOMI_CARWITH
    private val car = LyricsDevice("A", "demo", LyricsDeviceKind.CAR, streaming = true)
    private val settings = LyricsPreferencesState(bluetooth = true, carMode = "auto", device = "A",
        carProfiles = listOf(CarDeviceProfile("A", protocol = protocol.key, content = "paired", offsetMs = 250)))
    private val lyrics = MinimalLyrics("s", "ep", "v1", MinimalLyricsStatus.READY,
        listOf(MinimalLyricLine(1.0, 4.0, "First", "一"), MinimalLyricLine(4.0, 7.0, "Last", "二")))
    private val playback = MinimalPlayback(MinimalTrack("s", durationMs = 8000), epoch = "ep",
        source = MinimalClockSource.ENGINE, anchorPositionMs = 900)
    private val state = MinimalPlayerState(playback = playback, lyrics = lyrics)
    private fun metadata(key: String = "s") = MediaMetadata.Builder()
        .putString(MediaMetadata.METADATA_KEY_MEDIA_ID, key)
        .putString(MediaMetadata.METADATA_KEY_TITLE, "Original")
        .putString(MediaMetadata.METADATA_KEY_ARTIST, "Artist")
        .putLong(MediaMetadata.METADATA_KEY_DURATION, 8000L)
        .putString("another.module", "retained").build()

    @Test fun settingsBeforePlaybackDoNotCopyStaleOrDisabledState() {
        val ui = CarLyricsDiagnostics.forSettings(settings, null, settings.carProfiles.first(), true)
        assertTrue(ui.enabled)
        assertFalse(ui.metadataSubmitted)
        assertEquals(CarLyricsReason.NO_DEVICE, ui.reason)
        assertEquals("xiaomi_carwith", ui.requestedProtocol)
        val text = CarLyricsDiagnostics.localSummary(ui)
        assertTrue(text.contains("xiaomi_carwith"))
        assertTrue(text.contains("no_device"))
        assertFalse(text.contains("demo"))
    }

    @Test fun explicitOnlyAndDevicePrecedenceSurviveRoundTrip() {
        val restored = LyricsPreferencesState.from(settings.json())
        assertEquals(settings.carProfiles, restored.carProfiles)
        val selected = selectCarLyricsDevice(listOf(car), restored)
        assertEquals(car, selected)
        for (vivo in listOf(false, true)) {
            assertEquals(protocol, requestedCarProtocol(restored, restored.carProfiles.first()).resolve(vivo))
            assertNotEquals(protocol, requestedCarProtocol(restored, null).resolve(vivo))
            val global = LyricsPreferencesState.from(settings.copy(carMode = protocol.key).json())
            assertEquals(protocol, requestedCarProtocol(global, CarDeviceProfile("B")).resolve(vivo))
            assertEquals(CarLyricsProtocol.AVRCP, requestedCarProtocol(global, CarDeviceProfile("A", protocol="avrcp")).resolve(vivo))
        }
        assertFalse(protocol.blockedByCarUi(true))
        assertTrue(CarLyricsProtocol.AVRCP.blockedByCarUi(true))
        assertNull(selectCarLyricsDevice(listOf(car.copy(kind = LyricsDeviceKind.HEADPHONES)), restored))
        assertNull(selectCarLyricsDevice(emptyList(), restored))
        val other = selectCarLyricsDevice(listOf(car.copy(id = "B")), restored)
        assertNotEquals(protocol, requestedCarProtocol(restored, restored.carProfiles.find { it.id == other?.id }))
        assertNull(selectCarLyricsDevice(listOf(car.copy(manualKind = LyricsDeviceKind.HEADPHONES)), restored))
    }

    @Test fun wholeStatusAndLineUseOriginalAndSameOffset() {
        val tx = CarWithTimeline(lyrics, CarLyricsContent.PAIRED, 250)
        val lrc = tx.build()!!
        assertEquals("[00:00.75]First / 一\r\n[00:03.75]Last / 二\r\n", lrc.text)
        val whole = CarWithProtocol.metadata(metadata(), lrc, null)
        assertFalse(whole.containsKey(CarWithProtocol.LINE))
        assertTrue(whole.containsKey(CarWithProtocol.STATUS))
        assertEquals(0L, whole.getLong(CarWithProtocol.STATUS))
        val frame = CarWithProtocol.metadata(metadata(), lrc, tx.line(CarLyricsTimeline.indexAt(state, 0, 250)))
        assertEquals("First / 一", frame.getString("ucar.media.metadata.LYRICS_LINE"))
        assertEquals(lrc.text, frame.getString("ucar.media.metadata.LYRICS_WHOLE"))
        assertFalse(frame.containsKey(VivoUcarProtocol.KEY_SUPPORT_EVENT))
        assertEquals("Original", frame.getString(MediaMetadata.METADATA_KEY_TITLE))
        assertEquals("Artist", frame.getString(MediaMetadata.METADATA_KEY_ARTIST))
        assertEquals(8000L, frame.getLong(MediaMetadata.METADATA_KEY_DURATION))
        assertEquals("retained", frame.getString("another.module"))
        assertFalse(CarWithProtocol.matches(metadata("other"), state))
        assertFalse(CarWithProtocol.matches(metadata(), state.copy(lyrics = lyrics.copy(epoch = "old"))))
        assertFalse(tx.matches(lyrics.copy(version = "new"), tx.content, tx.offset))
        assertFalse(tx.matches(lyrics, tx.content, -250))
        assertNull(CarWithTimeline(lyrics.copy(lines=listOf(MinimalLyricLine(text="unsynced"))), tx.content, 0).build())
    }

    // Replace only external input flows. Exercise the real manager, routeHeld and asynchronous writer.
    @Suppress("UNCHECKED_CAST")
    private fun <T> input(owner: Any): MutableStateFlow<T> =
        owner.javaClass.getDeclaredField("mutable").apply { isAccessible = true }.get(owner) as MutableStateFlow<T>

    @Test fun sessionReceivesLateLyricsSeekTestRestoreSwitchAndDisconnect() {
        val app = RuntimeEnvironment.getApplication()
        val prefs = LyricsPreferences.get(app)
        val initial = prefs.state.value
        prefs.update { settings }
        val source = LyricsProjectionSource(MinimalPlayerRuntime.get(app)).also { it.close() }
        val devices = A2dpLyricsDevices(app).also { it.close() }
        val tracks = input<LyricsProjection>(source)
        val routes = input<LyricsDevicesState>(devices)
        val published = mutableListOf<MediaMetadata>()
        val events = mutableListOf<Bundle>()
        val sync = mutableListOf<Boolean>()
        val sink = object : CarLyricsSessionSink {
            override fun publishMetadata(metadata: MediaMetadata, syncQueue: Boolean) {
                published.add(metadata)
                sync.add(syncQueue)
            }
            override fun publishSessionExtras(extras: Bundle) { events.add(extras) }
        }
        routes.value = LyricsDevicesState("connected", listOf(car))
        val manager = CarLyricsManager(app,source,sink,prefs,devices)
        fun emit(value: MinimalPlayerState) { tracks.value = LyricsProjection(value); ShadowLooper.idleMainLooper() }
        fun whole() = published.last().containsKey(CarWithProtocol.WHOLE)
        fun waitForWhole() {
            repeat(150) {
                ShadowLooper.idleMainLooper()
                if (whole()) return
                Thread.sleep(8)
            }
            fail("Timed out waiting for timeline: " + CarLyricsDiagnostics.state.value.reason)
        }
        try {
            manager.canonical(metadata())
            emit(state.copy(lyrics = lyrics.copy(status = MinimalLyricsStatus.LOADING)))
            assertFalse(whole())
            emit(state)
            waitForWhole()
            val count = published.size
            manager.canonical(metadata())
            assertEquals(count,published.size)
            val seek = state.copy(playback = playback.copy(anchorPositionMs = 5000))
            emit(seek)
            assertEquals("Last / 二", published.last().getString(CarWithProtocol.LINE))
            assertFalse(sync.last())
            assertTrue(manager.test(wholeOnly = true))
            assertTrue(whole())
            assertFalse(published.last().containsKey(CarWithProtocol.LINE))
            ShadowLooper.idleMainLooper(16, TimeUnit.SECONDS)
            assertEquals("Last / 二", published.last().getString(CarWithProtocol.LINE))
            manager.canonical(MediaMetadata.Builder(metadata()).putString(MediaMetadata.METADATA_KEY_ART_URI,"art").build())
            assertTrue(whole())
            assertEquals("art", published.last().getString(MediaMetadata.METADATA_KEY_ART_URI))
            prefs.update { settings.copy(carProfiles=emptyList(), carMode="avrcp") }
            assertFalse(whole())
            prefs.update { settings }
            waitForWhole()
            emit(state.copy(lyrics = lyrics.copy(status=MinimalLyricsStatus.NONE)))
            assertFalse(whole())
            emit(state)
            waitForWhole()
            routes.value = LyricsDevicesState("disconnected")
            assertFalse(whole())
            routes.value = LyricsDevicesState("connected", listOf(car.copy(streaming=false)))
            assertFalse(manager.test())
            assertFalse(whole())
            routes.value = LyricsDevicesState("connected", listOf(car))
            waitForWhole()
            prefs.update { settings.copy(bluetooth = false) }
            assertFalse(whole())
            prefs.update { settings }
            waitForWhole()
            manager.canonical(metadata("other"))
            assertFalse(whole())
            assertFalse(published.last().containsKey(CarWithProtocol.STATUS))
            assertTrue(events.isEmpty())
        } finally {
            manager.close()
            prefs.update { initial }
        }
    }
}
