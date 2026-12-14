package io.github.huleixin.tingyu.chrome

import org.junit.Assert.assertEquals
import org.junit.Test

class NativeHomeArtworkAssetTest {
    @Test fun cachedBootAndWebModelNamesMapToIdenticalLocalArtwork() {
        val prefix = "file:///android_asset/public/assets/mobile-home/"
        listOf("guess-you-like", "daily-30", "new-releases").forEach { name ->
            assertEquals(prefix + name + ".webp", NativeHomeArtworkAsset.localPath(prefix + name + ".png"))
            assertEquals(prefix + name + ".webp", NativeHomeArtworkAsset.localPath(prefix + name + ".webp"))
        }
    }
    @Test fun unrelatedLocalAndRemoteArtworkRemainUnchanged() {
        listOf(
            "https://cdn.example/assets/mobile-home/daily-30.png",
            "file:///android_asset/public/assets/discovery/daily-30.png",
            "file:///android_asset/public/assets/mobile-home/local_daily30.webp",
            "file:///android_asset/public/assets/mobile-home/sub/daily-30.png"
        ).forEach { assertEquals(it, NativeHomeArtworkAsset.localPath(it)) }
    }
}
