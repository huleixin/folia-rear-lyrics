package io.github.huleixin.tingyu.chrome

import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import io.github.huleixin.tingyu.minimal.*
import io.github.huleixin.tingyu.minimal.ui.*
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

// Render the actual ordinary player overlays through live global palette changes.
@RunWith(RobolectricTestRunner::class)
@Config(sdk=[34],qualifiers="w393dp-h852dp-160dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PlayerOverlayThemeTest {
    @get:Rule val compose=createAndroidComposeRule<ComponentActivity>()
    private var palette by mutableStateOf(InterfacePalette(true,"classic"))
    private val backdrop=Color(0xFFB4C4D3)
    private val events=mutableListOf<String>()
    private val actions=object:MinimalToolActions {
        override val available=true
        override fun send(action:String,value:Double):Boolean {events+=action;return true}
        override fun sendText(action:String,text:String):Boolean {events+=action;return true}
    }
    private val transport=BridgeMinimalCommands(MinimalCommandSender { _,_->true }) {true}
    private val tools=MinimalTools(
        quality=MinimalQualityState(current="lossless",currentLabel="无损"),
        effects=MinimalEffectsState(enabled=true),
        lyrics=MinimalLyricsState(title="冬眠",artist="司南",sources=listOf("online" to "平台歌词"),selected="online"),
        lx=MinimalLxState(scripts=listOf(MinimalLxScript("sample","示例音源","v1",true,listOf("网易" to "标准 / 无损")))),
    )
    private fun mount(content:@Composable ()->Unit) {
        compose.setContent {
            CompositionLocalProvider(LocalInterfacePalette provides palette) {
                Box(Modifier.fillMaxSize().background(backdrop)){content()}
            }
        }
    }
    private fun verifyAllPalettes(name:String,menu:Boolean=false,check:()->Unit={}) {
        for(style in listOf("classic","glacier","classic"))for(light in listOf(true,false)) {
            compose.runOnIdle {palette=InterfacePalette(light,style)}
            compose.waitForIdle();check()
            val bitmap=compose.runOnIdle {
                val view=compose.activity.window.decorView
                Bitmap.createBitmap(view.width,view.height,Bitmap.Config.ARGB_8888).also {view.draw(Canvas(it))}
            }
            val expected=(if(menu)palette.menuSurface.copy(alpha=.97f).compositeOver(backdrop) else palette.panelSurface).toArgb()
            val pixels=IntArray(bitmap.width*bitmap.height)
            bitmap.getPixels(pixels,0,bitmap.width,0,0,bitmap.width,bitmap.height)
            fun matches(pixel:Int)=listOf(0,8,16).all{shift->kotlin.math.abs(((pixel shr shift) and 255)-((expected shr shift) and 255))<=1}
            assertTrue(name+" must paint "+style+" / "+light+" surface",pixels.count(::matches)>1500)
            val file=File("build/reports/interface-themes/overlays/"+name+"-"+style+"-"+(if(light)"light" else "dark")+".png")
            file.parentFile!!.mkdirs();file.outputStream().use{bitmap.compress(Bitmap.CompressFormat.PNG,100,it)}
            bitmap.recycle()
        }
    }
    @Test fun qualityUsesGlobalThemeAndKeepsActions() {
        mount {MinimalQualitySheet(tools,palette.light,actions,{}, {})}
        verifyAllPalettes("quality") {
            compose.onNodeWithText("音质",substring=false).assertIsDisplayed()
            compose.onNodeWithText("洛雪自定义音源").assertDoesNotExist()
            compose.onNodeWithText("高品质").performClick()
            assertEquals("qualityPickId",events.last())
        }
    }
    @Test fun effectsUsesGlobalTheme() {
        mount {MinimalEffectsSheet(tools,palette.light,actions,{})}
        verifyAllPalettes("effects") {compose.onNodeWithText("听屿音效").assertIsDisplayed()}
    }
    @Test fun effectsHomeConvergedCollapsedAndFollowUpWorks() {
        val textEvents = mutableListOf<Pair<String, String>>()
        val richActions = object: MinimalToolActions {
            override val available = true
            override fun send(action: String, value: Double): Boolean { events += action; return true }
            override fun sendText(action: String, text: String): Boolean { textEvents += action to text; return true }
        }
        val richTools = tools.copy(
            effects = MinimalEffectsState(
                enabled = true,
                officialSoundscapes = listOf(
                    MinimalSoundscapeCard("official-galaxy", "银河漫游", "Galaxy", "开阔声场 · 空气感", "空间舒展、清澈通透"),
                    MinimalSoundscapeCard("official-pulse", "深海律动", "Pulse", "紧致低频 · 律动", "低频下潜有力、节奏分明"),
                    MinimalSoundscapeCard("official-whisper", "耳畔温柔", "Whisper", "温润人声 · 亲近", "人声贴耳温润、齿音柔和"),
                    MinimalSoundscapeCard("official-vintage", "黄金年代", "Vintage", "模拟暖色 · 复古", "轻度模拟饱和与胶片微暖染色"),
                ),
                aiTuner = MinimalAiTunerState(
                    mode = "free",
                    hasRecipe = true,
                    lastPrompt = "像在小型 Livehouse 听歌",
                    explanation = "拓宽声场并加入适度空间感。",
                    simplePresets = listOf(
                        MinimalAiSimplePreset("more_impact", "更震撼一点", "鼓点与低音更有力量"),
                        MinimalAiSimplePreset("live_concert", "像在演唱会", "空间开阔，更有现场氛围"),
                        MinimalAiSimplePreset("vocal_front", "唱歌的人就在面前", "人声更贴近、咬字更清晰"),
                        MinimalAiSimplePreset("warm_gentle", "温柔舒服一点", "久听不累，减少刺耳感"),
                        MinimalAiSimplePreset("crisp_clear", "声音更清楚一点", "细节更通透，层次更分明"),
                        MinimalAiSimplePreset("surprise_me", "我也不知道，帮我试几个", "智能轮换不同风格给你试听"),
                    ),
                ),
                pro = MinimalProEntitlementState(
                    tier = "pro",
                    isPro = true,
                    isLifetime = true,
                    aiCallsRemaining = 10000,
                ),
            ),
        )
        mount { MinimalEffectsSheet(richTools, palette.light, richActions, {}) }
        compose.waitForIdle()
        // 1. 首页默认只直接展开顶部三按钮 + 官方 Pro 声境 2×2；其余四块均默认收起
        compose.onNodeWithText("听屿音效已开启").assertIsDisplayed()
        compose.onNodeWithText("原声 A/B 对比").assertIsDisplayed()
        compose.onNodeWithText("一键恢复").assertIsDisplayed()
        compose.onNodeWithText("官方 Pro 声境").assertIsDisplayed()
        compose.onNodeWithText("银河漫游").assertIsDisplayed()
        compose.onNodeWithText("我的音效配方（0）").assertExists()
        compose.onNodeWithText("AI 调音师").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("云端豆包 AI").assertIsDisplayed()
        compose.onNodeWithText("听屿音效 Pro · 已激活").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("剩余 AI 10000 次").assertIsDisplayed()
        compose.onNodeWithText("专业调音（免费预设 · 十段 EQ · 效果链）").performScrollTo().assertIsDisplayed()
        // 收起态不出现技术开关、调音来源、模式切换、连续追加、卡密输入等噪音
        compose.onNodeWithText("调音来源").assertDoesNotExist()
        compose.onNodeWithText("本地智能调音").assertDoesNotExist()
        compose.onNodeWithText("小白模式（推荐）").assertDoesNotExist()
        compose.onNodeWithText("还想怎么调？").assertDoesNotExist()
        // 2. 展开 AI 调音师（处于自由调音 + hasRecipe = true），验证连续追加「还想怎么调？」与「继续调音」
        compose.onNodeWithText("AI 调音师").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithText("小白模式（推荐）").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("自由调音").assertIsDisplayed()
        compose.onNodeWithText("调音来源").assertDoesNotExist()
        compose.onNodeWithText("还想怎么调？").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("再温柔一点").performScrollTo().performClick()
        assertTrue(textEvents.any { it.first == "effectsAiContinue" && it.second == "再温柔一点" })
    }
    @Test fun lyricsKeepsEditedOffsetWhileGlobalThemeChanges() {
        mount {MinimalLyricsToolsSheet(tools,palette.light,actions,transport,"all",false,{}, {})}
        compose.onNode(hasSetTextAction()).performScrollTo().performTextReplacement("375")
        verifyAllPalettes("lyrics") {compose.onNode(hasSetTextAction()).assertTextEquals("375")}
        compose.onNodeWithText("歌曲",substring=false).performClick()
        verifyAllPalettes("song") {compose.onNodeWithText("单曲时间校准").assertDoesNotExist()}
    }
    @Test fun playerStyleEntryUsesGlobalThemeAndKeepsOneSelectionWorkflow() {
        mount { MoreMenuPanel("无损",false){events+=it.toString()} }
        verifyAllPalettes("style-entry",menu=true) {
            compose.onNodeWithText("播放器风格").performClick(); assertEquals("-1", events.last())
        }
    }
    @Test fun queueUsesGlobalThemeAndKeepsTrack() {
        val queue=MinimalQueue(version=1,currentIndex=0,currentKey="song",mode="all",total=1,
            items=listOf(MinimalQueueItem("song#1","song","冬眠","司南")))
        mount {MinimalQueueSheet(queue,palette.light,"all",{}, {true},{true},{_,_->true},{true})}
        verifyAllPalettes("queue") {compose.onNodeWithText("冬眠").assertIsDisplayed()}
    }
    @Test fun moreMenuUsesGlobalThemeAndKeepsActions() {
        mount {MoreMenuPanel("无损",false){events+=it.toString()}}
        verifyAllPalettes("menu",menu=true) {
            compose.onNodeWithText("音质选择").performClick();assertEquals("0",events.last())
        }
    }
}
