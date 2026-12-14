package io.github.huleixin.tingyu.chrome

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.github.huleixin.tingyu.lyrics.CarDeviceProfile
import io.github.huleixin.tingyu.lyrics.CarLyricsDiagnosticState
import io.github.huleixin.tingyu.lyrics.CarLyricsDiagnostics
import io.github.huleixin.tingyu.lyrics.CarLyricsProtocol
import io.github.huleixin.tingyu.lyrics.requestedCarProtocol
import io.github.huleixin.tingyu.lyrics.LyricsDevice
import io.github.huleixin.tingyu.lyrics.LyricsDevicesState
import io.github.huleixin.tingyu.lyrics.LyricsPreferences
import io.github.huleixin.tingyu.lyrics.LyricsPreferencesState
import io.github.huleixin.tingyu.lyrics.isCarDeviceMarked
import io.github.huleixin.tingyu.lyrics.markCarDevice
import io.github.huleixin.tingyu.lyrics.unmarkCarDevice
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
internal fun CarLyricsDevicesPage(
    theme: TyPanelTheme,
    zh: Boolean,
    settings: LyricsPreferencesState,
    prefs: LyricsPreferences,
    devicesState: LyricsDevicesState,
    allDevices: List<LyricsDevice>,
    currentId: String,
    vivoAvailable: Boolean,
    onRefresh: () -> Unit,
) {
    var pickedId by remember { mutableStateOf("") }
    val savedId = settings.carProfiles.firstOrNull { it.id == settings.device && it.typeOverride == CarDeviceProfile.TYPE_CAR }?.id
        ?: settings.carProfiles.firstOrNull { it.typeOverride == CarDeviceProfile.TYPE_CAR }?.id
    val initialId = currentId.ifBlank { savedId.orEmpty() }.ifBlank { allDevices.firstOrNull()?.id.orEmpty() }
    val selectedId = pickedId.ifBlank { initialId }
    val selectedDevice = allDevices.firstOrNull { it.id == selectedId }
    val selectedProfile = settings.carProfiles.firstOrNull { it.id == selectedId }
    val selectedName = selectedDevice?.name ?: selectedProfile?.name.orEmpty()
    val currentOutputName = allDevices.firstOrNull { it.id == currentId }?.name.orEmpty()

    SettingsGroup(theme, carText(zh, "连接状态", "Connection")) {
        SettingsItem(
            theme,
            carText(zh, "蓝牙音频", "Bluetooth audio"),
            hint = carDevicesStatusLabel(devicesState.status, zh),
        )
        SettingsDivider(theme)
        SettingsItem(
            theme,
            carText(zh, "当前输出设备", "Current output"),
            hint = currentOutputName.ifBlank { carText(zh, "尚未选择车载设备", "No car device selected") },
        )
    }

    SettingsGroup(theme, carText(zh, "当前连接设备", "Connected devices")) {
        if (allDevices.isEmpty()) {
            SettingsItem(
                theme,
                carText(zh, "暂无已连接设备", "No connected device"),
                hint = carText(zh, "打开车机蓝牙并完成 A2DP 连接后再刷新", "Connect the car over A2DP, then refresh"),
            )
            SettingsDivider(theme)
        } else {
            allDevices.forEach { device ->
                val profile = settings.carProfiles.firstOrNull { it.id == device.id }
                val marked = isCarDeviceMarked(profile)
                SettingsAction(
                    theme,
                    device.name.take(36),
                    hint = buildString {
                        append(
                            if (marked) carText(zh, "车机（已手动标记）", "Car (manually marked)")
                            else carKindLabel(device.kind, zh)
                        )
                        append(if (device.streaming) carText(zh, " · 正在输出", " · streaming") else carText(zh, " · 已连接", " · connected"))
                        if (device.id == currentId) append(carText(zh, " · 当前使用", " · in use"))
                    },
                    onClick = { pickedId = device.id },
                )
                SettingsDivider(theme)
            }
        }
        SettingsAction(
            theme,
            carText(zh, "刷新已连接设备", "Refresh connected devices"),
            hint = carText(zh, "蓝牙状态变化后也可以手动刷新", "You can also refresh after Bluetooth changes"),
            onClick = onRefresh,
        )
    }

    val saved = settings.carProfiles.filter { profile ->
        profile.typeOverride == CarDeviceProfile.TYPE_CAR && allDevices.none { it.id == profile.id }
    }
    SettingsGroup(theme, carText(zh, "已保存车载设备", "Saved car devices")) {
        if (saved.isEmpty()) {
            SettingsItem(
                theme,
                carText(zh, "暂无未连接的已保存设备", "No saved disconnected device"),
                hint = carText(zh, "连接车机后点击“设为车载设备”即可保存", "Connect a car and choose Mark as car device"),
            )
        } else {
            saved.forEach { profile ->
                SettingsAction(
                    theme,
                    profile.name.ifBlank { carText(zh, "已保存设备", "Saved device") }.take(36),
                    hint = carText(zh, "已保存 · 未连接", "Saved · disconnected"),
                    onClick = { pickedId = profile.id },
                )
                SettingsDivider(theme)
            }
            SettingsItem(
                theme,
                carText(zh, "设备未连接时仍可管理", "Manage while disconnected"),
                hint = carText(zh, "可继续修改协议、偏移和歌词内容；重新连接后自动使用", "Protocol, offset and content stay editable and apply on reconnect"),
            )
        }
    }

    if (selectedId.isNotBlank() && (selectedDevice != null || selectedProfile != null)) {
        val profile = selectedProfile ?: CarDeviceProfile(id = selectedId, name = selectedName)
        val marked = isCarDeviceMarked(profile)
        val deviceClass = selectedDevice?.deviceClass ?: 0
        SettingsGroup(theme, carText(zh, "设备设置 · ", "Device settings · ") + selectedName.ifBlank { selectedId.take(8) }) {
            SettingsItem(
                theme,
                carText(zh, "识别结果", "Recognition"),
                hint = carRecognitionLabel(
                    selectedDevice?.kind,
                    marked,
                    deviceClass,
                    zh,
                ),
            )
            SettingsDivider(theme)
            if (marked) {
                SettingsAction(
                    theme,
                    carText(zh, "取消车载设备标记", "Unmark as car device"),
                    hint = carText(zh, "恢复自动判断；协议、偏移和歌词内容会保留", "Return to automatic detection; protocol, offset and content are kept"),
                    danger = true,
                    onClick = {
                        prefs.update { it.unmarkCarDevice(selectedId) }
                        pickedId = selectedId
                    },
                )
            } else {
                SettingsAction(
                    theme,
                    carText(zh, "设为车载设备", "Mark as car device"),
                    hint = carText(zh, "仅用于车机；耳机或音箱标记后会误触发歌词", "Only for a car; marking headphones or speakers would trigger lyrics incorrectly"),
                    onClick = {
                        prefs.update { it.markCarDevice(selectedId, selectedName) }
                        pickedId = selectedId
                    },
                )
            }
            SettingsDivider(theme)
            SettingsSelect(
                theme,
                carText(zh, "连接方式", "Connection"),
                hint = carText(zh, "跟随全局时使用主页面设置", "Follow global uses the main-page setting"),
                value = profile.protocol,
                options = buildList {
                    add(TySettingOption(CarDeviceProfile.PROTOCOL_INHERIT, carText(zh, "跟随全局", "Follow global")))
                    add(TySettingOption("avrcp", carText(zh, "蓝牙兼容", "Bluetooth compatible")))
                    add(TySettingOption(CarLyricsProtocol.XIAOMI_CARWITH.key, carProtocolLabel(CarLyricsProtocol.XIAOMI_CARWITH, zh)))
                    if (vivoAvailable) add(TySettingOption("vivo_ucar", carText(zh, "vivo JoviInCar（实验）", "vivo JoviInCar (experimental)")))
                    else if (profile.protocol == "vivo_ucar") add(TySettingOption("vivo_ucar", carText(zh, "vivo JoviInCar（当前不可用）", "vivo JoviInCar (unavailable)"), disabled = true))
                },
            ) { value ->
                prefs.update { state ->
                    val old = state.carProfiles.firstOrNull { it.id == selectedId } ?: profile
                    state.copy(carProfiles = (listOf(old.copy(protocol = value)) + state.carProfiles.filterNot { it.id == selectedId }).take(16))
                }
            }
            SettingsDivider(theme)
            SettingsSelect(
                theme,
                carText(zh, "歌词同步偏移", "Lyric sync offset"),
                value = profile.offsetMs?.toString() ?: "",
                options = listOf(
                    TySettingOption("", carText(zh, "跟随全局（${settings.carOffsetMs} ms）", "Follow global (${settings.carOffsetMs} ms)")),
                ) + carOffsetOptions(zh, ""),
            ) { value ->
                prefs.update { state ->
                    val old = state.carProfiles.firstOrNull { it.id == selectedId } ?: profile
                    val offset = value.takeIf { it.isNotBlank() }?.toIntOrNull()
                    state.copy(carProfiles = (listOf(old.copy(offsetMs = offset)) + state.carProfiles.filterNot { it.id == selectedId }).take(16))
                }
            }
            SettingsDivider(theme)
            SettingsSelect(
                theme,
                carText(zh, "歌词内容", "Lyric content"),
                value = profile.content ?: "",
                options = listOf(
                    TySettingOption("", carText(zh, "跟随全局（${carContentLabel(settings.btContent, zh)}）", "Follow global (${carContentLabel(settings.btContent, zh)})")),
                    TySettingOption("original", carText(zh, "原文", "Original")),
                    TySettingOption("translation", carText(zh, "优先翻译", "Translation first")),
                    TySettingOption("paired", carText(zh, "原文＋翻译", "Original + translation")),
                ),
            ) { value ->
                prefs.update { state ->
                    val old = state.carProfiles.firstOrNull { it.id == selectedId } ?: profile
                    state.copy(carProfiles = (listOf(old.copy(content = value.takeIf { it.isNotBlank() })) + state.carProfiles.filterNot { it.id == selectedId }).take(16))
                }
            }
        }
    }

    SettingsGroup(theme, carText(zh, "识别说明", "Detection help")) {
        SettingsTextRow(
            theme,
            carText(zh, "自动识别只认蓝牙类型", "Bluetooth class only"),
            carText(
                zh,
                "自动识别只接受蓝牙类型明确为车机的设备；设备名称仅作为辅助提示，不会单独触发车载歌词。未识别设备请手动设为车载设备，标记会保存设备身份，后续重新连接自动使用。",
                "Automatic detection only accepts a device whose Bluetooth class is explicitly car audio. Names are hints and never trigger car lyrics on their own. Mark an unrecognised device as a car once; the identity is saved and reused on reconnect.",
            ),
        )
    }
}

