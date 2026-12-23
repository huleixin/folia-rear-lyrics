package io.github.huleixin.tingyu.workshop

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/** No licensed fonts or live service credentials are bundled in these tests. */
internal object WorkshopAbi2Fixtures {
    val b64=object:WorkshopBase64{
        override fun encode(bytes:ByteArray)=Base64.getEncoder().encodeToString(bytes)
        override fun decode(value:String)=Base64.getDecoder().decode(value)
    }
    val keys=KeyPairGenerator.getInstance("EC").apply{initialize(ECGenParameterSpec("secp256r1"))}.generateKeyPair()
    val now=1700000000000L
    val url="https://fixture.invalid/package/"
    fun policy()=WorkshopPolicy(584,"test",b64.encode(keys.public.encoded),b64,{it.startsWith(url)},setOf("front","rear"))
    fun sweetManifest():JSONObject=JSONObject("""{"schemaVersion":2,"id":"ext:wjk.sweet-lyrics","versionCode":1,"versionName":"2.4.0","hostApi":2,"minAppVersionCode":584,"entryType":"declarative-v2","entryPath":"stage.json","targets":["front","rear"],"backends":["web"],"access":"free","name":"Sweet","description":"Licensed fixture","author":"WJK","sourceUrl":"https://fixture.invalid/source","license":"MIT","sourceCommit":"isolated-fixture","reviewed":true,"settings":[{"id":"heartCount","type":"number","min":6,"max":12,"step":1,"default":8},{"id":"density","type":"number","min":0.3,"max":2.5,"step":0.1,"default":1.2},{"id":"stageLight","type":"enum","values":["on","off"],"default":"on"},{"id":"textScale","type":"number","min":0.7,"max":1.6,"step":0.05,"default":1},{"id":"bounce","type":"number","min":0,"max":1,"step":0.05,"default":0.75},{"id":"decor","type":"enum","values":["on","off"],"default":"on"},{"id":"nextLine","type":"enum","values":["on","off"],"default":"on"}],"visual":{"styles":["dreamy","romantic"],"audioReactive":true},"quality":["normal","low"],"changelog":"fixture"}""")
    fun files(stage:ByteArray,fontSize:Int=1119336,licenseSize:Int=11168):JSONArray=JSONArray()
        .put(JSONObject().put("path","stage.json").put("size",stage.size).put("sha256",stage.sha256()))
        .put(JSONObject().put("path",WORKSHOP_FONT_NAME).put("size",fontSize).put("sha256",WORKSHOP_SWEET_FONT_SHA256))
        .put(JSONObject().put("path",WORKSHOP_FONT_LICENSE_NAME).put("size",licenseSize).put("sha256",WORKSHOP_SWEET_LICENSE_SHA256))
    fun geometryManifest(stage:ByteArray)=JSONObject("""{"schemaVersion":1,"id":"ext:qa.geometry","versionCode":1,"versionName":"1.0","hostApi":1,"minAppVersionCode":1,"entryType":"declarative-v1","entryPath":"stage.json","targets":["front","rear"],"backends":["web"],"access":"free","name":"QA","description":"Geometry fixture","author":"QA","sourceUrl":"https://fixture.invalid/source","license":"CC0-1.0","sourceCommit":"local","reviewed":true,"settings":[{"id":"scale","type":"number","default":1,"min":0.5,"max":2,"step":0.1}],"visual":{"styles":["minimal"],"audioReactive":true},"quality":["normal","low"],"changelog":"fixture"}""")
        .put("files",JSONArray().put(JSONObject().put("path","stage.json").put("size",stage.size).put("sha256",stage.sha256())))
    fun zip(vararg files:Pair<String,ByteArray>)=ByteArrayOutputStream().use { out->
        ZipOutputStream(out).use{z->files.forEach{(name,data)->z.putNextEntry(ZipEntry(name));z.write(data);z.closeEntry()}}
        out.toByteArray()
    }
    fun entry(manifest:JSONObject,zip:ByteArray)=JSONObject().put("manifest",manifest).put("downloadUrl",url+"v").put("size",zip.size).put("sha256",zip.sha256())
    fun envelope(sequence:Int,entry:JSONObject,revoked:Boolean=false):ByteArray{
        val payload=JSONObject().put("schemaVersion",1).put("sequence",sequence).put("issuedAt",now).put("expiresAt",now+10000)
            .put("channel","test").put("entries",JSONArray().put(entry)).put("revoked",JSONArray().also{if(revoked)it.put(JSONObject().put("id",entry.getJSONObject("manifest").getString("id")).put("versionCode",1))}).toString().toByteArray()
        val sig=Signature.getInstance("SHA256withECDSA").run{initSign(keys.private);update(payload);sign()}
        return JSONObject().put("payload",b64.encode(payload)).put("signature",b64.encode(sig)).toString().toByteArray()
    }
    fun reject(code:String?=null,f:()->Unit){try{f();fail("Expected refusal")}catch(e:WorkshopException){if(code!=null)assertEquals(code,e.code)}}
    class Mem:WorkshopPersistence{var bytes:ByteArray?=null;override fun read()=bytes?.clone();override fun replace(bytes:ByteArray){this.bytes=bytes.clone()}}
}
class WorkshopAbi2SecurityTest {
    @Test fun fixedRendererAndExactApprovedAssetsAndSettings(){
        val f=WorkshopAbi2Fixtures;val p=f.policy()
        val stage="""{"renderer":"sweet-lyrics-v1","font":"font.woff2"}""".toByteArray()
        fun manifest()=f.sweetManifest().put("files",f.files(stage))
        val m=p.manifest(manifest())
        assertTrue(m.compatible);assertEquals(2,m.abi)
        val defaults=WorkshopPolicy.parameters(m,JSONObject())
        assertEquals(8,defaults.getInt("heartCount"));assertEquals("on",defaults.getString("nextLine"))
        f.reject("renderer_id"){p.manifest(manifest().put("id","ext:qa.fake"))}
        f.reject("font_not_reviewed"){p.manifest(manifest().also{it.getJSONArray("files").getJSONObject(1).put("sha256","0".repeat(64))})}
        f.reject("font_license"){p.manifest(manifest().also{it.getJSONArray("files").getJSONObject(2).put("sha256","0".repeat(64))})}
        f.reject{p.manifest(manifest().also{it.getJSONArray("settings").getJSONObject(0).put("max",100)})}
        f.reject{p.manifest(manifest().also{it.getJSONArray("settings").getJSONObject(0).put("default",12)})}
        f.reject{p.manifest(manifest().also{it.getJSONArray("files").getJSONObject(1).put("path","script.js")})}
        assertEquals(8,WorkshopPolicy.parameters(m,JSONObject().put("heartCount",100)).getInt("heartCount"))
        assertEquals("on",WorkshopPolicy.parameters(m,JSONObject().put("decor","javascript:evil")).getString("decor"))
    }
    @Test fun noV1LimitExpansionNoUnknownZipPathOrFontContainer(){
        val f=WorkshopAbi2Fixtures
        f.reject("zip_path"){WorkshopZip.read(f.zip("manifest.json" to byteArrayOf(1),"script.js" to byteArrayOf(1)))}
        f.reject("zip_path"){WorkshopZip.read(f.zip("manifest.json" to byteArrayOf(1),"stage.json" to byteArrayOf(1),"font.woff2" to byteArrayOf(1),"script.js" to byteArrayOf(1)),2)}
        f.reject("font_format"){validateWorkshopWoff2(ByteArray(48))}
        f.reject("font_size"){validateWorkshopWoff2(ByteArray(WORKSHOP_FONT_LIMIT+1))}
    }
    @Test fun rearCapabilityLiveGateAndNonBlockingCacheAndExpiry(){
        val f=WorkshopAbi2Fixtures
        val stage="""{"renderer":"lyrics-geometry-v1","color":"#AABBCC","accentColor":"#112233","backgroundColor":"#000000","shape":"circle"}""".toByteArray()
        val m=f.geometryManifest(stage);val zip=f.zip("manifest.json" to m.toString().toByteArray(),"stage.json" to stage)
        val e=f.entry(m,zip);var catalog=f.envelope(1,e);var rear=true;var time=f.now
        val p=WorkshopAbi2Fixtures.Mem()
        val transport=object:WorkshopTransport{
            override fun getCatalog(canceled:()->Boolean)=catalog
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=zip
        }
        val r=WorkshopRepository(f.policy(),transport,p,f.b64,{false},{time},setOf("front","rear"),targetAllowed={it!="rear"||rear})
        assertNull(r.cachedStage("rear"))
        r.refresh();r.install("ext:qa.geometry");assertTrue(r.select("front","ext:qa.geometry"));assertTrue(r.select("rear","ext:qa.geometry"))
        assertTrue(r.parameter("rear","ext:qa.geometry","scale",1.6))
        assertEquals(1.6,r.cachedStage("rear")!!.getJSONObject("parameters").getDouble("scale"),0.001)
        assertEquals(1.0,r.cachedStage("front")!!.getJSONObject("parameters").getDouble("scale"),0.001)
        assertEquals(zip.size.toLong(),r.snapshot().getLong("localBytes"))
        assertEquals(f.now+10000,r.snapshot().getLong("catalogExpiresAt"))
        rear=false
        assertNull(r.cachedStage("rear"));assertFalse(r.select("rear","ext:qa.geometry"))
        assertEquals(1,r.snapshot().getJSONArray("supportedTargets").length())
        r.capabilityChanged();assertNull(r.cachedStage("rear"));assertNotNull(r.cachedStage("front"))
        rear=true;r.capabilityChanged();assertNotNull(r.cachedStage("rear"))
        time+=11000;assertFalse(r.snapshot().getBoolean("catalogFresh"));time=f.now
        catalog=f.envelope(2,e,revoked=true);r.refresh();assertNull(r.cachedStage("rear"));assertNull(r.cachedStage("front"))
    }
}
