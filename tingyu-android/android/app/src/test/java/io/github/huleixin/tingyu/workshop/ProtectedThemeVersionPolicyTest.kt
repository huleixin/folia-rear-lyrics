package io.github.huleixin.tingyu.workshop

import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec

class ProtectedThemeVersionPolicyTest {
    private val codec=object:WorkshopBase64{override fun encode(bytes:ByteArray)=java.util.Base64.getEncoder().encodeToString(bytes);override fun decode(value:String)=java.util.Base64.getDecoder().decode(value)}
    private val now=100000L
    @Test fun rearReadingThemeRequiresExactBuildAndNewHost(){
        assertTrue(ProtectedThemeVersionPolicy.accepts("1.2.34","tingyu-theme-1.2.34-97b98439be46-maml",612,612))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.34","tingyu-theme-1.2.34-97b98439be46-maml",612,611))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.34","tingyu-theme-1.2.34-97b98439be46-maml",610,612))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.34","tingyu-theme-1.2.34-123456789abc-maml",612,612))
        assertTrue(ProtectedThemeVersionPolicy.accepts("1.2.33","tingyu-theme-1.2.33-31bd5ac620f6-maml",610,612))
    }
    @Test fun motionThemeRequiresExactBuildAndNewHost(){
        assertTrue(ProtectedThemeVersionPolicy.accepts("1.2.35","tingyu-theme-1.2.35-b7ce731fa811-maml",613,613))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.35","tingyu-theme-1.2.35-b7ce731fa811-maml",613,612))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.35","tingyu-theme-1.2.35-b7ce731fa811-maml",612,613))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.35","tingyu-theme-1.2.35-123456789abc-maml",613,613))
    }
    @Test fun contrastThemeRequiresExactBuildAndNewHost(){
        assertTrue(ProtectedThemeVersionPolicy.accepts("1.2.36","tingyu-theme-1.2.36-ff90de9468c3-maml",614,614))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.36","tingyu-theme-1.2.36-ff90de9468c3-maml",614,613))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.36","tingyu-theme-1.2.36-ff90de9468c3-maml",613,614))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.36","tingyu-theme-1.2.36-123456789abc-maml",614,614))
    }
    @Test fun finiteVersionAndMinimumAreExact(){
        assertTrue(ProtectedThemeVersionPolicy.accepts("1.2.26","tingyu-theme-1.2.26-123456789abc-maml",588,588))
        assertTrue(ProtectedThemeVersionPolicy.accepts("1.2.27","tingyu-theme-1.2.27-123456789abc-maml",590,590))
        assertTrue(ProtectedThemeVersionPolicy.accepts("1.2.26","tingyu-theme-1.2.26-123456789abc-maml",588,590))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.27","tingyu-theme-1.2.27-123456789abc-maml",590,589))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.27","tingyu-theme-1.2.26-123456789abc-maml",590,590))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.27","tingyu-theme-1.2.27-123456789abc-maml",588,590))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.28","tingyu-theme-1.2.28-123456789abc-maml",590,590))
        assertTrue(ProtectedThemeVersionPolicy.accepts("1.2.28","tingyu-theme-1.2.28-123456789abc-maml",595,595))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.28","tingyu-theme-1.2.28-123456789abc-maml",595,594))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.29","tingyu-theme-1.2.29-123456789abc-maml",595,595))
        assertTrue(ProtectedThemeVersionPolicy.accepts("1.2.29","tingyu-theme-1.2.29-8ca66410523f-maml",601,601))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.29","tingyu-theme-1.2.29-8ca66410523f-maml",601,600))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.29","tingyu-theme-1.2.29-123456789abc-maml",601,601))
        assertTrue(ProtectedThemeVersionPolicy.accepts("1.2.30","tingyu-theme-1.2.30-9dc57dfc6881-maml",602,602))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.30","tingyu-theme-1.2.30-9dc57dfc6881-maml",602,601))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.30","tingyu-theme-1.2.30-c0ef0117234e-maml",602,602))
        assertTrue(ProtectedThemeVersionPolicy.accepts("1.2.31","tingyu-theme-1.2.31-f696ae8cb83f-maml",603,603))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.31","tingyu-theme-1.2.31-f696ae8cb83f-maml",603,602))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.31","tingyu-theme-1.2.31-9dc57dfc6881-maml",603,603))
    }
    @Test fun actualSignedOldAndNewCatalogRoutesAndWrongBindingRejected(){
        val pair=KeyPairGenerator.getInstance("EC").apply{initialize(ECGenParameterSpec("secp256r1"))}.generateKeyPair();val pin=codec.encode(pair.public.encoded)
        val origin="https://stage-fixture.invalid/api/stage-workshop/private_beta/";val token="eyJ0ZXN0IjoxfQ==."+"a".repeat(64);val apk="b".repeat(64);val hash="c".repeat(64);val source="d".repeat(64);val id="rel-private_beta-fixture"
        fun proof(version:Long)=WorkshopBetaProof("{}",2,now+600000,WorkshopSourceBinding(id,apk,version,"e".repeat(64),1024))
        fun manifest(version:String,min:Long)=JSONObject().put("schemaVersion",1).put("channel","private_beta").put("releaseId",id).put("apkSha256",apk).put("themeVersion",version).put("themeBuildId","tingyu-theme-$version-123456789abc-maml").put("protocolVersion",2).put("minVersionCode",min).put("fileSize",2048).put("sha256",hash).put("downloadUrl",origin+"theme/package/"+version).put("changelog","fixture").put("sourceSize",2048).put("sourceSha256",source)
        var m=manifest("1.2.26",588);var p=proof(588);var granted=0;var rejectCatalogOnce=false
        fun envelope():String{val raw=m.toString().toByteArray();val sig=Signature.getInstance("SHA256withECDSA").run{initSign(pair.private);update(raw);sign()};return JSONObject().put("payload",codec.encode(raw)).put("signature",codec.encode(sig)).toString()}
        val client=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).addInterceptor{chain->val request=chain.request();val b=Response.Builder().request(request).protocol(Protocol.HTTP_1_1).message("fixture").code(200);if(request.url.encodedPath.endsWith("/authorize")){granted++;b.body(JSONObject().put("token",token).put("expiresAt",now+60000).toString().toResponseBody()).build()}else if(rejectCatalogOnce){rejectCatalogOnce=false;b.code(403).body("{}".toResponseBody()).build()}else{assertEquals(origin+"theme/catalog",request.url.toString());assertEquals("Bearer $token",request.header("Authorization"));b.body(envelope().toResponseBody()).build()}}.build()
        val transport=WorkshopHttpsTransport("stage-fixture.invalid",{WorkshopBetaIdentity("fixture",now+600000)},{p},{1L},{now},client,codec)
        assertEquals("1.2.26",transport.themeCatalog(p,pin).getString("themeVersion"));p=proof(590);m=manifest("1.2.27",590);assertEquals("1.2.27",transport.themeCatalog(p,pin).getString("themeVersion"))
        val initialGrants=granted
        rejectCatalogOnce=true
        assertEquals("1.2.27",transport.themeCatalog(p,pin).getString("themeVersion"))
        assertEquals(initialGrants+1,granted)
        for (bad in listOf(manifest("1.2.27",588),manifest("1.2.28",590),manifest("1.2.27",590).put("downloadUrl",origin+"theme/package/1.2.26"),manifest("1.2.27",590).put("apkSha256","f".repeat(64)),manifest("1.2.27",590).put("themeBuildId","tingyu-theme-1.2.26-123456789abc-maml"),manifest("1.2.27",590).put("channel","stable"))){m=bad;assertTrue(runCatching{transport.themeCatalog(p,pin)}.isFailure)}
        m=manifest("1.2.27",590);p=proof(589);assertTrue(runCatching{transport.themeCatalog(p,pin)}.isFailure);assertTrue(granted>=3)
    }
}

