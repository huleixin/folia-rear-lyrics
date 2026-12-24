package io.github.huleixin.tingyu;
import static org.junit.Assert.*;
import org.junit.Test;
import org.json.JSONObject;
public class ThemeWorkshopProjectionTest {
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
}

