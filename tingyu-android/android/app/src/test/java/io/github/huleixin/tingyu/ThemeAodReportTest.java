package io.github.huleixin.tingyu;
import android.net.Uri;import org.junit.*;import static org.junit.Assert.*;
@org.junit.runner.RunWith(org.robolectric.RobolectricTestRunner.class) @org.robolectric.annotation.Config(sdk=35)
public class ThemeAodReportTest {
 private static final String BASE="content://io.github.huleixin.tingyu.theme/aod-report?event=probe-property&build=tingyu-theme-1.1.2-test-maml&engine=probe-folme&row=123:4&phase=.5&x=600&source=provider-row";
 @Test public void recordsPropertiesWithoutClaimingFrames()throws Exception{org.json.JSONObject r=ThemeAodReport.decode(Uri.parse(BASE));assertEquals("probe-folme",r.getString("engine"));assertEquals(.5,r.getDouble("phase"),.001);assertEquals("unavailable",r.getString("frameSubmission"));assertEquals("unverified",r.getString("physicalFrame"));assertTrue(r.getLong("receivedElapsedMs")>=0);}
 @Test public void legacyThemeReportsRemainCompatible()throws Exception{assertEquals("legacy",ThemeAodReport.decode(Uri.parse("content://x/aod-report?event=start&build=tingyu-theme-1.1.1-x-maml")).getString("engine"));}
 @Test public void rejectsUnboundedAndUnrecognizedFields(){assertThrows(Exception.class,()->ThemeAodReport.decode(Uri.parse(BASE+"&time=Infinity")));assertThrows(Exception.class,()->ThemeAodReport.decode(Uri.parse(BASE.replace("probe-folme","arbitrary"))));assertThrows(Exception.class,()->ThemeAodReport.decode(Uri.parse(BASE.replace("123:4","private-file"))));}
}
