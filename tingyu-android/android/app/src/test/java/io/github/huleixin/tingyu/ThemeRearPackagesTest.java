package io.github.huleixin.tingyu;
import org.junit.*;import org.json.JSONObject;import static org.junit.Assert.*;
@org.junit.runner.RunWith(org.robolectric.RobolectricTestRunner.class) @org.robolectric.annotation.Config(sdk=35)
public class ThemeRearPackagesTest {
 @Test public void compatibilityRequiresProtocolAndMinimumApp()throws Exception{JSONObject m=new JSONObject().put("protocolVersion",ThemeRearBuild.PROTOCOL).put("minVersionCode",BuildConfig.VERSION_CODE);assertTrue(ThemeRearPackages.compatible(m));m.put("minVersionCode",BuildConfig.VERSION_CODE+1);assertFalse(ThemeRearPackages.compatible(m));m.put("minVersionCode",1).put("protocolVersion",99);assertFalse(ThemeRearPackages.compatible(m));assertFalse(ThemeRearPackages.compatible(new JSONObject()));}
}
