package io.github.huleixin.tingyu.stagepro

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import io.github.huleixin.tingyu.update.UpdatePolicy
import io.github.huleixin.tingyu.update.UpdateTrustAnchors
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import java.net.InetAddress
import java.net.ServerSocket
import kotlin.concurrent.thread
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33], shadows = [StagePackAtomicRenameShadow::class])
class StageProPackTest {
    private lateinit var context: Context
    private lateinit var server: ServerSocket
    private lateinit var pair: KeyPair
    private lateinit var policy: StageProPackPolicy
    private lateinit var transport: StageProPackTransport
    private val body = """{"revision":1,"styles":{"sonnet":["lyrical","calm"],"ink":["atmospheric"]}}""".toByteArray()
    @Volatile private var allowed = true
    @Volatile private var requestedRange: String? = null
    @Volatile private var servedRule: ByteArray? = null
    @Volatile private var servedManifest: String? = null
    @Volatile private var pauseBeforeEof: CountDownLatch? = null

    @Before fun setup() {
        context = ApplicationProvider.getApplicationContext()
        pair = freshKey()
        policy = StageProPackPolicy(569, mapOf("fixture" to StageProPackPolicy.encode(pair.public.encoded)))
        servedRule = body
        servedManifest = manifest(body)
        server = ServerSocket(0, 5, InetAddress.getByName("127.0.0.1"))
        thread(name = "stage-pack-http-fixture", isDaemon = true) {
            while (!server.isClosed) {
                val socket = try { server.accept() } catch (_: java.io.IOException) { break }
                socket.use {
                    try {
                        val request = socket.getInputStream().bufferedReader(Charsets.US_ASCII)
                        val isManifest = request.readLine().split(' ')[1].endsWith("/manifest.json")
                        var range: String? = null
                        while (true) {
                            val line = request.readLine() ?: break
                            if (line.isEmpty()) break
                            if (line.startsWith("Range:", ignoreCase = true)) range = line.substringAfter(':').trim()
                        }
                        val selected = if (isManifest) servedManifest.orEmpty().toByteArray() else servedRule ?: byteArrayOf()
                        if (!isManifest) requestedRange = range
                        val offset = range?.removePrefix("bytes=")?.removeSuffix("-")?.toInt() ?: 0
                        val response = socket.getOutputStream()
                        val head = if (range == null) "HTTP/1.1 200 OK\r\n"
                            else "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes $offset-${selected.size - 1}/${selected.size}\r\n"
                        response.write((head + "Content-Length: ${selected.size - offset}\r\nConnection: close\r\n\r\n").toByteArray())
                        val pause = pauseBeforeEof.takeUnless { isManifest }
                        if (pause != null) {
                            response.write(selected, offset, 12)
                            response.flush()
                            pause.await(8, TimeUnit.SECONDS)
                            response.write(selected, offset + 12, selected.size - offset - 12)
                        } else response.write(selected, offset, selected.size - offset)
                        response.flush()
                    } catch (_: Exception) { /* A cancellation deliberately closes the socket. */ }
                }
            }
        }
        transport = StageProPackTransport("http://127.0.0.1:${server.localPort}")

    }

    @After fun cleanup() { pauseBeforeEof?.countDown(); server.close() }

    @Test fun redirectIsExactlyTheApprovedHttpsCnbAssetRoute() {
        assertNotNull(StageProPackTransport.approvedCnbAsset("https://asset.cnb.cool/assets/t/03ABC789"))
        listOf(
            "http://asset.cnb.cool/assets/t/03ABC789",
            "https://asset.cnb.cool.evil.example/assets/t/03ABC789",
            "https://asset.cnb.cool:80/assets/t/03ABC789",
            "https://user@asset.cnb.cool/assets/t/03ABC789",
            "https://asset.cnb.cool/assets/t/03ABC789?q=1",
            "https://asset.cnb.cool/other/03ABC789",
        ).forEach { assertNull(it, StageProPackTransport.approvedCnbAsset(it)) }
    }

