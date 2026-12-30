package io.github.huleixin.tingyu.workshop

import io.github.huleixin.tingyu.ThemeWorkshopProjection
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayInputStream
import java.security.Signature
import java.util.zip.ZipInputStream

/** Real frozen fourth-batch ZIPs, independent signed synthetic catalogues, no production grants. */
class WorkshopStableV4MigrationTest {
    private val f=WorkshopAbi2Fixtures
    private val host="https://feedback.20262000.xyz/api/stage-workshop/"
    private data class Pack(val bytes:ByteArray,val manifest:JSONObject) { val id=manifest.getString("id") }
    private fun pack(slug:String):Pack {
        val bytes=javaClass.classLoader!!.getResourceAsStream("workshop-third-batch-packages/$slug-v1.zip")!!.use{it.readBytes()}
        ZipInputStream(ByteArrayInputStream(bytes)).use { z -> while(true) {
            val e=z.nextEntry?:break
            if(e.name=="manifest.json")return Pack(bytes,JSONObject(z.readBytes().toString(Charsets.UTF_8)))
        } };error("manifest_not_found")
    }
    private val slugs=listOf("letterpress","stellar-stub","sandglint","lizi-665-color-gazette","lizi-663-spring-verse","lizi-664-deep-specimen")
    private fun url(namespace:String,p:Pack)=host+namespace+"/packages/"+p.id.replace(":","%3A")+"/1"
    private fun signed(seq:Long,namespace:String,packs:List<Pack>,channel:String="stable",wrongHash:Boolean=false,revoked:Boolean=false):ByteArray {
        val entries=JSONArray(packs.map{p->f.entry(p.manifest,p.bytes).put("downloadUrl",url(namespace,p)).also{if(wrongHash)it.put("sha256","f".repeat(64))}})
        val payload=JSONObject().put("schemaVersion",1).put("sequence",seq).put("issuedAt",f.now).put("expiresAt",f.now+10000)
            .put("channel",channel).put("entries",entries).put("revoked",JSONArray(if(revoked)packs.map{JSONObject().put("id",it.id).put("versionCode",1)}else emptyList<JSONObject>())).toString().toByteArray()
        val sig=Signature.getInstance("SHA256withECDSA").run{initSign(f.keys.private);update(payload);sign()}
        return JSONObject().put("payload",f.b64.encode(payload)).put("signature",f.b64.encode(sig)).toString().toByteArray()
    }
    private fun policy(version:Int,namespace:String,stableV4:Boolean=false,channel:String="stable")=WorkshopPolicy(version,channel,
        f.b64.encode(f.keys.public.encoded),f.b64,{it.startsWith(host+namespace+"/packages/")},setOf("front","rear"),stableV4Catalogue=stableV4)

    @Test fun realOfficialSixRequire627StableV4SequenceAndExactPinnedHashes() {
        val packs=slugs.map(::pack);val good=signed(5_000_000_001,"stable-v4",packs)
        val official=policy(627,"stable-v4",true)
        assertEquals(6,official.catalog(good,f.now).entries.size)
        assertTrue(runCatching{policy(626,"stable-v4",true).catalog(good,f.now)}.isFailure)
        assertTrue(runCatching{policy(627,"stable-v3").catalog(signed(3_000_000_001,"stable-v3",packs),f.now)}.isFailure)
        assertTrue(runCatching{official.catalog(signed(4_000_000_001,"stable-v4",packs),f.now)}.isFailure)
        assertTrue(runCatching{official.catalog(signed(5_000_000_001,"stable-v4",packs,channel="private_beta"),f.now)}.isFailure)
        assertTrue(runCatching{official.catalog(signed(5_000_000_001,"stable-v4",packs,wrongHash=true),f.now)}.isFailure)
        for(entry in official.catalog(good,f.now).entries){val p=packs.single{it.id==entry.id};assertEquals(FixedBuiltinReviewed.pinFor(entry.id,1)?.sha,p.bytes.sha256());assertEquals(entry.id,official.unpack(entry,p.bytes).manifest.id)}
    }

