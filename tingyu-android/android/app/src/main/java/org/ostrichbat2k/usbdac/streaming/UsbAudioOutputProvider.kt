/*
 * Copyright (c) 2026 libusbdac Project
 * UsbAudioOutputProvider.kt is part of libusbdac.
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

package org.ostrichbat2k.usbdac.streaming

import org.ostrichbat2k.usbdac.UsbAudioManager
import org.ostrichbat2k.usbdac.UsbAudioTuning
import org.ostrichbat2k.usbdac.UsbDacPreferences
import org.ostrichbat2k.usbdac.protocol.UacPlaybackTopology
import org.ostrichbat2k.usbdac.protocol.UacStreamFormat
import org.ostrichbat2k.usbdac.protocol.UsbAudioSession
import android.media.AudioFormat
import androidx.media3.common.C
import androidx.media3.common.MimeTypes
import androidx.media3.exoplayer.audio.AudioOutput
import androidx.media3.exoplayer.audio.AudioOutputProvider
import java.util.IdentityHashMap
import org.ostrichbat2k.usbdac.diagnostics.UsbLog as L

/**
 * An [AudioOutputProvider] that reports direct-PCM support for a UAC1/2/3 device's own declared
 * capabilities (bit depth, channel count, and sample rate(s)) and hands out [UsbAudioOutput]
 * instances that stream to it -- plugged into a plain `DefaultAudioSink` (see
 * [UsbAudioManager.resolveActiveSink]) rather than rolling our own full `AudioSink`, so all of
 * `DefaultAudioSink`'s buffering/retry/stall-recovery logic applies to USB output the same way it
 * already does for normal AudioTrack output.
 *
 * Matches each track against *every* format this device declares, not a single one fixed for the
 * whole DAC session -- a library mixing standard 16-bit tracks with 24-bit hi-res ones needs a
 * different device alt-setting per track to play either correctly. Confirmed, reproduced: forcing
 * one fixed bit depth for an entire session either corrupted the other kind of track (byte-
 * misaligned between what ExoPlayer actually produced and how the native layer packed it into
 * isochronous packets -- heard as loud hissing/garbage) or silently rejected it outright once that
 * mismatch was caught instead. [UsbAudioManager.ensureFormatActive] does the actual alt-setting
 * switch, called from [getAudioOutput] -- which only runs when `DefaultAudioSink` has already
 * decided the format genuinely changed (see [AudioOutput.canReuseAudioOutput]'s default contract),
 * so same-format-back-to-back tracks don't pay any switching cost at all.
 */
