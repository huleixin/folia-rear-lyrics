import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useShallow } from 'zustand/react/shallow';
import OperationPanel from '../shared/OperationPanel';
import { addOwnedPlaylistTracks, createOwnedPlaylist, playlistResultText, prepareOwnedPlaylistTracks, useOwnedPlaylistSettings, watchOwnedPlaylists } from '../../services/ownedPlaylistService';
import { peekOwnedCoverDataUrl, readOwnedCoverDataUrl } from '../../services/ownedPlaylistFiles';
import type { LocalPlaylist } from '../../types';
import type { OwnedPlaylist } from '../../types/ownedPlaylists';
import type { ProviderCollection } from '../../types/onlineMusic';
import type { NativePanelActionRow, NativePanelBlock } from '../../types/nativePanels';
import { getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import { omni } from '../../services/onlineMusic/omni';
import { selectDisplaySong, usePlaybackStore } from '../../stores/usePlaybackStore';
import { useAddToPlaylistStore } from '../../stores/useAddToPlaylistStore';
import { setStatusMessage } from '../../stores/useStatusMessageStore';
import { useOnlineProviderAccountStore } from '../../stores/useOnlineProviderAccountStore';
import { assertSongAction, addTargetToPlaylist, createTargetPlaylist } from '../../services/library/songActions';

type AddToPlaylistHostProps = {
    isDaylight: boolean;
    localPlaylists: LocalPlaylist[];
    onlinePlaylists: ProviderCollection[];
    onAddCurrentSongToOnlinePlaylist: (playlist: ProviderCollection) => Promise<void>;
    onAddCurrentSongToNavidromePlaylist: (playlistId: string) => Promise<void>;
    onCreateCurrentNavidromePlaylist: (name: string) => Promise<void>;
};

type PlaylistEntry = { id: string; name: string; count: number; image?: string; contains?: boolean };
type Directory = { entries: PlaylistEntry[]; loading: boolean; error?: string };
const emptyDirectory: Directory = { entries: [], loading: false };
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);

