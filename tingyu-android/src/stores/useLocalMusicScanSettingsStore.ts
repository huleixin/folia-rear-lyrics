// src/stores/useLocalMusicScanSettingsStore.ts
// Single persistent store for local music scan configuration, legacy-user migration, and active scan status.

import { create } from 'zustand';
import { appDatabase } from '../services/appDatabase';
import {
  addFolderEntry,
  createDefaultLocalMusicScanSettings,
  normalizeLocalMusicScanSettings,
  type LocalMusicScanProgress,
  type LocalMusicScanSettings,
  type LocalMusicScanStats,
  type LocalScanFolderEntry,
  type LocalScanFolderStatus,
  type LocalScanScopeMode,
} from '../services/localMusicScanFilter';

export const LOCAL_MUSIC_SCAN_SETTINGS_STORAGE_KEY = 'tingyu_local_music_scan_settings_v1';

function readStoredSettingsRaw(): unknown | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(LOCAL_MUSIC_SCAN_SETTINGS_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    // Corrupted config JSON falls back safely to defaults on startup.
    return null;
  }
}

function writeStoredSettings(settings: LocalMusicScanSettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(LOCAL_MUSIC_SCAN_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Storage quota or private mode failures must not interrupt playback or UI.
  }
}

let initPromise: Promise<LocalMusicScanSettings> | null = null;

interface LocalMusicScanSettingsState {
  initialized: boolean;
  settings: LocalMusicScanSettings;
  isScanning: boolean;
  isCancelling: boolean;
  scanProgress: LocalMusicScanProgress | null;
  scanError: string | null;

  initialize: () => Promise<LocalMusicScanSettings>;
  setMinDurationSec: (minDurationSec: number | null) => void;
  setMinFileSizeKb: (minFileSizeKb: number | null) => void;
  setScopeMode: (scopeMode: LocalScanScopeMode) => void;
  setIgnoreSystemAudio: (ignoreSystemAudio: boolean) => void;
  addIncludeFolder: (folder: LocalScanFolderEntry) => {
    added: boolean;
    updatedExisting: boolean;
    coveredByParent?: LocalScanFolderEntry;
  };
  removeIncludeFolder: (folderId: string) => void;
  updateIncludeFolderEntry: (folder: LocalScanFolderEntry) => void;
  addExcludeFolder: (folder: LocalScanFolderEntry) => {
    added: boolean;
    updatedExisting: boolean;
    coveredByParent?: LocalScanFolderEntry;
  };
  removeExcludeFolder: (folderId: string) => void;
  updateExcludeFolderEntry: (folder: LocalScanFolderEntry) => void;
  applyInspectedFolderStatuses: (
    updates: Array<{ id: string; uri: string; persisted: boolean; status: LocalScanFolderStatus }>
  ) => void;
  enableNewFilterRules: () => void;
  resetToDefaults: () => void;
  markNeedsRescan: (needsRescan: boolean) => void;

  setScanRunning: (running: boolean, progress?: LocalMusicScanProgress | null) => void;
  setScanProgress: (progress: LocalMusicScanProgress | null) => void;
  setScanCancelling: (cancelling: boolean) => void;
  setScanError: (error: string | null) => void;
  recordScanCompleted: (stats: LocalMusicScanStats) => void;
}

function loadInitialSyncSettings(): { settings: LocalMusicScanSettings; hasPersisted: boolean } {
  const stored = readStoredSettingsRaw();
  if (stored !== null) {
    return {
      settings: normalizeLocalMusicScanSettings(stored),
      hasPersisted: true,
    };
  }
  return {
    settings: createDefaultLocalMusicScanSettings({ legacyUser: false }),
    hasPersisted: false,
  };
}

const initialLoad = loadInitialSyncSettings();

