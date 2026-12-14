import { useEffect, useSyncExternalStore } from 'react';
import { TingyuProPlugin } from '../audio/proEntitlementStore';
import { isAndroidNativeRuntime } from '../utils/platform';

let entitled = false;
let users = 0;
let release: Promise<{ remove: () => Promise<void> }> | undefined;
let observed = 0;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };
export const canUseManualRearQuality = () => entitled;

export function useRearQualityAccess() {
    useEffect(() => {
        if (!isAndroidNativeRuntime()) return;
        if (++users === 1) {
            const apply = (value: { rearQualityEntitled?: boolean }) => {
                const next = value.rearQualityEntitled === true;
                if (entitled !== next) { entitled = next; listeners.forEach(listener => listener()); }
            };
            const version = ++observed;
            release = TingyuProPlugin.addListener('entitlementChanged', value => { ++observed; apply(value); });
            void release.catch(() => undefined);
            void TingyuProPlugin.getStatus().then(value => { if (version === observed && users) apply(value); }).catch(() => undefined);
        }
        return () => {
            if (--users === 0) {
                ++observed;
                void release?.then(listener => listener.remove()).catch(() => undefined);
                release = undefined;
            }
        };
    }, []);
    return useSyncExternalStore(subscribe, canUseManualRearQuality, () => false);
}
