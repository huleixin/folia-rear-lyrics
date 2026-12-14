/*
 * Copyright (c) 2026 libusbdac Project
 * UsbAudioController.kt is part of libusbdac.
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
import org.ostrichbat2k.usbdac.streaming.UsbAudioOutput
import org.ostrichbat2k.usbdac.streaming.UsbIsoStreamEngine
import org.ostrichbat2k.usbdac.streaming.UsbNativeBridgeImpl
import android.content.Context
import android.hardware.usb.UsbConstants
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbDeviceConnection
import android.hardware.usb.UsbInterface
import android.hardware.usb.UsbManager
import io.github.huleixin.tingyu.playback.usb.UsbExclusiveDiagnostics as D
import java.util.concurrent.locks.ReentrantLock
import org.ostrichbat2k.usbdac.quirks.UsbDeviceQuirk
import org.ostrichbat2k.usbdac.quirks.UsbDeviceQuirks
import org.ostrichbat2k.usbdac.diagnostics.UsbLog as L

/** An activated USB connection to a UAC1/2/3 device: configuration selected, interfaces claimed. */
data class UsbAudioSession(
    val device: UsbDevice,
    val connection: UsbDeviceConnection,
    val topology: UacPlaybackTopology,
    val controlInterface: UsbInterface,
    /** Streaming interface alternate settings, keyed by bAlternateSetting. */
    val streamingAltSettings: Map<Int, UsbInterface>,
    /**
     * The Clock Source's actual supported sample rate sub-ranges in Hz (min..max pairs; a
     * discrete rate is one where min == max), read once via [UsbAudioController.getClockFrequencyRanges]
     * right after activation. Empty for UAC 1.0 (no Clock Source) or if the device didn't answer
     * the query -- callers should fall back to a hardcoded guess in that case, not treat empty as
     * "nothing supported." Declaring a rate here is no guarantee we can actually request it
     * (unrelated failures still possible), but NOT declaring one here and still requesting it
     * anyway was confirmed, on a real device, to silently keep the hardware clock at its previous
     * rate while the SET_CUR/GET_CUR control-register readback still reported the requested value
     * -- a clean, error-free "success" the whole way down the USB stack while every sample was
     * actually converted at the wrong rate (audibly: pitched up and sped up).
     */
    val clockSupportedRates: List<Pair<Int, Int>> = emptyList(),
    /** This device's [UsbDeviceQuirk]s, looked up once at activation (#132). */
    val quirks: Set<UsbDeviceQuirk> = emptySet(),
) {
    /**
     * Held across each multi-write device sequence an output runs -- a relock's mute, clock
     * change and the settle/volume/unmute that follows it -- so two [UsbAudioOutput]s on this
     * session (a track change: the old one's activation still finishing as the new one starts)
     * never interleave them. Interleaved, the old output could unmute the DAC in the middle of the
     * new one's clock change, or restore its own rate's state over the new one's (#143). Not part
     * of equals/hashCode; a [copy] gets its own, which is fine since copies are only made while
     * activating, before any output sees the session.
     */
    val isAtx001: Boolean get() = topology.uacVersion == 1 && device.vendorId == 0x0a12 && device.productId == 0x4007
    val volumeKey get() = "${device.vendorId}_${device.productId}_${topology.outputFeatureUnitId}"
    val deviceSequenceLock = ReentrantLock()

    @Volatile internal var diagnosticAttemptId: String? = null
    private var isoStream: UsbIsoStreamEngine? = null
    @Volatile internal var needsInterfaceRestart = false
        private set
    private var retired = false

    // A usbfs connection has one completion queue. At most one engine may reap it.
    @Synchronized
    internal fun attachIsoStream(engine: UsbIsoStreamEngine): Boolean {
        if (retired || isoStream != null) return false
        isoStream = engine
        return true
    }

    @Synchronized
    internal fun detachIsoStream(engine: UsbIsoStreamEngine) {
        if (isoStream === engine) {
            isoStream = null
            needsInterfaceRestart = isAtx001
        }
    }

    // The ATX001 keeps accepting OUT packets after the host cancels an old
    // stream. Signal the end and start to the interface before setting its rate.
    @Synchronized
    internal fun prepareAtxRestart(beforeSelection: () -> Unit = {}, selectIdleAndFormat: () -> Boolean): Boolean {
        if (retired || isoStream != null) return false
        beforeSelection()
        if (!needsInterfaceRestart) return true
        if (!selectIdleAndFormat()) return false
        needsInterfaceRestart = false
        return true
    }

    internal fun retireIsoStream() {
        val engine = synchronized(this) {
            retired = true
            isoStream
        }
        engine?.stop()
    }
}

/**
 * Switches a UAC3 device into its playback configuration, claims the relevant interfaces, and
 * issues the class-specific control requests needed to pick a sample rate and PCM format.
 *
 * The control-request byte layout here (request type/codes, wValue/wIndex encoding) follows the
 * USB Audio Class 3.0 spec's Clock Source entity requests, carried forward from the same
 * addressing scheme UAC 1.0/2.0 used. Unlike the descriptor parser, this hasn't been cross-
 * verified against a passive capture (control transfers are live, not something `lsusb` records),
 * so [getClockFrequency] is meant to be tried first as a safe, read-only check of the addressing
 * before any SET_CUR write is attempted.
 *
 * `internal`, not public (#56): every raw control-transfer primitive here bypasses
 * [org.ostrichbat2k.usbdac.UsbAudioManagerImpl]'s claim bookkeeping, [SessionState][
 * org.ostrichbat2k.usbdac.SessionState], and every activation/release ordering invariant the
 * manager's private machinery depends on -- several hard-won against real hardware, per this
 * file's own doc comments throughout. A host app calling these directly silently desyncs the
 * manager's tracked state from real hardware state with no warning. Host apps go through
 * [org.ostrichbat2k.usbdac.UsbAudioManager]/[org.ostrichbat2k.usbdac.control.UsbControlWriter]
 * instead, which already exposes everything a real consumer needs ([UsbAudioManager.PD_STATE_D0]
 * etc. included).
 */
internal object UsbAudioController {
    private const val REQ_TYPE_CLASS_INTERFACE_GET = 0xA1 // Device-to-host, Class, Interface
    private const val REQ_TYPE_CLASS_INTERFACE_SET = 0x21 // Host-to-device, Class, Interface
    private const val REQ_TYPE_CLASS_ENDPOINT_GET = 0xA2 // Device-to-host, Class, Endpoint
    private const val REQ_TYPE_CLASS_ENDPOINT_SET = 0x22 // Host-to-device, Class, Endpoint
    // UAC 2.0/3.0 request codes: bRequest is a fixed CUR/RANGE selector, and GET vs SET is
    // carried purely by bmRequestType's direction bit.
    private const val UAC_REQUEST_CUR = 0x01
    private const val UAC_REQUEST_RANGE = 0x02
    // Plenty for any real device -- sized to bound the GET_RANGE clock-frequency read buffer
    // (2 header bytes + this many 12-byte dMIN/dMAX/dRES sub-ranges), not a protocol limit.
    private const val MAX_CLOCK_SUBRANGES = 16
    // UAC 1.0 predates that unification: GET/SET is baked into bRequest itself (confirmed
    // against the Linux kernel's UAC_SET_CUR/UAC_GET_CUR in include/linux/usb/audio.h), so a
    // GET on a UAC 1.0 device needs bRequest=0x81, not the 0x01 that would mean SET_CUR.
    private const val UAC1_REQUEST_GET_CUR = 0x81
    private const val CS_SAM_FREQ_CONTROL = 0x01
    private const val CS_CLOCK_VALID_CONTROL = 0x02

