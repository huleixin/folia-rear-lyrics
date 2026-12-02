# 听屿 (Tingyu) 视觉、主题与动画规范索引 (`DESIGN.md`)

> 本文件为跨端视觉规范总索引，不替代现有完整设计文档，任何 UI 改动必须遵守下方唯一事实源。

---

## 1. 权威规范文档

| 适用范围 | 权威文件 | 核心职责 |
| --- | --- | --- |
| **手机端全局设计系统** | [`tingyu-android/docs/ui-system/TINGYU_DESIGN_SYSTEM.md`](../../tingyu-android/docs/ui-system/TINGYU_DESIGN_SYSTEM.md) | 语义色彩 Token（`--ty-ui-*` / `InterfacePalette` / `OrdinaryPageColors`）、6 组功能色、Liquid Glass 与 `TopGlassBar`、排版/字重/圆角/间距/图标规范 |
| **开发实施契约** | [`tingyu-android/docs/ui-system/UI_DEVELOPMENT_RULES.md`](../../tingyu-android/docs/ui-system/UI_DEVELOPMENT_RULES.md) | 21 条实施检查（页面类型、公共组件、双投影纪律、状态辨识、三级色彩衔接） |
| **Android 页面渲染归属** | [`tingyu-android/docs/ANDROID-PAGE-OWNERSHIP.md`](../../tingyu-android/docs/ANDROID-PAGE-OWNERSHIP.md) | 决定每个页面由 Compose 还是 WebView 白名单绘制，禁止私自复活 DOM 页面 |
| **全局动效与顶栏材质** | [`tingyu-android/docs/ui-system/MOTION_SYSTEM.md`](../../tingyu-android/docs/ui-system/MOTION_SYSTEM.md)、[`TOP_GLASS_BAR.md`](../../tingyu-android/docs/ui-system/TOP_GLASS_BAR.md) | 空间层级动效、reducedMotion、`TY_GLASS_TOP` 三端门禁 |
| **车机端独立座舱视觉** | `D:\tingyu-drive\tingyu-android\drive\app\src\main\java\io\github\huleixin\tingyu\drive\cockpit\DriveCockpitTokens.kt` | 独立车机石墨青石色板、功能色与横/竖屏座舱布局，禁止混入手机浮岛样式 |

---

## 2. 跨端共享硬约束摘要

1. **主题单一生成源**：所有预设主题与功能色定义在 `tingyu-android/src/theme/interfaceThemeSpec.json`，修改后运行 `npm run theme:generate` 同步 Kotlin/TS/CSS/XML，并通过 `npm run theme:check` 与 `globalUiPolishContract.test.ts` 校验。
2. **禁止硬编码主题色与非标准字重**：禁止在公共组件或普通页面写死单主题颜色（如固定灰白按钮、`sky-500`）或新增 `550`/`650` 非标准字重及 `< 12sp` 主次说明文字。
3. **设置与二级动作统一管线**：
   - 设置二级页：`SettingsFlowPage` + `TySettings`（`SettingsGroup`/`SettingsItem`/`SettingsSwitch`/`SettingsSelect`/`SettingsSlider`/`SettingsInput`/`SettingsAction`/`SettingsDialog`）。
   - 歌曲/歌单/音源动作浮层：`OperationPanel.tsx` → `TyPanel.kt` + `TyPanelHost.kt`。
   - 设置行与快捷入口使用无背景统一尺寸普通图标，避免机械圆形背景与多层嵌套网格边框。
4. **不可破坏的特色体验**：保留经典与沉浸播放器（`MinimalPlayerScreen` / `ImmersivePlayerHost`）、归屿与浮岛底部导航（`ChromeNavigation`）、跟手展开/收起手势及各自已验收的动画曲线与阻尼。
5. **手机 / 平板 / 车机布局边界**：手机端 `NativeHomePage` / `PadHomePage` / 车机 `DriveHomeScreen` 各自维护符合设备形态的布局策略，禁止强行统一。
