/*
 * Copyright (c) 2026 libusbdac Project
 * UsbClaimControllerImpl.kt is part of libusbdac.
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

package org.ostrichbat2k.usbdac.claim

import org.ostrichbat2k.usbdac.UsbAudioManager
import org.ostrichbat2k.usbdac.UsbAudioTuning
import org.ostrichbat2k.usbdac.control.UsbVolumeController
import org.ostrichbat2k.usbdac.protocol.UsbAudioController
import org.ostrichbat2k.usbdac.protocol.UsbAudioSession
import org.ostrichbat2k.usbdac.streaming.RoutingAudioSink
import org.ostrichbat2k.usbdac.streaming.UsbAudioOutput
import android.hardware.usb.UsbDevice
import android.media.AudioDeviceCallback
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.os.Handler
import android.os.Looper
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.ostrichbat2k.usbdac.diagnostics.UsbLog as L

/**
 * Everything this app decides about *who* currently holds the raw USB interface -- this app's
 * own bit-perfect streaming path, or Android's normal kernel-driver-backed USB-audio HAL -- and
 * the hand-off between them. Previously mixed into [UsbAudioManager] alongside unrelated
 * concerns (device attach/detach, format/topology activation); pulled out here for the same
 * reason [UsbVolumeController] was: this is the single most invariant-heavy piece of this
 * codebase (nearly every function below has its own "confirmed, reproduced" history), and
 * having it all in one file makes those invariants visible in one place instead of scattered
 * across a much larger file.
 *
 * Deliberately does *not* hold its own copy of "what session is currently active" -- [requestClaim]
 * takes it as an explicit parameter (safe: always called synchronously, no delay in between), while
 * [releaseClaim]'s delayed/scheduled path instead re-resolves it live, at the moment each step
 * actually runs, via [getActiveSession] -- not a snapshot frozen at the moment [releaseClaim] was
 * first called. That distinction matters: [UsbAudioManager]'s own session state can change in the
 * gap between scheduling a delayed release and it actually firing (a new device attached, the
 * session torn down), and reacting to the live state at fire-time, not a stale snapshot, is exactly
 * what the pre-extraction code already did by reading its own private field fresh every time.
 *
 * [onReclaimed], [onClaimFailed], and [onTakeoverTimeout] are all [UsbAudioManager]'s own side
 * effects (invalidating its `activeFormat` cache, tearing the session down) -- they stay
 * [UsbAudioManager]'s responsibility, just invoked from here via callback rather than inlined.
 */
