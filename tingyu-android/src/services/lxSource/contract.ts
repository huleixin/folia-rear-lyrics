import type { AudioQualityPreference } from '../../types/onlineMusic';

// src/services/lxSource/contract.ts
export const LX_STANDARD_QUALITIES = ['128k', '320k', 'flac', 'flac24bit'] as const;
export const LX_EXTENDED_QUALITIES = ['hires', 'atmos', 'atmos_plus', 'master'] as const;
export const LX_EXTRA_PROTOCOL_QUALITIES = ['dolby', 'atmos_master', 'sky', 'vivid', 'jyeffect'] as const;
export const LX_QUALITIES = [...LX_STANDARD_QUALITIES, ...LX_EXTENDED_QUALITIES] as const;
export const LX_SUPPORTED_QUALITIES = [...LX_QUALITIES, ...LX_EXTRA_PROTOCOL_QUALITIES] as const;
export type LxQuality = typeof LX_SUPPORTED_QUALITIES[number];
export type LxAction = 'musicUrl' | 'lyric' | 'pic';
export interface LxCapability {
    name: string;
    qualitys: LxQuality[];
    actions?: LxAction[];
    wireQualities?: Partial<Record<LxQuality, string>>;
}
export type LxCapabilities = Record<string, LxCapability>;
export const LX_MAX_SCRIPT_BYTES = 5_242_880;
export const LX_MAX_SCRIPTS = 16;
export interface LxScript { id: string; name: string; generatedName?: boolean; version: string; description: string; author: string; homepage: string; code: string; codeRef?: string; disabled?: boolean; capabilities: LxCapabilities; importUrl?: string; importKind?:'file'|'url'; previous?: Omit<LxScript, 'previous'> }
export const lxScriptRevision = (script: Pick<LxScript, 'code' | 'codeRef'>) => script.codeRef ?? script.code;
export function parseLxScript(code: string): Omit<LxScript, 'capabilities'> {
    if (new TextEncoder().encode(code).length > LX_MAX_SCRIPT_BYTES) throw new Error('音源脚本不能超过 5 MiB');
    const header = code.replace(/^\uFEFF/, '').match(/^\s*\/\*\*?([\s\S]*?)\*\//)?.[1] || '';
    const field = (key: string) => (header.match(new RegExp('@' + key + '[ \\t]+([^\\r\\n]+)'))?.[1] || '').trim().slice(0, 160);
    if(/^\s*</.test(code))throw Error('返回了网页内容，请选择脚本原文');
    if(/^\s*(?:[\[{]|error\b|not found\b|forbidden\b|[45]\d\d\b)/i.test(code))throw Error('文件是数据或错误响应，请检查下载结果');
    if(!header.trim()||code.includes('\0'))throw Error('缺少脚本头部，或文件不是 LX 移动版脚本');
    if(/@(?:grant|match|namespace)\s/i.test(header)&&!/\blx\b/.test(code))throw Error('不支持其他插件格式，请使用 LX 移动版脚本');
    const id=crypto.randomUUID();
    const name = field('name');
    return { id, ...(!name && { generatedName: true }), name: name || '未命名音源 '+id.slice(0,8), version: field('version'), description: field('description'), author: field('author'), homepage: field('homepage'), code };
}
const LX_QUALITY_ALIAS_MAP: Record<string, LxQuality> = {
    '128k': '128k',
    '320k': '320k',
    flac: 'flac',
    flac24bit: 'flac24bit',
    flac_24bit: 'flac24bit',
    flac24: 'flac24bit',
    hires: 'hires',
    'hi-res': 'hires',
    hi_res: 'hires',
    atmos: 'atmos',
    atmos_plus: 'atmos_plus',
    atmos2: 'atmos_plus',
    atmos_2: 'atmos_plus',
    master: 'master',
    dolby: 'dolby',
    atmos_master: 'atmos_master',
    sky: 'sky',
    vivid: 'vivid',
    jyeffect: 'jyeffect',
};
const LX_STEREO_ORDER: readonly LxQuality[] = ['128k', '320k', 'flac', 'flac24bit', 'hires', 'master'];
const LX_FALLBACK_STEREO_DOWN: readonly LxQuality[] = ['hires', 'flac24bit', 'flac', '320k', '128k'];

export function normalizeLxQualityKey(raw: unknown): LxQuality | null {
    if (typeof raw !== 'string') return null;
    const key = raw.trim().toLowerCase();
    return LX_QUALITY_ALIAS_MAP[key] ?? null;
}

export function resolveLxWireQuality(capability: LxCapability | undefined, canonical: LxQuality): string {
    return capability?.wireQualities?.[canonical] ?? canonical;
}

export function isSpatialLxQuality(quality: string): boolean {
    return quality === 'atmos' || quality === 'atmos_plus' || quality === 'dolby'
        || quality === 'atmos_master' || quality === 'sky' || quality === 'vivid';
}

export function validateCapabilities(value: unknown): LxCapabilities {
    const result: LxCapabilities = {};
    if (!value || typeof value !== 'object') throw new Error('音源未声明支持的平台');
    for (const [key, item] of Object.entries(value)) {
        if (!['kw','kg','tx','wy','mg','local'].includes(key) || !item || typeof item !== 'object') continue;
        if (item.type !== 'music' || !Array.isArray(item.actions) || !Array.isArray(item.qualitys)) continue;
        const actions = (key === 'local' ? ['musicUrl','lyric','pic'] as const : ['musicUrl'] as const).filter(a => item.actions.includes(a));
        if (!actions.length) continue;
        const qualitySet = new Set<LxQuality>();
        const wireQualities: Partial<Record<LxQuality, string>> = {};
        for (const rawQuality of item.qualitys) {
            const miguKey: Record<string, LxQuality> = { pq: '128k', hq: '320k', sq: 'flac', zq24: 'flac24bit' };
            const canonical = normalizeLxQualityKey(rawQuality)
                ?? (key === 'mg' ? miguKey[String(rawQuality).trim().toLowerCase()] : undefined);
            if (!canonical) continue;
            if (!qualitySet.has(canonical)) {
                qualitySet.add(canonical);
                const rawText = String(rawQuality).trim();
                if (rawText !== canonical) wireQualities[canonical] = rawText;
            }
        }
        const preWire = (item as { wireQualities?: unknown }).wireQualities;
        if (preWire && typeof preWire === 'object' && !Array.isArray(preWire)) {
            for (const [k, v] of Object.entries(preWire)) {
                const canonical = normalizeLxQualityKey(k);
                if (canonical && qualitySet.has(canonical) && typeof v === 'string' && v.trim()) {
                    wireQualities[canonical] = v.trim();
                }
            }
        }
        const qualitys = LX_SUPPORTED_QUALITIES.filter(q => qualitySet.has(q));
        if (qualitys.length || key === 'local') {
            result[key] = {
                name: String(item.name || key).slice(0, 60),
                qualitys: key === 'local' ? [] : qualitys,
                actions: [...actions],
                ...(Object.keys(wireQualities).length ? { wireQualities } : {}),
            };
        }
    }
    if (!Object.keys(result).length) throw new Error('此脚本没有可用的 musicUrl 平台');
    return result;
}
function candidateChainForPreference(
    preference: AudioQualityPreference,
    downgrade: boolean,
    skipSpatial: boolean,
): readonly LxQuality[] {
    if (preference === 'atmos_plus' || preference === 'atmos_master') {
        const primary: LxQuality[] = preference === 'atmos_master' ? ['atmos_master', 'atmos_plus'] : ['atmos_plus'];
        if (skipSpatial) return downgrade ? LX_FALLBACK_STEREO_DOWN : [];
        return downgrade ? [...primary, 'atmos', 'dolby', ...LX_FALLBACK_STEREO_DOWN] : primary;
    }
    if (preference === 'atmos' || preference === 'dolby' || preference === 'sky' || preference === 'vivid') {
        const primary: LxQuality[] = [preference];
        const spatialAlt: LxQuality[] = preference === 'dolby' ? ['atmos'] : preference === 'atmos' ? ['dolby'] : ['atmos', 'dolby'];
        if (skipSpatial) return downgrade ? LX_FALLBACK_STEREO_DOWN : [];
        return downgrade ? [...primary, ...spatialAlt, ...LX_FALLBACK_STEREO_DOWN] : primary;
    }
    if (preference === 'jyeffect') {
        return downgrade ? ['jyeffect', ...LX_FALLBACK_STEREO_DOWN] : ['jyeffect'];
    }
    const stereoMap: Partial<Record<AudioQualityPreference, LxQuality>> = {
        standard: '128k',
        high: '320k',
        lossless: 'flac',
        flac24bit: 'flac24bit',
        hires: 'hires',
        master: 'master',
    };
    const target = stereoMap[preference] ?? '320k';
    if (!downgrade) return [target];
    const targetIdx = LX_STEREO_ORDER.indexOf(target);
    return LX_STEREO_ORDER.slice(0, targetIdx + 1).reverse();
}

/** Only equal or lower declared qualities on the target dimension are eligible; never silently upgrade or conflate distinct tiers. */
export function lxQualityAttempts(
    preference: AudioQualityPreference,
    supported: readonly LxQuality[],
    downgrade = true,
    options?: { skipSpatial?: boolean },
): LxQuality[] {
    const chain = candidateChainForPreference(preference, downgrade, options?.skipSpatial === true);
    const seen = new Set<LxQuality>();
    const out: LxQuality[] = [];
    for (const candidate of chain) {
        if (!seen.has(candidate) && supported.includes(candidate)) {
            seen.add(candidate);
            out.push(candidate);
        }
    }
    return out;
}
export function chooseLxQuality(preference: AudioQualityPreference, supported: readonly LxQuality[]): LxQuality {
    const attempts = lxQualityAttempts(preference, supported, true);
    if (attempts.length) return attempts[0];
    const first = LX_SUPPORTED_QUALITIES.find(q => supported.includes(q));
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
