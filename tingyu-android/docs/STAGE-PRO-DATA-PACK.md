# 舞台 Pro · 数据包 v1

仅听屿 Android 私有内测。下载与本地读取由宿主权益拦截，不改变购买状态、账号及授权恢复。普通用户或未主动点下载的用户不取数据文件。安装后关闭智能模式/删除文件都不删除权益。

- 资源：`stage-pro-resources/rules-v1.json`，只含正整数 `revision` 和舞台 ID → 标签数组 `styles`。APK 不内嵌这个数据文件。APK 不加载扩展脚本、不运行 Node.js，不把这份 JSON 当 HTML、JS、着色器或模块解释。
- 清单：固定 CNB `stage-pro/private_beta/v1/manifest.json`，接受 Android 包名、独立数据用途标识及 private_beta 范围；签名与 SHA‑256、精确长度、宿主版本范围及 schema 都必须通过。包版本与宿主版本独立。
- 文件：CNB 专用 prerelease `stage-pro-private-beta-v<revision>`，名字携带精确版本与哈希。仅允许一次跳转到 CNB 的 HTTPS 资产域，严格校验 206 Content-Range，再验证完整文件；服务器不支持 Range 且返回 200 时从零重取，不拼接。此次规则是无隐私数据，CNB 文件本身不是保密数据；权益校验由 app 执行。
- 存储：app 的 no-backup 私有目录；资源失败或取消时不会覆盖当前版本。安装暂存文件刷新到磁盘后同目录原子替换。保留被接受过的最高资源版本及哈希供重装包时校验（卸载 App 会清除本地元数据）。全新安装无本地历史，不声称能预知从未见过的新版本。
- 只通过版本化严格白名单 schema 扩展。将来新增预设、图片或模型需独立定义集成范围、文件名、格式、数量、解码体积限额以及宿主适配测试。本版拒绝任何额外字段，无虚假的精调入口。
- 运营签名只有专用 Windows 当前用户 CNG P-256 非导出密钥；源码和 APK 只含 SPKI 公钥，这把钥匙不签 Android APK，也不是更新策略签名钥匙。失去此 Windows 用户密钥需先安排新宿主版本的公钥轮换；不会通过重新 Provision 同名但不匹配的公钥发布。生产长期运营前应明确灾难恢复/轮换所有者与流程。
- 工具使用已有 Git/CNB 发布组件，开发工具 Node.js 仅用于构建机，不是 app 依赖。先运行 `node tools/stage-pro-pack.mjs prepare stage-pro-resources/rules-v1.json <本地输出目录> <MIN_HOST_CODE> <MAX_HOST_CODE>`。经发布人审阅后运行 `node tools/stage-pro-pack.mjs publish <本地输出目录> --confirm-private-beta-data-only`；先回验资产完整下载及 206，再更新数据清单并回验。工具不修改任何应用、主题包和正式渠道发布指针。

