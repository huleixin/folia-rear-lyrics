# 独立背屏主题发布

当前 APK 基线为 1.5.238（454），主题通信协议为 2。APK 不再包含完整主题 ZIP，APK 同步构建不再运行主题打包。`assets/theme/metadata.json` 仅包含分发描述和清单入口；实际生效版本来自系统主题的回执。

## 构建和发布兼容主题

在 Android 主工作区运行以下 PowerShell 命令。每次内容变化必须使用新的主题版本，不覆盖已经发布的同名附件。

```powershell
$env:TINGYU_THEME_VERSION='1.1.2' # 示例：下一次独立主题版本
npm run theme:rear
node tools/release-cli.mjs release-theme --file D:/tingyu/releases/theme-visual-1.1.2/tingyu-theme-1.1.2.zip --metadata D:/tingyu/releases/theme-visual-1.1.2/build-report.json
```

构建从当前生产舞台源码生成18个Web舞台、公共样式和本地字体。打包器保留已经验证的生产1.0.6主题的非Web容器/生命周期模板，再生成当前原生AOD层。该基线位于 `D:/tingyu/releases/theme-visual-1.0.6/tingyu-theme-1.0.6.zip`，需保留，不能用早期PoC代替。所有Web资源会重新构建，不复用基线中的Web舞台资源。

发布命令只允许 `private_beta`，上传到CNB独立主题Release，完整匿名下载校验后才更新清单，并匿名回读确认。资源下载直链取自实际上传回执。发布脚本不会更新APK渠道或正式主题清单。

- 资源仓库：`https://cnb.cool/tingyu-2026/releases`
- 当前内测清单：`https://cnb.cool/tingyu-2026/releases/-/git/raw/main/themes/private_beta.json`
- 历史清单：`themes/history/private_beta/<themeVersion>.json`
- 主题附件：`theme-private-beta-v<themeVersion>` Release下的版本化ZIP。

当前有效内测授权使用内测清单；非内测用户使用隔离的 `themes/stable.json`。本轮没有创建或修改正式主题清单。网络异常不关闭已经安装的主题。

## 主题与APK的边界

兼容协议的MAML、AOD、字体、资源和舞台修改可单独发布主题；改动Provider、播放数据结构、设置或原生服务时另行更新APK。清单包含最低APK版本及code；当前原生封面/动画回执新增列要求至少1.5.238（454）。只保持协议主版本相同不能跳过最低APK检查。

实际生效以回传的 `themeBuildId` 为准。下载完成只表示等待替换安装，不能推断主题已应用。缓存保留当前包和上一包，重新导出时复核大小及SHA256。首次在线下载没有旧缓存，可直接使用历史主题下载链接手动回退。

若需要回滚内测推荐版本，核对旧版ZIP、对应build-report及兼容性后，对旧版本执行同一 `release-theme` 命令；不传 `--history-only` 时会将内测清单指回旧附件。不能覆盖旧附件内容，也不改变用户已安装主题，用户仍需替换并重新应用。

APK内测发布沿用 `tingyu-release` skill和现有统一发布工具，不通过主题脚本发布APK。严禁将私有内测APK或凭据写入匿名主题资源。
