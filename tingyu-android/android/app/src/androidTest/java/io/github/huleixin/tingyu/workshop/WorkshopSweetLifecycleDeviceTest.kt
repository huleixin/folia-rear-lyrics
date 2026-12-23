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
class WorkshopSweetLifecycleDeviceTest {
    @Test fun realSignedSweetPackageAndUiLoop() = runBlocking {
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val context=instrumentation.targetContext
        check(context.packageName=="io.github.huleixin.tingyu.motiontest"&&BuildConfig.DEBUG)
        val root=File(context.filesDir,"workshop-sweet-qa-driver").apply{mkdirs()}
        val command=File(root,"command.json")
        val receipt=File(root,"receipt.json")
        val done=File(root,"done")
        check(!done.exists())
        check(InstrumentationRegistry.getArguments().getString("workshopFixtureScope")=="sweet-v2")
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
                fun installedVersion():Int {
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
                val expected=InstrumentationRegistry.getArguments().getString("workshopExpectedVersion")?.toIntOrNull()?:1
                store.install(id)
                awaitReady{installedVersion()==expected}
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
                context.startActivity(Intent(context,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                var nonce=""
                val end=SystemClock.elapsedRealtime()+10*60_000L
                while(SystemClock.elapsedRealtime()<end&&!done.exists()){
                    if(command.isFile)runCatching{
                        val c=JSONObject(command.readText())
                        if(c.optString("nonce")!=nonce){
                            nonce=c.optString("nonce")
                            val target=c.optString("target","front");check(target in setOf("front","rear"))
                            when(c.optString("op")){
                                "refresh"->store.refresh()
                                "update"->{store.install(id)}
                                "select"->assertTrue(store.select(target,id))
                                "clear"->assertTrue(store.clear(target))
                                "remove"->store.remove(id)
                                "parameter"->assertTrue(store.parameter(target,id,c.getString("key"),c.get("value")))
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
                assertEquals("Uninstall must remove active package",0,installedVersion())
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
