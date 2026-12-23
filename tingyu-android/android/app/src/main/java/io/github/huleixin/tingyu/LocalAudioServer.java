package io.github.huleixin.tingyu;

import android.content.ContentResolver;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Log;
import io.github.huleixin.tingyu.playback.AudioCacheStore;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;

/**
 * 本地音频流服务器。
 *
 * 两种来源：
 *   /audio/<MediaStore id>          系统媒体库里的文件
 *   /audio/imported-<file name>     通过系统文件管理器挑选后复制进 App 私有目录的文件
 *
 * WebView 的 <audio> 播不了 content:// 这种 URI，也不认 App 私有目录里的路径，
 * 所以原生起一个只监听 127.0.0.1 的小服务，把音频以 http 的形式喂回去。
 * 必须支持 Range：<audio> 拖进度、以及某些格式要先读文件尾部的元数据，都靠它。
 */
public final class LocalAudioServer {
    private static final String TAG = "LocalAudioServer";
    private static final String AUDIO_PATH_PREFIX = "/audio/";
    private static final String REMOTE_AUDIO_PATH_PREFIX = "/remote-audio/";
    private static final String IMPORTED_PREFIX = "imported-";
    /** 直接按绝对路径流原文件的 ref 前缀（文件系统兜底扫描出来的歌，不复制进私有目录）。 */
    private static final String FILE_PREFIX = "file-";
    /*
     * 只能代哪些主机的远端音频。
     *
     * 这个服务监听在 127.0.0.1 上，设备上任何应用都能连上来 —— 放行任意 URL 就等于
     * 开了一个「任读全网」的口子，所以按主机白名单收口。目前只有 Kuwo（波点）需要它：
     * 它的 CDN 不下发 CORS 头，而 <audio> 带 crossOrigin="anonymous"，
     * 于是播放被同源策略挡掉（表现是 MEDIA_ELEMENT_ERROR: Format error）。
     */
    private static final String[] BYTEDANCE_AUDIO_HOST_SUFFIXES = { "365yg.com", "douyinscdn.com", "douyinvod.com", "bytefcdn.com", "bytecdn.cn", "byteicdn.com", "ibytedtos.com", "pstatp.com", "bytedance.com", "bytetos.com", "volcvideo.com", "volccdn.com", "volces.com", "volcengineapi.com", "douyin.com", "qishui.com", "zijieapi.com", "zjcdn.com", "snssdk.com" };
    private static final String[] REMOTE_AUDIO_HOST_SUFFIXES = { "kuwo.cn", "music.126.net", "365yg.com", "douyinscdn.com", "douyinvod.com", "bytefcdn.com", "bytecdn.cn", "byteicdn.com", "ibytedtos.com", "pstatp.com", "bytedance.com", "bytetos.com", "volcvideo.com", "volccdn.com", "volces.com", "volcengineapi.com", "douyin.com", "qishui.com", "zijieapi.com", "zjcdn.com", "snssdk.com" };
    private static final String REMOTE_AUDIO_USER_AGENT =
        "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36";
    private static final String REMOTE_AUDIO_REFERER = "https://www.kuwo.cn/";
    private static final String NETEASE_REMOTE_AUDIO_REFERER = "https://music.163.com/";
    private final Context context;
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final OkHttpClient remoteAudioClient = new OkHttpClient.Builder()
        .followRedirects(true)
        .followSslRedirects(true)
        .build();
    private final Map<String, File> cachedAudioFiles = new LinkedHashMap<>();
    private final Map<String, String> remoteAudioUrls = new LinkedHashMap<>();
    private final java.util.Set<String> lxAudioTokens = new java.util.HashSet<>();
    /** 转发时要额外带上的请求头（按 token 存）；没有时为 null，见 {@link #registerRemoteAudio}。 */
    private final Map<String, Map<String, String>> remoteAudioHeaders = new LinkedHashMap<>();
    private ServerSocket serverSocket;
    private int port;

    /**
     * 进程内唯一实例。
     *
     * 为什么必须是静态的：端口与 token→URL 的映射原本挂在插件实例上，而插件随 Bridge 走、
     * Bridge 随 Activity 走。`MainActivity.recreate()` 之后会换一个新实例 —— 新端口、空映射，
     * 于是 Media3 队列里那些 `http://127.0.0.1:<旧端口>/remote-audio/<token>` 全部 404，
     * 而旧 ServerSocket 还开着没人关。后台链路又不能依赖 Activity 活着，所以这里升为进程级。
     */
    private static volatile LocalAudioServer shared;

    public static LocalAudioServer shared(Context context) {
        LocalAudioServer current = shared;
        if (current != null) return current;
        synchronized (LocalAudioServer.class) {
            if (shared == null) shared = new LocalAudioServer(context);
            return shared;
        }
    }

    /** 测试用：只影响单测进程内的一次性注入。 */
    static void resetSharedForTest() {
        synchronized (LocalAudioServer.class) { shared = null; }
    }

    LocalAudioServer(Context context) {
        this.context = context.getApplicationContext();
    }

    synchronized int start() throws IOException {
        if (serverSocket != null && !serverSocket.isClosed()) return port;
        // 端口交给系统分配（0）：写死一个的话，被别的进程占了就起不来，
        // 而每次启动拿到的端口都可能不同，所以 URL 不能持久化，播放前要重新拼（见插件的 localAudioServerPort）。
        serverSocket = new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
        port = serverSocket.getLocalPort();
        executor.execute(() -> {
            while (!serverSocket.isClosed()) {
                try {
                    Socket socket = serverSocket.accept();
                    executor.execute(() -> handle(socket));
                } catch (IOException ignored) {
                    Log.i(TAG, "server socket closed, stopping accept loop");
                    break;
                }
            }
        });
        return port;
    }

