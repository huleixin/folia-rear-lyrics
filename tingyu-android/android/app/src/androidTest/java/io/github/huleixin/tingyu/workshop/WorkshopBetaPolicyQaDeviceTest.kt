package io.github.huleixin.tingyu.workshop

import android.os.Build
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.huleixin.tingyu.update.BetaAuthManager
import io.github.huleixin.tingyu.update.UpdatePolicy
import io.github.huleixin.tingyu.update.UpdateStateStore
import kotlinx.coroutines.runBlocking
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/** Owner-approved single temporary tester only, target original signed APK on isolated emulator.
 * No embedded invite, credentials or test trust. Raw signed policy never printed. */
@RunWith(AndroidJUnit4::class)
class WorkshopBetaPolicyQaDeviceTest {
    @Test fun redeemOneTesterAndFetchSignedPolicy()=runBlocking {
        val inst=InstrumentationRegistry.getInstrumentation()
        val context=inst.targetContext
        check(context.packageName=="io.github.huleixin.tingyu" && Build.HARDWARE in setOf("ranchu","goldfish")){"Isolated original emulator only"}
        check(InstrumentationRegistry.getArguments().getString("approvedWorkshopQaDevice")=="emulator-5562-585"){"Explicit scoped QA only"}
        @Suppress("DEPRECATION")
        check(context.packageManager.getPackageInfo(context.packageName,0).versionCode==585){"Expected existing original v585"}
        val dir=checkNotNull(context.getExternalFilesDir("workshop-beta-qa"))
        check(dir.isDirectory || dir.mkdirs())
        val input=File(dir,"one-time-invite.txt")
        val output=File(dir,"signed-private-beta-policy.json")
        check(!output.exists()){"Previous QA output must be removed"}
        val manager=BetaAuthManager(context)
        val official=listOf("https://feedback.20262000.xyz")
        // Never overwrite a still-valid tester; clear only an explicitly rejected prior test authorization.
        if(manager.hasActiveAuthorization()){
            when(val status=manager.verifyAuthorization("private_beta",official)){
                is BetaAuthManager.VerifyResult.Rejected->manager.clearLocalAuthorization()
                is BetaAuthManager.VerifyResult.Valid->Unit
                else->error("Prior authorization verification unavailable; do not replace")
            }
        }
        if(!manager.hasActiveAuthorization()){
            check(input.isFile&&input.length() in 6..256){"One-time approved test invite required"}
            val code=try{input.readText(Charsets.UTF_8).trim()}finally{check(input.delete())}
            check(code.length in 6..128&&code.matches(Regex("[A-Za-z0-9-]+"))){"Invalid QA invite"}
            val result=manager.redeemInviteCode(code,official)
            check(result is BetaAuthManager.RedeemResult.Success){"Official QA invite redemption did not succeed"}
            val record=result.record
            check(record.role=="tester"&&record.expiresAtMs>System.currentTimeMillis()&&record.expiresAtMs-System.currentTimeMillis()<=26*60*60_000L){"Only approved short-lived tester"}
        } else {check(!input.exists()){"Existing authorization must not be replaced"}}
        val store=UpdateStateStore(context)
        val fetched=manager.fetchPrivateBetaPolicy("private_beta",official)
        check(fetched is BetaAuthManager.PrivatePolicyResult.Success){"Official signed beta policy unavailable"}
        val verified=UpdatePolicy.selectAuthoritativeManifest(listOf(UpdatePolicy.NodeCandidate(fetched.nodeId,fetched.rawJson)),"private_beta",System.currentTimeMillis(),store.getHighestPolicyRevision("private_beta")).manifest
        checkNotNull(verified){"Signed beta manifest did not validate"}
        check(verified.channel=="private_beta"&&verified.latestVersionCode==585L&&verified.policyExpiresAtEpochMs>System.currentTimeMillis()){"Expected existing current beta v585"}
        // Existing approved app preference only, not a production authorization change.
        store.setPreferredChannel("private_beta")
        output.outputStream().use{stream->stream.write(verified.rawJson.toByteArray(Charsets.UTF_8));stream.flush()}
        check(output.length() in 1..262144)
    }
}
