package io.github.huleixin.tingyu.chrome

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

// android/app/src/test/java/io/github/huleixin/tingyu/chrome/StageSettingsHandoffTest.kt
class StageSettingsHandoffTest {
    private fun page(section:String)=NativePage.parse(JSONObject("""{
        "id":"settings","session":"settings-live","enabled":true,"viewportWidth":393,"width":393,"height":852,
        "model":{"key":"settings:document:options:$section:true:false","sections":[],"document":{"paints":[],"controls":[]}}
    }"""))

    @Test fun onlyTheRequestedReadyDocumentCanReplaceTheStage() {
        for(section in listOf("playback","appearance")) {
            val shell=JSONObject().put("pageTarget","settings:document:options:$section:").put("navigation","nav:2")
            val handoff=StageSettingsHandoff(shell,null)
            val ready=page(section)
            assertTrue(handoff.accepts(ready,"nav:2"))
            assertFalse(handoff.accepts(ready,"nav:1"))
            assertFalse(handoff.accepts(ready.copy(enabled=false),"nav:2"))
            assertFalse(handoff.accepts(ready.copy(document=null),"nav:2"))
            assertFalse(handoff.accepts(ready.copy(key="settings:loading:$section"),"nav:2"))
            assertFalse(handoff.accepts(page("other"),"nav:2"))
        }
    }

    @Test fun aReturnOrNewNavigationInvalidatesTheOldTimeout() {
        val fence=NativeRouteFence()
        val opening=fence.request(7,1)!!
        val returning=fence.request(7,2)!!
        assertFalse(fence.current(opening))
        assertTrue(fence.current(returning))
        assertNull(fence.request(7,1))
        fence.close()
        assertFalse(fence.current(returning))
    }

    @Test fun temporaryStageVisitUsesTheSameHandoffWithoutChangingThePreference() {
        for(presentation in listOf("stage","minimal")) {
            val shell=JSONObject().put("playerPresentation",presentation).put("stageVisible",true)
            assertTrue(shellStageVisible(shell))
            assertTrue(needsStageSettingsHandoff("stage",shellStageVisible(shell),"settings",false))
            assertEquals(presentation,shell.getString("playerPresentation"))
        }
        assertFalse(shellStageVisible(JSONObject().put("playerPresentation","minimal")))
        assertFalse(needsStageSettingsHandoff("stage",false,"settings",false))
        assertTrue(needsStageSettingsHandoff("settings",false,"settings",true))
        assertFalse(needsStageSettingsHandoff("stage",true,"home",false))
    }

    @Test fun readyModelDoesNotAcknowledgeUntilTheMatchingPageHasDrawn() {
        var replies=0
        val posted=mutableListOf<()->Unit>()
        val handoff=StageSettingsHandoff(JSONObject().put("pageTarget","settings:document:options:appearance:").put("navigation","n2"),{replies++})
        val current=page("appearance")
        assertTrue(handoff.accepts(current,"n2"))
        assertEquals(0,replies)
        handoff.pageDrawn(page("playback"),current,"n2",posted::add)
        handoff.pageDrawn(current,current,"n1",posted::add)
        handoff.pageDrawn(current.copy(session="old-session"),current,"n2",posted::add)
        handoff.pageDrawn(current.copy(revision=current.revision-1),current,"n2",posted::add)
        assertTrue(posted.isEmpty())
        handoff.pageDrawn(current,current,"n2",posted::add)
        handoff.pageDrawn(current,current,"n2",posted::add)
        assertEquals(0,replies)
        assertEquals(1,posted.size)
        posted.single().invoke()
        assertEquals(1,replies)
        handoff.complete()
        assertEquals(1,replies)
    }

    @Test fun cancelledDrawCannotAcknowledgeTwiceAndFallbackWaitsForItsDraw() {
        var replies=0
        val posted=mutableListOf<()->Unit>()
        val handoff=StageSettingsHandoff(JSONObject(),{replies++})
        handoff.afterDraw(posted::add)
        assertEquals(0,replies)
        handoff.cancel()
        posted.single().invoke()
        assertEquals(1,replies)
    }

