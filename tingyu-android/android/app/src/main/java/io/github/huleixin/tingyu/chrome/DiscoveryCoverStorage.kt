package io.github.huleixin.tingyu.chrome

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Rect
import android.media.ExifInterface
import android.net.Uri
import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/**
 * 推荐页自定义封面私有存储与安全裁剪压缩器。
 *
 * - 存储于 `context.filesDir/discovery_covers/<scopeHash>/<kind>.webp`，重启与普通版本升级永久保留；
 * - 按账号 scope 隔离，切换账号互不串图；
 * - 不写入 localStorage，不修改或删除内置默认素材；
 * - 任何文件损坏/读取失败均安全回退为 null（展示系统内置默认图片）。
 */
internal object DiscoveryCoverStorage {
    val ALL_KINDS = listOf("roam", "style", "time", "explore")

    private const val PREFS_NAME = "tingyu_discovery_covers"
    private const val PREF_SCOPE_HASH = "active_scope_hash"
    private const val DIR_NAME = "discovery_covers"
    private const val MIN_VALID_BYTES = 64L

    /** 每次保存、恢复或切换账号后递增，驱动 Compose 封面与预览立即刷新。 */
    var version by mutableIntStateOf(0)
        private set

    fun defaultAssetName(kind: String): String = when (kind) {
        "roam" -> "roaming.webp"
        "style" -> "radar-style.webp"
        "time" -> "radar-time.webp"
        "explore" -> "radar-explore.webp"
        else -> "radar-explore.webp"
    }

    fun targetAspect(kind: String): Float = if (kind == "roam") 2.2f else 1f

    fun targetSize(kind: String): Pair<Int, Int> = if (kind == "roam") 1200 to 545 else 720 to 720

    internal fun scopeHashOf(rawScope: String?): String {
        val clean = rawScope?.trim().orEmpty()
        if (clean.isEmpty() || clean == "default") return "default"
        val digest = MessageDigest.getInstance("SHA-256").digest(clean.toByteArray(Charsets.UTF_8))
        return digest.take(8).joinToString("") { "%02x".format(it) }
    }

    fun currentScopeHash(context: Context): String {
        val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val saved = prefs.getString(PREF_SCOPE_HASH, "default").orEmpty()
        return if (saved.matches(Regex("[a-z0-9]{1,32}"))) saved else "default"
    }

    fun setScope(context: Context, rawScope: String?) {
        val nextHash = scopeHashOf(rawScope)
        val prefs = context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val prev = prefs.getString(PREF_SCOPE_HASH, "default")
        if (prev != nextHash) {
            prefs.edit().putString(PREF_SCOPE_HASH, nextHash).apply()
            version++
        }
    }

    private fun scopeDir(context: Context): File {
        val root = File(context.applicationContext.filesDir, DIR_NAME)
        val dir = File(root, currentScopeHash(context))
        if (!dir.exists()) dir.mkdirs()
        return dir
    }

    fun coverFile(context: Context, kind: String): File {
        require(kind in ALL_KINDS) { "Unsupported discovery cover kind: $kind" }
        return File(scopeDir(context), "$kind.webp")
    }

    fun resolveCustomFile(context: Context, kind: String): File? {
        if (kind !in ALL_KINDS) return null
        val file = coverFile(context, kind)
        return if (file.exists() && file.isFile && file.length() >= MIN_VALID_BYTES) file else null
    }

    fun hasCustomCover(context: Context, kind: String): Boolean = resolveCustomFile(context, kind) != null

    fun resetOne(context: Context, kind: String): Boolean {
        if (kind !in ALL_KINDS) return false
        val file = coverFile(context, kind)
        val deleted = !file.exists() || file.delete()
        version++
        return deleted
    }

    fun resetAll(context: Context): Boolean {
        var allOk = true
        for (kind in ALL_KINDS) {
            val file = coverFile(context, kind)
            if (file.exists() && !file.delete()) allOk = false
        }
        version++
        return allOk
    }

