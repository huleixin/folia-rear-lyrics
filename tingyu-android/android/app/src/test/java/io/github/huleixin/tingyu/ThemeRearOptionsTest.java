package io.github.huleixin.tingyu;

import android.content.Context;
import android.database.ContentObserver;
import android.net.Uri;
import androidx.test.core.app.ApplicationProvider;
import org.json.JSONObject;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class) @Config(sdk=35)
public class ThemeRearOptionsTest {
    private Context context;
    @Before public void prepare(){
        context=ApplicationProvider.getApplicationContext();
        context.getSharedPreferences("rear_theme",0).edit().clear().commit();
        context.getSharedPreferences("rear_lyrics",0).edit().clear().putString("backend","theme").commit();
    }
    @Test public void writesReceiptAndNotifiesThemeAfterThePreferenceIsStored()throws Exception{
        final String[] observed={null};
        ContentObserver observer=new ContentObserver(null){@Override public void onChange(boolean self,Uri uri){observed[0]=ThemeRearOptions.displayMode(context);}};
        context.getContentResolver().registerContentObserver(Uri.parse("content://"+ThemeRearRuntime.AUTH+"/aod"),false,observer);
        try{
            JSONObject result=ThemeRearOptions.update(context,new JSONObject().put("aodDisplayMode","stage"));
            assertEquals("stage",result.getString("themeAodDisplayMode"));
            assertEquals("stage",observed[0]);
            Context reopened=context.createPackageContext(context.getPackageName(),0);
            assertEquals("stage",ThemeRearOptions.displayMode(reopened));
        }finally{context.getContentResolver().unregisterContentObserver(observer);}
    }
    @Test public void disablingAndOtherOptionsRetainTheExclusiveUserChoice()throws Exception{
        assertEquals("simple",ThemeRearOptions.displayMode(context));
        ThemeRearOptions.update(context,new JSONObject().put("aod",true).put("aodDisplayMode","stage"));
        assertFalse(ThemeRearOptions.update(context,new JSONObject().put("aod",false)).getBoolean("themeAod"));
        ThemeRearOptions.update(context,new JSONObject().put("diagnostics",true));
        assertEquals("stage",ThemeRearOptions.update(context,new JSONObject().put("aod",true)).getString("themeAodDisplayMode"));
        assertEquals("simple",ThemeRearOptions.update(context,new JSONObject().put("aodDisplayMode","simple")).getString("themeAodDisplayMode"));
    }
    @Test public void rejectsAnInvalidChoiceBeforeWritingAnyPreference()throws Exception{
        ThemeRearOptions.update(context,new JSONObject().put("aod",true).put("aodDisplayMode","stage"));
        try{ThemeRearOptions.update(context,new JSONObject().put("aod",false).put("aodDisplayMode","both"));fail();}catch(IllegalArgumentException expected){}
        assertTrue(context.getSharedPreferences("rear_theme",0).getBoolean("aod",false));
        assertEquals("stage",ThemeRearOptions.displayMode(context));
    }
}
