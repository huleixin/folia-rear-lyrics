package io.github.huleixin.tingyu.workshop

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import io.github.huleixin.tingyu.pro.ProAuthStore
import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import io.github.huleixin.tingyu.pro.UnifiedProGrant
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.ByteArrayOutputStream
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.Base64
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class WorkshopStableTransportTest {
    @Test fun compiledCatalogueHasSeparateUrlScopeAndKeepsLegacyResources() {
        val c=ApplicationProvider.getApplicationContext<Context>()
        val modern=WorkshopStableTransport(c,listOf("feedback.20262000.xyz"),stableCatalogueV2=true,stableCatalogueV3=true)
        val prior=WorkshopStableTransport(c,listOf("feedback.20262000.xyz"),stableCatalogueV2=true)
        val url="https://feedback.20262000.xyz/api/stage-workshop/stable-v3/packages/ext%3Atingyu.cinerama/1"
        assertTrue(modern.approvedUrl(url));assertFalse(prior.approvedUrl(url))
        assertFalse(modern.approvedUrl(url.replace("stable-v3","stable-v2")))
        assertTrue(modern.approvedUrl("https://feedback.20262000.xyz/api/stage-workshop/stable/packages/ext%3Acloudy.huanjing/3"))
    }
    private object B64 : WorkshopBase64 {
        override fun encode(bytes: ByteArray): String = Base64.getEncoder().encodeToString(bytes)
        override fun decode(value: String): ByteArray = Base64.getDecoder().decode(value)
    }

    private fun buildZipAndManifest(id: String, access: String, version: Int = 3): Pair<ByteArray, JSONObject> {
        val stage = """{"renderer":"lyrics-geometry-v1","color":"#EEF2FF","accentColor":"#4455FF","backgroundColor":"#111111","shape":"circle"}""".toByteArray()
        val manifest = JSONObject(
            """{"schemaVersion":1,"id":"$id","versionCode":$version,"versionName":"1.0.0","hostApi":1,"minAppVersionCode":595,"entryType":"declarative-v1","entryPath":"stage.json","targets":["front","rear"],"backends":["web"],"access":"$access","name":"Test Stage","description":"Test","author":"QA","sourceUrl":"https://example.invalid/src","license":"AGPL-3.0","sourceCommit":"abcdef1","reviewed":true,"settings":[{"id":"scale","type":"number","min":0.5,"max":2,"step":0.1,"default":1}],"visual":{"styles":["minimal"],"audioReactive":true},"quality":["normal","low"],"changelog":"test"}"""
        ).put("files", JSONArray().put(JSONObject().put("path", "stage.json").put("size", stage.size).put("sha256", stage.sha256())))
        val bytes = ByteArrayOutputStream().use { out ->
            ZipOutputStream(out).use { z ->
                z.putNextEntry(ZipEntry("manifest.json")); z.write(manifest.toString().toByteArray()); z.closeEntry()
                z.putNextEntry(ZipEntry("stage.json")); z.write(stage); z.closeEntry()
            }
            out.toByteArray()
        }
        return bytes to manifest
    }

    private fun unifiedPro(now: Long): ProEntitlementRecord = ProEntitlementRecord(
        unifiedProGrant = UnifiedProGrant(true,true,null,"paid_full_pro",now - 100),
        accountId = "acc_unified_1",
        deviceToken = "tok_unified_123456789012345678901234567890",
        tier = "pro",
        isPro = true,
        isLifetime = true,
        entitlementSource = "paid_pro",
        hifiProActive = true,
        hifiIsLifetime = true,
        hifiSource = "full_pro",
        stageProExpiresAtMs = -1L,
        rearQualitySource = "full_pro",
        rearQualityExpiresAtMs = 0L,
    )

    @Test
    fun previewUsesIndependentRealBetaAndProSignaturesOnlyOnNewPackagePath() {
        val context=ApplicationProvider.getApplicationContext<Context>()
        val now=1_800_000_000_000L
        val pro=ProAuthStore(context);pro.clearDeviceBinding();pro.saveEntitlement(unifiedPro(now))
        val beta=io.github.huleixin.tingyu.update.BetaAuthStore(context);beta.clearAuthorization()
        val host="feedback.20262000.xyz";val base="https://$host/api/stage-workshop/"
        val bytes=byteArrayOf(7,8,9)
        var proTicketCount=0;var betaTicketCount=0
        val client=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).addInterceptor{chain->
            val req=chain.request()
            val path=req.url.encodedPath
            val builder=Response.Builder().request(req).protocol(Protocol.HTTP_1_1).message("fixture")
            if(path.endsWith("/pro-ticket")){
                proTicketCount++
                val raw=okio.Buffer().also{req.body!!.writeTo(it)}.readUtf8()
                val body=JSONObject(raw)
                val digest=raw.toByteArray(Charsets.UTF_8).sha256()
                fun checkSig(prefix:String,id:String,spki:String){
                    val ts=req.header("X-$prefix-Timestamp");val nonce=req.header("X-$prefix-Nonce")
                    val sig=req.header("X-$prefix-Signature")!!
                    val input="POST|$path|$id|$ts|$nonce|$digest"
                    val key=java.security.KeyFactory.getInstance("EC").generatePublic(java.security.spec.X509EncodedKeySpec(B64.decode(spki)))
                    assertTrue(Signature.getInstance("SHA256withECDSA").run{initVerify(key);update(input.toByteArray(Charsets.UTF_8));verify(B64.decode(sig))})
                }
                checkSig("Pro",body.getString("installId"),pro.getOrCreateDevicePublicKeySpki())
                if(path.contains("mobile-preview-v1")){
                    betaTicketCount++
                    assertEquals("beta-test-token-123456789012345678901234567890",req.header("X-Beta-Token"))
                    checkSig("Beta",body.getString("betaInstallId"),beta.getOrCreateDevicePublicKeySpki())
                }else{
                    assertFalse(body.has("betaInstallId"));assertNull(req.header("X-Beta-Token"))
                }
                builder.code(200).body("""{"token":"fixture-ticket"}""".toResponseBody()).build()
            }else{
                assertEquals("Bearer fixture-ticket",req.header("Authorization"));builder.code(200).body(bytes.toResponseBody()).build()
            }
        }.build()
        val transport=WorkshopStableTransport(context,listOf(host),{now},client,previewCatalog=true,betaAuthStore=beta)
        fun row(id:String,url:String)=WorkshopEntry(WorkshopManifest(JSONObject(),id,1,"pro",setOf("front","rear"),true,2),url,bytes.size,bytes.sha256())
        val old=row("ext:cloudy.huanjing",base+"stable/packages/ext%3Acloudy.huanjing/1")
        val fresh=row("ext:tingyu.hz52",base+"mobile-preview-v1/packages/ext%3Atingyu.hz52/1")
        assertEquals("beta_authorization_required",transport.packageAccessBlockReason(fresh))
        assertNull(transport.packageAccessBlockReason(old));assertArrayEquals(bytes,transport.getPackage(old,{false},{}))
        beta.saveAuthorization(io.github.huleixin.tingyu.update.BetaAuthorizationRecord("fixture-beta","beta-test-token-123456789012345678901234567890","tester","",now-100,0,now))
        assertNull(transport.packageAccessBlockReason(fresh));assertArrayEquals(bytes,transport.getPackage(fresh,{false},{}))
        beta.clearAuthorization();assertEquals("beta_authorization_required",transport.packageAccessBlockReason(fresh));assertEquals(2,proTicketCount);assertEquals(1,betaTicketCount)
        pro.clearDeviceBinding()
    }

    @Test
    fun stableV2UsesOrdinaryPaidProWithoutBetaAndExactPackagePaths() {
        val context=ApplicationProvider.getApplicationContext<Context>()
        val now=1_800_000_000_000L
        val pro=ProAuthStore(context);pro.clearDeviceBinding()
        val beta=io.github.huleixin.tingyu.update.BetaAuthStore(context);beta.clearAuthorization()
        val host="feedback.20262000.xyz";val base="https://$host/api/stage-workshop/"
        val bytes=byteArrayOf(7,8,9);val paths=mutableListOf<String>()
        val client=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).addInterceptor{chain->
            val req=chain.request();val path=req.url.encodedPath;paths+=path
            assertNull(req.header("X-Beta-Token"));assertNull(req.header("X-Beta-Signature"));assertNull(req.header("X-Beta-Nonce"));assertNull(req.header("X-Beta-Timestamp"))
            val response=Response.Builder().request(req).protocol(Protocol.HTTP_1_1).message("fixture").code(200)
            when {
                path.endsWith("/catalog")->response.body("catalog".toResponseBody()).build()
                path.endsWith("/pro-ticket")-> {
                    val raw=okio.Buffer().also{req.body!!.writeTo(it)}.readUtf8();val body=JSONObject(raw)
                    assertFalse(body.has("betaInstallId"));assertEquals(3,body.length())
                    val key=java.security.KeyFactory.getInstance("EC").generatePublic(java.security.spec.X509EncodedKeySpec(B64.decode(pro.getOrCreateDevicePublicKeySpki())))
                    val input="POST|$path|${body.getString("installId")}|${req.header("X-Pro-Timestamp")}|${req.header("X-Pro-Nonce")}|${raw.toByteArray().sha256()}"
                    assertTrue(Signature.getInstance("SHA256withECDSA").run{initVerify(key);update(input.toByteArray());verify(B64.decode(req.header("X-Pro-Signature")!!))})
                    response.body("""{"token":"fixture-stable-ticket"}""".toResponseBody()).build()
                }
                else->{assertEquals("Bearer fixture-stable-ticket",req.header("Authorization"));response.body(bytes.toResponseBody()).build()}
            }
        }.build()
        val transport=WorkshopStableTransport(context,listOf(host),{now},client,betaAuthStore=beta,stableCatalogueV2=true)
        fun row(id:String,version:Int,route:String)=WorkshopEntry(WorkshopManifest(JSONObject(),id,version,"pro",setOf("front","rear"),true,2),base+"$route/packages/${id.replace(":","%3A")}/$version",bytes.size,bytes.sha256())
        val old=row(WORKSHOP_SCENE_ID,1,"stable")
        val second=row("ext:tingyu.hz52",2,"stable-v2")
        val future=row("ext:other.scene",3,"stable-v2")
        assertTrue(transport.approvedUrl(old.url));assertTrue(transport.approvedUrl(second.url));assertTrue(transport.approvedUrl(future.url))
        assertFalse(transport.approvedUrl(row(second.id,1,"stable-v2").url))
        assertFalse(transport.approvedUrl(row(second.id,2,"stable").url));assertFalse(transport.approvedUrl(row(second.id,2,"mobile-preview-v1").url))
        assertFalse(transport.approvedUrl(row(old.id,1,"stable-v2").url));assertFalse(transport.approvedUrl(row(future.id,3,"stable").url))
        assertEquals("not_entitled",transport.packageAccessBlockReason(second));assertEquals("not_entitled",runCatching{transport.getPackage(second,{false},{})}.exceptionOrNull().let{(it as WorkshopException).code});assertTrue(paths.isEmpty())
        pro.saveEntitlement(unifiedPro(now))
        assertEquals("catalog",transport.getCatalog{false}.decodeToString())
        for(entry in listOf(old,second,future)){assertNull(transport.packageAccessBlockReason(entry));assertArrayEquals(bytes,transport.getPackage(entry,{false},{}))}
        assertEquals(listOf("/api/stage-workshop/stable-v2/catalog","/api/stage-workshop/stable/pro-ticket","/api/stage-workshop/stable/packages/ext%3Acloudy.huanjing/1","/api/stage-workshop/stable-v2/pro-ticket","/api/stage-workshop/stable-v2/packages/ext%3Atingyu.hz52/2","/api/stage-workshop/stable-v2/pro-ticket","/api/stage-workshop/stable-v2/packages/ext%3Aother.scene/3"),paths)
        pro.clearDeviceBinding()
    }

    @Test
    fun isolatedPreviewPathRequiresKnownSecondBatchAndCannotLeakToStableOrCnb() {
        val context=ApplicationProvider.getApplicationContext<Context>()
        val host="feedback.20262000.xyz"
        val oldPrefix="https://$host/api/stage-workshop/stable/"
        val newPrefix="https://$host/api/stage-workshop/mobile-preview-v1/"
        val oldId="ext:cloudy.huanjing";val newId="ext:tingyu.hz52"
        val bytes=byteArrayOf(1,2,3)
        val paths=mutableListOf<String>()
        val client=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).addInterceptor{chain->
            val req=chain.request();paths+=req.url.encodedPath
            val route=req.url.encodedPath
            if(route.endsWith("/catalog"))Response.Builder().request(req).protocol(Protocol.HTTP_1_1).message("fixture").code(200).body("catalog".toResponseBody()).build()
            else {assertEquals("Bearer fixture-ticket",req.header("Authorization"));Response.Builder().request(req).protocol(Protocol.HTTP_1_1).message("fixture").code(200).body(bytes.toResponseBody()).build()}
        }.build()
        val stable=WorkshopStableTransport(context,listOf(host),client=client,ticketProvider={_,_,_->"fixture-ticket"})
        val preview=WorkshopStableTransport(context,listOf(host),client=client,ticketProvider={_,_,_->"fixture-ticket"},previewCatalog=true)
        val oldUrl=oldPrefix+"packages/ext%3Acloudy.huanjing/1"
        val newUrl=newPrefix+"packages/ext%3Atingyu.hz52/1"
        assertTrue(stable.approvedUrl(oldUrl));assertFalse(stable.approvedUrl(newUrl))
        assertTrue(preview.approvedUrl(oldUrl));assertTrue(preview.approvedUrl(newUrl))
        assertFalse(preview.approvedUrl(oldPrefix+"packages/ext%3Atingyu.hz52/1"))
        assertFalse(preview.approvedUrl(newPrefix+"packages/ext%3Acloudy.huanjing/1"))
        assertFalse(preview.approvedUrl("https://evil.invalid/api/stage-workshop/mobile-preview-v1/packages/ext%3Atingyu.hz52/1"))
        assertEquals("catalog",preview.getCatalog{false}.decodeToString())
        fun row(id:String,url:String)=WorkshopEntry(WorkshopManifest(JSONObject(),id,1,"pro",setOf("front","rear"),true,2),url,bytes.size,bytes.sha256())
        assertArrayEquals(bytes,preview.getPackage(row(newId,newUrl),{false},{}))
        assertArrayEquals(bytes,preview.getPackage(row(oldId,oldUrl),{false},{}))
        val noMirror="https://cnb.cool/tingyu-2026/releases/-/releases/download/stage-workshop-stable-v1/hz52.zip"
        assertEquals("url",runCatching{preview.getPackage(row(newId,noMirror),{false},{})}.exceptionOrNull().let{(it as WorkshopException).code})
        assertEquals(listOf("/api/stage-workshop/mobile-preview-v1/catalog","/api/stage-workshop/mobile-preview-v1/packages/ext%3Atingyu.hz52/1","/api/stage-workshop/stable/packages/ext%3Acloudy.huanjing/1"),paths)
    }

    @Test
    fun stableCatalogVerificationProTicketFailoverAndAnonymousFreeRefusal() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val proStore = ProAuthStore(context)
        proStore.clearDeviceBinding()

        val kp = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
        val now = 1_800_000_000_000L
        val (zipBytes, proManifest) = buildZipAndManifest("ext:qa.geometry", "pro", 3)
        val pkgUrl = "https://feedback.20262000.xyz/api/stage-workshop/stable/packages/ext%3Aqa.geometry/3"
        val entryObj = JSONObject().put("manifest", proManifest).put("downloadUrl", pkgUrl).put("size", zipBytes.size).put("sha256", zipBytes.sha256())
        val payload = JSONObject().put("schemaVersion", 1).put("sequence", 1).put("issuedAt", now).put("expiresAt", now + 86_400_000L)
            .put("channel", "stable").put("entries", JSONArray().put(entryObj)).put("revoked", JSONArray()).toString().toByteArray()
        val sig = Signature.getInstance("SHA256withECDSA").run { initSign(kp.private); update(payload); sign() }
        val catalogBody = JSONObject().put("payload", B64.encode(payload)).put("signature", B64.encode(sig)).toString().toByteArray()

        var primaryDown = true
        val hits = mutableListOf<String>()
        val client = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).addInterceptor { chain ->
            val req = chain.request()
            val u = req.url
            hits += "${req.method}:${u.host}${u.encodedPath}"
            val builder = Response.Builder().request(req).protocol(Protocol.HTTP_1_1).message("fixture")
            when {
                u.host == "feedback.20262000.xyz" && primaryDown ->
                    builder.code(503).body("busy".toResponseBody()).build()
                u.host == "tingyu-feedback-api.2473297053.workers.dev" && u.encodedPath.endsWith("/catalog") ->
                    builder.code(200).body(catalogBody.toResponseBody()).build()
                u.host == "tingyu-feedback-api.2473297053.workers.dev" && u.encodedPath.endsWith("/pro-ticket") -> {
                    assertTrue(!req.header("X-Pro-Signature").isNullOrBlank())
                    builder.code(200).body("""{"token":"ticket-pro-abc","expiresIn":120}""".toResponseBody()).build()
                }
                u.host == "tingyu-feedback-api.2473297053.workers.dev" && u.encodedPath == "/api/stage-workshop/stable/packages/ext%3Aqa.geometry/3" -> {
                    assertEquals("Bearer ticket-pro-abc", req.header("Authorization"))
                    builder.code(200).body(zipBytes.toResponseBody()).build()
                }
                else -> error("Unexpected request: ${req.method} $u")
            }
        }.build()

        val transport = WorkshopStableTransport(
            context,
            listOf("feedback.20262000.xyz", "tingyu-feedback-api.2473297053.workers.dev"),
            { now },
            client,
        )
        assertTrue(transport.approvedUrl(pkgUrl))
        assertFalse(transport.approvedUrl("https://untrusted.invalid/api/stage-workshop/stable/packages/ext:cloudy.huanjing/3"))
        assertFalse(transport.approvedUrl("https://feedback.20262000.xyz/api/stage-workshop/private_beta/packages/ext:cloudy.huanjing/3"))

        val policy = WorkshopPolicy(595, "stable", B64.encode(kp.public.encoded), B64, transport::approvedUrl, setOf("front", "rear"))
        val fetchedCatalog = transport.getCatalog { false }
        val verifiedCatalog = policy.catalog(fetchedCatalog, now)
        assertEquals(1, verifiedCatalog.entries.size)
        assertTrue(hits.contains("GET:tingyu-feedback-api.2473297053.workers.dev/api/stage-workshop/stable/catalog"))

        // Without unified Pro entitlement, BOTH pro entries and legacy cached "free" entries MUST refuse BEFORE network download
        val verifiedEntry = verifiedCatalog.entries.single()
        assertEquals("not_entitled", transport.packageAccessBlockReason(verifiedEntry))
        assertEquals("not_entitled", transport.packageAccessBlockReason(verifiedEntry.copy(manifest = verifiedEntry.manifest.copy(access = "free"))))
        hits.clear()
        try {
            transport.getPackage(verifiedEntry, { false }, {})
            fail("Expected non-Pro refusal")
        } catch (e: WorkshopException) {
            assertEquals("not_entitled", e.code)
        }
        assertTrue(hits.isEmpty())

        // With unified Pro entitlement, transport performs real PoP /pro-ticket + Bearer Worker download (no CNB anonymous access)
        proStore.saveEntitlement(unifiedPro(now))
        assertNull(transport.packageAccessBlockReason(verifiedEntry))
        hits.clear()
        val downloaded = transport.getPackage(verifiedEntry, { false }, {})
        assertArrayEquals(zipBytes, downloaded)
        assertTrue(hits.contains("POST:tingyu-feedback-api.2473297053.workers.dev/api/stage-workshop/stable/pro-ticket"))
        assertTrue(hits.contains("GET:tingyu-feedback-api.2473297053.workers.dev/api/stage-workshop/stable/packages/ext%3Aqa.geometry/3"))
        assertFalse(hits.any { it.contains("cnb.cool") })

        // Cross-channel rejection: stable policy MUST reject private_beta catalog
        val betaPayload = JSONObject().put("schemaVersion", 1).put("sequence", 1).put("issuedAt", now).put("expiresAt", now + 86_400_000L)
            .put("channel", "private_beta").put("entries", JSONArray()).put("revoked", JSONArray()).toString().toByteArray()
        val betaSig = Signature.getInstance("SHA256withECDSA").run { initSign(kp.private); update(betaPayload); sign() }
        val betaCatalog = JSONObject().put("payload", B64.encode(betaPayload)).put("signature", B64.encode(betaSig)).toString().toByteArray()
        try {
            policy.catalog(betaCatalog, now)
            fail("Expected cross-channel refusal")
        } catch (e: WorkshopException) {
            assertEquals("channel", e.code)
        }
        proStore.clearDeviceBinding()
    }

    @Test
    fun channelIsolatedStoragePreventsPrivateBetaCacheFromPoisoningStable() {
        val context = ApplicationProvider.getApplicationContext<Context>()
        val betaDir = java.io.File(context.noBackupFilesDir, "stage-workshop-v1").apply { mkdirs() }
        val betaLedger = java.io.File(betaDir, "ledger.json")
        betaLedger.writeText("""{"schema":1,"catalogs":{"deadbeef":"invalid_beta_payload"},"current":"deadbeef","revoked":[],"floors":[],"packs":[],"selections":{}}""")
        val stableDisk = WorkshopDisk(context, "stage-workshop-stable-v1")
        assertEquals(null, stableDisk.read())

        val betaPackDir = java.io.File(context.noBackupFilesDir, "stage-pro").apply { mkdirs() }
        java.io.File(betaPackDir, "installed.json").writeText("""{"manifest":"invalid_beta","rules":""}""")
        context.getSharedPreferences("stage-pro-pack-version", Context.MODE_PRIVATE).edit().putInt("revision", 99).commit()
        val stablePackMgr = io.github.huleixin.tingyu.stagepro.StageProPackManager(
            context,
            io.github.huleixin.tingyu.stagepro.StageProPackTransport("https://cnb.cool/tingyu-2026/releases/-/git/raw/main/stage-pro/stable/v1"),
            io.github.huleixin.tingyu.stagepro.StageProPackPolicy.forChannel(595, "stable"),
            storageChannel = "stable",
            entitled = { true },
        )
        stablePackMgr.loadLocal()
        val deadline = System.currentTimeMillis() + 3000L
        while (stablePackMgr.state.value.phase == "idle" && System.currentTimeMillis() < deadline) Thread.sleep(20)
        assertEquals(null, stablePackMgr.state.value.errorCode)
        assertEquals(true, betaLedger.isFile)
    }
    @Test fun stableV4IsSeparateFromOldPublicAndPrivatePathsWithNoBetaHeaders() {
        val context=ApplicationProvider.getApplicationContext<Context>()
        val primary="feedback.20262000.xyz";val backup="tingyu-feedback-api.2473297053.workers.dev"
        val old=WorkshopStableTransport(context,listOf(primary),stableCatalogueV2=true,stableCatalogueV3=true)
        val modern=WorkshopStableTransport(context,listOf(primary),stableCatalogueV2=true,stableCatalogueV3=true,stableCatalogueV4=true)
        val path="/api/stage-workshop/stable-v4/packages/ext%3Atingyu.letterpress/1"
        val url="https://$primary$path"
        assertTrue(modern.approvedUrl(url));assertFalse(old.approvedUrl(url))
        assertFalse(modern.approvedUrl(url.replace("stable-v4","stable-v3")))
        assertFalse(modern.approvedUrl(url.replace("stable-v4","private_beta/v4")))
        assertFalse(modern.approvedUrl(url.replace("/1","/2")))
        assertTrue(modern.approvedUrl("https://$primary/api/stage-workshop/stable/packages/ext%3Acloudy.huanjing/3"))
        assertTrue(modern.approvedUrl("https://$primary/api/stage-workshop/stable-v4/packages/ext%3Atingyu.cinerama/1"))
        assertFalse(WorkshopOnlineBootstrap.stableV4NamespaceEligible(false,"io.github.huleixin.tingyu",626))
        assertTrue(WorkshopOnlineBootstrap.stableV4NamespaceEligible(false,"io.github.huleixin.tingyu",627))
        assertFalse(WorkshopOnlineBootstrap.stableV4NamespaceEligible(true,"io.github.huleixin.tingyu",627))
        assertFalse(WorkshopOnlineBootstrap.stableV4NamespaceEligible(false,"io.github.huleixin.tingyu.drive",627))
        val now=1_800_000_000_000L
        val pro=ProAuthStore(context);pro.clearDeviceBinding();pro.saveEntitlement(unifiedPro(now))
        io.github.huleixin.tingyu.update.BetaAuthStore(context).clearAuthorization()
        val blob=byteArrayOf(1,2,3);val raw=JSONObject().put("id","ext:tingyu.letterpress")
        val entry=WorkshopEntry(WorkshopManifest(raw,"ext:tingyu.letterpress",1,"pro",setOf("front","rear"),true),url,blob.size,blob.sha256())
        var deny=false;val trace=mutableListOf<String>()
        val client=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).addInterceptor{chain->
            val req=chain.request();trace+=req.url.host+req.url.encodedPath
            assertNull(req.header("X-Beta-Token"));assertNull(req.header("X-Beta-Signature"))
            val builder=Response.Builder().request(req).protocol(Protocol.HTTP_1_1).message("fixture")
            if(req.url.host==primary){
                if(deny)return@addInterceptor builder.code(403).body("{}".toResponseBody()).build()
                throw java.io.IOException("fixture primary unavailable")
            }
            if(req.url.encodedPath.endsWith("/pro-ticket")){
                assertEquals("/api/stage-workshop/stable-v4/pro-ticket",req.url.encodedPath)
                assertEquals(pro.loadEntitlement().deviceToken,req.header("X-Pro-Token"));assertTrue(!req.header("X-Pro-Signature").isNullOrBlank())
                return@addInterceptor builder.code(200).body("{\"token\":\"fixture\"}".toResponseBody()).build()
            }
            assertEquals(path,req.url.encodedPath);assertEquals("Bearer fixture",req.header("Authorization"))
            builder.code(200).body(blob.toResponseBody()).build()
        }.build()
        val t=WorkshopStableTransport(context,listOf(primary,backup),client=client,clock={now},stableCatalogueV2=true,stableCatalogueV3=true,stableCatalogueV4=true)
        assertArrayEquals(blob,t.getPackage(entry,{false}){});assertEquals(3,trace.size);assertTrue(trace[0].startsWith(primary));assertTrue(trace[2].startsWith(backup))
        trace.clear();deny=true;assertTrue(runCatching{t.getPackage(entry,{false}){}}.isFailure);assertEquals(1,trace.size)
        pro.clearDeviceBinding();trace.clear();assertTrue(runCatching{t.getPackage(entry,{false}){}}.isFailure);assertTrue(trace.isEmpty())
    }
}
