/*
 * Copyright (c) 2026 libusbdac Project
 * UsbDeviceDiscoveryImpl.kt is part of libusbdac.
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

package org.ostrichbat2k.usbdac.discovery

import org.ostrichbat2k.usbdac.UsbAudioManager
import org.ostrichbat2k.usbdac.UsbAudioTuning
import org.ostrichbat2k.usbdac.UsbDacPreferences
import org.ostrichbat2k.usbdac.claim.UsbClaimController
import org.ostrichbat2k.usbdac.control.UsbVolumeController
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.hardware.usb.UsbConstants
import android.hardware.usb.UsbDevice
import android.hardware.usb.UsbManager
import android.os.Build
import io.github.huleixin.tingyu.playback.usb.UsbExclusiveDiagnostics as D
import java.util.concurrent.CopyOnWriteArraySet
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.ostrichbat2k.usbdac.diagnostics.UsbLog as L

/**
 * Everything this app decides about *which* USB Audio Class devices are physically attached and
 * whether we're permitted to use them -- previously mixed into [UsbAudioManager] alongside
 * unrelated concerns (DAC activation, live control state, ABX testing). Pulled out here for the
 * same reason [UsbVolumeController]/[UsbClaimController] were: this is a fully self-contained
 * concern (it never touches a claimed interface, a session, or anything hardware-sequencing-
 * related) that [UsbAudioManager] merely reacts to, not something it needs to own directly.
 *
 * Registers its own [BroadcastReceiver] for exactly the three USB-specific actions this concern
 * needs (attach, detach, our own permission-result broadcast) -- deliberately not
 * `UsbAudioTuning.ACTION_VOLUME_CHANGED` too, even though the pre-extraction code shared one receiver for all
 * four: that broadcast is a volume/control concern with nothing to do with device presence, and
 * [UsbAudioManager] keeps its own separate, smaller receiver for it instead of this class having
 * to know anything about volume routing.
 *
 * [onDeviceDetached] and [onRefreshed] are the only two points where something outside this
 * class's own concern needs to react to what happens here: a detach has to tear down any active
 * DAC session (not this class's job), and [UsbAudioManager]'s own "already tried activating this
 * attachment" bookkeeping needs pruning whenever the attached-device set changes, same timing as
 * before extraction -- synchronously, right after [devices] itself updates.
 *
 * Device-detected/permission-result notices go through [log] (defaulting to a no-op), the same
 * host-observable surface every other library component feeds -- not a hardcoded [android.widget.Toast]
 * (#64): a library has no business deciding a host app wants a system Toast for this, and a host
 * that *does* want one can trivially show it itself off whatever [log] is wired to.
 */
