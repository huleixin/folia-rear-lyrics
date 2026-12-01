package io.github.huleixin.tingyu.lyrics

import android.media.MediaMetadata
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class CarLyricsProtocolTest {
    private fun original() = MediaMetadata.Builder()
        .putString(MediaMetadata.METADATA_KEY_MEDIA_ID, "tx:1")
        .putString(MediaMetadata.METADATA_KEY_TITLE, "Song")
        .putString(MediaMetadata.METADATA_KEY_ARTIST, "Artist")
        .putLong(MediaMetadata.METADATA_KEY_DURATION, 180000)
        .build()

    @Test fun vivoMetadataCarriesFullLrcStatusAndCapabilityWithoutTouchingSongFields() {
        val shown = VivoUcarProtocol.metadataWithLyrics(original(), "[00:00.00]line\r\n")
        assertEquals("[00:00.00]line\r\n", shown.getString(VivoUcarProtocol.KEY_LYRICS_WHOLE))
        assertEquals(0L, shown.getLong(VivoUcarProtocol.KEY_LYRICS_STATUS))
        assertEquals(31L, shown.getLong(VivoUcarProtocol.KEY_SUPPORT_EVENT))
        assertEquals("Song", shown.getString(MediaMetadata.METADATA_KEY_TITLE))
        assertEquals("Artist", shown.getString(MediaMetadata.METADATA_KEY_ARTIST))
        assertEquals("tx:1", shown.getString(MediaMetadata.METADATA_KEY_MEDIA_ID))
    }

    @Test fun vivoEventUsesTheDocumentedSpellingAndTitleArtistId() {
        val event = VivoUcarProtocol.lyricEvent("Song|Artist", "[00:00.00]line\r\n")
        assertEquals("vivomusicmix.extra.lrc_change", event.getString(VivoUcarProtocol.EXTRA_ACTION_KEY))
        assertEquals("Song|Artist", event.getString(VivoUcarProtocol.EXTRA_MEDIA_ID_KEY))
        assertEquals("[00:00.00]line\r\n", event.getString(VivoUcarProtocol.EXTRA_LYRIC_KEY))
        // The misspelling is intentional and part of the transfer contract.
        assertEquals("vivomusicmix.extra.key.meidia_id", VivoUcarProtocol.EXTRA_MEDIA_ID_KEY)
    }

    @Test fun contentAndProtocolParsingNeverGuessUnknownValues() {
        assertEquals(CarLyricsProtocol.AUTO, CarLyricsProtocol.from("unknown"))
        assertEquals(CarLyricsProtocol.AUTO, CarLyricsProtocol.from(""))
        assertEquals(CarLyricsProtocol.AVRCP, CarLyricsProtocol.from("avrcp"))
        assertEquals(CarLyricsProtocol.VIVO_UCAR, CarLyricsProtocol.from("vivo_ucar"))
        assertEquals(CarLyricsContent.ORIGINAL, CarLyricsContent.from("bad"))
        assertEquals(CarLyricsContent.PAIRED, CarLyricsContent.from("paired"))
    }

    @Test fun capabilitiesDoNotClaimAVRCPHasALyricField() {
        val avrcp = CarLyricsEnvironment.capabilities(CarLyricsProtocol.AVRCP)
        assertTrue(avrcp.titleField)
        assertFalse(avrcp.fullTimeline)
        assertFalse(avrcp.vehicleConfirmable)
        val vivo = CarLyricsEnvironment.capabilities(CarLyricsProtocol.VIVO_UCAR)
        assertTrue(vivo.fullTimeline)
        assertFalse(vivo.titleField)
        assertFalse(vivo.vehicleConfirmable)
    }

    @Test fun preferencesMigrateOldCarContentAndClampHostileProfiles() {
        val raw = JSONObject()
            .put("bluetooth", true)
            .put("device", "hash")
            .put("btMode", "unknown")
            .put("btContent", "original")
            .put("btIntervalMs", 1)
            .put("btMaxChars", 9000)
            .put("carContent", "paired") // old key, intentionally ignored
            .put("carMode", "unknown")
            .put("carOffsetMs", 9000)
            .put("carProfiles", JSONArray().apply {
                put(JSONObject().put("id", "a").put("name", "车机").put("type", "bad")
                    .put("protocol", "bad").put("offsetMs", 9000).put("content", "bad"))
                put(JSONObject().put("id", "a").put("name", "duplicate"))
                put(JSONObject().put("id", "").put("name", "empty"))
            })
        val settings = LyricsPreferencesState.from(raw)
        assertTrue(settings.bluetooth)
        assertEquals("hash", settings.device)
        assertEquals("title", settings.btMode)
        assertEquals(1500, settings.btIntervalMs)
        assertEquals(180, settings.btMaxChars)
        assertEquals("original", settings.btContent)
        assertEquals("auto", settings.carMode)
        assertEquals(3000, settings.carOffsetMs)
        assertEquals(1, settings.carProfiles.size)
        val profile = settings.carProfiles.single()
        assertEquals("a", profile.id)
        assertEquals(CarDeviceProfile.TYPE_AUTO, profile.typeOverride)
        assertEquals(CarDeviceProfile.PROTOCOL_INHERIT, profile.protocol)
        assertEquals(3000, profile.offsetMs)
        assertNull(profile.content)
    }

    @Test fun carPreferencesRoundTripAndKeepDeviceMemoryBounded() {
        val profiles = (0 until 20).map { index ->
            CarDeviceProfile(
                id = "id$index", name = "设备$index", typeOverride = CarDeviceProfile.TYPE_CAR,
                protocol = if (index == 0) "vivo_ucar" else CarDeviceProfile.PROTOCOL_INHERIT,
                offsetMs = if (index == 0) -500 else null,
                content = if (index == 0) "paired" else null,
            )
        }.toList()
        val settings = LyricsPreferencesState(
            bluetooth = true, device = "id0", btMode = "two_lines", btContent = "translation",
            btIntervalMs = 5000, btMaxChars = 64, carMode = "vivo_ucar", carOffsetMs = -750,
            carProfiles = profiles,
        )
        val decoded = LyricsPreferencesState.from(settings.json())
        assertEquals(16, decoded.carProfiles.size)
        assertEquals(settings.copy(carProfiles = profiles.take(16)), decoded)
        assertTrue(decoded.json().getJSONArray("carProfiles").length() == 16)
    }
}