@Composable
internal fun CarLyricsAdvancedPage(
    theme: TyPanelTheme,
    zh: Boolean,
    settings: LyricsPreferencesState,
    prefs: LyricsPreferences,
    diagnostics: CarLyricsDiagnosticState,
    currentId: String,
    currentDevice: LyricsDevice?,
    currentProfile: CarDeviceProfile?,
    testMessage: String,
    onTest: () -> Boolean,
    onWholeOnly: () -> Unit,
    onCopy: () -> Unit,
) {
    val diag = diagnostics.takeIf { it.enabled && it.deviceIdHash == currentId }
    val requested = requestedCarProtocol(settings, currentProfile)
    val carWith = requested == CarLyricsProtocol.XIAOMI_CARWITH
    val protocol = diag?.protocol?.let { CarLyricsProtocol.from(it) }
    val protocolText = when {
        currentDevice == null && currentProfile == null -> carText(zh, "未连接，未输出", "Disconnected; not outputting")
        diag?.metadataSubmitted == true && protocol != null -> carProtocolLabel(protocol, zh) + " · " + protocol.key
        else -> carText(zh, "尚未输出", "Not outputting yet")
    }
    val protocolHint = when {
        currentDevice == null -> carText(zh, "未连接时不会使用预选协议", "A preselected protocol is not used while disconnected")
        diag == null -> carText(zh, "等待歌词与音频输出", "Waiting for lyrics and audio")
        diag.degradation.isNotBlank() -> diag.degradation
        !diag.protocolAvailable -> carText(zh, "当前协议不可用或受限", "Protocol unavailable or limited")
        else -> carText(zh, "手机端已提交，车机显示未确认", "Submitted by the phone; vehicle rendering is unconfirmed")
    }
    val timeline = if (diag == null) {
        carText(zh, "尚无时间轴数据", "No timeline data")
    } else {
        buildString {
            append(carLyricsStatusLabel(diag.lyricsStatus, zh))
            if (diag.lineCount > 0) {
                append(" · ")
                append(
                    if (diag.lineIndex >= 0) {
                        carText(zh, "第 ${diag.lineIndex + 1}/${diag.lineCount} 行", "line ${diag.lineIndex + 1}/${diag.lineCount}")
                    } else {
                        carText(zh, "未到第一句（共 ${diag.lineCount} 行）", "before first line (${diag.lineCount} total)")
                    }
                )
            }
            append(" · ")
            append(diag.offsetMs)
            append(" ms")
        }
    }
    val lastPush = if (diag != null && diag.lastPushAtMs > 0) {
        SimpleDateFormat("HH:mm:ss", Locale.getDefault()).format(Date(diag.lastPushAtMs))
    } else {
        carText(zh, "尚未推送", "Not yet")
    }
    val metadata = if (diag == null) {
        carText(zh, "未输出", "Not outputting")
    } else {
        carText(
            zh,
            "手机端已提交：${if (diag.metadataSubmitted) "是" else "否"}；车机已确认：${when (diag.vehicleConfirmed) { true -> "是（人工观察）"; false -> "否（人工观察）"; null -> "未确认" }}",
            "Submitted by phone: ${if (diag.metadataSubmitted) "yes" else "no"}; vehicle confirmed: ${when (diag.vehicleConfirmed) { true -> "yes (manual)"; false -> "no (manual)"; null -> "unconfirmed" }}",
        )
    }
    val anomalies = buildList {
        if (diag?.detail?.isNotBlank() == true) add(diag.detail)
        if (diag?.degradation?.isNotBlank() == true) add(carText(zh, "降级：", "Degraded: ") + diag.degradation)
    }.ifEmpty { listOf(carText(zh, "暂无异常或降级记录", "No anomaly or degradation recorded")) }

    SettingsGroup(theme, carText(zh, "当前输出", "Current output")) {
        SettingsItem(theme, carText(zh, "连接状态", "Connection"), hint = if (currentDevice != null) carText(zh, "已连接", "Connected") else carText(zh, "未连接", "Disconnected"))
        SettingsDivider(theme)
        SettingsItem(theme, carText(zh, "请求协议", "Requested protocol"), hint = carProtocolLabel(requested, zh))
        SettingsItem(theme, carText(zh, "当前输出协议", "Current protocol"), hint = protocolText)
        SettingsItem(theme, carText(zh, "音频输出", "Audio route"), hint = if (diag?.outputRoute == "A2DP")
            carText(zh, "所选车机 · A2DP", "Selected car · A2DP") else
            carText(zh, "等待所选车机的蓝牙音频，仅投屏时无法确认输出", "Waiting for selected car Bluetooth audio. Projection alone is insufficient."))
        if (carWith || diag?.wholeWritten == true) {
            val count = diag?.emittedLines ?: 0
            val bytes = diag?.lrcBytes ?: 0
            val truncation = if (diag?.truncated == true) carText(zh, "已截断", "truncated") else carText(zh, "未截断", "not truncated")
            SettingsItem(theme, carText(zh, "整首歌词", "Full timeline"),
                hint = carText(zh, "$count 行 · $bytes 字节 · $truncation", "$count lines · $bytes bytes · $truncation"))
            SettingsItem(theme, carText(zh, "本机字段提交", "Fields sent by phone"), hint = diag?.fieldSummary ?: "—")
        }
        if (protocolHint.isNotBlank()) {
            SettingsTextRow(theme, carText(zh, "协议说明", "Protocol note"), protocolHint)
        }
        SettingsDivider(theme)
        SettingsItem(
            theme,
            carText(zh, "设备类型与识别", "Device and recognition"),
            hint = carRecognitionLabel(currentDevice?.kind, isCarDeviceMarked(currentProfile), currentDevice?.deviceClass ?: 0, zh),
        )
        SettingsDivider(theme)
        SettingsItem(theme, carText(zh, "歌词时间轴", "Lyric timeline"), hint = timeline)
        SettingsDivider(theme)
        SettingsItem(theme, carText(zh, "最近推送", "Last push"), hint = lastPush)
        SettingsDivider(theme)
        SettingsItem(theme, carText(zh, "元数据更新", "Metadata update"), hint = metadata)
        SettingsDivider(theme)
        SettingsTextRow(theme, carText(zh, "异常与降级记录", "Anomaly and degradation"), anomalies.joinToString("\n"))
    }

    SettingsGroup(theme, carText(zh, "高级设置", "Advanced settings")) {
        SettingsSelect(
            theme,
            carText(zh, "AVRCP 字段布局", "AVRCP field layout"),
            hint = carText(zh, "仅蓝牙兼容通道使用；专用通道由车机排版", "Only for the Bluetooth-compatible channel; the vehicle lays out the dedicated channel"),
            value = settings.btMode,
            options = carAvrcpLayoutOptions(zh),
        ) { value -> prefs.update { it.copy(btMode = value) } }
    }

    SettingsGroup(theme, carText(zh, "测试与诊断", "Test and diagnostics")) {
        SettingsAction(
            theme,
            carText(zh, "歌词显示测试", "Lyrics display test"),
            hint = carText(zh, "只验证手机端提交，车机显示需人工确认", "Checks phone submission only; vehicle rendering needs manual confirmation"),
            detail = carText(zh, "开始", "Start"),
            onClick = { onTest() },
        )
        if (carWith) {
            SettingsDivider(theme)
            SettingsItem(theme, carText(zh, "仅整首测试（15 秒）", "Whole only (15 seconds)"),
                hint = carText(zh, "只发 WHOLE 和 STATUS，结束后自动恢复 LINE", "Send WHOLE and STATUS only, then restore LINE automatically"),
                onClick = onWholeOnly)
            SettingsDivider(theme)
            SettingsItem(theme, carText(zh, "切回蓝牙兼容", "Switch to Bluetooth compatible"),
                hint = if (currentProfile?.protocol == CarLyricsProtocol.XIAOMI_CARWITH.key)
                    carText(zh, "只修改这辆车", "Only this car") else carText(zh, "修改全局连接方式", "Change global connection"),
                onClick = {
                    prefs.update { old ->
                        if (currentProfile?.protocol == CarLyricsProtocol.XIAOMI_CARWITH.key)
                            old.copy(carProfiles = old.carProfiles.map { if (it.id == currentProfile.id) it.copy(protocol = "avrcp") else it })
                        else old.copy(carMode = "avrcp")
                    }
                })
        }
        if (testMessage.isNotBlank()) {
            SettingsDivider(theme)
            SettingsTextRow(theme, carText(zh, "测试结果", "Test result"), testMessage)
        }
        if (diag?.metadataSubmitted == true || (diag?.lastTestAtMs ?: 0) > 0) {
            SettingsDivider(theme)
            SettingsAction(
                theme,
                carText(zh, "我在车机看到了", "I saw it in the vehicle"),
                hint = carText(zh, "仅记录人工观察，不代表协议保证", "Records a manual observation only"),
                onClick = {
                    CarLyricsDiagnostics.confirmVehicle(true)
                },
            )
            SettingsDivider(theme)
            SettingsAction(
                theme,
                carText(zh, "车机没有显示", "The vehicle did not show it"),
                hint = carText(zh, "记录后会保留诊断摘要用于反馈", "The diagnostic summary stays available for feedback"),
                danger = true,
                onClick = {
                    CarLyricsDiagnostics.confirmVehicle(false)
                },
            )
        }
        SettingsDivider(theme)
        SettingsAction(
            theme,
            carText(zh, "复制诊断摘要", "Copy diagnostic summary"),
            hint = carText(zh, "包含协议、识别、时间轴、推送与降级记录", "Includes protocol, recognition, timeline, pushes and degradation"),
            detail = carText(zh, "复制", "Copy"),
            onClick = onCopy,
        )
    }
}

