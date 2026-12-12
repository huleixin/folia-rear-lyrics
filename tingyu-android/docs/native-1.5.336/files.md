# 552 范围内提交及修改文件

施工前存档 ac2e08d6c 仅记录已有 Vite 编辑，排除在功能变更之外。回退时逆序撤销下面的提交，保留施工前存档，已发布的版本号不复用。

### 27cb5c530 fix(android): share original stage renderer and editor configuration in a standalone local preview document

- `A editor-stage.html`
- `A src/components/visualizer/EditorStageSurface.tsx`
- `M src/components/visualizer/VisPlayground.tsx`
- `A src/components/visualizer/editorStageConfig.test.ts`
- `A src/components/visualizer/editorStageConfig.ts`
- `D src/components/visualizer/useStageSample.ts`
- `A src/editorStage.ts`
- `M src/hooks/useNativeSettingsDocument.ts`
- `M src/services/nativeSettingsSemantic.ts`
- `M src/services/settingsPageLayout.ts`
- `M src/services/settingsSemanticPreview.ts`
- `M vite.config.ts`
### 784df4d10 fix(android): defer isolated WebView until settings motion settles and fence editor frames

- `A android/app/src/main/java/io/github/huleixin/tingyu/chrome/EditorStagePreview.kt`
- `A android/app/src/main/java/io/github/huleixin/tingyu/chrome/EditorStageWebView.kt`
- `D android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeStageSample.kt`
- `M android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsLayoutPreview.kt`
- `A android/app/src/test/java/io/github/huleixin/tingyu/chrome/EditorStageTest.kt`
- `D android/app/src/test/java/io/github/huleixin/tingyu/chrome/NativeStageSampleTest.kt`
### db53ea70e chore(android): advance mobile private beta to 1.5.336 (552)

- `M package-lock.json`
- `M package.json`
### a425fd281 test(android): run editor props regression under the mobile unit test root

- `R090 src/components/visualizer/editorStageConfig.test.ts test/unit/visualizer/editorStageConfig.test.ts`
### d8d81cb1f fix(android): retain the editor across form replacements and recheck asynchronous surface geometry

- `M android/app/src/main/java/io/github/huleixin/tingyu/chrome/EditorStagePreview.kt`
- `M android/app/src/main/java/io/github/huleixin/tingyu/chrome/EditorStageWebView.kt`
- `M android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsFlowPage.kt`
- `M android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsLayoutPreview.kt`
- `M src/components/visualizer/EditorStageSurface.tsx`
- `M src/utils/appSurface.ts`
### 84ed00e74 fix(android): size the editor scene from the measured WebView viewport when percentage layout collapses

- `M src/components/visualizer/EditorStageSurface.tsx`
### d91ffb2c5 perf(android): reuse one paused editor briefly on matching returns and restore original font requests

- `M android/app/src/main/java/io/github/huleixin/tingyu/chrome/EditorStagePreview.kt`
- `M android/app/src/main/java/io/github/huleixin/tingyu/chrome/EditorStageWebView.kt`
- `M android/app/src/test/java/io/github/huleixin/tingyu/chrome/EditorStageTest.kt`
- `M src/components/visualizer/EditorStageSurface.tsx`
- `M src/components/visualizer/useVisPlaygroundPreviewPlayback.ts`
### 716994147 perf(android): keep stale Chromium display lists out of editor return and reattachment frames

- `M android/app/src/main/java/io/github/huleixin/tingyu/chrome/EditorStagePreview.kt`
- `M android/app/src/main/java/io/github/huleixin/tingyu/chrome/EditorStageWebView.kt`
- `M src/components/visualizer/EditorStageSurface.tsx`
- `M src/editorStage.ts`
