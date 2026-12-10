# 听屿 Android · 个人歌单专项施工进度记录

- **分支**: `feat/library-search-v2`（唯一主工作区：`D:\tingyu\source\tingyu-repo\tingyu-android`）
- **接管基线**: 承接 Codex 已提交/未提交改动（Dexie v6 `owned_playlists` / `owned_playlist_entries`、`ownedPlaylistService.ts`、`ownedPlaylistTracks.ts`、`ownedPlaylistImport.ts`、`ownedPlaylistBackup.ts`、`songSourcePresentation.ts`、`OwnedPlaylistImportPanel.tsx`、`OwnedPlaylistManagePanel.tsx`、`SaveSmartPlaylistPanel.tsx`、`AddToPlaylistHost.tsx`、`NativeUnifiedLibrary.tsx`、`GeneralSettingsSubview.tsx` 等）。

## 1. 接管核实状态

### 已完成（已核实源码）
- **数据模型与持久化**: `src/types/ownedPlaylists.ts`、`src/services/appDatabase.ts`（Dexie v6 `owned_playlists`、`owned_playlist_entries`）；保留旧 `local_playlists` 独立不混写。
- **自建歌单 CRUD**: 创建、删除、重命名、编辑简介与自定义封面、复制、批量/单曲添加、移除、手动调序（`ownedPlaylistService.ts` + `OwnedPlaylistManagePanel.tsx`）。
- **跨平台聚合与智能歌单联动**: `SaveSmartPlaylistPanel.tsx` 与 `useLibraryInsights.tsx`（「保存为我的歌单」「添加全部到我的歌单」）；`useNativeCollectionPage.ts`（歌单详情、搜索、来源统计 `X 首歌曲 · Y 个音乐来源`）。
- **来源筛选**: `useMobileCollection.ts` + `MobileCollectionMenu.tsx`（按实际音乐来源筛选，多来源歌曲关联所选来源即显示，不改变原歌单顺序和主来源）。
- **设置开关**: `GeneralSettingsSubview.tsx` + `androidSettingsCatalog.ts`（`sources` 分类下「听屿自建歌单」开关，关闭仅隐藏入口，不删数据与队列）。

### 本轮接管修复与补全项
1. **自定义封面原生侧渲染修复**: `ownedPlaylistCollectionResource.ts` 原使用 `URL.createObjectURL` 传递 `blob:` 地址（Android Compose `pageImage()` 无法解码），且 `NativeUnifiedLibrary.tsx` 未消费 `customCover`。本轮统一转为缓存 `data:image/jpeg;base64,...`。
2. **资料库「我的歌单」分组折叠与卡片管理修复**: `NativeUnifiedLibrary.tsx` 原 `more: 'owned:collapse'` 与 `NativeDirectoryPage.kt` 的 `toggle-group:` 协议不匹配导致无法折叠，且缺少列表/网格项的 `secondary` 管理菜单入口；已对齐为 `toggle-group:owned` 并补齐管理入口。
3. **跨平台导入补全**: 补齐本地歌单（`localPlaylists`）及 Navidrome 歌单（已配置时）导入源；完善 `specialVersion` 版本/语种词保护与不区分大小写 `ISRC` 校验。
4. **多来源关联回退**: `ownedPlaybackSong` 附加已关联来源（`ownedLinkedSources`），在 `playbackFallback.ts` 遵循现有 `useSourceRelaySettings` 规则优先尝试已关联线上来源，并在 `nativeMinimalTools.ts` 音源选择列表呈现。
5. **全局来源展示收口**: 补全 WebView `MobileSongSubtitle.tsx` 来源展示，收敛单平台推荐/单平台搜索不再重复标注来源（`NativeDiscoveryHome.tsx` / `useNativeSearchPage.ts`）。
6. **纳入现有本地备份体系**: 在 `StorageSettingsSection.tsx` 的本地 ZIP 备份导出/恢复中附带 `playlists/owned-playlists.json`（不修改 R2 云同步协议，不导出凭据与播放直链）。

## 2. 关键技术决策
- 个人歌单独立存储在 Dexie `owned_playlists` / `owned_playlist_entries`，不强行写入仅存本地 songId 的旧 `local_playlists` (`user_cache`)。
- `customCover` 保持压缩 JPEG `Blob` 落库，UI 投影经 `WeakMap<Blob, string>` 转 `data:` URL，确保 WebView 与 Compose `AsyncImage` 双端同源可读。
- 跨平台自动合并严格保守：仅当规范化歌名、歌手、专辑、版本、语种、时长及有效 ISRC 全部高置信度一致且无翻唱/Live/Remix/伴奏/重制/异语标记时自动关联；其余弱匹配标为疑似并在扫描预览中由用户确认。
- 本地 ZIP 备份复用 `exportOwnedPlaylistBackup` / `restoreOwnedPlaylistBackup` 脱敏格式，新增 `playlists/owned-playlists.json` 条目，不影响远程 R2 同步。

