package io.github.huleixin.tingyu.chrome

import androidx.compose.runtime.BroadcastFrameClock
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

    @Test fun rootDockUsesPaintedSlotsAcrossCommitReversalAndReentry() {
        val child = "settings:catalog:audio"
        fun frame(first: String, moving: Boolean, requested: Boolean, visible: Boolean, input: Boolean) {
            val phase = settingsDockPhase(first, moving, requested)
            assertEquals(visible, phase.visible)
            assertEquals(input, phase.interactive)
        }
        frame(root, false, true, true, true)
        frame(root, false, false, true, false) // route arrived before SideEffect
        frame(root, true, false, true, false)
        frame(child, false, false, false, false)
        frame(child, true, false, false, false) // nested transition
        frame(child, false, true, false, false) // pop before first root frame
        frame(root, true, true, true, false)
        frame(root, true, false, true, false) // reversed push
        frame(root, false, true, true, true)
        assertEquals(-50f, 400f * settingsOffset(1f - .5f), .001f)
        assertEquals(200f, computeSettingsRevealRightPx(.5f, 400f, 0f, 400f), .001f)
    }

    @Test fun insetIslandFollowsParentWithoutFadingOrChangingInput() {
        val child = "settings:catalog:playback-queue"
        for (popping in listOf(false, true)) {
            for (i in 0..100) {
                val reveal = (if (popping) i else 100 - i) / 100f
                val rootPlane = settingsDockPhase(root, true, popping)
                assertTrue(rootPlane.visible && !rootPlane.interactive)
                val right = computeSettingsRevealRightPx(reveal, 400f, 10f, 380f)
                assertEquals((400f * reveal - 10f).coerceIn(0f,380f),right,.001f)
                assertEquals(-100f * (1f - reveal), 400f * settingsOffset(1f - reveal), .001f)
                assertFalse(settingsDockPhase(child, true, false).visible)
            }
        }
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

    @Test fun nestedStageThemeIsNotAFormRevisionOrDialog() {
        val parent = "settings:document:options:appearance:destination:abc:"
        val path = listOf(root, parent)
        fun scene(flags: String) = settingsScenePath(path, "${parent}editor:$flags")
        assertEquals(path, scene("false:false:false:true:true:true:true:true"))
        assertEquals(path + "editor:stage", scene("true:false:false:false:false:false:false:true"))
        assertEquals(path + listOf("editor:stage", "editor:stage-theme"), scene("true:true:false"))
        assertEquals(path + "editor:theme-park", scene("false:false:true"))
    }

    @Test fun programmaticClockUsesThePinnedCurve() {
        assertEquals(500, TingYuMotion.MiuixNavProgrammaticMs)
        for ((time, expected) in listOf(.2f to .48f, .4f to .84f, .6f to .96f))
            assertEquals(expected, TingYuMotion.MiuixNavProgrammaticEasing.transform(time), .012f)
    }

    @Test fun actualTweenPositionsAtPushPopSameLevelAndReversal() {
        val clock = BroadcastFrameClock()
        val scope = CoroutineScope(Dispatchers.Unconfined + clock)
        try {
            val events = mutableListOf<String>()
            val layers = SettingsLayers(scope) { phase, _ -> events.add(phase) }
            val hub = entry(root, "settings:rear:control")
            val first = entry(root, "settings:rear:control", "settings:document:rear-guide")
            val other = entry(root, "settings:rear:control", "settings:document:rear-diagnostics")
            var ms = 0L
            fun frame(step: Long) { ms += step; clock.sendFrame(ms * 1_000_000L) }
            fun x(i: Int) = 400f * settingsOffset(layers.depth - layers.slots[i].plane)
            fun leg(to: SettingsEntry, back: Boolean) {
                layers.accept(to, false, back)
                frame(16)
                assertEquals(if (back) 0f else 400f, x(1), .01f)
                frame(100)
                val progress = TingYuMotion.MiuixNavProgrammaticEasing.transform(.2f)
                val covered = if (back) 1f - progress else progress
                assertEquals(-100f * covered, x(0), .1f)
                assertEquals(400f * (1f - covered), x(1), .1f)
                layers.accept(to.copy(page = to.page.copy(title = "latest")), false)
                frame(420)
                assertEquals("latest", layers.slots.single().page.title)
                assertEquals(0f, x(0), .01f)
            }
            layers.accept(hub, false)
            leg(first, false)
            leg(other, false)
            leg(first, true)
            leg(hub, true)
            layers.accept(first, false)
            frame(16); frame(130)
            val before = x(1)
            layers.accept(hub, false)
            assertEquals(before, x(1), .01f)
            frame(16); frame(520)
            assertEquals(hub, layers.slots.single())
            assertTrue(events.contains("interrupted"))
            assertEquals(5, events.count { it == "end" })
        } finally { scope.cancel() }
    }
}
