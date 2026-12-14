import { normalizeCatalogAccess, normalizeCatalogAudioSpecs } from '../types/catalogAudioSpecs';
import type { SongResult } from '../types';
import type { OwnedPlaylistEntry, OwnedPlaylistInput, OwnedPlaylistSource, PlaylistAddResult } from '../types/ownedPlaylists';
import type { JsonValue, ProviderCatalogRef } from '../types/onlineMusic';
import { getPlaybackSourceRef } from '../utils/appPlaybackGuards';

export const playlistText = (value: unknown, limit = 500) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const identifier = (value: unknown) => {
    const text = playlistText(typeof value === 'number' && Number.isFinite(value) ? String(value) : value, 300);
    return text && !/[/\\?&#=\s]/.test(text) ? text : '';
};

export function playlistCover(value: unknown): string | undefined {
    if (typeof value !== 'string' || value.length > 2048) return;
    try {
        const url = new URL(value);
        if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
        if (url.username || url.password || /\/(stream|download)(?:[/.]|$)/i.test(url.pathname)) return;
        url.search = '';
        url.hash = '';
        return url.href;
    } catch { return; }
}

const catalogKeys = ['songMid', 'mediaMid', 'songId', 'hash', 'albumId', 'albumAudioId', 'mixSongId', 'catalogLookupId',
    'catalogId', 'resourceType', 'playbackId', 'playbackKind', 'isrc', 'version', 'language', 'trackId', 'trackNum', 'discNum'] as const;

export function snapshotPlaylistSource(input: OwnedPlaylistInput): OwnedPlaylistSource | undefined {
    const { song } = input;
    const source = getPlaybackSourceRef(song);
    const mediaId = playlistText(source.mediaId, 300);
    const title = playlistText(song.name);
    if (source.kind === 'stage' || !mediaId || !title || (source.kind === 'online' && !identifier(mediaId))) return;
    const online = source.kind === 'online';
    if (online && (!identifier(source.providerId) || source.providerId === 'discovery')) return;
    const providerData: Record<string, JsonValue> = {};
    if (online) {
        for (const key of catalogKeys) {
            const value = source.providerData?.[key];
            if (typeof value === 'number' && Number.isFinite(value)) providerData[key] = value;
            if (typeof value === 'string' && identifier(value)) providerData[key] = identifier(value);
        }
        if (source.providerData?.isLive || providerData.resourceType === 'stations') return;
    }
    const variant = online ? identifier(source.variant) : undefined;
    const sourceRef = online
        ? { kind: source.kind, providerId: source.providerId, mediaId, variant, providerData }
        : { kind: source.kind, mediaId };
    const scoped = source.kind === 'navidrome' || (online && (variant === 'cloud' || String(providerData.resourceType).startsWith('library-') || source.providerId === 'fnmusic'));
    const scope = scoped ? identifier(input.accountScope) : undefined;
    if (scoped && !scope) return;
    const origin = input.origin ? {
        source: identifier(input.origin.source),
        collectionId: identifier(input.origin.collectionId),
        name: playlistText(input.origin.name),
    } : undefined;
    const catalogRef = (ref: ProviderCatalogRef | undefined, kind: 'album' | 'artist'): ProviderCatalogRef | undefined => {
        if (ref?.kind !== kind || !identifier(ref.id) || !identifier(ref.providerId)
            || ref.providerId === 'discovery' || ref.providerId === 'recommendation') return;
        return { id: ref.id, providerId: ref.providerId, kind };
    };
    const artist = (item: SongResult['artists'][number]) => ({
        id: identifier(item.id) || 0, name: playlistText(item.name), catalogRef: catalogRef(item.catalogRef, 'artist'),
    });
    return {
        identity: JSON.stringify([source.kind, online ? source.providerId : '', mediaId, variant ?? '', scope ?? '']),
        scope,
        origins: origin?.source && origin.collectionId ? [origin] : [],
        song: {
            id: identifier(song.id) || mediaId,
            sourceRef,
            name: title,
            artists: (song.artists ?? []).slice(0, 40).map(artist),
            album: { id: identifier(song.album?.id) || 0, name: playlistText(song.album?.name), coverUrl: playlistCover(song.album?.coverUrl), catalogRef: catalogRef(song.album?.catalogRef, 'album') },
            durationMs: Number.isFinite(song.durationMs) && song.durationMs > 0 ? song.durationMs : 0,
            qqMid: identifier(song.qqMid) || undefined,
            kgHash: identifier(song.kgHash) || undefined,
            catalogAudioSpecs: normalizeCatalogAudioSpecs(song.catalogAudioSpecs),
            catalogAccess: normalizeCatalogAccess(song.catalogAccess),
            ...(variant === 'cloud' ? { sourceType: 'cloud' } : {}),
        },
    };
}

const normalized = (value: string) => value.normalize('NFKC').toLowerCase().trim().replace(/\s+/g, ' ');
export const recordingBucket = (source: OwnedPlaylistSource) => {
    const { song } = source;
    const artists = [...new Set(song.artists.map(artist => normalized(artist.name)).filter(Boolean))].sort();
    return artists.length ? JSON.stringify([normalized(song.name), artists]) : '';
};
const recordingData = (source: OwnedPlaylistSource) => source.song.sourceRef.kind === 'online' ? source.song.sourceRef.providerData : undefined;
const recordingCode = (source: OwnedPlaylistSource) => {
    const data = recordingData(source);
    const code = String(data?.isrc ?? data?.ISRC ?? '').replaceAll('-', '').toUpperCase();
    return /^[A-Z]{2}[A-Z0-9]{3}\d{7}$/.test(code) ? code : '';
};
const specialVersion = /(\b(?:live|remix|remaster(?:ed)?|instrumental|karaoke|acoustic|demo|cover|version|ver\.?|edit|dj|ost|unplugged|concert|session|sped\s*up|slowed|reverb)\b|现场|演唱会|伴奏|翻唱|重制|重录|混音|版本|原声|纯音乐|不插电|纯享|电台版|国语|粤语|日语|韩语|英语|英文|中文|日文|韩文|台语|闽南语)/i;
/** Prevent manual merge suggestions when the catalog identifies different recordings. */
export function differentPlaylistRecording(a: OwnedPlaylistSource, b: OwnedPlaylistSource): boolean {
    if (a.identity === b.identity) return false;
    const aCode = recordingCode(a), bCode = recordingCode(b);
    if (aCode && bCode && aCode !== bCode) return true;
    return ['version', 'language'].some(key => {
        const x = normalized(String(recordingData(a)?.[key] ?? ''));
        const y = normalized(String(recordingData(b)?.[key] ?? ''));
        return Boolean(x && y && x !== y);
    });
}

export function samePlaylistRecording(a: OwnedPlaylistSource, b: OwnedPlaylistSource): boolean {
    const code = recordingCode(a);
    const x = a.song, y = b.song;
    if (!code || code !== recordingCode(b) || !recordingBucket(a) || recordingBucket(a) !== recordingBucket(b)) return false;
    if (!x.durationMs || !y.durationMs || Math.abs(x.durationMs - y.durationMs) > 2000) return false;
    if (!x.album.name || normalized(x.album.name) !== normalized(y.album.name)) return false;
    if (specialVersion.test(x.name + ' ' + x.album.name) || specialVersion.test(y.name + ' ' + y.album.name)) return false;
    return ['version', 'language'].every(key => (recordingData(a)?.[key] ?? '') === (recordingData(b)?.[key] ?? ''));
}

export const primaryPlaylistSource = (entry: OwnedPlaylistEntry) => entry.sources.find(source => source.identity === entry.primaryIdentity) ?? entry.sources[0];

export function combinePlaylistOrigins(target: OwnedPlaylistSource, incoming: OwnedPlaylistSource): OwnedPlaylistSource {
    const keys = new Set(target.origins.map(origin => JSON.stringify([origin.source, origin.collectionId])));
    const extra = incoming.origins.filter(origin => !keys.has(JSON.stringify([origin.source, origin.collectionId])));
    return extra.length ? { ...target, origins: [...target.origins, ...extra] } : target;
}

function insertPlaylistTracks(
    playlistId: string,
    entries: OwnedPlaylistEntry[],
    inputs: readonly OwnedPlaylistInput[],
    smart: boolean,
    placement: 'append' | 'prepend',
) {
    const result: PlaylistAddResult = { read: inputs.length, added: 0, skipped: 0, merged: 0, linked: 0, suspected: 0, failed: 0 };
    const byIdentity = new Map<string, OwnedPlaylistEntry>();
    const byRecording = new Map<string, OwnedPlaylistEntry | null>();
    const buckets = new Set<string>();
    const changed = new Set<OwnedPlaylistEntry>();
    const index = (entry: OwnedPlaylistEntry, source: OwnedPlaylistSource) => {
        byIdentity.set(source.identity, entry);
        const bucket = recordingBucket(source);
        if (bucket) buckets.add(bucket);
        const code = recordingCode(source);
        if (!code || !bucket) return;
        const key = JSON.stringify([bucket, code, normalized(source.song.album.name)]);
        const existing = byRecording.get(key);
        byRecording.set(key, existing === undefined || existing === entry ? entry : null);
    };
    for (const entry of entries) for (const source of entry.sources) index(entry, source);
    let position = placement === 'append' ? (entries.at(-1)?.position ?? -1) + 1 : 0;
    const addedEntries: OwnedPlaylistEntry[] = [];
    const now = Date.now();
    for (const input of inputs) {
        const source = snapshotPlaylistSource(input);
        if (!source) { result.failed++; continue; }
        const exact = byIdentity.get(source.identity);
        if (exact) {
            const sourceIndex = exact.sources.findIndex(item => item.identity === source.identity);
            const existing = exact.sources[sourceIndex];
            const merged = combinePlaylistOrigins(existing, source);
            if (existing !== merged) {
                exact.sources[sourceIndex] = merged;
                changed.add(exact);
            }
            result.skipped++;
            continue;
        }
        const bucket = recordingBucket(source);
        const code = recordingCode(source);
        const candidate = smart && bucket && code ? byRecording.get(JSON.stringify([bucket, code, normalized(source.song.album.name)])) : undefined;
        const primary = candidate && primaryPlaylistSource(candidate);
        if (candidate && primary && (source.song.sourceRef.kind !== primary.song.sourceRef.kind
            || (source.song.sourceRef.kind === 'online' && primary.song.sourceRef.kind === 'online'
                && source.song.sourceRef.providerId !== primary.song.sourceRef.providerId))
            && samePlaylistRecording(primary, source)) {
            candidate.sources.push(source);
            changed.add(candidate);
            index(candidate, source);
            result.merged++;
            result.linked++;
            continue;
        }
        const suspectedDuplicate = Boolean(smart && bucket && buckets.has(bucket));
        const entry: OwnedPlaylistEntry = { id: crypto.randomUUID(), playlistId,
            position: placement === 'append' ? position++ : 0, addedAt: now,
            primaryIdentity: source.identity, sources: [source], suspectedDuplicate };
        if (placement === 'append') entries.push(entry);
        else addedEntries.push(entry);
        changed.add(entry);
        index(entry, source);
        result.added++;
        if (suspectedDuplicate) result.suspected++;
    }
    if (placement === 'prepend' && addedEntries.length) {
        // Assign contiguous positions immediately preceding the current head row so
        // IndexedDB [playlistId+position] returns new tracks first without rewriting existing rows.
        const minPosition = entries.length
            ? entries.reduce((min, row) => Math.min(min, row.position), entries[0].position)
            : 0;
        const startPosition = entries.length ? minPosition - addedEntries.length : 0;
        addedEntries.forEach((entry, offset) => { entry.position = startPosition + offset; });
        entries.unshift(...addedEntries);
    }
    return { result, changed: [...changed] };
}

export function appendPlaylistTracks(playlistId: string, entries: OwnedPlaylistEntry[], inputs: readonly OwnedPlaylistInput[], smart: boolean) {
    return insertPlaylistTracks(playlistId, entries, inputs, smart, 'append');
}

export function prependPlaylistTracks(playlistId: string, entries: OwnedPlaylistEntry[], inputs: readonly OwnedPlaylistInput[], smart: boolean) {
    return insertPlaylistTracks(playlistId, entries, inputs, smart, 'prepend');
}

