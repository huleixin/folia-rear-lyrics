package org.ostrichbat2k.usbdac.discovery

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Manifest-declared explicit receiver for [android.hardware.usb.UsbManager.requestPermission]
 * [android.app.PendingIntent] fill-in results.
 *
 * Android 14+ (`targetSdk >= 34`, through Android 17) restricts mutable `PendingIntent`s to
 * explicit `ComponentName` targets, while `UsbManager.requestPermission` requires `FLAG_MUTABLE`
 * so the system permission UI can populate `EXTRA_DEVICE` and `EXTRA_PERMISSION_GRANTED`.
 * Keeping `android:exported="false"` restricts delivery to this app's own `PendingIntent` fills.
 */
class UsbPermissionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        UsbDeviceDiscoveryImpl.dispatchPermissionBroadcast(context, intent)
    }
}
