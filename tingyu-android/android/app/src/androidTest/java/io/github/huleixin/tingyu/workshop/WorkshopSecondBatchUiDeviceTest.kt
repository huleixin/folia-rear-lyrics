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
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

/** Interactive isolated fixture: starts the actual app activity, not a synthetic settings UI.
 * The test-only entitlement closure and exact signed local catalog do not touch production rights.
 * The driver only reads state and writes sanitized receipts, leaving installation/selection to UI input. */
@RunWith(AndroidJUnit4::class)
class WorkshopSecondBatchUiDeviceTest {
    @Test fun actualMainActivityWorkshopUi() = kotlinx.coroutines.runBlocking {
        val inst=InstrumentationRegistry.getInstrumentation()
        val ctx=inst.targetContext
        val args=InstrumentationRegistry.getArguments()
        check(BuildConfig.DEBUG&&ctx.packageName=="io.github.huleixin.tingyu.motiontest")
        check(args.getString("workshopFixtureScope") in setOf("second-batch-v1","second-batch-v2"))
        val version=if(args.getString("workshopFixtureScope")=="second-batch-v2")2 else 1
        val run=checkNotNull(args.getString("workshopFixtureRun"))
        check(run.matches(Regex("[A-Za-z0-9_-]{1,32}")))
        val root=File(ctx.filesDir,"qa-second-batch-ui-$run")
        check(!root.exists()&&root.mkdirs()){"Use a new isolated QA run"}
        val ids=setOf("ext:tingyu.hz52","ext:tingyu.iron-time","ext:tingyu.word-tide","ext:tingyu.vinyl")
        val alive=AtomicBoolean(false)
        val app=ctx.applicationContext as Application
        val bridge=object:Application.ActivityLifecycleCallbacks {
            override fun onActivityPreCreated(activity:Activity,savedInstanceState:Bundle?) {
                if(activity is MainActivity)activity.registerPlugin(WorkshopPlugin::class.java)
            }
            override fun onActivityCreated(activity:Activity,state:Bundle?)=Unit
            override fun onActivityStarted(activity:Activity)=Unit
            override fun onActivityResumed(activity:Activity){if(activity is MainActivity)alive.set(true)}
            override fun onActivityPaused(activity:Activity){if(activity is MainActivity)alive.set(false)}
            override fun onActivityStopped(activity:Activity)=Unit
            override fun onActivitySaveInstanceState(activity:Activity,state:Bundle)=Unit
            override fun onActivityDestroyed(activity:Activity)=Unit
        }
        fun writeStatus(s:JSONObject) {
            val temp=File(root,"selection.tmp")
            temp.writeText(s.toString(2))
            android.system.Os.rename(temp.absolutePath,File(root,"selection.json").absolutePath)
        }
        WorkshopInstrumentationFixture.install(inst,entitled={true}).use{session->
            val store=session.store
            app.registerActivityLifecycleCallbacks(bridge)
            try {
                fun manifestRows(rows:JSONArray?):List<JSONObject> =
                    (0 until (rows?.length()?:0)).mapNotNull{idx->rows?.optJSONObject(idx)?.optJSONObject("manifest")}
                suspend fun status():JSONObject {
                    val s=store.state.value
                    val catalog=manifestRows(s.optJSONArray("catalogEntries"))
                    val installed=manifestRows(s.optJSONArray("installed"))
                    return JSONObject().put("scope","isolated motiontest local catalog; test-only grant")
                        .put("activityResumed",alive.get()).put("catalogFresh",s.optBoolean("catalogFresh"))
                        .put("catalog",JSONArray(catalog.map{m->JSONObject().put("id",m.optString("id")).put("version",m.optInt("versionCode")).put("access",m.optString("access"))}))
                        .put("installed",JSONArray(installed.map{m->m.optString("id")}))
                        .put("front",store.activeStage("front")?.optJSONObject("manifest")?.optString("id")?:JSONObject.NULL)
                        .put("rear",store.activeStage("rear")?.optJSONObject("manifest")?.optString("id")?:JSONObject.NULL)
                        .put("generation",s.optLong("generation"))
                }
                store.refresh()
                val deadline=SystemClock.elapsedRealtime()+30_000
                while(!store.state.value.optBoolean("catalogFresh")&&SystemClock.elapsedRealtime()<deadline)SystemClock.sleep(100)
                check(store.state.value.optBoolean("catalogFresh")){"Local signed catalog not ready"}
                val rows=manifestRows(store.state.value.optJSONArray("catalogEntries"))
                check(rows.map{it.optString("id")}.containsAll(ids)&&rows.filter{it.optString("id") in ids}.all{it.optInt("versionCode")==version&&it.optString("access")=="pro"})
                check(manifestRows(store.state.value.optJSONArray("installed")).isEmpty())
                ctx.startActivity(Intent(ctx,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                val launch=SystemClock.elapsedRealtime()+30_000
                while(!alive.get()&&SystemClock.elapsedRealtime()<launch)SystemClock.sleep(100)
                check(alive.get()){"MainActivity did not resume"}
                writeStatus(status())
                File(root,"ready").writeText("ready")
                val limit=SystemClock.elapsedRealtime()+8*60_000L
                while(!File(root,"done").exists()&&SystemClock.elapsedRealtime()<limit){
                    writeStatus(status())
                    SystemClock.sleep(350)
                }
                writeStatus(status())
                check(File(root,"done").exists()){"Interactive UI driver timed out before done marker"}
            }finally {
                app.unregisterActivityLifecycleCallbacks(bridge)
            }
        }
    }
}
