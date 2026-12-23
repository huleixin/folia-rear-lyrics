package io.github.huleixin.tingyu.workshop

import android.net.Uri
import android.os.Build
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.huleixin.tingyu.update.BetaAuthManager
import io.github.huleixin.tingyu.update.BetaSourceStore
import io.github.huleixin.tingyu.update.UpdateManager
import io.github.huleixin.tingyu.update.UpdatePolicy
import io.github.huleixin.tingyu.update.UpdateStateStore
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.MessageDigest

/** Owner-approved original signed 585 isolation only; no fixtures, endpoint overrides, test trust or credential logging. */
@RunWith(AndroidJUnit4::class)
class WorkshopOnline586QaDeviceTest {
    private val ids=listOf("ext:cloudy.huanjing","ext:zilux.pixel-journey","ext:folium.moonfall","ext:wjk.sweet-lyrics")
    @Suppress("DEPRECATION") private fun checkedContext()=InstrumentationRegistry.getInstrumentation().targetContext.also{ctx->
        check(ctx.packageName=="io.github.huleixin.tingyu"&&Build.HARDWARE in setOf("ranchu","goldfish"))
        check(InstrumentationRegistry.getArguments().getString("approvedWorkshopQaDevice")=="emulator-5562-586")
        check(ctx.packageManager.getPackageInfo(ctx.packageName,0).versionCode==586)
        check(BetaAuthManager(ctx).hasActiveAuthorization())
        val updater=UpdateManager.getInstance(ctx)
        if(updater.activeChannel!="private_beta")check(updater.switchChannel("private_beta")=="private_beta")
        check(updater.activeChannel=="private_beta")
    }
    private suspend fun await(message:String,timeout:Long=120_000L,check:()->Boolean){
        val limit=SystemClock.elapsedRealtime()+timeout
        while(!check()&&SystemClock.elapsedRealtime()<limit)delay(200)
        assertTrue(message,check())
    }
    private fun rows(s:JSONObject,key:String):List<JSONObject> =(s.optJSONArray(key)?:JSONArray()).let{a->(0 until a.length()).mapNotNull{a.optJSONObject(it)}}
    private fun id(row:JSONObject)=row.optJSONObject("manifest")?.optString("id").orEmpty()
    private fun hash(file:File)=MessageDigest.getInstance("SHA-256").run{file.inputStream().use{input->val b=ByteArray(32768);while(true){val n=input.read(b);if(n<0)break;update(b,0,n)}};digest().joinToString(""){"%02x".format(it)}}

    @Test fun actualOnlineFourResources()=runBlocking{
        val ctx=checkedContext();val args=InstrumentationRegistry.getArguments()
        val expectedApk=args.getString("expectedApkSha256").orEmpty()
        check(expectedApk.matches(Regex("[a-f0-9]{64}")))
        val actualApk=File(ctx.applicationInfo.sourceDir);assertEquals(expectedApk,hash(actualApk))
        val store=WorkshopStore.get(ctx)
        store.refresh();await("Real signed catalogue not available via native normal HTTPS"){store.state.value.optBoolean("catalogFresh")}
        val catalog=rows(store.state.value,"catalogEntries")
        assertEquals(ids.toSet(),catalog.map(::id).toSet());assertEquals(4,catalog.size)
        // The isolated original installation must have no user's Stage Workshop ledger.
        assertTrue("Expected clean isolated original ledger before real network download",rows(store.state.value,"installed").isEmpty())
        val installed=JSONArray()
        for(stageId in ids){
            val before=SystemClock.elapsedRealtime();store.install(stageId)
            await("Real downloaded stage did not verify/install: $stageId") { rows(store.state.value,"installed").any{r->id(r)==stageId&&r.optBoolean("available")} }
            assertTrue("Actual installed stage cannot select in native front",store.select("front",stageId))
            val active=checkNotNull(store.activeStage("front"))
            assertEquals(stageId,active.optJSONObject("manifest")?.optString("id"))
            assertEquals("manual",active.optString("scope"))
            installed.put(JSONObject().put("id",stageId).put("versionCode",active.optJSONObject("manifest")?.optLong("versionCode")).put("verified",true).put("installMs",SystemClock.elapsedRealtime()-before))
        }
        assertEquals(4,rows(store.state.value,"installed").size)
        val dir=checkNotNull(ctx.getExternalFilesDir("workshop-beta-qa"))
        File(dir,"online586-resources-verified.json").writeText(JSONObject().put("version",586).put("apkSha256",expectedApk).put("catalogCount",catalog.size).put("installed",installed).toString())
    }

