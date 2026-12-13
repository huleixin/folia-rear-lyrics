import { create } from 'zustand';
import { isCapacitorAndroid } from '../platform/runtime';
import { getTingyuPlayback } from '../platform/tingyuPlayback';

// src/services/nativeDolbyCapabilities.ts

export interface DolbyCodecSupport {
    supported: boolean;
    hardware: boolean;
    software: boolean;
    decoders: string[];
}

export type DolbyRenderMode = 'atmos-spatial' | 'compatible-stereo' | 'unsupported';

export interface DolbyCapabilityReport {
    renderMode: DolbyRenderMode;
    canPlayDolby: boolean;
    atmosRendering: boolean;
    summary: string;
    outputRoute: string;
    deviceAdvertisesEac3: boolean;
    deviceAdvertisesEac3Joc: boolean;
    deviceAdvertisesAc4: boolean;
    directEac3Supported: boolean;
    directJocSupported: boolean;
    directAc4Supported: boolean;
    spatializerAvailable: boolean;
    spatializerEnabled: boolean;
    spatializerCanSpatializeMultichannel: boolean;
    codecs: {
        ac3: DolbyCodecSupport;
        eac3: DolbyCodecSupport;
        eac3Joc: DolbyCodecSupport;
        ac4: DolbyCodecSupport;
    };
    checkedAtMs?: number;
}

interface DolbyCapabilitiesState {
    report: DolbyCapabilityReport | null;
    loading: boolean;
    setReport: (report: DolbyCapabilityReport | null) => void;
}

export const useDolbyCapabilitiesStore = create<DolbyCapabilitiesState>(set => ({
    report: null,
    loading: false,
    setReport: report => set({ report, loading: false }),
}));

let inflight: Promise<DolbyCapabilityReport | null> | null = null;
let listenerAttached = false;

export function attachDolbyCapabilitiesListener(): void {
    if (listenerAttached || typeof window === 'undefined') return;
    listenerAttached = true;
    window.addEventListener('tingyu-dolby-capabilities', (event: Event) => {
        const detail = (event as CustomEvent<DolbyCapabilityReport | undefined>).detail;
        if (detail && typeof detail.renderMode === 'string') {
            useDolbyCapabilitiesStore.getState().setReport(detail);
        }
    });
}

export async function refreshDolbyCapabilities(): Promise<DolbyCapabilityReport | null> {
    attachDolbyCapabilitiesListener();
    if (!isCapacitorAndroid()) return null;
    if (inflight) return inflight;
    useDolbyCapabilitiesStore.setState({ loading: true });
    inflight = (async () => {
        try {
            const native = getTingyuPlayback<{
                dolbyCapabilities?: () => Promise<DolbyCapabilityReport>;
            }>();
            if (typeof native.dolbyCapabilities !== 'function') {
                useDolbyCapabilitiesStore.setState({ loading: false });
                return null;
            }
            const report = await native.dolbyCapabilities();
            if (report && typeof report.renderMode === 'string') {
                useDolbyCapabilitiesStore.getState().setReport(report);
                return report;
            }
        } catch {
            // Keep previous or null report when bridge is unavailable.
        }
        useDolbyCapabilitiesStore.setState({ loading: false });
        return useDolbyCapabilitiesStore.getState().report;
    })().finally(() => {
        inflight = null;
    });
    return inflight;
}