    public int ensureStarted()throws IOException{return start();}

    /** Rebuild the same loopback URL used by foreground local playback from an Android handle. */
    public String resolveLocalAudio(String ref) throws IOException {
        // Validate the existing MediaStore, imported-file or SAF grant before giving Media3 a URL.
        try (InputStream stream = LocalAudioAccess.open(context, ref)) {
            return "http://127.0.0.1:" + start() + AUDIO_PATH_PREFIX
                + java.net.URLEncoder.encode(ref, "UTF-8");
        }
    }

    /** Exact current process-owned local-audio endpoint; never accepts remote/offline-cache proxies. */
    public static boolean ownsLocalPlaybackUri(Uri uri){
        LocalAudioServer local=shared;
        if(local==null||uri==null||!"http".equals(uri.getScheme())||!"127.0.0.1".equals(uri.getHost())||uri.getUserInfo()!=null||uri.getQuery()!=null||uri.getFragment()!=null)return false;
        String path=uri.getEncodedPath();
        synchronized(local){return local.serverSocket!=null&&!local.serverSocket.isClosed()&&uri.getPort()==local.port&&path!=null&&path.startsWith(AUDIO_PATH_PREFIX)&&path.length()>AUDIO_PATH_PREFIX.length();}
    }
    int getPort() {
        return port;
    }

    /**
     * 把一个远端音频地址挂到本地服务上，返回 `http://127.0.0.1:<port>/remote-audio/<token>`。
     *
     * 为什么要绕这一圈：<audio> 带 crossOrigin="anonymous"，而 Kuwo（波点）的 CDN
     * 根本不下发 Access-Control-Allow-Origin —— 请求连字节都拿不到，报出来却是
     * 一句毫无特征的 "MEDIA_ELEMENT_ERROR: Format error" / "The element has no supported sources"。
     * 本地服务回包带 ACAO: *，同源检查就过了；Range 也照样转发，拖进度条不受影响。
     */
    synchronized String registerRemoteAudio(String value) throws IOException {
        return registerRemoteAudio(value, null, false);
    }

    private static final java.util.concurrent.ConcurrentHashMap<String,String> lxTasks=new java.util.concurrent.ConcurrentHashMap<>();

    public static String lxTask(String proxy) {
        if(proxy==null || !proxy.startsWith("http://127.0.0.1:") || !proxy.contains("/remote-audio/lx-"))return "";
        String id = lxTasks.get(proxy.substring(proxy.lastIndexOf('/')+1));
        return id==null?"":id;
    }

    public synchronized String registerLxAudio(String value) throws IOException {
        return registerLxAudio(value,"");
    }

    public synchronized String registerLxAudio(String value,String task) throws IOException {
        LxAudioProxy.validateLx(value);
        String proxy = registerRemoteAudio(value, null, true, true);
        if(task!=null&&task.matches("[a-f0-9-]{36}")){
            lxTasks.put(proxy.substring(proxy.lastIndexOf('/')+1),task);
            io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lx-proxy-register",new com.getcapacitor.JSObject().put("task",task));
        }
        io.github.huleixin.tingyu.playback.AudioCacheStore.get(context).alias(value, proxy);
        return proxy;
    }

    /**
     * 同 {@link #registerRemoteAudio(String)}，但多两个开关：转发时要附带的请求头，以及"允许任意主机"。
     *
     * 为什么要它们：飞牛（FNOS）这类自建服务的音频流只认 `Cookie: music-token=...`，
     * 而 <audio> 加不了任何请求头；它的地址又是用户在登录时自己填的局域网地址，
     * 不可能出现在 {@link #REMOTE_AUDIO_HOST_SUFFIXES} 那份白名单里。
     * 两个开关都由调用方显式打开，白名单那一路（Kuwo / 网易）行为不变。
     */
    synchronized String registerRemoteAudio(String value, Map<String, String> headers, boolean allowAnyHost) throws IOException {
        return registerRemoteAudio(value, headers, allowAnyHost, false);
    }

    /**
     * 原生解析器自己取到的地址走这里。
     *
     * 与 {@link #registerLxAudio} 的区别只有一处：那个白名单（{@link #REMOTE_AUDIO_HOST_SUFFIXES}）
     * 是给"脚本/网页说要播什么"用的；这里是**我们自己的解析器**向用户配置的后端要来的地址，
     * 于是改成"公网地址"这一条规则，而不是逐个域名放行。自建服务（Navidrome 等）由调用方
     * 显式打开 {@code allowPrivateHost}，因为那个域名是用户自己敲进去的。
     */
    public synchronized String registerResolvedAudio(String value, boolean allowPrivateHost) throws IOException {
        return registerResolvedAudio(value,allowPrivateHost,null);
    }
    public synchronized String registerResolvedAudio(String value, boolean allowPrivateHost, Map<String,String> headers) throws IOException {
        if (!allowPrivateHost) LxAudioProxy.validate(value);
        else {
            URL url = new URL(value);
            String host = url.getHost() == null ? "" : url.getHost();
            if (!("http".equals(url.getProtocol()) || "https".equals(url.getProtocol())) || host.isEmpty())
                throw new IOException("Unsupported resolved audio URL");
        }
        String proxy=registerRemoteAudio(value, headers, true, false);
        io.github.huleixin.tingyu.playback.AudioCacheStore.get(context).alias(value,proxy);return proxy;
    }

