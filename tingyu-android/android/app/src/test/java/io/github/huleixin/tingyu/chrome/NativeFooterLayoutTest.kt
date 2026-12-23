package io.github.huleixin.tingyu.chrome

import org.junit.Assert.*
import org.junit.Test

// android/app/src/test/java/io/github/huleixin/tingyu/chrome/NativeFooterLayoutTest.kt
class NativeFooterLayoutTest {
    @Test fun browsingSheetsKeepTheSameFooterTargetsAsTheirPage() {
        for (route in listOf("home", "search", "collection")) {
            for (width in listOf(393f, 1000f)) {
                for (id in listOf("nav", "mini")) {
                    val detail = route == "collection"
                    val base = NativeFooterLayout.targetVisible(id, route, detail = detail, width = width)
                    val blocked = NativeFooterLayout.webOverlayBlocksFooter(route, webOverlay = true, webSheetOverlay = true)
                    assertEquals(base, NativeFooterLayout.targetVisible(id, route, detail = detail, width = width, webOverlay = blocked))
                }
            }
        }
        assertTrue(NativeFooterLayout.webOverlayBlocksFooter("home", webOverlay = true, webSheetOverlay = false))
        assertTrue(NativeFooterLayout.webOverlayBlocksFooter("stage", webOverlay = true, webSheetOverlay = true))
    }

    @Test fun playerHandoffCannotKeepAnEmptySettingsPlayerBandAlive() {
        for (phase in FooterPresencePhase.entries) {
            assertFalse(NativeFooterLayout.handoffPending(false, phase))
        }
        assertTrue(NativeFooterLayout.handoffPending(true, FooterPresencePhase.HIDDEN))
        assertTrue(NativeFooterLayout.handoffPending(true, FooterPresencePhase.MOVING))
        assertFalse(NativeFooterLayout.handoffPending(true, FooterPresencePhase.SETTLED))
    }

    @Test fun playerCollapseHandoffReleasesBeforeSettingsNavOnlyLayout() {
        var held = true
        val homeTarget = NativeFooterLayout.targetVisible("mini", "home")
        assertTrue(NativeFooterLayout.handoffPending(homeTarget, FooterPresencePhase.MOVING))
        held = held && NativeFooterLayout.handoffPending(homeTarget, FooterPresencePhase.SETTLED)
        assertFalse(held)
        // Settings must collapse the same dock to navigation + safe inset, with no mini slot.
        val miniTarget = NativeFooterLayout.targetVisible("mini", "settings", settingsRoot = true)
        val navTarget = NativeFooterLayout.targetVisible("nav", "settings", settingsRoot = true)
        assertFalse(miniTarget)
        assertTrue(navTarget)
        for (phase in FooterPresencePhase.entries) {
            assertFalse(NativeFooterLayout.handoffPending(miniTarget, phase))
        }
        val dock = GuiyuDockLayout.panelRect(393f, 852f, 24f, if (miniTarget) 1f else 0f, if (navTarget) 1f else 0f)
        assertEquals(GuiyuDockLayout.CollapsedHeightDp + 24f, dock.height, .001f)
        assertEquals(852f, dock.top + dock.height, .001f)
        assertEquals(dock.height + 12f, nativePageBottomClearance(0f, 852f, listOf(dock.top), 12f), .001f)
    }

    @Test fun fullStageUnmountsLiveAndRetainedMiniOutsideMotionHandoffs() {
        assertFalse(NativeFooterLayout.miniMountAllowed("stage", true, false, false, false))
        assertTrue(NativeFooterLayout.miniMountAllowed("stage", true, false, true, false))
        assertFalse(NativeFooterLayout.miniMountAllowed("stage", true, true, false, false))
        assertTrue(NativeFooterLayout.miniMountAllowed("stage", true, true, false, true))
        assertTrue(NativeFooterLayout.miniMountAllowed("stage", false, false, false, false))
        assertTrue(NativeFooterLayout.miniMountAllowed("home", false, false, false, false))
    }

