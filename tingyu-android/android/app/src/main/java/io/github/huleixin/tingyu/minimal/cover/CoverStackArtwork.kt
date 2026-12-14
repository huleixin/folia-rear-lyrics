package io.github.huleixin.tingyu.minimal.cover

import android.content.Context
import android.graphics.Bitmap
import android.os.Handler
import android.os.Looper
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import io.github.huleixin.tingyu.DevicePerformanceTierResolver
import io.github.huleixin.tingyu.playback.NativeArtworkRepository

// android/app/src/main/java/io/github/huleixin/tingyu/minimal/cover/CoverStackArtwork.kt
//
// 堆叠里四张封面的位图缓存。
//
// 不复用 `MinimalPlayerRuntime.artwork`：那一份只描述**当前正在播的那一首**，它是交叉淡化的
// 判据（settled），不能塞进"下一首""上一首"。这里也不新建下载链路 —— 全部走
// {@link NativeArtworkRepository}（内存 LRU + 磁盘缓存 + 受控下载），所以同一张图在列表、
// 锁屏、封面堆叠之间只下载一次、只解码一次。
//
// 线程模型：解码在单线程后台，结果回主线程写进快照状态；合成层读它决定画什么。
// 同一个 (songKey, 地址) 最多在飞一次；地址变化（本地封面 blob: → data:）才允许重排。

class CoverStackArtwork(context: Context) {

    private val appContext = context.applicationContext
    private val main = Handler(Looper.getMainLooper())
    private val io = java.util.concurrent.ThreadPoolExecutor(
        1, 1, 0, java.util.concurrent.TimeUnit.MILLISECONDS,
        java.util.concurrent.LinkedBlockingQueue<Runnable>(),
        java.util.concurrent.ThreadFactory { r -> Thread(r, "minimal-cover-artwork").apply { isDaemon = true } },
    )
    private val loaded = mutableStateMapOf<String, ImageBitmap>()
    private val sources = LinkedHashMap<String, String>()
    private val heldBytes = HashMap<String, Long>()
    private val byteBudget = (if (DevicePerformanceTierResolver.isLowEnd(appContext)) 12L else 24L) * 1024 * 1024
    private data class Pending(val url: String, val task: Runnable)
    private val pending = HashMap<String, Pending>()
    private var pinnedKey = ""
    private var pinnedSource = ""
    private var shutdown = false

    fun of(songKey: String): ImageBitmap? = loaded[songKey]

    private fun cancel(key: String) { pending.remove(key)?.let { io.remove(it.task) } }

    private fun store(key: String, url: String, bitmap: Bitmap) {
        loaded[key] = bitmap.asImageBitmap()
        sources.remove(key)
        sources[key] = url
        heldBytes[key] = bitmap.allocationByteCount.toLong()
        // Four visible layers + both directions during handoff. Do not retain a full
        // listening history of bitmaps after the repository LRU has evicted them.
        while (sources.size > 8 || heldBytes.values.sum() > byteBudget) {
            val oldest = sources.keys.firstOrNull { it != pinnedKey } ?: break
            heldBytes.remove(oldest)
            sources.remove(oldest)
            loaded.remove(oldest)
        }
    }

    /** Current-track results outrank lookahead previews, including late same-song upgrades. */
    fun seed(songKey: String, bitmap: Bitmap?, url: String = "") {
        if (shutdown || songKey.isEmpty() || bitmap == null || bitmap.isRecycled) return
        val old = loaded[songKey]
        if (pinnedKey == songKey && pinnedSource == url && old != null &&
            maxOf(old.width, old.height) >= maxOf(bitmap.width, bitmap.height)) return
        cancel(songKey)
        pinnedKey = songKey
        pinnedSource = url
        store(songKey, url, bitmap)
    }

    fun prime(entries: List<CoverEntry?>) {
        if (shutdown) return
        val window = entries.filterNotNull().associateBy { it.songKey }
        if (entries.firstOrNull()?.songKey != pinnedKey) { pinnedKey = ""; pinnedSource = "" }
        pending.keys.toList().filter { it !in window }.forEach(::cancel)
        for ((key, entry) in window) {
            val url = entry.artwork
            if (key.isEmpty() || url.isBlank() || key == pinnedKey ||
                (sources[key] == url && loaded[key] != null) || pending[key]?.url == url) continue
            cancel(key)
            val task = object : Runnable {
                override fun run() {
                    val bitmap = runCatching {
                        NativeArtworkRepository.get(appContext).load(key, url, false, 256)?.bitmap
                    }.getOrNull()
                    main.post {
                        if (shutdown || pending[key]?.task !== this) return@post
                        pending.remove(key)
                        if (bitmap != null && !bitmap.isRecycled && key != pinnedKey) store(key, url, bitmap)
                    }
                }
            }
            pending[key] = Pending(url, task)
            io.execute(task)
        }
    }

    fun release() {
        if (shutdown) return
        shutdown = true
        pending.clear()
        loaded.clear()
        sources.clear()
        heldBytes.clear()
        io.shutdownNow()
    }
}
