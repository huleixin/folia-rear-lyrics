package io.github.huleixin.tingyu.chrome

import android.app.Activity
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf

// NativeSettingsDestination.kt: native-only settings share the shell's existing route animation and safe geometry.
internal data class SettingsSafeInsets(val top:Float,val bottom:Float)
internal val LocalSettingsSafeInsets=staticCompositionLocalOf<SettingsSafeInsets?>{null}
internal val LocalOpenStagePro=staticCompositionLocalOf<(String)->Unit>{{ _ -> }}
internal val LocalOpenEntitlements=staticCompositionLocalOf<(String?, String?)->Unit>{{ _, _ -> }}
internal data class NativeSettingsDestination(val kind:String,val copyJson:String?=null){
    val key get()="settings:native:$kind"
    fun page(base:NativePage,width:Float,height:Float)=base.copy(id="settings",key=key,
        rect=ChromeRect(0f,0f,width,height,1f),viewport=width,document=null,home=false,subtitle=copyJson.orEmpty(),sections=emptyList(),bottomClearance=0f)
    companion object{
        private val kinds=setOf("desktop","bluetooth","coffee","group","licenses","announcements","discoveryCovers","usbAudio","customTheme","entitlements","stagePro")
        fun fromKey(key:String):String?=key.removePrefix("settings:native:").takeIf{key.startsWith("settings:native:")&&it in kinds}
        fun returning(from:String,to:String,back:Boolean)=when {
            fromKey(from)=="entitlements" && fromKey(to)=="stagePro" -> back
            fromKey(from)=="stagePro" && fromKey(to)=="entitlements" -> back
            fromKey(from)=="entitlements" && from!=to -> true
            fromKey(to)!=null -> false
            fromKey(from)!=null -> true
            else -> back
        }
    }
}
@Composable internal fun NativeSettingsContent(kind:String,activity:Activity,copyJson:String?,onCustomThemeSave:(ThemeSeed)->Unit={},onRearQualityAcquired:(()->Unit)?=null,onClose:()->Unit){
    when(kind){
        "desktop","bluetooth"->LyricsSettingsSheet(activity,mode=kind,requestBluetooth={
            if(android.os.Build.VERSION.SDK_INT>=31)activity.requestPermissions(arrayOf(android.Manifest.permission.BLUETOOTH_CONNECT),27073)
        },onClose=onClose)
        "licenses"->ThirdPartyLicensesPage(onClose)
        "discoveryCovers"->DiscoveryCoverSettingsPage(activity,onClose)
        "usbAudio"->UsbAudioSettingsPage(onClose)
        "customTheme"->CustomThemeEditor(onClose, onCustomThemeSave, copyJson)
        "stagePro" -> {
            val openEntitlements = LocalOpenEntitlements.current
            StageProSettingsPage(copyJson.orEmpty(), onClose, onEntitlements = { openEntitlements(null, null) })
        }
        "entitlements"->EntitlementsSettingsPage(onClose, onRearQualityAcquired, initialPurchaseId = copyJson?.takeIf(String::isNotBlank))
        else->SupportSheets(kind,copyJson,onClose)
    }
}
