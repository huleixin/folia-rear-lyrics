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
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.zip.ZipFile

/** Test-only fixture: exact reviewed zip bytes, device-local ephemeral catalog signing,
 * no production authorization, no online services and no capability in release app. */
@RunWith(AndroidJUnit4::class)
class WorkshopSceneSwitchUiDeviceTest {
    @Test fun actualInstalledMoonfallToSceneShiftMainPlayerUi() = runBlocking {
        val inst = InstrumentationRegistry.getInstrumentation()
        val ctx = inst.targetContext
        check(ctx.packageName == "io.github.huleixin.tingyu.motiontest" && BuildConfig.DEBUG)
        check(InstrumentationRegistry.getArguments().getString("sceneSwitchScope") == "offline-local-597")
        val root = File(ctx.filesDir,"qa-scene-switch")
        val packages = linkedMapOf(
            "ext:cloudy.huanjing" to ("cloudy.huanjing-v3.zip" to "acae0057a4cd868e45d5370ea66c9f54f2709a790b72e522d30bcea1af61ef02"),
            "ext:folium.moonfall" to ("folium.moonfall-v3.zip" to "57c6e72101b6b04b4150c4dfd90017f019e2bf3b0137eaf63195a01ab213a232"),
        )
        check(!File(root,"done").exists())
        val bytes = packages.mapValues { (_,fileAndHash) -> File(root,fileAndHash.first).readBytes().also { check(it.sha256() == fileAndHash.second) } }
        val entries = JSONArray()
        val prefix = "https://localhost.invalid/qa-scene-switch/"
        for ((id,fileAndHash) in packages) {
            val manifest = ZipFile(File(root,fileAndHash.first)).use { zip -> JSONObject(zip.getInputStream(zip.getEntry("manifest.json")).bufferedReader().use { it.readText() }) }
            check(manifest.getString("id") == id)
            entries.put(JSONObject().put("manifest",manifest).put("downloadUrl",prefix+fileAndHash.first)
                .put("size",bytes.getValue(id).size).put("sha256",fileAndHash.second))
        }
        val key = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
        val now = System.currentTimeMillis()
        val body = JSONObject().put("schemaVersion",1).put("sequence",1).put("issuedAt",now-1000)
            .put("expiresAt",now+3_600_000).put("channel","test").put("entries",entries).put("revoked",JSONArray()).toString().toByteArray()
        val sig = Signature.getInstance("SHA256withECDSA").run { initSign(key.private);update(body);sign() }
        val envelope = JSONObject().put("payload",AndroidWorkshopBase64.encode(body)).put("signature",AndroidWorkshopBase64.encode(sig)).toString().toByteArray()
        val policy = WorkshopPolicy(BuildConfig.VERSION_CODE/100,"test",AndroidWorkshopBase64.encode(key.public.encoded),AndroidWorkshopBase64,
            { u -> packages.values.any { u == prefix + it.first } },setOf("front"))
        val transport = object: WorkshopTransport {
            override fun getCatalog(canceled:()->Boolean):ByteArray { check(!canceled());return envelope }
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit):ByteArray {
                check(!canceled());return bytes.getValue(entry.id).also { progress(it.size) }
            }
        }
        val persistence = object: WorkshopPersistence {
            var data:ByteArray? = null
            override fun read() = data
            override fun replace(bytes: ByteArray) { data = bytes.clone() }
        }
        val store = WorkshopStore(ctx,policy,transport,persistence,{true},false)
        val instance=WorkshopStore::class.java.getDeclaredField("instance").apply { isAccessible=true }
        val channel=WorkshopStore::class.java.getDeclaredField("instanceChannel").apply { isAccessible=true }
        val old=instance.get(null);val oldChannel=channel.get(null)
        instance.set(null,store);channel.set(null,WorkshopOnlineBootstrap.activeChannel(ctx))
        val app=ctx.applicationContext as Application
        val bridge=object:Application.ActivityLifecycleCallbacks {
            override fun onActivityPreCreated(activity:Activity,savedInstanceState:Bundle?) { if(activity is MainActivity)activity.registerPlugin(WorkshopPlugin::class.java) }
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
            fun waitFor(predicate:()->Boolean){val end=SystemClock.elapsedRealtime()+30_000;while(!predicate()&&SystemClock.elapsedRealtime()<end)SystemClock.sleep(60);check(predicate()){store.state.value.toString()}}
            store.refresh();waitFor{store.state.value.optBoolean("catalogFresh")}
            for(id in packages.keys){store.install(id);waitFor{val rows=store.state.value.optJSONArray("installed") ?: JSONArray();(0 until rows.length()).any{rows.optJSONObject(it)?.optJSONObject("manifest")?.optString("id")==id}}}
            check(store.select("front","ext:folium.moonfall"));check(store.activeStage("front")?.optJSONObject("manifest")?.optString("id")=="ext:folium.moonfall")
            ctx.startActivity(Intent(ctx,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            File(root,"ready").writeText("ready")
            val limit=SystemClock.elapsedRealtime()+20*60_000L
            while(!File(root,"done").exists()&&SystemClock.elapsedRealtime()<limit){
                File(root,"selection.json").writeText(JSONObject().put("active",store.activeStage("front")?.optJSONObject("manifest")?.optString("id")).put("generation",store.state.value.optLong("generation")).toString())
                SystemClock.sleep(200)
            }
        }finally{app.unregisterActivityLifecycleCallbacks(bridge);instance.set(null,old);channel.set(null,oldChannel);store.close()}
    }
}