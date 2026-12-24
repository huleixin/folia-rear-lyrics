package io.github.huleixin.tingyu.minimal.ui

import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.json.JSONObject

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class SoundRecipeFileTest {
    private val fixture = """{"format":"tingyu.sound-recipe","version":1,"name":"夜间配方","params":{"gains":[0,0,0,0,0,0,0,0,0,0],"effects":{"highpass":20,"lowpass":20000,"drive":0.1,"crush":0,"wow":0,"noise":0,"width":1,"space":0,"punch":0},"headroomDb":0}}"""
    @Test fun previewsOnlyAllowedRecipeParams() {
        val preview = SoundRecipeFile.parse(fixture)
        assertEquals("夜间配方", preview.name)
        assertEquals(10, preview.gains.size)
        assertEquals(1, preview.effects)
        assertEquals(fixture, preview.payload)
    }
    @Test fun rejectsInvalidShapeAndUntrustedMetadata() {
        listOf(
            "{}",
            fixture.replace("\"version\":1", "\"version\":2"),
            fixture.replace("\"name\":", "\"privilege\":true,\"name\":"),
            fixture.replace("\"drive\":0.1", "\"drive\":1.1"),
            fixture.replace("\"width\":1", "\"width\":\"1\""),
            fixture + " ".repeat(SoundRecipeFile.MAX_BYTES),
        ).forEach { assertTrue(runCatching { SoundRecipeFile.parse(it) }.isFailure) }
    }
}