    @Test fun verticalRailDoesNotConsumeThePageBottomViewport(){
        val tops=listOf("nav","mini").filter{NativeFooterLayout.bottomBar(it,1280f)}.map{NativeFooterLayout.rect(it,1280f,854f,24f,0f,false).top}
        assertEquals(88f,nativePageBottomClearance(0f,854f,tops,12f),.1f)
        assertTrue(NativeFooterLayout.bottomBar("nav",393f))
    }
    @Test fun padRailRemainsVisibleDuringImeWithoutShowingMiniOrPhoneFooter(){
        assertTrue(NativeFooterLayout.targetVisible("nav","search",width=1280f,imeHidden=true))
        assertTrue(NativeFooterLayout.targetVisible("nav","search",width=840f,imeHidden=true))
        assertFalse(NativeFooterLayout.targetVisible("nav","search",width=839f,imeHidden=true))
        assertFalse(NativeFooterLayout.targetVisible("mini","search",width=1280f,imeHidden=true))
        assertFalse(NativeFooterLayout.imeHides("nav",1280f,true))
        assertTrue(NativeFooterLayout.imeHides("mini",1280f,true))
    }
    @Test fun playlistFooterSurvivesStageAndSettingsShellsUntilBrowsingResumes(){
        val source=NativeFooterRoute().follow("collection",true,"collection:playlist:123")
        val stage=source.follow("stage",false,"stage")
        val settings=stage.follow("settings",false,"settings:document:options:playback:")
        val returned=settings.follow("stage",false,"stage")
        assertEquals(source,returned)
        for(width in listOf(393f,1000f)){
            assertEquals(width>=840f,NativeFooterLayout.targetVisible("nav","stage",returned.route,
                stageExiting=true,detail=returned.detail,width=width,artist=returned.artist))
            assertTrue(NativeFooterLayout.targetVisible("mini","stage",returned.route,
                stageExiting=true,detail=returned.detail,width=width,artist=returned.artist))
            assertEquals(NativeFooterLayout.rect("mini",width,852f,30f,22f,true),
                NativeFooterLayout.rect("mini",width,852f,30f,22f,returned.detail))
        }
        assertEquals(NativeFooterRoute(),returned.follow("home",false,"home:recommend"))
        val artist=returned.follow("collection",false,"collection:artist:456").follow("stage",false,"stage")
        assertFalse(NativeFooterLayout.targetVisible("mini","stage",artist.route,
            stageExiting=true,detail=artist.detail,artist=artist.artist))
    }

    @Test fun openingPlayerSettingsNeverRevealsTheHiddenMiniDuringItsExit(){
        for(presence in listOf(1f,.75f,.5f,.01f,0f)){
            assertEquals(0f,NativeFooterLayout.miniPresenceAlpha("settings",presence,true),0f)
            assertEquals(presence,NativeFooterLayout.miniPresenceAlpha("settings",presence,false),0f)
            assertEquals(presence,NativeFooterLayout.miniPresenceAlpha("collection",presence,true),0f)
        }
    }

    @Test fun artistDetailHidesBothNativeFootersAndHomeRestoresThem(){
        for(width in listOf(393f,1000f))for(id in listOf("mini","nav")){
            assertFalse(NativeFooterLayout.visible(id,"collection",false,width,artist=true))
            assertTrue(NativeFooterLayout.visible(id,"home",false,width,artist=true))
        }
        assertTrue(NativeFooterLayout.visible("mini","collection",false,393f))
    }

