package io.github.huleixin.tingyu;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

// android/app/src/main/java/io/github/huleixin/tingyu/LocalScanFilterEngine.java
// Pure scan configuration, hierarchical folder matching, system-audio classification, and filter rules.
final class LocalScanFilterEngine {
    static final long DEFAULT_MIN_DURATION_MS = 30_000L;
    static final long LEGACY_MIN_DURATION_MS = 20_000L;
    static final String SCOPE_ALL = "all";
    static final String SCOPE_FOLDERS = "folders";
    static final String EXTERNAL_STORAGE_AUTHORITY = "com.android.externalstorage.documents";

    static final String REASON_EXCLUDED = "excluded";
    static final String REASON_SCOPE = "scope";
    static final String REASON_SYSTEM_AUDIO = "system_audio";
    static final String REASON_DURATION = "duration";
    static final String REASON_SIZE = "size";

    private LocalScanFilterEngine() {}

    static final class FolderSpec {
        final String id;
        final String uri;
        final String authority;
        final String treeDocumentId;
        final String volumeKey;
        final List<String> segments;
        final String relativePath;
        final String displayName;

        FolderSpec(
            String id,
            String uri,
            String authority,
            String treeDocumentId,
            String volumeKey,
            List<String> segments,
            String relativePath,
            String displayName
        ) {
            this.id = id == null ? "" : id;
            this.uri = uri == null ? "" : uri;
            this.authority = authority == null ? "" : authority;
            this.treeDocumentId = treeDocumentId == null ? "" : treeDocumentId;
            this.volumeKey = normalizeVolumeKey(volumeKey);
            this.segments = segments == null ? Collections.emptyList() : Collections.unmodifiableList(new ArrayList<>(segments));
            this.relativePath = relativePath == null ? "" : relativePath;
            this.displayName = displayName == null ? "" : displayName;
        }

        boolean hasVolumeSegments() {
            return !volumeKey.isEmpty();
        }
    }

    static final class ScanConfig {
        final long minDurationMs;
        final long minSizeBytes;
        final String scopeMode;
        final List<FolderSpec> includeFolders;
        final List<FolderSpec> excludeFolders;
        final boolean ignoreSystemAudio;
        final boolean legacyMode;

        ScanConfig(
            long minDurationMs,
            long minSizeBytes,
            String scopeMode,
            List<FolderSpec> includeFolders,
            List<FolderSpec> excludeFolders,
            boolean ignoreSystemAudio,
            boolean legacyMode
        ) {
            this.minDurationMs = Math.max(0L, minDurationMs);
            this.minSizeBytes = Math.max(0L, minSizeBytes);
            this.scopeMode = SCOPE_FOLDERS.equals(scopeMode) ? SCOPE_FOLDERS : SCOPE_ALL;
            this.includeFolders = includeFolders == null ? Collections.emptyList() : Collections.unmodifiableList(new ArrayList<>(includeFolders));
            this.excludeFolders = excludeFolders == null ? Collections.emptyList() : Collections.unmodifiableList(new ArrayList<>(excludeFolders));
            this.ignoreSystemAudio = ignoreSystemAudio;
            this.legacyMode = legacyMode;
        }

        static ScanConfig defaults() {
            return new ScanConfig(
                DEFAULT_MIN_DURATION_MS,
                0L,
                SCOPE_ALL,
                Collections.emptyList(),
                Collections.emptyList(),
                true,
                false
            );
        }

        /** 解析 JS 传入的扫描配置 JSON；异常或缺失字段时回退到安全默认值。 */
        static ScanConfig fromJson(JSONObject json) {
            if (json == null) return defaults();
            long minDurationMs = json.optLong("minDurationMs", DEFAULT_MIN_DURATION_MS);
            if (minDurationMs < 0L) minDurationMs = 0L;
            long minSizeBytes = json.optLong("minSizeBytes", 0L);
            if (minSizeBytes < 0L) minSizeBytes = 0L;
            String scopeMode = SCOPE_FOLDERS.equals(json.optString("scopeMode", SCOPE_ALL))
                ? SCOPE_FOLDERS : SCOPE_ALL;
            boolean ignoreSystemAudio = json.optBoolean("ignoreSystemAudio", true);
            boolean legacyMode = json.optBoolean("legacyMode", false);
            List<FolderSpec> include = parseFolderList(json.optJSONArray("includeFolders"));
            List<FolderSpec> exclude = parseFolderList(json.optJSONArray("excludeFolders"));
            return new ScanConfig(minDurationMs, minSizeBytes, scopeMode, include, exclude, ignoreSystemAudio, legacyMode);
        }
    }

