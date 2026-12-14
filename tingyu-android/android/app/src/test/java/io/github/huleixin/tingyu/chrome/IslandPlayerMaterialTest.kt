package io.github.huleixin.tingyu.chrome

import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.lerp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import org.junit.Assert.*
import org.junit.Test

class IslandPlayerMaterialTest {
    @Test fun fallbackKeepsTheCurrentHueAndContrastWhenPaletteIsLate() {
        val pale = IslandPlayerMaterial.songField(Color(0xffffd5dc))
        val deep = IslandPlayerMaterial.songField(Color(0xff452022))
        assertTrue(pale.first().luminance() > deep.first().luminance())
        for (field in listOf(pale, deep)) {
            assertTrue(field.all { it.alpha == 1f && it.red > it.blue })
            assertTrue(field.first().luminance() > field.last().luminance())
            assertTrue(1.05f / (field.last().luminance() + .05f) > 4.5f)
        }
    }

    @Test fun glassAndControlsReturnAlongTheSameGeometry() {
        val capsule = Rect(50f,1342f,670f,1436f)
        val screen = Rect(0f,0f,720f,1600f)
        for (index in 0..100) {
            val p = index / 100f
            val enter = IslandPlayerMaterial.expansion(capsule, lerp(capsule,screen,p),screen.height)
            val exit = IslandPlayerMaterial.expansion(capsule, lerp(screen,capsule,1f-p),screen.height)
            assertEquals(p,enter,.0001f)
            assertEquals(IslandPlayerMaterial.controls(enter),IslandPlayerMaterial.controls(exit),.0001f)
            assertEquals(IslandPlayerMaterial.flow(enter),IslandPlayerMaterial.flow(exit),.0001f)
            assertEquals(IslandPlayerMaterial.glass(enter),IslandPlayerMaterial.glass(exit),.0001f)
            if (index<=2) {
                assertEquals(1f,IslandPlayerMaterial.controls(enter),.0001f)
                assertTrue(IslandPlayerMaterial.glass(enter)>.97f)
            }
            if (index>=20) {
                assertEquals(0f,IslandPlayerMaterial.controls(enter),.0001f)
                assertEquals(0f,IslandPlayerMaterial.glass(enter),.0001f)
            }
            if (index>=50) assertEquals(1f,IslandPlayerMaterial.flow(enter),.0001f)
        }
    }
}