    // UAC 2.0 Clock Selector control (CX_CLOCK_SELECTOR_CONTROL, A.17.8).
    private const val CX_CLOCK_SELECTOR_CONTROL = 0x01
    // UAC3 request for a High Capability Descriptor -- unlike CUR/RANGE, wValue here is the
    // descriptor/cluster ID directly (not a (control<<8) selector), confirmed against the Linux
    // kernel's get_cluster_channels_v3() in sound/usb/mixer.c.
    private const val UAC3_CS_REQ_HIGH_CAPABILITY_DESCRIPTOR = 0x06
    private const val FU_MUTE_CONTROL = 0x01
    private const val FU_VOLUME_CONTROL = 0x02
    private const val AC_POWER_DOMAIN_CONTROL = 0x02

    /**
     * A control-transfer write's outcome, replacing a bare `Boolean` for [setVolume]/[setMute]/
     * [setMixerGain]/[selectFormat] -- see [UsbAudioManager.ClaimOutcome] for the precedent this
     * follows. [TransferFailed] deliberately lumps together a transient I/O stall, the device
     * being gone, and a permission revocation mid-call: Android's own
     * `UsbDeviceConnection.controlTransfer()`/`setInterface()` public API doesn't surface enough
     * detail to tell those apart beyond "the transfer didn't go through" -- a negative/`false`
     * result either way, with no further errno-style breakdown available to this layer.
     */
    sealed interface ControlWriteOutcome {
        /** The device accepted the write (or at least didn't report a transport-level failure). */
        data object Success : ControlWriteOutcome

        /** This session's topology has no such control at all (no Feature/Mixer Unit, no such
         * alternate setting) -- calling the write was a logic error, not a hardware hiccup. */
        data object Unsupported : ControlWriteOutcome

        /** The underlying USB transfer itself failed -- see this type's own doc comment for why
         * this can't be broken down any further than that. */
        data object TransferFailed : ControlWriteOutcome
    }

    /**
     * A clock/endpoint sample-rate write's outcome, replacing a bare `Boolean` for
     * [setClockFrequency]/[setUac1EndpointSampleRate]. Unlike [ControlWriteOutcome], a clean
     * transfer here still isn't proof the rate actually took effect -- see
     * [UsbAudioSession.clockSupportedRates]'s own doc comment for the real, reproduced case where
     * SET_CUR plus its own readback both reported success while the hardware clock silently
     * stayed at its previous rate. [Mismatch] exists so a caller can tell that apart from
     * [TransferFailed] instead of both collapsing into the same `false`.
     */
    sealed interface ClockWriteOutcome {
        /** The write transfer succeeded and the readback confirms [hz] actually took effect. */
        data class Confirmed(val hz: Int) : ClockWriteOutcome

        /** The underlying USB transfer itself failed -- the readback was never attempted. */
        data object TransferFailed : ClockWriteOutcome

        /** The write transfer succeeded, but the readback came back as [actualHz] instead of the
         * requested [requestedHz] -- the device silently didn't apply it. */
        data class Mismatch(val requestedHz: Int, val actualHz: Int?) : ClockWriteOutcome
    }

    /** The CUR request's bRequest byte for [topology]'s UAC version and GET/SET direction. */
    internal fun curRequest(topology: UacPlaybackTopology, get: Boolean): Int =
        if (topology.uacVersion == 1 && get) UAC1_REQUEST_GET_CUR else UAC_REQUEST_CUR

    /**
     * Decodes a little-endian unsigned integer from [len] bytes (1-4) starting at [offset] --
     * every multi-byte UAC CUR/RANGE value in this file (clock frequency, UAC1 endpoint sample
     * rate) is one of these, previously hand-rolled with the same bit-shift arithmetic at each
     * call site instead of sharing this.
     */
    internal fun ByteArray.leUInt(offset: Int, len: Int): Int {
        var value = 0
        for (i in 0 until len) {
            value = value or ((this[offset + i].toInt() and 0xFF) shl (8 * i))
        }
        return value
    }

    /** Encodes [value] as [len] little-endian bytes (1-4) -- the write-side counterpart of [leUInt]. */
    internal fun leBytes(value: Int, len: Int): ByteArray = ByteArray(len) { i -> ((value shr (8 * i)) and 0xFF).toByte() }