internal class UsbClaimControllerImpl(
    private val audioManager: AudioManager,
    private val volumeController: UsbVolumeController,
    private val getActiveSession: () -> UsbAudioSession?,
    private val onReclaimed: () -> Unit,
    private val onClaimFailed: () -> Unit,
    private val onTakeoverTimeout: () -> Unit,
) : UsbClaimController {
    private companion object {
        // Generous on purpose: this only ever has to outlast a queued no-op plus whatever's
        // already ahead of it (at most one fast-pathed awaitAndroidOutputTakeover call, or its
        // real UsbAudioTuning.AWAIT_TAKEOVER_TIMEOUT_MS-bounded wait) -- never meant to trip in
        // practice, just to fail loud instead of hanging a test suite if it ever did.
        const val DRAIN_TIMEOUT_SECONDS_FOR_TEST = 5L
    }

    private val claimScheduler =
        Executors.newSingleThreadScheduledExecutor { r ->
            Thread(r, "UsbAudioControl-Claim").apply { isDaemon = true }
        }
    // Whether we currently hold the raw interface claim (vs. having handed it to the kernel's own
    // driver for Android's normal USB-audio HAL to use). Distinct from a session existing at all
    // -- a session can be fully discovered/activated and sitting completely unclaimed between
    // tracks, see UsbAudioManager.activateDac's tail and [releaseClaim].
    private val _claimedState = MutableStateFlow(false)
    override val claimedState: StateFlow<Boolean> = _claimedState.asStateFlow()
    @Volatile private var pendingRelease: ScheduledFuture<*>? = null
    // See UsbAudioManager.deactivateDac()'s and this class's own awaitAndroidOutputTakeover()
    // comments on this.
    @Volatile private var lastDeactivatedDevice: UsbDevice? = null
    // How many UsbAudioOutput instances currently consider themselves actively streaming (see
    // notifyStreamingStarted/Stopped) -- i.e. actually depending on the claim right now, not just
    // having asked for it once. [releaseClaim] must never release out from under one of these:
    // confirmed, reproduced, a real multi-second dropout -- a volume key press during active
    // playback ran a Settings-style mutator's background write, which unconditionally called
    // releaseClaim() afterward on the assumption nothing else needed the claim. With a track
    // genuinely streaming, that scheduled release fired ~UsbAudioTuning.RELEASE_GRACE_MS later and yanked the
    // interface out from under the still-running native thread, which only recovered once
    // DefaultAudioSink's own stall detection eventually noticed and forced a fresh
    // reconfigure/reclaim.
    //
    // AtomicInteger, not a bare @Volatile Int: notifyStreamingStarted/Stopped mutate this via a
    // plain ++/-- read-modify-write, which @Volatile alone doesn't make atomic across threads --
    // two concurrent increments/decrements can lose one side's update (classic non-atomic x++).
    // That matters here specifically because releaseClaim/doReleaseClaim gate whether it's safe
    // to release the interface on this count, so a lost update could let a release proceed while
    // a stream genuinely still depends on the claim, or block one that should have gone through.
    private val activeStreamCount = AtomicInteger(0)

    // How many beginClaimAttempt()/endClaimAttempt()-bracketed activation attempts are currently
    // in progress -- see releaseClaim's own doc comment on why this, not just activeStreamCount,
    // has to gate a concurrent release. Distinct from activeStreamCount because an attempt that's
    // still claiming/relocking hasn't called notifyStreamingStarted() yet (and may never, if it
    // fails), so activeStreamCount alone leaves exactly that window unguarded. Same
    // AtomicInteger-not-@Volatile reasoning as activeStreamCount above.
    private val claimAttemptsInFlight = AtomicInteger(0)

    // Latches a deactivateOnTimeout=true request that arrived while activeStreamCount > 0 (see
    // releaseClaim's early-return branch) so it isn't silently lost. The caller that lost that
    // race never gets to run doReleaseClaim itself -- the active stream's own eventual
    // pause()/release() is what actually triggers the real release later, with its own default
    // (false) -- so without latching here, a caller's genuine "a concrete track needs HAL to see
    // this device right now" intent would silently downgrade back to the cheap reclaim-and-remute
    // path, reintroducing the exact HAL-recognition bug this parameter exists to fix.
    @Volatile private var pendingDeactivateOnTimeout = false

    /**
     * A [releaseClaim] that lost to an in-flight claim attempt, to replay once it ends (#141). Its
     * deactivateOnTimeout goes into pendingDeactivateOnTimeout instead, which outlives this.
     */
    private data class DeferredRelease(val delayMs: Long)

    // Set when a release arrives while a claim attempt is in flight; taken by the endClaimAttempt
    // that brings the count to 0. Without it the release was dropped on the assumption that the
    // attempt's own stream would release later -- but the release very often comes *from* that
    // attempt (paused before it could start streaming, or paused/released during its phase-2
    // settle, #127), so nothing ever did and the interface stayed claimed with nothing streaming.
    // Guarded by claimLock.
    private var deferredRelease: DeferredRelease? = null

    // The one lock every claim/release decision runs under (#142). This class is driven from the
    // activation executor, the claim scheduler, the player thread and the volume/manual-claim
    // executors, and each of its decisions is a check followed by an act -- "nothing streaming
    // and no attempt in flight, so release", "not claimed, so reclaim", "read the flag, then
    // clear it". Unlocked, a beginClaimAttempt()+requestClaim() could land between
    // doReleaseClaim's check and its releaseToKernel, get ALREADY_CLAIMED (and so skip the
    // relock), and stream on an interface that had just been handed to the kernel. The USB
    // control transfers of a claim or release run under it, so the next decision sees their
    // result; only the wait for Android to take the device over (up to
    // AWAIT_TAKEOVER_TIMEOUT_MS) runs outside it. Nothing called under it takes a lock that is
    // held while calling into this class.
    private val claimLock = Any()

    // Bumped (under claimLock) by everything that supersedes a scheduled release: a newer
    // releaseClaim, requestClaim, a deactivation. A release only acts if its generation is still
    // current when it runs -- ScheduledFuture.cancel() alone can't stop one that has already
    // started and is waiting for claimLock, which then released right after the requestClaim
    // that should have cancelled it (#142).
    private var releaseGeneration = 0L

    // Test-only (#142): runs inside doReleaseClaim's locked section, after its checks and before
    // the hand-off, so a test can hold a release exactly there.
    @Volatile internal var beforeHandoffForTest: () -> Unit = {}

    // Test-only (#142): runs [block] holding claimLock, to hold a scheduled release off it.
    internal fun <T> withClaimLockForTest(block: () -> T): T = synchronized(claimLock) { block() }

    // See UsbClaimController.consumeHardwareReset's own doc comment. Set wherever
    // volumeController.prepareForHalHandoff() runs (the only place this hardware's gain gets
    // forced to a HAL-handoff level outside of a user-initiated change) -- below, in
    // doReleaseClaim -- and consumed (read-and-clear) by activateAndStream() on every call, not
    // just once a genuine RECLAIMED hand-off is reported: requestClaim() alone can't distinguish
    // "never released" from "released, then silently reclaimed back to us by
    // awaitAndroidOutputTakeover's own timeout handling" -- both report ALREADY_CLAIMED to a
    // caller resolving the claim *after* that reclaim already happened, even though the latter
    // left the Feature Unit sitting at prepareForHalHandoff's forced gain, never restored.
    @Volatile private var hardwareForcedForHandoff = false

    // Test-only: claimScheduler is a real background thread with no production shutdown path
    // (this instance is meant to live for the whole process) -- without this, a test's own
    // scheduled-but-not-yet-fired releaseClaim(delayMs > 0) (or a real doReleaseClaim() still
    // mid-flight) outlives the test method and can land during a *later*, unrelated test class's
    // run, against whatever mock is active by then. Confirmed, reproduced: this is the root cause
    // of this test suite's cross-class flakiness.
    override fun shutdownExecutorForTest() {
        claimScheduler.shutdownNow()
    }

    // Test-only: doReleaseClaim's awaitAndroidTakeover=false branch deliberately fires
    // awaitAndroidOutputTakeover() fire-and-forget on claimScheduler (see its own doc comment --
    // that's the whole point for production callers that can't afford to block). A test that
    // calls releaseClaim(awaitAndroidTakeover = false) and then immediately asserts on
    // claim/mute state is racing that background task on the very same mocks this test thread is
    // using -- confirmed, reproduced: non-deterministic ALREADY_CLAIMED-vs-RECLAIMED and
    // mute-level mismatches in UsbAudioManagerFunctionalTest, same symptom regardless of whether
    // the background task's own fast-path (getDevices() already matching) or its real latch-wait
    // path is the one that runs. claimScheduler is single-threaded, so submitting a no-op here
    // and joining it drains exactly one pending task deep -- anything already queued ahead of it,
    // including that fire-and-forget call, is guaranteed to have finished first.
    override fun awaitClaimSchedulerIdleForTest() {
        claimScheduler.submit {}.get(DRAIN_TIMEOUT_SECONDS_FOR_TEST, TimeUnit.SECONDS)
    }

    /** Called by [UsbAudioOutput] once it's actually claimed and streaming -- see [releaseClaim]. */
    override fun notifyStreamingStarted() {
        synchronized(claimLock) { activeStreamCount.incrementAndGet() }
    }

    /** The inverse of [notifyStreamingStarted] -- call before, not after, releasing anything. */
    override fun notifyStreamingStopped() {
        synchronized(claimLock) { activeStreamCount.updateAndGet { (it - 1).coerceAtLeast(0) } }
    }

    override fun beginClaimAttempt() {
        synchronized(claimLock) { claimAttemptsInFlight.incrementAndGet() }
    }

    /**
     * Ends an attempt. When it was the last one, replays a release that arrived during it (#141)
     * -- unless a stream started after all, whose own pause()/release() will release instead.
     */
    override fun endClaimAttempt() {
        val replay =
            synchronized(claimLock) {
                val remaining = claimAttemptsInFlight.updateAndGet { (it - 1).coerceAtLeast(0) }
                if (remaining > 0) null else deferredRelease.also { deferredRelease = null }
            }
        when {
            replay == null -> Unit
            activeStreamCount.get() > 0 ->
                L.i("UsbClaimController: dropping a release deferred during a claim attempt -- a stream started")
            else -> {
                L.i("UsbClaimController: claim attempt over -- replaying the release deferred during it")
                // Never blocks: whoever asked to wait for Android's takeover returned long ago.
                // Picks up an escalated deactivateOnTimeout from pendingDeactivateOnTimeout,
                // latched on deferral.
                releaseClaim(replay.delayMs, awaitAndroidTakeover = false)
            }
        }
    }

    /**
     * Records a release that lost to an in-flight attempt, merged with any already recorded (the
     * sooner delay wins), and latches its deactivateOnTimeout (see pendingDeactivateOnTimeout).
     * Returns false, recording nothing, once no attempt is in flight.
     */
    private fun deferReleaseIfAttemptInFlight(delayMs: Long, deactivateOnTimeout: Boolean): Boolean {
        synchronized(claimLock) {
            if (claimAttemptsInFlight.get() == 0) return false
            val prev = deferredRelease
            deferredRelease = DeferredRelease(if (prev == null) delayMs else minOf(prev.delayMs, delayMs))
            pendingDeactivateOnTimeout = pendingDeactivateOnTimeout || deactivateOnTimeout
            return true
        }
    }

    override fun consumeHardwareReset(): Boolean =
        synchronized(claimLock) {
            val was = hardwareForcedForHandoff
            hardwareForcedForHandoff = false
            was
        }

    /** Whether we currently hold the raw interface claim -- see [claimedState]. */
    override fun isClaimed(): Boolean = _claimedState.value

    /**
     * For [UsbAudioManager.activateDac]'s tail: its own `UsbAudioController.activate()` call
     * (and the `selectFormat` right after it) already claimed the interface to do that one-time
     * discovery/setup, outside of [requestClaim] -- this just records that fact so later
     * [releaseClaim]/[requestClaim] calls agree with reality.
     */
    override fun markAlreadyClaimed() {
        synchronized(claimLock) { _claimedState.value = true }
    }

    /**
     * For [UsbAudioManager.deactivateDac], which does its own full session close (not just a
     * hand-back to the kernel): cancels any pending or deferred release, forces the hardware to
     * the HAL-handoff level if we still hold the claim (see
     * [UsbVolumeController.prepareForHalHandoff]'s doc comment: without it, disabling USB DAC
     * output while still claimed leaves the Feature Unit at whatever gain/mute bit-perfect mode
     * last set, which Android's own volume can't see or change -- confirmed, reproduced: every
     * fallback track afterward played silently), marks the claim gone, and records [session]'s
     * device for [awaitAndroidOutputTakeover]. All in one step under the claim lock, so a release
     * running on the claim scheduler can't interleave with it (#142).
     */
    override fun releaseForDeactivation(session: UsbAudioSession?) {
        synchronized(claimLock) {
            releaseGeneration++
            pendingRelease?.cancel(false)
            pendingRelease = null
            deferredRelease = null
            if (session != null && _claimedState.value) {
                volumeController.prepareForHalHandoff(session, session.topology.channelCount)
            }
            _claimedState.value = false
            lastDeactivatedDevice = session?.device
        }
    }

    /**
     * Claims the interface (evicting whatever the kernel driver currently has bound) if we don't
     * already hold it -- idempotent and cheap to call when already claimed, so every caller about
     * to do real bit-perfect work (streaming, a Settings-screen control write) calls this first
     * rather than assuming the claim is still held from some earlier point. Blocking; callers on
     * this codebase's playback thread already tolerate similar synchronous USB I/O elsewhere (the
     * clock-relock settle wait in [UsbAudioOutput]'s init logic).
     *
     * Returns [UsbAudioManager.ClaimOutcome.ALREADY_CLAIMED] rather than just `true` specifically
     * so [UsbAudioOutput.activateAndStream] can tell "nothing else could have touched the device
     * since we last set it up" apart from a genuine release+reclaim -- see its own doc comment for
     * why that distinction, not just success/failure, decides whether a resume needs to redo its
     * whole clock/mute/volume relock dance.
     */
    override fun requestClaim(session: UsbAudioSession?): UsbAudioManager.ClaimOutcome =
        synchronized(claimLock) { requestClaimLocked(session) }

    private fun requestClaimLocked(session: UsbAudioSession?): UsbAudioManager.ClaimOutcome {
        // Supersedes any release not yet done, including one already running and waiting for
        // claimLock (#142).
        releaseGeneration++
        pendingRelease?.cancel(false)
        pendingRelease = null
        // Someone needs the claim again, so a release still waiting on an attempt is stale (#141).
        deferredRelease = null
        if (_claimedState.value) return UsbAudioManager.ClaimOutcome.ALREADY_CLAIMED
        session ?: return UsbAudioManager.ClaimOutcome.FAILED
        val ok = UsbAudioController.reclaimFromKernel(session)
        if (ok) {
            _claimedState.value = true
            // reclaimFromKernel only re-claims the control interface and the streaming
            // interface's alt-0 -- the actual bit-depth alt-setting is whatever
            // ensureFormatActive's selectFormat call puts it at, further down the line. But that
            // call only runs selectFormat when it thinks the format "changed" from activeFormat,
            // and activeFormat was never invalidated by giving the interface away -- so without
            // this, a reclaim after this exact format was already active looked like a no-op
            // change and selectFormat never ran again, leaving the interface sitting at alt-0
            // while UsbAudioOutput opened its iso stream assuming the real target alt-setting's
            // endpoint. Confirmed, reproduced: every post-reclaim stream failed submitIso on
            // every single slot, immediately.
            onReclaimed()
        } else {
            onClaimFailed()
        }
        return if (ok) UsbAudioManager.ClaimOutcome.RECLAIMED else UsbAudioManager.ClaimOutcome.FAILED
    }

    /**
     * Schedules handing the interface back to the kernel's own driver after [delayMs] (see
     * `UsbAudioTuning.RELEASE_GRACE_MS`), canceling any release already pending -- so a [requestClaim] call
     * before the delay elapses is a pure no-op cancellation, not a real reclaim. Pass 0 to
     * release immediately (used when something -- a pause, a track that can't use the DAC, the
     * player itself -- is definitely, not just momentarily, done with it).
     *
     * [awaitAndroidTakeover] only changes whether *this call* blocks on [awaitAndroidOutputTakeover]
     * before returning -- a caller with its own next step that depends on Android having actually
     * recognized the device (e.g. [RoutingAudioSink.resolveForConfigure] about to let a fallback
     * track's `configure()` proceed) needs that. Every real release gets verified either way (see
     * [doReleaseClaim]), so a caller that doesn't need to block still gets a definitive log
     * confirming -- or, on timeout, warning -- whether the kernel actually took the device back,
     * rather than silently trusting the release call.
     *
     * [deactivateOnTimeout] controls what happens if that verification times out: `true` means a
     * concrete track genuinely needs HAL to reach this device right now (only
     * [RoutingAudioSink.resolveForConfigure]'s fallback branch passes this), so
     * [awaitAndroidOutputTakeover] fully deactivates on timeout rather than reclaiming the
     * interface back to ourselves, which would just perpetuate "HAL can never see it" on
     * hardware where that's the problem -- see its own doc comment. `false` (every other
     * caller -- a pause's grace-period release, a Settings-write's one-off release, or
     * [UsbAudioManager.activateDac]'s own post-activation courtesy release) means nothing
     * concrete is actually waiting on HAL, so a timeout just reclaims the interface back and
     * re-mutes, keeping the session alive and bit-perfect mode usable in the meantime --
     * confirmed, reproduced: escalating unconditionally here made bit-perfect mode on a device
     * that never recognizes within the timeout self-deactivate within ~1.5s of every single
     * activation, including activateDac's own tail release where nothing was actually trying to
     * use the device via HAL at all.
     */
    override fun releaseClaim(delayMs: Long, awaitAndroidTakeover: Boolean, deactivateOnTimeout: Boolean) {
        // Bookkeeping under claimLock; the release itself (doReleaseClaim) takes it again, and
        // re-checks, so the takeover wait it may block on stays outside the lock.
        val runNow = synchronized(claimLock) { planReleaseLocked(delayMs, awaitAndroidTakeover, deactivateOnTimeout) }
        runNow?.let { (generation, effective) -> doReleaseClaim(generation, awaitAndroidTakeover, effective) }
    }

    /**
     * [releaseClaim]'s decision, under claimLock: defer, drop, schedule, or -- returned as the
     * (generation, deactivateOnTimeout) to run with -- release right now.
     */
    private fun planReleaseLocked(
        delayMs: Long,
        awaitAndroidTakeover: Boolean,
        deactivateOnTimeout: Boolean,
    ): Pair<Long, Boolean>? {
        val generation = ++releaseGeneration
        pendingRelease?.cancel(false)
        pendingRelease = null
        return when {
            // An activation attempt is still claiming/relocking (see beginClaimAttempt's own doc
            // comment): releasing now would pull the interface out from under it. Remembered and
            // replayed when the attempt ends, if nothing is streaming by then (#141).
            deferReleaseIfAttemptInFlight(delayMs, deactivateOnTimeout) -> null
            activeStreamCount.get() > 0 -> {
                // Something is genuinely streaming right now and still needs the claim -- a
                // caller here (a Settings-screen mutator, most likely) just wanted it briefly for
                // its own one-off write and is in no position to know that. Not even worth
                // scheduling: the active UsbAudioOutput's own pause()/release() is what will
                // actually call this once it's really done -- but see pendingDeactivateOnTimeout's
                // own doc comment for why this caller's deactivateOnTimeout still has to be
                // remembered rather than dropped.
                pendingDeactivateOnTimeout = pendingDeactivateOnTimeout || deactivateOnTimeout
                null
            }
            else -> {
                val effective = deactivateOnTimeout || pendingDeactivateOnTimeout
                pendingDeactivateOnTimeout = false
                if (delayMs > 0) {
                    pendingRelease =
                        claimScheduler.schedule(
                            { doReleaseClaim(generation, awaitAndroidTakeover, effective) },
                            delayMs,
                            TimeUnit.MILLISECONDS)
                    null
                } else {
                    generation to effective
                }
            }
        }
    }

    private fun doReleaseClaim(generation: Long, awaitAndroidTakeover: Boolean, deactivateOnTimeout: Boolean) {
        if (!synchronized(claimLock) { handOffLocked(generation, deactivateOnTimeout) }) return
        // Outside claimLock: this can block for up to AWAIT_TAKEOVER_TIMEOUT_MS.
        if (awaitAndroidTakeover) {
            awaitAndroidOutputTakeover(deactivateOnTimeout)
        } else {
            // The caller doesn't need to block on this, but still deserves a definitive
            // answer in the log instead of just trusting releaseToKernel's own ioctl-level
            // success silently -- run the same check, just off this thread.
            claimScheduler.execute { awaitAndroidOutputTakeover(deactivateOnTimeout) }
        }
    }

    /**
     * [doReleaseClaim]'s check and hand-off, under claimLock so no claim can land between them
     * (#142). Returns whether the interface was handed to the kernel.
     */
    private fun handOffLocked(generation: Long, deactivateOnTimeout: Boolean): Boolean {
        // Resolved live, right now -- not a parameter frozen back when releaseClaim() was first
        // called -- since this can run after a real delay (see releaseClaim's own doc comment on
        // why that distinction matters).
        val session = getActiveSession()
        return when {
            // Superseded by a later releaseClaim, requestClaim or deactivation since it was
            // requested (#142).
            generation != releaseGeneration -> false
            // The race can still be lost a second time between releaseClaim scheduling this and
            // it actually firing. A new activation attempt began claiming/relocking (see
            // beginClaimAttempt's own doc comment for why that alone, before
            // notifyStreamingStarted, already needs guarding): defer to its end, like releaseClaim
            // does (#141) -- if that attempt never streams, this release is still owed.
            deferReleaseIfAttemptInFlight(delayMs = 0, deactivateOnTimeout) -> false
            activeStreamCount.get() > 0 -> {
                // A new stream started: re-latch for the same reason releaseClaim's own
                // early-return branch does, rather than silently dropping an already-escalated
                // request here.
                pendingDeactivateOnTimeout = pendingDeactivateOnTimeout || deactivateOnTimeout
                false
            }
            session == null || !_claimedState.value -> false
            else -> {
                beforeHandoffForTest()
                // See UsbVolumeController.prepareForHalHandoff's doc comment for why this has to
                // happen, and why it has to happen before releaseToKernel below, not after. Also
                // see hardwareForcedForHandoff's own doc comment -- this is the one place that
                // flag needs setting, regardless of whether the takeover below ends up succeeding
                // or getting silently reclaimed back to us on a timeout.
                hardwareForcedForHandoff = true
                volumeController.prepareForHalHandoff(session, session.topology.channelCount)
                UsbAudioController.releaseToKernel(session)
                _claimedState.value = false
                true
            }
        }
    }

    /**
     * Blocks (briefly, bounded) until Android's own audio framework reports this device as an
     * available output, or [UsbAudioTuning.AWAIT_TAKEOVER_TIMEOUT_MS] elapses.
     *
     * The kernel-side decision (will snd-usb-audio actually bind and create a playback PCM
     * substream) is already synchronous by the time [UsbAudioController.releaseToKernel]'s
     * `releaseInterface()` call returns -- see its own doc comment: the `USBDEVFS_CONNECT` ioctl
     * that hands the interface back runs `device_attach()` inline, so there is nothing to wait
     * out, let alone "submit" or nudge, at the kernel/USB-subsystem layer itself. What *does* have
     * real, measured latency (confirmed via logcat: ~100-300ms from release to `UsbAlsaManager:
     * alsaFileAdded(pcmC1D0p)` on the one device tested) is Android's own userspace audio stack,
     * running in a separate process (`audioserver`/`UsbAlsaManager`), noticing that already-bound
     * kernel substream, creating its `/dev/snd/` node, and updating AudioPolicyManager's device
     * list -- ordinary app code has no API to directly trigger or accelerate that recognition
     * (no "submit claim now" equivalent is exposed), only to observe it. Opening a *fallback*
     * `AudioTrack` while that's still in flight doesn't fail -- it just succeeds, silently routed
     * to the speaker, and Android never revisits that choice later, which is what
     * [RoutingAudioSink] calls this for, right before letting a fallback track's `configure()` run.
     *
     * Implemented via [AudioDeviceCallback] rather than polling [AudioManager.getDevices] on a
     * fixed interval: this reacts to Android's own recognition the instant it's reported, instead
     * of discovering it up to one poll tick late.
     *
     * The ~100-300ms figure above held on the one device originally tested, but is not universal
     * -- confirmed, reproduced on a second device (Samsung S23 + USB-C EarPods) that
     * `UsbAlsaManager` never recognizes the device at all as long as our own
     * `UsbDeviceConnection` stays open, no matter how long you wait, even with every interface
     * already released. [onTakeoverTimeout] (fired below, on a real timeout, only when
     * [deactivateOnTimeout] says a concrete track actually needs it) exists for exactly that
     * case -- see [releaseClaim]'s own doc comment on why that's conditional, not unconditional.
     */
    private fun awaitAndroidOutputTakeover(deactivateOnTimeout: Boolean) {
        // getActiveSession() is already returning null by the time this runs if the caller got
        // here via deactivateDac() (e.g. the user just disabled USB DAC output) rather than a
        // per-track liveness switch -- lastDeactivatedDevice is deactivateDac()'s own record of
        // exactly which device to wait for in that case. Without this fallback, this function
        // returned immediately, silently skipping the whole wait -- confirmed, reproduced:
        // switching to fallback right after disabling the DAC raced Android's own recognition of
        // the just-released device far more often than the old "only re-resolves at the next
        // track" path ever did, since that path had arbitrary real wall-clock time to let this
        // settle naturally and this one doesn't.
        val device = getActiveSession()?.device ?: lastDeactivatedDevice ?: return
        // Consume-once, right away -- this wait only needs to happen for the one real gap right
        // after *this* release/detach. Without clearing it here, every later fallback track's
        // configure() (see RoutingAudioSink.resolveForConfigure) re-ran this same wait for a
        // device that was either already confirmed as an output on the very first attempt, or
        // (a genuine physical unplug) is never coming back at all -- confirmed, reproduced: after
        // any one deactivation, *every* subsequent track blocked the configure()-calling thread
        // for up to UsbAudioTuning.AWAIT_TAKEOVER_TIMEOUT_MS, forever, until the process restarted, even though
        // there was no USB DAC in the picture anymore.
        lastDeactivatedDevice = null
        val targetName = device.productName?.toString() ?: device.deviceName
        // Not an equality check -- confirmed, reproduced: Android registers this device's
        // AudioDeviceInfo.productName as "USB-Audio - <productName>" (its own internal naming
        // convention for USB audio devices, visible via `dumpsys audio`'s DeviceInfo listing),
        // not UsbDevice.productName's bare value. An exact match against the bare name silently
        // never matched anything -- this function always timed out and warned, even though
        // UsbAlsaManager had already recognized the device within single-digit milliseconds of
        // release every time.
        fun matches(info: AudioDeviceInfo) =
            (info.type == AudioDeviceInfo.TYPE_USB_HEADSET || info.type == AudioDeviceInfo.TYPE_USB_DEVICE) &&
                info.productName?.toString()?.contains(targetName) == true

        val startedAt = System.currentTimeMillis()
        if (audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any(::matches)) {
            L.i("UsbAudioManager: kernel had already reclaimed $targetName as an Android output")
            return
        }
        val latch = CountDownLatch(1)
        val callback =
            object : AudioDeviceCallback() {
                override fun onAudioDevicesAdded(addedDevices: Array<out AudioDeviceInfo>) {
                    if (addedDevices.any(::matches)) latch.countDown()
                }
            }
        audioManager.registerAudioDeviceCallback(callback, Handler(Looper.getMainLooper()))
        try {
            // Re-check after registering -- covers the race where the device landed between the
            // first check above and this callback actually being registered, which
            // onAudioDevicesAdded alone would never report (it only fires for future additions).
            val took =
                audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any(::matches) ||
                    latch.await(UsbAudioTuning.AWAIT_TAKEOVER_TIMEOUT_MS, TimeUnit.MILLISECONDS)
            if (took) {
                L.i(
                    "UsbAudioManager: kernel reclaimed $targetName as an Android output after " +
                        "${System.currentTimeMillis() - startedAt}ms")
            } else {
                L.w("UsbAudioManager: Android didn't report the USB device as an output within timeout")
                // On at least one real device (Samsung S23 + USB-C EarPods), Android's
                // UsbAlsaManager never binds the kernel ALSA driver at all as long as we keep
                // the UsbDeviceConnection open -- releasing interfaces alone (doReleaseClaim's
                // releaseToKernel call, above) is not enough; confirmed, reproduced: disabling
                // this app's DAC feature entirely (which closes the connection, via
                // UsbAudioController.release) made the exact same EarPods get recognized by
                // UsbAlsaManager within milliseconds, when staying merely-interface-released
                // never did across several minutes of observation. So when deactivateOnTimeout
                // says a concrete track genuinely needs HAL to reach this device right now,
                // reclaiming the interface back to ourselves (the non-escalating branch below)
                // doesn't just fail to help -- it's exactly the state that was blocking HAL from
                // ever seeing the device, on hardware like this. Fully deactivating instead
                // (onTakeoverTimeout) actually closes the connection, which both bounds the
                // exposure window the same way reclaiming would have (nothing stays claimed by
                // us to ever threaten a future exposure) *and* gives HAL a real chance to bind
                // the device this time.
                //
                // But a release with nothing concrete waiting on HAL (a pause's grace-period
                // release, a Settings-write's one-off release, activateDac's own post-activation
                // courtesy release) has nothing to gain from that, and a lot to lose: confirmed,
                // reproduced, escalating unconditionally here made bit-perfect mode on a device
                // that never recognizes within the timeout self-deactivate within ~1.5s of every
                // single activation, long before the user got a chance to do anything with it.
                // For those callers, reclaim the interface back and re-mute instead -- the same
                // fix this function used to always apply -- keeping the session alive and usable.
                //
                // Either branch is guarded by the live active session still being the same
                // device this wait started for, since a concurrent deactivateDac() or device
                // swap in the meantime already handled (or made moot) this on its own.
                if (deactivateOnTimeout) {
                    if (getActiveSession()?.device == device) {
                        onTakeoverTimeout()
                    }
                } else {
                    // One locked step, so nothing claims or releases between the reclaim and
                    // the re-mute (#142).
                    synchronized(claimLock) {
                        val current = getActiveSession()
                        if (current?.device == device &&
                            requestClaimLocked(current) != UsbAudioManager.ClaimOutcome.FAILED
                        ) {
                            volumeController.remuteForUnconfirmedHandoff(current)
                        }
                    }
                }
            }
        } finally {
            audioManager.unregisterAudioDeviceCallback(callback)
        }
    }
}
