package io.github.huleixin.tingyu

import android.content.Context
import android.content.ContentProvider
import android.content.ContentValues
import android.content.pm.ProviderInfo
import android.database.MatrixCursor
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.OpenableColumns
import androidx.test.core.app.ApplicationProvider
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Robolectric
import org.robolectric.annotation.Config
import java.util.Base64
import java.util.UUID
import java.io.File
import java.io.RandomAccessFile

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[35])
class StandbyMediaTest {
    @Test fun directMotionReassemblesOnlyTheSelectedVideoAndKeepsLegacyReaders() {
        val c = ApplicationProvider.getApplicationContext<Context>()
        val id = UUID.randomUUID().toString()
        val motion = ByteArray(260_003) { (it * 31).toByte() }
        val poster = StandbyMedia.draftFile(c, id, "poster")
        poster.parentFile!!.mkdirs()
        poster.writeBytes(byteArrayOf(1))
        StandbyMedia.draftFile(c, id, "motion").writeBytes(motion)
        val spec = StandbyMedia.defaults().put("id", id).put("motionHash", ThemeRearData.hash(motion))
            .put("motionCrc", ThemeRearData.crc(motion))
        StandbyMedia.save(c, spec)
        try {
            for (direct in listOf(false, true)) {
                val count = if (direct) 2 else 8
                val data = java.io.ByteArrayOutputStream()
                repeat(count) { index ->
                    val p = StandbyMedia.packet(c, id, "motion", index, direct)
                    assertEquals(count, p.getInt("chunks"))
                    assertEquals(ThemeRearData.hash(motion), p.getString("sha256"))
                    data.write(Base64.getDecoder().decode(p.getString("data")))
                }
                assertArrayEquals(motion, data.toByteArray())
            }
        } finally { StandbyMedia.save(c, StandbyMedia.defaults()) }
        assertThrows(IllegalArgumentException::class.java) { StandbyMedia.packet(c, id, "motion", 0, true) }
    }

    @Test @Config(sdk=[26])
    fun importReportsByteProgressOnlyWhenTheProviderKnowsTheSize() {
        val c = ApplicationProvider.getApplicationContext<Context>()
        val authority = "local.tingyu.standby-test"
        val fixture = File(c.cacheDir, "wallpaper-source.jpg")
        c.assets.open(StandbyMedia.DEFAULT_POSTER).use { input -> fixture.outputStream().use { input.copyTo(it) } }
        val provider = Robolectric.buildContentProvider(StandbyImportFixture::class.java)
            .create(ProviderInfo().apply { this.authority = authority }).get()
        provider.source = fixture
        for (knownSize in listOf(true, false)) {
            provider.knownSize = knownSize
            val events = mutableListOf<StandbyMedia.ImportProgress>()
            val draft = StandbyMedia.import(c, Uri.parse("content://$authority/picture"), events::add)
            try {
                val reading = events.filter { it.stage == StandbyMedia.ImportStage.Reading }
                assertEquals(StandbyMedia.ImportStage.Preparing, events.last().stage)
                if (knownSize) {
                    assertEquals(0, reading.first().percent)
                    assertTrue(reading.last().percent!! in 1..99)
                } else assertTrue(reading.all { it.percent == null })
                assertEquals("photo", draft.getString("kind"))
                assertTrue(StandbyMedia.draftFile(c, draft.getString("id"), "poster").isFile)
            } finally { StandbyMedia.discard(c, draft.getString("id")) }
        }
    }

    class StandbyImportFixture : ContentProvider() {
        lateinit var source: File
        var knownSize = true
        override fun onCreate() = true
        override fun getType(uri: Uri) = "image/jpeg"
        override fun query(uri: Uri, projection: Array<out String>?, selection: String?, args: Array<out String>?, sort: String?) =
            MatrixCursor(arrayOf(OpenableColumns.SIZE)).apply { addRow(arrayOf(if (knownSize) source.length() else null)) }
        override fun openFile(uri: Uri, mode: String) = ParcelFileDescriptor.open(source, ParcelFileDescriptor.MODE_READ_ONLY)
        override fun insert(uri: Uri, values: ContentValues?): Uri? = null
        override fun update(uri: Uri, values: ContentValues?, selection: String?, args: Array<out String>?) = 0
        override fun delete(uri: Uri, selection: String?, args: Array<out String>?) = 0
    }

