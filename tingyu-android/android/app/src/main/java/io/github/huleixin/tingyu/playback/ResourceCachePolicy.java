package io.github.huleixin.tingyu.playback;

import java.net.URI;
import java.util.Locale;
import java.util.List;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.Collections;

// android/app/src/main/java/io/github/huleixin/tingyu/playback/ResourceCachePolicy.java
/** Pure policy shared by disk IO, scheduling and tests. Unknown URL queries remain significant. */
public final class ResourceCachePolicy {
    public static final long ARTWORK_BYTES = 192L * 1024 * 1024;
    public static final long LYRICS_BYTES = 32L * 1024 * 1024;
    public static final int PAGE_SIZE = 50;
    public static final int AHEAD = 10;
    public static final int BATCH_SIZE=24;
    /** Successful batches use ordinary scheduling; due controls the next eligible time. */
    public static long continuationDelay(long due,long now){return Math.max(1000,due-now);}
    private ResourceCachePolicy() { }
    // v1 keys collapsed CDN sizes. They can only be used as last-resort previews.
    static String legacyArtworkIdentity(String url) {
        try {
            URI uri = URI.create(url);
            String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
            String path = uri.getPath();
            if (host.matches("p\\d+\\.music\\.126\\.net")) return "netease:" + path;
            if (host.equals("y.gtimg.cn") || host.equals("y.qq.com"))
                return "qq:" + path.replaceAll("(T00[12])R\\d+x\\d+(M000)", "$1$2");
            if (host.endsWith(".kgimg.com") || host.endsWith(".kugou.com"))
                return host + ":" + path.replaceAll("(/stdmusic/)\\d+/", "$1*/");
            if (host.matches("img\\d*\\.kuwo\\.cn"))
                return host + ":" + path.replaceAll("(/star/(?:albumcover|starheads)/)\\d+/", "$1*/");
            return url;
        } catch (RuntimeException ignored) { return url; }
    }
    public static String artworkIdentity(String url) { return "encoded:v2:" + url; }

    /** The supplied rendition is authoritative for bridge requests. Unknown/signed URLs are opaque. */
    public static String artworkDownloadUrl(String url) { return url; }
    public static String sizedArtworkUrl(String url, int edge) {
        if (url == null || !url.startsWith("https://") || edge <= 0) return url;
        try {
            URI uri = URI.create(url); String host = uri.getHost(), path = uri.getRawPath(), query = uri.getRawQuery();
            if (host == null || path == null || uri.getRawUserInfo()!=null || uri.getRawFragment()!=null || uri.getPort()!=-1) return url;
            if (host.matches("p\\d+\\.music\\.126\\.net") && (query==null || query.matches("param=\\d+y\\d+"))) {
                int size = edge<=300?300:edge<=600?600:edge<=800?800:1200;
                String base = query==null?url:url.substring(0,url.indexOf('?'));
                return edge>1200?base:base+"?param="+size+"y"+size;
            }
            if (query != null) return url;
            if ((host.equals("y.gtimg.cn")||host.equals("y.qq.com")) && path.matches(".*/T00[12](?:R\\d+x\\d+)?M000[^/]+\\.jpg")) {
                int size=edge<=300?300:edge<=500?500:edge<=800?800:1200;
                return url.replaceFirst("(T00[12])(?:R\\d+x\\d+)?(M000)", "$1"+(edge>1200?"":"R"+size+"x"+size)+"$2");
            }
            if (host.endsWith(".kgimg.com") && path.matches(".*/stdmusic/\\d+/.+")) {
                int size=edge<=300?300:edge<=600?600:edge<=800?800:edge<=1024?1024:1200;
                return url.replaceFirst("/stdmusic/\\d+/", "/stdmusic/"+size+"/");
            }
            if (host.matches("img\\d*\\.kuwo\\.cn") && path.matches("/star/(albumcover|starheads)/\\d+/.+"))
                return edge<=300?url.replaceFirst("(/star/(?:albumcover|starheads)/)\\d+/", "$1"+(edge<=240?"240/":"300/")):url;
            if (host.endsWith(".mzstatic.com") && path.matches(".*/\\d+x\\d+bb\\.(jpg|png|webp)")) {
                int size=edge<=300?300:edge<=600?600:edge<=1200?1200:2048;
                return url.replaceFirst("/\\d+x\\d+bb\\.", "/"+size+"x"+size+"bb.");
            }
        } catch (RuntimeException ignored) { }
        return url;
    }
    /** Cache-only sibling lookup. Source must be the authoritative input which produced the request.
     * Never strip signed/unknown params, change album identity, or search arbitrary hosts/directories. */
    public static List<String> cachedRenditionCandidates(String requested,String source,int edge) {
        if(requested==null||source==null||edge<=0 ||
            !(requested.equals(source)||requested.equals(sizedArtworkUrl(source,edge))))return Collections.emptyList();
        LinkedHashSet<String> candidates=new LinkedHashSet<>();
        for(int size:new int[]{96,240,300,500,600,800,1024,1200,2048}) {
            String candidate=sizedArtworkUrl(source,size);
            if(candidate!=null&&!requested.equals(candidate))candidates.add(candidate);
        }
        if(!requested.equals(source))candidates.add(source);
        return new ArrayList<>(candidates);
    }
    public static boolean sharedArtworkUrl(String url) {
        try {
            URI uri = URI.create(url);
            if (!"https".equals(uri.getScheme()) || uri.getUserInfo() != null) return false;
            String host = uri.getHost();
            String path = uri.getPath();
            return host != null && path != null && (
                ((host.equals("y.gtimg.cn") || host.equals("y.qq.com")) && path.matches(".*T00[12](R[0-9]+x[0-9]+)?M000.*"))
                || host.matches("p\\d+\\.music\\.126\\.net")
                || ((host.endsWith(".kgimg.com") || host.endsWith(".kugou.com")) && path.contains("/stdmusic/"))
                || (host.matches("img\\d*\\.kuwo\\.cn") && path.startsWith("/star/")));
        } catch (RuntimeException ignored) { return false; }
    }
    public static long retryNotBefore(String header, long now) {
        if (header != null) try { return now + Math.max(1000L, Math.multiplyExact(Long.parseLong(header.trim()), 1000L)); }
        catch (RuntimeException ignored) {
            try { return Math.max(now+1000L, new java.text.SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss z", Locale.US).parse(header).getTime()); }
            catch (Exception invalid) { }
        }
        return now + 5*60_000L;
    }
    public static boolean allowBulkNetwork(boolean enabled, boolean wifiOnly, boolean wifi, boolean metered, boolean restricted) {
        return enabled && (!wifiOnly || wifi) && (!metered || !restricted);
    }
    public static int priority(int distance) { return distance == 0 ? 0 : distance <= AHEAD && distance > 0 ? 1 : 2; }
    public static long retryDelay(int attempt, boolean rateLimited) {
        return rateLimited ? 5 * 60_000L : Math.min(5 * 60_000L, 30_000L << Math.min(4, Math.max(0, attempt)));
    }
}
