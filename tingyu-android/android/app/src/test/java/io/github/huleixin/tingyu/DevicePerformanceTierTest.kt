package io.github.huleixin.tingyu

import android.app.ActivityManager
import android.content.Context
import org.junit.After
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class DevicePerformanceTierTest {

    @After
    fun tearDown() {
        DevicePerformanceTierResolver.resetForTests()
    }

    @Test
    fun classifiesLowMidAndHighDevicesUsingHardwareSignals() {
        assertEquals(
            DevicePerformanceTier.LOW,
            DevicePerformanceTierResolver.classify(
                isLowRamDevice = true,
                totalMemBytes = 8_000_000_000L,
                memoryClassMb = 256,
                cpuCores = 8,
                mediaPerformanceClass = 33,
            ),
        )
        assertEquals(
            DevicePerformanceTier.LOW,
            DevicePerformanceTierResolver.classify(
                isLowRamDevice = false,
                totalMemBytes = 3_800_000_000L,
                memoryClassMb = 256,
                cpuCores = 8,
                mediaPerformanceClass = 0,
            ),
        )
        assertEquals(
            DevicePerformanceTier.LOW,
            DevicePerformanceTierResolver.classify(
                isLowRamDevice = false,
                totalMemBytes = 6_000_000_000L,
                memoryClassMb = 256,
                cpuCores = 4,
                mediaPerformanceClass = 0,
            ),
        )
        assertEquals(
            DevicePerformanceTier.BALANCED,
            DevicePerformanceTierResolver.classify(
                isLowRamDevice = false,
                totalMemBytes = 6_000_000_000L,
                memoryClassMb = 256,
                cpuCores = 8,
                mediaPerformanceClass = 0,
            ),
        )
        assertEquals(
            DevicePerformanceTier.HIGH,
            DevicePerformanceTierResolver.classify(
                isLowRamDevice = false,
                totalMemBytes = 12_000_000_000L,
                memoryClassMb = 512,
                cpuCores = 8,
                mediaPerformanceClass = 0,
            ),
        )
        assertEquals(
            DevicePerformanceTier.HIGH,
            DevicePerformanceTierResolver.classify(
                isLowRamDevice = false,
                totalMemBytes = 8_000_000_000L,
                memoryClassMb = 512,
                cpuCores = 8,
                mediaPerformanceClass = 33,
            ),
        )
    }

    @Test
    fun resolvesAndCachesActivityManagerLowRamSignal() {
        val context = RuntimeEnvironment.getApplication()
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        Shadows.shadowOf(am).setIsLowRamDevice(true)
        assertEquals(DevicePerformanceTier.LOW, DevicePerformanceTierResolver.resolve(context))
        assertTrue(DevicePerformanceTierResolver.isLowEnd(context))
    }
}
