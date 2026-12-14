import { create } from 'zustand';
import { persist } from 'zustand/middleware';

// User policy is separate from per-account authorization and the recording cache.
export interface SourceRelaySettings {
    enabled: boolean;
    official: boolean;
    providerOrder: string[];
    disabledProviders: string[];
    notify: boolean;
}

export const useSourceRelaySettings = create<SourceRelaySettings & { update(patch: Partial<SourceRelaySettings>): void }>()(
    persist(set => ({ enabled: true, official: true, providerOrder: [], disabledProviders: [], notify: true, update: patch => set(patch) }),
        { name: 'tingyu_source_relay_v1' }),
);
