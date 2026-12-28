package io.github.huleixin.tingyu.workshop

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayInputStream
import java.security.Signature
import java.util.zip.ZipInputStream

// Exercise the exact deliverable ZIPs through repository selection, not synthetic pin values.
class WorkshopThirdBatchFixedTest {
    private val f=WorkshopAbi2Fixtures
    private val slugs=listOf("cinerama","huayu","wave-light","visualizer-jump","zhaixing","cocteau-dreams","letterpress","stellar-stub","sandglint","lizi-665-color-gazette","lizi-663-spring-verse","lizi-664-deep-specimen")
    private data class Pack(val bytes:ByteArray,val files:Map<String,ByteArray>) {
        val manifest=JSONObject(files.getValue("manifest.json").toString(Charsets.UTF_8))
        val id=manifest.getString("id")
    }
    private fun pack(slug:String):Pack {
        val bytes=javaClass.classLoader!!.getResourceAsStream("workshop-third-batch-packages/$slug-v1.zip")!!.use{it.readBytes()}
        val files=linkedMapOf<String,ByteArray>()
        ZipInputStream(ByteArrayInputStream(bytes)).use{zip->while(true){val entry=zip.nextEntry?:break;files[entry.name]=zip.readBytes()}}
        return Pack(bytes,files)
    }
    private fun catalog(sequence:Int,packs:List<Pack>,revoked:Boolean=false):ByteArray {
        val payload=JSONObject().put("schemaVersion",1).put("sequence",sequence).put("issuedAt",f.now).put("expiresAt",f.now+10000).put("channel","test")
            .put("entries",JSONArray(packs.map{f.entry(it.manifest,it.bytes).put("downloadUrl",f.url+it.id)}))
            .put("revoked",JSONArray(if(revoked)packs.map{JSONObject().put("id",it.id).put("versionCode",1)} else emptyList<JSONObject>())).toString().toByteArray()
        val signature=Signature.getInstance("SHA256withECDSA").run{initSign(f.keys.private);update(payload);sign()}
        return JSONObject().put("payload",f.b64.encode(payload)).put("signature",f.b64.encode(signature)).toString().toByteArray()
    }
    private inner class Harness(val packs:List<Pack>) {
        var rights=true
        var current=catalog(1,packs)
        val repo=WorkshopRepository(WorkshopPolicy(618,"test",f.b64.encode(f.keys.public.encoded),f.b64,{it.startsWith(f.url)},setOf("front","rear")),object:WorkshopTransport {
            override fun getCatalog(canceled:()->Boolean)=current
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=packs.single{it.id==entry.id}.bytes
        },WorkshopAbi2Fixtures.Mem(),f.b64,{rights},{f.now},setOf("front","rear"),
            currentIdentity={WorkshopTrackIdentity("silent","test-output","epoch")},targetAllowed={true},
            entryVersionAllowed={target,id,version,hash->target!="rear"||FixedBuiltinReviewed.pinFor(id,version)?.sha==hash},
            parameterAllowed={it!="rear"})
        init{repo.refresh();packs.forEach{repo.install(it.id)}}
    }
    @Test fun exactDeliverablesSelectOnLspAndRespectRevocationAndPro() {
        val packs=slugs.map(::pack);val h=Harness(packs)
        assertEquals(12,h.repo.fixedBuiltinCandidates().rows.size)
        for(p in packs){
            assertTrue(FixedBuiltinReviewed.contains(p.id))
            assertEquals(p.bytes.sha256(),FixedBuiltinReviewed.pinFor(p.id,1)?.sha)
            assertNull(FixedBuiltinReviewed.pinFor(p.id,2))
            assertTrue(h.repo.select("rear",p.id))
            assertEquals(p.id,h.repo.fixedSelectedRear()?.candidate?.id)
            assertEquals(p.id,h.repo.activeFixedDefaultRear()?.getJSONObject("manifest")?.getString("id"))
        }
        assertFalse(FixedBuiltinReviewed.contains("ext:unreviewed.stage"))
        h.rights=false;h.repo.entitlementChanged();assertNull(h.repo.fixedSelectedRear())
        h.rights=true;h.repo.entitlementChanged();assertEquals(12,h.repo.fixedBuiltinCandidates().rows.size)
        h.current=catalog(2,packs,true);h.repo.refresh()
        assertEquals(0,h.repo.fixedBuiltinCandidates().rows.size);assertNull(h.repo.fixedSelectedRear())
    }
    @Test fun repackedButOtherwiseValidDataCannotEnterFixedRear() {
        val original=pack("cinerama");val files=original.files.toMutableMap()
        files["manifest.json"]=JSONObject(original.manifest.toString()).put("name","Repacked fixture").toString().toByteArray()
        val changed=Pack(f.zip(*files.map{it.key to it.value}.toTypedArray()),files)
        val h=Harness(listOf(changed))
        assertTrue(h.repo.select("front",changed.id))
        assertEquals(0,h.repo.fixedBuiltinCandidates().rows.size)
        assertFalse(h.repo.select("rear",changed.id));assertNull(h.repo.fixedSelectedRear())
    }
}
