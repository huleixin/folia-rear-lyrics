package io.github.huleixin.tingyu.cast

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Proxy
import java.net.SocketTimeoutException
import java.net.URI
import java.net.URL
import java.net.URLConnection
import java.util.Locale

enum class DlnaFailure { NO_LAN, PERMISSION, DEVICE_OFFLINE, UNSUPPORTED, BUSY, CANCELLED, TIMEOUT, CONTROL, STREAM }
class DlnaException(val reason: DlnaFailure, message: String) : Exception(message)

/** The local source address and the exact Android Network used during discovery.
 * All control addresses are numeric and restricted to the originating peer IP. */
internal class LanRoute(
    val local: Inet4Address,
    private val prefixLength: Int,
    val opener: (URL) -> URLConnection,
    val valid: () -> Boolean,
    val bindDatagram: (DatagramSocket) -> Unit = {},
    private val allowOwnAddressForTest: Boolean = false,
) {
    fun allows(peer: Inet4Address): Boolean {
        if (peer.isAnyLocalAddress || peer.isMulticastAddress ||
            (!allowOwnAddressForTest && (peer.isLoopbackAddress || peer == local))) return false
        if (prefixLength !in 1..32) return false
        val mask = if (prefixLength == 32) -1 else -1 shl (32 - prefixLength)
        fun address(a: Inet4Address): Int = a.address.fold(0) { acc, b -> (acc shl 8) or (b.toInt() and 255) }
        val network = address(local) and mask
        val candidate = address(peer)
        if ((candidate and mask) != network) return false
        // Exclude IPv4 subnet broadcast/network addresses except point-to-point links.
        if (prefixLength < 31 && (candidate == network || candidate == (network or mask.inv()))) return false
        return true
    }
}

/** Immutable discover result; address/URLs are not accepted from the web UI. */
class DlnaDevice internal constructor(
    val id: String,
    val name: String,
    val host: String,
    internal val remote: Inet4Address,
    internal val route: LanRoute,
    internal val avTransport: DlnaService,
    internal val connectionManager: DlnaService,
    internal val renderingControl: DlnaService?,
    internal val mime: String,
) {
    override fun toString() = "DlnaDevice"
}

internal data class DlnaService(val type: String, val uri: URI)

internal fun numericIpv4(value: String?): Inet4Address? {
    if (value == null || value.length !in 7..15) return null
    val parts = value.split('.')
    if (parts.size != 4) return null
    val bytes = ByteArray(4)
    for (i in 0..3) {
        val v = parts[i].toIntOrNull() ?: return null
        if (v !in 0..255 || parts[i] != v.toString()) return null
        bytes[i] = v.toByte()
    }
    return InetAddress.getByAddress(bytes) as? Inet4Address
}

internal fun localEndpoint(uri: URI, peer: Inet4Address): URI? {
    if (!uri.isAbsolute || uri.scheme?.lowercase(Locale.ROOT) != "http" ||
        uri.userInfo != null || uri.fragment != null ||
        (uri.port != -1 && uri.port !in 1..65535) || numericIpv4(uri.host) != peer ||
        uri.toASCIIString().length > 2048) return null
    return uri
}

class DlnaLan(context: Context) {
    private val app = context.applicationContext
    private val connectivity = app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    private val wifi = app.getSystemService(Context.WIFI_SERVICE) as? WifiManager

