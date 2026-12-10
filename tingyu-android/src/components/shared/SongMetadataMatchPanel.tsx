import { useEffect, useMemo, useRef, useState } from 'react';
import type { SongResult } from '../../types';
import { omni } from '../../services/onlineMusic/omni';
import { getSongArtistLabel, getSongDurationMs } from '../../services/onlineMusic/songMetadata';
import { searchOnlineMetadata, type OnlineMetadataCandidate, type OnlineMetadataSource } from '../../services/onlineMetadataSearchService';
import { buildLyricSearchQuery } from '../../utils/lyrics/searchQuery';
import { formatTime } from '../../utils/appPlaybackHelpers';
import { useOnlineProviderAccountStore } from '../../stores/useOnlineProviderAccountStore';
import OperationPanel from './OperationPanel';
import { songPanelHeader } from './songOperationMenu';

const sources: OnlineMetadataSource[] = ['netease', 'qq', 'kugou'];
let nextMatchRequest = 0;
const accountScope = (id: OnlineMetadataSource) => {
    const account = useOnlineProviderAccountStore.getState().accounts[id];
    return account?.user ? String(account.user.id) : '';
};

export default function SongMetadataMatchPanel({ song, platform, onConfirm, onClose }: {
    song: SongResult;
    platform: string;
    onConfirm: (candidate: SongResult, assertCurrent: () => void) => Promise<void>;
    onClose: () => void;
}) {
    const [source, setSource] = useState<OnlineMetadataSource>('netease');
    const [retry, setRetry] = useState(0);
    const scope = useOnlineProviderAccountStore(state => String(state.accounts[source]?.user?.id ?? ''));
    const [response, setResult] = useState<{ generation: number; source: OnlineMetadataSource; scope: string; retry: number; song: SongResult; candidates: OnlineMetadataCandidate[]; failed: boolean } | null>(null);
    const result = response?.source === source && response.scope === scope && response.retry === retry && response.song === song ? response : null;
    const [selected, setSelected] = useState<OnlineMetadataCandidate | null>(null);
    const selection = result?.candidates.includes(selected!) ? selected : null;
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const saveLock = useRef(false);
    const mounted = useRef(false);
    const target = useMemo(() => ({ title: song.name, artist: getSongArtistLabel(song),
        album: song.album?.name, durationMs: getSongDurationMs(song) }), [song]);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    useEffect(() => {
        const controller = new AbortController();
        const request = { generation: ++nextMatchRequest, source, scope, retry, song };
        const isCurrent = () => !controller.signal.aborted && scope === accountScope(source);
        const query = buildLyricSearchQuery(target.title, target.artist, target.album);
        void searchOnlineMetadata(source, query, target, { signal: controller.signal }).then(candidates => {
            const valid = candidates.filter(item => {
                const ref = item.raw.sourceRef;
                return item.titleMatched && ref?.kind === 'online' && ref.providerId === source && !!ref.mediaId;
            });
            if (isCurrent()) setResult({ ...request, candidates: valid, failed: false });
        }, error => {
            if (!isCurrent()) return;
            console.warn('[SongMetadataMatch] Candidate search failed', source, error);
            setResult({ ...request, candidates: [], failed: true });
        });
        return () => controller.abort();
    }, [source, scope, retry, song, target]);

    const keyFor = (item: OnlineMetadataCandidate) => JSON.stringify([result?.generation, String(item.songId)]);

    return <OperationPanel id="song-metadata-match" onClose={onClose} panel={{
        ...songPanelHeader(song, platform), title: '匹配歌曲信息',
        subtitle: [song.name, getSongArtistLabel(song), platform].filter(Boolean).join(' · '),
        busy: saving,
        error,
        blocks: selection ? [
            { kind: 'confirm', id: 'confirm', message: 
                '将「' + selection.title + '」关联为备用来源，当前播放来源保持不变。', confirmLabel: '确认关联', cancelLabel: '取消' },
        ] : [
            { kind: 'tabs', id: 'platforms', items: sources.map(id => ({ id: 'source:' + id, label: omni.getProviderLabel(id), selected: source === id })) },
            { kind: 'cards', id: 'candidates', loading: result === null,
                emptyText: result?.failed ? '搜索失败，请检查网络或稍后重试' : '没有找到匹配歌曲，可尝试其他平台',
                emptyTone: result?.failed ? 'error' : undefined,
                retryActionId: result?.failed ? 'retry' : undefined, retryLabel: '重试',
                items: (result?.candidates ?? []).map(item => ({ id: 'candidate:' + keyFor(item), title: item.title,
                    subtitle: [item.artists.map(artist => artist.name).join('、'), item.album?.name].filter(Boolean).join(' · '),
                    coverUrl: item.coverUrl, badge: item.durationMs > 0 ? formatTime(item.durationMs / 1000) : undefined })) },
        ],
    }} onAction={id => {
        if (saveLock.current) return;
        const next = sources.find(source => id === 'source:' + source);
        if (next && next !== source) { setResult(null); setSource(next); return; }
        if (id === 'retry') { setResult(null); setRetry(value => value + 1); return; }
        if (id.startsWith('candidate:')) { setSelected(result?.candidates.find(item => keyFor(item) === id.slice(10)) ?? null); return; }
        if (id !== 'confirm' || !selection) return;
        saveLock.current = true;
        setSaving(true);
        setError('');
        const assertCurrent = () => {
            if (!mounted.current || scope !== accountScope(source)) throw new Error('匹配会话已失效');
        };
        void onConfirm(selection.raw, assertCurrent).then(() => { if (mounted.current) onClose(); }, error => {
            console.warn('[SongMetadataMatch] Could not link candidate', error);
            if (mounted.current) setError('无法保存关联，歌曲来源或账号可能已变化');
        }).finally(() => { saveLock.current = false; if (mounted.current) setSaving(false); });
    }} />;
}
