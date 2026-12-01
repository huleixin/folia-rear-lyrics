package io.github.huleixin.tingyu.chrome

import android.content.Context

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/GuiyuDock.kt
// 「归屿」是本轮新增的第二套底栏：一体式面板、轻量磨砂、迷你播放器与导航融合。
// 「浮岛」仍走原来的 ChromeNavigation + ChromeMiniPlayer，不改任何视觉/交互。
internal object ChromeDockStyle {
    const val ISLAND = "island"
    const val GUIYU = "guiyu"
    private const val PREFS = "tingyu_interface_appearance_v1"
    private const val KEY = "dock"

    fun resolve(value: String?): String = if (value == GUIYU) GUIYU else ISLAND

    fun style(context: Context): String =
        try { resolve(context.getSharedPreferences(PREFS, 0).getString(KEY, ISLAND)) }
        catch (_: ClassCastException) { ISLAND }

    fun save(context: Context, value: String) {
        context.getSharedPreferences(PREFS, 0).edit().putString(KEY, resolve(value)).apply()
    }
}

internal object GuiyuDockLayout {
    const val SideMarginDp = 0f
    const val BottomGapDp = 0f
    const val ExpandedHeightDp = 110f
    const val CollapsedHeightDp = 56f
    const val PlayerHeightDp = 52f
    const val ProgressHeightDp = 2f
    const val NavHeightDp = 48f
    const val PlayerTopPaddingDp = 4f
    const val PlayerInsetDp = 12f
    const val NavBottomPaddingDp = 4f
    const val MiniOnlyHeightDp = 72f

    fun panelHeight(playerFraction: Float): Float =
        (CollapsedHeightDp + (ExpandedHeightDp - CollapsedHeightDp) * playerFraction.coerceIn(0f, 1f))

    fun dockRect(width: Float, height: Float, safeBottom: Float, playerFraction: Float): ChromeRect {
        val panelHeight = panelHeight(playerFraction)
        // 面板覆盖到屏幕物理底边，导航内容通过 safeBottom 内缩，避免系统手势区露出页面。
        val totalHeight = panelHeight + safeBottom + BottomGapDp
        return ChromeRect(
            left = SideMarginDp,
            top = height - totalHeight,
            width = (width - SideMarginDp * 2).coerceAtLeast(0f),
            height = totalHeight,
            alpha = 1f,
        )
    }

    fun playerRect(dock: ChromeRect, playerFraction: Float): ChromeRect {
        val available = (dock.height - PlayerTopPaddingDp - ProgressHeightDp - NavHeightDp - NavBottomPaddingDp)
            .coerceAtLeast(0f)
        return ChromeRect(
            left = dock.left + PlayerInsetDp,
            top = dock.top + PlayerTopPaddingDp,
            width = (dock.width - PlayerInsetDp * 2).coerceAtLeast(0f),
            height = minOf(PlayerHeightDp, available) * playerFraction.coerceIn(0f, 1f),
            alpha = 1f,
        )
    }

    /** 歌单详情页只保留迷你播放器：一块贴底、同材质的短面板，不铺设空导航位。 */
    fun miniOnlyRect(width: Float, height: Float, safeBottom: Float): ChromeRect {
        val totalHeight = MiniOnlyHeightDp + safeBottom + BottomGapDp
        return ChromeRect(
            left = SideMarginDp,
            top = height - totalHeight,
            width = (width - SideMarginDp * 2).coerceAtLeast(0f),
            height = totalHeight,
            alpha = 1f,
        )
    }

    fun miniOnlyPlayerRect(panel: ChromeRect): ChromeRect = ChromeRect(
        left = panel.left + PlayerInsetDp,
        top = panel.top + PlayerTopPaddingDp,
        width = (panel.width - PlayerInsetDp * 2).coerceAtLeast(0f),
        height = PlayerHeightDp,
        alpha = 1f,
    )

    fun navHeightDp(): Float = NavHeightDp

    fun progressTop(dock: ChromeRect): Float =
        dock.top + dock.height - NavHeightDp - NavBottomPaddingDp - ProgressHeightDp

    fun panelRect(width: Float, height: Float, safeBottom: Float, player: Float, nav: Float): ChromeRect {
        val collapsed = MiniOnlyHeightDp * player.coerceIn(0f, 1f)
        val panelHeight = collapsed + (panelHeight(player) - collapsed) * nav.coerceIn(0f, 1f)
        val totalHeight = panelHeight + safeBottom
        return ChromeRect(0f, height - totalHeight, width, totalHeight, 1f)
    }

    fun navigationRect(width: Float, height: Float, safeBottom: Float, nav: Float): ChromeRect {
        val band = NavHeightDp + NavBottomPaddingDp + safeBottom
        return ChromeRect(0f, height - band * nav.coerceIn(0f, 1f), width, band, 1f)
    }

    fun movingPlayerRect(panel: ChromeRect, player: Float): ChromeRect =
        miniOnlyPlayerRect(panel).copy(height = PlayerHeightDp * player.coerceIn(0f, 1f))
}
