package io.github.huleixin.tingyu

import android.content.Context
import android.net.Uri
import android.os.Build
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.huleixin.tingyu.update.BetaAuthManager
import io.github.huleixin.tingyu.update.BetaSourceReceipt
import io.github.huleixin.tingyu.update.BetaSourceStore
import io.github.huleixin.tingyu.update.UpdateManager
import io.github.huleixin.tingyu.update.UpdatePolicy
import io.github.huleixin.tingyu.update.UpdateStateStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.MessageDigest
import java.util.zip.ZipFile

/** Temporary original signed 588 isolated recipient QA only. No policy/invite/receipt secrets are emitted. */
@RunWith(AndroidJUnit4::class)
class ThemeProtected588QaDeviceTest {
    private val args get()=InstrumentationRegistry.getArguments()
    private val official=listOf("https://feedback.20262000.xyz")
    private fun digest(file:File)=MessageDigest.getInstance("SHA-256").run{
        file.inputStream().use{input->val b=ByteArray(32768);while(true){val n=input.read(b);if(n<0)break;update(b,0,n)}}
        digest().joinToString(""){"%02x".format(it)}
    }
    private fun expected(key:String)=args.getString(key).orEmpty().also{check(it.matches(Regex("[a-f0-9]{64}"))){"Missing expected QA hash"}}
    @Suppress("DEPRECATION") private fun context():Context=InstrumentationRegistry.getInstrumentation().targetContext.also{ctx->
        check(ctx.packageName=="io.github.huleixin.tingyu"&&Build.HARDWARE in setOf("ranchu","goldfish"))
        check(args.getString("approvedWorkshopQaDevice")=="emulator-5562-588")
        check(ctx.packageManager.getPackageInfo(ctx.packageName,0).versionCode==588)
        assertEquals(expected("expectedApkSha256"),digest(File(ctx.applicationInfo.sourceDir)))
    }
    private fun qa(ctx:Context)=checkNotNull(ctx.getExternalFilesDir("workshop-beta-qa")).also{check(it.isDirectory||it.mkdirs())}
    private fun marker(ctx:Context,name:String,j:JSONObject){val f=File(qa(ctx),name);check(!f.exists());f.writeText(j.toString())}
    private suspend fun proof(ctx:Context,manager:BetaAuthManager){
        val result=manager.fetchPrivateBetaPolicy("private_beta",official)
        check(result is BetaAuthManager.PrivatePolicyResult.Success){"Official beta policy unavailable"}
        val manifest=checkNotNull(UpdatePolicy.selectAuthoritativeManifest(listOf(UpdatePolicy.NodeCandidate(result.nodeId,result.rawJson)),"private_beta",System.currentTimeMillis(),UpdateStateStore(ctx).getHighestPolicyRevision("private_beta")).manifest)
        check(manifest.channel=="private_beta"&&manifest.latestVersionCode==588L&&manifest.policyExpiresAtEpochMs>System.currentTimeMillis())
    }
    @Test fun redeemOneTemporaryTester()=runBlocking{
        val ctx=context();val manager=BetaAuthManager(ctx);val invite=File(qa(ctx),"one-time-invite.txt")
        if(manager.hasActiveAuthorization()){
            val verified=manager.verifyAuthorization("private_beta",official)
            when(verified){
                is BetaAuthManager.VerifyResult.Valid -> {
                    check(verified.record.role=="tester"&&verified.record.expiresAtMs>System.currentTimeMillis()&&verified.record.expiresAtMs-System.currentTimeMillis()<=26*60*60_000L)
                    check(!invite.exists())
                }
                is BetaAuthManager.VerifyResult.Rejected -> manager.clearLocalAuthorization()
                else -> error("Prior QA authorization unavailable; do not replace")
            }
        }
        if(!manager.hasActiveAuthorization()){
            check(invite.isFile&&invite.length() in 6..256)
            val code=try{invite.readText(Charsets.UTF_8).trim()}finally{check(invite.delete())}
            check(code.length in 6..128&&code.matches(Regex("[A-Za-z0-9-]+")))
            val redeemed=manager.redeemInviteCode(code,official)
            check(redeemed is BetaAuthManager.RedeemResult.Success){"Official temporary tester redemption failed"}
            check(redeemed.record.role=="tester"&&redeemed.record.expiresAtMs>System.currentTimeMillis()&&redeemed.record.expiresAtMs-System.currentTimeMillis()<=26*60*60_000L)
        }
        val update=UpdateManager.getInstance(ctx)
        if(update.activeChannel!="private_beta")check(update.switchChannel("private_beta")=="private_beta")
        proof(ctx,manager);check(update.activeChannel=="private_beta")
        marker(ctx,"online588-temporary-tester.json",JSONObject().put("apkSha256",expected("expectedApkSha256")).put("version",588).put("temporaryTester",true).put("signedPolicyVerified",true))
    }
    private fun matching(store:BetaSourceStore,apk:String,theme:String?,source:String):BetaSourceReceipt=checkNotNull(store.list().singleOrNull{
        it.apkSha==apk&&it.themeSha==theme&&it.sourceSha==source&&it.version==588L&&it.expiry>System.currentTimeMillis()
    }){"Matching durable corresponding-source receipt missing"}
    private suspend fun sourceProof(ctx:Context,store:BetaSourceStore,r:BetaSourceReceipt,name:String):Long{
        val target=File(qa(ctx),name);check(!target.exists())
        try{assertTrue("Actual corresponding source retrieval failed",store.download(r,Uri.fromFile(target)));assertEquals(r.size,target.length());assertEquals(r.sourceSha,digest(target));ZipFile(target).use{assertTrue(it.size()>0)};return target.length()}
        finally{if(target.exists())check(target.delete())}
    }
    @Test fun diagnoseActualProtectedTheme()=runBlocking{
        val ctx=context();val manager=BetaAuthManager(ctx);check(manager.hasActiveAuthorization())
        val channel=UpdateManager.getInstance(ctx).activeChannel
        val preferred=UpdateStateStore(ctx).getPreferredChannel("stable")
        proof(ctx,manager)
        fun safe(e:Throwable):String{
            val raw=if(e is io.github.huleixin.tingyu.workshop.WorkshopException)e.code else e.javaClass.simpleName
            return raw.takeIf{it.matches(Regex("[A-Za-z0-9_]{1,80}"))}?:"unclassified"
        }
        val themeCode=withContext(Dispatchers.IO){try{val m=io.github.huleixin.tingyu.workshop.WorkshopOnlineBootstrap.protectedThemeCatalog(ctx);if(m.optString("sha256")==expected("expectedThemeSha256"))"ok" else "metadata_mismatch"}catch(e:Exception){safe(e)}}
        val sourceCode=withContext(Dispatchers.IO){try{
            val r=io.github.huleixin.tingyu.workshop.WorkshopOnlineBootstrap.claimInstalledSource(ctx){false}
            val parsed=BetaSourceReceipt.parse(r.token,r.releaseId,r.apkSha256,r.size,r.versionCode)
            if(parsed==null||parsed.sourceSha!=expected("expectedSourceSha256")||parsed.apkSha!=expected("expectedApkSha256"))"receipt_mismatch"
            else if(BetaSourceStore(ctx).save(parsed))"ok" else "receipt_storage"
        }catch(e:Exception){safe(e)}}
        marker(ctx,"online588-protected-diagnostic.json",JSONObject().put("version",588).put("activeChannel",channel).put("preferredChannel",preferred).put("themeCatalogCode",themeCode).put("appSourceReceiptCode",sourceCode))
        // Safe bounded categories only; receipt/policy bodies never emitted.
        println("QA_THEME_CATALOG="+themeCode+" QA_APP_SOURCE_RECEIPT="+sourceCode+" active="+channel+" preferred="+preferred)
    }
    @Test fun normalProtectedThemeAndCorrespondingSources()=runBlocking{
        val ctx=context();val manager=BetaAuthManager(ctx);check(manager.hasActiveAuthorization());check(UpdateManager.getInstance(ctx).activeChannel=="private_beta")
        proof(ctx,manager)
        val apk=expected("expectedApkSha256");val theme=expected("expectedThemeSha256");val themeSource=expected("expectedThemeSourceSha256");val apkSource=expected("expectedSourceSha256")
        val metadata=withContext(Dispatchers.IO){
            ThemeRearPackages.check(ctx)
            ThemeRearPackages.download(ctx)
            val m=ThemeRearPackages.exportMeta(ctx,false)
            assertEquals("private_beta",m.getString("channel"));assertEquals("1.2.26",m.getString("themeVersion"));assertEquals(theme,m.getString("sha256"))
            val file=ThemeRearPackages.exportFile(ctx,m);assertEquals(m.getLong("fileSize"),file.length());assertEquals(theme,digest(file))
            ZipFile(file).use{z->checkNotNull(z.getEntry("manifest.xml"));val resource=JSONObject(z.getInputStream(checkNotNull(z.getEntry("theme-resource.json"))).bufferedReader().use{it.readText()})
                assertEquals("tingyu-theme-1.2.26-51bf82de73ef-maml",resource.getString("themeBuildId"))
                assertEquals("tingyu-theme-1.2.26-51bf82de73ef-html",resource.getString("htmlBuildId"))
                assertEquals("tingyu-theme-1.2.26-97677cad8a06-js",resource.getString("rendererBuildId"))
            };m
        }
        val store=BetaSourceStore(ctx)
        val tr=matching(store,apk,theme,themeSource)
        if(store.list().none{it.apkSha==apk&&it.themeSha==null&&it.sourceSha==apkSource&&it.version==588L})checkNotNull(store.claimInstalled())
        val ar=matching(BetaSourceStore(ctx),apk,null,apkSource)
        assertEquals(ar.releaseId,tr.releaseId)
        val themeBytes=sourceProof(ctx,store,tr,"qa588-theme-source.zip")
        val appBytes=sourceProof(ctx,store,ar,"qa588-app-source.zip")
        marker(ctx,"online588-theme-and-sources.json",JSONObject().put("version",588).put("apkSha256",apk).put("themeSha256",theme).put("themeBytes",metadata.getLong("fileSize")).put("themeBuildId",metadata.getString("themeBuildId")).put("themeSourceSha256",themeSource).put("themeSourceBytes",themeBytes).put("appSourceSha256",apkSource).put("appSourceBytes",appBytes).put("receiptPersisted",true).put("nativeNormalThemeExport",true))
    }
    @Test fun sourceReceiptsSurviveActualRevocationButCachedThemeExportDenied()=runBlocking{
        val ctx=context();val manager=BetaAuthManager(ctx)
        val proofFile=File(qa(ctx),"online588-theme-and-sources.json");check(proofFile.isFile)
        val proof=JSONObject(proofFile.readText());val apk=expected("expectedApkSha256");val theme=expected("expectedThemeSha256");val themeSource=expected("expectedThemeSourceSha256");val apkSource=expected("expectedSourceSha256")
        assertEquals(apk,proof.getString("apkSha256"));assertEquals(theme,proof.getString("themeSha256"))
        // Require confirmed official revocation, never simulate by clearing an otherwise valid record.
        val verified=manager.verifyAuthorization("private_beta",official)
        check(verified is BetaAuthManager.VerifyResult.Rejected&&verified.code !in setOf("not_authorized","beta_expired")){"Expected real owner-revoked temporary tester"}
        manager.clearLocalAuthorization();assertFalse(manager.hasActiveAuthorization())
        val meta=JSONObject().put("channel","private_beta").put("sha256",theme).put("fileSize",proof.getLong("themeBytes")).put("themeBuildId",proof.getString("themeBuildId"))
        withContext(Dispatchers.IO){
            assertTrue("Private cached metadata unexpectedly exported after revocation",runCatching{ThemeRearPackages.exportMeta(ctx,false)}.isFailure)
            assertTrue("Private cached package unexpectedly exported after revocation",runCatching{ThemeRearPackages.exportFile(ctx,meta)}.isFailure)
        }
        val store=BetaSourceStore(ctx);val tr=matching(store,apk,theme,themeSource);val ar=matching(store,apk,null,apkSource)
        val themeBytes=sourceProof(ctx,store,tr,"qa588-theme-source-after-revoke.zip")
        val appBytes=sourceProof(ctx,store,ar,"qa588-app-source-after-revoke.zip")
        marker(ctx,"online588-post-revoke.json",JSONObject().put("version",588).put("apkSha256",apk).put("themeSha256",theme).put("revocationVerified",true).put("cachedThemeExportDenied",true).put("themeSourceSha256",themeSource).put("themeSourceBytes",themeBytes).put("appSourceSha256",apkSource).put("appSourceBytes",appBytes).put("sourceReceiptsSurvived",true))
    }
}

