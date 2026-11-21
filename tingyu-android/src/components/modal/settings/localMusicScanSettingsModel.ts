// src/components/modal/settings/localMusicScanSettingsModel.ts
// Declarative native settings model for the unified「本地音乐扫描设置」page and folder subviews.

import type { TFunction } from 'i18next';
import type { NativeSettingsFlow, NativeSettingsFlowNode } from '../../../types/nativeSettingsDocument';
import {
  DURATION_PRESET_SECONDS,
  SIZE_PRESET_KB,
  type LocalMusicScanProgress,
  type LocalMusicScanSettings,
  type LocalMusicScanStats,
  type LocalScanFolderEntry,
} from '../../../services/localMusicScanFilter';

export type LocalMusicScanViewMode = 'main' | 'includeFolders' | 'excludeFolders';

export interface LocalMusicScanModelInput {
  settings: LocalMusicScanSettings;
  viewMode: LocalMusicScanViewMode;
  visibleLibraryCount: number;
  manualLibraryCount: number;
  hiddenLibraryCount: number;
  isScanning: boolean;
  isCancelling: boolean;
  scanProgress: LocalMusicScanProgress | null;
  t: TFunction;
}

export function formatScanDateTime(timestamp: number | null, t: TFunction): string {
  if (!timestamp || !Number.isFinite(timestamp)) {
    return t('localMusicScanSettings.neverScanned');
  }
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) {
    return t('localMusicScanSettings.neverScanned');
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function formatDurationOptionLabel(seconds: number | null, t: TFunction): string {
  if (seconds === null || seconds <= 0) return t('localMusicScanSettings.unlimited');
  return t('localMusicScanSettings.secondsValue', { count: seconds });
}

export function formatSizeOptionLabel(kb: number | null, t: TFunction): string {
  if (kb === null || kb <= 0) return t('localMusicScanSettings.unlimited');
  if (kb === 1024) return '1 MB (1024 KB)';
  return `${kb} KB`;
}

export function formatScanStatsSummary(stats: LocalMusicScanStats | null, t: TFunction): string {
  if (!stats) return t('localMusicScanSettings.lastScanEmptyHint');
  return t('localMusicScanSettings.lastScanStatsSummary', {
    discovered: stats.discoveredCount,
    added: stats.addedCount,
    existing: stats.existingCount,
    filtered: stats.filteredCount,
    inaccessible: stats.inaccessibleCount,
    library: stats.libraryCount,
  });
}

function summarizeFolderStatuses(folders: LocalScanFolderEntry[], t: TFunction): string {
  if (folders.length === 0) return t('localMusicScanSettings.noFoldersSelectedHint');
  const attentionCount = folders.filter(item => item.status !== 'accessible' || !item.persisted).length;
  const names = folders
    .slice(0, 2)
    .map(item => item.displayName)
    .join('、');
  const suffix = folders.length > 2 ? t('localMusicScanSettings.moreFoldersSuffix', { count: folders.length - 2 }) : '';
  if (attentionCount > 0) {
    return `${names}${suffix} · ${t('localMusicScanSettings.folderAttentionCount', { count: attentionCount })}`;
  }
  return `${names}${suffix}`;
}

function describeFolderStatus(entry: LocalScanFolderEntry, t: TFunction): { label: string; detail: string } {
  if (!entry.persisted || entry.status === 'permission_lost') {
    return {
      label: t('localMusicScanSettings.folderStatusPermissionLost'),
      detail: t('localMusicScanSettings.folderBadgeReauth'),
    };
  }
  if (entry.status === 'missing') {
    return {
      label: t('localMusicScanSettings.folderStatusMissing'),
      detail: t('localMusicScanSettings.folderBadgeMissing'),
    };
  }
  if (entry.status === 'inaccessible') {
    return {
      label: t('localMusicScanSettings.folderStatusInaccessible'),
      detail: t('localMusicScanSettings.folderBadgeError'),
    };
  }
  return {
    label: t('localMusicScanSettings.folderStatusAccessible'),
    detail: t('localMusicScanSettings.folderBadgeOk'),
  };
}

function buildScanProgressText(
  progress: LocalMusicScanProgress | null,
  isCancelling: boolean,
  t: TFunction
): string {
  if (isCancelling) return t('localMusicScanSettings.cancellingScan');
  if (!progress) return t('localMusicScanSettings.scanningPreparing');
  const phaseLabel =
    progress.phase === 'scanning_folders'
      ? t('localMusicScanSettings.phaseScanningFolders')
      : progress.phase === 'committing'
        ? t('localMusicScanSettings.phaseCommitting')
        : progress.phase === 'scanning_mediastore'
          ? t('localMusicScanSettings.phaseScanningMediaStore')
          : t('localMusicScanSettings.phasePreparing');
  const countPart =
    progress.totalCount > 0
      ? ` ${progress.processedCount}/${progress.totalCount}`
      : progress.discoveredCount > 0
        ? ` · ${t('localMusicScanSettings.discoveredProgress', { count: progress.discoveredCount })}`
        : '';
  const folderPart = progress.currentFolder ? ` (${progress.currentFolder})` : '';
  return `${phaseLabel}${countPart}${folderPart}`;
}

export function buildLocalMusicScanSettingsModel(input: LocalMusicScanModelInput): NativeSettingsFlow {
  const {
    settings,
    viewMode,
    visibleLibraryCount,
    manualLibraryCount,
    hiddenLibraryCount,
    isScanning,
    isCancelling,
    scanProgress,
    t,
  } = input;

  if (viewMode === 'includeFolders' || viewMode === 'excludeFolders') {
    const isInclude = viewMode === 'includeFolders';
    const folders = isInclude ? settings.includeFolders : settings.excludeFolders;
    const nodes: NativeSettingsFlowNode[] = [
      {
        id: 'folderRuleNote',
        kind: 'note',
        title: isInclude
          ? t('localMusicScanSettings.includeFoldersExplain')
          : t('localMusicScanSettings.excludeFoldersExplain'),
      },
      { id: 'folderActionsGroup', kind: 'group', title: t('localMusicScanSettings.folderOperationsGroup') },
      {
        id: 'addFolder',
        kind: 'action',
        title: isInclude
          ? t('localMusicScanSettings.addIncludeFolder')
          : t('localMusicScanSettings.addExcludeFolder'),
        hint: t('localMusicScanSettings.addFolderHint'),
        icon: 'folder-open',
      },
      {
        id: 'folderListGroup',
        kind: 'group',
        title: isInclude
          ? t('localMusicScanSettings.includeFoldersListTitle', { count: folders.length })
          : t('localMusicScanSettings.excludeFoldersListTitle', { count: folders.length }),
      },
    ];

    if (folders.length === 0) {
      nodes.push({
        id: 'emptyFolderList',
        kind: 'note',
        title: isInclude
          ? t('localMusicScanSettings.includeFoldersEmptyState')
          : t('localMusicScanSettings.excludeFoldersEmptyState'),
      });
    } else {
      for (const entry of folders) {
        const statusInfo = describeFolderStatus(entry, t);
        nodes.push({
          id: `folder:${entry.id}`,
          kind: 'action',
          title: entry.displayName,
          hint: `${entry.readablePath} · ${statusInfo.label}`,
          detail: statusInfo.detail,
          icon: 'folder-cog',
        });
      }
    }

    return {
      key: `localMusicScan:${viewMode}`,
      title: isInclude
        ? t('localMusicScanSettings.includeFolders')
        : t('localMusicScanSettings.excludeFolders'),
      nodes,
    };
  }

  const durationValue = settings.minDurationSec === null ? 'none' : String(settings.minDurationSec);
  const isCustomDuration =
    settings.minDurationSec !== null &&
    !(DURATION_PRESET_SECONDS as ReadonlyArray<number | null>).includes(settings.minDurationSec);
  const durationOptions: Array<{ value: string; label: string }> = [
    { value: 'none', label: t('localMusicScanSettings.unlimited') },
    { value: '15', label: t('localMusicScanSettings.secondsValue', { count: 15 }) },
    { value: '30', label: t('localMusicScanSettings.secondsValueDefault', { count: 30 }) },
    { value: '60', label: t('localMusicScanSettings.secondsValue', { count: 60 }) },
  ];
  if (isCustomDuration && settings.minDurationSec !== null) {
    durationOptions.push({
      value: String(settings.minDurationSec),
      label: t('localMusicScanSettings.customDurationActive', { count: settings.minDurationSec }),
    });
  }
  durationOptions.push({ value: 'custom', label: t('localMusicScanSettings.customDurationOption') });

  const sizeValue = settings.minFileSizeKb === null ? 'none' : String(settings.minFileSizeKb);
  const isCustomSize =
    settings.minFileSizeKb !== null &&
    !(SIZE_PRESET_KB as ReadonlyArray<number | null>).includes(settings.minFileSizeKb);
  const sizeOptions: Array<{ value: string; label: string }> = [
    { value: 'none', label: t('localMusicScanSettings.unlimitedDefault') },
    { value: '100', label: '100 KB' },
    { value: '500', label: '500 KB' },
    { value: '1024', label: '1 MB (1024 KB)' },
  ];
  if (isCustomSize && settings.minFileSizeKb !== null) {
    sizeOptions.push({
      value: String(settings.minFileSizeKb),
      label: t('localMusicScanSettings.customSizeActive', { count: settings.minFileSizeKb }),
    });
  }
  sizeOptions.push({ value: 'custom', label: t('localMusicScanSettings.customSizeOption') });

  const nodes: NativeSettingsFlowNode[] = [];

  if (settings.legacyCompatibilityMode) {
    nodes.push({
      id: 'legacyModeNote',
      kind: 'note',
      title: t('localMusicScanSettings.legacyModeNotice'),
    });
    nodes.push({
      id: 'enableNewFilterRules',
      kind: 'action',
      title: t('localMusicScanSettings.enableNewRulesAction'),
      hint: t('localMusicScanSettings.enableNewRulesHint'),
      icon: 'shield-check',
    });
  }

  if (settings.needsRescan) {
    nodes.push({
      id: 'needsRescanNote',
      kind: 'note',
      title: t('localMusicScanSettings.needsRescanNotice'),
    });
  }

  if (settings.scopeMode === 'folders' && settings.includeFolders.length === 0) {
    nodes.push({
      id: 'emptyIncludeNote',
      kind: 'note',
      title: t('localMusicScanSettings.emptyIncludeWarning'),
    });
  }

  const libraryHint = hiddenLibraryCount > 0 || manualLibraryCount > 0
    ? t('localMusicScanSettings.libraryBreakdownHint', {
        visible: visibleLibraryCount,
        manual: manualLibraryCount,
        hidden: hiddenLibraryCount,
      })
    : t('localMusicScanSettings.libraryCountHint');

  nodes.push(
    { id: 'scopeGroup', kind: 'group', title: t('localMusicScanSettings.scopeGroup') },
    {
      id: 'scopeMode',
      kind: 'select',
      title: t('localMusicScanSettings.scopeMode'),
      hint:
        settings.scopeMode === 'folders'
          ? t('localMusicScanSettings.scopeFoldersDesc')
          : t('localMusicScanSettings.scopeAllDesc'),
      value: settings.scopeMode,
      options: [
        { value: 'all', label: t('localMusicScanSettings.scopeAll') },
        { value: 'folders', label: t('localMusicScanSettings.scopeFolders') },
      ],
    },
    {
      id: 'manageIncludeFolders',
      kind: 'action',
      title: t('localMusicScanSettings.includeFolders'),
      hint: summarizeFolderStatuses(settings.includeFolders, t),
      detail: t('localMusicScanSettings.folderCountBadge', { count: settings.includeFolders.length }),
      icon: 'folder-open',
    },
    {
      id: 'manageExcludeFolders',
      kind: 'action',
      title: t('localMusicScanSettings.excludeFolders'),
      hint:
        settings.excludeFolders.length > 0
          ? summarizeFolderStatuses(settings.excludeFolders, t)
          : t('localMusicScanSettings.excludeFoldersNoneHint'),
      detail: t('localMusicScanSettings.folderCountBadge', { count: settings.excludeFolders.length }),
      icon: 'folder-cog',
    },

    { id: 'filterGroup', kind: 'group', title: t('localMusicScanSettings.filterGroup') },
    {
      id: 'minDurationSec',
      kind: 'select',
      title: t('localMusicScanSettings.minDuration'),
      hint: t('localMusicScanSettings.minDurationHint'),
      value: durationValue,
      options: durationOptions,
    },
    {
      id: 'minFileSizeKb',
      kind: 'select',
      title: t('localMusicScanSettings.minFileSize'),
      hint: t('localMusicScanSettings.minFileSizeHint'),
      value: sizeValue,
      options: sizeOptions,
    },
    {
      id: 'ignoreSystemAudio',
      kind: 'switch',
      title: t('localMusicScanSettings.ignoreSystemAudio'),
      hint: t('localMusicScanSettings.ignoreSystemAudioHint'),
      value: settings.ignoreSystemAudio ? '1' : '0',
    },

    { id: 'manageGroup', kind: 'group', title: t('localMusicScanSettings.manageGroup') },
    {
      id: 'libraryCount',
      kind: 'action',
      title: t('localMusicScanSettings.currentLibraryCount'),
      hint: libraryHint,
      detail: t('localMusicScanSettings.songsCountBadge', { count: visibleLibraryCount }),
      icon: 'music2',
    },
    {
      id: 'lastScanTime',
      kind: 'action',
      title: t('localMusicScanSettings.lastScanTime'),
      hint: formatScanStatsSummary(settings.lastScanStats, t),
      detail: formatScanDateTime(settings.lastScanAt, t),
      icon: 'clock',
    },
  );

  if (isScanning) {
    nodes.push(
      {
        id: 'scanProgressNote',
        kind: 'note',
        title: buildScanProgressText(scanProgress, isCancelling, t),
      },
      {
        id: 'cancelScan',
        kind: 'action',
        title: t('localMusicScanSettings.cancelScan'),
        hint: t('localMusicScanSettings.cancelScanHint'),
        icon: 'circle-alert',
        disabled: isCancelling,
      },
    );
  }

  nodes.push(
    {
      id: 'rescan',
      kind: 'action',
      title: t('localMusicScanSettings.rescanNow'),
      hint: settings.needsRescan
        ? t('localMusicScanSettings.rescanNowPendingHint')
        : t('localMusicScanSettings.rescanNowHint'),
      icon: 'refresh-cw',
      disabled: isScanning,
    },
    {
      id: 'resetDefaults',
      kind: 'action',
      title: t('localMusicScanSettings.resetDefaults'),
      hint: t('localMusicScanSettings.resetDefaultsHint'),
      icon: 'rotate-ccw',
      disabled: isScanning,
    },
  );

  return {
    key: 'localMusicScan',
    title: t('localMusicScanSettings.title'),
    nodes,
  };
}
