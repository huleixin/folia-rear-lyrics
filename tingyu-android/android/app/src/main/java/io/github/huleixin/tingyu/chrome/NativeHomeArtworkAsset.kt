package io.github.huleixin.tingyu.chrome

/** An upgraded app can replay the previous APK's cached home model before WebView sends a new model. */
internal object NativeHomeArtworkAsset {
    private const val PREFIX = "file:///android_asset/public/assets/mobile-home/"
    private val legacy = setOf("guess-you-like.png", "daily-30.png", "new-releases.png")
    fun localPath(path: String): String {
        if (!path.startsWith(PREFIX)) return path
        val name = path.removePrefix(PREFIX)
        return if (name in legacy) PREFIX + name.removeSuffix(".png") + ".webp" else path
    }
}
