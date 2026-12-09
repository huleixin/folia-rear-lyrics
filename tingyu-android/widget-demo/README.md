# 听屿歌词舞台 · 小米桌面 4×2 演示 Demo

## 最短操作

1. 安装 `tingyu-desktop-4x2-demo.apk`，打开「听屿歌词舞台 4×2」。默认是「绘光」暗金竖排和「潮汐来信」逐字循环。上方的 4×2 是应用内实时预览。
2. 在电脑用小米 Widget Studio 打开 `tingyu-desktop-4x2.mtz`，连接小米手机，尝试用手机预览推送 4×2 小部件。配套的 `tingyu-desktop-4x2-clock-preview.mtz` 使用旧版 4×2 时钟预览格式。目标澎湃 OS 的主题导入和桌面添加路径待真机确认。见[小米小部件编辑器手册](https://zhuti.designer.xiaomi.com/docs/widget-editor/userManual/index.html)和[手机预览工具](https://zhuti.designer.xiaomi.com/docs/widget-editor/tools/index.html)。
3. 回到桌面，用角落「切换舞台」循环，或回控制页点名选择。同一个选中状态也供应用内预览使用。「加载记录与异常」可查看回执，亦可手动记录当前舞台的黑屏、缺背景或加载失败。
4. 真播时点「跟随听屿」和「打开 Demo 播放器」。这个播放器用独立包名运行当前听屿代码，媒体库与登录状态独立。选择带逐字时间轴的歌曲、关闭背屏歌词、退出播放页再回桌面。依次检查逐字推进、暂停恢复、拖进度、切歌、滑走并返回桌面。内置循环是无声逐字时间轴，真播模式随播放器发声。

## 实现

- Web 舞台从主工程的 `entry.tsx` 名称、顺序和渲染入口生成，复用背屏主题的原始 render 提取器、动态模块加载器及 Pixi 生命周期。默认「绘光」用原组件的竖排镜头与香槟金调色。当前预设用固定样例歌词验证，真播按歌曲内容重新编排镜头。
- 小米桌面 MAML 的 WebView 使用实时 Web 渲染。APK 预览和主题使用同一套舞台资源及 ContentProvider 协议。控制页和桌面按钮共享选中状态，桌面离开时释放当前舞台，回到桌面重新读取播放时钟和歌词。桌面主题的 MAML 标签、WebView 合成和数据权限须在目标机型逐项确认。
- 真播读取 `RearNativeTrack`、`RearNativeLyricLines` 及听屿权威歌词仓库，播放时已缓存的封面来自现有封面仓库。真实歌曲的时间轴由播放器推进，舞台切换只更新渲染器。桌面宿主当前以歌词时钟驱动原舞台，实时频谱输入待接入。测试构建仅通过独立 Gradle 初始化脚本加入 Demo。

## 本地重建

在手机版根目录使用已安装的 Node、Python/Pillow、JDK 21 和 Android SDK。

```powershell
.\widget-demo\tools\build.ps1 -OutputDirectory D:\tingyu\releases\xiaomi-widget-4x2-demo
```
