/*
 * Copyright (c) 2026 libusbdac Project
 * UsbAudioManagerImpl.kt is part of libusbdac.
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

package org.ostrichbat2k.usbdac

import org.ostrichbat2k.usbdac.UsbAudioManager.AbxStats
import org.ostrichbat2k.usbdac.UsbAudioManager.ClaimOutcome
import org.ostrichbat2k.usbdac.UsbAudioManager.PlaybackRoute
import org.ostrichbat2k.usbdac.abx.UsbAbxTester
import org.ostrichbat2k.usbdac.abx.UsbAbxTesterImpl
import org.ostrichbat2k.usbdac.activation.UsbDacActivator
import org.ostrichbat2k.usbdac.activation.UsbDacActivatorImpl
import org.ostrichbat2k.usbdac.activation.UsbDacDescriptorCache
import org.ostrichbat2k.usbdac.activation.UsbDacDescriptorCacheImpl
import org.ostrichbat2k.usbdac.claim.UsbClaimController
import org.ostrichbat2k.usbdac.claim.UsbClaimControllerImpl
import org.ostrichbat2k.usbdac.control.UsbControlState
import org.ostrichbat2k.usbdac.control.UsbControlWriter
import org.ostrichbat2k.usbdac.control.UsbControlWriterImpl
import org.ostrichbat2k.usbdac.control.UsbVolumeController
import org.ostrichbat2k.usbdac.control.UsbVolumeControllerImpl
import org.ostrichbat2k.usbdac.diagnostics.UsbDiagnosticLog
import org.ostrichbat2k.usbdac.diagnostics.UsbDiagnosticLogImpl
import org.ostrichbat2k.usbdac.discovery.UsbAudioDevice
import org.ostrichbat2k.usbdac.discovery.UsbDeviceDiscovery
import org.ostrichbat2k.usbdac.discovery.UsbDeviceDiscoveryImpl
import org.ostrichbat2k.usbdac.protocol.UacPlaybackTopology
import org.ostrichbat2k.usbdac.protocol.UacStreamFormat
import org.ostrichbat2k.usbdac.protocol.UsbAudioController
import org.ostrichbat2k.usbdac.protocol.UsbAudioSession
import org.ostrichbat2k.usbdac.protocol.UsbDeviceCapabilities
import org.ostrichbat2k.usbdac.quirks.UsbDeviceQuirks
import org.ostrichbat2k.usbdac.streaming.IsoPacketScheduler
import org.ostrichbat2k.usbdac.streaming.RoutingAudioSink
import org.ostrichbat2k.usbdac.streaming.UsbAudioOutput
import org.ostrichbat2k.usbdac.streaming.UsbAudioOutputProvider
import org.ostrichbat2k.usbdac.streaming.UsbNativeBridgeImpl
import org.ostrichbat2k.usbdac.streaming.UsbPipelineStats
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import android.os.Build
import androidx.media3.exoplayer.audio.AudioSink
import androidx.media3.exoplayer.audio.DefaultAudioSink
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.concurrent.withLock
import org.ostrichbat2k.usbdac.diagnostics.UsbLog as L

/**
 * Detects attached USB Audio Class devices (candidate DACs), manages permission requests, and
 * once permitted, activates a persistent [UsbAudioSession] configured and ready for playback.
 * [resolveActiveSink] hands out an [AudioSink] wired to that session for the player to use in place
 * of the normal AudioTrack-backed sink.
 *
 * Direct USB output reconfigures the DAC's clock to match each track's actual rate (see
 * [UsbAudioOutput], and [IsoPacketScheduler] for how 44100 Hz, which isn't a whole number of
 * samples per USB's 1ms isochronous packet, is handled without a fixed packet size).
 *
 * Orchestration only -- every self-contained concern this class needs lives in its own
 * component, constructed below and just delegated to: [UsbDacActivator] (descriptor discovery +
 * session activation), [UsbControlWriter] (live mute/volume/mixer control writes),
 * [UsbAbxTester] (the blind ABX self-test), [UsbDiagnosticLog] (the activation event log), plus
 * the pre-existing [UsbClaimController]/[UsbVolumeController]/[UsbDeviceDiscovery]/
 * [UsbDacDescriptorCache]. What's left here is: the public API surface itself, the
 * [SessionState] machine every one of those components' results eventually feeds into, and the
 * handful of fields ([controlState], [capabilities]) that more than one component needs to both
 * read and write, so none of them can solely own it.
 */
