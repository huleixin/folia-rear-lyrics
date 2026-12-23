package io.github.huleixin.tingyu

import android.content.Context
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.huleixin.tingyu.workshop.WorkshopStore
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

/** Actual original signed 590 on isolated emulator. No fake host, permissions, auth, install or network. */
@RunWith(AndroidJUnit4::class)
class RearWorkshopLspNoHostDeviceTest {
    @Test fun normalRegistryCannotActivateLspWithoutRealConnectedHost() = runBlocking {
        val ctx=InstrumentationRegistry.getInstrumentation().targetContext
        assertEquals("io.github.huleixin.tingyu",ctx.packageName)
        val pkg=ctx.packageManager.getPackageInfo(ctx.packageName,0)
        assertEquals("2.0.31",pkg.versionName)
        @Suppress("DEPRECATION")
        assertEquals(590,pkg.versionCode)
        assertFalse("actual host must be absent",RearHostBridge.connected())
        val rear=ctx.getSharedPreferences("rear_lyrics",Context.MODE_PRIVATE)
        val backend=rear.getString("backend",null)
        val hadAuto=rear.contains("auto_enabled")
        val auto=rear.getBoolean("auto_enabled",false)
        val store=WorkshopStore.get(ctx)
        val before=store.snapshot()
        val front=before.getJSONObject("selections").optString("front")
        val ids=listOf("ext:cloudy.huanjing","ext:zilux.pixel-journey","ext:folium.moonfall","ext:wjk.sweet-lyrics")
        try {
            // Change only ordinary app selection preferences temporarily; host remains actually disconnected.
            assertTrue(rear.edit().putString("backend","lsp").putBoolean("auto_enabled",true).commit())
            assertFalse(RearHostBridge.connected())
            assertFalse(RearFixedBuiltinMode.eligible(ctx))
            assertEquals("lsp_transport_unavailable",RearFixedBuiltinMode.reason(ctx))
            val state=store.snapshot()
            val capability=state.getJSONObject("rearCapability")
            assertEquals("lsp",capability.getString("mode"))
            assertTrue(capability.getBoolean("fixedDefaultOnly"))
            assertFalse(capability.getBoolean("supported"))
            assertEquals("lsp_transport_unavailable",capability.getString("reason"))
            assertTrue(state.getJSONObject("selections").isNull("rear"))
            val targets=state.getJSONArray("supportedTargets")
            assertFalse((0 until targets.length()).any{targets.optString(it)=="rear"})
            for(id in ids) assertFalse("disconnected LSP cannot select $id",store.select("rear",id))
            assertNull(store.activeStage("rear"))
            assertNull(WorkshopStore.appRearDescriptor(ctx))
            assertNull(RearFixedBuiltinMode.projectedMode(RearNativeTrack.snapshot(),false))
            val after=store.snapshot()
            assertTrue(after.getJSONObject("selections").isNull("rear"))
            assertEquals(front,after.getJSONObject("selections").optString("front"))
        } finally {
            val restore=rear.edit()
            if(backend==null)restore.remove("backend") else restore.putString("backend",backend)
            if(!hadAuto)restore.remove("auto_enabled") else restore.putBoolean("auto_enabled",auto)
            assertTrue(restore.commit())
        }
    }
}
