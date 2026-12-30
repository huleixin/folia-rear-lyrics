package io.github.huleixin.tingyu.update

/** Real transport IDs differ between full APK and difference, but selected route roles must survive fallback. */
internal object UpdateDownloadPresentation {
    private enum class Route { CNB, MAIN, BACKUP }
    private fun route(id: String): Route? = when (id) {
        "cnb-primary", "cnb-beta-primary", "cnb-beta-delta-primary", "cnb-delta-primary" -> Route.CNB
        "beta-r2-primary", "beta-delta-primary", "stable-delta-r2" -> Route.MAIN
        "beta-r2-backup", "beta-delta-backup", "stable-delta-r2-backup", "github-backup" -> Route.BACKUP
        else -> null
    }

    fun shortLabel(mirror: DownloadMirror): String = when (mirror.id) {
        "github-backup" -> "GitHub 备用"
        "cnb-beta-primary", "cnb-beta-delta-primary" -> if(mirror.encoding=="aes-256-ctr") "CNB 加速" else mirror.label
        "cnb-primary", "cnb-delta-primary" -> "CNB 主节点"
        "beta-r2-primary", "beta-delta-primary", "stable-delta-r2" -> "主节点"
        "beta-r2-backup", "beta-delta-backup", "stable-delta-r2-backup" -> "备用节点"
        else -> mirror.label
    }

    /** An exact actual node ID wins; only documented role aliases are translated between transports. */
    fun ordered(mirrors: List<DownloadMirror>, preferredId: String): List<DownloadMirror> {
        val sorted=mirrors.sortedBy { it.priority }
        val exact=sorted.firstOrNull { it.id==preferredId }
        val role=route(preferredId)
        val preferred=exact ?: role?.let { chosen -> sorted.firstOrNull { route(it.id)==chosen } }
        return if(preferred==null) sorted else listOf(preferred)+sorted.filter { it.id!=preferred.id }
    }

    private fun useDelta(download: DownloadSnapshot, candidate: ApkDelta?): Boolean = when(download.phase) {
        DownloadPhase.DOWNLOADING -> download.isDelta || (download.totalBytes<=0 && candidate!=null)
        DownloadPhase.VERIFYING, DownloadPhase.READY_TO_INSTALL, DownloadPhase.AWAITING_INSTALL_PERMISSION -> download.isDelta
        else -> candidate!=null
    }

    fun activeCandidate(manifest: UpdateManifest, currentVersionCode: Long, download: DownloadSnapshot,
                        verified: ApkDelta?): ApkDelta? {
        // A valid estimate is only applicable to the same signed patch. The newest mirror descriptors
        // are used, while refreshed tickets do not change the installed-base proof itself.
        val matched=verified?.let { v -> manifest.deltaPackages.firstOrNull {
            it.baseVersionCode==currentVersionCode && it.baseSha256==v.baseSha256 && it.baseSizeBytes==v.baseSizeBytes &&
                it.patchSha256==v.patchSha256 && it.patchSizeBytes==v.patchSizeBytes } }
        if(matched!=null)return matched
        // An active delta progress snapshot is already proof that the downloader selected a real
        // descriptor. A live policy refresh may have replaced the UI estimate before progress arrives.
        return if(download.isDelta && download.totalBytes>0L) manifest.deltaPackages.singleOrNull {
            it.baseVersionCode==currentVersionCode && it.patchSizeBytes==download.totalBytes
        } else null
    }

    fun mirrors(manifest: UpdateManifest, download: DownloadSnapshot, candidate: ApkDelta?): List<DownloadMirror> =
        if(useDelta(download,candidate)) candidate?.mirrors?.takeIf { it.isNotEmpty() } ?: manifest.downloadUrls
        else manifest.downloadUrls

    fun sizeLabel(manifest: UpdateManifest, download: DownloadSnapshot, candidate: ApkDelta?): String? {
        val delta=useDelta(download,candidate)
        val bytes=if(delta) (if(download.isDelta) download.totalBytes.takeIf { it>0 } else null)
            ?: candidate?.patchSizeBytes ?: return null else manifest.apkSizeBytes
        if(bytes<=0) return null
        return if(delta) "增量更新 · ${UpdateManager.formatSizeMb(bytes)}" else "完整包 · ${UpdateManager.formatSizeMb(bytes)}"
    }
}
