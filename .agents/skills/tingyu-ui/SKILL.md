---
name: tingyu-ui
description: Enforce Tingyu visual design language, themes (Classic, Glacier light/dark, Custom themes, AI palette), typography, icons, buttons, spacing, corner radii, page transitions, bottom navigation, mini/full player interactions, and responsive phone/tablet/landscape layouts. Trigger whenever creating or modifying UI pages, components, themes, dialogs, sheets, settings rows, animations, or visual polish.
license: AGPL-3.0
metadata:
  author: tingyu
  version: "1.0.0"
  scope: ui-and-motion
  sources: "tingyu-android/docs/ui-system/TINGYU_DESIGN_SYSTEM.md, UI_DEVELOPMENT_RULES.md, ANDROID-PAGE-OWNERSHIP.md"
---

# tingyu-ui｜视觉、主题与动画规范

**所有视觉改动必须先核对页面归属，再严格复用听屿现有语义主题、公共组件与动效体系。**

## 适用场景与不适用场景

- **适用**：手机与平板端全局 UI 一致性、经典/冰川/深浅/自定义主题与 AI 配色适配、字体字重/圆角/间距/图标规范、页面进退场及共享元素转场、底部导航与播放器交互、横竖屏与不同窗口尺寸（`PadHomePage` / `PadSettingsPage`）。
- **不适用**：车机端（Tingyu Drive）专属座舱 UI（用 `tingyu-car`，严禁将车机风格或手机浮岛强行混用）、纯性能帧率剖析（用 `tingyu-performance`）、底层 WebView/Compose 归属迁移决策（用 `tingyu-architecture`）。

## 执行流程

1. **确认绘制归属**：先查 `tingyu-android/docs/ANDROID-PAGE-OWNERSHIP.md`（与 `android-page-ownership` skill），确定目标页面由 Compose 绘制还是属于 WebView 白名单，禁止改错端。
2. **读取设计系统唯一事实源**：查阅 [`docs/development/DESIGN.md`](../../../docs/development/DESIGN.md)、`tingyu-android/docs/ui-system/TINGYU_DESIGN_SYSTEM.md` 与 `UI_DEVELOPMENT_RULES.md`。
3. **复用现有 Token 与公共控件**：
   - 主题颜色生成源在 `tingyu-android/src/theme/interfaceThemeSpec.json`；修改后运行 `npm run theme:generate`。
   - Compose 从 `InterfacePalette` / `OrdinaryPageColors` / `TyPanelTheme` / `settingsFlowTheme()` 获取颜色；主操作用 `palette.button` + `palette.onAccent`；Web 用 `tingyuTokens.css` (`--ty-ui-*`, `--ty-fn-*`) 与 `interfaceSemantic.css`。
   - 设置二级页用 `SettingsFlowPage` + `TySettings`；二级操作面板用 `OperationPanel.tsx` → `TyPanel.kt`；列表行用 `NativePageRow` / `MediaDetailTrack`；Web 弹层用 `ThemedDialog` / `ConfirmDialog` / `TextInputDialog`。
4. **检验与多主题抽样**：运行 `npm run theme:check`、`npm run check:android-ui` 及相关 UI 契约测试（如 `globalUiPolishContract.test.ts`）；关键场景在冰川浅色对照，并抽样验证经典、深色、自定义/AI 配色及平板布局。

## 必须遵守的规则

- 保留听屿现有设计语言与视觉特色；设置行与快捷入口使用无背景统一尺寸普通图标，层级依靠分组标题、留白、细分隔线与轻量容器建立。
- 层级字重与字号遵循规定梯次：一级页标题 Bold `27–32sp`、二级顶栏 Bold `22sp`、板块标题 Bold `18sp`、设置分组头 `13sp SemiBold`、主标题 `14.5–15sp SemiBold`、说明 `12sp`。
- 统一圆角（卡片 `16dp`、分组 `12dp`、弹窗 `20dp`、主按钮 `12–13dp`、筛选胶囊 `999dp`）与图标规格（`PageIcon` 2f 描边 / `lucide-react` 1.8 描边；返回 `22dp` 触控区 `≥44dp`、列表前导 `19dp`、chevron `16dp`）。
- 保留用户已认可的播放器展开/收起手势跟手性、归屿/浮岛底栏流动切换与既有阻尼曲线；尊重 `reducedMotion`。

## 禁止事项

- **禁止**过度使用胶囊、多层嵌套卡片、渐变、机械圆形图标底、多余 `1dp` 网格描边及模板化 AI 设计风格。
- **禁止**不同页面自行发明视觉体系或硬编码单主题颜色（如写死灰白按钮或固定 `sky-500`）与非标准字重（`550`/`650`）或 `<12sp` 主次说明文本。
- **禁止**为了修复单个页面破坏其他主题（经典/冰川/自定义/AI 配色）。
- **禁止**动画残影、页面叠加、中间页面闪现、退出黑屏及不合理下沉（注意 `SettingsFlowPage` / `TyPanelStyle` 退出模态旧动作屏蔽与 `ThemedDialog` 单一 `presenceOwner`）。
- **禁止**擅自改动推荐/资料库/搜索/设置的页面布局与信息架构，或强行统一手机、平板及车机的具体布局。

## 验收要求

- 通过 `npm run theme:check`、`npm run check:android-ui` 及涉及主题/组件/设置路由的定向单测。
- 涉及原生页面外观变动时，按高效交付准则对冰川浅色关键场景与深色/经典/平板做必要抽样截图确认；模拟器无法完整复现的手势/动效明确标为「待用户真机验证」。

## 真实源码位置与检索入口

- 主题规范与生成：`tingyu-android/src/theme/interfaceThemeSpec.json`、`dev/build/generateInterfaceThemes.mjs`、`android/.../chrome/InterfacePalette.kt`、`NativePageColors.kt`、`CustomInterfaceTheme.kt`、`CustomThemeAiSheet.kt`
- 公共组件与动效：`android/.../chrome/TySettings.kt`、`SettingsFlowPage.kt`、`TyPanel.kt`、`TopGlassBar.kt`、`ChromeMaterial.kt`、`ChromeNavigation.kt`、`TingYuMotion.kt`、`NativeMotionPolicy.kt`、`PadHomePage.kt`、`PadSettingsPage.kt`
- 极简播放器与风格：`android/.../minimal/ui/MinimalPlayerScreen.kt`、`minimal/immersive/ImmersivePlayerHost.kt`、`minimal/style/PlayerStyleLayer.kt`

## 关联参考与开源来源

- `docs/development/DESIGN.md`、`tingyu-android/docs/ui-system/TINGYU_DESIGN_SYSTEM.md`、`tingyu-android/docs/ui-system/UI_DEVELOPMENT_RULES.md`、`tingyu-android/docs/ui-system/TOP_GLASS_BAR.md`、`tingyu-android/skills/android-page-ownership/SKILL.md`
- `android/skills` (`adaptive`, `edge-to-edge`) @ `7f7b217`（仅作屏幕安全区与自适应布局参考，不替代听屿自有 `ChromeNavigation` 与 `Design System`）
