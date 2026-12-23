package io.github.huleixin.tingyu.cast

import org.w3c.dom.Element
import org.xml.sax.InputSource
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.StringReader
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.URI
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.util.Locale
import javax.xml.parsers.DocumentBuilderFactory

internal object DlnaProtocol {
    private const val MAX_XML = 256 * 1024
    private val servicePattern = Regex("urn:schemas-upnp-org:service:(AVTransport|ConnectionManager|RenderingControl):([1-9][0-9]?)")
    private val rendererPattern = Regex("urn:schemas-upnp-org:device:MediaRenderer:[1-9][0-9]?")
    private val forbiddenMarkup = Regex("<!\\s*(DOCTYPE|ENTITY)", RegexOption.IGNORE_CASE)

    fun describe(route: LanRoute, peer: Inet4Address, location: URI): DlnaDevice? {
        if (!route.valid() || !route.allows(peer) || localEndpoint(location, peer) == null) return null
        val root = parseXml(request(route, peer, location)).documentElement
        val devices = root.getElementsByTagNameNS("*", "device")
        var base = location
        val baseText = directText(root, "URLBase")
        if (!baseText.isNullOrEmpty()) {
            base = runCatching { URI(baseText) }.getOrNull() ?: return null
            if (localEndpoint(base, peer) == null) return null
        }
        for (i in 0 until devices.length) {
            val device = devices.item(i) as? Element ?: continue
            if (!(directText(device, "deviceType") ?: "").matches(rendererPattern)) continue
            val id = directText(device, "UDN")?.take(128)?.trim()?.takeIf { it.startsWith("uuid:") && it.length > 5 }
                ?: continue
            val name = directText(device, "friendlyName")?.replace(Regex("[\\p{Cntrl}\\p{Cf}]"), "")?.take(80)?.trim()
                ?.takeIf { it.isNotBlank() } ?: "DLNA 电视"
            val map = mutableMapOf<String, DlnaService>()
            val listing = directElement(device, "serviceList") ?: continue
            for (j in 0 until listing.childNodes.length) {
                val element = listing.childNodes.item(j) as? Element ?: continue
                if (element.localName != "service") continue
                val type = directText(element, "serviceType") ?: continue
                val match = servicePattern.matchEntire(type) ?: continue
                val raw = directText(element, "controlURL") ?: continue
                val resolved = runCatching { base.resolve(raw) }.getOrNull() ?: continue
                val endpoint = localEndpoint(resolved, peer) ?: continue
                val key = match.groupValues[1]
                // Prefer base version where advertised; no arbitrary external service types.
                if (map[key] == null || type.endsWith(":1")) map[key] = DlnaService(type, endpoint)
            }
            val av = map["AVTransport"] ?: continue
            val cm = map["ConnectionManager"] ?: continue
            val protocol = soap(route, peer, cm, "GetProtocolInfo")
            val mime = supportedVideoMime(protocol["Sink"].orEmpty()) ?: continue
            return DlnaDevice(id, name, peer.hostAddress ?: "", peer, route, av, cm, map["RenderingControl"], mime)
        }
        return null
    }

    /** A declared generic HTTP MPEG-TS sink is enough to attempt; actual playback proof is separate.
     * Do not claim an incompatible DLNA profile, e.g. AC3-only or MPEG2 video. */
    fun supportedVideoMime(sink: String): String? {
        val candidates = sink.split(',').mapNotNull { item ->
            val parts = item.trim().split(':', limit = 4)
            if (parts.size != 4 || !parts[0].equals("http-get", true)) return@mapNotNull null
            val mime = parts[2].lowercase(Locale.ROOT).trim()
            val info = parts[3]
            val pn = Regex("(?:^|;)\\s*DLNA.ORG_PN=([^;]+)", RegexOption.IGNORE_CASE)
                .find(info)?.groupValues?.get(1)?.uppercase(Locale.ROOT)
            // Existing muxer supplies 188-byte AVC/AAC transport, not M2TS or a named transcoding profile.
            if (pn != null && !(pn.startsWith("AVC_TS_") && pn.contains("AAC") && pn.endsWith("_ISO"))) return@mapNotNull null
            when (mime) {
                "video/mp2t", "video/mpeg" -> mime
                "video/*", "*" -> "video/mp2t"
                else -> null
            }
        }
        return when {
            "video/mp2t" in candidates -> "video/mp2t"
            "video/mpeg" in candidates -> "video/mpeg"
            else -> null
        }
    }

    fun soap(device: DlnaDevice, service: DlnaService, action: String, args: Map<String, String> = emptyMap()): Map<String, String> =
        soap(device.route, device.remote, service, action, args)

    private fun soap(route: LanRoute, peer: Inet4Address, service: DlnaService, action: String,
                     args: Map<String, String> = emptyMap()): Map<String, String> {
        require(servicePattern.matches(service.type))
        require(action.matches(Regex("[A-Za-z][A-Za-z0-9]{0,63}")))
        val body = buildString {
            append("<?xml version=\"1.0\" encoding=\"utf-8\"?>")
            append("<s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\" s:encodingStyle=\"http://schemas.xmlsoap.org/soap/encoding/\"><s:Body>")
            append("<u:" + action + " xmlns:u=\"" + service.type + "\">")
            for ((key, value) in args) {
                require(key.matches(Regex("[A-Za-z][A-Za-z0-9]{0,63}")))
                append("<" + key + ">" + escape(value) + "</" + key + ">")
            }
            append("</u:" + action + "></s:Body></s:Envelope>")
        }
        val root = parseXml(request(route, peer, service.uri, service.type + "#" + action, body)).documentElement
        val response = root.getElementsByTagNameNS(service.type, action + "Response")
        if (response.length != 1) throw DlnaException(DlnaFailure.CONTROL, "电视返回了无效控制结果")
        val node = response.item(0)
        val out = LinkedHashMap<String, String>()
        for (i in 0 until node.childNodes.length) {
            val child = node.childNodes.item(i) as? Element ?: continue
            out[child.localName] = child.textContent.orEmpty().trim()
        }
        return out
    }