    /**
     * 一级页面底部行为统一（2026-11-09）。
     *
     * 推荐 / 资料库 / 搜索 → 导航 + 迷你条；设置主页 → 只有导航；歌单详情 → 只有迷你条；
     * 舞台 / web / 设置二级页（settingsRoot=false）→ 都没有。
     * 设置页层级由壳层状态显式下发，NativeFooterLayout 再用 pageTarget 做根页校验。
     */
    @Test fun oneLevelPagesFollowTheSameFooterMatrix(){
        val w=393f
        for(route in listOf("home","collection","search")){
            assertTrue("$route nav",NativeFooterLayout.visible("nav",route,false,w))
            assertTrue("$route mini",NativeFooterLayout.visible("mini",route,false,w))
        }
        // 设置主页：导航保留，迷你条退出。
        assertTrue(NativeFooterLayout.visible("nav","settings",false,w))
        assertFalse(NativeFooterLayout.visible("mini","settings",false,w))
        assertFalse(NativeFooterLayout.visible("nav","settings",false,w,settingsRoot=false))
        // 歌单详情（手机）：导航收起、迷你条上提保留；宽屏保留侧边导航。
        assertFalse(NativeFooterLayout.visible("nav","collection",true,393f))
        assertTrue(NativeFooterLayout.visible("mini","collection",true,393f))
        assertTrue(NativeFooterLayout.visible("nav","collection",true,1000f))
        // 舞台 / 网页：一级导航和迷你条都不显示。
        for(route in listOf("stage","web")){
            assertFalse("$route nav",NativeFooterLayout.visible("nav",route,false,w))
            assertFalse("$route mini",NativeFooterLayout.visible("mini",route,false,w))
        }
        // 舞台控制条只在舞台。
        assertTrue(NativeFooterLayout.visible("stage","stage",false,w))
        assertFalse(NativeFooterLayout.visible("stage","search",false,w))
    }
    @Test fun settingsNavigationOnlyBelongsToTheOptionsIndex(){
        assertTrue(NativeFooterLayout.settingsRoot("settings","settings:index",true))
        assertFalse(NativeFooterLayout.settingsRoot("settings","settings:index",false))
        assertFalse(NativeFooterLayout.settingsRoot("settings","settings:rear:control",true))
        assertFalse(NativeFooterLayout.settingsRoot("settings","settings:document:help:about",true))
        assertFalse(NativeFooterLayout.settingsRoot("home","settings:index",true))
        assertFalse(NativeFooterLayout.visible("nav","settings",false,393f,settingsRoot=false))
        assertFalse(NativeFooterLayout.visible("mini","settings",false,393f,settingsRoot=false))
        assertEquals(220,NativeFooterLayout.SettingsDepthExitMs)
        assertEquals(14f,NativeFooterLayout.SettingsDepthOffsetDp,0f)
    }

