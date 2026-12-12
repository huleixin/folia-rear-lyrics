# 1.5.335 手机版变更

功能、测试和版本提交列出实际变更路径。保全工作区的提交单列，撤销功能时请保留。

## 6b98fde14 perf(android): animate editor samples in Compose and mount isolated full scenes only on request

- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeStageSample.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsLayers.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsLayoutPreview.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsRouteMotion.kt`
- `android/app/src/test/java/io/github/huleixin/tingyu/chrome/NativeStageSampleTest.kt`
- `src/components/visualizer/VisPlayground.tsx`
- `src/components/visualizer/useStageSample.ts`
- `src/hooks/useNativeSettingsDocument.ts`
- `src/services/nativeSettingsSemantic.ts`
- `src/services/settingsPageLayout.ts`
- `src/services/settingsSemanticPreview.ts`
- `test/unit/settings/nativeDirectSettings.test.ts`

## 4577b29f8 feat(android): replace rear standby WebView and script crop with lifecycle-aware native media

- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/RearStandbyEditor.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/StandbyPreview.kt`
- `android/app/src/test/java/io/github/huleixin/tingyu/chrome/StandbyCropTest.kt`

## d6b3ba69f feat(android): dispatch browsing returns through active native pages and remove browser history traversal on mobile

- `android/app/src/main/java/io/github/huleixin/tingyu/FoliaNativePlugin.java`
- `android/app/src/main/java/io/github/huleixin/tingyu/MainActivity.java`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/ComposeChromeHost.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/PhoneRouteBack.kt`
- `android/app/src/test/java/io/github/huleixin/tingyu/chrome/PhoneRouteBackTest.kt`
- `src/components/app/SongOperationsHost.tsx`
- `src/components/command-palette/commands/searchCommands.ts`
- `src/hooks/useAppNavigation.ts`
- `src/hooks/usePlaybackQueueController.ts`
- `src/hooks/usePlayerArtistNavigation.ts`
- `src/library/app/GridViewOverlayHost.tsx`
- `src/library/suites/mobile/native/discovery/useDiscoveryActions.ts`
- `src/services/mobileRouteCursor.ts`
- `src/services/nativeShellRouting.ts`
- `src/stores/useSearchNavigationStore.ts`
- `test/unit/navigation/mobileRouteCursor.test.ts`

## c5986de4e 测试现场保全，保留原有用例

- `test/unit/hooks/lyricStageStartup.test.ts`

## 3b492f67f feat(android): reveal live stage from source lyrics through one reversible native progress and web draw fence

- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/ComposeChromeHost.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/MinimalPlayerPage.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativePlayerEntry.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/StageContinuity.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/minimal/immersive/ImmersivePlayerHost.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/minimal/ui/MinimalPlayerScreen.kt`
- `android/app/src/test/java/io/github/huleixin/tingyu/chrome/SaltPlayerMotionTest.kt`
- `android/app/src/test/java/io/github/huleixin/tingyu/chrome/StageContinuityTest.kt`
- `src/hooks/useLyricStageStartup.ts`
- `src/hooks/useNativeMinimalPlayer.ts`
- `test/unit/hooks/lyricStageStartup.test.ts`

## e521457bd feat(android): draw stage header and menu natively and pair measured same-track lyric artwork

- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/ComposeChromeHost.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/StageHeader.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/minimal/immersive/ImmersivePlayerHost.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/minimal/ui/MinimalLyricsPage.kt`
- `android/app/src/test/java/io/github/huleixin/tingyu/chrome/StageContinuityTest.kt`
- `src/components/app/overlays/mobile-stage/MobileStageChrome.tsx`
- `src/components/app/overlays/mobile-stage/MobileStageMenu.tsx`
- `src/services/nativeChromeActions.ts`

## e2240f5d7 feat(android): reuse native actions, switches and reordering for library management

- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TyPanel.kt`
- `src/library/suites/mobile/native/LibraryDisplaySettingsSheet.tsx`
- `src/library/suites/mobile/native/NativeUnifiedLibrary.tsx`

## 4437b33aa feat(android): move benchmark progress, errors and results to the native panel host

- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/StageBenchmarkPanel.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TyPanelHost.kt`
- `src/components/perfCheck/PerfCheckApp.tsx`
- `src/components/perfCheck/PerfCheckOverlay.tsx`
- `src/components/perfCheck/PerfCheckResults.tsx`

## 8d13092d9 chore(android): advance mobile private beta to 1.5.335 (551)

- `package-lock.json`
- `package.json`

## 8674effea fix(android): draw stage orientation control for both directions without missing icon assets

- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/StageHeader.kt`

## 32f7386e2 feat(android): publish playback, queue, relay and transition preferences without hidden settings forms

- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/PreferenceCards.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TySettings.kt`
- `src/components/app/dialogs/SettingsDialogHost.tsx`
- `src/components/modal/settings/PlaybackPreferences.ts`
- `src/components/modal/settings/useAudioCacheStatus.ts`
- `test/unit/settings/nativeDirectSettings.test.ts`

## 50d915203 test(android): reject legacy sheets and mixed forms in opt-in native UI checks

- `src/components/app/dialogs/SettingsDialogHost.tsx`
- `src/components/shared/MobileSheet.tsx`
- `src/services/nativeUiAudit.ts`
- `test/unit/settings/nativeDirectSettings.test.ts`

## 691fb2c91 fix(android): suspend immersive lyric idle countdown while the stage owns input

- `android/app/src/main/java/io/github/huleixin/tingyu/minimal/immersive/port/MeloXIOSNowPlayingScene.kt`

## 63c0cffa3 预览角落按钮优先命中

- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsLayoutPreview.kt`

## 保全提交

- ccb54d8e8 chore(android): preserve current mobile standby and activity sources before porting preview and back handling
- ece5d9334 chore(android): checkpoint existing phone navigation and bridge edits before routing changes
- 775a73088 chore(android): preserve existing song action and queue state readers before route cursor switch
- 363a94a28 chore(android): preserve current player sources before continuous stage handoff
- 775197fad chore(android): preserve existing benchmark overlay and panel host changes
- 540efdc40 chore(android): checkpoint existing stage header and library sheet sources before native handoff
- f430cb1cf chore(android): checkpoint mobile panel blocks before sharing native sorting controls
- aeb6dc123 chore(android): checkpoint existing mobile sheet before diagnostic mount checks
- 8743764dc chore(android): preserve immersive scene changes before pausing the offscreen idle timer
