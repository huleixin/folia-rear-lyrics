# 听屿 USB 独占与 Hi-Fi Pro 接续开发报告

日期：2026-11-24（北京时间）。结果：软件接续开发、回归、正式签名构建及 private_beta 发布完成；真实 USB DAC 与手机安装更新仍为待验收。

## 交接核实与成果保留

接管仓库为 `D:/tingyu/source/tingyu-settings-1.5.127`，分支 `feat/android-settings-catalog`。继承提交为 `a57b4ea5e9b32d9d12c5b7d97909cbf16b0f0e87`。接管时工作区干净，未发现仍在执行的旧构建。该提交实际涉及 **88 个文件、17,713 行新增**，与此前报告的“41 个文件”不一致，按实际 Git 记录审计。未执行 reset、回滚、覆盖源码或清理旧成果。

此前报告的 1.5.147（363）确已完成正式构建，并已发布 private_beta（策略修订 56），并非只有“已启动构建”。原 APK 为 60,893,081 字节，SHA-256 为 `04678b319a848c78e30619831f6e14ff32ada27b58db40264aac56aeb6b378ab`，正式证书及四种 ABI 已核实，主备受保护下载完整回验通过。原 APK、元数据及候选记录保存在 `D:/tingyu/private/usb-hifi-handoff-20261124/`；原构建日志 `D:/tingyu/private/settings-apk-final.log` 保留。标准构建脚本把旧前端产物移入仓库 `.trash-old` 留存，未删除。

由于 363 已发布，本次按现有规则只递增一次至 **1.5.148（364）**。运行源码、版本元数据、回归测试和内测说明提交为 `e179743889756d48e2032931ef01928f341a0c6b`，共 16 个文件；后续报告提交只增加交接文档，不改变 APK 对应源码。

## 审计结论与新增修复

| 范围 | 已继承成果 | 本次补齐与结论 |
| --- | --- | --- |
| USB 驱动 | libusbdac v0.3.0，UAC1/2/3 解析、USB 权限、接口占用、等时 URB、反馈时钟、JNI、描述符缓存 | 复用原驱动；修正偏好及会话门控。真实 ioctl/设备兼容性待验收。 |
| Media3 | AudioOutputProvider 与 RoutingAudioSink 已接入 | 核对固定 Media3 1.11.1 源码后发现：float 开关会把 24/32-bit 转为 float 并绕过自定义处理器，关闭 float 又会默认降到 16-bit；原独立处理器测试未覆盖这个接线问题。复用上游 DefaultAudioSink 缓冲与生命周期，增加仅用于 USB 的 UsbPcmAudioSink，保持原位深且运行宿主处理器。 |
| Bit-Perfect | EQ 旁路、只读频谱、16/24/32-bit 处理与模拟 URB 测试 | 去除 USB sink 隐式位深转换、启动软件音量渐变、Sonic 和静音跳过，固定原速原调；实际 Media3 首帧及低位随机样本逐字节验证通过。DAC 初始静音、音量安全上限仍保留。 |
| DSP 联动 | 原生 EQ 与 ReplayGain、增强输出模式 | 24/32-bit 增强处理实际改变样本并保留容器位宽；直通保留样本。系统回退在第一份 PCM 前同步恢复处理器；兼容 WebView 解码时退出原生 USB 会话，返回原生通道后恢复门控。 |
| 播放器所有权 | 原生双 deck、预热、自动混音与已有输出回调 | 在既有 deck 提升边界移交唯一 USB 所有权；预热 deck 不争抢接口，提升后可接入 USB，降级后退出。沿用现有单轨/混音抑制策略。 |
| 异常与热插拔 | 驱动故障上报、回退与插拔选项 | 在首个回退样本前执行暂停策略；USB 写入异常不消费待重试输入。按设备身份识别部分拔出，不依赖总数；自动切换只响应新授权，状态/统计更新不会重新武装失效会话。延迟曲目切换在缓冲排空后重新解析目标，防止使用已拔出或失权的旧 sink。 |
| 用户偏好 | 自动采样率、硬件音量选项与原生设置 | 开关真正传入驱动；关闭自动匹配时只接受已确认的当前时钟，其他格式走回退策略；关闭硬件音量时阻止手动/系统音量写入。 |
| Hi-Fi Pro | 独立权益、卡密、永久/试用/组合卡与后台管理 | 增加权益变更观察和本地到期定时检查，到期/撤销停止独占，清除缓存 sink；音效 Pro 与 AI 额度未被覆盖。不会通过播放恢复绕过权益检查。 |
| 原生 UI | Compose USB 设置页、USB 状态、诊断、Pro 页面 | 明确区分“接口已占用·待播放”“独占传输·待核验直通”与 DSP；未知格式及同步类型显示未确认。系统 USB 直连/offload 支持不再被误认成 Android Bit-Perfect 成功，实际格式由系统决定。 |
| 管理后台 | Hi-Fi 卡型、0 AI 卡密、独立配置和账户授予/撤销 | 主备 HTML 与运行脚本返回 200，含永久/试用卡及独立配置。后台按 cardType 在服务端推导 entitlement_scope，无需新增第二套卡密实现；本轮未生成生产卡密或修改用户权益。 |

