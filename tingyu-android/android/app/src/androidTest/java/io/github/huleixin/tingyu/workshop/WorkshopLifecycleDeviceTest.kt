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
class WorkshopLifecycleDeviceTest {
    @Test fun realSignedPackageInstallAndUiLoop() = runBlocking {
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val context=instrumentation.targetContext
        check(context.packageName=="io.github.huleixin.tingyu.motiontest"&&BuildConfig.DEBUG)
        val root=File(context.filesDir,"workshop-qa-driver").apply{mkdirs()}
        val command=File(root,"command.json")
        val receipt=File(root,"receipt.json")
        val done=File(root,"done")
        check(!done.exists())
        val id="ext:qa.geometry"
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
                assertNull(store.activeStage("rear"))
                context.startActivity(Intent(context,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                var nonce=""
                val end=SystemClock.elapsedRealtime()+10*60_000L
                while(SystemClock.elapsedRealtime()<end&&!done.exists()){
                    if(command.isFile)runCatching{
                        val c=JSONObject(command.readText())
                        if(c.optString("nonce")!=nonce){
                            nonce=c.optString("nonce")
                            when(c.optString("op")){
                                "refresh"->store.refresh()
                                "update"->{store.install(id)}
                                "select"->assertTrue(store.select("front",id))
                                "clear"->assertTrue(store.clear("front"))
                                "remove"->store.remove(id)
                                "scale"->assertTrue(store.parameter("front",id,"scale",c.getDouble("value")))
                                "advance"->assertTrue(store.advance("front"))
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
            }
        }finally{app.unregisterActivityLifecycleCallbacks(bridge)}
    }
}