export const AddToPlaylistHost: React.FC<AddToPlaylistHostProps> = ({ localPlaylists }) => {
    const { t } = useTranslation();
    const current = usePlaybackStore(selectDisplaySong);
    const { isOpen, close, setAvailability, targetSong, actionTarget, batch } = useAddToPlaylistStore(useShallow(state => ({
        isOpen: state.isOpen, close: state.close, setAvailability: state.setAvailability,
        targetSong: state.targetSong, actionTarget: state.actionTarget, batch: state.batch,
    })));
    const ownedEnabled = useOwnedPlaylistSettings(state => state.enabled);
    const [original, setOriginal] = useState(false);
    const [creating, setCreating] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const submitting = useRef(false);
    const [owned, setOwned] = useState<{ items: OwnedPlaylist[]; loading: boolean; error?: string }>({ items: [], loading: true });
    const [remote, setRemote] = useState<Directory>(emptyDirectory);
    const [, updateCovers] = useState(0);
    useEffect(() => { setOriginal(false); setCreating(false); setError(''); }, [isOpen, actionTarget, batch]);

    // Availability follows playback; an open picker and every write use only its captured target.
    const currentSource = current && getPlaybackSourceRef(current);
    const currentApplicable = Boolean(currentSource && currentSource.kind !== 'stage');
    const currentCanAdd = Boolean(current && currentSource && (currentSource.kind === 'local' || currentSource.kind === 'navidrome'
        || (currentSource.kind === 'online' && omni.canAddSongToPlaylist(current))));
    const currentAccount = useOnlineProviderAccountStore(state => currentSource?.kind === 'online' ? state.accounts[currentSource.providerId] : undefined);
    useEffect(() => {
        setAvailability({ isApplicable: currentApplicable, canAdd: currentApplicable && (currentCanAdd || ownedEnabled) });
    }, [currentApplicable, currentCanAdd, ownedEnabled, setAvailability, currentAccount]);
    const song = targetSong;
    const source = song && getPlaybackSourceRef(song);
    const localId = source?.kind === 'local' ? String(source.mediaId) : undefined;
    const providerId = source?.kind === 'online' ? source.providerId : undefined;
    const navidrome = source?.kind === 'navidrome';
    const accountStatus = useOnlineProviderAccountStore(state => providerId ? state.accounts[providerId]?.status : undefined);
    const canAddOnline = Boolean(song && providerId && omni.canAddSongToPlaylist(song));
    const canCreateOriginal = Boolean(localId || navidrome);
    const platform = providerId ? omni.getProviderLabel(providerId) : navidrome ? '服务器歌单' : '本地文件歌单';
    const useOriginal = original || !ownedEnabled;

    useEffect(() => {
        if (!isOpen || !ownedEnabled) return;
        setOwned({ items: [], loading: true });
        const sub = watchOwnedPlaylists().subscribe({
            next: items => setOwned({ items, loading: false }),
            error: reason => setOwned({ items: [], loading: false, error: errorText(reason) }),
        });
        return () => sub.unsubscribe();
    }, [isOpen, ownedEnabled]);
    useEffect(() => {
        if (!isOpen || useOriginal) return;
        const missing = owned.items.flatMap(playlist => playlist.customCover && !peekOwnedCoverDataUrl(playlist.customCover) ? [playlist.customCover] : []);
        if (!missing.length) return;
        let fresh = true;
        void Promise.allSettled(missing.map(readOwnedCoverDataUrl)).then(() => { if (fresh) updateCovers(tick => tick + 1); });
        return () => { fresh = false; };
    }, [isOpen, owned.items, useOriginal]);

    useEffect(() => {
        if (!isOpen || !useOriginal || !actionTarget || !song || (!navidrome && !providerId)) return;
        let fresh = true;
        setRemote({ entries: [], loading: true });
        const load = async (): Promise<PlaylistEntry[]> => {
            if (providerId && !canAddOnline) throw new Error(t('status.providerPlaylistMutationUnavailable', { provider: platform }));
            assertSongAction(actionTarget);
            if (providerId) {
                await omni.refreshProviderPlaylists(providerId);
                assertSongAction(actionTarget);
                return omni.getPlaylistsForSong(song).filter(item => item.providerId === providerId).map(item => ({
                    id: String(item.id), name: item.name, count: item.trackCount ?? 0, image: item.coverUrl,
                }));
            }
            const { getNavidromeConfig, navidromeApi } = await import('../../services/navidromeService');
            const config = getNavidromeConfig();
            if (!config) throw new Error('音乐服务器未配置');
            const playlists = await navidromeApi.getPlaylists(config);
            assertSongAction(actionTarget);
            return playlists.filter(item => item.owner === config.username).map(item => ({
                id: item.id, name: item.name, count: item.songCount,
                image: item.coverArt ? navidromeApi.getCoverArtUrl(config, item.coverArt, 96) : undefined,
            }));
        };
        void load().then(entries => { if (fresh) setRemote({ entries, loading: false }); }, reason => {
            if (fresh) setRemote({ entries: [], loading: false, error: errorText(reason) });
        });
        return () => { fresh = false; };
    }, [isOpen, useOriginal, actionTarget, song, navidrome, providerId, canAddOnline, accountStatus, platform, t]);

    const directory: Directory = !useOriginal ? { loading: owned.loading, error: owned.error, entries: owned.items.map(item => ({
        id: item.id, name: item.name, count: item.trackCount,
        image: peekOwnedCoverDataUrl(item.customCover) ?? item.inheritedCover ?? item.firstTrackCover,
    })) } : localId ? { loading: false, entries: localPlaylists.map(item => ({
        id: item.id, name: item.name, count: item.songIds.length, contains: item.songIds.includes(localId),
    })) } : remote;

    const save = async (entry?: PlaylistEntry, name?: string) => {
        if (!song || submitting.current) return;
        submitting.current = true;
        setBusy(true);
        setError('');
        try {
            if (!useOriginal) {
                const inputs = await prepareOwnedPlaylistTracks(batch ?? [song]);
                const result = name ? (await createOwnedPlaylist({ name }, inputs)).result : await addOwnedPlaylistTracks(entry!.id, inputs);
                if (result.failed) throw new Error(playlistResultText(result));
                const duplicate = result.skipped > 0 && !result.added && !result.linked && !result.merged;
                setStatusMessage({ type: duplicate ? 'info' : 'success', text: batch ? playlistResultText(result)
                    : t(duplicate ? 'localMusic.songAlreadyInPlaylist' : 'localMusic.addedToPlaylist', { name: name ?? entry!.name }) });
            } else {
                if (!actionTarget) throw new Error('找不到要添加的歌曲，请重新打开面板');
                if (name) await createTargetPlaylist(actionTarget, name);
                else if (!entry!.contains) await addTargetToPlaylist(actionTarget, entry!.id);
                setStatusMessage({ type: entry?.contains ? 'info' : 'success', text: t(entry?.contains ? 'localMusic.songAlreadyInPlaylist' : 'localMusic.addedToPlaylist', { name: name ?? entry!.name }) });
            }
            close();
        } catch (reason) { setError(errorText(reason)); }
        finally { submitting.current = false; setBusy(false); }
    };

    const label = useOriginal ? platform : '我的歌单';
    const items: NativePanelActionRow[] = directory.entries.map(item => ({
        id: 'pick:' + item.id, label: item.name, hint: item.count + ' 首', image: item.image,
        icon: 'list-music', badge: item.contains ? '已包含' : undefined,
    }));
    const blocks: NativePanelBlock[] = creating ? [{
        kind: 'input', id: 'create-name', label: '歌单名称', value: '', confirmLabel: '创建并添加',
    }] : [
        { kind: 'actions', id: 'playlists', label, items: [
            ...(!useOriginal || canCreateOriginal ? [{ id: 'new', label: '新建歌单', icon: 'plus', disclosure: true }] : []),
            ...items,
        ] },
        ...(!items.length ? [{ kind: 'note' as const, id: 'playlist-status', tone: directory.error ? 'error' as const : 'muted' as const, text: directory.error ?? (directory.loading ? '正在读取歌单…' : '暂无可添加的歌单') }] : []),
        ...(!batch && ownedEnabled && (useOriginal || canAddOnline || canCreateOriginal) ? [{
            kind: 'actions' as const, id: 'source', items: [{ id: 'source', label: useOriginal ? '我的歌单' : providerId ? '原平台歌单 · ' + platform : platform, icon: 'list-music', disclosure: true, dividerBefore: true }],
        }] : []),
    ];
    return <OperationPanel id="add-owned-playlist" panel={isOpen && song ? {
        kind: 'sheet', title: t('localMusic.addToPlaylist'), dragHandle: true, busy, error,
        subtitle: batch ? batch.length + ' 首歌曲' : song.name,
        headerAction: creating ? { id: 'back-to-playlists', label: '返回列表' } : undefined,
        blocks,
    } : null} preventDismiss={busy} onClose={close} onAction={(id, payload) => {
        if (submitting.current) return;
        if (id === 'back-to-playlists') { setCreating(false); setError(''); }
        else if (id === 'new') { setCreating(true); setError(''); }
        else if (id === 'source') { setOriginal(!original); setError(''); }
        else if (id === 'create-name' && payload?.text?.trim()) void save(undefined, payload.text.trim());
        else if (id.startsWith('pick:')) {
            const entry = directory.entries.find(item => item.id === id.slice(5));
            if (entry) void save(entry);
        }
    }} />;
};

export default AddToPlaylistHost;
