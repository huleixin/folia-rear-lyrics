package io.github.huleixin.tingyu.chrome

import io.github.huleixin.tingyu.lyrics.CarLyricsProtocol
import io.github.huleixin.tingyu.lyrics.CarLyricsReason
import io.github.huleixin.tingyu.lyrics.LyricsDeviceKind

internal fun carText(zh: Boolean, cn: String, en: String): String = if (zh) cn else en

internal fun carKindLabel(kind: LyricsDeviceKind, zh: Boolean): String = when (kind) {
    LyricsDeviceKind.CAR -> carText(zh, "车机", "Car")
    LyricsDeviceKind.HEADPHONES -> carText(zh, "耳机", "Headphones")
    LyricsDeviceKind.SPEAKER -> carText(zh, "音箱", "Speaker")
    LyricsDeviceKind.UNKNOWN -> carText(zh, "未识别", "Unknown")
}

internal fun carProtocolLabel(protocol: CarLyricsProtocol, zh: Boolean): String = when (protocol) {
    CarLyricsProtocol.XIAOMI_CARWITH -> carText(zh, "小米 CarWith（实验）", "Xiaomi CarWith (experimental)")
    CarLyricsProtocol.AUTO -> carText(zh, "自动识别", "Smart")
    CarLyricsProtocol.AVRCP -> carText(zh, "蓝牙兼容", "Bluetooth compatible")
    CarLyricsProtocol.VIVO_UCAR -> carText(zh, "vivo JoviInCar（实验）", "vivo JoviInCar (experimental)")
}

internal fun carReasonLabel(reason: CarLyricsReason, zh: Boolean): String = when (reason) {
    CarLyricsReason.DISABLED -> carText(zh, "车载歌词已关闭", "Car lyrics off")
    CarLyricsReason.PERMISSION_MISSING -> carText(zh, "需要蓝牙连接权限", "Bluetooth permission required")
    CarLyricsReason.NO_DEVICE -> carText(zh, "未连接车载设备", "No car device")
    CarLyricsReason.WAITING_ROUTE -> carText(zh, "等待车机音频输出", "Waiting for car audio")
    CarLyricsReason.NO_LYRICS -> carText(zh, "当前歌曲暂无歌词", "No lyrics for this song")
    CarLyricsReason.LYRICS_LOADING -> carText(zh, "歌词正在加载", "Lyrics loading")
    CarLyricsReason.LYRICS_NOT_STARTED -> carText(zh, "歌词尚未开始", "Lyrics not started")
    CarLyricsReason.UNSYNCED_LYRICS -> carText(zh, "歌词没有时间轴", "Lyrics have no timeline")
    CarLyricsReason.PROTOCOL_UNAVAILABLE -> carText(zh, "当前设备可能不支持歌词显示", "This device may not support lyrics")
    CarLyricsReason.ANDROID_AUTO_LIMITATION -> carText(zh, "Android Auto 不支持第三方歌词", "Android Auto does not support third-party lyrics")
    CarLyricsReason.INTERNAL_ERROR -> carText(zh, "歌词输出异常", "Lyrics output error")
    CarLyricsReason.SUBMITTED_UNCONFIRMED -> carText(zh, "歌词推送中", "Lyrics submitted")
}

internal fun carLyricsStatusLabel(status: String, zh: Boolean): String = when (status.lowercase()) {
    "loading" -> carText(zh, "加载中", "Loading")
    "ready" -> carText(zh, "已加载", "Ready")
    "none" -> carText(zh, "无歌词", "No lyrics")
    "stale" -> carText(zh, "已过期", "Stale")
    else -> status.ifBlank { carText(zh, "未知", "Unknown") }
}

internal fun carDevicesStatusLabel(status: String, zh: Boolean): String = when (status) {
    "loading" -> carText(zh, "正在读取已连接设备", "Reading connected devices")
    "connected" -> carText(zh, "已连接蓝牙音频设备", "Bluetooth audio connected")
    "disconnected" -> carText(zh, "未连接蓝牙音频设备", "No Bluetooth audio device")
    "bluetooth-off" -> carText(zh, "系统蓝牙已关闭", "Bluetooth is off")
    "permission-required" -> carText(zh, "需要蓝牙连接权限", "Bluetooth permission required")
    "unavailable" -> carText(zh, "无法读取蓝牙音频状态", "Bluetooth audio state unavailable")
    else -> status.ifBlank { carText(zh, "等待连接", "Waiting") }
}

internal fun carOffsetOptions(zh: Boolean, zeroLabel: String): List<TySettingOption> =
    (-2000..2000 step 250).map { value ->
        val label = when {
            value == 0 -> if (zh) "$zeroLabel（默认）" else "$zeroLabel (default)"
            value > 0 -> if (zh) "+$value ms（提前）" else "+$value ms (earlier)"
            else -> if (zh) "$value ms（延后）" else "$value ms (later)"
        }
        TySettingOption(value.toString(), label)
    }

/** User-facing display choices. Advanced diagnostics exposes the raw AVRCP field names. */
internal fun carDisplayOptions(zh: Boolean): List<TySettingOption> = listOf(
    TySettingOption("title", carText(zh, "单行歌词", "Single line")),
    TySettingOption("two_lines", carText(zh, "双行歌词", "Two lines")),
    TySettingOption("title_song", carText(zh, "歌词＋歌曲信息", "Lyric + song info")),
    TySettingOption("artist", carText(zh, "歌手栏显示歌词", "Lyrics in artist field")),
    TySettingOption("album", carText(zh, "专辑栏显示歌词", "Lyrics in album field")),
)

internal fun carAvrcpLayoutOptions(zh: Boolean): List<TySettingOption> = listOf(
    TySettingOption("title", carText(zh, "标题栏：当前歌词", "Title: current line")),
    TySettingOption("title_song", carText(zh, "标题栏：歌词＋歌曲信息", "Title: lyric + song info")),
    TySettingOption("two_lines", carText(zh, "标题当前句＋歌手栏下一句", "Title current + artist next")),
    TySettingOption("artist", carText(zh, "歌手栏：歌词（保留歌名）", "Artist: lyric, keep title")),
    TySettingOption("album", carText(zh, "专辑栏：歌词（保留歌名）", "Album: lyric, keep title")),
)

internal fun carLayoutLabel(value: String, zh: Boolean): String =
    carDisplayOptions(zh).firstOrNull { it.value == value }?.label
        ?: carText(zh, "单行歌词", "Single line")

internal fun carContentLabel(value: String?, zh: Boolean): String = when (value) {
    "original" -> carText(zh, "原文", "Original")
    "translation" -> carText(zh, "优先翻译", "Translation first")
    "paired" -> carText(zh, "原文＋翻译", "Original + translation")
    else -> carText(zh, "跟随全局", "Follow global")
}

internal fun carRecognitionLabel(
    deviceKind: LyricsDeviceKind?,
    manualCar: Boolean,
    deviceClass: Int,
    zh: Boolean,
): String {
    val source = when {
        manualCar -> carText(zh, "手动标记为车载设备", "Manually marked as car")
        deviceKind == LyricsDeviceKind.CAR -> carText(zh, "蓝牙类型识别为车机", "Recognised as car by Bluetooth class")
        deviceKind == null -> carText(zh, "未连接，无法判断", "Disconnected; cannot classify")
        else -> carText(zh, "未识别为车机", "Not recognised as a car")
    }
    return if (deviceClass > 0) {
        "$source · ${carText(zh, "蓝牙 Class", "Bluetooth class")} $deviceClass"
    } else source
}
