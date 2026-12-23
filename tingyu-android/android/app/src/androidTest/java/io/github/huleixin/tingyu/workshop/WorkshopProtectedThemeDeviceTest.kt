package io.github.huleixin.tingyu.workshop

import android.util.Base64
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.huleixin.tingyu.update.BetaSourceStore
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.asResponseBody
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.source
import okio.buffer
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec

/** Test-only native exact-package transport. No live endpoint or credentials touched. */
@RunWith(AndroidJUnit4::class)
class WorkshopProtectedThemeDeviceTest {
    private val ctx=InstrumentationRegistry.getInstrumentation().targetContext
    private val codec=AndroidWorkshopBase64
    private val base="https://workshop-fixture.invalid/api/stage-workshop/private_beta/"
    @Test fun exactThemeDownloadSignatureAndSourceReceipt(){
        assertEquals("io.github.huleixin.tingyu.motiontest",ctx.packageName)
        val dir=File(ctx.getExternalFilesDir(null),"theme-protected-qa")
        val file=File(dir,"theme.zip");val fixture=JSONObject(File(dir,"receipt.json").readText())
        assertTrue(file.isFile);assertEquals(fixture.getLong("fileSize"),file.length());assertEquals(fixture.getString("sha256"),file.readBytes().sha256())
        val release=fixture.getString("releaseId");val apk=fixture.getString("apkSha256")
        val theme=fixture.getString("sha256");val source=fixture.getString("sourceSha256");val size=fixture.getLong("sourceSize")
        assertEquals("rel-private_beta-2.0.29-588",release);assertTrue(WORKSHOP_HASH.matches(apk)&&WORKSHOP_HASH.matches(theme)&&WORKSHOP_HASH.matches(source))
        val now=System.currentTimeMillis();val pair=KeyPairGenerator.getInstance("EC").apply{initialize(ECGenParameterSpec("secp256r1"))}.generateKeyPair();val pin=codec.encode(pair.public.encoded)
        val manifest=JSONObject().put("schemaVersion",1).put("channel","private_beta").put("releaseId",release).put("apkSha256",apk).put("themeVersion","1.2.26").put("themeBuildId",fixture.getString("themeBuildId")).put("protocolVersion",2).put("minVersionCode",588).put("fileSize",file.length()).put("sha256",theme).put("downloadUrl",base+"theme/package/1.2.26").put("changelog","fixture").put("sourceSize",size).put("sourceSha256",source)
        val payload=manifest.toString().toByteArray(Charsets.UTF_8);val signature=Signature.getInstance("SHA256withECDSA").run{initSign(pair.private);update(payload);sign()}
        val envelope=JSONObject().put("payload",codec.encode(payload)).put("signature",codec.encode(signature)).toString();val token=codec.encode("fixture grant".toByteArray())+"."+"a".repeat(64)
        val receipt=codec.encode(JSONObject().put("kind","workshop_theme_source_receipt_v1").put("releaseId",release).put("apkSha256",apk).put("themeSha256",theme).put("sourceSha256",source).put("exp",now+120000).toString().toByteArray())+"."+"b".repeat(64)
        var tamper=false;var requests=0;var allowed=true
        val client=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).addInterceptor{chain->
            val req=chain.request();requests++;assertEquals("workshop-fixture.invalid",req.url.host);assertEquals("https",req.url.scheme)
            val b=Response.Builder().request(req).protocol(Protocol.HTTP_1_1).message("fixture").code(200)
            when(req.url.encodedPath){
                "/api/stage-workshop/private_beta/authorize"->{assertEquals("POST",req.method);b.body(JSONObject().put("token",token).put("expiresAt",now+60000).toString().toResponseBody("application/json".toMediaType())).build()}
                "/api/stage-workshop/private_beta/theme/catalog"->{assertEquals("Bearer $token",req.header("Authorization"));b.body((if(tamper)JSONObject(envelope).put("signature",codec.encode(ByteArray(10))).toString()else envelope).toResponseBody("application/json".toMediaType())).build()}
                "/api/stage-workshop/private_beta/theme/package/1.2.26"->{assertEquals("Bearer $token",req.header("Authorization"));b.header("X-Theme-SHA256",theme).body(file.source().buffer().asResponseBody("application/zip".toMediaType(),file.length())).build()}
                "/api/stage-workshop/private_beta/theme/source"->{assertEquals("HEAD",req.method);assertEquals(theme,req.url.queryParameter("themeSha256"));assertEquals(apk,req.url.queryParameter("apkSha256"));assertEquals(release,req.url.queryParameter("releaseId"));assertEquals("Bearer $token",req.header("Authorization"));b.header("X-Theme-SHA256",theme).header("X-Apk-SHA256",apk).header("X-Source-SHA256",source).header("Content-Length",size.toString()).header("X-Beta-Theme-Source-Receipt",receipt).body(ByteArray(0).toResponseBody()).build()}
                else->throw AssertionError("unexpected resource route")
            }
        }.build()
        val p=WorkshopBetaProof("{}",1,now+600000,WorkshopSourceBinding(release,apk,588,"c".repeat(64),1024))
        val tr=WorkshopHttpsTransport("workshop-fixture.invalid",{if(allowed)WorkshopBetaIdentity("fixture",now+600000)else null},{p},{0L},{now},client,codec)
        val tmp=File(ctx.cacheDir,"protected-theme-test.zip")
        try{val m=tr.themeCatalog(p,pin);assertEquals(theme,m.getString("sha256"));val r=tr.downloadTheme(p,pin,m,tmp){};assertEquals(theme,tmp.readBytes().sha256());assertEquals(source,r.sourceSha);assertEquals(theme,r.themeSha);assertEquals("$apk-$theme",r.storageKey);assertEquals(size,r.size)
            // Avoid writing test credentials into normal production app storage. This process is isolated motiontest only.
            assertEquals("io.github.huleixin.tingyu.motiontest",ctx.packageName);val store=BetaSourceStore(ctx);assertTrue(store.save(r));assertTrue(store.list().any{it.storageKey==r.storageKey&&it.sourceSha==source&&it.themeSha==theme})
            tamper=true;assertTrue(runCatching{tr.themeCatalog(p,pin)}.isFailure);tamper=false;allowed=false;val before=requests;assertTrue(runCatching{tr.themeCatalog(p,pin)}.isFailure);assertEquals(before,requests)
        }finally{tmp.delete();File(ctx.noBackupFilesDir,"beta-source-receipts/$apk-$theme").delete()}
    }
}


