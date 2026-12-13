import { useOnlineProviderAccountStore } from '../../../stores/useOnlineProviderAccountStore';

const epochs = new Map<string, number>();
const identity = (account: ReturnType<typeof useOnlineProviderAccountStore.getState>['accounts'][string] | undefined) =>
    JSON.stringify([account?.hydration, account?.status, account?.user?.id ?? null]);

// Collection edits affect freshness, but do not invalidate the identity of the visible account.
useOnlineProviderAccountStore.subscribe((state, previous) => {
    for (const id of new Set([...Object.keys(state.accounts), ...Object.keys(previous.accounts)])) {
        if (identity(state.accounts[id]) !== identity(previous.accounts[id])) epochs.set(id, libraryAccountEpoch(id) + 1);
    }
});
export const libraryAccountEpoch = (id: string) => epochs.get(id) ?? 0;
export const libraryAccountKey = (ids: readonly string[]) => JSON.stringify(ids.map(id => [id, identity(useOnlineProviderAccountStore.getState().accounts[id]), libraryAccountEpoch(id)]));
