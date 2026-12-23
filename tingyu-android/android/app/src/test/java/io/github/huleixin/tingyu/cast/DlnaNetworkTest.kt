package io.github.huleixin.tingyu.cast

import org.junit.Assert.*
import org.junit.Test
import java.io.Closeable
import java.net.HttpURLConnection
import java.net.Inet4Address
import java.net.ServerSocket
import java.net.Socket
import java.net.Proxy
import java.net.URI
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

class DlnaNetworkTest {
    private val loop = numericIpv4("127.0.0.1")!!
    private val lan = numericIpv4("192.168.8.2")!!
    private val peer = numericIpv4("192.168.8.80")!!

    @Test fun endpointsAndDiscoveryRejectExternalOrAmbiguousLocations() {
        val route = LanRoute(lan, 24, { it.openConnection() }, { true })
        assertTrue(route.allows(peer))
        assertFalse(route.allows(lan))
        assertFalse(route.allows(numericIpv4("192.168.9.80")!!))
        assertFalse(route.allows(numericIpv4("192.168.8.255")!!))
        assertNull(numericIpv4("192.168.008.80"))
        assertNull(localEndpoint(URI("http://example.org/device.xml"), peer))
        assertNull(localEndpoint(URI("http://192.168.8.80@8.8.8.8/device.xml"), peer))
        assertNull(localEndpoint(URI("http://192.168.8.80/a#b"), peer))
        assertNull(localEndpoint(URI("https://192.168.8.80/a"), peer))
        val ok = "HTTP/1.1 200 OK\r\nLOCATION: http://192.168.8.80:5000/desc.xml\r\n\r\n"
        assertEquals("http://192.168.8.80:5000/desc.xml", parseSsdpReply(ok, peer).toString())
        assertNull(parseSsdpReply(ok.replace("192.168.8.80", "192.168.8.81"), peer))
        assertNull(parseSsdpReply(ok.replace("\r\n\r\n", "\r\nLOCATION: http://192.168.8.80/other\r\n\r\n"), peer))
    }

    @Test fun protocolNegotiatesActualTransportNotAudioOnlyM2tsOrAc3() {
        assertEquals("video/mp2t", DlnaProtocol.supportedVideoMime("http-get:*:audio/mp3:*,http-get:*:video/mp2t:*"))
        assertEquals("video/mpeg", DlnaProtocol.supportedVideoMime("http-get:*:video/mpeg:*"))
        assertNull(DlnaProtocol.supportedVideoMime("http-get:*:audio/flac:*"))
        assertNull(DlnaProtocol.supportedVideoMime("http-get:*:video/vnd.dlna.mpeg-tts:*"))
        assertNull(DlnaProtocol.supportedVideoMime("http-get:*:video/mpeg:DLNA.ORG_PN=MPEG_TS_SD_EU"))
        assertNull(DlnaProtocol.supportedVideoMime("http-get:*:video/mpeg:DLNA.ORG_PN=AVC_TS_HD_AC3"))
        assertEquals(3723410L, parseDlnaTime("01:02:03.410"))
        assertNull(parseDlnaTime("NOT_IMPLEMENTED"))
    }

    @Test fun httpRejectsOtherPathAndRangeAndRequiresActualGetForEvidence() {
        DlnaHttpStream(loop, loop, "video/mp2t").use { stream ->
            fun connect(url: String, method: String = "GET", range: String? = null): HttpURLConnection =
                (URL(url).openConnection(Proxy.NO_PROXY) as HttpURLConnection).apply {
                    requestMethod = method; connectTimeout = 1000; readTimeout = 1500
                    if (range != null) setRequestProperty("Range", range)
                }
            val denied = connect(stream.uri.substringBefore("/cast/") + "/cast/invalid")
            assertEquals(404, denied.responseCode); denied.disconnect()
            val range = connect(stream.uri, range = "bytes=188-")
            assertEquals(416, range.responseCode); range.disconnect()
            val head = connect(stream.uri, "HEAD")
            assertEquals(200, head.responseCode); head.disconnect()
            assertFalse(stream.hasReceiver)
            assertEquals(0L, stream.receiverBytes)
            val group = mockPackets(0, 0x1000, 0x100, 0x101)
            stream.publish(group)
            val get = connect(stream.uri, range = "bytes=0-")
            assertEquals(200, get.responseCode)
            assertArrayEquals(group, get.inputStream.readNBytes(group.size))
            repeat(20) { if (stream.hasReceiver) return@repeat; Thread.sleep(20) }
            assertTrue(stream.hasReceiver)
            assertEquals(group.size.toLong(), stream.receiverBytes)
            assertTrue(stream.receiverVideoPackets > 0 && stream.receiverAudioPackets > 0)
            get.disconnect()
        }
    }

