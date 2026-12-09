# 听屿 Android 1.5.233 (449) 内测更新说明

- **修复汽水音乐原源播放失败（`Qishui returned no player information`）与登录态一致校验**：
  - 修复 [`qishui.js`](src/nativeBridge/api/qishui.js) 调用 `/media/mget/`、`/search/`、`/feed/song-tab/`、`/media/mcheck/` 等接口时未携带已登录 `ticket-guard` 凭证、误以匿名 `client_token` 请求的鉴权不一致问题，现已与原生 [`QishuiResolver.java`](android/app/src/main/java/io/github/huleixin/tingyu/resolver/QishuiResolver.java) 一致优先使用当前登录会话鉴权，并在发起 `audio` 解析前完成会话水合。
  - 实测上游 `/media/mget/` 对未授权或部分请求省略 `player_info`（而 `/feed/song-tab/` 与 `/search/` 均完整返回 `player_info`）：在严守凭据与播放器模型不出桥的前提下，为同一账号会话补充有界内存 `player_info` 复用及精确匹配曲目 ID 的 `/search/` 兜底，使有权限曲目（含非 VIP 免费完整曲与仅试听曲目）优先通过汽水原源正常起播，不再无故触发跨平台接力或误报跳歌。
  - 修复 [`QishuiResolver.java`](android/app/src/main/java/io/github/huleixin/tingyu/resolver/QishuiResolver.java) 原生后台续播在 `video_model` 仅含加密流时过早拦截 `url_player_info` 明文兜底流的问题。
- **完善非会员高音质合法降级与细粒度错误归因**：
  - 修复全局默认无损 / 母带（`lossless` / `hires`）作用于汽水非会员账号时缺乏权限标注的问题：保留全平台合法降级通道，自动选用汽水当前曲目实际可用的最高明文音质（`high` / `standard`），并将回退原因诚实标记为 `entitlement` 或 `unsupported`。
  - 区分并打通 [`qishui.js`](src/nativeBridge/api/qishui.js)、[`qishuiTransport.ts`](src/services/onlineMusic/qishui/qishuiTransport.ts) 与 [`onlinePlaybackFailure.ts`](src/services/playbackRecovery/onlinePlaybackFailure.ts) 的错误分类：准确上报 `membership-required`、`entitlement-required`、`auth-required`、`rate-limited`、`timeout`、`invalid-response`，不再将各类原因统归为 `not-playable`；同时补充不含 Cookie、Token 或签名地址的安全诊断字段。
- **修复汽水推荐页部分歌曲封面空白问题**：
  - 针对 [`qishuiNormalize.ts`](src/services/onlineMusic/qishui/qishuiNormalize.ts) 原样请求抖音图床 `~tplv-...-image.image` 导致部分高清原图体积高达 17.5 MB（引发移动端超时、挤占磁盘缓存与大图解码失败）的问题，现统一规范化为 `~tplv-...-resize:480:480.image`（~20–35 KB）并补充 `album_link` / `base_info.album` 封面兜底。
  - 在 [`NativePageWidgets.kt`](android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativePageWidgets.kt)、[`NativeHomePage.kt`](android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeHomePage.kt) 与 [`NativeArtworkCache.kt`](android/app/src/main/java/io/github/huleixin/tingyu/chrome/NativeArtworkCache.kt) 为推荐列表行缩略图限制解码尺寸上限（`maxSizePx`）并完善图片加载超时、断线重试与磁盘缓存上限。