    @Test fun rejectsWrongSignerForeignChannelWrongHostTamperAndExecutableField() {
        assertEquals("manifest_signature", rejection { policy.descriptor(manifest(body, signer = freshKey())) })
        assertEquals("manifest_schema", rejection { policy.descriptor(manifest(body, channel = "stable")) })
        assertEquals("host_incompatible", rejection { policy.descriptor(manifest(body, min = 570)) })
        val descriptor = policy.descriptor(manifest(body))
        assertEquals("lyrical", policy.rules(descriptor, body).getJSONObject("styles").getJSONArray("sonnet").getString(0))
        val changed = body.clone().also { it[0] = '['.code.toByte() }
        assertEquals("data_integrity", rejection { policy.rules(descriptor, changed) })
        val bad = """{"revision":1,"styles":{"sonnet":["calm"]},"script":"evil()"}""".toByteArray()
        assertEquals("data_schema", rejection { policy.rules(policy.descriptor(manifest(bad)), bad) })
    }

    @Test fun suspendResumeInstallRestartUpgradeCorruptionDeleteThenReinstall() {
        val manager = manager()
        manager.refresh()
        await(manager, "ready")
        assertEquals(body.size.toLong(), manager.state.value.resourceBytes)
        assertNull(manager.installedRules())
        assertNull(requestedRange)
        val target = policy.descriptor(manifest(body))
        val path = File(context.noBackupFilesDir, "stage-pro").also { it.mkdirs() }
        File(path, "${target.filename}.part").writeBytes(body.copyOf(12))
        manager.download()
        await(manager, "installed")
        assertEquals("bytes=12-", requestedRange)
        manager.setSmartEnabled(true)
        waitUntil { manager.state.value.smartEnabled }
        assertEquals(1, manager.installedRules()?.getInt("revision"))
        assertTrue(manager.state.value.localBytes >= body.size)

        val restarted = manager()
        restarted.initializeEnabled()
        await(restarted, "installed")
        assertTrue(restarted.state.value.smartEnabled)
        val next = body.decodeToString().replace("\"revision\":1", "\"revision\":2").toByteArray()
        servedRule = next.copyOf().also { it[it.lastIndex] = ']'.code.toByte() }
        servedManifest = manifest(next, 2)
        restarted.refresh()
        await(restarted, "update_available")
        restarted.download()
        await(restarted, "failed")
        assertEquals("data_integrity", restarted.state.value.errorCode)
        assertEquals(1, restarted.installedRules()?.getInt("revision"))

        servedRule = next
        restarted.download()
        await(restarted, "installed")
        assertEquals(2, restarted.installedRules()?.getInt("revision"))
        restarted.remove()
        await(restarted, "removed")
        assertFalse(restarted.state.value.smartEnabled)
        assertNull(restarted.installedRules())
        servedRule = body
        servedManifest = manifest(body)
        restarted.refresh()
        await(restarted, "failed")
        assertEquals("pack_rollback", restarted.state.value.errorCode)
        servedRule = next
        servedManifest = manifest(next, 2)
        restarted.refresh()
        await(restarted, "ready")
        restarted.download()
        await(restarted, "installed")
        assertFalse(restarted.state.value.smartEnabled)
    }

    @Test fun verifiedRulesRemainLocalWhenNetworkUnavailableAndCorruptCacheIsExplicit() {
        val manager=manager();manager.refresh();await(manager,"ready");manager.download();await(manager,"installed")
        manager.setSmartEnabled(true);waitUntil{manager.state.value.smartEnabled}
        assertEquals(1,manager.installedRules()?.getInt("revision"))
        server.close()
        manager.refresh();await(manager,"failed")
        assertTrue(manager.state.value.errorCode?.startsWith("manifest_network_")==true)
        assertEquals(1,manager.state.value.installedRevision)
        assertEquals(1,manager.installedRules()?.getInt("revision"))
        val restarted=manager();restarted.initializeEnabled();await(restarted,"installed")
        assertEquals(1,restarted.rulesForRuntime()?.getInt("revision"));assertTrue(restarted.state.value.smartEnabled)
        File(context.noBackupFilesDir,"stage-pro/installed.json").writeText("{broken")
        val corrupt=manager();corrupt.loadLocal();await(corrupt,"failed")
        assertEquals("storage_integrity",corrupt.state.value.errorCode);assertNull(corrupt.rulesForRuntime())
    }

