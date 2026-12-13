# v1.5.253 首页崩溃与 USB 独占诊断修复

基线：1.5.253 / 469；原开发工作区保留，未改变签名、版本或任何发布渠道。代码修复完成；经用户后续授权，已交付 1.5.254 / 470 private_beta，真机验收待执行。

## 首页根因与映射证据

TY-9531f0f9、TY-eb7e4419、TY-91179c94 的正式 JS 文件相同。正式包没有归档 sourcemap，因此使用未修改的 253 源码和相同生产环境重建 hidden sourcemap，并先与归档正式 APK 内 JS 逐字节校验：

| 文件 | 与正式 APK 相同 | SHA256 |
| --- | --- | --- |
| MobileHome-CtUVKLwK.js | 是 | f80bff5d8cfe6845c6b99c66a3174ab5faf1e37cb09d29dcc59f9a0dfbd598c3 |
| react-vendor-DJvm1ZhS.js | 是 | 1e2cdeccd88ee8a1f7d413c2efe2ed826c546c5aaafb68e1d7b8404d45099260 |

`MobileHome-CtUVKLwK.js:23:70928` 映射到原始 `NativeDiscoveryHome.tsx:108` 的 `setCommittedSettings(storeSettings)`。

| React 帧 | 原生产源码位置 | 含义 |
| --- | --- | --- |
| yi / 8:28289 | react-dom-client.production.js:2630 | 检查嵌套更新次数并抛 React 185 |
| gi / 8:27814 | :2592 | enqueueConcurrentHookUpdate → getRootForUpdatedFiber |
| tc / 8:60389 | :5699 | dispatchSetStateInternal |
| ec / 8:60010 | :5665 | dispatchSetState |
| ml / 8:95159 | :9023 | 调用 effect 的 create |
| Fu / 8:118441 | :11435 | commitPassiveMountOnFiber |
| Pu / 8:118214 | :11402 | recursivelyTraversePassiveMountEffects |

这是 passive effect 中的状态更新循环；重复 Fu/Pu 是 effect 树遍历，不是空字段渲染异常。旧逻辑把延迟展示快照 `committedSettings` 推导出的音源写回实时 store。实时音源 A→B 后，第一个 effect 提交 B，第二个 effect 又用旧快照 A 覆盖实时值；下一次渲染反向覆盖，持续振荡。首页隐藏时，旧快照也会撤销用户的新选择。

最小修复：延迟展示机制保留；音源校正只读取 `useDiscoverySettingsStore.getState()`，依据最新 enabled/source 计算并仅在需要时写回。没有给整个首页加异常捕获，也没有改变推荐算法、账户、最近播放或网络策略。

生产版 React + 正式 sourcemap 中原始 effect 的软件复现：挂载后将实时音源从 all 改为 kugou，修复前抛 React 185，前八层调用链与映射吻合；修复后同一数据变化正常显示 kugou，无错误。回归测试直接挂载实际源码中的 effect 区段，覆盖 3 次重新挂载、每次 3 次设置页式隐藏/返回、实时切源及禁用音源回退。

这不是反馈用户账号或真实设备上的完整首页验收；原始反馈不含可恢复的账户/首页设置快照。推荐与最近播放等完整区块的真实页面渲染、3 次 App 冷启动和 3 次设置返回仍需真机确认。

## 崩溃诊断

原 JS 和原生持久记录已有 message，但云反馈 `schema.mjs` 的白名单删除了它。另修正 ErrorEvent.message 为空时覆盖 error.message 的问题。

现在 localStorage、原生 crashes 和云反馈 crashes 保留脱敏 `message`、新增 `name`，原 `type` 等字段不变。window-error/unhandled-rejection 事件也保留 name/message。旧上传缺少新增字段时不会补造字段，保持原请求可以通过新服务端的严格校验。

## USB 根因与行为边界

TY-bf34f39e 的旧日志无法证明实际失败步骤，本轮不猜测是描述符、占用或权限问题。源码确认独占相关记录只在独立 `UsbDiagnosticsLedger`，`CloudDiagnosticSnapshot` 原来只读取公共 DiagnosticLog，且没有独占初始化历史摘要。此次打通独立账本→反馈快照→客户端 Worker→云白名单的完整路径。

驱动增加按尝试 ID 关联的结构化记录，覆盖：

| 事件名 | 含义 |
| --- | --- |
| usb-device-enumerate / usb-device-detached | 设备发现、权限状态、断开 |
| usb-permission-request / usb-permission-result / usb-permission-state | 请求、系统结果、初始化时的现有授权状态 |
| usb-exclusive-init | 开始、成功或失败；stage/reason 标明失败位置 |
| usb-connection-open | 描述符连接、会话连接的 openDevice 返回情况 |
| usb-descriptor-read | 配置头、配置正文读取及实际返回字节数/负码；缓存命中明确标记 |
| usb-descriptor-parse / usb-descriptor-capabilities | 拓扑、UAC 版本、采样率、位深、声道与时钟能力 |
| usb-configuration-select / usb-interface-claim | 配置选择、控制/播放接口 claim 的实际 Boolean 结果 |
| usb-clock-capabilities / usb-clock-range-transfer | 时钟范围及底层 GET_RANGE 返回码 |
| usb-format-negotiate | 位深/声道格式与 alternate setting 选择 |
| usb-sample-rate-transfer / usb-sample-rate-negotiate | 底层控制传输返回码、采样率协商结果及既有宽容接受原因 |

通用字段：attemptId、stage、status、reason、vid、pid、deviceName、simulated；按步骤附加 phase、granted、cached、uacVersion、sampleRates、bitDepths、channelCounts、channels、clockId、clockType、syncTypes、interfaceId、alternateSetting、configurationIndex、configurationValue、returnCode、expectedBytes、rateHz、bitDepth、force。列表使用有界逗号分隔字符串；未知能力明确为空/unknown，缓存未保存的时钟类型写 unknown-cached，不伪造测量结果。

