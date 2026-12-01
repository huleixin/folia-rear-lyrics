import { isEmbeddedPerfCheck } from './perfCheckPlatform';
import { openPerfCheckOverlay } from './perfCheckOverlayStore';

// src/components/perfCheck/openPerfCheck.ts
export const openPerfCheck = (): boolean => {
    if (isEmbeddedPerfCheck()) {
        openPerfCheckOverlay();
        return true;
    }
    return false;
};
