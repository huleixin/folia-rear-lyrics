package io.github.huleixin.tingyu.chrome

import android.webkit.WebView
import android.widget.FrameLayout
import androidx.activity.BackEventCompat
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

// SettingsRouteHostTest.kt: exercise the real shell, stale packets and predictive cancellation.
@RunWith(RobolectricTestRunner::class)
@Config(sdk=[34],qualifiers="zh-rCN-w393dp-h852dp-mdpi")
@GraphicsMode(GraphicsMode.Mode.LEGACY)
class SettingsRouteHostTest {
    @get:Rule val ui=createAndroidComposeRule<ComponentActivity>()

    @Test fun continuousSettingsNavigationRejectsOldPagesAndCancelledBackRestoresSource() {
        lateinit var host:ComposeChromeHost
        lateinit var web:WebView
        var revision=0L
        var navigation=""
        var backCalls=0
        val index="settings:index"
        val playback="settings:document:options:playback:destination:queue:editor:false"
        val audio="settings:document:options:playback:destination:audio:editor:false"
        fun route(key:String) {
            navigation="test:${++revision}"
            val shell=JSONObject().put("route","settings").put("navigation",navigation)
                .put("generation",1).put("revision",revision).put("pageTarget",key).put("entryKey",key).put("settingsRoot",key==index)
            host.shell(shell,complete={assertTrue(it.committed);assertEquals("host-applied",it.commitReason)})
            // Same exact revision is a retry, not another route transition.
            host.shell(shell,complete={assertTrue(it.committed);assertEquals("duplicate-committed",it.commitReason)})
        }
        fun packet(key:String,title:String,nav:String=navigation) = PreparedNativePage.parse(JSONObject()
            .put("id","settings").put("session","host-regression").put("generation",1).put("revision",++revision)
            .put("navigation",nav).put("enabled",true).put("width",300).put("height",500).put("top",45)
            .put("viewportWidth",393).put("safeTop",0).put("model",JSONObject().put("key",key).put("title",title)
                .put("sections",org.json.JSONArray()).apply {
                    if(key!=index)put("document",JSONObject().put("flow",JSONObject().put("key",key).put("title",title).put("nodes",org.json.JSONArray())))
                }))
        ui.runOnUiThread {
            web=object:WebView(ui.activity) { override fun onMeasure(w:Int,h:Int) {
                setMeasuredDimension(android.view.View.MeasureSpec.getSize(w),android.view.View.MeasureSpec.getSize(h))
            } }
            val parent=FrameLayout(ui.activity)
            parent.addView(web,FrameLayout.LayoutParams(-1,-1));ui.activity.setContentView(parent)
            parent.measure(android.view.View.MeasureSpec.makeMeasureSpec(393,1073741824),android.view.View.MeasureSpec.makeMeasureSpec(852,1073741824))
            parent.layout(0,0,393,852)
            host=ComposeChromeHost(web,ChromeActionListener{_,_,_,_->})
            host.bootstrap();web.layout(0,0,393,852);host.setSafeInsets(32f,24f)
            host.pageListener=NativePageActionListener { _,_,_,action,_,_ ->
                if(action=="back") { backCalls++;route(index);host.pageUpdate(packet(index,"Settings")){} }
            }
            route(index);host.pageUpdate(packet(index,"Settings")){}
        }
        ui.waitForIdle()
        ui.runOnUiThread { web.right=393;web.bottom=852 }
        try {
            ui.runOnUiThread {
                route(playback)
                val frame=packet(playback,"Playback")
                host.pageUpdate(frame){assertTrue(it.optBoolean("accepted"))}
                host.pageUpdate(frame){assertTrue(it.optBoolean("accepted"));assertEquals("duplicate-committed",it.optString("reason"))}
            }
            ui.mainClock.advanceTimeBy(400);ui.waitForIdle()
            ui.onNodeWithText("Playback").assertIsDisplayed()
            // 同一路由收到增量修订包时内容应原地更新，不重启转场或丢失显示
            ui.runOnUiThread { host.pageUpdate(packet(playback,"Playback Updated")) {} }
            ui.waitForIdle()
            ui.onNodeWithText("Playback Updated").assertIsDisplayed()
            ui.onNodeWithContentDescription("返回").performClick()
            ui.mainClock.advanceTimeBy(400);ui.waitForIdle()
            ui.runOnUiThread {
                route(audio)
                host.pageUpdate(packet(playback,"Playback")) { assertFalse(it.optBoolean("accepted")) }
                host.pageUpdate(packet(audio,"Audio")) { assertTrue(it.optBoolean("accepted")) }
            }
            ui.mainClock.advanceTimeBy(400);ui.waitForIdle()
            ui.onNodeWithText("Playback").assertDoesNotExist()
            val top=ui.onNodeWithText("Audio").fetchSemanticsNode().boundsInRoot.top
            ui.runOnUiThread {
                ui.activity.onBackPressedDispatcher.dispatchOnBackStarted(BackEventCompat(0f,100f,0f,BackEventCompat.EDGE_LEFT))
                ui.activity.onBackPressedDispatcher.dispatchOnBackProgressed(BackEventCompat(100f,100f,.4f,BackEventCompat.EDGE_LEFT))
            }
            ui.waitForIdle()
            ui.runOnUiThread { ui.activity.onBackPressedDispatcher.dispatchOnBackCancelled() }
            ui.mainClock.advanceTimeBy(400);ui.waitForIdle()
            assertEquals(1,backCalls)
            assertEquals(top,ui.onNodeWithText("Audio").fetchSemanticsNode().boundsInRoot.top,.1f)
            ui.runOnUiThread { ui.activity.onBackPressedDispatcher.onBackPressed() }
            ui.mainClock.advanceTimeBy(600);ui.waitForIdle()
            assertEquals(2,backCalls)
            ui.onNodeWithText("Audio").assertDoesNotExist()
            // Interrupt several real layer animations rather than waiting for each page.
            ui.mainClock.autoAdvance=false
            for((destination,title)in listOf(audio to "Interrupted Audio",playback to "Interrupted Playback",audio to "Stable Audio")){
                ui.runOnUiThread{route(destination);host.pageUpdate(packet(destination,title)) {}}
                ui.mainClock.advanceTimeBy(48)
            }
            ui.mainClock.autoAdvance=true
            ui.mainClock.advanceTimeBy(1000);ui.waitForIdle()
            val settled=ui.onNodeWithText("Stable Audio").fetchSemanticsNode().boundsInRoot
            assertTrue("Final title must remain in the visible viewport",settled.left>=0f&&settled.right<=393f)
            ui.onNodeWithText("Interrupted Playback").assertDoesNotExist()
            ui.onNodeWithContentDescription("返回").performClick()
            ui.mainClock.advanceTimeBy(600);ui.waitForIdle()
            assertEquals(3,backCalls)
        } finally { ui.runOnUiThread { host.destroy();web.destroy() } }
    }

