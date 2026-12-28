import type { RearLyricsStatus } from '../../../services/rearLyricsControl';

// src/components/modal/settings/rearLyricsSettingsModel.ts
export type RearSettingsState = 'detecting' | 'failed' | 'unsupported' | 'starting' | 'enabled' | 'disabled' | 'system';
export const rearSettingsLabelKey=(state:RearSettingsState)=>state==='system'?'rearBridge.system':`mobileSettings.rearState.${state}`;

/** The persisted preference controls the button; a hidden/locked window is not a disabled preference. */
export function rearSettingsState(snapshot: RearLyricsStatus | null, failed: boolean): RearSettingsState {
    if (failed) return 'failed';
    if (!snapshot) return 'detecting';
    if (snapshot.starting) return 'starting';
    if (snapshot.enabled && snapshot.returnedToSystem) return 'system';
    if (snapshot.enabled) return 'enabled';
    if(snapshot.backendMode==='theme'&&snapshot.rearHardwareSupported===true)return 'disabled';
    if (typeof snapshot.rearDisplayId === 'number' && snapshot.rearDisplayId < 0) return 'unsupported';
    return 'disabled';
}

export function rearSettingsCanToggle(snapshot: RearLyricsStatus | null, busy: boolean): boolean {
    if (!snapshot || busy || snapshot.starting) return false;
    // An enabled preference must remain switchable off even after the display disappears.
    return snapshot.enabled === true || snapshot.backendMode==='theme'&&snapshot.rearHardwareSupported===true || (snapshot.rearDisplayId ?? -1) >= 0;
}

export function rearSettingsHint(snapshot: RearLyricsStatus | null): string | null {
    if(snapshot?.backendMode==='theme')return null;
    if (!snapshot || (snapshot.rearDisplayId ?? -1) < 0) return null;
    if (snapshot.backendMode === 'lsp') return snapshot.lspConnected ? null : 'rearBridge.waiting';
    if (!snapshot.shizukuAvailable) return 'options.rearLyricsStartShizuku';
    if (!snapshot.authorized) return 'options.rearLyricsAuthorize';
    return null;
}

/** Native diagnostics include timestamps; they must not invalidate the whole card each poll. */
export function rearSettingsFingerprint(snapshot: RearLyricsStatus): string {
    return JSON.stringify([snapshot.themeDownloadState,snapshot.themeDownloadProgress,snapshot.themeDownloadError,snapshot.themeLatestVersion,snapshot.themeChangelog,snapshot.themeCachedVersion,snapshot.themeHasPrevious,snapshot.themeDiagnosticsEnabled,snapshot.themeState,snapshot.themeBuildId,snapshot.themeRendererBuildId,snapshot.themeExpectedBuildId,snapshot.themePackageVersion,snapshot.themeAod,snapshot.themeAodStyle,snapshot.themeAodDisplayMode,snapshot.themeAodPhysicalVerified,snapshot.themeRearDisplayState,snapshot.themeProtocolVersion,
        snapshot.themeTuneSupported,snapshot.themeMiroSupported,snapshot.rearHardwareSupported,snapshot.nativeCardAod,snapshot.nativeCardKeepAwake,snapshot.nativeCardKeepAwakeAvailable,snapshot.nativeCardKeepAwakeActive,snapshot.userDismissed,snapshot.rendererFailed,snapshot.hostConnected,snapshot.hostActive,snapshot.hostDetail,snapshot.displayMode,snapshot.enabled, snapshot.active, snapshot.starting, snapshot.rearDisplayId,
        snapshot.shizukuAvailable, snapshot.authorized, snapshot.build, snapshot.sleeping,
        snapshot.backendMode, snapshot.lspConnected, snapshot.lspDetail, snapshot.returnedToSystem,
        snapshot.controlEngine,snapshot.lockedRoute,snapshot.lastLaunchRoute,snapshot.coverSleepEnabled,
        snapshot.shizukuBrightness,snapshot.shizukuIdleSeconds,snapshot.shizukuDimBrightness,snapshot.shizukuBrightnessDetail,
        snapshot.sleepUnsupported,snapshot.sensorAvailable,snapshot.message,snapshot.cameraSuspended,snapshot.yieldingToCamera]);
}
