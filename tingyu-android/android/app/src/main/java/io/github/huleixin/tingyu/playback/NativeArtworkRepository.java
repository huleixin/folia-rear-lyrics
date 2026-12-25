package io.github.huleixin.tingyu.playback;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.SystemClock;
import android.util.LruCache;
import io.github.huleixin.tingyu.diagnostics.DiagnosticLog;
import org.json.JSONObject;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import okhttp3.OkHttpClient;
import okhttp3.HttpUrl;
import okhttp3.Request;
import okhttp3.Response;

/** Encoded source files are immutable per exact requested rendition. Decoded pixels are size-keyed.
 * All methods that read files or decode are blocking worker-thread APIs. peek/bind are memory only. */
public final class NativeArtworkRepository {
    private static final int MAX_ENCODED=12*1024*1024, MAX_INLINE=6*1024*1024;
    static final int NOTIFICATION=512, PREFETCH=300;
    private static final int MEMORY_BYTES=24*1024*1024;
    public enum Status { CACHE_HIT, FETCHED, PREVIEW, MISSING_URI, HTTP_ERROR, NETWORK, TOO_LARGE, DECODE_FAILED }
    public static final class Result {
        public final Status status;
        public final Bitmap bitmap;
        public final int httpStatus,bytes,width,height,sourceWidth,sourceHeight;
        public final String cache;
        Result(Status s,Bitmap b,int http,int bytes,int sw,int sh,String cache) {
            status=s;bitmap=b;httpStatus=http;this.bytes=bytes;sourceWidth=sw;sourceHeight=sh;this.cache=cache;
            width=b==null?0:b.getWidth();height=b==null?0:b.getHeight();
        }
        Result memoryHit() { return new Result(Status.CACHE_HIT,bitmap,0,0,sourceWidth,sourceHeight,"memory"); }
    }
    private static Result fail(Status s,int http) { return new Result(s,null,http,0,0,0,"none"); }
    private static volatile NativeArtworkRepository instance;
    public static NativeArtworkRepository get(Context c) {
        NativeArtworkRepository r=instance;if(r!=null)return r;
        synchronized(NativeArtworkRepository.class) { if(instance==null)instance=new NativeArtworkRepository(c);return instance; }
    }
    private final Context context;
    private final File dir;
    private final OkHttpClient client;
    private final Semaphore downloads=new Semaphore(2,true), bulk=new Semaphore(1,true), decodes=new Semaphore(2,true);
    private final ConcurrentHashMap<String,FutureTask<File>> flights=new ConcurrentHashMap<>();
    private final AtomicInteger writes=new AtomicInteger();
    private final AtomicLong lastDiag=new AtomicLong(),lastFailure=new AtomicLong();
    private final Map<String,String> aliases=Collections.synchronizedMap(new LinkedHashMap<String,String>(16,.75f,true) {
        @Override protected boolean removeEldestEntry(Map.Entry<String,String> e){return size()>256;}
    });
    private volatile Set<String> protectedNames=Collections.emptySet();
    private final ArtworkOriginThrottle cooldowns=new ArtworkOriginThrottle(128);
    private final LruCache<String,Result> memory=new LruCache<String,Result>(MEMORY_BYTES){
        @Override protected int sizeOf(String key,Result r){return r.bitmap.getAllocationByteCount();}
    };
    private NativeArtworkRepository(Context c) {
        context=c.getApplicationContext();dir=new File(context.getCacheDir(),"native-artwork");
        client=new OkHttpClient.Builder().connectTimeout(8,TimeUnit.SECONDS).readTimeout(12,TimeUnit.SECONDS)
            .callTimeout(16,TimeUnit.SECONDS).retryOnConnectionFailure(true)
            .addNetworkInterceptor(chain -> {
                // Consult the origin for each HTTP hop, including CDN redirects.
                HttpUrl origin=chain.request().url();
                long now=System.currentTimeMillis();
                long deadline=cooldowns.retryNotBefore(origin,now);
                if(now<deadline)throw new ArtError(Status.HTTP_ERROR,429,deadline);
                Response response=chain.proceed(chain.request());
                if(response.code()==429)cooldowns.record(origin,response.header("Retry-After"),System.currentTimeMillis());
                return response;
            }).build();
    }
    public long retryNotBefore(String url){
        if(url==null||url.isEmpty())return 0;
        try{return cooldowns.retryNotBefore(HttpUrl.get(url),System.currentTimeMillis());}
        catch(IllegalArgumentException invalid){return 0;}
    }
    private static String alias(String url){return url.startsWith("data:image/")?"inline:"+NativeLyricsRepository.sha1(url):url;}
    private static String key(String url,int edge){return edge+":"+alias(url);}
    File legacyFile(String url){return new File(dir,NativeLyricsRepository.sha1(ResourceCachePolicy.legacyArtworkIdentity(url))+".img");}
    private File encoded(String url){return new File(dir,NativeLyricsRepository.sha1(ResourceCachePolicy.artworkIdentity(url))+".img");}
    public void bind(String song,String url){if(song!=null&&url!=null)aliases.put(song,alias(url));}
    public boolean matches(String song,String url){return url!=null&&alias(url).equals(aliases.get(song));}
    public Bitmap peek(String song) {
        String a=aliases.get(song);if(a==null)return null;
        Result r=memory.get(key(ResourceCachePolicy.sizedArtworkUrl(a,NOTIFICATION),NOTIFICATION));return r==null?null:r.bitmap;
    }
    public Result readCache(String song) {
        String a=aliases.get(song);if(a==null)return null;
        String uri=ResourceCachePolicy.sizedArtworkUrl(a,NOTIFICATION);Result r=memory.get(key(uri,NOTIFICATION));
        if(r!=null)return r.memoryHit();
        File f=cachedFile(uri);
        if(f!=null)try{return decodeFile(f,uri,NOTIFICATION,Status.CACHE_HIT,"disk");}catch(Exception ignored){}
        return null;
    }
    public Result load(String song,String url){return load(song,url,true);}
    public Result load(String song,String url,boolean urgent) {
        if(url!=null&&url.length()<=MAX_INLINE*4/3+128)bind(song,url);
        return load(song,url,urgent,NOTIFICATION);
    }
    /** Loads notification-size pixels without letting an asynchronous request overwrite a newer alias. */
    public Result loadNotificationPixels(String song, String url) {
        return load(song, url, true, NOTIFICATION);
    }
    /** Does not rebind the song: stale/adjacent-card consumers cannot change the active notification alias. */
    public Result load(String song,String url,boolean urgent,int requested) {
        if(url==null||url.isEmpty())return fail(Status.MISSING_URI,0);
        int target=Math.max(1,Math.min(2048,requested));
        String uri=ResourceCachePolicy.sizedArtworkUrl(url,target);
        long start=SystemClock.elapsedRealtime();
        Result r=null;
        // A larger cached rendition can fulfill a smaller request offline. The reverse is not
        // authoritative: a 300px list JPEG must never suppress the fullscreen upgrade.
        if(!uri.equals(url) && cachedFile(uri)==null) {
            File existing=cachedFile(url);
            if(existing!=null)try{
                BitmapFactory.Options dims=bounds(existing);
                if(Math.max(dims.outWidth,dims.outHeight)>=target)
                    r=decodeFile(existing,uri,target,Status.CACHE_HIT,"larger-disk");
            }catch(Exception ignored){}
        }
        if(r==null || r.bitmap==null)r=fetchPixels(uri,target,urgent);
        if(r.bitmap==null && !uri.equals(url) && (r.status==Status.HTTP_ERROR || r.status==Status.DECODE_FAILED || cachedFile(url)!=null)) {
            // A CDN may not carry every size for every song. Never save the fallback under the high-size key.
            Result alt=fetchPixels(url,target,urgent);
            if(alt.bitmap!=null)r=new Result(Status.PREVIEW,alt.bitmap,alt.httpStatus,alt.bytes,alt.sourceWidth,alt.sourceHeight,"input-fallback");
        }
        if(r.bitmap==null && SharedArtworkAccess.imageRequestUrl(url)) {
            File low=cachedFile(ResourceCachePolicy.sizedArtworkUrl(url,PREFETCH));
            if(low==null && safeLegacy(url)) {
                File legacy=legacyFile(url);
                if(legacy.isFile())low=legacy;
            }
            if(low!=null)try {
                Result preview=decodeFile(low,null,Math.min(target,NOTIFICATION),Status.PREVIEW,"cached-preview");
                if(preview.bitmap!=null)r=preview;
            }catch(Exception ignored){}
        }
        diagnostic(url,target,r,start);
        return r;
    }
    private static boolean safeLegacy(String url){
        try{java.net.URI u=java.net.URI.create(url);
            return u.getRawUserInfo()==null && (u.getRawQuery()==null||u.getRawQuery().matches("param=\\d+y\\d+")) && u.getRawFragment()==null;
        }catch(RuntimeException ignored){return false;}
    }
    private Result fetchPixels(String uri,int edge,boolean urgent) {
        if(uri.startsWith("data:image/")&&uri.length()>MAX_INLINE*4/3+128)return fail(Status.TOO_LARGE,0);
        String k=key(uri,edge);
        Result ready=memory.get(k);if(ready!=null)return ready.memoryHit();
        try {
            if(LocalArtworkStore.isLocalArtworkUri(context,uri))return decodeFile(LocalArtworkStore.resolve(context,Uri.parse(uri)),uri,edge,Status.CACHE_HIT,"embedded");
            if(uri.startsWith("data:image/")) {
                int comma=uri.indexOf(";base64,"); if(comma<0)return fail(Status.DECODE_FAILED,0);
                byte[] bytes=android.util.Base64.decode(uri.substring(comma+8),android.util.Base64.DEFAULT);
                if(bytes.length>MAX_INLINE)return fail(Status.TOO_LARGE,0);
                return decode(()->new ByteArrayInputStream(bytes),bytes.length,k,edge,Status.FETCHED,"inline");
            }
            if(uri.startsWith("content://")||uri.startsWith("file://")) {
                Uri local=Uri.parse(uri);
                if((context.getPackageName()+".artwork").equals(local.getAuthority()))return fail(Status.MISSING_URI,0);
                if(uri.startsWith("file://")){
                    File f=new File(java.net.URI.create(uri)).getCanonicalFile();
                    String prefix=new File(context.getApplicationInfo().dataDir).getCanonicalPath()+File.separator;
                    String cachePrefix=context.getCacheDir().getCanonicalPath()+File.separator;
                    if(!f.getPath().startsWith(prefix)&&!f.getPath().startsWith(cachePrefix))return fail(Status.MISSING_URI,0);
                    return decodeFile(f,uri,edge,Status.CACHE_HIT,"local");
                }
                return decode(()->context.getContentResolver().openInputStream(local),0,k,edge,Status.CACHE_HIT,"local");
            }
            if(!SharedArtworkAccess.imageRequestUrl(uri))return fail(Status.MISSING_URI,0);
            File f=cachedFile(uri); boolean hit=f!=null;
            if(!hit)f=ensureFile(uri,urgent);
            return decodeFile(f,uri,edge,hit?Status.CACHE_HIT:Status.FETCHED,hit?"disk":"network");
        } catch(Exception e){
            Throwable t=e instanceof ExecutionException&&e.getCause()!=null?e.getCause():e;
            if(t instanceof ArtError){ArtError a=(ArtError)t;return fail(a.status,a.http);}
            if(t instanceof InterruptedException)Thread.currentThread().interrupt();
            return fail(Status.NETWORK,0);
        }
    }
    private interface Opener{InputStream open() throws IOException;}
    private Result decodeFile(File f,String uri,int edge,Status status,String cache)throws Exception{
        if(f.length()>MAX_ENCODED)return fail(Status.TOO_LARGE,0);
        return decode(()->new FileInputStream(f),(int)f.length(),uri==null?null:key(uri,edge),edge,status,cache);
    }
    private Result decode(Opener source,int length,String key,int edge,Status status,String cache)throws Exception{
        decodes.acquire();
        try{
            Result existing=key==null?null:memory.get(key);if(existing!=null)return existing.memoryHit();
            BitmapFactory.Options bounds=new BitmapFactory.Options();bounds.inJustDecodeBounds=true;
            try(InputStream in=source.open()){if(in==null)return fail(Status.DECODE_FAILED,0);BitmapFactory.decodeStream(in,null,bounds);}
            if(!validBounds(bounds))return fail(Status.DECODE_FAILED,0);
            BitmapFactory.Options o=new BitmapFactory.Options();o.inPreferredConfig=Bitmap.Config.ARGB_8888;
            o.inSampleSize=sampleSize(bounds.outWidth,bounds.outHeight,edge);
            Bitmap b;try(InputStream in=source.open()){b=in==null?null:BitmapFactory.decodeStream(in,null,o);}
            if(b==null)return fail(Status.DECODE_FAILED,0);
            int longest=Math.max(b.getWidth(),b.getHeight());
            if(longest>edge){double scale=(double)edge/longest;
                Bitmap small=Bitmap.createScaledBitmap(b,Math.max(1,(int)Math.round(b.getWidth()*scale)),Math.max(1,(int)Math.round(b.getHeight()*scale)),true);
                if(small!=b)b.recycle();b=small;
            }
            Result r=new Result(status,b,0,length,bounds.outWidth,bounds.outHeight,cache);if(key!=null)memory.put(key,r);return r;
        }catch(OutOfMemoryError e){return fail(Status.TOO_LARGE,0);}finally{decodes.release();}
    }
    static int sampleSize(int w,int h,int edge) {
        int s=1;long longest=Math.max(w,h);
        while(longest/(2L*s)>=edge || ((long)w/s)*(h/s)>6L*1024*1024)s*=2;
        return s;
    }
    private static boolean validBounds(BitmapFactory.Options o) {
        return o.outWidth>0&&o.outHeight>0&&o.outWidth<=32768&&o.outHeight<=32768&&(long)o.outWidth*o.outHeight<=120_000_000L;
    }
    public File cachedFile(String url){
        if(url==null||url.isEmpty())return null;
        if(LocalArtworkStore.isLocalArtworkUri(context,url))try{return LocalArtworkStore.resolve(context,Uri.parse(url));}catch(IOException missing){return null;}
        File f=encoded(url);return f.isFile()&&f.length()>0?f:null;
    }
    /** Reuse an already validated larger sibling without downloading or writing an alias.
     * Only ResourceCachePolicy's known, exact same-image resize transformations are searched. */
    File cachedLargerRendition(String requested,String source,int edge) {
        if(edge<=0)return null;
        for(String candidate:ResourceCachePolicy.cachedRenditionCandidates(requested,source,edge)){
            File file=cachedFile(candidate);
            if(file==null)continue;
            BitmapFactory.Options dimensions=bounds(file);
            if(validBounds(dimensions)&&Math.max(dimensions.outWidth,dimensions.outHeight)>=edge){
                file.setLastModified(System.currentTimeMillis());
                return file;
            }
        }
        return null;
    }
    /** Legacy JPEG is still a usable offline list/notification preview. It is not a v2 source hit. */
    public File cachedPreviewFile(String url){
        if(url==null||url.isEmpty())return null;
        File sized=cachedFile(ResourceCachePolicy.sizedArtworkUrl(url,PREFETCH));if(sized!=null)return sized;
        if(!SharedArtworkAccess.imageRequestUrl(url)||!safeLegacy(url))return null;
        File legacy=legacyFile(url);
        return legacy.isFile()&&legacy.length()>0?legacy:null;
    }
    public File ensureFile(String url)throws Exception{return ensureFile(url,true);}
    /** URL is exact. The caller selects an explicit sized URL before any network prefetch. */
    public File ensureFile(String url,boolean urgent)throws Exception {
        if(LocalArtworkStore.isLocalArtworkUri(context,url))return LocalArtworkStore.resolve(context,Uri.parse(url));
        if(!SharedArtworkAccess.imageRequestUrl(url))throw new IOException("unsupported-art-uri");
        File hit=cachedFile(url);if(hit!=null){hit.setLastModified(System.currentTimeMillis());return hit;}
        FutureTask<File> task=new FutureTask<>(()->{
            if(!urgent)bulk.acquire();
            boolean acquired=false;
            try{
                downloads.acquire();acquired=true;
                File again=cachedFile(url);if(again!=null)return again;
                Request req=new Request.Builder().url(url).header("Accept","image/*").header("User-Agent","Tingyu/Android").build();
                long now=System.currentTimeMillis();
                if(now<cooldowns.retryNotBefore(req.url(),now))throw new ArtError(Status.HTTP_ERROR,429);
                try(Response res=client.newCall(req).execute()){
                    // The network interceptor records the actual responding origin. Also
                    // suppress the known entry origin so it cannot keep following this redirect.
                    if(res.code()==429)cooldowns.record(req.url(),res.header("Retry-After"),System.currentTimeMillis());
                    if(!res.isSuccessful()||res.body()==null)throw new ArtError(Status.HTTP_ERROR,res.code());
                    if(res.body().contentLength()>MAX_ENCODED)throw new ArtError(Status.TOO_LARGE,res.code());
                    if(!dir.isDirectory()&&!dir.mkdirs()&&!dir.isDirectory())throw new IOException("disk");
                    File target=encoded(url),tmp=File.createTempFile("download-",".tmp",dir);
                    try{
                        int total=0;
                        try(InputStream in=res.body().byteStream();OutputStream out=new FileOutputStream(tmp)){
                            byte[] buf=new byte[16384];int n;while((n=in.read(buf))!=-1){
                                if((total+=n)>MAX_ENCODED)throw new ArtError(Status.TOO_LARGE,res.code());
                                out.write(buf,0,n);
                            }
                        }
                        BitmapFactory.Options bounds=bounds(tmp);if(!validBounds(bounds))throw new ArtError(Status.DECODE_FAILED,res.code());
                        // Verify a tiny decoded image before persisting; do not turn a whole-playlist cache job into full-size bitmap allocation.
                        BitmapFactory.Options probe=new BitmapFactory.Options();probe.inSampleSize=sampleSize(bounds.outWidth,bounds.outHeight,32);
                        Bitmap image=BitmapFactory.decodeFile(tmp.getPath(),probe);
                        if(image==null)throw new ArtError(Status.DECODE_FAILED,res.code());image.recycle();
                        if(!tmp.renameTo(target))throw new IOException("disk");
                        if(writes.incrementAndGet()%4==0)prune();
                        return target;
                    }finally{if(tmp.exists())tmp.delete();}
                }catch(ArtError error){
                    // An already-cooled redirect target was refused before its HTTP request.
                    // Reuse that exact deadline for this entry origin, not for unrelated CDNs.
                    if(error.http==429 && error.retryUntil>0)
                        cooldowns.recordUntil(req.url(),error.retryUntil,System.currentTimeMillis());
                    throw error;
                }
            }finally{if(acquired)downloads.release();if(!urgent)bulk.release();}
        });
        FutureTask<File> running=flights.putIfAbsent(url,task);
        if(running!=null)return running.get();
        try{task.run();return task.get();}finally{flights.remove(url,task);}
    }
    static final class ArtError extends IOException {
        final Status status; final int http; final long retryUntil;
        ArtError(Status s,int h){this(s,h,0);}
        ArtError(Status s,int h,long retryUntil){super(s.name());status=s;http=h;this.retryUntil=retryUntil;}
    }
    private static BitmapFactory.Options bounds(File f){BitmapFactory.Options b=new BitmapFactory.Options();b.inJustDecodeBounds=true;BitmapFactory.decodeFile(f.getPath(),b);return b;}
    public static String mimeType(File f){String mime=bounds(f).outMimeType;return mime==null?"application/octet-stream":mime;}
    private void diagnostic(String url,int edge,Result r,long start){
        boolean bad=r.bitmap==null;long now=SystemClock.elapsedRealtime();AtomicLong last=bad?lastFailure:lastDiag;long old=last.get();
        if(now-old<2000||!last.compareAndSet(old,now))return;
        try{DiagnosticLog.event("perf",bad?"warn":"info",bad?"cover-load-failed":"cover-load",new JSONObject()
            .put("source",url.startsWith("http")?"cdn":url.startsWith("data:")?"inline":"local")
            .put("requestedEdge",edge).put("sourceWidth",r.sourceWidth).put("sourceHeight",r.sourceHeight)
            .put("decodeWidth",r.width).put("decodeHeight",r.height).put("cache",r.cache)
            .put("upgrade",r.status==Status.PREVIEW?"preview":"requested").put("reason",r.status.name())
            .put("durationMs",now-start));}catch(Exception ignored){}
    }
    public void protect(List<SongInfo> songs){
        Set<String> set=new HashSet<>();for(SongInfo s:songs)if(!s.artworkUrl.isEmpty()&&!s.artworkUrl.startsWith("data:")){
            set.add(encoded(ResourceCachePolicy.sizedArtworkUrl(s.artworkUrl,PREFETCH)).getName());
            if(safeLegacy(s.artworkUrl))set.add(NativeLyricsRepository.sha1(ResourceCachePolicy.legacyArtworkIdentity(s.artworkUrl))+".img");
            set.add(encoded(ResourceCachePolicy.sizedArtworkUrl(s.artworkUrl,NOTIFICATION)).getName());
        }protectedNames=set;
    }
    public long diskBytes(){return ResourceDiskBudget.bytes(dir)+LocalArtworkStore.diskBytes(context);}
    public void clearDownloadable(){memory.evictAll();LocalArtworkStore.clear(context);File[] fs=dir.listFiles();if(fs!=null)for(File f:fs)if(!protectedNames.contains(f.getName())&&!f.getName().endsWith(".tmp"))f.delete();}
    private void prune(){ResourceDiskBudget.prune(dir,ResourceCachePolicy.ARTWORK_BYTES,f->protectedNames.contains(f.getName()));}
    public static void trimMemoryIfPresent(int level){
        NativeArtworkRepository r=instance;if(r==null)return;
        if(level>=android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_CRITICAL)r.memory.evictAll();
        else if(level>=android.content.ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW)r.memory.trimToSize(MEMORY_BYTES/2);
    }
}