    @Test fun settingsFooterAndSelectionStayWithOutgoingPageUntilItsTargetIsPresented(){
        val outgoing = NativeFooterLayout.pendingSettingsTab("home:recommend", "settings", true)
        assertEquals(0,outgoing)
        assertTrue(NativeFooterLayout.targetVisible("nav","home",settingsRoot=true))
        assertTrue(NativeFooterLayout.targetVisible("mini","home",settingsRoot=true))
        assertFalse(NativeFooterLayout.targetVisible("nav","settings",settingsRoot=false))
        assertEquals(0,NativeFooterLayout.navSelection("home","home",0,0))

        val incoming = NativeFooterLayout.pendingSettingsTab("settings:index", "settings", true)
        assertEquals(null,incoming)
        assertTrue(NativeFooterLayout.targetVisible("nav","settings",settingsRoot=true))
        assertFalse(NativeFooterLayout.targetVisible("mini","settings",settingsRoot=true))
        assertEquals(3,NativeFooterLayout.navSelection("settings","home",3,0))

        val returning = NativeFooterLayout.pendingSettingsTab("settings:index", "home", false)
        assertEquals(3,returning)
        assertEquals(2,NativeFooterLayout.pendingSettingsTab("search:qq","settings",true))
        assertEquals(1,NativeFooterLayout.pendingSettingsTab("library:local","settings",true))
        assertEquals(2,NativeFooterLayout.pendingSettingsTab("search:qq","settings",true))
        assertEquals(null,NativeFooterLayout.pendingSettingsTab("settings:document:audio","home",false))
    }
    @Test fun stageGeometryIsIndependentOfHiddenHtmlAnimationPoses(){
        val stage=NativeFooterLayout.rect("stage",393f,852f,30f,22f,false)
        // 紧凑一体胶囊：96dp 高（原 136dp），左右 10dp 与迷你播放器同一条安全边距。
        assertEquals(96f,stage.height,0f);assertEquals(32f,852f-stage.top-stage.height,0f)
        assertEquals(10f,stage.left,0f)
        assertEquals(393f-20f,stage.width,0f)
        assertEquals(stage,NativeFooterLayout.rect("stage",393f,852f,30f,22f,true))
    }
    @Test fun landscapeStageControlsStayCenteredAndClearOfTheBottomInset(){
        for(width in listOf(780f,844f,1024f)){
            val stage=NativeFooterLayout.rect("stage",width,390f,24f,22f,false)
            assertEquals(430f,stage.width,0f)
            assertEquals(width/2f,stage.left+stage.width/2f,0f)
            assertEquals(96f,stage.height,0f)
            assertEquals(32f,390f-stage.top-stage.height,0f)
            assertTrue(stage.top>24f+48f)
        }
    }
    @Test fun returningWithoutChangingSongRestoresTheHomeNavigationAndMiniPosition(){
        val home=NativeFooterLayout.rect("mini",393f,852f,30f,22f,false)
        val detail=NativeFooterLayout.rect("mini",393f,852f,30f,22f,true)
        assertEquals(59.5f,detail.top-home.top,0f)
        assertFalse(NativeFooterLayout.visible("nav","collection",true,393f))
        assertTrue(NativeFooterLayout.visible("nav","home",false,393f))
        assertFalse(NativeFooterLayout.visible("mini","stage",false,393f))
        assertEquals(home,NativeFooterLayout.rect("mini",393f,852f,30f,22f,false))
        assertEquals(22f,852f-detail.top-detail.height,0f)
    }
    @Test fun tabletPlaylistKeepsItsNavigationRail(){
        assertTrue(NativeFooterLayout.visible("nav","collection",true,1000f))
        assertEquals(80f,NativeFooterLayout.rect("nav",1000f,700f,30f,22f,true).width,0f)
    }
    @Test fun stageAndItsSettingsUseOneFadeWithoutChangingApprovedTabMotion(){
        assertEquals(NativeMotionKind.STAGE,NativeMotionPolicy.kind("settings:document:visualizer","stage",true,false))
        assertEquals(NativeMotionKind.STAGE,NativeMotionPolicy.kind("stage","settings:document:playback",false,false))
        assertEquals(NativeMotionKind.TAB,NativeMotionPolicy.kind("home:one","library:two",false,false))
    }
    @Test fun repeatedStageBackFinishesOneAnimationThenResolvesAllCallers(){
        val exit=NativeStageExit();var calls=0
        exit.begin(null){calls++};exit.begin(null){calls++};assertEquals(0,calls);assertTrue(exit.active)
        exit.finish();assertEquals(2,calls);exit.begin(null){calls++};assertEquals(3,calls)
        exit.clear();assertFalse(exit.active)
        exit.begin(null){calls++};assertTrue(exit.active);exit.finish();assertEquals(4,calls)
    }
    @Test fun targetVisibleCoordinatesFooterPresenceDuringStageEnterCollapseAndDetailRoutes(){
        // Entering stage from home hides nav immediately while keeping mini bound to the returning route.
        assertFalse(NativeFooterLayout.targetVisible("nav","home","home",pendingStageEntry=true))
        assertFalse(NativeFooterLayout.targetVisible("nav","stage","home",stageExiting=false))
        assertTrue(NativeFooterLayout.targetVisible("mini","stage","home",stageExiting=false))
        // Collapsing stage back to home restores nav during the exit animation; collapsing to playlist keeps nav hidden.
        assertTrue(NativeFooterLayout.targetVisible("nav","stage","home",stageExiting=true))
        assertFalse(NativeFooterLayout.targetVisible("nav","stage","collection",stageExiting=true,detail=true,width=393f))
        assertTrue(NativeFooterLayout.targetVisible("mini","stage","collection",stageExiting=true,detail=true,width=393f))
        // Artist and settings subview hide target visibility cleanly.
        assertFalse(NativeFooterLayout.targetVisible("nav","collection","collection",artist=true))
        assertFalse(NativeFooterLayout.targetVisible("mini","collection","collection",artist=true))
        assertFalse(NativeFooterLayout.targetVisible("nav","settings","settings",settingsRoot=false))
        assertFalse(NativeFooterLayout.targetVisible("mini","settings","settings",settingsRoot=true))
    }

