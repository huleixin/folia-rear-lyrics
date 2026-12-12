# 手机版实际修改文件

基线为 ad6107943。仅列本次补丁，不把用户原先的工作计作本次改造。发布前保留现场的文件检查点依次为 be643d296、3be3fbd3d、eb85fe726、934a5e1fb、c84dc9332、efd9d3635、6e315d655、acc5bdcab、8eee5152f。

## 9bfa47977 · perf(android): bind appearance and system preferences directly to Compose and stop settings DOM measurements

- A `android/app/src/main/java/io/github/huleixin/tingyu/chrome/PreferenceCards.kt`
- M `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TySettings.kt`
- M `src/components/app/dialogs/SettingsDialogHost.tsx`
- A `src/components/modal/settings/DirectSettings.ts`
- M `src/components/modal/settings/MobileSettingsLanding.tsx`
- M `src/components/modal/settings/useNativeSettingsPage.ts`
- M `src/hooks/useNativePage.ts`
- M `src/hooks/useNativeSettingsDocument.ts`

## 061e9180f · feat(android): replace accounts web overlay with Compose account management, QR sessions and native server dialog

- M `android/app/src/main/java/io/github/huleixin/tingyu/FoliaFnMusicPlugin.java`
- A `android/app/src/main/java/io/github/huleixin/tingyu/chrome/AccountControls.kt`
- M `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativePageRetention.kt`
- M `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TySettings.kt`
- M `src/components/app/dialogs/SettingsDialogHost.tsx`
- M `src/components/modal/settings/LyricsStageSettingsPage.tsx`
- M `src/components/modal/settings/PlatformAccountsPage.tsx`
- M `src/services/nativeShellRouting.ts`
- M `src/services/performanceSurfaces.ts`
- M `src/utils/nativeShellState.ts`
- M `test/unit/hooks/nativePage.test.ts`
- M `test/unit/services/performanceSurfaces.test.ts`
- M `test/unit/settings/androidSettingsCatalog.test.ts`
- M `test/unit/settings/settingsCatalogRoute.test.ts`
- M `test/unit/settingsOverlayBacking.test.ts`

## d54df2458 · perf(android): use native page bounds and one RTL-aware MIUIX depth transform across panels

- M `android/app/src/main/java/io/github/huleixin/tingyu/chrome/BluetoothLyricsSettingsSheet.kt`
- M `android/app/src/main/java/io/github/huleixin/tingyu/chrome/ComposeChromeHost.kt`
- M `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativePageViewport.kt`
- M `android/app/src/main/java/io/github/huleixin/tingyu/chrome/PadSettingsPage.kt`
- M `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsLayers.kt`
- M `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsRouteMotion.kt`
- M `android/app/src/main/java/io/github/huleixin/tingyu/update/AnnouncementUi.kt`
- M `android/app/src/test/java/io/github/huleixin/tingyu/chrome/NativePageViewportTest.kt`
- M `src/hooks/useNativePage.ts`
- M `test/unit/hooks/nativePage.test.ts`

## 131c1d3db · perf(android): scope player model to scene lifetime and attribute preview instances separately

- M `src/App.tsx`
- M `src/components/modal/SettingsModal.tsx`
- M `src/components/modal/theme-park/ThemeParkPreview.tsx`
- M `src/components/obs/ObsBrowserSourceApp.tsx`
- M `src/components/perfCheck/PerfCheckApp.tsx`
- A `src/components/visualizer/PlayerScene.tsx`
- M `src/components/visualizer/StageRenderLifecycle.tsx`
- M `src/components/visualizer/VisPlayground.tsx`
- M `src/components/visualizer/VisualizerRenderer.tsx`
- M `src/services/nativeShellRouting.ts`
- M `src/services/navigationTiming.ts`
- M `src/services/performanceSurfaces.ts`
- M `test/unit/services/performanceSurfaces.test.ts`

## 59b15502a · feat(android): serve diagnostics and settings panels without DOM portals or browser fallback

- M `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TingyuChromePlugin.java`
- M `dev/build/androidWebUiOwnership.json`
- M `docs/ANDROID-PAGE-OWNERSHIP.md`
- M `src/components/app/dialogs/SettingsDialogHost.tsx`
- A `src/components/modal/NativeDiagnostics.tsx`
- M `src/components/modal/StartupDiagnosticsControl.tsx`
- M `src/components/modal/settings/DiscoverySettingsPage.tsx`
- M `src/components/modal/settings/LocalMusicScanSettingsPage.tsx`
- M `src/components/modal/settings/NativeSettingsLoading.tsx`
- M `src/components/modal/settings/SearchSettingsPage.tsx`
- M `src/components/shared/OperationPanel.tsx`
- M `src/services/nativeChrome.ts`
- M `src/services/nativePanels.ts`

## f4650ec88 · perf(android): request only the selected lazy scene on explicit stage entry

- M `src/hooks/useLyricStageStartup.ts`

## 99de06dfe · chore(android): prepare mobile 1.5.334 (550) private beta

- M `package-lock.json`
- M `package.json`

## d1337a32e · fix(android): draw provider QR vectors locally with the native settings SVG parser

- M `android/app/src/main/java/io/github/huleixin/tingyu/chrome/AccountControls.kt`
- M `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsSvg.kt`

本次共有 55 个不同路径。附加的核查、测试和脚本随收尾提交。

回退时使用干净分支，从最晚的依赖项开始逐个 git revert，先回退 d1337a32e，再根据需要回退 99de06dfe、f4650ec88、59b15502a、131c1d3db、d54df2458、061e9180f、9bfa47977。账号页保留时不要单独撤掉二维码兼容修复。不要回退现场检查点。已发出的 Android 构建若需回退，应重新递增版本并按渠道规则重新发布。
