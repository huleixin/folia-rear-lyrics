/*
 * Copyright (c) 2026 libusbdac Project
 * UsbLog.kt is part of libusbdac (Tingyu Android integration shim).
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

package org.ostrichbat2k.usbdac.diagnostics

import android.util.Log

/**
 * Lightweight logging shim replacing Timber in libusbdac without pulling external dependencies,
 * while remaining safe under JVM unit tests where android.util.Log may return default values.
 */
object UsbLog {
    private const val TAG = "TingyuUsbDac"

    @Volatile
    var externalSink: ((level: String, message: String) -> Unit)? = null

    fun d(message: String) {
        try {
            Log.d(TAG, message)
        } catch (_: Throwable) {}
        externalSink?.invoke("DEBUG", message)
    }

    fun i(message: String) {
        try {
            Log.i(TAG, message)
        } catch (_: Throwable) {}
        externalSink?.invoke("INFO", message)
    }

    fun w(message: String) {
        try {
            Log.w(TAG, message)
        } catch (_: Throwable) {}
        externalSink?.invoke("WARN", message)
    }

    fun w(t: Throwable, message: String) {
        val full = "$message (${t.javaClass.simpleName}: ${t.message})"
        try {
            Log.w(TAG, full, t)
        } catch (_: Throwable) {}
        externalSink?.invoke("WARN", full)
    }

    fun e(message: String) {
        try {
            Log.e(TAG, message)
        } catch (_: Throwable) {}
        externalSink?.invoke("ERROR", message)
    }

    fun e(t: Throwable, message: String) {
        val full = "$message (${t.javaClass.simpleName}: ${t.message})"
        try {
            Log.e(TAG, full, t)
        } catch (_: Throwable) {}
        externalSink?.invoke("ERROR", full)
    }
}
