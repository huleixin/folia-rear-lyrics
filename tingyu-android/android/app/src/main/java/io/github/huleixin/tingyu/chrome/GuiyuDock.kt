package io.github.huleixin.tingyu.chrome

import android.content.Context

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/GuiyuDock.kt
// Layout and floating material are orthogonal. Read the PR's single-field
// format before overwriting it, including installs that already chose Guiyu.
internal object ChromeDockStyle {
    const val ISLAND = "island"
    const val GUIYU = "guiyu"
    const val LIQUID_GLASS = "liquid_glass"
    const val HYPER_OS = "hyper_os"
    const val HARMONY_OS = "harmony_os"
    private const val PREFS = "tingyu_interface_appearance_v1"
    private const val KEY = "dock"
    private const val MATERIAL = "islandStyle"

    fun resolve(value: String?) = if (value == GUIYU) GUIYU else ISLAND
    fun isMaterial(value: String?) = value == HYPER_OS || value == HARMONY_OS || value == LIQUID_GLASS
    fun material(value: String?) = value?.takeIf(::isMaterial) ?: LIQUID_GLASS
    data class Selection(val layout: String, val floating: String)

    fun read(context: Context): Selection {
        val prefs = context.getSharedPreferences(PREFS, 0)
        fun string(key: String) = try { prefs.getString(key, null) } catch (_: ClassCastException) { null }
        val old = string(KEY)
        val layout = string("dockLayout")?.takeIf { it == ISLAND || it == GUIYU } ?: resolve(old)
        val explicit = string(MATERIAL)?.takeIf(::isMaterial)
        val floating = explicit ?: material(old)
        if (isMaterial(old) || prefs.contains("dockLayout") || old == "classic") {
            prefs.edit().putString(KEY, layout).putString(MATERIAL, floating).remove("dockLayout").apply()
        }
        return Selection(layout, floating)
    }

    fun style(context: Context) = read(context).layout
    fun save(context: Context, value: String) = update(context, resolve(value), null)
    fun update(context: Context, layout: String?, floating: String?): Selection {
        val current = read(context)
        val next = Selection(layout?.let(::resolve) ?: current.layout,
            floating?.takeIf(::isMaterial) ?: current.floating)
        if (current != next) {
            val edit = context.getSharedPreferences(PREFS, 0).edit()
            if (current.layout != next.layout) edit.putString(KEY, next.layout)
            if (current.floating != next.floating) edit.putString(MATERIAL, next.floating)
            edit.apply()
        }
        return next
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
