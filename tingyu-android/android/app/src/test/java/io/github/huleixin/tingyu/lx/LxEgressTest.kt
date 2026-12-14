package io.github.huleixin.tingyu.lx

import okhttp3.HttpUrl.Companion.toHttpUrl
import java.net.InetAddress
import java.net.Inet6Address
import org.junit.Assert.*
import org.junit.Test

// LxEgressTest.kt: literal classification without uncontrolled DNS or third-party resources.
class LxEgressTest {
    @Test fun mixedDnsAnswersOnlyConnectToVettedPublicAddresses() {
        val public=InetAddress.getByName("8.8.8.8")
        val answers=listOf(public,InetAddress.getByName("127.0.0.1"),InetAddress.getByName("fc00::1"),InetAddress.getByName("198.18.0.1"))
        assertEquals(listOf(public),LxEgress.vettedAddresses("controlled.example",answers) { false })
        try {
            LxEgress.vettedAddresses("controlled.example",answers.drop(1)) { false }
            fail("Restricted DNS answers must not reach the connector")
        } catch(expected:java.net.UnknownHostException) {
            assertTrue(expected.message!!.contains("non-public address"))
        }
    }

    @Test fun rebindingAndOwnInterfaceCannotBecomeAConnectionFallback() {
        val public=InetAddress.getByName("8.8.8.8")
        assertEquals(listOf(public),LxEgress.vettedAddresses("controlled.example",listOf(public)) { false })
        listOf(InetAddress.getByName("10.0.0.1"),public).forEach { changed ->
            try {
                LxEgress.vettedAddresses("controlled.example",listOf(changed)) { it==public }
                fail("Rebinding or an own interface address must stay blocked")
            } catch (_:java.net.UnknownHostException) { }
        }
    }

    @Test fun publicAndRestrictedAddressFamiliesStayDistinct() {
        listOf("8.8.8.8", "1.1.1.1", "192.0.1.1", "192.0.0.9", "192.0.0.10", "2606:4700:4700::1111", "64:ff9b::808:808").forEach {
            assertTrue(it, LxEgress.isPublicAddress(InetAddress.getByName(it)))
        }
        listOf("127.0.0.1", "192.0.0.8", "192.0.2.1", "192.88.99.2", "10.0.0.1", "172.16.0.1", "192.168.1.1", "169.254.169.254",
            "198.18.0.1", "100.64.0.1", "::1", "fe80::1", "fc00::1", "2001:db8::1", "64:ff9b::a00:1").forEach {
            assertFalse(it, LxEgress.isPublicAddress(InetAddress.getByName(it)))
        }
    }

    @Test fun mappedIpv6UsesEmbeddedIpv4Policy() {
        fun mapped(a: Int, b: Int, c: Int, d: Int): InetAddress {
            val bytes = ByteArray(16)
            bytes[10] = -1; bytes[11] = -1
            listOf(a,b,c,d).forEachIndexed { i, value -> bytes[12+i] = value.toByte() }
            return Inet6Address.getByAddress(null, bytes, -1)
        }
        assertTrue(LxEgress.isPublicAddress(mapped(8,8,8,8)))
        assertFalse(LxEgress.isPublicAddress(mapped(127,0,0,1)))
        assertFalse(LxEgress.isPublicAddress(mapped(192,168,1,1)))
        assertEquals("loopback", LxEgress.addressCategory(mapped(127,0,0,1)))
        assertEquals("private", LxEgress.addressCategory(mapped(192,168,1,1)))
        assertEquals("benchmark-or-fake-ip", LxEgress.addressCategory(mapped(198,18,0,1)))
        assertEquals("cgnat", LxEgress.addressCategory(mapped(100,64,0,1)))
    }

    @Test fun validateAllowsPublicIpv6AndClassifiesBlockedLiterals() {
        val allowed = LxEgress.validate("https://[2606:4700:4700::1111]/source.js".toHttpUrl())
        assertEquals("2606:4700:4700::1111", allowed.host)

        try {
            LxEgress.validate("http://100.64.0.1/source.js".toHttpUrl())
            fail("CGNAT literal must be blocked")
        } catch (expected: IllegalArgumentException) {
            assertTrue(expected.message!!.contains("non-public address: cgnat"))
        }

        try {
            LxEgress.validate("http://[fe80::1]/source.js".toHttpUrl())
            fail("Link-local IPv6 literal must be blocked")
        } catch (expected: IllegalArgumentException) {
            assertTrue(expected.message!!.contains("non-public address: link-local"))
        }
    }
}
