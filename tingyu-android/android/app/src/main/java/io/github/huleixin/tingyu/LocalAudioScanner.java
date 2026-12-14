package io.github.huleixin.tingyu;

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Context;
import android.content.Intent;
import android.content.UriPermission;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.provider.OpenableColumns;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;

// android/app/src/main/java/io/github/huleixin/tingyu/LocalAudioScanner.java
// Executes MediaStore and SAF directory audio scans under LocalScanFilterEngine rules.
final class LocalAudioScanner {
    private static final String EXTERNAL_STORAGE_AUTHORITY = "com.android.externalstorage.documents";
    private static final int SAF_MAX_DEPTH = 16;
    private static final int FALLBACK_SCAN_MAX_DEPTH = 8;
    private static final int FALLBACK_SCAN_MAX_FILES = 20_000;

    interface ProgressListener {
        void onProgress(String phase, int discoveredCount, int processedCount, int totalCount, String currentFolder);
    }

    private static final class MediaStoreMeta {
        final String id;
        final String title;
        final String artist;
        final String album;
        final long durationMs;
        final long fileSizeBytes;
        final String mimeType;
        final int trackNumber;
        final int discNumber;
        final long dateModifiedMs;
        final boolean isRingtone;
        final boolean isNotification;
        final boolean isAlarm;
        final boolean hasIsMusicFlag;
        final boolean isMusic;
        final boolean isPodcast;
        final boolean isAudiobook;

        MediaStoreMeta(
            String id,
            String title,
            String artist,
            String album,
            long durationMs,
            long fileSizeBytes,
            String mimeType,
            int trackNumber,
            int discNumber,
            long dateModifiedMs,
            boolean isRingtone,
            boolean isNotification,
            boolean isAlarm,
            boolean hasIsMusicFlag,
            boolean isMusic,
            boolean isPodcast,
            boolean isAudiobook
        ) {
            this.id = id;
            this.title = title;
            this.artist = artist;
            this.album = album;
            this.durationMs = durationMs;
            this.fileSizeBytes = fileSizeBytes;
            this.mimeType = mimeType;
            this.trackNumber = trackNumber;
            this.discNumber = discNumber;
            this.dateModifiedMs = dateModifiedMs;
            this.isRingtone = isRingtone;
            this.isNotification = isNotification;
            this.isAlarm = isAlarm;
            this.hasIsMusicFlag = hasIsMusicFlag;
            this.isMusic = isMusic;
            this.isPodcast = isPodcast;
            this.isAudiobook = isAudiobook;
        }
    }

    private static final class ScanStats {
        int discoveredCount = 0;
        int passedCount = 0;
        int filteredCount = 0;
        int inaccessibleCount = 0;
        int unknownDurationCount = 0;
        int unknownSizeCount = 0;
        int durationFilteredCount = 0;
        int sizeFilteredCount = 0;
        int excludedFolderCount = 0;
        int systemAudioCount = 0;
        int scopeFilteredCount = 0;

        void recordFilterOutcome(LocalScanFilterEngine.FilterOutcome outcome) {
            if (outcome.unknownDuration) unknownDurationCount += 1;
            if (outcome.unknownSize) unknownSizeCount += 1;
            if (outcome.passed) {
                passedCount += 1;
                return;
            }
            // 同一音频被多条规则同时命中时只累加一次 filteredCount。
            filteredCount += 1;
            if (outcome.reasons.contains(LocalScanFilterEngine.REASON_EXCLUDED)) excludedFolderCount += 1;
            if (outcome.reasons.contains(LocalScanFilterEngine.REASON_SCOPE)) scopeFilteredCount += 1;
            if (outcome.reasons.contains(LocalScanFilterEngine.REASON_SYSTEM_AUDIO)) systemAudioCount += 1;
            if (outcome.reasons.contains(LocalScanFilterEngine.REASON_DURATION)) durationFilteredCount += 1;
            if (outcome.reasons.contains(LocalScanFilterEngine.REASON_SIZE)) sizeFilteredCount += 1;
        }

        JSObject toJson() {
            JSObject obj = new JSObject();
            obj.put("discoveredCount", discoveredCount);
            obj.put("passedCount", passedCount);
            obj.put("filteredCount", filteredCount);
            obj.put("inaccessibleCount", inaccessibleCount);
            obj.put("unknownDurationCount", unknownDurationCount);
            obj.put("unknownSizeCount", unknownSizeCount);
            obj.put("durationFilteredCount", durationFilteredCount);
            obj.put("sizeFilteredCount", sizeFilteredCount);
            obj.put("excludedFolderCount", excludedFolderCount);
            obj.put("systemAudioCount", systemAudioCount);
            obj.put("scopeFilteredCount", scopeFilteredCount);
            return obj;
        }
    }

    private LocalAudioScanner() {}

    static boolean hasMediaAudioPermission(Context context) {
        String perm = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
            ? Manifest.permission.READ_MEDIA_AUDIO
            : Manifest.permission.READ_EXTERNAL_STORAGE;
        return ContextCompat.checkSelfPermission(context, perm) == PackageManager.PERMISSION_GRANTED;
    }

    /** 持久化目录读授权并解析可靠的目录身份、可读路径与状态。 */
    static JSObject describePickedDirectory(Context context, Uri treeUri, int grantFlags) {
        ContentResolver resolver = context.getContentResolver();
        boolean persisted = false;
        try {
            int takeFlags = grantFlags & Intent.FLAG_GRANT_READ_URI_PERMISSION;
            if (takeFlags == 0) takeFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION;
            resolver.takePersistableUriPermission(treeUri, takeFlags);
            persisted = isPersistedReadGranted(resolver, treeUri);
        } catch (Exception ignored) {
            persisted = isPersistedReadGranted(resolver, treeUri);
        }

        String authority = treeUri.getAuthority() == null ? "" : treeUri.getAuthority();
        String rootId = DocumentsContract.getTreeDocumentId(treeUri);
        Uri rootDocUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, rootId);
        String queriedName = queryDisplayName(resolver, rootDocUri);
        LocalScanFilterEngine.FolderSpec spec = LocalScanFilterEngine.fromTreeDocument(
            buildFolderId(authority, rootId, treeUri.toString()),
            treeUri.toString(),
            authority,
            rootId,
            queriedName
        );
        String status = verifyDocumentDirectoryStatus(resolver, treeUri, rootId, persisted);
        String readablePath = formatReadablePath(spec);