    static final class CandidateTrack {
        final String volumeKey;
        final List<String> dirSegments;
        final String absolutePath;
        final String authority;
        final String documentId;
        final boolean fromExplicitIncludeFolder;
        /** <= 0 表示时长未知，不得按 0 秒静默过滤。 */
        final long durationMs;
        /** < 0 表示文件大小未知，不得按 0 字节过滤。 */
        final long fileSizeBytes;
        final boolean isRingtone;
        final boolean isNotification;
        final boolean isAlarm;
        final boolean hasIsMusicFlag;
        final boolean isMusic;
        final boolean isPodcast;
        final boolean isAudiobook;

        CandidateTrack(
            String volumeKey,
            List<String> dirSegments,
            String absolutePath,
            String authority,
            String documentId,
            boolean fromExplicitIncludeFolder,
            long durationMs,
            long fileSizeBytes,
            boolean isRingtone,
            boolean isNotification,
            boolean isAlarm,
            boolean hasIsMusicFlag,
            boolean isMusic,
            boolean isPodcast,
            boolean isAudiobook
        ) {
            this.volumeKey = normalizeVolumeKey(volumeKey);
            this.dirSegments = dirSegments == null ? Collections.emptyList() : Collections.unmodifiableList(new ArrayList<>(dirSegments));
            this.absolutePath = absolutePath == null ? "" : absolutePath;
            this.authority = authority == null ? "" : authority;
            this.documentId = documentId == null ? "" : documentId;
            this.fromExplicitIncludeFolder = fromExplicitIncludeFolder;
            this.durationMs = durationMs;
            this.fileSizeBytes = fileSizeBytes;
            this.isRingtone = isRingtone;
            this.isNotification = isNotification;
            this.isAlarm = isAlarm;
            this.hasIsMusicFlag = hasIsMusicFlag;
            this.isMusic = isMusic;
            this.isPodcast = isPodcast;
            this.isAudiobook = isAudiobook;
        }
    }

    static final class FilterOutcome {
        final boolean passed;
        final Set<String> reasons;
        final boolean unknownDuration;
        final boolean unknownSize;

        FilterOutcome(boolean passed, Set<String> reasons, boolean unknownDuration, boolean unknownSize) {
            this.passed = passed;
            this.reasons = Collections.unmodifiableSet(new LinkedHashSet<>(reasons));
            this.unknownDuration = unknownDuration;
            this.unknownSize = unknownSize;
        }
    }

    static List<FolderSpec> parseFolderList(JSONArray array) {
        if (array == null) return Collections.emptyList();
        List<FolderSpec> list = new ArrayList<>();
        for (int i = 0; i < array.length(); i++) {
            JSONObject obj = array.optJSONObject(i);
            if (obj == null) continue;
            String authority = obj.optString("authority", "");
            String treeDocId = obj.optString("treeDocumentId", "");
            String volumeKey = obj.optString("volumeKey", "");
            String relativePath = obj.optString("relativePath", "");
            if ((volumeKey.isEmpty() || relativePath.isEmpty()) && !treeDocId.isEmpty()) {
                FolderSpec parsed = fromTreeDocument(
                    obj.optString("id", ""),
                    obj.optString("uri", ""),
                    authority,
                    treeDocId,
                    obj.optString("displayName", "")
                );
                if (volumeKey.isEmpty()) volumeKey = parsed.volumeKey;
                if (relativePath.isEmpty()) relativePath = parsed.relativePath;
            }
            List<String> segments = normalizeSegments(relativePath);
            list.add(new FolderSpec(
                obj.optString("id", ""),
                obj.optString("uri", ""),
                authority,
                treeDocId,
                volumeKey,
                segments,
                String.join("/", segments),
                obj.optString("displayName", "")
            ));
        }
        return list;
    }

