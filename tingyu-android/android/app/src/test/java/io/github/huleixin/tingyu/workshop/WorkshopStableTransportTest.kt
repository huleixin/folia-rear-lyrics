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
}