USB sink 的 2,138 行实现主要是固定版本 Media3 原文件的复用，不是新写播放器。Apache 版权保留；来源、原文件 SHA 与有限修改说明见 `third_party/media3/PROVENANCE.md`。系统播放仍使用原版 DefaultAudioSink。既有 USB GPL 来源记录保留。

未修改歌词舞台、底部导航动画、播放器总体架构或现有 Sound Pro 商业权益；未增加杜比/空间音频功能，未开启正式付费销售。

## D1 与 Worker 实际状态

- 远端 D1 `tingyu-feedback-db`（DB）存在 `0014_hifi_pro_entitlements.sql` 迁移记录；只读查询返回 `changed_db=false`、`rows_written=0`，本轮未重复迁移。
- 账户表 Hi-Fi 独立字段及卡密 entitlement_scope 已存在。继承配置为 `hifi_pro_enabled=true`、`usb_exclusive_default_enabled=false`，本轮未修改配置。
- Worker `tingyu-feedback-api` 实际运行版本 `65e040d4-e3ac-4bfc-a114-b3ae50b62eb9`，100% 流量，部署时间 2026-11-24 17:37:01（北京时间）。接管前后版本一致；本轮无需再部署，未批量写 secrets。
- 主域 `https://feedback.20262000.xyz`、备用 `https://tingyu-feedback-api.2473297053.workers.dev` 的管理页面、Hi-Fi 运行脚本、内测策略和下载分别核验。

## 测试与验证

| 检查 | 最终结果 | 验证边界 |
| --- | --- | --- |
| Android 播放器、时钟、队列/背屏接力、权益、更新回归 | **537 通过，0 失败、0 错误、0 跳过** | JVM / Robolectric，无手机安装。 |
| USB 专项（包含于 537） | 原有 9 项 + 新增 13 项全部通过 | 模拟设备、输出和 native bridge；不等于真实 DAC。 |
| PCM EQ / 频谱（包含于 537） | 7 + 2 项通过 | 样本、DSP 与只读频谱处理。 |
| 前端播放器/音效/权益/更新 | **105 项，15 个测试文件通过** | 既有前端功能回归。 |
| 服务端 Pro、限免、更新与渠道隔离 | **49 项通过** | 本地测试数据库与接口模拟，无生产卡密操作。 |
| Android UI 页面归属 | **18 项通过** | Compose 页面门控与归属，非实机截图。 |
| 类型检查及差异检查 | typecheck、git diff --check 通过 | 无 TS 功能改动。 |
| Release | CLI 全流程构建与 release lint 通过 | 继承工具链的非阻断弃用/大 chunk 警告仍存在。 |

专项覆盖：UAC1/2/3 描述符、反馈异常、模拟拔出/URB 异常；44.1kHz/16-bit、96kHz/24-bit、192kHz/32-bit 模拟 URB 载荷一致性；真实 Media3 configure/write 首帧及随机低位一致性；24/32-bit DSP；原速/原调/不跳静音；暂停回退不泄漏第一份样本；失权、到期和兼容解码；预热/提升/降级；手动/提示/自动插入、拒绝授权、部分拔出、统计更新不重启；延迟切换目标失效；采样率和音量开关。

中间测试编译问题均已修正后重新运行；最终采用第二轮完整 Android 结果。原日志保留，不把失败的中间轮次冒充通过。16KB 检查按 Android 64 位要求核验：arm64-v8a/x86_64 原生库 PT_LOAD 对齐全部为 16KB，32 位 USB 库为 4KB；APK zipalign 检查通过。

