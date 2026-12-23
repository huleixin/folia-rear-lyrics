import React from 'react';

// Non-visual app services unavailable in MAML. These extensions are disabled in this sample.
export default function VideoLayer() { return null; }
export function FoliumStageLayerSlot() { return null; }
export const graphicsShellMounted = () => () => {};
export const graphicsStageMounted = () => () => {};
export const useAndroidMobilePlayerStage = () => false;
export const isMainAppSurface = false;
export const isRearLyricsSurface = true;
export const isObsBrowserSourceSurface = false;
export const isRemoteControlSurface = false;
export const obsSourceKind = null;
export const PREHIDE_COMPOSE_CHROME = false;
export const COMPOSE_CHROME = false;
export const chromeNative = undefined;
export const composeChromeCapabilities = async () => ({supported:false});
export const canUseComposeChrome = async () => false;
export const hasBlockingChromeWindow = () => false;