    @Test fun descriptionRejectsDoctypeAndForeignControlUrl() {
        Receiver(loop).use { tv ->
            tv.overrideDescription = """<!DOCTYPE root [<!ENTITY boom SYSTEM "file:///secret">]><root>&boom;</root>"""
            val thrown = runCatching { tv.device() }.exceptionOrNull()
            assertTrue(thrown != null)
            tv.overrideDescription = tv.description.replace("/av</controlURL>", "http://8.8.8.8/av</controlURL>")
            assertNull(tv.device())
            assertFalse(tv.operations.contains("GetProtocolInfo"))
        }
    }

    @Test fun verifiedSessionActualGetPauseResumeAndStop() {
        Receiver(loop).use { tv ->
            val device = tv.device()!!
            DlnaSession(device).use { session ->
                val running = AtomicBoolean(true)
                val producer = Thread {
                    while (running.get()) {
                        session.publish(mockPackets(0, 0x1000, 0x100, 0x101))
                        Thread.sleep(40)
                    }
                }.apply { isDaemon = true; start() }
                try {
                    session.start()
                    assertTrue(session.hasReceiver)
                    assertTrue(tv.bytesRead.get() > 0)
                    assertTrue(session.receiverAudioPackets > 0 && session.receiverVideoPackets > 0)
                    assertTrue(session.verifyReceiver())
                    assertNull(session.positionMs()) // constant reported time is not a credible live playhead
                    session.pause()
                    session.resume()
                    assertTrue(tv.operations.contains("Pause"))
                    session.cancel()
                    assertFalse(session.hasReceiver)
                } finally { running.set(false); producer.join(1000) }
            }
            assertTrue(tv.operations.contains("Stop"))
            assertTrue(tv.operations.indexOf("SetAVTransportURI") < tv.operations.indexOf("Play"))
        }
    }

    @Test fun probesOnlyDontCountAndCancelDoesNotStopUnrelatedUri() {
        Receiver(loop).use { tv ->
            tv.probeOnly = true
            val session = DlnaSession(tv.device()!!)
            val start = System.nanoTime()
            val failure = runCatching {
                session.start(cancelled = { (System.nanoTime() - start) > 1_600_000_000L })
            }.exceptionOrNull() as? DlnaException
            assertEquals(DlnaFailure.CANCELLED, failure?.reason)
            assertFalse(session.hasReceiver)
            assertEquals(0L, session.receiverBytes)
            tv.owner = "http://127.0.0.1/other.ts"
            session.cancel(); session.close()
            assertFalse(tv.operations.contains("Stop"))
        }
    }

    @Test fun busyReceiverRequiresExplicitTakeoverBeforeSetUri() {
        Receiver(loop).use { tv ->
            tv.owner = "http://127.0.0.1/old.ts"
            tv.playing = true
            DlnaSession(tv.device()!!).use { session ->
                assertTrue(session.isAlreadyPlaying())
                assertEquals(DlnaFailure.BUSY, (runCatching { session.start() }.exceptionOrNull() as? DlnaException)?.reason)
                assertFalse(tv.operations.contains("SetAVTransportURI"))
            }
        }
    }

    // Synthetic packet headers only for transport control tests, not media or decoder evidence.
    private fun mockPackets(vararg pids: Int): ByteArray = ByteArray(pids.size * 188).also { out ->
        pids.forEachIndexed { i, pid ->
            out[i * 188] = 0x47
            out[i * 188 + 1] = (0x40 or (pid shr 8)).toByte()
            out[i * 188 + 2] = pid.toByte()
            out[i * 188 + 3] = 0x10
        }
    }

