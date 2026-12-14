package io.github.huleixin.tingyu.chrome

import android.app.Activity
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import io.github.huleixin.tingyu.lyrics.CarDeviceProfile
import io.github.huleixin.tingyu.lyrics.CarLyricsDiagnosticState
import io.github.huleixin.tingyu.lyrics.CarLyricsDiagnostics
import io.github.huleixin.tingyu.lyrics.CarLyricsEnvironment
import io.github.huleixin.tingyu.lyrics.CarLyricsProtocol
import io.github.huleixin.tingyu.lyrics.requestedCarProtocol
import io.github.huleixin.tingyu.lyrics.resolve
import io.github.huleixin.tingyu.lyrics.CarLyricsReason
import io.github.huleixin.tingyu.lyrics.A2dpLyricsDevices
import io.github.huleixin.tingyu.lyrics.LyricsDevice
import io.github.huleixin.tingyu.lyrics.LyricsDeviceKind
import io.github.huleixin.tingyu.lyrics.LyricsDevicesState
import io.github.huleixin.tingyu.lyrics.LyricsFeatureHost
import io.github.huleixin.tingyu.lyrics.LyricsPreferences
import io.github.huleixin.tingyu.lyrics.LyricsPreferencesState
import io.github.huleixin.tingyu.lyrics.decorateCarDevices
import io.github.huleixin.tingyu.lyrics.selectCarLyricsDevice
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private enum class CarLyricsPage { Main, Devices, Advanced, Help }

private enum class CarLyricsTone { OFF, WAITING, READY, ACTIVE, WARNING, ERROR }

private data class CarLyricsUiStatus(
    val title: String,
    val detail: String,
    val tone: CarLyricsTone,
)

