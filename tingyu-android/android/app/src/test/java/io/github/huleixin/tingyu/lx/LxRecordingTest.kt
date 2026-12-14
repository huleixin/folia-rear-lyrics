package io.github.huleixin.tingyu.lx

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class LxRecordingTest {
    private val levels = listOf("128k", "320k", "flac")
    private fun info(data: String, source: String = "tx", id: String = "m") =
        LxPlatform.musicInfo(source, "lx-$source", id, "fixture", "artist", "album", 121, "", data, levels)

    @Test fun recordingVariants() {
        for (n in 1..3) {
            val map = JSONObject()
            levels.take(n).forEach { map.put(it, JSONObject().put("type",it)) }
            val row = info(JSONObject().put("_qualitys",map).put("mediaMid","f").put("songId",42).toString())
            assertEquals(n, row.getJSONArray("types").length())
            assertEquals(n, row.getJSONObject("_types").length())
            assertEquals("f",row.getString("strMediaMid"))
            assertEquals(42,row.get("songId"))
            assertEquals("m",row.get("songmid"))
            assertEquals("2:01",row.get("interval"))
            val available=LxPlatform.attemptsFor("lossless",levels,true)
            assertEquals(levels[n-1],LxPlatform.recordingAttempts(available,row,true).first())
            assertEquals("flac",LxPlatform.recordingAttempts(listOf("flac"),row,false).single())
            assertEquals("hires",LxPlatform.recordingAttempts(listOf("hires")+available,row,true).first())
        }
        val unknown=info("{}")
        assertEquals(0, unknown.getJSONObject("_types").length())
        assertEquals("flac",LxPlatform.recordingAttempts(levels.reversed(),unknown,true).first())
        val kg=info("""{"hash":"base","types":[{"type":"320k","hash":"hq"}]}""","kg")
        assertEquals("hq",kg.getJSONObject("_types").getJSONObject("320k").get("hash"))
        assertEquals(123L,(info("{}","wy","123").get("songmid") as Number).toLong())
        val mg=info("""{"songMid":"song","copyrightId":"cr","lrcUrl":"l","mrcUrl":"m","trcUrl":"t"}""","mg")
        assertEquals("song",mg.get("songmid"))
        assertEquals("m",mg.getJSONObject("meta").get("mrcUrl"))
    }
}
