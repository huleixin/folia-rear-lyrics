package io.github.huleixin.tingyu.workshop

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

/** Original programmatically generated test-only WebP fixtures; never shipped as market art. */
class WorkshopPreviewSecurityTest {
    private val f=WorkshopAbi2Fixtures
    private val lossy=f.b64.decode("UklGRswAAABXRUJQVlA4IMAAAABwEQCdASpAAcgAPp1OpE4lpCOiICgAsBOJaW7hd2EaHAAAE9gHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe9IAAP7/sLjf/w5nXaVY3/3QZZw3q0W4zc5pghsje3x9gWfvlkBAAAAAAAAAAAA=")
    private val lossless=f.b64.decode("UklGRiQAAABXRUJQVlA4TBgAAAAvP8ExEAdQqFLUsoABAEX6/58i+p/6/2c=")
    private val alpha=f.b64.decode("UklGRvgAAABXRUJQVlA4WAoAAAAQAAAAPwEAxwAAQUxQSBIAAAABB1DAiAgAKNL//xTR/9T/PwNWUDggwAAAAHARAJ0BKkAByAA+nU6kTiWkI6IgKACwE4lpbuF3YRocAAAT2Ae+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych70gAA/v+wuN//DmddpVjf/dBlnDerRbjNzmmCGyN7fH2BZ++WQEAAAAAAAAAAAA==")
    private val wrongSize=f.b64.decode("UklGRtIAAABXRUJQVlA4IMYAAAAQEgCdASpBAcgAPp1OpE4lpCOiICgAsBOJaW7hd2EaHAAAE9gHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJiAA/v+wuN//DmddpVjf/dBlnDerRbjNzmmB4PN7fH2BV2+WQEAAAAAAAAAAAAA=")
    private fun metadata(bytes:ByteArray)=JSONObject().put("mime","image/webp").put("width",320).put("height",200).put("sha256",bytes.sha256()).put("base64",f.b64.encode(bytes))
    private fun sweetEntry():JSONObject {
        val stage="""{"renderer":"sweet-lyrics-v1","font":"font.woff2"}""".toByteArray()
        return f.entry(f.sweetManifest().put("files",f.files(stage)),byteArrayOf(1))
    }
    @Test fun supportsExactStaticThreeCodecContainersAndRejectsBadHeader(){
        listOf(lossy,lossless,alpha).forEach{validateWorkshopPreviewWebP(it)}
        f.reject("preview_dimensions"){validateWorkshopPreviewWebP(wrongSize)}
        f.reject("preview_format"){validateWorkshopPreviewWebP(lossy.clone().apply{this[0]=0})}
        f.reject("preview_format"){validateWorkshopPreviewWebP(alpha.clone().apply{this[20]=2})}
        f.reject("preview_size"){validateWorkshopPreviewWebP(ByteArray(WORKSHOP_PREVIEW_LIMIT+1))}
        f.reject("preview_format"){validateWorkshopPreviewWebP(lossy+0.toByte())}
        f.reject("preview_chunks"){validateWorkshopPreviewWebP(lossy.clone().apply{this[12]='X'.code.toByte()})}
    }
    @Test fun signedMetadataFixedIdsCanonicalHashAndLegacyAbsence(){
        val e=sweetEntry().put("preview",metadata(lossy));val verified=f.policy().entry(e)
        assertEquals("image/webp",verified.preview?.mime);assertEquals(lossy.sha256(),verified.preview?.hash);assertEquals(f.b64.encode(lossy),verified.preview?.base64)
        assertNull(f.policy().entry(sweetEntry()).preview)
        f.reject("preview_integrity"){f.policy().entry(sweetEntry().put("preview",metadata(lossy).put("sha256","0".repeat(64))))}
        f.reject("preview_format"){f.policy().entry(sweetEntry().put("preview",metadata(lossy).put("mime","image/svg+xml")))}
        f.reject("preview_format"){f.policy().entry(sweetEntry().put("preview",metadata(lossy).put("width",321)))}
        f.reject("preview_dimensions"){f.policy().entry(sweetEntry().put("preview",metadata(wrongSize)))}
        f.reject("schema"){f.policy().entry(sweetEntry().put("preview",metadata(ByteArray(WORKSHOP_PREVIEW_LIMIT+1))))}
        f.reject("preview_base64"){f.policy().entry(sweetEntry().put("preview",metadata(lossy).put("base64",f.b64.encode(lossy).dropLast(1))))}
        val stage="""{"renderer":"lyrics-geometry-v1","color":"#AABBCC","accentColor":"#112233","backgroundColor":"#000000","shape":"circle"}""".toByteArray()
        val legacy=f.entry(f.geometryManifest(stage),byteArrayOf(1));assertNull(f.policy().entry(legacy).preview)
        f.reject("preview_target"){f.policy().entry(legacy.put("preview",metadata(lossy)))}
        val envelope=f.envelope(1,e);assertEquals(lossy.sha256(),f.policy().catalog(envelope,f.now).entries.single().preview?.hash)
    }
    @Test fun repositoryPublishesBytesFromVerifiedSignedCatalogOnly(){
        val e=sweetEntry().put("preview",metadata(alpha));val envelope=f.envelope(1,e);val transport=object:WorkshopTransport{
            override fun getCatalog(canceled:()->Boolean)=envelope
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=error("No package download for thumbnails")
        }
        val repo=WorkshopRepository(f.policy(),transport,WorkshopAbi2Fixtures.Mem(),f.b64,{false},{f.now})
        repo.refresh();val row=repo.snapshot().getJSONArray("catalogEntries").getJSONObject(0)
        assertEquals(alpha.sha256(),row.getJSONObject("preview").getString("sha256"))
        assertEquals(f.b64.encode(alpha),row.getJSONObject("preview").getString("base64"));assertNull(repo.activeStage("front"));assertEquals(0L,repo.snapshot().getLong("localBytes"))
    }
}

