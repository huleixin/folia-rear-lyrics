package io.github.huleixin.tingyu.chrome

import androidx.activity.BackEventCompat
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancel
import org.junit.Assert.*
import org.junit.Test

class SettingsLayersTest {
    private val root = "settings:index"
    private val search = "settings:catalog:search"
    private fun entry(vararg path: String): SettingsEntry {
        val page = NativePage("settings", "s", 1, 1, true, ChromeRect(0f,0f,400f,800f,1f),
            400f,0f,0f,path.last(),"","","","","","",false,0f,0f,emptyList())
        return SettingsEntry(path.toList(), page)
    }

    @Test fun childIsAlwaysAboveItsActualParent() {
        for (target in listOf("playback-queue", "audio")) {
            val index = entry(root)
            val child = entry(root, target)
            val result = entry(root, search, target)
            assertTrue(child.above(index))
            assertFalse(index.above(child))
            assertTrue(result.above(entry(root, search)))
            assertFalse(result.above(child))
            assertFalse(child.above(entry(root, search)))
            assertEquals(.5f, settingsOffset(.5f - child.level), 0f)
            assertEquals(-.125f, settingsOffset(.5f - index.level), 0f)
            assertEquals(.5f, settingsOffset(1.5f - result.level), 0f)
            assertEquals(-.125f, settingsOffset(1.5f - child.level), 0f)
        }
    }

    @Test fun reducedMotionAndModelRevisionsAreImmediate() {
        val scope = CoroutineScope(Dispatchers.Unconfined)
        try {
            val layers = SettingsLayers(scope)
            val child = entry(root, "audio")
            layers.accept(entry(root), false)
            layers.accept(child, true)
            layers.accept(child.copy(page=child.page.copy(title="Revised")), false)
            assertEquals("Revised", layers.slots.single().page.title)
            assertEquals(1f, layers.depth, 0f)
            assertFalse(layers.rootBelow)
            layers.accept(entry(root), true)
            assertEquals(0f, layers.depth, 0f)
            assertFalse(layers.moving)
            layers.accept(null, false)
            assertTrue(layers.slots.isEmpty())
        } finally { scope.cancel() }
    }

    @Test fun programmaticClockUsesThePinnedCurve() {
        assertEquals(500, TingYuMotion.MiuixNavProgrammaticMs)
        for ((time, expected) in listOf(.2f to .48f, .4f to .84f, .6f to .96f))
            assertEquals(expected, TingYuMotion.MiuixNavProgrammaticEasing.transform(time), .012f)
    }

    @Test fun dragCancelConfirmAndDelayedAcknowledgement() = kotlinx.coroutines.runBlocking {
        for (edge in listOf(BackEventCompat.EDGE_LEFT, BackEventCompat.EDGE_RIGHT)) {
            for (child in listOf("playback-queue", "audio")) {
                val clock = androidx.compose.runtime.BroadcastFrameClock()
                val scope = CoroutineScope(Dispatchers.Unconfined + clock)
                val layers = SettingsLayers(scope)
                val index = entry(root)
                val origin = entry(root, child)
                layers.accept(index, false)
                layers.accept(origin, true)
                var calls = 0
                fun event(g: Float) = BackEventCompat(0f, 0f, g, edge)
                try {
                    layers.back(origin, flow {
                        emit(event(.5f))
                        assertEquals(.5f, layers.depth, .00001f)
                        assertEquals(3, layers.navSelection(0))
                        assertEquals(.5f, layers.reveal.value, .00001f)
                        assertEquals(listOf(index, origin), layers.slots)
                        throw kotlinx.coroutines.CancellationException()
                    }) { calls++ }
                    fail("A cancelled gesture must rethrow")
                } catch (_: kotlinx.coroutines.CancellationException) {}
                assertEquals(0, calls)
                repeat(100) { clock.sendFrame(it * 16_000_000L) }
                assertEquals(origin, layers.slots.single())
                layers.back(origin, flowOf(event(.25f), event(.6f))) { calls++ }
                assertEquals(1, calls)
                assertEquals(.4f, layers.depth, .00001f)
                layers.accept(origin.copy(page = origin.page.copy(revision = 2)), false)
                layers.back(origin, flowOf(event(.4f))) { calls++ }
                assertEquals(1, calls)
                repeat(100) { clock.sendFrame((100 + it) * 16_000_000L) }
                layers.accept(index, false)
                assertEquals(index, layers.slots.single())
                assertEquals(0f, layers.depth, .00001f)
                assertFalse(layers.moving)
                scope.cancel()
            }
        }
    }

    @Test fun searchResultReturnsToSearchAndCanReverseMidPush() = kotlinx.coroutines.runBlocking {
        val clock = androidx.compose.runtime.BroadcastFrameClock()
        val scope = CoroutineScope(Dispatchers.Unconfined + clock)
        val layers = SettingsLayers(scope)
        val index = entry(root)
        val catalog = entry(root, search)
        val result = entry(root, search, "audio")
        layers.accept(index, false)
        layers.accept(catalog, true)
        layers.accept(result, false)
        clock.sendFrame(0)
        clock.sendFrame(100_000_000)
        val anchor = layers.depth
        assertEquals(1.48f, anchor, .02f)
        var count = 0
        layers.back(result, flowOf(BackEventCompat(0f, 0f, .2f, BackEventCompat.EDGE_RIGHT))) { count++ }
        assertEquals(anchor - .2f, layers.depth, .0001f)
        assertEquals(1, count)
        assertFalse(layers.rootBelow)
        assertEquals(0, layers.navSelection(0))
        layers.accept(catalog, false)
        assertEquals(anchor - .2f, layers.depth, .0001f)
        layers.back(catalog, emptyFlow()) { count++ }
        assertEquals(2, count)
        layers.accept(index, false)
        repeat(110) { clock.sendFrame((10 + it) * 16_000_000L) }
        assertEquals(index, layers.slots.single())
        assertEquals(0f, layers.depth, .0001f)
        scope.cancel()
    }

    @Test fun commitVelocityCannotOvershoot() {
        assertEquals(-kotlin.math.sqrt(146f) * .4f, settingsReleaseVelocity(.4f, -120f), .0001f)
        assertEquals(0f, settingsReleaseVelocity(.4f, 10f), 0f)
    }
}
