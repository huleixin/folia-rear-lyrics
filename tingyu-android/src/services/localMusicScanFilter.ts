// src/services/localMusicScanFilter.ts
// Local music scan settings model, safe normalization, hierarchical folder matching, and filter rules.

import type { LocalSong } from '../types';

export type LocalScanScopeMode = 'all' | 'folders';
export type LocalScanFolderStatus = 'accessible' | 'missing' | 'permission_lost' | 'inaccessible';
export type LocalScanFilterReason = 'excluded' | 'scope' | 'system_audio' | 'duration' | 'size';

export interface LocalScanFolderEntry {
  id: string;
  uri: string;
  authority?: string;
  treeDocumentId?: string;
  volumeKey: string;
  relativePath: string;
  displayName: string;
  readablePath: string;
  persisted: boolean;
  status: LocalScanFolderStatus;
  addedAt: number;
}

export interface LocalMusicScanSettings {
  version: number;
  /** Old users preserve legacy 20s scan behavior until opting into the new rule set. */
  legacyCompatibilityMode: boolean;
  newFilterRulesEnabled: boolean;
  /** null means unlimited; otherwise integer seconds. */
  minDurationSec: number | null;
  /** null means unlimited; otherwise integer kilobytes (1 KB = 1024 bytes). */
  minFileSizeKb: number | null;
  scopeMode: LocalScanScopeMode;
  includeFolders: LocalScanFolderEntry[];
  excludeFolders: LocalScanFolderEntry[];
  ignoreSystemAudio: boolean;
  needsRescan: boolean;
  lastScanAt: number | null;
  lastScanStats: LocalMusicScanStats | null;
}

export interface LocalMusicScanStats {
  discoveredCount: number;
  addedCount: number;
  existingCount: number;
  filteredCount: number;
  hiddenExistingCount: number;
  restoredCount: number;
  inaccessibleCount: number;
  libraryCount: number;
  unknownDurationCount: number;
  unknownSizeCount: number;
  durationFilteredCount: number;
  sizeFilteredCount: number;
  excludedFolderCount: number;
  systemAudioCount: number;
  scopeFilteredCount: number;
  completedAt: number;
}

export interface LocalMusicScanProgress {
  phase: 'preparing' | 'scanning_mediastore' | 'scanning_folders' | 'committing' | 'hydrating' | 'done';
  discoveredCount: number;
  processedCount: number;
  totalCount: number;
  currentFolder: string;
}

export interface NativeScanConfigPayload {
  minDurationMs: number;
  minSizeBytes: number;
  scopeMode: LocalScanScopeMode;
  ignoreSystemAudio: boolean;
  legacyMode: boolean;
  includeFolders: Array<{
    id: string;
    uri: string;
    authority?: string;
    treeDocumentId?: string;
    volumeKey: string;
    relativePath: string;
    displayName: string;
  }>;
  excludeFolders: Array<{
    id: string;
    uri: string;
    authority?: string;
    treeDocumentId?: string;
    volumeKey: string;
    relativePath: string;
    displayName: string;
  }>;
}

export interface FilterEvaluationCandidate {
  song: Pick<
    LocalSong,
    'id' | 'duration' | 'fileSize' | 'folderName' | 'fileName' | 'title' | 'importOrigin' | 'nativeAudioRef'
  >;
  volumeKey?: string;
  relativePath?: string;
  isSystemAudio?: boolean;
}

export interface FilterEvaluationResult {
  passed: boolean;
  reasons: LocalScanFilterReason[];
  unknownDuration: boolean;
  unknownSize: boolean;
}

export const LOCAL_SCAN_SETTINGS_VERSION = 1;
export const DEFAULT_MIN_DURATION_SEC = 30;
export const LEGACY_MIN_DURATION_SEC = 20;
export const DURATION_PRESET_SECONDS = [null, 15, 30, 60] as const;
export const SIZE_PRESET_KB = [null, 100, 500, 1024] as const;
export const MIN_CUSTOM_DURATION_SEC = 1;
export const MAX_CUSTOM_DURATION_SEC = 3600;
export const MIN_CUSTOM_SIZE_KB = 1;
export const MAX_CUSTOM_SIZE_KB = 1048576; // 1 GB in KB
export const KB_IN_BYTES = 1024;

