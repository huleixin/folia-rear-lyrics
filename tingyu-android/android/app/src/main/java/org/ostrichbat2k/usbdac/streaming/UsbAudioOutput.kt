/*
 * Copyright (c) 2026 libusbdac Project
 * UsbAudioOutput.kt is part of libusbdac.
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
import org.ostrichbat2k.usbdac.control.UsbVolumeController
import org.ostrichbat2k.usbdac.control.UsbVolumeSafetyException
import org.ostrichbat2k.usbdac.protocol.SyncType
import org.ostrichbat2k.usbdac.protocol.UacStreamFormat
import org.ostrichbat2k.usbdac.protocol.UsbAudioController
import org.ostrichbat2k.usbdac.protocol.UsbAudioSession
import org.ostrichbat2k.usbdac.protocol.UsbSampleRateConfigurator
import android.media.AudioDeviceInfo
import androidx.media3.common.C
import androidx.media3.common.PlaybackParameters
import androidx.media3.exoplayer.audio.AudioOutput
import androidx.media3.exoplayer.audio.AudioOutputProvider
import java.nio.ByteBuffer
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import kotlin.concurrent.withLock
import org.ostrichbat2k.usbdac.diagnostics.UsbLog as L

/**
 * An [AudioOutput] that streams PCM directly to a UAC1/2/3 device's isochronous OUT endpoint via
 * raw USBDEVFS URBs (see [UsbNative]), bypassing AudioTrack and Android's mixer entirely.
 *
 * One instance is constructed per sample rate (see [UsbAudioOutputProvider.getAudioOutput]), but
 * the one-time-per-rate setup (claiming the interface, clock negotiation, power domain wake,
 * mute/volume, settle delay) is deliberately NOT done in the constructor -- see [activateAndStream]
 * and [play]'s doc comments for why it waits for a real [play] call instead. Everything else about
 * this class (one instance per rate) still mirrors [AudioOutput.canReuseAudioOutput]'s default
 * "different config means a new instance" contract.
 *
 * This used to be a full, hand-rolled [androidx.media3.exoplayer.audio.AudioSink]
 * (`UsbAudioSink`), but that meant reimplementing all of [DefaultAudioSink][
 * androidx.media3.exoplayer.audio.DefaultAudioSink]'s buffering/retry/position-tracking/stall-
 * recovery logic from scratch -- and missing a real piece of it turned out to be exactly what
 * caused a reproduced, permanent playback stall: `DefaultAudioSink.handleBuffer()` detects a
 * genuinely stalled output (via [isStalled]) and self-recovers by flushing, which the old
 * [AudioSink][androidx.media3.exoplayer.audio.AudioSink] implementation here had no equivalent
 * of at all. Implementing this narrower [AudioOutput] interface instead and handing it to a
 * plain `DefaultAudioSink` via [UsbAudioOutputProvider] means all of that proven logic (including
 * [isStalled] recovery) applies to USB output the same way it already does for normal AudioTrack
 * output, and this class only has to handle the parts that are genuinely USB-specific: writing
 * PCM to the isochronous endpoint and reading the device's own clock/volume state back.
 *
 * 44100 Hz doesn't divide evenly into USB's one-packet-per-millisecond isochronous schedule (44.1
 * samples/packet), so packet sizes vary slightly call to call via [IsoPacketScheduler] rather than
 * always being the endpoint's declared max -- see that class for how.
 */