    /** Opens, configures, and claims the interfaces for [device]'s playback topology. */
    fun activate(context: Context, device: UsbDevice, topology: UacPlaybackTopology): UsbAudioSession? {
        val usbManager = context.getSystemService(Context.USB_SERVICE) as UsbManager
        val connection = usbManager.openDevice(device)
        D.step("usb-connection-open", "connection", connection != null, "UsbManager.openDevice=${connection != null}", mapOf("phase" to "session"))
        if (connection == null) {
            L.w("Could not open USB connection to ${device.deviceName}")
            return null
        }

        var handedOff = false
        try {
            // The kernel's USBDEVFS_SETCONFIGURATION handler (proc_setconfig) refuses the switch if
            // *any* interface of the device is claimed by *anyone* -- including us. claimInterface
            // (force=true) evicts a kernel driver but then claims the interface for the caller,
            // which satisfies proc_setconfig's check just as much as the driver it replaced did.
            // UsbNative.disconnectKernelDriver issues the raw USBDEVFS_DISCONNECT ioctl directly,
            // without claiming anything afterward, leaving the interface in the "nothing claimed"
            // state the kernel actually requires.
            val fd = connection.fileDescriptor
            val defaultConfig = device.getConfiguration(0)
            var disconnected = 0
            for (i in 0 until defaultConfig.interfaceCount) {
                if (UsbNativeBridgeImpl.disconnectKernelDriver(fd, defaultConfig.getInterface(i).id)) disconnected++
            }
            L.i("Disconnected $disconnected/${defaultConfig.interfaceCount} default-configuration interfaces")

            val targetConfig =
                (0 until device.configurationCount)
                    .map { device.getConfiguration(it) }
                    .firstOrNull { it.id == topology.configurationValue }
            D.stage("configuration")
            if (targetConfig == null) {
                D.step("usb-configuration-select", "configuration", false, "No configuration matching ${topology.configurationValue}")
                L.w("Could not find UsbConfiguration matching value ${topology.configurationValue}")
                return null
            }

            // Android may return false when asked to select the configuration that is already
            // active. Query the opened usbfs fd directly; -1 means the kernel could not report it,
            // in which case a false SETCONFIGURATION remains a real failure.
            val activeConfiguration = ByteArray(1)
            val getConfigurationResult = connection.controlTransfer(
                0x80,  // USB_DIR_IN | USB_TYPE_STANDARD | USB_RECIP_DEVICE
                0x08,  // USB_REQ_GET_CONFIGURATION
                0,
                0,
                activeConfiguration,
                activeConfiguration.size,
                1000)
            val activeConfigurationValue = if (getConfigurationResult == 1) {
                activeConfiguration[0].toInt() and 0xff
            } else null
            val alreadySelected = activeConfigurationValue == targetConfig.id
            val configured = if (alreadySelected) false else connection.setConfiguration(targetConfig)
            val configurationReady = alreadySelected || configured
            D.step(
                "usb-configuration-select", "configuration", configurationReady,
                if (alreadySelected) "already-current; setConfiguration skipped"
                else "getConfiguration=$getConfigurationResult; setConfiguration=$configured",
                mapOf("configurationValue" to targetConfig.id, "activeConfigurationValue" to (activeConfigurationValue ?: -1),
                    "getConfigurationReturnCode" to getConfigurationResult, "alreadyCurrent" to alreadySelected,
                    "setConfigurationResult" to if (alreadySelected) "skipped" else configured))
            if (!configurationReady) {
                L.w("setConfiguration(${targetConfig.id}) failed")
                return null
            }

            var controlInterface: UsbInterface? = null
            val streamingAlts = mutableMapOf<Int, UsbInterface>()
            for (i in 0 until targetConfig.interfaceCount) {
                val iface = targetConfig.getInterface(i)
                if (iface.id == topology.controlInterfaceNumber && iface.alternateSetting == 0) {
                    controlInterface = iface
                } else if (iface.id == topology.streamingInterfaceNumber) {
                    streamingAlts[iface.alternateSetting] = iface
                }
            }

            val control = controlInterface
            if (control == null || streamingAlts.isEmpty()) {
                D.step("usb-interface-claim", "interface-lookup", false, "Control or streaming interface missing")
                L.w("Could not locate control/streaming interfaces in target configuration")
                return null
            }

            D.stage("interface-claim")
            val controlClaimed = connection.claimInterface(control, true)
            D.step("usb-interface-claim", "interface-claim", controlClaimed, "claimInterface=$controlClaimed",
                mapOf("interfaceId" to control.id, "phase" to "control", "force" to true))
            if (!controlClaimed) {
                L.w("Failed to claim control interface ${control.id}")
                return null
            }
            val altZero = streamingAlts[0]
            val streamingClaimed = altZero?.let { connection.claimInterface(it, true) }
            D.step("usb-interface-claim", "interface-claim", streamingClaimed != false,
                if (altZero == null) "No alt-zero interface; claim not required" else "claimInterface=$streamingClaimed",
                mapOf("interfaceId" to topology.streamingInterfaceNumber, "phase" to "streaming", "force" to true))
            if (streamingClaimed == false) {
                L.w("Failed to claim streaming interface ${altZero.id}")
                return null
            }

            L.i(
                "Activated UAC${topology.uacVersion} session: config=${targetConfig.id} " +
                    "control=${control.id} streaming=${topology.streamingInterfaceNumber} " +
                    "alts=${streamingAlts.keys}")

            // The disconnect-everything sweep above was necessary for setConfiguration() to succeed
            // (confirmed, reproduced: filtering it down to just audio interfaces makes
            // setConfiguration() itself fail outright -- proc_setconfig really does require every
            // interface of the device free, not just the ones we care about), but it leaves every
            // non-audio interface -- e.g. a composite headset's own inline-remote HID interface(s),
            // not part of the Audio Interface Collection -- evicted with nothing to ever reclaim it.
            // Unlike control/streaming (explicitly given back by releaseToKernel), nothing else here
            // ever reconnects them: confirmed, reproduced, this silently and permanently killed the
            // kernel's usbhid binding to a real EarPods remote the first time any track ever
            // streamed (`adb shell getevent -lp` lost the device, button presses stopped doing
            // anything), for the rest of the session. claimInterface(force=true) followed by an
            // immediate releaseInterface() is the only tool this codebase has to turn "evicted,
            // unclaimed" back into a real USBDEVFS_CONNECT/device_attach() (see releaseToKernel's own
            // doc comment) -- Auxio never wants to hold these, so release happens right away.
            for (i in 0 until targetConfig.interfaceCount) {
                val iface = targetConfig.getInterface(i)
                if (iface.interfaceClass == UsbConstants.USB_CLASS_AUDIO) continue
                if (connection.claimInterface(iface, true)) {
                    connection.releaseInterface(iface)
                } else {
                    L.w("Could not give non-audio interface ${iface.id} back to the kernel")
                }
            }

            val session = UsbAudioSession(
                device,
                connection,
                topology,
                control,
                streamingAlts,
                quirks = UsbDeviceQuirks.quirksFor(device.vendorId, device.productId))
            handedOff = true
            return session
        } finally {
            if (!handedOff) connection.close()
        }
    }

    /**
     * Every interface on [device]'s configuration matching [topology.configurationValue],
     * independent of whether it's audio -- display-only, for a host app's Capabilities UI to
     * show a composite device's non-audio interfaces (e.g. an inline-remote HID one, see the
     * eviction-sweep comment in [activate]) instead of leaving them invisible. Doesn't open a
     * connection or claim anything itself.
     */
    fun listInterfaces(device: UsbDevice, topology: UacPlaybackTopology): List<UsbInterfaceInfo> {
        val config =
            (0 until device.configurationCount)
                .map { device.getConfiguration(it) }
                .firstOrNull { it.id == topology.configurationValue }
                ?: return emptyList()
        return (0 until config.interfaceCount)
            .map { config.getInterface(it) }
            .groupBy { it.id }
            .map { (number, altSettings) ->
                val interfaceClass = altSettings.first().interfaceClass
                val role =
                    when {
                        number == topology.controlInterfaceNumber -> UsbInterfaceInfo.Role.CONTROL
                        number == topology.streamingInterfaceNumber -> UsbInterfaceInfo.Role.STREAMING
                        interfaceClass == UsbConstants.USB_CLASS_AUDIO -> UsbInterfaceInfo.Role.OTHER_AUDIO
                        else -> UsbInterfaceInfo.Role.NON_AUDIO
                    }
                UsbInterfaceInfo(number, interfaceClass, altSettings.size, role)
            }
            .sortedBy { it.number }
    }

