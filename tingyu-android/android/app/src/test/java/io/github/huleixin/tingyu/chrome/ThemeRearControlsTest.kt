package io.github.huleixin.tingyu.chrome

import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[30],qualifiers="w393dp-h852dp-mdpi")
class ThemeRearControlsTest {
    @get:Rule val ui=createAndroidComposeRule<ComponentActivity>()
    @Test fun diagnosticsIsAnObservableSwitchAndSaveRowDispatchesItsAction(){
        val events=mutableListOf<String>()
        var checked by mutableStateOf(false)
        ui.setContent{
            val page=NativePage.parse(JSONObject("""{"id":"settings","session":"theme-controls","enabled":true,"width":393,"height":852,"viewportWidth":393,"model":{"key":"settings:rear:control","title":"背屏歌词","sections":[{"id":"theme-package","layout":"rows","items":[{"id":"theme-download","title":"下载并保存背屏主题包","action":"rear:theme-download"},{"id":"theme-diagnostics","title":"主题专项诊断","selected":$checked,"action":"rear:theme-diagnostics"}]}]}}"""))
            CompositionLocalProvider(LocalInterfacePalette provides InterfacePalette(true,"glacier"),LocalChromeRendering provides false){
                NativeRearControlPage(page,Modifier.fillMaxSize(),1f){id,_,_->events+=id;if(id=="rear:theme-diagnostics")checked=!checked}
            }
        }
        ui.onNodeWithContentDescription("主题专项诊断").assertIsOff().performClick().assertIsOn()
        ui.onNodeWithText("下载并保存背屏主题包").performClick()
        assertEquals(listOf("rear:theme-diagnostics","rear:theme-download"),events)
    }
    @Test @Config(sdk=[34]) @org.robolectric.annotation.GraphicsMode(org.robolectric.annotation.GraphicsMode.Mode.NATIVE)
    fun aodRowsSelectExclusivelyAcrossTheWholeRow(){
        var palette by mutableStateOf(InterfacePalette(true,"glacier"))
        var stage by mutableStateOf(false)
        ui.setContent{
            val page=NativePage.parse(JSONObject("""{"id":"settings","session":"aod-options","enabled":true,"width":393,"height":852,"viewportWidth":393,"model":{"key":"settings:rear:control","title":"背屏歌词","sections":[{"id":"theme-aod-display","title":"息屏歌词显示方式","layout":"rows","items":[{"id":"aod-simple","title":"精简歌词","subtitle":"原生低功耗歌词","selected":${!stage},"action":"rear:theme-aod-simple"},{"id":"aod-stage","title":"跟随歌词舞台","subtitle":"跟随当前舞台","selected":$stage,"action":"rear:theme-aod-stage"}]}]}}"""))
            CompositionLocalProvider(LocalInterfacePalette provides palette,LocalChromeRendering provides false){
                NativeRearControlPage(page,Modifier.fillMaxSize().background(palette.backgrounds.first()),1f){id,_,_->stage=id=="rear:theme-aod-stage"}
            }
        }
        ui.onNodeWithText("精简歌词").assertIsSelected()
        ui.onNodeWithText("跟随当前舞台").performClick()
        ui.onNodeWithText("跟随歌词舞台").assertIsSelected()
        ui.onNodeWithText("精简歌词").assertIsNotSelected()
        ui.onNodeWithTag("rear-aod-selected-aod-stage",useUnmergedTree=true).assertExists()
        ui.onNodeWithTag("rear-aod-selected-aod-simple",useUnmergedTree=true).assertDoesNotExist()
        val samples=listOf("glacier-light" to InterfacePalette(true,"glacier"),"glacier-dark" to InterfacePalette(false,"glacier"),"classic" to InterfacePalette(false,"classic"),"custom" to CustomInterfaceTheme(ThemeSeed("#9575BC","#41877B","#BE6550")).palette(true))
        for((name,colors)in samples){
            ui.runOnIdle { palette=colors };ui.waitForIdle()
            ui.onNodeWithText("跟随歌词舞台").assertIsSelected()
            val checkBounds=ui.onNodeWithTag("rear-aod-selected-aod-stage",useUnmergedTree=true).fetchSemanticsNode().boundsInRoot
            ui.runOnIdle {
                val bitmap=android.graphics.Bitmap.createBitmap(393,852,android.graphics.Bitmap.Config.ARGB_8888)
                ui.activity.window.decorView.draw(android.graphics.Canvas(bitmap))
                val expected=colors.accent.toArgb()
                var accentPixels=0
                for(y in checkBounds.top.toInt() until checkBounds.bottom.toInt())for(x in checkBounds.left.toInt() until checkBounds.right.toInt())if(bitmap.getPixel(x,y)==expected)accentPixels++
                val file=java.io.File("D:/tingyu/private/aod-choice-ui/"+name+".png");file.parentFile!!.mkdirs()
                file.outputStream().use{bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it)};bitmap.recycle()
                org.junit.Assert.assertTrue("Check must use current theme accent: "+name+" expected="+expected+" bounds="+checkBounds+" pixels="+accentPixels,accentPixels>2)
            }
        }
        ui.onNodeWithText("跟随歌词舞台").performClick().assertIsSelected()
        ui.onNodeWithText("精简歌词").performClick().assertIsSelected()
        ui.onAllNodes(SemanticsMatcher.expectValue(androidx.compose.ui.semantics.SemanticsProperties.Role,androidx.compose.ui.semantics.Role.Switch)).assertCountEquals(0)
    }

}
