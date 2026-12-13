package io.github.huleixin.tingyu.chrome

// 本文件为听屿原创：底栏样式枚举、布局常量与旧偏好迁移。
// 作者 Kirito-Jun <https://github.com/Kirito-Jun>　原创声明见仓库根 AUTHORS.md。

import android.content.Context

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/GuiyuDock.kt
// 底栏样式：液态玻璃（原浮岛）/ HyperOS 悬浮 / HarmonyOS 悬浮。
// 旧的「归屿」一体式面板不再可选，历史偏好统一迁移到液态玻璃。
internal object ChromeDockStyle {
    /** 原「浮岛」：Kyant 液态玻璃胶囊。 */
    const val LIQUID_GLASS = "liquid_glass"
    /** HyperOS 4 悬浮胶囊：选中项用实心胶囊，内容色不换。 */
    const val HYPER_OS = "hyper_os"
    /** HarmonyOS 悬浮胶囊：选中项换成强调色，胶囊常驻折射。 */
    const val HARMONY_OS = "harmony_os"

    /** 旧值：只读兼容，写入时归一为液态玻璃。 */
    const val ISLAND = LIQUID_GLASS
    const val GUIYU = "guiyu"

    private const val PREFS = "tingyu_interface_appearance_v1"
    private const val KEY = "dock"

    fun resolve(value: String?): String = when (value) {
        HYPER_OS -> HYPER_OS
        HARMONY_OS -> HARMONY_OS
        else -> LIQUID_GLASS
    }

    fun style(context: Context): String =
        try { resolve(context.getSharedPreferences(PREFS, 0).getString(KEY, LIQUID_GLASS)) }
        catch (_: ClassCastException) { LIQUID_GLASS }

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
