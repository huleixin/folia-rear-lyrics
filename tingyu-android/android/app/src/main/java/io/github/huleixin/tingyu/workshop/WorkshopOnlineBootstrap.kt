package io.github.huleixin.tingyu.workshop

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import io.github.huleixin.tingyu.BuildConfig
import io.github.huleixin.tingyu.update.ApkVerifyResult
import io.github.huleixin.tingyu.update.BetaAuthManager
import io.github.huleixin.tingyu.update.UpdateManifest
import io.github.huleixin.tingyu.update.UpdatePolicy
import io.github.huleixin.tingyu.update.UpdateStateStore
import io.github.huleixin.tingyu.update.UpdateTrustAnchors
import kotlinx.coroutines.runBlocking
import java.io.File
import java.security.MessageDigest

/** Only independently verified private-beta resource origin and dedicated public key are enrolled here.
 * No update signing private key, beta credential, admin secret, or test fixture trust is embedded. */
internal object WorkshopOnlineBootstrap {
    private const val VERIFIED_HOST="workshop-beta.20262000.xyz"
    private const val VERIFIED_SIGNING_PUBLIC_KEY_SPKI="MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEDtr8mrDEFcSja2lUpL46zcOqfvO42XT0ANfgR0sS7mSkrN5vroA/pfLNeplqpBp+N4dE2Aekc1nauw3kWuBtpQ=="
    internal val STABLE_HOSTS=listOf("feedback.20262000.xyz","tingyu-feedback-api.2473297053.workers.dev")
    internal const val STABLE_SIGNING_PUBLIC_KEY_SPKI="MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEsikkNvM5qUK8Ef0Ynvme0PE12rd7LKj8FECXkZCa7GFimFb4VDa/C9PtLZIQHkZBzse6Az1mp/LsXA+1Q4JYCQ=="
    private class SourceAccess(val transport:WorkshopHttpsTransport,val proof:()->WorkshopBetaProof,val verify:(String)->WorkshopBetaProof)
    /** The original 14 paid workshop resources always use the stable channel.
     * The private-beta v4 catalogue is a separate signed storage namespace. Compatible
     * hosts reuse approved resources, but each still needs a live beta proof. */
    internal fun activeChannel(@Suppress("UNUSED_PARAMETER") context:Context):String = "stable"
    internal fun privateV4NamespaceEligible(debug:Boolean,packageName:String,hostVersion:Int,channel:String):Boolean =
        !debug&&packageName==UpdateTrustAnchors.APP_ID&&hostVersion>=618&&channel=="private_beta"
    internal fun stableV4NamespaceEligible(debug:Boolean,packageName:String,hostVersion:Int):Boolean =
        !debug&&packageName==UpdateTrustAnchors.APP_ID&&hostVersion>=627
    internal fun catalogueNamespace(context:Context):String =
        if(privateV4NamespaceEligible(BuildConfig.DEBUG,context.packageName,BuildConfig.VERSION_CODE,UpdateStateStore(context).getPreferredChannel("stable")))"private_beta-v4"
        else if(stableV4NamespaceEligible(BuildConfig.DEBUG,context.packageName,BuildConfig.VERSION_CODE))"stable-v4" else activeChannel(context)
    internal fun betaV4Authorized(context:Context):Boolean =
        catalogueNamespace(context)=="private_beta-v4"&&io.github.huleixin.tingyu.update.BetaAuthStore(context.applicationContext).loadAuthorization()?.isCurrentlyValid()==true
    fun create(context:Context):WorkshopStore {
        if(BuildConfig.DEBUG||context.packageName!=UpdateTrustAnchors.APP_ID)return WorkshopStore(context,null,null)
        val app=context.applicationContext
        return try {
            val stableV3=BuildConfig.VERSION_CODE>=610
            val stableV2=BuildConfig.VERSION_CODE>=608
            val namespace=catalogueNamespace(app)
            val stableV4=namespace=="stable-v4"
            val transport=WorkshopStableTransport(app,STABLE_HOSTS,previewCatalog=!stableV2&&BuildConfig.VERSION_CODE>=601,previewCatalogueVersion=if(BuildConfig.VERSION_CODE>=602)2 else 1,stableCatalogueV2=stableV2,stableCatalogueV3=stableV3,stableCatalogueV4=stableV4)
            val policy=WorkshopPolicy(BuildConfig.VERSION_CODE,"stable",STABLE_SIGNING_PUBLIC_KEY_SPKI,AndroidWorkshopBase64,transport::approvedUrl,setOf("front","rear"),stableV4Catalogue=stableV4)
            if(namespace=="private_beta-v4"){
                // One existing private beta proof exchange per network operation, shared
                // within this store; offline cold-start still reads the prior signed ledger.
                val protected by lazy { access(app).transport }
                val preview=WorkshopV4Transport(app,transport,{protected},{betaV4Authorized(app)},VERIFIED_HOST)
                val previewPolicy=WorkshopPolicy(BuildConfig.VERSION_CODE,"private_beta",VERIFIED_SIGNING_PUBLIC_KEY_SPKI,AndroidWorkshopBase64,preview::approvedUrl,setOf("front","rear"),privateV4Catalogue=true)
                return WorkshopStore(app,previewPolicy,preview,WorkshopDisk(app,"stage-workshop-private-v4"),
                    legacyCatalogueLedger=WorkshopDisk(app,"stage-workshop-stable-v3"),
                    legacyCataloguePolicy=historicalStablePolicy(app,BuildConfig.VERSION_CODE),
                    minimumCatalogueSequence=4_000_000_000L,resourceNamespace=namespace)
            }
            // The old private ledger is only inspected after an explicit successful stable install.
            // It is never a selector, a network source, or input to the stable ledger's trust floors.
            val legacy by lazy {
                val offline=WorkshopHttpsTransport(VERIFIED_HOST,{null},{throw WorkshopException("offline")},{0L})
                val betaPolicy=WorkshopPolicy(BuildConfig.VERSION_CODE,"private_beta",VERIFIED_SIGNING_PUBLIC_KEY_SPKI,AndroidWorkshopBase64,offline::approvedUrl,setOf("front","rear"))
                val disk=WorkshopDisk(app,"stage-workshop-v1")
                val readOnly=object:WorkshopPersistence {
                    override fun read()=disk.read()
                    override fun replace(bytes:ByteArray){throw WorkshopException("read_only")}
                }
                WorkshopRepository(betaPolicy,offline,readOnly,AndroidWorkshopBase64,{false},supportedTargets=setOf("front","rear"))
            }
            val previousLedger:WorkshopPersistence=if(stableV4) object:WorkshopPersistence {
                override fun read():ByteArray? = listOf("stage-workshop-stable-v3","stage-workshop-stable-v2","stage-workshop-stable-v1").firstNotNullOfOrNull { WorkshopDisk(app,it).read() }
                override fun replace(bytes:ByteArray){throw WorkshopException("read_only")}
            } else WorkshopDisk(app,if(stableV3)"stage-workshop-stable-v2" else "stage-workshop-stable-v1")
            if(stableV2){
                val historicalPolicy=historicalStablePolicy(app,BuildConfig.VERSION_CODE)
                WorkshopStore(app,policy,transport,WorkshopDisk(app,if(stableV4)"stage-workshop-stable-v4" else if(stableV3)"stage-workshop-stable-v3" else "stage-workshop-stable-v2"),legacyParameters={id -> legacy.legacyParameterOverrides(id)},legacyCatalogueLedger=previousLedger,legacyCataloguePolicy=historicalPolicy,minimumCatalogueSequence=if(stableV4)5_000_000_000L else if(stableV3)3_000_000_000L else 2_000_000_000L,resourceNamespace=namespace)
            }else WorkshopStore(app,policy,transport,previousLedger,legacyParameters={id -> legacy.legacyParameterOverrides(id)})
        }catch(_:Exception){WorkshopStore(app,null,null)}
    }
    internal fun historicalStablePolicy(context:Context,hostVersion:Int,publicKey:String=STABLE_SIGNING_PUBLIC_KEY_SPKI,b64:WorkshopBase64=AndroidWorkshopBase64):WorkshopPolicy {
        // An installed package retains the signed proof from its original download, even
        // after the current directory has advanced through several namespaces.
        // These exact historical routes are read-only; the active V3 network policy stays strict.
        val previous=listOf(
            WorkshopStableTransport(context.applicationContext,STABLE_HOSTS,stableCatalogueV2=true,stableCatalogueV3=true),
            WorkshopStableTransport(context.applicationContext,STABLE_HOSTS,stableCatalogueV2=true),
            WorkshopStableTransport(context.applicationContext,STABLE_HOSTS,previewCatalog=true,previewCatalogueVersion=2))
        return WorkshopPolicy(hostVersion,"stable",publicKey,b64,{url->previous.any{it.approvedUrl(url)}},setOf("front","rear"))
    }
    /** Protected private theme/source keep their original independently checked update proof. */
    private fun access(context:Context):SourceAccess {
        demand(!BuildConfig.DEBUG&&context.packageName==UpdateTrustAnchors.APP_ID,"source_unavailable")
        demand(VERIFIED_HOST.isNotBlank()&&VERIFIED_SIGNING_PUBLIC_KEY_SPKI.isNotBlank(),"source_unavailable")
        val app=context.applicationContext
        val updates=UpdateStateStore(app)
        val beta=BetaAuthManager(app)
        fun highestRevision()=updates.getHighestPolicyRevision("private_beta")
        fun identity():WorkshopBetaIdentity? {
            if(BuildConfig.DEBUG||context.packageName!=UpdateTrustAnchors.APP_ID||updates.getPreferredChannel("stable") !in setOf("private_beta","testing"))return null
            val a=beta.getAuthorizationSnapshot()?.takeIf{it.isCurrentlyValid()}?:return null
            // Memory-only fingerprint; original beta device token never leaves existing auth service.
            val fingerprint=(a.deviceId+":"+a.activatedAtMs+":"+a.deviceToken).toByteArray(Charsets.UTF_8).sha256()
            return WorkshopBetaIdentity(fingerprint,a.expiresAtMs)
        }
        fun verify(raw:String):WorkshopBetaProof {
            demand(identity()!=null,"beta_authorization_required")
            val verified=UpdatePolicy.selectAuthoritativeManifest(
                listOf(UpdatePolicy.NodeCandidate("private_beta",raw)),"private_beta",System.currentTimeMillis(),highestRevision()).manifest
                ?:throw WorkshopException("beta_policy_invalid")
            val source=WorkshopSourceBinding(verified.releaseId,verified.sha256,verified.latestVersionCode,verified.apkCertSha256,verified.apkSizeBytes)
            return WorkshopBetaProof(verified.rawJson,verified.policyRevision,verified.policyExpiresAtEpochMs,source)
        }
        fun proof():WorkshopBetaProof {
            demand(identity()!=null,"beta_authorization_required")
            // Workshop IO only; existing beta authorization performs the original signed PoP.
            return when(val result=runBlocking{beta.fetchPrivateBetaPolicy("private_beta")}){
                is BetaAuthManager.PrivatePolicyResult.Success->verify(result.rawJson)
                is BetaAuthManager.PrivatePolicyResult.Revoked->throw WorkshopException("beta_authorization_required")
                is BetaAuthManager.PrivatePolicyResult.AuthFailure->throw WorkshopException("beta_access_denied")
                is BetaAuthManager.PrivatePolicyResult.NoPublishedPolicy->throw WorkshopException("beta_policy_unpublished")
                is BetaAuthManager.PrivatePolicyResult.NetworkError->throw WorkshopException("beta_policy_network")
                is BetaAuthManager.PrivatePolicyResult.ServiceError->throw WorkshopException("beta_policy_service")
            }
        }
        demand(identity()!=null,"beta_authorization_required")
        val transport=WorkshopHttpsTransport(VERIFIED_HOST,::identity,::proof,::highestRevision,receiptB64=AndroidWorkshopBase64)
        return SourceAccess(transport,::proof,::verify)
    }
    @JvmStatic fun protectedThemeCatalog(context:Context):org.json.JSONObject {
        demand(UpdateStateStore(context).getPreferredChannel("stable")=="private_beta","beta_authorization_required")
        val a=access(context);return a.transport.themeCatalog(a.proof(),VERIFIED_SIGNING_PUBLIC_KEY_SPKI)
    }
    @JvmStatic fun downloadProtectedTheme(context:Context,meta:org.json.JSONObject,temp:File,progress:java.util.function.IntConsumer) {
        demand(UpdateStateStore(context).getPreferredChannel("stable")=="private_beta","beta_authorization_required")
        val a=access(context);val r=a.transport.downloadTheme(a.proof(),VERIFIED_SIGNING_PUBLIC_KEY_SPKI,meta,temp){progress.accept(it)}
        demand(io.github.huleixin.tingyu.update.BetaSourceStore(context).save(r),"theme_source_receipt_storage")
        demand(UpdateStateStore(context).getPreferredChannel("stable")=="private_beta","beta_authorization_required")
    }
    /** Explicit user source request for current installed, exact signed private-beta APK only; no active beta fallback. */
    fun claimInstalledSource(context:Context,canceled:()->Boolean):WorkshopSourceReceipt {
        demand(!canceled(),"canceled")
        val a=access(context);val proof=a.proof();val expected=proof.source?:throw WorkshopException("source_manifest_invalid")
        demand(!canceled(),"canceled")
        val pm=context.packageManager
        @Suppress("DEPRECATION") val info=pm.getPackageInfo(context.packageName,if(Build.VERSION.SDK_INT>=28)PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES)
        @Suppress("DEPRECATION") val version=if(Build.VERSION.SDK_INT>=28)info.longVersionCode else info.versionCode.toLong()
        val app=info.applicationInfo?:throw WorkshopException("source_installed_mismatch")
        demand(info.packageName==UpdateTrustAnchors.APP_ID&&version==expected.versionCode&&app.splitSourceDirs.isNullOrEmpty(),"source_installed_mismatch")
        @Suppress("DEPRECATION") val signers=if(Build.VERSION.SDK_INT>=28)info.signingInfo?.apkContentsSigners else info.signatures
        demand(signers?.any{it.toByteArray().sha256()==expected.certSha256}==true,"source_installed_mismatch")
        val file=File(app.sourceDir);demand(file.isFile&&file.length()==expected.apkSize,"source_installed_mismatch")
        val md=MessageDigest.getInstance("SHA-256");val buf=ByteArray(64*1024)
        var read=0L
        file.inputStream().use{input->while(true){demand(!canceled(),"canceled");val n=input.read(buf);if(n<0)break;demand(n>0,"source_installed_mismatch");read+=n;demand(read<=expected.apkSize,"source_installed_mismatch");md.update(buf,0,n)}}
        val hash=md.digest().joinToString(""){"%02x".format(it.toInt() and 255)}
        demand(read==expected.apkSize&&hash==expected.apkSha256&&file.length()==expected.apkSize,"source_installed_mismatch")
        return a.transport.claimInstalledSource(proof,canceled)
    }
    /** Update verifier already proved the downloaded bytes, package name, version and original signing certificate.
     * Call from bounded background work after APK verification, do not block installer or change its success state. */
    fun claimVerifiedDownload(context:Context,manifest:UpdateManifest,verified:ApkVerifyResult.Valid,canceled:()->Boolean):WorkshopSourceReceipt {
        demand(!canceled(),"canceled")
        val a=access(context);val proof=a.verify(manifest.rawJson);val expected=proof.source?:throw WorkshopException("source_manifest_invalid")
        demand(manifest.channel=="private_beta"&&verified.packageName==UpdateTrustAnchors.APP_ID&&verified.versionCode==expected.versionCode&&verified.sha256==expected.apkSha256&&verified.apkFile.isFile&&verified.apkFile.length()==expected.apkSize,"source_download_mismatch")
        return a.transport.claimInstalledSource(proof,canceled)
    }
}
