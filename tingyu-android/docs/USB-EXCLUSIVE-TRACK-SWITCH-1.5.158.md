# USB 独占跨曲抖动修复报告（1.5.158）

## 版本与反馈

- 反馈 ID：`TY-4e5b78d1-f759-4605-8fae-2cf3fce69d91`
- 版本名：`1.5.158`
- `androidVersionCode`：`374`
- 发布渠道：`private_beta` 个人内测，不发布 stable
- 设备/系统/USB DAC 型号：反馈快照未携带，待补充
- 反馈视频：原临时文件已不存在，无法回看
- APK：`D:\tingyu\releases\1.5.158\Tingyu-1.5.158-374-private_beta.apk`
- APK 大小：61,337,997 字节
- APK SHA-256：`51d42f86409cd4f978a0eef749f051772dafa073f3510e95f0bf4c182a7b6a79`
- 签名证书 SHA-256：`a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d`（与 1.5.157 相同，CN=Tingyu）
- APK 包名：`io.github.huleixin.tingyu`；`versionName=1.5.158`，`versionCode=374`
- 构建：`:app:assembleRelease -x lintVitalRelease`，`BUILD SUCCESSFUL in 1m 22s`
- Release ID：`rel-private_beta-1.5.158-374`
- Policy revision：`66`，`updateEnabled=true`，`minSupportedVersionCode=374`
- 发布结果：private_beta 已批准并发布；CDN 主/备完整下载 SHA-256 校验通过，Range 校验通过；未授权 beta 状态 401；stable 仍为 `1.5.151 (367)`，未改动

## 结论先行

这次不是 AutoMix、音效或在线音源的问题，也不是单纯 UI 防抖问题。存在两个独立缺陷，并且在同一次跨曲中叠加：

1. **真实传输层缺陷**：`UsbPcmAudioSink` 在采样率/位深变化时走了 Media3 的 `flush()` 兼容路径，释放了 `UsbAudioOutput`；旧 `UsbAudioOutput.release()` 又立即调用 `releaseClaim(delayMs = 0)`，把 USB 接口交还内核。下一首必须重新 claim，和 Android USB Audio HAL 抢设备，造成 claim churn、clock relock、短暂无声，严重时初始化失败并回退。
2. **UI 状态模型缺陷**：`AudioOutputManager.rebuildSnapshot()` 把“是否已经收到第一帧 URB 统计”当成“当前是否 USB 独占”。跨曲重新 claim 的瞬间 `claimed=false`、`stats=null`，即使 `RoutingAudioSink` 已报告 `Direct`，UI 也会显示“Android 系统混音器”。这是误判，不是实际回退，但会让用户看到 Bit-Perfect 与系统混音反复跳变。

修复同时处理了第三个真实风险：`UsbPcmAudioSink.release()` 不释放 `AudioOutput`、`UsbAudioOutputProvider.release()` 空实现，旧播放器实例的原生流和 claim 可能残留并污染后续输出。

## 反馈快照能证明什么

反馈 JSON 为云端诊断事件快照（500 events / 0 crash），没有 USB 独占、claim/release、Bit-Perfect、PCM underrun 专项事件，也没有设备型号、DAC 名称和 App 版本。但时间线中可见 `audio-devices-removed` / `audio-devices-added` 在数秒内反复出现，另有 1 次 `usb-detach-pause`。这与“每首歌切换时 USB 接口被交还内核、Android USB Audio HAL 重新看到/失去设备”的 claim churn 现象一致，是真实输出链路抖动的旁证。

用户补充确认：已关闭 AutoMix 和全部音效；本地音乐与在线音乐都能复现；第一首正常；后续歌曲 Bit-Perfect 与 Android 系统混音状态反复跳变。该确认把排查范围收敛到 USB 输出生命周期和状态呈现，而不是音效链或在线源。

## 根因链路

### 1. 跨格式 `flush()` 释放 USB claim

修复前 `UsbPcmAudioSink.flush()` 无条件执行：

```java
audioOutput.release();
audioOutput = null;
```

该方法原本沿用 Media3 `DefaultAudioSink` 对 `AudioTrack` 的兼容逻辑（跨格式/seek 时销毁输出），但对 USB `AudioOutput` 的语义不同：`UsbAudioOutput.release()` 会停止 native 流、通知 streaming stopped，并调用 `releaseClaim(delayMs = 0)`。于是：

