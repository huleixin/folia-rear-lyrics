package io.github.huleixin.tingyu;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.net.Uri;
import org.json.JSONObject;
import io.github.huleixin.tingyu.workshop.WorkshopStore;

/** First-party, versioned theme snapshot projection. Existing provider authorization
 * is enforced before any entry point. No arbitrary file/URL or immutable cache. */
public final class ThemeWorkshopProjection {
 static final int ABI=1;
 static final long LEASE_MS=30_000;
 // Exact first-party build triplet; never accept wildcard version strings.
 static final String MAML="tingyu-theme-1.2.26-51bf82de73ef-maml", HTML="tingyu-theme-1.2.26-51bf82de73ef-html", JS="tingyu-theme-1.2.26-97677cad8a06-js";
 // New triplet is filled only from the final exact 1.2.27 build receipt. Do not merge placeholders.
 static final String MAML_127="tingyu-theme-1.2.27-7543e2ccf539-maml", HTML_127="tingyu-theme-1.2.27-7543e2ccf539-html", JS_127="tingyu-theme-1.2.27-2364208bd9cf-js";
 static final String MAML_128="tingyu-theme-1.2.28-5adfccaca8bd-maml", HTML_128="tingyu-theme-1.2.28-5adfccaca8bd-html", JS_128="tingyu-theme-1.2.28-ca1a3f62bf2e-js";
 static final String MAML_129="tingyu-theme-1.2.29-8ca66410523f-maml", HTML_129="tingyu-theme-1.2.29-8ca66410523f-html", JS_129="tingyu-theme-1.2.29-f398ab0ba9fc-js";
 static String exactProfile(String build,String html,String renderer,int protocol,int abi){
  if(protocol!=ThemeRearBuild.PROTOCOL||abi!=ABI)return null;
  if(MAML.equals(build)&&HTML.equals(html)&&JS.equals(renderer))return MAML;
  if(MAML_127.equals(build)&&HTML_127.equals(html)&&JS_127.equals(renderer))return MAML_127;
  if(MAML_128.equals(build)&&HTML_128.equals(html)&&JS_128.equals(renderer))return MAML_128;
  if(MAML_129.equals(build)&&HTML_129.equals(html)&&JS_129.equals(renderer))return MAML_129;
  if(MAML_130.equals(build)&&HTML_130.equals(html)&&JS_130.equals(renderer))return MAML_130;
  return null;
 }
 static final String MAML_130="tingyu-theme-1.2.30-c0ef0117234e-maml", HTML_130="tingyu-theme-1.2.30-c0ef0117234e-html", JS_130="tingyu-theme-1.2.30-bc45533e1e3f-js";
 static String nativeProfile(String build,int protocol){return protocol==ThemeRearBuild.PROTOCOL&&(MAML.equals(build)||MAML_127.equals(build)||MAML_128.equals(build)||MAML_129.equals(build)||MAML_130.equals(build))?build:null;}
 private static final ThemeWorkshopLease lease=new ThemeWorkshopLease(LEASE_MS);
 private static JSONObject binding;
 private static long fontWindowAt; private static int fontRequests;
 private static final class MainHandler { static final Handler INSTANCE=new Handler(Looper.getMainLooper()); }
 private static Handler handler(){return MainHandler.INSTANCE;}
 private static final Runnable expiry=ThemeWorkshopProjection::expire;
 private static Context app;
 private ThemeWorkshopProjection(){}

