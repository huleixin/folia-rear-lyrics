package io.github.huleixin.tingyu.chrome

import org.junit.Assert.*
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class NativeDispatchOrderTest {
    @Test fun newerArrivalInvalidatesQueuedPacketBeforeHostCommit() {
        val gate = NativeDispatchOrder("home", "settings", "search", "collection")
        val old = gate.admit("settings", "visit", 3, 1)!!
        val newest = gate.admit("settings", "visit", 3, 2)!!
        assertFalse(gate.current(old))
        assertTrue(gate.current(newest))
        assertNull(gate.admit("settings", "visit", 3, 1))
        assertSame(newest, gate.admit("settings", "visit", 3, 2))
    }

    @Test fun retiredOrForeignSessionCannotResurrectPageAndLateRemoveCannotRetireNewVisit() {
        val gate = NativeDispatchOrder("settings")
        val first = gate.admit("settings", "a", 1, 1)!!
        assertNull(gate.admit("settings", "b", 1, 2))
        gate.retire("settings", "a")
        assertFalse(gate.current(first))
        assertNull(gate.admit("settings", "a", 1, 2))
        val next = gate.admit("settings", "b", 2, 1)!!
        gate.retire("settings", "a")
        assertTrue(gate.current(next))
        assertNull(gate.admit("settings", "a", 1, 99))
    }

    @Test fun onlySamePageIdCompetesAndCloseCancelsEveryOutstandingTicket() {
        val gate = NativeDispatchOrder("home", "settings")
        val home = gate.admit("home", "h", 1, 1)!!
        val settings = gate.admit("settings", "s", 1, 1)!!
        assertNotNull(gate.admit("settings", "s", 1, 2))
        assertTrue(gate.current(home))
        assertFalse(gate.current(settings))
        gate.close()
        assertFalse(gate.current(home))
        assertNull(gate.admit("home", "h", 2, 1))
    }

    @Test fun workerAdmitsNewerWhileFirstPacketIsQueuedForUi() {
        val gate = NativeDispatchOrder("settings")
        val executor = Executors.newSingleThreadExecutor()
        try {
            val first = gate.admit("settings", "visit", 9, 1)!!
            val ready = CountDownLatch(1)
            val second = executor.submit<NativeDispatchOrder.Ticket> {
                gate.admit("settings", "visit", 9, 2)!!.also { ready.countDown() }
            }
            assertTrue(ready.await(2, TimeUnit.SECONDS))
            // Represents delayed UI runnable observing latest worker admission.
            assertFalse(gate.current(first))
            assertTrue(gate.current(second.get(2, TimeUnit.SECONDS)))
        } finally {
            executor.shutdownNow()
        }
    }
}
