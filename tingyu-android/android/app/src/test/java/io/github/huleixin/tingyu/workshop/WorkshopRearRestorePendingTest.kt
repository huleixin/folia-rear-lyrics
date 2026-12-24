package io.github.huleixin.tingyu.workshop

import org.junit.Assert.*
import org.junit.Test

class WorkshopRearRestorePendingTest {
    @Test fun unknownColdLedgerMustNotBecomeBuiltinBeforeInspection(){
        assertTrue(rearManualRestorePending(false,false,"",false,false))
        assertTrue(rearManualRestorePending(false,true,"",false,false))
    }
    @Test fun knownOrdinaryChoiceDoesNotWaitForUnrelatedVerification(){
        assertFalse(rearManualRestorePending(true,false,"",true,true))
    }
    @Test fun savedChoiceWaitsOnlyForActualCapabilityOrAccessWork(){
        assertTrue(rearManualRestorePending(true,true,"entitlement_pending",false,true))
        assertTrue(rearManualRestorePending(true,true,"rear_mode_unsupported",true,false))
        assertFalse(rearManualRestorePending(true,true,"",false,false))
        // A finished refresh with no fresh proof is not authorized. The paid descriptor
        // remains fail-closed, and now the ordinary safe fallback may be drawn.
        assertFalse(rearManualRestorePending(true,true,"entitlement_pending",false,false))
    }
    @Test fun terminalInvalidityNeverBlocksOrdinaryFallback(){
        for(reason in listOf("revoked","host_incompatible","target_not_declared","not_installed","storage_integrity"))
            assertFalse(reason,rearManualRestorePending(true,true,reason,true,true))
    }
}