    fun didl(uri: String, mime: String): String =
        "<DIDL-Lite xmlns=\"urn:schemas-upnp-org:metadata-1-0/DIDL-Lite/\" " +
            "xmlns:dc=\"http://purl.org/dc/elements/1.1/\" xmlns:upnp=\"urn:schemas-upnp-org:metadata-1-0/upnp/\">" +
            "<item id=\"0\" parentID=\"-1\" restricted=\"1\"><dc:title>听屿歌词舞台</dc:title>" +
            "<upnp:class>object.item.videoItem</upnp:class><res protocolInfo=\"http-get:*:" +
            mime + ":" + DlnaHttpStream.FEATURES + "\">" + escape(uri) + "</res></item></DIDL-Lite>"

    private fun escape(s: String) = s.replace("&", "&amp;").replace("<", "&lt;")
        .replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&apos;")

    private fun directElement(parent: Element, name: String): Element? {
        for (i in 0 until parent.childNodes.length) {
            val child = parent.childNodes.item(i) as? Element ?: continue
            if (child.localName == name) return child
        }
        return null
    }
    private fun directText(parent: Element, name: String) = directElement(parent, name)?.textContent?.trim()

    private fun parseXml(bytes: ByteArray): org.w3c.dom.Document {
        // Decode a bounded, strict UTF-8 document before parsing, so DTD/entity tokens cannot be
        // concealed in alternate encodings. Resolver always rejects network/file external entities.
        val xml = Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString().removePrefix("\uFEFF")
        if (xml.length > MAX_XML || forbiddenMarkup.containsMatchIn(xml)) throw DlnaException(DlnaFailure.CONTROL, "电视描述包含不支持的 XML")
        val factory = DocumentBuilderFactory.newInstance()
        factory.isNamespaceAware = true
        // Some Android XML implementations don't expose these optional properties. DTD is already rejected above.
        runCatching { factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true) }
        runCatching { factory.setFeature("http://xml.org/sax/features/external-general-entities", false) }
        runCatching { factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false) }
        runCatching { factory.isXIncludeAware = false }
        runCatching { factory.isExpandEntityReferences = false }
        val parser = factory.newDocumentBuilder()
        parser.setEntityResolver { _, _ -> throw org.xml.sax.SAXException("external entity denied") }
        return parser.parse(InputSource(StringReader(xml)))
    }

    private fun request(route: LanRoute, peer: Inet4Address, uri: URI, action: String? = null, body: String? = null): ByteArray {
        if (!route.valid() || !route.allows(peer) || localEndpoint(uri, peer) == null)
            throw DlnaException(DlnaFailure.DEVICE_OFFLINE, "局域网连接已变化")
        val connection = try { route.opener(uri.toURL()) as HttpURLConnection }
        catch (_: SecurityException) { throw DlnaException(DlnaFailure.PERMISSION, "无法访问电视，请检查局域网权限") }
        try {
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 1400
            connection.readTimeout = 1700
            connection.useCaches = false
            connection.setRequestProperty("Connection", "close")
            connection.setRequestProperty("Accept-Encoding", "identity")
            if (action != null && body != null) {
                val bytes = body.toByteArray(Charsets.UTF_8)
                require(bytes.size <= 32 * 1024)
                connection.requestMethod = "POST"
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", "text/xml; charset=\"utf-8\"")
                connection.setRequestProperty("SOAPAction", "\"" + action + "\"")
                connection.setFixedLengthStreamingMode(bytes.size)
                connection.outputStream.use { it.write(bytes) }
            } else connection.requestMethod = "GET"
            if (connection.responseCode !in 200..299) throw DlnaException(DlnaFailure.CONTROL, "电视拒绝了设备控制请求")
            if (connection.contentLength > MAX_XML) throw DlnaException(DlnaFailure.CONTROL, "电视返回的数据过大")
            return connection.inputStream.use(::readBounded)
        } catch (e: DlnaException) { throw e }
        catch (_: SecurityException) { throw DlnaException(DlnaFailure.PERMISSION, "缺少局域网访问权限") }
        catch (_: java.net.SocketTimeoutException) { throw DlnaException(DlnaFailure.TIMEOUT, "电视未及时响应") }
        catch (_: Exception) { throw DlnaException(DlnaFailure.CONTROL, "电视控制连接异常") }
        finally { connection.disconnect() }
    }

    private fun readBounded(input: InputStream): ByteArray {
        val buf = ByteArray(8192)
        val out = ByteArrayOutputStream()
        val deadline = System.nanoTime() + 2_000_000_000L
        while (true) {
            if (System.nanoTime() > deadline) throw DlnaException(DlnaFailure.TIMEOUT, "电视返回数据超时")
            val n = input.read(buf)
            if (n < 0) return out.toByteArray()
            if (out.size() + n > MAX_XML) throw DlnaException(DlnaFailure.CONTROL, "电视返回的数据过大")
            out.write(buf, 0, n)
        }
    }
}
