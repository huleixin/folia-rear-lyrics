package io.github.huleixin.tingyu.chrome

import android.webkit.WebView
import android.widget.FrameLayout
import androidx.activity.BackEventCompat
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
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
            host.shell(JSONObject().put("route","settings").put("navigation",navigation)
                .put("generation",1).put("revision",revision).put("pageTarget",key).put("entryKey",key).put("settingsRoot",key==index))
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
            ui.runOnUiThread { route(playback);host.pageUpdate(packet(playback,"Playback")){} }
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
}