    @Test fun publicEntryGateCannotOpenPrivateLedgerWhenChannelChanges() {
        val id=pack(slugs.first()).id
        fun allowed(store:String,selected:String,host:Int,expiry:Long?)=fourthEntryAccessAllowed(id,store,selected,host,expiry,f.now)
        assertTrue(allowed("stable-v4","stable-v4",627,null))
        assertFalse(allowed("stable-v4","stable-v4",626,null))
        assertFalse(allowed("stable-v4","private_beta-v4",627,f.now+10))
        assertFalse(allowed("private_beta-v4","stable-v4",627,f.now+10))
        assertFalse(allowed("private_beta-v4","private_beta-v4",627,null))
        assertFalse(allowed("private_beta-v4","private_beta-v4",627,f.now))
        assertTrue(allowed("private_beta-v4","private_beta-v4",627,f.now+10))
        assertTrue(allowed("private_beta-v4","private_beta-v4",627,0))
    }
    @Test fun migratedStableV3SelectionAndPresetStayActiveAndOnlyPaidUsersUseTheSixNewPacks() {
        val old=pack("cinerama");val fresh=slugs.map(::pack);var paid=true;var downloads=0;var bytes=signed(3_000_000_001,"stable-v3",listOf(old))
        val transport=object:WorkshopTransport {
            override fun getCatalog(canceled:()->Boolean)=bytes
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=(listOf(old)+fresh).single{it.id==entry.id}.bytes.also{downloads++}
        }
        val oldLedger=WorkshopAbi2Fixtures.Mem();val v4Ledger=WorkshopAbi2Fixtures.Mem()
        val v3=policy(617,"stable-v3");val v4=policy(627,"stable-v4",true)
        val before=WorkshopRepository(v3,transport,oldLedger,f.b64,{paid},{f.now},setOf("front","rear"))
        before.refresh();before.install(old.id);assertTrue(before.select("front",old.id));assertTrue(before.select("rear",old.id));assertTrue(before.parameter("front",old.id,"fontScale",1.2))
        val exactPrior=oldLedger.bytes!!.clone()
        var rearMode="shizuku"
        val repo=WorkshopRepository(v4,transport,v4Ledger,f.b64,{paid},{f.now},setOf("front","rear"),legacyCatalogueLedger=oldLedger,legacyCataloguePolicy=v3,minimumCatalogueSequence=5_000_000_000L,
            entryVersionAllowed={target,id,version,hash->target!="rear"||rearMode!="lsp"||FixedBuiltinReviewed.pinFor(id,version)?.sha==hash},
            entryManifestAllowed={target,manifest,stage->target!="rear"||rearMode!="theme"||ThemeWorkshopProjection.acceptsThemePackage(manifest,stage)})
        repo.initialize();assertEquals(old.id,repo.cachedStage("front")?.optJSONObject("manifest")?.optString("id"));assertEquals(1.2,repo.cachedStage("front")!!.getJSONObject("parameters").getDouble("fontScale"),.001)
        assertArrayEquals(exactPrior,oldLedger.bytes);assertEquals(1,downloads)
        bytes=signed(5_000_000_001,"stable-v4",listOf(old)+fresh);repo.refresh();assertEquals(7,repo.snapshot().getJSONArray("catalogEntries").length())
        for(p in fresh){repo.install(p.id);assertTrue(repo.select("front",p.id));assertTrue(repo.select("rear",p.id));assertEquals(p.id,repo.cachedStage("rear")!!.getJSONObject("manifest").getString("id"));assertEquals(p.id,repo.fixedSelectedRear()?.candidate?.id)
            rearMode="theme";repo.capabilityChanged();val theme=repo.cachedStage("rear")!!;assertEquals(p.id,theme.getJSONObject("manifest").getString("id"));assertTrue(ThemeWorkshopProjection.acceptsThemePackage(theme.getJSONObject("manifest"),theme.getJSONObject("stage")))
            rearMode="lsp";repo.capabilityChanged();assertEquals(p.id,repo.fixedSelectedRear()?.candidate?.id)
            rearMode="shizuku";repo.capabilityChanged();assertEquals(p.id,repo.cachedStage("rear")!!.getJSONObject("manifest").getString("id"))}
        assertEquals(7,downloads);assertArrayEquals(exactPrior,oldLedger.bytes)
        paid=false;repo.entitlementChanged();assertNull(repo.cachedStage("front"));assertNull(repo.cachedStage("rear"));assertFalse(repo.select("front",fresh.first().id))
        paid=true;repo.entitlementChanged();bytes=signed(5_000_000_002,"stable-v4",listOf(old)+fresh,revoked=true);repo.refresh();assertNull(repo.cachedStage("rear"));assertFalse(repo.select("rear",fresh.last().id))
    }
}