@Composable
internal fun CarLyricsHelpPage(theme: TyPanelTheme, zh: Boolean) {
    SettingsGroup(theme, carText(zh, "普通蓝牙（AVRCP）", "Bluetooth (AVRCP)")) {
        SettingsTextRow(
            theme,
            carText(zh, "兼容性限制", "Compatibility limits"),
            carText(
                zh,
                "普通蓝牙没有标准歌词字段。听屿只能改写标题、歌手和专辑信息，由车机决定是否显示、何时刷新。部分车机只在切歌时刷新，部分车机忽略中途更新；这不代表听屿已确认车机显示成功。",
                "Standard Bluetooth has no lyric field. Tingyu can only rewrite title, artist and album, and the vehicle decides whether and when to refresh. Some vehicles refresh only on track change, some ignore mid-track updates; this is not proof that the vehicle rendered the lyric.",
            ),
        )
    }
    SettingsGroup(theme, carText(zh, "通知栏与锁屏", "Notification and lock screen")) {
        SettingsTextRow(
            theme,
            carText(zh, "可能同步显示歌词", "Lyrics may appear there too"),
            carText(
                zh,
                "车载歌词和系统媒体卡片、锁屏共用同一份媒体信息。听屿自己的通知栏仍显示原始歌名，但系统媒体卡片或锁屏可能同步显示歌词；系统层无法只对车机暴露歌词。",
                "Car lyrics share the same media metadata with the system media card and lock screen. Tingyu's own notification keeps the original title, but the system card or lock screen may show the lyric too; Android cannot expose it only to the car.",
            ),
        )
    }
    SettingsGroup(theme, carText(zh, "HiCar 与 Android Auto", "HiCar and Android Auto")) {
        SettingsTextRow(
            theme,
            carText(zh, "实际支持情况", "Actual support"),
            carText(
                zh,
                "Android 端 HiCar 未向第三方音乐应用开放歌词接口，听屿不支持 HiCar 歌词。Android Auto 官方媒体卡片也没有第三方歌词字段，听屿不提供未经支持的歌词界面；检测到车机模式时会停止标题歌词投影。",
                "HiCar on Android does not expose a lyric API to third-party music apps, so Tingyu does not support HiCar lyrics. Android Auto's official media card has no third-party lyric field, so Tingyu does not provide an unsupported lyric UI and stops title projection in car mode.",
            ),
        )
    }
    SettingsGroup(theme, carText(zh, "vivo JoviInCar（实验）", "vivo JoviInCar (experimental)")) {
        SettingsTextRow(
            theme,
            carText(zh, "依赖车联版本与白名单", "Depends on car-link version and allow-list"),
            carText(
                zh,
                "vivo 专用通道通过公开协议键提交整首歌词，依赖车联版本、车型和厂商白名单，尚未完成实车验证。不可用时会自动降级为蓝牙兼容；不代表所有 vivo 车机都能显示。",
                "The vivo channel submits the full lyric through published protocol keys and depends on the car-link version, vehicle and vendor allow-list. It has not been verified in a real car. It falls back to Bluetooth compatible when unavailable and does not represent all vivo vehicles.",
            ),
        )
    }
    SettingsGroup(theme, carText(zh, "车机不显示歌词时", "When the car shows no lyrics")) {
        SettingsTextRow(
            theme,
            carText(zh, "按顺序检查", "Check in order"),
            carText(
                zh,
                "1. 确认车载歌词开关已打开。\n2. 在“车载设备管理”中把当前车机设为车载设备。\n3. 确认歌曲正在播放，且音频输出到该车机。\n4. 切到下一首再切回，部分车机只在切歌时刷新。\n5. 在“高级设置与诊断”查看歌词时间轴、最近推送和降级记录。\n6. 若仍不显示，复制诊断摘要反馈；手机端提交成功不等于车机已显示。",
                "1. Make sure car lyrics is enabled.\n2. Mark the current head unit as a car device in Device management.\n3. Confirm the song is playing and audio is routed to that car.\n4. Skip to the next track and back; some cars refresh only on track change.\n5. Check the timeline, last push and degradation in Advanced and diagnostics.\n6. If it still fails, copy the diagnostic summary. A successful phone submission does not prove the car rendered it.",
            ),
        )
    }
}

@Composable
private fun SettingsTextRow(theme: TyPanelTheme, title: String, body: String) {
    Column(Modifier.fillMaxWidth().padding(vertical = 10.dp)) {
        Text(
            title,
            color = theme.text,
            fontSize = 14.sp,
            lineHeight = 20.sp,
            fontWeight = FontWeight.Medium,
        )
        if (body.isNotBlank()) {
            Spacer(Modifier.height(4.dp))
            Text(
                body,
                color = theme.muted,
                fontSize = 11.5.sp,
                lineHeight = 17.sp,
            )
        }
    }
}
