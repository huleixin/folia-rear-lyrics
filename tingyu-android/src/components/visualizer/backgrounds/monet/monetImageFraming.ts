import type { MonetImageFraming, MonetImageFramings, MonetImageOrientation } from '../../../../types';

// Resolves the uploaded foreground independently of the overscanned ambient fill.
export const DEFAULT_MONET_IMAGE_FRAMING: MonetImageFraming = { fit: 'contain', zoom: 1, x: 0, y: 0 };

const clamp = (value: unknown, min: number, max: number, fallback: number) => (
    typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
);

export const normalizeMonetImageFraming = (value: unknown): MonetImageFraming => {
    const framing = value as Partial<MonetImageFraming> | null | undefined;
    return {
        fit: framing?.fit === 'cover' ? 'cover' : 'contain',
        zoom: clamp(framing?.zoom, 1, 2, 1),
        x: clamp(framing?.x, -1, 1, 0),
        y: clamp(framing?.y, -1, 1, 0),
    };
};

export const normalizeMonetImageFramings = (value: unknown): MonetImageFramings => {
    const modes = value as Partial<MonetImageFramings> | null | undefined;
    return { portrait: normalizeMonetImageFraming(modes?.portrait), landscape: normalizeMonetImageFraming(modes?.landscape) };
};

interface Size { width: number; height: number }
export const monetImageOrientation = (size: Size): MonetImageOrientation => size.width > size.height ? 'landscape' : 'portrait';

// On each axis the picture stays fully inside its available margin, or fully covers that axis if cropped.
export function resolveMonetImageRect(image: Size, container: Size, framing: MonetImageFraming) {
    if (image.width <= 0 || image.height <= 0 || container.width <= 0 || container.height <= 0) return null;
    const fit = framing.fit === 'cover' ? Math.max : Math.min;
    const scale = fit(container.width / image.width, container.height / image.height) * framing.zoom;
    const width = image.width * scale, height = image.height * scale;
    const travelX = Math.abs(container.width - width) / 2, travelY = Math.abs(container.height - height) / 2;
    return { width, height, travelX, travelY, left: (container.width - width) / 2 + travelX * framing.x,
        top: (container.height - height) / 2 + travelY * framing.y };
}

export function panMonetImage(framing: MonetImageFraming, travelX: number, travelY: number, dx: number, dy: number) {
    return {
        ...framing,
        x: travelX > 0.5 ? clamp(framing.x + dx / travelX, -1, 1, framing.x) : framing.x,
        y: travelY > 0.5 ? clamp(framing.y + dy / travelY, -1, 1, framing.y) : framing.y,
    };
}
