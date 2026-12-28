package io.github.huleixin.tingyu

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[34])
class WorkshopRearAutomationTest {
    private val ids=listOf("ext:cloudy.huanjing","ext:zilux.pixel-journey","ext:folium.moonfall","ext:wjk.sweet-lyrics")
    private fun policy(default:Boolean?)=JSONObject().put("enabled",true).apply{if(default!=null)put("workshopDefaultAll",default)}
    private fun snapshot()=JSONObject().put("configured",true).put("supportedTargets",JSONArray(listOf("front","rear")))
        .put("installed",JSONArray(ids.map{JSONObject().put("available",true).put("manifest",JSONObject()
            .put("id",it).put("targets",JSONArray(listOf("front","rear"))))}))
    @Test fun legacyCustomPoolNeverEnlargesEvenIfItsContentsMatchAllBuiltins(){
        assertTrue(WorkshopRearAutomation.candidates(policy(null),snapshot()).isEmpty())
        assertTrue(WorkshopRearAutomation.candidates(policy(false),snapshot()).isEmpty())
        assertEquals(ids,WorkshopRearAutomation.candidates(policy(true),snapshot()))
    }
    @Test fun onlyInstalledCurrentTargetAndAvailableParticipate(){
        val s=snapshot()
        val a=s.getJSONArray("installed")
        a.getJSONObject(0).put("available",false)
        a.getJSONObject(1).getJSONObject("manifest").put("targets",JSONArray(listOf("front")))
        assertEquals(ids.drop(2),WorkshopRearAutomation.candidates(policy(true),s))
        s.put("supportedTargets",JSONArray(listOf("front")))
        assertTrue(WorkshopRearAutomation.candidates(policy(true),s).isEmpty())
        assertTrue(WorkshopRearAutomation.candidates(policy(true),snapshot().put("configured",false)).isEmpty())
    }
    @Test fun canonicalAvailabilityUsesRearOnlyAndFailsClosedWhenMissing(){
        val s=snapshot();val rows=s.getJSONArray("installed")
        fun status(front:Boolean,rear:Boolean)=JSONObject().put("front",JSONObject().put("canUse",front)).put("rear",JSONObject().put("canUse",rear))
        // Canonical target verdict takes precedence over global compatibility from another target.
        rows.getJSONObject(0).put("available",false).put("availability",status(false,true))
        rows.getJSONObject(1).put("available",true).put("availability",status(true,false))
        rows.getJSONObject(2).put("available",true).put("availability",JSONObject().put("front",JSONObject().put("canUse",true)))
        rows.getJSONObject(3).put("available",true).put("availability",JSONObject.NULL)
        assertEquals(listOf(ids[0]),WorkshopRearAutomation.candidates(policy(true),s))
        s.put("supportedTargets",JSONArray(listOf("front")))
        assertTrue(WorkshopRearAutomation.candidates(policy(true),s).isEmpty())
    }
    @Test fun explicitRearPoolIncludesOnlyCurrentApprovedIdsAndNoHardcodedList(){
        val s=snapshot();val newId="ext:local.future"
        s.getJSONArray("installed").put(JSONObject().put("available",true).put("manifest",JSONObject()
            .put("id",newId).put("targets",JSONArray(listOf("rear")))))
        val p=policy(false).put("workshopExtensionIds",JSONArray(listOf(ids[2],newId,ids[2],"ext:invalid/path")))
        assertEquals(listOf(ids[2],newId),WorkshopRearAutomation.candidates(p,s))
        s.getJSONArray("installed").getJSONObject(2).put("availability",JSONObject().put("rear",JSONObject().put("canUse",false)))
        assertEquals(listOf(newId),WorkshopRearAutomation.candidates(p,s))
        assertEquals(ids.filter{it!=ids[2]}+newId,WorkshopRearAutomation.candidates(policy(true),s))
        // Removing an installed stage changes only the effective pool, never the saved request.
        assertEquals(4,p.getJSONArray("workshopExtensionIds").length())
    }
    @Test fun onlyWorkshopFallsBackWithoutChangingSavedIntentAndBackendsHaveIndependentLedgers(){
        val p=policy(false).put("workshopOnly",true).put("seed","rear-profile:rear")
            .put("workshopExtensionIds",JSONArray(ids))
        val builtins=listOf("classic","monet")
        for(backend in listOf("shizuku","lsp","theme")){
            val scoped=JSONObject(p.toString()).put("seed",WorkshopRearAutomation.selectionSeed(p,backend))
                .put("modes",JSONArray(WorkshopRearAutomation.selectionModes(p,builtins,ids)))
            val drawn=(1..ids.size).map{RearRandomVisualizer.select(scoped,"synthetic-$it","classic")}
            assertEquals(ids.toSet(),drawn.toSet());assertEquals(ids.size,drawn.distinct().size)
            assertEquals(drawn.last(),RearRandomVisualizer.select(scoped,"synthetic-${ids.size}","monet"))
        }
        assertEquals(3,listOf("lsp","shizuku","theme").map{WorkshopRearAutomation.selectionSeed(p,it)}.distinct().size)
        assertEquals(builtins,WorkshopRearAutomation.selectionModes(p,builtins,emptyList()))
        assertEquals("monet",WorkshopRearAutomation.builtinFallback(builtins,"monet"))
        assertEquals("classic",WorkshopRearAutomation.builtinFallback(builtins,"invalid"))
        assertTrue(p.optBoolean("workshopOnly"));assertEquals(ids.size,p.getJSONArray("workshopExtensionIds").length())
    }
    private fun director(mode:String, configured:Boolean=true, installed:Boolean=true)=JSONObject()
        .put("installed",installed).put("screens",JSONObject().put("rear",JSONObject().put("mode",mode).put("configured",configured)))
    @Test fun coldDirectorSnapshotDoesNotOwnOrSettleARealPaidUsersManualStage(){
        // StageProRuntime starts with an empty published snapshot, even after paid rights hydrate.
        val loading=WorkshopRearAutomation.directorOwnsRear(true,JSONObject())
        assertNull(loading)
        assertFalse(WorkshopRearAutomation.canSettleRearChoice(true,loading))
        val fixed=WorkshopRearAutomation.directorOwnsRear(true,director("fixed"))
        assertEquals(false,fixed)
        assertTrue(WorkshopRearAutomation.canSettleRearChoice(true,fixed))
    }
    @Test fun onlyExplicitInstalledConfiguredSmartOrRandomDirectorOwnsRear(){
        for(mode in listOf("smart","random")) {
            assertEquals(true,WorkshopRearAutomation.directorOwnsRear(true,director(mode)))
            assertFalse(WorkshopRearAutomation.canSettleRearChoice(true,WorkshopRearAutomation.directorOwnsRear(true,director(mode))))
            assertEquals(false,WorkshopRearAutomation.directorOwnsRear(true,director(mode,configured=false)))
            assertEquals(false,WorkshopRearAutomation.directorOwnsRear(true,director(mode,installed=false)))
            assertEquals(false,WorkshopRearAutomation.directorOwnsRear(false,director(mode)))
        }
        assertNull(WorkshopRearAutomation.directorOwnsRear(true,JSONObject().put("screens",JSONObject())))
    }
    @Test fun registryHydratingCannotSettleRandomEvenWithKnownFixedDirector(){
        assertFalse(WorkshopRearAutomation.canSettleRearChoice(false,false))
        assertFalse(WorkshopRearAutomation.canSettleRearChoice(false,null))
        assertFalse(WorkshopRearAutomation.canSettleRearChoice(false,true))
        assertTrue(WorkshopRearAutomation.canSettleRearChoice(true,false))
    }
}
