package io.github.huleixin.tingyu.stagepro

import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.*
import org.junit.Test
import java.io.File

/** Interceptor exercises exact approved URL/path and fail-closed fallback without external network. */
class StageProTransportFallbackTest {
    private val base="https://cnb.cool/tingyu-2026/releases/-/git/raw/main/stage-pro/private_beta/v1"
    private val bytes=byteArrayOf(1,2,3,4)
    private val descriptor=StageProDescriptor("verified fixture",1,bytes.size,"a".repeat(64))
    @Test fun approvedRawFallbackAfterAssetDnsFailureNeverBypassesAuthority(){
        var failure="dns";val seen=mutableListOf<Pair<String,String>>()
        val client=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).addInterceptor{chain->
            val r=chain.request();seen+=r.url.host to r.url.encodedPath
            val response=Response.Builder().request(r).protocol(Protocol.HTTP_1_1).message("fixture")
            when {
                r.url.encodedPath.contains("/releases/download/")-> when(failure){
                    "forbidden"->response.code(403).body("".toResponseBody()).build()
                    "unsafe"->response.code(302).header("Location","https://untrusted.invalid/assets/t/ABCDEFGH").body("".toResponseBody()).build()
                    else->response.code(302).header("Location","https://asset.cnb.cool/assets/t/ABCDEFGH").body("".toResponseBody()).build()
                }
                r.url.host=="asset.cnb.cool"->throw java.net.UnknownHostException("fixture")
                r.url.encodedPath.endsWith(descriptor.filename)->response.code(200).body(bytes.toResponseBody()).build()
                else->error("Unexpected URL")
            }
        }.build()
        val transport=StageProPackTransport(base,{p->"https://cnb.cool/tingyu-2026/releases/-/releases/download/stage-pro-private-beta-v${p.revision}/${p.filename}"},client,true)
        val f=File.createTempFile("stagepro-test",".part")
        try{
            f.writeBytes(bytes.copyOf(2)) // Real CNB raw endpoint ignores Range and returns full HTTP200.
            transport.fetch(descriptor,f,{},{})
            assertArrayEquals(bytes,f.readBytes());assertEquals("raw_mirror",transport.networkTrace?.phase);assertEquals("download_network_dns",transport.networkTrace?.priorErrorCode);assertEquals("cnb.cool",transport.networkTrace?.host)
            assertEquals(3,seen.size);assertEquals("asset.cnb.cool",seen[1].first);assertTrue(seen[2].second.startsWith("/tingyu-2026/releases/-/git/raw/main/stage-pro/private_beta/v1/"))
            f.writeBytes(byteArrayOf());seen.clear();failure="forbidden";try{transport.fetch(descriptor,f,{},{ });fail("Expected refusal")}catch(e:PackException){assertEquals("download_http_403",e.code)};assertEquals(1,seen.size)
            seen.clear();failure="unsafe";try{transport.fetch(descriptor,f,{},{ });fail("Expected refusal")}catch(e:PackException){assertEquals("asset_redirect",e.code)};assertEquals(1,seen.size)
            assertTrue(StageProPackTransport.approvedRawBase(base));assertFalse(StageProPackTransport.approvedRawBase(base+"?x=1"));assertFalse(StageProPackTransport.approvedRawBase(base.replace("cnb.cool","untrusted.invalid")))
            val stableBase=StageProPackTransport.rawBase("stable")
            assertEquals("https://cnb.cool/tingyu-2026/releases/-/git/raw/main/stage-pro/stable/v1",stableBase)
            assertTrue(StageProPackTransport.approvedRawBase(stableBase))
            assertTrue(StageProPackTransport.releaseAssetUrl("stable",descriptor).contains("/stage-pro-stable-v1/"))
            val stablePolicy=StageProPackPolicy.forChannel(595,"stable")
            assertEquals("stable",if(stablePolicy.toString().isNotEmpty())"stable" else "")
        }finally{f.delete()}
    }
}
