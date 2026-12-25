package io.github.huleixin.tingyu.playback;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import androidx.test.core.app.ApplicationProvider;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import java.io.*;
import java.net.*;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicInteger;
import static org.junit.Assert.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=34,manifest=Config.NONE)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class NativeArtworkResolutionTest {
    private static byte[] png(int w,int h)throws Exception{
        Bitmap b=Bitmap.createBitmap(w,h,Bitmap.Config.ARGB_8888);
        b.eraseColor(Color.argb(147,50,100,150));ByteArrayOutputStream out=new ByteArrayOutputStream();
        assertTrue(b.compress(Bitmap.CompressFormat.PNG,100,out));b.recycle();return out.toByteArray();
    }
    private static final class Fixture implements AutoCloseable {
        final ServerSocket server=new ServerSocket(0,8,InetAddress.getByName("127.0.0.1"));
        final AtomicInteger requests=new AtomicInteger();
        final Thread thread;
        Fixture(byte[] bytes)throws IOException{this(bytes,200,null);}
        Fixture(byte[] bytes,int status,String retryAfter)throws IOException{
            thread=new Thread(()->{while(!server.isClosed())try(Socket sock=server.accept()){
                BufferedReader r=new BufferedReader(new InputStreamReader(sock.getInputStream(),java.nio.charset.StandardCharsets.US_ASCII));
                for(String line;(line=r.readLine())!=null&&!line.isEmpty();){}
                requests.incrementAndGet();
                OutputStream o=sock.getOutputStream();
                o.write(("HTTP/1.1 "+status+(status==429?" Too Many Requests":" OK")+"\r\nContent-Type: image/png\r\nContent-Length: "+bytes.length+"\r\n"+(retryAfter==null?"":"Retry-After: "+retryAfter+"\r\n")+"Connection: close\r\n\r\n").getBytes(java.nio.charset.StandardCharsets.US_ASCII));o.write(bytes);o.flush();
            }catch(IOException stopped){if(server.isClosed())break;}});
            thread.setDaemon(true);thread.start();
        }
        String url(){return "http://127.0.0.1:"+server.getLocalPort()+"/cover";}
        public void close()throws IOException{server.close();}
    }
    @Test public void encodedBytesAlphaAndLargeOfflineDecodeSurviveSmallFirstRequest()throws Exception{
        Context c=ApplicationProvider.getApplicationContext();
        NativeArtworkRepository r=NativeArtworkRepository.get(c);r.clearDownloadable();
        byte[] bytes=png(1500,1500);String url;
        try(Fixture f=new Fixture(bytes)){
            url=f.url();NativeArtworkRepository.Result thumb=r.load("album",url,true,96);
            assertEquals(96,thumb.width);assertEquals(1500,thumb.sourceWidth);
            assertArrayEquals(bytes,Files.readAllBytes(r.ensureFile(url).toPath()));
            assertEquals("image/png",NativeArtworkRepository.mimeType(r.ensureFile(url)));
            assertEquals(1,f.requests.get());
        }
        NativeArtworkRepository.Result large=r.load("album",url,true,1200);
        assertEquals(NativeArtworkRepository.Status.CACHE_HIT,large.status);
        assertEquals("disk",large.cache);assertEquals(1200,large.width);assertEquals(1500,large.sourceWidth);
        assertEquals(147,Color.alpha(large.bitmap.getPixel(500,500)));
        assertSame(large.bitmap,r.load("album",url,true,1200).bitmap);
        assertEquals(1500,r.load("album",url,true,2048).width); // don't invent pixels.
        assertEquals(96,r.load("album",url,true,96).width);
    }
    @Test public void corruptResponseNeverBecomesOriginalCacheEntry()throws Exception{
        NativeArtworkRepository r=NativeArtworkRepository.get(ApplicationProvider.getApplicationContext());
        try(Fixture f=new Fixture(new byte[]{13,10,0,2})){
            assertEquals(NativeArtworkRepository.Status.DECODE_FAILED,r.load("song",f.url(),true,512).status);
            assertNull(r.cachedFile(f.url()));
        }
    }
    @Test public void legacyPreviewIsOfflineOnlyAndDoesNotPoisonOrRebindAHighSource()throws Exception{
        Context c=ApplicationProvider.getApplicationContext();NativeArtworkRepository repo=NativeArtworkRepository.get(c);
        String url;try(Fixture f=new Fixture(new byte[]{0})){url=f.url();}
        File old=repo.legacyFile(url);old.getParentFile().mkdirs();
        Files.write(old.toPath(),png(72,72));
        repo.bind("song","https://other.test/cover.jpg");
        NativeArtworkRepository.Result preview=repo.load("song",url,true,1280);
        assertEquals(NativeArtworkRepository.Status.PREVIEW,preview.status);assertEquals(72,preview.width);
        assertTrue(repo.matches("song","https://other.test/cover.jpg"));assertNull(repo.cachedFile(url));
        assertEquals(old,repo.cachedPreviewFile(url));assertNull(repo.cachedPreviewFile(url+"?sig=other"));
    }
    @Test public void nativePageProviderCacheOnlyFallbackNeverDownloadsAndPreservesExactBytes() throws Exception {
        Context c=ApplicationProvider.getApplicationContext();
        NativeArtworkRepository repository=NativeArtworkRepository.get(c);
        android.content.pm.ProviderInfo info=new android.content.pm.ProviderInfo();
        info.authority=c.getPackageName()+".artwork";
        info.exported=false;
        SharedArtworkProvider provider=new SharedArtworkProvider();
        provider.attachInfo(c,info);
        byte[] image=png(500,500);
        String url;
        try(Fixture f=new Fixture(image)) {
            url=f.url();
            android.net.Uri fallback=SharedArtworkAccess.originalContentUri(c,url,192,true);
            try {
                provider.openFile(fallback,"r").close();
                fail("cache-only must reject uncached exact source");
            } catch(FileNotFoundException expected) {
                assertEquals(0,f.requests.get());
            }
            repository.ensureFile(url);
            assertEquals(1,f.requests.get());
        }
        android.net.Uri fallback=SharedArtworkAccess.originalContentUri(c,url,192,true);
        try(InputStream in=new android.os.ParcelFileDescriptor.AutoCloseInputStream(provider.openFile(fallback,"r"))) {
            assertArrayEquals(image,in.readAllBytes());
        }
        assertEquals("image/png",provider.getType(fallback));
    }
    @Test public void oneFixture429DoesNotBlockOtherOriginAndBlocksSameOriginBeforeHttp() throws Exception {
        NativeArtworkRepository r=NativeArtworkRepository.get(ApplicationProvider.getApplicationContext());
        try(Fixture limited=new Fixture(new byte[0],429,"60"); Fixture healthy=new Fixture(png(500,500))) {
            try{r.ensureFile(limited.url());fail("fixture must return 429");}
            catch(java.util.concurrent.ExecutionException blocked){
                assertTrue(blocked.getCause() instanceof NativeArtworkRepository.ArtError);
                assertEquals(429,((NativeArtworkRepository.ArtError)blocked.getCause()).http);
            }
            try{r.ensureFile(limited.url()+"-another");fail("same origin must honor Retry-After");}
            catch(java.util.concurrent.ExecutionException blocked){
                assertEquals(429,((NativeArtworkRepository.ArtError)blocked.getCause()).http);
            }
            assertEquals(1,limited.requests.get());
            assertTrue(r.ensureFile(healthy.url()).isFile());
            assertEquals(1,healthy.requests.get());
        }
    }

    @Test public void nativeListProviderCanReadVerifiedGridBytesWithoutNetworkOrLowQualityAlias() throws Exception {
        Context c=ApplicationProvider.getApplicationContext();
        NativeArtworkRepository repository=NativeArtworkRepository.get(c);
        android.content.pm.ProviderInfo info=new android.content.pm.ProviderInfo();
        info.authority=c.getPackageName()+".artwork";
        info.exported=false;
        SharedArtworkProvider provider=new SharedArtworkProvider();
        provider.attachInfo(c,info);
        String source="https://y.gtimg.cn/music/photo_new/T002M000fixture-"
            +java.util.UUID.randomUUID()+".jpg";
        String list=ResourceCachePolicy.sizedArtworkUrl(source,192);
        String grid=ResourceCachePolicy.sizedArtworkUrl(source,448);
        byte[] bytes=png(500,500);
        // Seed the exact immutable encoded file that a previous grid load verified.
        // Robolectric may reuse this process singleton across methods while assigning a
        // different Context cacheDir to each test. Seed the repository's actual directory.
        File cacheDir=repository.legacyFile(grid).getParentFile();
        cacheDir.mkdirs();
        File gridFile=new File(cacheDir,NativeLyricsRepository.sha1(ResourceCachePolicy.artworkIdentity(grid))+".img");
        Files.write(gridFile.toPath(),bytes);
        assertEquals("fixture must be visible in the repository's exact cache",gridFile,repository.cachedFile(grid));
        // Safety: synthetic public CDN URL must never be fetched. Even an accidental
        // primary network path will fail immediately at the per-origin gate.
        java.lang.reflect.Field field=NativeArtworkRepository.class.getDeclaredField("cooldowns");
        field.setAccessible(true);
        ((ArtworkOriginThrottle)field.get(repository)).record(okhttp3.HttpUrl.get(source),"60",System.currentTimeMillis());

        assertNull(repository.cachedFile(list));
        assertEquals(gridFile,repository.cachedLargerRendition(list,source,192));
        try(InputStream in=new android.os.ParcelFileDescriptor.AutoCloseInputStream(
                provider.openFile(SharedArtworkAccess.contentUri(c,source,192),"r"))) {
            assertArrayEquals(bytes,in.readAllBytes());
        }
        assertNull("No alias should be stored under list rendition",repository.cachedFile(list));
        assertNull("500px grid bytes cannot satisfy a high size request",
            repository.cachedLargerRendition(ResourceCachePolicy.sizedArtworkUrl(source,800),source,800));
        assertNull("different album must not use sibling bytes",
            repository.cachedLargerRendition(list,source.replace("fixture-","other-"),192));
    }

    @Test public void noPowerOfTwoCliffAndPixelBudgetBound(){
        assertEquals(1,NativeArtworkRepository.sampleSize(800,800,768));
        assertEquals(2,NativeArtworkRepository.sampleSize(2400,2400,1000));
        int s=NativeArtworkRepository.sampleSize(10000,10000,2048);
        assertTrue((long)(10000/s)*(10000/s)<=6L*1024*1024);
    }
}
