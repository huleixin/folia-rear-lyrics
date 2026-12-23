package io.github.huleixin.tingyu

import android.net.Uri
import android.os.SystemClock
import android.webkit.WebResourceRequest
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.huleixin.tingyu.workshop.WorkshopInstrumentationFixture
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.security.MessageDigest

/** The real app-owned WebClient transport, using only the isolated motiontest signed test package.
 * No external host or system-private injection, no device-display claim. */
@RunWith(AndroidJUnit4::class)
class RearWorkshopTransportDeviceTest {
    @Test fun verifiedRearResourcesCannotLeakAcrossTargetsOrModes() = runBlocking {
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val context=instrumentation.targetContext
        check(context.packageName=="io.github.huleixin.tingyu.motiontest" && BuildConfig.DEBUG)
        val prefs=context.getSharedPreferences("rear_lyrics",0)
        val previous=prefs.getString("backend",null)
        val id="ext:wjk.sweet-lyrics"
        val web=RearLyricsWebClient(context, object: RearLyricsWebClient.Events {
            override fun ready()=Unit
            override fun error(message:String)=Unit
            override fun rendererGone()=Unit
        })
        fun request(url:String,method:String="GET")=web.shouldInterceptRequest(null,object:WebResourceRequest {
            override fun getUrl()=Uri.parse(url)
            override fun isForMainFrame()=false
            override fun isRedirect()=false
            override fun hasGesture()=false
            override fun getMethod()=method
            override fun getRequestHeaders()=emptyMap<String,String>()
        })
        val origin="https://rear.folia.local"
        fun packet()=JSONObject(request("$origin/__folia_rear/state?revision=-1")!!.data.use{it.readBytes()}.toString(Charsets.UTF_8))
        try {
            prefs.edit().putString("backend","shizuku").commit()
            val entitlement=java.util.concurrent.atomic.AtomicBoolean(true)
            WorkshopInstrumentationFixture.install(instrumentation,entitled={entitlement.get()}).use { session ->
                val store=session.store
                fun ready(predicate:()->Boolean) {
                    val deadline=SystemClock.elapsedRealtime()+30_000
                    while(!predicate()&&SystemClock.elapsedRealtime()<deadline)SystemClock.sleep(50)
                    assertTrue("Workshop state did not reach expected status",predicate())
                }
                store.refresh()
                ready { store.state.value.optBoolean("catalogFresh") }
                store.install(id)
                ready {
                    val arr=store.state.value.optJSONArray("installed")
                    arr!=null && (0 until arr.length()).any{arr.optJSONObject(it)?.optJSONObject("manifest")?.optString("id")==id}
                }
                assertTrue(store.clear("rear"))
                assertTrue(store.select("front",id))
                assertTrue(packet().isNull("workshopRearStage"))
                assertTrue(store.select("rear",id))
                val descriptor=packet().getJSONObject("workshopRearStage")
                assertEquals(id,descriptor.getJSONObject("manifest").getString("id"))
                // External state used by provider/theme must never contain the new field.
                assertFalse(JSONObject(RearLyricsState.snapshot(-1)).has("workshopRearStage"))
                val version=descriptor.getJSONObject("manifest").getInt("versionCode")
                val asset=descriptor.getJSONObject("fontAsset")
                val hash=asset.getString("sha256")
                val query="id=${Uri.encode(id)}&version=$version&sha256=$hash"
                val url="$origin/__folia_rear/workshop-font?$query"
                val font=request(url)!!
                assertEquals(200,font.statusCode)
                assertEquals("font/woff2",font.mimeType)
                val bytes=font.data.use{it.readBytes()}
                assertEquals(asset.getInt("size"),bytes.size)
                assertEquals(hash,MessageDigest.getInstance("SHA-256").digest(bytes).joinToString(""){"%02x".format(it)})
                assertEquals(404,request("$url&id=${Uri.encode(id)}")!!.statusCode)
                assertEquals(404,request("$url&extra=1")!!.statusCode)
                assertEquals(404,request(url,"POST")!!.statusCode)
                assertEquals(404,request(url.replace("version=$version","version=${version+1}"))!!.statusCode)
                assertEquals(404,request(url.replace(hash,"0".repeat(64)))!!.statusCode)
                assertEquals(404,request(url.replace("rear.folia.local","rear.folia.local:443"))!!.statusCode)
                if(InstrumentationRegistry.getArguments().getString("workshopRearRenderProbe")=="true")RearWorkshopRenderProbe.run()
                if(descriptor.getJSONObject("manifest").optString("access")=="pro") {
                    entitlement.set(false)
                    assertTrue(packet().isNull("workshopRearStage"))
                    assertEquals(404,request(url)!!.statusCode)
                    entitlement.set(true)
                }
                prefs.edit().putString("backend","theme").commit()
                assertTrue(packet().isNull("workshopRearStage"))
                assertEquals(404,request(url)!!.statusCode)
                prefs.edit().putString("backend","shizuku").commit()
                assertTrue(store.clear("rear"))
                assertTrue(packet().isNull("workshopRearStage"))
                assertEquals(404,request(url)!!.statusCode)
                store.remove(id)
                ready { packet().isNull("workshopRearStage") }
            }
        } finally {
            val restore=prefs.edit()
            if(previous==null)restore.remove("backend")else restore.putString("backend",previous)
            restore.commit()
        }
    }
}
