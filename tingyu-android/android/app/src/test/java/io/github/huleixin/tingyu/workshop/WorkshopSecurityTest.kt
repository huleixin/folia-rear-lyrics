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

/** Original finite geometry package test fixture; generated only inside JVM tests. No production signer. */
class WorkshopSecurityTest {
    private object B64:WorkshopBase64 {
        override fun encode(bytes:ByteArray)=Base64.getEncoder().encodeToString(bytes)
        override fun decode(value:String)=Base64.getDecoder().decode(value)
    }
    private val keys=KeyPairGenerator.getInstance("EC").apply{initialize(ECGenParameterSpec("secp256r1"))}.generateKeyPair()
    private var now=1700000000000L
    private val origin="https://fixture.invalid/package/"
    private val policy=WorkshopPolicy(583,"test",B64.encode(keys.public.encoded),B64,{it.startsWith(origin)})
    private val id="ext:qa.geometry"
    private data class Fixture(val descriptor:JSONObject,val bytes:ByteArray)
    private fun zip(vararg files:Pair<String,ByteArray>)=ByteArrayOutputStream().use { out->
        ZipOutputStream(out).use{z->files.forEach{(name,bytes)->z.putNextEntry(ZipEntry(name));z.write(bytes);z.closeEntry()}}
        out.toByteArray()
    }
    private fun fixture(version:Int,access:String="free",rendererEdit:(JSONObject)->Unit={},manifestEdit:(JSONObject)->Unit={}):Fixture{
        val stage=JSONObject("""{"renderer":"lyrics-geometry-v1","color":"#EEF2FF","accentColor":"#4455FF","backgroundColor":"#111111","shape":"circle"}""")
        rendererEdit(stage);val stageBytes=stage.toString().toByteArray()
        val manifest=JSONObject("""{"schemaVersion":1,"id":"ext:qa.geometry","versionCode":1,"versionName":"1.0","hostApi":1,"minAppVersionCode":1,"entryType":"declarative-v1","entryPath":"stage.json","targets":["front"],"backends":["web"],"access":"free","name":"QA fixture","description":"Original test fixture","author":"QA","sourceUrl":"https://fixture.invalid/source","license":"CC0-1.0","sourceCommit":"local","reviewed":true,"settings":[{"id":"audioReactive","type":"bool","default":true},{"id":"scale","type":"number","default":1,"min":0.5,"max":2,"step":0.1}],"visual":{"styles":["minimal"],"audioReactive":true},"quality":["normal","low"],"changelog":"fixture"}""")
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
    @Test fun signedDataOnlyAndRealDigest(){
        val fx=fixture(1);val c=policy.catalog(envelope(1,listOf(fx.descriptor)),now)
        val e=c.entries.single();assertEquals(id,policy.unpack(e,fx.bytes).manifest.id)
        rejected("package_integrity"){policy.unpack(e,fixture(2).bytes)}
        val mismatched=copyJson(fx.descriptor);mismatched.getJSONObject("manifest").put("name","Changed after signing")
        rejected("manifest_mismatch"){policy.unpack(policy.entry(mismatched),fx.bytes)}
    }
    @Test fun signatureAndCompatibilityFailClosed(){
        val fx=fixture(1);val env=JSONObject(envelope(1,listOf(fx.descriptor)).strictUtf8());env.put("signature",B64.encode(ByteArray(60)))
        rejected{policy.catalog(env.toString().toByteArray(),now)}
        rejected("channel"){policy.catalog(envelope(1,listOf(fx.descriptor),channel="stable"),now)}
        rejected("catalog_clock"){policy.catalog(envelope(1,listOf(fx.descriptor),expires=now-1),now)}
        val incompatible=fixture(1,manifestEdit={it.put("hostApi",2)})
        rejected("host_incompatible"){policy.unpack(policy.entry(incompatible.descriptor),incompatible.bytes)}
    }
    @Test fun noBridgeCodeNoZipSlipNoDuplicateJson(){
        rejected("json_duplicate"){StrictWorkshopJson.objectOf("""{"a":1,"\u0061":2}""".toByteArray(),1024)}
        rejected{StrictWorkshopJson.objectOf("{'x':1}".toByteArray(),1024)}
        val hostile=fixture(1,rendererEdit={it.put("script","window.Capacitor");it.put("url","https://fixture.invalid")})
        rejected{policy.unpack(policy.entry(hostile.descriptor),hostile.bytes)}
        rejected("zip_path"){WorkshopZip.read(zip("../manifest.json" to byteArrayOf(1),"stage.json" to byteArrayOf(2)))}
        rejected("zip_path"){WorkshopZip.read(zip("manifest.json" to byteArrayOf(1),"client.js" to byteArrayOf(2)))}
        rejected{WorkshopZip.read(zip("manifest.json" to ByteArray(40000),"stage.json" to byteArrayOf(2)))}
    }
    private class Memory:WorkshopPersistence{var doc:ByteArray?=null;var fail=false;override fun read()=doc?.clone();override fun replace(bytes:ByteArray){if(fail)throw WorkshopException("storage");doc=bytes.clone()}}
    @Test fun actualInstallerAtomicUpdateAndRollback(){
        val v1=fixture(1);val v2=fixture(2,rendererEdit={it.put("shape","diamond")});var catalog=envelope(1,listOf(v1.descriptor))
        val persistence=Memory()
        val transport=object:WorkshopTransport {
            override fun getCatalog(canceled:()->Boolean)=catalog
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=if(entry.version==1)v1.bytes else v2.bytes
        }
        val r=WorkshopRepository(policy,transport,persistence,B64,{false},{now})
        r.refresh();r.install(id);assertNull(r.activeStage("front"));assertTrue(r.select("front",id));assertTrue(r.parameter("front",id,"scale",1.6))
        catalog=envelope(2,listOf(v2.descriptor));r.refresh()
        persistence.fail=true;r.install(id);persistence.fail=false
        assertEquals(1,r.activeStage("front")!!.getJSONObject("manifest").getInt("versionCode"))
        r.install(id);assertEquals(1,r.activeStage("front")!!.getJSONObject("manifest").getInt("versionCode"))
        assertTrue(r.advance("front"));assertEquals("diamond",r.activeStage("front")!!.getJSONObject("stage").getString("shape"))
        val re=WorkshopRepository(policy,transport,persistence,B64,{false},{now})
        assertEquals(1.6,re.activeStage("front")!!.getJSONObject("parameters").getDouble("scale"),0.001)
        catalog=envelope(3,listOf(v1.descriptor));re.refresh();assertTrue(re.remove(id));re.install(id)
        assertEquals(0,re.snapshot().getJSONArray("installed").length())
    }
    @Test fun proRevocationOfflineAndSongScopedSelection(){
        val v1=fixture(1,"pro");var catalog=envelope(1,listOf(v1.descriptor))
        val persistence=Memory();var entitled=false
        val transport=object:WorkshopTransport{override fun getCatalog(canceled:()->Boolean)=catalog;override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=v1.bytes}
        var track=WorkshopTrackIdentity("a","lease","a#1")
        val r=WorkshopRepository(policy,transport,persistence,B64,{entitled},{now},currentIdentity={track})
        r.refresh();r.install(id);assertEquals(0,r.snapshot().getJSONArray("installed").length())
        entitled=true;r.install(id)
        fun gen()=r.snapshot().getLong("generation")
        assertFalse(r.selectForSong("front",id,track.copy(sessionId="fake"),gen()))
        assertTrue(r.selectForSong("front",id,track,gen()))
        assertNotNull(r.activeStage("front"))
        track=track.copy(epoch="a#2");assertNull(r.activeStage("front"))
        assertTrue(r.selectForSong("front",id,track,gen()));entitled=false;assertNull(r.activeStage("front"))
        entitled=true;assertNotNull(r.activeStage("front"))
        val reboot=WorkshopRepository(policy,transport,persistence,B64,{entitled},{now},currentIdentity={track})
        assertNull(reboot.activeStage("front"))
        catalog=envelope(2,listOf(v1.descriptor),revoked=listOf(1));r.refresh();assertNull(r.activeStage("front"))
        assertFalse(r.select("front",id));assertEquals(1,r.snapshot().getJSONArray("installed").length())
    }
    @Test fun emptyManualClearPublishesExactOverrideAndBlocksLateAutoOnlyThisSong(){
        val v1=fixture(1,"free");val catalog=envelope(1,listOf(v1.descriptor))
        val transport=object:WorkshopTransport{override fun getCatalog(canceled:()->Boolean)=catalog;override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=v1.bytes}
        var track=WorkshopTrackIdentity("a","lease","a#1")
        val r=WorkshopRepository(policy,transport,Memory(),B64,{true},{now},currentIdentity={track})
        r.refresh();r.install(id)
        val generation=r.snapshot().getLong("generation")
        assertTrue(r.select("front",null))
        val current=r.snapshot()
        val override=current.getJSONObject("manualOverrides").getJSONObject("front")
        assertEquals("a",override.getString("songKey"));assertEquals("lease",override.getString("sessionId"));assertEquals("a#1",override.getString("epoch"))
        assertTrue(current.getLong("generation")>generation)
        assertFalse(r.selectForSong("front",id,track,current.getLong("generation")))
        track=track.copy(epoch="a#2")
        assertFalse(r.snapshot().getJSONObject("manualOverrides").has("front"))
        assertTrue(r.selectForSong("front",id,track,r.snapshot().getLong("generation")))
    }
    @Test fun staleDirectorFailureCannotClearNewSceneManualOrNextSong(){
        val v1=fixture(1,"free");val catalog=envelope(1,listOf(v1.descriptor))
        val transport=object:WorkshopTransport{override fun getCatalog(canceled:()->Boolean)=catalog;override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=v1.bytes}
        var track=WorkshopTrackIdentity("a","lease","a#1")
        val r=WorkshopRepository(policy,transport,Memory(),B64,{true},{now},currentIdentity={track})
        r.refresh();r.install(id)
        fun generation()=r.snapshot().getLong("generation")
        assertTrue(r.selectForSong("front",id,track,generation(),10L));val old=generation()
        assertFalse(r.clearFailedDirector("front",id,track,old-1,10L))
        assertFalse(r.clearFailedDirector("front",id,track,old,11L))
        assertTrue(r.selectForSong("front",id,track,generation(),11L));val newer=generation()
        assertTrue(newer>old);assertFalse(r.clearFailedDirector("front",id,track,newer,10L))
        assertEquals(id,r.snapshot().getJSONObject("selections").getString("front"))
        r.capabilityChanged();assertTrue(generation()>newer) // unrelated registry revision must not strand this failed owner
        assertTrue(r.clearFailedDirector("front",id,track,newer,11L))
        assertTrue(r.snapshot().getJSONObject("selections").isNull("front"));assertNull(r.activeStage("front"))
        assertTrue(r.selectForSong("front",id,track,generation(),12L));val failedTrack=track
        assertTrue(r.select("front",id));assertFalse(r.clearFailedDirector("front",id,track,generation(),12L))
        assertEquals("manual",r.activeStage("front")?.optString("scope"))
        track=track.copy(epoch="a#2");assertTrue(r.selectForSong("front",id,track,generation(),13L))
        assertFalse(r.clearFailedDirector("front",id,failedTrack,generation(),13L));assertEquals(id,r.activeStage("front")?.optJSONObject("manifest")?.optString("id"))
    }

    @Test fun timedOutDirectorLateCommitCanBeRetiredWithoutClearingAReplacement(){
        val v1=fixture(1,"free");val catalog=envelope(1,listOf(v1.descriptor))
        val transport=object:WorkshopTransport{override fun getCatalog(canceled:()->Boolean)=catalog;override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=v1.bytes}
        val track=WorkshopTrackIdentity("a","lease","a#1")
        val r=WorkshopRepository(policy,transport,Memory(),B64,{true},{now},currentIdentity={track})
        r.refresh();r.install(id)
        fun generation()=r.snapshot().getLong("generation")
        // Simulate the real asynchronous commit arriving after the scene acceptance deadline.
        assertTrue(r.selectForSong("front",id,track,generation(),21L))
        val late=r.activeStage("front")!!.getLong("directorSelectionGeneration")
        assertTrue(r.clearFailedDirector("front",id,track,late,21L));assertNull(r.activeStage("front"))
        assertTrue(r.selectForSong("front",id,track,generation(),22L))
        val newer=r.activeStage("front")!!.getLong("directorSelectionGeneration")
        assertFalse(r.clearFailedDirector("front",id,track,late,21L))
        assertEquals(22L,r.activeStage("front")!!.getLong("directorSceneId"));assertTrue(r.clearFailedDirector("front",id,track,newer,22L))
    }

}
