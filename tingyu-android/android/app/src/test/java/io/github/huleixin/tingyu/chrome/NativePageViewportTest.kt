package io.github.huleixin.tingyu.chrome

import org.junit.Assert.assertEquals
import org.junit.Test

// android/app/src/test/java/io/github/huleixin/tingyu/chrome/NativePageViewportTest.kt
// Use actual footer rectangles, including fractional display/CSS scales and IME-sized roots.
class NativePageViewportTest {
    @Test fun searchClearsBothFloatingBarsAndSettingsOnlyClearsNavigation() {
        for (density in listOf(1f, 2.75f, 3.25f)) {
            val height = 852f * density
            val nav = chromeFooterRect("nav",393f,852f,30f,22f,density).top * density
            val mini = chromeFooterRect("mini",393f,852f,30f,22f,density).top * density
            assertEquals(148f*density, nativePageBottomClearance(0f,height,listOf(nav,mini),12f*density), .001f)
            assertEquals(96f*density, nativePageBottomClearance(0f,height,listOf(nav),12f*density), .001f)
        }
    }
    @Test fun hiddenOrOffscreenChromeDoesNotReserveKeyboardSpaceTwice() {
        assertEquals(0f,nativePageBottomClearance(0f,500f,emptyList(),12f),0f)
        assertEquals(0f,nativePageBottomClearance(0f,500f,listOf(716f,768f),12f),0f)
    }
    @Test fun nativeFullPageImmediatelyFollowsImeResizeAndRestoreDespiteOldDomPacket() {
        assertEquals(500f,nativePageHeightPx("search",false,852f,0f,500f),0f)
        assertEquals(852f,nativePageHeightPx("search",false,500f,0f,852f),0f)
        assertEquals(852f,nativePageHeightPx("settings",false,500f,0f,852f),0f)
        assertEquals(480f,nativePageHeightPx("settings",true,700f,20f,500f),0f)
        assertEquals(852f,nativePageHeightPx("settings",true,500f,0f,852f),0f)
    }
    @Test fun nativePagesUseWindowBoundsAfterRotationEvenForStalePackets() {
        for (id in listOf("home", "search", "collection", "settings")) {
            val stale = NativePage.parse(org.json.JSONObject("""{"id":"$id","session":"layout","width":390,"height":720,"top":42,"left":5,"viewportWidth":393,"model":{"key":"$id:test","sections":[]}}"""))
            val next = stale.settingsViewport(852f,393f,14f,20f)
            assertEquals(ChromeRect(0f,0f,852f,393f,1f),next.rect)
            assertEquals(20f,next.safeBottom,0f)
        }
    }
    @Test fun settingsIgnoreHiddenFormOffsetsAndLateWebInsetsAtEveryDepth() {
        for (key in listOf("settings:index","settings:document:options:playback:false", "settings:rear:control", "settings:native:desktop")) {
            val page = NativePage.parse(org.json.JSONObject("""{"id":"settings","session":"settings-geometry","width":300,"height":500,"top":48,"left":12,"viewportWidth":393,"safeTop":0,"safeBottom":0,"model":{"key":"$key","sections":[]}}"""))
            val normalized=page.settingsViewport(393f,852f,32f,24f)
            assertEquals(ChromeRect(0f,0f,393f,852f,1f),normalized.rect)
            assertEquals(32f,normalized.safeTop,0f)
            assertEquals(24f,normalized.safeBottom,0f)
            assertEquals(normalized,normalized.settingsViewport(393f,852f,32f,24f))
        }
    }
}