    private class Receiver(val local: Inet4Address) : Closeable {
        private val server = ServerSocket(0, 8, local)
        private val executor = Executors.newFixedThreadPool(4)
        val operations = java.util.Collections.synchronizedList(mutableListOf<String>())
        val description = """<root xmlns="urn:schemas-upnp-org:device-1-0"><device><deviceType>urn:schemas-upnp-org:device:MediaRenderer:1</deviceType>
            <friendlyName>Test TV</friendlyName><UDN>uuid:tv</UDN><serviceList>
            <service><serviceType>urn:schemas-upnp-org:service:AVTransport:1</serviceType><controlURL>/av</controlURL></service>
            <service><serviceType>urn:schemas-upnp-org:service:ConnectionManager:1</serviceType><controlURL>/cm</controlURL></service>
            </serviceList></device></root>"""
        @Volatile var overrideDescription: String? = null
        @Volatile var owner: String? = null
        @Volatile var playing = false
        @Volatile var probeOnly = false
        @Volatile private var pull: HttpURLConnection? = null
        private val running = AtomicBoolean(true)
        val bytesRead = AtomicLong()
        private val accept = Thread({
            while (running.get()) {
                val socket = try { server.accept() } catch (_: Exception) { break }
                try { executor.execute { runCatching { socket.use(::serve) } } }
                catch (_: Exception) { runCatching { socket.close() } }
            }
        }, "Test-soap-listener").apply { isDaemon = true; start() }

        fun device(): DlnaDevice? {
            val route = LanRoute(local, 8, { it.openConnection(Proxy.NO_PROXY) }, { true }, allowOwnAddressForTest = true)
            return DlnaProtocol.describe(route, local, URI("http://127.0.0.1:" + server.localPort + "/desc"))
        }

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
                val header = line()
                if (header.isEmpty()) break
                val value = header.substringAfter(':').trim()
                when (header.substringBefore(':').lowercase()) {
                    "content-length" -> contentLength = value.toInt()
                    "soapaction" -> action = value.trim('"').substringAfter('#')
                }
            }
            require(contentLength in 0..32768)
            val bytes = ByteArray(contentLength)
            var at = 0
            while (at < bytes.size) {
                val n = input.read(bytes, at, bytes.size - at)
                require(n > 0); at += n
            }
            if (request[1] == "/desc") {
                reply(socket, overrideDescription ?: description)
                return
            }
            control(socket, if (request[1] == "/cm") "ConnectionManager" else "AVTransport", action, bytes.toString(Charsets.UTF_8))
        }

        private fun reply(socket: Socket, body: String) {
            val bytes = body.toByteArray(Charsets.UTF_8)
            socket.getOutputStream().apply {
                write(("HTTP/1.1 200 OK\r\nConnection: close\r\nContent-Type: text/xml\r\nContent-Length: " +
                    bytes.size + "\r\n\r\n").toByteArray(Charsets.US_ASCII))
                write(bytes)
                flush()
            }
        }

        private fun control(socket: Socket, service: String, action: String, body: String) {

            operations.add(action)
            val payload = when (action) {
                "GetProtocolInfo" -> "<Source/><Sink>http-get:*:video/mp2t:*</Sink>"
                "GetTransportInfo" -> "<CurrentTransportState>" + (if (playing) "PLAYING" else "STOPPED") + "</CurrentTransportState>"
                "GetMediaInfo" -> "<CurrentURI>" + owner.orEmpty() + "</CurrentURI>"
                "GetPositionInfo" -> "<TrackURI>" + owner.orEmpty() + "</TrackURI><RelTime>00:00:02</RelTime>"
                "SetAVTransportURI" -> { owner = Regex("<CurrentURI>([^<]+)").find(body)?.groupValues?.get(1); "" }
                "Play" -> { playing = true; if (pull == null) beginPull(); "" }
                "Pause" -> { playing = false; "" }
                "Stop" -> { playing = false; "" }
                else -> error("unexpected test action")
            }
            reply(socket, "<s:Envelope xmlns:s=\"http://schemas.xmlsoap.org/soap/envelope/\"><s:Body><u:" + action +
                "Response xmlns:u=\"urn:schemas-upnp-org:service:" + service + ":1\">" + payload +
                "</u:" + action + "Response></s:Body></s:Envelope>")
        }
        private fun beginPull() {
            val con = URL(owner).openConnection(Proxy.NO_PROXY) as HttpURLConnection
            con.connectTimeout = 1500; con.readTimeout = 2000
            pull = con
            Thread({
                try {
                    if (probeOnly) {
                        con.requestMethod = "HEAD"; con.responseCode
                    } else con.inputStream.use { input ->
                        val buffer = ByteArray(8192)
                        while (running.get()) {
                            val count = input.read(buffer)
                            if (count < 0) break
                            bytesRead.addAndGet(count.toLong())
                        }
                    }
                } catch (_: Exception) { }
                finally { con.disconnect() }
            }, "Test-pull").apply { isDaemon = true; start() }
        }
        override fun close() {
            running.set(false); pull?.disconnect(); server.close(); executor.shutdownNow(); accept.interrupt()
        }
    }
}
