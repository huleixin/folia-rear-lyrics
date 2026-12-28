package io.github.huleixin.tingyu;
import static org.junit.Assert.*;
import org.junit.Test;
import org.json.JSONObject;
public class ThemeWorkshopProjectionTest {
 @Test public void fourthBatchExact139TripletRejectsOldOrMixedProfiles()throws Exception{
  assertTrue(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_139,ThemeWorkshopProjection.HTML_139,ThemeWorkshopProjection.JS_139,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_139,ThemeWorkshopProjection.HTML_138,ThemeWorkshopProjection.JS_139,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_139,ThemeWorkshopProjection.HTML_139,ThemeWorkshopProjection.JS_138,2,1));
  assertFalse(ThemeWorkshopProjection.exactTheme139Build(ThemeWorkshopProjection.MAML_138));
  assertNull(ThemeWorkshopProjection.nativeProfile("tingyu-theme-1.2.39-000000000000-maml",2));
  JSONObject m=new JSONObject().put("id","ext:tingyu.letterpress").put("schemaVersion",2).put("hostApi",2).put("entryType","declarative-v2").put("versionCode",1).put("minAppVersionCode",618).put("access","pro").put("license","AGPL-3.0");
  assertTrue(ThemeWorkshopProjection.acceptsThemePackage(m,new JSONObject().put("renderer","letterpress-dom-v1")));
  assertFalse(ThemeWorkshopProjection.acceptsThemePackage(new JSONObject(m.toString()).put("minAppVersionCode",617),null));
 }
 @Test public void exact138TripletRejectsMixedProfiles(){
  assertTrue(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_138,ThemeWorkshopProjection.HTML_138,ThemeWorkshopProjection.JS_138,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_138,ThemeWorkshopProjection.HTML_137,ThemeWorkshopProjection.JS_138,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_138,ThemeWorkshopProjection.HTML_138,ThemeWorkshopProjection.JS_137,2,1));
  assertEquals(ThemeWorkshopProjection.MAML_138,ThemeWorkshopProjection.nativeProfile(ThemeWorkshopProjection.MAML_138,2));
  assertNull(ThemeWorkshopProjection.nativeProfile("tingyu-theme-1.2.38-000000000000-maml",2));
 }
 @Test public void exact137TripletRejectsMixedProfiles(){
  assertTrue(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_137,ThemeWorkshopProjection.HTML_137,ThemeWorkshopProjection.JS_137,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_137,ThemeWorkshopProjection.HTML_136,ThemeWorkshopProjection.JS_137,2,1));
 }
 @Test public void contrastThemeRequiresMatchingTriplet(){
  assertTrue(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_136,ThemeWorkshopProjection.HTML_136,ThemeWorkshopProjection.JS_136,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_136,ThemeWorkshopProjection.HTML_135,ThemeWorkshopProjection.JS_136,2,1));
 }

 @Test public void rearReadingThemeRequiresMatchingTriplet(){
  assertTrue(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_134,ThemeWorkshopProjection.HTML_134,ThemeWorkshopProjection.JS_134,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_134,ThemeWorkshopProjection.HTML_133,ThemeWorkshopProjection.JS_134,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_134,ThemeWorkshopProjection.HTML_134,ThemeWorkshopProjection.JS_133,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_134,ThemeWorkshopProjection.HTML_134,ThemeWorkshopProjection.JS_134,2,2));
 }
 @Test public void thirdBatchNeedsMatchingCompiledManifestAndExact133Receipt()throws Exception{
  assertTrue(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_133,ThemeWorkshopProjection.HTML_133,ThemeWorkshopProjection.JS_133,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_133,ThemeWorkshopProjection.HTML_132,ThemeWorkshopProjection.JS_133,2,1));
  JSONObject m=new JSONObject().put("id","ext:tingyu.cinerama").put("schemaVersion",2).put("hostApi",2).put("entryType","declarative-v2").put("versionCode",1).put("minAppVersionCode",610).put("access","pro").put("license","AGPL-3.0");
  assertTrue(ThemeWorkshopProjection.acceptsThemePackage(m,new JSONObject().put("renderer","cinerama-dom-v1")));
  assertFalse(ThemeWorkshopProjection.acceptsThemePackage(m,new JSONObject().put("renderer","lyrics-geometry-v1")));
  assertFalse(ThemeWorkshopProjection.acceptsThemePackage(new JSONObject(m.toString()).put("minAppVersionCode",609),null));
  assertFalse(ThemeWorkshopProjection.acceptsThemePackage(new JSONObject(m.toString()).put("versionCode",2),null));
  assertFalse(ThemeWorkshopProjection.genericId("ext:tingyu.cinerama"));
 }
 @Test public void exactBuildTripletAndAbiOnly(){
  String m=ThemeWorkshopProjection.MAML,h=ThemeWorkshopProjection.HTML,j=ThemeWorkshopProjection.JS;
  assertTrue(ThemeWorkshopProjection.exactReceipt(m,h,j,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(m,h,j,1,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(m,h,j,2,0));
  assertFalse(ThemeWorkshopProjection.exactReceipt(m,h,j,2,2));
  assertFalse(ThemeWorkshopProjection.exactReceipt("old",h,j,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(m,"old",j,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(m,h,"old",2,1));
 }
 @Test public void leaseRejectsOtherCallerExpiryOldBuildAndPause(){
  ThemeWorkshopLease l=new ThemeWorkshopLease(30_000);
  assertFalse(l.authorized(10,0,false));
  l.nativeEvent(10,"old",true,false,1);assertFalse(l.authorized(10,1,false));
  assertFalse(l.receipt(11,"old",2));assertFalse(l.authorized(11,2,false));
  assertTrue(l.receipt(10,"old",3));assertTrue(l.authorized(10,4,false));assertFalse(l.authorized(11,4,false));
  assertTrue(l.authorized(10,20_000,true));assertTrue(l.authorized(10,49_999,false));assertFalse(l.authorized(10,50_000,false));
  l.receipt(10,"old",51_000);l.nativeEvent(10,"old",false,true,51_001);assertFalse(l.authorized(10,51_001,false));
  l.nativeEvent(10,"old",true,false,52_000);l.receipt(10,null,52_001);assertFalse(l.authorized(10,52_002,false));
  l.receipt(10,"old",53_000);l.reset();assertFalse(l.authorized(10,53_001,false));
 }
 @Test public void exactOldOrNewTripletNotMixed(){
  String m=ThemeWorkshopProjection.MAML,h=ThemeWorkshopProjection.HTML,j=ThemeWorkshopProjection.JS;
  String n=ThemeWorkshopProjection.MAML_127,nh=ThemeWorkshopProjection.HTML_127,nj=ThemeWorkshopProjection.JS_127;
  assertTrue(ThemeWorkshopProjection.exactReceipt(m,h,j,2,1));assertTrue(ThemeWorkshopProjection.exactReceipt(n,nh,nj,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(m,nh,nj,2,1));assertFalse(ThemeWorkshopProjection.exactReceipt(n,h,nj,2,1));assertFalse(ThemeWorkshopProjection.exactReceipt(n,nh,j,2,1));assertNull(ThemeWorkshopProjection.nativeProfile("tingyu-theme-1.2.27-unlisted-maml",2));
 }
 @Test public void initProfileBindingRejectsMixedStaleAndResumeWithoutInit(){
  ThemeWorkshopLease l=new ThemeWorkshopLease(30_000);
  l.nativeEvent(10,"new",false,false,1);l.receipt(10,"new",2);assertFalse(l.live(2));
  l.nativeEvent(10,"old",true,false,3);l.receipt(10,"new",4);assertFalse(l.live(4));
  l.receipt(10,"old",5);assertTrue(l.live(5));
  l.nativeEvent(10,"new",false,false,6);assertTrue(l.live(6));l.receipt(10,"new",7);assertFalse(l.live(7));
  l.nativeEvent(10,"new",true,false,8);l.receipt(10,"old",9);assertFalse(l.live(9));
  l.receipt(10,"new",10);assertTrue(l.live(10));l.nativeEvent(10,"new",false,true,11);assertFalse(l.live(11));
  l.nativeEvent(10,"old",false,false,12);l.receipt(10,"old",13);assertFalse(l.live(13));
  l.nativeEvent(10,"new",false,false,14);l.receipt(10,"new",15);assertTrue(l.live(15));
 }
 @Test public void secondBatchRequiresExactNewThemeBuildLease(){
  String n=ThemeWorkshopProjection.MAML_129,h=ThemeWorkshopProjection.HTML_129,j=ThemeWorkshopProjection.JS_129;
  assertTrue(ThemeWorkshopProjection.exactReceipt(n,h,j,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(n,h,ThemeWorkshopProjection.JS_128,2,1));
  ThemeWorkshopLease l=new ThemeWorkshopLease(30_000);
  l.nativeEvent(10,ThemeWorkshopProjection.MAML_128,true,false,1);
  l.receipt(10,ThemeWorkshopProjection.MAML_128,2);assertFalse(l.matchesProfile(n,3));
  l.nativeEvent(10,n,true,false,4);assertFalse(l.matchesProfile(n,5));
  l.receipt(10,n,6);assertTrue(l.matchesProfile(n,7));assertFalse(l.matchesProfile(n,30_006));
 }
 @Test public void genericSceneRequiresExact132ReceiptAndStrictProManifest() throws Exception{
  String m=ThemeWorkshopProjection.MAML_132,h=ThemeWorkshopProjection.HTML_132,j=ThemeWorkshopProjection.JS_132;
  if(m.isEmpty())assertFalse(ThemeWorkshopProjection.exactReceipt(m,h,j,2,1));
  else{assertTrue(ThemeWorkshopProjection.exactReceipt(m,h,j,2,1));assertFalse(ThemeWorkshopProjection.exactReceipt(m,h,ThemeWorkshopProjection.JS_131,2,1));assertEquals(m,ThemeWorkshopProjection.nativeProfile(m,2));}
  assertFalse(ThemeWorkshopProjection.exactTheme132Build(ThemeWorkshopProjection.MAML_131));assertFalse(ThemeWorkshopProjection.exactTheme132Build("tingyu-theme-1.2.32-000000000000-maml"));
  JSONObject mf=new JSONObject().put("id","ext:qa.future-stage").put("schemaVersion",1).put("hostApi",1).put("entryType","declarative-v1").put("minAppVersionCode",608).put("access","pro");
  JSONObject stage=new JSONObject("{\"renderer\":\"lyrics-scene-v1\",\"color\":\"#FFFFFF\",\"accentColor\":\"#89AAFF\",\"backgroundColor\":\"#101820\",\"shape\":\"circle\",\"gradient\":{\"color\":\"#345678\",\"direction\":\"diagonal\"},\"layers\":[{\"kind\":\"rings\",\"color\":\"#ABCDEF\",\"opacity\":0.9,\"count\":12,\"x\":0.5,\"y\":0.5,\"size\":0.3,\"spread\":0.3,\"motion\":\"pulse\",\"speed\":0.8,\"reactivity\":0.5}]}");
  assertTrue(ThemeWorkshopProjection.acceptsThemePackage(mf,null));assertTrue(ThemeWorkshopProjection.acceptsThemePackage(mf,stage));
  assertFalse(ThemeWorkshopProjection.acceptsThemePackage(new JSONObject(mf.toString()).put("access","free"),stage));assertFalse(ThemeWorkshopProjection.acceptsThemePackage(new JSONObject(mf.toString()).put("minAppVersionCode",607),stage));
  assertFalse(ThemeWorkshopProjection.acceptsThemePackage(mf,new JSONObject(stage.toString()).put("renderer","lyrics-geometry-v1")));
  JSONObject bad=new JSONObject(stage.toString());bad.getJSONArray("layers").getJSONObject(0).put("url","https://fixture.invalid/x");assertFalse(ThemeWorkshopProjection.acceptsThemePackage(mf,bad));
  JSONObject nativeDescriptor=new JSONObject().put("manifest",mf.put("versionCode",7)).put("stage",stage).put("parameters",new JSONObject().put("audioReactive",true)).put("generation",3).put("scope","manual").put("songIdentity",JSONObject.NULL).put("epoch",JSONObject.NULL).put("directorSceneId",999);
  JSONObject wire=ThemeWorkshopProjection.wireDescriptor(nativeDescriptor);assertEquals("ext:qa.future-stage",wire.getString("id"));assertEquals(7,wire.getInt("versionCode"));assertEquals("rear",wire.getString("target"));assertEquals(3,wire.getInt("generation"));assertFalse(wire.has("manifest"));assertFalse(wire.has("parameters"));assertFalse(wire.has("themeBinding"));assertFalse(wire.has("directorSceneId"));assertEquals(4,wire.getJSONObject("settings").length());assertEquals("circle",wire.getJSONObject("settings").getString("shape"));assertTrue(wire.isNull("songIdentity"));
  JSONObject binding=ThemeWorkshopProjection.wireBinding(new JSONObject().put("session","qa").put("generation",4).put("transactionId","qa-tx").put("songId","qa-song").put("nonce","private-nonce"));assertEquals(30000,binding.getLong("leaseMs"));assertFalse(binding.has("nonce"));assertEquals(5,binding.length());
  JSONObject fixed=new JSONObject().put("manifest",new JSONObject().put("id","ext:tingyu.hz52").put("versionCode",2)).put("stage",new JSONObject().put("renderer","hz52-canvas-v1")).put("parameters",new JSONObject().put("reach",1.0)).put("generation",2).put("scope","manual").put("songIdentity",JSONObject.NULL);JSONObject fixedWire=ThemeWorkshopProjection.wireDescriptor(fixed);assertEquals(1.0,fixedWire.getJSONObject("settings").getDouble("reach"),0);assertFalse(fixedWire.getJSONObject("settings").has("audioReactive"));
  assertFalse(ThemeWorkshopProjection.genericId("ext:tingyu.hz52"));assertFalse(ThemeWorkshopProjection.genericId("ext:invalid_underscore"));assertTrue(ThemeWorkshopProjection.genericId("ext:qa.future-stage"));
 }
 @Test public void snapshotRequiresActualCurrentNativeSong() throws Exception{
  JSONObject s=new JSONObject().put("enabled",true).put("songId","qa");
  JSONObject track=new JSONObject().put("engine","media3").put("songKey","qa").put("epoch","e").put("outputSessionId","o");
  assertTrue(ThemeWorkshopProjection.identityShapeMatches(s,track));
  assertFalse(ThemeWorkshopProjection.identityShapeMatches(s,new JSONObject(track.toString()).put("songKey","other")));
  assertFalse(ThemeWorkshopProjection.identityShapeMatches(s,new JSONObject(track.toString()).put("engine","handoff")));
  assertFalse(ThemeWorkshopProjection.identityShapeMatches(s,new JSONObject(track.toString()).put("epoch","")));
  assertFalse(ThemeWorkshopProjection.identityShapeMatches(new JSONObject(s.toString()).put("idle",true),track));
  assertFalse(ThemeWorkshopProjection.identityShapeMatches(new JSONObject(s.toString()).put("pending",true),track));
  assertFalse(ThemeWorkshopProjection.identityShapeMatches(null,track));
 }
 @Test public void onlyReviewedFixedRenderers(){
  assertTrue(ThemeWorkshopProjection.allowedId("ext:cloudy.huanjing"));
  assertTrue(ThemeWorkshopProjection.allowedId("ext:zilux.pixel-journey"));
  assertTrue(ThemeWorkshopProjection.allowedId("ext:folium.moonfall"));
  assertTrue(ThemeWorkshopProjection.allowedId("ext:wjk.sweet-lyrics"));
  assertTrue(ThemeWorkshopProjection.allowedId("ext:tingyu.hz52"));
  assertTrue(ThemeWorkshopProjection.allowedId("ext:tingyu.iron-time"));
  assertTrue(ThemeWorkshopProjection.allowedId("ext:tingyu.word-tide"));
  assertTrue(ThemeWorkshopProjection.allowedId("ext:tingyu.vinyl"));
  assertFalse(ThemeWorkshopProjection.allowedId("ext:qa.geometry"));
  assertFalse(ThemeWorkshopProjection.allowedId("ext:folium.moonfall.v2"));
 }
 @Test public void fidelityThemeRequiresExact130Triplet(){
  String m=ThemeWorkshopProjection.MAML_130,h=ThemeWorkshopProjection.HTML_130,j=ThemeWorkshopProjection.JS_130;
  assertTrue(ThemeWorkshopProjection.exactReceipt(m,h,j,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(m,h,ThemeWorkshopProjection.JS_129,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_129,h,j,2,1));
  assertEquals(m,ThemeWorkshopProjection.nativeProfile(m,2));
 }
 @Test public void exactStartupOnlyHoldsSameUidAndDoesNotAuthorizeOrExtendWithReads(){
  ThemeWorkshopLease l=new ThemeWorkshopLease(30_000);
  String p=ThemeWorkshopProjection.MAML_130;
  assertFalse(l.awaitingReceipt(10,1));
  l.nativeEvent(10,ThemeWorkshopProjection.nativeProfile(p,2),true,false,100);
  assertTrue(l.awaitingReceipt(10,101));assertFalse(l.awaitingReceipt(11,101));
  assertFalse(l.authorized(10,101,false));
  l.nativeEvent(10,p,true,false,200); // repeated request does not extend first hold
  assertTrue(l.awaitingReceipt(10,6099));assertFalse(l.awaitingReceipt(10,6100));
  assertTrue(l.receipt(10,p,6200));assertTrue(l.authorized(10,6201,true));
  assertFalse(l.startupPending(10,6201)); // ordinary lease may outlive hold, never renews it
 }
 @Test public void oldExactProfileStartupMayWaitButMismatchPauseAndTerminalFinishCloseIt(){
  ThemeWorkshopLease l=new ThemeWorkshopLease(30_000);
  String old=ThemeWorkshopProjection.MAML_128,newer=ThemeWorkshopProjection.MAML_130;
  l.nativeEvent(10,ThemeWorkshopProjection.nativeProfile("unknown-maml",2),true,false,1);assertFalse(l.awaitingReceipt(10,2));
  l.nativeEvent(10,old,true,false,3);assertTrue(l.awaitingReceipt(10,4));
  assertFalse(l.receipt(10,newer,5));assertFalse(l.startupPending(10,5));assertFalse(l.authorized(10,6,false));
  l.nativeEvent(10,old,true,false,7);assertTrue(l.receipt(10,old,8));assertTrue(l.startupPending(10,9));assertFalse(l.awaitingReceipt(10,9));
  l.finishStartup(11);assertTrue(l.startupPending(10,10));l.finishStartup(10);assertFalse(l.startupPending(10,10));assertTrue(l.authorized(10,10,false));
  l.nativeEvent(10,old,false,true,11);assertFalse(l.startupPending(10,12));assertFalse(l.authorized(10,12,false));
  l.nativeEvent(10,newer,false,false,13);assertFalse(l.startupPending(10,14)); // wrong-profile resume
  l.nativeEvent(10,old,false,false,15);assertTrue(l.awaitingReceipt(10,16));
  l.receipt(10,old,17);l.expire(30_017);assertFalse(l.awaitingReceipt(10,30_017));assertFalse(l.startupPending(10,30_017));
 }
 @Test public void pendingPacketHasNoOldSongStageLyricsConfigOrNonceAndIsNeverAuthorizedShape() throws Exception {
  JSONObject ordinary=new JSONObject().put("enabled",true).put("songId","old").put("generation",42).put("stageId","classic").put("stage",1).put("title","old song").put("configKey","config").put("lyricKey","lyrics").put("nonce","nonce").put("session","session").put("workshopRearStage",new JSONObject());
  JSONObject track=new JSONObject().put("engine","media3").put("songKey","new").put("epoch","e").put("outputSessionId","o").put("generation",43);
  assertTrue(ThemeWorkshopProjection.pendingShapeAllowed(ordinary,track));JSONObject held=ThemeWorkshopProjection.pendingSnapshot(ordinary,track);
  assertEquals(4,held.length());assertTrue(held.optBoolean("enabled"));assertTrue(held.optBoolean("pending"));assertEquals("new",held.optString("songId"));assertEquals(43,held.optLong("generation"));
  assertFalse(ThemeWorkshopProjection.identityShapeMatches(held,track));assertFalse(held.has("workshopRearStage"));assertFalse(held.has("nonce"));assertFalse(held.has("configKey"));assertFalse(held.has("lyricKey"));assertFalse(held.has("stage"));
  JSONObject unavailable=ThemeWorkshopProjection.pendingSnapshot(ordinary,new JSONObject());assertEquals(2,unavailable.length());assertTrue(unavailable.optBoolean("pending"));
  JSONObject idle=new JSONObject().put("enabled",true).put("idle",true);assertFalse(ThemeWorkshopProjection.pendingShapeAllowed(idle,track));assertSame(idle,ThemeWorkshopProjection.pendingSnapshot(idle,track));
  JSONObject disabled=new JSONObject().put("enabled",false);assertSame(disabled,ThemeWorkshopProjection.pendingSnapshot(disabled,track));
 }
 @Test public void corrected131ThemeRequiresExactTriplet(){
  String m=ThemeWorkshopProjection.MAML_131,h=ThemeWorkshopProjection.HTML_131,j=ThemeWorkshopProjection.JS_131;
  assertTrue(ThemeWorkshopProjection.exactReceipt(m,h,j,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(m,h,ThemeWorkshopProjection.JS_130,2,1));
  assertFalse(ThemeWorkshopProjection.exactReceipt(ThemeWorkshopProjection.MAML_130,h,j,2,1));
  assertEquals(m,ThemeWorkshopProjection.nativeProfile(m,2));
 }
}

