package io.github.huleixin.tingyu.workshop

import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import io.github.huleixin.tingyu.pro.UnifiedProGrant
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.security.Signature

/** All test manifests and signatures are locally authored. No production credential or resource is bundled. */
class WorkshopSecondBatchTest {
    private val f=WorkshopAbi2Fixtures
    private val ids=linkedMapOf(
        "ext:tingyu.hz52" to "hz52-canvas-v1",
        "ext:tingyu.iron-time" to "iron-time-canvas-v1",
        "ext:tingyu.word-tide" to "word-tide-canvas-v1",
        "ext:tingyu.vinyl" to "vinyl-canvas-v1")
    private fun policy(host:Int=601)=WorkshopPolicy(host,"test",f.b64.encode(f.keys.public.encoded),f.b64,{it.startsWith(f.url)},setOf("front","rear"))
    private fun number(id:String,min:Double,max:Double,step:Double,value:Double)=JSONObject()
        .put("id",id).put("type","number").put("min",min).put("max",max).put("step",step).put("default",value)
    private fun settings(id:String):JSONArray {
        val a=JSONArray().put(JSONObject().put("id","transparentBackground").put("type","bool").put("default",false))
            .put(number("lyricScale",70.0,140.0,5.0,100.0))
        val accent=when(id){
            "ext:tingyu.hz52"->{a.put(number("intensity",0.0,150.0,5.0,100.0)).put(number("rings",1.0,8.0,1.0,4.0))
                .put(number("reach",0.4,2.0,0.05,1.0)).put(number("beatSensitivity",0.4,2.5,0.05,1.0))
                .put(number("sensitivity",0.2,3.0,0.05,1.0)).put(number("opacity",0.1,1.0,0.05,0.8))
                .put(number("fontScale",0.6,1.6,0.05,1.0));"#7894AE"}
            "ext:tingyu.iron-time"->{a.put(number("intensity",0.0,150.0,5.0,100.0)).put(number("sparkDensity",0.0,100.0,5.0,70.0));"#E67B47"}
            "ext:tingyu.word-tide"->{a.put(number("intensity",0.0,150.0,5.0,100.0))
                .put(JSONObject().put("id","layout").put("type","enum").put("values",JSONArray(listOf("auto","editorial","kinetic"))).put("default","auto"));"#CBBEF3"}
            "ext:tingyu.vinyl"->{a.put(number("discScale",65.0,120.0,5.0,100.0)).put(number("speed",20.0,60.0,5.0,35.0));"#C69B69"}
            else->error(id)
        }
        return a.put(JSONObject().put("id","accentColor").put("type","color").put("default",accent))
    }
    private fun stage(id:String)=JSONObject().put("renderer",ids.getValue(id)).toString().toByteArray()
    private fun manifest(id:String,bytes:ByteArray=stage(id),version:Int=1)=f.geometryManifest(bytes)
        .put("id",id).put("schemaVersion",2).put("hostApi",2).put("minAppVersionCode",601).put("access","pro")
        .put("entryType","declarative-v2").put("license","AGPL-3.0").put("versionCode",version)
        .put("versionName","1.0.$version").put("settings",settings(id))
    private fun zip(m:JSONObject,s:ByteArray,vararg extra:Pair<String,ByteArray>)=f.zip("manifest.json" to m.toString().toByteArray(),"stage.json" to s,*extra)
    private data class Fixture(val id:String,val manifest:JSONObject,val bytes:ByteArray,val entry:JSONObject)
    private fun fixture(id:String,version:Int=1):Fixture {
        val s=stage(id);val m=manifest(id,s,version);val b=zip(m,s)
        return Fixture(id,m,b,f.entry(m,b).put("downloadUrl",f.url+id.removePrefix("ext:")+"-"+version))
    }
    private fun catalog(seq:Int,rows:List<Fixture>,revoked:List<Pair<String,Int>> = emptyList()):ByteArray{
        val p=JSONObject().put("schemaVersion",1).put("sequence",seq).put("issuedAt",f.now).put("expiresAt",f.now+10000)
            .put("channel","test").put("entries",JSONArray(rows.map{it.entry}))
            .put("revoked",JSONArray(revoked.map{JSONObject().put("id",it.first).put("versionCode",it.second)})).toString().toByteArray()
        val sig=Signature.getInstance("SHA256withECDSA").run{initSign(f.keys.private);update(p);sign()}
        return JSONObject().put("payload",f.b64.encode(p)).put("signature",f.b64.encode(sig)).toString().toByteArray()
    }
    private fun jobs(r:WorkshopRepository,id:String):JSONObject{
        val j=r.snapshot().getJSONArray("jobs")
        return (0 until j.length()).map{j.getJSONObject(it)}.single{it.getString("id")==id}
    }
    private fun paid()=ProEntitlementRecord(accountId="local-fixture-account",deviceToken="local-test-only-not-a-credential",
        unifiedProGrant=UnifiedProGrant(true,true,null,"paid_full_pro",f.now-1000))
    @Test fun onlyExactSecondBatchIdsAndReviewedDataSchemasAndHostVersion(){
        val p=policy()
        for((id,renderer) in ids){
            val s=stage(id);val m=manifest(id);val b=zip(m,s);val e=p.entry(f.entry(m,b))
            assertTrue(id,e.manifest.compatible)
            assertFalse(id,policy(600).manifest(m).compatible)
            assertEquals(id,p.unpack(e,b).manifest.id)
            assertEquals(renderer,p.unpack(e,b).stage.getString("renderer"))
            assertNull(p.unpack(e,b).font)
            val def=WorkshopPolicy.parameters(e.manifest,JSONObject())
            assertEquals(settings(id).length(),def.length())
            assertEquals(100.0,def.getDouble("lyricScale"),1e-9)
            f.reject{p.manifest(manifest(id).put("id","ext:qa.unknown"))}
            f.reject{p.manifest(manifest(id).put("license","proprietary"))}
            f.reject{p.manifest(manifest(id).put("access","free"))}
            f.reject{p.manifest(manifest(id).put("minAppVersionCode",600))}
            f.reject{p.manifest(manifest(id).put("schemaVersion",1).put("hostApi",1).put("entryType","declarative-v1"))}
            f.reject{p.manifest(manifest(id).also{it.getJSONArray("settings").getJSONObject(1).put("step",1)})}
            f.reject{p.manifest(manifest(id).also{it.getJSONArray("settings").getJSONObject(1).put("min",0)})}
            f.reject{p.manifest(manifest(id).also{it.getJSONArray("settings").getJSONObject(1).put("default",105)})}
            f.reject{p.manifest(manifest(id).also{it.getJSONArray("settings").remove(0)})}
            f.reject{p.manifest(manifest(id).also{it.getJSONArray("settings").put(JSONObject().put("id","remoteUri").put("type","bool").put("default",true))})}
            val invalid=WorkshopPolicy.parameters(e.manifest,JSONObject().put("lyricScale",101).put("accentColor","javascript:bad").put("unexpected","malicious"))
            assertEquals(100.0,invalid.getDouble("lyricScale"),1e-9)
            assertEquals(def.getString("accentColor"),invalid.getString("accentColor"))
            assertFalse(invalid.has("unexpected"))
        }
    }
    @Test fun rejectsWrongRendererExtraPathTamperedHashesAndSignedManifestMismatch(){
        val p=policy()
        for(id in ids.keys){
            val s=stage(id);val m=manifest(id);val b=zip(m,s);val e=p.entry(f.entry(m,b))
            val flipped=b.clone().also{it[it.size/2]=(it[it.size/2].toInt() xor 1).toByte()}
            f.reject("package_integrity"){p.unpack(e,flipped)}
            val wrong=JSONObject().put("renderer",ids.values.first{it!=ids.getValue(id)}).toString().toByteArray()
            val wm=manifest(id,wrong);val wb=zip(wm,wrong)
            f.reject("renderer"){p.unpack(p.entry(f.entry(wm,wb)),wb)}
            val extra=zip(m,s,"renderer.js" to byteArrayOf(1,2))
            f.reject{p.unpack(p.entry(f.entry(m,extra)),extra)}
            val inStage=JSONObject().put("renderer",ids.getValue(id)).put("url","https://fixture.invalid/script.js").toString().toByteArray()
            val im=manifest(id,inStage);val ib=zip(im,inStage)
            f.reject{p.unpack(p.entry(f.entry(im,ib)),ib)}
            val brokenFile=m.toString().let(::JSONObject).also{it.getJSONArray("files").getJSONObject(0).put("sha256","0".repeat(64))}
            val badZip=zip(brokenFile,s);f.reject("file_integrity"){p.unpack(p.entry(f.entry(brokenFile,badZip)),badZip)}
            val mismatch=zip(m.toString().let(::JSONObject).put("description","Different but valid data"),s)
            f.reject("manifest_mismatch"){p.unpack(p.entry(f.entry(m,mismatch)),mismatch)}
        }
    }
    @Test fun paidOnlyAllFourInstallSelectAndPersistSeparateTargetsThenRevokeAndRemove(){
        val rows=ids.keys.map{fixture(it)};val p=policy();var env=catalog(1,rows);var entitlement=ProEntitlementRecord()
        var calls=0;var corrupt=false;var time=f.now;val disk=WorkshopAbi2Fixtures.Mem()
        val transport=object:WorkshopTransport{
            override fun getCatalog(canceled:()->Boolean)=env
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit):ByteArray{
                calls++;val b=rows.single{it.id==entry.id}.bytes
                return if(corrupt)b.clone().also{it[0]=(it[0].toInt() xor 1).toByte()} else b
            }
        }
        fun repo()=WorkshopRepository(p,transport,disk,f.b64,{workshopProEntitled(entitlement,time)},{time},setOf("front","rear"))
        var r=repo();r.refresh()
        assertEquals(4,r.snapshot().getJSONArray("catalogEntries").length())
        for(id in ids.keys){
            r.install(id);assertEquals("not_entitled",jobs(r,id).getString("errorCode"));assertFalse(r.select("front",id))
        }
        assertEquals(0,calls)
        entitlement=paid();assertTrue(workshopProEntitled(entitlement,time));r.entitlementChanged()
        corrupt=true;r.install(ids.keys.first());assertEquals("package_integrity",jobs(r,ids.keys.first()).getString("errorCode"))
        assertEquals(0,r.snapshot().getJSONArray("installed").length());corrupt=false
        for(id in ids.keys){
            r.install(id);assertEquals("installed",jobs(r,id).getString("phase"))
            assertTrue(r.select("front",id));assertTrue(r.select("rear",id))
            assertTrue(r.parameter("front",id,"lyricScale",125));assertTrue(r.parameter("rear",id,"lyricScale",80))
            assertFalse(r.parameter("rear",id,"lyricScale",81));assertFalse(r.parameter("rear",id,"script","javascript:bad"))
            assertEquals(125.0,r.cachedStage("front")!!.getJSONObject("parameters").getDouble("lyricScale"),1e-9)
            assertEquals(80.0,r.cachedStage("rear")!!.getJSONObject("parameters").getDouble("lyricScale"),1e-9)
        }
        assertEquals(4,r.snapshot().getJSONArray("installed").length())
        r=repo();r.initialize()
        for(id in ids.keys){
            assertTrue(r.select("front",id));assertTrue(r.select("rear",id))
            assertEquals(125.0,r.activeStage("front")!!.getJSONObject("parameters").getDouble("lyricScale"),1e-9)
            assertEquals(80.0,r.activeStage("rear")!!.getJSONObject("parameters").getDouble("lyricScale"),1e-9)
        }
        entitlement=ProEntitlementRecord();r.entitlementChanged()
        assertNull(r.cachedStage("front"));assertNull(r.cachedStage("rear"));assertEquals(4,r.snapshot().getJSONArray("installed").length())
        for(id in ids.keys)assertFalse(r.select("front",id))
        entitlement=paid();r.entitlementChanged();val first=ids.keys.first()
        assertTrue(r.select("front",first));assertTrue(r.select("rear",first));assertTrue(r.remove(first))
        assertNull(r.activeStage("front"));assertNull(r.activeStage("rear"));assertEquals(3,r.snapshot().getJSONArray("installed").length())
        r.install(first);assertEquals(4,r.snapshot().getJSONArray("installed").length());assertTrue(r.select("front",first))
        assertEquals(125.0,r.activeStage("front")!!.getJSONObject("parameters").getDouble("lyricScale"),1e-9)
        env=catalog(2,rows,listOf(first to 1));r.refresh();assertNull(r.activeStage("front"));assertFalse(r.select("rear",first))
        r.install(first);assertEquals("revoked",jobs(r,first).getString("errorCode"))
    }
    @Test fun oldReviewedSweetSchemaAndLegacyGeometryStillCompatible(){
        val p=policy()
        val sweetStage="""{"renderer":"sweet-lyrics-v1","font":"font.woff2"}""".toByteArray()
        val sweet=p.manifest(f.sweetManifest().put("files",f.files(sweetStage)))
        assertEquals(WORKSHOP_SWEET_ID,sweet.id)
        assertTrue(sweet.compatible)
        // Historical free declarations are still parseable for old verified ledgers.
        assertEquals("free",sweet.access)
        val s="""{"renderer":"lyrics-geometry-v1","color":"#AABBCC","accentColor":"#112233","backgroundColor":"#000000","shape":"circle"}""".toByteArray()
        val m=f.geometryManifest(s);val b=zip(m,s)
        assertEquals("ext:qa.geometry",p.unpack(p.entry(f.entry(m,b)),b).manifest.id)
    }
}
