package io.github.huleixin.tingyu.playback;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import java.io.File;
import java.io.FileNotFoundException;
import java.util.concurrent.atomic.AtomicLong;
import io.github.huleixin.tingyu.diagnostics.DiagnosticLog;
import org.json.JSONObject;

// android/app/src/main/java/io/github/huleixin/tingyu/playback/SharedArtworkProvider.java
public final class SharedArtworkProvider extends ContentProvider {
    private static final AtomicLong lastFailure = new AtomicLong();
    private static final AtomicLong lastFallback = new AtomicLong();
    @Override public boolean onCreate() { return true; }
    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if ("r".equals(mode) && LocalArtworkStore.isLocalArtworkUri(getContext(),uri.toString()))
            return ParcelFileDescriptor.open(LocalArtworkStore.resolve(getContext(),uri), ParcelFileDescriptor.MODE_READ_ONLY);
        String url = uri.getQueryParameter("url");
        if (!"r".equals(mode) || !"/cover".equals(uri.getPath()) || !SharedArtworkAccess.imageRequestUrl(url))
            throw new FileNotFoundException("Unsupported artwork resource");
        boolean fallback = "1".equals(uri.getQueryParameter("originalFallback"));
        boolean cachedOnly = fallback && "1".equals(uri.getQueryParameter("cacheOnly"));
        try {
            NativeArtworkRepository repository = NativeArtworkRepository.get(getContext());
            File file = repository.cachedFile(url);
            boolean sibling=false;
            if(file!=null)file.setLastModified(System.currentTimeMillis());
            else {
                String source=fallback?url:uri.getQueryParameter("source");
                if(source!=null){
                    file=repository.cachedLargerRendition(url,source,requestedEdge(uri));
                    sibling=file!=null;
                }
                if(file==null&&!cachedOnly)file=repository.ensureFile(url);
            }
            if(file == null) throw new FileNotFoundException("Cached source unavailable");
            ParcelFileDescriptor fd = ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
            if(sibling) diagnostic(uri,"cover-rendition-cache-reuse","verified-larger-source",false);
            else if(fallback) diagnostic(uri,"cover-input-fallback",cachedOnly?"cache-only":"exact-source",false);
            return fd;
        } catch (Exception error) {
            String code = ArtworkRenditionFallback.failureCode(error);
            diagnostic(uri,"cover-file-unavailable",code,true);
            // ContentResolver transports FileNotFoundException across the provider boundary;
            // send only an allowlisted category, never URL, headers or exception messages.
            throw new FileNotFoundException(ArtworkRenditionFallback.ERROR_PREFIX + code);
        }
    }
    private static void diagnostic(Uri uri,String event,String reason,boolean failed) {
        long now=android.os.SystemClock.elapsedRealtime();
        AtomicLong last=failed?lastFailure:lastFallback;
        long previous=last.get();
        if(now-previous<2000 || !last.compareAndSet(previous,now))return;
        try {
            DiagnosticLog.event("perf",failed?"warn":"info",event,new JSONObject()
                .put("provider", providerCategory(uri.getQueryParameter("url")))
                .put("requestedEdge",requestedEdge(uri))
                .put("inputFallback","1".equals(uri.getQueryParameter("originalFallback")))
                .put("reason",reason));
        } catch(Exception ignored){}
    }
    private static int requestedEdge(Uri uri) {
        try{return Math.max(0,Math.min(2048,Integer.parseInt(uri.getQueryParameter("edge"))));}
        catch(RuntimeException ignored){return 0;}
    }
    private static String providerCategory(String url) {
        try {
            String host=java.net.URI.create(url).getHost();
            if(host==null)return "other";
            if(host.matches("p\\d+\\.music\\.126\\.net"))return "netease";
            if("y.gtimg.cn".equals(host)||"y.qq.com".equals(host))return "qq";
            if(host.endsWith(".kgimg.com")||host.endsWith(".kugou.com"))return "kugou";
            if(host.matches("img\\d*\\.kuwo\\.cn"))return "kuwo";
            if(host.endsWith(".mzstatic.com"))return "apple";
        } catch(RuntimeException ignored){}
        return "other";
    }
    @Override public String getType(Uri uri) {
        if(LocalArtworkStore.isLocalArtworkUri(getContext(),uri.toString()))return LocalArtworkStore.mimeType(getContext(),uri);
        String url=uri.getQueryParameter("url");
        if(!SharedArtworkAccess.imageRequestUrl(url))return null;
        java.io.File cached=NativeArtworkRepository.get(getContext()).cachedFile(url);
        return cached==null?"image/*":NativeArtworkRepository.mimeType(cached);
    }
    @Override public Cursor query(Uri uri,String[] p,String s,String[] a,String o) { return null; }
    @Override public Uri insert(Uri uri,ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri,String s,String[] a) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri,ContentValues v,String s,String[] a) { throw new UnsupportedOperationException(); }
}
