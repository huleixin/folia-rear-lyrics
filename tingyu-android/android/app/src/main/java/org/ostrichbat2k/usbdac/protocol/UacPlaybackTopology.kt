/*
 * Copyright (c) 2026 libusbdac Project
 * UacPlaybackTopology.kt is part of libusbdac.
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

package org.ostrichbat2k.usbdac.protocol

import org.ostrichbat2k.usbdac.UsbAudioManager

/**
 * The USB Audio Class endpoint descriptor's Synchronization Type field (`bmAttributes` bits
 * 3:2) -- four real, distinct values, not the binary "Asynchronous or not" this codebase
 * collapsed it to before #25. A Synchronous device locks its own clock to USB SOF and has no
 * say in timing; an Adaptive device instead adjusts its *own* internal buffering/clock against
 * the host-paced incoming rate, with no dedicated feedback endpoint; an Asynchronous device runs
 * a free-running master clock and reports its real consumption rate back over a dedicated
 * feedback endpoint (see [UacFeedbackEndpoint]) -- the host must track that real rate, not the
 * nominal one, or risk slow buffer drift. Every device tested so far is [SYNCHRONOUS].
 */
enum class SyncType {
    NONE,
    ASYNC,
    ADAPTIVE,
    SYNCHRONOUS;

    companion object {
        /** [bits] is `bmAttributes` bits 3:2, always pre-masked to 0-3 by every caller. */
        fun fromBits(bits: Int): SyncType = entries[bits]
    }
}

/**
 * An Asynchronous device's dedicated feedback endpoint (UAC 5.12.4.2) -- a second, IN-direction
 * isochronous endpoint in the same alt setting as the main OUT data endpoint, over which the
 * device periodically reports its own real sample-consumption rate as a fixed-point value (see
 * [org.ostrichbat2k.usbdac.streaming.FeedbackDecoder]). Only ever populated when the
 * descriptor walk actually found a second, IN-direction endpoint in this alt setting --
 * independent of [UacStreamFormat.syncType] saying [SyncType.ASYNC], since a confused or
 * malformed device could decode either without the other; [UsbAudioOutput] is the one place
 * that requires both together before opening a feedback stream.
 */
data class UacFeedbackEndpoint(val address: Int, val maxPacketSize: Int, val bInterval: Int)

/** One selectable PCM format on a UAC streaming interface: one alternate setting. */
data class UacStreamFormat(
    val alternateSetting: Int,
    val bitResolution: Int,
    val subslotSize: Int,
    val clusterDescriptorId: Int,
    val endpointAddress: Int,
    val maxPacketSize: Int,
    /** Defaults to the historically-assumed value -- every device tested so far is this. */
    val syncType: SyncType = SyncType.SYNCHRONOUS,
    /**
     * UAC 1.0 only: the sample rate(s) this format's FORMAT_TYPE descriptor declares directly
     * (empty for UAC 2.0/3.0, which negotiate rate through [UacPlaybackTopology.clockSourceId]
     * instead -- UAC 1.0 has no Clock Source entity at all).
     */
    val sampleRates: List<Int> = emptyList(),
    /**
     * This alt setting's streaming endpoint's own declared `bInterval` -- the raw USB Standard
     * Endpoint Descriptor field (offset 6), not a UAC-specific one. Defaults to 1 (the shortest
     * legal interval, and what every device actually seen by this codebase declares) for the
     * handful of callers that build a [UacStreamFormat] without a real descriptor behind it
     * (tests, the descriptor cache's pre-#61 rows). See [org.ostrichbat2k.usbdac.streaming.IsoPacing]
     * for why this matters -- isochronous packet timing is derived from speed + this field, not
     * speed alone.
     */
    val bInterval: Int = 1,
    /** See [UacFeedbackEndpoint]. Null unless the descriptor walk found one (#25). */
    val feedbackEndpoint: UacFeedbackEndpoint? = null,
    /**
     * UAC 1.0 only: whether the streaming endpoint implements the Sampling Frequency control --
     * bit 0 of bmAttributes in its class-specific endpoint descriptor (UAC 1.0 4.6.1.2). The
     * control is optional, and a device with one fixed rate commonly leaves it out and STALLs the
     * request (#128). False only when the descriptor was present and said so; true when it said
     * yes, when there was no such descriptor to read, and for UAC 2.0/3.0, where the rate belongs
     * to the Clock Source and this is not consulted.
     */
    val hasSamplingFrequencyControl: Boolean = true,
) {
    /**
     * True for an Asynchronous endpoint with no feedback endpoint (#133). Such a device expects
     * the host to take the rate from its own capture stream ("implicit feedback", Linux
     * `sound/usb/implicit.c`), which this library does not do: it streams at the nominal rate,
     * so the device's clock and ours drift apart until its buffer over- or underruns, heard as a
     * periodic click. Surfaced so such a report can be recognised; nothing corrects it yet.
     */
    val needsImplicitFeedback: Boolean
        get() = syncType == SyncType.ASYNC && feedbackEndpoint == null
}

