package io.github.huleixin.tingyu.playback;

import org.junit.Test;
import java.io.FileNotFoundException;
import java.net.SocketTimeoutException;
import java.util.concurrent.ExecutionException;
import static org.junit.Assert.*;

public class ArtworkRenditionFallbackTest {
    private static final String ALBUM="https://y.gtimg.cn/music/photo_new/T002R500x500M000synthetic.jpg";
    private static FileNotFoundException providerFailure(NativeArtworkRepository.Status status,int http) {
        ExecutionException downloadFailure=new ExecutionException(new NativeArtworkRepository.ArtError(status,http));
        return new FileNotFoundException(ArtworkRenditionFallback.ERROR_PREFIX
            +ArtworkRenditionFallback.failureCode(downloadFailure));
    }

    @Test public void missingThumbnailCanUseExactAlbumSourceButGridNeedsNoRetry() {
        // NativePageRow at typical screen density uses a 192px decode bucket, while
        // a wider LibraryGridRowItem may ask for 448px for the same album object.
        assertEquals(ALBUM.replace("500x500","300x300"),ResourceCachePolicy.sizedArtworkUrl(ALBUM,192));
        assertEquals(ALBUM,ResourceCachePolicy.sizedArtworkUrl(ALBUM,448));
        FileNotFoundException missing=providerFailure(NativeArtworkRepository.Status.HTTP_ERROR,404);
        assertEquals(ArtworkRenditionFallback.Mode.SOURCE,ArtworkRenditionFallback.afterFailure(ALBUM,192,missing));
        assertEquals(ArtworkRenditionFallback.Mode.NONE,ArtworkRenditionFallback.afterFailure(ALBUM,448,missing));
        assertNotEquals(ResourceCachePolicy.artworkIdentity(ALBUM),
            ResourceCachePolicy.artworkIdentity(ResourceCachePolicy.sizedArtworkUrl(ALBUM,192)));
    }

    @Test public void definitiveInvalidRenditionMayRetryExactInputOnlyOnce() {
        assertEquals(ArtworkRenditionFallback.Mode.SOURCE,ArtworkRenditionFallback.afterFailure(ALBUM,192,
            providerFailure(NativeArtworkRepository.Status.DECODE_FAILED,200)));
        assertEquals(ArtworkRenditionFallback.Mode.SOURCE,ArtworkRenditionFallback.afterFailure(ALBUM,192,
            new IllegalStateException(providerFailure(NativeArtworkRepository.Status.HTTP_ERROR,410))));
        // A re-request of the exact original is not an additional rendition rewrite.
        assertEquals(ArtworkRenditionFallback.Mode.NONE,ArtworkRenditionFallback.afterFailure(ALBUM,0,
            providerFailure(NativeArtworkRepository.Status.HTTP_ERROR,404)));
    }

    @Test public void timeoutBackoffAndAuthorizationErrorsOnlyPermitExistingLocalBytes() {
        for(int code:new int[]{401,403,429,500,503})
            assertEquals(ArtworkRenditionFallback.Mode.CACHE_ONLY,ArtworkRenditionFallback.afterFailure(ALBUM,192,
                providerFailure(NativeArtworkRepository.Status.HTTP_ERROR,code)));
        assertEquals(ArtworkRenditionFallback.Mode.CACHE_ONLY,
            ArtworkRenditionFallback.afterFailure(ALBUM,192,new SocketTimeoutException("secret url")));
        assertEquals("io-error",ArtworkRenditionFallback.failureCode(new SocketTimeoutException("secret url")));
        assertEquals("rate-limited",ArtworkRenditionFallback.failureCode(new NativeArtworkRepository.ArtError(
            NativeArtworkRepository.Status.HTTP_ERROR,429)));
    }

    @Test public void cachedCandidatesCanReuseGridVariantOfSameAuthoritativeInput() {
        String original=ALBUM.replace("R500x500","");
        String list=ResourceCachePolicy.sizedArtworkUrl(original,192);
        String grid=ResourceCachePolicy.sizedArtworkUrl(original,448);
        java.util.List<String> candidates=ResourceCachePolicy.cachedRenditionCandidates(list,original,192);
        assertTrue(candidates.contains(grid));
        assertTrue(candidates.contains(original));
        assertFalse(candidates.contains(list));
        assertTrue(candidates.stream().allMatch(url->url.contains("M000synthetic.jpg")));

        String kuwo="https://img1.kuwo.cn/star/albumcover/500/synthetic.jpg";
        assertTrue(ResourceCachePolicy.cachedRenditionCandidates(ResourceCachePolicy.sizedArtworkUrl(kuwo,192),kuwo,192).contains(kuwo));
        String netease="https://p1.music.126.net/synthetic.jpg";
        assertTrue(ResourceCachePolicy.cachedRenditionCandidates(ResourceCachePolicy.sizedArtworkUrl(netease,192),netease,192)
            .contains(ResourceCachePolicy.sizedArtworkUrl(netease,600)));
    }

    @Test public void cachedSiblingSearchCannotExpandAnOpaqueOrDifferentResource() {
        String signed=ALBUM+"?signature=secret";
        assertTrue(ResourceCachePolicy.cachedRenditionCandidates(signed,signed,192).isEmpty());
        String opaque="https://example.test/cover/500x500/opaque.png";
        assertTrue(ResourceCachePolicy.cachedRenditionCandidates(opaque,opaque,192).isEmpty());
        String list=ResourceCachePolicy.sizedArtworkUrl(ALBUM,192);
        assertTrue(ResourceCachePolicy.cachedRenditionCandidates(list,ALBUM.replace("synthetic","other"),192).isEmpty());
        assertTrue(ResourceCachePolicy.cachedRenditionCandidates(list,ALBUM,0).isEmpty());
    }

    @Test public void signedUnknownLocalAndAlreadyMatchedUrlsNeverAcquireAnAlternate() {
        Throwable missing=providerFailure(NativeArtworkRepository.Status.HTTP_ERROR,404);
        for(String url:new String[]{ALBUM+"?signature=opaque", "https://example.test/album.png?id=fixture",
            "data:image/png;base64,AA", "content://test.artwork/local/fixture",
            ALBUM.replace("500x500","300x300")})
            assertEquals(ArtworkRenditionFallback.Mode.NONE,ArtworkRenditionFallback.afterFailure(url,192,missing));
    }
}
