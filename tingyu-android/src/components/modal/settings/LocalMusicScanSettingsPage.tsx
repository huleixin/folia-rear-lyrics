import { NATIVE_FIRST } from '../../../services/nativePages';
// src/components/modal/settings/LocalMusicScanSettingsPage.tsx
// Unified「本地音乐扫描设置」page shared by Local Music menu and Settings -> Storage.

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { useNativeSettingsDocument } from '../../../hooks/useNativeSettingsDocument';
import { useSettingsModalStore } from '../../../stores/useSettingsModalStore';
import { useLocalMusicScanSettingsStore } from '../../../stores/useLocalMusicScanSettingsStore';
import { setStatusMessage } from '../../../stores/useStatusMessageStore';
import { runTopModalBack } from '../../../services/modalBackStack';
import { handleSettingsPaneBack } from './settingsSplitNavigation';
import OperationPanel, { type PanelActionPayload } from '../../shared/OperationPanel';
import { getLocalSongs } from '../../../services/db';
import { hydrateNativeSongs } from '../../../services/nativeLocalMetadata';
import {
  cancelAndroidLocalAudioScan,
  inspectAndroidScanDirectories,
  isAndroidNativeRuntime,
  pickAndroidScanDirectory,
  scanAndroidDeviceMusicWithStats,
} from '../../../services/nativeLocalMusic';
import {
  isLocalSongVisibleInLibrary,
  isManualLocalSong,
  MAX_CUSTOM_DURATION_SEC,
  MAX_CUSTOM_SIZE_KB,
  MIN_CUSTOM_DURATION_SEC,
  MIN_CUSTOM_SIZE_KB,
  validateCustomDurationSec,
  validateCustomSizeKb,
  type LocalScanFolderEntry,
} from '../../../services/localMusicScanFilter';
import {
  buildLocalMusicScanSettingsModel,
  type LocalMusicScanViewMode,
} from './localMusicScanSettingsModel';
import type { NativePanelModel } from '../../../types/nativePanels';

type ActiveDialogState =
  | { kind: 'customDuration'; error?: string }
  | { kind: 'customSize'; error?: string }
  | { kind: 'confirmReset' }
  | { kind: 'confirmEnableNewRules' }
  | { kind: 'folderActions'; scope: 'include' | 'exclude'; folder: LocalScanFolderEntry }
  | null;

