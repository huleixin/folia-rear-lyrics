package io.github.huleixin.tingyu;
import org.junit.*;import org.json.JSONObject;import static org.junit.Assert.*;
@org.junit.runner.RunWith(org.robolectric.RobolectricTestRunner.class) @org.robolectric.annotation.Config(sdk=35)
public class ThemeRearPackagesTest {
 @Test public void compatibilityRequiresProtocolAndMinimumApp()throws Exception{JSONObject m=new JSONObject().put("protocolVersion",ThemeRearBuild.PROTOCOL).put("minVersionCode",BuildConfig.VERSION_CODE);assertTrue(ThemeRearPackages.compatible(m));m.put("minVersionCode",BuildConfig.VERSION_CODE+1);assertFalse(ThemeRearPackages.compatible(m));m.put("minVersionCode",1).put("protocolVersion",99);assertFalse(ThemeRearPackages.compatible(m));assertFalse(ThemeRearPackages.compatible(new JSONObject()));}
 @Test public void stableHistorySelectionPreservesOlderHostAndPrefersCompatibleFuture()throws Exception{JSONObject m=new JSONObject().put("channel","stable").put("protocolVersion",2).put("minVersionCode",595).put("themeVersion","1.2.28");assertTrue(ThemeRearPackages.preferPublishedTheme(m,599));assertFalse(ThemeRearPackages.preferPublishedTheme(m,608));m.put("themeVersion","1.2.31").put("minVersionCode",603);assertTrue(ThemeRearPackages.preferPublishedTheme(m,608));assertFalse(ThemeRearPackages.preferPublishedTheme(m,599));m.put("themeVersion","1.2.32");assertTrue(ThemeRearPackages.preferPublishedTheme(m,608));m.put("minVersionCode",609);assertFalse(ThemeRearPackages.preferPublishedTheme(m,608));m.put("minVersionCode",603).put("channel","private_beta");assertFalse(ThemeRearPackages.preferPublishedTheme(m,608));}
 @Test public void newerPublicThemeRemainsAvailableWithOldPrivateSubscription()throws Exception{JSONObject pub=new JSONObject().put("channel","stable").put("protocolVersion",2).put("minVersionCode",608).put("themeVersion","1.2.32");JSONObject beta=new JSONObject().put("channel","private_beta").put("protocolVersion",2).put("minVersionCode",603).put("themeVersion","1.2.31");assertSame(pub,ThemeRearPackages.selectThemeForHost(pub,beta,608));assertSame(beta,ThemeRearPackages.selectThemeForHost(pub,beta,607));beta.put("themeVersion","1.2.33").put("minVersionCode",608);assertSame(beta,ThemeRearPackages.selectThemeForHost(pub,beta,608));beta.put("minVersionCode",609);assertSame(pub,ThemeRearPackages.selectThemeForHost(pub,beta,608));assertSame(pub,ThemeRearPackages.selectThemeForHost(pub,null,608));assertNull(ThemeRearPackages.selectThemeForHost(null,null,608));}
 @Test public void exactStable138HistoryRespectsHostAndImmutableReviewedBuild()throws Exception{
   JSONObject m=new JSONObject().put("channel","stable").put("protocolVersion",2).put("minVersionCode",616).put("themeVersion","1.2.38")
       .put("themeBuildId",ThemeWorkshopProjection.MAML_138).put("sha256","5366c5d5016be9496e0e31802ada18c0f58379637db9bd5ec5683ed43aa2f563");
   assertFalse(ThemeRearPackages.exactStableTheme138History(m,615));assertTrue(ThemeRearPackages.exactStableTheme138History(m,616));assertTrue(ThemeRearPackages.exactStableTheme138History(m,617));
   m.put("minVersionCode",615);assertFalse(ThemeRearPackages.exactStableTheme138History(m,617));m.put("minVersionCode",616).put("channel","private_beta");assertFalse(ThemeRearPackages.exactStableTheme138History(m,617));
   m.put("channel","stable").put("themeBuildId","wrong");assertFalse(ThemeRearPackages.exactStableTheme138History(m,617));m.put("themeBuildId",ThemeWorkshopProjection.MAML_138).put("sha256","000");assertFalse(ThemeRearPackages.exactStableTheme138History(m,617));
 }
 @Test public void exactStable139HistoryIs627OnlyAndPinsCompleteCnbIdentity()throws Exception{
   JSONObject m=new JSONObject().put("channel","stable").put("protocolVersion",2).put("minVersionCode",627).put("themeVersion","1.2.39")
       .put("themeBuildId",ThemeWorkshopProjection.MAML_139).put("rendererVersion",ThemeWorkshopProjection.JS_139)
       .put("sha256","009a8700bc346d17ad22b62dd727da0e74cf21a8b1ea6c6afcdb65124d90ce84").put("fileSize",11424418)
       .put("downloadUrl","https://cnb.cool/tingyu-2026/releases/-/releases/download/theme-v1.2.39/tingyu-theme-1.2.39.zip");
   assertFalse(ThemeRearPackages.exactStableTheme139History(m,626));assertTrue(ThemeRearPackages.exactStableTheme139History(m,627));
   assertFalse(ThemeRearPackages.exactStableTheme139History(new JSONObject(m.toString()).put("minVersionCode",619),627));
   assertFalse(ThemeRearPackages.exactStableTheme139History(new JSONObject(m.toString()).put("channel","private_beta"),627));
   assertFalse(ThemeRearPackages.exactStableTheme139History(new JSONObject(m.toString()).put("rendererVersion",ThemeWorkshopProjection.JS_138),627));
   assertFalse(ThemeRearPackages.exactStableTheme139History(new JSONObject(m.toString()).put("sha256","wrong"),627));
   assertFalse(ThemeRearPackages.exactStableTheme139History(new JSONObject(m.toString()).put("fileSize",11424417),627));
   assertFalse(ThemeRearPackages.exactStableTheme139History(new JSONObject(m.toString()).put("downloadUrl","https://github.com/fixture.zip"),627));
 }
}
