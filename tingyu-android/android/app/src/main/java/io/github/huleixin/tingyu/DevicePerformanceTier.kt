package io.github.huleixin.tingyu

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import androidx.compose.runtime.staticCompositionLocalOf

/**
 * Unified device performance tier for mobile runtime lightweighting.
 *
 * Uses static process-lifetime hardware facts (low-RAM flag, physical RAM, heap class, CPU cores,
 * Android Media Performance Class) rather than Android version alone or oscillating runtime
 * metrics. Cached once per process so compose draw paths and bridges pay zero IPC cost.
 */
enum class DevicePerformanceTier(val key: String) {
    LOW("low"),
    BALANCED("balanced"),
    HIGH("high"),
}

internal val LocalPerformanceTier = staticCompositionLocalOf { DevicePerformanceTier.HIGH }

internal object DevicePerformanceTierResolver {
    private const val LOW_RAM_BYTES = 4_600_000_000L
    private const val HIGH_RAM_BYTES = 7_500_000_000L

    @Volatile
    private var cachedTier: DevicePerformanceTier? = null

    @Volatile
    private var cachedTotalRamMb: Int = -1

    fun resolve(context: Context): DevicePerformanceTier {
        cachedTier?.let { return it }
        synchronized(this) {
            cachedTier?.let { return it }
            val app = context.applicationContext ?: context
            val am = app.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            val memInfo = ActivityManager.MemoryInfo()
            val totalMemBytes = if (am != null) {
                am.getMemoryInfo(memInfo)
                memInfo.totalMem.coerceAtLeast(0L)
            } else {
                0L
            }
            if (totalMemBytes > 0L) {
                cachedTotalRamMb = (totalMemBytes / (1024L * 1024L)).toInt().coerceAtLeast(1)
            } else {
                cachedTotalRamMb = 0
            }
            val tier = classify(
                isLowRamDevice = am?.isLowRamDevice == true,
                totalMemBytes = totalMemBytes,
                memoryClassMb = am?.memoryClass ?: 0,
                cpuCores = Runtime.getRuntime().availableProcessors(),
                mediaPerformanceClass = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    Build.VERSION.MEDIA_PERFORMANCE_CLASS
                } else {
                    0
                },
                isRobolectric = Build.FINGERPRINT.equals("robolectric", ignoreCase = true),
            )
            cachedTier = tier
            return tier
        }
    }

    fun isLowEnd(context: Context): Boolean = resolve(context) == DevicePerformanceTier.LOW

    fun totalMemoryMb(context: Context): Int {
        resolve(context)
        return cachedTotalRamMb.coerceAtLeast(0)
    }

    internal fun classify(
        isLowRamDevice: Boolean,
        totalMemBytes: Long,
        memoryClassMb: Int,
        cpuCores: Int,
        mediaPerformanceClass: Int,
        isRobolectric: Boolean = false,
    ): DevicePerformanceTier {
        if (isRobolectric) {
            if (isLowRamDevice || (totalMemBytes in 1L..LOW_RAM_BYTES)) return DevicePerformanceTier.LOW
            return DevicePerformanceTier.HIGH
        }
        if (isLowRamDevice ||
            (totalMemBytes in 1L..LOW_RAM_BYTES) ||
            (memoryClassMb in 1..192) ||
            (cpuCores in 1..4)
        ) {
            return DevicePerformanceTier.LOW
        }
        if (mediaPerformanceClass >= 33 ||
            (totalMemBytes >= HIGH_RAM_BYTES && cpuCores >= 8 &&
                (mediaPerformanceClass == 0 || mediaPerformanceClass >= 31))
        ) {
            return DevicePerformanceTier.HIGH
        }
        return DevicePerformanceTier.BALANCED
    }

    internal fun resetForTests() {
        synchronized(this) {
            cachedTier = null
            cachedTotalRamMb = -1
        }
    }
}
