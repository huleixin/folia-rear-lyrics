package io.github.huleixin.tingyu.update

import android.content.Context
import io.github.huleixin.tingyu.BuildConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

// android/app/src/main/java/io/github/huleixin/tingyu/update/AnnouncementManager.kt
// 运营公告状态机：协调冷启动/前台恢复/公告中心手动刷新、更新弹窗与播放器避让优先级门控及匿名统计上报。

class AnnouncementManager(
    context: Context,
    private val updateManager: UpdateManager,
    private val betaAuth: BetaAuthManager,
    private val api: AnnouncementApi = AnnouncementApi(),
    private val store: AnnouncementStore = AnnouncementStore(context),
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val _state = MutableStateFlow(AnnouncementUiState())
    val state: StateFlow<AnnouncementUiState> = _state.asStateFlow()

    private var refreshJob: Job? = null
    private var coldStartDone = false
    private var uiSuppressed = false
    private var inForeground = false
    private var latestVerifiedFeed: AnnouncementFeed? = null
    private var popupBatch: AnnouncementFeed? = null

    init {
        val ch = updateManager.state.value.channel
        val feedChannel = if (ch == "private_beta") "private_beta" else "public"
        store.loadCachedFeed(feedChannel)?.takeIf { it.expiresAtEpochMs > System.currentTimeMillis() }?.let { cached ->
            // Cached announcements remain readable. Automatic delivery after an upgrade starts with a fresh feed.
            if (store.verifiedForInstalledVersion(feedChannel)) latestVerifiedFeed = cached
            val betaId = betaAuth.getAuthorizationSnapshot()?.deviceId
            val visible = filterVisibleItems(cached.items, ch, betaId, System.currentTimeMillis())
            _state.update {
                it.copy(
                    items = visible,
                    unreadIds = visible.filter { item -> store.isUnread(item) }.map { item -> item.id }.toSet(),
                )
            }
        }
        scope.launch {
            updateManager.state.map(::updateBlocksPopups).distinctUntilChanged().collect { updateVisible ->
                if (!updateVisible) showNextPopup()
            }
        }
    }

    fun onAppColdStart() {
        if (coldStartDone) return
        coldStartDone = true
        scope.launch {
            delay(3_200L) // 错峰在首帧与更新检查之后执行
            refreshIfDue(manual = false)
        }
    }

    fun onAppForegroundResume() {
        inForeground = true
        val now = System.currentTimeMillis()
        if (now - store.getLastFetchAtMs() < AUTO_FETCH_INTERVAL_MS) {
            if (popupBatch == null && refreshJob?.isActive != true) {
                latestVerifiedFeed?.let { startPopupBatch(it, now) }
            } else {
                showNextPopup()
            }
        }
        refreshIfDue(manual = false)
    }

    fun onAppBackgroundPause() {
        inForeground = false
    }

    fun setUiSuppressed(suppressed: Boolean) {
        uiSuppressed = suppressed
        if (!suppressed) {
            showNextPopup()
        }
    }

    fun openCenter() {
        _state.update { it.copy(centerVisible = true) }
        refreshIfDue(manual = true)
    }

    fun closeCenter(resumePopups: Boolean = true) {
        if (!resumePopups) popupBatch = null
        _state.update { it.copy(centerVisible = false, selectedDetailItem = null) }
        if (resumePopups) showNextPopup()
    }

    fun selectDetail(item: AnnouncementItem) {
        store.markRead(item)
        _state.update { prev ->
            prev.copy(
                selectedDetailItem = item,
                unreadIds = prev.unreadIds - item.id,
            )
        }
        reportMetricAsync(item.id, "center_view")
    }

    fun closeDetail() {
        _state.update { it.copy(selectedDetailItem = null) }
    }

    fun dismissPopup(item: AnnouncementItem, advance: Boolean = true) {
        val current = _state.value.popupItem ?: return
        if (current.id != item.id || current.revision != item.revision) return
        if (!advance) popupBatch = null
        _state.update { it.copy(popupItem = null, unreadIds = it.unreadIds - current.id) }
        reportMetricAsync(current.id, "dismiss")
        if (advance) showNextPopup()
    }

    fun recordButtonClick(item: AnnouncementItem, isPrimary: Boolean) {
        reportMetricAsync(item.id, if (isPrimary) "primary_click" else "secondary_click")
    }

    fun refreshManual() {
        refreshIfDue(manual = true)
    }

    private fun refreshIfDue(manual: Boolean) {
        val now = System.currentTimeMillis()
        if (!manual && now - store.getLastFetchAtMs() < AUTO_FETCH_INTERVAL_MS) return
        if (refreshJob?.isActive == true) return
        if (!manual) {
            store.setLastFetchAtMs(now)
            popupBatch = null
        }

        refreshJob = scope.launch {
            _state.update { it.copy(loading = true) }
            val channel = updateManager.state.value.channel
            val betaSnapshot = betaAuth.getAuthorizationSnapshot(now)
            val isBeta = channel == "private_beta" && betaSnapshot != null

            val fetched: Pair<String, AnnouncementFeed>? = if (isBeta) {
                val res = betaAuth.fetchPrivateBetaAnnouncements()
                if (res.revoked) {
                    store.clearCachedBetaFeed()
                    latestVerifiedFeed = null
                    popupBatch = null
                    _state.update { it.copy(items = emptyList(), unreadIds = emptySet(), popupItem = null, selectedDetailItem = null) }
                }
                if (res.ok && res.feedRawJson.isNotBlank()) {
                    val v = AnnouncementPolicy.verifyFeed(res.feedRawJson)
                    if (v is AnnouncementPolicy.FeedVerifyResult.Valid && v.feed.channel == "private_beta"
                        && v.feed.expiresAtEpochMs > now && v.feed.feedRevision >= store.getHighestFeedRevision("private_beta")
                    ) {
                        _state.update { it.copy(activeNodeId = res.nodeId, activeNodeLabel = res.nodeLabel) }
                        res.nodeLabel to v.feed
                    } else null
                } else null
            } else {
                val minRev = store.getHighestFeedRevision("public")
                when (val res = api.fetchPublicFeed(minRev, now)) {
                    is AnnouncementApi.FeedFetchResult.Success -> {
                        _state.update { it.copy(activeNodeId = res.nodeId, activeNodeLabel = res.nodeLabel) }
                        res.nodeLabel to res.feed
                    }
                    is AnnouncementApi.FeedFetchResult.Failure -> {
                        _state.update { it.copy(statusMessage = "公告同步失败：${res.reason}") }
                        null
                    }
                }
            }

            if (fetched != null) {
                val (nodeLabel, feed) = fetched
                store.saveVerifiedFeed(feed.channel, feed)
                val visible = filterVisibleItems(feed.items, channel, betaSnapshot?.deviceId, now)
                latestVerifiedFeed = feed
                val unread = visible.filter { store.isUnread(it) }.map { it.id }.toSet()
                _state.update { previous ->
                    previous.copy(
                        loading = false,
                        activeNodeLabel = nodeLabel,
                        items = visible,
                        unreadIds = unread,
                        popupItem = previous.popupItem?.let { current -> visible.find { it.id == current.id } },
                        selectedDetailItem = previous.selectedDetailItem?.let { current -> visible.find { it.id == current.id } },
                        statusMessage = "已通过 $nodeLabel 同步",
                    )
                }
                if (manual) {
                    // Refresh may withdraw or replace an item, but it must not start another batch.
                    popupBatch = popupBatch?.takeIf { it.channel == feed.channel }?.let { batch ->
                        val ids = batch.items.map { it.id }.toSet()
                        feed.copy(items = visible.filter { it.id in ids })
                    }
                } else {
                    startPopupBatch(feed, System.currentTimeMillis())
                }
            } else {
                _state.update { it.copy(loading = false) }
            }
        }
    }

    internal fun startPopupBatch(feed: AnnouncementFeed, now: Long) {
        val channel = updateManager.state.value.channel
        val betaId = betaAuth.getAuthorizationSnapshot(now)?.deviceId
        popupBatch = feed.copy(items = filterVisibleItems(feed.items, channel, betaId, now))
        showNextPopup()
    }

    private fun showNextPopup() {
        val batch = popupBatch ?: return
        if (!canShowPopupNow()) return

        val now = System.currentTimeMillis()
        val channel = updateManager.state.value.channel
        val betaId = if (channel == "private_beta") betaAuth.getAuthorizationSnapshot(now)?.deviceId else null
        val expectedFeedChannel = if (channel == "private_beta") "private_beta" else "public"
        if (batch.expiresAtEpochMs <= now || batch.channel != expectedFeedChannel ||
            (channel == "private_beta" && betaId == null)
        ) {
            popupBatch = null
            return
        }

        val next = AnnouncementPolicy.selectPopupCandidate(
            items = batch.items,
            channel = channel,
            versionCode = BuildConfig.VERSION_CODE.toLong(),
            betaDeviceId = betaId,
            nowMs = now,
            deliveryFor = store::getDeliveryRecord,
            lastDonationShownAtMs = store.getLastDonationShownAtMs(),
        )
        if (next == null) {
            popupBatch = null
            return
        }
        store.markPopupShown(next, now)
        _state.update { it.copy(popupItem = next, unreadIds = it.unreadIds - next.id) }
        reportMetricAsync(next.id, "impression")
    }

    private fun updateBlocksPopups(state: UpdateUiState): Boolean =
        state.isForceUpdateActive || state.dialogVisible ||
            state.download.phase == DownloadPhase.DOWNLOADING || state.download.phase == DownloadPhase.VERIFYING

    private fun canShowPopupNow(): Boolean {
        val ui = _state.value
        return inForeground && !uiSuppressed && !updateBlocksPopups(updateManager.state.value) &&
            !ui.centerVisible && ui.popupItem == null
    }

    private fun filterVisibleItems(
        items: List<AnnouncementItem>,
        channel: String,
        betaDeviceId: String?,
        now: Long,
    ): List<AnnouncementItem> =
        items
            .filter { AnnouncementPolicy.matchesTarget(it, channel, BuildConfig.VERSION_CODE.toLong(), betaDeviceId, now) }
            .sortedWith(compareByDescending<AnnouncementItem> { it.priority }.thenByDescending { it.publishedAtEpochMs })

    private fun reportMetricAsync(announcementId: String, event: String) {
        val anonKey = store.getOrCreateAnonKey()
        scope.launch {
            api.reportMetric(announcementId, event, anonKey)
        }
    }

    companion object {
        private const val AUTO_FETCH_INTERVAL_MS = 15 * 60_000L
    }
}
