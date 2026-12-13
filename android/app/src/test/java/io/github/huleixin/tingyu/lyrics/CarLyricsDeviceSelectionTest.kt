package io.github.huleixin.tingyu.lyrics

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CarLyricsDeviceSelectionTest {
    private val icar = LyricsDevice(id = "icar", name = "iCAR 03", kind = LyricsDeviceKind.UNKNOWN)
    private val carAudio = LyricsDevice(id = "car-audio", name = "Car Audio", kind = LyricsDeviceKind.CAR)
    private val headphones = LyricsDevice(id = "buds", name = "FreeBuds 5", kind = LyricsDeviceKind.HEADPHONES)

    @Test fun unknownHeadUnitNeedsOneMarkAndThenReconnectsAutomatically() {
        val before = LyricsPreferencesState()
        assertNull(selectCarLyricsDevice(listOf(icar), before))

        val marked = before.markCarDevice(icar.id, icar.name)
        assertEquals(CarDeviceProfile.TYPE_CAR, marked.carProfiles.single().typeOverride)
        assertEquals(icar.id, marked.device)

        // A fresh reconnect (same settings persisted, live device list rebuilt) must select it.
        val reconnect = listOf(icar)
        assertEquals(icar.id, selectCarLyricsDevice(reconnect, marked)?.id)
        assertEquals(icar.id, selectCarLyricsDevice(decorateCarDevices(reconnect, marked.carProfiles), marked)?.id)
    }

    @Test fun manualMarkOutranksAnAutoDetectedStreamingCar() {
        val state = LyricsPreferencesState().markCarDevice(icar.id, icar.name)
        val streamingAutoCar = carAudio.copy(id = "other", name = "Other car", streaming = true)
        val selected = selectCarLyricsDevice(decorateCarDevices(listOf(streamingAutoCar, icar), state.carProfiles), state)
        assertEquals(icar.id, selected?.id)
    }

    @Test fun unmarkRestoresAutomaticSelectionAndKeepsPerDeviceConfiguration() {
        var state = LyricsPreferencesState().markCarDevice(icar.id, icar.name)
        state = state.copy(
            carProfiles = state.carProfiles.map {
                it.copy(protocol = "avrcp", offsetMs = 750, content = "paired")
            },
        )
        assertEquals(icar.id, selectCarLyricsDevice(listOf(icar), state)?.id)

        val unmarked = state.unmarkCarDevice(icar.id)
        assertEquals("", unmarked.device)
        val kept = unmarked.carProfiles.single()
        assertEquals(CarDeviceProfile.TYPE_AUTO, kept.typeOverride)
        assertEquals("avrcp", kept.protocol)
        assertEquals(750, kept.offsetMs ?: -1)
        assertEquals("paired", kept.content)
        assertNull(selectCarLyricsDevice(listOf(icar), unmarked))

        // Automatic selection still works for a real car class after the override is removed.
        assertEquals("car-audio", selectCarLyricsDevice(listOf(carAudio), unmarked)?.id)
    }

    @Test fun explicitSelectionOfHeadphonesNeverTriggersLyrics() {
        val state = LyricsPreferencesState(device = headphones.id)
        assertNull(selectCarLyricsDevice(listOf(headphones), state))
        assertEquals(carAudio.id, selectCarLyricsDevice(listOf(headphones, carAudio), state)?.id)
    }

    @Test fun legacyExplicitSelectionOfAnActuallyClassifiedCarKeepsWorking() {
        val state = LyricsPreferencesState(device = carAudio.id)
        assertEquals(carAudio.id, selectCarLyricsDevice(listOf(carAudio), state)?.id)
    }

    @Test fun classifierNeverInfersACarFromItsName() {
        assertEquals(LyricsDeviceKind.UNKNOWN, classifyBluetoothAudioKind(1032, "iCAR 03"))
        assertEquals(LyricsDeviceKind.UNKNOWN, classifyBluetoothAudioKind(1052, "Toyota Corolla"))
        assertEquals(LyricsDeviceKind.UNKNOWN, classifyBluetoothAudioKind(1064, "BMW 5 Series"))
        assertEquals(LyricsDeviceKind.HEADPHONES, classifyBluetoothAudioKind(1048, "WH-1000XM5"))
        assertEquals(LyricsDeviceKind.HEADPHONES, classifyBluetoothAudioKind(1044, "小爱耳机"))
        assertEquals(LyricsDeviceKind.SPEAKER, classifyBluetoothAudioKind(1044, "JBL Flip 6"))
        assertEquals(LyricsDeviceKind.CAR, classifyBluetoothAudioKind(1056, "Unknown"))
    }

    @Test fun profileKindMappingCoversLegacyAndOverrides() {
        assertEquals(LyricsDeviceKind.CAR, profileDeviceKind(CarDeviceProfile.TYPE_CAR))
        assertEquals(LyricsDeviceKind.HEADPHONES, profileDeviceKind(CarDeviceProfile.TYPE_HEADSET))
        assertEquals(LyricsDeviceKind.SPEAKER, profileDeviceKind(CarDeviceProfile.TYPE_SPEAKER))
        assertEquals(LyricsDeviceKind.UNKNOWN, profileDeviceKind(CarDeviceProfile.TYPE_UNKNOWN))
        assertNull(profileDeviceKind(CarDeviceProfile.TYPE_AUTO))
        assertNull(profileDeviceKind(null))
        assertTrue(isCarDeviceMarked(CarDeviceProfile(typeOverride = CarDeviceProfile.TYPE_CAR)))
        assertFalse(isCarDeviceMarked(CarDeviceProfile(typeOverride = CarDeviceProfile.TYPE_AUTO)))
    }

    @Test fun markingTheSeventeenthDeviceKeepsTheNewProfile() {
        var state = LyricsPreferencesState()
        repeat(16) { index -> state = state.markCarDevice("old-$index", "Old $index") }
        state = state.markCarDevice("new", "New car")
        assertEquals(16, state.carProfiles.size)
        assertEquals("new", state.carProfiles.first().id)
        assertEquals("new", state.device)
        assertFalse(state.carProfiles.any { it.id == "old-0" })
        assertTrue(state.carProfiles.any { it.id == "old-15" })
    }
}
