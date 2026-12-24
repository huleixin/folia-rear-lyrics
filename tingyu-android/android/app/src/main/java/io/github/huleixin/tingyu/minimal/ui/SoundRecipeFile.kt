package io.github.huleixin.tingyu.minimal.ui

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.util.UUID

internal object SoundRecipeFile {
    const val MAX_BYTES = 8192
    const val MIME = "application/json"
    data class Preview(val name: String, val gains: List<Double>, val effects: Int, val payload: String)

    private val ranges = mapOf(
        "highpass" to 20.0..2000.0, "lowpass" to 500.0..20000.0,
        "drive" to 0.0..1.0, "crush" to 0.0..1.0, "wow" to 0.0..1.0,
        "noise" to 0.0..1.0, "width" to 0.0..2.0, "space" to 0.0..1.0, "punch" to 0.0..1.0,
    )
    private fun exact(obj: JSONObject, keys: Set<String>) = obj.keys().asSequence().toSet() == keys
    private fun number(value: Any?, range: ClosedFloatingPointRange<Double>): Double {
        val n = (value as? Number)?.toDouble() ?: error("invalid_number")
        require(n.isFinite() && n in range)
        return n
    }
    // Native preview only. The JS owner independently validates again before persisting.
    fun parse(raw: String): Preview {
        require(raw.toByteArray(Charsets.UTF_8).size <= MAX_BYTES)
        val obj = JSONObject(raw)
        require(exact(obj, setOf("format", "version", "name", "params")))
        require(obj.get("format") == "tingyu.sound-recipe" && (obj.get("version") as? Number)?.toDouble() == 1.0)
        val name = obj.get("name") as? String ?: error("invalid_name")
        require(name.isNotBlank() && name.length <= 64 && name.none { it.code < 32 || it.code == 127 })
        val params = obj.getJSONObject("params")
        require(exact(params, setOf("gains", "effects", "headroomDb")))
        val gains = params.getJSONArray("gains")
        require(gains.length() == 10)
        val validatedGains = (0 until 10).map { number(gains.get(it), -12.0..12.0) }
        number(params.get("headroomDb"), -18.0..0.0)
        val effects = params.getJSONObject("effects")
        require(exact(effects, ranges.keys))
        val used = ranges.count { (key, range) ->
            val value = number(effects.get(key), range)
            val neutral = when (key) { "highpass" -> 20.0; "lowpass" -> 20000.0; "width" -> 1.0; else -> 0.0 }
            value != neutral
        }
        return Preview(name.trim(), validatedGains, used, raw)
    }
    suspend fun read(context: Context, uri: Uri): Preview = withContext(Dispatchers.IO) {
        require(uri.scheme == "content")
        val bytes = context.contentResolver.openInputStream(uri)?.use { input ->
            ByteArrayOutputStream().use { output ->
                val buffer = ByteArray(1024)
                while (true) {
                    val n = input.read(buffer)
                    if (n < 0) break
                    require(output.size() + n <= MAX_BYTES)
                    output.write(buffer, 0, n)
                }
                output.toByteArray()
            }
        } ?: error("unreadable")
        val raw = Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
            .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString()
        parse(raw)
    }
    suspend fun write(context: Context, uri: Uri, payload: String) = withContext(Dispatchers.IO) {
        require(uri.scheme == "content")
        parse(payload)
        context.contentResolver.openOutputStream(uri, "w")?.use { out ->
            out.write(payload.toByteArray(Charsets.UTF_8))
        } ?: error("unwritable")
    }
    suspend fun share(context: Context, payload: String) {
        val uri = withContext(Dispatchers.IO) {
            parse(payload)
            val folder = File(context.cacheDir, "sound_recipe_share").apply { mkdirs() }
            folder.listFiles()?.filter { it.isFile && System.currentTimeMillis() - it.lastModified() > 86_400_000L }
                ?.forEach { it.delete() }
            // No user-controlled path, and each new share has an independent URI.
            val file = File(folder, "tingyu-recipe-" + UUID.randomUUID() + ".json")
            file.writeText(payload, Charsets.UTF_8)
            FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        }
        withContext(Dispatchers.Main.immediate) {
            val intent = Intent(Intent.ACTION_SEND).apply {
                type = MIME
                putExtra(Intent.EXTRA_STREAM, uri)
                clipData = ClipData.newUri(context.contentResolver, "听屿音效配方", uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            context.startActivity(Intent.createChooser(intent, "分享音效配方").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION))
        }
    }
}
