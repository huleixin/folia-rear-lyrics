/*
 * Copyright (c) 2026 libusbdac Project
 * UsbIsoStreamEngine.kt is part of libusbdac.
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

import io.github.huleixin.tingyu.diagnostics.DiagnosticLog
import java.util.UUID
import java.util.concurrent.atomic.AtomicInteger
import org.json.JSONObject
import org.ostrichbat2k.usbdac.UsbAudioTuning
import org.ostrichbat2k.usbdac.protocol.SyncType
import org.ostrichbat2k.usbdac.protocol.UacStreamFormat
import org.ostrichbat2k.usbdac.protocol.UsbAudioSession
import org.ostrichbat2k.usbdac.diagnostics.UsbLog as L

/**
 * Owns the native isochronous handle(s), the URB submit/reap loop (main OUT stream plus the
 * optional feedback IN stream, #25, both reaped by one thread -- see [start]), and
 * frames-submitted/frames-completed position accounting
 * -- pulled out of [UsbAudioOutput] (#73) so this, the one part of the library every serious
 * concurrency/correctness bug from two independent reviews has lived in (#68, #59, #60, #70,
 * #71), is reachable by a test at all: [UsbAudioOutput] itself still can't be driven through
 * [UsbAudioOutput.play]'s real streaming path in a plain JVM test (that still goes through the
 * real [UsbNative] object, whose `init {}` throws `UnsatisfiedLinkError` outside a real device
 * process), but this class takes its native calls through an injectable [nativeBridge] instead,
 * defaulting to the real adapter ([UsbNativeBridgeImpl]) -- the same seam pattern
 * `UsbAudioManagerImpl`'s own `dacActivator`/`deviceDiscovery` already use.
 *
 * Pure indirection relative to the code this was extracted from: no argument order, timing, or
 * calling convention on any real native call changed. [paused] and [reportPipelineStats] are
 * read/called live (not captured once), exactly matching the original closures' own behavior --
 * [paused] in particular still has to reflect [UsbAudioOutput]'s own `@Volatile` flag at the
 * instant each URB is built, not a value frozen when this engine was constructed.
 */
