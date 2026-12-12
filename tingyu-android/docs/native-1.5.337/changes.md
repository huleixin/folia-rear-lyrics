# 本轮提交与文件

工作树原有改动仅就地保留。0a2826c76、e75c28bbc、0e32ac84a、7c2560f8d 是前置文件快照，不计入修复。以下每组按 git show 独立展开。回退先处理后续依赖，再回退对应组，已发布版本号不可复用。

## 37829c4a2 fix(android): anchor stage feedback and menu to shared glass controls with single delivery

- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/ChromeStagePlayer.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/ComposeChromeHost.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeStatusToast.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/StageGlass.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/StageHeader.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TingyuChromePlugin.java`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TyPanel.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TyPanelHost.kt`
- `android/app/src/test/java/io/github/huleixin/tingyu/chrome/ChromeStagePlayerPaletteTest.kt`
- `src/components/app/dialogs/useAppDialogsModel.ts`
- `src/components/app/overlays/mobile-stage/MobileStageChrome.tsx`
- `src/components/app/overlays/mobile-stage/MobileStageMenu.tsx`
- `src/components/app/overlays/mobile-stage/mobileStagePalette.ts`
- `src/hooks/useLibraryPlaybackController.ts`
- `src/services/nativeChrome.ts`
- `src/stores/useStatusMessageStore.ts`
- `src/types.ts`
- `test/unit/stores/statusDelivery.test.ts`

## b7161de25 fix(android): keep owned playlist JSON out of saved activity calls and stream selected document

- `android/app/src/main/java/io/github/huleixin/tingyu/FoliaNativePlugin.java`
- `android/app/src/main/java/io/github/huleixin/tingyu/OwnedPlaylistExport.java`
- `android/app/src/test/java/io/github/huleixin/tingyu/OwnedPlaylistExportTest.java`
- `src/library/suites/mobile/native/NativeUnifiedLibrary.tsx`
- `src/services/ownedPlaylistFiles.ts`
- `test/unit/library/ownedExport.test.ts`

## e2d9b5892 fix(android): keep system back static until commit and animate real settings ancestry

- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/BluetoothLyricsSettingsSheet.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/CommittedSheetBack.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/ComposeChromeHost.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/EntitlementProductsSheet.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativePlayerEntry.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsCatalogPage.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NavigationTiming.java`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsFlowPage.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsFullScreenFrame.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsLayers.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsMultiSelect.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsRichControls.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsRouteMotion.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TySettings.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/update/AnnouncementUi.kt`
- `android/app/src/test/java/io/github/huleixin/tingyu/chrome/CommittedBackHandlerTest.kt`
- `android/app/src/test/java/io/github/huleixin/tingyu/chrome/SettingsLayersTest.kt`
- `src/components/modal/StartupDiagnosticsControl.tsx`
- `src/services/performanceSurfaces.ts`
- `src/services/settingsRouteStack.ts`
- `test/unit/settings/nativeSettingsPage.test.ts`
- `test/unit/settings/rearRouteStack.test.ts`
- `test/unit/settings/settingsFlow.test.ts`

## 91eda69b0 perf(android): warm only the selected lyric scene and submit ready settings without a frame wait

- `src/hooks/useLyricStageStartup.ts`
- `src/hooks/useNativePage.ts`
- `test/unit/hooks/lyricStageStartup.test.ts`
- `test/unit/library/ownedExport.test.ts`
- `test/unit/settings/settingsRouteInventory.test.ts`

## bb7602226 chore(android): prepare optional phone beta 1.5.337 (553)

- `package-lock.json`
- `package.json`

## fc60b904e fix(android): prevent suspended stage preview from entering the theme page

- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/ComposeChromeHost.kt`
- `src/components/modal/settings/FrontStageAppearancePage.tsx`
- `src/services/settingsPageLayout.ts`
- `test/unit/services/settingsEditorBody.test.ts`
