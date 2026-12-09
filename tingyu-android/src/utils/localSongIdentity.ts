import type { LocalSong } from '../types';

// src/utils/localSongIdentity.ts
// File evidence only: display metadata is never an identity key. Preserve path case.
const decode = (value: string) => { try { return decodeURIComponent(value); } catch { return value; } };
export const normalizeIdentityPath = (value: string): string => {
    const path = value.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/$/, '');
    return path.replace(/^\/?(?:sdcard|storage\/emulated\/0|storage\/self\/primary)(?=\/|$)/, 'primary:')
        .replace(/^\/?storage\/([^/]+)(?=\/|$)/, (_, volume: string) => volume.toLowerCase() + ':')
        .replace(/^(?:external|external_primary|primary)(?:[/:]|$)/, 'primary:')
        .replace(/^([A-Fa-f0-9]{4}-[A-Fa-f0-9]{4})(?:[/:]|$)/, (_, volume: string) => volume.toLowerCase() + ':')
        .replace(/^([^/:]+:)\//, '$1');
};
export function localSourceAliases(source: string): string[] {
    if (!source) return [];
    if (source.startsWith('file://')) return [`path:${normalizeIdentityPath(decode(source.slice(7)))}`];
    if (!source.startsWith('content://')) return [`path:${normalizeIdentityPath(source)}`];
    const result = [`uri:${source}`];
    try {
        const uri = new URL(source);
        const doc = decode(uri.pathname.split('/document/')[1] || '');
        if (uri.host === 'com.android.externalstorage.documents' && doc.includes(':')) {
            const colon = doc.indexOf(':');
            const volume = doc.slice(0, colon).toLowerCase().replace(/^external(?:_primary)?$/, 'primary');
            result.push(`path:${volume}:${doc.slice(colon + 1)}`);
        } else if (uri.host === 'com.android.providers.media.documents' && /^audio:\d+$/.test(doc)) {
            result.push(`ref:${doc.slice(6)}`);
        } else if (uri.host === 'media' && /\/audio\/media\/\d+$/.test(uri.pathname)) {
            result.push(`ref:${uri.pathname.split('/').pop()}`);
        } else if (doc.startsWith('raw:/')) {
            result.push(...localSourceAliases(doc.slice(4)));
        }
    } catch { /* An opaque provider URI remains an exact URI identity. */ }
    return result;
}
export function getLocalSongIdentityAliases(song: LocalSong): string[] {
    const aliases = [...(song.identityAliases || [])];
    if (song.sourceUri) aliases.push(...localSourceAliases(song.sourceUri));
    if (song.sourcePath) aliases.push(...localSourceAliases(song.sourcePath));
    if (song.nativeAudioRef) {
        aliases.push(`ref:${song.nativeAudioRef}`);
        if (/^(file|saf)-/.test(song.nativeAudioRef)) {
            try {
                const encoded = song.nativeAudioRef.slice(song.nativeAudioRef.indexOf('-') + 1);
                const bytes = Uint8Array.from(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
                const source = new TextDecoder().decode(bytes);
                aliases.push(...localSourceAliases(source));
            } catch { /* Keep the exact ref when a legacy locator cannot be decoded. */ }
        }
    } else if (song.filePath) aliases.push(...localSourceAliases(song.filePath));
    return [...new Set(aliases.filter(Boolean))];
}
export function songMatchesFolder(song: LocalSong, path: string): boolean {
    const folder = (song.folderName || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const display = path.replace(/^\/+|\/+$/g, '');
    if (folder === display || folder.startsWith(display + '/')) return true;
    const normalizedFolder = normalizeIdentityPath(folder);
    const normalizedTarget = normalizeIdentityPath(path);
    if (normalizedFolder === normalizedTarget || normalizedFolder.startsWith(normalizedTarget.endsWith(':') ? normalizedTarget : normalizedTarget + '/')) return true;
    const target = localSourceAliases(path).find(alias => alias.startsWith('path:'));
    if (!target) return false;
    const prefix = target.endsWith(':') ? target : target + '/';
    return getLocalSongIdentityAliases(song).some(alias => alias.startsWith(prefix));
}
