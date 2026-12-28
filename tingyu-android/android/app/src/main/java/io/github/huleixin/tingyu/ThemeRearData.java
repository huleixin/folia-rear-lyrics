package io.github.huleixin.tingyu;

import android.content.Context;
import android.graphics.*;
import android.os.SystemClock;
import org.json.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.zip.CRC32;

/** Typed projection of Tingyu's existing playback/visual authorities. No player, network lyrics or private paths. */
final class ThemeRearData {
 static final String SESSION=UUID.randomUUID().toString();static String NONCE=UUID.randomUUID().toString();private static long wireRevision;
 static final String[] MODES={"cadenza","cappella","claddagh","classic","diorama","fume","hanabi","nebbia","machi","metaphor","miro","lumiere","monet","partita","pendolo","sonnet","still","tempera","tilt","tune"};
 private static final String[] VISUAL={"rearQuality","rearQualityLimited","rearPerformanceTier","theme","subtitleTheme","isDaylight","visualizerMode","visualizerFrameRate","visualizerTunings","background","lyricsFontScale","subtitleFontScale","visualizerOpacity","subtitleOverlayOpacity","subtitleOverlayBackground","subtitleUpcomingLyricsBlur","showHarmonySubtitle","harmonySubtitleBackground","staticMode","hideTranslationSubtitle","showSubtitleTranslation","subtitleContentMode","subtitleOverlayLayout","cappellaCustomEmojiImages","cappellaCustomAvatarImages","monetPortraitImage","temperaLayerImageAssets","rearTapControls"};
 private static JSONObject config=new JSONObject(),frontClock=new JSONObject(),uploadedFont;
 private static JSONArray lines=new JSONArray();
 private static int sourceRevision=-1;private static long revision,discontinuity,generation=1;
 private static String owner="",song="",epoch="",lyricVersion="",configKey="",lyricsKey="",coverKey="",transaction="",title="",artist="";
 private static String projectedStamp="";private static long lastWireAt,lastWirePosition;private static boolean lastWirePlaying;private static double lastWireRate=1;
 private static String nativeLyricStamp="",artStamp="",mode="classic";private static long nextLyricTry;
 private static final LinkedHashMap<String,byte[]> resources=new LinkedHashMap<>(16,.75f,true);
 private static long resourceBytes;
 private static final ThemeBackgroundImage backgroundImage = new ThemeBackgroundImage();
 private static JSONObject anchor=new JSONObject();
 private static boolean nativeOwned;
 static synchronized void clear(){backgroundImage.clear();ThemeRearArtwork.clear();NONCE=UUID.randomUUID().toString();generation++;resources.clear();resourceBytes=0;configKey=lyricsKey=coverKey="";nativeLyricStamp=artStamp=projectedStamp="";}
 static String hash(byte[] bytes)throws Exception{StringBuilder s=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes))s.append(String.format(Locale.ROOT,"%02x",b&255));return s.toString();}
 static long crc(byte[] b){CRC32 c=new CRC32();c.update(b);return c.getValue();}
 static synchronized String store(byte[] bytes)throws Exception{
  if(bytes.length>2*1024*1024)throw new IllegalArgumentException("theme resource too large");String key=hash(bytes);if(!resources.containsKey(key)){resources.put(key,bytes);resourceBytes+=bytes.length;}
  while(resources.size()>24||resourceBytes>12*1024*1024){String oldest=resources.keySet().stream().filter(k->!k.equals(configKey)&&!k.equals(lyricsKey)&&!k.equals(coverKey)&&!k.equals(backgroundImage.key())).findFirst().orElseThrow();resourceBytes-=resources.remove(oldest).length;}return key;
 }
 static synchronized boolean workshopOwnerMatches(JSONObject snapshot,JSONObject track){return nativeOwned&&owner.equals(track.optString("outputSessionId")+":"+track.optString("epoch")+":"+track.optString("songKey"))&&song.equals(track.optString("songKey"))&&epoch.equals(track.optString("epoch"))&&transaction.equals(snapshot.optString("transactionId"))&&accepts(snapshot.optString("session"),snapshot.optLong("generation",-1),snapshot.optString("nonce"));}
 static synchronized boolean accepts(String session,long expectedGeneration,String nonce){if(!SESSION.equals(session)||generation!=expectedGeneration||!NONCE.equals(nonce))return false;JSONObject current=RearNativeTrack.snapshot();return !nativeOwned||song.equals(current.optString("songKey"))&&epoch.equals(current.optString("epoch"));}
 static synchronized byte[] resource(String key){if(key==null||!key.matches("[0-9a-f]{64}"))return null;return resources.get(key);}
 static synchronized void refresh(Context c)throws Exception{
  JSONObject packet=new JSONObject(RearLyricsState.snapshot(sourceRevision));JSONObject next=packet.optJSONObject("config");
  if(packet.has("uploadedFont"))uploadedFont=packet.optJSONObject("uploadedFont");
  if(next!=null){config=next;sourceRevision=packet.optInt("revision",sourceRevision);}
  JSONObject wc=packet.optJSONObject("clock");if(wc!=null)frontClock=wc;
  JSONObject track=RearNativeTrack.snapshot();nativeOwned=!track.optString("songKey").isEmpty()&&!"stage".equals(config.optString("activePlaybackContext"));
  String nextSong=nativeOwned?track.optString("songKey"):config.optString("playbackSongKey");
  String nextEpoch=nativeOwned?track.optString("epoch"):frontClock.optString("timelineId");
  String nextOwner=(nativeOwned?track.optString("outputSessionId"):config.optString("playbackSessionId"))+":"+nextEpoch+":"+nextSong;
  boolean changed=!nextOwner.equals(owner);
  if(changed){owner=nextOwner;song=nextSong;epoch=nextEpoch;generation++;discontinuity++;lines=new JSONArray();lyricsKey=configKey="";nativeLyricStamp="";artStamp="";coverKey="";nextLyricTry=0;}
  title=nativeOwned?track.optString("title"):config.optJSONObject("song")==null?"":config.optJSONObject("song").optString("name");artist=nativeOwned?track.optString("artist"):config.optString("songArtist");
  JSONArray nextLines=null;Boolean wordTimed=null;String fingerprint;
  if(nativeOwned){
   var record=io.github.huleixin.tingyu.playback.UnifiedLyricsStore.get(c).get(song);
   fingerprint=owner+":"+io.github.huleixin.tingyu.coloros.ColorOsLyricBridge.fingerprint(song)+":"+(record==null?-1:record.revision);
   if(!fingerprint.equals(nativeLyricStamp)||lines.length()==0&&SystemClock.elapsedRealtime()>=nextLyricTry){
    JSONObject result=new JSONObject(RearNativeLyricLines.json(c,song,epoch));nextLyricTry=SystemClock.elapsedRealtime()+5000;
    if(song.equals(RearNativeTrack.snapshot().optString("songKey"))&&epoch.equals(RearNativeTrack.epoch())){nextLines=result.optJSONArray("lines");wordTimed=result.has("isWordByWord")?result.optBoolean("isWordByWord"):null;if(nextLines!=null)nativeLyricStamp=fingerprint;}
   }
  }else{JSONObject lyric=config.optJSONObject("lyrics");nextLines=lyric==null?null:lyric.optJSONArray("lines");wordTimed=lyric!=null&&lyric.has("isWordByWord")?lyric.optBoolean("isWordByWord"):null;fingerprint=String.valueOf(sourceRevision);}
  if(nextLines!=null)lines=nextLines;
  // A front config for another song may provide style, never that other song's lyrics/art.
  String newLyrics=nextLines==null&&!lyricsKey.isEmpty()?lyricsKey:store(new JSONObject().put("units","seconds").put("isWordByWord",wordTimed).put("songId",song).put("lines",lines).toString().getBytes(StandardCharsets.UTF_8));
  if(!newLyrics.equals(lyricsKey)){lyricsKey=newLyrics;revision++;}
  String selected=config.optString("visualizerMode","classic");
  if(config.optJSONObject("randomVisualizer")!=null){JSONObject policy=new JSONObject(config.getJSONObject("randomVisualizer").toString());JSONArray modes=policy.optJSONArray("modes"),filtered=new JSONArray();if(modes!=null)for(int i=0;i<modes.length();i++){String candidate=modes.optString(i);if(RearStageProProjection.allowedStyles(true,ThemeRearRuntime.tuneSupported(),ThemeRearRuntime.miroSupported()).contains(candidate))filtered.put(candidate);}policy.put("modes",filtered);selected=RearRandomVisualizer.select(policy,song,selected);}
  if(ThemeWorkshopProjection.supported(c)){WorkshopRearAutomation.Receipt workshop=WorkshopRearAutomation.resolveTheme(c,RearLyricsState.appOwnedRandomInput());if(workshop.getBuiltin()!=null)selected=workshop.getBuiltin();}
  boolean legacyFree=config.optBoolean("rearQualityLimited")&&ThemeRearRuntime.needsLegacyQualityFallback();
  JSONObject pro=legacyFree?null:RearStageProProjection.selection(config,track,true);
  if(pro!=null)selected=pro.optString("stage");
  if(legacyFree||!Arrays.asList(MODES).contains(selected)||("tune".equals(selected)&&!ThemeRearRuntime.tuneSupported())||("miro".equals(selected)&&!ThemeRearRuntime.miroSupported()))selected="classic";
  if(changed||!selected.equals(mode)){mode=selected;transaction=SESSION+"-"+(++revision);}
  boolean proLimited="eco".equals(config.optString("rearQuality"))||"low".equalsIgnoreCase(config.optString("rearPerformanceTier"))||"enterAod".equals(ThemeRearRuntime.life);
  String nextStamp=sourceRevision+":"+legacyFree+":"+mode+":"+owner+":"+title+":"+artist
    +":"+RearStageProProjection.stamp(pro)+":"+proLimited;
  if(!nextStamp.equals(projectedStamp)||configKey.isEmpty()){
  JSONObject projected=new JSONObject();for(String key:VISUAL)if(config.has(key))projected.put(key,config.get(key));
  if(legacyFree)projected.put("staticMode",true).put("visualizerFrameRate",30)
    .put("background",new JSONObject().put("mode","common").put("transparent",true));
  projected.put("visualizerMode",mode).put("songTitle",title).put("songArtist",artist);
  RearStageProProjection.applyThemeTuning(c,projected,pro,proLimited);
  // Inline only app-published image/font bytes; cache immutable resources and replace their URLs with capability keys.
  JSONObject font=uploadedFont;if(font!=null&&font.optString("url").startsWith("data:")&&font.optString("url").length()<1500000)projected.put("uploadedFont",new JSONObject().put("id",font.optString("id")).put("family",font.optString("family")).put("url",font.optString("url")));
  // Projection rewrites URLs. Never mutate the saved source when re-projecting
  // a track, changing quality or renewing an evicted resource.
  projected = new JSONObject(projected.toString());
  projectBackground(projected);
  projectImages(projected,0);
  String newConfig=store(projected.toString().getBytes(StandardCharsets.UTF_8));if(!newConfig.equals(configKey)){configKey=newConfig;revision++;}projectedStamp=nextStamp;}
  String art=io.github.huleixin.tingyu.playback.NativePlaylist.get().artworkFor(song);
  if(art==null||art.isEmpty())art=song.equals(config.optString("playbackSongKey"))?config.optString("coverUrl",""):"";
  if(!art.equals(artStamp)||coverKey.isEmpty()){
   if(art.startsWith("data:image/")){String key=imageResource(art);if(key!=null){coverKey=key;artStamp=art;}}
   Bitmap bitmap=io.github.huleixin.tingyu.playback.NativeArtworkRepository.get(c).peek(song);
   if(bitmap!=null){int edge=Math.max(bitmap.getWidth(),bitmap.getHeight());float ratio=Math.min(1,976f/edge);Bitmap scaled=Bitmap.createScaledBitmap(bitmap,Math.max(1,(int)(bitmap.getWidth()*ratio)),Math.max(1,(int)(bitmap.getHeight()*ratio)),true);java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();scaled.compress(Bitmap.CompressFormat.JPEG,82,out);coverKey=store(out.toByteArray());if(scaled!=bitmap)scaled.recycle();artStamp=art;}
  }
  ThemeRearArtwork.update(coverKey,resource(coverKey));
  anchor=track;
 }
 private static List<String> jsonKeys(JSONObject o){List<String> keys=new ArrayList<>();for(Iterator<String> i=o.keys();i.hasNext();)keys.add(i.next());return keys;}
 static synchronized void projectBackground(JSONObject visual) throws Exception {
  JSONObject bg = visual.optJSONObject("background");
  JSONObject image = bg == null ? null : bg.optJSONObject("customImage");
  if (image == null) { backgroundImage.clear(); return; }
  String text = image.optString("url");
  image.remove("url");
  String quality = visual.optBoolean("rearQualityLimited") ? "auto" : visual.optString("rearQuality","auto");
  String key = backgroundImage.project(text, bg, visual.optString("visualizerMode"), quality);
  if (key == null) { bg.remove("customImage"); backgroundImage.clear(); }
  else image.put("url", "theme-resource:" + key);
 }
 private static void projectImages(Object value,int depth)throws Exception{
  if(depth>12)return;
  if(value instanceof JSONObject){JSONObject o=(JSONObject)value;for(String k:jsonKeys(o)){Object v=o.get(k);if(v instanceof String&&((String)v).matches("(?i)^(file:|content:|blob:|https?:).*")){o.remove(k);continue;}if(k.toLowerCase(Locale.ROOT).matches(".*(cookie|token|password|secret|authorization|account).*")){o.remove(k);continue;}if(v instanceof String&&((String)v).startsWith("data:image/")&&((String)v).contains(";base64,")){String text=(String)v;if(text.length()>8*1024*1024){o.remove(k);continue;}String key=imageResource(text);if(key==null)o.remove(k);else o.put(k,"theme-resource:"+key);}else projectImages(v,depth+1);}}
  else if(value instanceof JSONArray){JSONArray a=(JSONArray)value;for(int i=0;i<a.length();i++){Object v=a.get(i);if(v instanceof String&&((String)v).matches("(?i)^(file:|content:|blob:|https?:).*"))a.put(i,JSONObject.NULL);else if(v instanceof String&&((String)v).startsWith("data:image/")){String key=imageResource((String)v);a.put(i,key==null?JSONObject.NULL:"theme-resource:"+key);}else projectImages(v,depth+1);}}
 }
 private static String imageResource(String text)throws Exception{
  if(!text.startsWith("data:image/")||!text.contains(";base64,")||text.length()>8*1024*1024)return null;
  byte[] bytes;try{bytes=android.util.Base64.decode(text.substring(text.indexOf(',')+1),android.util.Base64.DEFAULT);}catch(IllegalArgumentException invalid){return null;}BitmapFactory.Options opts=new BitmapFactory.Options();opts.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);if(opts.outWidth<=0||opts.outHeight<=0||opts.outWidth>32768||opts.outHeight>32768)return null;
  opts.inJustDecodeBounds=false;opts.inSampleSize=1;while(Math.max(opts.outWidth,opts.outHeight)/opts.inSampleSize>1952)opts.inSampleSize*=2;
  Bitmap source=BitmapFactory.decodeByteArray(bytes,0,bytes.length,opts);if(source==null)return null;
  float ratio=Math.min(1,976f/Math.max(source.getWidth(),source.getHeight()));Bitmap scaled=Bitmap.createScaledBitmap(source,Math.max(1,(int)(source.getWidth()*ratio)),Math.max(1,(int)(source.getHeight()*ratio)),true);java.io.ByteArrayOutputStream out=new java.io.ByteArrayOutputStream();scaled.compress(scaled.hasAlpha()?Bitmap.CompressFormat.PNG:Bitmap.CompressFormat.JPEG,82,out);if(scaled!=source)scaled.recycle();source.recycle();byte[] result=out.toByteArray();return result.length>2*1024*1024?null:store(result);
 }
 static synchronized String notificationKey(){JSONObject t=RearNativeTrack.snapshot();return generation+":"+revision+":"+configKey+":"+lyricsKey+":"+coverKey+":"+t.optBoolean("playing")+":"+t.optDouble("playbackRate",1);}
 private static double band(JSONObject value,String key){double n=value==null?0:value.optDouble(key,0);return Double.isFinite(n)?Math.max(0,Math.min(1,n)):0;}
 private static JSONObject audio()throws Exception{JSONObject packet=new JSONObject(RearLyricsState.snapshot(sourceRevision)),a=packet.optJSONObject("audio"),bands=a==null?null:a.optJSONObject("bands"),out=new JSONObject();for(String key:new String[]{"bass","lowMid","mid","vocal","treble"})out.put(key,band(bands,key));return new JSONObject().put("audioPower",band(a,"audioPower")).put("bands",out);}
 static synchronized JSONObject snapshot(Context c)throws Exception{
  if(!nativeOwned){JSONObject delta=new JSONObject(RearLyricsState.snapshot(sourceRevision));if(delta.optJSONObject("clock")!=null)frontClock=delta.optJSONObject("clock");}
  JSONObject t=RearNativeTrack.snapshot();boolean same=nativeOwned&&song.equals(t.optString("songKey"))&&epoch.equals(t.optString("epoch"));
  String liveKey="stage".equals(config.optString("activePlaybackContext"))?"":t.optString("songKey");
  String visibleKey=liveKey.isEmpty()?config.optString("playbackSongKey"):liveKey;
  boolean switching="handoff".equals(t.optString("engine"))||t.optBoolean("buffering");
  boolean frontIdle=liveKey.isEmpty()&&!switching&&"IDLE".equals(frontClock.optString("playerState"));
  if(RearNativeTrack.standbyFor(visibleKey)||!switching&&(visibleKey.isEmpty()||frontIdle))
   return new JSONObject().put("enabled",true).put("idle",true).put("explicitStop",RearNativeTrack.standbyFor(visibleKey)).put("wallpaper",StandbyMedia.INSTANCE.current(c));
  if(liveKey.isEmpty()&&switching)return new JSONObject().put("enabled",true).put("pending",true);
  if(nativeOwned&&!same){ThemeRearRuntime.changed();return new JSONObject().put("enabled",true).put("pending",true).put("songId",t.optString("songKey")).put("generation",t.optLong("generation"));}
  long now=SystemClock.elapsedRealtime();long position=same?t.optLong("positionMs"):Math.round(frontClock.optDouble("currentTime")*1000);
  boolean playing=same?t.optBoolean("playing"):"PLAYING".equals(frontClock.optString("playerState"));
  double rate=same?t.optDouble("playbackRate",1):frontClock.optDouble("playbackRate",1);long duration=same?t.optLong("durationMs"):Math.round(frontClock.optDouble("duration")*1000);
  if(!same&&playing)position+=Math.max(0,System.currentTimeMillis()-frontClock.optLong("sentAtMs",System.currentTimeMillis()))*rate;
  if(lastWireAt>0&&lastWirePlaying&&playing&&Math.abs(position-(lastWirePosition+(now-lastWireAt)*lastWireRate))>300)discontinuity++;lastWirePosition=position;lastWireAt=now;lastWirePlaying=playing;lastWireRate=rate;
  long event=0;
  byte[] lyric=resource(lyricsKey);if(lyric==null||configKey.isEmpty())return new JSONObject().put("enabled",true).put("pending",true);
  return new JSONObject().put("enabled",true).put("schema",1).put("apkBuildId",BuildConfig.VERSION_NAME+"-"+BuildConfig.VERSION_CODE).put("protocolVersion",ThemeRearBuild.PROTOCOL).put("expectedThemeBuildId",ThemeRearBuild.THEME).put("expectedRendererBuildId",ThemeRearBuild.RENDERER)
   .put("session",SESSION).put("generation",generation).put("revision",++wireRevision).put("transactionId",transaction).put("songId",song).put("title",title).put("artist",artist)
   .put("positionMs",position).put("durationMs",Math.max(duration,position)).put("playing",playing).put("rate",rate).put("serverWallMs",System.currentTimeMillis()).put("serverElapsedMs",now).put("discontinuity",event+discontinuity)
   .put("audio",audio()).put("lyricOffsetMs",nativeOwned?0:frontClock.optDouble("lyricOffsetMs",0)).put("lyricKey",lyricsKey).put("lyricBytes",lyric.length).put("lyricCrc32",crc(lyric)).put("configKey",configKey).put("coverKey",coverKey).put("stage",Arrays.asList(MODES).indexOf(mode)).put("stageId",mode).put("nonce",NONCE).put("debug",false);
 }
 static synchronized long aodDelay(Context c){try{JSONObject s=snapshot(c);if(!s.optBoolean("playing"))return 30000;double p=s.optLong("positionMs")-s.optDouble("lyricOffsetMs",0),rate=s.optDouble("rate",1);for(int i=0;i<lines.length();i++){double start=lines.getJSONObject(i).optDouble("startTime")*1000;if(start>p)return Math.max(250,Math.min(60000,(long)((start-p)/Math.max(.1,rate))+20));}}catch(Exception ignored){}return 30000;}
 private static int fit(String text,int initial){Paint paint=new Paint();paint.setTypeface(Typeface.create("sans-serif",Typeface.BOLD));int size=initial;while(size>22){paint.setTextSize(size);if(paint.measureText(text)<1080*.65*2)break;size-=2;}return size;}
 static synchronized JSONObject aod(Context c)throws Exception{
  JSONObject s=snapshot(c);long ms=s.optLong("positionMs")-(long)s.optDouble("lyricOffsetMs",0);int index=-1;for(int i=0;i<lines.length();i++)if(lines.getJSONObject(i).optDouble("startTime")*1000<=ms)index=i;
  JSONObject theme=config.optJSONObject("theme");String color=theme==null?"#b2c8be":theme.optString("primaryColor","#b2c8be");
  boolean idle=s.optBoolean("idle");
  return new JSONObject().put("idle",idle?1:0).put("displayMode","stage".equals(c.getSharedPreferences("rear_theme",0).getString("aod_display_mode","simple"))?1:0).put("displayState",displayState(c)).put("songId",idle?"":song).put("title",idle?"":title).put("artist",idle?"":artist).put("coverKey",ThemeRearArtwork.key()).put("discontinuity",s.optLong("discontinuity")).put("lineIndex",index).put("generation",generation).put("serverElapsedMs",SystemClock.elapsedRealtime()).put("rowVersion",generation+":"+index).put("renderAllowed",aodRenderAllowed(c)?1:0).put("diagnostics",c.getSharedPreferences("rear_theme",0).getBoolean("diagnostics",false)?1:0).put("previous",idle?"":line(index-1)).put("current",idle?"":line(index)).put("next",idle?"":line(index+1)).put("lineVersion",generation+":"+index+":"+revision).put("playing",s.optBoolean("playing")?1:0).put("positionMs",ms).put("color",color).put("currentSize",fit(line(index),54)).put("inactiveSize",fit(line(index-1)+line(index+1),42)).put("style",0).put("enabled",c.getSharedPreferences("rear_theme",0).getBoolean("aod",false)?1:0).put("offsetX",(index%3-1)*3).put("offsetY",(index%5-2)*2);
 }
 static int displayState(Context c){try{android.hardware.display.DisplayManager m=(android.hardware.display.DisplayManager)c.getSystemService(Context.DISPLAY_SERVICE);android.view.Display d=m.getDisplay(RearLyricsCoordinator.findRearDisplayId(c));return d==null?android.view.Display.STATE_UNKNOWN:d.getState();}catch(Exception ignored){return android.view.Display.STATE_UNKNOWN;}}
 static boolean renderableDisplayState(int state){return state==android.view.Display.STATE_ON||state==android.view.Display.STATE_DOZE;}
 static boolean aodRenderAllowed(Context c){int state=displayState(c);return renderableDisplayState(state);}

 private static String line(int i)throws Exception{return i<0||i>=lines.length()?"":lines.getJSONObject(i).optString("fullText");}
}
