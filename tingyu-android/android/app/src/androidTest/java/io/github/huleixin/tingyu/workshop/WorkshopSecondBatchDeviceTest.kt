package io.github.huleixin.tingyu.workshop

import android.os.SystemClock
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import io.github.huleixin.tingyu.BuildConfig
import io.github.huleixin.tingyu.RearWorkshopVerification
import io.github.huleixin.tingyu.pro.ProEntitlementRecord
import io.github.huleixin.tingyu.pro.UnifiedProGrant
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.atomic.AtomicReference

/** Real app-owned store, API transport, and rear WebClient entry point. Loopback-only
 * signed exact ZIP fixtures; no production entitlement, main app, or Xiaomi system host. */
@RunWith(AndroidJUnit4::class)
class WorkshopSecondBatchDeviceTest {
    @Test fun exactFourLocalProPacksInstallAndProjectToActualRearTransport()=runBlocking {
        val inst=InstrumentationRegistry.getInstrumentation()
        val context=inst.targetContext
        check(BuildConfig.DEBUG&&context.packageName=="io.github.huleixin.tingyu.motiontest")
        val fidelity=InstrumentationRegistry.getArguments().getString("workshopFixtureScope")=="second-batch-v2"
        check(fidelity||InstrumentationRegistry.getArguments().getString("workshopFixtureScope")=="second-batch-v1")
        val ids=listOf("ext:tingyu.hz52","ext:tingyu.iron-time","ext:tingyu.word-tide","ext:tingyu.vinyl")
        val prefs=context.getSharedPreferences("rear_lyrics",0)
        val previous=prefs.getString("backend",null)
        val source=AtomicReference(ProEntitlementRecord())
        fun paidFixture()=ProEntitlementRecord(accountId="isolated-motiontest-fixture",deviceToken="local-fixture-only",
            unifiedProGrant=UnifiedProGrant(true,true,null,"paid_full_pro",System.currentTimeMillis()-100))
        fun await(message:String,predicate:()->Boolean){
            val deadline=SystemClock.elapsedRealtime()+30000
            while(!predicate()&&SystemClock.elapsedRealtime()<deadline)SystemClock.sleep(50)
            assertTrue(message,predicate())
        }
        fun included(s:JSONObject,id:String):Boolean {
            val a=s.getJSONArray("installed");return (0 until a.length()).any{a.optJSONObject(it)?.optJSONObject("manifest")?.optString("id")==id}
        }
        fun errorFor(s:JSONObject,id:String):String {
            val a=s.getJSONArray("jobs")
            return (0 until a.length()).map{a.getJSONObject(it)}.firstOrNull{it.optString("id")==id}?.optString("errorCode")?:""
        }
        try {
            check(prefs.edit().putString("backend","shizuku").commit())
            WorkshopInstrumentationFixture.install(inst,entitled={workshopProEntitled(source.get())}).use { session ->
                val store=session.store
                val ref=WorkshopStore::class.java.getDeclaredField("repository").apply{isAccessible=true}
                val repo=ref.get(store) as WorkshopRepository
                store.refresh()
                await("Signed catalog not ready"){store.state.value.optBoolean("catalogFresh")}
                val catalog=store.state.value.getJSONArray("catalogEntries")
                val rows=(0 until catalog.length()).map{catalog.getJSONObject(it).getJSONObject("manifest")}
                assertTrue(rows.map{it.getString("id")}.containsAll(ids))
                assertTrue(rows.filter{it.getString("id") in ids}.all{it.getString("access")=="pro"})
                assertEquals(0,store.state.value.getJSONArray("installed").length())
                store.install(ids.first())
                await("Unentitled stage must be refused"){errorFor(store.state.value,ids.first())=="not_entitled"}
                assertFalse(store.select("front",ids.first()))
                assertFalse(store.select("rear",ids.first()))
                assertEquals(0,store.state.value.getJSONArray("installed").length())
                source.set(paidFixture());repo.entitlementChanged()
                for(id in ids){
                    store.install(id)
                    await("Exact signed install failed: $id"){included(store.state.value,id)}
                    assertTrue(store.select("front",id))
                    assertTrue(store.select("rear",id))
                    if(fidelity){
                        assertTrue(store.parameter("front",id,"transparentBackground",true))
                        assertTrue(store.parameter("rear",id,"transparentBackground",false))
                    }else{
                        assertTrue(store.parameter("front",id,"lyricScale",125))
                        assertTrue(store.parameter("rear",id,"lyricScale",80))
                    }
                    assertEquals(id,store.activeStage("front")!!.getJSONObject("manifest").getString("id"))
                    if(fidelity){
                        assertTrue(store.activeStage("front")!!.getJSONObject("parameters").getBoolean("transparentBackground"))
                        assertFalse(store.activeStage("rear")!!.getJSONObject("parameters").getBoolean("transparentBackground"))
                    }else{
                        assertEquals(125.0,store.activeStage("front")!!.getJSONObject("parameters").getDouble("lyricScale"),1e-9)
                        assertEquals(80.0,store.activeStage("rear")!!.getJSONObject("parameters").getDouble("lyricScale"),1e-9)
                    }
                    RearWorkshopVerification.verify(context,id) // actual rear WebClient signed descriptor; no rendering claim
                }
                val pins=(if(fidelity)FixedBuiltinReviewed.fidelityPins else FixedBuiltinReviewed.pins).filterKeys{it in ids}
                assertEquals(ids.toSet(),pins.keys)
                val verified=store.fixedCandidates().rows.associateBy{it.id}
                for((id,pin) in pins){
                    assertEquals(pin.sha,verified.getValue(id).sha)
                    assertEquals(pin.version,verified.getValue(id).version)
                }
                source.set(ProEntitlementRecord());repo.entitlementChanged()
                assertEquals(4,store.state.value.getJSONArray("installed").length())
                assertNull(store.activeStage("front"));assertNull(store.activeStage("rear"))
                assertTrue(store.fixedCandidates().rows.isEmpty())
                assertFalse(store.select("front",ids.first()))
                source.set(paidFixture());repo.entitlementChanged()
                val id=ids.first()
                assertTrue(store.select("front",id));assertTrue(store.select("rear",id))
                store.remove(id);await("Removed pack still present"){!included(store.state.value,id)}
                assertNull(store.activeStage("front"));assertNull(store.activeStage("rear"))
                store.install(id);await("Reinstall failed"){included(store.state.value,id)}
                assertTrue(store.select("front",id));assertTrue(store.select("rear",id))
                if(fidelity){
                    assertTrue(store.activeStage("front")!!.getJSONObject("parameters").getBoolean("transparentBackground"))
                    assertFalse(store.activeStage("rear")!!.getJSONObject("parameters").getBoolean("transparentBackground"))
                }else{
                    assertEquals(125.0,store.activeStage("front")!!.getJSONObject("parameters").getDouble("lyricScale"),1e-9)
                    assertEquals(80.0,store.activeStage("rear")!!.getJSONObject("parameters").getDouble("lyricScale"),1e-9)
                }
                RearWorkshopVerification.verify(context,id)
                // Emulator has no legitimate physical Xiaomi LSP host; absence must fail closed.
                check(prefs.edit().putString("backend","lsp").commit());repo.capabilityChanged()
                assertFalse(store.select("rear",id))
                assertNull(store.activeStage("rear"))
            }
        } finally {
            prefs.edit().apply{if(previous==null)remove("backend")else putString("backend",previous)}.commit()
        }
    }
}