export function createDefaultLocalMusicScanSettings(options?: {
  legacyUser?: boolean;
}): LocalMusicScanSettings {
  const legacy = options?.legacyUser === true;
  return {
    version: LOCAL_SCAN_SETTINGS_VERSION,
    legacyCompatibilityMode: legacy,
    newFilterRulesEnabled: !legacy,
    minDurationSec: legacy ? LEGACY_MIN_DURATION_SEC : DEFAULT_MIN_DURATION_SEC,
    minFileSizeKb: null,
    scopeMode: 'all',
    includeFolders: [],
    excludeFolders: [],
    ignoreSystemAudio: true,
    needsRescan: false,
    lastScanAt: null,
    lastScanStats: null,
  };
}

export function validateCustomDurationSec(raw: string | number): {
  valid: boolean;
  value: number | null;
  errorKey?: 'invalidInteger' | 'outOfRange';
} {
  const parsed = typeof raw === 'number' ? raw : parseStrictPositiveInt(raw);
  if (parsed === null) return { valid: false, value: null, errorKey: 'invalidInteger' };
  if (parsed < MIN_CUSTOM_DURATION_SEC || parsed > MAX_CUSTOM_DURATION_SEC) {
    return { valid: false, value: null, errorKey: 'outOfRange' };
  }
  return { valid: true, value: parsed };
}

export function validateCustomSizeKb(raw: string | number): {
  valid: boolean;
  value: number | null;
  errorKey?: 'invalidInteger' | 'outOfRange';
} {
  const parsed = typeof raw === 'number' ? raw : parseStrictPositiveInt(raw);
  if (parsed === null) return { valid: false, value: null, errorKey: 'invalidInteger' };
  if (parsed < MIN_CUSTOM_SIZE_KB || parsed > MAX_CUSTOM_SIZE_KB) {
    return { valid: false, value: null, errorKey: 'outOfRange' };
  }
  return { valid: true, value: parsed };
}

function parseStrictPositiveInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const num = Number(trimmed);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

export function normalizeVolumeKey(raw?: string | null): string {
  const value = (raw || '').trim().toLowerCase();
  if (!value || value === 'external' || value === 'external_primary') return 'primary';
  return value;
}

export function splitPathSegments(raw?: string | null): string[] {
  if (!raw) return [];
  const normalized = raw.replace(/\\/g, '/').trim();
  const stripped = normalized.replace(/^\/storage\/emulated\/\d+\/?/i, '').replace(/^\/storage\/[^/]+\/?/i, '');
  return stripped
    .split('/')
    .map(segment => segment.trim())
    .filter(Boolean);
}

/** Strict directory hierarchy check: Music/Record matches Music/Record/a but NEVER Music/Recordings. */
export function isSameOrDescendantDirectory(
  parentVolumeKey: string,
  parentRelativePath: string,
  candidateVolumeKey: string,
  candidateRelativePath: string
): boolean {
  const parentSegs = splitPathSegments(parentRelativePath);
  const candidateSegs = splitPathSegments(candidateRelativePath);
  const pVol = normalizeVolumeKey(parentVolumeKey);
  const cVol = normalizeVolumeKey(candidateVolumeKey);
  if (pVol && cVol && pVol !== cVol) return false;
  if (candidateSegs.length < parentSegs.length) return false;
  for (let i = 0; i < parentSegs.length; i += 1) {
    if (parentSegs[i].toLowerCase() !== candidateSegs[i].toLowerCase()) {
      return false;
    }
  }
  return true;
}

