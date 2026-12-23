import { buildColorOsLyricInfo } from '../utils/lyrics/colorOsLyricInfo';
import type { SongResult, LyricData } from '../types';
import { registerPlugin } from '@capacitor/core';

// src/platform/foliaColorOsLyrics.ts
// 历史插件名保持兼容；LyricInfo 现在发布到所有 Android ROM 的同一个 MediaSession。
// ColorOS 可原生消费，HyperOS 灵动岛等界面需另装支持 LyricInfo 的显示模块。
// supported 只代表播放器支持发布，不代表系统已安装接收模块或已显示歌词。

export interface ColorOsLyricsSupport {
    supported: boolean;
    /** Whether the current device was identified as ColorOS / OPlus ROM (15+). */
    nativeColorOs?: boolean;
    /** Parsed ColorOS major version; 0 = unknown/non-ColorOS. */
    colorOsMajor: number;
    /** Diagnostic evidence string (build property or fallback reason). */
    detail: string;
    /** User-controlled toggle persisted in native LyricsPreferences. */
    enabled?: boolean;
}

export interface ColorOsLyricStatusSnapshot {
    state: string;
    detail: string;
    sync?: string;
    verdict?: string;
    enabled?: boolean;
    nativeColorOs?: boolean;
    colorOsMajor?: number;
    romDetail?: string;
}

interface FoliaColorOsLyricsPlugin {
    isSupported(): Promise<ColorOsLyricsSupport>;
    setEnabled(options: { enabled: boolean }): Promise<{ ok: boolean; enabled: boolean }>;
    publish(options: {
        lyricInfo: string;
        renderModel?: string;
        hasTranslation: boolean;
        /** 与通知栏同一个歌曲身份；对不上时原生会拒绝这段歌词。 */
        songKey?: string | null;
        /** 这份歌词是否带逐字时间轴（统一仓库记录用）。 */
        hasWordByWord?: boolean;
        /** 是否用户手动选定（歌词匹配/导入）——统一仓库最高层级。 */
        userChoice?: boolean;
        /** 来源标识（统一仓库记录用），如 stage / stage-override。 */
        source?: string;
    }): Promise<{ ok: boolean; hash?: string }>;
    clear(options?: { songKey?: string | null }): Promise<void>;
    status(options?: { songKey?: string | null }): Promise<ColorOsLyricStatusSnapshot>;
    /** 用户手动选定歌词后调用：统一仓库记录升级为 userChoice 层级。 */
    markUserChoice(options: { songKey: string }): Promise<{ ok: boolean }>;
    /** 同步统一简繁规则（off / t2s）给原生，后台取词应用同一条规则。 */
    setVariantRule(options: { rule: string }): Promise<{ ok: boolean; changed: boolean }>;
    /** 把当前生效的歌词时间轴偏移同步给原生（正 = 延后，毫秒）；songKey 空即设备全局。 */
    setLyricOffset(options: { songKey?: string | null; offsetMs: number }): Promise<{ ok: boolean }>;
}

const FoliaColorOsLyrics = registerPlugin<FoliaColorOsLyricsPlugin>('FoliaColorOsLyrics');

const NOT_SUPPORTED: ColorOsLyricsSupport = {
    supported: false,
    nativeColorOs: false,
    colorOsMajor: 0,
    detail: 'unavailable',
    enabled: true,
};

let cachedSupport: ColorOsLyricsSupport | null = null;

export const getColorOsLyricsSupport = async (): Promise<ColorOsLyricsSupport> => {
    if (cachedSupport) return cachedSupport;
    try {
        const result = await FoliaColorOsLyrics.isSupported();
        cachedSupport = {
            supported: Boolean(result?.supported),
            nativeColorOs: typeof result?.nativeColorOs === 'boolean' ? result.nativeColorOs : Boolean(result?.supported),
            colorOsMajor: Number(result?.colorOsMajor ?? 0),
            detail: String(result?.detail ?? ''),
            enabled: result?.enabled !== false,
        };
    } catch {
        cachedSupport = NOT_SUPPORTED;
    }
    return cachedSupport;
};

