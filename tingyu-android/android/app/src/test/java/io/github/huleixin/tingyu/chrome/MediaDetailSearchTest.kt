package io.github.huleixin.tingyu.chrome

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

// android/app/src/test/java/io/github/huleixin/tingyu/chrome/MediaDetailSearchTest.kt
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk=[34],qualifiers="w393dp-h852dp-420dpi")
class MediaDetailSearchTest {
    @get:Rule val compose=createAndroidComposeRule<ComponentActivity>()
    private fun page(open:Boolean,query:String):NativePage {
        val sections=JSONArray("""[
          {"id":"toolbar","layout":"chips","items":[{"id":"back","title":"返回"},{"id":"filterToggle","title":"搜索此歌单"},{"id":"menu","title":"更多"}]},
          {"id":"intro","layout":"rows","creator":"QQ音乐","items":[{"id":"cover","title":"测试歌单","subtitle":"3 首歌曲"}]},
          {"id":"controls","layout":"chips","items":[{"id":"play","title":"播放全部","action":"playAll"}]},
          {"id":"tracks","layout":"rows","total":1,"items":[{"id":"song","title":"测试歌曲","number":"01","action":"play:0"}]}
        ]""")
        if(open||query.isNotEmpty())sections.put(JSONObject().put("id","filter").put("layout","input").put("value",query)
            .put("placeholder","搜索此歌单").put("action","filter").put("more","filterClose").put("moreLabel","取消"))
        return NativePage.parse(JSONObject().put("id","collection").put("session","detail-test").put("viewportWidth",393).put("width",393).put("height",700)
            .put("model",JSONObject().put("key","collection:qa").put("title","测试歌单").put("leading","back").put("trailing","menu").put("sections",sections)))
    }
    @Test fun searchReplacesToolbarKeepsOneHeaderAndCanReopenRetainedQuery(){
        var open by mutableStateOf(false);var query by mutableStateOf("");var closes=0;var density=1f
        compose.setContent{
            density=LocalDensity.current.density
            NativePageView(page(open,query),Modifier.width(393.dp).height(700.dp)){id,text,_->when(id){
                "filterToggle"->open=true;"filterClose"->{open=false;closes++};"filter"->query=text
            }}
        }
        fun coverTop()=compose.onNodeWithText("测试歌单").fetchSemanticsNode().boundsInRoot.top
        val initial=coverTop()
        compose.onNodeWithContentDescription("搜索此歌单").performClick();compose.waitForIdle()
        compose.onNodeWithContentDescription("返回").assertDoesNotExist()
        compose.onNodeWithContentDescription("更多").assertDoesNotExist()
        val field=compose.onNode(hasSetTextAction() and isFocused())
        field.performTextInput("周杰伦")
        assertTrue("one toolbar, no additional search-row padding",kotlin.math.abs(coverTop()-initial)<3*density)
        compose.onNodeWithText("取消").performClick();compose.mainClock.advanceTimeBy(400);compose.waitForIdle()
        compose.onNodeWithContentDescription("返回").assertIsDisplayed();assertEquals(1,closes)
        compose.onNodeWithContentDescription("搜索此歌单").performClick();compose.waitForIdle()
        compose.onNode(hasSetTextAction()).assertTextEquals("周杰伦")
        compose.onNodeWithContentDescription("清空").performClick();compose.waitForIdle()
        compose.onNode(hasSetTextAction()).assert(SemanticsMatcher.expectValue(SemanticsProperties.EditableText,AnnotatedString("")))
        assertTrue(open)
    }
    @Test fun quickReopenCancelsThePendingCloseAndNeverShowsBothToolbars(){
        var searching by mutableStateOf(true);var closes=0
        val section=page(true,"").sections.first{it.id=="filter"}
        compose.mainClock.autoAdvance=false
        compose.setContent{MediaDetailToolbar("qa",searching,section,{_,_,_->},{searching=false},{closes++}){
            androidx.compose.material3.Text("原工具栏")
        }}
        compose.mainClock.advanceTimeBy(300)
        compose.runOnIdle{searching=false};compose.mainClock.advanceTimeBy(50)
        compose.runOnIdle{searching=true};compose.mainClock.advanceTimeBy(400)
        compose.onNodeWithText("原工具栏").assertDoesNotExist();compose.onNodeWithText("取消").assertIsDisplayed()
        assertEquals(0,closes)
    }