- 同格式切歌：可能不触发 format change 分支，第一首之后仍正常；
- 不同采样率/位深切歌：`handleBuffer()` 检测到格式变化后先 `flush()`，claim 立即交还内核；
- 下一首：`getAudioOutput()` 重新 claim，与 HAL 竞争；失败则 `handleBuffer()` 捕获异常、切 fallback；成功也要重新 relock，产生可闻 gap/pop；
- 暂停/恢复或 seek 跨格式边界：同样释放，因此不只“自动下一首”会中招。

### 2. UI 把“尚未收到 URB”误判为系统混音

修复前 `rebuildSnapshot()` 的核心判断是：

```kotlin
directActive = ... && claimed && stats != null && stats.urbsSubmitted > 0 && route is Direct && route.bitDepth != null
effectiveRoute = if (directActive) usb_exclusive else system_mixer
systemMixer = !directActive
```

这个模型把“严格 Bit-Perfect 证明”与“实际输出路由”绑成了一个布尔值。跨曲时 claim 短暂为 false、`pipelineStats` 尚未出现，`directActive` 必然 false，`systemMixer` 又从它反推，于是 UI 显示系统混音，尽管 `RoutingAudioSink` 仍报告 `Direct`。这不是用防抖能解决的问题，必须把两个状态拆开。

### 3. 旧输出生命周期残留

修复前：

- `UsbPcmAudioSink.release()` 只调用 `audioOutputProvider.release()`，没有 reset/flush 当前 `AudioOutput`；
- `UsbAudioOutputProvider.release()` 是空实现；
- `RoutingAudioSink.current()` / `commitDelegateSwitch()` 放弃 USB 时只 `flush()`，依赖 flush 拆 claim；
- `RoutingAudioSink.reset()` 不区分播放中/停止，也没有在真正停止时显式交还 claim。

这些路径在“播放器实例重建、输出路由切换、fatal fallback”时会留下旧 native 流或旧 claim，属于真实的跨实例污染风险。

### 4. 激活竞态中的提前交还

`UsbAudioOutput` 的 activation 完成回调在发现 `released` 时会执行 `releaseClaim(delayMs = 0)`。但 `release()` 也被普通跨曲 retirement 使用；如果切歌发生在 relock 中间，后台 activation 仍会提前把接口交还，抵消 flush 复用策略。该分支已改为不交还，由真正结束会话的 provider/release 路径负责。

## 修复内容

### `UsbPcmAudioSink.java`

- 重写 `flush()`：
  - 若待应用的输出配置与当前 `encoding/sampleRate/channelMask` 相同，且不是 `reconfigureAndFlush()` 强制重建，则调用 `audioOutput.flush()` 并**保留** `AudioOutput`；
  - 保留 `pendingConfiguration`，交给 `handleBuffer()` 应用新格式/管线；
  - 置 `startMediaTimeUsNeedsInit`、`startMediaTimeUsNeedsSync`，保证新曲起点正确；
  - 只有真正 UAC 格式变化或强制重建才 `release()` 并置空。
- 新增 `canReuseAudioOutputForPendingConfiguration()`，只比较 UAC 可见的三字段，避免上游 `Format` 元数据差异造成无谓重建。
- `reconfigureAndFlush()` 先置 `forceReleaseAudioOutputOnNextFlush = true`。
- `reset()` 强制释放 `AudioOutput`；`release()` 先 `reset()`，再显式释放 `AudioOutput` 和 `audioOutputProvider`，避免旧实例残留。

### `UsbAudioOutput.kt`

- `release()` 停止 native 流、`notifyStreamingStopped()`、`setDirectPlaybackActive(false)`，但**不再** `releaseClaim`；
- 真正交还由 `UsbAudioOutputProvider.release()` 或路由层显式放弃时执行；
- 新增 `canReuseAudioOutput(...)`，同样只比较 `encoding/sampleRate/channelMask`；
- activation 完成时发现 `released` 不再提前交还 claim。

### `UsbAudioOutputProvider.kt`

- `release()` 改为 `usbAudioManager.releaseClaim(delayMs = 0)`，只在整个 AudioSink 释放时交还接口。

### `RoutingAudioSink.kt`

