import React, { useCallback, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { LibrarySuiteStageProps } from '../../core/contracts/suite';
import { useMobileLibraryStore } from '../../../stores/useMobileLibraryStore';
import { useSearchNavigationStore } from '../../../stores/useSearchNavigationStore';
import { resolveHomeSearchSource } from '../../../stores/useHomeSourceStore';
import { useSettingsModalStore } from '../../../stores/useSettingsModalStore';
import { commitPrimaryNavigation } from '../../../services/nativeShellCommit';
import MobileMiniPlayer from './MobileMiniPlayer';
import TingyuNavIcon from './TingyuNavIcon';
import './mobileLibrary.css';
import '../../../styles/mobileGlass.css';
import { useMobileGlass } from '../../../hooks/useMobileGlass';
import { useMobileFooterMotion } from './useMobileFooterMotion';
import './mobileFooterMotion.css';
import './mobileAdaptive.css';
import { useMediaQuery } from '../../../hooks/useMediaQuery';
import { useNativeGlassNav } from '../../../hooks/useNativeGlassNav';
import { useComposeChrome } from '../../../hooks/useComposeChrome';
import { COMPOSE_CHROME,PREHIDE_COMPOSE_CHROME } from '../../../services/nativeChrome';
import { useReducedMotionFor } from '../../../hooks/useReducedMotionFor';
import { useAppViewStore } from '../../../stores/useAppViewStore';
import { isStageSurface, usePlayerViewModeStore } from '../../../stores/usePlayerViewModeStore';
import '../../../styles/composeChrome.css';

// src/library/suites/mobile/MobileLibraryStage.tsx
function MobileLibraryStage(props: LibrarySuiteStageProps) {
    const { t } = useTranslation();
    const page = useMobileLibraryStore((state) => state.page);
    const localMusicOpen = useMobileLibraryStore((state) => state.localMusicOpen);
    const searchOpen = useSearchNavigationStore((state) => state.isSearchOpen);
    const settingsOpen = useSettingsModalStore((state) => state.settingsModalState.isOpen);
    // 设置二/三级页：底部导航也要收起来（只有设置主页保留）。
    const settingsSubview = useSettingsModalStore((state) => state.isSubSettingsViewOpen);
    const homeActive = !searchOpen && !settingsOpen && page === 'home';
    const libraryActive = !searchOpen && !settingsOpen && page === 'library';
    const artistDetail = props.navigation.depth > 0 && props.navigation.activeType === 'artist';
    const wide = useMediaQuery('(min-width:840px)');
    // 集合详情（非歌手）与独立二级页（本地音乐）按页面层级判定：隐藏一级导航、保留迷你播放器；宽屏保留侧边导航。
    const collectionDetail = (props.navigation.depth > 0 && props.navigation.activeType !== 'artist') || localMusicOpen;
    // 两个玻璃节点持续挂载；切页只改变位置和透明度，不重建透镜或播放器。
    const navRef = useRef<HTMLElement>(null);
    const footerRef = useRef<HTMLElement>(null);
    useMobileFooterMotion(footerRef, navRef, collectionDetail);
    const nativeNavigate = useCallback((index: number, request?: number) => commitPrimaryNavigation(() => {
        // Settings covers search without resetting its query, results or return route.
        const search=useSearchNavigationStore.getState();
        const settings=useSettingsModalStore.getState();
        const settingsWasOpen=settings.settingsModalState.isOpen;
        if(index===3){
            if(!settingsWasOpen)settings.openSettings('options');
        }else{
            if(search.isSearchOpen&&index!==2){
                props.onCloseSearch ? props.onCloseSearch() : search.hideSearchOverlay();
            }
            if(settingsWasOpen)settings.closeSettings();
            if(index===0||index===1){
                useMobileLibraryStore.getState().setPage(index===0?'home':'library');
                props.onLibraryHome?.();
                if(useAppViewStore.getState().view!=='home')props.onNavigateHome?.();
            }
            else if(index===2&&!(settingsWasOpen&&search.isSearchOpen&&props.navigation.depth===0&&!localMusicOpen)){
                // Search may still be open underneath a collection. Always leave that collection
                // through the host; changing only the search store keeps the native collection route.
                useMobileLibraryStore.getState().setLocalMusicOpen(false);
                props.onSearchCommitted?.('',resolveHomeSearchSource());
            }
            else if(index===2&&useAppViewStore.getState().view!=='home'){
                props.onNavigateHome?.();
            }
        }
    }, request), [props.onCloseSearch, props.onLibraryHome, props.onNavigateHome, props.onSearchCommitted, props.navigation.depth, localMusicOpen]);
    const nativeGlass = useNativeGlassNav(navRef, !COMPOSE_CHROME && props.isInteractive && !settingsOpen && !searchOpen, `${collectionDetail}:${page}`, nativeNavigate);
    const reducedMotion = useReducedMotionFor('uiMicroMotion');
    const panelOpen = useAppViewStore(state => state.isPanelOpen);
    const homeView = useAppViewStore(state=>state.view==='home'&&!state.isPanelOpen);
    const fullStage = usePlayerViewModeStore(state => isStageSurface(state.mode, state.detour) || state.stageTransition === 'to-minimal') && !homeView;
    const compose = useComposeChrome(navRef,'nav',PREHIDE_COMPOSE_CHROME ? !panelOpen : (homeView && !artistDetail && props.isInteractive && !(settingsOpen && settingsSubview)),{
        selected:homeActive?0:libraryActive?1:settingsOpen?3:searchOpen?2:-1,vertical:wide,reducedMotion,
        accent:'#86d8b8',ink:'#eef5ef',labels:{nav0:t('mobileLibrary.recommend'),nav1:t('mobileLibrary.libraryNav'),nav2:t('mobileLibrary.search'),nav3:t('mobileLibrary.settingsNav')},
    },{navigate:nativeNavigate});
    useMobileGlass(navRef, !nativeGlass && !compose);
    useEffect(() => {
        // The host registers its occlusion owner in an effect. Report after that registration.
        const frame = requestAnimationFrame(() => props.reportPlayerOcclusion(true));
        return () => cancelAnimationFrame(frame);
    }, [props.reportPlayerOcclusion, props.navigation.activeType]);
    const go = (next: 'home' | 'library') => {
        const search = useSearchNavigationStore.getState();
        if (search.isSearchOpen) {
            props.onCloseSearch ? props.onCloseSearch() : search.hideSearchOverlay();
        }
        useMobileLibraryStore.getState().setPage(next);
        props.onLibraryHome?.();
        if (useAppViewStore.getState().view !== 'home') props.onNavigateHome?.();
    };
    return (
        <footer ref={footerRef} className="mobile-library ml-footer" data-footer-motion="true" data-collection-detail={collectionDetail ? 'true' : undefined} data-artist-detail={artistDetail ? 'true' : undefined} inert={artistDetail||!props.isInteractive&&!PREHIDE_COMPOSE_CHROME}>
            {(PREHIDE_COMPOSE_CHROME || !fullStage) && <MobileMiniPlayer
                onBackToPlayer={props.onBackToPlayer}
                onTogglePlayback={props.onTogglePlayback}
                onNextTrack={props.onNextTrack}
                canNextTrack={props.canNextTrack}
                onPreviousTrack={props.onPreviousTrack}
                canPreviousTrack={props.canPreviousTrack}
                nextTrackLabel={props.nextTrackLabel}
                previousTrackLabel={props.previousTrackLabel}
            />}
            <nav ref={navRef} inert={collectionDetail && !wide} aria-hidden={collectionDetail && !wide || undefined} aria-label={t('mobileLibrary.navigation')}>
                {!compose && <>
                <button
                    aria-current={homeActive ? 'page' : undefined}
                    onClick={() => go('home')}
                >
                    <TingyuNavIcon name="recommend" active={homeActive} />
                    <span>{t('mobileLibrary.recommend')}</span>
                </button>
                <button
                    aria-current={libraryActive ? 'page' : undefined}
                    onClick={() => go('library')}
                >
                    <TingyuNavIcon name="library" active={libraryActive} />
                    <span>{t('mobileLibrary.libraryNav')}</span>
                </button>
                <button
                    aria-current={searchOpen && !settingsOpen ? 'page' : undefined}
                    onClick={() => nativeNavigate(2)}
                >
                    <TingyuNavIcon name="search" active={searchOpen && !settingsOpen} />
                    <span>{t('mobileLibrary.search')}</span>
                </button>
                <button
                    aria-current={settingsOpen ? 'page' : undefined}
                    onClick={() => useSettingsModalStore.getState().openSettings('options')}
                >
                    <TingyuNavIcon name="settings" active={settingsOpen} />
                    <span>{t('mobileLibrary.settingsNav')}</span>
                </button>
                </>}
            </nav>
        </footer>
    );
}
export default React.memo(MobileLibraryStage);
