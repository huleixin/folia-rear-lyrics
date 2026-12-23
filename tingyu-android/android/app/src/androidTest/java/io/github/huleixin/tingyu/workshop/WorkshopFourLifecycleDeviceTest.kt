package io.github.huleixin.tingyu.workshop

import android.app.Activity
import android.app.Application
import android.content.Intent
import android.os.Bundle
import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.huleixin.tingyu.BuildConfig
import io.github.huleixin.tingyu.MainActivity
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File

/** Only the isolated motiontest APK can run this real HTTP package lifecycle/UI driver.
 * Folder/command markers are test-only, not a capability of the installed release package.
 */
@RunWith(AndroidJUnit4::class)
class WorkshopFourLifecycleDeviceTest {
    @Test fun realFourSignedPackagesAndUiLoop() = runBlocking {
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val context=instrumentation.targetContext
        check(context.packageName=="io.github.huleixin.tingyu.motiontest"&&BuildConfig.DEBUG)
        val scope=InstrumentationRegistry.getArguments().getString("workshopFixtureScope")
        check(scope in setOf("four-v2","four-preview-v2"))
        val root=File(context.filesDir,if(scope=="four-preview-v2")"workshop-four-preview-qa-driver" else "workshop-four-qa-driver").apply{mkdirs()}
        val command=File(root,"command.json")
        val receipt=File(root,"receipt.json")
        val done=File(root,"done")
        check(!done.exists())
        val ids=setOf("ext:wjk.sweet-lyrics","ext:cloudy.huanjing","ext:zilux.pixel-journey","ext:folium.moonfall")
        val id="ext:wjk.sweet-lyrics"
        val fontHash="325bce3f530ffcccdfe672b5a9aede2cd9554b67a0867b93d5bf99278f96f3b4"
        val rearPrefs=context.getSharedPreferences("rear_lyrics",0)
        val oldRearBackend=rearPrefs.getString("backend",null)
        check(rearPrefs.edit().putString("backend","shizuku").commit())
        val app=context.applicationContext as Application
        val bridge=object:Application.ActivityLifecycleCallbacks {
            override fun onActivityPreCreated(activity:Activity,savedInstanceState:Bundle?) {
                if(activity is MainActivity)activity.registerPlugin(WorkshopPlugin::class.java)
            }
            override fun onActivityCreated(activity:Activity,state:Bundle?)=Unit
            override fun onActivityStarted(activity:Activity)=Unit
            override fun onActivityResumed(activity:Activity)=Unit
            override fun onActivityPaused(activity:Activity)=Unit
            override fun onActivityStopped(activity:Activity)=Unit
            override fun onActivitySaveInstanceState(activity:Activity,state:Bundle)=Unit
            override fun onActivityDestroyed(activity:Activity)=Unit
        }
        app.registerActivityLifecycleCallbacks(bridge)
        try {
            WorkshopInstrumentationFixture.install(instrumentation).use{ session ->
                val store=session.store
                fun installedVersion(id:String):Int {
                    val rows=store.state.value.optJSONArray("installed")?:return 0
                    for(i in 0 until rows.length()){
                        val manifest=rows.optJSONObject(i)?.optJSONObject("manifest")?:continue
                        if(manifest.optString("id")==id)return manifest.optInt("versionCode")
                    }
                    return 0
                }
                fun awaitReady(predicate:()->Boolean){
                    val limit=SystemClock.elapsedRealtime()+20_000L
                    while(!predicate()&&SystemClock.elapsedRealtime()<limit)SystemClock.sleep(60)
                    assertTrue("Timed out: "+store.state.value,predicate())
                }
                store.refresh()
                awaitReady { store.state.value.optBoolean("catalogFresh") }
                if(scope=="four-preview-v2"){
                    val rows=store.state.value.getJSONArray("catalogEntries")
                    assertEquals(4,rows.length())
                    for(i in 0 until rows.length()){
                        val row=rows.getJSONObject(i);assertTrue(row.getJSONObject("manifest").getString("id") in ids)
                        val preview=row.getJSONObject("preview");assertEquals("image/webp",preview.getString("mime"));assertEquals(320,preview.getInt("width"));assertEquals(200,preview.getInt("height"))
                        val bytes=AndroidWorkshopBase64.decode(preview.getString("base64"));assertTrue(bytes.size<=WORKSHOP_PREVIEW_LIMIT);assertEquals(preview.getString("sha256"),bytes.sha256())
                    }
                    assertEquals("Thumbnails do not download stage resources",0L,store.state.value.getLong("localBytes"))
                }
                val expected=InstrumentationRegistry.getArguments().getString("workshopExpectedVersion")?.toIntOrNull()?:1
                for(packageId in ids){
                    store.install(packageId)
                    awaitReady{installedVersion(packageId)==expected}
                }
                assertTrue(store.select("front",id))
                assertEquals(id,store.activeStage("front")?.optJSONObject("manifest")?.optString("id"))
                assertTrue(store.select("rear",id))
                assertTrue(store.parameter("front",id,"heartCount",12))
                assertTrue(store.parameter("rear",id,"heartCount",6))
                assertEquals(12,store.activeStage("front")?.optJSONObject("parameters")?.optInt("heartCount"))
                assertEquals(6,store.activeStage("rear")?.optJSONObject("parameters")?.optInt("heartCount"))
                assertEquals(fontHash,store.activeStage("front")?.optJSONObject("fontAsset")?.optString("sha256"))
                assertEquals(fontHash,store.activeStage("rear")?.optJSONObject("fontAsset")?.optString("sha256"))
                val font=WorkshopStore.appRearFont(context,id,expected,fontHash)
                assertNotNull(font); assertEquals(1119336,font!!.size)
                assertNull(WorkshopStore.appRearFont(context,id,expected+1,fontHash))
                val fontResponse=store.activeFont("front",id,expected,fontHash)
                assertNotNull(fontResponse); assertEquals(1119336,fontResponse!!.optInt("size"))
                assertNull(store.activeFont("front",id,expected,"0".repeat(64)))
                check(rearPrefs.edit().putString("backend","lsp").commit())
                assertNull(WorkshopStore.appRearDescriptor(context))
                assertNull(WorkshopStore.appRearFont(context,id,expected,fontHash))
                check(rearPrefs.edit().putString("backend","shizuku").commit())
                assertTrue(store.select("rear",id))
                assertTrue(store.select("front","ext:folium.moonfall"));assertTrue(store.select("rear","ext:folium.moonfall"))
                assertTrue(store.parameter("front","ext:folium.moonfall","descent",100));assertTrue(store.parameter("rear","ext:folium.moonfall","descent",40))
                assertEquals(69,store.activeStage("front")!!.getJSONObject("parameters").length())
                assertEquals(100,store.activeStage("front")!!.getJSONObject("parameters").getInt("descent"))
                assertEquals(40,store.activeStage("rear")!!.getJSONObject("parameters").getInt("descent"))
                assertNull(WorkshopStore.appRearFont(context,id,expected,fontHash))
                assertTrue(store.select("front","ext:cloudy.huanjing"));assertTrue(store.parameter("front","ext:cloudy.huanjing","accentColor","#22AABB"))
                assertFalse(store.parameter("front","ext:cloudy.huanjing","accentColor","url(https://untrusted.invalid)"))
                assertTrue(store.select("front","ext:zilux.pixel-journey"));assertTrue(store.parameter("front","ext:zilux.pixel-journey","scenes",63))
                assertEquals(16,store.activeStage("front")!!.getJSONObject("parameters").length())
                for(packageId in ids) {
                    assertTrue(store.select("rear",packageId))
                    io.github.huleixin.tingyu.RearWorkshopVerification.verify(context,packageId)
                }
                assertTrue(store.select("front",id));assertTrue(store.select("rear",id))
                context.startActivity(Intent(context,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                var nonce=""
                val end=SystemClock.elapsedRealtime()+10*60_000L
                while(SystemClock.elapsedRealtime()<end&&!done.exists()){
                    if(command.isFile)runCatching{
                        val c=JSONObject(command.readText())
                        if(c.optString("nonce")!=nonce){
                            nonce=c.optString("nonce")
                            val target=c.optString("target","front");check(target in setOf("front","rear"))
                            val selectedId=c.optString("id",id);check(selectedId in ids)
                            when(c.optString("op")){
                                "refresh"->store.refresh()
                                "update"->{store.install(selectedId)}
                                "select"->assertTrue(store.select(target,selectedId))
                                "clear"->assertTrue(store.clear(target))
                                "remove"->store.remove(selectedId)
                                "parameter"->assertTrue(store.parameter(target,selectedId,c.getString("key"),c.get("value")))
                                "rearBackend"->{val mode=c.getString("value");check(mode in setOf("shizuku","lsp","theme"));check(rearPrefs.edit().putString("backend",mode).commit())}
                                "advance"->assertTrue(store.advance(target))
                                else->error("Unknown driver operation")
                            }
                        }
                    }.getOrThrow()
                    val result=JSONObject().put("snapshot",store.state.value)
                        .put("active",store.activeStage("front"))
                        .put("rearActive",store.activeStage("rear"))
                        .put("nonce",nonce)
                    File(root,"receipt.tmp").apply{writeText(result.toString());check(renameTo(receipt))}
                    SystemClock.sleep(250)
                }
                assertTrue("Driver did not complete",done.exists())
                for(packageId in ids)assertEquals("Uninstall must remove $packageId",0,installedVersion(packageId))
                assertNull(store.activeStage("front"))
                assertNull(store.activeStage("rear"))
                assertNull(WorkshopStore.appRearFont(context,id,expected,fontHash))
            }
        }finally{
            app.unregisterActivityLifecycleCallbacks(bridge)
            val edit=rearPrefs.edit()
            if(oldRearBackend==null)edit.remove("backend") else edit.putString("backend",oldRearBackend)
            check(edit.commit())
        }
    }
}