    /** Only verified cache files are registered; URLs never expose private filesystem paths. */
    public synchronized String registerCachedAudio(File file)throws IOException {
        if(!AudioCacheStore.get(context).containsFile(file))throw new IOException("Not a cached audio file");
        return registerPrivateAudio(file, "/offline-audio/");
    }

    public synchronized String registerStagedAudio(File file)throws IOException {
        if(!isStagedAudio(file))throw new IOException("Not a staged audio file");
        return registerPrivateAudio(file, "/staged-audio/");
    }

    private boolean isStagedAudio(File file)throws IOException {
        File directory=new File(context.getCacheDir(),"audio-bridge-v1").getCanonicalFile();
        return file!=null&&file.isFile()&&directory.equals(file.getCanonicalFile().getParentFile())
            &&file.getName().matches("[a-f0-9-]{36}\\.audio");
    }

    private String registerPrivateAudio(File file, String prefix)throws IOException {
        String token=java.util.UUID.randomUUID().toString();cachedAudioFiles.put(token,file);
        while(cachedAudioFiles.size()>128)cachedAudioFiles.remove(cachedAudioFiles.keySet().iterator().next());
        return "http://127.0.0.1:"+start()+prefix+token;
    }
    /** Bind an already registered proxy to its actual upstream, without persisting its signed URL. */
    public synchronized void bindCacheAlias(String url) {
        String prefix="http://127.0.0.1:"+port+REMOTE_AUDIO_PATH_PREFIX;
        if(url.startsWith(prefix)){String target; synchronized(remoteAudioUrls){target=remoteAudioUrls.get(url.substring(prefix.length()));}
            if(target!=null)io.github.huleixin.tingyu.playback.AudioCacheStore.get(context).alias(url,target);}
    }

    /** 原生解析器登记的地址是否还在（token 未被 LRU 挤掉）。 */
    public synchronized boolean hasToken(String token) {
        if (token == null || token.isEmpty()) return false;
        synchronized (remoteAudioUrls) { return remoteAudioUrls.containsKey(token); }
    }

    /** 登记的远端地址条数，仅诊断用。 */
    public synchronized int remoteAudioCount() {
        synchronized (remoteAudioUrls) { return remoteAudioUrls.size(); }
    }
    private String registerRemoteAudio(String value, Map<String, String> headers, boolean allowAnyHost, boolean lxSource) throws IOException {
        URL url = new URL(value);
        String host = url.getHost() == null ? "" : url.getHost().toLowerCase(Locale.ROOT);
        if (!("http".equals(url.getProtocol()) || "https".equals(url.getProtocol()))
            || !(allowAnyHost || isRemoteAudioHostAllowed(host))) {
            throw new IOException("Unsupported remote audio host");
        }
        int localPort = start();
        String token = (lxSource ? "lx-" : "") + java.util.UUID.randomUUID();
        Map<String,String> upstreamHeaders = headers == null || headers.isEmpty() ? null : headers;
        synchronized (remoteAudioUrls) {
            if (!lxSource) {
                // Keep URLs and credentials in memory. Reuse a lease only for the same upstream request.
                for (Map.Entry<String,String> entry : remoteAudioUrls.entrySet()) {
                    String existing = entry.getKey();
                    if (!lxAudioTokens.contains(existing) && value.equals(entry.getValue())
                        && java.util.Objects.equals(remoteAudioHeaders.get(existing),upstreamHeaders)) {
                        token = existing;
                        break;
                    }
                }
            }
            remoteAudioUrls.remove(token);
            remoteAudioUrls.put(token, value);
            if (lxSource) lxAudioTokens.add(token);
            remoteAudioHeaders.remove(token);
            if (upstreamHeaders != null) remoteAudioHeaders.put(token, new HashMap<>(upstreamHeaders));
            while (remoteAudioUrls.size() > 128) {
                String oldest = remoteAudioUrls.keySet().iterator().next();
                remoteAudioUrls.remove(oldest);
                lxAudioTokens.remove(oldest);
                lxTasks.remove(oldest);
                remoteAudioHeaders.remove(oldest);
            }
        }
        return "http://127.0.0.1:" + localPort + REMOTE_AUDIO_PATH_PREFIX + token;
    }

    /**
     * 有些 CDN 看 Referer 决定给不给资源：不带时回的是一段 HTML 而不是音频。
     * 返回空串表示**不要带 Referer**：QQ 的 isure CDN 由播放器直连时从不带 Referer 也照常
     * 给流，而代理原先的兑底值是 kuwo 的 —— 用它去请求 QQ CDN 与前台直连的请求形态
     * 不一致，是真机 1.3.182 后台 QQ 全线 502 的直接原因之一。与前台同构：QQ 主机不带。
     */
    static String remoteAudioReferer(String value) {
        try {
            String host = new URL(value).getHost();
            if (host != null) {
                for (String suffix : BYTEDANCE_AUDIO_HOST_SUFFIXES) {
                    if (host.equals(suffix) || host.endsWith("." + suffix)) return "https://music.douyin.com/";
                }
                if (host.equals("music.126.net") || host.endsWith(".music.126.net")) {
                    return NETEASE_REMOTE_AUDIO_REFERER;
                }
                // QQ（isure.stream.qqmusic.qq.com / aqqmusic.tc.qq.com / y.qq.com …）：
                // 前台 Media3 直连从不带 Referer，代理这里也不带。
                if (host.equals("qq.com") || host.endsWith(".qq.com")) return "";
            }
        } catch (Exception ignored) {
            return REMOTE_AUDIO_REFERER;
        }
        return REMOTE_AUDIO_REFERER;
    }