export const useLocalMusicScanSettingsStore = create<LocalMusicScanSettingsState>((set, get) => {
  const commitSettings = (updater: (prev: LocalMusicScanSettings) => LocalMusicScanSettings) => {
    set(state => {
      const next = updater(state.settings);
      writeStoredSettings(next);
      return { settings: next };
    });
  };

  return {
    initialized: initialLoad.hasPersisted,
    settings: initialLoad.settings,
    isScanning: false,
    isCancelling: false,
    scanProgress: null,
    scanError: null,

    initialize: async () => {
      if (get().initialized) return get().settings;
      if (initPromise) return initPromise;
      initPromise = (async () => {
        const stored = readStoredSettingsRaw();
        if (stored !== null) {
          const normalized = normalizeLocalMusicScanSettings(stored);
          set({ settings: normalized, initialized: true });
          return normalized;
        }
        let existingCount = 0;
        try {
          existingCount = await appDatabase.local_music.count();
        } catch {
          existingCount = 0;
        }
        const migrated = createDefaultLocalMusicScanSettings({
          legacyUser: existingCount > 0,
        });
        writeStoredSettings(migrated);
        set({ settings: migrated, initialized: true });
        return migrated;
      })().finally(() => {
        initPromise = null;
      });
      return initPromise;
    },

    setMinDurationSec: (minDurationSec) => {
      commitSettings(prev => {
        if (prev.minDurationSec === minDurationSec && prev.newFilterRulesEnabled) return prev;
        return {
          ...prev,
          legacyCompatibilityMode: false,
          newFilterRulesEnabled: true,
          minDurationSec,
          needsRescan: true,
        };
      });
    },

    setMinFileSizeKb: (minFileSizeKb) => {
      commitSettings(prev => {
        if (prev.minFileSizeKb === minFileSizeKb && prev.newFilterRulesEnabled) return prev;
        return {
          ...prev,
          legacyCompatibilityMode: false,
          newFilterRulesEnabled: true,
          minFileSizeKb,
          needsRescan: true,
        };
      });
    },

    setScopeMode: (scopeMode) => {
      commitSettings(prev => {
        if (prev.scopeMode === scopeMode && prev.newFilterRulesEnabled) return prev;
        return {
          ...prev,
          legacyCompatibilityMode: false,
          newFilterRulesEnabled: true,
          scopeMode,
          needsRescan: true,
        };
      });
    },

    setIgnoreSystemAudio: (ignoreSystemAudio) => {
      commitSettings(prev => {
        if (prev.ignoreSystemAudio === ignoreSystemAudio && prev.newFilterRulesEnabled) return prev;
        return {
          ...prev,
          legacyCompatibilityMode: false,
          newFilterRulesEnabled: true,
          ignoreSystemAudio,
          needsRescan: true,
        };
      });
    },

    addIncludeFolder: (folder) => {
      let outcome: { added: boolean; updatedExisting: boolean; coveredByParent?: LocalScanFolderEntry } = {
        added: false,
        updatedExisting: false,
      };
      commitSettings(prev => {
        const res = addFolderEntry(prev.includeFolders, folder);
        outcome = {
          added: res.added,
          updatedExisting: res.updatedExisting,
          coveredByParent: res.coveredByParent,
        };
        if (!res.added && !res.updatedExisting) return prev;
        return {
          ...prev,
          legacyCompatibilityMode: false,
          newFilterRulesEnabled: true,
          includeFolders: res.folders,
          needsRescan: res.added || prev.needsRescan,
        };
      });
      return outcome;
    },

    removeIncludeFolder: (folderId) => {
      commitSettings(prev => {
        const filtered = prev.includeFolders.filter(item => item.id !== folderId);
        if (filtered.length === prev.includeFolders.length) return prev;
        return {
          ...prev,
          includeFolders: filtered,
          needsRescan: true,
        };
      });
    },

    updateIncludeFolderEntry: (folder) => {
      commitSettings(prev => ({
        ...prev,
        includeFolders: prev.includeFolders.map(item => (item.id === folder.id ? { ...item, ...folder } : item)),
      }));
    },

    addExcludeFolder: (folder) => {
      let outcome: { added: boolean; updatedExisting: boolean; coveredByParent?: LocalScanFolderEntry } = {
        added: false,
        updatedExisting: false,
      };
      commitSettings(prev => {
        const res = addFolderEntry(prev.excludeFolders, folder);
        outcome = {
          added: res.added,
          updatedExisting: res.updatedExisting,
          coveredByParent: res.coveredByParent,
        };
        if (!res.added && !res.updatedExisting) return prev;
        return {
          ...prev,
          legacyCompatibilityMode: false,
          newFilterRulesEnabled: true,
          excludeFolders: res.folders,
          needsRescan: res.added || prev.needsRescan,
        };
      });
      return outcome;
    },

    removeExcludeFolder: (folderId) => {
      commitSettings(prev => {
        const filtered = prev.excludeFolders.filter(item => item.id !== folderId);
        if (filtered.length === prev.excludeFolders.length) return prev;
        return {
          ...prev,
          excludeFolders: filtered,
          needsRescan: true,
        };
      });
    },

    updateExcludeFolderEntry: (folder) => {
      commitSettings(prev => ({
        ...prev,
        excludeFolders: prev.excludeFolders.map(item => (item.id === folder.id ? { ...item, ...folder } : item)),
      }));
    },

    applyInspectedFolderStatuses: (updates) => {
      if (!updates.length) return;
      const byId = new Map(updates.map(item => [item.id, item]));
      const byUri = new Map(updates.filter(item => item.uri).map(item => [item.uri, item]));
      commitSettings(prev => {
        const applyList = (list: LocalScanFolderEntry[]) =>
          list.map(entry => {
            const match = byId.get(entry.id) || (entry.uri ? byUri.get(entry.uri) : undefined);
            if (!match) return entry;
            if (entry.persisted === match.persisted && entry.status === match.status) return entry;
            return { ...entry, persisted: match.persisted, status: match.status };
          });
        return {
          ...prev,
          includeFolders: applyList(prev.includeFolders),
          excludeFolders: applyList(prev.excludeFolders),
        };
      });
    },

    enableNewFilterRules: () => {
      commitSettings(prev => ({
        ...createDefaultLocalMusicScanSettings({ legacyUser: false }),
        lastScanAt: prev.lastScanAt,
        lastScanStats: prev.lastScanStats,
        needsRescan: true,
      }));
    },

    resetToDefaults: () => {
      commitSettings(prev => ({
        ...createDefaultLocalMusicScanSettings({ legacyUser: false }),
        lastScanAt: prev.lastScanAt,
        lastScanStats: prev.lastScanStats,
        needsRescan: true,
      }));
    },

    markNeedsRescan: (needsRescan) => {
      commitSettings(prev => (prev.needsRescan === needsRescan ? prev : { ...prev, needsRescan }));
    },

    setScanRunning: (running, progress = null) => {
      set({
        isScanning: running,
        isCancelling: false,
        scanProgress: progress,
        ...(running ? { scanError: null } : {}),
      });
    },

    setScanProgress: (progress) => {
      set({ scanProgress: progress });
    },

    setScanCancelling: (cancelling) => {
      set({ isCancelling: cancelling });
    },

    setScanError: (error) => {
      set({ scanError: error, isScanning: false, isCancelling: false });
    },

    recordScanCompleted: (stats) => {
      commitSettings(prev => ({
        ...prev,
        needsRescan: false,
        lastScanAt: stats.completedAt,
        lastScanStats: stats,
      }));
      set({
        isScanning: false,
        isCancelling: false,
        scanProgress: null,
        scanError: null,
      });
    },
  };
});

export function resetLocalMusicScanSettingsForTests(legacyUser = false): void {
  const defaults = createDefaultLocalMusicScanSettings({ legacyUser });
  writeStoredSettings(defaults);
  useLocalMusicScanSettingsStore.setState({
    initialized: true,
    settings: defaults,
    isScanning: false,
    isCancelling: false,
    scanProgress: null,
    scanError: null,
  });
}
