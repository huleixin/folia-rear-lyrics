import type { TFunction } from 'i18next';
import type { PageSection } from '../../../types/nativePages';

// Shared detail state for Android page models and the mobile web surface.

export function detailNotice(t: TFunction, state: {
    status?: 'idle' | 'loading' | 'ready' | 'error';
    loaded: number;
    visible: number;
    refreshFailed?: boolean;
    errorText?: string;
    retry?: string;
}): PageSection | undefined {
    if (state.status === 'error' || state.refreshFailed) return {
        id: 'error', layout: 'inlineNotice',
        text: (state.errorText ?? t('mobileLibrary.loadFailed')) + (state.loaded || state.status === 'ready' ? ' · 已保留上次内容' : ''),
        more: state.retry, moreLabel: t('mobileLibrary.retry'),
    };
    if (state.visible) return;
    if (state.status !== 'ready') return state.loaded ? undefined : {
        id: 'loading', layout: 'inlineNotice', text: t('mobileLibrary.loading'),
    };
    return { id: 'empty', layout: 'inlineNotice',
        text: t(state.loaded ? 'mobileLibrary.noResults' : 'mobileLibrary.emptyCollection') };
}
