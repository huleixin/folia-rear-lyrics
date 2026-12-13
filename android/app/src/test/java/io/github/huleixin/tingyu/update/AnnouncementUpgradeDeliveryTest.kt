package io.github.huleixin.tingyu.update

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

// android/app/src/test/java/io/github/huleixin/tingyu/update/AnnouncementUpgradeDeliveryTest.kt
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class AnnouncementUpgradeDeliveryTest {
    private val context = ApplicationProvider.getApplicationContext<Context>()
    private val now = 1_790_000_000_000L

    @Test fun upgradeRefreshesTheFeedWithoutLosingReadOrPopupHistory() {
        val previous = AnnouncementStore(context, 321)
        val historical = item("old-lx", 900).copy(scope = "stable", minVersionCode = 0, maxVersionCode = 0)
        previous.setLastFetchAtMs(now)
        previous.saveVerifiedFeed("public", feed(historical))
        previous.markPopupShown(historical, now)

        val upgraded = AnnouncementStore(context, 325)
        assertEquals(0L, upgraded.getLastFetchAtMs())
        assertFalse(upgraded.verifiedForInstalledVersion("public"))
        assertEquals(8L, upgraded.getHighestFeedRevision("public"))
        assertEquals(now, upgraded.getDeliveryRecord(historical.id).lastShownAtMs)
        assertFalse(upgraded.isUnread(historical))

        upgraded.setLastFetchAtMs(now + 1)
        assertFalse(upgraded.verifiedForInstalledVersion("public"))
        upgraded.saveVerifiedFeed("public", feed(historical))
        val resumed = AnnouncementStore(context, 325)
        assertEquals(now + 1, resumed.getLastFetchAtMs())
        assertTrue(resumed.verifiedForInstalledVersion("public"))
    }

    @Test fun releaseNotesThenLxThenFeedbackOnlyOnTheInstalledReleaseAndOnlyOnce() {
        val newStore = AnnouncementStore(context, 325)
        val release = item("release-new", 1000)
        val lx = item("lx-new", 990)
        val feedback = item("feedback-new", 980)
        val oldLx = lx.copy(id = "lx-original", scope = "stable", frequencyCap = "center_only", priority = 1000)
        val history = feed(oldLx, feedback, lx, release).items
        newStore.markPopupShown(oldLx, now - 1)
        fun next(code: Long, store: AnnouncementStore = newStore) = AnnouncementPolicy.selectPopupCandidate(
            history, "stable", code, null, now, store::getDeliveryRecord, 0L,
        )

        assertNull(next(321))
        assertNull(next(324))
        assertNull(next(326))
        for (expected in listOf(release, lx, feedback)) {
            assertEquals(expected, next(325))
            newStore.markPopupShown(expected, now)
        }
        val restarted = AnnouncementStore(context, 325)
        assertNull(next(325, restarted))
        assertTrue(history.all { AnnouncementPolicy.matchesTarget(it, "stable", 325, null, now) })
    }

    private fun item(id: String, priority: Int) = AnnouncementItem(
        id = id, revision = 1, title = id, summary = "", kind = "notice",
        richContent = RichTextDoc(1, emptyList()), scope = "version_range", minVersionCode = 325,
        maxVersionCode = 325, priority = priority,
    )

    private fun feed(vararg items: AnnouncementItem) = AnnouncementFeed(
        schemaVersion = 1, appId = "io.github.huleixin.tingyu", channel = "public", feedRevision = 8,
        publishedAtEpochMs = now, expiresAtEpochMs = now + 10_000, items = items.toList(), keyId = "test", signature = "",
    )
}
