import { create } from 'zustand';
import type { SongResult } from '../../types';
import type { AudioQualityPreference, TrackQualityCatalog } from '../../types/onlineMusic';
import { useLxSourceStore } from '../../stores/useLxSourceStore';
import { useOnlineProviderAccountStore } from '../../stores/useOnlineProviderAccountStore';
import { usePlaybackStore } from '../../stores/usePlaybackStore';
import { getPlaybackSourceRef } from '../../utils/appPlaybackGuards';
import { resolveActiveLxQualityContext } from '../lxSource/selection';
import { doesManualPinMatchSong, type ManualSourcePin } from '../manualSourceOverride';
import { accountActionEpoch } from '../onlineMusic/accountActionScope';
import { selectPlaybackResolution } from '../playingAudioFormat';

type SourceResolution = NonNullable<ReturnType<typeof selectPlaybackResolution>>;
type Outcome = 'ready' | 'unsupported' | 'entitlement';
type Evidence = {
    catalog?: { hints: TrackQualityCatalog; expiresAt: number };
    tiers?: Partial<Record<AudioQualityPreference, { outcome: Outcome; expiresAt: number }>>;
};
const CATALOG_TTL = 3 * 60_000;
const FAILURE_RETRY = 30_000;
const MAX_ENTRIES = 64;

export const useQualityAvailability = create<{ evidence: ReadonlyMap<string, Evidence> }>(() => ({ evidence: new Map() }));
const pending = new Map<string, Promise<void>>();

export function qualityAccountStamp(providerId: string): string {
    const account = useOnlineProviderAccountStore.getState().accounts[providerId];
    return JSON.stringify([accountActionEpoch(providerId), account?.user?.vipType, account?.lastUpdatedAt]);
}

export function qualityRecording(song: SongResult | null | undefined, source?: SourceResolution, pin?: ManualSourcePin | null) {
    if (!song) return null;
    const original = getPlaybackSourceRef(song);
    if (original.kind !== 'online') return null;
    const selected = doesManualPinMatchSong(pin, song) ? pin?.choice : undefined;
    const providerId = source?.providerId ?? (selected?.kind === 'official' ? selected.id : original.providerId);
    const mediaId = source?.actualMediaId || (providerId === original.providerId ? String(original.mediaId) : '');
    const explicitScript = source ? source.provenance?.scriptId : selected?.kind === 'script' ? selected.id : undefined;
    const candidate = source?.playbackCandidate;
    const candidateRef = candidate && getPlaybackSourceRef(candidate);
    const recording = candidate && candidateRef?.kind === 'online' && candidateRef.providerId === providerId
        && String(candidateRef.mediaId) === mediaId ? candidate
        : providerId === original.providerId && mediaId === String(original.mediaId) ? song
        : { ...song, id: mediaId, sourceRef: { kind: 'online' as const, providerId, mediaId },
            catalogAudioSpecs: undefined, catalogAccess: undefined };
    const lx = explicitScript || !(source || selected?.kind === 'official')
        ? resolveActiveLxQualityContext(recording, explicitScript) : {};
    const scriptId = explicitScript ?? (lx.lxCapabilities ? useLxSourceStore.getState().activeId ?? undefined : undefined);
    const account = qualityAccountStamp(providerId);
    const scriptRevision = scriptId ? useLxSourceStore.getState().revision : undefined;
    const key = JSON.stringify([providerId, mediaId, account, scriptId, scriptRevision]);
    return { key, providerId, mediaId, account, scriptId, scriptRevision, recording, lx };
}

export type QualityRecording = NonNullable<ReturnType<typeof qualityRecording>>;

export function currentQualityRecording(pin?: ManualSourcePin | null) {
    const { currentSong, audioSrc } = usePlaybackStore.getState();
    return qualityRecording(currentSong, selectPlaybackResolution(currentSong, audioSrc), pin);
}

function updateEvidence(scope: QualityRecording, update: (entry: Evidence) => Evidence) {
    if (qualityAccountStamp(scope.providerId) !== scope.account
        || (scope.scriptId && useLxSourceStore.getState().revision !== scope.scriptRevision)) return;
    useQualityAvailability.setState(state => {
        const evidence = new Map(state.evidence);
        const previous = evidence.get(scope.key) ?? {};
        evidence.delete(scope.key);
        evidence.set(scope.key, update(previous));
        if (evidence.size > MAX_ENTRIES) evidence.delete(evidence.keys().next().value!);
        return { evidence };
    });
}

export function readQualityEvidence(scope: QualityRecording, quality: AudioQualityPreference, now = Date.now()) {
    const evidence = useQualityAvailability.getState().evidence.get(scope.key);
    const tier = evidence?.tiers?.[quality];
    return {
        catalog: evidence?.catalog && now < evidence.catalog.expiresAt ? evidence.catalog.hints[quality] : undefined,
        outcome: tier && now < tier.expiresAt ? tier.outcome : undefined,
    };
}

export function recordQualityOutcome(scope: QualityRecording, tier: AudioQualityPreference, outcome: Outcome) {
    updateEvidence(scope, previous => ({
        ...previous, tiers: { ...previous.tiers, [tier]: { outcome, expiresAt: Date.now() + CATALOG_TTL } },
    }));
}

/** Opening the picker may read one provider metadata response, never probe playback URLs. */
export function checkQualityCatalog(scope: QualityRecording | null): Promise<void> | undefined {
    if (!scope?.mediaId || scope.scriptId || !['qq', 'netease', 'kugou', 'qishui'].includes(scope.providerId)) return;
    const fresh = useQualityAvailability.getState().evidence.get(scope.key)?.catalog;
    if (fresh && Date.now() < fresh.expiresAt) return;
    const inflight = pending.get(scope.key);
    if (inflight) return inflight;
    const task = import('../onlineMusic/providerRegistry').then(({ getOnlineMusicProvider }) =>
        getOnlineMusicProvider(scope.providerId)?.playback?.getQualityCatalog?.(scope.recording) ?? null,
    ).then(hints => {
        updateEvidence(scope, previous => ({ ...previous, catalog: { hints: hints ?? {}, expiresAt: Date.now() + CATALOG_TTL } }));
    }).catch(() => {
        updateEvidence(scope, previous => ({ ...previous, catalog: { hints: {}, expiresAt: Date.now() + FAILURE_RETRY } }));
    }).finally(() => pending.delete(scope.key));
    pending.set(scope.key, task);
    return task;
}
