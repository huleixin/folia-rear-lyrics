import type { Album, Artist, SongResult, UnifiedSong } from '../../types';
import type { MediaId, OnlineProviderId, ProviderCatalogRef } from '../../types/onlineMusic';
import { getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import { getOnlineMusicProvider } from './providerRegistry';

type CatalogTarget = Album | Artist;
type EntityKind = 'album' | 'artist';

const validId = (id: MediaId): boolean => typeof id === 'number'
    ? Number.isFinite(id) && id > 0
    : typeof id === 'string' && Boolean(id.trim()) && id.trim() !== '0';

const catalogFor = (providerId: OnlineProviderId, kind: EntityKind) => {
    if (providerId === 'discovery' || providerId === 'recommendation') return null;
    const provider = getOnlineMusicProvider(providerId);
    const catalog = provider?.catalog;
    return kind === 'album'
        ? (provider?.capabilities.albums && catalog?.getAlbumTracks ? catalog : null)
        : (provider?.capabilities.artists && catalog?.getArtistSongs ? catalog : null);
};

const explicitRef = (ref: ProviderCatalogRef | undefined, kind: EntityKind) => (
    ref?.kind === kind && validId(ref.id) && catalogFor(ref.providerId, kind) ? ref : null
);

export const resolveCollectionCatalogRef = (providerId: OnlineProviderId, kind: EntityKind,
    id: MediaId, ref?: ProviderCatalogRef): ProviderCatalogRef | null => (
    explicitRef(ref, kind) ?? (!ref && catalogFor(providerId, kind) && validId(id) ? { providerId, kind, id } : null)
);

const songProvider = (song: SongResult) => {
    const source = getPlaybackSourceRef(song);
    return source.kind === 'online' ? source : null;
};

export const canResolveSongCatalogRef = (song: SongResult, kind: EntityKind,
    requested: CatalogTarget | null | undefined): boolean => {
    if (!requested) return false;
    const source = songProvider(song);
    if (explicitRef(requested.catalogRef, kind)) return true;
    const catalog = source && catalogFor(source.providerId, kind);
    if (!catalog) return false;
    if (catalog.canResolveSongCatalogRefs) return catalog.canResolveSongCatalogRefs(song as UnifiedSong);
    return Boolean(catalog.resolveSongCatalogRefs || (!requested.catalogRef && validId(requested.id)));
};

export const resolveSongCatalogRef = async (song: SongResult, kind: EntityKind,
    requested: CatalogTarget | null | undefined): Promise<ProviderCatalogRef | null> => {
    if (!requested) return null;
    const explicit = explicitRef(requested.catalogRef, kind);
    const source = songProvider(song);
    if (explicit || !source) return explicit;
    const catalog = catalogFor(source.providerId, kind);
    if (!catalog) return null;
    if (!catalog.resolveSongCatalogRefs) return explicit ?? (requested.catalogRef || !validId(requested.id)
        ? null : { providerId: source.providerId, kind, id: requested.id });

    const resolved = await catalog.resolveSongCatalogRefs({ ...song, sourceRef: source } as UnifiedSong);
    const name = requested.name.trim().toLocaleLowerCase();
    if (kind === 'album' && song.album && (requested === song.album ||
        (requested.id === song.album.id && name === song.album.name.trim().toLocaleLowerCase()))) {
        const ref = explicitRef(resolved.album?.catalogRef, kind);
        return ref?.providerId === source.providerId ? ref : null;
    }
    const targets = kind === 'album' ? [resolved.album] : resolved.artists;
    // Only use this song's canonical metadata. A different artist at the same position is not a match.
    const related = targets.filter(target => target && (
        (validId(requested.id) && target.id === requested.id)
        || (name && target.name.trim().toLocaleLowerCase() === name)
    ));
    const ref = related.length === 1 ? explicitRef(related[0]?.catalogRef, kind) : null;
    return ref?.providerId === source.providerId ? ref : null;
};
