// src/utils/lyrics/lrcTimestamp.ts
// Normalize line-head LRC timestamps only. Inline text and enhanced word markers stay intact.
const LINE_HEAD_TAGS = /^[ \t]*(?:(?:\[\[\d{2}:\d{2}(?:[.:]\d{2,3})?\]\]|\[\d{2}:\d{2}(?:[.:]\d{2,3})?\])(?!\]))+/gm;
const HEAD_TAG = /\[\[?(\d{2}:\d{2})([.:]\d{2,3})?\]\]?/g;

export const normalizeLrcLineHeads = (text: string): string => text.replace(
    LINE_HEAD_TAGS,
    head => head.trim().replace(HEAD_TAG, (_tag, time: string, fraction?: string) => `[${time}${fraction ?? '.00'}]`),
);
