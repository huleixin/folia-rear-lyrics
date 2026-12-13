# 听屿 Android 播放器入口与平板布局验收 · 2026-11-24

## 范围与继承成果

本轮接续现有工作区，没有重建播放器。USB / Hi-Fi Pro 软件修复与 1.5.148（364）private_beta 发布已完成，详见 [USB 专项报告](USB-HIFI-PRO-CONTINUATION-20261124.md)。D1 0014 与 Worker 已核实，本轮未重复迁移或部署，未改用户权益、原音效 Pro、播放内核、歌词舞台渲染或底部导航动画。

源码提交 49466d24 完成 UI 调整与版本升级；25c12262 修复窗口切换残影；c28eb181 修复短竖屏窗口歌曲信息与进度条重叠。最终正式 APK 基于 c28eb181 重新构建，后续报告提交只含文档。已有成果与旧构建均保留，前两次 1.5.149 构建留作私有未发布样本。

## 歌词舞台入口修复前后

修复前：沉浸入口使用 Column，图标在上、文案在下。修复后：统一 Row，星光图标左、文字右，verticalAlignment = Alignment.CenterVertically，6dp 间距，单行不换行；手机、平板、经典歌词页右上及设置常用舞台卡片统一。

沉浸入口 112×50dp（紧凑宽度 108dp），图标 28dp，文案 14sp / 紧凑 13sp；经典入口 112×48dp；设置卡片至少 88dp 高。底部中间功能层级和热区保留，沿用沉浸弹簧按压/触觉与经典无 ripple 点击反馈，没有胶囊、第二行说明或新增动画。

Compose LyricStageIcon.kt 与 React LyricStageIcon.tsx 严格复用用户两条 SVG 路径、64 viewport、stroke 3/2.5、圆端点、无填充及动态颜色。Android 绘制仍由 Compose 负责；React 共用图标服务于既有入口及语义源，没有重复 WebView 播放器。

## 其他布局与入口调整

| 区域 | 最终行为 |
| --- | --- |
| 经典封面 | 删除歌曲信息右侧重复音质按钮；FLAC/MP3/Hi-Res 标签、音质详情/切换及底部听屿音效保留，USB 与 Hi-Fi Pro 仍可从既有音效及设置音频输出入口访问。 |
| 平板沉浸封面 | 约 42:58 双栏，左大封面、右歌曲信息/进度/音量/播放控件与三个按钮；右侧最大 520dp，封面按宽高预算适配、上限 560dp。 |
| 平板沉浸歌词 | 保留左封面控件、右歌词；封面与信息间隔缩至 14dp，歌词字号倍率 1.10，改善非当前行透明度/模糊与浅封面对比。逐字高亮、同步、平滑滚动、460ms 转场保留。 |
| 设置双栏 | 保留原侧栏，常驻目录 280–320dp，详情最大 760dp；分类直接切换、克制选中反馈，搜索词与三级返回保留，全屏编辑器例外，窄窗口单栏。 |
| 窗口切换 | 实际截图发现详情文档只画右侧底色，目录/侧栏留白透明而留下旧画面；已补齐整个双栏不透明背景与裁剪。 |
| 短竖屏播放器 | 480×800 截图发现信息层重复预留封面尺寸，压缩了控制条留白，标题落入进度区域；移除重复占位，歌曲信息固定在控制区上方，封面仍由原共享组件绘制，转场不改。 |
| 高级诊断 | 默认收起严格原生隔离、10秒测试音、日志导出及内部图形诊断。引擎说明、系统原生/兼容、当前引擎、停止并应用直接显示；strict 开启提示位于折叠外，折叠不改值。 |
| 底部/菜单 | 设置内容纳入宿主安全留白，音质末项在悬浮播放器上方完整可见；经典菜单保留按钮锚定，悬浮播放器设计未改。 |

## 测试与实际应用回归