    /** 将 MediaStore / SAF 的卷标识归一为统一 volumeKey（如 external_primary -> primary）。 */
    static String normalizeVolumeKey(String volume) {
        if (volume == null) return "";
        String trimmed = volume.trim().toLowerCase(Locale.ROOT);
        if (trimmed.isEmpty()) return "";
        if ("external_primary".equals(trimmed) || "primary".equals(trimmed) || "external".equals(trimmed)) {
            return "primary";
        }
        return trimmed;
    }

    /** 按目录层级拆分为规范段，去除首尾斜杠、空段与单点段，拒绝路径穿越段。 */
    static List<String> normalizeSegments(String path) {
        if (path == null || path.isEmpty()) return Collections.emptyList();
        String normalized = path.replace('\\', '/');
        String[] parts = normalized.split("/");
        List<String> out = new ArrayList<>();
        for (String part : parts) {
            String trimmed = part.trim();
            if (trimmed.isEmpty() || ".".equals(trimmed)) continue;
            if ("..".equals(trimmed)) {
                if (!out.isEmpty()) out.remove(out.size() - 1);
                continue;
            }
            out.add(trimmed);
        }
        return out;
    }

    /** 从 SAF treeDocumentId 解析卷与相对路径（适用于 ExternalStorageProvider 与常见存储卷）。 */
    static FolderSpec fromTreeDocument(
        String id,
        String uri,
        String authority,
        String treeDocumentId,
        String displayName
    ) {
        String safeDocId = treeDocumentId == null ? "" : treeDocumentId;
        String safeAuthority = authority == null ? "" : authority;
        String volumeKey = "";
        String relativePath = "";
        int colon = safeDocId.indexOf(':');
        if (EXTERNAL_STORAGE_AUTHORITY.equals(safeAuthority) && colon >= 0) {
            volumeKey = normalizeVolumeKey(safeDocId.substring(0, colon));
            relativePath = safeDocId.substring(colon + 1);
        } else if (colon >= 0) {
            String candidateVol = safeDocId.substring(0, colon);
            if ("primary".equalsIgnoreCase(candidateVol) || candidateVol.matches("(?i)[0-9a-f]{4}-[0-9a-f]{4}")) {
                volumeKey = normalizeVolumeKey(candidateVol);
                relativePath = safeDocId.substring(colon + 1);
            }
        }
        List<String> segments = normalizeSegments(relativePath);
        String joined = String.join("/", segments);
        String resolvedName = (displayName != null && !displayName.trim().isEmpty())
            ? displayName.trim()
            : (segments.isEmpty() ? (volumeKey.isEmpty() ? "存储目录" : volumeKey) : segments.get(segments.size() - 1));
        return new FolderSpec(
            id,
            uri,
            safeAuthority,
            safeDocId,
            volumeKey,
            segments,
            joined,
            resolvedName
        );
    }

    /** 将旧版绝对路径或 MediaStore 相对路径解析为 volumeKey + 目录层级段。 */
    static VolumePath resolveMediaStoreLocation(
        String location,
        String volumeName,
        boolean isRelative,
        String primaryStorageRoot
    ) {
        if (isRelative) {
            String vol = normalizeVolumeKey(volumeName);
            if (vol.isEmpty()) vol = "primary";
            return new VolumePath(vol, normalizeSegments(location), "");
        }
        if (location == null || location.isEmpty()) {
            return new VolumePath("", Collections.emptyList(), "");
        }
        String norm = location.replace('\\', '/');
        int lastSlash = norm.lastIndexOf('/');
        String dirPart = lastSlash > 0 ? norm.substring(0, lastSlash) : "";
        String primaryNorm = primaryStorageRoot == null ? "" : primaryStorageRoot.replace('\\', '/').replaceAll("/+$", "");
        if (!primaryNorm.isEmpty() && (dirPart.equals(primaryNorm) || dirPart.startsWith(primaryNorm + "/"))) {
            String rel = dirPart.length() == primaryNorm.length() ? "" : dirPart.substring(primaryNorm.length() + 1);
            return new VolumePath("primary", normalizeSegments(rel), dirPart);
        }
        if (dirPart.startsWith("/storage/emulated/0")) {
            String rel = dirPart.length() > "/storage/emulated/0".length()
                ? dirPart.substring("/storage/emulated/0".length())
                : "";
            return new VolumePath("primary", normalizeSegments(rel), dirPart);
        }
        if (dirPart.startsWith("/storage/")) {
            String rest = dirPart.substring("/storage/".length());
            int slash = rest.indexOf('/');
            String vol = slash >= 0 ? rest.substring(0, slash) : rest;
            String rel = slash >= 0 ? rest.substring(slash + 1) : "";
            return new VolumePath(normalizeVolumeKey(vol), normalizeSegments(rel), dirPart);
        }
        return new VolumePath("", normalizeSegments(dirPart), dirPart);
    }

