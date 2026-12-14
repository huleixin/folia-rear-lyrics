import type { SongResult } from '../../types';
import type { AudioQualityPreference, OmniAudioSource } from '../../types/onlineMusic';
import { createProviderSongMetadata } from '../../utils/songMetadata';
import { getPlaybackSongKey, getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import { toPlayableAudioUrl } from '../../utils/appPlaybackHelpers';
import { getProviderPlaybackCooldown } from '../playbackRecovery/providerPlaybackCooldown';
import { useSourceRelaySettings } from '../../stores/useSourceRelaySettings';
import { useOnlineProviderAccountStore } from '../../stores/useOnlineProviderAccountStore';
import { noteOnlinePlaybackOutcome } from '../../utils/onlinePlaybackDiagnostics';
import { accountActionEpoch } from './accountActionScope';

// src/services/onlineMusic/playbackFallback.ts
// Cross-provider playback keeps catalog identity and likes tied to the original song.
export const normalizeRecordingText = (value: string): string => value.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');

export function matchesPlaybackRecording(original: SongResult, candidate: SongResult): boolean {
    const a = createProviderSongMetadata(original), b = createProviderSongMetadata(candidate);
    const artists = (data: typeof a) => new Set(data.artists.map(artist => normalizeRecordingText(artist.name)).filter(Boolean));
    const left = artists(a), right = artists(b);
    const title = normalizeRecordingText(original.name);
    const version = (name: string) => (name.normalize('NFKC').toLowerCase()
        .match(/\b(?:live|remix|cover|instrumental|karaoke|acoustic|demo|take|remaster(?:ed)?|radio edit)\b|现场|演唱会|翻唱|伴奏|纯音乐|重制|混音|重录|不插电/g) ?? []).sort().join(',');
    if (!title || version(original.name) !== version(candidate.name)) return false;
    const isrc = (song: SongResult) => {
        const ref = getPlaybackSourceRef(song);
        if (ref.kind !== 'online' || ref.variant) return '';
        const value = String(ref.providerData?.isrc ?? ref.providerData?.ISRC ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
        return /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(value) ? value : '';
    };
    const aIsrc = isrc(original), bIsrc = isrc(candidate);
    if (aIsrc && bIsrc && aIsrc !== bIsrc) return false;
    const sameAlbum = !!a.album.name && normalizeRecordingText(a.album.name) === normalizeRecordingText(b.album.name);
    if(!sameAlbum&&(!aIsrc||aIsrc!==bIsrc)&&version(a.album.name)!==version(b.album.name))return false;
    return (title === normalizeRecordingText(candidate.name) || (!!aIsrc && aIsrc === bIsrc))
        && left.size > 0 && left.size === right.size && [...left].every(name => right.has(name))
        && a.durationMs > 0 && b.durationMs > 0 && Math.abs(a.durationMs - b.durationMs)
            <= (sameAlbum || (aIsrc && aIsrc === bIsrc) ? Math.min(5000, a.durationMs * .03) : Math.min(2200, a.durationMs * .02));
}

export function playbackUrlIdentity(url: string): string {
    try {
        const parsed = new URL(url);
        return /^https?:$/.test(parsed.protocol) ? parsed.origin + parsed.pathname : url;
    } catch { return url; }
}

export interface PlaybackSourceOptions {
    isCurrent?: () => boolean;
    excludedUrls?: ReadonlySet<string>;
    skipPrimary?: boolean;
    sameProvider?: boolean;
    exactQuality?: boolean;
    playbackCandidate?: SongResult;
    playbackMediaId?: string;
    signal?: AbortSignal;
    targetProvider?: string;
    sourceChoice?: SourceRelayChoice;
}
export type SourceRelayChoice = { kind: 'official' | 'script'; id: string };

const mappings = new Map<string, { expires: number; songs: SongResult[] }>();
const pending = new Map<string, Promise<SongResult[]>>();
const recent = new Map<string, string>();

function remember<T>(cache: Map<string, T>, key: string, value: T, limit: number) {
    cache.delete(key);
    cache.set(key, value);
    while (cache.size > limit) cache.delete(cache.keys().next().value!);
}

/** A deadline also covers providers whose transport does not implement AbortSignal. */
async function bounded<T>(work: Promise<T>, ms: number, controller?: AbortController): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([work, new Promise<never>((_, reject) => {
            timer = setTimeout(() => { reject(new Error('Backup source timed out')); controller?.abort(); }, ms);
        })]);
    } finally { clearTimeout(timer); }
}