/**
 * A non-PCM alt setting found on the streaming interface (e.g. raw DSD) -- excluded from
 * [UacPlaybackTopology.formats] since nothing in this codebase ever selects it for playback (see
 * [UsbAudioDescriptorHelper]'s `FORMAT_BIT_PCM` doc comment), but still surfaced here so it isn't
 * simply invisible on a capabilities/diagnostics screen.
 */
data class UacNonPcmFormat(
    val alternateSetting: Int,
    val endpointAddress: Int,
    val maxPacketSize: Int,
    /**
     * True if bmFormats bit 31 ("raw data") is set -- the real-world convention for DSD-over-USB,
     * confirmed on a real device (see [UsbAudioDescriptorHelper]'s `RAW_DATA_BYTE_MASK` doc
     * comment). False means "non-PCM for some other declared reason" (e.g. a genuinely compressed
     * Type II/III format), which this parser doesn't otherwise distinguish.
     */
    val isRawData: Boolean,
)

/** The USB Audio Class playback topology discovered on a device: enough to start a stream. */
data class UacPlaybackTopology(
    val configurationValue: Int,
    val controlInterfaceNumber: Int,
    val streamingInterfaceNumber: Int,
    /** 1, 2 or 3, whichever parser matched this device's AudioControl interface. */
    val uacVersion: Int,
    /** -1 for UAC 1.0, which has no Clock Source entity -- see [UacStreamFormat.sampleRates]. */
    val clockSourceId: Int,
    /** The Feature Unit gating the physical output (mute/volume), or -1 if none was found. */
    val outputFeatureUnitId: Int,
    /**
     * The Mixer Unit sitting between our USB input and [outputFeatureUnitId], if any (-1 if
     * none) -- on at least one real device, the Feature Unit's mute/volume is NOT the only gate:
     * the USB stream is first summed into a Mixer Unit alongside another source (e.g. the
     * hardware mic/line-in), and that mixer's own per-input gain defaults to silence until set,
     * independently of the Feature Unit downstream being correctly unmuted at unity.
     */
    val mixerUnitId: Int,
    /**
     * The 1-based input-channel number our USB terminal's first channel occupies on
     * [mixerUnitId] (e.g. 1 for stereo if we're the first input pin), or -1 if [mixerUnitId] is
     * -1 or we couldn't determine the offset (anything but the first pin requires summing
     * preceding pins' channel counts via their Cluster Descriptors, which aren't parsed here).
     */
    val mixerInputChannelBase: Int,
    /**
     * The UAC 3.0 Power Domain gating our USB input/output path, or -1 if none was found. UAC3
     * introduced per-entity power management (D0/D1/D2); this device's real Linux kernel ALSA
     * driver (sound/usb/power.c) explicitly wakes the relevant domain to D0 and waits out its
     * declared recovery time before ever streaming to it -- something this codebase had never
     * done at all until this was discovered via a full topology dump. Clean, 0-error USB
     * transfers happening while the domain is still mid-wake would be silently discarded by the
     * device's own (still-asleep) analog output stage, with nothing visible at the USB protocol
     * level to show it.
     */
    val powerDomainId: Int,
    /** D1->D0 recovery time in microseconds (waRecoveryTime1 * 50us), or 0 if unknown. */
    val powerDomainD1RecoveryUs: Int,
    /** D2->D0 recovery time in microseconds (waRecoveryTime2 * 50us), or 0 if unknown. */
    val powerDomainD2RecoveryUs: Int,
    /**
     * The channel count declared on the USB Streaming Input Terminal (e.g. 2 for stereo), or -1
     * if unknown. UAC 1.0/2.0 carry this directly on the Input Terminal; UAC 3.0 pushes it into a
     * separate Cluster Descriptor fetch this parser can't do during pure descriptor parsing (no
     * live session yet) -- [UsbAudioManager.activateDac] patches this in afterward via
     * [UsbAudioController.getClusterChannelCount] once a session exists, falling back to -1 (and
     * callers assuming stereo, not "mono" or similar) only if that also fails.
     */
    val channelCount: Int,
    val formats: List<UacStreamFormat>,
    /** See [UacNonPcmFormat]. Always empty on UAC 1.0, which has no bmFormats bitmap to exclude by. */
    val nonPcmFormats: List<UacNonPcmFormat> = emptyList(),
    /**
     * UAC 2.0/3.0: whether the Clock Source's Sampling Frequency control can be written -- bits
     * 1:0 of its descriptor's bmControls equal to 0b11 (UAC 2.0 4.7.2.1). False for a fixed-clock
     * device, which must not be sent a SET_CUR it has said it does not support (#131). True when
     * the descriptor says so or is too short to say, and for UAC 1.0, where it is not consulted.
     */
    val clockFrequencyWritable: Boolean = true,
    /**
     * UAC 2.0/3.0: whether the Clock Source's Clock Validity control can be read -- bits 3:2 of
     * bmControls non-zero. When it cannot, the clock is assumed valid without asking.
     */
    val clockValidityReadable: Boolean = true,
    /**
     * UAC 2.0: the Clock Selector on the playback path's clock, -1 if there is none (#129) --
     * see [Uac2ClockPath]. [clockSelectorPin] (1-based) is the input leading to [clockSourceId];
     * it is selected before the rate is written.
     */
    val clockSelectorId: Int = -1,
    val clockSelectorPin: Int = 0,
    val declaredVolumeChannels: List<Int> = emptyList(),
) {
    // Master gain already affects every channel. Applying the same attenuation twice compounds it.
    val volumeChannels: List<Int> get() = if (0 in declaredVolumeChannels) listOf(0) else declaredVolumeChannels
}

