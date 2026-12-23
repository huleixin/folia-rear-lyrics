# 舞台 Pro 第二阶段 · 来源与验证口径

仅适用听屿 Android（手机版）。不引入 Folium 运行时、Node.js、Rust 舞台和新第三方素材。正式版、Drive、购买入口、价格以及上一轮测试卡授权策略不属于本轮变更。

## 上游参考

- [Folia #1525](https://github.com/chthollyphile/folia-major/pull/1525) 的只读缓存分析（拍点、鼓点、人声包络）与实时音频（能量、频段、频谱）是两条不同链路。前者查询不到数据时不会生成分析，不能把缓存缺失当成静音或给歌曲虚构 BPM。这里仅参考按需读取的行为，不复制 Folium 代码。
- [Folia #1527](https://github.com/chthollyphile/folia-major/pull/1527) 为 Folium 2.5 的发布整合；不要求分发该模组系统。Folia 自身许可证见[上游仓库](https://github.com/chthollyphile/folia-major/blob/main/LICENSE)。第一阶段采用过的行为参考和对应提交见 [阶段一来源记录](STAGE-PRO-PHASE-1-SOURCES.md)。
- [Folia #1359 的独立模型许可](https://github.com/chthollyphile/folia-major/blob/main/build/strokesModels.LICENSE.md) 标明两份真实笔画权重采用 CC BY-NC-ND 4.0，Folia 专属分发授权不延伸至听屿。本轮不引入该代码路径、模型或相关模型素材。

## 数据包基线

现行 CNB 私测规则包为独立 revision 1，841 字节，支持宿主 versionCode 569–599。实测远端完整下载 HTTP 200、断点区间 HTTP 206；文件 SHA-256 与签名清单记载一致。数据是合法舞台 ID 与少量风格标签，不包含脚本、图片或音频。界面若以更大的数字显示本地实际占用，应区分清单/文件占用与数据下载字节，不能人为填充。这里的网络检查来自开发机，不代替运营商或小米真机验收。

## 验证边界

- 区分算法、桥接和生命周期模拟测试，系统实际渲染测试，及小米物理背屏；三者不能相互替代。
- AOD、实际锁屏后背屏换歌、长时播放功耗、温度、帧率与系统相机让行均在可用真机复验。未验证项不能写成已通过。
- 只有已签名候选通过覆盖安装、启动和定向回归，并确认功能不是静态占位，才进入 private_beta 发布和两节点校验。不向 stable 或 testing 发布。
