package io.github.huleixin.tingyu.workshop

import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import io.github.huleixin.tingyu.pro.UnifiedProGrant
import io.github.huleixin.tingyu.stagepro.WorkshopDirector
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.Assume.assumeTrue
import java.io.File
import java.util.zip.ZipFile
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.security.Signature
import java.security.KeyPairGenerator
import java.security.spec.ECGenParameterSpec
import androidx.test.core.app.ApplicationProvider
import android.content.Context
import io.github.huleixin.tingyu.update.UpdateStateStore

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class WorkshopOptionBEntitlementMatrixTest {
    private val f = WorkshopAbi2Fixtures
    private val now = f.now
    private val sceneId = WORKSHOP_SCENE_ID
    private val stageJson = """{"renderer":"scene-shift-v1"}""".toByteArray()

    private fun sceneManifest(access: String): JSONObject =
        f.geometryManifest(stageJson)
            .put("id", sceneId)
            .put("versionCode", if (access == "free") 2 else 3)
            .put("schemaVersion", 2)
            .put("hostApi", 2)
            .put("entryType", "declarative-v2")
            .put("minAppVersionCode", 584)
            .put("license", "AGPL-3.0")
            .put("access", access)
            .put(
                "settings",
                JSONArray(
                    """[{"id":"transparentBackground","type":"bool","default":false},{"id":"sceneSet","type":"enum","values":["auto","note","strands","clip","cycle"],"default":"auto"},{"id":"transitions","type":"enum","values":["auto","wipe","pull","blinds","glitch","off"],"default":"auto"},{"id":"intensity","type":"enum","values":["calm","normal","chaotic"],"default":"normal"},{"id":"scrollSpeed","type":"number","min":0,"max":200,"step":5,"default":100},{"id":"countdown","type":"bool","default":true},{"id":"lyricScale","type":"number","min":75,"max":130,"step":5,"default":100},{"id":"showImpression","type":"bool","default":true},{"id":"showMarks","type":"bool","default":true},{"id":"showFolio","type":"bool","default":true},{"id":"showDecor","type":"bool","default":true},{"id":"showGrain","type":"bool","default":true},{"id":"showLight","type":"bool","default":true},{"id":"accentColor","type":"color","default":"#c7362f"}]""",
                ),
            )

    /** Distinct trust roots and immutable resource identities; old preference data never transfers authority. */
    @Test
    fun verifiedLegacySettingsMigrateOnlyAfterExplicitStableInstallAndNeverSelect() {
        val betaKey=KeyPairGenerator.getInstance("EC").apply{initialize(ECGenParameterSpec("secp256r1"))}.generateKeyPair()
        val stableKey=KeyPairGenerator.getInstance("EC").apply{initialize(ECGenParameterSpec("secp256r1"))}.generateKeyPair()
        val betaManifest=sceneManifest("free")
        // The product ZIP is not a checked-in test asset or part of the corresponding source archive.
        val exactStable=System.getenv("TINGYU_WORKSHOP_QA_SCENE_ZIP")?.let(::File)
        assumeTrue("Set TINGYU_WORKSHOP_QA_SCENE_ZIP to the authorized local v3 resource",exactStable!=null&&exactStable.isFile)
        val stableZip=exactStable!!.readBytes()
        assertEquals(FixedBuiltinReviewed.pins.getValue(sceneId).sha,stableZip.sha256())
        val stableManifest=ZipFile(exactStable).use{z->JSONObject(z.getInputStream(z.getEntry("manifest.json")).reader().readText())}
        assertEquals("pro",stableManifest.getString("access"))
        val betaZip=f.zip("manifest.json" to betaManifest.toString().toByteArray(),"stage.json" to stageJson)
        val betaUrl="https://fixture.invalid/beta/"
        val stableUrl="https://fixture.invalid/stable/"
        fun signed(channel:String,key:java.security.KeyPair,manifest:JSONObject,zip:ByteArray,url:String,seq:Int,revoked:Boolean=false):ByteArray {
            val entry=JSONObject().put("manifest",manifest).put("downloadUrl",url+"resource").put("size",zip.size).put("sha256",zip.sha256())
            val body=JSONObject().put("schemaVersion",1).put("sequence",seq).put("issuedAt",now).put("expiresAt",now+10000)
                .put("channel",channel).put("entries",JSONArray().put(entry)).put("revoked",JSONArray().also{if(revoked)it.put(JSONObject().put("id",sceneId).put("versionCode",manifest.getInt("versionCode")))})
                .toString().toByteArray()
            val signature=Signature.getInstance("SHA256withECDSA").run{initSign(key.private);update(body);sign()}
            return JSONObject().put("payload",f.b64.encode(body)).put("signature",f.b64.encode(signature)).toString().toByteArray()
        }
        val betaEnvelope=signed("private_beta",betaKey,betaManifest,betaZip,betaUrl,88)
        var stableEnvelope=signed("stable",stableKey,stableManifest,stableZip,stableUrl,2)
        val betaPolicy=WorkshopPolicy(600,"private_beta",f.b64.encode(betaKey.public.encoded),f.b64,{it.startsWith(betaUrl)},setOf("front","rear"))
        val stablePolicy=WorkshopPolicy(600,"stable",f.b64.encode(stableKey.public.encoded),f.b64,{it.startsWith(stableUrl)},setOf("front","rear"))
        f.reject { stablePolicy.catalog(betaEnvelope,now) }
        f.reject { betaPolicy.catalog(stableEnvelope,now) }
        val betaDisk=WorkshopAbi2Fixtures.Mem()
        val stableDisk=WorkshopAbi2Fixtures.Mem()
        val betaTransport=object:WorkshopTransport{
            override fun getCatalog(canceled:()->Boolean)=betaEnvelope
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit)=betaZip
        }
        val writer=WorkshopRepository(betaPolicy,betaTransport,betaDisk,f.b64,{true},{now},setOf("front","rear"))
        writer.refresh();writer.install(sceneId)
        assertTrue(writer.select("front",sceneId));assertTrue(writer.select("rear",sceneId))
        assertTrue(writer.parameter("front",sceneId,"scrollSpeed",165))
        assertTrue(writer.parameter("rear",sceneId,"scrollSpeed",85))
        val oldBytes=betaDisk.read()!!
        val readOnly=object:WorkshopPersistence{
            override fun read()=betaDisk.read()
            override fun replace(bytes:ByteArray){throw AssertionError("private ledger must not be written")}
        }
        val reader=WorkshopRepository(betaPolicy,betaTransport,readOnly,f.b64,{false},{now},setOf("front","rear"))
        var entitled=false;var online=true;var corrupt=false;var calls=0;var migrations=0
        val stableTransport=object:WorkshopTransport{
            override fun getCatalog(canceled:()->Boolean)=stableEnvelope
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit):ByteArray{
                calls++;if(!online)throw WorkshopException("network_dns")
                return if(corrupt)stableZip.clone().also{it[0]=(it[0].toInt() xor 1).toByte()} else stableZip
            }
        }
        fun stableRepo()=WorkshopRepository(stablePolicy,stableTransport,stableDisk,f.b64,{entitled},{now},setOf("front","rear"),
            legacyParameters={id->migrations++;reader.legacyParameterOverrides(id)})
        var repo=stableRepo()
        repo.refresh();repo.install(sceneId);assertEquals(0,calls);assertEquals(0,migrations)
        entitled=true;online=false;repo.install(sceneId);assertEquals(0,migrations);assertEquals(0,repo.snapshot().getJSONArray("installed").length())
        online=true;corrupt=true;repo.install(sceneId);assertEquals(0,migrations);assertEquals(0,repo.snapshot().getJSONArray("installed").length())
        corrupt=false;repo.install(sceneId);assertEquals(1,migrations)
        assertEquals(1,repo.snapshot().getJSONArray("installed").length())
        assertTrue(repo.snapshot().getJSONObject("selections").isNull("front"));assertTrue(repo.snapshot().getJSONObject("selections").isNull("rear"))
        assertTrue(repo.select("front",sceneId));assertTrue(repo.select("rear",sceneId))
        assertEquals(165,repo.activeStage("front")!!.getJSONObject("parameters").getInt("scrollSpeed"))
        assertEquals(85,repo.activeStage("rear")!!.getJSONObject("parameters").getInt("scrollSpeed"))
        assertTrue(repo.parameter("front",sceneId,"scrollSpeed",120))
        assertTrue(repo.remove(sceneId));repo.install(sceneId);assertEquals(1,migrations)
        repo=stableRepo();repo.initialize();assertTrue(repo.select("front",sceneId))
        assertEquals(120,repo.activeStage("front")!!.getJSONObject("parameters").getInt("scrollSpeed"))
        entitled=false;repo.entitlementChanged();assertNull(repo.activeStage("front"));assertFalse(repo.select("front",sceneId))
        entitled=true;repo.entitlementChanged();assertTrue(repo.select("front",sceneId))
        stableEnvelope=signed("stable",stableKey,stableManifest,stableZip,stableUrl,3,true);repo.refresh()
        assertNull(repo.activeStage("front"));assertFalse(repo.select("front",sceneId))
        assertTrue(oldBytes.contentEquals(betaDisk.read()!!))
    }

    @Test
    fun finitePrivateWorkshopHostMatrix() {
        val appId=io.github.huleixin.tingyu.update.UpdateTrustAnchors.APP_ID
        for(host in listOf(617,618,619,620))for(channel in listOf("stable","private_beta","testing")){
            assertEquals(host in listOf(618,619)&&channel=="private_beta",WorkshopOnlineBootstrap.privateV4NamespaceEligible(false,appId,host,channel))
            assertFalse(WorkshopOnlineBootstrap.privateV4NamespaceEligible(true,appId,host,channel))
            assertFalse(WorkshopOnlineBootstrap.privateV4NamespaceEligible(false,"invalid.package",host,channel))
        }
    }

    @Test
    fun ordinaryWorkshopResourceChannelDoesNotTrackApkPreference() {
        val context=ApplicationProvider.getApplicationContext<Context>()
        val store=UpdateStateStore(context)
        val old=store.getPreferredChannel("stable")
        try {
            for(channel in listOf("stable","private_beta","testing","stable")){
                store.setPreferredChannel(channel)
                assertEquals("stable",WorkshopOnlineBootstrap.activeChannel(context))
                val expectedNamespace=if(!io.github.huleixin.tingyu.BuildConfig.DEBUG&&context.packageName==io.github.huleixin.tingyu.update.UpdateTrustAnchors.APP_ID&&(io.github.huleixin.tingyu.BuildConfig.VERSION_CODE==618||io.github.huleixin.tingyu.BuildConfig.VERSION_CODE==619)&&channel=="private_beta")"private_beta-v4" else "stable"
                assertEquals(expectedNamespace,WorkshopOnlineBootstrap.catalogueNamespace(context))
            }
        } finally {store.setPreferredChannel(old)}
    }

    @Test
    fun entitlementPolicyMatrixEnforcesUnifiedPaidProOnly() {
        val future = now + 86_400_000L
        val past = now - 60_000L

        // 1. Free / unauthenticated
        assertFalse(workshopProEntitled(ProEntitlementRecord(), now))

        // 2. Standalone Sound Pro (yearly or lifetime) -> denied
        assertFalse(
            workshopProEntitled(
                ProEntitlementRecord(
                    accountId = "acc_sound",
                    deviceToken = "tok_1",
                    tier = "pro",
                    isPro = true,
                    isLifetime = true,
                    entitlementSource = "paid_pro",
                ),
                now,
            ),
        )

        // 3. Standalone Hi-Fi Pro -> denied
        assertFalse(
            workshopProEntitled(
                ProEntitlementRecord(
                    accountId = "acc_hifi",
                    deviceToken = "tok_2",
                    hifiProActive = true,
                    hifiIsLifetime = true,
                    hifiSource = "hifi_card",
                ),
                now,
            ),
        )

        // 4. Standalone Rear Quality -> denied
        assertFalse(
            workshopProEntitled(
                ProEntitlementRecord(
                    accountId = "acc_rear",
                    deviceToken = "tok_3",
                    rearQualitySource = "rear_card",
                    rearQualityExpiresAtMs = 0L,
                ),
                now,
            ),
        )

        // 5. Sound Pro + Hi-Fi Pro purchased separately (hifiSource != full_pro) -> denied
        assertFalse(
            workshopProEntitled(
                ProEntitlementRecord(
                    accountId = "acc_split",
                    deviceToken = "tok_4",
                    tier = "pro",
                    isPro = true,
                    isLifetime = true,
                    entitlementSource = "paid_pro",
                    hifiProActive = true,
                    hifiIsLifetime = true,
                    hifiSource = "hifi_card",
                ),
                now,
            ),
        )

        // 6. Promo trial -> denied
        assertFalse(
            workshopProEntitled(
                ProEntitlementRecord(
                    accountId = "acc_promo",
                    deviceToken = "tok_5",
                    tier = "pro",
                    isPro = true,
                    promoCampaignId = "promo_1",
                    promoExpiresAtMs = future,
                    entitlementSource = "promo_trial",
                    hifiProActive = true,
                    hifiExpiresAtMs = future,
                    hifiSource = "full_pro",
                ),
                now,
            ),
        )

        // 7. Internal tester -> denied even with lifetime/full_pro flags
        assertFalse(
            workshopProEntitled(
                ProEntitlementRecord(
                    accountId = "acc_tester",
                    deviceToken = "tok_6",
                    tier = "pro",
                    isPro = true,
                    isLifetime = true,
                    isInternalTester = true,
                    entitlementSource = "internal_test",
                    hifiProActive = true,
                    hifiIsLifetime = true,
                    hifiSource = "full_pro",
                ),
                now,
            ),
        )

        // 8. Expired unified Pro annual card -> denied (even offline)
        assertFalse(
            workshopProEntitled(
                ProEntitlementRecord(
                    accountId = "acc_exp",
                    deviceToken = "tok_7",
                    tier = "pro",
                    isPro = true,
                    isLifetime = false,
                    proExpiresAtMs = past,
                    entitlementSource = "paid_pro",
                    hifiProActive = true,
                    hifiIsLifetime = false,
                    hifiExpiresAtMs = past,
                    hifiSource = "full_pro",
                ),
                now,
            ),
        )

        // 9. Active unified Pro annual (full-year), lifetime (full-life), and legacy full_pro combo -> granted (including offline!)
        val annual = ProEntitlementRecord(
            accountId = "acc_yr",
            deviceToken = "tok_8",
            tier = "pro",
            isPro = true,
            isLifetime = false,
            proExpiresAtMs = future,
            entitlementSource = "paid_pro",
            hifiProActive = true,
            hifiIsLifetime = false,
            hifiExpiresAtMs = future,
            hifiSource = "full_pro",
            stageProExpiresAtMs = future,
            unifiedProGrant = UnifiedProGrant(true,false,future,"paid_full_pro",now-100),
        )
        assertTrue(workshopProEntitled(annual, now))

        val lifetime = annual.copy(
            accountId = "acc_life",
            isLifetime = true,
            proExpiresAtMs = 0L,
            hifiIsLifetime = true,
            hifiExpiresAtMs = 0L,
            stageProExpiresAtMs = -1L,
            unifiedProGrant = UnifiedProGrant(true,true,null,"paid_full_pro",now-100),
        )
        assertTrue(workshopProEntitled(lifetime, now))
        assertTrue(workshopProEntitled(lifetime.copy(isInternalTester=true, entitlementSource="internal_test",hifiSource="internal_test"),now))
        assertFalse(workshopProEntitled(lifetime.copy(unifiedProGrant=null),now))
        assertFalse(workshopProEntitled(lifetime.copy(deviceToken=""),now))
        assertFalse(workshopProEntitled(annual,future))
        assertFalse(workshopProEntitled(lifetime,now+UnifiedProGrant.MAX_OFFLINE_MS))
    }

    @Test
    fun cachedOldFreePackageIsBlockedAfterDowngradeRetainsFilesAndResumesOnRenewalAcrossOfflineRestartAndDirector() {
        val legacyFreeManifest = sceneManifest("free")
        val zipBytes = f.zip("manifest.json" to legacyFreeManifest.toString().toByteArray(), "stage.json" to stageJson)
        val entryObj = f.entry(legacyFreeManifest, zipBytes)
        val envelope = f.envelope(1, entryObj)
        var entitled = true
        var networkOnline = true
        var track = WorkshopTrackIdentity("song-1", "sess-1", "epoch-1")
        val persistence = WorkshopAbi2Fixtures.Mem()
        val transport = object : WorkshopTransport {
            override fun getCatalog(canceled: () -> Boolean): ByteArray {
                if (!networkOnline) throw WorkshopException("network_dns")
                return envelope
            }

            override fun getPackage(entry: WorkshopEntry, canceled: () -> Boolean, progress: (Int) -> Unit): ByteArray {
                if (!entitled) throw WorkshopException("not_entitled")
                if (!networkOnline) throw WorkshopException("network_dns")
                return zipBytes
            }
        }

        fun makeRepo() = WorkshopRepository(
            f.policy(),
            transport,
            persistence,
            f.b64,
            { entitled },
            { now },
            setOf("front", "rear"),
            currentIdentity = { track },
        )

        // Pro user installs legacy 'free'-marked cached package, customizes parameter, and enables front + rear
        val r1 = makeRepo()
        r1.refresh()
        r1.install(sceneId)
        assertTrue(r1.select("front", sceneId))
        assertTrue(r1.select("rear", sceneId))
        assertTrue(r1.parameter("front", sceneId, "scrollSpeed", 165))
        assertNotNull(r1.activeStage("front"))
        assertNotNull(r1.activeStage("rear"))
        assertEquals(165, r1.activeStage("front")!!.getJSONObject("parameters").getInt("scrollSpeed"))

        // Downgrade / expiry + offline reboot: must block ALL selection, auto/director/random, and rendering without silent deletion
        entitled = false
        networkOnline = false
        r1.entitlementChanged()
        val r2 = makeRepo()
        r2.initialize()
        val snap = r2.snapshot()
        assertTrue(snap.isNull("frontRequested"))
        assertTrue(snap.isNull("frontActive"))
        assertTrue(snap.getJSONObject("selections").isNull("front"))
        assertTrue(snap.getJSONObject("selections").isNull("rear"))
        assertNull(r2.activeStage("front"))
        assertNull(r2.activeStage("rear"))
        assertNull(r2.cachedStage("front"))
        assertNull(r2.cachedStage("rear"))
        assertNull(r2.fixedSelectedRear())
        assertNull(r2.activeFixedDefaultRear())
        assertFalse(r2.select("front", sceneId))
        assertFalse(r2.select("rear", sceneId))
        assertFalse(r2.selectForSong("front", sceneId, track, snap.getLong("generation"), 10L))
        assertFalse(r2.selectForSong("rear", sceneId, track, snap.getLong("generation"), 11L))
        assertTrue((WorkshopDirector.projectCandidates(snap, "front", null, track)?.ids ?: emptyList()).isEmpty())
        assertTrue((WorkshopDirector.projectCandidates(snap, "rear", null, track)?.ids ?: emptyList()).isEmpty())

        // Availability accurately shows installed=true, canUse=false, canDownload=false, reason=not_entitled while retaining files
        val installedArr = snap.getJSONArray("installed")
        assertEquals(1, installedArr.length())
        assertTrue(snap.getLong("localBytes") > 0L)
        val availFront = installedArr.getJSONObject(0).getJSONObject("availability").getJSONObject("front")
        val availRear = installedArr.getJSONObject(0).getJSONObject("availability").getJSONObject("rear")
        assertTrue(availFront.getBoolean("installed"))
        assertFalse(availFront.getBoolean("canUse"))
        assertFalse(availFront.getBoolean("canDownload"))
        assertEquals("not_entitled", availFront.getString("reason"))
        assertFalse(availRear.getBoolean("canUse"))
        assertEquals("not_entitled", availRear.getString("reason"))

        // Renewal while still offline restores retained package, selection, custom parameters, and director eligibility cleanly
        entitled = true
        r2.entitlementChanged()
        val r3 = makeRepo()
        r3.initialize()
        val restoredSnap = r3.snapshot()
        assertEquals(sceneId, restoredSnap.getString("frontRequested"))
        assertEquals(sceneId, restoredSnap.getJSONObject("selections").getString("rear"))
        assertNotNull(r3.activeStage("front"))
        assertNotNull(r3.activeStage("rear"))
        assertEquals(165, r3.activeStage("front")!!.getJSONObject("parameters").getInt("scrollSpeed"))
        assertTrue(sceneId in (WorkshopDirector.projectCandidates(restoredSnap, "front", null, track)?.ids ?: emptyList()))

        // Unentitled user with uncached stage cannot install even if manifest claims "free"
        entitled = false
        networkOnline = true
        assertTrue(r3.remove(sceneId))
        r3.install(sceneId)
        assertEquals(0, r3.snapshot().getJSONArray("installed").length())
        val catEntryAvail = r3.snapshot().getJSONArray("catalogEntries").getJSONObject(0).getJSONObject("availability").getJSONObject("front")
        assertFalse(catEntryAvail.getBoolean("canDownload"))
        assertEquals("not_entitled", catEntryAvail.getString("downloadReason"))
    }
}