export const setColorOsLyricsEnabled = async (enabled: boolean): Promise<boolean> => {
    try {
        const result = await FoliaColorOsLyrics.setEnabled({ enabled });
        const nextEnabled = result?.enabled !== undefined ? Boolean(result.enabled) : enabled;
        cachedSupport = cachedSupport ? { ...cachedSupport, enabled: nextEnabled } : null;
        return nextEnabled;
    } catch {
        return enabled;
    }
};

export const getColorOsLyricsStatus = async (songKey?: string | null): Promise<ColorOsLyricStatusSnapshot | null> => {
    try {
        return await FoliaColorOsLyrics.status(songKey ? { songKey } : undefined);
    } catch {
        return null;
    }
};

export interface ColorOsLyricPublishOptions {
    renderModel?: string;
    hasWordByWord?: boolean;
    userChoice?: boolean;
    source?: string;
}

export const publishColorOsLyricInfo = async (
    lyricInfo: string,
    hasTranslation: boolean,
    songKey: string | null,
    options?: ColorOsLyricPublishOptions,
): Promise<boolean> => {
    try {
        const result = await FoliaColorOsLyrics.publish({
            lyricInfo,
            hasTranslation,
            songKey,
            ...(options ?? {}),
        });
        return Boolean(result?.ok);
    } catch {
        return false;
    }
};

/** 用户手动选定歌词（匹配/导入）后调用，原生统一仓库升级为 userChoice 层级。 */
export const markLyricUserChoice = async (songKey: string): Promise<boolean> => {
    try {
        const result = await FoliaColorOsLyrics.markUserChoice({ songKey });
        return Boolean(result?.ok);
    } catch {
        return false;
    }
};

/** 把统一简繁规则同步给原生；原生据此转换后台独立取词的歌词。 */
export const setLyricVariantRule = async (rule: 'off' | 't2s'): Promise<void> => {
    try {
        await FoliaColorOsLyrics.setVariantRule({ rule });
    } catch {
        // 规则同步失败不影响前台显示；后台短暂沿用旧规则，下次同步纠正。
    }
};

export const setLyricOffset = async (songKey: string | null, offsetMs: number): Promise<void> => {
    try {
        await FoliaColorOsLyrics.setLyricOffset({ songKey, offsetMs });
    } catch {
        // 偏移同步失败只影响原生兜底链的校准，前台照常；下次换歌/调整会再同步。
    }
};

/**
 * 撤掉歌词。
 *
 * 带 songKey = 只宣告「这一首没有词」，原生给这一首写空时间轴，已经预取好的下一首不受影响。
 * 不带 = 整条通道作废（停止播放）。
 */
export const clearColorOsLyricInfo = async (songKey?: string | null): Promise<void> => {
    try {
        await FoliaColorOsLyrics.clear(songKey ? { songKey } : undefined);
    } catch {
        // 同上。
    }
};

/** 诊断用：这一首的歌词在原生侧是什么状态（ready / none / pending）。 */
export const readColorOsLyricState = async (songKey?: string | null): Promise<string> => {
    try {
        const result = await FoliaColorOsLyrics.status(songKey ? { songKey } : undefined);
        return String(result?.state ?? 'unknown');
    } catch {
        return 'unavailable';
    }
};

export const commitUserLyricChoice=async(song:SongResult,lyrics:LyricData|null):Promise<boolean>=>{
    if(!lyrics)return false;
    const built=buildColorOsLyricInfo({songId:String(song.id),title:song.name,durationMs:song.durationMs,lines:lyrics.lines,isWordByWord:lyrics.isWordByWord});
    if(!built)return false;
    const {getPlaybackSongKey}=await import('../utils/appPlaybackGuards');
    return publishColorOsLyricInfo(built.lyricInfo,built.hasTranslation,getPlaybackSongKey(song),{userChoice:true,hasWordByWord:lyrics.isWordByWord,source:'stage-override',renderModel:JSON.stringify(lyrics)});
};
