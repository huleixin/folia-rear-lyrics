package io.github.huleixin.tingyu.update

import android.content.Context
import android.util.Base64
import androidx.test.core.app.ApplicationProvider
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import io.github.huleixin.tingyu.BuildConfig
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.CancellationException
import okhttp3.OkHttpClient
import okhttp3.Response
import okhttp3.Protocol
import okhttp3.ResponseBody.Companion.toResponseBody
import org.robolectric.shadows.ShadowStatFs
import javax.crypto.Cipher
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec
import java.nio.charset.StandardCharsets
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec

// android/app/src/test/java/io/github/huleixin/tingyu/update/UpdateSystemTest.kt
// Android 原生更新系统完整单测：ECDSA-P256 验签、防重放、多节点裁决、离线宽限、暂停/紧急解除、七重 APK 校验与持久化恢复。

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class UpdateSystemTest {
    private lateinit var context: Context
    private lateinit var keyPair: KeyPair
    private lateinit var trustedKeys: Map<String, String>
    private val keyId = "test-policy-k1"
    private val baseNow = 1_795_000_000_000L

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        val kpg = KeyPairGenerator.getInstance("EC")
        kpg.initialize(ECGenParameterSpec("secp256r1"))
        keyPair = kpg.generateKeyPair()
        val spkiB64 = Base64.encodeToString(keyPair.public.encoded, Base64.NO_WRAP)
        trustedKeys = mapOf(keyId to spkiB64)
    }

    @Test fun optionalBannerDismissalSurvivesRestartAndIsVersionScoped() {
        val manifest = (UpdatePolicy.verifyManifest(buildSignedManifestJson(), trustedKeys) as ManifestVerifyResult.Valid).manifest
        fun state(mode: UpdateDecisionMode, item: UpdateManifest) = UpdateUiState("old", 291, item.channel,
            decision = UpdateDecision(mode, "test", item))
        val manager = UpdateManager(context)
        val optional = state(UpdateDecisionMode.OPTIONAL_UPDATE, manifest)
        val forced = state(UpdateDecisionMode.FORCE_UPDATE, manifest)
        assertFalse(manager.updateDialogVisible(optional, optional.decision, false))
        assertTrue(manager.updateDialogVisible(optional, optional.decision, true))
        assertTrue(manager.updateDialogVisible(optional, forced.decision, false))
        assertFalse(manager.updateDialogVisible(forced.copy(dialogVisible = true), optional.decision, false))
        assertEquals(manifest, manager.visibleBanner(optional))
        manager.dismissBanner(manifest)
        val restored = UpdateManager(context)
        assertNull(restored.visibleBanner(optional))
        val newer = manifest.copy(latestVersionCode = manifest.latestVersionCode + 1)
        assertEquals(newer, restored.visibleBanner(state(UpdateDecisionMode.OPTIONAL_UPDATE, newer)))
        assertNull(restored.visibleBanner(state(UpdateDecisionMode.FORCE_UPDATE, newer)))
    }

    private fun buildSignedManifestJson(
        policyRevision: Long = 1L,
        policyAction: String = "normal",
        updateEnabled: Boolean = true,
        latestVersionName: String = "1.5.79",
        latestVersionCode: Long = 294L,
        minSupportedVersionCode: Long = 290L,
        channel: String = "stable",
        publishedAtMs: Long = baseNow - 60_000L,
        expiresAtMs: Long = baseNow + 30L * 86400_000L,
        offlineGraceHours: Int = 168,
        apkSizeBytes: Long = 4096L * 1024L,
        sha256: String = "a".repeat(64),
        certSha256: String = UpdateTrustAnchors.EXPECTED_RELEASE_CERT_SHA256,
        minSdk: Int = 24,
        abis: List<String> = listOf("arm64-v8a", "armeabi-v7a"),
        signingKey: KeyPair = keyPair,
        signingKeyId: String = keyId,
        deltaPackages: JSONArray? = null,
    ): String {
        val obj = JSONObject().apply {
            put("schemaVersion", 1)
            put("appId", UpdateTrustAnchors.APP_ID)
            put("channel", channel)
            put("policyRevision", policyRevision)
            put("policyAction", policyAction)
            put("updateEnabled", updateEnabled)
            put("latestVersionName", latestVersionName)
            put("latestVersionCode", latestVersionCode)
            put("minSupportedVersionCode", minSupportedVersionCode)
            put("releaseId", "rel-$latestVersionName-$latestVersionCode")
            put("gitCommit", "48511843")
            put("releaseNotes", "1. 新增原生软件内更新\n2. 支持 CNB 与 GitHub 双节点容灾")
            put("publishedAt", "2026-11-18T02:00:00Z")
            put("publishedAtEpochMs", publishedAtMs)
            put("policyExpiresAt", "2026-12-18T02:00:00Z")
            put("policyExpiresAtEpochMs", expiresAtMs)
            put("offlineGraceHours", offlineGraceHours)
            put("apkSizeBytes", apkSizeBytes)
            put("sha256", sha256)
            put("apkCertSha256", certSha256)
            put("minSdk", minSdk)
            put("supportedAbis", JSONArray(abis))
            put(
                "downloadUrls",
                JSONArray()
                    .put(JSONObject().put("id", "cnb").put("label", "CNB 国内节点").put("url", "https://cnb.cool/tingyu-2026/releases/-/releases/download/v1.5.79/tingyu-1.5.79-release.apk").put("priority", 1))
                    .put(JSONObject().put("id", "github").put("label", "GitHub 备用节点").put("url", "https://github.com/huleixin/folia-rear-lyrics/releases/download/v1.5.79/tingyu-1.5.79-release.apk").put("priority", 2)),
            )
            if (deltaPackages != null) put("deltaPackages", deltaPackages)
            put("signatureAlgorithm", UpdateTrustAnchors.SIGNATURE_ALGORITHM)
            put("keyId", signingKeyId)
        }
        val canonical = UpdatePolicy.canonicalizeJsonObject(obj, stripTopSignature = true)
        val signer = Signature.getInstance("SHA256withECDSA")
        signer.initSign(signingKey.private)
        signer.update(canonical.toByteArray(StandardCharsets.UTF_8))
        val sigB64 = Base64.encodeToString(signer.sign(), Base64.NO_WRAP)
        obj.put("signature", sigB64)
        return obj.toString()
    }

    private val testPatch = ByteArray(64 * 1024) { 0x35 }
    private fun deltaEntry(base: File, targetHash: String, channel: String = "stable",
                           versionCode: Long = BuildConfig.VERSION_CODE.toLong() + 1): JSONObject {
        val patchFile = File(context.cacheDir, "test-delta-sha").apply { writeBytes(testPatch) }
        val patchHash = ApkVerifier.computeFileSha256(patchFile)
        patchFile.delete()
        return JSONObject()
            .put("algorithm", DeltaPolicy.ALGORITHM).put("channel", channel)
            .put("baseReleaseId", "rel-base").put("baseVersionCode", versionCode - 1)
            .put("baseSha256", ApkVerifier.computeFileSha256(base)).put("baseSizeBytes", base.length())
            .put("targetReleaseId", "rel-1.5.79-$versionCode").put("targetVersionCode", versionCode)
            .put("targetSha256", targetHash).put("patchSha256", patchHash).put("patchSizeBytes", testPatch.size)
            .put("downloadUrls", JSONArray().put(JSONObject().put("id", "delta-primary").put("label", "delta").put("url",
                if (channel == "private_beta") "https://feedback.20262000.xyz/api/beta/delta?token=fixture"
                else "https://cnb.cool/delta-test.hdiff").put("priority", 1)))
    }

    @Test fun signedDeltaExtensionBindsTargetAndInstalledShaAndRejectsSplit() {
        val base = File(context.cacheDir, "base-delta-fixture.apk").apply { writeBytes(ByteArray(1024) { 12 }) }
        val targetHash = "a".repeat(64)
        val currentCode = BuildConfig.VERSION_CODE.toLong()
        val descriptor = deltaEntry(base, targetHash)
        val raw = buildSignedManifestJson(latestVersionCode = currentCode + 1, deltaPackages = JSONArray().put(descriptor))
        val manifest = (UpdatePolicy.verifyManifest(raw, trustedKeys) as ManifestVerifyResult.Valid).manifest
        assertEquals(1, manifest.deltaPackages.size)
        assertNotNull(DeltaPolicy.select(manifest, currentCode, base, false))
        assertNull(DeltaPolicy.select(manifest, currentCode, base, true))
        assertNull(DeltaPolicy.select(manifest, currentCode - 1, base, false))
        base.writeBytes(ByteArray(1024) { 13 })
        assertNull(DeltaPolicy.select(manifest, currentCode, base, false))
        val tamper = JSONObject(raw)
        tamper.getJSONArray("deltaPackages").getJSONObject(0).put("baseSha256", "b".repeat(64))
        assertEquals("invalid_signature", (UpdatePolicy.verifyManifest(tamper.toString(), trustedKeys) as ManifestVerifyResult.Invalid).code)
    }

    private fun signFixture(obj: JSONObject): JSONObject {
        obj.remove("signature")
        val signer = Signature.getInstance("SHA256withECDSA")
        signer.initSign(keyPair.private)
        signer.update(UpdatePolicy.canonicalizeJsonObject(obj, stripTopSignature = true).toByteArray(StandardCharsets.UTF_8))
        return obj.put("signature", Base64.encodeToString(signer.sign(), Base64.NO_WRAP))
    }

    private fun encryptedMirrorJson(cipherHash: String): JSONObject =
        JSONObject().put("url", "https://cnb.cool/tingyu-2026/releases/-/releases/download/beta-vault/test.enc")
            .put("encoding", "aes-256-ctr").put("assetKeyB64", Base64.encodeToString(ByteArray(32) { 1 }, Base64.NO_WRAP))
            .put("ivB64", Base64.encodeToString(ByteArray(16) { 2 }, Base64.NO_WRAP)).put("ciphertextSha256", cipherHash)

    @Test fun cnBTransportRequiresSignedCurrentDeviceBoundPolicyAndDoesNotPersistKeys() {
        val base = File(context.cacheDir, "base-delta-fixture.apk").apply { writeBytes(ByteArray(1024) { 12 }) }
        val currentCode = BuildConfig.VERSION_CODE.toLong()
        val descriptor = deltaEntry(base,"a".repeat(64),"private_beta")
        val liveRaw = buildSignedManifestJson(latestVersionCode = currentCode+1,channel = "private_beta",
            deltaPackages = JSONArray().put(descriptor))
        val live = (UpdatePolicy.verifyManifest(liveRaw,trustedKeys) as ManifestVerifyResult.Valid).manifest
        val full = encryptedMirrorJson("c".repeat(64)).put("apkSha256",live.sha256).put("apkSizeBytes",live.apkSizeBytes)
        val diff = encryptedMirrorJson("d".repeat(64)).put("patchSha256",descriptor.optString("patchSha256"))
            .put("patchSizeBytes",descriptor.optLong("patchSizeBytes")).put("baseReleaseId",descriptor.optString("baseReleaseId"))
            .put("baseVersionCode",descriptor.optLong("baseVersionCode")).put("baseSha256",descriptor.optString("baseSha256"))
        val vault = JSONObject().put("deviceId","fixture-device").put("generatedAtMs",baseNow)
            .put("expiresAtMs",baseNow+30*60_000).put("full",full).put("deltas",JSONArray().put(diff))
        val transport = signFixture(JSONObject(liveRaw).put("vaultTransport",vault))
        val envelope = JSONObject().put("status","active").put("deviceId","fixture-device").put("expiresAtMs",0)
            .put("vaultTransportPolicy",transport)
        val mirrors = BetaVaultTransport.select(live,envelope,"fixture-device",baseNow,trustedKeys)
        assertEquals("cnb-beta-primary",mirrors.full?.id)
        assertEquals("cnb-beta-delta-primary",mirrors.deltas[descriptor.optString("patchSha256")]?.id)
        val merged=BetaVaultTransport.merge(live,mirrors)
        assertEquals("cnb-beta-delta-primary",merged.deltaPackages.single().mirrors.first().id)
        assertEquals("cnb-beta-primary",merged.downloadUrls.first().id)
        assertEquals(liveRaw,merged.rawJson) // only live signed policy is persisted
        assertFalse(merged.rawJson.contains("assetKeyB64"))
        assertEquals(0,BetaVaultTransport.select(live,envelope,"another-device",baseNow,trustedKeys).deltas.size)
        assertNull(BetaVaultTransport.select(live.copy(policyRevision=2),envelope,"fixture-device",baseNow,trustedKeys).full)
        assertNull(BetaVaultTransport.select(live,envelope,"fixture-device",baseNow+31*60_000,trustedKeys).full)
        val tampered=JSONObject(envelope.toString())
        tampered.getJSONObject("vaultTransportPolicy").getJSONObject("vaultTransport").getJSONObject("full")
            .put("assetKeyB64",Base64.encodeToString(ByteArray(32) { 9 }, Base64.NO_WRAP))
        assertNull(BetaVaultTransport.select(live,tampered,"fixture-device",baseNow,trustedKeys).full)
        val mismatched=JSONObject(envelope.toString())
        val mismatchedPolicy=mismatched.getJSONObject("vaultTransportPolicy")
        mismatchedPolicy.getJSONObject("vaultTransport").getJSONArray("deltas").getJSONObject(0)
            .put("baseSha256","f".repeat(64))
        signFixture(mismatchedPolicy)
        assertTrue(BetaVaultTransport.select(live,mismatched,"fixture-device",baseNow,trustedKeys).deltas.isEmpty())
        assertTrue(BetaVaultTransport.merge(merged,BetaVaultTransport.Mirrors()).downloadUrls.all { it.encoding.isEmpty() })
    }

    @Test fun encryptedCnbFullTransportDecryptionMatchesExactTargetThroughExistingDownloader() {
        val target=ByteArray(2 * 1024 * 1024) { 0x42 }
        val targetFile=File(context.cacheDir,"vault-target-fixture").apply { writeBytes(target) }
        val targetHash=ApkVerifier.computeFileSha256(targetFile)
        val cipher=Cipher.getInstance("AES/CTR/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE,SecretKeySpec(ByteArray(32) { 1 },"AES"),IvParameterSpec(ByteArray(16) { 2 }))
        val encrypted=cipher.doFinal(target)
        val encryptedFile=File(context.cacheDir,"vault-encrypted-fixture").apply { writeBytes(encrypted) }
        val ciphertextHash=ApkVerifier.computeFileSha256(encryptedFile)
        val raw=buildSignedManifestJson(latestVersionCode=BuildConfig.VERSION_CODE.toLong()+1,channel="private_beta",
            apkSizeBytes=target.size.toLong(),sha256=targetHash)
        val live=(UpdatePolicy.verifyManifest(raw,trustedKeys) as ManifestVerifyResult.Valid).manifest
        val row=encryptedMirrorJson(ciphertextHash).put("apkSha256",targetHash).put("apkSizeBytes",target.size)
        val envelope=JSONObject().put("status","active").put("deviceId","fixture-device")
            .put("vaultTransportPolicy",signFixture(JSONObject(raw).put("vaultTransport",
                JSONObject().put("deviceId","fixture-device").put("generatedAtMs",baseNow)
                    .put("expiresAtMs",baseNow+600000).put("full",row))))
        val manifest=BetaVaultTransport.merge(live,BetaVaultTransport.select(live,envelope,"fixture-device",baseNow,trustedKeys))
        val requested=mutableListOf<String>()
        val client=OkHttpClient.Builder().addInterceptor { chain ->
            val req=chain.request(); requested+=req.url.host
            Response.Builder().request(req).protocol(Protocol.HTTP_1_1).code(200).message("fixture")
                .body(encrypted.toResponseBody()).build()
        }.build()
        val downloader=UpdateDownloader(context,client)
        val directory=downloader.updatesDirectory()
        ShadowStatFs.registerStats(directory,100_000,100_000,100_000)
        try {
            val result=runBlocking { downloader.downloadApk(manifest) {} } as UpdateDownloader.DownloadResult.Success
            assertEquals("cnb-beta-primary",result.node.id)
            assertEquals(targetHash,ApkVerifier.computeFileSha256(result.apkFile))
            assertEquals(listOf("cnb.cool"),requested)
        } finally { downloader.cleanObsoleteFiles(); ShadowStatFs.unregisterStats(directory) }
    }

    @Test fun signedButUnsupportedOrCrossChannelDeltaFallsBackWithoutBreakingFullManifest() {
        val base = File(context.cacheDir, "base-delta-fixture.apk").apply { writeBytes(ByteArray(1024) { 12 }) }
        val currentCode = BuildConfig.VERSION_CODE.toLong()
        val variants = listOf(
            deltaEntry(base, "a".repeat(64)).put("algorithm", "unknown"),
            deltaEntry(base, "a".repeat(64)).put("targetSha256", "b".repeat(64)),
            deltaEntry(base, "a".repeat(64)).put("patchSizeBytes", 4 * 1024 * 1024),
            deltaEntry(base, "a".repeat(64)).put("channel", "private_beta"),
        )
        for (entry in variants) {
            val raw = buildSignedManifestJson(latestVersionCode = currentCode + 1, deltaPackages = JSONArray().put(entry))
            val manifest = (UpdatePolicy.verifyManifest(raw, trustedKeys) as ManifestVerifyResult.Valid).manifest
            assertTrue(manifest.deltaPackages.isEmpty())
            assertEquals(2, manifest.downloadUrls.size)
        }
        val private = deltaEntry(base, "a".repeat(64), "private_beta")
        private.getJSONArray("downloadUrls").getJSONObject(0).put("url", "https://cnb.cool/leaked-private.hdiff")
        val raw = buildSignedManifestJson(latestVersionCode = currentCode + 1, channel = "private_beta",
            deltaPackages = JSONArray().put(private))
        val verified = (UpdatePolicy.verifyManifest(raw, trustedKeys) as ManifestVerifyResult.Valid).manifest
        assertTrue(verified.deltaPackages.isEmpty())
    }

    private fun downloadFixture(channel: String, status: Int, corrupt: Boolean = false, cancel: Boolean = false,
                                wrongBase: Boolean = false, lowSpace: Boolean = false): Pair<List<String>, UpdateDownloader.DownloadResult?> {
        val info = context.applicationInfo
        val original = info.sourceDir
        val originalSplits = info.splitSourceDirs
        val source = File(context.cacheDir, "installed-test.apk").apply { writeBytes(ByteArray(1024) { 12 }) }
        val target = ByteArray(2 * 1024 * 1024) { 0x42 }
        val targetFile = File(context.cacheDir, "target-test.apk").apply { writeBytes(target) }
        val targetHash = ApkVerifier.computeFileSha256(targetFile)
        val current = BuildConfig.VERSION_CODE.toLong()
        val descriptor = deltaEntry(source, targetHash, channel)
        if (wrongBase) source.writeBytes(ByteArray(1024) { 13 })
        val raw = buildSignedManifestJson(latestVersionCode = current+1, channel = channel, apkSizeBytes = target.size.toLong(),
            sha256 = targetHash, deltaPackages = JSONArray().put(descriptor))
        val manifest = (UpdatePolicy.verifyManifest(raw, trustedKeys) as ManifestVerifyResult.Valid).manifest
        val requests = mutableListOf<String>()
        val progress = mutableListOf<DownloadSnapshot>()
        val client = OkHttpClient.Builder().addInterceptor { chain ->
            val req = chain.request()
            val isDelta = req.url.encodedPath.endsWith(".hdiff") || req.url.encodedPath == "/api/beta/delta"
            requests += if (isDelta) "delta" else "full"
            val body = if (isDelta) {
                if (corrupt) ByteArray(testPatch.size) { 0x44 } else testPatch
            } else target
            Response.Builder().request(req).protocol(Protocol.HTTP_1_1).code(if (isDelta) status else 200)
                .message("fixture").body(body.toResponseBody()).build()
        }.build()
        val downloader = UpdateDownloader(context, client)
        val directory = downloader.updatesDirectory()
        val free = ((DeltaPolicy.STORAGE_RESERVE_BYTES + target.size + if (lowSpace) 0 else 1024L*1024) /
            ShadowStatFs.BLOCK_SIZE).toInt()
        ShadowStatFs.registerStats(directory, free*2, free, free)
        downloader.cleanObsoleteFiles()
        info.sourceDir=source.absolutePath
        info.splitSourceDirs=null
        try {
            var outcome: UpdateDownloader.DownloadResult? = null
            try {
                outcome = runBlocking {
                    downloader.downloadApk(manifest) { snap ->
                        progress += snap
                        if(cancel && snap.isDelta) throw CancellationException("test_cancel")
                    }
                }
                assertFalse("cancellation must propagate",cancel)
            } catch (ce: CancellationException) {
                assertTrue(cancel)
            }
            if(outcome is UpdateDownloader.DownloadResult.Success) {
                assertEquals(targetHash, ApkVerifier.computeFileSha256(outcome.apkFile))
                assertFalse(outcome.apkFile.name.endsWith(".patch"))
            }
            if(requests.firstOrNull()=="delta" && status==200) assertTrue(progress.any { it.isDelta })
            assertFalse(directory.listFiles().orEmpty().any { it.name.endsWith(".rebuilt.apk") })
            return requests.toList() to outcome
        } finally {
            info.sourceDir=original;info.splitSourceDirs=originalSplits
            downloader.cleanObsoleteFiles()
            ShadowStatFs.unregisterStats(directory)
        }
    }

    @Test fun corruptEncryptedCnbDifferenceFallsBackToAuthorizedR2ThenFull() {
        val info = context.applicationInfo
        val original = info.sourceDir
        val originalSplits = info.splitSourceDirs
        val source = File(context.cacheDir, "installed-cnb-test.apk").apply { writeBytes(ByteArray(1024) { 12 }) }
        val target=ByteArray(2*1024*1024) { 0x42 }
        val targetFile=File(context.cacheDir,"cnb-target-test.apk").apply { writeBytes(target) }
        val targetHash=ApkVerifier.computeFileSha256(targetFile)
        val current=BuildConfig.VERSION_CODE.toLong()
        val descriptor=deltaEntry(source,targetHash,"private_beta")
        val raw=buildSignedManifestJson(latestVersionCode=current+1,channel="private_beta",apkSizeBytes=target.size.toLong(),
            sha256=targetHash,deltaPackages=JSONArray().put(descriptor))
        val live=(UpdatePolicy.verifyManifest(raw,trustedKeys) as ManifestVerifyResult.Valid).manifest
        val cipher=Cipher.getInstance("AES/CTR/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE,SecretKeySpec(ByteArray(32) { 1 },"AES"),IvParameterSpec(ByteArray(16) { 2 }))
        val encrypted=cipher.doFinal(testPatch)
        val encryptedFile=File(context.cacheDir,"cnb-patch-encrypted-fixture").apply { writeBytes(encrypted) }
        val mirror=encryptedMirrorJson(ApkVerifier.computeFileSha256(encryptedFile))
            .put("patchSha256",descriptor.optString("patchSha256")).put("patchSizeBytes",descriptor.optLong("patchSizeBytes"))
            .put("baseReleaseId",descriptor.optString("baseReleaseId")).put("baseVersionCode",descriptor.optLong("baseVersionCode"))
            .put("baseSha256",descriptor.optString("baseSha256"))
        val envelope=JSONObject().put("status","active").put("deviceId","fixture-device")
            .put("vaultTransportPolicy",signFixture(JSONObject(raw).put("vaultTransport",
                JSONObject().put("deviceId","fixture-device").put("generatedAtMs",baseNow)
                    .put("expiresAtMs",baseNow+600000).put("deltas",JSONArray().put(mirror)))))
        val manifest=BetaVaultTransport.merge(live,BetaVaultTransport.select(live,envelope,"fixture-device",baseNow,trustedKeys))
        val requests=mutableListOf<String>();val progress=mutableListOf<DownloadSnapshot>()
        val client=OkHttpClient.Builder().addInterceptor { chain ->
            val req=chain.request()
            val name=when {
                req.url.encodedPath.endsWith(".enc")->"cnb"
                req.url.encodedPath=="/api/beta/delta"->"r2"
                else->"full"
            }
            requests+=name
            val payload=if(name=="full") target else ByteArray(testPatch.size) { 0x44 }
            Response.Builder().request(req).protocol(Protocol.HTTP_1_1).code(200).message("fixture")
                .body(payload.toResponseBody()).build()
        }.build()
        val downloader=UpdateDownloader(context,client)
        val directory=downloader.updatesDirectory();ShadowStatFs.registerStats(directory,100_000,100_000,100_000)
        info.sourceDir=source.absolutePath;info.splitSourceDirs=null
        try {
            val result=runBlocking{downloader.downloadApk(manifest){ progress+=it }} as UpdateDownloader.DownloadResult.Success
            assertEquals(listOf("cnb","r2","full"),requests)
            assertEquals(targetHash,ApkVerifier.computeFileSha256(result.apkFile))
            assertTrue(progress.any { it.isDelta })
            assertFalse(progress.last().isDelta)
            assertFalse(directory.listFiles().orEmpty().any { it.name.endsWith(".enc") || it.name.contains("-delta-") })
        } finally { info.sourceDir=original;info.splitSourceDirs=originalSplits;downloader.cleanObsoleteFiles()
            ShadowStatFs.unregisterStats(directory) }
    }

    @Test fun corruptDifferenceFallsBackToExactlyOneFullDownload() {
        val (requests, result) = downloadFixture("stable", 200, corrupt=true)
        assertEquals(listOf("delta","full"), requests)
        assertTrue(result is UpdateDownloader.DownloadResult.Success)
    }

    @Test fun unavailableDeltaAndBaseMismatchAndLowSpaceUseFullDownload() {
        assertEquals(listOf("delta","full"), downloadFixture("stable",404).first)
        assertEquals(listOf("full"), downloadFixture("stable",200,wrongBase=true).first)
        assertEquals(listOf("full"), downloadFixture("stable",200,lowSpace=true).first)
    }

    @Test fun privateTicketExpiryAndRevocationDoNotBypassToFullOrPublicNode() {
        for (status in listOf(401,403)) {
            val (requests,result) = downloadFixture("private_beta",status)
            assertEquals(listOf("delta"),requests)
            assertEquals(if(status==401) "credential_expired" else "device_authorization_invalid",
                (result as UpdateDownloader.DownloadResult.Failed).errorCode)
        }
    }

    @Test fun cancelledDeltaDoesNotTriggerFullDownload() {
        val (requests,result)=downloadFixture("stable",200,cancel=true)
        assertEquals(listOf("delta"),requests)
        assertNull(result)
    }

    @Test
    fun `verifies valid ECDSA-P256 manifest and rejects tampered fields or untrusted key`() {
        val validJson = buildSignedManifestJson()
        val verified = UpdatePolicy.verifyManifest(validJson, trustedKeys)
        assertTrue("Expected valid manifest, got $verified", verified is ManifestVerifyResult.Valid)

        // 篡改 minSupportedVersionCode (290 -> 293, <= latest 294) 企图伪造强制更新 -> 签名必须立即拒绝
        val tamperedObj = JSONObject(validJson).put("minSupportedVersionCode", 293L)
        val tamperedRes = UpdatePolicy.verifyManifest(tamperedObj.toString(), trustedKeys)
        assertTrue(tamperedRes is ManifestVerifyResult.Invalid)
        assertEquals("invalid_signature", (tamperedRes as ManifestVerifyResult.Invalid).code)

        // 未知 keyId -> 拒绝
        val unknownKeyJson = buildSignedManifestJson(signingKeyId = "attacker-key")
        val unknownRes = UpdatePolicy.verifyManifest(unknownKeyJson, trustedKeys)
        assertTrue(unknownRes is ManifestVerifyResult.Invalid)
        assertEquals("untrusted_key_id", (unknownRes as ManifestVerifyResult.Invalid).code)
    }

    @Test
    fun `evaluates none, optional, force, pause, emergency unlock and versionCode integer comparison`() {
        // 即使 versionName 字典序看似更小（如 "1.5.9" vs "1.5.78"），只按整数 versionCode 比较
        val optionalJson = buildSignedManifestJson(
            latestVersionName = "1.5.9",
            latestVersionCode = 300L,
            minSupportedVersionCode = 290L,
        )
        val optionalManifest = (UpdatePolicy.verifyManifest(optionalJson, trustedKeys) as ManifestVerifyResult.Valid).manifest

        // 无更新 (current = 300)
        assertEquals(UpdateDecisionMode.NONE, UpdatePolicy.evaluateDecision(300L, optionalManifest, baseNow).mode)
        // 普通更新 (current = 293 >= min 290, < latest 300)
        assertEquals(UpdateDecisionMode.OPTIONAL_UPDATE, UpdatePolicy.evaluateDecision(293L, optionalManifest, baseNow).mode)
        // 强制更新 (current = 285 < min 290)
        assertEquals(UpdateDecisionMode.FORCE_UPDATE, UpdatePolicy.evaluateDecision(285L, optionalManifest, baseNow).mode)

        // 暂停推送 (pause)：普通更新停止弹窗推送
        val pausedJson = buildSignedManifestJson(policyAction = "pause", latestVersionCode = 300L, minSupportedVersionCode = 290L)
        val pausedManifest = (UpdatePolicy.verifyManifest(pausedJson, trustedKeys) as ManifestVerifyResult.Valid).manifest
        assertEquals(UpdateDecisionMode.NONE, UpdatePolicy.evaluateDecision(293L, pausedManifest, baseNow).mode)

        // 紧急解除强制更新 (emergency_unlock)：即使旧客户端原本被锁，立即解除强制拦截
        val unlockJson = buildSignedManifestJson(
            policyRevision = 5L,
            policyAction = "emergency_unlock",
            updateEnabled = false,
            latestVersionCode = 300L,
            minSupportedVersionCode = 1L,
        )
        val unlockManifest = (UpdatePolicy.verifyManifest(unlockJson, trustedKeys) as ManifestVerifyResult.Valid).manifest
        assertEquals(UpdateDecisionMode.NONE, UpdatePolicy.evaluateDecision(285L, unlockManifest, baseNow).mode)
    }

    @Test
    fun `multi-node selection chooses highest policyRevision and blocks replay or expired policies`() {
        val oldForce = buildSignedManifestJson(
            policyRevision = 10L,
            policyAction = "normal",
            latestVersionCode = 295L,
            minSupportedVersionCode = 295L,
        )
        val newerEmergencyUnlock = buildSignedManifestJson(
            policyRevision = 11L,
            policyAction = "emergency_unlock",
            updateEnabled = false,
            latestVersionCode = 295L,
            minSupportedVersionCode = 1L,
        )
        val expiredHighRev = buildSignedManifestJson(
            policyRevision = 99L,
            expiresAtMs = baseNow - 1000L,
        )

        val selection = UpdatePolicy.selectAuthoritativeManifest(
            candidates = listOf(
                UpdatePolicy.NodeCandidate("stale-cdn", oldForce),
                UpdatePolicy.NodeCandidate("live-edge", newerEmergencyUnlock),
                UpdatePolicy.NodeCandidate("expired-node", expiredHighRev),
            ),
            expectedChannel = "stable",
            nowMs = baseNow,
            minAcceptedRevision = 10L,
            trustedKeysSpki = trustedKeys,
        )

        assertEquals("live-edge", selection.selectedNodeId)
        assertEquals(11L, selection.manifest?.policyRevision)
        assertEquals("emergency_unlock", selection.manifest?.policyAction)

        // 重放旧序列号 (revision 10 < minAcceptedRevision 11) 必须被拒绝
        val replayCheck = UpdatePolicy.selectAuthoritativeManifest(
            candidates = listOf(UpdatePolicy.NodeCandidate("replay-attacker", oldForce)),
            expectedChannel = "stable",
            nowMs = baseNow,
            minAcceptedRevision = 11L,
            trustedKeysSpki = trustedKeys,
        )
        assertNull(replayCheck.manifest)
        assertTrue(replayCheck.rejections.any { it.second == "stale_policy_revision_replay" })
    }

    @Test
    fun `offline grace degrades force update to optional after grace window so offline local users are never bricked`() {
        val forceJson = buildSignedManifestJson(
            latestVersionCode = 300L,
            minSupportedVersionCode = 295L,
            offlineGraceHours = 48,
        )
        val manifest = (UpdatePolicy.verifyManifest(forceJson, trustedKeys) as ManifestVerifyResult.Valid).manifest

        // 离线 24 小时内：仍执行强制更新
        val after24h = baseNow + 24L * 3600_000L
        assertEquals(
            UpdateDecisionMode.FORCE_UPDATE,
            UpdatePolicy.evaluateDecision(293L, manifest, nowMs = after24h, lastVerifiedAtMs = baseNow).mode,
        )

        // 离线超过 48 小时宽限期（如纯离线本地音乐设备）：自动降级为普通提醒，不锁死用户
        val after72h = baseNow + 72L * 3600_000L
        assertEquals(
            UpdateDecisionMode.OPTIONAL_UPDATE,
            UpdatePolicy.evaluateDecision(293L, manifest, nowMs = after72h, lastVerifiedAtMs = baseNow).mode,
        )
    }

    @Test
    fun `state store persists verified policy, re-verifies signature on cold start, and manages snooze`() {
        val store = UpdateStateStore(context)
        val validJson = buildSignedManifestJson(policyRevision = 7L, latestVersionCode = 298L, minSupportedVersionCode = 295L)
        val manifest = (UpdatePolicy.verifyManifest(validJson, trustedKeys) as ManifestVerifyResult.Valid).manifest

        store.saveVerifiedPolicy(manifest, baseNow)
        val loaded = store.loadVerifiedPolicy("stable", trustedKeys)
        assertNotNull(loaded)
        assertEquals(7L, loaded?.highestPolicyRevision)
        assertEquals(298L, loaded?.manifest?.latestVersionCode)

        // 篡改本地 SharedPreferences 里的 JSON -> 冷启动重验签直接拒绝
        val corruptedJson = JSONObject(validJson).put("minSupportedVersionCode", 297L).toString()
        context.getSharedPreferences("tingyu_native_update_state_v1", Context.MODE_PRIVATE)
            .edit()
            .putString("verified_manifest_json:stable", corruptedJson)
            .commit()
        assertNull(store.loadVerifiedPolicy("stable", trustedKeys))

        // 普通更新稍后提醒冷却
        store.snoozeOptionalUpdate(298L, baseNow + 3600_000L)
        assertTrue(store.isOptionalUpdateSnoozed(298L, baseNow + 1000L))
        assertFalse(store.isOptionalUpdateSnoozed(298L, baseNow + 7200_000L))
    }

    @Test
    fun `apk verifier blocks missing, size mismatch, and sha256 mismatch files before installation`() {
        val tempApk = File(context.cacheDir, "candidate-test.apk")
        tempApk.writeBytes(ByteArray(2 * 1024 * 1024) { 0x42 })
        val realSha = ApkVerifier.computeFileSha256(tempApk)

        // 1. 大小不符
        val wrongSizeManifest = (UpdatePolicy.verifyManifest(
            buildSignedManifestJson(apkSizeBytes = 3 * 1024 * 1024L, sha256 = realSha),
            trustedKeys,
        ) as ManifestVerifyResult.Valid).manifest
        val sizeRes = ApkVerifier.verifyDownloadedApk(context, tempApk, wrongSizeManifest, 293L)
        assertEquals("size_mismatch", (sizeRes as ApkVerifyResult.Invalid).code)

        // 2. SHA-256 摘要不符
        val wrongShaManifest = (UpdatePolicy.verifyManifest(
            buildSignedManifestJson(apkSizeBytes = 2 * 1024 * 1024L, sha256 = "b".repeat(64)),
            trustedKeys,
        ) as ManifestVerifyResult.Valid).manifest
        val shaRes = ApkVerifier.verifyDownloadedApk(context, tempApk, wrongShaManifest, 293L)
        assertEquals("sha256_mismatch", (shaRes as ApkVerifyResult.Invalid).code)

        // 3. 非法 APK 压缩包结构拦截
        val corruptArchiveManifest = (UpdatePolicy.verifyManifest(
            buildSignedManifestJson(apkSizeBytes = 2 * 1024 * 1024L, sha256 = realSha),
            trustedKeys,
        ) as ManifestVerifyResult.Valid).manifest
        val archiveRes = ApkVerifier.verifyDownloadedApk(context, tempApk, corruptArchiveManifest, 293L)
        assertEquals("invalid_apk_archive", (archiveRes as ApkVerifyResult.Invalid).code)

        tempApk.delete()
    }
    @Test fun dialogPreviewRequiresExactInstalledBaseAndRejectsFullResumeAndExpiredPolicy() {
        val info=context.applicationInfo;val previous=info.sourceDir;val splits=info.splitSourceDirs
        val base=File(context.cacheDir,"preview-installed.apk").apply { writeBytes(ByteArray(1024){12}) }
        val descriptor=deltaEntry(base,"a".repeat(64))
        val now=System.currentTimeMillis()
        val signed=buildSignedManifestJson(latestVersionCode=BuildConfig.VERSION_CODE.toLong()+1,
            publishedAtMs=now-60_000,expiresAtMs=now+60_000,deltaPackages=JSONArray().put(descriptor))
        val manifest=(UpdatePolicy.verifyManifest(signed,trustedKeys) as ManifestVerifyResult.Valid).manifest
        val downloader=UpdateDownloader(context);val dir=downloader.updatesDirectory()
        ShadowStatFs.registerStats(dir,100_000,100_000,100_000)
        info.sourceDir=base.absolutePath;info.splitSourceDirs=null
        try {
            assertEquals(manifest.deltaPackages.single(),runBlocking { downloader.previewDelta(manifest) })
            assertNull(runBlocking{downloader.previewDelta(manifest.copy(policyExpiresAtEpochMs=now-1))})
            downloader.partApkFile(manifest).writeBytes(byteArrayOf(1))
            assertNull(runBlocking{downloader.previewDelta(manifest)})
            downloader.partApkFile(manifest).delete()
            base.writeBytes(ByteArray(1024){13});assertNull(runBlocking{downloader.previewDelta(manifest)})
            base.writeBytes(ByteArray(1024){12});info.splitSourceDirs=arrayOf("split.apk")
            assertNull(runBlocking{downloader.previewDelta(manifest)}); info.splitSourceDirs=null
            ShadowStatFs.registerStats(dir,10,10,10)
            assertNull(runBlocking{downloader.previewDelta(manifest)})
        } finally {
            info.sourceDir=previous;info.splitSourceDirs=splits;downloader.cleanObsoleteFiles();ShadowStatFs.unregisterStats(dir)
        }
    }

    @Test fun actual623SignedBaselineMatches624DeltaHeader() {
        val path=System.getenv("TINGYU_UI_REAL_BASE_APK")
        org.junit.Assume.assumeTrue("Real signed APK fixture supplied by local QA", !path.isNullOrBlank())
        val base=File(path!!)
        val targetHash="10ba8b302cb24d9e4b44c79d71715b03fa740a4a51a7ab1863d6dfc9957a9b82"
        val baseHash="e7e79df536f1f2c7467184f70d056fb096d6ac4da857ece43b479053c5eb59f3"
        assertEquals(61177023L,base.length());assertEquals(baseHash,ApkVerifier.computeFileSha256(base))
        val descriptor=deltaEntry(base,targetHash,"private_beta",624L)
            .put("targetReleaseId","rel-2.0.65-624").put("patchSizeBytes",7712473L)
            .put("patchSha256","db43ca0b8c9935d2f90baf601a6d6c4c262be989cb1dae32f9809d3bcf6036b8")
        val signed=buildSignedManifestJson(latestVersionName="2.0.65",latestVersionCode=624L,channel="private_beta",
            apkSizeBytes=61193688L,sha256=targetHash,deltaPackages=JSONArray().put(descriptor),policyRevision=294)
        val m=(UpdatePolicy.verifyManifest(signed,trustedKeys) as ManifestVerifyResult.Valid).manifest
        val selected=DeltaPolicy.select(m,623L,base,false)
        assertNotNull(selected);assertEquals("增量更新 · 7.4 MB",UpdateDownloadPresentation.sizeLabel(m,DownloadSnapshot(),selected))
        assertEquals("完整包 · 58.4 MB",UpdateDownloadPresentation.sizeLabel(m,DownloadSnapshot(),null))
    }

    @Test fun sameRouteAliasesSelectRealDifferenceAndFullFallbackWithoutFakeNodes() {
        fun n(id:String,priority:Int,encoding:String="")=DownloadMirror(id,"fixture-$id","https://fixture.invalid/$id",priority,encoding)
        val full=listOf(n("cnb-beta-primary",0,"aes-256-ctr"),n("beta-r2-primary",1),n("beta-r2-backup",2))
        val delta=listOf(n("cnb-beta-delta-primary",0,"aes-256-ctr"),n("beta-delta-primary",1),n("beta-delta-backup",2))
        assertEquals(listOf("beta-delta-backup","cnb-beta-delta-primary","beta-delta-primary"),UpdateDownloadPresentation.ordered(delta,"beta-r2-backup").map{it.id})
        assertEquals("beta-r2-primary",UpdateDownloadPresentation.ordered(full,"beta-delta-primary").first().id)
        assertEquals(listOf("CNB 加速","主节点","备用节点"),delta.map(UpdateDownloadPresentation::shortLabel))
        assertEquals("fixture-custom",UpdateDownloadPresentation.shortLabel(n("custom",1)))
        assertEquals("beta-delta-primary",UpdateDownloadPresentation.ordered(delta.drop(1),"cnb-beta-primary").first().id)
    }
}
