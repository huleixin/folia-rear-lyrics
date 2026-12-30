package io.github.huleixin.tingyu;

import android.content.Context;import com.getcapacitor.JSObject;import org.json.JSONObject;import java.io.*;import java.net.*;import java.security.MessageDigest;import java.util.Locale;

/** Independent, anonymous CNB theme distribution. Does not control the installed theme. */
final class ThemeRearPackages {
 private static JSONObject latest,cached,previous;private static boolean loaded,running;private static volatile String state="not-downloaded",error="",checkError="";private static volatile int progress;
 private static File dir(Context c){File f=new File(c.getFilesDir(),"rear-theme-packages");f.mkdirs();return f;}
 private static JSONObject read(File p){try{return new JSONObject(new String(java.nio.file.Files.readAllBytes(p.toPath()),java.nio.charset.StandardCharsets.UTF_8));}catch(Exception e){return null;}}
 private static void save(File f,JSONObject j)throws Exception{File tmp=new File(f.getParentFile(),f.getName()+".tmp");try(FileOutputStream o=new FileOutputStream(tmp)){o.write(j.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));o.getFD().sync();}java.nio.file.Files.move(tmp.toPath(),f.toPath(),java.nio.file.StandardCopyOption.REPLACE_EXISTING);}
 private static synchronized void init(Context c){if(loaded)return;loaded=true;File d=dir(c);cached=read(new File(d,"cached.json"));previous=read(new File(d,"previous.json"));latest=read(new File(d,"latest.json"));if(cached!=null&&new File(d,cached.optString("sha256")+".zip").isFile())state="downloaded-awaiting-install";}
 private static boolean beta(Context c){try{io.github.huleixin.tingyu.update.BetaAuthorizationRecord rec=new io.github.huleixin.tingyu.update.BetaAuthStore(c).loadAuthorization();String channel=new io.github.huleixin.tingyu.update.UpdateStateStore(c).getPreferredChannel("stable");return protectedChannelPermitted(channel,rec!=null&&rec.isCurrentlyValid(System.currentTimeMillis()));}catch(Exception ignored){return false;}}
 static boolean protectedChannelPermitted(String channel,boolean authorized){return authorized&&"private_beta".equals(channel);}
 static boolean packageExportPermitted(String packageChannel,boolean betaAllowed){return "stable".equals(packageChannel)||("private_beta".equals(packageChannel)&&betaAllowed);}
 private static boolean accessible(Context c,JSONObject meta){return meta!=null&&packageExportPermitted(meta.optString("channel"),"private_beta".equals(meta.optString("channel"))&&beta(c));}
 private static void requireAccessible(Context c,JSONObject meta)throws IOException{if(!accessible(c,meta))throw new IOException("内测主题仅限当前有效的私有内测资格保存，已安装主题及源码领取凭证不受影响");}
 private static String stableManifestUrl(){return ThemeRearBuild.MANIFEST.replace("/private_beta.json","/stable.json");}
 private static String stableHistoryUrl(String version){return stableManifestUrl().replace("/stable.json","/history/stable/"+version+".json");}
 static String manifestUrl(Context c){return beta(c)?"https://workshop-beta.20262000.xyz/api/stage-workshop/private_beta/theme/catalog":stableManifestUrl();}
 static boolean compatible(JSONObject m){return m.optInt("protocolVersion")==ThemeRearBuild.PROTOCOL&&m.optInt("minVersionCode",Integer.MAX_VALUE)<=BuildConfig.VERSION_CODE;}
 private static void validate(JSONObject m)throws Exception{String url=m.getString("downloadUrl"),v=m.getString("themeVersion"),build=m.getString("themeBuildId");URI u=new URI(url);if(!"https".equals(u.getScheme())||!"cnb.cool".equals(u.getHost())||u.getUserInfo()!=null||!u.getPath().startsWith("/tingyu-2026/releases/-/releases/download/")||!u.getPath().endsWith(".zip")||u.getQuery()!=null||!m.getString("sha256").matches("[0-9a-f]{64}")||m.getLong("fileSize")<1024||m.getLong("fileSize")>40*1024*1024||!v.matches("[0-9]+\\.[0-9]+\\.[0-9]+")||!build.matches("tingyu-theme-[A-Za-z0-9.-]+-maml"))throw new IOException("主题清单内容无效");}
 private static HttpURLConnection open(String address)throws Exception{URL url=new URL(address);for(int i=0;i<6;i++){String host=url.getHost().toLowerCase(Locale.ROOT);if(!url.getProtocol().equals("https")||!(host.equals("cnb.cool")||host.endsWith(".cnb.cool")||host.endsWith(".myqcloud.com")||host.endsWith(".tencentcos.cn")))throw new IOException("主题下载跳转地址不受支持");HttpURLConnection c=(HttpURLConnection)url.openConnection();c.setUseCaches(false);c.setRequestProperty("Cache-Control","no-cache");c.setConnectTimeout(15000);c.setReadTimeout(30000);c.setInstanceFollowRedirects(false);c.setRequestProperty("Accept","application/octet-stream, application/json");int code=c.getResponseCode();if(code>=300&&code<400){String location=c.getHeaderField("Location");c.disconnect();if(location==null)throw new IOException("下载跳转缺少地址");url=new URL(url,location);continue;}if(code!=200){c.disconnect();throw new IOException("主题请求失败 HTTP "+code);}return c;}throw new IOException("主题下载跳转次数过多");}
 static void check(Context c)throws Exception{
     init(c);
     boolean useBeta=beta(c);
     try{
         JSONObject manifest=useBeta?(BuildConfig.VERSION_CODE>=608?readBestManifest(c):io.github.huleixin.tingyu.workshop.WorkshopOnlineBootstrap.protectedThemeCatalog(c)):readStableManifest(c);
         synchronized(ThemeRearPackages.class){
             if(useBeta!=beta(c))throw new IOException("主题更新渠道已切换，请重新检查");
             save(new File(dir(c),"latest.json"),manifest);
             latest=manifest;
             checkError="";
             if(!compatible(manifest))state="incompatible";
             else if(state.equals("incompatible"))state=cached==null?"not-downloaded":"downloaded-awaiting-install";
         }
     }catch(io.github.huleixin.tingyu.workshop.WorkshopException e){
         String code=e.getCode();
         checkError=protectedCheckMessage(code);
         RearLyricsTrace.record(c,"theme/check",code);
         io.github.huleixin.tingyu.diagnostics.DiagnosticLog.event("rear","warn","theme-package-check-failed",
             new JSONObject().put("code",code));
         throw new IOException(checkError,e);
     }catch(Exception e){
         checkError=useBeta?"无法核验内测主题清单，请稍后重试":"无法检查正式主题更新，请稍后重试";
         throw new IOException(checkError,e);
     }
 }
