# 1.5.187 设置路由与返回覆盖清单

由当前源码生成：`node dev/build/auditSettingsNavigation.mjs`。这是源码覆盖清单，不是真机逐页通过声明。

## 统一提交规则

MainActivity → SystemBackBridge → AndroidX dispatcher。API 33+ 只有系统 onBackInvoked 提交；started/progress/cancelled 不导航。API 24–32 仅未取消按键释放提交。Compose 页面共用 CommittedBackHandler；设置页不在手势预览期间挂载或移出真实页面；确认后保留原有轻量转场。WebView 由确认后的单个 backButton 事件经 modalBackStack / Escape 分派。Material Dialog/Bottom Sheet 由自身窗口的系统提交回调优先消费，LiquidPopup 由原生 Popup 确认返回关闭。顶栏按钮沿用原业务回调。

## 设置首页与分类搜索

- `settings:index`：原生设置首页及平板主栏，确认后的共享返回。
- `settings:catalog:search`：原生设置搜索；搜索结果使用同一目标注册表，不另建返回栈。

## 设置分类（8）

| 路由 | 处理机制 |
|---|---|
| `playback-queue` | 原生索引/SettingsFlowPage → SettingsBackHandler；平板由同一宿主处理 |
| `audio` | 原生索引/SettingsFlowPage → SettingsBackHandler；平板由同一宿主处理 |
| `lyrics-stage` | 原生索引/SettingsFlowPage → SettingsBackHandler；平板由同一宿主处理 |
| `appearance-interaction` | 原生索引/SettingsFlowPage → SettingsBackHandler；平板由同一宿主处理 |
| `sources-library` | 原生索引/SettingsFlowPage → SettingsBackHandler；平板由同一宿主处理 |
| `storage-sync` | 原生索引/SettingsFlowPage → SettingsBackHandler；平板由同一宿主处理 |
| `system-support` | 原生索引/SettingsFlowPage → SettingsBackHandler；平板由同一宿主处理 |
| `about-updates` | 原生索引/SettingsFlowPage → SettingsBackHandler；平板由同一宿主处理 |

## 声明的设置子路由（20）

| 路由 | 处理机制 |
|---|---|
| `lxSources` | 原生设置文档；详情/导入/排序/说明内部 back；结果/更新/删除面板先关闭 |
| `accounts` | 原完整 WebView 账号页；系统确认 → modalBackStack/Escape；登录表单/扫码/管理面板优先 |
| `search` | SettingsModal / useNativeSettingsDocument → SettingsFlowPage → SettingsBackHandler；内部编辑状态先消费 |
| `discovery` | SettingsModal / useNativeSettingsDocument → SettingsFlowPage → SettingsBackHandler；内部编辑状态先消费 |
| `localMusicScan` | SettingsModal / useNativeSettingsDocument → SettingsFlowPage → SettingsBackHandler；内部编辑状态先消费 |
| `appearance` | SettingsModal / useNativeSettingsDocument → SettingsFlowPage → SettingsBackHandler；内部编辑状态先消费 |
| `general` | SettingsModal / useNativeSettingsDocument → SettingsFlowPage → SettingsBackHandler；内部编辑状态先消费 |
| `playback` | SettingsModal / useNativeSettingsDocument → SettingsFlowPage → SettingsBackHandler；内部编辑状态先消费 |
| `interaction` | 兼容/平台受限声明；Android 常规分类不暴露此入口，仍由 SettingsModal/Escape 或共享文档处理 |
| `integration` | SettingsModal / useNativeSettingsDocument → SettingsFlowPage → SettingsBackHandler；内部编辑状态先消费 |
| `storage` | SettingsModal / useNativeSettingsDocument → SettingsFlowPage → SettingsBackHandler；内部编辑状态先消费 |
| `desktop` | 兼容/平台受限声明；Android 常规分类不暴露此入口，仍由 SettingsModal/Escape 或共享文档处理 |
| `graphics` | SettingsModal / useNativeSettingsDocument → SettingsFlowPage → SettingsBackHandler；内部编辑状态先消费 |
| `mods` | 兼容/平台受限声明；Android 常规分类不暴露此入口，仍由 SettingsModal/Escape 或共享文档处理 |
| `lab` | 兼容/平台受限声明；Android 常规分类不暴露此入口，仍由 SettingsModal/Escape 或共享文档处理 |
| `visualizer` | SettingsModal / useNativeSettingsDocument → SettingsFlowPage → SettingsBackHandler；内部编辑状态先消费 |
| `themePark` | SettingsModal / useNativeSettingsDocument → SettingsFlowPage → SettingsBackHandler；内部编辑状态先消费 |
| `lyricFilter` | SettingsModal / useNativeSettingsDocument → SettingsFlowPage → SettingsBackHandler；内部编辑状态先消费 |
| `globalLyricOffset` | SettingsModal / useNativeSettingsDocument → SettingsFlowPage → SettingsBackHandler；内部编辑状态先消费 |
| `developer` | 兼容/平台受限声明；Android 常规分类不暴露此入口，仍由 SettingsModal/Escape 或共享文档处理 |

