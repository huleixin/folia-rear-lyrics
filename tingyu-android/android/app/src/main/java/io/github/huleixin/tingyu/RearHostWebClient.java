package io.github.huleixin.tingyu;

import android.content.Context;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;

// android/app/src/main/java/io/github/huleixin/tingyu/RearHostWebClient.java
/** Same packaged rear-lyrics.html and iframe renderer; only the process boundary differs. */
final class RearHostWebClient extends WebViewClient {
    interface Events {
        void ready(); void failed(String reason);
        default void diagnostic(String stage,String detail){}
        default void modeApplied(long sequence,String mode,boolean iframe,boolean hidden,boolean iframeHidden){}
        default void layoutApplied(long sequence,boolean valid,String detail){}
    }
    private final Context context;
    private final String session;
    private final Events events;
    private final RearHostSnapshotCache cache;
    void invalidate(){cache.invalidate();}
    private final java.util.Set<String> reported=java.util.concurrent.ConcurrentHashMap.newKeySet();
    private void diagnostic(String event,String detail){if(reported.size()<40&&reported.add(event))events.diagnostic(event,detail);}
    private static String localPath(String url){try{return Uri.parse(url).getPath();}catch(Exception e){return "invalid";}}
    @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap icon){diagnostic("page-start",localPath(url));}
    @Override public void onPageCommitVisible(WebView view,String url){diagnostic("page-commit",localPath(url));}
    @Override public void onPageFinished(WebView view,String url){
        diagnostic("page-finished",localPath(url));
        view.evaluateJavascript("JSON.stringify({state:document.readyState,hidden:document.hidden,children:document.getElementById('root')?.childElementCount,frames:document.querySelectorAll('iframe').length})",value->diagnostic("js-probe",value));
    }
    private String readState(int revision,boolean aod)throws Exception{
        Uri.Builder query=Uri.parse("https://rear.folia.local/__folia_rear/state").buildUpon().appendQueryParameter("revision",String.valueOf(revision));
        if(aod)query.appendQueryParameter("aod","1");
        Uri read=query.build();
        try(java.io.InputStream input=resource(read);java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream()){
            byte[] buffer=new byte[16384];int count;while((count=input.read(buffer))!=-1)bytes.write(buffer,0,count);
            return bytes.toString(StandardCharsets.UTF_8.name());
        }
    }
    private boolean keepAwake;
    boolean keepAwakeRequested(){return keepAwake;}
    Boolean followAod(){
        try{
            Bundle b=new Bundle();b.putString("session",session);
            Bundle result=context.getContentResolver().call(Uri.parse("content://"+RearHostContract.AUTHORITY),"aod",null,b);
            keepAwake=result!=null&&result.getBoolean("keepAwake",false);
            return result!=null&&result.get("enabled") instanceof Boolean?(Boolean)result.get("enabled"):null;
        }catch(Exception e){keepAwake=false;return null;}
    }
    private String state(Uri url)throws Exception{
        int requested=-1;try{requested=Integer.parseInt(url.getQueryParameter("revision"));}catch(Exception ignored){}
        return cache.get(requested,android.os.SystemClock.elapsedRealtime(),"1".equals(url.getQueryParameter("aod")));
    }
    private java.io.InputStream resource(Uri url)throws Exception{
        Uri pipe=new Uri.Builder().scheme("content").authority(RearHostContract.AUTHORITY).path("resource")
            .appendQueryParameter("session",session).appendQueryParameter("url",url.toString()).build();
        // ContentResolver.openInputStream preserves APK asset offset/length through openAssetFile.
        java.io.InputStream input=context.getContentResolver().openInputStream(pipe);if(input==null)throw new java.io.FileNotFoundException();
        String path=url.getPath();
        String kind=path!=null&&path.endsWith(".html")?"html":path!=null&&path.endsWith(".js")?"script":path!=null&&path.endsWith(".css")?"css":null;
        if(kind==null)return input;
        return new java.io.FilterInputStream(input){
            long bytes;boolean completed;
            private void readResult(int n){if(n>0)bytes+=n;else if(n<0&&!completed){completed=true;diagnostic(kind+"-complete",path+", bytes="+bytes);}}
            @Override public int read()throws java.io.IOException{int v=in.read();readResult(v<0?-1:1);return v;}
            @Override public int read(byte[] b,int off,int len)throws java.io.IOException{int n=in.read(b,off,len);readResult(n);return n;}
        };
    }
    RearHostWebClient(Context context,String session,Events events){this.context=context;this.session=session;this.events=events;cache=new RearHostSnapshotCache(this::readState);}
    @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){
        Uri url=request.getUrl();String path=url.getPath();
        if(!"rear.folia.local".equals(url.getHost())){
            if(!io.github.huleixin.tingyu.playback.SharedArtworkAccess.imageRequestUrl(url.toString()))return null;
        }
        try{
            if("/__folia_rear/layout-report".equals(path)&&"rear.folia.local".equals(url.getHost())){
                boolean shell="true".equals(url.getQueryParameter("shell"));
                boolean valid=shell&&RearCardRenderPolicy.layoutValid(number(url,"w"),number(url,"h"),number(url,"rw"),number(url,"rh"),number(url,"sw"),number(url,"sh"));
                StringBuilder detail=new StringBuilder("layoutValid="+valid+", shell="+shell);
                for(String key:new String[]{"w","h","rw","rh","sw","sh","lines","glyphs","gx","gy","gr","gb"})detail.append(", ").append(key).append('=').append(number(url,key));
                events.layoutApplied((long)number(url,"sequence"),valid,detail.toString());return text("{}");
            }
            if("/__folia_rear/mode-report".equals(path)&&"rear.folia.local".equals(url.getHost())){
                String mode=url.getQueryParameter("mode");
                if(java.util.Arrays.asList("NORMAL","AOD","HIDDEN").contains(mode))
                    events.modeApplied(safeCount(url,"sequence"),mode,"true".equals(url.getQueryParameter("iframe")),"true".equals(url.getQueryParameter("hidden")),"true".equals(url.getQueryParameter("iframeHidden")));
                return text("{}");
            }
            if("/__folia_rear/boot".equals(path)){
                String step=url.getQueryParameter("stage");
                if(java.util.Arrays.asList("html-script","js-error","js-rejection","js-entry","react-mounted","state-config","iframe-mounted","config-received","configured").contains(step))diagnostic(step,"frontend executed");
                if("js-error".equals(step)||"js-rejection".equals(step))diagnostic("web-error",step+"; exception content omitted");
                return text("{}");
            }
            if("/__folia_rear/state".equals(path)){
                String value=state(url);org.json.JSONObject packet=new org.json.JSONObject(value);
                diagnostic("state-read","config="+packet.has("config")+", revision="+packet.optInt("revision",-1));
                if(packet.has("config"))diagnostic("state-config","configuration available via pipe");
                return text(value);
            }
            if("/__folia_rear/aod-report".equals(path)){
                Bundle b=new Bundle();b.putString("session",session);b.putString("event","aod-stage");
                String mode=url.getQueryParameter("mode"),style=url.getQueryParameter("style");
                if(style==null||!style.matches("[a-zA-Z0-9_-]{1,64}"))style="unknown";
                b.putString("reason","renderer=WEB_STAGE_AOD, mode="+("AOD".equals(mode)?"AOD":"NORMAL")+", style="+style
                    +", clockUpdates="+safeCount(url,"updates")+", intervalMs="+safeCount(url,"interval")+", audio=muted-in-aod, trigger="+(java.util.Arrays.asList("timeline","state-change","cancelled","cadence-down","cadence-up").contains(url.getQueryParameter("trigger"))?url.getQueryParameter("trigger"):"unknown"));
                b.putString("reason",b.getString("reason","")+", targetFps="+safeCount(url,"target")+", requests="+safeCount(url,"requests")+", late="+safeCount(url,"late")+", callbackWorkMs="+safeCount(url,"work")+", calibrationHz=1, presentedFps=unmeasured, idle="+"true".equals(url.getQueryParameter("idle"))+", cancelled="+"cancelled".equals(url.getQueryParameter("trigger"))+"");
                String cadenceReason=url.getQueryParameter("reason");
                if(!java.util.Arrays.asList("session-reset","timer-late","callback-work","recovered").contains(cadenceReason))cadenceReason="unknown";
                b.putString("reason",b.getString("reason","")+", callbackHz="+(safeCount(url,"callbackHzMilli")/1000.0)+", measuredMs="+safeCount(url,"windowMs")
                    +", cadenceFps="+safeCount(url,"budget")+", downgrades="+safeCount(url,"downs")+", recoveries="+safeCount(url,"ups")
                    +", cadenceReason="+cadenceReason+", fromFps="+safeCount(url,"from")+", toFps="+safeCount(url,"to")+", pending="+"true".equals(url.getQueryParameter("pending")));
                call("report",b);return text("{}");
            }
            if("/__folia_rear/ready".equals(path)){diagnostic("ready-request","renderer onConfigured callback");view.post(events::ready);return text("{}");}
            if("/__folia_rear/viewport".equals(path))return text(RearLyricsViewportMetrics.snapshot());
            if("/__folia_rear/viewport-report".equals(path)){RearLyricsViewportMetrics.reportBrowser(url);return text("{}");}
            if("/__folia_rear/control".equals(path)){
                if(!"POST".equals(request.getMethod()))throw new SecurityException("POST only");
                Bundle b=new Bundle();b.putString("session",session);b.putString("action",url.getQueryParameter("action"));call("action",b);return text("{}");
            }
            if("/__folia_rear/trace".equals(path)){
                Bundle b=new Bundle();b.putString("session",session);b.putString("url",url.toString());call("trace",b);return text("{}");
            }
            java.io.InputStream stream=resource(url);
            if(path!=null&&path.endsWith(".html"))diagnostic("html-ok",path);
            if(path!=null&&path.endsWith(".js"))diagnostic("script-ok",path);
            if(path!=null&&path.endsWith(".css"))diagnostic("css-ok",path);
            return new WebResourceResponse(mime(path),"UTF-8",200,"OK",java.util.Map.of("Cache-Control","no-store","Access-Control-Allow-Origin","*"),stream);
        }catch(Exception error){
            diagnostic("web-error","path="+path+", cause="+error.getClass().getSimpleName());
            if(path!=null&&(path.endsWith(".js")||path.endsWith(".html")||path.equals("/__folia_rear/state")))
                view.post(()->events.failed("Resource unavailable path="+path+", cause="+error.getClass().getSimpleName()));
            return new WebResourceResponse("text/plain","UTF-8",404,"Not Found",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));}
    }
    private static long safeCount(Uri url,String key){try{return Math.max(0,Math.min(1_000_000,Long.parseLong(url.getQueryParameter(key))));}catch(Exception error){return 0;}}
    private static double number(Uri url,String key){try{double n=Double.parseDouble(url.getQueryParameter(key));return Double.isFinite(n)&&Math.abs(n)<=100000?n:Double.NaN;}catch(Exception error){return Double.NaN;}}
    private void call(String method,Bundle b){context.getContentResolver().call(Uri.parse("content://"+RearHostContract.AUTHORITY),method,null,b);}
    @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){return request.isForMainFrame();}
    @Override public void onReceivedError(WebView view,WebResourceRequest request,android.webkit.WebResourceError error){if(request.isForMainFrame())events.failed("Main document unavailable code="+error.getErrorCode());}
    @Override public void onReceivedHttpError(WebView view,WebResourceRequest request,WebResourceResponse response){diagnostic("web-error","HTTP="+response.getStatusCode()+", path="+request.getUrl().getPath());}
    @Override public boolean onRenderProcessGone(WebView view,android.webkit.RenderProcessGoneDetail error){events.failed("Render process gone");return true;}
    private static WebResourceResponse text(String value){return new WebResourceResponse("application/json","UTF-8",new ByteArrayInputStream(value.getBytes(StandardCharsets.UTF_8)));}
    private static String mime(String path){
        if(path==null)return "application/octet-stream";
        if(path.endsWith(".js"))return "application/javascript";if(path.endsWith(".css"))return "text/css";
        if(path.endsWith(".html"))return "text/html";if(path.endsWith(".json")||path.startsWith("/__folia_rear/"))return "application/json";
        if(path.endsWith(".wasm"))return "application/wasm";
        String type=java.net.URLConnection.guessContentTypeFromName(path);return type==null?"application/octet-stream":type;
    }
}

