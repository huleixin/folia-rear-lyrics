package io.github.huleixin.tingyu.chrome

import android.content.ComponentCallbacks2
import android.content.Context
import android.content.res.Configuration
import android.net.Uri
import android.util.Base64
import coil.Coil
import coil.ImageLoader
import coil.decode.DataSource
import coil.decode.ImageSource
import coil.disk.DiskCache
import coil.fetch.FetchResult
import coil.fetch.Fetcher
import coil.fetch.SourceResult
import coil.memory.MemoryCache
import coil.request.Options
import io.github.huleixin.tingyu.DevicePerformanceTierResolver
import io.github.huleixin.tingyu.playback.NativeArtworkRepository
import okhttp3.OkHttpClient
import okio.Buffer
import java.util.concurrent.TimeUnit

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeArtworkCache.kt
// Every native page and footer uses the same decoded images and persistent artwork bytes.
internal object NativeArtworkCache {
    @Volatile
    private var installed = false
    private var callbacksRegistered = false

    fun isInstalled(): Boolean = installed

    fun install(context: Context) {
        if (installed) return
        installed = true
        val app = context.applicationContext
        val lowEnd = DevicePerformanceTierResolver.isLowEnd(app)
        Coil.setImageLoader(
            ImageLoader.Builder(app)
                .okHttpClient {
                    OkHttpClient.Builder()
                        .connectTimeout(10, TimeUnit.SECONDS)
                        .readTimeout(15, TimeUnit.SECONDS)
                        .retryOnConnectionFailure(true)
                        .build()
                }
                .components {
                    add(DataUriFetcherFactory(app))
                }
                .memoryCache {
                    MemoryCache.Builder(app)
                        .maxSizePercent(if (lowEnd) 0.08 else 0.12)
                        .build()
                }
                // 不能与 NativeArtworkRepository 共用 "native-artwork"：Coil 的 journal/索引文件
                // 会被仓库按 mtime 的 prune 当成普通图片删掉，两套键（URL vs sha1(songKey)）互不
                // 命中，纯粹互相污染。2026-10-31 起分目录。
                .diskCache {
                    DiskCache.Builder()
                        .directory(app.cacheDir.resolve("coil-artwork"))
                        .maxSizeBytes(32L * 1024 * 1024)
                        .build()
                }
                .respectCacheHeaders(false)
                .crossfade(false)
                .build()
        )
        if (!callbacksRegistered) {
            callbacksRegistered = true
            app.registerComponentCallbacks(object : ComponentCallbacks2 {
                override fun onTrimMemory(level: Int) {
                    trimMemory(app, level)
                }

                override fun onConfigurationChanged(newConfig: Configuration) {}

                @Deprecated("Deprecated in Java")
                override fun onLowMemory() {
                    trimMemory(app, ComponentCallbacks2.TRIM_MEMORY_COMPLETE)
                }
            })
        }
    }

    fun trimMemory(context: Context, level: Int) {
        if (installed) {
            val cache = Coil.imageLoader(context.applicationContext).memoryCache
            if (cache != null) {
                if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL ||
                    level >= ComponentCallbacks2.TRIM_MEMORY_COMPLETE
                ) {
                    cache.clear()
                } else if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW ||
                    level >= ComponentCallbacks2.TRIM_MEMORY_BACKGROUND
                ) {
                    cache.trimMemory(level)
                }
            }
        }
        NativeArtworkRepository.trimMemoryIfPresent(level)
    }

    /** Decode data:image URIs off the main UI thread on Coil's fetcher dispatcher. */
    internal class DataUriFetcherFactory(private val context: Context) : Fetcher.Factory<Uri> {
        override fun create(data: Uri, options: Options, imageLoader: ImageLoader): Fetcher? {
            if (!"data".equals(data.scheme, ignoreCase = true)) return null
            return Fetcher {
                val raw = data.toString()
                if (raw.length > 8 * 1024 * 1024 + 128) return@Fetcher null
                val comma = raw.indexOf(',')
                if (comma <= 0 || comma >= raw.length - 1) return@Fetcher null
                val header = raw.substring(5, comma)
                val mime = header.substringBefore(';').ifBlank { null }
                val payload = raw.substring(comma + 1)
                val bytes = if (header.contains(";base64", ignoreCase = true)) {
                    Base64.decode(payload, Base64.DEFAULT)
                } else {
                    Uri.decode(payload).toByteArray(Charsets.UTF_8)
                }
                val buffer = Buffer().write(bytes)
                val fetchResult: FetchResult = SourceResult(
                    source = ImageSource(buffer, context),
                    mimeType = mime,
                    dataSource = DataSource.MEMORY,
                )
                fetchResult
            }
        }
    }
}
