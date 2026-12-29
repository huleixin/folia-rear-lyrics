import type { SongResult } from '../types';
import type { AudioQualityPreference } from '../types/onlineMusic';
import { getPlatformQualityOptions, isAudioQualityPreference, GLOBAL_QUALITY_LABELS } from './onlineMusic/qualityCapabilities';
import { getOnlineProviderIdForSong } from '../utils/appPlaybackGuards';

export type QualityNetwork = 'wifi' | 'mobile';
export type NetworkQualityProfile = { default: AudioQualityPreference; providers: Partial<Record<string, AudioQualityPreference>> };
export type QualityProfiles = Record<QualityNetwork, NetworkQualityProfile>;
export const QUALITY_PROFILES_KEY = 'online_quality_profiles_v1';
// Only providers with a meaningful selectable quality ladder. Others follow universal settings.
export const PROFILE_PROVIDERS = ['qq','netease','kugou','bodian','qishui','kuwo','migu'] as const;
export function normalizeQualityProfiles(value: unknown, legacy: string | null): QualityProfiles {
    const migrated = isAudioQualityPreference(legacy) ? legacy : legacy === 'exhigh' ? 'high' : null;
    const raw = value && typeof value === 'object' ? value as Partial<Record<QualityNetwork, unknown>> : {};
    const normalize = (network: QualityNetwork): NetworkQualityProfile => {
        const item = raw[network] && typeof raw[network] === 'object' ? raw[network] as Partial<NetworkQualityProfile> : {};
        const providers: NetworkQualityProfile['providers'] = {};
        for (const provider of PROFILE_PROVIDERS) {
            const quality = item.providers?.[provider];
            if (isAudioQualityPreference(quality) && getDefaultQualityOptionsForProvider(provider).some(o=>o.id===quality)) providers[provider] = quality;
        }
        return {default: isAudioQualityPreference(item.default) ? item.default : migrated ?? (network==='wifi'?'lossless':'high'), providers};
    };
    return {wifi:normalize('wifi'),mobile:normalize('mobile')};
}
export function getDefaultQualityOptionsForProvider(provider: string) {
    const song={id:'quality-profile',name:'Quality profile',sourceRef:{kind:'online',providerId:provider,mediaId:'quality-profile'}} as SongResult;
    return getPlatformQualityOptions(song).filter(o=>!o.integrationBlock && isAudioQualityPreference(o.id) &&
        o.availability!=='api-unsupported' && o.availability!=='device-unsupported');
}
export function qualityForProvider(profiles:QualityProfiles,network:QualityNetwork,provider?:string|null):AudioQualityPreference {
    const profile=profiles[network];
    return (provider && profile.providers[provider]) || profile.default;
}
export function qualityForSong(profiles:QualityProfiles,network:QualityNetwork,song:SongResult|null|undefined):AudioQualityPreference {
    return qualityForProvider(profiles,network,getOnlineProviderIdForSong(song));
}
export function defaultQualityLabel(preference:AudioQualityPreference) { return GLOBAL_QUALITY_LABELS[preference] || preference; }