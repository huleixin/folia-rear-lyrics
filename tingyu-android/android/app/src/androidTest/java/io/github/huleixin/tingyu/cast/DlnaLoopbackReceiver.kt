package io.github.huleixin.tingyu.cast

import java.io.Closeable
import java.io.File
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.Proxy
import java.net.ServerSocket
import java.net.Socket
import java.net.URI
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/**
 * Instrumentation-only real HTTP/SOAP receiver. Not linked into production APK or discovery.
 * Captures actual application output bytes, never generates audio/video or injects device into UI.
 * The capture is replayed/decoded independently after the app test.
 */
internal class DlnaLoopbackReceiver(private val local: Inet4Address, private val capture: File) : Closeable {
    private val listener = ServerSocket(0, 8, local)
    private val executor = Executors.newFixedThreadPool(3)
    private val closed = AtomicBoolean(false)
    private var pullIndex=0
    private val reading = AtomicBoolean(false)
    private val bytes = AtomicLong()
    private val firstReadNs = AtomicLong()
    private val requests = java.util.Collections.synchronizedList(mutableListOf<String>())
    @Volatile private var source: HttpURLConnection? = null
    @Volatile private var reader: Thread? = null
    @Volatile var requestedUri: String? = null
        private set
    @Volatile var playing = false
        private set
    val capturedBytes: Long get() = bytes.get()
    val operationLog: List<String> get() = synchronized(requests) { requests.toList() }

    private val accept = Thread({
        while (!closed.get()) {
            val socket = try { listener.accept() } catch (_: Exception) { break }
            try { executor.execute { runCatching { socket.use(::serve) } } } catch (_: Exception) { socket.close() }
        }
    }, "Test-dlna-soap").apply { isDaemon = true; start() }

    fun device(): DlnaDevice {
        val route = LanRoute(local, 8, { url -> url.openConnection(Proxy.NO_PROXY) }, { !closed.get() },
            allowOwnAddressForTest = true)
        return checkNotNull(DlnaProtocol.describe(route, local, URI(base() + "/device.xml")))
    }

    private fun base() = "http://" + local.hostAddress + ":" + listener.localPort

    private fun serve(socket: Socket) {
        socket.soTimeout = 2500
        val input = socket.getInputStream().buffered()
        fun line(): String {
            val b = StringBuilder()
            while (b.length < 8192) {
                val n = input.read()
                require(n >= 0)
                if (n == 13) { require(input.read() == 10); return b.toString() }
                b.append(n.toChar())
            }
            error("test header exceeded")
        }
        val request = line().split(" ")
        var contentLength = 0
        var action = ""
        while (true) {
            val h = line()
            if (h.isEmpty()) break
            val key = h.substringBefore(':').lowercase()
            val value = h.substringAfter(':').trim()
            if (key == "content-length") contentLength = value.toInt()
            if (key == "soapaction") action = value.trim('"').substringAfter('#')
        }
        require(contentLength in 0..32768)
        val body = ByteArray(contentLength)
        var at = 0
        while (at < body.size) {
            val n = input.read(body, at, body.size - at)
            require(n > 0); at += n
        }
        val service = if (request[1] == "/cm") "ConnectionManager" else "AVTransport"
        val result: String
        if (request[1] == "/device.xml") result =
            """<?xml version="1.0" encoding="utf-8"?><root xmlns="urn:schemas-upnp-org:device-1-0"><device>
            <deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType><friendlyName>Instrumentation receiver</friendlyName>
            <UDN>uuid:instrumentation-receiver</UDN><serviceList>
            <service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><controlURL>/av</controlURL></service>
            <service><serviceType>urn:schemas-upnp-org:service:ConnectionManager:1</serviceType><controlURL>/cm</controlURL></service>
            </serviceList></device></root>""".trimIndent()
        else {
            requests.add(action)
            val payload = when (action) {
                "GetProtocolInfo" -> "<Source/><Sink>http-get:*:video/mp2t:*</Sink>"
                "GetTransportInfo" -> "<CurrentTransportState>" + (if (playing && firstReadNs.get() > 0) "PLAYING"
                    else if (playing) "TRANSITIONING" else if (reading.get()) "PAUSED_PLAYBACK" else "STOPPED") +
                    "</CurrentTransportState><CurrentTransportStatus>OK</CurrentTransportStatus><CurrentSpeed>1</CurrentSpeed>"
                "GetMediaInfo" -> "<CurrentURI>" + requestedUri.orEmpty() + "</CurrentURI>"
                "GetPositionInfo" -> {
                    val seconds = if (firstReadNs.get() > 0) ((System.nanoTime() - firstReadNs.get()) / 1_000_000_000L).coerceAtLeast(0) else 0
                    val clock = "%02d:%02d:%02d".format(seconds / 3600, (seconds / 60) % 60, seconds % 60)
                    "<TrackURI>" + requestedUri.orEmpty() + "</TrackURI><RelTime>" + clock + "</RelTime>"
                }
                "SetAVTransportURI" -> {
                    reading.set(false); source?.disconnect(); reader?.join(3500)
                    check(reader?.isAlive != true)
                    firstReadNs.set(0); bytes.set(0)
                    val text = String(body, Charsets.UTF_8)
                    requestedUri = Regex("<CurrentURI>([^<]+)</CurrentURI>").find(text)?.groupValues?.get(1)
                    require(requestedUri?.startsWith("http://" + local.hostAddress + ":") == true)
                    ""
                }
                "Play" -> { playing = true; beginPull(); "" }
                "Pause" -> { playing = false; "" }
                "Stop" -> { playing = false; reading.set(false); source?.disconnect(); "" }
                else -> throw IllegalArgumentException("unsupported test operation")
            }
            result = "<?xml version=\"1.0\" encoding=\"utf-8\"?><s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\"><s:Body>" +
                "<u:" + action + "Response xmlns:u=\"urn:schemas-upnp-org:service:" + service + ":1\">" + payload +
                "</u:" + action + "Response></s:Body></s:Envelope>"
        }
        val response = result.toByteArray(Charsets.UTF_8)
        socket.getOutputStream().apply {
            write(("HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Type: text/xml\r\nContent-Length: " +
                response.size + "\r\n\r\n").toByteArray(Charsets.US_ASCII))
            write(response); flush()
        }
    }

