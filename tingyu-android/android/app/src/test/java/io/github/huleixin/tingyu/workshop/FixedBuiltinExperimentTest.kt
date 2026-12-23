package io.github.huleixin.tingyu.workshop
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.Assume.assumeTrue
import java.io.File
import java.io.ByteArrayInputStream
import java.security.Signature
import java.util.zip.ZipInputStream

class FixedBuiltinExperimentTest {
    private val f=WorkshopAbi2Fixtures
    private val root=System.getProperty("workshop.fixed.v2.fixture")?.let(::File)
    private val sweetRoot=System.getProperty("workshop.fixed.sweet.fixture")?.let(::File)
    private val names=mapOf(WORKSHOP_SCENE_ID to "cloudy.huanjing.zip",WORKSHOP_PIXEL_ID to "zilux.pixel-journey.zip",WORKSHOP_MOON_ID to "folium.moonfall.zip",WORKSHOP_SWEET_ID to "wjk.sweet-lyrics.zip")
    private data class Pack(val id:String,val bytes:ByteArray,val manifest:JSONObject)
    private fun pack(id:String,change:(JSONObject)->Unit={},corruptFont:Boolean=false):Pack{
        val file=(if(id==WORKSHOP_SWEET_ID)sweetRoot else root)?.let{File(it,names.getValue(id))};assumeTrue("Exact reviewed external QA v2 fixture required",file?.isFile==true);val bytes=checkNotNull(file).readBytes();val entries=linkedMapOf<String,ByteArray>()
        ZipInputStream(ByteArrayInputStream(bytes)).use{z->while(true){val e=z.nextEntry?:break;entries[e.name]=z.readBytes()}}
        val m=JSONObject(entries.getValue("manifest.json").toString(Charsets.UTF_8));val before=m.toString();change(m)
        if(corruptFont)entries[WORKSHOP_FONT_NAME]=entries.getValue(WORKSHOP_FONT_NAME).clone().also{it[it.size/2]=(it[it.size/2].toInt() xor 1).toByte()}
        entries["manifest.json"]=m.toString().toByteArray()
        return Pack(id,if(m.toString()==before&&!corruptFont)bytes else f.zip(*entries.entries.map{it.key to it.value}.toTypedArray()),m)
    }
    private fun catalog(seq:Int,packs:List<Pack>,revoked:List<String> = emptyList()):ByteArray{
        val payload=JSONObject().put("schemaVersion",1).put("sequence",seq).put("issuedAt",f.now).put("expiresAt",f.now+10000).put("channel","test")
            .put("entries",JSONArray(packs.map{f.entry(it.manifest,it.bytes).put("downloadUrl",f.url+it.id)}))
            .put("revoked",JSONArray(revoked.map{JSONObject().put("id",it).put("versionCode",packs.single{p->p.id==it}.manifest.getInt("versionCode"))})).toString().toByteArray()
        val sig=Signature.getInstance("SHA256withECDSA").run{initSign(f.keys.private);update(payload);sign()}
        return JSONObject().put("payload",f.b64.encode(payload)).put("signature",f.b64.encode(sig)).toString().toByteArray()
    }
    private inner class Harness(val packs:List<Pack>){
        var rights=true
        var connected=true
        var fixed=true
        var owner=WorkshopTrackIdentity("song-a","output-a","epoch-a")
        var current=catalog(1,packs)
        val repo=WorkshopRepository(WorkshopPolicy(590,"test",f.b64.encode(f.keys.public.encoded),f.b64,{it.startsWith(f.url)},setOf("front","rear")),object:WorkshopTransport{
            override fun getCatalog(canceled:()->Boolean)=current
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=packs.single{it.id==entry.id}.bytes
        },WorkshopAbi2Fixtures.Mem(),f.b64,{rights},{f.now},setOf("front","rear"),
            currentIdentity={owner},targetAllowed={it=="front"||connected},
            entryVersionAllowed={target,id,version,hash->target!="rear"||!fixed||FixedBuiltinReviewed.pins[id]?.let{it.version==version&&it.sha==hash}==true},
            parameterAllowed={it!="rear"||!fixed})
        init{repo.refresh()}
        fun item(p:Pack)=repo.fixedBuiltinCandidate(p.id,p.manifest.getInt("versionCode"),p.bytes.sha256(),repo.fixedBuiltinCandidates().generation)
    }
    @Test fun directorRequiresActualExplicitInstalledRearMode(){
        fun doc(mode:String,configured:Boolean=true,installed:Boolean=true)=JSONObject().put("installed",installed).put("screens",JSONObject().put("rear",JSONObject().put("configured",configured).put("mode",mode)))
        assertFalse(FixedBuiltinReviewed.explicitDirectorEnabled(JSONObject()))
        assertFalse(FixedBuiltinReviewed.explicitDirectorEnabled(JSONObject().put("installed",true)))
        assertFalse(FixedBuiltinReviewed.explicitDirectorEnabled(doc("manual")))
        assertFalse(FixedBuiltinReviewed.explicitDirectorEnabled(doc("smart",configured=false)))
        assertFalse(FixedBuiltinReviewed.explicitDirectorEnabled(doc("random",installed=false)))
        assertTrue(FixedBuiltinReviewed.explicitDirectorEnabled(doc("smart")))
        assertTrue(FixedBuiltinReviewed.explicitDirectorEnabled(doc("random")))
    }
    @Test fun exactFourReviewedPackagesSelectNormallyAndManualPersistsAcrossSong(){
        val packs=names.keys.map{pack(it)};val h=Harness(packs)
        for(p in packs)assertFalse(h.repo.select("rear",p.id))
        h.repo.snapshot().put("installed",h.repo.snapshot().getJSONArray("catalogEntries"))
        assertNull(h.repo.fixedSelectedRear());assertEquals(0,h.repo.fixedBuiltinCandidates().rows.size)
        for(p in packs)h.repo.install(p.id)
        assertEquals(4,h.repo.fixedBuiltinCandidates().rows.size)
        for(p in packs){
            val c=checkNotNull(h.item(p));assertTrue(h.repo.select("rear",p.id))
            val selected=h.repo.fixedSelectedRear()!!
            assertEquals(c.mode,selected.candidate.mode);assertNull(selected.identity)
            assertEquals(p.id,h.repo.activeFixedDefaultRear()!!.getJSONObject("manifest").getString("id"))
            assertTrue(h.repo.snapshot().getJSONArray("installed").let{a->(0 until a.length()).map{a.getJSONObject(it)}.single{it.getJSONObject("manifest").getString("id")==p.id}.getJSONObject("availability").getJSONObject("rear").getBoolean("canUse")})
            h.owner=h.owner.copy(epoch=h.owner.epoch+"-new");assertEquals(selected.candidate.id,h.repo.fixedSelectedRear()?.candidate?.id)
        }
        val retained=h.repo.fixedSelectedRear()!!.candidate.id
        h.connected=false;assertNull(h.repo.fixedSelectedRear());assertFalse(h.repo.select("rear",packs.first().id))
        h.repo.capabilityChanged();h.connected=true;h.repo.capabilityChanged();assertEquals(retained,h.repo.fixedSelectedRear()?.candidate?.id)
        assertTrue(h.repo.select("rear",null));assertNull(h.repo.fixedSelectedRear())
    }
    @Test fun defaultPreviewNoRearParameterWriteAndFrontIndependent(){
        val p=pack(WORKSHOP_SCENE_ID);val h=Harness(listOf(p));h.repo.install(p.id)
        h.fixed=false;assertTrue(h.repo.select("rear",p.id));assertTrue(h.repo.parameter("rear",p.id,"scrollSpeed",150))
        h.fixed=true;h.repo.capabilityChanged()
        assertTrue(h.repo.select("front",p.id));assertTrue(h.repo.parameter("front",p.id,"scrollSpeed",125))
        assertFalse(h.repo.parameter("rear",p.id,"scrollSpeed",175))
        assertEquals(100,h.repo.activeFixedDefaultRear()!!.getJSONObject("parameters").getInt("scrollSpeed"))
        assertEquals(125,h.repo.activeStage("front")!!.getJSONObject("parameters").getInt("scrollSpeed"))
        h.fixed=false;h.repo.capabilityChanged();assertEquals(150,h.repo.activeStage("rear")!!.getJSONObject("parameters").getInt("scrollSpeed"))
    }
    @Test fun autoExactTrackStaleGenerationManualOverrideAndRevocation(){
        val p=pack(WORKSHOP_SCENE_ID);val h=Harness(listOf(p));h.repo.install(p.id)
        val owner=h.owner;val g=h.repo.snapshot().getLong("generation")
        assertFalse(h.repo.selectForSong("rear",p.id,owner.copy(epoch="other"),g))
        assertFalse(h.repo.selectForSong("rear",p.id,owner,g-1))
        assertTrue(h.repo.selectForSong("rear",p.id,owner,g));val s=h.repo.fixedSelectedRear()!!
        assertEquals(owner,s.identity)
        h.owner=owner.copy(epoch="next");assertNull(h.repo.fixedSelectedRear())
        assertTrue(h.repo.select("rear",p.id));assertNull(h.repo.fixedSelectedRear()!!.identity)
        val current=h.repo.snapshot().getLong("generation")
        assertFalse(h.repo.selectForSong("rear",p.id,h.owner,current))
        h.current=catalog(2,listOf(p),listOf(p.id));h.repo.refresh();assertNull(h.repo.fixedSelectedRear());assertNull(h.repo.activeFixedDefaultRear())
    }
    @Test fun wrongTargetVersionAndRepackedHashCannotSelectFixedRear(){
        val wrong=pack(WORKSHOP_PIXEL_ID,change={it.put("targets",JSONArray().put("front"))});val h=Harness(listOf(wrong));h.repo.install(wrong.id)
        assertTrue(h.repo.select("front",wrong.id));assertFalse(h.repo.select("rear",wrong.id))
        val altered=pack(WORKSHOP_MOON_ID,change={it.put("versionCode",999)});val h2=Harness(listOf(altered));h2.repo.install(altered.id)
        assertNull(h2.item(altered));assertFalse(h2.repo.select("rear",altered.id));assertTrue(h2.repo.select("front",altered.id));h2.rights=false;h2.repo.entitlementChanged();assertNull(h2.repo.cachedStage("front"))
    }
    @Test fun sweetActualPinnedFontAndCorruptRemovalReject(){
        val p=pack(WORKSHOP_SWEET_ID);val h=Harness(listOf(p));h.repo.install(p.id);assertTrue(h.repo.select("rear",p.id))
        val selected=h.repo.fixedSelectedRear()!!;assertEquals(1,selected.candidate.version)
        assertEquals(WORKSHOP_SWEET_FONT_SHA256,h.repo.activeFixedDefaultRear()!!.getJSONObject("fontAsset").getString("sha256"))
        assertTrue(h.repo.remove(p.id));assertNull(h.repo.fixedSelectedRear())
        val damaged=pack(WORKSHOP_SWEET_ID,corruptFont=true);val h2=Harness(listOf(damaged));h2.repo.install(damaged.id)
        assertFalse(h2.repo.select("rear",damaged.id));assertNull(h2.repo.fixedSelectedRear())
    }
}
