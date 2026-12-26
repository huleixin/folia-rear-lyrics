package io.github.huleixin.tingyu.workshop

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.security.Signature

// A V2 ledger can retain installed-package proofs from an older preview namespace.
@RunWith(RobolectricTestRunner::class)
@Config(sdk=[35])
class WorkshopHistoryMigrationTest {
    @Test fun previewPackageProofSurvivesBothLaterNamespacesAndRestart() {
        val f=WorkshopAbi2Fixtures;val id="ext:tingyu.hz52"
        val origin="https://feedback.20262000.xyz/api/stage-workshop/"
        val preview=origin+"mobile-preview-v1/packages/ext%3Atingyu.hz52/2"
        val v2=origin+"stable-v2/packages/ext%3Atingyu.hz52/2"
        val v3=origin+"stable-v3/packages/ext%3Atingyu.hz52/2"
        val stage="""{"renderer":"hz52-canvas-v1"}""".toByteArray()
        fun number(id:String,min:Double,max:Double,step:Double,default:Double)=JSONObject().put("id",id).put("type","number").put("min",min).put("max",max).put("step",step).put("default",default)
        val settings=JSONArray().put(JSONObject().put("id","transparentBackground").put("type","bool").put("default",false))
            .put(number("reach",0.4,2.0,0.05,1.0)).put(number("beatSensitivity",0.4,2.5,0.05,1.0)).put(number("sensitivity",0.2,3.0,0.05,1.0)).put(number("opacity",0.1,1.0,0.05,0.8)).put(number("fontScale",0.6,1.6,0.05,1.0))
        val manifest=f.geometryManifest(stage).put("id",id).put("schemaVersion",2).put("hostApi",2).put("entryType","declarative-v2").put("minAppVersionCode",602).put("versionCode",2).put("versionName","1.0.1").put("access","pro").put("license","AGPL-3.0").put("settings",settings)
        val zip=f.zip("manifest.json" to manifest.toString().toByteArray(),"stage.json" to stage)
        fun proof(sequence:Long,url:String):Pair<ByteArray,String> {
            val payload=JSONObject().put("schemaVersion",1).put("sequence",sequence).put("issuedAt",f.now).put("expiresAt",f.now+10000).put("channel","stable")
                .put("entries",JSONArray().put(f.entry(manifest,zip).put("downloadUrl",url))).put("revoked",JSONArray()).toString().toByteArray()
            val signature=Signature.getInstance("SHA256withECDSA").run{initSign(f.keys.private);update(payload);sign()}
            return JSONObject().put("payload",f.b64.encode(payload)).put("signature",f.b64.encode(signature)).toString().toByteArray() to payload.sha256()
        }
        val early=proof(1_000_000_039L,preview);val previous=proof(2_000_000_039L,v2)
        val doc=JSONObject().put("schema",1).put("catalogs",JSONObject().put(early.second,f.b64.encode(early.first)).put(previous.second,f.b64.encode(previous.first))).put("current",previous.second)
            .put("revoked",JSONArray()).put("floors",JSONArray().put(JSONObject().put("id",id).put("versionCode",2).put("hash",zip.sha256())))
            .put("packs",JSONArray().put(JSONObject().put("id",id).put("versionCode",2).put("proof",early.second).put("zip",f.b64.encode(zip))))
            .put("selections",JSONObject().put("front",JSONObject().put("id",id).put("versionCode",2)).put("rear",JSONObject().put("id",id).put("versionCode",2)))
            .put("parameters",JSONObject().put("rear:$id",JSONObject().put("reach",1.5)))
        val oldDisk=WorkshopAbi2Fixtures.Mem().also{it.bytes=doc.toString().toByteArray()};val oldBytes=oldDisk.bytes!!.clone();val disk=WorkshopAbi2Fixtures.Mem()
        val key=f.b64.encode(f.keys.public.encoded)
        val active=WorkshopPolicy(611,"stable",key,f.b64,{it==v3},setOf("front","rear"))
        val history=WorkshopOnlineBootstrap.historicalStablePolicy(RuntimeEnvironment.getApplication(),611,key,f.b64)
        var fetches=0;var downloads=0
        val transport=object:WorkshopTransport {
            override fun getCatalog(canceled:()->Boolean)=proof(3_000_000_001L,v3).first.also{fetches++}
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=zip.also{downloads++}
        }
        fun open(target:WorkshopAbi2Fixtures.Mem=disk)=WorkshopRepository(active,transport,target,f.b64,{true},{f.now},setOf("front","rear"),legacyCatalogueLedger=oldDisk,legacyCataloguePolicy=history,minimumCatalogueSequence=3_000_000_000L)
        var repo=open();repo.initialize()
        assertTrue("Historical signed package proof must not become storage_integrity",repo.snapshot().isNull("errorCode"))
        assertEquals(id,repo.snapshot().getJSONObject("selections").getString("rear"))
        assertEquals(1.5,repo.activeStage("rear")!!.getJSONObject("parameters").getDouble("reach"),0.0)
        assertArrayEquals(oldBytes,oldDisk.bytes);assertEquals(0,fetches);assertEquals(0,downloads)
        repo.refresh();assertEquals(1,repo.snapshot().getJSONArray("catalogEntries").length())
        repo=open();repo.initialize();assertTrue(repo.snapshot().isNull("errorCode"));assertEquals(id,repo.snapshot().getJSONObject("selections").getString("rear"));assertEquals(0,downloads)
        // Historical URLs remain invalid for a fresh network catalogue; local trust is separate.
        f.reject("url"){active.catalog(proof(3_000_000_002L,preview).first,f.now)}
        // A bad package rollback hash still fails closed and never overwrites old data.
        doc.getJSONArray("floors").getJSONObject(0).put("hash","0".repeat(64));oldDisk.bytes=doc.toString().toByteArray();val corrupt=oldDisk.bytes!!.clone();val clean=WorkshopAbi2Fixtures.Mem()
        val rejected=open(clean);rejected.initialize();assertEquals("storage_integrity",rejected.snapshot().getString("errorCode"));assertNull(clean.bytes);assertArrayEquals(corrupt,oldDisk.bytes)
    }
}
