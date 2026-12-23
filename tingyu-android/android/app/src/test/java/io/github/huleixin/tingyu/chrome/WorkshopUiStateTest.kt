package io.github.huleixin.tingyu.chrome

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[34])
class WorkshopUiStateTest {
    private val id="ext:cloudy.huanjing"
    private fun verdict(compatible:Boolean=true,installed:Boolean=true,use:Boolean=true,download:Boolean=false,reason:String="",downloadReason:String="")=JSONObject()
        .put("compatible",compatible).put("installed",installed).put("canUse",use).put("canDownload",download)
        .put("reason",reason.takeIf{it.isNotBlank()} ?: JSONObject.NULL).put("downloadReason",downloadReason.takeIf{it.isNotBlank()}?:JSONObject.NULL)
    private fun row(front:JSONObject,rear:JSONObject,version:Int=2,update:Boolean=false)=JSONObject().put("manifest",JSONObject().put("id",id).put("versionCode",version))
        .put("availability",JSONObject().put("front",front).put("rear",rear)).put("updateAvailable",update)
    private fun record(local:JSONObject?,listing:JSONObject?,screen:String="front",active:String="",activeVersion:Int=0,task:JSONObject?=null,network:String="network_error",mode:String="lsp")=WorkshopUiRecord(id,local,listing,task,screen,active,activeVersion,true,JSONObject().put("mode",mode).put("reason",if(mode=="lsp")"lsp_transport_unavailable" else "theme_transport_unavailable"),network)
    private val rear=verdict(false,true,false,false,"rear_mode_unsupported","rear_mode_unsupported")
    @Test fun installedFrontRemainsUsableWhenRearUnsupportedAndCatalogueOffline(){
        val local=row(verdict(downloadReason="catalog_expired"),rear)
        val r=record(local,null)
        assertEquals("已安装",r.cardStatus());assertEquals("使用此舞台",r.primary().label);assertTrue(r.primary().enabled)
        assertEquals("支持",r.compatibility("front"));assertEquals("LSP 模式未接入",r.compatibility("rear"))
        val rearEntry=record(local,null,"rear")
        assertEquals("已安装 · LSP 模式未接入",rearEntry.cardStatus());assertFalse(rearEntry.primary().enabled)
    }
    @Test fun activeOldVersionKeepsLocalUseAndExplicitUpdateUsesListingVerdict(){
        val local=row(verdict(downloadReason="not_listed"),rear,1,true)
        val current=row(verdict(installed=false,use=false,download=true,reason="not_installed"),rear,2)
        val r=record(local,current,active=id,activeVersion=1,network="reachable")
        assertEquals(1,r.localVersion);assertEquals(2,r.listingVersion);assertTrue(r.selected)
        assertEquals("已安装 · 可更新",r.cardStatus());assertEquals("更新舞台",r.primary().label)
        assertEquals("install",r.primary().operation);assertTrue(r.primary().enabled)
    }
    @Test fun oldLspPackageOffersVerifiedNewVersionInsteadOfUnsupportedStatus(){
        val old=row(verdict(),rear,1,true).also{it.getJSONObject("manifest").put("versionName","1.0.0")}
        val newer=row(verdict(),verdict(installed=false,use=false,download=true,reason="not_installed"),2)
            .also{it.getJSONObject("manifest").put("versionName","1.0.1")}
        val r=record(old,newer,"rear")
        assertFalse(r.use.canUse);assertTrue(r.updateAvailable)
        assertEquals("已安装 · 可更新",r.cardStatus())
        assertEquals("1.0.0 → 1.0.1",r.cardVersionLabel())
        assertEquals("install",r.primary().operation)
        val denied=r.copy(listing=row(verdict(),verdict(installed=false,use=false,download=false,reason="not_entitled",downloadReason="not_entitled"),2))
        assertEquals("1.0.0",denied.cardVersionLabel())
        assertEquals("已安装 · LSP 模式未接入",denied.cardStatus())
        assertFalse(denied.primary().enabled)
    }
    @Test fun uninstalledDownloadAndExpiredRightsAreDistinct(){
        val available=row(verdict(installed=false,use=false,download=true,reason="not_installed"),rear)
        assertEquals("下载",record(null,available).cardStatus())
        assertEquals("install",record(null,available).primary().operation)
        val blocked=row(verdict(use=false,reason="not_entitled",downloadReason="not_entitled"),rear)
        val r=record(blocked,null)
        assertEquals("已安装 · 需要听屿 Pro",r.cardStatus());assertEquals("entitlements",r.primary().operation)
        val revoked=row(verdict(use=false,reason="revoked",downloadReason="revoked"),rear)
        assertEquals("已安装 · 已撤回",record(revoked,null).cardStatus());assertFalse(record(revoked,null).primary().enabled)
    }
    @Test fun themeRequiresActualCompatiblePackageBeforeShowingRearSelection(){
        val local=row(verdict(),rear)
        val pending=record(local,null,"rear",mode="theme")
        assertEquals("主题包未连接或不支持",pending.compatibility("rear"));assertFalse(pending.primary().enabled)
        val ready=record(row(verdict(),verdict()),null,"rear",mode="theme")
        assertEquals("支持",ready.compatibility("rear"));assertTrue(ready.primary().enabled)
    }
    @Test fun normalLspSelectionUsesCanonicalVerdictAndFixedDefaultsOnly(){
        val ready=JSONObject().put("mode","lsp").put("supported",true).put("fixedDefaultOnly",true).put("reason","lsp_fixed_renderer")
        val local=row(verdict(),verdict())
        val normal=record(local,null,"rear").copy(rearCapability=ready)
        assertEquals("支持（固定效果）",normal.compatibility("rear"))
        assertTrue(normal.primary().enabled);assertEquals("select",normal.primary().operation)
        assertFalse(normal.parametersAvailable)
        assertTrue(normal.copy(activeId=id,activeVersion=2).selected)
        assertEquals("正在使用",normal.copy(activeId=id,activeVersion=2).primary().label)
        assertTrue(normal.copy(screen="front").parametersAvailable)
        val blocked=normal.copy(exactLocal=row(verdict(),rear))
        assertFalse(blocked.primary().enabled)
        assertEquals("已安装 · 此资源版本暂不支持 LSP",blocked.cardStatus())
        for((reason,label) in listOf("lsp_transport_unavailable" to "LSP 背屏未连接","lsp_native_owner_unavailable" to "等待原生播放","lsp_rear_disabled" to "背屏歌词未开启")){
            val unavailable=blocked.copy(rearCapability=JSONObject(ready.toString()).put("supported",false).put("reason",reason))
            assertEquals("已安装 · "+label,unavailable.cardStatus())
            assertFalse(unavailable.primary().enabled)
            assertFalse(unavailable.parametersAvailable)
            assertTrue(unavailable.copy(screen="front").primary().enabled)
        }
        assertFalse(normal.copy(selectAllowed=false).primary().enabled)
    }
    @Test fun directoryFailureNeverClearsLocalAndMissingNativeVerdictFailsClosed(){
        val local=row(verdict(),rear)
        val task=JSONObject().put("phase","failed").put("errorCode","download_io")
        assertEquals("已安装",record(local,null,task=task).cardStatus())
        val bad=record(JSONObject().put("manifest",JSONObject().put("versionCode",2)),null)
        assertFalse(bad.primary().enabled);assertEquals("已安装 · 状态待确认",bad.cardStatus())
    }
}