    static final class VolumePath {
        final String volumeKey;
        final List<String> segments;
        final String absoluteDir;

        VolumePath(String volumeKey, List<String> segments, String absoluteDir) {
            this.volumeKey = volumeKey;
            this.segments = segments;
            this.absoluteDir = absoluteDir;
        }
    }

    /** 判断 target 是否等于 folder 或为其子目录（严格按目录段匹配，避免 Record 误伤 Recordings）。 */
    static boolean isSameOrDescendant(
        FolderSpec folder,
        String targetVolumeKey,
        List<String> targetSegments,
        String targetAuthority,
        String targetDocId
    ) {
        if (folder == null) return false;
        if (folder.hasVolumeSegments() && targetVolumeKey != null && !targetVolumeKey.isEmpty()) {
            if (!folder.volumeKey.equals(normalizeVolumeKey(targetVolumeKey))) return false;
            if (targetSegments == null || targetSegments.size() < folder.segments.size()) return false;
            for (int i = 0; i < folder.segments.size(); i++) {
                if (!folder.segments.get(i).equalsIgnoreCase(targetSegments.get(i))) {
                    return false;
                }
            }
            return true;
        }
        if (!folder.authority.isEmpty() && !folder.treeDocumentId.isEmpty()
            && folder.authority.equals(targetAuthority) && targetDocId != null && !targetDocId.isEmpty()) {
            if (targetDocId.equals(folder.treeDocumentId)) return true;
            String prefix = folder.treeDocumentId.endsWith("/") ? folder.treeDocumentId : folder.treeDocumentId + "/";
            return targetDocId.startsWith(prefix);
        }
        return false;
    }

    static boolean matchesAnyFolder(
        List<FolderSpec> folders,
        String targetVolumeKey,
        List<String> targetSegments,
        String targetAuthority,
        String targetDocId
    ) {
        if (folders == null || folders.isEmpty()) return false;
        for (FolderSpec folder : folders) {
            if (isSameOrDescendant(folder, targetVolumeKey, targetSegments, targetAuthority, targetDocId)) {
                return true;
            }
        }
        return false;
    }

    /** 剔除被更高层祖先目录覆盖的重复指定扫描目录，防止父子目录同时存在时重复扫描。 */
    static List<FolderSpec> collapseRedundantIncludeFolders(List<FolderSpec> folders) {
        if (folders == null || folders.size() <= 1) return folders == null ? Collections.emptyList() : folders;
        List<FolderSpec> result = new ArrayList<>();
        for (int i = 0; i < folders.size(); i++) {
            FolderSpec candidate = folders.get(i);
            boolean coveredByAncestor = false;
            for (int j = 0; j < folders.size(); j++) {
                if (i == j) continue;
                FolderSpec other = folders.get(j);
                boolean sameOrDescendant = isSameOrDescendant(
                    other, candidate.volumeKey, candidate.segments, candidate.authority, candidate.treeDocumentId
                );
                if (!sameOrDescendant) continue;
                boolean strictlyShorter = other.segments.size() < candidate.segments.size()
                    || (!other.treeDocumentId.isEmpty() && other.treeDocumentId.length() < candidate.treeDocumentId.length());
                boolean identicalEarlier = other.segments.size() == candidate.segments.size()
                    && other.treeDocumentId.equals(candidate.treeDocumentId)
                    && j < i;
                if (strictlyShorter || identicalEarlier) {
                    coveredByAncestor = true;
                    break;
                }
            }
            if (!coveredByAncestor) {
                result.add(candidate);
            }
        }
        return result;
    }

