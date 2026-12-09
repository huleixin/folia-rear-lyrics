import { useEffect } from 'react';

// Refresh the existing storage totals only when native committed cache usage changes.
export function useOfflineCacheUsage(visible: boolean, refresh: (signal: AbortSignal) => Promise<void>) {
    useEffect(() => {
        if (!visible) return;
        const controller = new AbortController();
        let running = false;
        let dirty = false;
        const changed = async () => {
            if (running) { dirty = true; return; }
            running = true;
            try {
                do {
                    dirty = false;
                    await refresh(controller.signal);
                } while (dirty && !controller.signal.aborted);
            } finally { running = false; }
        };
        const timer = window.setTimeout(changed, 0);
        window.addEventListener('tingyu-offline-cache-usage', changed);
        return () => {
            controller.abort();
            window.clearTimeout(timer);
            window.removeEventListener('tingyu-offline-cache-usage', changed);
        };
    }, [visible, refresh]);
}