internal class UsbDeviceDiscoveryImpl(
    private val context: Context,
    private val usbManager: UsbManager,
    private val usbSettings: UsbDacPreferences,
    private val actionUsbPermission: String,
    private val onDeviceDetached: () -> Unit,
    private val onRefreshed: (List<UsbAudioDevice>) -> Unit = {},
    private val log: (String) -> Unit = {},
    private val onPermissionResult: (UsbDevice?, Boolean) -> Unit = { _, _ -> },
) : UsbDeviceDiscovery {
    private val _devices = MutableStateFlow<List<UsbAudioDevice>>(emptyList())
    override val devices: StateFlow<List<UsbAudioDevice>> = _devices.asStateFlow()

    private var started = false
    private var knownDeviceNames = emptySet<String>()
    // Device names (keyed like knownDeviceNames' display names, but the raw deviceName) we've
    // already called requestPermission() for during their current attachment -- so a user's
    // explicit denial doesn't turn into a repeated dialog-spam loop every time the resulting
    // ACTION_USB_PERMISSION broadcast re-triggers refresh() (see onReceive/actionUsbPermission).
    // Pruned down to currently-attached devices on every refresh(), so a physical detach/replug
    // (confirmed, reproduced: doesn't always carry the permission grant over) gets a fresh
    // automatic attempt, same as a genuinely new device.
    private var permissionRequestedFor = emptySet<String>()

    private val receiver =
        object : BroadcastReceiver() {
            override fun onReceive(ctx: Context, intent: Intent) {
                when (intent.action) {
                    UsbManager.ACTION_USB_DEVICE_ATTACHED -> {
                        L.i("USB device attached: ${intentDevice(intent)?.deviceName}")
                        refresh()
                    }
                    UsbManager.ACTION_USB_DEVICE_DETACHED -> {
                        D.deviceEvent(intentDevice(intent), "usb-device-detached", "success", "Device detached")
                        L.i("USB device detached: ${intentDevice(intent)?.deviceName}")
                        onDeviceDetached()
                        refresh()
                    }
                    actionUsbPermission -> {
                        handlePermissionIntent(intent)
                    }
                }
            }
        }

    internal fun handlePermissionIntent(intent: Intent) {
        val device = intentDevice(intent)
        val hasDeviceExtra = device != null
        val hasGrantedExtra = intent.hasExtra(UsbManager.EXTRA_PERMISSION_GRANTED)
        val granted = intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)
        D.deviceEvent(device, "usb-permission-result", if (granted && device != null) "success" else "failed",
            if (granted && device != null) "System permission granted" else "Permission denied, cancelled or missing device extra",
            mapOf("granted" to granted, "hasDeviceExtra" to hasDeviceExtra, "hasGrantedExtra" to hasGrantedExtra))
        L.i(
            "USB permission result for ${device?.deviceName ?: "null"}: " +
                "granted=$granted hasDeviceExtra=$hasDeviceExtra hasGrantedExtra=$hasGrantedExtra"
        )
        io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
            category = "permission",
            level = if (granted && device != null) "INFO" else "WARN",
            message = "USB permission broadcast: device=${device?.productName ?: device?.deviceName ?: "null"} granted=$granted",
            fields = mapOf(
                "device" to (device?.productName ?: device?.deviceName ?: ""),
                "vid" to (device?.vendorId ?: 0),
                "pid" to (device?.productId ?: 0),
                "granted" to granted,
                "hasDeviceExtra" to hasDeviceExtra,
                "hasGrantedExtra" to hasGrantedExtra,
                "action" to (intent.action ?: ""),
            ),
        )
        if (device != null) {
            val label = device.productName ?: device.deviceName
            log(
                if (granted) "USB DAC permission granted: $label"
                else "USB DAC permission denied: $label"
            )
        } else {
            log("USB DAC permission result missing device extra (granted=$granted)")
        }
        onPermissionResult(device, granted)
        refresh()
    }

    private fun intentDevice(intent: Intent): UsbDevice? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent.getParcelableExtra(UsbManager.EXTRA_DEVICE, UsbDevice::class.java)
        } else {
            @Suppress("DEPRECATION") intent.getParcelableExtra(UsbManager.EXTRA_DEVICE)
        }

    /** Begins listening for USB device attach/detach/permission events. Call once at startup. */
    override fun start() {
        if (started) return
        started = true
        activeInstances.add(this)

        val filter =
            IntentFilter().apply {
                addAction(UsbManager.ACTION_USB_DEVICE_ATTACHED)
                addAction(UsbManager.ACTION_USB_DEVICE_DETACHED)
                addAction(actionUsbPermission)
            }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("UnspecifiedRegisterReceiverFlag") context.registerReceiver(receiver, filter)
        }

        refresh()
    }

    /** Requests permission to use [device]. The result arrives asynchronously via broadcast. */
    override fun requestPermission(device: UsbDevice) {
        D.deviceEvent(device, "usb-permission-request", "started", fields = mapOf("granted" to usbManager.hasPermission(device)))
        io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
            category = "permission",
            level = "INFO",
            message = "Requesting USB permission dialog for ${device.productName ?: device.deviceName}",
            fields = mapOf(
                "device" to (device.productName ?: device.deviceName),
                "vid" to device.vendorId,
                "pid" to device.productId,
                "hasPermissionAlready" to usbManager.hasPermission(device),
            ),
        )
        val explicitIntent =
            Intent(actionUsbPermission)
                .setPackage(context.packageName)
                .setClass(context, UsbPermissionReceiver::class.java)
        val flags =
            PendingIntent.FLAG_UPDATE_CURRENT or
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
        val permissionIntent = PendingIntent.getBroadcast(context, device.deviceId, explicitIntent, flags)
        try {
            usbManager.requestPermission(device, permissionIntent)
        } catch (error: RuntimeException) {
            D.deviceEvent(device, "usb-permission-result", "failed", "${error.javaClass.simpleName}: ${error.message}")
            throw error
        }
    }

    internal fun refresh() {
        val found =
            usbManager.deviceList.values.filter { it.isAudioDevice() }.map {
                UsbAudioDevice(it, usbManager.hasPermission(it))
            }

        val newNames = found.map { it.displayName }.toSet()
        for (audio in found) {
            D.deviceEvent(audio.device, "usb-device-enumerate", "success", fields = mapOf("granted" to audio.hasPermission))
        }
        if (found.isEmpty()) D.deviceEvent(null, "usb-device-enumerate", "success", "No audio device", mapOf("count" to 0))
        for (name in newNames - knownDeviceNames) {
            log("USB Audio Device detected: $name")
        }
        knownDeviceNames = newNames

        // Getting permission is cheap and worth doing eagerly -- it's just an Android dialog,
        // never touches the USB interface itself. Actually activating is not: see
        // UsbAudioManager.ensureActivated's doc comment for why that stays lazy instead.
        for (audioDevice in found) {
            val name = audioDevice.device.deviceName
            if (usbSettings.enabled && !audioDevice.hasPermission && name !in permissionRequestedFor) {
                // Auto-request instead of waiting for the user to manually tap "Retry
                // activation" (UsbAudioManager.retryActivation()) -- the common real-world
                // trigger is a replug that didn't carry the grant over, not a first-ever attach.
                // permissionRequestedFor guards against re-asking every time the (denied) result
                // broadcast loops back into another refresh() call below.
                L.i("Permission not granted for ${audioDevice.displayName}, requesting automatically")
                permissionRequestedFor = permissionRequestedFor + name
                requestPermission(audioDevice.device)
            }
        }
        permissionRequestedFor = permissionRequestedFor intersect found.map { it.device.deviceName }.toSet()

        L.d("USB audio devices: ${found.map { it.displayName to it.hasPermission }}")
        _devices.value = found
        onRefreshed(found)
    }

    private fun UsbDevice.isAudioDevice(): Boolean =
        (0 until interfaceCount).any { getInterface(it).interfaceClass == UsbConstants.USB_CLASS_AUDIO }

    companion object {
        private val activeInstances = CopyOnWriteArraySet<UsbDeviceDiscoveryImpl>()

        @JvmStatic
        fun dispatchPermissionBroadcast(context: Context, intent: Intent) {
            var dispatched = false
            for (instance in activeInstances) {
                if (intent.action == null || intent.action == instance.actionUsbPermission) {
                    instance.handlePermissionIntent(intent)
                    dispatched = true
                }
            }
            if (!dispatched) {
                val device = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(UsbManager.EXTRA_DEVICE, UsbDevice::class.java)
                } else {
                    @Suppress("DEPRECATION") intent.getParcelableExtra(UsbManager.EXTRA_DEVICE)
                }
                val granted = intent.getBooleanExtra(UsbManager.EXTRA_PERMISSION_GRANTED, false)
                io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.initialize(context)
                io.github.huleixin.tingyu.playback.usb.UsbDiagnosticsLedger.record(
                    category = "permission",
                    level = "WARN",
                    message = "USB permission broadcast arrived with no active discovery instance (granted=$granted)",
                    fields = mapOf("device" to (device?.productName ?: device?.deviceName ?: ""), "granted" to granted),
                )
            }
        }
    }
}
