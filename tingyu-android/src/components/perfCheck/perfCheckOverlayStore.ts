import { create } from 'zustand';

// src/components/perfCheck/perfCheckOverlayStore.ts
// Controls visibility of the full-screen PerfCheck overlay on Android/Web.

type PerfCheckOverlayState = {
    open: boolean;
    setOpen: (open: boolean) => void;
};

export const usePerfCheckOverlayStore = create<PerfCheckOverlayState>(set => ({
    open: false,
    setOpen: open => set({ open }),
}));

export const openPerfCheckOverlay = (): void => usePerfCheckOverlayStore.getState().setOpen(true);
