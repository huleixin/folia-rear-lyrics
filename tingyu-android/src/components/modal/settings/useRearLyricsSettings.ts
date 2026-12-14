import { useCallback, useEffect, useRef, useState } from 'react';
import { cachedSettingsDeviceCapabilities, canUseRearLyrics, rearLyricsPlugin, refreshSettingsDeviceCapabilities, rememberRearControlStatus, type RearLyricsStatus } from '../../../services/rearLyricsControl';
import { rearSettingsCanToggle, rearSettingsFingerprint } from './rearLyricsSettingsModel';

// src/components/modal/settings/useRearLyricsSettings.ts
export function useRearLyricsSettings(poll = true) {
    const [available] = useState(canUseRearLyrics);
    const [snapshot, setSnapshot] = useState<RearLyricsStatus | null>(() => {
        const capabilities = cachedSettingsDeviceCapabilities();
        return typeof capabilities?.rearHardwareSupported === 'boolean' ? { rearHardwareSupported: capabilities.rearHardwareSupported } : null;
    });
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);
    const [actionFailed, setActionFailed] = useState(false);
    const mounted = useRef(false);
    const revision = useRef(0);
    const locked = useRef(false);
    const polling = useRef<Promise<void>|null>(null);
    const current = useRef(snapshot);
    const commit = useCallback((result: RearLyricsStatus) => {
        const next = { ...result, rearHardwareSupported: result.rearHardwareSupported ?? current.current?.rearHardwareSupported };
        current.current = next; rememberRearControlStatus(result);
        setSnapshot(previous => previous && rearSettingsFingerprint(previous) === rearSettingsFingerprint(next) ? previous : next);
        setFailed(false);
    }, []);
    const refresh = useCallback(async (afterChange=false) => {
        // A preference write must supersede any status read that began before it.
        // Wait for that single read, then query once; do not add another poller.
        if(afterChange){revision.current++;await polling.current;}
        if (polling.current || locked.current || document.hidden) return;
        const plugin = rearLyricsPlugin();
        if (!plugin) return;
        const requestedAt = revision.current;
        const request=(async()=>{
        try {
            const result = await plugin.getRearLyricsStatus({ includeDiagnostics: false });
            if (mounted.current && requestedAt === revision.current) commit(result);
        } catch (error) {
            console.error('[settings/rear-lyrics] status unavailable', error);
            if (mounted.current && requestedAt === revision.current) setFailed(true);
        }
        })();
        polling.current=request;
        try{await request;}finally{if(polling.current===request)polling.current=null;}
    }, [commit]);
    useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; revision.current++; };
    }, []);
    useEffect(() => {
        if (!available) return;
        if (!poll) {
            let active = true;
            void refreshSettingsDeviceCapabilities().then(capabilities => {
                const supported = capabilities?.rearHardwareSupported;
                if (!active || typeof supported !== 'boolean' || current.current?.rearHardwareSupported === supported) return;
                const next = { ...current.current, rearHardwareSupported: supported };
                current.current = next;
                setSnapshot(next);
            });
            return () => { active = false; };
        }
        // A control page may have just mounted while a previous read is settling.
        const enter = async () => { await polling.current; if (active) void refresh(); };
        let active = true;
        void enter();
        const onVisibility = () => { if (!document.hidden) void refresh(); };
        const timer = window.setInterval(() => void refresh(), 3000);
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            active = false;
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, [available, poll, refresh]);
    const toggle = useCallback(async (showOnly=false) => {
        const plugin = rearLyricsPlugin();
        if (!plugin || locked.current || !rearSettingsCanToggle(current.current, false)) return;
        locked.current = true;
        revision.current++; // Invalidate a status read that started before the user's action.
        setBusy(true); setActionFailed(false);
        try {
            if (!showOnly && current.current?.enabled) await plugin.returnFromRearLyrics();
            else {const started=await plugin.startRearLyrics();if(!started?.verified&&!(current.current?.backendMode==='theme'&&started?.enabled))throw new Error('Rear display did not confirm startup');}
        } catch (error) {
            console.error('[settings/rear-lyrics] action failed', error);
            if (mounted.current) setActionFailed(true);
        } finally {
            // Read the persisted preference even after a launch failure; never pretend it switched off.
            try {
                const result = await plugin.getRearLyricsStatus({ includeDiagnostics: false });
                if (mounted.current) commit(result);
            } catch (error) {
                console.error('[settings/rear-lyrics] refresh after action failed', error);
                if (mounted.current) setFailed(true);
            }
            locked.current = false;
            if (mounted.current) setBusy(false);
        }
    }, [commit]);
    // A persisted write receipt wins over any status poll that started before the write.
    const acceptStatus = useCallback((result: RearLyricsStatus) => { revision.current++; if(mounted.current)commit(result); }, [commit]);
    return { available, snapshot, busy, failed, actionFailed, refresh, toggle, acceptStatus };
}
