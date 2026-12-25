package io.github.huleixin.tingyu.playback;

/** An exact input is a separate rendition, never an alias for a failed high-resolution URL. */
public final class ArtworkRenditionFallback {
    public static final String ERROR_PREFIX = "Artwork unavailable: ";
    public enum Mode { NONE, SOURCE, CACHE_ONLY }
    private ArtworkRenditionFallback() {}

    public static boolean hasAlternate(String source, int edge) {
        return source != null && !source.equals(ResourceCachePolicy.sizedArtworkUrl(source, edge));
    }

    public static String failureCode(Throwable failure) {
        for(int depth=0;failure!=null && depth<8;depth++,failure=failure.getCause()) {
            if(failure instanceof NativeArtworkRepository.ArtError) {
                NativeArtworkRepository.ArtError e=(NativeArtworkRepository.ArtError)failure;
                if(e.status==NativeArtworkRepository.Status.DECODE_FAILED)return "invalid-image";
                if(e.status==NativeArtworkRepository.Status.HTTP_ERROR) {
                    if(e.http==400||e.http==404||e.http==410||e.http==422)return "rendition-unavailable";
                    if(e.http==429)return "rate-limited";
                    if(e.http==401||e.http==403)return "access-denied";
                    return "http-error";
                }
                if(e.status==NativeArtworkRepository.Status.TOO_LARGE)return "image-too-large";
                return "unavailable";
            }
        }
        return "io-error";
    }

    /** At most one alternate request. Only concrete missing/invalid renditions permit network. */
    public static Mode afterFailure(String source,int edge,Throwable failure) {
        if(!hasAlternate(source,edge))return Mode.NONE;
        for(int depth=0;failure!=null && depth<8;depth++,failure=failure.getCause()) {
            String message=failure.getMessage();
            if((ERROR_PREFIX+"rendition-unavailable").equals(message)
                || (ERROR_PREFIX+"invalid-image").equals(message))return Mode.SOURCE;
        }
        // Timeout, rate limit, authorization failure or unknown decoder error: reuse only
        // a previously cached exact source; never make a second network request on those paths.
        return Mode.CACHE_ONLY;
    }
}