class UsbAudioManagerImpl(
    private val context: Context,
    private val usbSettings: UsbDacPreferences,
    // Forwarded as-is to UsbAudioOutputProvider -- see its own constructor doc comment (#67).
    // Defaulted rather than required: a host app that never hands real 24-bit-in-32-bit-
    // container content (or doesn't care about the bandwidth saving) can ignore this entirely
    // and nothing changes from before -- literal wide-integer PCM still plays back losslessly,
    // just always on the device's 32-bit alt-setting.
    private val realBitsPerSample: (androidx.media3.common.Format) -> Int? = { null },
    private val audioProcessorsProvider: () -> Array<androidx.media3.common.audio.AudioProcessor> = { emptyArray() },
) : UsbAudioManager {
    private val usbManager = context.getSystemService(Context.USB_SERVICE) as UsbManager
    private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    // See setDirectPlaybackActive's own doc comment. Guards both the lazy-create and the
    // play()/pause() toggle as one unit -- play() and pause() land on different callers'
    // threads (UsbAudioOutput's own activationExecutor vs whatever thread calls pause()/
    // release()), so this can't just be a bare atomic/volatile field.
    private val directPlaybackTrackLock = Object()
    private var directPlaybackTrack: AudioTrack? = null
    private val descriptorCache: UsbDacDescriptorCache = UsbDacDescriptorCacheImpl(context)
    // Scoped to this app's own package rather than a fixed literal -- the host app's package
    // name is the natural, always-unique namespace for this broadcast action, and matches what
    // the permission-request Intent is already explicitly scoped to via setPackage() below.
    private val actionUsbPermission = context.packageName + ".action.USB_PERMISSION"

    /**
     * The real sample rate Android's shared audio HAL mixer runs at -- what any non-direct
     * track (any fallback track here) actually gets resampled to on its way out, regardless of
     * its own native rate. [AudioManager.PROPERTY_OUTPUT_SAMPLE_RATE] is the public, documented
     * API for exactly this (confirmed matching this device's own declared output profile via
     * `dumpsys audio`'s "Active communication device" entry: a single fixed `sampling
     * rates=[48000]`) -- used by [RoutingAudioSink] for what it reports as
     * [PlaybackRoute.Fallback]'s `sampleRateHz`, since the track's own decoded rate isn't what
     * HAL is actually doing with it.
     */
    override fun halOutputSampleRate(): Int =
        audioManager.getProperty(AudioManager.PROPERTY_OUTPUT_SAMPLE_RATE)?.toIntOrNull() ?: 0

    private val diagnosticLogger: UsbDiagnosticLog = UsbDiagnosticLogImpl()
    /** Most-recent-first log of activation events, for the USB settings screen. */
    override val diagnosticLog: StateFlow<List<String>> = diagnosticLogger.entries

    private val _pipelineStats = MutableStateFlow<UsbPipelineStats?>(null)
    /**
     * Live ring-buffer/USB-transfer stats for the "Pipeline" diagnostic screen -- see
     * [UsbPipelineStats] and [reportPipelineStats]. Null whenever nothing is actually streaming
     * right now, not just a transient pause-silence gap, so that screen can show "idle" instead
     * of numbers frozen from a track that already stopped.
     */
    override val pipelineStats: StateFlow<UsbPipelineStats?> = _pipelineStats.asStateFlow()

    // Shared between UsbControlWriter (which republishes it on every refresh/write) and this
    // class itself (isBitPerfectCapable's read, deactivateDac's clear) -- neither side can
    // solely own it, so it stays here and is handed to UsbControlWriter as a pair of callbacks
    // rather than a StateFlow it owns itself.
    private val _controlState = MutableStateFlow<UsbControlState?>(null)
    /** Live, read-back-from-the-device state of the active session's adjustable controls. */
    override val controlState: StateFlow<UsbControlState?> = _controlState.asStateFlow()

    // Same reasoning as controlState: UsbDacActivator publishes into it (twice, mid-activation),
    // deactivateDac clears it, and it's genuinely this class's own concern to expose -- so it
    // stays here too, handed to UsbDacActivator as a callback.
    private val _capabilities = MutableStateFlow<UsbDeviceCapabilities?>(null)
    /** Everything found on the attached device's descriptors -- see [UsbDeviceCapabilities]. */
    override val capabilities: StateFlow<UsbDeviceCapabilities?> = _capabilities.asStateFlow()

    private val _playbackRoute =
        MutableStateFlow<PlaybackRoute>(PlaybackRoute.Fallback(bitDepth = null, sampleRateHz = 0, channels = 0))
    /**
     * Where the *currently configured track* is actually going out, reported by
     * [RoutingAudioSink] on every real `configure()` call -- not just whether a DAC session
     * exists, since a live bit-perfect session doesn't mean every individual track can use it
     * (e.g. a 96kHz track against a device whose clock only declares 44.1/48kHz falls back to
     * [PlaybackRoute.Fallback] for that one track, even mid-session). Purely informational, for
     * the Now Playing screen -- nothing here feeds back into any routing decision.
     */
    override val playbackRoute: StateFlow<PlaybackRoute> = _playbackRoute.asStateFlow()

    // All hardware volume/mute decision logic lives here, not scattered across this class and
    // UsbAudioController -- see its own class doc comment for why that scatter was a real risk,
    // not just untidiness.
    @Volatile var onPermissionOutcome: ((UsbDevice?, Boolean) -> Unit)? = null
    @Volatile var onActivationOutcome: ((success: Boolean, code: String, reason: String) -> Unit)? = null

    private val volumeController: UsbVolumeController =
        UsbVolumeControllerImpl(audioManager, usbSettings, controlState, playbackRoute, diagnosticLogger::log)

    // Everything about who holds the raw USB interface claim right now and the hand-off to/from
    // Android's HAL lives here -- see its own class doc comment for why. getActiveSession reads
    // live, at the moment each callback actually runs (which can be after a real delay), not a
    // snapshot frozen when a call into this controller was first made -- deliberately preserving
    // the pre-extraction code's own behavior of reading its session field fresh every time.
    private val claimController: UsbClaimController =
        UsbClaimControllerImpl(
            audioManager,
            volumeController,
            getActiveSession = { activeSession },
            onReclaimed = { clearActiveFormatOnReclaim() },
            onClaimFailed = {
                val msg = "USB DAC 接口独占抢占失败，无法从系统音频收回设备"
                diagnosticLogger.log("Failed to reclaim USB interface from kernel -- deactivating session")
                io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                    category = "claim",
                    level = "ERROR",
                    message = "UsbClaimController.onClaimFailed: deactivating session",
                    fields = mapOf("code" to "claim_failed"),
                )
                deactivateDac()
                onActivationOutcome?.invoke(false, "claim_failed", msg)
            },
            // See UsbClaimController.awaitAndroidOutputTakeover()'s doc comment: on at least one
            // real device, Android's HAL never recognizes this device as long as we hold the
            // connection open at all, so a timeout here means fully deactivating -- not
            // reclaiming back to ourselves -- is what actually lets HAL reach the real device.
            onTakeoverTimeout = {
                io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                    category = "release",
                    level = "WARN",
                    message = "UsbClaimController.onTakeoverTimeout: deactivating session for HAL handoff",
                )
                deactivateDac()
            },
        )

    // Device attach/detach/permission tracking lives here, not in this class -- see its own
    // class doc comment for why. onDeviceDetached tears down any active session the same as the
    // pre-extraction receiver did inline; onRefreshed prunes activationAttemptedFor at the exact
    // same point (synchronously, right after devices itself updates) the pre-extraction code did.
    // internal var, not private val, so a test can substitute a fake for the activation/discovery
    // seam -- see UsbAudioManagerImplTest's own doc comment for why those two specifically.
    internal var deviceDiscovery: UsbDeviceDiscovery =
        UsbDeviceDiscoveryImpl(
            context,
            usbManager,
            usbSettings,
            actionUsbPermission,
            onDeviceDetached = { deactivateDac() },
            onRefreshed = { found ->
                activationAttemptedFor = activationAttemptedFor.takeIf { it in found.map { d -> d.device.deviceName } }
            },
            log = diagnosticLogger::log,
            onPermissionResult = { device, granted ->
                if (granted && usbSettings.enabled) {
                    activationAttemptedFor = null
                    ensureActivated()
                }
                onPermissionOutcome?.invoke(device, granted)
            },
        )
    override val devices: StateFlow<List<UsbAudioDevice>> = deviceDiscovery.devices

    /** See [playbackRoute]. Called by [RoutingAudioSink], not meant for any other caller. */
    override fun reportPlaybackRoute(route: PlaybackRoute) {
        _playbackRoute.value = route
    }

    // Descriptor discovery + session activation -- see its own class doc comment for why this
    // is self-contained enough to not need to know about SessionState at all.
    internal var dacActivator: UsbDacActivator =
        UsbDacActivatorImpl(
            context,
            usbManager,
            descriptorCache,
            usbSettings,
            getPreferredBitResolution = { preferredBitResolution },
            onCapabilities = { _capabilities.value = it },
            log = diagnosticLogger::log,
        )

    // Every live mute/volume/mixer control write, and the refreshControlState re-read behind
    // each one -- see its own class doc comment. The fixed releaseClaim args here match every
    // one of its three Settings-screen write call sites' old behavior exactly (grace-period
    // release, no HAL-takeover wait, no deactivate-on-timeout escalation).
    private val controlWriter: UsbControlWriter =
        UsbControlWriterImpl(
            usbSettings,
            volumeController,
            getActiveSession = { activeSession },
            getActiveFormat = { activeFormat },
            getActiveRateHz = { activeRateHz },
            requestClaim = { requestClaim() },
            releaseClaim = {
                releaseClaim(delayMs = UsbAudioTuning.RELEASE_GRACE_MS, awaitAndroidTakeover = false, deactivateOnTimeout = false)
            },
            getControlState = { _controlState.value },
            publishControlState = { _controlState.value = it },
            volumeWritable = { usbSettings.enabled && playbackRoute.value is PlaybackRoute.Direct },
            log = diagnosticLogger::log,
        )
    fun adjustHardwareVolume(direction: Int, source: String) {
        if (!usbSettings.hardwareVolumeEnabled || playbackRoute.value !is PlaybackRoute.Direct) return
        val (min, max) = controlState.value?.volumeRange ?: return
        val step = ((max - min) * usbSettings.volumeStepPercent / 100).coerceAtLeast(1)
        controlWriter.adjustVolume(step * direction.coerceIn(-1, 1), source)
    }

    override fun setMuted(muted: Boolean) = controlWriter.setMuted(muted)
    override fun setVolume(valueDb: Int) {
        setHardwareVolume(valueDb, "app_settings")
    }

    fun setHardwareVolume(valueDb: Int, source: String) {
        if (usbSettings.hardwareVolumeEnabled && playbackRoute.value is PlaybackRoute.Direct) controlWriter.setVolume(valueDb, source)
    }
    override fun setMixerGain(inputChannel: Int, outputChannel: Int, valueDb: Int) =
        controlWriter.setMixerGain(inputChannel, outputChannel, valueDb)

    // The blind ABX self-test -- see its own class doc comment.
    private val abxTester: UsbAbxTester =
        UsbAbxTesterImpl(
            usbSettings,
            isBitPerfectCapable = { isBitPerfectCapable() },
            volumeController,
            setVolume = { setVolume(it) },
            clearCachedSink = { updateActiveSessionState { it.copy(sink = null) } },
        )
    /**
     * Whether the *current* track was secretly routed bit-perfect (`true`) or HAL fallback
     * (`false`) during an ABX trial, or `null` if no trial applies to this track. Only consulted
     * by [resolveActiveSink] -- the host app should use [abxPendingGuess] instead, which is
     * what's actually safe to act on without leaking the current track's route.
     */
    override val abxGroundTruth: StateFlow<Boolean?> = abxTester.groundTruth
    /**
     * The ground truth of the track that *just finished*, still ungraded -- `null` once
     * [submitAbxGuess] consumes it, or if that track had no trial running to begin with. The
     * host app should prompt for a guess the moment this goes non-null (i.e. on every track
     * change), not at some other point mid-track -- the whole point is asking about a track
     * that's already done playing, never the one that's still live.
     */
    override val abxPendingGuess: StateFlow<Boolean?> = abxTester.pendingGuess
    /** Cumulative score across every [submitAbxGuess] call this process lifetime. */
    override val abxStats: StateFlow<AbxStats> = abxTester.stats
    override fun rollAbxTrial() = abxTester.rollTrial()
    override fun submitAbxGuess(guessedBitPerfect: Boolean): Boolean? = abxTester.submitGuess(guessedBitPerfect)

    /** Called by [UsbAudioOutput] once it's actually claimed and streaming -- see [releaseClaim]. */
    override fun notifyStreamingStarted() {
        failedStreamDevice = null
        claimController.notifyStreamingStarted()
    }

    /** The inverse of [notifyStreamingStarted] -- call before, not after, releasing anything. */
    override fun notifyStreamingStopped() = claimController.notifyStreamingStopped()

    /** See [UsbAudioManager.notifyStreamFatalError]'s own doc comment. */
    override fun notifyStreamFatalError() {
        activeSession?.let(::notifyStreamFatalError)
    }

    @Synchronized
    override fun notifyStreamFatalError(session: UsbAudioSession) {
        if (activeSession !== session) return
        failedStreamDevice = session.device.deviceName
        diagnosticLogger.log("Streaming thread reported a fatal error -- deactivating session")
        deactivateDac()
    }

    @Volatile private var transientBufferingPause = false
    @Volatile private var pauseCallerSource = "unknown"
    @Volatile private var sinkInputSampleRateHz = 0
    @Volatile private var sinkInputBitDepth = 0
    @Volatile private var sinkInputChannels = 0
    @Volatile private var sinkInputPcmEncoding = 0

    override fun isTransientBufferingPause(): Boolean = transientBufferingPause

    override fun currentPauseCallerSource(): String = pauseCallerSource

    fun setTransientBufferingPause(transient: Boolean, source: String) {
        transientBufferingPause = transient
        if (source.isNotBlank()) pauseCallerSource = source
    }

    override fun recordPauseCallerContext(source: String, details: Map<String, Any?>) {
        if (source.isNotBlank()) pauseCallerSource = source
        io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
            category = "pause_caller",
            level = "INFO",
            message = "AudioSink.pause caller=$source (transientBuffering=$transientBufferingPause)",
            fields = mapOf(
                "callerSource" to source,
                "transientBuffering" to transientBufferingPause,
                "sinkRateHz" to sinkInputSampleRateHz,
                "sinkBitDepth" to sinkInputBitDepth,
                "sinkEncoding" to sinkInputPcmEncoding,
            ) + details,
        )
    }

    override fun reportSinkInputFormat(sampleRateHz: Int, bitDepth: Int, channels: Int, pcmEncoding: Int) {
        sinkInputSampleRateHz = sampleRateHz
        sinkInputBitDepth = bitDepth
        sinkInputChannels = channels
        sinkInputPcmEncoding = pcmEncoding
    }

    fun currentSinkInputFormat(): IntArray =
        intArrayOf(sinkInputSampleRateHz, sinkInputBitDepth, sinkInputChannels, sinkInputPcmEncoding)

    @Suppress("TooGenericExceptionCaught") // Deliberately broad -- see this function's own doc comment.
    override fun setDirectPlaybackActive(active: Boolean) {
        synchronized(directPlaybackTrackLock) {
            try {
                val previous = directPlaybackTrack
                if (active && previous?.playState == AudioTrack.PLAYSTATE_PLAYING) return
                directPlaybackTrack = null
                previous?.release()
                if (!active) return
                directPlaybackTrack = buildSilentDirectPlaybackTrack()
                L.i("USB framework playback registered: session=${directPlaybackTrack?.audioSessionId}")
            } catch (e: RuntimeException) {
                L.w("USB framework playback registration failed: ${e.message}")
            }
        }
    }

    /**
     * A short, silent, infinitely-looped [AudioTrack] -- content/format genuinely don't matter
     * here (nothing audible ever reaches it, see [setDirectPlaybackActive]'s own doc comment),
     * just real playing state. [AudioTrack.MODE_STATIC] + [AudioTrack.setLoopPoints] (loop count
     * `-1` == forever) keeps it playing indefinitely off one single `write()`, with no dedicated
     * feeder thread needed the way [AudioTrack.MODE_STREAM] would require.
     */
    private fun buildSilentDirectPlaybackTrack(): AudioTrack {
        val frameCount = DIRECT_PLAYBACK_TRACK_FRAMES
        val track =
            AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build())
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(DIRECT_PLAYBACK_TRACK_SAMPLE_RATE_HZ)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build())
                .setBufferSizeInBytes(frameCount * 2)
                .setTransferMode(AudioTrack.MODE_STATIC)
                .build()
        try {
            // Silence is in the samples. Setting client volume to zero makes Android
            // exclude this player from its active playback configurations.
            check(track.write(ShortArray(frameCount), 0, frameCount) == frameCount)
            check(track.setLoopPoints(0, frameCount, -1) == AudioTrack.SUCCESS)
            track.play()
            check(track.playState == AudioTrack.PLAYSTATE_PLAYING)
            return track
        } catch (failure: RuntimeException) {
            track.release()
            throw failure
        }
    }

    override fun beginClaimAttempt() = claimController.beginClaimAttempt()

    override fun endClaimAttempt() = claimController.endClaimAttempt()

    /**
     * Called periodically (not per-URB -- see the call site) by the actively-streaming
     * [UsbAudioOutput]'s own streaming thread, and with `null` the moment it genuinely stops --
     * see [pipelineStats].
     */
    override fun reportPipelineStats(stats: UsbPipelineStats?) {
        _pipelineStats.value = stats
    }

    /**
     * Claims the interface (evicting whatever the kernel driver currently has bound) if we don't
     * already hold it -- idempotent and cheap to call when already claimed, so every caller about
     * to do real bit-perfect work (streaming, a Settings-screen control write) calls this first
     * rather than assuming the claim is still held from some earlier point. Blocking; callers on
     * this codebase's playback thread already tolerate similar synchronous USB I/O elsewhere (the
     * clock-relock settle wait in [UsbAudioOutput]'s init logic).
     *
     * Returns [ClaimOutcome.ALREADY_CLAIMED] rather than just `true` specifically so
     * [UsbAudioOutput.activateAndStream] can tell "nothing else could have touched the device
     * since we last set it up" apart from a genuine release+reclaim -- see its own doc comment for
     * why that distinction, not just success/failure, decides whether a resume needs to redo its
     * whole clock/mute/volume relock dance.
     */
    override fun requestClaim(): ClaimOutcome = claimController.requestClaim(activeSession)

    override fun consumeHardwareReset(): Boolean = claimController.consumeHardwareReset()

    /** Test-only, no production caller -- see [UsbClaimControllerImpl.shutdownExecutorForTest]. */
    internal fun shutdownExecutorsForTest() {
        joinActivationThreadForTest()
        claimController.shutdownExecutorForTest()
        controlWriter.shutdownExecutorForTest()
        manualClaimExecutor.shutdownNow()
    }

    /**
     * Test-only, no production caller. Drains [manualClaimExecutor] first -- [setManualClaim]
     * dispatches there before ever touching [claimController] -- then
     * [UsbClaimControllerImpl.awaitClaimSchedulerIdleForTest] so a `setManualClaim`-triggered
     * [releaseClaim]'s own further scheduling has settled too.
     */
    internal fun awaitClaimSettledForTest() {
        manualClaimExecutor.submit {}.get(DRAIN_TIMEOUT_SECONDS_FOR_TEST, TimeUnit.SECONDS)
        claimController.awaitClaimSchedulerIdleForTest()
    }

    /**
     * Schedules handing the interface back to the kernel's own driver after [delayMs] (see
     * [UsbAudioTuning.RELEASE_GRACE_MS]), canceling any release already pending -- so a
     * [requestClaim] call before the delay elapses is a pure no-op cancellation, not a real
     * reclaim. Pass 0 to release immediately (used when something -- a pause, a track that can't
     * use the DAC, the player itself -- is definitely, not just momentarily, done with it).
     *
     * [awaitAndroidTakeover] only changes whether *this call* blocks on the device-takeover wait
     * before returning -- a caller with its own next step that depends on Android having actually
     * recognized the device (e.g. [RoutingAudioSink.resolveForConfigure] about to let a fallback
     * track's `configure()` proceed) needs that. Every real release gets verified either way, so
     * a caller that doesn't need to block still gets a definitive log confirming -- or, on
     * timeout, warning -- whether the kernel actually took the device back, rather than silently
     * trusting the release call. See [UsbClaimController] for the actual claim/release mechanics
     * and that wait.
     *
     * [deactivateOnTimeout] should only be `true` when a concrete track genuinely needs this
     * device to reach HAL right now (currently only [RoutingAudioSink.resolveForConfigure]'s
     * fallback branch) -- see [UsbClaimController.releaseClaim]'s own doc comment for why every
     * other caller should leave it `false`.
     */
    // No default values here -- Kotlin forbids an override from redeclaring the defaults its
    // interface method already has (see UsbAudioManager.releaseClaim); internal call sites below
    // that used to lean on them now spell out all three arguments explicitly.
    override fun releaseClaim(delayMs: Long, awaitAndroidTakeover: Boolean, deactivateOnTimeout: Boolean) {
        claimController.releaseClaim(delayMs, awaitAndroidTakeover, deactivateOnTimeout)
    }

    override val interfaceClaimed: StateFlow<Boolean> = claimController.claimedState

    // Dedicated, same reasoning as UsbControlWriterImpl.volumeExecutor: setManualClaim can block
    // on real USB I/O (requestClaim always does; releaseClaim's awaitAndroidTakeover=true below
    // does too) and is driven by a Settings UI toggle on the caller's own thread, which must not
    // block on that round trip.
    private val manualClaimExecutor =
        Executors.newSingleThreadExecutor { r -> Thread(r, "UsbAudioManager-manualClaim").apply { isDaemon = true } }

    override fun setManualClaim(claimed: Boolean) {
        manualClaimExecutor.execute {
            if (claimed) {
                requestClaim()
            } else {
                // awaitAndroidTakeover=true: this call exists specifically so interfaceClaimed
                // reflects reality once it flips, not just the intent to release -- see this
                // function's own doc comment on UsbAudioManager. deactivateOnTimeout stays false:
                // a manual release that doesn't get confirmed is still just a release, not a
                // reason to tear down the whole session the way a track that genuinely needs HAL
                // right now would.
                releaseClaim(delayMs = 0, awaitAndroidTakeover = true, deactivateOnTimeout = false)
            }
        }
    }

    // Prefer 24-bit on initial session activation when the DAC offers >=24-bit alt-settings, rather
    // than pinning alt=1 (16-bit) until a format change occurs.
    @Volatile private var preferredBitResolution: Int = 24

    /**
     * The single source of truth for where this device's activation is at -- see [SessionState]'s
     * own doc comment for the three states. [activeSession]/[activeFormat]/[activeRateHz]/
     * [activeSink]/[isActivating] below are read-only views derived from this one field, not
     * separately-mutable fields of their own. Written by [activateDac] (success path),
     * [settleActivation] (failure path, or a concurrent [deactivateDac] already settled it),
     * [deactivateDac] itself, and a handful of single-field `copy()` updates
     * ([ensureFormatActive], [clearActiveFormatOnReclaim], [resolveActiveSink], [UsbAbxTester])
     * that only make sense while already [SessionState.Active].
     *
     * Backed by an [AtomicReference], not a bare `@Volatile` field: several of the sites below
     * only ever touch one field of the current [SessionState.Active] (format, rateHz, sink) via
     * a check-then-copy-then-set, and `@Volatile` alone only guarantees cross-thread visibility,
     * not atomicity of that read-modify-write -- two such updates racing from different threads
     * (e.g. [ensureFormatActive]'s own write racing [clearActiveFormatOnReclaim]'s) could
     * silently lose one side's change. [updateActiveSessionState] below runs every one of those
     * through [AtomicReference.updateAndGet]'s CAS retry loop instead, so a losing attempt
     * reapplies its own transform against the winner's result rather than being discarded.
     */
    //
    // Transitions between states are tied to the activation that makes them (#144): each
    // [runActivation] publishes its own [SessionState.Activating] instance with compareAndSet
    // from Idle, and only that same instance (compared by identity -- it's a data class, so two
    // activations for one device are equal but not the same) may move on to Active or back to
    // Idle. [deactivateDac] takes whatever is there with getAndSet. So there's no setter: every
    // transition is one of those.
    private val sessionStateRef = AtomicReference<SessionState>(SessionState.Idle)
    private val sessionState: SessionState
        get() = sessionStateRef.get()

    /**
     * Atomically applies [transform] to the current state iff it's currently
     * [SessionState.Active] right now -- a no-op otherwise (e.g. a reclaim/format-switch callback
     * firing after the session already deactivated). See [sessionStateRef]'s own doc comment for
     * why this exists instead of each call site doing its own check-then-copy-then-set.
     */
    private fun updateActiveSessionState(transform: (SessionState.Active) -> SessionState.Active) {
        sessionStateRef.updateAndGet { current -> if (current is SessionState.Active) transform(current) else current }
    }

    // [awaitActivation]'s own "is there still something to wait for" signal -- deliberately not
    // derived from sessionState's own type (as it used to be, via SessionState.Activating's own
    // `settled` field). activateDac() flips sessionState to Active partway through its own body
    // (right after building the session, well before its tail claimController.markAlreadyClaimed/
    // releaseClaim(awaitAndroidTakeover=true) calls finish, further down) -- a caller's
    // awaitActivation() landing in that gap saw sessionState already Active, concluded there was
    // nothing left to await, and returned immediately while that tail claim-release was still
    // genuinely in flight on the background thread. Confirmed, reproduced: a caller's own
    // immediately-following requestClaim()/releaseClaim() then raced that same tail call over
    // interfaceClaimed and the Feature Unit's real hardware state, non-deterministically.
    // Set/cleared only in runActivation's own background thread, bracketing the *entire*
    // activateDac() call (see its own finally block) rather than just the part of it that happens
    // to run before sessionState's own transition.
    // An AtomicReference so an activation clears only its own (#144): a superseded activation
    // still finishing must not clear the one a newer runActivation has set.
    private val pendingActivationSettledRef = AtomicReference<CompletableDeferred<Unit>?>(null)
    private val pendingActivationSettled: CompletableDeferred<Unit>?
        get() = pendingActivationSettledRef.get()

    private val activeSession: UsbAudioSession?
        get() = (sessionState as? SessionState.Active)?.session

    private val activeFormat: UacStreamFormat?
        get() = (sessionState as? SessionState.Active)?.format

    // Only ever meaningful once a session is Active -- see SessionState.Active.rateHz's own doc
    // comment for why nothing outside that state ever needs to read this.
    private val activeRateHz: Int
        get() = (sessionState as? SessionState.Active)?.rateHz ?: UsbAudioTuning.SUPPORTED_SAMPLE_RATE_HZ

    // A host app building more than one audio renderer (e.g. a preferred decoder plus a
    // fallback), each wrapping its own RoutingAudioSink -- both get queried
    // (supportsFormat/getFormatSupport, and apparently position) by ExoPlayer's renderer
    // machinery, not just whichever one actually ends up streaming. resolveActiveSink() returning
    // a *fresh* UsbAudioSink per call meant each RoutingAudioSink got its own, separate instance:
    // one got genuinely configured and streamed correctly, but the other sat forever unconfigured
    // (sampleRateHz=0), and its getCurrentPositionUs() dutifully reporting
    // AudioSink.CURRENT_POSITION_NOT_SET (Long.MIN_VALUE) seems to be exactly what corrupted the
    // player's overall position tracking -- observed as it jumping to nonsense values like
    // -999999475 before stalling. Caching a single instance per session, shared across both
    // RoutingAudioSinks, means whichever one actually gets used reports real progress to *both*
    // callers.
    private val activeSink: AudioSink?
        get() = (sessionState as? SessionState.Active)?.sink

    private val isActivating: Boolean
        get() = sessionState is SessionState.Activating

    /**
     * Clears a stale cached alt-setting selection after [UsbClaimController] reclaims the
     * interface back from the kernel -- see [SessionState.Active.format]'s doc comment. A no-op
     * if nothing is [SessionState.Active] right now.
     */
    private fun clearActiveFormatOnReclaim() {
        updateActiveSessionState { it.copy(format = null) }
    }

    private val _blockPlayback = MutableStateFlow(false)
    /**
     * True whenever a host UI's play control should hold off starting playback rather than let
     * it land on [PlaybackRoute.Fallback] purely because [activateDac] hasn't finished yet --
     * specifically: [UsbDacPreferences.enabled] and [UsbDacPreferences.bitPerfectMode] are both
     * on (the exact condition [resolveActiveSink] itself gates on) *and* an activation triggered
     * by [refresh]/[retryActivation] is currently in flight. False the rest of the time,
     * including whenever there's no DAC in the picture at all, so a host UI binding its play
     * button to this costs nothing outside the one real race window.
     *
     * This exists because [awaitActivation]'s fixed timeout is a guess against real, variable
     * hardware-activation latency -- confirmed, reproduced on real hardware: a measured
     * attach-to-"DAC session ready" activation took 5.24s end to end, close enough to the (then
     * 4000ms, since bumped to 8000ms) bound that a restore landing unluckily close to
     * activation's start could still time out early and legitimately fall back for just the
     * first track. A host UI that disables its own play control on this instead -- actually
     * waiting for activation rather than racing a number -- doesn't have that failure mode at
     * all, at the cost of the user seeing the control briefly disabled instead of silent fallback.
     */
    override val blockPlayback: StateFlow<Boolean> = _blockPlayback.asStateFlow()

    /** Recomputes [blockPlayback] from current settings and activation state. */
    private fun updateBlockPlayback() {
        _blockPlayback.value = usbSettings.enabled && usbSettings.bitPerfectMode && isActivating
    }

    /**
     * Runs [activateDac] on a dedicated background daemon thread, moving [sessionState] into
     * [SessionState.Activating] around it and back out via [settleActivation] (see
     * [pendingActivationSettled] for the separate, [awaitActivation]-facing completion signal,
     * which deliberately brackets the *whole* call, not just the part of it [sessionState]'s own
     * type reflects) -- the single place both [ensureActivated] and
     * [retryActivation] dispatch activation from, so neither signal can drift out of sync with
     * whether a background activation is actually running.
     *
     * Also the single place [activationAttemptedFor] gets marked, not just [ensureActivated]'s
     * own lazy path -- confirmed, reproduced: a session last (re)activated via [retryActivation]
     * (which calls this directly, bypassing [ensureActivated]'s guard entirely) left
     * [activationAttemptedFor] unset for this attachment, so the instant [activeSession] went
     * null again (e.g. [UsbClaimController]'s own timeout-escalation calling [deactivateDac]),
     * the very next per-buffer [resolveActiveSink] call's [ensureActivated] check saw no record
     * of a prior attempt and immediately reclaimed the interface -- winning the race against
     * Android's HAL recognizing the just-freed device every single time, since that reclaim is
     * synchronous and HAL's recognition never is. Marking it here instead means a device that's
     * been tried at all during this attachment, by any path, stays left alone until the user's
     * own retry/replug, exactly as [ensureActivated]'s "once per attachment" doc comment already
     * claimed it would.
     */
    private val activationWorkerLock = Any()

    @Synchronized
    private fun runActivation(device: UsbDevice) {
        val activating = SessionState.Activating(device)
        // Only from Idle: two callers (the player thread's resolveActiveSink/triggerActivation
        // and discovery on the main thread) racing past ensureActivated's Idle check, or a
        // retryActivation landing while an activation is already running, must not each start
        // one -- the loser's session would never be closed (#144).
        if (!sessionStateRef.compareAndSet(SessionState.Idle, activating)) {
            L.i("runActivation: an activation is already running or a session is active -- not starting another")
            return
        }
        activationAttemptedFor = device.deviceName
        val deferred = CompletableDeferred<Unit>()
        pendingActivationSettledRef.set(deferred)
        updateBlockPlayback()
        activationThread =
            Thread {
                    try {
                        synchronized(activationWorkerLock) {
                            if (sessionStateRef.get() === activating) activateDac(device, activating)
                        }
                    } finally {
                        settleActivation(activating)
                        deferred.complete(Unit)
                        pendingActivationSettledRef.compareAndSet(deferred, null)
                    }
                }
                .apply {
                    isDaemon = true
                    start()
                }
    }

    // Test-only: this raw Thread has no production join/shutdown path (fire-and-forget is the
    // whole point in production -- see runActivation's own doc comment). A caller that only
    // ever uses triggerActivation() without also awaitActivation()-ing (or one whose
    // awaitActivation() legitimately timed out) can leave this thread still running past the end
    // of a test method, where it goes on to mutate a by-then-torn-down manager instance's own
    // fields -- harmless for THAT instance, but it keeps the JVM busier than a real test run ever
    // is, measurably widening the scheduling window other tests' own leaked threads race against.
    @Volatile private var activationThread: Thread? = null

    internal fun joinActivationThreadForTest(timeoutMs: Long = 2000) {
        activationThread?.join(timeoutMs)
    }

    internal fun activationThreadForTest(): Thread? = activationThread

    internal fun activeSessionForTest(): UsbAudioSession? = activeSession

    /**
     * Called when a background [activateDac] call returns, success or failure. Moves back to
     * Idle only if the state is still this activation's own [activating] -- the failure case.
     * Anything else (it reached Active, a [deactivateDac] already took it, or a newer activation
     * has started since) is left alone; before #144 this cleared any Activating, a newer
     * activation's included.
     */
    private fun settleActivation(activating: SessionState.Activating) {
        sessionStateRef.compareAndSet(activating, SessionState.Idle)
        updateBlockPlayback()
    }

    private var started = false
    // The device name [ensureActivated] has already tried activation for during its current
    // attachment, successfully or not -- same pruning/re-eligibility pattern as
    // [permissionRequestedFor] (see its own comment), so a replug gets a fresh automatic attempt
    // but a device that's just sitting there, already tried and failed (or already activated),
    // doesn't retry on every single track's resolveActiveSink() call.
    private var activationAttemptedFor: String? = null
    @Volatile private var failedStreamDevice: String? = null
    private var configuredPlaybackItem: Any? = null

    @Synchronized
    override fun onPlaybackItemConfigured(itemKey: Any) {
        if (configuredPlaybackItem == itemKey) return
        configuredPlaybackItem = itemKey
        val failed = failedStreamDevice ?: return
        if (usbSettings.enabled && sessionState == SessionState.Idle &&
            activationAttemptedFor == failed && deviceDiscovery.devices.value.any {
                it.device.deviceName == failed && it.hasPermission
            }) {
            // Let normal play/configure attempt this device once, without prompting for permission.
            activationAttemptedFor = null
        }
    }

    // Only UsbAudioTuning.ACTION_VOLUME_CHANGED -- device attach/detach/permission broadcasts are
    // UsbDeviceDiscovery's own receiver now (see its class doc comment for why this one stayed
    // separate rather than folding into it).
    private val volumeChangeReceiver =
        object : BroadcastReceiver() {
            override fun onReceive(ctx: Context, intent: Intent) {
                if (usbSettings.hardwareVolumeEnabled && intent.action == UsbAudioTuning.ACTION_VOLUME_CHANGED &&
                    intent.getIntExtra(UsbAudioTuning.EXTRA_VOLUME_STREAM_TYPE, -1) == AudioManager.STREAM_MUSIC) {
                    volumeController.onStreamMusicChanged(
                        audioManager.getStreamVolume(AudioManager.STREAM_MUSIC))
                }
            }
        }

    /** Begins listening for USB device attach/detach/permission events. Call once at startup. */
    override fun start() {
        if (started) return
        started = true
        usbSettings.registerListener(this)
        deviceDiscovery.start()

        val filter = IntentFilter(UsbAudioTuning.ACTION_VOLUME_CHANGED)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.registerReceiver(volumeChangeReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag") context.registerReceiver(volumeChangeReceiver, filter)
        }
    }

    /** Requests permission to use [device]. The result arrives asynchronously via broadcast. */
    override fun requestPermission(device: UsbDevice) = deviceDiscovery.requestPermission(device)

    /**
     * Waits, bounded by [timeoutMs], for the most recently started [activateDac] to finish --
     * see [SessionState.Activating]'s doc comment for why a caller about to start playback would
     * want this. A no-op (returns immediately) if nothing's currently activating, so this costs
     * nothing outside the actual race window (right after a permission grant, a device
     * reattachment, or anything else that re-triggers [activateDac]). Deliberately doesn't
     * report success/failure -- the caller should just proceed with playback either way;
     * [resolveActiveSink] returning null (e.g. activation genuinely failed, or there's no DAC at
     * all) falls back exactly as if this had never been called.
     *
     * [resolveActiveSink] already calls this internally when triggering, so most callers don't
     * need to -- this stays public for a caller that specifically wants to wait *before* doing
     * anything else (e.g. [ExoPlaybackStateHolder][org.oxycblt.auxio.playback.service.ExoPlaybackStateHolder]'s
     * cold-launch restore path awaits once up front rather than letting the first per-track
     * triggering [resolveActiveSink] call absorb the wait on its own).
     *
     * [timeoutMs] default was 4000, bumped to 8000: a real measured attach-to-"DAC session
     * ready" activation on real hardware (FiiO Snowsky Tiny A) took 5.24s end to end (permission
     * grant -> topology parse -> clock set -> settle). 4000ms was tighter than that, so a
     * cold-launch restore landing close to activation's start could time out ~1s early and
     * legitimately fall back to HAL for just the first track, self-correcting on the very next
     * one once [activeSink] was populated -- confirmed, reproduced via real-hardware logcat
     * timing. Not a correctness bug (it always recovers), but a user-visible first-track
     * inconsistency; 8000ms gives real margin over the measured worst case.
     */
    override suspend fun awaitActivation(timeoutMs: Long) {
        val deferred = pendingActivationSettled ?: return
        withTimeoutOrNull(timeoutMs) { deferred.await() }
    }

    /**
     * Kicks off [runActivation] if nothing has tried activating the current permitted device yet
     * -- called by [resolveActiveSink] (with `trigger = true`) right before [awaitActivation], so
     * the *first* real attempt to use bit-perfect playback is what triggers the actual
     * USB-interface claim, not merely having the app open with permission already granted. See
     * [permissionRequestedFor]'s sibling field [activationAttemptedFor] for why this doesn't also
     * retry forever on a device that's already been tried (successfully or not) -- that's still
     * [retryActivation]'s job, or a replug's.
     *
     * This is deliberately lazy where the old eager-on-permission-grant trigger wasn't: activating
     * forcibly evicts the kernel's own ALSA driver from the interface to read descriptors/volume
     * range, which tears down and recreates that device's ALSA PCM node -- confirmed, reproduced:
     * merely opening this app (never pressing play, never touching bit-perfect mode) was enough
     * to silence another app's audio on the same device for up to a minute while the kernel
     * re-settled, purely as a side effect of having been opened at all. Deferring the claim to an
     * actual playback attempt means that disruption only happens when something's genuinely about
     * to use the DAC, the same real cost already paid on every cold activation today.
     *
     * "Opened at all" turned out to still include a *paused* app-launch state restore -- confirmed,
     * reproduced: [RoutingAudioSink.configure] (and the format queries that precede it) run during
     * `Player.prepare()` whether or not `playWhenReady` is true, so this was still reachable, and
     * thus still evicted another app's in-progress use of the device, from a cold launch that never
     * pressed play at all. [resolveActiveSink]'s `trigger` parameter is what actually closes that
     * gap now -- this function itself didn't change, only who's allowed to reach it.
     */
    private fun ensureActivated() {
        if (sessionState != SessionState.Idle) return
        if (!usbSettings.enabled) return
        val device = deviceDiscovery.devices.value.firstOrNull { it.hasPermission } ?: return
        if (device.device.deviceName == activationAttemptedFor) return
        runActivation(device.device)
    }

    /**
     * Non-blocking counterpart to passing `trigger = true` into [resolveActiveSink] -- kicks off
     * [ensureActivated] without also waiting on [awaitActivation] (whose own default timeout is
     * 8 seconds), for a caller that has genuine play intent but can't afford that bounded block
     * before it can even start producing sound.
     *
     * [RoutingAudioSink.play] is exactly that caller: [RoutingAudioSink.current]'s own liveness
     * re-check only ever calls into [UsbAudioManager] when the existing delegate is *already* a
     * USB sink (see its own doc comment) -- never when sitting on [RoutingAudioSink.fallback], which
     * is exactly the state a paused state-restore's [resolveForConfigure] call deliberately leaves
     * things in now (see [ensureActivated]'s doc comment on why that call no longer triggers
     * either). Without something else triggering activation, a genuine play press landing in that
     * state had no path left to ever upgrade to USB at all -- confirmed, reproduced: play started
     * immediately on HAL and stayed there, since nothing ever re-ran [resolveForConfigure] for an
     * unchanged track on a plain pause/play resume. Calling this here, fire-and-forget, lets
     * [activeSession] -- and so [controlState] -- flip in the background exactly as it would for a
     * DAC plugged in mid-track, which [ExoPlaybackStateHolder][org.oxycblt.auxio.playback.service.ExoPlaybackStateHolder]'s
     * `forceReconfigureOnDacStateChange` already watches for and upgrades on, without this call
     * itself blocking the first audible frame on HAL while that happens.
     */
    override fun triggerActivation() = ensureActivated()

    /**
     * Returns an [AudioSink] wired to the active DAC session, or null if none is ready -- or if
     * [UsbDacPreferences.bitPerfectMode] is off, or the device isn't [isBitPerfectCapable]. A device
     * can be fully activated (Controls/Capabilities usable) without ever being used for actual
     * playback: [RoutingAudioSink] falls back to normal Android audio output whenever this
     * returns null, same mechanism as a genuinely absent/unplugged device, and it already
     * re-checks this on every track (see its own liveness re-validation), so toggling bit-perfect
     * mode takes effect on the very next [RoutingAudioSink.configure] call.
     *
     * [trigger] gates whether this also kicks off (and, if already in flight, blocks bounded via
     * [awaitActivation] on) [ensureActivated] when nothing's activated yet, rather than always
     * doing so unconditionally -- [RoutingAudioSink] passes its own `isPlaying` here, true for
     * every call made with genuine, current playback intent (including every buffer handled while
     * actively playing, so a device that becomes available *during* fallback playback still gets
     * picked up the same way it always did) and false for a merely-preparing-but-paused track
     * (e.g. an app-launch state restore) or a pure format-capability query, neither of which should
     * themselves provoke the eviction activation causes -- see [ensureActivated]'s own doc comment
     * for the concrete bug this closes. Blocking (bounded) on an in-flight [activateDac] *before*
     * checking capability/session state, not after, still matters whenever [trigger] is true and
     * something actually is in flight -- otherwise this would race any caller, not just the one
     * that happens to remember to await first. Confirmed, reproduced on real hardware: a device
     * reattachment's background [activateDac] has no caller-side await covering it at all (unlike
     * the one call site that was patched for the original cold-launch version of this race), so a
     * track change or play press landing in that window lost the race every time, with zero
     * recovery short of a manual track change -- this closes the gap for every triggering call at
     * once instead of patching each one individually. Only blocks the one call that actually hits
     * the race window: [activeSink] (the common case) is still a zero-cost return above the await,
     * and the await itself is already a no-op when nothing's activating.
     *
     * Returns a plain [DefaultAudioSink] built with a [UsbAudioOutputProvider] rather than a
     * hand-rolled `AudioSink` -- see [UsbAudioOutput]'s doc comment for why.
     */
    fun invalidateAudioSink() {
        updateActiveSessionState { it.copy(sink = null) }
    }

    override fun resolveActiveSink(trigger: Boolean): AudioSink? {
        // Re-check entitlement-backed preferences BEFORE returning a cached raw USB sink.
        if (!usbSettings.enabled || !usbSettings.bitPerfectMode) return null
        activeSink?.let { return it }
        if (trigger) {
            ensureActivated()
            runBlocking { awaitActivation(8000L) }
        }
        // Active is published before discovery returns its temporary interface claim to Android.
        // Do not race that hand-back with the player's first real streaming claim.
        if (pendingActivationSettled?.isCompleted == false) return null
        // While an ABX test is running, rollAbxTrial() -- called by RoutingAudioSink right
        // before this -- already decided this track's route; substitute that for the user's own
        // bitPerfectMode toggle so the test actually controls what plays, not just what's shown.
        val bitPerfectWanted = if (usbSettings.abxTestMode) abxTester.groundTruth.value == true else usbSettings.bitPerfectMode
        if (!bitPerfectWanted || !isBitPerfectCapable()) return null
        val session = activeSession ?: return null
        val processors = audioProcessorsProvider()
        val builder = androidx.media3.exoplayer.audio.UsbPcmAudioSink.Builder(context)
            .setAudioOutputProvider(
                UsbAudioOutputProvider(this, session, usbSettings, realBitsPerSample, usbSpeedOf(session)))
            .setEnableFloatOutput(true)
        if (processors.isNotEmpty()) {
            builder.setAudioProcessors(processors)
        }
        return builder
            .build()
            .also { sink -> updateActiveSessionState { it.copy(sink = sink) } }
    }

    /** See [UsbAudioManager.reportFeedbackRateMismatch] (#124). */
    override fun reportFeedbackRateMismatch(requestedHz: Int, observedHz: Int) {
        diagnosticLogger.log(
            "Warning: feedback says the device runs at $observedHz Hz, not the requested $requestedHz Hz " +
                "-- the clock change may not have taken effect")
        _controlState.update { it?.copy(feedbackRateMismatchHz = observedHz) }
    }

    /** See [UacStreamFormat.needsImplicitFeedback] (#133). */
    private fun logIfImplicitFeedback(format: UacStreamFormat) {
        if (!format.needsImplicitFeedback) return
        val message =
            "alt=${format.alternateSetting} is Asynchronous with no feedback endpoint (implicit feedback, " +
                "not supported): streaming at the nominal rate, so periodic clicks from clock drift are possible"
        L.w("UsbAudioManager: $message")
        diagnosticLogger.log("Warning: $message")
    }

    /**
     * [session]'s negotiated USB speed, for [UsbAudioOutputProvider]'s packet-size check (#130).
     * Null when it can't be read -- including when the native library isn't loaded, as in JVM
     * unit tests -- which makes the provider skip that check rather than reject formats on a
     * guess.
     */
    private fun usbSpeedOf(session: UsbAudioSession): Int? =
        runCatching { UsbNativeBridgeImpl.getUsbSpeed(session.connection.fileDescriptor) }
            .onFailure { L.w(it, "UsbAudioManager: couldn't read USB speed; skipping packet-size checks") }
            .getOrNull()

    /**
     * Switches the DAC's active alt-setting to [format] if it isn't already, and records
     * [sampleRateHz] as the real currently-active rate -- called by
     * [UsbAudioOutputProvider.getAudioOutput] for every track, so a library mixing standard
     * 16-bit tracks with 24-bit hi-res ones (or different sample rates) gets a device format
     * that actually matches *each* track, rather than being stuck with a single bit depth for the
     * whole session (either corrupting the other, byte-misaligned -- confirmed, reproduced as
     * loud hissing -- or rejecting it outright).
     *
     * [activeRateHz]/[controlState]'s sample rate used to only ever get set once, by
     * [activateDac] at startup -- harmless before this session's per-track dynamic format
     * switching existed (every track genuinely did stream at the same rate activateDac picked),
     * but once tracks could switch rate on their own, the Settings screen kept showing that
     * stale startup rate forever after, even while actually playing something else entirely.
     */
    override fun ensureFormatActive(format: UacStreamFormat, sampleRateHz: Int): Boolean {
        val session = activeSession ?: return false
        // Switching the alt-setting is itself a claimed-interface operation -- make sure we
        // actually hold it before trying, rather than assuming whatever called us already did.
        // UsbAudioOutput's own construction (right after this returns) needs it held too, so
        // this must succeed before selectFormat, not be left for later.
        if (requestClaim() == ClaimOutcome.FAILED) return false
        // Compare, select and record as one step: two callers (a track change -- the old
        // output's activation and the new output's provider) interleaving here could leave the
        // cached format recording one alt-setting while the device is on the other, and the next
        // call would then skip selectFormat() and stream on the wrong one (#146). The session's
        // device-sequence lock rather than one of our own, because an output's relock also moves
        // the alt-setting (to alt 0 and back to its own format, around the clock change) and
        // holds that lock while it does (#143). The cost: a new track's getAudioOutput() can wait
        // for an old output's relock to finish.
        return session.deviceSequenceLock.withLock {
            val previousConfig = activeFormat?.let { ActiveStreamConfig(it, activeRateHz) }
            val newConfig = ActiveStreamConfig(format, sampleRateHz)
            val configChanged = previousConfig != newConfig
            var ok = true
            if (configChanged) {
                // Re-selecting the alt-setting -- even to the *same* alternateSetting value when
                // only the sample rate changed, not the bit depth -- always issues a real
                // SET_INTERFACE request (UsbDeviceConnection.setInterface never short-circuits a
                // same-value call), which resets the device's endpoint, flushing whatever's still
                // sitting in its internal FIFO from the previous rate. Without this, a same-alt
                // rate-only change (e.g. 24-bit 44.1kHz -> 24-bit 96kHz) never touched the
                // interface at all, since the old condition only re-selected on a genuine bit-depth
                // change -- confirmed, reproduced: exactly that rate-only case (not a bit-depth
                // change, which already re-selected and so was never affected) produced an audible
                // crackle right as streaming resumed, consistent with leftover samples from the old
                // rate getting flushed out of the device's FIFO at the new rate's timing instead of
                // discarded cleanly beforehand.
                //
                // Same reasoning as the identical call in activateDac(): Android's own ALSA driver
                // can race to re-claim the interface, and evicting it again right before
                // selectFormat is safe/cheap insurance against that.
                UsbAudioController.reassertKernelEviction(session)
                ok = UsbAudioController.selectFormat(session, format) == UsbAudioController.ControlWriteOutcome.Success
                if (ok) {
                    updateActiveSessionState { it.copy(format = format) }
                    diagnosticLogger.log("Switched to ${format.bitResolution}-bit (alt=${format.alternateSetting}) for upcoming track")
                    logIfImplicitFeedback(format)
                } else {
                    diagnosticLogger.log("Failed to switch to ${format.bitResolution}-bit (alt=${format.alternateSetting}) for upcoming track")
                }
            }
            if (configChanged) {
                updateActiveSessionState { it.copy(rateHz = sampleRateHz) }
                controlWriter.refreshControlState(session, activeFormat ?: format, session.device.productName ?: session.device.deviceName)
            }
            ok
        }
    }

    /**
     * Whether the active device is bit-perfect capable: its output Feature Unit was found *and*
     * its volume range was successfully read back (confirming we actually know where unity
     * gain is, rather than just assuming it) -- see [UsbControlState.volumeRange]. This is what
     * gates whether the "Bit-perfect mode" toggle is interactable at all; false if nothing is
     * active right now.
     */
    override fun isBitPerfectCapable(): Boolean =
        activeSession != null && controlState.value?.activeFormat != null

    /**
     * Reads the active session's Power Domain state right now (one of
     * [UsbAudioManager.PD_STATE_D0]/`D1`/`D2`), or null if there's no active session or this
     * device's topology has no Power Domain at all (UAC 1.0/2.0, or a UAC 3.0 device that didn't
     * declare one). A blocking USB control transfer, same as the other on-demand reads this class
     * does in response to a UI query (e.g. [setMuted]'s read-back) -- fine for an occasional
     * settings-screen refresh, not meant to be polled.
     */
    override fun getPowerDomainState(): Int? {
        val session = activeSession ?: return null
        val powerDomainId = session.topology.powerDomainId
        if (powerDomainId < 0) return null
        return UsbAudioController.getPowerDomainState(session, powerDomainId)
    }

    /**
     * Reads the active session's Clock Source frequency and valid/locked state right now, or
     * null if there's no active session or this device has no Clock Source at all (UAC 1.0 --
     * see [UacPlaybackTopology.clockSourceId]). Same blocking-read caveat as
     * [getPowerDomainState].
     */
    override fun getClockInfo(): Pair<Int?, Boolean?>? {
        val session = activeSession ?: return null
        if (session.topology.clockSourceId < 0) return null
        return UsbAudioController.getClockFrequency(session) to UsbAudioController.getClockValid(session)
    }

    /**
     * Resolves [dacActivator]'s result into [sessionState], republishes [controlState] for the
     * now-active session, and hands the interface straight back to Android's HAL (see
     * [UsbClaimController.markAlreadyClaimed]'s own doc comment for why) -- the only piece of
     * activation that still belongs here rather than in [UsbDacActivator], since it's what
     * actually adopts a freshly-activated session into this class's own state machine.
     */
    private fun activateDac(device: UsbDevice, activating: SessionState.Activating) {
        io.github.huleixin.tingyu.playback.usb.UsbExclusiveDiagnostics.observe(device) { attempt ->
            attempt.event("usb-permission-state", "permission", "observed", fields = mapOf("granted" to usbManager.hasPermission(device)))
            attempt.stage = "connection"
            val result = try { dacActivator.activate(device) } catch (error: Exception) {
                attempt.event("usb-exclusive-init", attempt.stage, "failed", "${error.javaClass.simpleName}: ${error.message}")
                null
            }
            if (result == null) {
                val label = device.productName ?: device.deviceName
                val code = attempt.failureStage.ifEmpty { "activation_failed" }
                val msg = "USB DAC（$label）${attempt.failureLabel()}"
                attempt.event("usb-exclusive-init", code, "failed", attempt.reason.ifEmpty { msg })
                io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                    category = "activation",
                    level = "ERROR",
                    message = "DAC activation failed for $label",
                    fields = mapOf(
                        "code" to "activation_failed",
                        "vid" to device.vendorId,
                        "pid" to device.productId,
                        "hasPermission" to runCatching { usbManager.hasPermission(device) }.getOrDefault(false),
                    ),
                )
                onActivationOutcome?.invoke(false, code, msg)
                return@observe
            }
            // Marked claimed before the session is published, not after (where the tail below used
            // to do it): a deactivateDac() landing after publication then sees the claim and hands
            // the hardware off properly, instead of this marking a closed session claimed afterwards.
            result.session.diagnosticAttemptId = attempt.id
            val active = SessionState.Active(result.session, result.format, result.rateHz)
            val published = synchronized(this) {
                if (sessionStateRef.get() !== activating) false
                else {
                    claimController.markAlreadyClaimed()
                    sessionStateRef.compareAndSet(activating, active)
                }
            }
            if (!published) {
                // Deactivated (USB output turned off, a retryActivation, the device detached) while
                // this activation ran. Publishing the session anyway would bring a deactivated session
                // back, or leak this one's claimed interfaces when another activation's won (#144).
                L.w("activateDac: deactivated while activating -- closing the new session")
                // This session never became current. Leave the current claim controller alone.
                UsbAudioController.release(result.session)
                attempt.event("usb-exclusive-init", "detached", "failed", "Session superseded during activation")
                return@observe
            }
            controlWriter.refreshControlState(result.session, result.format, device.productName ?: device.deviceName)
            diagnosticLogger.log("DAC session ready: ${result.format} at ${result.rateHz} Hz")
            io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                category = "activation",
                level = "INFO",
                message = "DAC session active: ${device.productName ?: device.deviceName} ${result.format.bitResolution}-bit/${result.rateHz}Hz",
                fields = mapOf(
                    "vid" to device.vendorId,
                    "pid" to device.productId,
                    "bitResolution" to result.format.bitResolution,
                    "rateHz" to result.rateHz,
                ),
            )
            onActivationOutcome?.invoke(true, "active", "")
            attempt.event("usb-exclusive-init", "ready", "success", fields = mapOf("rateHz" to result.rateHz, "bitDepth" to result.format.bitResolution))
            logIfImplicitFeedback(result.format)
            val (quirks, quirkSource) = UsbDeviceQuirks.resolve(device.vendorId, device.productId)
            if (quirks.isNotEmpty()) {
                diagnosticLogger.log("Device quirks in effect: ${quirks.joinToString()} ($quirkSource)")
            }

            // UsbAudioController.activate() (and selectFormat, inside dacActivator) claimed the
            // interface to do this one-time discovery/setup, but nothing's actually playing yet --
            // holding onto that claim here would mean Android's own USB-audio HAL (and every other
            // app) stays locked out of a device the host app has merely *plugged in*, not even
            // pressed play on. Hand it straight back; requestClaim() re-evicts and re-claims it the
            // moment real playback actually starts.
            //
            // awaitAndroidTakeover=true here, not just the plain release RoutingAudioSink's other
            // callers use: this runs on activateDac's own background thread (see runActivation),
            // right after a fresh permission grant -- exactly when some *other* app is most likely to
            // try to open this device next, well before anything of ours has started streaming to
            // race it instead. Without this, a track opened by another app inside the ~100-300ms gap
            // before Android's own UsbAlsaManager catches up to the just-released device silently
            // succeeds routed to the speaker instead, and Android never revisits that choice for it
            // -- confirmed, reproduced: opening another app's player right after granting permission,
            // before ever pressing play in this app at all. (The claim was marked as ours above.)
            if (activeSession === result.session) {
                releaseClaim(delayMs = 0, awaitAndroidTakeover = true, deactivateOnTimeout = false)
            }
        }
    }

    /**
     * Changes which bit resolution to prefer and immediately re-activates with it, if a format
     * at that resolution exists on the current device (falls back to whatever's first otherwise
     * -- see where [preferredBitResolution] is consulted in [UsbDacActivator]).
     */
    override fun setPreferredBitResolution(bitResolution: Int) {
        preferredBitResolution = bitResolution
        diagnosticLogger.log("Preferred format set to ${bitResolution}-bit, re-activating")
        requestActivation(reconfigure = true)
    }

    /**
     * Also clears [capabilities], not just [controlState] -- a caller disabling USB DAC output
     * via [onUsbEnabledChanged] used to call this alone and leave [capabilities] (and therefore
     * the Capabilities settings screen, and the one-line summary on the main USB screen) showing
     * the *previous* session's device info indefinitely, since nothing else in the app clears it
     * once set. Confirmed: the device-detach path already had to work around exactly this by
     * clearing [capabilities] itself right after calling this function -- that workaround is now
     * redundant and removed, since every caller gets the correct behavior from here instead.
     */
    @Synchronized
    private fun deactivateDac() {
        // Takes the state in one step, so two concurrent calls (a settings change and a fatal
        // stream error) can't both close the same session; the second finds Idle (#144). An
        // Activating taken here has no session yet -- its activation sees it's gone and closes
        // its own session when it finishes (see activateDac).
        val session = (sessionStateRef.getAndSet(SessionState.Idle) as? SessionState.Active)?.session
        closeSession(session)
        updateBlockPlayback()
        _controlState.value = null
        _capabilities.value = null
        // The whole session is genuinely done (device unplugged, or USB DAC output turned off)
        // -- UsbAudioOutput.pause()/release() already toggle this track off during ordinary
        // pause/track-skip, but this is the one path that also needs to free its native
        // AudioTrack resource outright, not just leave it paused indefinitely.
        synchronized(directPlaybackTrackLock) {
            directPlaybackTrack?.release()
            directPlaybackTrack = null
        }
    }

    /**
     * Closes [session] (or, with null, just resets the claim state). Cancels pending releases,
     * forces the hardware to the HAL-handoff level if still claimed (see that function's doc
     * comment for the silent-fallback bug that prevents), marks the claim gone and records the
     * device for the takeover wait -- under the claim controller's lock, so a release on its
     * scheduler can't interleave (#142) -- then releases the interfaces and the connection.
     */
    private fun closeSession(session: UsbAudioSession?) {
        try {
            session?.retireIsoStream()
            claimController.releaseForDeactivation(session)
        } finally {
            if (session != null) {
                UsbAudioController.release(session)
                io.github.huleixin.tingyu.diagnostics.DiagnosticLog.event(
                    "audio", "info", "usb-exclusive-session-close",
                    org.json.JSONObject().put("status", "completed")
                        .put("attemptId", session.diagnosticAttemptId)
                        .put("vid", session.device.vendorId).put("pid", session.device.productId))
            }
        }
    }

    /**
     * Re-runs DAC activation for whatever USB audio device is currently attached. Requests
     * permission if needed, or re-activates directly if already permitted -- the manual escape
     * hatch for forcing an activation attempt right now: [ensureActivated]'s own lazy trigger
     * only ever tries a given attachment once (see [activationAttemptedFor]), so a device that
     * failed to activate, or one the user wants to inspect (Capabilities screen) without first
     * pressing play anywhere, has no other way to retry short of unplugging the device or
     * restarting the app. Not debug-only despite the name this used to have -- called from real
     * user-facing paths ([setPreferredBitResolution], [onUsbEnabledChanged]), not just testing.
     */
    override fun retryActivation() {
        requestActivation(reconfigure = false)
    }

    @Synchronized
    private fun requestActivation(reconfigure: Boolean) {
        if (!usbSettings.enabled) {
            L.i("retryActivation: USB DAC output is disabled in settings")
            return
        }
        val device = deviceDiscovery.devices.value.firstOrNull()
        if (device == null) {
            L.w("retryActivation: no USB audio device attached")
            return
        }
        if (!device.hasPermission) {
            L.i("retryActivation: requesting permission for ${device.displayName}")
            requestPermission(device.device)
            return
        }
        // An explicit retry while activation is in progress is another signal for the same
        // device, not a request to cancel and supersede the in-flight attempt.
        if (sessionStateRef.get() is SessionState.Activating || pendingActivationSettled?.isCompleted == false) {
            L.i("retryActivation: activation already in progress for ${device.displayName}; coalescing")
            return
        }
        if (!reconfigure && activeSession?.device?.deviceName == device.device.deviceName) return
        L.i("retryActivation: activating DAC session for ${device.displayName}")
        // Only replace an established session. A state callback may have started activation
        // after the check above, so atomically take Active and leave Activating untouched.
        val current = sessionStateRef.get()
        if (current is SessionState.Active && sessionStateRef.compareAndSet(current, SessionState.Idle)) {
            closeSession(current.session)
            setDirectPlaybackActive(false)
            updateBlockPlayback()
            _controlState.value = null
            _capabilities.value = null
        }
        runActivation(device.device)
    }

    /**
     * [UsbDacPreferences.Listener] callback: direct USB output is an opt-in, experimental feature (it
     * claims the USB interface away from Android's own audio framework), off by default. Turning
     * it on tries to activate whatever's already attached; turning it off releases any active
     * session immediately.
     */
    override fun onUsbEnabledChanged() {
        updateBlockPlayback()
        if (usbSettings.enabled) {
            L.i("USB DAC output enabled by user, attempting activation")
            retryActivation()
        } else {
            L.i("USB DAC output disabled by user, releasing any active session")
            deactivateDac()
        }
    }

    /** [UsbDacPreferences.Listener] callback: see [blockPlayback]'s doc comment. */
    override fun onBitPerfectModeChanged() {
        updateBlockPlayback()
    }

    private val _volumeSafetyExceeded =
        MutableSharedFlow<Unit>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)
    override val volumeSafetyExceeded: SharedFlow<Unit> = _volumeSafetyExceeded.asSharedFlow()

    override fun reportVolumeSafetyViolation() {
        _volumeSafetyExceeded.tryEmit(Unit)
    }

    /**
     * [UsbDacPreferences.Listener] callback: a lowered cap must correct whatever's actually
     * playing right now, not just the next write -- otherwise "at any point in time" would only
     * hold until the next unrelated volume change or track boundary. Every write-time clamp
     * elsewhere (see [org.ostrichbat2k.usbdac.protocol.UsbAudioController.capToMaxPercent]'s call
     * sites) only re-checks when something else triggers a write; this is the one that reacts to
     * the cap itself changing. No-op if nothing's currently playing bit-perfect (no live volume
     * to correct) or the current volume is already within the new cap.
     */
    override fun onMaxVolumePercentChanged() {
        val state = controlState.value ?: return
        val current = state.volume ?: return
        val capped = UsbAudioController.capToMaxPercent(current, state.volumeRange, usbSettings.maxVolumePercent)
        if (capped != current) controlWriter.setVolume(capped, "safety_cap")
    }

    private companion object {
        // Generous on purpose, same reasoning as UsbClaimControllerImpl's own identical constant
        // -- never meant to trip in practice, just to fail loud instead of hanging a test suite.
        const val DRAIN_TIMEOUT_SECONDS_FOR_TEST = 5L

        // See buildSilentDirectPlaybackTrack's own doc comment -- content/quality genuinely don't
        // matter, so these are the cheapest values that are still a valid AudioTrack config.
        const val DIRECT_PLAYBACK_TRACK_SAMPLE_RATE_HZ = 8000
        const val DIRECT_PLAYBACK_TRACK_FRAMES = 8000 // 1 second at the rate above.
    }
}
