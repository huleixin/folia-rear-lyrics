package io.github.huleixin.tingyu.cast

import java.io.Closeable
import java.io.InputStream
import java.io.OutputStream
import java.net.Inet4Address
import java.net.ServerSocket
import java.net.Socket
import java.security.SecureRandom
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ThreadPoolExecutor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong

/** One short-lived, unseekable transport stream, bound to the chosen interface and receiver IP.
 * No arbitrary paths, files, redirects, credentials or request body processing. */
internal class DlnaHttpStream(
    bind: Inet4Address,
    private val receiver: Inet4Address,
    private val mime: String,
) : Closeable {
    companion object {
        const val FEATURES = "DLNA.ORG_OP=00;DLNA.ORG_CI=1"
        const val MAX_GROUP = 1_572_864
        private const val MAX_BUFFER = 2_097_152
        private const val MAX_HEADERS = 16_384
        private const val MAX_CLIENTS = 4
    }

    private val server = ServerSocket(0, 8, bind).apply { soTimeout = 500 }
    private val path = "/cast/" + ByteArray(24).also { SecureRandom().nextBytes(it) }
        .joinToString("") { byte -> "%02x".format(byte.toInt() and 255) } + ".ts"
    val uri = "http://" + bind.hostAddress + ":" + server.localPort + path
    private val closed = AtomicBoolean(false)
    private val sockets = ConcurrentHashMap.newKeySet<Socket>()
    private val clients = LinkedHashSet<StreamClient>()
    private val gate = Any()
    private val recent = ArrayDeque<ByteArray>()
    private var buffered = 0
    private var haveRandomAccess = false
    private val delivered = AtomicLong()
    private val audioDelivered = AtomicLong()
    private val videoDelivered = AtomicLong()
    private val readerGenerations = AtomicLong()
    private val firstVideoPts = AtomicLong(-1)
    private val firstAudioPts = AtomicLong(-1)
    private val executor = ThreadPoolExecutor(MAX_CLIENTS, MAX_CLIENTS, 0, TimeUnit.SECONDS,
        ArrayBlockingQueue(4), { r -> Thread(r, "Dlna-http-client").apply { isDaemon = true } })
    private val acceptThread = Thread({ acceptLoop() }, "Dlna-http").apply {
        isDaemon = true
        start()
    }

    val receiverBytes: Long get() = delivered.get()
    val receiverAudioPackets: Long get() = audioDelivered.get()
    val receiverVideoPackets: Long get() = videoDelivered.get()
    val receiverGeneration: Long get() = readerGenerations.get()
    val receiverFirstVideoPtsMs: Long? get() = firstVideoPts.get().takeIf { receiverGeneration == 1L && it >= 0 }
    val receiverFirstAudioPtsMs: Long? get() = firstAudioPts.get().takeIf { receiverGeneration == 1L && it >= 0 }
    val hasReceiver: Boolean get() = synchronized(gate) { clients.any { it.sent && !it.failed } }

    // A producer thread never waits for a network client or a queue. Slow readers disconnect;
    // later GET begins at the next complete GOP rather than continuing a broken stream.
    fun publish(bytes: ByteArray, randomAccess: Boolean = beginsAtPat(bytes)) {
        if (closed.get() || bytes.isEmpty() || bytes.size > MAX_GROUP || bytes.size % 188 != 0) return
        if ((bytes[0].toInt() and 255) != 0x47) return
        val group = bytes.copyOf()
        synchronized(gate) {
            if (closed.get()) return
            if (randomAccess) {
                recent.clear()
                buffered = 0
                haveRandomAccess = true
            }
            if (haveRandomAccess) {
                if (buffered + group.size > MAX_BUFFER) {
                    recent.clear()
                    buffered = 0
                    haveRandomAccess = false
                } else {
                    recent.addLast(group)
                    buffered += group.size
                }
            }
            for (client in clients) {
                if (client.failed) continue
                if (client.waitingForKeyframe && !randomAccess) continue
                client.waitingForKeyframe = false
                if (!client.offer(group)) client.failed = true
            }
        }
    }

    private fun beginsAtPat(bytes: ByteArray): Boolean =
        bytes.size >= 188 && (bytes[0].toInt() and 255) == 0x47 &&
            (bytes[1].toInt() and 0x1f) == 0 && bytes[2].toInt() == 0 &&
            (bytes[1].toInt() and 0x40) != 0

    /** Clears GOP history and disconnects existing readers on seek/track discontinuity. */
    fun discontinuity() {
        val old = synchronized(gate) {
            recent.clear(); buffered = 0; haveRandomAccess = false
            clients.toList().also { it.forEach { c -> c.failed = true } }
        }
        old.forEach { runCatching { it.socket.close() } }
    }

    private inner class StreamClient(val socket: Socket) {
        val queue = ArrayBlockingQueue<ByteArray>(128)
        private val pending = AtomicLong()
        @Volatile var failed = false
        @Volatile var sent = false
        var generation: Long = 0
        var waitingForKeyframe = true  // under gate
        fun offer(data: ByteArray): Boolean {
            if (pending.addAndGet(data.size.toLong()) > MAX_BUFFER || !queue.offer(data)) {
                pending.addAndGet(-data.size.toLong())
                return false
            }
            return true
        }
        fun pop(): ByteArray? {
            val data = queue.poll(500, TimeUnit.MILLISECONDS) ?: return null
            pending.addAndGet(-data.size.toLong())
            return data
        }
    }

    private fun acceptLoop() {
        while (!closed.get()) {
            // The producer never closes network sockets. Reap a slow writer here, even when
            // its OutputStream is blocked and no further client is connecting.
            val failed = synchronized(gate) { clients.filter { it.failed }.map { it.socket } }
            failed.forEach { runCatching { it.close() } }
            val socket = try { server.accept() }
            catch (_: java.net.SocketTimeoutException) { continue }
            catch (_: Exception) { break }
            if (closed.get() || socket.inetAddress != receiver || sockets.size >= MAX_CLIENTS) {
                runCatching { socket.close() }; continue
            }
            sockets.add(socket)
            try {
                executor.execute {
                    try { socket.use { handle(it) } } catch (_: Exception) { /* receiver disconnected */ }
                    finally { sockets.remove(socket) }
                }
            } catch (_: Exception) {
                sockets.remove(socket); runCatching { socket.close() }
            }
        }
    }

    private fun readLine(input: InputStream, budget: IntArray): String {
        val out = StringBuilder()
        while (budget[0]++ < MAX_HEADERS && out.length <= 4096) {
            val value = input.read()
            if (value < 0) throw IllegalArgumentException("truncated HTTP header")
            if (value == 13) {
                if (input.read() != 10) throw IllegalArgumentException("invalid HTTP newline")
                budget[0]++
                return out.toString()
            }
            if (value < 32 || value > 126) throw IllegalArgumentException("invalid HTTP character")
            out.append(value.toChar())
        }
        throw IllegalArgumentException("oversized HTTP header")
    }

    private fun reply(out: OutputStream, status: String, headers: String = "") {
        out.write(("HTTP/1.1 " + status + "\r\nConnection: close\r\n" + headers + "\r\n").toByteArray(Charsets.US_ASCII))
        out.flush()
    }

    private fun handle(socket: Socket) {
        socket.soTimeout = 2_500
        socket.tcpNoDelay = true
        socket.sendBufferSize = 128 * 1024
        val input = socket.getInputStream().buffered()
        val output = socket.getOutputStream()
        val budget = intArrayOf(0)
        val request = readLine(input, budget).split(' ')
        if (request.size != 3 || request[2] !in setOf("HTTP/1.0", "HTTP/1.1")) return
        val method = request[0]
        if (request[1] != path) { reply(output, "404 Not Found", "Content-Length: 0\r\n"); return }
        var range: String? = null
        var body = false
        while (true) {
            val line = readLine(input, budget)
            if (line.isEmpty()) break
            val colon = line.indexOf(':')
            if (colon <= 0) return
            val header = line.substring(0, colon).lowercase()
            val value = line.substring(colon + 1).trim()
            when (header) {
                "range" -> { if (range != null) return; range = value }
                "content-length" -> if (value != "0") body = true
                "transfer-encoding" -> body = true
            }
        }
        if (body) { reply(output, "400 Bad Request", "Content-Length: 0\r\n"); return }
        if (method !in setOf("GET", "HEAD")) {
            reply(output, "405 Method Not Allowed", "Allow: GET, HEAD\r\nContent-Length: 0\r\n"); return
        }
        // Ignore a zero-start probe as a full sequential GET. No invented file length/range.
        if (range != null && range != "bytes=0-") {
            reply(output, "416 Range Not Satisfiable", "Content-Length: 0\r\nAccept-Ranges: none\r\n"); return
        }
        val headers = "Content-Type: " + mime + "\r\nCache-Control: no-store\r\nAccept-Ranges: none\r\n" +
            "transferMode.dlna.org: Streaming\r\ncontentFeatures.dlna.org: " + FEATURES + "\r\n"
        reply(output, "200 OK", headers)
        if (method == "HEAD") return

        val client = StreamClient(socket)
        synchronized(gate) {
            if (closed.get()) return
            if (haveRandomAccess) {
                client.waitingForKeyframe = false
                if (!recent.all(client::offer)) return
            }
            clients.add(client)
        }
        try {
            while (!closed.get() && !client.failed) {
                val group = client.pop() ?: continue
                if (closed.get() || client.failed) break
                output.write(group)
                output.flush()
                delivered.addAndGet(group.size.toLong())
                if (client.generation == 0L) client.generation = readerGenerations.incrementAndGet()
                // Count the exact internal muxer track PIDs, not HEAD/GET/SOAP response alone.
                var audio = 0L
                var video = 0L
                for (i in group.indices step 188) {
                    if ((group[i].toInt() and 255) != 0x47) continue
                    when (((group[i + 1].toInt() and 31) shl 8) or (group[i + 2].toInt() and 255)) {
                        0x101 -> {
                            audio++
                            if (client.generation == 1L && firstAudioPts.get() < 0)
                                parsePesPtsMs(group, i)?.let { firstAudioPts.compareAndSet(-1, it) }
                        }
                        0x100 -> {
                            video++
                            if (client.generation == 1L && firstVideoPts.get() < 0)
                                parsePesPtsMs(group, i)?.let { firstVideoPts.compareAndSet(-1, it) }
                        }
                    }
                }
                audioDelivered.addAndGet(audio)
                videoDelivered.addAndGet(video)
                client.sent = true
            }
        } finally { synchronized(gate) { clients.remove(client) } }
    }

    override fun close() {
        if (!closed.compareAndSet(false, true)) return
        runCatching { server.close() }
        synchronized(gate) {
            clients.forEach { it.failed = true }
            recent.clear(); haveRandomAccess = false; buffered = 0
        }
        sockets.forEach { runCatching { it.close() } }
        executor.shutdownNow()
        acceptThread.interrupt()
    }
}