    /**
     * Re-evicts whatever kernel driver is bound to this session's interfaces, right before
     * streaming starts.
     *
     * Android's own UsbAlsaManager independently binds the kernel's snd-usb-audio driver to any
     * USB Audio Class device as soon as it's attached -- confirmed via logcat: its ALSA device
     * node creation (alsaFileAdded(pcmC1D0p) etc.) was observed landing *during* this class's own
     * [activate] sequence, after the one-time [UsbNative.disconnectKernelDriver] pass in
     * [activate] had already run. That kernel probe appears to still be completing
     * asynchronously at that point, so it can rebind (or finish binding) after we've already
     * evicted it once, racing our own clock/alt-setting setup -- exactly the kind of thing that
     * would make iso transfers look completely clean at our claimed interface while the device's
     * actual output stage got reconfigured out from under us by the competing driver. Calling
     * this again immediately before the first packet goes out closes that window.
     *
     * Only ever targets audio-class interfaces -- confirmed, reproduced: a composite device like
     * a headset with its own inline remote exposes that remote as one or more entirely separate
     * class=HID interfaces (not part of the Audio Interface Collection this function cares
     * about), and the raw USBDEVFS_DISCONNECT ioctl this calls doesn't distinguish "ours" from
     * "someone else's" -- it evicts whatever kernel driver (usbhid included) is currently bound
     * to whatever interface number it's given. Called before every single track, unfiltered this
     * used to permanently kill the kernel's usbhid binding to the remote the first time any track
     * ever streamed, with nothing anywhere in this codebase ever reconnecting it afterward
     * (unlike the control/streaming interfaces, which [releaseToKernel] explicitly hands back) --
     * confirmed via `adb shell getevent -lp`: the remote's input device vanished the moment
     * streaming started and never came back, and physical button presses stopped doing anything.
     */
    fun reassertKernelEviction(session: UsbAudioSession) {
        val fd = session.connection.fileDescriptor
        val defaultConfig = session.device.getConfiguration(0)
        var disconnected = 0
        var audioInterfaces = 0
        for (i in 0 until defaultConfig.interfaceCount) {
            val iface = defaultConfig.getInterface(i)
            if (iface.interfaceClass != UsbConstants.USB_CLASS_AUDIO) continue
            audioInterfaces++
            if (UsbNativeBridgeImpl.disconnectKernelDriver(fd, iface.id)) disconnected++
        }
        L.i("Re-evicted $disconnected/$audioInterfaces audio interfaces before streaming")
    }

    /**
     * Gives both interfaces back to the kernel so Android's own snd-usb-audio can register a
     * normal playback PCM substream for this device -- order matters and is the entire point of
     * this function existing separately from just calling `releaseInterface` twice in whatever
     * order.
     *
     * Read directly from the kernel source (`sound/usb/card.c`): only the *control* interface's
     * own probe ever calls `snd_usb_create_streams()`, which walks its interface-association
     * descriptor's interface list (control + streaming) and calls `snd_usb_create_stream()` for
     * each one. The streaming interface's own probe can never create its own PCM substream --
     * self-referencing `snd_usb_create_streams()` on it fails immediately ("Audio class v2/v3
     * interfaces need an interface association"), since the IAD descriptor only lives on the
     * control interface. `snd_usb_create_stream()` skips an interface outright
     * (`usb_interface_claimed(iface)`, i.e. `iface->dev.driver != NULL` -- see
     * `include/linux/usb.h` -- true for *our own* usbfs claim just as much as a real kernel
     * driver) with no retry later. And `USBDEVFS_CONNECT`'s `device_attach()` call -- what
     * `UsbDeviceConnection.releaseInterface()` issues internally on success, confirmed from AOSP's
     * own JNI/libusbhost source -- runs *synchronously*, inside that one ioctl syscall: there is
     * no asynchronous race to wait out, only ordering. So: releasing control while we still hold
     * streaming (the order this used to be in) permanently skips creating the playback substream
     * for that chip's entire lifetime, confirmed, reproduced -- it never comes back no matter how
     * long streaming sits unclaimed afterward, since control's probe already ran and decided.
     * Releasing streaming *first* means it's already unclaimed by the time control's release
     * triggers control's own synchronous reprobe-and-create-streams call.
     */
    fun releaseToKernel(session: UsbAudioSession) {
        session.streamingAltSettings[0]?.let { session.connection.releaseInterface(it) }
        session.connection.releaseInterface(session.controlInterface)
        L.i("Released streaming=${session.topology.streamingInterfaceNumber} then control=${session.controlInterface.id} to kernel")
    }

    /**
     * The inverse of [releaseToKernel]: re-claims the control and alt-0 streaming interfaces (via
     * the public, force=true API, which internally evicts whatever Android's snd-usb-audio bound
     * in the meantime) so a fresh bit-perfect session can resume on the *same* [session] object --
     * callers still need their own clock/format re-setup after this (see [UsbAudioOutput]'s init
     * logic), exactly as if this were the first activation.
     *
     * Returns false if re-claiming either interface failed (e.g. another process is genuinely
     * holding it, or the device was unplugged in the interim) -- callers must treat [session] as
     * dead in that case, the same way a mid-stream unplug is already handled elsewhere.
     */
    fun reclaimFromKernel(session: UsbAudioSession): Boolean {
        if (!session.connection.claimInterface(session.controlInterface, true)) {
            L.w("reclaimFromKernel: failed to claim control interface")
            return false
        }
        val altZero = session.streamingAltSettings[0]
        if (altZero != null && !session.connection.claimInterface(altZero, true)) {
            L.w("reclaimFromKernel: failed to claim streaming interface")
            session.connection.releaseInterface(session.controlInterface)
            return false
        }
        L.i("Reclaimed control=${session.controlInterface.id} streaming alt-0 from kernel")
        return true
    }

    fun release(session: UsbAudioSession) {
        // Streaming before control, same reasoning (and same kernel source) as releaseToKernel's
        // own doc comment -- releasing control first permanently skips creating this device's
        // playback substream for its entire remaining lifetime, confirmed, reproduced: disabling
        // USB DAC output mid-track left every fallback track, and even a later re-enable, hitting
        // "pcm device cannot support given format. Supported config are:[]" in an endless retry
        // loop until the device was unplugged. This function used to release control first; that
        // was the bug.
        try {
            for (iface in session.streamingAltSettings.values) {
                session.connection.releaseInterface(iface)
            }
            session.connection.releaseInterface(session.controlInterface)
        } finally {
            session.connection.close()
        }
    }

    /** Reads the clock source's current sample rate in Hz, or null on failure. Safe/read-only. */
    fun getClockFrequency(session: UsbAudioSession): Int? {
        val buffer = ByteArray(4)
        val wValue = CS_SAM_FREQ_CONTROL shl 8
        val wIndex = (session.topology.clockSourceId shl 8) or session.controlInterface.id
        val result =
            session.classControlTransfer(
                REQ_TYPE_CLASS_INTERFACE_GET, UAC_REQUEST_CUR, wValue, wIndex, buffer, buffer.size, 1000)
        if (result != 4) {
            D.transfer("usb-sample-rate-transfer", "sample-rate", result, mapOf("phase" to "clock-readback"))
            L.w("GET_CUR clock frequency failed: result=$result (wValue=$wValue wIndex=$wIndex)")
            return null
        }
        val hz = buffer.leUInt(0, 4)
        L.i("Clock ${session.topology.clockSourceId} current frequency: $hz Hz")
        return hz
    }

    /**
     * Fetches the real channel count from a UAC3 device's Cluster Descriptor by ID, answering
     * "does this device actually support more than stereo" directly from the device instead of
     * the hardcoded-stereo assumption [UacPlaybackTopology.channelCount] falls back to when this
     * returns null (no live session yet during pure descriptor parsing, or the fetch itself
     * failing) -- called by [UsbAudioManager.activateDac] once a session exists.
     *
     * Request parameters confirmed against the Linux kernel's own `get_cluster_channels_v3()` in
     * `sound/usb/mixer.c`: bRequest=UAC3_CS_REQ_HIGH_CAPABILITY_DESCRIPTOR (0x06), wValue is the
     * cluster ID directly (not a (control<<8) selector the way CUR/RANGE requests work), wIndex
     * is just the control interface number. The response is a `uac3_cluster_header_descriptor`
     * (wLength:2, bDescriptorType:1, bDescriptorSubtype:1, wDescriptorID:2, bNrChannels:1 -- 7
     * bytes total, per `include/linux/usb/audio-v3.h`), with the real channel count as its last
     * byte.
     */
    fun getClusterChannelCount(session: UsbAudioSession, clusterId: Int): Int? {
        val buffer = ByteArray(7)
        val result =
            session.classControlTransfer(
                REQ_TYPE_CLASS_INTERFACE_GET,
                UAC3_CS_REQ_HIGH_CAPABILITY_DESCRIPTOR,
                clusterId,
                session.controlInterface.id,
                buffer,
                buffer.size,
                1000)
        if (result != buffer.size) {
            L.w("GET cluster descriptor $clusterId failed: result=$result")
            return null
        }
        val nrChannels = buffer[6].toInt() and 0xFF
        L.i("Cluster $clusterId: bNrChannels=$nrChannels")
        return nrChannels
    }

