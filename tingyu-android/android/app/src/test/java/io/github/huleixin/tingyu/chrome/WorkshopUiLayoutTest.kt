package io.github.huleixin.tingyu.chrome

import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.width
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
@Config(sdk = [34], qualifiers = "w393dp-h852dp-160dpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class WorkshopUiLayoutTest {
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

    @Test fun stageGridKeepsFixedThreeColumnsAndCenteredSelectedLabelInBothThemes() {
        val labels=listOf("调谐","换景","凝彩","静止")
        val actions=TySettingsPage.parse(JSONObject().put("nodes", JSONArray(labels.mapIndexed { i,label ->
            JSONObject().put("id","stage$i").put("kind","action").put("title",label)
        }))).nodes
        val group=SettingsLayoutNode.parse(JSONObject().put("id","stages").put("kind","grid")
            .put("style",JSONObject().put("columns",3).put("tone","stage-grid"))
            .put("children",JSONArray(actions.map { a ->
                JSONObject().put("id",a.id).put("kind","control").put("ref",a.id)
                    .put("style",JSONObject().put("tone","stage-grid-choice").put("minHeight",48).put("center",true))
                    .put("children",JSONArray(listOf(JSONObject().put("kind","text").put("text",a.title))))
            })))
        var selected by mutableStateOf(actions.first().id)
        var light by mutableStateOf(true)
        compose.setContent {
            CompositionLocalProvider(LocalInterfacePalette provides InterfacePalette(light,"glacier")) {
                Column(Modifier.width(321.dp)) {
                    SettingsLayoutView(group,actions.associate { a -> a.id to a.copy(detail=if(a.id==selected)"✓" else "") },
                        settingsFlowTheme(),{id,_,_->selected=id.removePrefix("act:")})
                }
            }
        }
        for(day in listOf(true,false)){
            compose.runOnIdle{light=day}
            val first=compose.onNodeWithText("调谐")
            val firstBounds=first.getUnclippedBoundsInRoot()
            val still=compose.onNodeWithText("静止")
            val stillBounds=still.getUnclippedBoundsInRoot()
            assertEquals(firstBounds.left,stillBounds.left)
            assertEquals((firstBounds.right-firstBounds.left),(stillBounds.right-stillBounds.left))
            assertEquals((firstBounds.bottom-firstBounds.top),(stillBounds.bottom-stillBounds.top))
            assertEquals(48.dp,(firstBounds.bottom-firstBounds.top))
            assertEquals(101.dp,(firstBounds.right-firstBounds.left))
            first.performClick().assertIsSelected().assert(SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.RadioButton))
            val inner=compose.onNodeWithText("调谐",useUnmergedTree=true).getUnclippedBoundsInRoot()
            assertEquals((firstBounds.left.value+firstBounds.right.value)/2f,(inner.left.value+inner.right.value)/2f,1f)
            val stillBefore=still.getUnclippedBoundsInRoot()
            still.performClick().assertIsSelected()
            assertEquals(stillBefore,still.getUnclippedBoundsInRoot())
        }
    }

    @Test fun catalogueDistinguishesUnconfiguredLoadingFailurePermissionAndTrueEmpty() {
        var state by mutableStateOf(JSONObject().put("configured",false))
        var tab by mutableStateOf("discover")
        var detail by mutableStateOf<String?>(null)
        compose.setContent {
            Column(Modifier.width(321.dp)) {
                StageWorkshopContent(settingsFlowTheme(),"front",true,state,tab,{tab=it},detail,{detail=it},
                    command={_,_,_,_->},onEntitlements={},builtInResources={})
            }
        }
        compose.onNodeWithText("舞台目录尚未开放").assertExists()
        compose.onNodeWithText("暂时没有可下载的舞台").assertDoesNotExist()
        compose.runOnIdle { state=JSONObject().put("configured",true).put("jobs",JSONArray(listOf(JSONObject().put("id","@catalog").put("phase","checking")))) }
        compose.onNodeWithText("正在加载舞台").assertExists()
        compose.runOnIdle { state=JSONObject().put("configured",true).put("errorCode","catalog_io") }
        compose.onNodeWithText("舞台目录加载失败").assertExists()
        compose.runOnIdle { state=JSONObject().put("configured",true).put("errorCode","catalog_forbidden") }
        compose.onNodeWithText("暂时无法访问舞台目录").assertExists()
        compose.runOnIdle { state=JSONObject().put("configured",true).put("catalogFresh",true) }
        compose.onNodeWithText("暂时没有可下载的舞台").assertExists()
        compose.onNodeWithText("发现舞台").assertIsSelected()
        compose.onNodeWithText("我的舞台").performClick().assertIsSelected()
        compose.onNodeWithText("尚未安装扩展舞台").assertExists()
    }
}
