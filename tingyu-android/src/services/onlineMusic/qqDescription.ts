import type { ProviderCollection } from '../../types/onlineMusic';

// src/services/onlineMusic/qqDescription.ts
// QQ collection descriptions contain legacy HTML breaks and entities. Return display text only.
const NAMED_ENTITIES: Record<string, string> = {
    nbsp: ' ', quot: '"', apos: "'", lt: '<', gt: '>', amp: '&',
};

export const normalizeQqDescription = (value: unknown): string => {
    if (typeof value !== 'string') return '';
    return value.replace(/<br\s*\/?>|\r\n/gi, '\n')
        .replace(/&(#[0-9]+|#[xX][0-9a-fA-F]+|nbsp|quot|apos|lt|gt|amp);/g, (entity, key: string) => {
            if (!key.startsWith('#')) return NAMED_ENTITIES[key] ?? entity;
            const hex = key[1]?.toLowerCase() === 'x';
            const point = Number.parseInt(key.slice(hex ? 2 : 1), hex ? 16 : 10);
            if (!Number.isFinite(point) || point === 0 || point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return entity;
            return String.fromCodePoint(point);
        })
        .replace(/\u00a0/g, ' ')
        .replace(/\r\n/g, '\n')
        .replace(/\n(?:[^\S\n]*\n)+/g, '\n\n')
        .trim();
};

export const withNormalizedQqDescription = (collection: ProviderCollection): ProviderCollection => {
    if (collection.description === undefined) return collection;
    const description = normalizeQqDescription(collection.description);
    return description === collection.description ? collection : { ...collection, description };
};
