package io.github.huleixin.tingyu;
import android.graphics.*;import org.junit.*;import org.junit.runner.RunWith;import org.robolectric.RobolectricTestRunner;import org.robolectric.annotation.Config;import java.io.ByteArrayOutputStream;import static org.junit.Assert.*;
@RunWith(RobolectricTestRunner.class) @Config(sdk=35)
public class ThemeRearArtworkTest {
 @Test public void onlyCurrentImmutableThumbnailCanBeRead(){Bitmap source=Bitmap.createBitmap(240,160,Bitmap.Config.ARGB_8888);source.eraseColor(Color.WHITE);ByteArrayOutputStream out=new ByteArrayOutputStream();source.compress(Bitmap.CompressFormat.PNG,100,out);ThemeRearArtwork.update("owner-one",out.toByteArray());String key=ThemeRearArtwork.key();assertTrue(key.matches("[0-9a-f]{64}"));byte[] data=ThemeRearArtwork.bytes(key);assertNotNull(data);Bitmap thumb=BitmapFactory.decodeByteArray(data,0,data.length);assertEquals(128,thumb.getWidth());assertEquals(128,thumb.getHeight());assertNull(ThemeRearArtwork.bytes("/data/user/private"));ThemeRearArtwork.update("owner-one",new byte[]{0});assertSame(data,ThemeRearArtwork.bytes(key));ThemeRearArtwork.clear();assertNull(ThemeRearArtwork.bytes(key));source.recycle();thumb.recycle();}
 @Test public void failedArtworkDoesNotKeepPreviousSong(){ThemeRearArtwork.update("missing",new byte[]{0});assertEquals("",ThemeRearArtwork.key());}
}