/**
 * One USB interface number on the device's selected configuration, independent of whether it's
 * audio at all -- a composite device (e.g. a headset with its own inline-remote HID interface
 * alongside its audio ones, confirmed on a real EarPods: interfaces 0-2 audio, 3-4 class=HID)
 * has entries here that [UacPlaybackTopology] itself never represents, since that type only
 * describes the playback path. Display-only: [UsbAudioManager.activateDac] only ever reads or
 * claims [topology]'s own [UacPlaybackTopology.controlInterfaceNumber]/
 * [UacPlaybackTopology.streamingInterfaceNumber], regardless of what else is listed here, and
 * [role] exists so a host app's UI can say so plainly instead of leaving every other interface
 * an unexplained mystery number.
 */
data class UsbInterfaceInfo(
    val number: Int,
    /** An `UsbConstants.USB_CLASS_*` value. */
    val interfaceClass: Int,
    /** How many alternate settings this interface number declares (always >= 1). */
    val alternateSettingCount: Int,
    val role: Role,
) {
    enum class Role {
        /** [UacPlaybackTopology.controlInterfaceNumber] -- Auxio sends mute/volume/clock commands here. */
        CONTROL,
        /** [UacPlaybackTopology.streamingInterfaceNumber] -- Auxio sends the actual audio data here. */
        STREAMING,
        /** Audio class, but not the one playback path Auxio uses (e.g. a capture/mic interface). */
        OTHER_AUDIO,
        /** Not audio class at all -- Auxio never claims or touches this one. */
        NON_AUDIO,
    }
}

/**
 * Everything the UAC1/2/3 descriptor parsers ([UsbAudioDescriptorParserUac1],
 * [UsbAudioDescriptorParserUac2], [UsbAudioDescriptorParserUac3]) found on a device's
 * descriptors, bundled for read-only display in a host app's UI -- published as soon as a
 * topology is parsed, independent of whether the control-transfer setup that follows (clock,
 * mute, volume, mixer gain) ends up succeeding, since it describes what the device *declares*,
 * not what the host managed to
 * configure.
 */
data class UsbDeviceCapabilities(
    val deviceName: String,
    val vendorId: Int,
    val productId: Int,
    val topology: UacPlaybackTopology,
    /** Every interface on the device's selected configuration, not just [topology]'s own. */
    val interfaces: List<UsbInterfaceInfo> = emptyList(),
)