    @Test fun secondarySettingsExitSlidesFullViewportAndKeepsFooterCoordinated() {
        lateinit var host:ComposeChromeHost
        lateinit var web:WebView
        var revision=0L
        var navigation=""
        var backDestination="home"
        val home="home:discovery:all:false"
        val search="search:main"
        val discoverySettings="settings:document:discovery"
        val searchSettings="settings:document:search"
        fun route(shellRoute:String,key:String,settingsRoot:Boolean=false) {
            navigation="exit-sync:${++revision}"
            host.shell(JSONObject().put("route",shellRoute).put("navigation",navigation)
                .put("generation",1).put("revision",revision).put("pageTarget",key).put("entryKey",key)
                .put("settingsRoot",settingsRoot).put("guiyuDock",false))
        }
        fun pagePacket(id:String,key:String,title:String,bodyTitle:String=title,nav:String=navigation):PreparedNativePage {
            val row=JSONObject().put("id","row-$id").put("title",bodyTitle).put("subtitle","Sub")
            val model=JSONObject().put("key",key).put("title",title)
                .put("sections",org.json.JSONArray().put(JSONObject()
                    .put("id","sec-$id").put("title","分区-$id").put("layout","rows")
                    .put("items",org.json.JSONArray().put(row))))
            if(id=="settings") {
                model.put("document",JSONObject().put("flow",JSONObject().put("key",key).put("title",title).put("nodes",org.json.JSONArray())))
            }
            return PreparedNativePage.parse(JSONObject()
                .put("id",id).put("session","host-exit").put("generation",1).put("revision",++revision)
                .put("navigation",nav).put("enabled",true).put("width",393).put("height",852).put("top",0)
                .put("viewportWidth",393).put("safeTop",0).put("model",model))
        }
        fun footerPacket(id:String,top:Double,height:Double,title:String=""):PreparedChromeSurface = PreparedChromeSurface.parse(
            JSONObject().put("id",id).put("session","host-exit").put("generation",1).put("revision",++revision)
                .put("left",0).put("top",top).put("width",393).put("height",height).put("alpha",1)
                .put("viewportWidth",393).put("enabled",true).put("data",JSONObject()
                    .put("title",title).put("artist","Artist").put("selected",0).put("playing",false)
                    .put("labels",JSONObject().put("home","首页").put("collection","曲库").put("search","搜索"))))

        ui.runOnUiThread {
            web=object:WebView(ui.activity) { override fun onMeasure(w:Int,h:Int) {
                setMeasuredDimension(android.view.View.MeasureSpec.getSize(w),android.view.View.MeasureSpec.getSize(h))
            } }
            val parent=FrameLayout(ui.activity)
            parent.addView(web,FrameLayout.LayoutParams(-1,-1));ui.activity.setContentView(parent)
            parent.measure(android.view.View.MeasureSpec.makeMeasureSpec(393,1073741824),android.view.View.MeasureSpec.makeMeasureSpec(852,1073741824))
            parent.layout(0,0,393,852)
            host=ComposeChromeHost(web,ChromeActionListener{_,_,_,_->})
            host.bootstrap();web.layout(0,0,393,852);host.setSafeInsets(32f,24f)
            host.update(footerPacket("nav",790.0,62.0)){}
            host.update(footerPacket("mini",726.0,56.0,"MiniPlayerTrack")){}
            host.pageListener=NativePageActionListener { _,_,_,action,_,_ ->
                if(action=="back") {
                    if(navigation.isNotEmpty()&&ui.activity.window!=null) {
                        if(backDestination=="search") {
                            route("search",search)
                            host.pageUpdate(pagePacket("search",search,"搜索页","搜索首页内容")){}
                        } else {
                            route("home",home)
                            host.pageUpdate(pagePacket("home",home,"推荐首页","推荐内容块")){}
                        }
                    }
                }
            }
            route("settings","settings:index",settingsRoot=true)
            host.pageUpdate(pagePacket("settings","settings:index","Settings")){ assertTrue(it.optBoolean("accepted")) }
        }
        ui.waitForIdle()
        ui.runOnUiThread {
            web.right=393;web.bottom=852
            route("home",home)
            host.pageUpdate(pagePacket("home",home,"推荐首页","推荐内容块")){ assertTrue(it.optBoolean("accepted")) }
        }
        ui.mainClock.advanceTimeBy(400);ui.waitForIdle()
        try {
            val settledHomeLeft=ui.onNodeWithText("推荐内容块").fetchSemanticsNode().boundsInRoot.left
            val settledMiniTop=ui.onNodeWithText("MiniPlayerTrack").fetchSemanticsNode().boundsInRoot.top
            val settledNavTop=ui.onNodeWithText("资料库").fetchSemanticsNode().boundsInRoot.top

            // 1. 进入推荐设置：完成后底部导航和迷你播放器应退出，推荐设置满屏就位
            ui.runOnUiThread {
                route("settings",discoverySettings)
                host.pageUpdate(pagePacket("settings",discoverySettings,"推荐设置")){}
            }
            ui.mainClock.advanceTimeBy(400);ui.waitForIdle()
            val settledSettingsLeft=ui.onNodeWithText("推荐设置").fetchSemanticsNode().boundsInRoot.left
            assertTrue("Settled settings title must sit cleanly in top bar ($settledSettingsLeft)",settledSettingsLeft in 40f..120f)
            assertEquals(0,ui.onAllNodesWithText("MiniPlayerTrack").fetchSemanticsNodes().size)

            // 2. 从推荐设置返回推荐首页：按帧推进（Compose Transition 首帧触发重组、第二帧设定 t0，故 48ms 是真实动画第一帧）
            ui.mainClock.autoAdvance=false
            val settledBackLeft=ui.onNodeWithContentDescription("返回").fetchSemanticsNode().boundsInRoot.left
            ui.runOnUiThread { ui.activity.onBackPressedDispatcher.onBackPressed() }
            ui.mainClock.advanceTimeBy(48);ui.waitForIdle()
            val earlyBackLeft=ui.onNodeWithContentDescription("返回").fetchSemanticsNode().boundsInRoot.left
            val earlyShift=earlyBackLeft-settledBackLeft
            // 500ms NavSettleEasing 的第一帧是缓起，不允许瞬间跳 28dp；但必须已经开始移动。
            assertTrue("Settings exit must start moving on its first frame (shift=$earlyShift)",earlyShift>4f && earlyBackLeft<385f)
            // 退出第 48ms 起底栏与迷你条节点都已随首页就位（不延迟挂载、也不竖直弹跳）
            val navEarlyNodes=ui.onAllNodesWithText("资料库").fetchSemanticsNodes()
            val miniEarlyNodes=ui.onAllNodesWithText("MiniPlayerTrack").fetchSemanticsNodes()
            assertTrue("Nav must stay at settled bottom Y at 48ms",
                navEarlyNodes.isNotEmpty() && kotlin.math.abs(navEarlyNodes.first().boundsInRoot.top - settledNavTop) < 1f)
            assertTrue("Mini player must stay at settled bottom Y at 48ms",
                miniEarlyNodes.isNotEmpty() && kotlin.math.abs(miniEarlyNodes.first().boundsInRoot.top - settledMiniTop) < 1f)
            // 同时校验真实宿主上的 settingsRevealClip 必须排在 offset/size 之后，否则会按屏幕顶部 (0..54dp) 裁空整个底栏
            for ((label, node) in listOf("nav" to navEarlyNodes.first(), "mini" to miniEarlyNodes.first())) {
                var cur: androidx.compose.ui.layout.LayoutInfo? = node.layoutInfo
                var verifiedOrder = false
                while (cur != null) {
                    val mods = cur.getModifierInfo().map { it.modifier.javaClass.name }
                    val offIdx = mods.indexOfFirst { it.contains("Offset") }
                    val sizeIdx = mods.indexOfFirst { it.contains("Size") }
                    val clipIdx = mods.indexOfLast { it.contains("DrawWithContent") }
                    if (offIdx >= 0 && sizeIdx > offIdx && clipIdx > sizeIdx) {
                        verifiedOrder = true
                        break
                    }
                    cur = cur.parentInfo
                }
                assertTrue("$label host wrapper must apply settingsRevealClip after offset/size placement", verifiedOrder)
            }

            ui.mainClock.advanceTimeBy(32);ui.waitForIdle() // ~80ms
            val midBackLeft=ui.onNodeWithContentDescription("返回").fetchSemanticsNode().boundsInRoot.left
            val midShift=midBackLeft-settledBackLeft
            assertTrue("Exiting settings page must keep progressing smoothly across screen (shift=$midShift, early=$earlyShift)",
                midShift>earlyShift+40f && midShift>40f && midBackLeft<393f)
            // 底部导航与迷你播放器按滑出设置页的左边缘做视口跟随裁切，并在原稳态高度就位（不再出现提前跳入或结束后突然闪烁）
            val navMidNodes=ui.onAllNodesWithText("资料库").fetchSemanticsNodes()
            val miniMidNodes=ui.onAllNodesWithText("MiniPlayerTrack").fetchSemanticsNodes()
            assertTrue("Nav bar must stay locked at settled bottom Y during coordinated reveal",
                navMidNodes.isNotEmpty() && kotlin.math.abs(navMidNodes.first().boundsInRoot.top - settledNavTop) < 1f)
            assertTrue("Mini player must stay locked at settled bottom Y without vertical pop-in during coordinated reveal",
                miniMidNodes.isNotEmpty() && kotlin.math.abs(miniMidNodes.first().boundsInRoot.top - settledMiniTop) < 1f)

            ui.mainClock.advanceTimeBy(32);ui.waitForIdle() // ~112ms
            val lateBackNodes=ui.onAllNodesWithContentDescription("返回").fetchSemanticsNodes()
            if(lateBackNodes.isNotEmpty() && lateBackNodes.first().boundsInRoot.left > 0f) {
                assertTrue("Settings page must keep progressing rather than stalling (${lateBackNodes.first().boundsInRoot.left} vs $midBackLeft)",
                    lateBackNodes.first().boundsInRoot.left > midBackLeft + 10f)
            }

            ui.mainClock.autoAdvance=true
            ui.mainClock.advanceTimeBy(600);ui.waitForIdle()
            ui.onNodeWithText("推荐设置").assertDoesNotExist()
            ui.onNodeWithText("MiniPlayerTrack").assertIsDisplayed()
            assertEquals(settledHomeLeft,ui.onNodeWithText("推荐内容块").fetchSemanticsNode().boundsInRoot.left,1f)

            // 3. 公共机制验证：从搜索进入搜索设置再返回搜索，也走连续满屏滑出
            ui.runOnUiThread {
                backDestination="search"
                route("search",search)
                host.pageUpdate(pagePacket("search",search,"搜索页","搜索首页内容")){}
            }
            ui.mainClock.advanceTimeBy(400);ui.waitForIdle()
            ui.runOnUiThread {
                route("settings",searchSettings)
                host.pageUpdate(pagePacket("settings",searchSettings,"搜索设置")){}
            }
            ui.mainClock.advanceTimeBy(400);ui.waitForIdle()
            val searchSettledBackLeft=ui.onNodeWithContentDescription("返回").fetchSemanticsNode().boundsInRoot.left

            ui.mainClock.autoAdvance=false
            ui.runOnUiThread { ui.activity.onBackPressedDispatcher.onBackPressed() }
            ui.mainClock.advanceTimeBy(80);ui.waitForIdle()
            val searchMidBackLeft=ui.onNodeWithContentDescription("返回").fetchSemanticsNode().boundsInRoot.left
            assertTrue("Search settings exit must also slide full-width continuously (shift=${searchMidBackLeft-searchSettledBackLeft})",
                searchMidBackLeft-searchSettledBackLeft>40f && searchMidBackLeft<393f)
            ui.mainClock.autoAdvance=true
            ui.mainClock.advanceTimeBy(600);ui.waitForIdle()
            ui.onNodeWithText("搜索设置").assertDoesNotExist()
            ui.onNodeWithText("搜索首页内容").assertIsDisplayed()
        } finally { ui.runOnUiThread { host.destroy();web.destroy() } }
    }