        JSObject out = new JSObject();
        out.put("cancelled", false);
        out.put("id", spec.id);
        out.put("uri", spec.uri);
        out.put("authority", spec.authority);
        out.put("treeDocumentId", spec.treeDocumentId);
        out.put("volumeKey", spec.volumeKey);
        out.put("relativePath", spec.relativePath);
        out.put("displayName", spec.displayName);
        out.put("readablePath", readablePath);
        out.put("persisted", persisted);
        out.put("status", status);
        return out;
    }

    /** 批量巡检已保存目录的持久授权与实际可访问状态，目录失效或移除不抛异常。 */
    static JSArray inspectDirectories(Context context, JSONArray folders) {
        JSArray results = new JSArray();
        if (folders == null) return results;
        ContentResolver resolver = context.getContentResolver();
        for (int i = 0; i < folders.length(); i++) {
            JSONObject item = folders.optJSONObject(i);
            if (item == null) continue;
            String id = item.optString("id", "");
            String uriStr = item.optString("uri", "");
            String treeDocId = item.optString("treeDocumentId", "");
            String status = "inaccessible";
            boolean persisted = false;
            if (!uriStr.isEmpty()) {
                try {
                    Uri treeUri = Uri.parse(uriStr);
                    persisted = isPersistedReadGranted(resolver, treeUri);
                    String docId = treeDocId.isEmpty() ? DocumentsContract.getTreeDocumentId(treeUri) : treeDocId;
                    status = verifyDocumentDirectoryStatus(resolver, treeUri, docId, persisted);
                } catch (Exception ignored) {
                    status = "inaccessible";
                }
            }
            JSObject entry = new JSObject();
            entry.put("id", id);
            entry.put("uri", uriStr);
            entry.put("persisted", persisted);
            entry.put("status", status);
            results.put(entry);
        }
        return results;
    }

    static JSObject executeScan(
        Context context,
        LocalScanFilterEngine.ScanConfig config,
        int port,
        AtomicBoolean cancelled,
        ProgressListener progressListener
    ) {
        ScanStats stats = new ScanStats();
        JSArray tracks = new JSArray();
        JSArray folderStatuses = new JSArray();
        Set<String> seenDedupeKeys = new HashSet<>();
        Set<String> seenIds = new HashSet<>();

        emitProgress(progressListener, "preparing", 0, 0, 0, "");

        if (LocalScanFilterEngine.SCOPE_FOLDERS.equals(config.scopeMode)) {
            if (config.includeFolders.isEmpty()) {
                JSObject emptyResult = new JSObject();
                emptyResult.put("tracks", tracks);
                emptyResult.put("emptyIncludeFolders", true);
                emptyResult.put("needsAllFilesAccess", false);
                emptyResult.put("allFilesAccess", LocalAudioAccess.hasAllFilesAccess());
                emptyResult.put("stats", stats.toJson());
                emptyResult.put("folderStatuses", folderStatuses);
                return emptyResult;
            }
            scanIncludeFolders(
                context,
                config,
                port,
                cancelled,
                progressListener,
                stats,
                tracks,
                folderStatuses,
                seenDedupeKeys,
                seenIds
            );
            if (cancelled.get()) {
                return cancelledResult(stats);
            }
            JSObject result = new JSObject();
            result.put("tracks", tracks);
            result.put("emptyIncludeFolders", false);
            result.put("needsAllFilesAccess", false);
            result.put("allFilesAccess", LocalAudioAccess.hasAllFilesAccess());
            result.put("stats", stats.toJson());
            result.put("folderStatuses", folderStatuses);
            return result;
        }

        // 全部可访问音频模式：优先 MediaStore；仅当媒体库一条原始记录都没有且已授权所有文件访问时走文件系统兜底。
        int rawMediaCount = scanAllMediaStore(
            context,
            config,
            port,
            cancelled,
            progressListener,
            stats,
            tracks,
            seenDedupeKeys,
            seenIds
        );
        if (cancelled.get()) {
            return cancelledResult(stats);
        }
        boolean allFiles = LocalAudioAccess.hasAllFilesAccess();
        if (rawMediaCount == 0 && allFiles) {
            scanFileSystemFallback(
                context,
                config,
                port,
                cancelled,
                progressListener,
                stats,
                tracks,
                seenDedupeKeys,
                seenIds
            );
            if (cancelled.get()) {
                return cancelledResult(stats);
            }
        }
        JSObject result = new JSObject();
        result.put("tracks", tracks);
        result.put("emptyIncludeFolders", false);
        result.put("needsAllFilesAccess", rawMediaCount == 0 && !allFiles);
        result.put("allFilesAccess", allFiles);
        result.put("stats", stats.toJson());
        result.put("folderStatuses", folderStatuses);
        return result;
    }

    private static JSObject cancelledResult(ScanStats stats) {
        JSObject obj = new JSObject();
        obj.put("cancelled", true);
        obj.put("tracks", new JSArray());
        obj.put("stats", stats.toJson());
        return obj;
    }

    private static void scanIncludeFolders(
        Context context,
        LocalScanFilterEngine.ScanConfig config,
        int port,
        AtomicBoolean cancelled,
        ProgressListener progressListener,
        ScanStats stats,
        JSArray tracks,
        JSArray folderStatuses,
        Set<String> seenDedupeKeys,
        Set<String> seenIds
    ) {
        ContentResolver resolver = context.getContentResolver();
        Map<String, MediaStoreMeta> mediaIndex = Collections.emptyMap();
        if (hasMediaAudioPermission(context)) {
            emitProgress(progressListener, "querying", 0, 0, 0, "");
            mediaIndex = buildMediaStoreLookup(context);
        }

        // 先检测所有已选目录的状态，再按去重折叠后的根集合递归扫描，避免父子目录重复导入。
        Map<String, String> statusById = new HashMap<>();
        for (LocalScanFilterEngine.FolderSpec folder : config.includeFolders) {
            String status = "inaccessible";
            try {
                Uri treeUri = Uri.parse(folder.uri);
                boolean persisted = isPersistedReadGranted(resolver, treeUri);
                String docId = folder.treeDocumentId.isEmpty()
                    ? DocumentsContract.getTreeDocumentId(treeUri)
                    : folder.treeDocumentId;
                status = verifyDocumentDirectoryStatus(resolver, treeUri, docId, persisted);
            } catch (Exception ignored) {
                status = "inaccessible";
            }
            statusById.put(folder.id, status);
            JSObject fs = new JSObject();
            fs.put("id", folder.id);
            fs.put("status", status);
            folderStatuses.put(fs);
        }

        List<LocalScanFilterEngine.FolderSpec> accessibleRoots = new ArrayList<>();
        for (LocalScanFilterEngine.FolderSpec folder : config.includeFolders) {
            if ("accessible".equals(statusById.get(folder.id))) {
                accessibleRoots.add(folder);
            } else {
                stats.inaccessibleCount += 1;
            }
        }
        List<LocalScanFilterEngine.FolderSpec> collapsed = LocalScanFilterEngine.collapseRedundantIncludeFolders(accessibleRoots);

        for (LocalScanFilterEngine.FolderSpec folder : collapsed) {
            if (cancelled.get()) return;
            if (LocalScanFilterEngine.matchesAnyFolder(
                config.excludeFolders,
                folder.volumeKey,
                folder.segments,
                folder.authority,
                folder.treeDocumentId
            )) {
                continue;
            }
            try {
                Uri treeUri = Uri.parse(folder.uri);
                String rootDocId = folder.treeDocumentId.isEmpty()
                    ? DocumentsContract.getTreeDocumentId(treeUri)
                    : folder.treeDocumentId;
                Set<String> visitedDirs = new HashSet<>();
                traverseSafDirectory(
                    context,
                    resolver,
                    config,
                    mediaIndex,
                    treeUri,
                    folder.authority,
                    folder.volumeKey,
                    rootDocId,
                    folder.segments,
                    formatFolderDisplay(folder),
                    0,
                    visitedDirs,
                    port,
                    cancelled,
                    progressListener,
                    stats,
                    tracks,
                    seenDedupeKeys,
                    seenIds
                );
            } catch (Exception ignored) {
                stats.inaccessibleCount += 1;
            }
        }
    }

    private static void traverseSafDirectory(
        Context context,
        ContentResolver resolver,
        LocalScanFilterEngine.ScanConfig config,
        Map<String, MediaStoreMeta> mediaIndex,
        Uri treeUri,
        String authority,
        String volumeKey,
        String dirDocId,
        List<String> dirSegments,
        String displayFolderPath,
        int depth,
        Set<String> visitedDirs,
        int port,
        AtomicBoolean cancelled,
        ProgressListener progressListener,
        ScanStats stats,
        JSArray tracks,
        Set<String> seenDedupeKeys,
        Set<String> seenIds
    ) {
        if (cancelled.get() || depth > SAF_MAX_DEPTH) return;
        if (!visitedDirs.add(dirDocId)) return;
        if (LocalScanFilterEngine.matchesAnyFolder(
            config.excludeFolders, volumeKey, dirSegments, authority, dirDocId
        )) {
            return;
        }
        emitProgress(progressListener, "scanning_folders", stats.discoveredCount, stats.discoveredCount, 0, displayFolderPath);

        Uri childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, dirDocId);
        String[] projection = new String[]{
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE,
            DocumentsContract.Document.COLUMN_LAST_MODIFIED
        };
        try (Cursor cursor = resolver.query(childrenUri, projection, null, null, null)) {
            if (cursor == null) {
                stats.inaccessibleCount += 1;
                return;
            }
            int idCol = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID);
            int nameCol = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME);
            int mimeCol = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_MIME_TYPE);
            int sizeCol = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_SIZE);
            int modifiedCol = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED);
            if (idCol < 0) return;

            while (cursor.moveToNext()) {
                if (cancelled.get()) return;
                String childDocId = cursor.getString(idCol);
                String name = nameCol < 0 ? null : cursor.getString(nameCol);
                String mimeType = mimeCol < 0 ? null : cursor.getString(mimeCol);
                if (childDocId == null || name == null || name.startsWith(".")) continue;

                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mimeType)) {
                    List<String> childSegments = new ArrayList<>(dirSegments);
                    childSegments.add(name);
                    String nextDisplay = displayFolderPath.isEmpty() ? name : (displayFolderPath + "/" + name);
                    traverseSafDirectory(
                        context,
                        resolver,
                        config,
                        mediaIndex,
                        treeUri,
                        authority,
                        volumeKey,
                        childDocId,
                        childSegments,
                        nextDisplay,
                        depth + 1,
                        visitedDirs,
                        port,
                        cancelled,
                        progressListener,
                        stats,
                        tracks,
                        seenDedupeKeys,
                        seenIds
                    );
                    continue;
                }

                if (!isAudioDocument(name, mimeType)) continue;
                String dedupeKey = LocalScanFilterEngine.canonicalFileDedupeKey(volumeKey, dirSegments, name);
                if (!dedupeKey.isEmpty() && !seenDedupeKeys.add(dedupeKey)) {
                    continue;
                }

                stats.discoveredCount += 1;
                long safSize = (sizeCol >= 0 && !cursor.isNull(sizeCol)) ? cursor.getLong(sizeCol) : -1L;
                long safModified = (modifiedCol >= 0 && !cursor.isNull(modifiedCol)) ? cursor.getLong(modifiedCol) : 0L;
                Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, childDocId);
                MediaStoreMeta meta = dedupeKey.isEmpty() ? null : mediaIndex.get(dedupeKey);

                long fileSizeBytes = safSize >= 0 ? safSize : (meta != null ? meta.fileSizeBytes : -1L);
                long durationMs = meta != null && meta.durationMs > 0 ? meta.durationMs : 0L;
                // 仅在必要且未提前被目录/系统/大小规则过滤时，按需用解码器读轻量时长，不整首读取文件。
                boolean preBlocked = LocalScanFilterEngine.matchesAnyFolder(
                    config.excludeFolders, volumeKey, dirSegments, authority, childDocId
                ) || (config.minSizeBytes > 0L && fileSizeBytes >= 0L && fileSizeBytes < config.minSizeBytes);
                if (!preBlocked && config.minDurationMs > 0L && durationMs <= 0L) {
                    durationMs = probeDurationViaRetriever(context, docUri, null);
                }

                LocalScanFilterEngine.CandidateTrack candidate = new LocalScanFilterEngine.CandidateTrack(
                    volumeKey,
                    dirSegments,
                    "",
                    authority,
                    childDocId,
                    true,
                    durationMs,
                    fileSizeBytes,
                    meta != null && meta.isRingtone,
                    meta != null && meta.isNotification,
                    meta != null && meta.isAlarm,
                    meta != null && meta.hasIsMusicFlag,
                    meta == null || meta.isMusic,
                    meta != null && meta.isPodcast,
                    meta != null && meta.isAudiobook
                );
                LocalScanFilterEngine.FilterOutcome outcome = LocalScanFilterEngine.evaluateTrack(config, candidate);
                stats.recordFilterOutcome(outcome);
                if (!outcome.passed) continue;

                String trackId = meta != null ? meta.id : LocalAudioAccess.encodeSafUri(docUri);
                if (!seenIds.add(trackId)) continue;

                JSObject track = new JSObject();
                track.put("id", trackId);
                track.put("sourceUri", docUri.toString());
                String exactSourcePath = EXTERNAL_STORAGE_AUTHORITY.equals(authority) && childDocId != null && childDocId.contains(":")
                    ? childDocId
                    : volumeKey + ":" + (dirSegments.isEmpty() ? "" : String.join("/", dirSegments) + "/") + name;
                track.put("sourcePath", exactSourcePath);
                track.put("source", meta != null ? "media" : "saf");
                track.put("folderPath", displayFolderPath);
                track.put("location", String.join("/", dirSegments));
                track.put("fileName", name);
                track.put("title", meta != null ? meta.title : null);
                track.put("artist", meta != null ? meta.artist : null);
                track.put("album", meta != null ? meta.album : null);
                track.put("duration", durationMs > 0 ? durationMs : 0L);
                track.put("fileSize", fileSizeBytes >= 0 ? fileSizeBytes : 0L);
                track.put("mimeType", (mimeType != null && !mimeType.isEmpty())
                    ? mimeType
                    : (meta != null && meta.mimeType != null ? meta.mimeType : LocalAudioServer.guessMimeType(name)));
                if (meta != null && meta.trackNumber > 0) track.put("trackNumber", meta.trackNumber);
                if (meta != null && meta.discNumber > 0) track.put("discNumber", meta.discNumber);
                long dateModified = safModified > 0 ? safModified : (meta != null ? meta.dateModifiedMs : 0L);
                if (dateModified > 0) track.put("dateModified", dateModified);
                track.put("url", "http://127.0.0.1:" + port + "/audio/" + trackId);
                tracks.put(track);
                if (stats.discoveredCount % 40 == 0) {
                    emitProgress(progressListener, "filtering", stats.discoveredCount, stats.discoveredCount, 0, displayFolderPath);
                }
            }
        } catch (Exception ignored) {
            stats.inaccessibleCount += 1;
        }
    }

    private static int scanAllMediaStore(
        Context context,
        LocalScanFilterEngine.ScanConfig config,
        int port,
        AtomicBoolean cancelled,
        ProgressListener progressListener,
        ScanStats stats,
        JSArray tracks,
        Set<String> seenDedupeKeys,
        Set<String> seenIds
    ) {
        List<String> projection = buildMediaStoreProjection();
        int rawCount = 0;
        String primaryRoot = "";
        File extRoot = Environment.getExternalStorageDirectory();
        if (extRoot != null) primaryRoot = extRoot.getAbsolutePath();

        emitProgress(progressListener, "querying", 0, 0, 0, "");
        try (Cursor cursor = context.getContentResolver().query(
            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
            projection.toArray(new String[0]),
            null,
            null,
            MediaStore.Audio.Media.TITLE + " COLLATE NOCASE ASC"
        )) {
            if (cursor == null) return 0;
            int total = Math.max(0, cursor.getCount());
            int idCol = cursor.getColumnIndex(MediaStore.Audio.Media._ID);
            int nameCol = cursor.getColumnIndex(MediaStore.Audio.Media.DISPLAY_NAME);
            int titleCol = cursor.getColumnIndex(MediaStore.Audio.Media.TITLE);
            int artistCol = cursor.getColumnIndex(MediaStore.Audio.Media.ARTIST);
            int albumCol = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM);
            int durationCol = cursor.getColumnIndex(MediaStore.Audio.Media.DURATION);
            int sizeCol = cursor.getColumnIndex(MediaStore.Audio.Media.SIZE);
            int mimeCol = cursor.getColumnIndex(MediaStore.Audio.Media.MIME_TYPE);
            int trackCol = cursor.getColumnIndex(MediaStore.Audio.Media.TRACK);
            int modifiedCol = cursor.getColumnIndex(MediaStore.Audio.Media.DATE_MODIFIED);
            int locationCol = cursor.getColumnIndex(Build.VERSION.SDK_INT >= 29
                ? MediaStore.MediaColumns.RELATIVE_PATH : MediaStore.Audio.Media.DATA);
            int volumeCol = cursor.getColumnIndex(Build.VERSION.SDK_INT >= 29
                ? MediaStore.MediaColumns.VOLUME_NAME : MediaStore.Audio.Media.DATA);
            int discCol = Build.VERSION.SDK_INT >= 30 ? cursor.getColumnIndex(MediaStore.Audio.Media.DISC_NUMBER) : -1;
            int isMusicCol = cursor.getColumnIndex(MediaStore.Audio.Media.IS_MUSIC);
            int isRingtoneCol = cursor.getColumnIndex(MediaStore.Audio.Media.IS_RINGTONE);
            int isNotificationCol = cursor.getColumnIndex(MediaStore.Audio.Media.IS_NOTIFICATION);
            int isAlarmCol = cursor.getColumnIndex(MediaStore.Audio.Media.IS_ALARM);
            int isPodcastCol = cursor.getColumnIndex(MediaStore.Audio.Media.IS_PODCAST);
            int isAudiobookCol = Build.VERSION.SDK_INT >= 29 ? cursor.getColumnIndex(MediaStore.Audio.Media.IS_AUDIOBOOK) : -1;
            if (idCol < 0) return 0;

            int processed = 0;
            while (cursor.moveToNext()) {
                if (cancelled.get()) return rawCount;
                rawCount += 1;
                processed += 1;
                try {
                    long id = cursor.getLong(idCol);
                    String idStr = String.valueOf(id);
                    String fileName = nameCol < 0 ? null : cursor.getString(nameCol);
                    String location = locationCol < 0 ? null : cursor.getString(locationCol);
                    String volume = volumeCol < 0 || cursor.isNull(volumeCol) ? "" : cursor.getString(volumeCol);
                    LocalScanFilterEngine.VolumePath vp = LocalScanFilterEngine.resolveMediaStoreLocation(
                        location,
                        volume,
                        Build.VERSION.SDK_INT >= 29,
                        primaryRoot
                    );
                    String dedupeKey = LocalScanFilterEngine.canonicalFileDedupeKey(
                        vp.volumeKey,
                        vp.segments,
                        fileName != null ? fileName : idStr
                    );
                    if (!dedupeKey.isEmpty() && !seenDedupeKeys.add(dedupeKey)) {
                        continue;
                    }
                    stats.discoveredCount += 1;

                    long duration = (durationCol >= 0 && !cursor.isNull(durationCol)) ? cursor.getLong(durationCol) : 0L;
                    long fileSize = (sizeCol >= 0 && !cursor.isNull(sizeCol)) ? cursor.getLong(sizeCol) : -1L;
                    boolean isRingtone = isRingtoneCol >= 0 && !cursor.isNull(isRingtoneCol) && cursor.getInt(isRingtoneCol) != 0;
                    boolean isNotification = isNotificationCol >= 0 && !cursor.isNull(isNotificationCol) && cursor.getInt(isNotificationCol) != 0;
                    boolean isAlarm = isAlarmCol >= 0 && !cursor.isNull(isAlarmCol) && cursor.getInt(isAlarmCol) != 0;
                    boolean hasIsMusic = isMusicCol >= 0 && !cursor.isNull(isMusicCol);
                    boolean isMusic = !hasIsMusic || cursor.getInt(isMusicCol) != 0;
                    boolean isPodcast = isPodcastCol >= 0 && !cursor.isNull(isPodcastCol) && cursor.getInt(isPodcastCol) != 0;
                    boolean isAudiobook = isAudiobookCol >= 0 && !cursor.isNull(isAudiobookCol) && cursor.getInt(isAudiobookCol) != 0;

                    if (duration <= 0L && config.minDurationMs > 0L) {
                        boolean alreadyBlocked = LocalScanFilterEngine.matchesAnyFolder(
                            config.excludeFolders, vp.volumeKey, vp.segments, "", ""
                        ) || (config.ignoreSystemAudio && (isRingtone || isNotification || isAlarm
                            || LocalScanFilterEngine.isSystemAudioDirectory(vp.segments, vp.absoluteDir)
                            || (hasIsMusic && !isMusic && !isPodcast && !isAudiobook)))
                            || (config.minSizeBytes > 0L && fileSize >= 0L && fileSize < config.minSizeBytes);
                        if (!alreadyBlocked) {
                            Uri itemUri = ContentUris.withAppendedId(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, id);
                            duration = probeDurationViaRetriever(context, itemUri, null);
                        }
                    }

                    LocalScanFilterEngine.CandidateTrack candidate = new LocalScanFilterEngine.CandidateTrack(
                        vp.volumeKey,
                        vp.segments,
                        vp.absoluteDir,
                        "",
                        "",
                        false,
                        duration,
                        fileSize,
                        isRingtone,
                        isNotification,
                        isAlarm,
                        hasIsMusic,
                        isMusic,
                        isPodcast,
                        isAudiobook
                    );
                    LocalScanFilterEngine.FilterOutcome outcome = LocalScanFilterEngine.evaluateTrack(config, candidate);
                    stats.recordFilterOutcome(outcome);
                    if (!outcome.passed) continue;
                    if (!seenIds.add(idStr)) continue;

                    JSObject track = new JSObject();
                    track.put("id", idStr);
                    track.put("sourceUri", Uri.withAppendedPath(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, idStr).toString());
                    String exactLocation = location == null ? "" : location.replace('\\', '/');
                    while (exactLocation.endsWith("/")) exactLocation = exactLocation.substring(0, exactLocation.length() - 1);
                    String exactSourcePath = exactLocation.isEmpty()
                        ? vp.volumeKey + ":" + fileName
                        : (Build.VERSION.SDK_INT >= 29
                            ? vp.volumeKey + ":" + exactLocation + "/" + fileName
                            : exactLocation + "/" + fileName);
                    track.put("sourcePath", exactSourcePath);
                    track.put("source", "media");
                    track.put("folderPath", NativeAudioFolders.mediaFolder(location, volume, Build.VERSION.SDK_INT >= 29));
                    track.put("location", location);
                    track.put("fileName", fileName);
                    track.put("title", titleCol < 0 ? null : cursor.getString(titleCol));
                    track.put("artist", artistCol < 0 ? null : cursor.getString(artistCol));
                    track.put("album", albumCol < 0 ? null : cursor.getString(albumCol));
                    track.put("duration", duration > 0 ? duration : 0L);
                    track.put("fileSize", fileSize >= 0 ? fileSize : 0L);
                    track.put("mimeType", mimeCol < 0 ? null : cursor.getString(mimeCol));
                    if (trackCol >= 0 && !cursor.isNull(trackCol)) {
                        int packed = cursor.getInt(trackCol);
                        if (packed > 0) {
                            track.put("trackNumber", packed % 1000);
                            if (packed / 1000 > 0) track.put("discNumber", packed / 1000);
                        }
                    }
                    if (discCol >= 0 && !cursor.isNull(discCol)) track.put("discNumber", cursor.getInt(discCol));
                    if (modifiedCol >= 0 && !cursor.isNull(modifiedCol)) {
                        track.put("dateModified", cursor.getLong(modifiedCol) * 1000L);
                    }
                    track.put("url", "http://127.0.0.1:" + port + "/audio/" + idStr);
                    tracks.put(track);
                } catch (Exception ignored) {
                    stats.inaccessibleCount += 1;
                }
                if (processed % 60 == 0 || processed == total) {
                    emitProgress(progressListener, "filtering", stats.discoveredCount, processed, total, "");
                }
            }
        } catch (Exception ignored) {
            stats.inaccessibleCount += 1;
        }
        return rawCount;
    }

    private static void scanFileSystemFallback(
        Context context,
        LocalScanFilterEngine.ScanConfig config,
        int port,
        AtomicBoolean cancelled,
        ProgressListener progressListener,
        ScanStats stats,
        JSArray tracks,
        Set<String> seenDedupeKeys,
        Set<String> seenIds
    ) {
        File root = Environment.getExternalStorageDirectory();
        if (root == null || !root.isDirectory()) return;
        String[] standardDirs = {"Music", "Download", "Documents", "Podcasts", "Audiobooks", "Recorder", "netease", "kgmusic", "qqmusic"};
        int[] budget = {FALLBACK_SCAN_MAX_FILES};
        String rootAbs = root.getAbsolutePath();
        for (String name : standardDirs) {
            if (cancelled.get() || budget[0] <= 0) return;
            File dir = new File(root, name);
            if (!dir.isDirectory()) continue;
            List<String> dirSegs = new ArrayList<>();
            dirSegs.add(name);
            collectAudioFiles(
                dir,
                0,
                dirSegs,
                rootAbs,
                config,
                port,
                budget,
                cancelled,
                progressListener,
                stats,
                tracks,
                seenDedupeKeys,
                seenIds
            );
        }
    }

    private static void collectAudioFiles(
        File dir,
        int depth,
        List<String> dirSegments,
        String primaryRootAbs,
        LocalScanFilterEngine.ScanConfig config,
        int port,
        int[] budget,
        AtomicBoolean cancelled,
        ProgressListener progressListener,
        ScanStats stats,
        JSArray tracks,
        Set<String> seenDedupeKeys,
        Set<String> seenIds
    ) {
        if (cancelled.get() || dir == null || depth > FALLBACK_SCAN_MAX_DEPTH || budget[0] <= 0) return;
        if (LocalScanFilterEngine.matchesAnyFolder(config.excludeFolders, "primary", dirSegments, "", "")) {
            return;
        }
        File[] children;
        try {
            children = dir.listFiles();
        } catch (Exception error) {
            stats.inaccessibleCount += 1;
            return;
        }
        if (children == null) return;
        for (File child : children) {
            if (cancelled.get() || budget[0] <= 0) return;
            String name = child.getName();
            if (name.startsWith(".")) continue;
            if (child.isDirectory()) {
                List<String> nextSegs = new ArrayList<>(dirSegments);
                nextSegs.add(name);
                collectAudioFiles(
                    child, depth + 1, nextSegs, primaryRootAbs, config, port, budget,
                    cancelled, progressListener, stats, tracks, seenDedupeKeys, seenIds
                );
                continue;
            }
            if (!LocalAudioServer.isAudioFileName(name)) continue;
            String dedupeKey = LocalScanFilterEngine.canonicalFileDedupeKey("primary", dirSegments, name);
            if (!dedupeKey.isEmpty() && !seenDedupeKeys.add(dedupeKey)) continue;

            stats.discoveredCount += 1;
            long size = child.length();
            String absPath = child.getAbsolutePath();
            long durationMs = 0L;
            boolean preBlocked = (config.minSizeBytes > 0L && size < config.minSizeBytes)
                || (config.ignoreSystemAudio && LocalScanFilterEngine.isSystemAudioDirectory(dirSegments, absPath));
            if (!preBlocked && config.minDurationMs > 0L) {
                durationMs = probeDurationViaRetriever(null, null, absPath);
            }

            LocalScanFilterEngine.CandidateTrack candidate = new LocalScanFilterEngine.CandidateTrack(
                "primary",
                dirSegments,
                absPath,
                "",
                "",
                false,
                durationMs,
                size,
                false,
                false,
                false,
                false,
                true,
                false,
                false
            );
            LocalScanFilterEngine.FilterOutcome outcome = LocalScanFilterEngine.evaluateTrack(config, candidate);
            stats.recordFilterOutcome(outcome);
            if (!outcome.passed) continue;

            try {
                String trackId = LocalAudioAccess.FILE_PREFIX + LocalAudioAccess.encodePath(absPath);
                if (!seenIds.add(trackId)) continue;
                JSObject track = new JSObject();
                track.put("id", trackId);
                track.put("source", "file");
                track.put("sourceUri", Uri.fromFile(child).toString());
                track.put("sourcePath", child.getAbsolutePath());
                track.put("fileName", name);
                track.put("folderPath", dir.getAbsolutePath());
                track.put("location", String.join("/", dirSegments));
                track.put("duration", durationMs);
                track.put("fileSize", size);
                track.put("mimeType", LocalAudioServer.guessMimeType(name));
                track.put("dateModified", child.lastModified());
                track.put("url", "http://127.0.0.1:" + port + "/audio/" + trackId);
                tracks.put(track);
                budget[0] -= 1;
                if (stats.discoveredCount % 40 == 0) {
                    emitProgress(progressListener, "scanning_folders", stats.discoveredCount, stats.discoveredCount, 0, dir.getName());
                }
            } catch (Exception ignored) {
                stats.inaccessibleCount += 1;
            }
        }
    }

    private static Map<String, MediaStoreMeta> buildMediaStoreLookup(Context context) {
        Map<String, MediaStoreMeta> map = new HashMap<>();
        List<String> projection = buildMediaStoreProjection();
        String primaryRoot = "";
        File extRoot = Environment.getExternalStorageDirectory();
        if (extRoot != null) primaryRoot = extRoot.getAbsolutePath();

        try (Cursor cursor = context.getContentResolver().query(
            MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
            projection.toArray(new String[0]),
            null,
            null,
            null
        )) {
            if (cursor == null) return map;
            int idCol = cursor.getColumnIndex(MediaStore.Audio.Media._ID);
            int nameCol = cursor.getColumnIndex(MediaStore.Audio.Media.DISPLAY_NAME);
            int titleCol = cursor.getColumnIndex(MediaStore.Audio.Media.TITLE);
            int artistCol = cursor.getColumnIndex(MediaStore.Audio.Media.ARTIST);
            int albumCol = cursor.getColumnIndex(MediaStore.Audio.Media.ALBUM);
            int durationCol = cursor.getColumnIndex(MediaStore.Audio.Media.DURATION);
            int sizeCol = cursor.getColumnIndex(MediaStore.Audio.Media.SIZE);
            int mimeCol = cursor.getColumnIndex(MediaStore.Audio.Media.MIME_TYPE);
            int trackCol = cursor.getColumnIndex(MediaStore.Audio.Media.TRACK);
            int modifiedCol = cursor.getColumnIndex(MediaStore.Audio.Media.DATE_MODIFIED);
            int locationCol = cursor.getColumnIndex(Build.VERSION.SDK_INT >= 29
                ? MediaStore.MediaColumns.RELATIVE_PATH : MediaStore.Audio.Media.DATA);
            int volumeCol = cursor.getColumnIndex(Build.VERSION.SDK_INT >= 29
                ? MediaStore.MediaColumns.VOLUME_NAME : MediaStore.Audio.Media.DATA);
            int discCol = Build.VERSION.SDK_INT >= 30 ? cursor.getColumnIndex(MediaStore.Audio.Media.DISC_NUMBER) : -1;
            int isMusicCol = cursor.getColumnIndex(MediaStore.Audio.Media.IS_MUSIC);
            int isRingtoneCol = cursor.getColumnIndex(MediaStore.Audio.Media.IS_RINGTONE);
            int isNotificationCol = cursor.getColumnIndex(MediaStore.Audio.Media.IS_NOTIFICATION);
            int isAlarmCol = cursor.getColumnIndex(MediaStore.Audio.Media.IS_ALARM);
            int isPodcastCol = cursor.getColumnIndex(MediaStore.Audio.Media.IS_PODCAST);
            int isAudiobookCol = Build.VERSION.SDK_INT >= 29 ? cursor.getColumnIndex(MediaStore.Audio.Media.IS_AUDIOBOOK) : -1;
            if (idCol < 0 || nameCol < 0) return map;

            while (cursor.moveToNext()) {
                String fileName = cursor.getString(nameCol);
                if (fileName == null || fileName.isEmpty()) continue;
                String location = locationCol < 0 ? null : cursor.getString(locationCol);
                String volume = volumeCol < 0 || cursor.isNull(volumeCol) ? "" : cursor.getString(volumeCol);
                LocalScanFilterEngine.VolumePath vp = LocalScanFilterEngine.resolveMediaStoreLocation(
                    location, volume, Build.VERSION.SDK_INT >= 29, primaryRoot
                );
                String key = LocalScanFilterEngine.canonicalFileDedupeKey(vp.volumeKey, vp.segments, fileName);
                if (key.isEmpty()) continue;

                int trackNumber = 0;
                int discNumber = 0;
                if (trackCol >= 0 && !cursor.isNull(trackCol)) {
                    int packed = cursor.getInt(trackCol);
                    if (packed > 0) {
                        trackNumber = packed % 1000;
                        if (packed / 1000 > 0) discNumber = packed / 1000;
                    }
                }
                if (discCol >= 0 && !cursor.isNull(discCol)) {
                    discNumber = cursor.getInt(discCol);
                }
                long dateModifiedMs = (modifiedCol >= 0 && !cursor.isNull(modifiedCol))
                    ? cursor.getLong(modifiedCol) * 1000L : 0L;
                boolean hasIsMusic = isMusicCol >= 0 && !cursor.isNull(isMusicCol);
                map.put(key, new MediaStoreMeta(
                    String.valueOf(cursor.getLong(idCol)),
                    titleCol < 0 ? null : cursor.getString(titleCol),
                    artistCol < 0 ? null : cursor.getString(artistCol),
                    albumCol < 0 ? null : cursor.getString(albumCol),
                    (durationCol >= 0 && !cursor.isNull(durationCol)) ? cursor.getLong(durationCol) : 0L,
                    (sizeCol >= 0 && !cursor.isNull(sizeCol)) ? cursor.getLong(sizeCol) : -1L,
                    mimeCol < 0 ? null : cursor.getString(mimeCol),
                    trackNumber,
                    discNumber,
                    dateModifiedMs,
                    isRingtoneCol >= 0 && !cursor.isNull(isRingtoneCol) && cursor.getInt(isRingtoneCol) != 0,
                    isNotificationCol >= 0 && !cursor.isNull(isNotificationCol) && cursor.getInt(isNotificationCol) != 0,
                    isAlarmCol >= 0 && !cursor.isNull(isAlarmCol) && cursor.getInt(isAlarmCol) != 0,
                    hasIsMusic,
                    !hasIsMusic || cursor.getInt(isMusicCol) != 0,
                    isPodcastCol >= 0 && !cursor.isNull(isPodcastCol) && cursor.getInt(isPodcastCol) != 0,
                    isAudiobookCol >= 0 && !cursor.isNull(isAudiobookCol) && cursor.getInt(isAudiobookCol) != 0
                ));
            }
        } catch (Exception ignored) {
        }
        return map;
    }

    private static List<String> buildMediaStoreProjection() {
        List<String> projection = new ArrayList<>();
        projection.add(MediaStore.Audio.Media._ID);
        projection.add(MediaStore.Audio.Media.DISPLAY_NAME);
        projection.add(MediaStore.Audio.Media.TITLE);
        projection.add(MediaStore.Audio.Media.ARTIST);
        projection.add(MediaStore.Audio.Media.ALBUM);
        projection.add(MediaStore.Audio.Media.DURATION);
        projection.add(MediaStore.Audio.Media.SIZE);
        projection.add(MediaStore.Audio.Media.MIME_TYPE);
        projection.add(MediaStore.Audio.Media.TRACK);
        projection.add(MediaStore.Audio.Media.DATE_MODIFIED);
        projection.add(MediaStore.Audio.Media.IS_MUSIC);
        projection.add(MediaStore.Audio.Media.IS_RINGTONE);
        projection.add(MediaStore.Audio.Media.IS_NOTIFICATION);
        projection.add(MediaStore.Audio.Media.IS_ALARM);
        projection.add(MediaStore.Audio.Media.IS_PODCAST);
        if (Build.VERSION.SDK_INT >= 29) {
            projection.add(MediaStore.MediaColumns.RELATIVE_PATH);
            projection.add(MediaStore.MediaColumns.VOLUME_NAME);
            projection.add(MediaStore.Audio.Media.IS_AUDIOBOOK);
        } else {
            projection.add(MediaStore.Audio.Media.DATA);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            projection.add(MediaStore.Audio.Media.DISC_NUMBER);
        }
        return projection;
    }

    /** 通过 MediaMetadataRetriever 轻量探测音频时长（仅在媒体库缺失时长且有必要时调用）。 */
    private static long probeDurationViaRetriever(Context context, Uri contentUri, String filePath) {
        MediaMetadataRetriever retriever = new MediaMetadataRetriever();
        try {
            if (contentUri != null && context != null) {
                retriever.setDataSource(context, contentUri);
            } else if (filePath != null && !filePath.isEmpty()) {
                retriever.setDataSource(filePath);
            } else {
                return 0L;
            }
            String value = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
            if (value == null || value.isEmpty()) return 0L;
            long parsed = Long.parseLong(value);
            return parsed > 0L ? parsed : 0L;
        } catch (Exception ignored) {
            return 0L;
        } finally {
            try {
                retriever.release();
            } catch (Exception ignored) {
            }
        }
    }

    private static boolean isPersistedReadGranted(ContentResolver resolver, Uri treeUri) {
        String target = treeUri.toString();
        for (UriPermission perm : resolver.getPersistedUriPermissions()) {
            if (perm.isReadPermission() && perm.getUri() != null && target.equals(perm.getUri().toString())) {
                return true;
            }
        }
        return false;
    }

    private static String verifyDocumentDirectoryStatus(
        ContentResolver resolver,
        Uri treeUri,
        String docId,
        boolean persisted
    ) {
        if (!persisted) return "permission_revoked";
        try {
            Uri docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId);
            try (Cursor cursor = resolver.query(
                docUri,
                new String[]{DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_MIME_TYPE},
                null,
                null,
                null
            )) {
                if (cursor == null || !cursor.moveToFirst()) return "missing";
                String mime = cursor.getString(1);
                if (!DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) return "missing";
                return "accessible";
            }
        } catch (SecurityException denied) {
            return "permission_revoked";
        } catch (IllegalArgumentException missing) {
            return "missing";
        } catch (Exception error) {
            return "inaccessible";
        }
    }

    private static String queryDisplayName(ContentResolver resolver, Uri uri) {
        try (Cursor cursor = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) return cursor.getString(0);
        } catch (Exception ignored) {
        }
        String last = uri.getLastPathSegment();
        return last == null ? null : last.substring(last.lastIndexOf('/') + 1);
    }

    private static String buildFolderId(String authority, String treeDocumentId, String uri) {
        if (!authority.isEmpty() && !treeDocumentId.isEmpty()) {
            return authority + "::" + treeDocumentId.toLowerCase(Locale.ROOT);
        }
        return uri;
    }

    private static String formatReadablePath(LocalScanFilterEngine.FolderSpec spec) {
        if (spec.volumeKey.isEmpty()) {
            return spec.displayName.isEmpty() ? spec.uri : spec.displayName;
        }
        String prefix = "primary".equals(spec.volumeKey)
            ? "内部存储"
            : "外部存储 (" + spec.volumeKey.toUpperCase(Locale.ROOT) + ")";
        return spec.relativePath.isEmpty() ? prefix : prefix + "/" + spec.relativePath;
    }

    private static String formatFolderDisplay(LocalScanFilterEngine.FolderSpec folder) {
        if (!folder.relativePath.isEmpty()) return folder.relativePath;
        return folder.displayName;
    }

    private static boolean isAudioDocument(String displayName, String mimeType) {
        if (mimeType != null && mimeType.startsWith("audio/")) return true;
        return LocalAudioServer.isAudioFileName(displayName);
    }

    private static void emitProgress(
        ProgressListener listener,
        String phase,
        int discoveredCount,
        int processedCount,
        int totalCount,
        String currentFolder
    ) {
        if (listener == null) return;
        listener.onProgress(phase, discoveredCount, processedCount, totalCount, currentFolder);
    }
}
