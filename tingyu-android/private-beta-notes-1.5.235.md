# 听屿 Android 1.5.235 (451) 内测更新说明

- **自建聚合歌单「添加到歌单」默认插入首位**：
  - 修复 [`ownedPlaylistTracks.ts`](src/services/ownedPlaylistTracks.ts)、[`ownedPlaylistService.ts`](src/services/ownedPlaylistService.ts) 与 [`ownedPlaylistBackup.ts`](src/services/ownedPlaylistBackup.ts) 在手动添加歌曲时追加到末尾的问题。现通过紧邻当前首条位置之前分配递减序号（`readOwnedPlaylistEntries` 放宽负值范围查询），单首或批量手动添加时在不重写既有歌曲行的前提下插入目标歌单首位，并保留批次内部顺序、原有去重及歌单封面/数量同步；第三方导入、备份恢复、智能去重与用户自定义排序均保留原序与原有偏好。
- **播放队列当前歌曲动态音波指示**：
  - 优化 [`MinimalQueueSheet.kt`](android/app/src/main/java/io/github/huleixin/tingyu/minimal/ui/MinimalQueueSheet.kt) 与 [`ComposeChromeHost.kt`](android/app/src/main/java/io/github/huleixin/tingyu/chrome/ComposeChromeHost.kt)，保留原 `15dp` `audio-lines` 几何造型、位置与主题强调色，改为在队列打开、当前曲目可见且正在播放时于 Canvas 绘制阶段以错落相位与节奏自然起伏；暂停、切歌、移出可视区或关闭队列即停止，不触发布局抖动与列表重组，排版、行高与交互逻辑均保持原样。