class UsbAudioOutputProvider(
    private val usbAudioManager: UsbAudioManager,
    private val session: UsbAudioSession,
    private val usbSettings: UsbDacPreferences,
    // The host app's own, decoder-specific way to tell us a track's real source bit depth, when
    // it's narrower than the container Format.pcmEncoding reports (#67) -- this library has no
    // dependency on whatever decoder produced the track (FFmpeg or otherwise) and never will, so
    // it can't read that off the Format itself. Auxio's FfmpegAudioDecoder-based pipeline can:
    // it already depends on decoder_ffmpeg directly and reads androidx.media3.decoder.ffmpeg.
    // RawSampleBitsData off format.metadata there, then hands us back just the plain Int this
    // callback returns -- so no reflection and no new cross-repo dependency either way. Returns
    // null (the default) when the real depth is unknown or equals the container width, i.e.
    // nothing to narrow.
    private val realBitsPerSample: (androidx.media3.common.Format) -> Int? = { null },
    /**
     * The device's negotiated USB_SPEED_* value ([UsbNative.getUsbSpeed]), used to check each
     * candidate format's packets against its `wMaxPacketSize` (#130). Null or a value not in
     * [KNOWN_USB_SPEEDS] skips that check, since packets per second -- and so packet size --
     * can't be known without it.
     */
    private val usbSpeed: Int? = null,
) : AudioOutputProvider {

    private companion object {
        // Fallback only -- used when a format's own supported rates couldn't be read back at all
        // (see acceptedSampleRates). Not a hardcoded assumption applied unconditionally.
        val FALLBACK_SAMPLE_RATES = setOf(44100, 48000)

        // The widest real source depth a 4-byte-container sample can still losslessly narrow down
        // to a 3-byte device format by dropping its bottom byte -- see
        // isPaddedTwentyFourBitContent's doc comment for why 24, not e.g. 25.
        const val MAX_PADDABLE_BITS = 24

        // See paddedConfigs' own doc comment -- this bounds its memory, not real concurrent
        // track-switch depth (which the "upcoming track can run ahead" case this field already
        // documents only ever needs 2 of at once in practice).
        const val PADDED_CONFIGS_CAPACITY = 8

        // low, full, high, super, super+ (linux/usb/ch9.h). Unknown (0), wireless (4) and the
        // -1 error value are left out: IsoPacing can't say how often packets go out for them.
        val KNOWN_USB_SPEEDS = setOf(1, 2, 3, 5, 6)
    }

    // Bridges getOutputConfig()'s knowledge of a specific track's real Format (and therefore
    // whether UsbAudioOutput will need UsbAudioOutput.InputConversion.DROP_PADDING_BYTE) through
    // to getAudioOutput(), which only ever receives the resolved OutputConfig -- by then,
    // config.encoding == C.ENCODING_PCM_32BIT is ambiguous between "genuinely 32-bit" and
    // "24-bit padded into a 32-bit container" (#67), and DefaultAudioSink defers building the
    // AudioOutput until later (see getAudioOutput's own doc comment on usbAudioManager.
    // releaseClaim's call site), so this can't just be "the most recently seen format" -- an
    // upcoming track's getOutputConfig() can run ahead of an earlier one's getAudioOutput().
    // Keyed by identity on the exact OutputConfig instance DefaultAudioSink round-trips
    // unchanged (confirmed by reading its own source: getOutputConfig()'s return value is what's
    // later passed into getAudioOutput() as-is).
    //
    // Non-destructive lookup, bounded by eviction order instead of removing an entry the first
    // time it's consumed -- confirmed, reproduced on real hardware: seeking within a track calls
    // DefaultAudioSink.flush() directly (not reconfigureAndFlush(), which is the only path that
    // calls getOutputConfig() again), so the *same* OutputConfig instance from before the seek
    // gets handed to getAudioOutput() a second time once the sink rebuilds its AudioOutput. A
    // remove-on-consume design (the original approach here) finds nothing on that second call --
    // already removed by the first -- and silently falls back to the genuinely-32-bit alt-setting
    // for what's still actually padded 24-bit content. PADDED_CONFIGS_CAPACITY bounds memory
    // instead: in practice at most a couple of tracks' configs are ever in flight at once (see
    // this comment's own "upcoming track can run ahead" note above), so this is generous headroom
    // not a real behavioral limit.
    private data class ResolvedTarget(
        val format: UacStreamFormat,
        val conversion: UsbAudioOutput.InputConversion,
    )

    private val resolvedTargets = IdentityHashMap<AudioOutputProvider.OutputConfig, ResolvedTarget>()
    private val resolvedTargetsOrder = ArrayDeque<AudioOutputProvider.OutputConfig>()

    // Every format this device's streaming interface declares (one per alt-setting, typically one
    // per bit depth) -- matched against per-track, not narrowed down to a single one up front.
    private val allFormats: List<UacStreamFormat> = session.topology.formats

    // Real channel count from the device's own Input Terminal descriptor, or UsbAudioManager.
    // activateDac's UAC3 Cluster Descriptor fetch, or that same function's stereo-assumption
    // fallback if even that fails -- see UacPlaybackTopology.channelCount's doc comment.
    // session.topology is always one activateDac has already resolved by the time a provider is
    // constructed (see UsbAudioManager.resolveActiveSink), so no fallback is needed here too.
    // Assumed constant across every format/alt-setting this device offers -- channel count
    // hasn't been observed to vary by bit depth on any device tested against.
    val channels: Int = session.topology.channelCount

    // UAC 1.0 declares its actual supported rate(s) per-format directly (e.g. a real device this
    // was confirmed against offers only 8000/48000 Hz, not 44100 at all). UAC 2.0/3.0 negotiate
    // through a shared Clock Source instead -- session.clockSupportedRates is that Clock
    // Source's own declared range, read once via GET_RANGE at activation (see
    // UsbAudioManager.activateDac and UsbAudioSession.clockSupportedRates for why this matters:
    // requesting a rate the clock doesn't actually support was confirmed, on a real device, to
    // report a clean "success" while silently not changing the real hardware clock at all).
    //
    // Each (min, max) sub-range where min == max is the clock's own declaration of one exact
    // discrete rate it supports -- read those directly rather than only ever filtering
    // FALLBACK_SAMPLE_RATES against them. Confirmed, reproduced: a device whose clock reported
    // discrete support up to 384000 Hz (FiiO Snowsky Tiny A: 44100/48000/88200/96000/176400/
    // 192000/352800/384000, each its own (rate, rate) sub-range) still had every rate above
    // 48000 rejected as "not supported", because FALLBACK_SAMPLE_RATES -- meant only as a last-
    // resort guess for when GET_RANGE itself can't be read at all -- was also silently acting as
    // the hard ceiling on every device that *could* answer it. Only falls through to the old
    // filter-against-the-guess behavior if the clock reports exclusively continuous (non-point)
    // ranges, i.e. genuinely no discrete rates to read directly.
    private fun acceptedSampleRates(format: UacStreamFormat): Set<Int> =
        when {
            format.sampleRates.isNotEmpty() -> format.sampleRates.toSet()
            session.clockSupportedRates.isNotEmpty() ->
                session.clockSupportedRates
                    .mapNotNull { (min, max) -> min.takeIf { it == max } }
                    .toSet()
                    .ifEmpty {
                        FALLBACK_SAMPLE_RATES.filter { rate ->
                            session.clockSupportedRates.any { (min, max) -> rate in min..max }
                        }.toSet()
                    }
            else -> FALLBACK_SAMPLE_RATES
        }

    // Must match a format's own subslotSize (its declared bytes-per-sample), never hardcoded --
    // confirmed, reproduced: requesting 16-bit PCM from ExoPlayer unconditionally while the
    // native layer (UsbAudioOutput's bytesPerFrame = channels * format.subslotSize) packed frames
    // assuming whatever subslotSize a *different*, preference-selected format declared meant a
    // straight byte-alignment mismatch between what was produced and how it was packed into
    // isochronous packets -- heard as loud hissing/garbage.
    private fun encodingFor(subslotSize: Int): Int =
        when (subslotSize) {
            1 -> C.ENCODING_PCM_8BIT
            2 -> C.ENCODING_PCM_16BIT
            3 -> C.ENCODING_PCM_24BIT
            4 -> C.ENCODING_PCM_32BIT
            else -> C.ENCODING_PCM_16BIT
        }

    /**
     * Was hardcoded to mono-or-else-stereo, silently misrepresenting any device with more than 2
     * channels -- this project's channel count was never actually hardcoded (it's always read
     * from the device's own Input Terminal descriptor, see [channels]), only the *mask* built
     * from it was. Covers every channel count this codebase's UAC descriptor parsing can
     * actually produce; a count with no listed mapping falls back to stereo rather than silently
     * misreporting a wrong-but-plausible one.
     */
    private fun channelMaskFor(channelCount: Int): Int =
        when (channelCount) {
            1 -> AudioFormat.CHANNEL_OUT_MONO
            2 -> AudioFormat.CHANNEL_OUT_STEREO
            3 -> AudioFormat.CHANNEL_OUT_STEREO or AudioFormat.CHANNEL_OUT_FRONT_CENTER
            4 -> AudioFormat.CHANNEL_OUT_QUAD
            5 -> AudioFormat.CHANNEL_OUT_QUAD or AudioFormat.CHANNEL_OUT_FRONT_CENTER
            6 -> AudioFormat.CHANNEL_OUT_5POINT1
            7 -> AudioFormat.CHANNEL_OUT_5POINT1 or AudioFormat.CHANNEL_OUT_BACK_CENTER
            8 -> AudioFormat.CHANNEL_OUT_7POINT1_SURROUND
            else -> {
                L.w("UsbAudioOutputProvider: no channel mask mapping for $channelCount channels, falling back to stereo")
                AudioFormat.CHANNEL_OUT_STEREO
            }
        }

    private fun describeEncoding(encoding: Int): String =
        when (encoding) {
            C.ENCODING_PCM_8BIT -> "8-bit"
            C.ENCODING_PCM_16BIT -> "16-bit"
            C.ENCODING_PCM_24BIT -> "24-bit"
            C.ENCODING_PCM_32BIT -> "32-bit"
            else -> "encoding=$encoding"
        }

    /**
     * Finds whichever of this device's declared formats actually matches what ExoPlayer wants to
     * hand us for this specific track -- its real decoded bit depth (via subslotSize), channel
     * count, and sample rate -- instead of requiring one bit depth fixed for the whole session.
     */
    private fun resolveFormatAndConversion(
        format: androidx.media3.common.Format,
    ): ResolvedTarget? {
        val sampleRate = format.sampleRate
        if (format.channelCount != channels) return null
        val candidates =
            allFormats.filter { candidate ->
                sampleRate in acceptedSampleRates(candidate) && fitsPacketBudget(candidate, sampleRate)
            }
        if (candidates.isEmpty()) return null
        // ATX001 can accept every isochronous transfer on its 16-bit alternate setting
        // after a track change yet produce no sound. Keep 44.1 kHz stereo on its packed
        // 24-bit endpoint when available. OutputConfig still describes the decoder bytes.
        if (format.pcmEncoding == C.ENCODING_PCM_16BIT && channels == 2 && sampleRate == 44100 &&
            session.isAtx001) {
            candidates.firstOrNull { it.subslotSize == 3 && it.bitResolution == 24 }?.let {
                return ResolvedTarget(it, UsbAudioOutput.InputConversion.PACK_16_TO_24)
            }
        }
        return when {
            format.pcmEncoding == C.ENCODING_PCM_FLOAT -> {
                candidates
                    .filter { it.subslotSize >= 3 && it.bitResolution >= 24 }
                    .sortedWith(compareBy<UacStreamFormat> { it.subslotSize }.thenBy { kotlin.math.abs(it.bitResolution - 24) })
                    .firstOrNull()
                    ?.let { ResolvedTarget(it, UsbAudioOutput.InputConversion.FLOAT_TO_INT) }
            }
            isPaddedTwentyFourBitContent(format) -> {
                candidates
                    .filter { it.subslotSize == 3 && it.bitResolution >= 24 }
                    .sortedWith(compareBy<UacStreamFormat> { kotlin.math.abs(it.bitResolution - 24) })
                    .firstOrNull()
                    ?.let { ResolvedTarget(it, UsbAudioOutput.InputConversion.DROP_PADDING_BYTE) }
                    ?: candidates
                        .filter { it.subslotSize == 4 && it.bitResolution >= 24 }
                        .sortedWith(compareBy<UacStreamFormat> { if (it.bitResolution == 24) 0 else 1 }.thenByDescending { it.bitResolution })
                        .firstOrNull()
                        ?.let { ResolvedTarget(it, UsbAudioOutput.InputConversion.NONE) }
            }
            format.pcmEncoding == C.ENCODING_PCM_24BIT -> {
                // Prefer true 24-bit packed subslot=3 first; when a UAC2 DAC only offers 24/32-bit
                // in 4-byte subslots, pack 3-byte samples losslessly into 4-byte slots instead of
                // rejecting 24-bit and falling back to 16-bit.
                candidates
                    .filter { it.subslotSize == 3 && it.bitResolution >= 24 }
                    .sortedWith(compareBy<UacStreamFormat> { kotlin.math.abs(it.bitResolution - 24) })
                    .firstOrNull()
                    ?.let { ResolvedTarget(it, UsbAudioOutput.InputConversion.NONE) }
                    ?: candidates
                        .filter { it.subslotSize == 4 && it.bitResolution >= 24 }
                        .sortedWith(compareBy<UacStreamFormat> { if (it.bitResolution == 24) 0 else 1 }.thenByDescending { it.bitResolution })
                        .firstOrNull()
                        ?.let { ResolvedTarget(it, UsbAudioOutput.InputConversion.PACK_24_TO_32) }
            }
            else -> {
                candidates
                    .filter { encodingFor(it.subslotSize) == format.pcmEncoding }
                    .sortedByDescending { it.bitResolution }
                    .firstOrNull()
                    ?.let { ResolvedTarget(it, UsbAudioOutput.InputConversion.NONE) }
            }
        }
    }

    private fun matchingFormat(f: androidx.media3.common.Format): UacStreamFormat? =
        resolveFormatAndConversion(f)?.format

    /**
     * Whether [format]'s largest packet at [sampleRate] fits its endpoint's `wMaxPacketSize`
     * (#130). One that doesn't would be rejected by the kernel at submit time and stop the
     * stream, so it's skipped here instead, with the reason logged.
     */
    private fun fitsPacketBudget(format: UacStreamFormat, sampleRate: Int): Boolean {
        val speed = usbSpeed?.takeIf { it in KNOWN_USB_SPEEDS } ?: return true
        val packetsPerSecond =
            IsoPacing.forSpeed(speed, UsbAudioTuning.BASE_PACKETS_PER_URB, format.bInterval).packetsPerSecond
        val reason = IsoPacketBudget.rejectionReason(format, sampleRate, channels, packetsPerSecond)
        reason?.let { L.w("UsbAudioOutputProvider: skipping format, $it") }
        return reason == null
    }

    /**
     * The best integer device format to convert wide (>16-bit) PCM down to -- used for *float*
     * input, and (since #67) for literal-32-bit input that's actually real ≤24-bit content
     * padded into that container (see [isPaddedTwentyFourBitContent]). Before `media#4`/`#6`
     * landed, float was the *only* way wide content could ever reach this provider at all:
     * `DefaultAudioSink.configure()` used to unconditionally funnel every `MimeTypes.AUDIO_RAW`
     * input through exactly one of two fixed internal processors -- `ToInt16PcmAudioProcessor`
     * or `ToFloatPcmAudioProcessor` -- *before* this provider ever saw the format, never asking
     * it first whether it could take the real encoding directly (confirmed by reading
     * `DefaultAudioSink.configure()`/`shouldUseFloatOutput()` directly, at the time). So a 32-bit
     * source that `FfmpegAudioDecoder.OUTPUT_MODE_NATIVE_INTEGER` decoded exactly (see that
     * mode's doc comment: FFmpeg's own FLAC/ALAC/PCM decoders pick 16- or 32-bit based on the
     * real source bps) always arrived here as float -- `shouldUseFloatOutput()` was keyed on the
     * *decoder's* reported encoding being wider than 16-bit, and the USB sink was built with
     * `enableFloatOutput = true` specifically so that rewrite landed on float, not a forced
     * 16-bit truncation. `media#4`/`#6` fixed this: `getFormatSupport()`/`configure()` now ask
     * the provider first with the literal encoding, and skip the float/16-bit rewrite entirely
     * when it reports `FORMAT_SUPPORTED_DIRECTLY` -- which is what makes real, unconverted
     * 32-bit integer PCM (and therefore #67's padded-24-in-32 case) reach this provider at all.
     *
     * This picks the device's own *smallest* integer bit depth that's still wide enough to hold
     * real 24-bit content (24-bit when the device offers it, 32-bit only as a fallback): both are
     * an equally lossless, exact round-trip for it (a 24-bit target reconstructs the original
     * integer directly; a 32-bit one reconstructs it scaled up by a fixed power-of-two factor --
     * float32's mantissa represents either exactly, as does a plain padding-byte drop), so
     * there's no fidelity reason to prefer the wider one, only a real cost: 33% more bytes over
     * USB for identical information.
     */
    private fun wideIntTargetFormat(targetChannels: Int, sampleRate: Int): UacStreamFormat? =
        allFormats
            .filter {
                it.subslotSize >= 3 && it.bitResolution >= 24 &&
                    targetChannels == channels &&
                    sampleRate in acceptedSampleRates(it) &&
                    fitsPacketBudget(it, sampleRate)
            }
            .sortedWith(compareBy<UacStreamFormat> { it.subslotSize }.thenBy { kotlin.math.abs(it.bitResolution - 24) })
            .firstOrNull()

    /**
     * Whether [format]'s literal (non-float) 32-bit-container encoding is actually real ≤24-bit
     * content left-shift-padded into that container, per [realBitsPerSample] (#67) -- FFmpeg's
     * `libavcodec` has no native 24-bit `AVSampleFormat`, so any source wider than 16 but no
     * wider than 24 real bits still decodes to `AV_SAMPLE_FMT_S32` (ExoPlayer's
     * `C.ENCODING_PCM_32BIT`), with the real value occupying only the top bits and the bottom
     * byte always exactly zero -- see [UsbAudioOutput.InputConversion.DROP_PADDING_BYTE]'s doc
     * comment for why dropping that byte is lossless for any real depth from 1 to 24 bits, not
     * just exactly 24. A genuinely 32-bit source (`realBitsPerSample` returns null, or 25-31,
     * i.e. too wide for a clean byte drop) is deliberately excluded, so it stays on the existing
     * exact-match path below.
     */
    private fun isPaddedTwentyFourBitContent(format: androidx.media3.common.Format): Boolean =
        format.pcmEncoding == C.ENCODING_PCM_32BIT &&
            realBitsPerSample(format)?.let { it in 1..MAX_PADDABLE_BITS } == true

    override fun getFormatSupport(formatConfig: AudioOutputProvider.FormatConfig): AudioOutputProvider.FormatSupport {
        val format = formatConfig.format
        if (format.sampleMimeType != MimeTypes.AUDIO_RAW) return AudioOutputProvider.FormatSupport.UNSUPPORTED
        if (!usbSettings.autoMatchSampleRate &&
            format.sampleRate != usbAudioManager.controlState.value?.sampleRateHz) {
            return AudioOutputProvider.FormatSupport.UNSUPPORTED
        }
        val resolved = resolveFormatAndConversion(format)
        L.i(
            "UsbAudioOutputProvider: track format ${describeEncoding(format.pcmEncoding)}/" +
                "${format.channelCount}ch/${format.sampleRate}Hz -> " +
                (resolved?.let { "device format ${it.format.bitResolution}-bit/subslot=${it.format.subslotSize}/alt=${it.format.alternateSetting} (${it.conversion})" }
                    ?: "NO MATCHING DEVICE FORMAT"))
        if (resolved == null) {
            return AudioOutputProvider.FormatSupport.UNSUPPORTED
        }
        return AudioOutputProvider.FormatSupport.Builder()
            .setFormatSupportLevel(AudioOutputProvider.FORMAT_SUPPORTED_DIRECTLY)
            .build()
    }

    override fun getOutputConfig(formatConfig: AudioOutputProvider.FormatConfig): AudioOutputProvider.OutputConfig {
        val format = formatConfig.format
        if (format.sampleMimeType != MimeTypes.AUDIO_RAW)
            throw AudioOutputProvider.ConfigurationException("USB requires decoded audio/raw input: $format")
        val resolved = resolveFormatAndConversion(format)
            ?: throw AudioOutputProvider.ConfigurationException("No USB PCM target for $format")
        val isPadded = isPaddedTwentyFourBitContent(format)
        val encoding =
            when {
                format.pcmEncoding == C.ENCODING_PCM_FLOAT -> C.ENCODING_PCM_FLOAT
                resolved.conversion == UsbAudioOutput.InputConversion.PACK_16_TO_24 -> C.ENCODING_PCM_16BIT
                isPadded -> format.pcmEncoding
                format.pcmEncoding == C.ENCODING_PCM_24BIT -> C.ENCODING_PCM_24BIT
                else -> encodingFor(resolved.format.subslotSize)
            }
        val channelMask = channelMaskFor(channels)
        val config =
            AudioOutputProvider.OutputConfig.Builder()
                .setEncoding(encoding)
                .setSampleRate(format.sampleRate)
                .setChannelMask(channelMask)
                .setAudioAttributes(formatConfig.audioAttributes)
                .setAudioSessionId(formatConfig.audioSessionId)
                .setVirtualDeviceId(formatConfig.virtualDeviceId)
                .build()
        resolvedTargets[config] = resolved
        resolvedTargetsOrder.addLast(config)
        if (resolvedTargetsOrder.size > PADDED_CONFIGS_CAPACITY) {
            resolvedTargets.remove(resolvedTargetsOrder.removeFirst())
        }
        return config
    }

    private fun resolveTarget(
        config: AudioOutputProvider.OutputConfig,
    ): Pair<UacStreamFormat, UsbAudioOutput.InputConversion> {
        resolvedTargets[config]?.let { return it.format to it.conversion }
        val isFloatInput = config.encoding == C.ENCODING_PCM_FLOAT
        if (isFloatInput) {
            val target =
                wideIntTargetFormat(channels, config.sampleRate)
                    ?: error(
                        "UsbAudioOutputProvider: no narrow-int conversion target at " +
                            "${config.sampleRate}Hz -- getFormatSupport should have reported " +
                            "UNSUPPORTED for this config before getAudioOutput() was ever called")
            return target to UsbAudioOutput.InputConversion.FLOAT_TO_INT
        }
        val synthetic =
            androidx.media3.common.Format.Builder()
                .setSampleMimeType(androidx.media3.common.MimeTypes.AUDIO_RAW)
                .setPcmEncoding(config.encoding)
                .setSampleRate(config.sampleRate)
                .setChannelCount(channels)
                .build()
        val fallbackResolved =
            resolveFormatAndConversion(synthetic)
                ?: error(
                    "UsbAudioOutputProvider: no format matches encoding=${config.encoding} at ${config.sampleRate}Hz " +
                        "-- getFormatSupport should have reported UNSUPPORTED for this config before getAudioOutput() was ever called")
        return fallbackResolved.format to fallbackResolved.conversion
    }

    override fun getAudioOutput(config: AudioOutputProvider.OutputConfig): AudioOutput {
        // Only called when DefaultAudioSink has already decided the OutputConfig genuinely
        // changed (AudioOutput.canReuseAudioOutput's default contract) -- so this is exactly the
        // point, and the only point, where switching the device's alt-setting is actually needed.
        val (target, conversion) = resolveTarget(config)
        L.i(
            "UsbAudioOutputProvider: activating ${target.bitResolution}-bit/alt=${target.alternateSetting} " +
                "at ${config.sampleRate}Hz for upcoming track" +
                when (conversion) {
                    UsbAudioOutput.InputConversion.FLOAT_TO_INT -> " (converting from float)"
                    UsbAudioOutput.InputConversion.DROP_PADDING_BYTE -> " (dropping 32-bit container padding)"
                    UsbAudioOutput.InputConversion.PACK_16_TO_24 -> " (packing 16-bit into 24-bit ATX001 transport)"
                    UsbAudioOutput.InputConversion.PACK_24_TO_32 -> " (packing 24-bit into 32-bit container)"
                    UsbAudioOutput.InputConversion.NONE -> ""
                })
        // #51: ensureFormatActive() returning false means the session this provider was built
        // for is no longer the one UsbAudioManager considers live (device likely unplugged mid-
        // relock, or a prior fatal stream error already deactivated it) -- refuse to build a
        // UsbAudioOutput against a dead session rather than opening a native stream doomed to
        // wedge again. DefaultAudioSink.buildAudioOutput() already catches exactly this exception
        // type and reports/rethrows it as its own InitializationException -- a supported failure
        // path for AudioOutputProvider, not a new propagation mechanism.
        if (!usbAudioManager.ensureFormatActive(target, config.sampleRate)) {
            throw AudioOutputProvider.InitializationException(
                IllegalStateException(
                    "UsbAudioOutputProvider: ensureFormatActive failed -- session is no longer " +
                        "the one UsbAudioManager considers live, refusing to build a " +
                        "UsbAudioOutput against it"))
        }
        // Authoritative Now Playing route report -- RoutingAudioSink.configure() also reports
        // an immediate, optimistic one right after resolveForConfigure() for UI responsiveness,
        // but that one derives bit depth from the decoder's own inputFormat.pcmEncoding, which
        // is wrong whenever this is the float-conversion path (pcmEncoding is PCM_FLOAT, not a
        // real bit depth at all) -- confirmed, reproduced: the Now Playing screen showed blank,
        // then (after routing that through controlState.activeFormat instead) a stale leftover
        // value, because configure() reports before this function -- the only place that
        // actually knows the real [target] -- has run for this specific track at all
        // (DefaultAudioSink defers building the AudioOutput until the first handleBuffer call).
        // This report, right here with the real target this call just resolved, supersedes it.
        usbAudioManager.reportPlaybackRoute(
            UsbAudioManager.PlaybackRoute.Direct(
                bitDepth = target.bitResolution,
                sampleRateHz = config.sampleRate,
                channels = channels))
        // ensureFormatActive() just claimed the interface (if it wasn't already) purely to select
        // the alt-setting and refresh the control-state UI reads (volume range, bit-perfect
        // capability) -- getAudioOutput() itself is called whenever DefaultAudioSink decides it
        // needs a new AudioOutput, which includes merely preparing a track (e.g. opening the Now
        // Playing screen), well before play() is ever pressed. The UsbAudioOutput constructed
        // below no longer claims or streams anything on its own (see where its init{} used to be)
        // -- so without this, that claim here would be the only thing left locking the DAC's
        // interface away from Android's kernel driver for however long nothing plays. Letting it
        // go after the normal grace period costs nothing if play() does follow shortly after:
        // UsbAudioOutput.activateAndStream()'s own requestClaim() call cancels this pending
        // release and does the real relock at that point either way.
        usbAudioManager.releaseClaim()
        // Passes usbSettings itself, not usbSettings.volumeDb -- UsbAudioOutput.
        // restoreVolumeAfterRelock() reads it fresh on every relock, not just once here. This
        // provider (and the DefaultAudioSink built from it) is cached and reused for an entire DAC
        // session (see UsbAudioManager.activeSink), while getAudioOutput() itself only gets called
        // again for a track whose format actually differs -- so a one-time read here, like this
        // call used to pass, would go stale the moment a volume-key change happened mid-track with
        // no format change in between, see UsbAudioOutput.restoreVolumeAfterRelock's own doc
        // comment for the confirmed bug this caused.
        return UsbAudioOutput(session, target, channels, config.sampleRate, usbSettings, conversion, usbAudioManager)
    }

    override fun addListener(listener: AudioOutputProvider.Listener) {}

    override fun removeListener(listener: AudioOutputProvider.Listener) {}

    override fun release() {
        // Called only when the whole AudioSink is released (not on every cross-track flush --
        // UsbAudioOutput.release() deliberately keeps the claim alive for that case). This is the
        // real end of a USB playback session, so hand the interface back immediately instead of
        // leaving an orphaned claim behind for a replacement player to contend with.
        usbAudioManager.releaseClaim(delayMs = 0)
    }
}
