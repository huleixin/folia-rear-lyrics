package io.github.huleixin.tingyu;

import android.content.*;
import android.content.pm.*;
import android.database.*;
import android.net.Uri;
import android.os.*;
import android.util.Base64;
import org.json.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

/** Only typed, bounded playback data is exported. No file/URL proxy, login state or shell operations. */
public final class ThemeRearProvider extends ContentProvider {
 private long lastCommand;private final Set<String> commands=new LinkedHashSet<>();
 @Override public boolean onCreate(){ThemeRearRuntime.init(getContext());return true;}
 private void authorize(){int uid=Binder.getCallingUid();if(uid==android.os.Process.myUid())return;PackageManager pm=getContext().getPackageManager();String[] pkgs=pm.getPackagesForUid(uid);if(pkgs!=null)for(String pkg:pkgs)try{ApplicationInfo info=pm.getApplicationInfo(pkg,0);if((pkg.equals("com.xiaomi.subscreencenter")||pkg.equals("com.android.thememanager"))&&(info.flags&(ApplicationInfo.FLAG_SYSTEM|ApplicationInfo.FLAG_UPDATED_SYSTEM_APP))!=0)return;}catch(PackageManager.NameNotFoundException ignored){}throw new SecurityException("Theme caller denied");}
 @Override public Cursor query(Uri u,String[] projection,String selection,String[] args,String order){
  final int uid=Binder.getCallingUid();final String route=u==null?"<null>":String.valueOf(u.getPath());final String caller=callerName(uid);Cursor result=null;String failure=null;JSONObject snapshot=null;
  try{result=queryInternal(u,projection,selection,args,order);if("/snapshot".equals(route)&&result!=null&&result.moveToFirst()){int code=result.getColumnIndex("code"),payload=result.getColumnIndex("payload");if(code>=0&&payload>=0&&result.getInt(code)==200){JSONObject envelope=new JSONObject(new String(Base64.decode(result.getString(payload),Base64.DEFAULT),StandardCharsets.UTF_8));snapshot=envelope.optJSONObject("result");}else if(code>=0&&payload>=0){JSONObject envelope=new JSONObject(new String(Base64.decode(result.getString(payload),Base64.DEFAULT),StandardCharsets.UTF_8));failure=envelope.optString("error","query-rejected");}}
   if(result!=null&&"/snapshot".equals(route)&&snapshot!=null&&snapshot.optBoolean("pending"))failure="snapshot-pending";
   ThemeRearRuntime.providerQuery(uid,caller,route,snapshot,failure);
   // Diagnostics inspect the envelope; restore the cursor so MAML receives it at the initial position.
   if(result!=null)result.moveToPosition(-1);
   return result;
  }catch(RuntimeException e){ThemeRearRuntime.providerQuery(uid,caller,route,null,e.getClass().getSimpleName());if(result!=null)result.close();throw e;}
  catch(Exception e){ThemeRearRuntime.providerQuery(uid,caller,route,null,e.getClass().getSimpleName());if(result!=null)result.close();throw new IllegalArgumentException("Theme query failed",e);}
 }
 private String callerName(int uid){if(uid==android.os.Process.myUid())return getContext().getPackageName();try{String[] names=getContext().getPackageManager().getPackagesForUid(uid);if(names!=null)for(String name:names)if(name.equals("com.xiaomi.subscreencenter")||name.equals("com.android.thememanager"))return name;}catch(RuntimeException ignored){}return "uid:"+uid;}
 private Cursor queryInternal(Uri u,String[] projection,String selection,String[] args,String order){authorize();
  if(!ThemeRearRuntime.AUTH.equals(u.getAuthority())||u.toString().length()>8192||selection!=null&&!selection.trim().isEmpty()||args!=null&&args.length>0||order!=null&&!order.trim().isEmpty())throw new IllegalArgumentException("Unsupported theme query clauses");
  String route=u.getPath();try{
   if("/aod-poster".equals(route))return StandbyMedia.INSTANCE.aodPoster(getContext(),projection);
   if("/standby-atlas".equals(route))return StandbyNativeFrames.query(getContext(),projection,"1".equals(u.getQueryParameter("bright")));
   if("/standby-pages".equals(route))return StandbyNativePages.query(getContext(),projection,"1".equals(u.getQueryParameter("bright")),number(u,"page",0,0,30),number(u,"w",0,0,8192),number(u,"h",0,0,8192));
   if("/aod".equals(route))return aod(projection);
   if("/aod-cover".equals(route)){if(!ThemeRearRuntime.enabled(getContext()))throw new SecurityException("Theme mode disabled");String key=u.getQueryParameter("key");if(key==null||!key.matches("[0-9a-f]{64}"))throw new IllegalArgumentException("Artwork key bounds");byte[] image=ThemeRearArtwork.bytes(key);String[] cols=projection==null?new String[]{"bitmap","key"}:projection;if(cols.length<1||cols.length>2)throw new IllegalArgumentException("Artwork projection bounds");MatrixCursor cur=new MatrixCursor(cols);Object[] row=new Object[cols.length];for(int i=0;i<cols.length;i++){if(cols[i].equals("bitmap"))row[i]=image;else if(cols[i].equals("key"))row[i]=image==null?"":key;else throw new IllegalArgumentException("Artwork column");}cur.addRow(row);return cur;}
   if("/aod-report".equals(route)){ThemeRearRuntime.animationReport(getContext(),u);return cursor(projection,200,new JSONObject().put("ok",true));}
   if("/signal".equals(route)){MatrixCursor c=new MatrixCursor(new String[]{"enabled"});c.addRow(new Object[]{ThemeRearRuntime.enabled(getContext())?1:0});c.setNotificationUri(getContext().getContentResolver(),Uri.parse("content://"+ThemeRearRuntime.AUTH+"/signal"));return c;}
   Object result;
   switch(route==null?"":route){
    case"/snapshot":if(Binder.getCallingUid()!=android.os.Process.myUid())ThemeRearRuntime.queried();if(!ThemeRearRuntime.enabled(getContext()))result=new JSONObject().put("enabled",false);else{if(Binder.getCallingUid()!=android.os.Process.myUid()&&RearStageProProjection.available()&&ThemeRearData.aodRenderAllowed(getContext()))RearStageProProjection.onRendererRead(getContext(),true,RearLyricsState.ecoRequested()||"enterAod".equals(ThemeRearRuntime.life));result=ThemeRearData.snapshot(getContext());if(Binder.getCallingUid()!=android.os.Process.myUid())result=ThemeWorkshopProjection.project(getContext(),Binder.getCallingUid(),(JSONObject)result);if(!((JSONObject)result).optBoolean("idle")&&(((JSONObject)result).optBoolean("pending")||((JSONObject)result).optString("coverKey").isEmpty()))ThemeRearRuntime.changed();}break;
    case"/config":case"/lyrics":case"/image":if(!ThemeRearRuntime.enabled(getContext()))throw new SecurityException("Theme mode disabled");byte[] bytes=ThemeRearData.resource(u.getQueryParameter("key"));if(bytes==null)throw new IllegalArgumentException("Immutable resource expired");result=packet(bytes,u);break;
    case"/workshop-font":if(Binder.getCallingUid()==android.os.Process.myUid())throw new SecurityException("Theme caller required");result=ThemeWorkshopProjection.font(getContext(),Binder.getCallingUid(),u);break;
    case"/standby":{
     if(!ThemeRearRuntime.enabled(getContext()))throw new SecurityException("Theme mode disabled");
     int chunk=number(u,"chunk",0,0,511);
     JSONObject part=StandbyMedia.packet(getContext(),u.getQueryParameter("id"),u.getQueryParameter("part"),chunk,"1".equals(u.getQueryParameter("direct")));
     String revision=u.getQueryParameter("rev");
     if(chunk==0&&revision!=null)StandbyMedia.acknowledge(getContext(),revision,"loading");
     result=part;break;
    }
    case"/standby-status":{
     if(!ThemeRearRuntime.enabled(getContext()))throw new SecurityException("Theme mode disabled");
     String revision=u.getQueryParameter("rev"),phase=u.getQueryParameter("phase");
     if(revision==null||!revision.matches("[a-f0-9-]{36}")||!Arrays.asList("displayed","playing").contains(phase))
      throw new IllegalArgumentException("Standby status bounds");
     result=new JSONObject().put("accepted",StandbyMedia.acknowledge(getContext(),revision,phase));break;
    }
    case"/native":String event=u.getQueryParameter("event"),build=u.getQueryParameter("build");if(event==null||!Arrays.asList("init","resume","pause","enterAod","exitAod","aod-bound","aod-draw-timeout","aod-stage-retry").contains(event)||build==null||!build.matches("[A-Za-z0-9.-]{1,100}"))throw new IllegalArgumentException("Native event bounds");if(Binder.getCallingUid()!=android.os.Process.myUid()){int protocol=number(u,"protocol",0,0,99);ThemeRearRuntime.nativeEvent(getContext(),build,protocol,event);ThemeWorkshopProjection.nativeEvent(getContext(),Binder.getCallingUid(),build,protocol,event);}result=new JSONObject().put("ack",true);break;
    case"/telemetry":String text=u.getQueryParameter("data");if(text==null||text.length()>3000)throw new IllegalArgumentException("Telemetry bounds");if(Binder.getCallingUid()!=android.os.Process.myUid()&&ThemeRearRuntime.enabled(getContext())){JSONObject report=new JSONObject(text);ThemeRearRuntime.telemetry(getContext(),report);if(report.optJSONObject("status")!=null)ThemeWorkshopProjection.receipt(getContext(),Binder.getCallingUid(),report.optJSONObject("status"));}result=new JSONObject().put("saved",true);break;
    case"/command":if(!ThemeRearRuntime.enabled(getContext()))throw new SecurityException("Theme mode disabled");JSONObject s=ThemeRearData.snapshot(getContext());String action=u.getQueryParameter("action"),id=u.getQueryParameter("id");if(action==null||!Arrays.asList("previous","next","play","pause","toggle","seek").contains(action)||id==null||!id.matches("[A-Za-z0-9-]{1,100}"))throw new IllegalArgumentException("Command bounds");if(!s.optString("session").equals(u.getQueryParameter("session"))||!s.optString("nonce").equals(u.getQueryParameter("nonce"))||!String.valueOf(s.optLong("generation")).equals(u.getQueryParameter("generation")))throw new SecurityException("Stale command capability");synchronized(this){if(SystemClock.elapsedRealtime()-lastCommand<250||!commands.add(id))throw new IllegalArgumentException("Duplicate/rate-limited command");lastCommand=SystemClock.elapsedRealtime();if(commands.size()>128)commands.remove(commands.iterator().next());}final long target=action.equals("seek")?number(u,"arg",0,0,(int)Math.min(Integer.MAX_VALUE,s.optLong("durationMs"))):0;final long gen=s.optLong("generation");final String session=s.optString("session"),nonce=s.optString("nonce");new Handler(Looper.getMainLooper()).post(()->{if(!ThemeRearRuntime.enabled(getContext())||!ThemeRearData.accepts(session,gen,nonce))return;if(action.equals("seek"))FoliaNativePlugin.emitMediaSeek(target);else FoliaNativePlugin.emitMediaAction(action);});result=new JSONObject().put("queued",true);break;
    default:throw new IllegalArgumentException("Route not exported");
   }
   JSONObject response=new JSONObject().put("ok",true).put("rid",u.getQueryParameter("rid")).put("result",result);return cursor(projection,200,response);
  }catch(Exception e){try{return cursor(projection,500,new JSONObject().put("ok",false).put("rid",u.getQueryParameter("rid")).put("error",e.getClass().getSimpleName()));}catch(Exception invalid){throw new IllegalArgumentException("Theme result columns",invalid);}}
 }
 private static int number(Uri u,String key,int fallback,int min,int max){String text=u.getQueryParameter(key);int n=text==null?fallback:Integer.parseInt(text);if(n<min||n>max)throw new IllegalArgumentException("Numeric bounds");return n;}
 private Cursor cursor(String[] projection,int code,JSONObject response){String[] columns=projection==null||projection.length==0?new String[]{"payload","code","queryMs"}:projection;if(columns.length>5)throw new IllegalArgumentException("Projection bounds");Map<String,Object> values=new HashMap<>();values.put("payload",Base64.encodeToString(response.toString().getBytes(StandardCharsets.UTF_8),Base64.NO_WRAP));values.put("code",code);values.put("queryMs",0);Object[] row=new Object[columns.length];for(int i=0;i<row.length;i++){if(!values.containsKey(columns[i]))throw new IllegalArgumentException("Unknown column");row[i]=values.get(columns[i]);}MatrixCursor c=new MatrixCursor(columns);c.addRow(row);return c;}
 // Immutable resources are transferred in 8 KiB chunks. Compute full-file
 // checksums once per transfer without holding on to an evicted bitmap.
 private java.lang.ref.WeakReference<byte[]> checked = new java.lang.ref.WeakReference<>(null);
 private long checksum;
 private String digest;
 private synchronized JSONObject packet(byte[] raw,Uri u)throws Exception{
  int chunk=number(u,"chunk",0,0,255), count=(raw.length+8191)/8192;
  if(chunk>=count)throw new IllegalArgumentException("Chunk outside payload");
  if(checked.get()!=raw){
   checksum=ThemeRearData.crc(raw);
   digest=ThemeRearData.hash(raw);
   checked=new java.lang.ref.WeakReference<>(raw);
  }
  return new JSONObject().put("encoding","identity")
    .put("data",Base64.encodeToString(raw,chunk*8192,Math.min(8192,raw.length-chunk*8192),Base64.NO_WRAP))
    .put("chunk",chunk).put("chunks",count).put("rawBytes",raw.length).put("wireBytes",raw.length)
    .put("crc32",checksum).put("wireCrc32",checksum).put("sha256",digest);
 }
 private Cursor aod(String[] projection)throws Exception{boolean enabled=ThemeRearRuntime.enabled(getContext());JSONObject data=enabled?ThemeRearData.aod(getContext()):new JSONObject().put("enabled",0).put("current","").put("previous","").put("next","");if(enabled&&Binder.getCallingUid()!=android.os.Process.myUid()){
      ThemeRearRuntime.aodQueried(data);
      if(data.optInt("renderAllowed")==1&&data.optInt("displayMode")==1&&data.optInt("enabled")==1&&data.optInt("idle")==0)
        RearStageProProjection.onRendererRead(getContext(),true,true);
    }String[] allowed={"idle","displayMode","displayState","discontinuity","title","artist","coverKey","lineIndex","generation","serverElapsedMs","rowVersion","renderAllowed","diagnostics","songId","previous","current","next","lineVersion","playing","positionMs","color","style","enabled","offsetX","offsetY","currentSize","inactiveSize"};String[] cols=projection==null||projection.length==0?allowed:projection;if(cols.length>allowed.length)throw new IllegalArgumentException("AOD projection bounds");Object[] row=new Object[cols.length];for(int i=0;i<cols.length;i++){if(!Arrays.asList(allowed).contains(cols[i]))throw new IllegalArgumentException("Unknown AOD column");row[i]=data.opt(cols[i]);if(row[i]==JSONObject.NULL)row[i]=null;}MatrixCursor c=new MatrixCursor(cols);c.addRow(row);c.setNotificationUri(getContext().getContentResolver(),Uri.parse("content://"+ThemeRearRuntime.AUTH+"/aod"));return c;}
 @Override public String getType(Uri u){authorize();return"vnd.android.cursor.item/vnd.tingyu.theme";}
 @Override public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}@Override public int delete(Uri u,String s,String[]a){throw new UnsupportedOperationException();}@Override public int update(Uri u,ContentValues v,String s,String[]a){throw new UnsupportedOperationException();}
}
