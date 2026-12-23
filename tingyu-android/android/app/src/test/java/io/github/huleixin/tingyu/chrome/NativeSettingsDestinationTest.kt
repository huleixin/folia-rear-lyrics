package io.github.huleixin.tingyu.chrome

import org.junit.Assert.*
import org.junit.Test

// NativeSettingsDestinationTest.kt: native children use ordinary PUSH/POP despite the retained parent's last Back.
class NativeSettingsDestinationTest{
    @Test fun fourPagesUseStableSettingsRoutesAndOrdinaryMotion(){
        for(kind in listOf("desktop","bluetooth","coffee","group")){
            val route=NativeSettingsDestination(kind).key
            assertEquals(kind,NativeSettingsDestination.fromKey(route))
            val enterBack=NativeSettingsDestination.returning("settings:index",route,true)
            assertFalse(enterBack)
            assertEquals(NativeMotionKind.PUSH,NativeMotionPolicy.kind("settings:index",route,enterBack,false))
            val exitBack=NativeSettingsDestination.returning(route,"settings:index",false)
            assertTrue(exitBack)
            assertEquals(NativeMotionKind.POP,NativeMotionPolicy.kind(route,"settings:index",exitBack,false))
            assertEquals(NativeMotionKind.NONE,NativeMotionPolicy.kind(route,"settings:index",exitBack,true))
        }
        assertNull(NativeSettingsDestination.fromKey("settings:document:appearance"))
        assertNull(NativeSettingsDestination.fromKey("settings:native:unregistered"))
    }

    @Test fun stageProUsesOneRouteForFrontRearAndExplicitEntitlementMotion() {
        val front = NativeSettingsDestination("stagePro", "front")
        val rear = NativeSettingsDestination("stagePro", "rear")
        val entitlements = NativeSettingsDestination("entitlements")
        assertEquals(front.key, rear.key)
        assertEquals("stagePro", NativeSettingsDestination.fromKey(front.key))
        assertFalse(NativeSettingsDestination.returning("settings:document:lyrics-stage", front.key, true))
        assertTrue(NativeSettingsDestination.returning(front.key, "settings:document:lyrics-stage", false))
        assertFalse(NativeSettingsDestination.returning(entitlements.key, front.key, false))
        assertTrue(NativeSettingsDestination.returning(front.key, entitlements.key, true))
        assertFalse(NativeSettingsDestination.returning(front.key, entitlements.key, false))
        assertTrue(NativeSettingsDestination.returning(entitlements.key, front.key, true))
    }
}
