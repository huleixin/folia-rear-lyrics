package io.github.huleixin.tingyu.workshop

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

/** Signed installed ABI2 resources remain local through network, directory TTL and beta download eligibility failure. */
class WorkshopAvailabilityRegressionTest {
    private val f=WorkshopAbi2Fixtures
    private val id=WORKSHOP_SCENE_ID
    private val stage="""{"renderer":"scene-shift-v1"}""".toByteArray()
    private fun manifest(access:String="free")=f.geometryManifest(stage).put("id",id).put("schemaVersion",2).put("hostApi",2).put("entryType","declarative-v2").put("minAppVersionCode",584).put("license","AGPL-3.0").put("access",access).put("settings",JSONArray("""[{"id":"transparentBackground","type":"bool","default":false},{"id":"sceneSet","type":"enum","values":["auto","note","strands","clip","cycle"],"default":"auto"},{"id":"transitions","type":"enum","values":["auto","wipe","pull","blinds","glitch","off"],"default":"auto"},{"id":"intensity","type":"enum","values":["calm","normal","chaotic"],"default":"normal"},{"id":"scrollSpeed","type":"number","min":0,"max":200,"step":5,"default":100},{"id":"countdown","type":"bool","default":true},{"id":"lyricScale","type":"number","min":75,"max":130,"step":5,"default":100},{"id":"showImpression","type":"bool","default":true},{"id":"showMarks","type":"bool","default":true},{"id":"showFolio","type":"bool","default":true},{"id":"showDecor","type":"bool","default":true},{"id":"showGrain","type":"bool","default":true},{"id":"showLight","type":"bool","default":true},{"id":"accentColor","type":"color","default":"#c7362f"}]"""))
    @Test fun expiredFailedCatalogDoesNotBlockInstalledFrontOrParametersAndRestart(){
        val m=manifest();val bytes=f.zip("manifest.json" to m.toString().toByteArray(),"stage.json" to stage);val e=f.entry(m,bytes)
        var envelope=f.envelope(1,e);var now=f.now;var online=true;var rear=false;var calls=0;var gate:String?=null
        val p=WorkshopAbi2Fixtures.Mem()
        val t=object:WorkshopTransport{
            override fun getCatalog(canceled:()->Boolean):ByteArray{calls++;if(!online)throw WorkshopException("network_dns");return envelope}
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit):ByteArray{calls++;if(!online)throw WorkshopException("network_dns");return bytes}
            override fun catalogAccessBlockReason()=gate
        }
        fun repo()=WorkshopRepository(f.policy(),t,p,f.b64,{false},{now},setOf("front","rear"),targetAllowed={it!="rear"||rear})
        var r=repo();r.refresh();r.install(id);assertTrue(r.select("front",id))
        fun row(which:String)=r.snapshot().getJSONArray(which).getJSONObject(0)
        fun target(which:String,target:String)=row(which).getJSONObject("availability").getJSONObject(target)
        assertTrue(target("catalogEntries","front").getBoolean("canUse"));assertTrue(target("installed","front").getBoolean("canUse"))
        assertEquals("rear_mode_unsupported",target("installed","rear").getString("reason"));assertFalse(target("installed","rear").getBoolean("compatible"))
        now+=11000;online=false;r.refresh();assertEquals("network_error",r.snapshot().getString("catalogNetworkStatus"));assertFalse(r.snapshot().getBoolean("catalogFresh"))
        assertTrue(row("catalogEntries").getBoolean("available"));assertTrue(target("installed","front").getBoolean("canUse"));assertEquals("catalog_expired",target("catalogEntries","front").getString("downloadReason"));assertFalse(target("catalogEntries","front").getBoolean("canDownload"))
        gate="beta_authorization_required";assertTrue(target("installed","front").getBoolean("canUse"));assertEquals("beta_authorization_required",target("installed","front").getString("downloadReason"))
        val before=calls;repeat(10){assertNotNull(r.cachedStage("front"));assertNotNull(r.activeStage("front"))};assertTrue(r.parameter("front",id,"scrollSpeed",125));assertEquals(before,calls)
        r=repo()
        val restored=r.snapshot()
        assertEquals(id,restored.getString("frontRequested"))
        val descriptor=restored.getJSONObject("frontActive")
        assertEquals(restored.getLong("generation"),descriptor.getLong("generation"))
        assertEquals(125,descriptor.getJSONObject("parameters").getInt("scrollSpeed"))
        r.initialize();assertNotNull(r.cachedStage("front"));assertEquals(125,r.activeStage("front")!!.getJSONObject("parameters").getInt("scrollSpeed"));assertEquals(before,calls)
        rear=true;r.capabilityChanged();assertTrue(r.select("rear",id));assertTrue(target("installed","rear").getBoolean("canUse"));assertEquals(before,calls)
        gate=null;online=true;now=f.now;envelope=f.envelope(2,e,revoked=true);r.refresh();assertFalse(target("installed","front").getBoolean("canUse"));assertEquals("revoked",target("installed","front").getString("reason"));assertNull(r.cachedStage("front"));assertNull(r.cachedStage("rear"));assertTrue(r.snapshot().isNull("frontActive"))
    }
    @Test fun notInstalledAndProAccessAreDistinctFromCompatibility(){
        val m=manifest("pro");val bytes=f.zip("manifest.json" to m.toString().toByteArray(),"stage.json" to stage);val e=f.entry(m,bytes);var entitled=true;var remoteProDenied=false
        val t=object:WorkshopTransport{
            override fun getCatalog(canceled:()->Boolean)=f.envelope(1,e)
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=bytes
            override fun packageAccessBlockReason(entry:WorkshopEntry)=if(remoteProDenied)"download_authorization_unavailable" else null
        }
        val r=WorkshopRepository(f.policy(),t,WorkshopAbi2Fixtures.Mem(),f.b64,{entitled},{f.now},setOf("front","rear"))
        fun a()=r.snapshot().getJSONArray("catalogEntries").getJSONObject(0).getJSONObject("availability").getJSONObject("front")
        r.refresh();assertTrue(a().getBoolean("compatible"));assertFalse(a().getBoolean("installed"));assertEquals("not_installed",a().getString("reason"));assertTrue(a().getBoolean("canDownload"))
        remoteProDenied=true;assertFalse(a().getBoolean("canDownload"));assertEquals("download_authorization_unavailable",a().getString("downloadReason"));remoteProDenied=false
        r.install(id);assertTrue(r.select("front",id));assertTrue(a().getBoolean("canUse"));entitled=false;r.entitlementChanged();assertTrue(a().getBoolean("installed"));assertEquals("not_entitled",a().getString("reason"));assertNull(r.cachedStage("front"))
    }
    @Test fun failedRendererCannotClearNewerManualOrSongSelection(){
        val m=manifest();val bytes=f.zip("manifest.json" to m.toString().toByteArray(),"stage.json" to stage);val e=f.entry(m,bytes)
        val t=object:WorkshopTransport{override fun getCatalog(canceled:()->Boolean)=f.envelope(1,e);override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=bytes}
        var identity=WorkshopTrackIdentity("song-a","session","epoch-a")
        val r=WorkshopRepository(f.policy(),t,WorkshopAbi2Fixtures.Mem(),f.b64,{false},{f.now},setOf("front","rear"),currentIdentity={identity})
        fun generation()=r.snapshot().getLong("generation")
        r.refresh();r.install(id);assertTrue(r.select("front",id));val old=generation()
        assertTrue(r.parameter("front",id,"scrollSpeed",125));assertFalse(r.clearFailedStage("front",id,1,old,"manual",null));assertNotNull(r.cachedStage("front"))
        assertTrue(r.clearFailedStage("front",id,1,generation(),"manual",null));assertNull(r.cachedStage("front"));assertTrue(r.select("front",id));assertEquals(125,r.activeStage("front")!!.getJSONObject("parameters").getInt("scrollSpeed"))
        identity=WorkshopTrackIdentity("song-b","session","epoch-b");assertTrue(r.selectForSong("front",id,identity,generation()));val songGen=generation()
        assertFalse(r.clearFailedStage("front",id,1,songGen,"song",WorkshopTrackIdentity("old","session","old")))
        assertTrue(r.clearFailedStage("front",id,1,songGen,"song",identity));assertNull(r.cachedStage("front"))
        identity=WorkshopTrackIdentity("song-c","session","epoch-c");assertTrue(r.selectForSong("front",id,identity,generation(),5L));val directorGen=generation()
        assertFalse(r.clearFailedStage("front",id,1,directorGen,"song",identity));assertNotNull(r.cachedStage("front"))
        assertTrue(r.select("front",id));assertFalse(r.clearFailedStage("front",id,1,directorGen,"song",identity));assertNotNull(r.cachedStage("front"))
    }
}
