package io.github.huleixin.tingyu.chrome

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Guards the Miuix overscroll port against accidental changes to the cubic
 * damping curve. Source: miuix-ui/.../utils/SpringUtils.kt, Apache-2.0.
 */
class TingYuOverscrollMathTest {
    @Test
    fun dampingCurveKeepsMiuixShape() {
        assertEquals(0f, SpringMath.obtainDampingDistance(0f, 1000f), 0.001f)
        assertEquals(1000f / 3f, SpringMath.obtainDampingDistance(1f, 1000f), 0.001f)
        val mid = SpringMath.obtainDampingDistance(0.5f, 1000f)
        assertEquals(291.6667f, mid, 0.01f)
    }

    @Test
    fun touchDistanceInvertsDampingAtFullRange() {
        val range = 1080f
        val maxOffset = SpringMath.obtainDampingDistance(1f, range)
        val restored = SpringMath.obtainTouchDistance(maxOffset, range)
        assertEquals(range, restored, 0.5f)
    }
}
