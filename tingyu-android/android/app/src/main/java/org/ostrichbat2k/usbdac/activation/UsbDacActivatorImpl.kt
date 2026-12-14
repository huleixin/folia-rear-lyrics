/*
 * Copyright (c) 2026 libusbdac Project
 * UsbDacActivatorImpl.kt is part of libusbdac.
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

package org.ostrichbat2k.usbdac.activation

import org.ostrichbat2k.usbdac.UsbAudioTuning
import org.ostrichbat2k.usbdac.quirks.UsbDeviceQuirk
import org.ostrichbat2k.usbdac.UsbDacPreferences
import org.ostrichbat2k.usbdac.protocol.UacPlaybackTopology
import org.ostrichbat2k.usbdac.protocol.UacStreamFormat
import org.ostrichbat2k.usbdac.protocol.UsbAudioController
import org.ostrichbat2k.usbdac.protocol.UsbAudioDescriptorHelper
import org.ostrichbat2k.usbdac.protocol.UsbAudioDescriptorParserUac1
import org.ostrichbat2k.usbdac.protocol.UsbAudioDescriptorParserUac2
import org.ostrichbat2k.usbdac.protocol.UsbAudioDescriptorParserUac3
import org.ostrichbat2k.usbdac.protocol.UsbAudioSession
import org.ostrichbat2k.usbdac.protocol.UsbSampleRateConfigurator
import org.ostrichbat2k.usbdac.protocol.UsbDeviceCapabilities
import org.ostrichbat2k.usbdac.streaming.RoutingAudioSink
import org.ostrichbat2k.usbdac.streaming.UsbAudioOutputProvider
import android.content.Context
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import io.github.huleixin.tingyu.playback.usb.UsbExclusiveDiagnostics as D

internal class UsbDacActivatorImpl(
    private val context: Context,
    private val usbManager: UsbManager,
    private val descriptorCache: UsbDacDescriptorCache,
    private val usbSettings: UsbDacPreferences,
    private val getPreferredBitResolution: () -> Int,
    private val onCapabilities: (UsbDeviceCapabilities?) -> Unit,
    private val log: (String) -> Unit,
) : UsbDacActivator {
    override fun activate(device: UsbDevice): UsbDacActivator.Result? {
        log("Activating ${device.productName ?: device.deviceName}")

        // A cache hit skips this whole raw-descriptor fetch+walk -- and, further down, the
        // Cluster Descriptor and Clock Source range queries too -- entirely. Those queries
        // specifically need the interface claimed, so skipping them on a device we've already
        // resolved before shortens how long that claim (which evicts the kernel's own ALSA
        // driver) needs to stay held this time.
        val cached = descriptorCache.get(device.vendorId, device.productId)
        var topology: UacPlaybackTopology? = cached?.topology
        var readAnyDescriptor = cached != null
        var clockType = if (cached?.topology?.uacVersion == 1) "endpoint" else if (cached != null) "unknown-cached" else "unknown"
        if (cached != null) {
            log("Using cached descriptor topology for ${device.deviceName}")
            D.step("usb-descriptor-read", "descriptor-read", true, "cached topology", mapOf("cached" to true))
        } else {
            D.stage("connection")
            val connection = usbManager.openDevice(device)
            D.step("usb-connection-open", "connection", connection != null, "UsbManager.openDevice=${connection != null}")
            if (connection == null) {
                log("Could not open USB connection to ${device.deviceName}")
                return null
            }
            try {
                for (i in 0 until device.configurationCount.coerceAtLeast(1)) {
                    D.stage("descriptor-read")
                    val bytes = UsbAudioDescriptorHelper.fetchConfigurationDescriptor(connection, i) ?: continue
                    readAnyDescriptor = true
                    // Walk once, reuse the result across all four calls below -- each
                    // independently re-walking the same bytes was a real, pointless 4x linear
                    // pass per configuration index (see UsbAudioDescriptorHelper.walk's doc
                    // comment).
                    D.stage("descriptor-parse")
                    val entries = UsbAudioDescriptorHelper.walk(bytes)
                    UsbAudioDescriptorParserUac3.dumpAcTopology(entries)
                    UsbAudioDescriptorParserUac3.parseUac3Playback(entries)?.let { topology = it }
                    if (topology == null) {
                        UsbAudioDescriptorParserUac2.parseUac2Playback(entries)?.let { topology = it }
                    }
                    if (topology == null) {
                        UsbAudioDescriptorParserUac1.parseUac1Playback(entries)?.let { topology = it }
                    }
                    topology?.let { parsed ->
                        topology = parsed.copy(declaredVolumeChannels = UsbAudioDescriptorHelper.volumeChannels(entries, parsed))
                        clockType = if (parsed.uacVersion == 1) "endpoint" else {
                            val subtype = if (parsed.uacVersion == 3) 0x0b else 0x0a
                            val clock = entries.firstOrNull { (type, bytes) -> type == 0x24 && bytes.size >= 5 &&
                                bytes[2].toInt() == subtype && (bytes[3].toInt() and 0xff) == parsed.clockSourceId }?.second
                            clock?.let { arrayOf("external", "internal-fixed", "internal-variable", "internal-programmable")[it[4].toInt() and 3] } ?: "unknown"
                        }
                    }
                }
            } finally {
                connection.close()
            }
        }

        var found = topology
        D.step("usb-descriptor-parse", if (readAnyDescriptor) "descriptor-parse" else "descriptor-read", found != null,
            if (!readAnyDescriptor) "No configuration descriptor could be read; see usb-descriptor-read returnCode"
            else if (found == null) "No UAC1/UAC2/UAC3 playback topology" else "Playback topology parsed",
            found?.let { mapOf("uacVersion" to it.uacVersion, "sampleRates" to it.formats.flatMap { f -> f.sampleRates }.distinct().joinToString(","),
                "bitDepths" to it.formats.map { f -> f.bitResolution }.distinct().joinToString(","),
                "channels" to it.channelCount, "channelCounts" to it.channelCount.takeIf { count -> count > 0 }?.toString().orEmpty(), "clockId" to it.clockSourceId,
                "featureUnitId" to it.outputFeatureUnitId, "writableVolumeChannels" to it.declaredVolumeChannels.joinToString(","), "selectedVolumeChannels" to it.volumeChannels.joinToString(","),
                "clockType" to clockType, "syncTypes" to it.formats.map { f -> f.syncType.name }.distinct().joinToString(","), "cached" to (cached != null)) } ?: emptyMap())
        if (found == null) {
            log("No UAC1/UAC2/UAC3 playback topology found on ${device.deviceName}")
            return null
        }
        log("Volume descriptor UAC=${found.uacVersion} unit=${found.outputFeatureUnitId} declared=${found.declaredVolumeChannels} selected=${found.volumeChannels}")
        val deviceName = device.productName ?: device.deviceName
        onCapabilities(
            UsbDeviceCapabilities(
                deviceName = deviceName,
                vendorId = device.vendorId,
                productId = device.productId,
                topology = found,
                interfaces = UsbAudioController.listInterfaces(device, found)))
        val preferredBits = getPreferredBitResolution()
        val format =
            found.formats.firstOrNull { it.bitResolution == preferredBits }
                ?: found.formats
                    .sortedWith(
                        compareByDescending<UacStreamFormat> { it.bitResolution >= 24 }
                            .thenByDescending { it.bitResolution == 24 }
                            .thenByDescending { it.bitResolution }
                            .thenByDescending { it.subslotSize })
                    .firstOrNull()
        if (format == null) {
            D.step("usb-format-negotiate", "format", false, "No usable PCM format")
            log("No usable format available for ${device.deviceName}")
            return null
        }
        log(
            "Topology found: mixer=${found.mixerUnitId} featureUnit=${found.outputFeatureUnitId} " +
                "clock=${found.clockSourceId}")

        D.stage("connection")
        var session = UsbAudioController.activate(context, device, found)
        if (session == null) {
            log("Failed to activate UAC${found.uacVersion} session for ${device.deviceName}")
            return null
        }

        var handedOff = false
        try {
            // Query what sample rates the Clock Source actually supports before ever asking it to
            // change rate -- UAC 1.0 has none, and this was never checked at all before: a real
            // device accepted a SET_CUR to an unsupported rate and echoed it back as a successful
            // readback while the real hardware clock silently stayed where it was (audibly: pitched
            // up and sped up, every sample converted at the wrong rate despite 0 USB errors anywhere
            // in the chain). See UsbAudioSession.clockSupportedRates and where
            // UsbAudioOutputProvider consults it -- an empty result here (couldn't read, not
            // "nothing supported") falls back to its old hardcoded guess rather than refusing every
            // rate.
            if (found.uacVersion != 1) {
                D.stage("sample-rate")
                val ranges =
                    cached?.clockSupportedRates ?: (UsbAudioController.getClockFrequencyRanges(session) ?: emptyList())
                session = session.copy(clockSupportedRates = ranges)
                log("Clock ${found.clockSourceId} supported rate ranges: $ranges")
                D.step("usb-clock-capabilities", "sample-rate", true, "GET_RANGE completed; empty means unknown",
                    mapOf("sampleRates" to ranges.joinToString(",") { "${it.first}..${it.second}" }, "clockId" to found.clockSourceId))
            }

            // UAC 3.0 pushes the real channel count into a separate Cluster Descriptor fetch that
            // UsbAudioDescriptorParserUac3 can't do during pure descriptor parsing -- there's no live
            // session yet at that point (see UacPlaybackTopology.channelCount's doc comment). Do it
            // now that we have one, before anything below reads found.channelCount (the volume/mixer
            // loops) or publishes it (Capabilities screen, UsbAudioOutputProvider.channels via
            // session.topology). Confirmed on real hardware: this device's cluster declares 2
            // channels, same as its EarPods form factor implies.
            if (found.uacVersion == 3 && found.channelCount < 0 && format.clusterDescriptorId >= 0) {
                // clusterDescriptorId lives on UacStreamFormat (per-format), not UacPlaybackTopology
                // -- use the format already selected above, not found itself.
                //
                // Not a .let{} on the nullable result -- reassigning found/session from inside a
                // lambda would make the compiler drop its smart-cast of both to non-null for the
                // rest of this function (a lambda could, in principle, outlive this call), breaking
                // every later found./session. use below despite this being called synchronously.
                val channels = UsbAudioController.getClusterChannelCount(session, format.clusterDescriptorId)
                if (channels != null) {
                    found = found.copy(channelCount = channels)
                    session = session.copy(topology = found)
                    log("Cluster ${format.clusterDescriptorId} declares $channels channel(s)")
                    onCapabilities(
                        UsbDeviceCapabilities(
                            deviceName = deviceName,
                            vendorId = device.vendorId,
                            productId = device.productId,
                            topology = found,
                            interfaces = UsbAudioController.listInterfaces(device, found)))
                }
            }

            D.step("usb-descriptor-capabilities", "descriptor-parse", true, "Resolved capabilities before channel fallback",
                mapOf("uacVersion" to found.uacVersion, "channels" to found.channelCount,
                    "channelCounts" to found.channelCount.takeIf { it > 0 }?.toString().orEmpty(),
                    "bitDepths" to found.formats.map { it.bitResolution }.distinct().joinToString(","),
                    "sampleRates" to if (found.uacVersion == 1) found.formats.flatMap { it.sampleRates }.distinct().joinToString(",")
                        else session.clockSupportedRates.joinToString(",") { "${it.first}..${it.second}" }, "clockType" to clockType))
            // Normalized to a floor of 2 exactly once, here, instead of every downstream reader
            // independently doing `.coerceAtLeast(2)` (previously duplicated across this file's own
            // volume/mixer loops, UsbAudioOutputProvider.channels, and refreshControlState). This
            // covers both "unknown" (-1: the cluster fetch above failed or didn't apply, or a UAC1/2
            // device's Input Terminal channel count itself couldn't be parsed -- see
            // UacPlaybackTopology.channelCount's doc comment) and a genuinely-parsed mono (1)
            // device -- the floor of 2 was a deliberate safety margin applied to both cases
            // previously, not just the unknown one, and this keeps that behavior rather than only
            // fixing up -1 specifically.
            if (found.channelCount < 2) {
                log("Channel count ${found.channelCount} below floor, coercing to 2")
                found = found.copy(channelCount = 2)
                session = session.copy(topology = found)
            }

            // Only on a fresh parse -- a cache hit already has this device's final, resolved
            // topology and rate ranges on file, and re-writing an identical row every activation
            // would just be wasted DB I/O.
            if (cached == null) {
                descriptorCache.put(device.vendorId, device.productId, found, session.clockSupportedRates)
            }

            // Do this before anything else: its recovery wait (up to 300ms for a D2->D0 wake, per
            // this device's own declared waRecoveryTime2) should overlap with -- not follow -- the
            // rest of setup below, and nothing else here is safe to skip past a domain that might
            // still be asleep.
            if (found.powerDomainId >= 0) {
                UsbAudioController.wakePowerDomain(
                    session, found.powerDomainId, found.powerDomainD1RecoveryUs, found.powerDomainD2RecoveryUs)
                log(
                    "Power domain ${found.powerDomainId} woken (d1=${found.powerDomainD1RecoveryUs}us " +
                        "d2=${found.powerDomainD2RecoveryUs}us)")
            } else {
                log("No power domain found covering our USB input")
            }

            // UAC 2.0/3.0: the Clock Source entity is addressed independently of which streaming
            // alternate setting ends up selected, so this can happen up front. UAC 1.0 has no Clock
            // Source at all -- its sample rate is a property of the streaming *endpoint* itself, set
            // further below, after selectFormat has made that endpoint active (see there for why).
            // A device with SET_INTERFACE_FIRST (#132) gets its clock written after selectFormat
            // below instead, like UAC 1.0.
            val clockAfterInterface = UsbDeviceQuirk.SET_INTERFACE_FIRST in session.quirks
            fun writeUac2Clock(): Boolean {
                D.stage("sample-rate")
                val write =
                    UsbSampleRateConfigurator.writeSampleRate(session, format, UsbAudioTuning.SUPPORTED_SAMPLE_RATE_HZ)
                log("Clock set to ${UsbAudioTuning.SUPPORTED_SAMPLE_RATE_HZ} Hz: ${write.outcome}")
                D.step("usb-sample-rate-negotiate", "sample-rate", write.accepted, "${write.outcome}; ${write.acceptedBecause ?: ""}",
                    mapOf("rateHz" to UsbAudioTuning.SUPPORTED_SAMPLE_RATE_HZ, "bitDepth" to format.bitResolution))
                return write.accepted
            }
            var clockOk = if (found.uacVersion != 1 && !clockAfterInterface) writeUac2Clock() else true
            D.stage("controls")
            val muted = UsbAudioController.getMute(session)
            if (muted != false) UsbAudioController.setMute(session, muted = false)
            for (channel in found.volumeChannels) {
                UsbAudioController.adjustVolume(session, channel, usbSettings.verifiedVolume(session.volumeKey, channel),
                    usbSettings.maxVolumePercent, "activation")?.let { usbSettings.storeVerifiedVolume(session.volumeKey, channel, it) }
            }

            // Our USB input doesn't feed the output Feature Unit directly on every device -- on
            // this one it's first summed into a Mixer Unit alongside a second source (the hardware
            // mic path), discovered via UsbAudioDescriptorParserUac3.dumpAcTopology. The Feature Unit
            // being correctly unmuted at unity means nothing if the mixer's own per-channel gain for
            // our input defaults to silence, independent of and upstream from everything above.
            val mixerUnitId = found.mixerUnitId
            val mixerBase = found.mixerInputChannelBase
            // Was hardcoded to a stereo-in/stereo-out cross-point grid; both sides scale with the
            // device's own real channel count instead (not assumed). found.channelCount is already
            // normalized to never be -1/unknown by this point (see the channel-count fallback above).
            val mixerChannelCount = found.channelCount
            if (mixerUnitId >= 0 && mixerBase >= 0) {
                for (inCh in mixerBase until mixerBase + mixerChannelCount) {
                    for (outCh in 1..mixerChannelCount) {
                        val gain = UsbAudioController.getMixerGain(session, mixerUnitId, inCh, outCh)
                        val gainRange = UsbAudioController.getMixerGainRange(session, mixerUnitId, inCh, outCh)
                        val gainTarget = gainRange?.second ?: 0
                        if (gain == null || gain != gainTarget) {
                            UsbAudioController.setMixerGain(session, mixerUnitId, inCh, outCh, gainTarget)
                        }
                        log("Mixer gain in=$inCh out=$outCh: was=$gain range=$gainRange target=$gainTarget")
                    }
                }
            } else {
                log("No mixer unit gating our USB input (mixerUnitId=$mixerUnitId base=$mixerBase)")
            }

            // Android's own UsbAlsaManager independently binds the kernel's snd-usb-audio driver to
            // any USB Audio Class device on attach; that bind was observed completing (ALSA device
            // node creation logged) *during* this very activation sequence, after the one-time
            // disconnectKernelDriver pass in UsbAudioController.activate() had already run -- so it
            // can still be racing us at this point. Evicting it again here, right before the final
            // alt-setting selection, is safe; evicting it *after* selectFormat was tried first and
            // broke every subsequent iso submission (errno=ENOENT), almost certainly because
            // disconnecting a driver resets the interface to alt-setting 0 as a side effect, undoing
            // whatever alt-setting was just selected. So this must stay before selectFormat, not after.
            UsbAudioController.reassertKernelEviction(session)
            D.stage("format-select")
            val formatOutcome = UsbAudioController.selectFormat(session, format)
            val formatOk = formatOutcome == UsbAudioController.ControlWriteOutcome.Success
            D.step("usb-format-negotiate", "format-select", formatOk, formatOutcome.toString(),
                mapOf("bitDepth" to format.bitResolution, "channels" to found.channelCount, "alternateSetting" to format.alternateSetting))
            log("Alt-setting ${format.alternateSetting} (${format.bitResolution}-bit) selected: ok=$formatOk")
            if (found.uacVersion != 1 && clockAfterInterface) clockOk = writeUac2Clock()

            // UAC 1.0's Sampling Frequency Control lives on the streaming endpoint itself, which
            // doesn't functionally exist until selectFormat (just above) has made its alternate
            // setting active -- so this has to happen after, unlike UAC 2.0/3.0's entity-addressed
            // clock above. Pick whichever of this format's declared rates matches what the rest of
            // the app expects (48kHz, falling back to 44.1kHz), or just its first if neither is
            // offered.
            val rateHz =
                if (found.uacVersion == 1) {
                    format.sampleRates.firstOrNull { it == UsbAudioTuning.SUPPORTED_SAMPLE_RATE_HZ }
                        ?: format.sampleRates.firstOrNull { it == 44100 }
                        ?: format.sampleRates.firstOrNull()
                } else {
                    UsbAudioTuning.SUPPORTED_SAMPLE_RATE_HZ
                }
            val rateOk =
                if (found.uacVersion == 1) {
                    if (rateHz == null) {
                        D.step("usb-sample-rate-negotiate", "sample-rate", false, "No declared sample rate for selected format")
                        log("Format alt=${format.alternateSetting} declares no sample rate")
                        false
                    } else {
                        D.stage("sample-rate")
                        val write = UsbSampleRateConfigurator.writeSampleRate(
                            session, format, rateHz, maxRetries = 2)
                        D.step("usb-sample-rate-negotiate", "sample-rate", write.accepted, "${write.outcome}; ${write.acceptedBecause ?: ""}",
                            mapOf("rateHz" to rateHz, "bitDepth" to format.bitResolution))
                        log(
                            "UAC1 endpoint sample rate set to $rateHz Hz: ${write.outcome}" +
                                (write.acceptedBecause?.let { " (unconfirmed, accepted: $it)" } ?: ""))
                        write.accepted
                    }
                } else {
                    clockOk
                }

            if (!rateOk || !formatOk) {
                log("Failed to configure DAC session (rate=$rateOk format=$formatOk)")
                return null
            }

            // Give the clock/alt-setting/power-domain changes above a moment to actually settle
            // before marking the session ready. Do NOT call reassertKernelEviction after
            // selectFormat -- see the comment above that call for why.
            //
            // Deliberately not blocking on a diagnostic sine-tone playback test here anymore (that
            // tool, IsoToneTest, has since been removed entirely): it was useful once while chasing
            // the intermittent-silence investigation,
            // but running it on every single activation pushed "DAC session ready" out by 3+ seconds
            // -- which, in real playback, is 3+ seconds RoutingAudioSink's configure() could get
            // called first and commit to the fallback (AudioTrack/speaker) sink before this ever
            // finishes, exactly what was observed (tracks playing through the tablet speaker). The
            // settings screen's "Retry activation" + its live controls now cover manual diagnosis
            // instead.
            val settle = UsbSampleRateConfigurator.awaitClockSettled(session)
            // No Clock Source entity exists to query on UAC 1.0.
            if (found.uacVersion != 1) {
                log("Clock valid: ${settle.valid}")
            }

            val result = UsbDacActivator.Result(session, format, rateHz ?: UsbAudioTuning.SUPPORTED_SAMPLE_RATE_HZ)
            handedOff = true
            return result
        } finally {
            if (!handedOff) UsbAudioController.release(session)
        }
    }
}