export async function resolvePlaybackFallback(song: SongResult, quality: AudioQualityPreference, options: PlaybackSourceOptions = {}): Promise<OmniAudioSource | null> {
    const original = getPlaybackSourceRef(song);
    const policy = useSourceRelaySettings.getState();
    if ((!options.targetProvider && (!policy.enabled || !policy.official)) || original.kind !== 'online' || original.variant) return null;
    const { omni } = await import('./omni');
    const metadata = createProviderSongMetadata(song);
    if (!metadata.durationMs || !metadata.artists.some(artist => normalizeRecordingText(artist.name))) return null;
    const songKey = getPlaybackSongKey(song);
    const accounts = useOnlineProviderAccountStore.getState().accounts;
    const rank = (id: string) => {
        const order = policy.providerOrder.indexOf(id);
        return (order < 0 ? 100 : order) * 1000 + (accounts[id]?.status === 'authenticated' ? 0 : 100)
            + (id === recent.get(songKey) ? -10 : 0);
    };
    const providers = omni.getProviderSummaries().filter(summary => summary.providerId !== original.providerId
        && (!options.targetProvider || summary.providerId === options.targetProvider)
        && (options.targetProvider || !(policy.disabledProviders ?? []).includes(summary.providerId))
        && !summary.providerId.startsWith('lx-') && summary.availability.configured
        && omni.getProviderCapabilities(summary.providerId).search && omni.getProviderCapabilities(summary.providerId).playback
        && !getProviderPlaybackCooldown(summary.providerId, 'play')).sort((a, b) => rank(a.providerId) - rank(b.providerId));
    const deadline = Date.now() + 20000;
    const relayAttempts: NonNullable<OmniAudioSource['relayAttempts']>=[];
    let attempts = 0;
    const check = () => {
        if (options.signal?.aborted || (options.isCurrent && !options.isCurrent())) throw new DOMException('Playback changed', 'AbortError');
        return Date.now() < deadline;
    };
    const resolveCandidate = (candidate: SongResult) => options.exactQuality
        ? omni.getPrimaryAudioSource(candidate, quality, true, check, true, undefined, true)
        : omni.getPrimaryAudioSource(candidate, quality, true, check, true);
    const linked = (song as { ownedLinkedSources?: Array<SongResult & { ownedAccountScope?: string }> }).ownedLinkedSources ?? [];
    for (const candidate of linked) {
        if (!check() || attempts >= 4) break;
        const ref = candidate.sourceRef;
        if (ref?.kind !== 'online' || ref.variant || ref.providerId.startsWith('lx-') || ref.providerId === original.providerId) continue;
        const providerId = ref.providerId;
        if (options.targetProvider && providerId !== options.targetProvider) continue;
        if (!options.targetProvider && (policy.disabledProviders ?? []).includes(providerId)) continue;
        if (!omni.getProviderAvailability(providerId).configured || !omni.getProviderCapabilities(providerId).playback) continue;
        if (getProviderPlaybackCooldown(providerId, 'play')) continue;
        const startedAt = Date.now();
        attempts += 1;
        try {
            if (candidate.ownedAccountScope) {
                const { assertOwnedPlaybackScope } = await import('../ownedPlaylistService');
                await assertOwnedPlaybackScope(candidate);
            }
            const accountEpoch = accountActionEpoch(providerId);
            const source = await bounded(resolveCandidate(candidate), Math.min(6000, deadline - Date.now()));
            if (!check()) return null;
            const url = toPlayableAudioUrl(source?.url);
            if (source && url && accountActionEpoch(providerId) === accountEpoch && !options.excludedUrls?.has(playbackUrlIdentity(url))) {
                remember(recent, songKey, providerId, 128);
                noteOnlinePlaybackOutcome({ stage: 'resolve', outcome: 'ok', providerId, kind: 'relay-linked', elapsedMs: Date.now() - startedAt });
                return {
                    ...source,
                    replayGain: { trackGain: 0, albumGain: 0, trackPeak: 1, albumPeak: 1, ...source.replayGain },
                    backupSource: { providerId, mediaId: ref.mediaId! },
                    playbackCandidate: candidate,
                    relayAttempts: [...relayAttempts, { source: providerId, result: '已从歌单关联来源取得授权音频' }],
                };
            }
            relayAttempts.push({ source: providerId, result: '关联来源暂不可用' });
        } catch (error) {
            if ((error as Error)?.name === 'AbortError') throw error;
            relayAttempts.push({ source: providerId, result: '关联来源校验或取流失败' });
        }
    }
    for (const { providerId } of providers) {
        if (!check()) break;
        const startedAt=Date.now();
        try {
            const key = `${songKey}\0${providerId}`;
            const cache = mappings.get(key);
            let candidates = cache && cache.expires > Date.now() ? cache.songs : undefined;
            if (!candidates) {
                let search = pending.get(key);
                if (!search) {
                    if (pending.size >= 2) continue;
                    const controller = new AbortController();
                    search = bounded(omni.searchProviderSongs(providerId, song.name + ' ' + metadata.artists[0].name,
                        { limit: 20, offset: 0 }, controller.signal), Math.min(5000, deadline - Date.now()), controller)
                        .then(page => {
                            const matches = page.items.filter(candidate => candidate.sourceRef?.kind === 'online'
                                && candidate.sourceRef.providerId === providerId && !candidate.sourceRef.variant
                                && matchesPlaybackRecording(song, candidate)).slice(0, 2);
                            remember(mappings, key, { expires: Date.now() + (matches.length ? 3_600_000 : 60_000), songs: matches }, 128);
                            return matches;
                        }).finally(() => pending.delete(key));
                    pending.set(key, search);
                }
                candidates = await bounded(search, deadline - Date.now());
            }
            if (!check()) break;
            if(!candidates.length){
                relayAttempts.push({source:providerId,result:'未匹配到同一录音'});
                noteOnlinePlaybackOutcome({stage:'resolve',outcome:'no-source',providerId,kind:'relay-no-match',elapsedMs:Date.now()-startedAt});
                continue;
            }
            for (const candidate of candidates.slice(0, 2)) {
                if (!check() || attempts >= 4) return null;
                attempts += 1;
                try {
                    // This provider-explicit primitive cannot re-enter the fallback chain.
                    const accountEpoch=accountActionEpoch(providerId);
                    const source = await bounded(resolveCandidate(candidate), Math.min(6000, deadline - Date.now()));
                    if (!check()) return null;
                    const url = toPlayableAudioUrl(source?.url);
                    if (source && url && accountActionEpoch(providerId)===accountEpoch && !options.excludedUrls?.has(playbackUrlIdentity(url))) {
                        remember(recent, songKey, providerId, 128);
                        noteOnlinePlaybackOutcome({stage:'resolve',outcome:'ok',providerId,kind:'relay-candidate',elapsedMs:Date.now()-startedAt});
                        return { ...source,
                            // Never reuse gain/peak values belonging to the original platform's master.
                            replayGain: { trackGain: 0, albumGain: 0, trackPeak: 1, albumPeak: 1, ...source.replayGain },
                            backupSource: { providerId, mediaId: getPlaybackSourceRef(candidate).mediaId! }, playbackCandidate: candidate,
                            relayAttempts:[...relayAttempts,{source:providerId,result:'已取得授权音频'}] };
                    }
                } catch (error) { if ((error as Error)?.name === 'AbortError') throw error; }
            }
            relayAttempts.push({source:providerId,result:'未取得可用音频'});
        } catch (error) {
            if ((error as Error)?.name === 'AbortError') throw error;
            relayAttempts.push({source:providerId,result:'目录请求失败'});
            noteOnlinePlaybackOutcome({stage:'resolve',outcome:'error',providerId,kind:'relay-catalog',elapsedMs:Date.now()-startedAt});
        }
    }
    return null;
}
