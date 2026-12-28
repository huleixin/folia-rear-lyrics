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
 static final String MAML_133="tingyu-theme-1.2.33-31bd5ac620f6-maml", HTML_133="tingyu-theme-1.2.33-31bd5ac620f6-html", JS_133="tingyu-theme-1.2.33-04499520df0d-js";
 static final String MAML_134="tingyu-theme-1.2.34-97b98439be46-maml", HTML_134="tingyu-theme-1.2.34-97b98439be46-html", JS_134="tingyu-theme-1.2.34-472cacbc3a10-js";
 static final String MAML_135="tingyu-theme-1.2.35-b7ce731fa811-maml", HTML_135="tingyu-theme-1.2.35-b7ce731fa811-html", JS_135="tingyu-theme-1.2.35-3707c1bb05f7-js";
 static final String MAML_136="tingyu-theme-1.2.36-ff90de9468c3-maml", HTML_136="tingyu-theme-1.2.36-ff90de9468c3-html", JS_136="tingyu-theme-1.2.36-83d4c3b6a29c-js";
 static final String MAML_137="tingyu-theme-1.2.37-08ea821bdc20-maml", HTML_137="tingyu-theme-1.2.37-08ea821bdc20-html", JS_137="tingyu-theme-1.2.37-a3018367b766-js";
 static final String MAML_138="tingyu-theme-1.2.38-f809854ecdb3-maml", HTML_138="tingyu-theme-1.2.38-f809854ecdb3-html", JS_138="tingyu-theme-1.2.38-03e7f94fe0a9-js";
 // Filled ONLY from the actual 1.2.39 package build receipt. No wildcard.
 static final String MAML_139="tingyu-theme-1.2.39-94e30607cd8d-maml", HTML_139="tingyu-theme-1.2.39-94e30607cd8d-html", JS_139="tingyu-theme-1.2.39-5444a2d3b006-js";
 public static boolean exactTheme139Build(String build){return !MAML_139.isEmpty()&&!HTML_139.isEmpty()&&!JS_139.isEmpty()&&MAML_139.equals(build);}
 static String exactProfile(String build,String html,String renderer,int protocol,int abi){
  if(protocol!=ThemeRearBuild.PROTOCOL||abi!=ABI)return null;
  if(MAML.equals(build)&&HTML.equals(html)&&JS.equals(renderer))return MAML;
  if(MAML_127.equals(build)&&HTML_127.equals(html)&&JS_127.equals(renderer))return MAML_127;
  if(MAML_128.equals(build)&&HTML_128.equals(html)&&JS_128.equals(renderer))return MAML_128;
  if(MAML_129.equals(build)&&HTML_129.equals(html)&&JS_129.equals(renderer))return MAML_129;
  if(MAML_130.equals(build)&&HTML_130.equals(html)&&JS_130.equals(renderer))return MAML_130;
  if(MAML_131.equals(build)&&HTML_131.equals(html)&&JS_131.equals(renderer))return MAML_131;
  if(exactTheme132Build(build)&&HTML_132.equals(html)&&JS_132.equals(renderer))return MAML_132;
  if(MAML_133.equals(build)&&HTML_133.equals(html)&&JS_133.equals(renderer))return MAML_133;
  if(MAML_134.equals(build)&&HTML_134.equals(html)&&JS_134.equals(renderer))return MAML_134;
  if(MAML_135.equals(build)&&HTML_135.equals(html)&&JS_135.equals(renderer))return MAML_135;
  if(MAML_136.equals(build)&&HTML_136.equals(html)&&JS_136.equals(renderer))return MAML_136;
  if(MAML_137.equals(build)&&HTML_137.equals(html)&&JS_137.equals(renderer))return MAML_137;
  if(MAML_138.equals(build)&&HTML_138.equals(html)&&JS_138.equals(renderer))return MAML_138;
  if(exactTheme139Build(build)&&HTML_139.equals(html)&&JS_139.equals(renderer))return MAML_139;
  return null;
 }
 static final String MAML_130="tingyu-theme-1.2.30-9dc57dfc6881-maml", HTML_130="tingyu-theme-1.2.30-9dc57dfc6881-html", JS_130="tingyu-theme-1.2.30-9716582c254b-js";
 static final String MAML_131="tingyu-theme-1.2.31-f696ae8cb83f-maml", HTML_131="tingyu-theme-1.2.31-f696ae8cb83f-html", JS_131="tingyu-theme-1.2.31-ed3b10e822b9-js";
 // Fill only from the real 1.2.32 build receipt. Empty values cannot authorize a profile.
 static final String MAML_132="tingyu-theme-1.2.32-bd3394e8211d-maml", HTML_132="tingyu-theme-1.2.32-bd3394e8211d-html", JS_132="tingyu-theme-1.2.32-f7845c9f80e7-js";
 public static boolean exactTheme132Build(String build){return !MAML_132.isEmpty()&&!HTML_132.isEmpty()&&!JS_132.isEmpty()&&MAML_132.equals(build);}
 static String nativeProfile(String build,int protocol){return protocol==ThemeRearBuild.PROTOCOL&&(MAML.equals(build)||MAML_127.equals(build)||MAML_128.equals(build)||MAML_129.equals(build)||MAML_130.equals(build)||MAML_131.equals(build)||exactTheme132Build(build)||MAML_133.equals(build)||MAML_134.equals(build)||MAML_135.equals(build)||MAML_136.equals(build)||MAML_137.equals(build)||MAML_138.equals(build)||exactTheme139Build(build))?build:null;}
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
   if(lease.authorized(uid,now,false)){
    // Receiving a descriptor is not the first visible frame: theme still fetches immutable
    // resources and rechecks the snapshot. Finish the suppression only on the same committed
    // stage/transaction receipt (or its bounded expiry). No auth is granted by telemetry.
    if(binding!=null&&status!=null&&status.optBoolean("stageMounted")&&binding.optString("workshopId").equals(status.optString("renderedStageId"))&&binding.optString("transactionId").equals(status.optString("renderedTransactionId")))lease.finishStartup(uid);
    scheduleLocked();
   }else if(!lease.live(now)){binding=null;handler().removeCallbacks(expiry);}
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
 /** The existing ContentProvider has already checked the system caller. This is only a short
  * first-frame suppression check against the exact native profile + same UID, never auth. */
 private static synchronized boolean startupWindow(Context c,int uid,boolean beforeReceipt){
  if(!ThemeRearRuntime.enabled(c))return false;
  long now=SystemClock.elapsedRealtime();
  return beforeReceipt?lease.awaitingReceipt(uid,now):lease.authorized(uid,now,false)&&lease.startupPending(uid,now);
 }
 /** 1.2.31 understands revoked prior frames and repeated pending during a live lease. The
  * finite native/JS handshake remains bounded for legacy themes; after exact .31 receipt,
  * real verification readiness, not the initial handshake clock, governs the neutral frame. */
 private static synchronized boolean livePendingProfile(Context c,int uid){
  long now=SystemClock.elapsedRealtime();
  return ThemeRearRuntime.enabled(c)&&lease.authorized(uid,now,false)&&(lease.matchesProfile(MAML_131,now)||genericLive(now));
 }
 private static boolean mayHold(Context c,int uid){return livePendingProfile(c,uid)||startupWindow(c,uid,false);}
 private static synchronized void finishStartup(int uid){lease.finishStartup(uid);}
 private static synchronized void clearBinding(){binding=null;}
 static boolean pendingShapeAllowed(JSONObject snapshot,JSONObject track){
  return snapshot!=null&&snapshot.optBoolean("enabled")&&!snapshot.optBoolean("idle")&&!snapshot.optBoolean("pending")
   &&track!=null&&"media3".equals(track.optString("engine"))&&!track.optString("songKey").isEmpty()
   &&!track.optString("epoch").isEmpty()&&!track.optString("outputSessionId").isEmpty();
 }
 /** Existing theme transport understands pending and never commits a built-in stage from it.
  * No old snapshot title, stage, config/lyrics keys or nonce/capability accompanies the hold. */
 static JSONObject pendingSnapshot(JSONObject snapshot,JSONObject track)throws Exception{
  if(snapshot==null||!snapshot.optBoolean("enabled")||snapshot.optBoolean("idle")||snapshot.optBoolean("pending"))return snapshot;
  JSONObject held=new JSONObject().put("enabled",true).put("pending",true);
  // Track can switch after the gate decision. Do not fall through to the stale ordinary
  // snapshot even if native ownership is momentarily unavailable; a minimal pending packet is safe.
  if(pendingShapeAllowed(snapshot,track))held.put("songId",track.optString("songKey"))
   .put("generation",snapshot.optString("songId").equals(track.optString("songKey"))?snapshot.optLong("generation",0):track.optLong("generation",0));
  return held;
 }
 private static boolean secondId(String id){return "ext:tingyu.hz52".equals(id)||"ext:tingyu.iron-time".equals(id)||"ext:tingyu.word-tide".equals(id)||"ext:tingyu.vinyl".equals(id);}
 public static boolean exactTheme133Build(String build){return MAML_133.equals(build);}
 public static boolean exactTheme134Build(String build){return MAML_134.equals(build);}
 public static boolean exactTheme135Build(String build){return MAML_135.equals(build);}
 public static boolean exactTheme136Build(String build){return MAML_136.equals(build);}
 public static boolean exactTheme137Build(String build){return MAML_137.equals(build);}
 public static boolean exactTheme138Build(String build){return MAML_138.equals(build);}
 private static boolean thirdId(String id){return id!=null&&io.github.huleixin.tingyu.workshop.WorkshopThirdBatch.renderer(id)!=null;}
 private static boolean fourthId(String id){return id!=null&&io.github.huleixin.tingyu.workshop.WorkshopThirdBatch.isFourth(id);}
 private static boolean fourthLive(long now){return exactTheme139Build(MAML_139)&&lease.matchesProfile(MAML_139,now);}
 private static boolean thirdLive(long now){return lease.matchesProfile(MAML_133,now)||lease.matchesProfile(MAML_134,now)||lease.matchesProfile(MAML_135,now)||lease.matchesProfile(MAML_136,now)||lease.matchesProfile(MAML_137,now)||lease.matchesProfile(MAML_138,now)||fourthLive(now);}
 private static boolean genericLive(long now){return exactTheme132Build(MAML_132)&&lease.matchesProfile(MAML_132,now)||thirdLive(now);}
 static boolean genericId(String id){return id!=null&&id.length()<=96&&!allowedId(id)&&!thirdId(id)&&id.matches("ext:[a-z][a-z0-9]*(?:[.][a-z][a-z0-9-]*){1,5}");}
 public static synchronized boolean supportedId(Context c,String id){long now=SystemClock.elapsedRealtime();if(fourthId(id))return supported(c)&&fourthLive(now);if(thirdId(id))return supported(c)&&thirdLive(now);return supported(c)&&((allowedId(id)&&(!secondId(id)||lease.matchesProfile(MAML_129,now)||lease.matchesProfile(MAML_130,now)||lease.matchesProfile(MAML_131,now)||genericLive(now)))||(genericId(id)&&genericLive(now)));}
 public static synchronized boolean supportedVersion(Context c,String id,int version){long now=SystemClock.elapsedRealtime();if(thirdId(id))return version==1&&supportedId(c,id);return version>0&&supportedId(c,id)&&(!secondId(id)||version==1||(version==2&&(lease.matchesProfile(MAML_130,now)||lease.matchesProfile(MAML_131,now)||genericLive(now))));}
 /** Called only for signed catalogue entries / already hash-verified local packages. A catalogue
  * without package bytes may announce compatibility, but the actual renderer must match on install. */
 public static boolean acceptsThemePackage(JSONObject m,JSONObject stage){
  if(m==null)return false;
  String id=m.optString("id");
  if(thirdId(id)){
   if(m.optInt("schemaVersion")!=2||m.optInt("hostApi")!=2||m.optInt("versionCode")!=1||m.optInt("minAppVersionCode")<io.github.huleixin.tingyu.workshop.WorkshopThirdBatch.minHost(id)||!"declarative-v2".equals(m.optString("entryType"))||!"pro".equals(m.optString("access"))||!"AGPL-3.0".equals(m.optString("license")))return false;
   return stage==null||stage.length()==1&&io.github.huleixin.tingyu.workshop.WorkshopThirdBatch.renderer(id).equals(stage.optString("renderer"));
  }
  if(allowedId(id))return true;
  if(!genericId(id)||m.optInt("schemaVersion")!=1||m.optInt("hostApi")!=1||!"declarative-v1".equals(m.optString("entryType"))||!"pro".equals(m.optString("access"))||m.optInt("minAppVersionCode")<608)return false;
  if(stage==null)return true;
  // Both signed-package policy and theme transport check the same bounded scene contract.
  try{io.github.huleixin.tingyu.workshop.WorkshopDeclarativeSceneKt.validateDeclarativeWorkshopScene(stage);return true;}catch(Exception e){return false;}
 }
 private static boolean actualThemeDescriptor(JSONObject d){return d!=null&&d.optJSONObject("stage")!=null&&acceptsThemePackage(d.optJSONObject("manifest"),d.optJSONObject("stage"));}
 /** The renderer's established wire contract is not the registry's native descriptor.
  * Preserve generation, song ownership and data-only stage; expose only expected fields. */
 static JSONObject wireDescriptor(JSONObject d)throws Exception{
  if(!actualThemeDescriptor(d))throw new IllegalArgumentException("theme workshop descriptor");
  JSONObject manifest=d.getJSONObject("manifest"),stage=d.getJSONObject("stage"),parameters=d.getJSONObject("parameters");
  if("lyrics-scene-v1".equals(stage.optString("renderer"))){
   // Match projectWorkshopPreview's geometry defaults for optional declarative settings.
   parameters=new JSONObject().put("audioReactive",parameters.optBoolean("audioReactive",false)).put("scale",parameters.optDouble("scale",1.0)).put("showLyrics",parameters.optBoolean("showLyrics",false)).put("shape",parameters.optString("shape",stage.getString("shape")));
  }
  String scope=d.getString("scope");if(!"manual".equals(scope)&&!"song".equals(scope))throw new IllegalArgumentException("theme workshop scope");
  JSONObject out=new JSONObject().put("id",manifest.getString("id")).put("versionCode",manifest.getInt("versionCode")).put("generation",d.getLong("generation"))
   .put("target","rear").put("scope",scope).put("songIdentity",d.opt("songIdentity")==null?JSONObject.NULL:d.get("songIdentity")).put("stage",stage).put("settings",parameters);
  if(d.has("fontAsset"))out.put("fontAsset",d.getJSONObject("fontAsset"));
  if(out.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length>24*1024)throw new IllegalArgumentException("theme workshop descriptor size");
  return out;
 }
 static JSONObject wireBinding(JSONObject snapshot)throws Exception{return new JSONObject().put("session",snapshot.getString("session")).put("generation",snapshot.getLong("generation")).put("transactionId",snapshot.getString("transactionId")).put("songId",snapshot.getString("songId")).put("leaseMs",LEASE_MS);}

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
  JSONObject track=RearNativeTrack.snapshot();
  if(!authorizedLease(c,uid,true)){
   // Exact native startup precedes the JS receipt. If a local saved selection is still unknown
   // or actually exists, do not send the ordinary stage before that profile is authenticated.
   if(startupWindow(c,uid,true)&&pendingShapeAllowed(snapshot,track)){
    boolean saved=WorkshopStore.rearStoredIntentOrUnknown(c);
    if(saved&&(startupWindow(c,uid,true)||startupWindow(c,uid,false)))return pendingSnapshot(snapshot,RearNativeTrack.snapshot());
    if(!saved)finishStartup(uid);
   }
   return snapshot;
  }
  snapshot.put("workshopThemeAbi",ABI);
  if(!identityMatches(snapshot,track)){
   clearBinding();
   if(mayHold(c,uid)&&pendingShapeAllowed(snapshot,track)&&(WorkshopStore.rearRestorePending(c)||WorkshopStore.rearStoredIntentOrUnknown(c))&&mayHold(c,uid))return pendingSnapshot(snapshot,RearNativeTrack.snapshot());
   return snapshot;
  }
  WorkshopRearAutomation.Receipt result=WorkshopRearAutomation.resolveTheme(c,RearLyricsState.appOwnedRandomInput());
  JSONObject d=result.getDescriptor();
  if(d==null&&result.getPending()&&mayHold(c,uid)){
   clearBinding();return pendingSnapshot(snapshot,RearNativeTrack.snapshot());
  }
  // Known unavailable/denied/unreviewed resources are terminal, never a reason to hold.
  if(!actualThemeDescriptor(d)||d.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length>24*1024||d.optJSONObject("manifest")==null||!supportedVersion(c,d.optJSONObject("manifest").optString("id"),d.optJSONObject("manifest").optInt("versionCode"))){clearBinding();finishStartup(uid);return snapshot;}
  if("song".equals(d.optString("scope"))&&(!track.optString("songKey").equals(d.optString("songKey"))||!track.optString("epoch").equals(d.optString("epoch"))||!track.optString("outputSessionId").equals(d.optString("sessionId"))))return mayHold(c,uid)?pendingSnapshot(snapshot,RearNativeTrack.snapshot()):snapshot;
  if(!identityMatches(snapshot,RearNativeTrack.snapshot()))return mayHold(c,uid)?pendingSnapshot(snapshot,RearNativeTrack.snapshot()):snapshot;
  JSONObject wire,wireBinding;try{wire=wireDescriptor(d);wireBinding=wireBinding(snapshot);}catch(Exception e){clearBinding();finishStartup(uid);return snapshot;}
  JSONObject currentBinding=new JSONObject().put("enabled",true).put("session",snapshot.getString("session")).put("generation",snapshot.getLong("generation")).put("transactionId",snapshot.getString("transactionId")).put("songId",snapshot.getString("songId")).put("nonce",snapshot.getString("nonce")).put("workshopId",d.getJSONObject("manifest").getString("id")).put("workshopVersion",d.getJSONObject("manifest").getInt("versionCode")).put("selectionGeneration",d.getLong("generation"));
  WorkshopRearAutomation.Receipt latest=WorkshopRearAutomation.resolveTheme(c,RearLyricsState.appOwnedRandomInput());
  JSONObject latestTrack=RearNativeTrack.snapshot();
  if(!actualThemeDescriptor(latest.getDescriptor())||!selectionMatches(latest.getDescriptor(),currentBinding)||!identityMatches(snapshot,latestTrack)){
   clearBinding();
   if(mayHold(c,uid)&&(latest.getPending()||latest.getDescriptor()!=null||!identityMatches(snapshot,latestTrack)))return pendingSnapshot(snapshot,latestTrack);
   return snapshot;
  }
  synchronized(ThemeWorkshopProjection.class){if(authorizedLease(c,uid,false)&&supportedVersion(c,currentBinding.optString("workshopId"),currentBinding.optInt("workshopVersion"))){binding=currentBinding;snapshot.put("themeBinding",wireBinding).put("workshopRearStage",wire);}}
  return snapshot;
 }
 private static boolean sameSelection(Context c,JSONObject binding){return selectionMatches(WorkshopRearAutomation.resolveTheme(c,RearLyricsState.appOwnedRandomInput()).getDescriptor(),binding);}
 private static boolean selectionMatches(JSONObject d,JSONObject binding){JSONObject manifest=d==null?null:d.optJSONObject("manifest");return manifest!=null&&binding.optLong("selectionGeneration",-1)==d.optLong("generation",-2)&&binding.optString("workshopId").equals(manifest.optString("id"))&&binding.optInt("workshopVersion")==manifest.optInt("versionCode");}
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





