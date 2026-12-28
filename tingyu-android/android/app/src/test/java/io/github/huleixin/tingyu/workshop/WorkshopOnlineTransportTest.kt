package io.github.huleixin.tingyu.workshop

import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

class WorkshopOnlineTransportTest {
    @Test fun fourthBatchProtectedUrlAndThemeFloorAreExact(){
        val t=WorkshopHttpsTransport("stage-fixture.invalid",{null},{throw WorkshopException("offline")},{0L})
        val root="https://stage-fixture.invalid/api/stage-workshop/private_beta/v4/packages/"
        assertTrue(t.approvedV4Url(root+"ext%3Atingyu.letterpress/1"))
        assertTrue(t.approvedV4Url(root+"ext:tingyu.sandglint/1"))
        for(url in listOf(root+"ext%3Atingyu.cinerama/1",root+"ext%3Atingyu.letterpress/2",root+"ext%3Atingyu.letterpress/1?token=x",root+"ext%2Ftingyu.letterpress/1",root+"ext%3Atingyu.letterpress/1/",root.replace("stage-fixture.invalid","other.invalid")+"ext:tingyu.letterpress/1"))assertFalse(url,t.approvedV4Url(url))
        val build="tingyu-theme-1.2.39-94e30607cd8d-maml"
        assertTrue(ProtectedThemeVersionPolicy.accepts("1.2.39",build,618,618))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.39",build,618,617))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.39",build,617,618))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.39","tingyu-theme-1.2.39-000000000000-maml",618,618))
    }
    @Test fun exact138ThemeNeedsMatchingBuildAndHostFloor(){
        val build="tingyu-theme-1.2.38-f809854ecdb3-maml"
        assertTrue(ProtectedThemeVersionPolicy.accepts("1.2.38",build,616,616))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.38",build,616,615))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.38",build,615,616))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.38","tingyu-theme-1.2.38-000000000000-maml",616,616))
    }
    @Test fun exact137ThemeNeedsMatchingBuildAndHostFloor(){
        val build="tingyu-theme-1.2.37-08ea821bdc20-maml"
        assertTrue(ProtectedThemeVersionPolicy.accepts("1.2.37",build,615,615))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.37",build,615,614))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.37",build,614,615))
        assertFalse(ProtectedThemeVersionPolicy.accepts("1.2.37","tingyu-theme-1.2.37-000000000000-maml",615,615))
    }
    private val f=WorkshopAbi2Fixtures
    private val token="eyJ0ZXN0IjoidjEifQ==."+"a".repeat(64)
    private fun proof(now:Long,revision:Long=2)=WorkshopBetaProof("""{"appId":"fixture","channel":"private_beta"}""",revision,now+500_000)
    @Test fun grantDeduplicatesRefreshesAndRefusesRevokedLocalAuthorization(){
        var now=100000L; var mono=10L;var person:WorkshopBetaIdentity?=WorkshopBetaIdentity("fixture",0);var min=1L
        val count=AtomicInteger()
        val grant=WorkshopGrantSession({person},{proof(now)},{_,_->count.incrementAndGet();WorkshopGrantToken(token,now+120000)},{min},{now},{mono})
        val pool=Executors.newFixedThreadPool(4);val ready=CountDownLatch(1)
        try{
            val results=(1..4).map{pool.submit<String>{ready.await();grant.grant({false})}};ready.countDown();results.forEach{assertEquals(token,it.get())}
        }finally{pool.shutdownNow()}
        assertEquals(1,count.get());now+=116000;mono+=116000;assertEquals(token,grant.grant({false}));assertEquals(2,count.get())
        person=null;f.reject("beta_authorization_required"){grant.grant({false})}
        person=WorkshopBetaIdentity("changed",0);assertEquals(token,grant.grant({false}));assertEquals(3,count.get())
        min=3;f.reject("beta_policy_invalid"){grant.grant({false})}
        assertEquals(3,count.get())
    }
    @Test fun invalidExpiryTokenAndCanceledExchangeFailClosed(){
        var now=1000L;var expiry=121001L;var value=token;var cancel=false
        val grant=WorkshopGrantSession({WorkshopBetaIdentity("fixture",0)},{proof(now)},{_,_->WorkshopGrantToken(value,expiry)},{0L},{now})
        f.reject("beta_grant_invalid"){grant.grant({cancel})}
        expiry=10000;value="\r\nInjected";f.reject("beta_grant_invalid"){grant.grant({cancel})}
        value=token;cancel=true;f.reject("canceled"){grant.grant({cancel})}
    }
    @Test fun allProtectedRequestsUseBearerAndNoRedirectOrProFallback(){
        val now=100000L;var httpStatus=200;var allow=true;val calls=mutableListOf<String>();val exchanged=AtomicInteger()
        val client=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).addInterceptor{chain->
            val r=chain.request();val path=r.url.encodedPath;calls.add(path)
            assertEquals("stage-fixture.invalid",r.url.host);assertEquals("identity",r.header("Accept-Encoding"))
            val body=if(path.endsWith("/authorize")){
                assertEquals("POST",r.method);assertNull(r.header("Authorization"));val b=okio.Buffer();r.body!!.writeTo(b)
                assertEquals("private_beta",JSONObject(b.readUtf8()).getJSONObject("manifest").getString("channel"));exchanged.incrementAndGet()
                JSONObject().put("token",token).put("expiresAt",now+100000).toString()
            }else{assertEquals("GET",r.method);assertEquals("Bearer $token",r.header("Authorization"));"data"}
            Response.Builder().request(r).protocol(Protocol.HTTP_1_1).code(if(path.endsWith("/authorize"))200 else httpStatus).message("test")
                .header("Location","https://forbidden.invalid/path").body(body.toResponseBody("application/json".toMediaType())).build()
        }.build()
        val t=WorkshopHttpsTransport("stage-fixture.invalid",{if(allow)WorkshopBetaIdentity("fixture",0)else null},{proof(now)},{1L},{now},client)
        val root="https://stage-fixture.invalid/api/stage-workshop/private_beta/packages/"
        val stage="""{"renderer":"lyrics-geometry-v1","color":"#AABBCC","accentColor":"#112233","backgroundColor":"#000000","shape":"circle"}""".toByteArray()
        val m=f.policy().manifest(f.geometryManifest(stage));val e=WorkshopEntry(m,root+"ext%3Aqa.geometry/1",4,"0".repeat(64))
        assertEquals("data",t.getCatalog{false}.decodeToString());assertEquals("data",t.getPackage(e,{false},{ }).decodeToString());assertEquals(1,exchanged.get())
        for(url in listOf(root+"ext%3Aqa.geometry/1?token=x",root+"ext%2Fqa.geometry/1",root+"ext%3Aqa.geometry/1/",root+"../other",root+"ext%3Aqa.geometry/0","http://stage-fixture.invalid/api/stage-workshop/private_beta/packages/ext%3Aqa.geometry/1","https://forbidden.invalid/api/stage-workshop/private_beta/packages/ext%3Aqa.geometry/1"))assertFalse(url,t.approvedUrl(url))
        f.reject("url"){t.getPackage(e.copy(url=root+"ext%3Awrong.stage/1"),{false},{})}
        f.reject("download_authorization_unavailable"){t.getPackage(e.copy(manifest=m.copy(access="pro")),{false},{})}
        httpStatus=302;f.reject("http_302"){t.getCatalog{false}};assertEquals(1,exchanged.get())
        httpStatus=403;f.reject("beta_access_denied"){t.getCatalog{false}}
        httpStatus=200;assertEquals("data",t.getCatalog{false}.decodeToString());assertEquals(2,exchanged.get())
        allow=false;f.reject("beta_authorization_required"){t.getCatalog{false}};assertEquals(2,exchanged.get())
    }
    @Test fun sourceReceiptExactSignedReleaseAndNoRawCredentialExport(){
        val now=100000L;val apk="a".repeat(64);val source="b".repeat(64)
        val binding=WorkshopSourceBinding("android-qa-release",apk,585L,"c".repeat(64),1234L)
        val proof=WorkshopBetaProof("""{"appId":"fixture","channel":"private_beta"}""",2,now+500000,binding)
        val expires=now+3L*365*86400_000L
        fun receipt(id:String=binding.releaseId,apkHash:String=apk,sourceHash:String=source,exp:Long=expires)=f.b64.encode(JSONObject().put("kind","workshop_source_receipt_v1").put("releaseId",id).put("apkSha256",apkHash).put("sourceSha256",sourceHash).put("exp",exp).toString().toByteArray())+"."+"d".repeat(64)
        var headReceipt=receipt();var headApk=apk;var headSize="1234";var headCode=200;var sourceRequests=0;var authorizations=0;var allow=true
        val client=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).addInterceptor{chain->
            val r=chain.request();val b=Response.Builder().request(r).protocol(Protocol.HTTP_1_1).message("fixture")
            if(r.url.encodedPath.endsWith("/authorize")){
                authorizations++;assertNull(r.header("Authorization"))
                b.code(200).body(JSONObject().put("token",token).put("expiresAt",now+100000).toString().toResponseBody("application/json".toMediaType())).build()
            }else{
                sourceRequests++;assertEquals("HEAD",r.method);assertEquals("/api/stage-workshop/private_beta/source",r.url.encodedPath);assertEquals(binding.releaseId,r.url.queryParameter("releaseId"));assertEquals(apk,r.url.queryParameter("apkSha256"));assertEquals("Bearer $token",r.header("Authorization"))
                b.code(headCode).header("Content-Length",headSize).header("X-Source-SHA256",source).header("X-Apk-SHA256",headApk).header("X-Beta-Source-Receipt",headReceipt).header("Location","https://forbidden.invalid/").body("".toResponseBody()).build()
            }
        }.build()
        val t=WorkshopHttpsTransport("stage-fixture.invalid",{if(allow)WorkshopBetaIdentity("fixture",0)else null},{proof},{1L},{now},client,f.b64)
        val r=t.claimInstalledSource(proof){false};assertEquals(binding.releaseId,r.releaseId);assertEquals(apk,r.apkSha256);assertEquals(source,r.sourceSha256);assertEquals(1234L,r.size);assertEquals(585L,r.versionCode);assertEquals(expires,r.expiresAt);assertEquals(headReceipt,r.token);assertFalse(r.toString().contains(headReceipt))
        assertEquals(1,authorizations);assertEquals(1,sourceRequests)
        headApk="0".repeat(64);f.reject("source_metadata"){t.claimInstalledSource(proof){false}};headApk=apk
        headSize="83886081";f.reject("source_metadata"){t.claimInstalledSource(proof){false}};headSize="1234"
        headReceipt=receipt(id="different-release");f.reject("source_receipt"){t.claimInstalledSource(proof){false}}
        headReceipt=receipt(exp=expires+1);f.reject("source_receipt"){t.claimInstalledSource(proof){false}}
        headReceipt=receipt();headCode=302;f.reject("source_http_302"){t.claimInstalledSource(proof){false}}
        headCode=403;f.reject("beta_access_denied"){t.claimInstalledSource(proof){false}}
        headCode=200;t.claimInstalledSource(proof){false};assertEquals(2,authorizations)
        allow=false;f.reject("beta_authorization_required"){t.claimInstalledSource(proof){false}};assertEquals(2,authorizations)
    }
    @Test fun networkFailureStageAndRedactedTraceAreDistinct(){
        val now=100000L;var failure:Exception=java.net.UnknownHostException("sensitive url token")
        val client=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).addInterceptor{chain->
            if(chain.request().url.encodedPath.endsWith("/authorize"))Response.Builder().request(chain.request()).protocol(Protocol.HTTP_1_1).code(200).message("ok").body(JSONObject().put("token",token).put("expiresAt",now+100000).toString().toResponseBody("application/json".toMediaType())).build()
            else throw failure
        }.build()
        val t=WorkshopHttpsTransport("stage-fixture.invalid",{WorkshopBetaIdentity("fixture",0)},{proof(now)},{1L},{now},client)
        f.reject("network_dns"){t.getCatalog{false}}
        assertEquals("catalog",t.networkTrace()!!.getString("phase"));assertEquals("stage-fixture.invalid",t.networkTrace()!!.getString("host"));assertEquals("network_dns",t.networkTrace()!!.getString("errorCode"));assertFalse(t.networkTrace().toString().contains("sensitive"));assertFalse(t.networkTrace().toString().contains(token))
        failure=javax.net.ssl.SSLHandshakeException("certificate");f.reject("network_tls"){t.getCatalog{false}}
        failure=java.net.SocketTimeoutException();f.reject("network_timeout"){t.getCatalog{false}}
    }
}
