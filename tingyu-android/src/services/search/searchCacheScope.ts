import { providerSearchScopeKey } from '../onlineMusic/providerResourceScope';
import { useSearchSettingsStore } from '../../stores/useSearchSettingsStore';

// Scope search snapshots to the options and data used by the request. Weak keys do not retain old libraries.
const identities = new WeakMap<object, number>();
let nextIdentity = 0;
export const searchDataIdentity = (value?: object) => {
    if (!value) return 0;
    const known = identities.get(value);
    if (known !== undefined) return known;
    const id = ++nextIdentity;
    identities.set(value, id);
    return id;
};

export function searchCacheScope(query: string, source: string, sources: string[], local: number[]) {
    const { sort, priority } = useSearchSettingsStore.getState();
    return JSON.stringify([query.trim().toLowerCase(), source, providerSearchScopeKey(sources), sort, priority,
        sources.includes('local') ? local : []]);
}
