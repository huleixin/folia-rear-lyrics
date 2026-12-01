package io.github.huleixin.tingyu.chrome

// android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativePageDesign.kt
// Pinned to the pre-migration mobileRecommendations/mobileLibraryPage/mobileSettings CSS.
internal object NativePageDesign {
    val HomeInset=InterfaceDesign.PageInset.toFloat()
    // 资料库紧凑行（2026-11-06 列表优化）：66dp 行高 / 50dp 封面，标题 15sp、副标题 12sp 不变。
    const val DirectoryRow=68
    const val DirectoryArt=52
    const val LibraryFilter=40
    const val SearchField=InterfaceDesign.FieldHeight
    const val SearchFieldRadius=InterfaceDesign.FieldRadius
    const val SearchFieldIcon=20
    const val SearchFieldInset=14
    const val SearchFieldIconGap=10
    const val FilterPillHeight=36
    const val SettingsIcon=InterfaceDesign.Icon
    const val SettingsRowTextInset=59
    const val SettingsChevron=16
    const val LibraryToolbarIcon=20
    const val SettingsRowTitle=13
    const val SettingsGroupTitle=13
    fun heroWidth(viewport:Float,wide:Boolean,short:Boolean)=
        if(short)440f else (viewport*if(wide).46f else .73f).coerceAtMost(440f)
    fun heroHeight(width:Float,short:Boolean)=if(short)240f else width*6f/7f
    fun recentWidth(viewport:Float,wide:Boolean)=if(wide)150f else (viewport-HomeInset*2)*.29f
}
