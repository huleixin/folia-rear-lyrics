package io.github.huleixin.tingyu.chrome

import org.json.JSONObject

/** One projection of the native signed registry's per-target verdict. Neither screen mode nor
 * directory network status is an independent authorization/availability decision in Compose. */
internal data class WorkshopUiVerdict(val compatible:Boolean,val installed:Boolean,val canUse:Boolean,val canDownload:Boolean,val reason:String,val downloadReason:String) {
    companion object {
        fun read(row:JSONObject?,target:String):WorkshopUiVerdict {
            val v=row?.optJSONObject("availability")?.optJSONObject(target)
            return if(v==null) WorkshopUiVerdict(false,false,false,false,"state_unknown","state_unknown") else WorkshopUiVerdict(
                v.optBoolean("compatible"),v.optBoolean("installed"),v.optBoolean("canUse"),v.optBoolean("canDownload"),
                if(v.isNull("reason")) "" else v.optString("reason"),if(v.isNull("downloadReason")) "" else v.optString("downloadReason"))
        }
    }
}
internal data class WorkshopUiRecord(
    val id:String,val exactLocal:JSONObject?,val listing:JSONObject?,val task:JSONObject?,val screen:String,val activeId:String,val activeVersion:Int,
    val selectAllowed:Boolean,val rearCapability:JSONObject?,val catalogNetworkStatus:String,
) {
    val row:JSONObject? get()=exactLocal?:listing
    val localManifest:JSONObject? get()=exactLocal?.optJSONObject("manifest")?:exactLocal
    val entryManifest:JSONObject? get()=listing?.optJSONObject("manifest")?:listing
    val localVersion:Int get()=localManifest?.optInt("versionCode")?:0
    val listingVersion:Int get()=entryManifest?.optInt("versionCode")?:0
    val use:WorkshopUiVerdict get()=WorkshopUiVerdict.read(exactLocal?:listing,screen)
    val download:WorkshopUiVerdict get()=WorkshopUiVerdict.read(listing,screen)
    val installed:Boolean get()=exactLocal!=null
    /** Native reports the fixed-default-only transport, never infer support from the mode name. */
    val fixedRearRenderer:Boolean get()=rearCapability?.optBoolean("fixedDefaultOnly")==true
    val parametersAvailable:Boolean get()=!(screen=="rear"&&fixedRearRenderer)
    val selected:Boolean get()=installed&&activeId==id&&activeVersion==localVersion&&use.canUse
    val updateAvailable:Boolean get()=installed&&listingVersion>localVersion&&exactLocal?.optBoolean("updateAvailable")==true
    val phase:String get()=task?.optString("phase").orEmpty()
    val processing:Boolean get()=phase in setOf("downloading","verifying")
    val progress:Int? get() {val total=task?.optLong("total")?:0L;val transferred=task?.optLong("transferred")?:0L;return if(total>0) (transferred.toDouble()*100/total).toInt().coerceIn(0,100) else null}
    fun compatibility(target:String):String {val v=WorkshopUiVerdict.read(row,target);return if(v.compatible) {if(target=="rear"&&fixedRearRenderer) "支持（固定效果）" else "支持"} else reasonLabel(v.reason,target,rearCapability)}
    /** A newer listing is not installed. Display both actual versions only when the update is available. */
    fun cardVersionLabel():String {
        fun label(manifest:JSONObject?,code:Int)=manifest?.optString("versionName")?.takeIf{it.isNotBlank()}?:code.takeIf{it>0}?.toString().orEmpty()
        val current=if(installed)label(localManifest,localVersion) else label(entryManifest,listingVersion)
        return if(updateAvailable&&download.canDownload) "$current → ${label(entryManifest,listingVersion)}" else current
    }
    fun cardStatus():String {
        if(processing)return when(phase){"downloading"->"下载中${progress?.let{" $it%"}.orEmpty()}";else->"校验中"}
        if(installed){
            if(updateAvailable&&download.canDownload)return "已安装 · 可更新"
            if(!use.canUse)return "已安装 · "+reasonLabel(use.reason,screen,rearCapability)
            return if(selected) "当前使用" else "已安装"
        }
        if(phase=="failed")return "下载失败"
        if(phase=="canceled")return "已取消"
        if(download.canDownload)return "下载"
        return reasonLabel(download.downloadReason.ifBlank{use.reason},screen,rearCapability)
    }
    fun primary():WorkshopUiAction = when {
        processing&&phase=="downloading" -> WorkshopUiAction("取消下载","cancel",true)
        processing -> WorkshopUiAction("安装校验中","",false)
        !installed&&download.canDownload -> WorkshopUiAction(if(phase=="failed")"重试下载" else "下载","install",true)
        !installed&&download.downloadReason=="entitlement_pending" -> WorkshopUiAction("刷新权益","refresh",true)
        !installed&&download.downloadReason=="not_entitled" -> WorkshopUiAction("查看听屿 Pro","entitlements",true)
        !installed&&download.downloadReason in setOf("catalog_required","catalog_expired","catalog_not_configured","not_listed") -> WorkshopUiAction("刷新舞台目录","refresh",download.downloadReason!="catalog_not_configured")
        !installed -> WorkshopUiAction(reasonLabel(download.downloadReason.ifBlank{use.reason},screen,rearCapability),"",false)
        updateAvailable&&download.canDownload -> WorkshopUiAction("更新舞台","install",true)
        selected -> WorkshopUiAction("正在使用","",false)
        use.canUse -> WorkshopUiAction("使用此舞台","select",selectAllowed)
        use.reason=="entitlement_pending" -> WorkshopUiAction("刷新权益","refresh",true)
        use.reason=="not_entitled" -> WorkshopUiAction("查看听屿 Pro","entitlements",true)
        else -> WorkshopUiAction(reasonLabel(use.reason,screen,rearCapability),"",false)
    }
    fun rearModeLabel():String = when(rearCapability?.optString("mode")){
        "shizuku"->"Shizuku 模式";"lsp"->"LSP 模式";"theme"->"主题模式";else->"当前背屏模式"
    }
    companion object {
        fun reasonLabel(reason:String,target:String,rear:JSONObject?):String=when(reason){
            "target_not_declared"->if(target=="rear")"未声明背屏支持" else "未声明正屏支持"
            "host_incompatible"->"版本不兼容"
            "resource_invalid","integrity_error"->"资源校验失败"
            "rear_mode_unsupported"->when(rear?.optString("reason")){
                "lsp_transport_unavailable"->if(rear.optBoolean("fixedDefaultOnly"))"LSP 背屏未连接" else "LSP 模式未接入"
                "lsp_native_owner_unavailable"->"等待原生播放"
                "lsp_rear_disabled"->"背屏歌词未开启"
                "lsp_fixed_renderer"->"此资源版本暂不支持 LSP"
                "theme_transport_unavailable"->"主题包未连接或不支持";"mode_changing"->"背屏模式切换中"
                else->when(rear?.optString("mode")){"lsp"->"LSP 模式未接入";"theme"->"主题包未连接或不支持";else->"背屏模式未接入"}
            }
            "revoked"->"已撤回"
            "entitlement_pending"->"权益待确认"
            "not_entitled"->"需要听屿 Pro"
            "not_installed"->"未安装"
            "catalog_required","catalog_expired"->"目录待刷新"
            "catalog_not_configured"->"目录尚未开放"
            "not_listed"->"已不在目录中"
            "rollback","version_conflict"->"版本冲突"
            "state_unknown",""->"状态待确认"
            else->"暂不可用"
        }
    }
}
internal data class WorkshopUiAction(val label:String,val operation:String,val enabled:Boolean)
