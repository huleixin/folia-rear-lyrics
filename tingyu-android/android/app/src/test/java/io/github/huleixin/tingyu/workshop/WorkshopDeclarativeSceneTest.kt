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

// WorkshopDeclarativeSceneTest.kt - ephemeral signed scene fixtures; no production signer.
class WorkshopDeclarativeSceneTest {
    private object B64:WorkshopBase64 {
        override fun encode(bytes:ByteArray)=Base64.getEncoder().encodeToString(bytes)
        override fun decode(value:String)=Base64.getDecoder().decode(value)
    }
    private val keys=KeyPairGenerator.getInstance("EC").apply{initialize(ECGenParameterSpec("secp256r1"))}.generateKeyPair()
    private var now=1700000000000L
    private val origin="https://fixture.invalid/package/"
    private val policy=WorkshopPolicy(608,"test",B64.encode(keys.public.encoded),B64,{it.startsWith(origin)})
    private val id="ext:qa.aurora"
    private data class Fixture(val descriptor:JSONObject,val bytes:ByteArray)
    private fun zip(vararg files:Pair<String,ByteArray>)=ByteArrayOutputStream().use { out->
        ZipOutputStream(out).use{z->files.forEach{(name,bytes)->z.putNextEntry(ZipEntry(name));z.write(bytes);z.closeEntry()}}
        out.toByteArray()
    }
    private fun fixture(version:Int,access:String="pro",rendererEdit:(JSONObject)->Unit={},manifestEdit:(JSONObject)->Unit={}):Fixture{
        val stage=JSONObject("""{"renderer":"lyrics-scene-v1","color":"#EEF2FF","accentColor":"#4455FF","backgroundColor":"#111111","shape":"circle","gradient":{"color":"#553388","direction":"radial"},"layers":[{"kind":"rings","color":"#66BBFF","opacity":0.7,"count":8,"x":0.5,"y":0.4,"size":0.4,"spread":0.8,"motion":"pulse","speed":0.5,"reactivity":0.8}]}""")
        rendererEdit(stage);val stageBytes=stage.toString().toByteArray()
        val manifest=JSONObject("""{"schemaVersion":1,"id":"ext:qa.aurora","versionCode":1,"versionName":"1.0.0","hostApi":1,"minAppVersionCode":608,"entryType":"declarative-v1","entryPath":"stage.json","targets":["front","rear"],"backends":["web"],"access":"free","name":"QA fixture","description":"Original test fixture","author":"QA","sourceUrl":"https://fixture.invalid/source","license":"CC0-1.0","sourceCommit":"local","reviewed":true,"settings":[{"id":"audioReactive","type":"bool","default":true},{"id":"scale","type":"number","default":1,"min":0.5,"max":2,"step":0.1}],"visual":{"styles":["minimal"],"audioReactive":true},"quality":["normal","low"],"changelog":"fixture"}""")
        manifest.put("versionCode",version).put("access",access).put("files",JSONArray().put(JSONObject().put("path","stage.json").put("size",stageBytes.size).put("sha256",stageBytes.sha256())))
        manifestEdit(manifest)
        val bytes=zip("manifest.json" to manifest.toString().toByteArray(),"stage.json" to stageBytes)
        return Fixture(JSONObject().put("manifest",manifest).put("downloadUrl",origin+version).put("size",bytes.size).put("sha256",bytes.sha256()),bytes)
    }
    private fun envelope(sequence:Int,entries:List<JSONObject>,revoked:List<Int> = emptyList(),channel:String="test",expires:Long=now+10000):ByteArray {
        val payload=JSONObject().put("schemaVersion",1).put("sequence",sequence).put("issuedAt",now).put("expiresAt",expires)
            .put("channel",channel).put("entries",JSONArray(entries)).put("revoked",JSONArray(revoked.map{JSONObject().put("id",id).put("versionCode",it)})).toString().toByteArray()
        val sig=Signature.getInstance("SHA256withECDSA").run{initSign(keys.private);update(payload);sign()}
        return JSONObject().put("payload",B64.encode(payload)).put("signature",B64.encode(sig)).toString().toByteArray()
    }
    private fun rejected(code:String?=null,work:()->Unit){
        try{work();fail("Expected failure")}catch(e:WorkshopException){if(code!=null)assertEquals(code,e.code)}
    }

    private class Memory:WorkshopPersistence{var doc:ByteArray?=null;override fun read()=doc?.clone();override fun replace(bytes:ByteArray){doc=bytes.clone()}}
    @Test fun arbitraryIdsInstallSelectBothTargetsAndPersist(){
        val a=fixture(1)
        val b=fixture(1,rendererEdit={it.put("gradient",JSONObject().put("color","#CC5500").put("direction","horizontal"));it.getJSONArray("layers").getJSONObject(0).put("kind","bars")},manifestEdit={it.put("id","ext:qa.sunset")})
        val catalog=envelope(1,listOf(a.descriptor,b.descriptor))
        val transport=object:WorkshopTransport{
            override fun getCatalog(canceled:()->Boolean)=catalog
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=if(entry.id==id)a.bytes else b.bytes
        }
        var entitled=false;val memory=Memory()
        fun repo()=WorkshopRepository(policy,transport,memory,B64,{entitled},{now},supportedTargets=setOf("front","rear"))
        val r=repo();r.refresh();r.install(id);assertFalse(r.select("front",id))
        entitled=true;r.install(id);r.install("ext:qa.sunset")
        assertTrue(r.select("front",id));assertTrue(r.select("rear","ext:qa.sunset"))
        assertEquals("rings",r.activeStage("front")!!.getJSONObject("stage").getJSONArray("layers").getJSONObject(0).getString("kind"))
        assertEquals("bars",repo().activeStage("rear")!!.getJSONObject("stage").getJSONArray("layers").getJSONObject(0).getString("kind"))
        entitled=false;assertNull(r.activeStage("front"));assertNull(r.activeStage("rear"))
    }
    @Test fun rejectsNewSceneWithoutProOrHostFenceAndRejectsUnsafeData(){
        fun invalid(fx:Fixture){rejected{policy.unpack(policy.entry(fx.descriptor),fx.bytes)}}
        invalid(fixture(1,access="free"))
        invalid(fixture(1,manifestEdit={it.put("minAppVersionCode",607)}))
        invalid(fixture(1,rendererEdit={it.put("script","alert(1)")}))
        invalid(fixture(1,rendererEdit={it.getJSONArray("layers").getJSONObject(0).put("count",61)}))
        invalid(fixture(1,rendererEdit={it.getJSONArray("layers").getJSONObject(0).put("size","0.4")}))
        invalid(fixture(1,rendererEdit={it.getJSONArray("layers").getJSONObject(0).put("motion","javascript")}))
        invalid(fixture(1,rendererEdit={val layers=it.getJSONArray("layers");repeat(2){layers.put(copyJson(layers.getJSONObject(0)).put("count",60))}}))
        invalid(fixture(1,manifestEdit={it.put("id",WORKSHOP_SWEET_ID)}))
    }
}
