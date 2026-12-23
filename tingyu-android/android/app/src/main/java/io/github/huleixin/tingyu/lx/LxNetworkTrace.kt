package io.github.huleixin.tingyu.lx

import okhttp3.*
import org.json.JSONObject
import java.io.IOException
import java.net.InetSocketAddress
import java.net.Proxy

/** Request-local evidence. No URL, headers, query, credentials or script text cross the bridge. */
class LxNetworkTrace(
    private val taskId: String,
    private val purpose: String,
    private val context: android.content.Context? = null,
) : EventListener() {
    private val started = System.nanoTime()
    var phase = "url-validation"
    private var dnsState = "not-started"
    private var addressFamily = "none"
    private var redirects = 0
    private var httpStatus = 0
    private var block = "none"
    private val delegate = LxEgress.events(purpose)

    val dns = object : Dns {
        override fun lookup(hostname: String): List<java.net.InetAddress> {
            phase = "dns"
            try {
                val addresses = LxEgress.dns.lookup(hostname)
                dnsState = "resolved-public"
                val hasV4 = addresses.any { it.address.size == 4 }
                val hasV6 = addresses.any { it.address.size == 16 }
                addressFamily = when {
                    hasV4 && hasV6 -> "ipv4+ipv6"
                    hasV6 -> "ipv6"
                    hasV4 -> "ipv4"
                    else -> "none"
                }
                return addresses
            } catch (error: java.net.UnknownHostException) {
                dnsState = if (error.message.orEmpty().contains("egress blocked")) "blocked" else "failed"
                captureBlock(error)
                throw error
            }
        }
    }

    private fun captureBlock(error: Throwable) {
        val chainText = generateSequence(error) { it.cause }
            .mapNotNull { it.message }
            .joinToString(" | ")
        if (!chainText.contains("egress blocked")) return
        block = when {
            chainText.contains("benchmark-or-fake-ip") -> "benchmark-or-fake-ip"
            chainText.contains("own-interface") -> "own-interface"
            chainText.contains("loopback") -> "loopback"
            chainText.contains("link-local") -> "link-local"
            chainText.contains("cgnat") -> "cgnat"
            chainText.contains("private") -> "private"
            chainText.contains("reserved-or-transition") -> "reserved-or-transition"
            chainText.contains("non-public") -> "non-public"
            chainText.contains("blocked port") -> "port"
            chainText.contains("credentials") -> "url-credentials"
            chainText.contains("local name") -> "local-name"
            else -> "other-security"
        }
    }

    override fun connectStart(call: Call, inetSocketAddress: InetSocketAddress, proxy: Proxy) {
        phase = "connect"
        val isV6 = inetSocketAddress.address?.address?.size == 16
        if (addressFamily == "none") addressFamily = if (isV6) "ipv6" else "ipv4"
        delegate.connectStart(call, inetSocketAddress, proxy)
    }

    override fun secureConnectStart(call: Call) { phase = "tls" }
    override fun responseHeadersStart(call: Call) { phase = "response" }

    override fun responseHeadersEnd(call: Call, response: Response) {
        httpStatus = response.code
        phase = if (response.isRedirect) "redirect-validation" else "body"
        if (response.isRedirect) redirects++
        delegate.responseHeadersEnd(call, response)
    }

    override fun callFailed(call: Call, ioe: IOException) {
        captureBlock(ioe)
        delegate.callFailed(call, ioe)
    }

    fun snapshot(error: Throwable? = null): JSONObject {
        if (error != null) captureBlock(error)
        val combinedReason = if (error == null) "" else generateSequence(error) { it.cause }
            .joinToString(" | ") { "${it.javaClass.simpleName}: ${it.message.orEmpty()}" }
        var vpnTransport: Boolean? = null
        var systemProxyConfigured: Boolean? = null
        try {
            val manager = context?.getSystemService(android.content.Context.CONNECTIVITY_SERVICE) as? android.net.ConnectivityManager
            val capabilities = manager?.getNetworkCapabilities(manager.activeNetwork)
            if (capabilities != null) {
                vpnTransport = capabilities.hasTransport(android.net.NetworkCapabilities.TRANSPORT_VPN)
            }
            if (manager != null) {
                systemProxyConfigured = manager.defaultProxy != null
            }
        } catch (_: Exception) { }
        return JSONObject()
            .put("taskId", taskId.take(80))
            .put("purpose", purpose)
            .put("phase", phase)
            .put("category", if (error == null) "success" else LxFailureInfo.category(combinedReason))
            .put("securityBlock", block)
            .put("dns", dnsState)
            .put("addressFamily", addressFamily)
            .put("redirects", redirects)
            .put("elapsedMs", (System.nanoTime() - started) / 1_000_000)
            .apply {
                if (httpStatus > 0) put("httpStatus", httpStatus)
                if (error != null) put("errorType", error.javaClass.simpleName)
                if (vpnTransport != null) put("vpnTransport", vpnTransport)
                if (systemProxyConfigured != null) put("systemProxyConfigured", systemProxyConfigured)
            }
    }
}