    @Test fun actualCorrespondingSource()=runBlocking{
        val ctx=checkedContext();val args=InstrumentationRegistry.getArguments()
        val expectedSource=args.getString("expectedSourceSha256").orEmpty()
        val expectedApk=args.getString("expectedApkSha256").orEmpty()
        check(expectedApk.matches(Regex("[a-f0-9]{64}"))&&expectedSource.matches(Regex("[a-f0-9]{64}")))
        assertEquals(expectedApk,hash(File(ctx.applicationInfo.sourceDir)))
        val fetched=BetaAuthManager(ctx).fetchPrivateBetaPolicy("private_beta",listOf("https://feedback.20262000.xyz"))
        check(fetched is BetaAuthManager.PrivatePolicyResult.Success){"Official postpublish signed beta policy unavailable"}
        val verified=checkNotNull(UpdatePolicy.selectAuthoritativeManifest(listOf(UpdatePolicy.NodeCandidate(fetched.nodeId,fetched.rawJson)),"private_beta",System.currentTimeMillis(),UpdateStateStore(ctx).getHighestPolicyRevision("private_beta")).manifest)
        check(verified.channel=="private_beta"&&verified.latestVersionCode==586L&&verified.policyExpiresAtEpochMs>System.currentTimeMillis()){"Expected real current beta 586"}
        val policyDir=checkNotNull(ctx.getExternalFilesDir("workshop-beta-qa"));val policy=File(policyDir,"signed-private-beta-policy.json")
        check(!policy.exists());policy.writeText(verified.rawJson);check(policy.length() in 1..262144)
        val rawReceipt=try{WorkshopOnlineBootstrap.claimInstalledSource(ctx){false}}catch(e:WorkshopException){throw AssertionError("Actual source strict error: ${e.message}")}
        val validatedReceipt=io.github.huleixin.tingyu.update.BetaSourceReceipt.parse(rawReceipt.token,rawReceipt.releaseId,rawReceipt.apkSha256,rawReceipt.size,rawReceipt.versionCode)
        assertNotNull("Actual source-only receipt schema rejected by Android parser",validatedReceipt)
        assertEquals("Receipt SHA mismatch",rawReceipt.sourceSha256,validatedReceipt?.sourceSha)
        assertEquals("Receipt expiry mismatch",rawReceipt.expiresAt,validatedReceipt?.expiry)
        val source=BetaSourceStore(ctx)
        val receipt=source.list().firstOrNull{it.apkSha==expectedApk&&it.sourceSha==expectedSource&&it.version==586L}?:source.claimInstalled()
        assertNotNull("Actual installed signed APK has no matching corresponding-source receipt",receipt)
        val r=checkNotNull(receipt)
        assertEquals(expectedApk,r.apkSha);assertEquals(expectedSource,r.sourceSha);assertEquals(586L,r.version)
        assertTrue("Durable source-only receipt not persisted",source.list().any{it.apkSha==expectedApk&&it.sourceSha==expectedSource})
        val dir=checkNotNull(ctx.getExternalFilesDir("workshop-beta-qa"));val file=File(dir,"source-verified-download.zip")
        check(!file.exists())
        try { assertTrue("Real corresponding source download failed",source.download(r,Uri.fromFile(file)));assertEquals(r.size,file.length());assertEquals(expectedSource,hash(file)) }
        finally { if(file.exists())check(file.delete()) }
        val result=JSONObject().put("version",586).put("apkSha256",expectedApk).put("sourceSha256",expectedSource).put("sourceBytes",r.size).put("releaseId",r.releaseId).put("sourceReceiptPersisted",true).put("sourceHashVerified",true)
        File(dir,"online586-source-verified.json").writeText(result.toString())
    }

    @Test fun cleanupOnlyFourTestResources()=runBlocking{
        val ctx=checkedContext();val store=WorkshopStore.get(ctx)
        assertTrue(rows(store.snapshot(),"installed").all{id(it) in ids})
        for(id in ids)store.remove(id)
        await("Test resources not removed"){rows(store.state.value,"installed").isEmpty()}
        assertNull(store.activeStage("front"));assertNull(store.activeStage("rear"))
    }
    // Airplane-mode test on the real installed app and genuine locally verified published packs.
    @Test fun installedOfflineVerifiedResources()=runBlocking{
        val ctx=checkedContext();val args=InstrumentationRegistry.getArguments();val expectedApk=args.getString("expectedApkSha256").orEmpty();assertEquals(expectedApk,hash(File(ctx.applicationInfo.sourceDir)))
        val network=ctx.getSystemService(android.net.ConnectivityManager::class.java)
        assertNull("Expected isolated Android connection disabled",network.activeNetwork)
        val store=WorkshopStore.get(ctx);val initial=store.snapshot();val installed=rows(initial,"installed");assertEquals(ids.toSet(),installed.map(::id).toSet())
        val versions=mapOf(ids[0] to 2,ids[1] to 2,ids[2] to 2,ids[3] to 1)
        val proof=JSONArray()
        for(stageId in ids){val row=installed.single{id(it)==stageId};assertTrue(row.getJSONObject("availability").getJSONObject("front").getBoolean("canUse"));assertTrue(store.select("front",stageId));val active=checkNotNull(store.activeStage("front"));assertEquals(stageId,active.getJSONObject("manifest").getString("id"));assertEquals(versions[stageId],active.getJSONObject("manifest").getInt("versionCode"));proof.put(JSONObject().put("id",stageId).put("version",versions[stageId]).put("canUseOffline",true))}
        assertTrue(store.select("front",ids[0]));store.refresh();await("Offline refresh expected bounded failed status",90_000L){store.state.value.optString("catalogNetworkStatus") in setOf("network_error","service_error")};assertEquals(ids.toSet(),rows(store.state.value,"installed").map(::id).toSet());assertTrue(rows(store.state.value,"installed").all{it.getJSONObject("availability").getJSONObject("front").getBoolean("canUse")});assertEquals(ids[0],store.activeStage("front")?.getJSONObject("manifest")?.getString("id"));assertNull(network.activeNetwork)
        File(checkNotNull(ctx.getExternalFilesDir("workshop-beta-qa")),"online586-offline-verified.json").writeText(JSONObject().put("version",586).put("apkSha256",expectedApk).put("verified",proof).put("networkStatus",store.state.value.optString("catalogNetworkStatus")).put("installedRetained",true).toString())
    }
}