## 纯原生设置目标（10）

| 路由 | 处理机制 |
|---|---|
| `desktop` | NativeSettingsDestination → SettingsFullScreenFrame/SettingsBackHandler；内部弹层先消费 |
| `bluetooth` | NativeSettingsDestination → SettingsFullScreenFrame/SettingsBackHandler；内部弹层先消费 |
| `coffee` | NativeSettingsDestination → SettingsFullScreenFrame/SettingsBackHandler；内部弹层先消费 |
| `group` | NativeSettingsDestination → SettingsFullScreenFrame/SettingsBackHandler；内部弹层先消费 |
| `licenses` | NativeSettingsDestination → SettingsFullScreenFrame/SettingsBackHandler；内部弹层先消费 |
| `announcements` | NativeSettingsDestination → SettingsFullScreenFrame/SettingsBackHandler；内部弹层先消费 |
| `discoveryCovers` | NativeSettingsDestination → SettingsFullScreenFrame/SettingsBackHandler；内部弹层先消费 |
| `usbAudio` | NativeSettingsDestination → SettingsFullScreenFrame/SettingsBackHandler；内部弹层先消费 |
| `customTheme` | NativeSettingsDestination → SettingsFullScreenFrame/SettingsBackHandler；内部弹层先消费 |
| `entitlements` | NativeSettingsDestination → SettingsFullScreenFrame/SettingsBackHandler；内部弹层先消费 |

## 背屏子路由（8）

| 路由 | 处理机制 |
|---|---|
| `control` | NativeRearControlPage → 共享设置返回 |
| `advanced` | NativeRearControlPage → 共享设置返回 |
| `guide` | 同一设置文档宿主 → SettingsBackHandler；appearance 子编辑器返回 appearance |
| `diagnostics` | 同一设置文档宿主 → SettingsBackHandler；appearance 子编辑器返回 appearance |
| `appearance` | 同一设置文档宿主 → SettingsBackHandler；appearance 子编辑器返回 appearance |
| `appearance-editor` | 同一设置文档宿主 → SettingsBackHandler；appearance 子编辑器返回 appearance |
| `appearance-theme` | 同一设置文档宿主 → SettingsBackHandler；appearance 子编辑器返回 appearance |
| `appearance-backup` | 同一设置文档宿主 → SettingsBackHandler；appearance 子编辑器返回 appearance |

## 参数化深层页面与弹层

- 舞台编辑器的 common/background/visualizer/subtitle、注册表全部舞台调参、字体/颜色/背景编辑：SettingsModal 同一文档及原生预览岛；不为每个舞台建立不同返回实现。
- 歌词偏移/过滤、随机样式多选、歌词格式排序、官方接力排序、脚本同页排序、原音乐来源排序：共享表单/排序组件。面板返回取消草稿，已确认配置保留。
- 第三方音源详情下的说明、更新地址、更新结果、失败记录、检测报告、导入风险确认及删除确认：OperationPanel / ConfirmDialog → TyPanel 的 CommittedBackHandler 或 Material 窗口；不提交父路由。
- 主题编辑器颜色/AI/导入导出，封面裁剪，USB 设备详情，桌面/蓝牙歌词，权益设备/恢复/兑换，公告与更新，音效/输出/音质/定时等：下表列出当前全部相关宿主/面板调用点；其嵌套内容由同一窗口机制覆盖。
- 设备性能检测：显式 WebView 测试舞台覆盖层 → modalBackStack；返回取消，恢复临时配置并释放测试资源。
- 历史显示列表文档兼容分支仍经 NativePageView，不新增页面生产者。背屏显示 Activity 本身只展示控制条，不是设置返回路由，未改其行为。

## 返回、宿主和弹层调用点（113）