    @Test fun highDefinitionPagesMatchBothRearPanelsAndBoundLargeRequests() {
        for ((width, height) in listOf(904 to 572, 976 to 596)) {
            val plan = StandbyNativePages.plan(width, height, 3933)
            assertEquals(width, plan.width)
            assertEquals(height, plan.height)
            assertEquals(48, plan.frames)
            assertEquals(12, plan.pages)
        }
        val large = StandbyNativePages.plan(3840, 2160, 30_000)
        assertTrue(large.width * large.height <= 976 * 596)
        assertTrue(large.width * 2 <= 3072)
        assertEquals(30, large.pages)
        assertEquals(1, StandbyNativePages.plan(904, 572, 150).pages)
    }

    @Test fun highDefinitionCropUsesTheSavedPosterFraming() {
        val spec = StandbyMedia.defaults().put("width", 1616).put("height", 1080)
            .put("zoom", 2).put("x", .2).put("y", .75)
        val crop = StandbyNativePages.crop(spec, 904, 572)
        assertEquals(.5, crop.width, 1e-6)
        assertEquals(.1, crop.left, 1e-6)
        val expectedHeight = 572.0 / (1080 * 904.0 / 1616 * 2)
        assertEquals(expectedHeight, crop.height, 1e-6)
        assertEquals((1 - expectedHeight) * .75, crop.top, 1e-6)
    }

    @Test fun highDefinitionPagesNeverDeliverABitmapToAod() {
        val c = ApplicationProvider.getApplicationContext<Context>()
        StandbyNativePages.query(c, arrayOf("page", "frames", "bitmap"), false, 1, 904, 572).use {
            assertTrue(it.moveToFirst())
            assertEquals(0, it.getInt(0))
            assertEquals(0, it.getInt(1))
            assertTrue(it.isNull(2))
        }
    }

    @Test fun preparedFirstPageRemainsAvailableAcrossAnAodPause() {
        val c = ApplicationProvider.getApplicationContext<Context>()
        val prefs = c.getSharedPreferences("rear_lyrics", 0)
        prefs.edit().putString("backend", "theme").putBoolean("auto_enabled", true).commit()
        val cache = File(c.noBackupFilesDir, "rear-standby/default/native-pages-v2")
        cache.mkdirs()
        File(cache, "key").writeText("default:bundled:904:572:0.5:0.5:1.0")
        val firstPage = byteArrayOf(1, 2, 3)
        File(cache, "1.jpg").writeBytes(firstPage)
        try {
            val fields = arrayOf("page", "frames", "bitmap", "state")
            repeat(2) {
                StandbyNativePages.query(c, fields, true, 1, 904, 572).use { cursor ->
                    assertTrue(cursor.moveToFirst())
                    assertEquals(1, cursor.getInt(0))
                    assertEquals(72, cursor.getInt(1))
                    assertArrayEquals(firstPage, cursor.getBlob(2))
                    assertEquals("ready", cursor.getString(3))
                }
                StandbyNativePages.query(c, fields, false, 1, 904, 572).use { cursor ->
                    assertTrue(cursor.moveToFirst())
                    assertTrue(cursor.isNull(2))
                }
            }
            assertFalse(File(cache, "2.jpg").exists())
        } finally {
            cache.deleteRecursively()
            prefs.edit().remove("backend").remove("auto_enabled").commit()
        }
    }

    @Test fun nativeStandbyFrameGridKeepsTheSubmittedTimingAndBoundsTheBitmap() {
        val reported = StandbyNativeFrames.plan(1616, 1080, 3933)
        assertEquals(48, reported.frames)
        assertEquals(3933, reported.duration)
        assertEquals(1616.0 / 1080, reported.width.toDouble() / reported.height, .015)
        val portrait = StandbyNativeFrames.plan(1080, 2400, 30_000)
        assertTrue(portrait.width * portrait.stride <= 3072)
        assertTrue(portrait.height * portrait.rows <= 3072)
        assertTrue(portrait.width * portrait.stride * portrait.height * portrait.rows <= 5_000_000)
    }