private static boolean compatibleFor(JSONObject m,int hostVersion){return m!=null&&m.optInt("protocolVersion")==ThemeRearBuild.PROTOCOL&&m.optInt("minVersionCode",Integer.MAX_VALUE)<=hostVersion;}
 private static int compareThemeVersions(JSONObject a,JSONObject b){
  String[] av=a.optString("themeVersion").split("\\."),bv=b.optString("themeVersion").split("\\.");
  if(av.length!=3||bv.length!=3)return 0;
  try{for(int i=0;i<3;i++){int d=Integer.compare(Integer.parseInt(av[i]),Integer.parseInt(bv[i]));if(d!=0)return d;}}catch(NumberFormatException ignored){}
  return 0;
 }
 /** Inputs must already have passed their respective public/protected transport checks. */
 static JSONObject selectThemeForHost(JSONObject publicManifest,JSONObject betaManifest,int hostVersion){
  JSONObject pub=compatibleFor(publicManifest,hostVersion)&&"stable".equals(publicManifest.optString("channel"))?publicManifest:null;
  JSONObject bet=compatibleFor(betaManifest,hostVersion)&&"private_beta".equals(betaManifest.optString("channel"))?betaManifest:null;
  if(bet==null)return pub;
  if(pub==null||compareThemeVersions(bet,pub)>0)return bet;
  return pub;
 }
 private static JSONObject readBestManifest(Context c)throws Exception{
  JSONObject pub=null,bet=null;Exception failure=null;
  try{bet=io.github.huleixin.tingyu.workshop.WorkshopOnlineBootstrap.protectedThemeCatalog(c);}catch(Exception e){failure=e;}
  try{pub=readStableManifest(c);}catch(Exception e){if(failure==null)failure=e;}
  JSONObject best=selectThemeForHost(pub,bet,BuildConfig.VERSION_CODE);
  if(best!=null)return best;
  if(failure!=null)throw failure;
  // Neither authorized channel returned a compatible theme. Preserve the prior check/UI behavior.
  if(bet!=null)return bet;if(pub!=null)return pub;
  throw new IOException("theme_manifest_unavailable");
 }
 static boolean preferPublishedTheme(JSONObject m,int hostVersion){
     if(m==null||!"stable".equals(m.optString("channel"))||m.optInt("protocolVersion")!=ThemeRearBuild.PROTOCOL||m.optInt("minVersionCode",Integer.MAX_VALUE)>hostVersion)return false;
     if(hostVersion<608)return true;
     String[] pieces=m.optString("themeVersion").split("\\.");
     if(pieces.length!=3)return false;
     try{int major=Integer.parseInt(pieces[0]),minor=Integer.parseInt(pieces[1]),patch=Integer.parseInt(pieces[2]);return major>1||major==1&&(minor>2||minor==2&&patch>=31);}catch(NumberFormatException e){return false;}
 }
 static boolean exactStableTheme138History(JSONObject history,int host){
     return host>=616&&preferPublishedTheme(history,host)&&"1.2.38".equals(history.optString("themeVersion"))
         &&history.optInt("minVersionCode")==616&&ThemeWorkshopProjection.exactTheme138Build(history.optString("themeBuildId"))
         &&"5366c5d5016be9496e0e31802ada18c0f58379637db9bd5ec5683ed43aa2f563".equalsIgnoreCase(history.optString("sha256"));
 }
 static boolean exactStableTheme139History(JSONObject history,int host){
     return host>=627&&preferPublishedTheme(history,host)&&"1.2.39".equals(history.optString("themeVersion"))
         &&history.optInt("minVersionCode")==627&&ThemeWorkshopProjection.exactTheme139Build(history.optString("themeBuildId"))
         &&ThemeWorkshopProjection.JS_139.equals(history.optString("rendererVersion"))
         &&history.optLong("fileSize")==11424418L
         &&"009a8700bc346d17ad22b62dd727da0e74cf21a8b1ea6c6afcdb65124d90ce84".equalsIgnoreCase(history.optString("sha256"))
         &&"https://cnb.cool/tingyu-2026/releases/-/releases/download/theme-v1.2.39/tingyu-theme-1.2.39.zip".equals(history.optString("downloadUrl"));
 }
 private static JSONObject readStableManifest(Context c)throws Exception{
     JSONObject manifest=null;Exception failure=null;
     try{manifest=readStableManifestAt(stableManifestUrl());}catch(Exception e){failure=e;}
     // 627+ discovers the reviewed public 1.2.39 history; never publish over the old
     // canonical pointer (its older minVersionCode protects older Android hosts).
     if(BuildConfig.VERSION_CODE>=627&&(!preferPublishedTheme(manifest,BuildConfig.VERSION_CODE)
         ||compareThemeVersions(manifest,new JSONObject().put("themeVersion","1.2.39"))<0
         ||("1.2.39".equals(manifest.optString("themeVersion"))&&!exactStableTheme139History(manifest,BuildConfig.VERSION_CODE))))try{
         JSONObject history=readStableManifestAt(stableHistoryUrl("1.2.39"));
         if(!exactStableTheme139History(history,BuildConfig.VERSION_CODE))throw new IOException("theme_history_mismatch");
         return history;
     }catch(Exception e){
         synchronized(ThemeRearPackages.class){if(exactStableTheme139History(latest,BuildConfig.VERSION_CODE))throw e;}
         if(manifest!=null&&"1.2.39".equals(manifest.optString("themeVersion")))manifest=null;
     }
     // Keep the canonical stable pointer compatible with pre-608 hosts. New hosts
     // independently discover the reviewed versioned package without changing old readers.
     if(BuildConfig.VERSION_CODE>=616&&(!preferPublishedTheme(manifest,BuildConfig.VERSION_CODE)
         ||compareThemeVersions(manifest,new JSONObject().put("themeVersion","1.2.38"))<0))try{
         JSONObject history=readStableManifestAt(stableHistoryUrl("1.2.38"));
         if(!exactStableTheme138History(history,BuildConfig.VERSION_CODE))throw new IOException("theme_history_mismatch");
         return history;
     }catch(Exception e){
         synchronized(ThemeRearPackages.class){if(exactStableTheme138History(latest,BuildConfig.VERSION_CODE))throw e;}
     }
     if(BuildConfig.VERSION_CODE<608||(preferPublishedTheme(manifest,BuildConfig.VERSION_CODE)&&!"1.2.31".equals(manifest.optString("themeVersion")))){
         if(manifest==null)throw failure;
         return manifest;
     }
     // The old stable pointer is intentionally retained for hosts <608. A compatible newer
     // pointer always wins; otherwise reuse the exact public, versioned 1.2.31 package.
     if(ThemeWorkshopProjection.exactTheme132Build(ThemeWorkshopProjection.MAML_132))try{
         JSONObject history=readStableManifestAt(stableHistoryUrl("1.2.32"));
         if(!"1.2.32".equals(history.optString("themeVersion"))||!ThemeWorkshopProjection.exactTheme132Build(history.optString("themeBuildId"))||!compatible(history))throw new IOException("theme_history_mismatch");
         return history;
     }catch(Exception e){
         // Do not temporarily downgrade a known newer public version after failed check.
         synchronized(ThemeRearPackages.class){if(preferPublishedTheme(latest,BuildConfig.VERSION_CODE)&&!"1.2.31".equals(latest.optString("themeVersion")))throw e;}
     }
     if(preferPublishedTheme(manifest,BuildConfig.VERSION_CODE))return manifest;
     try{
         JSONObject history=readStableManifestAt(stableHistoryUrl("1.2.31"));
         if(!"1.2.31".equals(history.optString("themeVersion"))||!ThemeWorkshopProjection.MAML_131.equals(history.optString("themeBuildId"))||!compatible(history))throw new IOException("theme_history_mismatch");
         return history;
     }catch(Exception e){
         // A temporary history failure must not replace a known compatible newer stable manifest.
         JSONObject previousStable;
         synchronized(ThemeRearPackages.class){previousStable=latest;}
         if(preferPublishedTheme(previousStable,BuildConfig.VERSION_CODE))throw e;
         if(manifest!=null&&compatible(manifest))return manifest;
         throw e;
     }
 }
 private static JSONObject readStableManifestAt(String address)throws Exception{
     HttpURLConnection con=open(address);
     try(InputStream in=con.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
         byte[] b=new byte[4096];int n;
         while((n=in.read(b))>=0){out.write(b,0,n);if(out.size()>65536)throw new IOException("主题清单过大");}
         JSONObject manifest=new JSONObject(out.toString("UTF-8"));
         validate(manifest);
         if(!"stable".equals(manifest.optString("channel")))throw new IOException("主题分发渠道不匹配");
         return manifest;
     }finally{con.disconnect();}
 }
 static String protectedCheckMessage(String code){
     if(code.equals("http_404")||code.equals("http_410"))return "当前内测版本暂未提供可下载的主题包";
     if(code.equals("beta_access_denied")||code.equals("beta_authorization_required"))return "内测主题授权校验失败，请检查内测资格后重试";
     if(code.startsWith("network_")||code.equals("beta_policy_network"))return "无法连接内测主题服务，请检查网络后重试";
     if(code.equals("theme_manifest_invalid")||code.equals("theme_signature"))return "内测主题清单校验失败，已保留此前下载的主题";
     return "内测主题服务暂不可用，请稍后重试";
 }
 static void download(Context c)throws Exception{synchronized(ThemeRearPackages.class){init(c);if(running)throw new IOException("主题正在下载");running=true;state="downloading";progress=0;error="";}File temp=new File(dir(c),"download.part");try{check(c);JSONObject m; synchronized(ThemeRearPackages.class){m=new JSONObject(latest.toString());}if(!compatible(m))throw new IOException("主题包与当前听屿版本不兼容");if("private_beta".equals(m.optString("channel"))){io.github.huleixin.tingyu.workshop.WorkshopOnlineBootstrap.downloadProtectedTheme(c,m,temp,value->progress=value);}else{long size=m.getLong("fileSize"),count=0;MessageDigest digest=MessageDigest.getInstance("SHA-256");HttpURLConnection con=open(m.getString("downloadUrl"));try(InputStream in=con.getInputStream();FileOutputStream out=new FileOutputStream(temp)){byte[] b=new byte[32768];int n;while((n=in.read(b))>=0){count+=n;if(count>size)throw new IOException("主题文件大小超出清单");out.write(b,0,n);digest.update(b,0,n);progress=(int)(count*100/size);}out.getFD().sync();}finally{con.disconnect();}StringBuilder hash=new StringBuilder();for(byte v:digest.digest())hash.append(String.format(Locale.ROOT,"%02x",v&255));if(count!=size||!hash.toString().equals(m.getString("sha256")))throw new IOException("主题完整性校验失败");}try(java.util.zip.ZipFile z=new java.util.zip.ZipFile(temp)){if(z.getEntry("manifest.xml")==null||z.getEntry("theme-resource.json")==null)throw new IOException("不是听屿主题包");}File target=new File(dir(c),m.getString("sha256")+".zip");java.nio.file.Files.move(temp.toPath(),target.toPath(),java.nio.file.StandardCopyOption.REPLACE_EXISTING);synchronized(ThemeRearPackages.class){if(cached!=null&&!cached.optString("sha256").equals(m.optString("sha256"))){previous=cached;save(new File(dir(c),"previous.json"),previous);}cached=m;save(new File(dir(c),"cached.json"),cached);state="downloaded-awaiting-install";progress=100;trim(c);}RearLyricsTrace.record(c,"theme/download","verified version="+m.optString("themeVersion")+", sha256="+m.optString("sha256"));}catch(Exception e){error=e.getMessage();state="download-failed";throw e;}finally{synchronized(ThemeRearPackages.class){running=false;}temp.delete();}}
 private static void trim(Context c){File[] files=dir(c).listFiles();if(files!=null)for(File f:files)if(f.getName().endsWith(".zip")&&!f.getName().equals(cached.optString("sha256")+".zip")&&(previous==null||!f.getName().equals(previous.optString("sha256")+".zip")))f.delete();}
 static synchronized JSONObject exportMeta(Context c,boolean rollback)throws Exception{init(c);JSONObject m=rollback?previous:cached;if(m==null)throw new IOException(rollback?"暂无可回退的主题包":"请先下载背屏主题包");requireAccessible(c,m);return new JSONObject(m.toString());}
 static synchronized File exportFile(Context c,JSONObject meta)throws Exception{String sha=meta.getString("sha256");init(c);JSONObject trusted=null;for(JSONObject candidate:new JSONObject[]{cached,previous})if(candidate!=null&&sha.equals(candidate.optString("sha256"))&&meta.optString("channel").equals(candidate.optString("channel"))&&meta.optLong("fileSize",-1)==candidate.optLong("fileSize",-2)&&meta.optString("themeBuildId").equals(candidate.optString("themeBuildId"))){trusted=candidate;break;}requireAccessible(c,trusted);if(!sha.matches("[0-9a-f]{64}"))throw new IOException("缓存无效");File f=new File(dir(c),sha+".zip");if(!f.isFile()||f.length()!=meta.getLong("fileSize"))throw new IOException("缓存文件缺失");MessageDigest digest=MessageDigest.getInstance("SHA-256");try(InputStream in=new FileInputStream(f)){byte[] b=new byte[32768];int n;while((n=in.read(b))>=0)digest.update(b,0,n);}StringBuilder h=new StringBuilder();for(byte v:digest.digest())h.append(String.format(Locale.ROOT,"%02x",v&255));if(!h.toString().equals(sha))throw new IOException("缓存完整性校验失败，请重新下载");requireAccessible(c,trusted);return f;}
 static synchronized void appendStatus(Context c,JSObject s){init(c);boolean eligible=beta(c);JSONObject latest=ThemeRearPackages.latest!=null&&packageExportPermitted(ThemeRearPackages.latest.optString("channel"),eligible)?ThemeRearPackages.latest:null,cached=ThemeRearPackages.cached!=null&&packageExportPermitted(ThemeRearPackages.cached.optString("channel"),eligible)?ThemeRearPackages.cached:null,previous=ThemeRearPackages.previous!=null&&packageExportPermitted(ThemeRearPackages.previous.optString("channel"),eligible)?ThemeRearPackages.previous:null;String live=ThemeRearRuntime.connectedBuild;String display=(latest==null&&cached==null&&!running)?"not-downloaded":state;if(!running&&latest!=null&&!compatible(latest))display="incompatible";else if(!running&&latest!=null&&live.equals(latest.optString("themeBuildId")))display="installed-latest";else if(!running&&latest!=null&&cached!=null&&cached.optString("themeBuildId").equals(latest.optString("themeBuildId"))&&!live.equals(latest.optString("themeBuildId")))display="downloaded-awaiting-install";else if(!running&&latest!=null&&!live.isEmpty()&&!live.equals(latest.optString("themeBuildId")))display="update-available";s.put("themeDownloadState",display).put("themeDownloadProgress",(latest==null&&cached==null&&!running)?0:progress).put("themeDownloadError",(ThemeRearPackages.latest!=null&&latest==null&&!running)?"":error).put("themeCheckError",checkError).put("themeLatestVersion",latest==null?"":latest.optString("themeVersion")).put("themeLatestBuildId",latest==null?"":latest.optString("themeBuildId")).put("themeChangelog",latest==null?"":latest.optString("changelog")).put("themeCachedVersion",cached==null?"":cached.optString("themeVersion")).put("themeCachedBuildId",cached==null?"":cached.optString("themeBuildId")).put("themeHasPrevious",previous!=null).put("themeManifestUrl",manifestUrl(c));}
}