| 源码位置 | 当前调用 |
|---|---|
| src/components/modal/AutomixModelReminder.tsx:5 | `import ThemedDialog from '../shared/ThemedDialog';` |
| src/components/modal/AutomixModelReminder.tsx:53 | `<ThemedDialog` |
| src/components/modal/AutomixModelReminder.tsx:82 | `</ThemedDialog>` |
| src/components/modal/settings/AudioCacheTasks.tsx:3 | `import OperationPanel from '../../shared/OperationPanel';` |
| src/components/modal/settings/AudioCacheTasks.tsx:51 | `return <OperationPanel id="offline-cache-tasks" panel={panel} onClose={onClose} onAction={(id, payload) => {` |
| src/components/modal/settings/AutomixModelsSection.tsx:3 | `import ConfirmDialog from '../../shared/ConfirmDialog';` |
| src/components/modal/settings/AutomixModelsSection.tsx:4 | `import ThemedDialog from '../../shared/ThemedDialog';` |
| src/components/modal/settings/AutomixModelsSection.tsx:343 | `<ThemedDialog` |
| src/components/modal/settings/AutomixModelsSection.tsx:388 | `</ThemedDialog>` |
| src/components/modal/settings/AutomixModelsSection.tsx:392 | `<ConfirmDialog` |
| src/components/modal/settings/DiscoverySettingsPage.tsx:16 | `import OperationPanel from '../../shared/OperationPanel';` |
| src/components/modal/settings/DiscoverySettingsPage.tsx:67 | `useNativeSettingsDocument(` |
| src/components/modal/settings/DiscoverySettingsPage.tsx:117 | `<OperationPanel` |
| src/components/modal/settings/GraphicsSettingsSubview.tsx:9 | `import ThemedDialog from '../../shared/ThemedDialog';` |
| src/components/modal/settings/GraphicsSettingsSubview.tsx:185 | `<ThemedDialog` |
| src/components/modal/settings/GraphicsSettingsSubview.tsx:214 | `</ThemedDialog>` |
| src/components/modal/settings/ImportConfirmDialog.tsx:4 | `import ThemedDialog from '../../shared/ThemedDialog';` |
| src/components/modal/settings/ImportConfirmDialog.tsx:380 | `<ThemedDialog` |
| src/components/modal/settings/ImportConfirmDialog.tsx:522 | `</ThemedDialog>` |
| src/components/modal/settings/LocalMusicScanSettingsPage.tsx:13 | `import OperationPanel, { type PanelActionPayload } from '../../shared/OperationPanel';` |
| src/components/modal/settings/LocalMusicScanSettingsPage.tsx:253 | `useNativeSettingsDocument(` |
| src/components/modal/settings/LocalMusicScanSettingsPage.tsx:553 | `<OperationPanel` |
| src/components/modal/settings/MobileSettingsLanding.tsx:56 | `// 栈顶模态优先（modalBackStack 契约）：设置页之上若开着 ThemedDialog 类弹层，` |
| src/components/modal/settings/MobileSettingsLanding.tsx:78 | `useNativeSettingsDocument(root,guide,′rear-${page}′,t(appearance?appearanceTitle:page==='diagnostics'?'rearControl.diagnostics':'mobileSettings.startupGuide'));` |
| src/components/modal/settings/PlatformAccountsPage.tsx:211 | `const unregister = registerModalBack(() => {` |
| src/components/modal/settings/SearchSettingsPage.tsx:12 | `import OperationPanel from '../../shared/OperationPanel';` |
| src/components/modal/settings/SearchSettingsPage.tsx:34 | `useNativeSettingsDocument(root,true,'search',t('searchSettings.title'),searchSettingsModel(),(id,event)=>{` |
| src/components/modal/settings/SearchSettingsPage.tsx:38 | `<OperationPanel id="search-settings-confirm" panel={confirm?{title:t('searchSettings.clear'),kind:'dialog',blocks:[{id:'confirm',kind:'confirm',message:t('searchSettings.clearHint'` |
| src/components/modal/settings/SourceExtensionSettings.tsx:5 | `import ThemedDialog from '../../shared/ThemedDialog';` |
| src/components/modal/settings/SourceExtensionSettings.tsx:21 | `{page&&createPortal(<ThemedDialog isOpen title={page==='advanced'?'高级扩展':'实验性功能'} onClose={()=>{state.cancelConsent();setPage(page==='experimental'?'advanced':null);}}>` |
| src/components/modal/settings/SourceExtensionSettings.tsx:38 | `</ThemedDialog>,document.body)}` |
| src/components/modal/SettingsModal.tsx:1473 | `useNativeSettingsDocument(nativeDocumentRef,NATIVE_FIRST,` |
| src/components/modal/SleepTimerSheet.tsx:18 | `useModalBackHandler(true,()=>{if(present)close();});` |
| src/components/modal/UnavailableReplacementDialog.tsx:5 | `import ThemedDialog from '../shared/ThemedDialog';` |
| src/components/modal/UnavailableReplacementDialog.tsx:88 | `<ThemedDialog` |
| src/components/modal/UnavailableReplacementDialog.tsx:130 | `</ThemedDialog>` |
| src/components/audio-tools/LxInspectionSheet.tsx:2 | `import OperationPanel from '../shared/OperationPanel';` |
| src/components/audio-tools/LxInspectionSheet.tsx:7 | `return <OperationPanel id="lx-inspection" onClose={()=>{setDiagnostic(false);onClose();}} onAction={()=>setDiagnostic(true)} panel={report?{` |
| src/components/audio-tools/LxManagerControls.tsx:9 | `import OperationPanel from '../shared/OperationPanel';` |
| src/components/audio-tools/LxManagerControls.tsx:48 | `<OperationPanel id={'lx-management-'+selected.id} panel={panel?{kind:'sheet',title:panel==='url'?'更新地址':panel==='description'?'音源说明':panel==='failure'?'最近失败记录':'检查更新',blocks:` |
| src/components/audio-tools/LxRiskDialog.tsx:3 | `import ThemedDialog from '../shared/ThemedDialog';` |
| src/components/audio-tools/LxRiskDialog.tsx:17 | `return createPortal(<ThemedDialog isOpen zIndexClass="z-[220]" isDaylight={isDaylight} title="实验性功能提醒" onClose={state.cancelConsent}` |
| src/components/audio-tools/LxRiskDialog.tsx:24 | `</ThemedDialog>,document.body);` |
| src/components/audio-tools/LxSourceDialog.tsx:3 | `import ConfirmDialog from '../shared/ConfirmDialog';` |
| src/components/audio-tools/LxSourceDialog.tsx:50 | `useNativeSettingsDocument(rootRef, NATIVE_FIRST, 'lxSources', '第三方音源管理');` |
| src/components/audio-tools/LxSourceDialog.tsx:144 | `<ConfirmDialog isOpen={!!pendingDelete} title="删除音源" description="删除会取消依赖该音源的解析，其他音源不受影响。" confirmVariant="danger"` |
| src/components/audio-tools/QualityDialog.tsx:2 | `import ThemedDialog from '../shared/ThemedDialog';` |
| src/components/audio-tools/QualityDialog.tsx:63 | `<ThemedDialog` |
| src/components/audio-tools/QualityDialog.tsx:121 | `</ThemedDialog>` |
| src/components/perfCheck/PerfCheckOverlay.tsx:18 | `useEffect(()=>open?registerModalBack(()=>setOpen(false)):undefined,[open,setOpen]);` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/BluetoothLyricsSettingsSheet.kt:165 | `SettingsFullScreenFrame(` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/CommittedBackHandler.kt:11 | `internal fun CommittedBackHandler(enabled: Boolean = true, onBack: () -> Unit) {` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/CommittedBackHandler.kt:13 | `PredictiveBackHandler(enabled = enabled) { progress ->` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/ComposeChromeHost.kt:1505 | `NativeSettingsContent(nativeKind,web.context as android.app.Activity,shown.subtitle, ::applyCustomThemeSeed) {` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/ComposeChromeHost.kt:1622 | `io.github.huleixin.tingyu.chrome.CommittedBackHandler(` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/CustomThemeEditor.kt:48 | `SettingsBackHandler(enabled = canInteract && sheet == null, onBack = onClose)` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/DiscoveryCoverSettingsPage.kt:78 | `SettingsBackHandler(enabled = pendingCropKind == null && !LocalWebOverlayActive.current) { onClose() }` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/EntitlementsSettingsPage.kt:172 | `SettingsFullScreenFrame(theme, "权益与兑换", "", onClose, actions = {` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/LyricsSettingsSheet.kt:29 | `SettingsFullScreenFrame(theme, text("桌面歌词", "Desktop lyrics"), text("复用当前播放时间轴；后台同步，锁屏隐藏。", "Uses the current playback timeline; hides on the lock screen."), onClose, splitPane = s` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/MediaDetail.kt:59 | `BackHandler(enabled=!LocalWebOverlayActive.current&&searchExpanded){closeSearch()}` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeDirectoryPage.kt:148 | `BackHandler(enabled = !LocalWebOverlayActive.current && searchExpanded) {` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeLocalMusicPage.kt:82 | `BackHandler(enabled = !LocalWebOverlayActive.current && searchExpanded) {` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeRearControlPage.kt:37 | `SettingsBackHandler(enabled = showBack && !LocalWebOverlayActive.current) { action(page.leading,"",0.0) }` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSearchPage.kt:69 | `BackHandler(enabled = !LocalWebOverlayActive.current && !menu && inputFocused && !hasQuery) {` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsCatalogPage.kt:39 | `SettingsBackHandler(enabled = showBack && !LocalWebOverlayActive.current, predictive = !root) { action(back, "", 0.0) }` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsDestination.kt:26 | `@Composable internal fun NativeSettingsContent(kind:String,activity:Activity,copyJson:String?,onCustomThemeSave:(ThemeSeed)->Unit={},onClose:()->Unit){` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsFlowPage.kt:142 | `SettingsBackHandler(enabled = !LocalWebOverlayActive.current && (!splitPane &#124;&#124; (!globalModalHosted && flow.modal != null) &#124;&#124; showBack), predictive = flow.modal == null && flow.back` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsFullScreenFrame.kt:23 | `// SettingsFullScreenFrame.kt: existing top-glass page chrome for native lyrics and support.` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsFullScreenFrame.kt:24 | `@Composable internal fun SettingsFullScreenFrame(` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsFullScreenFrame.kt:37 | `SettingsBackHandler(enabled = ownsBack && (!splitPane &#124;&#124; showBack) && !LocalWebOverlayActive.current, predictive = predictiveBack){onClose()}` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsMultiSelect.kt:30 | `if (open) ModalBottomSheet(onDismissRequest = { open = false }, containerColor = theme.surface) {` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsRichControls.kt:53 | `if (open) androidx.compose.material3.ModalBottomSheet(` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsRouteMotion.kt:105 | `internal fun SettingsBackHandler(enabled: Boolean = true, predictive: Boolean = true, onBack: () -> Unit) {` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsRouteMotion.kt:109 | `BackHandler(enabled = enabled, onBack = onBack)` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/SupportSheets.kt:152 | `SettingsFullScreenFrame(theme, copy.coffeeTitle, "", onDismiss) {` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/SupportSheets.kt:256 | `SettingsFullScreenFrame(theme, copy.communityTitle, "", onDismiss) {` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/ThirdPartyLicensesPage.kt:36 | `SettingsFullScreenFrame(theme, "开源声明与第三方许可证", "版权归属、开源衍生说明与完整许可证正文", onClose) {` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/TyPanel.kt:132 | `BackHandler(enabled = true) { onClose() }` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/TyPanel.kt:177 | `BackHandler(enabled = true) { onClose() }` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/TyPanel.kt:272 | `BackHandler(enabled = true) { onClose() }` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/TySettings.kt:286 | `if(sheet&&expanded)androidx.compose.material3.ModalBottomSheet(onDismissRequest={expanded=false},containerColor=theme.surface){` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/TySettings.kt:559 | `io.github.huleixin.tingyu.chrome.CommittedBackHandler(enabled = true) { onDismiss() }` |
| android/app/src/main/java/io/github/huleixin/tingyu/chrome/UsbAudioSettingsPage.kt:86 | `SettingsBackHandler(enabled = !LocalWebOverlayActive.current, onBack = onBack)` |
| android/app/src/main/java/io/github/huleixin/tingyu/update/AnnouncementUi.kt:45 | `import io.github.huleixin.tingyu.chrome.SettingsFullScreenFrame` |
| android/app/src/main/java/io/github/huleixin/tingyu/update/AnnouncementUi.kt:69 | `BackHandler(enabled = true) { manager.dismissPopup(popup) }` |
| android/app/src/main/java/io/github/huleixin/tingyu/update/AnnouncementUi.kt:246 | `SettingsFullScreenFrame(` |
| android/app/src/main/java/io/github/huleixin/tingyu/update/UpdateDialog.kt:156 | `BackHandler(enabled = true) {` |
| android/app/src/main/java/io/github/huleixin/tingyu/update/UpdateDialog.kt:194 | `BackHandler(enabled = true) {` |
| android/app/src/main/java/io/github/huleixin/tingyu/update/UpdateDialog.kt:208 | `BackHandler(enabled = true) {` |
| android/app/src/main/java/io/github/huleixin/tingyu/minimal/immersive/ImmersivePlayerHost.kt:104 | `BackHandler(enabled = active && !preview) { if (page != MeloXNowPlayingPage.Artwork) select(page) else onCollapse() }` |
| android/app/src/main/java/io/github/huleixin/tingyu/minimal/ui/MinimalPlayerScreen.kt:635 | `BackHandler(enabled = shown) { onDismiss() }` |
| android/app/src/main/java/io/github/huleixin/tingyu/minimal/ui/MinimalQueueSheet.kt:134 | `BackHandler(enabled = true) { onClose() }` |
| android/app/src/main/java/io/github/huleixin/tingyu/minimal/ui/MinimalToolsSheets.kt:138 | `BackHandler(enabled = true) { onClose() }` |
| src/components/shared/OperationPanel.tsx:15 | `// src/components/shared/OperationPanel.tsx` |
| src/components/shared/OperationPanel.tsx:58 | `export default function OperationPanel({ panel, onAction, onClose, id = 'overlay', anchorRef }: Props) {` |
| src/components/shared/ThemedDialog.tsx:65 | `useModalBackHandler(true, () => { if (present && !closeDisabled) onClose(); });` |
| src/components/shared/ThemedDialog.tsx:139 | `const ThemedDialog: React.FC<ThemedDialogProps> = props => {` |
| src/components/shared/ThemedDialog.tsx:144 | `export default ThemedDialog;` |
| src/components/shared/ConfirmDialog.tsx:3 | `import ThemedDialog from './ThemedDialog';` |
| src/components/shared/ConfirmDialog.tsx:5 | `// src/components/shared/ConfirmDialog.tsx` |
| src/components/shared/ConfirmDialog.tsx:22 | `const ConfirmDialog: React.FC<ConfirmDialogProps> = ({` |
| src/components/shared/ConfirmDialog.tsx:51 | `<ThemedDialog` |
| src/components/shared/ConfirmDialog.tsx:81 | `</ThemedDialog>` |
| src/components/shared/ConfirmDialog.tsx:85 | `export default ConfirmDialog;` |
| src/components/shared/MobileSheet.tsx:32 | `useEffect(() => registerModalBack(close), [close]);` |
| src/services/modalBackStack.ts:13 | `// 只注册真正需要"返回即关闭"的模态（ThemedDialog 这一层），不新增除它之外的监听，` |
| src/services/modalBackStack.ts:22 | `export function registerModalBack(onBack: () => void): () => void {` |
| android/app/src/main/java/io/github/huleixin/tingyu/MainActivity.java:75 | `if (event.getAction() == android.view.KeyEvent.ACTION_UP) systemBackBridge.legacyKeyUp(event.isCanceled());` |
| android/app/src/main/java/io/github/huleixin/tingyu/SystemBackBridge.kt:26 | `override fun onBackStarted(event: BackEvent) {` |
| android/app/src/main/java/io/github/huleixin/tingyu/SystemBackBridge.kt:33 | `override fun onBackProgressed(event: BackEvent) {` |
| android/app/src/main/java/io/github/huleixin/tingyu/SystemBackBridge.kt:36 | `override fun onBackCancelled() {` |
| android/app/src/main/java/io/github/huleixin/tingyu/SystemBackBridge.kt:41 | `override fun onBackInvoked() = commitSystemBack()` |
| android/app/src/main/java/io/github/huleixin/tingyu/SystemBackBridge.kt:67 | `fun legacyKeyUp(cancelled: Boolean) {` |