| 检查 | 结果 |
| --- | --- |
| 类型与归属 | TypeScript、Android UI 页面归属、git diff --check 通过。 |
| 设置/协议 | 33 文件、306 项通过，覆盖设置目录/引擎/语义控件/页面归属。 |
| 追加播放器回归 | 15 文件、70 项通过，覆盖播放/停止屏障/音效 Pro/音质/歌词时序；与前组有重叠，不累计成 376 个独立测试。 |
| Android 完整回归 | 第二轮完整 1,636 项通过，无 failure/error/skipped，包含模拟 USB、PCM、异常、热插拔与权益回归。 |
| 最后小修改 | 经典点击反馈、目录背景、短竖屏占位三次修改后分别再跑 PadPagesTest，均 4 项通过并完成 Debug 构建；最后 XML 为 final-narrow-PadPagesTest.xml，全套日志另存。最终页面归属检查再跑 18 项通过。 |
| Release | 最终标准 release-cli 构建与 lint、验签、16KB zipalign 通过。继承工具链非阻断弃用/大 chunk 提示保留。 |

模拟器应用回归完成 strict 展开/开启/折叠提示/关闭，strict 已恢复 false；继承的 364 Debug 实际音频诊断记录显示，10秒测试音由 Media3 1.11.1 解码为 audio/raw、22050Hz 单声道，进度至 10.032 秒并自然 ended，暂停/seek 状态检查通过。系统原生/兼容切换并应用分别得到实际 media3/compatible；apply 后回推荐页是既有行为。日志导出打开 Android 分享面板，未发送给任何人。这些音频记录与本轮 365 布局样本截图分别保留。

最终 365 正式签名包已用 adb install -r 覆盖安装成功，Android 包管理器确认 versionCode=365 / versionName=1.5.149，实际设置页默认折叠和经典播放器横向入口截图正常。此模拟器未获邀请码授权，Release 内部测试音调用被现有门控拒绝，返回 Not a playback test build，未绕过授权或修改权益。该尝试保留为 unauthorized-attempt-*，不能计为 365 原生解码成功；365 软件播放回归依据上述 Android/前端测试，真实受邀手机仍需实际播放与 OTA 验收。

设置搜索 USB 打开真实原生输出页，返回保留查询词，再切分类正常；无 DAC 显示系统输出、非 Bit-Perfect、Hi-Fi 未激活，未修改权益。音质页末项与悬浮播放器留白正常。推荐、资料库、搜索、设置实际页面覆盖经典/冰川、浅色/深色。

## 截图与证据边界

证据目录：D:/tingyu/private/tablet-ui-acceptance-20261124；完整构建/测试日志为 D:/tingyu/private/tablet-ui-*.log。

播放器截图通过仅 Debug 的 PlayerLayoutPreviewActivity 调用真实 Compose 组件，使用固定封面/歌词/播放状态样本，只证明布局、颜色、点击与转场。真实内置音频另有 native-tone-diagnostics.json、native-tone-transport.json、engine-switch-checks.json。最终 Release 的 DEX 与 manifest 均不含预览 Activity。

| 场景 | 截图文件 |
| --- | --- |
| 手机沉浸 | phone-immersive-cover-dark-row-final.png、phone-immersive-cover-light-row.png、phone-immersive-lyrics-light-row.png |
| 平板沉浸横屏 | tablet-immersive-cover-dark-row.png、tablet-immersive-lyrics-light-row-final.png |
| 经典横向入口 | phone-classic-lyrics-dark-row-final.png、tablet-classic-lyrics-light-row-final.png |
| 竖屏/分屏/短横屏/窄窗 | tablet-portrait-immersive-cover-row-final.png、split-700-immersive-lyrics-row-final.png、short-landscape-immersive-cover-row-final.png、narrow-480-immersive-cover-row-final.png |
| 设置窗口变化 | tablet-portrait-settings-final.png、split-700-settings-final.png、narrow-480-settings-final.png、tablet-restored-settings-final.png；修复前副本带 -pre-resize-fix 后缀。 |
| 真实诊断与 USB | tablet-settings-strict-collapsed-final.png、tablet-native-test-tone-playing.png、tablet-engine-log-export-final.png、tablet-quality-bottom.png、tablet-usb-hifi-no-device.png |
| 最终 Release 页面 | release-365-engine-collapsed.png、release-365-player-cover.png；release-365-installed-package.txt 记录模拟器覆盖安装版本，native-tone-365-gate.json 记录未授权测试音拒绝。 |