    @Test fun aShellOnlyRevisionKeepsTheWaitingModelAndAcknowledgesTheLatestDraw() {
        fun packet(nav:String, revision:Int) = JSONObject().put("route","settings")
            .put("pageTarget","settings:document:options:appearance:").put("navigation",nav).put("revision",revision)
        val replies=mutableListOf<Int>()
        val posted=mutableListOf<()->Unit>()
        val handoff=StageSettingsHandoff(packet("nav:2",1),{replies.add(1)})
        assertFalse(handoff.updateWaitingRoute(packet("nav:3",2),{replies.add(2)}))
        assertTrue(handoff.updateWaitingRoute(packet("nav:2",3),{replies.add(3)}))
        assertEquals(listOf(1),replies)
        assertEquals(3,handoff.shell.getInt("revision"))
        val appearance=page("appearance")
        handoff.pageDrawn(appearance,appearance,"nav:2",posted::add)
        posted.single().invoke()
        assertEquals(listOf(1,3),replies)
    }

    @Test fun drawPendingShellRevisionReusesTheAcceptedModelAndRejectsTheOldPostedDraw() {
        fun packet(revision:Int)=JSONObject().put("route","settings")
            .put("pageTarget","settings:document:options:appearance:").put("navigation","nav:2")
            .put("revision",revision).put("performanceTrace",true)
        var now=1_000_000L
        val replies=mutableListOf<Pair<Int,ShellCommitAck>>()
        val posted=mutableListOf<()->Unit>()
        val handoff=StageSettingsHandoff(packet(1),{replies+=1 to it},{true},{now})
        now+=20_000_000L
        handoff.applyHost { now+=5_000_000L }
        val appearance=page("appearance")
        now+=40_000_000L
        handoff.pageDrawn(appearance,appearance,"nav:2",posted::add)
        assertTrue(handoff.updateDrawRoute(packet(2),{replies+=2 to it}))
        assertEquals(listOf(1),replies.map{it.first})
        assertTrue(replies.single().second.superseded)
        assertFalse(replies.single().second.committed)
        handoff.applyHost { now+=2_000_000L }
        posted.first().invoke()
        assertFalse(handoff.finished)
        assertEquals(1,replies.size)
        now+=8_000_000L
        handoff.pageDrawn(appearance,appearance,"nav:2",posted::add)
        posted.last().invoke()
        assertTrue(handoff.finished)
        val ack=replies.last().second
        assertEquals(2,replies.last().first)
        assertTrue(ack.committed)
        assertEquals("settings-drawn",ack.commitReason)
        assertEquals(0.0,ack.modelWaitMs!!,0.0)
        assertEquals(2.0,ack.hostWorkMs!!,0.0)
        assertEquals(8.0,ack.drawWaitMs!!,0.0)
    }

    @Test fun targetModelAndDrawWaitingAreNotReportedAsHostExecution() {
        var now=1_000_000L
        val replies=mutableListOf<ShellCommitAck>()
        val posted=mutableListOf<()->Unit>()
        val shell=JSONObject().put("route","settings").put("navigation","n")
            .put("pageTarget","settings:document:options:appearance:").put("performanceTrace",true)
        val handoff=StageSettingsHandoff(shell,replies::add,{true},{now})
        now+=70_000_000L
        handoff.applyHost { now+=3_000_000L }
        now+=48_000_000L
        val appearance=page("appearance")
        handoff.pageDrawn(appearance,appearance,"n",posted::add)
        now+=5_000_000L // acknowledgement queue wait isn't synchronous host work
        posted.single().invoke()
        val ack=replies.single()
        assertEquals(70.0,ack.modelWaitMs!!,0.0)
        assertEquals(3.0,ack.hostWorkMs!!,0.0)
        assertEquals(48.0,ack.drawWaitMs!!,0.0)
    }

}