    /**
     * Reads the clock source's actual supported sample rate sub-ranges via the UAC 2.0/3.0 RANGE
     * request (each a dMIN/dMAX/dRES triple per the spec; only MIN/MAX are kept since membership
     * testing is all this is used for), or null on failure. This was never queried anywhere in
     * this codebase before -- [setClockFrequency] was always just trusted blindly on the strength
     * of its own SET_CUR+readback succeeding, which a real device demonstrated is not actually
     * proof the rate took effect (see [UsbAudioSession.clockSupportedRates]). Safe/read-only, same
     * as [getClockFrequency].
     */
    fun getClockFrequencyRanges(session: UsbAudioSession): List<Pair<Int, Int>>? {
        val buffer = ByteArray(2 + MAX_CLOCK_SUBRANGES * 12)
        val wValue = CS_SAM_FREQ_CONTROL shl 8
        val wIndex = (session.topology.clockSourceId shl 8) or session.controlInterface.id
        val result =
            session.classControlTransfer(
                REQ_TYPE_CLASS_INTERFACE_GET, UAC_REQUEST_RANGE, wValue, wIndex, buffer, buffer.size, 1000)
        D.transfer("usb-clock-range-transfer", "sample-rate", result)
        if (result < 2) {
            L.w("GET_RANGE clock frequency failed: result=$result (wValue=$wValue wIndex=$wIndex)")
            return null
        }
        val numSubRanges = buffer.leUInt(0, 2)
        val ranges = mutableListOf<Pair<Int, Int>>()
        for (i in 0 until numSubRanges) {
            val base = 2 + i * 12
            if (base + 12 > result) break // device declared more sub-ranges than it sent back
            ranges.add(buffer.leUInt(base, 4) to buffer.leUInt(base + 4, 4))
        }
        L.i("Clock ${session.topology.clockSourceId} supported rate ranges: $ranges")
        return ranges
    }

    /**
     * Reads the clock source's CLOCK_VALID bit, or null if this control isn't readable on this
     * device. Isochronous OUT has no device-side handshake at all -- "clean, 0-error transfer"
     * only means the host successfully put bytes on the wire on schedule, never that the device
     * actually had a locked clock to render them with. This is the one piece of ground truth the
     * device itself can report back about whether it's actually ready to stream.
     */
    fun getClockValid(session: UsbAudioSession): Boolean? {
        val buffer = ByteArray(1)
        val wValue = CS_CLOCK_VALID_CONTROL shl 8
        val wIndex = (session.topology.clockSourceId shl 8) or session.controlInterface.id
        val result =
            session.classControlTransfer(
                REQ_TYPE_CLASS_INTERFACE_GET, UAC_REQUEST_CUR, wValue, wIndex, buffer, buffer.size, 1000)
        if (result != 1) {
            L.w("GET_CUR clock valid failed: result=$result (wValue=$wValue wIndex=$wIndex)")
            return null
        }
        val valid = (buffer[0].toInt() and 0x01) != 0
        L.i("Clock ${session.topology.clockSourceId} valid=$valid")
        return valid
    }

    /**
     * Puts the playback path's Clock Selector on [UacPlaybackTopology.clockSelectorPin] (#129),
     * unless it is already there; nothing is sent when the path has no selector. Reads the
     * current pin first so a device already on the right input gets no write at all.
     */
    fun selectClockInput(session: UsbAudioSession): ControlWriteOutcome {
        val selectorId = session.topology.clockSelectorId
        val pin = session.topology.clockSelectorPin
        if (selectorId < 0 || pin <= 0) return ControlWriteOutcome.Unsupported
        val wValue = CX_CLOCK_SELECTOR_CONTROL shl 8
        val wIndex = (selectorId shl 8) or session.controlInterface.id
        val current = ByteArray(1)
        val read =
            session.classControlTransfer(
                REQ_TYPE_CLASS_INTERFACE_GET, UAC_REQUEST_CUR, wValue, wIndex, current, current.size, 1000)
        val currentPin = if (read == 1) current[0].toInt() and 0xFF else null
        val result =
            if (currentPin == pin) {
                0
            } else {
                val buffer = byteArrayOf(pin.toByte())
                session
                    .classControlTransfer(
                        REQ_TYPE_CLASS_INTERFACE_SET, UAC_REQUEST_CUR, wValue, wIndex, buffer, buffer.size, 1000)
                    .also {
                        L.i(
                            "SET_CUR clock selector $selectorId to pin $pin " +
                                "(was ${currentPin ?: "unreadable"}): result=$it")
                    }
            }
        return if (result >= 0) ControlWriteOutcome.Success else ControlWriteOutcome.TransferFailed
    }

    /** Attempts to set the clock source sample rate in Hz, then reads it back to confirm. */
    fun setClockFrequency(session: UsbAudioSession, hz: Int): ClockWriteOutcome {
        val wValue = CS_SAM_FREQ_CONTROL shl 8
        val wIndex = (session.topology.clockSourceId shl 8) or session.controlInterface.id
        val buffer = leBytes(hz, 4)
        val result =
            session.classControlTransfer(
                REQ_TYPE_CLASS_INTERFACE_SET, UAC_REQUEST_CUR, wValue, wIndex, buffer, buffer.size, 1000)
        D.transfer("usb-sample-rate-transfer", "sample-rate", result, mapOf("rateHz" to hz))
        if (result < 0) {
            L.w("SET_CUR clock frequency to $hz Hz failed: result=$result")
            return ClockWriteOutcome.TransferFailed
        }
        val readBack = getClockFrequency(session)
        val ok = readBack == hz
        L.i("SET_CUR clock frequency to $hz Hz: write result=$result, readback=$readBack, match=$ok")
        return if (ok) ClockWriteOutcome.Confirmed(hz) else ClockWriteOutcome.Mismatch(hz, readBack)
    }

