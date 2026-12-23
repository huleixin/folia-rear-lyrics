package io.github.huleixin.tingyu.chrome

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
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

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[34],qualifiers="w393dp-h852dp-160dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class WorkshopDetailUiTest {
    private val compose = createAndroidComposeRule<ComponentActivity>()
    // ui-test-manifest is debug-only; register the plain host in Robolectric's
    // test PackageManager so the exact same assertions execute under Release.
    // No production manifest/Activity or dependency is changed.
    @get:Rule val composeHost = org.junit.rules.RuleChain.outerRule(org.junit.rules.TestRule { base, _ ->
        object : org.junit.runners.model.Statement() {
            override fun evaluate() {
                val app = org.robolectric.RuntimeEnvironment.getApplication()
                val component = android.content.ComponentName(app, ComponentActivity::class.java)
                val pm = org.robolectric.Shadows.shadowOf(app.packageManager)
                val info = pm.addActivityIfNotPresent(component)
                info.enabled = true
                info.exported = true
                pm.addOrUpdateActivity(info)
                base.evaluate()
            }
        }
    }).around(compose)
    private val id="ext:cloudy.huanjing"
    private fun makeSnapshot(installed:Boolean):JSONObject {
        val front=JSONObject().put("compatible",true).put("installed",installed).put("canUse",installed).put("canDownload",!installed).put("reason",if(installed)JSONObject.NULL else "not_installed")
        val rear=JSONObject().put("compatible",false).put("installed",installed).put("canUse",false).put("canDownload",false).put("reason","rear_mode_unsupported").put("downloadReason","rear_mode_unsupported")
        val manifest=JSONObject().put("id",id).put("name","换景").put("versionName","2.0").put("versionCode",2).put("access","free").put("description","纸面拼贴和逐字歌词").put("author","furry-maimai-fork").put("license","AGPL-3.0").put("hostApi",2).put("sourceUrl","https://github.com/chthollyphile/folium-compound").put("sourceCommit","681bee3ea5842a57f39ddd99c4fa3f0f03ec3d2d").put("quality",JSONArray(listOf("low")))
        val row=JSONObject().put("manifest",manifest).put("size",12000).put("sha256","a".repeat(64)).put("availability",JSONObject().put("front",front).put("rear",rear))
        return JSONObject().put("configured",true).put("catalogFresh",true).put("catalogEntries",JSONArray().put(row)).put("installed",if(installed)JSONArray().put(row)else JSONArray()).put("rearCapability",JSONObject().put("mode","lsp").put("reason","lsp_transport_unavailable"))
    }
    @Test fun normalRearDetailUsesOneCanonicalSelectionAndNoFixedRendererParameters(){
        val ready=makeSnapshot(true)
        ready.put("rearCapability",JSONObject().put("mode","lsp").put("reason","lsp_fixed_renderer").put("supported",true).put("fixedDefaultOnly",true))
        val row=ready.getJSONArray("installed").getJSONObject(0)
        row.getJSONObject("availability").put("rear",JSONObject().put("compatible",true).put("installed",true).put("canUse",true).put("canDownload",false))
        row.getJSONObject("manifest").put("settings",JSONArray().put(JSONObject().put("id","speed").put("type","number").put("min",0).put("max",2).put("default",1)))
        var snapshot by mutableStateOf(ready)
        var detail by mutableStateOf<String?>(id)
        var screen by mutableStateOf("rear")
        val commands=mutableListOf<String>()
        compose.setContent { Column(Modifier.width(321.dp).verticalScroll(rememberScrollState())) {
            StageWorkshopContent(settingsFlowTheme(),screen,true,snapshot,"mine",{},detail,{detail=it},command={op,_,_,_->commands+=op},onEntitlements={},builtInResources={})
        } }
        compose.onNodeWithText("使用此舞台").assertIsEnabled().performClick()
        assertEquals(listOf("select"),commands)
        compose.onNodeWithText("支持（固定效果）").assertExists()
        compose.onNodeWithText("舞台参数 · 背屏").assertDoesNotExist()
        compose.runOnIdle {
            snapshot=JSONObject(ready.toString()).put("selections",JSONObject().put("rear",id)).put("selectionVersions",JSONObject().put("rear",2))
        }
        compose.onNodeWithText("正在使用").assertIsNotEnabled()
        compose.onNodeWithText("使用原有舞台").performScrollTo().performClick()
        assertEquals(listOf("select","clear"),commands)
        compose.runOnIdle {screen="front"}
        compose.onNodeWithText("舞台参数 · 正屏").assertExists()
        compose.runOnIdle {
            screen="rear"; snapshot=JSONObject(ready.toString()).apply {
                getJSONObject("rearCapability").put("supported",false).put("reason","lsp_transport_unavailable")
                getJSONArray("installed").getJSONObject(0).getJSONObject("availability").put("rear",JSONObject().put("compatible",false).put("installed",true).put("canUse",false).put("canDownload",false).put("reason","rear_mode_unsupported"))
            }
        }
        compose.onAllNodesWithText("LSP 背屏未连接").assertCountEquals(2)
        compose.onNode(hasText("LSP 背屏未连接") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)).assertIsNotEnabled()
        compose.onNodeWithText("使用此舞台").assertDoesNotExist()
    }

    @Test fun actualFrontDetailKeepsOneUseButtonAndCollapsedTechnicalInformation(){
        var snapshot by mutableStateOf(makeSnapshot(true));var detail by mutableStateOf<String?>(null);var screen by mutableStateOf("front")
        var command:String?=null
        compose.setContent { Column(Modifier.width(321.dp).verticalScroll(rememberScrollState())) { StageWorkshopContent(settingsFlowTheme(),screen,true,snapshot,"discover",{},detail,{detail=it},command={op,_,_,_->command=op},onEntitlements={},builtInResources={}) } }
        compose.onNodeWithText("已安装").assertExists();compose.onNodeWithText("换景").performClick()
        compose.onNodeWithText("使用此舞台").assertIsEnabled();compose.onNodeWithText("使用此舞台").performClick();assertEquals("select",command)
        compose.onNodeWithText("LSP 模式未接入").assertExists();compose.onNodeWithText("卸载舞台").assertExists()
        compose.onNodeWithText("https://github.com/chthollyphile/folium-compound",substring=true).assertDoesNotExist()
        compose.onNodeWithText("许可证与构建信息").performScrollTo().performClick()
        compose.onNodeWithText("源码提交：681bee3",substring=true).assertExists()
        compose.runOnIdle { screen="rear" }
        compose.onNodeWithText("使用此舞台").assertDoesNotExist()
        compose.onNodeWithText("已安装 · LSP 模式未接入").assertExists()
        compose.runOnIdle { screen="front";snapshot=makeSnapshot(false) }
        compose.onNode(hasText("下载") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)).assertIsEnabled();compose.onNodeWithText("卸载舞台").assertDoesNotExist()
    }
}
