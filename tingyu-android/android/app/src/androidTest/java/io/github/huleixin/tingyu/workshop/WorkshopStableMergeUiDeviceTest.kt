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
import io.github.huleixin.tingyu.update.UpdateStateStore
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.ZipFile

/** Debug instrumentation only: exact independently-verified package bytes, ephemeral catalog
 * signatures and isolated test state. Never requests online entitlement or changes release app. */
@RunWith(AndroidJUnit4::class)
class WorkshopStableMergeUiDeviceTest {
    private class Ledger:WorkshopPersistence {
        var bytes:ByteArray?=null
        override fun read()=bytes?.clone()
        override fun replace(bytes:ByteArray){this.bytes=bytes.clone()}
    }
    private fun fixture(root:File,side:String,hashes:Map<String,String>):Pair<WorkshopPolicy,WorkshopTransport>{
        val prefix="https://localhost.invalid/qa-600/$side/";val entries=JSONArray();val blobs=linkedMapOf<String,ByteArray>()
        for((id,hash) in hashes){
            val short=id.removePrefix("ext:");val file=File(root,"$side-$short.zip");val bytes=file.readBytes();check(bytes.sha256()==hash);blobs[id]=bytes
            val manifest=ZipFile(file).use{z->JSONObject(z.getInputStream(z.getEntry("manifest.json")).bufferedReader().use{it.readText()})};check(manifest.getString("id")==id)
            entries.put(JSONObject().put("manifest",manifest).put("downloadUrl",prefix+short+".zip").put("size",bytes.size).put("sha256",hash))
        }
        val key=KeyPairGenerator.getInstance("EC").apply{initialize(ECGenParameterSpec("secp256r1"))}.generateKeyPair();val now=System.currentTimeMillis()
        val body=JSONObject().put("schemaVersion",1).put("sequence",7).put("issuedAt",now-1000).put("expiresAt",now+3_600_000).put("channel",side).put("entries",entries).put("revoked",JSONArray()).toString().toByteArray()
        val sig=Signature.getInstance("SHA256withECDSA").run{initSign(key.private);update(body);sign()};val envelope=JSONObject().put("payload",AndroidWorkshopBase64.encode(body)).put("signature",AndroidWorkshopBase64.encode(sig)).toString().toByteArray()
        val policy=WorkshopPolicy(BuildConfig.VERSION_CODE/100,side,AndroidWorkshopBase64.encode(key.public.encoded),AndroidWorkshopBase64,{u->hashes.keys.any{u==prefix+it.removePrefix("ext:")+".zip"}},setOf("front","rear"))
        return policy to object:WorkshopTransport{
            override fun getCatalog(canceled:()->Boolean):ByteArray{check(!canceled());return envelope}
            override fun getPackage(entry:WorkshopEntry,canceled:()->Boolean,progress:(Int)->Unit):ByteArray{check(!canceled());return blobs.getValue(entry.id).also{progress(it.size)}}
        }
    }
    @Test fun privateChannelReadsOrdinaryStableCatalogueAndKeepsOldParameters()=runBlocking{
        val inst=InstrumentationRegistry.getInstrumentation();val ctx=inst.targetContext;check(ctx.packageName=="io.github.huleixin.tingyu.motiontest"&&BuildConfig.DEBUG)
        check(InstrumentationRegistry.getArguments().getString("stableMergeScope")=="offline-local-600");val root=File(ctx.filesDir,"qa-stable-merge-600");check(!File(root,"done").exists())
        val oldHashes=linkedMapOf("ext:cloudy.huanjing" to "bedb3e26ae8a1a47ddc01c68df6a985241f7dc930337e7c901f2e98154ede297", "ext:folium.moonfall" to "387d1a9674e0a1acb82676666e915f647f630dd4ec9617ac4ec2383e01de8412", "ext:zilux.pixel-journey" to "a90393d8ec2d001586a5feb6a4c0bdd76f6e2b9da9961ac61cf15090b5270fa6", "ext:wjk.sweet-lyrics" to "fb537992918946152017cc083bd839ff69dc1bf61d10c53103e7081b30cdb586")
        val scene="ext:cloudy.huanjing";val(oldPolicy,oldTransport)=fixture(root,"private_beta",oldHashes);val oldLedger=Ledger()
        val oldRepo=WorkshopRepository(oldPolicy,oldTransport,oldLedger,AndroidWorkshopBase64,{true},supportedTargets=setOf("front","rear"));oldRepo.refresh();for(id in oldHashes.keys)oldRepo.install(id)
        check(oldRepo.snapshot().getJSONArray("installed").length()==4);check(oldRepo.select("front",scene));check(oldRepo.parameter("front",scene,"accentColor","#22AABB"));check(oldRepo.select("rear",scene));check(oldRepo.parameter("rear",scene,"accentColor","#AA5522"));check(oldRepo.fixedBuiltinCandidates().rows.isEmpty())
        val frozenOld=checkNotNull(oldLedger.read()).sha256();val oldReadOnly=WorkshopRepository(oldPolicy,oldTransport,object:WorkshopPersistence{override fun read()=oldLedger.read();override fun replace(bytes:ByteArray)=error("old ledger must not be written")},AndroidWorkshopBase64,{true},supportedTargets=setOf("front","rear"))
        val(newPolicy,newTransport)=fixture(root,"stable",FixedBuiltinReviewed.pins.filterKeys{it in oldHashes}.mapValues{it.value.sha});val paid=AtomicBoolean(true)
        val rearPrefs=ctx.getSharedPreferences("rear_lyrics",0);val oldRear=rearPrefs.getString("backend",null);val updates=UpdateStateStore(ctx);val oldChannel=updates.getPreferredChannel("stable");updates.setPreferredChannel("private_beta")
        check(updates.getPreferredChannel("stable")=="private_beta");check(WorkshopOnlineBootstrap.activeChannel(ctx)=="stable");check(rearPrefs.edit().putString("backend","shizuku").commit())
        val store=WorkshopStore(ctx,newPolicy,newTransport,Ledger(),{paid.get()},false,legacyParameters={id->oldReadOnly.legacyParameterOverrides(id)})
        val instance=WorkshopStore::class.java.getDeclaredField("instance").apply{isAccessible=true};val channel=WorkshopStore::class.java.getDeclaredField("instanceChannel").apply{isAccessible=true};val oldInstance=instance.get(null);val oldInstanceChannel=channel.get(null);instance.set(null,store);channel.set(null,"stable")
        val repo=WorkshopStore::class.java.getDeclaredField("repository").apply{isAccessible=true}.get(store) as WorkshopRepository
        val app=ctx.applicationContext as Application;val bridge=object:Application.ActivityLifecycleCallbacks{
            override fun onActivityPreCreated(a:Activity,s:Bundle?){if(a is MainActivity)a.registerPlugin(WorkshopPlugin::class.java)}
            override fun onActivityCreated(a:Activity,s:Bundle?)=Unit;override fun onActivityStarted(a:Activity)=Unit;override fun onActivityResumed(a:Activity)=Unit;override fun onActivityPaused(a:Activity)=Unit;override fun onActivityStopped(a:Activity)=Unit;override fun onActivitySaveInstanceState(a:Activity,s:Bundle)=Unit;override fun onActivityDestroyed(a:Activity)=Unit
        };app.registerActivityLifecycleCallbacks(bridge)
        try{
            store.refresh(true);val start=SystemClock.elapsedRealtime();while(!store.state.value.optBoolean("catalogFresh")&&SystemClock.elapsedRealtime()-start<30000)SystemClock.sleep(100)
            check(store.state.value.optBoolean("catalogFresh"));check(store.state.value.getJSONArray("catalogEntries").length()==4);check(store.state.value.getJSONArray("installed").length()==0);check(store.activeStage("front")==null)
            ctx.startActivity(Intent(ctx,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));File(root,"ready").writeText("ready")
            val command=File(root,"command.json");var nonce="";val end=SystemClock.elapsedRealtime()+10*60_000L
            while(!File(root,"done").exists()&&SystemClock.elapsedRealtime()<end){
                if(command.isFile){val c=runCatching{JSONObject(command.readText())}.getOrNull();if(c!=null&&c.optString("nonce")!=nonce){nonce=c.getString("nonce");when(c.getString("op")){
                    "install"->store.install(c.getString("id"));"select"->check(store.select(c.getString("target"),c.getString("id")));"grant"->{paid.set(c.getBoolean("value"));repo.entitlementChanged()};"lsp"->{rearPrefs.edit().putString("backend","lsp").commit();repo.capabilityChanged()};"verify-installed"->{check(store.fixedCandidates().rows.map{it.id}.toSet()==oldHashes.keys);check(store.activeStage("front")==null);check(store.activeStage("rear")==null)}
                    "verify-migration"->{check(store.activeStage("front")?.optJSONObject("parameters")?.optString("accentColor")=="#22AABB");check(store.activeStage("rear")?.optJSONObject("parameters")?.optString("accentColor")=="#AA5522")}
                    "verify-denied"->{check(!paid.get());check(store.fixedCandidates().rows.isEmpty());check(store.activeStage("front")==null);check(!store.select("front",scene))}
                    else->error("unexpected test operation")
                }}}
                check(oldLedger.read()?.sha256()==frozenOld);val st=store.snapshot();val candidates=store.fixedCandidates().rows
                val result=JSONObject().put("nonce",nonce).put("channel",updates.getPreferredChannel("stable")).put("resourceChannel",WorkshopOnlineBootstrap.activeChannel(ctx)).put("oldLedgerUnchanged",true).put("snapshot",st).put("front",store.activeStage("front")).put("rear",store.activeStage("rear")).put("fixedCandidates",JSONArray(candidates.map{JSONObject().put("id",it.id).put("version",it.version).put("sha",it.sha)}))
                File(root,"receipt.tmp").apply{writeText(result.toString());check(renameTo(File(root,"receipt.json")))};SystemClock.sleep(200)
            }
        }finally{app.unregisterActivityLifecycleCallbacks(bridge);instance.set(null,oldInstance);channel.set(null,oldInstanceChannel);store.close();updates.setPreferredChannel(oldChannel);rearPrefs.edit().apply{if(oldRear==null)remove("backend")else putString("backend",oldRear)}.commit()}
    }
}
