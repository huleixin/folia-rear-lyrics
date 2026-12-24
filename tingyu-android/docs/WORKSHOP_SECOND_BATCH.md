# 听屿舞台工坊第二批（手机版）

## 设计与来源
在原有四款工坊基础上新增 52Hz、锻火 IronTime、字潮 Word Tide、黑胶唱片。固定宿主 Canvas2D 实现，资源包仅为 manifest.json + stage.json；不安装上游运行时、Node 或第三方可执行模块。上游出处与审计见 third_party/workshop/hz52、iron-time、word-tide-independent、vinyl-disc。独立移动端适配，不宣称逐像素或原模块全部参数复刻。对应源码固定渲染提交 3fb769a8d600ffd678b0678b3e728db308c28e88。

| 资源 | 上游参考 | 自有资源版本 | SHA-256 |
|---|---|---|---|
| 52Hz | Folium 1.0.1，历史 AGPL-3.0 | 1.0.0 (1) | 8e1a5b46510c3cd224e991df83317d587a9a5334daa949118545f09882a9abd8 |
| IronTime | 1.0.0，MIT | 1.0.0 (1) | d9601381463c6f8773843403bcc305e0da21a86d55a90c3c471d21700d299ead |
| 字潮 | 1.5.1，AGPL-3.0；资产链未获核实，未复制 | 1.0.0 (1) | 9579a3cfe4027dbdd18f9039acde6039220bb782f1c006c25b7c7943f86d3771 |
| 黑胶唱片 | 1.8.0，MIT | 1.0.0 (1) | 82528e26ab89ebc8217b4b7e5af924944ff41cd71eba07f72de2f3e904a0e931 |

安装包最低宿主601，自有资源采用 AGPL-3.0 对应源码，MIT参考保留许可证；四包共7487B，预览为实际渲染的320×200 WebP。前后屏背景独立于歌词安全区。固定 LSP 按精确资源 hash，Shizuku 使用既有 app-owned descriptor，主题需精确1.2.29 ABI。没有实体 Xiaomi LSP/主题宿主证据，不宣称物理背屏验证。舞台导演、随机池、旧舞台和原有统一 Pro 权益保留；不新增收费权益。

## 保护内测及回滚
旧 stable 路由、状态表、资源路径及票据语义不变。新宿主目录独立 /api/stage-workshop/mobile-preview-v1，管理员 /api/admin/stage-workshop/mobile-preview-v1。仅目录元数据可公开读取；下载需要有效统一付费 Pro 及独立有效的真实内测设备 PoP，票据绑定 exact id/version/hash/两资格；撤任何资格后预签票据也拒绝。旧四款仍只查 Pro。不复用公开节点绕过鉴权。

迁移0022仅创建 workshop_mobile_preview_packages、workshop_mobile_preview_previews、workshop_mobile_preview_state，默认停用；新私有 R2 path stage-workshop/mobile-preview-v1/{id}/{version}/{sha}.zip。精确四包确认后激活；回滚 deactivate 仅撤新包，签名旧四目录仍可读，发布序列单调提升。需要回滚 Worker 时先保留撤销记录，旧生产服务可回滚至既有版本。

主题包 1.2.29 min601，受保护主题服务基于原 releaseId+APK SHA、原独立授权签名，原1.2.28正式版不改变。精确三元组来自最终不可变构建；不把新资源投影到旧主题。源码归档在内测资源服务中随实际APK绑定，绝不公开发布内测资源。

## 定向验证
独立渲染专项、旧舞台回归、新旧投影和诊断字段；实际浏览器与 Android app-owned 背屏虚拟屏；真实物理后屏、国内不同运营商和低性能真机性能未验证。发布前必须确认对应APK与源码、原签名、资源/主题哈希、两服旧stable回读以及非强制private_beta策略。

本地签名夹具：先用 buildWorkshopSecondBatch.mjs 生成外部本地数据目录；node dev/build/serveWorkshopSecondBatchFixture.mjs <该目录> 仅监听127.0.0.1:48769，使用临时公私钥与本地票据。Android instrumentation scope second-batch-v1 只允许隔离 motiontest APK，测试配置在本地目录 qa-local-driver.json，不得用于线上身份。
