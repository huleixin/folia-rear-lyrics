package io.github.huleixin.tingyu;

import android.content.Context;
import android.net.Uri;
import android.os.*;
import com.getcapacitor.JSObject;
import org.json.JSONObject;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

/** Independent theme lifecycle. Never creates a window, player, privileged binding or wake lock. */
final class ThemeRearRuntime {
 static final String AUTH="io.github.huleixin.tingyu.theme";
 private static Context app;private static boolean observing;
 private static final Handler main=new Handler(Looper.getMainLooper());
 private static final ExecutorService io=Executors.newSingleThreadExecutor(r->{Thread t=new Thread(r,"theme-rear-projection");t.setDaemon(true);return t;});
 private static final AtomicBoolean queued=new AtomicBoolean(),dirty=new AtomicBoolean();private static String signalKey="";private static long signalAt;private static final RearHostUpdates.Listener listener=ThemeRearRuntime::changed;
 static volatile String connectedBuild="",rendererBuild="",htmlBuild="",life="waiting",error="";static volatile boolean frame;
 static volatile long queriedAt,renderedAt;static volatile int aodQueries;static volatile String aodLine="",renderedStage="";private static int remoteProtocol;private static String lastLine="";
 static volatile int providerQueries,providerFailures,providerCallerUid=-1;static volatile String providerCaller="",providerRoute="",providerResult="none",songFingerprint="",lyricVersion="";static volatile int lyricBytes;static volatile long positionMs,anchorElapsedMs;
 private static volatile boolean tuneSupported,miroReceipt;
 private static volatile int connectedProtocol;
 private static volatile long tuneHostContact=-1L;
 private static final long TUNE_HOST_LEASE_MS=30_000L;
 private static final Runnable tuneExpiry=ThemeRearRuntime::expireTuneCapability;
 private static final android.content.SharedPreferences.OnSharedPreferenceChangeListener modeListener=(prefs,key)->{
  if("backend".equals(key)||"auto_enabled".equals(key)){
   setTuneSupported(false);
   if(app!=null)RearStageProProjection.modeCapabilitiesChanged(app);
  }
 };
 static boolean currentTuneCapability(boolean enabled,boolean receipt,int nativeProtocol,long last,long now){
  return enabled&&receipt&&nativeProtocol==ThemeRearBuild.PROTOCOL&&last>=0L&&now>=last&&now-last<TUNE_HOST_LEASE_MS;
 }
 static boolean miroSupported(){return miroReceipt&&tuneSupported();}
 static boolean tuneSupported(){return app!=null&&currentTuneCapability(enabled(app),tuneSupported,connectedProtocol,tuneHostContact,SystemClock.elapsedRealtime());}
 private static synchronized void setTuneSupported(boolean supported){
  boolean clearedMiro=!supported&&miroReceipt;if(!supported)miroReceipt=false;
  if(supported){
   tuneHostContact=SystemClock.elapsedRealtime();
   if(!tuneSupported){main.removeCallbacks(tuneExpiry);main.postDelayed(tuneExpiry,TUNE_HOST_LEASE_MS);}
  }else{tuneHostContact=-1L;main.removeCallbacks(tuneExpiry);}
  if(tuneSupported!=supported||clearedMiro){tuneSupported=supported;if(app!=null)RearStageProProjection.modeCapabilitiesChanged(app);changed();}
 }
 private static synchronized void expireTuneCapability(){
  if(!tuneSupported)return;
  long now=SystemClock.elapsedRealtime();
  if(!tuneSupported()){setTuneSupported(false);return;}
  main.postDelayed(tuneExpiry,Math.max(1L,TUNE_HOST_LEASE_MS-(now-tuneHostContact)));
 }
 static boolean acceptsTuneReceipt(String connected,String reported,String html,String renderer,int protocol,boolean advertised){
  return advertised&&protocol==ThemeRearBuild.PROTOCOL&&connected.matches("tingyu-theme-[A-Za-z0-9.-]+-maml")
   &&connected.equals(reported)&&html.equals(connected.substring(0,connected.length()-5)+"-html")
   &&renderer.matches("tingyu-theme-[A-Za-z0-9.-]+-js")&&samePackageVersion(connected,renderer);
 }
 private static boolean samePackageVersion(String nativeBuild,String jsBuild){
  java.util.regex.Pattern p=java.util.regex.Pattern.compile("tingyu-theme-([0-9]+\\.[0-9]+\\.[0-9]+)-[A-Za-z0-9.-]+-(?:maml|js)");
  java.util.regex.Matcher a=p.matcher(nativeBuild),b=p.matcher(jsBuild);
  return a.matches()&&b.matches()&&a.group(1).equals(b.group(1));
 }
 static boolean selected(Context c){return "theme".equals(c.getSharedPreferences("rear_lyrics",0).getString("backend","shizuku"));}
 static boolean enabled(Context c){return selected(c)&&c.getSharedPreferences("rear_lyrics",0).getBoolean("auto_enabled",false);}
 static synchronized void init(Context c){if(app==null){app=c.getApplicationContext();app.getSharedPreferences("rear_lyrics",0).registerOnSharedPreferenceChangeListener(modeListener);RearStageProProjection.modeCapabilitiesChanged(app);observeDisplay();app.getSharedPreferences("rear_theme",0).edit().remove("aod_style").apply();}if(enabled(app)&&!observing){observing=true;RearHostUpdates.observe(listener);changed();}}
 private static void observeDisplay(){try{android.hardware.display.DisplayManager dm=(android.hardware.display.DisplayManager)app.getSystemService(Context.DISPLAY_SERVICE);dm.registerDisplayListener(new android.hardware.display.DisplayManager.DisplayListener(){public void onDisplayAdded(int id){}public void onDisplayRemoved(int id){signal();}public void onDisplayChanged(int id){if(!enabled(app))return;signal();if(ThemeRearData.aodRenderAllowed(app)){main.removeCallbacks(aodTick);main.post(aodTick);}else main.removeCallbacks(aodTick);}},main);}catch(RuntimeException ignored){}}
 static void enable(Context c,boolean value){init(c);c.getSharedPreferences("rear_lyrics",0).edit().putBoolean("auto_enabled",value).apply();synchronized(ThemeRearRuntime.class){if(value&&!observing){observing=true;RearHostUpdates.observe(listener);}if(!value&&observing){observing=false;RearHostUpdates.unobserve(listener);}}if(!value){setTuneSupported(false);main.removeCallbacks(aodTick);ThemeRearData.clear();frame=false;life="disabled";}else{life="waiting";queriedAt=0;frame=false;changed();}posterChanged();signal();}
 static void changed(){if(app==null||!enabled(app))return;dirty.set(true);if(!queued.compareAndSet(false,true))return;io.execute(()->{try{do{dirty.set(false);if(!enabled(app))break;ThemeRearData.refresh(app);if(!error.equals("渲染异常"))error="";String key=ThemeRearData.notificationKey();long now=SystemClock.elapsedRealtime();if(!key.equals(signalKey)||now-signalAt>=2000){signalKey=key;signalAt=now;signal();}main.removeCallbacks(aodTick);main.post(aodTick);}while(dirty.get()&&enabled(app));}catch(Exception e){error=e.getClass().getSimpleName();RearLyricsTrace.record(app,"theme/projection",error);}finally{queued.set(false);if(dirty.get()&&enabled(app))changed();}});}
 private static final Runnable aodTick=new Runnable(){public void run(){if(app==null||!enabled(app)||!ThemeRearData.aodRenderAllowed(app)||!app.getSharedPreferences("rear_theme",0).getBoolean("aod",false))return;try{JSONObject a=ThemeRearData.aod(app);String line=a.optString("lineVersion")+":"+a.optInt("style")+":"+a.optInt("enabled");if(!line.equals(lastLine)){lastLine=line;notifyPath("/aod");} }catch(Exception ignored){}main.postDelayed(this,ThemeRearData.aodDelay(app));}};
 static void signal(){if(app==null)return;notifyPath("/snapshot");notifyPath("/signal");notifyPath("/aod");}
 static boolean standbyConversionAllowed(Context c){return enabled(c)&&!life.equals("pause")&&!life.equals("enterAod");}
 static void posterChanged(){notifyPath("/aod-poster");}
 private static void notifyPath(String p){try{app.getContentResolver().notifyChange(Uri.parse("content://"+AUTH+p),null);}catch(RuntimeException ignored){}}
 static void queried(){queriedAt=SystemClock.elapsedRealtime();}
 static synchronized void providerQuery(int uid,String caller,String route,JSONObject snapshot,String failure){providerCallerUid=uid;providerCaller=caller;providerRoute=route;providerQueries++;queried();
  // Renew only an already verified capability from an authorized, successful external renderer query.
  if(app!=null&&uid!=android.os.Process.myUid()&&("com.xiaomi.subscreencenter".equals(caller)||"com.android.thememanager".equals(caller))&&("/snapshot".equals(route)||"/aod".equals(route))&&(failure==null||"snapshot-pending".equals(failure))&&tuneSupported())tuneHostContact=SystemClock.elapsedRealtime();
  if(failure!=null){if(!failure.equals("snapshot-pending"))providerFailures++;providerResult=failure.equals("snapshot-pending")?"pending":"error:"+failure;return;}providerResult="ok";if(snapshot!=null){String song=snapshot.optString("songId");try{songFingerprint=song.isEmpty()?"":ThemeRearData.hash(song.getBytes(java.nio.charset.StandardCharsets.UTF_8)).substring(0,16);}catch(Exception ignored){songFingerprint="unavailable";}lyricVersion=snapshot.optString("lyricKey");lyricBytes=snapshot.optInt("lyricBytes");positionMs=snapshot.optLong("positionMs");anchorElapsedMs=snapshot.optLong("serverElapsedMs");}}
 static synchronized void nativeEvent(Context c,String build,int protocol,String event){boolean buildChanged=!connectedBuild.equals(build)||connectedProtocol!=protocol;connectedBuild=build;remoteProtocol=protocol;connectedProtocol=protocol;if(buildChanged||event.equals("init")){setTuneSupported(false);changed();}if(event.equals("init")){animationStarts=animationEnds=animationFallbacks=probeStarts=0;animationState="init";}if(!event.equals("aod-bound")&&!event.equals("aod-draw-timeout")&&!event.equals("aod-stage-retry"))life=event;queried();if(event.equals("enterAod")||event.equals("pause")){frame=false;StandbyNativeFrames.suspend();StandbyNativePages.suspend();}if(!event.equals("aod-bound"))RearLyricsTrace.record(c,"theme/lifecycle",event+" build="+build);}
 static synchronized void telemetry(Context c,JSONObject v){
  // Standalone standby has no lyric renderer status. A video report must never
  // overwrite the connected renderer identity or the lyric frame acknowledgement.
  if ("standby-direct".equals(v.optString("event"))) {
   JSONObject detail=v.optJSONObject("detail");
   if(detail!=null)RearLyricsTrace.record(c,"theme/standby-direct",detail.toString());
   return;
  }
  JSONObject st=v.optJSONObject("status");if(st==null)return;boolean supported=enabled(c)&&connectedProtocol==ThemeRearBuild.PROTOCOL&&acceptsTuneReceipt(connectedBuild,st.optString("themeBuildId"),st.optString("htmlBuildId"),st.optString("rendererBuildId"),st.optInt("protocolVersion"),st.optBoolean("tuneSupported"));boolean hasMiro=supported&&st.optBoolean("miroSupported")&&ThemeWorkshopProjection.exactTheme139Build(connectedBuild)&&connectedBuild.equals(ThemeWorkshopProjection.exactProfile(st.optString("themeBuildId"),st.optString("htmlBuildId"),st.optString("rendererBuildId"),st.optInt("protocolVersion"),st.optInt("workshopThemeAbi")));boolean changedMiro=miroReceipt!=hasMiro;miroReceipt=hasMiro;setTuneSupported(supported);if(changedMiro){RearStageProProjection.modeCapabilitiesChanged(c);changed();}rendererBuild=st.optString("rendererBuildId");htmlBuild=st.optString("htmlBuildId");remoteProtocol=st.optInt("protocolVersion");String event=v.optString("event");if(event.equals("standby-media")){JSONObject d=v.optJSONObject("detail");if(d!=null)RearLyricsTrace.record(c,"theme/standby-media",d.toString());}if(event.equals("aod-web-probe")){JSONObject d=v.optJSONObject("detail");if(d!=null){webProbe=d.toString();RearLyricsTrace.record(c,"theme/aod-web-probe",webProbe);}}if(event.equals("bridge-commit"))frame=false;if(event.equals("error")){error="渲染异常";frame=false;}if(event.equals("first-frame-output")){JSONObject d=v.optJSONObject("detail");frame=d!=null&&d.optBoolean("visible");if(frame){error="";renderedStage=st.optString("renderedStageId");}renderedAt=SystemClock.elapsedRealtime();}if(event.equals("first-frame-output")||event.equals("error"))RearLyricsTrace.record(c,"theme/"+event,"renderer="+rendererBuild+", stage="+st.optString("renderedStageId"));}
 static void aodQueried(JSONObject row){aodQueries++;String next=row.optString("rowVersion",row.optString("lineVersion"));boolean changed=!next.equals(aodLine);aodLine=next;positionMs=row.optLong("positionMs");anchorElapsedMs=row.optLong("serverElapsedMs");if(changed&&app!=null&&app.getSharedPreferences("rear_theme",0).getBoolean("diagnostics",false))RearLyricsTrace.record(app,"theme/aod-data","row="+aodLine+", queries="+aodQueries+", artwork="+!row.optString("coverKey").isEmpty()+", renderAllowed="+row.optInt("renderAllowed"));}
 static JSObject status(Context c){init(c);boolean enabled=enabled(c),mismatch=!connectedBuild.isEmpty()&&(!connectedBuild.matches("tingyu-theme-[A-Za-z0-9.-]+-maml")||remoteProtocol!=ThemeRearBuild.PROTOCOL);
  String state=!enabled?"disabled":mismatch?"incompatible":!error.isEmpty()?"error":life.equals("enterAod")||life.equals("pause")?"sleeping":frame&&!rendererBuild.isEmpty()&&!connectedBuild.isEmpty()?"rendered":queriedAt>0?"connected":"waiting";
  JSObject s=new JSObject().put("backendMode","theme").put("displayImplementation","MAML_THEME").put("enabled",enabled).put("active",enabled&&state.equals("rendered")).put("starting",false).put("sleeping",enabled&&state.equals("sleeping")).put("returnedToSystem",false)
   .put("rearHardwareSupported",Boolean.TRUE.equals(SettingsDeviceCapabilities.rearSupport(c))).put("rearDisplayId",RearLyricsCoordinator.findRearDisplayId(c))
   .put("themeState",state).put("themeBuildId",connectedBuild).put("themeRendererBuildId",rendererBuild).put("themeExpectedBuildId",ThemeRearBuild.THEME).put("themeTuneSupported",enabled&&tuneSupported()).put("themeMiroSupported",enabled&&miroSupported()).put("themePackageVersion",runningVersion()).put("themeProtocolVersion",remoteProtocol).put("themeLastQuery",queriedAt).put("themeAod",c.getSharedPreferences("rear_theme",0).getBoolean("aod",false)).put("themeAodStyle",0).put("themeAodDisplayMode",ThemeRearOptions.displayMode(c)).put("themeAodPhysicalVerified",false).put("themeRearDisplayState",ThemeRearData.displayState(c)).put("themeDiagnosticsEnabled",c.getSharedPreferences("rear_theme",0).getBoolean("diagnostics",false)).put("themeAnimationState",animationState).put("themeAnimationPhase",animationPhase).put("themeAnimationStarts",animationStarts).put("themeAnimationEnds",animationEnds).put("themeCoverState",coverState).put("themeAodExperimental",true).put("themeAodWebProbe",webProbe)
   .put("themeAuthority",AUTH).put("themeLastCallerUid",providerCallerUid).put("themeLastCallerPackage",providerCaller).put("themeLastRoute",providerRoute).put("themeProviderResult",providerResult).put("themeProviderQueries",providerQueries).put("themeProviderFailures",providerFailures).put("themeSongFingerprint",songFingerprint).put("themeLyricVersion",lyricVersion).put("themeLyricBytes",lyricBytes).put("themePositionMs",positionMs).put("themeAnchorElapsedMs",anchorElapsedMs)
   .put("message",message(state)).put("diagnostics","backend=theme, authority="+AUTH+", providerUid="+providerCallerUid+", caller="+providerCaller+", route="+providerRoute+", queries="+providerQueries+", failures="+providerFailures+", result="+providerResult+", songSha256="+songFingerprint+", lyricVersion="+lyricVersion+", lyricBytes="+lyricBytes+", positionMs="+positionMs+", theme="+connectedBuild+", renderer="+rendererBuild+", html="+htmlBuild+", protocol="+remoteProtocol+", lifecycle="+life+", stage="+renderedStage+", frame="+frame+", aodQueries="+aodQueries+", aodLine="+aodLine+", error="+error+", animation="+animationState+", phase="+animationPhase+", starts="+animationStarts+", ends="+animationEnds+", fallback="+animationFallbacks+", cover="+coverState+", nativeReceipt="+animationReceipt+", physicalFrame=unverified"+"\n"+StandbyNativePages.diagnostics(c));ThemeRearPackages.appendStatus(c,s);return s;
 }
 static volatile String webProbe="not-run";
 static volatile int animationStarts,animationEnds,animationFallbacks,probeStarts;static volatile String animationState="none",animationReason="",coverState="none";static volatile double animationPhase;private static long animationLogAt;
 private static final java.util.Map<String,Long> animationEngineLogAt=new java.util.HashMap<>();
 private static volatile String animationReceipt="none";
 static synchronized void animationReport(Context c,Uri u)throws Exception{
  JSONObject receipt=ThemeAodReport.decode(u);if(!enabled(c))return;
  String event=receipt.getString("event"),engine=receipt.getString("engine");
  animationPhase=receipt.getDouble("phase");animationState=event+"/"+engine;animationReason=receipt.getString("reason");
  animationStarts=Math.max(animationStarts,receipt.getInt("triggers"));
  if(event.equals("end"))animationEnds++;if(event.equals("fallback")||event.equals("watchdog"))animationFallbacks++;
  if(event.equals("probe-start"))probeStarts++;if(event.equals("cover-bound"))coverState="bitmap-bound; physical-unverified";
  receipt.put("lifecycle",life);animationReceipt=receipt.toString();
  long now=SystemClock.elapsedRealtime(),last=animationEngineLogAt.getOrDefault(engine,0L);
  if(c.getSharedPreferences("rear_theme",0).getBoolean("diagnostics",false)&&(!event.endsWith("property")||now-last>=180)){
   animationEngineLogAt.put(engine,now);RearLyricsTrace.record(c,"theme/aod-animation",animationReceipt);
  }
 }
 static boolean needsLegacyQualityFallback(){
  String version=runningVersion();
  if(version.isEmpty())return false;
  String[] parts=version.split("\\.");
  int major=Integer.parseInt(parts[0]),minor=Integer.parseInt(parts[1]),patch=Integer.parseInt(parts[2]);
  return major<1||major==1&&(minor<2||minor==2&&patch<10);
 }
 static String runningVersion(){java.util.regex.Matcher m=java.util.regex.Pattern.compile("tingyu-theme-([0-9]+\\.[0-9]+\\.[0-9]+)-.*").matcher(connectedBuild);return m.matches()?m.group(1):"";}
 static String message(String state){switch(state){case"disabled":return"未启用";case"connected":return"主题已连接";case"rendered":return"背屏渲染已回执";case"sleeping":return"背屏休眠，唤醒后同步";case"incompatible":return"主题版本不兼容，请导出并替换最新主题包";case"error":return"通信或渲染异常";default:return"等待系统主题读取；请安装并应用兼容主题";}}
}