## 扫描范围

除注册目标外，逐文件静态扫描了如下设置实现与公共控件，包含隐藏/兼容入口，未执行全量模拟器遍历：

- `src/components/modal/LyricFilterSettingsModal.tsx`
- `src/components/modal/settings/AdaptiveLayoutSetting.tsx`
- `src/components/modal/settings/AiConnectionTest.tsx`
- `src/components/modal/settings/AiProviderSettings.tsx`
- `src/components/modal/settings/AndroidCategoryQuickAnchors.tsx`
- `src/components/modal/settings/AndroidImmersiveSetting.tsx`
- `src/components/modal/settings/AndroidKeepScreenOnSetting.tsx`
- `src/components/modal/settings/AndroidPhoneFitSetting.tsx`
- `src/components/modal/settings/AndroidRearLyricsSetting.tsx`
- `src/components/modal/settings/AppearanceSettingsSubview.tsx`
- `src/components/modal/settings/AudioCacheSettings.tsx`
- `src/components/modal/settings/AudioCacheTasks.tsx`
- `src/components/modal/settings/AutomixModelsSection.tsx`
- `src/components/modal/settings/BravaisBackdropSettings.tsx`
- `src/components/modal/settings/BravaisSeamSettings.tsx`
- `src/components/modal/settings/BravaisSettingsSection.tsx`
- `src/components/modal/settings/BravaisSettingsToggleRow.tsx`
- `src/components/modal/settings/CommandPaletteButtonSetting.tsx`
- `src/components/modal/settings/DesktopSettingsSubview.tsx`
- `src/components/modal/settings/DeveloperSettingsSubview.tsx`
- `src/components/modal/settings/discoverySettingsModel.ts`
- `src/components/modal/settings/DiscoverySettingsPage.tsx`
- `src/components/modal/settings/DockStyleSetting.tsx`
- `src/components/modal/settings/flow/flowBuilder.ts`
- `src/components/modal/settings/flow/generalFlow.ts`
- `src/components/modal/settings/flow/graphicsFlow.ts`
- `src/components/modal/settings/flow/index.ts`
- `src/components/modal/settings/FrontStageAppearancePage.tsx`
- `src/components/modal/settings/GeneralSettingsSubview.tsx`
- `src/components/modal/settings/GlassExperimentSection.tsx`
- `src/components/modal/settings/GlobalLyricOffsetModal.tsx`
- `src/components/modal/settings/GlobalLyricOffsetPreview.tsx`
- `src/components/modal/settings/GlobalLyricOffsetRuler.tsx`
- `src/components/modal/settings/GraphicsDiagnosticsSettings.tsx`
- `src/components/modal/settings/GraphicsSettingsSubview.tsx`
- `src/components/modal/settings/GridViewSettingsSection.tsx`
- `src/components/modal/settings/HomeCardPositionSection.tsx`
- `src/components/modal/settings/ImportConfirmDialog.tsx`
- `src/components/modal/settings/IntegrationSettingsSubview.tsx`
- `src/components/modal/settings/InteractionSettingsSubview.tsx`
- `src/components/modal/settings/InterfaceAppearanceSetting.tsx`
- `src/components/modal/settings/LabSettingsModal.tsx`
- `src/components/modal/settings/LatticeSettingsSection.tsx`
- `src/components/modal/settings/LibrarySuiteSection.tsx`
- `src/components/modal/settings/LibraryWallLookSettings.tsx`
- `src/components/modal/settings/LocalLibraryWatchSection.tsx`
- `src/components/modal/settings/LocalLyricFormatOrderSetting.tsx`
- `src/components/modal/settings/localMusicScanSettingsModel.ts`
- `src/components/modal/settings/LocalMusicScanSettingsPage.tsx`
- `src/components/modal/settings/MobilePlaybackStartupSetting.tsx`
- `src/components/modal/settings/MobilePlayerDisplaySetting.tsx`
- `src/components/modal/settings/MobileRandomVisualizerSettings.tsx`
- `src/components/modal/settings/MobileSettingsHeader.tsx`
- `src/components/modal/settings/MobileSettingsLanding.tsx`
- `src/components/modal/settings/ModsSettingsSubview.tsx`
- `src/components/modal/settings/MotionReductionSettingsSection.tsx`
- `src/components/modal/settings/NativeOrderSetting.tsx`
- `src/components/modal/settings/NativeSettingsLoading.tsx`
- `src/components/modal/settings/navigation/androidSettingsCatalog.ts`
- `src/components/modal/settings/navigation/MobileSettingsNavigation.tsx`
- `src/components/modal/settings/navigation/SettingsAnchorContext.tsx`
- `src/components/modal/settings/navigation/settingsAnchorModel.ts`
- `src/components/modal/settings/navigation/settingsAnchorStore.ts`
- `src/components/modal/settings/navigation/settingsCatalogRoute.ts`
- `src/components/modal/settings/navigation/settingsLastSection.ts`
- `src/components/modal/settings/navigation/settingsNavModel.ts`
- `src/components/modal/settings/navigation/settingsNavSearch.ts`
- `src/components/modal/settings/navigation/SettingsSectionHeading.tsx`
- `src/components/modal/settings/navigation/SettingsSidebarChips.tsx`
- `src/components/modal/settings/navigation/SettingsSidebarWide.tsx`
- `src/components/modal/settings/navigation/useAndroidSettingsCatalog.ts`
- `src/components/modal/settings/NowPlayingCardSettingsSection.tsx`
- `src/components/modal/settings/OfflineCacheOverview.tsx`
- `src/components/modal/settings/PinnedCommandSettings.tsx`
- `src/components/modal/settings/PlatformAccountsPage.tsx`
- `src/components/modal/settings/PlaybackEngineTestSettings.tsx`
- `src/components/modal/settings/PlaybackEntryViewSection.tsx`
- `src/components/modal/settings/PlaybackSettingsSubview.tsx`
- `src/components/modal/settings/PlayerBottomBarSection.tsx`
- `src/components/modal/settings/rearAppearanceModules.ts`
- `src/components/modal/settings/RearBridgeSettings.tsx`
- `src/components/modal/settings/rearControlActions.ts`
- `src/components/modal/settings/rearControlModel.ts`
- `src/components/modal/settings/RearControlView.tsx`
- `src/components/modal/settings/RearLspGuide.tsx`
- `src/components/modal/settings/RearLyricsEntry.tsx`
- `src/components/modal/settings/RearLyricsGuide.tsx`
- `src/components/modal/settings/rearLyricsSettingsModel.ts`
- `src/components/modal/settings/RearStageAppearancePage.tsx`
- `src/components/modal/settings/rearStageEditorAssets.ts`
- `src/components/modal/settings/rearStageEditorProps.ts`
- `src/components/modal/settings/searchSettingsModel.ts`
- `src/components/modal/settings/SearchSettingsPage.tsx`
- `src/components/modal/settings/settingsCardClasses.ts`
- `src/components/modal/settings/SettingsFrameRateSlider.tsx`
- `src/components/modal/settings/SettingsPresence.tsx`
- `src/components/modal/settings/SettingsRow.tsx`
- `src/components/modal/settings/SettingsSectionHeader.tsx`
- `src/components/modal/settings/settingsSplitNavigation.ts`
- `src/components/modal/settings/ShortcutCaptureField.tsx`
- `src/components/modal/settings/SmartResourceCacheSettings.tsx`
- `src/components/modal/settings/SourceExtensionSettings.tsx`
- `src/components/modal/settings/SourceRelaySettingsSection.tsx`
- `src/components/modal/settings/StageQualitySettings.tsx`
- `src/components/modal/settings/StorageSettingsSection.tsx`
- `src/components/modal/settings/TransitionSettingsSection.tsx`
- `src/components/modal/settings/useAudioCacheStatus.ts`
- `src/components/modal/settings/useNativeSettingsPage.ts`
- `src/components/modal/settings/useRearLyricsSettings.ts`
- `src/components/modal/settings/useRearSettingsController.ts`
- `src/components/modal/settings/useResourceCacheStatus.ts`
- `src/components/modal/settings/VideoLayerSettingsSection.tsx`
- `src/components/modal/SettingsHelpActions.tsx`
- `src/components/modal/SettingsModal.tsx`
- `src/components/audio-tools/LxInspectionSheet.tsx`
- `src/components/audio-tools/LxManagerControls.tsx`
- `src/components/audio-tools/LxPlaybackPolicySettings.tsx`
- `src/components/audio-tools/LxRiskDialog.tsx`
- `src/components/audio-tools/LxScriptDetails.tsx`
- `src/components/audio-tools/LxSourceDialog.tsx`
- `src/components/perfCheck/openPerfCheck.ts`
- `src/components/perfCheck/PerfCheckApp.tsx`
- `src/components/perfCheck/perfCheckFixture.ts`
- `src/components/perfCheck/PerfCheckOverlay.tsx`
- `src/components/perfCheck/perfCheckOverlayStore.ts`
- `src/components/perfCheck/perfCheckPlan.ts`
- `src/components/perfCheck/perfCheckPlatform.ts`
- `src/components/perfCheck/PerfCheckResults.tsx`
- `src/components/perfCheck/perfCheckRunner.ts`
- `src/components/perfCheck/perfCheckText.ts`
- `src/components/perfCheck/perfCheckTypes.ts`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/BluetoothLyricsSettingsSheet.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/CarLyricsSettingsPages.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/CarLyricsSettingsText.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/CustomThemeAiSheet.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/CustomThemeEditor.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/DiscoveryCoverSettingsPage.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/DiscoverySettingsControls.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/EntitlementsSettingsPage.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/LiquidPopup.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/LyricsSettingsSheet.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsCatalogPage.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsControl.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsDestination.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsDocumentModel.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsDocumentView.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsGradient.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsPage.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsPaint.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeSettingsSvg.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/PadSettingsPage.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsColorPad.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsDiagnostics.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsFlowPage.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsFullScreenFrame.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsLayoutArt.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsLayoutControls.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsLayoutInput.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsLayoutModel.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsLayoutPreview.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsLayoutView.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsMultiSelect.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsPreviewCutout.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsRichControls.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsRouteMotion.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsSvgViewport.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SettingsSwatch.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/StageSettingsHandoff.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/SupportSheets.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/ThirdPartyLicensesPage.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TyPanel.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TyPanelHost.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TyPanelModel.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TyPanelStyle.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TySettings.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/TySettingsModel.kt`
- `android/app/src/main/java/io/github/huleixin/tingyu/chrome/UsbAudioSettingsPage.kt`
- `src/components/shared/OperationPanel.tsx`
- `src/components/shared/ThemedDialog.tsx`
- `src/components/shared/ConfirmDialog.tsx`
- `src/components/shared/MobileSheet.tsx`
- `src/hooks/useNativeBackButton.ts`
- `src/services/modalBackStack.ts`
- `android/app/src/main/java/io/github/huleixin/tingyu/MainActivity.java`
- `android/app/src/main/java/io/github/huleixin/tingyu/SystemBackBridge.kt`