    @Test fun navSelectionPreservesSearchTabAcrossFullPlayerStageAndSettingsRoundTrip() {
        // 1. 先访问资料库 (selectedTab = 1)
        var footer = NativeFooterRoute().follow("home", false, "library:main")
        var primaryTab = NativeFooterLayout.nextPrimaryTab("home", 1, 0)
        assertEquals(1, primaryTab)
        assertEquals(1, NativeFooterLayout.navSelection("home", footer.route, primaryTab, 1))

        // 2. 切换到搜索页 (destination = "search", selectedTab 仍记着 1)
        footer = footer.follow("search", false, "")
        primaryTab = NativeFooterLayout.nextPrimaryTab("search", 1, primaryTab)
        assertEquals(2, primaryTab)
        assertEquals(2, NativeFooterLayout.navSelection("search", footer.route, primaryTab, 1))

        // 3. 在搜索页点击底部迷你播放器打开完整播放器 (destination = "stage")
        footer = footer.follow("stage", false, "")
        primaryTab = NativeFooterLayout.nextPrimaryTab("stage", 1, primaryTab)
        assertEquals("search", footer.route)
        assertEquals(2, primaryTab)
        assertEquals(
            "进入播放器及收起动画期间严禁回退到资料库(1)",
            2,
            NativeFooterLayout.navSelection("stage", footer.route, primaryTab, 1),
        )

        // 4. 在完整播放器内打开播放设置再退回播放器，最终收起返回搜索页
        footer = footer.follow("settings", false, "settings:document:options:playback:")
        val settingsTab = NativeFooterLayout.nextPrimaryTab("settings", 1, primaryTab)
        assertEquals(3, NativeFooterLayout.navSelection("settings", footer.route, settingsTab, 1))

        footer = footer.follow("stage", false, "")
        val backToStageTab = NativeFooterLayout.nextPrimaryTab("stage", 1, settingsTab)
        assertEquals(2, NativeFooterLayout.navSelection("stage", footer.route, backToStageTab, 1))

        footer = footer.follow("search", false, "")
        primaryTab = NativeFooterLayout.nextPrimaryTab("search", 1, backToStageTab)
        assertEquals(2, NativeFooterLayout.navSelection("search", footer.route, primaryTab, 1))
    }

    @Test fun navSelectionPreservesSearchContextThroughSearchPlaylistDetailAndGenuineTabSwitches() {
        var primaryTab = NativeFooterLayout.nextPrimaryTab("search", 1, 1)
        var footer = NativeFooterRoute().follow("search", false, "")
        // 从搜索结果点进歌单详情 -> 打开播放器 -> 返回
        footer = footer.follow("collection", true, "collection:playlist:99")
        primaryTab = NativeFooterLayout.nextPrimaryTab("collection", 1, primaryTab)
        assertEquals(2, NativeFooterLayout.navSelection("collection", footer.route, primaryTab, 1))
        footer = footer.follow("stage", false, "")
        primaryTab = NativeFooterLayout.nextPrimaryTab("stage", 1, primaryTab)
        assertEquals(2, NativeFooterLayout.navSelection("stage", footer.route, primaryTab, 1))

        // 真正点击底部一级导航切回推荐(0)与资料库(1)时立即切换选中态
        primaryTab = NativeFooterLayout.nextPrimaryTab("home", 0, primaryTab)
        footer = footer.follow("home", false, "")
        assertEquals(0, NativeFooterLayout.navSelection("home", footer.route, primaryTab, 0))
        primaryTab = NativeFooterLayout.nextPrimaryTab("home", 1, primaryTab)
        assertEquals(1, NativeFooterLayout.navSelection("home", footer.route, primaryTab, 1))
    }

