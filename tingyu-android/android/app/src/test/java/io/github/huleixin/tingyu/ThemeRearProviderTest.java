package io.github.huleixin.tingyu;
import android.content.*;import android.database.Cursor;import android.net.Uri;import android.util.Base64;
import androidx.test.core.app.ApplicationProvider;import org.junit.*;import org.junit.runner.RunWith;import org.robolectric.Robolectric;import org.robolectric.RobolectricTestRunner;import org.robolectric.annotation.Config;import org.robolectric.shadows.ShadowBinder;import org.json.*;import static org.junit.Assert.*;
@RunWith(RobolectricTestRunner.class) @Config(sdk=35)
public class ThemeRearProviderTest {
 Context context;ThemeRearProvider provider;
 @Before public void prepare()throws Exception{context=ApplicationProvider.getApplicationContext();context.getSharedPreferences("rear_lyrics",0).edit().clear().commit();ShadowBinder.setCallingUid(android.os.Process.myUid());RearNativeTrack.reset();ThemeRearData.clear();provider=Robolectric.buildContentProvider(ThemeRearProvider.class).create().get();}
 JSONObject query(String path)throws Exception{try(Cursor c=provider.query(Uri.parse("content://"+ThemeRearRuntime.AUTH+path),new String[]{"payload","code","queryMs"},"",new String[0]," ")){assertTrue(c.moveToFirst());return new JSONObject(new String(Base64.decode(c.getString(0),Base64.DEFAULT),java.nio.charset.StandardCharsets.UTF_8));}}
 void publish()throws Exception{JSONArray lines=new JSONArray().put(new JSONObject().put("fullText","真实时间轴").put("startTime",1.25).put("endTime",4).put("words",new JSONArray().put(new JSONObject().put("text","真实").put("startTime",1.25).put("endTime",2))));JSONObject conf=new JSONObject().put("activePlaybackContext","stage").put("playbackSongKey","local:one").put("theme",new JSONObject().put("primaryColor","#abcdef").put("token","must-not-export")).put("visualizerMode","monet").put("lyrics",new JSONObject().put("lines",lines));RearLyricsState.update(new JSONObject().put("config",conf).put("clock",new JSONObject().put("timelineId","real-owner").put("currentTime",25).put("duration",180).put("playerState","PAUSED").put("playbackRate",1.25).put("sentAtMs",System.currentTimeMillis())));ThemeRearData.refresh(context);}
 @Test public void disabledAndOtherBackendsNeverExportPlayback()throws Exception{for(String mode:new String[]{"shizuku","lsp","theme"}){context.getSharedPreferences("rear_lyrics",0).edit().putString("backend",mode).putBoolean("auto_enabled",!mode.equals("theme")).commit();assertFalse(query("/snapshot?rid=x").getJSONObject("result").getBoolean("enabled"));assertFalse(query("/image?key=bad&rid=x").getBoolean("ok"));}}
 @Test public void realStateUsesSecondsAndSparseClockWithoutCredentials()throws Exception{publish();context.getSharedPreferences("rear_lyrics",0).edit().putString("backend","theme").putBoolean("auto_enabled",true).commit();JSONObject s=query("/snapshot?rid=x").getJSONObject("result");assertEquals("local:one",s.getString("songId"));assertEquals(25_000,s.getLong("positionMs"));assertEquals(1.25,s.getDouble("rate"),.001);JSONObject lyrics=new JSONObject(new String(ThemeRearData.resource(s.getString("lyricKey")),java.nio.charset.StandardCharsets.UTF_8));assertEquals(1.25,lyrics.getJSONArray("lines").getJSONObject(0).getDouble("startTime"),.001);String config=new String(ThemeRearData.resource(s.getString("configKey")),java.nio.charset.StandardCharsets.UTF_8);assertFalse(config.contains("must-not-export"));assertNull(ThemeRearData.resource("/data/user/0/private"));assertTrue(query("/snapshot?rid=y").getJSONObject("result").getLong("revision")>s.getLong("revision"));}
 @Test public void disableRotatesOldControlCapabilities()throws Exception{publish();JSONObject s=ThemeRearData.snapshot(context);assertTrue(ThemeRearData.accepts(s.getString("session"),s.getLong("generation"),s.getString("nonce")));ThemeRearData.clear();assertFalse(ThemeRearData.accepts(s.getString("session"),s.getLong("generation"),s.getString("nonce")));}
 @Test public void standbyFollowsStopAndQueueClearButPreservesPausedAndBufferingTracks() throws Exception {
  publish();
  RearLyricsState.update(new JSONObject().put("config",new JSONObject().put("activePlaybackContext","main")));
  RearNativeTrack.bindNative("owner","song",new com.getcapacitor.JSObject().put("durationMs",80000));
  RearNativeTrack.onPlayback(false,12345);ThemeRearData.refresh(context);
  assertEquals(12345,ThemeRearData.snapshot(context).getInt("positionMs"));
  assertFalse(ThemeRearData.snapshot(context).optBoolean("idle"));
  assertEquals(0,ThemeRearData.aod(context).getInt("idle"));
  RearNativeTrack.onBuffering(true);assertFalse(ThemeRearData.snapshot(context).optBoolean("idle"));
  RearNativeTrack.onBuffering(false);RearNativeTrack.markStandby("song");
  assertEquals("default",ThemeRearData.snapshot(context).getJSONObject("wallpaper").getString("id"));
  JSONObject idle=ThemeRearData.aod(context);assertEquals(1,idle.getInt("idle"));assertEquals("",idle.getString("songId"));assertEquals("",idle.getString("current"));
  RearNativeTrack.onPlayback(true,12345);assertFalse(ThemeRearData.snapshot(context).optBoolean("idle"));
  RearNativeTrack.handoff("owner");assertTrue(ThemeRearData.snapshot(context).optBoolean("pending"));
  RearNativeTrack.clear();assertTrue(ThemeRearData.snapshot(context).optBoolean("idle"));
 }
 @Test public void nativePosterReadsOnlyCurrentJpegAndItsCrop()throws Exception{
  context.getSharedPreferences("rear_lyrics",0).edit().putString("backend","theme").putBoolean("auto_enabled",true).commit();
   JSONObject spec=StandbyMedia.INSTANCE.defaults().put("id",UUID_FOR_POSTER).put("kind","photo").put("x",.2).put("zoom",2.5);
  java.io.File cover=StandbyMedia.INSTANCE.draftFile(context,UUID_FOR_POSTER,"poster");cover.getParentFile().mkdirs();
  byte[] bytes;try(java.io.InputStream in=context.getAssets().open(StandbyMedia.DEFAULT_POSTER)){bytes=in.readAllBytes();}
  java.nio.file.Files.write(cover.toPath(),bytes);
  StandbyMedia.INSTANCE.save(context,spec);
  Uri uri=Uri.parse("content://"+ThemeRearRuntime.AUTH+"/aod-poster");
  try(Cursor c=provider.query(uri,new String[]{"id","bitmap","x","zoom"},null,null,null)){
   assertTrue(c.moveToFirst());assertEquals(UUID_FOR_POSTER,c.getString(0));assertArrayEquals(bytes,c.getBlob(1));assertEquals(.2,c.getDouble(2),.001);assertEquals(2.5,c.getDouble(3),.001);assertEquals(uri,c.getNotificationUri());
  }
  java.nio.file.Files.delete(cover.toPath());
  try(Cursor c=provider.query(uri,new String[]{"id","bitmap","x","zoom"},null,null,null)){
   assertTrue(c.moveToFirst());assertEquals("default",c.getString(0));assertTrue(c.isNull(1));assertEquals(.5,c.getDouble(2),.001);assertEquals(1.0,c.getDouble(3),.001);
  }
  assertEquals(UUID_FOR_POSTER,StandbyMedia.INSTANCE.current(context).getString("id"));
  StandbyMedia.INSTANCE.save(context,StandbyMedia.INSTANCE.defaults());
  try(Cursor c=provider.query(uri,null,null,null,null)){assertTrue(c.moveToFirst());assertTrue(c.isNull(c.getColumnIndexOrThrow("bitmap")));assertEquals("default",c.getString(c.getColumnIndexOrThrow("id")));}
 }
 private static final String UUID_FOR_POSTER="12345678-1234-1234-1234-123456789012";
 @Test public void standbyReceiptOnlyAppliesToTheCurrentSavedRevision()throws Exception{
  context.getSharedPreferences("rear_lyrics",0).edit().putString("backend","theme").putBoolean("auto_enabled",true).commit();
  JSONObject first=StandbyMedia.INSTANCE.save(context,StandbyMedia.INSTANCE.defaults());
  String firstRevision=first.getString("revision");
  assertTrue(StandbyMedia.acknowledge(context,firstRevision,"loading"));
  assertEquals("loading",context.getSharedPreferences("rear_theme",0).getString("standby_sync",null));
  JSONObject saved=StandbyMedia.INSTANCE.save(context,first.put("x",.8).put("loop",false));
  String currentRevision=saved.getString("revision");
  assertNotEquals(firstRevision,currentRevision);
  assertNull(context.getSharedPreferences("rear_theme",0).getString("standby_sync",null));
  assertFalse(query("/standby-status?phase=playing&rev="+firstRevision).getJSONObject("result").getBoolean("accepted"));
  assertTrue(query("/standby-status?phase=playing&rev="+currentRevision).getJSONObject("result").getBoolean("accepted"));
  assertTrue(StandbyMedia.acknowledge(context,currentRevision,"loading"));
  assertEquals("playing",context.getSharedPreferences("rear_theme",0).getString("standby_sync",null));
  try(Cursor c=provider.query(Uri.parse("content://"+ThemeRearRuntime.AUTH+"/aod-poster"),new String[]{"revision"},null,null,null)){
   assertTrue(c.moveToFirst());assertEquals(currentRevision,c.getString(0));
  }
 }
 @Test(expected=SecurityException.class)public void arbitraryUidCannotRead(){ShadowBinder.setCallingUid(34567);provider.query(Uri.parse("content://"+ThemeRearRuntime.AUTH+"/snapshot"),null,null,null,null);}
 @Test(expected=IllegalArgumentException.class)public void rejectsSqlSelection(){provider.query(Uri.parse("content://"+ThemeRearRuntime.AUTH+"/snapshot"),null,"1=1",null,null);}
 @Test public void nativeOwnerReplacesStaleFrontSongAndRejectsOldCommands()throws Exception{
 publish();JSONObject old=ThemeRearData.snapshot(context);RearLyricsState.update(new JSONObject().put("config",new JSONObject().put("activePlaybackContext","main").put("playbackSongKey","local:one").put("theme",new JSONObject().put("primaryColor","#abcdef")).put("visualizerMode","diorama")));
 RearNativeTrack.bindNative("native-lease","online:new",new com.getcapacitor.JSObject().put("title","New real native owner").put("durationMs",180000));RearNativeTrack.onPlayback(false,54000,1.5f);
 ThemeRearData.refresh(context);JSONObject next=ThemeRearData.snapshot(context);assertEquals("online:new",next.getString("songId"));assertEquals("diorama",next.getString("stageId"));assertEquals(54000,next.getLong("positionMs"));assertEquals(0,next.getLong("lyricOffsetMs"));assertFalse(ThemeRearData.accepts(old.getString("session"),old.getLong("generation"),old.getString("nonce")));
 JSONObject lyric=new JSONObject(new String(ThemeRearData.resource(next.getString("lyricKey")),java.nio.charset.StandardCharsets.UTF_8));assertEquals("online:new",lyric.getString("songId"));assertFalse(lyric.toString().contains("真实时间轴"));
 String tx=next.getString("transactionId");RearNativeTrack.onPlayback(false,78000,1.5f);ThemeRearData.refresh(context);assertEquals(tx,ThemeRearData.snapshot(context).getString("transactionId"));
 }
}
