package io.github.huleixin.tingyu.chrome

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
}