    private fun beginPull() {
        if (!reading.compareAndSet(false, true)) return
        val currentFile=if(++pullIndex==1)capture else File(capture.parentFile,capture.nameWithoutExtension+"-$pullIndex.ts")
        reader = Thread({
            try {
                val url = URL(checkNotNull(requestedUri))
                val con = url.openConnection(Proxy.NO_PROXY) as HttpURLConnection
                source = con
                con.connectTimeout = 2500
                con.readTimeout = 3000
                capture.parentFile?.mkdirs()
                currentFile.outputStream().buffered().use { output ->
                    con.inputStream.use { input ->
                        val buffer = ByteArray(32768)
                        while (reading.get() && !closed.get()) {
                            if (!playing) { Thread.sleep(80); continue }
                            val n = input.read(buffer)
                            if (n < 0) break
                            if (n == 0) continue
                            firstReadNs.compareAndSet(0, System.nanoTime())
                            output.write(buffer, 0, n)
                            output.flush()
                            bytes.addAndGet(n.toLong())
                        }
                    }
                }
            } catch (_: Exception) { /* test assertions determine result */ }
            finally { reading.set(false); source?.disconnect(); source = null }
        }, "Test-dlna-pull").apply { isDaemon = true; start() }
    }

    override fun close() {
        if (!closed.compareAndSet(false, true)) return
        reading.set(false); playing = false
        runCatching { listener.close() }; runCatching { source?.disconnect() }
        executor.shutdownNow(); accept.interrupt()
        runCatching { reader?.join(2000) }
    }

    /** Call after close to validate the receiver wrote every byte to the capture file. */
    fun captureIntegrity(): Pair<Long, String> {
        check(reader?.isAlive != true && capture.isFile && capture.length() == capturedBytes)
        val digest = java.security.MessageDigest.getInstance("SHA-256")
        capture.inputStream().use { input ->
            val buffer = ByteArray(8192)
            while (true) {
                val n = input.read(buffer)
                if (n < 0) break
                digest.update(buffer, 0, n)
            }
        }
        return capturedBytes to digest.digest().joinToString("") { "%02x".format(it.toInt() and 255) }
    }
}