// Same native settings primitives. This page is a user surface; protocol details live in the
// dedicated diagnostics page, while the main page keeps only status, settings and entry points.
@Composable
internal fun BluetoothLyricsSettingsSheet(
    activity: Activity,
    requestPermission: () -> Unit,
    splitPane: Boolean = false,
    showBack: Boolean = !splitPane,
    onClose: () -> Unit,
) {
    val prefs = remember { LyricsPreferences.get(activity) }
    val settings by prefs.state.collectAsState()
    val monitor = remember { A2dpLyricsDevices(activity) }
    DisposableEffect(monitor) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) monitor.refresh() }
        (activity as? androidx.lifecycle.LifecycleOwner)?.lifecycle?.addObserver(observer)
        onDispose {
            (activity as? androidx.lifecycle.LifecycleOwner)?.lifecycle?.removeObserver(observer)
            monitor.close()
        }
    }
    val devices by monitor.state.collectAsState()
    val liveDiagnostics by CarLyricsDiagnostics.state.collectAsState()
    val zh = LocalConfiguration.current.locales[0].language == "zh"
    val theme = settingsFlowTheme()
    val reduced = LocalLiquidReduced.current
    val vivoAvailable = remember(activity) { CarLyricsEnvironment.vivoAvailable(activity) }

    val profiles = settings.carProfiles
    val allDevices = remember(devices.devices, profiles) { decorateCarDevices(devices.devices, profiles) }
    val currentId = remember(allDevices, settings) { selectCarLyricsDevice(allDevices, settings)?.id.orEmpty() }
    val savedCar = remember(profiles, settings.device) {
        profiles.firstOrNull { it.id == settings.device && it.typeOverride == CarDeviceProfile.TYPE_CAR }
            ?: profiles.firstOrNull { it.typeOverride == CarDeviceProfile.TYPE_CAR }
    }
    val currentDevice = allDevices.firstOrNull { it.id == currentId }
    val currentProfile = if (currentId.isBlank()) savedCar else profiles.firstOrNull { it.id == currentId }
    val currentName = currentDevice?.name ?: currentProfile?.name.orEmpty()
    val displayProtocol = requestedCarProtocol(settings, currentProfile).resolve(vivoAvailable)
    val permission = A2dpLyricsDevices.hasPermission(activity)
    val diagnostics = remember(settings, currentDevice, currentProfile, permission, liveDiagnostics) {
        CarLyricsDiagnostics.forSettings(settings, currentDevice, currentProfile, permission)
    }

    val status = carUiStatus(
        settings = settings,
        devicesState = devices,
        allDevices = allDevices,
        currentDevice = currentDevice,
        currentProfile = currentProfile,
        currentId = currentId,
        diagnostics = diagnostics,
        hasPermission = permission,
        zh = zh,
    )

    var page by remember { mutableStateOf(CarLyricsPage.Main) }
    var testMessage by remember { mutableStateOf("") }
    var testDialogVisible by remember { mutableStateOf(false) }

    fun deviceHint(): String = when {
        !settings.carEnabled -> carText(zh, "已关闭", "Off")
        currentDevice != null -> buildString {
            append(carKindLabel(currentDevice.effectiveKind, zh))
            append(if (currentDevice.streaming) carText(zh, " · 正在输出", " · streaming")
            else carText(zh, " · 已连接", " · connected"))
            if (isMarked(currentProfile)) append(carText(zh, " · 已保存", " · saved"))
        }
        currentProfile != null -> carText(zh, "已保存 · 未连接", "Saved · disconnected")
        allDevices.isNotEmpty() -> carText(zh, "未识别，请手动标记", "Unrecognised; mark it as a car")
        else -> carText(zh, "等待连接", "Waiting")
    }

    fun runTest(): Boolean {
        val submitted = LyricsFeatureHost.testBluetooth()
        testMessage = if (submitted) {
            carText(
                zh,
                "测试内容已提交到手机端，请观察车机。手机端提交不等于车机已显示。",
                "The test was submitted on the phone; check the vehicle. Phone submission is not proof the vehicle rendered it.",
            )
        } else {
            carText(
                zh,
                "暂时无法测试：请开启车载歌词、确认已连接车载设备、播放有歌词的歌曲，并让音频输出到该设备。",
                "Cannot test yet: enable car lyrics, connect the car device, play a song with lyrics and route audio to that device.",
            )
        }
        testDialogVisible = true
        return submitted
    }

    Box(Modifier.fillMaxSize()) {
        val routeDirection = nativeRouteDirection()
        AnimatedContent(
            targetState = page,
            modifier = Modifier.fillMaxSize(),
            transitionSpec = { settingsPageTransform(targetState == CarLyricsPage.Main, reduced, routeDirection) },
            label = "car-lyrics-pages",
        ) { current ->
        SettingsFullScreenFrame(
            theme,
            when (current) {
                CarLyricsPage.Main -> carText(zh, "车载歌词", "Car lyrics")
                CarLyricsPage.Devices -> carText(zh, "车载设备", "Car devices")
                CarLyricsPage.Advanced -> carText(zh, "高级设置与诊断", "Advanced and diagnostics")
                CarLyricsPage.Help -> carText(zh, "兼容性与使用帮助", "Compatibility and help")
            },
            "",
            onClose = {
                if (current == page) {
                    if (current == CarLyricsPage.Main) onClose() else page = CarLyricsPage.Main
                }
            },
            splitPane = splitPane,
            showBack = if (current == CarLyricsPage.Main) showBack else true,
            scrollResetKey = current,
            ownsBack = current == page,
        ) {
                Column(Modifier.fillMaxWidth()) {
                    when (current) {
                    CarLyricsPage.Main -> CarLyricsMainPage(
                        theme = theme,
                        zh = zh,
                        settings = settings,
                        prefs = prefs,
                        status = status,
                        currentName = currentName,
                        deviceHint = deviceHint(),
                        displayProtocol = displayProtocol,
                        vivoAvailable = vivoAvailable,
                        hasPermission = permission,
                        requestPermission = requestPermission,
                        onOpenDevices = { page = CarLyricsPage.Devices },
                        onOpenAdvanced = { page = CarLyricsPage.Advanced },
                        onOpenHelp = { page = CarLyricsPage.Help },
                        onTest = { runTest() },
                    )
                    CarLyricsPage.Devices -> CarLyricsDevicesPage(
                        theme = theme,
                        zh = zh,
                        settings = settings,
                        prefs = prefs,
                        devicesState = devices,
                        allDevices = allDevices,
                        currentId = currentId,
                        vivoAvailable = vivoAvailable,
                        onRefresh = { monitor.refresh() },
                    )
                    CarLyricsPage.Advanced -> CarLyricsAdvancedPage(
                        theme = theme,
                        zh = zh,
                        settings = settings,
                        prefs = prefs,
                        diagnostics = diagnostics,
                        currentId = currentId,
                        currentDevice = currentDevice,
                        currentProfile = currentProfile,
                        testMessage = testMessage,
                        onTest = {
                            val submitted = LyricsFeatureHost.testBluetooth()
                            testMessage = if (submitted) {
                                carText(zh, "测试已提交，请观察车机；车机是否显示仍需人工确认。", "Test submitted; check the vehicle. Rendering still needs manual confirmation.")
                            } else {
                                carText(zh, "暂时无法测试，请检查开关、设备连接、歌词与音频输出。", "Cannot test; check the switch, device connection, lyrics and audio route.")
                            }
                            submitted
                        },
                        onWholeOnly = {
                            val submitted = LyricsFeatureHost.testBluetooth(wholeOnly = true)
                            testMessage = if (submitted)
                                carText(zh, "已提交 WHOLE 和 STATUS，15 秒后恢复当前句。请查看车机下方歌词页。",
                                    "WHOLE and STATUS sent. LINE resumes in 15 seconds. Check the vehicle lyrics page.")
                            else carText(zh, "尚未提交，请检查车载蓝牙输出和时间轴。", "Not sent. Check car audio and timed lyrics.")
                        },
                        onCopy = {
                            val clipboard = activity.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                            clipboard?.setPrimaryClip(ClipData.newPlainText("tingyu-car-lyrics", CarLyricsDiagnostics.localSummary(diagnostics)))
                            testMessage = carText(zh, "诊断摘要已复制，可粘贴到反馈中。", "Diagnostic summary copied; paste it into feedback.")
                        },
                    )
                    CarLyricsPage.Help -> CarLyricsHelpPage(theme = theme, zh = zh)
                }
                }
        }
        }

        if (testDialogVisible) {
            SettingsDialog(
                theme = theme,
                title = carText(zh, "歌词显示测试", "Lyrics display test"),
                message = testMessage,
                confirmLabel = carText(zh, "查看诊断", "View diagnostics"),
                cancelLabel = carText(zh, "关闭", "Close"),
                danger = false,
                onConfirm = {
                    testDialogVisible = false
                    page = CarLyricsPage.Advanced
                },
                onDismiss = { testDialogVisible = false },
            )
        }
    }
}

