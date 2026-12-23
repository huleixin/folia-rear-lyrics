package io.github.huleixin.tingyu.workshop

import org.junit.Assert.*
import org.junit.Test

class WorkshopRearCapabilityTest {
    @Test fun modeMappingDoesNotClaimPhysicalHardwareOrExternalSupport(){
        val app=workshopRearCapability("shizuku",true)
        assertTrue(app.getBoolean("supported"));assertEquals("app_owned_renderer",app.getString("reason"));assertFalse(app.has("deviceAvailable"))
        for(mode in listOf("lsp","theme")){
            val external=workshopRearCapability(mode,false)
            assertFalse(external.getBoolean("supported"));assertEquals("${mode}_transport_unavailable",external.getString("reason"))
        }
        val unknown=workshopRearCapability("unexpected",false)
        assertFalse(unknown.getBoolean("supported"));assertEquals("unknown",unknown.getString("mode"))
    }
    @Test fun actualFixedLspCapabilityRequiresRealCurrentGate(){
        val live=workshopRearCapability("lsp",true,lspReason=null)
        assertTrue(live.getBoolean("supported"));assertTrue(live.getBoolean("fixedDefaultOnly"));assertEquals("lsp_fixed_renderer",live.getString("reason"))
        val unavailable=workshopRearCapability("lsp",false,lspReason="lsp_native_owner_unavailable")
        assertFalse(unavailable.getBoolean("supported"));assertTrue(unavailable.getBoolean("fixedDefaultOnly"))
        assertFalse(workshopRearCapability("shizuku",true).getBoolean("fixedDefaultOnly"))
    }
    @Test fun transitionCannotAdvertiseStaleCapability(){
        for((mode,supported) in listOf("shizuku" to false,"lsp" to true,"theme" to true)){
            val result=workshopRearCapability(mode,supported)
            assertFalse(result.getBoolean("supported"));assertEquals("mode_changing",result.getString("reason"))
        }
    }
}
