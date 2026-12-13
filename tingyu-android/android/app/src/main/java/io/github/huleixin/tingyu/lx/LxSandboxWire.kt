package io.github.huleixin.tingyu.lx

import android.os.Bundle
import android.os.Message
import android.os.Messenger
import android.os.ParcelFileDescriptor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.ByteArrayOutputStream

// Large script and HTTP bodies travel through bounded pipes instead of Binder's shared buffer.
internal object LxSandboxWire {
    const val START = 1
    const val RUN = 2
    const val CLOSE = 3
    const val RESULT = 4
    const val HTTP = 5
    const val HTTP_RESULT = 6
    const val CANCEL_HTTP = 7
    const val MAX_SCRIPT = io.github.huleixin.tingyu.NativeTextDocument.MAX_BYTES
    const val MAX_COMMAND = 128 * 1024
    const val MAX_START = 6 * MAX_SCRIPT + 4096 // JSON escaping can expand the original source.
    const val MAX_HTTP_REQUEST = 6 * 1_048_576 + 32768
    const val MAX_HTTP_RESULT = 13 * 1_048_576 // Binary arrays and escaped JSON both expand on the wire.

    fun message(kind: Int, session: String, id: Int = 0, timeout: Long = 0, reply: Messenger? = null): Message =
        Message.obtain(null, kind, id, 0).apply {
            replyTo = reply
            data = Bundle().apply {
                putString("session", session)
                putLong("timeout", timeout)
            }
        }

    suspend fun send(target: Messenger, message: Message, body: JSONObject, limit: Int) {
        val bytes = body.toString().toByteArray(Charsets.UTF_8)
        require(bytes.size <= limit) { "LX message exceeds size limit" }
        val (read, write) = ParcelFileDescriptor.createPipe()
        ParcelFileDescriptor.AutoCloseOutputStream(write).use { output ->
            read.use {
                message.data.putParcelable("pipe", it)
                target.send(message)
            }
            withContext(Dispatchers.IO) { output.write(bytes) }
        }
    }

    @Suppress("DEPRECATION")
    fun pipe(message: Message): ParcelFileDescriptor? = message.data.getParcelable("pipe")

    suspend fun receive(pipe: ParcelFileDescriptor, limit: Int): JSONObject {
        return ParcelFileDescriptor.AutoCloseInputStream(pipe).use { input ->
            withContext(Dispatchers.IO) {
                val bytes = ByteArrayOutputStream()
                val buffer = ByteArray(8192)
                while (true) {
                    val count = input.read(buffer)
                    if (count == -1) break
                    require(bytes.size() + count <= limit) { "LX message exceeds size limit" }
                    bytes.write(buffer, 0, count)
                }
                JSONObject(bytes.toString(Charsets.UTF_8.name()))
            }
        }
    }
}