    /**
     * 仅根据可靠的系统音频目录层级判断系统音效目录，不按文件名关键词判断，
     * 也不一刀切排除录音、下载或第三方音乐软件目录。
     */
    static boolean isSystemAudioDirectory(List<String> segments, String absPath) {
        if (absPath != null && !absPath.isEmpty()) {
            String norm = absPath.replace('\\', '/').toLowerCase(Locale.ROOT);
            if (norm.startsWith("/system/") || norm.startsWith("/product/")
                || norm.startsWith("/vendor/") || norm.startsWith("/apex/")) {
                return true;
            }
        }
        if (segments == null || segments.isEmpty()) return false;
        String first = segments.get(0).toLowerCase(Locale.ROOT);
        if ("ringtones".equals(first) || "notifications".equals(first) || "alarms".equals(first)) {
            return true;
        }
        if (segments.size() >= 3
            && "media".equalsIgnoreCase(segments.get(0))
            && "audio".equalsIgnoreCase(segments.get(1))) {
            String third = segments.get(2).toLowerCase(Locale.ROOT);
            return "ringtones".equals(third)
                || "notifications".equals(third)
                || "alarms".equals(third)
                || "ui".equals(third);
        }
        return false;
    }

    /**
     * 统一评估单条音频候选是否通过扫描规则。
     * 返回单个 outcome，保证同一音频命中多条规则时也只统计为一次过滤。
     */
    static FilterOutcome evaluateTrack(ScanConfig config, CandidateTrack track) {
        Set<String> reasons = new LinkedHashSet<>();

        // 1. 排除目录优先级最高
        if (matchesAnyFolder(config.excludeFolders, track.volumeKey, track.dirSegments, track.authority, track.documentId)) {
            reasons.add(REASON_EXCLUDED);
        }

        // 2. 扫描范围（指定文件夹模式下必须属于任一已选目录或其子目录）
        if (SCOPE_FOLDERS.equals(config.scopeMode)) {
            boolean inInclude = track.fromExplicitIncludeFolder
                || matchesAnyFolder(config.includeFolders, track.volumeKey, track.dirSegments, track.authority, track.documentId);
            if (!inInclude) {
                reasons.add(REASON_SCOPE);
            }
        }

        // 3. 系统音频过滤（仅依据 MediaStore 分类字段与可靠系统目录，绝不匹配文件名）
        if (config.ignoreSystemAudio) {
            boolean systemClassified = track.isRingtone || track.isNotification || track.isAlarm
                || isSystemAudioDirectory(track.dirSegments, track.absolutePath);
            boolean nonMusicInAllMode = !track.fromExplicitIncludeFolder
                && track.hasIsMusicFlag
                && !track.isMusic
                && !track.isPodcast
                && !track.isAudiobook;
            if (systemClassified || nonMusicInAllMode) {
                reasons.add(REASON_SYSTEM_AUDIO);
            }
        }

        // 4. 时长过滤（未知时长 <= 0 不得当作 0 秒静默过滤）
        boolean unknownDuration = track.durationMs <= 0L;
        if (config.minDurationMs > 0L && !unknownDuration && track.durationMs < config.minDurationMs) {
            reasons.add(REASON_DURATION);
        }

        // 5. 文件大小过滤（未知大小 < 0 不得当作 0 字节过滤）
        boolean unknownSize = track.fileSizeBytes < 0L;
        if (config.minSizeBytes > 0L && !unknownSize && track.fileSizeBytes < config.minSizeBytes) {
            reasons.add(REASON_SIZE);
        }

        return new FilterOutcome(reasons.isEmpty(), reasons, unknownDuration, unknownSize);
    }

    /** 构造同一文件去重键（同一存储卷 + 规范目录 + 文件名），防止多入口重复导入同一音频。 */
    static String canonicalFileDedupeKey(String volumeKey, List<String> dirSegments, String fileName) {
        String vol = normalizeVolumeKey(volumeKey);
        String name = fileName == null ? "" : fileName.trim().toLowerCase(Locale.ROOT);
        if (vol.isEmpty() || name.isEmpty()) return "";
        StringBuilder sb = new StringBuilder(vol).append(':');
        if (dirSegments != null) {
            for (String seg : dirSegments) {
                if (seg != null && !seg.isEmpty()) {
                    sb.append(seg.toLowerCase(Locale.ROOT)).append('/');
                }
            }
        }
        sb.append(name);
        return sb.toString();
    }
}