export function getFolderIdentityKey(folder: Pick<LocalScanFolderEntry, 'uri' | 'volumeKey' | 'relativePath' | 'treeDocumentId' | 'id'>): string {
  if (folder.volumeKey || folder.relativePath) {
    return `${normalizeVolumeKey(folder.volumeKey)}:${splitPathSegments(folder.relativePath).join('/').toLowerCase()}`;
  }
  return folder.treeDocumentId || folder.uri || folder.id;
}

export function sanitizeFolderEntry(raw: unknown): LocalScanFolderEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const uri = typeof record.uri === 'string' ? record.uri.trim() : '';
  const id = typeof record.id === 'string' && record.id.trim() ? record.id.trim() : uri;
  if (!id && !uri) return null;
  const volumeKey = normalizeVolumeKey(typeof record.volumeKey === 'string' ? record.volumeKey : 'primary');
  const relativePath = splitPathSegments(typeof record.relativePath === 'string' ? record.relativePath : '').join('/');
  const displayNameRaw = typeof record.displayName === 'string' ? record.displayName.trim() : '';
  const segments = splitPathSegments(relativePath);
  const displayName = displayNameRaw || segments[segments.length - 1] || id;
  const readablePath =
    typeof record.readablePath === 'string' && record.readablePath.trim()
      ? record.readablePath.trim()
      : (relativePath || displayName);
  const rawStatus = record.status;
  const status: LocalScanFolderStatus =
    rawStatus === 'accessible' || rawStatus === 'missing' || rawStatus === 'permission_lost' || rawStatus === 'inaccessible'
      ? rawStatus
      : 'accessible';
  return {
    id: id || `${volumeKey}:${relativePath}`,
    uri,
    authority: typeof record.authority === 'string' ? record.authority : undefined,
    treeDocumentId: typeof record.treeDocumentId === 'string' ? record.treeDocumentId : undefined,
    volumeKey,
    relativePath,
    displayName,
    readablePath,
    persisted: record.persisted !== false,
    status,
    addedAt: typeof record.addedAt === 'number' && Number.isFinite(record.addedAt) ? record.addedAt : Date.now(),
  };
}

export function deduplicateFolders(entries: LocalScanFolderEntry[]): LocalScanFolderEntry[] {
  const seen = new Set<string>();
  const result: LocalScanFolderEntry[] = [];
  for (const entry of entries) {
    const key = getFolderIdentityKey(entry);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(entry);
  }
  return result;
}

/** Add a folder cleanly without duplicates; returns conflict flags for UI feedback. */
export function addFolderEntry(
  existing: LocalScanFolderEntry[],
  candidate: LocalScanFolderEntry
): {
  folders: LocalScanFolderEntry[];
  added: boolean;
  updatedExisting: boolean;
  collapsedSubfolders: number;
  coveredByParent?: LocalScanFolderEntry;
} {
  const targetKey = getFolderIdentityKey(candidate);
  const duplicateIndex = existing.findIndex(item => getFolderIdentityKey(item) === targetKey || (candidate.uri && item.uri === candidate.uri));
  if (duplicateIndex >= 0) {
    const prev = existing[duplicateIndex];
    const next = existing.slice();
    next[duplicateIndex] = { ...prev, ...candidate, addedAt: prev.addedAt };
    return { folders: next, added: false, updatedExisting: true, collapsedSubfolders: 0 };
  }
  const coveringParent = existing.find(item =>
    item.volumeKey &&
    candidate.volumeKey &&
    isSameOrDescendantDirectory(item.volumeKey, item.relativePath, candidate.volumeKey, candidate.relativePath)
  );
  return {
    folders: [...existing, candidate],
    added: true,
    updatedExisting: false,
    collapsedSubfolders: 0,
    coveredByParent: coveringParent,
  };
}

