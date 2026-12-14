/*
 * Copyright (c) 2026 libusbdac Project
 * UsbControlWriterImpl.kt is part of libusbdac.
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 * GNU General Public License for more details.
 *
 * You should have received a copy of the GNU General Public License
 * along with this program.  If not, see <https://www.gnu.org/licenses/>.
 */

package org.ostrichbat2k.usbdac.control

import org.ostrichbat2k.usbdac.UsbAudioManager.ClaimOutcome
import org.ostrichbat2k.usbdac.UsbDacPreferences
import org.ostrichbat2k.usbdac.activation.UsbDacActivatorImpl
import org.ostrichbat2k.usbdac.protocol.UacStreamFormat
import org.ostrichbat2k.usbdac.protocol.UsbAudioController
import org.ostrichbat2k.usbdac.protocol.UsbAudioSession
import org.ostrichbat2k.usbdac.streaming.UsbAudioOutput
import kotlin.concurrent.withLock
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

internal class UsbControlWriterImpl(
    private val usbSettings: UsbDacPreferences,
    private val volumeController: UsbVolumeController,
    private val getActiveSession: () -> UsbAudioSession?,
    private val getActiveFormat: () -> UacStreamFormat?,
    private val getActiveRateHz: () -> Int,
    private val requestClaim: () -> ClaimOutcome,
    // Always the same fixed grace-period/no-wait/no-escalate release -- see UsbAudioManager.
    // releaseClaim's own doc comment for why every Settings-screen write uses exactly this.
    private val releaseClaim: () -> Unit,
    private val getControlState: () -> UsbControlState?,
    private val publishControlState: (UsbControlState?) -> Unit,
    private val log: (String) -> Unit,
    private val volumeWritable: () -> Boolean = { true },
) : UsbControlWriter {
    override fun refreshControlState(session: UsbAudioSession, format: UacStreamFormat, deviceName: String) {
        val mixerUnitId = session.topology.mixerUnitId
        val mixerBase = session.topology.mixerInputChannelBase
        // Was hardcoded to a stereo-in/stereo-out grid -- see UsbDacActivatorImpl.activate's
        // identical fix for why this scales with the device's own real channel count instead.
        // Every session here is always one that's already normalized (see its channel-count
        // fallback), so no coerce is needed on this read.
        val mixerChannelCount = session.topology.channelCount
        val mixerChannels =
            if (mixerUnitId >= 0 && mixerBase >= 0) {
                (mixerBase until mixerBase + mixerChannelCount).flatMap { inCh ->
                    (1..mixerChannelCount).map { outCh -> inCh to outCh }
                }
            } else {
                emptyList()
            }
        val mixerGains =
            mixerChannels.associateWith { (inCh, outCh) ->
                UsbAudioController.getMixerGain(session, mixerUnitId, inCh, outCh)
            }
        val mixerGainRange =
            mixerChannels.firstOrNull()?.let { (inCh, outCh) ->
                UsbAudioController.getMixerGainRange(session, mixerUnitId, inCh, outCh)
            }
        val channels = session.topology.volumeChannels
        val levels = channels.map { UsbAudioController.getVolume(session, it) }
        val ranges = channels.map { UsbAudioController.getVolumeRange(session, it) }
        val volume = if (levels.all { it != null }) levels.filterNotNull().maxOrNull() else null
        val volumeRange = if (ranges.isNotEmpty() && ranges.all { it != null }) {
            val commonMin = ranges.filterNotNull().maxOf { it.first }
            val commonMax = ranges.filterNotNull().minOf { it.second }
            (commonMin to commonMax).takeIf { commonMin < commonMax }
        } else null
        if (getActiveSession() !== session) return
        publishControlState(
            UsbControlState(
                deviceName = deviceName,
                formats = session.topology.formats,
                activeFormat = format,
                sampleRateHz = getActiveRateHz(),
                muted = UsbAudioController.getMute(session),
                volume = volume,
                volumeRange = volumeRange,
                mixerChannels = mixerChannels,
                mixerGains = mixerGains,
                mixerGainRange = mixerGainRange,
                clockSupportedRates = session.clockSupportedRates))
    }

    /** Live-adjusts the active session's mute state, if any; reflected in [UsbAudioManager.controlState]. */
    override fun setMuted(muted: Boolean) {
        val session = getActiveSession() ?: return
        val format = getActiveFormat() ?: return
        // A Settings-screen tweak needs the interface claimed the same as real streaming does --
        // see requestClaim's doc comment -- and releaseClaim() hands it straight back to Android
        // after the usual grace period rather than leaving it claimed indefinitely just because
        // the user poked a control once.
        if (requestClaim() == ClaimOutcome.FAILED) return
        UsbAudioController.setMute(session, muted)
        log("User set mute=$muted")
        refreshControlState(session, format, session.device.productName ?: session.device.deviceName)
        releaseClaim()
    }

    // Dedicated to serializing [setVolume]'s own control transfers off whichever thread calls it
    // (the physical volume keys dispatch through MediaSessionCompat's callback handler, i.e. the
    // main thread) -- see [setVolume]'s doc comment for why this exists.
    private val volumeExecutor =
        Executors.newSingleThreadExecutor { r -> Thread(r, "UsbAudioControl-Volume").apply { isDaemon = true } }
    override fun shutdownExecutorForTest() { volumeExecutor.shutdownNow() }

    private data class Request(val session: UsbAudioSession, val target: Int?, val source: String, val delta: Int = 0)
    private val pending = java.util.concurrent.atomic.AtomicReference<Request?>()
    private val writing = AtomicBoolean()

    override fun setVolume(valueDb: Int, source: String) {
        val session = getActiveSession() ?: return
        if (getControlState()?.volumeRange == null) return
        pending.set(Request(session, valueDb, source))
        drainVolumeWrites()
    }

    override fun adjustVolume(delta: Int, source: String) {
        val session = getActiveSession() ?: return
        if (getControlState()?.volumeRange == null || delta == 0) return
        pending.updateAndGet { old ->
            if (old?.session === session) old.copy(delta = (old.delta + delta).coerceIn(-65535, 65535), source = source)
            else Request(session, null, source, delta)
        }
        drainVolumeWrites()
    }

    private fun drainVolumeWrites() {
        if (!writing.compareAndSet(false, true)) return
        volumeExecutor.execute {
            try {
                while (true) {
                    val request = pending.getAndSet(null) ?: break
                    val session = request.session
                    if (getActiveSession() !== session || !usbSettings.hardwareVolumeEnabled || !volumeWritable()) continue
                    val format = getActiveFormat() ?: getControlState()?.activeFormat ?: continue
                    if (requestClaim() == ClaimOutcome.FAILED) {
                        log("Volume source=${request.source} requested=${request.target} write=claim_failed")
                        continue
                    }
                    try {
                        session.deviceSequenceLock.withLock {
                            if (getActiveSession() !== session || !usbSettings.hardwareVolumeEnabled || !volumeWritable()) return@withLock
                            val levels = session.topology.volumeChannels.map { channel ->
                                UsbAudioController.adjustVolume(session, channel, request.target, usbSettings.maxVolumePercent,
                                    request.source, request.delta)?.also { usbSettings.storeVerifiedVolume(session.volumeKey, channel, it) }
                            }
                            if (levels.isNotEmpty() && levels.all { it != null }) {
                                val confirmed = levels.filterNotNull().max()
                                usbSettings.volumeDb = confirmed
                                volumeController.mirrorDbToStreamMusic(confirmed)
                            }
                            refreshControlState(session, format, session.device.productName ?: session.device.deviceName)
                        }
                    } finally {
                        releaseClaim()
                    }
                }
            } finally {
                writing.set(false)
                if (pending.get() != null) drainVolumeWrites()
            }
        }
    }

    /** Live-adjusts one Mixer Unit (input, output) channel pair's gain, if the device has one. */
    override fun setMixerGain(inputChannel: Int, outputChannel: Int, valueDb: Int) {
        val session = getActiveSession() ?: return
        val format = getActiveFormat() ?: return
        val mixerUnitId = session.topology.mixerUnitId
        if (mixerUnitId < 0) return
        if (requestClaim() == ClaimOutcome.FAILED) return
        UsbAudioController.setMixerGain(session, mixerUnitId, inputChannel, outputChannel, valueDb)
        log("User set mixer gain in=$inputChannel out=$outputChannel to $valueDb")
        refreshControlState(session, format, session.device.productName ?: session.device.deviceName)
        releaseClaim()
    }
}