export default function LocalMusicScanSettingsPage({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const root = useRef<HTMLDivElement>(null);
  const fromIndex = useSettingsModalStore(s => s.settingsModalState.returnToIndex);

  const settings = useLocalMusicScanSettingsStore(s => s.settings);
  const isScanning = useLocalMusicScanSettingsStore(s => s.isScanning);
  const isCancelling = useLocalMusicScanSettingsStore(s => s.isCancelling);
  const scanProgress = useLocalMusicScanSettingsStore(s => s.scanProgress);

  const [viewMode, setViewMode] = useState<LocalMusicScanViewMode>('main');
  const [dialog, setDialog] = useState<ActiveDialogState>(null);
  const [counts, setCounts] = useState({ visible: 0, manual: 0, hidden: 0 });

  const refreshCounts = useCallback(async () => {
    try {
      const songs = await getLocalSongs();
      let visible = 0;
      let manual = 0;
      let hidden = 0;
      for (const song of songs) {
        if (isManualLocalSong(song)) manual += 1;
        if (isLocalSongVisibleInLibrary(song)) visible += 1;
        else hidden += 1;
      }
      setCounts({ visible, manual, hidden });
    } catch {
      // Ignore transient IndexedDB read errors; display remains safe.
    }
  }, []);

  useEffect(() => {
    void useLocalMusicScanSettingsStore.getState().initialize();
    void refreshCounts();
    if (typeof window === 'undefined') return undefined;
    const handleUpdated = () => {
      void refreshCounts();
    };
    window.addEventListener('folia-local-music-updated', handleUpdated);
    return () => window.removeEventListener('folia-local-music-updated', handleUpdated);
  }, [refreshCounts]);

  // Inspect saved SAF directory permissions whenever opening or switching folder management views.
  useEffect(() => {
    if (!isAndroidNativeRuntime()) return;
    if (viewMode === 'main') return;
    const targetFolders = viewMode === 'includeFolders' ? settings.includeFolders : settings.excludeFolders;
    if (targetFolders.length === 0) return;
    void inspectAndroidScanDirectories(targetFolders).then(statuses => {
      if (statuses.length > 0) {
        useLocalMusicScanSettingsStore.getState().applyInspectedFolderStatuses(statuses);
      }
    });
  }, [viewMode, settings.includeFolders.length, settings.excludeFolders.length]);

  const handleBack = useCallback(() => {
    if (viewMode !== 'main') {
      setViewMode('main');
      return;
    }
    handleSettingsPaneBack(fromIndex, onClose);
  }, [viewMode, fromIndex, onClose]);

  useEffect(() => {
    if (NATIVE_FIRST) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) {
        if (runTopModalBack()) {
          event.preventDefault();
          event.stopImmediatePropagation();
          return;
        }
        if (dialog) {
          event.preventDefault();
          event.stopImmediatePropagation();
          setDialog(null);
          return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        handleBack();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [dialog, handleBack]);

  const triggerRescan = useCallback(async () => {
    const store = useLocalMusicScanSettingsStore.getState();
    const currentSettings = store.settings;
    if (
      currentSettings.newFilterRulesEnabled &&
      currentSettings.scopeMode === 'folders' &&
      currentSettings.includeFolders.length === 0
    ) {
      setStatusMessage({ type: 'info', text: t('localMusicScanSettings.emptyIncludePrompt') });
      return;
    }
    if (!isAndroidNativeRuntime()) {
      setStatusMessage({ type: 'info', text: t('localMusicScanSettings.androidOnlyScanNotice') });
      return;
    }
    try {
      const result = await scanAndroidDeviceMusicWithStats();
      await refreshCounts();
      if (result.cancelled) {
        setStatusMessage({ type: 'info', text: t('localMusicScanSettings.scanCancelled') });
        return;
      }
      if (result.emptyIncludeFolders) {
        setStatusMessage({ type: 'info', text: t('localMusicScanSettings.emptyIncludePrompt') });
        return;
      }
      if (result.songs.length > 0) {
        void hydrateNativeSongs(result.songs, { limit: result.songs.length }).catch(error => {
          console.warn('[LocalScanSettings] Incremental hydration failed:', error);
        });
      }
      setStatusMessage({
        type: result.stats.inaccessibleCount > 0 ? 'info' : 'success',
        text: t('localMusicScanSettings.scanSuccessToast', {
          discovered: result.stats.discoveredCount,
          added: result.stats.addedCount,
          filtered: result.stats.filteredCount,
          library: result.stats.libraryCount,
        }),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message === 'SCAN_IN_PROGRESS') {
        setStatusMessage({ type: 'info', text: t('localMusicScanSettings.scanAlreadyRunning') });
        return;
      }
      setStatusMessage({
        type: 'error',
        text: t('localMusicScanSettings.scanFailedToast', { reason: message }),
      });
    }
  }, [refreshCounts, t]);

  const handlePickDirectory = useCallback(
    async (scope: 'include' | 'exclude', replaceId?: string) => {
      if (!isAndroidNativeRuntime()) {
        setStatusMessage({ type: 'info', text: t('localMusicScanSettings.androidOnlyPickerNotice') });
        return;
      }
      try {
        const picked = await pickAndroidScanDirectory();
        if (picked.cancelled || !picked.folder) return;
        const store = useLocalMusicScanSettingsStore.getState();
        if (replaceId) {
          if (scope === 'include') {
            store.removeIncludeFolder(replaceId);
          } else {
            store.removeExcludeFolder(replaceId);
          }
        }
        const outcome =
          scope === 'include'
            ? store.addIncludeFolder(picked.folder)
            : store.addExcludeFolder(picked.folder);
        if (outcome.updatedExisting) {
          setStatusMessage({
            type: 'info',
            text: t('localMusicScanSettings.folderRefreshed', { name: picked.folder.displayName }),
          });
        } else if (outcome.coveredByParent) {
          setStatusMessage({
            type: 'info',
            text: t('localMusicScanSettings.folderCoveredByParent', {
              parent: outcome.coveredByParent.displayName,
            }),
          });
        } else if (outcome.added) {
          setStatusMessage({
            type: 'success',
            text: t('localMusicScanSettings.folderAdded', { name: picked.folder.displayName }),
          });
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        setStatusMessage({
          type: 'error',
          text: t('localMusicScanSettings.folderPickFailed', { reason: message }),
        });
      }
    },
    [t]
  );

  const documentModel = useMemo(
    () =>
      buildLocalMusicScanSettingsModel({
        settings,
        viewMode,
        visibleLibraryCount: counts.visible,
        manualLibraryCount: counts.manual,
        hiddenLibraryCount: counts.hidden,
        isScanning,
        isCancelling,
        scanProgress,
        t,
      }),
    [settings, viewMode, counts, isScanning, isCancelling, scanProgress, t]
  );

  useNativeSettingsDocument(
    root,
    true,
    'localMusicScan',
    documentModel.title,
    documentModel,
    (id, event) => {
      const store = useLocalMusicScanSettingsStore.getState();

      if (viewMode === 'includeFolders' || viewMode === 'excludeFolders') {
        const scope = viewMode === 'includeFolders' ? 'include' : 'exclude';
        if (id === 'addFolder') {
          void handlePickDirectory(scope);
          return;
        }
        if (id.startsWith('folder:')) {
          const folderId = id.slice('folder:'.length);
          const list = scope === 'include' ? settings.includeFolders : settings.excludeFolders;
          const found = list.find(item => item.id === folderId);
          if (found) {
            setDialog({ kind: 'folderActions', scope, folder: found });
          }
          return;
        }
        return;
      }

      if (id === 'enableNewFilterRules') {
        setDialog({ kind: 'confirmEnableNewRules' });
        return;
      }
      if (id === 'scopeMode') {
        store.setScopeMode(event.text === 'folders' ? 'folders' : 'all');
        return;
      }
      if (id === 'manageIncludeFolders') {
        setViewMode('includeFolders');
        return;
      }
      if (id === 'manageExcludeFolders') {
        setViewMode('excludeFolders');
        return;
      }
      if (id === 'minDurationSec') {
        if (event.text === 'custom') {
          setDialog({ kind: 'customDuration' });
        } else if (event.text === 'none') {
          store.setMinDurationSec(null);
        } else {
          const parsed = Number(event.text);
          if (Number.isInteger(parsed) && parsed > 0) {
            store.setMinDurationSec(parsed);
          }
        }
        return;
      }
      if (id === 'minFileSizeKb') {
        if (event.text === 'custom') {
          setDialog({ kind: 'customSize' });
        } else if (event.text === 'none') {
          store.setMinFileSizeKb(null);
        } else {
          const parsed = Number(event.text);
          if (Number.isInteger(parsed) && parsed > 0) {
            store.setMinFileSizeKb(parsed);
          }
        }
        return;
      }
      if (id === 'ignoreSystemAudio') {
        store.setIgnoreSystemAudio(event.text === '1' || event.text === 'true');
        return;
      }
      if (id === 'libraryCount') {
        setStatusMessage({
          type: 'info',
          text: t('localMusicScanSettings.libraryBreakdownHint', {
            visible: counts.visible,
            manual: counts.manual,
            hidden: counts.hidden,
          }),
        });
        return;
      }
      if (id === 'lastScanTime' && settings.lastScanStats) {
        setStatusMessage({
          type: 'info',
          text: t('localMusicScanSettings.scanSuccessToast', {
            discovered: settings.lastScanStats.discoveredCount,
            added: settings.lastScanStats.addedCount,
            filtered: settings.lastScanStats.filteredCount,
            library: counts.visible,
          }),
        });
        return;
      }
      if (id === 'cancelScan') {
        void cancelAndroidLocalAudioScan();
        return;
      }
      if (id === 'rescan') {
        void triggerRescan();
        return;
      }
      if (id === 'resetDefaults') {
        setDialog({ kind: 'confirmReset' });
      }
    },
    handleBack
  );

  const panelModel = useMemo((): NativePanelModel | null => {
    if (!dialog) return null;
    if (dialog.kind === 'customDuration') {
      return {
        title: t('localMusicScanSettings.customDurationDialogTitle'),
        subtitle: t('localMusicScanSettings.customDurationDialogSubtitle', {
          min: MIN_CUSTOM_DURATION_SEC,
          max: MAX_CUSTOM_DURATION_SEC,
        }),
        kind: 'dialog',
        error: dialog.error,
        blocks: [
          {
            id: 'submitDuration',
            kind: 'input',
            label: t('localMusicScanSettings.customDurationInputLabel'),
            value: settings.minDurationSec ? String(settings.minDurationSec) : '',
            placeholder: `${MIN_CUSTOM_DURATION_SEC} - ${MAX_CUSTOM_DURATION_SEC}`,
            confirmLabel: t('localMusicScanSettings.confirm'),
          },
        ],
      };
    }
    if (dialog.kind === 'customSize') {
      return {
        title: t('localMusicScanSettings.customSizeDialogTitle'),
        subtitle: t('localMusicScanSettings.customSizeDialogSubtitle', {
          min: MIN_CUSTOM_SIZE_KB,
          max: MAX_CUSTOM_SIZE_KB,
        }),
        kind: 'dialog',
        error: dialog.error,
        blocks: [
          {
            id: 'submitSize',
            kind: 'input',
            label: t('localMusicScanSettings.customSizeInputLabel'),
            value: settings.minFileSizeKb ? String(settings.minFileSizeKb) : '',
            placeholder: `${MIN_CUSTOM_SIZE_KB} - ${MAX_CUSTOM_SIZE_KB}`,
            confirmLabel: t('localMusicScanSettings.confirm'),
          },
        ],
      };
    }
    if (dialog.kind === 'confirmReset') {
      return {
        title: t('localMusicScanSettings.resetDefaults'),
        kind: 'dialog',
        blocks: [
          {
            id: 'confirmReset',
            kind: 'confirm',
            message: t('localMusicScanSettings.resetDefaultsConfirmMessage'),
            confirmLabel: t('localMusicScanSettings.confirm'),
            cancelLabel: t('localMusicScanSettings.cancel'),
          },
        ],
      };
    }
    if (dialog.kind === 'confirmEnableNewRules') {
      return {
        title: t('localMusicScanSettings.enableNewRulesAction'),
        kind: 'dialog',
        blocks: [
          {
            id: 'confirmEnableNewRules',
            kind: 'confirm',
            message: t('localMusicScanSettings.enableNewRulesConfirmMessage'),
            confirmLabel: t('localMusicScanSettings.enableAndUseDefaults'),
            cancelLabel: t('localMusicScanSettings.cancel'),
          },
        ],
      };
    }
    if (dialog.kind === 'folderActions') {
      const { folder } = dialog;
      return {
        title: folder.displayName,
        subtitle: folder.readablePath,
        kind: 'sheet',
        blocks: [
          {
            id: 'folderActionList',
            kind: 'actions',
            items: [
              {
                id: 'reauthorizeFolder',
                label: t('localMusicScanSettings.reauthorizeFolder'),
                hint: t('localMusicScanSettings.reauthorizeFolderHint'),
                icon: 'folder-open',
              },
              {
                id: 'removeFolder',
                label: t('localMusicScanSettings.removeFolder'),
                hint: t('localMusicScanSettings.removeFolderHint'),
                icon: 'trash-2',
                tone: 'danger',
              },
            ],
          },
        ],
      };
    }
    return null;
  }, [dialog, settings.minDurationSec, settings.minFileSizeKb, t]);

  const handlePanelAction = (id: string, payload?: PanelActionPayload) => {
    const store = useLocalMusicScanSettingsStore.getState();
    if (dialog?.kind === 'customDuration' && id === 'submitDuration') {
      const check = validateCustomDurationSec(payload?.text ?? '');
      if (!check.valid || check.value === null) {
        setDialog({
          kind: 'customDuration',
          error:
            check.errorKey === 'outOfRange'
              ? t('localMusicScanSettings.customDurationRangeError', {
                  min: MIN_CUSTOM_DURATION_SEC,
                  max: MAX_CUSTOM_DURATION_SEC,
                })
              : t('localMusicScanSettings.customIntegerError'),
        });
        return;
      }
      store.setMinDurationSec(check.value);
      setDialog(null);
      return;
    }

    if (dialog?.kind === 'customSize' && id === 'submitSize') {
      const check = validateCustomSizeKb(payload?.text ?? '');
      if (!check.valid || check.value === null) {
        setDialog({
          kind: 'customSize',
          error:
            check.errorKey === 'outOfRange'
              ? t('localMusicScanSettings.customSizeRangeError', {
                  min: MIN_CUSTOM_SIZE_KB,
                  max: MAX_CUSTOM_SIZE_KB,
                })
              : t('localMusicScanSettings.customIntegerError'),
        });
        return;
      }
      store.setMinFileSizeKb(check.value);
      setDialog(null);
      return;
    }

    if (id === 'confirmReset') {
      store.resetToDefaults();
      setStatusMessage({ type: 'info', text: t('localMusicScanSettings.resetDefaultsDoneToast') });
      setDialog(null);
      return;
    }

    if (id === 'confirmEnableNewRules') {
      store.enableNewFilterRules();
      setStatusMessage({ type: 'info', text: t('localMusicScanSettings.enableNewRulesDoneToast') });
      setDialog(null);
      return;
    }

    if (dialog?.kind === 'folderActions') {
      const { scope, folder } = dialog;
      setDialog(null);
      if (id === 'removeFolder') {
        if (scope === 'include') store.removeIncludeFolder(folder.id);
        else store.removeExcludeFolder(folder.id);
        setStatusMessage({
          type: 'info',
          text: t('localMusicScanSettings.folderRemovedToast', { name: folder.displayName }),
        });
      } else if (id === 'reauthorizeFolder') {
        void handlePickDirectory(scope, folder.id);
      }
    }
  };

  if (typeof document === 'undefined') return null;

  const nativePanel = <OperationPanel
        id="local-music-scan-settings-panel"
        panel={panelModel}
        onClose={() => setDialog(null)}
        onAction={handlePanelAction}
      />;
    if (NATIVE_FIRST) return nativePanel;
    return createPortal(
    <div
      ref={root}
      className="fixed inset-0"
      style={{ zIndex: 136 }}
      data-folia-settings-overlay="true"
      data-folia-keyboard-window="true"
      data-settings-layout="column"
    >
      {nativePanel}
    </div>,
    document.body
  );
}
