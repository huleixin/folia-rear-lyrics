package io.github.huleixin.tingyu.chrome

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Base64
import io.github.huleixin.tingyu.workshop.validateWorkshopPreviewWebP
import java.io.ByteArrayOutputStream
import java.security.MessageDigest
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk=[34])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class WorkshopPreviewDecodeTest {
    private val actual = mapOf(
        "huanjing.webp" to "4ca53340afff409d758da6263ff0c701b25ead5c18c0868da7b92080fc775e10",
        "pixel-journey.webp" to "35d5311b32f586cdfe254eec653a03616440160cbbca6e60e51e8d34d7354a2f",
        "moonfall.webp" to "d4e6cdf131e8a345fc26394d8375195c58a9acfb255d2dd23930c1deac12b5c6",
        "sweet-lyrics.webp" to "10be8ba10befb8a28fb750d335759a2313ef1647bbc028452dd66ca7bdb250c6",
    )
    private fun realPreview(name:String):ByteArray = requireNotNull(javaClass.getResourceAsStream("/workshop-preview/$name")).use{it.readBytes()}.also{assertEquals("pinned renderer preview bytes",actual.getValue(name),hash(it))}
    private fun fixture(w:Int=320,h:Int=200):ByteArray {
        val bitmap=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888)
        bitmap.eraseColor(0xffa4c4e5.toInt())
        val output=ByteArrayOutputStream()
        assertTrue(bitmap.compress(Bitmap.CompressFormat.WEBP_LOSSY,80,output))
        bitmap.recycle();return output.toByteArray()
    }
    private fun encoded(bytes:ByteArray)=Base64.encodeToString(bytes,Base64.NO_WRAP)
    private fun hash(bytes:ByteArray)=MessageDigest.getInstance("SHA-256").digest(bytes).joinToString(""){"%02x".format(it.toInt() and 255)}
    private fun diagnostic(bytes:ByteArray):String {
        val envelope=runCatching{validateWorkshopPreviewWebP(bytes)}.exceptionOrNull()?.message?:"accepted"
        val bounds=BitmapFactory.Options().apply{inJustDecodeBounds=true}; BitmapFactory.decodeByteArray(bytes,0,bytes.size,bounds)
        val raw=BitmapFactory.decodeByteArray(bytes,0,bytes.size)
        val dims="${raw?.width}x${raw?.height}";raw?.recycle()
        return "bytes=${bytes.size} magic=${bytes.take(24).joinToString(""){"%02x".format(it.toInt() and 255)}} native=$envelope bounds=${bounds.outWidth}x${bounds.outHeight}/${bounds.outMimeType} actual=$dims"
    }
    @Test fun validStaticWebpAndCacheDoNotTrustTamperedInput() {
        for((name,sha) in actual){
            val bytes=realPreview(name);val b64=encoded(bytes)
            validateWorkshopPreviewWebP(bytes)
            val first=decodeWorkshopPreview("image/webp",320,200,sha,b64)
            assertNotNull("$name ${diagnostic(bytes)}",first);assertEquals(320,first!!.width);assertEquals(200,first.height)
            assertSame(first,decodeWorkshopPreview("image/webp",320,200,sha,b64))
            val tampered=bytes.copyOf().apply{this[lastIndex]=(this[lastIndex].toInt() xor 1).toByte()}
            assertNull(decodeWorkshopPreview("image/webp",320,200,sha,encoded(tampered)))
            assertNull(decodeWorkshopPreview("image/webp",320,200,sha,b64+"\n"))
        }
    }
    @Test fun generatedBitmapCodecRespectsSameNativePolicy() {
        // Test platform-generated fixture too. Explicitly report the actual codec/header so a
        // Robolectric compressor format discrepancy cannot silently masquerade as a renderer bug.
        val bytes=fixture();val message=diagnostic(bytes);println("Generated preview: $message")
        val enveloped=runCatching{validateWorkshopPreviewWebP(bytes)}.isSuccess
        val decoded=decodeWorkshopPreview("image/webp",320,200,hash(bytes),encoded(bytes))
        if(enveloped) assertNotNull(message,decoded) else assertNull(message,decoded)
    }
    @Test fun wrongBoundsAndTrailingPayloadRejected() {
        val bytes=fixture(640,400);assertNull(decodeWorkshopPreview("image/webp",320,200,hash(bytes),encoded(bytes)))
        val valid=realPreview("huanjing.webp");val trailing=valid+byteArrayOf(1,2,3,4)
        assertNull(decodeWorkshopPreview("image/webp",320,200,hash(trailing),encoded(trailing)))
        assertNull(decodeWorkshopPreview("image/png",320,200,hash(valid),encoded(valid)))
        assertNull(decodeWorkshopPreview("image/webp",320,200,hash(valid),"A".repeat(32772)))
    }
}
