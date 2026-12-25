package io.github.huleixin.tingyu.workshop

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.security.Signature

/** Real signed, hash-checked data-only package, synthetic trust key and no external requests. */
class WorkshopStableV2MigrationTest {
    @Test fun legacyVerifiedV2SelectionSurvivesOfflineMigrationWithoutCatalogueRollbackOrRedownload() {
        val f=WorkshopAbi2Fixtures;val id="ext:tingyu.hz52";val oldPath="https://fixture.invalid/preview/packages/$id/2";val newPath="https://fixture.invalid/stable-v2/packages/$id/2"
        val stage="""{"renderer":"hz52-canvas-v1"}""".toByteArray()
        fun number(id:String,min:Double,max:Double,step:Double,default:Double)=JSONObject().put("id",id).put("type","number").put("min",min).put("max",max).put("step",step).put("default",default)
        val settings=JSONArray().put(JSONObject().put("id","transparentBackground").put("type","bool").put("default",false))
            .put(number("reach",0.4,2.0,0.05,1.0)).put(number("beatSensitivity",0.4,2.5,0.05,1.0)).put(number("sensitivity",0.2,3.0,0.05,1.0)).put(number("opacity",0.1,1.0,0.05,0.8)).put(number("fontScale",0.6,1.6,0.05,1.0))
        val manifest=f.geometryManifest(stage).put("id",id).put("schemaVersion",2).put("hostApi",2).put("entryType","declarative-v2").put("minAppVersionCode",602).put("versionCode",2).put("versionName","1.0.1").put("access","pro").put("license","AGPL-3.0").put("settings",settings)
        val zip=f.zip("manifest.json" to manifest.toString().toByteArray(),"stage.json" to stage)
        fun envelope(seq:Long,url:String,revoked:Boolean=false):ByteArray {
            val payload=JSONObject().put("schemaVersion",1).put("sequence",seq).put("issuedAt",f.now).put("expiresAt",f.now+10000).put("channel","stable").put("entries",JSONArray().put(f.entry(manifest,zip).put("downloadUrl",url))).put("revoked",JSONArray().also{if(revoked)it.put(JSONObject().put("id",id).put("versionCode",2))}).toString().toByteArray()
            return JSONObject().put("payload",f.b64.encode(payload)).put("signature",f.b64.encode(Signature.getInstance("SHA256withECDSA").run{initSign(f.keys.private);update(payload);sign()})).toString().toByteArray()
        }
        val legacyPolicy=WorkshopPolicy(607,"stable",f.b64.encode(f.keys.public.encoded),f.b64,{it==oldPath},setOf("front","rear"))
        val policy=WorkshopPolicy(608,"stable",f.b64.encode(f.keys.public.encoded),f.b64,{it==newPath},setOf("front","rear"))
        var entitled=true;var fetches=0;var downloads=0;var env=envelope(1_000_000_039L,oldPath)
        val transport=object:WorkshopTransport{
            override fun getCatalog(canceled:()->Boolean)=env.also{fetches++}
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=zip.also{downloads++}
        }
        val legacyDisk=WorkshopAbi2Fixtures.Mem();val disk=WorkshopAbi2Fixtures.Mem()
        val old=WorkshopRepository(legacyPolicy,transport,legacyDisk,f.b64,{entitled},{f.now},setOf("front","rear"))
        old.refresh();old.install(id);assertTrue(old.select("front",id));assertTrue(old.select("rear",id));assertTrue(old.parameter("rear",id,"reach",1.5));assertEquals(1,downloads)
        val oldBytes=legacyDisk.bytes!!.clone()
        fun reopen()=WorkshopRepository(policy,transport,disk,f.b64,{entitled},{f.now},setOf("front","rear"),legacyCatalogueLedger=legacyDisk,legacyCataloguePolicy=legacyPolicy,minimumCatalogueSequence=2_000_000_000L)
        var repo=reopen();repo.initialize()
        assertEquals(0,repo.snapshot().getJSONArray("catalogEntries").length());assertEquals(id,repo.snapshot().getJSONObject("selections").getString("front"));assertEquals(id,repo.snapshot().getJSONObject("selections").getString("rear"));assertEquals(1.5,repo.activeStage("rear")!!.getJSONObject("parameters").getDouble("reach"),0.00001)
        assertEquals(1,fetches);assertEquals(1,downloads);assertArrayEquals(oldBytes,legacyDisk.bytes)
        repo=reopen();repo.initialize();assertEquals(id,repo.snapshot().getJSONObject("selections").getString("rear"))
        // A correctly signed old namespace cannot become the active fresh directory.
        env=envelope(1_000_000_040L,newPath);repo.refresh();assertEquals("catalog_namespace",repo.snapshot().getString("errorCode"));assertEquals(0,repo.snapshot().getJSONArray("catalogEntries").length())
        env=envelope(2_000_000_001L,newPath);repo.refresh();assertEquals(1,repo.snapshot().getJSONArray("catalogEntries").length());assertFalse(repo.snapshot().getJSONArray("catalogEntries").getJSONObject(0).getJSONObject("availability").getJSONObject("rear").getBoolean("canDownload"));assertEquals(1,downloads)
        entitled=false;repo.entitlementChanged();assertNull(repo.activeStage("rear"));assertFalse(repo.select("front",id))
        entitled=true;repo.entitlementChanged();env=envelope(2_000_000_002L,newPath,true);repo.refresh();assertNull(repo.activeStage("rear"));assertFalse(repo.select("rear",id))
        repo=reopen();repo.initialize();assertFalse(repo.select("front",id));assertEquals(1,downloads)
    }
}
