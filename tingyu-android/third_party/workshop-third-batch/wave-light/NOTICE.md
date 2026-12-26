# 动感波光 — 听屿固定源码适配

上游：https://github.com/Zhangyx0824/folia-mod-wave-light

固定提交：`eb950c3530694533ff63acfc9d17565d2a11a858`，上游版本 1.6.0。市场源码快照固定于 `f7869d2d1f790b81d83c848f9900d753267a6638`。上游许可：MIT；原始许可证随本目录保存。

`original/` 保留审查的上游源码；手机版静态适配位于 `src/components/visualizer/workshop/thirdBatch/upstream/wave-light`，构建入口 `dev/build/buildWorkshopThirdBatchEngines.mjs`。每次挂载创建独立闭包，歌词时钟、字体、音频、封面和资源释放由宿主提供。远程工坊包只含有限参数和固定 renderer 名称，不含代码或资源 URL。未复制上游演示音频、歌词、预览图片或字体。外部头像文件与任意 URL 不进入参数协议。