    /**
     * Reads a UAC 1.0 streaming endpoint's current Sampling Frequency Control, in Hz, or null on
     * failure. UAC 1.0 has no Clock Source entity ([UacPlaybackTopology.clockSourceId] is always
     * -1); the rate is instead a 3-byte (not UAC 2.0/3.0's 4-byte) property of the endpoint
     * itself, addressed by endpoint address rather than by entity id + control interface.
     */
    fun getUac1EndpointSampleRate(session: UsbAudioSession, endpointAddress: Int): Int? {
        val buffer = ByteArray(3)
        val wValue = CS_SAM_FREQ_CONTROL shl 8
        val result =
            session.classControlTransfer(
                REQ_TYPE_CLASS_ENDPOINT_GET,
                UAC1_REQUEST_GET_CUR,
                wValue,
                endpointAddress,
                buffer,
                buffer.size,
                1000)
        if (result != 3) {
            D.transfer("usb-sample-rate-transfer", "sample-rate", result, mapOf("phase" to "uac1-readback"))
            L.w("GET_CUR UAC1 endpoint sample rate (ep=0x${"%02x".format(endpointAddress)}) failed: result=$result")
            return null
        }
        val hz = buffer.leUInt(0, 3)
        L.i("UAC1 endpoint 0x${"%02x".format(endpointAddress)} current sample rate: $hz Hz")
        return hz
    }

    /**
     * Sets a UAC 1.0 streaming endpoint's Sampling Frequency Control, then reads it back to
     * confirm. Must be called only after [selectFormat] has switched the streaming interface to
     * the alternate setting owning this endpoint -- unlike UAC 2.0/3.0's entity-addressed Clock
     * Source, this endpoint doesn't functionally exist (and this request isn't meaningful) until
     * that alternate setting is actually active.
     */
    fun setUac1EndpointSampleRate(
        session: UsbAudioSession,
        endpointAddress: Int,
        hz: Int,
        // False for a device with UsbDeviceQuirk.SKIP_SAMPLE_RATE_READBACK (#132): the write is
        // reported as Mismatch(hz, null), "not read back", for the caller's UAC 1.0 tolerance.
        readBack: Boolean = true,
        transferAttempt: Int = 1,
    ): ClockWriteOutcome {
        val wValue = CS_SAM_FREQ_CONTROL shl 8
        val buffer = leBytes(hz, 3)
        val result =
            session.classControlTransfer(
                REQ_TYPE_CLASS_ENDPOINT_SET,
                UAC_REQUEST_CUR, // SET_CUR is 0x01 in UAC1 too -- only GET_CUR differs (0x81)
                wValue,
                endpointAddress,
                buffer,
                buffer.size,
                1000)
        D.transfer("usb-sample-rate-transfer", "sample-rate", result,
            mapOf("rateHz" to hz, "phase" to "uac1", "transferAttempt" to transferAttempt))
        if (result < 0) {
            L.w("SET_CUR UAC1 endpoint sample rate to $hz Hz failed: result=$result")
            return ClockWriteOutcome.TransferFailed
        }
        val readBackHz = if (readBack) getUac1EndpointSampleRate(session, endpointAddress) else null
        val ok = readBackHz == hz
        L.i(
            "SET_CUR UAC1 endpoint 0x${"%02x".format(endpointAddress)} sample rate to $hz Hz: " +
                "write result=$result, readback=${if (readBack) readBackHz else "skipped (device quirk)"}, match=$ok")
        return if (ok) ClockWriteOutcome.Confirmed(hz) else ClockWriteOutcome.Mismatch(hz, readBackHz)
    }

    /** Reads the Feature Unit's mute state for [channel] (0=master, 1=left, 2=right), or null. */
    fun getMute(session: UsbAudioSession, channel: Int = 0): Boolean? {
        val unitId = session.topology.outputFeatureUnitId
        if (unitId < 0) return null
        val buffer = ByteArray(1)
        val wValue = (FU_MUTE_CONTROL shl 8) or channel
        val wIndex = (unitId shl 8) or session.controlInterface.id
        val result =
            session.classControlTransfer(
                REQ_TYPE_CLASS_INTERFACE_GET,
                curRequest(session.topology, get = true),
                wValue,
                wIndex,
                buffer,
                buffer.size,
                1000)
        if (result != 1) {
            L.w("GET_CUR mute (unit=$unitId ch=$channel) failed: result=$result")
            return null
        }
        return buffer[0].toInt() != 0
    }

    /** Sets the Feature Unit's mute state for [channel] (0=master, 1=left, 2=right). */
    fun setMute(session: UsbAudioSession, muted: Boolean, channel: Int = 0): ControlWriteOutcome {
        val unitId = session.topology.outputFeatureUnitId
        if (unitId < 0) return ControlWriteOutcome.Unsupported
        val wValue = (FU_MUTE_CONTROL shl 8) or channel
        val wIndex = (unitId shl 8) or session.controlInterface.id
        val buffer = byteArrayOf(if (muted) 1 else 0)
        val result =
            session.classControlTransfer(
                REQ_TYPE_CLASS_INTERFACE_SET, UAC_REQUEST_CUR, wValue, wIndex, buffer, buffer.size, 1000)
        L.i("SET_CUR mute (unit=$unitId ch=$channel) to $muted: result=$result")
        return if (result >= 0) ControlWriteOutcome.Success else ControlWriteOutcome.TransferFailed
    }

    /** Reads the Feature Unit's volume for [channel] (0=master, 1=left, 2=right), in 1/256 dB. */
    fun getVolume(session: UsbAudioSession, channel: Int): Int? {
        val unitId = session.topology.outputFeatureUnitId
        if (unitId < 0) return null
        val buffer = ByteArray(2)
        val wValue = (FU_VOLUME_CONTROL shl 8) or channel
        val wIndex = (unitId shl 8) or session.controlInterface.id
        val result =
            session.classControlTransfer(
                REQ_TYPE_CLASS_INTERFACE_GET,
                curRequest(session.topology, get = true),
                wValue,
                wIndex,
                buffer,
                buffer.size,
                1000)
        if (result != 2) {
            L.w("GET_CUR volume (unit=$unitId ch=$channel) failed: result=$result")
            return null
        }
        // Signed 16-bit, 1/256 dB units (0x0000 = 0dB).
        return (buffer[0].toInt() and 0xFF) or (buffer[1].toInt() shl 8)
    }

    internal data class VolumeLimits(val min: Int, val max: Int, val step: Int) {
        fun target(requested: Int, capPercent: Int): Int {
            val capped = capToMaxPercent(requested, min to max, capPercent).coerceIn(min, max)
            return min + (capped - min) / step * step
        }
    }

    internal fun readVolumeLimits(version: Int, get: (Int, ByteArray) -> Int): VolumeLimits? {
        fun signed(bytes: ByteArray, offset: Int) = bytes.u8(offset) or (bytes[offset + 1].toInt() shl 8)
        fun word(request: Int): Int? {
            val bytes = ByteArray(2)
            return if (get(request, bytes) == 2) signed(bytes, 0) else null
        }
        val limits = if (version == 1) {
            VolumeLimits(word(0x82) ?: return null, word(0x83) ?: return null, word(0x84) ?: return null)
        } else {
            val bytes = ByteArray(8)
            if (get(UAC_REQUEST_RANGE, bytes) != bytes.size || bytes.u16(0) < 1) return null
            VolumeLimits(signed(bytes, 2), signed(bytes, 4), signed(bytes, 6))
        }
        return limits.takeIf { it.max > it.min && it.step >= 0 }?.let { it.copy(step = it.step.coerceAtLeast(1)) }
    }