## 3. 自动化测试与验证记录（`1.5.198 / 414` 定向 UI 重整后终检）
- `npm run typecheck`（`theme:check && tsc --noEmit`）：通过。
- `npm run check:android-ui`（`test/unit/architecture/androidPageOwnership.test.ts`）：18/18 通过。
- Vitest 库、播放回退与 UI 契约单测（10 个文件：`settingsAnchorCoverage.test.ts` 75、`mobileLibrary.test.ts` 7、`saveSmartPlaylistPanel.test.ts` 1、`mobileDirectoryPage.test.ts` 9、`ownedPlaylists.test.ts` 7、`likedSongsAggregation.test.ts` 2、`playbackFallback.test.ts` 21、`globalUiPolishContract.test.ts` 5、`mobilePlaylistDetail.test.ts` 10、`settingsCatalogRoute.test.ts` 4）：141/141 通过。
- Vitest 自建歌单 UI 重整专项（`ownedPlaylistsUi.test.ts`）：3/3 通过（跨平台多选切换保持、搜索过滤、2×2 语义色结果卡与详细展开、6 项管理菜单图标与单按钮编辑表单、显示开关双向同步与数据保留）。
- Vitest `jsdom` 专项（`--environment jsdom`：`v2Regressions1572.test.ts` 4/4、`commandRegistryContract.test.ts` 11/11）：15/15 通过。
- Android Kotlin `chrome` 单测（含 `-PtingyuAllowStaleWebAssets=true` 跑通单测，随后 `build:android:release` 内 `cap:sync:android` 已同步打包最新静态资源）：6 个测试类共计 37/37 通过（`InterfaceThemeRenderTest` 3、`NativeFooterLayoutTest` 17、`NativePageDesignTest` 3、`NativePageViewportTest` 4、`PadSettingsDetailTest` 4、`SettingsChoicePanelsTest` 6；failures=0, errors=0, skipped=0）。
- **UI 定向重整关键模块**：
  - `exportSettingsIcons.mjs` + `native_page_icons.json`：导出 182 枚 Lucide 图标（补齐 `pencil`/`download`/`copy`/`list-checks`/`list-filter`/`trash-2`/`list-plus`/`folder-plus`/`plus`/`chevron-right`/`image` 等）。
  - `TyPanelModel.kt` + `TyPanel.kt` + `OperationPanel.tsx` + `nativePanels.ts`：新增统一多字段 `form` 块（单一主操作按钮 + 居中次级导入操作）、面板头部封面（`image`）与拖拽条（`dragHandle`）、菜单项分隔线（`dividerBefore`）与右箭头（`disclosure`）。
  - `NativeDirectoryPage.kt` + `NativeUnifiedLibrary.tsx` + `useLibraryInsights.tsx`：移除「新建歌单」「导入歌曲」虚拟行，重构「我的歌单」分组标题行（数量 + `+` + `导入` + 折叠，窄屏/大字号自动收入分组更多菜单）及空态轻引导；对齐 `智能歌单` 与 `我的歌单` 的列表/网格布局规则。
  - `OwnedPlaylistImportPanel.tsx` + `ownedPlaylistImport.ts`：重构为手机全屏二级页 / 平板自适应对话框，三段固定结构（目标卡片/横向平台切换/搜索、带封面与多选态独立滚动列表+分页加载+可折叠未登录平台、固定底部智能去重与预计总数），补齐进度页、2×2 语义色结果卡与可展开明细。
  - `OwnedPlaylistManagePanel.tsx`：头部增加封面与真实曲数/来源数统计，菜单严格 6 项排序与图标，编辑态统一单保存按钮表单。
  - `LibraryDisplaySettingsSheet.tsx` + `GeneralSettingsSubview.tsx` + `generalFlow.ts` + `androidSettingsCatalog.ts` + `useLibraryOrganization.ts`：双入口同步「显示我的歌单」「显示智能歌单」开关（独立于功能总开关与歌单数据）。
- **构建与内测发布（`private_beta`）**：
  - 版本提升至 `1.5.198`（`versionCode: 414`），`npm run build:android:release` 构建成功，产物：`android/app/build/outputs/apk/release/app-release.apk`（`61,898,949` 字节，SHA-256：`707a2808e2633c361d1531a804f4db0ec6e9cfcf67ee246cce4a46ee7f01579d`）。
  - Release 签名指纹（`apkCertSha256`）校验通过：`a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d`。
  - 推送至 `private_beta` 成功：`releaseId = rel-private_beta-1.5.198-414`，`policyRevision = 103`，`updateEnabled = true`；R2 主备节点全量下载 SHA-256 与 Range 校验通过，未鉴权 `/api/beta/policy` 拦截返回 `401`。
  - 渠道隔离校验通过：`stable` 保持 `1.5.181 (397)`（`policyRevision: 15`），`testing` 保持 `1.5.84 (300)`（`policyRevision: 10`）。
- **待真实设备/手测项（未在真机/实网环境验证）**：各平台真实登录态下超长歌单完整分页导入与滚动触底加载、弱网/离线取消与失败重试、自定义封面相册选取与裁剪、多来源实网播放回退切换、及经典/冰川/深浅色/自定义配色与平板双栏实机观感与输入法 IME Insets 实机表现。