- 放弃/dead USB delegate：由 `flush()` 改为 `reset()`，并显式 `releaseClaim(delayMs = 0, awaitAndroidTakeover = true, deactivateOnTimeout = true)`，保证 fallback configure 前 HAL 能看到设备；
- fatal USB 异常路径：由 `sink.flush()` 改为 `sink.reset()`，先拆除 native 流再切 fallback；
- `reset()` 记录 `wasPlaying`；播放中跨曲 reset 保留 claim，停止/释放才交还；
- `release()` 增加兜底 `releaseClaim(delayMs = 0)`，覆盖“reset 已清空 delegate 但随后 release”的路径；claim controller 在另一 deck 仍 streaming 时会拒绝抢占。

### `AudioOutputManager.kt`

- 拆出 `directRoute`、`exclusiveRouteRequested`、`usbTransportActive`、`usbTransportSwitching`；
- `directActive` 继续作为**严格 Bit-Perfect 证明**：claim + stats + 首帧 URB + exact PCM；
- `effectiveRoute` 以 `RoutingAudioSink` 的 route 为准：
  - `Direct` 且独占请求/已连接 → `usb_exclusive_dac`，即使尚未收到首帧 URB 也不显示系统混音；
  - `Switching` → “USB 独占直通 · 切换中”；
  - 只有真正 `Fallback` 才 `system_mixer` / `systemMixer = true`；
- `bitPerfectReason` 区分“已建立、等待首帧 PCM/URB 确认”“切曲等待新格式协商”“已回退系统输出”；
- 新增路由诊断去重键，route 变化时写入 `UsbDiagnosticsLedger` 的 `category="route"` 事件，字段包含 mode/claimed/exclusiveRequested/systemFallbackActive/urbsSubmitted/systemMixer/bitPerfect。后续反馈可直接判断是真实 fallback 还是 UI 状态。

## 明确区分：真实异常与 UI 误判

| 现象 | 真实传输异常 | UI 误判 | 本次处理 |
|---|---|---|---|
| 每首切歌后短暂显示系统混音，但仍从 DAC 出声 | 可能同时存在 claim 抖动 | 是，缺 URB 就把 `directActive` 当路由 | 路由与证明分离；仍保留“传输确认中”提示 |
| 切歌后实际从手机扬声器/蓝牙出声 | 是，fallback 或 claim 失败 | 不是 | flush 保留 claim；fallback 才显式交还 |
| Bit-Perfect 标志闪烁但无声音中断 | 可能只是统计未到 | 是 | 不再反推系统混音；用 route 作为路由真相 |
| 切歌后长时间无声、需暂停恢复 | 是，re-claim/relock 失败 | 不是 | 保留 claim，避免 HAL handoff；fatal 路径 reset |
| 退出播放器后下一首仍异常 | 是，旧实例残留 | 不是 | `release()` 释放 AudioOutput；provider 真正交还 |

没有通过 UI 防抖、隐藏异常或强制显示 Bit-Perfect 来掩盖问题。`bitPerfectActive` 仍然要求完整证据；`effectiveRoute` 只表达实际路由选择。

## 回归测试

### 自动化（已通过）

测试文件：`android/app/src/test/java/io/github/huleixin/tingyu/playback/usb/UsbRoutingAndMedia3RegressionTest.kt`

- `twentyTrackMixedRateRunKeepsClaimAndNeverWritesFallback`
  - 使用真实 `UsbPcmAudioSink` + `RoutingAudioSink` + 模拟 USB endpoint，连续 20 轨；
  - 前 10 轨固定 16-bit/96kHz，验证 `audioOutput.flush()` 复用、`outputFlushes > 0`；
  - 后 10 轨混合 44.1/48/96/192kHz 与 16/24-bit，验证每次 UAC 格式变化只重建 `AudioOutput`；
  - 全程断言 fallback 不接收 PCM、`claimReleases == 0`；
  - 最后 `routing.release()` 后 `providerReleases == 1`、`claimReleases == 1`。
- `directRouteWithoutLiveStatsIsNotReportedAsSystemMixer`
  - 注入模拟 USB 设备，设置 `USB_EXCLUSIVE`，报告 `Direct(24-bit/96kHz/2ch)` 但 claimed=false、stats=null；
  - 断言 `effectiveRouteId == "usb_exclusive_dac"`、`systemMixerActive == false`、`bitPerfectActive == false`、原因包含“等待首帧 PCM”；
  - 随后报告 `Fallback`，断言 `systemMixerActive == true`、`effectiveRouteId == "system_mixer"`。

