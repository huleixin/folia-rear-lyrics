package io.github.huleixin.tingyu.lx

import okhttp3.Dns
import okhttp3.HttpUrl
import java.net.InetAddress
import java.net.NetworkInterface
import java.net.UnknownHostException
import java.util.Locale

// Folia Android LxEgress policy (43c8e96c, AGPL-3.0), enforced on OkHttp's actual DNS lookup.
object LxEgress {
    private val localSuffixes = listOf(".localhost", ".local", ".localdomain", ".internal", ".intranet", ".lan", ".home", ".corp", ".home.arpa")
    private val blockedPorts = setOf(
        1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79, 87, 95, 101, 102,
        103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137, 139, 143, 161, 179, 389, 427, 465, 512,
        513, 514, 515, 526, 530, 531, 532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993, 995, 1719,
        1720, 1723, 2049, 3659, 4045, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6697, 10080,
    )
    private val literalPattern = Regex("[0-9.]+")

    @JvmField val dns = object : Dns {
        override fun lookup(hostname: String): List<InetAddress> {
            val addresses = Dns.SYSTEM.lookup(hostname)
            if (addresses.isEmpty() || addresses.any { !isPublicAddress(it) || isLocalInterface(it) }) {
                throw UnknownHostException("LX egress blocked (non-public address)")
            }
            return addresses
        }
    }

    @JvmStatic fun validate(url: HttpUrl): HttpUrl {
        require(url.username.isEmpty() && url.password.isEmpty()) { "LX egress blocked (URL credentials)" }
        require(url.port !in blockedPorts) { "LX egress blocked (blocked port)" }
        val host = url.host.lowercase(Locale.ROOT).trimEnd('.')
        val literal = host.contains(':') || literalPattern.matches(host)
        require(host != "localhost" && localSuffixes.none(host::endsWith) && (literal || host.contains('.'))) {
            "LX egress blocked (local name)"
        }
        if (literal) {
            val address = InetAddress.getByName(host)
            require(isPublicAddress(address) && !isLocalInterface(address)) { "LX egress blocked (non-public address)" }
        }
        return url
    }

    @JvmStatic fun isPublicAddress(address: InetAddress): Boolean {
        if (address.isAnyLocalAddress || address.isLoopbackAddress || address.isLinkLocalAddress ||
            address.isSiteLocalAddress || address.isMulticastAddress) return false
        val bytes = address.address.map { it.toInt() and 255 }
        if (bytes.size == 4) return publicIpv4(bytes)
        if (bytes.size != 16) return false
        // Global unicast, including a public IPv4 address carried in a standard NAT64 prefix.
        if (bytes.take(12) == listOf(0, 100, 255, 155, 0, 0, 0, 0, 0, 0, 0, 0)) return publicIpv4(bytes.drop(12))
        if ((bytes[0] and 0xe0) != 0x20) return false
        if (bytes.take(4) == listOf(32, 1, 13, 184) || bytes.take(4) == listOf(32, 1, 0, 0)) return false
        if (bytes[0] == 32 && bytes[1] == 2) return publicIpv4(bytes.subList(2, 6))
        return true
    }

    private fun publicIpv4(bytes: List<Int>): Boolean {
        val (first, second, third) = bytes
        return first in 1..223 && first != 10 && first != 127 &&
            !(first == 100 && second in 64..127) && !(first == 169 && second == 254) &&
            !(first == 172 && second in 16..31) && !(first == 192 && (second == 0 || second == 168)) &&
            !(first == 198 && (second in 18..19 || second == 51 && third == 100)) &&
            !(first == 203 && second == 0 && third == 113)
    }

    private fun isLocalInterface(address: InetAddress): Boolean = try {
        NetworkInterface.getNetworkInterfaces()?.toList()?.any { iface ->
            iface.interfaceAddresses.any { entry ->
                val other = entry.address.address
                val prefix = entry.networkPrefixLength.toInt()
                val target = address.address
                if (other.size != target.size || prefix <= 0 || prefix > target.size * 8) false
                else (0 until prefix).all { bit ->
                    ((other[bit / 8].toInt() xor target[bit / 8].toInt()) and (0x80 ushr (bit % 8))) == 0
                }
            }
        } == true
    } catch (_: java.net.SocketException) {
        false
    } catch (_: SecurityException) {
        false
    }
}