@Composable
private fun CarLyricsMainPage(
    theme: TyPanelTheme,
    zh: Boolean,
    settings: LyricsPreferencesState,
    prefs: LyricsPreferences,
    status: CarLyricsUiStatus,
    currentName: String,
    deviceHint: String,
    displayProtocol: CarLyricsProtocol,
    vivoAvailable: Boolean,
    hasPermission: Boolean,
    requestPermission: () -> Unit,
    onOpenDevices: () -> Unit,
    onOpenAdvanced: () -> Unit,
    onOpenHelp: () -> Unit,
    onTest: () -> Unit,
) {
    SettingsGroup(theme, "") {
        SettingsSwitch(
            theme,
            carText(zh, "启用车载歌词", "Enable car lyrics"),
            hint = carText(zh, "连接车机后显示当前歌词", "Show the current lyric after connecting to the car"),
            checked = settings.bluetooth,
        ) { enabled ->
            prefs.update { it.copy(bluetooth = enabled) }
            if (enabled && !hasPermission) requestPermission()
        }
        SettingsDivider(theme)
        SettingsAction(
            theme,
            currentName.ifBlank { carText(zh, "当前车载设备", "Current car device") }.take(30),
            hint = deviceHint,
            onClick = onOpenDevices,
        )
        SettingsDivider(theme)
        SettingsItem(
            theme,
            status.title,
            hint = status.detail,
            trailing = {
                Box(
                    Modifier
                        .size(8.dp)
                        .clip(CircleShape)
                        .background(
                            when (status.tone) {
                                CarLyricsTone.OFF, CarLyricsTone.WAITING -> theme.muted.copy(alpha = .55f)
                                CarLyricsTone.READY, CarLyricsTone.ACTIVE -> theme.accent
                                CarLyricsTone.WARNING, CarLyricsTone.ERROR -> theme.danger
                            }
                        )
                )
            },
        )
    }

    if (settings.bluetooth) {
        SettingsGroup(theme, carText(zh, "歌词设置", "Lyric settings")) {
            SettingsSelect(
                theme,
                carText(zh, "连接方式", "Connection"),
                hint = carText(zh, "自动识别优先使用已标记的车载设备", "Smart mode prefers a marked car device"),
                value = settings.carMode,
                options = buildList {
                    add(TySettingOption("auto", carText(zh, "自动识别（推荐）", "Smart (recommended)")))
                    add(TySettingOption("avrcp", carText(zh, "蓝牙兼容", "Bluetooth compatible")))
                    add(TySettingOption(CarLyricsProtocol.XIAOMI_CARWITH.key, carProtocolLabel(CarLyricsProtocol.XIAOMI_CARWITH, zh)))
                    if (vivoAvailable) add(TySettingOption("vivo_ucar", carText(zh, "vivo JoviInCar（实验）", "vivo JoviInCar (experimental)")))
                    else if (settings.carMode == "vivo_ucar") add(TySettingOption("vivo_ucar", carText(zh, "vivo JoviInCar（当前不可用）", "vivo JoviInCar (unavailable)"), disabled = true))
                },
            ) { value -> prefs.update { it.copy(carMode = value) } }
            SettingsDivider(theme)
            SettingsSelect(
                theme,
                carText(zh, "歌词语言", "Lyric language"),
                value = settings.btContent,
                options = listOf(
                    TySettingOption("original", carText(zh, "原文", "Original")),
                    TySettingOption("translation", carText(zh, "优先翻译", "Translation first")),
                    TySettingOption("paired", carText(zh, "原文＋翻译", "Original + translation")),
                ),
            ) { value -> prefs.update { it.copy(btContent = value) } }
            SettingsDivider(theme)
            if (displayProtocol == CarLyricsProtocol.XIAOMI_CARWITH) {
                SettingsItem(theme, carProtocolLabel(displayProtocol, zh),
                    hint = carText(zh, "向支持的车机发送整首歌词，显示效果取决于车机版本。需要这辆车的蓝牙音频输出，仅投屏时等待连接。可在连接方式切回蓝牙兼容。",
                        "Sends timed lyrics to compatible cars. Display depends on the head unit. Requires car Bluetooth audio. Switch back to Bluetooth compatible under Connection."))
            } else if (displayProtocol == CarLyricsProtocol.VIVO_UCAR) {
                SettingsItem(
                    theme,
                    carText(zh, "显示方式", "Display"),
                    hint = carText(zh, "整首歌词由车机排版，不能单独设置双行", "The vehicle lays out the full lyric; no separate two-line option"),
                )
            } else {
                SettingsSelect(
                    theme,
                    carText(zh, "显示方式", "Display"),
                    value = settings.btMode,
                    options = carDisplayOptions(zh),
                ) { value -> prefs.update { it.copy(btMode = value) } }
            }
            SettingsDivider(theme)
            SettingsSelect(
                theme,
                carText(zh, "歌词同步偏移", "Lyric sync offset"),
                hint = carText(zh, "正值提前，负值延后", "Positive is earlier, negative later"),
                value = settings.carOffsetMs.toString(),
                options = carOffsetOptions(zh, "0 ms"),
            ) { value -> prefs.update { it.copy(carOffsetMs = value.toIntOrNull() ?: 0) } }
        }
    }

    SettingsGroup(theme, carText(zh, "设备与帮助", "Devices and help")) {
        SettingsAction(
            theme,
            carText(zh, "车载设备管理", "Car device management"),
            hint = carText(zh, "手动标记、独立协议、偏移和歌词内容", "Mark a car, set its protocol, offset and lyric content"),
            onClick = onOpenDevices,
        )
        SettingsDivider(theme)
        SettingsAction(
            theme,
            carText(zh, "歌词显示测试", "Lyrics display test"),
            hint = carText(zh, "验证手机端提交，车机显示需人工确认", "Checks phone submission; vehicle rendering needs manual confirmation"),
            onClick = onTest,
        )
        SettingsDivider(theme)
        SettingsAction(
            theme,
            carText(zh, "兼容性与使用帮助", "Compatibility and help"),
            hint = carText(zh, "AVRCP 限制、通知栏、HiCar 与排查方法", "AVRCP limits, notification, HiCar and troubleshooting"),
            onClick = onOpenHelp,
        )
        SettingsDivider(theme)
        SettingsAction(
            theme,
            carText(zh, "高级设置与诊断", "Advanced and diagnostics"),
            hint = carText(zh, "输出协议、时间轴、推送与降级记录", "Protocol, timeline, pushes and degradation"),
            onClick = onOpenAdvanced,
        )
    }

    Text(
        carText(zh, "实验性功能，实际显示效果取决于车机兼容性。", "Experimental feature; actual rendering depends on the vehicle."),
        color = theme.muted,
        fontSize = 11.5.sp,
        lineHeight = 16.sp,
        textAlign = TextAlign.Center,
        modifier = Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, top = 16.dp, bottom = 18.dp),
    )
}