模拟器 Android 35 x86_64，160dpi，通过窗口尺寸覆盖 393×852、480×800、700×800、800×1280、960×540、1280×800。no-audio 环境只报告解码/状态/画面，不报告听感。SwiftShader / swangle 模式转屏曾退出，原日志保留，不作为通过证据；改用 host GPU 后已完成对应场景复拍。短竖屏修复后追加复拍 480×800、393×852、800×1280，歌曲信息与进度条无重叠，底部横向入口正常。旧坏图保留为 narrow-480-immersive-cover-pre-narrow-fix.png。设置窗口切换截图也已复查无残影。

## 最终 APK 与内测发布

APK：D:/tingyu/releases/1.5.149/private-beta/tingyu-1.5.149-365-private-beta.apk。

| 项目 | 核验值 |
| --- | --- |
| 包名/版本 | io.github.huleixin.tingyu / 1.5.149（365） |
| 字节数 | 60,894,795 |
| SHA-256 | 171c06cc087b66eb9528385846d76c1b766b35d987e81412fdf62e81da1f17db |
| 正式证书 SHA-256 | a36ef2a5324b55d1b8469bd83b081f43ec9c9ce563f0e6cf67567f8ece02249d |
| libusbnative.so | arm64-v8a、armeabi-v7a、x86、x86_64 |
| 发布状态 | private_beta 已发布并启用，revision 58；rel-private_beta-1.5.149-365。 |
| 构建源码 | c28eb18123db49703b687dda3903b8447741fa14；候选记录短 SHA 为 c28eb181。 |
| 安装验证 | 最终正式包同签名模拟器覆盖安装成功；真实手机未安装验收。 |

标准 release-private-beta 流程已完成准备、私有 R2 上传、主备完整下载校验、审核、激活与线上回验。两节点均返回 200、60,894,795 字节，完整 SHA-256 与上述最终 APK 一致，首字节 Range 为 206 且 Content-Range 正确。采用已有有效的开发者内测设备回验下载，未新建或修改授权。

主域 feedback.20262000.xyz 与备用 tingyu-feedback-api.2473297053.workers.dev 签名策略均通过共享客户端更新协议验签：private_beta / 1.5.149（365）/ revision 58 / 最低支持 365。364 客户端裁决为 force_update，365 为 none（已是最新版）；未授权策略与下载均返回 401。stable 保持 1.5.134（350）revision 11，testing 保持 1.5.84（300）revision 10，前后版本、最低支持与启用状态均一致；CLI 另有完整公开清单不变断言。

最终证据：final-apk-inspection.json、final-narrow-apk-signature.log、final-narrow-zipalign.log、final-private-beta-release.log、final-candidate-private_beta.json、final-download-verification.json、final-live-policy-verification.json、release-status-final-prepublish.json、release-status-postpublish.json。下载票据仅在内存使用，报告不包含凭据；源码、旧 APK 和失败过程记录均保留。

## 尚需实机验收

没有真实 USB DAC。实际授权、驱动独占/接回、OTG 供电、UAC 设备兼容、采样率/反馈时钟、物理热插拔、设备接收 PCM 与听感仍待硬件验收。模拟字节一致性与无设备 UI 不等于真实独占成功。

真实手机/OEM WebView 合成、后台长时播放、用户邀请授权及完整应用内 OTA 安装仍需实机验证。不会把共享更新协议验签/版本裁决冒充真实手机升级成功。未发布 stable，未向旧 testing 分发内测、未同步公开下载资产/静态清单、未开启付费销售。

