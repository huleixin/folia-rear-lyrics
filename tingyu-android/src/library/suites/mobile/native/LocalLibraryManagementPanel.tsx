import { useEffect, useMemo, useState } from 'react';
import OperationPanel from '../../../../components/shared/OperationPanel';
import type { LocalSong } from '../../../../types';
import type { NativePanelModel } from '../../../../types/nativePanels';
import { getDirHandles } from '../../../../services/db';
import { getRemovedLibraryItems, removeLibraryFolders, removeLibrarySongs, restoreLibraryItems } from '../../../../services/localLibraryRemovalService';
import { setStatusMessage } from '../../../../stores/useStatusMessageStore';
import { buildMusicFolders, type MusicFolder } from '../../../core/model/localFolderTree';

// src/library/suites/mobile/native/LocalLibraryManagementPanel.tsx
// Batch selection and recovery share the existing Compose operation panel contract.
type Mode = 'songs' | 'folders' | 'removedSongs' | 'removedFolders';
type Entry = { id: string; label: string; hint: string; disabled?: boolean };
const tabs: Array<{ id: Mode; label: string }> = [
    { id: 'songs', label: '移除歌曲' }, { id: 'folders', label: '移除文件夹' },
    { id: 'removedSongs', label: '已移除歌曲' }, { id: 'removedFolders', label: '已移除文件夹' },
];
const flatten = (folder: MusicFolder): Entry[] => [...folder.children.values()].flatMap(child => [
    { id: child.path, label: child.name, hint: child.path + ' · ' + child.count + ' 首' }, ...flatten(child),
]);
export default function LocalLibraryManagementPanel({ songs, initialMode = 'songs', folderPath, onClose, onRescan }: {
    songs: LocalSong[]; initialMode?: Mode; folderPath?: string; onClose(): void; onRescan(): Promise<unknown>;
}) {
    const [mode, setMode] = useState<Mode>(folderPath ? 'folders' : initialMode);
    const [removed, setRemoved] = useState<Awaited<ReturnType<typeof getRemovedLibraryItems>>>({ songs: [], folders: [] });
    const [roots, setRoots] = useState<string[]>([]);
    const [query, setQuery] = useState('');
    const [selected, setSelected] = useState<Set<string>>(new Set(folderPath ? [folderPath] : []));
    const [page, setPage] = useState(0);
    const [pending, setPending] = useState<'apply' | 'reimport' | null>(folderPath ? 'apply' : null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        let live = true;
        void Promise.all([getRemovedLibraryItems(), getDirHandles()]).then(([items, handles]) => {
            if (live) { setRemoved(items); setRoots(Object.keys(handles || {})); }
        }).catch(error => { if (live) setError(String(error)); });
        return () => { live = false; };
    }, [songs, revision]);
    const restoring = mode.startsWith('removed');
    const folders = mode === 'folders' || mode === 'removedFolders';
    const entries = useMemo<Entry[]>(() => {
        if (mode === 'removedFolders') return removed.folders.map(rule => ({ id: rule.path, label: rule.path, hint: rule.count + ' 首 · 可恢复并重新扫描' }));
        if (mode === 'folders') {
            const list = flatten(buildMusicFolders(songs));
            for (const root of roots) if (!list.some(item => item.id === root) && !removed.folders.some(rule => rule.path === root)) list.push({ id: root, label: root, hint: '导入目录' });
            return list;
        }
        return (mode === 'songs' ? songs : removed.songs).map(song => ({ id: song.id, label: song.title || song.fileName,
            hint: (song.sourcePath || song.folderName || song.filePath) + (song.excludedFolderPaths?.length ? ' · 请先恢复所属文件夹' : ''),
            disabled: restoring && Boolean(song.excludedFolderPaths?.length) }));
    }, [mode, removed, songs, roots, restoring]);
    const filtered = entries.filter(item => !query || (item.label + ' ' + item.hint).toLocaleLowerCase().includes(query.toLocaleLowerCase()));
    const ids = [...selected];
    const apply = async () => {
        if (busy) return;
        setBusy(true); setError('');
        try {
            if (restoring) {
                await restoreLibraryItems(folders ? [] : ids, folders ? ids : []);
                if (pending === 'reimport') await onRescan();
            } else if (folders) await removeLibraryFolders(ids);
            else await removeLibrarySongs(ids);
            setStatusMessage({ type: 'success', text: restoring ? '已恢复资料库项目' : '已从资料库移除，源文件保留' });
            setSelected(new Set()); setPage(0); setPending(null); setRevision(value => value + 1);
            if (folderPath) onClose();
        } catch (error) { setError(error instanceof Error ? error.message : String(error)); }
        finally { setBusy(false); }
    };
    const panel: NativePanelModel = {
        title: pending ? (restoring ? '恢复项目' : folders ? '移除文件夹' : '移除歌曲') : '本地资料库管理', busy, error,
        subtitle: '仅移除资料库记录，保留手机源文件、收藏、历史及歌单关联。',
        blocks: pending ? [{ kind: 'confirm', id: 'confirm', message: restoring
            ? '恢复选中的 ' + ids.length + ' 个项目' + (pending === 'reimport' ? '并重新扫描？' : '？')
            : '移除选中的 ' + ids.length + ' 个项目？移除后不会被自动扫描加回，可在已移除项目中恢复。', confirmLabel: restoring ? '恢复' : '移除', cancelLabel: '取消', tone: restoring ? 'default' : 'danger' }]
            : [
                { kind: 'tabs', id: 'mode', items: tabs.map(tab => ({ ...tab, selected: tab.id === mode })) },
                { kind: 'input', id: 'search', value: query, placeholder: '搜索名称或完整路径', confirmLabel: '搜索' },
                { kind: 'actions', id: 'selection', items: [
                    { id: 'selectAll', label: '全选当前搜索结果', hint: '已选 ' + selected.size + ' / ' + filtered.length },
                    { id: 'clear', label: '取消选择', disabled: !selected.size },
                    { id: 'apply', label: restoring ? '恢复选中项目' : '移除选中项目', tone: restoring ? 'default' : 'danger', disabled: !selected.size },
                    ...(restoring ? [{ id: 'reimport', label: '恢复并重新导入', hint: '恢复记录后重新扫描可访问音频', disabled: !selected.size }] : []),
                ] },
                { kind: 'actions', id: 'entries', items: filtered.slice(page * 100, page * 100 + 100).map((entry, index) => ({ ...entry, id: 'entry:' + (page * 100 + index), selected: selected.has(entry.id), icon: selected.has(entry.id) ? 'check' : folders ? 'folder-open' : 'music2' })) },
                { kind: 'actions', id: 'pages', items: [
                    { id: 'previous', label: '上一页', disabled: page === 0 },
                    { id: 'next', label: '下一页', disabled: (page + 1) * 100 >= filtered.length },
                ] },
                { kind: 'note', id: 'empty', text: filtered.length ? '第 ' + (page + 1) + ' 页 · 共 ' + filtered.length + ' 项' : '暂无项目' },
            ],
    };
    return <OperationPanel id="local-library-management" panel={panel} onClose={() => { if (!busy) onClose(); }} onAction={(id, payload) => {
        if (busy) return;
        if (id === 'confirm') { void apply(); return; }
        if (id === 'mode' && tabs.some(tab => tab.id === payload?.text)) { setMode(payload!.text as Mode); setSelected(new Set()); setPage(0); setQuery(''); }
        if (id === 'search') { setQuery(payload?.text || ''); setPage(0); }
        if (id === 'clear') setSelected(new Set());
        if (id === 'selectAll') setSelected(new Set(filtered.filter(entry => !entry.disabled).map(entry => entry.id)));
        if (id === 'apply' || id === 'reimport') setPending(id);
        if (id === 'next') setPage(value => value + 1);
        if (id === 'previous') setPage(value => Math.max(0, value - 1));
        if (id.startsWith('entry:')) {
            const entry = filtered[Number(id.slice(6))];
            if (!entry || entry.disabled) return;
            setSelected(previous => { const next = new Set(previous); if (next.has(entry.id)) next.delete(entry.id); else next.add(entry.id); return next; });
        }
    }} />;
}
