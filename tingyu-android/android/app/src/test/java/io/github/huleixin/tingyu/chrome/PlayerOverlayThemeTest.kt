package io.github.huleixin.tingyu.chrome

import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.activity.ComponentActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import io.github.huleixin.tingyu.minimal.*
import io.github.huleixin.tingyu.minimal.ui.*
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.ExternalResource
import org.junit.rules.RuleChain
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

// Render the actual ordinary player overlays through live global palette changes.
@RunWith(RobolectricTestRunner::class)
@Config(sdk=[34],qualifiers="w393dp-h852dp-160dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class PlayerOverlayThemeTest {
    private val compose = createAndroidComposeRule<ComponentActivity>()

    // The empty Compose activity is registered by ui-test-manifest only for Debug.
    @get:Rule val rules: RuleChain = RuleChain.outerRule(object : ExternalResource() {
        override fun before() {
            val app = RuntimeEnvironment.getApplication()
            Shadows.shadowOf(app.packageManager).addOrUpdateActivity(ActivityInfo().apply {
                name = ComponentActivity::class.java.name
                packageName = app.packageName
                applicationInfo = app.applicationInfo
                exported = true
                enabled = true
            })
        }
    }).around(compose)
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
        quality=MinimalQualityState(current="lossless",currentLabel="无损",
            options = listOf(MinimalQualityOption("high", "高品质"), MinimalQualityOption("lossless", "无损"))),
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
    private fun verifyAllPalettes(name:String,playerMaterial:Boolean=false,check:()->Unit={}) {
        for(style in listOf("classic","glacier","classic"))for(light in listOf(true,false)) {
            compose.runOnIdle {palette=InterfacePalette(light,style)}
            compose.waitForIdle();check()
            val bitmap=compose.runOnIdle {
                val view=compose.activity.window.decorView
                Bitmap.createBitmap(view.width,view.height,Bitmap.Config.ARGB_8888).also {view.draw(Canvas(it))}
            }
            // Player chrome uses a solid, theme-tinted sheet. Existing tool sheets use the
            // untinted sheet token. Check the rendered pixels over a contrasting background.
            val base=palette.sheet.copy(alpha=1f)
            val expected=(if(playerMaterial) lerp(base,palette.backgrounds.first().copy(alpha=1f),.32f) else base).toArgb()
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
            compose.onNodeWithText("音质与音源",substring=false).assertIsDisplayed()
            compose.onNodeWithText("洛雪自定义音源").assertDoesNotExist()
            compose.onNodeWithText("高品质").performClick()
            assertEquals("qualityPickId",events.last())
        }
    }
    @Test fun qualitySourceTabSeparatesPlatformsAndChannelsAndConfirmsSelection() {
        val sentText = mutableListOf<Pair<String, String>>()
        val spyActions = object : MinimalToolActions {
            override val available = true
            override fun send(action: String, value: Double) = true
            override fun sendText(action: String, text: String): Boolean {
                sentText += action to text
                return true
            }
        }
        val richTools = tools.copy(
            quality = MinimalQualityState(
                current = "lossless",
                currentLabel = "无损",
                source = "网易云",
                sourceKindLabel = "音乐平台",
                actualQualityLabel = "FLAC · 16bit/44.1kHz",
                songTitle = "断点",
                artist = "张敬轩",
                canSwitchSources = true,
                sourceMode = "auto",
                activeChoiceKey = "auto",
                activeChoiceLabel = "自动选择",
                platforms = listOf(
                    MinimalSourcePlatform(key = "official:netease", id = "netease", label = "网易云音乐", subtitle = "已登录", badge = "当前播放", isOriginal = true, active = true),
                    MinimalSourcePlatform(key = "official:qq", id = "qq", label = "QQ音乐", subtitle = "已登录"),
                ),
                channels = listOf(
                    MinimalSourceChannel(key = "script:s1", id = "s1", label = "自定义渠道A", subtitle = "v1.0 · 支持：网易云 / QQ", badge = "可用"),
                ),
            ),
        )
        mount { MinimalQualitySheet(richTools, palette.light, spyActions, {}, {}) }
        compose.onNodeWithText("音源切换").performClick()
        compose.onNodeWithText("音乐平台").assertIsDisplayed()
        compose.onNodeWithText("解析渠道").assertIsDisplayed()
        compose.onAllNodesWithText("自动选择").onLast().assertIsDisplayed()
        compose.onNodeWithText("洛雪自定义音源").assertDoesNotExist()
        compose.onNodeWithText("QQ音乐").performScrollTo().performClick()
        assertTrue(sentText.isEmpty())
        compose.onNodeWithText("确认切换").performClick()
        assertEquals(listOf("sourceSwitchPick" to "official:qq"), sentText)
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
        var hasRecipeState by mutableStateOf(false)
        var entryIdState by mutableStateOf("")
        val baseEffects = MinimalEffectsState(
            enabled = true,
            officialSoundscapes = listOf(
                MinimalSoundscapeCard("official-galaxy", "银河漫游", "Galaxy", "开阔声场 · 空气感", "空间舒展、清澈通透"),
                MinimalSoundscapeCard("official-pulse", "深海律动", "Pulse", "紧致低频 · 律动", "低频下潜有力、节奏分明"),
                MinimalSoundscapeCard("official-whisper", "耳畔温柔", "Whisper", "温润人声 · 亲近", "人声贴耳温润、齿音柔和"),
                MinimalSoundscapeCard("official-vintage", "黄金年代", "Vintage", "模拟暖色 · 复古", "轻度模拟饱和与胶片微暖染色"),
            ),
            userRecipes = listOf(MinimalUserRecipeItem("migrated-custom1", "原自定义方案 1")),
            aiTuner = MinimalAiTunerState(
                busy = false,
                hasRecipe = false,
                currentEntryId = "",
                aiCallsRemaining = 10000,
                cloudAvailable = true,
                simplePresets = listOf(
                    MinimalAiSimplePreset("more_impact", "更震撼一点", "鼓点与低音更有力量"),
                    MinimalAiSimplePreset("live_concert", "像在演唱会", "空间开阔，更有现场氛围"),
                    MinimalAiSimplePreset("vocal_front", "人声就在面前", "人声更贴近、咬字更清晰"),
                    MinimalAiSimplePreset("warm_gentle", "温柔舒服一点", "久听不累，减少刺耳感"),
                    MinimalAiSimplePreset("crisp_clear", "声音更清楚一点", "细节更通透，层次更分明"),
                    MinimalAiSimplePreset("surprise_me", "帮我找找感觉", "智能探索适合当前的听感氛围"),
                ),
                followUpSuggestions = listOf("再温柔一点", "更有现场感", "声音再近一点", "不要那么吵", "再带劲一点", "换一种感觉"),
            ),
            pro = MinimalProEntitlementState(
                tier = "pro",
                isPro = true,
                isLifetime = true,
                aiCallsRemaining = 10000,
            ),
        )
        mount {
            val dynamicTools = tools.copy(
                effects = baseEffects.copy(
                    aiTuner = baseEffects.aiTuner.copy(
                        hasRecipe = hasRecipeState,
                        currentEntryId = entryIdState,
                        recipeName = if (hasRecipeState) "Live 环绕人声" else "",
                        explanation = if (hasRecipeState) "拓宽声场并拉近主唱。" else "",
                    ),
                ),
            )
            MinimalEffectsSheet(dynamicTools, palette.light, richActions, {})
        }
        compose.waitForIdle()
        // 1. 首页：无「云端豆包 AI」技术标签，其余四模块默认收起
        compose.onNodeWithText("听屿音效已开启").assertIsDisplayed()
        compose.onNodeWithText("官方声境").assertIsDisplayed()
        compose.onNodeWithText("我的音效配方（1）").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("AI 调音师").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("云端豆包 AI").assertDoesNotExist()
        compose.onNodeWithText("小白模式（推荐）").assertDoesNotExist()
        compose.onNodeWithText("自由调音").assertDoesNotExist()

        // 2. 我的音效配方：原自定义方案 1 支持重命名与确认删除
        compose.onNodeWithText("我的音效配方（1）").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithText("原自定义方案 1").performScrollTo().assertIsDisplayed()
        compose.onNodeWithContentDescription("配方更多操作").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithText("删除").performClick()
        compose.waitForIdle()
        compose.onNodeWithText("确认删除「原自定义方案 1」？删除后不会影响免费 EQ 预设槽位。").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("确认删除").performScrollTo().performClick()
        assertTrue(events.contains("effectsDeleteUserRecipe"))

        // 3. 展开 AI 调音师：合并后的首次生成流程（无模式切换，预选多张卡片不扣次数）
        compose.onNodeWithText("AI 调音师").performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithText("今天想听到什么感觉？").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("小白模式（推荐）").assertDoesNotExist()
        compose.onNodeWithText("更震撼一点").performScrollTo().performClick()
        compose.onNodeWithText("人声就在面前").performScrollTo().performClick()
        assertTrue(textEvents.isEmpty())
        compose.onNodeWithText("生成音效").performScrollTo().performClick()
        assertTrue(textEvents.any { it.first == "effectsAiFreePrompt" && it.second.contains("更震撼一点") && it.second.contains("人声就在面前") })

        // 4. 首次生成成功后切换为连续创作界面：选中微调建议不直接扣费，点击「继续调音」发起一次请求
        compose.runOnIdle {
            hasRecipeState = true
            entryIdState = "aih-1"
        }
        compose.waitForIdle()
        compose.onNodeWithText("还想怎么调整？").performScrollTo().assertIsDisplayed()
        val prevCount = textEvents.size
        compose.onNodeWithText("再温柔一点").performScrollTo().performClick()
        assertEquals(prevCount, textEvents.size)
        compose.onNodeWithText("继续调音").performScrollTo().performClick()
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
        verifyAllPalettes("style-entry",playerMaterial=true) {
            compose.onNodeWithText("播放器风格").performClick(); assertEquals("-1", events.last())
        }
    }
    @Test fun queueUsesGlobalThemeAndKeepsTrack() {
        val queue=MinimalQueue(version=1,currentIndex=0,currentKey="song",mode="all",total=1,
            items=listOf(MinimalQueueItem("song#1","song","冬眠","司南")))
        mount {MinimalQueueSheet(queue,palette.light,"all",{}, {true},{true},{true},{_,_->true},{true})}
        verifyAllPalettes("queue",playerMaterial=true) {compose.onNodeWithText("冬眠").assertIsDisplayed()}
    }
    @Test fun moreMenuUsesGlobalThemeAndKeepsActions() {
        mount {MoreMenuPanel("无损",false){events+=it.toString()}}
        verifyAllPalettes("menu",playerMaterial=true) {
            compose.onNodeWithText("音质选择").performClick();assertEquals("0",events.last())
        }
    }
}
