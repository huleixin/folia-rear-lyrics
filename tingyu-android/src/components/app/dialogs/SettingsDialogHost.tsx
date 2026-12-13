import React, { lazy, Suspense, useEffect } from 'react';
import { assertNoOwnedWebUi } from '../../../services/nativeUiAudit';
import { useActiveLibrarySuiteId } from '../../../library/app/librarySuiteChoice';
import { useAndroidLayoutSettingsStore } from '../../../stores/useAndroidLayoutSettingsStore';
import { useSettingsModalStore } from '../../../stores/useSettingsModalStore';
import { useMediaQuery } from '../../../hooks/useMediaQuery';
import { PlaybackPreferences, RelayPreferences, supportsPlaybackFlow } from '../../modal/settings/PlaybackPreferences';
import { DirectSettings, supportsDirectSettings } from '../../modal/settings/DirectSettings';
import { settingsDocumentScopes } from '../../modal/settings/navigation/settingsCatalogRoute';
import MobileSettingsLanding from '../../modal/settings/MobileSettingsLanding';
import PlatformAccountsPage from '../../modal/settings/PlatformAccountsPage';
import DiscoverySettingsPage from '../../modal/settings/DiscoverySettingsPage';
import SearchSettingsPage from '../../modal/settings/SearchSettingsPage';
import LocalMusicScanSettingsPage from '../../modal/settings/LocalMusicScanSettingsPage';
import type SettingsModalType from '../../modal/SettingsModal';
import { NATIVE_FIRST } from '../../../services/nativePages';
import { loadSettingsModule, peekSettingsModule, scheduleSettingsWarmup } from './settingsModule';
import LxSourceDialog from '../../audio-tools/LxSourceDialog';
import NativeSettingsLoading from '../../modal/settings/NativeSettingsLoading';
import { explicitLyricsSettingsKey, lyricsStageSettingsKey, settingsAccountsParent } from '../../modal/settings/navigation/settingsCatalogRoute';
import LyricsStageSettingsPage from '../../modal/settings/LyricsStageSettingsPage';

// src/components/app/dialogs/SettingsDialogHost.tsx
const SettingsModal = lazy(loadSettingsModule);
const DiagnosticPage = lazy(() => import('../../modal/NativeDiagnostics'));
export default function SettingsDialogHost(props: React.ComponentProps<typeof SettingsModalType>) {
    useEffect(scheduleSettingsWarmup, []);
    const suite = useActiveLibrarySuiteId();
    const phoneFit = useAndroidLayoutSettingsStore(state => state.phoneFitEnabled);
    const returnToIndex = useSettingsModalStore(state => state.settingsModalState.returnToIndex);
    const accountsParent = useSettingsModalStore(state => settingsAccountsParent(state.settingsModalState));
    const catalogScopes = useSettingsModalStore(state => state.settingsModalState.catalogScopes);
    const catalogFocusScope = useSettingsModalStore(state => state.settingsModalState.catalogFocusScope);
    const lyricsSettings = useSettingsModalStore(state => explicitLyricsSettingsKey(state.settingsModalState));
    // Reset local editors on destination changes, before their first document is published.
    // Anchor seq only repeats scrolling; it must not discard edits in the same destination.
    const destinationKey = JSON.stringify([props.initialTab ?? 'help', props.initialSubview ?? null,
        props.initialVisualizerSection ?? null, props.initialAnchor?.id ?? null, catalogScopes ?? [], catalogFocusScope ?? '']);
    const wide = useMediaQuery('(min-width: 768px)') && !phoneFit;
    const index = suite === 'mobile' && (!wide||NATIVE_FIRST) && (!props.initialTab || props.initialTab === 'options')
        && !props.initialSubview && !props.initialAnchor && !props.initialVisualizerSection;
    const ResolvedSettingsModal = peekSettingsModule()?.default ?? SettingsModal;
    if (props.initialSubview === 'lxSources') return <LxSourceDialog isDaylight={false}/>;
    if (props.initialSubview === 'accounts') {
        if (NATIVE_FIRST) return <PlatformAccountsPage onClose={props.onClose}/>;
        const parent = accountsParent;
        let underlay: React.ReactNode = null;
        if (parent?.initialSubview === 'discovery') {
            underlay = <DiscoverySettingsPage onClose={props.onClose}/>;
        } else if (parent?.initialSubview === 'search') {
            underlay = <SearchSettingsPage onClose={props.onClose}/>;
        } else if (parent?.initialSubview === 'localMusicScan') {
            underlay = <LocalMusicScanSettingsPage onClose={props.onClose}/>;
        } else if (NATIVE_FIRST && parent?.catalogCategory === lyricsStageSettingsKey) {
            underlay = <LyricsStageSettingsPage onClose={props.onClose} onToggleTransparent={props.onToggleTransparentPlayerBackground} />;
        } else if (returnToIndex && (!parent || (parent.initialTab === 'options' && !parent.initialSubview)) && suite === 'mobile' && (!wide || NATIVE_FIRST)) {
            underlay = <MobileSettingsLanding onClose={props.onClose} />;
        }
        return (
            <>
                {underlay}
                <PlatformAccountsPage onClose={props.onClose}/>
            </>
        );
    }
    if (NATIVE_FIRST && lyricsSettings === lyricsStageSettingsKey) {
        return <LyricsStageSettingsPage onClose={props.onClose} onToggleTransparent={props.onToggleTransparentPlayerBackground} />;
    }
    if (props.initialSubview === 'search') return <SearchSettingsPage onClose={props.onClose}/>;
    if (props.initialSubview === 'discovery') return <DiscoverySettingsPage onClose={props.onClose}/>;
    if (props.initialSubview === 'localMusicScan') return <LocalMusicScanSettingsPage onClose={props.onClose}/>;
    const scopes = settingsDocumentScopes(catalogScopes, props.initialAnchor ?? undefined, NATIVE_FIRST);
    if (NATIVE_FIRST && scopes?.length === 1 && scopes[0] === 'performanceDiagnostics') {
        return <Suspense fallback={<NativeSettingsLoading section="general" onClose={props.onClose}/>}>
            <DiagnosticPage onClose={props.onClose}/>
        </Suspense>;
    }
    if (NATIVE_FIRST && !index && props.initialTab === 'options' && scopes && supportsPlaybackFlow(scopes)) {
        const Page = scopes[0] === 'sourceRelay' ? RelayPreferences : PlaybackPreferences;
        return <Page key={destinationKey} scopes={scopes} onClose={props.onClose}/>;
    }
    if (NATIVE_FIRST && !index && props.initialTab === 'options' && scopes && supportsDirectSettings(scopes)) {
        return <DirectSettings scopes={scopes} onClose={props.onClose}/>;
    }
    if (!index && import.meta.env.VITE_NATIVE_UI_AUDIT === '1') {
        assertNoOwnedWebUi('SettingsModal/' + (props.initialSubview ?? props.initialTab ?? 'other'), NATIVE_FIRST);
    }
    return index ? <MobileSettingsLanding onClose={props.onClose} />
        : <Suspense fallback={NATIVE_FIRST?<NativeSettingsLoading section={props.initialSubview} onClose={props.onClose}/>:suite === 'mobile' ? <MobileSettingsLanding onClose={props.onClose} /> : null}>
            <ResolvedSettingsModal key={destinationKey} {...props} />
        </Suspense>;
}
