# React 19 / Capacitor WebView 性能精炼参考（听屿适用子集）

> 来源：`vercel-labs/agent-skills/skills/react-best-practices` (`5a37a63`, MIT) 与听屿 `tingyu-android/skills/frontend-runtime-guardrails/SKILL.md`。**已彻底剔除所有不适用于听屿的 Next.js、RSC、Server Actions、SSR 与 Vercel 部署规则。**

## 1. 防止播放与动画高频路径触发 React 重渲染（CRITICAL）

- **严禁将连续播放进度 / RAF 时间戳 / MotionValue 写入 `useState` 或根 Store**：
  - 逐帧运动使用 `MotionValue`、`useTransform`、CSS transition/keyframes、`useRef` 或直接 Canvas/Pixi/WebGL 绘制循环。
  - 只将离散状态变化（当前行索引 `currentLineIndex`、播放/暂停、歌单切换）同步到 React state，且在 setter 前做相等保护（`prev === next ? prev : next`）。
  - 参考听屿既有修复：`App.tsx` 移除 `currentLineIndex` 根订阅，改由 `useDebugLyricIndex.ts` 按需门控。
- **按需订阅与派生布尔**：Zustand / Context selector 只订阅消费的最小布尔或原始字段；仅在事件回调中使用的状态不要订阅到 render，改在回调时 `getState()` 读取。
- **使用 `useRef` 保存瞬时值**：不参与 UI 声明式渲染的节流计时器、上一次采样时间戳、动画中间值放入 `useRef`。
- **禁止组件内联定义子组件**：避免每次父组件渲染导致子组件卸载重建（丢失状态并重跑 effect）。
- **使用 `startTransition` / `useDeferredValue`**：搜索联想过滤、大列表本地筛选等非紧急渲染降级优先级，保持输入与手势跟手响应。

## 2. WebView ↔ 原生桥接与设置语义开销控制

- **合并跨桥批量提交**：如 `useComposeChrome` → `nativeShellCommit`，避免零碎属性逐条跨 Capacitor WebView 桥发送；仅在语义/状态真实变化时触发桥接。
- **设置语义捕获轻量化**：复用单次采集的样式缓存（参考 `nativeSettingsSemantic.ts`），禁止在预览动画（`data-native-live`）每帧变化时重新捕获并序列化整棵设置树。
- **不可见即停止**：监听页面可见性、`StageRenderLifecycle.tsx` 与原生宿主阶段生命周期；隐藏、暂停、切出白名单 WebView 表面时立即取消 `requestAnimationFrame`、清理定时器与 `ResizeObserver`。

## 3. 客户端异步、DOM 与 JS 热路径

- **消除串行异步瀑布流**：互不依赖的接口/本地存储/平台能力查询使用 `Promise.all()` 并行；仅在条件分支需要时才 `await`。
- **事件与滚动**：全局 scroll/touch/wheel 监听使用 `{ passive: true }` 并去重；避免在同一容器叠加多层 CSS `backdrop-filter`（遵守 `TINGYU_DESIGN_SYSTEM.md` 禁止嵌套模糊红线）。
- **大数据查询复杂度**：歌单去重、曲目 ID 映射（`getPlaybackSongKey`）、歌词行查找优先预建 `Map` / `Set` 实现 `O(1)` 查找，不在渲染或滚动热路径写嵌套 `.find()` / `.includes()`。
- **空闲预加载纪律**：参考 `uiWarmup.ts` —— 仅在原生首屏与交互冷却后串行执行，禁止在启动前几秒抢占主线程阻塞用户点击。
