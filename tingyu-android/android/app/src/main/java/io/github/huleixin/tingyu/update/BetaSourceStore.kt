package io.github.huleixin.tingyu.update

import android.content.Context
import android.net.Uri
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import android.util.Base64
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlin.coroutines.coroutineContext

// Source-only credentials are never included in logs, URLs, backup files, or APK authorization.
internal class BetaSourceReceipt(val releaseId:String,val apkSha:String,val sourceSha:String,val size:Long,val version:Long,val token:String,val expiry:Long,val themeSha:String?=null) {
    val storageKey:String get()=if(themeSha==null)apkSha else "$apkSha-$themeSha"
    companion object {
        private val idPattern=Regex("[a-zA-Z0-9._-]{1,96}")
        private val shaPattern=Regex("[a-f0-9]{64}")
        fun parse(token:String?,expectedId:String,expectedApk:String,size:Long,version:Long,expectedTheme:String?=null):BetaSourceReceipt? = runCatching {
            require(token!=null&&token.length<=2048&&size in 22L..83_886_080L&&idPattern.matches(expectedId)&&shaPattern.matches(expectedApk))
            val parts=token.split('.'); require(parts.size==2&&shaPattern.matches(parts[1]))
            val j=JSONObject(String(Base64.decode(parts[0],Base64.DEFAULT),Charsets.UTF_8)); val source=j.getString("sourceSha256")
            require((if(expectedTheme==null)j.getString("kind")=="workshop_source_receipt_v1" else shaPattern.matches(expectedTheme)&&j.getString("kind")=="workshop_theme_source_receipt_v1"&&j.getString("themeSha256")==expectedTheme)&&j.getString("releaseId")==expectedId&&j.getString("apkSha256")==expectedApk&&shaPattern.matches(source))
            val expiry=j.getLong("exp");require(expiry>0)
            BetaSourceReceipt(expectedId,expectedApk,source,size,version,token,expiry,expectedTheme)
        }.getOrNull()

    }
}
internal class BetaSourceStore(private val context:Context) {
    private val dir=File(context.noBackupFilesDir,"beta-source-receipts")
    private fun key():SecretKey {val ks=KeyStore.getInstance("AndroidKeyStore").apply{load(null)};val alias="tingyu-beta-source-receipt-v1";return (ks.getKey(alias,null) as? SecretKey)?:KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore").run{init(KeyGenParameterSpec.Builder(alias,KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());generateKey()}}
    @Synchronized fun save(r:BetaSourceReceipt):Boolean = runCatching{dir.mkdirs(); val c=Cipher.getInstance("AES/GCM/NoPadding").apply{init(Cipher.ENCRYPT_MODE,key())};val j=JSONObject().put("token",r.token).put("id",r.releaseId).put("apk",r.apkSha).put("size",r.size).put("version",r.version).put("theme",r.themeSha?:JSONObject.NULL);val bytes=c.iv+c.doFinal(j.toString().toByteArray(Charsets.UTF_8));val f=AtomicFile(File(dir,r.storageKey));val out=f.startWrite();try{out.write(bytes);f.finishWrite(out)}catch(e:Exception){f.failWrite(out);throw e}}.isSuccess
    @Synchronized fun list():List<BetaSourceReceipt> = dir.listFiles()?.filter{it.name.matches(Regex("[a-f0-9]{64}(?:-[a-f0-9]{64})?"))&&it.length() in 29..4096}?.mapNotNull{f->runCatching{val b=AtomicFile(f).readFully();val c=Cipher.getInstance("AES/GCM/NoPadding").apply{init(Cipher.DECRYPT_MODE,key(),GCMParameterSpec(128,b.copyOfRange(0,12)))};val j=JSONObject(String(c.doFinal(b.copyOfRange(12,b.size)),Charsets.UTF_8));BetaSourceReceipt.parse(j.getString("token"),j.getString("id"),j.getString("apk"),j.getLong("size"),j.getLong("version"),j.optString("theme").takeIf{it.matches(Regex("[a-f0-9]{64}"))})?.takeIf{it.storageKey==f.name}}.getOrNull()}?.sortedByDescending{it.version}.orEmpty()
    suspend fun claimInstalled():BetaSourceReceipt? = withContext(Dispatchers.IO){
        try{val current=coroutineContext;val r=io.github.huleixin.tingyu.workshop.WorkshopOnlineBootstrap.claimInstalledSource(context){!current.isActive};
            BetaSourceReceipt.parse(r.token,r.releaseId,r.apkSha256,r.size,r.versionCode)?.takeIf{it.sourceSha==r.sourceSha256&&it.expiry==r.expiresAt}?.also{save(it)}
        }catch(e:kotlinx.coroutines.CancellationException){throw e}catch(_:Exception){null}
    }
    suspend fun claimVerifiedDownload(manifest:UpdateManifest,verified:ApkVerifyResult.Valid):BetaSourceReceipt?=withContext(Dispatchers.IO){
        try{val current=coroutineContext;val r=io.github.huleixin.tingyu.workshop.WorkshopOnlineBootstrap.claimVerifiedDownload(context,manifest,verified){!current.isActive};
            BetaSourceReceipt.parse(r.token,r.releaseId,r.apkSha256,r.size,r.versionCode)?.takeIf{it.sourceSha==r.sourceSha256&&it.expiry==r.expiresAt}?.also{save(it)}
        }catch(e:kotlinx.coroutines.CancellationException){throw e}catch(_:Exception){null}
    }
    // Obtain durable receipt once after successful current beta policy, off the UI thread, without downloading source.
    suspend fun maybeClaimInstalled(version:Long,apkSha:String){
        val needed=withContext(Dispatchers.IO){synchronized(this@BetaSourceStore){if(list().any{it.themeSha==null&&it.apkSha==apkSha&&it.expiry>System.currentTimeMillis()})false else{dir.mkdirs();val marker=File(dir,"attempt-$version");if(System.currentTimeMillis()-marker.lastModified()<6*3600000L)false else{runCatching{marker.writeText("attempt");};true}}}}
        if(needed)claimInstalled()
    }
    suspend fun download(r:BetaSourceReceipt,destination:Uri):Boolean=withContext(Dispatchers.IO){
        if(r.expiry<=System.currentTimeMillis())return@withContext false
        val endpoint=("https://workshop-beta.20262000.xyz/api/stage-workshop/private_beta/"+if(r.themeSha==null)"source" else "theme/source").toHttpUrlOrNull()!!.newBuilder().addQueryParameter("releaseId",r.releaseId).addQueryParameter("apkSha256",r.apkSha).apply{r.themeSha?.let{addQueryParameter("themeSha256",it)}}.build()
        val client=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).connectTimeout(12,TimeUnit.SECONDS).readTimeout(30,TimeUnit.SECONDS).build()
        val tmp=File.createTempFile("beta-source-",".zip",context.cacheDir)
        try { client.newCall(Request.Builder().url(endpoint).header("Authorization","Bearer ${r.token}").get().build()).execute().use{response->
            if(!response.isSuccessful||response.header("X-Source-SHA256")!=r.sourceSha||response.header("X-Apk-SHA256")!=r.apkSha||(r.themeSha!=null&&response.header("X-Theme-SHA256")!=r.themeSha))return@withContext false
            val body=response.body?:return@withContext false;if(body.contentLength()!=r.size)return@withContext false
            val digest=MessageDigest.getInstance("SHA-256");var total=0L;body.byteStream().use{input->tmp.outputStream().use{output->val buffer=ByteArray(32*1024);while(true){coroutineContext.ensureActive();val n=input.read(buffer);if(n<0)break;total+=n;if(total>r.size)return@withContext false;digest.update(buffer,0,n);output.write(buffer,0,n)}}}
            if(total!=r.size||digest.digest().joinToString(""){"%02x".format(it)}!=r.sourceSha)return@withContext false
        };context.contentResolver.openOutputStream(destination,"w")?.use{out->tmp.inputStream().use{it.copyTo(out)}}?:return@withContext false;true
        } catch(e:kotlinx.coroutines.CancellationException){throw e}catch(_:Exception){false}finally{tmp.delete()}
    }
}


