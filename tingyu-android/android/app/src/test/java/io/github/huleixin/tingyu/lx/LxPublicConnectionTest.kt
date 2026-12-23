package io.github.huleixin.tingyu.lx

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

// LxPublicConnectionTest.kt: opt-in read-only smoke on the existing owned public endpoint.
@RunWith(RobolectricTestRunner::class)
@Config(sdk=[34])
class LxPublicConnectionTest {
    @Test fun guardedRequestLoopRejectsPrivateRedirectBeforeConnecting() {
        var hops=0
        val client=okhttp3.OkHttpClient.Builder().addInterceptor { chain ->
            hops++
            okhttp3.Response.Builder().request(chain.request()).protocol(okhttp3.Protocol.HTTP_1_1)
                .code(302).message("Controlled redirect").header("Location","http://127.0.0.1/private")
                .body(okhttp3.ResponseBody.create(null,"redirect")).build()
        }.build()
        try {
            LxHttp.requestWithClient("https://controlled.example/public",JSONObject(),client)
            fail("Private redirect must be rejected")
        } catch(expected:IllegalArgumentException) {
            assertTrue(expected.message!!.contains("non-public address"))
        }
        assertEquals(1,hops)
    }

    @Test fun guardedRequestLoopFollowsPublicRedirectWithUnencodedCharsAndIpv6Literal() {
        var hops=0
        val client=okhttp3.OkHttpClient.Builder().addInterceptor { chain ->
            hops++
            val url=chain.request().url.toString()
            if (hops==1) {
                okhttp3.Response.Builder().request(chain.request()).protocol(okhttp3.Protocol.HTTP_1_1)
                    .code(302).message("Redirect").header("Location","https://[2606:4700:4700::1111]/next?q=hello world&tag={ok}")
                    .body(okhttp3.ResponseBody.create(null,"redirect")).build()
            } else {
                assertTrue(url.startsWith("https://[2606:4700:4700::1111]/next"))
                okhttp3.Response.Builder().request(chain.request()).protocol(okhttp3.Protocol.HTTP_1_1)
                    .code(200).message("OK").header("Content-Type","application/javascript")
                    .body(okhttp3.ResponseBody.create(null,"/** @name Test */")).build()
            }
        }.build()
        val response=JSONObject(LxHttp.requestWithClient("https://controlled.example/start",JSONObject(),client,scriptDownload=true))
        assertEquals(200,response.getInt("statusCode"))
        assertEquals("/** @name Test */",response.getString("body"))
        assertEquals(2,hops)
    }

    @Test fun controlledWireRequestsRetainBodyHeadersAndResponseTypes() {
        fun exercise(options: JSONObject, expected: String?, type: String? = null, binary: Boolean = false) {
            val client = okhttp3.OkHttpClient.Builder().addInterceptor { chain ->
                val req = chain.request()
                assertEquals(if (expected == null) "GET" else "POST", req.method)
                assertEquals(options.optJSONObject("headers")?.optString("Accept") ?: "application/json", req.header("Accept"))
                val buffer = okio.Buffer()
                req.body?.writeTo(buffer)
                val data = buffer.readUtf8()
                if (type == "multipart") {
                    assertTrue(req.body!!.contentType().toString().startsWith("multipart/form-data; boundary="))
                    assertTrue(data.contains("name=\"q\"\r\n\r\na b\r\n"))
                } else {
                    assertEquals(type, req.body?.contentType()?.toString())
                    assertEquals(expected.orEmpty(), data)
                }
                okhttp3.Response.Builder().request(req).protocol(okhttp3.Protocol.HTTP_1_1)
                    .code(429).message("Controlled").header("Retry-After", "5")
                    .body(okhttp3.ResponseBody.create(null, if (binary) byteArrayOf(0,-1)
                        else if (expected == null) "text".toByteArray() else """{"ok":false}""".toByteArray())).build()
            }.build()
            val response = JSONObject(LxHttp.requestWithClient("https://wire.example/public", options, client))
            assertEquals(429, response.getInt("statusCode"))
            assertEquals("5", response.getJSONObject("headers").getString("retry-after"))
            if (binary) assertEquals("[0,255]", response.getJSONArray("body").toString())
            else if (expected == null) assertEquals("text", response.getString("body"))
            else assertEquals(false, response.getJSONObject("body").getBoolean("ok"))
        }
        val data = JSONObject().put("q","a b")
        fun post() = JSONObject().put("method","POST")
        exercise(JSONObject(), null)
        exercise(JSONObject().put("binary",true), null, binary=true)
        exercise(post().put("body",data),data.toString(),"application/json")
        exercise(post().put("body",data.toString()).put("headers",JSONObject().put("Accept","text/plain")),data.toString(),"application/json")
        exercise(post().put("form",data),"q=a%20b","application/x-www-form-urlencoded")
        exercise(post().put("formData",data),"","multipart")
    }

    @Test fun publicHttpsUsesTheActualGuardedClient() {
        assumeTrue(System.getenv("TINGYU_LX_NETWORK_SMOKE")=="true")
        val response=JSONObject(LxHttp.request("https://feedback.20262000.xyz/api/public/update/stable",
            JSONObject().put("method","GET").put("timeout",10_000)))
        assertEquals(200,response.getInt("statusCode"))
        assertEquals("stable",response.getJSONObject("body").getString("channel"))
    }
}