运行命令：

```powershell
$env:JAVA_HOME='C:\Users\DELL\.jdks\jdk-21.0.13+9'
cd D:\tingyu\source\tingyu-settings-1.5.127\tingyu-android\android
.\gradlew.bat :app:testDebugUnitTest --tests 'io.github.huleixin.tingyu.playback.usb.*' --console=plain
```

结果：`BUILD SUCCESSFUL`，USB 包全部测试通过。

全量单元测试：`1675` 项、`0` 失败、`0` 跳过、`299` 个测试套件；在最终 `1.5.158` / `374` 代码上运行，`BUILD SUCCESSFUL in 5m 2s`。

### 20 首本地 FLAC 真机验收矩阵（待真机验收）

自动化 20 轨测试是 JVM + 模拟 USB endpoint 的**生命周期/路由回归**，不能替代真实 DAC 的解码、UAC 传输和听感。以下项目尚未在真实 USB 硬件上执行：

| 阶段 | 曲目 | 采样率/位深 | 操作 |
|---|---|---|---|
| A 同格式 | 01–10 | 44.1kHz / 16-bit FLAC | 第 1 首从头播放；手动连切 2–10；再自动连播一遍 |
| B 跨格式 | 11 | 44.1kHz / 16-bit | 从 10 手动切到 11，确认同格式复用 |
| B 跨格式 | 12 | 44.1kHz / 24-bit | 手动切歌 |
| B 跨格式 | 13 | 48kHz / 16-bit | 手动切歌 |
| B 跨格式 | 14 | 48kHz / 24-bit | 手动切歌 |
| B 跨格式 | 15 | 88.2kHz / 24-bit | 手动切歌 |
| B 跨格式 | 16 | 96kHz / 16-bit | 手动切歌 |
| B 跨格式 | 17 | 96kHz / 24-bit | 手动切歌 |
| B 跨格式 | 18 | 176.4kHz / 24-bit | 手动切歌 |
| B 跨格式 | 19 | 192kHz / 24-bit | 手动切歌 |
| B 跨格式 | 20 | 96kHz / 24-bit | 手动切歌，再自动连播回 11 |

补充路径：

1. 手动切歌：每首停留 ≥5 秒，观察 UI、听感、`interfaceClaimed`。
2. 自动切歌：关闭 AutoMix，保持顺序播放，至少完整跨 10 次格式边界。
3. 暂停恢复：在 96kHz 曲目内暂停 10 秒再恢复；在 44.1→192kHz 切歌后立即暂停再恢复。
4. 后台播放：退到桌面/锁屏，连续跨 5 次格式边界，再回前台。
5. 退出重进：停止播放并退出 App，重新打开后直接播放第 12 首，确认无旧实例残留。

每步记录：

- `UsbAudioSettingsPage` 的 `interfaceClaimed` 是否保持；
- `UsbDiagnosticsLedger` 是否出现 `category="route"`，`mode` 是否始终为 Direct/切换中，何时真正 Fallback；
- 系统日志是否仍每首出现 `audio-devices-removed/added`；
- 实际听感是否有 pop、dropout、clock relock 静音；
- 手机扬声器/蓝牙是否在未手动切换时出声。

**以上全部标记为“待真机验收”，本次未执行，不声称已通过。**

## 未改动与已知边界

- 保留 Media3 1.11.1 架构和 `UsbPcmAudioSink` fork 结构，没有重构无关播放模块。
- 未修改 AutoMix 的 warm deck 提升顺序：`NativeAudioEngine` 仍是 `incoming.player.play()` 后 `setUsbOwner`。USB 独占下 AutoMix 被抑制，通常不走该路径，列为后续独立风险；本次不为了让道该风险而影响普通播放。
- 普通播放模式（非 USB 独占）仍走原 `DefaultAudioSink`/fallback，不受 USB claim 保留策略影响。
- 真实 DAC 的 UAC 1.0/2.0 兼容性、DAC 型号差异、Android 厂商 USB Audio HAL 行为无法用模拟 endpoint 覆盖，必须真机验收。
