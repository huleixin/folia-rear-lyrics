# 听屿音效 Pro · 第一阶段架构与安全边界说明

## 1. 统一配方模型（`src/audio/soundRecipe.ts`）

- **标准 Schema**：`schemaVersion: 1`，包含 `id`、`name`、`description`、`version`、`source`（`builtin | official | user | ai | imported`）、`tier`（`free_preset | official_pro | user_custom`，第一阶段仅作元数据区分，不锁功能）、`compatibility`、`params`（十段 EQ + 9 项后级效果 + `headroomDb`）、`createdAt`、`updatedAt`。
- **向后兼容**：保留原 `audio_equalizer_settings` 持久化与 `AUDIO_SOUND_PRESETS`，新增配方仓库 `tingyu_sound_recipes_v1` 并支持无损迁移原有自定义槽位。

## 2. 安全调音引擎（`src/audio/safeTuningEngine.ts`）

- **结构与恶意输入拦截**：拒绝非法 JSON、超大载荷、原型链污染键（`__proto__`/`constructor`/`prototype`）、`NaN`、`Infinity` 及极端越界参数。
- **双信任级别边界**：
  - `user_explicit`（内置/官方/用户手动）：十段 EQ `[-12, +12] dB`，后级参数按物理控件全范围约束。
  - `untrusted`（AI 生成 / 外部导入）：十段 EQ 钳位至 `[-9, +9] dB`，`drive <= 0.65`、`crush <= 0.55`、`noise <= 0.35`、`wow <= 0.5`、`width ∈ [0.25, 1.5]`、`space <= 0.7`、`punch <= 0.7`、`highpass <= 600 Hz`、`lowpass >= 2500 Hz`。
- **防削波与旁路**：自动计算 `headroomDb` 前置余量；支持用户旁路、USB Bit-Perfect 独占旁路与不支持格式识别（不静默假装生效）。

## 3. Media3 与 Web Audio 引擎对照

| 能力 | Media3 原生 (`PcmEqualizerProcessor` / `PcmEffects`) | Web Audio (`playbackGraph` / `effectChain`) | 差异说明 |
| --- | --- | --- | --- |
| 十段 EQ (`31Hz–16kHz`) | RBJ Biquad 滤波器 | `BiquadFilterNode` (15ms `setTargetAtTime` 平滑) | 频点与 Q=1.4 一致 |
| 后级效果 (`highpass`..`punch`) | Java PCM 实时处理 | Web Audio 节点图 (`effectChain`) | `space` 原生为多抽头反馈延迟，Web Audio 为卷积混响；其余拓扑语义一致 |
| 余量与防削波 | `headroomGain` 15ms slew + `softClip` (>0.92 软限幅) | `equalizerOutput` 15ms `setTargetAtTime` 余量衰减 | 均在多效果叠加时抑制削波 |
| 零开销与 Bit-Perfect 旁路 | `bypass=true` 时 `needed()=false` 且直通拷贝 | `bypass=true` 时直连 `input -> output`，零额外 DSP 节点 | 非 16-bit PCM 时 Media3 返回 `NOT_SET` 并标记 `supported=false` |

## 4. 预留 AI 与卡密安全架构（`src/audio/soundProSecurityContract.ts`）

- **严禁客户端持有模型密钥**：豆包 API Key 仅存放于服务端 Secret，APK、WebView、GitHub 及前端请求严禁出现或传递模型私钥。
- **AI 权限受限**：未来 AI 仅允许通过服务端受鉴权接口返回标准 `SoundRecipe` JSON，绝不允许直接操作底层 PCM；返回配方进入本地前仍须经过 `SafeTuningEngine` (`untrusted`) 校验。
- **服务端校验与成本风控**：未来每次 AI 调用必须在服务端校验真实设备/卡密授权（绝不信任客户端本地 `isPro`）、用户日/月额度、单次 Token 上限与全局熔断阈值，采用数据库事务/CAS 原子扣减并在失败时回滚；配方保存至本地后，日常切换与播放零 Token 消耗。
