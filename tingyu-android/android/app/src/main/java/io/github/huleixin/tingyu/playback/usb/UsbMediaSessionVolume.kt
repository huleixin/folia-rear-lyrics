package io.github.huleixin.tingyu.playback.usb

import android.media.AudioAttributes
import android.media.VolumeProvider
import android.media.session.MediaSession
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch

/** Phone keys and the system volume panel target the DAC while it owns playback. */
class UsbMediaSessionVolume(private val session: MediaSession, private val output: AudioOutputManager) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var provider: VolumeProvider? = null

    init {
        scope.launch {
            output.snapshot.map { output.directVolumeFraction()?.let { value -> kotlin.math.round(value * 100).toInt() } }
                .distinctUntilChanged().collect { level ->
                    val current = provider
                    if (level == null) {
                        if (current != null) {
                            provider = null
                            session.setPlaybackToLocal(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                        }
                    } else if (current == null) {
                        val hardware = object : VolumeProvider(VOLUME_CONTROL_ABSOLUTE, 100, level) {
                            override fun onAdjustVolume(direction: Int) {
                                if (direction == -1 || direction == 1)
                                    output.usbAudioManager.adjustHardwareVolume(direction, "system_volume_step")
                            }
                            override fun onSetVolumeTo(volume: Int) {
                                output.setDirectVolumeFraction(volume / 100f, "system_volume_panel")
                            }
                        }
                        provider = hardware
                        session.setPlaybackToRemote(hardware)
                    } else if (current.currentVolume != level) current.setCurrentVolume(level)
                }
        }
    }

    fun close() = scope.cancel()
}
