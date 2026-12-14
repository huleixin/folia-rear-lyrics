// Android discovery and the provider operations reached from it.
export type DiscoveryFeature = 'roaming' | 'heart' | 'fm' | 'charts' | 'style' | 'time' | 'explore'
    | 'recommendations' | 'collections' | 'search' | 'favorites' | 'removeFavorite' | 'library' | 'playback';

type FeatureCapability = {
    implementation: 'apple-api' | 'tingyu' | 'apple-web-player' | 'unavailable' | 'unimplemented';
    login: boolean;
    subscription: boolean;
    endpoint?: string;
    limitation?: string;
};

type PlatformCapabilities = Record<DiscoveryFeature, FeatureCapability>;

const ranked = { implementation: 'tingyu', login: true, subscription: false } as const;

export const platformDiscoveryCapabilities: Partial<Record<string, PlatformCapabilities>> = {
    appleMusic: {
        roaming: ranked,
        heart: ranked,
        fm: { implementation: 'unavailable', login: true, subscription: true, limitation: 'The personal station resource does not provide the next-tracks feed used by this shortcut.' },
        charts: { implementation: 'apple-api', login: true, subscription: false, endpoint: '/v1/catalog/{storefront}/charts' },
        style: ranked,
        time: ranked,
        explore: ranked,
        recommendations: ranked,
        collections: { implementation: 'apple-api', login: true, subscription: true, endpoint: '/v1/me/recommendations' },
        search: { implementation: 'apple-api', login: true, subscription: false, endpoint: '/v1/catalog/{storefront}/search' },
        favorites: { implementation: 'apple-api', login: true, subscription: true, endpoint: 'POST /v1/me/favorites', limitation: 'Reads depend on the system Favorites playlist tag. Writes require a catalog song ID.' },
        removeFavorite: { implementation: 'apple-api', login: true, subscription: true, endpoint: 'DELETE /v1/me/favorites', limitation: 'Requires the same catalog song identity and authenticated library session as adding a favorite.' },
        library: { implementation: 'apple-api', login: true, subscription: true, endpoint: '/v1/me/library' },
        playback: { implementation: 'apple-web-player', login: true, subscription: true },
    },
};

export function supportsDiscoveryFeature(providerId: string, feature: DiscoveryFeature): boolean {
    const implementation = platformDiscoveryCapabilities[providerId]?.[feature].implementation;
    return implementation !== 'unavailable' && implementation !== 'unimplemented';
}