    @Test fun settingsRevealClipFollowsHorizontalSheetEdgeInsidePlacedFooterBounds() {
        assertEquals(0f, computeSettingsRevealRightPx(0f, 393f, 0f, 393f), 0.01f)
        assertEquals(0f, computeSettingsRevealRightPx(0.02f, 393f, 12f, 369f), 0.01f)
        assertEquals(184.5f, computeSettingsRevealRightPx(0.5f, 393f, 12f, 369f), 0.01f)
        assertEquals(369f, computeSettingsRevealRightPx(1f, 393f, 12f, 369f), 0.01f)

        val slideState = mutableFloatStateOf(0.5f)
        var measuredClipScopeW = -1f
        var measuredClipScopeH = -1f
        ui.setContent {
            Box(Modifier.size(393.dp, 852.dp)) {
                Box(
                    Modifier
                        .offset { IntOffset(12.dp.roundToPx(), 726.dp.roundToPx()) }
                        .size(369.dp, 56.dp)
                        .settingsRevealClip(
                            active = true,
                            slide = slideState,
                            unboundSlide = 0f,
                            screenWidthDp = 393f,
                            leftDp = 12f,
                        )
                        .background(Color.Red)
                        .testTag("placed-footer-reveal-box")
                ) {
                    Box(Modifier.fillMaxSize())
                }
            }
        }
        ui.waitForIdle()
        val node = ui.onNodeWithTag("placed-footer-reveal-box").fetchSemanticsNode()
        val bounds = node.boundsInRoot
        measuredClipScopeW = bounds.width
        measuredClipScopeH = bounds.height
        assertEquals(12f, bounds.left, 0.5f)
        assertEquals(726f, bounds.top, 0.5f)
        assertEquals(369f, measuredClipScopeW, 0.5f)
        assertEquals(56f, measuredClipScopeH, 0.5f)

        val mods = node.layoutInfo.getModifierInfo().map { it.modifier.javaClass.name }
        val offIdx = mods.indexOfFirst { it.contains("Offset") }
        val sizeIdx = mods.indexOfFirst { it.contains("Size") }
        val clipIdx = mods.indexOfFirst { it.contains("DrawWithContent") }
        assertTrue("Expected offset ($offIdx) -> size ($sizeIdx) -> settingsRevealClip ($clipIdx); mods=$mods",
            offIdx >= 0 && sizeIdx > offIdx && clipIdx > sizeIdx)
    }

    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    @Test fun latestShellOwnsVisualCommitAndStageSettingsReuseOneRealDocument() {
        lateinit var host:ComposeChromeHost
        lateinit var web:WebView
        val callbacks=mutableListOf<Pair<Long,WebView.VisualStateCallback>>()
        val acks=mutableMapOf<Long,ShellCommitAck>()
        var modelRequests=0
        val appearance="settings:document:options:appearance:true:false"
        fun shell(route:String,revision:Long,nav:String,target:String="")=JSONObject().put("route",route)
            .put("generation",1).put("revision",revision).put("navigation",nav).put("pageTarget",target)
            .put("entryKey",target).put("playerPresentation","stage").put("stageVisible",route=="stage")
        fun send(value:JSONObject){host.shell(value,complete={acks[value.getLong("revision")]=it})}
        fun page(revision:Long,nav:String,key:String,title:String)=PreparedNativePage.parse(JSONObject()
            .put("id","settings").put("session","stage-settings-real").put("generation",1).put("revision",revision)
            .put("navigation",nav).put("enabled",true).put("width",393).put("height",852)
            .put("viewportWidth",393).put("safeTop",0).put("model",JSONObject().put("key",key).put("title",title)
                .put("sections",org.json.JSONArray()).apply{
                    if(key==appearance)put("document",JSONObject().put("flow",JSONObject().put("key",key)
                        .put("title",title).put("nodes",org.json.JSONArray())))
                }))
        ui.runOnUiThread {
            web=object:WebView(ui.activity){
                override fun onMeasure(w:Int,h:Int){setMeasuredDimension(android.view.View.MeasureSpec.getSize(w),android.view.View.MeasureSpec.getSize(h))}
                override fun postVisualStateCallback(requestId:Long,callback:VisualStateCallback){
                    callbacks+=requestId to callback
                }
            }
            val parent=FrameLayout(ui.activity)
            parent.addView(web,FrameLayout.LayoutParams(-1,-1));ui.activity.setContentView(parent)
            parent.measure(android.view.View.MeasureSpec.makeMeasureSpec(393,1073741824),android.view.View.MeasureSpec.makeMeasureSpec(852,1073741824))
            parent.layout(0,0,393,852)
            host=ComposeChromeHost(web,ChromeActionListener{_,_,_,_->})
            host.bootstrap();web.layout(0,0,393,852);host.setSafeInsets(32f,24f)
            host.pageListener=NativePageActionListener{_,_,_,action,text,_->if(action=="__refresh"&&text=="stage-handoff")modelRequests++}
            send(shell("stage",1,"stage:1"))
            assertNull(acks[1L])
            val old=callbacks.first{it.first==1L}
            send(shell("settings",2,"settings:2","settings:index"))
            assertTrue(acks[1L]!!.superseded)
            assertTrue(acks[2L]!!.committed)
            old.second.onComplete(old.first)
            assertTrue(acks[1L]!!.superseded)
            host.pageUpdate(page(1,"settings:2","settings:index","Settings")){assertTrue(it.optBoolean("accepted"))}
        }
        ui.mainClock.advanceTimeBy(400);ui.waitForIdle()
        try {
            ui.runOnUiThread {
                send(shell("stage",3,"stage:3"))
                assertNull(acks[3L])
                val live=callbacks.last{it.first==3L}
                live.second.onComplete(live.first)
                assertEquals("visual-state-commit",acks[3L]!!.commitReason)
                send(shell("settings",4,"settings:4","settings:document:options:appearance:"))
                send(shell("settings",5,"settings:4","settings:document:options:appearance:"))
                assertEquals(1,modelRequests)
                assertTrue(acks[4L]!!.superseded)
                assertNull(acks[5L])
                host.pageUpdate(page(2,"settings:4",appearance,"Appearance")){assertTrue(it.optBoolean("accepted"))}
                assertNull(acks[5L])
                // Latest same-route shell while waiting for actual Compose draw uses the
                // same model; it must not trigger a second stage-handoff refresh.
                send(shell("settings",6,"settings:4","settings:document:options:appearance:"))
                assertTrue(acks[5L]!!.superseded)
                assertNull(acks[6L])
                assertEquals(1,modelRequests)
            }
            ui.mainClock.advanceTimeBy(400);ui.waitForIdle()
            ui.onNodeWithText("Appearance").assertIsDisplayed()
            // Robolectric's legacy graphics mode may complete measure/layout without drawing.
            // Exercise the actual Compose draw modifier, then drain its posted acknowledgement.
            ui.runOnUiThread {
                val frame = ui.activity.window.decorView
                val bitmap = android.graphics.Bitmap.createBitmap(frame.width,frame.height,android.graphics.Bitmap.Config.ARGB_8888)
                try { frame.draw(android.graphics.Canvas(bitmap)) } finally { bitmap.recycle() }
                org.robolectric.Shadows.shadowOf(android.os.Looper.getMainLooper()).idle()
            }
            ui.waitForIdle()
            ui.runOnUiThread{
                assertTrue("Latest draw acknowledgement: ${acks[6L]}",acks[6L]?.committed==true)
                assertEquals("settings-drawn",acks[6L]?.commitReason)
                assertEquals(1,modelRequests)
            }
        } finally {ui.runOnUiThread{host.destroy();web.destroy()}}
    }
}
