package io.github.huleixin.tingyu.stagepro

import io.github.huleixin.tingyu.workshop.WorkshopTrackIdentity
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import kotlin.random.Random

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[34])
class WorkshopDirectorDecisionTest {
    private val ids=WorkshopDirector.profiles.keys.toList()
    private val identity=WorkshopTrackIdentity("song","lease","epoch")
    private fun snapshot()=JSONObject().put("configured",true).put("generation",11L)
        .put("supportedTargets",JSONArray(listOf("front","rear")))
        .put("installed",JSONArray(ids.map{JSONObject().put("available",true).put("manifest",JSONObject()
            .put("id",it).put("targets",JSONArray(listOf("front","rear")))
            .put("visual",JSONObject().put("styles",JSONArray(listOf("lyrical","atmospheric")))))}))
    @Test fun verifiedDefaultCandidatesAndExplicitCustomPoolNeverMixImplicitly(){
        val value=snapshot()
        assertEquals(ids,WorkshopDirector.projectCandidates(value,"rear",null,identity)?.ids)
        assertEquals(emptyList<String>(),WorkshopDirector.projectCandidates(value,"rear",emptySet(),identity)?.ids)
        assertEquals(listOf(ids[2]),WorkshopDirector.projectCandidates(value,"rear",setOf(ids[2]),identity)?.ids)
        value.getJSONArray("installed").getJSONObject(0).put("available",false)
        value.getJSONArray("installed").getJSONObject(1).getJSONObject("manifest").put("targets",JSONArray(listOf("front")))
        assertEquals(ids.drop(2),WorkshopDirector.projectCandidates(value,"rear",null,identity)?.ids)
        assertEquals(ids.drop(1),WorkshopDirector.projectCandidates(value,"front",null,identity)?.ids)
    }
    @Test fun exactManualOverrideSuppressesOnlyItsOwnTrackAndScreen(){
        val value=snapshot().put("manualOverrides",JSONObject().put("front",JSONObject().put("songKey",identity.songKey)
            .put("sessionId",identity.sessionId).put("epoch",identity.epoch)))
        assertNull(WorkshopDirector.projectCandidates(value,"front",null,identity))
        assertEquals(ids,WorkshopDirector.projectCandidates(value,"rear",null,identity)?.ids)
        assertEquals(ids,WorkshopDirector.projectCandidates(value,"front",null,identity.copy(epoch="next"))?.ids)
    }
    @Test fun sameNativeShuffleVisitsEveryActualCandidateWithoutRepeatingRound(){
        val candidates=ids+listOf("classic","fume")
        val front=StageProDecision.Shuffle(Random(10));val rear=StageProDecision.Shuffle(Random(20))
        val one=List(candidates.size){front.next(candidates)!!}
        val two=List(candidates.size){rear.next(candidates)!!}
        assertEquals(candidates.toSet(),one.toSet());assertEquals(candidates.toSet(),two.toSet());assertNotEquals(one,two)
        assertNotEquals(one.last(),front.next(candidates));assertNotEquals(two.last(),rear.next(candidates))
    }
    @Test fun existingSmartScorerUsesAuditedExtensionDimensionsWithoutBuiltinEnumMutation(){
        val profile=WorkshopDirector.projectCandidates(snapshot(),"front",null,identity)!!
        assertEquals(8,profile.ids.size)
        val choice=StageProDecision.choose("original-song#front","atmosphere",profile.ids,profile.tags,
            StageProDecision.Features(null,null,"ambient",source="metadata"),"classic",emptyList(),
            extensionProfiles=WorkshopDirector.profiles)
        assertTrue(choice.style in profile.ids)
        assertEquals(profile.ids.size,choice.candidateCount)
        assertTrue(WorkshopDirector.profiles.keys.none{it in StageProStyleProfile.styles})
        val none=StageProDecision.choose("song","balanced",profile.ids,profile.tags,
            StageProDecision.Features(null,null,""),"classic",emptyList())
        assertEquals("classic",none.style) // builtin scorer behavior unchanged without explicit extension profiles
    }
    @Test fun secondBatchCandidatesRespectActualSignedStyleTagsAndIndependentTargets(){
        val names=listOf("ext:tingyu.hz52","ext:tingyu.iron-time","ext:tingyu.word-tide","ext:tingyu.vinyl")
        val tags=mapOf(
            names[0] to listOf("lyrical","atmospheric","rhythmic"),
            names[1] to listOf("dynamic","rhythmic"),
            names[2] to listOf("lyrical","dynamic"),
            names[3] to listOf("calm","minimal","atmospheric"))
        val state=snapshot()
        val installed=state.getJSONArray("installed")
        for(i in 0 until installed.length()){
            val row=installed.getJSONObject(i); val manifest=row.getJSONObject("manifest")
            val id=manifest.getString("id")
            if(id in names){
                manifest.put("visual",JSONObject().put("styles",JSONArray(tags.getValue(id)+listOf("unreviewed-tag"))))
                row.put("availability",JSONObject().put("front",JSONObject().put("canUse",id!=names[1]))
                    .put("rear",JSONObject().put("canUse",id!=names[3])))
            }
        }
        val front=WorkshopDirector.projectCandidates(state,"front",names.toSet(),identity)!!
        val rear=WorkshopDirector.projectCandidates(state,"rear",names.toSet(),identity)!!
        assertEquals(names.filterNot{it==names[1]},front.ids)
        assertEquals(names.filterNot{it==names[3]},rear.ids)
        assertEquals(tags.getValue(names[0]).toSet(),front.tags[names[0]])
        assertEquals(tags.getValue(names[2]).toSet(),rear.tags[names[2]])
        assertFalse(front.ids.contains(names[1]));assertFalse(rear.ids.contains(names[3]))
        assertEquals(names.toSet(),WorkshopDirector.profiles.keys.intersect(names.toSet()))
    }
    @Test fun initialWorkshopChoiceMayRebindOnceBeforePresentationOnly(){
        val first=StageProDecision.Receipt("song","song#7","old",7L)
        val adopted=StageProDecision.Receipt("song","song#8","new",8L)
        fun check(next:StageProDecision.Receipt=adopted,presented:Boolean=false,rebound:Boolean=false,samePlay:Boolean=true,sameMode:Boolean=true,auto:Boolean=true)=
            WorkshopDirector.canRebind(first,next,presented,rebound,samePlay,sameMode,auto)
        assertTrue(check());assertFalse(check(presented=true));assertFalse(check(rebound=true))
        assertFalse(check(samePlay=false));assertFalse(check(sameMode=false));assertFalse(check(auto=false))
        assertFalse(check(adopted.copy(track="other")));assertFalse(check(adopted.copy(epoch="")))
        assertFalse(check(adopted.copy(lease="")));assertFalse(check(adopted.copy(generation=7L)))
    }

    @Test fun canonicalTargetCanUseNeverTreatsGlobalAvailabilityAsRearAuthorization(){
        val state=snapshot();val row=state.getJSONArray("installed").getJSONObject(0)
        row.put("availability",JSONObject().put("front",JSONObject().put("canUse",true))
            .put("rear",JSONObject().put("canUse",false)))
        assertTrue(ids[0] in WorkshopDirector.projectCandidates(state,"front",null,identity)!!.ids)
        assertFalse(ids[0] in WorkshopDirector.projectCandidates(state,"rear",null,identity)!!.ids)
        row.getJSONObject("availability").remove("rear")
        assertFalse(ids[0] in WorkshopDirector.projectCandidates(state,"rear",null,identity)!!.ids)
        // Existing fixtures without the new matrix retain old behavior; target gate remains enforced.
        row.remove("availability")
        assertTrue(ids[0] in WorkshopDirector.projectCandidates(state,"rear",null,identity)!!.ids)
    }

}
