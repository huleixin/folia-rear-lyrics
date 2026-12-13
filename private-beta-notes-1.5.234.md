# 听屿 Android 1.5.234 (450) 内测更新说明

- **根治汽水音乐登录后播放与「我喜欢」反复报 `28001003` /「登录状态已失效」的鉴权不一致 P0 问题**：
  - 查明抖音开放平台 `LunaOpenSDK` 对两类接口采用严格分离的令牌体系：`/me/*` 与收藏写入等账号操作要求携带用户 `bd-ticket-guard` `ticket`；而 `/media/mget/`、`/playlist/detail/`、`/search/`、`/feed/song-tab/` 等目录与取流读接口仅认 `client_token`（可附带 `common_params.user_id`），在 `access-token` 头携带用户 `ticket` 会被网关直接拒收并报 `28001003 ("access_token无效")`（即使 50ms 前同一 `ticket` 在 `/me/info/` 与 `/me/playlist/` 刚校验通过）。
  - 修复 [`qishui.js`](src/nativeBridge/api/qishui.js) `platform()` 的鉴权路由：公开目录与取流读（含 `/media/mget/`、`/playlist/detail/`、`/search/`、`/feed/*`）恢复发送 `client_token` + `common_params.user_id`（仅在 `/me/*` 与写命令发送 `ticket-guard`），彻底解决已登录状态下 `audio` 与 `liked_songs` 误发 `ticket` 触发 `28001003` 的问题；同步为过期的 `client_token` 增加自动刷新重试且不再将公共网关失败误判为「用户登录已失效」。
  - 修复原生后台续播 [`QishuiResolver.java`](android/app/src/main/java/io/github/huleixin/tingyu/resolver/QishuiResolver.java)：`viaMget` 改为与前台一致的 `client_token + common_params.user_id` 通道并支持失效重取，同时补充当 `/media/mget/` 省略 `player_info` 时的原生 `/search/` 兜底解析，避免已登录后台续播误报 `upstream 28001003` 或因缺少 `player_info` 跳歌。
- **完善扫码重登同步、原生会话保活与恢复诊断闭环**：
  - 修复 [`qishui.js`](src/nativeBridge/api/qishui.js) `sessions` 写入/登出与 `FoliaNative` Keystore 异步镜写竞态，扫码确认与票据续期前先完成原子落盘刷新；修复 [`PlatformAccountsPage.tsx`](src/components/modal/settings/PlatformAccountsPage.tsx) 扫码重登后直接覆盖清空歌单/喜欢集合且未同步原生凭据的问题。
  - 修复 [`nativePlaylistSync.ts`](src/services/nativePlaylistSync.ts) 同账号扫码重登时因 `user.id` 未变化而跳过向原生下发新票据、以及无会话时未清理原生内存凭据的问题；打通 `omni.recoverPlaybackSession('qishui')` 与账号接口遇 `28001003` 时的票据续期（`renewTicket`）链路，以及 [`FoliaNativePlugin.java`](android/app/src/main/java/io/github/huleixin/tingyu/FoliaNativePlugin.java) / [`ResolverRegistry.java`](android/app/src/main/java/io/github/huleixin/tingyu/resolver/ResolverRegistry.java) 续期后的版本与重试衔接。
  - 优化 [`useQishuiLibrary.ts`](src/hooks/useQishuiLibrary.ts) 部分同步成功保留歌单列表并新增 `failureStage` 与 `upstreamCode` 精准留痕，消除诊断报告中「`phase=failed` 但 `upstreamCode=(none)`」的排查盲区。
