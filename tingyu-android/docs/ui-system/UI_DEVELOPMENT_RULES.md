# UI_DEVELOPMENT_RULES — TingYu UI Contract（新增页面/组件必须遵守）

新增或修改 UI 前，先读 [听屿 Design System 1.1](./TINGYU_DESIGN_SYSTEM.md) 和 [Android 页面归属](../ANDROID-PAGE-OWNERSHIP.md)。本页记录实施检查。

1. **先判断页面类型**：一级页 / 集合详情 / 列表 / 设置 / 沉浸播放 / 浮层（见 UI_PAGE_INVENTORY.md）。没有对应类型就先在文档里提议新增类型，不许直接开写。
2. **选择现有页面模板**：详情页用 `MobileCollection`（+ `useNativeCollectionPage.ts` 双投影），列表用 `MobileTrackList`，浮层走 ThemedDialog/sheet 体系。
3. **使用公共组件**：歌曲行、封面、确认弹窗、播放状态订阅一律复用目录（COMPONENT_CATALOG.md）中的实现。
4. **颜色、圆角和间距**复用主题生成的 `--ty-ui-*`、`--ty-fn-*`，以及 Compose 的 `InterfacePalette`、`InterfaceDesign` 与现有公共组件。
5. **动效**只用 motionTokens / TingYuMotion；动画必须表达空间层级（一级淡变、二级推进、底部 sheet 上滑），可被 reducedMotion 关闭。
6. **导航与返回**：浮层必须注册 modalBackStack；返回优先级见 NAVIGATION_CONTRACT.md；禁止 window capture 级 Escape 拦截。
7. **数据展示模型**：歌曲/集合身份用 `getPlaybackSongKey` / `collectionKey`；禁止直接比较 id、禁止假设来源是 netease。
8. **音源差异**只经能力对象（capabilities）表达；禁止在行组件/页面里写 `providerId === 'xxx'`。
9. **禁止无理由复制**同类页面；偏离设计规范必须在本文件追加「豁免记录」并说明理由。
10. **禁止临时发明**新的颜色/圆角/动画体系（包括「就这一个页面用」的透明度魔数）。
11. **新增公共组件**必须带正常/空/错误/禁用与深浅色两套表现（storybook/预览或测试截图任一）。
12. **修改公共组件**必须排查全部调用方（grep 使用点）并跑 `npm run check:android-ui`。
13. **新增页面**必须同步更新 UI_PAGE_INVENTORY.md 与 UI_TEST_MATRIX.md。
14. **双投影纪律**：改集合页展示字段必须同时改 WebView DOM 与 `NativePageModel` 投影，漏一侧是最常见回归。
15. **不许因单页特殊问题**破坏公共设计系统——先在组件上开参数/插槽，参数泛滥（>6 个布尔）时改用能力对象。

## 静态检查现状

- `npm run check:android-ui`（androidPageOwnership.test.ts）：页面归属门禁，已有。
- `npm run codemap:check`：代码地图一致性，已有。
- `npm run theme:check` 校验主题和令牌生成物。`globalUiPolishContract` 检查普通语义层是否引入局部颜色字面量。

## 设置页与公共状态补充契约

16. **设置图标**：设置行与快捷入口默认使用无背景普通图标，统一尺寸、描边、视觉重心和文字间距。圆形或胶囊形图标背景必须有明确的功能语义。
17. **设置层级**：分组标题、留白、细分隔线和轻量容器优先于重复卡片。普通分组以主题底色呈现，内部用组内分隔线与列表行。轮廓、分隔线、选择和输入焦点各用独立语义。
18. **状态辨识**：选中筛选共用主题填充与前景语义，单选选项再提供勾选标记。未选中、禁用和按压态保持独立表现，不能用全局加粗或统一高饱和颜色替代状态设计。
19. **主题适配**：普通控件只能使用 InterfacePalette、TyPanelTheme 和 Web 语义 token。极浅、极深、自定义和 AI 配色需要分别检查文字、图标、选中态和主要按钮的对比度。
20. **复用边界**：新增页面优先复用现有设置行、列表、按钮、弹窗和图标映射。修改公共控件后必须检索调用方并核对实际 APK 的绘制入口，用冰川浅色关键场景前后截图检查视觉，再抽样检查经典、深色、自定义及 AI 配色和平板布局。

21. **三级色彩衔接**：核心功能入口使用完整功能色容器，普通功能列表使用中性容器和小面积语义图标，内容与真实状态使用局部强调色。页面下方内容必须与上方核心入口保持功能语义呼应，不能只优化首屏。普通正文和高密度歌曲列表保持中性色，同级组件不能部分使用新版、部分回退旧样式。