export function normalizeLocalMusicScanSettings(
  raw: unknown,
  fallbackOptions?: { legacyUser?: boolean }
): LocalMusicScanSettings {
  const defaults = createDefaultLocalMusicScanSettings(fallbackOptions);
  if (!raw || typeof raw !== 'object') return defaults;
  const obj = raw as Record<string, unknown>;
  const legacyCompatibilityMode =
    typeof obj.legacyCompatibilityMode === 'boolean' ? obj.legacyCompatibilityMode : defaults.legacyCompatibilityMode;
  const newFilterRulesEnabled =
    typeof obj.newFilterRulesEnabled === 'boolean' ? obj.newFilterRulesEnabled : !legacyCompatibilityMode;

  let minDurationSec = defaults.minDurationSec;
  if (obj.minDurationSec === null) {
    minDurationSec = null;
  } else if (typeof obj.minDurationSec === 'number' && Number.isInteger(obj.minDurationSec) && obj.minDurationSec > 0) {
    minDurationSec = Math.min(MAX_CUSTOM_DURATION_SEC, obj.minDurationSec);
  }

  let minFileSizeKb = defaults.minFileSizeKb;
  if (obj.minFileSizeKb === null) {
    minFileSizeKb = null;
  } else if (typeof obj.minFileSizeKb === 'number' && Number.isInteger(obj.minFileSizeKb) && obj.minFileSizeKb > 0) {
    minFileSizeKb = Math.min(MAX_CUSTOM_SIZE_KB, obj.minFileSizeKb);
  }

  const scopeMode: LocalScanScopeMode = obj.scopeMode === 'folders' ? 'folders' : 'all';
  const includeFolders = deduplicateFolders(
    Array.isArray(obj.includeFolders)
      ? obj.includeFolders.map(sanitizeFolderEntry).filter((item): item is LocalScanFolderEntry => Boolean(item))
      : []
  );
  const excludeFolders = deduplicateFolders(
    Array.isArray(obj.excludeFolders)
      ? obj.excludeFolders.map(sanitizeFolderEntry).filter((item): item is LocalScanFolderEntry => Boolean(item))
      : []
  );

  const ignoreSystemAudio = typeof obj.ignoreSystemAudio === 'boolean' ? obj.ignoreSystemAudio : defaults.ignoreSystemAudio;
  const needsRescan = typeof obj.needsRescan === 'boolean' ? obj.needsRescan : false;
  const lastScanAt = typeof obj.lastScanAt === 'number' && Number.isFinite(obj.lastScanAt) ? obj.lastScanAt : null;
  const lastScanStats =
    obj.lastScanStats && typeof obj.lastScanStats === 'object'
      ? (obj.lastScanStats as LocalMusicScanStats)
      : null;

  return {
    version: LOCAL_SCAN_SETTINGS_VERSION,
    legacyCompatibilityMode,
    newFilterRulesEnabled,
    minDurationSec,
    minFileSizeKb,
    scopeMode,
    includeFolders,
    excludeFolders,
    ignoreSystemAudio,
    needsRescan,
    lastScanAt,
    lastScanStats,
  };
}

export function buildNativeScanConfig(settings: LocalMusicScanSettings): NativeScanConfigPayload {
  const effectiveDurationSec = settings.newFilterRulesEnabled
    ? settings.minDurationSec
    : LEGACY_MIN_DURATION_SEC;
  const effectiveSizeKb = settings.newFilterRulesEnabled ? settings.minFileSizeKb : null;
  return {
    minDurationMs: effectiveDurationSec ? effectiveDurationSec * 1000 : 0,
    minSizeBytes: effectiveSizeKb ? effectiveSizeKb * KB_IN_BYTES : 0,
    scopeMode: settings.newFilterRulesEnabled ? settings.scopeMode : 'all',
    ignoreSystemAudio: settings.newFilterRulesEnabled ? settings.ignoreSystemAudio : true,
    legacyMode: !settings.newFilterRulesEnabled,
    includeFolders: settings.includeFolders.map(folder => ({
      id: folder.id,
      uri: folder.uri,
      authority: folder.authority,
      treeDocumentId: folder.treeDocumentId,
      volumeKey: folder.volumeKey,
      relativePath: folder.relativePath,
      displayName: folder.displayName,
    })),
    excludeFolders: settings.excludeFolders.map(folder => ({
      id: folder.id,
      uri: folder.uri,
      authority: folder.authority,
      treeDocumentId: folder.treeDocumentId,
      volumeKey: folder.volumeKey,
      relativePath: folder.relativePath,
      displayName: folder.displayName,
    })),
  };
}