class UsbAudioOutput(
    private val session: UsbAudioSession,
    private val format: UacStreamFormat,
    private val channels: Int,
    private val sampleRateHz: Int,
    // Read fresh (not captured once) by restoreVolumeAfterRelock -- see that function's own doc
    // comment for the real, confirmed bug a one-time capture caused: a volume-key change made
    // mid-track, with this same instance still alive (no format change), was silently reverted
    // to whatever was persisted back when this instance was first built.
    private val usbSettings: UsbDacPreferences,
    // How write()'s buffer needs to be converted before landing in ringBuffer as format's own
    // real integer PCM -- see write()'s own doc comment for what each one actually does and why
    // UsbAudioOutputProvider picked it.
    private val inputConversion: InputConversion = InputConversion.NONE,
    // So pause()/play() can hand the raw interface back to Android's own USB-audio HAL whenever
    // this instance genuinely stops being used, and reclaim it when actually needed again --
    // see activateAndStream()/pause()'s doc comments.
    private val usbAudioManager: UsbAudioManager,
    // The engine's native calls -- a seam so a test can run the real activation through phase 2
    // (#143) without touching UsbNative; see UsbNativeBridge's doc comment.
    nativeBridge: UsbNativeBridge = UsbNativeBridgeImpl,
    private val fileDescriptorOverride: Int = -1,
) : AudioOutput {

    /** What [write]'s `buffer` holds, and therefore how it needs to be converted -- see [write]'s own doc comment. */
    enum class InputConversion {
        /** `buffer` already holds exactly [format]'s own encoding -- plain byte copy. */
        NONE,
        PACK_16_TO_24,

        /**
         * `buffer` holds 32-bit float PCM -- the only way wide (>16-bit) content could reach this
         * class before #67's fix, since `DefaultAudioSink` used to unconditionally force any
         * wider-than-16-bit input through a float round-trip before an `AudioOutputProvider` was
         * ever consulted.
         */
        FLOAT_TO_INT,

        /**
         * `buffer` holds real, [format]-native-depth content left-shift-padded into a wider
         * 4-byte-per-sample container (FFmpeg's `OUTPUT_MODE_NATIVE_INTEGER`'s only output
         * container wider than 16-bit, `AV_SAMPLE_FMT_S32`, has no native 24-bit option -- see
         * `UsbAudioOutputProvider.realBitsPerSample`'s doc comment) -- [format] here is always the
         * device's own narrower real alt-setting (e.g. 24-bit), chosen specifically to avoid
         * wasting ~33% of USB bandwidth on padding bytes that carry no real information (#67).
         */
        DROP_PADDING_BYTE,

        /**
         * `buffer` holds packed 24-bit 3-byte signed little-endian PCM (`C.ENCODING_PCM_24BIT`),
         * while the target UAC2 alt-setting uses a 4-byte subslot (`bSubslotSize == 4`). Expands each
         * sample losslessly `[b0, b1, b2] -> [0x00, b0, b1, b2]` instead of dropping down to 16-bit.
         */
        PACK_24_TO_32,
    }

    private val bytesPerFrame = channels * format.subslotSize
    private var ringBuffer =
        PcmRingBuffer((bytesPerFrame.toLong() * sampleRateHz * UsbAudioTuning.RING_BUFFER_MS / 1000).toInt())
    private var framesWritten = 0L
    // Reused across write() conversions to avoid per-call allocations.
    private var conversionBuffer = ByteArray(0)

    // Owns the native handle(s), the URB submit/reap loop(s), and frames-output position
    // accounting -- see UsbIsoStreamEngine's own class doc comment for why this is a separate
    // class (#73). `paused` is read fresh on every URB, not captured once here -- see that
    // class's own doc comment for why that has to stay live.
    private val streamEngine =
        UsbIsoStreamEngine(
            session = session,
            format = format,
            channels = channels,
            sampleRateHz = sampleRateHz,
            ringBuffer = ringBuffer,
            paused = { paused },
            reportPipelineStats = usbAudioManager::reportPipelineStats,
            onFatalStreamError = ::onStreamFatalError,
            urbQueue = usbSettings.urbQueueOverride?.coerced() ?: UrbQueueShape.DEFAULT,
            onFeedbackRateMismatch = usbAudioManager::reportFeedbackRateMismatch,
            nativeBridge = nativeBridge,
            fileDescriptorOverride = fileDescriptorOverride,
        )

    // The isochronous schedule can't actually stop (the USB clock must keep ticking), so "pause"
    // means substituting silence for whatever's next, *without* draining it out of [ringBuffer] --
    // otherwise up to UsbAudioTuning.RING_BUFFER_MS of already-decoded audio keeps playing out audibly after
    // pause, since nothing upstream of this class has any other way to silence output early.
    // Confirmed: with no pause handling here at all, hitting pause took up to 5s to actually go
    // quiet, which read as "the pause button doesn't do anything".
    //
    // Starts true, not false: a real AudioTrack stays silent until an explicit play() call even
    // if data's already been written to it, and this must match that, because DefaultAudioSink
    // itself doesn't guarantee play() arrives before this class is even constructed -- confirmed,
    // reproduced: restoring saved playback state with playWhenReady left false (app relaunched,
    // auto-resume off) still has ExoPlayer decode and write real audio ahead into [ringBuffer] to
    // pre-buffer for whenever play() eventually comes. [activateAndStream] no longer runs at
    // construction at all (see [play]'s doc comment), so the native streaming thread that would
    // actually drain [ringBuffer] doesn't exist yet either in that scenario -- but this still has
    // to start true rather than assuming that's protection enough on its own: the first genuine
    // [play] call sets this false *before* calling [activateAndStream], specifically so whatever
    // got pre-buffered is audible the moment the stream actually starts, not silenced one extra
    // cycle behind it.
    @Volatile private var paused = true
    // Whether this instance currently holds the USB claim and has a live native stream running.
    // False right after pause() hands the interface back to Android (see pause()'s doc comment);
    // play() re-runs activateAndStream() from scratch when it finds this false, since the clock/
    // mute state can't be assumed to have survived however long Android (or another app) had the
    // device in the meantime.
    @Volatile private var activated = false
    @Volatile private var activationFailed = false
    // True once this exact instance has completed the full clock/mute/volume relock sequence
    // below at least once -- see activateAndStream()'s ALREADY_CLAIMED branch for why this, not
    // just the claim outcome alone, has to gate the fast path.
    @Volatile private var hasConfiguredHardware = false
    // True from the moment play() hands activateAndStream() off to activationExecutor until that
    // task finishes (success or failure) -- see play()'s own doc comment for why this exists and
    // isStalled()'s doc comment for why it has to suppress that check for exactly this window.
    @Volatile private var activating = false
    // Set by release() so a background activation that's still running when this instance is
    // abandoned (e.g. a track skip landing mid-relock) hands back whatever it (re)claimed instead
    // of starting a stream nothing will ever read from -- see play()'s completion callback. Also
    // set after a fatal stream error (see tearDownAfterFatalError): this instance's session is
    // deactivated then, so it can never stream again either.
    @Volatile private var released = false

    // Serializes every place that decides whether to start/stop the native stream together with
    // flipping [activated] -- onActivationAttemptFinished() (on activationExecutor's thread) and
    // pause()/release() (on whatever thread calls them). Without this, a pause()/release() landing
    // in the narrow window between startStreamingThread() actually running and activated being set
    // true reads activated as still false, skips stopStreamingThread() entirely, and leaves the
    // just-started stream running with nothing left to ever stop it (#70). Each of those three call
    // sites does its own check-and-act (start-or-release-claim; stop-and-flip) entirely inside this
    // lock, so they can't interleave.
    private val activationLock = Any()

    // Test-adjustable delay before idle pause tears down the streaming thread and releases the
    // USB claim. Keeping the stream in silence mode across transient buffering prevents handle churn.
    internal var idlePauseTeardownMs: Long = UsbAudioTuning.IDLE_PAUSE_TEARDOWN_MS
    private var idleTeardownTask: ScheduledFuture<*>? = null
    private var idleTeardownToken: Long = 0L
    private val idleTeardownExecutor: ScheduledExecutorService =
        Executors.newSingleThreadScheduledExecutor { r ->
            Thread(r, "UsbAudioOutput-IdleTeardown").apply { isDaemon = true }
        }

    // Runs activateAndStream() off the thread that calls play() -- see play()'s own doc comment
    // for why. Single-threaded like UsbControlWriterImpl's volumeExecutor/
    // UsbClaimControllerImpl's claimScheduler, the same pattern elsewhere in this codebase for
    // "blocking USB I/O that a caller shouldn't have to wait on": a second play() call while one
    // is already in flight is a no-op (see the `!activating` guard below), so this never actually
    // queues more than one task at a time in practice.
    private val activationExecutor =
        Executors.newSingleThreadExecutor { r ->
            Thread(r, "UsbAudioOutput-Activation").apply { isDaemon = true }
        }

    // Deliberately no init{} block here anymore. This used to call activateAndStream()
    // unconditionally at construction -- claiming the raw USB interface and starting the native
    // streaming thread the moment this instance existed, regardless of whether play() had ever
    // been called. UsbAudioOutputProvider.getAudioOutput() (and therefore this constructor) runs
    // whenever DefaultAudioSink decides it needs a new AudioOutput, which includes merely
    // preparing a track -- e.g. opening the Now Playing screen alone was enough to trigger it.
    // paused defaulting to true (see its own doc comment) already stopped that from producing
    // audible garbage, but it still locked the DAC's interface away from Android's kernel driver
    // -- and therefore every other app -- for as long as nothing happened to call pause(), which
    // a bare prepare()-without-play() never does. Confirmed, reproduced: visiting Now Playing was
    // enough to hold the device hostage until a real play()-then-pause() cycle ran pause()'s
    // releaseClaim() -- play() alone never did, since [activated] was already true from this very
    // init block by the time play() ran, so its own `if (!activated)` guard never fired.
    //
    // activated starts false (its declared default) and nothing here changes that anymore, so a
    // brand-new instance is now in exactly the state [pause] already leaves a resumed one in --
    // [play]'s existing `if (!activated) { activateAndStream() }` branch is what actually claims
    // and streams anything, the first time it's genuinely called, not construction. A
    // construction-time activation failure used to surface here as a thrown
    // AudioOutputProvider.InitializationException; now a first-play activation failure surfaces
    // the same graceful way a post-pause resume failure already did -- play() logs a warning and
    // leaves [isStalled] to notice, which DefaultAudioSink's own stall recovery already handles.

    /**
     * What [activateAndStream] left to do: nothing ([READY]), or phase 2 with the stream in
     * pre-roll ([NEEDS_SETTLE], #127).
     */
    /** [RELEASED]: [release] landed mid-relock, so the attempt stopped writing to the device (#143). */
    private enum class ActivationResult { FAILED, READY, NEEDS_SETTLE, RELEASED }

    private companion object {
        const val STREAM_ESTABLISH_POLL_MS = 5L
    }

    /**
     * Claims the interface and starts the native streaming thread -- everything needed to go from
     * "not currently using the DAC" to "audibly streaming to it". Run from [play] the first time
     * it's genuinely called on a fresh instance, and again every time [pause] has stopped the
     * stream in the meantime.
     *
     * Only actually renegotiates the clock/mute/volume when [UsbAudioManager.requestClaim] reports
     * [UsbAudioManager.ClaimOutcome.ALREADY_CLAIMED] *and* [hasConfiguredHardware] is already true
     * -- i.e. this exact instance itself previously completed a real relock, and the interface
     * claim never lapsed since (see [UsbAudioManager.releaseClaim]'s grace period) -- rather than
     * [UsbAudioManager.ClaimOutcome.RECLAIMED], which means a genuine hand-off happened and
     * anything could have changed.
     *
     * [hasConfiguredHardware] matters separately from the claim outcome: a brand-new instance
     * (a different target format/sample rate, constructed by
     * [UsbAudioOutputProvider.getAudioOutput] for the next track) sees ALREADY_CLAIMED on its
     * very first activation too, simply because that same provider's own preparatory
     * [UsbAudioManager.ensureFormatActive] call already (re)claimed the interface moments earlier
     * in the same call chain -- not because *this* instance ever configured anything. Gating the
     * fast path on the claim outcome alone was confirmed, reproduced, to silently skip the actual
     * clock-frequency SET_CUR on every single per-track rate change once the interface claim
     * stopped lapsing between tracks (i.e. ordinary back-to-back playback): the DAC stayed
     * pinned at whichever rate was last genuinely set, permanently, while [sampleRateHz] and
     * [UsbAudioManager]'s own bookkeeping (`activeRateHz`) kept claiming the new rate was active
     * -- heard as pitched/sped-up playback the moment a track's real rate actually differed from
     * that stuck one, with zero errors anywhere. [pause] always stops the stream, but doesn't
     * necessarily let the *claim* lapse -- so a quick pause/resume of *this* instance within that
     * grace window correctly hits the cheap path, and only a resume after a genuine release, or a
     * fresh instance's first-ever activation, pays the full relock cost.
     *
     * [UsbAudioManager.consumeHardwareReset] additionally gates the fast path: [requestClaim]'s
     * [UsbAudioManager.ClaimOutcome.ALREADY_CLAIMED] only means "`interfaceClaimed` didn't just
     * flip false->true in *this* call" -- it says nothing about whether it flipped true->false
     * and back again in between, via a caller other than this instance. Confirmed, reproduced:
     * [UsbAudioManager.releaseClaim]'s own Android-takeover verification can silently reclaim the
     * interface back to us on a timeout (a device that never gets recognized as an output while
     * our own connection stays open) after already forcing every channel's gain to max for the
     * handoff attempt -- leaving the hardware sitting at that forced level, with [requestClaim]
     * later reporting ALREADY_CLAIMED to this exact resume as if nothing had happened. Without
     * this check, that resume took the fast path below, never restoring the real volume: heard as
     * "pause mid-track, leave it idle a few minutes, resume -> volume jumps to max until the next
     * volume key press." Consumed (read-and-cleared) on every call, not just when [claim] is
     * ALREADY_CLAIMED, so a genuine RECLAIMED hand-off -- which already pays the full relock cost
     * below regardless -- doesn't leave this set and force an unnecessary extra one next time.
     *
     * Returns false on failure instead of throwing -- a failure here, whether on the very first
     * genuine [play] call or a later resume from [pause], shouldn't crash playback, it should
     * just leave this instance non-functional; [isStalled] has a dedicated check for exactly that
     * so [androidx.media3.exoplayer.audio.DefaultAudioSink]'s own stall-recovery eventually
     * notices and flushes, same as any other genuine stall.
     *
     * Deliberately does not itself start the streaming thread or set [activated] -- only that the
     * interface is claimed and the hardware is correctly configured. [play] runs this on
     * [activationExecutor] and decides, once it returns, whether this instance is still even
     * supposed to be playing by then -- see [play]'s own doc comment.
     */
    private fun activateAndStream(): ActivationResult {
        val claim = usbAudioManager.requestClaim()
        if (claim == UsbAudioManager.ClaimOutcome.FAILED) {
            L.w("UsbAudioOutput: could not claim USB interface for streaming")
            io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                "usb_claim",
                "WARN",
                "UsbAudioOutput failed to claim USB interface",
                mapOf("sampleRateHz" to sampleRateHz, "alt" to format.alternateSetting),
            )
            return ActivationResult.FAILED
        }

        // requestClaim() only re-claims the control interface and the streaming interface's
        // alt-0 -- NOT necessarily this instance's actual target alt-setting. Calling this here
        // unconditionally (not just relying on UsbAudioOutputProvider.getAudioOutput() having
        // already called it moments ago, which doesn't happen at all on a pause()-then-play()
        // resume of this *same* instance -- DefaultAudioSink never decides the format "changed"
        // for that, so getAudioOutput() never runs again) guarantees the device is really on
        // [format]'s alt-setting before opening the iso stream below.
        if (!usbAudioManager.ensureFormatActive(format, sampleRateHz)) {
            L.w("UsbAudioOutput: failed to select alt-setting for ${format.bitResolution}-bit")
            io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                "usb_format",
                "WARN",
                "UsbAudioOutput failed to select alt-setting",
                mapOf("sampleRateHz" to sampleRateHz, "bits" to format.bitResolution, "alt" to format.alternateSetting),
            )
            return ActivationResult.FAILED
        }

        // Always consumed, regardless of claim -- see this function's own doc comment.
        val hardwareWasForcedForHandoff = usbAudioManager.consumeHardwareReset()

        if (claim == UsbAudioManager.ClaimOutcome.ALREADY_CLAIMED &&
            hasConfiguredHardware && !session.needsInterfaceRestart &&
            !hardwareWasForcedForHandoff) {
            // Nothing else could have touched the device since this same instance last set it up
            // -- requestClaim() never actually let go of the interface (the release grace period
            // canceled before it ever fired), so the clock lock, mute state, and volume are
            // exactly how this instance last left them; ensureFormatActive() above already
            // confirmed the alt-setting itself didn't need reselecting either. Confirmed,
            // reproduced: redoing the full relock/volume/settle/poll dance below unconditionally
            // on *every* resume -- even one that never actually lost the claim -- cost 600ms-2s+
            // of silence every single pause/resume, the exact "real hand-off cost" the release
            // grace period was supposed to be sparing callers from in the first place, but never
            // actually did (the grace period only ever saved the cheap ensureFormatActive()
            // alt-setting reselect, not any of this).
            //
            // The hasConfiguredHardware check is load-bearing, not redundant -- see this
            // function's own doc comment for the real bug it closes (a brand-new instance for a
            // new track also sees ALREADY_CLAIMED, every time, because of its own provider's
            // preparatory ensureFormatActive() call).
            return ActivationResult.READY
        }

        return session.deviceSequenceLock.withLock { relockHardware() }
    }

    /**
     * True, with a log line, once [release] has been called -- checked between [relockHardware]'s
     * and [settleWhileStreaming]'s device writes, so a released instance stops writing to a device
     * that the next output may be about to relock (#143). Stopping leaves the DAC muted, which is
     * safe: the next output's own relock unmutes it, and a hand-off to Android unmutes it too
     * (UsbVolumeController.prepareForHalHandoff).
     */
    private fun releasedMidSequence(step: String): Boolean {
        if (released) L.i("UsbAudioOutput: released mid-relock -- stopping before $step")
        return released
    }

    /**
     * Phase 1's device writes -- mute, clock change, power-domain wake -- split out of
     * [activateAndStream] so they run under [UsbAudioSession.deviceSequenceLock] (#143).
     */
    private fun relockHardware(): ActivationResult {
        if (releasedMidSequence("muting")) return ActivationResult.RELEASED

        // Mute before touching the clock at all, not after -- a clock-frequency change makes the
        // DAC chip's PLL re-lock to a new rate, and many real DACs produce an audible transient
        // (a "thunk"/pop, the same reason higher-end gear often has an audible relay click on a
        // rate change: it's muting output for exactly this reason) while that happens. The old
        // code only ever checked/corrected mute state *after* the clock change, at the single
        // worst possible time for that check to matter -- it could confirm the device was
        // unmuted, but only after any relock transient had already played out audibly. Left
        // muted until settleWhileStreaming() has the clock confirmed locked, with the pre-roll
        // stream already running (#127).
        if (session.isAtx001) {
            val ready = session.prepareAtxRestart(beforeSelection = { UsbAudioController.setMute(session, muted = true) }) {
                val idle = UsbAudioController.selectZeroBandwidth(session)
                val active = UsbAudioController.selectFormat(session, format)
                val ok = idle == UsbAudioController.ControlWriteOutcome.Success &&
                    active == UsbAudioController.ControlWriteOutcome.Success
                noteStreamStart("interface-restart", "alt0=$idle alt${format.alternateSetting}=$active")
                ok
            }
            if (!ready) return ActivationResult.FAILED
        } else {
            UsbAudioController.setMute(session, muted = true)
        }
        if (releasedMidSequence("the clock change")) return ActivationResult.RELEASED

        // UsbSampleRateConfigurator picks the UAC 1.0 endpoint request or the UAC 2.0/3.0 Clock
        // Source request -- see writeSampleRate's doc comment for why that choice matters.
        //
        // ensureFormatActive() above has already selected the streaming alt-setting. For UAC
        // 2.0/3.0 the clock is changed with the interface back on alt 0 and the streaming
        // alt-setting selected again afterwards (#122), so the endpoint only goes live once the
        // clock is at the new rate. UAC 1.0 sets the rate on that endpoint, so it stays as is.
        val idleWrite =
            UsbSampleRateConfigurator.writeSampleRateWithStreamIdle(
                session, format, sampleRateHz, maxRetries = UsbAudioTuning.CLOCK_SET_MAX_RETRIES)
        if (!idleWrite.altRestored) {
            L.w("UsbAudioOutput: could not reselect alt-setting ${format.alternateSetting} after the clock change")
            return ActivationResult.FAILED
        }
        val rateWrite = idleWrite.write
        if (!rateWrite.accepted) {
            L.w(
                "UsbAudioOutput: failed to set DAC clock to $sampleRateHz Hz after ${rateWrite.retries} " +
                    "retry(s): ${rateWrite.outcome}")
            return ActivationResult.FAILED
        } else if (rateWrite.retries > 0 || rateWrite.acceptedBecause != null) {
            L.i(
                "UsbAudioOutput: set DAC clock to $sampleRateHz Hz after ${rateWrite.retries} retry(s)" +
                    (rateWrite.acceptedBecause?.let { " -- unconfirmed, accepted: $it" } ?: ""))
        }

        // See UsbAudioManager.activateDac's comment on wakePowerDomain for why: a clean,
        // 0-error transfer into a UAC3 Power Domain that's still mid-wake (or never woken at
        // all) looks identical, at the USB protocol level, to one going to a fully-powered
        // device. Unlike reassertKernelEviction, this is safe to call again here -- it's a
        // power-state control transfer, not an interface claim, so it can't reset alt-setting.
        val powerDomainId = session.topology.powerDomainId
        if (powerDomainId >= 0) {
            UsbAudioController.wakePowerDomain(
                session,
                powerDomainId,
                session.topology.powerDomainD1RecoveryUs,
                session.topology.powerDomainD2RecoveryUs)
        }

        // Phase 2 -- the settle wait, clock-valid poll, volume restore, safety check and unmute
        // -- now runs in settleWhileStreaming(), with the stream already running and carrying
        // pre-roll silence (#127).
        return ActivationResult.NEEDS_SETTLE
    }

    /**
     * Phase 2 of a full relock (#127), run by [play]'s background task once
     * [onActivationAttemptFinished] has started the stream in pre-roll: the device gets this
     * time with silence already flowing instead of with no stream at all. Waits for the first
     * URBs to complete, then does what [activateAndStream] used to do after the clock change --
     * settle delay and clock-valid poll, volume restore, the max-volume safety check, unmute --
     * so the device is unmuted onto silence, and only then does [onSettleFinished] let real
     * audio in, faded in.
     *
     * Throws [UsbVolumeSafetyException] exactly as that sequence always has. Runs under
     * [UsbAudioSession.deviceSequenceLock], and returns false (not settled) without further
     * device writes once [release] has been called (#143).
     */
    private fun settleWhileStreaming(): Boolean = session.deviceSequenceLock.withLock { settleLocked() }

    /** [settleWhileStreaming]'s body; caller holds [UsbAudioSession.deviceSequenceLock]. */
    private fun settleLocked(): Boolean {
        awaitStreamEstablished()
        if (releasedMidSequence("the clock-valid poll")) return false

        // See UsbAudioTuning.DAC_SETTLE_DELAY_MS: give the clock change time to actually lock
        // before real audio goes out -- pre-roll silence is flowing meanwhile (#127), so a device
        // that only locks once data arrives gets that data. Deliberately not calling reassertKernelEviction
        // here -- see UsbAudioManager.activateDac's comment on that call: evicting a driver
        // after the alt-setting is already selected resets the interface back to alt 0 as a
        // side effect, which would undo the activation this sink depends on.
        //
        // Every per-track rate change used to never check this at all -- SET_CUR + a GET_CUR
        // readback both succeeding only proves the device's control-register accepted and
        // stored the new rate; it's a separate, real question whether the device's actual
        // output clock (the PLL feeding its DAC chip) has physically relocked to it yet. A
        // control register that reports the new value immediately while the real analog clock
        // is still running at the *previous* rate would look completely clean here -- 0 USB
        // errors, correct readback -- while every sample actually gets converted at the wrong
        // rate: pitched-up, sped-up playback. Polling a few times (rather than one fixed wait)
        // covers devices whose relock is slower than UsbAudioTuning.DAC_SETTLE_DELAY_MS without always paying
        // that cost on devices that lock fast.
        val settle =
            UsbSampleRateConfigurator.awaitClockSettled(
                session, maxValidRetries = UsbAudioTuning.CLOCK_VALID_MAX_RETRIES)
        if (session.topology.uacVersion != 1) {
            L.i(
                "UsbAudioOutput: clock valid at ${sampleRateHz}Hz after ${settle.extraWaits} extra wait(s): " +
                    "${settle.valid}")
        }

        // Re-apply volume after every clock change: unknown whether reconfiguring the clock
        // resets the Feature Unit's volume state on this hardware, but it's cheap to confirm.
        // Mute itself is deliberately left alone here -- see the setMute(true) call above and
        // the matching setMute(false) right below.
        //
        // Runs here, after the settle delay and clock-valid poll above -- not immediately after
        // the clock SET_CUR, where this used to run. Confirmed, reproduced on real hardware: the
        // Feature Unit's own control transfers aren't reliable that soon after a clock change --
        // channel 0 (the first one this loop touches) consistently failed its GET_CUR *and*
        // SET_CUR (result=-1) immediately after the clock change, while channels 1/2 -- tried
        // only a few ms later -- succeeded every time. The old ordering never retried that failed
        // SET_CUR, so channel 0 unmuted moments later still holding its *previous* volume while
        // channels 1/2 held the correct new one -- an audible per-channel level mismatch right at
        // the unmute instant, heard as a crackle, on every clock-rate change that needed the full
        // relock path (e.g. 44.1kHz -> 96kHz mid-playback). Moving this after the device is
        // already confirmed responsive removes the race rather than papering over it with a
        // retry.
        //
        // Starts at 0 (master), not 1 -- this used to skip the master channel entirely, which
        // was harmless as long as nothing else ever touched it independently of a live
        // UsbAudioManager.setVolume() call (which always included it, via its own 0..channels
        // loop). That stopped being true once UsbVolumeController.prepareForHalHandoff() started
        // forcing *every* channel, master included, to unity gain before releasing to HAL (see
        // its doc comment) -- without restoring master here too, it stayed stuck at unity after
        // every HAL->DAC switch, which UsbVolumeProvider.applyRange() then read back as "the
        // current volume", computing every subsequent adjustment from a wrong (maxed) baseline.
        // Confirmed, reproduced: "switch to DAC, press volume down once, volume jumps to max".
        if (releasedMidSequence("the volume restore")) return false
        restoreVolumeAfterRelock()

        // Last-instant safety read-back, right before this instance would otherwise unmute and
        // audio would actually reach the device: confirm the master channel's real, live
        // hardware volume -- not just what restoreVolumeAfterRelock() above believes it wrote --
        // is still within UsbDacPreferences.maxVolumePercent's cap. This is deliberately
        // defense-in-depth on top of that write-time clamp (and UsbControlWriterImpl.setVolume's
        // own), not a replacement for it -- it exists to catch a SET_CUR that silently failed on
        // the wire (this function never re-reads after writing) or any future write path that
        // forgets to clamp, since getting this wrong means genuinely loud, unexpected audio
        // reaching whatever's plugged into the DAC. Checking channel 0 (master) alone mirrors
        // this same function's and UsbDacActivatorImpl.activate()'s own precedent for why master
        // specifically matters here (an independent gain stage separate from the per-channel
        // ones). Stays muted and aborts activation entirely rather than ever let this through.
        for (channel in session.topology.volumeChannels) {
            val volume = UsbAudioController.getVolume(session, channel) ?: continue
            val limits = UsbAudioController.volumeLimits(session, channel) ?: continue
            val cap = limits.target(limits.max, usbSettings.maxVolumePercent)
            if (volume > cap) throw UsbVolumeSafetyException("USB volume on channel $channel ($volume) exceeds cap $cap")
        }

        // Only unmute now that the clock is confirmed (or assumed, if unreadable) locked, and the
        // volume reapply above has had a settled device to work with -- see the setMute(true)
        // call in activateAndStream() for why this has to bracket the whole relock sequence
        // rather than just being corrected once, after the fact. The stream is still carrying
        // pre-roll silence here, so the device is unmuted onto silence; onSettleFinished() lets
        // the track in afterwards, faded in (#127).
        if (releasedMidSequence("unmuting")) return false
        val unmute = UsbAudioController.setMute(session, muted = false)
        if (session.isAtx001) {
            val muted = UsbAudioController.getMute(session)
            L.i("ATX001 after relock: alt=${format.alternateSetting} unmute=$unmute muteReadback=$muted")
            if (muted == true) {
                if (releasedMidSequence("retry unmute")) return false
                UsbAudioController.setMute(session, muted = false)
                val retryMuted = UsbAudioController.getMute(session)
                L.i("ATX001 unmute retry: muteReadback=$retryMuted")
                if (retryMuted == true) return false
            }
        }

        hasConfiguredHardware = true
        return true
    }

    /**
     * Waits until the first [UsbIsoStreamEngine.numUrbs] URBs of pre-roll have completed, so the
     * device is unmuted onto a stream that's really running (#127). Gives up quietly after
     * [UsbAudioTuning.STREAM_ESTABLISH_TIMEOUT_MS], or straight away if the stream has already
     * stopped (a pause landed); [isStalled] covers a stream that never got going.
     */
    private fun awaitStreamEstablished() {
        val deadline = System.currentTimeMillis() + UsbAudioTuning.STREAM_ESTABLISH_TIMEOUT_MS
        while (streamEngine.streaming && streamEngine.urbsReaped < streamEngine.numUrbs) {
            if (System.currentTimeMillis() >= deadline) {
                L.w(
                    "UsbAudioOutput: pre-roll stream not established after " +
                        "${UsbAudioTuning.STREAM_ESTABLISH_TIMEOUT_MS}ms")
                return
            }
            Thread.sleep(STREAM_ESTABLISH_POLL_MS)
        }
    }

    /** Restore the last verified hardware level for each declared control after a clock change. */
    internal fun restoreVolumeAfterRelock() {
        for (channel in session.topology.volumeChannels) {
            UsbAudioController.adjustVolume(session, channel, usbSettings.verifiedVolume(session.volumeKey, channel),
                usbSettings.maxVolumePercent, "post-clock-change")
        }
    }

    /**
     * Either this is a fresh instance's very first play() (activated starts false -- see the
     * comment where init{} used to be), or pause() released the claim (or activateAndStream()
     * failed outright last time) -- either way redo the whole clock/mute dance from scratch
     * rather than just starting the thread, since the hardware clock/mute state can't be assumed
     * to be already correct.
     *
     * Runs that dance ([activateAndStream]) on [activationExecutor] rather than inline, so this
     * call returns immediately instead of blocking the caller (ExoPlayer's playback thread) for
     * however long a genuine relock takes -- observed on real hardware as 1.6-2.9s once #28's fix
     * made that relock actually happen whenever it's needed, instead of being silently (and
     * incorrectly) skipped. [paused] still flips synchronously so [write] starts buffering
     * immediately either way.
     *
     * The background task re-checks [paused] (and [released]) right before it would actually
     * start the stream thread, not just at the point [play] was first called -- a [pause] (or
     * [release]) landing anywhere during the relock is otherwise silently overwritten the moment
     * the relock finishes, audibly starting playback again after the caller already stopped it.
     * When that re-check fails, this hands back whatever it just (re)claimed instead of leaving
     * the interface claimed and the hardware configured for a stream that's never going to run.
     * Rapid play/pause/play toggling during a single relock is safe without any explicit
     * cancellation: the `!activating` guard below means at most one task is ever in flight, and
     * that task's own re-check always reflects whichever call was most recent by the time it
     * finishes.
     */
    override fun play() {
        L.i("UsbAudioOutput: play()")
        val startAttempt =
            synchronized(activationLock) {
                cancelIdleTeardownLocked()
                paused = false
                if (released) {
                    false
                } else if (activated && streamEngine.streaming) {
                    L.i(
                        "UsbAudioOutput: play() -- reusing live USB stream " +
                            "(buffered=${ringBuffer.availableToRead()} framesWritten=$framesWritten " +
                            "framesOutput=${streamEngine.framesOutput})")
                    false
                } else {
                    (!activated && !activating).also {
                        if (it) {
                            activationFailed = false
                            activating = true
                        }
                    }
                }
            }
        if (startAttempt) activationExecutor.execute { runActivationAttempt() }
    }

    /** One background activation attempt, started by [play] -- see its doc comment. */
    private fun runActivationAttempt() {
        var hardwareReady = false
        noteStreamStart("attempt")
        usbAudioManager.beginClaimAttempt()
        try {
            val result = activateAndStream()
            hardwareReady = result == ActivationResult.READY
            val needsSettle = result == ActivationResult.NEEDS_SETTLE
            val started =
                onActivationAttemptFinished(result == ActivationResult.READY || needsSettle, holdSilence = needsSettle)
            if (!started) {
                when {
                    released || result == ActivationResult.RELEASED -> noteStreamStart("skipped", "output-released")
                    paused && !needsSettle -> noteStreamStart("skipped", "paused")
                    else -> {
                        activationFailed = true
                        noteStreamStart("failed", if (result == ActivationResult.FAILED) "hardware-activation" else "stream-open")
                    }
                }
            } else if (!needsSettle) {
                noteStreamStart("started")
            }
            if (needsSettle && started) {
                val settled =
                    try {
                        settleWhileStreaming()
                    } catch (e: UsbVolumeSafetyException) {
                        L.e("UsbAudioOutput: aborting activation -- ${e.message}")
                        usbAudioManager.reportVolumeSafetyViolation()
                        false
                    }
                hardwareReady = settled
                if (settled) {
                    noteStreamStart("started")
                } else if (released) {
                    noteStreamStart("skipped", "output-released")
                } else {
                    activationFailed = true
                    noteStreamStart("failed", "settle-incomplete")
                }
                onSettleFinished(settled)
            }
        } finally {
            usbAudioManager.endClaimAttempt()
            val playArrivedLate =
                synchronized(activationLock) {
                    activating = false
                    hardwareReady && !activationFailed && !paused && !activated && !released
                }
            if (playArrivedLate) {
                L.i("UsbAudioOutput: play() arrived as the activation finished -- activating again")
                play()
            }
        }
    }

    private fun noteStreamStart(status: String, reason: String = "") {
        val attemptId = session.diagnosticAttemptId ?: return
        io.github.huleixin.tingyu.diagnostics.DiagnosticLog.event(
            "audio", if (status == "failed") "warn" else "info", "usb-output-play-$status",
            org.json.JSONObject().put("status", status).put("reason", reason).put("attemptId", attemptId)
                .put("vid", session.device.vendorId).put("pid", session.device.productId)
                .put("rateHz", sampleRateHz).put("bitDepth", format.bitResolution))
    }

    internal fun onActivationAttemptFinished(succeeded: Boolean, holdSilence: Boolean = false): Boolean {
        if (!succeeded) {
            L.w("UsbAudioOutput: failed to resume streaming -- isStalled() will reflect this")
            return false
        }
        return synchronized(activationLock) {
            // Even when a transient buffering pause landed mid-relock, keep holdSilence settle going so
            // clock polling, volume restore, and unmuting onto digital silence finish instead of
            // discarding the relock and repeating 600ms settle on the next play().
            val stillWanted = !released && (!paused || holdSilence)
            var streamStarted = false
            when {
                stillWanted -> streamStarted = startStreamLocked(holdSilence)
                released -> L.i("UsbAudioOutput: activation finished after release -- retaining claim for provider hand-back")
                !usbSettings.manualReleaseControl -> usbAudioManager.releaseClaim()
            }
            stillWanted && streamStarted
        }
    }

    internal fun onSettleFinished(settled: Boolean) {
        synchronized(activationLock) {
            when {
                settled && activated -> {
                    streamEngine.openSilenceGate()
                    if (paused && !released) {
                        val delay =
                            if (usbAudioManager.isTransientBufferingPause()) {
                                UsbAudioTuning.TRANSIENT_BUFFERING_TEARDOWN_MS
                            } else {
                                idlePauseTeardownMs
                            }
                        scheduleIdleTeardownLocked(delay)
                    }
                }
                settled && !paused && !released -> startStreamLocked(holdSilence = false)
                !settled && activated -> {
                    L.w("UsbAudioOutput: settling after the clock change failed -- stopping the pre-roll stream")
                    teardownStreamLocked(releaseClaim = false, reason = "settle_failed")
                }
            }
        }
    }

    /** Starts the stream and marks this instance active. Caller holds [activationLock]. */
    private fun startStreamLocked(holdSilence: Boolean): Boolean {
        if (!startStreamingThread(holdSilence)) {
            L.w("UsbAudioOutput: startStreamingThread failed (holdSilence=$holdSilence)")
            io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                "usb_output",
                "ERROR",
                "UsbAudioOutput failed to open native stream",
                mapOf("sampleRateHz" to sampleRateHz, "holdSilence" to holdSilence),
            )
            activated = false
            return false
        }
        activated = true
        usbAudioManager.notifyStreamingStarted()
        usbAudioManager.setDirectPlaybackActive(true)
        return true
    }

    private fun cancelIdleTeardownLocked() {
        idleTeardownToken++
        idleTeardownTask?.cancel(false)
        idleTeardownTask = null
    }

    private fun scheduleIdleTeardownLocked(delayMs: Long) {
        cancelIdleTeardownLocked()
        if (delayMs <= 0L) {
            performIdlePauseTeardown(idleTeardownToken)
            return
        }
        val token = idleTeardownToken
        if (idleTeardownExecutor.isShutdown) return
        idleTeardownTask =
            idleTeardownExecutor.schedule(
                { performIdlePauseTeardown(token) },
                delayMs,
                TimeUnit.MILLISECONDS,
            )
    }

    private fun teardownStreamLocked(releaseClaim: Boolean, reason: String) {
        cancelIdleTeardownLocked()
        stopStreamingThread()
        if (activated) {
            activated = false
            usbAudioManager.notifyStreamingStopped()
            usbAudioManager.setDirectPlaybackActive(false)
            if (releaseClaim && !usbSettings.manualReleaseControl) {
                usbAudioManager.releaseClaim()
            }
            L.i("UsbAudioOutput: stream torn down ($reason, releaseClaim=$releaseClaim)")
        }
    }

    private fun performIdlePauseTeardown(token: Long) {
        synchronized(activationLock) {
            if (token != idleTeardownToken || !paused || released || !activated) return
            io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                category = "usb_pause",
                level = "INFO",
                message = "UsbAudioOutput idle pause timeout -> releasing warm stream",
                fields = mapOf(
                    "callerSource" to usbAudioManager.currentPauseCallerSource(),
                    "transientBuffering" to usbAudioManager.isTransientBufferingPause(),
                    "bufferedBytes" to ringBuffer.availableToRead(),
                    "framesWritten" to framesWritten,
                    "framesOutput" to streamEngine.framesOutput,
                    "urbsSubmitted" to streamEngine.currentUrbsSubmitted,
                    "urbsReaped" to streamEngine.urbsReaped,
                    "underrunCount" to streamEngine.currentUnderrunCount,
                ),
            )
            teardownStreamLocked(releaseClaim = true, reason = "idle_pause_timeout")
        }
    }

    internal fun hasPendingIdleTeardownForTest(): Boolean =
        synchronized(activationLock) { idleTeardownTask != null }

    internal fun triggerIdleTeardownForTest() {
        val token = synchronized(activationLock) { idleTeardownToken }
        performIdlePauseTeardown(token)
    }

    internal fun diagnosticCounters(): Map<String, Any?> = mapOf(
        "activated" to activated,
        "paused" to paused,
        "streaming" to streamEngine.streaming,
        "hasConfiguredHardware" to hasConfiguredHardware,
        "bufferedBytes" to ringBuffer.availableToRead(),
        "capacityBytes" to (ringBuffer.availableToRead() + ringBuffer.availableToWrite()),
        "framesWritten" to framesWritten,
        "framesOutput" to streamEngine.framesOutput,
        "urbsSubmitted" to streamEngine.currentUrbsSubmitted,
        "urbsReaped" to streamEngine.urbsReaped,
        "underrunCount" to streamEngine.currentUnderrunCount,
        "sampleRateHz" to sampleRateHz,
        "alt" to format.alternateSetting,
    )

    override fun pause() {
        val transientBuffering = usbAudioManager.isTransientBufferingPause()
        val callerSource = usbAudioManager.currentPauseCallerSource()
        L.i(
            "UsbAudioOutput: pause() caller=$callerSource transientBuffering=$transientBuffering " +
                "buffered=${ringBuffer.availableToRead()} framesWritten=$framesWritten " +
                "framesOutput=${streamEngine.framesOutput}")
        io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
            category = "usb_pause",
            level = "INFO",
            message = "UsbAudioOutput.pause() silence-hold (caller=$callerSource transient=$transientBuffering)",
            fields = mapOf(
                "callerSource" to callerSource,
                "transientBuffering" to transientBuffering,
                "activated" to activated,
                "streaming" to streamEngine.streaming,
                "hasConfiguredHardware" to hasConfiguredHardware,
                "bufferedBytes" to ringBuffer.availableToRead(),
                "framesWritten" to framesWritten,
                "framesOutput" to streamEngine.framesOutput,
                "urbsSubmitted" to streamEngine.currentUrbsSubmitted,
                "urbsReaped" to streamEngine.urbsReaped,
                "underrunCount" to streamEngine.currentUnderrunCount,
                "sampleRateHz" to sampleRateHz,
                "alt" to format.alternateSetting,
            ),
        )
        paused = true
        synchronized(activationLock) {
            if (activated && !released) {
                val teardownDelay =
                    if (transientBuffering) {
                        UsbAudioTuning.TRANSIENT_BUFFERING_TEARDOWN_MS
                    } else {
                        idlePauseTeardownMs
                    }
                scheduleIdleTeardownLocked(teardownDelay)
            }
        }
    }

    /**
     * [ringBuffer] (and therefore the native layer feeding the device) only ever holds the
     * target device format's own real integer PCM -- [format]'s `subslotSize` bytes per sample,
     * signed little-endian. For most tracks ExoPlayer's decoder already produces exactly that,
     * so this is a plain byte copy ([InputConversion.NONE] below, unchanged from before float
     * input existed).
     *
     * [InputConversion.FLOAT_TO_INT]: [buffer] instead holds 32-bit float PCM (one 4-byte float
     * per channel sample, nominal range -1.0..1.0, native byte order) -- how wide (>16-bit)
     * content reached this class before `media#6` let a provider accept a literal wide-integer
     * encoding directly: `DefaultAudioSink.configure()` used to unconditionally convert any raw
     * PCM input wider than 16-bit to float before an `AudioOutputProvider` ever saw it, since it
     * never asked the provider first whether it could take the real encoding as-is.
     * `FfmpegAudioDecoder.OUTPUT_MODE_NATIVE_INTEGER` decodes a >16-bit source to exact integer
     * PCM internally so no earlier, *unnecessary* float round-trip happens for a merely-16-bit
     * source -- but once the real source genuinely is wider than 16 bits, this one float stage
     * (ExoPlayer's own standard, exact int32<->float32 conversion) is unavoidable on a device
     * with no direct-wide-integer bypass available, and is a lossless round-trip for real
     * ≤24-bit content either way (float32's mantissa has enough bits to represent it exactly).
     * This is the one place that ever has to convert it back: each float sample is scaled to
     * [format]'s real full-scale integer range and packed down to its actual `subslotSize`, so
     * what lands in [ringBuffer] -- and therefore what the native streaming thread submits -- is
     * genuine integer PCM at the device's own bit depth either way, never raw float bytes.
     *
     * [InputConversion.DROP_PADDING_BYTE]: [buffer] holds real, [format]-native-depth content
     * left-shift-padded into a wider 4-byte container (see the enum's own doc comment) -- dropping
     * the bottom (least-significant, zero) byte of each 4-byte little-endian sample is an exact,
     * lossless recovery of the real value, no scaling or rounding needed, unlike the float path
     * above (#67).
     *
     * Converts (and attempts to buffer) everything [buffer] currently offers in one call rather
     * than clamping up front to how much room [ringBuffer] actually has -- simpler, and this
     * runs on the player's own thread well below the native streaming thread's real-time
     * deadlines, so the extra scratch-buffer work on an occasional over-sized conversion is not
     * time-critical the way anything on that other thread is. [ringBuffer.write] itself still
     * only accepts as much as fits, exactly like the plain integer path below; what doesn't fit
     * stays unconsumed in [buffer] (via the position math below) for DefaultAudioSink to retry
     * on its next call, the same backpressure contract [write] already has for integer input.
     */
    override fun write(buffer: ByteBuffer, encodedAccessUnitCount: Int, presentationTimeUs: Long): Boolean {
        if (activationFailed) throw AudioOutput.WriteException(android.media.AudioTrack.ERROR_DEAD_OBJECT, true)
        // Keep the decoder's buffer available for system fallback until the new USB stream
        // is ready. The DAC's clock-settle pre-roll submits its own silence.
        if (activating && !paused) return false
        val pos = buffer.position()
        val limit = buffer.limit()
        val rem = limit - pos
        if (rem == 0) return true
        when (inputConversion) {
            InputConversion.NONE -> {
                if (rem < bytesPerFrame) {
                    io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                        category = "pcm_buffer",
                        level = "ERROR",
                        message = "UsbAudioOutput rejected sub-frame NONE buffer ($rem < $bytesPerFrame)",
                        fields = mapOf(
                            "conversion" to inputConversion.name,
                            "pos" to pos,
                            "limit" to limit,
                            "remaining" to rem,
                            "bytesPerFrame" to bytesPerFrame,
                            "channels" to channels,
                            "sampleRateHz" to sampleRateHz,
                        ),
                    )
                    throw AudioOutput.WriteException(android.media.AudioTrack.ERROR_BAD_VALUE, false)
                }
                val written = ringBuffer.write(buffer, bytesPerFrame)
                framesWritten += written / bytesPerFrame
                val remAfter = buffer.remaining()
                if (remAfter in 1 until bytesPerFrame && (rem % bytesPerFrame != 0)) {
                    io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                        category = "pcm_buffer",
                        level = "ERROR",
                        message = "UsbAudioOutput unaligned trailing NONE bytes ($remAfter / frameSize=$bytesPerFrame)",
                        fields = mapOf(
                            "conversion" to inputConversion.name,
                            "posBefore" to pos,
                            "remBefore" to rem,
                            "remAfter" to remAfter,
                            "bytesPerFrame" to bytesPerFrame,
                            "channels" to channels,
                            "sampleRateHz" to sampleRateHz,
                        ),
                    )
                    throw AudioOutput.WriteException(android.media.AudioTrack.ERROR_BAD_VALUE, false)
                }
                return !buffer.hasRemaining()
            }
            InputConversion.FLOAT_TO_INT -> {
                val subslot = format.subslotSize
                val maxValue = (1L shl (subslot * 8 - 1)) - 1
                val minValue = -(1L shl (subslot * 8 - 1))
                return writeConvertedSamples(buffer, inputSampleBytes = 4, outSubslot = subslot) { srcOff, outOff ->
                    val raw = buffer.getFloat(srcOff)
                    val sample = (raw * (maxValue + 1)).toLong().coerceIn(minValue, maxValue)
                    for (b in 0 until subslot) {
                        conversionBuffer[outOff + b] = ((sample shr (8 * b)) and 0xFF).toByte()
                    }
                }
            }
            InputConversion.DROP_PADDING_BYTE -> {
                val subslot = format.subslotSize
                val padding = 4 - subslot
                return writeConvertedSamples(buffer, inputSampleBytes = 4, outSubslot = subslot) { srcOff, outOff ->
                    for (b in 0 until subslot) {
                        conversionBuffer[outOff + b] = buffer.get(srcOff + padding + b)
                    }
                }
            }
            InputConversion.PACK_16_TO_24 -> {
                return writeConvertedSamples(buffer, inputSampleBytes = 2, outSubslot = 3) { srcOff, outOff ->
                    conversionBuffer[outOff] = 0
                    conversionBuffer[outOff + 1] = buffer.get(srcOff)
                    conversionBuffer[outOff + 2] = buffer.get(srcOff + 1)
                }
            }
            InputConversion.PACK_24_TO_32 -> {
                val subslot = format.subslotSize // 4
                return writeConvertedSamples(buffer, inputSampleBytes = 3, outSubslot = subslot) { srcOff, outOff ->
                    conversionBuffer[outOff] = 0
                    conversionBuffer[outOff + 1] = buffer.get(srcOff)
                    conversionBuffer[outOff + 2] = buffer.get(srcOff + 1)
                    conversionBuffer[outOff + 3] = buffer.get(srcOff + 2)
                }
            }
        }
    }

    private inline fun writeConvertedSamples(
        buffer: ByteBuffer,
        inputSampleBytes: Int,
        outSubslot: Int,
        writeSample: (srcOffset: Int, outOffset: Int) -> Unit,
    ): Boolean {
        val pos = buffer.position()
        val limit = buffer.limit()
        val rem = limit - pos
        val inputFrameBytes = inputSampleBytes * channels
        if (rem < inputFrameBytes) {
            io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                category = "pcm_buffer",
                level = "ERROR",
                message = "UsbAudioOutput rejected sub-frame ${inputConversion.name} buffer ($rem < $inputFrameBytes)",
                fields = mapOf(
                    "conversion" to inputConversion.name,
                    "pos" to pos,
                    "limit" to limit,
                    "remaining" to rem,
                    "inputFrameBytes" to inputFrameBytes,
                    "channels" to channels,
                    "sampleRateHz" to sampleRateHz,
                ),
            )
            throw AudioOutput.WriteException(android.media.AudioTrack.ERROR_BAD_VALUE, false)
        }
        val availableFrames = rem / inputFrameBytes
        val availableSamples = availableFrames * channels
        if (availableFrames == 0) return true

        val neededBytes = availableSamples * outSubslot
        if (conversionBuffer.size < neededBytes) {
            conversionBuffer = ByteArray(neededBytes)
        }

        var outIdx = 0
        for (i in 0 until availableSamples) {
            writeSample(pos + i * inputSampleBytes, outIdx)
            outIdx += outSubslot
        }

        val writtenBytes = ringBuffer.write(ByteBuffer.wrap(conversionBuffer, 0, neededBytes), bytesPerFrame)
        val consumedFrames = writtenBytes / bytesPerFrame
        buffer.position(pos + consumedFrames * inputFrameBytes)
        framesWritten += consumedFrames
        if (consumedFrames == availableFrames && (rem % inputFrameBytes != 0)) {
            io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                category = "pcm_buffer",
                level = "ERROR",
                message = "UsbAudioOutput unaligned trailing ${inputConversion.name} bytes (${buffer.remaining()})",
                fields = mapOf(
                    "conversion" to inputConversion.name,
                    "posBefore" to pos,
                    "remBefore" to rem,
                    "remAfter" to buffer.remaining(),
                    "inputFrameBytes" to inputFrameBytes,
                    "channels" to channels,
                    "sampleRateHz" to sampleRateHz,
                ),
            )
            throw AudioOutput.WriteException(android.media.AudioTrack.ERROR_BAD_VALUE, false)
        }
        return consumedFrames == availableFrames
    }

    override fun flush() {
        L.i("UsbAudioOutput: flush()")
        io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
            category = "usb_flush",
            level = "INFO",
            message = "UsbAudioOutput.flush()",
            fields = mapOf(
                "bufferedBefore" to ringBuffer.availableToRead(),
                "framesWrittenBefore" to framesWritten,
                "framesOutputBefore" to streamEngine.framesOutput,
                "sampleRateHz" to sampleRateHz,
                "alt" to format.alternateSetting,
            ),
        )
        ringBuffer.clear()
        framesWritten = 0L
        streamEngine.resetPosition()
    }

    override fun stop() {
        L.i("UsbAudioOutput: stop(), ${ringBuffer.availableToRead()} bytes still buffered")
    }

    override fun release() {
        released = true
        synchronized(activationLock) {
            teardownStreamLocked(releaseClaim = false, reason = "release")
            L.i("UsbAudioOutput: release() -- retaining USB claim for the next track")
        }
        idleTeardownExecutor.shutdown()
        activationExecutor.shutdown()
    }

    override fun setVolume(volume: Float) {
        // Intentionally a no-op. This is DefaultAudioSink re-applying ExoPlayer's own internal
        // Player.volume on essentially every reconfigure (track change, clock change, etc.) -- a
        // host app that never actually changes that from its default of 1.0 (unity) used to see
        // this fire on every single reconfigure with the same fixed value, silently overriding
        // whatever hardware volume the user had actually set via UsbAudioController.setVolume /
        // UsbAudioManager.setVolume (see UsbAudioOutput's constructor for the activation-time
        // equivalent of this same problem). Now that real hardware volume control exists, this
        // call has no remaining purpose and would only still exist to fight with it.
        L.i("UsbAudioOutput: setVolume($volume) ignored -- hardware volume is user-controlled")
    }

    override fun isOffloadedPlayback(): Boolean = false

    override fun getAudioSessionId(): Int = C.AUDIO_SESSION_ID_UNSET

    /**
     * A USB output is defined by the device-side negotiated format, not by upstream Media3
     * metadata. Two consecutive tracks can carry different `Format` instances (different codec
     * private data/timestamps) while resolving to exactly the same alt-setting, PCM encoding,
     * sample rate and channel layout. Rebuilding in that case would needlessly surrender the
     * interface and relock the DAC, so compare the real UAC-visible fields only.
     */
    override fun canReuseAudioOutput(
        currentOutputConfig: AudioOutputProvider.OutputConfig,
        newFormatConfig: AudioOutputProvider.FormatConfig,
        newOutputConfig: AudioOutputProvider.OutputConfig,
    ): Boolean =
        currentOutputConfig.encoding == newOutputConfig.encoding &&
            currentOutputConfig.sampleRate == newOutputConfig.sampleRate &&
            currentOutputConfig.channelMask == newOutputConfig.channelMask

    override fun getSampleRate(): Int = sampleRateHz

    override fun getBufferSizeInFrames(): Long =
        ((ringBuffer.availableToWrite() + ringBuffer.availableToRead()) / bytesPerFrame).toLong()

    // [streamEngine.framesOutput] is frames actually handed to the device via a paced, submitted
    // URB -- i.e. audibly played, not just sitting in [ringBuffer] -- and MUST be what's reported
    // here, not [framesWritten]: DefaultAudioSink.hasAudioOutputPendingData() compares its own
    // written-frame count against audioOutput.getPositionUs() to decide whether there's still
    // unplayed data. Reporting framesWritten there made that comparison always ~equal, so
    // hasPendingData() was false (and isEnded() true) up to UsbAudioTuning.RING_BUFFER_MS early --
    // DefaultAudioSink believed playout had already finished while up to 5s of real audio was
    // still draining out of the ring buffer, and permanently stopped calling write() as a result.
    // Confirmed via instrumentation: write() call count froze completely (not just slowed) the
    // moment this desync crossed zero.
    override fun getPositionUs(): Long = streamEngine.framesOutput * 1_000_000L / sampleRateHz

    override fun getPlaybackParameters(): PlaybackParameters = PlaybackParameters.DEFAULT

    override fun setPlaybackParameters(playbackParams: PlaybackParameters) {
        // Direct USB output can't resample/pitch-shift on the fly -- nothing to do, the sink
        // already reports PlaybackParameters.DEFAULT back regardless of what's requested.
    }

    /**
     * Whether our own write-side infrastructure has genuinely stopped, not just hit normal
     * ring-buffer backpressure (which resolves on its own as the streaming thread keeps draining
     * at its paced rate). [DefaultAudioSink][androidx.media3.exoplayer.audio.DefaultAudioSink]'s
     * `handleBuffer()` calls this specifically when [write] would otherwise report "buffer full"
     * forever, and self-recovers (flushes) if so -- exactly the safeguard the old hand-rolled
     * sink implementation here never had, which left a genuinely stuck ring buffer with no way
     * back short of the user manually skipping the track.
     */
    override fun isStalled(): Boolean {
        if (released) return true
        // play() just handed activateAndStream() off to activationExecutor and hasn't heard back
        // yet -- this is no longer the instantaneous window it used to be when play() ran that
        // dance inline (a genuine relock takes 1.6-2.9s on real hardware), so it has to be
        // excluded here explicitly rather than relying on the check below never having time to
        // see it. If activation goes on to fail, activating clears with activated still false,
        // and the check below catches it on the very next call -- same as before.
        if (activating) return false
        // Not paused, but activateAndStream() never got the claim/clock lock back (or native
        // stream thread stopped/never opened) -- nothing will ever drain ringBuffer in this state.
        if (!paused && (!activated || !streamEngine.streaming)) return true
        return streamEngine.streaming &&
            (System.currentTimeMillis() - streamEngine.lastUrbSubmittedAtMs) > UsbAudioTuning.STALL_THRESHOLD_MS
    }

    override fun addListener(listener: AudioOutput.Listener) {}

    override fun removeListener(listener: AudioOutput.Listener) {}

    override fun setOffloadDelayPadding(delayInFrames: Int, paddingInFrames: Int) {}

    override fun setOffloadEndOfStream() {}

    override fun attachAuxEffect(effectId: Int) {}

    override fun setAuxEffectSendLevel(level: Float) {}

    override fun setPreferredDevice(preferredDevice: AudioDeviceInfo?) {}

    /** See [UsbIsoStreamEngine.start] -- the native handle lifetime/URB loop/position tracking live there (#73). */
    private fun startStreamingThread(holdSilence: Boolean = false) = streamEngine.start(holdSilence)

    /** See [UsbIsoStreamEngine.stop] -- the native handle lifetime/URB loop/position tracking live there (#73). */
    private fun stopStreamingThread() = streamEngine.stop()

    /**
     * The engine's fatal-error callback. Runs on the streaming thread itself, which can't stop the
     * engine (that joins this very thread) -- and the session must not be torn down until the
     * engine has: deactivating closes the connection's fd while the native streams are still
     * open, and a stop() after that ran DISCARDURB and the close drain against whatever connection
     * got that fd number next, stealing its completions (#145). So this only hands off.
     */
    private fun onStreamFatalError() {
        Thread(::tearDownAfterFatalError, "usbdac-fatal-teardown")
            .apply {
                isDaemon = true
                start()
            }
    }

    /**
     * Stops and closes the engine, retires this instance -- its session is about to be
     * deactivated, so it can never stream again, and a running activation must not restart the
     * stream -- and only then has [UsbAudioManager.notifyStreamFatalError] tear the session down.
     */
    private fun tearDownAfterFatalError() {
        synchronized(activationLock) {
            released = true
            teardownStreamLocked(releaseClaim = false, reason = "fatal_error")
        }
        idleTeardownExecutor.shutdown()
        activationExecutor.shutdown()
        usbAudioManager.notifyStreamFatalError(session)
    }

    /**
     * Whether [thread] is still running after [stopStreamingThread]'s join -- i.e.
     * [UsbNative.cancelIso] failed to unblock it within
     * [UsbAudioTuning.STREAM_THREAD_JOIN_TIMEOUT_MS]. `internal`, not `private`, purely so a test
     * can drive this one decision directly without needing to reference [UsbNative] at all (see
     * [UsbAudioTuning.STREAM_THREAD_JOIN_TIMEOUT_MS]'s doc comment for why this must gate whether
     * [stopStreamingThread] is allowed to free the native stream).
     *
     * Kept here, not forwarded to [UsbIsoStreamEngine]'s own identical private check, so this
     * existing test seam (see [org.ostrichbat2k.usbdac.streaming.UsbAudioOutputVolumeRestoreTest])
     * keeps working exactly as it did before #73's extraction -- this function was never actually
     * part of what moved.
     */
    internal fun isStreamThreadStuck(thread: Thread?): Boolean = thread?.isAlive == true
}
