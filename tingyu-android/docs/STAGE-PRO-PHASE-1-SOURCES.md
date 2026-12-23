# 舞台 Pro 第一期：上游行为参考

不运行或引入 Folium 模组，不复制其源码、配置表或素材，不引入 Node.js 或远程代码执行。

| 参考及审查提交 | 许可证与实际行为 | 参考范围 |
| --- | --- | --- |
| [AI 歌词动画导演 1.4.1](https://github.com/duoduo1232/lyric-ai-director/tree/8f7d659a684ba20dedf774f2eb7d6238da79e066) | MIT；客户端限制可用候选并存储单曲决策，主进程调用可配置 AI 接口 | 本地单曲记忆及下一首准备；不接 AI、不传歌词、不处理凭据 |
| [BPM 歌词样式导演 1.0.0](https://github.com/LingShiQwQ/folia-bpm-style-director/tree/0620874b93087ccfb8e96392b6796c4620e119bc) | 根目录及包内均为 MIT；使用 BPM/置信度规则、检测参数及手动接管 | 优先使用已经可用的宿主数据，不解码整首，不后台分析 |
| [随机池＋ 1.1.2](https://github.com/hy123-2/random-pool-plus/tree/038f5732c4648b5bfafe4c86519ab8f77f694bcd) | MIT；根据已注册样式和近期历史使用洗牌袋 | 智能候选有限去重；现有免费随机不变 |
| [K3Panel 商籁深度精调 1.0.1](https://github.com/chthollyphile/folium-compound/tree/7ece454694fd0a0e432bca0909918e058865652e/mods/official/k3panel) | 倍率默认值 1 保留原效果；该模组及仓库未找到对应许可证 | 仅参考参数可声明和受宿主约束的概念，不拷贝代码/素材，不加未实现入口 |

登记及发行状态参考 [Folium 模组市场](https://folium-compound.cielaniska.top/)。签名状态不等于版权授权。