## 最终 APK 与内测发布

| 项目 | 实测值 |
| --- | --- |
| 包名 | `io.github.huleixin.tingyu` |
| 版本 | **1.5.148 / 364** |
| APK | `D:/tingyu/releases/1.5.148/private-beta/tingyu-1.5.148-364-private-beta.apk` |
| 字节数 | **60,893,197** |
| SHA-256 | `46af86a9059480502d031eeeed209e22eaa81c77d9731c2547496a57a05b00f2` |
| 正式证书 SHA-256 | `a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d` |
| USB 原生库 ABI | arm64-v8a、armeabi-v7a、x86、x86_64 |
| 发布 ID | `rel-private_beta-1.5.148-364` |
| 渠道 / 策略 | **private_beta / revision 57 / updateEnabled=true** |
| 最低支持版本 | **364**，沿用当前内测强制更新规则；363 客户端计算为 force_update，364 为 up_to_date。 |

构建前源码已提交且工作区干净；构建后仍无源码差异。APK DEX 包含新增 UsbPcmAudioSink、RoutingAudioSink、AudioOutputManager 及权益/回退门控方法，版本、构建日志、候选 gitCommit 与同一源码提交对应。原包名及正式 Release 签名沿用并通过 apksigner 复验，未换签名。

标准 `release-private-beta` 流程完成准备、受保护 R2 上传、双节点完整下载及 SHA、Range、审核摘要绑定、发布及线上回验。主备分别完整返回 **60,893,197 字节**且 SHA 相同，首字节 Range 返回 206 并匹配 Content-Range。双节点签名策略均验证通过；未授权策略和下载均返回 401。下载票据只在内存使用，报告不包含凭据。

| 其他渠道 | 接管前 | 发布后 |
| --- | --- | --- |
| stable | 1.5.134 / 350，revision 11 | 相同；最低支持 350、启用状态相同。 |
| testing | 1.5.84 / 300，revision 10 | 相同；最低支持 300、启用状态相同。 |

未向 stable/testing 发布，未同步公开 CNB/GitHub 资产或静态清单。应用内更新已完成协议验签、版本裁决及授权下载链路验证；未进行真实手机点击更新、PackageInstaller 覆盖安装或启动播放验收。

## 尚未验证的硬件能力

没有真实 USB DAC，ADB 也未发现连接设备。以下能力明确保持待验收，不能据软件通过认定成功：

1. 实际 USB 授权弹窗、接口独占、内核驱动分离/接回、UAC1/2/3 设备兼容性。
2. 真实采样率锁定、异步反馈稳定性、设备端位深/声道格式、硬件音量/静音控制。
3. 物理热插拔、手机 OTG 供电、USB 断连、熄屏/后台长时间稳定播放、不同 Android/OEM 音频策略。
4. DAC 接收端真实样本一致性及模拟输出质量；软件字节一致不证明模拟信号无损。隐式反馈及不匹配格式不宣称直通成功。
5. 手机原版覆盖安装、本机内测授权获取策略、应用内更新按钮/安装页面以及更新后实际播放。

## 证据与复查入口

完整证据目录：`D:/tingyu/private/usb-hifi-handoff-20261124/`。

- `android-final-regression-2.log`、`android-final-test-summary.json`、`android-final-test-results/`：最终 537 项 Android 结果。
- `frontend-regression.log`、`server-regression.log`、`android-ownership-final-2.log`、`typecheck.log`：其他回归。
- `remote-migration-confirmed.json`、`remote-schema.json`、`worker-deployments-final.json`、`remote-admin-runtime-readonly.json`：远端只读审计。
- `final-release-build.log`、`final-output-metadata.json`、`final-apk-signature.log`、`final-native-apk-inspection.json`：正式构建/签名/ABI。
- `final-private-beta-release.log`、`final-candidate-private_beta.json`、`final-download-verification.json`、`final-live-policy-verification.json`、`policies-before.json`、`policies-after.json`：私有发布、双节点与渠道隔离。
- `inherited-1.5.147-363.apk` 与继承验证记录：原成果留存。临时工具路径错误的日志也保留；它们没有触发远端写入。

内测更新说明：`docs/releases/1.5.148-private-beta.md`。此报告所称“完成”仅指本次可执行的软件开发及内测交付；硬件项目按上述清单继续验收。