private fun isMarked(profile: CarDeviceProfile?): Boolean =
    profile?.typeOverride == CarDeviceProfile.TYPE_CAR

private fun carUiStatus(
    settings: LyricsPreferencesState,
    devicesState: LyricsDevicesState,
    allDevices: List<LyricsDevice>,
    currentDevice: LyricsDevice?,
    currentProfile: CarDeviceProfile?,
    currentId: String,
    diagnostics: CarLyricsDiagnosticState,
    hasPermission: Boolean,
    zh: Boolean,
): CarLyricsUiStatus {
    if (!settings.carEnabled) {
        return CarLyricsUiStatus(
            carText(zh, "车载歌词已关闭", "Car lyrics are off"),
            carText(zh, "打开开关后连接车机", "Turn it on, then connect the car"),
            CarLyricsTone.OFF,
        )
    }
    if (!hasPermission) {
        return CarLyricsUiStatus(
            carText(zh, "需要蓝牙连接权限", "Bluetooth permission required"),
            carText(zh, "授权后会自动继续", "It resumes after permission is granted"),
            CarLyricsTone.WAITING,
        )
    }
    when (devicesState.status) {
        "bluetooth-off" -> return CarLyricsUiStatus(
            carText(zh, "系统蓝牙已关闭", "Bluetooth is off"),
            carText(zh, "请打开系统蓝牙", "Turn Bluetooth on"),
            CarLyricsTone.WAITING,
        )
        "loading" -> return CarLyricsUiStatus(
            carText(zh, "正在读取已连接设备", "Reading connected devices"),
            carText(zh, "请稍候", "Please wait"),
            CarLyricsTone.WAITING,
        )
        "unavailable" -> return CarLyricsUiStatus(
            carText(zh, "无法读取蓝牙状态", "Bluetooth state unavailable"),
            carText(zh, "请重新打开蓝牙或重启听屿", "Reopen Bluetooth or restart Tingyu"),
            CarLyricsTone.ERROR,
        )
        "permission-required" -> return CarLyricsUiStatus(
            carText(zh, "需要蓝牙连接权限", "Bluetooth permission required"),
            carText(zh, "授权后会自动继续", "It resumes after permission is granted"),
            CarLyricsTone.WAITING,
        )
    }

    if (currentDevice == null) {
        val savedCar = settings.carProfiles.any { it.typeOverride == CarDeviceProfile.TYPE_CAR }
        return when {
            currentProfile != null -> CarLyricsUiStatus(
                carText(zh, "等待车机连接", "Waiting for the car"),
                carText(zh, "已保存 ${currentProfile.name.ifBlank { "该设备" }}，上车后会自动使用", "Saved ${currentProfile.name.ifBlank { "this device" }}; it will be used on reconnect"),
                CarLyricsTone.WAITING,
            )
            savedCar -> CarLyricsUiStatus(
                carText(zh, "等待车机连接", "Waiting for the car"),
                carText(zh, "已保存车载设备，连接后自动启用", "A car is saved and will enable on reconnect"),
                CarLyricsTone.WAITING,
            )
            allDevices.isNotEmpty() -> CarLyricsUiStatus(
                carText(zh, "请手动指定车载设备", "Mark a car device"),
                carText(zh, "在设备管理中设为车载设备", "Use Device management to mark it as a car"),
                CarLyricsTone.WAITING,
            )
            else -> CarLyricsUiStatus(
                carText(zh, "等待连接车机", "Waiting for a car"),
                carText(zh, "打开车机蓝牙后会自动连接", "Connect the car Bluetooth to continue"),
                CarLyricsTone.WAITING,
            )
        }
    }

    val diag = diagnostics.takeIf { it.enabled && it.deviceIdHash == currentId }
    if (diag != null) {
        when (diag.reason) {
            CarLyricsReason.NO_LYRICS -> return CarLyricsUiStatus(
                carText(zh, "当前歌曲暂无歌词", "No lyrics for this song"),
                carText(zh, "切歌或重新加载后再试", "Change track or reload lyrics"),
                CarLyricsTone.WAITING,
            )
            CarLyricsReason.LYRICS_LOADING -> return CarLyricsUiStatus(
                carText(zh, "歌词正在加载", "Lyrics loading"),
                carText(zh, "加载完成后会自动显示", "It will appear when loading finishes"),
                CarLyricsTone.READY,
            )
            CarLyricsReason.LYRICS_NOT_STARTED -> return CarLyricsUiStatus(
                carText(zh, "歌词尚未开始", "Lyrics not started"),
                carText(zh, "播放到第一句后自动显示", "It will appear at the first line"),
                CarLyricsTone.READY,
            )
            CarLyricsReason.UNSYNCED_LYRICS -> return CarLyricsUiStatus(
                carText(zh, "歌词没有时间轴", "Lyrics have no timeline"),
                carText(zh, "当前歌词无法逐行同步", "This lyric cannot be line-synced"),
                CarLyricsTone.WARNING,
            )
            CarLyricsReason.PROTOCOL_UNAVAILABLE -> return CarLyricsUiStatus(
                carText(zh, "当前设备可能不支持歌词显示", "This device may not support lyrics"),
                carText(zh, "已降级为蓝牙兼容，可查看高级诊断", "Fell back to Bluetooth compatible; see advanced diagnostics"),
                CarLyricsTone.WARNING,
            )
            CarLyricsReason.ANDROID_AUTO_LIMITATION -> return CarLyricsUiStatus(
                carText(zh, "Android Auto 不支持第三方歌词", "Android Auto does not support third-party lyrics"),
                carText(zh, "请改用手机蓝牙或查看使用帮助", "Use phone Bluetooth or read the help"),
                CarLyricsTone.WARNING,
            )
            CarLyricsReason.INTERNAL_ERROR -> return CarLyricsUiStatus(
                carText(zh, "歌词输出异常", "Lyrics output error"),
                carText(zh, "请复制诊断摘要反馈", "Copy the diagnostics summary and report it"),
                CarLyricsTone.ERROR,
            )
            CarLyricsReason.WAITING_ROUTE -> return CarLyricsUiStatus(
                carText(zh, "已连接，等待音频输出", "Connected; waiting for audio"),
                carText(zh, "请在车机或手机选择蓝牙音频", "Choose Bluetooth audio on the car or phone"),
                CarLyricsTone.READY,
            )
            CarLyricsReason.SUBMITTED_UNCONFIRMED -> if (diag.metadataSubmitted) return CarLyricsUiStatus(
                carText(zh, "歌词推送中", "Lyrics submitted"),
                carText(zh, "手机端已提交，车机显示待确认", "Submitted by the phone; vehicle rendering is unconfirmed"),
                CarLyricsTone.ACTIVE,
            )
            else -> Unit
        }
    }

    return CarLyricsUiStatus(
        carText(zh, "已连接", "Connected"),
        carText(zh, "等待播放或歌词加载", "Waiting for playback or lyrics"),
        CarLyricsTone.READY,
    )
}