/** Same signed repository path for compiled ABI2 stage package upgrades and cancellation. */
internal object WorkshopAbi2UpdateFixture {
    private val f=WorkshopAbi2Fixtures
    fun exercise(m:JSONObject,data:Map<String,ByteArray>){
        val id=m.getString("id")
        val first=JSONObject(m.toString()).put("versionCode",1).put("versionName","1.0-qa")
        val second=JSONObject(m.toString()).put("versionCode",2).put("versionName","2.0-qa")
        fun zip(manifest:JSONObject)=f.zip("manifest.json" to manifest.toString().toByteArray(),*data.entries.map{it.key to it.value}.toTypedArray())
        val zip1=zip(first);val zip2=zip(second)
        val entry1=f.entry(first,zip1);val entry2=f.entry(second,zip2)
        var catalog=f.envelope(1,entry1);var served=zip1; var cancel=false
        lateinit var repo:WorkshopRepository
        val transport=object:WorkshopTransport{
            override fun getCatalog(canceled:()->Boolean)=catalog
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit):ByteArray{
                if(cancel){progress(1);repo.cancel(id);assertTrue(canceled());throw WorkshopException("canceled")}
                progress(served.size);return served
            }
        }
        val p=WorkshopAbi2Fixtures.Mem()
        fun newRepo()=WorkshopRepository(f.policy(),transport,p,f.b64,{false},{f.now},setOf("front","rear"))
        repo=newRepo();repo.refresh();repo.install(id);assertTrue(repo.select("front",id));assertTrue(repo.select("rear",id))
        fun active(target:String)=repo.activeStage(target)?.getJSONObject("manifest")?.getInt("versionCode")
        fun installed()=repo.snapshot().getJSONArray("installed").getJSONObject(0).getJSONObject("manifest").getInt("versionCode")
        fun job()=repo.snapshot().getJSONArray("jobs").let{a->(0 until a.length()).map{a.getJSONObject(it)}.single{it.getString("id")==id}}
        assertEquals(1,active("front"));assertEquals(1,installed())
        catalog=f.envelope(2,entry2);repo.refresh();served=zip2;cancel=true;repo.install(id)
        assertEquals("canceled",job().getString("phase"));assertEquals(1,active("front"));assertEquals(1,active("rear"));assertEquals(1,installed())
        cancel=false;served=zip2.clone().apply{this[lastIndex]=(this[lastIndex].toInt() xor 1).toByte()};repo.install(id)
        assertEquals("failed",job().getString("phase"));assertEquals("package_integrity",job().getString("errorCode"));assertEquals(1,active("front"));assertEquals(1,active("rear"));assertEquals(1,installed())
        served=zip2;repo.install(id);assertEquals("installed",job().getString("phase"));assertEquals(2,installed());assertEquals(1,active("front"));assertEquals(1,active("rear"))
        repo=newRepo();repo.initialize();assertEquals(1,active("front"));assertEquals(1,active("rear"));assertEquals(2,installed())
        assertTrue(repo.select("front",id));assertEquals(2,active("front"));assertEquals(1,active("rear"))
        assertTrue(repo.select("rear",id));assertEquals(2,active("rear"))
        assertTrue(repo.remove(id));assertNull(repo.activeStage("front"));assertNull(repo.activeStage("rear"));assertEquals(0L,repo.snapshot().getLong("localBytes"))
    }
}

class WorkshopAbi2UpdateTest {
    @Test fun sceneV2CancelCorruptRetainThenExplicitUpgradeAndUninstall(){
        val f=WorkshopAbi2Fixtures
        val stage="""{"renderer":"scene-shift-v1"}""".toByteArray()
        val settings=org.json.JSONArray("""[{"id":"transparentBackground","type":"bool","default":false},{"id":"sceneSet","type":"enum","values":["auto","note","strands","clip","cycle"],"default":"auto"},{"id":"transitions","type":"enum","values":["auto","wipe","pull","blinds","glitch","off"],"default":"auto"},{"id":"intensity","type":"enum","values":["calm","normal","chaotic"],"default":"normal"},{"id":"scrollSpeed","type":"number","min":0,"max":200,"step":5,"default":100},{"id":"countdown","type":"bool","default":true},{"id":"lyricScale","type":"number","min":75,"max":130,"step":5,"default":100},{"id":"showImpression","type":"bool","default":true},{"id":"showMarks","type":"bool","default":true},{"id":"showFolio","type":"bool","default":true},{"id":"showDecor","type":"bool","default":true},{"id":"showGrain","type":"bool","default":true},{"id":"showLight","type":"bool","default":true},{"id":"accentColor","type":"color","default":"#c7362f"}]""")
        val manifest=f.geometryManifest(stage).put("id",WORKSHOP_SCENE_ID).put("schemaVersion",2).put("hostApi",2).put("entryType","declarative-v2").put("minAppVersionCode",584).put("license","AGPL-3.0").put("settings",settings)
        WorkshopAbi2UpdateFixture.exercise(manifest,mapOf("stage.json" to stage))
    }
}