export function isManualLocalSong(song: Pick<LocalSong, 'id' | 'importOrigin'>): boolean {
  if (song.importOrigin === 'manual') return true;
  if (song.importOrigin === 'auto') return false;
  // Backward-compatible detection for existing manually imported songs before importOrigin existed.
  return song.id.startsWith('android-imported-') || song.id.startsWith('manual-');
}

export function isLocalSongVisibleInLibrary(song: Pick<LocalSong, 'id' | 'importOrigin' | 'scanHidden' | 'removedAt' | 'excludedFolderPaths'>): boolean {
  if (song.removedAt || song.excludedFolderPaths?.length) return false;
  if (isManualLocalSong(song)) return true;
  return song.scanHidden !== true;
}

export function filterVisibleLocalSongs<T extends Pick<LocalSong, 'id' | 'importOrigin' | 'scanHidden' | 'removedAt' | 'excludedFolderPaths'>>(songs: T[]): T[] {
  return songs.filter(isLocalSongVisibleInLibrary);
}

/** Pure TS filter evaluator mirroring native LocalScanFilterEngine rules for tests and cached verification. */
export function evaluateLocalSongFilter(
  candidate: FilterEvaluationCandidate,
  settings: LocalMusicScanSettings
): FilterEvaluationResult {
  if (isManualLocalSong(candidate.song)) {
    return {
      passed: true,
      reasons: [],
      unknownDuration: !(typeof candidate.song.duration === 'number' && candidate.song.duration > 0),
      unknownSize: !(typeof candidate.song.fileSize === 'number' && candidate.song.fileSize > 0),
    };
  }

  const reasons: LocalScanFilterReason[] = [];
  const volumeKey = normalizeVolumeKey(candidate.volumeKey || 'primary');
  const relativePath = candidate.relativePath ?? candidate.song.folderName ?? '';
  const durationMs = typeof candidate.song.duration === 'number' && Number.isFinite(candidate.song.duration)
    ? candidate.song.duration
    : 0;
  const fileSizeBytes = typeof candidate.song.fileSize === 'number' && Number.isFinite(candidate.song.fileSize)
    ? candidate.song.fileSize
    : -1;
  const unknownDuration = durationMs <= 0;
  const unknownSize = fileSizeBytes < 0;

  if (settings.excludeFolders.some(folder => isSameOrDescendantDirectory(folder.volumeKey, folder.relativePath, volumeKey, relativePath))) {
    reasons.push('excluded');
  }

  if (settings.scopeMode === 'folders') {
    const matchedInclude = settings.includeFolders.some(folder =>
      isSameOrDescendantDirectory(folder.volumeKey, folder.relativePath, volumeKey, relativePath)
    );
    if (!matchedInclude) {
      reasons.push('scope');
    }
  }

  if (settings.ignoreSystemAudio && candidate.isSystemAudio) {
    reasons.push('system_audio');
  }

  const minDurationMs = settings.minDurationSec ? settings.minDurationSec * 1000 : 0;
  if (minDurationMs > 0 && !unknownDuration && durationMs < minDurationMs) {
    reasons.push('duration');
  }

  const minSizeBytes = settings.minFileSizeKb ? settings.minFileSizeKb * KB_IN_BYTES : 0;
  if (minSizeBytes > 0 && !unknownSize && fileSizeBytes < minSizeBytes) {
    reasons.push('size');
  }

  return {
    passed: reasons.length === 0,
    reasons,
    unknownDuration,
    unknownSize,
  };
}