    @Test fun artistTabsRetainTheirOwnScrollButFilterStillStartsAtTop() {
        val base = page(false, "")
        val template = base.sections.first { it.id == "tracks" }
        var albums by mutableStateOf(false)
        var filter by mutableStateOf("")
        compose.setContent {
            val prefix = if (albums) "albums" else "songs"
            val model = remember(prefix, filter) {
                val rows = List(65) { i -> template.items.first().copy(id="$prefix-$i", title="$prefix $i") }
                val tracks = template.copy(value=prefix, dataKey="$prefix:$filter", total=rows.size,
                    items=rows, rowKeys=rows.map { it.id })
                base.copy(key="collection:artist:repeat", sections=base.sections.filterNot { it.id=="tracks" } + tracks)
            }
            MediaDetailScaffold(model, Modifier.width(393.dp).height(700.dp)) { _,_,_ -> }
        }
        fun jump(row: Int) { compose.onNode(hasScrollToIndexAction()).performScrollToIndex(row + 1) }
        jump(20)
        compose.onNodeWithText("songs 22").assertIsDisplayed()
        compose.runOnIdle { albums = true }
        compose.onNodeWithText("albums 0").assertIsDisplayed()
        jump(32)
        compose.onNodeWithText("albums 34").assertIsDisplayed()
        compose.runOnIdle { albums = false }
        compose.onNodeWithText("songs 22").assertIsDisplayed()
        compose.runOnIdle { albums = true }
        compose.onNodeWithText("albums 34").assertIsDisplayed()
        compose.runOnIdle { filter = "new" }
        compose.onNodeWithText("albums 0").assertIsDisplayed()
    }

    @Test fun localFolderLocatesAnUnloadedPausedTrackAndPreservesManualScrollOnReturn() {
        val total = 1103
        val target = 1097
        val button = "定位当前播放歌曲"
        val sections = JSONArray("""[
          {"id":"overview","layout":"rows","items":[{"id":"play-all","title":"播放全部"}]},
          {"id":"categories","layout":"chips","items":[{"id":"folders","title":"文件夹","selected":true}]},
          {"id":"subheader","layout":"chips","key":"folders:locate-test","title":"当前文件夹"},
          {"id":"folder-groups","layout":"rows","items":[{"id":"child-1","title":"子目录一"},{"id":"child-2","title":"子目录二"}]},
          {"id":"toolbar","layout":"chips","items":[{"id":"locateCurrent","title":"$button","action":"locateCurrent"}]}
        ]""")
        val shell = NativePage.parse(JSONObject().put("id", "collection").put("session", "folder-locator")
            .put("viewportWidth", 393).put("width", 393).put("height", 700).put("safeBottom", 24)
            .put("model", JSONObject().put("key", "collection:local-music").put("bottomClearance", 100).put("sections", sections)))
        fun buildPage(offset: Int, request: Long, member: Boolean): NativePage {
            val detail = page(false, "").sections.first { it.id == "tracks" }
            val rows = (offset until minOf(offset + 100, total)).map { index ->
                detail.items.first().copy(id = "$index:local:track-$index", title = "Track $index")
            }
            return shell.copy(sections = shell.sections.filter { member || it.id != "toolbar" } + detail.copy(
                id = "local-songs", title = "当前目录歌曲", dataKey = "folders:locate-test:asc", total = total, offset = offset,
                items = rows, request = "songRange", activeIndex = if (member) target else -1,
                activeKey = if (member) "local:track-$target" else "local:outside", locateRevision = request,
            ))
        }
        var open by mutableStateOf(true)
        var offset by mutableIntStateOf(0)
        var request by mutableLongStateOf(0L)
        var member by mutableStateOf(true)
        var locateClicks = 0
        compose.setContent {
            val saved = rememberSaveableStateHolder()
            if (open) saved.SaveableStateProvider("folder-locator") {
                val model = remember(offset, request, member) { buildPage(offset, request, member) }
                NativePageView(model, Modifier.width(393.dp).height(700.dp)) { id, _, value ->
                    when (id) {
                        "locateCurrent" -> { locateClicks++; offset = 1000; request++ }
                        "songRange" -> offset = value.toInt()
                    }
                }
            }
        }
        compose.onNodeWithText("Track $target").assertDoesNotExist()
        compose.onNodeWithContentDescription(button).assertIsDisplayed().performClick()
        compose.onNodeWithText("Track $target").assertIsDisplayed()
        compose.onNodeWithContentDescription(button).assertDoesNotExist()
        assertEquals(1, locateClicks)

        val firstSongIndex = 6 // overview, sticky categories, subheader, two folders and the song heading
        compose.onNode(hasScrollToIndexAction()).performScrollToIndex(firstSongIndex + 221)
        compose.onNodeWithText("Track 224").assertIsDisplayed()
        compose.onNodeWithContentDescription(button).assertIsDisplayed()
        compose.runOnIdle { open = false }
        compose.waitForIdle()
        compose.runOnIdle { open = true }
        compose.onNodeWithText("Track 224").assertIsDisplayed()
        compose.onNodeWithContentDescription(button).assertIsDisplayed()

        compose.runOnIdle { member = false; request = 0 }
        compose.onNodeWithContentDescription(button).assertDoesNotExist()
        compose.onNodeWithText("Track 224").assertIsDisplayed()
    }
}
