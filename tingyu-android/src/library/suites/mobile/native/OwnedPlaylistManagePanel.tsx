import React, { useEffect, useMemo, useRef, useState } from 'react';
import OperationPanel from '../../../../components/shared/OperationPanel';
import type { NativePanelBlock } from '../../../../types/nativePanels';
import { changeOwnedPlaylistSource, deleteOwnedPlaylist, duplicateOwnedPlaylist, editOwnedPlaylist,
    moveOwnedPlaylistEntry, watchOwnedPlaylist } from '../../../../services/ownedPlaylistService';
import type { OwnedPlaylist, OwnedPlaylistEntry } from '../../../../types/ownedPlaylists';
import { primaryPlaylistSource } from '../../../../services/ownedPlaylistTracks';
import { peekOwnedCoverDataUrl, pickOwnedPlaylistFile, playlistSourceThumbnail, readOwnedCoverDataUrl } from '../../../../services/ownedPlaylistFiles';
import { musicSourceLabel, songSourceId, songSourceLabel } from '../../../../services/onlineMusic/songSourcePresentation';
import { absolutePageImage } from '../../../../services/nativePages';
import { nativeCoverThumbnail } from '../../../../services/nativeCoverThumbnail';
import type { SongResult } from '../../../../types';
import OwnedPlaylistSelectionPage from './OwnedPlaylistSelectionPage';
import { playlistActionBlocks, playlistPanelHeader } from '../../../../components/shared/playlistOperationMenu';

type Mode = 'main' | 'edit' | 'sources' | 'remove' | 'delete' | 'scan';
const EMPTY_ENTRIES: OwnedPlaylistEntry[] = [];
type EditDraft = {
    name: string;
    description: string;
    cover?: { blob: Blob; preview: string } | null;
};