    /**
     * 解码选中图片并按用户裁剪参数生成适合尺寸的 WebP 私有文件。
     * @param centerXFraction 裁剪框中心在原图上的归一化 X 坐标 (0f..1f)
     * @param centerYFraction 裁剪框中心在原图上的归一化 Y 坐标 (0f..1f)
     * @param zoomFactor 缩放倍率 (>= 1f)
     */
    fun cropAndSave(
        context: Context,
        kind: String,
        sourceUri: Uri,
        centerXFraction: Float = 0.5f,
        centerYFraction: Float = 0.5f,
        zoomFactor: Float = 1f,
    ): Boolean {
        if (kind !in ALL_KINDS) return false
        val decoded = decodeOrientedBitmap(context, sourceUri, maxEdge = 2048) ?: return false
        return try {
            val (outW, outH) = targetSize(kind)
            val cropRect = computeCropRect(
                srcWidth = decoded.width,
                srcHeight = decoded.height,
                targetAspect = outW.toFloat() / outH.toFloat(),
                centerXFraction = centerXFraction,
                centerYFraction = centerYFraction,
                zoomFactor = zoomFactor,
            )
            val output = Bitmap.createBitmap(outW, outH, Bitmap.Config.ARGB_8888)
            try {
                val canvas = Canvas(output)
                val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
                canvas.drawBitmap(decoded, cropRect, Rect(0, 0, outW, outH), paint)

                val dest = coverFile(context, kind)
                val temp = File(dest.parentFile, "$kind.webp.tmp")
                FileOutputStream(temp).use { fos ->
                    val format = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                        Bitmap.CompressFormat.WEBP_LOSSY
                    } else {
                        @Suppress("DEPRECATION")
                        Bitmap.CompressFormat.WEBP
                    }
                    if (!output.compress(format, 88, fos)) {
                        throw IllegalStateException("Bitmap compress failed")
                    }
                    fos.fd.sync()
                }
                if (dest.exists()) dest.delete()
                if (!temp.renameTo(dest)) {
                    temp.copyTo(dest, overwrite = true)
                    temp.delete()
                }
                version++
                true
            } finally {
                output.recycle()
            }
        } catch (_: Throwable) {
            false
        } finally {
            decoded.recycle()
        }
    }

    internal fun computeCropRect(
        srcWidth: Int,
        srcHeight: Int,
        targetAspect: Float,
        centerXFraction: Float,
        centerYFraction: Float,
        zoomFactor: Float,
    ): Rect {
        val safeW = max(1, srcWidth)
        val safeH = max(1, srcHeight)
        val safeZoom = zoomFactor.coerceIn(1f, 6f)
        val srcAspect = safeW.toFloat() / safeH.toFloat()
        val baseCropW: Float
        val baseCropH: Float
        if (srcAspect > targetAspect) {
            baseCropH = safeH.toFloat()
            baseCropW = baseCropH * targetAspect
        } else {
            baseCropW = safeW.toFloat()
            baseCropH = baseCropW / targetAspect
        }
        val cropW = (baseCropW / safeZoom).coerceIn(1f, safeW.toFloat())
        val cropH = (baseCropH / safeZoom).coerceIn(1f, safeH.toFloat())
        val halfW = cropW / 2f
        val halfH = cropH / 2f
        val cx = (centerXFraction.coerceIn(0f, 1f) * safeW).coerceIn(halfW, max(halfW, safeW - halfW))
        val cy = (centerYFraction.coerceIn(0f, 1f) * safeH).coerceIn(halfH, max(halfH, safeH - halfH))
        val left = (cx - halfW).roundToInt().coerceIn(0, max(0, safeW - 1))
        val top = (cy - halfH).roundToInt().coerceIn(0, max(0, safeH - 1))
        val right = min(safeW, (left + cropW.roundToInt()).coerceAtLeast(left + 1))
        val bottom = min(safeH, (top + cropH.roundToInt()).coerceAtLeast(top + 1))
        return Rect(left, top, right, bottom)
    }

    fun decodeOrientedBitmap(context: Context, uri: Uri, maxEdge: Int = 1600): Bitmap? {
        val resolver = context.applicationContext.contentResolver
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) } ?: return null
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

        var sampleSize = 1
        val maxDim = max(bounds.outWidth, bounds.outHeight)
        while (maxDim / sampleSize > maxEdge * 2) {
            sampleSize *= 2
        }

        val decodeOpts = BitmapFactory.Options().apply {
            inSampleSize = sampleSize
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        val raw = resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, decodeOpts) } ?: return null
        val rotation = readExifRotation(context, uri)
        if (rotation == 0) return raw
        val matrix = Matrix().apply { postRotate(rotation.toFloat()) }
        val rotated = Bitmap.createBitmap(raw, 0, 0, raw.width, raw.height, matrix, true)
        if (rotated !== raw) raw.recycle()
        return rotated
    }

    private fun readExifRotation(context: Context, uri: Uri): Int {
        return try {
            context.applicationContext.contentResolver.openInputStream(uri)?.use { stream ->
                val exif = ExifInterface(stream)
                when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                    ExifInterface.ORIENTATION_ROTATE_90 -> 90
                    ExifInterface.ORIENTATION_ROTATE_180 -> 180
                    ExifInterface.ORIENTATION_ROTATE_270 -> 270
                    else -> 0
                }
            } ?: 0
        } catch (_: Throwable) {
            0
        }
    }
}