    internal fun volumeLimits(session: UsbAudioSession, channel: Int): VolumeLimits? {
        if (channel !in session.topology.volumeChannels) return null
        val index = (session.topology.outputFeatureUnitId shl 8) or session.controlInterface.id
        return readVolumeLimits(session.topology.uacVersion) { request, bytes ->
            val count = session.classControlTransfer(REQ_TYPE_CLASS_INTERFACE_GET, request,
                (FU_VOLUME_CONTROL shl 8) or channel, index, bytes, bytes.size, 1000)
            L.i("Volume range request=0x${request.toString(16)} unit=${session.topology.outputFeatureUnitId} ch=$channel bytes=$count")
            count
        }
    }

    fun getVolumeRange(session: UsbAudioSession, channel: Int): Pair<Int, Int>? =
        volumeLimits(session, channel)?.let { it.min to it.max }

    /** Call with the device sequence lock for active streams. All values are signed 1/256 dB. */
    internal fun adjustVolume(session: UsbAudioSession, channel: Int, requested: Int?, percent: Int, source: String, delta: Int = 0): Int? {
        val before = getVolume(session, channel)
        val limits = volumeLimits(session, channel)
        val wanted = if (before != null && limits != null) {
            val stepDelta = if (delta == 0) 0 else kotlin.math.sign(delta.toFloat()).toInt() * maxOf(kotlin.math.abs(delta), limits.step)
            (requested ?: before) + stepDelta
        } else null
        val target = if (wanted != null && limits != null) limits.target(wanted, percent) else null
        val write = if (target != null && target != before) setVolume(session, target, channel) else null
        val after = if (write != null) getVolume(session, channel) else before
        val confirmed = target != null && after == target && (write == null || write == ControlWriteOutcome.Success)
        val result = when {
            target == null -> "skipped_read_failed"
            write == null -> "unchanged"
            else -> write.toString()
        }
        io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
            "usb-volume", if (confirmed) "INFO" else "WARN",
            "Volume source=$source unit=${session.topology.outputFeatureUnitId} ch=$channel before=$before requested=${wanted ?: requested} write=$result readback=$after",
            mapOf("source" to source, "uac" to session.topology.uacVersion, "unit" to session.topology.outputFeatureUnitId,
                "channel" to channel, "before" to before, "requested" to (wanted ?: requested), "delta" to delta,
                "min" to limits?.min, "max" to limits?.max, "resolution" to limits?.step, "appliedTarget" to target,
                "write" to result, "readback" to after, "confirmed" to confirmed))
        return after.takeIf { confirmed }

    }

    /**
     * Caps [value] so it can never request more gain than [maxPercent]% of [range] allows -- the
     * single enforcement point behind [UsbDacPreferences.maxVolumePercent][
     * org.ostrichbat2k.usbdac.UsbDacPreferences.maxVolumePercent]. Same min..max-relative percent
     * scheme as the hardware slider (0% = [range]'s quietest, 100% = its loudest), and the same
     * "can't clamp against a range we don't have" fallback: a null [range] returns [value]
     * unchanged, since this only ever runs once the range has actually been read back.
     */
    fun capToMaxPercent(value: Int, range: Pair<Int, Int>?, maxPercent: Int): Int {
        val r = range ?: return value
        val cap = r.first + (r.second - r.first) * maxPercent.coerceIn(0, 100) / 100
        return value.coerceAtMost(cap)
    }

    /** Sets the Feature Unit's volume for [channel] (0=master, 1=left, 2=right), in 1/256 dB. */
    fun setVolume(session: UsbAudioSession, value: Int, channel: Int): ControlWriteOutcome {
        val unitId = session.topology.outputFeatureUnitId
        if (channel !in session.topology.volumeChannels) return ControlWriteOutcome.Unsupported
        val wValue = (FU_VOLUME_CONTROL shl 8) or channel
        val wIndex = (unitId shl 8) or session.controlInterface.id
        val buffer = byteArrayOf((value and 0xFF).toByte(), ((value shr 8) and 0xFF).toByte())
        val result =
            session.classControlTransfer(
                REQ_TYPE_CLASS_INTERFACE_SET, UAC_REQUEST_CUR, wValue, wIndex, buffer, buffer.size, 1000)
        L.i("SET_CUR volume (unit=$unitId ch=$channel) to $value: result=$result")
        return if (result == buffer.size) ControlWriteOutcome.Success else ControlWriteOutcome.TransferFailed
    }

    /**
     * Reads a Mixer Unit's programmable gain for one (input channel, output channel) pair, in
     * 1/256 dB, or null on failure. Unlike a Feature Unit's single mute/volume, a Mixer Unit's
     * "control selector" slot in wValue is the 1-based *input* channel number itself (not a
     * fixed selector constant), with the 1-based output channel in the low byte -- confirmed
     * against the Linux kernel's own usbmixer (sound/usb/mixer.c: build_mixer_unit_ctl's
     * `cval->control = in_ch + 1`, then validx = (control << 8) | output_channel).
     */
    fun getMixerGain(session: UsbAudioSession, mixerUnitId: Int, inputChannel: Int, outputChannel: Int): Int? {
        val buffer = ByteArray(2)
        val wValue = (inputChannel shl 8) or outputChannel
        val wIndex = (mixerUnitId shl 8) or session.controlInterface.id
        val result =
            session.classControlTransfer(
                REQ_TYPE_CLASS_INTERFACE_GET,
                curRequest(session.topology, get = true),
                wValue,
                wIndex,
                buffer,
                buffer.size,
                1000)
        if (result != 2) {
            L.w(
                "GET_CUR mixer gain (unit=$mixerUnitId in=$inputChannel out=$outputChannel) " +
                    "failed: result=$result")
            return null
        }
        return (buffer[0].toInt() and 0xFF) or (buffer[1].toInt() shl 8)
    }

    /** Reads a Mixer Unit's gain range for one (input channel, output channel) pair, or null. */
    fun getMixerGainRange(
        session: UsbAudioSession,
        mixerUnitId: Int,
        inputChannel: Int,
        outputChannel: Int,
    ): Pair<Int, Int>? {
        val buffer = ByteArray(8)
        val wValue = (inputChannel shl 8) or outputChannel
        val wIndex = (mixerUnitId shl 8) or session.controlInterface.id
        val result =
            session.classControlTransfer(
                REQ_TYPE_CLASS_INTERFACE_GET, UAC_REQUEST_RANGE, wValue, wIndex, buffer, buffer.size, 1000)
        if (result < 8) {
            L.w(
                "GET_RANGE mixer gain (unit=$mixerUnitId in=$inputChannel out=$outputChannel) " +
                    "failed: result=$result")
            return null
        }
        val min = (buffer[2].toInt() and 0xFF) or (buffer[3].toInt() shl 8)
        val max = (buffer[4].toInt() and 0xFF) or (buffer[5].toInt() shl 8)
        L.i(
            "Mixer gain range (unit=$mixerUnitId in=$inputChannel out=$outputChannel): " +
                "min=$min max=$max")
        return min to max
    }

    /** Sets a Mixer Unit's programmable gain for one (input channel, output channel) pair. */
    fun setMixerGain(
        session: UsbAudioSession,
        mixerUnitId: Int,
        inputChannel: Int,
        outputChannel: Int,
        value: Int,
    ): ControlWriteOutcome {
        val wValue = (inputChannel shl 8) or outputChannel
        val wIndex = (mixerUnitId shl 8) or session.controlInterface.id
        val buffer = byteArrayOf((value and 0xFF).toByte(), ((value shr 8) and 0xFF).toByte())
        val result =
            session.classControlTransfer(
                REQ_TYPE_CLASS_INTERFACE_SET, UAC_REQUEST_CUR, wValue, wIndex, buffer, buffer.size, 1000)
        L.i(
            "SET_CUR mixer gain (unit=$mixerUnitId in=$inputChannel out=$outputChannel) to " +
                "$value: result=$result")
        return if (result >= 0) ControlWriteOutcome.Success else ControlWriteOutcome.TransferFailed
    }

    /** Reads a UAC 3.0 Power Domain's current state (0=D0/full power, 1=D1, 2=D2), or null. */
    fun getPowerDomainState(session: UsbAudioSession, powerDomainId: Int): Int? {
        val buffer = ByteArray(1)
        val wValue = AC_POWER_DOMAIN_CONTROL shl 8
        val wIndex = (powerDomainId shl 8) or session.controlInterface.id
        val result =
            session.classControlTransfer(
                REQ_TYPE_CLASS_INTERFACE_GET, UAC_REQUEST_CUR, wValue, wIndex, buffer, buffer.size, 1000)
        if (result != 1) {
            L.w("GET_CUR power domain state (id=$powerDomainId) failed: result=$result")
            return null
        }
        return buffer[0].toInt() and 0xFF
    }

    /** Sets a UAC 3.0 Power Domain's state. Does not wait out any recovery time itself. */
    fun setPowerDomainState(session: UsbAudioSession, powerDomainId: Int, state: Int): ControlWriteOutcome {
        val wValue = AC_POWER_DOMAIN_CONTROL shl 8
        val wIndex = (powerDomainId shl 8) or session.controlInterface.id
        val buffer = byteArrayOf(state.toByte())
        val result =
            session.classControlTransfer(
                REQ_TYPE_CLASS_INTERFACE_SET, UAC_REQUEST_CUR, wValue, wIndex, buffer, buffer.size, 1000)
        L.i("SET_CUR power domain state (id=$powerDomainId) to $state: result=$result")
        return if (result >= 0) ControlWriteOutcome.Success else ControlWriteOutcome.TransferFailed
    }

    /**
     * Wakes [powerDomainId] to D0 (full power) if it isn't already there, then blocks for
     * exactly as long as the device itself declared it needs to actually be ready -- mirroring
     * the real Linux kernel driver (sound/usb/power.c: snd_usb_power_domain_set), which performs
     * this exact GET-then-SET-then-wait sequence before ever streaming to a UAC 3.0 device.
     * This codebase never did any of this before it was discovered via a full topology dump;
     * every previous "clean transfer, no sound" run could plausibly have been streaming into a
     * domain that was still asleep, or mid-wake, the whole time -- with absolutely nothing
     * visible about that at the USB protocol level, since isochronous OUT has no handshake to
     * reveal it either way.
     */
    fun wakePowerDomain(session: UsbAudioSession, powerDomainId: Int, d1RecoveryUs: Int, d2RecoveryUs: Int) {
        val current = getPowerDomainState(session, powerDomainId)
        if (current == null) {
            L.w("Could not read power domain $powerDomainId state; skipping wake")
            return
        }
        if (current == UsbAudioManager.PD_STATE_D0) {
            L.i("Power domain $powerDomainId already in D0")
            return
        }
        if (setPowerDomainState(session, powerDomainId, UsbAudioManager.PD_STATE_D0) != ControlWriteOutcome.Success) {
            L.w("Failed to set power domain $powerDomainId to D0")
            return
        }
        val recoveryUs =
            when (current) {
                UsbAudioManager.PD_STATE_D1 -> d1RecoveryUs
                UsbAudioManager.PD_STATE_D2 -> d2RecoveryUs
                else -> 0
            }
        L.i("Power domain $powerDomainId: D$current -> D0, waiting ${recoveryUs}us")
        if (recoveryUs > 0) {
            Thread.sleep(recoveryUs / 1000L, (recoveryUs % 1000L * 1000).toInt())
        }
    }

    /**
     * Switches the streaming interface to alternate setting 0, the zero-bandwidth setting with no
     * streaming endpoint, so the clock can be changed with nothing streaming (#122).
     */
    fun selectZeroBandwidth(session: UsbAudioSession): ControlWriteOutcome {
        val iface = session.streamingAltSettings[0]
        if (iface == null) {
            L.w("No interface for alternate setting 0")
            return ControlWriteOutcome.Unsupported
        }
        val ok = session.setInterfaceWithQuirks(iface)
        L.i("setInterface(alt=0): $ok")
        return if (ok) ControlWriteOutcome.Success else ControlWriteOutcome.TransferFailed
    }

    /** How [UsbDeviceQuirk] delays wait; replaced in tests. */
    internal var sleep: (Long) -> Unit = Thread::sleep

    private const val CONTROL_DELAY_20MS = 20L
    private const val CONTROL_DELAY_5MS = 5L
    private const val CONTROL_DELAY_1MS = 1L
    private const val INTERFACE_DELAY_MS = 50L

    /**
     * Every class-specific control request goes through here, so a device with one of the
     * `CONTROL_DELAY_*` quirks gets its pause after each one, as Linux's `snd_usb_ctl_msg_quirk`
     * does (#132).
     */
    @Suppress("LongParameterList") // Mirrors UsbDeviceConnection.controlTransfer's own parameters.
    private fun UsbAudioSession.classControlTransfer(
        requestType: Int,
        request: Int,
        value: Int,
        index: Int,
        buffer: ByteArray,
        length: Int,
        timeout: Int,
    ): Int {
        val result = connection.controlTransfer(requestType, request, value, index, buffer, length, timeout)
        when {
            UsbDeviceQuirk.CONTROL_DELAY_20MS in quirks -> sleep(CONTROL_DELAY_20MS)
            UsbDeviceQuirk.CONTROL_DELAY_5MS in quirks -> sleep(CONTROL_DELAY_5MS)
            UsbDeviceQuirk.CONTROL_DELAY_1MS in quirks -> sleep(CONTROL_DELAY_1MS)
        }
        return result
    }

    /** SET_INTERFACE, plus the pause a device with [UsbDeviceQuirk.INTERFACE_DELAY] needs after it (#132). */
    private fun UsbAudioSession.setInterfaceWithQuirks(iface: UsbInterface): Boolean =
        connection.setInterface(iface).also { if (UsbDeviceQuirk.INTERFACE_DELAY in quirks) sleep(INTERFACE_DELAY_MS) }

    /** Switches the streaming interface to the alternate setting for [format]. */
    fun selectFormat(session: UsbAudioSession, format: UacStreamFormat): ControlWriteOutcome {
        val iface = session.streamingAltSettings[format.alternateSetting]
        if (iface == null) {
            L.w("No interface for alternate setting ${format.alternateSetting}")
            return ControlWriteOutcome.Unsupported
        }
        val ok = session.setInterfaceWithQuirks(iface)
        L.i("setInterface(alt=${format.alternateSetting}, ${format.bitResolution}-bit): $ok")
        return if (ok) ControlWriteOutcome.Success else ControlWriteOutcome.TransferFailed
    }
}