    @Test fun nativeStandbyAtlasReturnsNoFramesOutsideBrightStandby() {
        val c=ApplicationProvider.getApplicationContext<Context>()
        StandbyNativeFrames.query(c, arrayOf("frames","bitmap"), false).use {
            assertTrue(it.moveToFirst())
            assertEquals(0, it.getInt(0))
            assertTrue(it.isNull(1))
        }
    }
    @Test fun cachedFallbackDeliversAnAnimatedWebpForTheSavedVideoOnly() {
        val c=ApplicationProvider.getApplicationContext<Context>()
        val id=UUID.randomUUID().toString()
        val spec=StandbyMedia.defaults().put("id",id).put("loop",false)
        val poster=StandbyMedia.draftFile(c,id,"poster")
        poster.parentFile!!.mkdirs()
        poster.writeBytes(byteArrayOf(1))
        StandbyMedia.draftFile(c,id,"motion").writeBytes(byteArrayOf(2))
        val hash="fixture-source"
        spec.put("motionHash",hash)
        StandbyMedia.save(c,spec)
        try {
            val fallback=File(poster.parentFile,"fallback.webp")
            RandomAccessFile(fallback,"rw").use {
                val writer=StandbyWebpWriter(it,2,2)
                writer.frame(Base64.getDecoder().decode("UklGRjoAAABXRUJQVlA4IC4AAACQAQCdASoCAAIAAQAcJaACdLoAA5gA/vCwN/4DdfFtMv/ziL/5l5/5l5/zcAAA"),120)
                writer.frame(Base64.getDecoder().decode("UklGRjwAAABXRUJQVlA4IDAAAAAQAgCdASoCAAIAAQAcJaACdLoB+AH4AAPIAP7vKUf+/aXB+4/+m3/3T0hA0f8lAAA="),150)
                writer.finish()
            }
            val encoded=fallback.readBytes()
            val receipt=StandbyMedia.checksum(encoded).put("source",hash)
            File(poster.parentFile,"fallback.json").writeText(receipt.toString())
            val packet=StandbyMedia.packet(c,id,"fallback",0)
            val restored=Base64.getDecoder().decode(packet.getString("data"))
            assertArrayEquals(encoded,restored)
            assertEquals(receipt.getString("sha256"),packet.getString("sha256"))
            assertEquals(270L,StandbyAnimation.inspect(restored)!!.duration)
            assertFalse(StandbyMedia.current(c).getBoolean("loop"))
            assertThrows(IllegalArgumentException::class.java){StandbyMedia.packet(c,"default","fallback",0)}
        } finally {
            StandbyMedia.save(c,StandbyMedia.defaults())
        }
    }
    @Test fun detectsBothAnimationContainersAndPreservesFrameTiming(){
        for((encoded,mime) in listOf("R0lGODlhAgACAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEBAAAh+QQADAAAACwAAAAAAgACAAAIBgABCAQQEAAh+QQBDwABACwAAAAAAgACAIEAAP8AAAAAAAAAAAAIBgABCAQQEAA7" to "image/gif","UklGRsQAAABXRUJQVlA4WAoAAAACAAAAAQAAAQAAQU5JTQYAAAAAAAAAAQBBTk1GSgAAAAAAAAAAAAEAAAEAAHgAAAJWUDggMgAAADABAJ0BKgIAAgABQCYloAADcAD+8ut///mwP/bz/wR6Af//0uD//pcH//S4P/SkAAAAQU5NRkYAAAAAAAAAAAABAAABAACWAAAAVlA4IC4AAAA0AQCdASoCAAIAAAAmJaAAA3AA/vtV4///S4P/+lwf/9Lg/9Lg//rV5Vesq6AA" to "image/webp")){
            val a=StandbyAnimation.inspect(Base64.getDecoder().decode(encoded))!!
            assertEquals(mime,a.mime)
            assertEquals(270L,a.duration)
            val reparsed=StandbyAnimation.inspect(a.data)!!
            assertArrayEquals(a.data,reparsed.data)
        }
    }
    @Test fun readOnlyCommittedLocalAssetAndRestoreDefaults(){
        val c=ApplicationProvider.getApplicationContext<Context>()
        val s=StandbyMedia.defaults().put("id",UUID.randomUUID().toString()).put("kind","photo").put("loop",false).put("zoom",1.8)
        val bytes=ByteArray(41111){it.toByte()}
        val poster=StandbyMedia.draftFile(c,s.getString("id"),"poster")
        poster.parentFile!!.mkdirs();poster.writeBytes(bytes)
        s.put("posterHash",ThemeRearData.hash(bytes)).put("posterCrc",ThemeRearData.crc(bytes))
        assertThrows(IllegalArgumentException::class.java){StandbyMedia.packet(c,s.optString("id"),"poster",0)}
        StandbyMedia.save(c,s)
        assertEquals(1.8,StandbyMedia.current(c).getDouble("zoom"),0.0)
        val packets=(0..1).map{StandbyMedia.packet(c,s.optString("id"),"poster",it)}
        assertArrayEquals(bytes,packets.map{Base64.getDecoder().decode(it.getString("data"))}.reduce { a,b -> a+b })
        assertThrows(IllegalArgumentException::class.java){StandbyMedia.packet(c,s.optString("id"),"poster",2)}
        StandbyMedia.save(c,StandbyMedia.defaults())
        assertEquals("default",StandbyMedia.current(c).getString("id"))
        assertFalse(poster.exists())
        assertThrows(IllegalArgumentException::class.java){StandbyMedia.packet(c,s.optString("id"),"poster",0)}
    }
}