    private static boolean isRemoteAudioHostAllowed(String host) {
        if (host.isEmpty()) return false;
        for (String suffix : REMOTE_AUDIO_HOST_SUFFIXES) {
            if (host.equals(suffix) || host.endsWith("." + suffix)) return true;
        }
        return false;
    }

    /** 复制进私有目录的音频存放位置。 */
    File importedAudioDirectory() {
        File dir = new File(context.getFilesDir(), "imported-audio");
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    private void handle(Socket socket) {
        try (Socket client = socket;
             BufferedInputStream input = new BufferedInputStream(client.getInputStream());
             BufferedOutputStream output = new BufferedOutputStream(client.getOutputStream())) {
            String requestLine = readLine(input);
            if (requestLine == null) return;
            String[] requestParts = requestLine.split(" ");
            if (requestParts.length < 2) return;

            Map<String, String> headers = new HashMap<>();
            String line;
            while ((line = readLine(input)) != null && !line.isEmpty()) {
                int separator = line.indexOf(':');
                if (separator > 0) {
                    headers.put(
                        line.substring(0, separator).trim().toLowerCase(),
                        line.substring(separator + 1).trim()
                    );
                }
            }

            String path = requestParts[1];
            int query = path.indexOf('?');
            if (query >= 0) path = path.substring(0, query);
            boolean offline = path.startsWith("/offline-audio/");
            boolean staged = path.startsWith("/staged-audio/");
            if (offline || staged) {
                String origin = headers.get("origin");
                if (origin != null && !origin.equals("https://localhost") && !origin.equals("http://localhost")) {
                    writeStatus(output,403,"Forbidden");
                    return;
                }
            }
            /*
             * 预检（OPTIONS）必须自己答。
             *
             * 跨源请求只要带了 Range 之外的头、或者某些 WebView 版本对 Range 也走预检，
             * 浏览器就会先发一个 OPTIONS —— 服务不答就是 CORS 失败，
             * 而失败的表现和「文件不存在」一模一样（mediaErrorCode=4）。
             * 答一个 204 并放行 Range，探测和播放两条路都才走得通。
             */
            if ("OPTIONS".equals(requestParts[0])) {
                String response = "HTTP/1.1 204 No Content\r\n"
                    + "Access-Control-Allow-Origin: *\r\n"
                    + "Access-Control-Allow-Methods: GET, HEAD, OPTIONS\r\n"
                    + "Access-Control-Allow-Headers: range, content-range, content-length\r\n"
                    + "Access-Control-Expose-Headers: range, content-range, content-length, accept-ranges\r\n"
                    + "Access-Control-Max-Age: 86400\r\n"
                    + "Content-Length: 0\r\nConnection: close\r\n\r\n";
                output.write(response.getBytes(StandardCharsets.US_ASCII));
                output.flush();
                return;
            }
            if(offline||staged) {
                if (!"GET".equals(requestParts[0]) && !"HEAD".equals(requestParts[0])) {
                    writeStatus(output,405,"Method Not Allowed");
                    return;
                }
                File file;
                synchronized(this){file=cachedAudioFiles.get(path.substring(path.lastIndexOf('/')+1));}
                if(file==null||!(offline?AudioCacheStore.get(context).containsFile(file):isStagedAudio(file))){
                    writeStatus(output,404,"Not Found");return;
                }
                AudioCacheStore.OpenAudio opened;
                try { opened=AudioCacheStore.openEncrypted(file); }
                catch(IOException unavailable){writeStatus(output,404,"Not Found");return;}
                try(AudioCacheStore.OpenAudio audio=opened) {
                    writeResponse(output,requestParts,headers,audio.size,"application/octet-stream",()->audio.stream);
                }
                return;
            }
            if (path.startsWith(REMOTE_AUDIO_PATH_PREFIX)) {
                streamRemoteAudio(output, requestParts, headers, path.substring(REMOTE_AUDIO_PATH_PREFIX.length()));
                return;
            }
            if (!path.startsWith(AUDIO_PATH_PREFIX)) {
                writeStatus(output, 404, "Not Found");
                return;
            }

            String token = URLDecoder.decode(path.substring(AUDIO_PATH_PREFIX.length()), "UTF-8");
            if (token.startsWith(IMPORTED_PREFIX)) {
                /*
                 * 传**完整的** token，别先剥掉 imported- 再拼路径。
                 *
                 * 磁盘上的副本名本身就是 "imported-<稳定名>"（导入那边 safeName 就是这么起的，
                 * 删副本的 resolveImportedFile 也是按完整 ref 拼的），而这里剥掉前缀之后
                 * 拼出来的是 "imported-audio/<稳定名>" —— 少了一段，永远 isFile() == false，
                 * 于是每一首手动导入的歌都回 404：<audio> 报 Format error、
                 * 导入时抓封面和内嵌歌词的那次 fetch 也一起失败（封面/歌词全空）。
                 * 表现正是「扫描导入能播，手动导入一律播不了」。
                 */
                streamImportedFile(output, requestParts, headers, token);
                return;
            }
            if (token.startsWith(FILE_PREFIX)) {
                streamExternalFile(output, requestParts, headers, token.substring(FILE_PREFIX.length()));
                return;
            }
            if (LocalAudioAccess.isSafRef(token)) {
                streamSafFile(output, requestParts, headers, token);
                return;
            }
            streamMediaStoreFile(output, requestParts, headers, token);
        } catch (Exception error) {
            if (isClientDisconnect(error)) {
                Log.d(TAG, "audio client disconnected early: " + error.getMessage());
                return;
            }
            // 之前这里连日志都没有：流写到一半断掉，WebView 那边只会报一句
            // Format error，原生侧连发生了什么都不知道。
            Log.w(TAG, "audio request failed: " + error.getClass().getSimpleName());
            // 顺带进崩溃诊断：诊断报告里能直接读到 local-audio-server 这条，
            // 不用再让用户去捞 logcat。
            CrashDiagnostics.record(context, "local-audio-server", "server", error);
        }
    }

    private void streamMediaStoreFile(
        BufferedOutputStream output,
        String[] requestParts,
        Map<String, String> headers,
        String mediaId
    ) throws IOException {
        Uri uri = Uri.withAppendedPath(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, mediaId);
        ContentResolver resolver = context.getContentResolver();
        long size = -1;
        String mime = "audio/*";
        try (Cursor cursor = resolver.query(uri, new String[]{
            MediaStore.Audio.Media.SIZE,
            MediaStore.Audio.Media.MIME_TYPE
        }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                size = cursor.getLong(0);
                String queriedMime = cursor.getString(1);
                if (queriedMime != null && !queriedMime.isEmpty()) mime = queriedMime;
            }
        }
        writeResponse(output, requestParts, headers, size, mime, () -> resolver.openInputStream(uri));
    }

    private void streamImportedFile(
        BufferedOutputStream output,
        String[] requestParts,
        Map<String, String> headers,
        String fileName
    ) throws IOException {
        // 现在传进来的是完整文件名（含 imported- 前缀）。这个服务监听在 127.0.0.1 上，
        // 设备上任何应用都能连，名字来自 URL，必须挡掉路径穿越。
        if (fileName.contains("/") || fileName.contains("\\") || fileName.contains("..")) {
            Log.w(TAG, "imported audio refused: " + fileName);
            writeStatus(output, 404, "Not Found");
            return;
        }
        File target = new File(importedAudioDirectory(), fileName);
        if (!target.isFile()) {
            Log.w(TAG, "imported audio missing: " + fileName);
            writeStatus(output, 404, "Not Found");
            return;
        }
        writeResponse(
            output,
            requestParts,
            headers,
            target.length(),
            guessMimeType(fileName),
            () -> new FileInputStream(target)
        );
    }

    /**
     * 按绝对路径流用户自己的音频（文件系统兜底扫描的歌）。
     *
     * 只放行外存根目录下的音频文件，别的一律 404 —— 这个服务监听在 127.0.0.1 上，
     * 设备上任何应用都能连上来，不能让它变成一个任读全盘的口子。
     * 走这条路的歌要求已授予「所有文件访问」，没授权时读流会自己失败。
     */
    private static boolean isClientDisconnect(Throwable error) {
        Throwable cur = error;
        int depth = 0;
        while (cur != null && depth++ < 6) {
            if (cur instanceof java.net.SocketException || cur instanceof java.io.EOFException) {
                String msg = cur.getMessage();
                if (msg == null) return true;
                String lower = msg.toLowerCase(java.util.Locale.ROOT);
                if (lower.contains("broken pipe") || lower.contains("connection reset")
                        || lower.contains("socket closed") || lower.contains("connection abort")) {
                    return true;
                }
            }
            cur = cur.getCause();
        }
        return false;
    }

    private void streamSafFile(
        BufferedOutputStream output,
        String[] requestParts,
        Map<String, String> headers,
        String ref
    ) throws IOException {
        Uri docUri = LocalAudioAccess.safUri(context, ref);
        if (docUri == null) {
            Log.w(TAG, "saf audio refused or unauthorized: " + ref);
            writeStatus(output, 404, "Not Found");
            return;
        }
        ContentResolver resolver = context.getContentResolver();
        long size = LocalAudioAccess.length(context, ref);
        String mime = resolver.getType(docUri);
        if (mime == null || mime.isEmpty()) mime = "audio/*";
        writeResponse(output, requestParts, headers, size, mime, () -> resolver.openInputStream(docUri));
    }

    private void streamExternalFile(
        BufferedOutputStream output,
        String[] requestParts,
        Map<String, String> headers,
        String encodedPath
    ) throws IOException {
        String filePath = URLDecoder.decode(encodedPath, "UTF-8");
        File target = new File(filePath);
        File root = Environment.getExternalStorageDirectory();
        boolean insideRoot = root != null && filePath.startsWith(root.getPath() + File.separator);
        if (!insideRoot || !target.isFile() || !isAudioFileName(filePath)) {
            Log.w(TAG, "external audio refused: " + filePath);
            writeStatus(output, 404, "Not Found");
            return;
        }
        writeResponse(
            output,
            requestParts,
            headers,
            target.length(),
            guessMimeType(filePath),
            () -> new FileInputStream(target)
        );
    }

    /**
     * 代转发一个远端音频（只有白名单主机能用，见 {@link #registerRemoteAudio}）。
     *
     * Range 原样往上带：拖进度条时 <audio> 会发 `bytes=xxx-`，上游回 206，
     * 我们也要回 206 并把它的 Content-Range 转给 WebView，否则播放器会认为
     * 服务端不支持拖动，重新整首下载一次。
     */
    private void streamRemoteAudio(
        BufferedOutputStream output,
        String[] requestParts,
        Map<String, String> headers,
        String token
    ) throws IOException {
        String target;
        boolean lxSource;
        synchronized (remoteAudioUrls) {
            target = remoteAudioUrls.get(token);
            lxSource = lxAudioTokens.contains(token);
        }
        if (target == null) {
            Log.w(TAG, "remote audio token unknown");
            writeStatus(output, 404, "Not Found");
            return;
        }

        Map<String, String> extraHeaders;
        synchronized (remoteAudioUrls) {
            extraHeaders = remoteAudioHeaders.get(token);
        }
        Request.Builder request = new Request.Builder().url(target);
        // 有些 CDN 看 UA / Referer 决定给不给资源，不带的话会回一段 HTML 而不是音频
        // —— 那种回包喂进 <audio> 正是「Format error」的经典来源。
        request.header("User-Agent", REMOTE_AUDIO_USER_AGENT);
        String referer = (!lxSource || isRemoteAudioHostAllowed(new URL(target).getHost()))
            ? remoteAudioReferer(target) : "";
        if (!referer.isEmpty()) request.header("Referer", referer);
        // 调用方带来的头（飞牛的 music-token）最后写：同名的以它为准。
        if (extraHeaders != null) {
            for (Map.Entry<String, String> entry : extraHeaders.entrySet()) {
                request.header(entry.getKey(), entry.getValue());
            }
        }
        String range = headers.get("range");
        if (range != null && range.startsWith("bytes=")) request.header("Range", range);

        if (lxSource && !io.github.huleixin.tingyu.lx.LxLimits.beginStream()) {
            writeStatus(output, 503, "Too Many Audio Streams");
            return;
        }
        final String lxAction=lxSource?lxTasks.get(token):null;
        final long openedNs=lxAction!=null?System.nanoTime():0L;
        try (Response upstream = lxSource ? LxAudioProxy.execute(request.build()) : remoteAudioClient.newCall(request.build()).execute()) {
            ResponseBody body = upstream.body();
            if (lxAction!=null) io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lx-media-response",
                new com.getcapacitor.JSObject().put("task",lxAction).put("status",upstream.code())
                    .put("redirected",!upstream.request().url().toString().equals(target))
                    .put("range",headers.get("range")!=null).put("get","GET".equals(requestParts[0]))
                    .put("mime",body==null||body.contentType()==null?"unknown":body.contentType().type()+"/"+body.contentType().subtype()));
            if (!upstream.isSuccessful() || body == null) {
                String upstreamHost;
                try { upstreamHost = new URL(target).getHost(); } catch (Exception ignored) { upstreamHost = ""; }
                Log.w(TAG, "remote audio upstream " + upstream.code());
                // 之前这里只进 logcat，诊断包里永远只剩代理自己的 502 —— 上游到底回了
                // 什么都不知道。现在同步进结构化事件流（只带主机名，不带签名参数）。
                io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("proxy-upstream-failed",
                    new com.getcapacitor.JSObject()
                        .put("upstreamStatus", upstream.code())
                        .put("upstreamHost", upstreamHost)
                        .put("lxSource", lxSource)
                        .put("range", headers.get("range") != null));
                if (lxSource) writeLxError(output, upstream.code());
                else writeUpstreamError(output, upstream.code());
                return;
            }
            String contentType = body.contentType() != null ? body.contentType().toString() : "audio/mpeg";
            String contentRange = upstream.header("Content-Range");
            long size = body.contentLength();
            if(size<0)size=RemoteAudioRange.bodyLength(contentRange);
            if (lxSource && (!isLxAudioResponse(upstream.code(), contentType)
                || size > io.github.huleixin.tingyu.lx.LxLimits.maxStreamBytes())) {
                writeLxError(output, 502);
                return;
            }
            boolean partial = upstream.code() == 206 || contentRange != null;

            Log.i(TAG, "remote audio " + upstream.code() + " size=" + size + " partial=" + partial);

            StringBuilder response = new StringBuilder();
            response.append(partial ? "HTTP/1.1 206 Partial Content\r\n" : "HTTP/1.1 200 OK\r\n");
            response.append("Content-Type: ").append(contentType).append("\r\n");
            response.append("Accept-Ranges: bytes\r\n");
            response.append("Cache-Control: no-store\r\n");
            // 这一整条链路存在的唯一理由就是同源：没有这两行，<audio crossOrigin="anonymous">
            // 依然会被 CORS 挡在门外，和直连 CDN 没区别。
            response.append("Access-Control-Allow-Origin: *\r\n");
            response.append("Access-Control-Allow-Headers: range, content-range, content-length\r\n");
            response.append("Access-Control-Expose-Headers: range, content-range, content-length, accept-ranges\r\n");
            response.append("Connection: close\r\n");
            if (size >= 0) {
                response.append("Content-Length: ").append(size).append("\r\n");
                if (contentRange != null) {
                    response.append("Content-Range: ").append(contentRange).append("\r\n");
                }
            }
            response.append("\r\n");
            output.write(response.toString().getBytes(StandardCharsets.US_ASCII));
            output.flush();

            if ("GET".equals(requestParts[0])) {
                try (InputStream audio = body.byteStream()) {
                    io.github.huleixin.tingyu.playback.AudioCacheStore.Sink cacheSink=null;
                    try {
                        long start=0,total=size;
                        if(contentRange!=null){java.util.regex.Matcher m=java.util.regex.Pattern.compile("bytes ([0-9]+)-([0-9]+)/([0-9]+)").matcher(contentRange);if(m.matches()){start=Long.parseLong(m.group(1));total=Long.parseLong(m.group(3));}else total=-1;}
                        if(upstream.header("Content-Encoding", "identity").equals("identity"))cacheSink=io.github.huleixin.tingyu.playback.AudioCacheStore.get(context).open(target,start,total,contentType,upstream.header("ETag","")+upstream.header("Last-Modified",""));
                        byte[] buffer = new byte[64 * 1024];int read;
                        long remaining = lxSource ? io.github.huleixin.tingyu.lx.LxLimits.maxStreamBytes() : Long.MAX_VALUE;
                        boolean first=true;
                        while ((read = audio.read(buffer)) != -1) {
                            if(first&&lxAction!=null&&read>0){
                                first=false;
                                io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lx-media-first-byte",
                                    new com.getcapacitor.JSObject().put("task",lxAction).put("ms",(System.nanoTime()-openedNs)/1_000_000L));
                            }
                            if (read > remaining) throw new IOException("Custom audio exceeds stream size limit");
                            remaining -= read;
                            if (cacheSink != null) cacheSink.write(buffer, 0, read);
                            output.write(buffer, 0, read);
                        }
                    }finally{if(cacheSink!=null)cacheSink.close();}
                }
            }
            output.flush();
        } catch(IOException error){
            if(lxAction!=null)io.github.huleixin.tingyu.playback.PlaybackDiagnostics.note("lx-media-io",
                new com.getcapacitor.JSObject().put("task",lxAction).put("type",error.getClass().getSimpleName()));
            throw error;
        } finally {
            if (lxSource) io.github.huleixin.tingyu.lx.LxLimits.endStream();
        }
    }

    private static boolean isLxAudioResponse(int code, String contentType) {
        if (code != 200 && code != 206) return false;
        String mime = contentType.split(";", 2)[0].trim().toLowerCase(Locale.ROOT);
        return mime.startsWith("audio/") || mime.startsWith("video/")
            || mime.equals("application/ogg") || mime.equals("application/octet-stream");
    }

    private interface StreamSupplier {
        InputStream open() throws IOException;
    }

    private void writeResponse(
        BufferedOutputStream output,
        String[] requestParts,
        Map<String, String> headers,
        long size,
        String mime,
        StreamSupplier supplier
    ) throws IOException {
        // 空文件喂给 <audio> 只会换来一句莫名的 MEDIA_ELEMENT_ERROR: Format error；
        // 这里直接 404 并把原因写进日志，下次一眼就能看出是"文件是空的"。
        if (size <= 0) {
            Log.w(TAG, "audio source is empty or unreadable (size=" + size + ")");
            writeStatus(output, 404, "Empty Audio");
            return;
        }
        long start = 0;
        long end = size > 0 ? size - 1 : -1;
        String range = headers.get("range");
        boolean partial = false;
        if (range != null && range.startsWith("bytes=")) {
            String[] parts = range.substring(6).split("-", -1);
            try {
                if (parts.length != 2 || parts[0].isEmpty() && parts[1].isEmpty()) throw new NumberFormatException();
                if (parts[0].isEmpty()) start = Math.max(0,size-Long.parseLong(parts[1]));
                else {
                    start = Long.parseLong(parts[0]);
                    if (!parts[1].isEmpty()) end = Long.parseLong(parts[1]);
                }
                if (size > 0) end = Math.min(end, size - 1);
                partial = true;
            } catch (NumberFormatException ignored) {
                start = size;
            }
        }

        if (start<0||start>=size||end<start) {
            String response="HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */"+size
                +"\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
            output.write(response.getBytes(StandardCharsets.US_ASCII));
            output.flush();
            return;
        }
        long contentLength = end - start + 1;
        StringBuilder response = new StringBuilder();
        response.append(partial ? "HTTP/1.1 206 Partial Content\r\n" : "HTTP/1.1 200 OK\r\n");
        response.append("Content-Type: ").append(mime).append("\r\n");
        response.append("Accept-Ranges: bytes\r\n");
        response.append("Cache-Control: no-store\r\n");
        response.append("Access-Control-Allow-Origin: *\r\n");
        // crossOrigin="anonymous" 的 <audio> 会带 CORS 语义，把 Range 相关头暴露出来，
        // 拖进度条（发 Range、读 Content-Range）才不会在 CORS 检查上被拦。
        response.append("Access-Control-Allow-Headers: range, content-range, content-length\r\n");
        response.append("Access-Control-Expose-Headers: range, content-range, content-length, accept-ranges\r\n");
        response.append("Connection: close\r\n");
        if (size > 0) {
            response.append("Content-Length: ").append(contentLength).append("\r\n");
            if (partial) {
                response.append("Content-Range: bytes ")
                    .append(start).append('-').append(end).append('/').append(size).append("\r\n");
            }
        }
        response.append("\r\n");
        output.write(response.toString().getBytes(StandardCharsets.US_ASCII));

        // HEAD 只回头部：<audio> 在真正下载前会先探一次，那时不能把整首歌读一遍。
        if ("GET".equals(requestParts[0])) {
            try (InputStream audio = supplier.open()) {
                if (audio != null) {
                    skipFully(audio, start);
                    byte[] buffer = new byte[64 * 1024];
                    long remaining = contentLength;
                    while (remaining > 0) {
                        int read = audio.read(buffer,0,(int)Math.min(buffer.length,remaining));
                        if (read<0) break;
                        output.write(buffer,0,read);
                        remaining-=read;
                    }
                }
            }
        }
        output.flush();
    }

    /**
     * InputStream.skip 不保证一次跳够（它爱跳多少跳多少），文件流上偶尔也会短跳。
     * 之前直接一个 skip 了事，短跳时从错误的位置开始发 —— 解码器读到的就是一段
     * 被错位的数据，表现正是「MEDIA_ELEMENT_ERROR: Format error」这类莫名失败。
     */
    private static void skipFully(InputStream audio, long bytes) throws IOException {
        long remaining = bytes;
        while (remaining > 0) {
            long skipped = audio.skip(remaining);
            if (skipped <= 0) {
                // skip 返回 0 只能靠读来推进（可能已经到头）。
                if (audio.read() == -1) return;
                skipped = 1;
            }
            remaining -= skipped;
        }
    }

    /** 路径是不是设备上常见的音频扩展名（文件系统兜底扫描与 file- 路由共用）。 */
    static boolean isAudioFileName(String fileName) {
        String lower = fileName == null ? "" : fileName.toLowerCase();
        return lower.endsWith(".mp3") || lower.endsWith(".flac") || lower.endsWith(".wav")
            || lower.endsWith(".m4a") || lower.endsWith(".aac") || lower.endsWith(".ogg")
            || lower.endsWith(".opus") || lower.endsWith(".ape") || lower.endsWith(".wma");
    }

    static String guessMimeType(String fileName) {
        String lower = fileName == null ? "" : fileName.toLowerCase();
        if (lower.endsWith(".flac")) return "audio/flac";
        if (lower.endsWith(".m4a") || lower.endsWith(".mp4")) return "audio/mp4";
        if (lower.endsWith(".wav")) return "audio/wav";
        if (lower.endsWith(".ogg") || lower.endsWith(".oga")) return "audio/ogg";
        if (lower.endsWith(".opus")) return "audio/opus";
        if (lower.endsWith(".aac")) return "audio/aac";
        if (lower.endsWith(".ape")) return "audio/ape";
        if (lower.endsWith(".wma")) return "audio/x-ms-wma";
        return "audio/mpeg";
    }

    private static String readLine(InputStream input) throws IOException {
        StringBuilder line = new StringBuilder();
        int value;
        while ((value = input.read()) != -1) {
            if (value == '\n') break;
            if (value != '\r') line.append((char) value);
        }
        return value == -1 && line.length() == 0 ? null : line.toString();
    }

    /**
     * 错误响应也一定要带 CORS 头。
     *
     * <audio> 带 crossOrigin="anonymous"，响应缺 Access-Control-Allow-Origin 时，
     * 浏览器把「CORS 被拒」和「文件不存在 / 空文件」报成一模一样的东西：
     * networkState=3、mediaErrorCode=4（MEDIA_ERR_SRC_NOT_SUPPORTED）——
     * 也就是那句毫无特征的 MEDIA_ELEMENT_ERROR: Format error。
     * 带上 ACAO 之后，上层用 fetch 探一次就能读到真实的 404/502，不用再猜。
     */
    private static void writeLxError(OutputStream output, int upstreamStatus) throws IOException {
        String response = "HTTP/1.1 502 Upstream Error\r\nContent-Length: 0\r\n"
            + "Access-Control-Allow-Origin: *\r\nAccess-Control-Expose-Headers: X-Tingyu-Upstream-Status\r\n"
            + "X-Tingyu-Upstream-Status: " + upstreamStatus + "\r\nConnection: close\r\n\r\n";
        output.write(response.getBytes(StandardCharsets.US_ASCII)); output.flush();
    }

    /**
     * 非洛雪源的「上游错误」也带上真实上游状态码：Media3 的
     * InvalidResponseCodeException 会保留响应头，引擎侧把它读出来写进 player-error，
     * 诊断包从此能区分「上游 403（地址/鉴权问题）」与「上游 5xx（服务端问题）」。
     */
    private static void writeUpstreamError(OutputStream output, int upstreamStatus) throws IOException {
        String response = "HTTP/1.1 502 Upstream Error\r\nContent-Length: 0\r\n"
            + "Access-Control-Allow-Origin: *\r\nAccess-Control-Expose-Headers: X-Tingyu-Upstream-Status\r\n"
            + "X-Tingyu-Upstream-Status: " + upstreamStatus + "\r\nConnection: close\r\n\r\n";
        output.write(response.getBytes(StandardCharsets.US_ASCII)); output.flush();
    }

    private static void writeStatus(OutputStream output, int status, String message) throws IOException {
        String response = "HTTP/1.1 " + status + " " + message + "\r\n"
            + "Content-Type: text/plain\r\n"
            + "Content-Length: 0\r\n"
            + "Access-Control-Allow-Origin: *\r\n"
            + "Access-Control-Allow-Headers: range, content-range, content-length\r\n"
            + "Access-Control-Expose-Headers: range, content-range, content-length, accept-ranges\r\n"
            + "Connection: close\r\n\r\n";
        output.write(response.getBytes(StandardCharsets.US_ASCII));
        output.flush();
    }
}
