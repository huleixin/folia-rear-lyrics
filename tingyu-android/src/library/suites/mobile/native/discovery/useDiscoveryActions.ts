import { currentRouteSource } from '../../../../../services/mobileRouteCursor';
import { openAddToPlaylistForSong } from '../../../../../stores/useAddToPlaylistStore';
import { useRef, useState } from 'react';
import type { SongResult } from '../../../../../types';
import type { ProviderCollection } from '../../../../../types/onlineMusic';
import type { NativeHomeProps } from '../NativeHomeOverview';
import { getPlaybackSongKey, getPlaybackSourceRef } from '../../../../../utils/appPlaybackGuards';
import { removeFromHomeRecent } from '../../../../core/services/removeFromHomeRecent';
import { getSongCoverUrl } from '../../../../../services/onlineMusic/songMetadata';
import { omni } from '../../../../../services/onlineMusic/omni';
import { readDiscovery, discoveryOwner, discoverySources, requiresAccountForDiscovery } from '../../../../../services/discovery/service';
import { useDiscoverySettingsStore } from '../../../../../stores/useDiscoverySettingsStore';
import { recordDiscoveryFeedback } from '../../../../../services/discovery/preferences';
import { startDiscoveryRoaming, switchRoamingMode, endDiscoveryRoaming, type DiscoverySessionKind, type RoamingFetchMore } from '../../../../../services/discovery/roaming';
import { setStatusMessage } from '../../../../../stores/useStatusMessageStore';
import { excludeSongs, mixRoaming } from '../../../../../services/discovery/ranking';
import { useDiscoveryPreferences } from '../../../../../services/discovery/preferences';
import { songDetailOptions } from '../../../../../components/app/search/searchCollectionAdapters';
import { captureSongAction, toggleFavoriteSong } from '../../../../../services/library/songActions';