    @Test fun cancelKeepsPartialButNeverInstallsUntilExplicitResume() {
        val manager = manager()
        manager.refresh()
        await(manager, "ready")
        val latch = CountDownLatch(1)
        pauseBeforeEof = latch
        manager.download()
        waitUntil { manager.state.value.transferredBytes == 12L }
        manager.cancel()
        pauseBeforeEof = null
        latch.countDown()
        await(manager, "canceled")
        assertNull(manager.state.value.installedRevision)
        val restarted = manager()
        restarted.refresh()
        await(restarted, "ready")
        restarted.download()
        await(restarted, "installed")
        assertEquals("bytes=12-", requestedRange)
    }

    @Test fun entitlementLossStopsUseWithoutDeletingInstallAndUnauthorisedRefreshFails() {
        val manager = manager()
        allowed = false
        manager.refresh()
        await(manager, "failed")
        assertEquals("not_entitled", manager.state.value.errorCode)
        allowed = true
        manager.refresh()
        await(manager, "ready")
        manager.download()
        await(manager, "installed")
        manager.setSmartEnabled(true)
        waitUntil { manager.state.value.smartEnabled }
        allowed = false
        manager.onEntitlementChanged()
        assertFalse(manager.state.value.smartEnabled)
        assertNull(manager.installedRules())
        assertEquals(1, manager.state.value.installedRevision)
    }

    private fun manager() = StageProPackManager(context, transport, policy) { allowed }
    private fun await(manager: StageProPackManager, phase: String) {
        try { waitUntil { manager.state.value.phase == phase } } catch (e: AssertionError) {
            fail("Expected $phase, observed ${manager.state.value}")
        }
    }
    private fun waitUntil(condition: () -> Boolean) {
        val end = System.nanoTime() + TimeUnit.SECONDS.toNanos(8)
        while (!condition() && System.nanoTime() < end) Thread.sleep(20)
        assertTrue("stage pack state did not settle", condition())
    }

    private fun rejection(block: () -> Any): String = try { block(); "accepted" } catch (e: PackException) { e.code }
    private fun freshKey(): KeyPair = KeyPairGenerator.getInstance("EC").apply {
        initialize(ECGenParameterSpec("secp256r1"))
    }.generateKeyPair()

    private fun manifest(bytes: ByteArray, revision: Int = 1, min: Int = 569, channel: String = "private_beta", signer: KeyPair = pair): String {
        val root = JSONObject().put("schemaVersion", 1)
            .put("appId", UpdateTrustAnchors.APP_ID).put("kind", "tingyu-stage-pro-data").put("channel", channel)
            .put("revision", revision).put("bytes", bytes.size).put("sha256", StageProPackPolicy.sha256(bytes))
            .put("minVersionCode", min).put("maxVersionCode", 600).put("keyId", "fixture")
            .put("signatureAlgorithm", UpdateTrustAnchors.SIGNATURE_ALGORITHM)
        val signature = Signature.getInstance("SHA256withECDSA").run {
            initSign(signer.private)
            update(UpdatePolicy.canonicalizeJsonObject(root).toByteArray())
            sign()
        }
        return root.put("signature", StageProPackPolicy.encode(signature)).toString()
    }
}

/** Robolectric does not perform the native rename on Windows. Keep the real same-directory disk behavior. */
@org.robolectric.annotation.Implements(android.system.Os::class)
class StagePackAtomicRenameShadow {
    companion object {
        @JvmStatic
        @org.robolectric.annotation.Implementation
        fun rename(from: String, to: String) {
            java.nio.file.Files.move(File(from).toPath(), File(to).toPath(),
                java.nio.file.StandardCopyOption.ATOMIC_MOVE, java.nio.file.StandardCopyOption.REPLACE_EXISTING)
        }
    }
}