internal class UsbIsoStreamEngine(
    private val session: UsbAudioSession? = null,
    private val format: UacStreamFormat,
    private val channels: Int,
    private val sampleRateHz: Int,
    private val ringBuffer: PcmRingBuffer,
    private val paused: () -> Boolean,
    private val reportPipelineStats: (UsbPipelineStats?) -> Unit,
    private val nativeBridge: UsbNativeBridge = UsbNativeBridgeImpl,
    // Called exactly once, from the streaming thread, the instant it discovers the device is gone
    // (REAP_ERROR_FATAL) -- strictly earlier than any caller's own isStalled() polling could
    // notice. Not called for a lost feedback URB (see FeedbackStream: that only means lost rate
    // correction, not device loss) -- see UsbAudioManager.notifyStreamFatalError's own doc
    // comment for what a caller does with this.
    private val onFatalStreamError: () -> Unit = {},
    // See UrbQueueShape; the default everywhere but the #123 queue-depth experiment.
    private val urbQueue: UrbQueueShape = UrbQueueShape.DEFAULT,
    // Called once, from the streaming thread, when an Asynchronous device's feedback keeps
    // decoding to a different standard rate than the one requested (#124) -- see
    // FeedbackRateCrossCheck. Detection only.
    private val onFeedbackRateMismatch: (requestedHz: Int, observedHz: Int) -> Unit = { _, _ -> },
    private val fileDescriptorOverride: Int = -1,
) {
    /** URBs kept in flight. */
    val numUrbs: Int get() = urbQueue.numUrbs

    private companion object {
        const val NANOS_PER_MICRO = 1000L
        // factor(i) = 1.0 - (i+1)/UsbAudioTuning.UNDERRUN_FADE_FRAMES for the common case where a short read's
        // fade window is the full UsbAudioTuning.UNDERRUN_FADE_FRAMES (true whenever the read has at least that
        // many real frames in it, the overwhelming majority of underruns) -- computed once here
        // rather than with a floating-point division per frame per channel on every single
        // underrun on the real-time native streaming thread. Only the rare case where the read
        // itself is shorter than UsbAudioTuning.UNDERRUN_FADE_FRAMES still computes its own (necessarily
        // differently-shaped) factors on the fly -- see fadeTailToSilence.
        val UNDERRUN_FADE_FACTORS = DoubleArray(UsbAudioTuning.UNDERRUN_FADE_FRAMES) { i ->
            1.0 - (i + 1).toDouble() / UsbAudioTuning.UNDERRUN_FADE_FRAMES
        }
    }

    private val frameBytes = channels * format.subslotSize

    private var streamThread: Thread? = null

    /**
     * One [start]..[stop] cycle. Its own flag, captured by its own thread, so a [stop]ped run can
     * never be switched back on by a later [start] -- a single shared flag did exactly that to a
     * thread [stop] had to leave stuck, which then streamed alongside the new one (#147).
     */
    private class Run(val handle: Long, val feedback: Long, val streamId: String) {
        @Volatile var active = true
        var closed = false
    }

    @Volatile private var currentRun: Run? = null

    /** Whether the current run is streaming -- false once [stop] has been called on it. */
    val streaming: Boolean
        get() = currentRun?.active == true

    @Volatile var lastUrbSubmittedAtMs: Long = 0L
        private set

    // Frames actually handed to the device via a paced, submitted URB -- i.e. audibly played --
    // see UsbAudioOutput.getPositionUs's own doc comment for why this, not framesWritten, has to
    // be what position reporting is based on. Written only by the streaming thread (#148).
    @Volatile private var creditedFrames: Long = 0L

    // Bumped by resetPosition() (a flush/seek, on the player thread); the streaming thread zeroes
    // creditedFrames itself when it sees a new value, and only credits URBs filled in the current
    // generation. Before, resetPosition() wrote framesOutput = 0 from the player thread while the
    // streaming thread did framesOutput += ..., which could lose the reset, and URBs filled before
    // the flush were still credited after it -- up to a whole queue of pre-seek audio (#148).
    private val flushGeneration = AtomicInteger(0)

    // The generation creditedFrames counts from. Written only by the streaming thread.
    @Volatile private var appliedFlushGeneration = 0

    /** Frames played since the last [resetPosition]: 0 until the streaming thread has applied it. */
    val framesOutput: Long
        get() = if (appliedFlushGeneration == flushGeneration.get()) creditedFrames else 0L

    // Feedback-clocked async support (#25) -- see UacFeedbackEndpoint's own doc comment. Stays 0
    // whenever this format isn't SyncType.ASYNC with a feedback endpoint, or when opening the
    // feedback stream itself failed; a feedback failure never affects the main fields above.
    // Reaped by the streaming thread itself, never a thread of its own (#139) -- see start().

    // Set in start() before the streaming thread starts; only that thread uses it (#124).
    private var feedbackCrossCheck: FeedbackRateCrossCheck? = null

    // Only ever read/written from the single native streaming thread -- not actually volatile for
    // cross-thread visibility, just convenient to declare alongside the other stream-lifetime state.
    private var underrunCount = 0

    // Pre-roll (#127): while true the stream carries silence and leaves the ring buffer alone,
    // exactly like pause silence, so the DAC settles with data already flowing. Set by
    // start(holdSilence = true), cleared by openSilenceGate() once the caller has the device
    // settled, unmuted and at the right volume.
    @Volatile private var silenceGate = false

    // Set by openSilenceGate(), consumed by the streaming thread: the first real audio after
    // pre-roll fades in instead of starting at full level.
    @Volatile private var fadeInPending = false

    /**
     * Main-stream URBs whose completion [UsbNativeBridge.reapIsoAny] has confirmed since [start]. A caller
     * waiting for the stream to be established (#127) watches this go past
     * [numUrbs].
     */
    @Volatile var urbsReaped: Long = 0L
        private set

    @Volatile var currentUrbsSubmitted: Long = 0L
        private set

    @Volatile var currentUnderrunCount: Int = 0
        private set

    @Volatile var currentReapErrors: Int = 0
        private set

    /** Ends the pre-roll begun by `start(holdSilence = true)`: real audio follows, faded in (#127). */
    fun openSilenceGate() {
        if (!silenceGate) return
        fadeInPending = true
        silenceGate = false
    }

    /**
     * Resets position accounting -- called from [UsbAudioOutput.flush]. Takes effect at once for
     * [framesOutput]; the streaming thread zeroes its count on its next completion (#148).
     */
    fun resetPosition() {
        flushGeneration.incrementAndGet()
    }

    /**
     * Opens the native stream(s) and starts the streaming thread. With [holdSilence] it starts in
     * pre-roll (#127): silence, not credited to position and not taken from the ring buffer,
     * until [openSilenceGate].
     *
     * The main and feedback streams share one fd (Android hands out one per device connection),
     * and the kernel keeps one completion list per fd, not per endpoint: `REAPURB` returns the
     * next finished URB whichever stream submitted it. Two threads reaping the same fd therefore
     * take each other's URBs -- the feedback thread this used to have lost main URBs from the
     * rotation, and the main loop resubmitted slots still in flight (#139). So the one streaming
     * thread reaps everything and hands each completion to the stream that owns it.
     */
    @Synchronized
    fun start(holdSilence: Boolean = false): Boolean {
        if (streaming || !previousRunCleared()) return false
        if (session?.attachIsoStream(this) == false) return false
        val streamId = UUID.randomUUID().toString()
        var mainHandle = 0L
        var feedbackHandle = 0L
        var handedToThread = false
        try {
            mainHandle = openAndStart(holdSilence, streamId) { main, feedback ->
                mainHandle = main
                feedbackHandle = feedback
            }
            handedToThread = mainHandle != 0L
            return handedToThread
        } finally {
            if (!handedToThread) {
                currentRun?.active = false
                streamThread = null
                finishStream(mainHandle, feedbackHandle)
            }
        }
    }

    private fun openAndStart(
        holdSilence: Boolean,
        streamId: String,
        onHandlesOpened: (main: Long, feedback: Long) -> Unit,
    ): Long {
        silenceGate = holdSilence
        fadeInPending = false
        urbsReaped = 0L
        currentUrbsSubmitted = 0L
        currentUnderrunCount = 0
        currentReapErrors = 0
        underrunCount = 0
        val fd = if (fileDescriptorOverride >= 0) fileDescriptorOverride else (session?.connection?.fileDescriptor ?: -1)

        // THE pacing fix: a high-speed device schedules one iso packet per 125us *microframe*,
        // not per 1ms frame -- confirmed via UsbNative.getUsbSpeed on real hardware (this FiiO
        // device negotiates high-speed). Assuming 1000 packets/sec unconditionally (true only for
        // full-speed) packed a full millisecond's worth of samples into a slot the device only
        // actually allots 125us of real playback-clock time to -- the USBDEVFS-level transfer
        // still completes with zero errors either way (the wire itself has no problem physically
        // carrying that many bytes in one microframe), but the device's own internal clock
        // consumes its receive buffer at the *real*, correct sample rate regardless of how fast
        // we hand it data, so this meant feeding it audio 8x faster than it could actually play
        // the data back -- invisible to every error counter this code has, since the corruption
        // happens inside the device's own silicon once its buffer can't absorb the overfill
        // anymore, not on the USB wire. Confirmed, reproduced: audible crackle that was worse and
        // more frequent at 96kHz than 44.1/48kHz, consistent with the *absolute* excess bytes/sec
        // being larger at a higher sample rate against the same fixed-size device buffer.
        //
        // packetsPerUrb is scaled up by the same factor as packetsPerSecond (see
        // UsbAudioTuning.BASE_PACKETS_PER_URB's doc comment) so the *real* amount of audio -- and host-controller
        // lookahead cushion -- one URB represents stays the same regardless of negotiated speed;
        // only each packet's own content size shrinks to match its true, shorter duration.
        val usbSpeed = nativeBridge.getUsbSpeed(fd)
        val speedName =
            when (usbSpeed) {
                1 -> "low"
                2 -> "full"
                3 -> "high"
                4 -> "wireless"
                5 -> "super"
                6 -> "super+"
                else -> "unknown"
            }
        val pacing = IsoPacing.forSpeed(usbSpeed, urbQueue.basePacketsPerUrb, format.bInterval)
        val packetsPerSecond = pacing.packetsPerSecond
        val packetDurationNs = pacing.packetDurationNs
        val packetsPerUrb = pacing.packetsPerUrb

        val handle =
            nativeBridge.openIsoStream(
                fd, format.endpointAddress, format.maxPacketSize, packetsPerUrb, urbQueue.numUrbs)
        if (handle == 0L) {
            L.w("UsbIsoStreamEngine: failed to open iso stream")
            io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                "usb_stream",
                "ERROR",
                "Failed to open USB iso stream (fd=$fd, ep=${format.endpointAddress})",
                mapOf(
                    "fd" to fd,
                    "endpoint" to format.endpointAddress,
                    "maxPacketSize" to format.maxPacketSize,
                    "usbSpeed" to speedName,
                    "sampleRateHz" to sampleRateHz,
                ),
            )
            streamEvent("usb-iso-open", streamId, "failed", "native-open-failed")
            return 0
        }
        onHandlesOpened(handle, 0L)
        streamEvent("usb-iso-open", streamId, "success")
        io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
            "usb_stream",
            "INFO",
            "Opened USB iso stream ${sampleRateHz}Hz alt=${format.alternateSetting} ($speedName)",
            mapOf(
                "endpoint" to format.endpointAddress,
                "maxPacketSize" to format.maxPacketSize,
                "usbSpeed" to speedName,
                "packetsPerSecond" to packetsPerSecond,
                "packetsPerUrb" to packetsPerUrb,
                "sampleRateHz" to sampleRateHz,
                "alt" to format.alternateSetting,
            ),
        )
        L.i(
            "UsbIsoStreamEngine: opened iso stream fd=$fd endpoint=${format.endpointAddress} " +
                "maxPacketSize=${format.maxPacketSize} handle=$handle usbSpeed=$speedName " +
                "bInterval=${format.bInterval} (pacing $packetsPerSecond packets/sec, " +
                "${packetDurationNs / 1000}us/packet, $packetsPerUrb packets/urb)")
        // The most one packet may ever carry. An Asynchronous device can ask for more than the
        // nominal rate through feedback (accepted up to FEEDBACK_RATE_TOLERANCE_FRACTION above
        // it), so the ceiling is that, limited to what the endpoint's wMaxPacketSize holds --
        // but never below what the nominal rate itself needs, which is what was always sent.
        val nominalMaxSamplesPerPacket = sampleRateHz / packetsPerSecond + 1
        val feedbackMaxSamplesPerPacket =
            (sampleRateHz * (1.0 + UsbAudioTuning.FEEDBACK_RATE_TOLERANCE_FRACTION) / packetsPerSecond).toInt() + 1
        val maxSamplesPerPacket =
            minOf(feedbackMaxSamplesPerPacket, format.maxPacketSize / frameBytes)
                .coerceAtLeast(nominalMaxSamplesPerPacket)
        val scheduler = IsoPacketScheduler(sampleRateHz, packetsPerSecond, maxSamplesPerPacket)

        // Reused across every call instead of allocating a fresh ByteArray/IntArray each time --
        // this runs every URB, indefinitely, for the entire stream. Confirmed, reproduced:
        // audible crackling that could start spontaneously a minute or more into otherwise-clean
        // playback, and got worse at higher data rates (96kHz) -- consistent with the garbage
        // from thousands of allocations a minute eventually triggering a GC pause long enough to
        // stall this time-critical thread past the lookahead the in-flight URBs provide, starving
        // the device's isochronous schedule. Sized for the largest packet the scheduler is
        // allowed to produce (it clamps to maxSamplesPerPacket).
        val maxBytesPerPacket = maxSamplesPerPacket * frameBytes
        val urbBuffer = ByteArray(packetsPerUrb * maxBytesPerPacket)
        val packetLengths = IntArray(packetsPerUrb)
        // What's currently loaded into each URB slot, for framesOutput to credit once reapIsoAny()
        // confirms *that* slot's URB actually completed -- not when it was merely submitted (#71).
        // Reused across this stream's whole lifetime the same way urbBuffer/packetLengths are:
        // indexed by slot, overwritten every time that slot is resubmitted.
        val slotFrames = LongArray(urbQueue.numUrbs)
        val slotCreditable = BooleanArray(urbQueue.numUrbs)
        // The flush generation each slot was filled in -- read before its audio was taken from
        // the ring buffer, so a slot is never credited to a generation older than its data (#148).
        val slotGeneration = IntArray(urbQueue.numUrbs)

        fun rampFrames(buf: ByteArray, readBytes: Int, fadingIn: Boolean) {
            val subslot = format.subslotSize
            val totalFrames = readBytes / frameBytes
            val fadeFrames = minOf(UsbAudioTuning.UNDERRUN_FADE_FRAMES, totalFrames)
            if (fadeFrames <= 0) return
            val signBit = 1L shl (subslot * 8 - 1)
            val maxValue = signBit - 1
            val minValue = -signBit
            for (i in 0 until fadeFrames) {
                // Fading out: the last fadeFrames frames, down to 0. Fading in: the first
                // fadeFrames frames, (i+1)/fadeFrames up to full level.
                val frameIndex = if (fadingIn) i else totalFrames - fadeFrames + i
                // Reaches exactly 0 at the last faded frame, right where the zero-padded region
                // -- already silent -- begins, so the two halves meet smoothly instead of at a
                // sudden edge. Uses the precomputed table whenever fadeFrames is the usual full
                // UsbAudioTuning.UNDERRUN_FADE_FRAMES window; only the rare shorter-read case (fadeFrames <
                // UsbAudioTuning.UNDERRUN_FADE_FRAMES) still divides on the fly, since that shape isn't in the
                // table.
                val fadeOutFactor =
                    if (fadeFrames == UsbAudioTuning.UNDERRUN_FADE_FRAMES) {
                        UNDERRUN_FADE_FACTORS[i]
                    } else {
                        1.0 - (i + 1).toDouble() / fadeFrames
                    }
                val factor = if (fadingIn) 1.0 - fadeOutFactor else fadeOutFactor
                val frameOffset = frameIndex * frameBytes
                for (ch in 0 until channels) {
                    val sampleOffset = frameOffset + ch * subslot
                    var sample = 0L
                    for (b in 0 until subslot) {
                        sample = sample or ((buf[sampleOffset + b].toLong() and 0xFF) shl (8 * b))
                    }
                    if (sample and signBit != 0L) sample -= (signBit shl 1)
                    val faded = (sample * factor).toLong().coerceIn(minValue, maxValue)
                    for (b in 0 until subslot) {
                        buf[sampleOffset + b] = ((faded shr (8 * b)) and 0xFF).toByte()
                    }
                }
            }
        }

        /**
         * Ramps the last [UsbAudioTuning.UNDERRUN_FADE_FRAMES] frames of real audio already in [buf] (ending at
         * [readBytes]) down to silence, in place, instead of leaving the hard edge
         * [PcmRingBuffer.readOrZeroPad]'s zero-padding creates right at that boundary.
         *
         * A real underrun's audible symptom isn't the padding itself -- confirmed, reproduced: a
         * *fully* empty read (zero real bytes, the whole URB zero-padded) is inaudible, just a
         * fraction more silence before sound starts/resumes. It's specifically a *partial* read
         * (some real signal, then a dead stop at [readBytes]) that's heard as a click/crackle,
         * because real waveforms essentially never cross zero exactly at that boundary -- cutting
         * straight to silence there is a genuine discontinuity, not just an early mute. Fading the
         * tail down smoothly removes that discontinuity without changing anything else about how
         * underruns are handled (still logged, still rate-limited, still just silence beyond
         * [readBytes]) -- it only asks "how do the last few real samples transition into that
         * silence" instead of "do they transition at all".
         */
        fun fadeTailToSilence(buf: ByteArray, readBytes: Int) = rampFrames(buf, readBytes, fadingIn = false)

        /**
         * The mirror of [fadeTailToSilence] for the first real audio after pre-roll (#127): ramps
         * the first [UsbAudioTuning.UNDERRUN_FADE_FRAMES] frames of [buf] up from silence, so the
         * hand-over from pre-roll silence to the track has no hard edge either.
         */
        fun fadeHeadFromSilence(buf: ByteArray, readBytes: Int) = rampFrames(buf, readBytes, fadingIn = true)

        // Whether the URB buildUrb() last built carried real track audio, rather than pause or
        // pre-roll silence -- what decides whether its frames are credited to position, and exact
        // count of real PCM frames read from ringBuffer (never zero-padded underrun bytes).
        var lastUrbWasAudio = false
        var lastUrbRealAudioFrames = 0

        /** Fills [urbBuffer]/[packetLengths] in place; returns how many bytes of [urbBuffer] are used. */
        fun buildUrb(): Int {
            var total = 0
            for (p in 0 until packetsPerUrb) {
                val bytes = scheduler.nextPacketSampleCount() * frameBytes
                packetLengths[p] = bytes
                total += bytes
            }
            lastUrbWasAudio = !paused() && !silenceGate
            if (lastUrbWasAudio) {
                val read = ringBuffer.readOrZeroPad(urbBuffer, total)
                lastUrbRealAudioFrames = read / frameBytes
                if (fadeInPending && read > 0) {
                    fadeInPending = false
                    fadeHeadFromSilence(urbBuffer, read)
                }
                // A genuine underrun (decoder/renderer thread couldn't keep up, ring buffer ran
                // dry) rather than the deliberate pause-silence case above.
                if (read < total) {
                    underrunCount++
                    currentUnderrunCount = underrunCount
                    if (underrunCount == 1) {
                        streamEvent("usb-iso-underrun", streamId, "observed", data = JSONObject()
                            .put("bytes", read).put("expectedBytes", total).put("underrunCount", underrunCount))
                    }
                    if (underrunCount == 1 || underrunCount % 50 == 0) {
                        L.w(
                            "UsbIsoStreamEngine: ring buffer underrun #$underrunCount -- wanted $total " +
                                "bytes, had $read (short by ${total - read})")
                        io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                            category = "usb_underrun",
                            level = "WARN",
                            message = "USB ring buffer underrun #$underrunCount ($read/$total bytes)",
                            fields = mapOf(
                                "underrunCount" to underrunCount,
                                "readBytes" to read,
                                "wantedBytes" to total,
                                "creditedFrames" to creditedFrames,
                                "sampleRateHz" to sampleRateHz,
                            ),
                        )
                    }
                    if (read > 0) fadeTailToSilence(urbBuffer, read)
                }
            } else {
                // Pause or pre-roll silence. Reused buffer may still hold real audio from a prior,
                // unpaused call -- must explicitly silence it rather than relying on a fresh
                // zero-filled array.
                lastUrbRealAudioFrames = 0
                urbBuffer.fill(0, 0, total)
            }
            return total
        }

        feedbackCrossCheck = FeedbackRateCrossCheck(sampleRateHz, packetsPerSecond)
        val feedbackDecoder = FeedbackDecoder(sampleRateHz, packetsPerSecond, maxSamplesPerPacket)
        val feedback = openFeedbackStreamIfApplicable(fd, scheduler, feedbackDecoder)
        onHandlesOpened(handle, feedback?.handle ?: 0L)

        val run = Run(handle, feedback?.handle ?: 0L, streamId)
        var firstPcmSubmitted = false
        var firstPcmCompleted = false
        var firstCompletion = false
        val probeSignal = session?.isAtx001 == true
        var pcmSeen = 0L
        var nextProbeFrame = 0L
        fun notePcmSubmit() {
            if (lastUrbRealAudioFrames <= 0) return
            if (!probeSignal && firstPcmSubmitted) return
            pcmSeen += lastUrbRealAudioFrames
            if (probeSignal && pcmSeen >= nextProbeFrame && nextProbeFrame <= sampleRateHz * 6L) {
                // A completed, full-length URB can contain digital silence. Inspect only
                // one payload per second at stream start; never retain sample data.
                val size = lastUrbRealAudioFrames * frameBytes
                val hasSignal = (0 until size).any { urbBuffer[it] != 0.toByte() }
                streamEvent("usb-iso-pcm-signal", streamId, "observed", data = JSONObject()
                    .put("frame", pcmSeen).put("bytes", size).put("nonzero", hasSignal)
                    .put("alt", format.alternateSetting))
                nextProbeFrame += sampleRateHz
            }
            if (firstPcmSubmitted) return
            firstPcmSubmitted = true
            streamEvent("usb-iso-first-pcm-submit", streamId, "success", data = JSONObject()
                .put("bytes", lastUrbRealAudioFrames * frameBytes))
        }
        currentRun = run
        lastUrbSubmittedAtMs = System.currentTimeMillis()
        streamThread =
            Thread {
                try {
                    // Default thread priority competes on equal footing with the decoder/GC/UI
                    // for CPU time -- fine at 44.1/48kHz's lower data rate (~176-192 KB/s), but
                    // confirmed, reproduced at 96kHz (~384 KB/s): audible crackling through the
                    // DAC specifically (clean on speaker, same files), with zero errors anywhere
                    // in the native USB transfer layer (no reap errors, no short/failed packets,
                    // ring buffer never empty) -- i.e. real, correctly-paced data was being
                    // submitted, just not always with enough real-time precision under
                    // scheduling contention to avoid an audible gap at the higher data rate.
                    // THREAD_PRIORITY_URGENT_AUDIO is the standard Android fix for exactly this:
                    // the same elevated real-time scheduling class AudioTrack's own internal
                    // mixer thread runs at, so this thread gets prioritized the same way a real
                    // audio output thread would.
                    setUrgentAudioPriority()
                    L.i("UsbIsoStreamEngine: streaming thread starting ($sampleRateHz Hz)")
                    var prefillSubmitted = 0
                    for (slot in 0 until urbQueue.numUrbs) {
                        if (!run.active) break
                        val generation = flushGeneration.get()
                        buildUrb()
                        // Retry once immediately before giving up on this slot -- see #59: a
                        // slot that's never submitted here never enters the reap/resubmit
                        // rotation at all, permanently shrinking it by one for the rest of the
                        // stream's life. A device not yet fully settled right after claim is the
                        // one case actually seen to fail transiently this early (see
                        // UsbAudioTuning.DAC_SETTLE_DELAY_MS's own history); a second attempt a
                        // few microseconds later costs nothing against that.
                        val ok =
                            nativeBridge.submitIso(handle, slot, urbBuffer, packetLengths) ||
                                nativeBridge.submitIso(handle, slot, urbBuffer, packetLengths)
                        if (!ok) {
                            L.e(
                                "UsbIsoStreamEngine: initial submitIso failed twice for slot $slot " +
                                    "-- this URB stays unsubmitted")
                        } else {
                            prefillSubmitted++
                            notePcmSubmit()
                            // Credit ONLY real audio frames read from ringBuffer once reapIsoAny()
                            // confirms this slot completed; never credit zero-padded underrun bytes.
                            slotFrames[slot] = lastUrbRealAudioFrames.toLong()
                            slotCreditable[slot] = lastUrbWasAudio && lastUrbRealAudioFrames > 0
                            slotGeneration[slot] = generation
                        }
                    }
                    currentUrbsSubmitted = prefillSubmitted.toLong()
                    if (!run.active) return@Thread
                    streamEvent("usb-iso-prefill", streamId, if (prefillSubmitted > 0) "success" else "failed",
                        data = JSONObject().put("count", prefillSubmitted).put("attempt", urbQueue.numUrbs))
                    if (prefillSubmitted == 0) {
                        onFatalStreamError()
                        return@Thread
                    }
                    feedback?.submitAll()

                    // USBDEVFS_REAPURB is supposed to block until a submitted URB has genuinely
                    // completed in real USB bus time, so correct real-time pacing should come for
                    // free from the kernel/host controller blocking on it. Confirmed, on a real
                    // device, that assumption doesn't hold on its own: reapIsoAny() was observed
                    // completing URBs roughly 7x faster than real time allows (now understood: on
                    // this high-speed device, the true packet duration is 125us, and this
                    // mismeasurement -- taken against an assumed 1ms -- was actually consistent
                    // with that, within measurement noise, rather than a genuinely unexplained
                    // host-controller quirk). Pacing explicitly against wall-clock time here,
                    // rather than trusting reapIsoAny()'s own timing, is still the right approach
                    // regardless -- it just needs packetDurationNs to be correct for this
                    // device's real negotiated speed (see above) to actually pace against the
                    // real rate instead of papering over the symptom with an equally-wrong delay.
                    val streamStartNs = System.nanoTime()
                    val urbRealTimeNs = packetsPerUrb * packetDurationNs
                    val margin = UrbQueueMarginTracker((urbQueue.numUrbs - 1) * urbRealTimeNs)
                    var urbsPaced = 0L
                    var submitted = 0
                    var reapErrors = 0
                    var noCompletionLogged = false
                    while (run.active) {
                        val reaped = nativeBridge.reapIsoAny(handle)
                        if (!run.active) break
                        if (reaped == UsbNativeBridge.REAP_NO_COMPLETION) {
                            if (!noCompletionLogged &&
                                System.currentTimeMillis() - lastUrbSubmittedAtMs >= UsbAudioTuning.STALL_THRESHOLD_MS) {
                                noCompletionLogged = true
                                streamEvent("usb-iso-no-completion", streamId, "failed", "reap-timeout",
                                    JSONObject().put("urbsSubmitted", currentUrbsSubmitted).put("urbsReaped", urbsReaped))
                            }
                            continue
                        }
                        if (reaped < 0) {
                            reapErrors++
                            currentReapErrors = reapErrors
                            if (reaped == UsbNativeBridge.REAP_ERROR_FATAL.toLong()) {
                                // The stream cannot produce anything more (device gone, most
                                // likely) -- see #60: looping back to reapIsoAny() here is exactly
                                // the busy-spin this check exists to stop. isStalled() (already
                                // polled by callers, e.g. play()'s retry path) still picks this up
                                // on its own once lastUrbSubmittedAtMs stops advancing, but #51
                                // found that alone lets a dead session get rebuilt against
                                // repeatedly (each rebuild wedging again) before that poll ever
                                // fires -- onFatalStreamError lets the caller react right now
                                // instead of waiting for it.
                                L.e(
                                    "UsbIsoStreamEngine: reapIsoAny() reported a fatal error -- " +
                                        "stopping the streaming thread")
                                io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                                    "usb_stream",
                                    "ERROR",
                                    "Fatal USB isochronous reap error",
                                    mapOf(
                                        "sampleRateHz" to sampleRateHz,
                                        "submitted" to submitted,
                                        "reapErrors" to reapErrors,
                                        "underrunCount" to underrunCount,
                                    ),
                                )
                                streamEvent("usb-iso-transfer-failed", streamId, "failed", "fatal-reap",
                                    JSONObject().put("returnCode", reaped))
                                onFatalStreamError()
                                break
                            }
                            continue
                        }
                        val slot = UsbNativeBridge.reapedSlot(reaped)
                        val owner = UsbNativeBridge.reapedHandle(reaped)
                        if (owner != handle) {
                            // Not one of ours: a feedback URB, serviced inline (#139). No pacing
                            // wait -- only main URBs advance the audio schedule.
                            if (feedback != null && owner == feedback.handle) {
                                feedback.onReaped(slot)
                            } else {
                                L.w("UsbIsoStreamEngine: reaped a URB for unknown handle $owner -- ignored")
                            }
                            continue
                        }

                        // This slot's URB has now genuinely completed (reapIsoAny() returning it is
                        // exactly that confirmation) -- credit framesOutput for whatever was
                        // loaded into it back when IT was submitted (prefill above, or a previous
                        // trip through this loop), not for the new content built below (#71:
                        // submission time != completion time -- crediting at submission there
                        // reported playback as running ahead of what the device had actually
                        // consumed, by up to the whole prefill depth).
                        val reapedAtNs = System.nanoTime()
                        val currentGeneration = flushGeneration.get()
                        if (currentGeneration != appliedFlushGeneration) {
                            creditedFrames = 0L
                            appliedFlushGeneration = currentGeneration
                        }
                        val clean = UsbNativeBridge.reapedCleanly(reaped)
                        if (!firstCompletion) {
                            firstCompletion = true
                            streamEvent("usb-iso-first-completion", streamId, if (clean) "success" else "observed",
                                if (clean) "" else "unclean-urb")
                        }
                        if (slotCreditable[slot] && slotGeneration[slot] == currentGeneration) {
                            creditedFrames += slotFrames[slot]
                            if (clean && !firstPcmCompleted) {
                                firstPcmCompleted = true
                                streamEvent("usb-iso-first-pcm-complete", streamId, "success",
                                    data = JSONObject().put("bytes", slotFrames[slot] * frameBytes))
                            }
                        }
                        urbsReaped++

                        urbsPaced++
                        val waitNs = (streamStartNs + urbsPaced * urbRealTimeNs) - System.nanoTime()
                        if (waitNs > 0) {
                            Thread.sleep(waitNs / 1_000_000L, (waitNs % 1_000_000L).toInt())
                        }

                        if (!run.active) break
                        val generation = flushGeneration.get()
                        buildUrb()
                        // Retry once immediately before giving up on this slot -- see #59: unlike
                        // every other slot, which keeps cycling through reapIsoAny() even after a
                        // failed resubmit (so a future reap just finds it still full of stale
                        // data), a slot that's never resubmitted here never comes back through
                        // reapIsoAny() at all, permanently shrinking the rotation by one.
                        val resubmitted =
                            nativeBridge.submitIso(handle, slot, urbBuffer, packetLengths) ||
                                nativeBridge.submitIso(handle, slot, urbBuffer, packetLengths)
                        if (!resubmitted) {
                            // Lost for good now -- same reasoning as the fatal reapIsoAny() branch
                            // above: stop rather than keep draining the ring buffer into a
                            // shrinking, eventually-empty set of URB slots.
                            L.e(
                                "UsbIsoStreamEngine: submitIso() failed twice in a row for slot " +
                                    "$slot -- stopping the streaming thread")
                            io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                                "usb_stream",
                                "ERROR",
                                "USB submitIso failed twice on slot $slot",
                                mapOf("slot" to slot, "submitted" to submitted, "sampleRateHz" to sampleRateHz),
                            )
                            streamEvent("usb-iso-transfer-failed", streamId, "failed", "resubmit-failed")
                            onFatalStreamError()
                            break
                        }
                        notePcmSubmit()
                        submitted++
                        currentUrbsSubmitted = submitted.toLong() + prefillSubmitted
                        currentUnderrunCount = underrunCount
                        margin.record(System.nanoTime() - reapedAtNs, waitNs.coerceAtLeast(0L))
                        lastUrbSubmittedAtMs = System.currentTimeMillis()
                        // Recorded now, credited above next time this slot comes back around
                        // through reapIsoAny() confirming it completed. Only real frames popped
                        // from ringBuffer are creditable (never zero-padded silence on pause,
                        // pre-roll, or underrun).
                        slotFrames[slot] = lastUrbRealAudioFrames.toLong()
                        slotCreditable[slot] = lastUrbWasAudio && lastUrbRealAudioFrames > 0
                        slotGeneration[slot] = generation
                        // ~20 URBs at this class's ~8ms-of-real-audio-per-URB pacing (see
                        // UsbAudioTuning.BASE_PACKETS_PER_URB) is roughly a 160ms cadence -- frequent enough
                        // for a live pipeline visualizer to feel real-time without pushing a
                        // new StateFlow value (and the GC churn that implies) on every single
                        // URB, which happens ~125 times/sec.
                        if (submitted % 20 == 0) {
                            val packetErrorStats = nativeBridge.getPacketErrorStats(handle)
                            reportPipelineStats(
                                UsbPipelineStats(
                                    atMs = System.currentTimeMillis(),
                                    urbsSubmitted = submitted.toLong(),
                                    reapErrors = reapErrors,
                                    underrunCount = underrunCount,
                                    bufferedBytes = ringBuffer.availableToRead(),
                                    bufferCapacityBytes = ringBuffer.availableToRead() + ringBuffer.availableToWrite(),
                                    badPacketCount = packetErrorStats[0],
                                    shortBytesCount = packetErrorStats[1],
                                    minQueueMarginUs = margin.minMarginNs?.let { it / NANOS_PER_MICRO },
                                    queueRanDryCount = margin.ranDryCount,
                                    maxPacingWaitUs = margin.maxPacingWaitNs / NANOS_PER_MICRO))
                        }
                        if (submitted % 500 == 0) {
                            val realElapsedMs = (System.nanoTime() - streamStartNs) / 1_000_000L
                            val pacedMs = urbsPaced * urbRealTimeNs / 1_000_000L
                            L.i(
                                "UsbIsoStreamEngine: $submitted URBs submitted, $reapErrors reap " +
                                    "errors, ${ringBuffer.availableToRead()} bytes buffered, " +
                                    "${pacedMs}ms of audio paced over ${realElapsedMs}ms real time; " +
                                    "queue ${urbQueue.numUrbs}x${urbRealTimeNs / 1_000_000L}ms, " +
                                    "min margin ${margin.minMarginNs?.let { it / NANOS_PER_MICRO }}us, " +
                                    "ran dry ${margin.ranDryCount}x, " +
                                    "max pacing wait ${margin.maxPacingWaitNs / NANOS_PER_MICRO}us")
                        }
                    }
                    L.i("UsbIsoStreamEngine: streaming thread exiting ($submitted submitted, $reapErrors reap errors)")
                } finally {
                    run.active = false
                    val packetErrors = try {
                        nativeBridge.getPacketErrorStats(handle)
                    } finally {
                        synchronized(run) { run.closed = true }
                        finishStream(run.handle, run.feedback)
                    }
                    streamEvent("usb-iso-stop", streamId, "completed", data = JSONObject()
                        .put("urbsSubmitted", currentUrbsSubmitted).put("urbsReaped", urbsReaped)
                        .put("framesOutput", framesOutput).put("reapErrors", currentReapErrors)
                        .put("underrunCount", currentUnderrunCount)
                        .put("badPacketCount", packetErrors[0]).put("shortBytesCount", packetErrors[1]))
                }
            }
                .apply {
                    isDaemon = true
                    name = "UsbAudioOutput-stream"
                    start()
                }
        return handle
    }

    /**
     * Opens the feedback-endpoint stream (#25) when [format] is [SyncType.ASYNC] and declares a
     * [org.ostrichbat2k.usbdac.protocol.UacFeedbackEndpoint], or returns null. It has no thread of
     * its own: the streaming thread submits and reaps its URBs alongside the main ones (#139).
     * [scheduler] is the exact same instance the main loop paces packets against.
     *
     * A failure here is logged and leaves the main stream untouched -- without feedback the
     * scheduler stays at the nominal rate, which is no worse than a device without a feedback
     * endpoint.
     */
    private fun openFeedbackStreamIfApplicable(
        fd: Int,
        scheduler: IsoPacketScheduler,
        decoder: FeedbackDecoder,
    ): FeedbackStream? {
        val feedback = format.feedbackEndpoint
        if (format.syncType != SyncType.ASYNC || feedback == null) return null

        val handle =
            nativeBridge.openIsoStream(
                fd,
                feedback.address,
                feedback.maxPacketSize,
                UsbAudioTuning.FEEDBACK_PACKETS_PER_URB,
                UsbAudioTuning.FEEDBACK_NUM_URBS)
        if (handle == 0L) {
            L.w("UsbIsoStreamEngine: failed to open feedback iso stream -- continuing without rate correction")
        } else {
            L.i("UsbIsoStreamEngine: opened feedback iso stream endpoint=${feedback.address} handle=$handle")
        }
        return if (handle == 0L) null else FeedbackStream(handle, feedback.maxPacketSize, scheduler, decoder)
    }

    /**
     * The feedback IN stream's URB rotation, driven entirely from the streaming thread (#139):
     * [submitAll] once after the main prefill, then [onReaped] for every feedback completion the
     * main loop reaps. Its buffers are allocated once here, never per packet (#121).
     */
    private inner class FeedbackStream(
        val handle: Long,
        maxPacketSize: Int,
        private val scheduler: IsoPacketScheduler,
        private val decoder: FeedbackDecoder,
    ) {
        private val packetLengths = IntArray(UsbAudioTuning.FEEDBACK_PACKETS_PER_URB) { maxPacketSize }
        private val buffer = ByteArray(maxPacketSize)

        fun submitAll() {
            for (slot in 0 until UsbAudioTuning.FEEDBACK_NUM_URBS) submit(slot)
        }

        fun onReaped(slot: Int) {
            val bytesRead = nativeBridge.readIsoSlotData(handle, slot, buffer)
            if (bytesRead > 0) applyFeedback(buffer, bytesRead, scheduler, decoder)
            submit(slot)
        }

        // A slot that fails twice stays out of the rotation; with none left, rate correction
        // simply stops -- the audio keeps flowing.
        private fun submit(slot: Int) {
            val ok =
                nativeBridge.submitIsoRead(handle, slot, packetLengths) ||
                    nativeBridge.submitIsoRead(handle, slot, packetLengths)
            if (!ok) {
                L.w(
                    "UsbIsoStreamEngine: feedback submitIsoRead failed twice for slot $slot -- " +
                        "this URB stays unsubmitted")
            }
        }
    }

    /**
     * Decodes one feedback payload and, if it is usable, hands the rate to [scheduler]. Logs only
     * when the detected wire format changes -- once per stream on a healthy device -- so the
     * steady state allocates nothing on the streaming thread (#121).
     */
    private fun applyFeedback(
        buffer: ByteArray,
        bytesRead: Int,
        scheduler: IsoPacketScheduler,
        decoder: FeedbackDecoder,
    ) {
        val shiftBefore = decoder.detectedShift
        val samplesPerPacketQ16 = decoder.decode(buffer, bytesRead)
        if (samplesPerPacketQ16 != FeedbackDecoder.REJECTED) scheduler.updateSamplesPerPacketQ16(samplesPerPacketQ16)
        feedbackCrossCheck?.observe(decoder.lastShiftedQ16)?.let { observedHz ->
            L.w(
                "UsbIsoStreamEngine: feedback says the device runs at $observedHz Hz, " +
                    "not the requested $sampleRateHz Hz")
            onFeedbackRateMismatch(sampleRateHz, observedHz)
        }
        if (decoder.detectedShift != shiftBefore) {
            L.i(
                "UsbIsoStreamEngine: feedback format shift $shiftBefore -> ${decoder.detectedShift} " +
                    "($bytesRead-byte payload, value $samplesPerPacketQ16 Q16.16 samples/packet; " +
                    "${FeedbackDecoder.SHIFT_UNKNOWN} = undetected, ${FeedbackDecoder.REJECTED} = rejected)")
        }
    }

    @Synchronized
    fun stop() {
        currentRun?.let { run ->
            run.active = false
            synchronized(run) {
                if (!run.closed) {
                    nativeBridge.cancelIso(run.handle)
                    if (run.feedback != 0L) nativeBridge.cancelIso(run.feedback)
                }
            }
        }
        streamThread?.join(UsbAudioTuning.STREAM_THREAD_JOIN_TIMEOUT_MS)
        if (isStreamThreadStuck(streamThread)) {
            L.e("UsbIsoStreamEngine: timed out waiting for stream shutdown; the worker still owns its handles")
            currentRun?.let { streamEvent("usb-iso-stop", it.streamId, "failed", "shutdown-timeout") }
            return
        }
        streamThread = null
    }

    private fun finishStream(handle: Long, feedback: Long) {
        try {
            if (handle != 0L) nativeBridge.cancelIso(handle)
            if (feedback != 0L) nativeBridge.cancelIso(feedback)
            if (handle != 0L) nativeBridge.closeIsoStream(handle)
            if (feedback != 0L) nativeBridge.closeIsoStream(feedback)
        } finally {
            session?.detachIsoStream(this)
            reportPipelineStats(null)
        }
    }

    private fun streamEvent(
        name: String,
        streamId: String,
        status: String,
        reason: String = "",
        data: JSONObject = JSONObject(),
    ) {
        val device = session?.device ?: return
        DiagnosticLog.event("audio", if (status == "failed") "warn" else "info", name,
            data.put("status", status).put("streamId", streamId).put("attemptId", session.diagnosticAttemptId)
                .put("vid", device.vendorId).put("pid", device.productId).put("reason", reason)
                .put("rateHz", sampleRateHz).put("bitDepth", format.bitResolution))
    }

    /**
     * True when no earlier run is still holding its handles. A previous [stop] may have had to
     * leave its thread stuck, holding them (see [stop]); this tries that stop again. Opening a
     * new run over it would overwrite those handles, so they could never be closed (#147).
     */
    private fun previousRunCleared(): Boolean {
        if (streamThread != null) stop()
        if (streamThread != null) {
            L.e("UsbIsoStreamEngine: previous streaming thread is still stuck -- not starting a new stream")
        }
        return streamThread == null
    }

    /**
     * Whether [thread] is still running after [stop]'s join -- i.e. [UsbNativeBridge.cancelIso]
     * failed to unblock it within [UsbAudioTuning.STREAM_THREAD_JOIN_TIMEOUT_MS]. A private copy
     * of the exact same one-line check [UsbAudioOutput.isStreamThreadStuck] keeps (not a shared
     * call into it, and not moved out of there) -- that one is an existing, already-tested
     * seam a test drives directly against a real [UsbAudioOutput] instance without ever
     * reaching this class at all; duplicating this trivial, stateless check here instead of
     * having either class call into the other keeps that seam exactly as it was.
     */
    private fun isStreamThreadStuck(thread: Thread?): Boolean = thread?.isAlive == true

    /**
     * Raises the calling (streaming) thread to [android.os.Process.THREAD_PRIORITY_URGENT_AUDIO]
     * -- see [start]'s own doc comment on that call for why. Caught, not left to crash the whole
     * thread: real Android never throws here for this constant, but
     * [android.os.Process.setThreadPriority] is documented as being able to (e.g. a
     * `SecurityException` if something ever restricts it) -- losing the priority hint is far
     * better than losing the entire stream over it, and a plain-JVM test environment with no
     * Android runtime throws here unconditionally (`"not mocked"`), which this also lets a test
     * run past harmlessly.
     */
    @Suppress("TooGenericExceptionCaught") // Deliberately broad -- see this function's own doc comment.
    private fun setUrgentAudioPriority() {
        try {
            android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_URGENT_AUDIO)
        } catch (e: RuntimeException) {
            L.w("UsbIsoStreamEngine: failed to raise thread priority: ${e.message}")
        }
    }
}