    @Test fun islandUsesOneAnchorForBothStatesAndAvoidsSystemBars() {
        for (bottom in listOf(0f, 20f, 24f, 44f, 48f)) {
            fun rect(id:String, detail:Boolean=false) = chromeFooterRect(id,375f,817f,24f,bottom,3.25f,detail=detail)
            val nav = rect("nav")
            val mini = rect("mini")
            val detail = rect("mini",true)
            assertEquals(325f,nav.width,0f)
            assertEquals(25f,nav.left,0f)
            assertEquals(53.5f,nav.height,0f)
            assertEquals(46f,mini.height,0f)
            assertEquals(nav.left,mini.left,0f)
            assertEquals(nav.width,mini.width,0f)
            assertEquals(if(bottom>=44f) bottom+8f else 22f,817f-nav.top-nav.height,0f)
            assertEquals(nav.top+nav.height,detail.top+detail.height,0f)
            assertEquals(6f,nav.top-mini.top-mini.height,0f)
            fun clearance(tops:List<Float>)=nativePageBottomClearance(0f,817f,tops,12f)
            assertEquals(52f,clearance(listOf(nav.top,mini.top))-clearance(listOf(nav.top)),0f)
        }
        assertEquals(56f,chromeFooterRect("nav",780f,390f,0f,0f,2f,sideInsetDp=48f).left,0f)
    }

    @Test fun pendingMiniKeepsOnlyTheVisibleSourceNavPaintedAndNeverEnablesNavigation() {
        for (route in listOf("home", "collection", "search")) {
            val source = NativeFooterRoute(route)
            assertFalse(NativeFooterLayout.targetVisible("nav", route, pendingStageEntry = true))
            assertTrue(NativeFooterLayout.holdMiniSourceNav(true, "minimal", source, 360f))
            assertFalse(NativeFooterLayout.holdMiniSourceNav(true, "stage", source, 360f))
            assertFalse(NativeFooterLayout.holdMiniSourceNav(false, "minimal", source, 360f))
        }
        for (detail in listOf(NativeFooterRoute("collection", detail = true),
            NativeFooterRoute("collection", artist = true))) {
            assertFalse(NativeFooterLayout.holdMiniSourceNav(true, "minimal", detail, 360f))
        }
    }

    @Test fun islandRequiresAnAcceptedTrackNotAPlaybackClock() {
        for (key in listOf("", "local:1", "local:1", "online:qq:2", "stage:3", " ")) {
            val eligible = NativeFooterLayout.islandMiniEligible(true,key)
            assertEquals(key.isNotBlank(),eligible)
            assertTrue(NativeFooterLayout.islandMiniEligible(false,key))
            assertFalse(eligible && NativeFooterLayout.targetVisible("mini","settings"))
        }
    }

    @Test fun onlySettingsRootTabFollowsPageFade() {
        for (key in listOf("home","library","search")) {
            assertTrue(NativeFooterLayout.settingsTab(key,"settings:index"))
            assertTrue(NativeFooterLayout.settingsTab("settings:index",key))
        }
        for (key in listOf("stage","collection:playlist:a","settings:appearance","settings:index"))
            assertFalse(NativeFooterLayout.settingsTab("settings:index",key))
    }
}