时钟同步类型与 Clock Source 类型分开记录；UAC1 标记 endpoint。保留现有 UAC1 允许缺失读回等兼容策略，原始负返回码只作为 observed 证据，由既有协商结果判断最终成功或失败。

横幅按真实失败步骤区分权限、连接、描述符读取/解析、配置、接口查找/申请、PCM 格式、采样率及初始化中断。Android 的 claimInterface 只返回 false，无法取得 errno，因此不会断言一定“被其他应用占用”。原笼统文案仅用于未分类失败。未调整独占失败后的系统输出回退、detach 暂停、重试、唤醒或设备接管策略。

持久摘要：`lastExclusiveInitAttempt` 加入 USB 页面诊断快照；云诊断新增可选 `usbExclusive`，含 startedAtMs、updatedAtMs、VID/PID、attemptId、status、stage、failureStage、failureReason 及已知能力。摘要独立于 120 条事件账本持久保存，断开不清除，旧尝试的迟到完成不会覆盖新尝试；后续成功的新尝试会清除旧失败信息。云事件总量仍为 500，预留最多 96 条 USB 证据。没有增加轮询或采集序列号/音频数据。

## 修改文件

- `src/library/suites/mobile/native/discovery/NativeDiscoveryHome.tsx`：切断旧展示状态到实时设置的回写。
- `src/utils/crashDiagnostics.ts`、`android/.../CrashDiagnostics.java`：崩溃 message/name。
- `src/services/feedback/{schema.mjs,client.ts,feedback.worker.mjs}`：新增字段、USB 摘要及白名单导出。
- `android/.../feedback/CloudDiagnosticSnapshot.java`：导出 USB 账本和持久摘要。
- `android/.../playback/usb/{UsbExclusiveDiagnostics.kt,UsbDiagnosticsLedger.kt,AudioOutputManager.kt}`：步骤记录、文案、摘要持久化及页面快照。
- `android/.../org/ostrichbat2k/usbdac/UsbAudioManagerImpl.kt`：初始化最终结果与失败原因回调。
- 同目录 `activation/UsbDacActivatorImpl.kt`、`discovery/UsbDeviceDiscoveryImpl.kt`、`protocol/{UsbAudioController.kt,UsbAudioDescriptorHelper.kt}`：真实底层操作的结构化观测。
- 回归测试：`test/unit/discovery/homeSettingsFeedbackLoop.test.ts`、`test/unit/utils/crashDiagnostics.test.ts`、`feedback-server/test/crash-usb-diagnostics.test.mjs`、`android/.../UsbExclusiveDiagnosticsTest.kt`。

## 验证与交付状态

- TypeScript / 主题一致性检查通过。
- 前端定向 15 项通过；覆盖首页状态、feed 快照/推荐池、crash message/name。
- USB 定向 14 项通过；真实 UAC1 初始化代码使用模拟 USB 连接，验证成功链与 claim=false；真实权限接收路径拒绝授权、描述符 -7、异常阶段、摘要滚动/重启恢复与并发迟到结果均覆盖。另保留既有 PCM/权限回归。
- 云协议及实际反馈 handler 的本地 SQLite/R2 适配器验证 14 项通过，包括新字段持久保存和旧协议兼容。
- 原始反馈、重建 map、逐字节证据、生产 React 修复前后复现与测试日志仅保存在 `D:/tingyu/private/mobilehome-usb-253/`，不提交原始用户数据。
- 后续用户授权提升版本并发布内测：1.5.254 / 470 已原签名构建并激活 private_beta（revision 155），可选更新；正式 stable / testing 策略完整回验未变，旧内测保留。
- 配套兼容协议已部署到既有反馈服务版本 ab550271-b7d1-4074-b495-de453b2349c8，未修改路由、D1 结构或发布策略；原服务版本 7eb85be1-afd3-461b-8788-8a100648abc7 可用于回退。一次明确标记的合成反馈已在线验证 message/name、USB 摘要持久保存与主备幂等一致，并关闭该合成记录。旧客户端缺少新可选字段仍兼容。
- 待硬件验收：反馈账号的完整首页及 App 冷启动/返回、实体 DAC 正常初始化、拒权、播放中拔线，以及断开后实际提交反馈时的摘要。当前仅有模拟器，无目标真机或 USB DAC；不把软件模拟结果当作真实硬件通过。


内测交付回执：`D:/tingyu/releases/1.5.254/final-verification.json`。APK SHA256 `4a7dc28a33ed6b61adb84a7af7b54677b351a65bcf6da8e4e0d39388e6591632`，62,242,898 字节，证书为原正式证书；主备完整下载和 Range 校验通过，模拟器安装启动观察 34,181ms 通过。首次 packageRelease 未给具体原因即失败，保留前端产物后仅增量重跑原生构建成功，版本未再次递增。未将软件验证改称真机验收。


## 后续正式交付（用户真机验收后）

用户已完成本轮内测的真机测试，并授权正式发布。已在不改变254功能代码的前提下交付1.5.255/471 stable，可选更新，策略revision21；中文富文本更新日志和正式公告已发布，四节点策略、主备APK完整SHA256及公告签名全部回验通过。private_beta254/470 revision155、testing及主题清单均保持不变；主题1.2.0兼容，无需重发。此前“待用户真机验收”描述仅记录当时软件验证边界，不代表后续未验收。

本轮未重复全量测试或录屏。正式回执：D:/tingyu/releases/1.5.255/final-verification.json；原始USB历史失败的具体原因仍不能从缺失日志中追溯推断，本次没有宣传已修复全部设备的USB独占兼容问题。
