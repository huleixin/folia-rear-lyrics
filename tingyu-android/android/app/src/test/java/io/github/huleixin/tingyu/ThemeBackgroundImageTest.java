package io.github.huleixin.tingyu;

import android.graphics.*;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class ThemeBackgroundImageTest {
    @After public void reset() { ThemeRearData.clear(); }

    private static JSONObject config(String source, int zoom) throws Exception {
        JSONObject landscape = new JSONObject().put("fit", "cover").put("zoom", zoom);
        JSONObject framing = new JSONObject().put("landscape", landscape);
        JSONObject tuning = new JSONObject().put("customImageFraming", framing);
        JSONObject background = new JSONObject().put("mode", "monet")
            .put("monet", new JSONObject().put("tuning", tuning))
            .put("customImage", new JSONObject().put("url", source));
        return new JSONObject().put("background", background).put("visualizerMode", "monet").put("rearQuality", "max");
    }

    private static String project(JSONObject saved) throws Exception {
        JSONObject copy = new JSONObject(saved.toString());
        ThemeRearData.projectBackground(copy);
        String url = copy.getJSONObject("background").getJSONObject("customImage").getString("url");
        assertTrue(url.startsWith("theme-resource:"));
        return url.substring(15);
    }

    private static String bounds(String key) {
        byte[] bytes = ThemeRearData.resource(key);
        assertNotNull(bytes);
        assertTrue(bytes.length <= 2 * 1024 * 1024);
        BitmapFactory.Options opts = new BitmapFactory.Options();
        opts.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
        return opts.outWidth + "x" + opts.outHeight;
    }

    @Test public void oldSourceRebuildsAtCoverSizeAndSurvivesTrackChurn() throws Exception {
        Bitmap src = Bitmap.createBitmap(1200, 1600, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(src);
        canvas.drawColor(Color.WHITE);
        Paint ink = new Paint();
        ink.setTextSize(30);
        for (int y=0; y<1600; y+=4) canvas.drawLine(0, y, 580, y, ink);
        canvas.drawText("DETAIL 0123456789", 630, 800, ink);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        assertTrue(src.compress(Bitmap.CompressFormat.PNG, 100, out));
        src.recycle();
        String source = "data:image/png;base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP);
        var old = ThemeRearData.class.getDeclaredMethod("imageResource", String.class);
        old.setAccessible(true);
        String before = bounds((String)old.invoke(null, source));
        JSONObject saved = config(source, 1);
        String id = project(saved);
        String after = bounds(id);
        String zoomed = bounds(project(config(source, 2)));
        System.out.println("1200x1600 cover old=" + before + " projected=" + after + " zoom2=" + zoomed);
        assertEquals("732x976", before);
        assertEquals("976x1301", after);
        assertEquals("1200x1600", zoomed);
        assertEquals(id, project(saved.put("rearQualityLimited", true)));
        byte[] pinned = ThemeRearData.resource(id);
        for (int i=0;i<40;i++) ThemeRearData.store(new byte[]{(byte)i});
        assertSame(pinned, ThemeRearData.resource(project(saved)));
        ThemeRearData.clear();
        assertEquals(id, project(saved));
        assertEquals(source, saved.getJSONObject("background").getJSONObject("customImage").getString("url"));
        JSONObject bad = config("data:image/png;base64,AA==", 1);
        ThemeRearData.projectBackground(bad);
        assertFalse(bad.getJSONObject("background").has("customImage"));
    }

    @Test public void zoomHonorsSourceBoundsAndQuality() throws Exception {
        JSONObject bg = config("", 2).getJSONObject("background");
        assertEquals(1952, ThemeBackgroundImage.targetWidth(2400,3200,bg,"monet","max"));
        assertEquals(1367, ThemeBackgroundImage.targetWidth(2400,3200,bg,"monet","eco"));
        assertEquals(400, ThemeBackgroundImage.targetWidth(400,720,bg,"monet","auto"));
    }
}
