package io.github.huleixin.tingyu.update

import android.content.Context
import android.content.SharedPreferences
import io.github.huleixin.tingyu.BuildConfig
import java.util.UUID

// android/app/src/main/java/io/github/huleixin/tingyu/update/AnnouncementStore.kt
// 运营公告本地持久化：Feed 防回滚版本号、已读/已弹窗记录、全局捐赠冷却时间与匿名统计去重键。

class AnnouncementStore(context: Context, private val installedVersionCode: Int = BuildConfig.VERSION_CODE) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun getOrCreateAnonKey(): String {
        val existing = prefs.getString(KEY_ANON_KEY, null)?.trim().orEmpty()
        if (existing.isNotEmpty()) return existing
        val generated = UUID.randomUUID().toString()
        prefs.edit().putString(KEY_ANON_KEY, generated).apply()
        return generated
    }

    fun getHighestFeedRevision(channel: String): Long =
        prefs.getLong("feed_rev_$channel", 0L)

    fun verifiedForInstalledVersion(channel: String): Boolean =
        prefs.getInt("feed_app_version_$channel", 0) == installedVersionCode

    fun saveVerifiedFeed(channel: String, feed: AnnouncementFeed) {
        val prev = getHighestFeedRevision(channel)
        prefs.edit()
            .putString("feed_json_$channel", feed.rawJson)
            .putLong("feed_rev_$channel", maxOf(prev, feed.feedRevision))
            .putInt("feed_app_version_$channel", installedVersionCode)
            .apply()
    }

    fun clearCachedBetaFeed() {
        prefs.edit().remove("feed_json_private_beta").remove("feed_app_version_private_beta").apply()
    }

    fun loadCachedFeed(channel: String): AnnouncementFeed? {
        val raw = prefs.getString("feed_json_$channel", null)?.trim().orEmpty()
        if (raw.isEmpty()) return null
        return (AnnouncementPolicy.verifyFeed(raw) as? AnnouncementPolicy.FeedVerifyResult.Valid)?.feed
    }

    fun getDeliveryRecord(announcementId: String): AnnouncementPolicy.DeliveryRecord =
        AnnouncementPolicy.DeliveryRecord(
            seenRevision = prefs.getInt("ann_rev_$announcementId", 0),
            lastShownAtMs = prefs.getLong("ann_shown_$announcementId", 0L),
        )

    fun markPopupShown(item: AnnouncementItem, nowMs: Long = System.currentTimeMillis()) {
        val ed = prefs.edit()
            .putInt("ann_rev_${item.id}", item.revision)
            .putLong("ann_shown_${item.id}", nowMs)
            .putInt("ann_read_${item.id}", item.revision)
        if (item.kind == "donation") {
            ed.putLong(KEY_LAST_DONATION_SHOWN_AT, nowMs)
        }
        ed.apply()
    }

    fun markRead(item: AnnouncementItem) {
        prefs.edit().putInt("ann_read_${item.id}", item.revision).apply()
    }

    fun isUnread(item: AnnouncementItem): Boolean =
        prefs.getInt("ann_read_${item.id}", 0) < item.revision

    fun getLastDonationShownAtMs(): Long =
        prefs.getLong(KEY_LAST_DONATION_SHOWN_AT, 0L)

    // The old install's polling interval must not defer the first fetch after an upgrade.
    fun getLastFetchAtMs(): Long = if (prefs.getInt(KEY_LAST_FETCH_APP_VERSION, 0) == installedVersionCode) {
        prefs.getLong(KEY_LAST_FETCH_AT, 0L)
    } else 0L

    fun setLastFetchAtMs(atMs: Long) {
        prefs.edit().putLong(KEY_LAST_FETCH_AT, atMs).putInt(KEY_LAST_FETCH_APP_VERSION, installedVersionCode).apply()
    }

    companion object {
        private const val PREFS_NAME = "tingyu_announcements_v1"
        private const val KEY_ANON_KEY = "ann_anon_key"
        private const val KEY_LAST_DONATION_SHOWN_AT = "last_donation_shown_at"
        private const val KEY_LAST_FETCH_AT = "last_fetch_at"
        private const val KEY_LAST_FETCH_APP_VERSION = "last_fetch_app_version"
    }
}
