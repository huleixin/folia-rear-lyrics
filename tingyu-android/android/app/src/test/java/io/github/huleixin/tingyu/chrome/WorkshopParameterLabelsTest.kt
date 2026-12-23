package io.github.huleixin.tingyu.chrome

import org.junit.Assert.*
import org.junit.Test

class WorkshopParameterLabelsTest {
    @Test fun realSceneLabelsAndColorControl() {
        val id="ext:cloudy.huanjing"
        assertEquals("布景选择",WorkshopParameterLabels.field(id,"sceneSet").title)
        assertEquals("场景",WorkshopParameterLabels.field(id,"sceneSet").group)
        assertEquals(setOf("auto","note","strands","clip","cycle"),WorkshopParameterLabels.field(id,"sceneSet").choices.keys)
        assertEquals("%",WorkshopParameterLabels.field(id,"lyricScale").unit)
        assertEquals("纸面",WorkshopParameterLabels.field(id,"accentColor").group)
    }
    @Test fun pixelPoolsAreNamedAndNumericalOptionsPreserveOriginalIds() {
        val id="ext:zilux.pixel-journey"
        assertEquals(listOf("踩字冒险","像素爆破","世界漫游"),WorkshopParameterLabels.pool(id,"acts"))
        assertEquals(listOf("落日海港","萤火森林","云上风车","霓虹雨巷","深海遗迹","星河彼岸"),WorkshopParameterLabels.pool(id,"scenes"))
        assertEquals(setOf("0","1","2","3"),WorkshopParameterLabels.field(id,"camera").choices.keys)
        assertEquals("标准",WorkshopParameterLabels.field(id,"detail").choices["1"])
    }
    @Test fun moonGroupsAndSweetLabels() {
        val id="ext:folium.moonfall"
        assertEquals("镜头",WorkshopParameterLabels.field(id,"zoom").group)
        assertEquals("省电",WorkshopParameterLabels.field(id,"quality").choices["0"])
        assertTrue(WorkshopParameterLabels.field(id,"entrance").unit.contains("ms"))
        assertEquals("下一句",WorkshopParameterLabels.field("ext:wjk.sweet-lyrics","nextLine").title)
    }
}