export function useDiscoveryActions(props: NativeHomeProps['props']) {
    const [notice, setNotice] = useState('');
    const [busy, setBusy] = useState(false);
    const pending = useRef(false);
    const acting = useRef(false);
    const activeMenu = useRef<object | null>(null);
    const [menu, setMenuState] = useState<{ song: SongResult; queue: SongResult[]; reason?: string; recent?: boolean } | null>(null);
    const setMenu = (next: typeof menu) => { activeMenu.current = next; setMenuState(next); };
    const [hidden, setHidden] = useState<Set<string>>(() => new Set());
    const openSongs = (title: string, songs: SongResult[], description = '', allowEmpty = false, fallbackCoverUrl?: string, snapshotVersion?: number, homeRecent = false) => {
        if (!songs.length && !allowEmpty) { setNotice('候选数据不足，请先播放或收藏一些歌曲，或启用其他推荐来源。'); return false; }
        props.onOpenGridView({ source: 'online', providerId: 'discovery', type: 'discovery',
            id: snapshotVersion === undefined ? title + ':' + Date.now() : 'home-recommendation:' + snapshotVersion,
            name: title, description, trackCount: songs.length,
            coverUrl: songs[0] ? getSongCoverUrl(songs[0]) : fallbackCoverUrl, discoveryTracks: songs, homeRecent });
        return true;
    };
    const openCollection = (collection: ProviderCollection) => props.onOpenGridView({ ...collection, source: 'online', raw: collection });
    const load = async (providerId: string, kind: 'daily' | 'fm') => {
        if (pending.current) return;
        pending.current = true; setBusy(true); setNotice('');
        const owner = discoveryOwner(providerId), selection = useDiscoverySettingsStore.getState().source;
        try {
            if (kind === 'fm') {
                const source = discoverySources().find(item => item.providerId === providerId);
                if (!source || !omni.getRecommendationCapabilities(providerId).fm) {
                    setNotice('该平台暂不支持私人 FM。');
                    return;
                }
                if (requiresAccountForDiscovery(providerId, 'fm', Boolean(source.requiresAccount)) && source.status !== 'authenticated') {
                    void props.account.startLogin(providerId);
                    return;
                }
                if (owner !== discoveryOwner(providerId) || selection !== useDiscoverySettingsStore.getState().source) return;
                // 私人 FM 必须进入真实电台集合（type: 'radio', id: 'personal_fm'），
                // 绝不走 15 分钟首页缓存或伪装为固定歌单，确保即开即播 + 增量补满 + 后台无限续播。
                props.onOpenGridView({
                    source: 'online',
                    providerId,
                    type: 'radio',
                    id: 'personal_fm',
                    name: `${omni.getProviderLabel(providerId)} · 私人 FM`,
                    description: '持续发现与自动续播',
                    isOwned: false,
                });
                return;
            }
            const result = await readDiscovery(providerId, kind);
            if (owner !== discoveryOwner(providerId) || selection !== useDiscoverySettingsStore.getState().source) return;
            if (result.status === 'login') { void props.account.startLogin(providerId); return; }
            if (result.status === 'error') { setNotice('推荐暂时无法加载，请稍后重试。'); return; }
            openSongs(omni.getProviderLabel(providerId) + ' · 每日推荐', result.songs);
        } catch { setNotice('推荐来源已变化，请重新打开。'); }
        finally { pending.current = false; setBusy(false); }
    };
    const startRecommendation = (kind: DiscoverySessionKind, songs: SongResult[], mode: Parameters<typeof switchRoamingMode>[0], fetchMore?: RoamingFetchMore, providerScope?: string) => {
        if (kind === 'roaming' && switchRoamingMode(mode, songs, providerScope)) return;
        if (!songs.length) { setNotice(kind === 'heart' ? '暂时没有可推荐的歌曲。' : '暂时没有可漫游的歌曲。'); return; }
        const seed = String(Date.now()) + ':' + Math.random();
        const mixed = mixRoaming(songs, useDiscoveryPreferences.getState().values, mode, seed, Math.max(songs.length, 60));
        startDiscoveryRoaming(
            mixed,
            (song, queue) => props.onPlaySong(song, queue, false),
            nextBatch => { props.onAddAllToQueue?.(nextBatch, { suppressToast: true }); },
            { kind, mode, fetchMore, seed, providerScope },
        );
    };
    const roam = (songs: SongResult[], mode: Parameters<typeof switchRoamingMode>[0], fetchMore?: RoamingFetchMore, providerScope?: string) =>
        startRecommendation('roaming', songs, mode, fetchMore, providerScope);
    const startHeart = (songs: SongResult[], fetchMore?: RoamingFetchMore, providerScope?: string) =>
        startRecommendation('heart', songs, 'familiar', fetchMore, providerScope);
    const menuAction = async (id: string) => {
        if (!menu || acting.current || activeMenu.current !== menu) return;
        acting.current = true;
        const { song, queue } = menu;
        const history = currentRouteSource().state;
        try {
            if (id === 'play') { endDiscoveryRoaming(false); props.onPlaySong(song, queue); }
            else if (id === 'playlist') openAddToPlaylistForSong(song);
            else if (id === 'enqueue') props.onAddSongToQueue?.(song);
            else if (id === 'removeRecent' && menu.recent) {
                await removeFromHomeRecent(song);
                setStatusMessage({ type: 'success', text: '已移除播放记录' });
            }
            else if (id === 'dislike') {
                const source = getPlaybackSourceRef(song);
                // A provider's own dislike changes its daily list; a local-only preference must not
                // claim that remote action happened.
                if (source.kind === 'online' && omni.canDislikeSong(song)) await omni.dislikeSong(song);
                recordDiscoveryFeedback(song, 'dislike'); setHidden(previous => new Set(previous).add(getPlaybackSongKey(song)));
                setStatusMessage({ type: 'success', text: '已减少这类推荐' });
            }
            else if (id === 'like') { const liked = await toggleFavoriteSong(song); setStatusMessage({ type: 'success', text: liked ? '已收藏' : '已取消收藏' }); }
            else {
                const option = songDetailOptions(song).find(item => item.row.id === id);
                if (!option) return;
                const target = captureSongAction(song);
                const collection = await option.resolve();
                if (activeMenu.current !== menu || currentRouteSource().state !== history) return;
                target.assertAccount();
                if (collection) props.onOpenGridView(collection);
                else setNotice('暂无可确认的歌手或专辑信息。');
            }
        } catch (error) {
            console.warn('[Discovery] song action failed', id, error);
            if (activeMenu.current === menu) setNotice('操作未完成，请检查账号和网络后重试。');
        } finally {
            acting.current = false;
            if (activeMenu.current === menu) setMenu(null);
        }
    };
    return { notice, setNotice, busy, menu, setMenu, openSongs, openCollection, load, roam, startHeart, menuAction, hidden,
        withoutHidden: (songs: SongResult[]) => excludeSongs(songs, hidden) };
}
