// src/types/nativePages.ts
// Presentation-only contract. Provider objects, credentials and playback engines stay in JS.
import type { NativeSettingsDocument } from './nativeSettingsDocument';
export type NativePageId = 'home' | 'collection' | 'search' | 'settings';
export type PageEvent = { text?: string; value?: number };
export type PageActions = Record<string, (event: PageEvent) => void>;
export type PageItem = {
    id: string; title: string; subtitle?: string; image?: string; action?: string;
    secondary?: string; secondaryLabel?: string; disabled?: boolean; selected?: boolean; locked?: boolean;
    number?: string; duration?: string;
    audioSpecs?: string[]; audioSpecsLabel?: string;
    audioFormatLabel?: string;
    sourceLabel?: string;
    audioCacheKey?:string; audioCached?:boolean; audioCachedLabel?:string;
};
export type PageSection = {
    id: string; title?: string; layout: 'rows' | 'cards' | 'hero' | 'chips' | 'input' | 'message' | 'inlineNotice' | 'quickLinks' | 'footprintCard' | 'discoverCards' | 'discoveryHero' | 'radarCards' | 'textActions' | 'bars';
    items?: PageItem[]; text?: string; value?: string; placeholder?: string; action?: string;
    submit?: string; more?: string; moreLabel?: string; busy?: boolean; expanded?: boolean;
    rowKeys?: string[];
    total?: number; offset?: number; request?: string; key?: string; image?: string;
    description?: string; creator?: string; creatorImage?: string;
    activeKey?:string;playing?:boolean;activeIndex?:number;locateRevision?:number;pendingKey?:string;
    footerAction?: string; footerLabel?: string;
};
export type NativePageModel = {
    key: string; title: string; subtitle?: string; leading?: string; trailing?: string;
    trailingLabel?: string; /** 顶部右侧胶囊的前置图标（lucide 几何名），本地音源用 smartphone。 */
    trailingIcon?: string; background?: 'home' | 'dark'; sections: PageSection[];
    bottomClearance?: number; topPadding?: number;
    refreshAction?: string; refreshing?: boolean;
    document?:NativeSettingsDocument;
};
export type NativePageFrame = {
    id: NativePageId; session: string; generation: number; revision: number; enabled: boolean;
    left: number; top: number; width: number; height: number; viewportWidth: number;
    safeTop: number; safeBottom: number; model: NativePageModel;
    navigation?: string;
};
export type NativePageEvent = { nativeDispatchedAt?:number;nativeGestureId?:number; id: NativePageId; session: string; key: string; action: string; text?: string; value?: number };
