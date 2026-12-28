package io.github.huleixin.tingyu.workshop

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

// Same synthetic data packages as the TypeScript boundary tests; no production key or media.
class WorkshopThirdBatchTest {
    private val f=WorkshopAbi2Fixtures
    private fun documents():List<JSONObject> {
        val text=javaClass.classLoader!!.getResourceAsStream("workshop-third-batch-manifests.json")!!.bufferedReader(Charsets.UTF_8).use{it.readText()}
        val array=JSONArray(text);return (0 until array.length()).map{array.getJSONObject(it)}
    }
    private fun policy(host:Int=610)=WorkshopPolicy(host,"test",f.b64.encode(f.keys.public.encoded),f.b64,{it.startsWith(f.url)},setOf("front","rear"))
    @Test fun exactCrossPlatformSchemasAndPackagesAreAdmittedOnlyOnNewHost(){
        assertEquals(12,documents().size)
        for(m in documents()){
            val min=m.getInt("minAppVersionCode");val p=policy(min);val parsed=p.manifest(m);assertTrue(parsed.compatible);assertFalse(policy(min-1).manifest(m).compatible)
            val params=WorkshopPolicy.parameters(parsed,JSONObject());assertEquals(m.getJSONArray("settings").length(),params.length())
            val stage=JSONObject().put("renderer",WorkshopThirdBatch.renderer(parsed.id));val bytes=stage.toString().toByteArray()
            m.put("files",JSONArray().put(JSONObject().put("path","stage.json").put("sha256",bytes.sha256()).put("size",bytes.size)))
            val zip=f.zip("manifest.json" to m.toString().toByteArray(),"stage.json" to bytes)
            assertEquals(parsed.id,p.unpack(p.entry(f.entry(m,zip)),zip).manifest.id)
            f.reject{p.manifest(copyJson(m).put("versionCode",2))}
            f.reject{p.manifest(copyJson(m).put("minAppVersionCode",min-1))}
            f.reject{p.manifest(copyJson(m).put("access","free"))}
            f.reject{p.manifest(copyJson(m).put("schemaVersion",1).put("hostApi",1).put("entryType","declarative-v1"))}
            f.reject{p.manifest(copyJson(m).also{it.getJSONArray("settings").getJSONObject(0).put("default","javascript")})}
        }
    }
}