 static boolean exactReceipt(String build,String html,String renderer,int protocol,int abi){
  return exactProfile(build,html,renderer,protocol,abi)!=null;
 }
 private static void publish(Context c){WorkshopStore.themeCapabilityChanged(c);ThemeRearRuntime.changed();}
 private static void expire(){Context c; synchronized(ThemeWorkshopProjection.class){lease.expire(SystemClock.elapsedRealtime());if(lease.live(SystemClock.elapsedRealtime()))return;binding=null;c=app;}if(c!=null)publish(c);}
 static void nativeEvent(Context c,int uid,String build,int protocol,String event){
  boolean notify; synchronized(ThemeWorkshopProjection.class){
   app=c.getApplicationContext();notify=lease.nativeEvent(uid,ThemeRearRuntime.enabled(c)?nativeProfile(build,protocol):null,"init".equals(event),"pause".equals(event),SystemClock.elapsedRealtime());
   if(!lease.live(SystemClock.elapsedRealtime())){binding=null;handler().removeCallbacks(expiry);}
  }if(notify)publish(c);
 }
 static void receipt(Context c,int uid,JSONObject status){
  boolean notify; synchronized(ThemeWorkshopProjection.class){
   app=c.getApplicationContext();long now=SystemClock.elapsedRealtime();
   String profile=ThemeRearRuntime.enabled(c)&&status!=null?exactProfile(status.optString("themeBuildId"),status.optString("htmlBuildId"),status.optString("rendererBuildId"),status.optInt("protocolVersion"),status.optInt("workshopThemeAbi")):null;
   notify=lease.receipt(uid,profile,now);
   if(lease.authorized(uid,now,false))scheduleLocked();else if(!lease.live(now)){binding=null;handler().removeCallbacks(expiry);}
  }if(notify)publish(c);
 }
 private static void scheduleLocked(){handler().removeCallbacks(expiry);handler().postDelayed(expiry,LEASE_MS);}
 public static void registryChanged(Context c){if(supported(c)){ThemeRearRuntime.changed();handler().post(ThemeRearRuntime::signal);}}
 public static void modeChanged(Context c){synchronized(ThemeWorkshopProjection.class){lease.reset();binding=null;handler().removeCallbacks(expiry);}}
 public static synchronized boolean supported(Context c){return ThemeRearRuntime.enabled(c)&&lease.live(SystemClock.elapsedRealtime());}
 private static synchronized boolean authorizedLease(Context c,int uid,boolean renew){
  if(!ThemeRearRuntime.enabled(c)||!lease.authorized(uid,SystemClock.elapsedRealtime(),renew))return false;
  if(renew)scheduleLocked();return true;
 }
 private static boolean secondId(String id){return "ext:tingyu.hz52".equals(id)||"ext:tingyu.iron-time".equals(id)||"ext:tingyu.word-tide".equals(id)||"ext:tingyu.vinyl".equals(id);}
 public static synchronized boolean supportedId(Context c,String id){return supported(c)&&allowedId(id)&&(!secondId(id)||(lease.matchesProfile(MAML_129,SystemClock.elapsedRealtime())||lease.matchesProfile(MAML_130,SystemClock.elapsedRealtime())));}
 public static synchronized boolean supportedVersion(Context c,String id,int version){return supportedId(c,id)&&(!secondId(id)||version==1||(version==2&&lease.matchesProfile(MAML_130,SystemClock.elapsedRealtime())));}
 static boolean allowedId(String id){
  return "ext:cloudy.huanjing".equals(id)||"ext:zilux.pixel-journey".equals(id)||"ext:folium.moonfall".equals(id)||"ext:wjk.sweet-lyrics".equals(id)||secondId(id);
 }
 /** Existing theme snapshot is owner/generation/nonce authority, not a new credential. */
 static boolean identityShapeMatches(JSONObject snapshot,JSONObject track){
  return snapshot!=null&&snapshot.optBoolean("enabled")&&!snapshot.optBoolean("idle")&&!snapshot.optBoolean("pending")
   &&"media3".equals(track.optString("engine"))&&!track.optString("songKey").isEmpty()
   &&snapshot.optString("songId").equals(track.optString("songKey"))
   &&!track.optString("epoch").isEmpty()&&!track.optString("outputSessionId").isEmpty();
 }
 static boolean identityMatches(JSONObject snapshot,JSONObject track){return identityShapeMatches(snapshot,track)&&ThemeRearData.workshopOwnerMatches(snapshot,track);
 }
 static JSONObject project(Context c,int uid,JSONObject snapshot)throws Exception{
  if(!authorizedLease(c,uid,true))return snapshot;
  snapshot.put("workshopThemeAbi",ABI);
  JSONObject track=RearNativeTrack.snapshot();
  if(!identityMatches(snapshot,track)){synchronized(ThemeWorkshopProjection.class){binding=null;}return snapshot;}
  JSONObject d=WorkshopRearAutomation.resolveTheme(c,RearLyricsState.appOwnedRandomInput()).getDescriptor();
  if(d==null||d.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length>24*1024||d.optJSONObject("manifest")==null||!supportedId(c,d.optJSONObject("manifest").optString("id"))){synchronized(ThemeWorkshopProjection.class){binding=null;}return snapshot;}
  if("song".equals(d.optString("scope"))&&(!track.optString("songKey").equals(d.optString("songKey"))||!track.optString("epoch").equals(d.optString("epoch"))||!track.optString("outputSessionId").equals(d.optString("sessionId"))))return snapshot;
  if(!identityMatches(snapshot,RearNativeTrack.snapshot()))return snapshot;
  d.put("themeBinding",new JSONObject().put("session",snapshot.getString("session")).put("generation",snapshot.getLong("generation")).put("transactionId",snapshot.getString("transactionId")).put("songId",snapshot.getString("songId")).put("leaseMs",LEASE_MS));
  JSONObject currentBinding=new JSONObject().put("enabled",true).put("session",snapshot.getString("session")).put("generation",snapshot.getLong("generation")).put("transactionId",snapshot.getString("transactionId")).put("songId",snapshot.getString("songId")).put("nonce",snapshot.getString("nonce")).put("workshopId",d.getJSONObject("manifest").getString("id")).put("workshopVersion",d.getJSONObject("manifest").getInt("versionCode")).put("selectionGeneration",d.getLong("generation"));
  if(!sameSelection(c,currentBinding)||!identityMatches(snapshot,RearNativeTrack.snapshot()))return snapshot;
  synchronized(ThemeWorkshopProjection.class){if(authorizedLease(c,uid,false)&&supportedVersion(c,currentBinding.optString("workshopId"),currentBinding.optInt("workshopVersion"))){binding=currentBinding;snapshot.put("workshopRearStage",d);}}
  return snapshot;
 }
 private static boolean sameSelection(Context c,JSONObject binding){JSONObject d=WorkshopRearAutomation.resolveTheme(c,RearLyricsState.appOwnedRandomInput()).getDescriptor();JSONObject manifest=d==null?null:d.optJSONObject("manifest");return manifest!=null&&binding.optLong("selectionGeneration",-1)==d.optLong("generation",-2)&&binding.optString("workshopId").equals(manifest.optString("id"))&&binding.optInt("workshopVersion")==manifest.optInt("versionCode");}
 static JSONObject font(Context c,int uid,Uri u)throws Exception{
  if(!authorizedLease(c,uid,false))throw new SecurityException("Theme workshop lease");
  java.util.Set<String> fields=new java.util.HashSet<>(java.util.Arrays.asList("id","version","sha256","session","generation","transaction","nonce","chunk","rid"));
  if(!fields.equals(u.getQueryParameterNames()))throw new IllegalArgumentException("Theme workshop font fields");for(String key:fields)if(u.getQueryParameters(key).size()!=1)throw new IllegalArgumentException("Theme workshop duplicate field");
  JSONObject snapshot; synchronized(ThemeWorkshopProjection.class){snapshot=binding;long now=SystemClock.elapsedRealtime();if(now-fontWindowAt>=LEASE_MS){fontWindowAt=now;fontRequests=0;}if(++fontRequests>300)throw new SecurityException("Theme workshop font rate");}
  JSONObject track=RearNativeTrack.snapshot();
  if(!identityMatches(snapshot,track)||!snapshot.optString("session").equals(u.getQueryParameter("session"))||!Long.toString(snapshot.optLong("generation")).equals(u.getQueryParameter("generation"))
   ||!snapshot.optString("transactionId").equals(u.getQueryParameter("transaction"))||!snapshot.optString("nonce").equals(u.getQueryParameter("nonce")))throw new SecurityException("Theme workshop ownership");
  String id=u.getQueryParameter("id"),sha=u.getQueryParameter("sha256");
  if(!"ext:wjk.sweet-lyrics".equals(id)||sha==null||!sha.matches("[0-9a-f]{64}"))throw new IllegalArgumentException("Theme workshop font");
  int version=Integer.parseInt(u.getQueryParameter("version")),chunk=Integer.parseInt(u.getQueryParameter("chunk"));
  if(!id.equals(snapshot.optString("workshopId"))||version!=snapshot.optInt("workshopVersion")||!sameSelection(c,snapshot))throw new SecurityException("Theme workshop selection");
  JSONObject packet=WorkshopStore.themeRearFontPacket(c,id,version,sha,chunk);
  if(packet==null)throw new SecurityException("Theme workshop font unavailable");
  if(!authorizedLease(c,uid,false)||!identityMatches(snapshot,RearNativeTrack.snapshot())||!sameSelection(c,snapshot))throw new SecurityException("Theme workshop expired");
  return packet;
 }
}