export default function OwnedPlaylistManagePanel({ id, entryId, onClose, onImport, onDeleted, onEnqueue }: {
    id: string; entryId?: string; onClose: () => void; onImport: () => void; onDeleted: () => void;
    onEnqueue?: (tracks: SongResult[]) => number | void;
}) {
    const [mode, setMode] = useState<Mode>(entryId ? 'sources' : 'main');
    const [record, setRecord] = useState<{ playlist: OwnedPlaylist | undefined; entries: OwnedPlaylistEntry[] }>();
    const [initialEntry, setInitialEntry] = useState<string>();
    const [draft, setDraft] = useState<EditDraft>();
    const editVisit = useRef(0);
    const [picking, setPicking] = useState(false);
    useEffect(() => () => { editVisit.current += 1; }, []);
    const [busy, setBusy] = useState(false);
    const pending = useRef(false);
    const [error, setError] = useState('');

    useEffect(() => {
        const sub = watchOwnedPlaylist(id).subscribe({ next: setRecord, error: () => setError('无法读取我的歌单') });
        return () => sub.unsubscribe();
    }, [id]);
    const playlist = record?.playlist;
    const rows = record?.entries ?? EMPTY_ENTRIES;
    const [coverPreview, setCoverPreview] = useState<{ blob: Blob; url: string }>();
    const coverBlob = playlist?.customCover;
    const cachedCover = peekOwnedCoverDataUrl(coverBlob);
    useEffect(() => {
        if (!coverBlob || cachedCover && cachedCover.length <= 180_000) return;
        let alive = true;
        void readOwnedCoverDataUrl(coverBlob)
            .then(url => url.length > 180_000 ? nativeCoverThumbnail(url) : url)
            .then(url => { if (alive) setCoverPreview({ blob: coverBlob, url }); });
        return () => { alive = false; };
    }, [coverBlob, cachedCover]);
    const sourceCount = useMemo(
        () => new Set(rows.flatMap(row => row.sources.map(source => songSourceId(source.song)))).size,
        [rows],
    );
    const customPreview = cachedCover && cachedCover.length <= 180_000 ? cachedCover
        : coverPreview && coverPreview.blob === coverBlob ? coverPreview.url : undefined;
    const coverImage = absolutePageImage(customPreview || playlist?.inheritedCover || playlist?.firstTrackCover);
    const byId = useMemo(() => new Map(rows.map(row => [row.id, row])), [rows]);
    const entry = entryId ? byId.get(entryId) : undefined;
    const go = (next: Mode) => { setMode(next); setError(''); };
    const beginEdit = () => {
        if (!playlist) return;
        editVisit.current += 1;
        setDraft({ name: playlist.name, description: playlist.description });
        go('edit');
    };
    const beginRemove = (preselected?: string) => { setInitialEntry(preselected); go('remove'); };
    const run = async (action: () => Promise<unknown>, after?: () => void) => {
        if (pending.current) return;
        pending.current = true;
        setBusy(true); setError('');
        try { await action(); after?.(); }
        catch (e) { setError(e instanceof Error ? e.message : '操作失败'); }
        finally { pending.current = false; setBusy(false); }
    };
    const blocks: NativePanelBlock[] = [];
    if (mode === 'main') blocks.push(...playlistActionBlocks([
        { id: 'edit', label: '编辑歌单', icon: 'pencil', disclosure: true },
        { id: 'import', label: '导入歌曲', icon: 'download', disclosure: true },
        { id: 'copy', label: '复制歌单', icon: 'copy' },
        { id: 'remove', label: '批量管理歌曲', icon: 'list-checks', disclosure: true, disabled: !rows.length },
        { id: 'scan', label: '智能去重', icon: 'list-filter', disclosure: true, disabled: rows.length < 2 },
        { id: 'delete', label: '删除歌单', icon: 'trash-2', tone: 'danger', dividerBefore: true, disclosure: true },
    ]));
    if (mode === 'edit' && playlist && draft) blocks.push(
        {
            id: 'edit-form',
            kind: 'form',
            fields: [
                { id: 'name', label: '歌单名称', value: draft.name, placeholder: '输入歌单名称', required: true },
                { id: 'description', label: '简介（选填）', value: draft.description, placeholder: '添加歌单简介', multiline: true },
            ],
            submitLabel: '保存修改',
            cover: {
                image: draft.cover === undefined ? coverImage
                    : draft.cover === null ? absolutePageImage(playlist.firstTrackCover) : draft.cover.preview,
                changeLabel: '更换封面',
                resetLabel: draft.cover === undefined
                    ? playlist.customCover || playlist.inheritedCover ? '恢复自动封面' : undefined
                    : draft.cover ? '恢复自动封面' : undefined,
            },
        },
    );
    if (mode === 'sources' && entry) blocks.push(
        { id: 'sources', kind: 'actions', label: '选择主播放来源', items: entry.sources.map((source, index) => ({
            id: 'primary:' + index, label: songSourceLabel(source.song), selected: entry.primaryIdentity === source.identity,
            hint: [entry.primaryIdentity === source.identity ? '主播放来源' : '备用来源 · 播放状态未验证',
                ...source.origins.map(origin => `原添加来源: ${musicSourceLabel(origin.source)} · ${origin.name}`)].join(' · '),
        })) },
        ...(entry.sources.length > 1 ? [{ id: 'remove-source', kind: 'select' as const, label: '移除备用来源', value: '',
            options: entry.sources.flatMap((source, index) => source.identity === entry.primaryIdentity ? []
                : [{ value: String(index), label: songSourceLabel(source.song) }]) }] : []),
        { id: 'ordering', kind: 'actions', compact: true, items: [
            { id: 'up', label: '上移', icon: 'arrow-up', disabled: rows[0]?.id === entryId },
            { id: 'down', label: '下移', icon: 'arrow-down', disabled: rows.at(-1)?.id === entryId }] },
        ...playlistActionBlocks([{ id: 'remove-one', label: '从当前歌单移除', icon: 'trash-2', tone: 'danger' }]),
    );
    if (mode === 'delete') blocks.push({ id: 'confirm-delete', kind: 'confirm', tone: 'danger',
        message: '删除这张歌单及其中的歌曲关联？', confirmLabel: '删除' });
    if ((mode === 'remove' || mode === 'scan') && record?.playlist) return (
        <OwnedPlaylistSelectionPage id={id} mode={mode} playlist={record.playlist} rows={rows}
            initialEntry={initialEntry} onEnqueue={onEnqueue} onClose={onClose} />
    );
    const panelTitle = mode === 'sources'
        ? (entry ? primaryPlaylistSource(entry).song.name : '音乐来源')
        : mode === 'edit' ? '编辑歌单' : playlist?.name ?? '我的歌单';
    const panelSubtitle = mode === 'main' && playlist
        ? (rows.length > 0 && sourceCount > 0 ? `${rows.length} 首歌曲 · ${sourceCount} 个音乐来源` : `${rows.length} 首歌曲`)
        : undefined;
    return <OperationPanel id="owned-playlist-manage" panel={{
        ...playlistPanelHeader({ name: panelTitle, cover: mode === 'main' ? coverImage : undefined }),
        subtitle: panelSubtitle,
        image: mode === 'main' ? coverImage : undefined,
        dragHandle: true,
        blocks: playlist ? blocks : [], busy: busy || picking, error,
    }}
        onClose={() => { editVisit.current += 1; onClose(); }} onAction={(action, payload) => {
            if (!playlist || busy || picking) return;
            if (action === 'edit') beginEdit();
            if (action === 'remove') beginRemove();
            if (action === 'scan' || action === 'delete' || action === 'main') go(action);
            if (action === 'import') onImport();
            if (action === 'copy') void run(() => duplicateOwnedPlaylist(id), onClose);
            if (mode === 'edit' && draft && (action === 'edit-form' || action === 'auto' || action === 'cover')) {
                const values = payload?.text ? JSON.parse(payload.text) as Pick<EditDraft, 'name' | 'description'> : draft;
                if (action === 'edit-form') {
                    void run(() => editOwnedPlaylist(id, {
                        name: values.name, description: values.description,
                        customCover: draft.cover === null ? null : draft.cover?.blob,
                    }), onClose);
                } else if (action === 'auto') {
                    setDraft({ ...draft, ...values, cover: null });
                } else {
                    setDraft({ ...draft, ...values });
                    const visit = editVisit.current;
                    setPicking(true); setError('');
                    void pickOwnedPlaylistFile('image/*').then(async file => {
                        if (!file || visit !== editVisit.current) return;
                        const blob = await playlistSourceThumbnail(file);
                        const preview = await readOwnedCoverDataUrl(blob);
                        if (!preview || preview.length > 180_000) throw new Error('无法生成封面预览，请选择其他图片');
                        if (visit === editVisit.current) setDraft(current => current && { ...current, cover: { blob, preview } });
                    }).catch(e => {
                        if (visit === editVisit.current) setError(e instanceof Error ? e.message : '无法读取封面图片');
                    }).finally(() => { if (visit === editVisit.current) setPicking(false); });
                }
            }
            if (action === 'confirm-delete') void run(() => deleteOwnedPlaylist(id), onDeleted);
            if (!entry) return;
            if (action === 'up' || action === 'down') void run(() => moveOwnedPlaylistEntry(id, entry.id, action === 'up' ? -1 : 1));
            if (action === 'remove-one') beginRemove(entry.id);
            const source = entry.sources[Number(action.startsWith('primary:') ? action.slice(8) : payload?.text)];
            if (source && (action.startsWith('primary:') || action === 'remove-source')) {
                void run(() => changeOwnedPlaylistSource(id, entry.id, source.identity, action === 'remove-source'));
            }
        }} />;
}