/** Known first delivered MPEG-TS PES PTS. If the header spans packets, report unknown. */
internal fun parsePesPtsMs(group: ByteArray, packet: Int): Long? {
    if (packet < 0 || packet + 188 > group.size || (group[packet].toInt() and 255) != 0x47 ||
        (group[packet + 1].toInt() and 0x40) == 0) return null
    fun byte(i: Int) = group[i].toInt() and 255
    val afc = (byte(packet + 3) shr 4) and 3
    if (afc != 1 && afc != 3) return null
    val p = if (afc == 3) packet + 5 + byte(packet + 4) else packet + 4
    if (p + 14 > packet + 188 || byte(p) != 0 || byte(p + 1) != 0 || byte(p + 2) != 1 ||
        (byte(p + 7) and 0x80) == 0 || byte(p + 8) < 5) return null
    val a = byte(p + 9)
    val b = byte(p + 10)
    val c = byte(p + 11)
    val d = byte(p + 12)
    val e = byte(p + 13)
    if ((a and 1) != 1 || (c and 1) != 1 || (e and 1) != 1) return null
    val pts = ((a and 0x0e).toLong() shl 29) or (b.toLong() shl 22) or
        ((c and 0xfe).toLong() shl 14) or (d.toLong() shl 7) or ((e and 0xfe).toLong() shr 1)
    return pts * 1000L / 90_000L
}