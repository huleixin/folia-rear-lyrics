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

    private var appContext: android.content.Context? = null
    @JvmStatic fun attach(context: android.content.Context) { appContext = context.applicationContext }
    @JvmStatic fun diagnostic(event: String, fields: org.json.JSONObject) {
        try { io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note(event, fields) } catch (_: Exception) { }
    }
    internal fun addressCategory(address: InetAddress): String {
        val rawBytes = address.address.map { it.toInt() and 255 }
        // Unwrap IPv4-mapped IPv6 (::ffff:0:0/96) so diagnostics classify loopback/private/fake-ip accurately.
        val target = if (rawBytes.size == 16 && rawBytes.take(10).all { it == 0 } && rawBytes[10] == 255 && rawBytes[11] == 255) {
            InetAddress.getByAddress(rawBytes.drop(12).map { it.toByte() }.toByteArray())
        } else {
            address
        }
        val b = target.address.map { it.toInt() and 255 }
        return when {
            target.isLoopbackAddress -> "loopback"
            target.isAnyLocalAddress -> "unspecified"
            target.isLinkLocalAddress -> "link-local"
            target.isMulticastAddress -> "multicast"
            b.size == 4 && b[0] == 198 && b[1] in 18..19 -> "benchmark-or-fake-ip"
            b.size == 4 && b[0] == 100 && b[1] in 64..127 -> "cgnat"
            target.isSiteLocalAddress || b.size == 16 && (b[0] and 0xfe) == 0xfc -> "private"
            isPublicAddress(target) -> "public"
            else -> "reserved-or-transition"
        }
    }
    internal fun vettedAddresses(hostname:String, addresses:List<InetAddress>, local:(InetAddress)->Boolean = ::isLocalInterface):List<InetAddress> {
        val classified=addresses.map { it to if(local(it)) "own-interface" else addressCategory(it) }
        val allowed=classified.filter { it.second=="public" }.map { it.first }
        diagnostic("lx-egress-dns",org.json.JSONObject().put("host",hostname.take(160))
            .put("answers",org.json.JSONArray().apply { classified.forEach { (ip,category) ->
                put(org.json.JSONObject().put("address",ip.hostAddress).put("family",if(ip.address.size==4)"ipv4"else"ipv6").put("category",category))
            } }).put("allowed",allowed.size).put("rejected",addresses.size-allowed.size)
            .put("result",if(allowed.isEmpty())"blocked"else if(allowed.size==addresses.size)"allowed"else"public-addresses-only"))
        if(allowed.isEmpty())throw UnknownHostException("LX egress blocked (non-public address: ${classified.map { it.second }.distinct().joinToString(",").ifBlank { "empty-dns" }})")
        // Return only vetted addresses to the actual connector. A private answer must not
        // poison a valid public answer, nor remain available as a fallback connection.
        return allowed
    }
    @JvmField val dns = object : Dns {
        override fun lookup(hostname: String): List<InetAddress> = try {
            vettedAddresses(hostname,Dns.SYSTEM.lookup(hostname))
        } catch (error:UnknownHostException) {
            if(!error.message.orEmpty().contains("egress blocked"))diagnostic("lx-egress-dns",org.json.JSONObject().put("host",hostname.take(160)).put("result","dns-failed"))
            throw error
        }
    }
    @JvmStatic fun events(purpose:String):okhttp3.EventListener = object:okhttp3.EventListener() {
        override fun connectStart(call:okhttp3.Call,address:java.net.InetSocketAddress,proxy:java.net.Proxy) {
            val fields=org.json.JSONObject().put("request",System.identityHashCode(call)).put("purpose",purpose)
                .put("host",call.request().url.host).put("remoteAddress",address.address?.hostAddress).put("proxy",proxy.type().name)
            try {
                val manager=appContext?.getSystemService(android.content.Context.CONNECTIVITY_SERVICE) as? android.net.ConnectivityManager
                val capabilities=manager?.getNetworkCapabilities(manager.activeNetwork)
                fields.put("vpnTransport",capabilities?.hasTransport(android.net.NetworkCapabilities.TRANSPORT_VPN)==true)
                fields.put("systemProxyConfigured",manager?.defaultProxy!=null)
            } catch (_:Exception) { }
            diagnostic("lx-egress-connect",fields)
        }
        override fun responseHeadersEnd(call:okhttp3.Call,response:okhttp3.Response) {
            diagnostic("lx-egress-response",org.json.JSONObject().put("request",System.identityHashCode(call)).put("purpose",purpose)
                .put("host",call.request().url.host).put("status",response.code).put("redirect",response.isRedirect))
        }
        override fun callFailed(call:okhttp3.Call,ioe:java.io.IOException) {
            diagnostic("lx-egress-failed",org.json.JSONObject().put("request",System.identityHashCode(call)).put("purpose",purpose)
                .put("host",call.request().url.host).put("errorType",ioe.javaClass.simpleName))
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
            require(!host.contains('%')) { "LX egress blocked (non-public address: link-local)" }
            val address = InetAddress.getByName(host)
            val category = if (isLocalInterface(address)) "own-interface" else addressCategory(address)
            require(category == "public") { "LX egress blocked (non-public address: $category)" }
        }
        return url
    }

    @JvmStatic fun isPublicAddress(address: InetAddress): Boolean {
        if (address.isAnyLocalAddress || address.isLoopbackAddress || address.isLinkLocalAddress ||
            address.isSiteLocalAddress || address.isMulticastAddress) return false
        val bytes = address.address.map { it.toInt() and 255 }
        if (bytes.size == 4) return publicIpv4(bytes)
        if (bytes.size != 16) return false
        // Inet6Address.getByAddress can retain a mapped address (ordinary DNS often unwraps it).
        if (bytes.take(10).all { it == 0 } && bytes[10] == 255 && bytes[11] == 255)
            return publicIpv4(bytes.drop(12))
        // Global unicast, including a public IPv4 address carried in a standard NAT64 prefix.
        if (bytes.take(12) == listOf(0, 100, 255, 155, 0, 0, 0, 0, 0, 0, 0, 0)) return publicIpv4(bytes.drop(12))
        if ((bytes[0] and 0xe0) != 0x20) return false
        if (bytes.take(4) == listOf(32, 1, 13, 184) || bytes.take(4) == listOf(32, 1, 0, 0)) return false
        if (bytes[0] == 32 && bytes[1] == 2) return publicIpv4(bytes.subList(2, 6))
        return true
    }

    private fun publicIpv4(bytes: List<Int>): Boolean {
        val (first, second, third, fourth) = bytes
        return first in 1..223 && first != 10 && first != 127 &&
            !(first == 100 && second in 64..127) && !(first == 169 && second == 254) &&
            !(first == 172 && second in 16..31) && !(first == 192 && (second == 168 || second == 0 && (third == 2 || third == 0 && fourth !in 9..10))) &&
            !(first == 192 && second == 88 && third == 99) &&
            !(first == 198 && (second in 18..19 || second == 51 && third == 100)) &&
            !(first == 203 && second == 0 && third == 113)
    }

    private fun isLocalInterface(address: InetAddress): Boolean = try {
        NetworkInterface.getNetworkInterfaces()?.toList()?.any { iface ->
            iface.interfaceAddresses.any { entry ->
                // A public interface prefix is a route, not an inventory of local hosts.
                // Cellular/VPN interfaces can advertise broad public prefixes. Only the
                // interface's own address is local; restricted ranges are rejected above.
                entry.address?.address?.contentEquals(address.address) == true
            }
        } == true
    } catch (_: java.net.SocketException) {
        false
    } catch (_: SecurityException) {
        false
    }
}
