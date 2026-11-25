import React from 'react';
import { usePerfCheckOverlayStore } from './perfCheckOverlayStore';

// src/components/perfCheck/PerfCheckOverlay.tsx
// Lazy-loaded full-screen PerfCheck overlay so startup bundle size is unaffected until opened.

const PerfCheckApp = React.lazy(() => import('./PerfCheckApp'));

const PerfCheckOverlay: React.FC = () => {
    const open = usePerfCheckOverlayStore(state => state.open);
    const setOpen = usePerfCheckOverlayStore(state => state.setOpen);
    if (!open) return null;
    return (
        <React.Suspense fallback={null}>
            <PerfCheckApp embedded onClose={() => setOpen(false)} />
        </React.Suspense>
    );
};

export default PerfCheckOverlay;