    private fun live(network: Network, local: Inet4Address): Boolean {
        val caps = connectivity.getNetworkCapabilities(network) ?: return false
        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return false
        if (!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) &&
            !caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) return false
        return connectivity.getLinkProperties(network)?.linkAddresses?.any { it.address == local } == true
    }

    @Suppress("DEPRECATION")
    private fun routes(): List<LanRoute> {
        val result = mutableListOf<LanRoute>()
        for (network in connectivity.allNetworks) {
            val caps = connectivity.getNetworkCapabilities(network) ?: continue
            if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN) ||
                (!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) &&
                    !caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))) continue
            for (link in connectivity.getLinkProperties(network)?.linkAddresses.orEmpty()) {
                val local = link.address as? Inet4Address ?: continue
                if (local.isLoopbackAddress || local.isAnyLocalAddress || local.isMulticastAddress ||
                    link.prefixLength !in 1..32) continue
                result += LanRoute(local, link.prefixLength,
                    { url -> network.openConnection(url, Proxy.NO_PROXY) },
                    { live(network, local) },
                    { socket -> network.bindSocket(socket) })
            }
        }
        return result.distinctBy { it.local.hostAddress }.take(4)
    }

    /** Only user-initiated foreground discovery; bounded and cancellation-aware. */
    fun discover(cancelled: () -> Boolean = { false }): List<DlnaDevice> {
        val routes = try { routes() } catch (_: SecurityException) {
            throw DlnaException(DlnaFailure.PERMISSION, "缺少局域网访问权限")
        }
        if (routes.isEmpty()) throw DlnaException(DlnaFailure.NO_LAN, "请连接 Wi-Fi 或有线局域网后重试")
        var lock: WifiManager.MulticastLock? = null
        val out = LinkedHashMap<String, DlnaDevice>()
        val seen = mutableSetOf<String>()
        try {
            lock = wifi?.createMulticastLock("TingyuDlnaDiscovery")?.apply { setReferenceCounted(false); acquire() }
            val deadline = System.nanoTime() + 12_000_000_000L
            // Send and receive per LAN route; no VPN/cellular address substitution.
            for (route in routes) {
                if (cancelled() || System.nanoTime() >= deadline) break
                if (!route.valid()) continue
                val replies = try { discoverRoute(route, cancelled) } catch (permission: SecurityException) { throw permission }
                    catch (_: java.io.IOException) { emptyList() }
                for ((peer, uri) in replies) {
                    if (cancelled() || System.nanoTime() >= deadline || out.size >= 12 || seen.size >= 20) break
                    if (!seen.add(uri.toASCIIString())) continue
                    val device = try { DlnaProtocol.describe(route, peer, uri) }
                    catch (permission: SecurityException) { throw permission }
                    catch (_: Exception) { null }
                    if (device != null && !out.containsKey(device.id)) out[device.id] = device
                }
            }
        } catch (_: SecurityException) {
            throw DlnaException(DlnaFailure.PERMISSION, "无法访问局域网设备，请检查权限")
        } finally { lock?.let { if (it.isHeld) runCatching { it.release() } } }
        if (cancelled()) throw DlnaException(DlnaFailure.CANCELLED, "已取消搜索")
        return out.values.toList()
    }

    private fun discoverRoute(route: LanRoute, cancelled: () -> Boolean): List<Pair<Inet4Address, URI>> {
        val results = LinkedHashMap<String, Pair<Inet4Address, URI>>()
        DatagramSocket(null).use { socket ->
            socket.reuseAddress = true
            socket.bind(InetSocketAddress(route.local, 0))
            route.bindDatagram(socket)
            socket.soTimeout = 250
            val group = InetAddress.getByAddress(byteArrayOf(239.toByte(), 255.toByte(), 255.toByte(), 250.toByte()))
            val target = InetSocketAddress(group, 1900)
            val query = ("M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\n" +
                "MAN: \"ssdp:discover\"\r\nMX: 2\r\nST: urn:schemas-upnp-org:device:MediaRenderer:1\r\n\r\n")
                .toByteArray(Charsets.US_ASCII)
            val started = System.nanoTime()
            socket.send(DatagramPacket(query, query.size, target))
            var repeated = false
            val buf = ByteArray(8192)
            while ((System.nanoTime() - started) / 1_000_000 < 3_100L && results.size < 20 &&
                !cancelled() && route.valid()) {
                if (!repeated && (System.nanoTime() - started) / 1_000_000 >= 600) {
                    socket.send(DatagramPacket(query, query.size, target)); repeated = true
                }
                val packet = DatagramPacket(buf, buf.size)
                try { socket.receive(packet) } catch (_: SocketTimeoutException) { continue }
                val peer = packet.address as? Inet4Address ?: continue
                if (!route.allows(peer) || packet.length !in 20 until buf.size) continue
                val uri = parseSsdpReply(String(packet.data, packet.offset, packet.length, Charsets.US_ASCII), peer) ?: continue
                results[uri.toASCIIString()] = peer to uri
            }
        }
        return results.values.toList()
    }

    fun open(device: DlnaDevice): DlnaSession {
        if (!device.route.valid() || !device.route.allows(device.remote))
            throw DlnaException(DlnaFailure.DEVICE_OFFLINE, "局域网已变化，请重新搜索电视")
        return DlnaSession(device)
    }
}

internal fun parseSsdpReply(response: String, peer: Inet4Address): URI? {
    if (response.length > 8192) return null
    val lines = response.split("\r\n")
    if (!lines.firstOrNull().orEmpty().matches(Regex("HTTP/1\\.[01] 200(?: .*)?"))) return null
    val locations = lines.drop(1).takeWhile { it.isNotEmpty() }
        .filter { it.substringBefore(':').trim().equals("location", ignoreCase = true) }
    if (locations.size != 1) return null
    return runCatching { localEndpoint(URI(locations.single().substringAfter(':').trim()), peer) }.getOrNull()
}
