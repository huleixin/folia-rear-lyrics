# libusbdac (Android USB Audio Class Driver) 移植来源与变更说明

1. **上游仓库**：https://github.com/ostrichbat2k/libusbdac
2. **固定版本与提交**：`v0.3.0`（commit `2c1adebf8e7baa3760ebbfa6d3d449bfad1b1187`）
3. **开源许可证**：GNU General Public License v3.0 (`GPL-3.0`)，与听屿整体 `AGPL-3.0` 许可证第 13 条完全兼容。完整许可证正文见同目录 [LICENSE](LICENSE) 及应用内「设置 → 关于听屿 → 第三方开源许可证」。
4. **备选与技术参考审计记录**：
   - `Ma145/decent-player`（`GPL-3.0`，commit `ee0431fb0dd3823c584e90fc3e419823c95b7182`）：内置 `libusbdac v0.3.0`，其 Media3 `AudioOutputProvider` 与硬件音量桥接方式作为本次集成的架构参考，未混入第二套 USB 驱动。
   - `minervarr/audio_engine`（`Apache-2.0`，commit `0808b4986d6903f4cb540df418d9b8f3923eb08f`）：纯 C++20 跨平台引擎，无 Android Java/Kotlin `UsbDeviceConnection` 与 Media3 桥接层，仅作环形缓冲与重采样设计参考。

## 听屿集成路径与适配修改

| 听屿路径 | 上游对应路径 | 适配与改动说明 |
| --- | --- | --- |
| `android/app/src/main/java/org/ostrichbat2k/usbdac/**` | `usbdac/src/main/java/org/ostrichbat2k/usbdac/**` | 保留原包名、版权声明与全部 UAC 1.0/2.0/3.0 描述符解析、异步反馈时钟、URB 调度与 Media3 `UsbAudioOutputProvider` 实现。 |
| `android/app/src/main/cpp/usb_native.cpp`、`CMakeLists.txt` | `usbdac/src/main/cpp/usb_native.cpp`、`CMakeLists.txt` | 原样集成 Linux `usbdevfs` 等时传输（Isochronous URB Submit/Reap）JNI 实现，由 Android NDK 28 + CMake 3.22.1 编译为 `libusbnative.so`。 |
| `org/ostrichbat2k/usbdac/diagnostics/UsbLog.kt` | 新增轻量日志适配层 | 将上游 `timber.log.Timber` 映射至 `android.util.Log`，避免引入额外日志依赖。 |
| `org/ostrichbat2k/usbdac/activation/UsbDacDescriptorCacheImpl.kt` | 上游 Room 缓存实现 | 替换为基于 `SharedPreferences` + `org.json` 的轻量描述符缓存实现，免除 Room KSP 编译耦合。 |
| `org/ostrichbat2k/usbdac/streaming/UsbNative.kt`、`UsbNativeBridge.kt` | 上游 JNI 桥接层 | 增加 JVM 单元测试安全加载保护与 `UsbNativeBridgeImpl.overrideDelegate` 测试注入点，支持无实体硬件时的模拟 USB 传输与故障注入验证。 |
| `org/ostrichbat2k/usbdac/UsbAudioManagerImpl.kt` | 上游 `UsbAudioManagerImpl.kt` | 扩展 `buildAudioSink(audioProcessors)` 以支持挂载听屿 `PcmEqualizerProcessor`（Bit-Perfect 直通或 24/32-bit DSP 增强）与只读 `PlaybackSpectrumProcessor`；修正无硬件音量 Feature Unit 的纯净解码器在 `isBitPerfectCapable()` 下的判定。 |
