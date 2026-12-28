// src/components/visualizer/monet/monetPortraitLoader.ts
// One cancellable, bounded cover load: decode and load events can finish in either order.
const RETRY_DELAYS_MS = [300, 1000];

type PortraitLoadOptions = {
    createImage?: () => HTMLImageElement;
    schedule?: (callback: () => void, delayMs: number) => () => void;
    onFailure?: () => void;
};

const scheduleRetry = (callback: () => void, delayMs: number) => {
    const timer = window.setTimeout(callback, delayMs);
    return () => window.clearTimeout(timer);
};

export const loadMonetPortrait = (
    src: string,
    onReady: () => void,
    {
        createImage = () => new Image(),
        schedule = scheduleRetry,
        onFailure = () => console.warn('[MonetPortrait] Cover unavailable, keeping the previous image.'),
    }: PortraitLoadOptions = {},
): (() => void) => {
    let active: HTMLImageElement | undefined;
    let cancelRetry: (() => void) | undefined;

    const detach = (image: HTMLImageElement) => {
        active = undefined;
        image.onload = null;
        image.onerror = null;
    };

    const attempt = (index: number) => {
        const image = createImage();
        active = image;
        const finish = (ready: boolean) => {
            if (active !== image) return;
            detach(image);
            if (ready) {
                onReady();
                return;
            }
            // Dead object URLs and inline bytes cannot be repaired by retrying.
            if (index >= RETRY_DELAYS_MS.length || /^(blob|data):/i.test(src)) {
                onFailure();
                return;
            }
            const cancel = schedule(() => {
                if (cancelRetry !== cancel) return;
                cancelRetry = undefined;
                attempt(index + 1);
            }, RETRY_DELAYS_MS[index]);
            cancelRetry = cancel;
        };
        let loaded = false;
        let decoding = typeof image.decode === 'function';
        const checkLoadResult = () => {
            decoding = false;
            if (loaded || image.complete) finish(loaded || image.naturalWidth > 0);
        };
        image.onload = () => {
            loaded = true;
            if (!decoding) finish(true);
        };
        image.onerror = () => finish(false);
        image.decoding = 'async';
        image.src = src;
        if (active !== image) return;
        if (decoding) image.decode().then(() => finish(true), checkLoadResult);
        else checkLoadResult();
    };

    attempt(0);
    return () => {
        cancelRetry?.();
        cancelRetry = undefined;
        if (active) {
            const image = active;
            detach(image);
            image.removeAttribute('src');
        }
    };
};
