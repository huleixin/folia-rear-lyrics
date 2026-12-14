package io.github.huleixin.tingyu.chrome

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

// android/app/src/test/java/io/github/huleixin/tingyu/chrome/NativePageRetentionTest.kt
class NativePageRetentionTest {
    @Test fun tabPreselectionRejectsRetiredIntentAndLateModelsButAcceptsDataRefresh() {
        val cache = NativePageRetention()
        val home = page("home:discovery:all", id = "home")
        val library = page("library:unified:all", id = "home")
        cache.update(home)
        assertNull(cache.find("home", 1, ""))
        cache.update(library)
        assertEquals(home, cache.find("home", 0, ""))
        assertFalse(currentPrimaryRequest(7, 8))
        assertTrue(currentPrimaryRequest(8, 8))
        assertTrue(currentPrimaryRequest(0, 8))
        assertFalse(cache.updateForRoute(library, "home", 0, "", "now", "now"))
        assertFalse(cache.updateForRoute(home, "home", 0, "", "before", "now"))
        val revised = home.copy(revision = home.revision + 1)
        assertTrue(cache.updateForRoute(revised, "home", 0, "", "now", "now"))
        assertEquals(revised, cache.find("home", 0, ""))
    }

    @Test fun libraryGeometrySurvivesThePlayerWhileRetiredControlsStayBlocked(){
        val frames=NativePageRetention();val library=page("library:qq:playlist",id="home")
        frames.update(library);frames.update(page("collection:qq:one"));frames.update(library.copy(enabled=false))
        val cached=frames.find("home",1,"")!!
        assertEquals(library,cached)
        assertFalse(pageInteractionIsCurrent(library.copy(enabled=false),cached))
        assertNull(frames.find("home",0,""))
    }
    @Test fun rearSubpagesRejectLateIndexAndKeepTheirOwnReturnPresentation(){
        val control=page("settings:rear:control");val advanced=page("settings:rear:advanced");val frames=NativePageRetention()
        assertTrue(frames.updateForRoute(control,"settings",0,control.key,"rear:1","rear:1"))
        assertFalse(frames.updateForRoute(page("settings:index"),"settings",0,control.key,"rear:1","rear:1"))
        assertFalse(frames.updateForRoute(control,"settings",0,advanced.key,"rear:1","rear:2"))
        frames.update(advanced);assertEquals(control,frames.find("settings",0,control.key));assertEquals(advanced,frames.find("settings",0,advanced.key))
        assertTrue(pageBelongsToRoute(page("settings:document:rear-diagnostics"),"settings",0,"settings:document:rear-diagnostics","rear:3","rear:3"))
    }
    private fun page(key:String,id:String=key.substringBefore(":"),enabled:Boolean=true,session:String="old")=NativePage.parse(JSONObject("""{
        "id":"$id","session":"$session","enabled":$enabled,"viewportWidth":393,"width":393,"height":852,
        "model":{"key":"$key","sections":[],"document":${if(key.startsWith("settings:document:"))"{\"paints\":[],\"controls\":[]}"else"null"}}
    }"""))
    @Test fun liveDataRevisionsDoNotDropClicksButRetiredSessionsDo(){
        val shown=page("settings:index")
        assertTrue(pageInteractionIsCurrent(shown.copy(revision=shown.revision+1),shown))
        assertFalse(pageInteractionIsCurrent(shown.copy(session="new-session"),shown))
        assertFalse(pageInteractionIsCurrent(shown.copy(enabled=false),shown))
        assertFalse(pageInteractionIsCurrent(page("settings:other"),shown))
        assertEquals("session-mismatch",pageInteractionRejection(shown.copy(session="new-session"),shown))
        assertEquals("disabled-page",pageInteractionRejection(shown.copy(enabled=false),shown))
        assertEquals("key-mismatch",pageInteractionRejection(page("settings:other"),shown))
    }
    @Test fun disabledAndRemovedAdaptersDoNotEraseTheReturnPresentation(){
        val frames=NativePageRetention();val home=page("home:qq");frames.update(home)
        frames.update(home.copy(enabled=false))
        assertEquals(home,frames.find("home",0,""))
        assertNull(frames.find("home",1,""))
        assertEquals("old",frames.find("home",0,"")?.session)
    }
    @Test fun settingsIndexAndEditorsHaveSeparateReturnIdentities(){
        val frames=NativePageRetention();val index=page("settings:index");val editor=page("settings:document:options:appearance:true:false:false:false:false:false")
        frames.update(index);frames.update(editor)
        assertEquals(index,frames.find("settings",0,"settings:index"))
        assertEquals(editor,frames.find("settings",0,editor.key))
        assertNull(frames.find("settings",0,"settings:document:options:playback:"))
        assertFalse(frames.update(page("settings:loading:playback")))
        assertFalse(frames.update(editor.copy(document=null)))
    }
    @Test fun delayedPacketsCannotReplaceANewerRouteEvenWhenTheSurfaceIdMatches(){
        val editor=page("settings:document:options:appearance:true:false:false:false:false:false")
        assertFalse(pageBelongsToRoute(editor,"settings",0,"settings:index","nav:3","nav:4"))
        assertFalse(pageBelongsToRoute(editor,"settings",0,"settings:index","nav:4","nav:4"))
        assertFalse(pageBelongsToRoute(editor,"stage",0,"","nav:4","nav:4"))
        assertTrue(pageBelongsToRoute(page("settings:document:rear-guide"),"settings",0,"settings:index","nav:4","nav:4"))
        assertTrue(pageBelongsToRoute(editor,"settings",0,"settings:document:options:appearance:","nav:4","nav:4"))
    }
    @Test fun returningToAnotherPlaylistCannotBrieflyReplayTheLastPlaylist(){
        val frames=NativePageRetention();frames.update(page("collection:online:qq:playlist:a"));frames.update(page("collection:online:qq:playlist:b"))
        assertEquals("collection:online:qq:playlist:a",frames.find("collection",0,"collection:online:qq:playlist:a")?.key)
        assertNull(frames.find("collection",0,"collection:online:qq:playlist:c"))
    }
    @Test fun visitedPageHistoryGivesAllReturnPathsTheSameReverseMotion(){
        val motion=NativeRouteMotion()
        assertFalse(motion.visit("home:qq"));assertFalse(motion.visit("stage"));assertFalse(motion.visit("settings:editor"))
        assertTrue(motion.visit("stage"));assertTrue(motion.visit("home:qq"))
        assertFalse(motion.visit("settings:index"));assertFalse(motion.visit("settings:section"));assertFalse(motion.visit("settings:nested"))
        assertTrue(motion.visit("settings:section"));assertTrue(motion.visit("settings:index"));assertTrue(motion.visit("home:qq"))
    }
    @Test fun snapshotsAreBoundedAndClearedWithTheHost(){
        val frames=NativePageRetention(2);frames.update(page("home:a"));frames.update(page("home:b"));frames.update(page("home:c"))
        assertNull(frames.find("home",0,"home:a"));frames.clear();assertNull(frames.find("home",0,""))
    }
    @Test fun anOutgoingHomeMeasurementCannotPoisonReturnGeometry(){
        val frames=NativePageRetention();val home=page("home:qq")
        assertTrue(frames.updateForRoute(home,"home",0,"","nav:1","nav:1"))
        val stale=home.copy(rect=home.rect.copy(top=32f))
        assertFalse(frames.updateForRoute(stale,"stage",0,"","nav:2","nav:2"))
        assertFalse(frames.updateForRoute(stale,"home",0,"","nav:1","nav:3"))
        assertEquals(home.rect,frames.find("home",0,"")?.rect)
    }
}
