import React, { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import OperationPanel from '../../../../components/shared/OperationPanel';
import type { PlaylistImportSession } from '../../../../services/ownedPlaylistImport';
import { mergeOwnedPlaylistEntries, ownedPlaybackSong, removeOwnedPlaylistEntries } from '../../../../services/ownedPlaylistService';
import { primaryPlaylistSource } from '../../../../services/ownedPlaylistTracks';
import { useAddToPlaylistStore } from '../../../../stores/useAddToPlaylistStore';
import type { SongResult } from '../../../../types';
import type { NativeSelectionPage } from '../../../../types/nativeSelectionPage';
import type { OwnedPlaylist, OwnedPlaylistEntry } from '../../../../types/ownedPlaylists';
import { isLocalPlaybackSong } from '../../../../utils/appPlaybackGuards';
import { catalogBadgePageFields } from '../../../../utils/catalogAudioLabels';
import { ownedSelectionRow, playlistBatchMatches, playlistComparisonRow, playlistMergeGroups } from './ownedPlaylistSelectionModel';

// The bridge sends only a window. Selection, search, and confirmations use the complete result set.
const windowOffset = (index: number) => Math.max(0, Math.floor(index / 60) * 60 - 20);
const WINDOW_SIZE = 100;
type Selection = { revision: number; ids: Set<string> };
type Confirmation = { dialog: NonNullable<NativeSelectionPage['confirm']>; apply: () => void };

export default function OwnedPlaylistSelectionPage({
    id,
    mode,
    playlist,
    rows,
    initialEntry,
    importSession,
    onConfirmImport,
    onAbortImport,
    onClose,
    onEnqueue,
}: {
    id: string;
    mode: 'scan' | 'remove' | 'import-dedup';
    playlist: OwnedPlaylist;
    rows: OwnedPlaylistEntry[];
    initialEntry?: string;
    importSession?: PlaylistImportSession;
    onConfirmImport?: (selectedGroupIds: ReadonlySet<string>) => Promise<void>;
    onAbortImport?: () => void;
    onClose: () => void;
    onEnqueue?: (tracks: SongResult[]) => number | void;
}) {
    const { t } = useTranslation();
    const importing = mode === 'import-dedup';
    const scanning = mode === 'scan' || importing;
    const groups = useMemo(
        () => (importing ? (importSession?.staged.groups ?? []) : mode === 'scan' ? playlistMergeGroups(rows) : []),
        [importing, importSession, mode, rows],
    );
    const [selection, setSelection] = useState<Selection>(() => ({
        revision: playlist.updatedAt, ids: new Set(initialEntry ? [initialEntry] : []),
    }));
    const selected = !scanning || selection.revision === playlist.updatedAt ? selection.ids : new Set<string>();
    const [query, setQuery] = useState('');
    const [anchor, setAnchor] = useState(0);
    const [comparison, setComparison] = useState<{ id: string; offset: number }>();
    const [confirmation, setConfirmation] = useState<Confirmation>();
    const [busy, setBusy] = useState(false);
    const pending = useRef(false);
    const [error, setError] = useState('');
    const [result, setResult] = useState('');

    const filtered = useMemo(() => scanning ? [] : playlistBatchMatches(rows, query), [rows, query, scanning]);
    const chosenRows = filtered.filter(row => selected.has(row.id));
    const chosenGroups = groups.filter(group => selected.has(group.id));
    const suggested = groups.length - groups.filter(group => group.suspected).length;
    const edges = chosenGroups.flatMap(group => group.edges);
    const group = groups.find(item => item.id === comparison?.id);
    const compared = group && comparison ? {
        title: group.rows[0].sources.length ? primaryPlaylistSource(group.rows[0]).song.name : '',
        total: group.rows.length, offset: comparison.offset,
        rows: group.rows.slice(comparison.offset, comparison.offset + WINDOW_SIZE).map(row => playlistComparisonRow(row, group.id)),
    } : undefined;
    const count = scanning ? chosenGroups.length : chosenRows.length;
    const total = scanning ? groups.length : filtered.length;
    const all = total > 0 && count === total;
    const offset = windowOffset(Math.min(anchor, Math.max(0, total - 1)));
    const checked = (ids: Set<string>) => setSelection({ revision: playlist.updatedAt, ids });
    const selectAll = (ids: string[]) => checked(new Set([...selected, ...ids]));
    const idsInScope = () => (scanning ? groups : filtered).map(row => row.id);
    const searchActive = Boolean(query.trim());
    const hiddenCount = scanning ? 0 : rows.filter(row => selected.has(row.id)).length - count;

    const run = async (operation: () => Promise<void>) => {
        if (pending.current) return;
        pending.current = true;
        setError(''); setBusy(true);
        try { await operation(); }
        catch (e) { setError(e instanceof Error ? e.message : '操作失败，请重试'); }
        finally { pending.current = false; setBusy(false); setConfirmation(undefined); }
    };

    const autoHandled = importSession
        ? importSession.staged.baseResult.skipped + importSession.staged.baseResult.merged
        : 0;
    const openExitConfirm = () => {
        setConfirmation({
            dialog: {
                title: '退出重复确认？',
                message: '当前导入的歌曲尚未完成最终保存。你可以保留疑似重复并完成导入，或取消本次导入。',
                label: '保留疑似重复并完成导入',
                action: 'apply',
                cancelLabel: '继续确认',
                secondaryLabel: '取消本次导入',
                secondaryAction: 'abort-import',
                secondaryDanger: true,
            },
            apply: () => {
                void run(async () => {
                    await onConfirmImport?.(new Set());
                });
            },
        });
    };

    const page: NativeSelectionPage = {
        key: importing ? 'import-dedup' : scanning ? 'deduplicate' : `batch:${query}`,
        total, offset,
        rowIds: total <= 20_000 ? idsInScope() : undefined,
        checks: scanning ? 'trailing' : 'leading',
        interceptBack: importing,
        query,
        searchPlaceholder: scanning ? undefined : '搜索歌名、歌手或来源',
        summary: importing
            ? `已自动处理 ${autoHandled} 首 · 待确认疑似重复 ${groups.length} 组`
            : scanning
                ? `发现 ${groups.length} 组 · 高置信度 ${suggested} 组 · 疑似 ${groups.length - suggested} 组`
                : `共 ${rows.length} 首 · ${searchActive ? `搜索结果 ${total} 首 · ` : ''}当前已选 ${count} 首`,
        notice: importing
            ? '相同录音可以合并，不同版本建议保留。疑似组默认不勾选。'
            : scanning
                ? '合并相同录音，保留不同版本及关联音乐来源。疑似组默认不勾选。'
                : hiddenCount ? `另有 ${hiddenCount} 首已选歌曲不在当前搜索结果中，本次操作仅处理当前结果。` : undefined,
        toolsStatus: scanning ? `已选 ${count} 组` : undefined,
        tools: importing ? [
            { id: 'all', label: '全选', disabled: !total || all },
            { id: 'clear', label: '取消全选', disabled: !count },
            ...(suggested > 0 ? [{ id: 'high', label: '选高置信度', disabled: !suggested }] : []),
        ] : scanning ? [
            { id: 'all', label: '全选', disabled: !total || all },
            { id: 'clear', label: '取消全选', disabled: !count },
            { id: 'high', label: '选高置信度', disabled: !suggested },
        ] : [{ id: all ? 'clear' : 'all', label: all ? '取消全选' : searchActive ? '全选结果' : '全选', disabled: !total }],
        footerText: [result, scanning ? `已选 ${count} 组 · 预计减少 ${edges.length} 条歌曲记录` : ''].filter(Boolean).join('\n'),
        footer: importing
            ? [{ id: 'confirm-import', label: '确认并完成导入', disabled: false }]
            : scanning
                ? [{ id: 'merge', label: '合并所选', disabled: !count }]
                : [
                    { id: 'add', label: '添加到歌单', disabled: !count },
                    { id: 'queue', label: '加入播放队列', disabled: !count || !onEnqueue },
                    { id: 'remove', label: count ? `移除 ${count} 首` : '从歌单移除', tone: 'danger', disabled: !count },
                ],
        footerSecondary: importing ? { id: 'keep-all', label: '保留全部疑似重复', disabled: false } : undefined,
        emptyText: scanning ? '未发现可合并的重复歌曲' : searchActive ? '未找到符合条件的歌曲' : '歌单中暂无歌曲',
        comparison: compared,
        confirm: confirmation?.dialog,
        rows: scanning ? groups.slice(offset, offset + WINDOW_SIZE).map(item => ({
            ...ownedSelectionRow(item.rows[0]),
            id: item.id, action: 'pick:' + item.id, selected: selected.has(item.id),
            detail: `${item.rows.length} 条记录 · ${item.suspected ? '疑似重复' : '高置信度'}`,
            suspected: item.suspected, secondary: 'compare:' + item.id, secondaryLabel: '查看版本对比',
        })) : filtered.slice(offset, offset + WINDOW_SIZE).map(entry => {
            const { song } = primaryPlaylistSource(entry);
            return {
                ...ownedSelectionRow(entry), ...catalogBadgePageFields(song, t, isLocalPlaybackSong(song)),
                action: 'pick:' + entry.id, selected: selected.has(entry.id),
            };
        }),
    };

    return <OperationPanel id="owned-playlist-selection" panel={{
        kind: 'page', title: importing ? '确认重复歌曲' : scanning ? '智能去重' : '批量管理', selectionPage: page, blocks: [], busy, error,
    }} onClose={importing ? openExitConfirm : onClose} onAction={(action, payload) => {
        if (pending.current) return;
        const value = payload?.text ?? '';
        if (action === 'range') setAnchor(Number(value) || 0);
        if (action === 'compare-range') setComparison(current => current && ({ ...current, offset: windowOffset(Number(value) || 0) }));
        if (action === 'query') { if (query !== value) { setQuery(value); setAnchor(0); setResult(''); } }
        if (action.startsWith('compare:')) setComparison({ id: action.slice(8), offset: 0 });
        if (action === 'close-compare') setComparison(undefined);
        if (action === 'cancel-confirm') setConfirmation(undefined);
        if (action === 'request-close' && importing) { openExitConfirm(); return; }
        if (action === 'abort-import' && importing) { setConfirmation(undefined); onAbortImport?.(); return; }
        if (action === 'confirm-import' && importing) {
            void run(async () => {
                await onConfirmImport?.(new Set(chosenGroups.map(item => item.id)));
            });
            return;
        }
        if (action === 'keep-all' && importing) {
            void run(async () => {
                await onConfirmImport?.(new Set());
            });
            return;
        }
        if (action === 'apply' && confirmation) confirmation.apply();
        if (action.startsWith('pick:')) {
            const key = action.slice(5);
            if (!(scanning ? groups : filtered).some(row => row.id === key)) return;
            setSelection(current => {
                const next = new Set(!scanning || current.revision === playlist.updatedAt ? current.ids : []);
                if (!next.delete(key)) next.add(key);
                return { revision: playlist.updatedAt, ids: next };
            });
        }
        if (action === 'clear') {
            const scope = new Set(idsInScope());
            checked(new Set([...selected].filter(key => !scope.has(key))));
        }
        if (action === 'high') selectAll(groups.filter(item => !item.suspected).map(item => item.id));
        if (action === 'all') {
            const ids = idsInScope();
            if (scanning && groups.some(item => item.suspected && !selected.has(item.id))) {
                setConfirmation({ dialog: { title: '选择全部重复组', label: '全选', action: 'apply',
                    message: importing
                        ? '扫描结果包含疑似重复。它们可能来自不同录音，建议先查看版本对比后再确认导入。'
                        : '扫描结果包含疑似重复。它们可能来自不同录音，建议先查看版本对比。合并前还会再次确认。' },
                    apply: () => { selectAll(ids); setConfirmation(undefined); } });
            } else selectAll(ids);
        }
        if (action === 'merge' && edges.length) {
            const suspected = chosenGroups.filter(item => item.suspected).length;
            setConfirmation({ dialog: { title: '确认合并所选', label: '确认合并', action: 'apply',
                message: `将合并 ${count} 组，预计减少 ${edges.length} 条。保留建议条目的主来源、排序位置及关联来源。`
                    + (suspected ? `其中有 ${suspected} 组疑似重复，请确认这些歌曲属于相同录音。` : '') },
                apply: () => void run(async () => {
                    const merged = await mergeOwnedPlaylistEntries(id, edges, playlist.updatedAt);
                    checked(new Set());
                    setResult(`实际减少 ${merged.removed} 条，保留 ${merged.sourceCount} 个来源关联（${merged.platforms.join('、')}）。`);
                }) });
        }
        if (action === 'remove' && chosenRows.length) {
            const ids = new Set(chosenRows.map(row => row.id));
            setConfirmation({ dialog: { title: `移除 ${ids.size} 首歌曲`, label: '确认移除', danger: true, action: 'apply',
                message: `仅从当前听屿自建歌单「${playlist.name}」移除选中的歌曲，不会删除本地文件或第三方平台歌曲。` },
                apply: () => void run(async () => {
                    const removed = await removeOwnedPlaylistEntries(id, ids);
                    checked(new Set([...selected].filter(key => !ids.has(key))));
                    setResult(`已从当前歌单移除 ${removed} 首歌曲。`);
                }) });
        }
        if (action === 'add' && chosenRows.length) {
            onClose();
            useAddToPlaylistStore.getState().openBatch(chosenRows.map(ownedPlaybackSong));
        }
        if (action === 'queue' && chosenRows.length && onEnqueue) {
            const count = onEnqueue(chosenRows.map(ownedPlaybackSong));
            setResult(typeof count === 'number' ? `已将 ${count} 首加入播放队列。` : '已提交到播放队列。');
        }
    }} />;
}
