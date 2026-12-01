import type { AudioQualityPreference } from '../../types/onlineMusic';

// src/services/lxSource/contract.ts
export const LX_QUALITIES = ['128k', '320k', 'flac', 'flac24bit'] as const;
export type LxQuality = typeof LX_QUALITIES[number];
export type LxAction = 'musicUrl' | 'lyric' | 'pic';
export interface LxCapability { name: string; qualitys: LxQuality[]; actions?: LxAction[] }
export type LxCapabilities = Record<string, LxCapability>;
export const LX_MAX_SCRIPT_BYTES = 5_242_880;
export const LX_MAX_SCRIPTS = 16;
export interface LxScript { id: string; name: string; version: string; description: string; author: string; homepage: string; code: string; codeRef?: string; disabled?: boolean; capabilities: LxCapabilities; importUrl?: string; importKind?:'file'|'url'; previous?: Omit<LxScript, 'previous'> }
export const lxScriptRevision = (script: Pick<LxScript, 'code' | 'codeRef'>) => script.codeRef ?? script.code;
export function parseLxScript(code: string): Omit<LxScript, 'capabilities'> {
    if (new TextEncoder().encode(code).length > LX_MAX_SCRIPT_BYTES) throw new Error('音源脚本不能超过 5 MiB');
    const header = code.replace(/^\uFEFF/, '').match(/^\s*\/\*\*?([\s\S]*?)\*\//)?.[1] || '';
    const field = (key: string) => (header.match(new RegExp('@' + key + '\\s+([^\\r\\n]+)'))?.[1] || '').trim().slice(0, 160);
    if (!field('name')) throw new Error('缺少脚本头部 @name');
    return { id: crypto.randomUUID(), name: field('name'), version: field('version'), description: field('description'), author: field('author'), homepage: field('homepage'), code };
}
export function validateCapabilities(value: unknown): LxCapabilities {
    const result: LxCapabilities = {};
    if (!value || typeof value !== 'object') throw new Error('音源未声明支持的平台');
    for (const [key, item] of Object.entries(value)) {
        if (!['kw','kg','tx','wy','mg','local'].includes(key) || !item || typeof item !== 'object') continue;
        if (item.type !== 'music' || !Array.isArray(item.actions) || !Array.isArray(item.qualitys)) continue;
        const actions = (key === 'local' ? ['musicUrl','lyric','pic'] as const : ['musicUrl'] as const).filter(a => item.actions.includes(a));
        if (!actions.length) continue;
        const qualitys = LX_QUALITIES.filter(q => Array.isArray(item.qualitys) && item.qualitys.includes(q));
        if (qualitys.length || key === 'local') result[key] = { name: String(item.name || key).slice(0, 60), qualitys: key === 'local' ? [] : qualitys, actions: [...actions] };
    }
    if (!Object.keys(result).length) throw new Error('此脚本没有可用的 musicUrl 平台');
    return result;
}
function lxTargetIndex(preference: AudioQualityPreference): number {
    const idx = ['standard', 'high', 'lossless', 'hires'].indexOf(preference);
    if (idx >= 0) return idx;
    // 母带/空间音频等平台专属档位在 LX 协议中最高对应 flac24bit (index 3)
    return 3;
}

/** Only equal or lower declared qualities are eligible; never silently upgrade. */
export function lxQualityAttempts(preference: AudioQualityPreference, supported: readonly LxQuality[], downgrade = true): LxQuality[] {
    const target = lxTargetIndex(preference);
    const result = LX_QUALITIES.slice(0, target + 1).filter(q => supported.includes(q)).reverse();
    if (!downgrade) return supported.includes(LX_QUALITIES[target]) ? [LX_QUALITIES[target]] : [];
    return result;
}
export function chooseLxQuality(preference: AudioQualityPreference, supported: readonly LxQuality[]): LxQuality {
    const target = lxTargetIndex(preference);
    for (let i = target; i >= 0; i--) if (supported.includes(LX_QUALITIES[i])) return LX_QUALITIES[i];
    const first = LX_QUALITIES.find(q => supported.includes(q));
    if (!first) throw new Error('音源不支持此音质');
    return first;
}
const LX_LOCAL_SUFFIXES = ['.localhost', '.local', '.localdomain', '.internal', '.intranet', '.lan', '.home', '.corp', '.home.arpa'] as const;

function isPublicIpv4Bytes(bytes: readonly number[]): boolean {
    if (bytes.length !== 4 || bytes.some(b => !Number.isInteger(b) || b < 0 || b > 255)) return false;
    const [first, second, third, fourth] = bytes;
    return first >= 1 && first <= 223 && first !== 10 && first !== 127 &&
        !(first === 100 && second >= 64 && second <= 127) && !(first === 169 && second === 254) &&
        !(first === 172 && second >= 16 && second <= 31) &&
        !(first === 192 && (second === 168 || (second === 0 && (third === 2 || (third === 0 && fourth !== 9 && fourth !== 10))))) &&
        !(first === 192 && second === 88 && third === 99) &&
        !(first === 198 && ((second >= 18 && second <= 19) || (second === 51 && third === 100))) &&
        !(first === 203 && second === 0 && third === 113);
}

function parseIpv6Bytes(rawHost: string): number[] | null {
    if (!rawHost || rawHost.includes('%')) return null;
    let host = rawHost;
    let ipv4Tail: number[] | null = null;
    if (host.includes('.')) {
        const lastColon = host.lastIndexOf(':');
        if (lastColon < 0) return null;
        const tailParts = host.slice(lastColon + 1).split('.');
        if (tailParts.length !== 4 || tailParts.some(p => !/^\d+$/.test(p) || Number(p) > 255)) return null;
        ipv4Tail = tailParts.map(Number);
        host = host.slice(0, lastColon);
    }
    const doubleColonParts = host.split('::');
    if (doubleColonParts.length > 2) return null;
    const parseGroups = (part: string) => part ? part.split(':') : [];
    const head = parseGroups(doubleColonParts[0]);
    const tail = doubleColonParts.length === 2 ? parseGroups(doubleColonParts[1]) : [];
    const targetGroups = ipv4Tail ? 6 : 8;
    if (doubleColonParts.length === 1 && head.length !== targetGroups) return null;
    const missing = targetGroups - (head.length + tail.length);
    if (missing < 0 || (doubleColonParts.length === 2 && missing === 0 && head.length + tail.length > targetGroups)) return null;
    const groups = [...head, ...Array<string>(doubleColonParts.length === 2 ? missing : 0).fill('0'), ...tail];
    if (groups.length !== targetGroups || groups.some(g => !/^[0-9a-f]{1,4}$/i.test(g))) return null;
    const bytes: number[] = [];
    for (const group of groups) {
        const value = parseInt(group, 16);
        bytes.push((value >> 8) & 0xff, value & 0xff);
    }
    if (ipv4Tail) bytes.push(...ipv4Tail);
    return bytes;
}

function isPublicIpv6Literal(host: string): boolean {
    const bytes = parseIpv6Bytes(host);
    if (!bytes || bytes.length !== 16) return false;
    if (bytes.every(b => b === 0)) return false;
    if (bytes.slice(0, 15).every(b => b === 0) && bytes[15] === 1) return false;
    if (bytes[0] === 0xfe && (bytes[1] & 0xc0) === 0x80) return false;
    if (bytes[0] === 0xfe && (bytes[1] & 0xc0) === 0xc0) return false;
    if (bytes[0] === 0xff) return false;
    if ((bytes[0] & 0xfe) === 0xfc) return false;
    if (bytes.slice(0, 10).every(b => b === 0) && bytes[10] === 0xff && bytes[11] === 0xff) {
        return isPublicIpv4Bytes(bytes.slice(12));
    }
    const nat64Prefix = [0, 100, 255, 155, 0, 0, 0, 0, 0, 0, 0, 0];
    if (nat64Prefix.every((v, idx) => bytes[idx] === v)) {
        return isPublicIpv4Bytes(bytes.slice(12));
    }
    if ((bytes[0] & 0xe0) !== 0x20) return false;
    if (bytes[0] === 32 && bytes[1] === 1 && bytes[2] === 13 && bytes[3] === 184) return false;
    if (bytes[0] === 32 && bytes[1] === 1 && bytes[2] === 0 && bytes[3] === 0) return false;
    if (bytes[0] === 32 && bytes[1] === 2) return isPublicIpv4Bytes(bytes.slice(2, 6));
    return true;
}

export function validateRemoteUrl(input: string): string {
    const url = new URL(input);
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || /^https?:\/\/[^/?#]*@/i.test(input.trim())) {
        throw new Error('音源地址必须为公网 HTTP(S) 地址');
    }
    if (host.includes(':')) {
        if (!isPublicIpv6Literal(host)) throw new Error('音源地址必须为公网 HTTP(S) 地址');
        return url.href;
    }
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
        if (!isPublicIpv4Bytes(host.split('.').map(Number))) throw new Error('音源地址必须为公网 HTTP(S) 地址');
        return url.href;
    }
    if (!host.includes('.') || host === 'localhost' || LX_LOCAL_SUFFIXES.some(suffix => host.endsWith(suffix))) {
        throw new Error('音源地址必须为公网 HTTP(S) 地址');
    }
    return url.href;
}
